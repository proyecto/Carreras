"use strict";
/**
 * Visor de previsualización por software (sin GPU) de los GLB procedurales de coches.
 * Renderiza vistas ortográficas / perspectivas con z-buffer, sombreado lambert + cielo
 * hemisférico, emisivos y cristales translúcidos, y las guarda como PNG.
 *
 * Uso:
 *   node scripts/preview_glb.mjs <modelo.glb> <prefijoSalida> [--views=side,top,front,rear,q1,q2,q3,cockpit]
 *        [--hide=regex] [--only=regex] [--eye=x,y,z] [--size=1200x600] [--clip=x0,x1]
 *
 * Convención del motor: +X adelante, +Y arriba, +Z derecha.
 */
import fs from "fs";
import zlib from "zlib";

// ---------------------------------------------------------------- GLB
function loadGlb(file) {
  const buf = fs.readFileSync(file);
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString("utf8"));
  const binStart = 20 + jsonLen + 8;
  const bin = buf.subarray(binStart);
  const out = [];
  const acc = (i) => {
    const a = gltf.accessors[i];
    const bv = gltf.bufferViews[a.bufferView];
    const off = (bv.byteOffset || 0) + (a.byteOffset || 0);
    const comps = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
    const ab = bin.buffer.slice(bin.byteOffset + off, bin.byteOffset + off + a.count * comps * (a.componentType === 5126 || a.componentType === 5125 ? 4 : 2));
    if (a.componentType === 5126) return new Float32Array(ab);
    if (a.componentType === 5125) return new Uint32Array(ab);
    return new Uint16Array(ab);
  };
  for (const node of gltf.nodes) {
    if (node.mesh === undefined) continue;
    const mesh = gltf.meshes[node.mesh];
    for (const p of mesh.primitives) {
      const mat = gltf.materials[p.material] || {};
      out.push({
        name: node.name || mesh.name,
        mat,
        pos: acc(p.attributes.POSITION),
        nrm: acc(p.attributes.NORMAL),
        idx: acc(p.indices),
      });
    }
  }
  return out;
}

// ---------------------------------------------------------------- PNG
const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td), 0);
  return Buffer.concat([len, td, crc]);
}
function writePng(file, w, h, rgb) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0;
    rgb.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw, { level: 6 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
  fs.writeFileSync(file, png);
}

// ---------------------------------------------------------------- Render
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

