"use strict";
// Bucle de simulación, reinicio de carrera, gamepad y cronometraje de vueltas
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
function gameStep() {
  const t = GS.tick60 / 60;
  const isStartLocked =
    typeof raceDirectorInstance !== "undefined"
      ? raceDirectorInstance.active && raceDirectorInstance.state === "countdown"
      : RACE_START.active && RACE_START.state === "countdown";

  if ((GS.sub & 1) === 0) {
    let k;
    if (GS.replayOn && GS.tick60 < GS.replay.length) k = GS.replay[GS.tick60];
    else if (GS.ai) k = isStartLocked ? 0 : aiKeys(t, VEH, VIN);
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
    if (edge & K_ABS) {
      VEH.absLevel = ((VEH.absLevel !== undefined ? VEH.absLevel : 3) + 1) % 6;
    }
    if (edge & K_BB_UP) {
      const curBB = VEH.brakeBias !== undefined ? VEH.brakeBias : 0.62;
      VEH.brakeBias = Math.min(0.72, Math.round((curBB + 0.01) * 100) / 100);
    }
    if (edge & K_BB_DN) {
      const curBB = VEH.brakeBias !== undefined ? VEH.brakeBias : 0.62;
      VEH.brakeBias = Math.max(0.52, Math.round((curBB - 0.01) * 100) / 100);
    }
    if (edge & K_R) {
      // Recoloca el coche sin reiniciar el estado de los neumáticos
      const s = VEH.s;
      vehicleReset(s, clamp(VEH.d, -2, 2), 0, VEH, VIN, false);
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
          gridManagerInstance.stepAi(t, isStartLocked);
          GS.rivalKeys = gridManagerInstance.rivals[0]
            ? gridManagerInstance.rivals[0].keys
            : 0;
        } else {
          GS.rivalKeys = isStartLocked ? 0 : aiKeys(t, VEH_RIVAL, VIN_RIVAL);
        }
      }
    }
  }
  GS.sub++;

  // Control de salida en parrilla con semáforo FIA (delegado en RaceDirector si está disponible)
  if (!gameStep._raceVehs) gameStep._raceVehs = [];
  const raceVehs = gameStep._raceVehs;
  if (typeof raceDirectorInstance !== "undefined") {
    raceVehs.length = 0;
    raceVehs.push(VEH);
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
    raceVehs.length = 0;
    raceVehs.push(VEH);
    if (GAME.rivalEnabled !== false && typeof VEH_RIVAL !== "undefined") {
      raceVehs.push(VEH_RIVAL);
    }
    RACE_START.step(1 / 120, raceVehs);
  }

  // Regla FIA de salida: ningún coche (ni jugador ni IA) puede moverse hasta que se apague el semáforo
  if (isStartLocked) {
    const revInput =
      (GS.keys & K_W ? 1 : 0) || (GS.keys & K_PAD ? VIN[0] : 0);
    const targetRpm = 900 + revInput * ((VP.revLimitRpm || 6500) * 0.68 - 900);
    VEH.rpm += (targetRpm - VEH.rpm) * 0.14;
    VEH.vx = 0;
    VEH.vy = 0;
    VEH.r = 0;
    VEH.omega.fill(0);
    VEH.ctl[0] = revInput;
    VEH.ctl[1] = 0;
    if (
      GAME.rivalEnabled !== false &&
      typeof gridManagerInstance !== "undefined" &&
      gridManagerInstance.rivals
    ) {
      for (let i = 0; i < gridManagerInstance.rivals.length; i++) {
        const rv = gridManagerInstance.rivals[i].veh;
        if (!rv) continue;
        rv.vx = 0;
        rv.vy = 0;
        rv.r = 0;
        rv.omega.fill(0);
        rv.rpm += (3400 - rv.rpm) * 0.08;
      }
    }
  } else {
    const prevGearBF = VEH.gear;
    const prevThrBF = VEH.throttle || 0;
    vehicleStep(GS.keys, VEH, VIN);
    // Detectar reducción de marcha o corte brusco de gas -> llamarada de escape (backfire)
    if (VEH.backfire > 0) VEH.backfire = Math.max(0, VEH.backfire - PHYS_DT * 4.8);
    else VEH.backfire = 0;
    if (
      (VEH.gear < prevGearBF && VEH.gear > 0 && VEH.rpm > 2900) ||
      (prevThrBF > 0.62 && (VEH.throttle || 0) < 0.14 && VEH.rpm > 4300)
    ) {
      VEH.backfire = 1.0;
    }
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
  }
  if (VEH.startedLine && LAP[3] === 0) {
    LAP[0] = VEH.startLineTime || VEH.time;
    LAP[3] = 1;
    GAME.raceStartTime = LAP[0];
  }
  if (
    !isStartLocked &&
    !GS.replayOn &&
    LAP[3] === 1 &&
    typeof GhostSystem !== "undefined" &&
    typeof GhostSystem.recordStep === "function"
  ) {
    const ltNow = Math.max(0, VEH.time - LAP[0]);
    GhostSystem.recordStep(VEH, ltNow);
    if (typeof MotecTelemetry !== "undefined") MotecTelemetry.recordStep(VEH, ltNow);
  }
  if (!isStartLocked && typeof ReplaySystem !== "undefined") {
    ReplaySystem.recordStep(VEH, PHYS_DT);
  }
  // Evolución progresiva del agarre de pista (Green 95.5% -> Fast 98% -> Optimum 100%)
  if (!isStartLocked && typeof GAME !== "undefined" && GAME.weather !== "wet") {
    const pSpd = Math.sqrt(VEH.vx * VEH.vx + VEH.vy * VEH.vy);
    if (pSpd > 5 && VEH.zone === ZONE.ASPHALT) {
      const rivalFactor =
        GAME.rivalEnabled !== false && GAME.rivalCount
          ? 1 + Math.min(8, GAME.rivalCount) * 0.25
          : 1;
      GAME.trackRubberKm =
        (GAME.trackRubberKm || 0) + ((pSpd * PHYS_DT) / 1000) * rivalFactor;
      GAME.trackGrip = Math.min(1.0, 0.97 + (GAME.trackRubberKm / 18.0) * 0.03);
    }
  }
  if (VEH.laps !== GS.lapSeen) lapCross();
  if (!isStartLocked && typeof raceDirectorInstance !== "undefined" && typeof raceDirectorInstance.stepRules === "function") {
    const ruleRivals =
      GAME.rivalEnabled !== false &&
      typeof gridManagerInstance !== "undefined" &&
      gridManagerInstance.rivals &&
      gridManagerInstance.rivals.length
        ? gridManagerInstance.rivals
        : GAME.rivalEnabled !== false && typeof VEH_RIVAL !== "undefined"
          ? [VEH_RIVAL]
          : [];
    raceDirectorInstance.stepRules(PHYS_DT, VEH, ruleRivals);
  }
  if (GS.fxOn && typeof fxStep === "function") fxStep();
  if (typeof GamepadFFB !== "undefined") GamepadFFB.step(VEH, PHYS_DT);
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
    const t =
      typeof V.lastCrossTime === "number" && V.lastCrossTime > 0
        ? V.lastCrossTime
        : V.time;
    if (LAP[3] === 1) {
      const lt = t - LAP[0];
      LAP[1] = lt;
      if (!GS.replayOn && !V.lapInvalid && (LAP[2] === 0 || lt < LAP[2])) {
        LAP[2] = lt;
        GS.lapNew = true;
      }
      if (
        !GS.replayOn &&
        typeof GhostSystem !== "undefined" &&
        typeof GhostSystem.onLapComplete === "function"
      ) {
        GhostSystem.onLapComplete(lt, !!V.lapInvalid);
      }
      if (!GS.replayOn && typeof MotecTelemetry !== "undefined") {
        MotecTelemetry.onLapComplete(lt, !!V.lapInvalid);
      }
      if (!GS.replayOn && !V.lapInvalid && typeof WeekendManager !== "undefined") {
        WeekendManager.saveRecord(
          (typeof TRACKS !== "undefined" && TRACKS.active && TRACKS.active.id) || "",
          (typeof CARS !== "undefined" && CARS.active && CARS.active.id) || "",
          lt,
        );
        WeekendManager.updateBanner();
      }
    }
    V.lapInvalid = false;
    LAP[0] = t;
    LAP[3] = 1;
    GS.lapMax = V.laps;
    if (
      typeof GAME !== "undefined" &&
      GAME.sessionMode === "quali" &&
      V.laps >= 2 &&
      typeof WeekendManager !== "undefined"
    ) {
      WeekendManager.startRaceFromQuali();
      return;
    }
    if (typeof Patterns !== "undefined" && Patterns.EventBusSingleton) {
      Patterns.EventBusSingleton.emit("lap:completed", {
        laps: V.laps,
        lapTime: LAP[1],
        bestLap: LAP[2],
      });
    }
    const totalLaps =
      typeof GAME !== "undefined" && GAME.sessionMode === "practice"
        ? null
        : typeof GAME !== "undefined" && GAME.totalLaps
          ? GAME.totalLaps
          : null;
    if (totalLaps && V.laps >= totalLaps) {
      const rs =
        typeof raceDirectorInstance !== "undefined"
          ? raceDirectorInstance
          : typeof RACE_START !== "undefined"
            ? RACE_START
            : null;
      if (!rs || rs.state !== "finished") {
        if (rs) rs.state = "finished";
        const unservedPen =
          V.passThroughPending &&
          typeof PitSystem !== "undefined" &&
          typeof PitSystem.getUnservedPenaltySec === "function"
            ? PitSystem.getUnservedPenaltySec()
            : 0;
        const raceTime =
          Math.max(0.01, t - (GAME.raceStartTime || 0)) + unservedPen;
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
  if (typeof ReplaySystem !== "undefined" && ReplaySystem.isActive()) {
    ReplaySystem.tick(dt);
  } else if (!GS.frozen) {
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
