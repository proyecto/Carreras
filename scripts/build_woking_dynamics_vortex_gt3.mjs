"use strict";
/**
 * Genera desde cero el modelo 3D GLB 2.0 del Woking Dynamics — Vortex GT3
 * (`models/cars/models/woking_dynamics_vortex_gt3_part01.glb`).
 *
 * Réplica procedural 100% PBR sin texturas ni publicidades inspirada en el 650S GT3:
 *   - Largo:   4,64 m (X: -2.28 .. +2.36)
 *   - Ancho:   2,04 m (Z: -1.02 .. +1.02 widebody GT3)
 *   - Alto:    1,162 m techo / 1,195 m alerón GT3
 *   - Batalla: 2,684 m (Eje delantero X=+1.280, eje trasero X=-1.404)
 *   - Exterior: Naranja Papaya Volcano Metálico (#f26b0a) con laca clearcoat + abundante
 *     fibra de carbono vista (faros boomerang "Speedmark" LED en cuencas de carbono, morro
 *     con colmillos aerodinámicos, doble extractor profundo en capó, branquias sobre aletas,
 *     enormes door-blades laterales de carbono alimentando las tomas tras las puertas diedras,
 *     zaga abierta de rejilla completa con pilotos horizontales de doble barra LED, doble
 *     escape circular medio-alto de titanio, difusor Venturi de 6 aletas y alerón trasero GT3).
 *   - Interior abierto MonoCell en carbono visto, Alcántara Antracita y cuero/costuras Papaya:
 *     2 baquets FIA con carcasa de carbono y ribetes naranjas, consola vertical flotante IRIS
 *     en carbono, volante F1/GT3 achatado con diales anodizados, cuadro digital montado en la
 *     caña de dirección, pedalera CNC, extintor, jaula FIA integrada y motor V8 3.8L Biturbo
 *     visible bajo la luneta trasera.
 *
 * Convención del motor: +X adelante, +Y arriba, +Z derecha.
 */
import fs from "fs";
import path from "path";

class PrimBuilder {
  constructor() {
    this.pos = [];
    this.nrm = [];
    this.uv = [];
    this.idx = [];
  }

  addQuad(p0, p1, p2, p3, n) {
    const base = this.pos.length / 3;
    const pts = [p0, p1, p2, p3];
    const uvs = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ];
    for (let i = 0; i < 4; i++) {
      this.pos.push(pts[i][0], pts[i][1], pts[i][2]);
      this.nrm.push(n[0], n[1], n[2]);
      this.uv.push(uvs[i][0], uvs[i][1]);
    }
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  addBox(x0, x1, y0, y1, z0, z1) {
    const xa = Math.min(x0, x1),
      xb = Math.max(x0, x1);
    const ya = Math.min(y0, y1),
      yb = Math.max(y0, y1);
    const za = Math.min(z0, z1),
      zb = Math.max(z0, z1);
    this.addQuad([xb, ya, zb], [xb, ya, za], [xb, yb, za], [xb, yb, zb], [1, 0, 0]);
    this.addQuad([xa, ya, za], [xa, ya, zb], [xa, yb, zb], [xa, yb, za], [-1, 0, 0]);
    this.addQuad([xa, yb, zb], [xb, yb, zb], [xb, yb, za], [xa, yb, za], [0, 1, 0]);
    this.addQuad([xa, ya, za], [xb, ya, za], [xb, ya, zb], [xa, ya, zb], [0, -1, 0]);
    this.addQuad([xa, ya, zb], [xb, ya, zb], [xb, yb, zb], [xa, yb, zb], [0, 0, 1]);
    this.addQuad([xb, ya, za], [xa, ya, za], [xa, yb, za], [xb, yb, za], [0, 0, -1]);
  }

  addSphere(cx, cy, cz, r, latSegs = 10, lonSegs = 14) {
    const base = this.pos.length / 3;
    for (let i = 0; i <= latSegs; i++) {
      const phi = (i / latSegs) * Math.PI;
      const sp = Math.sin(phi),
        cp = Math.cos(phi);
      for (let j = 0; j <= lonSegs; j++) {
        const theta = (j / lonSegs) * Math.PI * 2;
        const nx = sp * Math.cos(theta);
        const ny = cp;
        const nz = sp * Math.sin(theta);
        this.pos.push(cx + nx * r, cy + ny * r, cz + nz * r);
        this.nrm.push(nx, ny, nz);
        this.uv.push(j / lonSegs, i / latSegs);
      }
    }
    const stride = lonSegs + 1;
    for (let i = 0; i < latSegs; i++) {
      for (let j = 0; j < lonSegs; j++) {
        const a = base + i * stride + j;
        const b = a + stride;
        this.idx.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
  }

  addTube(p0, p1, r0, r1 = r0, segs = 12, cap = true) {
    const dx = p1[0] - p0[0],
      dy = p1[1] - p0[1],
      dz = p1[2] - p0[2];
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-6) return;
    const tx = dx / len,
      ty = dy / len,
      tz = dz / len;
    const up = Math.abs(ty) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    let bx = ty * up[2] - tz * up[1];
    let by = tz * up[0] - tx * up[2];
    let bz = tx * up[1] - ty * up[0];
    const bl = Math.hypot(bx, by, bz) || 1;
    bx /= bl;
    by /= bl;
    bz /= bl;
    const nx = by * tz - bz * ty;
    const ny = bz * tx - bx * tz;
    const nz = bx * ty - by * tx;
    const ring0 = [];
    const ring1 = [];
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const c = Math.cos(a),
        s = Math.sin(a);
      ring0.push([
        p0[0] + (bx * c + nx * s) * r0,
        p0[1] + (by * c + ny * s) * r0,
        p0[2] + (bz * c + nz * s) * r0,
      ]);
      ring1.push([
        p1[0] + (bx * c + nx * s) * r1,
        p1[1] + (by * c + ny * s) * r1,
        p1[2] + (bz * c + nz * s) * r1,
      ]);
    }
    this.addLoft([ring0, ring1], true, cap);
  }

  addCurvedPipe(ctrlPts, r0, r1 = r0, radialSegs = 10, subSteps = 2, cap = true) {
    let pts = ctrlPts;
    for (let s = 0; s < subSteps; s++) {
      const next = [pts[0]];
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i],
          b = pts[i + 1];
        next.push([
          a[0] * 0.75 + b[0] * 0.25,
          a[1] * 0.75 + b[1] * 0.25,
          a[2] * 0.75 + b[2] * 0.25,
        ]);
        next.push([
          a[0] * 0.25 + b[0] * 0.75,
          a[1] * 0.25 + b[1] * 0.75,
          a[2] * 0.25 + b[2] * 0.75,
        ]);
      }
      next.push(pts[pts.length - 1]);
      pts = next;
    }

    const rings = [];
    let prevB = null;
    for (let i = 0; i < pts.length; i++) {
      const pPrev = pts[Math.max(0, i - 1)];
      const pNext = pts[Math.min(pts.length - 1, i + 1)];
      let tx = pNext[0] - pPrev[0],
        ty = pNext[1] - pPrev[1],
        tz = pNext[2] - pPrev[2];
      const tl = Math.hypot(tx, ty, tz) || 1;
      tx /= tl;
      ty /= tl;
      tz /= tl;

      let bx, by, bz;
      if (!prevB) {
        const up = Math.abs(ty) < 0.9 ? [0, 1, 0] : [1, 0, 0];
        bx = ty * up[2] - tz * up[1];
        by = tz * up[0] - tx * up[2];
        bz = tx * up[1] - ty * up[0];
      } else {
        const dot = prevB[0] * tx + prevB[1] * ty + prevB[2] * tz;
        bx = prevB[0] - dot * tx;
        by = prevB[1] - dot * ty;
        bz = prevB[2] - dot * tz;
      }
      const bl = Math.hypot(bx, by, bz) || 1;
      bx /= bl;
      by /= bl;
      bz /= bl;
      prevB = [bx, by, bz];

      const nx = by * tz - bz * ty;
      const ny = bz * tx - bx * tz;
      const nz = bx * ty - by * tx;
      const t = i / Math.max(1, pts.length - 1);
      const r = r0 + (r1 - r0) * t;
      const ring = [];
      for (let k = 0; k < radialSegs; k++) {
        const a = (k / radialSegs) * Math.PI * 2;
        const ca = Math.cos(a),
          sa = Math.sin(a);
        ring.push([
          pts[i][0] + (bx * ca + nx * sa) * r,
          pts[i][1] + (by * ca + ny * sa) * r,
          pts[i][2] + (bz * ca + nz * sa) * r,
        ]);
      }
      rings.push(ring);
    }
    this.addLoft(rings, true, cap);
  }

  addGrid(grid, flip = false) {
    const R = grid.length;
    const C = grid[0].length;
    const norms = Array.from({ length: R }, () =>
      Array.from({ length: C }, () => [0, 0, 0]),
    );
    for (let r = 0; r < R - 1; r++) {
      for (let c = 0; c < C - 1; c++) {
        const a = grid[r][c];
        const b = grid[r + 1][c];
        const d = grid[r][c + 1];
        const ux = b[0] - a[0],
          uy = b[1] - a[1],
          uz = b[2] - a[2];
        const vx = d[0] - a[0],
          vy = d[1] - a[1],
          vz = d[2] - a[2];
        let nx = uy * vz - uz * vy;
        let ny = uz * vx - ux * vz;
        let nz = ux * vy - uy * vx;
        if (flip) {
          nx = -nx;
          ny = -ny;
          nz = -nz;
        }
        for (const [rr, cc] of [
          [r, c],
          [r + 1, c],
          [r, c + 1],
          [r + 1, c + 1],
        ]) {
          norms[rr][cc][0] += nx;
          norms[rr][cc][1] += ny;
          norms[rr][cc][2] += nz;
        }
      }
    }
    const base = this.pos.length / 3;
    for (let r = 0; r < R; r++) {
      for (let c = 0; c < C; c++) {
        const p = grid[r][c];
        const n = norms[r][c];
        const l = Math.hypot(n[0], n[1], n[2]) || 1;
        this.pos.push(p[0], p[1], p[2]);
        this.nrm.push(n[0] / l, n[1] / l, n[2] / l);
        this.uv.push(c / Math.max(1, C - 1), r / Math.max(1, R - 1));
      }
    }
    for (let r = 0; r < R - 1; r++) {
      for (let c = 0; c < C - 1; c++) {
        const a = base + r * C + c;
        const b = base + (r + 1) * C + c;
        const d = base + r * C + c + 1;
        const e = base + (r + 1) * C + c + 1;
        if (flip) this.idx.push(a, d, b, b, d, e);
        else this.idx.push(a, b, d, b, e, d);
      }
    }
  }

  addLoft(rings, closed = true, capEnds = false) {
    const R = rings.length;
    const N = rings[0].length;
    const M = closed ? N : N - 1;
    const norms = Array.from({ length: R }, () =>
      Array.from({ length: N }, () => [0, 0, 0]),
    );
    for (let r = 0; r < R - 1; r++) {
      for (let i = 0; i < M; i++) {
        const j = (i + 1) % N;
        const a = rings[r][i];
        const b = rings[r + 1][i];
        const c = rings[r][j];
        const ux = b[0] - a[0],
          uy = b[1] - a[1],
          uz = b[2] - a[2];
        const vx = c[0] - a[0],
          vy = c[1] - a[1],
          vz = c[2] - a[2];
        const nx = uy * vz - uz * vy;
        const ny = uz * vx - ux * vz;
        const nz = ux * vy - uy * vx;
        for (const [rr, ii] of [
          [r, i],
          [r + 1, i],
          [r, j],
          [r + 1, j],
        ]) {
          norms[rr][ii][0] += nx;
          norms[rr][ii][1] += ny;
          norms[rr][ii][2] += nz;
        }
      }
    }
    const base = this.pos.length / 3;
    for (let r = 0; r < R; r++) {
      for (let i = 0; i < N; i++) {
        const p = rings[r][i];
        const n = norms[r][i];
        const l = Math.hypot(n[0], n[1], n[2]) || 1;
        this.pos.push(p[0], p[1], p[2]);
        this.nrm.push(n[0] / l, n[1] / l, n[2] / l);
        this.uv.push(i / N, r / Math.max(1, R - 1));
      }
    }
    for (let r = 0; r < R - 1; r++) {
      for (let i = 0; i < M; i++) {
        const j = (i + 1) % N;
        const a = base + r * N + i;
        const b = base + (r + 1) * N + i;
        const c = base + r * N + j;
        const d = base + (r + 1) * N + j;
        this.idx.push(a, b, c, b, d, c);
      }
    }
    if (capEnds && closed && N >= 3 && R >= 2) {
      for (const endIdx of [0, R - 1]) {
        const ring = rings[endIdx];
        const adjRing = rings[endIdx === 0 ? 1 : R - 2];
        let cx = 0,
          cy = 0,
          cz = 0,
          ax = 0,
          ay = 0,
          az = 0;
        for (let i = 0; i < N; i++) {
          cx += ring[i][0];
          cy += ring[i][1];
          cz += ring[i][2];
          ax += adjRing[i][0];
          ay += adjRing[i][1];
          az += adjRing[i][2];
        }
        cx /= N;
        cy /= N;
        cz /= N;
        ax /= N;
        ay /= N;
        az /= N;
        const dirX = cx - ax,
          dirY = cy - ay,
          dirZ = cz - az;
        const p0 = ring[0],
          p1 = ring[1];
        const ux = p0[0] - cx,
          uy = p0[1] - cy,
          uz = p0[2] - cz;
        const vx = p1[0] - cx,
          vy = p1[1] - cy,
          vz = p1[2] - cz;
        let nx = uy * vz - uz * vy;
        let ny = uz * vx - ux * vz;
        let nz = ux * vy - uy * vx;
        const l = Math.hypot(nx, ny, nz) || 1;
        nx /= l;
        ny /= l;
        nz /= l;
        const flipCap = nx * dirX + ny * dirY + nz * dirZ < 0;
        if (flipCap) {
          nx = -nx;
          ny = -ny;
          nz = -nz;
        }
        const cVert = this.pos.length / 3;
        this.pos.push(cx, cy, cz);
        this.nrm.push(nx, ny, nz);
        this.uv.push(0.5, 0.5);
        const startV = this.pos.length / 3;
        for (let i = 0; i < N; i++) {
          this.pos.push(ring[i][0], ring[i][1], ring[i][2]);
          this.nrm.push(nx, ny, nz);
          this.uv.push(i / N, 0);
        }
        for (let i = 0; i < N; i++) {
          const j = (i + 1) % N;
          if (flipCap) this.idx.push(cVert, startV + j, startV + i);
          else this.idx.push(cVert, startV + i, startV + j);
        }
      }
    }
  }

  addWheelWellLiner(cx, cy, rWell, zInner, zOuter, side, segs = 32) {
    const base = this.pos.length / 3;
    const aStart = -0.14;
    const aEnd = Math.PI + 0.14;
    for (let i = 0; i <= segs; i++) {
      const a = aStart + (i / segs) * (aEnd - aStart);
      const ca = Math.cos(a),
        sa = Math.sin(a);
      const x = cx + ca * rWell;
      const y = cy + sa * rWell;
      const nx = -ca,
        ny = -sa;
      this.pos.push(x, y, side * zInner, x, y, side * zOuter);
      this.nrm.push(nx, ny, 0, nx, ny, 0);
      this.uv.push(i / segs, 0, i / segs, 1);
    }
    for (let i = 0; i < segs; i++) {
      const k = base + i * 2;
      if (side > 0) this.idx.push(k, k + 2, k + 3, k, k + 3, k + 1);
      else this.idx.push(k, k + 3, k + 2, k, k + 1, k + 3);
    }
  }
}

