"use strict";
/**
 * ui-showroom.js - Navegación, carga de modelos y HUD del Showroom 3D.
 * Responsabilidad Única (SRP):
 * - Cargar y mostrar coches seleccionados en el Showroom 3D.
 * - Actualizar el HUD de especificaciones y gestionar la navegación por marcas y modelos.
 */
/**
 * Paleta oficial de decoraciones (liveries) seleccionables en el Showroom 3D y usadas por rivales IA.
 */
const SHOWROOM_LIVERIES = [
  { id: "factory", name: "Fábrica", css: "linear-gradient(135deg,#e2e8f0,#64748b)", rgb: [1, 1, 1], strength: 0.0 },
  { id: "papaya", name: "Papaya GT", css: "#ff7a00", rgb: [0.98, 0.42, 0.02], strength: 0.88 },
  { id: "silver", name: "Plata Flecha", css: "#cbd5e1", rgb: [0.76, 0.80, 0.84], strength: 0.84 },
  { id: "corsa", name: "Rojo Corsa", css: "#dc2626", rgb: [0.85, 0.07, 0.07], strength: 0.88 },
  { id: "gulf", name: "Azul Gulf", css: "#38bdf8", rgb: [0.16, 0.68, 0.92], strength: 0.86 },
  { id: "brg", name: "Verde Racing", css: "#15803d", rgb: [0.06, 0.42, 0.18], strength: 0.88 },
  { id: "stealth", name: "Negro Stealth", css: "#18181b", rgb: [0.07, 0.08, 0.10], strength: 0.88 },
  { id: "yellow", name: "Amarillo Modena", css: "#eab308", rgb: [0.94, 0.72, 0.04], strength: 0.88 },
];

const _LIVERY_STORE_KEY = "carreras_livery_v1";
const _liveryMap = (() => {
  try {
    const raw = typeof localStorage !== "undefined" ? localStorage.getItem(_LIVERY_STORE_KEY) : null;
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
})();

/**
 * Devuelve el descriptor de livery activo para un coche concreto.
 * @param {string} carId Identificador del vehículo.
 * @returns {{ id: string, name: string, css: string, rgb: number[], strength: number }} Livery seleccionada.
 */
function getCarLiveryTint(carId) {
  const lid = (carId && _liveryMap[carId]) || "factory";
  return SHOWROOM_LIVERIES.find((l) => l.id === lid) || SHOWROOM_LIVERIES[0];
}

/**
 * Devuelve una livery determinista para un rival IA según su índice de parrilla (evita clones idénticos).
 * @param {number} rivalIdx Índice del rival en parrilla.
 * @returns {{ id: string, name: string, css: string, rgb: number[], strength: number }} Livery del rival.
 */
function getRivalLiveryTint(rivalIdx) {
  const pool = SHOWROOM_LIVERIES.slice(1);
  return pool[Math.abs(rivalIdx | 0) % pool.length];
}

/**
 * Selecciona y persiste una decoración (livery) para el coche actual del Showroom 3D.
 * @param {string} carId Identificador del vehículo.
 * @param {string} liveryId Identificador de la livery en SHOWROOM_LIVERIES.
 * @returns {void}
 */
function showroomSelectLivery(carId, liveryId) {
  if (!carId) return;
  _liveryMap[carId] = liveryId || "factory";
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(_LIVERY_STORE_KEY, JSON.stringify(_liveryMap));
    }
  } catch {
    /* ignore storage quota */
  }
  if (typeof SHOWROOM !== "undefined" && SHOWROOM.carModel && SHOWROOM.carModel.slotBody !== undefined && typeof objParams === "function") {
    const liv = getCarLiveryTint(carId);
    const bp = objParams(SHOWROOM.carModel.slotBody);
    if (bp) {
      bp[4] = liv.rgb[0];
      bp[5] = liv.rgb[1];
      bp[6] = liv.rgb[2];
      bp[7] = liv.strength;
    }
  }
  showroomRenderHUD();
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

  const livEl = $("sr-liveries");
  if (livEl && car) {
    const activeLiv = getCarLiveryTint(car.id);
    livEl.innerHTML = "";
    SHOWROOM_LIVERIES.forEach((liv) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "sr-livery-btn" + (liv.id === activeLiv.id ? " is-active" : "");
      btn.style.background = liv.css;
      btn.title = `Livery: ${liv.name}`;
      btn.setAttribute("aria-label", `Livery ${liv.name}`);
      btn.setAttribute("aria-checked", String(liv.id === activeLiv.id));
      btn.onclick = () => showroomSelectLivery(car.id, liv.id);
      livEl.appendChild(btn);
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
    showroomSchedulePreload();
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
  SHOWROOM.yaw = 0.65;
  SHOWROOM.dist = 4.8;
  if (typeof showroomSetCameraMode === "function") showroomSetCameraMode("exterior");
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

let _srPreloadTimer = null;
/**
 * Precarga progresivamente en segundo plano los modelos 3D de marcas adyacentes del Concesionario
 * durante ratos inactivos para que el cambio entre marcas sea instantáneo.
 * @returns {void}
 */
const _srPreloading = new Set();
function showroomSchedulePreload() {
  if (_srPreloadTimer) clearTimeout(_srPreloadTimer);
  if (typeof SHOWROOM === "undefined" || !SHOWROOM.active || !Array.isArray(SHOWROOM.brands)) return;
  const n = SHOWROOM.brands.length;
  if (n <= 1) return;
  const nextBrand = SHOWROOM.brands[(SHOWROOM.brandIdx + 1) % n];
  const prevBrand = SHOWROOM.brands[(SHOWROOM.brandIdx - 1 + n) % n];
  const targets = [nextBrand && nextBrand.cars[0], prevBrand && prevBrand.cars[0]].filter(
    (e) => e && e.id && e.json && !SHOWROOM.cache.has(e.id) && !_srPreloading.has(e.id),
  );
  if (!targets.length) return;
  _srPreloadTimer = setTimeout(async () => {
    _srPreloadTimer = null;
    if (!SHOWROOM.active) return;
    const entry = targets[0];
    if (SHOWROOM.cache.has(entry.id) || _srPreloading.has(entry.id)) return;
    _srPreloading.add(entry.id);
    try {
      const model = await CarFactory.loadFromJSON(entry.json, { autoRegister: false });
      if (model && typeof model.build === "function") {
        await model.build();
        if (typeof R !== "undefined" && Array.isArray(R.pending) && R.pending.length) {
          await Promise.all(R.pending);
        }
        model.built = true;
      }
      if (model) {
        SHOWROOM.cache.set(entry.id, model);
        if (SHOWROOM.carModel !== model) {
          showroomSetCarVisible(model, false);
        }
      }
    } catch {
      /* precarga oportunista: no bloquea la UI */
    } finally {
      _srPreloading.delete(entry.id);
    }
  }, 320);
}
