"use strict";
/**
 * scripts/track-pipeline/lib/furniture-auto.mjs
 * Reglas automáticas de mobiliario escénico para Fase 3 (puentes, público pelouse y vallas).
 *
 * Responsabilidad Única (SRP):
 * - Auto-colocar pórticos/puentes publicitarios sobre rectas largas (>= 520 m).
 * - Auto-colocar grupos de público en laderas (standingCrowds) fuera de barreras y boxes.
 * - Generar vallas FIA separadoras (fia_catch_fence) junto a viales secundarios decorativos.
 */

/**
 * Comprueba si la abscisa s cae dentro del arco del pit lane.
 * @param {number} s - Abscisa en metros.
 * @param {object | null} pit - Configuración de pit lane.
 * @param {number} totalL - Longitud total del circuito.
 * @returns {boolean}
 */
function inPitArc(s, pit, totalL) {
  if (!pit || !Number.isFinite(pit.entryS) || !Number.isFinite(pit.exitS) || totalL <= 0) return false;
  const span = (((pit.exitS - pit.entryS) % totalL) + totalL) % totalL;
  const off = (((s - pit.entryS) % totalL) + totalL) % totalL;
  return off <= span + 40 || off >= totalL - 40;
}

/**
 * Auto-coloca pórticos publicitarios sobre rectas largas (>= 520 m) evitando la recta de boxes.
 * @param {Array<object>} corners - Curvas analizadas de Fase 1.
 * @param {number} totalL - Longitud total del circuito.
 * @param {object | null} pit - Configuración de pit lane.
 * @returns {Array<object>} Lista de puentes/pórticos generados.
 */
export function deriveAutoBridges(corners, totalL, pit) {
  const list = Array.isArray(corners) ? corners : [];
  if (list.length < 2 || totalL < 1200) return [];
  const bridges = [];
  let slot = 0;
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    const b = list[(i + 1) % list.length];
    const gap = (((b.s0 - a.s1) % totalL) + totalL) % totalL;
    if (gap < 480) continue;
    const sMid = Math.round(((a.s1 + gap * 0.45) % totalL) * 10) / 10;
    if (inPitArc(sMid, pit, totalL)) continue;
    bridges.push({
      name: `Pórtico Recta ${a.name}`,
      model: "sponsor_gantry",
      s: sMid,
      bannerSlot: slot++ % 6,
    });
  }
  return bridges;
}

/**
 * Auto-coloca grupos de público de pelouse en laderas exteriores seguras de curvas clave.
 * @param {Array<object>} corners - Curvas analizadas de Fase 1.
 * @param {object} c2 - Superficies compiladas de Fase 2.
 * @param {number} ds - Paso longitudinal en metros.
 * @param {number} totalL - Longitud total del circuito.
 * @param {object | null} pit - Configuración de pit lane.
 * @returns {Array<object>} Lista de zonas standingCrowds.
 */
export function deriveAutoStandingCrowds(corners, c2, ds, totalL, pit) {
  const list = Array.isArray(corners) ? corners : [];
  const barL = c2 && Array.isArray(c2.barL) ? c2.barL : [];
  const barR = c2 && Array.isArray(c2.barR) ? c2.barR : [];
  const bStyleL = c2 && Array.isArray(c2.barrierStyleL) ? c2.barrierStyleL : [];
  const bStyleR = c2 && Array.isArray(c2.barrierStyleR) ? c2.barrierStyleR : [];
  const islands = c2 && Array.isArray(c2.escapeIslands) ? c2.escapeIslands : [];
  const n = barL.length;
  if (!n || list.length === 0) return [];

  const crowds = [];
  for (let i = 0; i < list.length; i += 2) {
    const c = list[i];
    if (!Number.isFinite(c.s0) || !Number.isFinite(c.s1)) continue;
    const sMid = (c.s0 + c.s1) * 0.5;
    if (inPitArc(sMid, pit, totalL)) continue;
    const side = c.direction === "R" ? -1 : 1;
    const span = Math.max(45, Math.min(110, (c.s1 - c.s0) + 30));
    const s0 = Math.round(sMid - span * 0.5);
    const s1 = Math.round(sMid + span * 0.5);

    // Prohibido colocar público donde hay escapatorias abiertas (escapeIslands) o sin barrera (barrierStyle === "none")
    const hitsIsland = islands.some(
      (isl) => isl && (isl.side < 0 ? -1 : 1) === side && Math.min(s1, isl.sExit + 25) - Math.max(s0, isl.sEntry - 25) > 0,
    );
    if (hitsIsland) continue;
    const bStyleArr = side < 0 ? bStyleL : bStyleR;
    let hasOpenBar = false;
    let maxBar = 14;
    const bArr = side < 0 ? barL : barR;
    for (let s = s0; s <= s1; s += ds) {
      const idx = ((Math.round(s / ds) % n) + n) % n;
      if (bStyleArr[idx] === "none") { hasOpenBar = true; break; }
      if (bArr[idx] > maxBar) maxBar = bArr[idx];
    }
    if (hasOpenBar) continue;

    crowds.push({
      name: `Pelouse ${c.name}`,
      s0,
      s1,
      side,
      d0: Number((maxBar + 3.8).toFixed(1)),
      d1: Number((maxBar + 11.8).toFixed(1)),
      density: 0.72,
    });
  }
  return crowds;
}

/**
 * Genera vallas FIA separadoras entre la calzada principal y los viales secundarios decorativos.
 * @param {Array<object>} auxRoads - Lista de source/osm_aux_roads.json.
 * @param {Array<[number, number, number]>} points - Puntos 3D del centerline.
 * @param {number} ds - Paso longitudinal en metros.
 * @returns {Array<object>} Lista de vallas fia_catch_fence.
 */
export function deriveAuxRoadCatchFences(auxRoads, points, ds) {
  if (!Array.isArray(auxRoads) || !auxRoads.length || !Array.isArray(points) || !points.length) return [];
  const n = points.length;
  const fences = [];
  const projS = (x, z) => {
    let bestI = 0, bestD2 = Infinity;
    for (let i = 0; i < n; i += 2) {
      const dx = x - points[i][0], dz = z - points[i][2];
      const d2 = dx * dx + dz * dz;
      if (d2 < bestD2) { bestD2 = d2; bestI = i; }
    }
    return bestI * ds;
  };
  for (const road of auxRoads) {
    const wps = road && road.waypoints;
    if (!Array.isArray(wps) || wps.length < 4) continue;
    const s0 = projS(wps[0][0], wps[0][1]);
    const s1 = projS(wps[wps.length - 1][0], wps[wps.length - 1][1]);
    if (s1 > s0 + 40) {
      fences.push({
        model: "fia_catch_fence",
        s0: Number(s0.toFixed(1)),
        s1: Number(s1.toFixed(1)),
        side: road.side < 0 ? -1 : 1,
        withWall: false,
      });
    }
  }
  return fences;
}
