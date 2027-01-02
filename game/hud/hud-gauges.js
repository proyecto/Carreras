"use strict";
/*
 * game/hud/hud-gauges.js
 * Orquestador del ciclo del HUD (lectura, dibujo, estadísticas de rendimiento y visibilidad).
 * Delega responsabilidades especializadas en:
 *   - hud-standings.js  (clasificación en vivo y sectores)
 *   - hud-telemetry.js  (neumáticos, frenos, electrónica, banner FIA, cronos y gasolina)
 *   - hud-digital.js    (cluster digital #hdigital: RPM, marcha, velocidad y pedales)
 */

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
  if (typeof LiveTelemetryHUD !== "undefined") LiveTelemetryHUD.draw();
  if (typeof CockpitMirrorHUD !== "undefined") CockpitMirrorHUD.draw();
  if (typeof WindshieldRainHUD !== "undefined") WindshieldRainHUD.draw();
  if (typeof MfdRelativeHUD !== "undefined") MfdRelativeHUD.draw();
  if (typeof VoiceEngineer !== "undefined") VoiceEngineer.step();
  const hdCfg = HUD_GAUGES_CFG.hudDraw || {};
  const isCockpit =
    typeof GS !== "undefined" &&
    GS.cam === (hdCfg.cockpitCamId ? hdCfg.cockpitCamId.value : 3);
  if (HUD.cmirror && HUD.vis) {
    const fittedMirror =
      typeof _syncMirrorTo3D === "function" && _syncMirrorTo3D(HUD.cmirror, isCockpit);
    if (!fittedMirror) HUD.cmirror.style.display = "block";
  }
  const activeCar = typeof CARS !== "undefined" && CARS.active ? CARS.active : null;
  const dashIn3D = !!(isCockpit && activeCar && activeCar.dash3d && activeCar.dash3d.render3d && activeCar._screens3D);
  const centerIn3D = !!(isCockpit && activeCar && activeCar.centerScreen3d && activeCar.centerScreen3d.render3d && activeCar._screens3D);
  if (HUD.cm && HUD.vis) {
    if (centerIn3D) {
      HUD.cm.style.display = "none";
    } else {
      const fittedCenter =
        typeof _syncCenterScreenTo3D === "function" && _syncCenterScreenTo3D(HUD.cm, isCockpit);
      if (!fittedCenter) HUD.cm.style.display = "block";
    }
  }
  if (typeof _syncLeftMirrorTo3D === "function") _syncLeftMirrorTo3D(isCockpit);
  if (typeof _syncChronoDeltaTo3D === "function") _syncChronoDeltaTo3D(isCockpit);
  if (HUD.cdash) {
    HUD.cdash.style.display = HUD.vis && isCockpit && !dashIn3D ? "block" : "none";
    if (HUD.vis && isCockpit) hudDrawDash();
  }
  if (typeof document !== "undefined" && document.body && typeof VEH !== "undefined") {
    const showBeached = !!(HUD.vis && VEH.beached);
    if (showBeached !== !!HUD._beachedShown) {
      HUD._beachedShown = showBeached;
      if (!HUD.cbeached) {
        const el = document.createElement("div");
        el.id = "hbeached";
        el.style.cssText =
          "position:fixed;top:14%;left:50%;transform:translateX(-50%);z-index:16;" +
          "padding:10px 22px;border-radius:6px;background:rgba(180,28,20,0.92);" +
          "border:1px solid rgba(255,190,80,0.85);color:#fff;font:700 15px/1.3 'Helvetica Neue',Arial,sans-serif;" +
          "letter-spacing:0.06em;text-transform:uppercase;box-shadow:0 6px 24px rgba(0,0,0,0.55);" +
          "pointer-events:none;text-align:center;";
        el.textContent =
          (typeof I18N !== "undefined" && I18N.t && I18N.t("hud_beached")) ||
          "EMPANZADO EN LA GRAVA — Pulsa R para volver a pista";
        document.body.appendChild(el);
        HUD.cbeached = el;
      }
      HUD.cbeached.style.display = showBeached ? "block" : "none";
    }
    if (typeof PitSystem !== "undefined") PitSystem.updateHud(HUD.vis);
    if (typeof SpotterHud !== "undefined") SpotterHud.update(HUD.vis);
  }
  const H = HUD,
    K = H.K,
    V = H.V;
  const cur = V[3],
    last = V[4],
    best = V[5];
  if (cur !== K[4] || last !== K[5] || best !== K[6]) {
    K[4] = cur;
    K[5] = last;
    K[6] = best;
  }

  if (H.vis) {
    hudDrawMinimap();
    if ((dashIn3D || centerIn3D) && typeof uploadCarCockpitScreens3D === "function") {
      uploadCarCockpitScreens3D(activeCar, dashIn3D ? HUD.cdash : null, centerIn3D ? HUD.cm : null);
    }
    if (typeof hudDrawLeaderboard === "function") hudDrawLeaderboard();
    if (typeof hudUpdateDigitalCluster === "function") hudUpdateDigitalCluster();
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
  HUD.cg.style.display = "none";
  if (HUD.ct) HUD.ct.style.display = "none";
  if (HUD.cm) HUD.cm.style.display = on ? "block" : "none";
  if (HUD.cp) HUD.cp.style.display = on ? "block" : "none";
  if (typeof _dig !== "undefined" && _dig && _dig.el) _dig.el.style.display = on ? "flex" : "none";
  if (HUD.cmirror) {
    const isCockpit = typeof GS !== "undefined" && GS.cam === 3;
    HUD.cmirror.style.display = on ? "block" : "none";
    if (HUD.cdash) HUD.cdash.style.display = on && isCockpit ? "block" : "none";
    if (HUD.cmirrorLeft && !on) HUD.cmirrorLeft.style.display = "none";
    if (HUD.cchrono && !on) HUD.cchrono.style.display = "none";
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
