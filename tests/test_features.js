"use strict";
/**
 * tests/test_features.js
 * Suite de pruebas unitarias para subsistemas de juego (Campeonato, Clima Dinámico, Daños, etc.).
 *
 * Responsabilidad Única (SRP):
 * - Verificar de forma aislada y determinista las reglas de negocio de los módulos de gameplay.
 */

const fs = require("fs");
const path = require("path");
const vm = require("vm");

/**
 * Crea un contexto VM con mock de localStorage para probar módulos de gameplay.
 * @returns {{ ctx: object, store: Map<string, string> }} Contexto VM y almacenamiento en memoria.
 */
function createFeatureVm() {
  const store = new Map();
  const localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear(),
  };
  const ctx = {
    console,
    Math,
    Date,
    JSON,
    Number,
    String,
    Boolean,
    Array,
    Object,
    Map,
    Set,
    Float32Array,
    Float64Array,
    Int32Array,
    Uint8Array,
    isFinite,
    isNaN,
    localStorage,
    URLSearchParams,
  };
  ctx.globalThis = ctx;
  ctx.window = ctx;
  vm.createContext(ctx);
  return { ctx, store };
}

/**
 * Ejecuta las pruebas de subsistemas de gameplay.
 * @returns {{ passed: number, failed: number }} Conteo de aserciones.
 */
function runFeaturesTestSuite() {
  console.log("\n--- [TEST SUITE] Subsistemas de Gameplay (Campeonato, Clima, Daños) ---");
  let passed = 0;
  let failed = 0;
  const assert = (cond, msg) => {
    if (cond) passed++;
    else {
      failed++;
      console.error(`  ❌ FALLO: ${msg}`);
    }
  };

  const root = path.resolve(__dirname, "..");
  const { ctx } = createFeatureVm();

  // 1. Modo Campeonato (ChampionshipManager)
  vm.runInContext(
    fs.readFileSync(path.join(root, "game/championship-manager.js"), "utf8"),
    ctx,
  );
  const CM = ctx.ChampionshipManager;
  assert(!!CM, "ChampionshipManager cargado en contexto global");
  assert(CM.pointsForPosition(1) === 25, "P1 otorga 25 puntos FIA");
  assert(CM.pointsForPosition(2) === 18, "P2 otorga 18 puntos FIA");
  assert(CM.pointsForPosition(10) === 1, "P10 otorga 1 punto FIA");
  assert(CM.pointsForPosition(11) === 0, "P11 otorga 0 puntos FIA");
  assert(CM.pointsForPosition(1, true) === 0, "DNF otorga 0 puntos");

  const season = CM.startNewSeason({
    carId: "porsche_992_gt3_rs",
    tracks: [
      { id: "imola_gp", name: "Imola GP" },
      { id: "silverstone_gp", name: "Silverstone GP" },
    ],
    lapsPerRace: 3,
  });
  assert(season.rounds.length === 2, "Temporada creada con 2 rondas");
  assert(CM.isActive() === true, "Temporada marcada como activa");

  CM.recordRaceResults([
    { isPlayer: true, driverName: "TÚ", teamName: "Porsche", carName: "Porsche 992 GT3 RS", dnf: false },
    { isPlayer: false, driverName: "V. Rossi", teamName: "BMW", carName: "BMW M4 GT3", dnf: false },
    { isPlayer: false, driverName: "R. Marciello", teamName: "BMW", carName: "BMW M4 GT3", dnf: false },
  ]);
  let st = CM.loadState();
  assert(st.currentRound === 1 && st.phase === "quali", "Tras ronda 1 avanza a ronda 2 (Clasificación)");
  let drivers = CM.getDriverStandings(st);
  let teams = CM.getTeamStandings(st);
  assert(drivers[0].name === "TÚ" && drivers[0].points === 25, "Líder de pilotos es TÚ con 25 pts");
  assert(teams[0].team === "BMW" && teams[0].points === 33, "Escudería BMW suma 18+15=33 pts");

  CM.recordRaceResults([
    { isPlayer: false, driverName: "V. Rossi", teamName: "BMW", carName: "BMW M4 GT3", dnf: false },
    { isPlayer: true, driverName: "TÚ", teamName: "Porsche", carName: "Porsche 992 GT3 RS", dnf: false },
  ]);
  st = CM.loadState();
  assert(st.phase === "finished", "Tras última ronda la temporada finaliza (podio final)");
  drivers = CM.getDriverStandings(st);
  assert(drivers[0].points === 43 && drivers[1].points === 43, "Empate a 43 puntos entre TÚ y V. Rossi");

  console.log(`Resultado Gameplay: ${passed} aserciones correctas, ${failed} fallos.`);
  return { passed, failed };
}

if (require.main === module) {
  const res = runFeaturesTestSuite();
  process.exit(res.failed > 0 ? 1 : 0);
}

module.exports = { runFeaturesTestSuite };
