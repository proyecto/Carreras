"use strict";
/**
 * Genera desde cero el modelo 3D GLB 2.0 del Ninja Motors — Katana GT3
 * (`models/cars/models/ninja_motors_katana_gt3_part01.glb`).
 *
 * Coupé GT3 japonés de motor delantero V6 3.8L Biturbo (inspiración R35 GT3):
 *   - Largo:   4,74 m (X: -2.35 .. +2.39)
 *   - Ancho:   2,03 m (Z: -1.015 .. +1.015)
 *   - Alto:    1,32 m (Y: 0 .. 1.32, silueta coupé musculosa GT3)
 *   - Batalla: 2,78 m (Eje delantero X=+1.44, eje trasero X=-1.34)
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

  addTube(p0, p1, r0, r1, segs = 12, cap = true) {
    const dx = p1[0] - p0[0],
      dy = p1[1] - p0[1],
      dz = p1[2] - p0[2];
    const len = Math.hypot(dx, dy, dz) || 1;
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
        this.uv.push(c / (C - 1), r / (R - 1));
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
const bodyGunmetal = new PrimBuilder(); // 0: Gris Titanio Stealth metálico
const bodyCarbon = new PrimBuilder(); // 1: Fibra de carbono aero satinada
const glassCab = new PrimBuilder(); // 2: Parabrisas, ventanillas y luna trasera
const headlights = new PrimBuilder(); // 3: Faros LED DRL afilados
const taillights = new PrimBuilder(); // 4: Pilotos traseros LED dobles hexagonales/anillo
const wheelTire = new PrimBuilder(); // 5: Neumático slick GT3
const wheelRim = new PrimBuilder(); // 6: Llantas forjadas JDM 6 radios negro satinado
const wheelBrakeDisc = new PrimBuilder(); // 7: Discos carbocerámicos
const bodyInterior = new PrimBuilder(); // 8: Habitáculo competición oscuro
const bodyMetal = new PrimBuilder(); // 9: Jaula titanio, escapes dobles, herrajes
const bodyRedAccent = new PrimBuilder(); // 10: Acentos carmesí Ninja Motorsport + pinzas freno
const bodyMirrorGlass = new PrimBuilder(); // 11: Cristal espejos
const wheelSidewallYellow = new PrimBuilder(); // 12: Letras amarillas neumático

// ---- Parámetros geométricos Katana GT3 (4.74m x 2.03m x 1.32m, batalla 2.78m) ----
const X_REAR = -2.35;
const X_FRONT = 2.39;
const WHEEL_R = 0.335;
const RIDE_DROP = 0.03;
const HUBS = [
  { x: 1.44, y: WHEEL_R, z: -0.835, front: true, side: -1 },
  { x: 1.44, y: WHEEL_R, z: 0.835, front: true, side: 1 },
  { x: -1.34, y: WHEEL_R, z: -0.875, front: false, side: -1 },
  { x: -1.34, y: WHEEL_R, z: 0.875, front: false, side: 1 },
];

// Anchura media: coupé GT3 japonés musculoso y cuadrado-atlético
const HW_CURVE = [
  [-2.35, 0.92],
  [-1.95, 0.995],
  [-1.34, 1.015], // Aleta trasera musculosa
  [-0.60, 0.995],
  [0.10, 0.975], // Puertas rectas musculosas
  [0.80, 0.99],
  [1.44, 1.015], // Paso de rueda delantero ancho GT3
];

function hwAt(x) {
  if (x <= 1.44) return evalCurve(HW_CURVE, x);
  const t = clamp((x - 1.44) / (X_FRONT - 1.44), 0, 1);
  return 1.015 - 0.285 * Math.pow(t, 2.55);
}

// Línea de cintura alta y musculosa de coupé motor delantero (sobrada holgura sobre las ruedas delanteras)
function beltYAt(x) {
  if (x <= 0.62) {
    const pts = [
      [-2.35, 0.94], // Maletero alto musculoso estilo R35
      [-1.70, 0.955],
      [-1.34, 0.945],
      [-0.55, 0.91],
      [0.15, 0.885],
      [0.62, 0.89],
    ];
    return evalCurve(pts, x);
  }
  const t = clamp((x - 0.62) / (X_FRONT - 0.62), 0, 1);
  // Capó largo de motor delantero V6 bajando limpio hacia el frontal (y = 0.89 -> 0.44)
  return 0.89 - 0.45 * Math.pow(t, 2.15);
}

const SIDE_TOP_Z_OFFSET = Math.sin(Math.PI * 0.85) * 0.042 - 0.072;
function topEdgeZ(x) {
  return hwAt(x) + SIDE_TOP_Z_OFFSET;
}

// Doble respiradero hundido de extracción de calor del V6 Biturbo en el capó delantero
function hoodVentDepth(x, z) {
  if (x < 1.02 || x > 1.62) return 0;
  const az = Math.abs(z);
  if (az < 0.14 || az > 0.56) return 0;
  const tx = smoothstep(1.02, 1.18, x) * (1 - smoothstep(1.48, 1.62, x));
  const tz = smoothstep(0.14, 0.22, az) * (1 - smoothstep(0.48, 0.56, az));
  const ramp = lerp(0.55, 1.0, (x - 1.02) / 0.60);
  return -0.048 * tx * tz * ramp;
}

// Superficie del capó soldada exactamente a beltYAt(x) en zn = 1 (0 grietas)
function hoodSurfaceY(x, z) {
  const yE = beltYAt(x);
  const t = clamp((x - 0.62) / (X_FRONT - 0.62), 0, 1);
  const zEdge = Math.max(0.05, topEdgeZ(x));
  const zn = clamp(Math.abs(z) / zEdge, 0, 1);
  // Abombamiento central musculoso para el V6 Biturbo delantero (se anula exactamente en zn = 1)
  const powerDome = 0.032 * (1 - zn * zn) * Math.sin(t * Math.PI * 0.92);
  return yE + powerDome + hoodVentDepth(x, z);
}

// Techo de coupé deportivo japonés (1.32 m de alto, pilar A retrasado, línea limpia)
const ROOF_X0 = -0.84;
const ROOF_X1 = 0.34;
function roofYCenter(x) {
  return 1.35 - 0.12 * (x + 0.25) * (x + 0.25);
}
function roofYEdge(x) {
  return roofYCenter(x) - 0.032;
}
function roofZEdge(x) {
  return 0.615 + 0.035 * (x + 0.25) * (x + 0.25);
}

// Arco de rueda concéntrico (3.5 cm de holgura radial)
function wheelArchCutY(x, zAbs) {
  let archY = 0;
  const rArch = WHEEL_R + 0.035;
  const yCenterPreDrop = WHEEL_R + RIDE_DROP;
  for (const wx of [1.44, -1.34]) {
    const dx = x - wx;
    if (Math.abs(dx) < rArch && zAbs > 0.65) {
      const h = yCenterPreDrop + Math.sqrt(Math.max(0, rArch * rArch - dx * dx));
      if (h > archY) archY = h;
    }
  }
  return archY;
}

// ---- 1. LATERALES MUSCULOSOS EN GRIS TITANIO STEALTH + EXTRACTOR TRAS ALETAS DELANTERAS + TALONERAS CARBONO ----
{
  const NV = 16;
  const xSet = new Set();
  for (let i = 0; i <= 62; i++)
    xSet.add(Number(lerp(X_REAR, X_FRONT, i / 62).toFixed(4)));
  for (const wx of [1.44, -1.34]) {
    for (let k = -10; k <= 10; k++) {
      const a = (k / 10) * (Math.PI * 0.5);
      xSet.add(Number(clamp(wx + Math.sin(a) * 0.37, X_REAR, X_FRONT).toFixed(4)));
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
      const yFloor = x < -1.92 ? lerp(0.088, 0.17, (-1.92 - x) / 0.43) : 0.085;
      const yBot = Math.max(yFloor, wheelArchCutY(x, hw));
      const row = [];
      for (let j = 0; j <= NV; j++) {
        const v = j / NV;
        const y = lerp(yBot, yBelt, v);
        // Nervio lateral afilado tipo katana + undercut sutil tras el paso de rueda delantero
        const fenderGill =
          -0.065 *
          smoothstep(0.62, 0.88, x) *
          (1 - smoothstep(1.00, 1.07, x)) *
          smoothstep(0.14, 0.30, v) *
          (1 - smoothstep(0.70, 0.86, v));
        const doorCrease =
          -0.028 *
          Math.sin(smoothstep(-0.95, 0.65, x) * Math.PI) *
          Math.sin(v * Math.PI);
        const tumble =
          Math.sin(v * Math.PI * 0.85) * 0.042 - (1 - v) * (1 - v) * 0.042;
        const topRoll =
          v > 0.68 ? -0.072 * Math.pow((v - 0.68) / 0.32, 1.85) : 0;
        row.push([x, y, side * (hw + tumble + doorCrease + fenderGill + topRoll)]);
      }
      grid.push(row);
    }
    bodyGunmetal.addGrid(grid, side === 1);

    // Revestimiento oscuro conformal dentro de la branquia de extracción tras la rueda delantera (0 clipping)
    const gillGrid = [];
    for (let ix = 0; ix <= 8; ix++) {
      const tx = ix / 8;
      const x = lerp(0.76, 1.04, tx);
      const hw = hwAt(x);
      const yBelt = beltYAt(x);
      const yBot = Math.max(0.085, wheelArchCutY(x, hw));
      const row = [];
      for (let jv = 0; jv <= 10; jv++) {
        const v = lerp(0.18, 0.80, jv / 10);
        const y = lerp(yBot, yBelt, v);
        const w =
          smoothstep(0.62, 0.88, x) *
          (1 - smoothstep(1.00, 1.07, x)) *
          smoothstep(0.14, 0.30, v) *
          (1 - smoothstep(0.70, 0.86, v));
        const fenderGill = -0.065 * w;
        const tumble =
          Math.sin(v * Math.PI * 0.85) * 0.042 - (1 - v) * (1 - v) * 0.042;
        const topRoll =
          v > 0.68 ? -0.072 * Math.pow((v - 0.68) / 0.32, 1.85) : 0;
        const edgeMask = smoothstep(0.0, 0.18, tx) * (1 - smoothstep(0.82, 1.0, tx));
        const offsetOut = lerp(-0.016, 0.008, smoothstep(0.25, 0.55, w) * edgeMask);
        row.push([x, y, side * (hw + tumble + fenderGill + topRoll + offsetOut)]);
      }
      gillGrid.push(row);
    }
    bodyCarbon.addGrid(gillGrid, side === 1);

    // Talonera aero de carbono + línea carmesí Ninja Motorsport recorriendo el lateral
    bodyCarbon.addBox(-0.96, 1.04, 0.072, 0.118, side * 0.84, side * 0.995);
    bodyRedAccent.addBox(-0.95, 1.03, 0.104, 0.118, side * 0.985, side * 1.002);
  }
}

// ---- 2. CAPÓ LARGO V6 BITURBO + DOBLE RESPIRADERO HUNDIDO + BRANQUIAS GT3 + FAROS BOOMERANG LED ----
{
  const NX = 44;
  const NZ = 38;
  const xStart = 0.62;
  const xEnd = X_FRONT;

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
  bodyGunmetal.addGrid(hoodGrid, false);

  // Rejillas oscuras de carbono + marco fino dentro de los dos respiraderos del capó
  for (const side of [-1, 1]) {
    const zIn = side * 0.20;
    const zOut = side * 0.50;
    const zA = Math.min(zIn, zOut);
    const zB = Math.max(zIn, zOut);
    const vGrid = [];
    for (let ix = 0; ix <= 6; ix++) {
      const x = lerp(1.12, 1.54, ix / 6);
      const row = [];
      for (let iz = 0; iz <= 6; iz++) {
        const z = lerp(zA, zB, iz / 6);
        row.push([x, hoodSurfaceY(x, z) + 0.003, z]);
      }
      vGrid.push(row);
    }
    bodyCarbon.addGrid(vGrid, false);

    // 4 branquias GT3 de extracción sobre el paso de rueda delantero
    const lA = Math.min(side * 0.65, side * 0.85);
    const lB = Math.max(side * 0.65, side * 0.85);
    for (let k = 0; k < 4; k++) {
      const lx0 = lerp(1.22, 1.54, k / 3);
      const lx1 = lx0 + 0.036;
      bodyCarbon.addGrid(
        [
          [
            [lx0, hoodSurfaceY(lx0, lA) + 0.012, lA],
            [lx0, hoodSurfaceY(lx0, lB) + 0.012, lB],
          ],
          [
            [lx1, hoodSurfaceY(lx1, lA) + 0.004, lA],
            [lx1, hoodSurfaceY(lx1, lB) + 0.004, lB],
          ],
        ],
        false,
      );
    }

    // Faros delanteros afilados estilo japonés (mirada agresiva hacia atrás sobre la aleta con firma LED en rayo/Z)
    const hlGrid = [];
    const lensGrid = [];
    for (let ix = 0; ix <= 10; ix++) {
      const t = ix / 10; // 0 = cola afilada atrás (x=1.68), 1 = borde delantero (x=2.25)
      const x = lerp(1.68, 2.25, t);
      const zIn = side * lerp(0.79, 0.48, Math.pow(t, 0.78));
      const zOut = side * lerp(0.895, 0.73, Math.pow(t, 1.45));
      const zA2 = Math.min(zIn, zOut);
      const zB2 = Math.max(zIn, zOut);
      const rowB = [];
      const rowL = [];
      for (let iz = 0; iz <= 8; iz++) {
        const u = iz / 8;
        const z = lerp(zA2, zB2, u);
        const yS = hoodSurfaceY(x, z);
        const dish = Math.sin(t * Math.PI) * Math.sin(u * Math.PI) * 0.007;
        rowB.push([x, yS + 0.004 - dish, z]);
        rowL.push([x, yS + 0.015, z]);
      }
      hlGrid.push(rowB);
      lensGrid.push(rowL);
    }
    bodyCarbon.addGrid(hlGrid, false);
    glassCab.addGrid(lensGrid, false);

    // Firma LED DRL afilada en rayo recorriendo el borde exterior-delantero del faro
    const drlGrid = [];
    for (let ix = 0; ix <= 1; ix++) {
      const xOff = ix === 0 ? -0.022 : 0.0;
      const row = [];
      for (let iz = 0; iz <= 12; iz++) {
        const u = iz / 12;
        const z = side * lerp(0.49, 0.87, u);
        const x = lerp(2.22, 1.72, Math.pow(u, 1.1)) + xOff;
        row.push([x, hoodSurfaceY(x, z) + 0.013, z]);
      }
      drlGrid.push(side === 1 ? row : row.slice().reverse());
    }
    headlights.addGrid(drlGrid, false);

    // Proyector LED compacto interior
    const modGrid = [];
    for (let ix = 0; ix <= 2; ix++) {
      const x = lerp(1.98, 2.09, ix / 2);
      const zA3 = Math.min(side * 0.62, side * 0.75);
      const zB3 = Math.max(side * 0.62, side * 0.75);
      modGrid.push([
        [x, hoodSurfaceY(x, zA3) + 0.010, zA3],
        [x, hoodSurfaceY(x, zB3) + 0.010, zB3],
      ]);
    }
    headlights.addGrid(modGrid, false);
  }
}

// ---- 3. FRONTAL GT3 JAPONÉS: GRAN PARRILLA TRAPEZOIDAL EN CARBONO + SPLITTER CON FILO CARMESÍ + DOBLE CANARD ----
{
  // Gran boca central trapezoidal oscura (radiador + intercooler V6 Biturbo)
  const mouthGrid = [];
  for (let iv = 0; iv <= 6; iv++) {
    const v = iv / 6;
    const halfW = lerp(0.74, 0.60, v);
    const row = [];
    for (let j = 0; j <= 18; j++) {
      const s = lerp(-1, 1, j / 18);
      const z = s * halfW;
      const x = X_FRONT - z * z * 0.24 - 0.04 - (1 - v) * 0.02;
      const y = lerp(0.105, 0.43 - Math.abs(z) * 0.02, v);
      row.push([x, y, z]);
    }
    mouthGrid.push(row);
  }
  bodyCarbon.addGrid(mouthGrid, false);
  // Barra horizontal de impacto de carbono + emblema carmesí discreto Ninja en la parrilla
  bodyCarbon.addBox(2.26, 2.35, 0.26, 0.30, -0.64, 0.64);
  bodyRedAccent.addBox(2.33, 2.365, 0.265, 0.295, -0.055, 0.055);

  // Esquinas del paragolpes en Gris Titanio Stealth soldadas a las aletas delanteras
  for (const side of [-1, 1]) {
    const cornerGrid = [];
    for (let iv = 0; iv <= 6; iv++) {
      const v = iv / 6;
      const zIn = side * lerp(0.73, 0.59, v);
      const zOut = side * lerp(0.92, 0.85, v);
      const zA = Math.min(zIn, zOut);
      const zB = Math.max(zIn, zOut);
      const row = [];
      for (let j = 0; j <= 6; j++) {
        const z = lerp(zA, zB, j / 6);
        const x = X_FRONT - z * z * 0.26 - (1 - v) * 0.018;
        const y = lerp(0.102, 0.44 - Math.abs(z) * 0.03, v);
        row.push([x, y, z]);
      }
      cornerGrid.push(row);
    }
    bodyGunmetal.addGrid(cornerGrid, false);
  }

  // Splitter delantero plano de carbono (1.6 cm) con filo frontal en Carmesí Ninja Motorsport
  const splitRings = [];
  const stripeRings = [];
  for (let j = 0; j <= 28; j++) {
    const s = lerp(-1, 1, j / 28);
    const a = Math.abs(s);
    const z = s * 0.955;
    const xFront = X_FRONT + 0.088 - a * a * 0.29;
    const xBack = xFront - 0.26;
    splitRings.push([
      [xBack, 0.095, z],
      [xFront - 0.012, 0.093, z],
      [xFront, 0.085, z],
      [xFront - 0.008, 0.077, z],
      [xBack, 0.077, z],
    ]);
    stripeRings.push([
      [xFront - 0.015, 0.094, z],
      [xFront + 0.005, 0.088, z],
      [xFront + 0.005, 0.081, z],
      [xFront - 0.015, 0.078, z],
    ]);
  }
  bodyCarbon.addLoft(splitRings, true, true);
  bodyRedAccent.addLoft(stripeRings, true, true);

  // Doble canard (dive planes) de carbono en ambas esquinas del paragolpes
  for (const side of [-1, 1]) {
    const zIn = side * 0.87;
    const zOut = side * 0.975;
    for (const [yOff, xShift] of [
      [0.20, 0.0],
      [0.32, -0.05],
    ]) {
      const can = [
        [
          [2.24 + xShift, yOff, zIn],
          [1.95 + xShift, yOff + 0.07, zIn],
          [1.95 + xShift, yOff + 0.082, zIn],
          [2.24 + xShift, yOff + 0.011, zIn],
        ],
        [
          [2.20 + xShift, yOff + 0.01, zOut],
          [1.97 + xShift, yOff + 0.09, zOut],
          [1.97 + xShift, yOff + 0.10, zOut],
          [2.20 + xShift, yOff + 0.019, zOut],
        ],
      ];
      bodyCarbon.addLoft(side === 1 ? can : can.slice().reverse(), true, true);
    }
  }
}

// ---- 4. CABINA COUPÉ R35 (TECHO FLOTANTE CON PILARES A NEGROS) + LUNETA TRASERA + MALETERO CORTO ----
{
  const NX = 18;
  function roofFrontX(zn) {
    return ROOF_X1 + (1 - zn * zn) * 0.06;
  }

  // Techo de fibra de carbono vista (contraste GT3 japonés brutal con el Gris Titanio Stealth!)
  {
    const grid = [];
    for (let i = 0; i <= NX; i++) {
      const u = i / NX;
      const row = [];
      for (let j = 0; j <= 10; j++) {
        const s = lerp(-1, 1, j / 10);
        const zn = Math.abs(s);
        const x = lerp(ROOF_X0, roofFrontX(zn), u);
        const ze = roofZEdge(Math.min(x, ROOF_X1));
        const z = s * ze;
        const yC = roofYCenter(x);
        const yE = roofYEdge(x);
        row.push([x, lerp(yC, yE, zn * zn), z]);
      }
      grid.push(row);
    }
    bodyCarbon.addGrid(grid, false);
  }

  // Pilares A negros oscurecidos (efecto techo flotante icónico) + Pilares B + Pilares C musculosos en Gris Titanio
  for (const side of [-1, 1]) {
    // Pilar A en carbono oscuro
    const pA = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      const x = lerp(0.76, ROOF_X1 + 0.005, t);
      const y =
        lerp(0.875, roofYEdge(ROOF_X1) - 0.008, t) +
        Math.sin(t * Math.PI) * 0.02;
      const z = side * lerp(0.82, roofZEdge(ROOF_X1) - 0.010, t);
      const ring = [];
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2;
        ring.push([x + Math.cos(a) * 0.024, y, z + Math.sin(a) * 0.015]);
      }
      pA.push(ring);
    }
    bodyCarbon.addLoft(pA, true, true);

    // Pilar B fino de carbono
    const pB = [];
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      const x = lerp(-0.34, -0.36, t);
      const y = lerp(beltYAt(-0.34) - 0.004, roofYEdge(-0.35) - 0.008, t);
      const z = side * lerp(hwAt(-0.34) - 0.135, roofZEdge(-0.35) - 0.015, t);
      const ring = [];
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2;
        ring.push([x + Math.cos(a) * 0.018, y, z + Math.sin(a) * 0.012]);
      }
      pB.push(ring);
    }
    bodyCarbon.addLoft(pB, true, true);

    // Pilar C musculoso en Gris Titanio Stealth bajando limpio hacia el maletero
    const cGrid = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      const x = lerp(ROOF_X0, -1.78, t);
      const yIn = lerp(roofYEdge(ROOF_X0), 0.955, Math.pow(t, 0.9));
      const yOut = beltYAt(x);
      const zIn = side * lerp(roofZEdge(ROOF_X0) - 0.02, 0.65, t);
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
    bodyGunmetal.addGrid(cGrid, false);
  }

  // Parabrisas curvo envolvente + limpiaparabrisas central
  {
    const grid = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      const hw = lerp(roofZEdge(ROOF_X1) - 0.006, 0.82, t);
      const row = [];
      for (let j = 0; j <= 16; j++) {
        const s = lerp(-1, 1, j / 16);
        const s2 = s * s;
        const xTop = ROOF_X1 + (1 - s2) * 0.06;
        const xBot = 0.76 + (1 - s2) * 0.15;
        const x = lerp(xTop, xBot, t);
        const yTopC = roofYCenter(xTop) - 0.005;
        const yBotC = 0.892;
        const yC = lerp(yTopC, yBotC, t) + Math.sin(t * Math.PI) * 0.025;
        const yDrop = s2 * lerp(0.030, 0.042, t);
        row.push([x, yC - yDrop, s * hw]);
      }
      grid.push(row);
    }
    glassCab.addGrid(grid, false);
    bodyCarbon.addTube([0.90, 0.90, 0.0], [0.46, 1.24, -0.02], 0.008, 0.007, 6);
  }

  // Ventanillas laterales de coupé GT3
  for (const side of [-1, 1]) {
    const grid = [];
    for (const x of [-0.82, -0.35, 0.05, 0.34, 0.74]) {
      const yBot = beltYAt(x) + 0.008;
      const yTop =
        x <= ROOF_X1
          ? roofYEdge(x) - 0.010
          : lerp(roofYEdge(ROOF_X1) - 0.010, 0.885, (x - ROOF_X1) / (0.76 - ROOF_X1));
      const zBot = side * (hwAt(x) - 0.13);
      const zTop =
        side *
        (x <= ROOF_X1
          ? roofZEdge(x) - 0.010
          : lerp(roofZEdge(ROOF_X1) - 0.010, 0.815, (x - ROOF_X1) / (0.76 - ROOF_X1)));
      grid.push([
        [x, yBot, zBot],
        [x, yTop, zTop],
      ]);
    }
    glassCab.addGrid(grid, side === 1);
  }

  // Luneta trasera inclinada + tapa de maletero corta y plana en Gris Titanio Stealth
  {
    const rearGlass = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      const x = lerp(-1.78, ROOF_X0, t);
      const yC = lerp(0.96, roofYCenter(ROOF_X0) - 0.008, t);
      const hw = lerp(0.65, roofZEdge(ROOF_X0) - 0.02, t);
      const row = [];
      for (let j = 0; j <= 8; j++) {
        const s = lerp(-1, 1, j / 8);
        row.push([x, yC - s * s * 0.020, s * hw]);
      }
      rearGlass.push(row);
    }
    glassCab.addGrid(rearGlass, false);

    // Tapa del maletero (x = -2.35 .. -1.78) soldada exactamente a los flancos traseros
    const trunkGrid = [];
    for (let i = 0; i <= 8; i++) {
      const x = lerp(X_REAR, -1.78, i / 8);
      const zEdge = topEdgeZ(x);
      const yB = beltYAt(x);
      const row = [];
      for (let j = 0; j <= 10; j++) {
        const s = lerp(-1, 1, j / 10);
        const z = s * zEdge;
        row.push([x, yB + (1 - s * s) * 0.016, z]);
      }
      trunkGrid.push(row);
    }
    bodyGunmetal.addGrid(trunkGrid, false);
  }
}

// ---- 5. ZAGA GT3 JAPONESA SOLDADA: DOBLE FIRMA LED HEXAGONAL/ANILLO, ESCAPES DOBLES, DIFUSOR Y ALERÓN SWAN-NECK ----
{
  const zRearTop = topEdgeZ(X_REAR);
  const hwRear = hwAt(X_REAR);

  // Banda superior trasera continua soldada a topEdgeZ(X_REAR)
  const rearTopGrid = [];
  for (let iv = 0; iv <= 4; iv++) {
    const v = iv / 4;
    const row = [];
    for (let j = 0; j <= 16; j++) {
      const s = lerp(-1, 1, j / 16);
      const z = s * zRearTop;
      const y = lerp(0.84, 0.94 + (1 - s * s) * 0.016, v);
      row.push([X_REAR, y, z]);
    }
    rearTopGrid.push(row);
  }
  bodyGunmetal.addGrid(rearTopGrid, true);

  // Mejillas laterales traseras siguiendo EXACTAMENTE la curva de los flancos en X_REAR (0 ranuras)
  for (const side of [-1, 1]) {
    const cheekGrid = [];
    for (let iv = 0; iv <= 12; iv++) {
      const v = iv / 12;
      const y = lerp(0.17, 0.94, v);
      const tumbleR = Math.sin(v * Math.PI * 0.85) * 0.042 - (1 - v) * (1 - v) * 0.042;
      const topRollR = v > 0.68 ? -0.072 * Math.pow((v - 0.68) / 0.32, 1.85) : 0;
      const zFlankExact = hwRear + tumbleR + topRollR;
      const zIn = side * Math.min(0.84, zFlankExact - 0.015);
      const zOut = side * zFlankExact;
      const zA = Math.min(zIn, zOut);
      const zB = Math.max(zIn, zOut);
      const row = [];
      for (let j = 0; j <= 4; j++) {
        row.push([X_REAR, y, lerp(zA, zB, j / 4)]);
      }
      cheekGrid.push(row);
    }
    bodyGunmetal.addGrid(cheekGrid, true);
  }

  // Panel trasero oscuro de carbono con rejilla de evacuación de lado a lado (y = 0.37 .. 0.845)
  bodyCarbon.addBox(X_REAR + 0.022, X_REAR + 0.072, 0.37, 0.845, -0.845, 0.845);
  for (const gy of [0.44, 0.52, 0.60, 0.68]) {
    bodyCarbon.addBox(X_REAR - 0.006, X_REAR + 0.030, gy - 0.005, gy + 0.005, -0.835, 0.835);
  }

  // Firma LED trasera moderna japonesa: DOBLE ANILLO HEXAGONAL PARTIDO por lado (homenaje futurista no denunciable)
  for (const side of [-1, 1]) {
    for (const [cz, r] of [
      [side * 0.52, 0.058],
      [side * 0.72, 0.068],
    ]) {
      const cy = 0.765;
      // Anillo hexagonal luminoso (6 segmentos) con centro oscuro
      for (let k = 0; k < 6; k++) {
        const a0 = (k / 6) * Math.PI * 2;
        const a1 = ((k + 1) / 6) * Math.PI * 2;
        taillights.addTube(
          [X_REAR - 0.016, cy + Math.sin(a0) * r, cz + Math.cos(a0) * r],
          [X_REAR - 0.016, cy + Math.sin(a1) * r, cz + Math.cos(a1) * r],
          0.011,
          0.011,
          8,
          false,
        );
      }
    }
  }
  // Luz de lluvia FIA vertical central
  taillights.addBox(X_REAR - 0.022, X_REAR + 0.010, 0.48, 0.58, -0.020, 0.020);

  // Dos grandes salidas de escape de titanio integradas sobre el difusor
  for (const side of [-1, 1]) {
    const ez = side * 0.46;
    const ey = 0.445;
    bodyCarbon.addTube([X_REAR + 0.04, ey, ez], [X_REAR - 0.020, ey, ez], 0.068, 0.066, 18, false);
    bodyMetal.addTube([X_REAR + 0.08, ey, ez], [X_REAR - 0.058, ey, ez], 0.052, 0.050, 18, false);
  }

  // Difusor trasero GT3 integrado con el suelo plano y 6 aletas afiladas
  {
    const diffFloor = [];
    for (let ix = 0; ix <= 10; ix++) {
      const t = ix / 10;
      const x = lerp(-1.72, X_REAR - 0.018, t);
      const y = lerp(0.078, 0.372, t * t * 0.62 + t * 0.38);
      diffFloor.push([
        [x, y, -0.845],
        [x, y, 0.845],
      ]);
    }
    bodyCarbon.addGrid(diffFloor, true);
    bodyCarbon.addBox(X_REAR - 0.025, X_REAR + 0.045, 0.360, 0.386, -0.855, 0.855);
    for (const fz of [-0.66, -0.40, -0.14, 0.14, 0.40, 0.66]) {
      const finRings = [];
      for (let ix = 0; ix <= 6; ix++) {
        const t = ix / 6;
        const x = lerp(-1.70, X_REAR - 0.032, t);
        const yTop = lerp(0.088, 0.370, t * t * 0.62 + t * 0.38);
        const yBot = lerp(0.076, 0.145, t * t);
        finRings.push([
          [x, yBot, fz - 0.006],
          [x, yTop, fz - 0.006],
          [x, yTop, fz + 0.006],
          [x, yBot, fz + 0.006],
        ]);
      }
      bodyCarbon.addLoft(finRings, true, true);
    }
  }

  // ALERÓN TRASERO GT3 JAPONÉS SWAN-NECK (alto a la altura del techo coupé: 1.24 m) + endplates con acento carmesí
  {
    const wingY = 1.245;
    const wingHalfZ = 0.98;
    const chord = 0.31;
    const wingRings = [];
    for (let j = 0; j <= 24; j++) {
      const s = lerp(-1, 1, j / 24);
      const z = s * wingHalfZ;
      const camber = (1 - s * s) * 0.018;
      const sweep = s * s * 0.026;
      const ring = [];
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        const u = 0.5 * (1 - Math.cos(a));
        const thick = 0.016 * Math.sin(u * Math.PI) * (1 - 0.35 * u);
        const yOff = (a <= Math.PI ? thick : -thick * 0.65) + u * 0.030;
        ring.push([-2.06 - u * chord - sweep, wingY + yOff + camber, z]);
      }
      wingRings.push(ring);
    }
    bodyCarbon.addLoft(wingRings, true, true);

    for (const side of [-1, 1]) {
      const sz = side * 0.40;
      const swanPts = [
        [-1.98, 0.945, sz],
        [-2.00, 1.08, sz],
        [-2.04, 1.21, sz],
        [-2.10, 1.32, sz],
        [-2.20, 1.318, sz],
        [-2.23, 1.262, sz],
      ];
      for (let k = 0; k < swanPts.length - 1; k++) {
        const pA = swanPts[k],
          pB = swanPts[k + 1];
        const rA = [
          [pA[0] + 0.026, pA[1], pA[2] - 0.008],
          [pA[0] + 0.026, pA[1], pA[2] + 0.008],
          [pA[0] - 0.026, pA[1], pA[2] + 0.008],
          [pA[0] - 0.026, pA[1], pA[2] - 0.008],
        ];
        const rB = [
          [pB[0] + 0.026, pB[1], pB[2] - 0.008],
          [pB[0] + 0.026, pB[1], pB[2] + 0.008],
          [pB[0] - 0.026, pB[1], pB[2] + 0.008],
          [pB[0] - 0.026, pB[1], pB[2] - 0.008],
        ];
        bodyCarbon.addLoft([rA, rB], true, true);
      }
      bodyMetal.addBox(-2.26, -2.17, 1.255, 1.282, sz - 0.013, sz + 0.013);

      // Endplate poligonal anguloso GT3 con filo superior en Carmesí Ninja Motorsport
      const ez = side * wingHalfZ;
      const poly2D = [
        [-1.98, 1.13],
        [-2.05, 1.345],
        [-2.42, 1.375],
        [-2.45, 1.20],
        [-2.28, 1.18],
        [-2.24, 1.09],
        [-2.04, 1.09],
      ];
      bodyCarbon.addLoft(
        [
          poly2D.map(([x, y]) => [x, y, ez - 0.008]),
          poly2D.map(([x, y]) => [x, y, ez + 0.008]),
        ],
        true,
        true,
      );
      bodyRedAccent.addBox(-2.42, -2.05, 1.348, 1.368, ez - 0.011, ez + 0.011);
    }
  }
}

// ---- 6. RETROVISORES AERO DE CARBONO CON CARCASA CARMESÍ ANCLADOS EN LA PUERTA ----
for (const side of [-1, 1]) {
  const sx = 0.42,
    sy = 0.87,
    sz = side * 0.88;
  const mx = 0.36,
    my = 0.94,
    mz = side * 1.06;
  bodyCarbon.addTube([sx, sy, sz], [mx + 0.02, my - 0.01, mz - side * 0.04], 0.014, 0.011, 10);
  const pod = [];
  for (let i = 0; i <= 6; i++) {
    const t = i / 6;
    const x = lerp(mx + 0.075, mx - 0.065, t);
    const rY = 0.038 * Math.sin(clamp(t * 0.88 + 0.12, 0.05, 0.98) * Math.PI);
    const rZ = 0.072 * Math.sin(clamp(t * 0.88 + 0.12, 0.05, 0.98) * Math.PI);
    const ring = [];
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      ring.push([x, my + Math.sin(a) * rY, mz + Math.cos(a) * rZ]);
    }
    pod.push(ring);
  }
  bodyRedAccent.addLoft(pod, true, true);
  bodyMirrorGlass.addBox(mx - 0.068, mx - 0.060, my - 0.022, my + 0.022, mz - 0.052, mz + 0.052);
}

// ---- 7. COCKPIT GT3 DE CARBONO + PANTALLA TELEMETRÍA + BAQUET COMPETICIÓN + JAULA ANTIVUELCO FIA TITANIO ----
{
  // Suelo plano de carbono + pasos de rueda sellados + mamparo trasero
  bodyCarbon.addBox(X_REAR + 0.08, X_FRONT - 0.1, 0.072, 0.095, -0.84, 0.84);
  for (const side of [-1, 1]) {
    bodyInterior.addBox(0.95, 1.54, 0.14, 0.72, side * 0.56, side * 0.82);
    bodyCarbon.addBox(-1.74, -0.90, 0.14, 0.80, side * 0.52, side * 0.88);
    bodyCarbon.addBox(-0.62, 0.66, 0.14, 0.76, side * 0.71, side * 0.74);
  }
  bodyCarbon.addBox(-0.98, -0.84, 0.12, 1.06, -0.68, 0.68);
  bodyCarbon.addBox(-0.78, 0.68, 0.12, 0.34, -0.10, 0.10);

  // Salpicadero GT3 en carbono con pantalla digital de telemetría y botonera central inclinada
  bodyCarbon.addBox(0.32, 0.78, 0.64, 0.78, -0.70, 0.70);
  bodyInterior.addBox(0.28, 0.54, 0.72, 0.86, -0.54, -0.22); // Visera telemetría
  headlights.addBox(0.272, 0.282, 0.755, 0.825, -0.47, -0.29); // Pantalla digital luminosa
  bodyCarbon.addBox(0.18, 0.44, 0.34, 0.68, -0.09, 0.09); // Consola switchboard central
  bodyRedAccent.addBox(0.172, 0.184, 0.56, 0.61, -0.04, 0.04); // Botón START / FIRE rojo

  // Baquets de competición en carbono con tapizado oscuro y ribete carmesí
  for (const sz of [-0.37, 0.37]) {
    bodyCarbon.addBox(-0.56, 0.04, 0.15, 0.25, sz - 0.21, sz + 0.21);
    bodyInterior.addBox(-0.52, 0.00, 0.24, 0.28, sz - 0.17, sz + 0.17);
    bodyCarbon.addBox(-0.66, -0.54, 0.22, 0.98, sz - 0.21, sz + 0.21);
    bodyInterior.addBox(-0.55, -0.51, 0.28, 0.92, sz - 0.16, sz + 0.16);
    bodyRedAccent.addBox(-0.514, -0.506, 0.76, 0.84, sz - 0.11, sz + 0.11);
  }

  // Volante mariposa GT3 en carbono con barra LED superior y levas metálicas
  const wx = 0.16,
    wy = 0.73,
    wz = -0.38;
  bodyCarbon.addTube([wx + 0.18, wy + 0.02, wz], [wx, wy, wz], 0.024, 0.022, 10);
  bodyCarbon.addBox(wx - 0.015, wx + 0.015, wy - 0.08, wy + 0.08, wz - 0.145, wz + 0.145);
  bodyInterior.addBox(wx - 0.02, wx + 0.02, wy - 0.095, wy + 0.095, wz - 0.155, wz - 0.115);
  bodyInterior.addBox(wx - 0.02, wx + 0.02, wy - 0.095, wy + 0.095, wz + 0.115, wz + 0.155);
  taillights.addBox(wx - 0.018, wx - 0.008, wy + 0.068, wy + 0.082, wz - 0.055, wz + 0.055);
  bodyMetal.addBox(wx + 0.032, wx + 0.042, wy - 0.05, wy + 0.06, wz - 0.15, wz - 0.09);
  bodyMetal.addBox(wx + 0.032, wx + 0.042, wy - 0.05, wy + 0.06, wz + 0.09, wz + 0.15);

  // JAULA ANTIVUELCO FIA GT3 COMPLETA EN TITANIO
  {
    const rM = 0.020,
      rS = 0.016;
    const xH = -0.78;
    const yTR = roofYEdge(xH) - 0.045;
    const zTR = roofZEdge(xH) - 0.055;
    const xFT = ROOF_X1 - 0.03;
    const yTF = roofYEdge(xFT) - 0.042;
    const zTF = roofZEdge(xFT) - 0.055;

    bodyMetal.addTube([xH, yTR + 0.015, -zTR], [xH, yTR + 0.015, zTR], rM, rM, 10);
    bodyMetal.addTube([xFT, yTF + 0.012, -zTF], [xFT, yTF + 0.012, zTF], rS, rS, 10);
    bodyMetal.addTube([xH + 0.01, 0.78, -0.58], [xH + 0.01, 0.78, 0.58], rS, rS, 10);
    bodyMetal.addTube([xH, 0.22, -0.58], [xH, yTR, zTR - 0.02], rS, rS, 10);
    bodyMetal.addTube([xH, 0.22, 0.58], [xH, yTR, -(zTR - 0.02)], rS, rS, 10);

    for (const side of [-1, 1]) {
      const zB = side * 0.62;
      const zDB = side * 0.66;
      bodyMetal.addTube([xH, 0.16, zB], [xH, yTR, side * zTR], rM, rM, 10);
      bodyMetal.addTube([xH, yTR, side * zTR], [xFT, yTF, side * zTF], rM, rM, 10);
      bodyMetal.addTube([xFT, yTF, side * zTF], [0.68, 0.84, side * 0.68], rS, rS, 10);
      bodyMetal.addTube([0.68, 0.84, side * 0.68], [0.68, 0.18, side * 0.68], rS, rS, 10);
      bodyMetal.addTube([xH + 0.04, 0.24, zDB], [0.64, 0.58, zDB], rS, rS, 10);
      bodyMetal.addTube([xH + 0.04, 0.58, zDB], [0.64, 0.24, zDB], rS, rS, 10);
      bodyMetal.addTube([xH, yTR - 0.02, side * zTR], [-1.42, 0.86, side * 0.52], rS, rS, 10);
    }
  }
}

// ---- 8. RUEDA CANÓNICA ÚNICA EN (0,0,0): LLANTA JDM 6 RADIOS FORJADA NEGRO SATINADO (estilo TE37/GT3) ----
{
  const rOut = WHEEL_R;
  const rRim = 0.242;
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

  // Barril de llanta negro satinado forjado
  const rimRings = [];
  for (const [rp, dz] of [
    [rRim, -halfW * 0.9],
    [rRim * 0.91, -halfW * 0.9],
    [rRim * 0.91, halfW * 0.9],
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
  wheelRim.addTube([0, 0, -0.072], [0, 0, 0.072], 0.068, 0.068, 18);
  wheelRim.addTube([0, 0, -0.102], [0, 0, 0.102], 0.034, 0.034, 6);

  // 6 RADIOS FORJADOS CÓNCAVOS JDM (estilo TE37 / GT3 japonés, simétrico en ±Z)
  for (const faceSign of [-1, 1]) {
    const zHub = faceSign * 0.056;
    const zFace = faceSign * (halfW * 0.82);
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      const ca = Math.cos(a),
        sa = Math.sin(a);
      const px = -sa,
        py = ca;
      for (const off of [-0.013, 0.013]) {
        wheelRim.addTube(
          [ca * 0.055 + px * off * 0.7, sa * 0.055 + py * off * 0.7, zHub],
          [ca * (rRim * 0.92) + px * off, sa * (rRim * 0.92) + py * off, zFace],
          0.015,
          0.012,
          8,
        );
      }
    }

    // Letras amarillas en el flanco: "NINJA MOTORS" / "KATANA GT3"
    const GLYPHS = {
      3: [[0.1, 0.9, 0.9, 0.9], [0.9, 0.9, 0.45, 0.5], [0.45, 0.5, 0.9, 0.25], [0.9, 0.25, 0.5, 0], [0.5, 0, 0.1, 0.12]],
      A: [[0, 0, 0.5, 1], [0.5, 1, 1, 0], [0.22, 0.4, 0.78, 0.4]],
      G: [[0.9, 0.85, 0.3, 1], [0.3, 1, 0, 0.5], [0, 0.5, 0.3, 0], [0.3, 0, 0.95, 0.15], [0.95, 0.15, 0.95, 0.5], [0.95, 0.5, 0.55, 0.5]],
      I: [[0.5, 0, 0.5, 1]],
      J: [[0.8, 1, 0.8, 0.2], [0.8, 0.2, 0.4, 0], [0.4, 0, 0.1, 0.25]],
      K: [[0, 0, 0, 1], [0.9, 1, 0, 0.45], [0, 0.45, 0.95, 0]],
      M: [[0, 0, 0, 1], [0, 1, 0.5, 0.35], [0.5, 0.35, 1, 1], [1, 1, 1, 0]],
      N: [[0, 0, 0, 1], [0, 1, 1, 0], [1, 0, 1, 1]],
      O: [[0.5, 1, 1, 0.5], [1, 0.5, 0.5, 0], [0.5, 0, 0, 0.5], [0, 0.5, 0.5, 1]],
      R: [[0, 0, 0, 1], [0, 1, 0.8, 1], [0.8, 1, 0.8, 0.55], [0.8, 0.55, 0, 0.55], [0.45, 0.55, 1, 0]],
      S: [[0.9, 0.88, 0.25, 1], [0.25, 1, 0, 0.72], [0, 0.72, 0.9, 0.28], [0.9, 0.28, 0.65, 0], [0.65, 0, 0, 0.12]],
      T: [[0, 1, 1, 1], [0.5, 1, 0.5, 0]],
    };
    function drawTireText(text, centerAngle, spanAngle, flipRadial) {
      const rBot = 0.274,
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
            0.0034,
            0.0034,
            6,
          );
        }
      }
    }
    drawTireText("NINJA MOTORS", Math.PI * 0.5, 1.55, false);
    drawTireText("KATANA GT3", -Math.PI * 0.5, 1.45, true);
  }

  // Disco carbocerámico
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

// 4 Pinzas de freno CARMESÍ competición fijas en los 4 bujes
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
  bodyRedAccent.addLoft(calRings, true, true);
}

// ---- Empaquetado GLB 2.0 ----
const parts = [
  { name: "body_chassis", prim: bodyGunmetal, matIdx: 0 },
  { name: "body_aero_carbon", prim: bodyCarbon, matIdx: 1 },
  { name: "glass_cabin", prim: glassCab, matIdx: 2 },
  { name: "body_headlights", prim: headlights, matIdx: 3 },
  { name: "body_taillights", prim: taillights, matIdx: 4 },
  { name: "wheel_tire", prim: wheelTire, matIdx: 5 },
  { name: "wheel_rim", prim: wheelRim, matIdx: 6 },
  { name: "wheel_brake_disc", prim: wheelBrakeDisc, matIdx: 7 },
  { name: "body_interior", prim: bodyInterior, matIdx: 8 },
  { name: "body_rollcage_metal", prim: bodyMetal, matIdx: 9 },
  { name: "body_crimson_accent", prim: bodyRedAccent, matIdx: 10 },
  { name: "body_mirror_glass", prim: bodyMirrorGlass, matIdx: 11 },
  { name: "wheel_sidewall_yellow", prim: wheelSidewallYellow, matIdx: 12 },
];

const materials = [
  {
    name: "paint_stealth_gunmetal",
    pbrMetallicRoughness: {
      baseColorFactor: [0.24, 0.27, 0.32, 1.0],
      metallicFactor: 0.62,
      roughnessFactor: 0.18,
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
      baseColorFactor: [0.04, 0.07, 0.12, 0.15],
      metallicFactor: 0.08,
      roughnessFactor: 0.03,
    },
  },
  {
    name: "headlight_led",
    pbrMetallicRoughness: {
      baseColorFactor: [1.0, 0.99, 0.96, 1.0],
      metallicFactor: 0.0,
      roughnessFactor: 0.08,
    },
    emissiveFactor: [1.0, 0.98, 0.92],
  },
  {
    name: "taillight_hex_led",
    pbrMetallicRoughness: {
      baseColorFactor: [0.98, 0.04, 0.06, 1.0],
      metallicFactor: 0.0,
      roughnessFactor: 0.1,
    },
    emissiveFactor: [0.98, 0.04, 0.06],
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
    name: "rim_satin_black",
    pbrMetallicRoughness: {
      baseColorFactor: [0.13, 0.14, 0.16, 1.0],
      metallicFactor: 0.72,
      roughnessFactor: 0.28,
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
    name: "metal_titanium",
    pbrMetallicRoughness: {
      baseColorFactor: [0.78, 0.80, 0.84, 1.0],
      metallicFactor: 0.88,
      roughnessFactor: 0.22,
    },
  },
  {
    name: "accent_ninja_crimson",
    pbrMetallicRoughness: {
      baseColorFactor: [0.92, 0.07, 0.11, 1.0],
      metallicFactor: 0.16,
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
    generator: "Carreras Scratch Car Builder - Ninja Motors Katana GT3",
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
  "models/cars/models/ninja_motors_katana_gt3_part01.glb",
);
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, glb);
console.log(
  `GLB generado: ${outPath} (${(glb.length / 1024).toFixed(1)} KB, ${meshes.length} mallas)`,
);
