"use strict";
/**
 * scripts/track-pipeline/lib/furniture-helpers.mjs
 * Funciones auxiliares deterministas para la Fase 3 (mobiliario, vegetación, vallas y gradas).
 *
 * Responsabilidad Única (SRP):
 * - Calcular márgenes de seguridad de props, gradas y vallas respecto a barL/barR y pit lane.
 * - Derivar automáticamente puestos FIA, vallas publicitarias, densidad forestal y catch-fences de boxes.
 */

import { windowS } from "../../lib/tracks/spline.mjs";

const round2 = (v) => Math.round(v * 100) / 100;

/**
 * Estima la semiprofundidad lateral de un prop de paddock según su modelo.
 * @param {object} prop - Objeto de paddockProp.
 * @returns {number} Semiprofundidad lateral en metros.
 */
export function propHalfDepth(prop) {
  const m = prop.model || "";
  if (m === "endurance_pit_building") return 5.5;
  if (m === "ardennes_chalet") return 4.5;
  if (m === "fia_control_tower") return 4.8;
  if (m === "team_truck") return 1.4;
  if (m === "paddock_tent") return 4.5;
  return 3.0;
}

/**
 * Devuelve el máximo de barL o barR a lo largo del rango [s0, s1] soportando cruce por meta.
 * @param {Array<number>} barArr - Array barL o barR.
 * @param {number} ds - Paso en metros.
 * @param {number} s0 - Inicio del rango.
 * @param {number} s1 - Fin del rango.
 * @returns {number} Distancia máxima de barrera en el tramo.
 */
export function maxBarInSpan(barArr, ds, s0, s1) {
  const n = barArr.length;
  const totalL = n * ds;
  const span = (((s1 - s0) % totalL) + totalL) % totalL;
  const steps = Math.max(1, Math.ceil(span / ds));
  let maxB = 0;
  for (let k = 0; k <= steps; k++) {
    const idx = ((Math.round((s0 + k * ds) / ds) % n) + n) % n;
    if (barArr[idx] > maxB) maxB = barArr[idx];
  }
  return maxB;
}

/**
 * Evalúa la densidad forestal L/R y limpia automáticamente zonas con barrierStyle === "none".
 * @param {object} fol - Configuración de foliage en 03_terrain.json.
 * @param {object} c2 - Capa 2 compilada (barreras).
 * @param {number} n - Número de muestras.
 * @param {number} ds - Paso longitudinal.
 * @returns {{ foliageDensityL: Array<number>, foliageDensityR: Array<number> }}
 */
export function evaluateFoliage(fol, c2, n, ds) {
  const foliageDensityL = new Array(n);
  const foliageDensityR = new Array(n);
  for (let i = 0; i < n; i++) {
    const s = i * ds;
    let dL = fol.baseL ?? 0.0;
    for (const z of fol.addL || []) dL += z.weight * windowS(s, z.s0, z.s1, z.ramp);
    for (const z of fol.clearL || []) dL *= 1 - z.weight * windowS(s, z.s0, z.s1, z.ramp);

    let dR = fol.baseR ?? 0.0;
    for (const z of fol.addR || []) dR += z.weight * windowS(s, z.s0, z.s1, z.ramp);
    for (const z of fol.clearR || []) dR *= 1 - z.weight * windowS(s, z.s0, z.s1, z.ramp);

    if (c2.barrierStyleL && c2.barrierStyleL[i] === "none") dL = 0;
    if (c2.barrierStyleR && c2.barrierStyleR[i] === "none") dR = 0;

    foliageDensityL[i] = round2(Math.max(0, Math.min(1, dL)));
    foliageDensityR[i] = round2(Math.max(0, Math.min(1, dR)));
  }
  return { foliageDensityL, foliageDensityR };
}

/**
 * Auto-coloca casetas de comisarios FIA en frenadas (ámbar) y curvas rápidas/medias (verde).
 * @param {Array<object>} brakingZones - Zonas de frenada de Fase 1.
 * @param {Array<object>} corners - Curvas analizadas en Fase 1.
 * @param {number} totalL - Longitud total del circuito.
 * @returns {Array<object>} Lista de puestos de comisarios FIA.
 */
