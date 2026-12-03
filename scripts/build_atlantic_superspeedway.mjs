#!/usr/bin/env node
/**
 * Generador procedural de circuito oval Superspeedway:
 * "Atlantic Superspeedway" (atlantic_superspeedway)
 *
 * Características:
 *  - 2 rectas largas (640 m cada una) + 2 grandes curvas de 180° (R = 225 m) -> ~2.694 km por vuelta.
 *  - Pista muy ancha de 22 m (hw = 11 m -> 4 carriles completos de 5,5 m con líneas pintadas) + arcén interior plano (4,5 m).
 *  - Peralte alto de 28° en las dos grandes curvas (borde interior a Y = 0 m, muro exterior a Y = 11,7 m)
 *    con transición cosenoidal suave de 120 m desde los 4° de las rectas.
 *  - Gradas multipiso con cubierta y torres de iluminación en el exterior de AMBAS rectas largas.
 *  - Pit lane completo (entrada, calle de boxes de 14 m, muro separador, 10 boxes con garajes/marquesina y salida)
 *    en el interior de la recta principal.
 *  - Muro exterior SAFER continuo + valla de contención + puente de salida/meta + línea de cuadros.
 *
 * Genera:
 *  - models/tracks/models/atlantic_superspeedway_part01.glb
 *  - models/tracks/atlantic_superspeedway.json
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const OUT_GLB = path.join(
  ROOT,
  "models/tracks/models/atlantic_superspeedway_part01.glb",
);
const OUT_JSON = path.join(ROOT, "models/tracks/atlantic_superspeedway.json");

// ---- 1) Parámetros geométricos del óvalo Superspeedway ----
const STRAIGHT_LEN = 1300.0; // Dos rectas largas de 1.3 km cada una
const TURN_R = 235.0; // Dos curvas enormes de 180° (radio 235 m)
const TURN_LEN = Math.PI * TURN_R; // 738.274 m cada curva
const TOTAL_LEN = 2 * STRAIGHT_LEN + 2 * TURN_LEN; // 4076.549 m (~4.077 km)
const N_SAMPLES = 1360; // ~2.997 m por muestra
const DS = TOTAL_LEN / N_SAMPLES;
const HW = 11.0; // 22 m de pista útil -> 4 carriles holgados de 5,5 m
const APRON_W = 4.5; // Arcén interior plano (d = -11 .. -15.5 m)
const BANK_STRAIGHT_DEG = 4.0;
const BANK_TURN_DEG = 28.0; // Peralte alto de circuito oval
const TRANS_LEN = 150.0; // Transición suave de peralte en entrada/salida de curva

// ---- 2) Generador de spline cerrado antihorario (curvas a izquierdas) ----
function smoothstep(t) {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

/**
 * Evalúa el óvalo en distancia s ∈ [0, TOTAL_LEN):
 *  - [0, S): Frontstretch (+X, Z = +R), d>0 = exterior (+Z), d<0 = interior (-Z / boxes)
 *  - [S, S+T): Curvas 1-2 (180° a izquierdas en X = +S/2)
 *  - [S+T, 2S+T): Backstretch (-X, Z = -R), d>0 = exterior (-Z)
 *  - [2S+T, 2S+2T): Curvas 3-4 (180° a izquierdas en X = -S/2)
 */
function sampleOval(sRaw) {
  const s = ((sRaw % TOTAL_LEN) + TOTAL_LEN) % TOTAL_LEN;
  const S = STRAIGHT_LEN;
  const T = TURN_LEN;
  const halfS = S * 0.5;
  let x, z, tx, tz, bankBlend;

  if (s < S) {
    // Frontstretch (+X en Z = +R)
    x = -halfS + s;
    z = TURN_R;
    tx = 1;
    tz = 0;
    const dStart = s;
    const dEnd = S - s;
    const fStart = dStart < TRANS_LEN ? 1 - smoothstep(dStart / TRANS_LEN) : 0;
    const fEnd = dEnd < TRANS_LEN ? 1 - smoothstep(dEnd / TRANS_LEN) : 0;
    bankBlend = Math.max(fStart, fEnd) * 0.5;
  } else if (s < S + T) {
    // Curvas 1-2 (centro en +halfS, 0; ángulo +PI/2 -> -PI/2)
    const u = s - S;
    const ang = Math.PI * 0.5 - u / TURN_R;
    x = halfS + Math.cos(ang) * TURN_R;
    z = Math.sin(ang) * TURN_R;
    tx = Math.sin(ang);
    tz = -Math.cos(ang);
    const inT = u < TRANS_LEN ? 0.5 + 0.5 * smoothstep(u / TRANS_LEN) : 1.0;
    const outT =
      T - u < TRANS_LEN ? 0.5 + 0.5 * smoothstep((T - u) / TRANS_LEN) : 1.0;
    bankBlend = Math.min(inT, outT);
  } else if (s < 2 * S + T) {
    // Backstretch (-X en Z = -R)
    const u = s - (S + T);
    x = halfS - u;
    z = -TURN_R;
    tx = -1;
    tz = 0;
    const dStart = u;
    const dEnd = S - u;
    const fStart = dStart < TRANS_LEN ? 1 - smoothstep(dStart / TRANS_LEN) : 0;
    const fEnd = dEnd < TRANS_LEN ? 1 - smoothstep(dEnd / TRANS_LEN) : 0;
    bankBlend = Math.max(fStart, fEnd) * 0.5;
  } else {
    // Curvas 3-4 (centro en -halfS, 0; ángulo -PI/2 -> -3PI/2)
    const u = s - (2 * S + T);
    const ang = -Math.PI * 0.5 - u / TURN_R;
    x = -halfS + Math.cos(ang) * TURN_R;
    z = Math.sin(ang) * TURN_R;
    tx = Math.sin(ang);
    tz = -Math.cos(ang);
    const inT = u < TRANS_LEN ? 0.5 + 0.5 * smoothstep(u / TRANS_LEN) : 1.0;
    const outT =
      T - u < TRANS_LEN ? 0.5 + 0.5 * smoothstep((T - u) / TRANS_LEN) : 1.0;
    bankBlend = Math.min(inT, outT);
  }

  const bankDeg =
    BANK_STRAIGHT_DEG + (BANK_TURN_DEG - BANK_STRAIGHT_DEG) * bankBlend;
  const slope = Math.tan((bankDeg * Math.PI) / 180);
  // Borde interior (d = -HW) siempre a Y = 0.0 m; centro a Y = HW * slope; borde exterior (d = +HW) a Y = 2 * HW * slope
  const y = HW * slope;
  const bank = -slope; // trackSurfY = y - d * bank = y + d * slope -> exterior (d>0) sube!

  return { s, x, y, z, tx, tz, bank, slope, bankDeg };
}

/** Convierte coordenadas de pista (s, d) a mundo 3D exacto */
function worldPt(s, d, yOffset = 0, flatApron = false) {
  const p = sampleOval(s);
  const wx = p.x - p.tz * d;
  const wz = p.z + p.tx * d;
  let wy;
  if (flatApron && d < -HW) {
    wy = 0 + yOffset;
  } else {
    const clampedD = Math.max(-HW, Math.min(HW, d));
    wy = p.y - clampedD * p.bank + yOffset;
  }
  return [wx, wy, wz, p];
}

// ---- 3) Constructor de primitivas glTF 2.0 ----
class PrimBuilder {
  constructor() {
    this.pos = [];
    this.nrm = [];
    this.uv = [];
    this.idx = [];
  }

