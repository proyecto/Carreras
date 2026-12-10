"use strict";
/**
 * ui-garage.js - Panel interactivo de Garaje / Setup en el Showroom 3D.
 * Permite configurar piezas reales (alerón, splitter, amortiguadores, compuestos de neumáticos)
 * y reglajes (gasolina, reparto de peso, altura de suspensión, camber, frenada) por coche.
 */
(() => {
  let _open = false;

  function _activeShowroomCar() {
    if (
      typeof SHOWROOM !== "undefined" &&
      SHOWROOM.active &&
      SHOWROOM.brands &&
      SHOWROOM.brands[SHOWROOM.brandIdx]
    ) {
      const grp = SHOWROOM.brands[SHOWROOM.brandIdx];
      const entry = grp && grp.cars && grp.cars[SHOWROOM.carIdx];
      if (entry) {
        const reg =
          typeof CARS !== "undefined" && CARS.byId && CARS.byId[entry.id];
        return reg || entry;
      }
    }
    if (typeof CARS !== "undefined" && CARS.active) return CARS.active;
    return null;
  }

  function uiToggleGarage(forceState) {
    const panel = document.getElementById("sr-garage-panel");
    const btn = document.getElementById("sr-btn-garage");
    if (!panel) return;
    _open = typeof forceState === "boolean" ? forceState : !_open;
    panel.style.display = _open ? "flex" : "none";
    if (btn) btn.setAttribute("aria-expanded", _open ? "true" : "false");
    if (_open) uiGarageRefresh();
  }

  function _applyLivePreview(car, setup) {
    if (!car || typeof GarageSetup === "undefined") return;
    if (car.physics && typeof applyCarPhysics === "function") {
      applyCarPhysics(car);
    } else if (typeof VP !== "undefined") {
      VP.rideHeightM = (setup.rideHeightMm || 0) / 1000;
      VP.camberRad = ((setup.camberDeg || -2.0) * Math.PI) / 180;
    }
  }

  function uiGarageUpdate(field, value) {
    if (typeof GarageSetup === "undefined") return;
    const car = _activeShowroomCar();
    if (!car) return;
    const patch = {};
    patch[field] = value;
    const next = GarageSetup.set(car.id, patch);
    _applyLivePreview(car, next);
    uiGarageRefresh();
  }

  function uiGarageReset() {
    if (typeof GarageSetup === "undefined") return;
    const car = _activeShowroomCar();
    if (!car) return;
    const next = GarageSetup.reset(car.id);
    _applyLivePreview(car, next);
    uiGarageRefresh();
  }

  function uiGaragePreset(presetId) {
    if (typeof GarageSetup === "undefined" || !GarageSetup.applyPreset) return;
    const car = _activeShowroomCar();
    if (!car) return;
    const next = GarageSetup.applyPreset(car.id, presetId);
    _applyLivePreview(car, next);
    uiGarageRefresh();
  }

  function _renderSelect(id, items, selectedId) {
    const sel = /** @type {HTMLSelectElement|null} */ (document.getElementById(id));
    if (!sel) return;
    if (sel.options.length !== items.length) {
      sel.innerHTML = "";
      for (const it of items) {
        const opt = document.createElement("option");
        opt.value = it.id;
        opt.textContent = it.name;
        sel.appendChild(opt);
      }
    }
    sel.value = selectedId;
  }

  function uiGarageRefresh() {
    if (typeof GarageSetup === "undefined") return;
    const car = _activeShowroomCar();
    if (!car) return;
    const s = GarageSetup.get(car.id);
    const parts = GarageSetup.parts;
    _applyLivePreview(car, s);

    if (!_open) return;

    const title = document.getElementById("sr-garage-car");
    if (title) title.textContent = car.name || car.id || "Vehículo";

    _renderSelect("gr-wing", parts.wing, s.wing);
    _renderSelect("gr-splitter", parts.splitter, s.splitter);
    _renderSelect("gr-damper", parts.damper, s.damper);

    // Botones de compuesto de neumático (Blando / Medio / Duro)
    const tyreWrap = document.getElementById("gr-tyre-pills");
    if (tyreWrap) {
      tyreWrap.innerHTML = "";
      for (const t of parts.tyre) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "gr-tyre-pill" + (t.id === s.tyre ? " is-active" : "");
        b.innerHTML = `<span class="gr-dot" style="background:${t.color}"></span>${t.short}`;
        b.title = t.name;
        b.onclick = () => uiGarageUpdate("tyre", t.id);
        tyreWrap.appendChild(b);
      }
    }

    const setSlider = (id, valId, val, fmt) => {
      const inp = /** @type {HTMLInputElement|null} */ (document.getElementById(id));
      const out = document.getElementById(valId);
      if (inp) inp.value = String(val);
      if (out) out.textContent = fmt;
    };

    const sum = GarageSetup.getSummary(car, s);
    setSlider("gr-fuel", "gr-fuel-val", s.fuelL, `${s.fuelL} L (+${sum.fuelMassKg} kg · ~${sum.estLaps} v.)`);
    const frontPct = 100 - s.weightRearPct;
    setSlider("gr-weight", "gr-weight-val", s.weightRearPct, `${frontPct}% Del / ${s.weightRearPct}% Det`);
    setSlider("gr-ride", "gr-ride-val", s.rideHeightMm, `${s.rideHeightMm > 0 ? "+" : ""}${s.rideHeightMm} mm`);
    setSlider("gr-camber", "gr-camber-val", s.camberDeg, `${Number(s.camberDeg).toFixed(1)}°`);
    setSlider("gr-brake", "gr-brake-val", s.brakeBiasF, `${s.brakeBiasF}% Del`);
    setSlider("gr-psi-f", "gr-psi-val", s.psiFront || 20.3, `${Number(s.psiFront || 20.3).toFixed(1)} / ${Number(s.psiRear || 20.3).toFixed(1)} PSI`);
    const psiR = document.getElementById("gr-psi-r");
    if (psiR) psiR.value = String(s.psiRear || 20.3);
    setSlider("gr-diff", "gr-diff-val", s.diffPower || 55, `${s.diffPower || 55}%`);
    setSlider("gr-arb-f", "gr-arb-val", s.arbFront || 5, `${s.arbFront || 5} / ${s.arbRear || 5}`);
    const arbR = document.getElementById("gr-arb-r");
    if (arbR) arbR.value = String(s.arbRear || 5);
    setSlider("gr-toe", "gr-toe-val", s.toeDeg || 0, `${Number(s.toeDeg || 0).toFixed(2)}°`);

    const statsEl = document.getElementById("gr-summary");
    if (statsEl) {
      statsEl.innerHTML =
        `<span><b>${sum.totalMassKg} kg</b> total</span>` +
        `<span><b>${sum.downforce200Kg} kg</b> aero @200</span>` +
        `<span><b>μ ${sum.gripMu}</b> agarre</span>`;
    }
  }

  if (typeof window !== "undefined") {
    const w = /** @type {any} */ (window);
    w.uiToggleGarage = uiToggleGarage;
    w.uiGarageUpdate = uiGarageUpdate;
    w.uiGarageReset = uiGarageReset;
    w.uiGaragePreset = uiGaragePreset;
    w.uiGarageRefresh = uiGarageRefresh;
  }
})();
