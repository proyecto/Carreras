"use strict";
// Clasificación, relojes (velocidad/RPM) y visibilidad del HUD
const HUD_GAUGES_CFG =
  (typeof window !== "undefined" && window.__CFG_GAME_HUD_HUD_GAUGES) ||
  (typeof require === "function"
    ? (() => {
        try {
          return require("../../config/game/hud/hud-gauges.json");
        } catch {
          return {};
        }
      })()
    : {});
const _hgC = HUD_GAUGES_CFG.hudDrawLeaderboard || {};
function _resolveSectorStatus(veh, bestSectors) {
  const out = [0, 0, 0];
  if (!veh || !veh.sectorTimes) return out;
  for (let s = 0; s < 3; s++) {
    const t = veh.sectorTimes[s];
    if (!(t > 0)) {
      out[s] = 0;
      continue;
    }
    if (bestSectors && t <= bestSectors[s] + 1e-4) {
      out[s] = 3; // Morado: récord de la sesión
    } else if (veh.sectorBest && veh.sectorBest[s] > 0 && t <= veh.sectorBest[s] + 1e-4) {
      out[s] = 2; // Verde: mejor personal
    } else {
      out[s] = veh.sectorStatus ? veh.sectorStatus[s] || 1 : 1; // Amarillo
    }
  }
  return out;
}

function hudDrawLeaderboard() {
  const H = HUD;
  if (!H.cp || !H.p) return;
  const r = H.L[3],
    W = H.cp.width,
    Hh = H.cp.height;
  const trk = typeof TRK !== "undefined" ? TRK : null;
  if (!trk) return;

  const bestSectors =
    typeof GAME !== "undefined" && GAME && Array.isArray(GAME.bestSectors)
      ? GAME.bestSectors
      : null;
  const curProg = typeof VEH !== "undefined" ? VEH.laps * trk.L + VEH.lapS : 0;
  const pCarName =
    typeof CAR !== "undefined" && CAR && (CAR.name || CAR.id)
      ? CAR.name || CAR.id
      : typeof CARS !== "undefined" && CARS.active && CARS.active.name
        ? CARS.active.name
        : "GT3";
  const pDriverName =
    typeof I18N !== "undefined" ? I18N.t("hud_player_name") || "TÚ" : "TÚ";
  const pBestLap = typeof LAP !== "undefined" && LAP[2] > 0 ? LAP[2] : -1;
  const pLastLap = typeof LAP !== "undefined" && LAP[1] > 0 ? LAP[1] : -1;
  const pSectorStatus =
    typeof VEH !== "undefined"
      ? _resolveSectorStatus(VEH, bestSectors)
      : [0, 0, 0];

  const allCars = [
    {
      isPlayer: true,
      driverName: pDriverName,
      carName: pCarName,
      prog: curProg,
      curLap:
        typeof LAP !== "undefined" && LAP[3] === 1 && typeof VEH !== "undefined"
          ? Math.max(0, VEH.time - LAP[0])
          : 0,
      bestLap: pBestLap,
      lastLap: pLastLap,
      curSector: typeof VEH !== "undefined" ? VEH.curSector | 0 : 0,
      startedLine: typeof VEH !== "undefined" ? !!VEH.startedLine : false,
      sectorStatus: pSectorStatus,
      col: "#ff5a36",
    },
  ];

  if (typeof GAME === "undefined" || GAME.rivalEnabled !== false) {
    if (
      typeof gridManagerInstance !== "undefined" &&
      gridManagerInstance.rivals &&
      gridManagerInstance.rivals.length
    ) {
      for (let i = 0; i < gridManagerInstance.rivals.length; i++) {
        const rCar = gridManagerInstance.rivals[i];
        if (rCar && rCar.veh) {
          const prog = rCar.veh.laps * trk.L + rCar.veh.lapS;
          allCars.push({
            isPlayer: false,
            driverName: rCar.driverName || rCar.name || `Rival #${i + 1}`,
            carName:
              rCar.carName ||
              (rCar.model && (rCar.model.name || rCar.model.id)) ||
              "GT3",
            prog: prog,
            bestLap: rCar.bestLapTime > 0 ? rCar.bestLapTime : -1,
            lastLap: rCar.lastLapTime > 0 ? rCar.lastLapTime : -1,
            curSector: rCar.veh.curSector | 0,
            startedLine: !!rCar.veh.startedLine,
            sectorStatus: _resolveSectorStatus(rCar.veh, bestSectors),
            col: rCar.col || "#facc15",
          });
        }
      }
    } else if (
      typeof VEH_RIVAL !== "undefined" &&
      typeof CARS !== "undefined" &&
      CARS.rival
    ) {
      const rCarObj = CARS.rival;
      const prog = VEH_RIVAL.laps * trk.L + VEH_RIVAL.lapS;
      allCars.push({
        isPlayer: false,
        driverName: "Rival #1",
        carName: rCarObj.name || rCarObj.id || "GT3",
        prog: prog,
        bestLap: -1,
        lastLap: -1,
        curSector: VEH_RIVAL.curSector | 0,
        startedLine: !!VEH_RIVAL.startedLine,
        sectorStatus: _resolveSectorStatus(VEH_RIVAL, bestSectors),
        col: rCarObj.accent || "#38bdf8",
      });
    }
  }

  allCars.sort((a, b) => b.prog - a.prog);
  const totalLaps =
    typeof GAME !== "undefined" && GAME.totalLaps ? GAME.totalLaps : null;
  const sectorInfo =
    typeof VEH !== "undefined"
      ? {
          curSector: VEH.curSector | 0,
          startedLine: !!VEH.startedLine,
          liveTime:
            VEH.startedLine && VEH.sectorStartTime > 0
              ? Math.max(0, VEH.time - VEH.sectorStartTime)
              : -1,
          times: VEH.sectorTimes || [-1, -1, -1],
          status: pSectorStatus,
        }
      : null;

  if (typeof HudComponents !== "undefined" && HudComponents.LeaderboardTower) {
    HudComponents.LeaderboardTower.draw(
      H.p,
      r,
      Hh,
      W,
      allCars,
      totalLaps,
      sectorInfo,
    );
  }
}