function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}
function lerp(a, b, t) {
  return a + (b - a) * t;
}
function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}
function evalCurve(pts, x) {
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[i + 1];
    if (x <= x1) {
      const t = (x - x0) / (x1 - x0);
      const s = t * t * (3 - 2 * t);
      return y0 + (y1 - y0) * s;
    }
  }
  return pts[pts.length - 1][1];
}

// ---- Materiales PBR puros (0 texturas, 0 publicidades) ----
const bodyPapaya = new PrimBuilder(); // 0: Pintura Naranja Papaya Volcano Metálico
const bodyCarbon = new PrimBuilder(); // 1: Fibra de carbono vista twill 2x2 (door-blades, splitter, difusor, MonoCell)
const bodyTrimDark = new PrimBuilder(); // 2: Negro técnico satinado (rejillas, pasos rueda, jaula FIA)
const glassCabin = new PrimBuilder(); // 3: Cúpula acristalada y cubierta motor V8
const glassHeadlight = new PrimBuilder(); // 4: Lentes boomerang de faros
const headlights = new PrimBuilder(); // 5: Firma LED boomerang "Speedmark" + proyectores
const taillights = new PrimBuilder(); // 6: Doble barra horizontal LED trasera 650S + luz lluvia FIA
const interiorAlcantara = new PrimBuilder(); // 7: Alcántara Antracita oscura de competición
const interiorSlate = new PrimBuilder(); // 8: Cuero Técnico Gris Grafito / Titanio oscuro
const interiorPapaya = new PrimBuilder(); // 9: Cuero / Costuras / Arneses Naranja Papaya
const bodyMetal = new PrimBuilder(); // 10: Aluminio CNC / Titanio cepillado (escapes, motor V8, pedales)
const cockpitLeds = new PrimBuilder(); // 11: Telemetría IRIS / DDU luminosa
const bodyCalipers = new PrimBuilder(); // 12: Pinzas de freno Naranja Papaya / Oro anodizado
const bodyMirrorGlass = new PrimBuilder(); // 13: Espejos retrovisores físicos
const wheelTire = new PrimBuilder(); // 14: Neumático slick limpio
const wheelRim = new PrimBuilder(); // 15: Llanta forjada 10 radios Stealth Gunmetal
const wheelBrakeDisc = new PrimBuilder(); // 16: Disco carbocerámico perforado

// ---- Dimensiones anatómicas 650S GT3 (4.64 m x 2.04 m x 1.16 m, batalla 2.684 m) ----
const X_REAR = -2.26;
const X_FRONT = 2.34;
const WHEEL_R = 0.346;
const RIDE_DROP = 0.024;
const XF_HUB = 1.280;
const XR_HUB = -1.404;
const HUBS = [
  { x: XF_HUB, y: WHEEL_R, z: -0.854, front: true, side: -1 },
  { x: XF_HUB, y: WHEEL_R, z: 0.854, front: true, side: 1 },
  { x: XR_HUB, y: WHEEL_R, z: -0.843, front: false, side: -1 },
  { x: XR_HUB, y: WHEEL_R, z: 0.843, front: false, side: 1 },
];

// Planta esculpida 650S GT3: morro afilado en V redondeada, aletas anchas 1.02 m, cintura muy entallada para los door-blades
const HW_CURVE = [
  [-2.26, 0.84],
  [-2.05, 0.96],
  [-1.70, 1.015],
  [-1.404, 1.022], // Aleta trasera ancha GT3
  [-0.90, 1.005],
  [-0.35, 0.942], // Cintura entallada delante de la toma lateral
  [0.25, 0.948],
  [0.85, 1.008],
  [1.280, 1.022], // Aleta delantera ancha GT3
  [1.64, 0.995],
  [1.94, 0.915],
  [2.16, 0.785],
  [2.28, 0.635],
  [2.34, 0.495],
];

function hwAt(x) {
  return evalCurve(HW_CURVE, x);
}

// Línea de cintura baja de superdeportivo motor central con arcos de rueda marcados
function beltYAt(x) {
  if (x <= 0.85) {
    const pts = [
      [-2.26, 0.825], // Zaga alta rectangular Kamm-tail típica 650S
      [-1.85, 0.855],
      [-1.404, 0.885], // Cresta sobre rueda trasera
      [-0.95, 0.845],
      [-0.25, 0.795], // Cintura baja de puerta diedra
      [0.45, 0.790],
      [0.85, 0.812],
    ];
    return evalCurve(pts, x);
  }
  const t = clamp((x - 0.85) / (X_FRONT - 0.85), 0, 1);
  const baseDrop = 0.812 - 0.485 * Math.pow(t, 2.05);
  const frontArchCrest = 0.068 * Math.exp(-Math.pow((x - 1.32) / 0.38, 2));
  return baseDrop + frontArchCrest;
}

const SIDE_TOP_TUMBLE = Math.sin(Math.PI * 0.86) * 0.038 - 0.084;
function topEdgeZ(x) {
  return hwAt(x) + SIDE_TOP_TUMBLE;
}

function flankZAbs(x, v) {
  const hw = hwAt(x);
  // Profunda cavidad lateral esculpida para el enorme Door-Blade de carbono del 650S GT3 (x = -0.85 .. +0.78)
  const bladeChannel =
    -0.095 *
    smoothstep(-0.92, -0.72, x) *
    (1 - smoothstep(0.55, 0.85, x)) *
    Math.sin(clamp(v * 1.18, 0, 1) * Math.PI);
  const tumble =
    Math.sin(v * Math.PI * 0.86) * 0.038 - (1 - v) * (1 - v) * 0.042;
  const topRoll = v > 0.64 ? -0.084 * Math.pow((v - 0.64) / 0.36, 1.8) : 0;
  const weldFade = 1 - smoothstep(0.85, 1.0, v);
  return hw + bladeChannel * weldFade + tumble + topRoll;
}

// Doble canal profundo de extracción de radiador en el capó + cuencas boomerang de faros 650S GT3
function hoodVentDepth(x, z) {
  const az = Math.abs(z);
  let d = 0;
  if (x >= 1.20 && x <= 1.82) {
    const tx = smoothstep(1.20, 1.32, x) * (1 - smoothstep(1.66, 1.82, x));
    const tz = smoothstep(0.045, 0.09, az) * (1 - smoothstep(0.28, 0.36, az));
    d -= 0.058 * tx * tz;
  }
  // Cuenca boomerang hundida bajo el faro Speedmark (evita que la chapa naranja asome bajo la lente!)
  if (x >= 1.72 && x <= 2.18 && az >= 0.42) {
    const zCenter = lerp(0.79, 0.45, clamp((x - 1.75) / 0.40, 0, 1));
    const distZ = Math.abs(az - zCenter);
    const maskX = smoothstep(1.72, 1.78, x) * (1 - smoothstep(2.12, 2.18, x));
    const maskZ = 1 - smoothstep(0.035, 0.085, distZ);
    d -= 0.038 * maskX * maskZ;
  }
  return d;
}

