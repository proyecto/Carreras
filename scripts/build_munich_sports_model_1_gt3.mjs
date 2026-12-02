"use strict";
/**
 * Genera desde cero el modelo 3D GLB 2.0 del Munich Sports Model 1 GT3
 * (`models/cars/models/munich_sports_model_1_gt3_part01.glb`).
 *
 * Dimensiones exactas:
 *   - Largo: 4,29 m (X: -2.145 .. +2.145)
 *   - Ancho: 1,78 m (Z: -0.89 .. +0.89)
 *   - Alto:  1,315 m (Y: 0 .. 1.315)
 *
 * Arquitectura interior y exterior completa:
 *   - Bañera de habitáculo y vano motor REALMENTE abiertos (sin chapa cortando por medio)
 *   - Huecos de rueda reales + aletines protectores curvos GT3 widebody
 *   - Interior GT3 completo: 2 asientos baquet FIA esculpidos de cuerpo entero con orejeras y raíles,
 *     arneses rojos de 6 puntos, volante GT3 con levas y pantalla digital, palanca de cambio secuencial,
 *     freno de mano, salpicadero con guantera del copiloto, pedales de aluminio y reposapiés en los
 *     huecos de pies de piloto y copiloto, jaula antivuelco y espejo retrovisor interior
 *   - Motor trasero-central visible bajo luna trasera transparente
 *   - Alerón trasero más bajo, estilizado y curvado/redondeado
 *   - Espejos exteriores aerodinámicos en gota de agua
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

  /** Esfera suavizada (para pomo de palanca de cambios, etc.) */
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
        this.idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
  }

  addTube(pA, pB, r, segs = 10) {
    const dx = pB[0] - pA[0],
      dy = pB[1] - pA[1],
      dz = pB[2] - pA[2];
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-5) return;
    const tx = dx / len,
      ty = dy / len,
      tz = dz / len;
    const ref = Math.abs(ty) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    let ux = ty * ref[2] - tz * ref[1];
    let uy = tz * ref[0] - tx * ref[2];
    let uz = tx * ref[1] - ty * ref[0];
    const ul = Math.hypot(ux, uy, uz) || 1;
    ux /= ul;
    uy /= ul;
    uz /= ul;
    const vx = ty * uz - tz * uy;
    const vy = tz * ux - tx * uz;
    const vz = tx * uy - ty * ux;

    const base = this.pos.length / 3;
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const ca = Math.cos(a),
        sa = Math.sin(a);
      const nx = ux * ca + vx * sa;
      const ny = uy * ca + vy * sa;
      const nz = uz * ca + vz * sa;
      this.pos.push(pA[0] + nx * r, pA[1] + ny * r, pA[2] + nz * r);
      this.nrm.push(nx, ny, nz);
      this.uv.push(i / segs, 0);
      this.pos.push(pB[0] + nx * r, pB[1] + ny * r, pB[2] + nz * r);
      this.nrm.push(nx, ny, nz);
      this.uv.push(i / segs, 1);
    }
    for (let i = 0; i < segs; i++) {
      const k = base + i * 2;
      this.idx.push(k, k + 1, k + 3, k, k + 3, k + 2);
    }
  }

  /** Tubo curvado suavemente siguiendo una lista de puntos 3D (para colectores y tuberías de turbo) */
  addCurvedPipe(ctrlPts, r, radialSegs = 10, subSteps = 3) {
    // Subdivisión suave tipo Chaikin/Catmull para curvas limpias sin aristas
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
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const prev = pts[Math.max(0, i - 1)];
      const nxt = pts[Math.min(pts.length - 1, i + 1)];
      let tx = nxt[0] - prev[0],
        ty = nxt[1] - prev[1],
        tz = nxt[2] - prev[2];
      const tl = Math.hypot(tx, ty, tz) || 1;
      tx /= tl;
      ty /= tl;
      tz /= tl;
      const ref = Math.abs(ty) < 0.85 ? [0, 1, 0] : [1, 0, 0];
      let ux = ty * ref[2] - tz * ref[1];
      let uy = tz * ref[0] - tx * ref[2];
      let uz = tx * ref[1] - ty * ref[0];
      const ul = Math.hypot(ux, uy, uz) || 1;
      ux /= ul;
      uy /= ul;
      uz /= ul;
      const vx = ty * uz - tz * uy;
      const vy = tz * ux - tx * uz;
      const vz = tx * uy - ty * ux;
      const ring = [];
      for (let j = 0; j < radialSegs; j++) {
        const a = (j / radialSegs) * Math.PI * 2;
        const ca = Math.cos(a),
          sa = Math.sin(a);
        ring.push([
          p[0] + (ux * ca + vx * sa) * r,
          p[1] + (uy * ca + vy * sa) * r,
          p[2] + (uz * ca + vz * sa) * r,
        ]);
      }
      rings.push(ring);
    }
    this.addLoft(rings, true, true);
  }

  /** Caracola de turbocompresor (compresor + cuerpo central + turbina) orientada a lo largo de Z */
  addTurboSnail(cx, cy, cz, scale = 1.0, side = 1) {
    const segs = 14;
    const R = 0.068 * scale;
    const tubeR = 0.036 * scale;
    // Caracola compresora (toroide en plano XY en z = cz + side*0.035)
    const compZ = cz + side * 0.036 * scale;
    const snailPts = [];
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const rGrow = R * (0.78 + 0.28 * (i / segs));
      snailPts.push([
        cx + Math.cos(a) * rGrow,
        cy + Math.sin(a) * rGrow,
        compZ,
      ]);
    }
    this.addCurvedPipe(snailPts, tubeR, 8, 1);
    // Tapa central del compresor (boca de admisión)
    this.addTube(
      [cx, cy, compZ - side * 0.02 * scale],
      [cx, cy, compZ + side * 0.048 * scale],
      0.042 * scale,
      12,
    );
    // Cartucho central CHRA + caracola de turbina (lado interior)
    const turbZ = cz - side * 0.036 * scale;
    this.addTube([cx, cy, turbZ], [cx, cy, compZ], 0.034 * scale, 10);
    const turbPts = [];
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const rGrow = R * 0.88 * (0.8 + 0.22 * (i / segs));
      turbPts.push([cx + Math.cos(a) * rGrow, cy + Math.sin(a) * rGrow, turbZ]);
    }
    this.addCurvedPipe(turbPts, tubeR * 0.88, 8, 1);
  }

  /** Cola de escape cuadrada hueca (4 paredes metálicas gruesas mirando hacia -X) */
  addSquareExhaustTip(xBack, xFront, yCenter, zCenter, w, h, wall = 0.011) {
    const y0 = yCenter - h * 0.5,
      y1 = yCenter + h * 0.5;
    const z0 = zCenter - w * 0.5,
      z1 = zCenter + w * 0.5;
    // Techo, suelo, pared izq y pared der de la cola cuadrada
    this.addBox(xBack, xFront, y1 - wall, y1, z0, z1);
    this.addBox(xBack, xFront, y0, y0 + wall, z0, z1);
    this.addBox(xBack, xFront, y0, y1, z0, z0 + wall);
    this.addBox(xBack, xFront, y0, y1, z1 - wall, z1);
  }

  addLoft(rings, capFront = true, capRear = true) {
    const nR = rings.length;
    const nP = rings[0].length;
    const base = this.pos.length / 3;
    const accN = new Float32Array(nR * nP * 3);
    const tris = [];

    const addTri = (a, b, c) => {
      tris.push(a, b, c);
      const pa = rings[Math.floor(a / nP)][a % nP];
      const pb = rings[Math.floor(b / nP)][b % nP];
      const pc = rings[Math.floor(c / nP)][c % nP];
      const ux = pb[0] - pa[0],
        uy = pb[1] - pa[1],
        uz = pb[2] - pa[2];
      const vx = pc[0] - pa[0],
        vy = pc[1] - pa[1],
        vz = pc[2] - pa[2];
      const nx = uy * vz - uz * vy;
      const ny = uz * vx - ux * vz;
      const nz = ux * vy - uy * vx;
      for (const k of [a, b, c]) {
        accN[k * 3] += nx;
        accN[k * 3 + 1] += ny;
        accN[k * 3 + 2] += nz;
      }
    };

    for (let r = 0; r < nR - 1; r++) {
      for (let p = 0; p < nP; p++) {
        const pn = (p + 1) % nP;
        const a = r * nP + p;
        const b = r * nP + pn;
        const c = (r + 1) * nP + pn;
        const d = (r + 1) * nP + p;
        addTri(a, b, c);
        addTri(a, c, d);
      }
    }

    for (let r = 0; r < nR; r++) {
      const u = r / Math.max(1, nR - 1);
      for (let p = 0; p < nP; p++) {
        const pt = rings[r][p];
        const k = r * nP + p;
        let nx = accN[k * 3],
          ny = accN[k * 3 + 1],
          nz = accN[k * 3 + 2];
        const len = Math.hypot(nx, ny, nz) || 1;
        this.pos.push(pt[0], pt[1], pt[2]);
        this.nrm.push(nx / len, ny / len, nz / len);
        this.uv.push(u, p / nP);
      }
    }
    for (let i = 0; i < tris.length; i++) this.idx.push(base + tris[i]);

    const addCap = (ring, normalX) => {
      const cx = ring.reduce((s, p) => s + p[0], 0) / nP;
      const cy = ring.reduce((s, p) => s + p[1], 0) / nP;
      const cz = ring.reduce((s, p) => s + p[2], 0) / nP;
      const cIdx = this.pos.length / 3;
      this.pos.push(cx, cy, cz);
      this.nrm.push(normalX, 0, 0);
      this.uv.push(0.5, 0.5);
      for (let p = 0; p < nP; p++) {
        this.pos.push(ring[p][0], ring[p][1], ring[p][2]);
        this.nrm.push(normalX, 0, 0);
        this.uv.push(0.5 + ring[p][2] * 0.5, 0.5 + ring[p][1] * 0.5);
      }
      for (let p = 0; p < nP; p++) {
        const pn = (p + 1) % nP;
        if (normalX > 0) this.idx.push(cIdx, cIdx + 1 + pn, cIdx + 1 + p);
        else this.idx.push(cIdx, cIdx + 1 + p, cIdx + 1 + pn);
      }
    };
    if (capFront) addCap(rings[0], 1);
    if (capRear) addCap(rings[nR - 1], -1);
  }

  /**
   * Asiento baquet Recaro Podium CF a escala real:
   * - Altura carcasa: 877 mm (montado bajo en Y=0.22 m con inclinación ~22° -> cima en Y=1.04 m)
   * - Ancho exterior: 495 mm en base (halfW=0.247), 526 mm en hombros (halfW=0.263)
   * - Profundidad cojín: 438 mm (X: +0.20 .. -0.24)
   */
  addGT3Seat(zCenter, sideShell = true) {
    const seatProfile = [
      // [x, yCenter, halfW, bolsterH, thickness]
      [0.2, 0.3, 0.235, 0.075, 0.042], // borde delantero cojín (438 mm prof.)
      [0.03, 0.26, 0.247, 0.105, 0.042], // base cojín (495 mm ancho ext.)
      [-0.12, 0.27, 0.245, 0.115, 0.042], // zona cadera / lumbar baja
      [-0.18, 0.42, 0.232, 0.115, 0.04], // lumbar
      [-0.24, 0.61, 0.238, 0.12, 0.038], // dorsal
      [-0.29, 0.79, 0.263, 0.11, 0.038], // hombros (526 mm ancho ext.)
      [-0.32, 0.92, 0.175, 0.085, 0.036], // cuello / paso de arnés
      [-0.35, 1.04, 0.145, 0.095, 0.035], // reposacabezas integrado (877 mm total)
    ];
    const rings = seatProfile.map(([x, y, hw, bh, th]) => {
      const inB = bh * (sideShell ? 1.0 : 0.7);
      return [
        [x - th, y - 0.018, zCenter],
        [x - th, y - 0.01, zCenter + hw],
        [x + inB * 0.5, y + inB * 0.6, zCenter + hw + 0.015],
        [x + inB * 0.7, y + inB * 0.75, zCenter + hw - 0.025],
        [x + 0.015, y + 0.035, zCenter + hw * 0.7],
        [x + 0.015, y + 0.035, zCenter],
        [x + 0.015, y + 0.035, zCenter - hw * 0.7],
        [x + inB * 0.7, y + inB * 0.75, zCenter - hw + 0.025],
        [x + inB * 0.5, y + inB * 0.6, zCenter - hw - 0.015],
        [x - th, y - 0.01, zCenter - hw],
      ];
    });
    this.addLoft(rings, true, true);
    // Raíles bajos de anclaje al suelo (distancia entre anclajes laterales ~406 mm -> ±0.203)
    this.addBox(-0.14, 0.18, 0.21, 0.27, zCenter - 0.21, zCenter - 0.18);
    this.addBox(-0.14, 0.18, 0.21, 0.27, zCenter + 0.18, zCenter + 0.21);
  }

  /**
   * Paso de rueda / aletín ensanchado INTEGRADO (sin hueco flotante):
   * La cara exterior nace en la chapa de la aleta (zBody) y se arquea hacia fuera (zOut)
   * cerrando limpiamente hasta el borde interior del paso de rueda (zInner), sin dejar ranuras abiertas.
   */
  addFenderFlare(cx, cy, rInner, rOuter, zInner, zBody, zOut, side, segs = 36) {
    const aStart = -0.22;
    const aEnd = Math.PI + 0.22;
    const rings = [];
    for (let i = 0; i <= segs; i++) {
      const a = aStart + (i / segs) * (aEnd - aStart);
      const ca = Math.cos(a),
        sa = Math.sin(a);
      const xIn = cx + ca * rInner,
        yIn = cy + sa * rInner;
      const xMid = cx + ca * (rInner * 0.4 + rOuter * 0.6);
      const yMid = cy + sa * (rInner * 0.4 + rOuter * 0.6);
      const xOut = cx + ca * rOuter,
        yOut = cy + sa * rOuter;
      const s = side;
      // Sección cerrada de 6 puntos que une la pared interior del paso de rueda con la aleta superior
      const ring = [
        [xIn, yIn, s * zInner],
        [xIn, yIn, s * (zOut - 0.014)],
        [xMid, yMid, s * zOut],
        [xOut, yOut, s * (zBody + 0.015)],
        [xOut, yOut, s * (zInner + 0.02)],
        [xMid, yMid, s * zInner],
      ];
      rings.push(s > 0 ? ring : ring.reverse());
    }
    this.addLoft(rings, true, true);
  }

  /** Paso de rueda interior suavizado (36 segmentos con normales suaves continuas, sin facetas) */
  addWheelWellLiner(cx, cy, rWell, zInner, zOuter, side, segs = 36) {
    const base = this.pos.length / 3;
    const aStart = -0.15;
    const aEnd = Math.PI + 0.15;
    for (let i = 0; i <= segs; i++) {
      const a = aStart + (i / segs) * (aEnd - aStart);
      const ca = Math.cos(a),
        sa = Math.sin(a);
      const x = cx + ca * rWell;
      const y = cy + sa * rWell;
      const nx = -ca,
        ny = -sa;
      // Vértice interior (zInner) y exterior (zOuter) con normal suave continua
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

  addWheelProfile(profileRZ, segs = 28) {
    const rings = profileRZ.map(([r, z]) => {
      const ring = [];
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        ring.push([Math.cos(a) * r, Math.sin(a) * r, z]);
      }
      return ring;
    });
    const nR = rings.length,
      nP = segs;
    const base = this.pos.length / 3;
    const accN = new Float32Array(nR * nP * 3);
    const tris = [];
    const addTri = (a, b, c) => {
      tris.push(a, b, c);
      const pa = rings[Math.floor(a / nP)][a % nP];
      const pb = rings[Math.floor(b / nP)][b % nP];
      const pc = rings[Math.floor(c / nP)][c % nP];
      const ux = pb[0] - pa[0],
        uy = pb[1] - pa[1],
        uz = pb[2] - pa[2];
      const vx = pc[0] - pa[0],
        vy = pc[1] - pa[1],
        vz = pc[2] - pa[2];
      const nx = uy * vz - uz * vy,
        ny = uz * vx - ux * vz,
        nz = ux * vy - uy * vx;
      for (const k of [a, b, c]) {
        accN[k * 3] += nx;
        accN[k * 3 + 1] += ny;
        accN[k * 3 + 2] += nz;
      }
    };
    for (let r = 0; r < nR - 1; r++) {
      for (let p = 0; p < nP; p++) {
        const pn = (p + 1) % nP;
        addTri(r * nP + p, r * nP + pn, (r + 1) * nP + pn);
        addTri(r * nP + p, (r + 1) * nP + pn, (r + 1) * nP + p);
      }
    }
    for (let r = 0; r < nR; r++) {
      for (let p = 0; p < nP; p++) {
        const pt = rings[r][p];
        const k = r * nP + p;
        let nx = accN[k * 3],
          ny = accN[k * 3 + 1],
          nz = accN[k * 3 + 2];
        const len = Math.hypot(nx, ny, nz) || 1;
        this.pos.push(pt[0], pt[1], pt[2]);
        this.nrm.push(nx / len, ny / len, nz / len);
        this.uv.push(p / nP, r / Math.max(1, nR - 1));
      }
    }
    for (let i = 0; i < tris.length; i++) this.idx.push(base + tris[i]);
  }

  addCylinderZ(r, z0, z1, segs = 24) {
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      const c0 = Math.cos(a0),
        s0 = Math.sin(a0);
      const c1 = Math.cos(a1),
        s1 = Math.sin(a1);
      const base = this.pos.length / 3;
      this.pos.push(
        c0 * r,
        s0 * r,
        z0,
        c1 * r,
        s1 * r,
        z0,
        c1 * r,
        s1 * r,
        z1,
        c0 * r,
        s0 * r,
        z1,
      );
      this.nrm.push(c0, s0, 0, c1, s1, 0, c1, s1, 0, c0, s0, 0);
      this.uv.push(
        i / segs,
        0,
        (i + 1) / segs,
        0,
        (i + 1) / segs,
        1,
        i / segs,
        1,
      );
      this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    for (const side of [-1, 1]) {
      const z = side > 0 ? z1 : z0;
      const centerIdx = this.pos.length / 3;
      this.pos.push(0, 0, z);
      this.nrm.push(0, 0, side);
      this.uv.push(0.5, 0.5);
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        this.pos.push(Math.cos(a) * r, Math.sin(a) * r, z);
        this.nrm.push(0, 0, side);
        this.uv.push(0.5 + 0.5 * Math.cos(a), 0.5 + 0.5 * Math.sin(a));
      }
      for (let i = 0; i < segs; i++) {
        const next = (i + 1) % segs;
        if (side > 0)
          this.idx.push(centerIdx, centerIdx + 1 + i, centerIdx + 1 + next);
        else this.idx.push(centerIdx, centerIdx + 1 + next, centerIdx + 1 + i);
      }
    }
  }
}

