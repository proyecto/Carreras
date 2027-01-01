"use strict";
/*
 * game/physics/physics-brakes.js
 * Dinámica longitudinal por rueda: temperatura térmica de discos (frío/óptimo/fading),
 * reparto de frenada (Brake Bias), ABS regulable (0..5), EBD y bloqueo de rueda interior.
 * Cero asignaciones por paso de simulación.
 */

const _longOut = {
  fx: 0,
  fxd: 0,
  latCap: 0,
  locked: false,
  spinning: false,
  absPulse: false,
};

function resolveWheelLongitudinal(
  V,
  P,
  i,
  front,
  zone,
  vl,
  speed,
  dt,
  g,
  cap,
  tdShare,
  Tdrive,
  throttle,
  brake,
  hand,
  absLvl,
  effBrakeF,
  isPlayerVeh,
) {
  let fxd = 0;
  let locked = false;
  let spinning = false;
  let absPulse = false;
  const ambBrakeTemp = _phV("brakes.ambientTempC", 30);
  const optMinC = _phV("brakes.optimalMinC", 220);
  const fadeStartC = _phV("brakes.fadeStartC", 720);
  const maxTempC = _phV("brakes.maxTempC", 1080);
  const coldMinEff = _phV("brakes.coldMinEff", 0.86);
  const fadeMinEff = _phV("brakes.fadeMinEff", 0.68);
  const heatRateF = _phV("brakes.heatRateFront", 0.00042);
  const heatRateR = _phV("brakes.heatRateRear", 0.00034);
  const coolBase = _phV("brakes.coolBase", 0.018);
  const coolSpeed = _phV("brakes.coolSpeed", 0.0014);

  if (tdShare > 0) fxd += (Tdrive * tdShare) / P.R;

  // Eficacia térmica del disco: frío (<optMinC) muerde menos, óptimo optMinC..fadeStartC, fading >fadeStartC
  const bT = V.brakeTemp[i];
  let brakeThermEff = 1.0;
  if (isPlayerVeh) {
    if (bT < optMinC) {
      brakeThermEff =
        coldMinEff +
        (1.0 - coldMinEff) * Math.max(0, (bT - ambBrakeTemp) / Math.max(1, optMinC - ambBrakeTemp));
    } else if (bT > fadeStartC) {
      brakeThermEff = Math.max(
        fadeMinEff,
        1.0 - ((bT - fadeStartC) / Math.max(1, maxTempC - fadeStartC)) * (1.0 - fadeMinEff),
      );
    }
  }

  const brakeDmgEff =
    typeof DamageSystem !== "undefined" ? DamageSystem.getBrakeEfficiency(V.damage) : 1.0;
  let bdem =
    brake * P.m * g * 1.32 * brakeThermEff * brakeDmgEff * (front ? effBrakeF : 1 - effBrakeF) * 0.5;

  // Protección EBD trasera solo con ABS activo (permite trail braking real al bajar BB o con ABS OFF)
  if (!front && !hand && brake > 0 && absLvl > 0) {
    const ebdRatio = 0.72 + (5 - absLvl) * 0.04;
    const maxRearBrake = cap * ebdRatio;
    if (bdem > maxRearBrake) {
      bdem = maxRearBrake;
      absPulse = true;
    }
  }

  // Actualización térmica del disco
  if (isPlayerVeh) {
    const brakePowerW = Math.min(bdem, cap) * Math.abs(vl);
    const heatRate = (front ? heatRateF : heatRateR) * brakePowerW;
    const coolRate = (coolBase + coolSpeed * speed) * Math.max(0, bT - ambBrakeTemp);
    V.brakeTemp[i] = Math.max(ambBrakeTemp, Math.min(maxTempC, bT + (heatRate - coolRate) * dt));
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
  const plowDrag = zone === ZONE.GRAVEL ? 0.28 * Math.min(2.0, Math.abs(vl) / 12.0) : 0;
  fxd -= (P.crr + ((ZDRAG[zone] ?? 0.04) + plowDrag) * dragVFactor) * V.fz[i] * dirL;

  let fx = fxd;
  let latCap;
  const isBrakingOver =
    brake > 0.05 &&
    !hand &&
    bdem > (tdShare > 0 ? (Math.abs(Tdrive) * tdShare) / P.R : 0);

  if (locked) {
    latCap = cap * 0.34;
  } else if (Math.abs(fxd) > cap * 0.96) {
    if (tdShare > 0 && (Math.abs(Tdrive) * tdShare) / P.R > bdem && throttle) {
      fx = Math.sign(fxd) * cap * 0.9;
      spinning = true;
      latCap = cap * 0.78;
    } else if (isBrakingOver && absLvl === 0 && Math.abs(vl) > 1.5) {
      // ABS OFF: bloqueo real de la rueda (empezando por la rueda interior descargada)
      locked = true;
      fx = Math.sign(fxd) * cap * 0.8;
      latCap = cap * 0.34;
    } else if (isBrakingOver && absLvl > 0) {
      // ABS regulable 1..5: modulación pulsante (~14 Hz); niveles agresivos (1..2) permiten micro-bloqueo en rueda descargada
      absPulse = true;
      const pulse = 0.5 + 0.5 * Math.sin(V.time * 88 + i * 1.7);
      if (absLvl <= 2 && Math.abs(vl) > 4.0 && Math.abs(fxd) > cap * (1.22 + absLvl * 0.14) && pulse < 0.26) {
        locked = true;
      }
      const targetLong = 0.965 - absLvl * 0.016 - pulse * (0.04 + absLvl * 0.012);
      fx = Math.sign(fxd) * cap * Math.max(0.76, targetLong);
      const minLat = front ? 0.52 + absLvl * 0.045 : 0.66 + absLvl * 0.035;
      latCap = cap * minLat;
    } else {
      fx = Math.sign(fxd) * cap * 0.94;
      latCap = cap * (front ? 0.66 : 0.8);
    }
  } else {
    const fNorm = Math.min(1, Math.abs(fx) / Math.max(1, cap));
    latCap = cap * Math.max(front ? 0.5 : 0.7, Math.sqrt(Math.max(0, 1 - fNorm * fNorm)));
  }

  _longOut.fx = fx;
  _longOut.fxd = fxd;
  _longOut.latCap = latCap;
  _longOut.locked = locked;
  _longOut.spinning = spinning;
  _longOut.absPulse = absPulse;
  return _longOut;
}
