"use strict";
/*
 * engine/procedural-track/grid-and-pit.js
 * Línea de meta ajedrezada, cajones FIA de parrilla y carril completo de boxes.
 */

function buildProceduralStartGrid(trk, set) {
  if (
    !trk ||
    typeof trackPos !== "function" ||
    typeof MeshBuilder === "undefined"
  ) {
    return;
  }
  const pitTrk = typeof TRK !== "undefined" && TRK && TRK.L > 0 ? TRK : trk;
  const length =
    (pitTrk && pitTrk.L > 0 ? pitTrk.L : 0) ||
    (trk.N && trk.ds ? trk.N * trk.ds : 0) ||
    (Array.isArray(trk.points) && trk.ds ? trk.points.length * trk.ds : 0);
  if (length <= 0) return;

  const startS = Number.isFinite(trk.startS) ? trk.startS : 0;
  const startIdx =
    Array.isArray(trk.points) && trk.ds
      ? ((Math.round(startS / trk.ds) % trk.points.length) + trk.points.length) %
        trk.points.length
      : 0;
  const halfRoadL =
    Array.isArray(trk.roadL) && Number.isFinite(trk.roadL[startIdx])
      ? trk.roadL[startIdx]
      : Math.max(5.5, trk.hw || 6);
  const halfRoadR =
    Array.isArray(trk.roadR) && Number.isFinite(trk.roadR[startIdx])
      ? trk.roadR[startIdx]
      : Math.max(5.5, trk.hw || 6);
  const halfRoad = Math.max(halfRoadL, halfRoadR);
  const gridMb = new MeshBuilder(4096);
  const pA = new Float64Array(5);
  const pB = new Float64Array(5);
  const pC = new Float64Array(5);
  const pD = new Float64Array(5);
  const addPaintQuad = (s0, s1, d0, d1, lift, col) => {
    const lo = Math.min(d0, d1);
    const hi = Math.max(d0, d1);
    trackPos(s0, lo, pA);
    trackPos(s1, lo, pB);
    trackPos(s1, hi, pC);
    trackPos(s0, hi, pD);
    // d aumenta hacia +n = (-tz, +tx); (pD - pA) × (pB - pA) = (+n) × (+u) = +Y
    gridMb.mat(5).color(col[0], col[1], col[2]);
    gridMb.quad(
      pA[0], pA[1] + lift, pA[2],
      pD[0], pD[1] + lift, pD[2],
      pC[0], pC[1] + lift, pC[2],
      pB[0], pB[1] + lift, pB[2],
    );
  };

  // Línea de salida/meta ajedrezada (2 filas × 16 cuadros), 6 m por delante de la pole
  const finishS = (((startS + 6.0) % length) + length) % length;
  const cols = 16;
  const cellW = (halfRoad * 2 - 0.5) / cols;
  for (let row = 0; row < 2; row++) {
    const s0 = finishS - 0.8 + row * 0.8;
    const s1 = s0 + 0.8;
    for (let c = 0; c < cols; c++) {
      const d0 = -(halfRoad - 0.25) + c * cellW;
      const d1 = d0 + cellW;
      const white = (row + c) % 2 === 0;
      addPaintQuad(
        s0,
        s1,
        d0,
        d1,
        0.075,
        white ? [0.94, 0.94, 0.92] : [0.06, 0.06, 0.07],
      );
    }
  }

  // 20 cajones FIA escalonados de la parrilla de salida (coinciden con gridSlotPose)
  const poleD = trk.startD || 0;
  const poleSign = poleD < -0.1 ? -1 : 1;
  const laneOff =
    Math.abs(poleD) > 0.8
      ? Math.abs(poleD)
      : Math.min(3.2, (trk.hw || 6) * 0.45);
  const whitePaint = [0.94, 0.94, 0.92];
  const boxHalfW = 1.25;
  const lineW = 0.16;
  for (let slot = 0; slot < 20; slot++) {
    const slotS = (((startS - 0.5 - slot * 8.0) % length) + length) % length;
    const slotD = (slot % 2 === 0 ? poleSign : -poleSign) * laneOff;
    // Barra frontal transversal
    addPaintQuad(
      slotS + 2.25,
      slotS + 2.50,
      slotD - boxHalfW,
      slotD + boxHalfW,
      0.075,
      whitePaint,
    );
    // Guías laterales izquierda y derecha en forma de U
    addPaintQuad(
      slotS + 0.85,
      slotS + 2.50,
      slotD - boxHalfW,
      slotD - boxHalfW + lineW,
      0.075,
      whitePaint,
    );
    addPaintQuad(
      slotS + 0.85,
      slotS + 2.50,
      slotD + boxHalfW - lineW,
      slotD + boxHalfW,
      0.075,
      whitePaint,
    );
  }

  if (gridMb.ni > 0) set.add(gridMb.upload(), 0, 5);
}

