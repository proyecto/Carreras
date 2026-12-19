import fs from "fs";

const IN_PATH = "models/cars/parts/steering_wheel_gt3_rsr.glb";
const OUT_PATH = "models/cars/parts/steering_wheel_gt3_rsr_fitted.glb";

const buf = fs.readFileSync(IN_PATH);
const jsonLen = buf.readUInt32LE(12);
const gltf = JSON.parse(buf.toString("utf8", 20, 20 + jsonLen));
const binChunkOffset = 20 + jsonLen;
const binLen = buf.readUInt32LE(binChunkOffset);
const binBuf = buf.subarray(binChunkOffset + 8, binChunkOffset + 8 + binLen);

function readVec3(accIdx) {
  const acc = gltf.accessors[accIdx];
  const bv = gltf.bufferViews[acc.bufferView];
  const off = (bv.byteOffset || 0) + (acc.byteOffset || 0);
  const stride = bv.byteStride || 12;
  const out = new Float32Array(acc.count * 3);
  for (let i = 0; i < acc.count; i++) {
    const o = off + i * stride;
    out[i * 3] = binBuf.readFloatLE(o);
    out[i * 3 + 1] = binBuf.readFloatLE(o + 4);
    out[i * 3 + 2] = binBuf.readFloatLE(o + 8);
  }
  return out;
}

function readIndices(accIdx) {
  const acc = gltf.accessors[accIdx];
  const bv = gltf.bufferViews[acc.bufferView];
  const off = (bv.byteOffset || 0) + (acc.byteOffset || 0);
  const out = new Uint32Array(acc.count);
  if (acc.componentType === 5123) {
    const stride = bv.byteStride || 2;
    for (let i = 0; i < acc.count; i++) out[i] = binBuf.readUInt16LE(off + i * stride);
  } else if (acc.componentType === 5125) {
    const stride = bv.byteStride || 4;
    for (let i = 0; i < acc.count; i++) out[i] = binBuf.readUInt32LE(off + i * stride);
  } else {
    const stride = bv.byteStride || 1;
    for (let i = 0; i < acc.count; i++) out[i] = binBuf[off + i * stride];
  }
  return out;
}

// 1) Calcular BBox global real respetando byteStride
let minX = 1e9, minY = 1e9, minZ = 1e9;
let maxX = -1e9, maxY = -1e9, maxZ = -1e9;
const prims = [];
for (const m of gltf.meshes || []) {
  for (const p of m.primitives || []) {
    if (p.attributes?.POSITION === undefined) continue;
    // Descartar primitivas que no sean TRIANGLES (ej. mode=1 LINES de SketchUp)
    if (p.mode !== undefined && p.mode !== 4) continue;
    const pos = readVec3(p.attributes.POSITION);
    const norm = p.attributes.NORMAL !== undefined ? readVec3(p.attributes.NORMAL) : null;
    const idx = p.indices !== undefined ? readIndices(p.indices) : null;
    for (let i = 0; i < pos.length; i += 3) {
      const x = pos[i], y = pos[i + 1], z = pos[i + 2];
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
    }
    prims.push({ pos, norm, idx, material: p.material ?? 0 });
  }
}

const cx = (minX + maxX) * 0.5;
const cy = (minY + maxY) * 0.5;
const cz = (minZ + maxZ) * 0.5;
const scale = 0.300 / (maxX - minX);
const targetX = 0.215;
const targetY = 0.761;
const targetZ = -0.34;

// 2) Construir GLB limpio, des-intercalado (sin byteStride) y ya transformado
const chunks = [];
let byteCursor = 0;
const bufferViews = [];
const accessors = [];
const meshes = [];
const nodes = [];

function pushBuf(typedArr, target) {
  const raw = Buffer.from(typedArr.buffer, typedArr.byteOffset, typedArr.byteLength);
  const pad = (4 - (raw.length % 4)) % 4;
  const bvIdx = bufferViews.length;
  bufferViews.push({ buffer: 0, byteOffset: byteCursor, byteLength: raw.length, ...(target ? { target } : {}) });
  chunks.push(raw);
  if (pad) chunks.push(Buffer.alloc(pad));
  byteCursor += raw.length + pad;
  return bvIdx;
}

