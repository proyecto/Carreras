"use strict";

const TyreModel = (() => {
  const WHEEL_COUNT = 4;
  const COMPOUNDS = {
    soft: {
      optimalTempC: 90,
      short: "SOFT",
      muMult: 1.06,
      wearRate: 1.65,
    },
    medium: {
      optimalTempC: 85,
      short: "MED",
      muMult: 1,
      wearRate: 1,
    },
    hard: {
      optimalTempC: 80,
      short: "HARD",
      muMult: 0.95,
      wearRate: 0.58,
    },
    wet: {
      optimalTempC: 55,
      short: "WET",
      muMult: 0.96,
      wearRate: 1.25,
    },
  };
  const BAR_TO_PSI = 14.5038;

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

  function compoundPart(id) {
    const parts =
      typeof GarageSetup !== "undefined" &&
      GarageSetup.parts &&
      GarageSetup.parts.tyre;
    if (Array.isArray(parts)) {
      for (let i = 0; i < parts.length; i++) {
        if (parts[i] && parts[i].id === id) return parts[i];
      }
    }
    return COMPOUNDS[id] || COMPOUNDS.medium;
  }

  function isValidCompound(id) {
    if (Object.prototype.hasOwnProperty.call(COMPOUNDS, id)) return true;
    const parts =
      typeof GarageSetup !== "undefined" &&
      GarageSetup.parts &&
      GarageSetup.parts.tyre;
    return Array.isArray(parts) && parts.some((part) => part.id === id);
  }

  function optimalTempFor(vehicle) {
    const id = vehicle && vehicle.tyreCompound ? vehicle.tyreCompound : "medium";
    const part = compoundPart(id);
    return part.optTemp || part.optimalTempC || COMPOUNDS.medium.optimalTempC;
  }

  function wearRateFor(vehicle) {
    const id = vehicle && vehicle.tyreCompound ? vehicle.tyreCompound : "medium";
    const rate = compoundPart(id).wearRate;
    return Number.isFinite(rate) && rate > 0 ? rate : 1;
  }

  function setCompound(vehicle, id) {
    if (!vehicle || !isValidCompound(id)) return false;
    vehicle.tyreCompound = id;
    return true;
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
    if (!vehicle.tyreIMO || vehicle.tyreIMO.length !== WHEEL_COUNT * 3)
      vehicle.tyreIMO = new Float32Array(WHEEL_COUNT * 3).fill(CONFIG.ambientTempC);
    if (!vehicle.tyreMarbles || vehicle.tyreMarbles.length !== WHEEL_COUNT)
      vehicle.tyreMarbles = new Float32Array(WHEEL_COUNT);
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
    vehicle.tyreIMO.fill(tempC);
    vehicle.tyreMarbles.fill(0);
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
    const isWet = typeof GAME !== "undefined" && GAME.weather === "wet";
    const compId = vehicle.tyreCompound || "medium";
    const wetHeatScale = isWet
      ? compId === "wet"
        ? 0.68
        : 0.58
      : compId === "wet"
        ? 1.35
        : 1.0;
    const ayG = Math.max(-2.5, Math.min(2.5, (vehicle.ay || 0) / 9.81));
    const spdK = Math.min(1, Math.max(0, speed) / 50);
    const hw = typeof TRK !== "undefined" && TRK && TRK.hw ? TRK.hw : 6.0;
    const offLine = Math.abs(vehicle.d || 0) > hw * 0.62;

    for (let i = 0; i < WHEEL_COUNT; i++) {
      const load = Math.max(
        0.5,
        Math.min(1.6, (vehicle.fz && vehicle.fz[i] / 3500) || 1),
      );
      const slip = Math.max(
        0,
        Math.min(1, (vehicle.slip && vehicle.slip[i]) || 0),
      );
      const baseHeat =
        (rollingHeat * (0.65 + load * 0.35) +
          slip * Math.min(65, Math.max(0, speed)) * 0.9 +
          braking * (i < 2 ? 14 : 7)) *
        wetHeatScale;
      const surfaceTarget = ambientC + baseHeat;

      // Temperatura por 3 zonas IMO (Interior / Centro / Exterior) según camber, apoyo lateral y presión PSI
      const isRight = (i & 1) === 1;
      const outerLoad = isRight ? Math.max(0, ayG) : Math.max(0, -ayG);
      const innerLoad = isRight ? Math.max(0, -ayG) : Math.max(0, ayG);
      const psi = (vehicle.tyrePressure[i] || CONFIG.coldPressureBar) * BAR_TO_PSI;
      const overPsi = Math.max(0, psi - 28.2);
      const underPsi = Math.max(0, 26.8 - psi);
      // Camber real del coche/garaje (rad -> grados) conectado al calentamiento asimétrico Interior vs Exterior
      const vpRef = vehicle.vp || (typeof VP !== "undefined" ? VP : null);
      const camberRad =
        vehicle.setup && Number.isFinite(i < 2 ? vehicle.setup.camberFront : vehicle.setup.camberRear)
          ? Math.abs(i < 2 ? vehicle.setup.camberFront : vehicle.setup.camberRear) * (Math.PI / 180)
          : Math.abs((vpRef && vpRef.camberRad) || -0.035);
      const camberDeg = Math.min(5.0, Math.max(0.5, camberRad * (180 / Math.PI)));
      const camberInnerBias = camberDeg * 2.15 * spdK;
      const camberOuterCool = camberDeg * 1.15 * spdK;
      const tgtI =
        surfaceTarget + camberInnerBias + innerLoad * 4.5 + underPsi * 3.0;
      const tgtM =
        surfaceTarget + overPsi * 4.0 + slip * 3.0 - underPsi * 1.5;
      const tgtO =
        surfaceTarget - camberOuterCool + outerLoad * 8.2 + underPsi * 3.0;
      const imoBlend = Math.min(1, surfaceBlend * 1.15);
      const k3 = i * 3;
      vehicle.tyreIMO[k3] += (tgtI - vehicle.tyreIMO[k3]) * imoBlend;
      vehicle.tyreIMO[k3 + 1] += (tgtM - vehicle.tyreIMO[k3 + 1]) * imoBlend;
      vehicle.tyreIMO[k3 + 2] += (tgtO - vehicle.tyreIMO[k3 + 2]) * imoBlend;
      vehicle.tyreSurfaceTemp[i] =
        (vehicle.tyreIMO[k3] + vehicle.tyreIMO[k3 + 1] + vehicle.tyreIMO[k3 + 2]) / 3;

      const coreTarget =
        ambientC +
        (vehicle.tyreSurfaceTemp[i] - ambientC) * 0.88 +
        slip * 4 +
        (load - 1) * 2;
      vehicle.tyreCoreTemp[i] +=
        (coreTarget - vehicle.tyreCoreTemp[i]) * coreBlend;
      const coldBar =
        vehicle.setup && Number.isFinite(i < 2 ? vehicle.setup.psiFront : vehicle.setup.psiRear)
          ? (i < 2 ? vehicle.setup.psiFront : vehicle.setup.psiRear) / BAR_TO_PSI
          : CONFIG.coldPressureBar;
      vehicle.tyrePressure[i] = pressureAtTemp(
        vehicle.tyreCoreTemp[i],
        ambientC,
        coldBar,
      );

      // Suciedad / marbles fuera de la trazada ideal
      const wZone = vehicle.wzone ? vehicle.wzone[i] : 0;
      if (isWet) {
        vehicle.tyreMarbles[i] = Math.max(0, vehicle.tyreMarbles[i] - dt * 0.45);
      } else if (speed > 6) {
        if (wZone === 2 || wZone === 3) {
          vehicle.tyreMarbles[i] = Math.min(1, vehicle.tyreMarbles[i] + dt * 0.65);
        } else if (wZone === 0 && offLine) {
          vehicle.tyreMarbles[i] = Math.min(1, vehicle.tyreMarbles[i] + dt * 0.25);
        } else {
          vehicle.tyreMarbles[i] = Math.max(0, vehicle.tyreMarbles[i] - dt * 0.22);
        }
      }
    }
  }

  function gripFactor(vehicle, wheelIndex, optimalTempC) {
    if (!vehicle) return 1;
    const compound = compoundPart(vehicle.tyreCompound || "medium");
    const compoundGrip =
      Number.isFinite(compound.muMult) && compound.muMult > 0
        ? compound.muMult
        : 1;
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
      return compoundGrip;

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
    let grip = compoundGrip * Math.max(0.65, (1 - tempLoss) * (1 - pressureLoss));

    // Penalización por clima mojado continuo + mayor agarre en el carril seco (Dry Line)
    const localWet =
      typeof WeatherSystem !== "undefined" && typeof WeatherSystem.getLocalWetness === "function"
        ? WeatherSystem.getLocalWetness(vehicle.s || 0, vehicle.d || 0)
        : typeof GAME !== "undefined" && GAME.weather === "wet"
          ? 0.9
          : 0;
    const compId = vehicle.tyreCompound || "medium";
    if (localWet > 0.03) {
      const targetMult = compId === "wet" ? 0.91 : 0.60;
      grip *= 1.0 - localWet * (1.0 - targetMult);
      const dryLine =
        typeof WeatherSystem !== "undefined" ? WeatherSystem.getDryLine() : 0;
      if (dryLine < 0.25 && Math.abs(vehicle.d || 0) < 2.2) {
        grip *= 1.0 - localWet * 0.08 * (1.0 - dryLine * 4.0);
      }
    } else if (compId === "wet") {
      grip *= 0.84; // Neumático de lluvia en seco se degrada y rinde menos
    }

    // Penalización por desequilibrio térmico IMO (blistering >116°C o spread I-O excesivo por mal camber/presión)
    if (vehicle.tyreIMO && vehicle.tyreIMO.length >= (wheelIndex + 1) * 3) {
      const k3 = wheelIndex * 3;
      const tI = vehicle.tyreIMO[k3];
      const tM = vehicle.tyreIMO[k3 + 1];
      const tO = vehicle.tyreIMO[k3 + 2];
      const spreadIO = Math.abs(tI - tO);
      const peakZone = Math.max(tI, tM, tO);
      let imoPenalty = 0;
      if (spreadIO > 16) imoPenalty += Math.min(0.035, (spreadIO - 16) * 0.0022);
      if (peakZone > 116) imoPenalty += Math.min(0.045, (peakZone - 116) * 0.0028);
      if (imoPenalty > 0) grip *= 1 - imoPenalty;
    }

    // Penalización por suciedad / marbles recogidos fuera de la trazada
    const marbles = vehicle.tyreMarbles ? vehicle.tyreMarbles[wheelIndex] || 0 : 0;
    if (marbles > 0.01) {
      grip *= 1 - marbles * 0.065;
    }

    return grip;
  }

  return {
    reset,
    step,
    gripFactor,
    optimalTempFor,
    isValidCompound,
    setCompound,
    wearRateFor,
    service(vehicle, compound) {
      if (compound !== undefined && !setCompound(vehicle, compound)) {
        throw new RangeError(`Compuesto de neumático no válido: ${compound}`);
      }
      const serviceTemp =
        CONFIG.serviceTempC +
        (optimalTempFor(vehicle) - COMPOUNDS.medium.optimalTempC);
      reset(vehicle, serviceTemp);
    },
  };
})();

if (typeof globalThis !== "undefined") globalThis.TyreModel = TyreModel;
if (typeof module !== "undefined" && module.exports)
  module.exports = TyreModel;
