"use strict";
/**
 * test_boot_smoke.js - Smoke test de arranque sin world/ para detectar ReferenceError/TypeError
 * antes de probar en navegador.
 */
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const assert = require("assert");

const root = path.resolve(__dirname, "..");
const noop = () => {};
const mockBuf = () => ({
  getMappedRange: () => new ArrayBuffer(64),
  unmap: noop,
  destroy: noop,
});
const mockTex = () => ({ createView: () => ({}), destroy: noop });

const ctx = vm.createContext({
  console,
  Math,
  Float32Array,
  Float64Array,
  Int32Array,
  Uint32Array,
  Uint16Array,
  Uint8Array,
  ArrayBuffer,
  Map,
  Set,
  Promise,
  URLSearchParams,
  GPUBuffer: function () {},
  location: { search: "" },
  addEventListener: noop,
  navigator: { gpu: {} },
  performance: { now: () => 0 },
  document: {
    getElementById: () => null,
    createElement: () => ({ getContext: () => null, style: {} }),
  },
  window: {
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
  globalThis: null,
  require,
  Q: new URLSearchParams(""),
  GAME: { mode: "game", ui: true, ready: false, rivalEnabled: false },
  RT: new Float64Array([0, 1 / 60, 1 / 60, 0]),
  G: {
    W: 1280,
    H: 720,
    fmt: "bgra8unorm",
    hasTS: false,
    dev: {
      createBuffer: mockBuf,
      createTexture: mockTex,
      createSampler: () => ({}),
      createBindGroupLayout: () => ({}),
      createBindGroup: () => ({}),
      createPipelineLayout: () => ({}),
      createShaderModule: () => ({}),
      createRenderPipeline: () => ({ bgls: [{}, {}, {}, {}] }),
      createRenderPipelineAsync: async () => ({ bgls: [{}, {}, {}, {}] }),
      queue: { writeBuffer: noop, writeTexture: noop, submit: noop },
      features: new Set(),
    },
  },
  TU: { RT: 0x10, TB: 0x04, CS: 0x01, CD: 0x02, ST: 0x08 },
  BU: { V: 1, I: 2, U: 4, S: 8 },
  mkTex: mockTex,
  mkBuf: mockBuf,
  mkPassDesc: () => ({
    colorAttachments: [
      { view: null },
      { view: null },
      { view: null },
      { view: null },
    ],
    depthStencilAttachment: { view: null },
  }),
  mkPost: () => ({ bgls: [{}] }),
  bgOf: () => ({}),
  postInit: () => {
    vm.runInContext(
      "R.post = { dbg: { bgls: [{}] }, mirror: { bgls: [{}] } }; R.view.ex = [{}, {}];",
      ctx,
    );
  },
  mirrorInit: noop,
  shadowInit: noop,
  sndInit: noop,
  SND: { ok: false },
  fxInit: noop,
  vehicleReset: noop,
  gamePose: noop,
  gameCamera: noop,
  setCameraQ: noop,
  hudUpdate: noop,
  raceStartTrigger: noop,
  fxReset: noop,
  aiReset: noop,
  sndControl: noop,
  renderFrame: noop,
  WGSL: {},
  wgslPP: () => "",
  mkShader: () => ({}),
  BUILD: [],
  CAR: {
    id: "test",
    physics: {
      m: 1400,
      Izz: 2000,
      L: 2.5,
      a: 1.2,
      b: 1.3,
      tw: 1.6,
      h: 0.45,
      R: 0.34,
      mu: 1.4,
      B: 10,
      C: 1.4,
      driveF: 0,
      gears: [3, 2, 1],
      final: 4,
      rev: 3,
      eff: 0.9,
      cdA: 0.8,
      crr: 0.014,
      brakeF: 0.6,
      halfW: 0.9,
      front: 2,
      rear: 2,
      torqueBase: 200,
      torquePeak: 100,
      torqueDrop: 50,
      torquePeakStart: 1,
      torquePeakSpan: 5,
      torqueDropRpm: 8,
      shiftUpRpm: 8000,
      shiftDownRpm: 5000,
      revLimitRpm: 8500,
      maxRpm: 8700,
      idleRpm: 900,
    },
  },
  __CFG_GAME_PHYSICS: JSON.parse(
    fs.readFileSync(path.join(root, "config/game/physics.json"), "utf8"),
  ),
  CARS: { active: null },
  TRACKS: { active: null },
  POSES: [],
  REPLAY_B64: null,
});
ctx.globalThis = ctx;
ctx.window = ctx;

for (const rel of [
  "engine/config-loader.js",
  "engine/math.js",
  "engine/renderer/renderer.js",
  "engine/renderer/mesh-set.js",
  "engine/renderer/renderer-init.js",
  "engine/renderer/renderer-camera.js",
  "engine/renderer/renderer-frame.js",
  "game/physics/physics-state.js",
  "game/physics/physics-aero.js",
  "game/physics/physics-suspension.js",
  "game/physics/physics-brakes.js",
  "game/physics/physics-laps.js",
  "game/physics/physics.js",
  "game/physics/physics-collision.js",
  "game/ai/ai-path.js",
  "game/ai/ai-pit.js",
  "game/ai/ai-racecraft.js",
  "game/ai/ai-speed.js",
  "game/ai/ai.js",
  "game/core/game.js",
  "game/core/game-loop.js",
]) {
  vm.runInContext(fs.readFileSync(path.join(root, rel), "utf8"), ctx, {
    filename: rel,
  });
}

assert.doesNotThrow(() => {
  ctx.rendererInit();
  if (typeof ctx.TRK === "undefined")
    throw new ReferenceError("TRK is not defined");
  if (typeof ctx.WM === "undefined")
    throw new ReferenceError("WM is not defined");
  ctx.gameInit();
}, "rendererInit y gameInit deben ejecutarse sin errores");

console.log(
  "BOOT_SMOKE_OK: renderer.js, physics.js y game.js cargados sin errores.",
);
