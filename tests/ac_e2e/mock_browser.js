"use strict";

const fs = require("fs");
const path = require("path");
const { createMockWebGPU } = require("./mock_webgpu");

function createMockBrowserContext(root) {
  const warnings = [];
  const errors = [];
  const { createMockDevice, MockGPUBuffer, MockGPUTexture, drawStats, metrics } =
    createMockWebGPU(errors);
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

  return { ctx, warnings, errors, gpuStats: { drawStats, metrics }, makeDomElement };
}

module.exports = { createMockBrowserContext };
