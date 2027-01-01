"use strict";
/**
 * game/championship-manager.js
 * Modo Campeonato (Season / GT World Challenge) con rondas encadenadas y puntuación FIA.
 *
 * Responsabilidad Única (SRP):
 * - Gestionar el calendario de temporada sobre todos los circuitos activos (Clasificación -> Carrera).
 * - Calcular y persistir en localStorage la clasificación de pilotos y escuderías (FIA 25-18-15-12-10-8-6-4-2-1).
 * - Proveer la interfaz modal de temporada (lanzador, progreso de rondas, tablas y podio final de temporada).
 */

const ChampionshipManager = (() => {
  const STORAGE_KEY = "carreras_gtwc_season_v1";
  const FIA_POINTS = Object.freeze([25, 18, 15, 12, 10, 8, 6, 4, 2, 1]);
  let _modal = null;

  /**
   * Lee el estado de temporada guardado en localStorage.
   * @returns {object|null} Estado de temporada o null si no existe.
   */
  function loadState() {
    if (typeof localStorage === "undefined") return null;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && Array.isArray(parsed.rounds) ? parsed : null;
    } catch {
      return null;
    }
  }

  /**
   * Persiste el estado de temporada en localStorage.
   * @param {object|null} state - Estado a guardar (null para borrar).
   * @returns {void}
   */
  function saveState(state) {
    if (typeof localStorage === "undefined") return;
    try {
      if (!state) localStorage.removeItem(STORAGE_KEY);
      else localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      globalThis.Logger?.warn("[ChampionshipManager] Error guardando temporada:", err);
    }
  }

  /**
   * Indica si hay una sesión de campeonato activa en curso.
   * @returns {boolean} True si hay campeonato activo.
   */
  function isActive() {
    const st = loadState();
    if (!st || !st.active) return false;
    if (typeof location !== "undefined" && location.search) {
      const p = new URLSearchParams(location.search);
      if (p.get("championship") === "1") return true;
    }
    return !!st.inProgress;
  }

  /**
   * Obtiene el calendario ordenado de circuitos activos para la temporada.
   * @param {Array<object>} [tracksOverride] - Lista opcional de circuitos.
   * @returns {Array<{id: string, name: string}>} Lista de rondas del campeonato.
   */
  function buildCalendar(tracksOverride) {
    const src =
      Array.isArray(tracksOverride) && tracksOverride.length
        ? tracksOverride
        : typeof TRACKS !== "undefined" && Array.isArray(TRACKS.list)
          ? TRACKS.list
          : [];
    const rounds = [];
    for (let i = 0; i < src.length; i++) {
      const t = src[i];
      if (!t || !t.id) continue;
      rounds.push({
        trackId: t.id,
        trackName: t.name || t.id,
        completed: false,
        winner: null,
        playerPos: null,
        playerPoints: 0,
      });
    }
    return rounds;
  }

  /**
   * Inicia una nueva temporada GT World Challenge con el coche seleccionado.
   * @param {object} [opts] - Opciones de temporada (carId, tracks, lapsPerRace, rivalCount).
   * @returns {object} Estado inicial de la temporada.
   */
  function startNewSeason(opts = {}) {
    const carId =
      opts.carId ||
      (typeof UI !== "undefined" && UI.selCar) ||
      (typeof CARS !== "undefined" && CARS.active && CARS.active.id) ||
      "mercedes_amg_gt3_evo";
    const rounds = buildCalendar(opts.tracks);
    const state = {
      active: true,
      inProgress: true,
      seasonName: opts.seasonName || "GT World Challenge",
      carId,
      lapsPerRace: Math.max(2, Number(opts.lapsPerRace) || 3),
      rivalCount: Math.max(3, Number(opts.rivalCount) || 7),
      currentRound: 0,
      phase: "quali",
      rounds,
      driverStandings: {},
      teamStandings: {},
      startedAt: Date.now(),
    };
    saveState(state);
    return state;
  }

  /**
   * Devuelve los puntos FIA correspondientes a una posición (1-indexada).
   * @param {number} position - Posición final (1..N).
   * @param {boolean} [isDnf=false] - True si el piloto abandonó (0 puntos).
   * @returns {number} Puntos otorgados.
   */
  function pointsForPosition(position, isDnf = false) {
    if (isDnf || !Number.isFinite(position) || position < 1) return 0;
    const idx = Math.floor(position) - 1;
    return idx >= 0 && idx < FIA_POINTS.length ? FIA_POINTS[idx] : 0;
  }

  /**
   * Registra los resultados de una carrera en la ronda actual del campeonato.
   * @param {Array<object>} rows - Filas ordenadas de clasificación final de carrera.
   * @returns {object|null} Estado actualizado del campeonato o null si no está activo.
   */
  function recordRaceResults(rows) {
    const st = loadState();
    if (!st || !st.active || !Array.isArray(rows) || !rows.length) return null;
    const rIdx = Math.max(0, Math.min(st.rounds.length - 1, st.currentRound || 0));
    const round = st.rounds[rIdx];
    if (!round || round.completed) return st;

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const pos = i + 1;
      const pts = pointsForPosition(pos, !!r.dnf);
      const dName = r.driverName || (r.isPlayer ? "TÚ" : `Piloto #${pos}`);
      const teamName = r.teamName || r.carName || "GT3 Customer Team";

      if (!st.driverStandings[dName]) {
        st.driverStandings[dName] = {
          name: dName,
          team: teamName,
          carName: r.carName || "GT3",
          color: r.col || (r.isPlayer ? "#ff5a36" : "#60a5fa"),
          isPlayer: !!r.isPlayer,
          points: 0,
          wins: 0,
          podiums: 0,
          races: 0,
        };
      }
      const ds = st.driverStandings[dName];
      ds.points += pts;
      ds.races += 1;
      if (!r.dnf && pos === 1) ds.wins += 1;
      if (!r.dnf && pos <= 3) ds.podiums += 1;

      if (!st.teamStandings[teamName]) {
        st.teamStandings[teamName] = {
          team: teamName,
          color: r.col || "#60a5fa",
          points: 0,
          wins: 0,
          podiums: 0,
        };
      }
      const ts = st.teamStandings[teamName];
      ts.points += pts;
      if (!r.dnf && pos === 1) ts.wins += 1;
      if (!r.dnf && pos <= 3) ts.podiums += 1;

      if (r.isPlayer) {
        round.playerPos = pos;
        round.playerPoints = pts;
      }
    }

    round.completed = true;
    round.winner = rows[0] ? rows[0].driverName : null;

    if (rIdx + 1 < st.rounds.length) {
      st.currentRound = rIdx + 1;
      st.phase = "quali";
    } else {
      st.phase = "finished";
      st.inProgress = false;
    }

    saveState(st);
    return st;
  }

  /**
   * Devuelve la clasificación de pilotos ordenada por puntos, victorias y podios.
   * @param {object} [state] - Estado opcional (lee localStorage si se omite).
   * @returns {Array<object>} Clasificación ordenada de pilotos.
   */
  function getDriverStandings(state) {
    const st = state || loadState();
    if (!st || !st.driverStandings) return [];
    return Object.values(st.driverStandings).sort(
      (a, b) => b.points - a.points || b.wins - a.wins || b.podiums - a.podiums,
    );
  }

  /**
   * Devuelve la clasificación de escuderías ordenada por puntos y victorias.
   * @param {object} [state] - Estado opcional.
   * @returns {Array<object>} Clasificación ordenada de escuderías.
   */
  function getTeamStandings(state) {
    const st = state || loadState();
    if (!st || !st.teamStandings) return [];
    return Object.values(st.teamStandings).sort(
      (a, b) => b.points - a.points || b.wins - a.wins || b.podiums - a.podiums,
    );
  }

  /**
   * Lanza la ronda actual del campeonato en el navegador (Clasificación -> Carrera).
   * @returns {void}
   */
  function launchCurrentRound() {
    const st = loadState();
    if (!st || !st.rounds.length) return;
    if (st.phase === "finished") {
      openModal();
      return;
    }
    const round = st.rounds[st.currentRound || 0];
    if (!round) return;
    st.inProgress = true;
    saveState(st);
    if (typeof location === "undefined") return;
    const p = new URLSearchParams();
    p.set("championship", "1");
    p.set("session", st.phase || "quali");
    p.set("track", round.trackId);
    p.set("car", st.carId);
    p.set("laps", String(st.lapsPerRace || 3));
    p.set("rival", "1");
    p.set("rivals", String(st.rivalCount || 7));
    p.set("play", "1");
    location.search = "?" + p.toString();
  }

  /**
   * Garantiza que el modal del campeonato existe en el DOM.
   * @returns {HTMLElement|null} Elemento raíz del modal.
   */
  function _ensureModal() {
    if (_modal || typeof document === "undefined" || !document.body) return _modal;
    const style = document.createElement("style");
    style.textContent = `
      #champ-modal { position:fixed; inset:0; z-index:45; display:none; align-items:center; justify-content:center; background:rgba(4,8,18,0.86); backdrop-filter:blur(8px); font-family:system-ui,-apple-system,sans-serif; color:#f1f5f9; }
      #champ-modal.is-open { display:flex; }
      .cm-card { width:min(880px,94vw); max-height:90vh; overflow:auto; background:linear-gradient(160deg,#0f172a,#111827); border:1px solid rgba(250,204,21,0.35); border-radius:16px; padding:22px 24px; box-shadow:0 24px 60px rgba(0,0,0,0.65); }
      .cm-head { display:flex; justify-content:space-between; align-items:center; gap:12px; margin-bottom:14px; }
      .cm-title { margin:0; font-size:21px; font-weight:800; letter-spacing:0.02em; }
      .cm-sub { margin:4px 0 0; font-size:12.5px; color:#94a3b8; }
      .cm-close { background:rgba(148,163,184,0.16); color:#f8fafc; border:0; border-radius:8px; width:34px; height:34px; font-size:16px; cursor:pointer; }
      .cm-podium { display:grid; grid-template-columns:1fr 1.15fr 1fr; gap:12px; margin:16px 0; align-items:end; }
      .cm-step { text-align:center; padding:14px 10px; border-radius:12px; background:rgba(30,41,59,0.85); border:1px solid rgba(148,163,184,0.25); }
      .cm-step.p1 { border-color:#facc15; background:linear-gradient(180deg,rgba(250,204,21,0.22),rgba(30,41,59,0.9)); padding:20px 10px; }
      .cm-step.p2 { border-color:#cbd5e1; }
      .cm-step.p3 { border-color:#d97706; }
      .cm-rounds { display:flex; flex-wrap:wrap; gap:6px; margin:10px 0 16px; }
      .cm-round { font-size:11.5px; padding:4px 9px; border-radius:999px; background:rgba(30,41,59,0.9); border:1px solid rgba(148,163,184,0.25); }
      .cm-round.is-done { border-color:#22c55e; color:#86efac; }
      .cm-round.is-cur { border-color:#facc15; color:#fde047; font-weight:700; }
      .cm-grid { display:grid; grid-template-columns:1.2fr 1fr; gap:16px; }
      @media (max-width:720px) { .cm-grid { grid-template-columns:1fr; } }
      .cm-tbl { width:100%; border-collapse:collapse; font-size:12.5px; }
      .cm-tbl th,.cm-tbl td { padding:6px 8px; border-bottom:1px solid rgba(148,163,184,0.14); text-align:left; }
      .cm-tbl th { color:#94a3b8; font-weight:700; font-size:11px; text-transform:uppercase; }
      .cm-tbl tr.is-player td { background:rgba(255,90,54,0.14); font-weight:700; }
      .cm-actions { display:flex; justify-content:flex-end; gap:10px; margin-top:18px; flex-wrap:wrap; }
      .cm-btn { padding:9px 15px; border-radius:9px; border:1px solid rgba(148,163,184,0.3); background:rgba(30,41,59,0.9); color:#f8fafc; font-weight:700; cursor:pointer; }
      .cm-btn-pri { background:linear-gradient(135deg,#eab308,#f59e0b); color:#0f172a; border:0; }
    `;
    document.head.appendChild(style);
    _modal = document.createElement("div");
    _modal.id = "champ-modal";
    _modal.setAttribute("role", "dialog");
    _modal.setAttribute("aria-modal", "true");
    document.body.appendChild(_modal);
    return _modal;
  }

  /**
   * Abre el modal interactivo de Campeonato (lanzador, tablas FIA o podio final).
   * @returns {void}
   */
  function openModal() {
    const el = _ensureModal();
    if (!el) return;
    const st = loadState();
    const drivers = getDriverStandings(st);
    const teams = getTeamStandings(st);

    let bodyHtml = "";
    if (!st || !st.rounds.length) {
      const cal = buildCalendar();
      bodyHtml = `
        <p class="cm-sub">Temporada encadenada por todos los circuitos activos (Clasificación → Carrera en cada ronda) con puntuación oficial FIA (25-18-15-12-10-8-6-4-2-1).</p>
        <div class="cm-rounds">${cal.map((r, i) => `<span class="cm-round">R${i + 1} · ${r.trackName}</span>`).join("")}</div>
        <div class="cm-actions">
          <button type="button" class="cm-btn" id="cm-cancel">Cerrar</button>
          <button type="button" class="cm-btn cm-btn-pri" id="cm-start">🏆 Iniciar Temporada GT World Challenge</button>
        </div>`;
    } else {
      const isFinished = st.phase === "finished";
      const podiumHtml =
        isFinished && drivers.length >= 1
          ? `<div class="cm-podium">
              <div class="cm-step p2"><div style="font-size:22px">🥈</div><strong>${drivers[1]?.name || "-"}</strong><div>${drivers[1]?.points ?? 0} pts</div></div>
              <div class="cm-step p1"><div style="font-size:28px">🏆</div><div style="font-size:11px;color:#fde047">CAMPEÓN GT WORLD CHALLENGE</div><strong>${drivers[0].name}</strong><div>${drivers[0].points} pts · ${drivers[0].wins} vict.</div></div>
              <div class="cm-step p3"><div style="font-size:22px">🥉</div><strong>${drivers[2]?.name || "-"}</strong><div>${drivers[2]?.points ?? 0} pts</div></div>
            </div>`
          : "";
      const roundsHtml = st.rounds
        .map(
          (r, i) =>
            `<span class="cm-round ${r.completed ? "is-done" : i === st.currentRound && !isFinished ? "is-cur" : ""}">R${i + 1} · ${r.trackName}${r.playerPos ? ` (P${r.playerPos})` : ""}</span>`,
        )
        .join("");
      const dRows = drivers
        .slice(0, 12)
        .map(
          (d, i) =>
            `<tr class="${d.isPlayer ? "is-player" : ""}"><td>${i + 1}</td><td>${d.name}</td><td>${d.team}</td><td>${d.wins}</td><td><strong>${d.points}</strong></td></tr>`,
        )
        .join("");
      const tRows = teams
        .slice(0, 8)
        .map((t, i) => `<tr><td>${i + 1}</td><td>${t.team}</td><td>${t.wins}</td><td><strong>${t.points}</strong></td></tr>`)
        .join("");
      bodyHtml = `
        ${podiumHtml}
        <div class="cm-rounds">${roundsHtml}</div>
        <div class="cm-grid">
          <div>
            <h3 style="margin:0 0 8px;font-size:13px;color:#fde047">Clasificación de Pilotos</h3>
            <table class="cm-tbl"><thead><tr><th>#</th><th>Piloto</th><th>Escudería</th><th>V</th><th>Pts</th></tr></thead><tbody>${dRows || '<tr><td colspan="5">Sin carreras disputadas</td></tr>'}</tbody></table>
          </div>
          <div>
            <h3 style="margin:0 0 8px;font-size:13px;color:#93c5fd">Clasificación de Escuderías</h3>
            <table class="cm-tbl"><thead><tr><th>#</th><th>Escudería</th><th>V</th><th>Pts</th></tr></thead><tbody>${tRows || '<tr><td colspan="4">Sin datos</td></tr>'}</tbody></table>
          </div>
        </div>
        <div class="cm-actions">
          <button type="button" class="cm-btn" id="cm-reset">Reiniciar Temporada</button>
          <button type="button" class="cm-btn" id="cm-cancel">Cerrar</button>
          ${!isFinished ? `<button type="button" class="cm-btn cm-btn-pri" id="cm-next">▶ Ronda ${st.currentRound + 1}/${st.rounds.length}: ${st.rounds[st.currentRound]?.trackName || ""}</button>` : ""}
        </div>`;
    }

    el.innerHTML = `<div class="cm-card">
      <div class="cm-head">
        <div><h2 class="cm-title">🏆 ${st?.seasonName || "GT World Challenge"}</h2><p class="cm-sub">Campeonato Oficial GT3 · Puntuación FIA</p></div>
        <button type="button" class="cm-close" id="cm-x" aria-label="Cerrar">✕</button>
      </div>
      ${bodyHtml}
    </div>`;
    el.classList.add("is-open");

    const close = () => el.classList.remove("is-open");
    el.querySelector("#cm-x").onclick = close;
    const cancelBtn = el.querySelector("#cm-cancel");
    if (cancelBtn) cancelBtn.onclick = close;
    const startBtn = el.querySelector("#cm-start");
    if (startBtn) {
      startBtn.onclick = () => {
        startNewSeason();
        launchCurrentRound();
      };
    }
    const nextBtn = el.querySelector("#cm-next");
    if (nextBtn) nextBtn.onclick = () => launchCurrentRound();
    const resetBtn = el.querySelector("#cm-reset");
    if (resetBtn) {
      resetBtn.onclick = () => {
        saveState(null);
        openModal();
      };
    }
  }

  return {
    FIA_POINTS,
    loadState,
    saveState,
    isActive,
    buildCalendar,
    startNewSeason,
    pointsForPosition,
    recordRaceResults,
    getDriverStandings,
    getTeamStandings,
    launchCurrentRound,
    openModal,
  };
})();

if (typeof globalThis !== "undefined") globalThis.ChampionshipManager = ChampionshipManager;
if (typeof module !== "undefined" && module.exports) module.exports = ChampionshipManager;
