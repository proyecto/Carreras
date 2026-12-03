"use strict";
/**
 * Genera desde cero el modelo 3D GLB 2.0 del Il Cavallo Italiano — Il Commendatore
 * (`models/cars/models/il_cavallo_italiano_il_commendatore_part01.glb`).
 *
 * Hiperdeportivo italiano V12 atmosférico central-trasero (inspiración Enzo):
 *   - Largo:   4,70 m (X: -2.32 .. +2.38)
 *   - Ancho:   2,035 m (Z: -1.018 .. +1.018)
 *   - Alto:    1,147 m (Y: 0 .. 1.15)
 *   - Batalla: 2,65 m (Eje delantero X=+1.38, eje trasero X=-1.27)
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
const bodyRosso = new PrimBuilder(); // 0: Rosso Corsa clásico brillante
const bodyCarbon = new PrimBuilder(); // 1: Fibra de carbono satinada (difusor, rejillas, tomas)
const glassCab = new PrimBuilder(); // 2: Parabrisas visera, ventanillas y luna V12
const headlights = new PrimBuilder(); // 3: Proyectores LED delanteros
const taillights = new PrimBuilder(); // 4: 4 pilotos traseros redondos LED
const wheelTire = new PrimBuilder(); // 5: Neumático slick
const wheelRim = new PrimBuilder(); // 6: Llantas forjadas 5 radios estrella plata
const wheelBrakeDisc = new PrimBuilder(); // 7: Discos carbocerámicos
const bodyInterior = new PrimBuilder(); // 8: Habitáculo carbono / cuero oscuro
const bodyMetal = new PrimBuilder(); // 9: Escapes cuádruples, admisión V12, aros pilotos
const bodyYellow = new PrimBuilder(); // 10: Pinzas freno amarillas, tacómetro, escudo lateral
const bodyMirrorGlass = new PrimBuilder(); // 11: Cristal espejos
const wheelSidewallYellow = new PrimBuilder(); // 12: Letras amarillas neumático
const bodyRedAccent = new PrimBuilder(); // 13: Colectores V12 rojo crinkle + tapicería roja

// ---- Parámetros geométricos Il Commendatore (4.70 m x 2.035 m x 1.15 m, batalla 2.65 m) ----
const X_REAR = -2.32;
const X_FRONT = 2.38;
const WHEEL_R = 0.335;
const RIDE_DROP = 0.03;
const HUBS = [
  { x: 1.38, y: WHEEL_R, z: -0.835, front: true, side: -1 },
  { x: 1.38, y: WHEEL_R, z: 0.835, front: true, side: 1 },
  { x: -1.27, y: WHEEL_R, z: -0.875, front: false, side: -1 },
  { x: -1.27, y: WHEEL_R, z: 0.875, front: false, side: 1 },
];

// Anchura media: aletas anchas estilo Enzo + morro en cuña afilado
const HW_CURVE = [
  [-2.32, 0.91],
  [-1.95, 0.995],
  [-1.27, 1.018], // Paso de rueda trasero ancho
  [-0.65, 1.005],
  [-0.05, 0.965], // Cintura esculpida
  [0.65, 0.965],
  [1.38, 1.018], // Aleta delantera ancha cubriendo el neumático en giro
];

function hwAt(x) {
  if (x <= 1.38) return evalCurve(HW_CURVE, x);
  const t = clamp((x - 1.38) / (X_FRONT - 1.38), 0, 1);
  return 1.018 - 0.32 * Math.pow(t, 2.5);
}

// Línea de cintura en cuña ascendente + arcos altos sobre ruedas delanteras (0 clipping en peralte)
function beltYAt(x) {
  if (x <= 0.7) {
    const pts = [
      [-2.32, 0.855], // Trasera alta Kamm-tail estilo Enzo
      [-1.7, 0.86],
      [-1.27, 0.845],
      [-0.55, 0.805],
      [0.2, 0.775],
      [0.7, 0.79],
    ];
    return evalCurve(pts, x);
  }
  const t = clamp((x - 0.7) / (X_FRONT - 0.7), 0, 1);
  const baseDrop = 0.79 - 0.45 * Math.pow(t, 2.45);
  const frontArchHaunch = 0.082 * Math.exp(-Math.pow((x - 1.44) / 0.36, 2));
  return baseDrop + frontArchHaunch;
}

const SIDE_TOP_Z_OFFSET = Math.sin(Math.PI * 0.85) * 0.045 - 0.088;
function topEdgeZ(x) {
  return hwAt(x) + SIDE_TOP_Z_OFFSET;
}

// Boca de extracción S-duct central hundida y suave en el capó (reemplaza la joroba F1)
function hoodVentDepth(x, z) {
  if (x < 1.06 || x > 1.64) return 0;
  const u = clamp((x - 1.06) / (1.64 - 1.06), 0, 1);
  const halfW = lerp(0.35, 0.22, u);
  const az = Math.abs(z);
  if (az > halfW + 0.03) return 0;
  const tx = smoothstep(1.06, 1.22, x) * (1 - smoothstep(1.48, 1.64, x));
  const tz = 1 - smoothstep(halfW - 0.095, halfW + 0.025, az);
  return -0.064 * tx * tz * lerp(0.55, 1.0, u);
}

// Superficie del capó lisa y moderna con canal S-duct central hundido (0.000 mm de grieta en los bordes)
function hoodSurfaceY(x, z) {
  const yE = beltYAt(x);
  const t = clamp((x - 0.7) / (X_FRONT - 0.7), 0, 1);
  const zEdge = Math.max(0.05, topEdgeZ(x));
  const zn = clamp(Math.abs(z) / zEdge, 0, 1);
  const crown = 0.018 * Math.sin(t * Math.PI) * Math.sin(zn * Math.PI) * zn;
  const baseY = yE - 0.022 * (1 - zn * zn) * Math.sin(t * Math.PI * 0.9) + crown;
  return baseY + hoodVentDepth(x, z);
}

// Cabina en lágrima adelantada (techo ultra-bajo 1.15m)
const ROOF_X0 = -0.58;
const ROOF_X1 = 0.44;
function roofYCenter(x) {
  return 1.175 - 0.145 * (x + 0.08) * (x + 0.08);
}
function roofYEdge(x) {
  return roofYCenter(x) - 0.030;
}
function roofZEdge(x) {
  return 0.555 + 0.045 * (x + 0.08) * (x + 0.08);
}

// Arco de rueda concéntrico exacto (3.5 cm de holgura radial)
function wheelArchCutY(x, zAbs) {
  let archY = 0;
  const rArch = WHEEL_R + 0.035;
  const yCenterPreDrop = WHEEL_R + RIDE_DROP;
  for (const wx of [1.38, -1.27]) {
    const dx = x - wx;
    if (Math.abs(dx) < rArch && zAbs > 0.65) {
      const h = yCenterPreDrop + Math.sqrt(Math.max(0, rArch * rArch - dx * dx));
      if (h > archY) archY = h;
    }
  }
  return archY;
}

// ---- 1. LATERALES ESCULPIDOS EN ROSSO CORSA + GRAN TOMA TRIANGULAR ENZO + FALDONES DE CARBONO ----
{
  const NV = 16;
  const xSet = new Set();
  for (let i = 0; i <= 60; i++)
    xSet.add(Number(lerp(X_REAR, X_FRONT, i / 60).toFixed(4)));
  for (const wx of [1.38, -1.27]) {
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
      const yFloor = x < -1.85 ? lerp(0.088, 0.18, (-1.85 - x) / 0.47) : 0.085;
      const yBot = Math.max(yFloor, wheelArchCutY(x, hw));
      const row = [];
      for (let j = 0; j <= NV; j++) {
        const v = j / NV;
        const y = lerp(yBot, yBelt, v);
        // Línea diagonal ascendente icónica en la puerta (sculp Enzo)
        const doorCanal =
          -0.075 *
          Math.sin(smoothstep(-0.7, 0.72, x) * Math.PI) *
          Math.sin(v * Math.PI);
        // Cavidad ORGÁNICA en cuña/lágrima esculpida suavemente en el flanco para la toma lateral (sin cajón cúbico)
        const leadX = lerp(-0.26, -0.58, v);
        const intakeX =
          smoothstep(-0.90, -0.78, x) * (1 - smoothstep(leadX - 0.24, leadX + 0.08, x));
        const intakeV =
          Math.pow(smoothstep(0.18, 0.34, v), 1.1) * (1 - smoothstep(0.76, 0.92, v));
        const intakePocket = -0.155 * intakeX * intakeV;

        const tumble =
          Math.sin(v * Math.PI * 0.85) * 0.045 - (1 - v) * (1 - v) * 0.048;
        const topRoll =
          v > 0.65 ? -0.088 * Math.pow((v - 0.65) / 0.35, 1.85) : 0;
        row.push([x, y, side * (hw + tumble + doorCanal + intakePocket + topRoll)]);
      }
      grid.push(row);
    }
    bodyRosso.addGrid(grid, side === 1);

    // Talonera lateral fina de carbono bajo la puerta
    bodyCarbon.addBox(-0.92, 0.98, 0.074, 0.114, side * 0.82, side * 0.985);

    // Fondo oscuro de carbono CONFORMAL limpio dentro del hueco de la toma lateral (0 artefactos ni tiras negras en el borde)
    const linerGrid = [];
    const NLX = 14;
    const NLV = 16;
    for (let ix = 0; ix <= NLX; ix++) {
      const tx = ix / NLX;
      const x = lerp(-0.855, -0.49, tx);
      const hw = hwAt(x);
      const yBelt = beltYAt(x);
      const yBot = Math.max(0.085, wheelArchCutY(x, hw));
      const row = [];
      for (let jv = 0; jv <= NLV; jv++) {
        const v = lerp(0.19, 0.80, jv / NLV);
        const y = lerp(yBot, yBelt, v);
        const doorCanal =
          -0.075 *
          Math.sin(smoothstep(-0.7, 0.72, x) * Math.PI) *
          Math.sin(v * Math.PI);
        const leadX = lerp(-0.26, -0.58, v);
        const intakeX =
          smoothstep(-0.90, -0.78, x) * (1 - smoothstep(leadX - 0.24, leadX + 0.08, x));
        const intakeV =
          Math.pow(smoothstep(0.18, 0.34, v), 1.1) * (1 - smoothstep(0.76, 0.92, v));
        const pocketWeight = intakeX * intakeV;
        const intakePocket = -0.155 * pocketWeight;
        const tumble =
          Math.sin(v * Math.PI * 0.85) * 0.045 - (1 - v) * (1 - v) * 0.048;
        const topRoll =
          v > 0.65 ? -0.088 * Math.pow((v - 0.65) / 0.35, 1.85) : 0;
        // Esconde profundamente los bordes (-2.2 cm bajo la chapa roja) y aflora limpio (+1.0 cm) solo en el fondo oscuro
        const edgeMask = smoothstep(0.0, 0.14, tx) * (1 - smoothstep(0.86, 1.0, tx));
        const innerMask = smoothstep(0.28, 0.56, pocketWeight) * edgeMask;
        const offsetOut = lerp(-0.022, 0.010, innerMask);
        row.push([
          x,
          y,
          side * (hw + tumble + doorCanal + intakePocket + topRoll + offsetOut),
        ]);
      }
      linerGrid.push(row);
    }
    bodyCarbon.addGrid(linerGrid, side === 1);
  }
}

// ---- 2. CAPÓ LISO CON CANAL S-DUCT + MARCO DE CARBONO + FAROS AFILADOS ----
{
  const NX = 46;
  const NZ = 40;
  const xStart = 0.7;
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
  bodyRosso.addGrid(hoodGrid, false);

  // Rejilla oscura trapezoidal de carbono + marco fino perimetral en carbono limpiando 100% el borde del S-duct
  {
    const ventFloor = [];
    for (let ix = 0; ix <= 8; ix++) {
      const u = ix / 8;
      const x = lerp(1.16, 1.54, u);
      const hw = lerp(0.295, 0.188, u);
      const row = [];
      for (let iz = 0; iz <= 8; iz++) {
        const z = lerp(-hw, hw, iz / 8);
        row.push([x, hoodSurfaceY(x, z) + 0.002, z]);
      }
      ventFloor.push(row);
    }
    bodyCarbon.addGrid(ventFloor, false);

    // Labio fino perimetral de carbono rodeando el recorte trapezoidal del S-duct (elimina bordes dentados)
    const rimPts = [
      [1.14, -0.325],
      [1.56, -0.205],
      [1.56, 0.205],
      [1.14, 0.325],
    ];
    for (let e = 0; e < 4; e++) {
      const p0 = rimPts[e];
      const p1 = rimPts[(e + 1) % 4];
      for (let s = 0; s < 6; s++) {
        const t0 = s / 6;
        const t1 = (s + 1) / 6;
        const x0 = lerp(p0[0], p1[0], t0),
          z0 = lerp(p0[1], p1[1], t0);
        const x1 = lerp(p0[0], p1[0], t1),
          z1 = lerp(p0[1], p1[1], t1);
        bodyCarbon.addTube(
          [x0, hoodSurfaceY(x0, z0) + 0.004, z0],
          [x1, hoodSurfaceY(x1, z1) + 0.004, z1],
          0.011,
          0.011,
          8,
          false,
        );
      }
    }

    // Fina aleta divisoria aerodinámica en el centro del S-duct
    bodyCarbon.addBox(
      1.17,
      1.53,
      hoodSurfaceY(1.35, 0) - 0.004,
      hoodSurfaceY(1.35, 0) + 0.032,
      -0.007,
      0.007,
    );
  }

  // Faros delanteros AFILADOS y ALARGADOS hacia el borde exterior de la aleta con cuchilla LED marcando la mirada
  for (const side of [-1, 1]) {
    const hlGrid = [];
    const lensGrid = [];
    const NX_HL = 10;
    const NZ_HL = 10;
    for (let ix = 0; ix <= NX_HL; ix++) {
      const t = ix / NX_HL; // 0 = cola afilada exterior en la aleta (x=1.74), 1 = punta interior delantera (x=2.22)
      const x = lerp(1.74, 2.22, t);
      // Se estrecha en punta hacia el borde exterior de la aleta (x=1.74, z=0.81..0.88) y se abre hacia delante (x=2.22, z=0.45..0.72)
      const zIn = side * lerp(0.81, 0.45, Math.pow(t, 0.72));
      const zOut = side * lerp(0.885, 0.72, Math.pow(t, 1.45));
      const zA = Math.min(zIn, zOut);
      const zB = Math.max(zIn, zOut);
      const rowBase = [];
      const rowLens = [];
      for (let iz = 0; iz <= NZ_HL; iz++) {
        const u = iz / NZ_HL;
        const z = lerp(zA, zB, u);
        const ySurf = hoodSurfaceY(x, z);
        const dish = Math.sin(t * Math.PI) * Math.sin(u * Math.PI) * 0.007;
        rowBase.push([x, ySurf + 0.004 - dish, z]);
        rowLens.push([x, ySurf + 0.015, z]);
      }
      hlGrid.push(rowBase);
      lensGrid.push(rowLens);
    }
    bodyCarbon.addGrid(hlGrid, false);
    glassCab.addGrid(lensGrid, false);

    // Tira LED DRL fina y afilada recorriendo desde el borde exterior de la aleta hasta la punta delantera
    const drlGrid = [];
    for (let ix = 0; ix <= 1; ix++) {
      const xOff = ix === 0 ? -0.020 : 0.0;
      const row = [];
      for (let iz = 0; iz <= 12; iz++) {
        const u = iz / 12; // 0 = punta interior delantera, 1 = extremo afilado sobre la aleta
        const z = side * lerp(0.46, 0.855, u);
        const x = lerp(2.20, 1.78, Math.pow(u, 1.15)) + xOff;
        row.push([x, hoodSurfaceY(x, z) + 0.013, z]);
      }
      drlGrid.push(side === 1 ? row : row.slice().reverse());
    }
    headlights.addGrid(drlGrid, false);

    // Módulo proyector LED compacto interior
    const modGrid = [];
    for (let ix = 0; ix <= 2; ix++) {
      const x = lerp(1.98, 2.08, ix / 2);
      const zA = Math.min(side * 0.61, side * 0.74);
      const zB = Math.max(side * 0.61, side * 0.74);
      modGrid.push([
        [x, hoodSurfaceY(x, zA) + 0.010, zA],
        [x, hoodSurfaceY(x, zB) + 0.010, zB],
      ]);
    }
    headlights.addGrid(modGrid, false);
  }
}

// ---- 3. FRONTAL GT3 LIMPIO: ÚNICA BOCA INFERIOR ANCHA Y CONTINUA EN CARBONO + SPLITTER FINO + CANARDS ----
{
  // Única boca inferior ancha y continua en carbono (z = -0.74 .. +0.74, sin joroba central dividiéndola)
  const mouthGrid = [];
  for (let iv = 0; iv <= 6; iv++) {
    const v = iv / 6;
    const halfW = lerp(0.76, 0.68, v);
    const row = [];
    for (let j = 0; j <= 18; j++) {
      const s = lerp(-1, 1, j / 18);
      const z = s * halfW;
      const x = X_FRONT - z * z * 0.25 - 0.045 - (1 - v) * 0.02;
      const y = lerp(0.102, 0.35 - Math.abs(z) * 0.02, v);
      row.push([x, y, z]);
    }
    mouthGrid.push(row);
  }
  bodyCarbon.addGrid(mouthGrid, false);

  // Dos lamas horizontales finas de carbono recorriendo toda la boca inferior continua
  for (const ly of [0.185, 0.26]) {
    bodyCarbon.addBox(2.24, 2.33, ly - 0.006, ly + 0.006, -0.68, 0.68);
  }

  // Esquinas del paragolpes en Rosso Corsa suave, soldadas al contorno de la aleta
  for (const side of [-1, 1]) {
    const cornerGrid = [];
    for (let iv = 0; iv <= 6; iv++) {
      const v = iv / 6;
      const zIn = side * lerp(0.75, 0.67, v);
      const zOut = side * lerp(0.92, 0.84, v);
      const zA = Math.min(zIn, zOut);
      const zB = Math.max(zIn, zOut);
      const row = [];
      for (let j = 0; j <= 6; j++) {
        const z = lerp(zA, zB, j / 6);
        const x = X_FRONT - z * z * 0.27 - (1 - v) * 0.015;
        const y = lerp(0.098, 0.365 - Math.abs(z) * 0.03, v);
        row.push([x, y, z]);
      }
      cornerGrid.push(row);
    }
    bodyRosso.addGrid(cornerGrid, false);
  }

  // Splitter delantero fino y continuo de carbono (1.6 cm) siguiendo la curvatura del morro
  const splitRings = [];
  for (let j = 0; j <= 28; j++) {
    const s = lerp(-1, 1, j / 28);
    const a = Math.abs(s);
    const z = s * 0.945;
    const xFront = X_FRONT + 0.075 - a * a * 0.30;
    const xBack = xFront - 0.25;
    splitRings.push([
      [xBack, 0.094, z],
      [xFront - 0.01, 0.092, z],
      [xFront, 0.084, z],
      [xFront - 0.008, 0.076, z],
      [xBack, 0.076, z],
    ]);
  }
  bodyCarbon.addLoft(splitRings, true, true);

  // Canards finos de carbono en las esquinas del paragolpes delantero
  for (const side of [-1, 1]) {
    const zIn = side * 0.86;
    const zOut = side * 0.965;
    const cLow = [
      [
        [2.23, 0.19, zIn],
        [1.94, 0.255, zIn],
        [1.94, 0.268, zIn],
        [2.23, 0.20, zIn],
      ],
      [
        [2.19, 0.20, zOut],
        [1.96, 0.275, zOut],
        [1.96, 0.286, zOut],
        [2.19, 0.21, zOut],
      ],
    ];
    bodyCarbon.addLoft(side === 1 ? cLow : cLow.slice().reverse(), true, true);
  }
}

// ---- 4. CABINA EN LÁGRIMA + PARABRISAS VISERA + LUNETA TRASERA V12 CON COLECTORES ROJOS ----
{
  const NX = 18;
  function roofFrontX(zn) {
    return ROOF_X1 + (1 - zn * zn) * 0.075;
  }

  // Techo continuo en Rosso Corsa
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
    bodyRosso.addGrid(grid, false);
  }

  // Largueros laterales del techo embutidos al ras sin sobresalir en las esquinas
  for (const side of [-1, 1]) {
    const railRings = [];
    for (let i = 0; i <= NX; i++) {
      const t = i / NX;
      const x = lerp(ROOF_X0 + 0.01, ROOF_X1 - 0.01, t);
      const taper = 0.65 + 0.35 * Math.sin(t * Math.PI);
      const yMid = roofYEdge(x) - 0.012;
      const zMid = side * (roofZEdge(x) - 0.018);
      const ring = [];
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2;
        ring.push([x, yMid + Math.sin(a) * 0.013 * taper, zMid + Math.cos(a) * 0.013 * taper]);
      }
      railRings.push(ring);
    }
    bodyRosso.addLoft(railRings, true, false);
  }

  // Pilares A y B cerrando sólidamente el techo con el parabrisas y ventanillas + contrafuertes traseros
  for (const side of [-1, 1]) {
    // Pilar A en carbono oscuro fundiéndose en la esquina delantera del techo
    const pA = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      const x = lerp(0.84, ROOF_X1 + 0.005, t);
      const y =
        lerp(0.765, roofYEdge(ROOF_X1) - 0.008, t) +
        Math.sin(t * Math.PI) * 0.022;
      const z = side * lerp(0.77, roofZEdge(ROOF_X1) - 0.010, t);
      const ring = [];
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2;
        ring.push([x + Math.cos(a) * 0.024, y, z + Math.sin(a) * 0.015]);
      }
      pA.push(ring);
    }
    bodyCarbon.addLoft(pA, true, true);

    // Pilar B en carbono adelantado ligeramente delante del contrafuerte rojo (0 clipping/mordida)
    const pB = [];
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      const x = lerp(ROOF_X0 + 0.024, ROOF_X0 + 0.012, t);
      const y = lerp(beltYAt(ROOF_X0) - 0.004, roofYEdge(ROOF_X0) - 0.008, t);
      const z = side * lerp(hwAt(ROOF_X0) - 0.135, roofZEdge(ROOF_X0) - 0.015, t);
      const ring = [];
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2;
        ring.push([x + Math.cos(a) * 0.017, y, z + Math.sin(a) * 0.012]);
      }
      pB.push(ring);
    }
    bodyCarbon.addLoft(pB, true, true);

    // Contrafuerte trasero Rosso Corsa envolviendo la luneta del motor V12
    const cGrid = [];
    for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      const x = lerp(ROOF_X0, X_REAR + 0.02, t);
      const yIn = lerp(roofYEdge(ROOF_X0), 0.87, Math.pow(t, 0.85));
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
    bodyRosso.addGrid(cGrid, false);

    // 4 branquias oscuras de refrigeración sobre los hombros traseros (rasgo clásico Enzo)
    for (let k = 0; k < 4; k++) {
      const lx = lerp(-1.12, -1.68, k / 3);
      const zA = side * 0.62;
      const zB = side * 0.82;
      bodyCarbon.addBox(lx - 0.022, lx + 0.022, 0.858, 0.872, zA, zB);
    }
  }

  // Parabrisas curvo envolvente (efecto visera) + limpiaparabrisas central único
  {
    const grid = [];
    for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      const hw = lerp(roofZEdge(ROOF_X1) - 0.006, 0.785, t);
      const row = [];
      for (let j = 0; j <= 18; j++) {
        const s = lerp(-1, 1, j / 18);
        const s2 = s * s;
        const xTop = ROOF_X1 + (1 - s2) * 0.075;
        const xBot = 0.84 + (1 - s2) * 0.19;
        const x = lerp(xTop, xBot, t);
        const yTopC = roofYCenter(xTop) - 0.006;
        const yBotC = 0.782;
        const yC = lerp(yTopC, yBotC, t) + Math.sin(t * Math.PI) * 0.028;
        const yDrop = s2 * lerp(0.028, 0.044, t);
        row.push([x, yC - yDrop, s * hw]);
      }
      grid.push(row);
    }
    glassCab.addGrid(grid, false);
    bodyCarbon.addTube([1.01, 0.792, 0.0], [0.56, 1.095, -0.02], 0.008, 0.007, 6);
  }

  // Ventanillas laterales de puertas mariposa
  for (const side of [-1, 1]) {
    const grid = [];
    for (const x of [-0.56, -0.18, 0.22, 0.56, 0.83]) {
      const yBot = beltYAt(x) + 0.008;
      const yTop =
        x <= ROOF_X1
          ? roofYEdge(x) - 0.012
          : lerp(
              roofYEdge(ROOF_X1) - 0.012,
              0.775,
              (x - ROOF_X1) / (0.84 - ROOF_X1),
            );
      const zBot = side * (hwAt(x) - 0.135);
      const zTop =
        side *
        (x <= ROOF_X1
          ? roofZEdge(x) - 0.012
          : lerp(
              roofZEdge(ROOF_X1) - 0.012,
              0.778,
              (x - ROOF_X1) / (0.84 - ROOF_X1),
            ));
      grid.push([
        [x, yBot, zBot],
        [x, yTop, zTop],
      ]);
    }
    glassCab.addGrid(grid, side === 1);
  }

  // Luneta trasera transparente mostrando el MOTOR V12 6.0L ATMOSFÉRICO con colectores ROJO CRINKLE
  {
    const glassGrid = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      const x = lerp(-1.76, ROOF_X0, t);
      const yC = lerp(0.875, roofYCenter(ROOF_X0) - 0.008, t);
      const hw = lerp(0.48, roofZEdge(ROOF_X0) - 0.04, t);
      const row = [];
      for (let j = 0; j <= 8; j++) {
        const s = lerp(-1, 1, j / 8);
        row.push([x, yC - s * s * 0.018, s * hw]);
      }
      glassGrid.push(row);
    }
    glassCab.addGrid(glassGrid, false);

    // Bloque motor V12 central + caja de aire de carbono
    bodyCarbon.addBox(-1.68, -0.78, 0.34, 0.64, -0.34, 0.34);
    for (const side of [-1, 1]) {
      // Dos enormes plenums de admisión en ROJO CRINKLE icónico V12 italiano
      bodyRedAccent.addTube(
        [-1.62, 0.71, side * 0.175],
        [-0.84, 0.77, side * 0.175],
        0.072,
        0.066,
        14,
      );
      // 6 trompetas/conductos metálicos por bancada (12 cilindros visibles)
      for (let cyl = 0; cyl < 6; cyl++) {
        const cx = lerp(-1.56, -0.90, cyl / 5);
        bodyMetal.addTube(
          [cx, 0.66, side * 0.17],
          [cx, 0.62, side * 0.04],
          0.022,
          0.020,
          8,
        );
      }
      // Barras de refuerzo de titanio en X sobre el vano motor V12
      bodyMetal.addTube(
        [-0.64, 1.06, side * 0.42],
        [-1.66, 0.79, -side * 0.42],
        0.015,
        0.015,
        8,
      );
    }

    // Cubierta trasera plana entre la luna V12 y el borde posterior (x = -2.32 .. -1.76)
    const tailGrid = [];
    for (let i = 0; i <= 6; i++) {
      const x = lerp(X_REAR, -1.76, i / 6);
      const row = [];
      for (let j = 0; j <= 6; j++) {
        const z = lerp(-0.56, 0.56, j / 6);
        row.push([x, 0.865 - z * z * 0.018, z]);
      }
      tailGrid.push(row);
    }
    bodyRosso.addGrid(tailGrid, false);
  }
}

// ---- 5. ZAGA GT3/FXX SOLDADA: 4 PILOTOS REDONDOS, REJILLA ABIERTA, 4 ESCAPES, DIFUSOR INTEGRADO Y ALERÓN SWAN-NECK ----
{
  // Banda superior trasera continua en Rosso Corsa soldada EXACTAMENTE a topEdgeZ(X_REAR) (0 rendijas)
  const zRearTop = topEdgeZ(X_REAR);
  const rearTopGrid = [];
  for (let iv = 0; iv <= 4; iv++) {
    const v = iv / 4;
    const row = [];
    for (let j = 0; j <= 16; j++) {
      const s = lerp(-1, 1, j / 16);
      const z = s * zRearTop;
      const y = lerp(0.775, 0.856 - s * s * 0.012, v);
      const x = X_REAR;
      row.push([x, y, z]);
    }
    rearTopGrid.push(row);
  }
  bodyRosso.addGrid(rearTopGrid, true);

  // Mejillas laterales traseras siguiendo EXACTAMENTE la curva lateral de las aletas en X_REAR (0 ranuras verticales)
  const hwRear = hwAt(X_REAR);
  for (const side of [-1, 1]) {
    const cheekGrid = [];
    for (let iv = 0; iv <= 12; iv++) {
      const v = iv / 12;
      const y = lerp(0.18, 0.855, v);
      const tumbleR = Math.sin(v * Math.PI * 0.85) * 0.045 - (1 - v) * (1 - v) * 0.048;
      const topRollR = v > 0.65 ? -0.088 * Math.pow((v - 0.65) / 0.35, 1.85) : 0;
      const zFlankExact = hwRear + tumbleR + topRollR;
      const zIn = side * Math.min(0.835, zFlankExact - 0.015);
      const zOut = side * zFlankExact;
      const zA = Math.min(zIn, zOut);
      const zB = Math.max(zIn, zOut);
      const row = [];
      for (let j = 0; j <= 4; j++) {
        const z = lerp(zA, zB, j / 4);
        row.push([X_REAR, y, z]);
      }
      cheekGrid.push(row);
    }
    bodyRosso.addGrid(cheekGrid, true);
  }

  // Rejilla oscura de lado a lado en la zaga (y = 0.37 .. 0.78)
  bodyCarbon.addBox(X_REAR + 0.022, X_REAR + 0.072, 0.37, 0.78, -0.845, 0.845);
  for (const gy of [0.44, 0.51, 0.58, 0.65, 0.72]) {
    bodyCarbon.addBox(X_REAR - 0.006, X_REAR + 0.030, gy - 0.005, gy + 0.005, -0.835, 0.835);
  }

  // FIRMA LED TRASERA FINA EN FORMA DE DOBLE CORCHETE / C INVERTIDA ([  ]) integrada en la rejilla oscura
  for (const side of [-1, 1]) {
    const zIn = side * 0.42;
    const zOut = side * 0.815;
    const zOuterVert = side * 0.795;
    // Trazo horizontal superior ultrafino
    taillights.addBox(X_REAR - 0.026, X_REAR + 0.010, 0.742, 0.762, zIn, zOut);
    // Trazo horizontal inferior ultrafino
    taillights.addBox(X_REAR - 0.026, X_REAR + 0.010, 0.648, 0.668, side * 0.48, zOut);
    // Brazo vertical exterior cerrando el corchete / C invertida
    taillights.addBox(X_REAR - 0.026, X_REAR + 0.010, 0.648, 0.762, zOuterVert, zOut);
    // Fina luz blanca de marcha atrás en el interior del corchete
    headlights.addBox(X_REAR - 0.018, X_REAR + 0.010, 0.695, 0.712, side * 0.50, side * 0.64);
  }
  // Luz de lluvia FIA vertical central
  taillights.addBox(X_REAR - 0.022, X_REAR + 0.010, 0.48, 0.58, -0.020, 0.020);

  // DOS GRANDES SALIDAS DE ESCAPE DE TITANIO integradas MÁS ARRIBA dentro de la rejilla (una a cada lado)
  for (const side of [-1, 1]) {
    const ez = side * 0.30;
    const ey = 0.535;
    bodyCarbon.addTube([X_REAR + 0.04, ey, ez], [X_REAR - 0.022, ey, ez], 0.072, 0.070, 20, false);
    bodyMetal.addTube([X_REAR + 0.08, ey, ez], [X_REAR - 0.062, ey, ez], 0.056, 0.054, 20, false);
  }

  // Difusor trasero GT3/FXX INTEGRADO con el suelo plano y 5 túneles Venturi (sin caja gris desconectada)
  {
    // Rampa continua ascendente soldada desde el suelo plano (x=-1.68, y=0.078) hasta la zaga (x=X_REAR, y=0.375)
    const diffFloor = [];
    for (let ix = 0; ix <= 10; ix++) {
      const t = ix / 10;
      const x = lerp(-1.68, X_REAR - 0.018, t);
      const y = lerp(0.078, 0.375, t * t * 0.62 + t * 0.38);
      diffFloor.push([
        [x, y, -0.845],
        [x, y, 0.845],
      ]);
    }
    bodyCarbon.addGrid(diffFloor, true);
    // Labio superior fino del arco del difusor en carbono
    bodyCarbon.addBox(X_REAR - 0.025, X_REAR + 0.045, 0.362, 0.388, -0.855, 0.855);

    // Paredes exteriores cerrando los túneles del difusor contra las mejillas traseras (sin huecos colgando)
    for (const side of [-1, 1]) {
      const wall = [
        [
          [-1.68, 0.078, side * 0.845],
          [-1.68, 0.18, side * 0.845],
        ],
        [
          [X_REAR - 0.018, 0.16, side * 0.845],
          [X_REAR - 0.018, 0.385, side * 0.845],
        ],
      ];
      bodyCarbon.addGrid(wall, side === -1);
    }

    // 6 aletas verticales afiladas (1.2 cm) integradas exactamente bajo la rampa Venturi hasta el plano del suelo
    for (const fz of [-0.66, -0.40, -0.14, 0.14, 0.40, 0.66]) {
      const finRings = [];
      for (let ix = 0; ix <= 6; ix++) {
        const t = ix / 6;
        const x = lerp(-1.66, X_REAR - 0.032, t);
        const yTop = lerp(0.088, 0.372, t * t * 0.62 + t * 0.38);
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

  // ALERÓN TRASERO GT3 ESTILIZADO: MÁS BAJO (1.025 m) Y MÁS ANCHO (2.02 m) con endplates afilados en flecha
  {
    const wingY = 1.025;
    const wingHalfZ = 1.01;
    const chord = 0.28;
    const wingRings = [];
    const N_SPAN = 26;
    const N_AIRFOIL = 12;
    for (let j = 0; j <= N_SPAN; j++) {
      const s = lerp(-1, 1, j / N_SPAN);
      const z = s * wingHalfZ;
      const camber = (1 - s * s) * 0.014;
      const sweep = s * s * 0.042; // Flecha elegante más marcada diferenciándolo del Sovereign
      const ring = [];
      for (let k = 0; k < N_AIRFOIL; k++) {
        const a = (k / N_AIRFOIL) * Math.PI * 2;
        const u = 0.5 * (1 - Math.cos(a));
        const thick = 0.015 * Math.sin(u * Math.PI) * (1 - 0.35 * u);
        const yOff = (a <= Math.PI ? thick : -thick * 0.65) + u * 0.026;
        const x = -2.06 - u * chord - sweep;
        const y = wingY + yOff + camber;
        ring.push([x, y, z]);
      }
      wingRings.push(ring);
    }
    bodyCarbon.addLoft(wingRings, true, true);

    for (const side of [-1, 1]) {
      const sz = side * 0.42;
      // Soportes swan-neck más bajos y tendidos sujetando el ala por encima
      const swanPts = [
        [-1.96, 0.855, sz],
        [-2.00, 0.96, sz],
        [-2.06, 1.075, sz],
        [-2.16, 1.092, sz],
        [-2.22, 1.045, sz],
      ];
      for (let k = 0; k < swanPts.length - 1; k++) {
        const pA = swanPts[k];
        const pB = swanPts[k + 1];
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
      bodyMetal.addBox(-2.25, -2.16, 1.036, 1.062, sz - 0.013, sz + 0.013);

      // Endplates afilados en flecha/cuchilla (perfil más bajo y estilizado que el Sovereign)
      const ez = side * wingHalfZ;
      const poly2D = [
        [-1.98, 0.97], // Punta delantera afilada
        [-2.08, 1.105], // Borde superior inclinado
        [-2.46, 1.135], // Punta trasera alta y alargada
        [-2.49, 1.015], // Filo trasero
        [-2.30, 0.995], // Recorte inferior afilado
        [-2.24, 0.935], // Base inferior
        [-2.04, 0.935],
      ];
      const epIn = poly2D.map(([x, y]) => [x, y, ez - 0.007]);
      const epOut = poly2D.map(([x, y]) => [x, y, ez + 0.007]);
      bodyCarbon.addLoft([epIn, epOut], true, true);
    }
  }
}

// ---- 6. RETROVISORES AERODINÁMICOS ROSSO CORSA SOBRE BRAZOS EN LA PUERTA ----
for (const side of [-1, 1]) {
  const sx = 0.56;
  const sy = 0.78;
  const sz = side * 0.86;
  const mx = 0.48;
  const my = 0.86;
  const mz = side * 1.045;
  // Brazo fino estilizado
  bodyRosso.addTube([sx, sy, sz], [mx + 0.02, my - 0.01, mz - side * 0.04], 0.016, 0.012, 10);
  // Carcasa lágrima en Rosso Corsa
  const pod = [];
  for (let i = 0; i <= 6; i++) {
    const t = i / 6;
    const x = lerp(mx + 0.08, mx - 0.07, t);
    const rY = 0.040 * Math.sin(clamp(t * 0.88 + 0.12, 0.05, 0.98) * Math.PI);
    const rZ = 0.075 * Math.sin(clamp(t * 0.88 + 0.12, 0.05, 0.98) * Math.PI);
    const ring = [];
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      ring.push([x, my + Math.sin(a) * rY, mz + Math.cos(a) * rZ]);
    }
    pod.push(ring);
  }
  bodyRosso.addLoft(pod, true, true);
  bodyMirrorGlass.addBox(mx - 0.072, mx - 0.064, my - 0.024, my + 0.024, mz - 0.055, mz + 0.055);
}

// ---- 7. INTERIOR HIPERDEPORTIVO ITALIANO: CARBONO, CUERO CON COSTURAS ROJAS, DOBLE AIREADOR CROMADO Y PUENTE CENTRAL ----
{
  // Suelo plano de carbono
  bodyCarbon.addBox(X_REAR + 0.08, X_FRONT - 0.1, 0.072, 0.095, -0.84, 0.84);
  // Pasos de rueda interiores sellados + paredes laterales de fibra de carbono del vano motor V12 (tapan 100% las ruedas traseras)
  for (const side of [-1, 1]) {
    // Paso de rueda delantero sellado
    bodyInterior.addBox(0.92, 1.48, 0.14, 0.64, side * 0.56, side * 0.82);
    // Paso de rueda trasero sellado en carbono por encima del neumático (y = 0.79 m > 0.70 m del neumático)
    bodyCarbon.addBox(-1.70, -0.84, 0.14, 0.79, side * 0.52, side * 0.88);
    // Pared longitudinal de carbono cerrando el vano motor V12 de lado a lado hasta los contrafuertes (0 vista de ruedas)
    bodyCarbon.addBox(-1.82, -0.66, 0.14, 0.845, side * 0.47, side * 0.53);
  }
  // Mamparo trasero de carbono + suelo interior acanalado
  bodyCarbon.addBox(-0.76, -0.62, 0.12, 0.98, -0.66, 0.66);

  // Paneles interiores de puerta en fibra de carbono con tirador vertical ergonómico y altavoz circular
  for (const side of [-1, 1]) {
    const zDoor = side * 0.69;
    bodyCarbon.addBox(-0.52, 0.68, 0.14, 0.66, zDoor - side * 0.02, zDoor + side * 0.02);
    // Tirador vertical de puerta en cuero oscuro
    bodyInterior.addTube([0.36, 0.44, zDoor - side * 0.04], [0.32, 0.58, zDoor - side * 0.04], 0.016, 0.016, 8);
    // Altavoz circular delantero en la puerta con aro metálico
    bodyMetal.addTube([0.46, 0.36, zDoor - side * 0.012], [0.46, 0.36, zDoor - side * 0.032], 0.068, 0.066, 18);
    bodyInterior.addTube([0.46, 0.36, zDoor - side * 0.026], [0.46, 0.36, zDoor - side * 0.035], 0.056, 0.054, 18);
  }

  // Salpicadero superior continuo en fibra de carbono vista (bajo y limpio)
  bodyCarbon.addBox(0.42, 0.84, 0.58, 0.655, -0.68, 0.68);
  // Almohadilla lateral del copiloto en cuero negro rebajada + línea fina de costura roja
  bodyInterior.addBox(0.35, 0.78, 0.49, 0.605, 0.14, 0.66);
  bodyRedAccent.addBox(0.342, 0.358, 0.542, 0.548, 0.15, 0.65); // Costura roja horizontal en salpicadero copiloto
  // Reposapiés inclinado de aluminio metálico en la zona baja del copiloto
  const footRest = [
    [
      [0.62, 0.15, 0.16],
      [0.62, 0.15, 0.58],
    ],
    [
      [0.78, 0.36, 0.16],
      [0.78, 0.36, 0.58],
    ],
  ];
  bodyMetal.addGrid(footRest, true);

  // CÚPULA OVALADA REDONDEADA DEL CUADRO DE INSTRUMENTOS (piloto, z = -0.37)
  {
    const cz = -0.37;
    const cy = 0.695;
    const hoodRings = [];
    for (const [hx, rZ, rY] of [
      [0.34, 0.165, 0.095],
      [0.44, 0.172, 0.102],
      [0.58, 0.155, 0.085],
    ]) {
      const ring = [];
      for (let k = 0; k <= 12; k++) {
        const a = (k / 12) * Math.PI; // Arco superior ovalado de 0 a PI
        ring.push([hx, cy - 0.025 + Math.sin(a) * rY, cz + Math.cos(a) * rZ]);
      }
      hoodRings.push(ring);
    }
    bodyInterior.addLoft(hoodRings, false, false);
    // Panel interior oscuro del cuadro
    bodyCarbon.addBox(0.42, 0.46, 0.63, 0.76, cz - 0.15, cz + 0.15);
    // Gran tacómetro central ROJO con aro metálico cromado + dos relojes laterales con aros cromados
    bodyMetal.addTube([0.425, 0.70, cz], [0.405, 0.70, cz], 0.056, 0.054, 20);
    bodyRedAccent.addTube([0.415, 0.70, cz], [0.400, 0.70, cz], 0.048, 0.048, 20);
    bodyYellow.addBox(0.396, 0.402, 0.696, 0.735, cz - 0.004, cz + 0.004); // Aguja amarilla del tacómetro
    for (const dz of [-0.095, 0.095]) {
      bodyMetal.addTube([0.425, 0.69, cz + dz], [0.408, 0.69, cz + dz], 0.038, 0.036, 16);
      bodyInterior.addTube([0.415, 0.69, cz + dz], [0.404, 0.69, cz + dz], 0.032, 0.032, 16);
    }
  }

  // TORRETA CENTRAL DE FIBRA DE CARBONO CON DOS GRANDES AIREADORES CIRCULARES CROMADOS + 3 DIALES CLIMA
  {
    // Carenado central de carbono envolviendo los dos aireadores
    bodyCarbon.addBox(0.37, 0.56, 0.49, 0.68, -0.145, 0.145);
    // Dos grandes toberas circulares de ventilación con aro cromado y cruceta interior metálica
    for (const vz of [-0.068, 0.068]) {
      const vy = 0.612;
      // Aro exterior cromado grueso sobresaliendo hacia cabina
      bodyMetal.addTube([0.41, vy, vz], [0.345, vy, vz], 0.050, 0.046, 20);
      // Interior oscuro hundido de la tobera
      bodyInterior.addTube([0.40, vy, vz], [0.342, vy, vz], 0.039, 0.039, 18);
      // Cruceta interna metálica + pomo central
      bodyMetal.addBox(0.340, 0.360, vy - 0.004, vy + 0.004, vz - 0.038, vz + 0.038);
      bodyMetal.addBox(0.340, 0.360, vy - 0.038, vy + 0.038, vz - 0.004, vz + 0.004);
      bodyMetal.addTube([0.355, vy, vz], [0.335, vy, vz], 0.011, 0.010, 10);
    }
    // 3 diales circulares de climatización debajo de los aireadores
    for (const kz of [-0.078, 0.0, 0.078]) {
      const ky = 0.522;
      bodyMetal.addTube([0.38, ky, kz], [0.348, ky, kz], 0.022, 0.020, 14);
      bodyInterior.addTube([0.36, ky, kz], [0.342, ky, kz], 0.017, 0.016, 14);
    }
  }

  // CONSOLA CENTRAL TIPO PUENTE FLOTANTE EN FIBRA DE CARBONO + BOTONERA VERTICAL CON BOTÓN START ROJO
  {
    // Puente inclinado en carbono desde debajo de los diales hasta el túnel central
    const bridgeRings = [
      [
        [0.36, 0.48, -0.062],
        [0.36, 0.48, 0.062],
        [0.44, 0.43, 0.088],
        [0.44, 0.43, -0.088],
      ],
      [
        [0.08, 0.25, -0.058],
        [0.08, 0.25, 0.058],
        [0.18, 0.20, 0.092],
        [0.18, 0.20, -0.092],
      ],
    ];
    bodyCarbon.addLoft(bridgeRings, true, true);

    // Botón rojo grande START arriba de la columna central (rasgo inconfundible)
    bodyMetal.addTube([0.325, 0.445, 0.0], [0.300, 0.460, 0.0], 0.024, 0.022, 16);
    bodyRedAccent.addTube([0.312, 0.452, 0.0], [0.294, 0.464, 0.0], 0.019, 0.018, 16);
    // 3 botones circulares verticales debajo del START (warning, R/launch, selector metálico)
    for (const [bx, by, mat] of [
      [0.265, 0.402, bodyInterior],
      [0.215, 0.360, bodyInterior],
      [0.145, 0.302, bodyMetal],
    ]) {
      bodyMetal.addTube([bx + 0.015, by - 0.010, 0.0], [bx - 0.006, by + 0.004, 0.0], 0.016, 0.015, 14);
      mat.addTube([bx + 0.005, by - 0.003, 0.0], [bx - 0.010, by + 0.007, 0.0], 0.012, 0.011, 14);
    }

    // Túnel central horizontal en carbono + placa metálica identificativa
    bodyCarbon.addBox(-0.56, 0.14, 0.12, 0.255, -0.095, 0.095);
    bodyMetal.addBox(-0.04, 0.04, 0.254, 0.262, -0.045, 0.045);
  }

  // DOS BAQUETS ESCULPIDOS EN CUERO ROJO INTEGRAL CON CARCASA DE CARBONO, HOMBROS ENVOLVENTES Y DOBLE OJAL DE ARNÉS
  for (const sz of [-0.36, 0.36]) {
    // 1) Banqueta anatómica roja curvada hacia arriba en la parte delantera + carcasa de carbono debajo
    const baseSlices = [
      // [x, yBot, yTop, halfW, bolsterH]
      [-0.45, 0.14, 0.215, 0.21, 0.085],
      [-0.30, 0.145, 0.220, 0.22, 0.095],
      [-0.14, 0.155, 0.232, 0.22, 0.090],
      [0.02, 0.175, 0.248, 0.205, 0.068],
      [0.10, 0.190, 0.235, 0.185, 0.035],
    ];
    const cushionRings = [];
    const shellBaseRings = [];
    for (const [bx, by0, by1, bhw, bh] of baseSlices) {
      // Perfil cóncavo en U del cojín rojo (centro hundido, orejeras laterales altas)
      cushionRings.push([
        [bx, by1 + bh, sz - bhw],
        [bx, by1 + bh * 0.92, sz - bhw * 0.80],
        [bx, by1 + 0.008, sz - bhw * 0.52],
        [bx, by1, sz],
        [bx, by1 + 0.008, sz + bhw * 0.52],
        [bx, by1 + bh * 0.92, sz + bhw * 0.80],
        [bx, by1 + bh, sz + bhw],
        [bx, by0 + 0.02, sz + bhw * 0.94],
        [bx, by0 + 0.02, sz - bhw * 0.94],
      ]);
      shellBaseRings.push([
        [bx, by0 + 0.015, sz - bhw * 0.96],
        [bx, by0 + 0.015, sz + bhw * 0.96],
        [bx, by0 - 0.012, sz + bhw * 0.88],
        [bx, by0 - 0.012, sz - bhw * 0.88],
      ]);
    }
    bodyRedAccent.addLoft(cushionRings, true, true);
    bodyCarbon.addLoft(shellBaseRings, true, true);
    // Remates oscuros de carbono en la punta delantera de las orejeras de los muslos (como en la foto)
    for (const sSide of [-1, 1]) {
      bodyCarbon.addTube(
        [-0.02, 0.295, sz + sSide * 0.195],
        [0.08, 0.268, sz + sSide * 0.182],
        0.022,
        0.018,
        8,
      );
    }

    // 2) Respaldo anatómico esculpido en cuero rojo: cintura estrecha -> hombros anchos -> reposacabezas en lágrima redondeada
    const backSlices = [
      // [y, xBack, halfW, bolsterForward]
      [0.22, -0.44, 0.210, 0.115], // Base lumbar
      [0.34, -0.47, 0.218, 0.125], // Orejeras lumbares anchas
      [0.48, -0.50, 0.192, 0.095], // Cintura estilizada
      [0.62, -0.53, 0.232, 0.110], // Hombros anchos envolventes
      [0.72, -0.55, 0.215, 0.075], // Zona de ojales de arnés
      [0.80, -0.565, 0.145, 0.032], // Estrechamiento hacia el reposacabezas
      [0.87, -0.575, 0.105, 0.014], // Corona redondeada del reposacabezas
      [0.91, -0.580, 0.055, 0.004], // Remate superior en lágrima suave
    ];
    const backRedRings = [];
    const backCarbonRings = [];
    for (const [by, bx, bhw, bFwd] of backSlices) {
      backRedRings.push([
        [bx + bFwd, by, sz - bhw],
        [bx + bFwd * 0.88, by, sz - bhw * 0.78],
        [bx + 0.042, by, sz - bhw * 0.45],
        [bx + 0.036, by, sz],
        [bx + 0.042, by, sz + bhw * 0.45],
        [bx + bFwd * 0.88, by, sz + bhw * 0.78],
        [bx + bFwd, by, sz + bhw],
        [bx, by, sz + bhw * 0.92],
        [bx - 0.012, by, sz],
        [bx, by, sz - bhw * 0.92],
      ]);
      // Carcasa trasera monocoque en fibra de carbono vista detrás del cuero rojo
      backCarbonRings.push([
        [bx - 0.002, by, sz - bhw * 0.90],
        [bx - 0.002, by, sz + bhw * 0.90],
        [bx - 0.024, by, sz + bhw * 0.78],
        [bx - 0.028, by, sz],
        [bx - 0.024, by, sz - bhw * 0.78],
      ]);
    }
    bodyRedAccent.addLoft(backRedRings, true, true);
    bodyCarbon.addLoft(backCarbonRings, true, true);

    // 3) Doble ojal de paso de arnés bajo el reposacabezas (hueco oscuro en carbono + bisel fino metálico)
    for (const hSide of [-1, 1]) {
      const hz = sz + hSide * 0.068;
      const hy = 0.742;
      const hx = -0.522;
      // Bisel metálico/oscuro ovalado-trapezoidal inclinado siguiendo el respaldo
      bodyMetal.addBox(hx - 0.012, hx + 0.028, hy - 0.032, hy + 0.032, hz - 0.038, hz + 0.038);
      bodyCarbon.addBox(hx - 0.018, hx + 0.032, hy - 0.024, hy + 0.024, hz - 0.030, hz + 0.030);
    }
  }

  // VOLANTE DEPORTIVO CARBONO + CUERO DE BASE PLANA, LEDS SUPERIORES, BOTÓN AMARILLO Y GRANDES LEVAS F1
  {
    const wx = 0.21,
      wy = 0.625,
      wz = -0.37;
    // Columna de dirección de carbono
    bodyCarbon.addTube([wx + 0.19, wy + 0.025, wz], [wx + 0.01, wy, wz], 0.026, 0.024, 12);
    // Centro del volante (airbag/núcleo en cuero oscuro + emblema amarillo central)
    bodyInterior.addBox(wx - 0.018, wx + 0.018, wy - 0.058, wy + 0.058, wz - 0.068, wz + 0.068);
    bodyCarbon.addBox(wx - 0.012, wx + 0.016, wy - 0.022, wy + 0.022, wz - 0.132, wz + 0.132);
    bodyYellow.addBox(wx - 0.022, wx - 0.014, wy - 0.022, wy + 0.022, wz - 0.017, wz + 0.017);

    // Aro ergonómico de base plana: parte superior en carbono visto + agarres laterales en cuero negro
    const N_RIM = 24;
    const rimPts = [];
    for (let i = 0; i < N_RIM; i++) {
      const a = (i / N_RIM) * Math.PI * 2;
      const py = wy + Math.sin(a) * 0.138;
      const pz = wz + Math.cos(a) * 0.146;
      const clampedY = Math.max(wy - 0.118, py);
      rimPts.push([wx, clampedY, pz, Math.sin(a)]);
    }
    for (let i = 0; i < N_RIM; i++) {
      const p0 = rimPts[i];
      const p1 = rimPts[(i + 1) % N_RIM];
      const isTopCarbon = p0[3] > 0.65 && p1[3] > 0.65;
      (isTopCarbon ? bodyCarbon : bodyInterior).addTube(
        [p0[0], p0[1], p0[2]],
        [p1[0], p1[1], p1[2]],
        0.016,
        0.016,
        8,
        false,
      );
    }
    // 5 LEDs de cambio en la corona superior de carbono
    for (let k = -2; k <= 2; k++) {
      const lz = wz + k * 0.016;
      taillights.addBox(wx - 0.018, wx - 0.008, wy + 0.130, wy + 0.142, lz - 0.004, lz + 0.004);
    }
    // Grandes levas de cambio F1 en carbono/titanio detrás del volante
    for (const pSide of [-1, 1]) {
      bodyCarbon.addBox(wx + 0.036, wx + 0.048, wy - 0.055, wy + 0.088, wz + pSide * 0.095, wz + pSide * 0.145);
      bodyMetal.addBox(wx + 0.034, wx + 0.038, wy + 0.045, wy + 0.082, wz + pSide * 0.105, wz + pSide * 0.135);
    }
  }

  // JAULA ANTIVUELCO FIA GT3 COMPLETA EN TITANIO CEPILLADO (arco principal + X trasera + pilares A + barras de puerta + tirantes V12)
  {
    const rMain = 0.020;
    const rSub = 0.016;
    const xHoop = -0.58;
    const yTopRear = roofYEdge(xHoop) - 0.045;
    const zTopRear = roofZEdge(xHoop) - 0.055;
    const xFrontTop = ROOF_X1 - 0.03;
    const yTopFront = roofYEdge(xFrontTop) - 0.042;
    const zTopFront = roofZEdge(xFrontTop) - 0.055;

    // Travesaño superior del arco principal + travesaño superior del parabrisas + barra horizontal de arneses
    bodyMetal.addTube([xHoop, yTopRear + 0.015, -zTopRear], [xHoop, yTopRear + 0.015, zTopRear], rMain, rMain, 10);
    bodyMetal.addTube([xFrontTop, yTopFront + 0.012, -zTopFront], [xFrontTop, yTopFront + 0.012, zTopFront], rSub, rSub, 10);
    bodyMetal.addTube([xHoop + 0.01, 0.72, -0.55], [xHoop + 0.01, 0.72, 0.55], rSub, rSub, 10);

    // Cruceta diagonal en X dentro del arco principal trasero
    bodyMetal.addTube([xHoop, 0.22, -0.55], [xHoop, yTopRear, zTopRear - 0.02], rSub, rSub, 10);
    bodyMetal.addTube([xHoop, 0.22, 0.55], [xHoop, yTopRear, -(zTopRear - 0.02)], rSub, rSub, 10);

    for (const side of [-1, 1]) {
      const zBot = side * 0.59;
      const zTopR = side * zTopRear;
      const zTopF = side * zTopFront;
      const zDoorBar = side * 0.635;

      // Montante vertical del arco principal
      bodyMetal.addTube([xHoop, 0.16, zBot], [xHoop, yTopRear, zTopR], rMain, rMain, 10);
      // Larguero superior lateral siguiendo el techo hasta el pilar A
      bodyMetal.addTube([xHoop, yTopRear, zTopR], [xFrontTop, yTopFront, zTopF], rMain, rMain, 10);
      // Barra delantera interior pegada al pilar A bajando hasta el suelo
      bodyMetal.addTube([xFrontTop, yTopFront, zTopF], [0.74, 0.73, side * 0.64], rSub, rSub, 10);
      bodyMetal.addTube([0.74, 0.73, side * 0.64], [0.74, 0.18, side * 0.65], rSub, rSub, 10);

      // Barras laterales en X de protección de puertas (FIA GT3 door bars)
      bodyMetal.addTube([xHoop + 0.04, 0.22, zDoorBar], [0.70, 0.52, zDoorBar], rSub, rSub, 10);
      bodyMetal.addTube([xHoop + 0.04, 0.54, zDoorBar], [0.70, 0.22, zDoorBar], rSub, rSub, 10);

      // Tirante trasero conectando el arco principal con las torretas del vano motor V12
      bodyMetal.addTube([xHoop, yTopRear - 0.02, zTopR], [-1.26, 0.78, side * 0.45], rSub, rSub, 10);
    }
  }
}

// ---- 8. RUEDA CANÓNICA ÚNICA EN (0,0,0): LLANTA 5 RADIOS ESTRELLA FORJADA + TUERCA CENTRAL ----
{
  const rOut = WHEEL_R;
  const rRim = 0.242; // Llanta de 19 pulgadas
  const halfW = 0.148;
  const SEGS = 36;

  // Neumático slick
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

  // Barril de llanta forjada plata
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
  // Buje central + tuerca monotuerca (center-lock)
  wheelRim.addTube([0, 0, -0.075], [0, 0, 0.075], 0.068, 0.068, 18);
  wheelRim.addTube([0, 0, -0.105], [0, 0, 0.105], 0.036, 0.036, 6);

  // 7 RADIOS MULTIRRADIO EN Y FORJADOS (14 puntas finas en bronce satinado GT3, simétrico en ±Z)
  for (const faceSign of [-1, 1]) {
    const zHub = faceSign * 0.062;
    const zMid = faceSign * 0.088;
    const zFace = faceSign * (halfW * 0.80);
    for (let k = 0; k < 7; k++) {
      const a = (k / 7) * Math.PI * 2;
      const ca = Math.cos(a),
        sa = Math.sin(a);
      // Tronco de la Y desde el buje hasta radio medio
      wheelRim.addTube(
        [ca * 0.056, sa * 0.056, zHub],
        [ca * 0.125, sa * 0.125, zMid],
        0.011,
        0.0095,
        8,
      );
      // Dos ramas abiertas formando la Y hasta la garganta de la llanta
      for (const da of [-0.19, 0.19]) {
        const ab = a + da;
        wheelRim.addTube(
          [ca * 0.122, sa * 0.122, zMid],
          [Math.cos(ab) * (rRim * 0.92), Math.sin(ab) * (rRim * 0.92), zFace],
          0.0088,
          0.0076,
          8,
        );
      }
    }

    // Letras amarillas en el flanco: "IL CAVALLO" / "V12 CORSA"
    const GLYPHS = {
      1: [[0.5, 0, 0.5, 1], [0.25, 0.78, 0.5, 1]],
      2: [[0.1, 0.85, 0.5, 1], [0.5, 1, 0.9, 0.78], [0.9, 0.78, 0.1, 0], [0.1, 0, 0.95, 0]],
      A: [[0, 0, 0.5, 1], [0.5, 1, 1, 0], [0.22, 0.4, 0.78, 0.4]],
      C: [[1, 0.85, 0.3, 1], [0.3, 1, 0, 0.5], [0, 0.5, 0.3, 0], [0.3, 0, 1, 0.15]],
      I: [[0.5, 0, 0.5, 1]],
      L: [[0, 1, 0, 0], [0, 0, 0.85, 0]],
      O: [[0.5, 1, 1, 0.5], [1, 0.5, 0.5, 0], [0.5, 0, 0, 0.5], [0, 0.5, 0.5, 1]],
      R: [[0, 0, 0, 1], [0, 1, 0.8, 1], [0.8, 1, 0.8, 0.55], [0.8, 0.55, 0, 0.55], [0.45, 0.55, 1, 0]],
      S: [[0.9, 0.88, 0.25, 1], [0.25, 1, 0, 0.72], [0, 0.72, 0.9, 0.28], [0.9, 0.28, 0.65, 0], [0.65, 0, 0, 0.12]],
      V: [[0, 1, 0.5, 0], [0.5, 0, 1, 1]],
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
    drawTireText("IL CAVALLO", Math.PI * 0.5, 1.35, false);
    drawTireText("V12 CORSA", -Math.PI * 0.5, 1.35, true);
  }

  // Disco carbocerámico grande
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

// 4 Pinzas de freno AMARILLAS (Giallo Modena) fijas en los 4 bujes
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
  bodyYellow.addLoft(calRings, true, true);
}

// ---- Empaquetado GLB 2.0 ----
const parts = [
  { name: "body_chassis", prim: bodyRosso, matIdx: 0 },
  { name: "body_aero_carbon", prim: bodyCarbon, matIdx: 1 },
  { name: "glass_cabin", prim: glassCab, matIdx: 2 },
  { name: "body_headlights", prim: headlights, matIdx: 3 },
  { name: "body_taillights", prim: taillights, matIdx: 4 },
  { name: "wheel_tire", prim: wheelTire, matIdx: 5 },
  { name: "wheel_rim", prim: wheelRim, matIdx: 6 },
  { name: "wheel_brake_disc", prim: wheelBrakeDisc, matIdx: 7 },
  { name: "body_interior", prim: bodyInterior, matIdx: 8 },
  { name: "body_engine_metal", prim: bodyMetal, matIdx: 9 },
  { name: "body_calipers_yellow", prim: bodyYellow, matIdx: 10 },
  { name: "body_mirror_glass", prim: bodyMirrorGlass, matIdx: 11 },
  { name: "wheel_sidewall_yellow", prim: wheelSidewallYellow, matIdx: 12 },
  { name: "body_red_accent", prim: bodyRedAccent, matIdx: 13 },
];

const materials = [
  {
    name: "paint_rosso_corsa",
    pbrMetallicRoughness: {
      baseColorFactor: [0.80, 0.032, 0.032, 1.0],
      metallicFactor: 0.18,
      roughnessFactor: 0.14,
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
      baseColorFactor: [1.0, 0.99, 0.95, 1.0],
      metallicFactor: 0.0,
      roughnessFactor: 0.08,
    },
    emissiveFactor: [1.0, 0.97, 0.9],
  },
  {
    name: "taillight_round",
    pbrMetallicRoughness: {
      baseColorFactor: [0.98, 0.04, 0.04, 1.0],
      metallicFactor: 0.0,
      roughnessFactor: 0.1,
    },
    emissiveFactor: [0.98, 0.04, 0.04],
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
    name: "rim_satin_bronze",
    pbrMetallicRoughness: {
      baseColorFactor: [0.64, 0.51, 0.33, 1.0],
      metallicFactor: 0.86,
      roughnessFactor: 0.26,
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
      baseColorFactor: [0.80, 0.82, 0.86, 1.0],
      metallicFactor: 0.9,
      roughnessFactor: 0.2,
    },
  },
  {
    name: "accent_giallo",
    pbrMetallicRoughness: {
      baseColorFactor: [0.98, 0.82, 0.06, 1.0],
      metallicFactor: 0.25,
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
    name: "engine_crinkle_red",
    pbrMetallicRoughness: {
      baseColorFactor: [0.86, 0.06, 0.06, 1.0],
      metallicFactor: 0.08,
      roughnessFactor: 0.55,
    },
  },
];

// Rebaje de suspensión (-3.0 cm en carrocería/interior/aero)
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
    generator: "Carreras Scratch Car Builder - Il Cavallo Italiano Il Commendatore",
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
  "models/cars/models/il_cavallo_italiano_il_commendatore_part01.glb",
);
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, glb);
console.log(
  `GLB generado: ${outPath} (${(glb.length / 1024).toFixed(1)} KB, ${meshes.length} mallas)`,
);
