"use strict";
/**
 * ui-garage.js - Panel interactivo de Garaje / Setup en el Showroom 3D.
 * Permite configurar piezas reales (alerón, splitter, amortiguadores, compuestos de neumáticos)
 * y reglajes (gasolina, reparto de peso, altura de suspensión, camber, frenada) por coche.
 */
(() => {
  let _open = false;
  let _previewSet = null;
  let _previewRegistered = false;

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

  function _rebuildPartPreviewMesh(car, setup) {
    const activeModel =
      typeof SHOWROOM !== "undefined" && SHOWROOM.active && SHOWROOM.carModel
        ? SHOWROOM.carModel
        : car;
    if (
      !activeModel ||
      !setup ||
      !activeModel.slotBody ||
      typeof MeshBuilder === "undefined" ||
      typeof MeshSet === "undefined" ||
      typeof mkFamily !== "function" ||
      typeof R === "undefined" ||
      !R
    ) {
      return;
    }
    if (!_previewSet) {
      const fam = R.families.proc_track || mkFamily("proc_track", { src: "mat_test", cull: "none" });
      _previewSet = new MeshSet(fam);
    }
    if (!_previewRegistered) {
      _previewRegistered = true;
      R.drawables.push(_previewSet);
    }
    _previewSet.items.length = 0;

    const mb = new MeshBuilder(4096);
    const cam = (activeModel && activeModel.cockpitCam) || (car && car.cockpitCam) || [-0.15, 0.96, -0.36];
    const wz = (activeModel && activeModel.steeringWheelPos ? activeModel.steeringWheelPos[2] : cam[2]) || -0.36;
    const sw = setup.steeringWheel || "wheel_gt3_butterfly_carbon";

    // Ocultar el volante de serie si el GLB lo trae separado (nodo steer/volante)
    let hasSeparateSteer = false;
    if (activeModel.set && Array.isArray(activeModel.set.items)) {
      for (const it of activeModel.set.items) {
        if (it && it.isSteeringWheel) {
          hasSeparateSteer = true;
          it.on = sw === "wheel_gt3_butterfly_carbon";
        }
      }
    }

    // 1) Volante GT3 intercambiable (6 modelos distintos visibles en vivo en cámara interior)
    const wx = activeModel.steeringWheelPos
      ? activeModel.steeringWheelPos[0]
      : (cam[0] || -0.15) + 0.36;
    const wy = activeModel.steeringWheelPos
      ? activeModel.steeringWheelPos[1]
      : (cam[1] || 0.96) - 0.14;
    const ringPath = (r, segs, flatBottom) => {
      const pts = [];
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const y = flatBottom ? Math.max(-r * 0.72, Math.sin(a) * r) : Math.sin(a) * r;
        pts.push([wx, wy + y, wz + Math.cos(a) * r]);
      }
      return pts;
    };

    if (sw === "wheel_gt3_round_endurance") {
      // OMP Redondo Endurance 320mm: aro completo Alcantara negro + marca superior amarilla + 3 radios
      mb.mat(0).color(0.11, 0.12, 0.14, 1);
      mb.tube(ringPath(0.155, 24, false), 0.016, 10, { closed: true, up: [1, 0, 0] });
      mb.mat(0).color(0.18, 0.19, 0.22, 1);
      mb.box(wx + 0.008, wy, wz, 0.018, 0.036, 0.28);
      mb.box(wx + 0.008, wy - 0.075, wz, 0.018, 0.14, 0.038);
      mb.mat(0).color(0.06, 0.07, 0.08, 1);
      mb.box(wx - 0.004, wy, wz, 0.026, 0.064, 0.064);
      mb.mat(0).color(0.98, 0.84, 0.08, 1);
      mb.box(wx - 0.004, wy + 0.155, wz, 0.036, 0.022, 0.028);
    } else if (sw === "wheel_gt3_yoke_pro") {
      // Cube Controls Yoke Pro: abierto arriba, puños verticales ergonómicos, barra LED azul cian
      mb.mat(0).color(0.07, 0.08, 0.1, 1);
      mb.box(wx + 0.004, wy - 0.01, wz, 0.024, 0.095, 0.22);
      mb.mat(0).color(0.14, 0.15, 0.18, 1);
      mb.box(wx - 0.006, wy, wz - 0.135, 0.034, 0.165, 0.036);
      mb.box(wx - 0.006, wy, wz + 0.135, 0.034, 0.165, 0.036);
      mb.mat(0).color(0.08, 0.82, 0.98, 1);
      mb.box(wx - 0.014, wy + 0.032, wz, 0.008, 0.016, 0.14);
      mb.mat(0).color(0.95, 0.22, 0.12, 1);
      mb.box(wx - 0.014, wy - 0.024, wz - 0.055, 0.012, 0.018, 0.018);
      mb.mat(0).color(0.15, 0.92, 0.35, 1);
      mb.box(wx - 0.014, wy - 0.024, wz + 0.055, 0.012, 0.018, 0.018);
    } else if (sw === "wheel_gt3_formula_led") {
      // Ascher F64 Formula LED: placa carbono compacta + puños azules + barra shift-LED completa
      mb.mat(0).color(0.05, 0.06, 0.08, 1);
      mb.box(wx + 0.004, wy, wz, 0.026, 0.138, 0.23);
      mb.mat(0).color(0.1, 0.44, 0.95, 1);
      mb.box(wx - 0.006, wy, wz - 0.132, 0.036, 0.15, 0.036);
      mb.box(wx - 0.006, wy, wz + 0.132, 0.036, 0.15, 0.036);
      mb.mat(0).color(0.12, 0.94, 0.32, 1);
      mb.box(wx - 0.015, wy + 0.056, wz - 0.052, 0.008, 0.014, 0.062);
      mb.mat(0).color(0.96, 0.16, 0.14, 1);
      mb.box(wx - 0.015, wy + 0.056, wz + 0.01, 0.008, 0.014, 0.052);
      mb.mat(0).color(0.18, 0.56, 0.98, 1);
      mb.box(wx - 0.015, wy + 0.056, wz + 0.066, 0.008, 0.014, 0.044);
    } else if (sw === "wheel_gt3_dshape_gt") {
      // Sparco D-Shape GT 310mm: aro base plana + marca superior roja + 3 radios aluminio cepillado
      mb.mat(0).color(0.1, 0.11, 0.13, 1);
      mb.tube(ringPath(0.15, 24, true), 0.016, 10, { closed: true, up: [1, 0, 0] });
      mb.mat(0).color(0.68, 0.7, 0.74, 1);
      mb.box(wx + 0.008, wy - 0.006, wz, 0.018, 0.032, 0.26);
      mb.box(wx + 0.008, wy - 0.06, wz, 0.018, 0.1, 0.036);
      mb.mat(0).color(0.92, 0.12, 0.1, 1);
      mb.box(wx - 0.004, wy + 0.15, wz, 0.036, 0.022, 0.028);
      mb.box(wx - 0.006, wy - 0.006, wz, 0.024, 0.048, 0.048);
    } else if (sw === "wheel_gt3_classic_wood") {
      // Nardi Heritage Corsa 330mm: aro madera caoba + 3 radios cromo brillante + centro negro
      mb.mat(0).color(0.52, 0.25, 0.08, 1);
      mb.tube(ringPath(0.16, 26, false), 0.015, 10, { closed: true, up: [1, 0, 0] });
      mb.mat(0).color(0.86, 0.88, 0.92, 1);
      mb.box(wx + 0.008, wy, wz, 0.014, 0.024, 0.295);
      mb.box(wx + 0.008, wy - 0.078, wz, 0.014, 0.148, 0.026);
      mb.mat(0).color(0.08, 0.08, 0.09, 1);
      mb.box(wx - 0.004, wy, wz, 0.026, 0.056, 0.056);
    } else if (!hasSeparateSteer) {
      // Volante Mariposa GT3 Carbono (por defecto cuando no hay nodo separado)
      // No añade geometría extra para mantener limpio el volante original del coche
    }

    // 2) Acento de marca del Asiento Baquet FIA (Recaro rojo / Sabelt amarillo / Sparco azul)
    const seatCol =
      setup.seat === "seat_sabelt_gtpad_endurance"
        ? [0.95, 0.78, 0.12]
        : setup.seat === "seat_sparco_evo_kevlar"
          ? [0.14, 0.44, 0.92]
          : [0.88, 0.12, 0.12];
    mb.mat(0).color(seatCol[0], seatCol[1], seatCol[2], 1);
    mb.box(-0.42, 0.76, wz, 0.04, 0.09, 0.24);
    mb.box(-0.42, 0.76, -wz, 0.04, 0.09, 0.24);

    // 3) Alerón trasero: Gurney flap + endplates altos en alta carga
    if (setup.wing === "monaco_high") {
      mb.mat(0).color(0.1, 0.11, 0.13, 1);
      mb.box(-2.14, 1.18, 0, 0.14, 0.035, 1.94);
      mb.mat(0).color(0.88, 0.12, 0.1, 1);
      mb.box(-2.14, 1.16, -0.98, 0.42, 0.26, 0.024);
      mb.box(-2.14, 1.16, 0.98, 0.42, 0.26, 0.024);
    }

    // 4) Splitter delantero extendido + canards en aero_pro
    if (setup.splitter === "aero_pro") {
      mb.mat(0).color(0.08, 0.09, 0.11, 1);
      mb.box(2.22, 0.11, 0, 0.22, 0.028, 1.88);
      mb.mat(0).color(0.88, 0.12, 0.1, 1);
      mb.box(2.02, 0.34, -0.94, 0.28, 0.025, 0.14);
      mb.box(2.02, 0.34, 0.94, 0.28, 0.025, 0.14);
    }

    if (mb.ni > 0) {
      _previewSet.add(mb.upload(), activeModel.slotBody, 3, 1e9);
    }

    // 5) Llantas GT3 intercambiables en las 4 ruedas (slotWheel[0..3])
    const rimId = setup.rim || "rim_bbs_fir_gold";
    const rimsList = (typeof GarageSetup !== "undefined" && GarageSetup.parts && GarageSetup.parts.rim) || [];
    const rimDef = rimsList.find((r) => r.id === rimId) || null;
    if (activeModel.set && Array.isArray(activeModel.set.items)) {
      for (const it of activeModel.set.items) {
        if (it && it.isRim) it.on = rimId === "rim_bbs_fir_gold";
      }
    }
    if (rimDef && rimId !== "rim_bbs_fir_gold" && Array.isArray(activeModel.slotWheel) && activeModel.slotWheel.length === 4) {
      const rCol = rimDef.color || [0.75, 0.78, 0.82];
      const lipCol = rimDef.lipColor || rCol;
      const spokes = Math.max(5, Math.min(12, rimDef.spokes || 10));
      for (let wi = 0; wi < 4; wi++) {
        const side = wi % 2 === 0 ? -1 : 1; // izq (-Z) / der (+Z)
        const zOut = side * 0.145;
        const rmb = new MeshBuilder(1024);
        // Aro exterior (lip)
        const lipPts = [];
        for (let i = 0; i < 24; i++) {
          const a = (i / 24) * Math.PI * 2;
          lipPts.push([Math.cos(a) * 0.235, Math.sin(a) * 0.235, zOut]);
        }
        rmb.mat(0).color(lipCol[0], lipCol[1], lipCol[2], 1);
        rmb.tube(lipPts, 0.016, 8, { closed: true, up: [0, 0, side] });
        // Radios de la llanta
        rmb.mat(0).color(rCol[0], rCol[1], rCol[2], 1);
        for (let s = 0; s < spokes; s++) {
          const a = (s / spokes) * Math.PI * 2;
          const p0 = [Math.cos(a) * 0.045, Math.sin(a) * 0.045, zOut - side * 0.012];
          const p1 = [Math.cos(a) * 0.228, Math.sin(a) * 0.228, zOut - side * 0.002];
          rmb.tube([p0, p1], 0.013, 6, { up: [0, 0, side] });
        }
        // Tuerca central Center-Lock anodizada roja
        rmb.mat(0).color(0.88, 0.14, 0.12, 1);
        rmb.box(0, 0, zOut + side * 0.006, 0.068, 0.068, 0.028);
        if (rmb.ni > 0) {
          _previewSet.add(rmb.upload(), activeModel.slotWheel[wi], 3, 1e9);
        }
      }
    }

    // 6) Frenos GT3 intercambiables (disco + pinza de color en las 4 ruedas)
    const brakeId = setup.brakeKit || "brake_frenocore_cc_yellow";
    const brakesList = (typeof GarageSetup !== "undefined" && GarageSetup.parts && GarageSetup.parts.brake) || [];
    const brakeDef = brakesList.find((b) => b.id === brakeId) || null;
    if (activeModel.set && Array.isArray(activeModel.set.items)) {
      for (const it of activeModel.set.items) {
        if (it && it.isBrake) it.on = brakeId === "brake_frenocore_cc_yellow";
      }
    }
    if (brakeDef && brakeId !== "brake_frenocore_cc_yellow" && Array.isArray(activeModel.slotWheel) && activeModel.slotWheel.length === 4) {
      const dCol = brakeDef.discColor || [0.45, 0.47, 0.5];
      const cCol = brakeDef.caliperColor || [0.9, 0.12, 0.12];
      for (let wi = 0; wi < 4; wi++) {
        const side = wi % 2 === 0 ? -1 : 1;
        const zDisc = side * 0.088;
        const bmb = new MeshBuilder(512);
        const discPts = [];
        for (let i = 0; i < 20; i++) {
          const a = (i / 20) * Math.PI * 2;
          discPts.push([Math.cos(a) * 0.165, Math.sin(a) * 0.165, zDisc]);
        }
        bmb.mat(0).color(dCol[0], dCol[1], dCol[2], 1);
        bmb.tube(discPts, 0.032, 6, { closed: true, up: [0, 0, side] });
        // Pinza de freno 6 pistones (orientada hacia el centro del coche)
        const cx = wi < 2 ? -0.145 : 0.145;
        bmb.mat(0).color(cCol[0], cCol[1], cCol[2], 1);
        bmb.box(cx, 0.02, zDisc + side * 0.012, 0.075, 0.145, 0.068);
        if (bmb.ni > 0) {
          _previewSet.add(bmb.upload(), activeModel.slotWheel[wi], 3, 1e9);
        }
      }
    }
  }

  function _applyLivePreview(car, setup) {
    if (!car || typeof GarageSetup === "undefined") return;
    if (car.physics && typeof applyCarPhysics === "function") {
      applyCarPhysics(car);
    } else if (typeof VP !== "undefined") {
      VP.rideHeightM = (setup.rideHeightMm || 0) / 1000;
      VP.camberRad = ((setup.camberDeg || -2.0) * Math.PI) / 180;
    }
    _rebuildPartPreviewMesh(car, setup);
  }

  function uiGarageUpdate(field, value) {
    if (typeof GarageSetup === "undefined") return;
    const car = _activeShowroomCar();
    if (!car) return;
    const patch = {};
    patch[field] = value;
    const next = GarageSetup.set(car.id, patch);
    _applyLivePreview(car, next);
    if (typeof showroomSetCameraMode === "function" && typeof SHOWROOM !== "undefined" && SHOWROOM.active) {
      if (field === "steeringWheel") {
        showroomSetCameraMode("interior");
      } else if (field === "seat") {
        showroomSetCameraMode("exterior");
        SHOWROOM.autoRotate = false;
        SHOWROOM.yaw = 1.15;
      } else if (field === "rim" || field === "brakeKit") {
        showroomSetCameraMode("exterior");
        SHOWROOM.autoRotate = false;
        SHOWROOM.yaw = Math.PI * 0.5;
      } else if (field === "wing" || field === "splitter" || field === "mirror") {
        showroomSetCameraMode("exterior");
        SHOWROOM.autoRotate = false;
        SHOWROOM.yaw = field === "wing" ? Math.PI + 0.45 : field === "splitter" ? 0.35 : 0.95;
      }
    }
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
    _renderSelect("gr-steering", parts.steering_wheel || [], s.steeringWheel);
    _renderSelect("gr-seat", parts.seat || [], s.seat);
    _renderSelect("gr-mirror", parts.mirror || [], s.mirror);
    _renderSelect("gr-rim", parts.rim || [], s.rim || "rim_bbs_fir_gold");
    _renderSelect("gr-brake-kit", parts.brake || [], s.brakeKit || "brake_frenocore_cc_yellow");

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
    const psiR = /** @type {HTMLInputElement | null} */ (document.getElementById("gr-psi-r"));
    if (psiR) psiR.value = String(s.psiRear || 20.3);
    setSlider("gr-diff", "gr-diff-val", s.diffPower || 55, `${s.diffPower || 55}%`);
    setSlider("gr-arb-f", "gr-arb-val", s.arbFront || 5, `${s.arbFront || 5} / ${s.arbRear || 5}`);
    const arbR = /** @type {HTMLInputElement | null} */ (document.getElementById("gr-arb-r"));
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