for (let pi = 0; pi < prims.length; pi++) {
  // Eliminar marca real: pi=21 (letras superiores M_0128_White) y pi=14 (escudo dorado M_0045_Goldenrod)
  if (pi === 14 || pi === 21) continue;
  const { pos, norm, idx, material } = prims[pi];
  const nv = pos.length / 3;
  const pOut = new Float32Array(pos.length);
  const aMin = [1e9, 1e9, 1e9], aMax = [-1e9, -1e9, -1e9];
  for (let i = 0; i < pos.length; i += 3) {
    const nx = -(pos[i + 2] - cz) * scale + targetX;
    const ny = (pos[i + 1] - cy) * scale + targetY;
    const nz = (pos[i] - cx) * scale + targetZ;
    pOut[i] = nx; pOut[i + 1] = ny; pOut[i + 2] = nz;
    if (nx < aMin[0]) aMin[0] = nx; if (nx > aMax[0]) aMax[0] = nx;
    if (ny < aMin[1]) aMin[1] = ny; if (ny > aMax[1]) aMax[1] = ny;
    if (nz < aMin[2]) aMin[2] = nz; if (nz > aMax[2]) aMax[2] = nz;
  }
  // Filtrar también detalles negros/rojos del interior del escudo central (pi=12 Red, pi=27 Black)
  let finalIdx = idx;
  if (idx && (pi === 12 || pi === 27)) {
    const kept = [];
    for (let t = 0; t + 2 < idx.length; t += 3) {
      const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
      const my = (pOut[a + 1] + pOut[b + 1] + pOut[c + 1]) / 3;
      const mz = (pOut[a + 2] + pOut[b + 2] + pOut[c + 2]) / 3;
      if (my >= 0.717 && my <= 0.752 && mz >= -0.354 && mz <= -0.326) continue;
      kept.push(idx[t], idx[t + 1], idx[t + 2]);
    }
    if (!kept.length) continue;
    finalIdx = new Uint32Array(kept);
  }
  const posBv = pushBuf(pOut, 34962);
  const posAcc = accessors.length;
  accessors.push({ bufferView: posBv, componentType: 5126, count: nv, type: "VEC3", min: aMin, max: aMax });

  const attrs = { POSITION: posAcc };
  if (norm) {
    const nOut = new Float32Array(norm.length);
    for (let i = 0; i < norm.length; i += 3) {
      nOut[i] = -norm[i + 2];
      nOut[i + 1] = norm[i + 1];
      nOut[i + 2] = norm[i];
    }
    const nBv = pushBuf(nOut, 34962);
    const nAcc = accessors.length;
    accessors.push({ bufferView: nBv, componentType: 5126, count: nv, type: "VEC3" });
    attrs.NORMAL = nAcc;
  }

  let idxAcc;
  if (finalIdx) {
    const iBv = pushBuf(finalIdx, 34963);
    idxAcc = accessors.length;
    accessors.push({ bufferView: iBv, componentType: 5125, count: finalIdx.length, type: "SCALAR" });
  }

  const mIdx = meshes.length;
  meshes.push({
    name: `steering_wheel_${mIdx}`,
    primitives: [{ attributes: attrs, ...(idxAcc !== undefined ? { indices: idxAcc } : {}), material }],
  });
  nodes.push({ name: `steering_wheel_${mIdx}`, mesh: mIdx });
}

// Materiales PBR limpios y opacos (fibra de carbono mate / goma / botones satinados, sin reflejo espejo)
const materials = (gltf.materials || []).map((m) => {
  const name = m.name || "mat";
  const rawBase = m.pbrMetallicRoughness?.baseColorFactor || [0.12, 0.12, 0.12, 1];
  const isCarbon = /DimGray|Charcoal|Color_M09|Black|Gray/i.test(name);
  const baseColorFactor = isCarbon && rawBase[0] > 0.5 && rawBase[1] > 0.5 && rawBase[2] > 0.5
    ? [0.06, 0.065, 0.075, 1] // placa frontal carbono oscuro (original usaba textura)
    : [rawBase[0], rawBase[1], rawBase[2], 1];
  return {
    name,
    alphaMode: "OPAQUE",
    extras: { matId: isCarbon ? 9 : 8 },
    pbrMetallicRoughness: {
      baseColorFactor,
      metallicFactor: isCarbon ? 0.08 : 0.05,
      roughnessFactor: isCarbon ? 0.72 : 0.42,
    },
  };
});

const binOut = Buffer.concat(chunks);
const outGltf = {
  asset: { version: "2.0", generator: "Carreras Steering Wheel Fitter" },
  scene: 0,
  scenes: [{ name: "Scene", nodes: nodes.map((_, i) => i) }],
  nodes,
  meshes,
  materials,
  accessors,
  bufferViews,
  buffers: [{ byteLength: binOut.length }],
};

let jsonStr = JSON.stringify(outGltf);
while (Buffer.byteLength(jsonStr, "utf8") % 4 !== 0) jsonStr += " ";
const jsonOut = Buffer.from(jsonStr, "utf8");
const totalLen = 12 + 8 + jsonOut.length + 8 + binOut.length;
const out = Buffer.alloc(totalLen);
out.writeUInt32LE(0x46546c67, 0);
out.writeUInt32LE(2, 4);
out.writeUInt32LE(totalLen, 8);
out.writeUInt32LE(jsonOut.length, 12);
out.writeUInt32LE(0x4e4f534a, 16);
jsonOut.copy(out, 20);
const bOff = 20 + jsonOut.length;
out.writeUInt32LE(binOut.length, bOff);
out.writeUInt32LE(0x004e4942, bOff + 4);
binOut.copy(out, bOff + 8);

fs.writeFileSync(OUT_PATH, out);
console.log(`[fit_steering_wheel] Guardado ${OUT_PATH} (${(out.length / 1024).toFixed(1)} KB), meshes=${meshes.length}`);
