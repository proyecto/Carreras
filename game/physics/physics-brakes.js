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
  const ambBrakeTemp = 30;

  if (tdShare > 0) fxd += (Tdrive * tdShare) / P.R;

  // Eficacia térmica del disco: frío (<220 °C) muerde menos, óptimo 220..720 °C, fading >720 °C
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
    brake * P.m * g * 1.32 * brakeThermEff * (front ? effBrakeF : 1 - effBrakeF) * 0.5;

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
  const plowDrag = zone === ZONE.GRAVEL ? 0.28 * Math.min(2.0, Math.abs(vl) / 12.0) : 0;
  fxd -= (P.crr + (ZDRAG[zone] + plowDrag) * dragVFactor) * V.fz[i] * dirL;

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
      // ABS regulable 1..5: modulación pulsante (~14 Hz)
      absPulse = true;
      const pulse = 0.5 + 0.5 * Math.sin(V.time * 88 + i * 1.7);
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
