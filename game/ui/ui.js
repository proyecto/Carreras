"use strict";
// ---- 52_ui.js
// Interfaz de usuario interactiva (GAME.ui): inicio, pausa, benchmark, repetición guiada,
// poses fijas y soporte para gamepad.

const ST = {
  INICIO: 0,
  JUEGO: 1,
  JOGO: 1,
  PAUSA: 2,
  BENCH: 3,
  REPLAY: 4,
  FITA: 4,
  RESULT: 5,
  POSE: 6,
  SHOWROOM: 7,
};
const UI = {
  st: ST.INICIO,
  back: ST.JOGO,
  el: null,
  stage: null,
  tag: null,
  res: null,
  b0: null,
  b1: null,
  bOpt: null,
  bOptBack: null,
  bResetControls: null,
  pMain: null,
  pOpt: null,
  listeningKey: null,
  bench: null,
  benchN: 0,
  padPrev: 0,
  padN: 0,
  pose: -1,
  stats: false,
  warm: false,
  selCar: "",
  selTrack: "",
  selRival: true,
  selRivalCar: "",
  selRivalCount: 1,
  selGhost: true,
  selWeather: "dry",
  selSessionMode: "race",
};
const $ = (id) => document.getElementById(id);

function uiInit() {
  UI.el = $("ui");
  UI.stage = $("stage");
  UI.tag = $("tag");
  UI.res = $("res");
  UI.b0 = $("b0");
  UI.b1 = $("b1");
  UI.pMain = $("panel-main");
  UI.pOpt = $("panel-options");
  UI.bOpt = $("b-opt");
  UI.bOptBack = $("b-opt-back");
  UI.bResetControls = $("b-reset-controls");

  if (UI.bOpt) UI.bOpt.onclick = () => uiShowOptions(true);
  if (UI.bOptBack) UI.bOptBack.onclick = () => uiShowOptions(false);
  if (UI.bResetControls) {
    UI.bResetControls.onclick = () => {
      if (typeof CONTROLS !== "undefined") CONTROLS.reset();
      uiRenderControls();
    };
  }

  // Conectar botones de idioma
  const langBtns = document.querySelectorAll(".lang-btn");
  for (const b of langBtns) {
    b.onclick = () => {
      const code = b.getAttribute("data-lang");
      if (typeof I18N !== "undefined") I18N.setLang(code);
    };
  }
  if (typeof I18N !== "undefined") I18N.updateDOM();

  const car = CARS.active,
    trk = TRACKS.active;
  if (car && trk) {
    const h1 = $("ui-title"),
      sub = UI.el.querySelector(".sub");
    const carNm = typeof I18N !== "undefined" ? I18N.carName(car) : car.name;
    const trkNm =
      typeof I18N !== "undefined"
        ? I18N.trackSub(trk)
        : trk.subtitle || trk.name;
    if (h1) h1.textContent = carNm;
    if (sub)
      sub.textContent =
        (typeof I18N !== "undefined"
          ? I18N.carSub(car)
          : car.subtitle || car.name) +
        " · " +
        trkNm;
    document.title = carNm + " — " + trkNm;
  }
  const saved = typeof loadSelection === "function" ? loadSelection() : {};
  const camSel = document.getElementById("opt-camera-select");
  if (camSel) camSel.value = String(saved.cam !== undefined ? saved.cam : 0);
  const gbSel = document.getElementById("opt-gearbox-select");
  const gbVal = saved.gearbox === "manual" ? "manual" : "auto";
  if (gbSel) gbSel.value = gbVal;
  if (typeof GAME !== "undefined") GAME.manualGearbox = gbVal === "manual";
  UI.selRival =
    typeof GAME !== "undefined" && typeof GAME.rivalEnabled !== "undefined"
      ? GAME.rivalEnabled !== false
      : typeof window !== "undefined" &&
          typeof window.__rivalEnabled !== "undefined"
        ? window.__rivalEnabled
        : saved.rival !== false;
  UI.selRivalCar = CARS.rival
    ? CARS.rival.id
    : (typeof window !== "undefined" && window.__rivalCarId) ||
      saved.rivalCar ||
      "";
  UI.selRivalCount =
    typeof GAME !== "undefined" && GAME.rivalCount
      ? GAME.rivalCount
      : (typeof window !== "undefined" && window.__rivalCount) ||
        saved.rivalCount ||
        1;
  UI.selTotalLaps =
    typeof GAME !== "undefined" && GAME.totalLaps
      ? GAME.totalLaps
      : (typeof window !== "undefined" && window.__totalLaps) ||
        saved.totalLaps ||
        3;
  UI.selNight =
    typeof GAME !== "undefined" && typeof GAME.night === "boolean"
      ? GAME.night
      : typeof window !== "undefined" && typeof window.__nightMode === "boolean"
        ? window.__nightMode
        : !!saved.night;
  UI.selGhost =
    !UI.selRival &&
    typeof GAME !== "undefined" &&
    typeof GAME.ghostEnabled === "boolean"
      ? GAME.ghostEnabled
      : typeof window !== "undefined" &&
          typeof window.__ghostEnabled === "boolean"
        ? window.__ghostEnabled
        : saved.ghost !== false;
  UI.selWeather =
    typeof GAME !== "undefined" && typeof GAME.weather === "string"
      ? GAME.weather
      : typeof window !== "undefined" && typeof window.__weather === "string"
        ? window.__weather
        : saved.weather === "wet" || saved.weather === "dynamic"
          ? saved.weather
          : "dry";
  UI.selSessionMode =
    typeof GAME !== "undefined" && typeof GAME.sessionMode === "string"
      ? GAME.sessionMode
      : typeof window !== "undefined" && typeof window.__sessionMode === "string"
        ? window.__sessionMode
        : saved.sessionMode || "race";
  uiBuildSelectors();
  uiUpdateRivalDOM();
  uiUpdateLapsDOM();
  if (typeof uiUpdateNightDOM === "function") uiUpdateNightDOM();
  if (typeof uiUpdateWeatherDOM === "function") uiUpdateWeatherDOM();
  if (typeof uiUpdateSessionModeDOM === "function") uiUpdateSessionModeDOM();
  hudInit();
  uiWarmup();
  uiSetupNetworkListeners();
  if (typeof NET !== "undefined") NET.init();
  try {
    const b = +localStorage.getItem(uiStorageKey());
    if (b > 20 && b < 600) LAP[2] = b;
  } catch (e) {
    /* sin almacenamiento local: mejor vuelta en sesión */
  }
  UI.b0.onclick = async () => {
    if (!GAME.ready) {
      saveSelection(UI.selCar, UI.selTrack, {
        rival: UI.selRival,
        rivalCar: UI.selRivalCar,
        rivalCount: UI.selRivalCount,
        totalLaps: UI.selTotalLaps,
        night: !!UI.selNight,
        ghost: !!UI.selGhost,
        weather: UI.selWeather === "wet" || UI.selWeather === "dynamic" ? UI.selWeather : "dry",
        sessionMode: UI.selSessionMode || "race",
      });
      if (typeof window !== "undefined") {
        window.__activeCarEntry = null;
        window.__rivalCarEntries = null;
        window.__rivalEnabled = UI.selRival;
        window.__rivalCount = UI.selRivalCount;
        window.__rivalCarId = UI.selRivalCar || null;
        window.__totalLaps = UI.selTotalLaps;
        window.__nightMode = !!UI.selNight;
        window.__ghostEnabled = !!UI.selGhost;
        window.__weather = UI.selWeather === "wet" || UI.selWeather === "dynamic" ? UI.selWeather : "dry";
        window.__sessionMode = UI.selSessionMode || "race";
      }
      UI.el.style.display = "none";
      if (typeof bootSimulation === "function") {
        await bootSimulation(true);
      }
      return;
    }
    if (uiSelectionChanged()) {
      uiApplySelection(true);
      return;
    }
    if (UI.st === ST.INICIO) {
      sndStart();
      uiDrive();
    } else uiResume();
  };
  UI.b1.onclick = () => benchStart();
  addEventListener("keydown", uiKey);
  document.addEventListener("visibilitychange", () => {
    if (
      document.hidden &&
      (UI.st === ST.JOGO || UI.st === ST.FITA || UI.st === ST.BENCH)
    )
      uiPause();
  });
  addEventListener("gamepadconnected", padCount);
  addEventListener("gamepaddisconnected", padCount);
  const h = $("hint");
  if (h) h.style.display = "none";

  const autoPlay = typeof Q !== "undefined" && Q.get("play") === "1";
  if (autoPlay) {
    try {
      const p = new URLSearchParams(location.search);
      p.delete("play");
      const qs = p.toString() ? "?" + p.toString() : "";
      history.replaceState(null, "", location.pathname + qs);
    } catch (e) {}
    sndStart();
    uiDrive();
  } else {
    uiSet(ST.INICIO);
  }
}
// Cambio de estado: delega transición a GameStateManager, muestra/oculta menús, HUD y pausa sonido
function uiSet(st) {
  if (typeof Patterns !== "undefined" && Patterns.GameStateManagerSingleton) {
    Patterns.GameStateManagerSingleton.transition(st);
  } else if (typeof Patterns !== "undefined" && Patterns.EventBusSingleton) {
    Patterns.EventBusSingleton.emit("state:changed", { to: st });
  }
  const menu = st === ST.INICIO || st === ST.PAUSA || st === ST.RESULT;
  UI.st = st;
  UI.el.style.display = menu ? "flex" : "none";
  UI.el.className = st === ST.INICIO ? "ini" : "";
  if (UI.stage) UI.stage.inert = menu;
  if (menu) {
    uiShowOptions(false);
    uiBuildSelectors();
    uiUpdateRivalDOM();
  }
  uiUpdatePrimaryBtn();
  const bRestart = $("b-restart");
  if (bRestart) bRestart.style.display = st === ST.PAUSA ? "" : "none";
  UI.b1.style.display = st === ST.INICIO || !GS.replay ? "none" : "";
  UI.b1.textContent =
    st === ST.RESULT
      ? typeof I18N !== "undefined"
        ? I18N.t("btn_repeat_bench")
        : "Rerun benchmark"
      : typeof I18N !== "undefined"
        ? I18N.t("btn_bench")
        : "Benchmark";
  UI.res.style.display = st === ST.RESULT ? "block" : "none";
  UI.tag.textContent =
    st === ST.BENCH
      ? typeof I18N !== "undefined"
        ? I18N.t("tag_bench")
        : "Benchmark: 60 s scripted lap · Esc cancels"
      : st === ST.FITA
        ? typeof I18N !== "undefined"
          ? I18N.t("tag_replay")
          : "Replay lap · R takes the wheel · Esc menu"
        : st === ST.POSE
          ? typeof I18N !== "undefined"
            ? I18N.t("tag_pose", {
                n: UI.pose + 1,
                name: POSES[UI.pose].nome,
                total: POSES.length,
              })
            : "Pose " +
              (UI.pose + 1) +
              " · " +
              POSES[UI.pose].nome +
              " · 1 to " +
              POSES.length +
              " switch · Esc resumes driving"
          : "";
  UI.tag.style.display = UI.tag.textContent ? "block" : "none";
  hudShow(
    st === ST.JOGO ||
      st === ST.FITA ||
      (st === ST.PAUSA && UI.back !== ST.BENCH),
  );
  sndRun(st === ST.JOGO || st === ST.FITA || st === ST.BENCH);
  if (menu) UI.b0.focus();
  else UI.b0.blur();
  _lastT = 0;
}
function uiPause() {
  if (UI.st === ST.BENCH) benchStop();
  UI.back = UI.st === ST.FITA ? ST.FITA : ST.JOGO;
  uiSet(ST.PAUSA);
}
function uiResume() {
  if (UI.st === ST.RESULT || UI.st === ST.POSE) uiDrive();
  else if (UI.st === ST.PAUSA) uiSet(UI.back);
}
// Regreso a pista: coche en grid y simulación activa
function uiDrive() {
  GS.frozen = false;
  GS.freeCam = false;
  GS.replayOn = false;
  gameRestart();
  uiSet(ST.JOGO);
}
function uiRestartRace() {
  if (!GAME.ready) return;
  sndStart();
  uiDrive();
}
function uiReplay() {
  if (!GS.replay) return;
  GS.frozen = false;
  GS.freeCam = false;
  GS.replayOn = true;
  gameRestart();
  uiSet(ST.FITA);
}
function uiPose(i) {
  if (!POSES[i]) return;
  if (UI.st === ST.BENCH) benchStop();
  UI.pose = i;
  poseApply(i);
  GS.replayOn = false;
  uiSet(ST.POSE);
}
function uiKey(e) {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  const c = e.code,
    st = UI.st;

  // Si estamos esperando una pulsación para reasignar tecla
  if (UI.listeningKey) {
    if (c === "Escape") {
      UI.listeningKey = null;
    } else {
      if (typeof CONTROLS !== "undefined") {
        CONTROLS.setKey(UI.listeningKey.action, UI.listeningKey.slot, c);
      }
      UI.listeningKey = null;
    }
    uiRenderControls();
    e.preventDefault();
    e.stopPropagation();
    return;
  }

  // Si el concesionario 3D está abierto
  if (st === ST.SHOWROOM && typeof SHOWROOM !== "undefined" && SHOWROOM.active) {
    if (c === "Escape") {
      uiCloseShowroom(false);
      e.preventDefault();
    } else if (c === "ArrowLeft" || c === "KeyA") {
      showroomStepCar(-1);
      e.preventDefault();
    } else if (c === "ArrowRight" || c === "KeyD") {
      showroomStepCar(1);
      e.preventDefault();
    } else if (c === "KeyC") {
      if (typeof showroomCycleCamera === "function") showroomCycleCamera();
      e.preventDefault();
    } else if (c === "Enter") {
      uiCloseShowroom(true);
      e.preventDefault();
    }
    return;
  }

  // Si el panel de opciones está visible
  if (UI.pOpt && UI.pOpt.style.display !== "none") {
    if (c === "Escape") {
      uiShowOptions(false);
      e.preventDefault();
    }
    return;
  }

  // Si el panel de créditos está visible
  const pCred = document.getElementById("panel-credits");
  if (pCred && pCred.style.display !== "none") {
    if (c === "Escape") {
      if (typeof uiShowCredits === "function") uiShowCredits(false);
      e.preventDefault();
    }
    return;
  }

  if (typeof CONTROLS !== "undefined" && CONTROLS.isKey("mute", c)) {
    sndMute(!SND.mute);
    return;
  }
  if (typeof CONTROLS !== "undefined" && CONTROLS.isKey("stats", c)) {
    UI.stats = !UI.stats;
    hudStats(UI.stats);
    if (st !== ST.BENCH) perfAttach(UI.stats, 12);
    return;
  }
  if (st === ST.INICIO) return; // En pantalla de inicio el botón inicia el juego y audio
  if (c === "Escape") {
    if (st === ST.JOGO || st === ST.FITA || st === ST.BENCH) uiPause();
    else uiResume();
    e.preventDefault();
  } else if (c === "KeyB") benchStart();
  else if (c === "KeyF") {
    if (typeof ReplaySystem !== "undefined" && ReplaySystem.hasFrames()) {
      ReplaySystem.enter();
    } else {
      uiReplay();
    }
  }
  else if (c === "KeyR" && st === ST.FITA) uiDrive();
  else if (
    c.length === 6 &&
    c.startsWith("Digit") &&
    c[5] >= "1" &&
    c[5] <= "6"
  )
    uiPose(+c[5] - 1);
}
// ---- Benchmark: vuelta guiada de 60 s midiendo frametime y tiempo GPU
