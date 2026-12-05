"use strict";

const TyreModel = (() => {
  const WHEEL_COUNT = 4;
  const COMPOUNDS = {
    soft: { optimalTempC: 90, short: "SOFT" },
    medium: { optimalTempC: 85, short: "MED" },
    hard: { optimalTempC: 80, short: "HARD" },
  };

  function configValue(key, fallback) {
    return typeof _phV === "function"
      ? _phV(`tyres.${key}`, fallback)
      : fallback;
  }

  const CONFIG = {
    ambientTempC: configValue("ambientTempC", 20),
    coldPressureBar: configValue("coldPressureBar", 1.4),
    optimalPressureBar: configValue("optimalPressureBar", 1.9),
    surfaceHeatTimeSec: configValue("surfaceHeatTimeSec", 5),
    coreHeatTimeSec: configValue("coreHeatTimeSec", 28),
    serviceTempC: configValue("serviceTempC", 85),
    tempGripRangeC: configValue("tempGripRangeC", 60),
    maxTempGripLoss: configValue("maxTempGripLoss", 0.22),
    pressureGripLossPerBar: configValue("pressureGripLossPerBar", 0.16),
  };

  function optimalTempFor(vehicle) {
    const id = vehicle.tyreCompound || "medium";
    if (
      typeof GarageSetup !== "undefined" &&
      GarageSetup.findPart &&
      GarageSetup.parts &&
      GarageSetup.parts.tyre
    ) {
      const part = GarageSetup.findPart("tyre", id);
      if (part && part.optTemp) return part.optTemp;
    }
    return (COMPOUNDS[id] || COMPOUNDS.medium).optimalTempC;
  }

  function ensureState(vehicle) {
    if (!vehicle.tyreWear || vehicle.tyreWear.length !== WHEEL_COUNT)
      vehicle.tyreWear = new Float32Array(WHEEL_COUNT);
    if (!vehicle.tyrePressure || vehicle.tyrePressure.length !== WHEEL_COUNT)
      vehicle.tyrePressure = new Float32Array(WHEEL_COUNT);
    if (!vehicle.tyreCoreTemp || vehicle.tyreCoreTemp.length !== WHEEL_COUNT)
      vehicle.tyreCoreTemp = new Float32Array(WHEEL_COUNT);
    if (
      !vehicle.tyreSurfaceTemp ||
      vehicle.tyreSurfaceTemp.length !== WHEEL_COUNT
    )
      vehicle.tyreSurfaceTemp = new Float32Array(WHEEL_COUNT);
  }

  function pressureAtTemp(tempC, ambientC, coldPressureBar) {
    const tempK = Math.max(1, tempC + 273.15);
    const ambientK = Math.max(1, ambientC + 273.15);
    return (coldPressureBar + 1) * (tempK / ambientK) - 1;
  }

  function reset(vehicle, temperatureC) {
    if (!vehicle) return;
    ensureState(vehicle);
    const ambientC = CONFIG.ambientTempC;
    const tempC = Number.isFinite(temperatureC) ? temperatureC : ambientC;
    vehicle.tyreWear.fill(0);
    vehicle.tyreCoreTemp.fill(tempC);
    vehicle.tyreSurfaceTemp.fill(tempC);
    vehicle.tyrePressure.fill(
      pressureAtTemp(tempC, ambientC, CONFIG.coldPressureBar),
    );
  }

  function step(vehicle, dt, speed, brake) {
    if (!vehicle || vehicle.pitState === "SERVICING") return;
    ensureState(vehicle);
    const ambientC = CONFIG.ambientTempC;
    const surfaceTime = Math.max(0.1, CONFIG.surfaceHeatTimeSec);
    const coreTime = Math.max(0.1, CONFIG.coreHeatTimeSec);
    const surfaceBlend = 1 - Math.exp(-dt / surfaceTime);
    const coreBlend = 1 - Math.exp(-dt / coreTime);
    const rollingHeat = Math.min(58, 10 + Math.max(0, speed) * 0.72);
    const braking = Math.max(0, Math.min(1, brake || 0));

    for (let i = 0; i < WHEEL_COUNT; i++) {
      const load = Math.max(
        0.5,
        Math.min(1.6, (vehicle.fz && vehicle.fz[i] / 3500) || 1),
      );
      const slip = Math.max(
        0,
        Math.min(1, (vehicle.slip && vehicle.slip[i]) || 0),
      );
      const surfaceTarget =
        ambientC +
        rollingHeat * (0.65 + load * 0.35) +
        slip * Math.min(65, Math.max(0, speed)) * 0.9 +
        braking * (i < 2 ? 14 : 7);
      vehicle.tyreSurfaceTemp[i] +=
        (surfaceTarget - vehicle.tyreSurfaceTemp[i]) * surfaceBlend;

      const coreTarget =
        ambientC +
        (vehicle.tyreSurfaceTemp[i] - ambientC) * 0.88 +
        slip * 4 +
        (load - 1) * 2;
      vehicle.tyreCoreTemp[i] +=
        (coreTarget - vehicle.tyreCoreTemp[i]) * coreBlend;
      vehicle.tyrePressure[i] = pressureAtTemp(
        vehicle.tyreCoreTemp[i],
        ambientC,
        CONFIG.coldPressureBar,
      );
    }
  }

  function gripFactor(vehicle, wheelIndex, optimalTempC) {
    if (!vehicle) return 1;
    if (!Number.isFinite(optimalTempC)) optimalTempC = optimalTempFor(vehicle);
    const coreTemp = vehicle.tyreCoreTemp && vehicle.tyreCoreTemp[wheelIndex];
    const surfaceTemp =
      vehicle.tyreSurfaceTemp && vehicle.tyreSurfaceTemp[wheelIndex];
    const pressure = vehicle.tyrePressure && vehicle.tyrePressure[wheelIndex];
    if (
      !Number.isFinite(coreTemp) ||
      !Number.isFinite(surfaceTemp) ||
      !Number.isFinite(pressure)
    )
      return 1;

    const tempRange = Math.max(1, CONFIG.tempGripRangeC);
    const maxTempLoss = CONFIG.maxTempGripLoss;
    const coreDelta = (coreTemp - optimalTempC) / tempRange;
    const surfaceDelta = (surfaceTemp - optimalTempC) / tempRange;
    const tempLoss = Math.min(
      maxTempLoss,
      0.16 * coreDelta * coreDelta + 0.06 * surfaceDelta * surfaceDelta,
    );
    const pressureDelta = Math.abs(
      pressure - CONFIG.optimalPressureBar,
    );
    const pressureLoss = Math.min(
      0.18,
      pressureDelta * CONFIG.pressureGripLossPerBar,
    );
    return Math.max(0.65, (1 - tempLoss) * (1 - pressureLoss));
  }

  return {
    reset,
    step,
    gripFactor,
    optimalTempFor,
    service(vehicle) {
      reset(vehicle, CONFIG.serviceTempC);
    },
  };
})();

if (typeof globalThis !== "undefined") globalThis.TyreModel = TyreModel;
if (typeof module !== "undefined" && module.exports)
  module.exports = TyreModel;
