"use strict";
// ---- 20_renderer.js
// Núcleo del renderizador diferido (Deferred): recursos, uniforms de frame, familias de materiales y grafo de passes.
const RENDERER_CFG =
  (typeof window !== "undefined" && window.__CFG_ENGINE_RENDERER) ||
  (typeof require === "function"
    ? (() => {
        try {
          return require("../../config/engine/renderer.json");
        } catch {
          return {};
        }
      })()
    : {});
const _rCfg = RENDERER_CFG.renderer || {};
const SHADOW_RES = _rCfg.shadowRes ? _rCfg.shadowRes.value : 2048;
const SHADOW_S_RES = _rCfg.shadowStaticRes ? _rCfg.shadowStaticRes.value : 4096;
const ENV_RES = _rCfg.envRes ? _rCfg.envRes.value : 512;
const ENV_MIPS = _rCfg.envMips ? _rCfg.envMips.value : 7;
const SKY_W = _rCfg.skyW ? _rCfg.skyW.value : 4096;
const SKY_H = _rCfg.skyH ? _rCfg.skyH.value : 1024;
const VOL_DIST = _rCfg.volDist ? _rCfg.volDist.value : 220;
const SKY_EL0 = _rCfg.skyEl0 ? _rCfg.skyEl0.value : -0.14;
const SKY_ELR = PI / 2 - SKY_EL0;
const _SH_CFG =
  typeof ConfigLoader !== "undefined"
    ? ConfigLoader.get("__CFG_ENGINE_SHADERS", "../config/engine/shaders.json")
    : (typeof window !== "undefined" && /** @type {any} */ (window).__CFG_ENGINE_SHADERS) ||
      (typeof require === "function"
        ? (() => { try { return require("../../config/engine/shaders.json"); } catch { return {}; } })()
        : {});
function _shF(path, fb) {
  const v = typeof ConfigLoader !== "undefined" ? ConfigLoader.val(_SH_CFG, "shaders." + path, fb) : fb;
  const n = Number(v);
  const f = Number.isFinite(n) ? n : fb;
  const s = String(f);
  return s.includes(".") ? s : s + ".0";
}
const SH_DEFS = {
  SHADOW_RES: SHADOW_RES + ".0",
  ENV_MIPS: ENV_MIPS + ".0",
  ENV_MIP_K: ((ENV_RES * 2) / (PI * 1.5)).toFixed(2),
  VOL_DIST: VOL_DIST + ".0",
  SKY_EL0: SKY_EL0.toFixed(5),
  SKY_ELR: SKY_ELR.toFixed(5),
};
function syncShaderDefines() {
  SH_DEFS.EXP_KEY_DAY = _shF("exposure.targetKeyDay", 0.16);
  SH_DEFS.EXP_KEY_NIGHT = _shF("exposure.targetKeyNight", 0.048);
  SH_DEFS.EXP_BASE_GAIN = _shF("exposure.baseGain", 0.094);
  SH_DEFS.EXP_LAVG_MIN = _shF("exposure.lavgMin", 0.015);
  SH_DEFS.EXP_LAVG_MAX = _shF("exposure.lavgMax", 3.0);
  SH_DEFS.MIRROR_BOOST_DAY = _shF("mirror.exposureBoostDay", 1.05);
  SH_DEFS.MIRROR_BOOST_NIGHT = _shF("mirror.exposureBoostNight", 1.25);
  SH_DEFS.AGX_CONTRAST_POW = _shF("tonemap.agxContrastPow", 1.12);
  SH_DEFS.AGX_SATURATION = _shF("tonemap.agxSaturation", 1.32);
  SH_DEFS.BLOOM_MIX_DAY = _shF("tonemap.bloomMixDay", 0.055);
  SH_DEFS.BLOOM_MIX_NIGHT = _shF("tonemap.bloomMixNight", 0.085);
  SH_DEFS.VIG_DAY = _shF("tonemap.vignetteDay", 0.42);
  SH_DEFS.VIG_NIGHT = _shF("tonemap.vignetteNight", 0.5);
  SH_DEFS.AMB_BOOST = _shF("lighting.ambientBoost", 1.75);
  SH_DEFS.NIGHT_FLOOR_R = _shF("lighting.nightFloorR", 0.022);
  SH_DEFS.NIGHT_FLOOR_G = _shF("lighting.nightFloorG", 0.026);
  SH_DEFS.NIGHT_FLOOR_B = _shF("lighting.nightFloorB", 0.038);
  SH_DEFS.FOLIAGE_LIFT = _shF("foliage.albedoLift", 1.65);
  SH_DEFS.FOLIAGE_ROUGH = _shF("foliage.minRoughness", 0.94);
  SH_DEFS.FOLIAGE_SSS = _shF("foliage.sssStrength", 0.45);
  SH_DEFS.FOLIAGE_SPEC_ATT = _shF("foliage.specAttenScale", 1.9);
  SH_DEFS.FOLIAGE_ENV_ATT = _shF("foliage.envAttenScale", 1.95);
}
syncShaderDefines();
const KIND = { GBUF: 0, SHADOW: 1, CUBE: 2 };

