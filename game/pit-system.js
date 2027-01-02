"use strict";
/**
 * pit-system.js - Facade del Sistema de Boxes (carril transitable, limitador de velocidad y parada en boxes).
 * Responsabilidad Única (SRP):
 * - Consultar la geometría del corredor de boxes y asignar cajones de equipo/rival.
 * - Ejecutar la máquina de estados de la parada en boxes (limitador, repostaje, cambio de neumáticos y reparación).
 * - Coordinar penalizaciones (PitPenalties) e interfaz de boxes (PitHud) preservando la API pública PitSystem.
 */
(() => {
  const _PG = typeof PitGeometry !== "undefined" ? PitGeometry : null;
  const _PP = typeof PitPenalties !== "undefined" ? PitPenalties : null;
  const _PH = typeof PitHud !== "undefined" ? PitHud : null;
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
    const hasWorldEntry =
      Array.isArray(pit.entryWaypoints) && pit.entryWaypoints.length >= 2;
    const entryStartS =
      typeof pit.entrySplitS === "number" ? pit.entrySplitS : pit.entryS;
    const commitGap =
      typeof pit.commitS === "number" ? circSpan(entryStartS, pit.commitS, L) : 0;
    const wallStartS = hasWorldEntry
      ? pit.laneS0
      : typeof pit.wallStartS === "number"
        ? pit.wallStartS
        : typeof pit.commitS === "number" && commitGap >= 45
          ? pit.commitS
          : pit.laneS0;
    const wallEndS =
      typeof pit.wallEndS === "number" ? pit.wallEndS : pit.laneS1;
    const pCorr = circProgress(s, entryStartS, pit.exitS, L);
    if (pCorr < 0) return _EMPTY;

    const pEntry = circProgress(s, entryStartS, pit.laneS0, L);
    const pLane = circProgress(s, pit.laneS0, pit.laneS1, L);
    const pWall = circProgress(s, wallStartS, wallEndS, L);
    const pExit = circProgress(s, pit.laneS1, pit.exitS, L);

    // Rampa suave en boca de entrada/salida para transición sin escalones
    let outerLimit = pExit >= 0 ? exitOuterD : outerD;
    const sampleProfile = (prof, baseS) => {
      const offS = circSpan(baseS, s, L);
      let prevS = circSpan(baseS, prof[0][0], L);
      let prevD = prof[0][1];
      let val = prevD;
      for (let i = 1; i < prof.length; i++) {
        const curS = circSpan(baseS, prof[i][0], L);
        const curD = prof[i][1];
        if (offS <= curS) {
          const span = Math.max(1e-3, curS - prevS);
          const t = Math.max(0, Math.min(1, (offS - prevS) / span));
          return prevD + (curD - prevD) * t;
        }
        prevS = curS;
        prevD = curD;
        val = curD;
      }
      return val;
    };
    const hasEntryProf =
      pEntry >= 0 &&
      Array.isArray(pit.entryOuterProfile) &&
      pit.entryOuterProfile.length >= 2;
    const hasExitProf =
      pExit >= 0 &&
      Array.isArray(pit.exitOuterProfile) &&
      pit.exitOuterProfile.length >= 2;
    if (hasEntryProf) {
      outerLimit = sampleProfile(pit.entryOuterProfile, entryStartS);
    } else if (hasExitProf) {
      outerLimit = sampleProfile(pit.exitOuterProfile, pit.laneS1);
    }
    if (!hasEntryProf && pEntry >= 0 && pEntry < 0.35) {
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

    let speedLimitKmh = pit.speedLimitKmh || 80;
    const vehAny = typeof VEH !== "undefined" ? /** @type {any} */ (VEH) : null;
    if (pit.speedLimitByClass && vehAny && vehAny.carClass) {
      const cls = String(vehAny.carClass).toLowerCase();
      if (typeof pit.speedLimitByClass[cls] === "number") {
        speedLimitKmh = pit.speedLimitByClass[cls];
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
      speedLimitKmh,
    };
  }

  function isPitAsphalt(s, d, trk) {
    const q = query(s, d, trk);
    if (!q.inCorridor) return false;
    const sd = d * q.side;
    return sd > 0 && sd <= q.outerLimit + 0.5;
  }

  /**
   * Actualiza el estado de boxes de un vehículo en el paso físico actual.
   * @param {any} veh - Vehículo a actualizar.
   * @param {number} dt - Paso temporal en segundos.
   * @returns {void}
   */
  function step(veh, dt) {
    if (!veh || typeof TRK === "undefined" || !TRK) return;
    const pq = query(veh.s, veh.d, TRK);
    veh.pitLimiter = false;
    veh.pitBoxDist = pq.active ? pq.boxDist : 0;
    veh.pitSpeedLimit = pq.speedLimitKmh;
    if (veh.pitDoneFlash > 0)
      veh.pitDoneFlash = Math.max(0, veh.pitDoneFlash - dt);

    if (_PP) {
      _PP.stepCommitmentLine(veh, pq);
      _PP.stepYellowLinePenalty(veh, dt, pq);
    }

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
          if (_PP) _PP.issuePassThrough(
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
      const optSec = veh.pitOptionalSec || 0;
      const earlyExit =
        optSec > 0.1 && veh.pitTimer > 0 && veh.pitTimer <= optSec && veh.ctl && veh.ctl[0] > 0.75;
      if (veh.pitTimer <= 0 || earlyExit) {
        const optFrac = earlyExit ? Math.max(0, Math.min(1, 1 - veh.pitTimer / optSec)) : 1.0;
        veh.pitTimer = 0;
        veh.pitOptionalSec = 0;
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
        const tTrans = /** @type {any} */ (globalThis).TyreTransient;
        if (tTrans) tTrans.clearFlatspots(veh);
        else if (veh.flatspot) veh.flatspot.fill(0);
        if (!Array.isArray(veh.tyreStints)) veh.tyreStints = [];
        veh.tyreStints.push({
          compound,
          lap: Math.max(1, (veh.laps || 0) + 1),
        });
        if (veh.damage) {
          const dmgSys = /** @type {any} */ (globalThis).DamageSystem;
          if (dmgSys && dmgSys.applyPitRepair) dmgSys.applyPitRepair(veh, optFrac);
          else if (dmgSys && veh.pitRepairDamage !== false) dmgSys.clearDamage(veh.damage);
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
        const dmgSys = /** @type {any} */ (globalThis).DamageSystem;
        const rMode = dmgSys ? dmgSys.getRepairMode(veh) : "ALL";
        const repairSec = dmgSys ? dmgSys.computeRepairSeconds(veh.damage, rMode) : 0;
        const mechSec = dmgSys && rMode === "ALL" ? dmgSys.computeRepairSeconds(veh.damage, "MECH") : repairSec;
        const dur = Math.min(32.0, Math.max(3.0, 2.8 + litersToAdd * 0.045) + repairSec);
        veh.pitOptionalSec = rMode === "ALL" ? Math.max(0, repairSec - mechSec) : 0;
        veh.pitTargetFuel = targetFuel;
        veh.pitRefuelRate = litersToAdd / Math.max(0.5, dur - repairSec);
        veh.pitTimer = dur;
        veh.pitDuration = dur;
      }
    } else if (pq.inPitZone && veh.pitState !== "DONE") {
      veh.pitState = "LANE";
    }
  }

  /**
   * Selecciona el compuesto objetivo para la parada en boxes en curso.
   * @param {any} veh - Vehículo en servicio.
   * @param {string} compound - Identificador de compuesto ("soft", "medium", "hard", "wet").
   * @returns {boolean} True si se aplicó la selección.
   */
  function selectCompound(veh, compound) {
    const tyreModel = /** @type {any} */ (globalThis).TyreModel;
    if (!tyreModel || !tyreModel.isValidCompound(compound)) {
      throw new RangeError(`Compuesto de neumático no válido: ${compound}`);
    }
    if (!veh || veh.pitState !== "SERVICING") return false;
    veh.pitTargetCompound = compound;
    return true;
  }

  /**
   * Actualiza el HUD de boxes delegando en PitHud.
   * @param {boolean} visible - Visibilidad actual del HUD.
   * @returns {void}
   */
  function updateHud(visible) {
    if (_PH) _PH.updateHud(visible, selectCompound);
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

  /**
   * Devuelve los segundos de sanción por pass-through no cumplido.
   * @returns {number} Segundos de penalización.
   */
  function getUnservedPenaltySec() {
    return _PP ? _PP.getUnservedPenaltySec() : 30.0;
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
