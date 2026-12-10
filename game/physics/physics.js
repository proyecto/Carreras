"use strict";
// Integrador principal de dinámica vehicular (motor, neumáticos Pacejka, aero y grava).
// Rebufo (slipstream) y aire sucio (dirty air) en estela de coches precedentes (cero asignaciones)
// Todos los parámetros de estela se leen desde config/game/physics.json (physics.aeroWake)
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

  if (typeof VEH !== "undefined")
    totalWake += aeroWakeContribution(
      V,
      VEH,
      L,
      minD,
      maxD,
      baseHW,
      coneExp,
      longExp,
      span,
    );
  if (
    typeof gridManagerInstance !== "undefined" &&
    gridManagerInstance &&
    Array.isArray(gridManagerInstance.rivals) &&
    gridManagerInstance.rivals.length > 0
  ) {
    for (let k = 0; k < gridManagerInstance.rivals.length; k++) {
      const r = gridManagerInstance.rivals[k];
      if (r && r.veh)
        totalWake += aeroWakeContribution(
          V,
          r.veh,
          L,
          minD,
          maxD,
          baseHW,
          coneExp,
          longExp,
          span,
        );
    }
  } else if (typeof VEH_RIVAL !== "undefined") {
    totalWake += aeroWakeContribution(
      V,
      VEH_RIVAL,
      L,
      minD,
      maxD,
      baseHW,
      coneExp,
      longExp,
      span,
    );
  }

  if (totalWake <= 0) return 0;
  const spdW = Math.min(1.0, (V.vx - minSpd) / Math.max(1.0, fullSpan));
  return Math.min(1.0, totalWake) * spdW;
}