  addQuad(p0, p1, p2, p3, nrm = null, uv0 = [0, 0], uv1 = [1, 0], uv2 = [1, 1], uv3 = [0, 1]) {
    let n = nrm;
    if (!n) {
      const ux = p1[0] - p0[0],
        uy = p1[1] - p0[1],
        uz = p1[2] - p0[2];
      const vx = p3[0] - p0[0],
        vy = p3[1] - p0[1],
        vz = p3[2] - p0[2];
      const nx = uy * vz - uz * vy;
      const ny = uz * vx - ux * vz;
      const nz = ux * vy - uy * vx;
      const len = Math.hypot(nx, ny, nz) || 1;
      n = [nx / len, ny / len, nz / len];
    }
    const base = this.pos.length / 3;
    this.pos.push(
      p0[0], p0[1], p0[2],
      p1[0], p1[1], p1[2],
      p2[0], p2[1], p2[2],
      p3[0], p3[1], p3[2],
    );
    for (let i = 0; i < 4; i++) this.nrm.push(n[0], n[1], n[2]);
    this.uv.push(uv0[0], uv0[1], uv1[0], uv1[1], uv2[0], uv2[1], uv3[0], uv3[1]);
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  /** Caja orientada en coordenadas locales de pista (s0..s1, d0..d1, y0..y1) */
  addTrackBox(s0, s1, d0, d1, y0, y1, flat = true) {
    const a0 = worldPt(s0, d0, y0, flat);
    const a1 = worldPt(s0, d1, y0, flat);
    const b1 = worldPt(s1, d1, y0, flat);
    const b0 = worldPt(s1, d0, y0, flat);
    const c0 = worldPt(s0, d0, y1, flat);
    const c1 = worldPt(s0, d1, y1, flat);
    const d1p = worldPt(s1, d1, y1, flat);
    const d0p = worldPt(s1, d0, y1, flat);
    // Top (+Y), Front (+T at s1), Back (-T at s0), Left (-D at d0), Right (+D at d1)
    this.addQuad(c0, c1, d1p, d0p);
    this.addQuad(b0, d0p, d1p, b1);
    this.addQuad(a1, c1, c0, a0);
    this.addQuad(a0, c0, d0p, b0);
    this.addQuad(b1, d1p, c1, a1);
  }

  /** Caja alineada a ejes mundo (para gradas/boxes en tramos rectos) */
  addWorldBox(x0, x1, y0, y1, z0, z1) {
    const p = (x, y, z) => [x, y, z];
    // +Y
    this.addQuad(p(x0, y1, z0), p(x0, y1, z1), p(x1, y1, z1), p(x1, y1, z0), [0, 1, 0]);
    // -Y
    this.addQuad(p(x0, y0, z1), p(x0, y0, z0), p(x1, y0, z0), p(x1, y0, z1), [0, -1, 0]);
    // +X
    this.addQuad(p(x1, y0, z0), p(x1, y1, z0), p(x1, y1, z1), p(x1, y0, z1), [1, 0, 0]);
    // -X
    this.addQuad(p(x0, y0, z1), p(x0, y1, z1), p(x0, y1, z0), p(x0, y0, z0), [-1, 0, 0]);
    // +Z
    this.addQuad(p(x0, y0, z1), p(x1, y0, z1), p(x1, y1, z1), p(x0, y1, z1), [0, 0, 1]);
    // -Z
    this.addQuad(p(x1, y0, z0), p(x0, y0, z0), p(x0, y1, z0), p(x1, y1, z0), [0, 0, -1]);
  }
}

// ---- 4) Inicializar mallas por material ----
const roadAsphalt = new PrimBuilder();
const roadApron = new PrimBuilder();
const pitAsphalt = new PrimBuilder();
const roadMarkWhite = new PrimBuilder();
const roadMarkYellow = new PrimBuilder();
const roadMarkOrange = new PrimBuilder();
const grassInfield = new PrimBuilder();
const wallSafer = new PrimBuilder();
const wallAccentRed = new PrimBuilder();
const wallPit = new PrimBuilder();
const wallJerseyConcrete = new PrimBuilder();
const wallJerseyRed = new PrimBuilder();
const wallJerseyWhite = new PrimBuilder();
const fenceCatch = new PrimBuilder();
const gstandConcrete = new PrimBuilder();
const gstandSeatsRed = new PrimBuilder();
const gstandSeatsBlue = new PrimBuilder();
const gstandSeatsWhite = new PrimBuilder();
const gstandSeatsYellow = new PrimBuilder();
const gstandGlass = new PrimBuilder();
const gstandRoof = new PrimBuilder();
const pitboxBuilding = new PrimBuilder();
const gantryStart = new PrimBuilder();
const lightPole = new PrimBuilder();
const lightGlow = new PrimBuilder();
const truckTrailerWhite = new PrimBuilder();
const truckTrailerRed = new PrimBuilder();
const truckTrailerBlue = new PrimBuilder();
const truckTrailerYellow = new PrimBuilder();
const truckCabDark = new PrimBuilder();
const tentWhite = new PrimBuilder();
const crowdRed = new PrimBuilder();
const crowdBlue = new PrimBuilder();
const crowdWhite = new PrimBuilder();
const crowdYellow = new PrimBuilder();
const crowdDark = new PrimBuilder();
const crowdOrange = new PrimBuilder();
const crowdGreen = new PrimBuilder();

// ---- 5) Construir la superficie de pista peraltada de 4 carriles + arcén + líneas + muro SAFER + valla ----
const RING_SEGS = 480;
const STEP_S = TOTAL_LEN / RING_SEGS;

for (let i = 0; i < RING_SEGS; i++) {
  const s0 = i * STEP_S;
  const s1 = (i + 1) * STEP_S;
  const v0 = s0 * 0.08;
  const v1 = s1 * 0.08;

  // 5a. Asfalto principal peraltado de 22 m (d = -HW .. +HW) en 4 franjas transversales para curvatura/UV limpia
  const nCross = 4;
  for (let c = 0; c < nCross; c++) {
    const dA = -HW + (c / nCross) * (2 * HW);
    const dB = -HW + ((c + 1) / nCross) * (2 * HW);
    const p00 = worldPt(s0, dA, 0, false);
    const p10 = worldPt(s1, dA, 0, false);
    const p11 = worldPt(s1, dB, 0, false);
    const p01 = worldPt(s0, dB, 0, false);
    // Normal exacta perpendicular al plano peraltado
    const slope = p00[3].slope;
    const ny = 1 / Math.hypot(1, slope);
    const nd = -slope * ny;
    const nx = -p00[3].tz * nd;
    const nz = p00[3].tx * nd;
    roadAsphalt.addQuad(
      p00, p01, p11, p10,
      [nx, ny, nz],
      [c / nCross, v0],
      [(c + 1) / nCross, v0],
      [(c + 1) / nCross, v1],
      [c / nCross, v1],
    );
  }

  // 5b. Arcén interior plano de asfalto (d = -HW - APRON_W .. -HW, a Y = 0)
  {
    const dA = -HW - APRON_W;
    const dB = -HW;
    const p00 = worldPt(s0, dA, 0, true);
    const p10 = worldPt(s1, dA, 0, true);
    const p11 = worldPt(s1, dB, 0, true);
    const p01 = worldPt(s0, dB, 0, true);
    roadApron.addQuad(p00, p01, p11, p10, [0, 1, 0], [0, v0], [1, v0], [1, v1], [0, v1]);
  }

  // 5c. Doble línea amarilla interior (d = -HW + 0.35 y -HW + 0.75) y línea blanca exterior (d = +HW - 0.35)
  const addStripe = (prim, dMid, halfW, yLift = 0.025) => {
    const q00 = worldPt(s0, dMid - halfW, yLift, false);
    const q10 = worldPt(s1, dMid - halfW, yLift, false);
    const q11 = worldPt(s1, dMid + halfW, yLift, false);
    const q01 = worldPt(s0, dMid + halfW, yLift, false);
    prim.addQuad(q00, q01, q11, q10);
  };
  addStripe(roadMarkYellow, -HW + 0.35, 0.12);
  addStripe(roadMarkYellow, -HW + 0.75, 0.12);
  addStripe(roadMarkWhite, HW - 0.35, 0.14);

  // Líneas discontinuas blancas separando los 4 carriles (d = -5.5, 0.0, +5.5)
  if (i % 2 === 0) {
    addStripe(roadMarkWhite, -5.5, 0.1);
    addStripe(roadMarkWhite, 0.0, 0.1);
    addStripe(roadMarkWhite, 5.5, 0.1);
  }

  // 5d. Muro exterior SAFER continuo en d = +HW .. +HW + 1.1 m, altura 1.45 m sobre el borde exterior
  {
    const dIn = HW;
    const dOut = HW + 1.1;
    const wallH = 1.45;
    const b0 = worldPt(s0, dIn, -0.2, false);
    const b1 = worldPt(s1, dIn, -0.2, false);
    const t0 = worldPt(s0, dIn, wallH, false);
    const t1 = worldPt(s1, dIn, wallH, false);
    const t0o = worldPt(s0, dOut, wallH, false);
    const t1o = worldPt(s1, dOut, wallH, false);
    const g0o = [t0o[0], -0.5, t0o[2]];
    const g1o = [t1o[0], -0.5, t1o[2]];
    // Cara interior del muro SAFER (mirando hacia la pista, normal -D)
    wallSafer.addQuad(b0, t0, t1, b1);
    // Coronación superior del muro (normal +Y)
    wallSafer.addQuad(t0, t0o, t1o, t1);
    // Talud / pared exterior del peralte hasta el suelo (Y = -0.5, normal +D)
    wallSafer.addQuad(t0o, g0o, g1o, t1o);

    // Franja roja superior alternando cada 2 segmentos sobre la cara interior del muro
    if (i % 4 < 2) {
      const r0 = worldPt(s0, dIn - 0.03, wallH - 0.34, false);
      const r1 = worldPt(s1, dIn - 0.03, wallH - 0.34, false);
      const r0t = worldPt(s0, dIn - 0.03, wallH - 0.06, false);
      const r1t = worldPt(s1, dIn - 0.03, wallH - 0.06, false);
      wallAccentRed.addQuad(r0, r0t, r1t, r1);
    }

    // Postes de valla de contención (catch fence) cada 2 segmentos + cable superior
    if (i % 2 === 0) {
      const pBase = worldPt(s0, dIn + 0.55, wallH, false);
      const pTop = worldPt(s0, dIn + 0.55, wallH + 3.2, false);
      fenceCatch.addWorldBox(
        pBase[0] - 0.08, pBase[0] + 0.08,
        pBase[1], pTop[1],
        pBase[2] - 0.08, pBase[2] + 0.08,
      );
    }
    const f0b = worldPt(s0, dIn + 0.55, wallH + 2.95, false);
    const f1b = worldPt(s1, dIn + 0.55, wallH + 2.95, false);
    const f0t = worldPt(s0, dIn + 0.55, wallH + 3.2, false);
    const f1t = worldPt(s1, dIn + 0.55, wallH + 3.2, false);
    fenceCatch.addQuad(f0b, f1b, f1t, f0t);
    fenceCatch.addQuad(f1b, f0b, f0t, f1t);
  }
}

// ---- 6) Suelo verde del infield y exterior del estadio (Y = -0.06 m para cero Z-fighting) ----
grassInfield.addWorldBox(-1350, 1350, -1.2, -0.06, -720, 720);

// ---- 6b) Bloques 3D de hormigón tipo New Jersey (circuitos urbanos) en todo el borde interior ----
const JERSEY_PROF = [
  [0.0, 0.0], // 0: pie cara pista
  [0.0, 0.09], // 1: zócalo vertical pista
  [-0.16, 0.34], // 2: faldón inclinado 55° (perfil New Jersey)
  [-0.21, 1.08], // 3: arista superior pista
  [-0.43, 1.08], // 4: arista superior interior
  [-0.48, 0.34], // 5: faldón inclinado interior
  [-0.64, 0.09], // 6: zócalo vertical interior
  [-0.64, 0.0], // 7: pie interior
];

/**
 * Construye un bloque prefabricado 3D de hormigón tipo New Jersey entre (ax, az) y (bx, bz)
 * con su cara frontal mirando hacia el vector normal (nx, nz).
 */
function addJerseyBlock(ax, az, bx, bz, nx, nz, accentPrim, bothSidesStripe = false) {
  let x0 = ax, z0 = az, x1 = bx, z1 = bz;
  let sx = x1 - x0, sz = z1 - z0;
  const len = Math.hypot(sx, sz);
  if (len < 0.25) return;
  let tx = sx / len, tz = sz / len;
  // Garantizar marco dextrógiro T x Y = +N (si no coincide, invertir extremos)
  if (-tz * nx + tx * nz < 0) {
    x0 = bx; z0 = bz; x1 = ax; z1 = az;
    tx = -tx; tz = -tz;
  }
  const nLen = Math.hypot(nx, nz) || 1;
  const unx = nx / nLen, unz = nz / nLen;
  // Pequeña junta de dilatación de 4 cm en cada extremo para que se distingan los bloques prefabricados
  const gap = Math.min(0.04, len * 0.08);
  const pAx = x0 + tx * gap, pAz = z0 + tz * gap;
  const pBx = x1 - tx * gap, pBz = z1 - tz * gap;

  const ringA = JERSEY_PROF.map(([no, y]) => [pAx + no * unx, y, pAz + no * unz]);
  const ringB = JERSEY_PROF.map(([no, y]) => [pBx + no * unx, y, pBz + no * unz]);

  // 7 caras longitudinales (perfil New Jersey completo)
  for (let k = 0; k < JERSEY_PROF.length - 1; k++) {
    wallJerseyConcrete.addQuad(ringA[k], ringB[k], ringB[k + 1], ringA[k + 1]);
  }
  // Tapas de los dos extremos del bloque (visibles en las juntas entre bloques)
  wallJerseyConcrete.addQuad(ringB[0], ringB[1], ringB[6], ringB[7]);
  wallJerseyConcrete.addQuad(ringB[1], ringB[2], ringB[5], ringB[6]);
  wallJerseyConcrete.addQuad(ringB[2], ringB[3], ringB[4], ringB[5]);
  wallJerseyConcrete.addQuad(ringA[7], ringA[6], ringA[1], ringA[0]);
  wallJerseyConcrete.addQuad(ringA[6], ringA[5], ringA[2], ringA[1]);
  wallJerseyConcrete.addQuad(ringA[5], ringA[4], ringA[3], ringA[2]);

  // Franja de seguridad urbana pintada (roja/blanca alterna) en la parte superior del bloque
  if (accentPrim) {
    const sLoA = [pAx + (-0.184) * unx, 0.84, pAz + (-0.184) * unz];
    const sLoB = [pBx + (-0.184) * unx, 0.84, pBz + (-0.184) * unz];
    const sHiA = [pAx + (-0.197) * unx, 1.03, pAz + (-0.197) * unz];
    const sHiB = [pBx + (-0.197) * unx, 1.03, pBz + (-0.197) * unz];
    accentPrim.addQuad(sLoA, sLoB, sHiB, sHiA);
    if (bothSidesStripe) {
      const iLoA = [pAx + (-0.456) * unx, 0.84, pAz + (-0.456) * unz];
      const iLoB = [pBx + (-0.456) * unx, 0.84, pBz + (-0.456) * unz];
      const iHiA = [pAx + (-0.443) * unx, 1.03, pAz + (-0.443) * unz];
      const iHiB = [pBx + (-0.443) * unx, 1.03, pBz + (-0.443) * unz];
      accentPrim.addQuad(iLoB, iLoA, iHiA, iHiB);
    }
  }
}

/** Coloca una hilera continua de bloques New Jersey de ~4.2 m a lo largo de un segmento recto */
function addJerseyLine(x0, z0, x1, z1, nx, nz, bothSidesStripe = false, startIdx = 0) {
  const totalDist = Math.hypot(x1 - x0, z1 - z0);
  const nBlocks = Math.max(1, Math.round(totalDist / 4.2));
  for (let b = 0; b < nBlocks; b++) {
    const t0 = b / nBlocks;
    const t1 = (b + 1) / nBlocks;
    const accent = (startIdx + b) % 2 === 0 ? wallJerseyRed : wallJerseyWhite;
    addJerseyBlock(
      x0 + (x1 - x0) * t0,
      z0 + (z1 - z0) * t0,
      x0 + (x1 - x0) * t1,
      z0 + (z1 - z0) * t1,
      nx,
      nz,
      accent,
      bothSidesStripe,
    );
  }
}

// Perímetro interior completo del óvalo (d = -HW - APRON_W = -15.5 m) EXCEPTO la boca de boxes (s ∈ [225, 1075])
{
  const PIT_OPEN_S0 = 225.0; // X = -425 en Frontstretch de 1.3 km (entrada a boxes)
  const PIT_OPEN_S1 = 1075.0; // X = +425 en Frontstretch de 1.3 km (salida de boxes)
  const innerSpan = TOTAL_LEN - (PIT_OPEN_S1 - PIT_OPEN_S0);
  const nBlocks = Math.round(innerSpan / 4.25);
  const stepBlock = innerSpan / nBlocks;
  const dWall = -HW - APRON_W;
  for (let b = 0; b < nBlocks; b++) {
    const sa = PIT_OPEN_S1 + b * stepBlock;
    const sb = PIT_OPEN_S1 + (b + 1) * stepBlock;
    const pA = worldPt(sa, dWall, 0, true);
    const pB = worldPt(sb, dWall, 0, true);
    const pm = sampleOval((sa + sb) * 0.5);
    // Normal apuntando hacia la pista (+D = (-tz, +tx))
    const accent = b % 2 === 0 ? wallJerseyRed : wallJerseyWhite;
    addJerseyBlock(pA[0], pA[2], pB[0], pB[2], -pm.tz, pm.tx, accent, false);
  }
}

// ---- 7) Pit Lane completo en el interior de la recta principal de 1.3 km (Frontstretch, Z = +TURN_R) ----
// Entrada desde s=225 (X=-425), calle de boxes de 16 m (d = -15.5 .. -31.5 m), muro divisor Jersey (X=-305..+305), 15 boxes (1 por equipo) y salida en s=1075 (X=+425)
{
  const pitZTrackEdge = TURN_R - HW - APRON_W; // Z = 235 - 15.5 = 219.5
  const pitZInner = pitZTrackEdge - 16.0; // Z = 203.5 (calle de boxes + cajones de 16 m de ancho)

  // Asfalto continuo de la calle de boxes y bocas de entrada/salida (plano a Y = 0.005 m)
  pitAsphalt.addWorldBox(-310, 310, -0.15, 0.005, pitZInner, pitZTrackEdge + 0.5);
  // Rampas diagonales de entrada (izquierda, X = -430..-305) y salida (derecha, X = +305..+430)
  pitAsphalt.addQuad(
    [-430, 0.005, pitZTrackEdge + 0.4],
    [-305, 0.005, pitZTrackEdge + 0.4],
    [-305, 0.005, pitZInner],
    [-430, 0.005, pitZTrackEdge - 0.5],
    [0, 1, 0],
  );
  pitAsphalt.addQuad(
    [305, 0.005, pitZTrackEdge + 0.4],
    [430, 0.005, pitZTrackEdge + 0.4],
    [430, 0.005, pitZTrackEdge - 0.5],
    [305, 0.005, pitZInner],
    [0, 1, 0],
  );

  // Muro separador de boxes (pit wall) construido con bloques 3D New Jersey (X = -305 .. +305)
  addJerseyLine(-305, pitZTrackEdge, 305, pitZTrackEdge, 0, 1, true, 0);

  // Bloques 3D New Jersey cerrando el borde interior diagonal de entrada y salida de boxes (sin huecos hacia el infield)
  {
    const dxIn = -305 - (-425);
    const dzIn = pitZInner - pitZTrackEdge;
    const lenIn = Math.hypot(dxIn, dzIn);
    addJerseyLine(-425, pitZTrackEdge, -305, pitZInner, -dzIn / lenIn, dxIn / lenIn, false, 0);

    const dxOut = 425 - 305;
    const dzOut = pitZTrackEdge - pitZInner;
    const lenOut = Math.hypot(dxOut, dzOut);
    addJerseyLine(305, pitZInner, 425, pitZTrackEdge, -dzOut / lenOut, dxOut / lenOut, false, 1);

    // Bordillo de bloques New Jersey al fondo del pit lane frente a los garajes (Z = pitZInner)
    addJerseyLine(-305, pitZInner, 305, pitZInner, 0, 1, false, 0);
  }

  // Línea amarilla de límite de velocidad de boxes (entrada X = -305, salida X = +305)
  roadMarkYellow.addWorldBox(-307, -304, 0.01, 0.03, pitZInner, pitZTrackEdge);
  roadMarkYellow.addWorldBox(304, 307, 0.01, 0.03, pitZInner, pitZTrackEdge);

  // Línea / Caja naranja de compromiso (Commitment Line + Cono naranja en s = 235 m -> X = -415 m)
  {
    const commitX = -415.0; // s = 235 m en Frontstretch (10 m después de abrirse la boca de boxes)
    const zYellowLine = TURN_R - HW + 0.8; // Z = 224.8 (doble línea amarilla interior)
    roadMarkOrange.addWorldBox(commitX - 3.2, commitX + 3.2, 0.012, 0.038, pitZTrackEdge + 0.2, zYellowLine - 0.1);
    roadMarkWhite.addWorldBox(commitX - 3.6, commitX - 3.2, 0.012, 0.036, pitZTrackEdge + 0.2, zYellowLine - 0.1);
    roadMarkWhite.addWorldBox(commitX + 3.2, commitX + 3.6, 0.012, 0.036, pitZTrackEdge + 0.2, zYellowLine - 0.1);
    roadMarkOrange.addWorldBox(commitX - 0.45, commitX + 0.45, 0.02, 0.22, zYellowLine - 0.45, zYellowLine + 0.45);
    roadMarkOrange.addWorldBox(commitX - 0.28, commitX + 0.28, 0.22, 0.85, zYellowLine - 0.28, zYellowLine + 0.28);
    roadMarkWhite.addWorldBox(commitX - 0.30, commitX + 0.30, 0.48, 0.64, zYellowLine - 0.30, zYellowLine + 0.30);
  }
  // Línea blanca separando carril rápido y carril de parada en boxes
  roadMarkWhite.addWorldBox(-325, 325, 0.01, 0.03, pitZInner + 6.5, pitZInner + 6.9);

  // 15 cajones de boxes (1 por equipo, 30 coches máx.) + edificios de garajes + marquesina continua
  pitboxBuilding.addWorldBox(-306, 306, 0, 5.8, pitZInner - 12.0, pitZInner - 0.8);
  gstandRoof.addWorldBox(-308, 308, 5.5, 6.2, pitZInner - 12.5, pitZInner + 2.6);
  for (let b = 0; b < 15; b++) {
    const bx = -280 + b * 40;
    roadMarkWhite.addWorldBox(bx - 6, bx + 6, 0.01, 0.03, pitZInner + 0.4, pitZInner + 0.7);
    roadMarkWhite.addWorldBox(bx - 6.2, bx - 5.9, 0.01, 0.03, pitZInner + 0.4, pitZInner + 5.8);
    roadMarkWhite.addWorldBox(bx + 5.9, bx + 6.2, 0.01, 0.03, pitZInner + 0.4, pitZInner + 5.8);
    wallPit.addWorldBox(bx - 16, bx - 15.2, 0, 5.6, pitZInner + 0.8, pitZInner + 1.6);
    wallAccentRed.addWorldBox(bx - 10, bx + 10, 4.6, 5.4, pitZInner - 0.9, pitZInner - 0.6);
  }
}

// ---- 8) Línea de meta a cuadros + Puente / Pórtico de salida en la Recta Principal (X = 0, Z = +TURN_R) ----
{
  const startS = STRAIGHT_LEN * 0.5; // X = 0 en la recta principal
  // Damero blanco y negro pintado a lo ancho de los 4 carriles
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 14; c++) {
      if ((r + c) % 2 === 0) {
        const x0 = -1.6 + r * 1.6;
        const z0 = TURN_R - HW + (c / 14) * (2 * HW);
        const z1 = TURN_R - HW + ((c + 1) / 14) * (2 * HW);
        const y0 = (z0 - (TURN_R - HW)) * Math.tan((BANK_STRAIGHT_DEG * Math.PI) / 180) + 0.03;
        const y1 = (z1 - (TURN_R - HW)) * Math.tan((BANK_STRAIGHT_DEG * Math.PI) / 180) + 0.03;
        roadMarkWhite.addQuad(
          [x0, y0, z0],
          [x0, y1, z1],
          [x0 + 1.6, y1, z1],
          [x0 + 1.6, y0, z0],
          [0, 1, 0],
        );
      }
    }
  }
  // Pórtico puente metálico cruzando toda la recta principal sobre la línea de meta
  const zInG = TURN_R - HW - APRON_W - 1.5;
  const zOutG = TURN_R + HW + 2.2;
  gantryStart.addWorldBox(-1.4, 1.4, 0, 10.5, zInG - 1.2, zInG + 0.4);
  gantryStart.addWorldBox(-1.4, 1.4, 0, 10.5, zOutG - 0.4, zOutG + 1.2);
  gantryStart.addWorldBox(-1.6, 1.6, 8.2, 10.8, zInG - 1.2, zOutG + 1.2);
  // Semáforo / banda roja en el pórtico
  wallAccentRed.addWorldBox(-1.75, -1.58, 8.6, 10.2, TURN_R - 8, TURN_R + 8);
  void startS;
}

