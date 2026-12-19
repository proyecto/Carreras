"use strict";
/*
 * scripts/lib/tracks/jersey-barriers.mjs
 * Generador reutilizable de bloques prefabricados 3D de hormigón tipo New Jersey
 * con juntas de dilatación y franjas de seguridad pintadas (roja/blanca).
 */

export const JERSEY_PROF = [
  [0.0, 0.0],
  [0.0, 0.09],
  [-0.16, 0.34],
  [-0.21, 1.08],
  [-0.43, 1.08],
  [-0.48, 0.34],
  [-0.64, 0.09],
  [-0.64, 0.0],
];

export function addJerseyBlock(
  concretePrim,
  ax,
  az,
  bx,
  bz,
  nx,
  nz,
  accentPrim,
  bothSidesStripe = false,
) {
  let x0 = ax, z0 = az, x1 = bx, z1 = bz;
  const sx = x1 - x0, sz = z1 - z0;
  const len = Math.hypot(sx, sz);
  if (len < 0.25) return;
  let tx = sx / len, tz = sz / len;
  if (-tz * nx + tx * nz < 0) {
    x0 = bx; z0 = bz; x1 = ax; z1 = az;
    tx = -tx; tz = -tz;
  }
  const nLen = Math.hypot(nx, nz) || 1;
  const unx = nx / nLen, unz = nz / nLen;
  const gap = Math.min(0.04, len * 0.08);
  const pAx = x0 + tx * gap, pAz = z0 + tz * gap;
  const pBx = x1 - tx * gap, pBz = z1 - tz * gap;

  const ringA = JERSEY_PROF.map(([no, y]) => [pAx + no * unx, y, pAz + no * unz]);
  const ringB = JERSEY_PROF.map(([no, y]) => [pBx + no * unx, y, pBz + no * unz]);

  for (let k = 0; k < JERSEY_PROF.length - 1; k++) {
    concretePrim.addQuad(ringA[k], ringB[k], ringB[k + 1], ringA[k + 1]);
  }
  concretePrim.addQuad(ringB[0], ringB[1], ringB[6], ringB[7]);
  concretePrim.addQuad(ringB[1], ringB[2], ringB[5], ringB[6]);
  concretePrim.addQuad(ringB[2], ringB[3], ringB[4], ringB[5]);
  concretePrim.addQuad(ringA[7], ringA[6], ringA[1], ringA[0]);
  concretePrim.addQuad(ringA[6], ringA[5], ringA[2], ringA[1]);
  concretePrim.addQuad(ringA[5], ringA[4], ringA[3], ringA[2]);

  if (accentPrim) {
    const sLoA = [pAx + -0.184 * unx, 0.84, pAz + -0.184 * unz];
    const sLoB = [pBx + -0.184 * unx, 0.84, pBz + -0.184 * unz];
    const sHiA = [pAx + -0.197 * unx, 1.03, pAz + -0.197 * unz];
    const sHiB = [pBx + -0.197 * unx, 1.03, pBz + -0.197 * unz];
    accentPrim.addQuad(sLoA, sLoB, sHiB, sHiA);
    if (bothSidesStripe) {
      const iLoA = [pAx + -0.456 * unx, 0.84, pAz + -0.456 * unz];
      const iLoB = [pBx + -0.456 * unx, 0.84, pBz + -0.456 * unz];
      const iHiA = [pAx + -0.443 * unx, 1.03, pAz + -0.443 * unz];
      const iHiB = [pBx + -0.443 * unx, 1.03, pBz + -0.443 * unz];
      accentPrim.addQuad(iLoB, iLoA, iHiA, iHiB);
    }
  }
}

export function addJerseyLine(
  concretePrim,
  redPrim,
  whitePrim,
  x0,
  z0,
  x1,
  z1,
  nx,
  nz,
  bothSidesStripe = false,
  startIdx = 0,
  blockLenM = 4.2,
) {
  const totalDist = Math.hypot(x1 - x0, z1 - z0);
  const nBlocks = Math.max(1, Math.round(totalDist / blockLenM));
  for (let b = 0; b < nBlocks; b++) {
    const t0 = b / nBlocks;
    const t1 = (b + 1) / nBlocks;
    const accent = (startIdx + b) % 2 === 0 ? redPrim : whitePrim;
    addJerseyBlock(
      concretePrim,
      x0 + (x1 - x0) * t0,
      z0 + (z1 - z0) * t0,
      x0 + (x1 - x0) * t1,
      z0 + (z1 - z0) * t1,
      nx,
      nz,
      accent,
      bothSidesStripe,
    );
  }
}
