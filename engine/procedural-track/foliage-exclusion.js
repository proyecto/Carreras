"use strict";
/**
 * foliage-exclusion.js - Zonas de exclusión de arbolado perimetral en coordenadas mundo.
 * Responsabilidad Única (SRP):
 * - Construir el conjunto plano de discos de exclusión [x, z, r²] alrededor de gradas,
 *   chalets, edificios OSM, pit lane, campings, escapatorias y carreteras auxiliares.
 * - Garantizar que ningún árbol invada estructuras, escapatorias o viales del circuito.
 */

/**
 * Genera el array plano de discos de exclusión `[x, z, r²]` para la vegetación del circuito.
 * @param {object} trk - Especificación hidratada del circuito.
 * @param {number} n - Número de muestras longitudinales del circuito.
 * @returns {Array<number>} Tripletas planas `[x, z, radioCuadrado]`.
 */
function buildFoliageExclusionDiscs(trk, n) {
  const exclusionDiscs = [];
  if (!trk) return exclusionDiscs;

  const exPos = new Float64Array(5);
  const trackLen = n * (trk.ds || 4);
  const addExclusionSpan = (s0, s1, side, dMid, radius) => {
    if (!Number.isFinite(s0) || !Number.isFinite(s1) || typeof trackPos !== "function") return;
    let len = s1 - s0;
    if (len < 0 && trackLen > 0) len += trackLen;
    if (len <= 0) return;
    const steps = Math.max(2, Math.ceil(len / 22));
    const r2 = radius * radius;
    for (let k = 0; k <= steps; k++) {
      const s = s0 + (len * k) / steps;
      trackPos(s, side * dMid, exPos);
      exclusionDiscs.push(exPos[0], exPos[2], r2);
    }
  };

  if (trk.stand && Number.isFinite(trk.stand.s0) && Number.isFinite(trk.stand.s1)) {
    const baseS = Number.isFinite(trk.startS) ? trk.startS : 0;
    const stSide = trk.stand.side === -1 ? -1 : 1;
    const d0 = Math.abs(trk.stand.d0 || 26);
    const d1 = Math.abs(trk.stand.d1 || d0 + 20);
    addExclusionSpan(
      baseS + trk.stand.s0 - 14,
      baseS + trk.stand.s1 + 14,
      stSide,
      (d0 + d1) * 0.5,
      (d1 - d0) * 0.5 + 18,
    );
  }

  if (Array.isArray(trk.stands)) {
    for (const st of trk.stands) {
      if (!st || !Number.isFinite(st.s0) || !Number.isFinite(st.s1)) continue;
      const stSide = st.side === -1 ? -1 : 1;
      const d0 = Math.abs(st.d0 || 24);
      const d1 = Math.abs(st.d1 || d0 + 18);
      addExclusionSpan(
        st.s0 - 8,
        st.s1 + 8,
        stSide,
        (d0 + d1) * 0.5,
        (d1 - d0) * 0.5 + 9,
      );
    }
  }

  if (Array.isArray(trk.paddockProps) && typeof trackPos === "function") {
    for (const pr of trk.paddockProps) {
      if (!pr || pr.model !== "ardennes_chalet" || !Number.isFinite(pr.s)) continue;
      const prSide = pr.side < 0 ? -1 : 1;
      trackPos(pr.s, prSide * Math.abs(pr.d || 34), exPos);
      exclusionDiscs.push(exPos[0], exPos[2], 11.5 * 11.5);
    }
  }

  if (Array.isArray(trk.osmBuildings)) {
    for (const b of trk.osmBuildings) {
      if (!b || !Number.isFinite(b.cx) || !Number.isFinite(b.cz)) continue;
      const r = Math.max(8, Math.hypot(b.length || 12, b.width || 10) * 0.52 + 3);
      exclusionDiscs.push(b.cx, b.cz, r * r);
    }
  }

  if (trk.pit && Number.isFinite(trk.pit.entryS) && Number.isFinite(trk.pit.exitS)) {
    const pSide = trk.pit.side < 0 ? -1 : 1;
    const bldD1 = Math.abs(trk.pit.bldD1 || trk.pit.outerD || 47);
    addExclusionSpan(
      trk.pit.entryS - 18,
      trk.pit.exitS + 18,
      pSide,
      bldD1 * 0.55,
      bldD1 * 0.55 + 18,
    );
  }

  const caravanList =
    Array.isArray(trk.caravanParks) && trk.caravanParks.length > 0
      ? trk.caravanParks
      : trk.caravanPark
        ? [trk.caravanPark]
        : [];
  for (const cp of caravanList) {
    if (!cp || !Number.isFinite(cp.s0) || !Number.isFinite(cp.s1)) continue;
    const cpSide = cp.side < 0 ? -1 : 1;
    const cpD0 = Math.abs(cp.d0 || 18);
    const cpRowStep = Number.isFinite(cp.rowSpacing) ? cp.rowSpacing : 10.5;
    const cpDepth = Math.max(1, cp.rows || 2) * cpRowStep + 8;
    addExclusionSpan(
      cp.s0 - 10,
      cp.s1 + 10,
      cpSide,
      cpD0 + cpDepth * 0.5,
      cpDepth * 0.5 + 6,
    );
  }

  for (const isl of trk.escapeIslands || []) {
    const wps = isl && isl.escapeWaypoints;
    if (!Array.isArray(wps) || wps.length < 2) continue;
    const rEx = (isl.roadWidth || 11) * 0.5 + 5.5;
    for (let i = 0; i < wps.length - 1; i++) {
      const a = wps[i];
      const b = wps[i + 1];
      for (let k = 0; k <= 4; k++) {
        const t = k / 4;
        exclusionDiscs.push(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, rEx * rEx);
      }
    }
  }

  if (Array.isArray(trk.auxiliaryRoads)) {
    for (const road of trk.auxiliaryRoads) {
      for (const wp of (road && road.waypoints) || []) {
        const rAux = (road.halfWidth || 4.2) + 4.5;
        exclusionDiscs.push(wp[0], wp[1], rAux * rAux);
      }
    }
  }

  return exclusionDiscs;
}
