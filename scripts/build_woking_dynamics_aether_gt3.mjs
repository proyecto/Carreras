"use strict";
/**
 * Genera desde cero el modelo 3D GLB 2.0 del Woking Dynamics — Aether GT3
 * (`models/cars/models/woking_dynamics_aether_gt3_part01.glb`).
 *
 * Réplica procedural 100% PBR sin texturas ni publicidades inspirada en el 720S GT3:
 *   - Largo:   4,66 m (X: -2.26 .. +2.40)
 *   - Ancho:   2,04 m (Z: -1.02 .. +1.02 widebody GT3)
 *   - Alto:    1,182 m cúpula Monocage II / 1,205 m alerón swan-neck
 *   - Batalla: 2,684 m (Eje delantero X=+1.347, eje trasero X=-1.337)
 *   - Exterior: Azul Curacao / Vega Metálico (#0c68e8) con laca espejo + fibra de carbono:
 *     icónicas cuencas oculares hundidas ("eye-socket headlights") divididas por una cuchilla
 *     horizontal LED flotante con toma de aire inferior, morro tiburón limpio sin parrilla
 *     superior sobre gran splitter de carbono con doble flick/canard, puertas diedras de
 *     doble piel ("double-skin") canalizando el aire sin cajones laterales externos, cúpula
 *     de cristal en lágrima 360° tipo caza con contrafuertes acristalados (flying buttresses),
 *     finos arcos LED curvos traseros 720S, doble escape alto de titanio flanqueando los
 *     soportes swan-neck del alerón contorneado y difusor Venturi de 6 aletas.
 *   - Interior abierto Monocage II en Cuero Porcelain Cream, Alcántara Slate y carbono visto
 *     con arneses y acentos Naranja Papaya: 2 baquets FIA bicolor, consola asimétrica 720S
 *     orientada al piloto, cuadro digital DDU plegable, volante hexagonal abierto F1/GT3,
 *     pedalera CNC, extintor y motor V8 4.0L M840T Biturbo con doble chargecooler de aluminio.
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
    const ring0 = [],
      ring1 = [];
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
        next.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25, a[2] * 0.75 + b[2] * 0.25]);
        next.push([a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75, a[2] * 0.25 + b[2] * 0.75]);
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
        const a = grid[r][c],
          b = grid[r + 1][c],
          d = grid[r][c + 1];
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
        const p = grid[r][c],
          n = norms[r][c];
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
        const a = rings[r][i],
          b = rings[r + 1][i],
          c = rings[r][j];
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
        const p = rings[r][i],
          n = norms[r][i];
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
const bodyBlue = new PrimBuilder(); // 0: Pintura Azul Curacao / Ludus Metálico
const bodyCarbon = new PrimBuilder(); // 1: Fibra de carbono vista twill 2x2 (Monocage II, eye-sockets, alerón swan-neck)
const bodyTrimDark = new PrimBuilder(); // 2: Negro técnico satinado (fosas oculares, rejillas, jaula FIA)
const glassCabin = new PrimBuilder(); // 3: Cúpula Monocage II 360° en lágrima + contrafuertes acristalados
const glassHeadlight = new PrimBuilder(); // 4: Viseras aerodinámicas de las cuencas oculares 720S
const headlights = new PrimBuilder(); // 5: Cuchillas LED horizontales flotantes en las cuencas oculares
const taillights = new PrimBuilder(); // 6: Finos arcos LED curvos traseros 720S + luz lluvia FIA
const interiorPorcelain = new PrimBuilder(); // 7: Cuero Nappa Porcelain Cream / Arena clara
const interiorSlate = new PrimBuilder(); // 8: Alcántara Slate Gris Azulado oscuro antirreflejos
const interiorPapaya = new PrimBuilder(); // 9: Arneses FIA y detalles Naranja Papaya
const bodyMetal = new PrimBuilder(); // 10: Titanio / Aluminio CNC (escapes altos, chargecoolers V8, pedales)
const cockpitLeds = new PrimBuilder(); // 11: Pantalla plegable DDU y telemetría cian
const bodyCalipers = new PrimBuilder(); // 12: Pinzas de freno Naranja Papaya McLaren
const bodyMirrorGlass = new PrimBuilder(); // 13: Espejos retrovisores físicos
const wheelTire = new PrimBuilder(); // 14: Neumático slick limpio
const wheelRim = new PrimBuilder(); // 15: Llanta forjada 5 radios dobles Bronce Champán Satinado
const wheelBrakeDisc = new PrimBuilder(); // 16: Disco carbocerámico perforado

// ---- Dimensiones anatómicas 720S GT3 (4.66 m x 2.04 m x 1.18 m, batalla 2.684 m) ----
const X_REAR = -2.20;
const X_FRONT = 2.38;
const WHEEL_R = 0.346;
const RIDE_DROP = 0.024;
const XF_HUB = 1.347;
const XR_HUB = -1.337;
const HUBS = [
  { x: XF_HUB, y: WHEEL_R, z: -0.845, front: true, side: -1 },
  { x: XF_HUB, y: WHEEL_R, z: 0.845, front: true, side: 1 },
  { x: XR_HUB, y: WHEEL_R, z: -0.840, front: false, side: -1 },
  { x: XR_HUB, y: WHEEL_R, z: 0.840, front: false, side: 1 },
];

// Planta fluida en gota de agua del 720S GT3: morro afilado de tiburón, cintura limpia de doble piel y cola estrechada aerodinámica
const HW_CURVE = [
  [-2.20, 0.78],
  [-1.98, 0.92],
  [-1.65, 0.995],
  [-1.337, 1.020], // Aleta trasera fluida 720S GT3
  [-0.85, 0.990],
  [-0.25, 0.952], // Cintura orgánica limpia (double-skin door)
  [0.45, 0.958],
  [0.98, 1.005],
  [1.347, 1.022], // Aleta delantera ancha GT3
  [1.70, 0.985],
  [2.00, 0.905],
  [2.22, 0.770],
  [2.33, 0.610],
  [2.38, 0.470],
];

function hwAt(x) {
  return evalCurve(HW_CURVE, x);
}

// Cintura ultra-baja y fluida del 720S con arcos de rueda esculturales y morro tiburón muy bajo
function beltYAt(x) {
  if (x <= 0.90) {
    const pts = [
      [-2.20, 0.805], // Cola curvada 720S
      [-1.80, 0.855],
      [-1.337, 0.895], // Hombro trasero sobre rueda
      [-0.85, 0.840],
      [-0.20, 0.775], // Cintura muy baja de la cúpula de cristal 720S!
      [0.50, 0.778],
      [0.90, 0.808],
    ];
    return evalCurve(pts, x);
  }
  const t = clamp((x - 0.90) / (X_FRONT - 0.90), 0, 1);
  const baseDrop = 0.808 - 0.515 * Math.pow(t, 1.95);
  const frontArchCrest = 0.072 * Math.exp(-Math.pow((x - 1.36) / 0.38, 2));
  return baseDrop + frontArchCrest;
}

const SIDE_TOP_TUMBLE = Math.sin(Math.PI * 0.86) * 0.040 - 0.088;
function topEdgeZ(x) {
  return hwAt(x) + SIDE_TOP_TUMBLE;
}

function flankZAbs(x, v) {
  const hw = hwAt(x);
  // Canal aerodinámico superior de "doble piel" (Double-Skin Door del 720S):
  // Hundimiento suave en la mitad alta de la puerta (v = 0.55..0.92) que guía el aire hacia el hombro trasero oculto!
  const doubleSkinUpper =
    -0.072 *
    smoothstep(-0.88, -0.58, x) *
    (1 - smoothstep(0.45, 0.82, x)) *
    Math.sin(clamp((v - 0.32) / 0.62, 0, 1) * Math.PI);
  // Entalladura baja limpia tras el arco delantero
  const lowerUndercut =
    -0.042 *
    smoothstep(-0.65, 0.25, x) *
    (1 - smoothstep(0.75, 0.98, x)) *
    (1 - smoothstep(0.15, 0.58, v));
  const tumble =
    Math.sin(v * Math.PI * 0.86) * 0.040 - (1 - v) * (1 - v) * 0.044;
  const topRoll = v > 0.64 ? -0.088 * Math.pow((v - 0.64) / 0.36, 1.8) : 0;
  const weldFade = 1 - smoothstep(0.88, 1.0, v);
  return hw + (doubleSkinUpper + lowerUndercut) * weldFade + tumble + topRoll;
}

// Fosa central ancha GT3 de extracción de radiador + cuencas oculares hundidas ("Eye-Sockets") del 720S!
function hoodSculptDepth(x, z) {
  const az = Math.abs(z);
  let d = 0;
  // 1) Extractor central doble 720S GT3 en el capó (x = 1.32 .. 1.84, z = ±0.04 .. ±0.30)
  if (x > 1.28 && x < 1.88) {
    const tx = smoothstep(1.28, 1.40, x) * (1 - smoothstep(1.72, 1.88, x));
    const tz = smoothstep(0.035, 0.075, az) * (1 - smoothstep(0.25, 0.32, az));
    d -= 0.054 * tx * tz;
  }
  // 2) ICÓNICAS CUENCAS OCULARES HUNDIDAS ("EYE-SOCKETS") DEL 720S (x = 1.82 .. 2.24, z = ±0.45 .. ±0.82)
  if (x > 1.78 && x < 2.28 && az > 0.40) {
    const uX = (x - 2.04) / 0.21;
    const uZ = (az - 0.63) / 0.18;
    const r2 = uX * uX + uZ * uZ;
    if (r2 < 1.0) {
      d -= 0.068 * Math.pow(1 - r2, 1.45);
    }
  }
  return d;
}

function hoodSurfaceY(x, z) {
  const yE = beltYAt(x);
  const ze = Math.max(0.06, topEdgeZ(x));
  const zn = clamp(Math.abs(z) / ze, 0, 1);
  const tFront = clamp((x - 0.90) / (X_FRONT - 0.90), 0, 1);
  const archCrown =
    0.042 *
    Math.sin(Math.pow(zn, 1.32) * Math.PI) *
    smoothstep(0.42, 0.72, zn) *
    Math.sin(clamp(tFront * 1.12, 0, 1) * Math.PI);
  const centerValley =
    -0.056 *
    Math.pow(1 - smoothstep(0.0, 0.66, zn), 1.35) *
    Math.sin(Math.pow(tFront, 0.78) * Math.PI * 0.92);
  return yE + archCrown + centerValley + hoodSculptDepth(x, z);
}

// Cúpula en lágrima Monocage II tipo caza de combate (estrecha y muy acristalada, cima Y = 1.182 m en X = +0.08)
const ROOF_X_FRONT = 0.52;
const ROOF_X_REAR = -0.34;
function roofYCenter(x) {
  return 1.206 - 0.140 * Math.pow(x - 0.08, 2);
}
function roofYEdge(x) {
  return roofYCenter(x) - 0.034;
}
function roofZEdge(x) {
  // Se estrecha notablemente hacia atrás formando la lágrima aerodinámica del 720S
  return 0.525 - 0.055 * clamp((0.15 - x) / 0.65, -0.3, 1.2);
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
// 1. FLANCOS ESCULPIDOS "DOUBLE-SKIN" EN AZUL CURACAO + TALONERAS FINAS DE CARBONO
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
      const yFloor = x < -1.80 ? lerp(0.090, 0.23, (-1.80 - x) / (-1.80 - X_REAR)) : 0.090;
      const yBot = Math.max(yFloor, wheelArchCutY(x, hw));
      const row = [];
      for (let j = 0; j <= NV; j++) {
        const v = j / NV;
        row.push([x, lerp(yBot, yBelt, v), side * flankZAbs(x, v)]);
      }
      grid.push(row);
    }
    bodyBlue.addGrid(grid, side === -1);

    bodyTrimDark.addWheelWellLiner(XF_HUB, WHEEL_R + RIDE_DROP, WHEEL_R + 0.032, 0.55, 0.99, side, 32);
    bodyTrimDark.addWheelWellLiner(XR_HUB, WHEEL_R + RIDE_DROP, WHEEL_R + 0.032, 0.54, 1.00, side, 32);

    // Toma de radiador oculta bajo el pliegue superior de doble piel de la puerta (x = -0.86 .. -0.52, y = 0.62 .. 0.81)
    bodyCarbon.addBox(-0.86, -0.52, 0.60, 0.80, side * 0.82, side * 0.915);
    // Cuchilla guía horizontal de carbono en la entrada del conducto double-skin
    bodyCarbon.addBox(-0.85, -0.46, 0.70, 0.715, side * 0.83, side * 0.945);

    // Talonera inferior ultra-afilada 720S GT3 con aleta vertical final delante de la rueda trasera
    const sillRings = [];
    for (let ix = 0; ix <= 12; ix++) {
      const sx = lerp(-0.92, 0.92, ix / 12);
      const zIn = side * 0.83;
      const zOut = side * (hwAt(sx) + 0.022);
      const ring = [
        [sx, 0.080, zIn],
        [sx, 0.080, zOut],
        [sx, 0.098, zOut],
        [sx, 0.114, side * (hwAt(sx) - 0.012)],
        [sx, 0.114, zIn],
      ];
      sillRings.push(side > 0 ? ring : ring.slice().reverse());
    }
    bodyCarbon.addLoft(sillRings, true, true);

    // Aleta vertical aerodinámica delante del neumático trasero
    const finPoly = [
      [-0.93, 0.082],
      [-0.76, 0.082],
      [-0.85, 0.275],
      [-0.94, 0.295],
    ];
    bodyCarbon.addLoft(
      [
        finPoly.map(([fx, fy]) => [fx, fy, side * (hwAt(-0.88) - 0.004)]),
        finPoly.map(([fx, fy]) => [fx, fy, side * (hwAt(-0.88) + 0.015)]),
      ],
      true,
      true,
    );

    // Aleta extractora abierta tras la rueda delantera (rasgo agresivo 720S GT3)
    bodyCarbon.addBox(0.88, 0.97, 0.14, 0.58, side * 0.91, side * 0.985);
  }
}

// ============================================================================
// 2. MORRO DE TIBURÓN 720S GT3 + CUENCAS OCULARES HUNDIDAS ("EYE-SOCKETS") CON CUCHILLA LED FLOTANTE
// ============================================================================
{
  const NX = 54;
  const NZ = 48;
  const hoodGrid = [];
  for (let i = 0; i <= NX; i++) {
    const x = lerp(0.90, X_FRONT, i / NX);
    const ze = topEdgeZ(x);
    const row = [];
    for (let j = 0; j <= NZ; j++) {
      const z = lerp(-ze, ze, j / NZ);
      row.push([x, hoodSurfaceY(x, z), z]);
    }
    hoodGrid.push(row);
  }
  bodyBlue.addGrid(hoodGrid, true);

  for (const side of [-1, 1]) {
    // Revestimiento en carbono de los dos canales centrales de extracción del capó 720S GT3
    const ventFloor = [];
    for (let ix = 0; ix <= 8; ix++) {
      const u = ix / 8;
      const vx = lerp(1.33, 1.82, u);
      const zA = Math.min(side * 0.055, side * lerp(0.29, 0.22, u));
      const zB = Math.max(side * 0.055, side * lerp(0.29, 0.22, u));
      const row = [];
      for (let iz = 0; iz <= 6; iz++) {
        const vz = lerp(zA, zB, iz / 6);
        row.push([vx, hoodSurfaceY(vx, vz) + 0.002, vz]);
      }
      ventFloor.push(row);
    }
    bodyCarbon.addGrid(ventFloor, true);

    // Branquias dentadas de carbono enrasadas sobre las aletas delanteras (x = 1.18 .. 1.52)
    const louverBed = [];
    for (let ix = 0; ix <= 6; ix++) {
      const lx = lerp(1.18, 1.53, ix / 6);
      const zA = Math.min(side * 0.68, side * 0.80);
      const zB = Math.max(side * 0.68, side * 0.80);
      louverBed.push([
        [lx, hoodSurfaceY(lx, zA) + 0.0015, zA],
        [lx, hoodSurfaceY(lx, zB) + 0.0015, zB],
      ]);
    }
    bodyTrimDark.addGrid(louverBed, true);
    for (let k = 0; k < 6; k++) {
      const lx = lerp(1.20, 1.51, k / 5);
      const zA = Math.min(side * 0.685, side * 0.795);
      const zB = Math.max(side * 0.685, side * 0.795);
      const yA = hoodSurfaceY(lx, zA),
        yB = hoodSurfaceY(lx, zB);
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

    // CUENCAS OCULARES HUNDIDAS ("EYE-SOCKET HEADLIGHTS") INCONFUNDIBLES DEL 720S
    // Interior oscuro en carbono de la cuenca almendrada + cuchilla LED horizontal flotante que la divide en dos + proyector LED
    const sockCx = 2.04,
      sockCz = side * 0.63;
    const sockGrid = [];
    const lensGrid = [];
    for (let ir = 0; ir <= 6; ir++) {
      const rf = ir / 6;
      const rowS = [],
        rowL = [];
      for (let ia = 0; ia <= 18; ia++) {
        const a = (ia / 18) * Math.PI * 2;
        const lx = Math.cos(a) * 0.195 * rf;
        const lz = Math.sin(a) * 0.155 * rf;
        const wx = sockCx + lx - side * lz * 0.22;
        const wz = sockCz + lz + side * lx * 0.10;
        const ySurf = hoodSurfaceY(wx, wz);
        // La superficie exterior sin hundir para la visera de cristal rasa al capó
        const yFlush = ySurf - hoodSculptDepth(wx, wz);
        rowS.push([wx, ySurf + 0.003, wz]);
        rowL.push([wx, lerp(ySurf + 0.01, yFlush + 0.003, 0.82), wz]);
      }
      sockGrid.push(rowS);
      lensGrid.push(rowL);
    }
    bodyTrimDark.addGrid(sockGrid, true);
    glassHeadlight.addGrid(lensGrid, true);

    // Cuchilla horizontal LED DRL flotante cruzando de lado a lado toda la cuenca ocular del 720S!
    const eyeBladePts = [
      [2.19, side * 0.47],
      [2.13, side * 0.57],
      [2.04, side * 0.66],
      [1.92, side * 0.75],
      [1.83, side * 0.78],
    ].map(([px, pz]) => {
      const yFlush = hoodSurfaceY(px, pz) - hoodSculptDepth(px, pz);
      return [px, yFlush - 0.018, pz];
    });
    headlights.addCurvedPipe(eyeBladePts, 0.0078, 0.0055, 8, 2);

    // Módulo proyector Matrix LED encima de la cuchilla flotante (la mitad inferior de la cuenca es toma de aire!)
    const pyFlush = hoodSurfaceY(2.03, side * 0.62) - hoodSculptDepth(2.03, side * 0.62);
    headlights.addSphere(2.03, pyFlush - 0.008, side * 0.62, 0.021, 8, 12);
  }
}

// ============================================================================
// 3. FRONTAL SHARK-NOSE LIMPIO DEL 720S GT3 + BOCA INFERIOR BAJA + GRAN SPLITTER Y FLICKS/CANARDS
// ============================================================================
{
  bodyTrimDark.addBox(X_FRONT - 0.20, X_FRONT - 0.03, 0.090, 0.27, -0.64, 0.64);

  // Morro tiburón liso en Azul Curacao sin parrilla superior (toda la refrigeración entra bajo el labio y por las cuencas oculares!)
  const sharkNose = [];
  for (let iv = 0; iv <= 10; iv++) {
    const v = iv / 10;
    const row = [];
    for (let j = 0; j <= 34; j++) {
      const s = lerp(-1, 1, j / 34);
      const zeTop = topEdgeZ(X_FRONT);
      const zBot = flankZAbs(X_FRONT, 0);
      const z = s * lerp(zBot, zeTop, v);
      // En v > 0.52 sobresale el pico afilado de tiburón del 720S; debajo (v < 0.52) se hunde la toma inferior de carbono
      const sharkBeak = smoothstep(0.35, 0.78, v) * (1 - smoothstep(0.88, 1.0, v)) * 0.085 * (1 - 0.35 * s * s);
      const lowerRecess = (1 - smoothstep(0.15, 0.55, v)) * -0.048;
      const x = X_FRONT + (1 - s * s) * 0.065 * v + sharkBeak + lowerRecess;
      const yTop = hoodSurfaceY(X_FRONT, clamp(z, -zeTop, zeTop));
      row.push([x, lerp(0.096, yTop, v), z]);
    }
    sharkNose.push(row);
  }
  bodyBlue.addGrid(sharkNose, false);

  // Toma aerodinámica inferior ancha y baja en carbono bajo el pico de tiburón (y = 0.096 .. 0.205)
  const lowIntake = [];
  for (let iv = 0; iv <= 4; iv++) {
    const v = iv / 4;
    const hwM = lerp(0.54, 0.46, v);
    const row = [];
    for (let iz = 0; iz <= 22; iz++) {
      const s = lerp(-1, 1, iz / 22);
      row.push([X_FRONT + (1 - s * s) * 0.020 - 0.028, lerp(0.096, 0.205, v), s * hwM]);
    }
    lowIntake.push(row);
  }
  bodyTrimDark.addGrid(lowIntake, false);

  // Gran splitter delantero 720S GT3 extendido con aletas laterales integradas (dive flicks)
  const splitRings = [];
  for (let j = 0; j <= 36; j++) {
    const s = lerp(-1, 1, j / 36);
    const a = Math.abs(s);
    const z = s * 0.96;
    const xFront = X_FRONT + 0.145 - Math.pow(a, 1.85) * 0.31;
    const xBack = xFront - 0.30;
    splitRings.push([
      [xBack, 0.096, z],
      [xFront - 0.012, 0.094, z],
      [xFront, 0.086, z],
      [xFront - 0.010, 0.077, z],
      [xBack, 0.077, z],
    ]);
  }
  bodyCarbon.addLoft(splitRings, true, true);

  // Correa de remolque FIA delantera en Naranja Papaya
  interiorPapaya.addBox(X_FRONT + 0.05, X_FRONT + 0.11, 0.105, 0.115, -0.02, 0.02);

  // Doble canard / flick aerodinámico envolvente 720S GT3
  for (const side of [-1, 1]) {
    for (const [yOff, xShift] of [
      [0.0, 0.0],
      [0.076, -0.050],
    ]) {
      const xF = 2.20 + xShift,
        xB = 1.92 + xShift;
      const vF = 0.24 + yOff,
        vB = 0.34 + yOff;
      const zInF = side * (flankZAbs(xF, vF) - 0.015);
      const zInB = side * (flankZAbs(xB, vB) - 0.015);
      const zOutF = side * (flankZAbs(xF, vF) + 0.074);
      const zOutB = side * (flankZAbs(xB, vB) + 0.082);
      const cA = [
        [xF, 0.168 + yOff, zInF],
        [xB, 0.242 + yOff, zInB],
        [xB, 0.253 + yOff, zInB],
        [xF, 0.178 + yOff, zInF],
      ];
      const cB = [
        [xF - 0.03, 0.182 + yOff, zOutF],
        [xB + 0.01, 0.262 + yOff, zOutB],
        [xB + 0.01, 0.272 + yOff, zOutB],
        [xF - 0.03, 0.192 + yOff, zOutF],
      ];
      bodyCarbon.addLoft(side === 1 ? [cA, cB] : [cB, cA], true, true);
    }
  }
}

// ============================================================================
// 4. CÚPULA 360° EN LÁGRIMA MONOCAGE II TIPO CAZA + FLYING BUTTRESSES ACRISTALADOS
// ============================================================================
{
  function roofFrontX(zn) {
    return ROOF_X_FRONT + (1 - zn * zn) * 0.08;
  }

  // Panel central del techo Monocage II en fibra de carbono brillante (las puertas diedras suben hasta el techo!)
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
    bodyCarbon.addGrid(grid, true);
  }

  for (const side of [-1, 1]) {
    // Pilares A ultrafinos en fibra de carbono (visibilidad panorámica Monocage II)
    const pAPts = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      pAPts.push([
        lerp(0.96, ROOF_X_FRONT + 0.01, t),
        lerp(beltYAt(0.96) - 0.004, roofYEdge(ROOF_X_FRONT) - 0.004, t) + Math.sin(t * Math.PI) * 0.026,
        side * lerp(topEdgeZ(0.96) - 0.048, roofZEdge(ROOF_X_FRONT) - 0.008, t),
      ]);
    }
    bodyCarbon.addCurvedPipe(pAPts, 0.018, 0.015, 10, 1);

    // Pilar B fino retrasado dejando paso a los contrafuertes acristalados 360°
    bodyCarbon.addTube(
      [-0.32, beltYAt(-0.32), side * (topEdgeZ(-0.32) - 0.055)],
      [ROOF_X_REAR + 0.02, roofYEdge(ROOF_X_REAR) - 0.008, side * (roofZEdge(ROOF_X_REAR) - 0.010)],
      0.015,
      0.013,
      8,
    );

    // CONTRAFUEGOS FLOTANTES ("FLYING BUTTRESSES") DEL 720S EN AZUL CURACAO:
    // Perfiles alares en lágrima que nacen del techo Monocage II y se funden suavemente dentro del hombro trasero!
    const buttressRings = [];
    for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      const bx = lerp(ROOF_X_REAR, -1.58, t);
      const by =
        lerp(roofYEdge(ROOF_X_REAR) - 0.008, beltYAt(-1.58) - 0.006, Math.pow(t, 0.90)) +
        Math.sin(t * Math.PI) * 0.022;
      const bz = side * lerp(roofZEdge(ROOF_X_REAR) - 0.015, topEdgeZ(-1.58) - 0.12, Math.pow(t, 0.80));
      const wZ = lerp(0.038, 0.055, t) * (1 - Math.pow(t, 6) * 0.5);
      const hY = lerp(0.018, 0.008, t);
      const ring = [
        [bx, by + hY, bz - wZ],
        [bx, by + hY * 0.7, bz + wZ],
        [bx, by - hY, bz + wZ * 0.8],
        [bx, by - hY * 0.8, bz - wZ * 0.8],
      ];
      buttressRings.push(side > 0 ? ring : ring.slice().reverse());
    }
    bodyBlue.addLoft(buttressRings, true, true);

    // Hombro exterior trasero cerrando desde el flanco (topEdgeZ) hacia la cubierta baja del motor V8 (x = -0.34 .. -2.20)
    const deckShoulder = [];
    for (let i = 0; i <= 16; i++) {
      const t = i / 16;
      const x = lerp(-0.34, X_REAR, t);
      const yOut = beltYAt(x);
      const zOut = side * topEdgeZ(x);
      const yIn = lerp(0.82, 0.805, t);
      const zIn = side * lerp(0.56, 0.50, t);
      deckShoulder.push(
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
    bodyBlue.addGrid(deckShoulder, true);
  }

  // Parabrisas en burbuja muy curvado tipo caza + limpiaparabrisas vertical
  {
    const wsGrid = [];
    for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      const hw = lerp(roofZEdge(ROOF_X_FRONT) - 0.008, topEdgeZ(0.96) - 0.050, t);
      const row = [];
      for (let j = 0; j <= 18; j++) {
        const s = lerp(-1, 1, j / 18);
        const s2 = s * s;
        const xTop = roofFrontX(Math.abs(s));
        const xBot = 0.96 + (1 - s2) * 0.16;
        const x = lerp(xTop, xBot, t);
        const yC =
          lerp(roofYCenter(xTop) - 0.005, beltYAt(0.96) + 0.008, t) +
          Math.sin(t * Math.PI) * 0.030;
        row.push([x, yC - s2 * 0.028, s * hw]);
      }
      wsGrid.push(row);
    }
    glassCabin.addGrid(wsGrid, true);
    bodyTrimDark.addTube([1.08, 0.818, 0.0], [0.58, 1.152, 0.01], 0.007, 0.006, 6);
  }

  // Ventanillas laterales continuas 360° en lágrima (desde x = +0.95 hasta x = -1.05 bajo el flying buttress!)
  for (const side of [-1, 1]) {
    const winXs = [-1.05, -0.80, -0.56, -0.34, -0.08, 0.22, 0.52, 0.74, 0.95];
    const winGrid = [];
    for (const x of winXs) {
      let yTop, zTopAbs;
      if (x >= ROOF_X_FRONT) {
        const u = (x - ROOF_X_FRONT) / (0.96 - ROOF_X_FRONT);
        yTop = lerp(roofYEdge(ROOF_X_FRONT) - 0.010, beltYAt(0.96) + 0.004, u) + Math.sin(u * Math.PI) * 0.022;
        zTopAbs = lerp(roofZEdge(ROOF_X_FRONT) - 0.010, topEdgeZ(0.96) - 0.050, u);
      } else if (x >= ROOF_X_REAR) {
        yTop = roofYEdge(x) - 0.010;
        zTopAbs = roofZEdge(x) - 0.010;
      } else {
        const u = (ROOF_X_REAR - x) / (ROOF_X_REAR - -1.06);
        yTop = lerp(roofYEdge(ROOF_X_REAR) - 0.010, beltYAt(-1.06) + 0.03, u);
        zTopAbs = lerp(roofZEdge(ROOF_X_REAR) - 0.012, topEdgeZ(-1.06) - 0.14, Math.pow(u, 0.8));
      }
      const uTail = x < -0.34 ? clamp((-0.34 - x) / 0.72, 0, 1) : 0;
      const yBot = beltYAt(x) + 0.004;
      const zBotAbs = lerp(topEdgeZ(x) - 0.048, topEdgeZ(-1.06) - 0.14, Math.pow(uTail, 1.4));
      winGrid.push([
        [x, yBot, side * zBotAbs],
        [x, lerp(yBot, yTop, 0.52), side * (lerp(zBotAbs, zTopAbs, 0.52) + 0.012)],
        [x, yTop, side * zTopAbs],
      ]);
    }
    glassCabin.addGrid(winGrid, side === -1);
  }

  // Luneta trasera en lágrima bajo el puente de los flying buttresses mostrando el V8 4.0L M840T
  {
    const rwGrid = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      const x = lerp(-1.58, ROOF_X_REAR, t);
      const y = lerp(0.822, roofYCenter(ROOF_X_REAR) - 0.008, Math.pow(t, 0.86));
      const hw = lerp(0.42, roofZEdge(ROOF_X_REAR) - 0.018, t);
      const row = [];
      for (let j = 0; j <= 10; j++) {
        const s = lerp(-1, 1, j / 10);
        row.push([x, y - s * s * 0.016, s * hw]);
      }
      rwGrid.push(row);
    }
    glassCabin.addGrid(rwGrid, true);

    // Cubierta trasera baja de rejilla/carbono (-2.20 .. -1.58) con labio aerodinámico curvado del 720S
    const tailDeck = [];
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      const x = lerp(X_REAR, -1.58, t);
      const row = [];
      for (let j = 0; j <= 10; j++) {
        const s = lerp(-1, 1, j / 10);
        const lip = (1 - t) * 0.018 * (1 - 0.4 * s * s);
        row.push([x, 0.808 + lip, s * 0.52]);
      }
      tailDeck.push(row);
    }
    bodyCarbon.addGrid(tailDeck, true);
  }
}

// ============================================================================
// 5. ZAGA CURVADA 720S GT3: FINOS ARCOS LED CURVOS, ESCAPES ALTOS DE TITANIO Y ALERÓN SWAN-NECK CONTORNEADO
// ============================================================================
{
  // Marco trasero y esquinas curvadas en Azul Curacao soldadas a 0.000 mm con los flancos en X_REAR
  for (const side of [-1, 1]) {
    const cheek = [];
    for (let iv = 0; iv <= 10; iv++) {
      const v = iv / 10;
      const y = lerp(0.22, 0.805, v);
      const zOut = side * flankZAbs(X_REAR, v);
      const zIn = side * Math.min(0.72, Math.abs(zOut) - 0.02);
      cheek.push(
        side > 0
          ? [
              [X_REAR - 0.02, y, zIn],
              [X_REAR, y, zOut],
            ]
          : [
              [X_REAR, y, zOut],
              [X_REAR - 0.02, y, zIn],
            ],
      );
    }
    bodyBlue.addGrid(cheek, true);
  }

  // Rejilla trasera completa oscura entre el difusor y el labio superior curvado del 720S
  bodyTrimDark.addBox(X_REAR - 0.02, X_REAR + 0.05, 0.35, 0.80, -0.74, 0.74);

  // FINOS ARCOS ÓPTICOS LED CURVADOS DEL 720S SIGUIENDO EL PERFIL ONDULADO DE LA COLA!
  for (const side of [-1, 1]) {
    const arcPts = [];
    for (let k = 0; k <= 12; k++) {
      const u = k / 12; // 0 = interior (z=±0.28) -> 1 = esquina exterior (z=±0.75)
      const z = side * lerp(0.28, 0.755, u);
      // Arco convexo elegante que sube y cae ligeramente hacia la esquina exterior (firma 100% McLaren 720S)
      const y = 0.745 + Math.sin(u * Math.PI * 0.82) * 0.048 - u * 0.018;
      const x = X_REAR - (1 - u * u) * 0.035 - 0.012 + Math.pow(Math.max(0, u - 0.75) / 0.25, 1.8) * 0.09;
      arcPts.push([x, y, z]);
    }
    taillights.addCurvedPipe(arcPts, 0.0085, 0.0075, 10, 1);
  }

  // DOS ESCAPES ALTOS EN TITANIO CEPILLADO EN LA PARTE SUPERIOR DE LA ZAGA (Y = 0.665, Z = ±0.20, rasgo puro 720S!)
  for (const side of [-1, 1]) {
    const ez = side * 0.195;
    const ey = 0.665;
    bodyCarbon.addTube([X_REAR + 0.04, ey, ez], [X_REAR - 0.035, ey, ez], 0.060, 0.058, 20, false);
    bodyMetal.addTube([X_REAR + 0.08, ey, ez], [X_REAR - 0.058, ey, ez], 0.048, 0.046, 20, false);
    bodyTrimDark.addTube([X_REAR + 0.06, ey, ez], [X_REAR - 0.054, ey, ez], 0.040, 0.039, 18, false);
  }
  // Luz central de lluvia FIA
  taillights.addBox(X_REAR - 0.045, X_REAR - 0.020, 0.39, 0.455, -0.028, 0.028);

  // Difusor trasero Venturi agresivo 720S GT3 + suelo plano
  {
    bodyCarbon.addBox(-1.62, X_FRONT - 0.18, 0.078, 0.098, -0.74, 0.74);
    const diffRamp = [];
    for (let ix = 0; ix <= 10; ix++) {
      const t = ix / 10;
      const x = lerp(-1.62, X_REAR - 0.055, t);
      const y = lerp(0.080, 0.348, t * t * 0.64 + t * 0.36);
      diffRamp.push([
        [x, y, -0.74],
        [x, y, 0.74],
      ]);
    }
    bodyCarbon.addGrid(diffRamp, true);
    bodyCarbon.addBox(X_REAR - 0.062, X_REAR, 0.338, 0.360, -0.75, 0.75);

    for (const fz of [-0.63, -0.42, -0.20, 0.20, 0.42, 0.63]) {
      const finRings = [];
      for (let ix = 0; ix <= 6; ix++) {
        const t = ix / 6;
        const x = lerp(-1.56, X_REAR - 0.068, t);
        const yTop = lerp(0.086, 0.345, t * t * 0.64 + t * 0.36);
        const yBot = lerp(0.078, 0.122, t * t);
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

  // ALERÓN SWAN-NECK CONTORNEADO 720S GT3 CON PILONES CENTRALES ESTRECHOS Y ENDPLATES ESCALONADOS
  {
    const wingY = 1.175;
    const wingHalfZ = 0.975;
    const chord = 0.305;
    const wingRings = [];
    for (let j = 0; j <= 28; j++) {
      const s = lerp(-1, 1, j / 28);
      const z = s * wingHalfZ;
      // Onda central 3D característica del plano principal del 720S GT3
      const wave = Math.cos(s * Math.PI) * -0.018;
      const sweep = s * s * 0.038;
      const ring = [];
      for (let k = 0; k < 14; k++) {
        const a = (k / 14) * Math.PI * 2;
        const u = 0.5 * (1 - Math.cos(a));
        const thick = 0.016 * Math.sin(u * Math.PI) * (1 - 0.32 * u);
        const yOff = (a <= Math.PI ? thick : -thick * 0.7) + u * 0.040;
        ring.push([-1.92 - u * chord - sweep, wingY + yOff + wave, z]);
      }
      wingRings.push(ring);
    }
    bodyCarbon.addLoft(wingRings, true, true);

    for (const side of [-1, 1]) {
      // Pilones cuello de cisne muy juntos en el centro (z = ±0.11, entre los dos escapes altos!) como en el 720S GT3 real
      const sz = side * 0.115;
      const swanSecs = [
        [-1.80, 0.815, 0.062, 0.008],
        [-1.85, 0.96, 0.052, 0.008],
        [-1.91, 1.11, 0.046, 0.0075],
        [-1.97, 1.215, 0.042, 0.0075],
        [-2.05, 1.222, 0.038, 0.007],
        [-2.09, 1.182, 0.032, 0.007],
      ];
      bodyCarbon.addLoft(
        swanSecs.map(([xc, yc, hc, ht]) => [
          [xc + hc, yc, sz - ht],
          [xc + hc, yc, sz + ht],
          [xc - hc, yc, sz + ht],
          [xc - hc, yc, sz - ht],
        ]),
        true,
        true,
      );
      bodyMetal.addBox(-2.12, -2.03, 1.172, 1.196, sz - 0.012, sz + 0.012);

      // Endplates esculpidos 720S GT3 con borde delantero redondeado y persianas inferiores
      const ez = side * wingHalfZ;
      const epPoly = [
        [-1.86, 1.10],
        [-1.92, 1.245],
        [-2.31, 1.265],
        [-2.35, 1.095],
        [-2.22, 1.065],
        [-2.16, 0.985],
        [-1.96, 0.995],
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
// 6. RETROVISORES FLOTANTES DE DOBLE BRAZO FINO 720S (VISIBLES DESDE COCKPIT)
// ============================================================================
for (const side of [-1, 1]) {
  const zDoor = side * (topEdgeZ(0.70) - 0.02);
  const mx = 0.60,
    my = 0.915,
    mz = side * 0.995;
  bodyCarbon.addCurvedPipe(
    [
      [0.72, 0.798, zDoor],
      [0.65, 0.875, side * 0.90],
      [mx + 0.02, my - 0.01, mz - side * 0.04],
    ],
    0.013,
    0.010,
    8,
    1,
  );
  const podRings = [];
  for (const [zOff, ry, xf] of [
    [0.91, 0.020, 0.65],
    [0.95, 0.036, 0.68],
    [1.00, 0.039, 0.685],
    [1.05, 0.032, 0.665],
    [1.08, 0.015, 0.63],
  ]) {
    const z = side * zOff,
      xb = 0.56;
    const xm = (xf + xb) * 0.5,
      hx = (xf - xb) * 0.5;
    const ring = [];
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      ring.push([xm + Math.cos(a) * hx, my + Math.sin(a) * ry, z]);
    }
    podRings.push(side > 0 ? ring : ring.slice().reverse());
  }
  bodyBlue.addLoft(podRings, true, true);

  const zIn = side * 0.925,
    zOut = side * 1.06;
  const nrm = [-0.985, 0.0, -side * 0.17];
  if (side > 0) {
    bodyMirrorGlass.addQuad([0.562, my - 0.025, zIn], [0.550, my - 0.025, zOut], [0.550, my + 0.025, zOut], [0.562, my + 0.025, zIn], nrm);
  } else {
    bodyMirrorGlass.addQuad([0.550, my - 0.025, zOut], [0.562, my - 0.025, zIn], [0.562, my + 0.025, zIn], [0.550, my + 0.025, zOut], nrm);
  }
}

// ============================================================================
// 7. INTERIOR MONOCAGE II BICOLOR (CUERO PORCELAIN CREAM + ALCÁNTARA SLATE + CARBONO + ARNESES PAPAYA)
// ============================================================================
{
  const STEER_Z = -0.30; // Habitáculo lágrima Monocage II con asientos más centrados

  // Bañera de carbono Monocage II
  bodyCarbon.addBox(-0.52, 1.06, 0.135, 0.162, -0.68, 0.68);
  bodyCarbon.addBox(0.96, 1.06, 0.15, 0.74, -0.66, 0.66);
  // Mamparo trasero bajo en Cuero Porcelain Cream para permitir visión 360° por los flying buttresses!
  interiorPorcelain.addBox(-0.54, -0.45, 0.15, 0.78, -0.58, 0.58);

  for (const side of [-1, 1]) {
    const zA = Math.min(side * 0.63, side * 0.72),
      zB = Math.max(side * 0.63, side * 0.72);
    bodyCarbon.addBox(-0.44, 0.92, 0.15, 0.33, zA, zB);
    // Panel interior de puerta diedra en Cuero Porcelain Cream con lomo superior Slate antirreflejos
    interiorPorcelain.addBox(-0.42, 0.59, 0.33, 0.66, side * 0.67, side * 0.72);
    interiorSlate.addBox(-0.42, 0.59, 0.66, 0.71, side * 0.67, side * 0.72);
    interiorPapaya.addCurvedPipe(
      [
        [0.36, 0.54, side * 0.665],
        [0.34, 0.49, side * 0.635],
        [0.36, 0.52, side * 0.665],
      ],
      0.006,
      0.006,
      6,
      1,
    );

    const aTrim = [];
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      aTrim.push([
        lerp(0.94, ROOF_X_FRONT + 0.01, t),
        lerp(beltYAt(0.96) - 0.015, roofYEdge(ROOF_X_FRONT) - 0.018, t) + Math.sin(t * Math.PI) * 0.025,
        side * lerp(topEdgeZ(0.96) - 0.066, roofZEdge(ROOF_X_FRONT) - 0.025, t),
      ]);
    }
    interiorSlate.addCurvedPipe(aTrim, 0.011, 0.010, 8, 1);
  }

  // Salpicadero envolvente 720S (cubierta superior Slate Alcantara + faldón inferior en Cuero Porcelain Cream)
  {
    const dashGrid = [];
    for (let ix = 0; ix <= 6; ix++) {
      const u = ix / 6;
      const x = lerp(0.60, 0.98, u);
      const y = lerp(0.715, 0.788, u);
      const row = [];
      for (let iz = 0; iz <= 16; iz++) {
        const s = lerp(-1, 1, iz / 16);
        row.push([x, y + (1 - s * s) * 0.016, s * 0.65]);
      }
      dashGrid.push(row);
    }
    interiorSlate.addGrid(dashGrid, false);
    interiorPorcelain.addBox(0.61, 0.94, 0.54, 0.714, -0.64, 0.64);
    bodyMetal.addBox(0.596, 0.62, 0.704, 0.716, -0.64, 0.64);
  }

  // Consola central asimétrica 720S GT3 inclinada y orientada ligeramente hacia el piloto + túnel en Porcelain Cream
  {
    interiorPorcelain.addBox(-0.44, 0.36, 0.16, 0.28, -0.095, 0.095);
    const console720 = [
      [
        [0.60, 0.68, -0.085],
        [0.61, 0.68, 0.065],
        [0.65, 0.60, 0.075],
        [0.64, 0.60, -0.095],
      ],
      [
        [0.24, 0.29, -0.075],
        [0.25, 0.29, 0.065],
        [0.30, 0.25, 0.075],
        [0.29, 0.25, -0.085],
      ],
    ];
    bodyCarbon.addLoft(console720, true, true);

    cockpitLeds.addBox(0.48, 0.58, 0.52, 0.64, -0.060, 0.040);
    bodyTrimDark.addBox(0.476, 0.575, 0.528, 0.632, -0.054, 0.034);
    interiorPapaya.addTube([0.42, 0.46, -0.01], [0.408, 0.474, -0.01], 0.015, 0.015, 14);
    for (const [bx, by, bz] of [
      [0.37, 0.41, -0.042],
      [0.37, 0.41, 0.022],
      [0.31, 0.35, -0.042],
      [0.31, 0.35, 0.022],
    ]) {
      bodyMetal.addTube([bx, by, bz], [bx - 0.012, by + 0.014, bz], 0.011, 0.010, 12);
      cockpitLeds.addSphere(bx - 0.012, by + 0.014, bz, 0.005, 6, 8);
    }
  }

  // PANTALLA PLEGABLE "FOLDING DRIVER DISPLAY" 720S GT3 + VOLANTE HEXAGONAL ABIERTO F1/GT3 (cockpitCam = [0.10, 0.905, -0.30])
  {
    const dduX = 0.53;
    // Marco flotante ultra-plano estilo McLaren Folding Display (sin visera abultada, visión máxima del vértice!)
    bodyCarbon.addBox(dduX, dduX + 0.026, 0.665, 0.785, STEER_Z - 0.145, STEER_Z + 0.145);
    bodyMetal.addBox(dduX - 0.002, dduX + 0.028, 0.784, 0.794, STEER_Z - 0.145, STEER_Z + 0.145);
    cockpitLeds.addBox(dduX - 0.004, dduX + 0.002, 0.676, 0.768, STEER_Z - 0.132, STEER_Z + 0.132);
    bodyTrimDark.addBox(dduX - 0.006, dduX - 0.001, 0.684, 0.760, STEER_Z - 0.124, STEER_Z + 0.124);
    cockpitLeds.addBox(dduX - 0.008, dduX - 0.003, 0.736, 0.748, STEER_Z - 0.105, STEER_Z + 0.065);
    interiorPapaya.addBox(dduX - 0.008, dduX - 0.003, 0.736, 0.748, STEER_Z + 0.068, STEER_Z + 0.110);

    for (let i = -4; i <= 4; i++) {
      const lz = STEER_Z + i * 0.020;
      const m = Math.abs(i) >= 3 ? taillights : Math.abs(i) >= 2 ? interiorPapaya : cockpitLeds;
      m.addSphere(dduX - 0.005, 0.776, lz, 0.0042, 6, 8);
    }

    // Volante mariposa abierto arriba (open-top F1 yoke del 720S GT3!) en carbono con puños Porcelain Cream
    const swX = 0.36,
      swY = 0.685,
      swZ = STEER_Z;
    bodyCarbon.addTube([0.59, 0.695, swZ], [swX + 0.03, swY, swZ], 0.030, 0.026, 12);
    interiorPapaya.addTube([swX + 0.036, swY, swZ], [swX + 0.014, swY, swZ], 0.025, 0.025, 12);

    bodyCarbon.addBox(swX - 0.006, swX + 0.014, swY - 0.056, swY + 0.048, swZ - 0.120, swZ + 0.120);
    bodyCarbon.addTube([swX, swY - 0.068, swZ - 0.092], [swX, swY - 0.068, swZ + 0.092], 0.010, 0.010, 8);

    for (const side of [-1, 1]) {
      // Cuernos abiertos estilo yoke F1 / 720S GT3 (no cierran por arriba, dejan 100% libre el Folding Display!)
      const hornGrip = [
        [swX - 0.003, swY + 0.072, swZ + side * 0.126],
        [swX - 0.005, swY + 0.035, swZ + side * 0.146],
        [swX - 0.006, swY - 0.010, swZ + side * 0.148],
        [swX - 0.004, swY - 0.052, swZ + side * 0.136],
        [swX, swY - 0.068, swZ + side * 0.092],
      ];
      interiorPorcelain.addCurvedPipe(hornGrip, 0.0175, 0.0175, 10, 2);
      bodyCarbon.addBox(swX + 0.020, swX + 0.028, swY - 0.042, swY + 0.052, swZ + side * 0.084, swZ + side * 0.128);
    }

    for (const [dy, dz, mat] of [
      [-0.012, -0.046, interiorPapaya],
      [-0.024, 0.0, cockpitLeds],
      [-0.012, 0.046, interiorPapaya],
    ]) {
      mat.addTube([swX - 0.006, swY + dy, swZ + dz], [swX - 0.016, swY + dy, swZ + dz], 0.011, 0.010, 10);
    }
    for (const [dy, dz, mat] of [
      [0.028, -0.082, cockpitLeds],
      [0.002, -0.080, interiorPapaya],
      [-0.028, -0.082, taillights],
      [0.028, 0.082, cockpitLeds],
      [0.002, 0.080, interiorPapaya],
      [-0.028, 0.082, taillights],
    ]) {
      mat.addTube([swX - 0.006, swY + dy, swZ + dz], [swX - 0.013, swY + dy, swZ + dz], 0.0062, 0.0062, 8);
    }
  }

  // DOS BAQUETS FIA GT3 BICOLOR EN CUERO PORCELAIN CREAM + CENTRO ALCÁNTARA SLATE + CARCASA CARBONO + ARNESES PAPAYA
  for (const sz of [-0.30, 0.30]) {
    const baseSlices = [
      [-0.22, 0.175, 0.220, 0.198, 0.088],
      [-0.08, 0.180, 0.228, 0.208, 0.095],
      [0.06, 0.192, 0.242, 0.204, 0.085],
      [0.20, 0.210, 0.256, 0.188, 0.052],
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
    interiorPorcelain.addLoft(cushionRings, true, true);

    const backSlices = [
      [0.23, -0.16, 0.195, 0.075],
      [0.38, -0.20, 0.204, 0.088],
      [0.54, -0.24, 0.214, 0.095],
      [0.68, -0.27, 0.232, 0.100],
      [0.80, -0.29, 0.170, 0.064],
      [0.92, -0.31, 0.150, 0.086],
      [1.01, -0.32, 0.124, 0.048],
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
    interiorPorcelain.addLoft(backRings, true, true);
    bodyCarbon.addLoft(shellRings, false, false);

    for (let r = 0; r < 4; r++) {
      const ry = lerp(0.32, 0.64, r / 4);
      const rx = lerp(-0.18, -0.255, r / 4);
      interiorSlate.addBox(rx, rx + 0.022, ry, ry + 0.055, sz - 0.092, sz + 0.092);
    }
    for (const hz of [-0.066, 0.066]) {
      bodyMetal.addBox(-0.32, -0.265, 0.76, 0.802, sz + hz - 0.028, sz + hz + 0.028);
      interiorPapaya.addCurvedPipe(
        [
          [-0.38, 0.755, sz + hz],
          [-0.28, 0.78, sz + hz],
          [-0.20, 0.56, sz + hz * 0.9],
          [-0.10, 0.36, sz + hz * 0.65],
          [0.0, 0.255, sz + hz * 0.3],
        ],
        0.014,
        0.014,
        6,
        1,
      );
    }
    interiorPapaya.addTube([-0.02, 0.248, sz - 0.155], [0.01, 0.255, sz + 0.155], 0.013, 0.013, 6);
    bodyMetal.addTube([-0.005, 0.252, sz], [0.01, 0.265, sz], 0.022, 0.022, 12);
  }

  // Pedalera CNC + extintor + retrovisor interior + jaula Monocage II
  for (const [pz, hp] of [
    [-0.40, 0.30],
    [-0.30, 0.31],
    [-0.20, 0.34],
  ]) {
    bodyMetal.addTube([0.90, 0.19, pz], [0.85, hp, pz], 0.008, 0.007, 8);
    bodyMetal.addBox(0.835, 0.855, hp - 0.042, hp + 0.032, pz - 0.024, pz + 0.024);
  }
  bodyMetal.addTube([0.46, 0.205, 0.30], [0.72, 0.205, 0.30], 0.044, 0.044, 16);
  interiorPapaya.addTube([0.72, 0.205, 0.30], [0.76, 0.205, 0.30], 0.018, 0.015, 10);

  bodyTrimDark.addTube([0.54, 1.175, 0.0], [0.56, 1.130, 0.0], 0.006, 0.006, 6);
  bodyTrimDark.addBox(0.545, 0.565, 1.102, 1.138, -0.085, 0.085);
  bodyMirrorGlass.addQuad([0.543, 1.106, -0.080], [0.543, 1.106, 0.080], [0.543, 1.134, 0.080], [0.543, 1.134, -0.080], [-1, 0, 0]);

  {
    const rcR = 0.016;
    for (const side of [-1, 1]) {
      bodyTrimDark.addTube([-0.34, 0.20, side * 0.56], [-0.34, 1.145, side * 0.44], rcR, rcR, 10);
      bodyTrimDark.addTube([-0.34, 1.145, side * 0.44], [0.50, 1.162, side * 0.48], rcR * 0.9, rcR * 0.9, 10);
      const cageA = [];
      for (let i = 0; i <= 8; i++) {
        const t = i / 8;
        cageA.push([
          lerp(0.50, 0.93, t),
          lerp(1.162, 0.77, t) + Math.sin(t * Math.PI) * 0.024,
          side * lerp(0.48, topEdgeZ(0.96) - 0.080, t),
        ]);
      }
      bodyTrimDark.addCurvedPipe(cageA, rcR * 0.9, rcR * 0.9, 10, 1);
    }
    bodyTrimDark.addTube([-0.34, 1.145, -0.44], [-0.34, 1.145, 0.44], rcR, rcR, 10);
    bodyTrimDark.addTube([-0.34, 0.755, -0.50], [-0.34, 0.755, 0.50], rcR * 0.95, rcR * 0.95, 10);
    bodyTrimDark.addTube([-0.34, 1.13, -0.42], [-0.34, 0.25, 0.52], rcR * 0.82, rcR * 0.82, 8);
    bodyTrimDark.addTube([-0.34, 1.13, 0.42], [-0.34, 0.25, -0.52], rcR * 0.82, rcR * 0.82, 8);
  }
}

// ============================================================================
// 8. VANO MOTOR ULTRA-BAJO M840T V8 4.0L BITURBO CON DOBLE CHARGECOOLER DE ALUMINIO
// ============================================================================
{
  bodyCarbon.addBox(-1.62, -0.46, 0.22, 0.56, -0.44, 0.44);
  for (const side of [-1, 1]) {
    bodyCarbon.addBox(-1.62, -0.46, 0.22, 0.79, side * 0.43, side * 0.50);
    // Dos grandes chargecoolers aire-agua en aluminio mecanizado del M840T
    bodyMetal.addBox(-1.46, -0.74, 0.62, 0.73, side * 0.11, side * 0.30);
    bodyMetal.addCurvedPipe(
      [
        [-1.44, 0.71, side * 0.20],
        [-1.62, 0.70, side * 0.22],
        [-1.88, 0.665, side * 0.195],
      ],
      0.026,
      0.032,
      10,
      1,
    );
    bodyMetal.addTube([-0.50, 0.81, side * 0.38], [-1.52, 0.75, side * 0.08], 0.013, 0.013, 8);
  }
  // Placa central del plenum M840T en carbono y Naranja Papaya
  bodyCarbon.addBox(-1.40, -0.78, 0.71, 0.755, -0.10, 0.10);
  interiorPapaya.addBox(-1.32, -0.86, 0.745, 0.762, -0.045, 0.045);
}

// ============================================================================
// 9. NEUMÁTICOS SLICK LIMPIOS + LLANTAS 5 RADIOS DOBLES EN BRONCE CHAMPÁN + PINZAS PAPAYA
// ============================================================================
{
  const rTire = WHEEL_R;
  const rRim = 0.245;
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

  // 5 pares de radios gemelos paralelos estilo 720S GT3 forjados en Bronce Champán Satinado
  for (const faceSign of [-1, 1]) {
    const zHub = faceSign * 0.062;
    const zLip = faceSign * (halfW * 0.76);
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      for (const da of [-0.145, 0.145]) {
        const a0 = a + da * 0.55;
        const a1 = a + da;
        wheelRim.addTube(
          [Math.cos(a0) * 0.060, Math.sin(a0) * 0.060, zHub],
          [Math.cos(a1) * (rRim - 0.014), Math.sin(a1) * (rRim - 0.014), zLip],
          0.0108,
          0.0085,
          8,
        );
      }
    }
  }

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
  { name: "body_chassis", prim: bodyBlue, matIdx: 0 },
  { name: "body_aero_carbon", prim: bodyCarbon, matIdx: 1 },
  { name: "body_trim_dark", prim: bodyTrimDark, matIdx: 2 },
  { name: "glass_cabin", prim: glassCabin, matIdx: 3 },
  { name: "glass_headlight_lenses", prim: glassHeadlight, matIdx: 4 },
  { name: "body_headlights", prim: headlights, matIdx: 5 },
  { name: "body_taillights", prim: taillights, matIdx: 6 },
  { name: "body_interior_porcelain", prim: interiorPorcelain, matIdx: 7 },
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
    name: "paint_curacao_blue",
    pbrMetallicRoughness: {
      baseColorFactor: [0.045, 0.36, 0.86, 1.0],
      metallicFactor: 0.24,
      roughnessFactor: 0.10,
    },
    extras: { matId: 8, coat: 0.96 },
  },
  {
    name: "carbon_monocage",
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
    name: "glass_teardrop_canopy",
    alphaMode: "BLEND",
    pbrMetallicRoughness: {
      baseColorFactor: [0.76, 0.83, 0.86, 0.19],
      metallicFactor: 0.08,
      roughnessFactor: 0.03,
    },
    extras: { matId: 0, coat: 1.0 },
  },
  {
    name: "glass_eyesocket_lens",
    alphaMode: "BLEND",
    pbrMetallicRoughness: {
      baseColorFactor: [0.90, 0.95, 0.99, 0.24],
      metallicFactor: 0.06,
      roughnessFactor: 0.02,
    },
    extras: { matId: 18, coat: 1.0 },
  },
  {
    name: "headlight_eyeblade_led",
    pbrMetallicRoughness: {
      baseColorFactor: [0.98, 0.99, 1.0, 1.0],
      metallicFactor: 0.0,
      roughnessFactor: 0.08,
    },
    emissiveFactor: [1.0, 0.98, 0.95],
    extras: { matId: 47, coat: 0.5 },
  },
  {
    name: "taillight_curved_arc",
    pbrMetallicRoughness: {
      baseColorFactor: [0.92, 0.03, 0.03, 1.0],
      metallicFactor: 0.0,
      roughnessFactor: 0.10,
    },
    emissiveFactor: [0.96, 0.03, 0.03],
    extras: { matId: 48, coat: 0.82 },
  },
  {
    name: "leather_porcelain_cream",
    pbrMetallicRoughness: {
      baseColorFactor: [0.85, 0.80, 0.72, 1.0],
      metallicFactor: 0.03,
      roughnessFactor: 0.42,
    },
    extras: { matId: 12, coat: 0.10 },
  },
  {
    name: "alcantara_slate_dark",
    pbrMetallicRoughness: {
      baseColorFactor: [0.13, 0.15, 0.18, 1.0],
      metallicFactor: 0.03,
      roughnessFactor: 0.72,
    },
    extras: { matId: 12, coat: 0.0 },
  },
  {
    name: "harness_papaya_orange",
    pbrMetallicRoughness: {
      baseColorFactor: [0.95, 0.38, 0.04, 1.0],
      metallicFactor: 0.05,
      roughnessFactor: 0.46,
    },
    extras: { matId: 14, coat: 0.1 },
  },
  {
    name: "metal_brushed_titanium",
    pbrMetallicRoughness: {
      baseColorFactor: [0.78, 0.80, 0.84, 1.0],
      metallicFactor: 0.88,
      roughnessFactor: 0.20,
    },
    extras: { matId: 6, coat: 0.25 },
  },
  {
    name: "display_ddu_cyan",
    pbrMetallicRoughness: {
      baseColorFactor: [0.18, 0.88, 0.98, 1.0],
      metallicFactor: 0.0,
      roughnessFactor: 0.10,
    },
    emissiveFactor: [0.18, 0.88, 0.98],
    extras: { matId: 47, coat: 0.3 },
  },
  {
    name: "caliper_papaya_orange",
    pbrMetallicRoughness: {
      baseColorFactor: [0.95, 0.40, 0.04, 1.0],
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
    name: "rim_champagne_bronze",
    pbrMetallicRoughness: {
      baseColorFactor: [0.68, 0.58, 0.43, 1.0],
      metallicFactor: 0.86,
      roughnessFactor: 0.23,
    },
    extras: { matId: 2, coat: 0.48 },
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
  asset: { version: "2.0", generator: "Carreras Scratch Car Builder - Woking Dynamics Aether GT3" },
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
const outPath = path.resolve("models/cars/models/woking_dynamics_aether_gt3_part01.glb");
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, glb);
console.log(`GLB generado: ${outPath} (${(glb.length / 1024).toFixed(1)} KB, ${meshes.length} mallas, ${totalVerts} vértices, ${totalTris} triángulos)`);
