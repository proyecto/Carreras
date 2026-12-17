/**
 * scripts/lib/cars/gt3-prim-builder.mjs
 * Subclase especializada de PrimBuilder con primitivas GT3 reutilizables (tubos curvos, turbo, baquet, aletines, pasos de rueda).
 */
import { PrimBuilder } from "../glb/prim-builder.mjs";

export class GT3PrimBuilder extends PrimBuilder {
  addSphere(cx, cy, cz, r, latSegs = 10, lonSegs = 14) {
    return super.addSphere(cx, cy, cz, r, r, r, latSegs, lonSegs);
  }
  addTube(pA, pB, r, segs = 10) {
    return super.addTube(pA, pB, r, r, segs);
  }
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
