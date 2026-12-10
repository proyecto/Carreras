"use strict";
/*
 * engine/procedural-track/foliage.js
 * Arbolado perimetral adaptado al relieve del terreno y respetando escapatorias.
 */

function buildProceduralFoliage(ctx, set) {
  const { trk, n, barEdgeAt, sampleTerrain } = ctx;
  if (!set || typeof MeshBuilder === "undefined") return;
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

  // Zonas de exclusión absolutas en mundo (x, z, r²): gradas, edificio de boxes y carril de boxes
  // Garantiza que nunca aparezca un árbol debajo o dentro de una grada o boxes.
  const exclusionDiscs = [];
  const exPos = new Float64Array(5);
  const addExclusionSpan = (s0, s1, side, dMid, radius) => {
    if (!Number.isFinite(s0) || !Number.isFinite(s1) || typeof trackPos !== "function") return;
    const len = Math.max(0, s1 - s0);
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
        st.s0 - 14,
        st.s1 + 14,
        stSide,
        (d0 + d1) * 0.5,
        (d1 - d0) * 0.5 + 18,
      );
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
  const isExcluded = (x, z) => {
    for (let k = 0; k < exclusionDiscs.length; k += 3) {
      const dx = x - exclusionDiscs[k];
      const dz = z - exclusionDiscs[k + 1];
      if (dx * dx + dz * dz < exclusionDiscs[k + 2]) return true;
    }
    return false;
  };

  const srcDensL =
    Array.isArray(trk.foliageDensityL) && trk.foliageDensityL.length === n
      ? trk.foliageDensityL
      : null;
  const srcDensR =
    Array.isArray(trk.foliageDensityR) && trk.foliageDensityR.length === n
      ? trk.foliageDensityR
      : null;
  const densityAt = (idx, side) => {
    const k = ((idx % n) + n) % n;
    if (side < 0) return srcDensL ? srcDensL[k] : 0.5;
    return srcDensR ? srcDensR[k] : 0.5;
  };
  const hash01 = (a, b, c) => {
    const h = Math.sin(a * 12.9898 + b * 78.233 + c * 37.719) * 43758.5453;
    return h - Math.floor(h);
  };

  const addTreeInstance = (targetMb, source, model, x, y, z, scale, rotation) => {
    const base = targetMb.nv;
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

      targetMb.mat(5).color(r, g, blue, source.u8[b + 35] / 255);
      targetMb.weight(source.i16[s + 9] / 32767);
      targetMb.v(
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
      targetMb.tri(
        base + source.idx[i],
        base + source.idx[i + 1],
        base + source.idx[i + 2],
      );
    }
  };

  if (treeMeshes.length === 0) return;

  // Dividimos el bosque en 20 bloques espaciales (~350 m cada uno) para frustum culling + maxDist:
  // - Primera línea con sombra (row === 0, pasos pares): flags = 3 (principal + sombras, sin cubemap), maxDist = 900 m
  // - Resto de primera línea y filas profundas 2..4: flags = 1 (solo cámara principal), maxDist = 800 m
  const chunkCount = 20;
  const frontChunks = Array.from({ length: chunkCount }, () => null);
  const backChunks = Array.from({ length: chunkCount }, () => null);
  const getChunkMb = (arr, ci) => {
    if (!arr[ci]) arr[ci] = new MeshBuilder(1 << 14);
    return arr[ci];
  };

  // Paso de 4 muestras (~16 m) y hasta 4 filas escalonadas usando exclusivamente modelos de models/trees/
  const step = 4;
  for (let i = 2; i < n; i += step) {
    const point = trk.points[i];
    const prev = trk.points[(i - 1 + n) % n];
    const next = trk.points[(i + 1) % n];
    const dx = next[0] - prev[0];
    const dz =
      (next.length >= 3 ? next[2] : next[1]) -
      (prev.length >= 3 ? prev[2] : prev[1]);
    const length = Math.hypot(dx, dz) || 1;
    const nx = -dz / length;
    const nz = dx / length;
    const tx = dx / length;
    const tz = dz / length;
    const chunkIdx = Math.min(chunkCount - 1, Math.floor((i / n) * chunkCount));

    for (const side of [-1, 1]) {
      const density = densityAt(i, side);
      if (density < 0.08) continue;

      const barAtSide = barEdgeAt(i, side);
      const rows = density >= 0.72 ? 4 : density >= 0.35 ? 2 : 1;
      for (let row = 0; row < rows; row++) {
        const rnd = hash01(i, side, row + 1);
        const threshold =
          row === 0
            ? Math.min(0.97, density * 1.15)
            : row === 1
              ? Math.min(0.95, density * 1.05)
              : row === 2
                ? Math.min(0.92, density * 0.95)
                : Math.min(0.85, density * 0.85);
        if (rnd > threshold) continue;

        const baseOff =
          row === 0
            ? barAtSide + 6.5
            : row === 1
              ? barAtSide + 18
              : row === 2
                ? barAtSide + 34
                : barAtSide + 54;
        const lateralJitter = hash01(i, side, row + 11) * (row === 0 ? 7 : 15);
        const alongJitter = (hash01(i, side, row + 23) - 0.5) * 14;
        const offset = baseOff + lateralJitter;

        const treeX = point[0] + nx * side * offset + tx * alongJitter;
        const treeZ =
          (point.length >= 3 ? point[2] : point[1]) +
          nz * side * offset +
          tz * alongJitter;

        if (isExcluded(treeX, treeZ)) continue;
        const terrainHit = sampleTerrain(treeX, treeZ);
        if (terrainHit.dist < Math.max(12, terrainHit.barMax + 4.5)) continue;

        const shadeSeed = hash01(i, side, row + 53);
        const modelIndex =
          Math.floor(hash01(i, side, row + 37) * treeMeshes.length) %
          treeMeshes.length;
        const { model, mesh } = treeMeshes[modelIndex];
        const scale = (row === 0 ? 0.96 : 1.10) + shadeSeed * 0.45;
        const rot = hash01(i, side, row + 71) * Math.PI * 2;
        const castShadow = row === 0 && (i % 8 === 2);
        const targetMb = castShadow
          ? getChunkMb(frontChunks, chunkIdx)
          : getChunkMb(backChunks, chunkIdx);
        addTreeInstance(
          targetMb,
          mesh,
          model,
          treeX,
          terrainHit.y - 0.35,
          treeZ,
          scale,
          rot,
        );
      }
    }
  }

  for (let c = 0; c < chunkCount; c++) {
    if (frontChunks[c] && frontChunks[c].ni > 0) {
      set.add(frontChunks[c].upload(), 0, 3, 900);
    }
    if (backChunks[c] && backChunks[c].ni > 0) {
      set.add(backChunks[c].upload(), 0, 1, 800);
    }
  }
}
