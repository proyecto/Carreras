"use strict";
// Bucle de simulación, reinicio de carrera, gamepad y cronometraje de vueltas
function gameRestart() {
  if (typeof resetAllGridClones === "function") resetAllGridClones();
  const V = VEH;
  V.lapS = 0;
  V.offCount = 0;
  V.hits = 0;
  V.laps = 0;
  V.time = 0;
  V.steps = 0;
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
    const ds = -slot * 8.0;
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
        30,
        GAME.rivalCount ||
          (typeof window !== "undefined" && window.__rivalCount) ||
          1,
      ),
    );
    // Posición aleatoria en la parrilla de salida (P1..P(rivalCount+1)) en modo individual
    const playerSlot = isNetActive
      ? 0
      : Math.floor(Math.random() * (rivalCount + 1));
    GAME.playerGridSlot = playerSlot;
    const pPose = gridSlotPose(playerSlot);
    vehicleReset(TRK.L + TRK.startS + pPose.ds, pPose.d, 0, VEH, VIN);
    const activeId = (CARS.active && CARS.active.id) || (CAR && CAR.id);
    const availableModels =
      CARS.list && CARS.list.length > 0
        ? CARS.list.filter(
            (c) => c && c.id !== activeId && typeof c.build === "function",
          )
        : [];
    const pool =
      availableModels.length > 0
        ? availableModels
        : CARS.list && CARS.list.length > 0
          ? CARS.list
          : [rivalObj()];

    const primaryModel = rivalObj();
    const sortedPool = [];
    if (primaryModel) sortedPool.push(primaryModel);
    for (const m of pool) {
      if (m && (!primaryModel || m.id !== primaryModel.id)) sortedPool.push(m);
    }
    const finalPool =
      sortedPool.length > 0 ? sortedPool : [primaryModel || CAR];

    const modelUsage = {};
    const rivals = [];
    const colors = [
      "#facc15",
      "#38bdf8",
      "#ef4444",
      "#a855f7",
      "#4ade80",
      "#fb923c",
      "#e879f9",
      "#2dd4bf",
    ];

    const byCarId = {};
    for (const m of finalPool) {
      if (m && m.id) byCarId[m.id] = m;
    }
    const loadedCarIds = Object.keys(byCarId);
    const gridKey = `${(TRK && TRK.id) || ""}|${rivalCount}|${loadedCarIds.join(",")}`;
    let pickedDrivers = [];
    if (typeof DriverRoster !== "undefined" && DriverRoster.pickForGrid) {
      if (
        GAME._gridDriversKey === gridKey &&
        Array.isArray(GAME._gridDrivers) &&
        GAME._gridDrivers.length === rivalCount
      ) {
        pickedDrivers = GAME._gridDrivers;
      } else {
        pickedDrivers = DriverRoster.pickForGrid(rivalCount, loadedCarIds);
        GAME._gridDrivers = pickedDrivers;
        GAME._gridDriversKey = gridKey;
      }
    }

    let nextGridSlot = 0;
    for (let k = 0; k < rivalCount; k++) {
      if (nextGridSlot === playerSlot) nextGridSlot++;
      const slot = nextGridSlot++;
      const drv = pickedDrivers[k] || null;
      const baseModel =
        (drv && byCarId[drv.carId]) || finalPool[k % finalPool.length];
      const modelId = baseModel ? baseModel.id : "rival";
      const useCount = modelUsage[modelId] || 0;
      modelUsage[modelId] = useCount + 1;
      const rModel = cloneCarModelForGrid(baseModel, useCount);

      const veh =
        k === 0 && typeof VEH_RIVAL !== "undefined"
          ? VEH_RIVAL
          : k === 1 && typeof VEH_RIVAL2 !== "undefined"
            ? VEH_RIVAL2
            : k === 2 && typeof VEH_RIVAL3 !== "undefined"
              ? VEH_RIVAL3
              : typeof createVehicleState === "function"
                ? createVehicleState()
                : {};
      const vin =
        k === 0 && typeof VIN_RIVAL !== "undefined"
          ? VIN_RIVAL
          : k === 1 && typeof VIN_RIVAL2 !== "undefined"
            ? VIN_RIVAL2
            : k === 2 && typeof VIN_RIVAL3 !== "undefined"
              ? VIN_RIVAL3
              : new Float64Array(3);
      const gs =
        k === 0 && typeof GS_RIVAL !== "undefined"
          ? GS_RIVAL
          : k === 1 && typeof GS_RIVAL2 !== "undefined"
            ? GS_RIVAL2
            : k === 2 && typeof GS_RIVAL3 !== "undefined"
              ? GS_RIVAL3
              : createGsRival();

      if (drv) {
        veh.aiDriver = drv;
        veh.aiPace = drv.traits ? drv.traits.pace : 0.95;
        veh.aiAggression = drv.traits ? drv.traits.aggression : 0.5;
        veh.aiBraking = drv.traits ? drv.traits.braking : 0.96;
        veh.aiConsistency = drv.traits ? drv.traits.consistency : 0.85;
        if (drv.setup) {
          veh.setup = drv.setup;
          veh.tyreCompound = drv.setup.tyre || "medium";
        }
      }

      const rDriverName =
        drv && typeof DriverRoster !== "undefined"
          ? DriverRoster.formatLabel(drv)
          : `Rival #${k + 1}`;
      const rCarName =
        rModel && (rModel.name || rModel.id)
          ? rModel.name || rModel.id
          : `RIVAL #${k + 1}`;
      const rCol =
        (drv && drv.tierColor) ||
        (rModel && rModel.accent) ||
        colors[k % colors.length];

      const rPose = gridSlotPose(slot);

      rivals.push({
        veh,
        vin,
        ds: rPose.ds,
        dd: rPose.dd,
        gridSlot: slot,
        model: rModel,
        gs,
        driver: drv,
        tier: drv ? drv.tier : "B",
        name: rDriverName,
        driverName: rDriverName,
        carName: rCarName,
        col: rCol,
        lapStart: 0,
        lapSeen: 0,
        lastLapTime: -1,
        bestLapTime: -1,
      });
    }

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
    vehicleReset(TRK.L + TRK.startS, TRK.startD, 0, VEH, VIN);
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
  LAP[0] = LAP[1] = LAP[2] = 0;
  LAP[3] = 1;
  GAME.raceStartTime = 0;
  raceStartTrigger();
  GS.alpha = 1;
  gamePose();
  gameCamera();
}
// Paso de física a 120 Hz; lectura de entradas a 60 Hz
function gameStep() {
  const t = GS.tick60 / 60;
  if ((GS.sub & 1) === 0) {
    let k;
    if (GS.replayOn && GS.tick60 < GS.replay.length) k = GS.replay[GS.tick60];
    else if (GS.ai) k = t < 0.5 ? 0 : aiKeys(t, VEH, VIN);
    else {
      k = GS.held;
      if (GS.padKeys) k = padMerge(k);
    }
    GS.prevKeys = GS.keys;
    GS.keys = k;
    GS.tick60++;
    const edge = k & ~GS.prevKeys;
    if ((k ^ GS.prevKeys) & K_V) {
      GS.cut = true;
      GS.chaseInit = false;
    } // Mirar hacia atrás ejecuta corte instantáneo de cámara
    if (edge & K_C) {
      GS.cam = (GS.cam + 1) % 4;
      GS.cut = true;
      GS.chaseInit = false;
      GS.tvCur = -1;
    }
    if (edge & K_GEAR_UP) {
      const maxG = typeof P !== "undefined" && P.gears ? P.gears.length : 6;
      if (VEH.gear < maxG) VEH.gear++;
    }
    if (edge & K_GEAR_DN) {
      if (VEH.gear > 0) VEH.gear--;
    }
    if (edge & K_TC) {
      VEH.tcLevel = ((VEH.tcLevel !== undefined ? VEH.tcLevel : 3) + 1) % 6;
    }
    if (edge & K_R) {
      // Restablece el coche al centro de la pista
      const s = VEH.s;
      vehicleReset(s, clamp(VEH.d, -2, 2), 0, VEH, VIN);
      GS.cut = true;
      GS.chaseInit = false;
    }
    // Entradas IA del rival o sincronización multijugador P2P (muestreadas a 60 Hz)
    if (GAME.rivalEnabled !== false && typeof VEH_RIVAL !== "undefined") {
      if (typeof NET !== "undefined" && NET.connected) {
        NET.sendLocalState(VEH);
      } else {
        if (
          typeof gridManagerInstance !== "undefined" &&
          gridManagerInstance.rivals &&
          gridManagerInstance.rivals.length
        ) {
          gridManagerInstance.stepAi(t, RACE_START.active);
          GS.rivalKeys = gridManagerInstance.rivals[0]
            ? gridManagerInstance.rivals[0].keys
            : 0;
        } else {
          GS.rivalKeys =
            t < 0.5 || RACE_START.active ? 0 : aiKeys(t, VEH_RIVAL, VIN_RIVAL);
        }
      }
    }
  }
  GS.sub++;

  // Control de salida en parrilla con semáforo FIA (delegado en RaceDirector si está disponible)
  if (typeof raceDirectorInstance !== "undefined") {
    const raceVehs = [VEH];
    if (GAME.rivalEnabled !== false) {
      if (
        typeof gridManagerInstance !== "undefined" &&
        gridManagerInstance.rivals &&
        gridManagerInstance.rivals.length
      ) {
        for (let i = 0; i < gridManagerInstance.rivals.length; i++) {
          if (gridManagerInstance.rivals[i].veh)
            raceVehs.push(gridManagerInstance.rivals[i].veh);
        }
      } else if (typeof VEH_RIVAL !== "undefined") {
        raceVehs.push(VEH_RIVAL);
      }
    }
    raceDirectorInstance.step(1 / 120, raceVehs);
  } else if (RACE_START.active) {
    const raceVehs = [VEH];
    if (GAME.rivalEnabled !== false && typeof VEH_RIVAL !== "undefined") {
      raceVehs.push(VEH_RIVAL);
    }
    RACE_START.step(1 / 120, raceVehs);
  }

  vehicleStep(GS.keys, VEH, VIN);
  if (GAME.rivalEnabled !== false && typeof VEH_RIVAL !== "undefined") {
    if (
      typeof gridManagerInstance !== "undefined" &&
      gridManagerInstance.rivals &&
      gridManagerInstance.rivals.length
    ) {
      gridManagerInstance.stepPhysics(
        VEH,
        typeof NET !== "undefined" && NET.connected,
      );
    } else {
      if (typeof NET !== "undefined" && NET.connected) {
        NET.updateRemoteVehicle(VEH_RIVAL, PHYS_DT);
      } else {
        vehicleStep(GS.rivalKeys, VEH_RIVAL, VIN_RIVAL);
      }
      vehicleCarCollide(VEH, VEH_RIVAL);
    }
  }
  if (VEH.laps !== GS.lapSeen) lapCross();
  if (GS.fxOn && typeof fxStep === "function") fxStep();
}
// Fusión de entradas de gamepad y teclado
function padMerge(k) {
  let pk = GS.padKeys;
  if (k & (K_A | K_D)) pk &= ~K_PADS;
  if (k & (K_W | K_S)) pk &= ~K_PAD;
  if (pk & K_PAD) {
    VIN[0] = PADV[0];
    VIN[1] = PADV[1];
  }
  if (pk & K_PADS) VIN[2] = PADV[2];
  return k | pk;
}
// Paso por línea de meta: cruce en sentido correcto con interpolación de tiempo exacto
function lapCross() {
  const V = VEH;
  if (V.laps > GS.lapMax) {
    const st = V.vx * PHYS_DT,
      fr = st > 1e-6 ? V.s / st : 0,
      t = V.time - (fr < 0 ? 0 : fr > 1 ? 1 : fr) * PHYS_DT;
    if (LAP[3] === 1) {
      const lt = t - LAP[0];
      LAP[1] = lt;
      if (!GS.replayOn && (LAP[2] === 0 || lt < LAP[2])) {
        LAP[2] = lt;
        GS.lapNew = true;
      }
    }
    LAP[0] = t;
    LAP[3] = 1;
    GS.lapMax = V.laps;
    if (typeof Patterns !== "undefined" && Patterns.EventBusSingleton) {
      Patterns.EventBusSingleton.emit("lap:completed", {
        laps: V.laps,
        lapTime: LAP[1],
        bestLap: LAP[2],
      });
    }
    const totalLaps =
      typeof GAME !== "undefined" && GAME.totalLaps ? GAME.totalLaps : null;
    if (totalLaps && V.laps >= totalLaps) {
      const rs =
        typeof raceDirectorInstance !== "undefined"
          ? raceDirectorInstance
          : typeof RACE_START !== "undefined"
            ? RACE_START
            : null;
      if (!rs || rs.state !== "finished") {
        if (rs) rs.state = "finished";
        const raceTime = Math.max(0.01, t - (GAME.raceStartTime || 0));
        const finishPayload = {
          totalLaps,
          time: raceTime,
          bestLap:
            LAP[2] > 0 && LAP[2] <= raceTime + 0.05
              ? LAP[2]
              : LAP[1] > 0 && LAP[1] <= raceTime + 0.05
                ? LAP[1]
                : raceTime,
        };
        if (typeof Patterns !== "undefined" && Patterns.EventBusSingleton) {
          Patterns.EventBusSingleton.emit("race:finished", finishPayload);
        }
        if (typeof uiShowRaceFinish === "function") {
          uiShowRaceFinish(finishPayload);
        }
      }
    }
  }
  GS.lapSeen = V.laps;
}
// Avanza la simulación dt segundos y prepara la interpolación de render.
// Cero boxing en llamadas de funciones críticas.
function gameTick(fixed) {
  const dt = RT[2];
  if (!GS.frozen) {
    if (fixed) {
      const n = (dt * 120 + 0.5) | 0;
      for (let i = 0; i < n; i++) gameStep();
      GS.alpha = 1;
    } else {
      GS.acc += dt;
      let n = 0;
      while (GS.acc >= PHYS_DT && n < 8) {
        gameStep();
        GS.acc -= PHYS_DT;
        n++;
      }
      if (n === 8) GS.acc = 0;
      GS.alpha = GS.acc / PHYS_DT;
    }
  }
  RT[1] = dt;
  RT[0] += dt;
  gamePose();
  if (!GS.freeCam) gameCamera();
  if (GS.cut) {
    R.cam.first = true;
    R.debug = 1;
    GS.cut = false;
  } else R.debug = 0;
  if (GS.fxOn && typeof fxFrame === "function") fxFrame();
  if (SND.rec) sndRecTick();
}
// Pose interpolada del coche → matrices de objetos
