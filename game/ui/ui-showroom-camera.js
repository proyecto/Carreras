"use strict";
/**
 * ui-showroom-camera.js - Estado SHOWROOM, cámara orbital/interior y control de visibilidad de coches.
 * Responsabilidad Única (SRP):
 * - Mantener el estado del Showroom 3D y gestionar la cámara orbital/interior con eventos de puntero.
 * - Controlar la visibilidad de los modelos de vehículos en el Showroom.
 */
// ---- ui-showroom.js
// Concesionario 3D en vivo (estilo Gran Turismo):
// Selección por marca -> plataforma orbital rotatoria con giro circular de modelos (← / →)
// e inspección 360° con ratón/táctil + zoom.

const _SR_CFG =
  typeof ConfigLoader !== "undefined"
    ? ConfigLoader.get("__CFG_GAME_UI_UI_SHOWROOM", "../../config/game/ui/ui-showroom.json")
    : (typeof window !== "undefined" && /** @type {any} */ (window).__CFG_GAME_UI_UI_SHOWROOM) ||
      (typeof require === "function"
        ? (() => { try { return require("../../config/game/ui/ui-showroom.json"); } catch { return {}; } })()
        : {});
function _srV(path, fb) {
  return typeof ConfigLoader !== "undefined" ? ConfigLoader.val(_SR_CFG, path, fb) : fb;
}

const SHOWROOM = {
  active: false,
  brands: [],
  brandIdx: 0,
  carIdx: 0,
  carModel: null,
  origCar: null,
  cache: new Map(), // carId -> carModel ya construido en GPU
  loadToken: 0,
  // Cámara orbital alrededor del coche (o interior del habitáculo)
  camMode: "exterior",
  yaw: _srV("showroom.initialYaw", 0.65),
  pitch: _srV("showroom.initialPitch", 0.16),
  dist: _srV("showroom.initialDist", 4.8),
  intFov: 0.96,
  autoRotate: true,
  dragging: false,
  lastX: 0,
  lastY: 0,
  boundEvents: false,
  prevState: 0,
  prevMirrorActive: false,
};

function showroomSetCarVisible(carModel, vis) {
  if (!carModel) return;
  const ownSlots = new Set();
  if (carModel.slotBody > 0) ownSlots.add(carModel.slotBody);
  if (carModel.slotSteer > 0) ownSlots.add(carModel.slotSteer);
  if (Array.isArray(carModel.slotWheel)) {
    for (let i = 0; i < 4; i++) {
      if (carModel.slotWheel[i] > 0) ownSlots.add(carModel.slotWheel[i]);
    }
  }
  const matchSlot = (it) => ownSlots.size === 0 || ownSlots.has(it.slot);

  if (carModel.set && Array.isArray(carModel.set.items)) {
    for (const it of carModel.set.items) {
      if (matchSlot(it)) it.on = !!vis;
    }
  }
  if (carModel.glass && Array.isArray(carModel.glass.items)) {
    for (const it of carModel.glass.items) {
      if (matchSlot(it)) it.on = !!vis;
    }
  }
  // Si se oculta, apartar los slots bajo tierra (model y prev) para evitar ghosting
  if (!vis && typeof objModel === "function") {
    const hideSlot = (sl) => {
      if (sl > 0) {
        objModel(sl)[13] = -5000;
        if (typeof objPrev === "function") objPrev(sl)[13] = -5000;
      }
    };
    hideSlot(carModel.slotBody);
    hideSlot(carModel.slotSteer);
    if (Array.isArray(carModel.slotWheel)) {
      for (let i = 0; i < 4; i++) hideSlot(carModel.slotWheel[i]);
    }
  }
}

function showroomHideAllCars(exceptModel) {
  for (const m of SHOWROOM.cache.values()) {
    if (m && m !== exceptModel) showroomSetCarVisible(m, false);
  }
  if (SHOWROOM.carModel && SHOWROOM.carModel !== exceptModel) {
    showroomSetCarVisible(SHOWROOM.carModel, false);
  }
  if (SHOWROOM.origCar && SHOWROOM.origCar !== exceptModel) {
    showroomSetCarVisible(SHOWROOM.origCar, false);
  }
}

