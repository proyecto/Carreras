"use strict";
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
    } catch {}
  });
  stage.addEventListener("pointermove", (e) => {
    if (!SHOWROOM.active || !SHOWROOM.dragging) return;
    const dx = e.clientX - SHOWROOM.lastX;
    const dy = e.clientY - SHOWROOM.lastY;
    SHOWROOM.lastX = e.clientX;
    SHOWROOM.lastY = e.clientY;
    SHOWROOM.yaw -= dx * _srV("showroom.dragYawSens", 0.0085);
    SHOWROOM.pitch = Math.max(
      _srV("showroom.pitchMin", 0.04),
      Math.min(
        _srV("showroom.pitchMax", 0.65),
        SHOWROOM.pitch + dy * _srV("showroom.dragPitchSens", 0.006),
      ),
    );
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

function showroomSetCameraMode(mode) {
  SHOWROOM.camMode = mode === "interior" ? "interior" : "exterior";
  if (SHOWROOM.camMode === "interior") {
    SHOWROOM.autoRotate = false;
    SHOWROOM.yaw = 0;
    SHOWROOM.pitch = -0.06;
  } else {
    SHOWROOM.autoRotate = true;
    SHOWROOM.pitch = _srV("showroom.initialPitch", 0.16);
  }
  const btn = $("sr-btn-cam");
  if (btn) {
    const isInt = SHOWROOM.camMode === "interior";
    btn.textContent = isInt ? "👁️ Exterior" : "👁️ Interior";
    btn.setAttribute("aria-pressed", isInt ? "true" : "false");
  }
  if (typeof GS !== "undefined") GS.cut = true;
}

function showroomToggleCamera() {
  showroomSetCameraMode(SHOWROOM.camMode === "interior" ? "exterior" : "interior");
}

function showroomCamera(q, dt) {
  if (!SHOWROOM.active) return;
  if (SHOWROOM.camMode === "interior" && typeof GS !== "undefined" && GS.body) {
    const B = GS.body;
    const activeCar = SHOWROOM.carModel || (typeof CARS !== "undefined" ? CARS.active : null);
    const cam = activeCar && activeCar.cockpitCam ? activeCar.cockpitCam : null;
    const ex = (cam ? cam[0] : -0.15) - 0.16;
    const ey = (cam ? cam[1] : 0.96) + 0.03;
    const ez = cam ? cam[2] : -0.34;
    const lookYaw = Math.max(-1.1, Math.min(1.1, SHOWROOM.yaw || 0));
    const lookPitch = Math.max(-0.55, Math.min(0.45, SHOWROOM.pitch || -0.06));
    const tx = ex + Math.cos(lookYaw) * Math.cos(lookPitch) * 3.5;
    const ty = ey + Math.sin(lookPitch) * 3.5;
    const tz = ez + Math.sin(lookYaw) * Math.cos(lookPitch) * 3.5;
    q[0] = B[0] * ex + B[4] * ey + B[8] * ez + B[12];
    q[1] = B[1] * ex + B[5] * ey + B[9] * ez + B[13];
    q[2] = B[2] * ex + B[6] * ey + B[10] * ez + B[14];
    q[3] = B[0] * tx + B[4] * ty + B[8] * tz + B[12];
    q[4] = B[1] * tx + B[5] * ty + B[9] * tz + B[13];
    q[5] = B[2] * tx + B[6] * ty + B[10] * tz + B[14];
    q[6] = 1.02;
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

function showroomRenderHUD() {
  const grp = SHOWROOM.brands[SHOWROOM.brandIdx];
  if (!grp) return;
  const car = grp.cars[SHOWROOM.carIdx] || grp.cars[0];
  if (!car) return;

  const brandEl = $("sr-brand-name");
  const brandCntEl = $("sr-brand-count");
  const modelEl = $("sr-model-name");
  if (typeof window !== "undefined" && typeof window.uiGarageRefresh === "function") {
    window.uiGarageRefresh();
  }
  const specsEl = $("sr-model-specs");
  const counterEl = $("sr-model-counter");
  const swatchEl = $("sr-model-swatch");
  const pillsEl = $("sr-model-pills");
  const prevBtn = $("sr-prev-car");
  const nextBtn = $("sr-next-car");

  if (brandEl) brandEl.textContent = grp.brand;
  if (brandCntEl)
    brandCntEl.textContent = `${SHOWROOM.brandIdx + 1} / ${SHOWROOM.brands.length} marcas`;
  if (modelEl)
    modelEl.textContent =
      typeof I18N !== "undefined" ? I18N.carName(car) : car.name;
  if (specsEl)
    specsEl.textContent =
      typeof I18N !== "undefined"
        ? I18N.carSpecs(car)
        : car.specs || car.subtitle || "";
  if (counterEl)
    counterEl.textContent = `${SHOWROOM.carIdx + 1} / ${grp.cars.length}`;
  if (swatchEl && car.accent)
    swatchEl.style.background = car.accent;

  if (prevBtn) prevBtn.disabled = false;
  if (nextBtn) nextBtn.disabled = false;

  if (pillsEl) {
    pillsEl.innerHTML = "";
    grp.cars.forEach((c, idx) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "sr-pill" + (idx === SHOWROOM.carIdx ? " is-active" : "");
      b.textContent = c.name.replace(new RegExp("^" + grp.brand + "\\s*", "i"), "") || c.name;
      b.onclick = () => showroomSelectIndex(idx);
      pillsEl.appendChild(b);
    });
  }
}

async function showroomLoadAndDisplay(entry) {
  if (!entry) return;
  const token = ++SHOWROOM.loadToken;
  const loaderEl = $("sr-loading");
  const hintEl = document.querySelector(".sr-orbit-hint");

  // Si WebGPU aún no ha arrancado (menú inicial), arrancar el motor 3D automáticamente para el concesionario
  const gpuReady =
    typeof GAME !== "undefined" &&
    GAME.ready &&
    typeof G !== "undefined" &&
    !!G.dev;
  if (!gpuReady) {
    if (typeof bootSimulation === "function" && !SHOWROOM._booting) {
      SHOWROOM._booting = true;
      if (loaderEl) {
        loaderEl.textContent = "Iniciando motor 3D…";
        loaderEl.style.display = "inline-flex";
      }
      const prevSel = UI.selCar;
      UI.selCar = entry.id;
      if (typeof window !== "undefined") {
        window.__activeCarEntry = null;
        window.__rivalCarEntries = null;
        window.__showroomBootNoRivals = true;
      }
      try {
        await bootSimulation(false);
      } catch (e) {
        globalThis.Logger?.warn("[Showroom] Error arrancando motor 3D:", e);
      } finally {
        if (typeof window !== "undefined") {
          delete window.__showroomBootNoRivals;
        }
        SHOWROOM._booting = false;
        UI.selCar = prevSel;
      }
      if (!SHOWROOM.active) return;
      SHOWROOM.origCar = typeof carObj === "function" ? carObj() : null;
      if (SHOWROOM.origCar) {
        SHOWROOM.cache.set(SHOWROOM.origCar.id, SHOWROOM.origCar);
        SHOWROOM.carModel = SHOWROOM.origCar;
      }
      if (UI.el) UI.el.style.display = "none";
      if (typeof hudVis === "function") hudVis(false);
      if (typeof R !== "undefined" && R.mirror) {
        SHOWROOM.prevMirrorActive = !!R.mirror.active;
        R.mirror.active = false;
      }
      UI.st = typeof ST !== "undefined" && ST.SHOWROOM !== undefined ? ST.SHOWROOM : 7;
      if (loaderEl) loaderEl.textContent = "Cargando 3D…";
      // Si el usuario cambió de modelo mientras arrancaba, cargar el modelo actual
      const curGrp = SHOWROOM.brands[SHOWROOM.brandIdx];
      const curEntry = curGrp ? curGrp.cars[SHOWROOM.carIdx] : entry;
      if (curEntry && (!SHOWROOM.origCar || SHOWROOM.origCar.id !== curEntry.id)) {
        return showroomLoadAndDisplay(curEntry);
      }
      if (loaderEl) loaderEl.style.display = "none";
      if (typeof GS !== "undefined") GS.cut = true;
      return;
    }
    return;
  }
  if (hintEl) {
    hintEl.textContent = "Arrastra para girar 360° · Rueda para zoom · ← / → cambia de modelo";
  }

  // Ocultar todos los coches en caché / coche original para que nunca se solapen
  showroomHideAllCars(null);

  // Si es el coche activo ya cargado en GPU, mostrarlo al instante
  if (SHOWROOM.origCar && SHOWROOM.origCar.id === entry.id) {
    SHOWROOM.carModel = SHOWROOM.origCar;
    showroomSetCarVisible(SHOWROOM.carModel, true);
    if (loaderEl) loaderEl.style.display = "none";
    if (typeof GS !== "undefined") GS.cut = true;
    return;
  }

  // Si ya estaba en caché de esta sesión del concesionario
  if (SHOWROOM.cache.has(entry.id)) {
    SHOWROOM.carModel = SHOWROOM.cache.get(entry.id);
    showroomSetCarVisible(SHOWROOM.carModel, true);
    if (loaderEl) loaderEl.style.display = "none";
    if (typeof GS !== "undefined") GS.cut = true;
    return;
  }

  // Carga dinámica en vivo del GLB + texturas DDS/PNG en WebGPU (instancia aislada sin pisar rivales en CARS.byId)
  if (loaderEl) loaderEl.style.display = "inline-flex";
  try {
    const model = await CarFactory.loadFromJSON(entry.json, { autoRegister: false });
    if (token !== SHOWROOM.loadToken || !SHOWROOM.active) return;
    if (model && typeof model.build === "function") {
      await model.build();
      if (typeof R !== "undefined" && Array.isArray(R.pending) && R.pending.length) {
        await Promise.all(R.pending);
      }
      model.built = true;
    }
    if (token !== SHOWROOM.loadToken || !SHOWROOM.active) {
      if (model) {
        SHOWROOM.cache.set(entry.id, model);
        showroomSetCarVisible(model, false);
      }
      return;
    }
    SHOWROOM.cache.set(entry.id, model);
    SHOWROOM.carModel = model;
    showroomHideAllCars(model);
    showroomSetCarVisible(model, true);
    if (typeof GS !== "undefined") GS.cut = true;
  } catch (err) {
    globalThis.Logger?.warn("[Showroom] Error cargando modelo 3D:", entry.id, err);
    if (SHOWROOM.origCar) {
      SHOWROOM.carModel = SHOWROOM.origCar;
      showroomSetCarVisible(SHOWROOM.origCar, true);
    }
  } finally {
    if (token === SHOWROOM.loadToken && loaderEl) {
      loaderEl.style.display = "none";
    }
  }
}

function uiOpenShowroom(brandName, startCarId) {
  if (typeof Patterns !== "undefined" && Patterns.GameStateManagerSingleton) {
    Patterns.GameStateManagerSingleton.transition(7);
  }
  const el = $("showroom");
  if (!el) return;
  showroomBindPointer();

  SHOWROOM.brands = uiGroupCarsByBrand();
  if (!SHOWROOM.brands.length) return;

  let bIdx = SHOWROOM.brands.findIndex((g) => g.brand === brandName);
  if (bIdx < 0) bIdx = 0;
  SHOWROOM.brandIdx = bIdx;

  const grp = SHOWROOM.brands[bIdx];
  let cIdx = startCarId ? grp.cars.findIndex((c) => c.id === startCarId) : 0;
  if (cIdx < 0) cIdx = 0;
  SHOWROOM.carIdx = cIdx;

  SHOWROOM.prevState = UI.st;
  SHOWROOM.origCar = typeof carObj === "function" ? carObj() : null;
  if (SHOWROOM.origCar && !SHOWROOM.cache.has(SHOWROOM.origCar.id)) {
    SHOWROOM.cache.set(SHOWROOM.origCar.id, SHOWROOM.origCar);
  }
  SHOWROOM.active = true;
  SHOWROOM.autoRotate = true;
  SHOWROOM.yaw = 0.65;
  SHOWROOM.pitch = 0.16;
  SHOWROOM.dist = 4.8;
  UI.st = typeof ST !== "undefined" && ST.SHOWROOM !== undefined ? ST.SHOWROOM : 7;

  if (typeof R !== "undefined" && R.mirror) {
    SHOWROOM.prevMirrorActive = !!R.mirror.active;
    R.mirror.active = false;
  }
  if (typeof hudVis === "function") hudVis(false);
  if (UI.el) UI.el.style.display = "none";
  el.style.display = "flex";
  if (typeof GS !== "undefined") GS.cut = true;

  showroomRenderHUD();
  showroomLoadAndDisplay(grp.cars[cIdx]);
}

function showroomStepCar(dir) {
  if (!SHOWROOM.active) return;
  const grp = SHOWROOM.brands[SHOWROOM.brandIdx];
  if (!grp) return;
  if (grp.cars.length <= 1) {
    showroomStepBrand(dir);
    return;
  }
  const n = grp.cars.length;
  SHOWROOM.carIdx = (SHOWROOM.carIdx + dir + n) % n;
  SHOWROOM.autoRotate = true;
  showroomRenderHUD();
  showroomLoadAndDisplay(grp.cars[SHOWROOM.carIdx]);
}

function showroomSelectIndex(idx) {
  if (!SHOWROOM.active) return;
  const grp = SHOWROOM.brands[SHOWROOM.brandIdx];
  if (!grp || idx < 0 || idx >= grp.cars.length) return;
  if (idx === SHOWROOM.carIdx) return;
  SHOWROOM.carIdx = idx;
  SHOWROOM.autoRotate = true;
  showroomRenderHUD();
  showroomLoadAndDisplay(grp.cars[SHOWROOM.carIdx]);
}

function showroomStepBrand(dir) {
  if (!SHOWROOM.active || !SHOWROOM.brands.length) return;
  const n = SHOWROOM.brands.length;
  SHOWROOM.brandIdx = (SHOWROOM.brandIdx + dir + n) % n;
  SHOWROOM.carIdx = 0;
  SHOWROOM.autoRotate = true;
  showroomRenderHUD();
  showroomLoadAndDisplay(SHOWROOM.brands[SHOWROOM.brandIdx].cars[0]);
}

function uiCloseShowroom(confirmChoice) {
  if (typeof window !== "undefined" && typeof window.uiToggleGarage === "function") {
    window.uiToggleGarage(false);
  }
  if (typeof Patterns !== "undefined" && Patterns.GameStateManagerSingleton) {
    Patterns.GameStateManagerSingleton.transition(0);
  }
  if (!SHOWROOM.active) return;
  const grp = SHOWROOM.brands[SHOWROOM.brandIdx];
  const chosen = grp ? grp.cars[SHOWROOM.carIdx] : null;

  SHOWROOM.loadToken++;
  SHOWROOM.active = false;

  // Ocultar todos los coches de vista previa y restaurar el coche activo original
  showroomHideAllCars(SHOWROOM.origCar);
  if (SHOWROOM.origCar) {
    showroomSetCarVisible(SHOWROOM.origCar, true);
  }
  SHOWROOM.carModel = null;

  if (confirmChoice && chosen) {
    UI.selCar = chosen.id;
    if (typeof saveSelection === "function") {
      saveSelection(UI.selCar, UI.selTrack || (TRACKS.active ? TRACKS.active.id : ""), {
        rival: UI.selRival,
        rivalCar: UI.selRivalCar,
        rivalCount: UI.selRivalCount,
        laps: UI.selLaps,
      });
    }
  }

  const el = $("showroom");
  if (el) el.style.display = "none";
  if (UI.el) UI.el.style.display = "flex";
  UI.st = SHOWROOM.prevState || ST.INICIO;
  if (typeof R !== "undefined" && R.mirror) {
    R.mirror.active = SHOWROOM.prevMirrorActive;
  }
  if (typeof GS !== "undefined") {
    GS.cut = true;
    GS.chaseInit = false;
  }
  if (typeof uiBuildSelectors === "function") uiBuildSelectors();
  if (typeof uiUpdatePrimaryBtn === "function") uiUpdatePrimaryBtn();
}