function hoodSurfaceY(x, z) {
  const yE = beltYAt(x);
  const ze = Math.max(0.06, topEdgeZ(x));
  const zn = clamp(Math.abs(z) / ze, 0, 1);
  const tFront = clamp((x - 0.85) / (X_FRONT - 0.85), 0, 1);
  // Aletas musculosas sobre ruedas + morro central bajo afilado estilo McLaren P1/650S
  const archCrown =
    0.038 *
    Math.sin(Math.pow(zn, 1.3) * Math.PI) *
    smoothstep(0.40, 0.70, zn) *
    Math.sin(clamp(tFront * 1.15, 0, 1) * Math.PI);
  const centerValley =
    -0.052 *
    Math.pow(1 - smoothstep(0.0, 0.68, zn), 1.3) *
    Math.sin(Math.pow(tFront, 0.8) * Math.PI * 0.92);
  return yE + archCrown + centerValley + hoodVentDepth(x, z);
}

// Cúpula cabina adelantada 650S (posición cockpitCam adelantada X = +0.06, altura techo 1.16 m)
const ROOF_X_FRONT = 0.48;
const ROOF_X_REAR = -0.38;
function roofYCenter(x) {
  return 1.186 - 0.145 * Math.pow(x - 0.04, 2);
}
function roofYEdge(x) {
  return roofYCenter(x) - 0.030;
}
function roofZEdge(x) {
  return 0.545 - 0.025 * Math.pow(x - 0.04, 2);
}

function wheelArchCutY(x, zAbs) {
  let archY = 0;
  const rArch = WHEEL_R + 0.033;
  const yCenterPreDrop = WHEEL_R + RIDE_DROP;
  for (const wx of [XF_HUB, XR_HUB]) {
    const dx = x - wx;
    if (Math.abs(dx) < rArch && zAbs > 0.64) {
      const h = yCenterPreDrop + Math.sqrt(Math.max(0, rArch * rArch - dx * dx));
      if (h > archY) archY = h;
    }
  }
  return archY;
}

// ============================================================================
// 1. FLANCOS PAPAYA + ICÓNICOS DOOR-BLADES LATERALES GIGANTES EN FIBRA DE CARBONO (650S GT3)
// ============================================================================
{
  const NV = 18;
  const xSet = new Set();
  for (let i = 0; i <= 68; i++) {
    xSet.add(Number(lerp(X_REAR, X_FRONT, i / 68).toFixed(4)));
  }
  for (const wx of [XF_HUB, XR_HUB]) {
    for (let k = -12; k <= 12; k++) {
      const a = (k / 12) * (Math.PI * 0.5);
      xSet.add(Number(clamp(wx + Math.sin(a) * 0.38, X_REAR, X_FRONT).toFixed(4)));
    }
  }
  const xs = Array.from(xSet).sort((a, b) => a - b);
  const NX = xs.length - 1;

  for (const side of [-1, 1]) {
    const grid = [];
    for (let i = 0; i <= NX; i++) {
      const x = xs[i];
      const hw = hwAt(x);
      const yBelt = beltYAt(x);
      const yFloor = x < -1.85 ? lerp(0.092, 0.22, (-1.85 - x) / (-1.85 - X_REAR)) : 0.092;
      const yBot = Math.max(yFloor, wheelArchCutY(x, hw));
      const row = [];
      for (let j = 0; j <= NV; j++) {
        const v = j / NV;
        row.push([x, lerp(yBot, yBelt, v), side * flankZAbs(x, v)]);
      }
      grid.push(row);
    }
    bodyPapaya.addGrid(grid, side === -1);

    bodyTrimDark.addWheelWellLiner(XF_HUB, WHEEL_R + RIDE_DROP, WHEEL_R + 0.032, 0.55, 0.99, side, 32);
    bodyTrimDark.addWheelWellLiner(XR_HUB, WHEEL_R + RIDE_DROP, WHEEL_R + 0.032, 0.54, 1.00, side, 32);

    // ENORME DOOR-BLADE AERODINÁMICO DE FIBRA DE CARBONO DEL 650S GT3:
    // Nace detrás de la rueda delantera (x=+0.84) como faldón/cuchilla y sube formando la gran pala de toma lateral (x=-0.92)
    const bladeRings = [];
    const bladeStations = [
      // [x, yBot, yTop, zInnerAbs, zOuterAbs]
      [0.86, 0.084, 0.42, 0.92, 1.005],
      [0.52, 0.084, 0.38, 0.89, 0.975],
      [0.05, 0.084, 0.44, 0.87, 0.965],
      [-0.42, 0.084, 0.68, 0.86, 0.985],
      [-0.78, 0.084, 0.79, 0.88, 1.012],
      [-0.96, 0.088, 0.81, 0.93, 1.016],
    ];
    for (const [bx, y0, y1, zInA, zOutA] of bladeStations) {
      const zIn = side * zInA;
      const zOut = side * zOutA;
      const ring = [
        [bx, y0, zIn],
        [bx, y0, zOut],
        [bx, lerp(y0, y1, 0.65), side * (zOutA + 0.012)],
        [bx, y1, zOut],
        [bx, y1 - 0.015, zIn],
      ];
      bladeRings.push(side > 0 ? ring : ring.slice().reverse());
    }
    bodyCarbon.addLoft(bladeRings, true, true);

    // Boca oscura profunda del radiador lateral detrás del door-blade (x = -0.76)
    bodyTrimDark.addBox(-0.82, -0.56, 0.32, 0.75, side * 0.80, side * 0.94);

    // Extractor vertical de carbono tras el paso de rueda delantero
    bodyCarbon.addBox(0.82, 0.91, 0.14, 0.54, side * 0.92, side * 0.99);
  }
}

// ============================================================================
// 2. CAPÓ CON DOBLE EXTRACTOR PROFUNDO, BRANQUIAS GT3 Y FAROS BOOMERANG "SPEEDMARK" (650S)
// ============================================================================
{
  const NX = 50;
  const NZ = 44;
  const hoodGrid = [];
  for (let i = 0; i <= NX; i++) {
    const x = lerp(0.85, X_FRONT, i / NX);
    const ze = topEdgeZ(x);
    const row = [];
    for (let j = 0; j <= NZ; j++) {
      const z = lerp(-ze, ze, j / NZ);
      row.push([x, hoodSurfaceY(x, z), z]);
    }
    hoodGrid.push(row);
  }
  bodyPapaya.addGrid(hoodGrid, true);

  for (const side of [-1, 1]) {
    // Revestimiento en carbono de las dos fosas de extracción del capó 650S GT3
    const ventFloor = [];
    for (let ix = 0; ix <= 8; ix++) {
      const u = ix / 8;
      const vx = lerp(1.25, 1.76, u);
      const zA = Math.min(side * 0.065, side * lerp(0.32, 0.25, u));
      const zB = Math.max(side * 0.065, side * lerp(0.32, 0.25, u));
      const row = [];
      for (let iz = 0; iz <= 6; iz++) {
        const vz = lerp(zA, zB, iz / 6);
        row.push([vx, hoodSurfaceY(vx, vz) + 0.002, vz]);
      }
      ventFloor.push(row);
    }
    bodyCarbon.addGrid(ventFloor, true);

    for (const lx of [1.36, 1.50, 1.64]) {
      const zA = Math.min(side * 0.07, side * 0.27);
      const zB = Math.max(side * 0.07, side * 0.27);
      const yB = hoodSurfaceY(lx, side * 0.17);
      bodyCarbon.addGrid(
        [
          [
            [lx - 0.02, yB + 0.001, zA],
            [lx - 0.02, yB + 0.001, zB],
          ],
          [
            [lx + 0.02, yB + 0.024, zA],
            [lx + 0.02, yB + 0.024, zB],
          ],
        ],
        true,
      );
    }

    // Branquias dentadas de carbono enrasadas sobre las aletas delanteras (x = 1.10 .. 1.44)
    const louverBed = [];
    for (let ix = 0; ix <= 6; ix++) {
      const lx = lerp(1.10, 1.45, ix / 6);
      const zA = Math.min(side * 0.68, side * 0.80);
      const zB = Math.max(side * 0.68, side * 0.80);
      louverBed.push([
        [lx, hoodSurfaceY(lx, zA) + 0.0015, zA],
        [lx, hoodSurfaceY(lx, zB) + 0.0015, zB],
      ]);
    }
    bodyTrimDark.addGrid(louverBed, true);
    for (let k = 0; k < 6; k++) {
      const lx = lerp(1.12, 1.43, k / 5);
      const zA = Math.min(side * 0.685, side * 0.795);
      const zB = Math.max(side * 0.685, side * 0.795);
      const yA = hoodSurfaceY(lx, zA);
      const yB = hoodSurfaceY(lx, zB);
      bodyCarbon.addGrid(
        [
          [
            [lx + 0.015, yA + 0.001, zA],
            [lx + 0.015, yB + 0.001, zB],
          ],
          [
            [lx - 0.012, yA + 0.009, zA],
            [lx - 0.012, yB + 0.009, zB],
          ],
        ],
        true,
      );
    }

    // FAROS BOOMERANG ("SPEEDMARK") INCONFUNDIBLES DEL 650S GT3 (x = 1.72 .. 2.18, z = ±0.46 .. ±0.82)
    const boomOuter = [
      [2.16, side * 0.46],
      [2.10, side * 0.62],
      [1.96, side * 0.77],
      [1.75, side * 0.83],
    ];
    const boomInner = [
      [2.08, side * 0.44],
      [2.00, side * 0.56],
      [1.88, side * 0.67],
      [1.74, side * 0.75],
    ];
    const hGrid = [];
    const lGrid = [];
    for (let i = 0; i < boomOuter.length; i++) {
      const [xo, zo] = boomOuter[i];
      const [xi, zi] = boomInner[i];
      const rowH = [];
      const rowL = [];
      for (let j = 0; j <= 6; j++) {
        const u = j / 6;
        const px = side > 0 ? lerp(xi, xo, u) : lerp(xo, xi, u);
        const pz = side > 0 ? lerp(zi, zo, u) : lerp(zo, zi, u);
        const py = hoodSurfaceY(px, pz);
        const pyFlush = py - hoodVentDepth(px, pz);
        rowH.push([px, py + 0.003, pz]);
        rowL.push([px, pyFlush + 0.003, pz]);
      }
      hGrid.push(rowH);
      lGrid.push(rowL);
    }
    bodyTrimDark.addGrid(hGrid, false);
    glassHeadlight.addGrid(lGrid, false);

    // Firma luminosa LED en forma de Boomerang / Speedmark (arco exterior que gira en gancho hacia adentro)
    const speedmarkLed = [
      [2.14, side * 0.46],
      [2.07, side * 0.63],
      [1.94, side * 0.76],
      [1.77, side * 0.80],
      [1.83, side * 0.71],
      [1.97, side * 0.60],
    ].map(([px, pz]) => [px, hoodSurfaceY(px, pz) - hoodVentDepth(px, pz) - 0.010, pz]);
    headlights.addCurvedPipe(speedmarkLed, 0.0085, 0.0065, 8, 2);

    // Proyector bi-LED principal anidado dentro del boomerang
    const prX = 1.98,
      prZ = side * 0.62;
    headlights.addSphere(prX, hoodSurfaceY(prX, prZ) - hoodVentDepth(prX, prZ) - 0.008, prZ, 0.019, 8, 12);
  }
}

