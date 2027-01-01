"use strict";
/**
 * game/hud/hud-dash-mclaren.js - Display cockpit Bosch Motorsport DDU 10 del McLaren 720S GT3 EVO.
 *
 * Responsabilidad Única (SRP):
 * - Renderizar las 4 páginas oficiales del manual iRacing/McLaren (RACE 1, RACE 2, QUALI y
 *   PIT SPEED LIMITER automático con fondo dinámico por exceso de velocidad).
 * - Renderizar los 10 LEDs superiores de cambio (azul óptimo -> rojo/azul corte -> verde pit)
 *   y los 10 LEDs laterales de estado (amarillo bloqueo delantero, verde trasero, azul TC).
 */

/**
 * Formatea segundos en MM:SS:cc o M:SS.cc para el Bosch DDU 10.
 * @param {number} sec Tiempo en segundos.
 * @returns {string}
 */
function _dduFmtLap(sec) {
  if (!Number.isFinite(sec) || sec <= 0) return "00:00:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const cs = Math.floor((sec * 100) % 100);
  return `${m < 10 ? "0" : ""}${m}:${s < 10 ? "0" : ""}${s}:${cs < 10 ? "0" : ""}${cs}`;
}

/**
 * Color térmico/presión oficial McLaren Bosch DDU 10 (azul frío, blanco óptimo, rojo alto).
 * @param {number} val Valor actual.
 * @param {number} lo Umbral inferior óptimo.
 * @param {number} hi Umbral superior óptimo.
 * @returns {string}
 */
function _dduRangeCol(val, lo, hi) {
  if (!Number.isFinite(val)) return "#38bdf8";
  if (val < lo) return "#38bdf8";
  if (val > hi) return "#ef4444";
  return "#f8fafc";
}

/**
 * Dibuja el Bosch Motorsport DDU 10 oficial del McLaren 720S GT3 EVO en el canvas #hdash.
 * @param {CanvasRenderingContext2D} d Contexto 2D del canvas #hdash.
 * @param {number} W Ancho en píxeles.
 * @param {number} Hh Alto en píxeles.
 * @returns {void}
 */
