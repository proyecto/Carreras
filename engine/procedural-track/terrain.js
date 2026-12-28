"use strict";
/**
 * terrain.js - Generador de la malla 3D de terreno continuo y horizonte lejano.
 * Responsabilidad Única (SRP):
 * - Construir la cuadrícula de terreno esculpida bajo la pista, arcenes y escapatorias.
 * - Generar los anillos perimetrales de horizonte lejano integrados con el relieve del circuito.
 */

/**
 * Construye la malla de terreno continuo y el horizonte exterior del circuito procedural.
 * @param {any} ctx Contexto geométrico creado por createProceduralTrackContext.
 * @param {any} set MeshSet destino donde se registran los lotes del terreno.
 * @returns {void}
 */
function buildProceduralTerrain(ctx, set) {
  const { minX, maxX, minZ, maxZ, sampleBaseTerrain } = ctx;
  const smoothstep01 = (a, b, x) => {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  // Malla interior de alta resolución (~10 m por celda cerca de la pista) + 4 anillos de horizonte
  const pad = 140;
  const x0 = minX - pad,
    x1 = maxX + pad,
    z0 = minZ - pad,
    z1 = maxZ + pad;
  const gridCols = 204;
  const gridRows = 204;
  const stepX = (x1 - x0) / gridCols;
  const stepZ = (z1 - z0) / gridRows;
  const gridY = new Float32Array((gridCols + 1) * (gridRows + 1));
  const gridDist = new Float32Array((gridCols + 1) * (gridRows + 1));
  const gridBar = new Float32Array((gridCols + 1) * (gridRows + 1));
  for (let j = 0; j <= gridRows; j++) {
    const z = z0 + j * stepZ;
    for (let i = 0; i <= gridCols; i++) {
      const x = x0 + i * stepX;
      const idx = j * (gridCols + 1) + i;
      const s = sampleBaseTerrain(x, z);
      gridY[idx] = s.y;
      gridDist[idx] = s.dist;
      gridBar[idx] = s.barMax;
    }
  }

  const terrainMb = new MeshBuilder((gridCols + 1) * (gridRows + 1));
  const useGrassTex = typeof addTexturedProceduralBatch === "function";
  terrainMb.mat(useGrassTex ? 0 : 5, 235, 0, 0);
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
      const lift = useGrassTex ? 1.24 : 1.0;
      terrainMb.color(
        (0.115 - 0.035 * forestMix) * shade * lift,
        (0.185 - 0.045 * forestMix) * shade * lift,
        (0.048 - 0.012 * forestMix) * shade * lift,
      );
      terrainMb.v(x, y, z, nx / nLen, ny / nLen, nz / nLen, x * 0.055, z * 0.055);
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
      const bMin = Math.min(
        gridBar[a],
        gridBar[a + strideRow],
        gridBar[a + strideRow + 1],
        gridBar[a + 1],
      );
      // Omitir celdas completamente dentro de la franja de asfalto/escapatoria
      if (dMax < Math.max(12, bMin - 2)) continue;
      terrainMb.quadI(a, a + strideRow, a + strideRow + 1, a + 1);
    }
  }
  // Faldón de pradera continua hasta ~2.6 km (plano y sin muro vertical) para fundirse invisiblemente con el cielo
  const cx = (x0 + x1) * 0.5;
  const cz = (z0 + z1) * 0.5;
  const halfX = (x1 - x0) * 0.5;
  const halfZ = (z1 - z0) * 0.5;
  const ringSegs = 64;
  const ringRadii = [1.0, 1.45, 2.2, 3.8];
  const ringBase = [];
  const liftFar = useGrassTex ? 1.24 : 1.0;
  for (let ri = 0; ri < ringRadii.length; ri++) {
    const rScale = ringRadii[ri];
    const startIdx = terrainMb.nv;
    ringBase.push(startIdx);
    for (let si = 0; si < ringSegs; si++) {
      const ang = (si / ringSegs) * Math.PI * 2;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      const boxScale = 1 / Math.max(Math.abs(ca), Math.abs(sa), 1e-4);
      const bx = cx + ca * boxScale * halfX;
      const bz = cz + sa * boxScale * halfZ;
      const px = ri === 0 ? bx : cx + (bx - cx) * rScale;
      const pz = ri === 0 ? bz : cz + (bz - cz) * rScale;
      const baseS = sampleBaseTerrain(bx, bz);
      const drop = ri === 0 ? 0 : ri === 1 ? -0.6 : ri === 2 ? -2.2 : -6.5;
      const py = baseS.y + drop;
      terrainMb.color(0.08 * liftFar, 0.14 * liftFar, 0.036 * liftFar);
      terrainMb.v(px, py, pz, 0, 1, 0, px * 0.055, pz * 0.055);
    }
  }
  for (let ri = 0; ri < ringRadii.length - 1; ri++) {
    const b0 = ringBase[ri];
    const b1 = ringBase[ri + 1];
    for (let si = 0; si < ringSegs; si++) {
      const sNext = (si + 1) % ringSegs;
      terrainMb.quadI(b0 + si, b1 + si, b1 + sNext, b0 + sNext);
    }
  }
  // Malla de alta resolución para taludes/montículos cercanos a pista (ej. talud arbolado de La Source)
  if (
    Array.isArray(ctx.trk.embankments) &&
    ctx.trk.embankments.length > 0 &&
    typeof trackPos === "function"
  ) {
    const pBuf = new Float64Array(5);
    for (const emb of ctx.trk.embankments) {
      if (!emb || !Number.isFinite(emb.s0) || !Number.isFinite(emb.s1)) continue;
      const side = emb.side < 0 ? -1 : 1;
      const ramp = Math.max(8, emb.ramp || 26);
      const sStart = emb.s0 - ramp;
      const sEnd = emb.s1 + ramp;
      const dStart = emb.dStart ?? 12.5;
      const dPeak = emb.dPeak ?? 28;
      const dEnd = emb.dEnd ?? 70;
      const peakSpan = Math.max(4, dPeak - dStart);
      const tailSpan = Math.max(8, dEnd - dPeak);
      const barMargin = emb.barMargin ?? 1.2;
      const embHeight = emb.height ?? 6.5;
      const nS = Math.max(16, Math.ceil((sEnd - sStart) / 4));
      const nD = 10;
      const vertCount = (nS + 1) * nD;
      const posX = new Float32Array(vertCount);
      const posY = new Float32Array(vertCount);
      const posZ = new Float32Array(vertCount);
      const colR = new Float32Array(vertCount);
      const colG = new Float32Array(vertCount);
      const colB = new Float32Array(vertCount);
      for (let is = 0; is <= nS; is++) {
        const s = sStart + ((sEnd - sStart) * is) / nS;
        const barD = Math.max(
          ctx.barOffsetSmoothAt(s, side),
          ctx.railDistanceAt(s, side),
        );
        const localDStart = Math.max(dStart, barD + barMargin);
        const localDPeak = localDStart + peakSpan;
        const localDEnd = localDPeak + tailSpan;
        const dStops = [
          Math.max(barD + 0.55, localDStart - 0.5),
          localDStart,
          localDStart + peakSpan * 0.22,
          localDStart + peakSpan * 0.48,
          localDStart + peakSpan * 0.74,
          localDPeak,
          localDPeak + tailSpan * 0.25,
          localDPeak + tailSpan * 0.55,
          localDPeak + tailSpan * 0.82,
          localDEnd + 4.0,
        ];
        const wS =
          smoothstep01(emb.s0 - ramp, emb.s0 + ramp * 0.5, s) *
          (1 - smoothstep01(emb.s1 - ramp * 0.5, emb.s1 + ramp, s));
        const isEdgeS = is === 0 || is === nS;
        for (let id = 0; id < nD; id++) {
          const dAbs = dStops[id];
          trackPos(s, side * dAbs, pBuf);
          const wx = pBuf[0];
          const wz = pBuf[2];
          const wD =
            dAbs <= localDPeak
              ? smoothstep01(localDStart, localDPeak, dAbs)
              : 1 - smoothstep01(localDPeak, localDEnd, dAbs);
          const baseGround = sampleBaseTerrain(wx, wz).y;
          const edgeSink = isEdgeS || id === 0 || id === nD - 1 ? -0.45 : 0.0;
          const wy = baseGround + embHeight * wS * wD + edgeSink;
          const isSlope = id >= 1 && id <= 4 && wS > 0.2 && wD > 0.08 && wD < 0.90;
          const vi = is * nD + id;
          posX[vi] = wx;
          posY[vi] = wy;
          posZ[vi] = wz;
          colR[vi] = (isSlope ? 0.175 : 0.105) * liftFar;
          colG[vi] = (isSlope ? 0.16 : 0.175) * liftFar;
          colB[vi] = (isSlope ? 0.095 : 0.046) * liftFar;
        }
      }
      const baseV = terrainMb.nv;
      for (let is = 0; is <= nS; is++) {
        const is0 = Math.max(0, is - 1);
        const is1 = Math.min(nS, is + 1);
        for (let id = 0; id < nD; id++) {
          const id0 = Math.max(0, id - 1);
          const id1 = Math.min(nD - 1, id + 1);
          const vS0 = is0 * nD + id;
          const vS1 = is1 * nD + id;
          const vD0 = is * nD + id0;
          const vD1 = is * nD + id1;
          const tsx = posX[vS1] - posX[vS0];
          const tsy = posY[vS1] - posY[vS0];
          const tsz = posZ[vS1] - posZ[vS0];
          const tdx = posX[vD1] - posX[vD0];
          const tdy = posY[vD1] - posY[vD0];
          const tdz = posZ[vD1] - posZ[vD0];
          let nx = side < 0 ? tdy * tsz - tdz * tsy : tsy * tdz - tsz * tdy;
          let ny = side < 0 ? tdz * tsx - tdx * tsz : tsz * tdx - tsx * tdz;
          let nz = side < 0 ? tdx * tsy - tdy * tsx : tsx * tdy - tsy * tdx;
          const nLen = Math.hypot(nx, ny, nz) || 1;
          if (ny < 0) {
            nx = -nx;
            ny = -ny;
            nz = -nz;
          }
          const vi = is * nD + id;
          terrainMb.color(colR[vi], colG[vi], colB[vi]);
          terrainMb.v(
            posX[vi],
            posY[vi],
            posZ[vi],
            nx / nLen,
            ny / nLen,
            nz / nLen,
            posX[vi] * 0.055,
            posZ[vi] * 0.055,
          );
        }
      }
      for (let is = 0; is < nS; is++) {
        for (let id = 0; id < nD - 1; id++) {
          const a = baseV + is * nD + id;
          const b = a + 1;
          const c = a + nD;
          const d = c + 1;
          if (side < 0) {
            terrainMb.quadI(a, c, d, b);
          } else {
            terrainMb.quadI(a, b, d, c);
          }
        }
      }
    }
  }
  if (useGrassTex) {
    addTexturedProceduralBatch(terrainMb, "grass", 5, 1e9, set);
  } else {
    set.add(terrainMb.upload(), 0, 5);
  }
}
