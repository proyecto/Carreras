"use strict";
/**
 * Genera desde cero el modelo 3D GLB 2.0 del My Lord — The Special One (GT3)
 * (`models/cars/models/my_lord_the_special_one_part01.glb`).
 *
 * Dimensiones exactas (GT3 Gran Turismo motor delantero-central):
 *   - Largo: 4,62 m (X: -2.26 .. +2.36)
 *   - Ancho: 1,92 m (Z: -0.96 .. +0.96)
 *   - Alto:  1,25 m (Y: 0 .. 1.25)
 *   - Batalla: 2,66 m (Eje delantero X=+1.38, eje trasero X=-1.28)
 *
 * Librea oficial:
 *   - Blanco Perla metálico (#f3f5f8)
 *   - Franja central Azul Real metálico (#1138a8) con ribetes en Oro satinado (#d8ae48)
 *   - Carbono visto en splitter, canards, taloneras, difusor, espejos y alerón cuello de cisne
 *   - Llantas forjadas de 10 radios en oro champán con pinzas doradas y discos carbocerámicos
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
    if (flip) {
      this.addQuad(p0, p3, p2, p1, [-nx, -ny, -nz]);
    } else {
      this.addQuad(p0, p1, p2, p3, [nx, ny, nz]);
    }
  }

  addBox(x0, x1, y0, y1, z0, z1) {
    this.addQuad(
      [x1, y0, z0],
      [x1, y0, z1],
      [x1, y1, z1],
      [x1, y1, z0],
      [1, 0, 0],
    );
    this.addQuad(
      [x0, y0, z1],
      [x0, y0, z0],
      [x0, y1, z0],
      [x0, y1, z1],
      [-1, 0, 0],
    );
    this.addQuad(
      [x0, y1, z0],
      [x1, y1, z0],
      [x1, y1, z1],
      [x0, y1, z1],
      [0, 1, 0],
    );
    this.addQuad(
      [x0, y0, z1],
      [x1, y0, z1],
      [x1, y0, z0],
      [x0, y0, z0],
      [0, -1, 0],
    );
    this.addQuad(
      [x0, y0, z1],
      [x0, y1, z1],
      [x1, y1, z1],
      [x1, y0, z1],
      [0, 0, 1],
    );
    this.addQuad(
      [x1, y0, z0],
      [x1, y1, z0],
      [x0, y1, z0],
      [x0, y0, z0],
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

  /** Loft suavizado a partir de una malla [rows][cols] de puntos [x, y, z]. */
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
        const p00 = grid[r][c];
        const p10 = grid[r + 1][c];
        const p01 = grid[r][c + 1];
        const p11 = grid[r + 1][c + 1];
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
        if (flip) {
          this.idx.push(a, d, b, b, d, e);
        } else {
          this.idx.push(a, b, d, b, e, d);
        }
      }
    }
  }

  /** Loft de anillos cerrados [ringIdx][ptIdx] = [x,y,z] con tapas opcionales. */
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

// ---- Utilidades matemáticas ----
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
const bodyPearl = new PrimBuilder(); // 0: Blanco Perla metálico
const bodyBlue = new PrimBuilder(); // 1: Franja Azul Real metálico
const bodyGold = new PrimBuilder(); // 2: Detalles Oro satinado
const bodyCarbon = new PrimBuilder(); // 3: Carbono aero visto
const glassCab = new PrimBuilder(); // 4: Cristales ahumados
const headlights = new PrimBuilder(); // 5: Faros LED delanteros
const taillights = new PrimBuilder(); // 6: Barra LED trasera
const wheelTire = new PrimBuilder(); // 7: Neumáticos slick GT3
const wheelRim = new PrimBuilder(); // 8: Llantas forjadas oro champán
const wheelBrakeDisc = new PrimBuilder(); // 9: Discos carbocerámicos
const bodyInterior = new PrimBuilder(); // 10: Interior alcántara oscuro
const bodyHarnesses = new PrimBuilder(); // 11: Arneses azul real
const bodyMetal = new PrimBuilder(); // 12: Jaula titanio / escapes / pedales
const bodyCalipersGold = new PrimBuilder(); // 13: Pinzas de freno doradas
const bodyMirrorGlass = new PrimBuilder(); // 14: Espejo cromado retrovisores
const wheelAccentGold = new PrimBuilder(); // 15: Acentos LED volante / tuercas
const bodyIndicators = new PrimBuilder(); // 16: Intermitentes delanteros planos ámbar
const wheelAccentRed = new PrimBuilder(); // 17: Aro rojo anodizado monotuerca + arco rojo llanta
const wheelAccentBlue = new PrimBuilder(); // 18: Tuerca central azul real anodizada
const wheelSidewallYellow = new PrimBuilder(); // 19: Letras amarillas en el flanco del neumático ("MY LORD" / "SPECIAL GT3")

// ---- Parámetros geométricos GT3 Gran Turismo (4.62m x 1.92m x 1.25m) ----
const X_REAR = -2.26;
const X_FRONT = 2.36;
const WHEEL_R = 0.335;
const HUBS = [
  { x: 1.38, y: WHEEL_R, z: -0.81, front: true, side: -1 },
  { x: 1.38, y: WHEEL_R, z: 0.81, front: true, side: 1 },
  { x: -1.28, y: WHEEL_R, z: -0.82, front: false, side: -1 },
  { x: -1.28, y: WHEEL_R, z: 0.82, front: false, side: 1 },
];

// Perfil lateral de anchura media (half-width) a lo largo de X
const HW_CURVE = [
  [-2.26, 0.82],
  [-2.05, 0.9],
  [-1.65, 0.955], // Paso de rueda trasero ancho (widebody GT3)
  [-1.28, 0.96],
  [-0.85, 0.935],
  [-0.35, 0.895], // Cintura esculpida de puertas
  [0.4, 0.895],
  [0.95, 0.945], // Aleta delantera ensanchada
  [1.38, 0.95],
  [1.88, 0.885],
  [2.18, 0.78],
  [2.36, 0.56],
];

// Altura de la línea de cintura (beltline) a lo largo de X
const BELT_Y_CURVE = [
  [-2.26, 0.88],
  [-1.85, 0.9],
  [-1.28, 0.89], // Hombro trasero musculoso
  [-0.6, 0.85],
  [0.25, 0.835],
  [0.82, 0.835], // Base parabrisas
];

// Curva analítica monolítica y aerodinámica para todo el morro/capó (x >= 0.82): +9.0 cm de margen sobre la rueda delantera para frenadas fuertes y baches
function beltYAt(x) {
  if (x <= 0.82) return evalCurve(BELT_Y_CURVE, x);
  const t = clamp((x - 0.82) / (X_FRONT - 0.82), 0, 1);
  // A x=1.38 (eje delantero) -> y=0.795 (0.760 tras rebaje = +9.0 cm sobre el neumático de 0.670 m, aguanta frenazos y baches a tope de compresión)
  return 0.835 - 0.435 * Math.pow(t, 2.35);
}

// Borde superior exacto en Z de los costados (v = 1) para soldar el capó sin rendija
const SIDE_TOP_Z_OFFSET = Math.sin(Math.PI * 0.85) * 0.045 - 0.065; // -0.0446m
function hoodEdgeZ(x) {
  return evalCurve(HW_CURVE, x) + SIDE_TOP_Z_OFFSET;
}

// Altura exacta de la superficie del capó en cualquier (x, z) para alinear branquias y faros a ras
function hoodSurfaceY(x, z) {
  const yE = beltYAt(x);
  const t = clamp((x - 0.82) / (X_FRONT - 0.82), 0, 1);
  const yC = yE + 0.022 * Math.sin(t * Math.PI);
  const zEdge = Math.max(0.05, hoodEdgeZ(x));
  const zn = clamp(Math.abs(z) / zEdge, 0, 1);
  return lerp(yC, yE, zn * zn);
}

// Altura del borde inferior (suelo/talonera) a lo largo de X
const FLOOR_Y_CURVE = [
  [-2.26, 0.17],
  [-1.8, 0.11],
  [-1.28, 0.095],
  [0.0, 0.088],
  [1.38, 0.092],
  [2.05, 0.098],
  [2.36, 0.115],
];

// Altura central del capó / cola (zona fuera del habitáculo)
function deckCenterY(x) {
  if (x >= 0.82) {
    return hoodSurfaceY(x, 0);
  }
  if (x < -1.15) {
    // Maletero / cola fastback con ligero alerón ducktail integrado
    const base = beltYAt(x);
    const duck = 0.032 * smoothstep(-1.95, -2.24, x);
    return base + 0.02 + duck;
  }
  return beltYAt(x);
}

// Perfil del techo (fastback retrasado estilo GT3 británico)
const ROOF_Y_CURVE = [
  [-1.68, 0.91], // Unión luna trasera con cola
  [-1.25, 1.06],
  [-0.78, 1.205],
  [-0.35, 1.248], // Punto más alto del techo
  [0.05, 1.242],
  [0.42, 1.175], // Cabecera parabrisas
  [0.92, 0.795], // Base parabrisas
];

const ROOF_HW_CURVE = [
  [-1.68, 0.64],
  [-1.2, 0.62],
  [-0.65, 0.58],
  [-0.15, 0.575],
  [0.35, 0.59],
  [0.92, 0.76],
];

// Recorte de arco de rueda concéntrico y exacto: holgura radial uniforme de 3,0 cm (rArch = 0.365m, centro compensado +0.035m por RIDE_HEIGHT_DROP)
function wheelArchCutY(x, zAbs) {
  let archY = 0;
  const rArch = WHEEL_R + 0.03; // 0.365 m -> exactamente 3.0 cm de holgura uniforme alrededor del neumático de 0.335 m
  const yCenterPreDrop = WHEEL_R + 0.035; // 0.370 m -> tras RIDE_HEIGHT_DROP (-0.035 m) queda clavado en Y = 0.335 m (concéntrico con el buje)
  for (const wx of [1.38, -1.28]) {
    const dx = x - wx;
    if (Math.abs(dx) < rArch && zAbs > 0.62) {
      const h =
        yCenterPreDrop + Math.sqrt(Math.max(0, rArch * rArch - dx * dx));
      if (h > archY) archY = h;
    }
  }
  return archY;
}

// ---- 1. CARROCERÍA PRINCIPAL (Lados izquierdo y derecho esculpidos con muestreo fino en pasos de rueda) ----
{
  const NV = 12;
  // Muestreo fino alrededor de los 2 arcos de rueda para que el recorte circular de 3 cm quede perfecto
  const xSet = new Set();
  for (let i = 0; i <= 58; i++)
    xSet.add(Number(lerp(X_REAR, X_FRONT, i / 58).toFixed(4)));
  for (const wx of [1.38, -1.28]) {
    for (let k = -10; k <= 10; k++) {
      const a = (k / 10) * (Math.PI * 0.5);
      const rx = clamp(wx + Math.sin(a) * 0.364, X_REAR, X_FRONT);
      xSet.add(Number(rx.toFixed(4)));
    }
  }
  const xs = Array.from(xSet).sort((a, b) => a - b);
  const NX = xs.length - 1;

  for (const side of [-1, 1]) {
    const grid = [];
    for (let i = 0; i <= NX; i++) {
      const x = xs[i];
      const hw = evalCurve(HW_CURVE, x);
      const yBelt = beltYAt(x);
      const yFloor = evalCurve(FLOOR_Y_CURVE, x);
      const yArch = wheelArchCutY(x, hw);
      const yBot = Math.max(yFloor, yArch);

      const row = [];
      for (let j = 0; j <= NV; j++) {
        const v = j / NV; // 0 = abajo (talonera/arco), 1 = hombro superior
        const y = lerp(yBot, yBelt, v);
        // Esculpido cóncavo en puerta + bombeo musculoso en hombro
        const doorScoop =
          -0.042 *
          Math.sin(smoothstep(-0.75, 0.72, x) * Math.PI) *
          Math.sin(v * Math.PI);
        const tumble =
          Math.sin(v * Math.PI * 0.85) * 0.045 - (1 - v) * (1 - v) * 0.055;
        const topRoll = v > 0.82 ? -0.065 * ((v - 0.82) / 0.18) ** 2 : 0;
        const z = side * (hw + tumble + doorScoop + topRoll);
        row.push([x, y, z]);
      }
      grid.push(row);
    }
    bodyPearl.addGrid(grid, side === 1);
  }
}

