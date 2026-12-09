"use strict";
// ---- 90_main.js
const MAIN_CFG =
  (typeof window !== "undefined" && window.__CFG_GAME_CORE_MAIN) ||
  (typeof require === "function"
    ? (() => {
        try {
          return require("../../config/game/core/main.json");
        } catch {
          return {};
        }
      })()
    : {});
const _mnC = MAIN_CFG.loading || {};
// Inicialización, bucle principal y API de captura.
const msgEl = document.getElementById("msg");
const loadingBarEl = document.getElementById("loading-bar");
const loadingProgressBarEl = document.getElementById("loading-progressbar");
const loadingStatusEl = document.getElementById("loading-status");
const loadingPercentEl = document.getElementById("loading-percent");
const loadingCarTrackEl = document.getElementById("loading-car-track");

let _currentLoadingPercent = 0;

function setLoadingProgress(percent, statusKey, fallbackText) {
  if (percent !== undefined && percent !== null) {
    _currentLoadingPercent = Math.min(100, Math.max(0, percent));
    if (loadingBarEl) loadingBarEl.style.width = _currentLoadingPercent + "%";
    if (loadingProgressBarEl)
      loadingProgressBarEl.setAttribute(
        "aria-valuenow",
        String(Math.round(_currentLoadingPercent)),
      );
    if (loadingPercentEl)
      loadingPercentEl.textContent = Math.round(_currentLoadingPercent) + "%";
  }
  let txt = fallbackText || statusKey || "";
  if (statusKey && typeof I18N !== "undefined") {
    txt = I18N.t(statusKey, null) || fallbackText || statusKey;
  }
  if (loadingStatusEl && txt) {
    loadingStatusEl.textContent = txt;
  }
}

async function setLoadingProgressAsync(percent, statusKey, fallbackText) {
  setLoadingProgress(percent, statusKey, fallbackText);
  await new Promise((r) => setTimeout(r, 16));
}

function updateLoadingHeader(carName, trackName) {
  if (!loadingCarTrackEl) return;
  if (carName && trackName) {
    loadingCarTrackEl.textContent = `${carName} · ${trackName}`;
  } else if (carName) {
    loadingCarTrackEl.textContent = carName;
  }
}

