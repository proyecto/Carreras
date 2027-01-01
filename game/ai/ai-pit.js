"use strict";
/**
 * game/ai/ai-pit.js
 * Estrategia real de boxes, parada en cajón del equipo y reincorporación segura para rivales IA.
 *
 * Responsabilidad Única (SRP):
 * - Decidir la ventana de parada obligatoria/desgaste/daños en carreras medias y largas.
 * - Guiar a la IA por el carril de boxes al límite de velocidad, detenerla en su cajón
 *   para cambio de neumáticos/reparaciones y reincorporarla sin estorbar al jugador.
 */

/**
 * Selecciona el siguiente compuesto de neumáticos para la parada de la IA.
 * @param {string} current - Compuesto actual ("soft", "medium", "hard", "wet").
 * @returns {string} Siguiente compuesto recomendado.
 */
function aiNextCompound(current) {
  const wetNow =
    (typeof WeatherSystem !== "undefined" && WeatherSystem.getWetness() > 0.35) ||
    (typeof GAME !== "undefined" && GAME && GAME.weather === "wet");
  if (wetNow) return "wet";
  if (current === "soft") return "medium";
  if (current === "medium") return "hard";
  return "medium";
}

/**
 * Gestiona la estrategia de parada en boxes, parada en cajón y salida segura de un coche IA.
 * @param {object} V - Estado físico del vehículo IA.
 * @param {number} slot - Índice de rival en parrilla.
 * @param {number} speed - Velocidad actual en m/s.
 * @param {number} targetD - Desplazamiento lateral deseado inicial.
 * @param {number} maxL - Límite lateral izquierdo de pista.
 * @param {number} maxR - Límite lateral derecho de pista.
 * @returns {{ targetD: number, aiSpeedCap: number, inPitGuidance: boolean, parked: boolean }}
 */
