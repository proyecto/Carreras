"use strict";
/**
 * driver-roster.js - Catálogo de 100 pilotos IA persistentes (Tiers S / A / B / C / D)
 * y 50 equipos aleatorios de 2 corredores, delegando la instanciación a DriverFactory y TeamFactory.
 */
(() => {
  const _DF =
    typeof DriverFactory !== "undefined"
      ? DriverFactory
      : typeof require === "function"
        ? (() => {
            try {
              return require("./driver-factory.js");
            } catch {
              return null;
            }
          })()
        : null;
  const _TF =
    typeof TeamFactory !== "undefined"
      ? TeamFactory
      : typeof require === "function"
        ? (() => {
            try {
              return require("./team-factory.js");
            } catch {
              return null;
            }
          })()
        : null;

  /** @type {any[]} */
  let _drivers = [];
  /** @type {Record<string, any>} */
  let _byId = {};
  /** @type {any[]} */
  let _teams = [];
  /** @type {any} */
  let _playerTeam = null;

  function _index(list) {
    const raw = Array.isArray(list) ? list : [];
    _drivers = _DF && _DF.createBatch ? _DF.createBatch(raw) : raw.slice();
    _byId = {};
    for (let i = 0; i < _drivers.length; i++) {
      const d = _drivers[i];
      if (d && d.id) _byId[d.id] = d;
    }
    _teams =
      _TF && _TF.buildRandomTeams ? _TF.buildRandomTeams(_drivers) : [];
    _playerTeam = _teams[0] || null;
  }

  // Carga síncrona en Node (tests) o asíncrona en navegador
  if (typeof require === "function" && typeof window === "undefined") {
    try {
      const raw = require("../config/game/drivers.json");
      _index(raw && raw.drivers ? raw.drivers : []);
    } catch {
      _index([]);
    }
  }

  let _ready = Promise.resolve(_drivers);
  if (typeof fetch === "function" && typeof window !== "undefined") {
    const ver = window.CACHE_VERSION
      ? `?v=${encodeURIComponent(window.CACHE_VERSION)}`
      : "";
    _ready = fetch(`config/game/drivers.json${ver}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j && Array.isArray(j.drivers)) _index(j.drivers);
        return _drivers;
      })
      .catch(() => _drivers);
  }

  /**
   * Recalcula el coche asignado a cada uno de los 50 equipos a partir del catálogo actual de coches activos.
   * @param {string[]} activeCarIds
   * @param {number} [seed]
   */
  function syncTeamCars(activeCarIds, seed) {
    if (!_TF || !_TF.assignCarsToTeams) return _teams;
    if (_teams.length === 0 && _drivers.length > 0 && _TF.buildRandomTeams) {
      _teams = _TF.buildRandomTeams(_drivers, seed, activeCarIds);
      return _teams;
    }
    return _TF.assignCarsToTeams(_teams, activeCarIds, seed);
  }

  /**
   * Selecciona hasta 29 pilotos IA agrupados por equipos de 2 corredores (máx. 30 coches = 15 equipos / 15 boxes).
   * El coche lo decide el equipo (y se recalcula automáticamente si cambia la lista de coches activos).
   * @param {number} count
   * @param {string[]} [loadedCarIds]
   * @param {number} [seed]
   * @param {string|null} [playerCarId]
   */
  function pickForGrid(count, loadedCarIds, seed, playerCarId) {
    if (!_TF || !_TF.assignGridBoxes) return [];
    if (_teams.length === 0 && _drivers.length > 0 && _TF.buildRandomTeams) {
      _teams = _TF.buildRandomTeams(_drivers, seed, loadedCarIds);
    }
    const res = _TF.assignGridBoxes(
      _teams,
      count,
      seed,
      loadedCarIds,
      playerCarId || null,
    );
    _playerTeam = res.playerTeam || _playerTeam;
    return res.drivers;
  }

  function formatLabel(driver) {
    if (_DF && _DF.formatLabel) return _DF.formatLabel(driver);
    if (!driver) return "Rival";
    const num = String(driver.number ?? 0).padStart(2, "0");
    return `[${driver.tier || "B"}] #${num} ${driver.shortName || driver.name}`;
  }

  const api = {
    get ready() {
      return _ready;
    },
    all() {
      return _drivers;
    },
    teams() {
      return _teams;
    },
    playerTeam() {
      return _playerTeam;
    },
    byId(id) {
      return (id && _byId[id]) || null;
    },
    syncTeamCars,
    pickForGrid,
    formatLabel,
  };

  if (typeof globalThis !== "undefined") globalThis.DriverRoster = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