// ============================================================================
// 3. MORRO 650S GT3 CON COLMILLOS DE CARBONO P1/650S, GRAN SPLITTER Y CANARDS
// ============================================================================
{
  // Fascia delantera redondeada en punta + respaldo oscuro sellado al 100%
  bodyTrimDark.addBox(X_FRONT - 0.18, X_FRONT - 0.02, 0.095, 0.30, -0.66, 0.66);

  const frontFascia = [];
  for (let iv = 0; iv <= 10; iv++) {
    const v = iv / 10;
    const row = [];
    for (let j = 0; j <= 34; j++) {
      const s = lerp(-1, 1, j / 34);
      const zeTop = topEdgeZ(X_FRONT);
      const zBot = flankZAbs(X_FRONT, 0);
      const z = s * lerp(zBot, zeTop, v);
      const noseProtrude = (1 - s * s) * 0.095 * Math.sin(v * Math.PI * 0.82);
      const x = X_FRONT + noseProtrude - (1 - v) * 0.032;
      const yTop = hoodSurfaceY(X_FRONT, clamp(z, -zeTop, zeTop));
      row.push([x, lerp(0.100, yTop, v), z]);
    }
    frontFascia.push(row);
  }
  bodyPapaya.addGrid(frontFascia, false);

  // Dos enormes bocas laterales en boomerang de carbono del paragolpes 650S empotradas tras el labio
  const lowerGrille = [];
  for (let iv = 0; iv <= 5; iv++) {
    const v = iv / 5;
    const hwM = lerp(0.56, 0.48, v);
    const row = [];
    for (let iz = 0; iz <= 24; iz++) {
      const s = lerp(-1, 1, iz / 24);
      const z = s * hwM;
      const x = X_FRONT + (1 - s * s) * 0.042 - 0.022;
      row.push([x, lerp(0.102, 0.258, v), z]);
    }
    lowerGrille.push(row);
  }
  bodyTrimDark.addGrid(lowerGrille, false);

  // "Colmillos" diagonales en Naranja Papaya bajando desde la punta central hacia el splitter
  for (const side of [-1, 1]) {
    const fang = [
      [
        [X_FRONT + 0.065, 0.285, side * 0.08],
        [X_FRONT + 0.055, 0.285, side * 0.18],
      ],
      [
        [X_FRONT + 0.035, 0.105, side * 0.24],
        [X_FRONT + 0.025, 0.105, side * 0.34],
      ],
    ];
    bodyPapaya.addGrid(fang, side === -1);
  }

  // Gran splitter delantero GT3 en fibra de carbono con quilla central elevada
  const splitRings = [];
  for (let j = 0; j <= 34; j++) {
    const s = lerp(-1, 1, j / 34);
    const a = Math.abs(s);
    const z = s * 0.95;
    const xFront = X_FRONT + 0.135 - Math.pow(a, 1.9) * 0.28;
    const xBack = xFront - 0.28;
    const centerRaise = (1 - smoothstep(0.0, 0.26, a)) * 0.018;
    splitRings.push([
      [xBack, 0.098 + centerRaise, z],
      [xFront - 0.012, 0.096 + centerRaise, z],
      [xFront, 0.088 + centerRaise, z],
      [xFront - 0.010, 0.079, z],
      [xBack, 0.079, z],
    ]);
  }
  bodyCarbon.addLoft(splitRings, true, true);

  // Canards delanteros anchos 650S GT3
  for (const side of [-1, 1]) {
    for (const [yOff, xShift] of [
      [0.0, 0.0],
      [0.078, -0.048],
    ]) {
      const xF = 2.16 + xShift,
        xB = 1.88 + xShift;
      const vF = 0.25 + yOff,
        vB = 0.35 + yOff;
      const zInF = side * (flankZAbs(xF, vF) - 0.015);
      const zInB = side * (flankZAbs(xB, vB) - 0.015);
      const zOutF = side * (flankZAbs(xF, vF) + 0.072);
      const zOutB = side * (flankZAbs(xB, vB) + 0.080);
      const cA = [
        [xF, 0.175 + yOff, zInF],
        [xB, 0.248 + yOff, zInB],
        [xB, 0.259 + yOff, zInB],
        [xF, 0.186 + yOff, zInF],
      ];
      const cB = [
        [xF - 0.03, 0.188 + yOff, zOutF],
        [xB + 0.01, 0.268 + yOff, zOutB],
        [xB + 0.01, 0.278 + yOff, zOutB],
        [xF - 0.03, 0.198 + yOff, zOutF],
      ];
      bodyCarbon.addLoft(side === 1 ? [cA, cB] : [cB, cA], true, true);
    }
  }
}

// ============================================================================
// 4. CABINA EN LÁGRIMA ADELANTADA + CONTRAFUEGOS TRASEROS + LUNETA SOBRE MOTOR V8 3.8L BITURBO
// ============================================================================
{
  function roofFrontX(zn) {
    return ROOF_X_FRONT + (1 - zn * zn) * 0.075;
  }

  // Techo en Naranja Papaya con panel central en fibra de carbono
  {
    const grid = [];
    for (let i = 0; i <= 16; i++) {
      const u = i / 16;
      const row = [];
      for (let j = 0; j <= 12; j++) {
        const s = lerp(-1, 1, j / 12);
        const zn = Math.abs(s);
        const x = lerp(ROOF_X_REAR, roofFrontX(zn), u);
        const ze = roofZEdge(x);
        row.push([x, lerp(roofYCenter(x), roofYEdge(x), zn * zn), s * ze]);
      }
      grid.push(row);
    }
    bodyPapaya.addGrid(grid, true);
  }

  for (const side of [-1, 1]) {
    // Pilar A fino en carbono oscuro estilo visera McLaren
    const pAPts = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      const x = lerp(0.92, ROOF_X_FRONT + 0.01, t);
      const y =
        lerp(beltYAt(0.92) - 0.004, roofYEdge(ROOF_X_FRONT) - 0.004, t) +
        Math.sin(t * Math.PI) * 0.025;
      const z = side * lerp(topEdgeZ(0.92) - 0.048, roofZEdge(ROOF_X_FRONT) - 0.008, t);
      pAPts.push([x, y, z]);
    }
    bodyCarbon.addCurvedPipe(pAPts, 0.020, 0.017, 10, 1);

    // Pilar B inclinado en carbono
    bodyCarbon.addTube(
      [-0.36, beltYAt(-0.36), side * (topEdgeZ(-0.36) - 0.045)],
      [ROOF_X_REAR + 0.01, roofYEdge(ROOF_X_REAR) - 0.008, side * (roofZEdge(ROOF_X_REAR) - 0.010)],
      0.018,
      0.015,
      8,
    );

    // Contrafuertes traseros (flying buttresses sólidos 650S) desde el techo hasta la zaga flanqueando la cubierta V8
    const buttressGrid = [];
    for (let i = 0; i <= 16; i++) {
      const t = i / 16;
      const x = lerp(ROOF_X_REAR, X_REAR + 0.02, t);
      const yIn = lerp(roofYEdge(ROOF_X_REAR), 0.835, Math.pow(t, 0.82));
      const zIn = side * lerp(roofZEdge(ROOF_X_REAR) - 0.02, 0.48, t);
      const yOut = beltYAt(x);
      const zOut = side * topEdgeZ(x);
      const row =
        side === 1
          ? [
              [x, yIn, zIn],
              [x, lerp(yIn, yOut, 0.45) + 0.012, lerp(zIn, zOut, 0.48)],
              [x, yOut, zOut],
            ]
          : [
              [x, yOut, zOut],
              [x, lerp(yIn, yOut, 0.45) + 0.012, lerp(zIn, zOut, 0.48)],
              [x, yIn, zIn],
            ];
      buttressGrid.push(row);
    }
    bodyPapaya.addGrid(buttressGrid, true);
  }

  // Parabrisas panorámico envolvente + limpiaparabrisas central vertical
  {
    const wsGrid = [];
    for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      const hw = lerp(roofZEdge(ROOF_X_FRONT) - 0.008, topEdgeZ(0.92) - 0.050, t);
      const row = [];
      for (let j = 0; j <= 18; j++) {
        const s = lerp(-1, 1, j / 18);
        const s2 = s * s;
        const xTop = roofFrontX(Math.abs(s));
        const xBot = 0.92 + (1 - s2) * 0.16;
        const x = lerp(xTop, xBot, t);
        const yC =
          lerp(roofYCenter(xTop) - 0.005, beltYAt(0.92) + 0.008, t) +
          Math.sin(t * Math.PI) * 0.028;
        row.push([x, yC - s2 * 0.026, s * hw]);
      }
      wsGrid.push(row);
    }
    glassCabin.addGrid(wsGrid, true);
    bodyTrimDark.addTube([1.05, 0.822, 0.0], [0.54, 1.135, 0.01], 0.007, 0.006, 6);
  }

  // Ventanillas laterales de las puertas diedras
  for (const side of [-1, 1]) {
    const winXs = [-0.36, -0.10, 0.18, 0.48, 0.70, 0.91];
    const winGrid = [];
    for (const x of winXs) {
      let yTop, zTopAbs;
      if (x >= ROOF_X_FRONT) {
        const u = (x - ROOF_X_FRONT) / (0.92 - ROOF_X_FRONT);
        yTop = lerp(roofYEdge(ROOF_X_FRONT) - 0.010, beltYAt(0.92) + 0.004, u) + Math.sin(u * Math.PI) * 0.022;
        zTopAbs = lerp(roofZEdge(ROOF_X_FRONT) - 0.010, topEdgeZ(0.92) - 0.050, u);
      } else {
        yTop = roofYEdge(x) - 0.010;
        zTopAbs = roofZEdge(x) - 0.010;
      }
      const yBot = beltYAt(x) + 0.004;
      const zBotAbs = topEdgeZ(x) - 0.046;
      winGrid.push([
        [x, yBot, side * zBotAbs],
        [x, lerp(yBot, yTop, 0.52), side * (lerp(zBotAbs, zTopAbs, 0.52) + 0.010)],
        [x, yTop, side * zTopAbs],
      ]);
    }
    glassCabin.addGrid(winGrid, side === -1);
  }

  // Luneta trasera plana inclinada mostrando el motor M838T V8 3.8L Biturbo
  {
    const engGlass = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      const x = lerp(-1.72, ROOF_X_REAR, t);
      const y = lerp(0.845, roofYCenter(ROOF_X_REAR) - 0.010, Math.pow(t, 0.85));
      const hw = lerp(0.45, roofZEdge(ROOF_X_REAR) - 0.025, t);
      const row = [];
      for (let j = 0; j <= 8; j++) {
        const s = lerp(-1, 1, j / 8);
        row.push([x, y - s * s * 0.012, s * hw]);
      }
      engGlass.push(row);
    }
    glassCabin.addGrid(engGlass, true);

    // Cubierta trasera de carbono entre la luneta del V8 y el borde Kamm-tail (-2.26 .. -1.72)
    const rearDeck = [];
    for (let i = 0; i <= 6; i++) {
      const x = lerp(X_REAR, -1.72, i / 6);
      const row = [];
      for (let j = 0; j <= 8; j++) {
        const z = lerp(-0.48, 0.48, j / 8);
        row.push([x, 0.838 - z * z * 0.015, z]);
      }
      rearDeck.push(row);
    }
    bodyCarbon.addGrid(rearDeck, true);
  }
}

