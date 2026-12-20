"use strict";
/*
 * game/physics/physics-laps.js
 * Empanzamiento en grava profunda, cronometraje de vueltas, sectores 1/2/3 y estadísticas de pista.
 */

function stepGravelBeaching(V, P, dt, speed, throttle) {
  let gravelWheels = 0;
  for (let i = 0; i < 4; i++) if (V.wzone[i] === ZONE.GRAVEL) gravelWheels++;
  if (!V.beached) {
    if (gravelWheels >= 3 && speed < 1.8) {
      V.gravelTime = (V.gravelTime || 0) + dt;
      if (V.gravelTime > 0.35 || (gravelWheels === 4 && speed < 1.0)) {
        V.beached = true;
        V.retired = true;
      }
    } else if (gravelWheels < 3) {
      V.gravelTime = Math.max(0, (V.gravelTime || 0) - dt * 2);
    }
  }
  if (V.beached) {
    const damp = Math.exp(-12 * dt);
    V.vx *= damp;
    V.vy *= damp;
    V.r *= damp;
    if (Math.abs(V.vx) < 0.02) V.vx = 0;
    if (Math.abs(V.vy) < 0.02) V.vy = 0;
    if (throttle > 0.05) {
      const dirG = V.gear === 0 ? -1 : 1;
      for (let i = 0; i < 4; i++) {
        const isDriven = i < 2 ? P.driveF > 0.1 : P.driveF < 0.9;
        if (isDriven) {
          V.omega[i] += (dirG * (25 + throttle * 45) - V.omega[i]) * 0.35;
          V.spin[i] += V.omega[i] * dt;
          V.slip[i] += (0.95 - V.slip[i]) * 0.4;
        }
      }
    }
  }
}

function _recordSectorTime(V, idx, secTime) {
  if (!V || idx < 0 || idx > 2 || !Number.isFinite(secTime) || secTime <= 0.5) {
    return;
  }
  if (!V.sectorTimes || V.sectorTimes.length !== 3) {
    V.sectorTimes = new Float64Array([-1, -1, -1]);
  }
  if (!V.sectorBest || V.sectorBest.length !== 3) {
    V.sectorBest = new Float64Array([-1, -1, -1]);
  }
  if (!V.sectorStatus || V.sectorStatus.length !== 3) {
    V.sectorStatus = new Uint8Array(3);
  }
  V.sectorTimes[idx] = secTime;
  const gBest =
    typeof GAME !== "undefined" && GAME
      ? (GAME.bestSectors || (GAME.bestSectors = [Infinity, Infinity, Infinity]))
      : null;
  if (gBest && secTime < gBest[idx]) {
    gBest[idx] = secTime;
    V.sectorBest[idx] = secTime;
    V.sectorStatus[idx] = 3; // Morado: récord de la sesión
  } else if (V.sectorBest[idx] < 0 || secTime < V.sectorBest[idx]) {
    V.sectorBest[idx] = secTime;
    V.sectorStatus[idx] = 2; // Verde: mejor personal
  } else {
    V.sectorStatus[idx] = 1; // Amarillo: completado
  }
}

function stepLapAndSectors(V, dt, throttle, brake) {
  V.ctl[0] = throttle;
  V.ctl[1] = brake;
  V.time += dt;
  V.steps++;
  const L = TRK.L || 1;
  const lineS = (((TRK.startS || 0) % L) + L) % L;
  const relPrev = (((V.lastS - lineS) % L) + L) % L;
  const relCurr = (((V.s - lineS) % L) + L) % L;
  const secFracs =
    TRK && Array.isArray(TRK.sectors) && TRK.sectors.length >= 2
      ? TRK.sectors
      : [1 / 3, 2 / 3];
  const s1M = secFracs[0] * L;
  const s2M = secFracs[1] * L;
  let ds = relCurr - relPrev;
  if (ds < -L / 2) {
    ds += L;
    const fr = ds > 1e-6 ? Math.max(0, Math.min(1, relCurr / ds)) : 0;
    const tCross = V.time - fr * dt;
    if (!V.startedLine) {
      V.startedLine = true;
      V.startLineTime = tCross;
      V.lastCrossTime = tCross;
      V.lapStartDist = V.lapS + ds;
      V.curSector = 0;
      V.sectorStartTime = tCross;
    } else if (V.lapS + ds - (V.lapStartDist || 0) >= L * (V.laps + 0.5)) {
      if (V.curSector === 2 && V.sectorStartTime > 0) {
        _recordSectorTime(V, 2, tCross - V.sectorStartTime);
      }
      V.laps++;
      V.lastCrossTime = tCross;
      V.curSector = 0;
      V.sectorStartTime = tCross;
    }
  } else if (ds > L / 2) {
    ds -= L;
    if (V.laps > 0) V.laps--;
  } else if (V.startedLine && ds > 0) {
    if (V.curSector === 0 && relPrev < s1M && relCurr >= s1M) {
      const frS = Math.max(0, Math.min(1, (relCurr - s1M) / ds));
      const tCross = V.time - frS * dt;
      if (V.sectorTimes) {
        V.sectorTimes[1] = -1;
        V.sectorTimes[2] = -1;
      }
      if (V.sectorStatus) {
        V.sectorStatus[1] = 0;
        V.sectorStatus[2] = 0;
      }
      if (V.sectorStartTime > 0) {
        _recordSectorTime(V, 0, tCross - V.sectorStartTime);
      }
      V.curSector = 1;
      V.sectorStartTime = tCross;
    } else if (V.curSector === 1 && relPrev < s2M && relCurr >= s2M) {
      const frS = Math.max(0, Math.min(1, (relCurr - s2M) / ds));
      const tCross = V.time - frS * dt;
      if (V.sectorStartTime > 0) {
        _recordSectorTime(V, 1, tCross - V.sectorStartTime);
      }
      V.curSector = 2;
      V.sectorStartTime = tCross;
    }
  }
  V.lapS += ds;
  V.lastS = V.s;
  let off = 0;
  for (let i = 0; i < 4; i++) {
    if (
      V.wzone[i] !== ZONE.ASPHALT &&
      V.wzone[i] !== ZONE.KERB &&
      V.wzone[i] !== ZONE.PIT
    ) {
      off++;
    }
  }
  if (off > 0) V.offCount++;
}
