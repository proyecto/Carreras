"use strict";
/**
 * game/telemetry-motec.js
 * Grabador y visor gráfico de telemetría post-vuelta (estilo MoTeC / iRacing).
 *
 * Responsabilidad Única (SRP):
 * - Registrar muestras de velocidad, pedales, marcha, dirección y sectores S1/S2/S3.
 * - Calcular velocidad punta, vuelta teórica óptima (mejor S1 + S2 + S3) y delta vs fantasma.
 * - Renderizar el modal post-sesión con gráficas comparativas y resumen de tiempos.
 */
const MotecTelemetry = (() => {
  const STRIDE = 6; // [lapS, kmh, throttle, brake, gear, steer]
  const SAMPLE_DT = 0.1; // 10 Hz
  const MAX_SAMPLES = 3600;
  let _cur = [];
  let _lastLap = null;
  let _lastLapTime = 0;
  let _bestLap = null;
  let _bestLapTime = 0;
  let _lastT = -1;
  let _modal = null;

  let _curTopKmh = 0;
  let _lastTopKmh = 0;
  let _sessionTopKmh = 0;
  let _curSectors = [0, 0, 0];
  let _lastSectors = [0, 0, 0];
  let _bestSectors = [0, 0, 0];
  let _optSectors = [0, 0, 0];

  /**
   * Reinicia el buffer de la vuelta en curso.
   * @returns {void}
   */
  function resetCurrent() {
    _cur.length = 0;
    _lastT = -1;
    _curTopKmh = 0;
    _curSectors = [0, 0, 0];
  }

  /**
   * Registra un paso de telemetría (10 Hz) para la vuelta en curso.
   * @param {object} veh - Estado del vehículo del jugador.
   * @param {number} lapTime - Tiempo transcurrido de la vuelta actual en segundos.
   * @returns {void}
   */
  function recordStep(veh, lapTime) {
    if (!veh || lapTime < 0) return;
    const kmh = Math.hypot(veh.vx || 0, veh.vy || 0) * 3.6;
    if (kmh > _curTopKmh) _curTopKmh = kmh;
    if (kmh > _sessionTopKmh) _sessionTopKmh = kmh;
    if (veh.sectorTimes && veh.sectorTimes.length >= 3) {
      for (let i = 0; i < 3; i++) {
        if (veh.sectorTimes[i] > 0) _curSectors[i] = veh.sectorTimes[i];
      }
    }
    if (_lastT >= 0 && lapTime - _lastT < SAMPLE_DT) return;
    if (_cur.length >= MAX_SAMPLES * STRIDE) return;
    _cur.push(
      veh.lapS || 0,
      kmh,
      Math.max(0, Math.min(1, veh.throttle || 0)),
      Math.max(0, Math.min(1, veh.brake || 0)),
      veh.gear || 1,
      Math.max(-1, Math.min(1, (veh.steer || 0) * 2.2)),
    );
    _lastT = lapTime;
  }

  /**
   * Cierra una vuelta completada, actualiza sectores óptimos (S1/S2/S3) y mejor vuelta.
   * @param {number} lapTime - Tiempo total de la vuelta en segundos.
   * @param {boolean} isInvalid - True si la vuelta fue invalidada por off-track.
   * @param {Array<number>} [sectors] - Tiempos de sector [S1, S2, S3] opcionales.
   * @returns {void}
   */
  function onLapComplete(lapTime, isInvalid, sectors) {
    const sArr = Array.isArray(sectors) && sectors.length >= 3 ? sectors : _curSectors;
    const resolvedSectors = [
      sArr[0] > 0 ? sArr[0] : lapTime > 0 ? lapTime * 0.33 : 0,
      sArr[1] > 0 ? sArr[1] : lapTime > 0 ? lapTime * 0.34 : 0,
      sArr[2] > 0 ? sArr[2] : lapTime > 0 ? lapTime * 0.33 : 0,
    ];
    if (_cur.length >= STRIDE * 5 || lapTime > 5) {
      if (_cur.length >= STRIDE * 5) _lastLap = Float32Array.from(_cur);
      _lastLapTime = lapTime;
      _lastTopKmh = _curTopKmh;
      _lastSectors = resolvedSectors.slice();
      if (!isInvalid && lapTime > 5) {
        for (let i = 0; i < 3; i++) {
          if (resolvedSectors[i] > 0 && (_optSectors[i] <= 0 || resolvedSectors[i] < _optSectors[i])) {
            _optSectors[i] = resolvedSectors[i];
          }
        }
        if (_bestLapTime <= 0 || lapTime < _bestLapTime) {
          if (_lastLap) _bestLap = _lastLap;
          _bestLapTime = lapTime;
          _bestSectors = resolvedSectors.slice();
        }
      }
    }
    resetCurrent();
  }

  /**
   * Devuelve el resumen estructurado post-sesión (S1/S2/S3, velocidad punta, vuelta teórica y delta fantasma).
   * @returns {object} Resumen de telemetría de la sesión.
   */
  function getSessionSummary() {
    const optLap =
      _optSectors[0] > 0 && _optSectors[1] > 0 && _optSectors[2] > 0
        ? _optSectors[0] + _optSectors[1] + _optSectors[2]
        : 0;
    const ghostBest =
      typeof GhostSystem !== "undefined" && typeof GhostSystem.getBestLapTime === "function"
        ? GhostSystem.getBestLapTime()
        : _bestLapTime;
    const ghostDelta =
      _lastLapTime > 0 && ghostBest > 0 ? _lastLapTime - ghostBest : 0;
    return {
      lastLapTime: _lastLapTime,
      bestLapTime: _bestLapTime,
      optimalLapTime: optLap,
      topSpeedKmh: Math.round(_sessionTopKmh || _lastTopKmh || _curTopKmh),
      lastSectors: _lastSectors.slice(),
      bestSectors: _bestSectors.slice(),
      optimalSectors: _optSectors.slice(),
      ghostBestTime: ghostBest,
      ghostDelta,
    };
  }

  function _fmtSec(sec) {
    if (!sec || !Number.isFinite(sec) || sec <= 0) return "--.--";
    if (sec < 60) return `${sec.toFixed(3)}s`;
    const m = Math.floor(sec / 60);
    const s = (sec - m * 60).toFixed(3).padStart(6, "0");
    return `${m}:${s}`;
  }

  function _ensureModal() {
    if (_modal || typeof document === "undefined" || !document.head || !document.body) return _modal;
    const style = document.createElement("style");
    style.textContent = `
      #motec-modal { position:fixed; inset:0; z-index:80; display:none; align-items:center; justify-content:center; background:rgba(4,7,14,0.84); backdrop-filter:blur(6px); }
      #motec-modal.is-open { display:flex; }
      .mt-card { width:min(1000px,95vw); background:#0b1120; color:#f8fafc; border:1px solid rgba(56,189,248,0.35); border-radius:14px; padding:16px 18px; box-shadow:0 20px 50px rgba(0,0,0,0.7); font-family:system-ui,-apple-system,sans-serif; }
      .mt-head { display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; gap:12px; }
      .mt-title { font-size:16px; font-weight:800; letter-spacing:0.03em; }
      .mt-legend { display:flex; gap:14px; font-size:12px; color:#cbd5e1; flex-wrap:wrap; }
      .mt-summary { display:grid; grid-template-columns:repeat(6,1fr); gap:8px; margin-bottom:10px; }
      @media (max-width:760px) { .mt-summary { grid-template-columns:repeat(3,1fr); } }
      .mt-kpi { background:rgba(30,41,59,0.72); border:1px solid rgba(148,163,184,0.2); border-radius:8px; padding:7px 9px; }
      .mt-kpi span { display:block; font-size:10px; color:#94a3b8; text-transform:uppercase; letter-spacing:0.04em; }
      .mt-kpi strong { font-size:13.5px; font-family:ui-monospace,monospace; color:#f8fafc; }
      .mt-close { background:#1e293b; color:#f8fafc; border:1px solid rgba(255,255,255,0.18); border-radius:8px; padding:6px 12px; font-weight:700; cursor:pointer; }
      .mt-close:hover { background:#334155; }
      #motec-canvas { width:100%; height:440px; display:block; border-radius:8px; background:#060a14; }
    `;
    document.head.appendChild(style);
    _modal = document.createElement("div");
    _modal.id = "motec-modal";
    _modal.setAttribute("role", "dialog");
    _modal.setAttribute("aria-modal", "true");
    _modal.innerHTML =
      `<div class="mt-card">` +
      `<div class="mt-head">` +
      `<div><div class="mt-title">📊 TELEMETRÍA POST-VUELTA (MoTeC / iRacing)</div><div class="mt-legend" id="mt-legend"></div></div>` +
      `<button type="button" class="mt-close" id="mt-close">✕ Cerrar</button>` +
      `</div>` +
      `<div class="mt-summary" id="mt-summary"></div>` +
      `<canvas id="motec-canvas" width="960" height="440"></canvas>` +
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
    const summaryEl = modal.querySelector("#mt-summary");
    const ctx = canvas.getContext("2d");
    const W = canvas.width,
      H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = "#060a14";
    ctx.fillRect(0, 0, W, H);

    const sum = getSessionSummary();
    if (summaryEl) {
      const dSign = sum.ghostDelta > 0.001 ? "+" : "";
      const dCol = sum.ghostDelta < -0.001 ? "#4ade80" : sum.ghostDelta > 0.001 ? "#f87171" : "#cbd5e1";
      summaryEl.innerHTML =
        `<div class="mt-kpi"><span>Sector 1</span><strong>${_fmtSec(sum.bestSectors[0] || sum.lastSectors[0])}</strong></div>` +
        `<div class="mt-kpi"><span>Sector 2</span><strong>${_fmtSec(sum.bestSectors[1] || sum.lastSectors[1])}</strong></div>` +
        `<div class="mt-kpi"><span>Sector 3</span><strong>${_fmtSec(sum.bestSectors[2] || sum.lastSectors[2])}</strong></div>` +
        `<div class="mt-kpi"><span>Vel. Punta</span><strong style="color:#38bdf8">${sum.topSpeedKmh} km/h</strong></div>` +
        `<div class="mt-kpi"><span>Teórica Óptima</span><strong style="color:#c084fc">${_fmtSec(sum.optimalLapTime)}</strong></div>` +
        `<div class="mt-kpi"><span>vs Fantasma</span><strong style="color:${dCol}">${sum.ghostBestTime > 0 ? `${dSign}${sum.ghostDelta.toFixed(3)}s` : "--"}</strong></div>`;
    }

    const curData = _lastLap || (_cur.length >= STRIDE * 4 ? Float32Array.from(_cur) : null);
    const bestData = _bestLap;
    if (legend) {
      const lStr = _lastLapTime > 0 ? _fmtSec(_lastLapTime) : "En curso";
      const bStr = _bestLapTime > 0 ? _fmtSec(_bestLapTime) : "--";
      legend.innerHTML =
        `<span style="color:#38bdf8">━ Última (${lStr})</span>` +
        `<span style="color:#facc15">┅ Mejor/Fantasma (${bStr})</span>` +
        `<span style="color:#4ade80">━ Gas</span>` +
        `<span style="color:#f87171">━ Freno</span>` +
        `<span style="color:#22d3ee">━ Dirección</span>`;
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
      { y: 12, h: 148, label: "VELOCIDAD (km/h)", min: 0, max: 320 },
      { y: 170, h: 100, label: "PEDALES (%)", min: 0, max: 1 },
      { y: 280, h: 74, label: "DIRECCIÓN (VOLANTE)", min: -1, max: 1 },
      { y: 364, h: 64, label: "MARCHA", min: 0, max: 6 },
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
      const span = p.max - p.min || 1;
      for (let i = 0; i < arr.length; i += STRIDE) {
        const x = padL + (arr[i] / maxS) * plotW;
        const v = Math.max(p.min, Math.min(p.max, arr[i + field]));
        const norm = (v - p.min) / span;
        const y = p.y + p.h - norm * (p.h - 18) - 4;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.restore();
    };

    plotLine(bestData, 1, panels[0], "#facc15", true);
    plotLine(curData, 1, panels[0], "#38bdf8", false);
    plotLine(bestData, 2, panels[1], "rgba(74,222,128,0.45)", true);
    plotLine(bestData, 3, panels[1], "rgba(248,113,113,0.45)", true);
    plotLine(curData, 2, panels[1], "#4ade80", false);
    plotLine(curData, 3, panels[1], "#f87171", false);
    plotLine(bestData, 5, panels[2], "rgba(34,211,238,0.4)", true);
    plotLine(curData, 5, panels[2], "#22d3ee", false);
    plotLine(bestData, 4, panels[3], "#facc15", true);
    plotLine(curData, 4, panels[3], "#a78bfa", false);
  }

  /** Abre el modal de telemetría post-vuelta. @returns {void} */
  function open() {
    const m = _ensureModal();
    if (!m) return;
    _draw();
    m.classList.add("is-open");
  }

  /** Cierra el modal de telemetría. @returns {void} */
  function close() {
    if (_modal) _modal.classList.remove("is-open");
  }

  return {
    recordStep,
    onLapComplete,
    resetCurrent,
    getSessionSummary,
    open,
    close,
    hasData: () => !!(_lastLap || _bestLap || _cur.length >= STRIDE * 4),
  };
})();

if (typeof globalThis !== "undefined") globalThis.MotecTelemetry = MotecTelemetry;
if (typeof module !== "undefined" && module.exports) module.exports = MotecTelemetry;
