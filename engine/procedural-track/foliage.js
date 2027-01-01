"use strict";
/**
 * engine/procedural-track/foliage.js - Generación procedural del arbolado perimetral.
 * Responsabilidad Única (SRP):
 * - Calcular el radio real de copa de cada modelo de árbol y posicionar vegetación
 *   a partir de foliageDensityL y foliageDensityR respetando barL/barR + crownRadius + 2.0.
 * - Proyectar la elevación Y sobre el terreno exterior sin bajar del plano del muro.
 */

/**
 * Calcula el radio horizontal máximo (copa) de una malla de árbol en espacio local.
 * @param {object} mesh Malla generada por VegetationFactory.vegGenTree.
 * @returns {number} Radio de copa en metros.
 */
function _computeTreeCrownRadius(mesh) {
  let maxR2 = 0;
  for (let i = 0; i < mesh.nv; i++) {
    const f = i * 9;
    const px = mesh.f32[f];
    const pz = mesh.f32[f + 2];
    const r2 = px * px + pz * pz;
    if (r2 > maxR2) maxR2 = r2;
  }
  return Math.sqrt(maxR2);
}

/**
 * Construye los bloques espaciales de bosque y sotobosque alrededor del circuito.
 * @param {object} ctx Contexto procedural de pista (terrain.js).
 * @param {object} set MeshSet destino para subir los chunks de vegetación.
 * @returns {void}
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
    typeof VegetationFactory !== "undefined" && typeof VegetationFactory.vegGenTree === "function"
      ? treeModels.map((model) => {
          const p = model.params || {};
          const mesh = VegetationFactory.vegGenTree(p, model.seed);
          const lodMesh = VegetationFactory.vegGenTree({
            ...p, trunkSeg: 4, trunkRad: 5,
            nB: Math.max(4, Math.round((p.nB || 10) * 0.42)),
            sub: Math.max(1, Math.round((p.sub || 3) * 0.28)),
            tipCards: Math.max(2, Math.round((p.tipCards || 6) * 0.30)),
            subCards: Math.max(2, Math.round((p.subCards || 6) * 0.25)),
            midCards: Math.max(1, Math.round((p.midCards || 4) * 0.22)),
            topCards: Math.max(3, Math.round((p.topCards || 8) * 0.35)),
            card: (p.card || 0.9) * 1.48,
          }, model.seed);
          return { model, mesh, lodMesh, crownRadius: _computeTreeCrownRadius(mesh) };
        })
      : [];

  // Zonas de exclusión absolutas en mundo (x, z, r²) delegadas a foliage-exclusion.js
  const exclusionDiscs =
    typeof buildFoliageExclusionDiscs === "function"
      ? buildFoliageExclusionDiscs(trk, n)
      : [];
  const isExcluded = (x, z) => {
    for (let k = 0; k < exclusionDiscs.length; k += 3) {
      const dx = x - exclusionDiscs[k];
      const dz = z - exclusionDiscs[k + 1];
      if (dx * dx + dz * dz < exclusionDiscs[k + 2]) return true;
    }
    return false;
  };

  const srcDensL = Array.isArray(trk.foliageDensityL) && trk.foliageDensityL.length === n ? trk.foliageDensityL : null;
  const srcDensR = Array.isArray(trk.foliageDensityR) && trk.foliageDensityR.length === n ? trk.foliageDensityR : null;
  const srcShrubL = Array.isArray(trk.shrubDensityL) && trk.shrubDensityL.length === n ? trk.shrubDensityL : null;
  const srcShrubR = Array.isArray(trk.shrubDensityR) && trk.shrubDensityR.length === n ? trk.shrubDensityR : null;
  const srcTypeL = Array.isArray(trk.foliageTypeL) && trk.foliageTypeL.length === n ? trk.foliageTypeL : null;
  const srcTypeR = Array.isArray(trk.foliageTypeR) && trk.foliageTypeR.length === n ? trk.foliageTypeR : null;
  const densityAt = (idx, side) => { const k = ((idx % n) + n) % n; return side < 0 ? (srcDensL ? srcDensL[k] : 0.5) : (srcDensR ? srcDensR[k] : 0.5); };
  const shrubAt = (idx, side) => { const k = ((idx % n) + n) % n; return side < 0 ? (srcShrubL ? srcShrubL[k] : 0) : (srcShrubR ? srcShrubR[k] : 0); };
  const vegTypeAt = (idx, side) => { const k = ((idx % n) + n) % n; return side < 0 ? (srcTypeL ? srcTypeL[k] : 0) : (srcTypeR ? srcTypeR[k] : 0); };
  const coniferMeshes = treeMeshes.map((t, idx) => ({ ...t, speciesIdx: idx })).filter((t) => /fir|pine|spruce|conifer/i.test(t.model.id || ""));
  const broadleafMeshes = treeMeshes.map((t, idx) => ({ ...t, speciesIdx: idx })).filter((t) => !/fir|pine|spruce|conifer/i.test(t.model.id || ""));
  const allIndexedMeshes = treeMeshes.map((t, idx) => ({ ...t, speciesIdx: idx }));
  const hash01 = (a, b, c) => {
    const h = Math.sin(a * 12.9898 + b * 78.233 + c * 37.719) * 43758.5453;
    return h - Math.floor(h);
  };

  // Paleta cromática del bosque leída desde config/engine/procedural-track.json
  const ptCfg =
    typeof window !== "undefined" &&
    window.__CFG_ENGINE_PROCEDURAL_TRACK &&
    window.__CFG_ENGINE_PROCEDURAL_TRACK.proceduralTrack;
  const forestTints =
    (ptCfg && ptCfg.foliage && Array.isArray(ptCfg.foliage.forestTints) && ptCfg.foliage.forestTints.length
      ? ptCfg.foliage.forestTints
      : null) || [
      [0.86, 0.94, 0.84],
      [0.74, 0.88, 0.88],
      [0.98, 1.06, 0.88],
      [1.06, 1.08, 0.78],
      [1.08, 0.96, 0.70],
      [1.18, 0.88, 0.56],
    ];

  const chunkCount = 40;
  const instForest = typeof createInstancedForestRenderer === "function" ? createInstancedForestRenderer(treeMeshes, chunkCount) : null;
  const bushBuilder = typeof createProceduralBushBuilder === "function" ? createProceduralBushBuilder(chunkCount) : null;

  const addTreeInstance = (targetMb, source, model, x, y, z, scale, rotation, tint, lumMult) => {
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
        const variation = (0.70 + 0.30 * r) * lumMult;
        r = Math.min(1, leafColor[0] * tint[0] * variation);
        g = Math.min(1, leafColor[1] * tint[1] * variation);
        blue = Math.min(1, leafColor[2] * tint[2] * variation);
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

  // 40 bloques espaciales (~175 m) con LOD automático en filas traseras (row >= 1) y distancias escalonadas:
  // - frontChunks: primera línea con sombra (flags=3, maxDist=420 m)
  // - midChunks: primera línea sin sombra (flags=1, maxDist=680 m)
  // - backChunks: filas profundas 2..5 en LOD ligero (flags=1, maxDist=520 m)
  const frontChunks = Array.from({ length: chunkCount }, () => null);
  const midChunks = Array.from({ length: chunkCount }, () => null);
  const backChunks = Array.from({ length: chunkCount }, () => null);
  const getChunkMb = (arr, ci) => {
    if (!arr[ci]) arr[ci] = new MeshBuilder(1 << 13);
    return arr[ci];
  };

  // Paso de 2 muestras (~8 m) y hasta 5 filas densas escalonadas para formar un bosque frondoso real
  const step = 2;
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
      const shrubDens = shrubAt(i, side);
      const vegType = vegTypeAt(i, side);
      if (density < 0.08 && shrubDens < 0.18) continue;

      const barAtSide = Math.max(barEdgeAt(i - 1, side), barEdgeAt(i, side), barEdgeAt(i + 1, side));
      const wallPlaneY = point.length >= 3 ? point[1] : 55;
      if (bushBuilder && shrubDens >= 0.18 && (density < 0.12 || vegType === 3) && hash01(i, side, 173) < shrubDens) {
        const sR = 1.6 + hash01(i, side, 179) * 1.5, sH = 1.3 + hash01(i, side, 181) * 1.4;
        const sOff = barAtSide + sR * 1.45 + 2.2 + hash01(i, side, 191) * 6.0;
        const bx = point[0] + nx * side * sOff, bz = (point.length >= 3 ? point[2] : point[1]) + nz * side * sOff;
        if (!isExcluded(bx, bz)) {
          const bHit = sampleTerrain(bx, bz);
          if (bHit.dist >= bHit.barMax + sR * 1.45 + 2.0) {
            bushBuilder.addCluster(chunkIdx, bx, bHit.y - 0.25, bz, sR, sH, hash01(i, side, 193), forestTints[i % 5]);
          }
        }
      }
      if (density < 0.08 || vegType === 3) continue;
      const pool = vegType === 1 && coniferMeshes.length ? coniferMeshes : vegType === 2 && broadleafMeshes.length ? broadleafMeshes : allIndexedMeshes;
      const isClosedWall = density >= 0.80;
      const rows = isClosedWall ? 5 : density >= 0.55 ? 4 : density >= 0.30 ? 3 : density >= 0.12 ? 2 : 1;
      for (let row = 0; row < rows; row++) {
        const rnd = hash01(i, side, row + 1);
        const threshold = row === 0 ? Math.min(0.98, density * 1.15) : row === 1 ? Math.min(0.95, density * 1.05) : row === 2 ? Math.min(0.92, density * 0.95) : Math.min(0.86, density * 0.85);
        if (rnd > threshold) continue;

        const shadeSeed = hash01(i, side, row + 53);
        const { model, mesh, lodMesh, speciesIdx, crownRadius: baseCrownR } = pool[Math.floor(hash01(i, side, row + 37) * pool.length) % pool.length];
        const activeMesh = row === 0 ? mesh : lodMesh;
        const scale = (row === 0 ? 0.96 : 1.10) + shadeSeed * 0.45;
        const crownRadius = baseCrownR * scale;
        const minClear = crownRadius + 2.0;

        const baseOff =
          row === 0
            ? barAtSide + minClear
            : row === 1
              ? barAtSide + Math.max(minClear + 4.5, isClosedWall ? 9.0 : 12.5)
              : row === 2
                ? barAtSide + Math.max(minClear + 12, 20)
                : row === 3
                  ? barAtSide + Math.max(minClear + 24, 34)
                  : barAtSide + Math.max(minClear + 36, 48);
        const lateralJitter = hash01(i, side, row + 11) * (row === 0 ? (isClosedWall ? 2.6 : 5) : 9);
        const alongJitter = (hash01(i, side, row + 23) - 0.5) * 10;
        const offset = Math.max(barAtSide + minClear, baseOff + lateralJitter);

        const treeX = point[0] + nx * side * offset + tx * alongJitter;
        const treeZ =
          (point.length >= 3 ? point[2] : point[1]) +
          nz * side * offset +
          tz * alongJitter;

        if (isExcluded(treeX, treeZ)) continue;
        const terrainHit = sampleTerrain(treeX, treeZ);
        if (terrainHit.dist < terrainHit.barMax + minClear) continue;

        const tintRoll = hash01(i, side, row + 89);
        const tintIdx =
          tintRoll < 0.10
            ? 5
            : Math.floor(hash01(i, side, row + 97) * 5) % 5;
        const tint = forestTints[tintIdx];
        const lumMult = 0.84 + 0.32 * hash01(i, side, row + 103);
        const rot = hash01(i, side, row + 71) * Math.PI * 2;
        const castShadow = row === 0 && (i % 8 === 2);
        const tier = castShadow ? 0 : row === 0 ? 1 : 2;
        const trunkFoot = 0.9 * scale;
        const groundMinY = Math.min(terrainHit.y, sampleTerrain(treeX + trunkFoot, treeZ).y, sampleTerrain(treeX - trunkFoot, treeZ).y, sampleTerrain(treeX, treeZ + trunkFoot).y, sampleTerrain(treeX, treeZ - trunkFoot).y);
        const treeBaseY = groundMinY - (row === 0 ? 0.45 : 0.60);
        if (instForest) {
          instForest.add(chunkIdx, speciesIdx, tier, treeX, treeBaseY, treeZ, scale, rot, tint, lumMult);
        } else {
          const targetMb = castShadow ? getChunkMb(frontChunks, chunkIdx) : row === 0 ? getChunkMb(midChunks, chunkIdx) : getChunkMb(backChunks, chunkIdx);
          addTreeInstance(targetMb, activeMesh, model, treeX, treeBaseY, treeZ, scale, rot, tint, lumMult);
        }

        // Arbustos altos / sotobosque denso en la linde del bosque + helechos bajos junto al guardarraíl
        if (row === 0 && hash01(i, side, 131) < 0.92) {
          const bushRadius = 1.7 + hash01(i, side, 157) * 1.6;
          const bushHeight = 1.5 + hash01(i, side, 163) * 1.8;
          const bushClear = bushRadius * 1.2 + 1.5;
          const bushOff = Math.max(barAtSide + bushClear, offset - (2.2 + hash01(i, side, 137) * 2.8));
          const bushAlong = alongJitter + (hash01(i, side, 149) - 0.5) * 5.0;
          const bx = point[0] + nx * side * bushOff + tx * bushAlong;
          const bz =
            (point.length >= 3 ? point[2] : point[1]) +
            nz * side * bushOff +
            tz * bushAlong;
          if (!isExcluded(bx, bz)) {
            const bHit = sampleTerrain(bx, bz);
            if (bHit.dist >= bHit.barMax + bushClear) {
              const bFoot = bushRadius * 0.7;
              const bushGroundY = Math.min(
                bHit.y,
                sampleTerrain(bx + bFoot, bz).y,
                sampleTerrain(bx - bFoot, bz).y,
                sampleTerrain(bx, bz + bFoot).y,
                sampleTerrain(bx, bz - bFoot).y,
              );
              const bushBaseY = bushGroundY - 0.25;
              if (bushBuilder) {
                bushBuilder.addCluster(
                  chunkIdx,
                  bx,
                  bushBaseY,
                  bz,
                  bushRadius,
                  bushHeight,
                  shadeSeed,
                  tint,
                );
              }
            }
          }
          // Segunda capa baja de helechos/matorral pegada tras la valla (elimina el corte plano césped->tronco)
          if (bushBuilder && hash01(i, side, 173) < 0.62) {
            const lowR = 0.95 + hash01(i, side, 179) * 0.75;
            const lowH = 0.65 + hash01(i, side, 181) * 0.65;
            const lowOff = barAtSide + lowR + 1.45 + hash01(i, side, 191) * 1.4;
            const lx = point[0] + nx * side * lowOff + tx * (alongJitter + 2.1);
            const lz =
              (point.length >= 3 ? point[2] : point[1]) +
              nz * side * lowOff +
              tz * (alongJitter + 2.1);
            if (!isExcluded(lx, lz)) {
              const lHit = sampleTerrain(lx, lz);
              if (lHit.dist >= lHit.barMax + lowR + 1.1) {
                bushBuilder.addCluster(chunkIdx, lx, lHit.y - 0.12, lz, lowR, lowH, hash01(i, side, 193), tint);
              }
            }
          }
        }
      }
    }
  }

  // Bosque real (modelos de models/trees/) justo detrás de la valla exterior de las escapatorias (ej. Les Combes)
  if (Array.isArray(trk.escapeIslands)) {
    const catmullPts = (pts, steps) => {
      const out = [];
      for (let i = 0; i < pts.length - 1; i++) {
        const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
        for (let k = 0; k < steps; k++) {
          const u = k / steps, u2 = u * u, u3 = u2 * u;
          out.push([
            0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * u + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * u2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * u3),
            0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * u + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * u2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * u3),
          ]);
        }
      }
      out.push(pts[pts.length - 1]);
      return out;
    };
    const bypassChunk = Math.floor(chunkCount * 0.45);
    for (const isl of trk.escapeIslands) {
      if (!isl || !Array.isArray(isl.escapeWaypoints) || isl.escapeWaypoints.length < 3) continue;
      const halfRW = (isl.roadWidth ?? 10.5) * 0.5;
      const ePts = catmullPts(isl.escapeWaypoints, 5);
      for (let i = 0; i < ePts.length; i++) {
        const pPrev = ePts[Math.max(0, i - 1)];
        const pNext = ePts[Math.min(ePts.length - 1, i + 1)];
        const dx = pNext[0] - pPrev[0], dz = pNext[1] - pPrev[1];
        const len = Math.hypot(dx, dz) || 1;
        const enx = dz / len, enz = -dx / len; // exterior izquierdo de la escapatoria
        for (let row = 0; row < 3; row++) {
          const dOff = halfRW + 8.5 + row * 9.0 + hash01(i, row, 211) * 4.5;
          const tx = ePts[i][0] + enx * dOff;
          const tz = ePts[i][1] + enz * dOff;
          if (isExcluded(tx, tz)) continue;
          const tHit = sampleTerrain(tx, tz);
          const shadeSeed = hash01(i, row, 223);
          const tint = forestTints[Math.floor(hash01(i, row, 227) * 5) % 5];
          const lumMult = 0.85 + 0.30 * hash01(i, row, 229);
          const mIdx = Math.floor(hash01(i, row, 233) * treeMeshes.length) % treeMeshes.length;
          const { model, mesh, lodMesh } = treeMeshes[mIdx];
          const scale = (row === 0 ? 1.0 : 1.15) + shadeSeed * 0.42;
          const rot = hash01(i, row, 239) * Math.PI * 2;
          if (instForest) {
            instForest.add(bypassChunk, mIdx, row === 0 && i % 2 === 0 ? 0 : row === 0 ? 1 : 2, tx, tHit.y - 0.35, tz, scale, rot, tint, lumMult);
          } else {
            const targetMb = row === 0 && i % 2 === 0 ? getChunkMb(frontChunks, bypassChunk) : getChunkMb(backChunks, bypassChunk);
            addTreeInstance(targetMb, row === 0 ? mesh : lodMesh, model, tx, tHit.y - 0.35, tz, scale, rot, tint, lumMult);
          }
          if (row === 0 && bushBuilder) {
            const bx = ePts[i][0] + enx * (halfRW + 5.6);
            const bz = ePts[i][1] + enz * (halfRW + 5.6);
            const bHit = sampleTerrain(bx, bz);
            bushBuilder.addCluster(bypassChunk, bx, bHit.y, bz, 2.2, 2.0, shadeSeed, tint);
          }
        }
      }
    }
  }

  if (instForest) {
    instForest.upload();
  } else {
    for (let c = 0; c < chunkCount; c++) {
      if (frontChunks[c] && frontChunks[c].ni > 0) set.add(frontChunks[c].upload(), 0, 3, 420);
      if (midChunks[c] && midChunks[c].ni > 0) set.add(midChunks[c].upload(), 0, 1, 680);
      if (backChunks[c] && backChunks[c].ni > 0) set.add(backChunks[c].upload(), 0, 1, 520);
    }
  }
  if (bushBuilder) bushBuilder.upload();
}
