"use strict";
/**
 * engine/procedural-track/track-props-fences.js
 * Generación procedural 3D de vallas de seguridad FIA (catch-fences) y vallas publicitarias de borde de pista.
 *
 * Responsabilidad Única (SRP):
 * - Construir mallas 3D de catch-fences metálicas con voladizo inclinado FIA y muro base opcional.
 * - Colocar marcos y paneles publicitarios texturizados detrás de los guardarraíles.
 */

/**
 * Genera vallas metálicas de seguridad FIA (catch-fencing) sobre los muros del circuito.
 * @param {object} ctx - Contexto de circuito procedural (trk, n, railDistanceAt, roadEdgeAt, barEdgeAt).
 * @param {object} set - MeshSet destino donde subir la geometría.
 * @returns {void}
 */
function buildProceduralCatchFences(ctx, set) {
  const { trk, n, railDistanceAt, roadEdgeAt, barEdgeAt } = ctx;
  if (
    !trk ||
    !Array.isArray(trk.catchFences) ||
    trk.catchFences.length === 0 ||
    typeof trackPos !== "function" ||
    typeof MeshBuilder === "undefined"
  ) {
    return;
  }
  const catalog =
    typeof window !== "undefined" && Array.isArray(window.FENCE_MODELS)
      ? window.FENCE_MODELS
      : [];
  const dsVal = trk.ds || 4;
  const mb = new MeshBuilder(4096);
  const posA = new Float64Array(5);
  const posB = new Float64Array(5);
  const offsetAt = (f, sVal, side) => {
    if (Number.isFinite(f.d)) return f.d;
    if (Number.isFinite(f.useRoadMargin) && typeof roadEdgeAt === "function") {
      const idx = ((Math.round(sVal / dsVal) % n) + n) % n;
      const rD = roadEdgeAt(idx, side) + f.useRoadMargin;
      const bD = typeof barEdgeAt === "function" ? barEdgeAt(idx, side) : rD;
      return Math.min(bD, rD);
    }
    return railDistanceAt(sVal, side);
  };

  for (const f of trk.catchFences) {
    if (!f || !Number.isFinite(f.s0) || !Number.isFinite(f.s1)) continue;
    const model = catalog.find((m) => m && m.id === (f.model || "fia_catch_fence"));
    const p = (model && model.params) || {};
    const side = f.side < 0 ? -1 : 1;
    const baseH = p.baseHeight || 1.1;
    const fenceH = p.fenceHeight || 3.1;
    const step = Math.max(3, p.postStep || 5.0);
    const pRad = p.postRadius || 0.05;
    const cableCount = p.cableCount || 5;
    const postCol = p.postColor || [0.42, 0.45, 0.48];
    const cabCol = p.cableColor || [0.62, 0.65, 0.68];

    const span = Math.max(step, f.s1 - f.s0);
    const count = Math.ceil(span / step);
    const wallPts = f.withWall ? [] : null;
    for (let i = 0; i < count; i++) {
      const sA = f.s0 + (span * i) / count;
      const sB = f.s0 + (span * (i + 1)) / count;
      const offA = offsetAt(f, sA, side);
      const offB = offsetAt(f, sB, side);
      trackPos(sA, side * offA, posA);
      trackPos(sB, side * offB, posB);
      if (wallPts) {
        if (i === 0) wallPts.push([posA[0], posA[1], posA[2]]);
        wallPts.push([posB[0], posB[1], posB[2]]);
      }

      const inAx = posA[4] * side,
        inAz = -posA[3] * side;
      const inBx = posB[4] * side,
        inBz = -posB[3] * side;
      const topAy = posA[1] + baseH + fenceH;
      const topBy = posB[1] + baseH + fenceH;
      const cantLen = 0.72;
      const cantY = 0.55;

      mb.mat(5).color(postCol[0], postCol[1], postCol[2]);
      mb.cyl(posA[0], posA[1] + baseH, posA[2], pRad, topAy, pRad * 0.85, 5, false, true);
      mb.tube(
        [
          [posA[0], topAy, posA[2]],
          [posA[0] + inAx * cantLen, topAy + cantY, posA[2] + inAz * cantLen],
        ],
        pRad * 0.8,
        4,
      );

      mb.mat(5).color(cabCol[0], cabCol[1], cabCol[2]);
      for (let c = 1; c <= cableCount; c++) {
        const yOff = baseH + (fenceH * c) / cableCount;
        mb.tube(
          [
            [posA[0], posA[1] + yOff, posA[2]],
            [posB[0], posB[1] + yOff, posB[2]],
          ],
          0.028,
          4,
        );
      }
      mb.tube(
        [
          [posA[0] + inAx * cantLen, topAy + cantY, posA[2] + inAz * cantLen],
          [posB[0] + inBx * cantLen, topBy + cantY, posB[2] + inBz * cantLen],
        ],
        0.03,
        4,
      );
      for (let sub = 1; sub <= 2; sub++) {
        const ft = sub / 3;
        const mx = posA[0] + (posB[0] - posA[0]) * ft;
        const my = posA[1] + (posB[1] - posA[1]) * ft;
        const mz = posA[2] + (posB[2] - posA[2]) * ft;
        mb.cyl(mx, my + baseH, mz, 0.016, my + baseH + fenceH, 0.016, 4, false, false);
      }
    }
    if (wallPts && wallPts.length >= 2) {
      mb.mat(5, 228, 0, 0).color(0.86, 0.86, 0.84).sweep(
        wallPts,
        [[-0.22, 0.0], [0.22, 0.0], [0.20, baseH], [-0.20, baseH]],
        { closedProfile: true },
      );
    }
  }

  if (mb.ni > 0 && set) set.add(mb.upload(), 0, 5);
}

