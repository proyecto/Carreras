"use strict";
/**
 * scripts/track-pipeline/01_ingest_centerline.mjs
 * Fase 1 del pipeline modular de circuitos: ingesta del trazado fuente y análisis geométrico.
 *
 * Responsabilidad Única (SRP):
 * - Leer <trackDir>/source/centerline.json (coordenadas GPS/OSM o puntos de control planos).
 * - Generar la polilínea cerrada 3D remuestreada uniformemente a ds metros con elevación suavizada.
 * - Detectar automáticamente curvatura, ápices, radios mínimos, severidad de curvas,
 *   zonas de frenada y poses iniciales de cámara.
 * - Escribir <trackDir>/01_centerline.json (capa 1 inmutable para las fases siguientes).
 */

import fs from "node:fs";
import path from "node:path";
import { closedSpline, resampleClosed, buildSmoothElevation } from "../lib/tracks/spline.mjs";

const EARTH_RADIUS_M = 6371000;
const round3 = (v) => Math.round(v * 1000) / 1000;

/**
 * Proyecta coordenadas geográficas [lat, lon] a metros planos (x, z) centrados en el origen.
 * @param {Array<Array<number>>} coords - Lista de [lat, lon] o [lat, lon, elev].
 * @returns {{ planar: Array<Array<number>>, elevRaw: Array<number> | null }}
 */
function projectGeoCoords(coords) {
  const lat0 = coords.reduce((acc, c) => acc + c[0], 0) / coords.length;
  const lon0 = coords.reduce((acc, c) => acc + c[1], 0) / coords.length;
  const cosLat = Math.cos((lat0 * Math.PI) / 180);
  const hasElev = coords.every((c) => c.length >= 3 && Number.isFinite(c[2]));
  const planar = coords.map((c) => [
    ((c[1] - lon0) * Math.PI) / 180 * EARTH_RADIUS_M * cosLat,
    -((c[0] - lat0) * Math.PI) / 180 * EARTH_RADIUS_M,
  ]);
  const elevRaw = hasElev ? coords.map((c) => c[2]) : null;
  return { planar, elevRaw };
}

/**
 * Calcula la curvatura firmada (rad/m) en cada muestra de una polilínea cerrada 2D.
 * Positivo = giro a derecha (+d interior), negativo = giro a izquierda (-d interior).
 * @param {Array<Array<number>>} points - Puntos 3D [x, y, z].
 * @param {number} ds - Paso longitudinal en metros.
 * @returns {Array<number>}
 */
function computeCurvature(points, ds) {
  const n = points.length;
  const kappa = new Array(n);
  for (let i = 0; i < n; i++) {
    const pPrev = points[(i - 2 + n) % n];
    const pCurr = points[i];
    const pNext = points[(i + 2) % n];
    const ax = pCurr[0] - pPrev[0];
    const az = pCurr[2] - pPrev[2];
    const bx = pNext[0] - pCurr[0];
    const bz = pNext[2] - pCurr[2];
    const la = Math.hypot(ax, az) || 1;
    const lb = Math.hypot(bx, bz) || 1;
    const cross = (ax * bz - az * bx) / (la * lb);
    const dot = Math.max(-1, Math.min(1, (ax * bx + az * bz) / (la * lb)));
    const ang = Math.atan2(cross, dot);
    kappa[i] = Number((ang / (2 * ds)).toFixed(6));
  }
  return kappa;
}

/**
 * Clasifica la severidad de una curva a partir de su radio mínimo en metros.
 * @param {number} minRadius - Radio mínimo de curvatura en metros.
 * @returns {"hairpin" | "slow" | "medium" | "fast"}
 */
function classifySeverity(minRadius) {
  if (minRadius < 35) return "hairpin";
  if (minRadius < 75) return "slow";
  if (minRadius < 160) return "medium";
  return "fast";
}

