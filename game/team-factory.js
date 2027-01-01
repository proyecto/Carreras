"use strict";
/**
 * team-factory.js - Patrón Factory para generación de equipos de 2 pilotos y asignación de boxes.
 * Responsabilidad Única (SRP):
 * - Emparejar aleatoriamente el catálogo de 100 pilotos en 50 equipos de 2 corredores.
 * - Seleccionar hasta 15 equipos para una carrera (máx. 30 coches: jugador + 29 IA) asignando 1 box por equipo.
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

  function _tfV(path, fb) {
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

  /** @type {string} */
  let _lastCarCatalogSig = "";

  function _normalizeCarIds(activeCarIds) {
    if (!Array.isArray(activeCarIds)) return [];
    const seen = new Set();
    const out = [];
    for (let i = 0; i < activeCarIds.length; i++) {
      const id = activeCarIds[i];
      if (typeof id === "string" && id.length > 0 && !seen.has(id)) {
        seen.add(id);
        out.push(id);
      }
    }
    return out;
  }

  function _carCatalogSig(carIds) {
    return carIds.slice().sort().join("|");
  }

  /**
   * Construye una entidad Team con su identidad, color, coche, pilotos y box asignado.
   * @param {number} index
   * @param {any[]} drivers
   * @param {number} [boxIndex]
   * @param {string|null} [carId]
   */
  function createTeam(index, drivers, boxIndex = -1, carId = null) {
    const names = _tfV("names", ["Factory Team"]);
    const colors = _tfV("colors", ["#ea3d14"]);
    const id = `team_${String(index + 1).padStart(2, "0")}`;
    const name =
      Array.isArray(names) && names.length > 0
        ? names[index % names.length]
        : `Team #${index + 1}`;
    const color =
      Array.isArray(colors) && colors.length > 0
        ? colors[index % colors.length]
        : "#ea3d14";
    const team = { id, name, color, carId: carId || null, boxIndex, drivers: [] };
    const df = typeof DriverFactory !== "undefined" ? DriverFactory : null;
    for (let i = 0; i < drivers.length; i++) {
      const d = drivers[i];
      if (!d) continue;
      if (df && typeof df.assignToTeam === "function") {
        team.drivers.push(df.assignToTeam(d, team, boxIndex, false));
      } else {
        d.teamId = id;
        d.teamName = name;
        d.teamColor = color;
        d.teamCarId = team.carId;
        if (team.carId) d.carId = team.carId;
        d.teamBoxIndex = boxIndex;
        team.drivers.push(d);
      }
    }
    return team;
  }

  /**
   * Recalcula y reparte equitativamente los coches activos entre todos los equipos.
   * El coche pertenece al equipo (ambos pilotos del equipo corren con el mismo coche).
   * Se invoca automáticamente cada vez que cambia el catálogo de coches activos (añadir, habilitar o deshabilitar).
   * @param {any[]} teams
   * @param {string[]} activeCarIds
   * @param {number} [seed]
   */
  function assignCarsToTeams(teams, activeCarIds, seed) {
    const carIds = _normalizeCarIds(activeCarIds);
    if (!Array.isArray(teams) || teams.length === 0 || carIds.length === 0) {
      return teams || [];
    }
    const rnd = _makeRng(seed);
    const sig = _carCatalogSig(carIds);
    // Barajamos los índices de equipo para repartir todos los coches activos de forma equilibrada y aleatoria
    const order = _shuffle(
      teams.map((_, idx) => idx),
      rnd,
    );
    const shuffledCars = _shuffle(carIds, rnd);
    for (let k = 0; k < order.length; k++) {
      const team = teams[order[k]];
      if (!team) continue;
      const chosenCar = shuffledCars[k % shuffledCars.length];
      team.carId = chosenCar;
      team._carCatalogSig = sig;
      if (Array.isArray(team.drivers)) {
        for (let m = 0; m < team.drivers.length; m++) {
          const drv = team.drivers[m];
          if (!drv) continue;
          drv.carId = chosenCar;
          drv.teamCarId = chosenCar;
        }
      }
    }
    _lastCarCatalogSig = sig;
    return teams;
  }

  /**
   * Agrupa aleatoriamente una lista de pilotos (ej. 100) en equipos de `driversPerTeam` (ej. 50 equipos de 2).
   * @param {any[]} drivers
   * @param {number} [seed]
   * @param {string[]} [activeCarIds]
   */
  function buildRandomTeams(drivers, seed, activeCarIds) {
    if (!Array.isArray(drivers) || drivers.length === 0) return [];
    const perTeam = Math.max(1, _tfV("driversPerTeam", 2) | 0);
    const rnd = _makeRng(seed);
    const shuffled = _shuffle(drivers, rnd);
    const nTeams = Math.floor(shuffled.length / perTeam);
    const teams = [];
    for (let t = 0; t < nTeams; t++) {
      const pair = shuffled.slice(t * perTeam, (t + 1) * perTeam);
      teams.push(createTeam(t, pair, -1, null));
    }
    if (Array.isArray(activeCarIds) && activeCarIds.length > 0) {
      assignCarsToTeams(teams, activeCarIds, seed);
    }
    return teams;
  }

  /**
   * Selecciona los equipos y pilotos para una parrilla de hasta 30 coches (29 IA + jugador, 15 boxes):
   * - Si cambió el catálogo de coches activos, recalcula qué coche lleva cada equipo.
   * - Box #0: equipo del jugador (Tú + 1 compañero IA con el mismo coche que el jugador)
   * - Boxes #1..#14: hasta 14 equipos completos de 2 corredores, cada pareja con el coche de su equipo.
   * @param {any[]} allTeams
   * @param {number} rivalCount
   * @param {number} [seed]
   * @param {string[]} [activeCarIds]
   * @param {string|null} [playerCarId]
   */
  function assignGridBoxes(allTeams, rivalCount, seed, activeCarIds, playerCarId) {
    const maxR = _tfV("maxRivals", 29);
    const maxTeams = _tfV("maxGridTeams", 15);
    const n = Math.max(0, Math.min(maxR, rivalCount | 0));
    if (n === 0 || !Array.isArray(allTeams) || allTeams.length === 0) {
      return { playerTeam: null, gridTeams: [], drivers: [] };
    }
    const carIds = _normalizeCarIds(activeCarIds);
    if (carIds.length > 0) {
      const sig = _carCatalogSig(carIds);
      const validSet = new Set(carIds);
      const needsRecalc =
        sig !== _lastCarCatalogSig ||
        allTeams.some((tm) => !tm || !tm.carId || !validSet.has(tm.carId));
      if (needsRecalc) {
        assignCarsToTeams(allTeams, carIds, seed);
      }
    }

    const rnd = _makeRng(seed);
    const shuffledTeams = _shuffle(allTeams, rnd);
    const df = typeof DriverFactory !== "undefined" ? DriverFactory : null;
    const pickedDrivers = [];
    const gridTeams = [];

    // Box #0 -> Equipo del jugador (solo añade compañero si la parrilla supera el número de marcas)
    const pSrc = shuffledTeams[0];
    const resolvedPlayerCar =
      playerCarId || (pSrc && pSrc.carId) || carIds[0] || null;
    // Equilibrado multimarca real: priorizar que aparezcan todos los modelos GT3 del catálogo
    const otherCars = _shuffle(
      carIds.filter((id) => id !== resolvedPlayerCar),
      rnd,
    );
    const orderedBrandCycle = otherCars.concat(resolvedPlayerCar ? [resolvedPlayerCar] : []);
    const onePerBrand = carIds.length > 1 && n <= carIds.length;
    const brandCursor = { idx: 0 };
    const playerTeam = pSrc
      ? Object.assign({}, pSrc, {
          boxIndex: 0,
          carId: resolvedPlayerCar,
          drivers: [],
        })
      : null;
    if (playerTeam) {
      gridTeams.push(playerTeam);
      const mate = !onePerBrand && pSrc.drivers && pSrc.drivers[0];
      if (mate && pickedDrivers.length < n) {
        const assignedMate = df
          ? df.assignToTeam(mate, playerTeam, 0, true)
          : Object.assign({}, mate, {
              teamId: playerTeam.id,
              teamName: playerTeam.name,
              teamColor: playerTeam.color,
              teamCarId: playerTeam.carId,
              carId: playerTeam.carId || mate.carId,
              teamBoxIndex: 0,
              isPlayerTeammate: true,
            });
        playerTeam.drivers.push(assignedMate);
        pickedDrivers.push(assignedMate);
      }
    }

    // Boxes #1..#14 -> Reparto equilibrado entre todas las marcas GT3 activas
    for (
      let t = 1;
      t < shuffledTeams.length && t < maxTeams && pickedDrivers.length < n;
      t++
    ) {
      const srcTeam = shuffledTeams[t];
      const boxIdx = t;
      const teamCar =
        orderedBrandCycle.length > 0
          ? orderedBrandCycle[brandCursor.idx++ % orderedBrandCycle.length]
          : (srcTeam && srcTeam.carId) || null;
      const gTeam = Object.assign({}, srcTeam, {
        boxIndex: boxIdx,
        carId: teamCar,
        drivers: [],
      });
      gridTeams.push(gTeam);
      const members = (srcTeam && srcTeam.drivers) || [];
      const limit = onePerBrand ? 1 : members.length;
      for (let m = 0; m < limit && pickedDrivers.length < n; m++) {
        const assigned = df
          ? df.assignToTeam(members[m], gTeam, boxIdx, false)
          : Object.assign({}, members[m], {
              teamId: gTeam.id,
              teamName: gTeam.name,
              teamColor: gTeam.color,
              teamCarId: gTeam.carId,
              carId: gTeam.carId || members[m].carId,
              teamBoxIndex: boxIdx,
              isPlayerTeammate: false,
            });
        gTeam.drivers.push(assigned);
        pickedDrivers.push(assigned);
      }
    }

    // Ordenar ligeramente la parrilla por Tier con aleatoriedad
    const tierRank = { S: 0, A: 1, B: 2, C: 3, D: 4 };
    const jitter = _tfV("tierSortJitter", 1.4);
    pickedDrivers.sort((a, b) => {
      const ra = (tierRank[a.tier] ?? 2) + (rnd() - 0.5) * jitter;
      const rb = (tierRank[b.tier] ?? 2) + (rnd() - 0.5) * jitter;
      return ra - rb;
    });

    return { playerTeam, gridTeams, drivers: pickedDrivers };
  }

  const TeamFactory = {
    createTeam,
    assignCarsToTeams,
    buildRandomTeams,
    assignGridBoxes,
  };

  if (typeof globalThis !== "undefined") globalThis.TeamFactory = TeamFactory;
  if (typeof module !== "undefined" && module.exports) module.exports = TeamFactory;
})();
