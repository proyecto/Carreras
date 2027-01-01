"use strict";
const { runCarsTestSuite } = require("./test_cars");
const { runCarFactoryTestSuite } = require("./test_car_factory");
const { runTracksTestSuite } = require("./test_tracks");
const { runTrackSurfaceClearanceSuite } = require("./test_track_surface_clearance");
const { runPhysicsTestSuite } = require("./test_physics");
const { runShaderTests } = require("./test_shaders");
const { runControlsTestSuite } = require("./test_controls");
const { runRivalTestSuite } = require("./test_rival");
const { runAcE2ETestSuite } = require("./test_ac_e2e");
const { runAudioTestSuite } = require("./test_audio");
const { runFeaturesTestSuite } = require("./test_features");
const { runCatalogE2ETestSuite } = require("./test_e2e_catalog");
const { totalAsserts: patternsAsserts } = require("./test_patterns");
const { totalAsserts: networkAsserts } = require("./test_network");
const { totalAsserts: solidAsserts } = require("./test_solid_modules");

console.log("================================================================");
console.log("  🏎️  CARRERAS - SUITE COMPLETA DE PRUEBAS AUTOMATIZADAS");
console.log("================================================================");

const t0 = Date.now();

let totalPassed = 0;
let totalFailed = 0;

(async () => {
  try {
    const MeshoptDecoder = require("../engine/vendor/meshopt_decoder.js");
    if (MeshoptDecoder && MeshoptDecoder.ready) await MeshoptDecoder.ready;
    globalThis.MeshoptDecoder = MeshoptDecoder;

    const shadersRes = runShaderTests();
    totalPassed += shadersRes.asserts;

    const carsRes = runCarsTestSuite();
    totalPassed += carsRes.passed;
    totalFailed += carsRes.failed;

    const carFactoryRes = runCarFactoryTestSuite();
    totalPassed += carFactoryRes.passed;
    totalFailed += carFactoryRes.failed;

    const tracksRes = runTracksTestSuite();
    totalPassed += tracksRes.passed;
    totalFailed += tracksRes.failed;

    const clearanceRes = runTrackSurfaceClearanceSuite();
    totalPassed += clearanceRes.passed;
    totalFailed += clearanceRes.failed;

    const physicsRes = runPhysicsTestSuite();
    totalPassed += physicsRes.passed;
    totalFailed += physicsRes.failed;

    const controlsRes = runControlsTestSuite();
    totalPassed += controlsRes.passed;
    totalFailed += controlsRes.failed;

    const rivalRes = runRivalTestSuite();
    totalPassed += rivalRes.passed;
    totalFailed += rivalRes.failed;

    const e2eRes = await runAcE2ETestSuite();
    totalPassed += e2eRes.passed;
    totalFailed += e2eRes.failed;

    const audioRes = runAudioTestSuite();
    totalPassed += audioRes.passed;
    totalFailed += audioRes.failed;

    const featuresRes = runFeaturesTestSuite();
    totalPassed += featuresRes.passed;
    totalFailed += featuresRes.failed;

    const catalogE2eRes = await runCatalogE2ETestSuite();
    totalPassed += catalogE2eRes.passed;
    totalFailed += catalogE2eRes.failed;

    totalPassed += patternsAsserts;
    totalPassed += networkAsserts;
    totalPassed += solidAsserts;
  } catch (err) {
    console.error("\n❌ ERROR CRÍTICO DURANTE LA EJECUCIÓN DE PRUEBAS:\n", err);
    process.exit(1);
  }

  const dt = ((Date.now() - t0) / 1000).toFixed(2);

  console.log(
    "\n================================================================",
  );
  if (totalFailed === 0) {
    console.log(
      `  ✅ TODAS LAS PRUEBAS SUPERADAS: ${totalPassed} asserts en ${dt} s`,
    );
    console.log("  Estado del proyecto: 100% SÓLIDO Y ESTABLE");
  } else {
    console.log(
      `  ❌ SE ENCONTRARON FALLOS: ${totalFailed} de ${totalPassed + totalFailed} asserts fallaron en ${dt} s`,
    );
  }
  console.log(
    "================================================================\n",
  );

  process.exit(totalFailed > 0 ? 1 : 0);
})();
