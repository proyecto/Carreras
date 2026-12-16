#!/usr/bin/env node
/**
 * Generador procedural del circuito "Autodromo di Brianza" (inspirado en Monza).
 * Reutiliza PrimBuilder, packGlb, jersey-barriers y texturas PBR existentes.
 */
import fs from "node:fs";
import path from "node:path";
import { packGlb } from "./lib/glb/glb-writer.mjs";
import { PrimBuilder } from "./lib/glb/prim-builder.mjs";
import { addJerseyLine } from "./lib/tracks/jersey-barriers.mjs";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const CFG = JSON.parse(
  fs.readFileSync(path.join(ROOT, "scripts/lib/tracks/autodromo-di-brianza/config.json"), "utf8"),
);
const OUT_GLB = path.join(ROOT, "models/tracks/models/autodromo_di_brianza_part01.glb");
const OUT_JSON = path.join(ROOT, "models/tracks/autodromo_di_brianza.json");

// 1) Cargar la forma exacta de Monza (fn_monza.json), alinear la recta principal con +X en (0,0) y remuestrear a 960 puntos planos
const MONZA_REF = JSON.parse(
  fs.readFileSync(path.join(ROOT, "models/tracks/fn_monza.json"), "utf8"),
);
const rawPts = MONZA_REF.points;
const refStartIdx = Math.round((MONZA_REF.startS || 302.54) / (MONZA_REF.ds || 3.0)) % rawPts.length;
const pS0 = rawPts[refStartIdx];
const pS1 = rawPts[(refStartIdx + 4) % rawPts.length];
const yaw0 = Math.atan2(pS1[2] - pS0[2], pS1[0] - pS0[0]);
const cosY = Math.cos(-yaw0), sinY = Math.sin(-yaw0);
const alignedDense = rawPts.map((p) => {
  const dx = p[0] - pS0[0], dz = p[2] - pS0[2];
  return [dx * cosY - dz * sinY, dx * sinY + dz * cosY];
});

