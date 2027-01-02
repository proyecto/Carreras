"use strict";
/**
 * game/hud/hud-mfd-relative.js
 * Widget Relative en directo (estilo iRacing) y MFD en pista (estilo ACC) sin pausar la carrera.
 *
 * Responsabilidad Única (SRP):
 * - Calcular los coches físicamente más cercanos delante y detrás en pista (gap en segundos y color de vuelta).
 * - Permitir ajustar en marcha estrategia de boxes (compuesto, combustible, reparación) y electrónica (BB, TC, ABS).
 * - Actualizar el DOM a baja frecuencia (~6 Hz) con búferes reutilizados (zero-allocation en simulación).
 */

const MfdRelativeHUD = (() => {
  const PAGES = Object.freeze(["relative", "pit", "electronics", "off"]);
  const COMPOUNDS = Object.freeze(["soft", "medium", "hard", "wet"]);
  let _pageIdx = 0; // Arranca en RELATIVE
  let _rowCursor = 0;
  let _wrap = null;
  let _titleEl = null;
  let _bodyEl = null;
  let _lastDrawMs = 0;
  const _relPool = Array.from({ length: 24 }, () => ({
    name: "",
    ds: 0,
    gapS: 0,
    lapDiff: 0,
    isPlayer: false,
  }));

  /**
   * Calcula las filas ordenadas del Relative (hasta 3 delante, jugador, hasta 3 detrás).
   * @param {object} playerVeh - Vehículo del jugador.
   * @param {Array<object>} rivals - Lista de rivales (gridManagerInstance.rivals).
   * @param {number} trackLen - Longitud del circuito en metros.
   * @returns {Array<object>} Lista ordenada de coches cercanos.
   */
  function computeRelative(playerVeh, rivals, trackLen) {
    const L = Math.max(200, trackLen || 5000);
    const halfL = L * 0.5;
    const pS = playerVeh ? playerVeh.s || 0 : 0;
    const pLaps = playerVeh ? playerVeh.laps || 0 : 0;
    const refSpd = Math.max(28, playerVeh ? Math.hypot(playerVeh.vx || 0, playerVeh.vy || 0) : 45);
    let count = 0;

    const pSlot = _relPool[count++];
    pSlot.name =
      typeof PilotProfile !== "undefined" ? PilotProfile.getProfile().identity.callsign : "TÚ";
    pSlot.ds = 0;
    pSlot.gapS = 0;
    pSlot.lapDiff = 0;
    pSlot.isPlayer = true;

    if (Array.isArray(rivals)) {
      for (let i = 0; i < rivals.length && count < _relPool.length; i++) {
        const r = rivals[i];
        const rv = r && (r.veh || r);
        if (!rv || rv === playerVeh || rv.retired) continue;
        let ds = ((rv.s || 0) - pS) % L;
        if (ds > halfL) ds -= L;
        if (ds < -halfL) ds += L;
        const slot = _relPool[count++];
        slot.name = (r.driver && r.driver.name) || r.name || `GT3 #${i + 2}`;
        slot.ds = ds;
        slot.gapS = ds / refSpd;
        slot.lapDiff = (rv.laps || 0) - pLaps;
        slot.isPlayer = false;
      }
    }

    // Ordenar descendente por ds (más adelantado arriba -> jugador -> más atrasado abajo)
    const slice = _relPool.slice(0, count).sort((a, b) => b.ds - a.ds);
    const pIdx = slice.findIndex((x) => x.isPlayer);
    const lo = Math.max(0, pIdx - 3);
    const hi = Math.min(slice.length, pIdx + 4);
    return slice.slice(lo, hi);
  }

  /**
   * Cicla la página activa del MFD ("relative" -> "pit" -> "electronics" -> "off").
   * @returns {string} Página activa resultante.
   */
  function cyclePage() {
    _pageIdx = (_pageIdx + 1) % PAGES.length;
    _rowCursor = 0;
    _lastDrawMs = 0;
    return PAGES[_pageIdx];
  }

  /**
   * Establece una página concreta del MFD.
   * @param {string} page - "relative" | "pit" | "electronics" | "off".
   * @returns {string} Página resultante.
   */
  function setPage(page) {
    const idx = PAGES.indexOf(page);
    if (idx >= 0) {
      _pageIdx = idx;
      _rowCursor = 0;
      _lastDrawMs = 0;
    }
    return PAGES[_pageIdx];
  }

  /** @returns {string} Página activa del MFD. */
  function getPage() { return PAGES[_pageIdx]; }

  /**
   * Mueve el cursor vertical del MFD o modifica el valor seleccionado (+1 / -1).
   * @param {number} dir - Dirección (-1 o +1).
   * @param {boolean} [isValue=false] - True para editar valor, false para mover fila.
   * @returns {void}
   */
  function navigate(dir, isValue = false) {
    const page = PAGES[_pageIdx];
    if (page !== "pit" && page !== "electronics") return;
    if (!isValue) {
      _rowCursor = (_rowCursor + (dir > 0 ? 1 : 2)) % 3;
      _lastDrawMs = 0;
      return;
    }
    if (typeof VEH === "undefined" || !VEH) return;
    if (page === "pit") {
      if (_rowCursor === 0) {
        const cur = COMPOUNDS.indexOf(VEH.pitTargetCompound || "medium");
        VEH.pitTargetCompound = COMPOUNDS[(cur + (dir > 0 ? 1 : COMPOUNDS.length - 1)) % COMPOUNDS.length];
      } else if (_rowCursor === 1) {
        const curF = Number.isFinite(VEH.pitTargetFuel) ? VEH.pitTargetFuel : Math.round(VEH.fuelMax || 80);
        VEH.pitTargetFuel = Math.max(0, Math.min(VEH.fuelMax || 100, curF + dir * 5));
      } else {
        const modes = (VEH.fastRepairsLeft || 0) > 0 ? ["ALL", "MECH", "FAST", "NONE"] : ["ALL", "MECH", "NONE"];
        const curM = Math.max(0, modes.indexOf(VEH.pitRepairMode || (VEH.pitRepairDamage === false ? "NONE" : "ALL")));
        const nextM = modes[(curM + (dir > 0 ? 1 : modes.length - 1)) % modes.length];
        VEH.pitRepairMode = nextM;
        VEH.pitRepairDamage = nextM !== "NONE";
      }
    } else if (page === "electronics") {
      if (_rowCursor === 0) {
        VEH.brakeBias = Number(Math.max(0.5, Math.min(0.74, (VEH.brakeBias || 0.62) + dir * 0.005)).toFixed(3));
      } else if (_rowCursor === 1) {
        VEH.tcLevel = Math.max(0, Math.min(5, (VEH.tcLevel | 0) + dir));
      } else {
        VEH.absLevel = Math.max(0, Math.min(5, (VEH.absLevel | 0) + dir));
      }
    }
    _lastDrawMs = 0;
  }

  function _ensureDOM() {
    if (_wrap || typeof document === "undefined" || !document.body) return;
    _wrap = document.createElement("div");
    _wrap.id = "hud-mfd-relative";
    _wrap.style.cssText =
      "position:fixed;left:16px;bottom:148px;z-index:12;width:236px;pointer-events:none;display:none;" +
      "background:rgba(8,12,20,0.82);border:1px solid rgba(148,163,184,0.22);border-radius:10px;" +
      "padding:8px 10px;color:#e2e8f0;font:600 11px/1.35 ui-monospace,SFMono-Regular,monospace;" +
      "box-shadow:0 8px 24px rgba(0,0,0,0.45);backdrop-filter:blur(4px);";
    _wrap.innerHTML =
      `<div id="mfd-head" style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid rgba(148,163,184,0.2);padding-bottom:4px;margin-bottom:5px;font-size:10px;letter-spacing:0.06em;color:#94a3b8;">` +
      `<span id="mfd-title">RELATIVE</span><span>[U]</span></div><div id="mfd-body"></div>`;
    document.body.appendChild(_wrap);
    _titleEl = _wrap.querySelector("#mfd-title");
    _bodyEl = _wrap.querySelector("#mfd-body");
  }

  /**
   * Dibuja el MFD/Relative en pantalla (limitado a ~6 Hz para impacto CPU nulo).
   * @returns {void}
   */
  function draw() {
    if (typeof document === "undefined") return;
    const inRace =
      typeof UI === "undefined" || (typeof ST !== "undefined" && UI.state === ST.RACE);
    const inShowroom = typeof SHOWROOM !== "undefined" && !!SHOWROOM.active;
    const isPhoto = typeof ReplaySystem !== "undefined" && ReplaySystem.isPhotoMode();
    const page = PAGES[_pageIdx];
    if (!inRace || inShowroom || isPhoto || page === "off" || typeof VEH === "undefined") {
      if (_wrap) _wrap.style.display = "none";
      return;
    }
    const now = performance.now();
    if (now - _lastDrawMs < 160 && _wrap && _wrap.style.display === "block") return;
    _lastDrawMs = now;
    _ensureDOM();
    if (!_wrap || !_titleEl || !_bodyEl) return;
    _wrap.style.display = "block";

    if (page === "relative") {
      _titleEl.textContent = "RELATIVE (EN PISTA)";
      const rivals =
        typeof gridManagerInstance !== "undefined" && gridManagerInstance
          ? gridManagerInstance.rivals
          : [];
      const L = typeof TRK !== "undefined" && TRK && TRK.L ? TRK.L : 5000;
      const rows = computeRelative(VEH, rivals, L);
      let html = "";
      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        const col = r.isPlayer
          ? "#facc15"
          : r.lapDiff > 0
            ? "#f87171"
            : r.lapDiff < 0
              ? "#38bdf8"
              : "#e2e8f0";
        const bg = r.isPlayer ? "background:rgba(250,204,21,0.12);border-radius:4px;padding:1px 3px;" : "padding:1px 3px;";
        const gapTxt = r.isPlayer
          ? "0.0s"
          : (r.gapS >= 0 ? "+" : "") + r.gapS.toFixed(1) + "s";
        html += `<div style="display:flex;justify-content:space-between;color:${col};${bg}"><span>${r.name.slice(0, 14)}</span><span>${gapTxt}</span></div>`;
      }
      _bodyEl.innerHTML = html;
    } else if (page === "pit") {
      _titleEl.textContent = "MFD · BOXES [↑↓←→]";
      const comp = (VEH.pitTargetCompound || "medium").toUpperCase();
      const fuel = Number.isFinite(VEH.pitTargetFuel) ? VEH.pitTargetFuel : Math.round(VEH.fuelMax || 80);
      const rMode = VEH.pitRepairMode || (VEH.pitRepairDamage === false ? "NONE" : "ALL");
      const rSec = typeof DamageSystem !== "undefined" ? DamageSystem.computeRepairSeconds(VEH.damage, rMode) : 0;
      const repLbl =
        rMode === "FAST"
          ? `FAST (${VEH.fastRepairsLeft || 0})`
          : rMode === "ALL"
            ? `TODO (+${rSec.toFixed(0)}s)`
            : rMode === "MECH"
              ? `MECÁNICA (+${rSec.toFixed(0)}s)`
              : "NO";
      const items = [
        ["Compuesto", comp],
        ["Combustible", `${fuel} L`],
        ["Reparación", repLbl],
      ];
      _bodyEl.innerHTML = items
        .map(
          ([k, v], idx) =>
            `<div style="display:flex;justify-content:space-between;padding:2px 4px;border-radius:4px;${idx === _rowCursor ? "background:rgba(56,189,248,0.22);color:#fff;" : ""}"><span>${k}</span><span>${v}</span></div>`,
        )
        .join("");
    } else if (page === "electronics") {
      _titleEl.textContent = "MFD · ELECTRÓNICA [↑↓←→]";
      const items = [
        ["Brake Bias", `${((VEH.brakeBias || 0.62) * 100).toFixed(1)}%`],
        ["Tracción TC", `${VEH.tcLevel ?? 3} / 5`],
        ["Frenos ABS", `${VEH.absLevel ?? 3} / 5`],
      ];
      _bodyEl.innerHTML = items
        .map(
          ([k, v], idx) =>
            `<div style="display:flex;justify-content:space-between;padding:2px 4px;border-radius:4px;${idx === _rowCursor ? "background:rgba(56,189,248,0.22);color:#fff;" : ""}"><span>${k}</span><span>${v}</span></div>`,
        )
        .join("");
    }
  }

  if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
    window.addEventListener("keydown", (e) => {
      const tag = e.target && e.target.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.code === "KeyU" && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
        cyclePage();
      } else if (PAGES[_pageIdx] === "pit" || PAGES[_pageIdx] === "electronics") {
        if (e.code === "ArrowUp") navigate(-1, false);
        else if (e.code === "ArrowDown") navigate(1, false);
        else if (e.code === "ArrowLeft") navigate(-1, true);
        else if (e.code === "ArrowRight") navigate(1, true);
      }
    });
  }

  return {
    PAGES,
    computeRelative,
    cyclePage,
    setPage,
    getPage,
    navigate,
    draw,
  };
})();

if (typeof globalThis !== "undefined") globalThis.MfdRelativeHUD = MfdRelativeHUD;
if (typeof module !== "undefined" && module.exports) module.exports = MfdRelativeHUD;
