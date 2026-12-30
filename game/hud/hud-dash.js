"use strict";
/**
 * hud-dash.js - Renderizado 2D del display cockpit Porsche DDU (#hdash).
 * Responsabilidad Única (SRP):
 * - Dibujar el cuadro de instrumentos DDU (marcha, RPM, velocidad, neumáticos, combustible y telemetría).
 */
const HUD_DASH_CFG = (typeof window !== 'undefined' && window.__CFG_GAME_HUD_HUD_DASH)
  || (typeof require === 'function' ? (() => { try { return require('../../config/game/hud/hud-dash.json'); } catch { return {}; } })() : {});
const _hdC = HUD_DASH_CFG.hudDrawDash || {};

function hudDrawDash() {
  const H = HUD,
    d = H.dash;
  if (!H.cdash || !d) return;
  const activeCar = typeof CARS !== "undefined" && CARS.active ? CARS.active : null;
  const isRender3D = !!(activeCar && activeCar.dash3d && activeCar.dash3d.render3d && activeCar._screens3D);
  const fitted3D = isRender3D ? true : _syncDashTo3DBezel(H.cdash);
  if (fitted3D && H.cdash.width < 680) {
    H.cdash.width = 680;
    H.cdash.height = 334;
  }
  const W = H.cdash.width,
    Hh = H.cdash.height;
  d.clearRect(0, 0, W, Hh);

  if (
    activeCar &&
    activeCar.dash3d &&
    activeCar.dash3d.theme === "mclaren_bosch_ddu10" &&
    typeof hudDrawMcLarenBoschDDU10 === "function"
  ) {
    hudDrawMcLarenBoschDDU10(d, W, Hh);
    return;
  }

  const baseW = _hdC.baseW ? _hdC.baseW.value : 340;
  const dduH = _hdC.dduH ? _hdC.dduH.value : 155;
  const dduY = fitted3D ? 12 : (_hdC.dduY ? _hdC.dduY.value : 48);
  const totalH = fitted3D ? dduH + 12 : (_hdC.baseH ? _hdC.baseH.value : 203);
  const sx = W / baseW,
    sy = Hh / totalH;
  d.save();
  d.scale(sx, sy);
  if (fitted3D) {
    d.fillStyle = _hdC.dduBg ? _hdC.dduBg.value : "#05080f";
    d.fillRect(0, 0, baseW, totalH);
  }

  // Franja superior transparente (0..48): 16 LEDs de RPM encima de PORSCHE
  const rpm = typeof VEH !== "undefined" && VEH.rpm ? VEH.rpm : 0;
  const maxRpm =
    typeof CARS !== "undefined" &&
    CARS.active &&
    CARS.active.hud &&
    CARS.active.hud.maxRpm
      ? CARS.active.hud.maxRpm * 1000
      : 9000;
  const rpmRatio = Math.max(
    0,
    Math.min(1, (rpm - 2000) / Math.max(1000, maxRpm - 2000)),
  );
  const nLeds = 16;
  const litLeds = Math.round(rpmRatio * nLeds);
  for (let li = 0; li < nLeds; li++) {
    const lx = 74 + li * 14.2;
    const on = li < litLeds;
    const col = li < 5 ? "#38bdf8" : li < 11 ? "#22c55e" : "#ef4444";
    d.beginPath();
    d.arc(lx, 5, 3.2, 0, Math.PI * 2);
    d.fillStyle = on ? col : "rgba(255,255,255,0.06)";
    d.fill();
  }

  // Desplazar el DDU negro debajo de los LEDs de RPM
  d.translate(0, dduY);
  d.fillStyle = _hdC.dduBg ? _hdC.dduBg.value : "#05080f";
  d.fillRect(0, 0, baseW, dduH);

  const box = (x, y, w, h, stroke, fill) => {
    if (fill) {
      d.fillStyle = fill;
      d.fillRect(x, y, w, h);
    }
    d.strokeStyle = stroke;
    d.lineWidth = 1.2;
    d.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  };
  const txt = (str, x, y, font, col, align = "left") => {
    d.font = font.replace(/monospace/g, '"Helvetica Neue", Arial, sans-serif');
    d.fillStyle = col;
    d.textAlign = align;
    d.textBaseline = "middle";
    d.fillText(str, x, y);
  };

  // Cabecera: RACE 1 + Velocidad + Lap + DRY (tipografía bold sans-serif de alta legibilidad)
  txt("RACE 1", 12, 13, '800 10px "Helvetica Neue", Arial, sans-serif', "#ef4444", "left");
  box(134, 4, 72, 20, "#38bdf8", "#0a1220");
  const kmh = typeof GS !== "undefined" ? Math.round(GS.speed * 3.6) : 0;
  txt(String(kmh), 170, 14, '900 16px "Helvetica Neue", Arial, sans-serif', "#ffffff", "center");

  box(210, 5, 66, 16, "#38bdf8", "#0a1220");
  const lapN =
    typeof VEH !== "undefined" && VEH.laps !== undefined ? VEH.laps + 1 : 1;
  const totalLaps =
    typeof GAME !== "undefined" && GAME.sessionMode === "race" && GAME.totalLaps > 0
      ? GAME.totalLaps
      : 0;
  const lapTxt = totalLaps > 0 ? `Lap ${Math.min(lapN, totalLaps)}/${totalLaps}` : `Lap ${lapN}`;
  txt(lapTxt, 243, 13, '800 11px "Helvetica Neue", Arial, sans-serif', "#ffffff", "center");
  box(286, 5, 42, 16, "#64748b", "#0a1220");
  txt("DRY", 307, 13, '800 10px "Helvetica Neue", Arial, sans-serif', "#e2e8f0", "center");

  // Columna izquierda: MAP / AC / THR / FC1
  const leftItems = [
    ["MAP", "4", "#22c55e"],
    ["AC", "0", "#38bdf8"],
    ["THR", "2", "#eab308"],
    ["FC1", "1", "#38bdf8"],
  ];
  leftItems.forEach(([lbl, val, col], idx) => {
    const y = 28 + idx * 22;
    box(8, y, 48, 19, col, "#08101c");
    txt(lbl, 13, y + 9.5, "700 9.5px monospace", "#cbd5e1", "left");
    txt(val, 51, y + 9.5, "700 10px monospace", "#ffffff", "right");
  });

  // Temperaturas y presiones reales de motor (agua y aceite)
  const vEng = typeof VEH !== "undefined" ? VEH : null;
  const oilT = vEng && Number.isFinite(vEng.oilTemp) ? vEng.oilTemp : 82.0;
  const oilP = vEng && Number.isFinite(vEng.oilPress) ? vEng.oilPress : 4.2;
  const watT = vEng && Number.isFinite(vEng.waterTemp) ? vEng.waterTemp : 78.0;
  const watP = vEng && Number.isFinite(vEng.waterPress) ? vEng.waterPress : 1.1;
  const temps = [
    ["Oil temp", oilT.toFixed(1), oilT > 128 ? "#ef4444" : oilT > 115 ? "#fbbf24" : "#ffffff"],
    ["Oil press", oilP.toFixed(2), oilP < 1.2 ? "#ef4444" : "#ffffff"],
    ["Water temp", watT.toFixed(1), watT > 118 ? "#ef4444" : watT > 106 ? "#fbbf24" : "#ffffff"],
    ["Water press", watP.toFixed(1), watP > 2.0 ? "#fbbf24" : "#ffffff"],
  ];
  box(58, 28, 74, 86, "#38bdf8", "#0c192c");
  for (let idx = 0; idx < 4; idx++) {
    const [lbl, val, col] = temps[idx];
    const y = 38 + idx * 21;
    txt(lbl, 60, y, "700 7px sans-serif", "#bae6fd", "left");
    txt(val, 130, y, "800 9.5px monospace", col, "right");
  }

  // Centro: Marcha gigante
  box(134, 28, 72, 80, "#38bdf8", "#060c16");
  const gVal = typeof VEH !== "undefined" ? VEH.gear : 0;
  const gStr = gVal < 0 ? "R" : gVal === 0 ? "N" : String(gVal);
  txt(gStr, 170, 70, "700 54px sans-serif", "#ffffff", "center");

  // Derecha: Laptime + Outlap + Brake Bias
  box(210, 28, 102, 42, "#38bdf8", "#0c192c");
  txt("Laptime", 261, 35, "600 8px sans-serif", "#bae6fd", "center");
  const curLap =
    typeof LAP !== "undefined" && LAP[3] === 1 && typeof VEH !== "undefined"
      ? Math.max(0, VEH.time - LAP[0])
      : 0;
  const cs = Math.min(59999, Math.round(curLap * 100));
  const mn = (cs / 6000) | 0,
    sc = ((cs / 100) | 0) % 60,
    cc = cs % 100;
  const tStr = `${mn}:${sc < 10 ? "0" : ""}${sc}.${cc < 10 ? "0" : ""}${cc}`;
  txt(tStr, 261, 54, "700 17px monospace", "#ffffff", "center");

  box(210, 72, 102, 34, "#38bdf8", "#08101c");
  txt(
    "Time Diff   Pred. Time",
    261,
    79,
    "600 7.5px sans-serif",
    "#94a3b8",
    "center",
  );
  txt("Outlap", 261, 94, "700 11px sans-serif", "#ffffff", "center");

  box(210, 114, 102, 20, "#38bdf8", "#0c192c");
  txt("Brake Bias", 216, 124, "600 8.5px sans-serif", "#bae6fd", "left");
  const bbPct =
    typeof VEH !== "undefined" && VEH.brakeBias !== undefined
      ? `${Math.round(VEH.brakeBias * 100)}%`
      : "62%";
  txt(bbPct, 306, 124, "700 11px monospace", "#ffffff", "right");

  // Inferior izquierda: TC-LA, TC-LO, ABS
  const tcLvl =
    typeof VEH !== "undefined" && VEH.tcLevel !== undefined ? VEH.tcLevel : 3;
  const absLvl =
    typeof VEH !== "undefined" && VEH.absLevel !== undefined ? VEH.absLevel : 3;
  const absLit = typeof VEH !== "undefined" && (VEH.absActive || 0) > 0.25;
  box(58, 117, 46, 17, "#ef4444", "#08101c");
  txt(`TC-LA ${tcLvl}`, 81, 125.5, "700 8.5px monospace", "#ffffff", "center");
  box(106, 117, 46, 17, "#22c55e", "#08101c");
  txt("TC-LO 0", 129, 125.5, "700 8.5px monospace", "#ffffff", "center");
  box(82, 136, 46, 15, absLit ? "#f59e0b" : "#3b82f6", absLit ? "#451a03" : "#08101c");
  txt(`ABS ${absLvl}`, 105, 143.5, "700 8.5px monospace", absLit ? "#fde68a" : "#ffffff", "center");

  // Inferior centro: TYRE 6.30
  box(154, 111, 52, 39, "#eab308", "#08101c");
  txt("TYRE", 180, 117, "700 8px sans-serif", "#facc15", "center");
  txt("6.30  6.30", 180, 129, "700 8.5px monospace", "#ffffff", "center");
  txt("6.30  6.30", 180, 141, "700 8.5px monospace", "#ffffff", "center");

  d.restore();
}
