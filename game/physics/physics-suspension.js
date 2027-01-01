"use strict";
/*
 * game/physics/physics-suspension.js
 * Suspensión física independiente por rueda (muelle, amortiguador asimétrico,
 * barra estabilizadora ARB, perfil 3D de pianos, curvatura vertical en compresiones/rasantes
 * y cinemática de balanceo/cabeceo/heave del chasis).
 * Cero asignaciones por paso de simulación.
 */

const _fzTargets = new Float64Array(4);

function stepWheelSuspension(V, P, effM, g, dt, speed, dFzAeroF, dFzAeroR) {
  const dPitchDt = (V.gPitch - (V.prevGPitch || 0)) / dt;
  V.prevGPitch = V.gPitch;
  const aVertCrest = Math.max(-6.8, Math.min(11.5, V.vx * dPitchDt * 0.95));
  const gEff = Math.max(2.5, g + aVertCrest);
  const W = effM * gEff;
  const dFx = (effM * V.ax * P.h) / P.L;
  const dFy = (effM * V.ay * P.h) / P.tw;
  const cosg = Math.cos(V.gPitch);
  const splitF = Number.isFinite(P.rollSplitF) ? P.rollSplitF : 0.56;
  const splitR = 1 - splitF;

  _fzTargets[0] = Math.max(60, (((W * P.b) / P.L) * cosg - dFx) * 0.5 + dFy * splitF + dFzAeroF);
  _fzTargets[1] = Math.max(60, (((W * P.b) / P.L) * cosg - dFx) * 0.5 - dFy * splitF + dFzAeroF);
  _fzTargets[2] = Math.max(60, (((W * P.a) / P.L) * cosg + dFx) * 0.5 + dFy * splitR + dFzAeroR);
  _fzTargets[3] = Math.max(60, (((W * P.a) / P.L) * cosg + dFx) * 0.5 - dFy * splitR + dFzAeroR);

  if (!V.suspVel || V.suspVel.length !== 4) V.suspVel = new Float32Array(4);
  const suspStiff = P.damperStiff || 1.0;
  const suspDamp = P.damperDamp || 1.0;
  const springF = _phV("suspension.springFrontN", 148000);
  const springR = _phV("suspension.springRearN", 138000);
  const arbF = _phV("suspension.arbFrontN", 34000);
  const arbR = _phV("suspension.arbRearN", 24000);
  const rebZeta = _phV("suspension.reboundZeta", 0.82);
  const bmpZeta = _phV("suspension.bumpZeta", 0.62);
  const maxTravel = _phV("suspension.maxTravelM", 0.072) + (P.rideHeightM || 0);
  const bumpStiff = _phV("suspension.bumpstopStiffN", 260000);
  const spdRamp = Math.min(1, speed / 8);
  const wn = 22 * Math.sqrt(Math.max(0.5, suspStiff));
  let bottomingPeak = 0;
  let kerbJoltAcc = 0;

  for (let i = 0; i < 4; i++) {
    const front = i < 2;
    const kSpring = (front ? springF : springR) * suspStiff;
    const xEq = _fzTargets[i] / kSpring;
    const wz = V.wzone[i];
    let bump = 0;
    if (wz === ZONE.KERB) {
      const wi = V.whint ? V.whint[i] | 0 : 0;
      const kArr = V.d < 0 ? TRK.kerbL : TRK.kerbR;
      const kType = kArr ? kArr[wi] | 0 : 1;
      if (kType === 2) {
        // Piano plano FIA: vibración suave sin golpe brusco
        bump = (0.006 + 0.004 * Math.sin(V.s * 5.2 + i * 0.6)) * spdRamp;
        kerbJoltAcc += Math.abs(bump) * 9;
      } else if (kType === 3) {
        // Piano disuasorio (sausage kerb): impacto vertical intenso que desestabiliza la rueda
        bump = (0.015 + 0.011 * Math.sin(V.s * 5.2 + i * 0.6)) * spdRamp;
        if (wi % 3 !== 2) bump += 0.032 * spdRamp;
        kerbJoltAcc += Math.abs(bump) * 24;
      } else {
        // Piano clásico escalonado (tipo 1)
        bump = (0.012 + 0.009 * Math.sin(V.s * 5.2 + i * 0.6)) * spdRamp;
        kerbJoltAcc += Math.abs(bump) * 16;
      }
    } else if (wz === ZONE.GRAVEL || wz === ZONE.GRASS || wz === ZONE.ROUGH) {
      bump = 0.007 * Math.sin(V.s * 3.8 + i * 1.9) * spdRamp;
    } else if (typeof TyreTransient !== "undefined") {
      bump = TyreTransient.roadMicroBumpM(V, i, speed);
    }
    const zeta = (V.suspVel[i] < 0 ? rebZeta : bmpZeta) * suspDamp;
    const acc = (xEq + bump - V.susp[i]) * (wn * wn) - 2 * zeta * wn * V.suspVel[i];
    V.suspVel[i] = Math.max(-1.8, Math.min(1.8, V.suspVel[i] + acc * dt));
    V.susp[i] = Math.max(-0.025, Math.min(0.095, V.susp[i] + V.suspVel[i] * dt));
  }

  for (let i = 0; i < 4; i++) {
    const front = i < 2;
    const pair = i ^ 1;
    const kSpring = (front ? springF : springR) * suspStiff;
    const kArb = (front ? arbF * (P.arbFrontMult || 1) : arbR * (P.arbRearMult || 1)) * suspStiff;
    const fArb = kArb * (V.susp[i] - V.susp[pair]);
    let fBump = 0;
    if (V.susp[i] > maxTravel) {
      const over = V.susp[i] - maxTravel;
      fBump = over * bumpStiff;
      if (speed > 32) {
        bottomingPeak = Math.max(bottomingPeak, Math.min(1, over / 0.014));
      }
    }
    const fzDyn =
      kSpring * V.susp[i] +
      (front ? 4200 : 3800) * V.suspVel[i] +
      fArb * 0.35 +
      fBump;
    V.fz[i] = Math.max(60, Math.min(_fzTargets[i] * 1.9 + 4000, fzDyn));
  }

  V.bottoming += (bottomingPeak - (V.bottoming || 0)) * 0.45;
  V.kerbJolt += (Math.min(1, kerbJoltAcc) - (V.kerbJolt || 0)) * 0.35;
}

