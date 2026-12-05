"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

function runPhysicsTestSuite() {
  console.log(
    "\n--- [TEST SUITE] Simulación Numérica Multi-Paso de Físicas (game/physics/physics.js) ---",
  );
  let passed = 0;
  let failed = 0;

  function assert(condition, message) {
    if (condition) {
      passed++;
    } else {
      failed++;
      console.error(`  ❌ FALLO: ${message}`);
    }
  }

  const root = path.resolve(__dirname, "..");
  const mathCode = fs.readFileSync(path.join(root, "engine/math.js"), "utf8");
  const glbParserCode = fs.readFileSync(
    path.join(root, "engine/glb-parser.js"),
    "utf8",
  );
  const carFactoryCode =
    fs.readFileSync(path.join(root, "engine/car/car-builder-ac.js"), "utf8") +
    "\n" +
    fs.readFileSync(path.join(root, "engine/car/car-builder-mesh.js"), "utf8") +
    "\n" +
    fs.readFileSync(path.join(root, "engine/car/car-factory.js"), "utf8") +
    "\n" +
    fs.readFileSync(path.join(root, "engine/car/car-io.js"), "utf8");
  const trackFactoryCode =
    fs.readFileSync(path.join(root, "engine/track-factory.js"), "utf8") +
    "\n" +
    fs.readFileSync(path.join(root, "engine/track-props-builder.js"), "utf8");
  const sceneGlbCode =
    fs.readFileSync(path.join(root, "engine/ac-track-runtime.js"), "utf8") +
    "\n" +
    fs.readFileSync(path.join(root, "engine/ac-dds-loader.js"), "utf8") +
    "\n" +
    fs.readFileSync(path.join(root, "engine/scene-glb.js"), "utf8");
  const regCode = fs.readFileSync(path.join(root, "game/registry.js"), "utf8");
  const physCode =
    fs.readFileSync(path.join(root, "game/physics/physics-state.js"), "utf8") +
    "\n" +
    fs.readFileSync(path.join(root, "game/physics/physics.js"), "utf8") +
    "\n" +
    fs.readFileSync(path.join(root, "game/physics/physics-collision.js"), "utf8");

  const trackManifestList = JSON.parse(
    fs.readFileSync(path.join(root, "models/tracks/manifest.json"), "utf8"),
  );
  const carManifestList = JSON.parse(
    fs.readFileSync(path.join(root, "models/cars/manifest.json"), "utf8"),
  );
  const activeTrackSpec = JSON.parse(
    fs.readFileSync(path.join(root, trackManifestList[0].json), "utf8"),
  );

  const ctx = {
    window: {
      CAR_MANIFEST: carManifestList,
      CAR_LIST: carManifestList.map((c) => c.json),
      __CFG_GAME_PHYSICS: JSON.parse(
        fs.readFileSync(path.join(root, "config/game/physics.json"), "utf8"),
      ),
      __CFG_GAME_PHYSICS_COLLISION: JSON.parse(
        fs.readFileSync(
          path.join(root, "config/game/physics-collision.json"),
          "utf8",
        ),
      ),
    },
    document: { createElement: () => ({ getContext: () => ({}) }) },
    Float32Array,
    Uint32Array,
    Uint16Array,
    Int32Array,
    Float64Array,
    Uint8Array,
    DataView,
    ArrayBuffer,
    TextDecoder,
    Buffer,
    Map,
    Set,
    Math,
    console: { log: () => {}, warn: () => {} },
    WGSL: {},
    BUILD: [],
    require,
    atob: (b64) => Buffer.from(b64, "base64").toString("binary"),
  };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(mathCode, ctx);
  vm.runInContext(glbParserCode, ctx);
  vm.runInContext(carFactoryCode, ctx);
  vm.runInContext(trackFactoryCode, ctx);
  vm.runInContext(sceneGlbCode, ctx);
  vm.runInContext(regCode, ctx);

  const trackObj = ctx.TrackFactory.createFromSpec(activeTrackSpec);
  ctx.trackBuild(trackObj);

  for (const m of carManifestList) {
    const spec = JSON.parse(fs.readFileSync(path.join(root, m.json), "utf8"));
    ctx.CarFactory.createFromSpec(spec);
  }

  vm.runInContext(physCode, ctx);
  vm.runInContext(
    "this.getVEH = () => VEH; this.vehicleStep = vehicleStep; this.applyCarPhysics = applyCarPhysics; this.vehicleReset = vehicleReset;",
    ctx,
  );

  const carsObj = ctx.window.CARS || ctx.CARS;
  for (const car of carsObj.list) {
    ctx.applyCarPhysics(car);
    ctx.vehicleReset(ctx.TRK.L + ctx.TRK.startS, ctx.TRK.startD, 0);

    const VEH = ctx.getVEH();
    const K_W = 1,
      K_S = 2,
      K_D = 8;

    let maxSpeedKmh = 0;
    let maxRpm = 0;
    let hasShiftedUp = false;
    let nanDetected = false;

    // FASE 1: Aceleración a fondo (6 segundos = 720 pasos) sobre relieve 3D real
    for (let step = 0; step < 720; step++) {
      ctx.vehicleStep(K_W);
      if (VEH.gear > 1) hasShiftedUp = true;
      if (VEH.rpm > maxRpm) maxRpm = VEH.rpm;
      const kmh = VEH.vx * 3.6;
      if (kmh > maxSpeedKmh) maxSpeedKmh = kmh;
      if (
        !Number.isFinite(VEH.vx) ||
        !Number.isFinite(VEH.rpm) ||
        !Number.isFinite(VEH.x) ||
        !Number.isFinite(VEH.y) ||
        !Number.isFinite(VEH.z)
      ) {
        nanDetected = true;
      }
    }

    assert(
      !nanDetected,
      `[${car.id}] Sin NaNs en posición 3D (x,y,z) durante aceleración`,
    );
    assert(
      maxSpeedKmh > 70,
      `[${car.id}] Aceleró hasta ${maxSpeedKmh.toFixed(1)} km/h`,
    );
    assert(
      hasShiftedUp,
      `[${car.id}] Subió de marcha automáticamente (gear: ${VEH.gear})`,
    );

    // FASE 2: Frenada fuerte (2 segundos = 240 pasos)
    const speedBeforeBrake = VEH.vx;
    for (let step = 0; step < 240; step++) {
      ctx.vehicleStep(K_S);
      if (!Number.isFinite(VEH.vx) || !Number.isFinite(VEH.ax))
        nanDetected = true;
    }
    assert(
      VEH.vx < speedBeforeBrake * 0.65,
      `[${car.id}] Frenada efectiva: ${(speedBeforeBrake * 3.6).toFixed(1)} -> ${(VEH.vx * 3.6).toFixed(1)} km/h`,
    );

    // FASE 3: Giro y adherencia lateral (2 segundos = 240 pasos)
    ctx.vehicleReset(50, 0, 0);
    let maxLateralG = 0;
    for (let step = 0; step < 240; step++) {
      ctx.vehicleStep(step < 120 ? K_W : K_W | K_D);
      const latG = Math.abs(VEH.ay) / 9.81;
      if (latG > maxLateralG) maxLateralG = latG;
      if (!Number.isFinite(VEH.r) || !Number.isFinite(VEH.ay))
        nanDetected = true;
    }
    assert(!nanDetected, `[${car.id}] Sin NaNs durante giro lateral`);
    assert(
      maxLateralG > 0.4,
      `[${car.id}] Agarre lateral realista: ${maxLateralG.toFixed(2)} G`,
    );

    // FASE 4: Marcha atrás desde parado
    ctx.vehicleReset(50, 0, 0);
    for (let step = 0; step < 120; step++) {
      ctx.vehicleStep(K_S);
      if (!Number.isFinite(VEH.vx)) nanDetected = true;
    }
    assert(VEH.gear === 0 || VEH.vx <= 0, `[${car.id}] Marcha atrás operativa`);

    console.log(
      `  ✓ ${car.name.padEnd(28)} [${maxSpeedKmh.toFixed(0)} km/h | ${maxLateralG.toFixed(2)} G | y=${VEH.y.toFixed(2)}m | 0 NaNs]`,
    );
  }

  console.log(
    `Resultado Físicas: ${passed} aserciones correctas, ${failed} fallos.`,
  );
  return { passed, failed };
}

if (require.main === module) {
  const res = runPhysicsTestSuite();
  process.exit(res.failed > 0 ? 1 : 0);
}

module.exports = { runPhysicsTestSuite };