// ---- 9A) ESTADIO COLISEO 360°: GRADAS COMPLETAS ALREDEDOR DE TODO EL CIRCUITO (RECTAS Y CURVAS) ----
{
  const BOWL_SEGS = 240; // 240 secciones rodeando el 100% del óvalo de 4.08 km
  const BOWL_STEP = TOTAL_LEN / BOWL_SEGS;
  const N_TIERS = 12;
  const TIER_DEPTH = 3.2;
  const TIER_RISE = 1.65;
  const D_BASE = HW + 3.4; // Justo detrás del muro SAFER y la valla de contención
  const seatPalette = [gstandSeatsRed, gstandSeatsWhite, gstandSeatsBlue, gstandSeatsYellow];
  const standCrowdPalette = [
    crowdRed,
    crowdWhite,
    crowdBlue,
    crowdYellow,
    crowdDark,
    crowdOrange,
    crowdGreen,
  ];
  let standSeed = 424242;
  const standRand = () => {
    standSeed = (standSeed * 1664525 + 1013904223) >>> 0;
    return standSeed / 4294967296;
  };

  for (let i = 0; i < BOWL_SEGS; i++) {
    const s0 = i * BOWL_STEP;
    const s1 = (i + 1) * BOWL_STEP;
    const isAisle = i % 16 === 0; // Pasillos de escaleras de hormigón cada 16 secciones

    // Muro frontal de hormigón del anillo inferior (normal -D mirando a la pista)
    const f0b = worldPt(s0, D_BASE, 0.0, false);
    const f1b = worldPt(s1, D_BASE, 0.0, false);
    const f0t = worldPt(s0, D_BASE, 2.2, false);
    const f1t = worldPt(s1, D_BASE, 2.2, false);
    gstandConcrete.addQuad(f0b, f0t, f1t, f1b);

    // 12 gradas escalonadas con público denso 3D rodeando los 360°
    for (let t = 0; t < N_TIERS; t++) {
      const dA = D_BASE + t * TIER_DEPTH;
      const dB = D_BASE + (t + 1) * TIER_DEPTH;
      const yA = 2.2 + t * TIER_RISE;
      const yB = 2.2 + (t + 1) * TIER_RISE;

      const p00 = worldPt(s0, dA, yA, false);
      const p10 = worldPt(s1, dA, yA, false);
      const p01 = worldPt(s0, dB, yA, false);
      const p11 = worldPt(s1, dB, yA, false);
      const r0t = worldPt(s0, dB, yB, false);
      const r1t = worldPt(s1, dB, yB, false);

      // Grada horizontal (+Y) y contrahuella (-D mirando hacia la pista)
      const prim = isAisle
        ? gstandConcrete
        : seatPalette[(t * 3 + Math.floor(i / 4)) % seatPalette.length];
      prim.addQuad(p00, p01, p11, p10);
      gstandConcrete.addQuad(p01, r0t, r1t, p11);

      // Público 3D abarrotando la grada (~17 000 espectadores en 360°, 2 filas por escalón)
      if (!isAisle) {
        for (let row = 0; row < 2; row++) {
          const dRow = dA + 0.65 + row * 1.45;
          const yRow = yA + row * 0.48;
          // ~6 espectadores por tramo de ~17 m y fila (denso, hombro con hombro)
          const nSpec = 6;
          const segSpan = (s1 - s0) / nSpec;
          for (let k = 0; k < nSpec; k++) {
            if (standRand() > 0.86) continue; // 86% de ocupación (estadio lleno con huecos naturales)
            const sMid = s0 + (k + 0.2 + standRand() * 0.6) * segSpan;
            const dSpec = dRow + (standRand() - 0.5) * 0.35;
            const torsoH = 0.62 + standRand() * 0.34;
            const halfW = 0.34 + standRand() * 0.12;
            const headW = 0.18;
            const headH = 0.28;
            const shirtPrim =
              standCrowdPalette[Math.floor(standRand() * standCrowdPalette.length)];

            // Torso mirando hacia la pista (-D) + hombros (+Y)
            const t0 = worldPt(sMid - halfW, dSpec, yRow + 0.15, false);
            const t1 = worldPt(sMid - halfW, dSpec, yRow + 0.15 + torsoH, false);
            const t2 = worldPt(sMid + halfW, dSpec, yRow + 0.15 + torsoH, false);
            const t3 = worldPt(sMid + halfW, dSpec, yRow + 0.15, false);
            shirtPrim.addQuad(t0, t1, t2, t3);

            const sh1 = worldPt(sMid - halfW, dSpec + 0.38, yRow + 0.15 + torsoH, false);
            const sh2 = worldPt(sMid + halfW, dSpec + 0.38, yRow + 0.15 + torsoH, false);
            shirtPrim.addQuad(t1, sh1, sh2, t2);

            // Cabeza mirando hacia la pista (-D)
            const h0 = worldPt(sMid - headW, dSpec + 0.05, yRow + 0.15 + torsoH, false);
            const h1 = worldPt(sMid - headW, dSpec + 0.05, yRow + 0.15 + torsoH + headH, false);
            const h2 = worldPt(sMid + headW, dSpec + 0.05, yRow + 0.15 + torsoH + headH, false);
            const h3 = worldPt(sMid + headW, dSpec + 0.05, yRow + 0.15 + torsoH, false);
            crowdWhite.addQuad(h0, h1, h2, h3);
          }
        }
      }
    }

    // Anillo superior de palcos VIP / prensa con cristales oscuros + cubierta volada 360°
    const dTop = D_BASE + N_TIERS * TIER_DEPTH;
    const yTop = 2.2 + N_TIERS * TIER_RISE;
    const dSkyBack = dTop + 5.0;
    const ySkyTop = yTop + 4.4;
    const dRoofFront = dTop - 8.0;
    const dRoofBack = dSkyBack + 1.5;

    // Fachada acristalada de palcos mirando hacia la pista (-D)
    const g0b = worldPt(s0, dTop, yTop, false);
    const g1b = worldPt(s1, dTop, yTop, false);
    const g0t = worldPt(s0, dTop, ySkyTop, false);
    const g1t = worldPt(s1, dTop, ySkyTop, false);
    gstandGlass.addQuad(g0b, g0t, g1t, g1b);

    // Cubierta / marquesina volada del estadio (parte superior +Y y borde frontal -D)
    const rf0 = worldPt(s0, dRoofFront, ySkyTop, false);
    const rf1 = worldPt(s1, dRoofFront, ySkyTop, false);
    const rb0 = worldPt(s0, dRoofBack, ySkyTop + 0.8, false);
    const rb1 = worldPt(s1, dRoofBack, ySkyTop + 0.8, false);
    const rf0t = worldPt(s0, dRoofFront, ySkyTop + 1.1, false);
    const rf1t = worldPt(s1, dRoofFront, ySkyTop + 1.1, false);
    gstandRoof.addQuad(rf0t, rb0, rb1, rf1t);
    gstandRoof.addQuad(rf0, rf0t, rf1t, rf1);
    // Cara inferior de la visera mirando hacia las gradas (-Y)
    gstandConcrete.addQuad(rf0, rf1, rb1, rb0);

    // Muro trasero exterior del estadio cerrando el coliseo hasta el suelo (Y = -0.5)
    const bk0t = worldPt(s0, dSkyBack, ySkyTop, false);
    const bk1t = worldPt(s1, dSkyBack, ySkyTop, false);
    const bk0g = [bk0t[0], -0.5, bk0t[2]];
    const bk1g = [bk1t[0], -0.5, bk1t[2]];
    gstandConcrete.addQuad(bk0t, bk0g, bk1g, bk1t);

    // Torres de iluminación de estadio repartidas por los 360° (cada 10 secciones -> 24 torres)
    if (i % 10 === 0) {
      const pt = worldPt(s0, dSkyBack - 1.5, ySkyTop, false);
      lightPole.addWorldBox(pt[0] - 0.65, pt[0] + 0.65, pt[1], pt[1] + 15.0, pt[2] - 0.65, pt[2] + 0.65);
      lightGlow.addWorldBox(pt[0] - 4.0, pt[0] + 4.0, pt[1] + 11.5, pt[1] + 15.2, pt[2] - 4.0, pt[2] + 4.0);
    }
  }
}