/**
 * Analiza una ventana [s0, s1] sobre el perfil de curvatura para extraer ápice, radio y sentido.
 * @param {Array<number>} kappa - Curvatura por muestra.
 * @param {number} ds - Paso en metros.
 * @param {number} s0 - Inicio de curva en metros.
 * @param {number} s1 - Fin de curva en metros.
 * @returns {{ sApex: number, minRadiusM: number, direction: "L" | "R", severity: string }}
 */
function analyzeCornerSpan(kappa, ds, s0, s1) {
  const n = kappa.length;
  const i0 = Math.max(0, Math.round(s0 / ds));
  const i1 = Math.min(n - 1, Math.round(s1 / ds));
  let bestIdx = i0;
  let bestAbs = 0;
  let signedSum = 0;
  for (let i = i0; i <= i1; i++) {
    const k = kappa[i % n];
    signedSum += k;
    if (Math.abs(k) > bestAbs) {
      bestAbs = Math.abs(k);
      bestIdx = i % n;
    }
  }
  const minRadiusM = bestAbs > 1e-5 ? Math.round(1 / bestAbs) : 9999;
  const direction = signedSum >= 0 ? "R" : "L";
  return {
    sApex: bestIdx * ds,
    minRadiusM,
    direction,
    severity: classifySeverity(minRadiusM),
  };
}

/**
 * Detecta curvas automáticamente cuando el archivo fuente no declara nombres de curvas.
 * @param {Array<number>} kappa - Curvatura por muestra.
 * @param {number} ds - Paso longitudinal en metros.
 * @returns {Array<object>}
 */
function detectCornersAuto(kappa, ds) {
  const threshold = 0.0045;
  const minSpanSamples = 5;
  const corners = [];
  let start = -1;
  for (let i = 0; i < kappa.length; i++) {
    const active = Math.abs(kappa[i]) >= threshold;
    if (active && start < 0) start = i;
    if ((!active || i === kappa.length - 1) && start >= 0) {
      const end = active ? i : i - 1;
      if (end - start >= minSpanSamples) {
        const s0 = start * ds;
        const s1 = end * ds;
        const info = analyzeCornerSpan(kappa, ds, s0, s1);
        corners.push({ name: `T${corners.length + 1}`, s0, s1, ...info });
      }
      start = -1;
    }
  }
  return corners;
}

/**
 * Genera zonas de frenada automáticas antes de curvas cerradas (hairpin / slow).
 * @param {Array<object>} corners - Lista de curvas analizadas.
 * @param {number} totalLength - Longitud total del circuito en metros.
 * @returns {Array<object>}
 */
function deriveBrakingZones(corners, totalLength) {
  const zones = [];
  for (let i = 0; i < corners.length; i++) {
    const c = corners[i];
    if (c.severity !== "hairpin" && c.severity !== "slow") continue;
    // No poner carteles 150/100/50 en el 2º vértice de una chicane/ese (<190 m tras la curva anterior)
    const prev = i > 0 ? corners[i - 1] : null;
    if (prev && c.s0 - prev.s1 < 190) continue;
    const refS = Number.isFinite(c.sApex) ? c.sApex - 50 : c.s0;
    const sBrake = Math.round(((refS % totalLength) + totalLength) % totalLength);
    // Carteles en el lado exterior de la curva (-1 si gira a derecha, +1 si gira a izquierda)
    const side = c.direction === "R" ? -1 : 1;
    zones.push({ name: c.name, s: sBrake, side, distances: [150, 100, 50] });
  }
  return zones;
}

/**
 * Genera 3 poses de cámara iniciales deterministas para inspección y pruebas.
 * @param {number} startS - Abscisa de línea de salida.
 * @param {Array<object>} corners - Curvas analizadas.
 * @param {number} totalLength - Longitud total en metros.
 * @returns {Array<object>}
 */