export function deriveAutoMarshalPosts(brakingZones, corners, totalL) {
  const posts = [];
  const placedS = [];
  const tooClose = (s) =>
    placedS.some((ps) => {
      const d = Math.abs(ps - s);
      return Math.min(d, totalL - d) < 280;
    });

  for (const bz of brakingZones || []) {
    if (tooClose(bz.s)) continue;
    placedS.push(bz.s);
    posts.push({
      name: `Puesto FIA Frenada ${bz.name}`,
      model: "fia_marshal_post",
      s: bz.s,
      side: bz.side ?? -1,
      led: "amber",
    });
  }
  for (const c of corners || []) {
    const sPos = c.sApex ?? c.s0;
    if (tooClose(sPos)) continue;
    placedS.push(sPos);
    posts.push({
      name: `Puesto FIA ${c.name}`,
      model: "fia_marshal_post",
      s: sPos,
      side: c.direction === "R" ? -1 : 1,
      led: "green",
    });
  }
  return posts;
}

/**
 * Auto-coloca vallas publicitarias en rectas y entradas de curva sin solapar con gradas ni pit.
 * @param {Array<object>} corners - Curvas analizadas en Fase 1.
 * @param {number} totalL - Longitud total del circuito.
 * @param {number} bannerCount - Número de slots de banners disponibles.
 * @returns {Array<object>} Lista de vallas publicitarias.
 */
export function deriveAutoBillboards(corners, totalL, bannerCount) {
  const boards = [];
  const step = Math.max(450, Math.round(totalL / 8));
  let slot = 0;
  for (let s = 240; s < totalL - 180; s += step) {
    const nearCorner = (corners || []).find((c) => Math.abs((c.s0 || 0) - s) < 260);
    const side = nearCorner && nearCorner.direction === "L" ? 1 : -1;
    boards.push({
      model: "trackside_billboard",
      s,
      side,
      length: 14,
      bannerSlot: slot++ % Math.max(1, bannerCount),
    });
  }
  return boards;
}

/**
 * Resuelve posiciones relativas a curvas y garantiza margen de seguridad d >= bar + halfDepth + 2.
 * @param {Array<object>} rawProps - Lista de paddockProps declarados.
 * @param {Array<object>} corners - Curvas de Fase 1.
 * @param {object} c2 - Superficies compiladas de Fase 2.
 * @param {number} ds - Paso en metros.
 * @returns {Array<object>} Props con posiciones seguras resueltas.
 */
export function resolvePaddockProps(rawProps, corners, c2, ds) {
  const n = c2.barL.length,
    totalL = n * ds,
    pit = c2.pit;
  const span = (a, b) => (((b - a) % totalL) + totalL) % totalL;
  const pitSpan =
    pit && Number.isFinite(pit.entryS) && Number.isFinite(pit.exitS)
      ? span(pit.entryS, pit.exitS)
      : 0;
  return (rawProps || [])
    .map((p) => {
      const out = { ...p };
      if (out.corner && Number.isFinite(out.deltaS)) {
        const c = (corners || []).find((item) => item.name.includes(out.corner));
        if (c) out.s = Math.round((((c.sApex + out.deltaS) % totalL) + totalL) % totalL);
        delete out.corner;
        delete out.deltaS;
      }
      const inPit =
        pit &&
        pitSpan > 0 &&
        (pit.side < 0 ? -1 : 1) === (out.side < 0 ? -1 : 1) &&
        span(pit.entryS, out.s || 0) <= pitSpan;
      if (inPit && Number.isFinite(out.d) && Math.abs(out.d) < (pit.outerD || 25) + 1.0) return null;
      const idx = ((Math.round((out.s || 0) / ds) % n) + n) % n;
      const barD = Math.max(
        out.side < 0 ? c2.barL[idx] : c2.barR[idx],
        inPit ? (pit.outerD || 25) + 1.0 : 0,
      );
      const minD = round2(barD + propHalfDepth(out) + 2.0);
      if (!Number.isFinite(out.d) || Math.abs(out.d) < minD) out.d = minD;
      return out;
    })
    .filter(Boolean);
}

/**
 * Genera automáticamente vallas FIA con reja (catchFences + muro de hormigón) en el interior
 * de curvas cuya escapatoria interior coincide con el carril de salida de boxes.
 * @param {Array<object>} corners - Curvas detectadas en Fase 1.
 * @param {object|null} pit - Datos del pit lane en Fase 2.
 * @param {Array<[number, number, number]>} points - Puntos del centerline.
 * @param {object} c2 - Datos de superficies de Fase 2.
 * @param {number} ds - Paso de muestreo.
 * @returns {Array<object>} Vallas de seguridad FIA para interiores de curva junto a boxes.
 */
