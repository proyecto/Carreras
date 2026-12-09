"use strict";
/**
 * Genera desde cero el modelo 3D GLB 2.0 del Munich Sports — Nachtfalke GT3 R
 * (`models/cars/models/munich_sports_nachtfalke_gt3_r_part01.glb`).
 *
 * Réplica procedural 100% PBR sin texturas ni publicidades del Porsche 911 (992) GT3 R (2023):
 *   - Largo:   4,76 m (X: -2.38 .. +2.38)
 *   - Ancho:   2,05 m (Z: -1.025 .. +1.025 widebody GT3 R)
 *   - Alto:    1,224 m techo / 1,248 m alerón swan-neck
 *   - Batalla: 2,516 m (Eje delantero X=+1.301, eje trasero X=-1.215)
 *   - Exterior: Negro Jet Black metálico con laca clearcoat + aerodinámica en fibra de carbono
 *     (aletas delanteras "torpedo" icónicas 911 con branquias GT3 R, faros ovalados inclinados
 *     con firma Matrix LED de 4 puntos y lente estriada, doble salida S-duct en capó, splitter
 *     con tirantes metálicos, doble canard, silueta fastback flyline 911, barra trasera continua
 *     LED 992 de lado a lado, difusor Venturi de 6 aletas, doble escape central de titanio y
 *     alerón trasero cuello de cisne / swan-neck). Neumáticos slick limpios sin logotipos.
 *   - Interior abierto de alta fidelidad en Beige (Cuero Nappa Luxor Beige + Alcántara Cream Beige
 *     + contraste Mocha/Saddle Tan): 2 baquets FIA con carcasa de carbono y acolchado acanalado
 *     beige, arneses de 6 puntos, salpicadero escalonado 992 bicolor con cronómetro Sport Chrono,
 *     pantalla digital DDU 10.3", volante mariposa GT3 R con levas magnéticas y encoders, consola
 *     central inclinada con botonera retroiluminada, cambio secuencial, freno de mano, pedalera
 *     CNC de aluminio, paneles de puerta acolchados, jaula FIA y motor bóxer Flat-6 4.2L trasero
 *     visible a través de la luneta fastback.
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
          cz = 0;
        let ax = 0,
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

  /** Guardabarros interior cilíndrico suave cerrando el paso de rueda */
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

// ---- Contenedores de geometría por material PBR (0 texturas, 0 publicidades) ----
const bodyBlack = new PrimBuilder(); // 0: Pintura Negro Jet Black Metálico (clearcoat alto brillo)
const bodyCarbon = new PrimBuilder(); // 1: Fibra de carbono vista twill 2x2
const bodyTrimDark = new PrimBuilder(); // 2: Negro satinado técnico (gomas, pasos rueda, juntas)
const glassCabin = new PrimBuilder(); // 3: Cristales habitáculo y luneta fastback
const glassHeadlight = new PrimBuilder(); // 4: Lentes transparentes estriadas de faros ovalados 992
const headlights = new PrimBuilder(); // 5: Firma Matrix LED 4 puntos + DRL
const taillights = new PrimBuilder(); // 6: Barra LED continua trasera 992 + luz lluvia FIA
const interiorBeige = new PrimBuilder(); // 7: Cuero Nappa Luxor/Mojave Beige
const interiorCream = new PrimBuilder(); // 8: Alcántara Cream/Champagne Beige + costuras
const interiorMocha = new PrimBuilder(); // 9: Cuero Saddle/Mocha Tan oscuro (visera antirreflejos, alfombras, arneses)
const bodyMetal = new PrimBuilder(); // 10: Aluminio CNC / Titanio cepillado (jaula, escapes, motor, pedales)
const cockpitLeds = new PrimBuilder(); // 11: Displays digitales DDU y testigos retroiluminados
const bodyGold = new PrimBuilder(); // 12: Oro Champán PCCB (pinzas freno, aguja Sport Chrono, encoders)
const bodyMirrorGlass = new PrimBuilder(); // 13: Espejos retrovisores físicos (exterior + interior)
const wheelTire = new PrimBuilder(); // 14: Neumático slick limpio sin marcas
const wheelRim = new PrimBuilder(); // 15: Llanta forjada center-lock 992 GT3 R (10 brazos en Y)
const wheelBrakeDisc = new PrimBuilder(); // 16: Disco de freno carbocerámico PCCB perforado/ranurado

// ---- Parámetros anatómicos exactos Porsche 911 (992) GT3 R (2023) ----
const X_REAR = -2.30; // Paragolpes trasero (el difusor/alerón llega a -2.42)
const X_FRONT = 2.32; // Punta redondeada del morro (el splitter llega a +2.39)
const WHEEL_R = 0.345;
const RIDE_DROP = 0.024;
const XF_HUB = 1.301;
const XR_HUB = -1.215;
const HUBS = [
  { x: XF_HUB, y: WHEEL_R, z: -0.841, front: true, side: -1 },
  { x: XF_HUB, y: WHEEL_R, z: 0.841, front: true, side: 1 },
  { x: XR_HUB, y: WHEEL_R, z: -0.835, front: false, side: -1 },
  { x: XR_HUB, y: WHEEL_R, z: 0.835, front: false, side: 1 },
];

// Curva C1 continua de semiancho 992 GT3 R: esquinas redondeadas Porsche 911 delante y detrás + caderas widebody 1.026 m
const HW_CURVE = [
  [-2.30, 0.735],
  [-2.20, 0.865],
  [-2.02, 0.968],
  [-1.65, 1.020],
  [-1.215, 1.026], // Paso de rueda trasero widebody GT3 R
  [-0.72, 1.002],
  [-0.18, 0.958], // Cintura de puerta esculpida
  [0.48, 0.964],
  [0.95, 1.006],
  [1.301, 1.020], // Paso de rueda delantero widebody GT3 R
  [1.62, 0.996],
  [1.90, 0.928],
  [2.12, 0.815],
  [2.25, 0.685],
  [2.32, 0.545],
];

function hwAt(x) {
  return evalCurve(HW_CURVE, x);
}

// Línea de hombro/cintura lateral (caderas traseras 911 + guardabarros "torpedo" delanteros cayendo a morro bajo Porsche)
function beltYAt(x) {
  if (x <= 0.82) {
    const pts = [
      [-2.30, 0.765], // Cola ducktail integrada 992
      [-1.98, 0.830],
      [-1.52, 0.892], // Caderas musculosas sobre rueda trasera
      [-1.15, 0.898],
      [-0.65, 0.872],
      [-0.05, 0.850],
      [0.50, 0.842],
      [0.82, 0.846], // Base del pilar A / parabrisas
    ];
    return evalCurve(pts, x);
  }
  const t = clamp((x - 0.82) / (X_FRONT - 0.82), 0, 1);
  // Aleta delantera "torpedo" Porsche 911: alta sobre la rueda (x=1.30..1.70) y cae baja y afilada hacia el labio del morro (0.34 m)
  const baseDrop = 0.846 - 0.505 * Math.pow(t, 2.05);
  const torpedoCrest = 0.064 * Math.exp(-Math.pow((x - 1.44) / 0.40, 2));
  return baseDrop + torpedoCrest;
}

// Desplazamiento lateral exacto en la coronación superior (v = 1) del flanco para soldadura a 0.000 mm
const SIDE_TOP_TUMBLE = Math.sin(Math.PI * 0.86) * 0.040 - 0.086;
function topEdgeZ(x) {
  return hwAt(x) + SIDE_TOP_TUMBLE;
}

// Perfil lateral exacto del flanco para cualquier (x, v ∈ [0,1])
function flankZAbs(x, v) {
  const hw = hwAt(x);
  // Entalladura aerodinámica GT3 R detrás del paso de rueda delantero y canal ascendente hacia la cadera trasera
  const behindFrontWheel =
    -0.048 *
    smoothstep(0.62, 0.84, x) *
    (1 - smoothstep(0.94, 1.08, x)) *
    Math.sin(clamp(v * 1.25, 0, 1) * Math.PI);
  const doorSculpt =
    -0.036 *
    Math.sin(smoothstep(-0.78, 0.76, x) * Math.PI) *
    Math.sin(v * Math.PI * 0.92);
  const rearHaunchSwage =
    0.022 *
    smoothstep(-1.72, -1.22, x) *
    (1 - smoothstep(-0.85, -0.45, x)) *
    smoothstep(0.35, 0.88, v);
  const tumble =
    Math.sin(v * Math.PI * 0.86) * 0.040 - (1 - v) * (1 - v) * 0.042;
  const topRoll = v > 0.64 ? -0.086 * Math.pow((v - 0.64) / 0.36, 1.8) : 0;
  // A v=1: behindFrontWheel(v=1)≈-0.014 solo en x=0.84..0.94, anulémoslo en v->1 para soldadura matemática perfecta
  const weldFade = 1 - smoothstep(0.86, 1.0, v);
  return (
    hw +
    (behindFrontWheel + doorSculpt + rearHaunchSwage) * weldFade +
    tumble +
    topRoll
  );
}

// Doble salida S-Duct / radiador hundida en el capó delantero del 992 GT3 R (x = 1.26 .. 1.66, dos bocas simétricas)
function hoodNostrilDepth(x, z) {
  if (x < 1.22 || x > 1.70) return 0;
  const az = Math.abs(z);
  // Dos conductos gemelos separados por un nervio central pintado en negro (z = ±0.045 .. ±0.31)
  const tx = smoothstep(1.22, 1.34, x) * (1 - smoothstep(1.56, 1.70, x));
  const tz = smoothstep(0.032, 0.075, az) * (1 - smoothstep(0.26, 0.33, az));
  const ramp = lerp(0.45, 1.0, clamp((x - 1.22) / 0.46, 0, 1));
  return -0.052 * tx * tz * ramp;
}

// Superficie icónica del morro 911 (992): capó central hundido flanqueado por los dos cañones/aletas redondas "torpedo"
function hoodSurfaceY(x, z) {
  const yE = beltYAt(x);
  const ze = Math.max(0.06, topEdgeZ(x));
  const zn = clamp(Math.abs(z) / ze, 0, 1);
  const tFront = clamp((x - 0.82) / (X_FRONT - 0.82), 0, 1);

  // Valle central característico del capó Porsche 911 (zn < 0.58) + cresta redonda del guardabarros torpedo (zn ≈ 0.78)
  // En zn = 1 vale exactamente 0 para soldarse a 0.000 mm con beltYAt(x)!
  const fenderBarrel =
    0.044 *
    Math.sin(Math.pow(zn, 1.35) * Math.PI) *
    smoothstep(0.42, 0.72, zn) *
    Math.sin(clamp(tFront * 1.12, 0, 1) * Math.PI);
  const centerHoodValley =
    -0.062 *
    Math.pow(1 - smoothstep(0.0, 0.66, zn), 1.35) *
    Math.sin(Math.pow(tFront, 0.75) * Math.PI * 0.92);
  // Sutil nervio central longitudinal Porsche en z=0
  const centerCrease =
    0.005 *
    (1 - smoothstep(0.0, 0.06, zn)) *
    smoothstep(0.95, 1.25, x) *
    (1 - smoothstep(2.05, 2.25, x));

  return yE + fenderBarrel + centerHoodValley + centerCrease + hoodNostrilDepth(x, z);
}

// Silueta fastback "Flyline" del techo Porsche 911 (992)
const ROOF_X_FRONT = 0.34;
const ROOF_X_REAR = -0.46;
function roofYCenter(x) {
  // Cima suave en X = -0.12 (Y = 1.246 pre-drop -> 1.222 m final)
  return 1.246 - 0.14 * Math.pow(x + 0.12, 2);
}
function roofYEdge(x) {
  return roofYCenter(x) - 0.032;
}
function roofZEdge(x) {
  // Cabina 911 ligeramente estrechada hacia atrás (lágrima Porsche)
  return 0.585 - 0.035 * clamp((-0.10 - x) / 0.5, -0.5, 1.2);
}

