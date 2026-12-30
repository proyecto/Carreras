"use strict";
/*
 * game/physics/physics-aero.js
 * Aerodinámica vehicular: rebufo (slipstream), aire sucio (dirty air),
 * carga aerodinámica (downforce) y penalización por daños frontales/traseros.
 * Cero asignaciones por paso de simulación.
 */

const _aeroOut = {
  wake: 0,
  downF: 0,
  downR: 0,
  dirtyMuF: 0.16,
  dirtyMuRefSpd: 55.0,
  cdA: 0.6,
};

function aeroWakeContribution(V, O, L, minD, maxD, baseHW, coneExp, longExp, span) {
  if (!O || O === V || O.aiPitMode === "PARKED") return 0;
  let sDiff = O.s - V.s;
  if (sDiff < -L * 0.5) sDiff += L;
  else if (sDiff > L * 0.5) sDiff -= L;
  if (sDiff < minD || sDiff > maxD) return 0;
  const dDiff = Math.abs(O.d - V.d);
  const wakeHW = baseHW + (sDiff - minD) * coneExp;
  if (dDiff >= wakeHW) return 0;
  const longT = 1.0 - (sDiff - minD) / span;
  const longW = Math.pow(longT, longExp);
  const latW = 0.5 * (1.0 + Math.cos(PI * (dDiff / wakeHW)));
  return longW * latW;
}

function computeAeroWake(V) {
  const minSpd = _phV("aeroWake.minSpeedMs", 18.0);
  if (V.vx <= minSpd || !TRK || !TRK.L) return 0;
  const minD = _phV("aeroWake.minDistM", 4.0);
  const maxD = _phV("aeroWake.maxDistM", 70.0);
  const baseHW = _phV("aeroWake.baseHalfWidthM", 2.6);
  const coneExp = _phV("aeroWake.coneExpandPerM", 0.055);
  const longExp = _phV("aeroWake.longDecayExp", 0.65);
  const fullSpan = _phV("aeroWake.fullSpeedSpanMs", 30.0);
  const L = TRK.L;
  const span = Math.max(1.0, maxD - minD);
  let totalWake = 0;

  if (typeof VEH !== "undefined") {
    totalWake += aeroWakeContribution(V, VEH, L, minD, maxD, baseHW, coneExp, longExp, span);
  }
  if (
    typeof gridManagerInstance !== "undefined" &&
    gridManagerInstance &&
    Array.isArray(gridManagerInstance.rivals) &&
    gridManagerInstance.rivals.length > 0
  ) {
    for (let k = 0; k < gridManagerInstance.rivals.length; k++) {
      const r = gridManagerInstance.rivals[k];
      if (r && r.veh) {
        totalWake += aeroWakeContribution(V, r.veh, L, minD, maxD, baseHW, coneExp, longExp, span);
      }
    }
  } else if (typeof VEH_RIVAL !== "undefined") {
    totalWake += aeroWakeContribution(V, VEH_RIVAL, L, minD, maxD, baseHW, coneExp, longExp, span);
  }

  if (totalWake <= 0) return 0;
  const spdW = Math.min(1.0, (V.vx - minSpd) / Math.max(1.0, fullSpan));
  return Math.min(1.0, totalWake) * spdW;
}

function computeAeroForces(V, P, isPlayerVeh) {
  const wake = computeAeroWake(V);
  V.aeroWake = wake;
  const maxDragRed = _phV("aeroWake.maxDragReduction", 0.52);
  const maxDirtyF = _phV("aeroWake.maxDirtyAirFrontLoss", 0.6);
  const maxDirtyR = _phV("aeroWake.maxDirtyAirRearLoss", 0.24);
  const maxDirtyMuF = _phV("aeroWake.maxDirtyAirFrontMuLoss", 0.16);
  const dirtyMuRefSpd = Math.max(1.0, _phV("aeroWake.dirtyMuRefSpeedMs", 55.0));

  const pitchSens = P.aeroPitchSens !== undefined ? P.aeroPitchSens : 1.15;
  const heaveSens = P.aeroHeaveSens !== undefined ? P.aeroHeaveSens : 1.8;
  // Mapa aero sensible a cabeceo (pitch) y altura (ground-effect): al frenar (pitch < 0) el splitter sella más carga delante
  const pitchShift = Math.max(-0.06, Math.min(0.08, -(V.pitch || 0) * pitchSens));
  const heaveGain = 1.0 + Math.max(-0.08, Math.min(0.10, -(V.heave || 0) * heaveSens));
  const aeroDown = 0.5 * 1.2 * (P.clA || 0) * heaveGain * V.vx * V.vx;
  const baseSplit = P.aeroSplitF !== undefined ? P.aeroSplitF : 0.4;
  const aSplit = Math.max(0.28, Math.min(0.58, baseSplit + pitchShift));
  const dmg = isPlayerVeh && V.damage ? V.damage : null;
  const dmgAeroF = dmg ? 1 - Math.min(0.32, (dmg.front || 0) * 0.32) : 1;
  const dmgAeroR = dmg ? 1 - Math.min(0.25, (dmg.rear || 0) * 0.25) : 1;
  const dmgDragMult = dmg ? 1 + Math.min(0.16, (dmg.front || 0) * 0.16) : 1;

  _aeroOut.wake = wake;
  _aeroOut.downF = aeroDown * aSplit * 0.5 * (1.0 - wake * maxDirtyF) * dmgAeroF;
  _aeroOut.downR = aeroDown * (1 - aSplit) * 0.5 * (1.0 - wake * maxDirtyR) * dmgAeroR;
  _aeroOut.dirtyMuF = maxDirtyMuF;
  _aeroOut.dirtyMuRefSpd = dirtyMuRefSpd;
  _aeroOut.cdA = P.cdA * (1.0 - wake * maxDragRed) * dmgDragMult;
  return _aeroOut;
}
