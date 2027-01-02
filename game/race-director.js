"use strict";
/**
 * ============================================================================
 * DIRECTOR DE CARRERA Y SEMÁFORO FIA (game/race-director.js)
 * ============================================================================
 * Patrón: STATE & OBSERVER
 * Responsabilidad Única (SRP):
 * - Gestión del ciclo de salida: Cuenta atrás oficial FIA de 5 focos rojos,
 *   pausa tensa aleatoria, apagado de luces (Lights Out), pitidos sonoros
 *   y activación/desactivación del Launch Control (bloqueo físico en parrilla).
 */

const RACE_DIR_CFG =
  (typeof window !== "undefined" && window.__CFG_GAME_RACE_DIRECTOR) ||
  (typeof require === "function"
    ? (() => {
        try {
          return require("../config/game/race-director.json");
        } catch {
          return {};
        }
      })()
    : {});
const _rdC = RACE_DIR_CFG.raceDirector || {};
const RaceState = Object.freeze({
  IDLE: "idle",
  COUNTDOWN: "countdown",
  LIGHTS_OUT: "lights_out",
  RACING: "racing",
  FINISHED: "finished",
});

class RaceDirector {
  constructor() {
    this.state = RaceState.IDLE;
    this.active = false;
    this.t = 0;
    this.lightsCount = 0;
    this.goTime = 6.0;
    this.doneTime = 7.8;
    this.lastBeep = -1;
  }

  /**
   * Dispara una nueva secuencia de salida estilo FIA.
   */
  triggerStart() {
    this.active = true;
    this.state = RaceState.COUNTDOWN;
    this.t = 0;
    this.lightsCount = 0;
    this.lastBeep = -1;
    // 5 luces rojas (1s cada una) + pausa tensa aleatoria (0.8s a 2.0s)
    const lTot = _rdC.lightsTotal ? _rdC.lightsTotal.value : 5;
    const minP = _rdC.minPauseS ? _rdC.minPauseS.value : 0.8;
    const spanP = _rdC.maxPauseSpanS ? _rdC.maxPauseSpanS.value : 1.2;
    const doneEx = _rdC.doneExtraS ? _rdC.doneExtraS.value : 1.8;
    this.goTime = lTot + minP + Math.random() * spanP;
    this.doneTime = this.goTime + doneEx;
    if (typeof PilotProfile !== "undefined" && PilotProfile.resetSessionIncidents) {
      PilotProfile.resetSessionIncidents();
    }

    if (typeof Patterns !== "undefined" && Patterns.EventBusSingleton) {
      Patterns.EventBusSingleton.emit("race:countdown_start", {
        goTime: this.goTime,
      });
    }
  }

  /**
   * Salto instantáneo a salida (Lights Out) por pulsación de acelerador / Space / Enter.
   * Evita bloqueos involuntarios al iniciar práctica o pruebas.
   */
  skipToLightsOut() {
    if (!this.active || this.state !== RaceState.COUNTDOWN) return;
    this.t = this.goTime;
    this.lightsCount = 5;
    this.state = RaceState.LIGHTS_OUT;
    if (typeof sndBeep === "function") sndBeep(1150, 0.38, 0.36);
    const tNow = typeof VEH !== "undefined" ? VEH.time : 0;
    if (typeof GAME !== "undefined") GAME.lightsOutTime = tNow;
    if (typeof Patterns !== "undefined" && Patterns.EventBusSingleton) {
      Patterns.EventBusSingleton.emit("race:lights_out", { time: this.t });
    }
  }