// ---- 2. CAPÓ DELANTERO + MORRO (con franja Azul Real central y ribetes Oro) ----
{
  const NX = 28;
  const NZ = 22;
  const xStart = 0.82;
  const xEnd = X_FRONT;

  // Dividimos en bandas por |z| para que la librea Blanco Perla / Azul Real / Oro sea limpia y nítida
  // |z| < 0.145 -> Azul Real; 0.145..0.178 -> Oro; > 0.178 -> Blanco Perla
  function buildDeckBand(
    x0,
    x1,
    nx,
    fracA,
    fracB,
    targetPrim,
    zMaxFn,
    yCenterFn,
    yEdgeFn,
  ) {
    const NZ_BAND = 6;
    const grid = [];
    for (let i = 0; i <= nx; i++) {
      const x = lerp(x0, x1, i / nx);
      const zEdge = zMaxFn(x);
      const yC = yCenterFn(x);
      const yE = yEdgeFn(x);
      const row = [];
      for (let j = 0; j <= NZ_BAND; j++) {
        const z = lerp(fracA(x, zEdge), fracB(x, zEdge), j / NZ_BAND);
        const zn = Math.min(1, Math.abs(z) / Math.max(0.05, zEdge));
        const y = lerp(yC, yE, zn * zn * 0.88 + zn * 0.12);
        row.push([x, y, z]);
      }
      grid.push(row);
    }
    targetPrim.addGrid(grid, false);
  }

  const hoodZEdge = (x) => hoodEdgeZ(x);
  const hoodYCenter = (x) => deckCenterY(x);
  const hoodYEdge = (x) => beltYAt(x);

  // Franja central Azul Real
  buildDeckBand(
    xStart,
    xEnd,
    NX,
    () => -0.145,
    () => 0.145,
    bodyBlue,
    hoodZEdge,
    hoodYCenter,
    hoodYEdge,
  );
  // Ribetes Oro a izquierda y derecha
  buildDeckBand(
    xStart,
    xEnd,
    NX,
    () => -0.182,
    () => -0.145,
    bodyGold,
    hoodZEdge,
    hoodYCenter,
    hoodYEdge,
  );
  buildDeckBand(
    xStart,
    xEnd,
    NX,
    () => 0.145,
    () => 0.182,
    bodyGold,
    hoodZEdge,
    hoodYCenter,
    hoodYEdge,
  );
  // Laterales del capó en Blanco Perla
  buildDeckBand(
    xStart,
    xEnd,
    NX,
    (x, ze) => -ze,
    () => -0.182,
    bodyPearl,
    hoodZEdge,
    hoodYCenter,
    hoodYEdge,
  );
  buildDeckBand(
    xStart,
    xEnd,
    NX,
    () => 0.182,
    (x, ze) => ze,
    bodyPearl,
    hoodZEdge,
    hoodYCenter,
    hoodYEdge,
  );

  // Dos branquias de extracción de carbono ENRASADAS siguiendo la pendiente exacta del capó
  for (const side of [-1, 1]) {
    const zIn = side * 0.23;
    const zOut = side * 0.49;
    const zA = Math.min(zIn, zOut);
    const zB = Math.max(zIn, zOut);
    const ventGrid = [];
    for (let ix = 0; ix <= 6; ix++) {
      const x = lerp(1.18, 1.66, ix / 6);
      const row = [];
      for (let iz = 0; iz <= 4; iz++) {
        const z = lerp(zA, zB, iz / 4);
        row.push([x, hoodSurfaceY(x, z) + 0.004, z]);
      }
      ventGrid.push(row);
    }
    bodyCarbon.addGrid(ventGrid, false);

    // 4 lamas finas doradas enrasadas dentro de cada branquia
    for (let k = 0; k < 4; k++) {
      const lx0 = 1.24 + k * 0.105;
      const lx1 = lx0 + 0.022;
      const slatGrid = [
        [
          [lx0, hoodSurfaceY(lx0, zA + 0.015) + 0.008, zA + 0.015],
          [lx0, hoodSurfaceY(lx0, zB - 0.015) + 0.008, zB - 0.015],
        ],
        [
          [lx1, hoodSurfaceY(lx1, zA + 0.015) + 0.008, zA + 0.015],
          [lx1, hoodSurfaceY(lx1, zB - 0.015) + 0.008, zB - 0.015],
        ],
      ];
      bodyGold.addGrid(slatGrid, false);
    }
  }
}

// ---- 3. COLA TRASERA (Deck trasero con franja Azul Real + ribetes Oro) ----
{
  const NX = 14;
  const xStart = X_REAR;
  const xEnd = -1.58;
  const rearZEdge = (x) => evalCurve(HW_CURVE, x) - 0.065;
  const rearYCenter = (x) => deckCenterY(x);
  const rearYEdge = (x) => evalCurve(BELT_Y_CURVE, x);

  function buildRearBand(fracA, fracB, targetPrim) {
    const NZB = 6;
    const grid = [];
    for (let i = 0; i <= NX; i++) {
      const x = lerp(xStart, xEnd, i / NX);
      const ze = rearZEdge(x);
      const yC = rearYCenter(x);
      const yE = rearYEdge(x);
      const row = [];
      for (let j = 0; j <= NZB; j++) {
        const z = lerp(fracA(x, ze), fracB(x, ze), j / NZB);
        const zn = Math.min(1, Math.abs(z) / Math.max(0.05, ze));
        const y = lerp(yC, yE, zn * zn);
        row.push([x, y, z]);
      }
      grid.push(row);
    }
    targetPrim.addGrid(grid, false);
  }

  buildRearBand(
    () => -0.145,
    () => 0.145,
    bodyBlue,
  );
  buildRearBand(
    () => -0.182,
    () => -0.145,
    bodyGold,
  );
  buildRearBand(
    () => 0.145,
    () => 0.182,
    bodyGold,
  );
  buildRearBand(
    (x, ze) => -ze,
    () => -0.182,
    bodyPearl,
  );
  buildRearBand(
    () => 0.182,
    (x, ze) => ze,
    bodyPearl,
  );

  // Hombros laterales junto al habitáculo (entre X=-1.60 y X=+0.85)
  for (const side of [-1, 1]) {
    const grid = [];
    const N = 22;
    for (let i = 0; i <= N; i++) {
      const x = lerp(-1.6, 0.85, i / N);
      const hwOut = evalCurve(HW_CURVE, x) - 0.065;
      const hwIn = evalCurve(ROOF_HW_CURVE, clamp(x, -1.68, 0.92)) + 0.06;
      const yOut = evalCurve(BELT_Y_CURVE, x);
      const yIn = yOut + 0.025;
      const zA = side * Math.min(hwOut, hwIn);
      const zB = side * hwOut;
      grid.push(
        side === 1
          ? [
              [x, yIn, zA],
              [x, yOut, zB],
            ]
          : [
              [x, yOut, zB],
              [x, yIn, zA],
            ],
      );
    }
    bodyPearl.addGrid(grid, false);
  }
}

// ---- 4. TECHO FASTBACK SÓLIDO Y LISO + LARGUEROS + PILARES A/B/C + CRISTALES ----
{
  const NX = 22;
  const x0 = -0.92;
  const x1 = 0.44;

  // Curvas analíticas 100% lisas (parábola continua, CERO ondulaciones)
  const roofZEdge = (x) => 0.575 + 0.032 * (x + 0.22) * (x + 0.22);
  const roofYCenter = (x) => 1.262 - 0.14 * (x + 0.22) * (x + 0.22);
  const roofYEdge = (x) => roofYCenter(x) - 0.034;

  function buildRoofBand(fracA, fracB, targetPrim) {
    const NZB = 6;
    const grid = [];
    for (let i = 0; i <= NX; i++) {
      const x = lerp(x0, x1, i / NX);
      const ze = roofZEdge(x);
      const yC = roofYCenter(x);
      const yE = roofYEdge(x);
      const row = [];
      for (let j = 0; j <= NZB; j++) {
        const z = lerp(fracA(x, ze), fracB(x, ze), j / NZB);
        const zn = Math.min(1, Math.abs(z) / Math.max(0.05, ze));
        const y = lerp(yC, yE, zn * zn);
        row.push([x, y, z]);
      }
      grid.push(row);
    }
    targetPrim.addGrid(grid, false);
  }

  // Piel superior del techo (Blanco Perla + franja Azul Real + ribetes Oro)
  buildRoofBand(
    () => -0.145,
    () => 0.145,
    bodyBlue,
  );
  buildRoofBand(
    () => -0.182,
    () => -0.145,
    bodyGold,
  );
  buildRoofBand(
    () => 0.145,
    () => 0.182,
    bodyGold,
  );
  buildRoofBand(
    (x, ze) => -ze,
    () => -0.182,
    bodyPearl,
  );
  buildRoofBand(
    () => 0.182,
    (x, ze) => ze,
    bodyPearl,
  );

  // Tapizado interior del techo (da espesor sólido real de 3.8 cm visto desde fuera y desde cockpit)
  {
    const headliner = [];
    for (let i = 0; i <= NX; i++) {
      const x = lerp(x0 + 0.02, x1 - 0.02, i / NX);
      const ze = roofZEdge(x) - 0.025;
      const yC = roofYCenter(x) - 0.038;
      const yE = roofYEdge(x) - 0.038;
      const row = [];
      for (let j = 0; j <= 8; j++) {
        const s = lerp(-1, 1, j / 8);
        const z = s * ze;
        const y = lerp(yC, yE, s * s);
        row.push([x, y, z]);
      }
      headliner.push(row);
    }
    bodyInterior.addGrid(headliner, true);
  }

  // Largueros laterales sólidos del techo (cant rails) en Blanco Perla soldando el techo con los pilares A, B y C
  for (const side of [-1, 1]) {
    const railRings = [];
    const R_SEGS = 12;
    for (let i = 0; i <= NX; i++) {
      const x = lerp(x0, x1, i / NX);
      const yTop = roofYEdge(x);
      const zOut = side * roofZEdge(x);
      const yMid = yTop - 0.02;
      const zMid = zOut - side * 0.016;
      const ring = [];
      for (let k = 0; k < R_SEGS; k++) {
        const a = (k / R_SEGS) * Math.PI * 2;
        ring.push([x, yMid + Math.sin(a) * 0.022, zMid + Math.cos(a) * 0.024]);
      }
      railRings.push(ring);
    }
    bodyPearl.addLoft(railRings, true, true);
  }

  // Cabeceras delantera y trasera sólidas del techo (cierran el espesor sobre parabrisas y luna trasera)
  for (const xHdr of [x0, x1]) {
    const ze = roofZEdge(xHdr);
    const yC = roofYCenter(xHdr);
    const yE = roofYEdge(xHdr);
    const hdrGrid = [[], []];
    for (let j = 0; j <= 10; j++) {
      const s = lerp(-1, 1, j / 10);
      const z = s * ze;
      const yTop = lerp(yC, yE, s * s);
      hdrGrid[0].push([xHdr, yTop, z]);
      hdrGrid[1].push([xHdr, yTop - 0.038, z]);
    }
    bodyPearl.addGrid(hdrGrid, xHdr === x1);
  }

  // Toma de aire NACA de techo en carbono enrasada sobre el arco suave
  {
    const scoopRings = [];
    for (let i = 0; i <= 6; i++) {
      const x = lerp(-0.26, 0.14, i / 6);
      const yBase = roofYCenter(x) - 0.004;
      const h = lerp(0.016, 0.034, i / 6);
      scoopRings.push([
        [x, yBase, -0.095],
        [x, yBase + h, -0.075],
        [x, yBase + h, 0.075],
        [x, yBase, 0.095],
      ]);
    }
    bodyCarbon.addLoft(scoopRings, true, true);
  }

  // Pilares A, B y C suavizados y esculpidos en Blanco Perla (encajados directamente en los largueros del techo)
  function addSmoothPillar(prim, stations, segs = 16) {
    const rings = [];
    for (let k = 0; k < stations.length; k++) {
      const [cx, cy, cz, rx, rz] = stations[k];
      const ring = [];
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        ring.push([cx + ca * rx, cy, cz + sa * rz]);
      }
      rings.push(ring);
    }
    prim.addLoft(rings, true, false);
  }

  for (const side of [-1, 1]) {
    const yTopA = roofYEdge(x1) - 0.014;
    const zTopA = roofZEdge(x1) - 0.014;
    const yTopB = roofYEdge(-0.37) - 0.014;
    const zTopB = roofZEdge(-0.37) - 0.014;
    const yTopC = roofYEdge(x0) - 0.014;
    const zTopC = roofZEdge(x0) - 0.014;

    // Pilar A (parabrisas): nace en la aleta y se funde en el larguero del techo en x1
    const pillarA = [];
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      const x = lerp(0.9, x1 - 0.01, t);
      const y = lerp(0.775, yTopA, t) + Math.sin(t * Math.PI) * 0.018;
      const z = side * lerp(0.745, zTopA, t);
      const rx = lerp(0.036, 0.03, t);
      const rz = lerp(0.02, 0.018, t);
      pillarA.push([x, y, z, rx, rz]);
    }
    addSmoothPillar(bodyPearl, pillarA, 16);

    // Pilar B (central): encaja exacto bajo el larguero lateral del techo
    const pillarB = [];
    for (let i = 0; i <= 6; i++) {
      const t = i / 6;
      const x = lerp(-0.34, -0.37, t);
      const y = lerp(0.79, yTopB, t);
      const z = side * lerp(0.745, zTopB, t);
      const rx = lerp(0.035, 0.028, t);
      const rz = lerp(0.016, 0.015, t);
      pillarB.push([x, y, z, rx, rz]);
    }
    addSmoothPillar(bodyPearl, pillarB, 16);

    // Pilar C (fastback): se funde de forma continua desde la aleta trasera hasta el larguero del techo en x0
    const pillarC = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      const x = lerp(-1.66, x0 + 0.02, t);
      const y = lerp(0.86, yTopC, t) + Math.sin(t * Math.PI) * 0.016;
      const z = side * lerp(0.735, zTopC, t);
      const rx = lerp(0.1, 0.068, t);
      const rz = lerp(0.04, 0.028, t);
      pillarC.push([x, y, z, rx, rz]);
    }
    addSmoothPillar(bodyPearl, pillarC, 18);
  }

  // Parabrisas delantero transparente (alineado con la cabecera delantera del techo)
  {
    const grid = [];
    const yFrontHdr = roofYCenter(x1) - 0.012;
    const hwFrontHdr = roofZEdge(x1) - 0.012;
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      const x = lerp(x1, 0.89, t);
      const yC = lerp(yFrontHdr, 0.815, t) + Math.sin(t * Math.PI) * 0.018;
      const hw = lerp(hwFrontHdr, 0.725, t);
      const row = [];
      for (let j = 0; j <= 10; j++) {
        const s = lerp(-1, 1, j / 10);
        const z = s * hw;
        const y = yC - s * s * 0.03;
        row.push([x, y, z]);
      }
      grid.push(row);
    }
    glassCab.addGrid(grid, false);
  }

  // Luna trasera fastback transparente (alineada con la cabecera trasera del techo)
  {
    const grid = [];
    const yRearHdr = roofYCenter(x0) - 0.012;
    const hwRearHdr = roofZEdge(x0) - 0.025;
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      const x = lerp(-1.6, x0, t);
      const yC = lerp(0.915, yRearHdr, t);
      const hw = lerp(0.62, hwRearHdr, t);
      const row = [];
      for (let j = 0; j <= 8; j++) {
        const s = lerp(-1, 1, j / 8);
        const z = s * hw;
        const y = yC - s * s * 0.024;
        row.push([x, y, z]);
      }
      grid.push(row);
    }
    glassCab.addGrid(grid, false);
  }

  // Ventanillas laterales transparentes (ajustadas al larguero del techo)
  for (const side of [-1, 1]) {
    const grid = [];
    const xsW = [-0.88, -0.5, -0.1, 0.36, 0.78];
    for (const x of xsW) {
      const yBot = beltYAt(x) + 0.01;
      const yRoof =
        x <= x1
          ? roofYEdge(x) - 0.015
          : lerp(roofYEdge(x1) - 0.015, 0.84, (x - x1) / (0.86 - x1));
      const zBot = side * (evalCurve(HW_CURVE, x) - 0.14);
      const zTop =
        side *
        (x <= x1
          ? roofZEdge(x) - 0.015
          : lerp(roofZEdge(x1) - 0.015, 0.72, (x - x1) / (0.86 - x1)));
      grid.push([
        [x, yBot, zBot],
        [x, yRoof, zTop],
      ]);
    }
    glassCab.addGrid(grid, side === 1);
  }
}

