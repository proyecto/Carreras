"use strict";
// ---- ui-finish.js
// Overlay de resultados al finalizar las vueltas de la carrera (Patrón Observer).
// Muestra la clasificación, tiempos y estrategia de neumáticos de la carrera.
// Permite volver a correr o regresar a la selección de coche y circuito.

const RACE_FINISH = {
  open: false,
  bound: false,
};

function rfFmtTime(sec) {
  if (!sec || !Number.isFinite(sec) || sec <= 0) return "-:--.--";
  const cs = Math.min(359999, Math.round(sec * 100));
  const m = (cs / 6000) | 0;
  const s = ((cs / 100) | 0) % 60;
  const c = cs % 100;
  return `${m}:${s < 10 ? "0" : ""}${s}.${c < 10 ? "0" : ""}${c}`;
}

function rfFmtGap(diff) {
  if (!Number.isFinite(diff) || diff <= 0.005) return "";
  if (diff < 60) return `+${diff.toFixed(2)} s`;
  return `+${rfFmtTime(diff)}`;
}

function rfBuildStrategy() {
  const veh = typeof VEH !== "undefined" ? VEH : null;
  const rawStints =
    veh && Array.isArray(veh.tyreStints) ? veh.tyreStints : [];
  const stints = rawStints.length
    ? rawStints
    : [{ compound: (veh && veh.tyreCompound) || "medium" }];
  const compoundParts =
    typeof GarageSetup !== "undefined" &&
    GarageSetup.parts &&
    Array.isArray(GarageSetup.parts.tyre)
      ? GarageSetup.parts.tyre
      : [];
  const compounds = stints
    .map((stint) => {
      const id = stint && stint.compound;
      if (!id) return null;
      const part = compoundParts.find((item) => item.id === id);
      return part ? part.short || part.name : String(id).toUpperCase();
    })
    .filter(Boolean)
    .join(" → ");
  const tyreWear = veh && veh.tyreWear;
  let averageWear = 0;
  if (tyreWear && tyreWear.length === 4) {
    for (let i = 0; i < 4; i++) {
      const wear = Number.isFinite(tyreWear[i]) ? tyreWear[i] : 0;
      averageWear += Math.max(0, Math.min(1, wear));
    }
    averageWear = Math.round((averageWear / 4) * 100);
  }
  return {
    compounds: compounds || "Sin datos",
    pitStops: veh && Number.isFinite(veh.pitStops) ? veh.pitStops : 0,
    averageWear: `${averageWear}%`,
  };
}

