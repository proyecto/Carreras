"use strict";
/**
 * Genera desde cero el modelo 3D GLB 2.0 del My Lord — Sovereign GT3
 * (`models/cars/models/my_lord_sovereign_gt3_part01.glb`).
 *
 * Arquitectura GT3 de motor central-trasero inspirada en los GT de resistencia 2007:
 *   - Largo:   4,64 m (X: -2.30 .. +2.34)
 *   - Ancho:   2,02 m (Z: -1.01 .. +1.01)
 *   - Alto:    1,11 m (Y: 0 .. 1.11, perfil ultra-bajo de resistencia)
 *   - Batalla: 2,71 m (Eje delantero X=+1.40, eje trasero X=-1.31)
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

  addQuadAuto(p0, p1, p2, p3, flip = false) {
    const ux = p1[0] - p0[0],
      uy = p1[1] - p0[1],
      uz = p1[2] - p0[2];
    const vx = p3[0] - p0[0],
      vy = p3[1] - p0[1],
      vz = p3[2] - p0[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;
    if (flip) this.addQuad(p0, p3, p2, p1, [-nx, -ny, -nz]);
    else this.addQuad(p0, p1, p2, p3, [nx, ny, nz]);
  }

  addBox(x0, x1, y0, y1, z0, z1) {
    const xa = Math.min(x0, x1),
      xb = Math.max(x0, x1);
    const ya = Math.min(y0, y1),
      yb = Math.max(y0, y1);
    const za = Math.min(z0, z1),
      zb = Math.max(z0, z1);
    this.addQuad(
      [xb, ya, za],
      [xb, ya, zb],
      [xb, yb, zb],
      [xb, yb, za],
      [1, 0, 0],
    );
    this.addQuad(
      [xa, ya, zb],
      [xa, ya, za],
      [xa, yb, za],
      [xa, yb, zb],
      [-1, 0, 0],
    );
    this.addQuad(
      [xa, yb, za],
      [xb, yb, za],
      [xb, yb, zb],
      [xa, yb, zb],
      [0, 1, 0],
    );
    this.addQuad(
      [xa, ya, zb],
      [xb, ya, zb],
      [xb, ya, za],
      [xa, ya, za],
      [0, -1, 0],
    );
    this.addQuad(
      [xa, ya, zb],
      [xa, yb, zb],
      [xb, yb, zb],
      [xb, ya, zb],
      [0, 0, 1],
    );
    this.addQuad(
      [xb, ya, za],
      [xb, yb, za],
      [xa, yb, za],
      [xa, ya, za],
      [0, 0, -1],
    );
  }

  addTube(pA, pB, rA, rB = rA, segs = 12, cap = true) {
    const dx = pB[0] - pA[0],
      dy = pB[1] - pA[1],
      dz = pB[2] - pA[2];
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-6) return;
    const tx = dx / len,
      ty = dy / len,
      tz = dz / len;
    let ux = 0,
      uy = 1,
      uz = 0;
    if (Math.abs(ty) > 0.92) {
      ux = 1;
      uy = 0;
      uz = 0;
    }
    let bx = ty * uz - tz * uy;
    let by = tz * ux - tx * uz;
    let bz = tx * uy - ty * ux;
    const bl = Math.hypot(bx, by, bz) || 1;
    bx /= bl;
    by /= bl;
    bz /= bl;
    const nx = by * tz - bz * ty;
    const ny = bz * tx - bx * tz;
    const nz = bx * ty - by * tx;

    const ringA = [];
    const ringB = [];
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const ca = Math.cos(a),
        sa = Math.sin(a);
      const rx = bx * ca + nx * sa;
      const ry = by * ca + ny * sa;
      const rz = bz * ca + nz * sa;
      ringA.push([
        pA[0] + rx * rA,
        pA[1] + ry * rA,
        pA[2] + rz * rA,
        rx,
        ry,
        rz,
      ]);
      ringB.push([
        pB[0] + rx * rB,
        pB[1] + ry * rB,
        pB[2] + rz * rB,
        rx,
        ry,
        rz,
      ]);
    }
    const base = this.pos.length / 3;
    for (let i = 0; i <= segs; i++) {
      this.pos.push(ringA[i][0], ringA[i][1], ringA[i][2]);
      this.nrm.push(ringA[i][3], ringA[i][4], ringA[i][5]);
      this.uv.push(i / segs, 0);
      this.pos.push(ringB[i][0], ringB[i][1], ringB[i][2]);
      this.nrm.push(ringB[i][3], ringB[i][4], ringB[i][5]);
      this.uv.push(i / segs, 1);
    }
    for (let i = 0; i < segs; i++) {
      const i0 = base + i * 2;
      const i1 = i0 + 1;
      const i2 = i0 + 2;
      const i3 = i0 + 3;
      this.idx.push(i0, i2, i1, i1, i2, i3);
    }
    if (cap) {
      const cA = this.pos.length / 3;
      this.pos.push(pA[0], pA[1], pA[2]);
      this.nrm.push(-tx, -ty, -tz);
      this.uv.push(0.5, 0.5);
      for (let i = 0; i < segs; i++) {
        const v0 = this.pos.length / 3;
        this.pos.push(ringA[i][0], ringA[i][1], ringA[i][2]);
        this.nrm.push(-tx, -ty, -tz);
        this.uv.push(0, 0);
        const v1 = this.pos.length / 3;
        this.pos.push(ringA[i + 1][0], ringA[i + 1][1], ringA[i + 1][2]);
        this.nrm.push(-tx, -ty, -tz);
        this.uv.push(1, 0);
        this.idx.push(cA, v1, v0);
      }
      const cB = this.pos.length / 3;
      this.pos.push(pB[0], pB[1], pB[2]);
      this.nrm.push(tx, ty, tz);
      this.uv.push(0.5, 0.5);
      for (let i = 0; i < segs; i++) {
        const v0 = this.pos.length / 3;
        this.pos.push(ringB[i][0], ringB[i][1], ringB[i][2]);
        this.nrm.push(tx, ty, tz);
        this.uv.push(0, 0);
        const v1 = this.pos.length / 3;
        this.pos.push(ringB[i + 1][0], ringB[i + 1][1], ringB[i + 1][2]);
        this.nrm.push(tx, ty, tz);
        this.uv.push(1, 0);
        this.idx.push(cB, v0, v1);
      }
    }
  }

  addGrid(grid, flip = false) {
    const rows = grid.length;
    if (rows < 2) return;
    const cols = grid[0].length;
    if (cols < 2) return;
    const norms = Array.from({ length: rows }, () =>
      Array.from({ length: cols }, () => [0, 0, 0]),
    );
    for (let r = 0; r < rows - 1; r++) {
      for (let c = 0; c < cols - 1; c++) {
        const p00 = grid[r][c],
          p10 = grid[r + 1][c],
          p01 = grid[r][c + 1];
        const ux = p10[0] - p00[0],
          uy = p10[1] - p00[1],
          uz = p10[2] - p00[2];
        const vx = p01[0] - p00[0],
          vy = p01[1] - p00[1],
          vz = p01[2] - p00[2];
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
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const p = grid[r][c];
        const n = norms[r][c];
        const l = Math.hypot(n[0], n[1], n[2]) || 1;
        this.pos.push(p[0], p[1], p[2]);
        this.nrm.push(n[0] / l, n[1] / l, n[2] / l);
        this.uv.push(c / (cols - 1), r / (rows - 1));
      }
    }
    for (let r = 0; r < rows - 1; r++) {
      for (let c = 0; c < cols - 1; c++) {
        const a = base + r * cols + c;
        const b = a + cols;
        const d = a + 1;
        const e = b + 1;
        if (flip) this.idx.push(a, d, b, b, d, e);
        else this.idx.push(a, b, d, b, e, d);
      }
    }
  }

  addLoft(rings, closed = true, capEnds = false) {
    const R = rings.length;
    if (R < 2) return;
    const N = rings[0].length;
    const norms = Array.from({ length: R }, () =>
      Array.from({ length: N }, () => [0, 0, 0]),
    );
    const M = closed ? N : N - 1;
    for (let r = 0; r < R - 1; r++) {
      for (let i = 0; i < M; i++) {
        const j = (i + 1) % N;
        const p00 = rings[r][i],
          p10 = rings[r + 1][i],
          p01 = rings[r][j];
        const ux = p10[0] - p00[0],
          uy = p10[1] - p00[1],
          uz = p10[2] - p00[2];
        const vx = p01[0] - p00[0],
          vy = p01[1] - p00[1],
          vz = p01[2] - p00[2];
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
        this.uv.push(i / N, r / (R - 1));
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
    if (capEnds && closed && N >= 3) {
      for (const endIdx of [0, R - 1]) {
        const ring = rings[endIdx];
        let cx = 0,
          cy = 0,
          cz = 0;
        for (const p of ring) {
          cx += p[0];
          cy += p[1];
          cz += p[2];
        }
        cx /= N;
        cy /= N;
        cz /= N;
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
        const flipCap = endIdx === 0;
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

// ---- Contenedores de geometría por material ----
const bodyWhite = new PrimBuilder(); // 0: Blanco competición perla
const bodyStripe = new PrimBuilder(); // 1: Franja doble negro grafito satinado
const bodyOrange = new PrimBuilder(); // 2: Naranja flúor (splitter + espejos)
const bodyCarbon = new PrimBuilder(); // 3: Carbono visto (alerón, difusor, rejillas, tomas)
const glassCab = new PrimBuilder(); // 4: Parabrisas, ventanillas y luna motor
const headlights = new PrimBuilder(); // 5: Proyectores LED delanteros
const taillights = new PrimBuilder(); // 6: Pilotos traseros redondos LED rojos
const wheelTire = new PrimBuilder(); // 7: Neumático slick GT3
const wheelRim = new PrimBuilder(); // 8: Llantas forjadas plata pulida / multiradio BBS
const wheelBrakeDisc = new PrimBuilder(); // 9: Discos carbocerámicos
const bodyInterior = new PrimBuilder(); // 10: Interior alcántara oscuro / baquets
const bodyMetal = new PrimBuilder(); // 11: Jaula titanio, escapes centrales, motor V8
const bodyGold = new PrimBuilder(); // 12: Pinzas freno / tapas válvulas V8 / acentos
const bodyMirrorGlass = new PrimBuilder(); // 13: Cristal espejo retrovisores
const wheelSidewallYellow = new PrimBuilder(); // 14: Letras amarillas neumático
const bodyRedAccent = new PrimBuilder(); // 15: Cincha remolque + arneses + botón FIRE

// ---- Parámetros geométricos GT de resistencia motor central-trasero (4.64m x 2.02m x 1.11m) ----
const X_REAR = -2.3;
const X_FRONT = 2.34;
const WHEEL_R = 0.335;
const RIDE_DROP = 0.03;
const HUBS = [
  { x: 1.4, y: WHEEL_R, z: -0.835, front: true, side: -1 },
  { x: 1.4, y: WHEEL_R, z: 0.835, front: true, side: 1 },
  { x: -1.31, y: WHEEL_R, z: -0.88, front: false, side: -1 },
  { x: -1.31, y: WHEEL_R, z: 0.88, front: false, side: 1 },
];

// Perfil de anchura media (superdeportivo ultra-ancho 2.02m) con aleta delantera redondeada sin pico
const HW_CURVE = [
  [-2.3, 0.9],
  [-1.95, 0.985],
  [-1.31, 1.01], // Aleta trasera ancha sobre neumático posterior
  [-0.7, 0.99],
  [-0.1, 0.96], // Cintura con toma lateral profunda
  [0.65, 0.965],
  [1.4, 1.015], // Aleta delantera ensanchada GT3 cubriendo el neumático incluso en giro
];

function hwAt(x) {
  if (x <= 1.4) return evalCurve(HW_CURVE, x);
  const t = clamp((x - 1.4) / (X_FRONT - 1.4), 0, 1);
  // Curva elíptica suave sin picos que envuelve completamente el paso de rueda delantero antes de cerrar el morro
  return 1.015 - 0.305 * Math.pow(t, 2.65);
}

// Altura de cintura / aletas (perfil ultra-bajo con arco GT3 elevado sobre las ruedas delanteras para 0 clipping en peralte)
function beltYAt(x) {
  if (x <= 0.72) {
    const pts = [
      [-2.3, 0.815],
      [-1.7, 0.825],
      [-1.31, 0.82],
      [-0.55, 0.775],
      [0.25, 0.765],
      [0.72, 0.795],
    ];
    return evalCurve(pts, x);
  }
  const t = clamp((x - 0.72) / (X_FRONT - 0.72), 0, 1);
  const baseDrop = 0.795 - 0.445 * Math.pow(t, 2.55);
  // Arco aerodinámico GT3 sobre la rueda delantera (+7.8 cm) garantizando holgura total en frenada y peralte de 28°
  const frontFenderHaunch = 0.078 * Math.exp(-Math.pow((x - 1.48) / 0.36, 2));
  return baseDrop + frontFenderHaunch;
}

const SIDE_TOP_Z_OFFSET = Math.sin(Math.PI * 0.85) * 0.045 - 0.088;
function topEdgeZ(x) {
  return hwAt(x) + SIDE_TOP_Z_OFFSET;
}

// Boca de extracción S-duct central ÚNICA, ancha, profunda y trapezoidal en el capó
function hoodVentDepth(x, z) {
  if (x < 1.04 || x > 1.58) return 0;
  const u = clamp((x - 1.04) / (1.58 - 1.04), 0, 1); // 0 = atrás (más ancho), 1 = delante (más estrecho)
  const halfW = lerp(0.39, 0.24, u);
  const az = Math.abs(z);
  if (az > halfW) return 0;
  const tx = smoothstep(1.04, 1.16, x) * (1 - smoothstep(1.48, 1.58, x));
  const tz = 1 - smoothstep(halfW - 0.06, halfW, az);
  // Rampa de S-duct más profunda en la salida delantera del radiador
  const ramp = lerp(0.5, 1.0, u);
  return -0.076 * tx * tz * ramp;
}

function hoodSurfaceY(x, z) {
  const yE = beltYAt(x);
  const t = clamp((x - 0.72) / (X_FRONT - 0.72), 0, 1);
  const zEdge = Math.max(0.05, topEdgeZ(x));
  const zn = clamp(Math.abs(z) / zEdge, 0, 1);
  // Aletas delanteras redondeadas y suaves + dos respiraderos hundidos HACIA DENTRO
  const fenderCrown = 0.026 * Math.sin(t * Math.PI) * Math.sin(zn * Math.PI);
  const baseY =
    yE - 0.022 * (1 - zn * zn) * Math.sin(t * Math.PI * 0.9) + fenderCrown;
  return baseY + hoodVentDepth(x, z);
}

// Arco de techo ultra-bajo (1.11 m de altura total!) y parabrisas adelantado
const ROOF_X0 = -0.62;
const ROOF_X1 = 0.42;
function roofYCenter(x) {
  return 1.142 - 0.145 * (x + 0.1) * (x + 0.1);
}
function roofYEdge(x) {
  return roofYCenter(x) - 0.028;
}
function roofZEdge(x) {
  return 0.565 + 0.045 * (x + 0.1) * (x + 0.1);
}

// Arco de rueda concéntrico exacto (holgura uniforme 3.0 cm alrededor de 0.335 m)
function wheelArchCutY(x, zAbs) {
  let archY = 0;
  const rArch = WHEEL_R + 0.03;
  const yCenterPreDrop = WHEEL_R + RIDE_DROP;
  for (const wx of [1.4, -1.31]) {
    const dx = x - wx;
    if (Math.abs(dx) < rArch && zAbs > 0.65) {
      const h =
        yCenterPreDrop + Math.sqrt(Math.max(0, rArch * rArch - dx * dx));
      if (h > archY) archY = h;
    }
  }
  return archY;
}

// ---- 1. COSTADOS ESCULPIDOS + TOMAS DE AIRE LATERALES PROFUNDAS ----
{
  const NV = 12;
  const xSet = new Set();
  for (let i = 0; i <= 60; i++)
    xSet.add(Number(lerp(X_REAR, X_FRONT, i / 60).toFixed(4)));
  for (const wx of [1.4, -1.31]) {
    for (let k = -10; k <= 10; k++) {
      const a = (k / 10) * (Math.PI * 0.5);
      xSet.add(
        Number(clamp(wx + Math.sin(a) * 0.364, X_REAR, X_FRONT).toFixed(4)),
      );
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
      const yFloor = x < -1.9 ? lerp(0.085, 0.17, (-1.9 - x) / 0.4) : 0.082;
      const yBot = Math.max(yFloor, wheelArchCutY(x, hw));
      const row = [];
      for (let j = 0; j <= NV; j++) {
        const v = j / NV;
        const y = lerp(yBot, yBelt, v);
        // Undercut profundo GT3 moderno justo detrás del paso de rueda delantero (x = 0.05 .. 1.03):
        // la puerta se mete -14.5 cm hacia dentro para evacuar aire sucio dejando el borde de la aleta delantera flotando
        const undercutX =
          smoothstep(-0.35, 0.68, x) * (1 - smoothstep(0.95, 1.045, x));
        const undercutV = Math.pow(1 - v, 0.72) * (1 - smoothstep(0.74, 0.96, v));
        const undercut = -0.145 * undercutX * undercutV;

        // Esculpido cóncavo continuo en la puerta guiando el flujo hacia la toma trasera
        const scoop =
          -0.050 *
          Math.sin(smoothstep(-0.75, 0.45, x) * Math.PI) *
          Math.sin(v * Math.PI);
        // Cavidad REAL hundida hacia dentro en el flanco blanco para la toma lateral trasera (x = -0.92 .. -0.40)
        // El borde delantero entra progresivamente y la pared trasera cae bruscamente detrás del labio de carbono
        const rearLeadX = lerp(-0.38, -0.52, v);
        const rearIntakeX =
          smoothstep(-0.95, -0.87, x) * (1 - smoothstep(rearLeadX - 0.14, rearLeadX + 0.04, x));
        const rearIntakeV =
          smoothstep(0.18, 0.28, v) * (1 - smoothstep(0.82, 0.93, v));
        const rearIntakePocket = -0.175 * rearIntakeX * rearIntakeV;

        const tumble =
          Math.sin(v * Math.PI * 0.85) * 0.045 - (1 - v) * (1 - v) * 0.05;
        // Hombro redondeado continuo (sin pico en los guardabarros delanteros)
        const topRoll =
          v > 0.65 ? -0.088 * Math.pow((v - 0.65) / 0.35, 1.85) : 0;
        row.push([
          x,
          y,
          side * (hw + tumble + scoop + undercut + rearIntakePocket + topRoll),
        ]);
      }
      grid.push(row);
    }
    bodyWhite.addGrid(grid, side === 1);

    // Canal oscuro de evacuación de aire sucio tras la aleta delantera (sin bloque blanco saliente) + 2 deflectores de carbono
    const zChannelIn = side * 0.825;
    // Cavidad oscura interior de evacuación tras el paso de rueda delantero
    bodyCarbon.addBox(0.76, 1.01, 0.13, 0.56, zChannelIn, side * 0.89);
    // Dos deflectores horizontales (turning vanes) de carbono guiando el aire sucio fuera del paso de rueda
    for (const vy of [0.26, 0.42]) {
      bodyCarbon.addBox(0.70, 0.99, vy - 0.008, vy + 0.008, zChannelIn, side * 0.955);
    }
    // Talonera / bargeboard inferior fina en carbono cerrando la parte baja bajo el undercut
    bodyCarbon.addBox(-0.92, 1.01, 0.072, 0.115, side * 0.82, side * 0.975);
    // Aleta vertical trasera ante rueda posterior
    bodyCarbon.addBox(-0.94, -0.82, 0.075, 0.25, side * 0.95, side * 0.98);

    // Toma de aire lateral PROFUNDA y HUECA integrada en la cavidad real del flanco (motor central + frenos traseros)
    const zDuctDeep = side * 0.77;
    const zDuctMid = side * 0.84;
    const zScoopOut = side * 0.998;
    // Fondo oscuro real hundido en el interior del conducto (sin tapa exterior plana)
    bodyCarbon.addBox(-0.93, -0.44, 0.23, 0.73, zDuctDeep, zDuctMid);
    // Paredes interiores del conducto (techo, suelo y pared trasera) dando profundidad real desde vista lateral
    bodyCarbon.addBox(-0.93, -0.42, 0.225, 0.255, zDuctDeep, side * 0.985); // Suelo del conducto
    bodyCarbon.addBox(-0.93, -0.52, 0.715, 0.742, zDuctDeep, side * 0.985); // Techo del conducto
    bodyCarbon.addBox(-0.945, -0.89, 0.23, 0.74, zDuctDeep, side * 0.992); // Pared trasera profunda del conducto

    // Labio exterior afilado en C / cuña de carbono en el borde de ataque capturando el aire hacia el hueco real
    const lipOut = [
      [-0.43, 0.24, zScoopOut - side * 0.032],
      [-0.38, 0.24, zScoopOut + side * 0.016],
      [-0.51, 0.738, zScoopOut + side * 0.016],
      [-0.56, 0.738, zScoopOut - side * 0.032],
    ];
    const lipBack = lipOut.map(([x, y, z]) => [x - 0.055, y, z - side * 0.014]);
    bodyCarbon.addLoft(
      side === 1 ? [lipBack, lipOut] : [lipOut, lipBack],
      true,
      true,
    );
    // Dos álabes divisores horizontales finos de carbono cruzando el hueco oscuro real
    for (const iy of [0.40, 0.56]) {
      bodyCarbon.addBox(-0.90, -0.46, iy - 0.008, iy + 0.008, zDuctDeep, side * 0.988);
    }
  }
}

// ---- 2. CAPÓ DELANTERO LIMPIO EN BLANCO + EXTRACTORES HUNDIDOS HACIA DENTRO + FAROS ----
{
  const NX = 36;
  const NZ = 32;
  const xStart = 0.72;
  const xEnd = X_FRONT;

  // Malla continua de alta resolución en Blanco para esculpir limpiamente los dos respiraderos hundidos hacia dentro
  const hoodGrid = [];
  for (let i = 0; i <= NX; i++) {
    const x = lerp(xStart, xEnd, i / NX);
    const ze = topEdgeZ(x);
    const row = [];
    for (let j = 0; j <= NZ; j++) {
      const z = lerp(-ze, ze, j / NZ);
      row.push([x, hoodSurfaceY(x, z), z]);
    }
    hoodGrid.push(row);
  }
  bodyWhite.addGrid(hoodGrid, false);

  // Rejilla oscura trapezoidal de carbono en el FONDO de la boca S-duct central única
  {
    const ventFloor = [];
    for (let ix = 0; ix <= 6; ix++) {
      const u = ix / 6;
      const x = lerp(1.14, 1.5, u);
      const hw = lerp(0.33, 0.2, u);
      const row = [];
      for (let iz = 0; iz <= 6; iz++) {
        const z = lerp(-hw, hw, iz / 6);
        row.push([x, hoodSurfaceY(x, z) + 0.002, z]);
      }
      ventFloor.push(row);
    }
    bodyCarbon.addGrid(ventFloor, false);
    // Fina aleta divisoria aerodinámica en el centro del S-duct
    bodyCarbon.addBox(
      1.16,
      1.49,
      hoodSurfaceY(1.32, 0) - 0.005,
      hoodSurfaceY(1.32, 0) + 0.035,
      -0.008,
      0.008,
    );
  }

  // Branquias (louvres) GT3 encima de los pasos de rueda delanteros
  for (const side of [-1, 1]) {
    const zIn = side * 0.62;
    const zOut = side * 0.83;
    const zA = Math.min(zIn, zOut);
    const zB = Math.max(zIn, zOut);
    // Nicho oscuro enrasado sobre la aleta delantera (x = 1.14 .. 1.56)
    const louvreBase = [];
    for (let ix = 0; ix <= 6; ix++) {
      const x = lerp(1.14, 1.56, ix / 6);
      const row = [];
      for (let iz = 0; iz <= 4; iz++) {
        const z = lerp(zA, zB, iz / 4);
        row.push([x, hoodSurfaceY(x, z) + 0.003, z]);
      }
      louvreBase.push(row);
    }
    bodyCarbon.addGrid(louvreBase, false);

    // 5 branquias (lamas) blancas inclinadas hacia atrás extrayendo aire del paso de rueda
    for (let k = 0; k < 5; k++) {
      const lx0 = lerp(1.18, 1.48, k / 4);
      const lx1 = lx0 + 0.038;
      const slat = [
        [
          [lx0, hoodSurfaceY(lx0, zA + 0.01) + 0.015, zA + 0.01],
          [lx0, hoodSurfaceY(lx0, zB - 0.01) + 0.015, zB - 0.01],
        ],
        [
          [lx1, hoodSurfaceY(lx1, zA + 0.01) + 0.005, zA + 0.01],
          [lx1, hoodSurfaceY(lx1, zB - 0.01) + 0.005, zB - 0.01],
        ],
      ];
      bodyWhite.addGrid(slat, false);
    }
  }

  // Faros delanteros triangulares afilados con tira LED DRL tipo cuchilla siguiendo el borde exterior/inferior + doble proyector 3D
  for (const side of [-1, 1]) {
    const hlGrid = [];
    const lensGrid = [];
    const NX_HL = 12;
    const NZ_HL = 8;
    for (let ix = 0; ix <= NX_HL; ix++) {
      const t = ix / NX_HL; // 0 = parte trasera ancha (x=1.60), 1 = punta delantera afilada (x=2.18)
      const x = lerp(1.6, 2.18, t);
      const zIn = side * lerp(0.47, 0.54, t);
      const zOut = side * (0.81 - 0.24 * Math.pow(t, 1.55));
      const zA = Math.min(zIn, zOut);
      const zB = Math.max(zIn, zOut);
      const rowBase = [];
      const rowLens = [];
      for (let iz = 0; iz <= NZ_HL; iz++) {
        const u = iz / NZ_HL;
        const z = lerp(zA, zB, u);
        const ySurf = hoodSurfaceY(x, z);
        // Fondo óptico ligeramente cóncavo para dar profundidad 3D real bajo el cristal
        const dish = Math.sin(t * Math.PI) * Math.sin(u * Math.PI) * 0.008;
        rowBase.push([x, ySurf + 0.004 - dish, z]);
        rowLens.push([x, ySurf + 0.015, z]);
      }
      hlGrid.push(rowBase);
      lensGrid.push(rowLens);
    }
    bodyCarbon.addGrid(hlGrid, false);
    glassCab.addGrid(lensGrid, false);

    // Tira LED DRL tipo cuchilla (L-blade) siguiendo todo el borde exterior curvado hasta la punta inferior del triángulo
    const drlOuter = [];
    const N_DRL = 16;
    for (let k = 0; k <= N_DRL; k++) {
      const t = lerp(0.05, 0.97, k / N_DRL);
      const x = lerp(1.6, 2.18, t);
      const zEdge = side * (0.81 - 0.24 * Math.pow(t, 1.55));
      const z0 = zEdge - side * 0.008;
      const z1 = zEdge - side * 0.032;
      const zMin = Math.min(z0, z1);
      const zMax = Math.max(z0, z1);
      drlOuter.push([
        [x, hoodSurfaceY(x, zMin) + 0.013, zMin],
        [x, hoodSurfaceY(x, zMax) + 0.013, zMax],
      ]);
    }
    headlights.addGrid(drlOuter, false);

    // Tramo inferior/delantero de la cuchilla DRL cerrando el ángulo afilado en la punta
    const drlTip = [];
    for (let k = 0; k <= 6; k++) {
      const u = k / 6;
      const x = lerp(1.98, 2.15, u);
      const zCenter = side * lerp(0.515, 0.56, u);
      const zMin = zCenter - 0.013;
      const zMax = zCenter + 0.013;
      drlTip.push([
        [x, hoodSurfaceY(x, zMin) + 0.013, zMin],
        [x, hoodSurfaceY(x, zMax) + 0.013, zMax],
      ]);
    }
    headlights.addGrid(drlTip, false);

    // Dos proyectores ópticos 3D más refinados (cañón oscuro + aro cromado fino + núcleo LED compacto)
    function addFlushDisc(prim, cx, cz, r, yOff, segs = 16) {
      const cIdx = prim.pos.length / 3;
      const cy = hoodSurfaceY(cx, cz) + yOff;
      prim.pos.push(cx, cy, cz);
      prim.nrm.push(0.25, 0.96, 0);
      prim.uv.push(0.5, 0.5);
      const startV = prim.pos.length / 3;
      for (let k = 0; k < segs; k++) {
        const a = (k / segs) * Math.PI * 2;
        const px = cx + Math.cos(a) * r;
        const pz = cz + Math.sin(a) * r;
        prim.pos.push(px, hoodSurfaceY(px, pz) + yOff, pz);
        prim.nrm.push(0.25, 0.96, 0);
        prim.uv.push(0.5 + Math.cos(a) * 0.5, 0.5 + Math.sin(a) * 0.5);
      }
      for (let k = 0; k < segs; k++) {
        const j = (k + 1) % segs;
        prim.idx.push(cIdx, startV + j, startV + k);
      }
    }
    for (const [px, pz] of [
      [1.76, side * 0.565],
      [1.82, side * 0.675],
    ]) {
      addFlushDisc(bodyMetal, px, pz, 0.036, 0.006, 16); // Aro exterior metálico fino
      addFlushDisc(bodyCarbon, px, pz, 0.028, 0.0075, 16); // Cañón óptico oscuro interior
      addFlushDisc(headlights, px, pz, 0.020, 0.009, 16); // Lente LED compacta de precisión
    }
  }
}

// ---- 3. FRONTAL GT3 MODERNO: TOMA CENTRAL ANGULOSA LIMPIA + SPLITTER FINO DE CARBONO + DOBLE CANARD ----
{
  // Paragolpes delantero cerrado en Blanco en las esquinas + boca central limpia y angulosa en carbono
  const gridCenter = [];
  for (let iv = 0; iv <= 6; iv++) {
    const v = iv / 6;
    const row = [];
    const halfW = lerp(0.62, 0.52, v); // Silueta trapezoidal angulosa (más ancha abajo)
    for (let j = 0; j <= 16; j++) {
      const s = lerp(-1, 1, j / 16);
      const z = s * halfW;
      const x = X_FRONT - z * z * 0.24 - (1 - v) * 0.025;
      const y = lerp(0.11, 0.34 - Math.abs(z) * 0.02, v);
      row.push([x, y, z]);
    }
    gridCenter.push(row);
  }
  bodyCarbon.addGrid(gridCenter, false);

  // Esquinas del paragolpes en Blanco flanqueando limpiamente la toma trapezoidal (sin barras verticales gruesas)
  for (const side of [-1, 1]) {
    const cornerGrid = [];
    for (let iv = 0; iv <= 6; iv++) {
      const v = iv / 6;
      const zIn = side * lerp(0.6, 0.5, v);
      const zOut = side * lerp(0.9, 0.82, v);
      const zA = Math.min(zIn, zOut);
      const zB = Math.max(zIn, zOut);
      const row = [];
      for (let j = 0; j <= 6; j++) {
        const z = lerp(zA, zB, j / 6);
        const x = X_FRONT - z * z * 0.26 - (1 - v) * 0.02;
        const y = lerp(0.1, 0.35 - Math.abs(z) * 0.03, v);
        row.push([x, y, z]);
      }
      cornerGrid.push(row);
    }
    bodyWhite.addGrid(cornerGrid, false);
  }
  // Fina lama horizontal aerodinámica dentro de la boca central + cincha de remolque roja discreta
  bodyCarbon.addBox(2.26, 2.345, 0.205, 0.222, -0.54, 0.54);
  bodyRedAccent.addBox(2.31, 2.355, 0.105, 0.165, 0.4, 0.435);

  // Splitter fino y plano de carbono (1.6 cm de espesor) siguiendo la curva del morro sin bloque saliente
  const splitRings = [];
  for (let j = 0; j <= 28; j++) {
    const s = lerp(-1, 1, j / 28);
    const a = Math.abs(s);
    const z = s * 0.94;
    const xFront = X_FRONT + 0.088 - a * a * 0.29;
    const xBack = xFront - 0.24;
    splitRings.push([
      [xBack, 0.09, z],
      [xFront - 0.01, 0.088, z],
      [xFront, 0.08, z],
      [xFront - 0.008, 0.072, z],
      [xBack, 0.072, z],
    ]);
  }
  bodyCarbon.addLoft(splitRings, true, true);

  // Doble canard (dive planes) fino de carbono en ambas esquinas del paragolpes delantero
  for (const side of [-1, 1]) {
    const zIn = side * 0.855;
    const zOut = side * 0.965;
    // Canard inferior
    const cLow = [
      [
        [2.21, 0.195, zIn],
        [1.92, 0.265, zIn],
        [1.92, 0.278, zIn],
        [2.21, 0.206, zIn],
      ],
      [
        [2.17, 0.205, zOut],
        [1.94, 0.285, zOut],
        [1.94, 0.296, zOut],
        [2.17, 0.214, zOut],
      ],
    ];
    bodyCarbon.addLoft(side === 1 ? cLow : cLow.slice().reverse(), true, true);
    // Canard superior
    const cHigh = [
      [
        [2.15, 0.305, zIn],
        [1.88, 0.375, zIn],
        [1.88, 0.388, zIn],
        [2.15, 0.316, zIn],
      ],
      [
        [2.11, 0.315, zOut * 0.985],
        [1.9, 0.395, zOut * 0.985],
        [1.9, 0.406, zOut * 0.985],
        [2.11, 0.324, zOut * 0.985],
      ],
    ];
    bodyCarbon.addLoft(
      side === 1 ? cHigh : cHigh.slice().reverse(),
      true,
      true,
    );
  }
}

// ---- 4. CABINA ULTRA-BAJA (1.11m) + VISERA CURVA + ROOF SCOOP + SHARK FIN + V8 CENTRAL ----
{
  const NX = 18;
  // Borde delantero del techo curvado en planta para acoplarse al parabrisas efecto visera (+7.5 cm en el centro)
  function roofFrontX(zn) {
    return ROOF_X1 + (1 - zn * zn) * 0.075;
  }

  function buildRoofBand(zAFn, zBFn, targetPrim) {
    const grid = [];
    for (let i = 0; i <= NX; i++) {
      const u = i / NX;
      const row = [];
      for (let j = 0; j <= 10; j++) {
        const s = lerp(-1, 1, j / 10);
        const zn = Math.abs(s);
        const x = lerp(ROOF_X0, roofFrontX(zn), u);
        const ze = roofZEdge(Math.min(x, ROOF_X1));
        const z = lerp(zAFn(x, ze), zBFn(x, ze), j / 10);
        const yC = roofYCenter(x);
        const yE = roofYEdge(x);
        row.push([x, lerp(yC, yE, zn * zn), z]);
      }
      grid.push(row);
    }
    targetPrim.addGrid(grid, false);
  }

  buildRoofBand(
    (x, ze) => -ze,
    (x, ze) => ze,
    bodyWhite,
  );

  // Largueros laterales sólidos del techo en Blanco
  for (const side of [-1, 1]) {
    const railRings = [];
    for (let i = 0; i <= NX; i++) {
      const x = lerp(ROOF_X0, ROOF_X1, i / NX);
      const yMid = roofYEdge(x) - 0.016;
      const zMid = side * (roofZEdge(x) - 0.014);
      const ring = [];
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2;
        ring.push([x, yMid + Math.sin(a) * 0.018, zMid + Math.cos(a) * 0.02]);
      }
      railRings.push(ring);
    }
    bodyWhite.addLoft(railRings, true, true);
  }

  // Pilares A finos en carbono oscuro (efecto visera envolvente sin bordes duros) + contrafuertes traseros fastback
  for (const side of [-1, 1]) {
    const pA = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      // Siguen exactamente la esquina retrasada del parabrisas curvo (x = 0.84 -> ROOF_X1)
      const x = lerp(0.84, ROOF_X1, t);
      const y =
        lerp(0.758, roofYEdge(ROOF_X1) - 0.014, t) +
        Math.sin(t * Math.PI) * 0.020;
      const z = side * lerp(0.775, roofZEdge(ROOF_X1) - 0.016, t);
      const ring = [];
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2;
        ring.push([x + Math.cos(a) * 0.020, y, z + Math.sin(a) * 0.012]);
      }
      pA.push(ring);
    }
    bodyCarbon.addLoft(pA, true, false);

    // Contrafuerte trasero motor central (de techo x=-0.62 hasta la cola x=-2.26)
    const cGrid = [];
    for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      const x = lerp(ROOF_X0, X_REAR + 0.02, t);
      const yIn = lerp(roofYEdge(ROOF_X0), 0.825, Math.pow(t, 0.85));
      const yOut = beltYAt(x);
      const zIn = side * lerp(roofZEdge(ROOF_X0) - 0.04, 0.56, t);
      const zOut = side * topEdgeZ(x);
      cGrid.push(
        side === 1
          ? [
              [x, yIn, zIn],
              [x, yOut, zOut],
            ]
          : [
              [x, yOut, zOut],
              [x, yIn, zIn],
            ],
      );
    }
    bodyWhite.addGrid(cGrid, false);
  }

  // Parabrisas efecto VISERA (curvatura marcada en planta envolviendo los pilares A) + limpiaparabrisas central
  {
    const grid = [];
    for (let i = 0; i <= 14; i++) {
      const t = i / 14; // 0 = borde superior techo, 1 = base capó
      const hw = lerp(roofZEdge(ROOF_X1) - 0.006, 0.79, t);
      const row = [];
      for (let j = 0; j <= 18; j++) {
        const s = lerp(-1, 1, j / 18);
        const s2 = s * s;
        // Curvatura en planta (visor wrap): centro adelantado (+7.5 cm arriba, +20 cm en la base)
        const xTop = ROOF_X1 + (1 - s2) * 0.075;
        const xBot = 0.84 + (1 - s2) * 0.20;
        const x = lerp(xTop, xBot, t);
        const yTopC = roofYCenter(xTop) - 0.006;
        const yBotC = 0.778;
        const yC = lerp(yTopC, yBotC, t) + Math.sin(t * Math.PI) * 0.028;
        const yDrop = s2 * lerp(0.028, 0.044, t);
        row.push([x, yC - yDrop, s * hw]);
      }
      grid.push(row);
    }
    glassCab.addGrid(grid, false);
    // Limpiaparabrisas central único siguiendo el parabrisas adelantado
    bodyCarbon.addTube(
      [1.02, 0.788, 0.0],
      [0.56, 1.075, -0.02],
      0.008,
      0.007,
      6,
    );
  }

  // Ventanillas laterales bajas acopladas limpiamente a la visera delantera
  for (const side of [-1, 1]) {
    const grid = [];
    for (const x of [-0.6, -0.2, 0.22, 0.56, 0.83]) {
      const yBot = beltYAt(x) + 0.008;
      const yTop =
        x <= ROOF_X1
          ? roofYEdge(x) - 0.012
          : lerp(
              roofYEdge(ROOF_X1) - 0.012,
              0.768,
              (x - ROOF_X1) / (0.84 - ROOF_X1),
            );
      const zBot = side * (hwAt(x) - 0.135);
      const zTop =
        side *
        (x <= ROOF_X1
          ? roofZEdge(x) - 0.012
          : lerp(
              roofZEdge(ROOF_X1) - 0.012,
              0.782,
              (x - ROOF_X1) / (0.84 - ROOF_X1),
            ));
      grid.push([
        [x, yBot, zBot],
        [x, yTop, zTop],
      ]);
    }
    glassCab.addGrid(grid, side === 1);
  }

  // Toma de aire estrecha en el techo (ROOF SCOOP GT3 2026) alimentando el V8 central
  {
    const scoopSlices = [
      // [x, halfW, heightAboveRoof]
      [0.24, 0.105, 0.068],
      [0.14, 0.112, 0.076],
      [-0.08, 0.102, 0.072],
      [-0.36, 0.076, 0.056],
      [-0.62, 0.044, 0.036],
      [-0.84, 0.018, 0.015],
    ];
    const scoopRings = [];
    for (const [sx, shw, sh] of scoopSlices) {
      const baseY =
        sx >= ROOF_X0
          ? roofYCenter(sx) - 0.006
          : lerp(roofYCenter(ROOF_X0) - 0.008, 0.845, (ROOF_X0 - sx) / (ROOF_X0 - -1.72));
      const topY = baseY + sh;
      scoopRings.push([
        [sx, baseY, -shw],
        [sx, baseY + sh * 0.58, -shw * 0.88],
        [sx, topY, -shw * 0.45],
        [sx, topY + 0.006, 0],
        [sx, topY, shw * 0.45],
        [sx, baseY + sh * 0.58, shw * 0.88],
        [sx, baseY, shw],
      ]);
    }
    bodyWhite.addLoft(scoopRings, true, true);

    // Boca oscura de carbono y labio delantero fino del roof scoop
    const mouthBaseY = roofYCenter(0.24) - 0.002;
    const mouthTopY = mouthBaseY + 0.064;
    bodyCarbon.addBox(0.18, 0.255, mouthBaseY, mouthTopY, -0.094, 0.094);
    // Fino labio superior/lateral de carbono en el borde de ataque del scoop
    bodyCarbon.addBox(0.235, 0.268, mouthTopY - 0.006, mouthTopY + 0.008, -0.102, 0.102);
  }

  // Aleta dorsal baja (SHARK FIN GT3 2026) desde el techo/scoop hasta el alerón trasero
  {
    const finPts = [
      // [x, yBot, yTop]
      [-0.60, roofYCenter(-0.60) - 0.012, roofYCenter(-0.60) + 0.042],
      [-0.95, 1.015, 1.132],
      [-1.35, 0.925, 1.088],
      [-1.72, 0.835, 1.042],
      [-2.00, 0.830, 1.008],
      [-2.06, 0.830, 0.865], // Borde de fuga anguloso justo delante del alerón swan-neck
    ];
    // Construir perfil sólido fino en Blanco (más estrecho en la cresta superior)
    const bladeRings = [];
    for (const [fx, fyBot, fyTop] of finPts) {
      bladeRings.push([
        [fx, fyBot, -0.013],
        [fx, fyTop, -0.006],
        [fx, fyTop, 0.006],
        [fx, fyBot, 0.013],
      ]);
    }
    bodyWhite.addLoft(bladeRings, true, true);

    // Filo superior de carbono contrastando la cresta del shark fin
    const crestRings = [];
    for (const [fx, , fyTop] of finPts.slice(0, 5)) {
      crestRings.push([
        [fx, fyTop - 0.014, -0.008],
        [fx, fyTop + 0.006, -0.005],
        [fx, fyTop + 0.006, 0.005],
        [fx, fyTop - 0.014, 0.008],
      ]);
    }
    bodyCarbon.addLoft(crestRings, true, true);
  }

  // Luna trasera transparente sobre el V8 central + cubierta trasera con doble franja negra
  {
    const glassGrid = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      const x = lerp(-1.72, ROOF_X0, t);
      const yC = lerp(0.845, roofYCenter(ROOF_X0) - 0.008, t);
      const hw = lerp(0.48, roofZEdge(ROOF_X0) - 0.04, t);
      const row = [];
      for (let j = 0; j <= 8; j++) {
        const s = lerp(-1, 1, j / 8);
        row.push([x, yC - s * s * 0.018, s * hw]);
      }
      glassGrid.push(row);
    }
    glassCab.addGrid(glassGrid, false);

    // Motor V8 central-trasero visible bajo la luna (bloque + admisión doble metálica + tapas doradas)
    bodyCarbon.addBox(-1.65, -0.82, 0.34, 0.64, -0.34, 0.34);
    for (const side of [-1, 1]) {
      bodyMetal.addTube(
        [-1.58, 0.68, side * 0.16],
        [-0.9, 0.74, side * 0.16],
        0.062,
        0.056,
        12,
      );
      bodyGold.addBox(
        -1.55,
        -0.92,
        0.56,
        0.65,
        side * 0.24 - 0.06,
        side * 0.24 + 0.06,
      );
      // Barras de refuerzo en X sobre el vano motor
      bodyMetal.addTube(
        [-0.68, 1.04, side * 0.42],
        [-1.62, 0.76, -side * 0.42],
        0.016,
        0.016,
        8,
      );
    }

    // Cola trasera plana entre la luna del motor y el borde posterior (x = -2.30 .. -1.72)
    function buildTailDeck(zA, zB, prim) {
      const g = [];
      for (let i = 0; i <= 6; i++) {
        const x = lerp(X_REAR, -1.72, i / 6);
        const row = [];
        for (let j = 0; j <= 4; j++) {
          const z = lerp(zA, zB, j / 4);
          row.push([x, 0.835 - z * z * 0.02, z]);
        }
        g.push(row);
      }
      prim.addGrid(g, false);
    }
    buildTailDeck(-0.56, 0.56, bodyWhite);
  }
}

// ---- 5. ZAGA GT3 2026: REJILLA ABIERTA DE LADO A LADO, FIRMA LED FINA, DIFUSOR ALTO, ESCAPES ALTOS Y ALERÓN SWAN-NECK ----
{
  // Marco exterior fino en Blanco (labio superior + pilares laterales envolviendo la zaga abierta)
  bodyWhite.addBox(X_REAR - 0.015, X_REAR + 0.06, 0.778, 0.832, -0.90, 0.90);
  for (const side of [-1, 1]) {
    bodyWhite.addBox(X_REAR - 0.015, X_REAR + 0.06, 0.36, 0.785, side * 0.835, side * 0.90);
  }

  // Gran rejilla oscura de evacuación de calor de lado a lado (z = -0.84 .. +0.84, y = 0.42 .. 0.78)
  bodyCarbon.addBox(X_REAR + 0.025, X_REAR + 0.075, 0.415, 0.78, -0.845, 0.845);
  // 5 lamas horizontales finas de carbono dando profundidad real a la rejilla abierta
  for (const gy of [0.47, 0.535, 0.60, 0.665, 0.72]) {
    bodyCarbon.addBox(X_REAR - 0.008, X_REAR + 0.032, gy - 0.006, gy + 0.006, -0.835, 0.835);
  }
  // 2 refuerzos verticales finos interiores de carbono en la rejilla
  for (const gz of [-0.46, 0.46]) {
    bodyCarbon.addBox(X_REAR - 0.006, X_REAR + 0.032, 0.42, 0.775, gz - 0.008, gz + 0.008);
  }

  // Firma LED horizontal muy estrecha en 2 módulos segmentados integrada en el borde superior (y = 0.746 .. 0.768)
  for (const side of [-1, 1]) {
    const segs = [
      [0.14, 0.34],
      [0.37, 0.58],
      [0.61, 0.825],
    ];
    for (const [z0, z1] of segs) {
      const za = side * z0;
      const zb = side * z1;
      taillights.addBox(X_REAR - 0.024, X_REAR + 0.012, 0.746, 0.768, za, zb);
    }
    // Pequeño módulo blanco fino de marcha atrás bajo el segmento interior
    headlights.addBox(X_REAR - 0.018, X_REAR + 0.012, 0.718, 0.732, side * 0.14, side * 0.28);
  }
  // Luz de lluvia FIA vertical central
  taillights.addBox(X_REAR - 0.022, X_REAR + 0.012, 0.52, 0.62, -0.022, 0.022);

  // Dos salidas de escape de titanio ALTAS integradas por encima del difusor (sin cortar el túnel central)
  for (const side of [-1, 1]) {
    const ez = side * 0.34;
    const ey = 0.495;
    // Aro/alojamiento de carbono en la rejilla
    bodyCarbon.addTube([X_REAR + 0.04, ey, ez], [X_REAR - 0.022, ey, ez], 0.068, 0.066, 18, false);
    // Tubo de escape de titanio sobresaliendo limpio sobre el arco del difusor
    bodyMetal.addTube([X_REAR + 0.08, ey, ez], [X_REAR - 0.055, ey, ez], 0.052, 0.050, 18, false);
  }

  // Difusor trasero GT3 ALTO (hasta y = 0.415 m) con túnel central despejado y 6 aletas verticales finas y afiladas
  {
    // Arco estructural superior de carbono sobre el difusor
    bodyCarbon.addBox(X_REAR - 0.025, X_REAR + 0.055, 0.395, 0.432, -0.86, 0.86);
    // Rampa profunda ascendente del difusor
    const diffGrid = [];
    for (let ix = 0; ix <= 8; ix++) {
      const t = ix / 8;
      const x = lerp(-1.72, X_REAR - 0.025, t);
      const y = lerp(0.078, 0.405, t * t * 0.65 + t * 0.35);
      diffGrid.push([
        [x, y, -0.84],
        [x, y, 0.84],
      ]);
    }
    bodyCarbon.addGrid(diffGrid, true);
    // Paredes exteriores laterales del difusor
    for (const side of [-1, 1]) {
      bodyCarbon.addBox(X_REAR - 0.02, -1.74, 0.072, 0.415, side * 0.835, side * 0.865);
    }
    // 6 aletas verticales muy finas y afiladas (0.012 m) subiendo hasta y = 0.405 m
    for (const fz of [-0.66, -0.40, -0.14, 0.14, 0.40, 0.66]) {
      bodyCarbon.addBox(X_REAR - 0.058, -1.76, 0.068, 0.405, fz - 0.006, fz + 0.006);
    }
  }

  // Alerón trasero GT3 2026 con soportes CUELLO DE CISNE (swan-neck por arriba) y ENDPLATES POLIGONALES CON RECORTE INFERIOR
  {
    const wingY = 1.115;
    const wingHalfZ = 0.96;
    const chord = 0.31;
    const wingRings = [];
    const N_SPAN = 24;
    const N_AIRFOIL = 12;
    for (let j = 0; j <= N_SPAN; j++) {
      const s = lerp(-1, 1, j / N_SPAN);
      const z = s * wingHalfZ;
      const camber = (1 - s * s) * 0.020;
      const sweep = s * s * 0.028;
      const ring = [];
      for (let k = 0; k < N_AIRFOIL; k++) {
        const a = (k / N_AIRFOIL) * Math.PI * 2;
        const u = 0.5 * (1 - Math.cos(a));
        const thick = 0.017 * Math.sin(u * Math.PI) * (1 - 0.35 * u);
        const yOff = (a <= Math.PI ? thick : -thick * 0.65) + u * 0.032;
        const x = -2.04 - u * chord - sweep;
        const y = wingY + yOff + camber;
        ring.push([x, y, z]);
      }
      wingRings.push(ring);
    }
    bodyCarbon.addLoft(wingRings, true, true);

    for (const side of [-1, 1]) {
      const sz = side * 0.38;
      // Soporte curvado CUELLO DE CISNE (swan-neck) que nace en la cola, sube por encima del ala y la sujeta desde ARRIBA
      const swanPts = [
        [-1.94, 0.82, sz],
        [-1.96, 0.95, sz],
        [-2.00, 1.09, sz],
        [-2.06, 1.195, sz], // Codo superior por encima del perfil alar
        [-2.17, 1.192, sz],
        [-2.20, 1.132, sz], // Bajada final sujetando la cara superior del ala
      ];
      for (let k = 0; k < swanPts.length - 1; k++) {
        const pA = swanPts[k];
        const pB = swanPts[k + 1];
        // Perfil plano aerodinámico fino en Z (1.4 cm) y ancho en X (5.5 cm)
        const rA = [
          [pA[0] + 0.028, pA[1], pA[2] - 0.008],
          [pA[0] + 0.028, pA[1], pA[2] + 0.008],
          [pA[0] - 0.028, pA[1], pA[2] + 0.008],
          [pA[0] - 0.028, pA[1], pA[2] - 0.008],
        ];
        const rB = [
          [pB[0] + 0.028, pB[1], pB[2] - 0.008],
          [pB[0] + 0.028, pB[1], pB[2] + 0.008],
          [pB[0] - 0.028, pB[1], pB[2] + 0.008],
          [pB[0] - 0.028, pB[1], pB[2] - 0.008],
        ];
        bodyCarbon.addLoft([rA, rB], true, true);
      }
      // Herraje metálico de sujeción superior sobre el ala
      bodyMetal.addBox(-2.24, -2.14, 1.125, 1.158, sz - 0.014, sz + 0.014);

      // Endplate POLIGONAL / ANGULOSO 2026 con recorte inferior trasero (cutout aerodinámico)
      const ez = side * wingHalfZ;
      const poly2D = [
        [-1.96, 1.01], // Borde de ataque inferior
        [-2.02, 1.22], // Esquina superior delantera
        [-2.39, 1.25], // Esquina superior trasera (más alta)
        [-2.42, 1.08], // Borde de fuga superior
        [-2.26, 1.06], // Escalón del recorte inferior trasero (cutout)
        [-2.22, 0.96], // Base inferior trasera recortada
        [-2.02, 0.96], // Base inferior delantera
      ];
      const epIn = poly2D.map(([x, y]) => [x, y, ez - 0.008]);
      const epOut = poly2D.map(([x, y]) => [x, y, ez + 0.008]);
      bodyCarbon.addLoft([epIn, epOut], true, true);
    }
  }
}

// ---- 6. ESPEJOS NARANJA FLÚOR SOBRE BRAZOS ALTOS + SUELO PLANO ----
{
  bodyCarbon.addBox(-2.22, 2.24, 0.065, 0.09, -0.88, 0.88);
  for (const side of [-1, 1]) {
    // Brazo aerodinámico de carbono con perfil de ala anclado más bajo en la puerta
    const armRings = [];
    for (let k = 0; k <= 5; k++) {
      const t = k / 5;
      const ax = lerp(0.56, 0.48, t);
      const ay = lerp(0.685, 0.805, t) + Math.sin(t * Math.PI) * 0.012;
      const az = side * lerp(0.87, 1.03, t);
      const chordX = lerp(0.068, 0.048, t);
      const thickY = lerp(0.013, 0.010, t);
      const ring = [];
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        ring.push([ax + Math.cos(a) * chordX, ay + Math.sin(a) * thickY, az]);
      }
      armRings.push(ring);
    }
    bodyCarbon.addLoft(
      side === 1 ? armRings : armRings.slice().reverse(),
      true,
      false,
    );

    // Carcasa aerodinámica redondeada de carbono en gota de agua
    const mRings = [];
    for (let k = 0; k <= 4; k++) {
      const t = k / 4;
      const z = side * lerp(0.985, 1.135, t);
      const rX = Math.sin(clamp(t * 0.85 + 0.08, 0.08, 0.92) * Math.PI) * 0.072;
      const rY = Math.sin(clamp(t * 0.85 + 0.08, 0.08, 0.92) * Math.PI) * 0.042;
      const ring = [];
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2;
        const ca = Math.cos(a);
        const dx = ca >= 0 ? ca * rX * 1.15 : ca * rX * 0.72;
        ring.push([0.485 + dx, 0.815 + Math.sin(a) * rY, z]);
      }
      mRings.push(ring);
    }
    bodyCarbon.addLoft(
      side === 1 ? mRings : mRings.slice().reverse(),
      true,
      true,
    );
    bodyMirrorGlass.addBox(
      0.422,
      0.432,
      0.790,
      0.840,
      side * 1.005,
      side * 1.115,
    );
  }
}

// ---- 7. HABITÁCULO GT3 SELLADO (asientos baquet, volante GT3, jaula, pasos de rueda cerrados) ----
{
  bodyInterior.addBox(-0.78, 0.88, 0.1, 0.145, -0.76, 0.76);
  bodyInterior.addBox(-0.82, -0.74, 0.14, 0.82, -0.74, 0.74); // Mamparo motor
  bodyInterior.addBox(-0.74, 0.82, 0.14, 0.4, -0.13, 0.13); // Túnel central
  bodyCarbon.addBox(0.36, 0.88, 0.56, 0.75, -0.74, 0.74); // Salpicadero carbono
  // Pantalla digital GT3 tras el volante
  bodyCarbon.addBox(0.34, 0.39, 0.74, 0.84, -0.49, -0.27);
  headlights.addBox(0.335, 0.342, 0.755, 0.825, -0.475, -0.285);

  // Dos asientos baquet FIA de carbono (piloto z=-0.38, copiloto z=+0.38)
  for (const sz of [-0.38, 0.38]) {
    bodyCarbon.addBox(-0.46, 0.08, 0.16, 0.25, sz - 0.21, sz + 0.21);
    bodyCarbon.addBox(-0.66, -0.44, 0.2, 0.9, sz - 0.21, sz + 0.21);
    bodyInterior.addBox(-0.42, 0.06, 0.22, 0.27, sz - 0.17, sz + 0.17);
    bodyInterior.addBox(-0.56, -0.43, 0.26, 0.86, sz - 0.17, sz + 0.17);
    // Orejeras HANS
    for (const side of [-1, 1]) {
      bodyCarbon.addBox(
        -0.64,
        -0.38,
        0.7,
        0.89,
        sz + side * 0.18,
        sz + side * 0.22,
      );
      bodyRedAccent.addTube(
        [-0.68, 0.64, sz + side * 0.1],
        [-0.36, 0.32, sz + side * 0.03],
        0.02,
        0.018,
        6,
      );
    }
  }

  // Volante GT3 de mariposa + columna
  bodyMetal.addTube([0.46, 0.62, -0.38], [0.18, 0.66, -0.38], 0.022, 0.022, 10);
  bodyCarbon.addBox(0.155, 0.185, 0.59, 0.73, -0.52, -0.24);
  bodyGold.addBox(0.185, 0.205, 0.62, 0.71, -0.51, -0.45);
  bodyGold.addBox(0.185, 0.205, 0.62, 0.71, -0.31, -0.25);

  // Jaula antivuelco FIA + cierre interior de los 4 pasos de rueda
  for (const side of [-1, 1]) {
    bodyMetal.addTube(
      [-0.64, 0.18, side * 0.56],
      [-0.64, 1.06, side * 0.5],
      0.02,
      0.02,
      10,
    );
    bodyMetal.addTube(
      [-0.64, 1.06, side * 0.5],
      [0.4, 1.04, side * 0.52],
      0.018,
      0.018,
      10,
    );
    bodyMetal.addTube(
      [0.4, 1.04, side * 0.52],
      [0.8, 0.42, side * 0.68],
      0.018,
      0.018,
      10,
    );
    // Paneles interiores de puerta + pasos de rueda cerrados (siempre por debajo de la pendiente del capó)
    bodyInterior.addBox(-0.8, 0.86, 0.14, 0.74, side * 0.74, side * 0.78);
    bodyInterior.addBox(-1.74, -0.82, 0.14, 0.74, side * 0.58, side * 0.64);
    bodyInterior.addBox(0.86, 1.48, 0.14, 0.64, side * 0.58, side * 0.64);
  }
  bodyMetal.addTube([-0.64, 1.06, -0.5], [-0.64, 1.06, 0.5], 0.02, 0.02, 10);
  bodyInterior.addBox(0.82, 0.9, 0.12, 0.74, -0.78, 0.78); // Cortafuegos
}

// ---- 8. RUEDA CANÓNICA GT3 FORJADA DE GARGANTA PROFUNDA (plata pulida + letras amarillas) ----
{
  const rOut = WHEEL_R;
  const rRim = 0.244;
  const halfW = 0.148;
  const SEGS = 36;

  // Neumático slick GT3
  const tireRings = [];
  for (const [rp, dz] of [
    [rRim, -halfW * 0.92],
    [rOut * 0.975, -halfW],
    [rOut, -halfW * 0.72],
    [rOut, halfW * 0.72],
    [rOut * 0.975, halfW],
    [rRim, halfW * 0.92],
  ]) {
    const ring = [];
    for (let i = 0; i < SEGS; i++) {
      const a = (i / SEGS) * Math.PI * 2;
      ring.push([Math.cos(a) * rp, Math.sin(a) * rp, dz]);
    }
    tireRings.push(ring);
  }
  wheelTire.addLoft(tireRings, true, false);

  // Llanta forjada BBS-style de garganta profunda en plata pulida (como en las fotos!)
  const rimRings = [];
  for (const [rp, dz] of [
    [rRim, -halfW * 0.9],
    [rRim * 0.9, -halfW * 0.9],
    [rRim * 0.9, halfW * 0.9],
    [rRim, halfW * 0.9],
  ]) {
    const ring = [];
    for (let i = 0; i < SEGS; i++) {
      const a = (i / SEGS) * Math.PI * 2;
      ring.push([Math.cos(a) * rp, Math.sin(a) * rp, dz]);
    }
    rimRings.push(ring);
  }
  wheelRim.addLoft(rimRings, true, false);
  wheelRim.addTube([0, 0, -0.07], [0, 0, 0.07], 0.072, 0.072, 18);

  for (const faceSign of [-1, 1]) {
    const zHub = faceSign * 0.064;
    const zMid = faceSign * 0.082;
    const zFace = faceSign * (halfW * 0.64); // Garganta profunda hacia adentro
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      const ca = Math.cos(a),
        sa = Math.sin(a);
      wheelRim.addTube(
        [ca * 0.058, sa * 0.058, zHub],
        [ca * 0.125, sa * 0.125, zMid],
        0.011,
        0.01,
        8,
      );
      for (const da of [-0.19, 0.19]) {
        wheelRim.addTube(
          [ca * 0.125, sa * 0.125, zMid],
          [
            Math.cos(a + da) * (rRim - 0.014),
            Math.sin(a + da) * (rRim - 0.014),
            zFace,
          ],
          0.009,
          0.0085,
          6,
        );
      }
    }
    // Letras amarillas curvadas en el flanco del neumático ("MY LORD" / "SOVEREIGN GT3")
    const GLYPHS = {
      M: [
        [0, 0, 0, 1],
        [0, 1, 0.5, 0.4],
        [0.5, 0.4, 1, 1],
        [1, 1, 1, 0],
      ],
      Y: [
        [0, 1, 0.5, 0.45],
        [1, 1, 0.5, 0.45],
        [0.5, 0.45, 0.5, 0],
      ],
      L: [
        [0, 1, 0, 0],
        [0, 0, 1, 0],
      ],
      O: [
        [0, 0, 0, 1],
        [0, 1, 1, 1],
        [1, 1, 1, 0],
        [1, 0, 0, 0],
      ],
      R: [
        [0, 0, 0, 1],
        [0, 1, 0.9, 1],
        [0.9, 1, 0.9, 0.5],
        [0.9, 0.5, 0, 0.5],
        [0.35, 0.5, 1, 0],
      ],
      D: [
        [0, 0, 0, 1],
        [0, 1, 0.75, 1],
        [0.75, 1, 1, 0.75],
        [1, 0.75, 1, 0.25],
        [1, 0.25, 0.75, 0],
        [0.75, 0, 0, 0],
      ],
      S: [
        [1, 1, 0, 1],
        [0, 1, 0, 0.52],
        [0, 0.52, 1, 0.52],
        [1, 0.52, 1, 0],
        [1, 0, 0, 0],
      ],
      V: [
        [0, 1, 0.5, 0],
        [0.5, 0, 1, 1],
      ],
      E: [
        [1, 1, 0, 1],
        [0, 1, 0, 0],
        [0, 0, 1, 0],
        [0, 0.5, 0.8, 0.5],
      ],
      I: [[0.5, 0, 0.5, 1]],
      G: [
        [1, 1, 0, 1],
        [0, 1, 0, 0],
        [0, 0, 1, 0],
        [1, 0, 1, 0.48],
        [1, 0.48, 0.55, 0.48],
      ],
      N: [
        [0, 0, 0, 1],
        [0, 1, 1, 0],
        [1, 0, 1, 1],
      ],
      T: [
        [0, 1, 1, 1],
        [0.5, 1, 0.5, 0],
      ],
      3: [
        [0, 1, 1, 1],
        [1, 1, 1, 0],
        [1, 0, 0, 0],
        [0.2, 0.5, 1, 0.5],
      ],
    };
    function drawTireText(text, centerAngle, spanAngle, flipRadial) {
      const rBot = 0.272,
        rTop = 0.304;
      const zText = faceSign * (halfW * 0.985);
      const n = text.length;
      const charAng = spanAngle / Math.max(1, n);
      for (let ci = 0; ci < n; ci++) {
        const strokes = GLYPHS[text[ci]];
        if (!strokes) continue;
        const idx = faceSign === 1 ? ci : n - 1 - ci;
        const a0 =
          centerAngle +
          (flipRadial ? 1 : -1) * ((idx - (n - 1) * 0.5) * charAng);
        const wAng = charAng * 0.68;
        for (const [u0, v0, u1, v1] of strokes) {
          const angA = a0 + (flipRadial ? 1 : -1) * (u0 - 0.5) * wAng;
          const angB = a0 + (flipRadial ? 1 : -1) * (u1 - 0.5) * wAng;
          const rA = flipRadial ? lerp(rTop, rBot, v0) : lerp(rBot, rTop, v0);
          const rB = flipRadial ? lerp(rTop, rBot, v1) : lerp(rBot, rTop, v1);
          wheelSidewallYellow.addTube(
            [Math.cos(angA) * rA, Math.sin(angA) * rA, zText],
            [Math.cos(angB) * rB, Math.sin(angB) * rB, zText],
            0.0036,
            0.0036,
            6,
          );
        }
      }
    }
    drawTireText("MY LORD", Math.PI * 0.5, 1.05, false);
    drawTireText("SOVEREIGN GT3", -Math.PI * 0.5, 1.65, true);
  }

  // Disco de freno carbocerámico
  const discRings = [];
  for (const dz of [-0.016, 0.016]) {
    const ring = [];
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      ring.push([Math.cos(a) * 0.205, Math.sin(a) * 0.205, dz]);
    }
    discRings.push(ring);
  }
  wheelBrakeDisc.addLoft(discRings, true, true);
}

// 4 Pinzas de freno doradas fijas en los 4 bujes
for (const h of HUBS) {
  const calRings = [];
  const a0 = h.front ? Math.PI * 0.5 - 0.45 : -0.45;
  const a1 = h.front ? Math.PI * 0.5 + 0.45 : 0.45;
  for (let i = 0; i <= 6; i++) {
    const a = lerp(a0, a1, i / 6);
    const ca = Math.cos(a),
      sa = Math.sin(a);
    const cy = h.y + RIDE_DROP;
    calRings.push([
      [h.x + ca * 0.165, cy + sa * 0.165, h.z - 0.038],
      [h.x + ca * 0.165, cy + sa * 0.165, h.z + 0.038],
      [h.x + ca * 0.23, cy + sa * 0.23, h.z + 0.032],
      [h.x + ca * 0.23, cy + sa * 0.23, h.z - 0.032],
    ]);
  }
  bodyGold.addLoft(calRings, true, true);
}

// ---- Empaquetado GLB 2.0 ----
const parts = [
  { name: "body_chassis", prim: bodyWhite, matIdx: 0 },
  { name: "body_livery_stripe", prim: bodyStripe, matIdx: 1 },
  { name: "body_aero_orange", prim: bodyOrange, matIdx: 2 },
  { name: "body_aero_carbon", prim: bodyCarbon, matIdx: 3 },
  { name: "glass_cabin", prim: glassCab, matIdx: 4 },
  { name: "body_headlights", prim: headlights, matIdx: 5 },
  { name: "body_taillights", prim: taillights, matIdx: 6 },
  { name: "wheel_tire", prim: wheelTire, matIdx: 7 },
  { name: "wheel_rim", prim: wheelRim, matIdx: 8 },
  { name: "wheel_brake_disc", prim: wheelBrakeDisc, matIdx: 9 },
  { name: "body_interior", prim: bodyInterior, matIdx: 10 },
  { name: "body_rollcage_engine", prim: bodyMetal, matIdx: 11 },
  { name: "body_calipers_gold", prim: bodyGold, matIdx: 12 },
  { name: "body_mirror_glass", prim: bodyMirrorGlass, matIdx: 13 },
  { name: "wheel_sidewall_yellow", prim: wheelSidewallYellow, matIdx: 14 },
  { name: "body_red_accent", prim: bodyRedAccent, matIdx: 15 },
];

const materials = [
  {
    name: "paint_racing_white",
    pbrMetallicRoughness: {
      baseColorFactor: [0.95, 0.96, 0.98, 1.0],
      metallicFactor: 0.18,
      roughnessFactor: 0.16,
    },
  },
  {
    name: "paint_graphite_stripe",
    pbrMetallicRoughness: {
      baseColorFactor: [0.11, 0.12, 0.14, 1.0],
      metallicFactor: 0.24,
      roughnessFactor: 0.24,
    },
  },
  {
    name: "paint_fluoro_orange",
    pbrMetallicRoughness: {
      baseColorFactor: [0.96, 0.22, 0.08, 1.0],
      metallicFactor: 0.12,
      roughnessFactor: 0.2,
    },
  },
  {
    name: "carbon_aero",
    pbrMetallicRoughness: {
      baseColorFactor: [0.08, 0.085, 0.095, 1.0],
      metallicFactor: 0.16,
      roughnessFactor: 0.4,
    },
  },
  {
    name: "glass_windshield",
    alphaMode: "BLEND",
    pbrMetallicRoughness: {
      baseColorFactor: [0.04, 0.07, 0.12, 0.14],
      metallicFactor: 0.08,
      roughnessFactor: 0.03,
    },
  },
  {
    name: "headlight_led",
    pbrMetallicRoughness: {
      baseColorFactor: [1.0, 0.99, 0.95, 1.0],
      metallicFactor: 0.0,
      roughnessFactor: 0.08,
    },
    emissiveFactor: [1.0, 0.97, 0.9],
  },
  {
    name: "taillight_round",
    pbrMetallicRoughness: {
      baseColorFactor: [0.96, 0.04, 0.05, 1.0],
      metallicFactor: 0.0,
      roughnessFactor: 0.1,
    },
    emissiveFactor: [0.95, 0.04, 0.05],
  },
  {
    name: "tire_slick",
    pbrMetallicRoughness: {
      baseColorFactor: [0.075, 0.075, 0.08, 1.0],
      metallicFactor: 0.0,
      roughnessFactor: 0.78,
    },
  },
  {
    name: "rim_polished_silver",
    pbrMetallicRoughness: {
      baseColorFactor: [0.84, 0.86, 0.9, 1.0],
      metallicFactor: 0.88,
      roughnessFactor: 0.18,
    },
  },
  {
    name: "brake_disc_carbon_ceramic",
    pbrMetallicRoughness: {
      baseColorFactor: [0.22, 0.23, 0.25, 1.0],
      metallicFactor: 0.55,
      roughnessFactor: 0.45,
    },
  },
  {
    name: "interior_alcantara",
    pbrMetallicRoughness: {
      baseColorFactor: [0.11, 0.12, 0.14, 1.0],
      metallicFactor: 0.05,
      roughnessFactor: 0.85,
    },
  },
  {
    name: "rollcage_titanium_alloy",
    pbrMetallicRoughness: {
      baseColorFactor: [0.78, 0.8, 0.85, 1.0],
      metallicFactor: 0.88,
      roughnessFactor: 0.22,
    },
  },
  {
    name: "caliper_gold",
    pbrMetallicRoughness: {
      baseColorFactor: [0.88, 0.7, 0.22, 1.0],
      metallicFactor: 0.6,
      roughnessFactor: 0.22,
    },
  },
  {
    name: "mirror_chrome_glass",
    pbrMetallicRoughness: {
      baseColorFactor: [0.96, 0.98, 1.0, 1.0],
      metallicFactor: 1.0,
      roughnessFactor: 0.02,
    },
  },
  {
    name: "tire_lettering_yellow",
    pbrMetallicRoughness: {
      baseColorFactor: [0.98, 0.8, 0.06, 1.0],
      metallicFactor: 0.02,
      roughnessFactor: 0.48,
    },
  },
  {
    name: "racing_red_accent",
    pbrMetallicRoughness: {
      baseColorFactor: [0.9, 0.08, 0.08, 1.0],
      metallicFactor: 0.05,
      roughnessFactor: 0.48,
    },
  },
];

// Rebaje de suspensión GT3 (-3.0 cm en carrocería/interior/aero)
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
  const buf = Buffer.from(
    typedArray.buffer,
    typedArray.byteOffset,
    typedArray.byteLength,
  );
  const bvIndex = bufferViews.length;
  bufferViews.push({ buffer: 0, byteOffset, byteLength: buf.length, target });
  chunks.push(buf);
  byteOffset += buf.length;
  return bvIndex;
}

for (const part of parts) {
  const { pos, nrm, uv, idx } = part.prim;
  if (pos.length === 0 || idx.length === 0) continue;
  const fPos = new Float32Array(pos);
  const fNrm = new Float32Array(nrm);
  const fUv = new Float32Array(uv);
  const useU32 = fPos.length / 3 > 65535;
  const uIdx = useU32 ? new Uint32Array(idx) : new Uint16Array(idx);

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
  accessors.push({
    bufferView: bvPos,
    componentType: 5126,
    count: fPos.length / 3,
    type: "VEC3",
    min: minP,
    max: maxP,
  });
  const accNrm = accessors.length;
  accessors.push({
    bufferView: bvNrm,
    componentType: 5126,
    count: fNrm.length / 3,
    type: "VEC3",
  });
  const accUv = accessors.length;
  accessors.push({
    bufferView: bvUv,
    componentType: 5126,
    count: fUv.length / 2,
    type: "VEC2",
  });
  const accIdx = accessors.length;
  accessors.push({
    bufferView: bvIdx,
    componentType: useU32 ? 5125 : 5123,
    count: uIdx.length,
    type: "SCALAR",
  });

  const meshIdx = meshes.length;
  meshes.push({
    name: part.name,
    primitives: [
      {
        attributes: { POSITION: accPos, NORMAL: accNrm, TEXCOORD_0: accUv },
        indices: accIdx,
        material: part.matIdx,
      },
    ],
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
  asset: {
    version: "2.0",
    generator: "Carreras Scratch Car Builder - My Lord Sovereign GT3",
  },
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
if (jsonPad > 0) {
  jsonBuf = Buffer.concat([jsonBuf, Buffer.from(" ".repeat(jsonPad), "utf8")]);
}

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
const outPath = path.resolve(
  "models/cars/models/my_lord_sovereign_gt3_part01.glb",
);
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, glb);
console.log(
  `GLB generado: ${outPath} (${(glb.length / 1024).toFixed(1)} KB, ${meshes.length} mallas)`,
);