// ---- 5. FRONTAL AGRESIVO: PARRILLA GT3, SPLITTER, CANARDS, FAROS QUAD-LED ----
{
  // Paragolpes frontal (cierre delantero bajo el capó)
  const NZ = 18;
  const grid = [];
  for (let iv = 0; iv <= 6; iv++) {
    const v = iv / 6;
    const row = [];
    for (let j = 0; j <= NZ; j++) {
      const s = lerp(-1, 1, j / NZ);
      const z = s * lerp(0.84, 0.76, v);
      const x = X_FRONT - Math.abs(s) * Math.abs(s) * 0.24 - (1 - v) * 0.04;
      const y = lerp(0.11, 0.39 - Math.abs(s) * 0.04, v);
      row.push([x, y, z]);
    }
    grid.push(row);
  }
  bodyCarbon.addGrid(grid, false);

  // Marco dorado compacto de la parrilla delantera "My Lord" (más chica, flanqueada por los faros redondos)
  bodyGold.addBox(2.32, 2.365, 0.335, 0.355, -0.34, 0.34);
  bodyGold.addBox(2.32, 2.365, 0.185, 0.205, -0.34, 0.34);
  bodyGold.addBox(2.32, 2.365, 0.185, 0.355, -0.355, -0.33);
  bodyGold.addBox(2.32, 2.365, 0.185, 0.355, 0.33, 0.355);
  // Lamas horizontales internas de la parrilla
  for (const gy of [0.23, 0.27, 0.31]) {
    bodyCarbon.addBox(2.31, 2.352, gy - 0.008, gy + 0.008, -0.33, 0.33);
  }
  // Emblema corona/escudo central dorado en la parrilla
  bodyGold.addBox(2.33, 2.378, 0.235, 0.305, -0.04, 0.04);

  // Labio inferior delantero integrado y redondeado en Blanco Perla (parte continua de la carrocería, sin tirantes ni canards)
  {
    const chinRings = [];
    const N_CHIN = 24;
    for (let j = 0; j <= N_CHIN; j++) {
      const s = lerp(-1, 1, j / N_CHIN);
      const a = Math.abs(s);
      const z = s * 0.855;
      // Sigue la curva redondeada del paragolpes pero proyectado con carácter hacia delante (+14.5 cm)
      const xEdge = X_FRONT + 0.145 - a * a * 0.28;
      const xBack = xEdge - 0.28;
      const yTop = 0.132 - a * a * 0.014;
      const yBot = 0.076;
      chinRings.push([
        [xBack, yTop, z],
        [xEdge - 0.025, yTop - 0.012, z],
        [xEdge, lerp(yTop, yBot, 0.58), z],
        [xEdge - 0.016, yBot, z],
        [xBack, yBot, z],
      ]);
    }
    bodyPearl.addLoft(chinRings, true, true);
  }

  // Dos faros delanteros REDONDOS clásicos a los lados de la parrilla + intermitentes planos debajo
  for (const side of [-1, 1]) {
    const zc = side * 0.48;
    const yc = 0.27;
    const xBack = 2.215;
    const xFront = 2.305;

    // Alojamiento circular oscuro integrado junto a la parrilla
    bodyCarbon.addTube(
      [xBack, yc, zc],
      [xFront - 0.008, yc, zc],
      0.082,
      0.08,
      22,
      true,
    );
    // Bisel circular metálico cromado rodeando el faro
    bodyMetal.addTube(
      [xFront - 0.022, yc, zc],
      [xFront + 0.006, yc, zc],
      0.076,
      0.074,
      22,
      false,
    );
    // Óptica redonda luminosa LED/halógena
    headlights.addTube(
      [xFront - 0.018, yc, zc],
      [xFront + 0.004, yc, zc],
      0.066,
      0.064,
      22,
      true,
    );

    // Intermitente plano horizontal ámbar justo debajo de cada faro redondo
    const z0 = zc - 0.068;
    const z1 = zc + 0.068;
    bodyCarbon.addBox(2.22, 2.29, 0.132, 0.174, z0 - 0.008, z1 + 0.008);
    bodyIndicators.addBox(2.24, 2.302, 0.138, 0.168, z0, z1);
  }
}