function stepChassisKinematics(V, P, dt, speed, aeroWake) {
  const dampStiff = P.damperStiff || 1.0;
  const kR = 78 * dampStiff;
  const cR = 9.5 * (P.damperDamp || 1.0);
  const rollScale = 0.0058 / Math.sqrt(Math.max(0.5, dampStiff)) / (P.rollStiffMult || 1);
  const kerbRollPulse =
    ((V.wzone[0] === ZONE.KERB || V.wzone[2] === ZONE.KERB ? 1 : 0) -
      (V.wzone[1] === ZONE.KERB || V.wzone[3] === ZONE.KERB ? 1 : 0)) *
    0.005 *
    Math.min(1, speed / 12) *
    Math.sin(V.s * 5.2);
  const rollT = Math.min(0.068, Math.max(-0.068, V.ay * rollScale + kerbRollPulse));
  const pitchT = Math.min(0.03, Math.max(-0.03, -V.ax * (V.ax < 0 ? 0.0034 : 0.003)));
  V.rollV += ((rollT - V.roll) * kR - V.rollV * cR) * dt;
  V.roll += V.rollV * dt;
  V.pitchV += ((pitchT - V.pitch) * kR * 1.15 - V.pitchV * cR) * dt;
  V.pitch += V.pitchV * dt;

  let rough = 0;
  for (let i = 0; i < 4; i++) {
    rough +=
      V.wzone[i] === ZONE.KERB
        ? 0.5
        : V.wzone[i] === ZONE.GRAVEL || V.wzone[i] === ZONE.ROUGH || V.wzone[i] === ZONE.GRASS
          ? 1
          : 0;
  }
  const buffetMinW = _phV("aeroWake.buffetMinWake", 0.15);
  const buffetMinSpd = _phV("aeroWake.buffetMinSpeedMs", 35.0);
  const wakeBuffet =
    aeroWake > buffetMinW && speed > buffetMinSpd
      ? aeroWake *
        _phV("aeroWake.buffetAmpM", 0.0035) *
        Math.sin(
          V.time * _phV("aeroWake.buffetTimeFreq", 47.0) +
            V.s * _phV("aeroWake.buffetDistFreq", 0.35),
        )
      : 0;
  const hT =
    (rough > 0
      ? Math.sin(V.time * 52) * 0.002 * rough * Math.min(1, Math.max(0, speed / 10))
      : 0) + wakeBuffet;
  V.heaveV += ((hT - V.heave) * 220 - V.heaveV * 14) * dt;
  V.heave += V.heaveV * dt;
}