// Recorte circular exacto de pasos de rueda (3.3 cm de holgura radial respecto al neumático)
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
// 1. FLANCOS ESCULPIDOS WIDEBODY 992 GT3 R + ALETINES + FALDONES DE CARBONO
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
      const yFloor =
        x < -1.82
          ? lerp(0.095, 0.23, (-1.82 - x) / ( -1.82 - X_REAR))
          : x > 1.92
            ? lerp(0.095, 0.125, (x - 1.92) / (X_FRONT - 1.92))
            : 0.095;
      const yBot = Math.max(yFloor, wheelArchCutY(x, hw));
      const row = [];
      for (let j = 0; j <= NV; j++) {
        const v = j / NV;
        const y = lerp(yBot, yBelt, v);
        row.push([x, y, side * flankZAbs(x, v)]);
      }
      grid.push(row);
    }
    bodyBlack.addGrid(grid, side === -1);

    // Guardabarros interiores oscuros (sellan 100% los 4 pasos de rueda sin ver el vacío)
    bodyTrimDark.addWheelWellLiner(
      XF_HUB,
      WHEEL_R + RIDE_DROP,
      WHEEL_R + 0.032,
      0.56,
      0.99,
      side,
      32,
    );
    bodyTrimDark.addWheelWellLiner(
      XR_HUB,
      WHEEL_R + RIDE_DROP,
      WHEEL_R + 0.032,
      0.54,
      1.00,
      side,
      32,
    );

    // Talonera aerodinámica lateral de carbono GT3 R + aleta vertical delante de la rueda trasera
    const skirtRings = [];
    for (let ix = 0; ix <= 12; ix++) {
      const sx = lerp(-0.83, 0.90, ix / 12);
      const zIn = side * 0.84;
      const zOut = side * (hwAt(sx) + 0.018);
      const ring = [
        [sx, 0.082, zIn],
        [sx, 0.082, zOut],
        [sx, 0.106, zOut],
        [sx, 0.120, side * (hwAt(sx) - 0.008)],
        [sx, 0.120, zIn],
      ];
      skirtRings.push(side > 0 ? ring : ring.slice().reverse());
    }
    bodyCarbon.addLoft(skirtRings, true, true);

    // Aleta vertical aerodinámica de carbono delante del arco trasero (rasgo 992 GT3 R)
    const finPoly = [
      [-0.84, 0.084],
      [-0.70, 0.084],
      [-0.78, 0.245],
      [-0.85, 0.265],
    ];
    const zFinIn = side * (hwAt(-0.80) - 0.004);
    const zFinOut = side * (hwAt(-0.80) + 0.016);
    bodyCarbon.addLoft(
      [
        finPoly.map(([fx, fy]) => [fx, fy, Math.min(zFinIn, zFinOut)]),
        finPoly.map(([fx, fy]) => [fx, fy, Math.max(zFinIn, zFinOut)]),
      ],
      true,
      true,
    );

    // Extractor vertical de carbono detrás del paso de rueda delantero (x = 0.82 .. 0.93)
    bodyCarbon.addBox(
      0.83,
      0.91,
      0.16,
      0.56,
      side * (hwAt(0.87) - 0.065),
      side * (hwAt(0.87) - 0.022),
    );
    for (const ly of [0.24, 0.34, 0.44]) {
      bodyCarbon.addBox(
        0.81,
        0.92,
        ly - 0.006,
        ly + 0.006,
        side * (hwAt(0.87) - 0.06),
        side * (hwAt(0.87) - 0.005),
      );
    }

    // Líneas finas de junta de puerta 992 + manilla enrasada Porsche 992
    const seamPtsF = [];
    for (let k = 0; k <= 6; k++) {
      const v = k / 6;
      const sx = 0.75;
      const yBot = Math.max(0.095, wheelArchCutY(sx, hwAt(sx)));
      seamPtsF.push([
        sx,
        lerp(yBot + 0.02, beltYAt(sx) - 0.01, v),
        side * (flankZAbs(sx, v) + 0.0025),
      ]);
    }
    bodyTrimDark.addCurvedPipe(seamPtsF, 0.003, 0.003, 6, 1);

    const seamPtsR = [];
    for (let k = 0; k <= 6; k++) {
      const v = k / 6;
      const sx = lerp(-0.42, -0.34, v);
      const yBot = 0.115;
      seamPtsR.push([
        sx,
        lerp(yBot, beltYAt(sx) - 0.01, v),
        side * (flankZAbs(sx, v) + 0.0025),
      ]);
    }
    bodyTrimDark.addCurvedPipe(seamPtsR, 0.003, 0.003, 6, 1);

    // Manilla eléctrica enrasada del 992 (en Negro Jet Black con cavidad oscura inferior)
    const hx0 = -0.26,
      hx1 = -0.09;
    const hzSurf = flankZAbs(-0.175, 0.72);
    bodyTrimDark.addBox(
      hx0,
      hx1,
      0.642,
      0.674,
      side * (hzSurf - 0.012),
      side * (hzSurf + 0.003),
    );
    bodyBlack.addBox(
      hx0 + 0.008,
      hx1 - 0.008,
      0.654,
      0.676,
      side * (hzSurf - 0.004),
      side * (hzSurf + 0.007),
    );
  }
}

// ============================================================================
// 2. CAPÓ HUNDIDO 911 + ALETAS "TORPEDO" CON BRANQUIAS GT3 R + FAROS OVALADOS 992 MATRIX LED
// ============================================================================
{
  const NX = 52;
  const NZ = 46;
  const xStart = 0.82;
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
  bodyBlack.addGrid(hoodGrid, true);

  // Juntas del capó delantero estilo Porsche 911 (maletero frontal rectangular redondeado entre las dos aletas)
  for (const side of [-1, 1]) {
    const seamHood = [];
    for (let k = 0; k <= 10; k++) {
      const t = k / 10;
      const sx = lerp(0.88, 2.04, t);
      const sz = side * lerp(0.54, 0.41, Math.pow(t, 1.1));
      seamHood.push([sx, hoodSurfaceY(sx, sz) + 0.0025, sz]);
    }
    bodyTrimDark.addCurvedPipe(seamHood, 0.0028, 0.0028, 6, 1);

    // Cierres rápidos de capó empotrados de competición
    const lx = 1.94,
      lz = side * 0.34;
    const ly = hoodSurfaceY(lx, lz);
    bodyCarbon.addBox(lx - 0.026, lx + 0.022, ly - 0.002, ly + 0.005, lz - 0.014, lz + 0.014);
    bodyMetal.addBox(lx - 0.014, lx + 0.012, ly + 0.002, ly + 0.007, lz - 0.006, lz + 0.006);
  }
  const frontHoodSeam = [];
  for (let k = 0; k <= 10; k++) {
    const sz = lerp(-0.41, 0.41, k / 10);
    const sx = 2.04 + (1 - (sz / 0.41) ** 2) * 0.045;
    frontHoodSeam.push([sx, hoodSurfaceY(sx, sz) + 0.0025, sz]);
  }
  bodyTrimDark.addCurvedPipe(frontHoodSeam, 0.0028, 0.0028, 6, 1);

  // Bocas de extracción gemelas S-Duct en fibra de carbono del capó 992 GT3 R + divisores aerodinámicos
  for (const side of [-1, 1]) {
    const ventFloor = [];
    for (let ix = 0; ix <= 8; ix++) {
      const u = ix / 8;
      const vx = lerp(1.27, 1.63, u);
      const zIn = side * 0.055;
      const zOut = side * lerp(0.295, 0.245, u);
      const zA = Math.min(zIn, zOut);
      const zB = Math.max(zIn, zOut);
      const row = [];
      for (let iz = 0; iz <= 6; iz++) {
        const vz = lerp(zA, zB, iz / 6);
        row.push([vx, hoodSurfaceY(vx, vz) + 0.002, vz]);
      }
      ventFloor.push(row);
    }
    bodyCarbon.addGrid(ventFloor, true);

    // 3 lamas guía horizontales/inclinadas de carbono dentro de cada boca S-duct
    for (const lx of [1.36, 1.47, 1.57]) {
      const zA = Math.min(side * 0.06, side * 0.26);
      const zB = Math.max(side * 0.06, side * 0.26);
      const yBase = hoodSurfaceY(lx, side * 0.16);
      const vane = [
        [
          [lx - 0.022, yBase + 0.001, zA],
          [lx - 0.022, yBase + 0.001, zB],
        ],
        [
          [lx + 0.018, yBase + 0.022, zA],
          [lx + 0.018, yBase + 0.022, zB],
        ],
      ];
      bodyCarbon.addGrid(vane, false);
    }

    // Labio perimetral fino en carbono enmarcando cada boca S-duct
    const perim = [
      [1.26, side * 0.052],
      [1.64, side * 0.052],
      [1.64, side * 0.25],
      [1.26, side * 0.30],
      [1.26, side * 0.052],
    ].map(([px, pz]) => [px, hoodSurfaceY(px, pz) + 0.005, pz]);
    bodyCarbon.addCurvedPipe(perim, 0.007, 0.007, 8, 1);

    // BRANQUIAS DE EXTRACCIÓN DENTADAS EN CARBONO SOBRE LAS ALETAS DELANTERAS (rasgo puro 992 GT3 R)
    // Ubicadas encima de la rueda delantera: x = 1.14 .. 1.48, z = ±0.69 .. ±0.83
    const louverBase = [];
    for (let ix = 0; ix <= 8; ix++) {
      const lx = lerp(1.13, 1.49, ix / 8);
      const zA = Math.min(side * 0.68, side * 0.82);
      const zB = Math.max(side * 0.68, side * 0.82);
      louverBase.push([
        [lx, hoodSurfaceY(lx, zA) + 0.002, zA],
        [lx, hoodSurfaceY(lx, zB) + 0.002, zB],
      ]);
    }
    bodyTrimDark.addGrid(louverBase, true);

    for (let k = 0; k < 6; k++) {
      const lx = lerp(1.16, 1.46, k / 5);
      const zA = Math.min(side * 0.685, side * 0.815);
      const zB = Math.max(side * 0.685, side * 0.815);
      const yA = hoodSurfaceY(lx, zA);
      const yB = hoodSurfaceY(lx, zB);
      const slat = [
        [
          [lx + 0.018, yA + 0.001, zA],
          [lx + 0.018, yB + 0.001, zB],
        ],
        [
          [lx - 0.014, yA + 0.016, zA],
          [lx - 0.014, yB + 0.016, zB],
        ],
      ];
      bodyCarbon.addGrid(slat, false);
    }

    // FAROS OVALADOS INCLINADOS PORSCHE 992 MATRIX LED CON FIRMA DE 4 PUNTOS Y LENTE ESTRIADA
    // Integrados sobre la caída del cañón torpedo: centro en x = 1.83, z = ±0.655
    const hlCx = 1.83;
    const hlCz = side * 0.655;
    const rx = 0.180; // Semieje longitudinal (alargado e inclinado siguiendo la aleta 911)
    const rz = 0.105; // Semieje transversal

    const housingGrid = [];
    const lensGrid = [];
    const NR = 8;
    const NA = 20;
    for (let ir = 0; ir <= NR; ir++) {
      const rFrac = ir / NR;
      const rowH = [];
      const rowL = [];
      for (let ia = 0; ia <= NA; ia++) {
        const ang = (ia / NA) * Math.PI * 2;
        const ca = Math.cos(ang),
          sa = Math.sin(ang);
        // Ligera rotación en planta hacia afuera para seguir el óvalo de la aleta 992
        const localX = ca * rx * rFrac;
        const localZ = sa * rz * rFrac;
        const wx = hlCx + localX - side * localZ * 0.18;
        const wz = hlCz + localZ + side * localX * 0.08;
        const ySurf = hoodSurfaceY(wx, wz);
        const dome = (1 - rFrac * rFrac) * 0.019;
        const bowl = (1 - rFrac * rFrac) * 0.012;
        rowH.push([wx, ySurf + 0.002 - bowl, wz]);
        rowL.push([wx, ySurf + 0.005 + dome, wz]);
      }
      housingGrid.push(rowH);
      lensGrid.push(rowL);
    }
    bodyTrimDark.addGrid(housingGrid, true);
    glassHeadlight.addGrid(lensGrid, true);

    // Aro exterior negro brillante / grafito biselado enmarcando el faro ovalado 992
    const bezelPts = [];
    for (let ia = 0; ia <= 24; ia++) {
      const ang = (ia / 24) * Math.PI * 2;
      const localX = Math.cos(ang) * rx * 1.01;
      const localZ = Math.sin(ang) * rz * 1.01;
      const wx = hlCx + localX - side * localZ * 0.18;
      const wz = hlCz + localZ + side * localX * 0.08;
      bezelPts.push([wx, hoodSurfaceY(wx, wz) + 0.0055, wz]);
    }
    bodyTrimDark.addCurvedPipe(bezelPts, 0.0065, 0.0065, 8, 0);

    // Proyector central Matrix LED + Firma inconfundible Porsche de 4 puntos DRL alrededor del proyector
    const pY = hoodSurfaceY(hlCx, hlCz) + 0.005;
    bodyMetal.addTube(
      [hlCx - 0.03, pY - 0.002, hlCz],
      [hlCx + 0.025, pY + 0.008, hlCz],
      0.036,
      0.032,
      16,
    );
    headlights.addSphere(hlCx + 0.022, pY + 0.008, hlCz, 0.025, 8, 12);

    // 4 puntos LED DRL horizontales dispuestos en trapecio Porsche 992
    for (const [dx, dz] of [
      [-0.055, -0.052],
      [-0.055, 0.052],
      [0.068, -0.044],
      [0.068, 0.044],
    ]) {
      const px = hlCx + dx;
      const pz = hlCz + side * dz;
      const py = hoodSurfaceY(px, pz) + 0.007;
      headlights.addTube(
        [px - 0.016, py + 0.002, pz - 0.011],
        [px + 0.016, py - 0.003, pz + 0.011],
        0.0072,
        0.0072,
        8,
      );
    }
  }
}

