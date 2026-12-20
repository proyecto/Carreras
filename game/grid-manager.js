"use strict";
/**
 * ============================================================================
 * GESTOR DE PARRILLA Y MULTI-COCHE (game/grid-manager.js)
 * ============================================================================
 * Patrón: COMPOSITE & MANAGER
 * Responsabilidad Única (SRP):
 * - Control del ciclo de vida de los vehículos rivales en pista (P2..P4).
 * - Posicionamiento en cajones de parrilla, simulación de IA, colisiones físicas
 *   entre coches e interpolación cinemática de ruedas y carrocería.
 */

const _GM_CFG =
  typeof ConfigLoader !== "undefined"
    ? ConfigLoader.get("__CFG_GAME_GRID_MANAGER", "../config/game/grid-manager.json")
    : (typeof window !== "undefined" && /** @type {any} */ (window).__CFG_GAME_GRID_MANAGER) ||
      (typeof require === "function"
        ? (() => { try { return require("../config/game/grid-manager.json"); } catch { return {}; } })()
        : {});
function _gmV(path, fb) {
  return typeof ConfigLoader !== "undefined" ? ConfigLoader.val(_GM_CFG, path, fb) : fb;
}

class GridManager {
  constructor() {
    this.rivals = [];
  }

  /**
   * Inicializa la parrilla con las referencias a vehículos y configuraciones.
   */
  init(rivalDefs = []) {
    this.rivals = rivalDefs;
  }

  /**
   * Posiciona a todos los rivales en sus cajones de salida correspondientes.
   */
  resetGrid(trk, playerStartS, playerStartD) {
    for (let i = 0; i < this.rivals.length; i++) {
      const r = this.rivals[i];
      if (!r.veh || !r.vin) continue;
      const VR = r.veh;
      VR.lapS = 0;
      VR.offCount = 0;
      VR.hits = 0;
      VR.laps = 0;
      VR.time = 0;
      VR.steps = 0;
      VR.aiSlot = i;
      VR.aiPitMode = "RACE";
      VR.aiLaneOff = 0;
      VR.aiStuckT = 0;
      VR.aiRevT = 0;
      VR.cooldownStartLapS = 0;
      VR.sandStuckTime = 0;
      VR.retiredInPit = false;
      // Tiempo de reacción en salida según nivel del piloto (config/game/grid-manager.json)
      const pace = typeof VR.aiPace === "number" ? VR.aiPace : 0.95;
      const rMin = _gmV("gridManager.startReaction.minSec", 0.06);
      const rMax = _gmV("gridManager.startReaction.maxSec", 0.32);
      const rRef = _gmV("gridManager.startReaction.paceRef", 1.06);
      const rScale = _gmV("gridManager.startReaction.paceScale", 1.15);
      const rJitter = _gmV("gridManager.startReaction.jitterSec", 0.06);
      const baseReact = Math.max(rMin, Math.min(rMax, (rRef - pace) * rScale));
      VR.aiReactDelay = baseReact + Math.random() * rJitter;
      // Estrategia de salida inteligente + aleatoria según posición en parrilla y nivel del piloto:
      // Los buenos pilotos que salen atrás saben que el pelotón se cierra por el interior y buscan el exterior libre
      const gridRank = Math.max(0, Math.round(-(r.ds || 0) / 8.0));
      const trackHW = (trk && trk.hw) || 6.0;
      const aggrVal = typeof VR.aiAggression === "number" ? VR.aiAggression : 0.55;
      const roll = Math.random();
      let startLane = 0;
      if (gridRank >= 4) {
        // A más atrás salga y mejor piloto sea, mayor probabilidad de atacar por el exterior (+d)
        const outsideProb = Math.min(
          0.78,
          0.28 + (pace - 0.94) * 3.0 + aggrVal * 0.22 + Math.min(0.18, (gridRank - 4) * 0.02),
        );
        if (roll < outsideProb) {
          // Ataque por el exterior o carril medio-alto (escalado al ancho real de la pista)
          startLane = trackHW * (0.28 + Math.random() * 0.52);
        } else if (roll < outsideProb + 0.16) {
          // Carril central buscando huecos
          startLane = (Math.random() - 0.5) * trackHW * 0.4;
        } else {
          // Interior clásico
          startLane = -trackHW * (0.35 + Math.random() * 0.4);
        }
      } else {
        // Primeras filas: mantener su carril de parrilla limpio sin cruzarse delante de la fila inmediata
        startLane = (r.dd || 0) + (Math.random() - 0.5) * 0.5;
      }
      VR.aiStartLane = startLane;
      VR.aiStartDur = 5.5 + Math.random() * 5.0; // 5.5..10.5 s antes de converger a la trazada óptima
      VR.spin.fill(0);
      VR.susp.fill(0);
      VR.startedLine = false;
      VR.startLineTime = 0;
      VR.lastCrossTime = 0;
      VR.lapStartDist = 0;
      if (typeof resetVehicleSectors === "function") resetVehicleSectors(VR);
      r.raceStartTime = -1;
      r.lapStart = -1;
      r.lapSeen = 0;
      r.lastLapTime = -1;
      r.bestLapTime = -1;
      r.finishTime = -1;
      if (typeof vehicleReset === "function") {
        let dSpawn = playerStartD + r.dd;
        const edgeL = trk && (trk.roadL || trk.barL);
        const edgeR = trk && (trk.roadR || trk.barR);
        if (edgeL && edgeR && trk.N > 0 && trk.L > 0) {
          const sGrid =
            (((trk.L + (playerStartS || 0) + r.ds) % trk.L) + trk.L) % trk.L;
          const idxG = Math.floor(sGrid / (trk.ds || 3.0)) % trk.N;
          const minD = -(edgeL[idxG] - 1.5);
          const maxD = edgeR[idxG] - 1.5;
          if (minD < maxD) dSpawn = Math.max(minD, Math.min(maxD, dSpawn));
        }
        vehicleReset(
          trk.L + playerStartS + r.ds,
          dSpawn,
          0,
          r.veh,
          r.vin,
        );
      }
    }
  }

