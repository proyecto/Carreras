"use strict";
/**
 * game/hud/hud-live-telemetry.js
 * Gráfica compacta opcional de telemetría en directo (estilo iRacing / MoTeC) en el HUD.
 *
 * Responsabilidad Única (SRP):
 * - Mantener un búfer circular zero-allocation de trazas (acelerador, freno, dirección y delta).
 * - Renderizar la gráfica compacta en vivo en pantalla (alternable con la tecla T).
 */

const LiveTelemetryHUD = (() => {
  const CAP = 180; // 3 segundos a 60 Hz
  const _thr = new Float32Array(CAP);
  const _brk = new Float32Array(CAP);
  const _str = new Float32Array(CAP);
  let _head = 0;
  let _deltaSec = 0;
  let _enabled = true;
  let _wrap = null;
  let _cv = null;
  let _ctx = null;
  let _deltaEl = null;
  let _frameSkip = 0;

  /**
   * Inicializa el widget compacto en el DOM (una sola vez).
   * @returns {void}
   */
  function _ensureDOM() {
    if (_wrap || typeof document === "undefined" || !document.body) return;
    _wrap = document.createElement("div");
    _wrap.id = "hud-live-telem";
    _wrap.style.cssText =
      "position:fixed;left:50%;bottom:14px;transform:translateX(-50%);z-index:12;" +
      "background:rgba(7,11,20,0.78);border:1px solid rgba(56,189,248,0.32);border-radius:10px;" +
      "padding:5px 8px;pointer-events:none;display:none;flex-direction:column;gap:3px;" +
      "backdrop-filter:blur(4px);box-shadow:0 6px 18px rgba(0,0,0,0.45);";
    _wrap.innerHTML =
      `<div style="display:flex;justify-content:space-between;align-items:center;font:700 10px/1 ui-monospace,monospace;color:#94a3b8;gap:12px;">` +
      `<span>TELEM [T] · <span style="color:#4ade80">GAS</span> <span style="color:#f87171">BRK</span> <span style="color:#22d3ee">STR</span></span>` +
      `<span id="hlt-delta" style="color:#e2e8f0">Δ 0.00s</span>` +
      `</div>` +
      `<canvas id="hlt-canvas" width="236" height="54" style="display:block;width:236px;height:54px;border-radius:4px;"></canvas>`;
    document.body.appendChild(_wrap);
    _cv = _wrap.querySelector("#hlt-canvas");
    _ctx = _cv ? _cv.getContext("2d") : null;
    _deltaEl = _wrap.querySelector("#hlt-delta");
  }

  /**
   * Activa o desactiva la gráfica compacta en directo.
   * @param {boolean} [force] - Estado explícito opcional.
   * @returns {boolean} Nuevo estado de visibilidad.
   */
  function toggle(force) {
    _enabled = typeof force === "boolean" ? force : !_enabled;
    if (_wrap) _wrap.style.display = _enabled ? "flex" : "none";
    return _enabled;
  }

  /**
   * Reinicia el búfer circular sin realizar asignaciones.
   * @returns {void}
   */
  function reset() {
    _thr.fill(0);
    _brk.fill(0);
    _str.fill(0);
    _head = 0;
    _deltaSec = 0;
  }

  /**
   * Captura una muestra instantánea del vehículo (zero-allocation, apto para 60/120 Hz).
   * @param {object} veh - Estado del vehículo del jugador.
   * @param {number} [deltaSec=0] - Delta en segundos contra mejor vuelta / fantasma.
   * @returns {void}
   */
  function sample(veh, deltaSec = 0) {
    if (!veh) return;
    _thr[_head] = Math.max(0, Math.min(1, veh.throttle || 0));
    _brk[_head] = Math.max(0, Math.min(1, veh.brake || 0));
    _str[_head] = Math.max(-1, Math.min(1, (veh.steer || 0) * 2.2));
    _head = (_head + 1) % CAP;
    if (Number.isFinite(deltaSec)) _deltaSec = deltaSec;
  }

  /**
   * Dibuja las trazas en directo en el canvas compacto del HUD.
   * @returns {void}
   */
  function draw() {
    if (typeof document === "undefined") return;
    const inRace =
      typeof UI === "undefined" || (typeof ST !== "undefined" && UI.state === ST.RACE);
    if (!_enabled || !inRace) {
      if (_wrap) _wrap.style.display = "none";
      return;
    }
    _ensureDOM();
    if (!_wrap || !_ctx) return;
    _wrap.style.display = "flex";
    if ((_frameSkip++ & 1) !== 0) return; // 30 Hz suave

    const W = _cv.width,
      H = _cv.height;
    _ctx.clearRect(0, 0, W, H);
    _ctx.fillStyle = "rgba(4,7,14,0.85)";
    _ctx.fillRect(0, 0, W, H);
    // Línea central de dirección
    _ctx.strokeStyle = "rgba(148,163,184,0.16)";
    _ctx.lineWidth = 1;
    _ctx.beginPath();
    _ctx.moveTo(0, H * 0.5);
    _ctx.lineTo(W, H * 0.5);
    _ctx.stroke();

    const drawTrace = (buf, color, bipolar) => {
      _ctx.strokeStyle = color;
      _ctx.lineWidth = 1.6;
      _ctx.beginPath();
      for (let i = 0; i < CAP; i++) {
        const idx = (_head + i) % CAP;
        const x = (i / (CAP - 1)) * W;
        const v = buf[idx];
        const y = bipolar ? H * 0.5 - v * (H * 0.44) : H - 3 - v * (H - 6);
        if (i === 0) _ctx.moveTo(x, y);
        else _ctx.lineTo(x, y);
      }
      _ctx.stroke();
    };

    drawTrace(_str, "#22d3ee", true);
    drawTrace(_brk, "#f87171", false);
    drawTrace(_thr, "#4ade80", false);

    if (_deltaEl) {
      const sign = _deltaSec > 0.005 ? "+" : "";
      _deltaEl.textContent = `Δ ${sign}${_deltaSec.toFixed(2)}s`;
      _deltaEl.style.color =
        _deltaSec < -0.02 ? "#4ade80" : _deltaSec > 0.02 ? "#f87171" : "#e2e8f0";
    }
  }

  if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
    window.addEventListener("keydown", (e) => {
      if (e.code === "KeyT" && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const tag = e.target && e.target.tagName;
        if (tag !== "INPUT" && tag !== "TEXTAREA" && tag !== "SELECT") {
          toggle();
        }
      }
    });
  }

  return {
    sample,
    draw,
    toggle,
    reset,
    isEnabled: () => _enabled,
  };
})();

if (typeof globalThis !== "undefined") globalThis.LiveTelemetryHUD = LiveTelemetryHUD;
if (typeof module !== "undefined" && module.exports) module.exports = LiveTelemetryHUD;
