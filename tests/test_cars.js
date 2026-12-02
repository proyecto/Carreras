"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

function runCarsTestSuite() {
  console.log("\n--- [TEST SUITE] Validación de Vehículos (cars/) ---");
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
  const regCode = fs.readFileSync(path.join(root, "game/registry.js"), "utf8");
  const carManifestData = JSON.parse(
    fs.readFileSync(path.join(root, "models/cars/manifest.json"), "utf8"),
  );

  const ctx = {
    window: {
      CAR_MANIFEST: carManifestData,
      CAR_LIST: carManifestData.map((c) => c.json),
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
    Math,
    WGSL: {},
    mkTex: () => ({ createView: () => ({}) }),
    TU: { RT: 1, TB: 2, CD: 4 },
    G: { dev: { queue: { writeTexture: () => {} } } },
    atob: (b64) => Buffer.from(b64, "base64").toString("binary"),
  };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(mathCode, ctx);
  vm.runInContext(glbParserCode, ctx);
  vm.runInContext(carFactoryCode, ctx);
  vm.runInContext(regCode, ctx);

  const carManifest = ctx.window.CAR_MANIFEST || [];
  assert(
    carManifest.length >= 1,
    `Se espera al menos 1 coche activo en CAR_MANIFEST, se encontraron ${carManifest.length}`,
  );

  const MAX_GITHUB_BYTES = 100 * 1024 * 1024;

  for (const m of carManifest) {
    assert(
      typeof m.id === "string" && m.id.length > 0,
      `[manifest] ID válido: ${m.id}`,
    );
    assert(
      typeof m.name === "string" && m.name.length > 0,
      `[manifest] Nombre definido: ${m.name}`,
    );
    assert(
      typeof m.json === "string" && m.json.endsWith(".json"),
      `[manifest] Ruta JSON definida: ${m.json}`,
    );

    const jsonDiskPath = path.join(root, m.json);
    assert(
      fs.existsSync(jsonDiskPath),
      `[assets] Archivo JSON existe en disco: ${m.json}`,
    );
    if (!fs.existsSync(jsonDiskPath)) continue;

    const spec = JSON.parse(fs.readFileSync(jsonDiskPath, "utf8"));
    assert(
      spec.id === m.id,
      `[assets] JSON spec.id coincide con manifest: ${m.id}`,
    );
    assert(
      typeof spec.specs === "string" && !spec.specs.includes("[object"),
      `[${m.id}] specs es string legible`,
    );
    assert(
      typeof spec.physics === "object" && spec.physics !== null,
      `[${m.id}] Especificación física presente`,
    );
    assert(
      Array.isArray(spec.hubs) && spec.hubs.length === 4,
      `[${m.id}] 4 bujes de rueda en JSON`,
    );

    const modelParts =
      Array.isArray(spec.models) && spec.models.length
        ? spec.models
        : typeof spec.model === "string"
          ? [spec.model]
          : [];
    assert(modelParts.length >= 1, `[${m.id}] Al menos 1 parte .glb definida`);

    for (const relGlb of modelParts) {
      const glbDiskPath = path.join(root, relGlb);
      assert(
        fs.existsSync(glbDiskPath),
        `[assets] Modelo 3D GLB existe en disco: ${relGlb}`,
      );
      if (fs.existsSync(glbDiskPath)) {
        const glbStat = fs.statSync(glbDiskPath);
        assert(
          glbStat.size > 10000,
          `[assets] Modelo GLB tiene geometría real (>10KB)`,
        );
        assert(
          glbStat.size < MAX_GITHUB_BYTES,
          `[assets] Modelo GLB respeta límite GitHub <100MB (${(glbStat.size / 1048576).toFixed(2)} MB)`,
        );
        const fd = fs.openSync(glbDiskPath, "r");
        const headerBuf = Buffer.alloc(12);
        fs.readSync(fd, headerBuf, 0, 12, 0);
        fs.closeSync(fd);
        assert(
          headerBuf.readUInt32LE(0) === 0x46546c67,
          `[assets] Cabecera glTF 2.0 válida: ${relGlb}`,
        );
      }
    }

    const car = ctx.CarFactory.createFromSpec(spec);
    assert(!!car, `El coche ${m.id} se registró correctamente en CARS`);
    if (!car) continue;

    const p = car.physics;
    assert(p.m >= 700 && p.m <= 2200, `[${car.id}] Masa coherente: ${p.m} kg`);
    assert(p.Izz > 0, `[${car.id}] Momento de inercia Izz > 0: ${p.Izz}`);
    assert(p.L >= 1.8 && p.L <= 3.4, `[${car.id}] Batalla realista: ${p.L} m`);
    assert(
      p.mu >= 0.8 && p.mu <= 2.2,
      `[${car.id}] Coeficiente de agarre mu válido: ${p.mu}`,
    );
    assert(
      p.R >= 0.25 && p.R <= 0.45,
      `[${car.id}] Radio de neumático coherente: ${p.R} m`,
    );
    assert(
      p.driveF >= 0.0 && p.driveF <= 1.0,
      `[${car.id}] Reparto driveF en [0, 1]: ${p.driveF}`,
    );

    const [fl, fr, rl, rr] = car.hubs;
    assert(
      fl[0] > 0 && fr[0] > 0,
      `[${car.id}] Ruedas delanteras avanzadas (X > 0)`,
    );
    assert(
      rl[0] < 0 && rr[0] < 0,
      `[${car.id}] Ruedas traseras retrasadas (X < 0)`,
    );
    assert(
      fl[2] < 0 && rl[2] < 0,
      `[${car.id}] Ruedas izquierdas a la izquierda (Z < 0)`,
    );
    assert(
      fr[2] > 0 && rr[2] > 0,
      `[${car.id}] Ruedas derechas a la derecha (Z > 0)`,
    );

    const h = car.hud;
    assert(
      h && h.maxKmh >= 140 && h.maxKmh <= 450,
      `[${car.id}] Velocímetro calibrado: ${h.maxKmh} km/h`,
    );
    assert(
      h && h.maxRpm >= 5.0 && h.maxRpm <= 12.0,
      `[${car.id}] Tacómetro calibrado: ${h.maxRpm}k rpm`,
    );
    assert(
      h && h.redlineRpm > 0 && h.redlineRpm <= h.maxRpm,
      `[${car.id}] Línea roja coherente: ${h.redlineRpm}k`,
    );

    console.log(`  ✓ ${car.name.padEnd(28)} [${car.id}]`);
  }

  console.log(
    `Resultado Vehículos: ${passed} aserciones correctas, ${failed} fallos.`,
  );
  return { passed, failed };
}

if (require.main === module) {
  const res = runCarsTestSuite();
  process.exit(res.failed > 0 ? 1 : 0);
}

module.exports = { runCarsTestSuite };