// ============================================================================
// 5. ZAGA ABIERTA 650S GT3: REJILLA COMPLETA, DOBLE TIRA HORIZONTAL LED, ESCAPES MEDIO-ALTOS, DIFUSOR Y ALERÓN GT3
// ============================================================================
{
  // Marco perimetral y mejillas traseras en Naranja Papaya
  const rearTop = [];
  for (let iv = 0; iv <= 3; iv++) {
    const y = lerp(0.77, 0.832, iv / 3);
    const row = [];
    for (let iz = 0; iz <= 20; iz++) {
      const s = lerp(-1, 1, iz / 20);
      row.push([X_REAR - (1 - s * s) * 0.03, y, s * topEdgeZ(X_REAR)]);
    }
    rearTop.push(row);
  }
  bodyPapaya.addGrid(rearTop, true);

  for (const side of [-1, 1]) {
    const cheek = [];
    for (let iv = 0; iv <= 10; iv++) {
      const v = iv / 10;
      const y = lerp(0.22, 0.825, v);
      const zOut = side * flankZAbs(X_REAR, v);
      const zIn = side * Math.min(0.75, Math.abs(zOut) - 0.02);
      cheek.push(
        side > 0
          ? [
              [X_REAR - 0.015, y, zIn],
              [X_REAR, y, zOut],
            ]
          : [
              [X_REAR, y, zOut],
              [X_REAR - 0.015, y, zIn],
            ],
      );
    }
    bodyPapaya.addGrid(cheek, true);
  }

  // Gran panel de rejilla abierta trasera de lado a lado (rasgo icónico MP4-12C / 650S)
  bodyTrimDark.addBox(X_REAR - 0.01, X_REAR + 0.06, 0.35, 0.775, -0.77, 0.77);
  for (const gy of [0.42, 0.49, 0.56, 0.63, 0.70]) {
    bodyCarbon.addBox(X_REAR - 0.022, X_REAR + 0.01, gy - 0.004, gy + 0.004, -0.75, 0.75);
  }

  // PILOTOS TRASEROS HORIZONTALES DE DOBLE BARRA LED DEL 650S INTEGRADOS EN LA REJILLA
  for (const side of [-1, 1]) {
    const zIn = side * 0.38;
    const zOut = side * 0.755;
    const zA = Math.min(zIn, zOut),
      zB = Math.max(zIn, zOut);
    // Dos lamas horizontales rojas paralelas muy finas y nítidas
    taillights.addBox(X_REAR - 0.032, X_REAR - 0.005, 0.728, 0.744, zA, zB);
    taillights.addBox(X_REAR - 0.032, X_REAR - 0.005, 0.684, 0.700, zA, zB);
    // Pequeño puente exterior uniendo ambas barras
    taillights.addBox(
      X_REAR - 0.032,
      X_REAR - 0.005,
      0.684,
      0.744,
      side > 0 ? zB - 0.018 : zA,
      side > 0 ? zB : zA + 0.018,
    );
    // Tira ámbar/blanca fina entre las dos barras rojas
    headlights.addBox(X_REAR - 0.028, X_REAR - 0.006, 0.709, 0.718, side > 0 ? zA + 0.08 : zA, side > 0 ? zB : zB - 0.08);
  }

  // DOS CAÑONES DE ESCAPE CIRCULARES MEDIO-ALTOS SALIENDO A TRAVÉS DE LA REJILLA (Y = 0.53, Z = ±0.23)
  for (const side of [-1, 1]) {
    const ez = side * 0.23;
    const ey = 0.535;
    bodyCarbon.addTube([X_REAR + 0.05, ey, ez], [X_REAR - 0.028, ey, ez], 0.064, 0.062, 20, false);
    bodyMetal.addTube([X_REAR + 0.08, ey, ez], [X_REAR - 0.052, ey, ez], 0.050, 0.048, 20, false);
    bodyTrimDark.addTube([X_REAR + 0.06, ey, ez], [X_REAR - 0.048, ey, ez], 0.042, 0.041, 18, false);
  }
  // Luz central de lluvia FIA
  taillights.addBox(X_REAR - 0.035, X_REAR - 0.012, 0.39, 0.455, -0.028, 0.028);

  // Difusor trasero GT3 de 6 aletas + suelo plano
  {
    bodyCarbon.addBox(-1.66, X_FRONT - 0.16, 0.080, 0.100, -0.76, 0.76);
    const diffRamp = [];
    for (let ix = 0; ix <= 10; ix++) {
      const t = ix / 10;
      const x = lerp(-1.66, X_REAR - 0.045, t);
      const y = lerp(0.082, 0.348, t * t * 0.62 + t * 0.38);
      diffRamp.push([
        [x, y, -0.76],
        [x, y, 0.76],
      ]);
    }
    bodyCarbon.addGrid(diffRamp, true);
    bodyCarbon.addBox(X_REAR - 0.052, X_REAR + 0.01, 0.338, 0.360, -0.77, 0.77);

    for (const fz of [-0.65, -0.43, -0.21, 0.21, 0.43, 0.65]) {
      const finRings = [];
      for (let ix = 0; ix <= 6; ix++) {
        const t = ix / 6;
        const x = lerp(-1.60, X_REAR - 0.058, t);
        const yTop = lerp(0.088, 0.345, t * t * 0.62 + t * 0.38);
        const yBot = lerp(0.080, 0.125, t * t);
        finRings.push([
          [x, yBot, fz - 0.0055],
          [x, yTop, fz - 0.0055],
          [x, yTop, fz + 0.0055],
          [x, yBot, fz + 0.0055],
        ]);
      }
      bodyCarbon.addLoft(finRings, true, true);
    }
  }

  // ALERÓN TRASERO 650S GT3 (soportes inferiores rectos de aluminio negro/carbono anclados a la zaga + grandes endplates)
  {
    const wingY = 1.155;
    const wingHalfZ = 0.96;
    const chord = 0.295;
    const wingRings = [];
    for (let j = 0; j <= 26; j++) {
      const s = lerp(-1, 1, j / 26);
      const z = s * wingHalfZ;
      const sweep = s * s * 0.025;
      const ring = [];
      for (let k = 0; k < 14; k++) {
        const a = (k / 14) * Math.PI * 2;
        const u = 0.5 * (1 - Math.cos(a));
        const thick = 0.016 * Math.sin(u * Math.PI) * (1 - 0.3 * u);
        const yOff = (a <= Math.PI ? thick : -thick * 0.7) + u * 0.038;
        ring.push([-1.98 - u * chord - sweep, wingY + yOff, z]);
      }
      wingRings.push(ring);
    }
    bodyCarbon.addLoft(wingRings, true, true);

    for (const side of [-1, 1]) {
      const sz = side * 0.30;
      // Pilón inferior inclinado hacia atrás típico del 650S GT3 (anclado por debajo del ala)
      const pylonPoly = [
        [-1.92, 0.835],
        [-2.04, 1.155],
        [-2.20, 1.168],
        [-2.10, 0.835],
      ];
      bodyCarbon.addLoft(
        [
          pylonPoly.map(([x, y]) => [x, y, sz - 0.009]),
          pylonPoly.map(([x, y]) => [x, y, sz + 0.009]),
        ],
        true,
        true,
      );
      bodyMetal.addBox(-2.12, -1.91, 0.832, 0.852, sz - 0.015, sz + 0.015);

      // Endplates rectangulares barridos del 650S GT3 con ranuras inferiores
      const ez = side * wingHalfZ;
      const epPoly = [
        [-1.93, 1.07],
        [-1.96, 1.215],
        [-2.35, 1.228],
        [-2.38, 0.99],
        [-2.16, 0.99],
        [-2.08, 1.05],
      ];
      bodyCarbon.addLoft(
        [
          epPoly.map(([x, y]) => [x, y, ez - 0.0065]),
          epPoly.map(([x, y]) => [x, y, ez + 0.0065]),
        ],
        true,
        true,
      );
    }
  }
}

// ============================================================================
// 6. RETROVISORES SOBRE BRAZOS LARGOS AERODINÁMICOS DE CARBONO (ESTILO 650S)
// ============================================================================
for (const side of [-1, 1]) {
  const zDoor = side * (topEdgeZ(0.66) - 0.02);
  const mx = 0.56,
    my = 0.915,
    mz = side * 0.995;
  bodyCarbon.addCurvedPipe(
    [
      [0.68, 0.805, zDoor],
      [0.62, 0.875, side * 0.90],
      [mx + 0.02, my - 0.01, mz - side * 0.04],
    ],
    0.014,
    0.011,
    8,
    1,
  );
  const podRings = [];
  for (const [zOff, ry, xf] of [
    [0.91, 0.022, 0.61],
    [0.95, 0.038, 0.64],
    [1.00, 0.041, 0.645],
    [1.05, 0.034, 0.625],
    [1.08, 0.016, 0.59],
  ]) {
    const z = side * zOff;
    const xb = 0.52;
    const xm = (xf + xb) * 0.5,
      hx = (xf - xb) * 0.5;
    const ring = [];
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      ring.push([xm + Math.cos(a) * hx, my + Math.sin(a) * ry, z]);
    }
    podRings.push(side > 0 ? ring : ring.slice().reverse());
  }
  bodyCarbon.addLoft(podRings, true, true);

  const zIn = side * 0.925,
    zOut = side * 1.06;
  const nrm = [-0.985, 0.0, -side * 0.17];
  if (side > 0) {
    bodyMirrorGlass.addQuad([0.522, my - 0.026, zIn], [0.510, my - 0.026, zOut], [0.510, my + 0.026, zOut], [0.522, my + 0.026, zIn], nrm);
  } else {
    bodyMirrorGlass.addQuad([0.510, my - 0.026, zOut], [0.522, my - 0.026, zIn], [0.522, my + 0.026, zIn], [0.510, my + 0.026, zOut], nrm);
  }
}

