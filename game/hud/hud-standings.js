"use strict";
/*
 * game/hud/hud-standings.js
 * Clasificación en vivo (Leaderboard) y estado de sectores (morado / verde / amarillo).
 */

function _resolveSectorStatus(veh, bestSectors) {
  const out = [0, 0, 0];
  if (!veh || !veh.sectorTimes) return out;
  for (let s = 0; s < 3; s++) {
    const t = veh.sectorTimes[s];
    if (!(t > 0)) {
      out[s] = 0;
      continue;
    }
    if (bestSectors && t <= bestSectors[s] + 1e-4) {
      out[s] = 3; // Morado: récord de la sesión
    } else if (veh.sectorBest && veh.sectorBest[s] > 0 && t <= veh.sectorBest[s] + 1e-4) {
      out[s] = 2; // Verde: mejor personal
    } else {
      out[s] = veh.sectorStatus ? veh.sectorStatus[s] || 1 : 1; // Amarillo
    }
  }
  return out;
}

function hudDrawLeaderboard() {
  const H = HUD;
  if (!H.cp || !H.p) return;
  const r = H.L[3],
    W = H.cp.width,
    Hh = H.cp.height;
  const trk = typeof TRK !== "undefined" ? TRK : null;
  if (!trk) return;

  const bestSectors =
    typeof GAME !== "undefined" && GAME && Array.isArray(GAME.bestSectors)
      ? GAME.bestSectors
      : null;
  const curProg = typeof VEH !== "undefined" ? VEH.laps * trk.L + VEH.lapS : 0;
  const pCarName =
    typeof CAR !== "undefined" && CAR && (CAR.name || CAR.id)
      ? CAR.name || CAR.id
      : typeof CARS !== "undefined" && CARS.active && CARS.active.name
        ? CARS.active.name
        : "GT3";
  const pDriverName =
    typeof I18N !== "undefined" ? I18N.t("hud_player_name") || "TÚ" : "TÚ";
  const pBestLap = typeof LAP !== "undefined" && LAP[2] > 0 ? LAP[2] : -1;
  const pLastLap = typeof LAP !== "undefined" && LAP[1] > 0 ? LAP[1] : -1;
  const pSectorStatus =
    typeof VEH !== "undefined" ? _resolveSectorStatus(VEH, bestSectors) : [0, 0, 0];

  const GT3_TEAMS = [
    "Scuderia Corse",
    "Stuttgart Sport",
    "Silver Arrows",
    "Bavaria M Team",
    "Woking Racing",
    "Squadra Verde",
    "AMR Performance",
    "Sport Customer",
  ];
  const allCars = [
    {
      isPlayer: true,
      driverName: pDriverName,
      carName: pCarName,
      teamName: GT3_TEAMS[0],
      prog: curProg,
      curLap:
        typeof LAP !== "undefined" && LAP[3] === 1 && typeof VEH !== "undefined"
          ? Math.max(0, VEH.time - LAP[0])
          : 0,
      bestLap: pBestLap,
      lastLap: pLastLap,
      curSector: typeof VEH !== "undefined" ? VEH.curSector | 0 : 0,
      startedLine: typeof VEH !== "undefined" ? !!VEH.startedLine : false,
      dnf: typeof VEH !== "undefined" ? !!(VEH.beached || VEH.retired) : false,
      sectorStatus: pSectorStatus,
      col: "#ff5a36",
    },
  ];

  if (typeof GAME === "undefined" || GAME.rivalEnabled !== false) {
    if (
      typeof gridManagerInstance !== "undefined" &&
      gridManagerInstance.rivals &&
      gridManagerInstance.rivals.length
    ) {
      for (let i = 0; i < gridManagerInstance.rivals.length; i++) {
        const rCar = gridManagerInstance.rivals[i];
        if (rCar && rCar.veh) {
          const prog = rCar.veh.laps * trk.L + rCar.veh.lapS;
          allCars.push({
            isPlayer: false,
            driverName: rCar.driverName || rCar.name || `Rival #${i + 1}`,
            carName:
              rCar.carName ||
              (rCar.model && (rCar.model.name || rCar.model.id)) ||
              "GT3",
            teamName: rCar.teamName || GT3_TEAMS[Math.floor((i + 1) / 2) % GT3_TEAMS.length],
            prog,
            bestLap: rCar.bestLapTime > 0 ? rCar.bestLapTime : -1,
            lastLap: rCar.lastLapTime > 0 ? rCar.lastLapTime : -1,
            curSector: rCar.veh.curSector | 0,
            startedLine: !!rCar.veh.startedLine,
            dnf: !!(rCar.veh.beached || rCar.veh.retired),
            sectorStatus: _resolveSectorStatus(rCar.veh, bestSectors),
            col: rCar.col || "#facc15",
          });
        }
      }
    } else if (
      typeof VEH_RIVAL !== "undefined" &&
      typeof CARS !== "undefined" &&
      CARS.rival
    ) {
      const rCarObj = CARS.rival;
      const prog = VEH_RIVAL.laps * trk.L + VEH_RIVAL.lapS;
      allCars.push({
        isPlayer: false,
        driverName: "Rival #1",
        carName: rCarObj.name || rCarObj.id || "GT3",
        prog,
        bestLap: -1,
        lastLap: -1,
        curSector: VEH_RIVAL.curSector | 0,
        startedLine: !!VEH_RIVAL.startedLine,
        sectorStatus: _resolveSectorStatus(VEH_RIVAL, bestSectors),
        col: rCarObj.accent || "#38bdf8",
      });
    }
  }

  allCars.sort((a, b) => b.prog - a.prog);
  const totalLaps =
    typeof GAME !== "undefined" && GAME.sessionMode === "practice"
      ? null
      : typeof GAME !== "undefined" && GAME.totalLaps
        ? GAME.totalLaps
        : null;
  const sectorInfo =
    typeof VEH !== "undefined"
      ? {
          curSector: VEH.curSector | 0,
          startedLine: !!VEH.startedLine,
          liveTime:
            VEH.startedLine && VEH.sectorStartTime > 0
              ? Math.max(0, VEH.time - VEH.sectorStartTime)
              : -1,
          times: VEH.sectorTimes || [-1, -1, -1],
          status: pSectorStatus,
        }
      : null;

  if (typeof HudComponents !== "undefined" && HudComponents.LeaderboardTower) {
    HudComponents.LeaderboardTower.draw(H.p, r, Hh, W, allCars, totalLaps, sectorInfo);
  }
}
