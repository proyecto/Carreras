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

// Perfil altimétrico real basado en el diagrama 3D oficial F1 (102.2 m de desnivel total):
// - Punto más alto (137 m): meseta de Les Combes (T5-T7) tras la subida continua por Raidillon + Kemmel
// - Punto más bajo (35 m): Stavelot (T14-T15) tras el gran descenso desde Bruxelles -> Pouhon -> Campus
// - Eau Rouge baja fuerte (~46 m) tras La Source (~72 m) antes del muro ciego de Raidillon (+16%)
const elevKnots = [
  [0, 62],
  [340, 67],
  [740, 72],
  [860, 73],
  [980, 70],
  [1200, 56],
  [1360, 46],
  [1540, 62],
  [1730, 86],
  [1860, 94],
  [2180, 110],
  [2560, 127],
  [2940, 137],
  [3250, 136],
  [3580, 126],
  [3880, 115],
  [4180, 96],
  [4520, 68],
  [4780, 58],
  [5060, 49],
  [5280, 51],
  [5600, 35],
  [6050, 46],
  [6480, 59],
  [6780, 59],
  [TARGET_LENGTH, 62],
];

// Interpolación cosenoidal periódica + suavizado gaussiano ligero (sigma = 24 m) para transiciones limpias
const rawElev = new Float64Array(N);
for (let i = 0; i < N; i++) {
  const s = i * DS;
  let k = 0;
  while (k < elevKnots.length - 2 && elevKnots[k + 1][0] < s) k++;
  const [s0, y0] = elevKnots[k];
  const [s1, y1] = elevKnots[k + 1];
  const t = Math.max(0, Math.min(1, (s - s0) / Math.max(1e-6, s1 - s0)));
  const mu = 0.5 - 0.5 * Math.cos(Math.PI * t);
  rawElev[i] = y0 + (y1 - y0) * mu;
}
const smoothElev = new Float64Array(N);
const blurRadius = 18; // 18 * 4 m = 72 m de ventana, sigma = 24 m
const blurSigma = 6.0;
for (let i = 0; i < N; i++) {
  let sum = 0;
  let wSum = 0;
  for (let o = -blurRadius; o <= blurRadius; o++) {
    const w = Math.exp(-0.5 * (o / blurSigma) * (o / blurSigma));
    sum += rawElev[(i + o + N) % N] * w;
    wSum += w;
  }
  smoothElev[i] = sum / wSum;
}

const points = planar.map(([x, z], i) => {
  const scaledX = x * scale;
  const scaledZ = z * scale;
  return [
    Number(scaledX.toFixed(3)),
    Number(smoothElev[i].toFixed(3)),
    Number(scaledZ.toFixed(3)),
  ];
});