// ============================================================================
// 7. INTERIOR MONOCELL DE FIBRA DE CARBONO + ALCÁNTARA ANTRACITA + ACENTOS PAPAYA + CONSOLA VERTICAL IRIS
// ============================================================================
{
  const STEER_Z = -0.32; // Posición piloto McLaren ligeramente más centrada en la bañera MonoCell!

  // Bañera MonoCell de fibra de carbono vista (suelo, estribos altos laterales, mamparos delantero y trasero)
  bodyCarbon.addBox(-0.56, 1.02, 0.135, 0.162, -0.70, 0.70);
  bodyCarbon.addBox(0.92, 1.02, 0.15, 0.74, -0.68, 0.68);
  bodyCarbon.addBox(-0.58, -0.48, 0.15, 0.84, -0.66, 0.66);

  // Estribos altos de entrada del chasis monocasco de carbono + paneles interiores de puerta diedra
  for (const side of [-1, 1]) {
    const zA = Math.min(side * 0.65, side * 0.74);
    const zB = Math.max(side * 0.65, side * 0.74);
    bodyCarbon.addBox(-0.48, 0.88, 0.15, 0.34, zA, zB);
    interiorAlcantara.addBox(-0.46, 0.56, 0.34, 0.70, side * 0.69, side * 0.74);
    // Costura longitudinal Papaya en la puerta + correa tirador Papaya
    interiorPapaya.addTube([-0.40, 0.56, side * 0.685], [0.72, 0.58, side * 0.685], 0.004, 0.004, 6);
    interiorPapaya.addCurvedPipe(
      [
        [0.32, 0.55, side * 0.685],
        [0.30, 0.50, side * 0.655],
        [0.32, 0.53, side * 0.685],
      ],
      0.006,
      0.006,
      6,
      1,
    );

    // Guarnicionado interior curvado del pilar A
    const aTrim = [];
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      aTrim.push([
        lerp(0.90, ROOF_X_FRONT + 0.01, t),
        lerp(beltYAt(0.92) - 0.015, roofYEdge(ROOF_X_FRONT) - 0.018, t) + Math.sin(t * Math.PI) * 0.024,
        side * lerp(topEdgeZ(0.92) - 0.068, roofZEdge(ROOF_X_FRONT) - 0.026, t),
      ]);
    }
    interiorAlcantara.addCurvedPipe(aTrim, 0.012, 0.011, 8, 1);
  }

  // Salpicadero minimalista y bajo en Alcántara Antracita con nervio Papaya y toberas tipo turbina 650S
  {
    const dashGrid = [];
    for (let ix = 0; ix <= 6; ix++) {
      const u = ix / 6;
      const x = lerp(0.56, 0.94, u);
      const y = lerp(0.715, 0.790, u);
      const row = [];
      for (let iz = 0; iz <= 16; iz++) {
        const s = lerp(-1, 1, iz / 16);
        row.push([x, y + (1 - s * s) * 0.015, s * 0.68]);
      }
      dashGrid.push(row);
    }
    interiorAlcantara.addGrid(dashGrid, false);

    // Fina línea de costura Papaya recorriendo el frente del salpicadero
    const stitch = [];
    for (let iz = 0; iz <= 16; iz++) {
      const s = lerp(-1, 1, iz / 16);
      stitch.push([0.556, 0.715 + (1 - s * s) * 0.015, s * 0.67]);
    }
    interiorPapaya.addCurvedPipe(stitch, 0.0032, 0.0032, 6, 0);
    interiorSlate.addBox(0.57, 0.90, 0.54, 0.715, -0.67, 0.67);

    // Aireadores elípticos estilo turbina en los extremos y centro
    for (const vz of [-0.58, -0.06, 0.06, 0.58]) {
      bodyMetal.addTube([0.58, 0.675, vz], [0.552, 0.675, vz], 0.028, 0.026, 16);
      bodyTrimDark.addTube([0.575, 0.675, vz], [0.550, 0.675, vz], 0.022, 0.022, 14);
    }
  }

  // CONSOLA CENTRAL FLOTANTE VERTICAL ESTRECHA ("IRIS" 650S) EN FIBRA DE CARBONO + TÚNEL ESTRECHO
  {
    bodyCarbon.addBox(-0.48, 0.36, 0.16, 0.28, -0.085, 0.085);
    const irisBridge = [
      [
        [0.56, 0.69, -0.068],
        [0.56, 0.69, 0.068],
        [0.60, 0.63, 0.075],
        [0.60, 0.63, -0.075],
      ],
      [
        [0.24, 0.29, -0.062],
        [0.24, 0.29, 0.062],
        [0.30, 0.25, 0.072],
        [0.30, 0.25, -0.072],
      ],
    ];
    bodyCarbon.addLoft(irisBridge, true, true);

    // Pantalla/panel táctil vertical IRIS + selectores rotativos Active Dynamics (Normal / Sport / Track)
    cockpitLeds.addBox(0.45, 0.54, 0.53, 0.65, -0.048, 0.048);
    bodyTrimDark.addBox(0.446, 0.535, 0.538, 0.642, -0.042, 0.042);

    // Botón rojo Engine Start + 4 diales de chasis/motor en aluminio y naranja anodizado
    interiorPapaya.addTube([0.40, 0.485, 0.0], [0.388, 0.498, 0.0], 0.015, 0.015, 14);
    for (const [bx, by, bz] of [
      [0.35, 0.43, -0.034],
      [0.35, 0.43, 0.034],
      [0.29, 0.36, -0.034],
      [0.29, 0.36, 0.034],
    ]) {
      bodyMetal.addTube([bx, by, bz], [bx - 0.012, by + 0.014, bz], 0.011, 0.010, 12);
      cockpitLeds.addSphere(bx - 0.012, by + 0.014, bz, 0.005, 6, 8);
    }
  }

  // CUADRO DIGITAL COMPACTO MONTADO SOBRE LA COLUMNA DE DIRECCIÓN + VOLANTE GT3 F1 CARBONO
  // cockpitCam = [-0.08, 0.905, -0.32] -> volante en X=0.33 queda a 41 cm exactos con visión completa!
  {
    const dduX = 0.49;
    // Capilla compacta en carbono solidaria a la columna enmarcando por encima los 9 LEDs de cambio
    const cowlRings = [];
    for (const [cx, rZ, rY] of [
      [0.495, 0.148, 0.095],
      [0.56, 0.152, 0.098],
      [0.65, 0.134, 0.078],
    ]) {
      const outer = [],
        inner = [];
      for (let k = 0; k <= 10; k++) {
        const a = (k / 10) * Math.PI;
        outer.push([cx, 0.722 + Math.sin(a) * rY, STEER_Z + Math.cos(a) * rZ]);
        inner.push([cx, 0.722 + Math.sin(a) * (rY - 0.010), STEER_Z + Math.cos(a) * (rZ - 0.010)]);
      }
      cowlRings.push([...outer, ...inner.reverse()]);
    }
    bodyCarbon.addLoft(cowlRings, true, true);

    // Pantalla Bosch/McLaren DDU + barra de 9 LEDs de revoluciones
    bodyCarbon.addBox(dduX, dduX + 0.03, 0.658, 0.778, STEER_Z - 0.125, STEER_Z + 0.125);
    cockpitLeds.addBox(dduX - 0.004, dduX + 0.002, 0.670, 0.762, STEER_Z - 0.112, STEER_Z + 0.112);
    bodyTrimDark.addBox(dduX - 0.006, dduX - 0.001, 0.678, 0.754, STEER_Z - 0.104, STEER_Z + 0.104);
    cockpitLeds.addBox(dduX - 0.008, dduX - 0.003, 0.736, 0.748, STEER_Z - 0.085, STEER_Z + 0.055);
    interiorPapaya.addBox(dduX - 0.008, dduX - 0.003, 0.736, 0.748, STEER_Z + 0.058, STEER_Z + 0.092);

    for (let i = -4; i <= 4; i++) {
      const lz = STEER_Z + i * 0.018;
      const m = Math.abs(i) >= 3 ? taillights : Math.abs(i) >= 2 ? interiorPapaya : cockpitLeds;
      m.addSphere(dduX - 0.005, 0.770, lz, 0.0042, 6, 8);
    }

    // Volante GT3 estilo McLaren F1 en fibra de carbono (X = 0.33, Y = 0.675, Z = -0.32)
    const swX = 0.33,
      swY = 0.675,
      swZ = STEER_Z;
    bodyCarbon.addTube([0.55, 0.685, swZ], [swX + 0.03, swY, swZ], 0.030, 0.026, 12);
    interiorPapaya.addTube([swX + 0.036, swY, swZ], [swX + 0.014, swY, swZ], 0.025, 0.025, 12);

    // Cuerpo mariposa hexagonal 650S GT3 (derivado del volante del MP4-24 F1!)
    bodyCarbon.addBox(swX - 0.006, swX + 0.014, swY - 0.058, swY + 0.058, swZ - 0.115, swZ + 0.115);
    bodyCarbon.addTube([swX, swY + 0.076, swZ - 0.085], [swX, swY + 0.076, swZ + 0.085], 0.010, 0.010, 8);
    interiorPapaya.addTube([swX, swY + 0.076, swZ - 0.010], [swX, swY + 0.076, swZ + 0.010], 0.0115, 0.0115, 8);

    for (const side of [-1, 1]) {
      const grip = [
        [swX, swY + 0.076, swZ + side * 0.085],
        [swX - 0.004, swY + 0.045, swZ + side * 0.138],
        [swX - 0.006, swY, swZ + side * 0.144],
        [swX - 0.004, swY - 0.052, swZ + side * 0.132],
        [swX, swY - 0.070, swZ + side * 0.085],
      ];
      interiorAlcantara.addCurvedPipe(grip, 0.0175, 0.0175, 10, 2);
      // Leva basculante monopieza McLaren rocker-paddle en carbono/naranja
      bodyCarbon.addBox(swX + 0.020, swX + 0.028, swY - 0.042, swY + 0.058, swZ + side * 0.082, swZ + side * 0.126);
    }

    // 3 diales rotativos Papaya en el centro del volante + 6 botones luminosos
    for (const [dy, dz] of [
      [-0.016, -0.042],
      [-0.028, 0.0],
      [-0.016, 0.042],
    ]) {
      interiorPapaya.addTube([swX - 0.006, swY + dy, swZ + dz], [swX - 0.016, swY + dy, swZ + dz], 0.011, 0.010, 10);
    }
    for (const [dy, dz, mat] of [
      [0.036, -0.074, cockpitLeds],
      [0.010, -0.072, interiorPapaya],
      [-0.032, -0.074, taillights],
      [0.036, 0.074, cockpitLeds],
      [0.010, 0.072, interiorPapaya],
      [-0.032, 0.074, taillights],
    ]) {
      mat.addTube([swX - 0.006, swY + dy, swZ + dz], [swX - 0.013, swY + dy, swZ + dz], 0.0065, 0.0065, 8);
    }
  }

  // DOS BAQUETS FIA GT3 EN ALCÁNTARA ANTRACITA CON CARCASA DE CARBONO Y COSTURAS/ARNESES PAPAYA
  // Reposacabezas en X = -0.34 .. -0.25, detrás de cockpitCam [-0.08, 0.905, -0.32]!
  for (const sz of [-0.32, 0.32]) {
    const baseSlices = [
      [-0.26, 0.175, 0.220, 0.205, 0.088],
      [-0.12, 0.180, 0.228, 0.215, 0.095],
      [0.02, 0.192, 0.242, 0.210, 0.085],
      [0.16, 0.210, 0.256, 0.195, 0.055],
    ];
    const cushionRings = [];
    for (const [bx, by0, by1, bhw, bh] of baseSlices) {
      cushionRings.push([
        [bx, by1 + bh, sz - bhw],
        [bx, by1 + bh * 0.9, sz - bhw * 0.78],
        [bx, by1 + 0.006, sz - bhw * 0.48],
        [bx, by1, sz],
        [bx, by1 + 0.006, sz + bhw * 0.48],
        [bx, by1 + bh * 0.9, sz + bhw * 0.78],
        [bx, by1 + bh, sz + bhw],
        [bx, by0 + 0.015, sz + bhw * 0.92],
        [bx, by0 + 0.015, sz - bhw * 0.92],
      ]);
    }
    interiorAlcantara.addLoft(cushionRings, true, true);

    const backSlices = [
      [0.23, -0.20, 0.200, 0.075],
      [0.38, -0.24, 0.208, 0.088],
      [0.54, -0.28, 0.218, 0.096],
      [0.68, -0.31, 0.238, 0.102],
      [0.80, -0.33, 0.175, 0.065],
      [0.92, -0.35, 0.155, 0.088],
      [1.00, -0.36, 0.128, 0.050],
    ];
    const backRings = [],
      shellRings = [];
    for (const [by, bxc, bhw, bd] of backSlices) {
      backRings.push([
        [bxc + bd, by, sz - bhw],
        [bxc + bd * 0.86, by, sz - bhw * 0.78],
        [bxc + 0.015, by, sz - bhw * 0.46],
        [bxc + 0.008, by, sz],
        [bxc + 0.015, by, sz + bhw * 0.46],
        [bxc + bd * 0.86, by, sz + bhw * 0.78],
        [bxc + bd, by, sz + bhw],
        [bxc - 0.020, by, sz + bhw * 0.94],
        [bxc - 0.026, by, sz],
        [bxc - 0.020, by, sz - bhw * 0.94],
      ]);
      shellRings.push([
        [bxc + bd * 0.6, by, sz - bhw - 0.010],
        [bxc - 0.032, by, sz - bhw * 0.92],
        [bxc - 0.040, by, sz],
        [bxc - 0.032, by, sz + bhw * 0.92],
        [bxc + bd * 0.6, by, sz + bhw + 0.010],
      ]);
    }
    interiorAlcantara.addLoft(backRings, true, true);
    bodyCarbon.addLoft(shellRings, false, false);

    // Franjas centrales gris grafito + arneses FIA de 6 puntos en Naranja Papaya brillante
    for (let r = 0; r < 4; r++) {
      const ry = lerp(0.32, 0.64, r / 4);
      const rx = lerp(-0.22, -0.295, r / 4);
      interiorSlate.addBox(rx, rx + 0.022, ry, ry + 0.055, sz - 0.095, sz + 0.095);
    }
    for (const hz of [-0.068, 0.068]) {
      bodyMetal.addBox(-0.36, -0.305, 0.755, 0.798, sz + hz - 0.028, sz + hz + 0.028);
      interiorPapaya.addCurvedPipe(
        [
          [-0.42, 0.75, sz + hz],
          [-0.32, 0.775, sz + hz],
          [-0.24, 0.56, sz + hz * 0.9],
          [-0.14, 0.36, sz + hz * 0.65],
          [-0.04, 0.255, sz + hz * 0.3],
        ],
        0.014,
        0.014,
        6,
        1,
      );
    }
    interiorPapaya.addTube([-0.06, 0.248, sz - 0.16], [-0.03, 0.255, sz + 0.16], 0.013, 0.013, 6);
    bodyMetal.addTube([-0.045, 0.252, sz], [-0.03, 0.265, sz], 0.022, 0.022, 12);
  }

  // Pedalera CNC de aluminio + extintor de aluminio en hueco del copiloto
  for (const [pz, hp] of [
    [-0.42, 0.30],
    [-0.32, 0.31],
    [-0.22, 0.34],
  ]) {
    bodyMetal.addTube([0.86, 0.19, pz], [0.81, hp, pz], 0.008, 0.007, 8);
    bodyMetal.addBox(0.795, 0.815, hp - 0.042, hp + 0.032, pz - 0.024, pz + 0.024);
  }
  bodyMetal.addTube([0.42, 0.205, 0.32], [0.68, 0.205, 0.32], 0.044, 0.044, 16);
  interiorPapaya.addTube([0.68, 0.205, 0.32], [0.72, 0.205, 0.32], 0.018, 0.015, 10);

  // Retrovisor interior + Jaula FIA negra satinada ceñida a los pilares
  bodyTrimDark.addTube([0.50, 1.155, 0.0], [0.52, 1.110, 0.0], 0.006, 0.006, 6);
  bodyTrimDark.addBox(0.505, 0.525, 1.082, 1.118, -0.088, 0.088);
  bodyMirrorGlass.addQuad([0.503, 1.086, -0.082], [0.503, 1.086, 0.082], [0.503, 1.114, 0.082], [0.503, 1.114, -0.082], [-1, 0, 0]);

  {
    const rcR = 0.0165;
    for (const side of [-1, 1]) {
      bodyTrimDark.addTube([-0.38, 0.20, side * 0.60], [-0.38, 1.125, side * 0.48], rcR, rcR, 10);
      bodyTrimDark.addTube([-0.38, 1.125, side * 0.48], [0.46, 1.142, side * 0.50], rcR * 0.9, rcR * 0.9, 10);
      const cageA = [];
      for (let i = 0; i <= 8; i++) {
        const t = i / 8;
        cageA.push([
          lerp(0.46, 0.89, t),
          lerp(1.142, 0.77, t) + Math.sin(t * Math.PI) * 0.022,
          side * lerp(0.50, topEdgeZ(0.92) - 0.082, t),
        ]);
      }
      bodyTrimDark.addCurvedPipe(cageA, rcR * 0.9, rcR * 0.9, 10, 1);
    }
    bodyTrimDark.addTube([-0.38, 1.125, -0.48], [-0.38, 1.125, 0.48], rcR, rcR, 10);
    bodyTrimDark.addTube([-0.38, 0.75, -0.54], [-0.38, 0.75, 0.54], rcR * 0.95, rcR * 0.95, 10);
    bodyTrimDark.addTube([-0.38, 1.11, -0.46], [-0.38, 0.25, 0.56], rcR * 0.82, rcR * 0.82, 8);
    bodyTrimDark.addTube([-0.38, 1.11, 0.46], [-0.38, 0.25, -0.56], rcR * 0.82, rcR * 0.82, 8);
  }
}