const setMsg = (t) => {
  if (!msgEl) return;
  if (!t) {
    setLoadingProgress(100, "loading_ready", "¡Listo!");
    msgEl.classList.add("hidden");
    setTimeout(() => {
      if (msgEl.classList.contains("hidden")) {
        msgEl.style.display = "none";
      }
    }, 350);
  } else {
    msgEl.style.display = "flex";
    msgEl.style.opacity = "1";
    msgEl.style.visibility = "visible";
    msgEl.classList.remove("hidden");
    if (typeof t === "string" && t.startsWith("Error:")) {
      if (loadingStatusEl) loadingStatusEl.textContent = t;
      if (loadingBarEl) loadingBarEl.style.background = "#e62020";
      const box = msgEl.querySelector(".loading-box");
      if (box) {
        let errEl = box.querySelector(".loading-error");
        if (!errEl) {
          errEl = document.createElement("div");
          errEl.className = "loading-error";
          box.appendChild(errEl);
        }
        errEl.textContent = t;
      }
    } else {
      setLoadingProgress(_currentLoadingPercent, null, t);
    }
  }
};
// Superficie procedural básica para circuitos que todavía no tienen una escena .glb.
function buildProceduralTrackWorld(trk) {
  if (
    !trk ||
    !Array.isArray(trk.points) ||
    trk.points.length < 3 ||
    typeof R === "undefined" ||
    typeof MeshBuilder === "undefined" ||
    typeof MeshSet === "undefined" ||
    typeof trackPos !== "function"
  ) {
    return;
  }

  const fam = R.families.test || mkFamily("test", { src: "mat_test" });
  const set = new MeshSet(fam);
  R.drawables.push(set);
  const mb = new MeshBuilder(trk.points.length * 8 + 4);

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
  const n = trk.points.length;
  const sampleStride = Math.max(1, Math.floor(n / 320));
  const trackSamples = [];
  for (let i = 0; i < n; i += sampleStride) {
    const p = trk.points[i];
    trackSamples.push(
      p[0],
      p.length >= 3 ? p[1] : 55,
      p.length >= 3 ? p[2] : p[1],
    );
  }
  const sampleCount = trackSamples.length / 3;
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
  const sampleTerrain = (x, z) => {
    let bestD2 = Infinity;
    let bestY = minY;
    let wSum = 0;
    let ySum = 0;
    for (let k = 0; k < sampleCount; k++) {
      const o = k * 3;
      const dx = x - trackSamples[o];
      const dz = z - trackSamples[o + 2];
      const d2 = dx * dx + dz * dz;
      const sy = trackSamples[o + 1];
      if (d2 < bestD2) {
        bestD2 = d2;
        bestY = sy;
      }
      const w = 1 / (d2 + 2500);
      wSum += w;
      ySum += sy * w;
    }
    const dist = Math.sqrt(bestD2);
    const yWeighted = wSum > 0 ? ySum / wSum : bestY;
    const farBlend = smoothstep01(45, 180, dist);
    const baseY = bestY + (yWeighted - bestY) * farBlend;
    // Bajo la calzada (-0.70 m) y el pit lane (-0.45 m) se hunde lo suficiente para que
    // ningún triángulo de la malla de terreno atraviese el asfalto en crestas o curvas;
    // a partir de 34 m sube hasta enrasarse con gradas, boxes y colinas naturales.
    const roadClearance =
      0.70 -
      0.25 * smoothstep01(14, 24, dist) -
      0.39 * smoothstep01(32, 44, dist);
    const hillBlend = smoothstep01(44, 165, dist);
    return {
      y: baseY - roadClearance + naturalHillAt(x, z) * hillBlend,
      dist,
    };
  };

  const pad = 520;
  const x0 = minX - pad,
    x1 = maxX + pad,
    z0 = minZ - pad,
    z1 = maxZ + pad;
  const gridCols = 136;
  const gridRows = 136;
  const stepX = (x1 - x0) / gridCols;
  const stepZ = (z1 - z0) / gridRows;
  const gridY = new Float32Array((gridCols + 1) * (gridRows + 1));
  const gridDist = new Float32Array((gridCols + 1) * (gridRows + 1));
  for (let j = 0; j <= gridRows; j++) {
    const z = z0 + j * stepZ;
    for (let i = 0; i <= gridCols; i++) {
      const x = x0 + i * stepX;
      const idx = j * (gridCols + 1) + i;
      const s = sampleTerrain(x, z);
      gridY[idx] = s.y;
      gridDist[idx] = s.dist;
    }
  }

  const terrainMb = new MeshBuilder((gridCols + 1) * (gridRows + 1));
  terrainMb.mat(5);
  const strideRow = gridCols + 1;
  for (let j = 0; j <= gridRows; j++) {
    const z = z0 + j * stepZ;
    const j0 = Math.max(0, j - 1);
    const j1 = Math.min(gridRows, j + 1);
    const dzSpan = Math.max(1e-3, (j1 - j0) * stepZ);
    for (let i = 0; i <= gridCols; i++) {
      const x = x0 + i * stepX;
      const i0 = Math.max(0, i - 1);
      const i1 = Math.min(gridCols, i + 1);
      const dxSpan = Math.max(1e-3, (i1 - i0) * stepX);
      const idx = j * strideRow + i;
      const y = gridY[idx];
      const d = gridDist[idx];
      const dYdX = (gridY[j * strideRow + i1] - gridY[j * strideRow + i0]) / dxSpan;
      const dYdZ = (gridY[j1 * strideRow + i] - gridY[j0 * strideRow + i]) / dzSpan;
      const nx = -dYdX;
      const ny = 1;
      const nz = -dYdZ;
      const nLen = Math.hypot(nx, ny, nz) || 1;
      const forestMix = smoothstep01(35, 220, d);
      const shade = 0.92 + 0.08 * Math.sin(x * 0.017) * Math.cos(z * 0.015);
      terrainMb.color(
        (0.115 - 0.035 * forestMix) * shade,
        (0.185 - 0.045 * forestMix) * shade,
        (0.048 - 0.012 * forestMix) * shade,
      );
      terrainMb.v(x, y, z, nx / nLen, ny / nLen, nz / nLen, x * 0.02, z * 0.02);
    }
  }
  for (let j = 0; j < gridRows; j++) {
    for (let i = 0; i < gridCols; i++) {
      const a = j * strideRow + i;
      const dMax = Math.max(
        gridDist[a],
        gridDist[a + strideRow],
        gridDist[a + strideRow + 1],
        gridDist[a + 1],
      );
      // Omitir celdas completamente dentro de la franja de asfalto/escapatoria
      if (dMax < 12) continue;
      terrainMb.quadI(a, a + strideRow, a + strideRow + 1, a + 1);
    }
  }
  set.add(terrainMb.upload(), 0, 5);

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

  const addRunoffBand = (
    xi,
    yi,
    zi,
    xj,
    yj,
    zj,
    nx,
    nz,
    side,
    inner,
    outer,
    color,
    liftInner = 0.03,
    liftOuter = 0.03,
  ) => {
    const ax = xi + nx * side * inner;
    const az = zi + nz * side * inner;
    const bx = xj + nx * side * inner;
    const bz = zj + nz * side * inner;
    const cx = xj + nx * side * outer;
    const cz = zj + nz * side * outer;
    const dx = xi + nx * side * outer;
    const dz = zi + nz * side * outer;
    mb.mat(5).color(color[0], color[1], color[2]);
    if (side > 0) {
      mb.quad(
        ax, yi + liftInner, az,
        dx, yi + liftOuter, dz,
        cx, yj + liftOuter, cz,
        bx, yj + liftInner, bz,
      );
    } else {
      mb.quad(
        ax, yi + liftInner, az,
        bx, yj + liftInner, bz,
        cx, yj + liftOuter, cz,
        dx, yi + liftOuter, dz,
      );
    }
  };
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const pi = trk.points[i];
    const pj = trk.points[j];
    const xi = pi[0];
    const zi = pi.length >= 3 ? pi[2] : pi[1];
    const yi = pi.length >= 3 ? pi[1] : 55;
    const xj = pj[0];
    const zj = pj.length >= 3 ? pj[2] : pj[1];
    const yj = pj.length >= 3 ? pj[1] : 55;

    const dx = xj - xi;
    const dz = zj - zi;
    const len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len;
    const nz = dx / len;
    const halfRoad = Math.max(5.5, trk.hw || 6);

    const iLeft = [xi + nx * halfRoad, yi + 0.025, zi + nz * halfRoad];
    const iRight = [xi - nx * halfRoad, yi + 0.025, zi - nz * halfRoad];
    const jLeft = [xj + nx * halfRoad, yj + 0.025, zj + nz * halfRoad];
    const jRight = [xj - nx * halfRoad, yj + 0.025, zj - nz * halfRoad];

    mb.mat(5).color(0.16, 0.17, 0.18).quad(
      iLeft[0], iLeft[1], iLeft[2],
      jLeft[0], jLeft[1], jLeft[2],
      jRight[0], jRight[1], jRight[2],
      iRight[0], iRight[1], iRight[2],
    );

    for (const side of [-1, 1]) {
      const lineInner = halfRoad - 0.2;
      const lineOuter = halfRoad - 0.06;
      const lineA = [xi + nx * side * lineInner, yi + 0.06, zi + nz * side * lineInner];
      const lineB = [xi + nx * side * lineOuter, yi + 0.06, zi + nz * side * lineOuter];
      const lineC = [xj + nx * side * lineOuter, yj + 0.06, zj + nz * side * lineOuter];
      const lineD = [xj + nx * side * lineInner, yj + 0.06, zj + nz * side * lineInner];
      mb.mat(5).color(0.88, 0.88, 0.82);
      if (side > 0) {
        mb.quad(
          lineA[0], lineA[1], lineA[2],
          lineB[0], lineB[1], lineB[2],
          lineC[0], lineC[1], lineC[2],
          lineD[0], lineD[1], lineD[2],
        );
      } else {
        mb.quad(
          lineA[0], lineA[1], lineA[2],
          lineD[0], lineD[1], lineD[2],
          lineC[0], lineC[1], lineC[2],
          lineB[0], lineB[1], lineB[2],
        );
      }
    }

    const segS = i * (trk.ds || 4);
    const kerbWidth = 1.2;
    for (const side of [-1, 1]) {
      // En el tramo de boxes no dibujamos piano/grava/faldón sobre el acceso al pit lane
      if (hasPitLane && side === pitSide && isInPitSpan(segS)) continue;
      const inner = halfRoad;
      const outer = halfRoad + kerbWidth;
      const ai = xi + nx * (side * inner);
      const aj = zi + nz * (side * inner);
      const bi = xi + nx * (side * outer);
      const bj = zi + nz * (side * outer);
      const ci = xj + nx * (side * outer);
      const cj = zj + nz * (side * outer);
      const di = xj + nx * (side * inner);
      const dj = zj + nz * (side * inner);
      const red = Math.floor(i / 8) % 2 === 0;
      mb
        .mat(5)
        .color(red ? 0.75 : 0.9, red ? 0.08 : 0.9, red ? 0.08 : 0.9);
      if (side > 0) {
        mb.quad(ai, yi + 0.035, aj, bi, yi + 0.045, bj, ci, yj + 0.045, cj, di, yj + 0.035, dj);
      } else {
        mb.quad(ai, yi + 0.035, aj, di, yj + 0.035, dj, ci, yj + 0.045, cj, bi, yi + 0.045, bj);
      }

      const shoulderOuter = Math.min(railOffset, outer + 1.0);
      const gravelOuter = Math.max(shoulderOuter, railOffset);
      const grassSkirtOuter = gravelOuter + 14.0;
      addRunoffBand(
        xi, yi, zi, xj, yj, zj, nx, nz, side, outer, shoulderOuter,
        [0.24, 0.25, 0.24],
      );
      if (gravelOuter > shoulderOuter + 0.05) {
        addRunoffBand(
          xi, yi, zi, xj, yj, zj, nx, nz, side, shoulderOuter, gravelOuter,
          [0.39, 0.33, 0.24],
        );
      }
      addRunoffBand(
        xi, yi, zi, xj, yj, zj, nx, nz, side, gravelOuter, grassSkirtOuter,
        [0.115, 0.185, 0.048],
        0.01,
        -0.55,
      );
    }
  }

  const railProfile = [
    [-0.16, -0.55],
    [0.16, -0.55],
    [0.16, 0.55],
    [-0.16, 0.55],
  ];
  const pitOuterLimitAt = (s) => {
    if (typeof PitSystem === "undefined") return pit.outerD || wallD + 12;
    const query = PitSystem.query(s, 0, pitTrk);
    return query.active ? query.outerLimit : pit.outerD || wallD + 12;
  };
  const railDistanceAt = (s, side) => {
    if (!hasPitLane || side !== pitSide) return railOffset;
    const progress = wrapDistance(pit.entryS, s);
    if (progress <= pitLaneSpan) return pitOuterLimitAt(s) + 1.5;

    const transition = 24;
    const endDistance = pitOuterLimitAt(pit.exitS) + 1.5;
    const afterExit = progress - pitLaneSpan;
    if (afterExit <= transition) {
      return endDistance + (railOffset - endDistance) * (afterExit / transition);
    }

    const beforeEntry = trackLength - progress;
    if (beforeEntry <= transition) {
      const entryDistance = wallD + 1.5;
      return entryDistance +
        (railOffset - entryDistance) * (beforeEntry / transition);
    }
    return railOffset;
  };
  const railPosition = new Float64Array(5);
  const railStep = 12;
  const railSampleCount = Math.max(32, Math.ceil(trackLength / railStep));
  for (const side of [-1, 1]) {
    const railPath = [];
    for (let i = 0; i < railSampleCount; i++) {
      const s = (i / railSampleCount) * trackLength;
      const offset = railDistanceAt(s, side);
      trackPos(s, side * offset, railPosition);
      railPath.push([
        railPosition[0],
        railPosition[1] + 0.55,
        railPosition[2],
      ]);
    }
    mb.mat(5).color(0.62, 0.66, 0.68);
    mb.sweep(railPath, railProfile, { closed: true, closedProfile: true });

    mb.mat(5).color(0.32, 0.34, 0.35);
    for (let s = 0; s < trackLength; s += 40) {
      const offset = railDistanceAt(s, side);
      trackPos(s, side * offset, railPosition);
      mb.cyl(
        railPosition[0],
        railPosition[1],
        railPosition[2],
        0.09,
        railPosition[1] + 1.1,
        0.09,
        6,
        true,
        true,
      );
    }
  }

  const treeCatalog =
    typeof window !== "undefined" && Array.isArray(window.TREE_MODELS)
      ? window.TREE_MODELS
      : [];
  const requestedTreeModels = Array.isArray(trk.treeModels) ? trk.treeModels : [];
  const treeModels = requestedTreeModels
    .map((id) => treeCatalog.find((model) => model.id === id))
    .filter(Boolean);
  if (treeModels.length !== requestedTreeModels.length) {
    globalThis.Logger?.warn(
      `[track] Faltan modelos de árbol para ${trk.id}:`,
      requestedTreeModels.filter((id) => !treeCatalog.some((model) => model.id === id)),
    );
  }
  const treeMeshes =
    typeof VegetationFactory !== "undefined" &&
    typeof VegetationFactory.vegGenTree === "function"
      ? treeModels.map((model) => ({
          model,
          mesh: VegetationFactory.vegGenTree(model.params, model.seed),
        }))
      : [];

  const addTreeInstance = (source, model, x, y, z, scale, rotation) => {
    const base = mb.nv;
    const cos = Math.cos(rotation);
    const sin = Math.sin(rotation);
    const leafColor = model.foliageColor || [0.12, 0.3, 0.1];
    for (let i = 0; i < source.nv; i++) {
      const f = i * 9;
      const s = i * 18;
      const b = i * 36;
      const px = source.f32[f];
      const py = source.f32[f + 1];
      const pz = source.f32[f + 2];
      const nx = source.i16[s + 6] / 32767;
      const ny = source.i16[s + 7] / 32767;
      const nz = source.i16[s + 8] / 32767;
      let r = source.u8[b + 32] / 255;
      let g = source.u8[b + 33] / 255;
      let blue = source.u8[b + 34] / 255;
      if (source.u8[b + 28] === 1) {
        const variation = 0.72 + 0.28 * r;
        r = leafColor[0] * variation;
        g = leafColor[1] * variation;
        blue = leafColor[2] * variation;
      }

      mb.mat(5).color(r, g, blue, source.u8[b + 35] / 255);
      mb.weight(source.i16[s + 9] / 32767);
      mb.v(
        x + (px * cos - pz * sin) * scale,
        y + py * scale,
        z + (px * sin + pz * cos) * scale,
        nx * cos - nz * sin,
        ny,
        nx * sin + nz * cos,
        source.f32[f + 5],
        source.f32[f + 6],
      );
    }
    for (let i = 0; i < source.ni; i += 3) {
      mb.tri(
        base + source.idx[i],
        base + source.idx[i + 1],
        base + source.idx[i + 2],
      );
    }
  };

  if (treeMeshes.length > 0) {
    for (let i = 12; i < n; i += 24) {
      const point = trk.points[i];
      const prev = trk.points[(i - 1 + n) % n];
      const next = trk.points[(i + 1) % n];
      const dx = next[0] - prev[0];
      const dz = (next.length >= 3 ? next[2] : next[1]) -
        (prev.length >= 3 ? prev[2] : prev[1]);
      const length = Math.hypot(dx, dz) || 1;
      const nx = -dz / length;
      const nz = dx / length;
      for (const side of [-1, 1]) {
        const modelIndex =
          (Math.floor(i / 24) + (side > 0 ? 1 : 0)) % treeMeshes.length;
        const { model, mesh } = treeMeshes[modelIndex];
        const offset = 42 + ((i * 13 + side * 7) % 24);
        const scale = 0.82 + ((i * 17 + side * 5) % 24) / 100;
        const treeX = point[0] + nx * side * offset;
        const treeZ = (point.length >= 3 ? point[2] : point[1]) + nz * side * offset;
        const terrainHit = sampleTerrain(treeX, treeZ);
        if (terrainHit.dist < 30) continue;
        addTreeInstance(
          mesh,
          model,
          treeX,
          terrainHit.y - 0.35,
          treeZ,
          scale,
          ((i * 29 + side * 47) % 360) * (Math.PI / 180),
        );
      }
    }
  } else {
    for (let i = 12; i < n; i += 22) {
      const point = trk.points[i];
      for (const side of [-1, 1]) {
        const prev = trk.points[(i - 1 + n) % n];
        const next = trk.points[(i + 1) % n];
        const dx = next[0] - prev[0];
        const dz = (next.length >= 3 ? next[2] : next[1]) -
          (prev.length >= 3 ? prev[2] : prev[1]);
        const length = Math.hypot(dx, dz) || 1;
        const nx = -dz / length;
        const nz = dx / length;
        const offset = 52 + ((i * 13 + side * 7) % 18);
        const x = point[0] + nx * side * offset;
        const z = (point.length >= 3 ? point[2] : point[1]) + nz * side * offset;
        const terrainHit = sampleTerrain(x, z);
        if (terrainHit.dist < 30) continue;
        const y = terrainHit.y - 0.35;
        const height = 13 + ((i * 7 + side * 3) % 5);

        mb.mat(5).color(0.3, 0.19, 0.1);
        mb.cyl(x, y, z, 0.28, y + height * 0.42, 0.16, 7, true, true);
        mb.mat(5).color(0.08, 0.22, 0.1);
        mb.cyl(x, y + height * 0.2, z, 3.2, y + height * 0.72, 0, 8, true, true);
        mb.color(0.1, 0.29, 0.12);
        mb.cyl(x, y + height * 0.42, z, 2.6, y + height * 0.88, 0, 8, true, true);
        mb.color(0.13, 0.34, 0.14);
        mb.cyl(x, y + height * 0.64, z, 1.9, y + height, 0, 8, true, true);
      }
    }
  }

  set.add(mb.upload(), 0, 7);
  buildProceduralStartGrid(trk, set);
  buildProceduralPitLane(trk, set);
  buildProceduralGrandstand(trk, set);
  buildProceduralPitBuilding(trk, set);
  buildProceduralStreetLights(trk, set, sampleTerrain, railDistanceAt);
}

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
  const halfRoad = Math.max(5.5, trk.hw || 6);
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

