"use strict";
/**
 * terrain-context.js - Contexto geométrico y muestreo de relieve del circuito procedural.
 * Responsabilidad Única (SRP):
 * - Calcular cotas de caja envolvente, anchos de pista, barreras, grava, peraltes y pianos por muestra.
 * - Evaluar elevaciones de terreno base, taludes (embankments) y zonas de escapatoria.
 * - Exponer funciones de consulta espacial usadas por los constructores de pista y props.
 */

/**
 * Construye el contexto geométrico compartido para todos los generadores del circuito procedural.
 * @param {any} trk Especificación hidratada del circuito.
 * @returns {any} Objeto de contexto con métricas y funciones de consulta espacial.
 */
function createProceduralTrackContext(trk) {
  const n = trk.points.length;
  let minX = Infinity,
    maxX = -Infinity,
    minY = Infinity,
    maxY = -Infinity,
    minZ = Infinity,
    maxZ = -Infinity;
  for (const p of trk.points) {
    const px = p[0];
    const py = p.length >= 3 ? p[1] : 0;
    const pz = p.length >= 3 ? p[2] : p[1];
    if (px < minX) minX = px;
    if (px > maxX) maxX = px;
    if (py < minY) minY = py;
    if (py > maxY) maxY = py;
    if (pz < minZ) minZ = pz;
    if (pz > maxZ) maxZ = pz;
  }

  // Terreno 3D continuo adaptado al relieve de la pista (elimina suelo plano y árboles flotantes)
  const sampleStride = Math.max(1, Math.floor(n / 320));
  const trackSamples = [];
  const defaultHw = Math.max(5.5, trk.hw || 6);
  const defaultBar =
    typeof trk.barrierOffset === "number" && trk.barrierOffset > defaultHw
      ? trk.barrierOffset
      : trk.barL && trk.barL[0] > defaultHw + 1.5
        ? trk.barL[0]
        : Math.max(9.4, defaultHw + 3.4);
  const srcRoadL =
    Array.isArray(trk.roadL) && trk.roadL.length === n ? trk.roadL : null;
  const srcRoadR =
    Array.isArray(trk.roadR) && trk.roadR.length === n ? trk.roadR : null;
  const srcBarL =
    Array.isArray(trk.barL) && trk.barL.length === n ? trk.barL : null;
  const srcBarR =
    Array.isArray(trk.barR) && trk.barR.length === n ? trk.barR : null;
  const srcGravL =
    Array.isArray(trk.gravL) && trk.gravL.length === n ? trk.gravL : null;
  const srcGravR =
    Array.isArray(trk.gravR) && trk.gravR.length === n ? trk.gravR : null;
  const srcOffL =
    Array.isArray(trk.offL) && trk.offL.length === n ? trk.offL : null;
  const srcOffR =
    Array.isArray(trk.offR) && trk.offR.length === n ? trk.offR : null;
  const srcStyleL =
    Array.isArray(trk.runoffStyleL) && trk.runoffStyleL.length === n
      ? trk.runoffStyleL
      : null;
  const srcStyleR =
    Array.isArray(trk.runoffStyleR) && trk.runoffStyleR.length === n
      ? trk.runoffStyleR
      : null;
  const srcBarStyleL =
    Array.isArray(trk.barrierStyleL) && trk.barrierStyleL.length === n
      ? trk.barrierStyleL
      : null;
  const srcBarStyleR =
    Array.isArray(trk.barrierStyleR) && trk.barrierStyleR.length === n
      ? trk.barrierStyleR
      : null;
  const srcBank =
    Array.isArray(trk.bank) && trk.bank.length === n ? trk.bank : null;
  const srcKerbL =
    Array.isArray(trk.kerbL) && trk.kerbL.length === n ? trk.kerbL : null;
  const srcKerbR =
    Array.isArray(trk.kerbR) && trk.kerbR.length === n ? trk.kerbR : null;

  const roadEdgeAt = (idx, side) => {
    const k = ((idx % n) + n) % n;
    if (side < 0) return srcRoadL ? srcRoadL[k] : defaultHw;
    return srcRoadR ? srcRoadR[k] : defaultHw;
  };
  const barEdgeAt = (idx, side) => {
    const k = ((idx % n) + n) % n;
    if (side < 0) return srcBarL ? srcBarL[k] : defaultBar;
    return srcBarR ? srcBarR[k] : defaultBar;
  };
  const gravEdgeAt = (idx, side) => {
    const k = ((idx % n) + n) % n;
    if (side < 0) return srcGravL ? srcGravL[k] : 0;
    return srcGravR ? srcGravR[k] : 0;
  };
  const runoffStyleAt = (idx, side) => {
    const k = ((idx % n) + n) % n;
    const arr = side < 0 ? srcStyleL : srcStyleR;
    if (arr) return arr[k];
    const g = gravEdgeAt(k, side);
    if (g > 0) return "gravel";
    const off = side < 0 ? (srcOffL ? srcOffL[k] : 6) : (srcOffR ? srcOffR[k] : 6);
    if (off === 2) return "grass";
    return "gravel";
  };
  const barrierStyleAt = (idx, side) => {
    const k = ((idx % n) + n) % n;
    const arr = side < 0 ? srcBarStyleL : srcBarStyleR;
    if (arr) return arr[k];
    const rEdge = roadEdgeAt(k, side);
    const bEdge = barEdgeAt(k, side);
    if (bEdge - rEdge > 11.0) return "tecpro";
    return "armco";
  };
  const bankAt = (idx) => {
    const k = ((idx % n) + n) % n;
    return srcBank ? srcBank[k] : 0;
  };
  const kerbAt = (idx, side) => {
    const k = ((idx % n) + n) % n;
    const arr = side < 0 ? srcKerbL : srcKerbR;
    return arr ? arr[k] : 1;
  };

  for (let i = 0; i < n; i += sampleStride) {
    const p = trk.points[i];
    let barMax = 0;
    let bankDrop = 0;
    const endK = Math.min(n, i + sampleStride);
    for (let k = i; k < endK; k++) {
      const bm = Math.max(barEdgeAt(k, -1), barEdgeAt(k, 1));
      if (bm > barMax) barMax = bm;
      const bd = Math.abs(bankAt(k)) * bm;
      if (bd > bankDrop) bankDrop = bd;
    }
    trackSamples.push(
      p[0],
      p.length >= 3 ? p[1] : 55,
      p.length >= 3 ? p[2] : p[1],
      barMax,
      bankDrop,
    );
  }
  const sampleCount = trackSamples.length / 5;
  const smoothstep01 = (a, b, x) => {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const naturalHillAt = (x, z) => {
    if (typeof trk.naturalH === "function") {
      const h = trk.naturalH(x, z);
      if (Number.isFinite(h)) return Math.max(-22, Math.min(28, h * 0.45));
    }
    return (
      8 * Math.sin(x * 0.0022) +
      10 * Math.cos(z * 0.0018) +
      3 * Math.sin((x + z) * 0.0065)
    );
  };
  // Taludes / montículos laterales configurables por tramo (ej. talud arbolado entre gradas)
  const embankmentList = [];
  if (Array.isArray(trk.embankments) && trk.embankments.length > 0) {
    const dsVal = trk.ds || 4;
    for (const emb of trk.embankments) {
      if (!emb || !Number.isFinite(emb.s0) || !Number.isFinite(emb.s1)) continue;
      const side = emb.side < 0 ? -1 : 1;
      const s0 = emb.s0;
      const s1 = emb.s1;
      const ramp = Math.max(8, emb.ramp || 28);
      const dStart = emb.dStart ?? 13;
      const dPeak = emb.dPeak ?? 30;
      const dEnd = emb.dEnd ?? 68;
      const peakSpan = Math.max(4, dPeak - dStart);
      const tailSpan = Math.max(8, dEnd - dPeak);
      const barMargin = emb.barMargin ?? 1.2;
      const height = emb.height ?? 6.5;
      const pts = [];
      let bMinX = Infinity,
        bMaxX = -Infinity,
        bMinZ = Infinity,
        bMaxZ = -Infinity,
        maxDEnd = dEnd;
      const stepS = Math.min(dsVal, 4);
      for (let s = s0 - ramp; s <= s1 + ramp; s += stepS) {
        const idx = ((Math.round(s / dsVal) % n) + n) % n;
        const p0 = trk.points[idx];
        const p1 = trk.points[(idx + 1) % n];
        const px = p0[0],
          pz = p0.length >= 3 ? p0[2] : p0[1];
        const tx = p1[0] - px;
        const tz = (p1.length >= 3 ? p1[2] : p1[1]) - pz;
        const tl = Math.hypot(tx, tz) || 1;
        // Normal lateral derecha (+Z en espacio de pista): (tz/tl, -tx/tl) o (-tz/tl, tx/tl)
        // En pista: lado derecho = (-tz/tl, tx/tl), lado izquierdo (side = -1) = (tz/tl, -tx/tl)
        const nx = (side < 0 ? tz : -tz) / tl;
        const nz = (side < 0 ? -tx : tx) / tl;
        const barD = Math.max(
          barEdgeAt(idx, side),
          barEdgeAt((idx + 1) % n, side),
          barEdgeAt((idx - 1 + n) % n, side),
        );
        const localDStart = Math.max(dStart, barD + barMargin);
        const localDPeak = localDStart + peakSpan;
        const localDEnd = localDPeak + tailSpan;
        if (localDEnd > maxDEnd) maxDEnd = localDEnd;
        pts.push(px, pz, nx, nz, s, localDStart, localDPeak, localDEnd);
        if (px < bMinX) bMinX = px;
        if (px > bMaxX) bMaxX = px;
        if (pz < bMinZ) bMinZ = pz;
        if (pz > bMaxZ) bMaxZ = pz;
      }
      const pad = maxDEnd + 10;
      embankmentList.push({
        pts,
        s0,
        s1,
        ramp,
        height,
        bMinX: bMinX - pad,
        bMaxX: bMaxX + pad,
        bMinZ: bMinZ - pad,
        bMaxZ: bMaxZ + pad,
      });
    }
  }
  const embankmentOffsetAt = (x, z) => {
    if (embankmentList.length === 0) return 0;
    let addY = 0;
    for (let e = 0; e < embankmentList.length; e++) {
      const emb = embankmentList[e];
      if (x < emb.bMinX || x > emb.bMaxX || z < emb.bMinZ || z > emb.bMaxZ) continue;
      const pts = emb.pts;
      let bestD2 = Infinity;
      let bestLat = 0;
      let bestS = 0;
      let bestDStart = 0;
      let bestDPeak = 0;
      let bestDEnd = 0;
      for (let i = 0; i < pts.length; i += 8) {
        const dx = x - pts[i];
        const dz = z - pts[i + 1];
        const d2 = dx * dx + dz * dz;
        if (d2 < bestD2) {
          bestD2 = d2;
          bestLat = dx * pts[i + 2] + dz * pts[i + 3];
          bestS = pts[i + 4];
          bestDStart = pts[i + 5];
          bestDPeak = pts[i + 6];
          bestDEnd = pts[i + 7];
        }
      }
      if (bestLat <= bestDStart || bestLat >= bestDEnd) continue;
      const wS =
        smoothstep01(emb.s0 - emb.ramp, emb.s0 + emb.ramp * 0.5, bestS) *
        (1 - smoothstep01(emb.s1 - emb.ramp * 0.5, emb.s1 + emb.ramp, bestS));
      if (wS <= 0.001) continue;
      const wD =
        bestLat <= bestDPeak
          ? smoothstep01(bestDStart, bestDPeak, bestLat)
          : 1 - smoothstep01(bestDPeak, bestDEnd, bestLat);
      const h = emb.height * wS * wD;
      if (h > addY) addY = h;
    }
    return addY;
  };
  // Muestras de corredores de escapatoria (escapeIslands) para hundir el terreno bajo el asfalto
  const escapeClearPts = [];
  if (Array.isArray(trk.escapeIslands)) {
    for (const isl of trk.escapeIslands) {
      const wps = isl && isl.escapeWaypoints;
      if (!Array.isArray(wps) || wps.length < 2) continue;
      const halfRW = (isl.roadWidth ?? 11.0) * 0.5;
      const clearR = halfRW + 14.0;
      for (let i = 0; i < wps.length - 1; i++) {
        const a = wps[i], b = wps[i + 1];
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
        const a = pwps[i], b = pwps[i + 1];
        for (let k = 0; k < 4; k++) {
          const t = k / 4;
          escapeClearPts.push(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, clearR);
        }
      }
      const lastP = pwps[pwps.length - 1];
      escapeClearPts.push(lastP[0], lastP[1], clearR);
    }
  }
  // Aplanar colinas y taludes bajo todas las gradas y edificios OSM (ninguna grada enterrada)
  const clearStands = [...(Array.isArray(trk.stands) ? trk.stands : [])];
  if (trk.stand && Number.isFinite(trk.stand.s0) && Number.isFinite(trk.stand.s1)) clearStands.push(trk.stand);
  const dsValClr = trk.ds || 4;
  for (const st of clearStands) {
    if (!st || !Number.isFinite(st.s0) || !Number.isFinite(st.s1)) continue;
    const stSide = st.side < 0 ? -1 : 1;
    const dMid = (Math.abs(st.d0 || 14) + Math.abs(st.d1 || (st.d0 || 14) + 18)) * 0.5;
    const rClear = Math.max(14, Math.abs((st.d1 || 32) - (st.d0 || 14)) * 0.65 + 10);
    for (let s = st.s0 - 6; s <= st.s1 + 6; s += 10) {
      const idx = ((Math.round(s / dsValClr) % n) + n) % n;
      const p0 = trk.points[idx], p1 = trk.points[(idx + 1) % n];
      const tx = p1[0] - p0[0], tz = (p1.length >= 3 ? p1[2] : p1[1]) - (p0.length >= 3 ? p0[2] : p0[1]);
      const tl = Math.hypot(tx, tz) || 1;
      const nx = (stSide < 0 ? tz : -tz) / tl, nz = (stSide < 0 ? -tx : tx) / tl;
      escapeClearPts.push(p0[0] + nx * dMid, (p0.length >= 3 ? p0[2] : p0[1]) + nz * dMid, rClear);
    }
  }
  for (const b of trk.osmBuildings || []) {
    if (!b || !Number.isFinite(b.cx) || !Number.isFinite(b.cz)) continue;
    escapeClearPts.push(b.cx, b.cz, Math.max(12, Math.hypot(b.length || 12, b.width || 10) * 0.55 + 6));
  }
  const tGrid = trk.terrainGrid && Array.isArray(trk.terrainGrid.y) && trk.terrainGrid.w > 1 ? trk.terrainGrid : null;
  const sampleBakedDem = (x, z) => {
    if (!tGrid) return NaN;
    const fx = (x - tGrid.x0) / tGrid.cell, fz = (z - tGrid.z0) / tGrid.cell;
    const ix = Math.floor(fx), iz = Math.floor(fz);
    if (ix < 0 || iz < 0 || ix >= tGrid.w - 1 || iz >= tGrid.h - 1) return NaN;
    const tx = fx - ix, tz = fz - iz, g = tGrid.y, o = iz * tGrid.w + ix;
    return (g[o] * (1 - tx) + g[o + 1] * tx) * (1 - tz) + (g[o + tGrid.w] * (1 - tx) + g[o + tGrid.w + 1] * tx) * tz;
  };
  const sampleBaseTerrain = (x, z) => {
    let bestD2 = Infinity;
    let bestY = minY;
    let bestBar = defaultBar;
    let bestBankDrop = 0;
    let wSum = 0;
    let ySum = 0;
    for (let k = 0; k < sampleCount; k++) {
      const o = k * 5;
      const dx = x - trackSamples[o];
      const dz = z - trackSamples[o + 2];
      const d2 = dx * dx + dz * dz;
      const sy = trackSamples[o + 1];
      if (d2 < bestD2) {
        bestD2 = d2;
        bestY = sy;
        bestBar = trackSamples[o + 3];
        bestBankDrop = trackSamples[o + 4];
      }
      const w = 1 / (d2 + 2500);
      wSum += w;
      ySum += sy * w;
    }
    const dist = Math.sqrt(bestD2);
    const yWeighted = wSum > 0 ? ySum / wSum : bestY;
    const farBlend = smoothstep01(Math.max(45, bestBar + 18), 180, dist);
    const baseY = bestY + (yWeighted - bestY) * farBlend;
    // Bajo la calzada y escapatorias peraltadas/en compresión (ej. Eau Rouge) se hunde
    // teniendo en cuenta el desnivel del peralte para que ningún triángulo verde atraviese el asfalto.
    let effDist = dist;
    let inCorridor = false;
    for (let e = 0; e < escapeClearPts.length; e += 3) {
      const ed = Math.hypot(x - escapeClearPts[e], z - escapeClearPts[e + 1]);
      if (ed < escapeClearPts[e + 2]) {
        inCorridor = true;
        const mapped = Math.max(0, ed - 6.0);
        if (mapped < effDist) effDist = mapped;
      }
    }
    const clearEdge = Math.max(14, bestBar + 6);
    const demY = sampleBakedDem(x, z);
    const hasDem = Number.isFinite(demY);
    const deepClear = hasDem
      ? Math.max(inCorridor ? 0.2 : 0.45, bestBankDrop + 0.35)
      : Math.max(inCorridor ? 2.6 : 1.45, bestBankDrop + 1.15);
    const roadClearance =
      deepClear * (1 - smoothstep01(clearEdge, clearEdge + 22, effDist)) + 0.08;
    const hillBlend = smoothstep01(clearEdge + 18, clearEdge + 135, effDist);
    const roadCap = baseY - roadClearance;
    const capBlend = inCorridor ? 0 : 1 - smoothstep01(clearEdge, clearEdge + 26, effDist);
    const outY = hasDem
      ? Math.min(demY - (inCorridor ? 0.12 : roadClearance * 0.35), demY * (1 - capBlend) + Math.min(demY, roadCap) * capBlend)
      : roadCap + naturalHillAt(x, z) * hillBlend;
    return { y: outY, dist, barMax: bestBar, embMask: inCorridor ? smoothstep01(4, 16, effDist) : 1 };
  };
  const sampleTerrain = (x, z) => {
    const base = sampleBaseTerrain(x, z);
    return {
      y: base.y + embankmentOffsetAt(x, z) * base.embMask,
      dist: base.dist,
      barMax: base.barMax,
    };
  };

  const railOffset =
    typeof trk.barrierOffset === "number" && trk.barrierOffset > (trk.hw || 6)
      ? trk.barrierOffset
      : trk.barL && trk.barL[0] > (trk.hw || 6) + 1.5
        ? trk.barL[0]
        : Math.max(9.4, (trk.hw || 6) + 3.4);
  const pit = trk.pit;
  const pitTrk =
    typeof TRK !== "undefined" && TRK && TRK.L > 0 ? TRK : trk;
  const trackLength =
    (pitTrk && pitTrk.L > 0 ? pitTrk.L : 0) ||
    (trk.N && trk.ds ? trk.N * trk.ds : 0) ||
    (Array.isArray(trk.points) && trk.ds ? trk.points.length * trk.ds : 0);
  const hasPitLane =
    pit &&
    trackLength > 0 &&
    Number.isFinite(pit.entryS) &&
    Number.isFinite(pit.exitS) &&
    Number.isFinite(pit.laneS0) &&
    Number.isFinite(pit.laneS1);
  const pitSide = pit && pit.side < 0 ? -1 : 1;
  const wallD = hasPitLane ? pit.wallD || 8 : 0;
  const wrapDistance = (from, to) => {
    const distance = (to - from) % trackLength;
    return distance < 0 ? distance + trackLength : distance;
  };
  const pitLaneSpan = hasPitLane
    ? wrapDistance(pit.entryS, pit.exitS)
    : 0;
  const isInPitSpan = (s) =>
    hasPitLane && wrapDistance(pit.entryS, s) <= pitLaneSpan;

  const barOffsetSmoothAt = (s, side) => {
    const dsVal = trk.ds || 4;
    const f = (((s / dsVal) % n) + n) % n;
    const i0 = Math.floor(f);
    const i1 = (i0 + 1) % n;
    const t = f - i0;
    return barEdgeAt(i0, side) * (1 - t) + barEdgeAt(i1, side) * t;
  };
  const pitOuterLimitAt = (s) => {
    if (typeof PitSystem === "undefined") return (pit && pit.outerD) || wallD + 12;
    const query = PitSystem.query(s, 0, pitTrk);
    return query.active ? query.outerLimit : (pit && pit.outerD) || wallD + 12;
  };
  const railDistanceAt = (s, side) => {
    const baseOffset = barOffsetSmoothAt(s, side);
    if (!hasPitLane || side !== pitSide) return baseOffset;
    const progress = wrapDistance(pit.entryS, s);
    if (progress <= pitLaneSpan) return Math.max(baseOffset, pitOuterLimitAt(s) + 1.5);

    const transition = 24;
    const endDistance = pitOuterLimitAt(pit.exitS) + 1.5;
    const afterExit = progress - pitLaneSpan;
    if (afterExit <= transition) {
      return endDistance + (baseOffset - endDistance) * (afterExit / transition);
    }

    const beforeEntry = trackLength - progress;
    if (beforeEntry <= transition) {
      const entryDistance = wallD + 1.5;
      return entryDistance + (baseOffset - entryDistance) * (beforeEntry / transition);
    }
    return baseOffset;
  };

  return {
    trk,
    n,
    minX,
    maxX,
    minY,
    maxY,
    minZ,
    maxZ,
    defaultHw,
    defaultBar,
    railOffset,
    pit,
    pitTrk,
    trackLength,
    hasPitLane,
    pitSide,
    wallD,
    wrapDistance,
    pitLaneSpan,
    isInPitSpan,
    roadEdgeAt,
    barEdgeAt,
    gravEdgeAt,
    runoffStyleAt,
    barrierStyleAt,
    bankAt,
    kerbAt,
    sampleBaseTerrain,
    sampleTerrain,
    barOffsetSmoothAt,
    railDistanceAt,
  };
}
