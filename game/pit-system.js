"use strict";
/**
 * pit-system.js - Sistema de Boxes (Nivel 1: carril transitable, Nivel 2: limitador de velocidad, Nivel 3: parada en boxes).
 */
(() => {
  const PIT_CFG =
    (typeof window !== "undefined" &&
      /** @type {any} */ (window).__CFG_GAME_PIT_SYSTEM) ||
    (typeof require === "function"
      ? (() => {
          try {
            return require("../config/game/pit-system.json");
          } catch {
            return {};
          }
        })()
      : {});
  const _pC = (PIT_CFG && PIT_CFG.pitSystem) || {};
  const _pv = (k, def) =>
    _pC[k] && _pC[k].value !== undefined ? _pC[k].value : def;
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
  const circSpan = _PG
    ? _PG.circSpan
    : (s0, s1, L) => {
        let d = normS(s1, L) - normS(s0, L);
        return d < 0 ? d + L : d;
      };
  const circProgress = _PG
    ? _PG.circProgress
    : (s, s0, s1, L) => {
        const span = circSpan(s0, s1, L);
        if (span <= 1e-3) return -1;
        let off = normS(s, L) - normS(s0, L);
        if (off < 0) off += L;
        return off <= span ? off / span : -1;
      };
  const circSignedDist = _PG
    ? _PG.circSignedDist
    : (fromS, toS, L) => {
        let d = normS(toS, L) - normS(fromS, L);
        if (d > L * 0.5) d -= L;
        if (d < -L * 0.5) d += L;
        return d;
      };

  const _EMPTY = {
    active: false,
    inCorridor: false,
    inWallZone: false,
    inPitLane: false,
    inPitZone: false,
    inPitBox: false,
    outerLimit: 0,
    wallD: 0,
    side: 1,
    boxDist: 0,
    speedLimitKmh: 80,
  };

  const getPitSpec = _PG
    ? _PG.getPitSpec
    : (trk) => {
        const t = trk || (typeof TRK !== "undefined" ? TRK : null);
        if (!t || !t.pit || typeof t.pit.entryS !== "number") return null;
        return { trk: t, pit: t.pit, L: t.L || (t.N && t.ds ? t.N * t.ds : 0) };
      };

  function query(s, d, trk) {
    const info = getPitSpec(trk);
    if (!info || info.L <= 0) return _EMPTY;
    const { pit, L } = info;
    const side = pit.side < 0 ? -1 : 1;
    const wallD = pit.wallD || 8.0;
    const outerD = pit.outerD || wallD + 12.0;
    const exitOuterD = pit.exitOuterD || outerD;
    const wallEndS =
      typeof pit.wallEndS === "number" ? pit.wallEndS : pit.laneS1;

    const pCorr = circProgress(s, pit.entryS, pit.exitS, L);
    if (pCorr < 0) return _EMPTY;

    const pEntry = circProgress(s, pit.entryS, pit.laneS0, L);
    const pLane = circProgress(s, pit.laneS0, pit.laneS1, L);
    const pWall = circProgress(s, pit.laneS0, wallEndS, L);
    const pExit = circProgress(s, pit.laneS1, pit.exitS, L);

    // Rampa suave en boca de entrada/salida para transición sin escalones
    let outerLimit = pExit >= 0 ? exitOuterD : outerD;
    if (
      pExit >= 0 &&
      Array.isArray(pit.exitOuterProfile) &&
      pit.exitOuterProfile.length >= 2
    ) {
      const prof = pit.exitOuterProfile;
      const offS = circSpan(pit.laneS1, s, L);
      let prevS = circSpan(pit.laneS1, prof[0][0], L);
      let prevD = prof[0][1];
      outerLimit = prevD;
      for (let i = 1; i < prof.length; i++) {
        const curS = circSpan(pit.laneS1, prof[i][0], L);
        const curD = prof[i][1];
        if (offS <= curS) {
          const span = Math.max(1e-3, curS - prevS);
          const t = Math.max(0, Math.min(1, (offS - prevS) / span));
          outerLimit = prevD + (curD - prevD) * t;
          break;
        }
        prevS = curS;
        prevD = curD;
        outerLimit = curD;
      }
    }
    if (pEntry >= 0 && pEntry < 0.35) {
      const t = pEntry / 0.35;
      outerLimit = wallD + (outerD - wallD) * t;
    } else if (pExit >= 0) {
      const exitSpan = Math.max(1.0, circSpan(pit.laneS1, pit.exitS, L));
      const remM = (1 - pExit) * exitSpan;
      const taperM = Math.min(35.0, exitSpan * 0.35);
      if (remM < taperM) {
        const t = remM / Math.max(1.0, taperM);
        outerLimit = wallD + (outerLimit - wallD) * t;
      }
    }

    const sd = d * side;
    const inWallZone = pWall >= 0;
    const inPitLane = sd >= wallD - 0.5 && sd <= outerLimit + 1.0;
    const inPitZone = pLane >= 0 && sd >= wallD;
    const boxDist = circSignedDist(s, pit.boxS, L);
    const boxD = pit.boxD || ((pit.laneInnerD || wallD) + outerD) * 0.5;
    const inPitBox =
      inPitZone && Math.abs(boxDist) <= 5.0 && Math.abs(sd - boxD) <= 3.2;

    return {
      active: true,
      inCorridor: true,
      inWallZone,
      inPitLane,
      inPitZone,
      inPitBox,
      outerLimit,
      wallD,
      side,
      boxDist,
      speedLimitKmh: pit.speedLimitKmh || 80,
    };
  }

  function isPitAsphalt(s, d, trk) {
    const q = query(s, d, trk);
    if (!q.inCorridor) return false;
    const sd = d * q.side;
    return sd > 0 && sd <= q.outerLimit + 0.5;
  }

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
      // Las 4 ruedas deben estar por debajo de commitD (en el lado side de boxes)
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
        // Entró a boxes SIN haber cruzado la línea naranja con las 4 ruedas por debajo -> PASS-THROUGH!
        issuePassThrough(veh, "commitment_missed");
      }
      veh.pitCommitState = "NONE";
      return;
    }

    // 3) Si se comprometió a entrar (COMMITTED) pero volvió a pista y superó el inicio del muro de boxes
    if (st === "COMMITTED") {
      const sd = veh.d * side;
      if (pastLane0 >= 0 && pastLane0 < 80) {
        // Cruzó la línea de compromiso y se arrepintió volviendo a pista -> PASS-THROUGH!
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

  function step(veh, dt) {
    if (!veh || typeof TRK === "undefined" || !TRK) return;
    const pq = query(veh.s, veh.d, TRK);
    veh.pitLimiter = false;
    veh.pitBoxDist = pq.active ? pq.boxDist : 0;
    veh.pitSpeedLimit = pq.speedLimitKmh;
    if (veh.pitDoneFlash > 0)
      veh.pitDoneFlash = Math.max(0, veh.pitDoneFlash - dt);

    stepCommitmentLine(veh, pq);
    stepYellowLinePenalty(veh, dt, pq);

    if (!pq.inCorridor) {
      if (veh.pitState && veh.pitState !== "OUT") {
        veh.pitState = "OUT";
        veh.pitTimer = 0;
      }
      return;
    }

    // Nivel 2: Limitador automático de velocidad dentro del carril de boxes
    if (pq.inPitZone) {
      veh.pitLimiter = true;
      const limitMs = (pq.speedLimitKmh || 80) / 3.6;
      if (veh.vx > limitMs) {
        const excess = veh.vx - limitMs;
        // Frenado motor suave y progresivo hasta clavar el límite
        veh.vx -= Math.min(excess, Math.max(4.5, excess * 3.8) * dt);
      }
      if (!veh.pitState || veh.pitState === "OUT") {
        veh.pitState = "LANE";
        if (typeof Patterns !== "undefined" && Patterns.EventBusSingleton) {
          Patterns.EventBusSingleton.emit("pit:enter", {
            veh,
            speedLimitKmh: pq.speedLimitKmh,
          });
        }
      }
      // Regla FIA Working Lane: prohibido circular por los boxes de otros equipos (solo entrar/salir en ±22 m de tu box)
      const pitSpd = Math.hypot(veh.vx || 0, veh.vy || 0);
      const workingD = (pq.wallD + pq.outerLimit) * 0.5 + 0.8;
      const inOtherBoxes =
        veh.pitState !== "SERVICING" &&
        pitSpd > 4.0 &&
        veh.d * pq.side > workingD &&
        Math.abs(pq.boxDist || 0) > 22.0;
      if (veh.workingLaneCooldown > 0)
        veh.workingLaneCooldown = Math.max(0, veh.workingLaneCooldown - dt);
      if (inOtherBoxes) {
        veh.workingLaneTimer = (veh.workingLaneTimer || 0) + dt;
        if (veh.workingLaneTimer >= 1.2 && !(veh.workingLaneCooldown > 0)) {
          veh.workingLaneTimer = 0;
          veh.workingLaneCooldown = 12.0;
          issuePassThrough(
            veh,
            "Circular por la zona de boxes de otros equipos (Working Lane)",
          );
        }
      } else {
        veh.workingLaneTimer = Math.max(
          0,
          (veh.workingLaneTimer || 0) - dt * 2.0,
        );
      }
    }

    // Nivel 3: Parada en boxes funcional (solo jugador)
    if (typeof VEH !== "undefined" && veh !== VEH) return;
    const spd = Math.hypot(veh.vx, veh.vy);

    if (veh.pitState === "SERVICING") {
      const damp = Math.exp(-14 * dt);
      veh.vx *= damp;
      veh.vy *= damp;
      veh.r *= damp;
      if (Math.abs(veh.vx) < 0.02) veh.vx = 0;
      if (Math.abs(veh.vy) < 0.02) veh.vy = 0;
      if (typeof veh.fuel === "number" && veh.pitTargetFuel > veh.fuel) {
        const rate = veh.pitRefuelRate || 18.0;
        veh.fuel = Math.min(veh.pitTargetFuel, veh.fuel + rate * dt);
      }
      veh.pitTimer = Math.max(0, (veh.pitTimer || 0) - dt);
      if (veh.pitTimer <= 0) {
        veh.pitState = "DONE";
        veh.pitStops = (veh.pitStops || 0) + 1;
        const compound = veh.pitTargetCompound || veh.tyreCompound || "medium";
        veh.hits = 0;
        veh.beached = false;
        veh.gravelTime = 0;
        veh.pitDoneFlash = 3.2;
        if (
          typeof veh.pitTargetFuel === "number" &&
          typeof veh.fuel === "number"
        ) {
          veh.fuel = Math.max(veh.fuel, veh.pitTargetFuel);
        }
        const tyreModel = /** @type {any} */ (globalThis).TyreModel;
        if (tyreModel) {
          tyreModel.service(veh, compound);
        } else {
          veh.tyreCompound = compound;
          if (veh.tyreWear) veh.tyreWear.fill(0);
        }
        if (!Array.isArray(veh.tyreStints)) veh.tyreStints = [];
        veh.tyreStints.push({
          compound,
          lap: Math.max(1, (veh.laps || 0) + 1),
        });
        if (veh.damage && veh.pitRepairDamage !== false) {
          veh.damage.front = 0;
          veh.damage.rear = 0;
          veh.damage.suspL = 0;
          veh.damage.suspR = 0;
          veh.damage.engine = 0;
          veh.damage.zones = [0, 0, 0, 0, 0, 0];
        }
        if (typeof Patterns !== "undefined" && Patterns.EventBusSingleton) {
          Patterns.EventBusSingleton.emit("pit:service_done", {
            veh,
            pitStops: veh.pitStops,
            fuel: veh.fuel,
            compound,
          });
        }
      }
      return;
    }

    if (pq.inPitBox && veh.pitState !== "DONE") {
      veh.pitState = "BOX";
      if (spd < 3.8) {
        veh.pitState = "SERVICING";
        const currentCompound =
          veh.pitTargetCompound || veh.tyreCompound || "medium";
        const tyreModel = /** @type {any} */ (globalThis).TyreModel;
        veh.pitTargetCompound =
          tyreModel && tyreModel.isValidCompound(currentCompound)
            ? currentCompound
            : "medium";
        const fuelMax = veh.fuelMax || 100;
        const desiredFuel =
          typeof veh.pitTargetFuelAdd === "number"
            ? Math.min(
                fuelMax,
                (veh.fuel || 0) + Math.max(0, veh.pitTargetFuelAdd),
              )
            : veh.setup && typeof veh.setup.fuelL === "number"
              ? Math.max(
                  veh.setup.fuelL,
                  Math.min(fuelMax, (veh.fuel || 0) + 25),
                )
              : fuelMax;
        const targetFuel = Math.min(
          fuelMax,
          Math.max(veh.fuel || 0, desiredFuel),
        );
        const litersToAdd = Math.max(0, targetFuel - (veh.fuel || 0));
        const dur = Math.min(7.5, Math.max(3.0, 2.8 + litersToAdd * 0.045));
        veh.pitTargetFuel = targetFuel;
        veh.pitRefuelRate = litersToAdd / Math.max(0.5, dur);
        veh.pitTimer = dur;
        veh.pitDuration = dur;
      }
    } else if (pq.inPitZone && veh.pitState !== "DONE") {
      veh.pitState = "LANE";
    }
  }

  let _hudEl = null;
  let _hudBar = null;
  let _hudTitle = null;
  let _hudSub = null;
  let _compoundOptions = null;
  let _compoundButtons = [];
  let _lastKey = "";

  function selectCompound(veh, compound) {
    const tyreModel = /** @type {any} */ (globalThis).TyreModel;
    if (!tyreModel || !tyreModel.isValidCompound(compound)) {
      throw new RangeError(`Compuesto de neumático no válido: ${compound}`);
    }
    if (!veh || veh.pitState !== "SERVICING") return false;
    veh.pitTargetCompound = compound;
    return true;
  }

  function createCompoundOptions() {
    const el = document.createElement("div");
    el.setAttribute("aria-label", "Elegir compuesto para la siguiente salida");
    el.style.cssText =
      "display:none;align-items:center;justify-content:center;gap:8px;margin-top:10px;" +
      "pointer-events:auto;";
    const parts =
      typeof GarageSetup !== "undefined" &&
      GarageSetup.parts &&
      Array.isArray(GarageSetup.parts.tyre)
        ? GarageSetup.parts.tyre
        : [
            { id: "soft", short: "SOFT" },
            { id: "medium", short: "MED" },
            { id: "hard", short: "HARD" },
          ];
    _compoundButtons = parts.map((part) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = part.short || part.name || part.id;
      button.setAttribute(
        "aria-label",
        `Elegir compuesto ${part.name || part.short || part.id}`,
      );
      button.setAttribute("aria-pressed", "false");
      button.style.cssText =
        "pointer-events:auto;padding:6px 12px;border:1px solid rgba(255,255,255,.25);" +
        "border-radius:6px;background:rgba(255,255,255,.08);color:#fff;" +
        "font:700 12px/1.2 'Helvetica Neue',Arial,sans-serif;cursor:pointer;";
      button.addEventListener("click", () => {
        const vehicle = typeof VEH !== "undefined" ? VEH : null;
        if (selectCompound(vehicle, part.id)) {
          _lastKey = "";
          updateHud(true);
        }
      });
      el.appendChild(button);
      return { button, id: part.id };
    });
    return el;
  }

  function updateCompoundOptions(veh) {
    const selected = veh.pitTargetCompound || veh.tyreCompound || "medium";
    for (const { button, id } of _compoundButtons) {
      const isSelected = id === selected;
      button.setAttribute("aria-pressed", String(isSelected));
      button.style.background = isSelected
        ? "rgba(56,189,248,.28)"
        : "rgba(255,255,255,.08)";
      button.style.borderColor = isSelected
        ? "rgba(56,189,248,.95)"
        : "rgba(255,255,255,.25)";
    }
  }

  function updateHud(visible) {
    if (
      typeof document === "undefined" ||
      !document.body ||
      typeof VEH === "undefined"
    )
      return;
    const v = /** @type {any} */ (VEH);
    const active = !!(
      visible &&
      (v.pitLimiter ||
        v.pitState === "SERVICING" ||
        v.pitState === "BOX" ||
        (v.pitDoneFlash || 0) > 0 ||
        v.passThroughPending ||
        (v.passThroughClearFlash || 0) > 0)
    );
    if (!active) {
      if (_hudEl && _lastKey !== "OFF") {
        _hudEl.style.display = "none";
        _lastKey = "OFF";
      }
      return;
    }
    if (!_hudEl) {
      const el = document.createElement("div");
      el.id = "hpit";
      el.style.cssText =
        "position:fixed;top:22%;left:50%;transform:translateX(-50%);z-index:16;" +
        "min-width:290px;padding:10px 20px;border-radius:8px;background:rgba(14,16,22,0.92);" +
        "border:1.5px solid rgba(255,190,40,0.9);color:#fff;font-family:'Helvetica Neue',Arial,sans-serif;" +
        "box-shadow:0 8px 28px rgba(0,0,0,0.6);pointer-events:none;text-align:center;";
      const t = document.createElement("div");
      t.style.cssText =
        "font:800 15px/1.25 'Helvetica Neue',Arial,sans-serif;letter-spacing:0.08em;text-transform:uppercase;";
      const s = document.createElement("div");
      s.style.cssText =
        "font:600 12px/1.3 'Helvetica Neue',Arial,sans-serif;color:#d6dce6;margin-top:3px;";
      const track = document.createElement("div");
      track.style.cssText =
        "height:6px;margin-top:8px;border-radius:4px;background:rgba(255,255,255,0.16);overflow:hidden;display:none;";
      const bar = document.createElement("div");
      bar.style.cssText =
        "height:100%;width:0%;background:linear-gradient(90deg,#f59e0b,#22c55e);transition:width 0.08s linear;";
      track.appendChild(bar);
      _compoundOptions = createCompoundOptions();
      el.appendChild(t);
      el.appendChild(s);
      el.appendChild(track);
      el.appendChild(_compoundOptions);
      document.body.appendChild(el);
      _hudEl = el;
      _hudTitle = t;
      _hudSub = s;
      _hudBar = bar;
      _hudEl._track = track;
    }

    let title = "";
    let sub = "";
    let border = "rgba(255,190,40,0.9)";
    let pct = -1;
    if (v.pitState === "SERVICING") {
      const dur = v.pitDuration || 3.5;
      const rem = Math.max(0, v.pitTimer || 0);
      pct = Math.min(100, Math.max(0, ((dur - rem) / dur) * 100));
      title = "PARADA EN BOXES";
      const fTxt =
        typeof v.fuel === "number" ? ` · ⛽ ${v.fuel.toFixed(0)} L` : "";
      sub = `Repostando y reparando… ${rem.toFixed(1)} s${fTxt} · Elige compuesto`;
      border = "rgba(56,189,248,0.95)";
    } else if (v.passThroughPending && v.pitLimiter) {
      const minSec = _ypv("minPitZoneSec", 3.0);
      pct = Math.min(
        100,
        Math.max(0, ((v.passThroughPitTime || 0) / minSec) * 100),
      );
      title = `CUMPLIENDO PASS-THROUGH — ${v.pitSpeedLimit || 80} KM/H`;
      sub = "Atraviesa la calle de boxes sin parar hasta la salida";
      border = "rgba(249,115,22,0.95)";
    } else if ((v.passThroughClearFlash || 0) > 0) {
      title = "PASS-THROUGH CUMPLIDO";
      sub = "Sanción saldada — incorpórate a pista con seguridad";
      border = "rgba(34,197,94,0.95)";
    } else if (v.passThroughPending) {
      const limLap = v.passThroughDeadlineLap || (v.laps || 0) + 3;
      const reasonTxt =
        v.passThroughReason === "forcing_off_track"
          ? "Empujaste a un rival fuera de pista"
          : v.passThroughReason === "commitment_abort"
            ? "Cruzaste la línea de compromiso y volviste a pista"
            : v.passThroughReason === "commitment_missed"
              ? "Entraste a boxes sin cruzar la línea de compromiso"
              : "Línea amarilla rebasada sin justificación";
      title = "PENALIZACIÓN: PASS-THROUGH";
      sub = `${reasonTxt} · Pasa por boxes sin parar (antes V.${limLap})`;
      border = "rgba(239,68,68,0.95)";
    } else if ((v.pitDoneFlash || 0) > 0) {
      title = "¡BOX COMPLETADO — SAL A PISTA!";
      sub = `Parada #${v.pitStops || 1} · Repostado y neumáticos frescos · Límite ${v.pitSpeedLimit || 80} km/h`;
      border = "rgba(34,197,94,0.95)";
    } else if (v.pitState === "BOX") {
      title = "EN TU CAJÓN DE BOX";
      sub = "Frena para iniciar la parada en boxes";
      border = "rgba(34,197,94,0.95)";
    } else {
      const lim = v.pitSpeedLimit || 80;
      const dist = Math.round(v.pitBoxDist || 0);
      title = `PIT LIMITER — ${lim} KM/H`;
      sub =
        v.pitState === "DONE"
          ? "Sal por la línea verde de salida de boxes"
          : dist > 4
            ? `Tu box a ${dist} m (señal verde a la derecha)`
            : dist < -4
              ? `Has pasado tu box (${Math.abs(dist)} m atrás)`
              : "Frena dentro del cajón amarillo";
    }

    const key = `${title}|${sub}|${Math.round(pct)}`;
    if (key !== _lastKey) {
      _lastKey = key;
      _hudEl.style.display = "block";
      _hudEl.style.borderColor = border;
      _hudTitle.textContent = title;
      _hudSub.textContent = sub;
      if (pct >= 0) {
        _hudEl._track.style.display = "block";
        _hudBar.style.width = `${pct.toFixed(1)}%`;
      } else {
        _hudEl._track.style.display = "none";
      }
    }
    if (_compoundOptions) {
      _compoundOptions.style.display =
        v.pitState === "SERVICING" ? "flex" : "none";
      updateCompoundOptions(v);
    }
  }

  /**
   * Devuelve la posición exacta del box asignado a un equipo (0..14 -> 1 box dedicado por equipo).
   */
  function getTeamStall(teamBoxIndex, trk) {
    const info = getPitSpec(trk);
    if (!info || info.L <= 0) return null;
    const pit = /** @type {any} */ (info.pit);
    const L = info.L;
    const side = pit.side < 0 ? -1 : 1;
    const wallD = pit.wallD || 8.0;
    const outerD = pit.outerD || wallD + 12.0;
    const innerD = pit.laneInnerD || wallD;
    const dStall =
      side *
      (typeof pit.boxD === "number"
        ? pit.boxD
        : Math.max(innerD + 2.8, outerD - 3.0));
    const laneD = side * ((innerD + outerD) * 0.5);
    const boxIdx = Math.max(0, teamBoxIndex | 0);
    let sStall;
    if (
      typeof pit.boxCount === "number" &&
      pit.boxCount > 0 &&
      typeof pit.boxStartS === "number" &&
      typeof pit.boxSpacing === "number"
    ) {
      sStall = normS(
        pit.boxStartS + (boxIdx % pit.boxCount) * pit.boxSpacing,
        L,
      );
    } else {
      const span = Math.max(24, circSpan(pit.laneS0, pit.laneS1, L) - 24);
      const step = span / 15;
      sStall = normS(pit.laneS0 + 12 + (boxIdx % 15) * step, L);
    }
    return {
      boxIndex: boxIdx,
      s: sStall,
      d: dStall,
      side,
      laneD,
    };
  }

  function getRivalStall(slotIdx, trk, veh) {
    if (veh && typeof veh.teamBoxIndex === "number") {
      return getTeamStall(veh.teamBoxIndex, trk);
    }
    // Cada coche rival tiene su propio cajón de pit stop (box 0 reservado al jugador, 1..N a los rivales)
    const dedicated = getTeamStall(Math.max(0, slotIdx | 0) + 1, trk);
    if (dedicated) return dedicated;
    const info = getPitSpec(trk);
    if (!info || info.L <= 0) return null;
    const { pit, L } = info;
    const side = pit.side < 0 ? -1 : 1;
    const wallD = pit.wallD || 8.0;
    const outerD = pit.outerD || wallD + 12.0;
    const span = Math.max(24, circSpan(pit.laneS0, pit.laneS1, L) - 24);
    const step = Math.max(9.0, Math.min(16.0, span / 12));
    const idx = Math.max(0, slotIdx | 0);
    let off = 14 + ((idx * step) % span);
    let sStall = normS(pit.laneS0 + off, L);
    if (Math.abs(circSignedDist(sStall, pit.boxS, L)) < 8.5) {
      sStall = normS(pit.laneS0 + ((off + 10.5) % span), L);
    }
    const innerD = pit.laneInnerD || wallD;
    const dStall = side * Math.max(innerD + 2.8, outerD - 3.0);
    return {
      s: sStall,
      d: dStall,
      side,
      laneD: side * ((innerD + outerD) * 0.5),
    };
  }

  function getUnservedPenaltySec() {
    return _ypv("unservedTimePenaltySec", 30.0);
  }

  if (typeof globalThis !== "undefined") {
    globalThis.PitSystem = {
      query,
      isPitAsphalt,
      getTeamStall,
      getRivalStall,
      getUnservedPenaltySec,
      step,
      selectCompound,
      updateHud,
      normS,
      circProgress,
      circSignedDist,
    };
  }
})();