function transformProceduralPropToTrack(
  builder,
  startVertex,
  baseS,
  lateralSign = -1,
) {
  const position = new Float64Array(5);
  for (let i = startVertex; i < builder.nv; i++) {
    const f = i * 9;
    const s = baseS - builder.f32[f];
    const d = lateralSign * builder.f32[f + 2];
    trackPos(s, d, position);
    builder.f32[f] = position[0];
    builder.f32[f + 1] += position[1];
    builder.f32[f + 2] = position[2];

    const n = i * 18;
    const nx = builder.i16[n + 6] / 32767;
    const ny = builder.i16[n + 7] / 32767;
    const nz = builder.i16[n + 8] / 32767;
    const materialOffset = i * 36 + 28;
    if (builder.u8[materialOffset] === 3) {
      builder.u8[materialOffset] = 5;
    }
    builder.i16[n + 6] = Math.round(
      (-position[3] * nx - lateralSign * position[4] * nz) * 32767,
    );
    builder.i16[n + 7] = Math.round(ny * 32767);
    builder.i16[n + 8] = Math.round(
      (-position[4] * nx + lateralSign * position[3] * nz) * 32767,
    );
  }
}

function buildProceduralGrandstand(trk, set) {
  const stand = trk && trk.stand;
  if (
    !stand ||
    !Number.isFinite(stand.s0) ||
    !Number.isFinite(stand.s1) ||
    !Number.isFinite(stand.d0) ||
    typeof trackPos !== "function" ||
    typeof GrandstandProps === "undefined" ||
    typeof MeshBuilder === "undefined"
  ) {
    return;
  }

  const standModels =
    typeof window !== "undefined" && Array.isArray(window.STAND_MODELS)
      ? window.STAND_MODELS
      : [];
  const model = standModels.find((item) => item.id === trk.standModel);
  if (!model) {
    globalThis.Logger?.warn(
      `[track] Falta el modelo de grada ${trk.standModel} para ${trk.id}`,
    );
    return;
  }

  const mb = new MeshBuilder();
  const md = new MeshBuilder();
  const baseS = Number.isFinite(trk.startS) ? trk.startS : 0;
  const toTrackMain = (builder, startVertex) => {
    transformProceduralPropToTrack(builder, startVertex, baseS, -1);
  };

  GrandstandProps.createGrandstand(
    { mb, md, toStraight: toTrackMain },
    {
      ...model.params,
      s0: stand.s0,
      s1: stand.s1,
      d0: -Math.abs(stand.d0),
    },
  );

  // Gradas adicionales en chicanes y horquillas (coordenadas absolutas s0..s1)
  if (Array.isArray(trk.stands)) {
    for (const extra of trk.stands) {
      if (
        !extra ||
        !Number.isFinite(extra.s0) ||
        !Number.isFinite(extra.s1) ||
        !Number.isFinite(extra.d0)
      ) {
        continue;
      }
      const lateralSign = extra.side === -1 ? 1 : -1;
      const toExtra = (builder, startVertex) => {
        transformProceduralPropToTrack(builder, startVertex, 0, lateralSign);
      };
      GrandstandProps.createGrandstand(
        { mb, md, toStraight: toExtra },
        {
          ...model.params,
          s0: -extra.s1,
          s1: -extra.s0,
          d0: -Math.abs(extra.d0),
        },
      );
    }
  }
  // Excluir la grada del pase de sombras evita oscurecer la pista a corta distancia.
  if (mb.ni > 0) set.add(mb.upload(), 0, 5);
  if (md.ni > 0) set.add(md.upload(), 0, 5);
}