function wheelArchCutout(x) {
  const arches = [
    { cx: 1.2, r: 0.395 },
    { cx: -1.15, r: 0.405 },
  ];
  let factor = 0;
  for (const a of arches) {
    const dx = Math.abs(x - a.cx);
    if (dx < a.r) {
      const t = Math.sqrt(Math.max(0, 1 - (dx / a.r) ** 2));
      if (t > factor) factor = t;
    }
  }
  return factor;
}

/**
 * Sección transversal de carrocería con RECORTES DE RUEDA y BAÑERA INTERIOR ABIERTA:
 * - Si `s.openY` está definido (zona del habitáculo y vano motor), el techo de la sección
 *   baja por el interior de las puertas hasta `s.openY` (suelo del cockpit / vano motor),
 *   dejando TODO el interior 100% visible desde las ventanillas, parabrisas y luna trasera!
 */
function makeBodyRing(x, s) {
  const cut = wheelArchCutout(x);
  const wBot = s.wBot * (1 - cut) + 0.55 * cut;
  const wSill = s.wMid * 0.96 * (1 - cut) + 0.56 * cut;
  const wMid = s.wMid * (1 - cut * 0.34);
  const ySill = s.ySill * (1 - cut) + 0.48 * cut;
  const yMid = s.yMid * (1 - cut) + 0.72 * cut;
  const hasTub = s.openY != null;
  const yCenter = hasTub ? s.openY : s.yTop;
  const wInner = hasTub ? s.openW : s.wCrown * 0.45;
  return [
    [x, s.yBot, 0],
    [x, s.yBot, wBot],
    [x, ySill, wSill],
    [x, yMid, wMid],
    [x, s.yBelt, s.wBelt],
    [x, s.yTop * 0.95 + s.yBelt * 0.05, s.wCrown],
    [x, yCenter, wInner],
    [x, yCenter, 0],
    [x, yCenter, -wInner],
    [x, s.yTop * 0.95 + s.yBelt * 0.05, -s.wCrown],
    [x, s.yBelt, -s.wBelt],
    [x, yMid, -wMid],
    [x, ySill, -wSill],
    [x, s.yBot, -wBot],
  ];
}

