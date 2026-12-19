"use strict";
/**
 * garage-setup.js - Catálogo de piezas reales y configuración (setup) por coche:
 * alerón trasero, splitter delantero, amortiguadores, compuestos de neumáticos,
 * cantidad de gasolina, reparto de peso, altura de suspensión, camber y reparto de frenada.
 */
(() => {
  const GARAGE_CFG =
    (typeof window !== "undefined" &&
      /** @type {any} */ (window).__CFG_GAME_GARAGE) ||
    (typeof require === "function"
      ? (() => {
          try {
            return require("../config/game/garage.json");
          } catch {
            return {};
          }
        })()
      : {});
  const _gC = (GARAGE_CFG && GARAGE_CFG.garage) || {};
  const _gv = (k, def) =>
    _gC[k] && _gC[k].value !== undefined ? _gC[k].value : def;
  const STORAGE_KEY = _gv("storageKey", "carreras_garage_setup_v1");
  const FUEL_DENSITY_KG_PER_L = _gv("fuelDensityKgPerL", 0.75);
  const DEFAULT_FUEL_MAX = _gv("defaultFuelMaxL", 100);

  const FALLBACK_PARTS =
    (typeof window !== "undefined" && window.__CFG_GAME_PARTS) ||
    (typeof require === "function"
      ? (() => { try { return require("../config/game/parts.json"); } catch { return null; } })()
      : null) || {
      wing: [{ id: "gt3_std", name: "GT3 Estándar", clADelta: 0, cdADelta: 0, aeroSplitFDelta: 0, massDelta: 0 }],
      splitter: [{ id: "std", name: "Estándar", clADelta: 0, cdADelta: 0, aeroSplitFDelta: 0, frontResist: 1.0 }],
      suspension: [{ id: "gt3_race", name: "GT3 Carrera", stiffMult: 1.0, dampMult: 1.0, rideDelta: 0 }],
      camber: [{ id: "race", name: "Carrera", camberRad: -0.044, gripMult: 1.02 }],
      tyre: [
        { id: "soft", name: "Blandos", short: "SOFT", color: "#ef4444", muMult: 1.06, wearRate: 1.65, optTemp: 90 },
        { id: "medium", name: "Medios", short: "MED", color: "#eab308", muMult: 1.0, wearRate: 1.0, optTemp: 85 },
        { id: "hard", name: "Duros", short: "HARD", color: "#e2e8f0", muMult: 0.95, wearRate: 0.58, optTemp: 80 },
        { id: "wet", name: "Lluvia", short: "WET", color: "#38bdf8", muMult: 0.96, wearRate: 1.25, optTemp: 55 },
      ],
      steering_wheel: [{ id: "wheel_gt3_butterfly_carbon", name: "Volante Mariposa GT3 Carbono", physics: { massDeltaKg: -0.6, steerGainMult: 1.03 } }],
      seat: [{ id: "seat_recaro_pro_racer_carbon", name: "Recaro Pro Racer RMS Carbon FIA", physics: { massDeltaKg: -4.5, cgShiftY: -0.006 } }],
      mirror: [{ id: "mirror_gt3_carbon_pod", name: "Retrovisores GT3 Carbono Estándar", physics: { massDeltaKg: 0, cdADelta: 0 } }],
    };

  const DEFAULT_GT3_PARTS = {
    steering_wheel: [{ id: "wheel_gt3_butterfly_carbon", name: "Volante Mariposa GT3 Carbono", physics: { massDeltaKg: -0.6, steerGainMult: 1.03 } }],
    seat: [{ id: "seat_recaro_pro_racer_carbon", name: "Stratos Pro Carbon FIA", physics: { massDeltaKg: -4.5, cgShiftY: -0.006 } }],
    mirror: [{ id: "mirror_gt3_carbon_pod", name: "Retrovisores GT3 Carbono Estándar", physics: { massDeltaKg: 0, cdADelta: 0 } }],
    rim: [{ id: "rim_bbs_fir_gold", name: "VortexForge Monoblock (Oro)", spokes: 10, color: [0.85, 0.68, 0.24], lipColor: [0.78, 0.62, 0.22], physics: { massDeltaKg: 0, gripMult: 1.0 } }],
    brake: [{ id: "brake_frenocore_cc_yellow", name: "FrenoCore Carbon-Ceramic 390mm (Pinza Amarilla)", discColor: [0.32, 0.33, 0.36], caliperColor: [0.95, 0.78, 0.08], physics: { massDeltaKg: 0, brakeForceMult: 1.0 } }],
  };

  let _parts = Object.assign({}, DEFAULT_GT3_PARTS, FALLBACK_PARTS);
  let _store = {};

  function _getStorage() {
    if (typeof Patterns !== "undefined" && Patterns.StorageAdapterSingleton) {
      return Patterns.StorageAdapterSingleton;
    }
    return null;
  }

  function _loadStore() {
    const st = _getStorage();
    if (st) {
      _store = st.getJSON(STORAGE_KEY, {}) || {};
      return;
    }
    if (typeof localStorage === "undefined") return;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) _store = JSON.parse(raw) || {};
    } catch {
      _store = {};
    }
  }

  function _saveStore() {
    const st = _getStorage();
    if (st) {
      st.setJSON(STORAGE_KEY, _store);
      return;
    }
    if (typeof localStorage === "undefined") return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(_store));
    } catch {
      // Ignorar cuota llena
    }
  }

  _loadStore();

  // Cargar catálogo JSON si estamos en navegador (no bloqueante)
  if (typeof fetch === "function" && typeof window !== "undefined") {
    const ver = window.CACHE_VERSION
      ? `?v=${encodeURIComponent(window.CACHE_VERSION)}`
      : "";
    fetch(`config/game/parts.json${ver}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j && j.wing && j.tyre) _parts = Object.assign({}, _parts, j);
      })
      .catch(() => {});
    fetch(`models/cars/parts/manifest.json${ver}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((list) => {
        if (!Array.isArray(list)) return;
        list.forEach((entry) => {
          if (!entry || !entry.json || !entry.category) return;
          fetch(`${entry.json}${ver}`)
            .then((r) => (r.ok ? r.json() : null))
            .then((catData) => {
              if (catData && Array.isArray(catData.parts) && catData.parts.length) {
                _parts[entry.category] = catData.parts;
              }
            })
            .catch(() => {});
        });
      })
      .catch(() => {});
  }

  function defaultSetup() {
    return {
      wing: "gt3_std",
      splitter: "std",
      damper: "bilstein_bal",
      tyre: "medium",
      steeringWheel: "wheel_gt3_butterfly_carbon",
      seat: "seat_recaro_pro_racer_carbon",
      mirror: "mirror_gt3_carbon_pod",
      rim: "rim_bbs_fir_gold",
      brakeKit: "brake_frenocore_cc_yellow",
      fuelL: 50,
      weightRearPct: 50,
      rideHeightMm: 0,
      camberDeg: -2.0,
      brakeBiasF: 60,
    };
  }

  function findPart(cat, id) {
    const list = _parts[cat] || FALLBACK_PARTS[cat] || [];
    return list.find((p) => p.id === id) || list[0];
  }

  function sanitize(raw) {
    const d = defaultSetup();
    const s = Object.assign({}, d, raw || {});
    s.wing = findPart("wing", s.wing).id;
    s.splitter = findPart("splitter", s.splitter).id;
    s.damper = findPart("damper", s.damper).id;
    s.tyre = findPart("tyre", s.tyre).id;
    s.steeringWheel = findPart("steering_wheel", s.steeringWheel).id;
    s.seat = findPart("seat", s.seat).id;
    s.mirror = findPart("mirror", s.mirror).id;
    s.fuelL = Math.max(
      5,
      Math.min(DEFAULT_FUEL_MAX, Number(s.fuelL) || d.fuelL),
    );
    s.weightRearPct = Math.max(
      35,
      Math.min(65, Number(s.weightRearPct) || d.weightRearPct),
    );
    s.rideHeightMm = Math.max(-15, Math.min(20, Number(s.rideHeightMm) || 0));
    s.camberDeg = Math.max(
      -4.5,
      Math.min(0.0, Number(s.camberDeg) ?? d.camberDeg),
    );
    s.brakeBiasF = Math.max(
      48,
      Math.min(72, Number(s.brakeBiasF) || d.brakeBiasF),
    );
    s.psiFront = Math.max(17.0, Math.min(24.0, Number(s.psiFront) || 20.3));
    s.psiRear = Math.max(17.0, Math.min(24.0, Number(s.psiRear) || 20.3));
    s.arbFront = Math.max(1, Math.min(10, Number(s.arbFront) || 5));
    s.arbRear = Math.max(1, Math.min(10, Number(s.arbRear) || 5));
    s.diffPower = Math.max(20, Math.min(85, Number(s.diffPower) || 55));
    s.toeDeg = Math.max(-0.3, Math.min(0.3, Number(s.toeDeg) || 0));
    return s;
  }

  const PRESETS = {
    monza_low: {
      name: "Monza Baja Carga",
      wing: "monza_low",
      splitter: "std",
      damper: "ohlins_stiff",
      tyre: "medium",
      rideHeightMm: -8,
      camberDeg: -2.4,
      brakeBiasF: 61,
      psiFront: 20.4,
      psiRear: 20.2,
      arbFront: 6,
      arbRear: 5,
      diffPower: 50,
    },
    spa_bal: {
      name: "Spa Equilibrado",
      wing: "gt3_std",
      splitter: "aero_pro",
      damper: "bilstein_bal",
      tyre: "medium",
      rideHeightMm: 0,
      camberDeg: -2.6,
      brakeBiasF: 62,
      psiFront: 20.3,
      psiRear: 20.3,
      arbFront: 5,
      arbRear: 5,
      diffPower: 55,
    },
    monaco_high: {
      name: "Mónaco Alta Carga",
      wing: "monaco_high",
      splitter: "aero_pro",
      damper: "urban_soft",
      tyre: "soft",
      rideHeightMm: 6,
      camberDeg: -3.0,
      brakeBiasF: 59,
      psiFront: 20.1,
      psiRear: 20.1,
      arbFront: 4,
      arbRear: 3,
      diffPower: 65,
    },
    wet_safe: {
      name: "Lluvia Seguro",
      wing: "monaco_high",
      splitter: "reinforced",
      damper: "urban_soft",
      tyre: "wet",
      rideHeightMm: 10,
      camberDeg: -1.8,
      brakeBiasF: 58,
      psiFront: 21.0,
      psiRear: 21.0,
      arbFront: 3,
      arbRear: 2,
      diffPower: 40,
    },
  };

  function applyPreset(carId, presetId) {
    const p = PRESETS[presetId];
    if (!p) return get(carId);
    return set(carId, p);
  }

  function get(carId) {
    const key = carId || "_default";
    return sanitize(_store[key]);
  }

  function set(carId, patch) {
    const key = carId || "_default";
    const next = sanitize(Object.assign({}, get(key), patch || {}));
    _store[key] = next;
    _saveStore();
    if (typeof Patterns !== "undefined" && Patterns.EventBusSingleton) {
      Patterns.EventBusSingleton.emit("garage:setup_changed", {
        carId: key,
        setup: next,
      });
    }
    return next;
  }

  function reset(carId) {
    const key = carId || "_default";
    delete _store[key];
    _saveStore();
    return defaultSetup();
  }

  /**
   * Aplica las piezas y reglajes sobre VP (sin mutar car.physics).
   */
  function applyToPhysics(car, setupOverride) {
    if (typeof VP === "undefined" || !car || !car.physics) return;
    const base = car.physics;
    const s = setupOverride ? sanitize(setupOverride) : get(car.id);
    const wing = findPart("wing", s.wing);
    const splitter = findPart("splitter", s.splitter);
    const damper = findPart("damper", s.damper);
    const tyre = findPart("tyre", s.tyre);
    const stWheel = findPart("steering_wheel", s.steeringWheel);
    const seat = findPart("seat", s.seat);
    const mirror = findPart("mirror", s.mirror);
    const swP = (stWheel && stWheel.physics) || {};
    const seP = (seat && seat.physics) || {};
    const miP = (mirror && mirror.physics) || {};

    // Masa seca + piezas GT3 intercambiables (alerón, splitter, volante, asiento FIA, retrovisores)
    const baseM = base.m || 1250;
    VP.m = Math.max(
      500,
      baseM +
        (wing.massDelta || 0) +
        (splitter.massDelta || 0) +
        (swP.massDeltaKg || 0) +
        (seP.massDeltaKg || 0) +
        (miP.massDeltaKg || 0),
    );
    if (base.h) VP.h = Math.max(0.32, base.h + (seP.cgShiftY || 0) + (swP.cgShiftY || 0));
    VP.steerGainMult = swP.steerGainMult || 1.0;

    // Aerodinámica: alerón + splitter + efecto suelo leve por altura
    const rideAeroBonus = Math.max(
      -0.15,
      Math.min(0.18, (-s.rideHeightMm / 15) * 0.14),
    );
    VP.clA = Math.max(
      0,
      (base.clA || 0) +
        (wing.clADelta || 0) +
        (splitter.clADelta || 0) +
        rideAeroBonus,
    );
    VP.cdA = Math.max(
      0.25,
      (base.cdA || 0.62) + (wing.cdADelta || 0) + (splitter.cdADelta || 0) + (miP.cdADelta || 0),
    );
    const baseSplit = base.aeroSplitF !== undefined ? base.aeroSplitF : 0.4;
    VP.aeroSplitF = Math.max(
      0.22,
      Math.min(
        0.62,
        baseSplit +
          (wing.aeroSplitFDelta || 0) +
          (splitter.aeroSplitFDelta || 0),
      ),
    );

    // Reparto de peso delante/detrás (desplaza a y b manteniendo batalla L constante)
    const L = base.L || (base.a || 1.2) + (base.b || 1.3);
    const rearFrac = s.weightRearPct / 100;
    // En estática: carga trasera = W * (a / L) => a = L * rearFrac, b = L * (1 - rearFrac)
    VP.a = L * rearFrac;
    VP.b = L * (1 - rearFrac);
    VP.L = L;
    if (typeof WLX !== "undefined") {
      WLX[0] = VP.a;
      WLX[1] = VP.a;
      WLX[2] = -VP.b;
      WLX[3] = -VP.b;
    }

    // Reparto de frenada
    VP.brakeF = s.brakeBiasF / 100;

    // Suspensión, amortiguadores, altura y camber
    VP.damperStiff = damper.stiffMult || 1.0;
    VP.damperDamp = damper.dampMult || 1.0;
    VP.rideHeightM = s.rideHeightMm / 1000;
    VP.camberRad = (s.camberDeg * Math.PI) / 180;
    // Pico óptimo de camber ~ -2.2° (+2.5% agarre en apoyo), extremo pierde frenada recta
    const camberDev = Math.abs(s.camberDeg - -2.2);
    VP.camberGripMult =
      Math.max(0.95, 1.025 - camberDev * 0.014) * (damper.gripMult || 1.0);

    // Compuesto de neumáticos
    VP.tyreMuMult = tyre.muMult || 1.0;
    VP.tyreWearRate = tyre.wearRate || 1.0;
    VP.tyreCompound = tyre.id;
    VP.fuelDensity = FUEL_DENSITY_KG_PER_L;
    VP.frontResist = splitter.frontResist || 1.0;
    VP.anchors = car.anchors || {};

    // Barras estabilizadoras: rigidez por eje + reparto de transferencia lateral de carga.
    // Más barra delante => más transferencia en el eje delantero => más subviraje (y viceversa).
    const arbF = s.arbFront || 5;
    const arbR = s.arbRear || 5;
    VP.arbFrontMult = arbF / 5;
    VP.arbRearMult = arbR / 5;
    VP.rollSplitF = Math.max(0.42, Math.min(0.70, 0.56 + (arbF - arbR) * 0.02));
    VP.rollStiffMult = Math.sqrt((arbF + arbR) / 10);

    // Convergencia delantera (positivo = toe-in, negativo = toe-out)
    VP.toeRad = ((s.toeDeg || 0) * Math.PI) / 180;

    // Diferencial autoblocante: fracción de bloqueo en aceleración (0 = abierto, 1 = bloqueado)
    VP.diffLock = Math.max(0.2, Math.min(0.85, (s.diffPower || 55) / 100));
  }

  /**
   * Inicializa gasolina, compuesto, desgaste y estructura de daños en un vehículo.
   */
  function initVehicle(veh, carId, isAI, resetTyres = true) {
    if (!veh) return;
    const s = isAI ? defaultSetup() : get(carId);
    veh.fuelMax = DEFAULT_FUEL_MAX;
    if (resetTyres || typeof veh.fuel !== "number") {
      veh.fuel = isAI ? DEFAULT_FUEL_MAX : s.fuelL;
      veh.fuelStart = veh.fuel;
    }
    if (resetTyres) veh.tyreCompound = s.tyre;
    if (!veh.tyreWear || veh.tyreWear.length !== 4) {
      veh.tyreWear = new Float32Array(4);
    } else if (resetTyres) {
      veh.tyreWear.fill(0);
    }
    if (resetTyres) {
      veh.pitStops = 0;
      veh.pitTargetCompound = s.tyre;
      veh.tyreStints = [{ compound: s.tyre, lap: 1 }];
    }
    if (resetTyres || !veh.damage) {
      veh.damage = { front: 0, rear: 0, suspL: 0, suspR: 0, engine: 0 };
    }
    veh.setup = s;
  }

  function getSummary(car, setupOverride) {
    const base = (car && car.physics) || {
      m: 1250,
      clA: 1.2,
      cdA: 0.72,
      mu: 1.42,
    };
    const s = setupOverride ? sanitize(setupOverride) : get(car && car.id);
    const wing = findPart("wing", s.wing);
    const splitter = findPart("splitter", s.splitter);
    const damper = findPart("damper", s.damper);
    const tyre = findPart("tyre", s.tyre);
    const fuelMassKg = s.fuelL * FUEL_DENSITY_KG_PER_L;
    const dryMassKg =
      (base.m || 1250) + (wing.massDelta || 0) + (splitter.massDelta || 0);
    const totalMassKg = Math.round(dryMassKg + fuelMassKg);
    const rideBonus = Math.max(
      -0.15,
      Math.min(0.18, (-s.rideHeightMm / 15) * 0.14),
    );
    const clA = Math.max(
      0,
      (base.clA || 0) +
        (wing.clADelta || 0) +
        (splitter.clADelta || 0) +
        rideBonus,
    );
    const v200 = 200 / 3.6;
    const downforce200Kg = Math.round((0.5 * 1.2 * clA * v200 * v200) / 9.81);
    const camberDev = Math.abs(s.camberDeg - -2.2);
    const gripMu = +(
      (base.mu || 1.42) *
      (tyre.muMult || 1.0) *
      (damper.gripMult || 1.0) *
      Math.max(0.95, 1.025 - camberDev * 0.014)
    ).toFixed(2);
    // Estimación ~3.0 L/vuelta en circuito medio de ~5 km
    const estLaps = +(s.fuelL / 3.0).toFixed(1);
    return {
      dryMassKg: Math.round(dryMassKg),
      fuelMassKg: Math.round(fuelMassKg * 10) / 10,
      totalMassKg,
      downforce200Kg,
      gripMu,
      estLaps,
      tyre,
      wing,
      splitter,
      damper,
      setup: s,
    };
  }

  const api = {
    get parts() {
      return _parts;
    },
    FUEL_DENSITY_KG_PER_L,
    DEFAULT_FUEL_MAX,
    defaultSetup,
    findPart,
    get,
    set,
    reset,
    applyPreset,
    presets: PRESETS,
    applyToPhysics,
    initVehicle,
    getSummary,
  };

  if (typeof globalThis !== "undefined") globalThis.GarageSetup = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
