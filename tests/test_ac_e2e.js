"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const { runAssetSizeAudit } = require("./ac_e2e/asset_audit");
const { createMockBrowserContext } = require("./ac_e2e/mock_browser");

async function runAcE2ETestSuite() {
  console.log(
    "\n--- [TEST SUITE] Integración End-to-End AC Mods + WebGPU Render Loop (monaco_gp22 + GT3) ---",
  );
  let passed = 0;
  let failed = 0;

  function assert(condition, message) {
    if (condition) {
      passed++;
    } else {
      failed++;
      console.error(`  ❌ FALLO E2E: ${message}`);
    }
  }

  const root = path.resolve(__dirname, "..");
  // 1. Auditoría recursiva de tamaños (< 100 MB) en tracks/ y cars/
  runAssetSizeAudit(root, assert);

  // -------------------------------------------------------------------------
  // 2. Contexto navegador simulado + Mock WebGPU instrumentado
  // -------------------------------------------------------------------------
  const { ctx, warnings, errors, gpuStats, makeDomElement } =
    createMockBrowserContext(root);
  vm.createContext(ctx);

  // -------------------------------------------------------------------------
  // 3. Cargar la cadena exacta de scripts desde config/scripts.json (salvo main.js auto-boot)
  // -------------------------------------------------------------------------
  const scriptsCfg = JSON.parse(
    fs.readFileSync(path.join(root, "config/scripts.json"), "utf8"),
  );
  const scripts = Array.isArray(scriptsCfg.scripts) ? scriptsCfg.scripts : [];
  assert(
    scripts.length >= 40,
    `Cadena de scripts extraída de config/scripts.json (${scripts.length} módulos)`,
  );
  for (const partial of [
    "partials/options.html",
    "partials/showroom.html",
    "partials/race-finish.html",
  ]) {
    assert(
      fs.existsSync(path.join(root, partial)),
      `Existe el parcial HTML: ${partial}`,
    );
  }

  for (const relScript of scripts) {
    if (relScript.endsWith("game/core/main.js")) continue; // Ejecutaremos el flujo controlado paso a paso
    const fullPath = path.join(root, relScript);
    assert(
      fs.existsSync(fullPath),
      `Existe el script referenciado: ${relScript}`,
    );
    const code = fs.readFileSync(fullPath, "utf8");
    vm.runInContext(code, ctx, { filename: relScript });
  }
  assert(
    vm.runInContext("gpuRenderScale(15, true, false) === 1", ctx),
    "La resolución nativa se mantiene por debajo del umbral de parrilla grande",
  );
  assert(
    vm.runInContext("gpuRenderScale(16, true, false) === 1", ctx),
    "La resolución interna permanece nativa (1.0) también en parrillas grandes",
  );
  assert(
    vm.runInContext("gpuRenderScale(29, true, true) === 1", ctx),
    "Una resolución explícita conserva prioridad sobre la escala automática",
  );
  assert(
    vm.runInContext("gpuRenderScale(29, false, false) === 1", ctx),
    "La escala automática no se aplica si los rivales están desactivados",
  );
  assert(
    vm.runInContext(
      "motionBlurSamplesForRivals(15) === 24 && motionBlurSamplesForRivals(16) === 16",
      ctx,
    ),
    "Las parrillas grandes reducen muestras de motion blur sin sacrificar resolución",
  );
  vm.runInContext(
    "Object.assign(this, { R, G, BUILD, GAME, VEH, GS, RT, RACE_START, raceDirectorInstance, I18N, TRACKS, CARS, TrackFactory, CarFactory, gridManagerInstance, objParams });",
    ctx,
  );

  // -------------------------------------------------------------------------
  // 4. Inicialización i18n, manifiestos, circuito, coche, escena .glb y WebGPU
  // -------------------------------------------------------------------------
  await ctx.I18N.init();
  assert(
    ctx.I18N.t("hud_player_name") === "TÚ",
    `i18n resuelve hud_player_name -> "${ctx.I18N.t("hud_player_name")}" (sin clave cruda)`,
  );

  const trackManifest = JSON.parse(
    fs.readFileSync(path.join(root, "models/tracks/manifest.json"), "utf8"),
  );
  const carManifest = JSON.parse(
    fs.readFileSync(path.join(root, "models/cars/manifest.json"), "utf8"),
  );
  ctx.TRACK_MANIFEST = trackManifest;
  ctx.CAR_MANIFEST = carManifest;

  const trackSpec = JSON.parse(
    fs.readFileSync(path.join(root, trackManifest[0].json), "utf8"),
  );
  const carSpec = JSON.parse(
    fs.readFileSync(path.join(root, carManifest[0].json), "utf8"),
  );

  const activeTrack = ctx.TrackFactory.createFromSpec(trackSpec);
  const activeCar = ctx.CarFactory.createFromSpec(carSpec);
  ctx.TRACKS.select(activeTrack.id);
  ctx.CARS.select(activeCar.id);
  ctx.CARS.selectRival(activeCar.id);

  assert(
    warnings.length === 0,
    `0 advertencias de validación al registrar circuito y coche (warnings=${warnings.length})`,
  );
  assert(
    !String(ctx.I18N.carSpecs(activeCar)).includes("[object Object]"),
    `I18N.carSpecs formatea limpio: "${ctx.I18N.carSpecs(activeCar)}"`,
  );

  ctx.applyCarPhysics(activeCar);
  await ctx.gpuInit();
  ctx.trackBuild(activeTrack);
  ctx.aiBuild();
  ctx.rendererInit();
  await ctx.skyInit();

  const trk = ctx.TRK;
  assert(
    trk && trk.N > 1000 && trk.L > 3200,
    `TRK 3D hidratado: N=${trk.N}, L=${trk.L.toFixed(1)}m`,
  );
  assert(
    Math.abs(ctx.R.fog[2] - trk.minY) < 1e-3,
    `Altura base de niebla anclada a elevación mínima de Mónaco (${ctx.R.fog[2].toFixed(2)}m)`,
  );
  assert(
    ctx.R.sun[1] > 0.5,
    `Elevación solar mediterránea activa desde lighting.ini (sun.y=${ctx.R.sun[1].toFixed(3)})`,
  );

  // Construir el vehículo activo (.glb real texturizado)
  await activeCar.build();
  activeCar.built = true;
  assert(
    activeCar.tris > 50000,
    `Malla 3D ${activeCar.name} cargada sin decimación (${activeCar.tris.toLocaleString()} triángulos)`,
  );
  assert(
    activeCar.set && activeCar.set.items.length >= 5,
    `CarFactory registró carrocería + 4 ruedas con geometría válida (${activeCar.set ? activeCar.set.items.length : 0} lotes)`,
  );

  // Construir también el coche activo por la ruta exacta de boot.js (loadFromJSON -> build)
  const loadedCar = await ctx.CarFactory.loadFromJSON(carManifest[0].json);
  await loadedCar.build();
  loadedCar.built = true;
  assert(
    loadedCar.tris > 50000 && loadedCar.set && loadedCar.set.items.length >= 5,
    `Coche ${loadedCar.name} cargado vía loadFromJSON (${loadedCar.set ? loadedCar.set.items.length : 0} lotes, ${loadedCar.tris.toLocaleString()} tris)`,
  );

  // Construir escena 3D completa del circuito activo + FX
  for (let i = 0; i < ctx.BUILD.length; i++) {
    await ctx.BUILD[i]();
  }
  if (typeof ctx.fxInit === "function") ctx.fxInit();
  await Promise.all(ctx.R.pending);

  const isAcGlbTrack = !!(activeTrack.glbUrl || activeTrack.acTrack);
  if (isAcGlbTrack) {
    assert(
      gpuStats.metrics.bcTexturesCreated >= 280,
      `Texturas DDS BC1/BC3 subidas por vía nativa GPU (${gpuStats.metrics.bcTexturesCreated} comprimidas)`,
    );
    assert(
      gpuStats.metrics.rgbaFallbackTexturesCreated >= 1,
      `Texturas no-BC/fallback decodificadas vía RGBA8 (${gpuStats.metrics.rgbaFallbackTexturesCreated} texturas)`,
    );
  }
  assert(
    gpuStats.metrics.compiledShaders >= 20 && gpuStats.metrics.invalidShaders === 0,
    `Todos los shaders WGSL compilados sin errores (${gpuStats.metrics.compiledShaders} módulos, 0 inválidos)`,
  );

  // -------------------------------------------------------------------------
  // 5. Prueba explícita de fallback CPU DDS (G.hasBC = false) si el circuito usa GLB AC
  // -------------------------------------------------------------------------
  if (isAcGlbTrack) {
    ctx.G.hasBC = false;
    await ctx.loadTrackGlbScene(activeTrack);
    ctx.G.hasBC = true;
  }

  // -------------------------------------------------------------------------
  // 6. Sombras estáticas, Audio, HUD, Parrilla de 5 rivales y 4 reinicios consecutivos
  // -------------------------------------------------------------------------
  // Fijar PRNG determinista en el contexto VM ANTES de GAME.init() para eliminar flakes de parrilla/IA
  let _e2eSeed = 0x51a7c3d1;
  ctx.Math = Object.create(Math);
  ctx.Math.random = () => {
    _e2eSeed = (Math.imul(_e2eSeed, 1664525) + 1013904223) >>> 0;
    return _e2eSeed / 4294967296;
  };

  ctx.GAME.rivalEnabled = true;
  ctx.GAME.rivalCount = 5;

  ctx.perfInit();
  ctx.renderStaticShadow();
  ctx.hudInit();
  ctx.GAME.init();
  ctx.sndInit();
  ctx.sndFrame(1 / 60);

  const objCountAfterFirstInit = ctx.R.objCount;
  for (let r = 0; r < 3; r++) {
    ctx.gameRestart();
  }
  assert(
    ctx.R.objCount === objCountAfterFirstInit,
    `0 fugas de objSlot tras 4 reinicios consecutivos con 5 rivales (objCount=${ctx.R.objCount})`,
  );

  // Verificar parrilla escalonada F1 (P1 y P2 en lados opuestos) y límites de muros en los 5 rivales + jugador
  const gridCars = [
    { slot: ctx.GAME.playerGridSlot ?? 0, d: ctx.VEH.d },
    ...ctx.gridManagerInstance.rivals.map((r, idx) => ({
      slot: r.gridSlot ?? idx + 1,
      d: r.veh.d,
    })),
  ].sort((a, b) => a.slot - b.slot);
  assert(
    gridCars[0].d * gridCars[1].d < 0,
    `Parrilla F1 escalonada: P1 (d=${gridCars[0].d.toFixed(2)}m) y P2 (d=${gridCars[1].d.toFixed(2)}m) en lados opuestos`,
  );
  assert(
    Number.isFinite(ctx.VEH.y) &&
      ctx.VEH.y >= trk.minY - 2 &&
      ctx.VEH.y <= trk.maxY + 5,
    `Elevación 3D válida en parrilla de ${activeTrack.name} (y=${ctx.VEH.y.toFixed(2)}m)`,
  );
  for (let k = 0; k < ctx.gridManagerInstance.rivals.length; k++) {
    const rv = ctx.gridManagerInstance.rivals[k].veh;
    const idxG =
      Math.floor((((rv.s % trk.L) + trk.L) % trk.L) / trk.ds) % trk.N;
    const insideWalls =
      rv.d >= -trk.barL[idxG] + 1.4 && rv.d <= trk.barR[idxG] - 1.4;
    assert(
      insideWalls &&
        Number.isFinite(rv.x) &&
        Number.isFinite(rv.y) &&
        Number.isFinite(rv.z),
      `Rival #${k + 1} posicionado dentro de muros (d=${rv.d.toFixed(2)}m, y=${rv.y.toFixed(2)}m)`,
    );
  }

  // -------------------------------------------------------------------------
  // 7. Simulación de 240 frames: conducción, frenada, cámaras 0..3, poses, HUD y WebGPU
  // -------------------------------------------------------------------------
  // Desbloquear semáforo de salida para probar aceleración real inmediata
  if (ctx.raceDirectorInstance) {
    ctx.raceDirectorInstance.skipToLightsOut();
    ctx.raceDirectorInstance.active = false;
  }
  if (ctx.RACE_START) {
    ctx.RACE_START.active = false;
    ctx.RACE_START.state = "racing";
  }

  // Configurar retrovisor activo para verificar pase mirrorHdr
  ctx.R.mirrorCtx = makeDomElement("mirror-canvas").getContext("webgpu");
  ctx.R.mirror.active = true;

  gpuStats.drawStats.zeroIndexDraws = 0;
  gpuStats.drawStats.zeroVertexDraws = 0;
  gpuStats.drawStats.totalDrawIndexed = 0;

  let brakeLightActivated = false;
  let nanInLoop = false;
  const startSPlayer = ctx.VEH.s;

  for (let frame = 0; frame < 240; frame++) {
    // Alternar cámaras: Chase (0), Bonnet (1), TV (2), Cockpit (3)
    ctx.GS.cam = frame < 90 ? 0 : frame < 140 ? 1 : frame < 190 ? 2 : 3;

    // Entradas en GS.held: acelerar 120 frames, frenar fuerte 40 frames, acelerar y girar 80 frames
    if (frame < 120) {
      ctx.GS.held = 1; // K_W
    } else if (frame < 160) {
      ctx.GS.held = 2; // K_S (freno)
    } else {
      ctx.GS.held = 1 | (frame % 20 < 10 ? 4 : 8); // K_W + giro suave
    }

    ctx.RT[0] += 1 / 60;
    ctx.RT[1] = 1 / 60;
    ctx.RT[2] = 1 / 60;

    ctx.GAME.tick(1 / 60);
    ctx.hudFrame(1 / 60);
    ctx.sndFrame(1 / 60);
    ctx.renderFrame();

    if (frame >= 125 && frame < 155) {
      const bp = ctx.objParams(activeCar.slotBody);
      if (bp && bp[0] === 1) brakeLightActivated = true;
    }

    const vp = ctx.R.cam.vpJ;
    for (let m = 0; m < 16; m++) {
      if (!Number.isFinite(vp[m])) nanInLoop = true;
    }
    if (
      !Number.isFinite(ctx.VEH.x) ||
      !Number.isFinite(ctx.VEH.y) ||
      !Number.isFinite(ctx.VEH.z)
    ) {
      nanInLoop = true;
    }
  }

  const distDriven = (((ctx.VEH.s - startSPlayer) % trk.L) + trk.L) % trk.L;
  const crossedStartFinish =
    (ctx.VEH.startedLine || ctx.VEH.s < startSPlayer) && ctx.VEH.lapS > 35;

  // Probar también aplicación de poses fotográficas del circuito
  if (typeof ctx.poseApply === "function") {
    ctx.poseApply(0);
    ctx.renderFrame();
    for (let m = 0; m < 16; m++) {
      if (!Number.isFinite(ctx.R.cam.vpJ[m])) nanInLoop = true;
    }
  }

  assert(
    !nanInLoop,
    "0 NaNs en VEH y matrices de cámara WebGPU durante 240 frames y 4 cámaras",
  );
  assert(
    distDriven > 35 && crossedStartFinish,
    `Coche del jugador avanzó en Mónaco 3D (${distDriven.toFixed(1)}m recorridos, cruce de meta=${crossedStartFinish})`,
  );
  const passCount = (label) => gpuStats.drawStats.passCount[label] || 0;
  const cubePassCount = () =>
    Array.from({ length: 6 }, (_, face) => passCount(`cube${face}`)).reduce(
      (total, count) => total + count,
      0,
    );
  const cubePassesBeforeSmallGrid = cubePassCount();
  const shadow1PassesBeforeSmallGrid = passCount("shadow1");
  const shadow2PassesBeforeSmallGrid = passCount("shadow2");
  for (let frame = 0; frame < 4; frame++) ctx.renderFrame();
  assert(
    cubePassCount() - cubePassesBeforeSmallGrid === 4 &&
      passCount("shadow1") - shadow1PassesBeforeSmallGrid === 2 &&
      passCount("shadow2") - shadow2PassesBeforeSmallGrid === 2,
    "Parrillas pequeñas conservan la frecuencia completa de cubemap y sombras lejanas",
  );
  const cubePassesBefore = cubePassCount();
  const shadow1PassesBefore = passCount("shadow1");
  const shadow2PassesBefore = passCount("shadow2");
  const mirrorPassesBefore = passCount("mirrorHdr");
  const originalRivalCount = ctx.gridManagerInstance.rivals.length;
  ctx.gridManagerInstance.rivals.length = 16;
  for (let frame = 0; frame < 6; frame++) ctx.renderFrame();
  const cubePassesAfter = cubePassCount();
  const shadow1PassesAfter = passCount("shadow1");
  const shadow2PassesAfter = passCount("shadow2");
  const mirrorPassesAfter = passCount("mirrorHdr");
  ctx.gridManagerInstance.rivals.length = originalRivalCount;
  assert(
    cubePassesAfter - cubePassesBefore === 2,
    `Parrilla grande actualiza el cubemap cada tres frames (${cubePassesAfter - cubePassesBefore}/6)`,
  );
  assert(
    shadow1PassesAfter - shadow1PassesBefore >= 1 &&
      shadow1PassesAfter - shadow1PassesBefore <= 2 &&
      shadow2PassesAfter - shadow2PassesBefore >= 1 &&
      shadow2PassesAfter - shadow2PassesBefore <= 2,
    `Parrilla grande refresca cada cascada lejana cada cuatro frames (${shadow1PassesAfter - shadow1PassesBefore}/${shadow2PassesAfter - shadow2PassesBefore} en seis frames)`,
  );
  assert(
    mirrorPassesAfter - mirrorPassesBefore === 3,
    `Parrilla grande actualiza el retrovisor cada dos frames (${mirrorPassesAfter - mirrorPassesBefore}/6)`,
  );
  assert(
    brakeLightActivated,
    "Barra trasera LED del Porsche activa intensidad de frenado (O.p0.x === 1) al pisar el freno",
  );
  assert(
    gpuStats.drawStats.zeroIndexDraws === 0 && gpuStats.drawStats.zeroVertexDraws === 0,
    `0 llamadas WebGPU drawIndexed(0)/draw(0) (total drawIndexed=${gpuStats.drawStats.totalDrawIndexed.toLocaleString()})`,
  );
  assert(
    gpuStats.drawStats.byPass.gbuf && gpuStats.drawStats.byPass.gbuf.indexed > 1000,
    `Pase G-Buffer renderizó geometría completa (${gpuStats.drawStats.byPass.gbuf ? gpuStats.drawStats.byPass.gbuf.indexed.toLocaleString() : 0} draws)`,
  );
  assert(
    gpuStats.drawStats.byPass.shadow0 && gpuStats.drawStats.byPass.shadow0.indexed > 500,
    `Cascadas de sombras renderizaron geometría (${gpuStats.drawStats.byPass.shadow0 ? gpuStats.drawStats.byPass.shadow0.indexed.toLocaleString() : 0} draws)`,
  );
  assert(
    gpuStats.drawStats.byPass.mirrorHdr && gpuStats.drawStats.byPass.mirrorHdr.indexed > 100,
    `Espejo retrovisor digital renderizó pista y rivales (${gpuStats.drawStats.byPass.mirrorHdr ? gpuStats.drawStats.byPass.mirrorHdr.indexed.toLocaleString() : 0} draws)`,
  );
  assert(
    errors.length === 0 && warnings.length === 0,
    `Consola completamente limpia: ${errors.length} errores, ${warnings.length} advertencias`,
  );

  if (errors.length > 0) console.error("  Errores capturados:", errors);
  if (warnings.length > 0)
    console.error("  Advertencias capturadas:", warnings);

  console.log(
    `  ${failed === 0 ? "✓" : "✗"} E2E Mónaco + ${activeCar.name} [${gpuStats.drawStats.totalDrawIndexed.toLocaleString()} draws | ${warnings.length} warnings | ${errors.length} errores]`,
  );
  console.log(
    `Resultado Integración E2E: ${passed} aserciones correctas, ${failed} fallos.`,
  );
  return { passed, failed };
}

module.exports = { runAcE2ETestSuite };
if (require.main === module) {
  runAcE2ETestSuite().then((res) => {
    process.exit(res.failed > 0 ? 1 : 0);
  });
}