// ============================================================================
// 3. PARAGOLPES DELANTERO 992 GT3 R: TRIPLE TOMA DE RADIADOR, SPLITTER CARBONO CON TIRANTES Y DOBLE CANARD
// ============================================================================
{
  // Fascia frontal convexa redondeada estilo Porsche 911 (992) soldada exactamente al morro y aletas
  const frontFascia = [];
  const NFZ = 36;
  for (let iv = 0; iv <= 10; iv++) {
    const v = iv / 10;
    const row = [];
    for (let j = 0; j <= NFZ; j++) {
      const s = lerp(-1, 1, j / NFZ);
      const zeTop = topEdgeZ(X_FRONT);
      const zBot = flankZAbs(X_FRONT, 0);
      const z = s * lerp(zBot, zeTop, v);
      // Perfil convexo redondeado Porsche 911: sobresale suavemente en v≈0.72 y recoge hacia el splitter abajo
      const noseRound = Math.sin(Math.pow(v, 0.72) * Math.PI) * 0.072;
      const planCurve = (1 - s * s) * 0.085;
      const x = X_FRONT + planCurve * Math.sin(v * Math.PI * 0.85) + noseRound * (1 - 0.35 * s * s) - (1 - v) * 0.035;
      const yTop = hoodSurfaceY(X_FRONT, clamp(z, -zeTop, zeTop));
      const y = lerp(0.102, yTop, v);
      row.push([x, y, z]);
    }
    frontFascia.push(row);
  }
  bodyBlack.addGrid(frontFascia, false);

  // Gran boca frontal unificada de triple cámara 992 GT3 R empotrada limpiamente y sellada al 100%
  bodyTrimDark.addBox(X_FRONT - 0.16, X_FRONT - 0.025, 0.095, 0.295, -0.66, 0.66);
  const mouthGrid = [];
  for (let iv = 0; iv <= 5; iv++) {
    const v = iv / 5;
    const hwM = lerp(0.66, 0.60, v);
    const row = [];
    for (let iz = 0; iz <= 24; iz++) {
      const s = lerp(-1, 1, iz / 24);
      const z = s * hwM;
      const x = X_FRONT + (1 - s * s) * 0.045 - 0.012;
      const y = lerp(0.106, 0.276 - s * s * 0.018, v);
      row.push([x, y, z]);
    }
    mouthGrid.push(row);
  }
  bodyTrimDark.addGrid(mouthGrid, false);

  // Dos pilares divisorios pintados en Negro Jet Black separando la toma central de las dos laterales (diseño 992 GT3 R)
  for (const side of [-1, 1]) {
    const pz0 = side * 0.36;
    const pz1 = side * 0.43;
    const pillar = [
      [
        [X_FRONT + 0.01, 0.106, Math.min(pz0, pz1)],
        [X_FRONT + 0.01, 0.106, Math.max(pz0, pz1)],
      ],
      [
        [X_FRONT + 0.068, 0.195, Math.min(pz0, pz1)],
        [X_FRONT + 0.068, 0.195, Math.max(pz0, pz1)],
      ],
      [
        [X_FRONT + 0.052, 0.282, Math.min(pz0, pz1)],
        [X_FRONT + 0.052, 0.282, Math.max(pz0, pz1)],
      ],
    ];
    bodyBlack.addGrid(pillar, false);

    // Tira fina LED DRL horizontal 992 en la parte alta de cada boca lateral
    const zLedA = Math.min(side * 0.45, side * 0.63);
    const zLedB = Math.max(side * 0.45, side * 0.63);
    headlights.addTube(
      [X_FRONT + 0.048, 0.262, zLedA],
      [X_FRONT + 0.022, 0.258, zLedB],
      0.0055,
      0.0055,
      8,
    );
  }

  // Dos lamas horizontales internas de carbono dentro de la boca triple
  for (const ly of [0.165, 0.220]) {
    const slatPts = [];
    for (let iz = 0; iz <= 16; iz++) {
      const s = lerp(-1, 1, iz / 16);
      slatPts.push([X_FRONT + (1 - s * s) * 0.052 + 0.026, ly, s * 0.63]);
    }
    bodyCarbon.addCurvedPipe(slatPts, 0.0045, 0.0045, 6, 0);
  }

  // SPLITTER DELANTERO ANCHO EN FIBRA DE CARBONO + 2 TIRANTES METÁLICOS DISCRETOS
  const splitRings = [];
  for (let j = 0; j <= 34; j++) {
    const s = lerp(-1, 1, j / 34);
    const a = Math.abs(s);
    const z = s * 0.94;
    const xFront = X_FRONT + 0.125 - Math.pow(a, 1.95) * 0.29;
    const xBack = xFront - 0.28;
    splitRings.push([
      [xBack, 0.102, z],
      [xFront - 0.012, 0.100, z],
      [xFront, 0.091, z],
      [xFront - 0.010, 0.082, z],
      [xBack, 0.082, z],
    ]);
  }
  bodyCarbon.addLoft(splitRings, true, true);

  for (const side of [-1, 1]) {
    bodyMetal.addTube(
      [X_FRONT + 0.092, 0.098, side * 0.25],
      [X_FRONT + 0.052, 0.175, side * 0.25],
      0.0042,
      0.0042,
      8,
    );
  }

  // DOBLE CANARD (DIVE-PLANES) DE CARBONO CURVADO SIGUIENDO EL MORRO REDONDEADO 992 GT3 R
  for (const side of [-1, 1]) {
    for (const [yOff, xShift] of [
      [0.0, 0.0],
      [0.075, -0.045],
    ]) {
      const xF = 2.15 + xShift;
      const xB = 1.90 + xShift;
      const vF = clamp((0.18 + yOff - 0.10) / 0.45, 0, 1);
      const vB = clamp((0.25 + yOff - 0.10) / 0.55, 0, 1);
      const zInF = side * (flankZAbs(xF, vF) - 0.012);
      const zInB = side * (flankZAbs(xB, vB) - 0.012);
      const zOutF = side * (flankZAbs(xF, vF) + 0.068);
      const zOutB = side * (flankZAbs(xB, vB) + 0.075);
      const cA = [
        [xF, 0.178 + yOff, zInF],
        [xB, 0.248 + yOff, zInB],
        [xB, 0.259 + yOff, zInB],
        [xF, 0.188 + yOff, zInF],
      ];
      const cB = [
        [xF - 0.03, 0.190 + yOff, zOutF],
        [xB + 0.01, 0.266 + yOff, zOutB],
        [xB + 0.01, 0.276 + yOff, zOutB],
        [xF - 0.03, 0.200 + yOff, zOutF],
      ];
      bodyCarbon.addLoft(side === 1 ? [cA, cB] : [cB, cA], true, true);
    }
  }
}

// ============================================================================
// 4. SILUETA FASTBACK "FLYLINE" 911 (992): TECHO CON TRAMPILLA FIA, PARABRISAS, VENTANILLAS CURVAS Y LUNETA TRASERA
// ============================================================================
{
  const NX_ROOF = 18;
  function roofFrontX(zn) {
    return ROOF_X_FRONT + (1 - zn * zn) * 0.065;
  }

  // Panel del techo en Negro Jet Black
  {
    const grid = [];
    for (let i = 0; i <= NX_ROOF; i++) {
      const u = i / NX_ROOF;
      const row = [];
      for (let j = 0; j <= 14; j++) {
        const s = lerp(-1, 1, j / 14);
        const zn = Math.abs(s);
        const x = lerp(ROOF_X_REAR, roofFrontX(zn), u);
        const ze = roofZEdge(x);
        const z = s * ze;
        row.push([x, lerp(roofYCenter(x), roofYEdge(x), zn * zn), z]);
      }
      grid.push(row);
    }
    bodyBlack.addGrid(grid, true);

    // Junta rectangular redondeada de la trampilla de extracción FIA en el techo del 992 GT3 R
    const hatch = [
      [-0.28, -0.24],
      [0.14, -0.24],
      [0.14, 0.24],
      [-0.28, 0.24],
      [-0.28, -0.24],
    ].map(([hx, hz]) => {
      const zn = Math.abs(hz) / roofZEdge(hx);
      const hy = lerp(roofYCenter(hx), roofYEdge(hx), zn * zn) + 0.0025;
      return [hx, hy, hz];
    });
    bodyTrimDark.addCurvedPipe(hatch, 0.0028, 0.0028, 6, 1);

    // Pequeña aleta dorsal / antena GPS de techo en carbono
    bodyCarbon.addBox(-0.42, -0.30, roofYCenter(-0.36) - 0.005, roofYCenter(-0.36) + 0.032, -0.012, 0.012);
  }

  // Pilares A, B y largos montantes C Fastback 911 bajando suavemente hasta las caderas traseras
  for (const side of [-1, 1]) {
    // Pilar A aerodinámico en Negro Jet Black
    const pA = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      const x = lerp(0.84, ROOF_X_FRONT + 0.01, t);
      const y =
        lerp(beltYAt(0.84) - 0.005, roofYEdge(ROOF_X_FRONT) - 0.004, t) +
        Math.sin(t * Math.PI) * 0.026;
      const z = side * lerp(topEdgeZ(0.84) - 0.045, roofZEdge(ROOF_X_FRONT) - 0.008, t);
      const ring = [];
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2;
        ring.push([x + Math.cos(a) * 0.024, y + Math.sin(a) * 0.014, z + Math.sin(a) * 0.016]);
      }
      pA.push(ring);
    }
    bodyBlack.addLoft(pA, true, true);

    // Larguero lateral del techo sobre la ventanilla
    const railPts = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      const x = lerp(ROOF_X_REAR, ROOF_X_FRONT, t);
      railPts.push([x, roofYEdge(x) - 0.006, side * (roofZEdge(x) - 0.006)]);
    }
    bodyBlack.addCurvedPipe(railPts, 0.020, 0.020, 10, 1);

    // Fino pilar B negro satinado dividiendo ventanilla de puerta y cristal de custodia 911 (x = -0.32)
    const xbBot = -0.36,
      xbTop = -0.28;
    bodyTrimDark.addTube(
      [xbBot, beltYAt(xbBot) + 0.005, side * (topEdgeZ(xbBot) - 0.055)],
      [xbTop, roofYEdge(xbTop) - 0.015, side * (roofZEdge(xbTop) - 0.015)],
      0.014,
      0.012,
      8,
    );

    // Icónico pilar C / arco Fastback "Flyline" del 911 (x = ROOF_X_REAR .. -1.62) soldado al hombro trasero
    const cPillarGrid = [];
    const NC = 18;
    for (let i = 0; i <= NC; i++) {
      const t = i / NC;
      const x = lerp(ROOF_X_REAR, -1.62, t);
      // Curva convexa suave típica del perfil Porsche 911
      const yInner =
        lerp(roofYEdge(ROOF_X_REAR), 0.905, Math.pow(t, 0.92)) +
        Math.sin(t * Math.PI) * 0.032;
      const zInner = side * lerp(roofZEdge(ROOF_X_REAR) - 0.02, 0.54, Math.pow(t, 0.85));

      // Borde inferior del pilar C envuelve la punta redondeada de la ventanilla trasera de custodia (x = -0.46 .. -1.06)
      const qWin = t < 0.52 ? Math.sin((t / 0.52) * Math.PI) : 0;
      const yOuter =
        t < 0.52
          ? lerp(yInner - 0.04, beltYAt(x) + 0.10, qWin * 0.35)
          : beltYAt(x);
      // Soldamos siempre hasta beltYAt(x) / topEdgeZ(x) a partir de x = -1.06, y delante cerramos contra el marco superior de la ventanilla de custodia
      const yWeld = t < 0.52 ? lerp(roofYEdge(ROOF_X_REAR) - 0.02, beltYAt(-1.06), t / 0.52) + Math.sin((t / 0.52) * Math.PI) * 0.045 : beltYAt(x);
      const zWeld =
        side *
        (t < 0.52
          ? lerp(roofZEdge(ROOF_X_REAR) - 0.01, topEdgeZ(-1.06), Math.pow(t / 0.52, 0.85))
          : topEdgeZ(x));

      const row =
        side === 1
          ? [
              [x, yInner, zInner],
              [x, lerp(yInner, yWeld, 0.5) + 0.008, lerp(zInner, zWeld, 0.52)],
              [x, yWeld, zWeld],
            ]
          : [
              [x, yWeld, zWeld],
              [x, lerp(yInner, yWeld, 0.5) + 0.008, lerp(zInner, zWeld, 0.52)],
              [x, yInner, zInner],
            ];
      cPillarGrid.push(row);
    }
    bodyBlack.addGrid(cPillarGrid, true);

    // Panel triangular bajo la esquina trasera de la ventanilla de custodia cerrando hasta beltYAt(x) (x = -1.08 .. -0.46)
    const rearSail = [];
    for (let i = 0; i <= 8; i++) {
      const u = i / 8;
      const x = lerp(-0.46, -1.08, u);
      const yBot = beltYAt(x);
      const zBot = side * topEdgeZ(x);
      // Sube solo en la cola para crear la punta redondeada icónica de la ventanilla lateral Porsche 911!
      const yWindowBottom = lerp(yBot, yBot + 0.065, Math.pow(u, 2.2));
      const zWindowBottom = side * lerp(topEdgeZ(x) - 0.048, topEdgeZ(-1.06), Math.pow(u, 1.5));
      rearSail.push(
        side === 1
          ? [
              [x, yWindowBottom, zWindowBottom],
              [x, yBot, zBot],
            ]
          : [
              [x, yBot, zBot],
              [x, yWindowBottom, zWindowBottom],
            ],
      );
    }
    bodyBlack.addGrid(rearSail, true);
  }

  // PARABRISAS CURVO ENVOLVENTE 992 + LIMPIAPARABRISAS CENTRAL VERTICAL GT3
  {
    const wsGrid = [];
    for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      const hw = lerp(roofZEdge(ROOF_X_FRONT) - 0.008, topEdgeZ(0.84) - 0.048, t);
      const row = [];
      for (let j = 0; j <= 18; j++) {
        const s = lerp(-1, 1, j / 18);
        const s2 = s * s;
        const xTop = roofFrontX(Math.abs(s));
        const xBot = 0.84 + (1 - s2) * 0.14;
        const x = lerp(xTop, xBot, t);
        const yTopC = roofYCenter(xTop) - 0.005;
        const yBotC = beltYAt(0.84) + 0.012;
        const yC = lerp(yTopC, yBotC, t) + Math.sin(t * Math.PI) * 0.025;
        const yDrop = s2 * lerp(0.030, 0.022, t);
        row.push([x, yC - yDrop, s * hw]);
      }
      wsGrid.push(row);
    }
    glassCabin.addGrid(wsGrid, true);

    // Base oscura del vierteaguas + limpiaparabrisas central vertical de competición
    bodyTrimDark.addBox(0.82, 0.98, 0.825, 0.855, -0.68, 0.68);
    bodyTrimDark.addTube([0.94, 0.858, 0.0], [0.44, 1.175, 0.015], 0.0075, 0.006, 6);
  }

  // VENTANILLAS LATERALES CURVAS PORSCHE 911 (puerta + custodia trasera redondeada)
  for (const side of [-1, 1]) {
    const winXs = [-1.05, -0.88, -0.68, -0.46, -0.22, 0.05, 0.34, 0.60, 0.83];
    const winGrid = [];
    for (const x of winXs) {
      let yTop, zTopAbs;
      if (x >= ROOF_X_FRONT) {
        const u = (x - ROOF_X_FRONT) / (0.84 - ROOF_X_FRONT);
        yTop = lerp(roofYEdge(ROOF_X_FRONT) - 0.012, beltYAt(0.84) + 0.006, u) + Math.sin(u * Math.PI) * 0.020;
        zTopAbs = lerp(roofZEdge(ROOF_X_FRONT) - 0.012, topEdgeZ(0.84) - 0.048, u);
      } else if (x >= ROOF_X_REAR) {
        yTop = roofYEdge(x) - 0.012;
        zTopAbs = roofZEdge(x) - 0.012;
      } else {
        const u = (ROOF_X_REAR - x) / (ROOF_X_REAR - -1.06);
        yTop = lerp(roofYEdge(ROOF_X_REAR) - 0.014, beltYAt(-1.06) + 0.055, u) + Math.sin(u * Math.PI) * 0.038;
        zTopAbs = lerp(roofZEdge(ROOF_X_REAR) - 0.012, topEdgeZ(-1.06) - 0.01, Math.pow(u, 0.85));
      }

      const uTail = x < -0.46 ? clamp((-0.46 - x) / 0.60, 0, 1) : 0;
      const yBot = beltYAt(x) + 0.005 + Math.pow(uTail, 2.2) * 0.055;
      const zBotAbs = topEdgeZ(x) - lerp(0.048, 0.012, Math.pow(uTail, 1.5));

      winGrid.push([
        [x, yBot, side * zBotAbs],
        [x, lerp(yBot, yTop, 0.52), side * (lerp(zBotAbs, zTopAbs, 0.52) + 0.010)],
        [x, yTop, side * zTopAbs],
      ]);
    }
    glassCabin.addGrid(winGrid, side === -1);

    // Moldura perimetral negra satinada enmarcando la silueta icónica de la ventanilla 911
    const lowerTrim = winGrid.map((col) => col[0]);
    const upperTrim = winGrid.map((col) => col[2]);
    bodyTrimDark.addCurvedPipe(lowerTrim, 0.006, 0.006, 6, 1);
    bodyTrimDark.addCurvedPipe(upperTrim, 0.006, 0.006, 6, 1);
  }

  // LUNETA TRASERA FASTBACK TRANSPARENTE (deja ver la jaula FIA, el mamparo beige y el motor Flat-6)
  {
    const rwGrid = [];
    for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      const x = lerp(-1.58, ROOF_X_REAR, t);
      const yC =
        lerp(0.912, roofYCenter(ROOF_X_REAR) - 0.006, Math.pow(t, 0.92)) +
        Math.sin(t * Math.PI) * 0.028;
      const hw = lerp(0.52, roofZEdge(ROOF_X_REAR) - 0.022, Math.pow(t, 0.85));
      const row = [];
      for (let j = 0; j <= 12; j++) {
        const s = lerp(-1, 1, j / 12);
        row.push([x, yC - s * s * 0.020, s * hw]);
      }
      rwGrid.push(row);
    }
    glassCabin.addGrid(rwGrid, true);
  }

  // CAPÓ MOTOR TRASERO 992 GT3 R CON REJILLA DE LAMAS VERTICALES, DOBLE TOMA RAM-AIR Y COLA DUCKTAIL
  {
    const deckGrid = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12; // 0 en X_REAR (-2.30) -> 1 junto a la luneta (-1.58)
      const x = lerp(X_REAR, -1.58, t);
      const ze = topEdgeZ(x);
      const yOuter = beltYAt(x);
      // Sutil labio ducktail elevado en la cola (x = -2.28 .. -2.14) característico del 992 GT3 / GT3 R
      const ducktail = 0.028 * Math.exp(-Math.pow((x - -2.24) / 0.11, 2));
      const row = [];
      for (let j = 0; j <= 18; j++) {
        const s = lerp(-1, 1, j / 18);
        const zn = Math.abs(s);
        const yCenter = lerp(0.795, 0.908, Math.pow(t, 0.88)) + ducktail * (1 - zn * 0.5);
        row.push([x, lerp(yCenter, yOuter, Math.pow(zn, 1.6)), s * ze]);
      }
      deckGrid.push(row);
    }
    bodyBlack.addGrid(deckGrid, true);

    // Rejilla central oscura de refrigeración bajo la luneta (x = -1.96 .. -1.62, z = -0.44 .. +0.44)
    const grilleBase = [
      [
        [-1.96, 0.842, -0.44],
        [-1.96, 0.842, 0.44],
      ],
      [
        [-1.62, 0.904, -0.44],
        [-1.62, 0.904, 0.44],
      ],
    ];
    bodyTrimDark.addGrid(grilleBase, false);
    // 11 lamas longitudinales finas Porsche 992 + tercera luz de freno integrada
    for (let k = -5; k <= 5; k++) {
      const gz = k * 0.078;
      bodyCarbon.addTube([-1.95, 0.848, gz], [-1.63, 0.908, gz], 0.0045, 0.0045, 6);
    }
    taillights.addBox(-1.64, -1.60, 0.906, 0.916, -0.22, 0.22);

    // Dos tomas dinámicas Ram-Air en fibra de carbono para el Flat-6 4.2L (x = -2.06 .. -1.82, z = ±0.22)
    for (const side of [-1, 1]) {
      const sz = side * 0.22;
      const scoopRings = [
        [
          [-1.82, 0.865, sz - 0.085],
          [-1.82, 0.902, sz - 0.072],
          [-1.82, 0.902, sz + 0.072],
          [-1.82, 0.865, sz + 0.085],
        ],
        [
          [-2.05, 0.825, sz - 0.075],
          [-2.05, 0.858, sz - 0.065],
          [-2.05, 0.858, sz + 0.065],
          [-2.05, 0.825, sz + 0.075],
        ],
      ];
      bodyCarbon.addLoft(scoopRings, true, true);
      bodyTrimDark.addBox(-1.83, -1.80, 0.868, 0.898, sz - 0.064, sz + 0.064);
    }
  }
}