function render(prims, cam, W, H) {
  const C = cam.eye;
  const f = norm(sub(cam.target, C));
  const r = norm(cross(f, [0, 1, 0]));
  const u = cross(r, f);
  const color = new Float32Array(W * H * 3);
  const depth = new Float32Array(W * H).fill(Infinity);
  // fondo degradado
  for (let y = 0; y < H; y++) {
    const t = y / H;
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3;
      color[i] = 0.62 - 0.22 * t;
      color[i + 1] = 0.70 - 0.20 * t;
      color[i + 2] = 0.80 - 0.18 * t;
    }
  }
  const L1 = norm([0.45, 0.85, 0.55]);
  const L2 = norm([-0.6, 0.35, -0.5]);
  const proj = (p) => {
    const d = sub(p, C);
    const xc = dot(d, r),
      yc = dot(d, u),
      zc = dot(d, f);
    if (cam.ortho) {
      return [W / 2 + xc * cam.scale, H / 2 - yc * cam.scale, zc];
    }
    if (zc < 0.02) return null;
    const foc = (H / 2) / Math.tan((cam.fov * Math.PI) / 360);
    return [W / 2 + (xc / zc) * foc, H / 2 - (yc / zc) * foc, zc];
  };
  const passes = [false, true];
  for (const glassPass of passes) {
    for (const prim of prims) {
      const alphaMode = prim.mat.alphaMode === "BLEND";
      if (alphaMode !== glassPass) continue;
      const pbr = prim.mat.pbrMetallicRoughness || {};
      const bc = pbr.baseColorFactor || [0.8, 0.8, 0.8, 1];
      const em = prim.mat.emissiveFactor || [0, 0, 0];
      const metal = pbr.metallicFactor || 0;
      const rough = pbr.roughnessFactor === undefined ? 0.5 : pbr.roughnessFactor;
      const { pos, nrm, idx } = prim;
      const pv = new Array(pos.length / 3);
      for (let i = 0; i < pv.length; i++) pv[i] = proj([pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]]);
      for (let t = 0; t < idx.length; t += 3) {
        const ia = idx[t],
          ib = idx[t + 1],
          ic = idx[t + 2];
        const a = pv[ia],
          b = pv[ib],
          c = pv[ic];
        if (!a || !b || !c) continue;
        const minX = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0])));
        const maxX = Math.min(W - 1, Math.ceil(Math.max(a[0], b[0], c[0])));
        const minY = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1])));
        const maxY = Math.min(H - 1, Math.ceil(Math.max(a[1], b[1], c[1])));
        if (minX > maxX || minY > maxY) continue;
        const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
        if (Math.abs(area) < 1e-9) continue;
        const inv = 1 / area;
        for (let y = minY; y <= maxY; y++) {
          for (let x = minX; x <= maxX; x++) {
            const px = x + 0.5,
              py = y + 0.5;
            const w0 = ((b[0] - px) * (c[1] - py) - (b[1] - py) * (c[0] - px)) * inv;
            const w1 = ((c[0] - px) * (a[1] - py) - (c[1] - py) * (a[0] - px)) * inv;
            const w2 = 1 - w0 - w1;
            if (w0 < -1e-6 || w1 < -1e-6 || w2 < -1e-6) continue;
            const z = w0 * a[2] + w1 * b[2] + w2 * c[2];
            const di = y * W + x;
            if (z >= depth[di]) continue;
            // normal interpolada
            let nx = w0 * nrm[ia * 3] + w1 * nrm[ib * 3] + w2 * nrm[ic * 3];
            let ny = w0 * nrm[ia * 3 + 1] + w1 * nrm[ib * 3 + 1] + w2 * nrm[ic * 3 + 1];
            let nz = w0 * nrm[ia * 3 + 2] + w1 * nrm[ib * 3 + 2] + w2 * nrm[ic * 3 + 2];
            const nl = Math.hypot(nx, ny, nz) || 1;
            nx /= nl;
            ny /= nl;
            nz /= nl;
            // doble cara: orienta hacia la cámara
            const px3 = w0 * pos[ia * 3] + w1 * pos[ib * 3] + w2 * pos[ic * 3];
            const py3 = w0 * pos[ia * 3 + 1] + w1 * pos[ib * 3 + 1] + w2 * pos[ic * 3 + 1];
            const pz3 = w0 * pos[ia * 3 + 2] + w1 * pos[ib * 3 + 2] + w2 * pos[ic * 3 + 2];
            const vd = norm([C[0] - px3, C[1] - py3, C[2] - pz3]);
            let facing = nx * vd[0] + ny * vd[1] + nz * vd[2];
            if (facing < 0) {
              nx = -nx;
              ny = -ny;
              nz = -nz;
              facing = -facing;
            }
            const d1 = Math.max(0, nx * L1[0] + ny * L1[1] + nz * L1[2]);
            const d2 = Math.max(0, nx * L2[0] + ny * L2[1] + nz * L2[2]);
            const sky = 0.5 + 0.5 * ny;
            // reflejo especular tosco
            const hx = L1[0] + vd[0],
              hy = L1[1] + vd[1],
              hz = L1[2] + vd[2];
            const hl = Math.hypot(hx, hy, hz) || 1;
            const nh = Math.max(0, (nx * hx + ny * hy + nz * hz) / hl);
            const spec = Math.pow(nh, 8 + (1 - rough) * 90) * (0.15 + 0.7 * metal) * (1.1 - rough);
            const fres = Math.pow(1 - facing, 3) * (0.25 * (1 - rough));
            const di3 = di * 3;
            const lit = 0.28 + 0.34 * sky + 0.62 * d1 + 0.18 * d2;
            const alpha = glassPass ? Math.max(0.3, bc[3]) : 1;
            for (let k = 0; k < 3; k++) {
              const base = bc[k];
              let v = base * lit * (1 - 0.35 * metal) + base * metal * 0.55 * (0.4 + sky) + spec + fres * (0.35 + 0.4 * sky) + em[k] * 0.9;
              if (v > 1) v = 1;
              color[di3 + k] = glassPass ? color[di3 + k] * (1 - alpha) + v * alpha : v;
            }
            if (!glassPass) depth[di] = z;
          }
        }
      }
    }
  }
  const out = Buffer.alloc(W * H * 3);
  for (let i = 0; i < W * H * 3; i++) {
    const v = Math.pow(Math.min(1, Math.max(0, color[i])), 1 / 1.9);
    out[i] = Math.round(v * 255);
  }
  return out;
}

