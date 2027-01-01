"use strict";

function aiRacecraft({
  V,
  isPlayer,
  t,
  speed,
  N,
  ds,
  i0,
  ia,
  maxL,
  maxR,
  aggr,
  targetD,
  aiSpeedCap,
}) {
  let freeL = -maxL;
  let freeR = maxR;
  let closestAhead = 1e9;
  let blockingOther = null;
  let chaserBehind = null;
  let closestBehind = 1e9;

  const startRefT =
    typeof GAME !== "undefined" && typeof GAME.lightsOutTime === "number"
      ? GAME.lightsOutTime
      : typeof GAME !== "undefined" && typeof GAME.raceStartTime === "number"
        ? GAME.raceStartTime
        : 0;
  const tLaunch = Math.max(0, t - startRefT);

  // Autoconservación inteligente: si el coche ya tiene daño, baja agresividad y velocidad para llegar a boxes sin destrozarse
  const dmgObj = V && V.damage;
  const dmgMax = dmgObj
    ? Math.max(dmgObj.front || 0, dmgObj.rear || 0, dmgObj.suspL || 0, dmgObj.suspR || 0, dmgObj.engine || 0)
    : 0;
  if (dmgMax > 0.12) {
    aggr *= Math.max(0.35, 1.0 - dmgMax * 0.85);
    aiSpeedCap *= Math.max(0.76, 1.0 - dmgMax * 0.22);
  }

  const curEdgeL = TRK.roadL ? TRK.roadL[i0] : TRK.hw;
  const curEdgeR = TRK.roadR ? TRK.roadR[i0] : TRK.hw;
  const safeL = Math.max(1.2, curEdgeL - 1.65);
  const safeR = Math.max(1.2, curEdgeR - 1.65);
  freeL = Math.max(freeL, -safeL);
  freeR = Math.min(freeR, safeR);

  if (!isPlayer) {
    const startDur = V.aiStartDur || 6.5;
    if (tLaunch < 1.8) {
      // Salida limpia: mantener el carril de parrilla hasta coger velocidad sin cruzarse
      const holdW = tLaunch < 1.2 ? 1.0 : 1.0 - (tLaunch - 1.2) / 0.6;
      const laneHold = clamp(V.d, -safeL, safeR);
      targetD = targetD * (1 - holdW) + laneHold * holdW;
    } else if (tLaunch < startDur && typeof V.aiStartLane === "number") {
      const fade =
        tLaunch < startDur * 0.65
          ? 1.0
          : 1.0 - (tLaunch - startDur * 0.65) / (startDur * 0.35);
      const startLaneD = clamp(V.aiStartLane, -safeL, safeR);
      targetD = targetD * (1 - fade) + startLaneD * fade;
    }
  }

  let crowdInAhead = 0;
  let crowdOutAhead = 0;

  const considerCar = (o) => {
    if (!o || o === V || o.aiPitMode === "PARKED") return;
    let sDiff = o.s - V.s;
    if (sDiff < -TRK.L * 0.5) sDiff += TRK.L;
    else if (sDiff > TRK.L * 0.5) sDiff -= TRK.L;
    if (sDiff < -22.0 || sDiff > 74) return;

    const dDiff = o.d - V.d;
    const oSpd = Math.hypot(o.vx || 0, o.vy || 0);

    if (sDiff < -2.6 && sDiff > -21.0 && Math.abs(dDiff) < 5.5) {
      const backDist = -sDiff;
      if ((oSpd > speed + 0.6 || backDist < 9.5) && backDist < closestBehind) {
        closestBehind = backDist;
        chaserBehind = { backDist, d: o.d, spd: oSpd };
      }
    }

    if (sDiff > -5.6 && sDiff < 5.6) {
      if (dDiff < -0.1 && dDiff > -4.6) {
        freeL = Math.max(freeL, o.d + 2.75);
        V.aiSideBySideT = 1.15;
        V.aiSideBySideSide = 1;
      } else if (dDiff > 0.1 && dDiff < 4.6) {
        freeR = Math.min(freeR, o.d - 2.75);
        V.aiSideBySideT = 1.15;
        V.aiSideBySideSide = -1;
      }
    }

    const inZone =
      Math.abs(AI.kline[ia]) > 0.011 ||
      AI.vt[(i0 + Math.min(16, Math.round((speed * 0.7) / ds))) % N] <
        speed * 0.84;
    const latTol = inZone ? 3.6 : 2.35;

    if (sDiff > 2.0 && sDiff < 55.0) {
      if (o.d < 0) crowdInAhead++;
      else crowdOutAhead++;
    }

    if (sDiff > 1.2 && sDiff < 72) {
      if (
        Math.abs(dDiff) < latTol ||
        (sDiff < 46 && Math.abs(o.d - targetD) < latTol)
      ) {
        if (sDiff < closestAhead) {
          closestAhead = sDiff;
          blockingOther = { sDiff, d: o.d, spd: oSpd, dDiff, inZone };
        }
      }
    }
  };

  if (typeof VEH !== "undefined") considerCar(VEH);
  if (
    typeof gridManagerInstance !== "undefined" &&
    gridManagerInstance &&
    Array.isArray(gridManagerInstance.rivals)
  ) {
    for (let r = 0; r < gridManagerInstance.rivals.length; r++) {
      considerCar(gridManagerInstance.rivals[r].veh);
    }
  }

  if (!isPlayer && tLaunch >= 2.2 && tLaunch < 10.0 && speed > 18.0) {
    const shiftSpan = Math.min(2.6, (safeL + safeR) * 0.22);
    if (
      crowdInAhead >= 2 &&
      crowdInAhead > crowdOutAhead &&
      targetD < safeR * 0.35 &&
      freeR > 1.8
    ) {
      const altOut = Math.min(freeR - 0.35, Math.min(safeR, targetD + shiftSpan));
      targetD = targetD * 0.65 + altOut * 0.35;
    } else if (
      crowdOutAhead >= 2 &&
      crowdOutAhead > crowdInAhead &&
      targetD > -safeL * 0.35 &&
      freeL < -1.8
    ) {
      const altIn = Math.max(freeL + 0.35, Math.max(-safeL, targetD - shiftSpan));
      targetD = targetD * 0.65 + altIn * 0.35;
    }
  }

  const curK = Math.abs(AI.kline[i0]);
  const aheadK = Math.abs(AI.kline[ia]);
  const slowRatio = _aiV("slowObstacleSpeedRatio", 0.82);
  const slowAbs = _aiV("slowObstacleAbsMs", 24.0);
  const isSlowObstacle =
    !!blockingOther &&
    (blockingOther.spd <
      Math.min(AI.vt[i0], Math.max(speed, 22)) * slowRatio ||
      blockingOther.spd < slowAbs);
  const straightCurv = _aiV("straightCurvMax", 0.016);
  const isStraightOrSweeper = curK < straightCurv && aheadK < straightCurv;
  let wantOff = 0;
  let passingClean = false;
  // Salida táctica del rebufo en rectas largas (Kemmel / Blanchimont)
  const inSlipstream = isStraightOrSweeper && (V.aeroWake || 0) > 0.22;
  const overtakeDist = isSlowObstacle
    ? _aiV("overtakeSlowDist", 68.0)
    : _aiV("overtakeMaxDist", 48.0) +
      aggr * _aiV("overtakeAggrDistBonus", 14.0) +
      (inSlipstream ? 10.0 : 0);
  const canOvertakeNow =
    dmgMax < 0.22 &&
    tLaunch >= Math.max(1.8, _aiV("overtakeLaunchMinSec", 0.35)) &&
    (isStraightOrSweeper ||
      (isSlowObstacle && curK < _aiV("slowObstacleCurvMax", 0.028)) ||
      (tLaunch < 6.0 && curK < 0.018));
  if (blockingOther && blockingOther.sDiff < overtakeDist && canOvertakeNow) {
    const roomL = blockingOther.d - freeL;
    const roomR = freeR - blockingOther.d;
    const prefSide = V.aiPassSide || 0;
    const minRoom =
      isSlowObstacle || tLaunch < 6.0
        ? Math.max(2.5, _aiV("overtakeMinRoomSlowM", 2.15))
        : Math.max(2.75, _aiV("overtakeMinRoomM", 2.35));
    const passGap = Math.max(2.75, _aiV("overtakeLateralOffset", 2.55));
    // En rebufo limpio en recta, priorizar el lado con mayor amplitud para salir de la estela y adelantar por fuera
    const slipOutBias = inSlipstream && blockingOther.sDiff < 38 ? 0.65 : 0;
    const scoreL = roomL - crowdInAhead * 1.4;
    const scoreR = roomR - crowdOutAhead * 1.4 + slipOutBias;
    if (
      (prefSide < 0 && roomL > minRoom - 0.15) ||
      (prefSide === 0 && roomL > minRoom && scoreL >= scoreR) ||
      (prefSide > 0 && roomR <= minRoom && roomL > minRoom)
    ) {
      const passD = Math.max(freeL + 0.15, blockingOther.d - passGap);
      wantOff = passD - targetD;
      V.aiPassSide = -1;
      passingClean = true;
    } else if (roomR > minRoom) {
      const passD = Math.min(freeR - 0.15, blockingOther.d + passGap);
      wantOff = passD - targetD;
      V.aiPassSide = 1;
      passingClean = true;
    } else {
      V.aiPassSide = 0;
    }
  } else if (!blockingOther) {
    V.aiPassSide = 0;
  }

  if (blockingOther) {
    const stillDirectlyBehind =
      Math.abs(blockingOther.dDiff) < _aiV("headwayOverlapLatM", 1.9);
    const needHeadwayBrake =
      !passingClean ||
      (blockingOther.sDiff < _aiV("headwayEmergencyDistM", 5.6) &&
        stillDirectlyBehind);
    if (needHeadwayBrake) {
      const minGap =
        (blockingOther.inZone ? 6.8 : 4.8) +
        (dmgMax > 0.12 ? 2.5 : 0) +
        speed * (blockingOther.inZone ? 0.15 : 0.09);
      const gap = blockingOther.sDiff - minGap;
      const brkDecel = _aiV("headwayBrakeDecel", 9.0);
      if (gap <= 0) {
        aiSpeedCap = Math.min(
          aiSpeedCap,
          Math.max(0, blockingOther.spd - Math.min(11.0, -gap * 2.0)),
        );
      } else {
        const vSafe = Math.sqrt(
          blockingOther.spd * blockingOther.spd + 2 * brkDecel * gap,
        );
        aiSpeedCap = Math.min(aiSpeedCap, vSafe);
      }
    }
  }

  if (V.aiDefendT > 0) V.aiDefendT = Math.max(0, V.aiDefendT - 1 / 60);
  const defendDistLimit = 14.0 + aggr * 14.0;
  if (
    !passingClean &&
    chaserBehind &&
    aggr >= 0.25 &&
    chaserBehind.backDist <= defendDistLimit &&
    t >= 4.5 &&
    Math.abs(AI.kline[i0]) < 0.008 &&
    freeL <= freeR - 0.8
  ) {
    let peakK = 0;
    const s0 = Math.max(4, Math.round(22 / ds));
    const s1 = Math.min(48, Math.round(115 / ds));
    for (let q = s0; q <= s1; q += 2) {
      const kq = AI.kline[(i0 + q) % N];
      if (Math.abs(kq) > Math.abs(peakK)) peakK = kq;
    }
    if (Math.abs(peakK) > 0.0065) {
      const turnSign = peakK > 0 ? 1 : -1;
      if (!V.aiDefendT || V.aiDefendSide === turnSign) {
        V.aiDefendSide = turnSign;
        V.aiDefendT = 1.6 + aggr * 1.0;
        const defShift = Math.min(2.6, (maxL + maxR) * (0.16 + aggr * 0.12));
        const defendD =
          turnSign > 0
            ? Math.min(maxR - 1.1, Math.max(targetD, AI.line[ia] + defShift))
            : Math.max(
                -maxL + 1.1,
                Math.min(targetD, AI.line[ia] - defShift),
              );
        wantOff = defendD - targetD;
      }
    }
  } else if (V.aiDefendT <= 0) {
    V.aiDefendSide = 0;
  }

  // Micro-errores humanos bajo presión (abrirse en frenada o breve bloqueo de rueda interior según consistencia)
  if (!isPlayer) {
    const cons = typeof V.aiConsistency === "number" ? V.aiConsistency : 0.88;
    if (V.aiSideBySideT > 0) {
      V.aiSideBySideT = Math.max(0, V.aiSideBySideT - 1 / 60);
      // Mantener el carril en paralelo durante 1-2 curvas sin cerrar la puerta al rival
      wantOff = wantOff * 0.4 + (V.aiSideBySideSide || 0) * 1.45 * 0.6;
    }
    // Rebufo activo en recta: meterse detrás (18..42 m) y abrirse para adelantar (<16 m)
    if (
      blockingOther &&
      curK < 0.004 &&
      aheadK < 0.004 &&
      speed > 42.0 &&
      tLaunch > 4.0 &&
      !(V.aiSideBySideT > 0.2)
    ) {
      if (blockingOther.sDiff > 18.0 && blockingOther.sDiff < 42.0 && Math.abs(blockingOther.dDiff) < 3.6) {
        wantOff = clamp(blockingOther.d - targetD, -2.4, 2.4);
      } else if (blockingOther.sDiff <= 18.0 && blockingOther.sDiff > 5.5 && speed >= blockingOther.spd + 0.35) {
        const roomL = blockingOther.d - (-safeL);
        const roomR = safeR - blockingOther.d;
        const passSide = roomL > roomR ? -1 : 1;
        wantOff = passSide * Math.min(3.1, Math.max(2.3, (safeL + safeR) * 0.26));
        passingClean = true;
      }
    }
    if (V.aiMistakeCooldown > 0) V.aiMistakeCooldown = Math.max(0, V.aiMistakeCooldown - 1 / 60);
    if (V.aiMistakeT > 0) {
      V.aiMistakeT = Math.max(0, V.aiMistakeT - 1 / 60);
      wantOff += (V.aiMistakeSide || 1) * 1.25;
      aiSpeedCap = Math.min(aiSpeedCap, speed * 0.95);
    } else if (chaserBehind && chaserBehind.backDist < 13.0 && t > 10.0) {
      V.aiPressureT = (V.aiPressureT || 0) + 1 / 60;
      const errProb = Math.max(0.015, (0.045 + (1 - cons) * 0.14) * (1.15 - aggr * 0.3));
      if (V.aiPressureT > 2.6 && (V.aiMistakeCooldown || 0) <= 0 && aheadK > 0.014) {
        const roll = Math.sin(t * 17.3 + (V.s || 0) * 0.13) * 43758.5453;
        if (roll - Math.floor(roll) < errProb) {
          V.aiMistakeT = 0.8;
          V.aiMistakeSide = AI.kline[ia] > 0 ? -1 : 1; // Bloqueo / salida larga hacia el exterior
          V.aiMistakeCooldown = 16.0;
          V.aiPressureT = 0;
        }
      }
    } else {
      V.aiPressureT = Math.max(0, (V.aiPressureT || 0) - 0.5 / 60);
    }
  }

  // Anticipación en frenadas fuertes de chicane (Prima Variante, Les Combes, Bus Stop):
  // abre ligeramente la línea lateral y modula antes para evitar frenazos bruscos en fila india.
  if (!isPlayer && speed > 44.0 && aheadK > 0.016 && closestAhead < 38.0 && blockingOther) {
    const chicaneSide = blockingOther.d >= V.d ? -1 : 1;
    const desiredShift = chicaneSide * Math.min(2.3, (safeL + safeR) * 0.22);
    if (Math.abs(wantOff) < 0.8) wantOff = desiredShift;
    const gapFactor = Math.max(0.74, Math.min(0.96, closestAhead / 38.0));
    aiSpeedCap = Math.min(aiSpeedCap, Math.max(16.0, speed * gapFactor));
  }

  const prevOff = V.aiLaneOff || 0;
  const rawStep = passingClean
    ? _aiV("laneChangeStepPassBase", 0.36) +
      aggr * _aiV("laneChangeStepPassAggr", 0.18)
    : _aiV("laneChangeStepNormalBase", 0.14) + aggr * 0.08;
  const maxStep = tLaunch < 4.5 ? Math.min(rawStep, 0.09) : rawStep;
  V.aiLaneOff = prevOff + clamp(wantOff - prevOff, -maxStep, maxStep);
  targetD += V.aiLaneOff;

  if (freeL <= freeR) {
    targetD = clamp(targetD, freeL, freeR);
  } else {
    targetD = clamp((freeL + freeR) * 0.5, -safeL, safeR);
  }

  // Límite estricto dentro del asfalto siempre: ninguna maniobra apunta fuera de pista
  targetD = clamp(targetD, -safeL, safeR);

  if (V.d < -curEdgeL - 0.2 || V.d > curEdgeR + 0.2) {
    aiSpeedCap = Math.min(aiSpeedCap, _aiV("offTrackSpeedCapMs", 22.0));
    targetD = clamp(targetD, -safeL, safeR);
  }

  return { targetD, aiSpeedCap };
}