// ---- 9B) INFIELD DE CARRERA: PADDOCK, CAMIONES DE EQUIPOS, TORRE CENTRAL, CARPAS Y GENTE EN LA BARRERA ----
{
  // Explanada asfaltada del paddock interior (Y = -0.02 m, debajo del pit lane y encima del césped)
  pitAsphalt.addWorldBox(-540, 540, -0.15, -0.02, -162, 174);
  // Líneas perimetrales blancas de la zona de camiones y viales del paddock
  roadMarkWhite.addWorldBox(-520, 520, -0.015, 0.005, -152, -151.4);
  roadMarkWhite.addWorldBox(-520, 520, -0.015, 0.005, 162, 162.6);
  roadMarkWhite.addWorldBox(-520, 520, -0.015, 0.005, 6, 6.6);

  // 1) Torre central de clasificación y pantallas gigantes (estilo coliseo oval, en X = 0, Z = 0)
  {
    const tx = 0, tz = 0;
    // Pedestal y mástil central metálico (Y = 0 .. 44 m)
    gstandConcrete.addWorldBox(tx - 4.5, tx + 4.5, 0, 3.2, tz - 4.5, tz + 4.5);
    gantryStart.addWorldBox(tx - 2.2, tx + 2.2, 3.2, 44.0, tz - 2.2, tz + 2.2);
    // Anillo estructural de pantallas gigantes 4 caras (Y = 30 .. 41 m)
    gantryStart.addWorldBox(tx - 9.5, tx + 9.5, 29.5, 41.5, tz - 9.5, tz + 9.5);
    // 4 pantallas luminosas (visibles desde las 2 rectas y las 2 curvas)
    lightGlow.addWorldBox(tx - 8.4, tx + 8.4, 30.8, 39.8, tz + 9.52, tz + 9.75);
    lightGlow.addWorldBox(tx - 8.4, tx + 8.4, 30.8, 39.8, tz - 9.75, tz - 9.52);
    lightGlow.addWorldBox(tx + 9.52, tx + 9.75, 30.8, 39.8, tz - 8.4, tz + 8.4);
    lightGlow.addWorldBox(tx - 9.75, tx - 9.52, 30.8, 39.8, tz - 8.4, tz + 8.4);
    // Franja roja superior de coronación + columna de posiciones luminosa
    wallAccentRed.addWorldBox(tx - 9.8, tx + 9.8, 40.2, 41.8, tz - 9.8, tz + 9.8);
    wallAccentRed.addWorldBox(tx - 2.5, tx + 2.5, 10.0, 28.0, tz - 2.5, tz + 2.5);
  }

  // Helper: camión tráiler 3D de equipo de carreras (cabeza tractora + remolque de 14.5 m + ruedas + toldo)
  const trailerPalette = [truckTrailerWhite, truckTrailerRed, truckTrailerBlue, truckTrailerYellow];
  const addRaceHauler = (cx, cz, dirZ, colorIdx) => {
    // dirZ = +1 -> cabina mirando a +Z; dirZ = -1 -> cabina mirando a -Z
    const trPrim = trailerPalette[colorIdx % trailerPalette.length];
    const halfW = 1.35;
    const trLen = 14.5;
    const cabLen = 3.8;
    const zTr0 = dirZ > 0 ? cz - trLen * 0.5 : cz - trLen * 0.5;
    const zTr1 = zTr0 + trLen;
    // Remolque principal (Y = 0.9 .. 4.15 m)
    trPrim.addWorldBox(cx - halfW, cx + halfW, 0.9, 4.15, zTr0, zTr1);
    // Franja superior contrastada en el remolque
    const stripePrim = colorIdx % 2 === 0 ? wallAccentRed : gstandRoof;
    stripePrim.addWorldBox(cx - halfW - 0.04, cx + halfW + 0.04, 3.35, 3.85, zTr0 + 0.4, zTr1 - 0.4);
    // Ruedas / bajos oscuros del remolque
    truckCabDark.addWorldBox(cx - halfW + 0.1, cx + halfW - 0.1, 0.0, 0.92, zTr0 + 1.0, zTr0 + 4.4);
    truckCabDark.addWorldBox(cx - halfW + 0.1, cx + halfW - 0.1, 0.0, 0.92, zTr1 - 3.6, zTr1 - 1.2);
    // Cabeza tractora delante del remolque
    const zCab0 = dirZ > 0 ? zTr1 + 0.35 : zTr0 - 0.35 - cabLen;
    const zCab1 = zCab0 + cabLen;
    const cabColor = colorIdx % 3 === 0 ? trPrim : truckCabDark;
    cabColor.addWorldBox(cx - 1.25, cx + 1.25, 0.7, 3.35, zCab0, zCab1);
    // Parabrisas oscuro + ruedas tractoras
    gstandGlass.addWorldBox(cx - 1.28, cx + 1.28, 2.0, 3.05, zCab0 + 0.25, zCab1 - 0.25);
    truckCabDark.addWorldBox(cx - 1.3, cx + 1.3, 0.0, 0.85, zCab0 + 0.3, zCab1 - 0.3);
    // Toldo / carpa lateral de trabajo junto a algunos camiones
    if (colorIdx % 2 === 0) {
      tentWhite.addWorldBox(cx + halfW, cx + halfW + 4.0, 3.4, 3.65, zTr0 + 1.5, zTr1 - 1.5);
      lightPole.addWorldBox(cx + halfW + 3.8, cx + halfW + 4.0, 0.0, 3.4, zTr0 + 1.7, zTr0 + 1.9);
      lightPole.addWorldBox(cx + halfW + 3.8, cx + halfW + 4.0, 0.0, 3.4, zTr1 - 1.9, zTr1 - 1.7);
    }
  };

  // 2) 3 filas paralelas de camiones tráiler de equipos en el paddock (38 camiones en total)
  let truckIdx = 0;
  // Fila Norte (detrás de los garajes de boxes, Z = +122)
  for (let tx = -420; tx <= 420; tx += 36) {
    if (Math.abs(tx) < 35) continue; // Dejar pasillo hacia la torre central
    addRaceHauler(tx, 122, -1, truckIdx++);
  }
  // Fila Central Oeste y Este (Z = +48 y Z = -48)
  for (let tx = -440; tx <= -55; tx += 38) {
    addRaceHauler(tx, 48, 1, truckIdx++);
    addRaceHauler(tx, -48, -1, truckIdx++);
  }
  for (let tx = 55; tx <= 440; tx += 38) {
    addRaceHauler(tx, 48, 1, truckIdx++);
    addRaceHauler(tx, -48, -1, truckIdx++);
  }
  // Fila Sur (zona de TV / hospitalidad / logística, Z = -120)
  for (let tx = -380; tx <= 380; tx += 48) {
    if (Math.abs(tx) < 40) continue;
    addRaceHauler(tx, -120, 1, truckIdx++);
  }

  // 3) Carpas de hospitalidad, centro médico, compuesto de TV y garajes técnicos en el infield
  const tentLocations = [
    [-490, 95, 22, 12], [-490, 45, 22, 12], [-490, -15, 22, 12], [-490, -85, 22, 12],
    [490, 95, 22, 12], [490, 45, 22, 12], [490, -15, 22, 12], [490, -85, 22, 12],
    [-220, 152, 26, 10], [-140, 152, 26, 10], [140, 152, 26, 10], [220, 152, 26, 10],
    [-180, -148, 28, 11], [0, -148, 34, 12], [180, -148, 28, 11],
  ];
  for (let k = 0; k < tentLocations.length; k++) {
    const [cx, cz, w, d] = tentLocations[k];
    // Techo blanco de carpa + faldón rojo/azul + pilares metálicos
    tentWhite.addWorldBox(cx - w * 0.5, cx + w * 0.5, 3.4, 4.4, cz - d * 0.5, cz + d * 0.5);
    const trim = k % 2 === 0 ? wallAccentRed : gstandSeatsBlue;
    trim.addWorldBox(cx - w * 0.5 - 0.1, cx + w * 0.5 + 0.1, 3.1, 3.55, cz - d * 0.5 - 0.1, cz + d * 0.5 + 0.1);
    pitboxBuilding.addWorldBox(cx - w * 0.44, cx + w * 0.44, 0, 3.2, cz - d * 0.42, cz + d * 0.42);
  }

  // 4) Vehículos de seguridad / ambulancias / grúas apostados junto a las curvas 1-2 y 3-4
  for (const [sx, sz] of [
    [600, 110], [600, -110], [650, 0],
    [-600, 110], [-600, -110], [-650, 0],
  ]) {
    truckTrailerWhite.addWorldBox(sx - 4.2, sx + 4.2, 0.55, 2.7, sz - 1.25, sz + 1.25);
    wallAccentRed.addWorldBox(sx - 4.25, sx + 4.25, 1.45, 1.85, sz - 1.28, sz + 1.28);
    truckCabDark.addWorldBox(sx - 3.9, sx + 3.9, 0.0, 0.65, sz - 1.2, sz + 1.2);
    lightGlow.addWorldBox(sx - 0.5, sx + 0.5, 2.7, 2.95, sz - 0.7, sz + 0.7);
  }

  // 5) Gente en la barrera (espectadores, fotógrafos, comisarios y mecánicos) + público en el paddock
  const crowdPalette = [crowdRed, crowdBlue, crowdWhite, crowdYellow, crowdDark];
  let seed = 1337;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const addPerson = (px, pz, paletteIdx) => {
    const prim = crowdPalette[paletteIdx % crowdPalette.length];
    const h = 1.62 + (paletteIdx % 4) * 0.07;
    // Piernas oscuras + torso de color + cabeza
    crowdDark.addWorldBox(px - 0.18, px + 0.18, 0.0, 0.82, pz - 0.14, pz + 0.14);
    prim.addWorldBox(px - 0.24, px + 0.24, 0.82, h - 0.26, pz - 0.17, pz + 0.17);
    crowdWhite.addWorldBox(px - 0.13, px + 0.13, h - 0.25, h, pz - 0.13, pz + 0.13);
  };

  // Gente apoyada a lo largo de TODA la barrera interior de bloques New Jersey (recta trasera y curvas)
  for (let s = 0; s < TOTAL_LEN; s += 7.5) {
    // Saltar la boca abierta de boxes (en boxes la gente está detrás del muro separador y en garajes)
    if (s > 220 && s < 1080) continue;
    const cluster = rand() < 0.72 ? (rand() < 0.45 ? 2 : 1) : 0;
    for (let c = 0; c < cluster; c++) {
      const sOff = s + (rand() - 0.5) * 4.0;
      const dOff = -HW - APRON_W - 1.15 - rand() * 2.2;
      const pt = worldPt(sOff, dOff, 0, true);
      addPerson(pt[0], pt[2], Math.floor(rand() * 100));
    }
  }
  // Mecánicos e ingenieros junto al muro de boxes y frente a los 14 garajes
  const pitZTrackEdge = TURN_R - HW - APRON_W;
  const pitZInner = pitZTrackEdge - 16.0;
  for (let x = -280; x <= 280; x += 9.5) {
    if (rand() < 0.75) {
      // Detrás del muro divisor de boxes (lado pit lane)
      addPerson(x + (rand() - 0.5) * 3.0, pitZTrackEdge - 1.2 - rand() * 0.6, Math.floor(rand() * 100));
    }
    if (rand() < 0.8) {
      // Frente a los garajes
      addPerson(x + (rand() - 0.5) * 3.5, pitZInner + 0.6 + rand() * 1.4, Math.floor(rand() * 100));
    }
  }
  // Grupos de personal y público paseando por el paddock entre los camiones y carpas
  for (let p = 0; p < 220; p++) {
    const px = -510 + rand() * 1020;
    const pz = -148 + rand() * 296;
    if (Math.abs(px) < 12 && Math.abs(pz) < 12) continue;
    addPerson(px, pz, p);
  }
}

