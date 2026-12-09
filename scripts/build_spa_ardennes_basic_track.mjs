"use strict";

import fs from "fs";

const ID = "spa_ardennes_basic";
const NAME = "Spa-Ardennes";
const TARGET_LENGTH = 7000;
const DS = 4.0;
const HW = 6;

// Trazado técnico estilo Spa-Ardennes (~7.0 km):
// - Recta principal y boxes completamente recta (controls[0..4], z = 460)
// - Curva 1 + S ciega en subida (Eau Rouge / Raidillon)
// - Chicane rápida-lenta de frenada fuerte (Les Combes) con grada
// - Horquilla cerrada (Rivage / Arena) rodeando grada
// - Enlazadas rápidas con cambio de rasante ciego (Pouhon)
// - Chicane técnica intermedia (Campus)
// - Chicane final de frenada fuerte (Bus Stop) con grada antes de meta
const controls = [
  [-520, 460],
  [-260, 460],
  [0, 460],
  [260, 460],
  [480, 460],
  // Curva 1 y compresión hacia la rampa ciega
  [640, 390],
  [690, 260],
  [605, 165],
  [675, 45],
  // Chicane 1 (frenada fuerte derecha-izquierda-derecha)
  [650, -95],
  [520, -145],
  [575, -260],
  [460, -355],
  // Recta corta y horquilla cerrada Arena
  [260, -390],
  [125, -310],
  [195, -195],
  [55, -165],
  [-30, -285],
  // Zona rápida trasera + cresta ciega
  [-175, -395],
  [-385, -370],
  [-535, -245],
  // Chicane técnica intermedia
  [-455, -125],
  [-595, -30],
  [-560, 125],
  // Chicane final Bus Stop antes de la recta de meta
  [-445, 225],
  [-585, 315],
  [-620, 415],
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
  // Perfil de elevación tipo Ardenas / Eau Rouge-Raidillon:
  // - Recta principal y boxes (u ≈ 0.03..0.17) prácticamente llana a y ≈ 55 m
  // - Compresión rápida al final de la recta (u ≈ 0.195) seguida de rampa ciega ~11% (u ≈ 0.21..0.27)
  //   coronando una cresta ciega a ~92 m
  // - Segundo cambio de rasante ciego en la zona rápida trasera (u ≈ 0.62)
  const y =
    55 -
    7.5 * gauss(u, 0.195, 0.017) +
    36.0 * gauss(u, 0.295, 0.055) +
    20.0 * gauss(u, 0.42, 0.075) -
    10.0 * gauss(u, 0.54, 0.045) +
    19.0 * gauss(u, 0.625, 0.024) +
    8.0 * gauss(u, 0.74, 0.055) -
    6.5 * gauss(u, 0.87, 0.048);
  return [Number(scaledX.toFixed(3)), Number(y.toFixed(3)), Number(scaledZ.toFixed(3))];
});

const sectors = [0.34, 0.67];
const cornerNames = [
  "Montée Ardennes",
  "Selle Rouge",
  "Courbe du Tilleul",
  "Virage de Kemmel",
  "Les Rivières",
  "Courbe du Lac",
  "Bois Bleu",
  "Chicane des Sources",
  "Double du Bosquet",
  "Courbe Longue",
  "Virage des Granges",
  "Chicane de la Ligne",
];
const cornerFractions = [0.06, 0.13, 0.21, 0.30, 0.39, 0.48, 0.58, 0.68, 0.76, 0.84, 0.91, 0.96];
const corners = cornerFractions.map((fraction, i) => {
  const center = fraction * TARGET_LENGTH;
  return {
    name: cornerNames[i],
    s0: Number(Math.max(0, center - 55).toFixed(1)),
    s1: Number(Math.min(TARGET_LENGTH, center + 55).toFixed(1)),
  };
});

const track = {
  id: ID,
  name: NAME,
  subtitle: "Circuito básico inspirado en Spa-Francorchamps",
  specs: "7.000 km · 12 curvas básicas · Bélgica",
  country: "Belgium",
  city: "Spa-Ardennes",
  length: "7000m",
  width: "12m",
  ds: DS,
  hw: HW,
  barrierOffset: 9.4,
  startS: 440,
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
    entryS: 380,
    commitS: 420,
    commitD: 8,
    laneS0: 460,
    laneS1: 1080,
    exitS: 1150,
    wallD: 12,
    outerD: 28,
    boxS: 540,
    boxD: 22,
    boxCount: 18,
    boxStartS: 540,
    boxSpacing: 34,
    bldS0: 520,
    bldS1: 1140,
    bldD0: 31,
    bldD1: 47,
    speedLimitKmh: 70,
  },
  pitBuildingModel: "standard_pit_building",
  standModel: "standard_grandstand",
  streetLightModel: "fia_circuit_floodlight",
  stand: {
    s0: -120,
    s1: 100,
    d0: 28,
    d1: 50,
  },
  stands: [
    {
      name: "Grada Chicane Les Combes",
      s0: 2780,
      s1: 2940,
      d0: 22,
      d1: 40,
      side: 1,
    },
    {
      name: "Grada Horquilla Arena",
      s0: 3920,
      s1: 4080,
      d0: 22,
      d1: 40,
      side: 1,
    },
    {
      name: "Grada Chicane Bus Stop",
      s0: 6320,
      s1: 6480,
      d0: 22,
      d1: 40,
      side: 1,
    },
  ],
  poses: [
    {
      nome: "Salida y tribuna principal",
      tipo: "coche",
      s: 420,
      d: 0,
      yaw: 0,
      ojo: [4.2, 1.5, -3.4],
      blanco: [0, 0.7, 0],
      fov: 48,
    },
    {
      nome: "Montée Ardennes",
      tipo: "coche",
      s: 820,
      d: 1,
      yaw: 0,
      ojo: [-4.5, 2.2, 3.8],
      blanco: [0, 0.8, 0],
      fov: 46,
    },
    {
      nome: "Curva larga trasera",
      tipo: "coche",
      s: 4200,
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