// Ventana suave periódica [0..1] en longitud de arco s (en metros) para transiciones sin escalones
function smoothstep(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
function windowS(s, s0, s1, ramp = 75) {
  // Soporta intervalos normales [s0, s1] dentro de [0, TARGET_LENGTH]
  if (s0 <= s1) {
    return smoothstep(s0 - ramp, s0, s) * (1 - smoothstep(s1, s1 + ramp, s));
  }
  // Intervalo que cruza s = 0 (wrap)
  return Math.max(
    smoothstep(s0 - ramp, s0, s),
    1 - smoothstep(s1, s1 + ramp, s),
  );
}

const roadL = new Array(N);
const roadR = new Array(N);
const barL = new Array(N);
const barR = new Array(N);
const offL = new Array(N);
const offR = new Array(N);
const gravL = new Array(N);
const gravR = new Array(N);
const runoffStyleL = new Array(N);
const runoffStyleR = new Array(N);
const barrierStyleL = new Array(N);
const barrierStyleR = new Array(N);
const foliageDensityL = new Array(N);
const foliageDensityR = new Array(N);

for (let i = 0; i < N; i++) {
  const s = i * DS;

  // 1. Ancho de pista variable (calzada más ancha en recta principal, T1 La Source, Bruxelles y Bus Stop)
  const wMain = windowS(s, 40, 740, 70);
  const wLaSource = windowS(s, 770, 1000, 65);
  const wBruxelles = windowS(s, 3660, 3940, 70);
  const wBusStop = windowS(s, 6680, 6990, 70);
  const extraRoad =
    1.35 * wMain +
    1.55 * wLaSource +
    0.75 * wBruxelles +
    1.5 * wBusStop;
  const rL = Number((HW + extraRoad).toFixed(2));
  const rR = Number((HW + extraRoad * 0.92).toFixed(2));
  roadL[i] = rL;
  roadR[i] = rR;

  // 2. Escapatorias asimétricas por lado:
  //    L (side = -1): exterior de curvas a derechas (La Source, Raidillon, Les Combes, Bruxelles, Stavelot, Bus Stop)
  //    R (side = +1): exterior de curvas a izquierdas (Pouhon, Campus entrada, Blanchimont) + grada principal
  const laSourceOut = windowS(s, 780, 1020, 65);
  const raidillonOut = windowS(s, 1340, 1820, 85);
  const combesL = windowS(s, 2900, 3240, 80);
  const combesR = windowS(s, 3100, 3360, 75);
  const bruxellesOut = windowS(s, 3660, 4020, 85);
  const pouhonOut = windowS(s, 4340, 4780, 90);
  const campusR = windowS(s, 5040, 5230, 65);
  const campusL = windowS(s, 5210, 5400, 65);
  const stavelotOut = windowS(s, 5400, 5700, 85);
  const blanchimontOut = windowS(s, 5920, 6520, 100);
  const busStopOut = windowS(s, 6640, 6940, 70);

  // Margen base estrecho en rectas (Kemmel, bajada a Eau Rouge, Paul Frère: ~4.2 m)
  // En la recta principal la grada está a la izquierda (L) y los boxes a la derecha (R).
  let extraBarL = 4.2 + 2.4 * wMain;
  let extraBarR = 4.2;

  extraBarL = Math.max(
    extraBarL,
    4.2 + 19.5 * laSourceOut,
    4.2 + 19.0 * raidillonOut,
    4.2 + 23.5 * combesL,
    4.2 + 20.5 * bruxellesOut,
    4.2 + 16.5 * campusL,
    4.2 + 20.5 * stavelotOut,
    4.2 + 16.5 * busStopOut,
  );
  extraBarR = Math.max(
    extraBarR,
    4.2 + 14.5 * combesR,
    4.2 + 23.5 * pouhonOut,
    4.2 + 16.0 * campusR,
    4.2 + 21.5 * blanchimontOut,
  );

  barL[i] = Number((rL + extraBarL).toFixed(2));
  barR[i] = Number((rR + extraBarR).toFixed(2));

  // 3. Estilo visual, superficie física y tipo de barrera por lado
  //    barrierStyle: "armco" (guardarraíl metálico de carretera), "painted_wall" (muro FIA verde/amarillo/rojo), "tecpro" (bloques rojos/amarillos)
  if (raidillonOut > 0.22 || busStopOut > 0.22) {
    runoffStyleL[i] = "asphalt_striped";
    barrierStyleL[i] = "painted_wall";
    offL[i] = 6;
    gravL[i] = 0;
  } else if (
    laSourceOut > 0.22 ||
    combesL > 0.22 ||
    bruxellesOut > 0.22 ||
    campusL > 0.22 ||
    stavelotOut > 0.22
  ) {
    runoffStyleL[i] = "gravel";
    barrierStyleL[i] = "tecpro";
    offL[i] = 2;
    gravL[i] = Number((rL + 3.2).toFixed(2));
  } else {
    runoffStyleL[i] = wMain > 0.35 ? "astroturf" : "grass";
    barrierStyleL[i] = wMain > 0.35 ? "painted_wall" : "armco";
    offL[i] = 2;
    gravL[i] = 0;
  }

  if (
    combesR > 0.22 ||
    pouhonOut > 0.22 ||
    campusR > 0.22 ||
    blanchimontOut > 0.22
  ) {
    runoffStyleR[i] = "gravel";
    barrierStyleR[i] = "tecpro";
    offR[i] = 2;
    gravR[i] = Number((rR + 3.0).toFixed(2));
  } else if (wMain > 0.35 || raidillonOut > 0.22 || busStopOut > 0.22) {
    runoffStyleR[i] = "astroturf";
    barrierStyleR[i] = busStopOut > 0.22 ? "painted_wall" : "armco";
    offR[i] = 2;
    gravR[i] = 0;
  } else {
    runoffStyleR[i] = "grass";
    barrierStyleR[i] = "armco";
    offR[i] = 2;
    gravR[i] = 0;
  }

  // 4. Densidad de vegetación real por lado [0..1] ajustada a las fotos satelitales y aéreas:
  //    - L (izquierda / exterior en curvas a derechas):
  //        * Despejado: recta principal + La Source (paddock/parking), exterior sur de Les Combes y Bruxelles (praderas/camping),
  //          colina interior de Pouhon, exterior de Stavelot (pradera) y Bus Stop.
  //        * Bosque denso: tras la grada de Raidillon, Kemmel (izq.), sur de Campus y exterior oeste de Blanchimont.
  //    - R (derecha / interior en curvas a derechas, exterior en Pouhon/Blanchimont):
  //        * Despejado: paddock/boxes en recta principal, bajada a Eau Rouge, interior de Stavelot (karting/Campus), Bus Stop.
  //        * Bosque denso: triángulo interior de Raidillon, Kemmel (der.), cuña interior Les Combes-Bruxelles,
  //          exterior norte de Pouhon y bosque interior de Blanchimont.
  const openPaddock = windowS(s, 0, 1120, 90);
  const openBusStop = windowS(s, 6580, 7000, 80);

  // Lado izquierdo (L)
  const raidillonForestL = windowS(s, 1520, 1840, 70);
  const kemmelForestL = windowS(s, 1840, 2860, 90);
  const campusForestL = windowS(s, 4880, 5360, 80);
  const blanchimontForestL = windowS(s, 5760, 6540, 95);
  const openSouthMeadowL = windowS(s, 2900, 4120, 90); // Camping Les Combes + pradera sur de Rivage/Bruxelles
  const openPouhonHillL = windowS(s, 4240, 4800, 80);  // Colina despejada dentro de Pouhon
  const openStavelotExtL = windowS(s, 5400, 5740, 75); // Campos abiertos al exterior de Stavelot

  let dL =
    0.18 +
    0.78 * raidillonForestL +
    0.82 * kemmelForestL +
    0.75 * campusForestL +
    0.82 * blanchimontForestL;
  dL *= 1 - 0.94 * openPaddock;
  dL *= 1 - 0.88 * openBusStop;
  dL *= 1 - 0.86 * openSouthMeadowL;
  dL *= 1 - 0.78 * openPouhonHillL;
  dL *= 1 - 0.75 * openStavelotExtL;

  // Lado derecho (R)
  const raidillonForestR = windowS(s, 1460, 1840, 75);
  const kemmelForestR = windowS(s, 1840, 2880, 90);
  const combesBruxForestR = windowS(s, 2920, 4120, 95); // Bosque interior denso entre Kemmel y Pouhon
  const pouhonForestR = windowS(s, 4220, 4920, 90);     // Bosque tras la grava exterior de Pouhon
  const blanchimontForestR = windowS(s, 5880, 6540, 95);
  const openKartingR = windowS(s, 5020, 5820, 85);      // Zona abierta de Karting / Campus Automobile

  let dR =
    0.16 +
    0.76 * raidillonForestR +
    0.84 * kemmelForestR +
    0.82 * combesBruxForestR +
    0.80 * pouhonForestR +
    0.72 * blanchimontForestR;
  dR *= 1 - 0.96 * openPaddock;
  dR *= 1 - 0.82 * openBusStop;
  dR *= 1 - 0.86 * openKartingR;

  foliageDensityL[i] = Number(Math.max(0, Math.min(1, dL)).toFixed(2));
  foliageDensityR[i] = Number(Math.max(0, Math.min(1, dR)).toFixed(2));
}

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
  kerbColors: [
    [0.92, 0.74, 0.06],
    [0.78, 0.08, 0.08],
  ],
  roadL,
  roadR,
  barL,
  barR,
  offL,
  offR,
  gravL,
  gravR,
  runoffStyleL,
  runoffStyleR,
  barrierStyleL,
  barrierStyleR,
  foliageDensityL,
  foliageDensityR,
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
    side: 1,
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
    side: -1,
    s0: -140,
    s1: 140,
    d0: 26,
    d1: 46,
  },
  stands: [
    {
      name: "Grada Horquilla T1",
      s0: 780,
      s1: 940,
      d0: 35,
      d1: 53,
      side: -1,
    },
    {
      name: "Grada Raidillon",
      s0: 1460,
      s1: 1680,
      d0: 34,
      d1: 52,
      side: -1,
    },
    {
      name: "Grada Chicane des Combes",
      s0: 2940,
      s1: 3120,
      d0: 38,
      d1: 56,
      side: -1,
    },
    {
      name: "Grada Stavelot",
      s0: 5420,
      s1: 5600,
      d0: 35,
      d1: 53,
      side: -1,
    },
    {
      name: "Grada Chicane Final",
      s0: 6660,
      s1: 6820,
      d0: 32,
      d1: 50,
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