// Invocado en cada frame: lee el estado (hudRead) y redibuja solo los cambios (hudDraw)
function hudFrame() {
  hudRead();
  hudDraw();
}
function hudRead() {
  const V = HUD.V,
    L = HUD.L,
    v = VEH,
    mK = L[8] || 2000,
    mR = L[9] || 7000;
  let kmh = GS.speed * 36;
  if (kmh > mK) kmh = mK;
  let rpm = v.rpm;
  if (rpm > mR) rpm = mR;
  V[0] = kmh;
  V[1] = rpm;
  V[2] = v.gear;
  V[3] = LAP[3] === 1 ? (v.time - LAP[0]) * 100 : 0;
  V[4] = LAP[1] > 0 ? LAP[1] * 100 : -1;
  V[5] = LAP[2] > 0 ? LAP[2] * 100 : -1;
}

function hudDraw() {
  const hdCfg = HUD_GAUGES_CFG.hudDraw || {};
  const isCockpit =
    typeof GS !== "undefined" &&
    GS.cam === (hdCfg.cockpitCamId ? hdCfg.cockpitCamId.value : 3);
  if (HUD.cmirror && HUD.vis) {
    HUD.cmirror.style.display = "block";
  }
  if (HUD.cdash) {
    HUD.cdash.style.display = HUD.vis && isCockpit ? "block" : "none";
    if (HUD.vis && isCockpit) hudDrawDash();
  }
  if (
    typeof document !== "undefined" &&
    document.body &&
    typeof VEH !== "undefined"
  ) {
    const showBeached = !!(HUD.vis && VEH.beached);
    if (showBeached !== !!HUD._beachedShown) {
      HUD._beachedShown = showBeached;
      if (!HUD.cbeached) {
        const el = document.createElement("div");
        el.id = "hbeached";
        el.style.cssText =
          "position:fixed;top:14%;left:50%;transform:translateX(-50%);z-index:45;" +
          "padding:10px 22px;border-radius:6px;background:rgba(180,28,20,0.92);" +
          "border:1px solid rgba(255,190,80,0.85);color:#fff;font:700 15px/1.3 'Helvetica Neue',Arial,sans-serif;" +
          "letter-spacing:0.06em;text-transform:uppercase;box-shadow:0 6px 24px rgba(0,0,0,0.55);" +
          "pointer-events:none;text-align:center;";
        el.textContent = "EMPANZADO EN LA GRAVA — Pulsa R para volver a pista";
        document.body.appendChild(el);
        HUD.cbeached = el;
      }
      HUD.cbeached.style.display = showBeached ? "block" : "none";
    }
    if (typeof PitSystem !== "undefined") PitSystem.updateHud(HUD.vis);
  }
  const H = HUD,
    K = H.K,
    V = H.V;
  // Relojes analógicos (#hg) retirados; solo actualizamos los cachés de vuelta y dibujamos el HUD digital
  const cur = V[3],
    last = V[4],
    best = V[5];
  if (cur !== K[4] || last !== K[5] || best !== K[6]) {
    K[4] = cur;
    K[5] = last;
    K[6] = best;
    // El cronómetro superior (#ht) ha sido retirado porque toda la información de vuelta
    // ahora reside de forma unificada en el HUD lateral (HudComponents.LapTelemetry).
  }

  // Dibuja la columna lateral izquierda (curva, telemetría y minimapa), derecha (clasificación) y HUD digital
  if (H.vis) {
    hudDrawMinimap();
    hudDrawLeaderboard();
    hudUpdateDigitalCluster();
  }
}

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
};
let _dig = null;
let _digLastCam = -1;

