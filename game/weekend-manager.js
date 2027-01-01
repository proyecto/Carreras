"use strict";
/**
 * weekend-manager.js
 * Gestión del formato de fin de semana (Práctica -> Clasificación -> Carrera)
 * y tabla persistente de récords por coche y circuito en localStorage.
 */
const WeekendManager = (() => {
  const REC_KEY = "carreras_records_v1";
  let _banner = null;

  function _loadRecords() {
    if (typeof localStorage === "undefined") return {};
    try {
      return JSON.parse(localStorage.getItem(REC_KEY) || "{}") || {};
    } catch {
      return {};
    }
  }

  function saveRecord(trackId, carId, lapTime) {
    if (!trackId || !carId || !Number.isFinite(lapTime) || lapTime <= 5) return false;
    const rec = _loadRecords();
    const key = `${trackId}::${carId}`;
    if (!rec[key] || lapTime < rec[key].bestTime) {
      rec[key] = { bestTime: Math.round(lapTime * 1000) / 1000, date: Date.now() };
      try {
        localStorage.setItem(REC_KEY, JSON.stringify(rec));
      } catch (err) {
        globalThis.Logger?.warn("[WeekendManager] No se pudo guardar récord local:", err);
      }
      return true;
    }
    return false;
  }

  function getRecord(trackId, carId) {
    const rec = _loadRecords();
    const entry = rec[`${trackId || ""}::${carId || ""}`];
    return entry && Number.isFinite(entry.bestTime) ? entry.bestTime : 0;
  }

  function _ensureBanner() {
    if (_banner || typeof document === "undefined" || !document.head || !document.body) return _banner;
    const style = document.createElement("style");
    style.textContent = `
      #weekend-banner {
        position: fixed; top: 14px; left: 18px; z-index: 15;
        display: none; align-items: center; gap: 10px;
        padding: 7px 12px; border-radius: 9px;
        background: rgba(15, 23, 42, 0.9); border: 1px solid rgba(250, 204, 21, 0.55);
        color: #f8fafc; font: 700 12px/1.2 system-ui, sans-serif;
        box-shadow: 0 8px 22px rgba(0,0,0,0.45);
      }
      #weekend-banner.is-show { display: flex; }
      .wb-pill { background: #eab308; color: #0f172a; padding: 2px 7px; border-radius: 5px; font-size: 10.5px; letter-spacing: 0.06em; }
      .wb-btn { background: #22c55e; color: #052e16; border: 0; border-radius: 6px; padding: 4px 9px; font-weight: 800; font-size: 11px; cursor: pointer; }
      .wb-btn:hover { background: #4ade80; }
    `;
    document.head.appendChild(style);
    _banner = document.createElement("div");
    _banner.id = "weekend-banner";
    _banner.innerHTML =
      `<span class="wb-pill" id="wb-mode">CLASIFICACIÓN</span>` +
      `<span id="wb-info">Vuelta rápida para parrilla</span>` +
      `<button type="button" class="wb-btn" id="wb-go-race">Ir a Carrera →</button>`;
    _banner.querySelector("#wb-go-race").onclick = () => startRaceFromQuali();
    document.body.appendChild(_banner);
    return _banner;
  }

  function estimateAiRefLapSec() {
    // Integra el perfil real de velocidad objetivo AI.vt[] sobre la distancia del circuito
    if (
      typeof AI !== "undefined" &&
      AI &&
      AI.vt &&
      AI.vt.length > 10 &&
      typeof TRK !== "undefined" &&
      TRK &&
      TRK.ds > 0
    ) {
      let totalT = 0;
      const ds = TRK.ds;
      for (let i = 0; i < AI.vt.length; i++) {
        const v = Math.max(8, AI.vt[i] || 20);
        totalT += ds / v;
      }
      if (Number.isFinite(totalT) && totalT > 15) return totalT;
    }
    return typeof TRK !== "undefined" && TRK && TRK.L ? TRK.L / 48.0 : 95.0;
  }

  function computeQualiGridSlot(bestLap, rivalCount) {
    const n = Math.max(1, rivalCount || 1);
    if (!Number.isFinite(bestLap) || bestLap <= 5) return n; // Sin tiempo -> última posición
    const refLap = estimateAiRefLapSec();
    // Ritmo de los rivales IA calibrado sobre el perfil real del circuito (con dispersión de parrilla)
    let slot = 0;
    for (let i = 0; i < n; i++) {
      const skillSpread = 0.992 + (i / Math.max(1, n)) * 0.068;
      const rivalT = refLap * skillSpread;
      if (rivalT < bestLap) slot++;
    }
    return Math.max(0, Math.min(n, slot));
  }

  function startRaceFromQuali() {
    if (typeof GAME === "undefined") return;
    const best = typeof LAP !== "undefined" && LAP[2] > 0 ? LAP[2] : 0;
    const rCount = GAME.savedRivalCount || GAME.rivalCount || 5;
    GAME.sessionMode = "race";
    GAME.qualiGridSlot = computeQualiGridSlot(best, rCount);
    GAME.rivalEnabled = true;
    GAME.rivalCount = rCount;
    updateBanner();
    if (typeof uiApplySelection === "function" && typeof UI !== "undefined") {
      const p = new URLSearchParams(location.search);
      p.set("session", "race");
      p.set("gridSlot", String(GAME.qualiGridSlot));
      p.set("rival", "1");
      p.set("rivals", String(rCount));
      p.set("play", "1");
      if (typeof ChampionshipManager !== "undefined" && ChampionshipManager.isActive()) {
        p.set("championship", "1");
      }
      location.search = "?" + p.toString();
    } else if (typeof gameRestart === "function") {
      gameRestart();
    }
  }

  function updateBanner() {
    const el = _ensureBanner();
    if (!el || typeof GAME === "undefined") return;
    const mode = GAME.sessionMode || "race";
    const show = mode === "quali" || mode === "practice";
    el.classList.toggle("is-show", show);
    if (!show) return;
    const pill = el.querySelector("#wb-mode");
    const info = el.querySelector("#wb-info");
    const btn = el.querySelector("#wb-go-race");
    if (mode === "quali") {
      const champ = typeof ChampionshipManager !== "undefined" && ChampionshipManager.isActive()
        ? ChampionshipManager.loadState()
        : null;
      if (pill) {
        pill.textContent = champ
          ? `🏆 RONDA ${(champ.currentRound || 0) + 1}/${champ.rounds.length} · CLASIF.`
          : "⏱️ CLASIFICACIÓN";
      }
      const best = typeof LAP !== "undefined" && LAP[2] > 0 ? `${LAP[2].toFixed(2)}s` : "Sin tiempo";
      if (info) info.textContent = `Mejor: ${best} · 2 vueltas rápidas`;
      if (btn) btn.style.display = "";
    } else {
      if (pill) pill.textContent = "🔧 PRÁCTICA LIBRE";
      if (info) info.textContent = "Pista libre sin límite de vueltas";
      if (btn) btn.style.display = "none";
    }
  }

  return {
    saveRecord,
    getRecord,
    computeQualiGridSlot,
    startRaceFromQuali,
    updateBanner,
  };
})();

if (typeof globalThis !== "undefined") globalThis.WeekendManager = WeekendManager;
if (typeof module !== "undefined" && module.exports) module.exports = WeekendManager;
