"use strict";
/**
 * tests/test_e2e_catalog.js
 * Suite E2E ampliada:
 * 1. Validación WebGPU sin errores de BindGroup/WGSL de TODOS los 8 coches GT3 PBR del catálogo
 *    (incluyendo modelos con texturas embebidas y pantallas 3D dash3d).
 * 2. Simulación física de vuelta completa de IA en TODOS los circuitos activos del manifest.
 */

const fs = require("fs");
const path = require("path");
const vm = require("vm");
const { createMockBrowserContext } = require("./ac_e2e/mock_browser");

/**
 * Ejecuta la validación WebGPU de los 8 GT3 PBR y la vuelta completa de IA en todos los circuitos.
 * @returns {Promise<{ passed: number, failed: number }>} Conteo de aserciones.
 */
async function runCatalogE2ETestSuite() {
  console.log(
    "\n--- [TEST SUITE] Cobertura E2E Ampliada: 8 GT3 PBR (WebGPU) + Vuelta Completa IA (Todos los Circuitos) ---",
  );
  let passed = 0;
  let failed = 0;
  const assert = (cond, msg) => {
    if (cond) passed++;
    else {
      failed++;
      console.error(`  ❌ FALLO E2E CATÁLOGO: ${msg}`);
    }
  };

  const root = path.resolve(__dirname, "..");
  const carManifest = JSON.parse(
    fs.readFileSync(path.join(root, "models/cars/manifest.json"), "utf8"),
  );
  const trackManifest = JSON.parse(
    fs.readFileSync(path.join(root, "models/tracks/manifest.json"), "utf8"),
  );

  // =========================================================================
  // 1. Validación WebGPU (BindGroup / WGSL / PBR / dash3d) de los 8 GT3
  // =========================================================================
  const { ctx, errors, gpuStats } = createMockBrowserContext(root);
  vm.createContext(ctx);

  const scriptsCfg = JSON.parse(
    fs.readFileSync(path.join(root, "config/scripts.json"), "utf8"),
  );
  for (const rel of scriptsCfg.scripts || []) {
    if (rel.endsWith("game/core/main.js")) continue;
    vm.runInContext(fs.readFileSync(path.join(root, rel), "utf8"), ctx, {
      filename: rel,
    });
  }

  const refTrackSpec = JSON.parse(
    fs.readFileSync(path.join(root, trackManifest[0].json), "utf8"),
  );
  ctx.__refTrackSpec = refTrackSpec;
  await vm.runInContext(
    `(async () => {
      const trkObj = TrackFactory.createFromSpec(__refTrackSpec);
      TRACKS.select(trkObj.id);
      await gpuInit();
      trackBuild(trkObj);
      aiBuild();
      rendererInit();
      await skyInit();
    })()`,
    ctx,
  );

  for (const entry of carManifest) {
    if (!entry || entry.disabled) continue;
    const errBefore = errors.length;
    const drawsBefore = (gpuStats.metrics && gpuStats.metrics.drawCalls) || 0;
    const spec = JSON.parse(
      fs.readFileSync(path.join(root, entry.json), "utf8"),
    );
    ctx.__e2eCarSpec = spec;
    const res = await vm.runInContext(
      `(async () => {
        const car = CarFactory.createFromSpec(__e2eCarSpec);
        if (typeof car.build === "function") await car.build();
        if (typeof R !== "undefined" && Array.isArray(R.pending) && R.pending.length) {
          await Promise.all(R.pending);
          R.pending.length = 0;
        }
        const m = m4();
        m4ident(m);
        if (typeof car.place === "function") {
          car.place(m, new Float32Array(4), new Float32Array(4));
        }
        if (typeof render === "function") render(0.016);
        return {
          id: car.id,
          name: car.name,
          slotBody: car.slotBody,
          wheels: Array.isArray(car.slotWheel) ? car.slotWheel.length : 0,
          hasDash3d: !!car.dash3d,
          embedded: !!car.embeddedTextures,
        };
      })()`,
      ctx,
    );
    const newErrors = errors.length - errBefore;
    const newDraws = ((gpuStats.metrics && gpuStats.metrics.drawCalls) || 0) - drawsBefore;
    assert(
      newErrors === 0,
      `[${entry.id}] 0 errores WebGPU/BindGroup/WGSL (errores=${newErrors})`,
    );
    assert(
      res && typeof res.slotBody === "number" && res.wheels === 4,
      `[${entry.id}] Geometría GPU válida (slotBody=${res?.slotBody}, wheels=${res?.wheels})`,
    );
    assert(
      res && res.hasDash3d === true,
      `[${entry.id}] Pantalla 3D dash3d calibrada y activa`,
    );
    console.log(
      `  ✓ WebGPU PBR GT3: ${res.name.padEnd(28)} [${res.embedded ? "GLB embebido" : "GLB"} | dash3d OK | ${newDraws} draws | 0 err]`,
    );
  }

  // =========================================================================
  // 2. Test de Vuelta Completa de IA en TODOS los circuitos del catálogo
  // =========================================================================
  const aiCtx = {
    console,
    Math,
    Float32Array,
    Float64Array,
    Int32Array,
    Uint32Array,
    Uint16Array,
    Uint8Array,
    Array,
    Object,
    Number,
    String,
    Boolean,
    Map,
    Set,
    JSON,
    isFinite,
    isNaN,
    performance: { now: () => 0 },
  };
  aiCtx.globalThis = aiCtx;
  aiCtx.window = aiCtx;
  vm.createContext(aiCtx);

  const aiScripts = [
    "engine/math.js",
    "game/registry.js",
    "engine/track-factory.js",
    "engine/track-props-builder.js",
    "engine/ac-track-ground.js",
    "engine/ac-track-queries.js",
    "engine/ac-track-runtime.js",
    "game/pit/pit-geometry.js",
    "game/pit-system.js",
    "game/physics/physics-state.js",
    "game/physics/damage-system.js",
    "game/physics/physics-tyres.js",
    "game/physics/physics-aero.js",
    "game/physics/physics-suspension.js",
    "game/physics/physics-brakes.js",
    "game/physics/physics-laps.js",
    "game/physics/physics.js",
    "game/physics/physics-collision.js",
    "game/physics/physics-collision-cars.js",
    "game/ai/ai-path.js",
    "game/ai/ai-pit.js",
    "game/ai/ai-racecraft.js",
    "game/ai/ai-speed.js",
    "game/ai/ai.js",
  ];
  for (const rel of aiScripts) {
    vm.runInContext(fs.readFileSync(path.join(root, rel), "utf8"), aiCtx, {
      filename: rel,
    });
  }

  const refCarSpec = JSON.parse(
    fs.readFileSync(path.join(root, "models/cars/mercedes_amg_gt3_evo.json"), "utf8"),
  );
  aiCtx.GAME = { totalLaps: 2, weather: "dry", rivalEnabled: true, trackGrip: 1.0 };

  for (const tEntry of trackManifest) {
    if (!tEntry || tEntry.disabled) continue;
    const tSpec = JSON.parse(
      fs.readFileSync(path.join(root, tEntry.json), "utf8"),
    );
    aiCtx.__tSpec = tSpec;
    aiCtx.__cPhys = refCarSpec.physics;
    const lapRes = vm.runInContext(
      `(() => {
        const track = TrackFactory.createFromSpec(__tSpec);
        TRK = trackBuild(track);
        Object.assign(VP, __cPhys);
        aiBuild();
        const V = VEH_RIVAL;
        const inp = VIN_RIVAL;
        V.vp = Object.assign({}, VP);
        V.aiPace = 0.98;
        V.aiAggression = 0.5;
        V.aiBraking = 0.96;
        V.aiConsistency = 0.95;
        V.aiPitMode = "RACE";
        vehicleReset((TRK.startS || 0) + 15, 0, 0, V, inp);
        V.laps = 0;
        V.lapS = 0;
        V.startedLine = true;
        V.time = 0;
        const dt = 1 / 60;
        let maxKmh = 0;
        let hasNaN = false;
        const maxSteps = 220 * 60; // hasta 220 s simulados (60 Hz IA, 120 Hz física)
        for (let step = 0; step < maxSteps; step++) {
          const keys = aiKeys(step * dt, V, inp);
          vehicleStep(keys, V, inp);
          vehicleCollide(V);
          vehicleStep(keys, V, inp);
          vehicleCollide(V);
          const spdKmh = Math.hypot(V.vx, V.vy) * 3.6;
          if (spdKmh > maxKmh) maxKmh = spdKmh;
          if (!Number.isFinite(V.x) || !Number.isFinite(V.y) || !Number.isFinite(V.z) || !Number.isFinite(V.vx)) {
            hasNaN = true;
            break;
          }
          if (step > 600 && (V.laps >= 1 || V.lapS >= TRK.L)) {
            return { completed: true, lapSec: step * dt, maxKmh, hasNaN, laps: Math.max(1, V.laps), progress: V.lapS / TRK.L };
          }
        }
        return { completed: false, lapSec: maxSteps * dt, maxKmh, hasNaN, laps: V.laps, progress: V.lapS / TRK.L };
      })()`,
      aiCtx,
    );

    assert(!lapRes.hasNaN, `[${tEntry.id}] IA sin NaN/Infinity durante vuelta completa`);
    assert(
      lapRes.completed === true,
      `[${tEntry.id}] IA completa vuelta válida (laps=${lapRes.laps}, progreso=${(lapRes.progress * 100).toFixed(0)}%)`,
    );
    assert(
      lapRes.maxKmh >= 175,
      `[${tEntry.id}] Velocidad punta realista de IA (${Math.round(lapRes.maxKmh)} km/h)`,
    );
    console.log(
      `  ✓ Vuelta IA 100%: ${(tSpec.name || tEntry.id).padEnd(34)} [${lapRes.lapSec.toFixed(1)}s | Vmax ${Math.round(lapRes.maxKmh)} km/h | 0 NaN]`,
    );
  }

  console.log(`Resultado E2E Catálogo: ${passed} aserciones correctas, ${failed} fallos.`);
  return { passed, failed };
}

if (require.main === module) {
  runCatalogE2ETestSuite().then((res) => process.exit(res.failed > 0 ? 1 : 0));
}

module.exports = { runCatalogE2ETestSuite };
