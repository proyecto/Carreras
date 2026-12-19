"use strict";
/**
 * pit-penalties.js - Penalizaciones de boxes: doble línea amarilla, línea de compromiso y pass-through.
 * Responsabilidad Única (SRP):
 * - Detectar infracciones bajo la doble línea amarilla y distinguir víctimas empujadas fuera de pista.
 * - Evaluar el cruce de la línea de compromiso de entrada a boxes.
 * - Emitir, rastrear y saldar sanciones de pass-through.
 */
(() => {
  const PIT_CFG =
    (typeof window !== "undefined" &&
      /** @type {any} */ (window).__CFG_GAME_PIT_SYSTEM) ||
    (typeof require === "function"
      ? (() => {
          try {
            return require("../../config/game/pit-system.json");
          } catch {
            return {};
          }
        })()
      : {});
  const _pC = (PIT_CFG && PIT_CFG.pitSystem) || {};
  const _ypC = (_pC && _pC.yellowLinePenalty) || {};
  const _ypv = (k, def) =>
    _ypC[k] && _ypC[k].value !== undefined ? _ypC[k].value : def;
  const _clC = (_pC && _pC.commitmentLine) || {};
  const _clv = (k, def) =>
    _clC[k] && _clC[k].value !== undefined ? _clC[k].value : def;

  const _PG = typeof PitGeometry !== "undefined" ? PitGeometry : null;
  const normS = _PG
    ? _PG.normS
    : (s, L) => (!L || L <= 0 ? 0 : ((s % L) + L) % L);
  const circSignedDist = _PG
    ? _PG.circSignedDist
    : (fromS, toS, L) => {
        let d = normS(toS, L) - normS(fromS, L);
        if (d > L * 0.5) d -= L;
        if (d < -L * 0.5) d += L;
        return d;
      };

  /**
   * Busca si otro vehículo cercano por el exterior forzó al coche bajo la línea amarilla.
   * @param {any} veh - Vehículo evaluado.
   * @param {number} L - Longitud total del circuito en metros.
   * @returns {any|null} Vehículo infractor más cercano o null si no hubo empujón.
   */
  function findForcingCarBelowYellowLine(veh, L) {
    const sideTol = _ypv("avoidCrashSideDistM", 2.9);
    const longTol = _ypv("avoidCrashLongDistM", 6.5);
    let closest = null;
    let bestDd = 1e9;
    const checkOther = (o) => {
      if (!o || o === veh || o.aiPitMode === "PARKED") return;
      const sd = Math.abs(circSignedDist(veh.s, o.s, L));
      if (sd > longTol) return;
      // Coche exterior (a la derecha de veh, empujando hacia el interior -d)
      const dd = o.d - veh.d;
      if (dd > 0.2 && dd < sideTol && dd < bestDd) {
        bestDd = dd;
        closest = o;
      }
    };
    if (typeof VEH !== "undefined") checkOther(VEH);
    const gm = /** @type {any} */ (globalThis).gridManagerInstance;
    if (gm && Array.isArray(gm.rivals)) {
      for (let i = 0; i < gm.rivals.length; i++) {
        const r = gm.rivals[i];
        if (r && r.veh) checkOther(r.veh);
      }
    } else if (typeof VEH_RIVAL !== "undefined") {
      checkOther(VEH_RIVAL);
    }
    return closest;
  }

  /**
   * Emite una penalización de pass-through sobre el vehículo objetivo.
   * @param {any} target - Vehículo sancionado.
   * @param {string} reason - Motivo de la sanción.
   * @returns {void}
   */
  function issuePassThrough(target, reason) {
    if (!target || target.passThroughPending) return;
    const beep = /** @type {any} */ (globalThis).sndBeep;
    target.yellowLineTimer = 0;
    target.pushOffTimer = 0;
    target.passThroughPending = true;
    target.passThroughReason = reason || "yellow_line";
    target.passThroughPitTime = 0;
    target.passThroughDeadlineLap =
      (target.laps || 0) + _ypv("serveLapsWindow", 3);
    const isPlayer = typeof VEH !== "undefined" && target === VEH;
    if (!isPlayer) {
      target.aiPitMode = "PASS_THROUGH";
    } else if (typeof beep === "function") {
      beep(520, 0.25, 0.32);
    }
    if (typeof Patterns !== "undefined" && Patterns.EventBusSingleton) {
      Patterns.EventBusSingleton.emit("penalty:pass_through", {
        veh: target,
        isPlayer,
        reason: target.passThroughReason,
        deadlineLap: target.passThroughDeadlineLap,
      });
    }
  }

  /**
   * Actualiza la detección de infracción bajo doble línea amarilla y el cumplimiento del pass-through.
   * @param {any} veh - Vehículo evaluado.
   * @param {number} dt - Paso temporal en segundos.
   * @param {any} pq - Resultado de PitSystem.query para la posición actual.
   * @returns {void}
   */
  function stepYellowLinePenalty(veh, dt, pq) {
    if (veh.passThroughClearFlash > 0) {
      veh.passThroughClearFlash = Math.max(0, veh.passThroughClearFlash - dt);
    }
    if (veh.pushOffTimer > 0) {
      veh.pushOffTimer = Math.max(0, veh.pushOffTimer - dt * 0.6);
    }
    if (
      !TRK ||
      !(/** @type {any} */ (TRK).yellowLineRule) ||
      !_ypv("enabled", true)
    )
      return;
    const L = TRK.L || 0;
    if (L <= 0) return;
    const beep = /** @type {any} */ (globalThis).sndBeep;

    // 1) Cumplimiento de Pass-Through pendiente al atravesar el carril limitado de boxes
    if (veh.passThroughPending) {
      const minPitSec = _ypv("minPitZoneSec", 3.0);
      if (pq.inPitZone) {
        veh.passThroughPitTime = (veh.passThroughPitTime || 0) + dt;
        // Para el jugador, avisar en cuanto completa el tramo limitado cerca de la salida
        if (
          typeof VEH !== "undefined" &&
          veh === VEH &&
          veh.passThroughPitTime >= minPitSec &&
          TRK.pit &&
          circSignedDist(veh.s, TRK.pit.laneS1, L) < 35
        ) {
          veh.passThroughPending = false;
          veh.passThroughPitTime = 0;
          veh.passThroughClearFlash = _ypv("clearFlashSec", 3.5);
          if (typeof beep === "function") beep(980, 0.22, 0.28);
        }
      } else if (!pq.inCorridor && (veh.passThroughPitTime || 0) >= minPitSec) {
        // Al salir completamente del corredor de boxes (pasado exitS), dar por cumplido y devolver la IA a RACE
        veh.passThroughPending = false;
        veh.passThroughPitTime = 0;
        veh.passThroughClearFlash = _ypv("clearFlashSec", 3.5);
        if (veh.aiPitMode === "PASS_THROUGH") veh.aiPitMode = "RACE";
        if (
          typeof VEH !== "undefined" &&
          veh === VEH &&
          typeof beep === "function"
        ) {
          beep(980, 0.22, 0.28);
        }
      }
      return;
    }

    // 2) Detección de infracción no justificada bajo la doble línea amarilla (d < -(roadL + margin))
    if (
      pq.inCorridor ||
      veh.aiPitMode === "COOLDOWN" ||
      veh.aiPitMode === "PIT_IN" ||
      veh.aiPitMode === "PARKED"
    ) {
      veh.yellowLineTimer = 0;
      return;
    }
    const spd = Math.hypot(veh.vx || 0, veh.vy || 0);
    if (spd < _ypv("minSpeedMs", 18.0)) {
      veh.yellowLineTimer = Math.max(0, (veh.yellowLineTimer || 0) - dt * 2.0);
      return;
    }

    // Excepciones justificadas: aproximación a entrada de boxes, reincorporación tras salida, o esquiva forzada
    const pit = TRK.pit;
    if (
      pit &&
      typeof pit.entryS === "number" &&
      typeof pit.exitS === "number"
    ) {
      const toEntry = circSignedDist(veh.s, pit.entryS, L);
      if (toEntry >= 0 && toEntry <= _ypv("pitEntrySafeBeforeM", 120.0)) {
        veh.yellowLineTimer = 0;
        return;
      }
      const fromExit = circSignedDist(pit.exitS, veh.s, L);
      if (fromExit >= 0 && fromExit <= _ypv("pitExitSafeAfterM", 75.0)) {
        veh.yellowLineTimer = 0;
        return;
      }
    }

    const idx =
      TRK.N > 0
        ? ((Math.floor(veh.s / (TRK.ds || 3.0)) % TRK.N) + TRK.N) % TRK.N
        : 0;
    const roadLHere = TRK.roadL ? TRK.roadL[idx] : TRK.hw || 10.2;
    const margin = _ypv("marginPastRoadM", 0.35);

    if (veh.d < -(roadLHere + margin)) {
      const forcer = findForcingCarBelowYellowLine(veh, L);
      if (forcer) {
        // Víctima exonerada: el que empuja y obliga a salirse recibe el Pass-Through
        veh.yellowLineTimer = Math.max(
          0,
          (veh.yellowLineTimer || 0) - dt * 2.0,
        );
        if (
          !forcer.passThroughPending &&
          forcer.aiPitMode !== "COOLDOWN" &&
          forcer.aiPitMode !== "PIT_IN" &&
          forcer.aiPitMode !== "PARKED"
        ) {
          forcer.pushOffTimer = (forcer.pushOffTimer || 0) + dt * 1.6;
          if (forcer.pushOffTimer >= _ypv("pushOffGraceSec", 0.35)) {
            issuePassThrough(forcer, "forcing_off_track");
          }
        }
        return;
      }
      veh.yellowLineTimer = (veh.yellowLineTimer || 0) + dt;
      if (veh.yellowLineTimer >= _ypv("graceSec", 0.45)) {
        issuePassThrough(veh, "yellow_line");
      }
    } else {
      veh.yellowLineTimer = Math.max(0, (veh.yellowLineTimer || 0) - dt * 2.0);
    }
  }

  /**
   * Evalúa el respeto de la línea de compromiso de entrada a boxes.
   * @param {any} veh - Vehículo evaluado.
   * @param {any} pq - Resultado de PitSystem.query para la posición actual.
   * @returns {void}
   */
  function stepCommitmentLine(veh, pq) {
    const pit = TRK ? /** @type {any} */ (TRK.pit) : null;
    if (!TRK || !pit || typeof pit.commitS !== "number") return;
    if (!_clv("enabled", true)) return;
    const L = TRK.L || 0;
    if (L <= 0) return;

    const side = pit.side < 0 ? -1 : 1;
    const commitS = pit.commitS;
    const commitD =
      typeof pit.commitD === "number"
        ? Math.abs(pit.commitD)
        : (TRK.hw || 11.0) - 0.8;
    const halfW = _clv("halfCarWidthM", 0.9);
    const abortMargin = _clv("abortTrackMarginM", 1.0);
    const minSpd = _clv("minSpeedMs", 10.0);

    const prevS =
      typeof veh.pitCommitPrevS === "number" && veh.pitCommitPrevS >= 0
        ? veh.pitCommitPrevS
        : veh.s;
    const curS = veh.s;
    veh.pitCommitPrevS = curS;

    if (
      veh.aiPitMode === "COOLDOWN" ||
      veh.aiPitMode === "PIT_IN" ||
      veh.aiPitMode === "PARKED"
    ) {
      veh.pitCommitState = "NONE";
      return;
    }

    const spd = Math.hypot(veh.vx || 0, veh.vy || 0);
    const prevToCommit = circSignedDist(prevS, commitS, L);
    const curToCommit = circSignedDist(curS, commitS, L);

    // 1) Cruce frontal de la línea/caja naranja de compromiso (prevS <= commitS < curS)
    if (
      prevToCommit >= 0 &&
      prevToCommit < 25 &&
      curToCommit < 0 &&
      curToCommit > -25 &&
      spd >= minSpd
    ) {
      const sd = veh.d * side;
      const allFourBelow = sd >= commitD + halfW;
      veh.pitCommitState = allFourBelow ? "COMMITTED" : "STAYED_OUT";
      return;
    }

    const st = veh.pitCommitState || "NONE";
    if (st === "NONE") return;

    const pastLane0 = circSignedDist(pit.laneS0, curS, L);
    // 2) Entró en la calle de boxes (pq.inPitZone)
    if (pq.inPitZone) {
      if (st === "STAYED_OUT") {
        issuePassThrough(veh, "commitment_missed");
      }
      veh.pitCommitState = "NONE";
      return;
    }

    // 3) Si se comprometió a entrar (COMMITTED) pero volvió a pista y superó el inicio del muro de boxes
    if (st === "COMMITTED") {
      const sd = veh.d * side;
      if (pastLane0 >= 0 && pastLane0 < 80) {
        issuePassThrough(veh, "commitment_abort");
        veh.pitCommitState = "NONE";
      } else if (sd < commitD - abortMargin && pastLane0 > -25) {
        issuePassThrough(veh, "commitment_abort");
        veh.pitCommitState = "NONE";
      }
      return;
    }

    // 4) Siguió en pista limpiamente más allá de la entrada de boxes
    if (st === "STAYED_OUT" && pastLane0 >= 25 && pastLane0 < 120) {
      veh.pitCommitState = "NONE";
    }
  }

  /**
   * Devuelve los segundos de penalización por pass-through no cumplido al final de carrera.
   * @returns {number} Segundos de sanción configurados.
   */
  function getUnservedPenaltySec() {
    return _ypv("unservedTimePenaltySec", 30.0);
  }

  if (typeof globalThis !== "undefined") {
    /** @type {any} */ (globalThis).PitPenalties = {
      stepYellowLinePenalty,
      stepCommitmentLine,
      issuePassThrough,
      getUnservedPenaltySec,
    };
  }
})();
