"use strict";
/*
 * game/hud/hud-telemetry.js
 * Telemetría del cluster digital (actualizada a ~12.5 Hz):
 *   - 4 neumáticos (presión, temp. interna/externa, desgaste y alertas)
 *   - Electrónica (TC · ABS · BB) y temperatura de discos de freno (F/R)
 *   - Banner FIA (bandera amarilla/azul, Track Limits, daños)
 *   - Estadísticas de carrera (posición, vuelta, cronos) y combustible
 */

const HUD_DIGITAL_CFG =
  (typeof window !== "undefined" && window.__CFG_GAME_HUD_HUD_DIGITAL) ||
  (typeof require === "function"
    ? (() => {
        try {
          return require("../../config/game/hud/hud-digital.json");
        } catch {
          return {};
        }
      })()
    : {});
const _hdgC = (HUD_DIGITAL_CFG && HUD_DIGITAL_CFG.hudDigital) || {};
const HUD_TYRE_COMPOUNDS = {
  soft: { lbl: "SOFT", col: "#ef4444" },
  medium: { lbl: "MED", col: "#eab308" },
  hard: { lbl: "HARD", col: "#e2e8f0" },
  wet: { lbl: "WET", col: "#38bdf8" },
};
const _BAR_TO_PSI = 14.5038;

function _imoTempColor(t, opt) {
  if (!Number.isFinite(t)) return "#38bdf8";
  const d = t - opt;
  if (d < -25) return "#38bdf8";
  if (d < -10) return "#67e8f9";
  if (d <= 15) return "#4ade80";
  if (d <= 28) return "#fb923c";
  return "#ef4444";
}

function _setHudText(element, value) {
  if (element && element.textContent !== value) element.textContent = value;
}

function _tyreWearColor(wear) {
  const th = _hdgC.tyreLifeThresholds || { good: 0.72, warn: 0.45, crit: 0.22 };
  const life = 1 - Math.max(0, Math.min(1, wear || 0));
  if (life >= th.good) return "#22c55e";
  if (life >= th.warn) return "#eab308";
  if (life >= th.crit) return "#f97316";
  return "#ef4444";
}

function _formatHudTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return "--:--.---";
  const totalMs = Math.floor(seconds * 1000);
  const hours = Math.floor(totalMs / 3600000);
  const minutes = Math.floor(totalMs / 60000) % 60;
  const wholeSeconds = Math.floor(totalMs / 1000) % 60;
  const milliseconds = totalMs % 1000;
  const pad2 = (value) => String(value).padStart(2, "0");
  const clock =
    hours > 0
      ? `${hours}:${pad2(minutes)}:${pad2(wholeSeconds)}`
      : `${Math.floor(totalMs / 60000)}:${pad2(wholeSeconds)}`;
  return `${clock}.${String(milliseconds).padStart(3, "0")}`;
}

function _tyreAlert(wear, coreTemp, surfaceTemp, optimalTemp) {
  const lifeThresholds = _hdgC.tyreLifeThresholds || { good: 0.72, warn: 0.45, crit: 0.22 };
  const remaining = 1 - Math.max(0, Math.min(1, wear || 0));
  const tempDelta = Math.max(coreTemp || 0, surfaceTemp || 0) - optimalTemp;
  const tempWarnConfig = _hdgC.tyreTempWarnDeltaC;
  const tempCritConfig = _hdgC.tyreTempCritDeltaC;
  const tempWarn = (tempWarnConfig && tempWarnConfig.value) || tempWarnConfig || 20;
  const tempCrit = (tempCritConfig && tempCritConfig.value) || tempCritConfig || 35;
  let tempReason = "";
  let wearReason = "";
  let critical = false;

  if (Number.isFinite(tempDelta) && tempDelta >= tempCrit) {
    tempReason = "temperatura crítica";
    critical = true;
  } else if (Number.isFinite(tempDelta) && tempDelta >= tempWarn) {
    tempReason = "temperatura alta";
  }
  if (remaining <= lifeThresholds.crit) {
    wearReason = "desgaste crítico";
    critical = true;
  } else if (remaining <= lifeThresholds.warn) {
    wearReason = "desgaste alto";
  }
  if (!tempReason && !wearReason) return null;

  const reasons =
    tempReason && wearReason ? `${tempReason} y ${wearReason}` : tempReason || wearReason;
  const label =
    tempReason && wearReason ? "TEMP + DESG." : tempReason ? "TEMP" : "DESG.";
  return {
    level: critical ? "critical" : "warning",
    label,
    title: `${critical ? "Crítico" : "Aviso"}: ${reasons}`,
  };
}