function buildProceduralPitLane(trk, set) {
  const pit = trk && trk.pit;
  if (
    !pit ||
    !Number.isFinite(pit.entryS) ||
    !Number.isFinite(pit.laneS0) ||
    !Number.isFinite(pit.laneS1) ||
    !Number.isFinite(pit.exitS) ||
    typeof trackPos !== "function" ||
    typeof MeshBuilder === "undefined"
  ) {
    return;
  }

  const pitTrk =
    typeof TRK !== "undefined" && TRK && TRK.L > 0 ? TRK : trk;
  const length =
    (pitTrk && pitTrk.L > 0 ? pitTrk.L : 0) ||
    (trk.N && trk.ds ? trk.N * trk.ds : 0) ||
    (Array.isArray(trk.points) && trk.ds ? trk.points.length * trk.ds : 0);
  if (length <= 0) return;
  const span = (start, end) => {
    const distance = (end - start) % length;
    return distance < 0 ? distance + length : distance;
  };
  const laneSpan = span(pit.entryS, pit.exitS);
  const entryToLane = span(pit.entryS, pit.laneS0);
  const entryToWallEnd = span(pit.entryS, pit.laneS1);
  if (
    laneSpan <= 0 ||
    entryToLane <= 0 ||
    entryToWallEnd <= entryToLane ||
    entryToWallEnd >= laneSpan
  ) {
    return;
  }

  const side = pit.side < 0 ? -1 : 1;
  const roadEdge = Math.max(5.5, trk.hw || 6);
  const wallD = pit.wallD || 8;
  const outerD = pit.outerD || wallD + 12;
  const innerAt = (s) => {
    const progress = span(pit.entryS, s);
    if (progress <= entryToLane) {
      const t = progress / entryToLane;
      return roadEdge + (wallD - roadEdge) * t;
    }
    if (progress <= entryToWallEnd) return wallD;
    const exitSpan = laneSpan - entryToWallEnd;
    const t = (progress - entryToWallEnd) / exitSpan;
    return wallD + (roadEdge - wallD) * t;
  };
  const outerAt = (s) => {
    if (typeof PitSystem !== "undefined") {
      const query = PitSystem.query(s, 0, pitTrk);
      if (query.active) return Math.max(innerAt(s) + 0.5, query.outerLimit);
    }
    return Math.max(innerAt(s) + 0.5, outerD);
  };

  const lane = new MeshBuilder();
  const markings = new MeshBuilder();
  const a = new Float64Array(5);
  const b = new Float64Array(5);
  const c = new Float64Array(5);
  const d = new Float64Array(5);
  const drawStrip = (
    builder,
    s0,
    s1,
    inner0,
    outer0,
    inner1,
    outer1,
    lift,
  ) => {
    trackPos(s0, side * inner0, a);
    trackPos(s1, side * inner1, b);
    trackPos(s1, side * outer1, c);
    trackPos(s0, side * outer0, d);
    if (side < 0) {
      builder.quad(
        a[0], a[1] + lift, a[2],
        b[0], b[1] + lift, b[2],
        c[0], c[1] + lift, c[2],
        d[0], d[1] + lift, d[2],
      );
    } else {
      builder.quad(
        d[0], d[1] + lift, d[2],
        c[0], c[1] + lift, c[2],
        b[0], b[1] + lift, b[2],
        a[0], a[1] + lift, a[2],
      );
    }
  };

  const sampleStep = 6;
  const sampleCount = Math.ceil(laneSpan / sampleStep);
  for (let i = 0; i < sampleCount; i++) {
    const progress0 = (laneSpan * i) / sampleCount;
    const progress1 = (laneSpan * (i + 1)) / sampleCount;
    const s0 = pit.entryS + progress0;
    const s1 = pit.entryS + progress1;
    const inner0 = innerAt(s0);
    const inner1 = innerAt(s1);
    const outer0 = outerAt(s0);
    const outer1 = outerAt(s1);

    lane.mat(5).color(0.16, 0.17, 0.18);
    drawStrip(lane, s0, s1, inner0, outer0, inner1, outer1, 0.06);

    markings.mat(5).color(0.88, 0.88, 0.82);
    drawStrip(
      markings,
      s0,
      s1,
      inner0 + 0.12,
      Math.min(inner0 + 0.3, outer0 - 0.2),
      inner1 + 0.12,
      Math.min(inner1 + 0.3, outer1 - 0.2),
      0.09,
    );
    drawStrip(
      markings,
      s0,
      s1,
      Math.max(inner0 + 0.2, outer0 - 0.3),
      outer0 - 0.12,
      Math.max(inner1 + 0.2, outer1 - 0.3),
      outer1 - 0.12,
      0.09,
    );
  }

  if (Number.isFinite(pit.commitS)) {
    const commitProgress = span(pit.entryS, pit.commitS);
    if (commitProgress <= laneSpan) {
      const stripeHalfLength = 0.18;
      const s0 = pit.commitS - stripeHalfLength;
      const s1 = pit.commitS + stripeHalfLength;
      markings.mat(5).color(0.95, 0.48, 0.06);
      drawStrip(
        markings,
        s0,
        s1,
        innerAt(s0),
        outerAt(s0),
        innerAt(s1),
        outerAt(s1),
        0.1,
      );
    }
  }

  if (lane.ni > 0) set.add(lane.upload(), 0, 5);
  if (markings.ni > 0) set.add(markings.upload(), 0, 5);

  const wallSpan = span(pit.laneS0, pit.laneS1);
  const wallSteps = Math.max(2, Math.ceil(wallSpan / sampleStep));
  const wallPath = [];
  const wallPosition = new Float64Array(5);
  for (let i = 0; i <= wallSteps; i++) {
    const s = pit.laneS0 + (wallSpan * i) / wallSteps;
    trackPos(s, side * (wallD - 0.18), wallPosition);
    wallPath.push([
      wallPosition[0],
      wallPosition[1] + 0.45,
      wallPosition[2],
    ]);
  }
  const wall = new MeshBuilder();
  wall
    .mat(5)
    .color(0.48, 0.5, 0.52)
    .sweep(
      wallPath,
      [
        [-0.32, -0.45],
        [0.32, -0.45],
        [0.32, 0.45],
        [-0.32, 0.45],
      ],
      { closedProfile: true },
    );
  if (wall.ni > 0) set.add(wall.upload(), 0, 5);
}