function resampleUniform(dense, N) {
  const cum = [0];
  for (let i = 1; i <= dense.length; i++) {
    const a = dense[i - 1], b = dense[i % dense.length];
    cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const totalLen = cum[dense.length];
  const samples = [];
  let j = 0;
  for (let i = 0; i < N; i++) {
    const s = (i / N) * totalLen;
    while (j < dense.length - 1 && cum[j + 1] < s) j++;
    const segLen = Math.max(1e-6, cum[j + 1] - cum[j]);
    const f = (s - cum[j]) / segLen;
    const a = dense[j], b = dense[(j + 1) % dense.length];
    samples.push({ x: a[0] + (b[0] - a[0]) * f, z: a[1] + (b[1] - a[1]) * f, s });
  }
  for (let i = 0; i < N; i++) {
    const prev = samples[(i - 1 + N) % N];
    const next = samples[(i + 1) % N];
    const dx = next.x - prev.x, dz = next.z - prev.z;
    const l = Math.hypot(dx, dz) || 1;
    samples[i].tx = dx / l;
    samples[i].tz = dz / l;
    samples[i].rx = -samples[i].tz;
    samples[i].rz = samples[i].tx;
  }
  for (let i = 0; i < N; i++) {
    const prev = samples[(i - 2 + N) % N];
    const next = samples[(i + 2) % N];
    samples[i].curv = prev.tx * next.tz - prev.tz * next.tx;
  }
  return { samples, totalLen };
}

const { samples, totalLen } = resampleUniform(alignedDense, 960);
const N = samples.length;
const HW = CFG.hw;
const START_S = Math.round(MONZA_REF.startS || 302.54);

// 2) Materiales (reutilizando texturas PBR ya presentes en models/tracks/textures/)
const images = [
  { uri: "models/tracks/textures/fn_monza/asphalt.dds" },                 // 0
  { uri: "models/tracks/textures/fn_nurburgring/grass_base2.dds" },       // 1
  { uri: "models/tracks/textures/fn_monza/concrete_jersey_albedo_2.dds" },// 2
  { uri: "models/tracks/textures/rmi_imola2001/gstand_seats.dds" },       // 3
  { uri: "models/tracks/textures/fn_monza/pitwall.dds" },                 // 4
];
const textures = images.map((_, i) => ({ source: i }));
const materials = [
  { name: "road_asphalt", pbrMetallicRoughness: { baseColorTexture: { index: 0 }, baseColorFactor: [0.85, 0.85, 0.87, 1], roughnessFactor: 0.82, metallicFactor: 0.04 } }, // 0
  { name: "grass_terrain", pbrMetallicRoughness: { baseColorTexture: { index: 1 }, baseColorFactor: [0.76, 0.84, 0.72, 1], roughnessFactor: 0.94, metallicFactor: 0.0 } }, // 1
  { name: "kerb_red", pbrMetallicRoughness: { baseColorFactor: [0.84, 0.12, 0.12, 1], roughnessFactor: 0.72, metallicFactor: 0.02 } }, // 2
  { name: "kerb_white", pbrMetallicRoughness: { baseColorFactor: [0.92, 0.92, 0.92, 1], roughnessFactor: 0.72, metallicFactor: 0.02 } }, // 3
  { name: "road_mark_white", pbrMetallicRoughness: { baseColorFactor: [0.92, 0.92, 0.9, 1], roughnessFactor: 0.75, metallicFactor: 0.0 } }, // 4
  { name: "wall_concrete", pbrMetallicRoughness: { baseColorTexture: { index: 2 }, baseColorFactor: [0.82, 0.81, 0.78, 1], roughnessFactor: 0.86, metallicFactor: 0.04 } }, // 5
  { name: "gravel_runoff", pbrMetallicRoughness: { baseColorFactor: [0.68, 0.64, 0.56, 1], roughnessFactor: 0.96, metallicFactor: 0.0 } }, // 6
  { name: "pit_building", pbrMetallicRoughness: { baseColorTexture: { index: 4 }, baseColorFactor: [0.9, 0.9, 0.92, 1], roughnessFactor: 0.7, metallicFactor: 0.12 } }, // 7
  { name: "grandstand_crowd", pbrMetallicRoughness: { baseColorTexture: { index: 3 }, baseColorFactor: [0.95, 0.95, 0.95, 1], roughnessFactor: 0.85, metallicFactor: 0.0 } }, // 8
  { name: "gantry_steel", pbrMetallicRoughness: { baseColorFactor: [0.22, 0.24, 0.28, 1], roughnessFactor: 0.45, metallicFactor: 0.75 } }, // 9
  { name: "kerb_green", pbrMetallicRoughness: { baseColorFactor: [0.06, 0.56, 0.24, 1], roughnessFactor: 0.72, metallicFactor: 0.02 } }, // 10
  { name: "bridge_yellow", pbrMetallicRoughness: { baseColorFactor: [0.95, 0.76, 0.06, 1], roughnessFactor: 0.55, metallicFactor: 0.15 } }, // 11
];

const P = materials.map(() => new PrimBuilder());

// 3) Terreno plano de césped (cubre dinámicamente todo el circuito + 700 m de margen)
{
  const g = P[1];
  let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
  for (const p of samples) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
  }
  const x0 = minX - 700, x1 = maxX + 700, z0 = minZ - 700, z1 = maxZ + 700;
  g.addQuad([x0, -0.08, z0], [x0, -0.08, z1], [x1, -0.08, z1], [x1, -0.08, z0], [0, 1, 0], [0, 0], [0, 110], [140, 110], [140, 0]);
}