function vehicleStep(keys, veh = VEH, vin = VIN) {
  const V = veh,
    P = V.vp || VP,
    dt = PHYS_DT,
    g = 9.81;
  vehicleSavePrev(V);
  // Entrada progressiva analógica/digital:
  // Teclado: rampa progressiva con ataque suave y retorno rápido para acelerador y freno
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
  // --- dirección digital progresiva con sensibilidad a la velocidad y respuesta no lineal
  if (!(keys & K_PADS)) {
    const rawSteer = (keys & K_D ? 1.0 : 0.0) - (keys & K_A ? 1.0 : 0.0);
    let sInRate = 3.2;
    if (rawSteer === 0) sInRate = 4.8;
    else if (Math.sign(rawSteer) !== Math.sign(vin[2]) && vin[2] !== 0)
      sInRate = 5.5;
    vin[2] += Math.min(
      sInRate * dt,
      Math.max(-sInRate * dt, rawSteer - vin[2]),
    );
  }
  const sIn = vin[2];
  const sInProg =
    keys & K_PADS ? sIn : Math.sign(sIn) * Math.pow(Math.abs(sIn), 1.25);
  const sMax = Math.min(
    0.6,
    Math.max(0.024, 0.6 / (1 + speed * 0.08 + speed * speed * 0.0028)),
  );
  // teclado: dirección digital progresiva; control: volante sigue la palanca
  // + par de auto-alineamiento (self-aligning torque) al contravolantear sobreviraje
  const satGain =
    speed > 8.0 && Math.abs(V.vy) > 0.35
      ? Math.max(
          -0.085,
          Math.min(
            0.085,
            Math.atan2(V.vy - V.r * P.b, Math.max(speed, 4.0)) * 0.24,
          ),
        )
      : 0;
  const sTgt = Math.max(-sMax, Math.min(sMax, sInProg * sMax + satGain));
  const sRate =
    (keys & K_PADS
      ? 2.8 + 6.0 * sMax
      : sIn !== 0 && Math.sign(sTgt - V.steer) === Math.sign(sIn)
        ? 2.2 + 3.0 * sMax
        : 3.8 + 2.0 * sMax) * dt;
  V.steer += Math.min(sRate, Math.max(-sRate, sTgt - V.steer));
  // --- Transmisión, régimen de motor y marcha atrás
  let reverse = false,
    throttle = thr,
    brake = brk;
  if (V.gear === 0) {
    // Marcha atrás engranada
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
  const wheelSpd =
    ((V.omega[0] + V.omega[1]) * df + (V.omega[2] + V.omega[3]) * dr) * 0.5;
  let ratio = reverse ? -P.rev * P.final : P.gears[V.gear - 1] * P.final;
  let rpm = Math.abs(wheelSpd * ratio) * 9.5493;
  if (!reverse) {
    const isManual =
      typeof VEH !== "undefined" &&
      V === VEH &&
      typeof GAME !== "undefined" &&
      GAME.manualGearbox;
    if (!isManual) {
      if (rpm > P.shiftUpRpm && V.gear < P.gears.length) {
        V.gear++;
      } else if (
        V.gear > 1 &&
        Math.abs(wheelSpd * P.gears[V.gear - 2] * P.final) * 9.5493 <
          P.shiftDownRpm
      )
        V.gear--;
    }
    ratio = P.gears[V.gear - 1] * P.final;
    rpm = Math.abs(wheelSpd * ratio) * 9.5493;
  }
  const rpmE = Math.min(
    P.maxRpm,
    Math.max(
      P.idleRpm,
      Math.max(
        rpm,
        1100 + throttle * 1900 * Math.min(1, Math.max(0, 1 - speed / 6)),
      ),
    ),
  ); // Deslizamiento de embrague en salida desde parado
  V.rpm += (rpmE - V.rpm) * 0.25;
  const ex = rpmE / 1000,
    ek = (ex - P.torquePeakStart) / P.torquePeakSpan,
    eT =
      P.torqueBase +
      P.torquePeak * Math.sin((ek < 0 ? 0 : ek > 1 ? 1 : ek) * PI) -
      (ex > P.torqueDropRpm ? (ex - P.torqueDropRpm) * P.torqueDrop : 0); // = engineTorque(rpmE), embutido
  let Tdrive = throttle * (eT > 0 ? eT : 0) * ratio * P.eff; // Par total transmitido a los ejes
  // Consumo real de gasolina (config/game/physics.json) y corte de motor si el depósito llega a 0 L
  const _pf = (_phC && _phC.fuel) || {};
  const isPlayerVeh = typeof VEH !== "undefined" && V === VEH;
  if (isPlayerVeh && typeof V.fuel === "number" && V.pitState !== "SERVICING") {
    const rpmNorm = Math.max(0, Math.min(1, rpmE / Math.max(1000, P.maxRpm)));
    const bIdle = _pf.burnIdlePerSec ? _pf.burnIdlePerSec.value : 0.0025;
    const bBase = _pf.burnThrottleBase ? _pf.burnThrottleBase.value : 0.016;
    const bRpm = _pf.burnThrottleRpm ? _pf.burnThrottleRpm.value : 0.022;
    const fuelBurn = (bIdle + throttle * (bBase + bRpm * rpmNorm)) * dt;
    V.fuel = Math.max(0, V.fuel - fuelBurn);
    if (V.fuel <= 0.001) {
      V.fuel = 0;
      Tdrive = 0;
    }
  }
  if (rpm > P.revLimitRpm) Tdrive = 0;
  if (reverse && V.vx < -11) Tdrive = 0;
  // Masa dinámica efectiva (coche seco + gasolina restante)
  const fDens = _pf.densityKgPerL ? _pf.densityKgPerL.value : P.fuelDensity || 0.75;
  const fuelKg =
    isPlayerVeh && typeof V.fuel === "number"
      ? Math.max(0, V.fuel) * fDens
      : 0;
  const effM = P.m + fuelKg;
  const effIzz = P.Izz * (effM / Math.max(1, P.m));
  // Sistema de control de tracción (TCS) modulado según la adherencia física real y nivel (0=OFF, 1..5)
  const tcLvl = V.tcLevel !== undefined ? V.tcLevel : 3;
  const tcMult = tcLvl === 0 ? 99 : 1.22 - tcLvl * 0.04;
  const driveMuF = P.mu * (ZMU[V.wzone[0]] + ZMU[V.wzone[1]]) * 0.5;
  const driveMuR = P.mu * (ZMU[V.wzone[2]] + ZMU[V.wzone[3]]) * 0.5;
  const maxDriveGrip =
    (P.driveF === 1.0
      ? (V.fz[0] + V.fz[1]) * driveMuF
      : P.driveF === 0.0
        ? (V.fz[2] + V.fz[3]) * driveMuR
        : ((V.fz[0] + V.fz[1]) * driveMuF + (V.fz[2] + V.fz[3]) * driveMuR) *
          0.5) * tcMult;
  const maxTdrive = maxDriveGrip * P.R;
  if (Tdrive > maxTdrive) Tdrive = maxTdrive;
  Tdrive -=
    (1 - throttle) * 0.012 * rpmE * Math.sign(wheelSpd) * Math.abs(ratio) * 0.1; // Freno motor
  // --- Carga vertical por rueda + curvatura vertical (compresión Eau Rouge / rasante Raidillon)
  // + suspensión física independiente (muelle, amortiguador asimétrico, barra estabilizadora ARB y pianos 3D)
  const dPitchDt = (V.gPitch - (V.prevGPitch || 0)) / dt;
  V.prevGPitch = V.gPitch;
  const aVertCrest = Math.max(-4.6, Math.min(5.6, V.vx * dPitchDt * 0.85));
  const gEff = Math.max(4.5, g + aVertCrest);
  const W = effM * gEff,
    dFx = (effM * V.ax * P.h) / P.L,
    dFy = (effM * V.ay * P.h) / P.tw;
  const cosg = Math.cos(V.gPitch);
  // Estela aerodinámica: rebufo en recta (menos drag) + aire sucio en curva (pérdida de carga delantera/trasera)
  const aeroWake = computeAeroWake(V);
  V.aeroWake = aeroWake;
  const maxDragRed = _phV("aeroWake.maxDragReduction", 0.52);
  const maxDirtyF = _phV("aeroWake.maxDirtyAirFrontLoss", 0.6);
  const maxDirtyR = _phV("aeroWake.maxDirtyAirRearLoss", 0.24);
  const maxDirtyMuF = _phV("aeroWake.maxDirtyAirFrontMuLoss", 0.16);
  const dirtyMuRefSpd = Math.max(1.0, _phV("aeroWake.dirtyMuRefSpeedMs", 55.0));
  // Downforce aerodinámico: F_down = 0.5 * rho * clA * v^2 (reducido por aire sucio, especialmente en el tren delantero)
  const aeroDown = 0.5 * 1.2 * (P.clA || 0) * V.vx * V.vx;
  const aSplit = P.aeroSplitF !== undefined ? P.aeroSplitF : 0.4;
  const dFzAeroF = aeroDown * aSplit * 0.5 * (1.0 - aeroWake * maxDirtyF);
  const dFzAeroR = aeroDown * (1 - aSplit) * 0.5 * (1.0 - aeroWake * maxDirtyR);
  const fzT0 = Math.max(60, (((W * P.b) / P.L) * cosg - dFx) * 0.5 + dFy * 0.56 + dFzAeroF);
  const fzT1 = Math.max(60, (((W * P.b) / P.L) * cosg - dFx) * 0.5 - dFy * 0.56 + dFzAeroF);
  const fzT2 = Math.max(60, (((W * P.a) / P.L) * cosg + dFx) * 0.5 + dFy * 0.44 + dFzAeroR);
  const fzT3 = Math.max(60, (((W * P.a) / P.L) * cosg + dFx) * 0.5 - dFy * 0.44 + dFzAeroR);
  const fzTargets = [fzT0, fzT1, fzT2, fzT3];
  if (!V.suspVel || V.suspVel.length !== 4) V.suspVel = new Float32Array(4);
  const suspStiff = P.damperStiff || 1.0;
  const suspDamp = P.damperDamp || 1.0;
  const maxTravel = 0.064 + (P.rideHeightM || 0);
  const spdRamp = Math.min(1, speed / 8);
  let bottomingPeak = 0;
  let kerbJoltAcc = 0;
  for (let i = 0; i < 4; i++) {
    const front = i < 2;
    const kSpring = (front ? 96000 : 88000) * suspStiff;
    const xEq = fzTargets[i] / kSpring;
    const wz = V.wzone[i];
    let bump = 0;
    if (wz === ZONE.KERB) {
      bump = (0.020 + 0.016 * Math.sin(V.s * 5.2 + i * 0.6)) * spdRamp;
      kerbJoltAcc += Math.abs(bump) * 24;
    } else if (wz === ZONE.GRAVEL || wz === ZONE.GRASS || wz === ZONE.ROUGH) {
      bump = 0.011 * Math.sin(V.s * 3.8 + i * 1.9) * spdRamp;
    }
    const wn = 22 * Math.sqrt(Math.max(0.5, suspStiff));
    // Amortiguación asimétrica GT3: rebote más firme (0.82) que compresión (0.62)
    const zeta = (V.suspVel[i] < 0 ? 0.82 : 0.62) * suspDamp;
    const acc = (xEq + bump - V.susp[i]) * (wn * wn) - 2 * zeta * wn * V.suspVel[i];
    V.suspVel[i] = Math.max(-1.8, Math.min(1.8, V.suspVel[i] + acc * dt));
    V.susp[i] = Math.max(-0.025, Math.min(0.095, V.susp[i] + V.suspVel[i] * dt));
  }
  for (let i = 0; i < 4; i++) {
    const front = i < 2;
    const pair = i ^ 1;
    const kSpring = (front ? 96000 : 88000) * suspStiff;
    const kArb = (front ? 34000 : 24000) * suspStiff;
    const fArb = kArb * (V.susp[i] - V.susp[pair]);
    let fBump = 0;
    if (V.susp[i] > maxTravel) {
      const over = V.susp[i] - maxTravel;
      fBump = over * 260000;
      if (speed > 32) {
        bottomingPeak = Math.max(bottomingPeak, Math.min(1, over / 0.014));
      }
    }
    const fzDyn =
      kSpring * V.susp[i] +
      (front ? 4200 : 3800) * V.suspVel[i] +
      fArb * 0.35 +
      fBump;
    V.fz[i] = Math.max(60, Math.min(fzTargets[i] * 1.9 + 4000, fzDyn));
  }
  V.bottoming += (bottomingPeak - (V.bottoming || 0)) * 0.45;
  V.kerbJolt += (Math.min(1, kerbJoltAcc) - (V.kerbJolt || 0)) * 0.35;
  if (isPlayerVeh && typeof TyreModel !== "undefined")
    TyreModel.step(V, dt, speed, brake);
  // --- Fuerzas de neumáticos (curvas de fricción Pacejka)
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
    ? (typeof TyreModel !== "undefined" ? 1.0 : P.tyreMuMult || 1.0) *
      (P.camberGripMult || 1.0)
    : 1.0;
  const tyreWearRate =
    isPlayerVeh && typeof TyreModel !== "undefined"
      ? TyreModel.wearRateFor(V)
      : P.tyreWearRate || 1.0;
  const tyreOptimalTemp =
    isPlayerVeh && typeof TyreModel !== "undefined"
      ? TyreModel.optimalTempFor(V)
      : 85;
  const absLvl =
    V.absLevel !== undefined ? Math.max(0, Math.min(5, V.absLevel | 0)) : 3;
  const rawBB =
    V.brakeBias !== undefined
      ? V.brakeBias
      : P.brakeF !== undefined
        ? P.brakeF
        : 0.62;
  const effBrakeF = Math.max(0.50, Math.min(0.74, rawBB));
  if (!V.brakeTemp || V.brakeTemp.length !== 4) {
    V.brakeTemp = new Float32Array(4).fill(120);
  }
  if (!V.wheelLocked || V.wheelLocked.length !== 4) {
    V.wheelLocked = new Uint8Array(4);
  }
  let absTriggered = 0;
  let frontUndersteer = 0;
  const ambBrakeTemp = 30;
  for (let i = 0; i < 4; i++) {
    const front = i < 2,
      zone = V.wzone[i],
      // Sensibilidad a la carga vertical + neumático trasero más ancho (GT3/deportivo)
      loadSens =
        1 - 0.13 * Math.max(-0.25, Math.min(1.0, (V.fz[i] - 3500) / 7000)),
      axleMu = front ? 0.96 : 1.08,
      wear = isPlayerVeh && V.tyreWear ? V.tyreWear[i] : 0,
      wearMult = 1.0 - Math.min(maxWearLoss, wear * maxWearLoss),
      dirtyMuMult =
        front && aeroWake > 0
          ? 1.0 - aeroWake * maxDirtyMuF * Math.min(1.0, Math.max(0, V.vx / dirtyMuRefSpd))
          : 1.0,
      tyreConditionMult =
        isPlayerVeh && typeof TyreModel !== "undefined"
          ? TyreModel.gripFactor(V, i, tyreOptimalTemp)
          : 1.0,
      mu =
        P.mu *
        ZMU[zone] *
        loadSens *
        axleMu *
        setupGripMult *
        wearMult *
        tyreConditionMult *
        dirtyMuMult,
      cap = mu * V.fz[i];
    if (isPlayerVeh && V.tyreWear && speed > 2.0) {
      const wearStep =
        (wearBase + V.slip[i] * wearSlip) *
        tyreWearRate *
        Math.min(2.0, speed / 45) *
        dt;
      V.tyreWear[i] = Math.min(1.0, V.tyreWear[i] + wearStep);
    }
    // Velocidad del parche de contacto en coordenadas del chasis
    const wlx = i < 2 ? P.a : -P.b,
      wlz = i & 1 ? P.tw * 0.5 : -P.tw * 0.5;
    const vxw = V.vx - V.r * wlz,
      vyw = V.vy + V.r * wlx;
    // En coordenadas de la rueda
    const vl = front ? vxw * cs + vyw * sn : vxw,
      vt = front ? -vxw * sn + vyw * cs : vyw;
    // longitudinal: demanda de tracción/freno con Brake Bias, temperatura de discos y ABS 0..5
    let fxd = 0,
      locked = false,
      spinning = false,
      absPulse = false;
    const tdShare = (front ? df : dr) * 0.5;
    if (tdShare > 0) fxd += (Tdrive * tdShare) / P.R;
    // Eficacia térmica del disco de freno: frío (<220 °C) muerde menos, óptimo 220..720 °C, fading >720 °C
    const bT = V.brakeTemp[i];
    let brakeThermEff = 1.0;
    if (isPlayerVeh) {
      if (bT < 220) {
        brakeThermEff = 0.86 + 0.14 * Math.max(0, (bT - ambBrakeTemp) / (220 - ambBrakeTemp));
      } else if (bT > 720) {
        brakeThermEff = Math.max(0.68, 1.0 - ((bT - 720) / 330) * 0.32);
      }
    }
    let bdem =
      brake *
      P.m *
      g *
      1.32 *
      brakeThermEff *
      (front ? effBrakeF : 1 - effBrakeF) *
      0.5;
    // Protección EBD trasera solo con ABS activo (permite trail braking real al bajar BB o desactivar ABS)
    if (!front && !hand && brake > 0 && absLvl > 0) {
      const ebdRatio = 0.72 + (5 - absLvl) * 0.04; // ABS 5 -> 0.72, ABS 1 -> 0.88
      const maxRearBrake = cap * ebdRatio;
      if (bdem > maxRearBrake) {
        bdem = maxRearBrake;
        absPulse = true;
      }
    }
    // Actualización térmica del disco (calentamiento por energía disipada + enfriamiento por velocidad)
    if (isPlayerVeh) {
      const brakePowerW = Math.min(bdem, cap) * Math.abs(vl);
      const heatRate = (front ? 0.00042 : 0.00034) * brakePowerW;
      const coolRate = (0.018 + 0.0014 * speed) * Math.max(0, bT - ambBrakeTemp);
      V.brakeTemp[i] = Math.max(ambBrakeTemp, Math.min(1080, bT + (heatRate - coolRate) * dt));
    }
    const dirL =
      Math.abs(vl) > 0.25
        ? Math.sign(vl)
        : Math.abs(fxd) > 1
          ? 0
          : (Math.sign(vl) * Math.abs(vl)) / 0.25;
    fxd -= bdem * dirL;
    if (!front && hand) {
      fxd = -cap * 0.92 * dirL;
      locked = Math.abs(vl) > 0.3;
    }
    const dragVFactor = Math.min(1, Math.abs(vl) / 0.35);
    const plowDrag =
      zone === ZONE.GRAVEL ? 0.28 * Math.min(2.0, Math.abs(vl) / 12.0) : 0;
    fxd -= (P.crr + (ZDRAG[zone] + plowDrag) * dragVFactor) * V.fz[i] * dirL;
    let fx = fxd,
      latCap;
    const isBrakingOver =
      brake > 0.05 &&
      !hand &&
      bdem > (tdShare > 0 ? (Math.abs(Tdrive) * tdShare) / P.R : 0);
    if (locked) {
      latCap = cap * 0.34;
    } else if (Math.abs(fxd) > cap * 0.96) {
      if (
        tdShare > 0 &&
        (Math.abs(Tdrive) * tdShare) / P.R > bdem &&
        throttle
      ) {
        fx = Math.sign(fxd) * cap * 0.9;
        spinning = true;
        latCap = cap * 0.78;
      } else if (isBrakingOver && absLvl === 0 && Math.abs(vl) > 1.5) {
        // ABS OFF: bloqueo real de la rueda (empezando por la rueda interior descargada al girar)
        locked = true;
        fx = Math.sign(fxd) * cap * 0.80;
        latCap = cap * 0.34;
      } else if (isBrakingOver && absLvl > 0) {
        // ABS regulable 1..5: modulación pulsante (~14 Hz) entre retención y margen lateral
        absPulse = true;
        const pulse = 0.5 + 0.5 * Math.sin(V.time * 88 + i * 1.7);
        const targetLong = 0.965 - absLvl * 0.016 - pulse * (0.04 + absLvl * 0.012);
        fx = Math.sign(fxd) * cap * Math.max(0.76, targetLong);
        const minLat = front ? 0.52 + absLvl * 0.045 : 0.66 + absLvl * 0.035;
        latCap = cap * minLat;
      } else {
        fx = Math.sign(fxd) * cap * 0.94;
        latCap = cap * (front ? 0.66 : 0.80);
      }
    } else {
      const fNorm = Math.min(1, Math.abs(fx) / Math.max(1, cap));
      latCap =
        cap *
        Math.max(
          front ? 0.50 : 0.70,
          Math.sqrt(Math.max(0, 1 - fNorm * fNorm)),
        );
    }
    V.wheelLocked[i] = locked ? 1 : 0;
    if (absPulse) absTriggered = 1;
    // lateral: Pacejka + caída de agarre delantero por sobre-giro (understeer scrubbing)
    const alpha = Math.atan2(vt, Math.max(Math.abs(vl), 1.2));
    let fy = -cap * Math.sin(P.C * Math.atan(P.B * alpha));
    if (front && speed > 10 && Math.abs(alpha) > 0.16) {
      const overAlpha = Math.abs(alpha) - 0.16;
      const scrub = Math.min(0.24, overAlpha * 0.65);
      fy *= 1.0 - scrub;
      frontUndersteer = Math.max(frontUndersteer, Math.min(1, overAlpha / 0.22));
    }
    fy = fy * lowW + (1 - lowW) * ((-vt * P.m * 0.25) / 0.07);
    fy = Math.min(latCap, Math.max(-latCap, fy));
    // derrapagem para efeitos
    const sl = Math.max(
      spinning
        ? 0.55 + 0.45 * Math.min(1, Math.max(0, 1 - Math.abs(vl) / 14))
        : 0,
      locked ? Math.min(1, Math.max(0, Math.abs(vl) / 4)) : 0,
      Math.min(1, Math.max(0, (Math.abs(alpha) - 0.13) / 0.16)) *
        Math.min(1, Math.max(0, speed / 6)),
      brake && Math.abs(fxd) > cap * 0.985
        ? 0.35 * Math.min(1, Math.max(0, speed / 8))
        : 0,
    );
    V.slip[i] +=
      ((zone === ZONE.ASPHALT || zone === ZONE.KERB || zone === ZONE.PIT
        ? sl
        : sl * 0.6 + Math.min(1, Math.max(0, speed / 10)) * 0.5) -
        V.slip[i]) *
      0.3;
    // rotación visual de la rueda
    let wT = vl / P.R;
    if (spinning)
      wT =
        Math.max(wT, Math.min(rpmE / 9.5493 / Math.abs(ratio), wT + 34)) *
        Math.sign(ratio);
    if (locked) wT = 0;
    V.omega[i] += (wT - V.omega[i]) * (locked ? 0.5 : 0.35);
    V.spin[i] += V.omega[i] * dt;
    // hacia el sistema de referencia del chasis
    const fbx = front ? fx * cs - fy * sn : fx,
      fby = front ? fx * sn + fy * cs : fy;
    Fx += fbx;
    Fy += fby;
    Mz += wlx * fby - wlz * fbx;
  }
  V.absActive += (absTriggered - V.absActive) * 0.35;
  V.understeer += (frontUndersteer - V.understeer) * 0.25;
  // Estabilidad aerodinámica, amortiguamiento de guiñada y respuesta de trail braking según Brake Bias / ABS
  const trailMod = Math.max(0.45, Math.min(1.15, (effBrakeF - 0.50) / 0.16 + absLvl * 0.06));
  const brakeStab =
    brake > 0 && !hand ? effM * (1.5 + 0.11 * Math.abs(V.vx)) * brake * trailMod : 0;
  Mz -=
    (0.5 * 1.2 * (0.8 + (P.clA || 0) * 0.4) * P.L * P.L * Math.abs(V.vx) +
      effM * 1.8 +
      brakeStab) *
    V.r;
  // resistencia aerodinámica (reducida por rebufo/slipstream) y gravedad en pendientes
  const effCdA = P.cdA * (1.0 - aeroWake * maxDragRed);
  Fx -= 0.5 * 1.2 * effCdA * V.vx * Math.abs(V.vx);
  Fx -= effM * g * Math.sin(V.gPitch);
  Fy -= effM * g * Math.sin(V.gRoll);
  // integración (sistema de referencia del chasis rotatorio)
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
  // Empanzamiento realista en grava profunda (GT con fondo plano bajo):
  // Si pierde inercia (< ~6.5 km/h) con 3+ ruedas en la grava, el chasis apoya en la arena y no puede salir solo.
  let gravelWheels = 0;
  for (let i = 0; i < 4; i++) if (V.wzone[i] === ZONE.GRAVEL) gravelWheels++;
  if (!V.beached) {
    if (gravelWheels >= 3 && speed < 1.8) {
      V.gravelTime = (V.gravelTime || 0) + dt;
      if (V.gravelTime > 0.35 || (gravelWheels === 4 && speed < 1.0)) {
        V.beached = true;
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
  V.ax += (axb - V.ax) * 0.18;
  V.ay += (ayb - V.ay) * 0.18;
  const c = Math.cos(V.yaw),
    s = Math.sin(V.yaw);
  V.x += (V.vx * c - V.vy * s) * dt;
  V.z += (V.vx * s + V.vy * c) * dt;
  V.yaw += V.r * dt;
  // Contacto con suelo, colisión con barreras y sistema de boxes (limitador + parada)
  vehicleGround(0.35, V);
  vehicleCollide(V);
  if (typeof PitSystem !== "undefined") PitSystem.step(V, dt);
  // Cinemática de la carrocería sobre la suspensión: balanceo lateral, hundimiento en frenada y cabeceo
  const dampStiff = P.damperStiff || 1.0;
  const kR = 78 * dampStiff,
    cR = 9.5 * (P.damperDamp || 1.0);
  const rollScale = 0.0058 / Math.sqrt(Math.max(0.5, dampStiff));
  // Balanceo adicional por pianos asimétricos (sacudida física al morder un piano por un lado)
  const kerbRollPulse =
    ((V.wzone[0] === ZONE.KERB || V.wzone[2] === ZONE.KERB ? 1 : 0) -
      (V.wzone[1] === ZONE.KERB || V.wzone[3] === ZONE.KERB ? 1 : 0)) *
    0.012 *
    Math.min(1, speed / 12) *
    Math.sin(V.s * 5.2);
  const rollT = Math.min(0.068, Math.max(-0.068, V.ay * rollScale + kerbRollPulse)),
    pitchT = Math.min(
      0.03,
      Math.max(-0.03, -V.ax * (V.ax < 0 ? 0.0034 : 0.003)),
    );
  V.rollV += ((rollT - V.roll) * kR - V.rollV * cR) * dt;
  V.roll += V.rollV * dt;
  V.pitchV += ((pitchT - V.pitch) * kR * 1.15 - V.pitchV * cR) * dt;
  V.pitch += V.pitchV * dt;
  // Vibración en pianos y fuera de pista
  let rough = 0;
  for (let i = 0; i < 4; i++)
    rough +=
      V.wzone[i] === ZONE.KERB
        ? 0.5
        : V.wzone[i] === ZONE.GRAVEL ||
            V.wzone[i] === ZONE.ROUGH ||
            V.wzone[i] === ZONE.GRASS
          ? 1
          : 0;
  const buffetMinW = _phV("aeroWake.buffetMinWake", 0.15);
  const buffetMinSpd = _phV("aeroWake.buffetMinSpeedMs", 35.0);
  const wakeBuffet =
    aeroWake > buffetMinW && speed > buffetMinSpd
      ? aeroWake *
        _phV("aeroWake.buffetAmpM", 0.008) *
        Math.sin(
          V.time * _phV("aeroWake.buffetTimeFreq", 47.0) +
            V.s * _phV("aeroWake.buffetDistFreq", 0.35),
        )
      : 0;
  const hT =
    (rough > 0
      ? Math.sin(V.time * 61) *
        0.004 *
        rough *
        Math.min(1, Math.max(0, speed / 8))
      : 0) + wakeBuffet;
  V.heaveV += ((hT - V.heave) * 220 - V.heaveV * 14) * dt;
  V.heave += V.heaveV * dt;
  // estadísticas de la vuelta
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
  for (let i = 0; i < 4; i++)
    if (
      V.wzone[i] !== ZONE.ASPHALT &&
      V.wzone[i] !== ZONE.KERB &&
      V.wzone[i] !== ZONE.PIT
    )
      off++;
  if (off > 0) V.offCount++;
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

// colisión con las barreras laterales: prueba las 4 esquinas, empuja de vuelta y refleja la velocidad