// ---- 6. TRASERA ESCULPIDA ESTILO GT3 MUSCLE (Pilotos tri-barra, panel carbono, difusor alto y alerón desde pilares C) ----
{
  // Helper para curva X trasera (envuelve suavemente las esquinas hacia los pasos de rueda)
  function rearWrapX(z, y) {
    const hw = evalCurve(HW_CURVE, X_REAR); // ~0.82
    const zn = clamp(Math.abs(z) / hw, 0, 1);
    // Curvatura envolvente en las esquinas + concavidad elegante en la zona de pilotos (y=0.62..0.84)
    const cornerCurve = zn * zn * 0.14;
    const coveRecess =
      -0.045 *
      Math.sin(clamp((y - 0.56) / 0.3, 0, 1) * Math.PI) *
      (1 - zn * 0.35);
    // El labio superior sobresale un poco hacia atrás (visera) y el paragolpes inferior vuelve a salir
    const upperLip = -0.035 * smoothstep(0.76, 0.88, y);
    return X_REAR + cornerCurve - coveRecess + upperLip;
  }

  // 6a. Superficie trasera pintada (Blanco Perla + franja Azul Real + ribetes Oro)
  // Banda superior (labio/visera y=0.78..0.89) y paragolpes medio pintado (y=0.38..0.60)
  function buildRearPaintedBand(y0, y1, ny, zA, zB, nz, targetPrim) {
    const grid = [];
    for (let iv = 0; iv <= ny; iv++) {
      const v = iv / ny;
      const y = lerp(y0, y1, v);
      const row = [];
      for (let j = 0; j <= nz; j++) {
        const z = lerp(zA, zB, j / nz);
        const x = rearWrapX(z, y);
        row.push([x, y, z]);
      }
      grid.push(row);
    }
    targetPrim.addGrid(grid, true);
  }

  const hwR = 0.855;
  // Labio superior continuo (y = 0.78 .. 0.895) con franja central Azul Real y ribetes Oro
  buildRearPaintedBand(0.78, 0.895, 4, -hwR, -0.182, 8, bodyPearl);
  buildRearPaintedBand(0.78, 0.895, 4, -0.182, -0.145, 2, bodyGold);
  buildRearPaintedBand(0.78, 0.895, 4, -0.145, 0.145, 4, bodyBlue);
  buildRearPaintedBand(0.78, 0.895, 4, 0.145, 0.182, 2, bodyGold);
  buildRearPaintedBand(0.78, 0.895, 4, 0.182, hwR, 8, bodyPearl);

  // Esquinas pintadas envolviendo el lateral de los pilotos (y = 0.56 .. 0.78, |z| = 0.77 .. 0.865)
  buildRearPaintedBand(0.56, 0.78, 4, -0.865, -0.775, 3, bodyPearl);
  buildRearPaintedBand(0.56, 0.78, 4, 0.775, 0.865, 3, bodyPearl);

  // Paragolpes medio pintado esculpido (y = 0.36 .. 0.58) bajo los pilotos
  buildRearPaintedBand(0.36, 0.58, 5, -0.88, -0.34, 8, bodyPearl);
  buildRearPaintedBand(0.36, 0.58, 5, 0.34, 0.88, 8, bodyPearl);
  // Banda estrecha superior del paragolpes sobre el hueco central de matrícula (y = 0.51 .. 0.58)
  buildRearPaintedBand(0.51, 0.58, 2, -0.34, -0.182, 3, bodyPearl);
  buildRearPaintedBand(0.51, 0.58, 2, -0.182, -0.145, 2, bodyGold);
  buildRearPaintedBand(0.51, 0.58, 2, -0.145, 0.145, 4, bodyBlue);
  buildRearPaintedBand(0.51, 0.58, 2, 0.145, 0.182, 2, bodyGold);
  buildRearPaintedBand(0.51, 0.58, 2, 0.182, 0.34, 3, bodyPearl);

  // Franja decorativa lateral Azul Real + Oro en el paragolpes trasero
  buildRearPaintedBand(0.42, 0.465, 2, -0.885, -0.34, 6, bodyBlue);
  buildRearPaintedBand(0.465, 0.482, 1, -0.885, -0.34, 6, bodyGold);
  buildRearPaintedBand(0.42, 0.465, 2, 0.34, 0.885, 6, bodyBlue);
  buildRearPaintedBand(0.465, 0.482, 1, 0.34, 0.885, 6, bodyGold);

  // 6b. Panel central oscuro de carbono entre pilotos (y = 0.58 .. 0.78, z = -0.78 .. +0.78)
  // Forma trapezoidal ligeramente empotrada estilo Mustang GT3
  {
    const grid = [];
    for (let iv = 0; iv <= 5; iv++) {
      const y = lerp(0.58, 0.785, iv / 5);
      const row = [];
      for (let j = 0; j <= 16; j++) {
        const z = lerp(-0.78, 0.78, j / 16);
        const x = rearWrapX(z, y) + 0.032; // Empotrado 3.2cm respecto al borde pintado
        row.push([x, y, z]);
      }
      grid.push(row);
    }
    bodyCarbon.addGrid(grid, true);

    // Emblema dorado sutil en el centro del panel de carbono
    bodyGold.addBox(X_REAR - 0.002, X_REAR + 0.025, 0.655, 0.705, -0.07, 0.07);
  }

  // 6c. Pilotos traseros TRI-BARRA verticales inclinados (3 barras LED por lado, icónicos GT3)
  for (const side of [-1, 1]) {
    // 3 barras por lado: interior, central y exterior
    const barOffsets = [0.47, 0.58, 0.69];
    for (let b = 0; b < 3; b++) {
      const zCenter = side * barOffsets[b];
      const zHalf = 0.026;
      const yBot = 0.605;
      const yMid = 0.688;
      const yTop = 0.768;
      // Inclinación tipo chevron hacia afuera en el centro (firma moderna tri-barra)
      const tiltOut = side * 0.018;
      const xBot = rearWrapX(zCenter, yBot) + 0.008;
      const xMid = rearWrapX(zCenter, yMid) - 0.01; // Sobresale sutilmente en el vértice
      const xTop = rearWrapX(zCenter, yTop) + 0.006;

      // Parte inferior de la barra LED
      taillights.addLoft(
        [
          [
            [xBot + 0.028, yBot, zCenter - zHalf],
            [xBot + 0.028, yBot, zCenter + zHalf],
            [xBot, yBot, zCenter + zHalf],
            [xBot, yBot, zCenter - zHalf],
          ],
          [
            [xMid + 0.028, yMid, zCenter + tiltOut - zHalf],
            [xMid + 0.028, yMid, zCenter + tiltOut + zHalf],
            [xMid, yMid, zCenter + tiltOut + zHalf],
            [xMid, yMid, zCenter + tiltOut - zHalf],
          ],
          [
            [xTop + 0.028, yTop, zCenter - zHalf],
            [xTop + 0.028, yTop, zCenter + zHalf],
            [xTop, yTop, zCenter + zHalf],
            [xTop, yTop, zCenter - zHalf],
          ],
        ],
        true,
        true,
      );
    }
  }

  // 6d. Hueco trapezoidal central de carbono en el paragolpes (y = 0.34 .. 0.51, z = -0.35 .. +0.35)
  {
    const grid = [];
    for (let iv = 0; iv <= 3; iv++) {
      const t = iv / 3;
      const y = lerp(0.34, 0.51, t);
      const halfW = lerp(0.36, 0.27, t); // Trapecio más ancho abajo
      const row = [];
      for (let j = 0; j <= 8; j++) {
        const z = lerp(-halfW, halfW, j / 8);
        const x = rearWrapX(z, y) + 0.055;
        row.push([x, y, z]);
      }
      grid.push(row);
    }
    bodyCarbon.addGrid(grid, true);
    // Marco superior del hueco de carbono
    bodyCarbon.addBox(X_REAR + 0.01, X_REAR + 0.07, 0.495, 0.522, -0.31, 0.31);
    // Luz de lluvia FIA central en la parte superior del hueco
    taillights.addBox(
      X_REAR + 0.018,
      X_REAR + 0.055,
      0.445,
      0.495,
      -0.036,
      0.036,
    );
  }

  // 6e. DIFUSOR TRASERO GT3 MASIVO DE CARBONO (arco superior + 6 aletas verticales altas + salidas laterales)
  {
    // Arco estructural superior de carbono bordeando el difusor de lado a lado
    bodyCarbon.addBox(X_REAR - 0.01, X_REAR + 0.08, 0.32, 0.375, -0.84, 0.84);
    // Suelo profundo y rampa ascendente del difusor
    const diffGrid = [];
    for (let ix = 0; ix <= 6; ix++) {
      const t = ix / 6;
      const x = lerp(-1.72, X_REAR - 0.04, t);
      const y = lerp(0.085, 0.325, t * t * 0.7 + t * 0.3);
      diffGrid.push([
        [x, y, -0.84],
        [x, y, 0.84],
      ]);
    }
    bodyCarbon.addGrid(diffGrid, true);

    // Laterales envolventes del difusor en carbono (enmarcando las salidas tras las ruedas)
    for (const side of [-1, 1]) {
      const zIn = side * 0.78;
      const zOut = side * 0.88;
      const zMin = Math.min(zIn, zOut),
        zMax = Math.max(zIn, zOut);
      bodyCarbon.addBox(X_REAR + 0.01, X_REAR + 0.14, 0.09, 0.38, zMin, zMax);
    }

    // 6 aletas verticales altas y afiladas del difusor GT3
    const finZs = [-0.62, -0.38, -0.14, 0.14, 0.38, 0.62];
    for (const fz of finZs) {
      bodyCarbon.addBox(
        X_REAR - 0.055,
        -1.78,
        0.072,
        0.335,
        fz - 0.013,
        fz + 0.013,
      );
      // Borde dorado sutil en las 2 aletas exteriores
      if (Math.abs(fz) > 0.55) {
        bodyGold.addBox(
          X_REAR - 0.062,
          X_REAR - 0.045,
          0.076,
          0.325,
          fz - 0.011,
          fz + 0.011,
        );
      }
    }

    // Salidas de escape de competición (doble tubo inclinado lateral derecho e izquierdo bajo el arco)
    for (const side of [-1, 1]) {
      bodyMetal.addTube(
        [-2.05, 0.28, side * 0.68],
        [X_REAR - 0.04, 0.25, side * 0.73],
        0.034,
        0.034,
        12,
        false,
      );
    }
  }

  // 6f. ALERÓN TRASERO COMPACTO DE PEDESTAL BAJO CON ALETAS BARRIDAS (estilo Performance Pack)
  {
    const wingY = 1.005;
    const wingX0 = -2.29; // Borde de fuga
    const wingX1 = -2.06; // Borde de ataque
    const wingHalfZ = 0.775;

    // Perfil alar compacto, bajo, curvado y con espesor limpio (loft cerrado en sección)
    const airfoilRings = [];
    for (let j = 0; j <= 18; j++) {
      const s = lerp(-1, 1, j / 18);
      const z = s * wingHalfZ;
      const camberY = (1 - s * s) * 0.018;
      const sweepX = s * s * 0.036;
      const yMid = wingY + camberY;
      const xLead = wingX1 - sweepX;
      const xTrail = wingX0 - sweepX;
      const xMid = lerp(xLead, xTrail, 0.48);
      airfoilRings.push([
        [xLead, yMid - 0.004, z],
        [xMid, yMid + 0.014, z],
        [xTrail, yMid + 0.022, z],
        [xTrail, yMid + 0.008, z],
        [xMid, yMid - 0.008, z],
      ]);
    }
    bodyCarbon.addLoft(airfoilRings, true, true);

    // Dos pedestales cortos e inclinados desde el maletero directamente bajo el ala
    for (const side of [-1, 1]) {
      const sz = side * 0.34;
      const pedRings = [
        // Base apoyada sobre el maletero (y=0.885)
        [
          [-2.0, 0.885, sz - 0.028],
          [-2.0, 0.885, sz + 0.028],
          [-2.17, 0.885, sz + 0.024],
          [-2.17, 0.885, sz - 0.024],
        ],
        // Cuerpo inclinado hacia atrás integrándose bajo el perfil alar (y=1.005)
        [
          [-2.08, 1.005, sz - 0.022],
          [-2.08, 1.005, sz + 0.022],
          [-2.23, 1.005, sz + 0.018],
          [-2.23, 1.005, sz - 0.018],
        ],
      ];
      bodyCarbon.addLoft(pedRings, true, true);
    }

    // Dos aletas laterales esculpidas en flecha (winglets inclinadas hacia fuera como en la foto)
    for (const side of [-1, 1]) {
      const zIn = side * (wingHalfZ - 0.018);
      const zOut = side * (wingHalfZ + 0.048);
      const wThick = 0.014;
      const wingletRings = [
        // Cara interior unida al extremo del ala y bajando al borde del maletero
        [
          [-1.95, 0.905, zIn],
          [-2.16, 0.915, zIn],
          [-2.34, 1.045, zIn + side * 0.012],
          [-2.09, 1.032, zIn + side * 0.008],
        ],
        // Cara exterior ligeramente abierta hacia afuera (~20°)
        [
          [-1.95, 0.905, zIn + side * wThick],
          [-2.16, 0.915, zIn + side * wThick],
          [-2.34, 1.045, zOut],
          [-2.09, 1.032, zOut - side * 0.006],
        ],
      ];
      bodyCarbon.addLoft(wingletRings, true, true);
    }
  }
}