/**
 * Genera vallas publicitarias bajas al borde de pista/muro con paneles texturizados.
 * @param {object} ctx - Contexto de circuito procedural (trk, railDistanceAt).
 * @param {object} set - MeshSet destino.
 * @returns {void}
 */
function buildProceduralBillboards(ctx, set) {
  const { trk, railDistanceAt } = ctx;
  if (
    !trk ||
    !Array.isArray(trk.billboards) ||
    trk.billboards.length === 0 ||
    typeof trackPos !== "function" ||
    typeof MeshBuilder === "undefined"
  ) {
    return;
  }
  const catalog =
    typeof window !== "undefined" && Array.isArray(window.SIGNAGE_MODELS)
      ? window.SIGNAGE_MODELS
      : [];
  const mb = new MeshBuilder(2048);
  const pos = new Float64Array(5);
  const texturedBoards = [];

  for (let bIdx = 0; bIdx < trk.billboards.length; bIdx++) {
    const bb = trk.billboards[bIdx];
    if (!bb || !Number.isFinite(bb.s)) continue;
    const model = catalog.find((m) => m && m.id === (bb.model || "trackside_billboard"));
    const p = (model && model.params) || {};
    const side = bb.side < 0 ? -1 : 1;
    const halfL = (bb.length || p.length || 12.0) * 0.5;
    const y0 = Math.max(0.55, p.bottomHeight || 0.55);
    const y1 = Math.max(y0 + 1.15, p.topHeight || 1.75);
    const halfT = (p.thickness || 0.14) * 0.5;
    const frameCol = [0.14, 0.16, 0.19];

    const off = railDistanceAt(bb.s, side) + 0.55;
    trackPos(bb.s, side * off, pos);
    if (typeof _addOrientedPrism === "function") {
      _addOrientedPrism(mb, pos[0], pos[1], pos[2], pos[3], pos[4], halfL, halfT, y0, y1, frameCol);
    }
    texturedBoards.push({
      cx: pos[0],
      cy: pos[1],
      cz: pos[2],
      tx: pos[3],
      tz: pos[4],
      side,
      halfL,
      halfT,
      y0,
      y1,
      slot: bb.bannerSlot != null ? bb.bannerSlot : bIdx,
    });
  }

  if (mb.ni > 0 && set) set.add(mb.upload(), 0, 5);
  if (texturedBoards.length > 0 && typeof buildProceduralTexturedBillboards === "function") {
    buildProceduralTexturedBillboards(texturedBoards, set, trk.signageBoards);
  }
}