function aiPitGuidance(V, slot, speed, targetD, maxL, maxR) {
  let aiSpeedCap = 1e9;
  let inPitGuidance = false;

  const pit = typeof TRK !== "undefined" && TRK ? TRK.pit : null;
  const hasPit =
    typeof PitSystem !== "undefined" && pit && typeof pit.entryS === "number";
  if (!hasPit) return { targetD, aiSpeedCap, inPitGuidance, parked: false };

  const pitMinLaps = typeof _aiV === "function" ? _aiV("pitStratMinLaps", 4) : 4;
  if (
    (!V.aiPitMode || V.aiPitMode === "RACE") &&
    !V.aiDidRacePit &&
    typeof GAME !== "undefined" &&
    GAME &&
    GAME.totalLaps >= pitMinLaps
  ) {
    const lapFrac = typeof _aiV === "function" ? _aiV("pitStratLapFrac", 0.5) : 0.5;
    const wearLim = typeof _aiV === "function" ? _aiV("pitStratWearThreshold", 0.58) : 0.58;
    const entryMin = typeof _aiV === "function" ? _aiV("pitStratEntryMinM", 40.0) : 40.0;
    const entryMax = typeof _aiV === "function" ? _aiV("pitStratEntryMaxM", 260.0) : 260.0;
    const targetPitLap = Math.max(2, Math.floor(GAME.totalLaps * lapFrac) + (slot % 2));
    const avgWear =
      V.tyreWear && V.tyreWear.length === 4
        ? (V.tyreWear[0] + V.tyreWear[1] + V.tyreWear[2] + V.tyreWear[3]) * 0.25
        : 0;
    const dmg = V.damage;
    const needRepair =
      !!dmg &&
      ((dmg.front || 0) > 0.22 ||
        (dmg.rear || 0) > 0.22 ||
        (dmg.suspL || 0) > 0.2 ||
        (dmg.suspR || 0) > 0.2 ||
        (dmg.engine || 0) > 0.2);
    if ((V.laps || 0) >= targetPitLap || avgWear > wearLim || needRepair) {
      const dToEntry = PitSystem.circSignedDist(V.s, pit.entryS, TRK.L);
      if (dToEntry > entryMin && dToEntry < entryMax) {
        V.aiPitMode = "PIT_IN";
        V.aiRaceStop = true;
        V.aiRepairStop = needRepair;
        V.aiStopTimer = needRepair ? 5.8 : 3.2 + (slot % 4) * 0.3;
      }
    }
  }

  // Salida segura de boxes (PIT_OUT): respeta límite en carril y cede paso al jugador al reincorporarse
  if (V.aiPitMode === "PIT_OUT") {
    const pq = PitSystem.query(V.s, V.d, TRK);
    const side = pit.side < 0 ? -1 : 1;
    const wallD = pit.wallD || 15.5;
    const limMs = (pit.speedLimitKmh || 80) / 3.6;
    const stall = PitSystem.getRivalStall(slot, TRK, V);
    const dAfterExit = PitSystem.circSignedDist(pit.exitS, V.s, TRK.L);

    if (pq.inPitZone) {
      inPitGuidance = true;
      aiSpeedCap = limMs - 0.3;
      targetD = stall ? stall.laneD : side * (wallD + 3.0);
    } else if (pq.inCorridor) {
      inPitGuidance = true;
      aiSpeedCap = limMs + 16.0;
      const safeOuter = Math.max(wallD - 2.2, (pq.outerLimit || wallD + 10) - 2.0);
      targetD = side * Math.min(Math.abs(stall ? stall.laneD : wallD + 2.5), safeOuter);
    } else if (dAfterExit >= 0 && dAfterExit < 90) {
      // Comprobar si el jugador viene rápido por detrás para no cruzar delante suya
      const playerNear =
        typeof VEH !== "undefined" &&
        VEH &&
        VEH !== V &&
        (() => {
          const sGap = PitSystem.circSignedDist(VEH.s, V.s, TRK.L);
          return sGap > -12 && sGap < 60 && Math.hypot(VEH.vx || 0, VEH.vy || 0) > speed + 3;
        })();
      if (playerNear) {
        inPitGuidance = true;
        targetD = side * Math.max(2.5, (side < 0 ? maxL : maxR) - 1.5);
      } else if (dAfterExit > 25) {
        V.aiPitMode = "RACE";
        V.aiRaceStop = false;
        V.aiDidRacePit = true;
      }
    } else {
      V.aiPitMode = "RACE";
      V.aiRaceStop = false;
      V.aiDidRacePit = true;
    }
    return { targetD, aiSpeedCap, inPitGuidance, parked: false };
  }

  // Entrada a boxes (PIT_IN / COOLDOWN) y parada real en el cajón del equipo
  if (V.aiPitMode === "COOLDOWN" || V.aiPitMode === "PIT_IN") {
    const stall = PitSystem.getRivalStall(slot, TRK, V);
    if (V.aiPitMode === "COOLDOWN") {
      aiSpeedCap = 34.0;
      const doneExtra = (V.lapS || 0) - (V.cooldownStartLapS || 0) >= TRK.L * 0.65;
      const dToEntry = PitSystem.circSignedDist(V.s, pit.entryS, TRK.L);
      if (doneExtra && dToEntry <= 110 && dToEntry >= -40) {
        V.aiPitMode = "PIT_IN";
      }
    }
    if (V.aiPitMode === "PIT_IN" && stall) {
      inPitGuidance = true;
      const pq = PitSystem.query(V.s, V.d, TRK);
      const dToStall = PitSystem.circSignedDist(V.s, stall.s, TRK.L);
      const limMs = (pit.speedLimitKmh || 80) / 3.6;

      if (pq.inPitZone) {
        aiSpeedCap = limMs - 0.6;
        let teammateInBox = false;
        if (
          V.teamId &&
          typeof gridManagerInstance !== "undefined" &&
          gridManagerInstance &&
          Array.isArray(gridManagerInstance.rivals)
        ) {
          for (let r = 0; r < gridManagerInstance.rivals.length; r++) {
            const o = gridManagerInstance.rivals[r].veh;
            if (
              o &&
              o !== V &&
              o.teamId === V.teamId &&
              Math.abs(PitSystem.circSignedDist(o.s, stall.s, TRK.L)) < 6.5 &&
              Math.hypot(o.vx || 0, o.vy || 0) < 3.0
            ) {
              teammateInBox = true;
              break;
            }
          }
        }
        const stopTargetS = teammateInBox ? dToStall - 6.5 : dToStall;
        targetD = stopTargetS < 28 ? stall.d : stall.laneD;
        if (stopTargetS < 26) {
          aiSpeedCap = Math.max(0, Math.min(aiSpeedCap, Math.max(0, stopTargetS) * 0.55));
        }

        // Parada real en carrera (neumáticos + reparación)
        if (V.aiRaceStop && Math.abs(stopTargetS) < 4.0 && speed < 2.5) {
          V.aiStopTimer = (V.aiStopTimer || 3.5) - 1 / 60;
          aiSpeedCap = 0;
          if (V.aiStopTimer <= 0) {
            if (V.tyreWear) V.tyreWear.fill(0);
            V.tyreCompound = aiNextCompound(V.tyreCompound || "medium");
            V.pitStops = (V.pitStops || 0) + 1;
            if (V.aiRepairStop && V.damage) {
              V.damage.front = 0;
              V.damage.rear = 0;
              V.damage.suspL = 0;
              V.damage.suspR = 0;
              V.damage.engine = 0;
              if (Array.isArray(V.damage.zones)) V.damage.zones.fill(0);
            }
            V.aiRepairStop = false;
            V.aiStopTimer = 0;
            V.aiPitMode = "PIT_OUT";
            targetD = stall.laneD;
          }
        } else if (!V.aiRaceStop && stopTargetS <= 3.5 && stopTargetS >= -4.5 && speed < 2.2) {
          if (!teammateInBox) {
            V.aiPitMode = "PARKED";
            return { targetD, aiSpeedCap, inPitGuidance, parked: true };
          }
          aiSpeedCap = 0;
        }
      } else if (pq.inCorridor) {
        const wallD = pit.wallD || 15.5;
        const safeOuter = Math.max(wallD - 2.0, (pq.outerLimit || wallD) - 2.2);
        targetD = stall.side * Math.min(Math.abs(stall.laneD), safeOuter);
        aiSpeedCap = Math.min(26.0, limMs + 4.0);
      } else {
        targetD = stall.side < 0 ? -maxL - 2.0 : maxR + 2.0;
        aiSpeedCap = 28.0;
      }
    }
  }

  return { targetD, aiSpeedCap, inPitGuidance, parked: false };
}