// ---- 7. TALONERAS LATERALES DE CARBONO + SUELO PLANO + ESPEJOS ----
{
  // Fondo plano integral
  bodyCarbon.addBox(-2.2, 2.22, 0.065, 0.092, -0.84, 0.84);

  // Taloneras laterales con aleta vertical y línea Azul Real / Oro
  for (const side of [-1, 1]) {
    const zMin = side === 1 ? 0.82 : -0.965;
    const zMax = side === 1 ? 0.965 : -0.82;
    bodyCarbon.addBox(-0.92, 0.98, 0.072, 0.135, zMin, zMax);
    const zOut = side === 1 ? 0.955 : -0.972;
    bodyBlue.addBox(-0.88, 0.92, 0.125, 0.162, zOut, zOut + 0.017);
    bodyGold.addBox(-0.88, 0.92, 0.162, 0.18, zOut, zOut + 0.017);
    // Aleta vertical trasera ante rueda posterior
    bodyCarbon.addBox(
      -0.96,
      -0.82,
      0.075,
      0.27,
      side === 1 ? 0.94 : -0.965,
      side === 1 ? 0.965 : -0.94,
    );
  }

  // Espejos retrovisores aerodinámicos redondeados en gota de agua (estilo Mustang GT3)
  for (const side of [-1, 1]) {
    // Brazo perfilado aerodinámico desde la puerta hacia afuera y arriba
    const stalkRings = [];
    for (let k = 0; k <= 4; k++) {
      const t = k / 4;
      const sx = lerp(0.5, 0.45, t);
      const sy = lerp(0.805, 0.895, t);
      const sz = side * lerp(0.835, 0.965, t);
      const rx = lerp(0.038, 0.026, t);
      const ry = lerp(0.016, 0.013, t);
      const ring = [];
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        ring.push([sx + Math.cos(a) * rx, sy + Math.sin(a) * ry, sz]);
      }
      stalkRings.push(ring);
    }
    bodyCarbon.addLoft(stalkRings, true, false);

    // Carcasa aerodinámica redondeada en gota de agua (loft elíptico de 16 segmentos, más ancha por delante y afilada hacia la punta exterior)
    const capStations = [
      // [tZ, xCenter, yCenter, rX, rY]
      [0.0, 0.455, 0.905, 0.022, 0.018],
      [0.18, 0.452, 0.912, 0.068, 0.046],
      [0.5, 0.436, 0.916, 0.078, 0.05],
      [0.8, 0.412, 0.914, 0.058, 0.04],
      [1.0, 0.392, 0.91, 0.012, 0.01],
    ];
    const zStart = side * 0.925;
    const zEnd = side * 1.115;
    const capRings = [];
    const M_SEGS = 16;
    for (const [tz, cx, cy, rx, ry] of capStations) {
      const z = lerp(zStart, zEnd, tz);
      const ring = [];
      for (let i = 0; i < M_SEGS; i++) {
        const a = (i / M_SEGS) * Math.PI * 2;
        // Perfil más afilado delante (+X) y plano atrás (-X) para alojar el cristal del espejo
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const dx = ca >= 0 ? ca * rx * 1.15 : ca * rx * 0.72;
        const dy = sa * ry;
        ring.push([cx + dx, cy + dy, z]);
      }
      capRings.push(ring);
    }
    // Invertimos orden en lado izquierdo para mantener normales hacia afuera
    bodyPearl.addLoft(
      side === 1 ? capRings : capRings.slice().reverse(),
      true,
      true,
    );

    // Tira fina de intermitente LED ámbar integrada en el borde delantero de la carcasa
    bodyIndicators.addTube(
      [0.515, 0.912, side * 0.975],
      [0.468, 0.912, side * 1.078],
      0.006,
      0.005,
      8,
    );

    // Cristal de espejo ovalado empotrado en la cara trasera (-X)
    const glassZ0 = side * 0.955;
    const glassZ1 = side * 1.085;
    const gRings = [];
    for (let k = 0; k <= 4; k++) {
      const u = k / 4;
      const z = lerp(glassZ0, glassZ1, u);
      const x = lerp(0.402, 0.372, u);
      const halfH =
        Math.sin(clamp(u * 0.85 + 0.08, 0.08, 0.92) * Math.PI) * 0.036;
      gRings.push([
        [x - 0.004, 0.914 - halfH, z],
        [x - 0.004, 0.914 + halfH, z],
      ]);
    }
    bodyMirrorGlass.addGrid(gRings, side === -1);
  }
}