function buildProceduralPitBuilding(trk, set) {
  const pit = trk && trk.pit;
  if (
    !pit ||
    !Number.isFinite(pit.bldS0) ||
    !Number.isFinite(pit.bldS1) ||
    !Number.isFinite(pit.bldD0) ||
    !Number.isFinite(pit.bldD1) ||
    typeof trackPos !== "function" ||
    typeof PaddockProps === "undefined" ||
    typeof PaddockProps.createPitBuilding !== "function" ||
    typeof MeshBuilder === "undefined"
  ) {
    return;
  }

  const models =
    typeof window !== "undefined" && Array.isArray(window.PIT_BUILDING_MODELS)
      ? window.PIT_BUILDING_MODELS
      : [];
  const model = models.find((item) => item.id === trk.pitBuildingModel);
  if (!model) {
    globalThis.Logger?.warn(
      `[track] Falta el modelo de boxes ${trk.pitBuildingModel} para ${trk.id}`,
    );
    return;
  }
  if (
    typeof window === "undefined" ||
    !window.__CFG_PADDOCK?.pitBuilding ||
    !window.__CFG_PADDOCK?.controlTower
  ) {
    globalThis.Logger?.warn(
      `[track] Falta la configuración de paddock para ${trk.id}`,
    );
    return;
  }

  const mb = new MeshBuilder();
  const md = new MeshBuilder();
  // pit.bldS0 y pit.bldS1 son coordenadas absolutas sobre el circuito
  const baseS = 0;
  const lateralSign = pit.side === 1 ? 1 : -1;
  const toTrack = (builder, startVertex) =>
    transformProceduralPropToTrack(builder, startVertex, baseS, lateralSign);
  PaddockProps.createPitBuilding(
    { mb, md, TRK: trk, toStraight: toTrack },
    {
      ...model.params,
      s0: -pit.bldS1,
      s1: -pit.bldS0,
      d0: pit.bldD0,
      d1: pit.bldD1,
      rng: typeof mkRng === "function" ? mkRng(model.seed) : undefined,
    },
  );
  if (mb.ni > 0) set.add(mb.upload(), 0, 5);
  if (md.ni > 0) set.add(md.upload(), 0, 5);
}