function _setHudText(element, value) {
  if (element.textContent !== value) element.textContent = value;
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
  const lifeThresholds = _hdgC.tyreLifeThresholds || {
    good: 0.72,
    warn: 0.45,
    crit: 0.22,
  };
  const remaining = 1 - Math.max(0, Math.min(1, wear || 0));
  const tempDelta = Math.max(coreTemp || 0, surfaceTemp || 0) - optimalTemp;
  const tempWarnConfig = _hdgC.tyreTempWarnDeltaC;
  const tempCritConfig = _hdgC.tyreTempCritDeltaC;
  const tempWarn =
    (tempWarnConfig && tempWarnConfig.value) || tempWarnConfig || 20;
  const tempCrit =
    (tempCritConfig && tempCritConfig.value) || tempCritConfig || 35;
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
    tempReason && wearReason
      ? `${tempReason} y ${wearReason}`
      : tempReason || wearReason;
  const label =
    tempReason && wearReason ? "TEMP + DESG." : tempReason ? "TEMP" : "DESG.";
  return {
    level: critical ? "critical" : "warning",
    label,
    title: `${critical ? "Crítico" : "Aviso"}: ${reasons}`,
  };
}

function _ensureDigitalCluster() {
  if (_dig || typeof document === "undefined") return _dig;
  const el = document.createElement("div");
  el.id = "hdigital";
  el.className = "cam-chase";
  let ledsHtml = "";
  for (let i = 0; i < 18; i++) ledsHtml += `<span class="hd-led"></span>`;
  el.innerHTML =
    `<div class="hd-rpm-row">` +
    `<div class="hd-leds">${ledsHtml}</div>` +
    `<span class="hd-rpm-num">0 RPM</span>` +
    `</div>` +
    `<div class="hd-main">` +
    `<div class="hd-tyres">` +
    `<div class="hd-tyre-grid">` +
    `<span class="hd-tw" data-w="0"></span><span class="hd-tw" data-w="1"></span>` +
    `<span class="hd-tw" data-w="2"></span><span class="hd-tw" data-w="3"></span>` +
    `</div>` +
    `<div class="hd-tyre-meta">` +
    `<span class="hd-comp"><span class="hd-comp-dot"></span><span class="hd-comp-txt">MED</span></span>` +
    `<span class="hd-tyre-pct">100%</span>` +
    `</div>` +
    `</div>` +
    `<div class="hd-center">` +
    `<div class="hd-pedals">` +
    `<span class="hd-pbar"><span class="hd-pfill is-brk"></span></span>` +
    `<span class="hd-pbar"><span class="hd-pfill is-thr"></span></span>` +
    `</div>` +
    `<div class="hd-gear">N</div>` +
    `<div class="hd-spd-wrap"><span class="hd-spd">0</span><span class="hd-unit">KM/H</span></div>` +
    `</div>` +
    `<div class="hd-fuel">` +
    `<span class="hd-fuel-top">⛽ 50.0 L</span>` +
    `<div class="hd-fuel-track"><div class="hd-fuel-bar"></div></div>` +
    `<span class="hd-fuel-sub">~16.7 v.</span>` +
    `</div>` +
    `</div>` +
    `<div class="hd-race-stats" aria-label="Datos de carrera">` +
    `<div class="hd-race-stat"><span class="hd-race-label">POSICIÓN</span><strong data-stat="position">P1 / 1</strong></div>` +
    `<div class="hd-race-stat"><span class="hd-race-label">VUELTA</span><strong data-stat="lap">1 / --</strong></div>` +
    `<div class="hd-race-stat"><span class="hd-race-label">MEJOR VUELTA</span><strong data-stat="best">--:--.---</strong></div>` +
    `<div class="hd-race-stat"><span class="hd-race-label">TIEMPO TOTAL</span><strong data-stat="elapsed">--:--.---</strong></div>` +
    `<div class="hd-race-stat"><span class="hd-race-label">VUELTA ACTUAL</span><strong data-stat="current">--:--.---</strong></div>` +
    `<div class="hd-race-stat" title="T: TC · Y: ABS · [ / ]: Brake Bias"><span class="hd-race-label">TC · ABS · BB</span><strong data-stat="elec">3 · 3 · 62%</strong></div>` +
    `<div class="hd-race-stat" title="Temperatura de discos de freno Delantero / Trasero"><span class="hd-race-label">FRENOS F/R</span><strong data-stat="brakes">120° / 120°</strong></div>` +
    `</div>` +
    `<div class="hd-tyre-details" aria-label="Telemetría individual de neumáticos">` +
    ["FL", "FR", "RL", "RR"]
      .map(
        (wheel) =>
          `<div class="hd-wheel" title="Presión en bar, temperatura interna y exterior en °C, y desgaste">` +
          `<div class="hd-wheel-head"><span class="hd-wheel-label">${wheel}</span><span class="hd-wheel-alert" aria-live="polite"></span><span class="hd-wheel-comp">MEDIO</span></div>` +
          `<div class="hd-wheel-metrics">` +
          `<div class="hd-wheel-metric"><span>Presión</span><strong><span data-field="pressure">1.40</span> bar</strong></div>` +
          `<div class="hd-wheel-metric"><span>Int.</span><strong data-field="core">20 °C</strong></div>` +
          `<div class="hd-wheel-metric"><span>Ext.</span><strong data-field="surface">20 °C</strong></div>` +
          `<div class="hd-wheel-metric"><span>Desgaste</span><strong data-field="wear">100%</strong></div>` +
          `</div>` +
          `</div>`,
      )
      .join("") +
    `</div>`;
  document.body.appendChild(el);
  _dig = {
    el,
    leds: el.querySelectorAll(".hd-led"),
    rpmNum: el.querySelector(".hd-rpm-num"),
    tw: el.querySelectorAll(".hd-tw"),
    twColors: new Array(4).fill(""),
    compDot: el.querySelector(".hd-comp-dot"),
    compColor: "",
    compTxt: el.querySelector(".hd-comp-txt"),
    tyrePct: el.querySelector(".hd-tyre-pct"),
    wheelDetails: Array.from(el.querySelectorAll(".hd-wheel")).map((wheel) => ({
      wheel,
      comp: wheel.querySelector(".hd-wheel-comp"),
      compColor: "",
      alert: wheel.querySelector(".hd-wheel-alert"),
      alertTitle: "",
      pressure: wheel.querySelector('[data-field="pressure"]'),
      core: wheel.querySelector('[data-field="core"]'),
      surface: wheel.querySelector('[data-field="surface"]'),
      wear: wheel.querySelector('[data-field="wear"]'),
      wearColor: "",
    })),
    raceStats: {
      position: el.querySelector('[data-stat="position"]'),
      lap: el.querySelector('[data-stat="lap"]'),
      best: el.querySelector('[data-stat="best"]'),
      elapsed: el.querySelector('[data-stat="elapsed"]'),
      current: el.querySelector('[data-stat="current"]'),
      elec: el.querySelector('[data-stat="elec"]'),
      brakes: el.querySelector('[data-stat="brakes"]'),
    },
    brkFill: el.querySelector(".is-brk"),
    thrFill: el.querySelector(".is-thr"),
    gear: el.querySelector(".hd-gear"),
    spd: el.querySelector(".hd-spd"),
    fuelTop: el.querySelector(".hd-fuel-top"),
    fuelBar: el.querySelector(".hd-fuel-bar"),
    fuelSub: el.querySelector(".hd-fuel-sub"),
    lastThrPct: -1,
    lastBrkPct: -1,
    lastLit: -1,
    lastFlash: false,
    lastFuelCol: "",
    lastFuelScale: -1,
    lastBorderCol: "",
    lastSlowUpdateMs: -1,
  };
  return _dig;
}

