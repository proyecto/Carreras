"use strict";
/**
 * hud-minimap-panels.js - Secciones de telemetría de vueltas y radar del minimapa HUD.
 * Responsabilidad Única (SRP):
 * - Dibujar la sección de tiempos de vuelta (actual, última y mejor) en el panel del minimapa.
 * - Dibujar el encabezado de circuito y el marcador del jugador sobre el radar del minimapa.
 */

/**
 * Formatea segundos (o milisegundos si > 10000) a formato M:SS.cc.
 * @param {number|null|undefined} s - Tiempo en segundos.
 * @returns {string} Cadena formateada.
 */
function _fmtMinimapLapTime(s) {
  if (s === undefined || s === null || s < 0) return "-:--.--";
  const totalCs = Math.round(s > 10000 ? s : s * 100);
  if (totalCs <= 0) return "0:00.00";
  const min = Math.floor(totalCs / 6000),
    sec = Math.floor((totalCs % 6000) / 100),
    cs = Math.floor(totalCs % 100);
  return `${min}:${sec < 10 ? "0" : ""}${sec}.${cs < 10 ? "0" : ""}${cs}`;
}

/**
 * Renderiza las secciones de telemetría de vueltas y radar de circuito del minimapa vertical.
 * @param {CanvasRenderingContext2D} m - Contexto 2D del minimapa.
 * @param {any} H - Objeto HUD global.
 * @param {any} trk - Circuito activo.
 * @param {number} W - Ancho del canvas.
 * @param {number} r - Radio de escala del HUD.
 * @param {number} padX - Margen horizontal.
 * @param {number} yS1 - Coordenada Y de la sección de tiempos.
 * @param {number} yS2 - Coordenada Y de la sección de radar.
 * @param {number} curLapSec - Tiempo de vuelta actual en segundos.
 * @param {number} lastLapSec - Tiempo de última vuelta en segundos.
 * @param {number} bestLapSec - Mejor tiempo de vuelta en segundos.
 * @param {number} lapCount - Vueltas completadas.
 * @returns {void}
 */
function hudDrawMinimapLapsAndRadar(
  m,
  H,
  trk,
  W,
  r,
  padX,
  yS1,
  yS2,
  curLapSec,
  lastLapSec,
  bestLapSec,
  lapCount,
) {
  // 2. Telemetría de vueltas (Sección 2)
  m.font =
    "600 " +
    Math.round(r * 0.075) +
    'px "Helvetica Neue",Helvetica,Arial,sans-serif';
  m.fillStyle = "rgba(255, 255, 255, 0.45)";
  m.fillText("TIEMPOS DE VUELTA", padX, yS1 + Math.round(r * 0.075));
  m.textAlign = "right";
  m.font =
    "700 " +
    Math.round(r * 0.075) +
    'px "Helvetica Neue",Helvetica,Arial,sans-serif';
  const isPractice =
    typeof GAME !== "undefined" && GAME.sessionMode === "practice";
  const totalLaps =
    !isPractice && typeof GAME !== "undefined" && GAME.totalLaps
      ? GAME.totalLaps
      : null;
  const isFinished = totalLaps && lapCount >= totalLaps;
  const lapNum = isFinished ? totalLaps : lapCount + 1;
  const lapTxt = isFinished
    ? "META · " + totalLaps + "/" + totalLaps
    : "VUELTA " +
      lapNum +
      (totalLaps ? " / " + totalLaps : isPractice ? " · ∞" : "");
  m.fillStyle = isFinished ? "#4ade80" : "#ff5a36";
  m.fillText(lapTxt, W - padX, yS1 + Math.round(r * 0.075));

  const rowStep = Math.round(r * 0.105);
  const rowY0 = yS1 + Math.round(r * 0.175);
  const tRows = [
    { label: "VUELTA", time: curLapSec, col: "#ffffff" },
    { label: "ÚLTIMA", time: lastLapSec, col: "rgba(255, 255, 255, 0.85)" },
    { label: "MEJOR", time: bestLapSec, col: "#c084fc" },
  ];
  for (let i = 0; i < tRows.length; i++) {
    const ry = rowY0 + i * rowStep;
    m.textAlign = "left";
    m.font =
      "700 " +
      Math.round(r * 0.082) +
      'px "Helvetica Neue",Helvetica,Arial,sans-serif';
    m.fillStyle = "rgba(255, 255, 255, 0.50)";
    m.fillText(tRows[i].label, padX, ry);
    m.textAlign = "right";
    m.font =
      "800 " +
      Math.round(r * 0.092) +
      'px "Helvetica Neue",Helvetica,Arial,sans-serif';
    m.fillStyle = tRows[i].col;
    m.fillText(_fmtMinimapLapTime(tRows[i].time), W - padX, ry);
  }

  // 3. Radar Minimapa (Sección 3 ampliada)
  const trackTitle = (trk.spec && (trk.spec.name || trk.spec.id)) || "CIRCUITO";
  m.textAlign = "left";
  m.font =
    "600 " +
    Math.round(r * 0.075) +
    'px "Helvetica Neue",Helvetica,Arial,sans-serif';
  m.fillStyle = "rgba(255, 255, 255, 0.45)";
  m.fillText("CIRCUITO", padX, yS2 + Math.round(r * 0.075));
  m.textAlign = "right";
  m.font =
    "700 " +
    Math.round(r * 0.075) +
    'px "Helvetica Neue",Helvetica,Arial,sans-serif';
  m.fillStyle = "rgba(255, 255, 255, 0.55)";
  m.fillText(trackTitle.toUpperCase(), W - padX, yS2 + Math.round(r * 0.075));

  const cX = H.mapTrans[0],
    cZ = H.mapTrans[1];
  const midTrackX = H.mapTrans[2],
    midTrackZ = H.mapTrans[3];
  const scale = H.mapTrans[4];
  const px = cX + (GS.cx - midTrackX) * scale;
  const py = cZ + (GS.cz - midTrackZ) * scale;

  m.beginPath();
  m.arc(px, py, Math.max(2, r * 0.038), 0, TAU);
  m.fillStyle = "#ff5a36";
  m.fill();
}
