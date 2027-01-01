"use strict";
/**
 * game-restart.js - Reinicio de sesión y posicionamiento de parrilla de salida.
 * Responsabilidad Única (SRP):
 * - Reiniciar el estado de vehículos, tiempos, neumáticos, combustible y semáforo de salida.
 * - Posicionar al jugador y a los rivales en sus cajones de parrilla correspondientes.
 */
function gameRestart() {
  if (typeof resetAllGridClones === "function") resetAllGridClones();
  if (typeof GhostSystem !== "undefined" && typeof GhostSystem.resetCurrentLap === "function") {
    GhostSystem.resetCurrentLap();
  }
  if (typeof MotecTelemetry !== "undefined") MotecTelemetry.resetCurrent();
  if (typeof ReplaySystem !== "undefined") ReplaySystem.reset();
  const V = VEH;
  V.lapS = 0;
  V.offCount = 0;
  V.hits = 0;
  V.laps = 0;
  V.startedLine = false;
  V.startLineTime = 0;
  V.lastCrossTime = 0;
  V.lapStartDist = 0;
  V.time = 0;
  V.steps = 0;
  if (typeof resetVehicleSectors === "function") resetVehicleSectors(V);
  if (typeof GAME !== "undefined" && GAME) {
    GAME.bestSectors = [Infinity, Infinity, Infinity];
    if (typeof WeatherSystem !== "undefined") WeatherSystem.reset(GAME.weather || "dry");
    if (typeof LiveTelemetryHUD !== "undefined") LiveTelemetryHUD.reset();
    if (GAME.weather === "wet" && typeof TyreModel !== "undefined") {
      TyreModel.setCompound(V, "wet");
      V.pitTargetCompound = "wet";
    }
  }
  V.spin.fill(0);
  V.susp.fill(0);
  const isNetActive = typeof NET !== "undefined" && NET && NET.active;
  const poleD = TRK.startD || 0;
  const laneOff =
    Math.abs(poleD) > 0.8
      ? Math.abs(poleD)
      : Math.min(3.2, (TRK.hw || 6) * 0.45);
  const poleSign = poleD < -0.1 ? -1 : 1;
  const edgeL = TRK.roadL || TRK.barL;
  const edgeR = TRK.roadR || TRK.barR;

  function gridSlotPose(slot) {
    const ds = -0.5 - slot * 8.0;
    let targetD = (slot % 2 === 0 ? poleSign : -poleSign) * laneOff;
    if (edgeL && edgeR && TRK.N > 0 && TRK.L > 0) {
      const sGrid =
        (((TRK.L + (TRK.startS || 0) + ds) % TRK.L) + TRK.L) % TRK.L;
      const idxG = Math.floor(sGrid / (TRK.ds || 3.0)) % TRK.N;
      const minD = -(edgeL[idxG] - 1.5);
      const maxD = edgeR[idxG] - 1.5;
      if (minD < maxD) targetD = Math.max(minD, Math.min(maxD, targetD));
    }
    return { ds, d: targetD, dd: targetD - poleD };
  }

  if (GAME.rivalEnabled !== false && typeof VEH_RIVAL !== "undefined") {
    const rivalCount = Math.max(
      1,
      Math.min(
        29,
        GAME.rivalCount ||
          (typeof window !== "undefined" && window.__rivalCount) ||
          1,
      ),
    );
    // Posición en parrilla: usa clasificación (qualiGridSlot) si viene de Q, o aleatoria
    const playerSlot = isNetActive
      ? 0
      : typeof GAME.qualiGridSlot === "number"
        ? Math.max(0, Math.min(rivalCount, GAME.qualiGridSlot))
        : Math.floor(Math.random() * (rivalCount + 1));
    GAME.playerGridSlot = playerSlot;
    const pPose = gridSlotPose(playerSlot);
    vehicleReset(TRK.L + TRK.startS + pPose.ds, pPose.d, 0, VEH, VIN);
    const activeId = (CARS.active && CARS.active.id) || (CAR && CAR.id);
    // Incluir TODOS los coches activos construidos (también el del jugador) para repartirlos por equipos
    const availableModels =
      CARS.list && CARS.list.length > 0
        ? CARS.list.filter((c) => c && typeof c.build === "function")
        : [];
    const pool =
      availableModels.length > 0
        ? availableModels
        : CARS.list && CARS.list.length > 0
          ? CARS.list
          : [CAR || rivalObj()];

    const sortedPool = [];
    const seenPoolIds = new Set();
    for (const m of pool) {
      if (m && m.id && !seenPoolIds.has(m.id)) {
        seenPoolIds.add(m.id);
        sortedPool.push(m);
      }
    }
    if (CAR && CAR.id && !seenPoolIds.has(CAR.id)) {
      seenPoolIds.add(CAR.id);
      sortedPool.push(CAR);
    }
    const finalPool =
      sortedPool.length > 0 ? sortedPool : [CAR || rivalObj()];

    const loadedCarIds = finalPool.filter((m) => m && m.id).map((m) => m.id);
    const gridKey = `${(TRK && TRK.id) || ""}|${rivalCount}|${activeId || ""}|${loadedCarIds.slice().sort().join(",")}`;
    let pickedDrivers = [];
    if (typeof DriverRoster !== "undefined" && DriverRoster.pickForGrid) {
      if (
        GAME._gridDriversKey === gridKey &&
        Array.isArray(GAME._gridDrivers) &&
        GAME._gridDrivers.length === rivalCount
      ) {
        pickedDrivers = GAME._gridDrivers;
      } else {
        pickedDrivers = DriverRoster.pickForGrid(
          rivalCount,
          loadedCarIds,
          undefined,
          activeId || null,
        );
        GAME._gridDrivers = pickedDrivers;
        GAME._gridDriversKey = gridKey;
      }
      if (typeof DriverRoster.playerTeam === "function") {
        GAME.playerTeam = DriverRoster.playerTeam();
        VEH.teamBoxIndex = 0;
        if (GAME.playerTeam) {
          VEH.teamId = GAME.playerTeam.id;
          VEH.teamName = GAME.playerTeam.name;
        }
      }
    }

    const rivals =
      typeof RivalFactory !== "undefined" && RivalFactory.buildGrid
        ? RivalFactory.buildGrid({
            rivalCount,
            playerSlot,
            finalPool,
            drivers: pickedDrivers,
            poseForSlot: gridSlotPose,
          })
        : [];

    if (typeof gridManagerInstance !== "undefined") {
      gridManagerInstance.init(rivals);
      gridManagerInstance.resetGrid(TRK, TRK.startS, TRK.startD);
    } else {
      for (const r of rivals) {
        if (!r.veh || !r.vin) continue;
        const VR = r.veh;
        VR.lapS = 0;
        VR.offCount = 0;
        VR.hits = 0;
        VR.laps = 0;
        VR.time = 0;
        VR.steps = 0;
        if (typeof resetVehicleSectors === "function") resetVehicleSectors(VR);
        VR.spin.fill(0);
        VR.susp.fill(0);
        vehicleReset(
          TRK.L + TRK.startS + r.ds,
          TRK.startD + r.dd,
          0,
          r.veh,
          r.vin,
        );
      }
    }
  } else {
    GAME.playerGridSlot = 0;
    vehicleReset(TRK.L + TRK.startS - 0.5, TRK.startD, 0, VEH, VIN);
    if (typeof gridManagerInstance !== "undefined") {
      gridManagerInstance.init([]);
    }
  }
  const savedCam =
    typeof loadSelection === "function" ? loadSelection().cam || 0 : 0;
  GS.held = 0;
  GS.tick60 = 0;
  GS.acc = 0;
  GS.sub = 0;
  GS.keys = GS.prevKeys = GS.rivalKeys = GS.rivalKeys2 = GS.rivalKeys3 = 0;
  GS.cam = Q.get("cam") !== null ? +Q.get("cam") : savedCam;
  GS.chaseInit = false;
  GS.tvCur = -1;
  GS.cut = true;
  if (typeof fxReset === "function") fxReset();
  GS.lapSeen = GS.lapMax = 0;
  GS.dnfTimer = 0;
  LAP[0] = LAP[1] = LAP[2] = 0;
  LAP[3] = 0;
  GAME.raceStartTime = 0;
  if (typeof WeekendManager !== "undefined") WeekendManager.updateBanner();
  GAME.lightsOutTime = 0;
  raceStartTrigger();
  GS.alpha = 1;
  gamePose();
  gameCamera();
}
// Paso de física a 120 Hz; lectura de entradas a 60 Hz
