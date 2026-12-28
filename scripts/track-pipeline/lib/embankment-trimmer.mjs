"use strict";
/**
 * scripts/track-pipeline/lib/embankment-trimmer.mjs
 * Recorte geométrico de taludes (embankments) contra zonas protegidas del circuito.
 *
 * Responsabilidad Única (SRP):
 * - Garantizar que ningún talud entierre una grada (stands / stand).
 * - Garantizar que ningún talud invada una carretera (pista principal, pit lane,
 *   entrada/salida de boxes), un edificio/búnker (osmBuildings / paddockProps)
 *   ni una escapatoria o puzolana de grava (barL/R, gravL/R, escapeIslands).
 */

/**
 * Redondea un número a 2 decimales.
 * @param {number} v - Valor numérico.
 * @returns {number}
 */
function round2(v) {
  return Math.round(v * 100) / 100;
}

/**
 * Recorta una lista de intervalos [a, b] excluyendo el tramo [cut0, cut1].
 * @param {Array<[number, number]>} spans - Intervalos activos.
 * @param {number} cut0 - Inicio de la zona de exclusión.
 * @param {number} cut1 - Fin de la zona de exclusión.
 * @param {number} [minLen=24] - Longitud mínima útil para conservar un fragmento.
 * @returns {Array<[number, number]>}
 */
function subtractSpan(spans, cut0, cut1, minLen = 24) {
  const next = [];
  for (const [a, b] of spans) {
    if (b <= cut0 || a >= cut1) {
      next.push([a, b]);
    } else {
      if (cut0 - a >= minLen) next.push([a, cut0]);
      if (b - cut1 >= minLen) next.push([cut1, b]);
    }
  }
  return next;
}

/**
 * Proyecta un punto 2D (wx, wz) sobre el centerline y devuelve { s, side, absD }.
 * @param {number} wx - Coordenada X en mundo.
 * @param {number} wz - Coordenada Z en mundo.
 * @param {Array<[number, number, number]>} points - Puntos del centerline.
 * @param {number} ds - Paso en metros.
 * @returns {{ s: number, side: number, absD: number }}
 */
function projectPointToTrack(wx, wz, points, ds) {
  const n = points.length;
  let bestI = 0;
  let bestD2 = Infinity;
  for (let i = 0; i < n; i++) {
    const dx = wx - points[i][0];
    const dz = wz - points[i][2];
    const d2 = dx * dx + dz * dz;
    if (d2 < bestD2) {
      bestD2 = d2;
      bestI = i;
    }
  }
  const p0 = points[bestI];
  const p1 = points[(bestI + 1) % n];
  const tx = p1[0] - p0[0];
  const tz = p1[2] - p0[2];
  const tl = Math.hypot(tx, tz) || 1;
  const nx = -tz / tl;
  const nz = tx / tl;
  const sd = (wx - p0[0]) * nx + (wz - p0[2]) * nz;
  return { s: bestI * ds, side: sd < 0 ? -1 : 1, absD: Math.abs(sd) };
}

/**
 * Calcula el máximo de un array por muestra en el rango [s0, s1].
 * @param {number[]|null} arr - Array de valores por muestra.
 * @param {number} ds - Paso en metros.
 * @param {number} s0 - Inicio del rango.
 * @param {number} s1 - Fin del rango.
 * @returns {number}
 */
function maxInRange(arr, ds, s0, s1) {
  if (!Array.isArray(arr) || arr.length === 0) return 0;
  const n = arr.length;
  const i0 = Math.floor(s0 / ds);
  const i1 = Math.ceil(s1 / ds);
  let mx = 0;
  for (let i = i0; i <= i1; i++) {
    const idx = ((i % n) + n) % n;
    if (Number.isFinite(arr[idx]) && arr[idx] > mx) mx = arr[idx];
  }
  return mx;
}

/**
 * Recorta y ajusta todos los taludes para no enterrar gradas ni invadir carreteras, búnkers o escapatorias.
 * @param {object} opts - Contexto del circuito y listas de elementos protegidos.
 * @returns {Array<object>} Lista limpia de taludes válidos.
 */