// ---- 10) Empaquetado GLB 2.0 ----
// Nota: los nombres de material siguen _GROUND_INC / _GROUND_EXC de engine/ac-track-runtime.js!
const parts = [
  { name: "road_asphalt", prim: roadAsphalt, matIdx: 0 },
  { name: "road_apron", prim: roadApron, matIdx: 1 },
  { name: "pit_asphalt", prim: pitAsphalt, matIdx: 2 },
  { name: "road_mark_white", prim: roadMarkWhite, matIdx: 3 },
  { name: "road_mark_yellow", prim: roadMarkYellow, matIdx: 4 },
  { name: "grass_infield", prim: grassInfield, matIdx: 5 },
  { name: "wall_safer", prim: wallSafer, matIdx: 6 },
  { name: "wall_accent_red", prim: wallAccentRed, matIdx: 7 },
  { name: "wall_pit", prim: wallPit, matIdx: 8 },
  { name: "wall_jersey_concrete", prim: wallJerseyConcrete, matIdx: 9 },
  { name: "wall_jersey_red", prim: wallJerseyRed, matIdx: 10 },
  { name: "wall_jersey_white", prim: wallJerseyWhite, matIdx: 11 },
  { name: "fence_catch", prim: fenceCatch, matIdx: 12 },
  { name: "gstand_concrete", prim: gstandConcrete, matIdx: 13 },
  { name: "gstand_seats_red", prim: gstandSeatsRed, matIdx: 14 },
  { name: "gstand_seats_blue", prim: gstandSeatsBlue, matIdx: 15 },
  { name: "gstand_seats_white", prim: gstandSeatsWhite, matIdx: 16 },
  { name: "gstand_seats_yellow", prim: gstandSeatsYellow, matIdx: 17 },
  { name: "gstand_glass", prim: gstandGlass, matIdx: 18 },
  { name: "gstand_roof", prim: gstandRoof, matIdx: 19 },
  { name: "pitbox_building", prim: pitboxBuilding, matIdx: 20 },
  { name: "gantry_start", prim: gantryStart, matIdx: 21 },
  { name: "light_tower_pole", prim: lightPole, matIdx: 22 },
  { name: "light_lamp_glow", prim: lightGlow, matIdx: 23 },
  { name: "truck_trailer_white", prim: truckTrailerWhite, matIdx: 24 },
  { name: "truck_trailer_red", prim: truckTrailerRed, matIdx: 25 },
  { name: "truck_trailer_blue", prim: truckTrailerBlue, matIdx: 26 },
  { name: "truck_trailer_yellow", prim: truckTrailerYellow, matIdx: 27 },
  { name: "truck_cab_dark", prim: truckCabDark, matIdx: 28 },
  { name: "tent_white", prim: tentWhite, matIdx: 29 },
  { name: "crowd_red", prim: crowdRed, matIdx: 30 },
  { name: "crowd_blue", prim: crowdBlue, matIdx: 31 },
  { name: "crowd_white", prim: crowdWhite, matIdx: 32 },
  { name: "crowd_yellow", prim: crowdYellow, matIdx: 33 },
  { name: "crowd_dark", prim: crowdDark, matIdx: 34 },
  { name: "crowd_orange", prim: crowdOrange, matIdx: 35 },
  { name: "crowd_green", prim: crowdGreen, matIdx: 36 },
  { name: "road_mark_orange", prim: roadMarkOrange, matIdx: 37 },
];

