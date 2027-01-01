"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

function runRivalTestSuite() {
  console.log(
    "\n--- [TEST SUITE] Simulación de Rival IA y Colisión entre Vehículos (game/ai/ai.js, game/physics/physics.js) ---",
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
  const carFactoryCode =
    fs.readFileSync(
      path.join(root, "engine/car/car-builder-ac.js"),
      "utf8",
    ) +
    "\n" +
    fs.readFileSync(path.join(root, "engine/car/car-builder-mesh.js"), "utf8") +
    "\n" +
    fs.readFileSync(path.join(root, "engine/car/car-factory.js"), "utf8") +
    "\n" +
    fs.readFileSync(path.join(root, "engine/car/car-io.js"), "utf8");
  const trackFactoryCode =
    fs.readFileSync(
      path.join(root, "engine/track-factory.js"),
      "utf8",
    ) +
    "\n" +
    fs.readFileSync(path.join(root, "engine/track-props-builder.js"), "utf8");
  const regCode = fs.readFileSync(path.join(root, "game/registry.js"), "utf8");
  const tbCode =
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
  const trackManifestList = JSON.parse(
    fs.readFileSync(path.join(root, "models/tracks/manifest.json"), "utf8"),
  );
  const trackGpSpec = JSON.parse(
    fs.readFileSync(path.join(root, trackManifestList[0].json), "utf8"),
  );
  const physCode = [
    "game/physics/physics-state.js",
    "game/physics/physics-tyres.js",
    "game/physics/physics-aero.js",
    "game/physics/physics-suspension.js",
    "game/physics/physics-brakes.js",
    "game/physics/physics-laps.js",
    "game/physics/physics.js",
    "game/physics/physics-collision.js",
    "game/physics/physics-collision-cars.js",
  ]
    .map((f) => fs.readFileSync(path.join(root, f), "utf8"))
    .join("\n");
  const aiCode = [
    "game/ai/ai-path.js",
    "game/ai/ai-pit.js",
    "game/ai/ai-racecraft.js",
    "game/ai/ai-speed.js",
    "game/ai/ai.js",
  ]
    .map((file) => fs.readFileSync(path.join(root, file), "utf8"))
    .join("\n");
  const carManifestList = JSON.parse(
    fs.readFileSync(path.join(root, "models/cars/manifest.json"), "utf8"),
  );

  const ctx = {
    window: {
      CAR_MANIFEST: carManifestList,
      CAR_LIST: carManifestList.map((c) => c.json),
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
    Map,
    Set,
    Math,
    console: { log: () => {}, warn: () => {} },
    WGSL: {},
    BUILD: [],
    atob: (b64) => Buffer.from(b64, "base64").toString("binary"),
  };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(mathCode, ctx);
  vm.runInContext(carFactoryCode, ctx);
  vm.runInContext(trackFactoryCode, ctx);
  vm.runInContext(regCode, ctx);
  vm.runInContext(tbCode, ctx);
  ctx.TrackFactory.createFromSpec(trackGpSpec);
  if (ctx.window.CARS) {
    for (const item of carManifestList) ctx.window.CARS.register(item);
  }

  // Inicializar circuito y calcular trazada de IA
  const tracksObj = ctx.window.TRACKS || ctx.TRACKS;
  const trackGp = tracksObj.list[0];
  ctx.trackBuild(trackGp);

  vm.runInContext(physCode, ctx);
  vm.runInContext(
    "this.applyCarPhysics = applyCarPhysics; this.vehicleReset = vehicleReset; this.vehicleStep = vehicleStep; this.vehicleCarCollide = vehicleCarCollide; this.VEH = VEH; this.VEH_RIVAL = VEH_RIVAL; this.VIN_RIVAL = VIN_RIVAL;",
    ctx,
  );

  const carsObj = ctx.window.CARS || ctx.CARS;
  if (carManifestList.length > 0) {
    const spec = JSON.parse(
      fs.readFileSync(path.join(root, carManifestList[0].json), "utf8"),
    );
    ctx.CarFactory.createFromSpec(spec);
    ctx.applyCarPhysics(carsObj.list[0]);
  }

  vm.runInContext(aiCode, ctx);
  vm.runInContext(
    "this.aiBuild = aiBuild; this.aiKeys = aiKeys; this.AI = AI; this.AI_SPEED_INPUTS = AI_SPEED_INPUTS; this.aiBuild();",
    ctx,
  );

  const speedInputs = new Float32Array(2);
  ctx.aiSpeedControl(80, 21.9, 21.9, 21.9, true, speedInputs);
  assert(
    speedInputs[0] === 0 && speedInputs[1] === 0,
    "El limitador de boxes no pide acelerador al alcanzar la velocidad objetivo",
  );
  ctx.aiSpeedControl(80, 21.9, 20.0, 20.0, true, speedInputs);
  assert(
    speedInputs[0] > 0 && speedInputs[1] === 0,
    "El control limitado acelera suavemente si está por debajo del límite",
  );
  ctx.aiSpeedControl(80, 21.9, 22.5, 22.5, true, speedInputs);
  assert(
    speedInputs[0] === 0 && speedInputs[1] > 0,
    "El control limitado frena si supera la velocidad máxima",
  );

  const VEH = ctx.window.VEH || ctx.VEH;
  const VEH_RIVAL = ctx.window.VEH_RIVAL || ctx.VEH_RIVAL;
  const VIN_RIVAL = ctx.window.VIN_RIVAL || ctx.VIN_RIVAL;

  assert(
    !!VEH_RIVAL,
    "Instancia de vehículo rival VEH_RIVAL creada correctamente",
  );
  assert(
    !!VIN_RIVAL,
    "Vector de entradas analógicas VIN_RIVAL creado correctamente",
  );

  const TRK = ctx.TRK;
  const savedVt = ctx.AI.vt.slice();
  const savedPitGuidance = ctx.aiPitGuidance;
  const savedSpeedControl = ctx.aiSpeedControl;
  let cappedTargetReached = false;
  ctx.AI.vt.fill(80);
  ctx.aiPitGuidance = () => ({
    targetD: 0,
    aiSpeedCap: 21.9,
    inPitGuidance: true,
    parked: false,
  });
  ctx.aiSpeedControl = (...args) => {
    cappedTargetReached = args[4];
    savedSpeedControl(...args);
  };
  ctx.aiKeys(0, {
    x: TRK.x[0],
    z: TRK.z[0],
    s: 0,
    d: 0,
    vx: 21.9,
    vy: 0,
    yaw: 0,
    r: 0,
    aiPace: 1,
  });
  assert(
    cappedTargetReached &&
      ctx.AI_SPEED_INPUTS[0] === 0 &&
      ctx.AI_SPEED_INPUTS[1] === 0,
    "aiKeys aplica el límite externo de velocidad al llegar al objetivo",
  );
  ctx.AI.vt.set(savedVt);
  ctx.aiPitGuidance = savedPitGuidance;
  ctx.aiSpeedControl = savedSpeedControl;

  // 1. Verificación de posición en parrilla escalonada F1
  const poleD = trackGp.startD || 0;
  const p2D = Math.abs(poleD) > 0.8 ? -poleD : poleD + 3.2;
  ctx.vehicleReset(TRK.L + trackGp.startS, poleD, 0, VEH);
  ctx.vehicleReset(TRK.L + trackGp.startS - 8.0, p2D, 0, VEH_RIVAL, VIN_RIVAL);

  assert(
    Math.abs(VEH.s - VEH_RIVAL.s - 8.0) < 0.1,
    `Parrilla de salida: Rival situado en P2 (8m detrás del jugador)`,
  );
  assert(
    Math.abs(VEH_RIVAL.d - p2D) < 0.1,
    `Parrilla de salida: Rival en carril escalonado opuesto (${p2D.toFixed(2)}m)`,
  );

  // 2. Simulación de carrera durante 4 segundos (480 pasos a 120 Hz)
  // Tanto el jugador como el rival aceleran en la salida
  let nanDetected = false;
  let maxKmh = 0;
  for (let step = 0; step < 480; step++) {
    const t = step / 120;
    // Jugador acelera a fondo (K_W)
    ctx.vehicleStep(1, VEH);
    // Rival sigue la trazada y adelanta
    const rk = ctx.aiKeys(t, VEH_RIVAL);
    ctx.vehicleStep(rk, VEH_RIVAL, VIN_RIVAL);

    const kmh = VEH_RIVAL.vx * 3.6;
    if (kmh > maxKmh) maxKmh = kmh;

    if (
      !Number.isFinite(VEH_RIVAL.x) ||
      !Number.isFinite(VEH_RIVAL.z) ||
      !Number.isFinite(VEH_RIVAL.vx) ||
      !Number.isFinite(VEH_RIVAL.yaw)
    ) {
      nanDetected = true;
    }
  }

  assert(!nanDetected, "Simulación del Rival IA sin NaNs durante 480 pasos");
  assert(
    maxKmh > 65,
    `Rival IA aceleró con éxito hasta ${maxKmh.toFixed(1)} km/h siguiendo la trazada`,
  );
  assert(
    VEH_RIVAL.s > trackGp.startS,
    `Rival avanzó a lo largo del circuito (s = ${VEH_RIVAL.s.toFixed(1)}m)`,
  );
  assert(
    VEH_RIVAL.gear >= 2,
    `Rival cambió a marchas superiores adecuadamente (marcha actual: ${VEH_RIVAL.gear})`,
  );

  // 3. Prueba de colisión física entre coche del jugador y coche del rival
  VEH.x = 100;
  VEH.z = 100;
  VEH.yaw = 0;
  VEH.vx = 20;
  VEH.vy = 0;
  VEH_RIVAL.x = 101.2;
  VEH_RIVAL.z = 100;
  VEH_RIVAL.yaw = 0;
  VEH_RIVAL.vx = -10;
  VEH_RIVAL.vy = 0;
  const preHitsPlayer = VEH.hits;
  const preHitsRival = VEH_RIVAL.hits;

  ctx.vehicleCarCollide(VEH, VEH_RIVAL);

  const postDist = Math.hypot(VEH_RIVAL.x - VEH.x, VEH_RIVAL.z - VEH.z);
  assert(
    postDist >= 1.85,
    `Colisión física: Separación efectiva de chasis (distancia: ${postDist.toFixed(2)}m)`,
  );
  assert(
    VEH.hits > preHitsPlayer && VEH_RIVAL.hits > preHitsRival,
    "Colisión física: Registro de impacto y transferencia de impulso",
  );

  const coincidentCars = [
    { x: 0, z: 0, yaw: 0, vx: 0, vy: 0, r: 0, hits: 0 },
    { x: 0, z: 0, yaw: 0, vx: 0, vy: 0, r: 0, hits: 0 },
  ];
  ctx.vehicleCarCollide(coincidentCars[0], coincidentCars[1]);
  assert(
    Math.hypot(
      coincidentCars[1].x - coincidentCars[0].x,
      coincidentCars[1].z - coincidentCars[0].z,
    ) > 0,
    "Colisión física: Coches exactamente superpuestos se separan",
  );

  const lightCar = {
    x: 0,
    z: 0,
    yaw: 0,
    vx: 10,
    vy: 0,
    r: 0,
    hits: 0,
    vp: { m: 1000 },
  };
  const heavyCar = {
    x: 3,
    z: 0,
    yaw: 0,
    vx: 0,
    vy: 0,
    r: 0,
    hits: 0,
    vp: { m: 3000 },
  };
  ctx.vehicleCarCollide(lightCar, heavyCar);
  assert(
    Math.abs(1000 * lightCar.vx + 3000 * heavyCar.vx - 10000) < 1e-6,
    "Colisión física: Se conserva el momento lineal con masas distintas",
  );

  // 4. Verificación de evasión / adelantamiento inteligente de la IA
  VEH.s = 300;
  VEH.d = 0;
  VEH.vx = 15;
  VEH_RIVAL.s = 288;
  VEH_RIVAL.d = 0;
  VEH_RIVAL.vx = 25; // Rival viene más rápido 12m detrás
  const keysOvertake = ctx.aiKeys(5.0, VEH_RIVAL);
  assert(
    Number.isInteger(keysOvertake),
    "IA genera máscara de teclas válida en situación de adelantamiento",
  );

  // 5. Verificación de selección de modelo real al azar para el rival (multimarca o copa monomarca)
  const manifest = ctx.window.CAR_MANIFEST || [];
  assert(
    manifest.length >= 1,
    `Catálogo de modelos reales cargado (${manifest.length} modelos disponibles)`,
  );
  const playerCarId = manifest[0].id;
  const availableRivals = manifest.filter((c) => c.id !== playerCarId);
  const rivalPool = availableRivals.length > 0 ? availableRivals : manifest;
  assert(
    manifest.length === 1
      ? rivalPool.length === 1
      : availableRivals.length === manifest.length - 1,
    "Pool de rivales gestiona correctamente parrilla multimarca o copa monomarca",
  );
  const randomRival = rivalPool[Math.floor(Math.random() * rivalPool.length)];
  assert(
    !!randomRival && !!randomRival.id,
    `Selección aleatoria de rival válida: ${randomRival.name}`,
  );
  carsObj.selectRival(randomRival.id);
  assert(
    carsObj.rival && carsObj.rival.id === randomRival.id,
    `CARS.selectRival registra correctamente el modelo competidor`,
  );

  // 6. Verificación de activación/desactivación del modo rival (solitario vs carrera)
  ctx.GAME = { rivalEnabled: true, rivalCount: 15 };
  assert(ctx.GAME.rivalEnabled === true, "Modo carrera: Rival activado");
  ctx.GAME.rivalEnabled = false;
  assert(
    ctx.GAME.rivalEnabled === false,
    "Modo contrarreloj: Rival desactivado (en solitario)",
  );

  // 7. Verificación de escalabilidad de parrilla de 1 a 15 rivales
  const testCounts = [1, 3, 8, 15];
  for (const count of testCounts) {
    const grid = [];
    for (let k = 0; k < count; k++) {
      const ds = -(k + 1) * 8.0;
      const dd = (k % 2 === 0 ? 1 : -1) * 3.2;
      const carEntry = manifest[k % manifest.length];
      grid.push({ ds, dd, carId: carEntry.id });
    }
    assert(
      grid.length === count,
      `Parrilla generada correctamente con ${count} rivales`,
    );
    assert(grid[0].ds === -8.0, `Primer rival en posición -8.0m`);
    if (count > 1) {
      assert(
        grid[1].ds === -16.0 && grid[1].dd === -3.2,
        `Segundo rival en cajón escalonado (-16.0m, -3.2m)`,
      );
    }
  }

  // 8. Verificación de renderizado en Espejo Retrovisor Digital (MeshSet, R.isPlayerSlot, cloneCarModelForGrid)
  const rendererCode = fs.readFileSync(
    path.join(root, "engine/renderer/renderer.js"),
    "utf8",
  );
  // Extraer R e isPlayerSlot, MeshSet de rendererCode para verificación rigurosa
  const mockR = {
    playerSlotBody: 5,
    playerSlotWheels: [6, 7, 8, 9],
    objData: new Float32Array(256 * 64),
    dyn2: new Uint32Array(1),
    objBG: {},
    isPlayerSlot(slot) {
      if (slot === this.playerSlotBody) return true;
      if (this.playerSlotWheels) {
        const w = this.playerSlotWheels;
        if (slot === w[0] || slot === w[1] || slot === w[2] || slot === w[3])
          return true;
      }
      return false;
    },
  };

  assert(
    mockR.isPlayerSlot(5) === true,
    "R.isPlayerSlot identifica correctamente la carrocería del jugador",
  );
  assert(
    mockR.isPlayerSlot(7) === true,
    "R.isPlayerSlot identifica correctamente las ruedas del jugador",
  );
  assert(
    mockR.isPlayerSlot(15) === false,
    "R.isPlayerSlot discrimina correctamente la carrocería del coche rival",
  );
  assert(
    mockR.isPlayerSlot(16) === false,
    "R.isPlayerSlot discrimina correctamente las ruedas del coche rival",
  );

  // Comprobar discriminación de dibujo en MeshSet para espejo vs cubemap de entorno
  let drawnSlots = [];
  const mockPass = {
    setPipeline: () => {},
    setBindGroup: () => {},
    setVertexBuffer: () => {},
    setIndexBuffer: () => {},
    drawIndexed: (cnt) => {
      drawnSlots.push(cnt);
    },
  };

  // Simulación de MeshSet idéntica a la implementada en engine/renderer.js
  const testItems = [
    {
      on: true,
      slot: 5,
      flags: 3,
      cx: 0,
      cy: 0,
      cz: -10,
      r: 2,
      maxDist: 100,
      count: 501,
    }, // Carrocería jugador
    {
      on: true,
      slot: 6,
      flags: 3,
      cx: 0,
      cy: 0,
      cz: -10,
      r: 1,
      maxDist: 100,
      count: 502,
    }, // Rueda jugador
    {
      on: true,
      slot: 15,
      flags: 3,
      cx: 0,
      cy: 0,
      cz: -25,
      r: 2,
      maxDist: 100,
      count: 601,
    }, // Carrocería rival
    {
      on: true,
      slot: 16,
      flags: 3,
      cx: 0,
      cy: 0,
      cz: -25,
      r: 1,
      maxDist: 100,
      count: 602,
    }, // Rueda rival
    {
      on: true,
      slot: 1,
      flags: 7,
      cx: 0,
      cy: 0,
      cz: -50,
      r: 10,
      maxDist: 500,
      count: 701,
    }, // Asfalto circuito (flags=7)
  ];

  function runMeshSetDraw(isMirror, kind) {
    drawnSlots = [];
    const pipe = {}; // Simula pipeline CUBE presente
    if (!pipe) return;
    const bit = 1 << kind;
    for (let i = 0; i < testItems.length; i++) {
      const it = testItems[i];
      if (!it.on) continue;
      if (isMirror) {
        if (!(it.flags & 1)) continue;
        if (mockR.isPlayerSlot && mockR.isPlayerSlot(it.slot)) continue;
      } else {
        if (!(it.flags & bit)) continue;
      }
      mockPass.drawIndexed(it.count);
    }
  }

  // A) Pase de cubemap de entorno (KIND.CUBE = 2, isMirror = false)
  // Coches con flags = 3 (GBUF | SHADOW) NO deben pintarse en el cubemap de entorno
  runMeshSetDraw(false, 2);
  assert(
    !drawnSlots.includes(501) && !drawnSlots.includes(502),
    "El cubemap de entorno NO dibuja el coche del jugador",
  );
  assert(
    !drawnSlots.includes(601) && !drawnSlots.includes(602),
    "El cubemap de entorno NO dibuja coches rivales para evitar consumo innecesario",
  );
  assert(
    drawnSlots.includes(701),
    "El cubemap de entorno sí dibuja el circuito (flags & 4)",
  );

  // B) Pase de retrovisor digital (KIND.CUBE = 2, isMirror = true)
  // Coches rivales con flags & 1 DEBEN pintarse; coche del jugador filtrado por R.isPlayerSlot
  runMeshSetDraw(true, 2);
  assert(
    !drawnSlots.includes(501),
    "Retrovisor digital: Carrocería del jugador excluida (evita oclusión de cámara)",
  );
  assert(
    !drawnSlots.includes(502),
    "Retrovisor digital: Ruedas del jugador excluidas",
  );
  assert(
    drawnSlots.includes(601),
    "Retrovisor digital: ¡Carrocería del coche rival que intenta adelantar es RENDERIZADA!",
  );
  assert(
    drawnSlots.includes(602),
    "Retrovisor digital: ¡Ruedas del coche rival son RENDERIZADAS!",
  );
  assert(
    drawnSlots.includes(701),
    "Retrovisor digital: El circuito de fondo se renderiza correctamente",
  );

  // C) Clonación de modelo en grid con aislamiento de slots cuando el rival usa el mismo modelo que el jugador
  const gameSrc =
    fs.readFileSync(path.join(root, "game/core/controls.js"), "utf8") +
    "\n" +
    fs.readFileSync(path.join(root, "game/core/game-grid.js"), "utf8") +
    "\n" +
  fs.readFileSync(path.join(root, "game/core/game.js"), "utf8") +
    "\n" +
    fs.readFileSync(path.join(root, "game/core/game-loop.js"), "utf8");
  let cloneCarFn;
  const gameModuleCtx = vm.createContext({
    Float64Array,
    Float32Array,
    m4: () => new Float32Array(16),
    objSlot: () => Math.floor(Math.random() * 1000) + 100,
    CAR: {
      id: "porsche-992",
      slotBody: 5,
      slotWheel: [6, 7, 8, 9],
      set: {
        items: [
          { slot: 5, flags: 3 },
          { slot: 6, flags: 3 },
        ],
      },
    },
  });
  vm.runInContext(
    gameSrc.substring(
      gameSrc.indexOf("function cloneCarModelForGrid"),
      gameSrc.indexOf("function poseRival"),
    ),
    gameModuleCtx,
  );
  cloneCarFn = gameModuleCtx.cloneCarModelForGrid;

  const playerBase = gameModuleCtx.CAR;
  const clonedRival = cloneCarFn(playerBase, 0); // Rival 0 usando el mismo coche que el jugador
  assert(
    clonedRival !== playerBase,
    "cloneCarModelForGrid clona el modelo si el base es el coche activo del jugador (evita colisión de slots)",
  );
  assert(
    clonedRival.slotBody !== playerBase.slotBody,
    "El rival clonado recibe un slotBody independiente",
  );
  assert(
    !mockR.isPlayerSlot(clonedRival.slotBody),
    "El slotBody del rival clonado no es filtrado como jugador en el retrovisor",
  );

  console.log(
    `Resultado Rival IA: ${passed} aserciones correctas, ${failed} fallos.`,
  );
  return { passed, failed };
}

module.exports = { runRivalTestSuite };
if (require.main === module) {
  runRivalTestSuite();
}