// 4) Banda de asfalto + líneas blancas + pianos en curvas + escapatorias + guardarraíles
function addRibbon(pb, offL, offR, y, uvScaleU, uvScaleV, filterFn) {
  for (let i = 0; i < N; i++) {
    if (filterFn && !filterFn(i)) continue;
    const a = samples[i], b = samples[(i + 1) % N];
    const axL = a.x + a.rx * offL, azL = a.z + a.rz * offL;
    const axR = a.x + a.rx * offR, azR = a.z + a.rz * offR;
    const bxL = b.x + b.rx * offL, bzL = b.z + b.rz * offL;
    const bxR = b.x + b.rx * offR, bzR = b.z + b.rz * offR;
    const v0 = a.s * uvScaleV, v1 = (a.s + Math.hypot(b.x - a.x, b.z - a.z)) * uvScaleV;
    pb.addQuad([axL, y, azL], [axR, y, azR], [bxR, y, bzR], [bxL, y, bzL], [0, 1, 0], [0, v0], [uvScaleU, v0], [uvScaleU, v1], [0, v1]);
  }
}

addRibbon(P[0], -HW, HW, 0.0, 2.0, 0.12);
addRibbon(P[4], -HW + 0.18, -HW + 0.38, 0.012, 1.0, 0.2);
addRibbon(P[4], HW - 0.38, HW - 0.18, 0.012, 1.0, 0.2, (i) => {
  const s = samples[i].s;
  return !(s >= 115 && s <= 175) && !(s >= 485 && s <= 545);
});
// Carril de boxes (pit lane) asfaltado en el lado derecho (+Z) desde entrada (115m) hasta salida (545m)
addRibbon(P[0], HW, HW + 14.5, 0.002, 1.8, 0.12, (i) => samples[i].s >= 115 && samples[i].s <= 545);
addRibbon(P[4], HW + 6.2, HW + 6.42, 0.014, 1.0, 0.2, (i) => samples[i].s >= 165 && samples[i].s <= 495);

// Escapatorias de grava en curvas fuertes
addRibbon(P[6], -HW - 11.0, -HW - 1.4, -0.02, 1.0, 0.1, (i) => Math.abs(samples[i].curv) > 0.035);
addRibbon(P[6], HW + 1.4, HW + 11.0, -0.02, 1.0, 0.1, (i) => Math.abs(samples[i].curv) > 0.035);

// Pianos tricolores italianos (verde / blanco / rojo) + banda verde exterior en curvas
for (let i = 0; i < N; i++) {
  if (Math.abs(samples[i].curv) < 0.025) continue;
  const kMod = i % 3;
  const pb = kMod === 0 ? P[10] : kMod === 1 ? P[3] : P[2];
  const side = samples[i].curv > 0 ? 1 : -1;
  const a = samples[i], b = samples[(i + 1) % N];
  const o0 = side * (HW - 0.15), o1 = side * (HW + 1.2);
  const lo = Math.min(o0, o1), hi = Math.max(o0, o1);
  pb.addQuad(
    [a.x + a.rx * lo, 0.035, a.z + a.rz * lo],
    [a.x + a.rx * hi, 0.035, a.z + a.rz * hi],
    [b.x + b.rx * hi, 0.035, b.z + b.rz * hi],
    [b.x + b.rx * lo, 0.035, b.z + b.rz * lo],
    [0, 1, 0],
  );
  // Banda verde de escapatoria exterior (estilo Monza foto 3 y 4)
  const g0 = -side * (HW + 0.1), g1 = -side * (HW + 2.4);
  const glo = Math.min(g0, g1), ghi = Math.max(g0, g1);
  P[10].addQuad(
    [a.x + a.rx * glo, 0.015, a.z + a.rz * glo],
    [a.x + a.rx * ghi, 0.015, a.z + a.rz * ghi],
    [b.x + b.rx * ghi, 0.015, b.z + b.rz * ghi],
    [b.x + b.rx * glo, 0.015, b.z + b.rz * glo],
    [0, 1, 0],
  );
}

// Muros de hormigón perimetrales (dejando abierta la entrada/salida de boxes en side=+1 y añadiendo pit wall)
for (let i = 0; i < N; i += 4) {
  const a = samples[i], b = samples[(i + 4) % N];
  for (const side of [-1, 1]) {
    if (side === 1 && a.s >= 110 && a.s <= 550) continue; // zona de boxes libre
    const off = side * (HW + 13.5);
    addJerseyLine(P[5], P[2], P[3], a.x + a.rx * off, a.z + a.rz * off, b.x + b.rx * off, b.z + b.rz * off, -side * a.rx, -side * a.rz, false, i, 8.0);
  }
  // Pit wall separador entre pista y carril de boxes (entre laneS0=170 y laneS1=490)
  if (a.s >= 170 && a.s <= 490) {
    const off = HW + 3.5;
    addJerseyLine(P[5], P[2], P[3], a.x + a.rx * off, a.z + a.rz * off, b.x + b.rx * off, b.z + b.rz * off, -a.rx, -a.rz, true, i, 8.0);
  }
}