function hudUpdateTelemetry(d, rpm) {
  _setHudText(d.rpmNum, `${rpm} RPM`);

  // 0a. Barra de Delta en tiempo real contra la mejor vuelta (GhostSystem)
  if (d.deltaRow) {
    const curLapT =
      typeof LAP !== "undefined" && LAP[3] === 1
        ? Math.max(0, (VEH.time || 0) - LAP[0])
        : -1;
    const delta =
      curLapT >= 0 &&
      typeof GhostSystem !== "undefined" &&
      typeof GhostSystem.getDelta === "function"
        ? GhostSystem.getDelta(VEH.lapS || 0, curLapT)
        : null;
    if (delta === null || !Number.isFinite(delta)) {
      if (typeof HUD !== "undefined") HUD.liveDelta = null;
      if (d.deltaRow.dataset.state !== "idle") d.deltaRow.dataset.state = "idle";
    } else {
      if (typeof HUD !== "undefined") HUD.liveDelta = delta;
      const state = delta <= 0 ? "faster" : "slower";
      if (d.deltaRow.dataset.state !== state) d.deltaRow.dataset.state = state;
      const sign = delta <= 0 ? "-" : "+";
      _setHudText(d.deltaVal, `${sign}${Math.abs(delta).toFixed(3)}`);
      const pct = Math.min(50, (Math.abs(delta) / 2.0) * 50);
      if (d.deltaFill) {
        d.deltaFill.style.width = `${pct.toFixed(1)}%`;
        d.deltaFill.style.left = delta <= 0 ? `${(50 - pct).toFixed(1)}%` : "50%";
      }
    }
  }

  // 0b. Etiqueta de estado de pista (WET / GREEN / FAST / OPT)
  if (d.trackPill && typeof GAME !== "undefined") {
    const isWet = GAME.weather === "wet";
    const wetFlag = isWet ? "1" : "0";
    if (d.trackPill.dataset.wet !== wetFlag) d.trackPill.dataset.wet = wetFlag;
    if (isWet) {
      _setHudText(d.trackPill, "🌧️ WET");
    } else {
      const g = GAME.trackGrip || 0.97;
      const lbl = g >= 0.995 ? "OPT" : g >= 0.982 ? "FAST" : "GREEN";
      _setHudText(d.trackPill, `${lbl} ${Math.round(g * 100)}%`);
    }
  }

  // 1. Estado de los 4 neumáticos + compuesto
  const compId = VEH.tyreCompound || "medium";
  const comp = HUD_TYRE_COMPOUNDS[compId] || HUD_TYRE_COMPOUNDS.medium;
  if (d.compColor !== comp.col) {
    d.compColor = comp.col;
    d.compDot.style.background = comp.col;
  }
  _setHudText(d.compTxt, comp.lbl);
  const optimalTemp = typeof TyreModel !== "undefined" ? TyreModel.optimalTempFor(VEH) : 85;
  let avgWear = 0;
  for (let i = 0; i < 4; i++) {
    const w = VEH.tyreWear && VEH.tyreWear.length === 4 ? VEH.tyreWear[i] : 0;
    avgWear += w;
    const wearColor = _tyreWearColor(w);
    if (d.twColors[i] !== wearColor) {
      d.twColors[i] = wearColor;
      d.tw[i].style.background = wearColor;
      d.tw[i].style.fill = wearColor;
    }
    const detail = d.wheelDetails[i];
    if (detail) {
      const pressure = VEH.tyrePressure && VEH.tyrePressure[i];
      const coreTemp = VEH.tyreCoreTemp && VEH.tyreCoreTemp[i];
      const surfaceTemp = VEH.tyreSurfaceTemp && VEH.tyreSurfaceTemp[i];
      const alert = _tyreAlert(w, coreTemp, surfaceTemp, optimalTemp);
      const alertLevel = alert ? alert.level : "";
      if (detail.wheel.dataset.alert !== alertLevel) detail.wheel.dataset.alert = alertLevel;
      _setHudText(detail.alert, alert ? alert.label : "");
      const alertTitle = alert ? alert.title : "";
      if (detail.alertTitle !== alertTitle) {
        detail.alertTitle = alertTitle;
        detail.alert.title = alertTitle;
        detail.alert.setAttribute("aria-label", alertTitle);
      }
      _setHudText(detail.comp, comp.lbl);
      if (detail.compColor !== comp.col) {
        detail.compColor = comp.col;
        detail.comp.style.color = comp.col;
      }
      const psiVal = Number.isFinite(pressure) ? pressure * _BAR_TO_PSI : NaN;
      _setHudText(detail.pressure, Number.isFinite(psiVal) ? psiVal.toFixed(1) : "--");
      if (detail.pressure && Number.isFinite(psiVal)) {
        detail.pressure.style.color =
          psiVal >= 26.5 && psiVal <= 28.5
            ? "#4ade80"
            : psiVal < 26.5
              ? "#38bdf8"
              : "#fb923c";
      }
      _setHudText(detail.core, Number.isFinite(coreTemp) ? `${Math.round(coreTemp)}°` : "--");
      _setHudText(detail.surface, Number.isFinite(surfaceTemp) ? `${Math.round(surfaceTemp)}°` : "--");
      _setHudText(detail.wear, `${Math.max(0, Math.round((1 - w) * 100))}%`);
      if (detail.imo && VEH.tyreIMO && VEH.tyreIMO.length === 12) {
        const k3 = i * 3;
        for (let z = 0; z < 3; z++) {
          const cell = detail.imo[z];
          if (!cell) continue;
          const tz = VEH.tyreIMO[k3 + z];
          _setHudText(cell, Number.isFinite(tz) ? `${Math.round(tz)}°` : "--");
          cell.style.background = _imoTempColor(tz, optimalTemp);
        }
      }
      if (detail.wearColor !== wearColor) {
        detail.wearColor = wearColor;
        detail.wear.style.color = wearColor;
      }
    }
  }
  avgWear *= 0.25;
  _setHudText(d.tyrePct, `${Math.max(0, Math.round((1 - avgWear) * 100))}%`);

  // Temperaturas de motor (aceite y agua) junto al diagrama del coche
  if (d.engOil) {
    const oilT = Number.isFinite(VEH.oilTemp) ? VEH.oilTemp : 82.0;
    _setHudText(d.engOil, `${Math.round(oilT)}°C`);
    const oilCol = oilT > 128 ? "#ef4444" : oilT > 115 ? "#fbbf24" : oilT < 65 ? "#38bdf8" : "#4ade80";
    if (d.engOilCol !== oilCol) {
      d.engOilCol = oilCol;
      d.engOil.style.color = oilCol;
    }
  }
  if (d.engWater) {
    const watT = Number.isFinite(VEH.waterTemp) ? VEH.waterTemp : 78.0;
    _setHudText(d.engWater, `${Math.round(watT)}°C`);
    const watCol = watT > 118 ? "#ef4444" : watT > 106 ? "#fbbf24" : watT < 65 ? "#38bdf8" : "#4ade80";
    if (d.engWaterCol !== watCol) {
      d.engWaterCol = watCol;
      d.engWater.style.color = watCol;
    }
  }

  // Diagrama cenital de daño por zona [FL, FR, L, R, RL, RR]
  if (VEH.retired && d.fiaBanner) {
    if (d.lastFiaKey !== "DNF") {
      d.lastFiaKey = "DNF";
      d.fiaBanner.dataset.state = "penalty";
      _setHudText(d.fiaBanner, "⛔ ELIMINADO (DNF) — DAÑO IRREPARABLE · PULSA R PARA REINICIAR");
    }
  }
  if (d.dz && d.dz.length === 6) {
    const zArr = (VEH.damage && VEH.damage.zones) || [
      (VEH.damage && VEH.damage.front) || 0,
      (VEH.damage && VEH.damage.front) || 0,
      (VEH.damage && VEH.damage.suspL) || 0,
      (VEH.damage && VEH.damage.suspR) || 0,
      (VEH.damage && VEH.damage.rear) || 0,
      (VEH.damage && VEH.damage.rear) || 0,
    ];
    const zNames = ["Morro Izq.", "Morro Der.", "Lateral Izq.", "Lateral Der.", "Trasera Izq.", "Trasera Der."];
    for (let z = 0; z < 6; z++) {
      const dmg = Math.max(0, Math.min(1, zArr[z] || 0));
      const col = dmg < 0.01 ? "#334155" : dmg < 0.3 ? "#facc15" : dmg < 0.65 ? "#f97316" : "#ef4444";
      if (d.dzColors[z] !== col) {
        d.dzColors[z] = col;
        d.dz[z].style.fill = col;
      }
      const pct = Math.round(dmg * 100);
      d.dz[z].setAttribute("title", `${zNames[z]}: ${pct}% daño`);
    }
  }

  // 2. Electrónica (TC / ABS / Brake Bias) y temperatura de discos F/R
  if (d.raceStats.elec) {
    const tcVal = VEH.tcLevel !== undefined ? VEH.tcLevel : 3;
    const absVal = VEH.absLevel !== undefined ? VEH.absLevel : 3;
    const bbVal = Math.round((VEH.brakeBias !== undefined ? VEH.brakeBias : 0.62) * 100);
    const anyLock =
      VEH.wheelLocked &&
      (VEH.wheelLocked[0] || VEH.wheelLocked[1] || VEH.wheelLocked[2] || VEH.wheelLocked[3]);
    const absTag = anyLock ? "LOCK" : (VEH.absActive || 0) > 0.25 ? "ABS*" : String(absVal);
    _setHudText(d.raceStats.elec, `${tcVal} · ${absTag} · ${bbVal}%`);
    const elecCol = anyLock ? "#ef4444" : (VEH.absActive || 0) > 0.25 ? "#f59e0b" : "#e2e8f0";
    if (d.raceStats.elec.style.color !== elecCol) d.raceStats.elec.style.color = elecCol;
  }
  if (d.raceStats.brakes && VEH.brakeTemp) {
    const tF = Math.round((VEH.brakeTemp[0] + VEH.brakeTemp[1]) * 0.5);
    const tR = Math.round((VEH.brakeTemp[2] + VEH.brakeTemp[3]) * 0.5);
    _setHudText(d.raceStats.brakes, `${tF}° / ${tR}°`);
    const bTh = _hdgC.brakeTempThresholds || { cold: 200, warn: 660, fade: 760 };
    const tMax = Math.max(tF, tR);
    const brkCol =
      tMax > bTh.fade ? "#ef4444" : tMax > bTh.warn ? "#f59e0b" : tMax < bTh.cold ? "#38bdf8" : "#4ade80";
    if (d.raceStats.brakes.style.color !== brkCol) d.raceStats.brakes.style.color = brkCol;
  }

  // 3. Banner FIA (bandera amarilla/azul, Track Limits y daños reparables, textos desde i18n.json)
  if (d.fiaBanner) {
    const _t = (k, fb) => (typeof I18N !== "undefined" && I18N.t ? I18N.t(k) || fb : fb);
    let fiaState = "none";
    let fiaText = "";
    const dmg = VEH.damage;
    const dmgMax = dmg
      ? Math.max(
          dmg.bodywork || 0,
          dmg.front || 0,
          dmg.rear || 0,
          dmg.cooling || 0,
          dmg.suspL || 0,
          dmg.suspR || 0,
          dmg.engine || 0,
          dmg.brakes || 0,
          dmg.gearbox || 0,
        )
      : 0;
    const puncIdx =
      dmg && typeof DamageSystem !== "undefined" ? DamageSystem.getPuncturedWheel(dmg) : -1;
    if (VEH.retired || VEH.beached) {
      fiaState = "penalty";
      const isPrac = typeof GAME !== "undefined" && GAME.sessionMode === "practice";
      const reason = VEH.dsqReason || (VEH.beached ? "EMPANZADO EN GRAVA" : "DAÑO IRREPARABLE");
      fiaText = isPrac
        ? `⛔ ABANDONO (DNF) — ${reason} · PULSA R PARA VOLVER A PISTA`
        : `⛔ ABANDONO (DNF) — ${reason} · CARRERA TERMINADA, SIMULANDO RESULTADOS...`;
    } else if (puncIdx >= 0) {
      fiaState = "penalty";
      const wLbl = ["FL", "FR", "RL", "RR"][puncIdx];
      const isBlow = dmg.puncture[puncIdx] >= 2;
      fiaText = isBlow
        ? `🛞 REVENTÓN ${wLbl} · VUELVE DESPACIO A BOXES (CAMBIO DE GOMAS)`
        : `🛞 PINCHAZO LENTO ${wLbl} · PRESIÓN CAYENDO · ENTRA A BOXES`;
    } else if (dmg && dmg.meatball) {
      fiaState = "penalty";
      const left = Math.max(1, dmg.meatballLaps || 1);
      fiaText = `🟠⚫ BANDERA MEATBALL · DAÑO MECÁNICO OBLIGATORIO · BOX EN ${left} VUELTA${left > 1 ? "S" : ""}`;
    } else if (VEH.activeFlag === 1) {
      fiaState = "yellow";
      fiaText = _t("hud_flag_yellow", "⚠ BANDERA AMARILLA · PELIGRO EN PISTA");
    } else if (VEH.activeFlag === 2) {
      fiaState = "blue";
      fiaText = _t("hud_flag_blue", "BANDERA AZUL · COCHE MÁS RÁPIDO DETRÁS");
    } else if (VEH.trackLimitToastTimer > 0 && VEH.trackLimitToast) {
      fiaState = "penalty";
      fiaText = VEH.trackLimitToast;
    } else if (dmgMax >= 0.12) {
      fiaState = "damage";
      const pct = Math.min(100, Math.round(dmgMax * 100));
      const critTags = [];
      if ((dmg.cooling || 0) >= 0.14) critTags.push("RADIADOR");
      if ((dmg.engine || 0) >= 0.12) critTags.push("MOTOR");
      if ((dmg.suspL || 0) >= 0.16 || (dmg.suspR || 0) >= 0.16) critTags.push("DIR/SUSP");
      if ((dmg.gearbox || 0) >= 0.14) critTags.push("CAJA");
      if ((dmg.brakes || 0) >= 0.14) critTags.push("FRENOS");
      if ((dmg.front || 0) >= 0.14 || (dmg.rear || 0) >= 0.14) critTags.push("AERO");
      if (critTags.length === 0) {
        fiaText = `🔧 CHAPA TOCADA ${pct}% (VEL. PUNTA) · DIRECCIÓN OK`;
      } else if (critTags.length === 1 && critTags[0] === "RADIADOR") {
        fiaText = `🌡️ RADIADOR ${Math.round((dmg.cooling || 0) * 100)}% · VIGILA AGUA/ACEITE (LIFT & COAST)`;
      } else {
        fiaText = `🔧 DAÑO ${pct}% (${critTags.slice(0, 3).join("/")}) · REPARA EN BOXES`;
      }
    }
    const fiaKey = fiaState + "|" + fiaText;
    if (d.lastFiaKey !== fiaKey) {
      d.lastFiaKey = fiaKey;
      d.fiaBanner.dataset.state = fiaState;
      _setHudText(d.fiaBanner, fiaText);
    }
  }
  if (d.raceStats.current) {
    const invCol = VEH.lapInvalid ? "#f87171" : "#f8fafc";
    if (d.raceStats.current.style.color !== invCol) d.raceStats.current.style.color = invCol;
  }

  // 4. Posición, vuelta y cronos
  const trackLength = typeof TRK !== "undefined" && Number.isFinite(TRK.L) ? TRK.L : 0;
  const playerProgress = (VEH.laps || 0) * trackLength + (VEH.lapS || 0);
  let position = 1;
  let carCount = 1;
  if (typeof GAME === "undefined" || GAME.rivalEnabled !== false) {
    const rivals =
      typeof gridManagerInstance !== "undefined" && gridManagerInstance && gridManagerInstance.rivals;
    if (rivals && rivals.length) {
      for (let i = 0; i < rivals.length; i++) {
        const rival = rivals[i];
        if (!rival || !rival.veh) continue;
        carCount++;
        if ((rival.veh.laps || 0) * trackLength + (rival.veh.lapS || 0) > playerProgress) position++;
      }
    } else if (typeof VEH_RIVAL !== "undefined" && typeof CARS !== "undefined" && CARS.rival) {
      carCount++;
      if ((VEH_RIVAL.laps || 0) * trackLength + (VEH_RIVAL.lapS || 0) > playerProgress) position++;
    }
  }
  _setHudText(d.raceStats.position, `P${position} / ${carCount}`);

  const isPractice = typeof GAME !== "undefined" && GAME.sessionMode === "practice";
  const totalLaps = !isPractice && typeof GAME !== "undefined" && Number.isFinite(GAME.totalLaps) ? GAME.totalLaps : 0;
  const currentLap = Math.max(1, (VEH.laps || 0) + 1);
  _setHudText(
    d.raceStats.lap,
    isPractice
      ? `${currentLap} / ∞`
      : `${totalLaps ? Math.min(currentLap, totalLaps) : currentLap} / ${totalLaps || "--"}`,
  );

  const timingActive = typeof LAP !== "undefined" && LAP[3] === 1;
  let bestLap = timingActive && LAP[2] > 0 ? LAP[2] : NaN;
  let bestPrefix = "";
  if (!Number.isFinite(bestLap) && typeof PersonalBest !== "undefined" && typeof TRK !== "undefined" && TRK && TRK.id) {
    if (d._pbTrackId !== TRK.id) {
      d._pbTrackId = TRK.id;
      const pb = PersonalBest.get(TRK.id);
      d._pbLapTime = pb && Number.isFinite(pb.lapTime) ? pb.lapTime : NaN;
    }
    if (Number.isFinite(d._pbLapTime)) {
      bestLap = d._pbLapTime;
      bestPrefix = "PB ";
    }
  } else if (Number.isFinite(bestLap) && typeof TRK !== "undefined" && TRK && TRK.id) {
    d._pbTrackId = TRK.id;
    if (!Number.isFinite(d._pbLapTime) || bestLap < d._pbLapTime) d._pbLapTime = bestLap;
  }
  const lapStart = timingActive && Number.isFinite(LAP[0]) ? LAP[0] : NaN;
  const raceStart =
    typeof GAME !== "undefined" && Number.isFinite(GAME.raceStartTime) ? GAME.raceStartTime : lapStart;
  _setHudText(d.raceStats.best, bestPrefix + _formatHudTime(bestLap));
  _setHudText(d.raceStats.current, _formatHudTime(timingActive ? Math.max(0, VEH.time - lapStart) : NaN));
  _setHudText(d.raceStats.elapsed, _formatHudTime(timingActive ? Math.max(0, VEH.time - raceStart) : NaN));

  // 5. Combustible
  const fuel = typeof VEH.fuel === "number" ? VEH.fuel : 50;
  const fMax = VEH.fuelMax || 100;
  const pct = Math.max(0, Math.min(100, (fuel / fMax) * 100));
  const fuelScale = Math.round(pct * 10) / 1000;
  const empty = fuel <= 0.05;
  const low = fuel < 8;
  const col = empty ? "#ef4444" : low ? "#f59e0b" : "#38bdf8";
  _setHudText(d.fuelTop, empty ? "SIN GAS" : `⛽ ${fuel.toFixed(1)} L`);
  if (d.lastFuelCol !== col) {
    d.lastFuelCol = col;
    d.fuelTop.style.color = col;
    d.fuelBar.style.background = col;
  }
  if (d.lastFuelScale !== fuelScale) {
    d.lastFuelScale = fuelScale;
    d.fuelBar.style.transform = `scaleX(${fuelScale.toFixed(3)})`;
  }
  _setHudText(d.fuelSub, empty ? "Entra a boxes" : `~${(fuel / 3.0).toFixed(1)} v.`);
  const borderCol = empty
    ? "rgba(239,68,68,0.85)"
    : low
      ? "rgba(245,158,11,0.65)"
      : "rgba(255,255,255,0.14)";
  if (d.lastBorderCol !== borderCol) {
    d.lastBorderCol = borderCol;
    d.el.style.borderColor = borderCol;
  }
}
