"use strict";
/**
 * terrain-clearance.js - Corredores de aplanado del terreno y muestreo bilineal DEM.
 * Responsabilidad Única (SRP):
 * - Recolectar los discos de despeje de terreno bajo escapatorias, accesos de pit lane,
 *   gradas y edificios OSM para evitar que el terreno atraviese calzadas o estructuras.
 * - Interpolar cotas sobre la malla DEM horneada (`terrainGrid`) en O(1) sin asignaciones.
 */

/**
 * Recolecta en un array plano [x, z, r, ...] todas las zonas donde el terreno debe
 * aplanarse o hundirse bajo calzadas auxiliares, gradas y edificios OSM.
 * @param {object} trk - Especificación hidratada del circuito.
 * @param {number} n - Número de muestras longitudinales del circuito.
 * @returns {Array<number>} Tripletas planas [x, z, radioMetros].
 */
function collectTerrainClearanceCorridors(trk, n) {
  const escapeClearPts = [];
  if (!trk) return escapeClearPts;

  if (Array.isArray(trk.escapeIslands)) {
    for (const isl of trk.escapeIslands) {
      const wps = isl && isl.escapeWaypoints;
      if (!Array.isArray(wps) || wps.length < 2) continue;
      const halfRW = (isl.roadWidth ?? 11.0) * 0.5;
      const clearR = halfRW + 14.0;
      for (let i = 0; i < wps.length - 1; i++) {
        const a = wps[i];
        const b = wps[i + 1];
        for (let k = 0; k < 6; k++) {
          const t = k / 6;
          escapeClearPts.push(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, clearR);
        }
      }
      const last = wps[wps.length - 1];
      escapeClearPts.push(last[0], last[1], clearR);
    }
  }

  if (trk.pit) {
    for (const [pwps, wM] of [
      [trk.pit.entryWaypoints, trk.pit.entryRoadWidth || 9.5],
      [trk.pit.exitWaypoints, trk.pit.exitRoadWidth || 8.5],
    ]) {
      if (!Array.isArray(pwps) || pwps.length < 2) continue;
      const clearR = wM * 0.5 + 10.0;
      for (let i = 0; i < pwps.length - 1; i++) {
        const a = pwps[i];
        const b = pwps[i + 1];
        for (let k = 0; k < 4; k++) {
          const t = k / 4;
          escapeClearPts.push(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, clearR);
        }
      }
      const lastP = pwps[pwps.length - 1];
      escapeClearPts.push(lastP[0], lastP[1], clearR);
    }
  }

  const clearStands = [...(Array.isArray(trk.stands) ? trk.stands : [])];
  if (trk.stand && Number.isFinite(trk.stand.s0) && Number.isFinite(trk.stand.s1)) {
    clearStands.push(trk.stand);
  }
  const dsValClr = trk.ds || 4;
  for (const st of clearStands) {
    if (!st || !Number.isFinite(st.s0) || !Number.isFinite(st.s1)) continue;
    const stSide = st.side < 0 ? -1 : 1;
    const dMid = (Math.abs(st.d0 || 14) + Math.abs(st.d1 || (st.d0 || 14) + 18)) * 0.5;
    const rClear = Math.max(14, Math.abs((st.d1 || 32) - (st.d0 || 14)) * 0.65 + 10);
    for (let s = st.s0 - 6; s <= st.s1 + 6; s += 10) {
      const idx = ((Math.round(s / dsValClr) % n) + n) % n;
      const p0 = trk.points[idx];
      const p1 = trk.points[(idx + 1) % n];
      const tx = p1[0] - p0[0];
      const tz = (p1.length >= 3 ? p1[2] : p1[1]) - (p0.length >= 3 ? p0[2] : p0[1]);
      const tl = Math.hypot(tx, tz) || 1;
      const nx = (stSide < 0 ? tz : -tz) / tl;
      const nz = (stSide < 0 ? -tx : tx) / tl;
      escapeClearPts.push(p0[0] + nx * dMid, (p0.length >= 3 ? p0[2] : p0[1]) + nz * dMid, rClear);
    }
  }

  for (const b of trk.osmBuildings || []) {
    if (!b || !Number.isFinite(b.cx) || !Number.isFinite(b.cz)) continue;
    escapeClearPts.push(b.cx, b.cz, Math.max(12, Math.hypot(b.length || 12, b.width || 10) * 0.55 + 6));
  }
  return escapeClearPts;
}

/**
 * Recolecta en un array plano [x, z, r, y, ...] los discos de los corredores 3D de entrada/salida de boxes
 * con su cota exacta `y` para garantizar que la malla DEM nunca atraviese el asfalto del pit.
 * @param {object} trk - Especificación hidratada del circuito.
 * @returns {Array<number>} Cuádruplas planas [x, z, radioMetros, cotaY].
 */
function collectPitCorridorClearance(trk) {
  const pts = [];
  if (!trk || !trk.pit) return pts;
  for (const [pwps, wM] of [
    [trk.pit.entryWaypoints, trk.pit.entryRoadWidth || 9.5],
    [trk.pit.exitWaypoints, trk.pit.exitRoadWidth || 8.5],
  ]) {
    if (!Array.isArray(pwps) || pwps.length < 2) continue;
    const clearR = wM * 0.5 + 11.0;
    for (let i = 0; i < pwps.length - 1; i++) {
      const a = pwps[i];
      const b = pwps[i + 1];
      if (!Number.isFinite(a[2]) || !Number.isFinite(b[2])) continue;
      for (let k = 0; k < 4; k++) {
        const t = k / 4;
        pts.push(
          a[0] + (b[0] - a[0]) * t,
          a[1] + (b[1] - a[1]) * t,
          clearR,
          a[2] + (b[2] - a[2]) * t,
        );
      }
    }
    const lastP = pwps[pwps.length - 1];
    if (Number.isFinite(lastP[2])) {
      pts.push(lastP[0], lastP[1], clearR, lastP[2]);
    }
  }
  return pts;
}

/**
 * Interpola bilinealmente una elevación sobre la malla DEM horneada del circuito.
 * @param {object | null} tGrid - Rejilla DEM `{ x0, z0, cell, w, h, y }`.
 * @param {number} x - Coordenada X en mundo (metros).
 * @param {number} z - Coordenada Z en mundo (metros).
 * @returns {number} Elevación interpolada en metros o `NaN` si está fuera de la malla.
 */
function sampleBakedDemGrid(tGrid, x, z) {
  if (!tGrid) return NaN;
  const fx = (x - tGrid.x0) / tGrid.cell;
  const fz = (z - tGrid.z0) / tGrid.cell;
  const ix = Math.floor(fx);
  const iz = Math.floor(fz);
  if (ix < 0 || iz < 0 || ix >= tGrid.w - 1 || iz >= tGrid.h - 1) return NaN;
  const tx = fx - ix;
  const tz = fz - iz;
  const g = tGrid.y;
  const o = iz * tGrid.w + ix;
  return (
    (g[o] * (1 - tx) + g[o + 1] * tx) * (1 - tz) +
    (g[o + tGrid.w] * (1 - tx) + g[o + tGrid.w + 1] * tx) * tz
  );
}
