"use strict";

// Gestiona la guía de boxes y el aparcamiento de los vehículos controlados por IA.
function aiPitGuidance(V, slot, speed, targetD, maxL, maxR) {
  let aiSpeedCap = 1e9;
  let inPitGuidance = false;

  // Estrategia de parada en boxes por desgaste/ventana de carrera (parámetros desde config/game/ai.json)
  const pitMinLaps = typeof _aiV === "function" ? _aiV("pitStratMinLaps", 5) : 5;
  if (
    !V.aiPitMode &&
    !V.aiDidRacePit &&
    typeof GAME !== "undefined" &&
    GAME &&
    GAME.totalLaps >= pitMinLaps &&
    typeof PitSystem !== "undefined" &&
    TRK.pit &&
    typeof TRK.pit.entryS === "number"
  ) {
    const lapFrac = typeof _aiV === "function" ? _aiV("pitStratLapFrac", 0.52) : 0.52;
    const wearLim = typeof _aiV === "function" ? _aiV("pitStratWearThreshold", 0.62) : 0.62;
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
      const dToEntry = PitSystem.circSignedDist(V.s, TRK.pit.entryS, TRK.L);
      if (dToEntry > entryMin && dToEntry < entryMax) {
        V.aiPitMode = needRepair ? "PIT_IN" : "PASS_THROUGH";
        V.aiStratPit = true;
        if (needRepair) V.aiRepairStop = true;
      }
    }
  }
  if (V.aiStratPit && V.aiPitMode === "PASS_THROUGH" && typeof PitSystem !== "undefined" && TRK.pit) {
    const exitMin = typeof _aiV === "function" ? _aiV("pitStratExitMinM", 15.0) : 15.0;
    const exitMax = typeof _aiV === "function" ? _aiV("pitStratExitMaxM", 220.0) : 220.0;
    const pqCheck = PitSystem.query(V.s, V.d, TRK);
    const dAfterExit = PitSystem.circSignedDist(TRK.pit.exitS, V.s, TRK.L);
    if (!pqCheck.inCorridor && dAfterExit > exitMin && dAfterExit < exitMax) {
      V.aiPitMode = null;
      V.aiStratPit = false;
      V.aiDidRacePit = true;
      if (V.tyreWear) V.tyreWear.fill(0);
    }
  }

  // Pass-through: recorrer el carril rápido al límite de boxes sin detenerse.
  if (
    V.aiPitMode === "PASS_THROUGH" &&
    typeof PitSystem !== "undefined" &&
    TRK.pit &&
    typeof TRK.pit.entryS === "number"
  ) {
    const pit = TRK.pit;
    const pq = PitSystem.query(V.s, V.d, TRK);
    const dToEntry = PitSystem.circSignedDist(V.s, pit.entryS, TRK.L);
    const dToLane0 = PitSystem.circSignedDist(V.s, pit.laneS0, TRK.L);
    const dFromLane1 = PitSystem.circSignedDist(pit.laneS1, V.s, TRK.L);
    const side = pit.side < 0 ? -1 : 1;
    const wallD = pit.wallD || 15.5;
    const limMs = (pit.speedLimitKmh || 80) / 3.6;
    const desiredFastAbsD = wallD + 2.8 + (slot % 3) * 1.45;

    if (pq.inPitZone) {
      inPitGuidance = true;
      aiSpeedCap = limMs - 0.3;
      const safeOuter = Math.max(wallD + 2.2, (pq.outerLimit || wallD + 12) - 2.0);
      targetD = side * Math.min(desiredFastAbsD, safeOuter);
    } else if (pq.inCorridor) {
      inPitGuidance = true;
      if (dFromLane1 >= 0) {
        aiSpeedCap = limMs + 14.0;
        const exitSafeAbsD = Math.max(
          wallD - 2.5,
          Math.min(desiredFastAbsD, (pq.outerLimit || wallD + 12) - 2.2),
        );
        targetD = side * exitSafeAbsD;
      } else {
        const safeOuter = Math.max(wallD - 2.0, (pq.outerLimit || wallD) - 2.2);
        const entryTargetAbsD =
          dToLane0 < 55
            ? Math.min(desiredFastAbsD, safeOuter)
            : Math.min(wallD + 1.8, safeOuter);
        targetD = side * entryTargetAbsD;
        aiSpeedCap = Math.max(
          limMs,
          Math.min(limMs + 18.0, limMs + Math.max(0, dToLane0 - 8) * 0.22),
        );
      }
    } else if (dToEntry <= 220 && dToEntry >= -20) {
      inPitGuidance = true;
      targetD = side * (wallD - 2.4);
      aiSpeedCap = Math.max(
        limMs + 8.0,
        Math.min(58.0, limMs + 6.0 + Math.max(0, dToEntry) * 0.16),
      );
    }

    if (
      inPitGuidance &&
      typeof gridManagerInstance !== "undefined" &&
      gridManagerInstance &&
      Array.isArray(gridManagerInstance.rivals)
    ) {
      let minPitGap = 1e9;
      let leadPitSpd = 1e9;
      const checkPitLead = (o) => {
        if (!o || o === V || o.aiPitMode === "PARKED") return;
        const sDiff = PitSystem.circSignedDist(V.s, o.s, TRK.L);
        if (sDiff > 1.5 && sDiff < 24.0 && Math.abs(o.d - V.d) < 2.2) {
          if (sDiff < minPitGap) {
            minPitGap = sDiff;
            leadPitSpd = Math.hypot(o.vx || 0, o.vy || 0);
          }
        }
      };
      if (typeof VEH !== "undefined") checkPitLead(VEH);
      for (let r = 0; r < gridManagerInstance.rivals.length; r++) {
        checkPitLead(gridManagerInstance.rivals[r].veh);
      }
      if (minPitGap < 14.0) {
        const safeFollow = Math.max(
          6.0,
          leadPitSpd - Math.max(0, (7.5 - minPitGap) * 1.4),
        );
        aiSpeedCap = Math.min(aiSpeedCap, safeFollow);
      }
    }
  }

  // Tras la carrera, completar una vuelta y aparcar en el box del equipo.
  if (
    (V.aiPitMode === "COOLDOWN" || V.aiPitMode === "PIT_IN") &&
    typeof PitSystem !== "undefined" &&
    TRK.pit &&
    typeof TRK.pit.entryS === "number"
  ) {
    const pit = TRK.pit;
    const stall = PitSystem.getRivalStall(slot, TRK, V);
    if (V.aiPitMode === "COOLDOWN") {
      aiSpeedCap = 34.0;
      const doneExtra =
        (V.lapS || 0) - (V.cooldownStartLapS || 0) >= TRK.L * 0.65;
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
          aiSpeedCap = Math.max(
            0,
            Math.min(aiSpeedCap, Math.max(0, stopTargetS) * 0.55),
          );
        }
        // Si entró en boxes para reparar daño en carrera, repara en su cajón y vuelve a pista
        if (V.aiRepairStop && Math.abs(stopTargetS) < 3.5 && Math.hypot(V.vx || 0, V.vy || 0) < 2.5) {
          V.aiRepairTimer = (V.aiRepairTimer || 4.5) - 1 / 60;
          aiSpeedCap = 0;
          if (V.aiRepairTimer <= 0) {
            if (V.damage) {
              V.damage.front = 0;
              V.damage.rear = 0;
              V.damage.suspL = 0;
              V.damage.suspR = 0;
              V.damage.engine = 0;
              V.damage.zones = [0, 0, 0, 0, 0, 0];
            }
            if (V.tyreWear) V.tyreWear.fill(0);
            V.aiRepairStop = false;
            V.aiRepairTimer = 0;
            V.aiStratPit = false;
            V.aiPitMode = "RACE";
            targetD = stall.laneD;
          }
        }
        if (!V.aiRepairStop && stopTargetS <= 3.5 && stopTargetS >= -4.5 && speed < 2.2) {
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
