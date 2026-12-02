"use strict";
/**
 * driver-roster.js - Catálogo de 100 pilotos IA persistentes (Tiers S / A / B / C / D).
 * Cada piloto tiene siempre el mismo nombre, dorsal, país, coche, setup y rasgos de personalidad
 * (pace, aggression, braking, consistency). Reutilizable tanto en offline como en online.
 */
(() => {
  /** @type {any[]} */
  let _drivers = [];
  /** @type {Record<string, any>} */
  let _byId = {};

  function _index(list) {
    _drivers = Array.isArray(list) ? list : [];
    _byId = {};
    for (let i = 0; i < _drivers.length; i++) {
      const d = _drivers[i];
      if (d && d.id) _byId[d.id] = d;
    }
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
    const ver = window.CACHE_VERSION ? `?v=${encodeURIComponent(window.CACHE_VERSION)}` : "";
    _ready = fetch(`config/game/drivers.json${ver}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j && Array.isArray(j.drivers)) _index(j.drivers);
        return _drivers;
      })
      .catch(() => _drivers);
  }

  function _makeRng(seed) {
    if (typeof seed !== "number" || !Number.isFinite(seed)) {
      return () => Math.random();
    }
    let s = (seed | 0) || 1337;
    return () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function _shuffle(arr, rnd) {
    const out = arr.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      const tmp = out[i];
      out[i] = out[j];
      out[j] = tmp;
    }
    return out;
  }

  /**
   * Selecciona `count` pilotos únicos para una parrilla.
   * Prioriza pilotos cuyo `carId` fijo esté entre los coches cargados (`loadedCarIds`).
   * @param {number} count
   * @param {string[]} [loadedCarIds]
   * @param {number} [seed]
   */
  function pickForGrid(count, loadedCarIds, seed) {
    const n = Math.max(0, count | 0);
    if (n === 0 || _drivers.length === 0) return [];
    const rnd = _makeRng(seed);
    const loadedSet =
      Array.isArray(loadedCarIds) && loadedCarIds.length > 0
        ? new Set(loadedCarIds)
        : null;

    const matching = loadedSet
      ? _drivers.filter((d) => loadedSet.has(d.carId))
      : _drivers.slice();
    const rest = loadedSet
      ? _drivers.filter((d) => !loadedSet.has(d.carId))
      : [];

    // Mezclar por tiers para garantizar variedad realista (algún Tier S temible + A/B/C/D)
    const pool = _shuffle(matching, rnd).concat(_shuffle(rest, rnd));
    const picked = pool.slice(0, Math.min(n, pool.length));

    // Ordenar ligeramente la parrilla por Tier/pace con algo de aleatoriedad (los S suelen salir arriba)
    const tierRank = { S: 0, A: 1, B: 2, C: 3, D: 4 };
    picked.sort((a, b) => {
      const ra = (tierRank[a.tier] ?? 2) + (rnd() - 0.5) * 1.4;
      const rb = (tierRank[b.tier] ?? 2) + (rnd() - 0.5) * 1.4;
      return ra - rb;
    });
    return picked;
  }

  function formatLabel(driver) {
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
    byId(id) {
      return (id && _byId[id]) || null;
    },
    pickForGrid,
    formatLabel,
  };

  if (typeof globalThis !== "undefined") globalThis.DriverRoster = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