// ---- struct Frame: lista de campos que genera WGSL y offsets de memoria ----
const FRAME_FIELDS = [
  ["viewProj", "m"],
  ["viewProjJ", "m"],
  ["prevViewProj", "m"],
  ["invViewProjJ", "m"],
  ["view", "m"],
  ["invView", "m"],
  ["projJ", "m"],
  ["invProjJ", "m"],
  ["shadowVP", "m4"],
  ["carInv", "m"],
  ["carMat", "m"],
  ["camPos", "v"],
  ["camFwd", "v"],
  ["sunDir", "v"],
  ["sunCol", "v"],
  ["screen", "v"],
  ["jitter", "v"],
  ["misc", "v"],
  ["wind", "v"],
  ["fog", "v"],
  ["fogCol", "v"],
  ["shadowP", "v"],
  ["shadowSplit", "v"],
  ["car", "v"],
  ["car2", "v"],
  ["post", "v"],
  ["wm", "v"],
  ["sunScr", "v"],
  ["sh", "v9"],
  ["lamp0", "v"],
  ["lamp1", "v"],
  ["lamp2", "v"],
  ["lamp3", "v"],
  ["lamp4", "v"],
  ["lamp5", "v"],
  ["lamp6", "v"],
  ["lamp7", "v"],
];
const FR = { o: {}, data: null, size: 0 };
(function () {
  let off = 0,
    w = "struct Frame {\n";
  for (const [n, t] of FRAME_FIELDS) {
    FR.o[n] = off;
    if (t === "m") {
      w += `  ${n}: mat4x4f,\n`;
      off += 16;
    } else if (t === "m4") {
      w += `  ${n}: array<mat4x4f, 4>,\n`;
      off += 64;
    } else if (t === "v") {
      w += `  ${n}: vec4f,\n`;
      off += 4;
    } else if (t === "v9") {
      w += `  ${n}: array<vec4f, 9>,\n`;
      off += 36;
    }
  }
  WGSL.frame = w + "}\n";
  FR.size = off * 4;
  FR.data = new Float32Array(off);
})();
const frSet4 = (n, a, b, c, d) => {
  const o = FR.o[n],
    f = FR.data;
  f[o] = a;
  f[o + 1] = b;
  f[o + 2] = c;
  f[o + 3] = d;
};
const frMat = (n, m, idx) => FR.data.set(m, FR.o[n] + (idx || 0) * 16);

