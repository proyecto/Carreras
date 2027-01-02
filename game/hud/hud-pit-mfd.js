"use strict";
/**
 * hud-pit-mfd.js
 * Menú rápido de Pit Stop en marcha (MFD, tecla M):
 * permite elegir compuesto, litros a repostar y reparación de daños antes de entrar a boxes,
 * mostrando el tiempo estimado de parada en tiempo real.
 */
const PitMfd = (() => {
  const COMPOUNDS = ["soft", "medium", "hard", "wet"];
  const COMP_LABEL = { soft: "SOFT", medium: "MED", hard: "HARD", wet: "WET" };
  const REPAIR_MODES = ["ALL", "MECH", "FAST", "NONE"];
  const REPAIR_LABEL = { ALL: "TODO", MECH: "SOLO MEC.", FAST: "FAST (0s)", NONE: "NO" };
  let _open = false;
  let _row = 0; // 0 = compuesto, 1 = litros, 2 = modo reparación
  let _el = null;
  let _fuelAdd = 25;
  let _repairMode = "ALL";

  function _ensureDOM() {
    if (_el || typeof document === "undefined" || !document.head || !document.body) return _el;
    const style = document.createElement("style");
    style.textContent = `
      #pit-mfd {
        position: fixed; left: 18px; bottom: 165px; z-index: 14;
        display: none; flex-direction: column; gap: 6px;
        width: 248px; padding: 10px 12px; border-radius: 10px;
        background: rgba(9, 13, 22, 0.92); border: 1px solid rgba(56, 189, 248, 0.45);
        box-shadow: 0 10px 26px rgba(0,0,0,0.55); color: #f8fafc;
        font: 600 12px/1.3 system-ui, -apple-system, sans-serif;
      }
      #pit-mfd.is-open { display: flex; }
      .pm-head { display:flex; justify-content:space-between; align-items:center; font-size:11px; letter-spacing:0.06em; color:#38bdf8; border-bottom:1px solid rgba(255,255,255,0.1); padding-bottom:5px; }
      .pm-row { display:flex; justify-content:space-between; align-items:center; padding:5px 7px; border-radius:6px; cursor:pointer; }
      .pm-row.is-sel { background: rgba(56, 189, 248, 0.18); outline: 1px solid rgba(56, 189, 248, 0.5); }
      .pm-val { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-weight:800; color:#fde047; }
      .pm-foot { display:flex; justify-content:space-between; font-size:11px; color:#94a3b8; border-top:1px solid rgba(255,255,255,0.1); padding-top:5px; }
      .pm-foot strong { color:#4ade80; font-family: ui-monospace, monospace; }
    `;
    document.head.appendChild(style);
    _el = document.createElement("div");
    _el.id = "pit-mfd";
    _el.setAttribute("role", "region");
    _el.setAttribute("aria-label", "Menú rápido de Pit Stop (MFD)");
    _el.innerHTML =
      `<div class="pm-head"><span>🔧 PIT STOP MFD</span><span>[M] Cerrar</span></div>` +
      `<div class="pm-row is-sel" data-r="0"><span>Neumáticos</span><span class="pm-val" id="pm-comp">MED</span></div>` +
      `<div class="pm-row" data-r="1"><span>Repostar</span><span class="pm-val" id="pm-fuel">+25 L</span></div>` +
      `<div class="pm-row" data-r="2"><span>Reparar daños</span><span class="pm-val" id="pm-rep">SÍ</span></div>` +
      `<div class="pm-foot"><span>↑↓ fila · ←→ cambiar</span><span>Est. <strong id="pm-est">4.5 s</strong></span></div>`;
    _el.addEventListener("click", (e) => {
      const rEl = e.target.closest(".pm-row");
      if (!rEl) return;
      _row = Number(rEl.dataset.r) || 0;
      _stepValue(1);
    });
    document.body.appendChild(_el);
    return _el;
  }

  function _syncVehicle() {
    if (typeof VEH === "undefined" || !VEH) return;
    if (!VEH.pitTargetCompound) VEH.pitTargetCompound = VEH.tyreCompound || "medium";
    VEH.pitTargetFuelAdd = _fuelAdd;
    VEH.pitRepairMode = _repairMode;
    VEH.pitRepairDamage = _repairMode !== "NONE";
  }

  function _hasDamage() {
    if (typeof VEH === "undefined" || !VEH || !VEH.damage) return false;
    const d = VEH.damage;
    return (
      (d.bodywork || 0) +
        (d.front || 0) +
        (d.rear || 0) +
        (d.cooling || 0) +
        (d.suspL || 0) +
        (d.suspR || 0) +
        (d.engine || 0) +
        (d.brakes || 0) +
        (d.gearbox || 0) >
      0.05
    );
  }

  function _render() {
    const el = _ensureDOM();
    if (!el) return;
    _syncVehicle();
    el.classList.toggle("is-open", _open);
    const rows = el.querySelectorAll(".pm-row");
    for (let i = 0; i < rows.length; i++) {
      rows[i].classList.toggle("is-sel", i === _row);
    }
    const comp = (typeof VEH !== "undefined" && VEH && VEH.pitTargetCompound) || "medium";
    const cEl = el.querySelector("#pm-comp");
    const fEl = el.querySelector("#pm-fuel");
    const rEl = el.querySelector("#pm-rep");
    const eEl = el.querySelector("#pm-est");
    if (cEl) cEl.textContent = COMP_LABEL[comp] || comp.toUpperCase();
    if (fEl) fEl.textContent = `+${_fuelAdd} L`;
    if (rEl) rEl.textContent = REPAIR_LABEL[_repairMode] || "TODO";
    const repSec =
      typeof DamageSystem !== "undefined" && typeof VEH !== "undefined" && VEH
        ? DamageSystem.computeRepairSeconds(VEH.damage, _repairMode)
        : _repairMode !== "NONE" && _hasDamage()
          ? 3.5
          : 0;
    const est = 2.8 + _fuelAdd * 0.065 + repSec;
    if (eEl) eEl.textContent = `${est.toFixed(1)} s`;
  }

  function _stepValue(dir) {
    if (typeof VEH === "undefined" || !VEH) return;
    if (_row === 0) {
      const cur = VEH.pitTargetCompound || VEH.tyreCompound || "medium";
      const idx = Math.max(0, COMPOUNDS.indexOf(cur));
      VEH.pitTargetCompound = COMPOUNDS[(idx + dir + COMPOUNDS.length) % COMPOUNDS.length];
    } else if (_row === 1) {
      _fuelAdd = Math.max(0, Math.min(80, _fuelAdd + dir * 5));
    } else if (_row === 2) {
      const avail = (VEH.fastRepairsLeft || 0) > 0 ? REPAIR_MODES : ["ALL", "MECH", "NONE"];
      const idx = Math.max(0, avail.indexOf(_repairMode));
      _repairMode = avail[(idx + dir + avail.length) % avail.length];
    }
    _render();
  }

  function toggle(force) {
    _open = typeof force === "boolean" ? force : !_open;
    _render();
  }

  if (typeof window !== "undefined") {
    window.addEventListener("keydown", (e) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (typeof UI !== "undefined" && UI.st !== ST.JOGO) return;
      if (e.code === "KeyM") {
        toggle();
        e.preventDefault();
        return;
      }
      if (!_open) return;
      if (e.code === "ArrowUp") {
        _row = (_row + 2) % 3;
        _render();
        e.preventDefault();
      } else if (e.code === "ArrowDown") {
        _row = (_row + 1) % 3;
        _render();
        e.preventDefault();
      } else if (e.code === "ArrowLeft") {
        _stepValue(-1);
        e.preventDefault();
      } else if (e.code === "ArrowRight") {
        _stepValue(1);
        e.preventDefault();
      }
    });
  }

  return { toggle, render: _render, isOpen: () => _open };
})();

if (typeof globalThis !== "undefined") globalThis.PitMfd = PitMfd;