// 5) Recta principal, puentes publicitarios y gradas en todas las zonas reales del mapa (Recta, Chicane 1, Roggia, Ascari y Parabólica)
P[9].addWorldBox(-1.2, 1.2, 0, 8.8, -HW - 3.5, -HW - 2.3);
P[9].addWorldBox(-1.2, 1.2, 0, 8.8, HW + 2.3, HW + 3.5);
P[9].addWorldBox(-1.4, 1.4, 7.2, 8.8, -HW - 3.5, HW + 3.5);

function addTrackBridge(sPos) {
  const idx = Math.floor(((sPos % totalLen) + totalLen) % totalLen / (totalLen / N)) % N;
  const p = samples[idx];
  const span = HW + 3.2;
  const pL = [p.x - p.rx * span, 0, p.z - p.rz * span];
  const pR = [p.x + p.rx * span, 0, p.z + p.rz * span];
  P[11].addWorldBox(pL[0] - 1.0, pL[0] + 1.0, 0, 8.2, pL[2] - 1.0, pL[2] + 1.0);
  P[11].addWorldBox(pR[0] - 1.0, pR[0] + 1.0, 0, 8.2, pR[2] - 1.0, pR[2] + 1.0);
  const cx = p.x, cz = p.z;
  P[11].addOrientedBox(cx, 7.4, cz, p.tx, p.tz, 2.4, 1.8, span * 2 + 1.6);
}
addTrackBridge(820);  // Puente amarillo antes de Variante Prima (foto 4)
addTrackBridge(2900); // Puente en recta de Serraglio
addTrackBridge(4150); // Puente antes de Parabólica

function addCurvedGrandstand(s0, s1, side, dBase, depth = 13.0, hBack = 10.5) {
  for (let i = 0; i < N; i++) {
    const a = samples[i], b = samples[(i + 1) % N];
    if (a.s < s0 || a.s > s1) continue;
    const d0 = side * dBase, d1 = side * (dBase + depth);
    const ax0 = a.x + a.rx * d0, az0 = a.z + a.rz * d0;
    const ax1 = a.x + a.rx * d1, az1 = a.z + a.rz * d1;
    const bx0 = b.x + b.rx * d0, bz0 = b.z + b.rz * d0;
    const bx1 = b.x + b.rx * d1, bz1 = b.z + b.rz * d1;
    // Grada inclinada con público (P[8]) + muro frontal de hormigón (P[5])
    if (side < 0) {
      P[8].addQuad([ax0, 2.2, az0], [bx0, 2.2, bz0], [bx1, hBack, bz1], [ax1, hBack, az1]);
      P[5].addQuad([ax0, 0, az0], [bx0, 0, bz0], [bx0, 2.2, bz0], [ax0, 2.2, az0]);
    } else {
      P[8].addQuad([ax0, 2.2, az0], [ax1, hBack, az1], [bx1, hBack, bz1], [bx0, 2.2, bz0]);
      P[5].addQuad([ax0, 0, az0], [ax0, 2.2, az0], [bx0, 2.2, bz0], [bx0, 0, bz0]);
    }
  }
}