// ---- 1) Carrocería principal esculpida (proporción GT3 real: cintura alta 0.86-0.95 m, morro redondeado) ----
const bodyStations = [
  // Morro suavemente redondeado (sin pared plana ni Z-fighting)
  {
    x: 2.11,
    yBot: 0.16,
    ySill: 0.25,
    yMid: 0.36,
    yBelt: 0.44,
    yTop: 0.46,
    wBot: 0.44,
    wMid: 0.54,
    wBelt: 0.48,
    wCrown: 0.34,
  },
  {
    x: 2.05,
    yBot: 0.15,
    ySill: 0.26,
    yMid: 0.41,
    yBelt: 0.54,
    yTop: 0.56,
    wBot: 0.62,
    wMid: 0.72,
    wBelt: 0.67,
    wCrown: 0.48,
  },
  {
    x: 1.94,
    yBot: 0.14,
    ySill: 0.28,
    yMid: 0.48,
    yBelt: 0.64,
    yTop: 0.67,
    wBot: 0.72,
    wMid: 0.82,
    wBelt: 0.78,
    wCrown: 0.58,
  },
  {
    x: 1.66,
    yBot: 0.14,
    ySill: 0.31,
    yMid: 0.55,
    yBelt: 0.77,
    yTop: 0.8,
    wBot: 0.76,
    wMid: 0.85,
    wBelt: 0.82,
    wCrown: 0.63,
  },
  {
    x: 1.46,
    yBot: 0.14,
    ySill: 0.32,
    yMid: 0.58,
    yBelt: 0.82,
    yTop: 0.84,
    wBot: 0.76,
    wMid: 0.85,
    wBelt: 0.83,
    wCrown: 0.64,
  },
  {
    x: 1.2,
    yBot: 0.14,
    ySill: 0.33,
    yMid: 0.6,
    yBelt: 0.85,
    yTop: 0.86,
    wBot: 0.76,
    wMid: 0.85,
    wBelt: 0.83,
    wCrown: 0.65,
  },
  {
    x: 0.94,
    yBot: 0.13,
    ySill: 0.3,
    yMid: 0.58,
    yBelt: 0.85,
    yTop: 0.86,
    wBot: 0.75,
    wMid: 0.84,
    wBelt: 0.81,
    wCrown: 0.65,
  },
  // Bañera abierta del habitáculo biplaza (cintura GT3 alta en Y=0.86..0.90 m, suelo real en Y=0.21 m)
  {
    x: 0.84,
    yBot: 0.13,
    ySill: 0.29,
    yMid: 0.58,
    yBelt: 0.86,
    yTop: 0.87,
    wBot: 0.75,
    wMid: 0.83,
    wBelt: 0.8,
    wCrown: 0.66,
    openY: 0.21,
    openW: 0.6,
  },
  {
    x: 0.35,
    yBot: 0.13,
    ySill: 0.29,
    yMid: 0.58,
    yBelt: 0.87,
    yTop: 0.88,
    wBot: 0.75,
    wMid: 0.82,
    wBelt: 0.8,
    wCrown: 0.66,
    openY: 0.21,
    openW: 0.6,
  },
  {
    x: -0.35,
    yBot: 0.13,
    ySill: 0.3,
    yMid: 0.6,
    yBelt: 0.9,
    yTop: 0.91,
    wBot: 0.76,
    wMid: 0.84,
    wBelt: 0.82,
    wCrown: 0.67,
    openY: 0.21,
    openW: 0.6,
  },
  // Vano motor trasero abierto bajo la luna trasera (caderas musculosas en Y=0.93..0.95 m)
  {
    x: -0.58,
    yBot: 0.14,
    ySill: 0.32,
    yMid: 0.63,
    yBelt: 0.93,
    yTop: 0.94,
    wBot: 0.78,
    wMid: 0.86,
    wBelt: 0.85,
    wCrown: 0.67,
    openY: 0.42,
    openW: 0.56,
  },
  {
    x: -0.9,
    yBot: 0.14,
    ySill: 0.33,
    yMid: 0.64,
    yBelt: 0.94,
    yTop: 0.95,
    wBot: 0.78,
    wMid: 0.86,
    wBelt: 0.85,
    wCrown: 0.67,
    openY: 0.42,
    openW: 0.55,
  },
  {
    x: -1.15,
    yBot: 0.15,
    ySill: 0.34,
    yMid: 0.64,
    yBelt: 0.94,
    yTop: 0.95,
    wBot: 0.78,
    wMid: 0.86,
    wBelt: 0.85,
    wCrown: 0.67,
    openY: 0.42,
    openW: 0.54,
  },
  {
    x: -1.42,
    yBot: 0.16,
    ySill: 0.35,
    yMid: 0.63,
    yBelt: 0.91,
    yTop: 0.92,
    wBot: 0.77,
    wMid: 0.85,
    wBelt: 0.83,
    wCrown: 0.65,
    openY: 0.44,
    openW: 0.52,
  },
  {
    x: -1.7,
    yBot: 0.19,
    ySill: 0.37,
    yMid: 0.62,
    yBelt: 0.86,
    yTop: 0.87,
    wBot: 0.75,
    wMid: 0.83,
    wBelt: 0.8,
    wCrown: 0.62,
    openY: 0.48,
    openW: 0.5,
  },
  // Cierre trasero REDONDEADO y aerodinámico
  {
    x: -1.8,
    yBot: 0.21,
    ySill: 0.37,
    yMid: 0.61,
    yBelt: 0.84,
    yTop: 0.85,
    wBot: 0.73,
    wMid: 0.81,
    wBelt: 0.78,
    wCrown: 0.59,
  },
  {
    x: -1.94,
    yBot: 0.24,
    ySill: 0.4,
    yMid: 0.61,
    yBelt: 0.8,
    yTop: 0.81,
    wBot: 0.68,
    wMid: 0.76,
    wBelt: 0.72,
    wCrown: 0.54,
  },
  {
    x: -2.04,
    yBot: 0.28,
    ySill: 0.44,
    yMid: 0.61,
    yBelt: 0.75,
    yTop: 0.76,
    wBot: 0.6,
    wMid: 0.68,
    wBelt: 0.63,
    wCrown: 0.46,
  },
  {
    x: -2.11,
    yBot: 0.34,
    ySill: 0.48,
    yMid: 0.6,
    yBelt: 0.69,
    yTop: 0.7,
    wBot: 0.48,
    wMid: 0.56,
    wBelt: 0.5,
    wCrown: 0.36,
  },
  {
    x: -2.145,
    yBot: 0.42,
    ySill: 0.52,
    yMid: 0.59,
    yBelt: 0.64,
    yTop: 0.65,
    wBot: 0.3,
    wMid: 0.38,
    wBelt: 0.33,
    wCrown: 0.22,
  },
];

