"use strict";
/**
 * scripts/track-pipeline/lib/barrier-geometry.mjs
 * Utilidades geométricas 2D para barreras: proyección angular en horquillas,
 * prevención de cruces de guardarraíl sobre la pista y suavizado de pendientes.
 *
 * Responsabilidad Única (SRP):
 * - Resolver la intersección 2D de muros angulares (entrada -> esquina redondeada -> salida).
 * - Recortar muros que invadirían otro tramo del trazado (ej. chicanes cerradas).
 * - Limitar el salto máximo por muestra de barL/barR.
 */

const round2 = (v) => Number(v.toFixed(2));

/**
 * Calcula la intersección de dos rectas 2D P1 + t*V1 y P2 + u*V2.
 * @param {number} x1 - X de P1.
 * @param {number} z1 - Z de P1.
 * @param {number} vx1 - VX de V1.
 * @param {number} vz1 - VZ de V1.
 * @param {number} x2 - X de P2.
 * @param {number} z2 - Z de P2.
 * @param {number} vx2 - VX de V2.
 * @param {number} vz2 - VZ de V2.
 * @returns {[number, number] | null}
 */
export function intersectLines2D(x1, z1, vx1, vz1, x2, z2, vx2, vz2) {
  const det = vx1 * vz2 - vz1 * vx2;
  if (Math.abs(det) < 1e-6) return null;
  const dx = x2 - x1;
  const dz = z2 - z1;
  const t = (dx * vz2 - dz * vx2) / det;
  return [x1 + t * vx1, z1 + t * vz1];
}

/**
 * Intersecta un rayo 2D (ox, oz) + d*(nx, nz) con un segmento [ax, az] -> [bx, bz].
 * @param {number} ox - Origen X del rayo.
 * @param {number} oz - Origen Z del rayo.
 * @param {number} nx - Dirección X del rayo.
 * @param {number} nz - Dirección Z del rayo.
 * @param {number} ax - Inicio X del segmento.
 * @param {number} az - Inicio Z del segmento.
 * @param {number} bx - Fin X del segmento.
 * @param {number} bz - Fin Z del segmento.
 * @returns {number} Distancia positiva d o Infinity.
 */
export function raySegmentHit(ox, oz, nx, nz, ax, az, bx, bz) {
  const sx = bx - ax;
  const sz = bz - az;
  const det = nx * (-sz) - nz * (-sx);
  if (Math.abs(det) < 1e-7) return Infinity;
  const rx = ax - ox;
  const rz = az - oz;
  const d = (rx * (-sz) - rz * (-sx)) / det;
  const u = (nx * rz - nz * rx) / det;
  return d > 0 && u >= -1e-4 && u <= 1 + 1e-4 ? d : Infinity;
}

/**
 * Calcula la pose 2D (x, z, tx, tz, nx, nz) para el índice i de una polilínea cerrada.
 * @param {Array<Array<number>>} points - Puntos 3D [x, y, z].
 * @param {number} idx - Índice de muestra.
 * @returns {{ x: number, z: number, tx: number, tz: number, nx: number, nz: number }}
 */
export function samplePose2D(points, idx) {
  const n = points.length;
  const i = ((idx % n) + n) % n;
  const p = points[i];
  const p0 = points[(i - 1 + n) % n];
  const p1 = points[(i + 1) % n];
  const dx = p1[0] - p0[0];
  const dz = p1[2] - p0[2];
  const len = Math.hypot(dx, dz) || 1;
  const tx = dx / len;
  const tz = dz / len;
  return { x: p[0], z: p[2], tx, tz, nx: -tz, nz: tx };
}

/**
 * Aplica envolventes geométricas de muro en ángulo (entrada -> esquina redondeada -> salida).
 * @param {Array<Array<number>>} points - Puntos 3D del trazado.
 * @param {number} ds - Paso longitudinal en metros.
 * @param {Array<number>} bar - Array barL o barR (modificado in-place).
 * @param {Array<number>} road - Array roadL o roadR.
 * @param {Array<object>} angles - Lista de definiciones de ángulo exterior.
 * @param {number} side - Lado (-1 izquierda, +1 derecha).
 * @returns {void}
 */