// Mapa real de gradas de Monza (foto 2):
addCurvedGrandstand(90, 620, -1, HW + 15.5, 14, 11.5);    // Gradas 1-7, 24-30 (Recta Principal)
addCurvedGrandstand(880, 1120, -1, HW + 16.5, 12, 9.5);   // Gradas 8 / 8bis (Variante Prima ext.)
addCurvedGrandstand(900, 1100, 1, HW + 16.5, 11, 8.5);    // Gradas 6a-c (Variante Prima int.)
addCurvedGrandstand(2050, 2320, -1, HW + 16.5, 11, 8.5);  // Gradas 9, 10, 33a-b (Roggia)
addCurvedGrandstand(3850, 4320, -1, HW + 16.5, 12, 9.5);  // Gradas 12-19 (Variante Ascari)
addCurvedGrandstand(5020, 5480, -1, HW + 16.5, 14, 11.0); // Gradas 21a-e, 22 (Curva Parabólica ext.)
addCurvedGrandstand(5140, 5420, 1, HW + 16.5, 11, 8.5);   // Grada 23 (Curva Parabólica int.)

// 6) Bosque del Parque de Brianza: se delega al sistema de árboles 3D reales (models/trees/) vía foliageDensityL/R
const foliageDensityL = samples.map((s) => (Math.abs(s.z) < 28 && s.x > -280 && s.x < 260 ? 0 : 0.85));
const foliageDensityR = samples.map((s) => (Math.abs(s.z) < 28 && s.x > -280 && s.x < 260 ? 0 : 0.85));

// 7) Empaquetar GLB + escribir JSON de metadatos para el motor
const parts = P.map((prim, matIdx) => ({
  name: materials[matIdx].name,
  prim,
  matIdx,
})).filter((x) => x.prim.idx.length > 0);
const { glb: glbBuf } = packGlb({ parts, materials, images, textures });
fs.mkdirSync(path.dirname(OUT_GLB), { recursive: true });
fs.writeFileSync(OUT_GLB, glbBuf);

const round3 = (v) => Math.round(v * 1000) / 1000;
const points = samples.map((p) => [round3(p.x), 0, round3(p.z)]);
const barL = samples.map(() => round3(HW + 13.0));
const barR = samples.map(() => round3(HW + 13.0));
const bank = samples.map(() => 0);
const aiLine = samples.map((p) => round3(Math.max(-HW + 2.2, Math.min(HW - 2.2, p.curv * 40))));
const roadL = samples.map(() => round3(HW));
const roadR = samples.map(() => round3(HW));
const offL = samples.map(() => round3(HW + 1.5));
const offR = samples.map(() => round3(HW + 1.5));
const gravL = samples.map((p) => (Math.abs(p.curv) > 0.035 ? round3(HW + 11.0) : round3(HW + 1.5)));
const gravR = samples.map((p) => (Math.abs(p.curv) > 0.035 ? round3(HW + 11.0) : round3(HW + 1.5)));