function showroomBindPointer() {
  if (SHOWROOM.boundEvents || typeof document === "undefined") return;
  SHOWROOM.boundEvents = true;
  const stage = $("showroom-stage");
  if (!stage) return;

  stage.addEventListener("pointerdown", (e) => {
    if (!SHOWROOM.active) return;
    if (e.target && e.target.closest && e.target.closest("button")) return;
    SHOWROOM.dragging = true;
    SHOWROOM.autoRotate = false;
    SHOWROOM.lastX = e.clientX;
    SHOWROOM.lastY = e.clientY;
    try {
      stage.setPointerCapture(e.pointerId);
    } catch (err) {
      // Algunos navegadores bloquean pointerCapture en eventos sintéticos o táctiles
      globalThis.Logger?.warn?.("[Showroom] setPointerCapture ignorado:", err);
    }
  });
  stage.addEventListener("pointermove", (e) => {
    if (!SHOWROOM.active || !SHOWROOM.dragging) return;
    const dx = e.clientX - SHOWROOM.lastX;
    const dy = e.clientY - SHOWROOM.lastY;
    SHOWROOM.lastX = e.clientX;
    SHOWROOM.lastY = e.clientY;
    const isInside = SHOWROOM.camMode === "interior" || SHOWROOM.camMode === "cabin";
    if (isInside) {
      SHOWROOM.yaw = Math.max(-2.35, Math.min(2.35, SHOWROOM.yaw + dx * 0.0055));
      SHOWROOM.pitch = Math.max(-0.68, Math.min(0.52, SHOWROOM.pitch - dy * 0.0045));
    } else {
      SHOWROOM.yaw -= dx * _srV("showroom.dragYawSens", 0.0085);
      SHOWROOM.pitch = Math.max(
        _srV("showroom.pitchMin", 0.04),
        Math.min(
          _srV("showroom.pitchMax", 0.65),
          SHOWROOM.pitch + dy * _srV("showroom.dragPitchSens", 0.006),
        ),
      );
    }
  });
  const endDrag = () => {
    SHOWROOM.dragging = false;
  };
  stage.addEventListener("pointerup", endDrag);
  stage.addEventListener("pointercancel", endDrag);
  stage.addEventListener(
    "wheel",
    (e) => {
      if (!SHOWROOM.active) return;
      e.preventDefault();
      if (SHOWROOM.camMode === "interior" || SHOWROOM.camMode === "cabin") {
        SHOWROOM.intFov = Math.max(0.55, Math.min(1.22, (SHOWROOM.intFov || 0.96) + e.deltaY * 0.0006));
        return;
      }
      SHOWROOM.dist = Math.max(
        _srV("showroom.distMin", 3.2),
        Math.min(
          _srV("showroom.distMax", 7.4),
          SHOWROOM.dist + e.deltaY * _srV("showroom.wheelZoomSens", 0.0035),
        ),
      );
    },
    { passive: false },
  );
}

/**
 * Cambia el modo de cámara del concesionario 3D ('exterior', 'interior' o 'cabin')
 * y sincroniza los botones de la barra de cámara y el texto de ayuda.
 * @param {string} mode - Modo de cámara deseado.
 * @returns {void}
 */
function showroomSetCameraMode(mode) {
  const valid = mode === "interior" || mode === "cabin" ? mode : "exterior";
  SHOWROOM.camMode = valid;
  if (valid === "interior") {
    SHOWROOM.autoRotate = false;
    SHOWROOM.yaw = 0.0;
    SHOWROOM.pitch = -0.14;
    SHOWROOM.intFov = 0.96;
  } else if (valid === "cabin") {
    SHOWROOM.autoRotate = false;
    SHOWROOM.yaw = -0.82;
    SHOWROOM.pitch = -0.22;
    SHOWROOM.intFov = 1.02;
  } else {
    SHOWROOM.autoRotate = true;
    SHOWROOM.pitch = _srV("showroom.initialPitch", 0.16);
  }
  const isInside = valid !== "exterior";
  const btn = $("sr-btn-cam");
  if (btn) {
    btn.textContent = isInside ? "🚗 Exterior" : "👁️ Interior";
    btn.setAttribute("aria-pressed", isInside ? "true" : "false");
  }
  const pillMap = [
    ["sr-cam-ext", "exterior"],
    ["sr-cam-int", "interior"],
    ["sr-cam-cab", "cabin"],
  ];
  for (let i = 0; i < pillMap.length; i++) {
    const p = $(pillMap[i][0]);
    if (!p) continue;
    const active = valid === pillMap[i][1];
    p.classList.toggle("is-active", active);
    p.setAttribute("aria-pressed", active ? "true" : "false");
  }
  const hint = $("sr-orbit-hint");
  if (hint) {
    hint.textContent = isInside
      ? "Arrastra para mirar por el habitáculo · Rueda para zoom · C cambia cámara"
      : "Arrastra para girar 360° · Rueda para zoom · C cambia cámara · ← / → cambia modelo";
  }
  if (typeof GS !== "undefined") GS.cut = true;
}