const materials = [
  { name: "road_asphalt", pbrMetallicRoughness: { baseColorFactor: [0.16, 0.165, 0.175, 1], metallicFactor: 0.02, roughnessFactor: 0.86 } },
  { name: "road_apron", pbrMetallicRoughness: { baseColorFactor: [0.22, 0.225, 0.235, 1], metallicFactor: 0.02, roughnessFactor: 0.88 } },
  { name: "pit_asphalt", pbrMetallicRoughness: { baseColorFactor: [0.28, 0.285, 0.295, 1], metallicFactor: 0.02, roughnessFactor: 0.84 } },
  { name: "road_mark_white", pbrMetallicRoughness: { baseColorFactor: [0.92, 0.92, 0.9, 1], metallicFactor: 0.0, roughnessFactor: 0.72 } },
  { name: "road_mark_yellow", pbrMetallicRoughness: { baseColorFactor: [0.95, 0.76, 0.1, 1], metallicFactor: 0.0, roughnessFactor: 0.72 } },
  { name: "grass_infield", pbrMetallicRoughness: { baseColorFactor: [0.18, 0.36, 0.14, 1], metallicFactor: 0.0, roughnessFactor: 0.96 } },
  { name: "wall_safer", pbrMetallicRoughness: { baseColorFactor: [0.82, 0.83, 0.85, 1], metallicFactor: 0.04, roughnessFactor: 0.75 } },
  { name: "wall_accent_red", pbrMetallicRoughness: { baseColorFactor: [0.85, 0.12, 0.1, 1], metallicFactor: 0.05, roughnessFactor: 0.55 } },
  { name: "wall_pit", pbrMetallicRoughness: { baseColorFactor: [0.76, 0.77, 0.79, 1], metallicFactor: 0.04, roughnessFactor: 0.78 } },
  { name: "wall_jersey_concrete", pbrMetallicRoughness: { baseColorFactor: [0.64, 0.635, 0.615, 1], metallicFactor: 0.02, roughnessFactor: 0.91 } },
  { name: "wall_jersey_red", pbrMetallicRoughness: { baseColorFactor: [0.84, 0.11, 0.09, 1], metallicFactor: 0.03, roughnessFactor: 0.58 } },
  { name: "wall_jersey_white", pbrMetallicRoughness: { baseColorFactor: [0.92, 0.92, 0.9, 1], metallicFactor: 0.02, roughnessFactor: 0.62 } },
  { name: "fence_catch", pbrMetallicRoughness: { baseColorFactor: [0.32, 0.34, 0.38, 1], metallicFactor: 0.7, roughnessFactor: 0.45 } },
  { name: "gstand_concrete", pbrMetallicRoughness: { baseColorFactor: [0.58, 0.59, 0.61, 1], metallicFactor: 0.02, roughnessFactor: 0.86 } },
  { name: "gstand_seats_red", pbrMetallicRoughness: { baseColorFactor: [0.78, 0.14, 0.12, 1], metallicFactor: 0.05, roughnessFactor: 0.62 } },
  { name: "gstand_seats_blue", pbrMetallicRoughness: { baseColorFactor: [0.12, 0.28, 0.68, 1], metallicFactor: 0.05, roughnessFactor: 0.62 } },
  { name: "gstand_seats_white", pbrMetallicRoughness: { baseColorFactor: [0.88, 0.89, 0.91, 1], metallicFactor: 0.05, roughnessFactor: 0.65 } },
  { name: "gstand_seats_yellow", pbrMetallicRoughness: { baseColorFactor: [0.92, 0.74, 0.14, 1], metallicFactor: 0.04, roughnessFactor: 0.62 } },
  { name: "gstand_glass", pbrMetallicRoughness: { baseColorFactor: [0.1, 0.14, 0.2, 1], metallicFactor: 0.35, roughnessFactor: 0.18 } },
  { name: "gstand_roof", pbrMetallicRoughness: { baseColorFactor: [0.9, 0.91, 0.93, 1], metallicFactor: 0.15, roughnessFactor: 0.42 } },
  { name: "pitbox_building", pbrMetallicRoughness: { baseColorFactor: [0.24, 0.26, 0.3, 1], metallicFactor: 0.12, roughnessFactor: 0.68 } },
  { name: "gantry_start", pbrMetallicRoughness: { baseColorFactor: [0.16, 0.18, 0.22, 1], metallicFactor: 0.6, roughnessFactor: 0.42 } },
  { name: "light_tower_pole", pbrMetallicRoughness: { baseColorFactor: [0.46, 0.48, 0.52, 1], metallicFactor: 0.75, roughnessFactor: 0.38 } },
  { name: "light_lamp_glow", pbrMetallicRoughness: { baseColorFactor: [1.0, 0.98, 0.9, 1], metallicFactor: 0.0, roughnessFactor: 0.1 }, emissiveFactor: [1.0, 0.96, 0.84] },
  { name: "truck_trailer_white", pbrMetallicRoughness: { baseColorFactor: [0.91, 0.92, 0.93, 1], metallicFactor: 0.15, roughnessFactor: 0.45 } },
  { name: "truck_trailer_red", pbrMetallicRoughness: { baseColorFactor: [0.82, 0.14, 0.11, 1], metallicFactor: 0.15, roughnessFactor: 0.45 } },
  { name: "truck_trailer_blue", pbrMetallicRoughness: { baseColorFactor: [0.12, 0.3, 0.72, 1], metallicFactor: 0.15, roughnessFactor: 0.45 } },
  { name: "truck_trailer_yellow", pbrMetallicRoughness: { baseColorFactor: [0.94, 0.72, 0.1, 1], metallicFactor: 0.12, roughnessFactor: 0.48 } },
  { name: "truck_cab_dark", pbrMetallicRoughness: { baseColorFactor: [0.14, 0.15, 0.17, 1], metallicFactor: 0.2, roughnessFactor: 0.65 } },
  { name: "tent_white", pbrMetallicRoughness: { baseColorFactor: [0.94, 0.94, 0.92, 1], metallicFactor: 0.0, roughnessFactor: 0.82 } },
  { name: "crowd_red", pbrMetallicRoughness: { baseColorFactor: [0.82, 0.16, 0.14, 1], metallicFactor: 0.0, roughnessFactor: 0.85 } },
  { name: "crowd_blue", pbrMetallicRoughness: { baseColorFactor: [0.16, 0.34, 0.74, 1], metallicFactor: 0.0, roughnessFactor: 0.85 } },
  { name: "crowd_white", pbrMetallicRoughness: { baseColorFactor: [0.9, 0.88, 0.84, 1], metallicFactor: 0.0, roughnessFactor: 0.85 } },
  { name: "crowd_yellow", pbrMetallicRoughness: { baseColorFactor: [0.94, 0.78, 0.16, 1], metallicFactor: 0.0, roughnessFactor: 0.85 } },
  { name: "crowd_dark", pbrMetallicRoughness: { baseColorFactor: [0.16, 0.17, 0.2, 1], metallicFactor: 0.0, roughnessFactor: 0.88 } },
  { name: "crowd_orange", pbrMetallicRoughness: { baseColorFactor: [0.94, 0.42, 0.1, 1], metallicFactor: 0.0, roughnessFactor: 0.85 } },
  { name: "crowd_green", pbrMetallicRoughness: { baseColorFactor: [0.16, 0.62, 0.26, 1], metallicFactor: 0.0, roughnessFactor: 0.85 } },
  { name: "road_mark_orange", pbrMetallicRoughness: { baseColorFactor: [0.99, 0.36, 0.04, 1], metallicFactor: 0.0, roughnessFactor: 0.58 }, emissiveFactor: [0.18, 0.05, 0.0] },
];