// ---- 8. INTERIOR GT3 COMPLETO (visible en cámara cockpit y a través de cristales) ----
{
  // Bañera de habitáculo oscura
  bodyInterior.addBox(-0.95, 0.82, 0.1, 0.15, -0.72, 0.72);
  // Mamparo trasero del habitáculo
  bodyInterior.addBox(-0.98, -0.9, 0.14, 0.84, -0.7, 0.7);
  // Túnel central de transmisión en carbono + reposapiés/footbox de carbono ante el piloto
  bodyInterior.addBox(-0.9, 0.78, 0.14, 0.42, -0.14, 0.14);
  bodyCarbon.addBox(-0.28, 0.64, 0.42, 0.455, -0.13, 0.13);
  // Footbox / bandeja de talones de carbono del piloto (como en la foto)
  bodyCarbon.addBox(0.14, 0.66, 0.145, 0.205, -0.58, -0.17);
  bodyCarbon.addBox(0.14, 0.66, 0.15, 0.34, -0.6, -0.56);
  bodyCarbon.addBox(0.14, 0.66, 0.15, 0.34, -0.19, -0.15);

  // Salpicadero GT3 de carbono de ancho completo (con labio aerodinámico esculpido)
  bodyInterior.addBox(0.42, 0.84, 0.56, 0.77, -0.7, 0.7);
  bodyCarbon.addBox(0.36, 0.82, 0.73, 0.79, -0.71, 0.71);
  // Cortacorrientes / tirador rojo de emergencia en la barra izquierda junto al pilar A
  bodyCarbon.addTube([0.36, 0.74, -0.61], [0.32, 0.74, -0.6], 0.018, 0.016, 10);
  taillights.addTube([0.33, 0.74, -0.6], [0.31, 0.74, -0.6], 0.011, 0.011, 10);
  taillights.addBox(0.315, 0.33, 0.66, 0.73, -0.618, -0.604);

  // ---- TRIPLE PANTALLA DIGITAL GT3 TRAS EL VOLANTE DE MARIPOSA ----
  // 1) Pantalla auxiliar izquierda (tiempos / RPM)
  bodyCarbon.addBox(0.41, 0.45, 0.79, 0.875, -0.6, -0.5);
  bodyInterior.addBox(0.404, 0.415, 0.798, 0.862, -0.592, -0.508);
  for (let k = 0; k < 5; k++) {
    const lz = lerp(-0.585, -0.515, k / 4);
    (k < 3 ? wheelAccentGold : taillights).addBox(
      0.402,
      0.412,
      0.864,
      0.871,
      lz - 0.005,
      lz + 0.005,
    );
  }
  // 2) Pantalla principal central Bosch/MoTeC GT3 con barra superior de LEDs de cambio
  bodyCarbon.addBox(0.39, 0.44, 0.78, 0.9, -0.485, -0.285);
  wheelAccentGold.addBox(0.385, 0.394, 0.792, 0.88, -0.474, -0.296); // Pantalla telemetría iluminada
  bodyInterior.addBox(0.383, 0.388, 0.8, 0.872, -0.466, -0.304); // Contraste interior
  headlights.addBox(0.381, 0.385, 0.822, 0.862, -0.415, -0.355); // Indicador marcha + velocidad central
  bodyIndicators.addBox(0.381, 0.385, 0.83, 0.865, -0.46, -0.422); // Bloque presiones neumáticos izq.
  wheelAccentGold.addBox(0.381, 0.385, 0.83, 0.865, -0.348, -0.31); // Bloque tiempos der.
  // Barra superior de 9 LEDs de revoluciones
  for (let k = 0; k < 9; k++) {
    const lz = lerp(-0.465, -0.305, k / 8);
    const ledPrim =
      k < 3 ? wheelAccentGold : k < 6 ? bodyIndicators : taillights;
    ledPrim.addBox(0.384, 0.393, 0.884, 0.893, lz - 0.006, lz + 0.006);
  }
  // 3) Pantalla derecha (retrovisor digital de cámara trasera)
  bodyCarbon.addBox(0.42, 0.465, 0.805, 0.915, -0.265, -0.095);
  bodyMirrorGlass.addBox(0.414, 0.424, 0.815, 0.905, -0.255, -0.105);

  // ---- CONSOLA / SWITCHBOARD CENTRAL DE CARBONO ORIENTADA AL PILOTO ----
  {
    const SB_X = 0.315;
    const SB_Y = 0.605;
    const SB_Z = 0.015;
    const YAW = 0.26; // Girada ~15° hacia el piloto
    const PITCH = 0.14; // Inclinada ligeramente hacia arriba
    const cY = Math.cos(YAW),
      sY = Math.sin(YAW);
    const cP = Math.cos(PITCH),
      sP = Math.sin(PITCH);
    function sbPt(lx, ly, lz) {
      const x1 = lx * cP + ly * sP;
      const y1 = -lx * sP + ly * cP;
      const z1 = lz;
      return [SB_X + x1 * cY - z1 * sY, SB_Y + y1, SB_Z + x1 * sY + z1 * cY];
    }
    function sbBox(prim, x0, x1, y0, y1, z0, z1) {
      const p000 = sbPt(x0, y0, z0),
        p100 = sbPt(x1, y0, z0);
      const p010 = sbPt(x0, y1, z0),
        p110 = sbPt(x1, y1, z0);
      const p001 = sbPt(x0, y0, z1),
        p101 = sbPt(x1, y0, z1);
      const p011 = sbPt(x0, y1, z1),
        p111 = sbPt(x1, y1, z1);
      prim.addQuadAuto(p000, p001, p011, p010, true);
      prim.addQuadAuto(p100, p110, p111, p101, true);
      prim.addQuadAuto(p010, p011, p111, p110, true);
      prim.addQuadAuto(p000, p100, p101, p001, true);
      prim.addQuadAuto(p001, p101, p111, p011, true);
      prim.addQuadAuto(p000, p010, p110, p100, true);
    }

    // Caja biselada de carbono del switchboard (26 x 28 cm)
    sbBox(bodyCarbon, -0.025, 0.045, -0.145, 0.145, -0.135, 0.135);
    sbBox(bodyInterior, -0.028, -0.022, -0.125, 0.125, -0.115, 0.115);

    // Matriz de membrana 4x3 a la izquierda del switchboard
    sbBox(bodyCarbon, -0.032, -0.026, -0.025, 0.105, -0.105, -0.025);
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 3; c++) {
        const by = lerp(0.088, -0.008, r / 3);
        const bz = lerp(-0.092, -0.038, c / 2);
        sbBox(
          bodyMetal,
          -0.035,
          -0.031,
          by - 0.008,
          by + 0.008,
          bz - 0.008,
          bz + 0.008,
        );
      }
    }

    // Botones luminosos de competición a la derecha: FUEL (azul/verde), HAZ (rojo), FIRE (botón rojo grande), OPT, REV, CLUTCH
    const swButtons = [
      [0.055, 0.005, wheelAccentGold, 0.01], // FUEL
      [0.055, 0.048, taillights, 0.01], // HAZ
      [0.055, 0.095, taillights, 0.016], // FIRE (emergencia grande rojo)
      [0.005, 0.005, wheelAccentGold, 0.01], // OPT
      [0.005, 0.048, bodyIndicators, 0.01], // REV
      [0.005, 0.095, bodyIndicators, 0.01], // CLUTCH RESET
    ];
    for (const [by, bz, primB, rad] of swButtons) {
      bodyCarbon.addTube(
        sbPt(-0.027, by, bz),
        sbPt(-0.034, by, bz),
        rad + 0.004,
        rad + 0.003,
        12,
      );
      primB.addTube(
        sbPt(-0.033, by, bz),
        sbPt(-0.042, by, bz),
        rad,
        rad * 0.92,
        12,
      );
    }

    // Fila inferior de 3 selectores rotativos grandes: ABS (amarillo), AP Brake Bias (rojo/oscuro), RADIO (amarillo)
    const sbDials = [
      [-0.075, -0.068, bodyIndicators, 0.024], // ABS
      [-0.075, 0.002, taillights, 0.018], // AP Brake Bias
      [-0.075, 0.072, bodyIndicators, 0.024], // RADIO
    ];
    for (const [dy, dz, primD, rad] of sbDials) {
      primD.addTube(
        sbPt(-0.027, dy, dz),
        sbPt(-0.04, dy, dz),
        rad,
        rad * 0.94,
        16,
      );
      bodyCarbon.addTube(
        sbPt(-0.038, dy, dz),
        sbPt(-0.048, dy, dz),
        rad * 0.55,
        rad * 0.48,
        12,
      );
    }
  }

  // ---- TOBERAS CILÍNDRICAS DE VENTILACIÓN CON ARO CROMADO + TUBO FLEXIBLE + EXTINTOR FIA ----
  // Tobera superior derecha sobre el salpicadero orientada al piloto
  bodyCarbon.addTube(
    [0.42, 0.78, 0.14],
    [0.32, 0.85, 0.17],
    0.042,
    0.048,
    16,
    false,
  );
  bodyMetal.addTube(
    [0.33, 0.842, 0.168],
    [0.312, 0.856, 0.174],
    0.052,
    0.05,
    18,
    false,
  );
  // Tobera inferior derecha de refrigeración del piloto + manguera corrugada + extintor FIA
  bodyCarbon.addTube(
    [0.42, 0.5, 0.25],
    [0.22, 0.47, 0.27],
    0.044,
    0.048,
    16,
    false,
  );
  bodyMetal.addTube(
    [0.23, 0.472, 0.268],
    [0.21, 0.468, 0.272],
    0.052,
    0.05,
    18,
    false,
  );
  bodyGold.addTube([0.1, 0.24, 0.36], [0.34, 0.42, 0.26], 0.03, 0.032, 12); // Conducto flexible de aire
  bodyCarbon.addTube([0.08, 0.22, 0.24], [0.36, 0.22, 0.32], 0.056, 0.056, 14); // Botella extintor FIA suelo copiloto
  bodyMetal.addTube([0.35, 0.22, 0.32], [0.4, 0.23, 0.33], 0.022, 0.018, 10); // Válvula extintor

  // Limpiaparabrisas único central de competición (visible al fondo del parabrisas)
  bodyCarbon.addTube([0.84, 0.82, -0.02], [0.52, 1.13, -0.08], 0.008, 0.007, 6);

  // Dos asientos baquet Sparco ADV XT (FIA 8862-2009) monocasco de carbono (piloto z=-0.38, copiloto z=+0.38)
  for (const sz of [-0.38, 0.38]) {
    // 1) Raíles de suelo y soportes laterales reforzados FIA 8862-2009 (aluminio/titanio)
    for (const side of [-1, 1]) {
      const zBr = sz + side * 0.215;
      bodyMetal.addBox(-0.52, 0.04, 0.145, 0.175, zBr - 0.018, zBr + 0.018); // Raíl suelo
      bodyMetal.addBox(-0.48, -0.02, 0.17, 0.285, zBr - 0.008, zBr + 0.008); // Escuadra lateral FIA
      // Pernos de fijación laterales
      bodyGold.addTube(
        [-0.4, 0.245, zBr - side * 0.01],
        [-0.4, 0.245, zBr + side * 0.014],
        0.01,
        0.01,
        8,
      );
      bodyGold.addTube(
        [-0.1, 0.245, zBr - side * 0.01],
        [-0.1, 0.245, zBr + side * 0.014],
        0.01,
        0.01,
        8,
      );
    }

    // 2) Carcasa monocasco envolvente en carbono autoclave (perfil continuo base -> espalda -> cabecero)
    // Secciones a lo largo de la espina del asiento: [xSpine, ySpine, halfW, sideWrapX, sideLiftY]
    const spine = [
      [0.1, 0.255, 0.225, 0.0, 0.075], // Borde delantero bajo muslos
      [-0.14, 0.205, 0.232, 0.0, 0.135], // Centro banqueta (orejas de muslo altas)
      [-0.44, 0.185, 0.23, 0.05, 0.165], // Cadera / unión respaldo
      [-0.51, 0.34, 0.235, 0.16, 0.02], // Zona lumbar (contención lateral costillas)
      [-0.57, 0.54, 0.242, 0.17, 0.015], // Zona dorsal / costillas
      [-0.63, 0.72, 0.258, 0.14, 0.01], // Aletas anchas de hombros
      [-0.66, 0.84, 0.185, 0.18, 0.005], // Transición cuello -> halo cabeza
      [-0.69, 1.015, 0.165, 0.16, 0.0], // Corona superior cabecero ADV XT
    ];

    // Construimos la carcasa exterior e interior en carbono con perfil en U envolvente
    const shellOuter = [];
    const shellInner = [];
    const N_PROF = 10;
    for (let i = 0; i < spine.length; i++) {
      const [xs, ys, hw, wrapX, liftY] = spine[i];
      const rowOut = [];
      const rowIn = [];
      for (let j = 0; j <= N_PROF; j++) {
        const s = lerp(-1, 1, j / N_PROF); // -1 borde izq., 0 centro, +1 borde der.
        const a = Math.abs(s);
        const edge = Math.pow(a, 2.2);
        const z = sz + s * hw;
        const x = xs + edge * wrapX;
        const y = ys + edge * liftY;
        // Espesor real de 2.2 cm del monocasco de carbono 8862-2009
        const isBase = i <= 2;
        const dx = isBase ? 0 : -0.022;
        const dy = isBase ? -0.022 : 0;
        const dz = s * 0.012;
        rowOut.push([x + dx, y + dy, z + dz]);
        rowIn.push([x, y, z]);
      }
      shellOuter.push(rowOut);
      shellInner.push(rowIn);
    }
    bodyCarbon.addGrid(shellOuter, true);
    bodyCarbon.addGrid(shellInner, false);

    // Nervaduras estructurales FIA 8862-2009 en la espalda de carbono (muy visibles desde la luna trasera)
    for (const rz of [-0.1, 0.1]) {
      bodyCarbon.addTube(
        [-0.5, 0.28, sz + rz],
        [-0.68, 0.94, sz + rz * 0.75],
        0.018,
        0.015,
        8,
      );
    }
    // Placa dorada de homologación FIA 8862-2009 / logotipo en la espalda del carbono
    bodyGold.addBox(-0.675, -0.648, 0.77, 0.815, sz - 0.065, sz + 0.065);

    // 3) Orejeras HANS envolventes de contención de cabeza (firma inconfundible del Sparco ADV XT)
    for (const side of [-1, 1]) {
      const zShell = sz + side * 0.195;
      const zPad = sz + side * 0.172;
      // Carcasa lateral de carbono proyectada hacia adelante cubriendo el casco
      const haloRings = [
        [
          [-0.67, 0.8, zShell - side * 0.014],
          [-0.67, 0.8, zShell + side * 0.014],
          [-0.68, 1.005, zShell + side * 0.012],
          [-0.68, 1.005, zShell - side * 0.012],
        ],
        [
          [-0.5, 0.81, zShell - side * 0.014],
          [-0.5, 0.81, zShell + side * 0.014],
          [-0.52, 1.0, zShell + side * 0.012],
          [-0.52, 1.0, zShell - side * 0.012],
        ],
        [
          [-0.36, 0.835, zShell - side * 0.01],
          [-0.36, 0.835, zShell + side * 0.01],
          [-0.41, 0.965, zShell + side * 0.008],
          [-0.41, 0.965, zShell - side * 0.008],
        ],
      ];
      bodyCarbon.addLoft(haloRings, true, true);
      // Espuma interior absorbente de energía en las orejeras
      bodyInterior.addBox(
        -0.62,
        -0.4,
        0.825,
        0.965,
        Math.min(zPad, zShell),
        Math.max(zPad, zShell),
      );
      // Ribete superior dorado sutil en el halo ADV XT
      bodyGold.addTube(
        [-0.67, 1.005, zShell],
        [-0.42, 0.965, zShell],
        0.007,
        0.006,
        6,
      );
    }

    // 4) Cojines ergonómicos segmentados de alcántara (partidos bajo muslos + lumbar + dorsal + cabecero)
    // Cojín bajo muslo izquierdo y derecho (separados al frente para apoyo independiente de piernas)
    for (const side of [-1, 1]) {
      bodyInterior.addBox(
        -0.18,
        0.08,
        0.225,
        0.275,
        sz + side * 0.015,
        sz + side * 0.165,
      );
    }
    // Cojín principal de asiento (cadera)
    bodyInterior.addBox(-0.44, -0.17, 0.205, 0.255, sz - 0.175, sz + 0.175);
    // Cojín lumbar
    bodyInterior.addBox(-0.51, -0.44, 0.28, 0.48, sz - 0.165, sz + 0.165);
    // Cojín dorsal superior
    bodyInterior.addBox(-0.58, -0.51, 0.5, 0.7, sz - 0.175, sz + 0.175);
    // Cojín de reposacabezas
    bodyInterior.addBox(-0.66, -0.6, 0.83, 0.985, sz - 0.135, sz + 0.135);

    // 5) Dos ojales pasacinturón superiores en hombros (marcos FIA HANS)
    for (const side of [-1, 1]) {
      const zSlot = sz + side * 0.105;
      bodyGold.addBox(
        -0.645,
        -0.61,
        0.725,
        0.785,
        zSlot - 0.045,
        zSlot + 0.045,
      );
      bodyCarbon.addBox(
        -0.648,
        -0.605,
        0.735,
        0.775,
        zSlot - 0.036,
        zSlot + 0.036,
      );
    }

    // 6) Arneses de 6 puntos en Azul Real pasando por los ojales hasta la hebilla rotativa dorada
    for (const side of [-1, 1]) {
      const zSh = sz + side * 0.105;
      // Tramo trasero desde la barra de arneses de la jaula hasta el ojal del asiento
      bodyHarnesses.addTube(
        [-0.68, 0.68, zSh],
        [-0.63, 0.755, zSh],
        0.018,
        0.018,
        6,
      );
      // Tramo frontal bajando en V sobre el pecho hacia la hebilla central
      bodyHarnesses.addTube(
        [-0.6, 0.75, zSh],
        [-0.36, 0.34, sz + side * 0.035],
        0.022,
        0.02,
        6,
      );
      // Cincha abdominal lateral
      bodyHarnesses.addTube(
        [-0.42, 0.27, sz + side * 0.2],
        [-0.36, 0.33, sz + side * 0.04],
        0.018,
        0.018,
        6,
      );
    }
    // Hebilla rotativa FIA central dorada
    bodyGold.addTube([-0.37, 0.33, sz], [-0.32, 0.35, sz], 0.036, 0.036, 12);
  }

  // Columna de dirección y volante GT3 de mariposa (estilo oficial Mustang GT3, lado izquierdo z=-0.38)
  {
    const SW_X = 0.165;
    const SW_Y = 0.695;
    const SW_Z = -0.38;
    const TILT = 0.24; // ~14° inclinado hacia el piloto
    const cT = Math.cos(TILT);
    const sT = Math.sin(TILT);
    // Transforma coordenadas locales del volante (lx: +adelante/-piloto, ly: +arriba, lz: +der/-izq)
    function swPt(lx, ly, lz) {
      return [SW_X + lx * cT + ly * sT, SW_Y - lx * sT + ly * cT, SW_Z + lz];
    }
    function swBox(prim, x0, x1, y0, y1, z0, z1) {
      const p000 = swPt(x0, y0, z0),
        p100 = swPt(x1, y0, z0);
      const p010 = swPt(x0, y1, z0),
        p110 = swPt(x1, y1, z0);
      const p001 = swPt(x0, y0, z1),
        p101 = swPt(x1, y0, z1);
      const p011 = swPt(x0, y1, z1),
        p111 = swPt(x1, y1, z1);
      prim.addQuadAuto(p000, p001, p011, p010, true); // Cara piloto (-lx)
      prim.addQuadAuto(p100, p110, p111, p101, true); // Cara delantera (+lx)
      prim.addQuadAuto(p010, p011, p111, p110, true); // Arriba
      prim.addQuadAuto(p000, p100, p101, p001, true); // Abajo
      prim.addQuadAuto(p001, p101, p111, p011, true); // Derecha
      prim.addQuadAuto(p000, p010, p110, p100, true); // Izquierda
    }

    // Columna de dirección y quick-release de aluminio/titanio
    bodyMetal.addTube([0.46, 0.64, SW_Z], swPt(0.025, 0, 0), 0.022, 0.024, 12);
    bodyCarbon.addTube(swPt(0.008, 0, 0), swPt(0.052, 0, 0), 0.038, 0.036, 14);
    bodyGold.addTube(swPt(0.036, 0, 0), swPt(0.048, 0, 0), 0.041, 0.041, 14);

    // 1) Placa central de carbono en mariposa (escote superior en V + arco inferior)
    swBox(bodyCarbon, -0.014, 0.014, -0.068, 0.062, -0.082, 0.082);
    // Puente superior empotrado "GT3" (entre las dos alas superiores)
    swBox(bodyInterior, -0.017, 0.012, 0.048, 0.068, -0.048, 0.048);
    swBox(bodyGold, -0.019, -0.016, 0.055, 0.061, -0.024, 0.024);

    // 2) Alas superiores e inferiores inclinadas + empuñaduras ergonómicas de mariposa con hueco abierto y gancho de pulgar
    for (const side of [-1, 1]) {
      const sZ = side;
      // Cuerno superior inclinado hacia afuera (aloja los 3 botones superiores)
      const hornTop = [
        [
          swPt(-0.014, 0.045, sZ * 0.068),
          swPt(0.014, 0.045, sZ * 0.068),
          swPt(0.014, 0.072, sZ * 0.078),
          swPt(-0.014, 0.072, sZ * 0.078),
        ],
        [
          swPt(-0.014, 0.066, sZ * 0.138),
          swPt(0.014, 0.066, sZ * 0.138),
          swPt(0.014, 0.092, sZ * 0.122),
          swPt(-0.014, 0.092, sZ * 0.122),
        ],
      ];
      bodyCarbon.addLoft(
        side === 1 ? hornTop : hornTop.slice().reverse(),
        true,
        true,
      );

      // Cuerno inferior inclinado hacia afuera (cierra el aro por abajo)
      const hornBot = [
        [
          swPt(-0.014, -0.068, sZ * 0.068),
          swPt(0.014, -0.068, sZ * 0.068),
          swPt(0.014, -0.044, sZ * 0.076),
          swPt(-0.014, -0.044, sZ * 0.076),
        ],
        [
          swPt(-0.014, -0.088, sZ * 0.124),
          swPt(0.014, -0.088, sZ * 0.124),
          swPt(0.014, -0.062, sZ * 0.138),
          swPt(-0.014, -0.062, sZ * 0.138),
        ],
      ];
      bodyCarbon.addLoft(
        side === 1 ? hornBot : hornBot.slice().reverse(),
        true,
        true,
      );

      // Empuñadura ergonómica curva de goma/alcántara con hueco abierto real y apoyo para pulgar
      const gripPts = [
        [0.072, 0.132, 0.016],
        [0.042, 0.15, 0.019],
        [0.005, 0.156, 0.02],
        [-0.036, 0.15, 0.019],
        [-0.072, 0.13, 0.016],
      ];
      for (let k = 0; k < gripPts.length - 1; k++) {
        const [yA, zA, rA] = gripPts[k];
        const [yB, zB, rB] = gripPts[k + 1];
        bodyInterior.addTube(
          swPt(-0.002, yA, sZ * zA),
          swPt(-0.002, yB, sZ * zB),
          rA,
          rB,
          12,
        );
      }
      // Gancho interior ergonómico de apoyo para el pulgar
      bodyInterior.addTube(
        swPt(-0.002, 0.002, sZ * 0.145),
        swPt(-0.004, 0.008, sZ * 0.118),
        0.014,
        0.01,
        10,
      );

      // 3 botones redondos iluminados en cada ala superior (FLASH/RAD/ST a izq., -/+/PIT a der.)
      const topBtns = [
        [0.076, 0.124, side === -1 ? wheelAccentGold : bodyIndicators],
        [0.068, 0.105, side === -1 ? headlights : wheelAccentGold],
        [0.058, 0.086, side === -1 ? taillights : headlights],
      ];
      for (const [by, bz, primBtn] of topBtns) {
        bodyCarbon.addTube(
          swPt(-0.014, by, sZ * bz),
          swPt(-0.02, by, sZ * bz),
          0.0095,
          0.009,
          10,
        );
        primBtn.addTube(
          swPt(-0.019, by, sZ * bz),
          swPt(-0.023, by, sZ * bz),
          0.0068,
          0.0065,
          10,
        );
      }

      // Columna vertical interior de botones (encoder + 2 botones iluminados por lado: DRK/EC MAN y FCY/N)
      bodyInterior.addTube(
        swPt(-0.014, 0.012, sZ * 0.074),
        swPt(-0.024, 0.012, sZ * 0.074),
        0.007,
        0.006,
        8,
      );
      const colBtns = [
        [-0.014, 0.074, side === -1 ? wheelAccentGold : bodyGold],
        [-0.042, 0.074, side === -1 ? bodyIndicators : headlights],
      ];
      for (const [by, bz, primBtn] of colBtns) {
        bodyCarbon.addTube(
          swPt(-0.014, by, sZ * bz),
          swPt(-0.02, by, sZ * bz),
          0.0095,
          0.009,
          10,
        );
        primBtn.addTube(
          swPt(-0.019, by, sZ * bz),
          swPt(-0.023, by, sZ * bz),
          0.0068,
          0.0065,
          10,
        );
      }

      // Levas magnéticas de cambio de carbono + levas inferiores de embrague tras el volante
      swBox(bodyCarbon, 0.022, 0.032, 0.005, 0.055, sZ * 0.072, sZ * 0.125);
      swBox(bodyGold, 0.024, 0.034, -0.048, -0.012, sZ * 0.068, sZ * 0.112);
    }

    // 3) Tres diales rotativos centrales en triángulo (icono del volante oficial Mustang GT3)
    const dials = [
      [0.018, -0.032, wheelAccentGold], // Dial superior izq. (aro azul iluminado)
      [0.018, 0.032, headlights], // Dial superior der. (aro blanco/plata iluminado)
      [-0.034, 0.0, bodyIndicators], // Dial inferior central (aro multicolor/ámbar)
    ];
    for (const [dy, dz, ringPrim] of dials) {
      // Aro iluminado empotrado
      ringPrim.addTube(
        swPt(-0.013, dy, dz),
        swPt(-0.018, dy, dz),
        0.019,
        0.018,
        16,
      );
      // Base interior oscura del dial
      bodyCarbon.addTube(
        swPt(-0.016, dy, dz),
        swPt(-0.022, dy, dz),
        0.014,
        0.013,
        14,
      );
      // Pomo selector rotativo central sobresaliendo hacia el piloto
      swBox(
        bodyInterior,
        -0.031,
        -0.018,
        dy - 0.011,
        dy + 0.011,
        dz - 0.004,
        dz + 0.004,
      );
    }
  }

  // Pedales de aluminio en el hueco del piloto
  for (const pz of [-0.48, -0.38, -0.28]) {
    bodyMetal.addBox(0.68, 0.71, 0.18, 0.32, pz - 0.028, pz + 0.028);
  }

  // Jaula antivuelco FIA de titanio (habitáculo + jaula trasera completa en maletero bajo la luna fastback)
  for (const side of [-1, 1]) {
    const zR = side * 0.54;
    // Arco principal
    bodyMetal.addTube(
      [-0.68, 0.2, zR],
      [-0.68, 1.15, side * 0.5],
      0.022,
      0.022,
      10,
    );
    // Barra lateral de techo hacia pilar A
    bodyMetal.addTube(
      [-0.68, 1.15, side * 0.5],
      [0.36, 1.12, side * 0.52],
      0.02,
      0.02,
      10,
    );
    bodyMetal.addTube(
      [0.36, 1.12, side * 0.52],
      [0.76, 0.42, side * 0.64],
      0.02,
      0.02,
      10,
    );
    // Tirante trasero principal desde el arco superior hasta las torretas del maletero (muy visible por la luna trasera)
    bodyMetal.addTube(
      [-0.68, 1.14, side * 0.47],
      [-1.46, 0.73, side * 0.48],
      0.022,
      0.022,
      10,
    );
    // Refuerzo inferior desde la barra de arneses hacia las torretas traseras
    bodyMetal.addTube(
      [-0.68, 0.68, side * 0.49],
      [-1.46, 0.73, side * 0.48],
      0.018,
      0.018,
      10,
    );
    // Base y copela dorada de torreta de suspensión trasera en el maletero
    bodyCarbon.addBox(
      -1.54,
      -1.38,
      0.52,
      0.72,
      side * 0.48 - 0.075,
      side * 0.48 + 0.075,
    );
    bodyGold.addTube(
      [-1.46, 0.72, side * 0.48],
      [-1.46, 0.755, side * 0.48],
      0.045,
      0.042,
      12,
    );
  }
  // Barra transversal del arco principal y cruz en X completa en el arco principal
  bodyMetal.addTube([-0.68, 1.15, -0.5], [-0.68, 1.15, 0.5], 0.022, 0.022, 10);
  bodyMetal.addTube([-0.68, 0.68, -0.52], [-0.68, 0.68, 0.52], 0.02, 0.02, 10);
  bodyMetal.addTube(
    [-0.68, 1.14, -0.48],
    [-0.68, 0.22, 0.52],
    0.018,
    0.018,
    10,
  );
  bodyMetal.addTube(
    [-0.68, 1.14, 0.48],
    [-0.68, 0.22, -0.52],
    0.018,
    0.018,
    10,
  );

  // Cruz en X trasera en el maletero (visible a través de la luna fastback, estilo GT3)
  bodyMetal.addTube([-0.7, 1.12, -0.46], [-1.46, 0.74, 0.47], 0.021, 0.021, 10);
  bodyMetal.addTube([-0.7, 1.12, 0.46], [-1.46, 0.74, -0.47], 0.021, 0.021, 10);
  // Nudo/cartela central dorada en el cruce de la X trasera
  bodyGold.addBox(-1.11, -1.05, 0.905, 0.955, -0.045, 0.045);
  // Bandeja interior del maletero + paredes laterales + pasos de rueda interiores cerrados (ocultan las 4 ruedas desde dentro)
  bodyMetal.addTube([-1.46, 0.74, -0.5], [-1.46, 0.74, 0.5], 0.02, 0.02, 10);
  bodyInterior.addBox(-1.68, -0.92, 0.48, 0.54, -0.64, 0.64);
  // Mamparo trasero del maletero (cierra la parte posterior del maletero bajo la luna)
  bodyInterior.addBox(-1.72, -1.64, 0.48, 0.9, -0.66, 0.66);

  for (const side of [-1, 1]) {
    // Paneles laterales interiores del maletero (separan el maletero de los pasos de rueda traseros)
    const zIn = side * 0.58;
    const zOut = side * 0.65;
    bodyInterior.addBox(
      -1.7,
      -0.9,
      0.48,
      0.92,
      Math.min(zIn, zOut),
      Math.max(zIn, zOut),
    );

    // Paso de rueda interior trasero abovedado (cubre por completo el neumático trasero desde cualquier ángulo)
    const tubR = 0.41;
    const tubRings = [];
    for (let k = 0; k <= 12; k++) {
      const a = (k / 12) * Math.PI;
      const rx = -1.28 + Math.cos(a) * tubR;
      const ry = 0.37 + Math.sin(a) * tubR;
      tubRings.push([
        [rx, ry, side * 0.58],
        [rx, ry, side * 0.92],
      ]);
    }
    bodyInterior.addGrid(tubRings, side === -1);
    bodyInterior.addGrid(tubRings, side === 1);

    // Paneles interiores de puerta + mamparos de pasos de rueda delanteros (ocultan las ruedas delanteras desde el habitáculo)
    const zDoorIn = side * 0.71;
    const zDoorOut = side * 0.76;
    bodyInterior.addBox(
      -0.92,
      0.86,
      0.14,
      0.8,
      Math.min(zDoorIn, zDoorOut),
      Math.max(zDoorIn, zDoorOut),
    );
    // Cortafuegos delantero + cierre interior de pasos de rueda delanteros
    bodyInterior.addBox(0.8, 0.88, 0.12, 0.78, -0.76, 0.76);
    bodyInterior.addBox(
      0.86,
      1.76,
      0.14,
      0.72,
      Math.min(side * 0.58, side * 0.63),
      Math.max(side * 0.58, side * 0.63),
    );
  }

  // Retrovisor interior
  bodyCarbon.addBox(0.28, 0.33, 1.07, 1.13, -0.09, 0.09);
  bodyMirrorGlass.addBox(0.274, 0.282, 1.075, 1.125, -0.085, 0.085);
}