function hudUpdateDigitalCluster() {
  if (typeof VEH === "undefined") return;
  const d = _ensureDigitalCluster();
  if (!d) return;

  // Posicionamiento automático según cámara activa
  const cam = typeof GS !== "undefined" ? GS.cam | 0 : 0;
  if (cam !== _digLastCam) {
    _digLastCam = cam;
    const camCls =
      cam === 0
        ? "cam-chase"
        : cam === 1
          ? "cam-bonnet"
          : cam === 2
            ? "cam-tv"
            : "cam-cockpit";
    d.el.className = camCls;
  }
  if (d.el.style.display !== "flex") d.el.style.display = "flex";

  // Velocidad y marcha
  const kmh = Math.max(
    0,
    Math.round(Math.hypot(VEH.vx || 0, VEH.vy || 0) * 3.6),
  );
  const gear = VEH.gear === 0 ? "R" : String(VEH.gear || 1);
  _setHudText(d.spd, String(kmh));
  _setHudText(d.gear, gear);

  // Pedales (acelerador y freno): transform scaleY para evitar recalcular layout cada frame
  const thr = Math.max(
    0,
    Math.min(1, VEH.ctl ? VEH.ctl[0] : VEH.throttle || 0),
  );
  const brk = Math.max(0, Math.min(1, VEH.ctl ? VEH.ctl[1] : VEH.brake || 0));
  const thrPct = Math.round(thr * 100);
  const brkPct = Math.round(brk * 100);
  if (thrPct !== d.lastThrPct) {
    d.lastThrPct = thrPct;
    d.thrFill.style.transform = `scaleY(${(thrPct * 0.01).toFixed(2)})`;
  }
  if (brkPct !== d.lastBrkPct) {
    d.lastBrkPct = brkPct;
    d.brkFill.style.transform = `scaleY(${(brkPct * 0.01).toFixed(2)})`;
  }

  // Barra LED de RPM (18 LEDs): solo actualiza el DOM si cambia el número de LEDs o el parpadeo
  const rpm = Math.max(0, Math.round(VEH.rpm || 0));
  const maxRpm = typeof VP !== "undefined" && VP.maxRpm ? VP.maxRpm : 7500;
  const minRpm = Math.max(1200, maxRpm * 0.25);
  const rpmFrac = Math.max(
    0,
    Math.min(1, (rpm - minRpm) / Math.max(1000, maxRpm - minRpm)),
  );
  const lit = Math.round(rpmFrac * 18);
  const nowMs =
    typeof performance !== "undefined" && typeof performance.now === "function"
      ? performance.now()
      : Date.now();
  const redlineFlash = rpmFrac > 0.94 && ((nowMs >> 7) & 1) === 0;
  if (lit !== d.lastLit || redlineFlash !== d.lastFlash) {
    d.lastLit = lit;
    d.lastFlash = redlineFlash;
    for (let i = 0; i < 18; i++) {
      const on = i < lit;
      d.leds[i].style.background = !on
        ? "rgba(255,255,255,0.1)"
        : redlineFlash
          ? "#ffffff"
          : i < 10
            ? "#22c55e"
            : i < 14
              ? "#eab308"
              : "#ef4444";
    }
  }

  // Telemetría de neumáticos, estadísticas de carrera, cronos y gasolina a ~12.5 Hz (cada 80 ms)
  if (d.lastSlowUpdateMs >= 0 && nowMs - d.lastSlowUpdateMs < 80) return;
  d.lastSlowUpdateMs = nowMs;
  _setHudText(d.rpmNum, `${rpm} RPM`);

  // Estado de los 4 neumáticos + compuesto
  const compId = VEH.tyreCompound || "medium";
  const comp = HUD_TYRE_COMPOUNDS[compId] || HUD_TYRE_COMPOUNDS.medium;
  if (d.compColor !== comp.col) {
    d.compColor = comp.col;
    d.compDot.style.background = comp.col;
  }
  _setHudText(d.compTxt, comp.lbl);
  const optimalTemp =
    typeof TyreModel !== "undefined" ? TyreModel.optimalTempFor(VEH) : 85;
  let avgWear = 0;
  for (let i = 0; i < 4; i++) {
    const w = VEH.tyreWear && VEH.tyreWear.length === 4 ? VEH.tyreWear[i] : 0;
    avgWear += w;
    const wearColor = _tyreWearColor(w);
    if (d.twColors[i] !== wearColor) {
      d.twColors[i] = wearColor;
      d.tw[i].style.background = wearColor;
    }
    const detail = d.wheelDetails[i];
    if (detail) {
      const pressure = VEH.tyrePressure && VEH.tyrePressure[i];
      const coreTemp = VEH.tyreCoreTemp && VEH.tyreCoreTemp[i];
      const surfaceTemp = VEH.tyreSurfaceTemp && VEH.tyreSurfaceTemp[i];
      const alert = _tyreAlert(w, coreTemp, surfaceTemp, optimalTemp);
      const alertLevel = alert ? alert.level : "";
      if (detail.wheel.dataset.alert !== alertLevel)
        detail.wheel.dataset.alert = alertLevel;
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
      _setHudText(
        detail.pressure,
        Number.isFinite(pressure) ? pressure.toFixed(2) : "--",
      );
      _setHudText(
        detail.core,
        Number.isFinite(coreTemp) ? `${Math.round(coreTemp)}°` : "--",
      );
      _setHudText(
        detail.surface,
        Number.isFinite(surfaceTemp) ? `${Math.round(surfaceTemp)}°` : "--",
      );
      _setHudText(detail.wear, `${Math.max(0, Math.round((1 - w) * 100))}%`);
      if (detail.wearColor !== wearColor) {
        detail.wearColor = wearColor;
        detail.wear.style.color = wearColor;
      }
    }
  }
  avgWear *= 0.25;
  _setHudText(
    d.tyrePct,
    `${Math.max(0, Math.round((1 - avgWear) * 100))}%`,
  );

  // Electrónica (TC / ABS / Brake Bias) y temperatura de frenos F/R
  if (d.raceStats.elec) {
    const tcVal = VEH.tcLevel !== undefined ? VEH.tcLevel : 3;
    const absVal = VEH.absLevel !== undefined ? VEH.absLevel : 3;
    const bbVal = Math.round((VEH.brakeBias !== undefined ? VEH.brakeBias : 0.62) * 100);
    const anyLock =
      VEH.wheelLocked &&
      (VEH.wheelLocked[0] || VEH.wheelLocked[1] || VEH.wheelLocked[2] || VEH.wheelLocked[3]);
    const absTag = anyLock ? "LOCK" : (VEH.absActive || 0) > 0.25 ? `ABS*` : String(absVal);
    _setHudText(d.raceStats.elec, `${tcVal} · ${absTag} · ${bbVal}%`);
    const elecCol = anyLock ? "#ef4444" : (VEH.absActive || 0) > 0.25 ? "#f59e0b" : "#e2e8f0";
    if (d.raceStats.elec.style.color !== elecCol) d.raceStats.elec.style.color = elecCol;
  }
  if (d.raceStats.brakes && VEH.brakeTemp) {
    const tF = Math.round((VEH.brakeTemp[0] + VEH.brakeTemp[1]) * 0.5);
    const tR = Math.round((VEH.brakeTemp[2] + VEH.brakeTemp[3]) * 0.5);
    _setHudText(d.raceStats.brakes, `${tF}° / ${tR}°`);
    const tMax = Math.max(tF, tR);
    const brkCol =
      tMax > 760 ? "#ef4444" : tMax > 660 ? "#f59e0b" : tMax < 200 ? "#38bdf8" : "#4ade80";
    if (d.raceStats.brakes.style.color !== brkCol) d.raceStats.brakes.style.color = brkCol;
  }

  const trackLength =
    typeof TRK !== "undefined" && Number.isFinite(TRK.L) ? TRK.L : 0;
  const playerProgress = (VEH.laps || 0) * trackLength + (VEH.lapS || 0);
  let position = 1;
  let carCount = 1;
  if (typeof GAME === "undefined" || GAME.rivalEnabled !== false) {
    const rivals =
      typeof gridManagerInstance !== "undefined" &&
      gridManagerInstance &&
      gridManagerInstance.rivals;
    if (rivals && rivals.length) {
      for (let i = 0; i < rivals.length; i++) {
        const rival = rivals[i];
        if (!rival || !rival.veh) continue;
        carCount++;
        const progress =
          (rival.veh.laps || 0) * trackLength + (rival.veh.lapS || 0);
        if (progress > playerProgress) position++;
      }
    } else if (
      typeof VEH_RIVAL !== "undefined" &&
      typeof CARS !== "undefined" &&
      CARS.rival
    ) {
      carCount++;
      const progress =
        (VEH_RIVAL.laps || 0) * trackLength + (VEH_RIVAL.lapS || 0);
      if (progress > playerProgress) position++;
    }
  }
  _setHudText(d.raceStats.position, `P${position} / ${carCount}`);

  const totalLaps =
    typeof GAME !== "undefined" && Number.isFinite(GAME.totalLaps)
      ? GAME.totalLaps
      : 0;
  const currentLap = Math.max(1, (VEH.laps || 0) + 1);
  _setHudText(
    d.raceStats.lap,
    `${totalLaps ? Math.min(currentLap, totalLaps) : currentLap} / ${totalLaps || "--"}`,
  );

  const timingActive = typeof LAP !== "undefined" && LAP[3] === 1;
  const bestLap = timingActive && LAP[2] > 0 ? LAP[2] : NaN;
  const lapStart = timingActive && Number.isFinite(LAP[0]) ? LAP[0] : NaN;
  const raceStart =
    typeof GAME !== "undefined" && Number.isFinite(GAME.raceStartTime)
      ? GAME.raceStartTime
      : lapStart;
  _setHudText(d.raceStats.best, _formatHudTime(bestLap));
  _setHudText(
    d.raceStats.current,
    _formatHudTime(timingActive ? Math.max(0, VEH.time - lapStart) : NaN),
  );
  _setHudText(
    d.raceStats.elapsed,
    _formatHudTime(timingActive ? Math.max(0, VEH.time - raceStart) : NaN),
  );

  // Gasolina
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
  _setHudText(
    d.fuelSub,
    empty ? "Entra a boxes" : `~${(fuel / 3.0).toFixed(1)} v.`,
  );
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

// Estadísticas de rendimiento (tecla H): promedio de frametimes (ms)
function hudStatsFrame() {
  const H = HUD,
    a = H.acc;
  a[0] += RT[3];
  a[1]++;
  if (a[0] < 500) return;
  const L = H.L,
    s = H.s,
    C = H.C,
    y = L[26],
    fps = ((a[1] * 1000) / a[0] + 0.5) | 0,
    ms = ((a[0] / a[1]) * 10 + 0.5) | 0,
    gpu = PERF.on && PERF.live[0] > 0 ? (PERF.live[0] * 10 + 0.5) | 0 : -1;
  a[0] = 0;
  a[1] = 0;
  if (!s || !H.bgS || !H.bgS.width || !H.bgS.height) return;
  s.clearRect(0, 0, L[27], L[28]);
  s.drawImage(H.bgS, 0, 0);
  hudInt(s, C, fps > 999 ? 999 : fps, 3, L[20], y, 1);
  hudDec(s, C, ms, L[21], y);
  hudDec(s, C, gpu, L[22], y);
}

function hudShow(on) {
  HUD.vis = on;
  HUD.cg.style.display = "none"; // Relojes analógicos retirados en favor del HUD digital (#hdigital)
  if (HUD.ct) HUD.ct.style.display = "none"; // El cartel superior se mantiene oculto permanentemente
  if (HUD.cm) HUD.cm.style.display = on ? "block" : "none";
  if (HUD.cp) HUD.cp.style.display = on ? "block" : "none";
  if (_dig && _dig.el) _dig.el.style.display = on ? "flex" : "none";
  if (HUD.cmirror) {
    const isCockpit = typeof GS !== "undefined" && GS.cam === 3;
    HUD.cmirror.style.display = on ? "block" : "none";
    if (HUD.cdash) HUD.cdash.style.display = on && isCockpit ? "block" : "none";
  }
  HUD.K.fill(-9);
}

function hudStats(on) {
  HUD.stats = on;
  HUD.cs.style.display = on ? "block" : "none";
  HUD.acc[0] = 0;
  HUD.acc[1] = 0;
  if (on) {
    const L = HUD.L;
    HUD.s.clearRect(0, 0, L[27], L[28]);
    HUD.s.drawImage(HUD.bgS, 0, 0);
  }
}