const chunks = [];
let byteOffset = 0;
const bufferViews = [];
const accessors = [];
const meshes = [];
const nodes = [];

function pushBuf(typedArray, target) {
  const raw = Buffer.from(
    typedArray.buffer,
    typedArray.byteOffset,
    typedArray.byteLength,
  );
  const pad = (4 - (raw.length % 4)) % 4;
  const padded = pad ? Buffer.concat([raw, Buffer.alloc(pad)]) : raw;
  const bvIdx = bufferViews.length;
  bufferViews.push({
    buffer: 0,
    byteOffset,
    byteLength: raw.length,
    target,
  });
  chunks.push(padded);
  byteOffset += padded.length;
  return bvIdx;
}

for (const part of parts) {
  if (!part.prim.idx.length) continue;
  const posArr = new Float32Array(part.prim.pos);
  const nrmArr = new Float32Array(part.prim.nrm);
  const uvArr = new Float32Array(part.prim.uv);
  const useU32 = posArr.length / 3 > 65535;
  const idxArr = useU32
    ? new Uint32Array(part.prim.idx)
    : new Uint16Array(part.prim.idx);

  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < posArr.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      if (posArr[i + k] < min[k]) min[k] = posArr[i + k];
      if (posArr[i + k] > max[k]) max[k] = posArr[i + k];
    }
  }

  const posBv = pushBuf(posArr, 34962);
  const nrmBv = pushBuf(nrmArr, 34962);
  const uvBv = pushBuf(uvArr, 34962);
  const idxBv = pushBuf(idxArr, 34963);

  const posAcc = accessors.length;
  accessors.push({
    bufferView: posBv,
    componentType: 5126,
    count: posArr.length / 3,
    type: "VEC3",
    min,
    max,
  });
  const nrmAcc = accessors.length;
  accessors.push({
    bufferView: nrmBv,
    componentType: 5126,
    count: nrmArr.length / 3,
    type: "VEC3",
  });
  const uvAcc = accessors.length;
  accessors.push({
    bufferView: uvBv,
    componentType: 5126,
    count: uvArr.length / 2,
    type: "VEC2",
  });
  const idxAcc = accessors.length;
  accessors.push({
    bufferView: idxBv,
    componentType: useU32 ? 5125 : 5123,
    count: idxArr.length,
    type: "SCALAR",
  });

  const meshIdx = meshes.length;
  meshes.push({
    name: part.name,
    primitives: [
      {
        attributes: { POSITION: posAcc, NORMAL: nrmAcc, TEXCOORD_0: uvAcc },
        indices: idxAcc,
        material: part.matIdx,
      },
    ],
  });
  nodes.push({ name: part.name, mesh: meshIdx });
}