function deriveDefaultPoses(startS, corners, totalLength) {
  const c1 = corners[0];
  const sTurn = c1 ? c1.sApex : Math.round(totalLength * 0.25);
  const sMid = Math.round((startS + totalLength * 0.5) % totalLength);
  return [
    { nome: "Salida / Recta Principal", tipo: "coche", s: startS, d: 0, yaw: 0, ojo: [4.2, 1.5, -3.4], blanco: [0, 0.7, 0], fov: 48 },
    { nome: c1 ? c1.name : "Sector 1", tipo: "coche", s: sTurn, d: 0, yaw: 0, ojo: [-4.5, 2.2, 3.8], blanco: [0, 0.7, 0], fov: 46 },
    { nome: "Sector 2", tipo: "coche", s: sMid, d: 0, yaw: 0, ojo: [4.8, 1.8, 3.2], blanco: [0, 0.7, 0], fov: 48 },
  ];
}

/**
 * Parsea un archivo CSV en formato TUMFTM (x_m, y_m, w_tr_right_m, w_tr_left_m)
 * y devuelve la polilínea 2D (X=x_m, Z=-y_m) junto con sus anchos reales por muestra.
 * @param {string} csvPath - Ruta al archivo CSV.
 * @returns {{ planar: Array<[number, number]>, rawW: Array<[number, number]> }}
 */
function parseTumCsv(csvPath) {
  const lines = fs.readFileSync(csvPath, "utf8").split(/\r?\n/);
  const planar = [];
  const rawW = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const parts = trimmed.split(",").map(Number);
    if (parts.length >= 4 && parts.every(Number.isFinite)) {
      planar.push([parts[0], -parts[1]]);
      rawW.push([parts[3], parts[2]]); // [left, right]
    }
  }
  if (planar.length < 10) {
    throw new Error(`CSV TUMFTM inválido o vacío: ${csvPath}`);
  }
  return { planar, rawW };
}

/**
 * Remuestrea una pareja de arrays paralelos (wL, wR) a N muestras uniformes por longitud de arco.
 * @param {Array<[number, number]>} planar - Puntos originales [x, z].
 * @param {Array<[number, number]>} rawW - Anchos originales [wL, wR].
 * @param {number} sampleCount - Número de muestras destino.
 * @param {number} [padM=0] - Margen extra opcional por lado.
 * @param {number} [minHw=5.5] - Semiancho mínimo de seguridad.
 * @returns {{ roadL: Array<number>, roadR: Array<number> }}
 */
function resampleWidths(planar, rawW, sampleCount, padM = 0, minHw = 5.5) {
  const cum = [0];
  for (let i = 0; i < planar.length; i++) {
    const a = planar[i];
    const b = planar[(i + 1) % planar.length];
    cum.push(cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const total = cum[cum.length - 1];
  const roadL = new Array(sampleCount);
  const roadR = new Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    const target = (i / sampleCount) * total;
    let lo = 0;
    let hi = cum.length - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (cum[mid] <= target) lo = mid;
      else hi = mid;
    }
    const span = cum[lo + 1] - cum[lo];
    const t = span > 0 ? (target - cum[lo]) / span : 0;
    const a = rawW[lo % rawW.length];
    const b = rawW[(lo + 1) % rawW.length];
    roadL[i] = Number(Math.max(minHw, a[0] + (b[0] - a[0]) * t + padM).toFixed(2));
    roadR[i] = Number(Math.max(minHw, a[1] + (b[1] - a[1]) * t + padM).toFixed(2));
  }
  return { roadL, roadR };
}

/**
 * Ejecuta la Fase 1 sobre <trackDir>/source/centerline.json y escribe <trackDir>/01_centerline.json.
 * @param {string} trackDir - Ruta a la carpeta del circuito (ej. tracks/<circuito>).
 * @returns {string} Ruta del archivo 01_centerline.json generado.
 */