function rfBuildResults(payload) {
  const trk = typeof TRK !== "undefined" ? TRK : null;
  const trkL = trk && trk.L > 0 ? trk.L : 5000;
  const totalLaps =
    (payload && payload.totalLaps) ||
    (typeof GAME !== "undefined" && GAME.totalLaps) ||
    3;
  const raceDist = totalLaps * trkL;

  const pTime =
    (payload && payload.time > 0 && payload.time) ||
    (typeof VEH !== "undefined" ? VEH.time : 0);
  const pBest =
    (payload && payload.bestLap > 0 && payload.bestLap) ||
    (typeof LAP !== "undefined" && LAP[2] > 0
      ? LAP[2]
      : typeof LAP !== "undefined" && LAP[1] > 0
        ? LAP[1]
        : -1);
  const pCarName =
    typeof CARS !== "undefined" && CARS.active && CARS.active.name
      ? CARS.active.name
      : "GT3";
  const pDriver =
    typeof I18N !== "undefined" ? I18N.t("hud_player_name") || "TÚ" : "TÚ";

  const playerDnf = !!(payload && payload.playerDnf);
  const playerLaps =
    payload && Number.isFinite(payload.playerLaps)
      ? payload.playerLaps
      : typeof VEH !== "undefined"
        ? VEH.laps || 0
        : 0;
  const playerProg =
    playerDnf && payload && Number.isFinite(payload.playerProg)
      ? payload.playerProg
      : playerDnf
        ? playerLaps * trkL + (typeof VEH !== "undefined" ? Math.max(0, VEH.lapS || 0) : 0)
        : raceDist;

  const rows = [
    {
      isPlayer: true,
      driverName: pDriver,
      teamName: (typeof VEH !== "undefined" && VEH && VEH.teamName) || pCarName,
      carName: pCarName,
      finished: !playerDnf,
      dnf: playerDnf,
      dnfReason: (payload && payload.dnfReason) || "",
      lapsCompleted: playerLaps,
      totalTime: pTime,
      bestLap: pBest,
      prog: playerProg,
      estimated: false,
      col: "#ff5a36",
    },
  ];

  if (typeof GAME === "undefined" || GAME.rivalEnabled !== false) {
    if (
      typeof gridManagerInstance !== "undefined" &&
      Array.isArray(gridManagerInstance.rivals) &&
      gridManagerInstance.rivals.length
    ) {
      for (let i = 0; i < gridManagerInstance.rivals.length; i++) {
        const r = gridManagerInstance.rivals[i];
        if (!r || !r.veh) continue;
        const laps = r.veh.laps || 0;
        const prog = laps * trkL + Math.max(0, r.veh.lapS || 0);
        const isDnf = !!(r.veh.beached || r.veh.retired);
        const finished = !isDnf && (r.finishTime > 0 || laps >= totalLaps);
        let totalTime = r.finishTime > 0 ? r.finishTime : -1;
        let estimated = false;
        if (!isDnf && !finished) {
          const rStart =
            typeof r.raceStartTime === "number" && r.raceStartTime >= 0
              ? r.raceStartTime
              : typeof GAME !== "undefined" && GAME.raceStartTime
                ? GAME.raceStartTime
                : 0;
          const elapsed = Math.max(1, (r.veh.time || pTime) - rStart);
          const fallbackSpd = 46 + ((r.skill || r.pace || 0.92) - 0.85) * 30 + ((i * 7) % 5) * 0.45;
          const avgSpd =
            prog > 250 && elapsed > 4
              ? Math.max(24, Math.min(85, prog / elapsed))
              : Math.max(30, fallbackSpd);
          const rem = Math.max(0, raceDist - prog);
          totalTime = elapsed + rem / avgSpd;
          estimated = true;
        } else if (!isDnf && totalTime <= 0) {
          const rStart =
            typeof r.raceStartTime === "number" && r.raceStartTime >= 0
              ? r.raceStartTime
              : typeof GAME !== "undefined" && GAME.raceStartTime
                ? GAME.raceStartTime
                : 0;
          totalTime = Math.max(0.01, (r.veh.time || pTime) - rStart);
        }
        rows.push({
          isPlayer: false,
          driverName: r.driverName || r.name || `Rival #${i + 1}`,
          teamName:
            (r.veh && r.veh.teamName) ||
            (r.driver && r.driver.teamName) ||
            r.carName ||
            "GT3",
          carName:
            r.carName ||
            (r.model && (r.model.name || r.model.id)) ||
            "GT3",
          finished: !isDnf,
          dnf: isDnf,
          lapsCompleted: laps,
          totalTime,
          bestLap: r.bestLapTime > 0 ? r.bestLapTime : -1,
          prog,
          estimated,
          col: r.col || "#38bdf8",
        });
      }
    } else if (
      typeof VEH_RIVAL !== "undefined" &&
      typeof CARS !== "undefined" &&
      CARS.rival
    ) {
      const laps = VEH_RIVAL.laps || 0;
      const prog = VEH_RIVAL.lapS > 0 ? VEH_RIVAL.lapS : laps * trkL;
      const finished = laps >= totalLaps;
      const elapsed = Math.max(1, VEH_RIVAL.time || pTime);
      const avgSpd = Math.max(18, prog / elapsed);
      const totalTime = finished
        ? elapsed
        : elapsed + Math.max(0, raceDist - prog) / avgSpd;
      rows.push({
        isPlayer: false,
        driverName: "Rival #1",
        carName: CARS.rival.name || CARS.rival.id || "GT3",
        finished,
        totalTime,
        bestLap: -1,
        prog,
        estimated: !finished,
        col: CARS.rival.accent || "#38bdf8",
      });
    }
  }

  // Clasificación FIA: primero los que completaron la carrera (real o simulada) por menor tiempo;
  // después los abandonos (DNF) ordenados por mayor distancia recorrida antes de retirarse.
  rows.sort((a, b) => {
    if (!!a.dnf !== !!b.dnf) return a.dnf ? 1 : -1;
    if (!a.dnf) {
      if (a.finished && b.finished) return a.totalTime - b.totalTime;
      if (a.finished !== b.finished) return a.finished ? -1 : 1;
      return b.prog - a.prog;
    }
    return b.prog - a.prog;
  });

  return { rows, totalLaps, playerDnf, dnfReason: (payload && payload.dnfReason) || "" };
}