const bodyMain = new PrimBuilder();
bodyMain.addLoft(
  bodyStations.map((s) => makeBodyRing(s.x, s)),
  true,
  true,
);

// Aletines protectores sólidos e integrados sobre las 4 ruedas (cierran limpiamente contra la carrocería sin huecos flotantes)
for (const side of [-1, 1]) {
  bodyMain.addFenderFlare(1.2, 0.365, 0.39, 0.475, 0.56, 0.83, 0.895, side, 36);
  bodyMain.addFenderFlare(
    -1.15,
    0.365,
    0.398,
    0.485,
    0.56,
    0.84,
    0.9,
    side,
    36,
  );
}

// Techo esculpido suavemente (bajado 10 cm para reducir el hueco sobre los pilotos!)
function makeRoofPanelRing(x, yBot, yTop, w) {
  const pts = [];
  const n = 16;
  const yc = (yBot + yTop) * 0.5;
  const ry = (yTop - yBot) * 0.5;
  for (let i = 0; i < n; i++) {
    const a = -Math.PI * 0.5 + (i / n) * Math.PI * 2;
    pts.push([x, yc + Math.sin(a) * ry, Math.cos(a) * w]);
  }
  return pts;
}
bodyMain.addLoft(
  [
    makeRoofPanelRing(0.41, 1.142, 1.168, 0.47),
    makeRoofPanelRing(0.34, 1.155, 1.192, 0.505),
    makeRoofPanelRing(0.2, 1.17, 1.21, 0.525),
    makeRoofPanelRing(0.02, 1.175, 1.215, 0.53),
    makeRoofPanelRing(-0.18, 1.17, 1.21, 0.525),
    makeRoofPanelRing(-0.34, 1.152, 1.19, 0.505),
    makeRoofPanelRing(-0.44, 1.13, 1.16, 0.48),
  ],
  true,
  true,
);

// Arcos laterales CONTINUOS y suaves ajustados al techo rebajado 10 cm
for (const side of [-1, 1]) {
  bodyMain.addCurvedPipe(
    [
      [1.04, 0.77, side * 0.65],
      [0.92, 0.85, side * 0.64],
      [0.64, 1.02, side * 0.58],
      [0.37, 1.162, side * 0.505],
      [0.02, 1.188, side * 0.522],
      [-0.38, 1.158, side * 0.505],
      [-0.78, 1.08, side * 0.555],
      [-1.22, 0.985, side * 0.585],
      [-1.66, 0.885, side * 0.595],
      [-1.88, 0.78, side * 0.585],
    ],
    0.035,
    16,
    3,
  );
}

// Saliente aerodinámico REDONDEADO del paragolpes delantero (loft curvo en Z que envuelve el morro sin esquinas cuadradas)
// con marco 3D para hueco de matrícula en el centro (520×110 mm).
{
  const lipRings = [];
  const segsZ = 14;
  for (let i = 0; i <= segsZ; i++) {
    const t = (i / segsZ) * 2 - 1; // -1 .. +1
    const z = t * 0.56;
    // Curvatura suave en planta: centro plano para la matrícula (|t| < 0.46), extremos redondeados hacia atrás
    const bend = Math.max(0, Math.abs(t) - 0.44) / 0.56;
    const xFront = 2.134 - 0.095 * (bend * bend);
    const xBack = 2.02 - 0.06 * (bend * bend);
    const hHalf = 0.068 * (1 - 0.35 * bend * bend);
    const yc = 0.352;
    // Sección redondeada de 8 puntos en plano XY
    lipRings.push([
      [xBack, yc - hHalf, z],
      [xFront - 0.018, yc - hHalf, z],
      [xFront, yc - hHalf * 0.55, z],
      [xFront + 0.005, yc, z],
      [xFront, yc + hHalf * 0.55, z],
      [xFront - 0.018, yc + hHalf, z],
      [xBack, yc + hHalf, z],
      [xBack - 0.01, yc, z],
    ]);
  }
  bodyMain.addLoft(lipRings, true, true);
}
// Marco perimetral redondeado alrededor del hueco de matrícula (Z: -0.265..+0.265, Y: 0.295..0.405)
bodyMain.addCurvedPipe(
  [
    [2.138, 0.405, -0.275],
    [2.142, 0.405, 0],
    [2.138, 0.405, 0.275],
  ],
  0.01,
  8,
  1,
);
bodyMain.addCurvedPipe(
  [
    [2.138, 0.298, -0.275],
    [2.142, 0.298, 0],
    [2.138, 0.298, 0.275],
  ],
  0.01,
  8,
  1,
);
bodyMain.addTube([2.138, 0.298, -0.275], [2.138, 0.405, -0.275], 0.01, 8);
bodyMain.addTube([2.138, 0.298, 0.275], [2.138, 0.405, 0.275], 0.01, 8);

// Espejos retrovisores exteriores aerodinámicos (gota de agua sobre la nueva línea de cintura alta)
for (const side of [-1, 1]) {
  bodyMain.addTube(
    [0.62, 0.84, side * 0.78],
    [0.56, 0.94, side * 0.89],
    0.017,
    8,
  );
  const zc = side * 0.9,
    yc = 0.96;
  const mkMir = (x, rx, ry) => [
    [x, yc - ry, zc],
    [x, yc, zc + side * rx],
    [x, yc + ry, zc],
    [x, yc, zc - side * rx],
  ];
  const mRings = [
    mkMir(0.68, 0.014, 0.011),
    mkMir(0.64, 0.052, 0.034),
    mkMir(0.56, 0.068, 0.04),
    mkMir(0.49, 0.058, 0.034),
    mkMir(0.45, 0.016, 0.013),
  ];
  bodyMain.addLoft(
    side > 0 ? mRings : mRings.map((r) => r.slice().reverse()),
    true,
    true,
  );
}

// ---- 2) Cristales estilizados GT3 (ajustados al techo rebajado 10 cm) ----
const glassCab = new PrimBuilder();
glassCab.addQuad(
  [0.92, 0.85, -0.63],
  [0.92, 0.85, 0.63],
  [0.37, 1.16, 0.5],
  [0.37, 1.16, -0.5],
  [0.49, 0.87, 0],
);
glassCab.addQuad(
  [0.86, 0.86, 0.65],
  [-0.42, 0.9, 0.64],
  [-0.38, 1.14, 0.5],
  [0.36, 1.15, 0.5],
  [0, 0.42, 0.91],
);
glassCab.addQuad(
  [-0.42, 0.9, -0.64],
  [0.86, 0.86, -0.65],
  [0.36, 1.15, -0.5],
  [-0.38, 1.14, -0.5],
  [0, 0.42, -0.91],
);
glassCab.addQuad(
  [-0.42, 1.14, -0.48],
  [-0.42, 1.14, 0.48],
  [-1.12, 1.01, 0.55],
  [-1.12, 1.01, -0.55],
  [-0.18, 0.98, 0],
);
glassCab.addQuad(
  [-1.12, 1.01, -0.55],
  [-1.12, 1.01, 0.55],
  [-1.8, 0.86, 0.56],
  [-1.8, 0.86, -0.56],
  [-0.22, 0.97, 0],
);

// ---- 3) Aerodinámica en carbono + pasos de rueda interiores mate (estrictamente dentro del arco, sin asomar) ----
const bodyCarbon = new PrimBuilder();
for (const side of [-1, 1]) {
  bodyCarbon.addWheelWellLiner(1.2, 0.365, 0.388, 0.54, 0.82, side, 36);
  bodyCarbon.addWheelWellLiner(-1.15, 0.365, 0.396, 0.54, 0.83, side, 36);
}
// Marco / vierteaguas negro de carbono en la base del parabrisas y base de la luna trasera (tapa limpiamente la junta capó-habitáculo)
bodyCarbon.addBox(0.84, 0.95, 0.83, 0.875, -0.65, 0.65);
bodyCarbon.addBox(-1.82, -1.7, 0.83, 0.875, -0.6, 0.6);
// Splitter delantero con borde frontal redondeado (sin esquinas cuadradas)
{
  const splRings = [];
  const segsZ = 16;
  for (let i = 0; i <= segsZ; i++) {
    const t = (i / segsZ) * 2 - 1;
    const z = t * 0.83;
    const xFront = 2.145 - 0.16 * (t * t);
    const xBack = 1.84;
    splRings.push([
      [xBack, 0.085, z],
      [xFront - 0.018, 0.085, z],
      [xFront, 0.105, z],
      [xFront, 0.128, z],
      [xFront - 0.018, 0.145, z],
      [xBack, 0.145, z],
    ]);
  }
  bodyCarbon.addLoft(splRings, true, true);
}
bodyCarbon.addBox(1.82, 2.04, 0.24, 0.27, -0.87, -0.79);
bodyCarbon.addBox(1.82, 2.04, 0.24, 0.27, 0.79, 0.87);
// Rejilla / boca de radiador delantera separada limpiamente del paragolpes (cero Z-fighting)
bodyCarbon.addBox(2.04, 2.115, 0.15, 0.275, -0.5, 0.5);
// Lama horizontal aerodinámica dentro de la boca frontal
bodyCarbon.addBox(2.105, 2.125, 0.205, 0.222, -0.46, 0.46);
// Fondo oscuro del hueco de matrícula (retranqueado en X = 2.138, listo para pegatina/placa)
bodyCarbon.addBox(2.132, 2.14, 0.304, 0.398, -0.266, 0.266);
bodyCarbon.addBox(-0.7, 0.74, 0.09, 0.15, -0.84, -0.76);
bodyCarbon.addBox(-0.7, 0.74, 0.09, 0.15, 0.76, 0.84);
bodyCarbon.addBox(-0.7, -0.36, 0.34, 0.68, -0.865, -0.8);
bodyCarbon.addBox(-0.7, -0.36, 0.34, 0.68, 0.8, 0.865);
// Difusor trasero GT3 ENRASADO por dentro del paragolpes (en línea recta en X = -2.02 y dentro de Z = ±0.55,
// sin sobresalir ni por detrás ni por los laterales!)
bodyCarbon.addQuad(
  [-1.66, 0.11, -0.55],
  [-1.66, 0.11, 0.55],
  [-2.02, 0.22, 0.55],
  [-2.02, 0.22, -0.55],
  [-0.29, -0.95, 0],
);
bodyCarbon.addBox(-2.02, -1.7, 0.2, 0.235, -0.55, 0.55);
for (const sz of [-0.54, -0.22, -0.075, 0.075, 0.22, 0.54]) {
  bodyCarbon.addBox(-2.02, -1.72, 0.09, 0.265, sz - 0.011, sz + 0.011);
}
// Interior negro profundo de las 4 colas de escape cuadradas (enrasadas con el difusor)
for (const ez of [-0.44, -0.31, 0.31, 0.44]) {
  bodyCarbon.addBox(-2.03, -1.9, 0.24, 0.32, ez - 0.042, ez + 0.042);
}

