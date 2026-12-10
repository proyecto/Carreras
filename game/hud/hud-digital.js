"use strict";
/*
 * game/hud/hud-digital.js
 * Cluster digital inferior (#hdigital): construcción del DOM, barra LED de RPM,
 * marcha, velocidad y pedales a 60+ Hz; delega la telemetría lenta en hud-telemetry.js.
 */

let _dig = null;
let _digLastCam = -1;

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
    `<div class="hd-fia-banner" data-state="none" aria-live="polite"></div>` +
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
    `<div class="hd-race-stat" title="T: TC · Y: ABS · U/I o [/]: Brake Bias"><span class="hd-race-label">TC · ABS · BB</span><strong data-stat="elec">3 · 3 · 62%</strong></div>` +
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
    fiaBanner: el.querySelector(".hd-fia-banner"),
    lastFiaKey: "",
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

  const cam = typeof GS !== "undefined" ? GS.cam | 0 : 0;
  if (cam !== _digLastCam) {
    _digLastCam = cam;
    d.el.className =
      cam === 0 ? "cam-chase" : cam === 1 ? "cam-bonnet" : cam === 2 ? "cam-tv" : "cam-cockpit";
  }
  if (d.el.style.display !== "flex") d.el.style.display = "flex";

  // Velocidad y marcha
  const kmh = Math.max(0, Math.round(Math.hypot(VEH.vx || 0, VEH.vy || 0) * 3.6));
  const gear = VEH.gear === 0 ? "R" : String(VEH.gear || 1);
  _setHudText(d.spd, String(kmh));
  _setHudText(d.gear, gear);

  // Pedales (acelerador y freno)
  const thr = Math.max(0, Math.min(1, VEH.ctl ? VEH.ctl[0] : VEH.throttle || 0));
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

  // Barra LED de RPM (18 LEDs)
  const rpm = Math.max(0, Math.round(VEH.rpm || 0));
  const maxRpm = typeof VP !== "undefined" && VP.maxRpm ? VP.maxRpm : 7500;
  const minRpm = Math.max(1200, maxRpm * 0.25);
  const rpmFrac = Math.max(0, Math.min(1, (rpm - minRpm) / Math.max(1000, maxRpm - minRpm)));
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

  // Telemetría lenta (neumáticos, frenos, electrónica, FIA, cronos y gasolina) a ~12.5 Hz
  if (d.lastSlowUpdateMs >= 0 && nowMs - d.lastSlowUpdateMs < 80) return;
  d.lastSlowUpdateMs = nowMs;
  if (typeof hudUpdateTelemetry === "function") hudUpdateTelemetry(d, rpm);
}
