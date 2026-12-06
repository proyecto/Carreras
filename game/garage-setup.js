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

  const FALLBACK_PARTS = {
    wing: [
      {
        id: "monza_low",
        name: "Monza Baja Carga",
        desc: "+velocidad punta, menos agarre en curva rápida",
        clADelta: -0.35,
        cdADelta: -0.06,
        aeroSplitFDelta: 0.04,
        massDelta: -2,
      },
      {
        id: "gt3_std",
        name: "GT3 Estándar",
        desc: "Equilibrio oficial FIA GT3",
        clADelta: 0.0,
        cdADelta: 0.0,
        aeroSplitFDelta: 0.0,
        massDelta: 0,
      },
      {
        id: "monaco_high",
        name: "Mónaco Alta Carga",
        desc: "+agarre trasero en curva, menos punta",
        clADelta: 0.55,
        cdADelta: 0.09,
        aeroSplitFDelta: -0.05,
        massDelta: 3,
      },
    ],
    splitter: [
      {
        id: "std",
        name: "Splitter Estándar",
        desc: "Balance delantero de serie",
        clADelta: 0.0,
        cdADelta: 0.0,
        aeroSplitFDelta: 0.0,
        massDelta: 0,
        frontResist: 1.0,
      },
      {
        id: "aero_pro",
        name: "Splitter Aero Pro",
        desc: "+carga en el tren delantero, entrada más incisiva",
        clADelta: 0.3,
        cdADelta: 0.03,
        aeroSplitFDelta: 0.06,
        massDelta: 2,
        frontResist: 0.9,
      },
      {
        id: "reinforced",
        name: "Splitter Reforzado",
        desc: "+resistencia a golpes y pianos",
        clADelta: 0.08,
        cdADelta: 0.02,
        aeroSplitFDelta: 0.02,
        massDelta: 5,
        frontResist: 1.35,
      },
    ],
    damper: [
      {
        id: "urban_soft",
        name: "Urbano Baches (Blando)",
        desc: "Absorbe pianos y baches (Mónaco / Barcelona)",
        stiffMult: 0.78,
        dampMult: 0.85,
        gripMult: 1.01,
      },
      {
        id: "bilstein_bal",
        name: "Bilstein Equilibrado",
        desc: "Compromiso circuito estándar",
        stiffMult: 1.0,
        dampMult: 1.0,
        gripMult: 1.0,
      },
      {
        id: "ohlins_stiff",
        name: "Öhlins Circuito (Duro)",
        desc: "Respuesta directa y mínimo balanceo en asfalto liso",
        stiffMult: 1.32,
        dampMult: 1.22,
        gripMult: 1.02,
      },
    ],
    tyre: [
      {
        id: "soft",
        name: "Blandos (Soft)",
        short: "SOFT",
        color: "#ef4444",
        muMult: 1.06,
        wearRate: 1.65,
        optTemp: 90,
      },
      {
        id: "medium",
        name: "Medios (Medium)",
        short: "MED",
        color: "#eab308",
        muMult: 1.0,
        wearRate: 1.0,
        optTemp: 85,
      },
      {
        id: "hard",
        name: "Duros (Hard)",
        short: "HARD",
        color: "#e2e8f0",
        muMult: 0.95,
        wearRate: 0.58,
        optTemp: 80,
      },
    ],
  };

  let _parts = FALLBACK_PARTS;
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
        if (j && j.wing && j.tyre) _parts = j;
      })
      .catch(() => {});
  }

  function defaultSetup() {
    return {
      wing: "gt3_std",
      splitter: "std",
      damper: "bilstein_bal",
      tyre: "medium",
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
    return s;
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

    // Masa seca + piezas
    const baseM = base.m || 1250;
    VP.m = Math.max(
      500,
      baseM + (wing.massDelta || 0) + (splitter.massDelta || 0),
    );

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
      (base.cdA || 0.62) + (wing.cdADelta || 0) + (splitter.cdADelta || 0),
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
  }

  /**
   * Inicializa gasolina, compuesto, desgaste y estructura de daños en un vehículo.
   */
  function initVehicle(veh, carId, isAI, resetTyres = true) {
    if (!veh) return;
    const s = isAI ? defaultSetup() : get(carId);
    veh.fuelMax = DEFAULT_FUEL_MAX;
    veh.fuel = isAI ? DEFAULT_FUEL_MAX : s.fuelL;
    veh.fuelStart = veh.fuel;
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
    veh.damage = { front: 0, rear: 0, suspL: 0, suspR: 0, engine: 0 };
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
    applyToPhysics,
    initVehicle,
    getSummary,
  };

  if (typeof globalThis !== "undefined") globalThis.GarageSetup = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