const trackJson = {
  id: CFG.id,
  name: CFG.name,
  subtitle: CFG.subtitle,
  specs: CFG.specs,
  format: "ac_glb_v1",
  length: `${Math.round(totalLen)}m`,
  ds: round3(totalLen / N),
  hw: HW,
  startS: START_S,
  startD: 0,
  hasKerbs: true,
  terrain: { type: "flat" },
  stand: { s0: 90, s1: 580, d0: round3(HW + 15), side: -1 },
  poses: [
    { name: "start", s: START_S, d: 0, h: 1.5, yaw: 0 },
    { name: "chicane_1", s: 960, d: 0, h: 2.0, yaw: 0 },
    { name: "parabolica", s: 5250, d: 0, h: 2.0, yaw: 0 },
  ],
  textureCount: images.length,
  models: ["models/tracks/models/autodromo_di_brianza_part01.glb"],
  points,
  barL,
  barR,
  bank,
  aiLine,
  roadL,
  roadR,
  offL,
  offR,
  gravL,
  gravR,
  foliageDensityL,
  foliageDensityR,
  corners: CFG.corners.map((c) => {
    const sc = (c.sFrac * totalLen + 350) % totalLen;
    return {
      name: c.name,
      s0: round3(Math.max(0, sc - 60)),
      s1: round3(Math.min(totalLen, sc + 60)),
    };
  }),
  tvCams: [
    { name: "start_finish", s: 350, x: 0, y: 14, z: -26 },
    { name: "chicane_1", s: round3((totalLen * 0.14 + 350) % totalLen), x: 700, y: 16, z: -30 },
    { name: "lesmo", s: round3((totalLen * 0.48 + 350) % totalLen), x: 740, y: 16, z: 930 },
    { name: "parabolica", s: round3((totalLen * 0.87 + 350) % totalLen), x: -780, y: 18, z: -290 },
  ],
  pitBuildingModel: "standard_pit_building",
  crowdModels: ["pit_crew_gt3", "track_spectators"],
  paddockTrucks: Array.from({ length: 10 }, (_, k) => ({
    cx: -140 + k * 30,
    cy: -0.02,
    cz: HW + 46,
    tx: 0,
    tz: -1,
    trailerLength: 13.6,
    cabLength: 3.2,
    width: 2.65,
    trailerHeight: 4.05,
    cabHeight: 3.35,
    color: [
      [0.92, 0.14, 0.12],
      [0.14, 0.36, 0.78],
      [0.94, 0.95, 0.97],
      [0.92, 0.76, 0.14],
      [0.18, 0.2, 0.24],
    ][k % 5],
  })),
  paddockTents: [
    { cx: -110, cy: -0.02, cz: HW + 62, tx: 1, tz: 0, halfL: 9, halfW: 5, wallH: 3.4, roofH: 2.0 },
    { cx: 0, cy: -0.02, cz: HW + 62, tx: 1, tz: 0, halfL: 11, halfW: 5, wallH: 3.4, roofH: 2.0 },
    { cx: 110, cy: -0.02, cz: HW + 62, tx: 1, tz: 0, halfL: 9, halfW: 5, wallH: 3.4, roofH: 2.0 },
  ],
  marshalPosts: [
    { s: 950, side: -1, baseD: 12.5, extraD: 1.3, flatGroundY: 0.0 },
    { s: 1750, side: 1, baseD: 12.5, extraD: 1.3, flatGroundY: 0.0 },
    { s: 2650, side: -1, baseD: 12.5, extraD: 1.3, flatGroundY: 0.0 },
    { s: 3650, side: 1, baseD: 12.5, extraD: 1.3, flatGroundY: 0.0 },
    { s: 4550, side: -1, baseD: 12.5, extraD: 1.3, flatGroundY: 0.0 },
  ],
  billboards: [
    { model: "trackside_billboard", s: 650, side: -1, length: 18, bannerSlot: 0 },
    { model: "trackside_billboard", s: 1450, side: 1, length: 18, bannerSlot: 1 },
    { model: "trackside_billboard", s: 2350, side: -1, length: 18, bannerSlot: 2 },
    { model: "trackside_billboard", s: 3250, side: 1, length: 18, bannerSlot: 3 },
    { model: "trackside_billboard", s: 4250, side: -1, length: 18, bannerSlot: 0 },
  ],
  pit: {
    side: 1,
    entryS: 120,
    commitS: 135,
    laneS0: 170,
    laneS1: 490,
    exitS: 540,
    laneD: 14.5,
    outerD: 19.5,
    boxS: 350,
    boxD: 16.0,
    boxCount: 12,
    boxStartS: 200,
    boxSpacing: 24,
    bldS0: 170,
    bldS1: 500,
    bldD0: 21.5,
    bldD1: 35.0,
    nBays: 16,
    flatGroundY: 0.0,
    speedLimitKmh: 80,
    commitD: round3(HW + 0.8),
    wallD: round3(HW + 3.5),
  },
  sun: { elDeg: 42, azDeg: 138, colorElDeg: 38 },
  textureDir: "",
  ambient: { foliage: 0.45, cicadas: 0.25, birds: 0.35, crowd: 0.9 },
  meshCount: parts.length,
  rawMeshCount: parts.length,
};
fs.writeFileSync(OUT_JSON, JSON.stringify(trackJson));
console.log(`Generado ${CFG.name}: ${(totalLen / 1000).toFixed(3)} km, ${N} muestras, GLB ${(glbBuf.length / 1024).toFixed(1)} KB, ${parts.length} mallas`);