// ---- Reflexión de bind groups a partir de WGSL (layouts explícitos; bindings no usados no rompen compatibilidad) ----
const _bglCache = {};
function reflectBGLs(code) {
  const groups = [];
  const re =
    /@group\((\d+)\)\s*@binding\((\d+)\)\s*var(<uniform>)?\s+(\w+)\s*:\s*([\w<>, ]+);(.*)/g;
  let m;
  while ((m = re.exec(code))) {
    const g = +m[1],
      b = +m[2],
      ty = m[5].trim(),
      e = { binding: b, visibility: 3 };
    if (m[3])
      e.buffer = { type: "uniform", hasDynamicOffset: /@dyn/.test(m[6]) };
    else if (ty === "sampler") e.sampler = { type: "filtering" };
    else if (ty === "sampler_comparison") e.sampler = { type: "comparison" };
    else {
      const t = {};
      e.texture = t;
      t.sampleType = ty.includes("depth")
        ? "depth"
        : ty.includes("<u32>")
          ? "uint"
          : "float";
      t.viewDimension = ty.includes("cube")
        ? "cube"
        : ty.includes("_3d")
          ? "3d"
          : ty.includes("2d_array")
            ? "2d-array"
            : "2d";
    }
    (groups[g] = groups[g] || []).push(e);
  }
  const out = [];
  for (let g = 0; g < groups.length; g++) {
    const en = groups[g] || [];
    en.sort((a, b) => a.binding - b.binding);
    const key = JSON.stringify(en);
    out.push(
      _bglCache[key] ||
        (_bglCache[key] = G.dev.createBindGroupLayout({ entries: en })),
    );
  }
  return out;
}
// Pipeline de pantalla completa con layout reflejado
function mkPost(name, defs, targets, extra) {
  defs = Object.assign({}, SH_DEFS, defs || {});
  const code = wgslPP(name, defs),
    mod = mkShader(name, defs),
    bgls = reflectBGLs(code);
  const pipe = G.dev.createRenderPipeline(
    Object.assign(
      {
        label: name,
        layout: G.dev.createPipelineLayout({ bindGroupLayouts: bgls }),
        vertex: { module: mod, entryPoint: "vs" },
        fragment: {
          module: mod,
          entryPoint: "fs",
          targets: targets.map((t) =>
            typeof t === "string" ? { format: t } : t,
          ),
        },
      },
      extra || {},
    ),
  );
  pipe.bgls = bgls;
  return pipe;
}
const bgOf = (pipe, g, res) =>
  G.dev.createBindGroup({
    layout: pipe.bgls[g],
    entries: res.map((r, i) => ({
      binding: i,
      resource: r instanceof GPUBuffer ? { buffer: r } : r,
    })),
  });

const R = {
  drawables: [],
  transparents: [],
  families: {},
  frameIdx: 0,
  ready: false,
  objData: new Float32Array(256 * 64),
  objCount: 1,
  passData: new Float32Array(16 * 64),
  ctx: {
    kind: 0,
    planes: new Float32Array(24),
    nPlanes: 4,
    cx: 0,
    cy: 0,
    cz: 0,
    cascade: 0,
    lod: 1,
  },
  dyn1: new Uint32Array(1),
  dyn2: new Uint32Array(1),
  cam: {
    view: m4(),
    proj: m4(),
    projJ: m4(),
    vp: m4(),
    vpJ: m4(),
    prevVp: m4(),
    inv: m4(),
    tmp: m4(),
    pos: new Float32Array(3),
    fwd: new Float32Array(3),
    fovy: 1,
    near: 0.1,
    first: true,
  },
  sun: new Float32Array([-0.83, 0.26, -0.5]),
  sunCol: new Float32Array([1, 0.7, 0.4]),
  casc: {
    vp: [m4(), m4(), m4(), m4()],
    splits: [12, 40, 130],
    texel: new Float32Array(4),
    view: m4(),
    tmp: m4(),
    focusOn: false,
    focus: new Float32Array(3),
  },
  cube: {
    pos: new Float32Array(3),
    cur: new Float32Array(3),
    face: 0,
    vp: m4(),
    view: m4(),
    proj: m4(),
  },
  mirror: {
    eye: new Float32Array([0, 1.5, 0]),
    target: new Float32Array([0, 1.4, -20]),
    up: new Float32Array([0, 1, 0]),
    view: m4(),
    proj: m4(),
    vp: m4(),
    invVp: m4(),
    active: true,
  },
  wind: new Float32Array([0.8, 0.6, 1.0]), // Dirección (x,z) y fuerza del viento; F.wind.w = tiempo, F.misc.x = dt
  fog: new Float32Array([0.0008, 1 / 55, 0, 0.05]),
  fogCol: new Float32Array([0, 0, 0, 1.0]),
  exposure: 1,
  debug: 0,
  noJitter: false,
  timing: null,
  pending: [],
  playerSlotBody: -1,
  playerSlotWheels: null,
  isPlayerSlot(slot) {
    if (slot <= 0) return false;
    if (slot === this.playerSlotBody) return true;
    if (this.playerSlotWheels) {
      const w = this.playerSlotWheels;
      if (slot === w[0] || slot === w[1] || slot === w[2] || slot === w[3])
        return true;
    }
    return false;
  },
};