  /**
   * Actualiza el temporizador de salida a 120 Hz.
   * Aplica Launch Control si está en cuenta atrás.
   * @param {number} dt - Paso de tiempo de simulación (1/120 s)
   * @param {Array<Object>} vehicles - Lista de vehículos en parrilla para bloquear aceleración
   */
  step(dt, vehicles = []) {
    if (!this.active) return;

    this.t += dt;

    if (this.state === RaceState.COUNTDOWN) {
      const curLight = Math.min(5, Math.floor(this.t));
      if (curLight !== this.lightsCount) {
        this.lightsCount = curLight;
        if (curLight > 0 && curLight !== this.lastBeep) {
          this.lastBeep = curLight;
          if (typeof sndBeep === "function") sndBeep(480, 0.16, 0.28);
          if (typeof Patterns !== "undefined" && Patterns.EventBusSingleton) {
            Patterns.EventBusSingleton.emit("race:light", { count: curLight });
          }
        }
      }

      if (this.t >= this.goTime) {
        // ¡LUCES FUERA! Salida de carrera
        this.state = RaceState.LIGHTS_OUT;
        if (typeof sndBeep === "function") sndBeep(1150, 0.38, 0.36);
        const tNow = typeof VEH !== "undefined" ? VEH.time : 0;
        if (typeof GAME !== "undefined") GAME.lightsOutTime = tNow;
        if (typeof Patterns !== "undefined" && Patterns.EventBusSingleton) {
          Patterns.EventBusSingleton.emit("race:lights_out", { time: this.t });
        }
      } else {
        // Launch Control (parada) o Salida Lanzada GT3 (Rolling Start a 80 km/h en formación)
        const isRolling = typeof GAME !== "undefined" && !!GAME.rollingStart;
        const rollSpeedMs = 22.2; // 80 km/h
        for (let i = 0; i < vehicles.length; i++) {
          const veh = vehicles[i];
          if (!veh) continue;
          if (isRolling) {
            veh.vx = rollSpeedMs;
            veh.vy = 0;
            veh.r = 0;
            veh.gear = Math.max(2, veh.gear || 2);
            veh.rpm = Math.max(4200, veh.rpm || 4200);
          } else {
            veh.vx = 0;
            veh.vy = 0;
            veh.vz = 0;
            veh.r = 0;
          }
        }
      }
    } else if (this.state === RaceState.LIGHTS_OUT) {
      if (this.t >= this.doneTime) {
        this.active = false;
        this.state = RaceState.RACING;
        if (typeof Patterns !== "undefined" && Patterns.EventBusSingleton) {
          Patterns.EventBusSingleton.emit("race:racing", { time: this.t });
        }
      }
    }
  }

  /**
   * Estado de compatibilidad con interfaz previa.
   */
  getCompatState() {
    return {
      active: this.active,
      state: this.state,
      t: this.t,
      lightsCount: this.lightsCount,
      goTime: this.goTime,
      doneTime: this.doneTime,
      lastBeep: this.lastBeep,
    };
  }

