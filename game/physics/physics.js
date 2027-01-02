"use strict";
/*
 * game/physics/physics.js
 * Orquestador principal de dinámica vehicular a 120 Hz.
 * Delega responsabilidades especializadas en:
 *   - physics-aero.js       (rebufo, aire sucio, downforce y daños aero)
 *   - physics-suspension.js (muelle-amortiguador por rueda, ARB, pianos, rasantes y chasis)
 *   - physics-brakes.js     (temperatura de discos, Brake Bias, ABS 0..5, EBD y bloqueo)
 *   - physics-tyres.js      (temperatura superficial/núcleo, presión y compuestos)
 *   - physics-laps.js       (empanzamiento en grava, cronometraje y sectores)
 *   - physics-collision.js  (barreras, pitwall, coches y daños por impacto)
 */

function vehicleStep(keys, veh = VEH, vin = VIN) {
  const V = veh,
    P = V.vp || VP,
    dt = PHYS_DT,
    g = 9.81,
    isPlayerVeh = typeof VEH !== "undefined" && V === VEH;
  vehicleSavePrev(V);

  // --- Entradas progresivas de acelerador y freno (teclado vs mando)
  if (!(keys & K_PAD)) {
    const tgtThr = keys & K_W ? 1.0 : 0.0;
    const tgtBrk = keys & K_S ? 1.0 : 0.0;
    const thrRate = (tgtThr > vin[0] ? 3.2 : 8.0) * dt;
    vin[0] += Math.min(thrRate, Math.max(-thrRate, tgtThr - vin[0]));
    const brkRate = (tgtBrk > vin[1] ? 3.6 : 10.0) * dt;
    vin[1] += Math.min(brkRate, Math.max(-brkRate, tgtBrk - vin[1]));
  }
  const thr = vin[0],
    brk = vin[1],
    hand = keys & K_SPACE ? 1 : 0;
  const speed = Math.sqrt(V.vx * V.vx + V.vy * V.vy);

  // --- Dirección progresiva con auto-alineamiento (SAT) y tirón por daño de suspensión
  if (!(keys & K_PADS)) {
    const rawSteer = (keys & K_D ? 1.0 : 0.0) - (keys & K_A ? 1.0 : 0.0);
    let sInRate = 3.2;
    if (rawSteer === 0) sInRate = 4.8;
    else if (Math.sign(rawSteer) !== Math.sign(vin[2]) && vin[2] !== 0) sInRate = 5.5;
    vin[2] += Math.min(sInRate * dt, Math.max(-sInRate * dt, rawSteer - vin[2]));
  }
  const sIn = vin[2];
  const sInProg = keys & K_PADS ? sIn : Math.sign(sIn) * Math.pow(Math.abs(sIn), 1.28);
  const sMax = Math.min(0.6, Math.max(0.024, 0.6 / (1 + speed * 0.08 + speed * speed * 0.0028)));
  // Auto-alineamiento (SAT) + asistencia progresiva de contravolante para derrapes GT3 en teclado/mando
  const rearSlipLat = V.vy - V.r * P.b;
  const satLimit = isPlayerVeh ? 0.115 : 0.085;
  const satCoeff = isPlayerVeh && Math.abs(rearSlipLat) > 0.65 ? 0.32 : 0.24;
  const satGain =
    speed > 8.0 && Math.abs(V.vy) > 0.35
      ? Math.max(-satLimit, Math.min(satLimit, Math.atan2(rearSlipLat, Math.max(speed, 4.0)) * satCoeff))
      : 0;
  const dmg = V.damage ? V.damage : null;
  const dmgSteerPull =
    typeof DamageSystem !== "undefined"
      ? DamageSystem.getSteeringBias(dmg)
      : dmg
        ? Math.max(-0.028, Math.min(0.028, ((dmg.suspR || 0) - (dmg.suspL || 0)) * 0.028))
        : 0;
  const sTgt = Math.max(-sMax, Math.min(sMax, sInProg * sMax + satGain + dmgSteerPull));
  const sRate =
    (keys & K_PADS
      ? 2.8 + 6.0 * sMax
      : sIn !== 0 && Math.sign(sTgt - V.steer) === Math.sign(sIn)
        ? 2.2 + 3.0 * sMax
        : 3.8 + 2.0 * sMax) * dt;
  V.steer += Math.min(sRate, Math.max(-sRate, sTgt - V.steer));

  // --- Transmisión, motor, combustible y control de tracción (TC)
  let reverse = false,
    throttle = thr,
    brake = brk;
  if (V.retired) {
    throttle = 0;
    brake = Math.max(brake, 0.35);
    V.rpm = 0;
  }
  if (V.gear === 0) {
    reverse = true;
    throttle = brk;
    brake = thr;
    if (thr && V.vx > -0.5) {
      V.gear = 1;
      reverse = false;
      throttle = thr;
      brake = brk;
    }
  } else if (brk && !thr && V.vx < 0.6) {
    V.gear = 0;
    reverse = true;
    throttle = brk;
    brake = 0;
  }
  const df = P.driveF,
    dr = 1 - df;
  const wheelSpd = ((V.omega[0] + V.omega[1]) * df + (V.omega[2] + V.omega[3]) * dr) * 0.5;
  let ratio = reverse ? -P.rev * P.final : P.gears[V.gear - 1] * P.final;
  let rpm = Math.abs(wheelSpd * ratio) * 9.5493;
  if (!reverse) {
    const isManual = isPlayerVeh && typeof GAME !== "undefined" && GAME.manualGearbox;
    if (!isManual) {
      if (rpm > P.shiftUpRpm && V.gear < P.gears.length) V.gear++;
      else if (V.gear > 1 && Math.abs(wheelSpd * P.gears[V.gear - 2] * P.final) * 9.5493 < P.shiftDownRpm) {
        V.gear--;
      }
    }
    ratio = P.gears[V.gear - 1] * P.final;
    rpm = Math.abs(wheelSpd * ratio) * 9.5493;
  }
  const rpmE = Math.min(
    P.maxRpm,
    Math.max(P.idleRpm, Math.max(rpm, 1100 + throttle * 1900 * Math.min(1, Math.max(0, 1 - speed / 6)))),
  );
  V.rpm += (rpmE - V.rpm) * 0.25;
  const ex = rpmE / 1000,
    ek = (ex - P.torquePeakStart) / P.torquePeakSpan,
    eTRaw =
      P.torqueBase +
      P.torquePeak * Math.sin((ek < 0 ? 0 : ek > 1 ? 1 : ek) * PI) -
      (ex > P.torqueDropRpm ? (ex - P.torqueDropRpm) * P.torqueDrop : 0);
  // Dinámica de sobrealimentación Twin-Turbo (spool/lag real + anti-lag en cambios)
  let eT = eTRaw > 0 ? eTRaw : 0;
  if (P.turboBoostBar > 0) {
    const tShare = P.turboTorqueShare !== undefined ? P.turboTorqueShare : 0.36;
    const spoolRpm = Math.max(0.15, Math.min(1.0, (rpmE - 2200) / Math.max(1500, (P.revLimitRpm || 8200) * 0.48)));
    const targetBoost = throttle * spoolRpm;
    const prevBoost = Number.isFinite(V.turboBoost) ? V.turboBoost : 0;
    const spoolRate = targetBoost > prevBoost ? (P.turboSpoolRate || 4.8) : (P.turboDecayRate || 6.5);
    V.turboBoost = prevBoost + (targetBoost - prevBoost) * Math.min(1, dt * spoolRate);
    eT *= (1 - tShare) + tShare * V.turboBoost;
  } else {
    V.turboBoost = 0;
  }
  // Mapa de acelerador (MAP 1: Lineal, MAP 2: Agresivo, MAP 3: Lluvia progresivo)
  const tMap = V.throttleMap || P.throttleMap || 1;
  const thrEff =
    throttle <= 0
      ? 0
      : tMap === 2
        ? Math.pow(throttle, 0.76)
        : tMap === 3
          ? Math.pow(throttle, 1.45)
          : throttle;
  let Tdrive = thrEff * eT * ratio * P.eff;
  if (dmg) {
    const pwrMult =
      typeof DamageSystem !== "undefined"
        ? DamageSystem.getEnginePowerMult(dmg, V.waterTemp, V.oilTemp)
        : 1 - Math.min(0.18, (dmg.engine || 0) * 0.18);
    Tdrive *= pwrMult;
  }

  // Consumo real de gasolina y masa dinámica
  const _pf = (_phC && _phC.fuel) || {};
  if (isPlayerVeh && typeof V.fuel === "number" && V.pitState !== "SERVICING") {
    const rpmNorm = Math.max(0, Math.min(1, rpmE / Math.max(1000, P.maxRpm)));
    const bIdle = _pf.burnIdlePerSec ? _pf.burnIdlePerSec.value : 0.0025;
    const bBase = _pf.burnThrottleBase ? _pf.burnThrottleBase.value : 0.016;
    const bRpm = _pf.burnThrottleRpm ? _pf.burnThrottleRpm.value : 0.022;
    V.fuel = Math.max(0, V.fuel - (bIdle + throttle * (bBase + bRpm * rpmNorm)) * dt);
    if (V.fuel <= 0.001) {
      V.fuel = 0;
      Tdrive = 0;
    }
  }
  if (rpm > P.revLimitRpm) Tdrive = 0;
  if (reverse && V.vx < -11) Tdrive = 0;
  const fDens = _pf.densityKgPerL
    ? _pf.densityKgPerL.value
    : P.fuelDensity || 0.75;
  const fuelKg = isPlayerVeh && typeof V.fuel === "number" ? Math.max(0, V.fuel) * fDens : 0;
  const effM = P.m + fuelKg;
  const effIzz = P.Izz * (effM / Math.max(1, P.m));

  // Control de tracción (TCS 0..5) + freno motor
  const tcLvl = V.tcLevel !== undefined ? V.tcLevel : 3;
  const tcMult = tcLvl === 0 ? 99 : 1.22 - tcLvl * 0.04;
  const driveMuF = P.mu * ((ZMU[V.wzone[0]] || 1) + (ZMU[V.wzone[1]] || 1)) * 0.5;
  const driveMuR = P.mu * ((ZMU[V.wzone[2]] || 1) + (ZMU[V.wzone[3]] || 1)) * 0.5;
  // Diferencial autoblocante con discos de fricción y precarga estática (iRacing/GT3 spec)
  const baseDiffLock = Number.isFinite(P.diffLock) ? P.diffLock : 1.0;
  const facesMult = Number.isFinite(P.diffFrictionFaces) ? Math.min(1.15, 0.7 + P.diffFrictionFaces * 0.035) : 1.0;
  const preloadBias = Number.isFinite(P.diffPreloadNm) ? Math.min(0.18, P.diffPreloadNm * 0.0025) : 0;
  const diffLock = Math.max(0.25, Math.min(1.0, baseDiffLock * facesMult + preloadBias * (1 - throttle)));
  const maxDriveGrip =
    (P.driveF === 1.0
      ? (2 * Math.min(V.fz[0], V.fz[1]) * (1 - diffLock) + (V.fz[0] + V.fz[1]) * diffLock) * driveMuF
      : P.driveF === 0.0
        ? (2 * Math.min(V.fz[2], V.fz[3]) * (1 - diffLock) + (V.fz[2] + V.fz[3]) * diffLock) * driveMuR
        : ((2 * Math.min(V.fz[0], V.fz[1]) * (1 - diffLock) + (V.fz[0] + V.fz[1]) * diffLock) * driveMuF +
            (2 * Math.min(V.fz[2], V.fz[3]) * (1 - diffLock) + (V.fz[2] + V.fz[3]) * diffLock) * driveMuR) * 0.5) * tcMult;
  if (Tdrive > maxDriveGrip * P.R) Tdrive = maxDriveGrip * P.R;
  Tdrive -= (1 - throttle) * 0.012 * rpmE * Math.sign(wheelSpd) * Math.abs(ratio) * 0.1;

  // --- Aerodinámica, suspensión independiente por rueda y modelo térmico de neumáticos
  const aero = computeAeroForces(V, P, isPlayerVeh);
  stepWheelSuspension(V, P, effM, g, dt, speed, aero.downF, aero.downR);
  if (isPlayerVeh && typeof TyreModel !== "undefined") TyreModel.step(V, dt, speed, brake);

  // --- Termodinámica de motor (agua y aceite estilo ACC GT3, zero-alloc)
  if (!Number.isFinite(V.waterTemp)) V.waterTemp = 78.0;
  if (!Number.isFinite(V.oilTemp)) V.oilTemp = 82.0;
  const maxRpmT = P.maxRpm || 9000;
  const rpmNorm = Math.max(0.1, Math.min(1.15, (V.rpm || 1800) / maxRpmT));
  const radDmg =
    typeof DamageSystem !== "undefined"
      ? DamageSystem.getCoolingLoss(V.damage)
      : V.damage
        ? Math.min(0.82, (V.damage.cooling || 0) * 0.82 + (V.damage.front || 0) * 0.18)
        : 0;
  // Electroventilador activo en parado/boxes (mín. 0.44): un radiador sano nunca hierve en una recta normal
  const airFlow = (0.44 + Math.min(1.0, speed / 55) * 0.56) * (1 - aero.wake * 0.16) * (1 - radDmg);
  const heatLoad = (0.16 + throttle * 0.84) * (0.45 + rpmNorm * 0.85) + (rpmNorm > 0.97 ? 0.18 : 0);
  const targetWater = 76 + (heatLoad / Math.max(0.16, airFlow)) * 16;
  V.waterTemp = Math.max(25, Math.min(140, V.waterTemp + (targetWater - V.waterTemp) * Math.min(1, dt * 0.095)));
  const targetOil = V.waterTemp + 5 + heatLoad * 10.5;
  V.oilTemp = Math.max(25, Math.min(150, V.oilTemp + (targetOil - V.oilTemp) * Math.min(1, dt * 0.052)));
  const engDmg = V.damage ? V.damage.engine || 0 : 0;
  const viscDrop = Math.max(0, (V.oilTemp - 115) * 0.025);
  V.oilPress = Math.max(0.4, (1.4 + rpmNorm * 4.4 - viscDrop) * (1 - engDmg * 0.45));
  V.waterPress = Math.max(0.4, (0.4 + Math.max(0, (V.waterTemp - 25) / 85) * 1.35) * (1 - radDmg * 0.35));
  // Desgaste por abuso mecánico/térmico y averías espontáneas sin impacto
  if (typeof DamageSystem !== "undefined" && typeof DamageSystem.stepReliability === "function") {
    DamageSystem.stepReliability(V, P, dt, speed, throttle, brake, isPlayerVeh);
  }

  // --- Fuerzas de neumáticos (longitudinal + Pacejka lateral + scrubbing)
  let Fx = 0,
    Fy = 0,
    Mz = 0;
  const cs = Math.cos(V.steer),
    sn = Math.sin(V.steer);
  const lw0 = Math.min(1, Math.max(0, (speed - 0.4) / 1.8));
  const lowW = lw0 * lw0 * (3 - 2 * lw0);
  const _pt = (_phC && _phC.tyres) || {};
  const maxWearLoss = _pt.maxWearGripLoss ? _pt.maxWearGripLoss.value : 0.22;
  const wearBase = _pt.wearBasePerSec ? _pt.wearBasePerSec.value : 0.00016;
  const wearSlip = _pt.wearSlipPerSec ? _pt.wearSlipPerSec.value : 0.0014;
  const setupGripMult = isPlayerVeh
    ? (typeof TyreModel !== "undefined" ? 1.0 : P.tyreMuMult || 1.0) * (P.camberGripMult || 1.0)
    : 1.0;
  const tyreWearRate =
    isPlayerVeh && typeof TyreModel !== "undefined" ? TyreModel.wearRateFor(V) : P.tyreWearRate || 1.0;
  const tyreOptimalTemp =
    isPlayerVeh && typeof TyreModel !== "undefined" ? TyreModel.optimalTempFor(V) : 85;
  const absLvl = V.absLevel !== undefined ? Math.max(0, Math.min(5, V.absLevel | 0)) : 3;
  const effBrakeF = Math.max(0.5, Math.min(0.74, V.brakeBias !== undefined ? V.brakeBias : P.brakeF || 0.62));
  if (!V.brakeTemp || V.brakeTemp.length !== 4) V.brakeTemp = new Float32Array(4).fill(120);
  if (!V.wheelLocked || V.wheelLocked.length !== 4) V.wheelLocked = new Uint8Array(4);
  let absTriggered = 0,
    frontUndersteer = 0,
    fyFL = 0,
    fyFR = 0,
    alphaFrontSum = 0;

  for (let i = 0; i < 4; i++) {
    const front = i < 2,
      zone = V.wzone[i];
    const fzSafe = Number.isFinite(V.fz[i]) ? V.fz[i] : 3000;
    const loadSens = 1 - 0.13 * Math.max(-0.25, Math.min(1.0, (fzSafe - 3500) / 7000));
    const axleMu = front ? 0.96 : 1.08;
    const wear = isPlayerVeh && V.tyreWear ? V.tyreWear[i] : 0;
    const wearMult = 1.0 - Math.min(maxWearLoss, wear * maxWearLoss);
    const dirtyMuMult =
      front && aero.wake > 0
        ? 1.0 - aero.wake * aero.dirtyMuF * Math.min(1.0, Math.max(0, V.vx / aero.dirtyMuRefSpd))
        : 1.0;
    const tyreCondMult =
      isPlayerVeh && typeof TyreModel !== "undefined" ? TyreModel.gripFactor(V, i, tyreOptimalTemp) : 1.0;
    const trackGripMult =
      zone === ZONE.ASPHALT && typeof GAME !== "undefined" && GAME.trackGrip > 0
        ? GAME.trackGrip
        : 1.0;
    const flatspotGripMult = V.flatspot ? 1.0 - Math.min(0.16, V.flatspot[i] * 0.16) : 1.0;
    const puncGripMult = typeof DamageSystem !== "undefined" ? DamageSystem.getWheelGripMult(dmg, i) : 1.0;
    const cap = P.mu * (ZMU[zone] || 1) * trackGripMult * loadSens * axleMu * setupGripMult * wearMult * tyreCondMult * dirtyMuMult * flatspotGripMult * puncGripMult * fzSafe;

    if (isPlayerVeh && V.tyreWear && speed > 2.0) {
      V.tyreWear[i] = Math.min(1.0, V.tyreWear[i] + (wearBase + V.slip[i] * wearSlip) * tyreWearRate * Math.min(2.0, speed / 45) * dt);
    }
    const wlx = front ? P.a : -P.b,
      wlz = i & 1 ? P.tw * 0.5 : -P.tw * 0.5;
    // Ángulo propio de cada rueda delantera: dirección + convergencia (toe-in apunta hacia el centro)
    const dW = front ? V.steer - Math.sign(wlz) * (P.toeRad || 0) : 0;
    const csw = front ? Math.cos(dW) : 1,
      snw = front ? Math.sin(dW) : 0;
    const vxw = V.vx - V.r * wlz,
      vyw = V.vy + V.r * wlx;
    const vl = front ? vxw * csw + vyw * snw : vxw,
      vt = front ? -vxw * snw + vyw * csw : vyw;
    const tdShare = (front ? df : dr) * 0.5;

    const lon = resolveWheelLongitudinal(
      V, P, i, front, zone, vl, speed, dt, g, cap, tdShare, Tdrive, throttle, brake, hand, absLvl, effBrakeF, isPlayerVeh,
    );
    V.wheelLocked[i] = lon.locked ? 1 : 0;
    if (lon.absPulse) absTriggered = 1;
    if (isPlayerVeh && typeof TyreTransient !== "undefined") {
      TyreTransient.stepFlatspot(V, i, lon.locked, speed, dt);
    }

    const alphaRaw = Math.atan2(vt, Math.max(Math.abs(vl), 1.2));
    const alpha =
      typeof TyreTransient !== "undefined"
        ? TyreTransient.relaxSlipAngle(V, i, alphaRaw, vl, dt, fzSafe)
        : alphaRaw;
    let fy = -cap * Math.sin(P.C * Math.atan(P.B * alpha));
    if (front && speed > 10 && Math.abs(alpha) > 0.16) {
      const overAlpha = Math.abs(alpha) - 0.16;
      fy *= 1.0 - Math.min(0.24, overAlpha * 0.65);
      frontUndersteer = Math.max(
        frontUndersteer,
        Math.min(1, overAlpha / 0.22),
      );
    }
    fy = fy * lowW + (1 - lowW) * ((-vt * P.m * 0.25) / 0.07);
    fy = Math.min(lon.latCap, Math.max(-lon.latCap, fy));
    if (i === 0) fyFL = fy;
    else if (i === 1) fyFR = fy;
    if (front) alphaFrontSum += alpha;

    const sl = Math.max(
      lon.spinning ? 0.55 + 0.45 * Math.min(1, Math.max(0, 1 - Math.abs(vl) / 14)) : 0,
      lon.locked ? Math.min(1, Math.max(0, Math.abs(vl) / 4)) : 0,
      Math.min(1, Math.max(0, (Math.abs(alpha) - 0.13) / 0.16)) * Math.min(1, Math.max(0, speed / 6)),
      brake && Math.abs(lon.fxd) > cap * 0.985 ? 0.35 * Math.min(1, Math.max(0, speed / 8)) : 0,
    );
    V.slip[i] +=
      ((zone === ZONE.ASPHALT || zone === ZONE.KERB || zone === ZONE.PIT
        ? sl
        : sl * 0.6 + Math.min(1, Math.max(0, speed / 10)) * 0.5) - V.slip[i]) * 0.3;

    let wT = vl / P.R;
    if (lon.spinning) wT = Math.max(Math.abs(wT), Math.min(rpmE / 9.5493 / Math.max(0.1, Math.abs(ratio)), Math.abs(wT) + 34)) * Math.sign(ratio || 1);
    if (lon.locked) wT = 0;
    V.omega[i] += (wT - V.omega[i]) * (lon.locked ? 0.5 : 0.35);
    V.spin[i] += V.omega[i] * dt;

    const fbx = front ? lon.fx * csw - fy * snw : lon.fx,
      fby = front ? lon.fx * snw + fy * csw : fy;
    Fx += fbx;
    Fy += fby;
    Mz += wlx * fby - wlz * fbx;
  }

  // --- Integración del chasis, grava, suelo, colisiones, boxes, cinemática y vueltas
  V.absActive += (absTriggered - V.absActive) * 0.35;
  V.understeer += (frontUndersteer - V.understeer) * 0.25;
  const kerbSide =
    (V.wzone[1] === ZONE.KERB ? 1 : 0) - (V.wzone[0] === ZONE.KERB ? 1 : 0);
  const kerbKick = kerbSide * Math.min(1.0, (V.kerbJolt || 0) * 1.4);
  V.steerMz =
    typeof TyreTransient !== "undefined"
      ? TyreTransient.computeAligningTorque(fyFL, fyFR, alphaFrontSum * 0.5, kerbKick)
      : 0;
  const trailMod = Math.max(0.45, Math.min(1.15, (effBrakeF - 0.5) / 0.16 + absLvl * 0.06));
  const brakeStab = brake > 0 && !hand ? effM * (1.5 + 0.11 * Math.abs(V.vx)) * brake * trailMod : 0;
  Mz -= (0.5 * 1.2 * (0.8 + (P.clA || 0) * 0.4) * P.L * P.L * Math.abs(V.vx) + effM * 1.8 + brakeStab) * V.r;
  // Diferencial bloqueado en aceleración: resiste la rotación (subviraje a la salida de curva)
  if (Number.isFinite(P.diffLock) && throttle > 0.05 && speed > 6) {
    Mz -= effM * 1.6 * (P.diffLock - 0.2) * throttle * V.r;
  }
  Fx -= 0.5 * 1.2 * aero.cdA * V.vx * Math.abs(V.vx) + effM * g * Math.sin(V.gPitch);
  Fy -= effM * g * Math.sin(V.gRoll);

  const axb = Fx / effM,
    ayb = Fy / effM;
  V.vx += (axb + V.r * V.vy) * dt;
  V.vy += (ayb - V.r * V.vx) * dt;
  V.r += (Mz / effIzz) * dt;
  if (speed < 0.25 && !throttle && Math.abs(Tdrive) < 30) {
    V.vx *= 0.9;
    V.vy *= 0.8;
    V.r *= 0.8;
  }
  stepGravelBeaching(V, P, dt, speed, throttle);
  V.ax += (axb - V.ax) * 0.18;
  V.ay += (ayb - V.ay) * 0.18;
  const c = Math.cos(V.yaw),
    s = Math.sin(V.yaw);
  const _px = V.x, _py = V.y, _pz = V.z, _pyaw = V.yaw, _ps = V.s, _pd = V.d;
  V.x += (V.vx * c - V.vy * s) * dt;
  V.z += (V.vx * s + V.vy * c) * dt;
  V.yaw += V.r * dt;

  vehicleGround(0.35, V);
  vehicleCollide(V);
  if (typeof PitSystem !== "undefined") PitSystem.step(V, dt);
  stepChassisKinematics(V, P, dt, speed, aero.wake);
  stepLapAndSectors(V, dt, throttle, brake);
  if (!Number.isFinite(V.x) || !Number.isFinite(V.y) || !Number.isFinite(V.z) || !Number.isFinite(V.yaw)) {
    if (!V._nanLogged) {
      V._nanLogged = true;
      console.error("[Physics NaN guard]", { sPrev: _ps, dPrev: _pd, zone: V.zone, wz0: V.wzone[0], fz0: V.fz[0], gPitch: V.gPitch, gRoll: V.gRoll, effM, ratio, Fx, Fy, Mz });
    }
    V.x = Number.isFinite(_px) ? _px : 0;
    V.y = Number.isFinite(_py) ? _py : 0;
    V.z = Number.isFinite(_pz) ? _pz : 0;
    V.yaw = Number.isFinite(_pyaw) ? _pyaw : 0;
    V.s = Number.isFinite(_ps) ? _ps : 0;
    V.d = Number.isFinite(_pd) ? _pd : 0;
    V.gPitch = 0; V.gRoll = 0;
    V.vx = 0; V.vy = 0; V.r = 0; V.ax = 0; V.ay = 0;
  }
}
