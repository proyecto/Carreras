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
      this.idx.push(k, k + 3, k + 1, k, k + 2, k + 3);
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
   * Paso de rueda / aletín esculpido e INTEGRADO directamente en la carrocería:
   * - Perfil delgado (mitad de ancho/saliente), sin aspecto de pieza pegada.
   * - El borde exterior se mete suavemente dentro de la chapa (zBody - 0.012) para nacer de forma continua.
   * - Los extremos inferiores se difuminan progresivamente hacia el ancho de la carrocería.
   */
  addFenderFlare(cx, cy, rInner, rOuter, zInner, zBody, zOut, side, segs = 40) {
    const aStart = -0.06;
    const aEnd = Math.PI + 0.06;
    const rings = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const a = aStart + t * (aEnd - aStart);
      const ca = Math.cos(a),
        sa = Math.sin(a);
      // Difuminado suave en los extremos inferiores para fundirse con el faldón y paragolpes
      const edgeT = Math.min(1, Math.min(t, 1 - t) / 0.22);
      const endFade = Math.sin(edgeT * Math.PI * 0.5);
      const zFlare = zBody + (zOut - zBody) * (0.25 + 0.75 * endFade);
      const xIn = cx + ca * rInner,
        yIn = cy + sa * rInner;
      const xLip = cx + ca * (rInner + (rOuter - rInner) * 0.35),
        yLip = cy + sa * (rInner + (rOuter - rInner) * 0.35);
      const xOut = cx + ca * rOuter,
        yOut = cy + sa * rOuter;
      const s = side;
      // Sección fina de 6 puntos que nace desde dentro de la chapa (zBody - 0.012) hacia el labio del arco
      const ring = [
        [xIn, yIn, s * zInner],
        [xIn, yIn, s * (zFlare - 0.008)],
        [xLip, yLip, s * zFlare],
        [xOut, yOut, s * (zBody - 0.012)],
        [xOut, yOut, s * (zInner + 0.02)],
        [xLip, yLip, s * zInner],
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
  const wBot = s.wBot * (1 - cut) + 0.54 * cut;
  const wSill = s.wMid * 0.96 * (1 - cut) + 0.56 * cut;
  const wMid = s.wMid * (1 - cut * 0.05);
  const ySill = s.ySill * (1 - cut) + 0.56 * cut;
  const yMid = s.yMid * (1 - cut) + 0.74 * cut;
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
  // Zaga ancha, musculosa y cortada en Kamm-tail estilo superdeportivo / GT3 moderno (nada de culo redondo soso)
  {
    x: -1.8,
    yBot: 0.2,
    ySill: 0.36,
    yMid: 0.62,
    yBelt: 0.85,
    yTop: 0.86,
    wBot: 0.76,
    wMid: 0.84,
    wBelt: 0.81,
    wCrown: 0.64,
  },
  {
    x: -1.98,
    yBot: 0.22,
    ySill: 0.36,
    yMid: 0.62,
    yBelt: 0.84,
    yTop: 0.85,
    wBot: 0.75,
    wMid: 0.83,
    wBelt: 0.8,
    wCrown: 0.63,
  },
  {
    x: -2.06,
    yBot: 0.24,
    ySill: 0.37,
    yMid: 0.62,
    yBelt: 0.82,
    yTop: 0.83,
    wBot: 0.72,
    wMid: 0.8,
    wBelt: 0.77,
    wCrown: 0.6,
  },
  {
    x: -2.09,
    yBot: 0.26,
    ySill: 0.38,
    yMid: 0.62,
    yBelt: 0.8,
    yTop: 0.81,
    wBot: 0.68,
    wMid: 0.76,
    wBelt: 0.73,
    wCrown: 0.56,
  },
];

// Subdivisión densa de bodyStations (~cada 6.5 cm en X) para que los arcos de rueda y la chapa queden 100% suaves sin pliegues
const denseBodyStations = [];
for (let i = 0; i < bodyStations.length - 1; i++) {
  const a = bodyStations[i];
  const b = bodyStations[i + 1];
  const sameTub = (a.openY != null) === (b.openY != null);
  const steps = sameTub
    ? Math.max(1, Math.round(Math.abs(a.x - b.x) / 0.065))
    : 1;
  for (let k = 0; k < steps; k++) {
    const t = k / steps;
    const lerp = (u, v) => u + (v - u) * t;
    const st = {
      x: lerp(a.x, b.x),
      yBot: lerp(a.yBot, b.yBot),
      ySill: lerp(a.ySill, b.ySill),
      yMid: lerp(a.yMid, b.yMid),
      yBelt: lerp(a.yBelt, b.yBelt),
      yTop: lerp(a.yTop, b.yTop),
      wBot: lerp(a.wBot, b.wBot),
      wMid: lerp(a.wMid, b.wMid),
      wBelt: lerp(a.wBelt, b.wBelt),
      wCrown: lerp(a.wCrown, b.wCrown),
    };
    if (a.openY != null && b.openY != null) {
      st.openY = lerp(a.openY, b.openY);
      st.openW = lerp(a.openW, b.openW);
    }
    denseBodyStations.push(st);
  }
}
denseBodyStations.push(bodyStations[bodyStations.length - 1]);

const bodyMain = new PrimBuilder();
bodyMain.addLoft(
  denseBodyStations.map((s) => makeBodyRing(s.x, s)),
  true,
  true,
);

// Pasos de rueda finos e integrados directamente en la chapa de la carrocería (mitad de saliente, sin bordes pegados)
for (const side of [-1, 1]) {
  bodyMain.addFenderFlare(
    1.2,
    0.365,
    0.39,
    0.445,
    0.56,
    0.828,
    0.858,
    side,
    40,
  );
  bodyMain.addFenderFlare(
    -1.15,
    0.365,
    0.398,
    0.455,
    0.56,
    0.838,
    0.87,
    side,
    40,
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

// (Los espejos retrovisores exteriores bicolores en carbono + carrocería + cristal espejo se construyen en la sección 6c)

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
// Ventanillas laterales traseras triangulares (cierran limpiamente el hueco entre el pilar C fastback y las aletas traseras)
for (const side of [-1, 1]) {
  const qTop = [
    [-0.38, 1.145, side * 0.502],
    [-0.82, 1.072, side * 0.555],
    [-1.24, 0.98, side * 0.585],
    [-1.66, 0.882, side * 0.595],
  ];
  const qBot = [
    [-0.42, 0.895, side * 0.64],
    [-0.82, 0.93, side * 0.67],
    [-1.24, 0.925, side * 0.67],
    [-1.66, 0.862, side * 0.625],
  ];
  for (let i = 0; i < qTop.length - 1; i++) {
    if (side > 0) {
      glassCab.addQuad(
        qBot[i],
        qBot[i + 1],
        qTop[i + 1],
        qTop[i],
        [0, 0.35, 0.94],
      );
    } else {
      glassCab.addQuad(
        qBot[i + 1],
        qBot[i],
        qTop[i],
        qTop[i + 1],
        [0, 0.35, -0.94],
      );
    }
  }
}

// ---- 3) Aerodinámica en carbono + pasos de rueda interiores mate (estrictamente dentro del arco, sin asomar) ----
const bodyCarbon = new PrimBuilder();
for (const side of [-1, 1]) {
  bodyCarbon.addWheelWellLiner(1.2, 0.365, 0.378, 0.54, 0.8, side, 36);
  bodyCarbon.addWheelWellLiner(-1.15, 0.365, 0.386, 0.54, 0.81, side, 36);
}
// Marco / vierteaguas negro de carbono en la base del parabrisas y base de la luna trasera (tapa limpiamente la junta capó-habitáculo)
bodyCarbon.addBox(0.84, 0.95, 0.83, 0.875, -0.65, 0.65);
bodyCarbon.addBox(-1.82, -1.7, 0.83, 0.875, -0.6, 0.6);

// Ranuras de ventilación horizontales estilo F40 moldeadas en la luna trasera (labio fino translúcido sin aspecto de aro flotante,
// dejando despejada la franja central del retrovisor y el motor V8 biturbo 100% visible)
{
  const rearGlassY = (x) => {
    if (x >= -1.12) {
      const t = (-0.42 - x) / 0.7;
      return 1.14 - t * 0.13;
    }
    const t = (-1.12 - x) / 0.68;
    return 1.01 - t * 0.15;
  };
  const rearGlassHalfW = (x) => {
    if (x >= -1.12) {
      const t = (-0.42 - x) / 0.7;
      return 0.48 + t * 0.07;
    }
    const t = (-1.12 - x) / 0.68;
    return 0.55 + t * 0.01;
  };

  // 6 filas de ranuras escalonadas por lado (borde delantero oscuro de sombra + labio trasero en cristal/policarbonato)
  const slotXs = [-0.58, -0.76, -0.95, -1.15, -1.36, -1.58];
  for (const side of [-1, 1]) {
    for (const xc of slotXs) {
      const xF = xc + 0.016;
      const xB = xc - 0.016;
      const yF = rearGlassY(xF);
      const yB = rearGlassY(xB);
      const zIn = side * 0.13;
      const zOut = side * (rearGlassHalfW(xc) - 0.055);
      const z0 = Math.min(zIn, zOut);
      const z1 = Math.max(zIn, zOut);
      // Fina sombra de abertura en el borde delantero (efecto corte real en el policarbonato)
      bodyCarbon.addBox(xF - 0.008, xF + 0.004, yF - 0.002, yF + 0.003, z0 + 0.008, z1 - 0.008);
      // Pequeño escalón translúcido en el propio cristal/policarbonato levantándose hacia atrás
      glassCab.addQuad(
        [xF, yF + 0.001, z0],
        [xF, yF + 0.001, z1],
        [xB, yB + 0.011, z1],
        [xB, yB + 0.011, z0],
        [-0.25, 0.96, 0],
      );
    }
  }
}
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
bodyCarbon.addBox(-0.68, 0.72, 0.09, 0.135, -0.825, -0.76);
bodyCarbon.addBox(-0.68, 0.72, 0.09, 0.135, 0.76, 0.825);
// ---- Zaga arquitectónica GT3 en carbono: fascia ventilada completa + marco trapezoidal + extractores laterales + difusor 6 aletas ----
// 1. Rejilla superior trasera de ancho completo en carbono oscuro (entre ambos pilotos) + 2 lamas horizontales
bodyCarbon.addBox(-2.104, -2.05, 0.63, 0.775, -0.73, 0.73);
bodyCarbon.addBox(-2.112, -2.095, 0.695, 0.71, -0.44, 0.44);
bodyCarbon.addBox(-2.112, -2.095, 0.742, 0.756, -0.44, 0.44);

// 2. Marco trapezoidal central en carbono para los 2 escapes altos y hueco de matrícula (estilo Huracán EVO / Ford GT / SVJ)
bodyCarbon.addBox(-2.104, -2.05, 0.38, 0.63, -0.44, 0.44);
// Barras diagonales esculpidas del trapecio trasero + borde superior e inferior
for (const side of [-1, 1]) {
  bodyCarbon.addTube(
    [-2.108, 0.37, side * 0.58],
    [-2.108, 0.625, side * 0.42],
    0.018,
    8,
  );
  // Extractores triangulares de calor en las esquinas inferiores traseras (detrás de cada rueda trasera)
  const z0 = side > 0 ? 0.57 : -0.74;
  const z1 = side > 0 ? 0.74 : -0.57;
  bodyCarbon.addBox(-2.098, -2.04, 0.33, 0.56, z0, z1);
  bodyCarbon.addBox(-2.108, -2.088, 0.435, 0.452, z0 + 0.01, z1 - 0.01);
}
bodyCarbon.addTube([-2.108, 0.625, -0.42], [-2.108, 0.625, 0.42], 0.018, 8);
// Hueco central de matrícula trasera entre los dos escapes altos
bodyCarbon.addBox(-2.114, -2.095, 0.45, 0.575, -0.145, 0.145);

// 3. Difusor trasero GT3 musculoso de 6 aletas enrasado en X = -2.08 (ancho Z = ±0.68, canales limpios sin escapes bajos)
bodyCarbon.addQuad(
  [-1.68, 0.11, -0.68],
  [-1.68, 0.11, 0.68],
  [-2.08, 0.25, 0.68],
  [-2.08, 0.25, -0.68],
  [-0.33, -0.94, 0],
);
bodyCarbon.addBox(-2.095, -1.78, 0.26, 0.355, -0.68, 0.68);
for (const sz of [-0.65, -0.4, -0.16, 0.16, 0.4, 0.65]) {
  bodyCarbon.addBox(-2.09, -1.74, 0.095, 0.33, sz - 0.013, sz + 0.013);
}
// Interiores huecos negros profundos de los 2 grandes cañones de escape centrales altos (Z = ±0.25, Y = 0.525)
for (const ez of [-0.25, 0.25]) {
  bodyCarbon.addTube([-2.142, 0.525, ez], [-1.96, 0.525, ez], 0.056, 18);
}

// Alerón trasero GT3 moderno "cuello de cisne" (swan-neck):
// - Envergadura 1,68 m (Z = ±0.84), altura en aire limpio (Y ~ 1.135 m, alineado con el techo)
// - Dos mástiles perfilados en cuello de cisne colgando el plano por ARRIBA (cara inferior de succión 100% limpia)
// - Endplates orgánicos redondeados en forma de lágrima/ala (sin cajas cuadradas)
{
  const wingSpanSegs = 16;
  const wingLoftRings = [];
  for (let i = 0; i <= wingSpanSegs; i++) {
    const t = (i / wingSpanSegs) * 2 - 1;
    const z = t * 0.84;
    const archY = 1.135 - 0.028 * (t * t);
    const sweepX = -0.055 * (t * t);
    const chord = 0.275 * (1 - 0.18 * t * t);
    const thick = 0.025 * (1 - 0.24 * t * t);
    const xLead = -1.86 + sweepX;
    const xTrail = xLead - chord;
    wingLoftRings.push([
      [xLead, archY, z],
      [xLead - chord * 0.22, archY - thick * 0.6, z],
      [xLead - chord * 0.6, archY - thick * 0.28, z],
      [xTrail, archY + 0.032, z],
      [xTrail - 0.004, archY + 0.046, z], // Labio Gurney trasero
      [xLead - chord * 0.58, archY + thick * 0.98, z],
      [xLead - chord * 0.22, archY + thick * 1.02, z],
      [xLead + 0.008, archY + thick * 0.35, z],
    ]);
  }
  bodyCarbon.addLoft(wingLoftRings, true, true);

  // Soportes aerodinámicos "cuello de cisne" (swan-neck) perfilados: suben desde la zaga, rodean el borde de ataque
  // y sujetan el plano por su cara SUPERIOR (dejando la cara inferior aerodinámica completamente libre)
  const swanPath = [
    // [xCenter, yCenter, halfChordX, halfThickZ]
    [-1.78, 0.82, 0.052, 0.011],
    [-1.805, 0.94, 0.044, 0.0095],
    [-1.82, 1.06, 0.04, 0.009],
    [-1.825, 1.155, 0.036, 0.0085],
    [-1.86, 1.188, 0.034, 0.0085],
    [-1.935, 1.178, 0.038, 0.0095],
    [-1.965, 1.148, 0.044, 0.012],
  ];
  for (const side of [-1, 1]) {
    const zp = side * 0.26;
    const pylonRings = swanPath.map(([xc, yc, hx, hz]) => [
      [xc + hx, yc, zp],
      [xc + hx * 0.25, yc, zp + hz],
      [xc - hx * 0.65, yc, zp + hz * 0.85],
      [xc - hx, yc, zp],
      [xc - hx * 0.65, yc, zp - hz * 0.85],
      [xc + hx * 0.25, yc, zp - hz],
    ]);
    bodyCarbon.addLoft(pylonRings, true, true);
  }

  // Endplates esculpidos y redondeados en lágrima/ala (sin esquinas cuadradas ni cajas rectas)
  const endplateContour = [
    [-1.88, 1.085], // Nariz delantera redondeada
    [-1.92, 1.135],
    [-1.99, 1.168], // Arco superior suave
    [-2.09, 1.166],
    [-2.175, 1.142], // Cola trasera estilizada
    [-2.185, 1.105],
    [-2.145, 1.042], // Recorte inferior aerodinámico curvo
    [-2.055, 1.018],
    [-1.955, 1.028],
    [-1.895, 1.055],
  ];
  for (const side of [-1, 1]) {
    const zIn = side * 0.836;
    const zMid = side * 0.844;
    const zOut = side * 0.852;
    const z0 = Math.min(zIn, zOut);
    const z1 = Math.max(zIn, zOut);
    const epRings = [
      endplateContour.map(([x, y]) => [x, y, z0]),
      endplateContour.map(([x, y]) => [
        x + (x < -2.03 ? -0.004 : 0.004),
        y,
        zMid,
      ]),
      endplateContour.map(([x, y]) => [x, y, z1]),
    ];
    bodyCarbon.addLoft(epRings, true, true);
  }
}

// ---- 4) Interior GT3 COMPLETO (visible hasta el suelo en Y = 0.22 m!) ----
const bodyInterior = new PrimBuilder();
const bodyHarnesses = new PrimBuilder();
const bodyMetal = new PrimBuilder();
const bodyCouplers = new PrimBuilder();
const headlights = new PrimBuilder();
const taillights = new PrimBuilder();
const wheelAccentGreen = new PrimBuilder();
const bodyMirrorGlass = new PrimBuilder();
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
// Visera compacta del cuadro de instrumentos del piloto (baja para no tapar visibilidad)
bodyInterior.addBox(0.52, 0.74, 0.84, 0.872, -0.48, -0.14);
// Guantera del copiloto (lado derecho Z = +0.14 .. +0.55)
bodyInterior.addBox(0.49, 0.55, 0.54, 0.7, 0.14, 0.55);

// 2 Asientos baquet GT3 COMPLETOS y redondeados (desde el suelo Y=0.23 hasta Y=1.12)
bodyInterior.addGT3Seat(-0.31, true);
bodyInterior.addGT3Seat(0.31, true);

// Volante GT3 estilo mariposa en fibra de carbono (sin marcas) con pantalla central, LEDs de RPM,
// 4 selectores rotativos, 10 botones iluminados, encoders de pulgar y levas traseras (centrado en X=0.34, Y=0.78, Z=-0.31)
const swX = 0.34,
  swY = 0.825,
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

// Pantalla central oscura integrada del volante (encaja justo detrás del display digital vivo #hdash del HUD)
bodyCarbon.addBox(
  swX - 0.012,
  swX - 0.006,
  swY + 0.006,
  swY + 0.072,
  swZ - 0.056,
  swZ + 0.056,
);
bodyInterior.addBox(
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

// Espejo retrovisor interior discreto pegado al borde superior del parabrisas (el reflejo en vivo va en #hmirror)
bodyInterior.addTube([0.43, 1.155, 0], [0.445, 1.122, 0], 0.006, 6);
bodyInterior.addBox(0.43, 0.452, 1.095, 1.128, -0.08, 0.08);
bodyMirrorGlass.addQuad(
  [0.428, 1.099, 0.075],
  [0.428, 1.099, -0.075],
  [0.428, 1.124, -0.075],
  [0.428, 1.124, 0.075],
  [-0.985, 0, -0.17],
);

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
bodyMetal.addTube([-0.39, 1.11, -0.47], [0.35, 1.148, -0.47], rcR * 0.9, 8);
bodyMetal.addTube([-0.39, 1.11, 0.47], [0.35, 1.148, 0.47], rcR * 0.9, 8);
bodyMetal.addTube([0.35, 1.148, -0.47], [0.35, 1.148, 0.47], rcR * 0.8, 8);
bodyMetal.addTube([0.35, 1.148, -0.47], [0.82, 0.72, -0.58], rcR * 0.9, 8);
bodyMetal.addTube([0.35, 1.148, 0.47], [0.82, 0.72, 0.58], rcR * 0.9, 8);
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
  [swX - 0.002, swY + 0.018, swZ - 0.088],
  [swX - 0.002, swY + 0.036, swZ - 0.088],
  0.008,
  10,
);
bodyMetal.addTube(
  [swX - 0.002, swY + 0.018, swZ + 0.088],
  [swX - 0.002, swY + 0.036, swZ + 0.088],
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

// ---- 2 grandes cañones de escape redondos centrales altos en titanio (estilo Ford GT / Huracán EVO / SVJ) ----
for (const ez of [-0.25, 0.25]) {
  // Tubo exterior grueso de titanio cepillado saliendo del centro de la zaga
  bodyMetal.addTube([-2.145, 0.525, ez], [-1.95, 0.525, ez], 0.068, 22);
  // Labio biselado trasero metálico del cañón de escape
  const lipPts = [];
  for (let i = 0; i <= 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    lipPts.push([-2.144, 0.525 + Math.sin(a) * 0.062, ez + Math.cos(a) * 0.062]);
  }
  bodyMetal.addCurvedPipe(lipPts, 0.009, 8, 0);
  // Aro interior azulado de titanio quemado por temperatura de escape
  const tintPts = [];
  for (let i = 0; i <= 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    tintPts.push([-2.138, 0.525 + Math.sin(a) * 0.056, ez + Math.cos(a) * 0.056]);
  }
  bodyCouplers.addCurvedPipe(tintPts, 0.005, 6, 0);
}

// ---- Motor V8 BITURBO longitudinal central-trasero visible bajo la luna trasera ----
// Bloque motor central en V, cárter y caja de cambios / transaxle aleteada trasera
bodyMetal.addBox(-1.48, -0.64, 0.46, 0.68, -0.31, 0.31);
// Carcasa de caja de cambios / transaxle longitudinal de aluminio con aletas de refrigeración (al fondo del vano)
bodyMetal.addBox(-1.82, -1.52, 0.52, 0.66, -0.145, 0.145);
for (const rz of [-0.1, -0.05, 0, 0.05, 0.1]) {
  bodyMetal.addBox(-1.8, -1.54, 0.655, 0.682, rz - 0.007, rz + 0.007);
}
for (const rx of [-1.74, -1.64]) {
  bodyMetal.addBox(rx - 0.007, rx + 0.007, 0.655, 0.68, -0.135, 0.135);
}

// Característico colector de admisión central longitudinal acanalado en aluminio + rayas rojas
bodyMetal.addBox(-1.34, -0.68, 0.69, 0.805, -0.092, 0.092);
for (const pz of [-0.072, -0.036, 0, 0.036, 0.072]) {
  bodyMetal.addBox(-1.32, -0.7, 0.802, 0.818, pz - 0.006, pz + 0.006);
}
// Rayas rojas longitudinales racing sobre el colector central acanalado
for (const rz of [-0.054, 0.0, 0.054]) {
  bodyHarnesses.addBox(-1.31, -0.71, 0.808, 0.822, rz - 0.005, rz + 0.005);
}

// Dos bancadas V8 en aluminio cepillado con doble raya roja longitudinal + 8 trompetas de admisión (4 por bancada)
for (const side of [-1, 1]) {
  const z0 = side > 0 ? 0.135 : -0.285;
  const z1 = side > 0 ? 0.285 : -0.135;
  const zMid = side * 0.21;
  bodyMetal.addBox(-1.34, -0.7, 0.67, 0.775, z0, z1);
  // Rayas rojas longitudinales sobre cada tapa de balancines V8
  bodyHarnesses.addBox(-1.32, -0.72, 0.773, 0.785, zMid - 0.022, zMid - 0.011);
  bodyHarnesses.addBox(-1.32, -0.72, 0.773, 0.785, zMid + 0.011, zMid + 0.022);
}
// 8 conductos de admisión (4 por bancada V8)
for (const rx of [-0.76, -0.94, -1.12, -1.28]) {
  bodyMetal.addTube([rx, 0.73, -0.21], [rx, 0.76, -0.09], 0.022, 8);
  bodyMetal.addTube([rx, 0.73, 0.21], [rx, 0.76, 0.09], 0.022, 8);
}

// DOS TURBOCOMPRESORES gemelos bien visibles tras la luna trasera (izq y der)
bodyMetal.addTurboSnail(-1.12, 0.79, -0.35, 1.0, -1);
bodyMetal.addTurboSnail(-1.12, 0.79, 0.35, 1.0, 1);

// Tuberías metálicas curvadas de carga (admisión/soplado desde los turbos hacia el colector central)
for (const side of [-1, 1]) {
  bodyMetal.addCurvedPipe(
    [
      [-1.08, 0.83, side * 0.39],
      [-0.92, 0.86, side * 0.36],
      [-0.76, 0.84, side * 0.2],
      [-0.72, 0.79, side * 0.09],
    ],
    0.026,
    10,
    2,
  );
}

// 8 Colectores de escape tubulares V8 (4 por bancada) hacia las turbinas y bajando a los 4 escapes
for (const side of [-1, 1]) {
  for (const hx of [-0.76, -0.94, -1.12, -1.28]) {
    bodyMetal.addCurvedPipe(
      [
        [hx, 0.56, side * 0.31],
        [hx - 0.06, 0.54, side * 0.42],
        [-1.16, 0.73, side * 0.33],
      ],
      0.018,
      8,
      2,
    );
  }
  // Downpipes gruesos desde cada turbina hacia las parejas de colas cuadradas traseras
  bodyMetal.addCurvedPipe(
    [
      [-1.24, 0.74, side * 0.32],
      [-1.56, 0.62, side * 0.38],
      [-1.82, 0.42, side * 0.4],
      [-1.96, 0.28, side * 0.39],
    ],
    0.03,
    10,
    2,
  );
  // Intercooler lateral de aluminio
  bodyMetal.addBox(-1.02, -0.68, 0.48, 0.68, side * 0.4, side * 0.48);
}

// Manguitos de silicona azul racing en la admisión/soplado de ambos turbos (como en la foto de referencia)
for (const side of [-1, 1]) {
  bodyCouplers.addTube(
    [-1.02, 0.85, side * 0.38],
    [-0.93, 0.86, side * 0.36],
    0.033,
    10,
  );
  bodyCouplers.addTube(
    [-0.84, 0.85, side * 0.28],
    [-0.76, 0.83, side * 0.2],
    0.031,
    10,
  );
  // Boca azul de admisión en cada compresor
  bodyCouplers.addTube(
    [-1.12, 0.79, side * 0.38],
    [-1.12, 0.79, side * 0.46],
    0.044,
    12,
  );
}

// ---- 6a) Subchasis tubular en X plata + conductos carbono mamparo + fontanería AN + depósito cárter seco + tapones ----
{
  // 1. Tomas y conductos de aire en FIBRA DE CARBONO VISTA pegados al mamparo superior (parte alta del vano motor)
  for (const side of [-1, 1]) {
    const z0 = side > 0 ? 0.05 : -0.45;
    const z1 = side > 0 ? 0.45 : -0.05;
    // Caja/conducto de carbono pegado al mamparo superior bajo las primeras ranuras de la luna
    const ductRings = [z0, z1].map((z) => [
      [-0.5, 0.82, z],
      [-0.5, 1.0, z],
      [-0.72, 0.96, z],
      [-0.76, 0.84, z],
    ]);
    bodyCarbon.addLoft(ductRings, true, true);
  }
  // Tabique / panel superior de carbono uniendo ambas tomas contra el mamparo
  bodyCarbon.addBox(-0.56, -0.48, 0.78, 0.99, -0.46, 0.46);

  // 2. Gran cruceta estructural tubular en X en aluminio gris plata muy marcada justo por encima del V8
  bodyMetal.addTube([-0.56, 1.03, -0.44], [-1.58, 0.84, 0.44], 0.019, 12);
  bodyMetal.addTube([-0.56, 1.03, 0.44], [-1.58, 0.84, -0.44], 0.019, 12);
  // Nudo central mecanizado donde cruza la X
  bodyMetal.addTube([-1.07, 0.915, 0], [-1.07, 0.96, 0], 0.036, 14);

  // 3. Largueros tubulares laterales del subchasis + cartelas/escuadras mecanizadas en las esquinas + travesaño trasero
  for (const side of [-1, 1]) {
    bodyMetal.addTube(
      [-0.56, 1.01, side * 0.45],
      [-1.58, 0.83, side * 0.46],
      0.017,
      10,
    );
    bodyMetal.addTube(
      [-0.58, 1.01, side * 0.44],
      [-0.58, 0.62, side * 0.44],
      0.015,
      8,
    );
    bodyMetal.addTube(
      [-1.58, 0.83, side * 0.45],
      [-1.58, 0.56, side * 0.44],
      0.016,
      8,
    );
    // Cartela/escuadra CNC en las esquinas traseras del subchasis
    bodyMetal.addBox(
      -1.63,
      -1.53,
      0.74,
      0.85,
      side > 0 ? 0.4 : -0.47,
      side > 0 ? 0.47 : -0.4,
    );
    // Tirantes traseros en V bajando hacia la caja de cambios aleteada
    bodyMetal.addTube(
      [-1.58, 0.83, side * 0.26],
      [-1.74, 0.64, side * 0.06],
      0.015,
      8,
    );
  }
  // Travesaño trasero estructural del subchasis
  bodyMetal.addTube([-1.58, 0.83, -0.46], [-1.58, 0.83, 0.46], 0.019, 10);

  // 4. Gran depósito cilíndrico de aluminio (cárter seco / refrigeración) en la esquina inferior izquierda + bote auxiliar
  bodyMetal.addTube([-1.42, 0.65, -0.27], [-1.42, 0.815, -0.27], 0.098, 20);
  // Tapón de presión superior mecanizado
  bodyMetal.addTube([-1.41, 0.815, -0.27], [-1.41, 0.868, -0.27], 0.028, 14);
  // Segundo bote cilíndrico auxiliar de aluminio (respiradero) delante a la izquierda
  bodyMetal.addTube([-1.14, 0.72, -0.37], [-1.14, 0.82, -0.37], 0.044, 14);
  bodyMetal.addTube([-1.14, 0.82, -0.37], [-1.14, 0.842, -0.37], 0.022, 10);

  // 5. Fontanería de carreras: latiguillos metálicos trenzados + manguito principal + racores AN azul y rojo
  // Manguito principal grueso desde el depósito cilíndrico hacia el centro del bloque
  bodyCarbon.addCurvedPipe(
    [
      [-1.33, 0.8, -0.21],
      [-1.18, 0.825, -0.11],
      [-1.02, 0.79, -0.02],
    ],
    0.016,
    8,
    2,
  );
  bodyCouplers.addTube([-1.36, 0.8, -0.23], [-1.31, 0.808, -0.18], 0.023, 8);
  bodyHarnesses.addTube([-1.31, 0.808, -0.18], [-1.27, 0.814, -0.15], 0.023, 8);

  // Pareja de latiguillos metálicos trenzados curvados desde el colector central a cada bancada V8 con racores AN
  for (const side of [-1, 1]) {
    bodyMetal.addCurvedPipe(
      [
        [-1.24, 0.79, side * 0.04],
        [-1.32, 0.785, side * 0.12],
        [-1.26, 0.76, side * 0.19],
      ],
      0.0085,
      8,
      2,
    );
    // Racores anodizados azul y rojo (tipo AN) en los terminales del colector central
    bodyCouplers.addTube(
      [-1.22, 0.795, side * 0.032],
      [-1.26, 0.795, side * 0.048],
      0.014,
      8,
    );
    bodyHarnesses.addTube(
      [-1.26, 0.795, side * 0.048],
      [-1.29, 0.792, side * 0.068],
      0.013,
      8,
    );
  }
  // Latiguillo trenzado transversal inferior conectando el depósito con el lado derecho
  bodyMetal.addCurvedPipe(
    [
      [-1.44, 0.72, -0.17],
      [-1.48, 0.71, 0.02],
      [-1.42, 0.72, 0.22],
    ],
    0.011,
    8,
    2,
  );
  bodyCouplers.addTube([-1.44, 0.72, -0.17], [-1.46, 0.715, -0.12], 0.019, 8);
  bodyHarnesses.addTube([-1.46, 0.715, -0.12], [-1.47, 0.712, -0.08], 0.018, 8);

  // 6. Bocas de llenado rápido de combustible CNC en aluminio empotradas a ras en el centro del hombro trasero (Z = ±0.755)
  for (const side of [-1, 1]) {
    // Anclajes superiores CNC en aluminio del alerón "cuello de cisne" sobre el plano de carbono
    const sz = side * 0.26;
    bodyMetal.addBox(-2.01, -1.91, 1.142, 1.168, sz - 0.016, sz + 0.016);
    const fx = -0.92,
      fy = 0.946,
      fz = side * 0.755;
    // Helper de disco cilíndrico vertical sólido (con tapa superior cerrada y ligera inclinación siguiendo el hombro)
    const addFlushCap = (prim, r, yBot, yTop, segs = 18) => {
      const slope = -0.055 * side;
      const topCenterIdx = prim.pos.length / 3;
      prim.pos.push(fx, yTop, fz);
      prim.nrm.push(0, 1, 0);
      prim.uv.push(0.5, 0.5);
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const dx = Math.cos(a) * r;
        const dz = Math.sin(a) * r;
        prim.pos.push(fx + dx, yTop + dz * slope, fz + dz);
        prim.nrm.push(0, 1, 0);
        prim.uv.push(0.5 + 0.5 * Math.cos(a), 0.5 + 0.5 * Math.sin(a));
      }
      for (let i = 0; i < segs; i++) {
        const nxt = (i + 1) % segs;
        prim.idx.push(topCenterIdx, topCenterIdx + 1 + nxt, topCenterIdx + 1 + i);
      }
      prim.addTube([fx, yBot, fz], [fx, yTop, fz], r, segs);
    };
    // Brida exterior de aluminio CNC (sólida, centrada en Z = ±0.755 sin asomar al vano motor)
    addFlushCap(bodyMetal, 0.04, fy - 0.012, fy + 0.004, 18);
    // Anillo oscuro empotrado interior
    addFlushCap(bodyCarbon, 0.029, fy - 0.002, fy + 0.006, 16);
    // Tapón central metálico de llenado rápido
    addFlushCap(bodyMetal, 0.017, fy + 0.002, fy + 0.009, 14);
  }
}

// ---- 6b) Doble toma aerodinámica compacta tipo NACA / nostril en el capó (enrasada, pintada y discreta) ----
{
  // Altura exacta del capó cerrado entre X = 1.94 y X = 1.20
  const hoodY = (x) => {
    if (x >= 1.66) return 0.8 - ((x - 1.66) / 0.28) * 0.13;
    if (x >= 1.46) return 0.84 - ((x - 1.46) / 0.2) * 0.04;
    return 0.86 - ((x - 1.2) / 0.26) * 0.02;
  };

  for (const side of [-1, 1]) {
    const zCenter = side * 0.245;

    // 1. Carena/nervio lateral esculpido en el COLOR DE LA CARROCERÍA que enmarca cada conducto NACA
    //    (dos finas crestas aerodinámicas suaves que nacen en la boca y se funden suavemente hacia atrás en el capó)
    const wallXs = [1.73, 1.69, 1.64, 1.56, 1.46, 1.36, 1.26];
    for (const edge of [-1, 1]) {
      const zBase = zCenter + edge * 0.105;
      const ridgeRings = wallXs.map((x, idx) => {
        const t = idx / (wallXs.length - 1); // 0 en morro -> 1 atrás fundido en el capó
        const fade =
          idx === 0 ? 0.0 : idx === 1 ? 0.85 : Math.pow(1 - t, 1.35);
        const h = 0.016 * fade;
        const ySurf = hoodY(x);
        const wOut = 0.028 * (0.5 + 0.5 * fade);
        const zIn = zBase - edge * 0.008;
        const zOut = zBase + edge * wOut;
        const z0 = Math.min(zIn, zOut);
        const z1 = Math.max(zIn, zOut);
        return [
          [x, ySurf - 0.006, z0],
          [x, ySurf + h, zBase],
          [x, ySurf + h * 0.65, zBase + edge * wOut * 0.55],
          [x, ySurf - 0.004, z1],
        ];
      });
      bodyMain.addLoft(ridgeRings, true, true);
    }

    // 2. Boca estrecha y estilizada en carbono/rejilla oscura en la entrada del conducto (solo ~18 cm × 1.7 cm)
    const xSlotFront = 1.705;
    const xSlotBack = 1.625;
    const yFront = hoodY(xSlotFront);
    const yBack = hoodY(xSlotBack);
    const zMin = zCenter - 0.095;
    const zMax = zCenter + 0.095;

    // Fondo oscuro del conducto NACA inclinado suavemente siguiendo el capó
    const slotRings = [zMin, zMin + 0.012, zMax - 0.012, zMax].map((z, i) => {
      const isEdge = i === 0 || i === 3;
      const hFront = isEdge ? 0.002 : 0.013;
      const hBack = isEdge ? 0.001 : 0.006;
      return [
        [xSlotFront, yFront - 0.003, z],
        [xSlotFront - 0.012, yFront + hFront, z],
        [xSlotBack, yBack + hBack, z],
        [xSlotBack, yBack - 0.003, z],
      ];
    });
    bodyCarbon.addLoft(slotRings, true, true);

    // Fino bisel redondeado de borde en carbono alrededor de la ranura estrecha
    bodyCarbon.addCurvedPipe(
      [
        [xSlotFront - 0.004, yFront + 0.008, zMin + 0.004],
        [xSlotFront - 0.008, yFront + 0.013, zCenter],
        [xSlotFront - 0.004, yFront + 0.008, zMax - 0.004],
      ],
      0.0055,
      8,
      2,
    );
    // Fina lama central horizontal metálica oscura dentro de la ranura
    bodyMetal.addBox(
      xSlotFront - 0.022,
      xSlotFront - 0.01,
      yFront + 0.004,
      yFront + 0.007,
      zMin + 0.014,
      zMax - 0.014,
    );
  }
}

// ---- 6c) Líneas de corte / juntas de apertura (puertas laterales + manillas enrasadas + capó delantero + cierres rápidos) ----
{
  // Interpolador exacto de la superficie de bodyStations en cualquier X (para que las juntas vayan pegadas al milímetro)
  const sampleBody = (x) => {
    for (let i = 0; i < bodyStations.length - 1; i++) {
      const a = bodyStations[i],
        b = bodyStations[i + 1];
      if ((x <= a.x && x >= b.x) || (x >= a.x && x <= b.x)) {
        const t = (a.x - x) / (a.x - b.x || 1);
        const lerp = (u, v) => u + (v - u) * t;
        return {
          ySill: lerp(a.ySill, b.ySill),
          yMid: lerp(a.yMid, b.yMid),
          yBelt: lerp(a.yBelt, b.yBelt),
          yTop: lerp(a.yTop, b.yTop),
          wSill: lerp(a.wMid * 0.96, b.wMid * 0.96),
          wMid: lerp(a.wMid, b.wMid),
          wBelt: lerp(a.wBelt, b.wBelt),
          wCrown: lerp(a.wCrown, b.wCrown),
        };
      }
    }
    const last = bodyStations[bodyStations.length - 1];
    return { ...last, wSill: last.wMid * 0.96 };
  };

  // Superficie exacta del capó en (x, z) interpolando entre el centro (yTop) y el hombro (wCrown)
  const hoodSurfY = (x, zAbs) => {
    const s = sampleBody(x);
    const yCrown = s.yTop * 0.95 + s.yBelt * 0.05;
    const zInner = s.wCrown * 0.45;
    if (zAbs <= zInner) return s.yTop;
    const t = Math.min(1, (zAbs - zInner) / Math.max(0.01, s.wCrown - zInner));
    return s.yTop + (yCrown - s.yTop) * t;
  };

  const seamR = 0.0036; // Junta fina de carrocería (~7 mm de línea limpia y legible)

  // 1. JUNTAS DE APERTURA DE LAS DOS PUERTAS (delantera, inferior y trasera + manillas aerodinámicas enrasadas)
  for (const side of [-1, 1]) {
    // Corte vertical delantero de puerta (en X = 0.72, justo detrás del paso de rueda delantero)
    const sf = sampleBody(0.72);
    bodyCarbon.addCurvedPipe(
      [
        [0.72, sf.ySill + 0.01, side * (sf.wSill + 0.003)],
        [0.72, sf.yMid, side * (sf.wMid + 0.003)],
        [0.72, sf.yBelt, side * (sf.wBelt + 0.003)],
        [0.72, sf.yTop * 0.95 + sf.yBelt * 0.05, side * (sf.wCrown + 0.003)],
      ],
      seamR,
      6,
      1,
    );

    // Corte vertical trasero de puerta (inclinado deportivamente: X = -0.52 abajo -> X = -0.45 arriba)
    const srBot = sampleBody(-0.52);
    const srMid = sampleBody(-0.49);
    const srTop = sampleBody(-0.45);
    bodyCarbon.addCurvedPipe(
      [
        [-0.52, srBot.ySill + 0.01, side * (srBot.wSill + 0.003)],
        [-0.49, srMid.yMid, side * (srMid.wMid + 0.003)],
        [-0.46, srTop.yBelt, side * (srTop.wBelt + 0.003)],
        [
          -0.45,
          srTop.yTop * 0.95 + srTop.yBelt * 0.05,
          side * (srTop.wCrown + 0.003),
        ],
      ],
      seamR,
      6,
      1,
    );

    // Corte horizontal inferior de puerta sobre el estribo/talonera (de X = 0.72 a X = -0.52)
    const sillPts = [];
    for (const sx of [0.72, 0.42, 0.1, -0.22, -0.52]) {
      const s = sampleBody(sx);
      sillPts.push([sx, s.ySill + 0.012, side * (s.wSill + 0.003)]);
    }
    bodyCarbon.addCurvedPipe(sillPts, seamR, 6, 1);

    // Manilla de puerta aerodinámica enrasada (bolsillo oscuro + tirador fino metálico junto al corte trasero)
    const sh = sampleBody(-0.34);
    const hz = side * (sh.wBelt + 0.004);
    const hz0 = side > 0 ? sh.wBelt - 0.006 : -(sh.wBelt + 0.008);
    const hz1 = side > 0 ? sh.wBelt + 0.008 : -(sh.wBelt - 0.006);
    bodyCarbon.addBox(-0.4, -0.26, 0.765, 0.798, hz0, hz1);
    bodyMetal.addBox(
      -0.385,
      -0.275,
      0.774,
      0.789,
      hz - 0.004,
      hz + 0.004,
    );
  }

  // 2. JUNTAS DE APERTURA DEL CAPÓ DELANTERO (laterales izq/der + línea transversal curva delantera + cierres AeroCatch)
  const hoodSideXs = [0.94, 1.15, 1.38, 1.6, 1.78, 1.88];
  const hoodSideZs = [0.56, 0.54, 0.52, 0.49, 0.45, 0.41];
  for (const side of [-1, 1]) {
    const pts = hoodSideXs.map((x, idx) => {
      const zAbs = hoodSideZs[idx];
      return [x, hoodSurfY(x, zAbs) + 0.003, side * zAbs];
    });
    bodyCarbon.addCurvedPipe(pts, seamR, 6, 1);
  }
  // Línea transversal frontal curva cerrando el borde delantero del capó entre los faros
  const frontSeamPts = [
    [1.88, -0.41],
    [1.915, -0.22],
    [1.928, 0.0],
    [1.915, 0.22],
    [1.88, 0.41],
  ].map(([x, z]) => [x, hoodSurfY(x, Math.abs(z)) + 0.003, z]);
  bodyCarbon.addCurvedPipe(frontSeamPts, seamR, 6, 1);

  // Dos pequeños cierres rápidos empotrados de competición (AeroCatch) en las esquinas delanteras del capó
  for (const side of [-1, 1]) {
    const lx = 1.8,
      lz = side * 0.34;
    const ly = hoodSurfY(lx, Math.abs(lz));
    bodyCarbon.addBox(lx - 0.032, lx + 0.024, ly - 0.002, ly + 0.005, lz - 0.015, lz + 0.015);
    bodyMetal.addBox(lx - 0.018, lx + 0.012, ly + 0.002, ly + 0.007, lz - 0.007, lz + 0.007);
  }

  // 3. RETROVISORES EXTERIORES BICOLORES ESTILO HYPERCAR GT3 (brazo horizontal en carbono + carcasa inferior carbono
  //    + cubierta superior pintada en el color del coche + amplio espejo reflectante 16 × 7.5 cm orientado al piloto!)
  for (const side of [-1, 1]) {
    // 3a. Brazo aerodinámico horizontal estilizado en fibra de carbono vista saliendo de la puerta junto al pilar A
    const stalkProfile = [
      // [xCenter, yCenter, zPos, halfChordX, halfThickY]
      [0.8, 0.875, side * 0.78, 0.044, 0.014],
      [0.74, 0.915, side * 0.835, 0.03, 0.011],
      [0.67, 0.942, side * 0.895, 0.028, 0.01],
      [0.61, 0.954, side * 0.948, 0.032, 0.012],
    ];
    const stalkRings = stalkProfile.map(([xc, yc, z, hx, hy]) => {
      const ring = [
        [xc + hx, yc, z],
        [xc + hx * 0.3, yc + hy, z],
        [xc - hx * 0.6, yc + hy * 0.85, z],
        [xc - hx, yc, z],
        [xc - hx * 0.6, yc - hy * 0.85, z],
        [xc + hx * 0.3, yc - hy, z],
      ];
      return side > 0 ? ring : ring.reverse();
    });
    bodyCarbon.addLoft(stalkRings, true, true);

    // 3b. Carcasa inferior en fibra de carbono (se funde desde el brazo hasta la punta exterior del retrovisor)
    //     y cubierta superior abombada pintada en color carrocería (elevada +4.5 cm para verse completa desde el cockpit)
    const capStations = [
      // [zOffset, xFront, xBack, ySplit, yTop, yBot]
      [0.915, 0.645, 0.545, 0.968, 1.014, 0.938],
      [0.955, 0.675, 0.535, 0.971, 1.031, 0.931],
      [1.005, 0.685, 0.528, 0.974, 1.038, 0.93],
      [1.055, 0.665, 0.524, 0.978, 1.03, 0.936],
      [1.1, 0.625, 0.522, 0.982, 1.01, 0.954],
      [1.128, 0.578, 0.532, 0.986, 0.992, 0.978],
    ];

    // Mitad superior pintada (bodyMain)
    const upperRings = capStations.map(([zAbs, xF, xB, yMid, yT]) => {
      const z = side * zAbs;
      const xPeak = xB + (xF - xB) * 0.42;
      const ring = [
        [xF, yMid, z],
        [xPeak + (xF - xPeak) * 0.5, yMid + (yT - yMid) * 0.72, z],
        [xPeak, yT, z],
        [xB + 0.012, yT - (yT - yMid) * 0.14, z],
        [xB, yMid, z],
      ];
      return side > 0 ? ring : ring.reverse();
    });
    bodyMain.addLoft(upperRings, true, true);

    // Mitad inferior en fibra de carbono vista (bodyCarbon)
    const lowerRings = capStations.map(([zAbs, xF, xB, yMid, , yB]) => {
      const z = side * zAbs;
      const xLow = xB + (xF - xB) * 0.46;
      const ring = [
        [xF, yMid + 0.002, z],
        [xB, yMid + 0.002, z],
        [xB + 0.012, yB + (yMid - yB) * 0.16, z],
        [xLow, yB, z],
        [xLow + (xF - xLow) * 0.55, yB + (yMid - yB) * 0.3, z],
      ];
      return side > 0 ? ring : ring.reverse();
    });
    bodyCarbon.addLoft(lowerRings, true, true);

    // 3c. Amplio cristal espejo cromado reflectante (16 × 7.5 cm) mirando hacia atrás/piloto en la cara posterior
    const zIn = side * 0.932;
    const zOut = side * 1.09;
    const xIn = 0.533;
    const xOut = 0.518; // Ligera orientación hacia el piloto para reflejo limpio
    const yBotG = 0.942;
    const yTopG = 1.02;
    const nrm = [-0.985, 0.0, -side * 0.17];
    if (side > 0) {
      bodyMirrorGlass.addQuad(
        [xOut, yBotG, zOut],
        [xIn, yBotG, zIn],
        [xIn, yTopG, zIn],
        [xOut, yTopG, zOut],
        nrm,
      );
    } else {
      bodyMirrorGlass.addQuad(
        [xIn, yBotG, zIn],
        [xOut, yBotG, zOut],
        [xOut, yTopG, zOut],
        [xIn, yTopG, zIn],
        nrm,
      );
    }
  }
}

// ---- 7) Faros LED delanteros estilo GT3 Endurance (enrasados al milímetro en la chapa del morro sin salirse) ----
for (const side of [-1, 1]) {
  // 1. Doble tira LED horizontal envolvente pegada al contorno exacto del morro (+1.2 cm para verse continua sin huecos)
  const upperBlade = [
    [2.094, 0.446, side * 0.41], // Punta interior metida suavemente en el morro
    [2.118, 0.452, side * 0.47],
    [2.058, 0.484, side * 0.698],
    [1.944, 0.528, side * 0.818],
    [1.778, 0.568, side * 0.844],
    [1.735, 0.576, side * 0.818], // Punta trasera metida suavemente dentro de la aleta
  ];
  const lowerBlade = [
    [2.1, 0.394, side * 0.41],
    [2.124, 0.4, side * 0.47],
    [2.064, 0.432, side * 0.716],
    [1.95, 0.476, side * 0.828],
    [1.785, 0.516, side * 0.85],
    [1.742, 0.524, side * 0.822],
  ];
  headlights.addCurvedPipe(upperBlade, 0.011, 8, 2);
  headlights.addCurvedPipe(lowerBlade, 0.011, 8, 2);
  // Fino bisel oscuro enrasado justo detrás de cada tira LED (sin sobresalir de la chapa)
  bodyCarbon.addCurvedPipe(
    upperBlade.map(([x, y, z]) => [x - 0.005, y - 0.002, z * 0.992]),
    0.0145,
    8,
    2,
  );
  bodyCarbon.addCurvedPipe(
    lowerBlade.map(([x, y, z]) => [x - 0.005, y - 0.002, z * 0.992]),
    0.0145,
    8,
    2,
  );

  // 2. Módulo principal LED trapezoidal inferior enrasado en el paragolpes
  const podZ0 = side > 0 ? 0.52 : -0.66;
  const podZ1 = side > 0 ? 0.66 : -0.52;
  bodyCarbon.addBox(2.0, 2.092, 0.238, 0.352, podZ0 - 0.012, podZ1 + 0.012);
  headlights.addBox(2.088, 2.104, 0.254, 0.336, podZ0 + 0.01, podZ1 - 0.01);

  // 3. Pareja de barras auxiliares GT3 Endurance de 4 LEDs empotradas a ras en el centro del morro
  const barZ0 = side > 0 ? 0.1 : -0.3;
  const barZ1 = side > 0 ? 0.3 : -0.1;
  bodyCarbon.addBox(2.05, 2.116, 0.432, 0.482, barZ0 - 0.01, barZ1 + 0.01);
  for (let d = 0; d < 4; d++) {
    const dz = barZ0 + 0.025 + d * 0.05;
    headlights.addTube([2.112, 0.457, dz], [2.126, 0.457, dz], 0.0155, 10);
  }
}
// Carcasa oscura del cuadro de instrumentos GT3 (detrás del volante, sin rectángulo blanco cegador)
bodyCarbon.addBox(0.505, 0.525, 0.77, 0.845, -0.41, -0.21);

// Pilotos traseros LED agresivos en firma Y angular (embutidos en la rejilla superior de carbono) + 3ª luz freno + luz FIA
for (const side of [-1, 1]) {
  // 1. Barra principal horizontal superior afilada
  taillights.addCurvedPipe(
    [
      [-2.114, 0.725, side * 0.44],
      [-2.114, 0.735, side * 0.62],
      [-2.092, 0.728, side * 0.745],
    ],
    0.013,
    8,
    1,
  );
  // 2. Rama diagonal superior de la firma Y hacia la esquina exterior
  taillights.addCurvedPipe(
    [
      [-2.114, 0.728, side * 0.58],
      [-2.096, 0.758, side * 0.72],
    ],
    0.011,
    8,
    1,
  );
  // 3. Rama diagonal inferior de la firma Y + barra inferior de freno
  taillights.addCurvedPipe(
    [
      [-2.114, 0.725, side * 0.58],
      [-2.104, 0.668, side * 0.715],
      [-2.114, 0.662, side * 0.46],
    ],
    0.011,
    8,
    1,
  );
}
// 3ª luz de freno LED central alta bajo el borde del capó trasero (estilo superdeportivo)
taillights.addBox(-2.106, -2.092, 0.79, 0.808, -0.16, 0.16);
// Luz central vertical FIA de lluvia/freno centrada sobre el difusor
bodyCarbon.addBox(-2.112, -2.08, 0.275, 0.375, -0.044, 0.044);
taillights.addBox(-2.12, -2.104, 0.286, 0.364, -0.03, 0.03);

// ---- 8) Rueda canónica centrada en (0, 0, 0): neumático ultra-bajo perfil (4,7 cm) + llanta 22" ultraligera de radios en Y + disco carbocerámico ----
const wheelTire = new PrimBuilder();
wheelTire.addWheelProfile(
  [
    [0.275, -0.132],
    [0.304, -0.138],
    [0.318, -0.132],
    [0.325, -0.116],
    [0.325, 0.116],
    [0.318, 0.132],
    [0.304, 0.138],
    [0.275, 0.132],
  ],
  36,
);

const wheelRim = new PrimBuilder();
// Aro exterior 22" HUECO (barril abierto por completo para ver los frenos a través de los radios!)
wheelRim.addWheelProfile(
  [
    [0.264, -0.128],
    [0.278, -0.13],
    [0.278, -0.112],
    [0.264, -0.108],
    [0.264, 0.108],
    [0.278, 0.112],
    [0.278, 0.13],
    [0.264, 0.128],
  ],
  36,
);
// Disco de freno carbocerámico gigante (declarado aquí para compartir el material oscuro con los 5 asientos de tornillo)
const wheelBrakeDisc = new PrimBuilder();
// Buje central de 5 tornillos (5-lug): plato mecanizado + tapa central + 5 alojamientos y 5 tornillos hexagonales
wheelRim.addCylinderZ(0.082, -0.072, 0.072, 24);
// Tapa central enrasada del buje
wheelRim.addCylinderZ(0.03, -0.086, 0.086, 18);
// 5 radios principales que se dividen en 2 cada uno (10 brazos en Y) + 5 tornillos hexagonales en ambas caras
for (const faceSign of [-1, 1]) {
  const zHub = faceSign * 0.074;
  const zSplit = faceSign * 0.096;
  const zRim = faceSign * 0.12;
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2;
    const x0 = Math.cos(a) * 0.068,
      y0 = Math.sin(a) * 0.068;
    const xMid = Math.cos(a) * 0.138,
      yMid = Math.sin(a) * 0.138;
    // Tronco del radio desde el plato central hasta la bifurcación en 2
    wheelRim.addTube([x0, y0, zHub], [xMid, yMid, zSplit], 0.0115, 8);
    // Dos brazos en Y hacia el aro exterior 22"
    for (const da of [-0.21, 0.21]) {
      const a2 = a + da;
      wheelRim.addTube(
        [xMid, yMid, zSplit],
        [Math.cos(a2) * 0.268, Math.sin(a2) * 0.268, zRim],
        0.0092,
        8,
      );
    }
    // Alojamiento empotrado oscuro + tornillo hexagonal de acero (5 tornillos a 72° entre radios)
    const aBolt = ((k + 0.5) / 5) * Math.PI * 2;
    const bx = Math.cos(aBolt) * 0.056;
    const by = Math.sin(aBolt) * 0.056;
    // Asiento cónico oscuro del tornillo (usando material oscuro del disco)
    wheelBrakeDisc.addTube(
      [bx, by, faceSign * 0.068],
      [bx, by, faceSign * 0.078],
      0.0125,
      10,
    );
    // Cabeza hexagonal metálica del tornillo (6 caras reales!)
    wheelRim.addTube(
      [bx, by, faceSign * 0.072],
      [bx, by, faceSign * 0.088],
      0.0082,
      6,
    );
  }
}

// Disco de freno carbocerámico gigante (dentro del barril 22" abierto de la rueda, muy visible tras los radios)
wheelBrakeDisc.addCylinderZ(0.224, -0.018, 0.018, 32);
// Campana interior del disco
wheelRim.addCylinderZ(0.118, -0.026, 0.026, 20);

// 4 Pinzas de freno monobloque GT3 AMARILLAS fijas en los 4 bujes (no giran con la rueda!)
// Delante van a las 12 en punto (Math.PI/2, justo sobre el eje vertical de dirección) para que al girar las ruedas
// en el showroom o en curva sean 100% visibles y simétricas tanto en la rueda izquierda como en la derecha!
const bodyCalipersYellow = new PrimBuilder();
const caliperHubs = [
  {
    x: 1.2,
    y: 0.325,
    z: -0.76,
    ang0: Math.PI * 0.5 - 0.46,
    ang1: Math.PI * 0.5 + 0.46,
  }, // FL (12h, eje de dirección)
  {
    x: 1.2,
    y: 0.325,
    z: 0.76,
    ang0: Math.PI * 0.5 - 0.46,
    ang1: Math.PI * 0.5 + 0.46,
  }, // FR (12h, eje de dirección)
  { x: -1.15, y: 0.325, z: -0.77, ang0: -0.48, ang1: 0.48 }, // RL
  { x: -1.15, y: 0.325, z: 0.77, ang0: -0.48, ang1: 0.48 }, // RR
];
for (const h of caliperHubs) {
  const cRings = [];
  const cSegs = 10;
  for (let i = 0; i <= cSegs; i++) {
    const a = h.ang0 + (i / cSegs) * (h.ang1 - h.ang0);
    const ca = Math.cos(a),
      sa = Math.sin(a);
    const rIn = 0.168,
      rOut = 0.238;
    const zHalf = 0.046;
    // Nota: aplicaremos +0.050 en Y para compensar el RIDE_HEIGHT_DROP de -0.050 y quedar clavadas en Y=0.325!
    const cy = h.y + 0.05;
    cRings.push([
      [h.x + ca * rIn, cy + sa * rIn, h.z - zHalf],
      [h.x + ca * rIn, cy + sa * rIn, h.z + zHalf],
      [h.x + ca * rOut, cy + sa * rOut, h.z + zHalf * 0.85],
      [h.x + ca * rOut, cy + sa * rOut, h.z - zHalf * 0.85],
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
  { name: "body_mirror_glass", prim: bodyMirrorGlass, matIdx: 14 },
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
      baseColorFactor: [0.05, 0.08, 0.12, 0.1],
      metallicFactor: 0.08,
      roughnessFactor: 0.03,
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
      baseColorFactor: [0.85, 0.87, 0.9, 1.0],
      metallicFactor: 0.3,
      roughnessFactor: 0.32,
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
  {
    name: "mirror_chrome_glass",
    pbrMetallicRoughness: {
      baseColorFactor: [0.96, 0.98, 1.0, 1.0],
      metallicFactor: 1.0,
      roughnessFactor: 0.02,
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