// Alerón trasero bajo (Y ~ 1.02..1.05, justo por encima de la zaga en 0.85) y CURVADO/REDONDEADO
const wingSpanSegs = 12;
const wingLoftRings = [];
for (let i = 0; i <= wingSpanSegs; i++) {
  const t = (i / wingSpanSegs) * 2 - 1;
  const z = t * 0.76;
  const archY = 1.045 - 0.025 * (t * t);
  const sweepX = -0.05 * (t * t);
  const chord = 0.26 * (1 - 0.15 * t * t);
  const thick = 0.024 * (1 - 0.25 * t * t);
  const xLead = -1.84 + sweepX;
  const xTrail = xLead - chord;
  wingLoftRings.push([
    [xLead, archY, z],
    [xLead - chord * 0.22, archY - thick * 0.65, z],
    [xLead - chord * 0.58, archY - thick * 0.35, z],
    [xTrail, archY + 0.028, z],
    [xTrail, archY + 0.04, z],
    [xLead - chord * 0.58, archY + thick * 0.95, z],
    [xLead - chord * 0.22, archY + thick * 1.0, z],
    [xLead + 0.008, archY + thick * 0.35, z],
  ]);
}
bodyCarbon.addLoft(wingLoftRings, true, true);
bodyCarbon.addTube([-1.92, 0.82, -0.28], [-1.96, 1.04, -0.28], 0.018, 8);
bodyCarbon.addTube([-1.92, 0.82, 0.28], [-1.96, 1.04, 0.28], 0.018, 8);
for (const side of [-1, 1]) {
  const ez = side * 0.77;
  bodyCarbon.addBox(-2.13, -1.87, 0.96, 1.08, ez - 0.012, ez + 0.012);
}

// ---- 4) Interior GT3 COMPLETO (visible hasta el suelo en Y = 0.22 m!) ----
const bodyInterior = new PrimBuilder();
const bodyHarnesses = new PrimBuilder();
const bodyMetal = new PrimBuilder();
const bodyCouplers = new PrimBuilder();
const headlights = new PrimBuilder();
const taillights = new PrimBuilder();
const wheelAccentGreen = new PrimBuilder();
// Suelo del habitáculo (alfombra/carbono oscuro) + mamparo cortafuegos trasero + paneles interiores de puerta
bodyInterior.addBox(-0.46, 0.86, 0.21, 0.24, -0.6, 0.6);
bodyInterior.addBox(-0.5, -0.42, 0.24, 0.85, -0.6, 0.6);
// Paneles interiores de puertas (izquierda y derecha) con reposabrazos
bodyInterior.addBox(-0.4, 0.78, 0.24, 0.74, -0.63, -0.58);
bodyInterior.addBox(-0.4, 0.78, 0.24, 0.74, 0.58, 0.63);
bodyInterior.addBox(-0.1, 0.45, 0.5, 0.56, -0.58, -0.53);
bodyInterior.addBox(-0.1, 0.45, 0.5, 0.56, 0.53, 0.58);

// Huecos de los pies (footwells) de piloto y copiloto: suelo inclinado frontal + pared cortafuegos delantera
bodyInterior.addBox(0.78, 0.86, 0.23, 0.64, -0.58, 0.58);
bodyInterior.addQuad(
  [0.64, 0.24, -0.56],
  [0.64, 0.24, 0.56],
  [0.82, 0.44, 0.56],
  [0.82, 0.44, -0.56],
  [-0.75, 0.66, 0],
);

// Túnel / puente central elevado (Y = 0.24 .. 0.60, donde apoyan el cambio y el freno de mano)
bodyInterior.addBox(-0.42, 0.72, 0.24, 0.6, -0.115, 0.115);
// Placa superior de fibra de carbono del puente central + fuelles/base del cambio
bodyCarbon.addBox(-0.38, 0.52, 0.598, 0.614, -0.102, 0.102);
// Rampa delantera del puente conectando limpiamente con el salpicadero
bodyInterior.addQuad(
  [0.44, 0.6, -0.105],
  [0.44, 0.6, 0.105],
  [0.6, 0.71, 0.105],
  [0.6, 0.71, -0.105],
  [-0.58, 0.81, 0],
);
// Fuelle / base cónica de la palanca de cambios sobre el puente elevado
bodyInterior.addTube([0.27, 0.61, -0.02], [0.265, 0.65, -0.02], 0.024, 10);

// Salpicadero completo ajustado a la línea de cintura GT3 alta (Y = 0.68 .. 0.85)
bodyInterior.addBox(0.52, 0.86, 0.68, 0.85, -0.59, 0.59);
// Visera del cuadro de instrumentos del piloto (lado izquierdo Z = -0.31)
bodyInterior.addBox(0.5, 0.74, 0.85, 0.91, -0.49, -0.13);
// Guantera del copiloto (lado derecho Z = +0.14 .. +0.55)
bodyInterior.addBox(0.49, 0.55, 0.54, 0.7, 0.14, 0.55);

// 2 Asientos baquet GT3 COMPLETOS y redondeados (desde el suelo Y=0.23 hasta Y=1.12)
bodyInterior.addGT3Seat(-0.31, true);
bodyInterior.addGT3Seat(0.31, true);

// Volante GT3 estilo mariposa en fibra de carbono (sin marcas) con pantalla central, LEDs de RPM,
// 4 selectores rotativos, 10 botones iluminados, encoders de pulgar y levas traseras (centrado en X=0.34, Y=0.78, Z=-0.31)
const swX = 0.34,
  swY = 0.78,
  swZ = -0.31;
// Columna de dirección y piña de liberación rápida (quick-release)
bodyInterior.addTube([0.62, 0.73, swZ], [swX + 0.025, swY, swZ], 0.022, 10);
// Placa frontal de fibra de carbono en forma de mariposa (cuerpo central + alas superiores e inferiores)
bodyCarbon.addBox(
  swX - 0.008,
  swX + 0.012,
  swY - 0.072,
  swY + 0.082,
  swZ - 0.082,
  swZ + 0.082,
);
bodyCarbon.addBox(
  swX - 0.008,
  swX + 0.012,
  swY + 0.042,
  swY + 0.078,
  swZ - 0.132,
  swZ + 0.132,
);
bodyCarbon.addBox(
  swX - 0.008,
  swX + 0.012,
  swY - 0.078,
  swY - 0.046,
  swZ - 0.125,
  swZ + 0.125,
);
// Protuberancia central triangular del botón naranja
bodyCarbon.addBox(
  swX - 0.014,
  swX - 0.005,
  swY - 0.032,
  swY + 0.006,
  swZ - 0.024,
  swZ + 0.024,
);

// Empuñaduras ergonómicas curvadas de alcántara/goma (izquierda y derecha, con radio intermedio)
for (const side of [-1, 1]) {
  bodyInterior.addCurvedPipe(
    [
      [swX, swY + 0.068, swZ + side * 0.105],
      [swX, swY + 0.058, swZ + side * 0.138],
      [swX, swY + 0.012, swZ + side * 0.148],
      [swX, swY - 0.036, swZ + side * 0.142],
      [swX, swY - 0.07, swZ + side * 0.122],
      [swX, swY - 0.068, swZ + side * 0.092],
    ],
    0.019,
    12,
    2,
  );
  // Radio horizontal interior conectando la empuñadura con la placa de carbono
  bodyInterior.addTube(
    [swX, swY + 0.004, swZ + side * 0.082],
    [swX, swY + 0.004, swZ + side * 0.142],
    0.013,
    8,
  );
  // Levas de cambio + levas de embrague traseras en carbono
  bodyCarbon.addBox(
    swX + 0.022,
    swX + 0.03,
    swY - 0.008,
    swY + 0.034,
    swZ + side * 0.072,
    swZ + side * 0.124,
  );
  bodyCarbon.addBox(
    swX + 0.024,
    swX + 0.031,
    swY - 0.048,
    swY - 0.022,
    swZ + side * 0.068,
    swZ + side * 0.114,
  );
}