// ============================================================================
// 5. ZAGA PORSCHE 992 GT3 R: BARRA LED CONTINUA DE LADO A LADO, BRANQUIAS TRASERAS, DOBLE ESCAPE TITANIO, DIFUSOR 6 ALETAS Y ALERÓN SWAN-NECK
// ============================================================================
{
  // Fascia trasera redondeada Porsche 992 en Negro Jet Black soldada suavemente a las caderas traseras
  const rearFascia = [];
  for (let iv = 0; iv <= 12; iv++) {
    const v = iv / 12;
    const y = lerp(0.23, 0.775, v);
    const row = [];
    for (let iz = 0; iz <= 28; iz++) {
      const s = lerp(-1, 1, iz / 28);
      const zMax = flankZAbs(X_REAR, clamp((y - 0.23) / (0.765 - 0.23), 0, 1));
      const z = s * zMax;
      // Nicho horizontal 992 de la barra LED + curvatura envolvente suave en planta
      const ledRecess =
        -0.028 * smoothstep(0.65, 0.70, y) * (1 - smoothstep(0.74, 0.775, y));
      const bumperBelly = Math.sin(v * Math.PI * 0.82) * 0.045;
      const curveX = X_REAR - (1 - s * s) * 0.085 - bumperBelly * (1 - 0.5 * s * s) - ledRecess;
      row.push([curveX, y, z]);
    }
    rearFascia.push(row);
  }
  bodyBlack.addGrid(rearFascia, true);

  // Nicho oscuro transversal continuo alojando la barra óptica trasera del 992
  const ledBackGrid = [];
  for (let iv = 0; iv <= 2; iv++) {
    const y = lerp(0.688, 0.746, iv / 2);
    const row = [];
    for (let iz = 0; iz <= 24; iz++) {
      const s = lerp(-1, 1, iz / 24);
      const z = s * 0.715;
      const x = X_REAR - (1 - s * s) * 0.085 - 0.012;
      row.push([x, y, z]);
    }
    ledBackGrid.push(row);
  }
  bodyTrimDark.addGrid(ledBackGrid, true);

  // BARRA DE LUZ LED TRASERA CONTINUA ENVOLVENTE INCONFUNDIBLE DEL PORSCHE 911 (992)
  {
    const barPts = [];
    for (let iz = 0; iz <= 32; iz++) {
      const s = lerp(-1, 1, iz / 32);
      const z = s * 0.78;
      // En los extremos exteriores (|s| > 0.85) envuelve suavemente hacia delante por la aleta trasera 992
      const wrapFwd = Math.pow(Math.max(0, Math.abs(s) - 0.78) / 0.22, 1.8) * 0.14;
      const x = X_REAR - (1 - s * s) * 0.088 - 0.032 + wrapFwd;
      barPts.push([x, 0.720, z]);
    }
    taillights.addCurvedPipe(barPts, 0.009, 0.009, 10, 1);

    // Engrosamiento tridimensional exterior en C en ambos extremos de la barra LED 992
    for (const side of [-1, 1]) {
      const lowerWing = [];
      for (let k = 0; k <= 10; k++) {
        const u = k / 10;
        const sAbs = lerp(0.58, 1.0, u);
        const z = side * (sAbs * 0.78);
        const wrapFwd = Math.pow(Math.max(0, sAbs - 0.78) / 0.22, 1.8) * 0.14;
        const x = X_REAR - (1 - sAbs * sAbs) * 0.088 - 0.033 + wrapFwd;
        const y = lerp(0.704, 0.695, Math.sin(u * Math.PI * 0.75));
        lowerWing.push([x, y, z]);
      }
      taillights.addCurvedPipe(lowerWing, 0.008, 0.0105, 8, 1);

      // Fina luz blanca de marcha atrás / indicador integrado bajo el extremo exterior
      headlights.addTube(
        [X_REAR - 0.068, 0.696, side * 0.48],
        [X_REAR - 0.042, 0.696, side * 0.64],
        0.0042,
        0.0042,
        6,
      );

      // Aberturas laterales de extracción del paso de rueda trasero en el paragolpes 992 GT3 R
      const zOut = side * 0.71;
      const zIn = side * 0.57;
      bodyTrimDark.addBox(
        X_REAR - 0.055,
        X_REAR + 0.02,
        0.34,
        0.58,
        Math.min(zIn, zOut),
        Math.max(zIn, zOut),
      );
      for (const ly of [0.39, 0.46, 0.53]) {
        bodyCarbon.addBox(
          X_REAR - 0.065,
          X_REAR - 0.02,
          ly - 0.005,
          ly + 0.005,
          Math.min(zIn, zOut),
          Math.max(zIn, zOut),
        );
      }
    }
  }

  // Luz central de lluvia FIA GT3 (matriz rectangular roja sobre el centro del difusor)
  bodyCarbon.addBox(X_REAR - 0.115, X_REAR - 0.05, 0.355, 0.435, -0.038, 0.038);
  taillights.addBox(X_REAR - 0.120, X_REAR - 0.105, 0.366, 0.424, -0.028, 0.028);

  // DOBLE SALIDA CENTRAL DE ESCAPE GT3 R EN TITANIO CEPILLADO
  bodyCarbon.addBox(X_REAR - 0.108, X_REAR - 0.03, 0.34, 0.455, -0.24, 0.24);
  for (const side of [-1, 1]) {
    const ez = side * 0.145;
    const ey = 0.398;
    bodyMetal.addTube(
      [X_REAR + 0.04, ey, ez],
      [X_REAR - 0.132, ey, ez],
      0.050,
      0.048,
      20,
      false,
    );
    bodyTrimDark.addTube(
      [X_REAR + 0.02, ey, ez],
      [X_REAR - 0.128, ey, ez],
      0.042,
      0.041,
      18,
      false,
    );
  }

  // DIFUSOR TRASERO VENTURI EN FIBRA DE CARBONO DE 6 ALETAS + SUELO PLANO CONTINUO
  {
    // Suelo plano aerodinámico bajo todo el chasis
    bodyCarbon.addBox(-1.68, X_FRONT - 0.16, 0.082, 0.102, -0.72, 0.72);

    // Rampa ascendente Venturi desde x = -1.68 hasta X_REAR - 0.09
    const diffRamp = [];
    for (let ix = 0; ix <= 10; ix++) {
      const t = ix / 10;
      const x = lerp(-1.68, X_REAR - 0.095, t);
      const y = lerp(0.084, 0.338, t * t * 0.65 + t * 0.35);
      diffRamp.push([
        [x, y, -0.68],
        [x, y, 0.68],
      ]);
    }
    bodyCarbon.addGrid(diffRamp, true);

    // Marco superior del difusor y paredes laterales
    bodyCarbon.addBox(X_REAR - 0.105, X_REAR - 0.03, 0.328, 0.350, -0.69, 0.69);
    for (const side of [-1, 1]) {
      const wall = [
        [
          [-1.68, 0.084, side * 0.68],
          [-1.68, 0.22, side * 0.68],
        ],
        [
          [X_REAR - 0.095, 0.135, side * 0.68],
          [X_REAR - 0.095, 0.342, side * 0.68],
        ],
      ];
      bodyCarbon.addGrid(wall, side === -1);
    }

    // 6 aletas verticales afiladas Venturi
    for (const fz of [-0.58, -0.39, -0.21, 0.21, 0.39, 0.58]) {
      const finRings = [];
      for (let ix = 0; ix <= 6; ix++) {
        const t = ix / 6;
        const x = lerp(-1.62, X_REAR - 0.108, t);
        const yTop = lerp(0.090, 0.335, t * t * 0.65 + t * 0.35);
        const yBot = lerp(0.082, 0.128, t * t);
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

  // ALERÓN TRASERO CUELLO DE CISNE (SWAN-NECK) 992 GT3 R EN FIBRA DE CARBONO
  {
    const wingY = 1.215;
    const wingHalfZ = 0.965; // 1.93 m de envergadura GT3 R
    const chord = 0.305;
    const wingRings = [];
    const N_SPAN = 28;
    const N_AIRFOIL = 14;
    for (let j = 0; j <= N_SPAN; j++) {
      const s = lerp(-1, 1, j / N_SPAN);
      const z = s * wingHalfZ;
      // Perfil central rebajado ligeramente estilo 992 GT3 R (3D contoured mainplane)
      const camber = (1 - s * s) * -0.014;
      const sweep = s * s * 0.032;
      const ring = [];
      for (let k = 0; k < N_AIRFOIL; k++) {
        const a = (k / N_AIRFOIL) * Math.PI * 2;
        const u = 0.5 * (1 - Math.cos(a)); // 0 = borde de ataque (+X), 1 = borde de salida (-X)
        const thick = 0.017 * Math.sin(u * Math.PI) * (1 - 0.32 * u);
        const yOff = (a <= Math.PI ? thick : -thick * 0.72) + u * 0.042;
        const x = -2.02 - u * chord - sweep;
        const y = wingY + yOff + camber;
        ring.push([x, y, z]);
      }
      wingRings.push(ring);
    }
    bodyCarbon.addLoft(wingRings, true, true);

    // Labio Gurney Flap en el borde de salida del alerón
    const gurneyPts = [];
    for (let j = 0; j <= 20; j++) {
      const s = lerp(-1, 1, j / 20);
      const z = s * (wingHalfZ - 0.01);
      const camber = (1 - s * s) * -0.014;
      const sweep = s * s * 0.032;
      gurneyPts.push([-2.02 - chord - sweep, wingY + 0.048 + camber, z]);
    }
    bodyCarbon.addCurvedPipe(gurneyPts, 0.0055, 0.0055, 6, 0);

    // Dos pilones cuello de cisne (Swan-Neck) anclados por encima del plano principal + herrajes CNC
    for (const side of [-1, 1]) {
      const sz = side * 0.36;
      const swanSections = [
        // [xCenter, yCenter, halfChord, halfThick]
        [-1.88, 0.865, 0.068, 0.009],
        [-1.93, 1.00, 0.056, 0.0085],
        [-1.99, 1.14, 0.050, 0.008],
        [-2.05, 1.258, 0.046, 0.008],
        [-2.13, 1.268, 0.042, 0.0075],
        [-2.17, 1.228, 0.036, 0.0075],
      ];
      const pylonRings = swanSections.map(([xc, yc, hc, ht]) => [
        [xc + hc, yc, sz - ht],
        [xc + hc, yc, sz + ht],
        [xc - hc, yc, sz + ht],
        [xc - hc, yc, sz - ht],
      ]);
      bodyCarbon.addLoft(pylonRings, true, true);

      // Herraje superior e inferior en aluminio mecanizado CNC
      bodyMetal.addBox(-1.96, -1.81, 0.858, 0.880, sz - 0.016, sz + 0.016);
      bodyMetal.addBox(-2.20, -2.11, 1.218, 1.242, sz - 0.013, sz + 0.013);

      // Endplates esculpidos 992 GT3 R (con recorte escalonado inferior e inclinación racing)
      const ez = side * wingHalfZ;
      const epPoly = [
        [-1.96, 1.13],
        [-2.02, 1.285],
        [-2.41, 1.305],
        [-2.44, 1.145],
        [-2.33, 1.115],
        [-2.27, 1.025],
        [-2.04, 1.035],
      ];
      const epIn = epPoly.map(([x, y]) => [x, y, ez - 0.0065]);
      const epOut = epPoly.map(([x, y]) => [x, y, ez + 0.0065]);
      bodyCarbon.addLoft([epIn, epOut], true, true);
    }
  }
}

// ============================================================================
// 6. RETROVISORES EXTERIORES AERODINÁMICOS 992 GT3 R (POSICIÓN ADELANTADA VISIBLE DESDE COCKPIT)
// ============================================================================
for (const side of [-1, 1]) {
  // Brazo doble hueco aerodinámico en carbono saliendo de la esquina delantera de la puerta (x = 0.64)
  const zDoor = side * (topEdgeZ(0.64) - 0.015);
  const mx = 0.56,
    my = 0.945,
    mz = side * 0.995;
  bodyCarbon.addTube([0.66, 0.848, zDoor], [mx + 0.035, my - 0.020, mz - side * 0.045], 0.013, 0.010, 8);
  bodyCarbon.addTube([0.58, 0.846, zDoor], [mx - 0.010, my - 0.022, mz - side * 0.045], 0.011, 0.009, 8);

  // Carcasa redondeada en Negro Jet Black
  const podRings = [];
  const zStations = [0.905, 0.945, 0.995, 1.045, 1.078];
  const rYs = [0.024, 0.040, 0.043, 0.036, 0.017];
  const xFs = [0.615, 0.645, 0.650, 0.632, 0.595];
  for (let i = 0; i < zStations.length; i++) {
    const z = side * zStations[i];
    const ry = rYs[i];
    const xf = xFs[i];
    const xb = 0.525;
    const xm = (xf + xb) * 0.5;
    const hx = (xf - xb) * 0.5;
    const ring = [];
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      ring.push([xm + Math.cos(a) * hx, my + Math.sin(a) * ry, z]);
    }
    podRings.push(side > 0 ? ring : ring.slice().reverse());
  }
  bodyBlack.addLoft(podRings, true, true);

  // Cristal espejo reflectante (matId 10) orientado hacia el piloto (-X) con winding CCW coherente
  const zIn = side * 0.922;
  const zOut = side * 1.058;
  const xIn = 0.528;
  const xOut = 0.514;
  const nrm = [-0.985, 0.0, -side * 0.17];
  if (side > 0) {
    bodyMirrorGlass.addQuad(
      [xIn, my - 0.028, zIn],
      [xOut, my - 0.028, zOut],
      [xOut, my + 0.028, zOut],
      [xIn, my + 0.028, zIn],
      nrm,
    );
  } else {
    bodyMirrorGlass.addQuad(
      [xOut, my - 0.028, zOut],
      [xIn, my - 0.028, zIn],
      [xIn, my + 0.028, zIn],
      [xOut, my + 0.028, zOut],
      nrm,
    );
  }
}

// ============================================================================
// 7. INTERIOR DE ALTA FIDELIDAD EN BEIGE (LUXOR BEIGE + CREAM ALCANTARA + SADDLE MOCHA)
// ============================================================================
{
  // 7.1) Bañera del habitáculo: suelo en Mocha Tan, túnel central acolchado en Cuero Luxor Beige y mamparo trasero capitoné
  interiorMocha.addBox(-0.66, 0.94, 0.135, 0.162, -0.74, 0.74);

  // Alfombrillas ribeteadas en Beige claro en los huecos de pies de piloto y copiloto
  for (const fz of [-0.40, 0.40]) {
    interiorMocha.addBox(-0.08, 0.78, 0.161, 0.168, fz - 0.22, fz + 0.22);
    // Ribete perimetral en cuero Luxor Beige
    const matBorder = [
      [-0.07, 0.170, fz - 0.215],
      [0.77, 0.170, fz - 0.215],
      [0.77, 0.170, fz + 0.215],
      [-0.07, 0.170, fz + 0.215],
      [-0.07, 0.170, fz - 0.215],
    ];
    interiorBeige.addCurvedPipe(matBorder, 0.0055, 0.0055, 6, 0);
  }
  // Talonera antideslizante de aluminio fresado bajo los pedales del piloto
  bodyMetal.addBox(0.38, 0.66, 0.167, 0.174, -0.51, -0.23);

  // Cierre frontal del hueco de pies (cortafuegos delantero tapizado en cuero Beige)
  interiorBeige.addBox(0.84, 0.94, 0.15, 0.76, -0.72, 0.72);

  // Mamparo trasero / bandeja posterior 911 contorneada bajo los pilares C en Cuero Luxor Beige + costillas Alcántara Cream
  {
    const bhRings = [];
    for (const bx of [-0.66, -0.58]) {
      const ring = [
        [bx, 0.16, -0.68],
        [bx, 0.74, -0.66],
        [bx, 0.84, -0.44],
        [bx, 0.87, 0.0],
        [bx, 0.84, 0.44],
        [bx, 0.74, 0.66],
        [bx, 0.16, 0.68],
      ];
      bhRings.push(ring);
    }
    interiorBeige.addLoft(bhRings, true, true);
    for (let k = -4; k <= 4; k++) {
      const qz = k * 0.12;
      const yTopQ = 0.85 - (qz * qz) * 0.18;
      interiorCream.addTube([-0.575, 0.30, qz], [-0.575, yTopQ, qz], 0.015, 0.013, 8);
    }
  }

  // Túnel central estructural Porsche 992 tapizado en Cuero Luxor Beige con costura doble Cream Beige
  const tunnelRings = [
    [
      [-0.60, 0.16, -0.135],
      [-0.60, 0.31, -0.112],
      [-0.60, 0.33, 0.0],
      [-0.60, 0.31, 0.112],
      [-0.60, 0.16, 0.135],
    ],
    [
      [0.14, 0.16, -0.132],
      [0.14, 0.33, -0.108],
      [0.14, 0.35, 0.0],
      [0.14, 0.33, 0.108],
      [0.14, 0.16, 0.132],
    ],
    [
      [0.54, 0.16, -0.145],
      [0.54, 0.44, -0.115],
      [0.54, 0.46, 0.0],
      [0.54, 0.44, 0.115],
      [0.54, 0.16, 0.145],
    ],
  ];
  interiorBeige.addLoft(tunnelRings, false, false);
  for (const sz of [-0.095, 0.095]) {
    interiorCream.addCurvedPipe(
      [
        [-0.58, 0.318, sz],
        [0.14, 0.338, sz],
        [0.48, 0.435, sz],
      ],
      0.004,
      0.004,
      6,
      1,
    );
  }

  // 7.2) PANELES INTERIORES DE PUERTA ESCULPIDOS EN CUERO BEIGE + ALCÁNTARA CREAM + ALTAVOZ BURMESTER + TIRADOR GT3
  for (const side of [-1, 1]) {
    const zOut = side * 0.78;
    const zIn = side * 0.725;
    const zA = Math.min(zIn, zOut);
    const zB = Math.max(zIn, zOut);

    // Cuerpo principal del panel de puerta en Cuero Nappa Luxor Beige
    interiorBeige.addBox(-0.56, 0.72, 0.16, 0.745, zA, zB);
    // Lomo superior del panel de puerta en Mocha Tan antirreflejos (enrasado exactamente con el salpicadero 992)
    interiorMocha.addBox(-0.56, 0.70, 0.742, 0.808, zA, zB);
    // Moldura horizontal de aluminio cepillado bajo el lomo superior
    bodyMetal.addBox(-0.48, 0.74, 0.742, 0.756, side * 0.715, side * 0.735);

    // Panel central acanalado en Alcántara Cream Beige
    const zCard = side * 0.718;
    interiorCream.addBox(-0.38, 0.56, 0.38, 0.68, zCard - 0.008, zCard + 0.008);
    for (const ry of [0.44, 0.51, 0.58, 0.64]) {
      interiorBeige.addTube([-0.36, ry, zCard - side * 0.006], [0.54, ry, zCard - side * 0.006], 0.004, 0.004, 6);
    }

    // Reposabrazos ergonómico acolchado en Cuero Luxor Beige
    const zArmA = Math.min(side * 0.665, side * 0.728);
    const zArmB = Math.max(side * 0.665, side * 0.728);
    interiorBeige.addBox(-0.30, 0.42, 0.46, 0.515, zArmA, zArmB);

    // Tirador de correa textil GT3 (pull strap) en Saddle/Gold + marco metálico
    bodyMetal.addBox(0.18, 0.24, 0.54, 0.585, side * 0.708, side * 0.724);
    bodyGold.addCurvedPipe(
      [
        [0.21, 0.565, side * 0.714],
        [0.19, 0.525, side * 0.685],
        [0.21, 0.545, side * 0.714],
      ],
      0.0065,
      0.0065,
      6,
      1,
    );

    // Altavoz circular delantero con rejilla y aro de aluminio cepillado
    bodyMetal.addTube(
      [0.58, 0.31, side * 0.728],
      [0.58, 0.31, side * 0.706],
      0.078,
      0.075,
      20,
    );
    bodyTrimDark.addTube(
      [0.58, 0.31, side * 0.718],
      [0.58, 0.31, side * 0.703],
      0.066,
      0.065,
      18,
    );

    // Guarnicionado interior beige curvado siguiendo exactamente el pilar A exterior (0 intrusión en el parabrisas!)
    const aTrimPts = [];
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      const ax = lerp(0.82, ROOF_X_FRONT + 0.01, t);
      const ay =
        lerp(beltYAt(0.84) - 0.012, roofYEdge(ROOF_X_FRONT) - 0.018, t) +
        Math.sin(t * Math.PI) * 0.026;
      const az = side * lerp(topEdgeZ(0.84) - 0.068, roofZEdge(ROOF_X_FRONT) - 0.028, t);
      aTrimPts.push([ax, ay, az]);
    }
    interiorCream.addCurvedPipe(aTrimPts, 0.013, 0.012, 8, 1);
  }

  // Tapizado interior del techo (headliner) en Alcántara Cream Beige ligeramente rehundido bajo la chapa
  {
    const hlGrid = [];
    for (let i = 0; i <= 8; i++) {
      const x = lerp(ROOF_X_REAR + 0.03, ROOF_X_FRONT - 0.03, i / 8);
      const ze = roofZEdge(x) - 0.04;
      const row = [];
      for (let j = 0; j <= 8; j++) {
        const s = lerp(-1, 1, j / 8);
        const zn = Math.abs(s);
        row.push([x, lerp(roofYCenter(x), roofYEdge(x), zn * zn) - 0.016, s * ze]);
      }
      hlGrid.push(row);
    }
    interiorCream.addGrid(hlGrid, true);
  }

  // 7.3) SALPICADERO ESCALONADO HORIZONTAL PORSCHE 992 BICOLOR (MOCHA ARRIBA + CUERO BEIGE ABAJO + SPORT CHRONO)
  {
    // Plancha superior antirreflejos en Cuero Mocha Tan con pespunte frontal Cream Beige
    const dashTop = [];
    for (let ix = 0; ix <= 6; ix++) {
      const u = ix / 6;
      const x = lerp(0.46, 0.85, u);
      const y = lerp(0.755, 0.828, u);
      const row = [];
      for (let iz = 0; iz <= 16; iz++) {
        const s = lerp(-1, 1, iz / 16);
        const z = s * 0.72;
        const arch = (1 - s * s) * 0.012;
        row.push([x, y + arch, z]);
      }
      dashTop.push(row);
    }
    interiorMocha.addGrid(dashTop, false);

    // Pespunte frontal en Cream Beige a todo lo ancho del salpicadero 992
    const dashStitch = [];
    for (let iz = 0; iz <= 16; iz++) {
      const s = lerp(-1, 1, iz / 16);
      dashStitch.push([0.456, 0.756 + (1 - s * s) * 0.012, s * 0.71]);
    }
    interiorCream.addCurvedPipe(dashStitch, 0.0035, 0.0035, 6, 0);

    // Repisa horizontal característica del 992 con moldura de aluminio cepillado y fascia inferior en Cuero Luxor Beige
    bodyMetal.addBox(0.438, 0.49, 0.732, 0.748, -0.71, 0.71);
    interiorBeige.addBox(0.445, 0.82, 0.535, 0.734, -0.71, 0.71);

    // Guantera acolchada del lado copiloto + moldura posavasos 992 + asidero metálico
    interiorCream.addBox(0.440, 0.452, 0.565, 0.695, 0.18, 0.64);
    bodyMetal.addBox(0.435, 0.446, 0.680, 0.694, 0.34, 0.48);

    // Aireadores de climatización (izquierdo, central doble y derecho) con marcos metálicos y lamas oscuras
    for (const [vz0, vz1] of [
      [-0.68, -0.56],
      [-0.12, -0.015],
      [0.015, 0.12],
      [0.56, 0.68],
    ]) {
      bodyMetal.addBox(0.436, 0.455, 0.688, 0.728, vz0, vz1);
      bodyTrimDark.addBox(0.434, 0.452, 0.693, 0.723, vz0 + 0.006, vz1 - 0.006);
      bodyMetal.addBox(0.432, 0.445, 0.706, 0.710, vz0 + 0.008, vz1 - 0.008);
    }

    // CRONÓMETRO ICÓNICO PORSCHE SPORT CHRONO EN LA CIMA CENTRAL DEL SALPICADERO
    {
      const cx = 0.56,
        cy = 0.805,
        cz = 0.0;
      // Capilla aerodinámica en cuero Mocha sobre el reloj
      interiorMocha.addTube([cx + 0.08, cy - 0.01, cz], [cx - 0.02, cy, cz], 0.044, 0.048, 18);
      // Bisel circular de titanio cepillado
      bodyMetal.addTube([cx - 0.012, cy, cz], [cx - 0.026, cy, cz], 0.044, 0.042, 20);
      // Esfera del cronómetro en Cream Beige con aguja dorada
      interiorCream.addTube([cx - 0.018, cy, cz], [cx - 0.028, cy, cz], 0.037, 0.037, 18);
      bodyGold.addBox(cx - 0.032, cx - 0.026, cy - 0.003, cy + 0.028, cz - 0.003, cz + 0.003);
    }
  }

  // 7.4) CÚPULA DEL CUADRO, PANTALLA DIGITAL PORSCHE GT3 DDU 10.3" Y BARRA DE CAMBIO LED
  const STEER_Z = -0.34;
  {
    // Visera curva gruesa sobre el cuadro tapizada en Cuero Mocha (enmarcando limpiamente los 9 LEDs y la pantalla DDU)
    const binnacleRings = [];
    for (const [bx, rZ, rY] of [
      [0.392, 0.192, 0.108],
      [0.47, 0.198, 0.112],
      [0.60, 0.172, 0.088],
    ]) {
      const outer = [];
      const inner = [];
      for (let k = 0; k <= 12; k++) {
        const a = (k / 12) * Math.PI;
        outer.push([bx, 0.746 + Math.sin(a) * rY, STEER_Z + Math.cos(a) * rZ]);
        inner.push([bx, 0.746 + Math.sin(a) * (rY - 0.012), STEER_Z + Math.cos(a) * (rZ - 0.012)]);
      }
      binnacleRings.push([...outer, ...inner.reverse()]);
    }
    interiorMocha.addLoft(binnacleRings, true, true);

    // Carcasa en fibra de carbono de la pantalla Porsche Motorsport DDU 10.3"
    bodyCarbon.addBox(0.395, 0.435, 0.675, 0.805, STEER_Z - 0.155, STEER_Z + 0.155);
    bodyTrimDark.addBox(0.390, 0.398, 0.684, 0.794, STEER_Z - 0.145, STEER_Z + 0.145);

    // Gran esfera central del tacómetro Porsche (anillo metálico + arco RPM luminoso + aguja dorada)
    bodyMetal.addTube(
      [0.396, 0.740, STEER_Z],
      [0.385, 0.740, STEER_Z],
      0.052,
      0.050,
      24,
    );
    bodyTrimDark.addTube(
      [0.392, 0.740, STEER_Z],
      [0.383, 0.740, STEER_Z],
      0.045,
      0.045,
      22,
    );
    bodyGold.addBox(0.380, 0.385, 0.738, 0.778, STEER_Z - 0.003, STEER_Z + 0.003);

    // Dos sub-pantallas digitales de telemetría a izquierda y derecha del tacómetro
    for (const dz of [-0.098, 0.098]) {
      cockpitLeds.addBox(0.386, 0.391, 0.702, 0.772, STEER_Z + dz - 0.036, STEER_Z + dz + 0.036);
      bodyTrimDark.addBox(0.384, 0.388, 0.708, 0.764, STEER_Z + dz - 0.031, STEER_Z + dz + 0.031);
    }

    // Barra superior de 9 LEDs de cambio (shift lights) sobre la pantalla DDU
    bodyCarbon.addBox(0.386, 0.412, 0.804, 0.824, STEER_Z - 0.095, STEER_Z + 0.095);
    for (let i = -4; i <= 4; i++) {
      const lz = STEER_Z + i * 0.019;
      const ledTarget = Math.abs(i) >= 3 ? taillights : Math.abs(i) >= 2 ? bodyGold : cockpitLeds;
      ledTarget.addSphere(0.384, 0.814, lz, 0.0048, 6, 8);
    }
  }

  // 7.5) VOLANTE MARIPOSA PORSCHE 992 GT3 R (2023) CON EMPUÑADURAS BEIGE/MOCHA, 10 BOTONES, ENCODERS Y 4 LEVAS
  {
    const swX = 0.225;
    const swY = 0.695;
    const swZ = STEER_Z;

    // Caña de dirección telescópica en carbono/aluminio + buje quick-release dorado champán
    bodyCarbon.addTube([0.44, 0.725, swZ], [swX + 0.045, swY + 0.005, swZ], 0.034, 0.030, 14);
    bodyGold.addTube([swX + 0.048, swY + 0.005, swZ], [swX + 0.016, swY, swZ], 0.028, 0.028, 14);

    // Placa central esculpida en fibra de carbono del volante mariposa 992 GT3 R (300 mm ancho)
    bodyCarbon.addBox(swX - 0.006, swX + 0.016, swY - 0.062, swY + 0.062, swZ - 0.118, swZ + 0.118);
    // Puente superior fino en carbono con marca central de las 12 en punto en Cream Beige
    bodyCarbon.addTube(
      [swX, swY + 0.088, swZ - 0.095],
      [swX, swY + 0.088, swZ + 0.095],
      0.011,
      0.011,
      10,
    );
    interiorCream.addTube(
      [swX, swY + 0.088, swZ - 0.011],
      [swX, swY + 0.088, swZ + 0.011],
      0.0125,
      0.0125,
      10,
    );
    // Puente inferior achatado GT3 R
    bodyCarbon.addTube(
      [swX, swY - 0.082, swZ - 0.088],
      [swX, swY - 0.082, swZ + 0.088],
      0.011,
      0.011,
      10,
    );

    // Dos empuñaduras ergonómicas laterales esculpidas en Cuero Beige/Mocha
    for (const side of [-1, 1]) {
      const gripPts = [
        [swX, swY + 0.088, swZ + side * 0.095],
        [swX - 0.004, swY + 0.055, swZ + side * 0.142],
        [swX - 0.006, swY + 0.002, swZ + side * 0.148],
        [swX - 0.004, swY - 0.052, swZ + side * 0.138],
        [swX, swY - 0.082, swZ + side * 0.088],
      ];
      interiorBeige.addCurvedPipe(gripPts, 0.0185, 0.0185, 12, 2);

      // Ruedas codificadoras de pulgar (thumb rotary encoders) en oro champán
      bodyGold.addTube(
        [swX - 0.010, swY + 0.025, swZ + side * 0.096],
        [swX + 0.004, swY + 0.025, swZ + side * 0.096],
        0.011,
        0.011,
        10,
      );

      // Levas magnéticas traseras superiores (cambio secuencial) + inferiores (doble embrague) en carbono/aluminio
      bodyCarbon.addBox(
        swX + 0.024,
        swX + 0.032,
        swY + 0.010,
        swY + 0.068,
        swZ + side * 0.085,
        swZ + side * 0.132,
      );
      bodyMetal.addBox(
        swX + 0.026,
        swX + 0.034,
        swY - 0.058,
        swY - 0.012,
        swZ + side * 0.075,
        swZ + side * 0.116,
      );
    }

    // 3 selectores rotativos centrales (ABS, TC, Map) en el frente del volante
    for (const [dy, dz] of [
      [-0.022, -0.044],
      [-0.032, 0.0],
      [-0.022, 0.044],
    ]) {
      bodyMetal.addTube(
        [swX - 0.006, swY + dy, swZ + dz],
        [swX - 0.016, swY + dy, swZ + dz],
        0.013,
        0.011,
        12,
      );
      bodyGold.addTube(
        [swX - 0.014, swY + dy, swZ + dz],
        [swX - 0.020, swY + dy, swZ + dz],
        0.007,
        0.006,
        10,
      );
    }

    // 8 botones táctiles retroiluminados con guardas protectoras
    for (const [dy, dz, btnMat] of [
      [0.042, -0.078, cockpitLeds],
      [0.022, -0.068, bodyGold],
      [-0.002, -0.074, taillights],
      [-0.038, -0.076, interiorCream],
      [0.042, 0.078, cockpitLeds],
      [0.022, 0.068, bodyGold],
      [-0.002, 0.074, taillights],
      [-0.038, 0.076, interiorCream],
    ]) {
      bodyMetal.addTube(
        [swX - 0.005, swY + dy, swZ + dz],
        [swX - 0.011, swY + dy, swZ + dz],
        0.0085,
        0.0085,
        10,
      );
      btnMat.addTube(
        [swX - 0.009, swY + dy, swZ + dz],
        [swX - 0.014, swY + dy, swZ + dz],
        0.0058,
        0.0058,
        10,
      );
    }
  }

  // 7.6) CONSOLA CENTRAL INCLINADA GT3 R EN CARBONO + FLANCOS EN CUERO BEIGE + CAMBIO SECUENCIAL + FRENO DE MANO
  {
    // Puente inclinado con flancos tapizados en Cuero Luxor Beige y frontal técnico en fibra de carbono
    const consoleLeather = [
      [
        [0.45, 0.56, -0.105],
        [0.45, 0.56, 0.105],
        [0.50, 0.44, 0.120],
        [0.50, 0.44, -0.120],
      ],
      [
        [0.06, 0.34, -0.098],
        [0.06, 0.34, 0.098],
        [0.12, 0.28, 0.115],
        [0.12, 0.28, -0.115],
      ],
    ];
    interiorBeige.addLoft(consoleLeather, true, true);

    const consoleCarbon = [
      [
        [0.442, 0.566, -0.088],
        [0.442, 0.566, 0.088],
        [0.46, 0.52, 0.088],
        [0.46, 0.52, -0.088],
      ],
      [
        [0.08, 0.348, -0.082],
        [0.08, 0.348, 0.082],
        [0.10, 0.31, 0.082],
        [0.10, 0.31, -0.082],
      ],
    ];
    bodyCarbon.addLoft(consoleCarbon, true, true);

    // Botón rojo maestro Engine Start + 8 interruptores/diales retroiluminados en la consola inclinada
    bodyMetal.addTube([0.39, 0.538, -0.045], [0.375, 0.556, -0.045], 0.018, 0.017, 14);
    taillights.addTube([0.382, 0.548, -0.045], [0.370, 0.562, -0.045], 0.013, 0.013, 14);

    for (let row = 0; row < 3; row++) {
      for (const colZ of [-0.052, 0.0, 0.052]) {
        if (row === 0 && colZ < -0.02) continue;
        const t = (row + 0.4) / 3.2;
        const bx = lerp(0.39, 0.17, t);
        const by = lerp(0.535, 0.402, t);
        bodyMetal.addTube([bx, by, colZ], [bx - 0.012, by + 0.016, colZ], 0.011, 0.009, 10);
        const ind = (row + (colZ > 0 ? 1 : 0)) % 2 === 0 ? cockpitLeds : bodyGold;
        ind.addSphere(bx - 0.012, by + 0.016, colZ, 0.0055, 6, 8);
      }
    }

    // Torreta de cambio secuencial CNC + palanca inclinada con pomo en Alcántara Beige y virola dorada
    bodyCarbon.addBox(0.12, 0.24, 0.34, 0.43, -0.075, -0.015);
    bodyMetal.addTube([0.18, 0.43, -0.045], [0.155, 0.615, -0.052], 0.009, 0.008, 10);
    bodyGold.addTube([0.157, 0.595, -0.051], [0.154, 0.615, -0.052], 0.013, 0.013, 12);
    interiorBeige.addTube([0.155, 0.612, -0.052], [0.148, 0.668, -0.054], 0.018, 0.017, 14);

    // Freno de mano hidráulico vertical junto a la torreta
    bodyMetal.addTube([0.08, 0.36, 0.042], [-0.02, 0.54, 0.042], 0.0085, 0.008, 10);
    interiorMocha.addTube([0.02, 0.47, 0.042], [-0.03, 0.558, 0.042], 0.0135, 0.013, 10);
  }

  // 7.7) PEDALERA FLOOR-MOUNTED EN ALUMINIO CNC + REPOSAPIÉS Y EXTINTOR FIA EN LADO COPILOTO
  {
    bodyTrimDark.addBox(0.68, 0.82, 0.168, 0.215, -0.50, -0.18);
    // Embrague, freno con doble cilindro maestro y acelerador largo Porsche
    for (const [pz, hPed] of [
      [-0.45, 0.31],
      [-0.34, 0.32],
      [-0.23, 0.35],
    ]) {
      bodyMetal.addTube([0.76, 0.20, pz], [0.71, hPed, pz], 0.008, 0.007, 8);
      bodyMetal.addBox(0.695, 0.715, hPed - 0.045, hPed + 0.035, pz - 0.026, pz + 0.026);
    }
    // Reposapiés inclinado de aluminio en el lado copiloto + extintor de competición cromado/dorado
    const footRest = [
      [
        [0.64, 0.17, 0.18],
        [0.64, 0.17, 0.58],
      ],
      [
        [0.80, 0.38, 0.18],
        [0.80, 0.38, 0.58],
      ],
    ];
    bodyMetal.addGrid(footRest, true);
    // Extintor FIA montado longitudinalmente delante del asiento del copiloto
    bodyMetal.addTube([0.22, 0.215, 0.34], [0.50, 0.215, 0.34], 0.046, 0.046, 16);
    bodyGold.addTube([0.50, 0.215, 0.34], [0.545, 0.215, 0.34], 0.020, 0.016, 12);
    bodyTrimDark.addTube([0.28, 0.215, 0.34], [0.30, 0.215, 0.34], 0.049, 0.049, 16);
    bodyTrimDark.addTube([0.42, 0.215, 0.34], [0.44, 0.215, 0.34], 0.049, 0.049, 16);
  }

  // 7.8) DOS ASIENTOS BAQUET FIA PORSCHE GT3 ESCULPIDOS EN CUERO BEIGE + CENTRO ALCÁNTARA CREAM + CARCASA CARBONO + ARNESES 6 PUNTOS
  // Nota: El reposacabezas del piloto queda en X = -0.36 .. -0.29, detrás de cockpitCam [-0.18, 0.955, -0.34] (0 obstrucción!)
  for (const sz of [-0.34, 0.34]) {
    // Raíles laterales de aluminio anodizado anclados al piso
    for (const rz of [-0.20, 0.20]) {
      bodyMetal.addBox(-0.34, 0.14, 0.165, 0.215, sz + rz - 0.014, sz + rz + 0.014);
    }

    // 1) Banqueta anatómica con orejeras altas en Cuero Luxor Beige y carcasa inferior en carbono
    const baseSlices = [
      // [x, yBot, yTop, halfW, bolsterH]
      [-0.32, 0.185, 0.235, 0.215, 0.095],
      [-0.18, 0.190, 0.242, 0.225, 0.105],
      [-0.04, 0.202, 0.255, 0.222, 0.095],
      [0.10, 0.220, 0.272, 0.205, 0.072],
      [0.18, 0.232, 0.262, 0.185, 0.038],
    ];
    const cushionRings = [];
    const shellBaseRings = [];
    for (const [bx, by0, by1, bhw, bh] of baseSlices) {
      cushionRings.push([
        [bx, by1 + bh, sz - bhw],
        [bx, by1 + bh * 0.92, sz - bhw * 0.78],
        [bx, by1 + 0.008, sz - bhw * 0.50],
        [bx, by1, sz],
        [bx, by1 + 0.008, sz + bhw * 0.50],
        [bx, by1 + bh * 0.92, sz + bhw * 0.78],
        [bx, by1 + bh, sz + bhw],
        [bx, by0 + 0.018, sz + bhw * 0.92],
        [bx, by0 + 0.018, sz - bhw * 0.92],
      ]);
      shellBaseRings.push([
        [bx, by1 + bh * 0.85, sz - bhw - 0.012],
        [bx, by0, sz - bhw * 0.92],
        [bx, by0 - 0.012, sz],
        [bx, by0, sz + bhw * 0.92],
        [bx, by1 + bh * 0.85, sz + bhw + 0.012],
      ]);
    }
    interiorBeige.addLoft(cushionRings, true, true);
    bodyCarbon.addLoft(shellBaseRings, false, false);

    // Cojín central acanalado en Alcántara Cream Beige sobre la banqueta
    for (let q = 0; q < 4; q++) {
      const qx0 = lerp(-0.24, 0.08, q / 4);
      const qx1 = qx0 + 0.068;
      const qy = lerp(0.242, 0.270, (q + 0.5) / 4);
      interiorCream.addBox(qx0, qx1, qy, qy + 0.018, sz - 0.115, sz + 0.115);
    }

    // 2) Respaldo envolvente FIA con hombros anchos, orejeras de protección lateral y carcasa trasera de fibra de carbono
    const backSlices = [
      // [y, xCenter, halfW, bolsterDepth]
      [0.24, -0.25, 0.210, 0.080],
      [0.38, -0.28, 0.218, 0.095],
      [0.54, -0.31, 0.228, 0.105],
      [0.70, -0.34, 0.250, 0.110], // Hombros envolventes GT3
      [0.82, -0.355, 0.185, 0.070], // Cuello / ojales de arnés
      [0.95, -0.37, 0.162, 0.095], // Orejeras laterales del reposacabezas FIA
      [1.04, -0.38, 0.135, 0.055], // Cima redondeada del baquet
    ];
    const backLeatherRings = [];
    const backCarbonRings = [];
    for (const [by, bxc, bhw, bd] of backSlices) {
      backLeatherRings.push([
        [bxc + bd, by, sz - bhw],
        [bxc + bd * 0.88, by, sz - bhw * 0.78],
        [bxc + 0.016, by, sz - bhw * 0.48],
        [bxc + 0.010, by, sz],
        [bxc + 0.016, by, sz + bhw * 0.48],
        [bxc + bd * 0.88, by, sz + bhw * 0.78],
        [bxc + bd, by, sz + bhw],
        [bxc - 0.022, by, sz + bhw * 0.94],
        [bxc - 0.028, by, sz],
        [bxc - 0.022, by, sz - bhw * 0.94],
      ]);
      backCarbonRings.push([
        [bxc + bd * 0.65, by, sz - bhw - 0.010],
        [bxc - 0.032, by, sz - bhw * 0.92],
        [bxc - 0.042, by, sz],
        [bxc - 0.032, by, sz + bhw * 0.92],
        [bxc + bd * 0.65, by, sz + bhw + 0.010],
      ]);
    }
    interiorBeige.addLoft(backLeatherRings, true, true);
    bodyCarbon.addLoft(backCarbonRings, false, false);

    // Inserciones acanaladas en Alcántara Cream Beige en respaldo dorsal y almohadilla de cabeza
    for (let r = 0; r < 5; r++) {
      const ry0 = lerp(0.32, 0.68, r / 5);
      const ry1 = ry0 + 0.058;
      const rx = lerp(-0.26, -0.325, (r + 0.5) / 5);
      interiorCream.addBox(rx, rx + 0.024, ry0, ry1, sz - 0.105, sz + 0.105);
    }
    // Almohadilla anatómica del reposacabezas en Alcántara Cream Beige
    interiorCream.addBox(-0.365, -0.335, 0.88, 1.00, sz - 0.088, sz + 0.088);

    // Dos pasacintas metálicos de aluminio cepillado en la zona de hombros para los arneses
    for (const hz of [-0.072, 0.072]) {
      bodyMetal.addBox(-0.385, -0.328, 0.785, 0.832, sz + hz - 0.032, sz + hz + 0.032);
      bodyTrimDark.addBox(-0.388, -0.325, 0.793, 0.824, sz + hz - 0.022, sz + hz + 0.022);
    }

    // Arneses FIA de 6 puntos en tono Saddle Mocha/Cognac con hebilla central rotativa en oro/aluminio
    for (const hz of [-0.072, 0.072]) {
      // Tirantes desde la barra trasera de la jaula atravesando el baquet y bajando al abdomen
      interiorMocha.addCurvedPipe(
        [
          [-0.50, 0.78, sz + hz],
          [-0.34, 0.81, sz + hz],
          [-0.27, 0.60, sz + hz * 0.92],
          [-0.18, 0.39, sz + hz * 0.68],
          [-0.08, 0.275, sz + hz * 0.32],
        ],
        0.015,
        0.015,
        6,
        1,
      );
      // Ajustadores metálicos de pecho
      bodyMetal.addBox(-0.26, -0.23, 0.54, 0.57, sz + hz * 0.9 - 0.022, sz + hz * 0.9 + 0.022);
    }
    // Cinturón pélvico y submarino + hebilla rotativa CNC
    interiorMocha.addTube([-0.10, 0.265, sz - 0.17], [-0.07, 0.275, sz + 0.17], 0.014, 0.014, 6);
    interiorMocha.addTube([0.06, 0.258, sz], [-0.07, 0.275, sz], 0.012, 0.012, 6);
    bodyGold.addTube([-0.085, 0.272, sz], [-0.068, 0.286, sz], 0.024, 0.024, 14);
  }

  // Espejo retrovisor interior panorámico GT3 en el borde superior del parabrisas
  bodyTrimDark.addTube([0.38, 1.205, 0.0], [0.40, 1.155, 0.0], 0.0065, 0.0065, 6);
  bodyTrimDark.addBox(0.385, 0.408, 1.125, 1.164, -0.095, 0.095);
  bodyMirrorGlass.addQuad(
    [0.383, 1.129, -0.088],
    [0.383, 1.129, 0.088],
    [0.383, 1.160, 0.088],
    [0.383, 1.160, -0.088],
    [-1, 0, 0],
  );

  // 7.9) JAULA ANTIVUELCO FIA GT3 COMPLETA EN ACERO CROMO-MOLIBDENO NEGRO SATINADO (pegada al pilar A, 0 obstrucción de vista)
  {
    const rcR = 0.0175;
    for (const side of [-1, 1]) {
      // Arco principal detrás de los baquets (x = -0.50)
      bodyTrimDark.addTube([-0.50, 0.18, side * 0.64], [-0.50, 1.175, side * 0.51], rcR, rcR, 10);
      // Larguero superior lateral pegado al techo
      bodyTrimDark.addTube([-0.50, 1.175, side * 0.51], [0.33, 1.192, side * 0.535], rcR * 0.9, rcR * 0.9, 10);
      // Bajante frontal curvado abrazando por dentro el pilar A real (vista panorámica limpia desde cockpit!)
      const cageAPts = [];
      for (let i = 0; i <= 8; i++) {
        const t = i / 8;
        const cx = lerp(0.33, 0.80, t);
        const cy =
          lerp(1.192, 0.80, t) +
          Math.sin(t * Math.PI) * 0.024;
        const cz = side * lerp(0.535, topEdgeZ(0.82) - 0.082, t);
        cageAPts.push([cx, cy, cz]);
      }
      bodyTrimDark.addCurvedPipe(cageAPts, rcR * 0.9, rcR * 0.9, 10, 1);
      // Barra lateral anti-intrusión en puerta
      bodyTrimDark.addTube([-0.50, 0.52, side * 0.65], [0.76, 0.36, side * 0.68], rcR * 0.88, rcR * 0.88, 8);
      // Tirantes traseros bajando hacia las torretas de suspensión trasera (visibles por la luneta fastback!)
      bodyTrimDark.addTube([-0.50, 1.15, side * 0.49], [-1.34, 0.78, side * 0.46], rcR * 0.92, rcR * 0.92, 10);
    }
    // Travesaño superior del arco principal, barra horizontal de arneses y cruceta diagonal en X
    bodyTrimDark.addTube([-0.50, 1.175, -0.51], [-0.50, 1.175, 0.51], rcR, rcR, 10);
    bodyTrimDark.addTube([-0.50, 0.78, -0.57], [-0.50, 0.78, 0.57], rcR * 0.95, rcR * 0.95, 10);
    bodyTrimDark.addTube([-0.50, 1.16, -0.49], [-0.50, 0.24, 0.60], rcR * 0.85, rcR * 0.85, 8);
    bodyTrimDark.addTube([-0.50, 1.16, 0.49], [-0.50, 0.24, -0.60], rcR * 0.85, rcR * 0.85, 8);
    // Travesaño superior delantero pegado al borde superior del parabrisas (fuera del campo visual)
    bodyTrimDark.addTube([0.33, 1.196, -0.535], [0.33, 1.196, 0.535], rcR * 0.8, rcR * 0.8, 8);
  }
}

// ============================================================================
// 8. VANO MOTOR TRASERO FLAT-6 4.2L ATMOSFÉRICO (VISIBLE BAJO LA LUNETA FASTBACK)
// ============================================================================
{
  // Cuna trasera y cerramientos laterales en carbono tapando las ruedas desde la luneta
  bodyCarbon.addBox(-1.66, -0.64, 0.24, 0.62, -0.48, 0.48);
  for (const side of [-1, 1]) {
    bodyCarbon.addBox(-1.62, -0.64, 0.24, 0.86, side * 0.47, side * 0.55);
    // Bancadas horizontales opuestas Boxer-6 en aluminio en la parte baja
    bodyMetal.addBox(-1.54, -0.92, 0.40, 0.58, side * 0.18, side * 0.44);
  }

  // Gran caja de resonancia / plenum de admisión central en fibra de carbono del Flat-6 GT3 R
  const plenumRings = [
    [
      [-1.52, 0.64, -0.22],
      [-1.52, 0.78, -0.18],
      [-1.52, 0.81, 0.0],
      [-1.52, 0.78, 0.18],
      [-1.52, 0.64, 0.22],
    ],
    [
      [-0.86, 0.66, -0.25],
      [-0.86, 0.82, -0.20],
      [-0.86, 0.85, 0.0],
      [-0.86, 0.82, 0.20],
      [-0.86, 0.66, 0.25],
    ],
  ];
  bodyCarbon.addLoft(plenumRings, true, true);

  // Placa central superior en titanio/oro champán sobre el plenum + 6 trompetas de admisión (3 por lado)
  bodyMetal.addBox(-1.42, -0.96, 0.82, 0.858, -0.085, 0.085);
  for (const side of [-1, 1]) {
    for (const rx of [-1.42, -1.20, -0.98]) {
      bodyMetal.addCurvedPipe(
        [
          [rx, 0.76, side * 0.19],
          [rx, 0.71, side * 0.33],
          [rx, 0.57, side * 0.36],
        ],
        0.026,
        0.024,
        10,
        1,
      );
      // Abrazadera dorada anodizada en cada conducto de admisión
      bodyGold.addTube(
        [rx, 0.742, side * 0.22],
        [rx, 0.728, side * 0.26],
        0.029,
        0.029,
        10,
      );
    }
    // Cruceta estructural de refuerzo en X de titanio sobre el vano trasero
    bodyMetal.addTube(
      [-0.68, 0.90, side * 0.44],
      [-1.54, 0.83, -side * 0.44],
      0.014,
      0.014,
      8,
    );
  }

  // Depósito cilíndrico de aluminio de cárter seco delante del bloque Boxer + tapón dorado
  bodyMetal.addTube([-0.76, 0.62, -0.24], [-0.76, 0.86, -0.24], 0.075, 0.075, 18);
  bodyGold.addTube([-0.76, 0.86, -0.24], [-0.76, 0.888, -0.24], 0.024, 0.022, 12);
}

// ============================================================================
// 9. RUEDAS SLICK LIMPIAS (0 LOGOS), LLANTAS FORJADAS CENTER-LOCK 992 GT3 R (10 BRAZOS EN Y) Y FRENOS PCCB
// ============================================================================
{
  const rTire = WHEEL_R; // 0.345 m
  const rRim = 0.244; // Llanta 18" GT3 de competición con perfil slick generoso
  const halfW = 0.162; // 324 mm de ancho slick GT3
  const N_RAD = 36;

  // Neumático slick 100% limpio con hombros redondeados realistas (cero letras ni marcas)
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

  // Garganta escalonada de llanta forjada + aro exterior pulido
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

  // Cubo central + tuerca monotuerca (Center-Lock) Porsche Motorsport
  wheelRim.addTube([0, 0, -0.082], [0, 0, 0.082], 0.068, 0.068, 20);
  wheelRim.addTube([0, 0, -0.112], [0, 0, 0.112], 0.036, 0.036, 6);

  // 5 radios dobles en Y (10 puntas finas cóncavas típicas del 992 GT3 R, simétricas en ±Z para izq/der)
  for (const faceSign of [-1, 1]) {
    const zHub = faceSign * 0.064;
    const zFork = faceSign * 0.092;
    const zLip = faceSign * (halfW * 0.76);
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      const ca = Math.cos(a),
        sa = Math.sin(a);
      // Tronco radial desde el centro cóncavo
      wheelRim.addTube(
        [ca * 0.056, sa * 0.056, zHub],
        [ca * 0.118, sa * 0.118, zFork],
        0.0135,
        0.0115,
        8,
      );
      // Bifurcación en Y abierta hasta el aro de 18"
      for (const da of [-0.265, 0.265]) {
        const ab = a + da;
        wheelRim.addTube(
          [ca * 0.114, sa * 0.114, zFork],
          [Math.cos(ab) * (rRim - 0.014), Math.sin(ab) * (rRim - 0.014), zLip],
          0.0102,
          0.0085,
          8,
        );
      }
    }
  }

  // Disco carbocerámico ventilado PCCB de 390 mm + campana central mecanizada
  const discRings = [];
  for (const dz of [-0.018, 0.018]) {
    const ring = [];
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      ring.push([Math.cos(a) * 0.206, Math.sin(a) * 0.206, dz]);
    }
    discRings.push(ring);
  }
  wheelBrakeDisc.addLoft(discRings, true, true);
}