// ---- 9. RUEDA CANÓNICA GT3 FORJADA EN Y CENTRADA EN (0, 0, 0) (estilo competición con letras amarillas en flanco) ----
{
  const rOut = WHEEL_R;
  const rRim = 0.244;
  const halfW = 0.142;
  const SEGS = 36;

  // 9a. Neumático slick GT3 perfilado con hombro redondeado
  const tireRings = [];
  const profile = [
    [rRim, -halfW * 0.92],
    [rOut * 0.975, -halfW],
    [rOut, -halfW * 0.72],
    [rOut, halfW * 0.72],
    [rOut * 0.975, halfW],
    [rRim, halfW * 0.92],
  ];
  for (const [rp, dz] of profile) {
    const ring = [];
    for (let i = 0; i < SEGS; i++) {
      const a = (i / SEGS) * Math.PI * 2;
      ring.push([Math.cos(a) * rp, Math.sin(a) * rp, dz]);
    }
    tireRings.push(ring);
  }
  wheelTire.addLoft(tireRings, true, false);

  // 9b. Llanta forjada antracita GT3 (barril abierto + 6 radios dobles en Y enlazados en panal + aro rojo + tuerca azul)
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

  // Buje central oscuro + aro rojo anodizado monotuerca + tuerca hexagonal azul real (en ambas caras)
  wheelRim.addTube([0, 0, -0.072], [0, 0, 0.072], 0.078, 0.078, 20);
  for (const faceSign of [-1, 1]) {
    const zHub = faceSign * 0.068;
    const zMid = faceSign * 0.095;
    const zFace = faceSign * (halfW * 0.8);

    // Aro rojo anodizado alrededor de la tuerca central
    wheelAccentRed.addTube(
      [0, 0, zHub],
      [0, 0, zHub + faceSign * 0.016],
      0.064,
      0.06,
      20,
    );
    // Tuerca central azul real anodizada
    wheelAccentBlue.addTube(
      [0, 0, zHub + faceSign * 0.012],
      [0, 0, zHub + faceSign * 0.036],
      0.036,
      0.031,
      6,
    );

    // 6 radios principales que se bifurcan en Y y se conectan en arco perimetral (malla GT3 de la foto)
    const N_Y = 6;
    for (let k = 0; k < N_Y; k++) {
      const a = (k / N_Y) * Math.PI * 2;
      const ca = Math.cos(a),
        sa = Math.sin(a);
      const r0 = 0.062;
      const rSplit = 0.132;
      const rOuter = rRim - 0.014;
      // Tronco interior cóncavo
      wheelRim.addTube(
        [ca * r0, sa * r0, zHub],
        [ca * rSplit, sa * rSplit, zMid],
        0.014,
        0.012,
        8,
      );
      // Dos brazos en Y hacia el aro exterior
      const aL = a - 0.255;
      const aR = a + 0.255;
      wheelRim.addTube(
        [ca * rSplit, sa * rSplit, zMid],
        [Math.cos(aL) * rOuter, Math.sin(aL) * rOuter, zFace],
        0.011,
        0.01,
        8,
      );
      wheelRim.addTube(
        [ca * rSplit, sa * rSplit, zMid],
        [Math.cos(aR) * rOuter, Math.sin(aR) * rOuter, zFace],
        0.011,
        0.01,
        8,
      );
      // Puente interior en U entre ramas vecinas (forma de pétalo/panal característica de la llanta)
      const aNextL = ((k + 1) / N_Y) * Math.PI * 2 - 0.255;
      const rBridge = 0.19;
      wheelRim.addTube(
        [
          Math.cos(aR) * rBridge,
          Math.sin(aR) * rBridge,
          lerp(zMid, zFace, 0.6),
        ],
        [
          Math.cos(aNextL) * rBridge,
          Math.sin(aNextL) * rBridge,
          lerp(zMid, zFace, 0.6),
        ],
        0.009,
        0.009,
        6,
      );
    }

    // Arco rojo de identificación en un sector del labio exterior de la llanta (como a las 7h en la foto)
    const arcSegs = 8;
    const arcRings = [];
    for (let i = 0; i <= arcSegs; i++) {
      const a = lerp(Math.PI * 1.12, Math.PI * 1.38, i / arcSegs);
      const ca = Math.cos(a),
        sa = Math.sin(a);
      const r1 = rRim * 0.895,
        r2 = rRim * 0.985;
      const zA = faceSign * (halfW * 0.86);
      const zB = faceSign * (halfW * 0.91);
      arcRings.push([
        [ca * r1, sa * r1, zA],
        [ca * r2, sa * r2, zA],
        [ca * r2, sa * r2, zB],
        [ca * r1, sa * r1, zB],
      ]);
    }
    wheelAccentRed.addLoft(
      faceSign === 1 ? arcRings : arcRings.slice().reverse(),
      true,
      true,
    );

    // Letras amarillas curvadas en el flanco del neumático: "MY LORD" arriba y "SPECIAL GT3" abajo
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
      P: [
        [0, 0, 0, 1],
        [0, 1, 0.9, 1],
        [0.9, 1, 0.9, 0.5],
        [0.9, 0.5, 0, 0.5],
      ],
      E: [
        [1, 1, 0, 1],
        [0, 1, 0, 0],
        [0, 0, 1, 0],
        [0, 0.5, 0.8, 0.5],
      ],
      C: [
        [1, 1, 0, 1],
        [0, 1, 0, 0],
        [0, 0, 1, 0],
      ],
      I: [[0.5, 0, 0.5, 1]],
      A: [
        [0, 0, 0.5, 1],
        [0.5, 1, 1, 0],
        [0.2, 0.4, 0.8, 0.4],
      ],
      G: [
        [1, 1, 0, 1],
        [0, 1, 0, 0],
        [0, 0, 1, 0],
        [1, 0, 1, 0.48],
        [1, 0.48, 0.55, 0.48],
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
      const rBot = 0.272;
      const rTop = 0.304;
      const zText = faceSign * (halfW * 0.985);
      const n = text.length;
      const charAng = spanAngle / Math.max(1, n);
      for (let ci = 0; ci < n; ci++) {
        const ch = text[ci];
        const strokes = GLYPHS[ch];
        if (!strokes) continue;
        // Orientación legible desde fuera según cara izquierda/derecha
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
            0.0038,
            0.0038,
            6,
          );
        }
      }
    }
    drawTireText("MY LORD", Math.PI * 0.5, 1.05, false);
    drawTireText("SPECIAL GT3", -Math.PI * 0.5, 1.45, true);
  }

  // 9c. Disco de freno carbocerámico centrado en (0, 0, 0)
  const discR = 0.205;
  const discRings = [];
  for (const dz of [-0.016, 0.016]) {
    const ring = [];
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      ring.push([Math.cos(a) * discR, Math.sin(a) * discR, dz]);
    }
    discRings.push(ring);
  }
  wheelBrakeDisc.addLoft(discRings, true, true);
}