// ============================================================================
// 8. VANO MOTOR CENTRAL-TRASERO M838T V8 3.8L BITURBO (VISIBLE BAJO LA LUNETA)
// ============================================================================
{
  bodyCarbon.addBox(-1.72, -0.50, 0.24, 0.58, -0.46, 0.46);
  for (const side of [-1, 1]) {
    bodyCarbon.addBox(-1.72, -0.50, 0.24, 0.82, side * 0.45, side * 0.52);
    // Plenums gemelos longitudinales en fibra de carbono + tapas aluminio del V8 90°
    bodyCarbon.addTube([-1.52, 0.72, side * 0.15], [-0.72, 0.76, side * 0.15], 0.062, 0.056, 14);
    bodyMetal.addBox(-1.48, -0.76, 0.58, 0.68, side * 0.08, side * 0.28);
    // Tubos de admisión biturbo de aluminio hacia los intercoolers laterales
    bodyMetal.addCurvedPipe(
      [
        [-1.50, 0.72, side * 0.16],
        [-1.60, 0.70, side * 0.30],
        [-1.42, 0.62, side * 0.40],
      ],
      0.025,
      0.025,
      10,
      1,
    );
    // Tirantes triangulares de aluminio McLaren en el vano motor
    bodyMetal.addTube([-0.54, 0.84, side * 0.40], [-1.58, 0.77, side * 0.10], 0.014, 0.014, 8);
  }
  // Placa central Papaya con emblema técnico entre ambos plenums
  interiorPapaya.addBox(-1.36, -0.88, 0.73, 0.765, -0.055, 0.055);
}

// ============================================================================
// 9. NEUMÁTICOS SLICK LIMPIOS + LLANTAS FORJADAS 10 RADIOS STEALTH GUNMETAL + FRENOS PAPAYA
// ============================================================================
{
  const rTire = WHEEL_R;
  const rRim = 0.244;
  const halfW = 0.162;
  const N_RAD = 36;

  const tireProfile = [
    [-halfW * 0.80, rRim],
    [-halfW * 0.96, rRim + 0.028],
    [-halfW, (rRim + rTire) * 0.52],
    [-halfW * 0.95, rTire - 0.016],
    [-halfW * 0.78, rTire - 0.003],
    [0.0, rTire],
    [halfW * 0.78, rTire - 0.003],
    [halfW * 0.95, rTire - 0.016],
    [halfW, (rRim + rTire) * 0.52],
    [halfW * 0.96, rRim + 0.028],
    [halfW * 0.80, rRim],
  ];
  const tireRings = tireProfile.map(([dz, rad]) => {
    const ring = [];
    for (let i = 0; i < N_RAD; i++) {
      const a = (i / N_RAD) * Math.PI * 2;
      ring.push([Math.cos(a) * rad, Math.sin(a) * rad, dz]);
    }
    return ring;
  });
  wheelTire.addLoft(tireRings.slice().reverse(), true, false);

  const barrelProfile = [
    [-halfW * 0.82, rRim + 0.003],
    [-halfW * 0.75, rRim - 0.016],
    [-halfW * 0.55, rRim - 0.024],
    [halfW * 0.55, rRim - 0.024],
    [halfW * 0.75, rRim - 0.016],
    [halfW * 0.82, rRim + 0.003],
  ];
  const barrelRings = barrelProfile.map(([dz, rad]) => {
    const ring = [];
    for (let i = 0; i < N_RAD; i++) {
      const a = (i / N_RAD) * Math.PI * 2;
      ring.push([Math.cos(a) * rad, Math.sin(a) * rad, dz]);
    }
    return ring;
  });
  wheelRim.addLoft(barrelRings.slice().reverse(), true, false);

  wheelRim.addTube([0, 0, -0.080], [0, 0, 0.080], 0.066, 0.066, 20);
  wheelRim.addTube([0, 0, -0.110], [0, 0, 0.110], 0.034, 0.034, 6);

  // 10 radios rectos finos forjados estilo OZ/McLaren 650S GT3
  for (const faceSign of [-1, 1]) {
    const zHub = faceSign * 0.062;
    const zLip = faceSign * (halfW * 0.76);
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2;
      const ca = Math.cos(a),
        sa = Math.sin(a);
      wheelRim.addTube(
        [ca * 0.058, sa * 0.058, zHub],
        [ca * (rRim - 0.014), sa * (rRim - 0.014), zLip],
        0.0115,
        0.0088,
        8,
      );
    }
  }

  const discRings = [];
  for (const dz of [-0.018, 0.018]) {
    const ring = [];
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      ring.push([Math.cos(a) * 0.205, Math.sin(a) * 0.205, dz]);
    }
    discRings.push(ring);
  }
  wheelBrakeDisc.addLoft(discRings, true, true);
}

for (const h of HUBS) {
  const calRings = [];
  const a0 = h.front ? -0.44 : Math.PI - 0.44;
  const a1 = h.front ? 0.44 : Math.PI + 0.44;
  const cy = h.y + RIDE_DROP;
  for (let i = 0; i <= 7; i++) {
    const a = lerp(a0, a1, i / 7);
    const ca = Math.cos(a),
      sa = Math.sin(a);
    calRings.push([
      [h.x + ca * 0.158, cy + sa * 0.158, h.z - 0.040],
      [h.x + ca * 0.158, cy + sa * 0.158, h.z + 0.040],
      [h.x + ca * 0.224, cy + sa * 0.224, h.z + 0.034],
      [h.x + ca * 0.224, cy + sa * 0.224, h.z - 0.034],
    ]);
  }
  bodyCalipers.addLoft(calRings, true, true);
}

