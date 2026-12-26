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
  const garageSetupCode = fs.readFileSync(
    path.join(root, "game/garage-setup.js"),
    "utf8",
  );
  const sceneGlbCode =
    fs.readFileSync(path.join(root, "engine/ac-track-ground.js"), "utf8") +
    "\n" +
    fs.readFileSync(path.join(root, "engine/ac-track-queries.js"), "utf8") +
    "\n" +
    fs.readFileSync(path.join(root, "engine/ac-track-runtime.js"), "utf8") +
    "\n" +
    fs.readFileSync(path.join(root, "engine/ac-dds-loader.js"), "utf8") +
    "\n" +
    fs.readFileSync(path.join(root, "engine/textured-mesh-set.js"), "utf8") +
    "\n" +
    fs.readFileSync(path.join(root, "engine/scene-glb.js"), "utf8");
  const regCode = fs.readFileSync(path.join(root, "game/registry.js"), "utf8");
  const physCode = [
    "game/physics/physics-state.js",
    "game/physics/physics-tyres.js",
    "game/physics/physics-aero.js",
    "game/physics/physics-suspension.js",
    "game/physics/physics-brakes.js",
    "game/physics/physics-laps.js",
    "game/physics/physics.js",
    "game/physics/physics-collision.js",
  ]
    .map((f) => fs.readFileSync(path.join(root, f), "utf8"))
    .join("\n");

  const trackManifestList = JSON.parse(
    fs.readFileSync(path.join(root, "models/tracks/manifest.json"), "utf8"),
  );
  const carManifestList = JSON.parse(
    fs.readFileSync(path.join(root, "models/cars/manifest.json"), "utf8"),
  );
  const activeTrackSpec = JSON.parse(
    fs.readFileSync(path.join(root, trackManifestList[0].json), "utf8"),
  );
  const wrapPitSpec = {
    side: 1,
    entryS: 6828,
    commitS: 6893,
    commitD: 8.4,
    laneS0: 6963,
    laneS1: 331,
    exitS: 556,
    wallD: 10,
    outerD: 27,
    speedLimitKmh: 60,
  };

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
  vm.runInContext(garageSetupCode, ctx);

  const trackObj = ctx.TrackFactory.createFromSpec(activeTrackSpec);
  ctx.trackBuild(trackObj);

  for (const m of carManifestList) {
    const spec = JSON.parse(fs.readFileSync(path.join(root, m.json), "utf8"));
    ctx.CarFactory.createFromSpec(spec);
  }

  vm.runInContext(physCode, ctx);
  vm.runInContext(
    fs.readFileSync(path.join(root, "game/pit/pit-geometry.js"), "utf8"),
    ctx,
  );
  vm.runInContext(
    fs.readFileSync(path.join(root, "game/pit/pit-penalties.js"), "utf8"),
    ctx,
  );
  vm.runInContext(
    fs.readFileSync(path.join(root, "game/pit/pit-hud.js"), "utf8"),
    ctx,
  );
  vm.runInContext(
    fs.readFileSync(path.join(root, "game/pit-system.js"), "utf8"),
    ctx,
  );
  vm.runInContext(
    fs.readFileSync(path.join(root, "game/ui/ui-finish.js"), "utf8"),
    ctx,
  );
  ctx.window.__CFG_GAME_HUD_HUD_DIGITAL = JSON.parse(
    fs.readFileSync(
      path.join(root, "config/game/hud/hud-digital.json"),
      "utf8",
    ),
  );
  for (const f of [
    "game/hud/hud-standings.js",
    "game/hud/hud-telemetry.js",
    "game/hud/hud-digital.js",
    "game/hud/hud-gauges.js",
  ]) {
    vm.runInContext(fs.readFileSync(path.join(root, f), "utf8"), ctx);
  }
  vm.runInContext(
    "this.getVEH = () => VEH; this.vehicleStep = vehicleStep; this.applyCarPhysics = applyCarPhysics; this.vehicleReset = vehicleReset; this.TyreModel = TyreModel;",
    ctx,
  );

  const tyreVehicle = ctx.getVEH();
  assert(
    tyreVehicle.tyreCoreTemp.every((temp) => temp === 20) &&
      tyreVehicle.tyreSurfaceTemp.every((temp) => temp === 20) &&
      tyreVehicle.tyrePressure.every((pressure) => Math.abs(pressure - 1.4) < 0.001),
    "Los cuatro neumáticos comienzan a temperatura ambiente y con presión en frío",
  );
  ctx.TyreModel.step(tyreVehicle, 1, 50, 0.5);
  assert(
    tyreVehicle.tyreCoreTemp[0] > 20 &&
      tyreVehicle.tyreSurfaceTemp[0] > tyreVehicle.tyreCoreTemp[0] &&
    tyreVehicle.tyrePressure[0] > 1.4,
    "La temperatura de carcasa y banda eleva la presión de cada neumático",
  );
  const coldGrip = ctx.TyreModel.gripFactor(tyreVehicle, 0);
  tyreVehicle.tyreWear.fill(0.5);
  ctx.TyreModel.service(tyreVehicle);
  const warmGrip = ctx.TyreModel.gripFactor(tyreVehicle, 0);
  assert(
    warmGrip > coldGrip &&
      tyreVehicle.tyreCoreTemp[0] === 85 &&
      tyreVehicle.tyrePressure[0] > 1.4 &&
      tyreVehicle.tyreWear[0] === 0,
    "El compuesto medio gana agarre en su ventana térmica y el servicio reinicia las ruedas",
  );
  const compoundResults = [
    ["soft", 90],
    ["medium", 85],
    ["hard", 80],
  ].map(([compound, optimalTemp]) => {
    tyreVehicle.tyreCompound = compound;
    tyreVehicle.tyreCoreTemp.fill(optimalTemp);
    tyreVehicle.tyreSurfaceTemp.fill(optimalTemp);
    tyreVehicle.tyrePressure.fill(1.9);
    return {
      optimalTempMatches:
        ctx.TyreModel.optimalTempFor(tyreVehicle) === optimalTemp,
      grip: ctx.TyreModel.gripFactor(tyreVehicle, 0),
      wearRate: ctx.TyreModel.wearRateFor(tyreVehicle),
    };
  });
  assert(
    compoundResults.every((result) => result.optimalTempMatches),
    "Blandos, medios y duros tienen ventanas térmicas distintas",
  );
  assert(
    compoundResults[0].grip > compoundResults[1].grip &&
      compoundResults[1].grip > compoundResults[2].grip &&
      compoundResults[0].wearRate > compoundResults[1].wearRate &&
      compoundResults[1].wearRate > compoundResults[2].wearRate,
    "Blandos ofrecen más agarre y desgaste, y duros duran más con menos agarre",
  );
  ctx.GarageSetup.initVehicle(tyreVehicle, null, false, true);
  assert(
    tyreVehicle.pitStops === 0 &&
      tyreVehicle.tyreStints.length === 1 &&
      tyreVehicle.tyreStints[0].compound === "medium",
    "Al iniciar una carrera se registra el compuesto y se reinician las paradas",
  );
  tyreVehicle.pitState = "SERVICING";
  assert(
    ctx.PitSystem.selectCompound(tyreVehicle, "hard") &&
      tyreVehicle.pitTargetCompound === "hard",
    "La parada en boxes permite seleccionar un compuesto válido",
  );
  ctx.TyreModel.service(tyreVehicle, tyreVehicle.pitTargetCompound);
  assert(
    tyreVehicle.tyreCompound === "hard" &&
      tyreVehicle.tyreCoreTemp[0] === 80 &&
      ctx.TyreModel.gripFactor(tyreVehicle, 0) > 0.94,
    "El compuesto elegido en boxes se aplica con su ventana térmica y agarre",
  );
  let invalidCompoundRejected = false;
  try {
    ctx.PitSystem.selectCompound(tyreVehicle, "slick");
  } catch {
    invalidCompoundRejected = true;
  }
  assert(
    invalidCompoundRejected,
    "La selección de boxes rechaza compuestos desconocidos",
  );
  const temperatureAlert = ctx._tyreAlert(0.1, 120, 122, 85);
  const wearAlert = ctx._tyreAlert(0.6, 85, 85, 85);
  const criticalWearAlert = ctx._tyreAlert(0.8, 85, 85, 85);
  assert(
    temperatureAlert.level === "critical" &&
      temperatureAlert.label === "TEMP" &&
      wearAlert.level === "warning" &&
      wearAlert.label === "DESG." &&
      criticalWearAlert.level === "critical",
    "El HUD diferencia avisos térmicos y de desgaste de sus niveles críticos",
  );
  tyreVehicle.tyreCompound = "soft";
  tyreVehicle.pitStops = 2;
  tyreVehicle.tyreStints = [
    { compound: "soft", lap: 1 },
    { compound: "hard", lap: 3 },
  ];
  tyreVehicle.tyreWear.set([0.1, 0.2, 0.3, 0.4]);
  tyreVehicle.tyrePressure.set([1.51, 1.52, 1.53, 1.54]);
  tyreVehicle.tyreCoreTemp.set([81, 82, 83, 84]);
  tyreVehicle.tyreSurfaceTemp.set([91, 92, 93, 94]);
  const tyreStateBeforeRescue = [
    Array.from(tyreVehicle.tyreWear),
    Array.from(tyreVehicle.tyrePressure),
    Array.from(tyreVehicle.tyreCoreTemp),
    Array.from(tyreVehicle.tyreSurfaceTemp),
    tyreVehicle.tyreCompound,
    tyreVehicle.pitStops,
    JSON.stringify(tyreVehicle.tyreStints),
  ];
  ctx.vehicleReset(50, 0, 0, tyreVehicle, undefined, false);
  assert(
    tyreVehicle.tyreWear.every(
      (value, i) => value === tyreStateBeforeRescue[0][i],
    ) &&
      tyreVehicle.tyrePressure.every(
        (value, i) => value === tyreStateBeforeRescue[1][i],
      ) &&
      tyreVehicle.tyreCoreTemp.every(
        (value, i) => value === tyreStateBeforeRescue[2][i],
      ) &&
      tyreVehicle.tyreSurfaceTemp.every(
        (value, i) => value === tyreStateBeforeRescue[3][i],
      ) &&
      tyreVehicle.tyreCompound === tyreStateBeforeRescue[4] &&
      tyreVehicle.pitStops === tyreStateBeforeRescue[5] &&
      JSON.stringify(tyreVehicle.tyreStints) === tyreStateBeforeRescue[6],
    "Recolocar el vehículo no modifica el estado ni el compuesto de sus neumáticos",
  );
  const raceStrategy = ctx.rfBuildStrategy();
  assert(
    raceStrategy.compounds === "SOFT → HARD" &&
      raceStrategy.pitStops === 2 &&
      raceStrategy.averageWear === "25%",
    "El resumen de carrera recoge compuestos, paradas y desgaste final medio",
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

  const pitTrack = ctx.TRK;
  const originalPit = pitTrack.pit;
  const originalTrackLength = pitTrack.L;
  const pitVehicle = ctx.getVEH();
  const pitVehicleState = {
    s: pitVehicle.s,
    d: pitVehicle.d,
    vx: pitVehicle.vx,
    vy: pitVehicle.vy,
    pitLimiter: pitVehicle.pitLimiter,
    pitBoxDist: pitVehicle.pitBoxDist,
    pitSpeedLimit: pitVehicle.pitSpeedLimit,
    pitCommitPrevS: pitVehicle.pitCommitPrevS,
    pitCommitState: pitVehicle.pitCommitState,
    passThroughPending: pitVehicle.passThroughPending,
    passThroughReason: pitVehicle.passThroughReason,
    yellowLineTimer: pitVehicle.yellowLineTimer,
    pitState: pitVehicle.pitState,
  };
  pitTrack.L = 7000;
  pitTrack.pit = { ...wrapPitSpec, commitD: -Math.abs(wrapPitSpec.commitD) };

  pitVehicle.s = wrapPitSpec.commitS + 1;
  pitVehicle.d = 0;
  pitVehicle.vx = 20;
  pitVehicle.vy = 0;
  pitVehicle.pitCommitPrevS = wrapPitSpec.commitS - 10;
  pitVehicle.pitCommitState = "NONE";
  pitVehicle.passThroughPending = false;
  pitVehicle.passThroughReason = "";
  ctx.PitSystem.step(pitVehicle, 0.016);
  assert(
    pitVehicle.pitCommitState === "STAYED_OUT" &&
      !pitVehicle.passThroughPending,
    "Cruzar la línea de compromiso por la trazada normal no marca una entrada abortada",
  );
  pitVehicle.s = wrapPitSpec.laneS0 + 1;
  ctx.PitSystem.step(pitVehicle, 0.016);
  pitVehicle.s = wrapPitSpec.laneS0 + 25;
  ctx.PitSystem.step(pitVehicle, 0.016);
  assert(
    pitVehicle.pitCommitState === "NONE" &&
      !pitVehicle.passThroughPending,
    "Seguir por pista tras la entrada del pitlane limpia el estado sin penalización",
  );

  pitVehicle.s = wrapPitSpec.commitS + 1;
  pitVehicle.d = wrapPitSpec.side * (Math.abs(wrapPitSpec.commitD) + 1);
  pitVehicle.pitCommitPrevS = wrapPitSpec.commitS - 10;
  pitVehicle.pitCommitState = "NONE";
  pitVehicle.passThroughPending = false;
  ctx.PitSystem.step(pitVehicle, 0.016);
  pitVehicle.s = wrapPitSpec.laneS0 + 1;
  pitVehicle.d = wrapPitSpec.side * wrapPitSpec.wallD;
  ctx.PitSystem.step(pitVehicle, 0.016);
  assert(
    pitVehicle.pitCommitState === "NONE" &&
      !pitVehicle.passThroughPending,
    "Entrar por el carril de boxes tras comprometerse no genera un pass-through",
  );
  const pitLaneQuery = ctx.PitSystem.query(
    wrapPitSpec.laneS0,
    wrapPitSpec.side * wrapPitSpec.wallD,
    pitTrack,
  );
  assert(
    pitLaneQuery.inPitLane && pitLaneQuery.inPitZone,
    "El inicio del carril de boxes se reconoce como zona transitable de boxes",
  );

  pitTrack.pit = originalPit;
  pitTrack.L = originalTrackLength;
  Object.assign(pitVehicle, pitVehicleState);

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