// Pantalla central integrada del volante + 9 LEDs superiores de cambio + 6 LEDs laterales
bodyCarbon.addBox(
  swX - 0.012,
  swX - 0.006,
  swY + 0.006,
  swY + 0.072,
  swZ - 0.056,
  swZ + 0.056,
);
headlights.addBox(
  swX - 0.015,
  swX - 0.01,
  swY + 0.01,
  swY + 0.06,
  swZ - 0.05,
  swZ + 0.05,
);
for (let i = 0; i < 9; i++) {
  const lz = swZ - 0.044 + i * 0.011;
  headlights.addTube(
    [swX - 0.014, swY + 0.072, lz],
    [swX - 0.009, swY + 0.072, lz],
    0.0032,
    6,
  );
}
for (const side of [-1, 1]) {
  for (let i = 0; i < 3; i++) {
    headlights.addTube(
      [swX - 0.014, swY + 0.064 - i * 0.009, swZ + side * 0.066],
      [swX - 0.009, swY + 0.064 - i * 0.009, swZ + side * 0.066],
      0.0028,
      6,
    );
  }
}

// Botón central naranja + 4 selectores rotativos (verde, rojo, azul, verde-lima) con perillas negras
bodyMain.addTube(
  [swX - 0.018, swY - 0.012, swZ],
  [swX - 0.012, swY - 0.012, swZ],
  0.0065,
  8,
);
const rotarySpecs = [
  { dy: -0.026, dz: -0.048, target: wheelAccentGreen }, // superior izq (verde)
  { dy: -0.054, dz: -0.028, target: bodyHarnesses }, // inferior izq (rojo)
  { dy: -0.026, dz: 0.048, target: bodyCouplers }, // superior der (azul)
  { dy: -0.054, dz: 0.028, target: wheelAccentGreen }, // inferior der (verde-lima)
];
for (const rs of rotarySpecs) {
  // Aro iluminado de color
  rs.target.addTube(
    [swX - 0.015, swY + rs.dy, swZ + rs.dz],
    [swX - 0.008, swY + rs.dy, swZ + rs.dz],
    0.0135,
    12,
  );
  // Cuerpo negro del selector + pestaña de giro
  bodyInterior.addTube(
    [swX - 0.02, swY + rs.dy, swZ + rs.dz],
    [swX - 0.011, swY + rs.dy, swZ + rs.dz],
    0.01,
    10,
  );
  bodyInterior.addBox(
    swX - 0.024,
    swX - 0.016,
    swY + rs.dy - 0.009,
    swY + rs.dy + 0.009,
    swZ + rs.dz - 0.003,
    swZ + rs.dz + 0.003,
  );
}

// 10 botones iluminados perimetrales (5 a izquierda, 5 a derecha) + 2 encoders metálicos de pulgar
const btnLayout = [
  // Izquierda (de arriba-fuera hacia abajo)
  { dy: 0.062, dz: -0.112, t: wheelAccentGreen },
  { dy: 0.055, dz: -0.09, t: bodyCouplers },
  { dy: 0.036, dz: -0.076, t: bodyCouplers },
  { dy: 0.006, dz: -0.073, t: bodyHarnesses },
  { dy: -0.018, dz: -0.072, t: bodyCouplers },
  // Derecha (de arriba-fuera hacia abajo)
  { dy: 0.062, dz: 0.112, t: wheelAccentGreen },
  { dy: 0.055, dz: 0.09, t: bodyHarnesses },
  { dy: 0.036, dz: 0.076, t: bodyCouplers },
  { dy: 0.006, dz: 0.073, t: wheelAccentGreen },
  { dy: -0.018, dz: 0.072, t: bodyCouplers },
];
for (const b of btnLayout) {
  b.t.addTube(
    [swX - 0.015, swY + b.dy, swZ + b.dz],
    [swX - 0.008, swY + b.dy, swZ + b.dz],
    0.0075,
    10,
  );
}

// Espejo retrovisor interior (ajustado al techo rebajado 10 cm)
bodyInterior.addTube([0.46, 1.15, 0], [0.5, 1.08, 0], 0.009, 6);
bodyInterior.addBox(0.48, 0.52, 1.045, 1.1, -0.11, 0.11);

// ---- 5) Arneses de seguridad FIA rojos (6 puntos completos) + detalles rojos de motor ----
for (const sz of [-0.31, 0.31]) {
  // Tirantes de hombro bajando por el baquet hasta la hebilla abdominal
  bodyHarnesses.addTube(
    [-0.24, 0.94, sz - 0.09],
    [-0.14, 0.66, sz - 0.08],
    0.022,
    6,
  );
  bodyHarnesses.addTube(
    [-0.24, 0.94, sz + 0.09],
    [-0.14, 0.66, sz + 0.08],
    0.022,
    6,
  );
  bodyHarnesses.addTube(
    [-0.14, 0.66, sz - 0.08],
    [-0.02, 0.42, sz - 0.04],
    0.022,
    6,
  );
  bodyHarnesses.addTube(
    [-0.14, 0.66, sz + 0.08],
    [-0.02, 0.42, sz + 0.04],
    0.022,
    6,
  );
  // Cinturón abdominal
  bodyHarnesses.addTube(
    [-0.04, 0.41, sz - 0.19],
    [-0.01, 0.42, sz + 0.19],
    0.02,
    6,
  );
  // Correas traseras hacia la barra de arneses de la jaula
  bodyHarnesses.addTube(
    [-0.26, 0.92, sz - 0.09],
    [-0.41, 0.88, sz - 0.09],
    0.018,
    6,
  );
  bodyHarnesses.addTube(
    [-0.26, 0.92, sz + 0.09],
    [-0.41, 0.88, sz + 0.09],
    0.018,
    6,
  );
}
// Tapas de culata rojas del motor trasero
bodyHarnesses.addBox(-1.46, -0.7, 0.68, 0.78, -0.44, -0.3);
bodyHarnesses.addBox(-1.46, -0.7, 0.68, 0.78, 0.3, 0.44);

// ---- 6) Metal / Aluminio interior y exterior: Jaula antivuelco, Palanca de cambio, Pedales, Guantera, Motor ----
const rcR = 0.021;
// Jaula antivuelco completa (ajustada al techo rebajado 10 cm)
bodyMetal.addTube([-0.39, 0.25, -0.56], [-0.39, 1.11, -0.47], rcR, 8);
bodyMetal.addTube([-0.39, 0.25, 0.56], [-0.39, 1.11, 0.47], rcR, 8);
bodyMetal.addTube([-0.39, 1.11, -0.47], [-0.39, 1.11, 0.47], rcR, 8);
bodyMetal.addTube([-0.41, 0.86, -0.52], [-0.41, 0.86, 0.52], rcR, 8);
bodyMetal.addTube([-0.4, 1.1, -0.46], [-0.4, 0.3, 0.53], rcR * 0.9, 8);
bodyMetal.addTube([-0.4, 1.1, 0.46], [-0.4, 0.3, -0.53], rcR * 0.9, 8);
bodyMetal.addTube([-0.39, 1.11, -0.47], [0.34, 1.12, -0.47], rcR, 8);
bodyMetal.addTube([-0.39, 1.11, 0.47], [0.34, 1.12, 0.47], rcR, 8);
bodyMetal.addTube([0.34, 1.12, -0.47], [0.34, 1.12, 0.47], rcR * 0.9, 8);
bodyMetal.addTube([0.34, 1.12, -0.47], [0.82, 0.72, -0.58], rcR, 8);
bodyMetal.addTube([0.34, 1.12, 0.47], [0.82, 0.72, 0.58], rcR, 8);
bodyMetal.addTube([-0.39, 1.09, -0.46], [-1.25, 0.74, -0.45], rcR, 8);
bodyMetal.addTube([-0.39, 1.09, 0.46], [-1.25, 0.74, 0.45], rcR, 8);
bodyMetal.addTube([-1.15, 0.74, -0.46], [-1.15, 0.74, 0.46], rcR, 8);
bodyMetal.addTube([-0.39, 0.52, -0.56], [0.76, 0.42, -0.58], rcR * 0.85, 8);
bodyMetal.addTube([-0.39, 0.52, 0.56], [0.76, 0.42, 0.58], rcR * 0.85, 8);

