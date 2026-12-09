"use strict";

import fs from "fs";

const ID = "spa_ardennes_basic";
const NAME = "Spa-Ardennes";
const TARGET_LENGTH = 7000;
const DS = 4.0;
const HW = 6;

// Trazado inspirado en Spa-Francorchamps (silueta alargada tipo "AK-47", ~7.0 km):
// - Recta principal y boxes completamente recta (controls[0..4]) hacia el noroeste
// - Horquilla cerrada T1 (La Source / Épingle des Ardennes)
// - Bajada rápida + S ciega en fuerte subida (Vallon Rouge / Montée des Ardennes)
// - Gran recta trasera a fondo (~1.0 km, estilo Kemmel)
// - Chicane de frenada fuerte (Les Combes) con grada
// - Horquilla larga de derechas (Bruxelles / Rivage)
// - Doble izquierda rápida en bajada (Pouhon)
// - Chicane técnica Campus / Stavelot con grada
// - Gran tramo rapidísimo a fondo (Courbe Paul Frère / Blanchimont)
// - Chicane final de frenada fuerte (Bus Stop) con grada antes de la recta de meta
const controls = [
  // 0..4: Recta principal y boxes (colineales, ~800 m rumbo NO)
  [-120, -210],
  [-215, -380],
  [-310, -550],
  [-405, -720],
  [-500, -890],
  // 5..7: Horquilla T1 (Épingle des Ardennes / La Source)
  [-545, -1010],
  [-435, -1060],
  [-310, -965],
  // 8..12: Bajada + compresión + S ciega en fuerte subida (Vallon Rouge / Raidillon)
  [-180, -820],
  [-55, -675],
  [55, -555],
  [125, -400],
  [205, -235],
  // 13..17: Gran recta trasera a fondo (~1.05 km, estilo Kemmel)
  [280, -55],
  [355, 125],
  [430, 305],
  [505, 485],
  [580, 665],
  // 18..21: Chicane de frenada fuerte (Les Combes)
  [620, 785],
  [510, 855],
  [550, 975],
  [415, 1050],
  // 22..25: Horquilla larga de derechas (Bruxelles / Rivage)
  [245, 1130],
  [105, 1160],
  [65, 1040],
  [180, 915],
  // 26..29: Bajada rápida + doble izquierda rápida (Pouhon)
  [145, 730],
  [90, 530],
  [-45, 455],
  [-180, 540],
  // 30..35: Chicane técnica Campus / Stavelot
  [-295, 730],
  [-430, 825],
  [-555, 765],
  [-685, 860],
  [-815, 770],
  [-785, 600],
  // 36..40: Gran tramo rapidísimo a fondo (Paul Frère / Blanchimont)
  [-655, 430],
  [-495, 290],
  [-335, 165],
  [-265, 0],
  [-295, -135],
  // 41..42: Chicane final de frenada fuerte (Bus Stop) con salida limpia a recta de meta
  [-175, -100],
  [-85, -135],
];

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 *
      ((2 * p1[0]) +
        (-p0[0] + p2[0]) * t +
        (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
        (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 *
      ((2 * p1[1]) +
        (-p0[1] + p2[1]) * t +
        (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
        (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

function closedSpline(controlPoints, stepsPerSegment = 40) {
  const raw = [];
  const n = controlPoints.length;
  for (let i = 0; i < n; i++) {
    const p0 = controlPoints[(i - 1 + n) % n];
    const p1 = controlPoints[i];
    const p2 = controlPoints[(i + 1) % n];
    const p3 = controlPoints[(i + 2) % n];
    for (let j = 0; j < stepsPerSegment; j++) {
      raw.push(catmullRom(p0, p1, p2, p3, j / stepsPerSegment));
    }
  }
  return raw;
}

function resampleClosed(points, sampleCount) {
  const cumulative = [0];
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    cumulative.push(cumulative[i] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const length = cumulative[cumulative.length - 1];
  const result = [];
  for (let i = 0; i < sampleCount; i++) {
    const target = (i / sampleCount) * length;
    let lo = 0;
    let hi = cumulative.length - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (cumulative[mid] <= target) lo = mid;
      else hi = mid;
    }
    const segment = lo;
    const span = cumulative[segment + 1] - cumulative[segment];
    const t = span > 0 ? (target - cumulative[segment]) / span : 0;
    const a = points[segment % points.length];
    const b = points[(segment + 1) % points.length];
    result.push([
      a[0] + (b[0] - a[0]) * t,
      a[1] + (b[1] - a[1]) * t,
    ]);
  }
  return { result, length };
}

const spline = closedSpline(controls);
const N = Math.round(TARGET_LENGTH / DS);
const { result: planar, length: measuredLength } = resampleClosed(spline, N);
const scale = TARGET_LENGTH / measuredLength;

function wrapDelta(u, center) {
  let d = (u - center) % 1;
  if (d > 0.5) d -= 1;
  if (d < -0.5) d += 1;
  return d;
}

function gauss(u, center, sigma) {
  const d = wrapDelta(u, center) / sigma;
  return Math.exp(-0.5 * d * d);
}

const points = planar.map(([x, z], i) => {
  const scaledX = x * scale;
  const scaledZ = z * scale;
  const u = i / N;
  // Perfil de elevación inspirado en las Ardenas (Eau Rouge - Raidillon - Kemmel - Pouhon):
  // - Recta principal y boxes (u ≈ 0.00..0.11) prácticamente llana a y ≈ 54 m
  // - Bajada tras T1 hacia el valle de Vallon Rouge (u ≈ 0.175, y ≈ 42 m)
  // - Rampa ciega muy pronunciada (~10%, u ≈ 0.19..0.28) coronando a y ≈ 90 m hacia la gran recta
  // - Meseta alta en la gran recta trasera (u ≈ 0.28..0.43), descenso hacia Pouhon y valle Stavelot,
  //   con suave ascenso en Blanchimont de vuelta a la meta
  const y =
    54 -
    12.0 * gauss(u, 0.175, 0.022) +
    36.0 * gauss(u, 0.285, 0.058) +
    26.0 * gauss(u, 0.395, 0.072) +
    12.0 * gauss(u, 0.51, 0.06) +
    14.0 * gauss(u, 0.62, 0.032) -
    8.0 * gauss(u, 0.76, 0.065) -
    3.0 * gauss(u, 0.89, 0.045);
  return [Number(scaledX.toFixed(3)), Number(y.toFixed(3)), Number(scaledZ.toFixed(3))];
});

const sectors = [0.33, 0.72];
const corners = [
  { name: "Épingle des Ardennes", s0: 760, s1: 960 },
  { name: "Vallon Rouge", s0: 1320, s1: 1520 },
  { name: "Montée du Raidillon", s0: 1560, s1: 1800 },
  { name: "Chicane des Combes", s0: 2940, s1: 3260 },
  { name: "Virage de Bruxelles", s0: 3640, s1: 3920 },
  { name: "Descente de Pouhon", s0: 4380, s1: 4720 },
  { name: "Chicane du Campus", s0: 5040, s1: 5300 },
  { name: "Courbe de Stavelot", s0: 5340, s1: 5620 },
  { name: "Courbe Paul Frère", s0: 5820, s1: 6120 },
  { name: "Virage de Blanchimont", s0: 6260, s1: 6560 },
  { name: "Chicane de la Ligne", s0: 6680, s1: 6960 },
];

const track = {
  id: ID,
  name: NAME,
  subtitle: "Circuito técnico inspirado en las Ardenas",
  specs: "7.000 km · 11 sectores clave · Bélgica",
  country: "Belgium",
  city: "Spa-Ardennes",
  length: "7000m",
  width: "12m",
  ds: DS,
  hw: HW,
  barrierOffset: 9.4,
  startS: 340,
  startD: 0,
  sectors,
  treeModels: [
    "tree_broadleaf_15m",
    "tree_compact_8m",
    "tree_tall_23m",
    "tree_young_6m",
  ],
  points,
  corners,
  terrain: {
    type: "ardennes",
    wave1: {
      freqX: 0.0022,
      ampX: 16,
      freqZ: 0.0018,
      ampZ: 21,
    },
    wave2: {
      freqX: 0.007,
      freqZ: 0.006,
      amp: 5,
    },
  },
  pit: {
    side: -1,
    entryS: 120,
    commitS: 160,
    commitD: 8,
    laneS0: 200,
    laneS1: 680,
    exitS: 735,
    wallD: 12,
    outerD: 28,
    boxS: 250,
    boxD: 22,
    boxCount: 14,
    boxStartS: 250,
    boxSpacing: 30,
    bldS0: 230,
    bldS1: 690,
    bldD0: 31,
    bldD1: 47,
    speedLimitKmh: 70,
  },
  pitBuildingModel: "standard_pit_building",
  standModel: "standard_grandstand",
  streetLightModel: "fia_circuit_floodlight",
  stand: {
    s0: -140,
    s1: 140,
    d0: 26,
    d1: 46,
  },
  stands: [
    {
      name: "Grada Horquilla T1",
      s0: 780,
      s1: 920,
      d0: 20,
      d1: 38,
      side: -1,
    },
    {
      name: "Grada Chicane des Combes",
      s0: 2940,
      s1: 3100,
      d0: 22,
      d1: 40,
      side: -1,
    },
    {
      name: "Grada Stavelot",
      s0: 5180,
      s1: 5340,
      d0: 22,
      d1: 40,
      side: 1,
    },
    {
      name: "Grada Chicane Final",
      s0: 6620,
      s1: 6760,
      d0: 22,
      d1: 40,
      side: -1,
    },
  ],
  poses: [
    {
      nome: "Salida y tribuna principal",
      tipo: "coche",
      s: 330,
      d: 0,
      yaw: 0,
      ojo: [4.2, 1.5, -3.4],
      blanco: [0, 0.7, 0],
      fov: 48,
    },
    {
      nome: "Montée du Raidillon",
      tipo: "coche",
      s: 1520,
      d: 1,
      yaw: 0,
      ojo: [-4.5, 2.2, 3.8],
      blanco: [0, 0.8, 0],
      fov: 46,
    },
    {
      nome: "Gran Recta de Kemmel",
      tipo: "coche",
      s: 2450,
      d: -1,
      yaw: 0,
      ojo: [4.8, 1.8, 3.2],
      blanco: [0, 0.7, 0],
      fov: 48,
    },
  ],
  ambient: {
    sunYaw: 0.82,
    sunElev: 0.58,
  },
  textureCount: 0,
  meshCount: 0,
};

fs.mkdirSync("models/tracks", { recursive: true });
const outPath = "models/tracks/spa_ardennes_basic.json";
fs.writeFileSync(outPath, `${JSON.stringify(track, null, 2)}\n`);
console.log(`Circuito generado: ${outPath}`);
console.log(
  `${N} muestras · ${TARGET_LENGTH.toFixed(0)} m objetivo · ${((measuredLength * scale) / 1000).toFixed(3)} km spline`,
);