/**
 * Alterna entre vista exterior e interior del piloto en el concesionario.
 * @returns {void}
 */
function showroomToggleCamera() {
  showroomSetCameraMode(SHOWROOM.camMode === "exterior" ? "interior" : "exterior");
}

/**
 * Cicla entre las tres cámaras del concesionario: Exterior 360° -> Interior Piloto -> Interior Cabina.
 * @returns {void}
 */
function showroomCycleCamera() {
  const next =
    SHOWROOM.camMode === "exterior"
      ? "interior"
      : SHOWROOM.camMode === "interior"
        ? "cabin"
        : "exterior";
  showroomSetCameraMode(next);
}

function showroomCamera(q, dt) {
  if (!SHOWROOM.active) return;
  if ((SHOWROOM.camMode === "interior" || SHOWROOM.camMode === "cabin") && typeof GS !== "undefined" && GS.body) {
    const B = GS.body;
    const activeCar = SHOWROOM.carModel || (typeof CARS !== "undefined" ? CARS.active : null);
    const cam = activeCar && activeCar.cockpitCam ? activeCar.cockpitCam : null;
    let ex, ey, ez;
    if (SHOWROOM.camMode === "cabin") {
      // Vista panorámica 3/4 desde el lado copiloto hacia el puesto de conducción y consola
      ex = (cam ? cam[0] : -0.18) - 0.14;
      ey = (cam ? cam[1] : 0.94) - 0.02;
      ez = cam ? -cam[2] + 0.08 : 0.42;
    } else {
      ex = (cam ? cam[0] : -0.18) - 0.14;
      ey = (cam ? cam[1] : 0.95) + 0.02;
      ez = cam ? cam[2] : -0.35;
    }
    const lookYaw = Math.max(-2.35, Math.min(2.35, SHOWROOM.yaw || 0));
    const lookPitch = Math.max(-0.68, Math.min(0.52, SHOWROOM.pitch || -0.14));
    const cp = Math.cos(lookPitch);
    const tx = ex + Math.cos(lookYaw) * cp * 3.5;
    const ty = ey + Math.sin(lookPitch) * 3.5;
    const tz = ez + Math.sin(lookYaw) * cp * 3.5;
    q[0] = B[0] * ex + B[4] * ey + B[8] * ez + B[12];
    q[1] = B[1] * ex + B[5] * ey + B[9] * ez + B[13];
    q[2] = B[2] * ex + B[6] * ey + B[10] * ez + B[14];
    q[3] = B[0] * tx + B[4] * ty + B[8] * tz + B[12];
    q[4] = B[1] * tx + B[5] * ty + B[9] * tz + B[13];
    q[5] = B[2] * tx + B[6] * ty + B[10] * tz + B[14];
    q[6] = SHOWROOM.intFov || 0.96;
    q[7] = 0;
    return;
  }
  if (SHOWROOM.autoRotate && !SHOWROOM.dragging) {
    SHOWROOM.yaw += (dt || 0.016) * _srV("showroom.autoRotateRadPerSec", 0.24);
  }
  const cx = GS.cx || 0;
  const cy = (GS.cy || 0) + _srV("showroom.targetHeightOffset", 0.62);
  const cz = GS.cz || 0;
  const baseYaw = (GS.yaw || 0) + SHOWROOM.yaw;
  const cp = Math.cos(SHOWROOM.pitch);
  const sp = Math.sin(SHOWROOM.pitch);
  const ex = cx + Math.cos(baseYaw) * cp * SHOWROOM.dist;
  const ey = cy + sp * SHOWROOM.dist + _srV("showroom.eyeHeightOffset", 0.35);
  const ez = cz + Math.sin(baseYaw) * cp * SHOWROOM.dist;

  q[0] = ex;
  q[1] = ey;
  q[2] = ez;
  q[3] = cx;
  q[4] = cy + _srV("showroom.lookAtYBias", 0.05);
  q[5] = cz;
  q[6] = _srV("showroom.fovRad", 0.72); // FOV teleobjetivo suave de estudio (menos distorsión)
  q[7] = 0;
}

function showroomTickAndRender(dt) {
  if (!SHOWROOM.active) return;
  if (typeof RT !== "undefined") {
    RT[1] = dt;
    RT[0] += dt;
  }
  if (typeof gamePose === "function") gamePose();
  showroomCamera(CAMQ, dt);
  if (typeof setCameraQ === "function") setCameraQ();
  if (typeof GS !== "undefined" && GS.cut) {
    if (typeof R !== "undefined" && R.cam) R.cam.first = true;
    GS.cut = false;
  }
  if (typeof renderFrame === "function") renderFrame();
}