export function applyBarrierAngles(points, ds, bar, road, angles, side) {
  const n = points.length;
  for (const ang of angles || []) {
    const i0 = Math.round(ang.sEntry / ds) % n;
    const i1 = Math.round(ang.sExit / ds) % n;
    const pIn = samplePose2D(points, i0);
    const pOut = samplePose2D(points, i1);
    const dIn = ang.entryWallD ?? bar[i0];
    const dOut = ang.exitWallD ?? bar[i1];

    const aX = pIn.x + pIn.nx * side * dIn;
    const aZ = pIn.z + pIn.nz * side * dIn;
    const bX = pOut.x + pOut.nx * side * dOut;
    const bZ = pOut.z + pOut.nz * side * dOut;
    const corner = intersectLines2D(aX, aZ, pIn.tx, pIn.tz, bX, bZ, pOut.tx, pOut.tz);
    if (!corner) continue;

    const bevel = ang.cornerRadius ?? 18;
    const vInLen = Math.hypot(corner[0] - aX, corner[1] - aZ) || 1;
    const vOutLen = Math.hypot(bX - corner[0], bZ - corner[1]) || 1;
    const bIn = Math.min(bevel, vInLen * 0.45);
    const bOut = Math.min(bevel, vOutLen * 0.45);
    const c1 = [corner[0] - ((corner[0] - aX) / vInLen) * bIn, corner[1] - ((corner[1] - aZ) / vInLen) * bIn];
    const c2 = [corner[0] + ((bX - corner[0]) / vOutLen) * bOut, corner[1] + ((bZ - corner[1]) / vOutLen) * bOut];

    const poly = [[aX, aZ]];
    for (let k = 0; k <= 8; k++) {
      const t = k / 8;
      const omt = 1 - t;
      poly.push([
        omt * omt * c1[0] + 2 * omt * t * corner[0] + t * t * c2[0],
        omt * omt * c1[1] + 2 * omt * t * corner[1] + t * t * c2[1],
      ]);
    }
    poly.push([bX, bZ]);

    const maxD = ang.maxD ?? 65;
    const steps = ((i1 - i0 + n) % n) + 1;
    for (let k = 0; k < steps; k++) {
      const idx = (i0 + k) % n;
      const pose = samplePose2D(points, idx);
      const nx = pose.nx * side;
      const nz = pose.nz * side;
      let bestHit = Infinity;
      for (let sIdx = 0; sIdx < poly.length - 1; sIdx++) {
        const hit = raySegmentHit(
          pose.x, pose.z, nx, nz,
          poly[sIdx][0], poly[sIdx][1], poly[sIdx + 1][0], poly[sIdx + 1][1],
        );
        if (hit < bestHit) bestHit = hit;
      }
      if (Number.isFinite(bestHit)) {
        bar[idx] = round2(Math.max(road[idx] + 2.0, Math.min(maxD, bestHit)));
      }
    }
  }
}

/**
 * Recorta barL/barR si algún punto del muro invade la calzada de otro tramo del circuito.
 * @param {Array<Array<number>>} points - Puntos 3D del trazado.
 * @param {Array<number>} roadL - Semiancho izquierdo.
 * @param {Array<number>} roadR - Semiancho derecho.
 * @param {Array<number>} bar - Array barL o barR (modificado in-place).
 * @param {number} side - Lado (-1 izquierda, +1 derecha).
 * @returns {void}
 */