function hudDrawMcLarenBoschDDU10(d, W, Hh) {
  const baseW = 340;
  const baseH = 186;
  d.save();
  d.scale(W / baseW, Hh / baseH);

  const v = typeof VEH !== "undefined" ? VEH : null;
  const rpm = v && v.rpm ? Math.round(v.rpm) : 1805;
  const redline = (typeof CARS !== "undefined" && CARS.active && CARS.active.hud && CARS.active.hud.redlineRpm * 1000) || 8000;
  const kmh = typeof GS !== "undefined" ? GS.speed * 3.6 : 0;
  const gear = v ? (v.gear === 0 ? "R" : v.gear > 0 ? String(v.gear) : "N") : "N";
  const inPit = !!(v && (v.pitLimiter || v.inPitLane || v.pitState === "IN_LANE" || v.pitState === "SERVICING"));
  const pitLim = (typeof TRK !== "undefined" && TRK && TRK.pit && TRK.pit.speedLimitKmh) || 60;

  // Carcasa negra Bosch con marco y franja LED superior/lateral
  d.fillStyle = "#080b10";
  d.fillRect(0, 0, baseW, baseH);

  // 1. 10 LEDs superiores rectangulares horizontales (lógica oficial McLaren pág. 10)
  const rpmRatio = rpm / Math.max(1000, redline);
  for (let i = 0; i < 10; i++) {
    const lx = 78 + i * 19.2;
    let col = "rgba(255,255,255,0.08)";
    if (inPit) {
      col = "#22c55e";
    } else if (rpmRatio >= 0.955) {
      col = i < 3 || i >= 7 ? "#ef4444" : "#38bdf8";
    } else if (rpmRatio >= 0.87) {
      col = "#38bdf8";
    } else if (rpmRatio >= 0.65) {
      const lit = Math.floor(((rpmRatio - 0.65) / 0.22) * 10);
      if (i < lit) col = "#38bdf8";
    }
    d.fillStyle = col;
    d.fillRect(lx, 6, 12, 4.2);
  }

  // 2. 5 LEDs laterales izquierdos + 5 derechos (amarillo bloqueo F, verde bloqueo R, azul TC)
  const wl = (v && v.wheelLocked) || [0, 0, 0, 0];
  const tcOn = !!(v && (v.tcActive > 0.1 || (v.slip && (v.slip[2] > 0.22 || v.slip[3] > 0.22))));
  for (let k = 0; k < 5; k++) {
    const ly = 34 + k * 24;
    let colL = "rgba(255,255,255,0.08)";
    let colR = "rgba(255,255,255,0.08)";
    if (inPit) {
      colL = "#f8fafc";
      colR = "#f8fafc";
    } else {
      if (k === 0 && wl[0]) colL = "#facc15";
      if (k === 0 && wl[1]) colR = "#facc15";
      if (k === 2 && tcOn) colL = "#38bdf8";
      if (k === 4 && wl[2]) colL = "#22c55e";
      if (k === 4 && wl[3]) colR = "#22c55e";
    }
    d.fillStyle = colL;
    d.fillRect(10, ly, 11, 4.2);
    d.fillStyle = colR;
    d.fillRect(baseW - 21, ly, 11, 4.2);
  }

  const txt = (str, x, y, font, col, align = "left") => {
    d.font = font;
    d.fillStyle = col;
    d.textAlign = align;
    d.textBaseline = "middle";
    d.fillText(str, x, y);
  };

  // Área útil TFT central (30..310 x 18..168)
  const sx0 = 30, sy0 = 18, sw = 280, sh = 150;
  if (inPit) {
    // PÁGINA AUTOMÁTICA PIT SPEED LIMITER (Pág. 9: negro / rojo / amarillo / verde)
    const over = kmh - pitLim;
    const bg = over > 20 ? "#090c12" : over > 10 ? "#8f1616" : over > 3 ? "#9a6c08" : "#1c6b27";
    d.fillStyle = bg;
    d.fillRect(sx0, sy0, sw, sh);
    txt("McLaren", sx0 + 10, sy0 + 14, '900 12px "Helvetica Neue", Arial, sans-serif', "#f8fafc");
    txt("720S GT3", sx0 + sw - 10, sy0 + 14, 'italic 900 11px "Helvetica Neue", Arial, sans-serif', "#f8fafc", "right");
    txt(kmh.toFixed(2), sx0 + sw * 0.5, sy0 + 36, '900 32px "Helvetica Neue", Arial, sans-serif', "#ffffff", "center");
    const psi = (i) => (v && v.tyrePressure ? (v.tyrePressure[i] * 14.5038).toFixed(1) : "24.0");
    txt(`FL ${psi(0)}  ${psi(1)} FR`, sx0 + sw * 0.5, sy0 + 62, '700 9.5px "Helvetica Neue", Arial, sans-serif', "#bbf7d0", "center");
    txt(`RL ${psi(2)}  ${psi(3)} RR`, sx0 + sw * 0.5, sy0 + 74, '700 9.5px "Helvetica Neue", Arial, sans-serif', "#bbf7d0", "center");
    txt(gear, sx0 + sw * 0.5, sy0 + 114, '900 54px "Helvetica Neue", Arial, sans-serif', "#ffffff", "center");
    const bb = v && Number.isFinite(v.brakeBias) ? (v.brakeBias * 100).toFixed(1) : "54.0";
    txt("BRAKE BALANCE F", sx0 + 10, sy0 + 96, '700 7.5px "Helvetica Neue", Arial, sans-serif', "#e2e8f0");
    txt(bb, sx0 + 44, sy0 + 112, '800 14px "Helvetica Neue", Arial, sans-serif', "#ffffff", "center");
    const wat = v && Number.isFinite(v.waterTemp) ? Math.round(v.waterTemp) : 82;
    txt("COOLANT TEMP", sx0 + sw - 10, sy0 + 114, '700 7.5px "Helvetica Neue", Arial, sans-serif', "#e2e8f0", "right");
    txt(`${wat}°`, sx0 + sw - 26, sy0 + 128, '800 13px "Helvetica Neue", Arial, sans-serif', _dduRangeCol(wat, 70, 108), "center");
  } else {
    // PÁGINAS RACE 1 / RACE 2 / QUALI (Págs. 7–8)
    d.fillStyle = "#06080d";
    d.fillRect(sx0, sy0, sw, sh);
    const pageIdx =
      v && Number.isFinite(v.dashPage)
        ? v.dashPage % 3
        : typeof GAME !== "undefined" && GAME.sessionMode === "quali"
          ? 2
          : 0;
    const pageName = pageIdx === 2 ? "QUALI" : pageIdx === 1 ? "RACE 2" : "RACE 1";

    // Cabecera oficial: McLaren | MAP TC1 TC2 ABS FUNC | 720S GT3 EVO
    txt("McLaren", sx0 + 8, sy0 + 13, '900 11px "Helvetica Neue", Arial, sans-serif', "#f8fafc");
    const tMap = (v && v.throttleMap) || 1;
    const tcV = v && v.tcLevel !== undefined ? v.tcLevel + 1 : 3;
    const absV = v && v.absLevel !== undefined ? v.absLevel + 1 : 3;
    const hdr = [["MAP", tMap, "#38bdf8"], ["TC1", tcV, "#cbd5e1"], ["TC2", tcV, "#cbd5e1"], ["ABS", absV, "#ef4444"], ["FUNC", 1, "#f59e0b"]];
    hdr.forEach(([k, val, col], idx) => {
      const hx = sx0 + 84 + idx * 24;
      txt(k, hx, sy0 + 8, '700 6.2px "Helvetica Neue", Arial, sans-serif', "#94a3b8", "center");
      txt(String(val), hx, sy0 + 18, '800 11px "Helvetica Neue", Arial, sans-serif', col, "center");
    });
    txt("720S GT3", sx0 + sw - 8, sy0 + 12, 'italic 900 10px "Helvetica Neue", Arial, sans-serif', "#f8fafc", "right");
    txt("EVO", sx0 + sw - 8, sy0 + 21, 'italic 800 7.5px "Helvetica Neue", Arial, sans-serif', "#f97316", "right");

    // Columna central: RPM + Marcha gigante naranja + Velocidad
    txt("RPM", sx0 + sw * 0.5, sy0 + 30, '700 7.5px "Helvetica Neue", Arial, sans-serif', "#94a3b8", "center");
    txt(String(rpm), sx0 + sw * 0.5, sy0 + 42, '800 13px "Helvetica Neue", Arial, sans-serif', "#f8fafc", "center");
    txt(gear, sx0 + sw * 0.5, sy0 + 86, '900 60px "Helvetica Neue", Arial, sans-serif', "#ea580c", "center");
    txt(String(Math.round(kmh)), sx0 + sw * 0.5, sy0 + 126, '800 15px "Helvetica Neue", Arial, sans-serif', "#f8fafc", "center");
    txt("SPEED", sx0 + sw * 0.5, sy0 + 137, '700 7px "Helvetica Neue", Arial, sans-serif', "#94a3b8", "center");

    // Columna izquierda
    const lastLap = typeof LAP !== "undefined" && LAP[1] > 0 ? LAP[1] : 0;
    const bestLap = typeof LAP !== "undefined" && LAP[2] > 0 ? LAP[2] : 0;
    const delta = typeof HUD !== "undefined" && Number.isFinite(HUD.liveDelta) ? HUD.liveDelta : 0;
    const pred = bestLap > 0 ? Math.max(0, bestLap + delta) : 0;
    if (pageIdx === 2) {
      // QUALI: Barra Delta gráfica + Last Lap
      txt("DELTA", sx0 + 46, sy0 + 42, '700 7.5px "Helvetica Neue", Arial, sans-serif', "#94a3b8", "center");
      d.fillStyle = "#1e293b";
      d.fillRect(sx0 + 10, sy0 + 50, 76, 8);
      const dw = Math.min(38, (Math.abs(delta) / 1.5) * 38);
      d.fillStyle = delta <= 0 ? "#22c55e" : "#ef4444";
      d.fillRect(delta <= 0 ? sx0 + 48 - dw : sx0 + 48, sy0 + 50, dw, 8);
      txt(`${delta <= 0 ? "-" : "+"}${Math.abs(delta).toFixed(2)}`, sx0 + 48, sy0 + 68, '800 12px "Helvetica Neue", Arial, sans-serif', delta <= 0 ? "#4ade80" : "#f87171", "center");
      txt("LAST LAPTIME", sx0 + 10, sy0 + 92, '700 7px "Helvetica Neue", Arial, sans-serif', "#94a3b8");
      txt(_dduFmtLap(lastLap), sx0 + 10, sy0 + 104, '800 12px "Helvetica Neue", Arial, sans-serif', "#f8fafc");
    } else {
      txt("PREDICTED LAPTIME", sx0 + 8, sy0 + 38, '700 6.8px "Helvetica Neue", Arial, sans-serif', "#c27803");
      txt(_dduFmtLap(pred), sx0 + 8, sy0 + 50, '800 13px "Helvetica Neue", Arial, sans-serif', "#f8fafc");
      txt("LAP DELTA", sx0 + 8, sy0 + 63, '700 6.8px "Helvetica Neue", Arial, sans-serif', "#c27803");
      txt(`${delta <= 0 ? "-" : "+"}${Math.abs(delta).toFixed(2)}`, sx0 + 8, sy0 + 74, '800 11px "Helvetica Neue", Arial, sans-serif', delta <= 0 ? "#4ade80" : "#f87171");
      txt("LAST LAP", sx0 + 8, sy0 + 88, '700 6.8px "Helvetica Neue", Arial, sans-serif', "#c27803");
      txt(_dduFmtLap(lastLap), sx0 + 8, sy0 + 99, '700 10.5px "Helvetica Neue", Arial, sans-serif', "#f8fafc");
      txt("LAPS", sx0 + 78, sy0 + 88, '700 6.8px "Helvetica Neue", Arial, sans-serif', "#c27803", "right");
      txt(String(v ? v.laps || 0 : 0), sx0 + 78, sy0 + 99, '800 11px "Helvetica Neue", Arial, sans-serif', "#f8fafc", "right");
      const wat = v && Number.isFinite(v.waterTemp) ? Math.round(v.waterTemp) : 82;
      txt("WATER", sx0 + 8, sy0 + 114, '700 6.5px "Helvetica Neue", Arial, sans-serif', "#c27803");
      txt(`${wat}°`, sx0 + 8, sy0 + 126, '800 12px "Helvetica Neue", Arial, sans-serif', _dduRangeCol(wat, 70, 108));
      txt("VOLTS", sx0 + 78, sy0 + 114, '700 6.5px "Helvetica Neue", Arial, sans-serif', "#c27803", "right");
      txt("13.8", sx0 + 78, sy0 + 126, '800 12px "Helvetica Neue", Arial, sans-serif', "#f8fafc", "right");
    }
    // Aviso de daños mecánicos en el Bosch DDU (AERO / SUSP / ENG / BRK)
    if (v && v.damage && typeof DamageSystem !== "undefined") {
      const dmgAlerts = DamageSystem.getDduAlerts(v.damage);
      if (dmgAlerts.length > 0) {
        d.fillStyle = "rgba(220, 38, 38, 0.92)";
        d.fillRect(sx0 + 94, sy0 + 118, 92, 14);
        txt(`DMG: ${dmgAlerts.join(" ")}`, sx0 + 140, sy0 + 128, '800 7.5px "Helvetica Neue", Arial, sans-serif', "#fef08a", "center");
      }
    }

    // Columna derecha (RACE 1: Tyre Data + Fuel | RACE 2: Brake Temp + BB | QUALI: Pred + PSI)
    const rx = sx0 + sw - 8;
    const psi = (i) => (v && v.tyrePressure ? v.tyrePressure[i] * 14.5038 : 24.0);
    const tCore = (i) => (v && v.tyreCoreTemp ? Math.round(v.tyreCoreTemp[i]) : 75);
    if (pageIdx === 1) {
      const bt = (v && v.brakeTemp) || [120, 120, 100, 100];
      txt("BRAKE TEMPERATURE", rx, sy0 + 38, '700 6.8px "Helvetica Neue", Arial, sans-serif', "#c27803", "right");
      txt(`${Math.round(bt[0])}°`, sx0 + 194, sy0 + 56, '800 11px "Helvetica Neue", Arial, sans-serif', _dduRangeCol(bt[0], 220, 680));
      txt(`${Math.round(bt[1])}°`, rx, sy0 + 56, '800 11px "Helvetica Neue", Arial, sans-serif', _dduRangeCol(bt[1], 220, 680), "right");
      txt(`${Math.round(bt[2])}°`, sx0 + 194, sy0 + 82, '800 11px "Helvetica Neue", Arial, sans-serif', _dduRangeCol(bt[2], 220, 680));
      txt(`${Math.round(bt[3])}°`, rx, sy0 + 82, '800 11px "Helvetica Neue", Arial, sans-serif', _dduRangeCol(bt[3], 220, 680), "right");
      const bb = v && Number.isFinite(v.brakeBias) ? (v.brakeBias * 100).toFixed(1) : "54.0";
      txt("BRAKE BALANCE F", rx, sy0 + 106, '700 7px "Helvetica Neue", Arial, sans-serif', "#c27803", "right");
      txt(bb, sx0 + 234, sy0 + 122, '900 16px "Helvetica Neue", Arial, sans-serif', "#f8fafc", "center");
    } else {
      txt("TYRE DATA", rx - 22, sy0 + 38, '700 7px "Helvetica Neue", Arial, sans-serif', "#c27803", "center");
      for (let i = 0; i < 4; i++) {
        const pVal = psi(i);
        const colP = _dduRangeCol(pVal, 26.0, 28.6);
        const cx = i & 1 ? rx : sx0 + 192;
        const cy = i < 2 ? sy0 + 52 : sy0 + 78;
        txt(pVal.toFixed(1), cx, cy, '800 10px "Helvetica Neue", Arial, sans-serif', colP, i & 1 ? "right" : "left");
        txt(`${tCore(i)}°`, cx, cy + 11, '700 9px "Helvetica Neue", Arial, sans-serif', _dduRangeCol(tCore(i), 68, 102), i & 1 ? "right" : "left");
        // 4 bloques visuales centrales de presión (azul frío / verde óptimo / naranja alto)
        d.fillStyle = pVal < 26.0 ? "#38bdf8" : pVal > 28.6 ? "#f97316" : "#22c55e";
        d.fillRect(sx0 + 227 + (i & 1) * 12, i < 2 ? sy0 + 48 : sy0 + 74, 8, 16);
      }
      const fuel = v && Number.isFinite(v.fuel) ? v.fuel : 45.0;
      const used = Math.max(0, ((v && v.fuelMax) || 100) - fuel);
      txt("FUEL USED", sx0 + 192, sy0 + 106, '700 6.5px "Helvetica Neue", Arial, sans-serif', "#c27803");
      txt(used.toFixed(1), sx0 + 192, sy0 + 118, '800 11px "Helvetica Neue", Arial, sans-serif', "#f8fafc");
      txt("FUEL LEVEL", rx, sy0 + 106, '700 6.5px "Helvetica Neue", Arial, sans-serif', "#c27803", "right");
      txt(fuel.toFixed(1), rx, sy0 + 118, '800 11px "Helvetica Neue", Arial, sans-serif', "#f8fafc", "right");
    }
    txt(pageName, sx0 + 8, sy0 + sh - 8, '800 7.5px "Helvetica Neue", Arial, sans-serif', "#94a3b8");
  }

  // Pie de carcasa oficial Motorsport | BOSCH
  txt("Motorsport", sx0 + 4, baseH - 7, '700 7.5px "Helvetica Neue", Arial, sans-serif', "#64748b");
  txt("BOSCH", sx0 + sw - 4, baseH - 7, '900 8px "Helvetica Neue", Arial, sans-serif', "#94a3b8", "right");
  d.restore();
}