// Palanca de cambio corta sobre el puente elevado (X = +0.27, Y = 0.61 -> 0.72) con pomo esférico clásico
bodyMetal.addTube([0.27, 0.61, -0.02], [0.255, 0.715, -0.025], 0.0085, 10);
bodyMetal.addSphere(0.252, 0.735, -0.026, 0.024, 10, 14);
// Palanca de freno de mano sobre el puente elevado (X = +0.14 -> +0.02, Y = 0.61 -> 0.71)
bodyMetal.addTube([0.14, 0.61, 0.045], [0.02, 0.705, 0.045], 0.009, 8);
bodyInterior.addTube([0.07, 0.665, 0.045], [0.0, 0.718, 0.045], 0.014, 10);
// Tirador metálico de la guantera del copiloto (Z = +0.28 .. +0.38)
bodyMetal.addBox(0.475, 0.5, 0.62, 0.645, 0.28, 0.4);
// Encoders rotativos metálicos de pulgar (thumb wheels) en los laterales interiores del volante
bodyMetal.addTube(
  [0.338, 0.798, -0.31 - 0.088],
  [0.338, 0.816, -0.31 - 0.088],
  0.008,
  10,
);
bodyMetal.addTube(
  [0.338, 0.798, -0.31 + 0.088],
  [0.338, 0.816, -0.31 + 0.088],
  0.008,
  10,
);
// Pedales de aluminio en el hueco de pies del piloto (embrague, freno, acelerador)
for (const pz of [-0.43, -0.32, -0.21]) {
  bodyMetal.addTube([0.76, 0.52, pz], [0.7, 0.34, pz], 0.009, 6);
  bodyMetal.addBox(0.68, 0.71, 0.3, 0.4, pz - 0.028, pz + 0.028);
}
// Reposapiés de aluminio en el hueco de pies del copiloto
bodyMetal.addBox(0.7, 0.76, 0.27, 0.44, 0.2, 0.46);
// Hebillas metálicas de los arneses
bodyMetal.addBox(-0.04, 0.01, 0.41, 0.46, -0.34, -0.28);
bodyMetal.addBox(-0.04, 0.01, 0.41, 0.46, 0.28, 0.34);

// ---- 4 colas de escape CUADRADAS enrasadas con el difusor (2 izq + 2 der) ----
for (const ez of [-0.44, -0.31, 0.31, 0.44]) {
  bodyMetal.addSquareExhaustTip(-2.06, -1.88, 0.28, ez, 0.1, 0.086, 0.011);
}

// ---- Motor trasero-central BITURBO complejo visible bajo la luna trasera ----
// Bloque motor central, cárter y doble plénum de admisión
bodyMetal.addBox(-1.46, -0.64, 0.46, 0.68, -0.32, 0.32);
bodyMetal.addBox(-1.34, -0.7, 0.68, 0.78, -0.22, -0.05);
bodyMetal.addBox(-1.34, -0.7, 0.68, 0.78, 0.05, 0.22);
// 6 trompetas / colectores de admisión (3 por bancada)
for (const rx of [-0.82, -1.04, -1.26]) {
  bodyMetal.addTube([rx, 0.66, -0.32], [rx, 0.77, -0.14], 0.028, 8);
  bodyMetal.addTube([rx, 0.66, 0.32], [rx, 0.77, 0.14], 0.028, 8);
}

// DOS TURBOCOMPRESORES gemelos bien visibles tras la luna trasera (izq y der)
bodyMetal.addTurboSnail(-1.4, 0.8, -0.3, 1.05, -1);
bodyMetal.addTurboSnail(-1.4, 0.8, 0.3, 1.05, 1);

// Tuberías metálicas curvadas de carga (charge pipes cruzadas y en S como un twin-turbo de competición)
bodyMetal.addCurvedPipe(
  [
    [-1.36, 0.86, -0.34],
    [-1.18, 0.9, -0.38],
    [-0.96, 0.88, -0.24],
    [-0.78, 0.8, -0.14],
  ],
  0.026,
  10,
  2,
);
bodyMetal.addCurvedPipe(
  [
    [-1.36, 0.86, 0.34],
    [-1.18, 0.9, 0.38],
    [-0.96, 0.88, 0.24],
    [-0.78, 0.8, 0.14],
  ],
  0.026,
  10,
  2,
);
// Tubo cruzado de admisión / equilibrado de presión entre ambos turbos
bodyMetal.addCurvedPipe(
  [
    [-1.46, 0.82, -0.24],
    [-1.56, 0.85, 0.0],
    [-1.46, 0.82, 0.24],
  ],
  0.024,
  10,
  2,
);

// Colectores de escape tubulares serpenteando hacia las turbinas y bajando a los 4 escapes
for (const side of [-1, 1]) {
  for (const hx of [-0.8, -1.02, -1.22]) {
    bodyMetal.addCurvedPipe(
      [
        [hx, 0.56, side * 0.34],
        [hx - 0.1, 0.54, side * 0.44],
        [-1.38, 0.72, side * 0.27],
      ],
      0.019,
      8,
      2,
    );
  }
  // Downpipes gruesos desde cada turbina hacia las parejas de colas cuadradas traseras
  bodyMetal.addCurvedPipe(
    [
      [-1.46, 0.76, side * 0.26],
      [-1.66, 0.64, side * 0.38],
      [-1.84, 0.42, side * 0.4],
      [-1.96, 0.28, side * 0.39],
    ],
    0.03,
    10,
    2,
  );
  // Intercooler lateral de aluminio tras las tomas laterales
  bodyMetal.addBox(-1.12, -0.78, 0.46, 0.68, side * 0.42, side * 0.5);
}

// Manguitos de silicona azul racing en las uniones de las tuberías de turbo (como en la foto de referencia!)
for (const side of [-1, 1]) {
  bodyCouplers.addTube(
    [-1.24, 0.89, side * 0.37],
    [-1.14, 0.9, side * 0.36],
    0.031,
    10,
  );
  bodyCouplers.addTube(
    [-0.86, 0.84, side * 0.18],
    [-0.78, 0.8, side * 0.14],
    0.031,
    10,
  );
  // Filtros cónicos de admisión en la boca de cada turbo
  bodyCouplers.addTube(
    [-1.4, 0.8, side * 0.38],
    [-1.4, 0.8, side * 0.47],
    0.048,
    12,
  );
}

// ---- 7) Faros LED delanteros estilo GT3 Endurance (sacados limpiamente hacia fuera de la carrocería) ----
for (const side of [-1, 1]) {
  // 1. Doble tira LED horizontal envolvente (sobresaliendo limpiamente por delante y por los flancos del morro)
  const upperBlade = [
    [2.135, 0.468, side * 0.45],
    [2.075, 0.498, side * 0.69],
    [1.945, 0.542, side * 0.855],
    [1.775, 0.588, side * 0.892],
  ];
  const lowerBlade = [
    [2.145, 0.412, side * 0.45],
    [2.085, 0.442, side * 0.69],
    [1.955, 0.486, side * 0.855],
    [1.785, 0.532, side * 0.892],
  ];
  headlights.addCurvedPipe(upperBlade, 0.012, 8, 2);
  headlights.addCurvedPipe(lowerBlade, 0.012, 8, 2);
  // Carcasa / bisel de carbono retranqueado detrás de cada tira LED
  bodyCarbon.addCurvedPipe(
    upperBlade.map(([x, y, z]) => [x - 0.014, y - 0.004, z * 0.985]),
    0.017,
    8,
    2,
  );
  bodyCarbon.addCurvedPipe(
    lowerBlade.map(([x, y, z]) => [x - 0.014, y - 0.004, z * 0.985]),
    0.017,
    8,
    2,
  );

  // 2. Módulo principal LED trapezoidal inferior (sacado hacia delante para verse nítido bajo las tiras)
  const podZ0 = side > 0 ? 0.52 : -0.68;
  const podZ1 = side > 0 ? 0.68 : -0.52;
  bodyCarbon.addBox(2.03, 2.118, 0.235, 0.358, podZ0 - 0.016, podZ1 + 0.016);
  headlights.addBox(2.115, 2.132, 0.252, 0.34, podZ0 + 0.01, podZ1 - 0.01);

  // 3. Pareja de barras auxiliares GT3 Endurance de 4 LEDs en el centro del morro (sacadas sobre el saliente)
  const barZ0 = side > 0 ? 0.1 : -0.3;
  const barZ1 = side > 0 ? 0.3 : -0.1;
  bodyCarbon.addBox(2.1, 2.152, 0.432, 0.486, barZ0 - 0.012, barZ1 + 0.012);
  for (let d = 0; d < 4; d++) {
    const dz = barZ0 + 0.025 + d * 0.05;
    headlights.addTube([2.146, 0.459, dz], [2.164, 0.459, dz], 0.017, 10);
  }
}
// Pantalla digital iluminada del cuadro de instrumentos GT3 (detrás del volante)
headlights.addBox(0.5, 0.525, 0.78, 0.86, -0.41, -0.21);

// Doble barra de pilotos/freno LED trasera envolvente (completamente por fuera de la zaga redondeada) + luz FIA central
const rearUpperBar = [
  [-1.97, 0.675, -0.785],
  [-2.125, 0.675, -0.565],
  [-2.205, 0.662, 0.0],
  [-2.125, 0.675, 0.565],
  [-1.97, 0.675, 0.785],
];
const rearLowerBar = [
  [-1.97, 0.622, -0.785],
  [-2.125, 0.622, -0.565],
  [-2.205, 0.61, 0.0],
  [-2.125, 0.622, 0.565],
  [-1.97, 0.622, 0.785],
];
taillights.addCurvedPipe(rearUpperBar, 0.016, 10, 2);
taillights.addCurvedPipe(rearLowerBar, 0.016, 10, 2);
// Bisel de carbono retranqueado detrás de las dos barras LED para mayor contraste
bodyCarbon.addCurvedPipe(
  rearUpperBar.map(([x, y, z]) => [x + 0.018, y, z * 0.985]),
  0.022,
  8,
  2,
);
bodyCarbon.addCurvedPipe(
  rearLowerBar.map(([x, y, z]) => [x + 0.018, y, z * 0.985]),
  0.022,
  8,
  2,
);
// Luz central vertical FIA de lluvia/freno (sacada limpiamente hacia detrás)
bodyCarbon.addBox(-2.185, -2.125, 0.425, 0.525, -0.044, 0.044);
taillights.addBox(-2.198, -2.18, 0.435, 0.515, -0.032, 0.032);

