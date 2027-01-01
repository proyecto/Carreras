"use strict";
/**
 * game/physics/physics-collision-cars.js
 * Resolución física elasto-plástica de colisiones coche-a-coche (doble círculo axial) y reglas FIA de alcance.
 *
 * Responsabilidad Única (SRP):
 * - Calcular separación, impulsos lineales/rotacionales y daños por impacto entre dos vehículos.
 * - Aplicar sanciones FIA por colisión por alcance y emitir el evento collision:vehicle.
 */

/**
 * Resuelve la colisión física entre dos vehículos mediante un modelo elasto-plástico de doble círculo axial.
 * @param {object} v1 - Estado físico del primer vehículo.
 * @param {object} v2 - Estado físico del segundo vehículo.
 * @returns {void}
 */
function vehicleCarCollide(v1, v2) {
  if (!v1 || !v2) return;
  const dx = v2.x - v1.x,
    dz = v2.z - v1.z;
  const distSq = dx * dx + dz * dz;
  if (distSq > _colV("collision.carToCar.broadphaseDistSq", 32.0)) return;

  const c1 = Math.cos(v1.yaw),
    s1 = Math.sin(v1.yaw);
  const c2 = Math.cos(v2.yaw),
    s2 = Math.sin(v2.yaw);
  const P1 = v1.vp || VP,
    P2 = v2.vp || VP;
  const invM1 = 1 / Math.max(1, P1.m || VP.m),
    invM2 = 1 / Math.max(1, P2.m || VP.m),
    invMSum = invM1 + invM2;
  const rCol = _colV("collision.carToCar.circleRadiusM", 0.96);
  const dCol = rCol * 2;
  const axOff = _colV("collision.carToCar.axleOffsetM", 1.05);
  const rest = _colV("collision.carToCar.restitution", 0.22);
  const yawTF = _colV("collision.carToCar.yawTorqueFactor", 0.001);

  for (let i = 0; i < 2; i++) {
    const o1 = i === 0 ? axOff : -axOff;
    const x1 = v1.x + c1 * o1,
      z1 = v1.z + s1 * o1;
    for (let j = 0; j < 2; j++) {
      const o2 = j === 0 ? axOff : -axOff;
      const x2 = v2.x + c2 * o2,
        z2 = v2.z + s2 * o2;
      const cx = x2 - x1,
        cz = z2 - z1;
      const cDistSq = cx * cx + cz * cz;
      if (cDistSq < dCol * dCol) {
        const dist = Math.sqrt(cDistSq);
        const nx = cDistSq > 1e-4 ? cx / dist : c1,
          nz = cDistSq > 1e-4 ? cz / dist : s1;
        const pen = dCol - dist;

        v1.x -= nx * pen * (invM1 / invMSum);
        v1.z -= nz * pen * (invM1 / invMSum);
        v2.x += nx * pen * (invM2 / invMSum);
        v2.z += nz * pen * (invM2 / invMSum);

        const cmVx1 = v1.vx * c1 - v1.vy * s1;
        const cmVz1 = v1.vx * s1 + v1.vy * c1;
        const cmVx2 = v2.vx * c2 - v2.vy * s2;
        const cmVz2 = v2.vx * s2 + v2.vy * c2;
        const wvx1 = cmVx1 - v1.r * (s1 * o1);
        const wvz1 = cmVz1 + v1.r * (c1 * o1);
        const wvx2 = cmVx2 - v2.r * (s2 * o2);
        const wvz2 = cmVz2 + v2.r * (c2 * o2);

        const relVn = (wvx2 - wvx1) * nx + (wvz2 - wvz1) * nz;
        if (relVn < 0) {
          const rn1 = c1 * o1 * nz - s1 * o1 * nx;
          const rn2 = c2 * o2 * nz - s2 * o2 * nx;
          const invI1 = 1 / ((v1.vp && v1.vp.Izz) || 1900);
          const invI2 = 1 / ((v2.vp && v2.vp.Izz) || 1900);
          const denom = invMSum + rn1 * rn1 * invI1 + rn2 * rn2 * invI2;
          const impulse = (-(1 + rest) * relVn) / Math.max(1e-6, denom);
          const deltaV1 = impulse * invM1,
            deltaV2 = impulse * invM2;

          const impX1 = nx * deltaV1,
            impZ1 = nz * deltaV1,
            impX2 = nx * deltaV2,
            impZ2 = nz * deltaV2;
          const v1x = cmVx1 - impX1,
            v1z = cmVz1 - impZ1;
          const v2x = cmVx2 + impX2,
            v2z = cmVz2 + impZ2;

          v1.vx = v1x * c1 + v1z * s1;
          v1.vy = -v1x * s1 + v1z * c1;
          v2.vx = v2x * c2 + v2z * s2;
          v2.vy = -v2x * s2 + v2z * c2;

          const torq1 = rn1 * deltaV1;
          const torq2 = rn2 * deltaV2;
          v1.r = Math.max(-6, Math.min(6, v1.r - torq1 * yawTF));
          v2.r = Math.max(-6, Math.min(6, v2.r + torq2 * yawTF));

          v1.hits++;
          v2.hits++;
          const hitSpeed = -relVn;
          _applyImpactDamage(v1, hitSpeed, i === 0 ? 0 : 2);
          _applyImpactDamage(v2, hitSpeed, j === 0 ? 0 : 2);
          if (hitSpeed > 5.0 && typeof TRK !== "undefined" && TRK && TRK.L > 0) {
            const L = TRK.L;
            let ds12 = (v2.s || 0) - (v1.s || 0);
            if (ds12 > L * 0.5) ds12 -= L;
            if (ds12 < -L * 0.5) ds12 += L;
            const culprit =
              ds12 > 1.8 && i === 0 && j === 1
                ? v1
                : ds12 < -1.8 && j === 0 && i === 1
                  ? v2
                  : null;
            if (culprit && (culprit.time || 0) - (culprit._lastRearHitT || -99) > 4.0) {
              culprit._lastRearHitT = culprit.time || 0;
              culprit.collisionWarnings = (culprit.collisionWarnings || 0) + 1;
              if (culprit.collisionWarnings >= 2 || hitSpeed > 12.0) {
                if (
                  typeof PitSystem !== "undefined" &&
                  typeof PitSystem.issuePassThrough === "function"
                ) {
                  PitSystem.issuePassThrough(culprit, "Colisión por alcance (golpear por detrás)");
                }
                culprit.collisionWarnings = 0;
              } else if (typeof VEH !== "undefined" && culprit === VEH) {
                culprit.trackLimitToast = "AVISO FIA: COLISIÓN POR ALCANCE (1/2)";
                culprit.trackLimitToastTimer = 3.8;
              }
            }
          }
          if (typeof Patterns !== "undefined" && Patterns.EventBusSingleton) {
            Patterns.EventBusSingleton.emit("collision:vehicle", {
              impulse: (deltaV1 + deltaV2) * 0.5,
              relVn: -relVn,
              involvesPlayer: v1 === VEH || v2 === VEH,
              x: (v1.x + v2.x) * 0.5,
              z: (v1.z + v2.z) * 0.5,
            });
          }
        }
      }
    }
  }
}

if (typeof window !== "undefined") {
  window.vehicleCarCollide = vehicleCarCollide;
}