// 4 Pinzas de freno monobloque de 6 pistones en Oro Champán PCCB (fijas al chasis en cada buje)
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
  bodyGold.addLoft(calRings, true, true);
}

// ============================================================================
// EMPAQUETADO BINARIO GLB 2.0
// ============================================================================
const parts = [
  { name: "body_chassis", prim: bodyBlack, matIdx: 0 },
  { name: "body_aero_carbon", prim: bodyCarbon, matIdx: 1 },
  { name: "body_trim_dark", prim: bodyTrimDark, matIdx: 2 },
  { name: "glass_cabin", prim: glassCabin, matIdx: 3 },
  { name: "glass_headlight_lenses", prim: glassHeadlight, matIdx: 4 },
  { name: "body_headlights", prim: headlights, matIdx: 5 },
  { name: "body_taillights", prim: taillights, matIdx: 6 },
  { name: "body_interior_beige", prim: interiorBeige, matIdx: 7 },
  { name: "body_interior_cream", prim: interiorCream, matIdx: 8 },
  { name: "body_interior_mocha", prim: interiorMocha, matIdx: 9 },
  { name: "body_metal_parts", prim: bodyMetal, matIdx: 10 },
  { name: "body_cockpit_leds", prim: cockpitLeds, matIdx: 11 },
  { name: "body_calipers_gold", prim: bodyGold, matIdx: 12 },
  { name: "body_mirror_glass", prim: bodyMirrorGlass, matIdx: 13 },
  { name: "wheel_tire", prim: wheelTire, matIdx: 14 },
  { name: "wheel_rim", prim: wheelRim, matIdx: 15 },
  { name: "wheel_brake_disc", prim: wheelBrakeDisc, matIdx: 16 },
];

