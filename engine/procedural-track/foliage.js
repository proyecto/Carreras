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
    typeof VegetationFactory !== "undefined" &&
    typeof VegetationFactory.vegGenTree === "function"
      ? treeModels.map((model) => {
          const mesh = VegetationFactory.vegGenTree(model.params, model.seed);
          return {
            model,
            mesh,
            crownRadius: _computeTreeCrownRadius(mesh),
          };
        })
      : [];

  // Zonas de exclusión absolutas en mundo (x, z, r²): gradas, edificio de boxes y carril de boxes
  // Garantiza que nunca aparezca un árbol debajo o dentro de una grada o boxes.
  const exclusionDiscs = [];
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

  const addBushCluster = (targetMb, x, y, z, radius, height, seedVal, tint) => {
    // 2 matas bajas de sotobosque/helecho (~16 tris totales) para romper la linde entre pradera y tronco
    for (let b = 0; b < 2; b++) {
      const ang = seedVal * 6.28 + b * 2.4;
      const dist = b === 0 ? 0 : radius * 0.55;
      const bx = x + Math.cos(ang) * dist;
      const bz = z + Math.sin(ang) * dist;
      const br = radius * (b === 0 ? 1.0 : 0.72);
      const bh = height * (b === 0 ? 1.0 : 0.78);
      const col = [
        Math.min(1, 0.13 * tint[0] * (0.85 + 0.25 * b)),
        Math.min(1, 0.27 * tint[1] * (0.88 + 0.22 * b)),
        Math.min(1, 0.09 * tint[2] * (0.85 + 0.20 * b)),
      ];
      targetMb.mat(5).color(col[0], col[1], col[2], 1);
      const segs = 5;
      const yMid = y + bh * 0.52;
      const yTop = y + bh;
      const topIdx = targetMb.v(bx, yTop, bz, 0, 1, 0, 0.5, 0.5);
      const ring = [];
      for (let k = 0; k < segs; k++) {
        const a = ang + (k / segs) * Math.PI * 2;
        const jr = br * (0.82 + 0.32 * hash01(seedVal * 31, k, b));
        const ca = Math.cos(a),
          sa = Math.sin(a);
        ring.push(targetMb.v(bx + ca * jr, yMid, bz + sa * jr, ca * 0.85, 0.5, sa * 0.85, 0, 0));
      }
      const botRing = [];
      for (let k = 0; k < segs; k++) {
        const a = ang + (k / segs) * Math.PI * 2;
        const jr = br * 0.68;
        const ca = Math.cos(a),
          sa = Math.sin(a);
        botRing.push(targetMb.v(bx + ca * jr, y - 0.12, bz + sa * jr, ca, -0.2, sa, 0, 0));
      }
      for (let k = 0; k < segs; k++) {
        const kn = (k + 1) % segs;
        targetMb.tri(topIdx, ring[kn], ring[k]);
        targetMb.tri(ring[k], ring[kn], botRing[kn]);
        targetMb.tri(ring[k], botRing[kn], botRing[k]);
      }
    }
  };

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

  // Paso de 3 muestras (~12 m) y hasta 4 filas densas escalonadas para formar un muro real de bosque
  const step = 3;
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

      const barAtSide = Math.max(
        barEdgeAt(i - 1, side),
        barEdgeAt(i, side),
        barEdgeAt(i + 1, side),
      );
      const wallPlaneY = point.length >= 3 ? point[1] : 55;
      const isClosedWall = density >= 0.92;
      const rows = isClosedWall ? 5 : density >= 0.72 ? 4 : density >= 0.35 ? 2 : 1;
      for (let row = 0; row < rows; row++) {
        const rnd = hash01(i, side, row + 1);
        const threshold =
          row === 0
            ? Math.min(0.98, density * 1.15)
            : row === 1
              ? Math.min(0.95, density * 1.05)
              : row === 2
                ? Math.min(0.92, density * 0.95)
                : Math.min(0.86, density * 0.85);
        if (rnd > threshold) continue;

        const shadeSeed = hash01(i, side, row + 53);
        const modelIndex =
          Math.floor(hash01(i, side, row + 37) * treeMeshes.length) %
          treeMeshes.length;
        const { model, mesh, crownRadius: baseCrownR } = treeMeshes[modelIndex];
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
        const targetMb = castShadow
          ? getChunkMb(frontChunks, chunkIdx)
          : getChunkMb(backChunks, chunkIdx);
        const trunkFoot = 0.9 * scale;
        const groundMinY = Math.min(
          terrainHit.y,
          sampleTerrain(treeX + trunkFoot, treeZ).y,
          sampleTerrain(treeX - trunkFoot, treeZ).y,
          sampleTerrain(treeX, treeZ + trunkFoot).y,
          sampleTerrain(treeX, treeZ - trunkFoot).y,
        );
        const treeBaseY =
          row === 0
            ? Math.max(wallPlaneY, groundMinY - 0.35)
            : Math.max(wallPlaneY, terrainHit.y >= wallPlaneY - 1.0 ? groundMinY - 0.45 : groundMinY - 0.55);
        addTreeInstance(
          targetMb,
          mesh,
          model,
          treeX,
          treeBaseY,
          treeZ,
          scale,
          rot,
          tint,
          lumMult,
        );

        // Arbustos altos / sotobosque denso en la linde del bosque para cerrar el horizonte tras la valla
        if (row === 0 && hash01(i, side, 131) < 0.88) {
          const bushRadius = 1.8 + hash01(i, side, 157) * 1.6;
          const bushHeight = 1.6 + hash01(i, side, 163) * 1.8;
          const bushClear = bushRadius * 1.45 + 2.0;
          const bushOff = Math.max(barAtSide + bushClear, offset - (1.8 + hash01(i, side, 137) * 2.5));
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
              const bushBaseY = Math.max(wallPlaneY, bushGroundY - 0.25);
              addBushCluster(
                getChunkMb(backChunks, chunkIdx),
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
          const { model, mesh } = treeMeshes[mIdx];
          const scale = (row === 0 ? 1.0 : 1.15) + shadeSeed * 0.42;
          const rot = hash01(i, row, 239) * Math.PI * 2;
          const targetMb = row === 0 && i % 2 === 0
            ? getChunkMb(frontChunks, bypassChunk)
            : getChunkMb(backChunks, bypassChunk);
          addTreeInstance(targetMb, mesh, model, tx, tHit.y - 0.35, tz, scale, rot, tint, lumMult);
          if (row === 0) {
            const bx = ePts[i][0] + enx * (halfRW + 5.6);
            const bz = ePts[i][1] + enz * (halfRW + 5.6);
            const bHit = sampleTerrain(bx, bz);
            addBushCluster(getChunkMb(backChunks, bypassChunk), bx, bHit.y, bz, 2.2, 2.0, shadeSeed, tint);
          }
        }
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