function buildProceduralStreetLights(trk, set, sampleTerrain, railDistanceAt) {
  if (
    !trk ||
    !trk.streetLightModel ||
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

  const catalog =
    typeof window !== "undefined" && Array.isArray(window.LIGHTNING_MODELS)
      ? window.LIGHTNING_MODELS
      : [];
  const model = catalog.find((item) => item && item.id === trk.streetLightModel);
  const p = (model && model.params) || {
    poleHeight: 12.5,
    poleRadiusBottom: 0.2,
    poleRadiusTop: 0.11,
    baseHeight: 0.5,
    baseRadius: 0.4,
    armLength: 3.4,
    armRadius: 0.075,
    strutHeight: 11.1,
    lampCount: 4,
    stepM: 50,
    lateralMarginM: 1.6,
    poleColor: [0.76, 0.78, 0.82],
    baseColor: [0.52, 0.54, 0.56],
    housingColor: [0.14, 0.15, 0.17],
    lampColor: [1.0, 0.97, 0.9],
  };

  const step = Math.max(20, p.stepM || 50);
  const margin = p.lateralMarginM || 1.6;
  const poleH = p.poleHeight || 12.5;
  const rBot = p.poleRadiusBottom || 0.2;
  const rTop = p.poleRadiusTop || 0.11;
  const baseH = p.baseHeight || 0.5;
  const baseR = p.baseRadius || 0.4;
  const armLen = p.armLength || 3.4;
  const armR = p.armRadius || 0.075;
  const strutH = p.strutHeight || poleH - 1.4;
  const lampCount = Math.max(1, p.lampCount || 4);
  const poleCol = p.poleColor || [0.76, 0.78, 0.82];
  const baseCol = p.baseColor || [0.52, 0.54, 0.56];
  const houseCol = p.housingColor || [0.14, 0.15, 0.17];
  const lampCol = p.lampColor || [1.0, 0.97, 0.9];

  const mb = new MeshBuilder(1 << 16);
  const pos = new Float64Array(5);
  const nLamps = Math.floor(length / step);
  const lampCoords = [];

  for (let i = 0; i < nLamps; i++) {
    const s = i * step + 15;
    for (const side of [-1, 1]) {
      const barD =
        typeof railDistanceAt === "function"
          ? railDistanceAt(s, side)
          : (trk.hw || 6) + 3.4;
      const d = side * (barD + margin);
      trackPos(s, d, pos);
      const x = pos[0];
      const z = pos[2];
      const groundY =
        typeof sampleTerrain === "function"
          ? Math.min(pos[1], sampleTerrain(x, z).y)
          : pos[1];
      const y = groundY - 0.2;
      const tx = pos[3];
      const tz = pos[4];
      // Vector hacia el interior de la pista: -side * (-tz, +tx) = (tz * side, -tx * side)
      const inX = tz * side;
      const inZ = -tx * side;

      // Base de hormigón
      mb.mat(5).color(baseCol[0], baseCol[1], baseCol[2]);
      mb.cyl(x, y, z, baseR, y + baseH, baseR * 0.92, 8, true, true);

      // Mástil galvanizado troncocónico
      mb.mat(5).color(poleCol[0], poleCol[1], poleCol[2]);
      mb.cyl(x, y + baseH * 0.8, z, rBot, y + poleH, rTop, 8, true, true);

      // Brazo en voladizo hacia la pista + tirante diagonal
      const armY = y + poleH - 0.25;
      const armEndX = x + inX * armLen;
      const armEndZ = z + inZ * armLen;
      mb.tube(
        [
          [x, armY, z],
          [armEndX, armY, armEndZ],
        ],
        armR,
        6,
      );
      mb.tube(
        [
          [x, y + strutH, z],
          [x + inX * (armLen * 0.58), armY, z + inZ * (armLen * 0.58)],
        ],
        armR * 0.65,
        5,
      );

      // Luminarias LED orientadas hacia el asfalto (todas emisivas en modo noche)
      for (let q = 0; q < lampCount; q++) {
        const frac = lampCount === 1 ? 0.75 : 0.42 + (q / (lampCount - 1)) * 0.54;
        const fx = x + inX * (armLen * frac);
        const fz = z + inZ * (armLen * frac);
        const fy = armY - 0.16;
        mb.mat(5).color(houseCol[0], houseCol[1], houseCol[2]);
        mb.box(fx, fy, fz, 0.44, 0.22, 0.44);
        mb.mat(6).color(lampCol[0], lampCol[1], lampCol[2]);
        mb.box(fx, fy - 0.14, fz, 0.4, 0.1, 0.4);
      }

      // Registrar foco principal de la farola para iluminación dinámica nocturna (F.lamp0..lamp7)
      const lampMidX = x + inX * (armLen * 0.72);
      const lampMidZ = z + inZ * (armLen * 0.72);
      lampCoords.push(lampMidX, armY - 0.35, lampMidZ);
    }
  }

  if (typeof TRK !== "undefined" && TRK && lampCoords.length >= 3) {
    TRK.nightLamps = new Float32Array(lampCoords);
  }

  if (mb.ni > 0) set.add(mb.upload(), 0, 5);
}

// Suelo de pruebas (asfalto) para modos de visualización aislada: ?scene=test, ?scene=car
function buildTestGround() {
  const fam = R.families.test || mkFamily("test", { src: "mat_test" });
  const set = new MeshSet(fam);
  R.drawables.push(set);
  const mb = new MeshBuilder();
  const tfCfg = MAIN_CFG.testSceneFloor || {};
  const tfCol = tfCfg.color ? tfCfg.color.value : [0.2, 0.2, 0.2];
  const tfHS = tfCfg.halfSize ? tfCfg.halfSize.value : 300;
  mb.mat(tfCfg.mat ? tfCfg.mat.value : 4).color(tfCol[0], tfCol[1], tfCol[2]);
  mb.quad(-tfHS, 0, tfHS, tfHS, 0, tfHS, tfHS, 0, -tfHS, -tfHS, 0, -tfHS);
  set.add(mb.upload(), 0, 7);
  return set;
}
// Mundo provisional para pruebas aisladas
function buildPlaceholderWorld() {
  const fam = R.families.test || mkFamily("test", { src: "mat_test" });
  const set = new MeshSet(fam);
  R.drawables.push(set);
  const pwCfg = MAIN_CFG.placeholderWorld || {};
  const st = pwCfg.step ? pwCfg.step.value : 2,
    w = Math.floor((HF.w - 1) / st),
    h = Math.floor((HF.h - 1) / st),
    loc = new Float64Array(4);
  const cols = pwCfg.zoneColors ? pwCfg.zoneColors.value : [
    [0.05, 0.05, 0.055],
    [0.5, 0.1, 0.1],
    [0.105, 0.165, 0.042],
    [0.34, 0.3, 0.24],
    [0.08, 0.12, 0.035],
    [0.07, 0.07, 0.075],
    [0.3, 0.3, 0.3],
  ];
  const mb = new MeshBuilder(1 << 18);
  mb.mat(5);
  for (let j = 0; j <= h; j++)
    for (let i = 0; i <= w; i++) {
      const x = HF.x0 + i * st,
        z = HF.z0 + j * st,
        y = hfAt(x, z);
      const nx = hfAt(x - 1, z) - hfAt(x + 1, z),
        nz = hfAt(x, z - 1) - hfAt(x, z + 1);
      let c = cols[4];
      if (trackFarDist(x, z) < 70) {
        trackLocate(x, z, -1, loc);
        c = cols[zoneAt(loc[2], loc[3], loc[1])];
      }
      mb.color(c[0], c[1], c[2]);
      mb.v(x, y + (c === cols[0] ? 0.3 : 0), z, nx, 2, nz, x, z);
    }
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const a = j * (w + 1) + i;
      mb.quadI(a, a + w + 1, a + w + 2, a + 1);
    }
  set.add(mb.upload(), 0, 7);
}
function buildTestScene() {
  const set = buildTestGround();
  const mb = new MeshBuilder();
  const gl = new GlassSet();
  R.transparents.push(gl);
  const g = new MeshBuilder();
  g.mat(0).color(0.75, 0.9, 0.85);
  g.quad(-1, 0, 4, 1, 0, 4, 1, 1.5, 4, -1, 1.5, 4);
  gl.add_(g.upload(), 0);
  mb.mat(0).color(0.7, 0.2, 0.15);
  mb.box(0, 0.5, 0, 1, 1, 1);
  mb.mat(2).color(0.35, 0.55, 0.75);
  mb.rbox(2.5, 0.6, 0, 1.6, 1.2, 1.2, 0.3, 6);
  mb.mat(1).color(0.9, 0.9, 0.92);
  mb.cyl(-2.5, 0, 0, 0.5, 1.6, 0.3, 32, true, true);
  mb.mat(0).color(0.8, 0.8, 0.8);
  mb.tube(
    [
      [-4, 0.2, 2],
      [-2, 1.2, 2.5],
      [0, 0.4, 3],
      [2, 1.5, 2.5],
      [4, 0.3, 2],
    ],
    0.06,
    12,
  );
  mb.mat(0).color(0.3, 0.6, 0.2);
  for (let i = 0; i < 40; i++) {
    const a = i * 2.4,
      r = 8 + i * 1.5;
    mb.cyl(
      Math.cos(a) * r,
      0,
      Math.sin(a) * r,
      0.3,
      6 + (i % 5),
      0.2,
      10,
      false,
      true,
    );
  }
  mb.mat(3).color(1, 0.2, 0.1);
  mb.box(0, 1.2, 0, 0.3, 0.3, 0.3);
  set.add(mb.upload(), 0, 7);
}
async function main() {
  try {
    await loadManifests();

    const directPlay =
      (typeof Q !== "undefined" && Q.get("play") === "1") ||
      GAME.capture ||
      (typeof Q !== "undefined" && Q.get("scene"));

    // Fase 1: Si hay UI y no es arranque directo (?play=1 / captura / ?scene=),
    // mostrar el menú al instante sin descargar ningún coche ni circuito.
    if (GAME.ui && !directPlay) {
      setMsg("");
      uiInit();
      return;
    }

    // Fase 2: Arranque directo (o sin UI)
    await bootSimulation(false);
  } catch (e) {
    setMsg("Error: " + e.message);
    globalThis.Logger?.error(e);
    GAME.error = e.message;
  }
}
let _lastT = 0;
function rafLoop(t) {
  if (GAME.minFrameMs > 0 && _lastT && t - _lastT < GAME.minFrameMs) {
    requestAnimationFrame(rafLoop);
    return;
  } // Bloqueo a 60 Hz en monitores de alta frecuencia
  if (GAME.ui && uiFrame()) {
    if (
      typeof SHOWROOM !== "undefined" &&
      SHOWROOM.active &&
      GAME.ready &&
      typeof showroomTickAndRender === "function"
    ) {
      const sDt = _lastT ? Math.min(0.05, Math.max(0.001, (t - _lastT) / 1000)) : 1 / 60;
      _lastT = t;
      showroomTickAndRender(sDt);
    } else {
      _lastT = 0;
    }
    requestAnimationFrame(rafLoop);
    return;
  } // Menú abierto: la simulación y sonido pausan
  let dt = _lastT ? (t - _lastT) / 1000 : 1 / 60;
  RT[3] = dt * 1000;
  if (dt > 0.05) dt = 0.05;
  _lastT = t;
  if (PERF.rec) perfFrameTimes(t);
  RT[2] = dt;
  if (GAME.tick) GAME.tick(false);
  else {
    RT[1] = dt;
    RT[0] += dt;
  }
  renderFrame();
  if (GAME.ui) uiAfter();
  if (PERF.rec) perfJsTime();
  requestAnimationFrame(rafLoop);
}
// --- API de captura y verificación ---
let _cap2d = null;
window.__cap = {
  ready: () => GAME.ready,
  error: () => GAME.error || G.lastErr || null,
  cam(ex, ey, ez, tx, ty, tz, fov) {
    if (typeof GS !== "undefined") {
      GS.freeCam = true;
      GS.cut = true;
    }
    setCamera(ex, ey, ez, tx, ty, tz, fov);
  },
  // Avanza n frames con dt fijo y renderiza cada uno
  frames(n, dt) {
    dt = dt || 1 / 60;
    RT[2] = dt;
    for (let i = 0; i < n; i++) {
      if (GAME.ui && uiFrame()) continue; // Bucle de pruebas con paso fijo
      RT[3] = dt * 1000;
      if (GAME.tick) GAME.tick(true);
      else {
        RT[1] = dt;
        RT[0] += dt;
      }
      if (!this.noRender) renderFrame();
      if (GAME.ui) uiAfter();
    }
    if (this.noRender) return;
    // Copia el frame a canvas 2D para captura
    if (!_cap2d) {
      _cap2d = document.createElement("canvas");
      _cap2d.width = G.W;
      _cap2d.height = G.H;
    }
    _cap2d.getContext("2d").drawImage(G.canvas, 0, 0);
  },
  shot(type, q) {
    return _cap2d.toDataURL(type || "image/png", q);
  },
  // Aplica la pose i y prepara el frame
  pose(i) {
    poseApply(i);
    if (!_cap2d) {
      _cap2d = document.createElement("canvas");
      _cap2d.width = G.W;
      _cap2d.height = G.H;
    }
    _cap2d.getContext("2d").drawImage(G.canvas, 0, 0);
    return POSES[i].nome;
  },
  poses() {
    return POSES.map((p) => p.nome);
  },
  // Medición de intervalos entre frames
  rafLog(n) {
    const a = new Float32Array(n);
    let i = 0,
      last = 0;
    const f = (t) => {
      if (last) a[i++] = t - last;
      last = t;
      if (i < n) requestAnimationFrame(f);
      else window.__rafLog = Array.from(a);
    };
    requestAnimationFrame(f);
  },
  perfStart() {
    perfStart();
  },
  perfReport() {
    return perfReport();
  },
  restart() {
    gameRestart();
  },
  // Vista de cámaras de TV hacia la pista
  tvView(i) {
    const o = i * 4,
      p = trackPos(GS.tvData[o] - 30, 0, new Float64Array(5));
    GS.freeCam = true;
    GS.frozen = true;
    GS.cut = true;
    setCamera(
      GS.tvData[o + 1],
      GS.tvData[o + 2],
      GS.tvData[o + 3],
      p[0],
      p[1] + 0.8,
      p[2],
      0.5,
    );
    return GS.tvN;
  },
  cadencia() {
    return {
      piorVistaMs: GAME.gpuWorstMs,
      minFrameMs: GAME.minFrameMs,
      hz: GAME.minFrameMs > 0 ? 60 : "monitor",
    };
  },
  // Estado del juego para pruebas
  // Audio: procesa controles de simulación a 60 Hz
  somGravar(n) {
    SND.rec = new Int32Array(n * 16);
    SND.recN = 0;
  },
  somVolta(n) {
    this.somGravar(n);
    GS.frozen = false;
    GS.freeCam = false;
    GS.replayOn = true;
    gameRestart();
    RT[2] = 1 / 60;
    for (let i = 0; i < n; i++) GAME.tick(true);
    return SND.recN;
  },
  somRender(mix, mudoDe, pausaDe) {
    return sndOffline(
      mix === undefined ? 63 : mix,
      mudoDe === undefined ? -1 : mudoDe,
      pausaDe === undefined ? -1 : pausaDe,
    );
  },
  somPcm(i0, n) {
    const u = new Uint8Array(
      SND.pcm.buffer,
      i0 * 2,
      Math.min(n, SND.pcm.length - i0) * 2,
    );
    let s = "";
    for (let i = 0; i < u.length; i += 32768)
      s += String.fromCharCode.apply(null, u.subarray(i, i + 32768));
    return btoa(s);
  },
  somCtl() {
    return Array.from(SND.rec.subarray(0, SND.recN * 16));
  },
  // Nivel pico de audio en tiempo real
  somNivel() {
    if (!SND.node) return null;
    if (!SND.an) {
      SND.an = SND.ctx.createAnalyser();
      SND.an.fftSize = 2048;
      SND.node.connect(SND.an);
      SND.anBuf = new Float32Array(2048);
    }
    SND.an.getFloatTimeDomainData(SND.anBuf);
    let p = 0;
    for (const v of SND.anBuf) p = Math.max(p, Math.abs(v));
    return p;
  },
  // Estado de la interfaz para pruebas
  ui() {
    return {
      ligada: GAME.ui,
      estado: GAME.ui ? Object.keys(ST)[UI.st] : null,
      menu: GAME.ui && UI.el.style.display !== "none",
      painel: HUD.vis,
      stats: HUD.stats,
      mudo: SND.mute,
      som: SND.ctx ? SND.ctx.state : "nenhum",
      somOk: SND.ok,
      somVia: SND.P ? "AudioWorklet" : SND.node ? "ScriptProcessor" : null,
      tempoAudio: SND.ctx ? SND.ctx.currentTime : 0,
      pose: UI.pose,
      bench: UI.bench,
      pad: UI.padN,
      replay: GS.replayOn,
      gpuTempo: G.hasTS,
      perfOn: PERF.on,
      gpuVivo: PERF.live[0],
    };
  },
  state() {
    const V = VEH;
    return {
      rpm: V.rpm,
      thr: V.ctl[0],
      brk: V.ctl[1],
      keys: GS.keys,
      volta: LAP[3] === 1 ? V.time - LAP[0] : 0,
      ultima: LAP[1],
      melhor: LAP[2],
      voltas: V.laps,
      tempo: V.time,
      camPos: Array.from(R.cam.pos),
      camFwd: Array.from(R.cam.fwd),
      x: V.x,
      z: V.z,
      y: V.y,
      yaw: V.yaw,
      speed: Math.hypot(V.vx, V.vy),
      vx: V.vx,
      steer: V.steer,
      s: V.s,
      d: V.d,
      gear: V.gear,
      cam: GS.cam,
      lapS: V.lapS,
      off: V.offCount,
      hits: V.hits,
      tick: GS.tick60,
      zone: V.zone,
      brake: objParams(carObj().slotBody)[0],
      slip: Array.from(V.slip),
      particles: FX.pAlive,
      roll: V.roll,
      pitch: V.pitch,
      spin: V.spin[0],
    };
  },
  dbg(name, scale, alpha) {
    setDebugView(name, scale, alpha);
  },
  R,
  G,
  GAME,
  TRK: typeof TRK !== "undefined" ? TRK : null,
  GS,
  VEH,
  FX,
  RT,
  renderFrame,
  SND,
  HUD,
  UI,
  PERF,
  LAP,
  CARS,
  TRACKS,
};
main();
