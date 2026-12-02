"use strict";
// ---- test_car_factory.js
// Pruebas unitarias para CarFactory y GLBParser con modelos reales del catálogo activo.

const fs = require("fs");
const path = require("path");
const vm = require("vm");

function runCarFactoryTestSuite() {
  console.log(
    "\n--- [TEST SUITE] Factoría Data-Driven y Modelado de Coches (engine/car-factory.js) ---",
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
  const regCode = fs.readFileSync(path.join(root, "game/registry.js"), "utf8");

  const objModels = new Map();
  const objPrevs = new Map();
  let nextSlot = 1;

  const ctx = {
    MeshoptDecoder: require(path.join(root, "engine/vendor/meshopt_decoder.js")),
    window: {},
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
    objSlot: () => nextSlot++,
    objModel: (s) => {
      if (!objModels.has(s)) objModels.set(s, new Float32Array(16));
      return objModels.get(s);
    },
    objPrev: (s) => {
      if (!objPrevs.has(s)) objPrevs.set(s, new Float32Array(16));
      return objPrevs.get(s);
    },
    mkTex: () => ({ createView: () => ({}) }),
    TU: { RT: 1, TB: 2, CD: 4 },
    G: {
      dev: { queue: { writeTexture: () => {} }, createBindGroup: () => ({}) },
    },
    R: { drawables: [], transparents: [] },
    mkFamily: (name, opts) => ({ name, opts, bgl3: {} }),
    MeshSet: class {
      constructor() {
        this.items = [];
      }
      add(m, slot, flags) {
        this.items.push({ count: m.count, slot, flags });
      }
      draw() {}
    },
    GlassSet: class {
      constructor() {
        this.items = [];
      }
      add_(m, slot) {
        this.items.push({ count: m.count, slot });
      }
      draw() {}
    },
    MeshBuilder: class {
      constructor() {
        this.nv = 0;
        this.ni = 0;
      }
      mat() {
        return this;
      }
      color() {
        return this;
      }
      v() {
        return this.nv++;
      }
      tri() {
        this.ni += 3;
      }
      upload() {
        return {
          vb: {},
          ib: {},
          count: this.ni,
          bounds: { c: [0, 0, 0], r: 2 },
        };
      }
    },
    atob: (b64) => Buffer.from(b64, "base64").toString("binary"),
  };
  ctx.globalThis = ctx;

  vm.createContext(ctx);
  vm.runInContext(mathCode, ctx);
  vm.runInContext(glbParserCode, ctx);
  vm.runInContext(carFactoryCode, ctx);
  vm.runInContext(regCode, ctx);

  const CarFactory = ctx.CarFactory;
  assert(!!CarFactory, "CarFactory exportado globalmente");

  // 1. Decodificadores Base64
  const testF32 = new Float32Array([1.5, -2.25, 3.125, 0.0]);
  const b64F32 = Buffer.from(testF32.buffer).toString("base64");
  const decodedF32 = CarFactory.b64ToF32(b64F32);
  assert(decodedF32.length === 4, "b64ToF32 decodifica la longitud exacta");
  assert(
    Math.abs(decodedF32[0] - 1.5) < 1e-5 &&
      Math.abs(decodedF32[1] - -2.25) < 1e-5,
    "b64ToF32 conserva los valores IEEE-754",
  );

  const testU32 = new Uint32Array([10, 200, 3000, 40000]);
  const b64U32 = Buffer.from(testU32.buffer).toString("base64");
  const decodedU32 = CarFactory.b64ToU32(b64U32);
  assert(
    decodedU32[0] === 10 && decodedU32[3] === 40000,
    "b64ToU32 decodifica enteros de 32 bits",
  );

  // 2. Definición directa de vehículo (defineCar) y cinemática place()
  const miniSpec = {
    id: "test-car-spec",
    name: "Vehículo de Prueba Spec",
    physics: {
      m: 1200,
      Izz: 1600,
      L: 2.6,
      a: 1.3,
      b: 1.3,
      tw: 1.6,
      h: 0.35,
      R: 0.33,
      mu: 1.7,
      B: 11.0,
      C: 1.5,
      driveF: 0.0,
    },
    hud: { maxKmh: 300, maxRpm: 8.0, redlineRpm: 7.2 },
    hubs: [
      [1.3, 0.33, -0.8],
      [1.3, 0.33, 0.8],
      [-1.3, 0.33, -0.8],
      [-1.3, 0.33, 0.8],
    ],
  };

  const carObj = CarFactory.defineCar(miniSpec);
  assert(carObj.id === "test-car-spec", "defineCar asigna el id correctamente");
  assert(
    carObj.wheelbase === 2.6,
    "defineCar infiere wheelbase a partir de bujes",
  );
  assert(carObj.trackF === 1.6, "defineCar infiere trackF a partir de bujes");
  assert(typeof carObj.place === "function", "defineCar genera método place");

  const bodyMatrix = new Float32Array(16);
  ctx.m4ident(bodyMatrix);
  bodyMatrix[12] = 100;
  bodyMatrix[13] = 5;
  bodyMatrix[14] = -50;
  carObj.slotBody = 10;
  carObj.slotWheel = [11, 12, 13, 14];
  carObj.inp[0] = 0.25;
  carObj.place(
    bodyMatrix,
    new Float64Array([1, 1, 2, 2]),
    new Float64Array([0.02, 0.02, 0.01, 0.01]),
  );
  const flModel = ctx.objModel(carObj.slotWheel[0]);
  assert(
    Math.abs(flModel[12] - 101.3) < 0.1,
    "Cinemática: Posición X de rueda delantera consistente con chasis + buje",
  );

  // 3. Rechazo de GLB inválido y aceptación de cabecera sintética
  let threwInvalidGlb = false;
  try {
    CarFactory.parseGLB(new ArrayBuffer(32));
  } catch (e) {
    threwInvalidGlb = true;
  }
  assert(
    threwInvalidGlb,
    "parseGLB rechaza búferes sin el número mágico GLB (0x46546C67)",
  );

  const headerBuf = new ArrayBuffer(40);
  const dv = new DataView(headerBuf);
  dv.setUint32(0, 0x46546c67, true);
  dv.setUint32(4, 2, true);
  dv.setUint32(8, 40, true);
  dv.setUint32(12, 12, true);
  dv.setUint32(16, 0x4e4f534a, true);
  const jsonStr = '{"nodes":[]}';
  for (let i = 0; i < jsonStr.length; i++)
    dv.setUint8(20 + i, jsonStr.charCodeAt(i));
  dv.setUint32(32, 0, true);
  dv.setUint32(36, 0x004e4942, true);
  const parsedGlb = CarFactory.parseGLB(headerBuf);
  assert(
    parsedGlb && parsedGlb.bodyV instanceof Float32Array,
    "parseGLB procesa estructura GLB válida",
  );

  // 4. Validación del modelo GLB real del catálogo activo (cars/manifest.json)
  const manifest = JSON.parse(
    fs.readFileSync(path.join(root, "models/cars/manifest.json"), "utf8"),
  );
  const activeEntry = manifest[0];
  const realJsonSpec = JSON.parse(
    fs.readFileSync(path.join(root, activeEntry.json), "utf8"),
  );
  const firstGlbRel = Array.isArray(realJsonSpec.models)
    ? realJsonSpec.models[0]
    : realJsonSpec.model;
  const realGlbPath = path.join(root, firstGlbRel);
  assert(
    fs.existsSync(realGlbPath),
    `Archivo GLB real existe en disco (${firstGlbRel})`,
  );

  const realGlbBuf = fs.readFileSync(realGlbPath);
  const realGlbParsed = CarFactory.parseGLB(
    realGlbBuf.buffer.slice(
      realGlbBuf.byteOffset,
      realGlbBuf.byteOffset + realGlbBuf.byteLength,
    ),
  );
  assert(
    realGlbParsed.bodyV &&
      realGlbParsed.bodyV.length > 0 &&
      realGlbParsed.bodyI.length > 0,
    "parseGLB: Vértices e índices de carrocería extraídos con éxito del GLB real",
  );
  assert(
    realGlbParsed.wheelV &&
      realGlbParsed.wheelV.length > 0 &&
      realGlbParsed.wheelI.length > 0,
    "parseGLB: Malla de rueda separada y centrada correctamente del GLB real",
  );
  assert(
    realGlbParsed.glassV && realGlbParsed.glassV.length > 0,
    "parseGLB: Cristales transparentes extraídos del GLB real",
  );
  assert(
    realGlbParsed.bodyC &&
      realGlbParsed.bodyC.length === (realGlbParsed.bodyV.length / 9) * 4,
    "parseGLB: Colores PBR por vértice alineados con bodyV",
  );

  const carFromSpec = CarFactory.createFromSpec(realJsonSpec);
  assert(
    carFromSpec.id === activeEntry.id,
    "createFromSpec: Coche real instanciado desde JSON",
  );
  assert(carFromSpec.hubs.length === 4, "createFromSpec: 4 bujes verificados");

  console.log(
    `Resultado CarFactory: ${passed} aserciones correctas, ${failed} fallos.`,
  );
  return { passed, failed };
}

if (require.main === module) {
  const res = runCarFactoryTestSuite();
  process.exit(res.failed > 0 ? 1 : 0);
}

module.exports = { runCarFactoryTestSuite };
