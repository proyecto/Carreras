"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

function runAudioTestSuite() {
  let passed = 0;
  let failed = 0;
  function assert(cond, msg) {
    if (cond) passed++;
    else {
      failed++;
      console.error("  ❌ [AUDIO]", msg);
    }
  }

  console.log("\n--- 🔊 Suite de Audio Procedural (Arquitecturas, Neumáticos, Backfires) ---");

  const root = path.resolve(__dirname, "..");
  const audioCfg = JSON.parse(
    fs.readFileSync(path.join(root, "config/game/audio.json"), "utf8"),
  );
  const fallbackSandbox = { require };
  vm.createContext(fallbackSandbox);
  vm.runInContext(
    fs.readFileSync(path.join(root, "game/audio/audio-config.js"), "utf8"),
    fallbackSandbox,
  );
  const fallbackCfg = vm.runInContext("AUDIO_CFG", fallbackSandbox);
  assert(
    fallbackCfg.audio && fallbackCfg.audio.engineArchitectures,
    "config de audio carga su fallback de Node",
  );
  const archs = audioCfg.audio && audioCfg.audio.engineArchitectures;
  assert(archs && typeof archs === "object", "config/game/audio.json contiene engineArchitectures");

  const requiredArchs = [
    "i4_turbo",
    "flat6",
    "v6_tt",
    "v8_cross",
    "v8_flat",
    "v10",
    "v12_hybrid",
  ];
  for (const key of requiredArchs) {
    const a = archs[key];
    assert(a && Array.isArray(a.freq) && a.freq.length === 5, `Arquitectura ${key} tiene 5 frecuencias`);
    assert(a && Array.isArray(a.cylGains) && a.cylGains.length === a.nCyl, `Arquitectura ${key} tiene cylGains para sus ${a && a.nCyl} cilindros`);
  }

  // Verificar que los 39 coches tienen sound.architecture válida
  const manifest = JSON.parse(
    fs.readFileSync(path.join(root, "models/cars/manifest.json"), "utf8"),
  );
  for (const entry of manifest) {
    const car = JSON.parse(fs.readFileSync(path.join(root, entry.json), "utf8"));
    assert(
      car.sound && car.sound.architecture && archs[car.sound.architecture],
      `Coche ${entry.id} tiene sound.architecture válida (${car.sound && car.sound.architecture})`,
    );
  }

  // Cargar los módulos de audio en un contexto VM aislado
  const sandbox = {
    console,
    Math,
    Float32Array,
    Float64Array,
    Int32Array,
    Int16Array,
    Uint8Array,
    window: { __CFG_GAME_AUDIO: audioCfg },
    ConfigLoader: {
      get: () => audioCfg,
      val: (cfg, p, fb) => {
        const parts = p.split(".");
        let cur = cfg;
        for (const k of parts) {
          if (cur == null || typeof cur !== "object") return fb;
          cur = cur[k];
        }
        return cur && typeof cur === "object" && "value" in cur ? cur.value : cur !== undefined ? cur : fb;
      },
    },
    require,
  };
  vm.createContext(sandbox);
  const audioModules = [
    "audio-config.js",
    "audio-synth-engine.js",
    "audio-synth-vehicle.js",
    "audio-synth-environment.js",
    "audio-synth-core.js",
    "audio-spatial.js",
    "audio.js",
  ];
  for (const file of audioModules) {
    vm.runInContext(
      fs.readFileSync(path.join(root, "game/audio", file), "utf8"),
      sandbox,
      { filename: `game/audio/${file}` },
    );
  }

  assert(typeof sandbox.sndCore === "function", "sndCore exportado en VM");
  assert(typeof sandbox.sndResolveCarSound === "function", "sndResolveCarSound disponible");
  let workletSourceValid = true;
  try {
    const workletSandbox = {
      AudioWorkletProcessor: class {
        constructor() {
          this.port = {};
        }
      },
      sampleRate: 48000,
      registerProcessor: (_name, processor) => {
        workletSandbox.processor = processor;
      },
    };
    vm.createContext(workletSandbox);
    vm.runInContext(sandbox.sndWorkletSource(audioCfg), workletSandbox);
    new workletSandbox.processor();
  } catch {
    workletSourceValid = false;
  }
  assert(workletSourceValid, "AudioWorklet serializado compila e inicializa su sintetizador");

  const core = sandbox.sndCore(48000);
  assert(typeof core.setCarSound === "function", "sndCore exporta setCarSound");
  assert(typeof core.setTrackAmbient === "function", "sndCore exporta setTrackAmbient");

  function renderProfile(archKey, rpm, thr, gear, spd, nSamples) {
    const c = sandbox.sndCore(48000);
    c.setCarSound(sandbox.sndResolveCarSound({ sound: { architecture: archKey } }));
    c.mix.fill(0);
    c.mix[0] = 1; // Solo motor
    c.ctl[0] = 1; // activo
    c.ctl[1] = rpm;
    c.ctl[2] = thr * 1000;
    c.ctl[3] = gear;
    c.ctl[4] = spd * 100;
    c.ctl[9] = 40;
    c.ctl[10] = 10000;
    const L = new Float32Array(nSamples);
    const R = new Float32Array(nSamples);
    c.render(L, R, 0, nSamples);
    let rms = 0, finite = true;
    for (let i = 0; i < nSamples; i++) {
      if (!Number.isFinite(L[i]) || !Number.isFinite(R[i])) finite = false;
      rms += L[i] * L[i];
    }
    return { L, rms: Math.sqrt(rms / nSamples), finite };
  }

  const v10 = renderProfile("v10", 7200, 0.9, 3, 45, 4800);
  const v8c = renderProfile("v8_cross", 7200, 0.9, 3, 45, 4800);
  const i4t = renderProfile("i4_turbo", 6200, 0.9, 3, 40, 4800);
  assert(v10.finite && v10.rms > 0.005, `V10 genera señal válida (RMS=${v10.rms.toFixed(4)})`);
  assert(v8c.finite && v8c.rms > 0.005, `V8 cross-plane genera señal válida (RMS=${v8c.rms.toFixed(4)})`);
  assert(i4t.finite && i4t.rms > 0.005, `I4 turbo genera señal válida (RMS=${i4t.rms.toFixed(4)})`);

  let diffV10V8 = 0;
  for (let i = 1000; i < 4800; i++) diffV10V8 += Math.abs(v10.L[i] - v8c.L[i]);
  assert(diffV10V8 / 3800 > 0.005, "V10 y V8 cross-plane producen formas de onda claramente distintas");

  // Probar backfires al reducir de marcha (gear 4 -> 3 a 6500 RPM)
  function testDownshiftEnergy(bfGain) {
    const c = sandbox.sndCore(48000);
    const prof = Object.assign({}, sandbox.sndResolveCarSound({ sound: { architecture: "v10" } }), { backfireGain: bfGain });
    c.setCarSound(prof);
    c.mix.fill(0);
    c.mix[0] = 1;
    c.ctl[0] = 1;
    c.ctl[1] = 6500;
    c.ctl[2] = 0;
    c.ctl[3] = 4;
    c.ctl[4] = 5000;
    c.ctl[9] = 40;
    c.ctl[10] = 10000;
    const L = new Float32Array(4800);
    const R = new Float32Array(4800);
    c.render(L, R, 0, 2400);
    // Reducción a 3ª
    c.ctl[3] = 3;
    c.render(L, R, 0, 4800);
    let peak = 0;
    for (let i = 0; i < 4800; i++) {
      const a = Math.abs(L[i]);
      if (a > peak) peak = a;
    }
    return peak;
  }
  const pkNoBf = testDownshiftEnergy(0);
  const pkWithBf = testDownshiftEnergy(1.0);
  assert(
    pkWithBf > pkNoBf * 1.05,
    `Backfire en reducción aporta energía acústica (sin=${pkNoBf.toFixed(4)}, con=${pkWithBf.toFixed(4)})`,
  );

  // Probar chillido progresivo de neumáticos en 3 etapas
  function tireRms(slip) {
    const c = sandbox.sndCore(48000);
    c.mix.fill(0);
    c.mix[1] = 1; // Solo neumáticos
    c.ctl[0] = 1;
    c.ctl[4] = 3500; // 35 m/s
    c.ctl[5] = slip * 1000;
    c.ctl[6] = slip * 1000;
    c.ctl[9] = 40;
    c.ctl[10] = 10000;
    const L = new Float32Array(4800);
    const R = new Float32Array(4800);
    c.render(L, R, 0, 4800);
    let rms = 0;
    for (let i = 1600; i < 4800; i++) rms += L[i] * L[i];
    return Math.sqrt(rms / 3200);
  }
  const t0 = tireRms(0.0);
  const tScrub = tireRms(0.09);
  const tSing = tireRms(0.24);
  const tSlide = tireRms(0.65);
  assert(t0 < 1e-5, `Neumático en silencio sin slip (RMS=${t0.toFixed(6)})`);
  assert(tScrub > 0.001, `Etapa 1 (scrub) audible a slip=0.09 (RMS=${tScrub.toFixed(4)})`);
  assert(tSing > tScrub, `Etapa 2 (singing) > Etapa 1 (${tSing.toFixed(4)} > ${tScrub.toFixed(4)})`);
  assert(tSlide > tSing, `Etapa 3 (slide) > Etapa 2 (${tSlide.toFixed(4)} > ${tSing.toFixed(4)})`);

  console.log(`  ✅ Audio: ${passed} asserts superados, ${failed} fallos.`);
  return { passed, failed };
}

if (require.main === module) {
  const res = runAudioTestSuite();
  process.exit(res.failed > 0 ? 1 : 0);
}

module.exports = { runAudioTestSuite };
