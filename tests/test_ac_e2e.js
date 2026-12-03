"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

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
  const MAX_GH_BYTES = 100 * 1024 * 1024; // 100 MB estricto GitHub

  // -------------------------------------------------------------------------
  // 1. Auditoría recursiva de tamaños (< 100 MB) en tracks/ y cars/
  // -------------------------------------------------------------------------
  function scanDirSizes(dirPath, acc = []) {
    for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
      const full = path.join(dirPath, entry.name);
      if (entry.isDirectory()) scanDirSizes(full, acc);
      else if (entry.isFile()) {
        const st = fs.statSync(full);
        acc.push({ rel: path.relative(root, full), size: st.size });
      }
    }
    return acc;
  }

  const allAssetFiles = [
    ...scanDirSizes(path.join(root, "models/tracks")),
    ...scanDirSizes(path.join(root, "models/cars")),
  ];
  const oversized = allAssetFiles.filter((f) => f.size >= MAX_GH_BYTES);
  const emptyFiles = allAssetFiles.filter((f) => f.size === 0);
  assert(
    oversized.length === 0,
    `0 archivos >= 100 MB en tracks/ y cars/ (${allAssetFiles.length} archivos auditados)`,
  );
  assert(emptyFiles.length === 0, `0 archivos vacíos en tracks/ y cars/`);

  // -------------------------------------------------------------------------
  // 2. Contexto navegador simulado + Mock WebGPU instrumentado
  // -------------------------------------------------------------------------
  const warnings = [];
  const errors = [];
  const drawStats = {
    zeroIndexDraws: 0,
    zeroVertexDraws: 0,
    totalDrawIndexed: 0,
    totalTrianglesDrawn: 0,
    byPass: {},
  };

  class MockGPUBuffer {
    constructor(desc) {
      this.size = desc.size || 64;
      this.usage = desc.usage || 0;
      this._buf = desc.mappedAtCreation ? new ArrayBuffer(this.size) : null;
    }
    getMappedRange() {
      if (!this._buf) this._buf = new ArrayBuffer(this.size);
      return this._buf;
    }
    mapAsync() {
      if (!this._buf) this._buf = new ArrayBuffer(this.size);
      return Promise.resolve();
    }
    unmap() {
      if (this.size > 65536) this._buf = null;
    }
    destroy() {
      this._buf = null;
    }
  }

  class MockGPUTextureView {
    constructor(tex, desc) {
      this._tex = tex;
      this._desc = desc || {};
    }
  }

  class MockGPUTexture {
    constructor(desc) {
      this.size = desc.size || [1, 1, 1];
      this.width = Array.isArray(desc.size)
        ? desc.size[0]
        : desc.size.width || 1;
      this.height = Array.isArray(desc.size)
        ? desc.size[1]
        : desc.size.height || 1;
      this.format = desc.format || "rgba8unorm";
      this.usage = desc.usage || 0;
      this.mipLevelCount = desc.mipLevelCount || 1;
    }
    createView(desc) {
      return new MockGPUTextureView(this, desc);
    }
    destroy() {}
  }

  let compiledShaders = 0;
  let invalidShaders = 0;
  let bcTexturesCreated = 0;
  let rgbaFallbackTexturesCreated = 0;

  function makeMockPassEncoder(label) {
    const key = label || "unnamed";
    if (!drawStats.byPass[key]) {
      drawStats.byPass[key] = { indexed: 0, nonIndexed: 0, indices: 0 };
    }
    return {
      setPipeline() {},
      setBindGroup() {},
      setVertexBuffer() {},
      setIndexBuffer() {},
      setScissorRect() {},
      setViewport() {},
      draw(vertexCount, instanceCount = 1) {
        if (
          !vertexCount ||
          vertexCount <= 0 ||
          !instanceCount ||
          instanceCount <= 0
        ) {
          drawStats.zeroVertexDraws++;
        }
        drawStats.byPass[key].nonIndexed++;
      },
      drawIndexed(indexCount, instanceCount = 1) {
        if (
          !indexCount ||
          indexCount <= 0 ||
          !instanceCount ||
          instanceCount <= 0
        ) {
          drawStats.zeroIndexDraws++;
        }
        drawStats.totalDrawIndexed++;
        drawStats.totalTrianglesDrawn +=
          Math.floor(indexCount / 3) * instanceCount;
        drawStats.byPass[key].indexed++;
        drawStats.byPass[key].indices += indexCount;
      },
      end() {},
    };
  }

  function createMockDevice(hasBC = true) {
    return {
      features: new Set(
        hasBC
          ? [
              "float32-filterable",
              "rg11b10ufloat-renderable",
              "texture-compression-bc",
            ]
          : ["float32-filterable", "rg11b10ufloat-renderable"],
      ),
      limits: {
        maxColorAttachmentBytesPerSample: 64,
        maxSampledTexturesPerShaderStage: 24,
        maxBufferSize: 1073741824,
        maxTextureDimension2D: 8192,
      },
      addEventListener() {},
      createBuffer(desc) {
        return new MockGPUBuffer(desc);
      },
      createTexture(desc) {
        const tex = new MockGPUTexture(desc);
        // Validación equivalente a Dawn/Chrome (CreateTexture)
        const w = tex.width,
          h = tex.height;
        const maxMips = 1 + Math.floor(Math.log2(Math.max(1, w, h)));
        const fmt = tex.format;
        const isBC = fmt.startsWith("bc");
        let err = null;
        if (!(w >= 1 && h >= 1)) err = `Texture size inválido (${w}x${h})`;
        else if (w > 8192 || h > 8192)
          err = `Texture size ${w}x${h} supera maxTextureDimension2D`;
        else if (!(tex.mipLevelCount >= 1) || tex.mipLevelCount > maxMips)
          err = `Texture mip level count (${tex.mipLevelCount}) exceeds the maximum (${maxMips}) for its size (${w}x${h})`;
        else if (isBC && !hasBC)
          err = `Formato ${fmt} sin feature texture-compression-bc`;
        else if (isBC && (w & 3 || h & 3))
          err = `Formato ${fmt} requiere dimensiones múltiplo de 4 (${w}x${h})`;
        if (err) {
          tex._invalid = true;
          errors.push("GPU: " + err);
        }
        if (isBC) bcTexturesCreated++;
        else if (fmt === "rgba8unorm-srgb" && w > 4)
          rgbaFallbackTexturesCreated++;
        return tex;
      },
      createSampler() {
        return {};
      },
      createBindGroupLayout(desc) {
        return { _entries: desc ? desc.entries : [] };
      },
      createPipelineLayout() {
        return {};
      },
      createBindGroup(desc) {
        return { _entries: desc ? desc.entries : [] };
      },
      createShaderModule({ code, label }) {
        compiledShaders++;
        let depth = 0;
        for (let i = 0; i < code.length; i++) {
          if (code[i] === "{") depth++;
          else if (code[i] === "}") depth--;
          if (depth < 0) {
            invalidShaders++;
            break;
          }
        }
        if (depth !== 0 || code.includes("#include")) invalidShaders++;
        return {
          label,
          getCompilationInfo: () => Promise.resolve({ messages: [] }),
        };
      },
      createRenderPipeline(desc) {
        return {
          label: desc.label,
          getBindGroupLayout: () => ({}),
        };
      },
      createRenderPipelineAsync(desc) {
        return Promise.resolve({
          label: desc.label,
          getBindGroupLayout: () => ({}),
        });
      },
      createComputePipeline() {
        return { getBindGroupLayout: () => ({}) };
      },
      createQuerySet() {
        return { destroy() {} };
      },
      createCommandEncoder() {
        return {
          beginRenderPass(desc) {
            return makeMockPassEncoder(
              desc && desc.label ? desc.label : "pass",
            );
          },
          beginComputePass() {
            return {
              setPipeline() {},
              setBindGroup() {},
              dispatchWorkgroups() {},
              end() {},
            };
          },
          copyBufferToBuffer() {},
          copyTextureToBuffer() {},
          resolveQuerySet() {},
          finish() {
            return {};
          },
        };
      },
      queue: {
        writeBuffer() {},
        writeTexture(dst, data, layout, size) {
          const tex = dst && dst.texture;
          if (!tex) return errors.push("GPU: writeTexture sin textura");
          if (tex._invalid)
            return errors.push(
              "GPU: [Invalid Texture] is invalid due to a previous error (writeTexture)",
            );
          const mip = dst.mipLevel || 0;
          if (mip >= tex.mipLevelCount)
            return errors.push(
              `GPU: writeTexture mipLevel ${mip} >= mipLevelCount ${tex.mipLevelCount}`,
            );
          const sw = Array.isArray(size) ? size[0] : size.width;
          const sh = Array.isArray(size) ? size[1] || 1 : size.height || 1;
          const mw = Math.max(1, tex.width >> mip),
            mh = Math.max(1, tex.height >> mip);
          const isBC = tex.format.startsWith("bc");
          const pw = isBC ? (mw + 3) & ~3 : mw,
            ph = isBC ? (mh + 3) & ~3 : mh;
          if (sw > pw || sh > ph)
            return errors.push(
              `GPU: writeTexture fuera de límites (${sw}x${sh} > ${mw}x${mh} mip ${mip})`,
            );
          if (isBC && (sw & 3 || sh & 3))
            return errors.push(
              `GPU: writeTexture BC con tamaño no múltiplo de 4 (${sw}x${sh})`,
            );
          const bpr = layout && layout.bytesPerRow;
          const rowBytes = isBC
            ? (sw >> 2) * (tex.format.startsWith("bc1") ? 8 : 16)
            : sw * 4;
          const rows = isBC ? sh >> 2 : sh;
          if (bpr < rowBytes)
            return errors.push(`GPU: bytesPerRow ${bpr} < ${rowBytes}`);
          const need = (layout.offset || 0) + bpr * (rows - 1) + rowBytes;
          if (data.byteLength < need)
            return errors.push(
              `GPU: writeTexture datos insuficientes (${data.byteLength} < ${need})`,
            );
        },
        copyExternalImageToTexture(src, dst) {
          if (dst && dst.texture && dst.texture._invalid)
            errors.push(
              "GPU: [Invalid Texture] is invalid due to a previous error (copyExternalImageToTexture)",
            );
        },
        submit() {},
        onSubmittedWorkDone: () => Promise.resolve(),
      },
    };
  }

  function makeCanvas2DMock() {
    return {
      canvas: { width: 1280, height: 720 },
      save() {},
      restore() {},
      clearRect() {},
      fillRect() {},
      strokeRect() {},
      beginPath() {},
      closePath() {},
      moveTo() {},
      lineTo() {},
      arc() {},
      ellipse() {},
      quadraticCurveTo() {},
      bezierCurveTo() {},
      rect() {},
      roundRect() {},
      clip() {},
      fill() {},
      stroke() {},
      translate() {},
      rotate() {},
      scale() {},
      setTransform() {},
      resetTransform() {},
      fillText() {},
      strokeText() {},
      drawImage() {},
      setLineDash() {},
      measureText: (txt) => ({ width: String(txt || "").length * 7 }),
      createLinearGradient: () => ({ addColorStop() {} }),
      createRadialGradient: () => ({ addColorStop() {} }),
    };
  }

  function makeDomElement(id = "") {
    const classes = new Set();
    return {
      id,
      width: 1280,
      height: 720,
      value: "",
      textContent: "",
      innerHTML: "",
      checked: false,
      disabled: false,
      options: [],
      children: [],
      dataset: {},
      style: { setProperty() {} },
      classList: {
        add: (...cs) => cs.forEach((c) => classes.add(c)),
        remove: (...cs) => cs.forEach((c) => classes.delete(c)),
        toggle: (c, force) => {
          const on = force !== undefined ? !!force : !classes.has(c);
          if (on) classes.add(c);
          else classes.delete(c);
          return on;
        },
        contains: (c) => classes.has(c),
      },
      setAttribute() {},
      getAttribute: () => null,
      removeAttribute() {},
      appendChild(ch) {
        this.children.push(ch);
        if (ch && ch.value !== undefined) this.options.push(ch);
        return ch;
      },
      removeChild() {},
      addEventListener() {},
      removeEventListener() {},
      focus() {},
      blur() {},
      closest: () => null,
      scrollIntoView() {},
      querySelector: () => null,
      querySelectorAll: () => [],
      getBoundingClientRect: () => ({
        left: 0,
        top: 0,
        width: 1280,
        height: 720,
      }),
      getContext(kind) {
        if (kind === "webgpu") {
          return {
            configure() {},
            getCurrentTexture: () =>
              new MockGPUTexture({
                size: [1280, 720, 1],
                format: "bgra8unorm",
              }),
          };
        }
        return makeCanvas2DMock();
      },
    };
  }

  const domMap = new Map();
  function getEl(id) {
    if (!domMap.has(id)) domMap.set(id, makeDomElement(id));
    return domMap.get(id);
  }

  async function diskFetch(urlStr) {
    const clean = decodeURIComponent(String(urlStr).split("?")[0]).replace(
      /^\/+/,
      "",
    );
    const fp = path.join(root, clean);
    if (!fs.existsSync(fp)) {
      return { ok: false, status: 404, statusText: "Not Found" };
    }
    const buf = fs.readFileSync(fp);
    const ab = buf.buffer.slice(
      buf.byteOffset,
      buf.byteOffset + buf.byteLength,
    );
    return {
      ok: true,
      status: 200,
      arrayBuffer: async () => ab,
      json: async () => JSON.parse(buf.toString("utf8")),
      text: async () => buf.toString("utf8"),
      blob: async () => ({ _ab: ab, size: buf.byteLength }),
    };
  }

  class MockAudioNode {
    constructor() {
      this.gain = {
        value: 0,
        setTargetAtTime() {},
        setValueAtTime() {},
        linearRampToValueAtTime() {},
      };
      this.frequency = {
        value: 440,
        setTargetAtTime() {},
        setValueAtTime() {},
      };
      this.Q = { value: 1, setTargetAtTime() {} };
      this.pan = { value: 0, setTargetAtTime() {} };
      this.playbackRate = { value: 1, setTargetAtTime() {} };
      this.curve = null;
      this.buffer = null;
      this.loop = false;
      this.type = "lowpass";
    }
    connect(dst) {
      return dst || new MockAudioNode();
    }
    disconnect() {}
    start() {}
    stop() {}
  }

  class MockAudioContext {
    constructor() {
      this.sampleRate = 48000;
      this.currentTime = 0;
      this.state = "running";
      this.destination = new MockAudioNode();
    }
    resume() {
      return Promise.resolve();
    }
    createGain() {
      return new MockAudioNode();
    }
    createOscillator() {
      return new MockAudioNode();
    }
    createBiquadFilter() {
      return new MockAudioNode();
    }
    createWaveShaper() {
      return new MockAudioNode();
    }
    createStereoPanner() {
      return new MockAudioNode();
    }
    createDynamicsCompressor() {
      const n = new MockAudioNode();
      n.threshold = { value: -12 };
      n.knee = { value: 10 };
      n.ratio = { value: 4 };
      n.attack = { value: 0.005 };
      n.release = { value: 0.1 };
      return n;
    }
    createConvolver() {
      return new MockAudioNode();
    }
    createBufferSource() {
      return new MockAudioNode();
    }
    createBuffer(ch, len, sr) {
      const chs = Array.from({ length: ch }, () => new Float32Array(len));
      return {
        sampleRate: sr,
        length: len,
        numberOfChannels: ch,
        getChannelData: (c) => chs[c],
      };
    }
  }

  const mockAdapter = {
    features: new Set([
      "float32-filterable",
      "rg11b10ufloat-renderable",
      "texture-compression-bc",
    ]),
    limits: {
      maxColorAttachmentBytesPerSample: 64,
      maxSampledTexturesPerShaderStage: 24,
      maxBufferSize: 1073741824,
      maxTextureDimension2D: 8192,
    },
    requestDevice: async () => createMockDevice(true),
  };

  const storage = new Map();
  const ctx = {
    location: { search: "?cap=1", href: "http://localhost:8000/?cap=1" },
    navigator: {
      webdriver: true,
      language: "es-ES",
      hardwareConcurrency: 8,
      gpu: {
        requestAdapter: async () => mockAdapter,
        getPreferredCanvasFormat: () => "bgra8unorm",
      },
    },
    innerWidth: 1280,
    innerHeight: 720,
    devicePixelRatio: 1,
    performance: { now: () => Date.now() },
    localStorage: {
      getItem: (k) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v)),
      removeItem: (k) => storage.delete(k),
    },
    document: {
      documentElement: { lang: "es" },
      body: makeDomElement("body"),
      getElementById: (id) => getEl(id),
      createElement: (tag) => makeDomElement(tag),
      querySelector: () => makeDomElement(),
      querySelectorAll: () => [],
      addEventListener() {},
      removeEventListener() {},
    },
    CSS: { supports: () => true },
    AudioContext: MockAudioContext,
    webkitAudioContext: MockAudioContext,
    GPUBuffer: MockGPUBuffer,
    GPUTexture: MockGPUTexture,
    GPUBufferUsage: {
      MAP_READ: 1,
      MAP_WRITE: 2,
      COPY_SRC: 4,
      COPY_DST: 8,
      INDEX: 16,
      VERTEX: 32,
      UNIFORM: 64,
      STORAGE: 128,
      INDIRECT: 256,
      QUERY_RESOLVE: 512,
    },
    GPUTextureUsage: {
      COPY_SRC: 1,
      COPY_DST: 2,
      TEXTURE_BINDING: 4,
      STORAGE_BINDING: 8,
      RENDER_ATTACHMENT: 16,
    },
    GPUShaderStage: { VERTEX: 1, FRAGMENT: 2, COMPUTE: 4 },
    GPUMapMode: { READ: 1, WRITE: 2 },
    URLSearchParams,
    Float32Array,
    Float64Array,
    Uint32Array,
    Uint16Array,
    Uint8Array,
    Int32Array,
    Int16Array,
    Int8Array,
    DataView,
    ArrayBuffer,
    Blob:
      typeof Blob !== "undefined"
        ? Blob
        : class MockBlob {
            constructor(parts) {
              this.parts = parts;
            }
          },
    TextDecoder,
    TextEncoder,
    Map,
    Set,
    WeakMap,
    Promise,
    Math,
    Number,
    String,
    Object,
    Array,
    JSON,
    RegExp,
    Error,
    TypeError,
    RangeError,
    fetch: diskFetch,
    createImageBitmap: async () => ({ width: 64, height: 64, close() {} }),
    requestAnimationFrame: () => 1,
    cancelAnimationFrame() {},
    addEventListener() {},
    removeEventListener() {},
    setTimeout: (fn) => {
      fn();
      return 1;
    },
    clearTimeout() {},
    atob: (b64) => Buffer.from(b64, "base64").toString("binary"),
    btoa: (bin) => Buffer.from(bin, "binary").toString("base64"),
    console: {
      log: () => {},
      info: () => {},
      warn: (...args) => warnings.push(args.map(String).join(" ")),
      error: (...args) => errors.push(args.map(String).join(" ")),
    },
  };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  ctx.self = ctx;
  ctx.CACHE_VERSION = "test_e2e";

  vm.createContext(ctx);

  // -------------------------------------------------------------------------
  // 3. Cargar la cadena exacta de scripts de index.html (salvo main.js auto-boot)
  // -------------------------------------------------------------------------
  const indexHtml = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const scriptRegex = /<script\s+src="([^"?]+)(?:\?[^"]*)?"\s*><\/script>/g;
  const scripts = [];
  let match;
  while ((match = scriptRegex.exec(indexHtml)) !== null) {
    scripts.push(match[1]);
  }
  assert(
    scripts.length >= 40,
    `Cadena de scripts extraída de index.html (${scripts.length} módulos)`,
  );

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

  // Construir también un coche AC texturizado (Aston Martin Vantage GT3 EVO) por la ruta exacta de boot.js (loadFromJSON -> build)
  const astonCar = await ctx.CarFactory.loadFromJSON(
    "models/cars/trr_gt3_aston_martin_vantage_gt3_evo.json",
  );
  await astonCar.build();
  astonCar.built = true;
  assert(
    astonCar.tris > 400000 && astonCar.set && astonCar.set.items.length > 10,
    `Coche AC texturizado (Aston Martin GT3 EVO) cargado vía loadFromJSON con TexturedMeshSet (${astonCar.set.items.length} lotes, ${astonCar.tris.toLocaleString()} tris)`,
  );

  // Construir escena 3D completa de Mónaco (.glb de 77 MB + 413 texturas DDS/PNG/JPG) + FX
  for (let i = 0; i < ctx.BUILD.length; i++) {
    await ctx.BUILD[i]();
  }
  if (typeof ctx.fxInit === "function") ctx.fxInit();
  await Promise.all(ctx.R.pending);

  assert(
    bcTexturesCreated >= 280,
    `Texturas DDS BC1/BC3 subidas por vía nativa GPU (${bcTexturesCreated} comprimidas)`,
  );
  assert(
    rgbaFallbackTexturesCreated >= 1,
    `Texturas no-BC/fallback decodificadas vía RGBA8 (${rgbaFallbackTexturesCreated} texturas)`,
  );
  assert(
    compiledShaders >= 20 && invalidShaders === 0,
    `Todos los shaders WGSL compilados sin errores (${compiledShaders} módulos, 0 inválidos)`,
  );

  // -------------------------------------------------------------------------
  // 5. Prueba explícita de fallback CPU DDS (G.hasBC = false) sobre DXT1 y DXT5 reales
  // -------------------------------------------------------------------------
  ctx.G.hasBC = false;
  await ctx.loadTrackGlbScene(activeTrack);
  ctx.G.hasBC = true;

  // -------------------------------------------------------------------------
  // 6. Sombras estáticas, Audio, HUD, Parrilla de 5 rivales y 4 reinicios consecutivos
  // -------------------------------------------------------------------------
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
    ctx.VEH.y < -10 && ctx.VEH.y > -20,
    `Elevación 3D real en parrilla del puerto de Mónaco (y=${ctx.VEH.y.toFixed(2)}m)`,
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

  drawStats.zeroIndexDraws = 0;
  drawStats.zeroVertexDraws = 0;
  drawStats.totalDrawIndexed = 0;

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
  assert(
    brakeLightActivated,
    "Barra trasera LED del Porsche activa intensidad de frenado (O.p0.x === 1) al pisar el freno",
  );
  assert(
    drawStats.zeroIndexDraws === 0 && drawStats.zeroVertexDraws === 0,
    `0 llamadas WebGPU drawIndexed(0)/draw(0) (total drawIndexed=${drawStats.totalDrawIndexed.toLocaleString()})`,
  );
  assert(
    drawStats.byPass.gbuf && drawStats.byPass.gbuf.indexed > 20000,
    `Pase G-Buffer renderizó geometría completa (${drawStats.byPass.gbuf.indexed.toLocaleString()} draws)`,
  );
  assert(
    drawStats.byPass.shadow0 && drawStats.byPass.shadow0.indexed > 10000,
    `Cascadas de sombras renderizaron geometría (${drawStats.byPass.shadow0.indexed.toLocaleString()} draws)`,
  );
  assert(
    drawStats.byPass.mirrorHdr && drawStats.byPass.mirrorHdr.indexed > 1000,
    `Espejo retrovisor digital renderizó pista y rivales (${drawStats.byPass.mirrorHdr.indexed.toLocaleString()} draws)`,
  );
  assert(
    errors.length === 0 && warnings.length === 0,
    `Consola completamente limpia: ${errors.length} errores, ${warnings.length} advertencias`,
  );

  if (errors.length > 0) console.error("  Errores capturados:", errors);
  if (warnings.length > 0)
    console.error("  Advertencias capturadas:", warnings);

  console.log(
    `  ${failed === 0 ? "✓" : "✗"} E2E Mónaco + ${activeCar.name} [${drawStats.totalDrawIndexed.toLocaleString()} draws | ${warnings.length} warnings | ${errors.length} errores]`,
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