  /**
   * Reglas FIA en tiempo real: Track Limits (4 ruedas fuera -> vuelta anulada / +5s cada 3 avisos)
   * y banderas dinámicas (Amarilla local por rival lento/fuera de pista, Azul al ser doblado).
   */
  stepRules(dt, playerVeh, rivals = []) {
    if (!playerVeh || typeof TRK === "undefined" || !TRK || !TRK.L) return;
    const L = TRK.L;
    if (playerVeh.offTrackCooldown > 0) {
      playerVeh.offTrackCooldown = Math.max(0, playerVeh.offTrackCooldown - dt);
    }
    if (playerVeh.trackLimitToastTimer > 0) {
      playerVeh.trackLimitToastTimer = Math.max(0, playerVeh.trackLimitToastTimer - dt);
      if (playerVeh.trackLimitToastTimer === 0) playerVeh.trackLimitToast = "";
    }

    const tlCfg = _rdC.trackLimits || {};
    const flCfg = _rdC.flags || {};
    const tlMinSpd = tlCfg.minSpeedMs ? tlCfg.minSpeedMs.value : 12.0;
    const tlCooldown = tlCfg.cooldownS ? tlCfg.cooldownS.value : 3.5;
    const tlWarnLimit = tlCfg.warningsForPenalty ? tlCfg.warningsForPenalty.value : 3;
    const tlPenalty = tlCfg.penaltySec ? tlCfg.penaltySec.value : 5.0;
    const tlToastDur = tlCfg.toastDurationS ? tlCfg.toastDurationS.value : 3.6;

    // 1. Track Limits: 4 ruedas fuera de asfalto/piano/pit (excluyendo corredores y carril de boxes)
    const spd = Math.hypot(playerVeh.vx || 0, playerVeh.vy || 0);
    const inPitCorridor =
      (typeof isInsidePitCorridor === "function" && isInsidePitCorridor(playerVeh.x, playerVeh.z)) ||
      (typeof PitSystem !== "undefined" && PitSystem.isPitAsphalt(playerVeh.s, playerVeh.d, TRK));
    const inPit =
      inPitCorridor ||
      playerVeh.pitState === "LANE" ||
      playerVeh.pitState === "IN_LANE" ||
      playerVeh.pitState === "BOX" ||
      playerVeh.pitState === "SERVICING" ||
      playerVeh.pitState === "DONE";
    if (
      !inPit &&
      spd > tlMinSpd &&
      playerVeh.offTrackCooldown <= 0 &&
      playerVeh.wzone &&
      typeof ZONE !== "undefined"
    ) {
      let offWheels = 0;
      for (let i = 0; i < 4; i++) {
        const z = playerVeh.wzone[i];
        if (z !== ZONE.ASPHALT && z !== ZONE.KERB && z !== ZONE.PIT) offWheels++;
      }
      // Detectar corte directo por escapatoria asfaltada (escapeIslands, ej. Prima Variante Monza) incluso sobre asfalto
      let inEscapeCut = false;
      const escs = TRK.escapeIslands;
      if (Array.isArray(escs) && escs.length > 0) {
        const ps = playerVeh.s || 0;
        const pd = playerVeh.d || 0;
        for (let e = 0; e < escs.length; e++) {
          const isl = escs[e];
          if (isl && ps >= isl.sEntry + 18 && ps <= isl.sExit - 8 && pd * isl.side > (TRK.hw || 6.0) + 2.2) {
            inEscapeCut = true;
            break;
          }
        }
      }
      if (inEscapeCut) {
        playerVeh.lapInvalid = true;
        playerVeh.offTrackCooldown = 6.5;
        if (spd > 28.0) {
          // Corte de chicane sin desacelerar (>100 km/h): sanción inmediata estilo iRacing
          playerVeh.penaltyTime = (playerVeh.penaltyTime || 0) + tlPenalty;
          playerVeh.trackLimitToast = `CORTE DE CHICANE · PENALIZACIÓN +${Math.round(tlPenalty)}s · VUELTA ANULADA`;
        } else {
          playerVeh.trackLimitToast = "ESCAPATORIA · VUELTA ANULADA (REINCORPORACIÓN SEGURA)";
        }
        playerVeh.trackLimitToastTimer = tlToastDur;
      } else if (offWheels === 4) {
        playerVeh.lapInvalid = true;
        playerVeh.offTrackCooldown = tlCooldown;
        playerVeh.trackLimitWarnings = (playerVeh.trackLimitWarnings || 0) + 1;
        if (playerVeh.trackLimitWarnings >= tlWarnLimit) {
          playerVeh.penaltyTime = (playerVeh.penaltyTime || 0) + tlPenalty;
          playerVeh.trackLimitWarnings = 0;
          playerVeh.trackLimitToast = `PENALIZACIÓN +${Math.round(tlPenalty)}s · TOTAL +${Math.round(playerVeh.penaltyTime)}s`;
        } else {
          playerVeh.trackLimitToast = `TRACK LIMIT ${playerVeh.trackLimitWarnings}/${tlWarnLimit} · VUELTA ANULADA`;
        }
        playerVeh.trackLimitToastTimer = tlToastDur;
      }
    }

    // 2. Banderas dinámicas: Amarilla local y Azul (parámetros desde config/game/race-director.json)
    const yMinD = flCfg.yellowMinDistM ? flCfg.yellowMinDistM.value : 15.0;
    const yMaxD = flCfg.yellowMaxDistM ? flCfg.yellowMaxDistM.value : 480.0;
    const ySlowSpd = flCfg.yellowSlowSpeedMs ? flCfg.yellowSlowSpeedMs.value : 14.0;
    const bMaxD = flCfg.blueMaxDistM ? flCfg.blueMaxDistM.value : 90.0;
    const bLapLead = flCfg.blueLapLeadMin ? flCfg.blueLapLeadMin.value : 0.75;
    let flag = 0; // 0 = verde, 1 = amarilla, 2 = azul
    const pProg = (playerVeh.laps || 0) * L + (playerVeh.lapS || 0);
    if (Array.isArray(rivals)) {
      for (let i = 0; i < rivals.length; i++) {
        const rv = rivals[i] && rivals[i].veh ? rivals[i].veh : rivals[i];
        if (!rv || rv === playerVeh || rv.aiPitMode === "PARKED") continue;
        let ds = (rv.s || 0) - (playerVeh.s || 0);
        if (ds > L * 0.5) ds -= L;
        if (ds < -L * 0.5) ds += L;
        const rSpd = Math.hypot(rv.vx || 0, rv.vy || 0);
        const rInPit = rv.pitState === "IN_LANE" || rv.pitState === "BOX" || rv.pitState === "SERVICING";
        const rOff =
          typeof ZONE !== "undefined" &&
          rv.zone !== ZONE.ASPHALT &&
          rv.zone !== ZONE.KERB &&
          rv.zone !== ZONE.PIT;
        if (ds > yMinD && ds < yMaxD && !rInPit && (rv.beached || rOff || rSpd < ySlowSpd)) {
          flag = 1;
          break;
        }
        if (flag === 0 && ds < 0 && ds > -bMaxD && !rInPit) {
          const rProg = (rv.laps || 0) * L + (rv.lapS || 0);
          if (rProg - pProg >= L * bLapLead) {
            flag = 2;
          }
        }
      }
    }
    playerVeh.activeFlag = flag;
    if (typeof R !== "undefined" && R) R.flagMode = flag;

    // 3. Adelantar bajo Bandera Amarilla (Overtaking under Yellow Flag)
    if (!this._prevRivalDs) this._prevRivalDs = new Map();
    if (Array.isArray(rivals)) {
      for (let i = 0; i < rivals.length; i++) {
        const rv = rivals[i] && rivals[i].veh ? rivals[i].veh : rivals[i];
        if (!rv || rv === playerVeh || rv.aiPitMode === "PARKED") continue;
        let curDs = (rv.s || 0) - (playerVeh.s || 0);
        if (curDs > L * 0.5) curDs -= L;
        if (curDs < -L * 0.5) curDs += L;
        const prevDs = this._prevRivalDs.get(i);
        this._prevRivalDs.set(i, curDs);
        const rSpd = Math.hypot(rv.vx || 0, rv.vy || 0);
        if (
          flag === 1 &&
          typeof prevDs === "number" &&
          prevDs > 0.5 &&
          prevDs < 18.0 &&
          curDs < -0.5 &&
          rSpd > 20.0 &&
          !rv.beached &&
          (playerVeh.time || 0) - (playerVeh._lastYellowPassT || -99) > 10.0
        ) {
          playerVeh._lastYellowPassT = playerVeh.time || 0;
          if (typeof PitSystem !== "undefined" && typeof PitSystem.issuePassThrough === "function") {
            PitSystem.issuePassThrough(playerVeh, "Adelantamiento bajo Bandera Amarilla");
          }
        }
      }
    }

    // 4. Pisar la línea blanca de salida de boxes (Pit Exit White Line)
    const pit = TRK.pit;
    if (pit && typeof pit.laneS1 === "number" && typeof pit.exitS === "number") {
      const fromLaneEnd = (((playerVeh.s - pit.laneS1) % L) + L) % L;
      const exitSpan = Math.max(15, (((pit.exitS - pit.laneS1) % L) + L) % L);
      if (playerVeh.pitState === "DONE" || playerVeh.pitState === "LANE") {
        playerVeh._pitExitArm = 6.0;
      } else if (playerVeh._pitExitArm > 0) {
        playerVeh._pitExitArm = Math.max(0, playerVeh._pitExitArm - dt);
        if (
          fromLaneEnd > 4.0 &&
          fromLaneEnd < exitSpan - 8.0 &&
          Math.abs(playerVeh.d || 0) < (TRK.hw || 7.5) - 0.6 &&
          (playerVeh.time || 0) - (playerVeh._lastPitExitPenT || -99) > 15.0
        ) {
          playerVeh._lastPitExitPenT = playerVeh.time || 0;
          playerVeh._pitExitArm = 0;
          if (typeof PitSystem !== "undefined" && typeof PitSystem.issuePassThrough === "function") {
            PitSystem.issuePassThrough(playerVeh, "Pisar la línea blanca de salida de boxes");
          }
        }
      }
    }

    // 5. Salida falsa (Jump Start durante semáforos rojos)
    if (
      this.state === RaceState.COUNTDOWN &&
      spd > 1.2 &&
      !playerVeh._jumpStartPenalized
    ) {
      playerVeh._jumpStartPenalized = true;
      if (typeof PitSystem !== "undefined" && typeof PitSystem.issuePassThrough === "function") {
        PitSystem.issuePassThrough(playerVeh, "Salida falsa (Jump Start)");
      }
    }
  }
}

// Instancia singleton del director de carrera
const raceDirectorInstance = new RaceDirector();

// Interfaz global compatible para integración directa
var RACE_START = raceDirectorInstance;
function raceStartTrigger() {
  raceDirectorInstance.triggerStart();
}

if (typeof window !== "undefined") {
  window.RaceState = RaceState;
  window.RaceDirector = RaceDirector;
  window.raceDirectorInstance = raceDirectorInstance;
  window.RACE_START = RACE_START;
  window.raceStartTrigger = raceStartTrigger;
}
if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    RaceState,
    RaceDirector,
    raceDirectorInstance,
    RACE_START,
    raceStartTrigger,
  };
}