// ============================================================================
// EMPAQUETADO GLB 2.0
// ============================================================================
const parts = [
  { name: "body_chassis", prim: bodyPapaya, matIdx: 0 },
  { name: "body_aero_carbon", prim: bodyCarbon, matIdx: 1 },
  { name: "body_trim_dark", prim: bodyTrimDark, matIdx: 2 },
  { name: "glass_cabin", prim: glassCabin, matIdx: 3 },
  { name: "glass_headlight_lenses", prim: glassHeadlight, matIdx: 4 },
  { name: "body_headlights", prim: headlights, matIdx: 5 },
  { name: "body_taillights", prim: taillights, matIdx: 6 },
  { name: "body_interior_alcantara", prim: interiorAlcantara, matIdx: 7 },
  { name: "body_interior_slate", prim: interiorSlate, matIdx: 8 },
  { name: "body_interior_papaya", prim: interiorPapaya, matIdx: 9 },
  { name: "body_metal_parts", prim: bodyMetal, matIdx: 10 },
  { name: "body_cockpit_leds", prim: cockpitLeds, matIdx: 11 },
  { name: "body_calipers_papaya", prim: bodyCalipers, matIdx: 12 },
  { name: "body_mirror_glass", prim: bodyMirrorGlass, matIdx: 13 },
  { name: "wheel_tire", prim: wheelTire, matIdx: 14 },
  { name: "wheel_rim", prim: wheelRim, matIdx: 15 },
  { name: "wheel_brake_disc", prim: wheelBrakeDisc, matIdx: 16 },
];

const materials = [
  {
    name: "paint_papaya_volcano",
    pbrMetallicRoughness: {
      baseColorFactor: [0.93, 0.34, 0.032, 1.0],
      metallicFactor: 0.22,
      roughnessFactor: 0.11,
    },
    extras: { matId: 8, coat: 0.95 },
  },
  {
    name: "carbon_aero",
    pbrMetallicRoughness: {
      baseColorFactor: [0.055, 0.058, 0.065, 1.0],
      metallicFactor: 0.15,
      roughnessFactor: 0.28,
    },
    extras: { matId: 9, coat: 0.72 },
  },
  {
    name: "trim_satin_black",
    pbrMetallicRoughness: {
      baseColorFactor: [0.040, 0.042, 0.048, 1.0],
      metallicFactor: 0.08,
      roughnessFactor: 0.58,
    },
    extras: { matId: 12, coat: 0.05 },
  },
  {
    name: "glass_canopy",
    alphaMode: "BLEND",
    pbrMetallicRoughness: {
      baseColorFactor: [0.76, 0.82, 0.84, 0.20],
      metallicFactor: 0.08,
      roughnessFactor: 0.03,
    },
    extras: { matId: 0, coat: 1.0 },
  },
  {
    name: "glass_headlight_lens",
    alphaMode: "BLEND",
    pbrMetallicRoughness: {
      baseColorFactor: [0.92, 0.95, 0.99, 0.26],
      metallicFactor: 0.06,
      roughnessFactor: 0.02,
    },
    extras: { matId: 18, coat: 1.0 },
  },
  {
    name: "headlight_speedmark_led",
    pbrMetallicRoughness: {
      baseColorFactor: [0.98, 0.99, 1.0, 1.0],
      metallicFactor: 0.0,
      roughnessFactor: 0.08,
    },
    emissiveFactor: [1.0, 0.98, 0.94],
    extras: { matId: 47, coat: 0.5 },
  },
  {
    name: "taillight_led_bars",
    pbrMetallicRoughness: {
      baseColorFactor: [0.92, 0.03, 0.03, 1.0],
      metallicFactor: 0.0,
      roughnessFactor: 0.10,
    },
    emissiveFactor: [0.96, 0.03, 0.03],
    extras: { matId: 48, coat: 0.82 },
  },
  {
    name: "interior_charcoal_alcantara",
    pbrMetallicRoughness: {
      baseColorFactor: [0.10, 0.105, 0.118, 1.0],
      metallicFactor: 0.03,
      roughnessFactor: 0.74,
    },
    extras: { matId: 12, coat: 0.0 },
  },
  {
    name: "interior_graphite_leather",
    pbrMetallicRoughness: {
      baseColorFactor: [0.20, 0.21, 0.235, 1.0],
      metallicFactor: 0.05,
      roughnessFactor: 0.48,
    },
    extras: { matId: 12, coat: 0.08 },
  },
  {
    name: "interior_papaya_accent",
    pbrMetallicRoughness: {
      baseColorFactor: [0.94, 0.36, 0.04, 1.0],
      metallicFactor: 0.06,
      roughnessFactor: 0.44,
    },
    extras: { matId: 14, coat: 0.1 },
  },
  {
    name: "metal_brushed_titanium",
    pbrMetallicRoughness: {
      baseColorFactor: [0.78, 0.80, 0.83, 1.0],
      metallicFactor: 0.88,
      roughnessFactor: 0.20,
    },
    extras: { matId: 6, coat: 0.25 },
  },
  {
    name: "display_iris_leds",
    pbrMetallicRoughness: {
      baseColorFactor: [0.18, 0.86, 0.96, 1.0],
      metallicFactor: 0.0,
      roughnessFactor: 0.10,
    },
    emissiveFactor: [0.18, 0.86, 0.96],
    extras: { matId: 47, coat: 0.3 },
  },
  {
    name: "caliper_papaya_gold",
    pbrMetallicRoughness: {
      baseColorFactor: [0.95, 0.42, 0.04, 1.0],
      metallicFactor: 0.42,
      roughnessFactor: 0.20,
    },
    extras: { matId: 1, coat: 0.86 },
  },
  {
    name: "mirror_chrome_glass",
    pbrMetallicRoughness: {
      baseColorFactor: [0.96, 0.98, 1.0, 1.0],
      metallicFactor: 0.98,
      roughnessFactor: 0.02,
    },
    extras: { matId: 10, coat: 0.0 },
  },
  {
    name: "tire_slick_clean",
    pbrMetallicRoughness: {
      baseColorFactor: [0.072, 0.073, 0.078, 1.0],
      metallicFactor: 0.02,
      roughnessFactor: 0.76,
    },
    extras: { matId: 4, coat: 0.0 },
  },
  {
    name: "rim_stealth_gunmetal",
    pbrMetallicRoughness: {
      baseColorFactor: [0.22, 0.23, 0.26, 1.0],
      metallicFactor: 0.86,
      roughnessFactor: 0.25,
    },
    extras: { matId: 2, coat: 0.45 },
  },
  {
    name: "brake_disc_carbon_ceramic",
    pbrMetallicRoughness: {
      baseColorFactor: [0.26, 0.27, 0.29, 1.0],
      metallicFactor: 0.82,
      roughnessFactor: 0.28,
    },
    extras: { matId: 0, coat: 0.0 },
  },
];

for (const part of parts) {
  if (/^wheel_/i.test(part.name)) continue;
  const pos = part.prim.pos;
  for (let i = 1; i < pos.length; i += 3) pos[i] -= RIDE_DROP;
}

const chunks = [];
let byteOffset = 0;
const bufferViews = [];
const accessors = [];
const meshes = [];
const nodes = [];

function pushBuffer(typedArray, target) {
  const pad = (4 - (byteOffset % 4)) % 4;
  if (pad > 0) {
    chunks.push(Buffer.alloc(pad));
    byteOffset += pad;
  }
  const buf = Buffer.from(typedArray.buffer, typedArray.byteOffset, typedArray.byteLength);
  const bvIndex = bufferViews.length;
  bufferViews.push({ buffer: 0, byteOffset, byteLength: buf.length, target });
  chunks.push(buf);
  byteOffset += buf.length;
  return bvIndex;
}

let totalVerts = 0,
  totalTris = 0;

for (const part of parts) {
  const { pos, nrm, uv, idx } = part.prim;
  if (pos.length === 0 || idx.length === 0) continue;
  const fPos = new Float32Array(pos);
  const fNrm = new Float32Array(nrm);
  const fUv = new Float32Array(uv);
  const useU32 = fPos.length / 3 > 65535;
  const uIdx = useU32 ? new Uint32Array(idx) : new Uint16Array(idx);
  totalVerts += fPos.length / 3;
  totalTris += uIdx.length / 3;

  const minP = [Infinity, Infinity, Infinity];
  const maxP = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < fPos.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      if (fPos[i + k] < minP[k]) minP[k] = fPos[i + k];
      if (fPos[i + k] > maxP[k]) maxP[k] = fPos[i + k];
    }
  }

  const bvPos = pushBuffer(fPos, 34962);
  const bvNrm = pushBuffer(fNrm, 34962);
  const bvUv = pushBuffer(fUv, 34962);
  const bvIdx = pushBuffer(uIdx, 34963);

  const accPos = accessors.length;
  accessors.push({ bufferView: bvPos, componentType: 5126, count: fPos.length / 3, type: "VEC3", min: minP, max: maxP });
  const accNrm = accessors.length;
  accessors.push({ bufferView: bvNrm, componentType: 5126, count: fNrm.length / 3, type: "VEC3" });
  const accUv = accessors.length;
  accessors.push({ bufferView: bvUv, componentType: 5126, count: fUv.length / 2, type: "VEC2" });
  const accIdx = accessors.length;
  accessors.push({ bufferView: bvIdx, componentType: useU32 ? 5125 : 5123, count: uIdx.length, type: "SCALAR" });

  const meshIdx = meshes.length;
  meshes.push({
    name: part.name,
    primitives: [{ attributes: { POSITION: accPos, NORMAL: accNrm, TEXCOORD_0: accUv }, indices: accIdx, material: part.matIdx }],
  });
  nodes.push({ name: part.name, mesh: meshIdx });
}

const binPad = (4 - (byteOffset % 4)) % 4;
if (binPad > 0) {
  chunks.push(Buffer.alloc(binPad));
  byteOffset += binPad;
}
const binBuf = Buffer.concat(chunks);

const gltf = {
  asset: { version: "2.0", generator: "Carreras Scratch Car Builder - Woking Dynamics Vortex GT3" },
  scene: 0,
  scenes: [{ nodes: nodes.map((_, i) => i) }],
  nodes,
  meshes,
  materials,
  accessors,
  bufferViews,
  buffers: [{ byteLength: binBuf.length }],
};

let jsonBuf = Buffer.from(JSON.stringify(gltf), "utf8");
const jsonPad = (4 - (jsonBuf.length % 4)) % 4;
if (jsonPad > 0) jsonBuf = Buffer.concat([jsonBuf, Buffer.from(" ".repeat(jsonPad), "utf8")]);

const totalLen = 12 + 8 + jsonBuf.length + 8 + binBuf.length;
const header = Buffer.alloc(12);
header.writeUInt32LE(0x46546c67, 0);
header.writeUInt32LE(2, 4);
header.writeUInt32LE(totalLen, 8);
const jsonHdr = Buffer.alloc(8);
jsonHdr.writeUInt32LE(jsonBuf.length, 0);
jsonHdr.writeUInt32LE(0x4e4f534a, 4);
const binHdr = Buffer.alloc(8);
binHdr.writeUInt32LE(binBuf.length, 0);
binHdr.writeUInt32LE(0x004e4942, 4);

const glb = Buffer.concat([header, jsonHdr, jsonBuf, binHdr, binBuf]);
const outPath = path.resolve("models/cars/models/woking_dynamics_vortex_gt3_part01.glb");
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, glb);
console.log(`GLB generado: ${outPath} (${(glb.length / 1024).toFixed(1)} KB, ${meshes.length} mallas, ${totalVerts} vértices, ${totalTris} triángulos)`);
