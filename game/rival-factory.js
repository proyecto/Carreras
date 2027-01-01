"use strict";
/**
 * rival-factory.js - Patrón Factory para instanciación unificada de rivales en parrilla:
 * - Rivales IA offline (desde DriverRoster de 100 pilotos)
 * - Bots de relleno en salas online
 * - Jugadores humanos remotos en multijugador
 */
(() => {
  const RF_CFG =
    typeof ConfigLoader !== "undefined"
      ? ConfigLoader.get("__CFG_GAME_RIVAL_FACTORY", "../config/game/rival-factory.json")
      : (typeof window !== "undefined" &&
          /** @type {any} */ (window).__CFG_GAME_RIVAL_FACTORY) ||
        (typeof require === "function"
          ? (() => {
              try {
                return require("../config/game/rival-factory.json");
              } catch {
                return {};
              }
            })()
          : {});
  function _rfV(path, fb) {
    return typeof ConfigLoader !== "undefined"
      ? ConfigLoader.val(RF_CFG, "rivalFactory." + path, fb)
      : fb;
  }

  function _acquireVehicleSlot(index) {
    const veh =
      index === 0 && typeof VEH_RIVAL !== "undefined"
        ? VEH_RIVAL
        : index === 1 && typeof VEH_RIVAL2 !== "undefined"
          ? VEH_RIVAL2
          : index === 2 && typeof VEH_RIVAL3 !== "undefined"
            ? VEH_RIVAL3
            : typeof createVehicleState === "function"
              ? createVehicleState()
              : {};
    const vin =
      index === 0 && typeof VIN_RIVAL !== "undefined"
        ? VIN_RIVAL
        : index === 1 && typeof VIN_RIVAL2 !== "undefined"
          ? VIN_RIVAL2
          : index === 2 && typeof VIN_RIVAL3 !== "undefined"
            ? VIN_RIVAL3
            : new Float64Array(3);
    const gs =
      index === 0 && typeof GS_RIVAL !== "undefined"
        ? GS_RIVAL
        : index === 1 && typeof GS_RIVAL2 !== "undefined"
          ? GS_RIVAL2
          : index === 2 && typeof GS_RIVAL3 !== "undefined"
            ? GS_RIVAL3
            : typeof createGsRival === "function"
              ? createGsRival()
              : {};
    return { veh, vin, gs };
  }

  function _cloneModel(baseModel, modelUsage) {
    const modelId = baseModel && baseModel.id ? baseModel.id : "rival";
    const useCount = modelUsage[modelId] || 0;
    modelUsage[modelId] = useCount + 1;
    if (typeof cloneCarModelForGrid === "function") {
      return cloneCarModelForGrid(baseModel, useCount);
    }
    return baseModel;
  }

  /**
   * Crea un rival IA (offline o bot de relleno online) a partir de un perfil de DriverRoster.
   */
  function createFromDriver(opts) {
    const { index, slot, driver, baseModel, modelUsage, pose } = opts;
    const rModel = _cloneModel(baseModel, modelUsage || {});
    if (rModel) rModel._rivalIdx = index || 0;
    const { veh, vin, gs } = _acquireVehicleSlot(index);
    veh.pitStops = 0;
    veh.aiDidRacePit = false;
    veh.aiRaceStop = false;
    veh.aiStopTimer = 0;
    veh.tyreCompound =
      (driver && driver.setup && driver.setup.tyre) ||
      ["soft", "medium", "hard"][(index || 0) % 3];

    // Física propia del modelo real del rival (no heredar VP del coche del jugador)
    if (typeof VP !== "undefined") {
      const carPhys = (rModel && rModel.physics) || (baseModel && baseModel.physics) || {};
      veh.vp = Object.assign(
        {
          clA: 0.0,
          aeroSplitF: 0.4,
          tyreMuMult: 1.0,
          tyreWearRate: 1.0,
          damperStiff: 1.0,
          damperDamp: 1.0,
          rideHeightM: 0.0,
          camberRad: -0.035,
          camberGripMult: 1.0,
          fuelDensity: 0.75,
        },
        VP,
        carPhys,
      );
      if (driver && driver.setup && driver.setup.tyre) {
        if (driver.setup.tyre === "soft") {
          veh.vp.tyreMuMult = 1.05;
          veh.vp.tyreWearRate = 1.65;
        } else if (driver.setup.tyre === "hard") {
          veh.vp.tyreMuMult = 0.96;
          veh.vp.tyreWearRate = 0.62;
        }
      }
    }

    if (driver) {
      veh.aiDriver = driver;
      veh.teamId = driver.teamId || null;
      veh.teamName = driver.teamName || null;
      veh.teamColor = driver.teamColor || null;
      veh.teamBoxIndex =
        typeof driver.teamBoxIndex === "number" ? driver.teamBoxIndex : Math.floor((index || 0) / 2);
      veh.aiPace = driver.traits ? driver.traits.pace : _rfV("defaultTraits.pace", 0.95);
      veh.aiAggression = driver.traits ? driver.traits.aggression : _rfV("defaultTraits.aggression", 0.5);
      veh.aiBraking = driver.traits ? driver.traits.braking : _rfV("defaultTraits.braking", 0.96);
      veh.aiConsistency = driver.traits ? driver.traits.consistency : _rfV("defaultTraits.consistency", 0.85);
      if (driver.setup) {
        veh.setup = driver.setup;
        veh.tyreCompound = driver.setup.tyre || "medium";
      }
    }

    const rDriverName =
      driver && typeof DriverRoster !== "undefined" && DriverRoster.formatLabel
        ? DriverRoster.formatLabel(driver)
        : `Rival #${index + 1}`;
    const rCarName =
      rModel && (rModel.name || rModel.id)
        ? rModel.name || rModel.id
        : `RIVAL #${index + 1}`;
    const palette = _rfV("fallbackColors", []);
    const rCol =
      (driver && driver.tierColor) ||
      (rModel && rModel.accent) ||
      (palette.length ? palette[index % palette.length] : _rfV("remoteDefaultColor", "#38bdf8"));

    return {
      veh,
      vin,
      ds: pose ? pose.ds : 0,
      dd: pose ? pose.dd : 0,
      gridSlot: slot,
      model: rModel,
      gs,
      isRemote: false,
      peerId: null,
      driver: driver || null,
      tier: driver ? driver.tier : "B",
      name: rDriverName,
      driverName: rDriverName,
      carName: rCarName,
      col: rCol,
      lapStart: 0,
      lapSeen: 0,
      lastLapTime: -1,
      bestLapTime: -1,
    };
  }

  /**
   * Crea un rival controlado por un jugador humano remoto en multijugador con el mismo contrato.
   */
  function createRemotePlayer(opts) {
    const {
      index,
      slot,
      playerName,
      peerId,
      baseModel,
      modelUsage,
      pose,
      col,
    } = opts;
    const rModel = _cloneModel(baseModel, modelUsage || {});
    const { veh, vin, gs } = _acquireVehicleSlot(index);
    const label = playerName || `Jugador #${index + 1}`;
    const rCarName =
      rModel && (rModel.name || rModel.id) ? rModel.name || rModel.id : "GT3";

    return {
      veh,
      vin,
      ds: pose ? pose.ds : 0,
      dd: pose ? pose.dd : 0,
      gridSlot: slot,
      model: rModel,
      gs,
      isRemote: true,
      peerId: peerId || null,
      driver: null,
      tier: "P",
      name: label,
      driverName: label,
      carName: rCarName,
      col: col || "#38bdf8",
      lapStart: 0,
      lapSeen: 0,
      lastLapTime: -1,
      bestLapTime: -1,
    };
  }

  /**
   * Ensambla la parrilla completa de rivales respetando el cajón del jugador y los coches cargados.
   */
  function buildGrid(opts) {
    const { rivalCount, playerSlot, finalPool, drivers, poseForSlot } = opts;
    const byCarId = {};
    for (let i = 0; i < finalPool.length; i++) {
      const m = finalPool[i];
      if (m && m.id) byCarId[m.id] = m;
    }
    const modelUsage = {};
    const rivals = [];
    let nextSlot = 0;
    for (let k = 0; k < rivalCount; k++) {
      if (nextSlot === playerSlot) nextSlot++;
      const slot = nextSlot++;
      const drv = drivers && drivers[k] ? drivers[k] : null;
      const teamCarKey = drv ? drv.teamCarId || drv.carId : null;
      const baseModel =
        (teamCarKey && byCarId[teamCarKey]) || finalPool[k % finalPool.length];
      const pose = poseForSlot
        ? poseForSlot(slot)
        : { ds: -8 * (slot + 1), dd: 0 };
      rivals.push(
        createFromDriver({
          index: k,
          slot,
          driver: drv,
          baseModel,
          modelUsage,
          pose,
        }),
      );
    }
    return rivals;
  }

  const api = {
    createFromDriver,
    createRemotePlayer,
    buildGrid,
  };

  if (typeof globalThis !== "undefined") globalThis.RivalFactory = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
