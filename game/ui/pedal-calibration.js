"use strict";
/**
 * game/ui/pedal-calibration.js
 * Asistente visual de calibración de volante y pedales (Curva Gamma Load-Cell, zonas muertas y FFB).
 *
 * Responsabilidad Única (SRP):
 * - Persistir y aplicar curvas no-lineales de freno (Load-Cell gamma), zonas muertas y sensibilidad de dirección.
 * - Ofrecer una ventana de calibración con barras en tiempo real de acelerador, freno y volante.
 */

const PedalCalibration = (() => {
  const STORAGE_KEY = "carreras_pedal_cal_v1";
  const DEFAULTS = Object.freeze({
    brakeGamma: 1.55, // > 1.0 facilita el trail braking progresivo estilo Load-Cell
    throttleGamma: 1.0,
    steerDeadzone: 0.03,
    pedalDeadzone: 0.02,
    ffbGain: 1.0,
    steerLockDeg: 540,
  });

  let _cfg = { ...DEFAULTS };
  let _overlay = null;
  let _rafId = 0;

  function _load() {
    if (typeof localStorage === "undefined") return;
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
      if (saved && typeof saved === "object") _cfg = { ...DEFAULTS, ...saved };
    } catch {}
  }
  _load();

  function _save() {
    if (typeof localStorage === "undefined") return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(_cfg));
    } catch {}
  }

  /**
   * Aplica zona muerta y curva gamma a una entrada analógica de pedal [0..1] (zero-allocation).
   * @param {number} raw - Entrada cruda [0..1].
   * @param {number} [gamma=1.0] - Exponente gamma (p. ej. 1.55 para freno Load-Cell).
   * @param {number} [deadzone=0.02] - Zona muerta inicial [0..0.2].
   * @returns {number} Salida calibrada [0..1].
   */
  function shapePedal(raw, gamma = 1.0, deadzone = 0.02) {
    const v = Math.max(0, Math.min(1, raw || 0));
    const dz = Math.max(0, Math.min(0.25, deadzone || 0));
    if (v <= dz) return 0;
    const norm = (v - dz) / (1 - dz);
    return Math.pow(norm, Math.max(0.5, Math.min(3.0, gamma || 1.0)));
  }

  /**
   * Aplica zona muerta simétrica a la dirección [-1..1] (zero-allocation).
   * @param {number} raw - Entrada de dirección [-1..1].
   * @returns {number} Dirección calibrada [-1..1].
   */
  function shapeSteer(raw) {
    const v = Math.max(-1, Math.min(1, raw || 0));
    const av = Math.abs(v);
    const dz = _cfg.steerDeadzone || 0;
    if (av <= dz) return 0;
    return Math.sign(v) * ((av - dz) / (1 - dz));
  }

  /** @param {number} raw - Entrada cruda de freno [0..1]. @returns {number} Freno calibrado. */
  function shapeBrake(raw) { return shapePedal(raw, _cfg.brakeGamma, _cfg.pedalDeadzone); }
  /** @param {number} raw - Entrada cruda de acelerador [0..1]. @returns {number} Acelerador calibrado. */
  function shapeThrottle(raw) { return shapePedal(raw, _cfg.throttleGamma, _cfg.pedalDeadzone); }

  /**
   * Actualiza y persiste la configuración de calibración.
   * @param {object} patch - Parámetros a actualizar.
   * @returns {object} Configuración activa.
   */
  function setConfig(patch) {
    if (!patch || typeof patch !== "object") return _cfg;
    _cfg = { ..._cfg, ...patch };
    _save();
    return _cfg;
  }

  /** @returns {object} Configuración actual de pedales y volante. */
  function getConfig() { return _cfg; }

  /** Abre el calibrador visual interactivo en tiempo real. @returns {void} */
  function open() {
    if (typeof document === "undefined" || !document.body) return;
    if (!_overlay) {
      _overlay = document.createElement("div");
      _overlay.id = "pedal-cal-overlay";
      _overlay.style.cssText =
        "position:fixed;inset:0;z-index:46;display:none;align-items:center;justify-content:center;" +
        "background:rgba(4,7,14,0.82);backdrop-filter:blur(8px);font-family:system-ui,sans-serif;color:#f8fafc;";
      document.body.appendChild(_overlay);
    }
    const close = () => {
      if (_rafId) cancelAnimationFrame(_rafId);
      _rafId = 0;
      if (_overlay) _overlay.style.display = "none";
    };
    const render = () => {
      _overlay.innerHTML = `
        <div style="width:min(580px,94vw);background:#0b111e;border:1px solid rgba(148,163,184,0.28);border-radius:16px;padding:20px 22px;box-shadow:0 24px 60px rgba(0,0,0,0.7);">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
            <div>
              <div style="font-size:11px;letter-spacing:0.12em;color:#f59e0b;font-weight:700;text-transform:uppercase;">Hardware · Volante y Pedales</div>
              <div style="font-size:18px;font-weight:800;">Calibración Load-Cell y FFB</div>
            </div>
            <button id="pc-close" style="background:rgba(255,255,255,0.08);border:1px solid rgba(255,255,255,0.18);color:#fff;border-radius:8px;padding:6px 12px;cursor:pointer;font-weight:700;">✕ Cerrar</button>
          </div>
          <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-bottom:16px;background:rgba(15,23,42,0.8);padding:12px;border-radius:10px;">
            <div><div style="font-size:10px;color:#94a3b8;margin-bottom:4px;">DIRECCIÓN</div><div style="height:10px;background:#1e293b;border-radius:99px;overflow:hidden;"><div id="pc-bar-s" style="height:100%;width:50%;background:#38bdf8;"></div></div></div>
            <div><div style="font-size:10px;color:#94a3b8;margin-bottom:4px;">FRENO (GAMMA)</div><div style="height:10px;background:#1e293b;border-radius:99px;overflow:hidden;"><div id="pc-bar-b" style="height:100%;width:0%;background:#ef4444;"></div></div></div>
            <div><div style="font-size:10px;color:#94a3b8;margin-bottom:4px;">ACELERADOR</div><div style="height:10px;background:#1e293b;border-radius:99px;overflow:hidden;"><div id="pc-bar-t" style="height:100%;width:0%;background:#22c55e;"></div></div></div>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;font-size:12.5px;margin-bottom:16px;">
            <label>Curva Freno Load-Cell: <b>${_cfg.brakeGamma.toFixed(2)}</b><input id="pc-bg" type="range" min="0.7" max="2.5" step="0.05" value="${_cfg.brakeGamma}" style="width:100%"></label>
            <label>Curva Acelerador: <b>${_cfg.throttleGamma.toFixed(2)}</b><input id="pc-tg" type="range" min="0.7" max="2.0" step="0.05" value="${_cfg.throttleGamma}" style="width:100%"></label>
            <label>Zona muerta dirección: <b>${Math.round(_cfg.steerDeadzone * 100)}%</b><input id="pc-sd" type="range" min="0" max="0.15" step="0.01" value="${_cfg.steerDeadzone}" style="width:100%"></label>
            <label>Ganancia FFB: <b>${Math.round(_cfg.ffbGain * 100)}%</b><input id="pc-ffb" type="range" min="0" max="1.6" step="0.05" value="${_cfg.ffbGain}" style="width:100%"></label>
            <label>Ángulo volante (Lock): <b>${_cfg.steerLockDeg}°</b><input id="pc-lock" type="range" min="360" max="900" step="30" value="${_cfg.steerLockDeg}" style="width:100%"></label>
          </div>
          <div style="display:flex;justify-content:space-between;">
            <button id="pc-reset" style="padding:8px 14px;border-radius:8px;border:1px solid rgba(148,163,184,0.3);background:transparent;color:#cbd5e1;cursor:pointer;font-weight:700;">Restablecer</button>
            <button id="pc-ok" style="padding:9px 18px;border-radius:8px;border:none;background:linear-gradient(135deg,#f59e0b,#ea580c);color:#fff;cursor:pointer;font-weight:800;">✓ Guardar</button>
          </div>
        </div>`;
      _overlay.querySelector("#pc-close").onclick = close;
      _overlay.querySelector("#pc-ok").onclick = close;
      _overlay.querySelector("#pc-reset").onclick = () => { setConfig({ ...DEFAULTS }); render(); };
      const bind = (id, key) => {
        const el = _overlay.querySelector(id);
        if (el) el.oninput = () => { setConfig({ [key]: Number(el.value) }); render(); };
      };
      bind("#pc-bg", "brakeGamma");
      bind("#pc-tg", "throttleGamma");
      bind("#pc-sd", "steerDeadzone");
      bind("#pc-ffb", "ffbGain");
      bind("#pc-lock", "steerLockDeg");
    };
    render();
    _overlay.style.display = "flex";
    const tick = () => {
      if (!_overlay || _overlay.style.display === "none") return;
      const bT = _overlay.querySelector("#pc-bar-t");
      const bB = _overlay.querySelector("#pc-bar-b");
      const bS = _overlay.querySelector("#pc-bar-s");
      if (typeof VIN !== "undefined" && bT && bB && bS) {
        bT.style.width = `${Math.round(shapeThrottle(VIN[0]) * 100)}%`;
        bB.style.width = `${Math.round(shapeBrake(VIN[1]) * 100)}%`;
        bS.style.width = `${Math.round((shapeSteer(VIN[2]) * 0.5 + 0.5) * 100)}%`;
      }
      _rafId = requestAnimationFrame(tick);
    };
    _rafId = requestAnimationFrame(tick);
  }

  return { DEFAULTS, shapePedal, shapeSteer, shapeBrake, shapeThrottle, setConfig, getConfig, open };
})();

if (typeof globalThis !== "undefined") globalThis.PedalCalibration = PedalCalibration;
if (typeof module !== "undefined" && module.exports) module.exports = PedalCalibration;