export function clampBarriersAgainstTrack(points, roadL, roadR, bar, side) {
  const n = points.length;
  for (let i = 0; i < n; i++) {
    const pose = samplePose2D(points, i);
    const nx = pose.nx * side;
    const nz = pose.nz * side;
    const minBar = (side < 0 ? roadL[i] : roadR[i]) + 1.5;
    let limit = bar[i];
    for (let j = 0; j < n; j += 2) {
      if (Math.min(Math.abs(i - j), n - Math.abs(i - j)) < 14) continue;
      const dx = points[j][0] - pose.x;
      const dz = points[j][2] - pose.z;
      const along = dx * nx + dz * nz;
      if (along <= 0 || along >= limit + 12) continue;
      const perp = Math.abs(dx * pose.tx + dz * pose.tz);
      const clearance = Math.max(roadL[j], roadR[j]) + 3.5;
      if (perp < clearance) {
        const safeD = along - clearance;
        if (safeD < limit) limit = Math.max(minBar, safeD);
      }
    }
    if (limit < bar[i]) bar[i] = round2(limit);
  }
  // Evitar pliegues invertidos en el interior de horquillas/chicanes cerradas
  for (let pass = 0; pass < 4; pass++) {
    for (let i = 0; i < n; i++) {
      const iNext = (i + 1) % n;
      const p0 = samplePose2D(points, i);
      const p1 = samplePose2D(points, iNext);
      const bx0 = p0.x + p0.nx * side * bar[i];
      const bz0 = p0.z + p0.nz * side * bar[i];
      const bx1 = p1.x + p1.nx * side * bar[iNext];
      const bz1 = p1.z + p1.nz * side * bar[iNext];
      const segDx = bx1 - bx0;
      const segDz = bz1 - bz0;
      const dotFwd = segDx * p0.tx + segDz * p0.tz;
      if (dotFwd < 0.25) {
        const min0 = (side < 0 ? roadL[i] : roadR[i]) + 0.5;
        const min1 = (side < 0 ? roadL[iNext] : roadR[iNext]) + 0.5;
        bar[i] = round2(Math.max(min0, bar[i] * 0.72));
        bar[iNext] = round2(Math.max(min1, bar[iNext] * 0.72));
      }
    }
  }
  // Suavizar saltos descendentes bruscos (> 15.5 m) sin elevar ningún vértice ya acotado
  for (let pass = 0; pass < 4; pass++) {
    for (let i = 0; i < n; i++) {
      const prev = bar[(i - 1 + n) % n];
      const next = bar[(i + 1) % n];
      const minBar = (side < 0 ? roadL[i] : roadR[i]) + 0.5;
      const ceil = Math.max(minBar, Math.min(prev, next) + 15.5);
      if (bar[i] > ceil) bar[i] = round2(ceil);
    }
  }
}

/**
 * Limita la pendiente máxima entre muestras adyacentes de barL/barR en un bucle cerrado.
 * @param {Array<number>} bar - Array de distancias de barrera (modificado in-place).
 * @param {Array<number>} road - Array de semianchos de calzada.
 * @param {number} [maxStepM=4.0] - Cambio máximo permitido por muestra.
 * @returns {void}
 */
export function enforceSmoothBarriers(bar, road, maxStepM = 4.0) {
  const n = bar.length;
  for (let pass = 0; pass < 6; pass++) {
    for (let i = 0; i < n; i++) {
      const prev = bar[(i - 1 + n) % n];
      const next = bar[(i + 1) % n];
      const floor = Math.max(prev - maxStepM, next - maxStepM, road[i] + 0.5);
      if (bar[i] < floor) bar[i] = round2(floor);
    }
  }
}

/**
 * Acota el muro de pista en el tramo de entrada a boxes (entryS..laneS0) para evitar
 * que una escapatoria previa invada el corredor de boxes.
 * @param {Array<number>} bar - Array de barrera del lado del pit (modificado in-place).
 * @param {Array<number>} road - Array de semianchos de calzada de ese lado.
 * @param {object|null} pit - Especificación de pit lane.
 * @param {number} ds - Paso de muestreo en metros.
 * @returns {void}
 */
export function clampPitEntryBarriers(bar, road, pit, ds) {
  if (!pit || !Number.isFinite(pit.entryS) || !Number.isFinite(pit.laneS0)) return;
  const n = bar.length;
  const totalL = n * ds;
  const maxD = Math.max((pit.outerD || 24.0) + 5.0, 33.0);
  const span = (((pit.laneS0 - pit.entryS) % totalL) + totalL) % totalL;
  const steps = Math.ceil(span / ds);
  for (let k = 0; k <= steps; k++) {
    const idx = Math.round((((pit.entryS + k * ds) % totalL) + totalL) % totalL / ds) % n;
    const minD = road[idx] + 0.5;
    if (bar[idx] > maxD) bar[idx] = round2(Math.max(minD, maxD));
  }
}
