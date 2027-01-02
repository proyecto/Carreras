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
  const wallEndS = Number.isFinite(pit.wallEndS) ? pit.wallEndS : pit.laneS1;
  const laneSpan = span(pit.entryS, pit.exitS);
  const entryToLane = span(pit.entryS, pit.laneS0);
  const entryToWallEnd = span(pit.entryS, wallEndS);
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
  const entryTaper = Math.min(entryToLane, 70);
  const exitSpan = laneSpan - entryToWallEnd;
  const exitTaper = Math.min(exitSpan, 75);
  const innerAt = (s) => {
    const progress = span(pit.entryS, s);
    if (progress <= entryTaper) {
      const t = progress / Math.max(1, entryTaper);
      return roadEdge + (wallD - roadEdge) * t;
    }
    if (progress <= entryToWallEnd) return wallD;
    const exitProgress = progress - entryToWallEnd;
    if (exitProgress < exitSpan - exitTaper) return wallD;
    const t = (exitProgress - (exitSpan - exitTaper)) / Math.max(1, exitTaper);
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

  const hasWorldEntry =
    Array.isArray(pit.entryWaypoints) && pit.entryWaypoints.length >= 2;
  const hasWorldExit =
    Array.isArray(pit.exitWaypoints) && pit.exitWaypoints.length >= 2;
  const stripStartS = hasWorldEntry ? pit.laneS0 : pit.entryS;
  const stripEndS = hasWorldExit ? pit.laneS1 : pit.exitS;
  const stripEndSpan = span(stripStartS, stripEndS);
  const sampleStep = 6;
  const sampleCount = Math.max(2, Math.ceil(stripEndSpan / sampleStep));
  for (let i = 0; i < sampleCount; i++) {
    const progress0 = (stripEndSpan * i) / sampleCount;
    const progress1 = (stripEndSpan * (i + 1)) / sampleCount;
    const s0 = stripStartS + progress0;
    const s1 = stripStartS + progress1;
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

    // Franja roja FIA junto al pit wall + línea roja divisoria entre Fast Lane y Working Lane (zona de parada)
    if (outer0 - inner0 >= 8.0 && outer1 - inner1 >= 8.0) {
      const work0 = (inner0 + outer0) * 0.5 + 0.8;
      const work1 = (inner1 + outer1) * 0.5 + 0.8;
      markings.mat(5).color(0.84, 0.14, 0.12);
      drawStrip(markings, s0, s1, inner0 + 0.32, inner0 + 1.45, inner1 + 0.32, inner1 + 1.45, 0.092);
      drawStrip(markings, s0, s1, work0 - 0.18, work0 + 0.18, work1 - 0.18, work1 + 0.18, 0.095);
      markings.mat(5).color(0.90, 0.90, 0.86);
      drawStrip(markings, s0, s1, inner0 + 1.46, inner0 + 1.66, inner1 + 1.46, inner1 + 1.66, 0.094);
    }
  }

  if (!hasWorldEntry && Number.isFinite(pit.commitS)) {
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

  if (Number.isFinite(pit.boxS)) {
    const bD = Number.isFinite(pit.boxD) ? pit.boxD : (wallD + outerD) * 0.5 + 2.5;
    // Cajón luminoso del box del jugador + señal aérea (piruleta FIA visible desde lejos)
    markings.mat(6).color(1.0, 0.82, 0.08);
    drawStrip(markings, pit.boxS - 3.6, pit.boxS + 3.6, bD - 1.5, bD - 1.28, bD - 1.5, bD - 1.28, 0.11);
    drawStrip(markings, pit.boxS - 3.6, pit.boxS + 3.6, bD + 1.28, bD + 1.5, bD + 1.28, bD + 1.5, 0.11);
    drawStrip(markings, pit.boxS + 3.3, pit.boxS + 3.6, bD - 1.5, bD + 1.5, bD - 1.5, bD + 1.5, 0.11);
    const boxP = new Float64Array(5);
    trackPos(pit.boxS + 3.8, side * (bD + 1.8), boxP);
    markings.mat(5).color(0.22, 0.24, 0.28);
    markings.cyl(boxP[0], boxP[1], boxP[2], 0.06, boxP[1] + 3.2, 0.05, 6, true, true);
    markings.mat(6).color(1.0, 0.16, 0.10);
    markings.box(boxP[0], boxP[1] + 2.75, boxP[2], 0.35, 0.72, 0.72);
  }

  if (lane.ni > 0) set.add(lane.upload(), 0, 5);
  if (markings.ni > 0) set.add(markings.upload(), 0, 5);
  if (typeof buildWorldPitEntry === "function") {
    buildWorldPitEntry(pit, set, {
      trackPos,
      hfAt: typeof hfAt === "function" ? hfAt : null,
    });
  }
  if (hasWorldExit && typeof buildWorldPitExit === "function") {
    buildWorldPitExit(pit, set, {
      trackPos,
      hfAt: typeof hfAt === "function" ? hfAt : null,
    });
  }
  if (Array.isArray(trk.auxiliaryRoads) && typeof renderWorldPitCorridor === "function") {
    const auxCtx = { trackPos, hfAt: typeof hfAt === "function" ? hfAt : null };
    for (const road of trk.auxiliaryRoads) {
      if (road && Array.isArray(road.waypoints) && road.waypoints.length >= 2) {
        renderWorldPitCorridor(road.waypoints, road.side < 0 ? -1 : 1, road.halfWidth || 4.2, set, auxCtx);
      }
    }
  }

  const commitGap = Number.isFinite(pit.commitS) ? span(pit.entryS, pit.commitS) : 0;
  const wallStartS = Number.isFinite(pit.wallStartS)
    ? pit.wallStartS
    : Number.isFinite(pit.commitS) && commitGap >= 45
      ? pit.commitS
      : pit.laneS0;
  const entryWallSpan = span(wallStartS, pit.laneS0);
  const wallSpan = span(pit.laneS0, wallEndS);
  const totalWallSpan = span(wallStartS, wallEndS);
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
  const wc = Array.isArray(pit.wallColor) && pit.wallColor.length === 3 ? pit.wallColor : [0.42, 0.45, 0.49];
  wall
    .mat(5)
    .color(wc[0], wc[1], wc[2])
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

  // Barrera TecPro divisoria de entrada a boxes (wallStartS..laneS0) solo si no existe corredor 3D entryWaypoints
  if (!hasWorldEntry && entryWallSpan > 2 && entryWallSpan < totalWallSpan) {
    const blockLen = 6.0;
    const nBlocks = Math.max(1, Math.ceil(entryWallSpan / blockLen));
    const tecP = new Float64Array(5);
    for (let b = 0; b < nBlocks; b++) {
      const s0 = wallStartS + (entryWallSpan * b) / nBlocks;
      const s1 = wallStartS + (entryWallSpan * (b + 1)) / nBlocks;
      const segs = Math.max(2, Math.ceil((s1 - s0) / 3.0));
      const bPath = [];
      for (let k = 0; k <= segs; k++) {
        trackPos(s0 + ((s1 - s0) * k) / segs, side * (wallD - 0.18), tecP);
        bPath.push([tecP[0], tecP[1] + 0.48, tecP[2]]);
      }
      if (b % 2 === 0) wall.mat(5).color(0.84, 0.14, 0.12);
      else wall.mat(5).color(0.94, 0.62, 0.08);
      wall.sweep(
        bPath,
        [
          [-0.42, -0.48],
          [0.42, -0.48],
          [0.38, 0.48],
          [-0.38, 0.48],
        ],
        { closedProfile: true },
      );
    }
  }

  // Valla FIA 3D sobre el muro divisorio (desde laneS0 si hay entryWaypoints 3D, o desde wallStartS)
  const pwP0 = new Float64Array(5);
  const pwP1 = new Float64Array(5);
  const fenceStartS = hasWorldEntry ? pit.laneS0 : wallStartS;
  const fenceSpan = hasWorldEntry ? wallSpan : totalWallSpan;
  const fenceStep = 8;
  const nFence = Math.max(2, Math.floor(fenceSpan / fenceStep));
  const railPathLow = [];
  const railPathMid = [];
  const railPathTop = [];
  for (let i = 0; i <= nFence; i++) {
    const sCur = fenceStartS + (fenceSpan * i) / nFence;
    trackPos(sCur, side * (wallD - 0.18), pwP0);
    // Poste vertical metálico sobre la coronación del muro (y + 0.90 .. y + 2.30)
    wall.mat(5).color(0.58, 0.61, 0.66);
    wall.cyl(pwP0[0], pwP0[1] + 0.90, pwP0[2], 0.048, pwP0[1] + 2.32, 0.042, 6, true, true);
    railPathLow.push([pwP0[0], pwP0[1] + 1.34, pwP0[2]]);
    railPathMid.push([pwP0[0], pwP0[1] + 1.80, pwP0[2]]);
    railPathTop.push([pwP0[0], pwP0[1] + 2.26, pwP0[2]]);
  }
  wall.mat(5).color(0.54, 0.57, 0.62);
  if (typeof wall.tube === "function" && railPathTop.length >= 2) {
    wall.tube(railPathLow, 0.024, 5, false);
    wall.tube(railPathMid, 0.024, 5, false);
    wall.tube(railPathTop, 0.030, 5, false);
  }

  // Puestos / viseras 3D con volumen real para ingenieros en el muro de boxes (sin caras dobles coplanares)
  const boxStart = Number.isFinite(pit.boxStartS) ? pit.boxStartS : pit.laneS0 + 30;
  const boxSpacing = pit.boxSpacing || 30;
  const boxCount = Math.min(16, pit.boxCount || 12);
  for (let b = 0; b < boxCount; b += 2) {
    const sStand = boxStart + b * boxSpacing;
    if (span(pit.laneS0, sStand) > wallSpan - 10) continue;
    trackPos(sStand - 1.5, side * (wallD + 0.22), pwP0);
    trackPos(sStand + 1.5, side * (wallD + 0.22), pwP1);
    const nx = -pwP0[4] * side, nz = pwP0[3] * side;
    const th = 0.14; // grosor real de 14 cm entre cara trasera y cara delantera
    const b0x = pwP0[0], b0z = pwP0[2], b1x = pwP1[0], b1z = pwP1[2];
    const f0x = b0x + nx * th, f0z = b0z + nz * th;
    const f1x = b1x + nx * th, f1z = b1z + nz * th;
    const y0 = pwP0[1] + 0.90, y1 = pwP0[1] + 2.32;
    wall.mat(5).color(0.15, 0.17, 0.20);
    // Cara trasera (hacia pista) y cara delantera (hacia pit lane) separadas 14 cm
    wall.quad(b1x, y0, b1z, b0x, y0, b0z, b0x, y1, b0z, b1x, y1, b1z);
    wall.quad(f0x, y0, f0z, f1x, y0, f1z, f1x, y1, f1z, f0x, y1, f0z);
    // Visera superior con grosor real
    const c0x = f0x + nx * 0.80, c0z = f0z + nz * 0.80;
    const c1x = f1x + nx * 0.80, c1z = f1z + nz * 0.80;
    wall.quad(b0x, y1 + 0.06, b0z, c0x, y1, c0z, c1x, y1, c1z, b1x, y1 + 0.06, b1z);
    wall.quad(b1x, y1, b1z, c1x, y1 - 0.05, c1z, c0x, y1 - 0.05, c0z, b0x, y1, b0z);
    // Pantalla de telemetría mate discreta adelantada 3 cm respecto a la cara frontal (sin destellos emisivos)
    const sx0 = f0x + nx * 0.03, sz0 = f0z + nz * 0.03;
    const sx1 = f1x + nx * 0.03, sz1 = f1z + nz * 0.03;
    wall.mat(5).color(0.09, 0.28, 0.38);
    wall.quad(sx0, pwP0[1] + 1.32, sz0, sx1, pwP1[1] + 1.32, sz1, sx1, pwP1[1] + 1.78, sz1, sx0, pwP0[1] + 1.78, sz0);
  }

  if (wall.ni > 0) set.add(wall.upload(), 0, 5);
  if (typeof buildProceduralPitCrew3D === "function") {
    buildProceduralPitCrew3D(trk, set);
  }
}