// Slots de uniform de objeto (256 bytes cada uno: model, prevModel, 4 vec4 de parámetros). Slot 0 = identidad.
// Las vistas se crean una sola vez por slot: objModel/objPrev/objParams no generan asignaciones de memoria.
const _objViews = [];
function _objMk(i) {
  _objViews[i] = [
    R.objData.subarray(i * 64, i * 64 + 16),
    R.objData.subarray(i * 64 + 16, i * 64 + 32),
    R.objData.subarray(i * 64 + 32, i * 64 + 48),
  ];
  m4ident(_objViews[i][0]);
  m4ident(_objViews[i][1]);
}
_objMk(0);
function objSlot() {
  const i = R.objCount++;
  if (i >= 256) throw new Error("Slots de objeto agotados");
  _objMk(i);
  return i;
}
const objModel = (i) => _objViews[i][0];
const objPrev = (i) => _objViews[i][1];
const objParams = (i) => _objViews[i][2];

// ---- Familias de materiales ----
// def: { src: nombre del wgsl (define VIn, vert(), surf() y opcionalmente surfAlpha()), buffers: [layouts de vértice], alpha, cull, defs, noCube, noShadow, topology }
function mkFamily(name, def) {
  const fam = { name, def, pipe: [null, null, null], bgl3: null };
  const kinds = [
    ["PASS_GBUF", 0],
    ["PASS_SHADOW", 1],
    ["PASS_CUBE", 2],
  ];
  for (const [kdef, k] of kinds) {
    if (
      (k === 1 && def.noShadow) ||
      (k === 2 && def.noCube && !name.startsWith("car_"))
    )
      continue;
    const defs = Object.assign({}, SH_DEFS, def.defs || {});
    defs[kdef] = "";
    if (def.alpha) defs.ALPHA = "";
    WGSL["__fam_" + name] =
      `#include common\n#include gbuf\n#include ${def.src}\n#include entry\n`;
    const code = wgslPP("__fam_" + name, defs),
      mod = mkShader("__fam_" + name, defs),
      bgls = reflectBGLs(code);
    bgls[0] = R.bgl0;
    if (bgls[1]) bgls[1] = k === 2 && R.bgl1Cube ? R.bgl1Cube : R.bgl1;
    bgls[2] = R.bgl2;
    if (bgls[3]) {
      if (!fam.bgl3) fam.bgl3 = bgls[3];
      bgls[3] = fam.bgl3;
    }
    const d = {
      label: name + kdef,
      layout: G.dev.createPipelineLayout({ bindGroupLayouts: bgls }),
      vertex: {
        module: mod,
        entryPoint: "vs",
        buffers: def.buffers || [VLAYOUT],
      },
      primitive: {
        topology: def.topology || "triangle-list",
        cullMode: def.cull || "back",
        frontFace: "ccw",
      },
    };
    if (k === 0) {
      d.fragment = {
        module: mod,
        entryPoint: "fs",
        targets: [
          { format: "rgba8unorm-srgb" },
          { format: "rgba16float" },
          { format: "rgba8unorm" },
          { format: "rg16float" },
        ],
      };
      d.depthStencil = {
        format: "depth32float",
        depthWriteEnabled: true,
        depthCompare: "greater",
      };
    } else if (k === 1) {
      if (def.alpha)
        d.fragment = { module: mod, entryPoint: "fs", targets: [] };
      d.depthStencil = {
        format: "depth32float",
        depthWriteEnabled: true,
        depthCompare: "less",
        depthBias: def.shadowBias === undefined ? 2 : def.shadowBias,
        depthBiasSlopeScale:
          def.shadowSlope === undefined ? 2.0 : def.shadowSlope,
      };
      d.primitive.cullMode = def.shadowCull || def.cull || "back";
      if (G.dev.features.has("depth-clip-control"))
        d.primitive.unclippedDepth = true;
    } else {
      d.fragment = {
        module: mod,
        entryPoint: "fs",
        targets: [{ format: "rgba16float" }],
      };
      d.depthStencil = {
        format: "depth32float",
        depthWriteEnabled: true,
        depthCompare: "less",
      };
      d.primitive.frontFace = "cw"; // Caras del cubemap renderizadas invertidas en Y
    }
    R.pending.push(
      G.dev.createRenderPipelineAsync(d).then((p) => {
        fam.pipe[k] = p;
      }),
    );
  }
  R.families[name] = fam;
  return fam;
}
// Conjunto de mallas estáticas/dinámicas de una familia con vértice estándar. item: {mesh, slot, flags}
// flags: 1 = principal, 2 = sombra, 4 = cubo. maxDist: distancia máxima (sombra/cubo usan 0.6x)
class MeshSet {
  constructor(fam) {
    this.fam = fam;
    this.items = [];
  }
  add(mesh, slot, flags, maxDist) {
    const b = mesh.bounds;
    const it = {
      vb: mesh.vb,
      ib: mesh.ib,
      count: mesh.count,
      slot: slot || 0,
      flags: flags === undefined ? 7 : flags,
      cx: b.c[0],
      cy: b.c[1],
      cz: b.c[2],
      r: b.r,
      maxDist: maxDist || 1e9,
      wc: new Float32Array(3),
      on: true,
    };
    this.items.push(it);
    return it;
  }
  draw(pass, ctx) {
    const pipe = this.fam.pipe[ctx.kind];
    if (!pipe) return;
    const bit = 1 << ctx.kind;
    let set = false;
    for (let i = 0; i < this.items.length; i++) {
      const it = this.items[i];
      if (!it.on || !it.count) continue;
      if (ctx.isMirror) {
        if (!(it.flags & 1)) continue;
        if (R.isPlayerSlot && R.isPlayerSlot(it.slot)) continue;
        if (it.r < 0.75 && it.maxDist < 1e8) continue;
      } else {
        if (!(it.flags & bit)) continue;
      }
      const m = R.objData,
        o = it.slot * 64;
      const x = m[o] * it.cx + m[o + 4] * it.cy + m[o + 8] * it.cz + m[o + 12],
        y = m[o + 1] * it.cx + m[o + 5] * it.cy + m[o + 9] * it.cz + m[o + 13],
        z = m[o + 2] * it.cx + m[o + 6] * it.cy + m[o + 10] * it.cz + m[o + 14];
      const pl = ctx.planes,
        np = ctx.nPlanes,
        rr = it.r;
      let vis = true; // Test esfera × planos integrado (sin paso de números por argumento)
      for (let k = 0; k < np; k++)
        if (
          pl[k * 4] * x +
            pl[k * 4 + 1] * y +
            pl[k * 4 + 2] * z +
            pl[k * 4 + 3] <
          -rr
        ) {
          vis = false;
          break;
        }
      if (!vis) continue;
      const dx = x - ctx.cx,
        dy = y - ctx.cy,
        dz = z - ctx.cz,
        effMax = ctx.isMirror ? Math.min(it.maxDist, 180) : it.maxDist,
        md = effMax + it.r;
      if (dx * dx + dy * dy + dz * dz > md * md) continue;
      if (!set) {
        pass.setPipeline(pipe);
        set = true;
      }
      R.dyn2[0] = it.slot * 256;
      pass.setBindGroup(2, R.objBG, R.dyn2, 0, 1);
      pass.setVertexBuffer(0, it.vb);
      pass.setIndexBuffer(it.ib, "uint32");
      pass.drawIndexed(it.count);
    }
  }
}
