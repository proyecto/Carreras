"use strict";
/**
 * driver-factory.js - Patrón Factory para instanciación y normalización de pilotos.
 * Responsabilidad Única (SRP):
 * - Construir entidades Driver normalizadas desde config/game/drivers.json o datos parciales.
 * - Vincular copias inmutables de pilotos a un equipo y box específico sin mutar el catálogo base.
 * - Formatear etiquetas de piloto para HUD y clasificaciones.
 */
(() => {
  const _TM_CFG =
    typeof ConfigLoader !== "undefined"
      ? ConfigLoader.get("__CFG_GAME_TEAMS", "../config/game/teams.json")
      : (typeof window !== "undefined" && /** @type {any} */ (window).__CFG_GAME_TEAMS) ||
        (typeof require === "function"
          ? (() => {
              try {
                return require("../config/game/teams.json");
              } catch {
                return {};
              }
            })()
          : {});

  function _dfV(path, fb) {
    if (typeof ConfigLoader !== "undefined") {
      return ConfigLoader.val(_TM_CFG, "teams." + path, fb);
    }
    const parts = ("teams." + path).split(".");
    let cur = _TM_CFG;
    for (let i = 0; i < parts.length; i++) {
      if (!cur || typeof cur !== "object") return fb;
      cur = cur[parts[i]];
    }
    return cur && typeof cur === "object" && "value" in cur
      ? cur.value
      : cur !== undefined
        ? cur
        : fb;
  }

  /**
   * Crea una entidad Driver normalizada a partir de un registro crudo del catálogo.
   * @param {any} raw
   * @param {any} [overrides]
   */
  function create(raw, overrides) {
    const src = raw || {};
    const traits = src.traits || {};
    const setup = src.setup ? Object.assign({}, src.setup) : { tyre: "medium" };
    const driver = {
      id: src.id || `drv_${Math.floor(Math.random() * 1e6)}`,
      name: src.name || src.shortName || "Driver",
      shortName: src.shortName || src.name || "Driver",
      number: typeof src.number === "number" ? src.number : 0,
      country: src.country || "INT",
      tier: src.tier || "B",
      carId: src.carId || null,
      traits: {
        pace:
          typeof traits.pace === "number"
            ? traits.pace
            : _dfV("defaultTraits.pace", 0.95),
        aggression:
          typeof traits.aggression === "number"
            ? traits.aggression
            : _dfV("defaultTraits.aggression", 0.5),
        braking:
          typeof traits.braking === "number"
            ? traits.braking
            : _dfV("defaultTraits.braking", 0.96),
        consistency:
          typeof traits.consistency === "number"
            ? traits.consistency
            : _dfV("defaultTraits.consistency", 0.85),
      },
      setup,
      teamId: src.teamId || null,
      teamName: src.teamName || null,
      teamColor: src.teamColor || null,
      teamBoxIndex:
        typeof src.teamBoxIndex === "number" ? src.teamBoxIndex : -1,
      isPlayerTeammate: !!src.isPlayerTeammate,
    };
    return overrides ? Object.assign(driver, overrides) : driver;
  }

  /**
   * Normaliza una lista completa de pilotos (ej. los 100 pilotos de drivers.json).
   * @param {any[]} rawList
   */
  function createBatch(rawList) {
    if (!Array.isArray(rawList)) return [];
    const out = new Array(rawList.length);
    for (let i = 0; i < rawList.length; i++) {
      out[i] = create(rawList[i]);
    }
    return out;
  }

  /**
   * Devuelve una copia del piloto asignada a un equipo y box concretos.
   * @param {any} driver
   * @param {any} team
   * @param {number} boxIndex
   * @param {boolean} [isPlayerTeammate]
   */
  function assignToTeam(driver, team, boxIndex, isPlayerTeammate = false) {
    const teamCar = team && team.carId ? team.carId : null;
    return create(driver, {
      teamId: team ? team.id : null,
      teamName: team ? team.name : null,
      teamColor: team ? team.color : null,
      teamCarId: teamCar,
      carId: teamCar || (driver && driver.carId) || null,
      teamBoxIndex: typeof boxIndex === "number" ? boxIndex : -1,
      isPlayerTeammate: !!isPlayerTeammate,
    });
  }

  /**
   * Formatea la etiqueta estándar del piloto para HUD y tabla de resultados.
   * @param {any} driver
   */
  function formatLabel(driver) {
    if (!driver) return "Rival";
    const num = String(driver.number ?? 0).padStart(2, "0");
    return `[${driver.tier || "B"}] #${num} ${driver.shortName || driver.name}`;
  }

  const DriverFactory = {
    create,
    createBatch,
    assignToTeam,
    formatLabel,
  };

  if (typeof globalThis !== "undefined") globalThis.DriverFactory = DriverFactory;
  if (typeof module !== "undefined" && module.exports) module.exports = DriverFactory;
})();