const binBuf = Buffer.concat(chunks);
const gltf = {
  asset: { version: "2.0", generator: "Carreras Atlantic Superspeedway Builder" },
  scene: 0,
  scenes: [{ nodes: nodes.map((_, i) => i) }],
  nodes,
  meshes,
  materials,
  buffers: [{ byteLength: binBuf.length }],
  bufferViews,
  accessors,
};

let jsonBuf = Buffer.from(JSON.stringify(gltf), "utf8");
const jPad = (4 - (jsonBuf.length % 4)) % 4;
if (jPad) jsonBuf = Buffer.concat([jsonBuf, Buffer.from(" ".repeat(jPad))]);

const totalBytes = 12 + 8 + jsonBuf.length + 8 + binBuf.length;
const header = Buffer.alloc(12);
header.write("glTF", 0, 4, "ascii");
header.writeUInt32LE(2, 4);
header.writeUInt32LE(totalBytes, 8);

const jChunk = Buffer.alloc(8);
jChunk.writeUInt32LE(jsonBuf.length, 0);
jChunk.write("JSON", 4, 4, "ascii");

const bChunk = Buffer.alloc(8);
bChunk.writeUInt32LE(binBuf.length, 0);
bChunk.write("BIN\0", 4, 4, "ascii");

fs.mkdirSync(path.dirname(OUT_GLB), { recursive: true });
fs.writeFileSync(OUT_GLB, Buffer.concat([header, jChunk, jsonBuf, bChunk, binBuf]));

// ---- 11) Generar models/tracks/atlantic_superspeedway.json ----
const points = [];
const bank = [];
const barL = [];
const barR = [];
const roadL = [];
const roadR = [];
const offL = [];
const offR = [];
const gravL = [];
const gravR = [];
const aiLine = [];

const round3 = (v) => Math.round(v * 1000) / 1000;

for (let i = 0; i < N_SAMPLES; i++) {
  const s = i * DS;
  const p = sampleOval(s);
  points.push([round3(p.x), round3(p.y), round3(p.z)]);
  bank.push(round3(p.bank));
  // Exterior (d > 0 = barR): límite estricto pegado al muro SAFER (imposible salir por fuera)
  roadR.push(HW);
  barR.push(round3(HW - 0.05));
  offR.push(0.1);
  gravR.push(0);
  // Interior (d < 0):
  // - roadL = 10.2 m (justo en la doble línea amarilla interior: PROHIBIDO bajar al arcén para ganar tiempo!)
  // - barL = 15.35 m (muro físico de bloques 3D New Jersey; el arcén queda solo para boxes/emergencias)
  roadL.push(round3(HW - 0.8));
  barL.push(round3(HW + APRON_W - 0.15));
  offL.push(0.5);
  gravL.push(0);
  // Línea óptima IA: siempre POR ENCIMA de la doble línea amarilla (-6.2 m en rectas -> -8.6 m en ápices)
  const apex1 = STRAIGHT_LEN + TURN_LEN * 0.5;
  const apex2 = 2 * STRAIGHT_LEN + TURN_LEN * 1.5;
  const dApex = Math.min(
    Math.min(Math.abs(s - apex1), TOTAL_LEN - Math.abs(s - apex1)),
    Math.min(Math.abs(s - apex2), TOTAL_LEN - Math.abs(s - apex2)),
  );
  const apexW = 0.5 * (1 + Math.cos(Math.PI * Math.min(1, dApex / (TOTAL_LEN * 0.25))));
  aiLine.push(round3(-6.2 - 2.4 * apexW));
}

const trackJson = {
  id: "atlantic_superspeedway",
  name: "Atlantic Superspeedway",
  subtitle: "High-Banked 4-Lane Oval · 28° Banking",
  specs: `${(TOTAL_LEN / 1000).toFixed(3)} km · 2 curvas peraltadas (28°) · 4 carriles (22m) · Boxes`,
  country: "USA",
  city: "Daytona Beach",
  length: `${Math.round(TOTAL_LEN)}m`,
  width: "22m (4 carriles)",
  ds: round3(DS),
  hw: HW,
  startS: round3(STRAIGHT_LEN * 0.5),
  startD: 0.0,
  points,
  barL,
  barR,
  bank,
  aiLine,
  corners: [
    { name: "Turns 1 & 2 (28° Banking)", s0: round3(STRAIGHT_LEN - 40), s1: round3(STRAIGHT_LEN + TURN_LEN + 40) },
    { name: "Turns 3 & 4 (28° Banking)", s0: round3(2 * STRAIGHT_LEN + TURN_LEN - 40), s1: round3(TOTAL_LEN - 10) },
  ],
  tvCams: [
    { name: "start_finish", s: round3(STRAIGHT_LEN * 0.5), x: 0, y: 14, z: TURN_R + 26 },
    { name: "turn1_entry", s: round3(STRAIGHT_LEN), x: STRAIGHT_LEN * 0.5 + 30, y: 18, z: TURN_R + 28 },
    { name: "turn1_apex", s: round3(STRAIGHT_LEN + TURN_LEN * 0.5), x: STRAIGHT_LEN * 0.5 + TURN_R + 30, y: 24, z: 0 },
    { name: "backstretch", s: round3(1.5 * STRAIGHT_LEN + TURN_LEN), x: 0, y: 16, z: -(TURN_R + 28) },
    { name: "turn3_apex", s: round3(2 * STRAIGHT_LEN + TURN_LEN * 1.5), x: -(STRAIGHT_LEN * 0.5 + TURN_R + 30), y: 24, z: 0 },
    { name: "pit_lane", s: round3(STRAIGHT_LEN * 0.5), x: -20, y: 8, z: TURN_R - 24 },
  ],
  sun: { elDeg: 42, azDeg: 138, colorElDeg: 38 },
  poses: [
    {
      nome: "Recta Principal / Gradas",
      tipo: "coche",
      s: round3(STRAIGHT_LEN * 0.5),
      d: 0,
      yaw: 0,
      ojo: [4.2, 1.5, -3.2],
      blanco: [0, 0.7, 0],
      fov: 46,
    },
    {
      nome: "Peralte 28° Curvas 1-2",
      tipo: "coche",
      s: round3(STRAIGHT_LEN + TURN_LEN * 0.5),
      d: 2.0,
      yaw: 0,
      ojo: [-4.5, 2.2, 3.8],
      blanco: [0, 0.7, 0],
      fov: 48,
    },
    {
      nome: "Recta Trasera 4 Carriles",
      tipo: "coche",
      s: round3(1.5 * STRAIGHT_LEN + TURN_LEN),
      d: -2.0,
      yaw: 0,
      ojo: [4.6, 1.8, -3.5],
      blanco: [0, 0.7, 0],
      fov: 46,
    },
    {
      nome: "Calle de Boxes / Pit Lane",
      tipo: "coche",
      s: round3(STRAIGHT_LEN * 0.5),
      d: -22.0,
      yaw: 0,
      ojo: [3.8, 1.6, 3.2],
      blanco: [0, 0.7, 0],
      fov: 48,
    },
  ],
  pit: {
    side: -1,
    entryS: 225,
    commitS: 235,
    commitD: round3(HW - 0.8),
    laneS0: 345,
    laneS1: 955,
    exitS: 1075,
    wallD: round3(HW + APRON_W),
    outerD: 30.8,
    boxS: 370,
    boxD: 28.0,
    boxCount: 15,
    boxStartS: 370,
    boxSpacing: 40,
    speedLimitKmh: 80,
  },
  yellowLineRule: true,
  stand: { s0: 0, s1: round3(TOTAL_LEN), d0: 15, d1: 56 },
  terrain: { type: "flat" },
  models: ["models/tracks/models/atlantic_superspeedway_part01.glb"],
  textureDir: "",
  textureCount: 0,
  meshCount: meshes.length,
  rawMeshCount: meshes.length,
  ambient: { foliage: 0.15, cicadas: 0.1, birds: 0.25, crowd: 1.0 },
  roadL,
  roadR,
  offL,
  offR,
  gravL,
  gravR,
};

fs.writeFileSync(OUT_JSON, JSON.stringify(trackJson));

console.log(
  `Circuito generado:\n  GLB : ${OUT_GLB} (${(totalBytes / 1024).toFixed(1)} KB, ${meshes.length} mallas)\n  JSON: ${OUT_JSON} (${N_SAMPLES} puntos, ${(TOTAL_LEN / 1000).toFixed(3)} km, peralte ${BANK_TURN_DEG}°, ancho ${HW * 2}m)`,
);