export function trimEmbankmentsAgainstWorld(opts) {
  const {
    rawEmbankments = [],
    points = [],
    c2 = {},
    ds = 4,
    stands = [],
    stand = null,
    osmBuildings = [],
    paddockProps = [],
    pit = null,
    escapeIslands = [],
  } = opts || {};

  if (!Array.isArray(rawEmbankments) || rawEmbankments.length === 0 || points.length < 4) {
    return [];
  }
  const n = points.length;
  const totalL = n * ds;

  // Recolectar zonas de exclusión { side, s0, s1, d0, d1 } de gradas, búnkers, edificios, boxes y escapatorias
  const exclusions = [];
  const addExcl = (side, s0, s1, d0, d1) => {
    const normSide = side < 0 ? -1 : 1;
    if (s1 >= s0) {
      exclusions.push({ side: normSide, s0, s1, d0, d1 });
    } else {
      exclusions.push({ side: normSide, s0, s1: totalL, d0, d1 });
      exclusions.push({ side: normSide, s0: 0, s1, d0, d1 });
    }
  };

  for (const isl of escapeIslands || []) {
    if (!isl) continue;
    addExcl(isl.side ?? -1, (isl.sEntry ?? 0) - 16, (isl.sExit ?? 0) + 16, 0, 120);
  }

  if (pit && Number.isFinite(pit.entryS) && Number.isFinite(pit.exitS)) {
    const pSide = pit.side < 0 ? -1 : 1;
    const entryStart = Number.isFinite(pit.entrySplitS) ? pit.entrySplitS : pit.entryS;
    addExcl(pSide, (entryStart - 16 + totalL) % totalL, (pit.exitS + 16) % totalL, 0, 120);
  }

  const allStands = [...(Array.isArray(stands) ? stands : [])];
  if (stand && Number.isFinite(stand.s0) && Number.isFinite(stand.s1)) {
    allStands.push(stand);
  }
  for (const st of allStands) {
    if (!st || !Number.isFinite(st.s0) || !Number.isFinite(st.s1)) continue;
    const d0 = Math.abs(st.d0 ?? 14);
    const d1 = Math.abs(st.d1 ?? d0 + 18);
    addExcl(st.side ?? -1, st.s0 - 8, st.s1 + 8, Math.min(d0, d1) - 4, Math.max(d0, d1) + 8);
  }

  for (const b of osmBuildings || []) {
    const fp = b && Array.isArray(b.footprint) ? b.footprint : null;
    if (!fp || fp.length < 3) continue;
    const projs = fp.map((pt) => projectPointToTrack(pt[0], pt[1], points, ds));
    const side = projs[0].side;
    const ss = projs.map((p) => p.s);
    const dsAbs = projs.map((p) => p.absD);
    const sMin = Math.min(...ss);
    const sMax = Math.max(...ss);
    if (sMax - sMin < totalL * 0.4) {
      addExcl(side, sMin - 8, sMax + 8, Math.min(...dsAbs) - 4, Math.max(...dsAbs) + 8);
    }
  }

  for (const prop of paddockProps || []) {
    if (!prop || prop.onEmbankment || !Number.isFinite(prop.s)) continue;
    const halfW = Math.max(6, (prop.w || 14) * 0.5);
    const halfD = Math.max(5, (prop.depth || 10) * 0.5);
    const dCenter = Math.abs(prop.d || 25);
    addExcl(prop.side ?? 1, prop.s - halfW - 6, prop.s + halfW + 6, dCenter - halfD - 4, dCenter + halfD + 6);
  }

  const out = [];
  for (const emb of rawEmbankments) {
    if (!emb || !Number.isFinite(emb.s0) || !Number.isFinite(emb.s1)) continue;
    const side = emb.side < 0 ? -1 : 1;
    const rampM = emb.ramp ?? 24;
    const barArr = side < 0 ? c2.barL : c2.barR;
    const gravArr = side < 0 ? c2.gravL : c2.gravR;
    const baseStart = emb.dStart ?? 15;
    const baseEnd = emb.dEnd ?? baseStart + 46;

    let spans = [[emb.s0, emb.s1]];
    for (const ex of exclusions) {
      if (ex.side !== side) continue;
      if (ex.d1 < baseStart - 2 || ex.d0 > baseEnd + 2) continue;
      spans = subtractSpan(spans, ex.s0 - rampM, ex.s1 + rampM, 24);
      if (spans.length === 0) break;
    }

    // También recortar cualquier muestra s donde la proyección 2D del talud invada otra curva/chicane cercana
    const barAllL = Array.isArray(c2.barL) ? c2.barL : [];
    const barAllR = Array.isArray(c2.barR) ? c2.barR : [];
    const safeSpans = [];
    for (const [a, b] of spans) {
      const spanMaxBar = maxInRange(barArr, ds, a - rampM, b + rampM);
      const spanStart = Math.max(baseStart, spanMaxBar + (emb.barMargin ?? 1.8));
      const spanPeak = Math.max(emb.dPeak ?? spanStart + 16, spanStart + 14);
      const spanEnd = Math.max(emb.dEnd ?? spanPeak + 30, spanPeak + 24);
      const probeDs = [spanStart, (spanStart + spanPeak) * 0.5, spanPeak, (spanPeak + spanEnd) * 0.5, spanEnd];
      let curStart = null;
      let sawHit = false;
      for (let s = a - rampM * 0.5; s <= b + rampM * 0.5; s += ds) {
        const idx = ((Math.round(s / ds) % n) + n) % n;
        const p0 = points[idx];
        const p1 = points[(idx + 1) % n];
        const tx = p1[0] - p0[0];
        const tz = p1[2] - p0[2];
        const tl = Math.hypot(tx, tz) || 1;
        const nx = (-tz / tl) * side;
        const nz = (tx / tl) * side;
        let hitOther = false;
        for (const dP of probeDs) {
          const ex = p0[0] + nx * dP;
          const ez = p0[2] + nz * dP;
          for (let j = 0; j < n; j++) {
            if (Math.min(Math.abs(j - idx), n - Math.abs(j - idx)) < 12) continue;
            const barJ = Math.max(barAllL[j] ?? 14, barAllR[j] ?? 14);
            const minClear = Math.max(22, barJ + 5.0);
            const dx = points[j][0] - ex;
            const dz = points[j][2] - ez;
            if (dx * dx + dz * dz < minClear * minClear) {
              hitOther = true;
              break;
            }
          }
          if (hitOther) break;
        }
        if (!hitOther) {
          if (curStart === null) curStart = sawHit ? Math.max(a, s + rampM * 0.5 + 4) : Math.max(a, s);
        } else {
          sawHit = true;
          if (curStart !== null) {
            const endS = Math.min(b, s - rampM * 0.5 - 4);
            if (endS - curStart >= 24) safeSpans.push([curStart, endS]);
            curStart = null;
          }
        }
      }
      if (curStart !== null && b - curStart >= 24) {
        safeSpans.push([curStart, b]);
      }
    }

    for (const [a, b] of safeSpans) {
      const s0 = round2(a);
      const s1 = round2(b);
      const maxBar = maxInRange(barArr, ds, s0 - rampM, s1 + rampM);
      const maxGrav = maxInRange(gravArr, ds, s0 - rampM, s1 + rampM);
      const minStart = round2(Math.max(maxBar + (emb.barMargin ?? 1.8), maxGrav > 0 ? maxGrav + 2.5 : 0));
      const dStart = Math.max(emb.dStart ?? 15, minStart);
      const dPeak = Math.max(emb.dPeak ?? dStart + 16, dStart + 14);
      const dEnd = Math.max(emb.dEnd ?? dPeak + 30, dPeak + 24);
      out.push({ ...emb, s0, s1, dStart, dPeak, dEnd });
    }
  }
  return out;
}
