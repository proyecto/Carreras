"use strict";
/**
 * telemetry-motec.js
 * Grabador y visor gráfico de telemetría post-vuelta (estilo MoTeC):
 * compara Velocidad, Acelerador, Freno y Marchas en función de la distancia
 * entre la última vuelta (o en curso) y la mejor vuelta de la sesión.
 */
const MotecTelemetry = (() => {
  const STRIDE = 5; // [lapS, kmh, throttle, brake, gear]
  const SAMPLE_DT = 0.1; // 10 Hz
  const MAX_SAMPLES = 3600;
  let _cur = [];
  let _lastLap = null;
  let _lastLapTime = 0;
  let _bestLap = null;
  let _bestLapTime = 0;
  let _lastT = -1;
  let _modal = null;

  function resetCurrent() {
    _cur.length = 0;
    _lastT = -1;
  }

  function recordStep(veh, lapTime) {
    if (!veh || lapTime < 0) return;
    if (_lastT >= 0 && lapTime - _lastT < SAMPLE_DT) return;
    if (_cur.length >= MAX_SAMPLES * STRIDE) return;
    const kmh = Math.hypot(veh.vx || 0, veh.vy || 0) * 3.6;
    _cur.push(
      veh.lapS || 0,
      kmh,
      Math.max(0, Math.min(1, veh.throttle || 0)),
      Math.max(0, Math.min(1, veh.brake || 0)),
      veh.gear || 1,
    );
    _lastT = lapTime;
  }

  function onLapComplete(lapTime, isInvalid) {
    if (_cur.length >= STRIDE * 5) {
      const snap = Float32Array.from(_cur);
      _lastLap = snap;
      _lastLapTime = lapTime;
      if (!isInvalid && lapTime > 5 && (_bestLapTime <= 0 || lapTime < _bestLapTime)) {
        _bestLap = snap;
        _bestLapTime = lapTime;
      }
    }
    resetCurrent();
  }

  function _ensureModal() {
    if (_modal || typeof document === "undefined" || !document.head || !document.body) return _modal;
    const style = document.createElement("style");
    style.textContent = `
      #motec-modal {
        position: fixed; inset: 0; z-index: 80; display: none;
        align-items: center; justify-content: center;
        background: rgba(4, 7, 14, 0.82); backdrop-filter: blur(6px);
      }
      #motec-modal.is-open { display: flex; }
      .mt-card {
        width: min(980px, 94vw); background: #0b1120; color: #f8fafc;
        border: 1px solid rgba(56, 189, 248, 0.35); border-radius: 14px;
        padding: 16px 18px; box-shadow: 0 20px 50px rgba(0,0,0,0.7);
        font-family: system-ui, -apple-system, sans-serif;
      }
      .mt-head { display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; }
      .mt-title { font-size:16px; font-weight:800; letter-spacing:0.03em; }
      .mt-legend { display:flex; gap:14px; font-size:12px; color:#cbd5e1; }
      .mt-close { background:#1e293b; color:#f8fafc; border:1px solid rgba(255,255,255,0.18); border-radius:8px; padding:6px 12px; font-weight:700; cursor:pointer; }
      .mt-close:hover { background:#334155; }
      #motec-canvas { width:100%; height:420px; display:block; border-radius:8px; background:#060a14; }
    `;
    document.head.appendChild(style);
    _modal = document.createElement("div");
    _modal.id = "motec-modal";
    _modal.setAttribute("role", "dialog");
    _modal.setAttribute("aria-modal", "true");
    _modal.innerHTML =
      `<div class="mt-card">` +
      `<div class="mt-head">` +
      `<div><div class="mt-title">📊 TELEMETRÍA POST-VUELTA (MoTeC)</div><div class="mt-legend" id="mt-legend"></div></div>` +
      `<button type="button" class="mt-close" id="mt-close">✕ Cerrar</button>` +
      `</div>` +
      `<canvas id="motec-canvas" width="940" height="420"></canvas>` +
      `</div>`;
    _modal.querySelector("#mt-close").onclick = close;
    _modal.addEventListener("click", (e) => {
      if (e.target === _modal) close();
    });
    document.body.appendChild(_modal);
    return _modal;
  }

  function _draw() {
    const modal = _ensureModal();
    if (!modal) return;
    const canvas = modal.querySelector("#motec-canvas");
    const legend = modal.querySelector("#mt-legend");
    const ctx = canvas.getContext("2d");
    const W = canvas.width,
      H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = "#060a14";
    ctx.fillRect(0, 0, W, H);

    const curData = _lastLap || (_cur.length >= STRIDE * 4 ? Float32Array.from(_cur) : null);
    const bestData = _bestLap;
    if (legend) {
      const lStr = _lastLapTime > 0 ? `${_lastLapTime.toFixed(3)}s` : "En curso";
      const bStr = _bestLapTime > 0 ? `${_bestLapTime.toFixed(3)}s` : "--";
      legend.innerHTML =
        `<span style="color:#38bdf8">━ Última (${lStr})</span>` +
        `<span style="color:#facc15">┅ Mejor (${bStr})</span>` +
        `<span style="color:#4ade80">━ Gas</span>` +
        `<span style="color:#f87171">━ Freno</span>`;
    }

    if (!curData && !bestData) {
      ctx.fillStyle = "#94a3b8";
      ctx.font = "600 15px system-ui";
      ctx.textAlign = "center";
      ctx.fillText("Completa unos metros en pista para ver la telemetría.", W / 2, H / 2);
      return;
    }

    let maxS = 100;
    const scanMaxS = (arr) => {
      if (!arr) return;
      for (let i = 0; i < arr.length; i += STRIDE) {
        if (arr[i] > maxS) maxS = arr[i];
      }
    };
    scanMaxS(curData);
    scanMaxS(bestData);

    const padL = 52,
      padR = 16,
      plotW = W - padL - padR;
    const panels = [
      { y: 14, h: 165, label: "VELOCIDAD (km/h)", max: 320 },
      { y: 196, h: 115, label: "PEDALES (%)", max: 1 },
      { y: 328, h: 74, label: "MARCHA", max: 6 },
    ];

    for (const p of panels) {
      ctx.fillStyle = "rgba(255,255,255,0.03)";
      ctx.fillRect(padL, p.y, plotW, p.h);
      ctx.strokeStyle = "rgba(255,255,255,0.12)";
      ctx.strokeRect(padL, p.y, plotW, p.h);
      ctx.fillStyle = "#94a3b8";
      ctx.font = "700 10px ui-monospace, monospace";
      ctx.textAlign = "left";
      ctx.fillText(p.label, padL + 6, p.y + 13);
    }

    const plotLine = (arr, field, p, color, dashed) => {
      if (!arr || arr.length < STRIDE * 2) return;
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = dashed ? 1.5 : 2;
      if (dashed) ctx.setLineDash([5, 4]);
      ctx.beginPath();
      for (let i = 0; i < arr.length; i += STRIDE) {
        const x = padL + (arr[i] / maxS) * plotW;
        const v = Math.max(0, Math.min(p.max, arr[i + field]));
        const y = p.y + p.h - (v / p.max) * (p.h - 18) - 4;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.restore();
    };

    // Velocidad
    plotLine(bestData, 1, panels[0], "#facc15", true);
    plotLine(curData, 1, panels[0], "#38bdf8", false);
    // Pedales
    plotLine(bestData, 2, panels[1], "rgba(74,222,128,0.45)", true);
    plotLine(bestData, 3, panels[1], "rgba(248,113,113,0.45)", true);
    plotLine(curData, 2, panels[1], "#4ade80", false);
    plotLine(curData, 3, panels[1], "#f87171", false);
    // Marcha
    plotLine(bestData, 4, panels[2], "#facc15", true);
    plotLine(curData, 4, panels[2], "#a78bfa", false);
  }

  function open() {
    const m = _ensureModal();
    if (!m) return;
    _draw();
    m.classList.add("is-open");
  }

  function close() {
    if (_modal) _modal.classList.remove("is-open");
  }

  return {
    recordStep,
    onLapComplete,
    resetCurrent,
    open,
    close,
    hasData: () => !!(_lastLap || _bestLap || _cur.length >= STRIDE * 4),
  };
})();

if (typeof globalThis !== "undefined") globalThis.MotecTelemetry = MotecTelemetry;
if (typeof module !== "undefined" && module.exports) module.exports = MotecTelemetry;