function uiShowRaceFinish(payload) {
  const el = $("race-finish");
  if (!el || RACE_FINISH.open) return;
  RACE_FINISH.open = true;

  // Congelar simulación, silenciar motor y ocultar HUD durante la tabla de resultados
  if (typeof GS !== "undefined") GS.frozen = true;
  if (typeof sndRun === "function") sndRun(false);
  if (typeof hudShow === "function") hudShow(false);
  if (typeof UI !== "undefined" && UI.el) UI.el.style.display = "none";

  const { rows, totalLaps, playerDnf, dnfReason } = rfBuildResults(payload);
  const strategy = rfBuildStrategy();
  const playerIdx = Math.max(
    0,
    rows.findIndex((r) => r.isPlayer),
  );
  const pos = playerIdx + 1;
  const totalCars = rows.length;
  const leaderTime = rows[0] && !rows[0].dnf ? rows[0].totalTime : 0;

  let fastestLap = Infinity;
  for (const r of rows) {
    if (r.bestLap > 0 && r.bestLap < fastestLap) fastestLap = r.bestLap;
  }

  const trkName =
    typeof TRACKS !== "undefined" && TRACKS.active && TRACKS.active.name
      ? TRACKS.active.name
      : typeof TRK !== "undefined" && TRK && TRK.name
        ? TRK.name
        : "Circuito";

  const kickerEl = $("rf-kicker");
  if (kickerEl) {
    kickerEl.textContent = playerDnf
      ? "⛔ Abandono (DNF) · La carrera ha terminado para ti"
      : "🏁 Carrera finalizada";
  }

  const subEl = $("rf-subtitle");
  if (subEl) {
    const baseSub = `${trkName} · ${totalLaps} ${totalLaps === 1 ? "vuelta" : "vueltas"}`;
    subEl.textContent = playerDnf
      ? `${baseSub} · ${dnfReason || "Abandono"} (Resultados simulados)`
      : baseSub;
  }

  const posEl = $("rf-pos-badge");
  const headlineEl = $("rf-headline");
  if (posEl) {
    posEl.textContent = `P${pos}`;
    posEl.className =
      "rf-pos-badge" +
      (playerDnf
        ? " is-dnf"
        : pos === 1
          ? " is-gold"
          : pos === 2
            ? " is-silver"
            : pos === 3
              ? " is-bronze"
              : "");
  }
  if (headlineEl) {
    if (playerDnf) {
      headlineEl.textContent = `Abandono (DNF) · Has quedado ${pos}º de ${totalCars}`;
    } else if (pos === 1) {
      headlineEl.textContent = "¡Victoria! Has terminado 1º";
    } else if (pos <= 3) {
      headlineEl.textContent = `¡Podio! Has terminado ${pos}º de ${totalCars}`;
    } else {
      headlineEl.textContent = `Has terminado ${pos}º de ${totalCars}`;
    }
  }

  const pRow = rows[playerIdx];
  const pGlobalEl = $("rf-player-global");
  const pBestEl = $("rf-player-best");
  if (pGlobalEl && pRow) {
    pGlobalEl.textContent = pRow.dnf
      ? `DNF (V.${Math.min(totalLaps, (pRow.lapsCompleted || 0) + 1)}/${totalLaps})`
      : rfFmtTime(pRow.totalTime);
  }
  if (pBestEl && pRow) pBestEl.textContent = rfFmtTime(pRow.bestLap);
  const compoundsEl = $("rf-tyre-compounds");
  const pitStopsEl = $("rf-pit-stops");
  const wearEl = $("rf-tyre-wear");
  if (compoundsEl) {
    compoundsEl.textContent = strategy.compounds;
    compoundsEl.title = strategy.compounds;
  }
  if (pitStopsEl) pitStopsEl.textContent = String(strategy.pitStops);
  if (wearEl) wearEl.textContent = strategy.averageWear;

  const tbody = $("rf-tbody");
  if (tbody) {
    tbody.innerHTML = "";
    rows.forEach((r, idx) => {
      const tr = document.createElement("tr");
      if (r.isPlayer) tr.className = "is-player";

      const gapStr = r.dnf
        ? `V.${Math.min(totalLaps, (r.lapsCompleted || 0) + 1)}/${totalLaps}`
        : idx > 0
          ? rfFmtGap(r.totalTime - leaderTime)
          : "";
      const timeStr = r.dnf ? "DNF" : (r.estimated ? "~" : "") + rfFmtTime(r.totalTime);
      const isFastest =
        r.bestLap > 0 && Math.abs(r.bestLap - fastestLap) < 0.005;

      tr.innerHTML = `
        <td class="rf-col-pos ${r.dnf ? "" : idx === 0 ? "p1" : idx === 1 ? "p2" : idx === 2 ? "p3" : ""}"${r.dnf ? ' style="color:#ef4444"' : ""}>P${idx + 1}</td>
        <td class="rf-col-driver">
          <span class="rf-dot" style="background:${r.col}"></span>
          <div class="rf-driver-stack">
            <span class="rf-driver-name">${r.driverName}</span>
            <span class="rf-car-name">${r.carName}</span>
          </div>
        </td>
        <td class="rf-col-time">
          <span class="rf-time-main">${timeStr}</span>
          ${gapStr ? `<span class="rf-time-gap">${gapStr}</span>` : ""}
        </td>
        <td class="rf-col-best ${isFastest ? "is-fastest" : ""}">${rfFmtTime(r.bestLap)}</td>
      `;
      tbody.appendChild(tr);
    });
  }

  el.style.display = "flex";
  if (typeof ChampionshipManager !== "undefined" && ChampionshipManager.isActive()) {
    const cState = ChampionshipManager.recordRaceResults(rows);
    const champBtn = $("rf-btn-championship");
    if (champBtn && cState) {
      champBtn.style.display = "";
      champBtn.textContent =
        cState.phase === "finished"
          ? "🏆 Podio Final de Temporada"
          : `🏆 Siguiente Ronda (${cState.currentRound + 1}/${cState.rounds.length}) →`;
      champBtn.onclick = () => {
        if (cState.phase === "finished") ChampionshipManager.openModal();
        else ChampionshipManager.launchCurrentRound();
      };
    }
  }
  const btn = $("rf-btn-finish");
  if (btn) btn.focus();
}

function uiCloseRaceFinish(action) {
  const el = $("race-finish");
  if (el) el.style.display = "none";
  RACE_FINISH.open = false;

  const rs =
    typeof raceDirectorInstance !== "undefined"
      ? raceDirectorInstance
      : typeof RACE_START !== "undefined"
        ? RACE_START
        : null;
  if (rs && typeof RaceState !== "undefined") {
    rs.state = RaceState.IDLE;
    rs.active = false;
  }

  if (action === "restart") {
    if (typeof uiDrive === "function") uiDrive();
    return;
  }

  // Volver a la pantalla principal de selección de coche y circuito
  if (typeof GS !== "undefined") GS.frozen = true;
  if (typeof uiSet === "function" && typeof ST !== "undefined") {
    uiSet(ST.INICIO);
  }
}

function uiInitRaceFinish() {
  if (RACE_FINISH.bound) return;
  RACE_FINISH.bound = true;
  if (typeof Patterns !== "undefined" && Patterns.EventBusSingleton) {
    Patterns.EventBusSingleton.on("race:finished", (payload) => {
      uiShowRaceFinish(payload);
    });
  }
}

if (typeof window !== "undefined") {
  uiInitRaceFinish();
}