  /**
   * Actualiza las entradas de IA de todos los rivales a 60 Hz.
   */
  stepAi(t, isStartLocked) {
    const startT =
      typeof GAME !== "undefined" && typeof GAME.lightsOutTime === "number"
        ? GAME.lightsOutTime
        : typeof GAME !== "undefined" && typeof GAME.raceStartTime === "number"
          ? GAME.raceStartTime
          : 0;
    const sinceLightsOut = Math.max(0, t - startT);
    for (let i = 0; i < this.rivals.length; i++) {
      const r = this.rivals[i];
      if (!r.veh) continue;
      if (isStartLocked) {
        r.keys = 0;
        continue;
      }
      const react = typeof r.veh.aiReactDelay === "number" ? r.veh.aiReactDelay : _gmV("gridManager.startReaction.defaultSec", 0.14);
      if (sinceLightsOut < react) {
        r.keys = 0;
        continue;
      }
      if (typeof aiKeys === "function") {
        r.keys = aiKeys(r.veh.time, r.veh, r.vin);
      } else {
        r.keys = 0;
      }
    }
  }

  /**
   * Aplica un paso de físicas a 120 Hz para todos los rivales y resuelve colisiones.
   */
  stepPhysics(playerVeh, isNetActive) {
    if (isNetActive && typeof NET !== "undefined") {
      if (this.rivals[0] && this.rivals[0].veh) {
        NET.updateRemoteVehicle(
          this.rivals[0].veh,
          typeof PHYS_DT !== "undefined" ? PHYS_DT : 1 / 120,
        );
        const r = this.rivals[0];
        const laps = r.veh.laps || 0;
        const lapSeen = r.lapSeen || 0;
        if (laps > lapSeen) {
          const t = r.veh.time;
          if (lapSeen > 0 || (r.lapStart !== undefined && r.lapStart >= 0)) {
            const lt = t - (r.lapStart || 0);
            if (lt > 5.0) {
              r.lastLapTime = lt;
              if (!r.bestLapTime || r.bestLapTime < 0 || lt < r.bestLapTime) {
                r.bestLapTime = lt;
              }
            }
          }
          r.lapStart = t;
          r.lapSeen = laps;
        }
      }
    } else {
      const physDt = typeof PHYS_DT !== "undefined" ? PHYS_DT : 1 / 120;
      for (let i = 0; i < this.rivals.length; i++) {
        const r = this.rivals[i];
        const VR = r.veh;
        if (VR && (VR.retired || VR.beached) && VR.aiPitMode !== "PARKED") {
          // Coche DNF: permanece 1 vuelta en pista con bandera amarilla y a la siguiente los comisarios lo retiran
          const pLap = typeof VEH !== "undefined" && VEH ? VEH.laps || 0 : 0;
          if (VR._dnfLap === undefined) {
            VR._dnfLap = pLap;
            VR._dnfTime = VR.time || 0;
          }
          const elapsedDnf = (VR.time || 0) - (VR._dnfTime || 0);
          if ((pLap > VR._dnfLap && elapsedDnf > 20) || elapsedDnf > 65) {
            VR.retired = true;
            VR.aiPitMode = "PARKED";
            VR.x = 1e6;
            VR.y = -50;
            VR.z = 1e6;
            VR.vx = 0;
            VR.vy = 0;
            VR.r = 0;
            VR.rpm = 0;
            continue;
          }
        }
        if (VR && VR.aiPitMode === "PARKED") {
          VR.vx = 0;
          VR.vy = 0;
          VR.r = 0;
          VR.rpm = 900;
          continue;
        }
        if (VR && r.vin && typeof vehicleStep === "function") {
          vehicleStep(r.keys || 0, VR, r.vin);
        }
        if (VR) {
          if (VR.startedLine && r.raceStartTime < 0) {
            r.raceStartTime = VR.startLineTime || VR.time;
            r.lapStart = r.raceStartTime;
          }
          const laps = VR.laps || 0;
          const lapSeen = r.lapSeen || 0;
          if (laps > lapSeen) {
            const t =
              typeof VR.lastCrossTime === "number" && VR.lastCrossTime > 0
                ? VR.lastCrossTime
                : VR.time;
            if (r.lapStart >= 0) {
              const lt = t - r.lapStart;
              if (lt > 5.0) {
                r.lastLapTime = lt;
                if (!r.bestLapTime || r.bestLapTime < 0 || lt < r.bestLapTime) {
                  r.bestLapTime = lt;
                }
              }
            }
            r.lapStart = t;
            r.lapSeen = laps;
            const totalLaps =
              typeof GAME !== "undefined" && GAME.sessionMode === "practice"
                ? null
                : typeof GAME !== "undefined" && GAME.totalLaps
                  ? GAME.totalLaps
                  : null;
            if (totalLaps && laps >= totalLaps && !(r.finishTime > 0)) {
              const rStart =
                r.raceStartTime >= 0
                  ? r.raceStartTime
                  : typeof GAME !== "undefined" && GAME.raceStartTime
                    ? GAME.raceStartTime
                    : 0;
              const unservedPen =
                VR.passThroughPending &&
                typeof PitSystem !== "undefined" &&
                typeof PitSystem.getUnservedPenaltySec === "function"
                  ? PitSystem.getUnservedPenaltySec()
                  : 0;
              r.finishTime = Math.max(0.01, t - rStart) + unservedPen;
              VR.aiPitMode = "COOLDOWN";
              VR.cooldownStartLapS = VR.lapS || 0;
            }
          }

          // Rescate automático a boxes si un coche IA permanece > 60 s en la grava/arena
          let gravelWheels = 0;
          if (VR.wzone && typeof ZONE !== "undefined") {
            for (let w = 0; w < 4; w++) {
              if (VR.wzone[w] === ZONE.GRAVEL) gravelWheels++;
            }
          }
          const spd = Math.hypot(VR.vx || 0, VR.vy || 0);
          const minGW = _gmV("gridManager.sandRescue.minGravelWheels", 3);
          const maxStuckSpd = _gmV("gridManager.sandRescue.maxSpeedMs", 2.5);
          const stuckLimitSec = _gmV("gridManager.sandRescue.stuckSec", 60.0);
          if (VR.beached || (gravelWheels >= minGW && spd < maxStuckSpd)) {
            VR.sandStuckTime = (VR.sandStuckTime || 0) + physDt;
            if (
              VR.sandStuckTime >= stuckLimitSec &&
              typeof PitSystem !== "undefined" &&
              typeof TRK !== "undefined" &&
              typeof vehicleReset === "function"
            ) {
              const stall = PitSystem.getRivalStall(VR.aiSlot ?? i, TRK);
              if (stall) {
                vehicleReset(stall.s, stall.d, 0, VR, r.vin);
                VR.aiPitMode = "PARKED";
                VR.retired = true;
                VR.retiredInPit = true;
                VR.beached = false;
                VR.gravelTime = 0;
                VR.sandStuckTime = 0;
              }
            }
          } else {
            VR.sandStuckTime = 0;
          }
        }
      }
    }

    // Colisiones físicas entre jugador y rivales
    if (typeof vehicleCarCollide === "function" && playerVeh) {
      for (let i = 0; i < this.rivals.length; i++) {
        const r = this.rivals[i];
        if (r.veh) {
          vehicleCarCollide(playerVeh, r.veh);
        }
      }

      // Colisiones físicas entre rivales entre sí
      for (let i = 0; i < this.rivals.length; i++) {
        for (let j = i + 1; j < this.rivals.length; j++) {
          if (this.rivals[i].veh && this.rivals[j].veh) {
            vehicleCarCollide(this.rivals[i].veh, this.rivals[j].veh);
          }
        }
      }
    }
  }

  /**
   * Interpola poses y actualiza matrices de ruedas y carrocería para el renderizador.
   */
  poseAll(al) {
    if (typeof poseRival !== "function") return;
    for (let i = 0; i < this.rivals.length; i++) {
      const r = this.rivals[i];
      if (r.model && r.veh && r.gs) {
        poseRival(r.model, r.veh, r.gs, r.keys || 0, al);
      }
    }
  }

  /**
   * Construye los modelos 3D de todos los rivales para WebGPU.
   */
  async buildAll() {
    for (let i = 0; i < this.rivals.length; i++) {
      const r = this.rivals[i];
      if (r.model && typeof r.model.build === "function" && !r.model.built) {
        await r.model.build();
        r.model.built = true;
      }
    }
  }
}

const gridManagerInstance = new GridManager();

if (typeof window !== "undefined") {
  window.GridManager = GridManager;
  window.gridManagerInstance = gridManagerInstance;
}
if (typeof module !== "undefined" && module.exports) {
  module.exports = { GridManager, gridManagerInstance };
}