// ---- 8) Rueda canónica centrada en (0, 0, 0): llanta ultraligera de radios en Y + disco carbocerámico ----
const wheelTire = new PrimBuilder();
wheelTire.addWheelProfile(
  [
    [0.212, -0.132],
    [0.275, -0.138],
    [0.312, -0.132],
    [0.325, -0.112],
    [0.325, 0.112],
    [0.312, 0.132],
    [0.275, 0.138],
    [0.212, 0.132],
  ],
  32,
);

const wheelRim = new PrimBuilder();
// Aro exterior HUECO (barril abierto por completo para ver los frenos a través de los radios!)
wheelRim.addWheelProfile(
  [
    [0.2, -0.128],
    [0.216, -0.13],
    [0.216, -0.112],
    [0.2, -0.108],
    [0.2, 0.108],
    [0.216, 0.112],
    [0.216, 0.13],
    [0.2, 0.128],
  ],
  32,
);
// Buje central compacto monotuerca (center-lock)
wheelRim.addCylinderZ(0.048, -0.055, 0.088, 18);
wheelRim.addCylinderZ(0.026, 0.075, 0.112, 12);
// 5 pares de radios ultraligeros en Y (10 radios finos cóncavos en ambas caras para que se vea bien en izq y der)
for (const faceSign of [-1, 1]) {
  const zHub = faceSign * 0.072;
  const zSplit = faceSign * 0.092;
  const zRim = faceSign * 0.116;
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2;
    const x0 = Math.cos(a) * 0.042,
      y0 = Math.sin(a) * 0.042;
    const xMid = Math.cos(a) * 0.108,
      yMid = Math.sin(a) * 0.108;
    // Tronco del radio desde el buje hasta la horquilla Y
    wheelRim.addTube([x0, y0, zHub], [xMid, yMid, zSplit], 0.0085, 8);
    // Dos brazos finos de la Y hacia el aro exterior
    for (const da of [-0.21, 0.21]) {
      const a2 = a + da;
      wheelRim.addTube(
        [xMid, yMid, zSplit],
        [Math.cos(a2) * 0.206, Math.sin(a2) * 0.206, zRim],
        0.0072,
        8,
      );
    }
  }
}

// Disco de freno carbocerámico (dentro del barril abierto de la rueda, visible tras los radios)
const wheelBrakeDisc = new PrimBuilder();
wheelBrakeDisc.addCylinderZ(0.168, -0.018, 0.018, 28);
// Campana interior del disco
wheelRim.addCylinderZ(0.092, -0.026, 0.026, 20);

// 4 Pinzas de freno monobloque GT3 AMARILLAS fijas en los 4 bujes (no giran con la rueda!)
const bodyCalipersYellow = new PrimBuilder();
const caliperHubs = [
  { x: 1.2, y: 0.325, z: -0.76, ang0: -0.45, ang1: 0.45 }, // FL (pinza en lado trasero del disco)
  { x: 1.2, y: 0.325, z: 0.76, ang0: -0.45, ang1: 0.45 }, // FR
  { x: -1.15, y: 0.325, z: -0.77, ang0: Math.PI - 0.45, ang1: Math.PI + 0.45 }, // RL (pinza hacia el centro)
  { x: -1.15, y: 0.325, z: 0.77, ang0: Math.PI - 0.45, ang1: Math.PI + 0.45 }, // RR
];
for (const h of caliperHubs) {
  const cRings = [];
  const cSegs = 8;
  for (let i = 0; i <= cSegs; i++) {
    const a = h.ang0 + (i / cSegs) * (h.ang1 - h.ang0);
    const ca = Math.cos(a),
      sa = Math.sin(a);
    const rIn = 0.122,
      rOut = 0.184;
    const zHalf = 0.044;
    // Nota: aplicaremos +0.050 en Y para compensar el RIDE_HEIGHT_DROP de -0.050 y quedar clavadas en Y=0.325!
    const cy = h.y + 0.05;
    cRings.push([
      [h.x + ca * rIn, cy + sa * rIn, h.z - zHalf],
      [h.x + ca * rOut, cy + sa * rOut, h.z - zHalf * 0.85],
      [h.x + ca * rOut, cy + sa * rOut, h.z + zHalf * 0.85],
      [h.x + ca * rIn, cy + sa * rIn, h.z + zHalf],
    ]);
  }
  bodyCalipersYellow.addLoft(cRings, true, true);
}

// ---- Empaquetado GLB 2.0 ----
const parts = [
  { name: "body_chassis", prim: bodyMain, matIdx: 0 },
  { name: "body_aero_carbon", prim: bodyCarbon, matIdx: 1 },
  { name: "glass_cabin", prim: glassCab, matIdx: 2 },
  { name: "body_headlights", prim: headlights, matIdx: 3 },
  { name: "body_taillights", prim: taillights, matIdx: 4 },
  { name: "wheel_tire", prim: wheelTire, matIdx: 5 },
  { name: "wheel_rim", prim: wheelRim, matIdx: 6 },
  { name: "wheel_brake_disc", prim: wheelBrakeDisc, matIdx: 12 },
  { name: "body_interior", prim: bodyInterior, matIdx: 7 },
  { name: "body_harnesses", prim: bodyHarnesses, matIdx: 8 },
  { name: "body_rollcage_engine", prim: bodyMetal, matIdx: 9 },
  { name: "body_turbo_couplers", prim: bodyCouplers, matIdx: 10 },
  { name: "body_wheel_accents", prim: wheelAccentGreen, matIdx: 11 },
  { name: "body_calipers_yellow", prim: bodyCalipersYellow, matIdx: 13 },
];

const materials = [
  {
    name: "paint_racing_orange",
    pbrMetallicRoughness: {
      baseColorFactor: [0.92, 0.24, 0.08, 1.0],
      metallicFactor: 0.28,
      roughnessFactor: 0.2,
    },
  },
  {
    name: "carbon_aero",
    pbrMetallicRoughness: {
      baseColorFactor: [0.08, 0.085, 0.095, 1.0],
      metallicFactor: 0.15,
      roughnessFactor: 0.42,
    },
  },
  {
    name: "glass_windshield",
    alphaMode: "BLEND",
    pbrMetallicRoughness: {
      baseColorFactor: [0.06, 0.1, 0.15, 0.3],
      metallicFactor: 0.1,
      roughnessFactor: 0.05,
    },
  },
  {
    name: "headlight_led",
    pbrMetallicRoughness: {
      baseColorFactor: [1.0, 0.98, 0.92, 1.0],
      metallicFactor: 0.0,
      roughnessFactor: 0.08,
    },
    emissiveFactor: [1.0, 0.96, 0.88],
  },
  {
    name: "taillight_bar",
    pbrMetallicRoughness: {
      baseColorFactor: [0.96, 0.04, 0.04, 1.0],
      metallicFactor: 0.0,
      roughnessFactor: 0.12,
    },
    emissiveFactor: [0.95, 0.04, 0.04],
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
    name: "rim_forged_alloy",
    pbrMetallicRoughness: {
      baseColorFactor: [0.76, 0.78, 0.82, 1.0],
      metallicFactor: 0.92,
      roughnessFactor: 0.18,
    },
  },
  {
    name: "interior_alcantara",
    pbrMetallicRoughness: {
      baseColorFactor: [0.12, 0.125, 0.135, 1.0],
      metallicFactor: 0.05,
      roughnessFactor: 0.85,
    },
  },
  {
    name: "harness_racing_red",
    pbrMetallicRoughness: {
      baseColorFactor: [0.86, 0.09, 0.08, 1.0],
      metallicFactor: 0.05,
      roughnessFactor: 0.55,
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
    name: "silicone_racing_blue",
    pbrMetallicRoughness: {
      baseColorFactor: [0.08, 0.32, 0.88, 1.0],
      metallicFactor: 0.05,
      roughnessFactor: 0.38,
    },
  },
  {
    name: "wheel_led_green",
    pbrMetallicRoughness: {
      baseColorFactor: [0.12, 0.92, 0.34, 1.0],
      metallicFactor: 0.05,
      roughnessFactor: 0.25,
    },
    emissiveFactor: [0.1, 0.85, 0.28],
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
    name: "caliper_racing_yellow",
    pbrMetallicRoughness: {
      baseColorFactor: [0.96, 0.78, 0.04, 1.0],
      metallicFactor: 0.18,
      roughnessFactor: 0.22,
    },
  },
];

// ---- Rebaje de suspensión GT3 (-5,0 cm en toda la carrocería/interior/aero -> 3,5-4 cm al suelo) ----
const RIDE_HEIGHT_DROP = 0.05;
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
  asset: { version: "2.0", generator: "Carreras Scratch Car Builder" },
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
  "models/cars/models/munich_sports_model_1_gt3_part01.glb",
);
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, glb);
console.log(
  `GLB generado: ${outPath} (${(glb.length / 1024).toFixed(1)} KB, ${parts.length} mallas)`,
);