// 9d. 4 Pinzas de freno doradas estáticas en los 4 bujes (compensan RIDE_HEIGHT_DROP en Y)
for (const h of HUBS) {
  const calRings = [];
  const a0 = h.front ? Math.PI * 0.5 - 0.45 : -0.45;
  const a1 = h.front ? Math.PI * 0.5 + 0.45 : 0.45;
  for (let i = 0; i <= 6; i++) {
    const a = lerp(a0, a1, i / 6);
    const ca = Math.cos(a),
      sa = Math.sin(a);
    const rIn = 0.165,
      rOutC = 0.23;
    const zHalf = 0.04;
    const cy = h.y + 0.035;
    calRings.push([
      [h.x + ca * rIn, cy + sa * rIn, h.z - zHalf],
      [h.x + ca * rIn, cy + sa * rIn, h.z + zHalf],
      [h.x + ca * rOutC, cy + sa * rOutC, h.z + zHalf * 0.85],
      [h.x + ca * rOutC, cy + sa * rOutC, h.z - zHalf * 0.85],
    ]);
  }
  bodyCalipersGold.addLoft(calRings, true, true);
}

// ---- Empaquetado GLB 2.0 ----
const parts = [
  { name: "body_chassis", prim: bodyPearl, matIdx: 0 },
  { name: "body_livery_blue", prim: bodyBlue, matIdx: 1 },
  { name: "body_livery_gold", prim: bodyGold, matIdx: 2 },
  { name: "body_aero_carbon", prim: bodyCarbon, matIdx: 3 },
  { name: "glass_cabin", prim: glassCab, matIdx: 4 },
  { name: "body_headlights", prim: headlights, matIdx: 5 },
  { name: "body_taillights", prim: taillights, matIdx: 6 },
  { name: "wheel_tire", prim: wheelTire, matIdx: 7 },
  { name: "wheel_rim", prim: wheelRim, matIdx: 8 },
  { name: "wheel_brake_disc", prim: wheelBrakeDisc, matIdx: 9 },
  { name: "body_interior", prim: bodyInterior, matIdx: 10 },
  { name: "body_harnesses", prim: bodyHarnesses, matIdx: 11 },
  { name: "body_rollcage_metal", prim: bodyMetal, matIdx: 12 },
  { name: "body_calipers_gold", prim: bodyCalipersGold, matIdx: 13 },
  { name: "body_mirror_glass", prim: bodyMirrorGlass, matIdx: 14 },
  { name: "body_wheel_accents", prim: wheelAccentGold, matIdx: 15 },
  { name: "body_indicators", prim: bodyIndicators, matIdx: 16 },
  { name: "wheel_accent_red", prim: wheelAccentRed, matIdx: 17 },
  { name: "wheel_accent_blue", prim: wheelAccentBlue, matIdx: 18 },
  { name: "wheel_sidewall_yellow", prim: wheelSidewallYellow, matIdx: 19 },
];

const materials = [
  {
    name: "paint_pearl_white",
    pbrMetallicRoughness: {
      baseColorFactor: [0.95, 0.96, 0.98, 1.0],
      metallicFactor: 0.22,
      roughnessFactor: 0.16,
    },
  },
  {
    name: "paint_royal_blue",
    pbrMetallicRoughness: {
      baseColorFactor: [0.065, 0.22, 0.66, 1.0],
      metallicFactor: 0.36,
      roughnessFactor: 0.18,
    },
  },
  {
    name: "accent_champagne_gold",
    pbrMetallicRoughness: {
      baseColorFactor: [0.85, 0.68, 0.28, 1.0],
      metallicFactor: 0.78,
      roughnessFactor: 0.24,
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
      baseColorFactor: [0.04, 0.07, 0.14, 0.14],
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
    name: "taillight_bar",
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
    name: "rim_forged_anthracite",
    pbrMetallicRoughness: {
      baseColorFactor: [0.24, 0.25, 0.28, 1.0],
      metallicFactor: 0.85,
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
    name: "harness_royal_blue",
    pbrMetallicRoughness: {
      baseColorFactor: [0.08, 0.26, 0.76, 1.0],
      metallicFactor: 0.06,
      roughnessFactor: 0.52,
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
    name: "caliper_royal_gold",
    pbrMetallicRoughness: {
      baseColorFactor: [0.9, 0.72, 0.22, 1.0],
      metallicFactor: 0.55,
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
    name: "wheel_led_gold",
    pbrMetallicRoughness: {
      baseColorFactor: [0.12, 0.45, 0.96, 1.0],
      metallicFactor: 0.15,
      roughnessFactor: 0.22,
    },
    emissiveFactor: [0.12, 0.45, 0.95],
  },
  {
    name: "indicator_amber",
    pbrMetallicRoughness: {
      baseColorFactor: [1.0, 0.58, 0.06, 1.0],
      metallicFactor: 0.05,
      roughnessFactor: 0.14,
    },
    emissiveFactor: [0.95, 0.5, 0.04],
  },
  {
    name: "wheel_anodized_red",
    pbrMetallicRoughness: {
      baseColorFactor: [0.86, 0.08, 0.08, 1.0],
      metallicFactor: 0.55,
      roughnessFactor: 0.24,
    },
  },
  {
    name: "wheel_anodized_blue",
    pbrMetallicRoughness: {
      baseColorFactor: [0.08, 0.32, 0.88, 1.0],
      metallicFactor: 0.6,
      roughnessFactor: 0.22,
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

// Rebaje de suspensión GT3 (-3,5 cm en carrocería/interior/aero)
const RIDE_HEIGHT_DROP = 0.035;
for (const part of parts) {
  if (/^wheel_/i.test(part.name)) continue;
  const pos = part.prim.pos;
  for (let i = 1; i < pos.length; i += 3) pos[i] -= RIDE_HEIGHT_DROP;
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
    generator: "Carreras Scratch Car Builder - My Lord",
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
  "models/cars/models/my_lord_the_special_one_part01.glb",
);
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, glb);
console.log(
  `GLB generado: ${outPath} (${(glb.length / 1024).toFixed(1)} KB, ${meshes.length} mallas)`,
);