export function derivePitCornerCatchFences(corners, pit, points, c2, ds) {
  if (
    !pit ||
    !Number.isFinite(pit.laneS1) ||
    !Number.isFinite(pit.exitS) ||
    !Array.isArray(points) ||
    points.length < 4
  ) {
    return [];
  }
  const side = pit.side < 0 ? -1 : 1;
  const n = points.length;
  const totalL = n * ds;
  const span = (a, b) => (((b - a) % totalL) + totalL) % totalL;
  const exitSpan = span(pit.laneS1, pit.exitS);
  const roadArr = side < 0 ? c2.roadL : c2.roadR;
  const barArr = side < 0 ? c2.barL : c2.barR;
  const exWps = Array.isArray(pit.exitWaypoints) ? pit.exitWaypoints : [];
  const out = [];

  for (const c of corners || []) {
    const insideSide = c.direction === "R" ? 1 : -1;
    if (insideSide !== side) continue;
    const cMid = (c.s0 + c.s1) * 0.5;
    if (span(pit.laneS1, cMid) > exitSpan) continue;
    const wallEndS = Number.isFinite(pit.wallEndS) ? pit.wallEndS : pit.laneS1;
    const rawS0 = Math.max(wallEndS - 1, Math.min(wallEndS, c.s0 - 12));
    const rawS1 = Math.min(pit.exitS - 20, c.s1 + 36);
    const cApex = Number.isFinite(c.sApex) ? c.sApex : (c.s0 + c.s1) * 0.5;
    let bestS0 = rawS0;
    let bestS1 = rawS0;
    for (let s = rawS0; s <= rawS1; s += 4) {
      const idx = ((Math.round(s / ds) % n) + n) % n;
      const p0 = points[idx];
      const p1 = points[(idx + 1) % n];
      const tx = p1[0] - p0[0],
        tz = p1[2] - p0[2];
      const tl = Math.hypot(tx, tz) || 1;
      const nx = (-tz / tl) * side,
        nz = (tx / tl) * side;
      const dWall = Math.min(barArr ? barArr[idx] : 11, (roadArr ? roadArr[idx] : 7) + 2.2);
      const wx = p0[0] + nx * dWall,
        wz = p0[2] + nz * dWall;
      let clear = true;
      if (s > cApex) {
        for (const wp of exWps) {
          const wClear = (Number.isFinite(wp[3]) ? wp[3] : 4.5) + 2.2;
          if (Math.hypot(wx - wp[0], wz - wp[1]) < wClear) {
            clear = false;
            break;
          }
        }
      }
      if (clear) bestS1 = s;
      else if (s > cApex) break;
    }
    if (bestS0 !== null && bestS1 !== null && bestS1 - bestS0 >= 24) {
      out.push({
        model: "fia_catch_fence",
        s0: Number(bestS0.toFixed(1)),
        s1: Number(bestS1.toFixed(1)),
        side,
        useRoadMargin: 2.2,
        withWall: true,
      });
    }
  }
  return out;
}

/**
 * Normaliza una grada asegurando dimensiones explícitas y margen seguro fuera del muro.
 * @param {object} st - Definición de grada.
 * @param {object} c2 - Superficies compiladas.
 * @param {number} ds - Paso en metros.
 * @param {number} [baseS=0] - Desplazamiento base de s.
 * @returns {object} Grada normalizada.
 */
export function normalizeStand(st, c2, ds, baseS = 0) {
  const out = { ...st };
  const barArr = out.side < 0 ? c2.barL : c2.barR;
  const maxBar = maxBarInSpan(barArr, ds, out.s0 + baseS, out.s1 + baseS);
  const depth = Math.max(12, (out.d1 || out.d0 + 18) - out.d0);
  if (Math.abs(out.d0) < maxBar + 1.5) {
    out.d0 = round2(maxBar + 1.5);
    out.d1 = round2(out.d0 + depth);
  }
  if (!Number.isFinite(out.rows)) out.rows = out.params?.nRows ?? 16;
  if (!Number.isFinite(out.rowDepth)) out.rowDepth = out.params?.run ?? 0.95;
  if (!Number.isFinite(out.rowRise)) out.rowRise = out.params?.rise ?? 0.42;
  if (!Number.isFinite(out.baseY)) out.baseY = out.params?.yF ?? 1.25;
  return out;
}