// ---------------------------------------------------------------- CLI
const args = process.argv.slice(2);
const file = args[0];
const outPrefix = args[1] || "preview";
const opt = {};
for (const a of args.slice(2)) {
  const m = /^--(\w+)=(.*)$/.exec(a);
  if (m) opt[m[1]] = m[2];
}
let prims = loadGlb(file);
if (opt.json) {
  // Instancia las mallas wheel_* en los 4 bujes del JSON (el motor hace lo mismo en tiempo de ejecución)
  const spec = JSON.parse(fs.readFileSync(opt.json, "utf8"));
  const expanded = [];
  for (const p of prims) {
    if (!/^wheel_/i.test(p.name)) {
      expanded.push(p);
      continue;
    }
    spec.hubs.forEach((h, i) => {
      const left = i % 2 === 0; // índices pares = lado izquierdo (z<0): giro de 180º sobre Y
      const pos = new Float32Array(p.pos.length);
      const nrm = new Float32Array(p.nrm.length);
      for (let k = 0; k < p.pos.length; k += 3) {
        const sx = left ? -1 : 1;
        pos[k] = p.pos[k] * sx + h[0];
        pos[k + 1] = p.pos[k + 1] + h[1];
        pos[k + 2] = p.pos[k + 2] * sx + h[2];
        nrm[k] = p.nrm[k] * sx;
        nrm[k + 1] = p.nrm[k + 1];
        nrm[k + 2] = p.nrm[k + 2] * sx;
      }
      expanded.push({ ...p, pos, nrm });
    });
  }
  prims = expanded;
}
if (opt.hide) {
  const re = new RegExp(opt.hide, "i");
  prims = prims.filter((p) => !re.test(p.name));
}
if (opt.only) {
  const re = new RegExp(opt.only, "i");
  prims = prims.filter((p) => re.test(p.name));
}
if (opt.clip) {
  // recorte de plano: descarta triángulos con centroide x fuera de [x0,x1] (útil para cortes interiores)
  const [x0, x1] = opt.clip.split(",").map(Number);
  prims = prims.map((p) => {
    const keep = [];
    for (let t = 0; t < p.idx.length; t += 3) {
      const cx = (p.pos[p.idx[t] * 3] + p.pos[p.idx[t + 1] * 3] + p.pos[p.idx[t + 2] * 3]) / 3;
      if (cx >= x0 && cx <= x1) keep.push(p.idx[t], p.idx[t + 1], p.idx[t + 2]);
    }
    return { ...p, idx: Uint32Array.from(keep) };
  });
}
if (opt.zclip) {
  // descarta triángulos con z centroide > valor (corta la mitad derecha para ver el interior desde fuera)
  const zc = Number(opt.zclip);
  prims = prims.map((p) => {
    const keep = [];
    for (let t = 0; t < p.idx.length; t += 3) {
      const cz = (p.pos[p.idx[t] * 3 + 2] + p.pos[p.idx[t + 1] * 3 + 2] + p.pos[p.idx[t + 2] * 3 + 2]) / 3;
      if (cz <= zc) keep.push(p.idx[t], p.idx[t + 1], p.idx[t + 2]);
    }
    return { ...p, idx: Uint32Array.from(keep) };
  });
}
const [SW, SH] = (opt.size || "1200x560").split("x").map(Number);
const views = (opt.views || "side,top,front,rear,q1,q2").split(",");
const eyeOpt = opt.eye ? opt.eye.split(",").map(Number) : [-0.40, 0.99, -0.36];
const look = opt.look ? opt.look.split(",").map(Number) : null;
for (const v of views) {
  let cam;
  let W = SW,
    H = SH;
  const ct = [0, 0.6, 0];
  if (v === "side") cam = { eye: [0, 0.6, 20], target: ct, ortho: true, scale: W / 5.2 };
  else if (v === "sideL") cam = { eye: [0, 0.6, -20], target: ct, ortho: true, scale: W / 5.2 };
  else if (v === "top") {
    cam = { eye: [0, 20, 0.0001], target: [0, 0, 0], ortho: true, scale: W / 5.2 };
  } else if (v === "front") cam = { eye: [20, 0.6, 0], target: ct, ortho: true, scale: H / 1.8 };
  else if (v === "rear") cam = { eye: [-20, 0.6, 0], target: ct, ortho: true, scale: H / 1.8 };
  else if (v === "q1") cam = { eye: [5.2, 1.6, 4.2], target: [0, 0.6, 0], fov: 38 };
  else if (v === "q2") cam = { eye: [-5.2, 1.7, 4.4], target: [0, 0.6, 0], fov: 38 };
  else if (v === "q3") cam = { eye: [4.6, 1.2, -4.4], target: [0, 0.6, 0], fov: 38 };
  else if (v === "q4") cam = { eye: [-4.8, 1.4, -4.6], target: [0, 0.6, 0], fov: 38 };
  else if (v === "low") cam = { eye: [4.4, 0.45, 3.2], target: [0.2, 0.55, 0], fov: 40 };
  else if (v === "cockpit")
    cam = { eye: eyeOpt, target: look || [eyeOpt[0] + 3, eyeOpt[1] - 0.28, eyeOpt[2] + 0.18], fov: 82 };
  else if (v === "cabin") cam = { eye: [-1.6, 1.55, 0.9], target: [0.1, 0.62, -0.25], fov: 52 };
  else if (v === "cabinL") cam = { eye: [-0.2, 1.65, 1.5], target: [-0.2, 0.7, -0.3], fov: 55 };
  else if (v === "wheel") cam = { eye: [1.2, 0.35, 3.0], target: [1.412, 0.35, 0.86], fov: 28 };
  else if (v === "wing") cam = { eye: [-4.4, 1.7, 2.6], target: [-2.0, 1.0, 0], fov: 36 };
  else if (v === "nose") cam = { eye: [4.0, 0.7, 1.6], target: [2.0, 0.5, 0], fov: 38 };
  else if (v === "custom") {
    const e = (opt.cam || "4,1,3").split(",").map(Number);
    const t = (opt.target || "0,0.6,0").split(",").map(Number);
    cam = { eye: e, target: t, fov: Number(opt.fov || 40) };
  } else continue;
  const rgb = render(prims, cam, W, H);
  const outFile = `${outPrefix}_${v}.png`;
  writePng(outFile, W, H, rgb);
  console.log("PNG:", outFile);
}