const materials = [
  {
    name: "paint_jet_black",
    pbrMetallicRoughness: {
      baseColorFactor: [0.022, 0.023, 0.027, 1.0],
      metallicFactor: 0.24,
      roughnessFactor: 0.09,
    },
    extras: { matId: 8, coat: 0.96 },
  },
  {
    name: "carbon_aero",
    pbrMetallicRoughness: {
      baseColorFactor: [0.056, 0.059, 0.066, 1.0],
      metallicFactor: 0.15,
      roughnessFactor: 0.28,
    },
    extras: { matId: 9, coat: 0.72 },
  },
  {
    name: "trim_satin_black",
    pbrMetallicRoughness: {
      baseColorFactor: [0.042, 0.044, 0.050, 1.0],
      metallicFactor: 0.08,
      roughnessFactor: 0.56,
    },
    extras: { matId: 12, coat: 0.05 },
  },
  {
    name: "glass_windshield",
    alphaMode: "BLEND",
    pbrMetallicRoughness: {
      baseColorFactor: [0.78, 0.83, 0.82, 0.20],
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
    name: "headlight_led",
    pbrMetallicRoughness: {
      baseColorFactor: [0.98, 0.99, 1.0, 1.0],
      metallicFactor: 0.0,
      roughnessFactor: 0.08,
    },
    emissiveFactor: [1.0, 0.98, 0.94],
    extras: { matId: 47, coat: 0.5 },
  },
  {
    name: "taillight_bar_992",
    pbrMetallicRoughness: {
      baseColorFactor: [0.90, 0.025, 0.025, 1.0],
      metallicFactor: 0.0,
      roughnessFactor: 0.10,
    },
    emissiveFactor: [0.96, 0.03, 0.03],
    extras: { matId: 48, coat: 0.82 },
  },
  {
    name: "leather_luxor_beige",
    pbrMetallicRoughness: {
      baseColorFactor: [0.76, 0.64, 0.48, 1.0],
      metallicFactor: 0.04,
      roughnessFactor: 0.42,
    },
    extras: { matId: 12, coat: 0.12 },
  },
  {
    name: "alcantara_cream_beige",
    pbrMetallicRoughness: {
      baseColorFactor: [0.86, 0.77, 0.63, 1.0],
      metallicFactor: 0.02,
      roughnessFactor: 0.68,
    },
    extras: { matId: 12, coat: 0.0 },
  },
  {
    name: "leather_saddle_mocha",
    pbrMetallicRoughness: {
      baseColorFactor: [0.35, 0.25, 0.17, 1.0],
      metallicFactor: 0.04,
      roughnessFactor: 0.52,
    },
    extras: { matId: 12, coat: 0.06 },
  },
  {
    name: "metal_brushed_titanium",
    pbrMetallicRoughness: {
      baseColorFactor: [0.77, 0.78, 0.80, 1.0],
      metallicFactor: 0.88,
      roughnessFactor: 0.21,
    },
    extras: { matId: 6, coat: 0.25 },
  },
  {
    name: "display_cockpit_leds",
    pbrMetallicRoughness: {
      baseColorFactor: [0.24, 0.84, 0.98, 1.0],
      metallicFactor: 0.0,
      roughnessFactor: 0.10,
    },
    emissiveFactor: [0.24, 0.84, 0.98],
    extras: { matId: 47, coat: 0.3 },
  },
  {
    name: "caliper_pccb_gold",
    pbrMetallicRoughness: {
      baseColorFactor: [0.85, 0.66, 0.22, 1.0],
      metallicFactor: 0.46,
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
    name: "rim_forged_satin_platinum",
    pbrMetallicRoughness: {
      baseColorFactor: [0.70, 0.71, 0.74, 1.0],
      metallicFactor: 0.88,
      roughnessFactor: 0.22,
    },
    extras: { matId: 2, coat: 0.48 },
  },
  {
    name: "brake_disc_pccb",
    pbrMetallicRoughness: {
      baseColorFactor: [0.26, 0.27, 0.29, 1.0],
      metallicFactor: 0.82,
      roughnessFactor: 0.28,
    },
    extras: { matId: 0, coat: 0.0 },
  },
];

// Rebaje de suspensión (-2.4 cm en carrocería, cristales e interior)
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

let totalVerts = 0;
let totalTris = 0;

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
    generator: "Carreras Scratch Car Builder - Munich Sports Nachtfalke GT3 R",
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
  "models/cars/models/munich_sports_nachtfalke_gt3_r_part01.glb",
);
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, glb);
console.log(
  `GLB generado: ${outPath} (${(glb.length / 1024).toFixed(1)} KB, ${meshes.length} mallas, ${totalVerts} vértices, ${totalTris} triángulos)`,
);