export function ingestCenterline(trackDir) {
  const srcPath = path.join(trackDir, "source", "centerline.json");
  const src = JSON.parse(fs.readFileSync(srcPath, "utf8"));
  const meta = src.meta;
  const ds = meta.ds || 4;
  const targetLength = meta.targetLength;

  let rawLoop;
  let tumWidths = null;
  if (src.format === "tum_csv") {
    const csvPath = path.join(trackDir, "source", src.csvFile || "track.csv");
    const { planar, rawW } = parseTumCsv(csvPath);
    const measuredCsvLen = planar.reduce((acc, p, i) => {
      const nxt = planar[(i + 1) % planar.length];
      return acc + Math.hypot(nxt[0] - p[0], nxt[1] - p[1]);
    }, 0);
    if (!meta.targetLength) meta.targetLength = Math.round(measuredCsvLen);
    const nEst = Math.round((meta.targetLength || measuredCsvLen) / ds);
    tumWidths = resampleWidths(planar, rawW, nEst, meta.widthPadM ?? 0.6, meta.minHalfWidth ?? 5.5);
    rawLoop = closedSpline(planar, 4);
  } else if (src.format === "geo" && Array.isArray(src.coordinates)) {
    const { planar } = projectGeoCoords(src.coordinates);
    // Remuestreo uniforme previo (~16 m) para evitar bucles/overshoot de Catmull-Rom en nodos OSM desiguales
    const preCount = Math.max(60, Math.round(targetLength / 16));
    const { result: uniformPlanar } = resampleClosed(planar, preCount);
    rawLoop = closedSpline(uniformPlanar, 8);
  } else if (Array.isArray(src.controls)) {
    rawLoop = closedSpline(src.controls, 40);
  } else {
    throw new Error(`Formato de trazado no soportado en ${srcPath}`);
  }

  const finalLen = meta.targetLength;
  const N = Math.round(finalLen / ds);
  const { result: planar, length: measuredLength } = resampleClosed(rawLoop, N);
  const scale = finalLen / measuredLength;

  const elevKnots = Array.isArray(src.elevKnots) && src.elevKnots.length >= 2
    ? src.elevKnots
    : [[0, 0], [targetLength, 0]];
  const smoothElev = buildSmoothElevation(
    elevKnots,
    N,
    ds,
    meta.elevBlurRadius ?? 12,
    meta.elevBlurSigma ?? 4.0,
  );

  const points = planar.map(([x, z], i) => [
    round3(x * scale),
    round3(smoothElev[i]),
    round3(z * scale),
  ]);

  const curvature = computeCurvature(points, ds);
  const corners = Array.isArray(src.corners) && src.corners.length > 0
    ? src.corners.map((c) => ({ ...c, ...analyzeCornerSpan(curvature, ds, c.s0, c.s1) }))
    : detectCornersAuto(curvature, ds);
  const brakingZones = Array.isArray(src.brakingZones) && src.brakingZones.length > 0
    ? src.brakingZones
    : deriveBrakingZones(corners, targetLength);
  const poses = Array.isArray(src.poses) && src.poses.length >= 3
    ? src.poses
    : deriveDefaultPoses(meta.startS || 0, corners, targetLength);

  const out = {
    schemaVersion: 1,
    phase: 1,
    meta,
    sectors: src.sectors || [0.33, 0.67],
    corners,
    brakingZones,
    poses,
    points,
    curvature,
    ...(tumWidths ? { roadL: tumWidths.roadL, roadR: tumWidths.roadR } : {}),
  };

  const outPath = path.join(trackDir, "01_centerline.json");
  fs.writeFileSync(outPath, `${JSON.stringify(out, null, 2)}\n`);
  console.log(
    `[Fase 1] Centerline generado: ${outPath} (${N} muestras · ${(targetLength / 1000).toFixed(3)} km · ${corners.length} curvas · ${brakingZones.length} frenadas)`,
  );
  return outPath;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const dir = process.argv[2];
  if (!dir) {
    console.error("Uso: node scripts/track-pipeline/01_ingest_centerline.mjs <trackDir>");
    process.exit(1);
  }
  ingestCenterline(dir);
}
