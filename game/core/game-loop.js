"use strict";
/**
 * game-loop.js - Bucle físico fijo (120 Hz), fusión de controles y paso por meta.
 * Responsabilidad Única (SRP):
 * - Avanzar un paso fijo de física para el jugador, rivales IA, colisiones, boxes y engomado de pista.
 * - Gestionar el cruce por meta, sectores y tiempos de vuelta.
 */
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
      if (VEH.gear > 1) {
        // Protección de reducciones secuencial GT3 (bloquea si las RPM resultantes superan el corte)
        const vp = VEH.vp || (typeof VP !== "undefined" ? VP : null);
        const wSpd = Math.abs(((VEH.omega[2] + VEH.omega[3]) * 0.5));
        const nextRpm = vp && vp.gears ? wSpd * vp.gears[VEH.gear - 2] * vp.final * 9.5493 : 0;
        const lim = vp && vp.revLimitRpm ? vp.revLimitRpm * 0.985 : 9500;
        if (nextRpm <= lim) VEH.gear--;
      } else if (VEH.gear === 1 && Math.abs(VEH.vx) < 2.5) {
        VEH.gear = 0;
      }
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
      // Un corredor marcado como DNF (empanzado en grava o retirado) no puede volver a la carrera
      if (!VEH.beached && !VEH.retired) {
        // Recoloca el coche sin reiniciar el estado de los neumáticos
        const s = VEH.s;
        vehicleReset(s, clamp(VEH.d, -2, 2), 0, VEH, VIN, false);
        GS.cut = true;
        GS.chaseInit = false;
      }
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
  if (!isStartLocked && typeof LiveTelemetryHUD !== "undefined") {
    const deltaVal = typeof LAP !== "undefined" && Number.isFinite(LAP[4]) ? LAP[4] : 0;
    LiveTelemetryHUD.sample(VEH, deltaVal);
  }
  // Clima dinámico, secado progresivo (Dry Line) y evolución de estado/temperatura del asfalto
  if (!isStartLocked && typeof WeatherSystem !== "undefined") {
    const activeRivals =
      typeof GAME !== "undefined" && GAME.rivalEnabled !== false ? GAME.rivalCount || 0 : 0;
    WeatherSystem.step(PHYS_DT, VEH, activeRivals);
    if (typeof TrackState !== "undefined") TrackState.step(PHYS_DT, activeRivals + 1);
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
      if (!GS.replayOn && !V.lapInvalid && typeof PersonalBest !== "undefined") {
        const pbTrackId =
          (typeof TRK !== "undefined" && TRK && TRK.id) ||
          (typeof TRACKS !== "undefined" && TRACKS.active && TRACKS.active.id) ||
          "";
        const secs =
          V.sectorTimes && V.sectorTimes.length === 3
            ? [V.sectorTimes[0], V.sectorTimes[1], V.sectorTimes[2]]
            : [];
        PersonalBest.recordLap(pbTrackId, lt, secs);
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
    if (typeof DamageSystem !== "undefined" && typeof DamageSystem.onLapCross === "function") {
      DamageSystem.onLapCross(V);
    }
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
/**
 * Comprueba si el coche del jugador ha quedado DNF en carrera/quali y, tras una
 * breve pausa de 2.5 s, finaliza la carrera y dispara la simulación de resultados.
 * @param {number} dt Paso de tiempo del frame en segundos.
 * @returns {void}
 */
function _checkPlayerDnfFinish(dt) {
  if (
    typeof VEH === "undefined" ||
    !VEH ||
    GS.replayOn ||
    GS.bench ||
    (typeof GAME !== "undefined" && GAME.sessionMode === "practice")
  ) {
    GS.dnfTimer = 0;
    return;
  }
  if (!VEH.retired && !VEH.beached) {
    GS.dnfTimer = 0;
    return;
  }
  GS.dnfTimer = (GS.dnfTimer || 0) + dt;
  if (GS.dnfTimer < 2.5) return;

  const rs =
    typeof raceDirectorInstance !== "undefined"
      ? raceDirectorInstance
      : typeof RACE_START !== "undefined"
        ? RACE_START
        : null;
  if (rs && rs.state === "finished") return;
  if (rs) rs.state = "finished";

  const totalLaps = (typeof GAME !== "undefined" && GAME.totalLaps) || 3;
  const trkL = typeof TRK !== "undefined" && TRK && TRK.L > 0 ? TRK.L : 5000;
  const raceStart = typeof GAME !== "undefined" && GAME.raceStartTime ? GAME.raceStartTime : 0;
  const raceTime = Math.max(0.01, (VEH.time || 0) - raceStart);
  const finishPayload = {
    totalLaps,
    time: raceTime,
    bestLap: LAP[2] > 0 ? LAP[2] : LAP[1] > 0 ? LAP[1] : -1,
    playerDnf: true,
    dnfReason: VEH.beached ? "Empanzado en grava" : "Daño irreparable",
    playerLaps: VEH.laps || 0,
    playerProg: (VEH.laps || 0) * trkL + Math.max(0, VEH.lapS || 0),
  };
  if (typeof Patterns !== "undefined" && Patterns.EventBusSingleton) {
    Patterns.EventBusSingleton.emit("race:finished", finishPayload);
  }
  if (typeof uiShowRaceFinish === "function") {
    uiShowRaceFinish(finishPayload);
  }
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
    _checkPlayerDnfFinish(dt);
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
