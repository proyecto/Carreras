"use strict";
// Inicialización de recursos GPU, G-buffer, sombras, cubemap y retrovisor
function rendererInit() {
  if (typeof syncShaderDefines === "function") syncShaderDefines();
  const dev = G.dev,
    W = G.W,
    H = G.H,
    hw = W >> 1,
    hh = H >> 1;
  R.sLin = dev.createSampler({
    minFilter: "linear",
    magFilter: "linear",
    mipmapFilter: "linear",
    addressModeU: "repeat",
    addressModeV: "repeat",
    addressModeW: "repeat",
    maxAnisotropy: 8,
  });
  R.sClamp = dev.createSampler({
    minFilter: "linear",
    magFilter: "linear",
    mipmapFilter: "linear",
    addressModeU: "clamp-to-edge",
    addressModeV: "clamp-to-edge",
  });
  R.sSky = dev.createSampler({
    minFilter: "linear",
    magFilter: "linear",
    addressModeU: "repeat",
    addressModeV: "clamp-to-edge",
  });
  R.sCmp = dev.createSampler({
    compare: "less-equal",
    minFilter: "linear",
    magFilter: "linear",
  });
  R.sNear = dev.createSampler({});
  R.frameBuf = mkBuf(FR.size, BU.U);
  R.objBuf = mkBuf(256 * 256, BU.U);
  R.passBuf = mkBuf(16 * 256, BU.U);
  // Render targets
  const T = (R.tex = {});
  T.gA = mkTex(W, H, "rgba8unorm-srgb");
  T.gB = mkTex(W, H, "rgba16float");
  T.gC = mkTex(W, H, "rgba8unorm");
  T.gV = mkTex(W, H, "rg16float");
  T.depth = mkTex(W, H, "depth32float");
  T.hdr = mkTex(W, H, "rgba16float");
  T.hist = [mkTex(W, H, "rgba16float"), mkTex(W, H, "rgba16float")];
  T.vel = mkTex(W, H, "rg16float");
  T.mb = mkTex(W, H, "rgba16float");
  T.half = [
    mkTex(hw, hh, "rgba16float"),
    mkTex(hw, hh, "rgba16float"),
    mkTex(hw, hh, "rgba16float"),
  ];
  T.shadow = dev.createTexture({
    size: [SHADOW_RES, SHADOW_RES, 3],
    format: "depth32float",
    usage: TU.RT | TU.TB,
  });
  T.shadowS = mkTex(SHADOW_S_RES, SHADOW_S_RES, "depth32float");
  T.env = dev.createTexture({
    size: [ENV_RES, ENV_RES, 6],
    format: "rgba16float",
    usage: TU.RT | TU.TB | TU.CS,
    mipLevelCount: ENV_MIPS + 1,
  });
  T.envDepth = mkTex(ENV_RES, ENV_RES, "depth32float");
  T.sky = mkTex(SKY_W, SKY_H, "rgba16float");
  T.noise = mkTex(512, 512, "rgba8unorm", TU.RT | TU.TB, { mipLevelCount: 10 });
  T.noise3 = dev.createTexture({
    size: [64, 64, 64],
    dimension: "3d",
    format: "rgba8unorm",
    usage: TU.RT | TU.TB,
  });
  // Espejo retrovisor digital (config/engine/mirror.json)
  const _mCfg =
    typeof ConfigLoader !== "undefined"
      ? ConfigLoader.get("__CFG_ENGINE_MIRROR", "../config/engine/mirror.json")
      : (typeof window !== "undefined" && /** @type {any} */ (window).__CFG_ENGINE_MIRROR) || {};
  const mW = typeof ConfigLoader !== "undefined" ? ConfigLoader.val(_mCfg, "mirror.widthPx", 630) : 630;
  const mH = typeof ConfigLoader !== "undefined" ? ConfigLoader.val(_mCfg, "mirror.heightPx", 100) : 100;
  const cvsM =
    typeof document !== "undefined" ? document.getElementById("hmirror") : null;
  if (cvsM && cvsM.getContext) {
    cvsM.width = mW;
    cvsM.height = mH;
    try {
      R.mirrorCtx = cvsM.getContext("webgpu");
      if (R.mirrorCtx)
        R.mirrorCtx.configure({
          device: dev,
          format: G.fmt,
          alphaMode: "opaque",
        });
    } catch (e) {
      R.mirrorCtx = null;
    }
  }
  T.mirrorHdr = mkTex(mW, mH, "rgba16float");
  T.mirrorDepth = mkTex(mW, mH, "depth32float");
  const V = (R.view = {});
  for (const k of [
    "gA",
    "gB",
    "gC",
    "gV",
    "depth",
    "hdr",
    "vel",
    "mb",
    "shadowS",
    "sky",
    "noise",
    "envDepth",
    "mirrorHdr",
    "mirrorDepth",
  ])
    V[k] = T[k].createView();
  V.hist = T.hist.map((t) => t.createView());
  V.half = T.half.map((t) => t.createView());
  V.shadow = T.shadow.createView({ dimension: "2d-array" });
  V.shadowL = [0, 1, 2].map((i) =>
    T.shadow.createView({
      dimension: "2d",
      baseArrayLayer: i,
      arrayLayerCount: 1,
    }),
  );
  V.env = T.env.createView({ dimension: "cube" });
  V.noise3 = T.noise3.createView({ dimension: "3d" });
  V.envFace = [];
  for (let f = 0; f < 6; f++) {
    V.envFace[f] = [];
    for (let m = 0; m <= ENV_MIPS; m++)
      V.envFace[f][m] = T.env.createView({
        dimension: "2d",
        baseArrayLayer: f,
        arrayLayerCount: 1,
        baseMipLevel: m,
        mipLevelCount: 1,
      });
  }
  V.envMip = [];
  for (let m = 0; m <= ENV_MIPS; m++)
    V.envMip[m] = T.env.createView({
      dimension: "cube",
      baseMipLevel: m,
      mipLevelCount: 1,
    });
  // Bind groups globales de familias (layouts explícitos equivalentes a los reflejados)
  const famCode = wgslPP("__probe", SH_DEFS),
    bg = reflectBGLs(famCode);
  R.bgl0 = bg[0];
  R.bgl1 = bg[1];
  R.bgl2 = bg[2];
  if (typeof TRK === "undefined") {
    globalThis.TRK = {
      cx: 0,
      cz: 0,
      L: 1000,
      N: 0,
      hw: 7,
      ds: 5,
      startS: 0,
      sectors: [1 / 3, 2 / 3],
      startD: 0,
      barL: [8],
      barR: [8],
      k: [0],
      bank: [0],
      slope: [0],
      x: [0],
      z: [0],
      y: [0],
      tx: [0],
      tz: [1],
      stand: { s0: -75, s1: 75, d0: -15.5, d1: -36 },
      pit: { s0: -100, s1: 190, wallD: 7.6 },
    };
  }
  if (typeof trackPos === "undefined") {
    globalThis.trackPos = (s, d, out) => {
      out[0] = d || 0;
      out[1] = 0;
      out[2] = s || 0;
      out[3] = 0;
      out[4] = 1;
      return out;
    };
  }
  if (typeof trackLocateQ === "undefined") {
    globalThis.trackLocateQ = (hint, q) => {
      if (q) {
        q[2] = q[1] || 0;
        q[3] = q[0] || 0;
        q[4] = 0;
        q[5] = 0;
      }
    };
  }
  if (typeof hfAtQ === "undefined") {
    globalThis.hfAtQ = (out) => {
      if (out) {
        out[6] = 0;
        out[7] = 0;
        out[8] = 0;
      }
    };
  }
  if (typeof zoneAtQ === "undefined") {
    globalThis.zoneAtQ = () => 0;
  }
  if (typeof ZONE === "undefined") {
    globalThis.ZONE = { ASPHALT: 0, KERB: 1, GRASS: 2, GRAVEL: 3, ROUGH: 4 };
  }
  if (typeof APRON === "undefined") globalThis.APRON = 2.6;
  if (typeof KERB_W === "undefined") globalThis.KERB_W = 1.3;
  if (typeof WM === "undefined") {
    globalThis.WM = {
      x0: -500,
      z0: -500,
      sx: 1000,
      sz: 1000,
      height: mkTex(1, 1, "r32float", TU.TB | TU.CD),
      zone: mkTex(1, 1, "rgba8unorm", TU.TB | TU.CD),
    };
  }
  R.globBG = dev.createBindGroup({
    layout: bg[0],
    entries: [
      { binding: 0, resource: { buffer: R.frameBuf } },
      { binding: 1, resource: R.sLin },
      { binding: 2, resource: R.sClamp },
      { binding: 3, resource: V.noise },
      { binding: 4, resource: V.noise3 },
      { binding: 5, resource: WM.height.createView() },
      { binding: 6, resource: WM.zone.createView() },
    ],
  });
  R.passBG = dev.createBindGroup({
    layout: bg[1],
    entries: [{ binding: 0, resource: { buffer: R.passBuf, size: 96 } }],
  });
  R.objBG = dev.createBindGroup({
    layout: bg[2],
    entries: [{ binding: 0, resource: { buffer: R.objBuf, size: 192 } }],
  });
  const cubeCode = wgslPP("__probe", Object.assign({ PASS_CUBE: "" }, SH_DEFS)),
    cbg = reflectBGLs(cubeCode);
  R.bgl1Cube = cbg[1];
  R.passBGCube = dev.createBindGroup({
    layout: R.bgl1Cube,
    entries: [
      { binding: 0, resource: { buffer: R.passBuf, size: 96 } },
      { binding: 1, resource: V.shadowS },
      { binding: 2, resource: R.sCmp },
    ],
  });
  // Descriptores de render pass
  const D = (R.pd = {});
  D.gbuf = mkPassDesc(4, "clear", true, "gbuf");
  D.gbuf.colorAttachments[0].view = V.gA;
  D.gbuf.colorAttachments[1].view = V.gB;
  D.gbuf.colorAttachments[2].view = V.gC;
  D.gbuf.colorAttachments[3].view = V.gV;
  D.gbuf.depthStencilAttachment.view = V.depth;
  D.shadow = [0, 1, 2].map((i) => {
    const d = mkPassDesc(0, "clear1", true, "shadow" + i);
    d.depthStencilAttachment.view = V.shadowL[i];
    return d;
  });
  D.shadowS = mkPassDesc(0, "clear1", true, "shadowS");
  D.shadowS.depthStencilAttachment.view = V.shadowS;
  D.cube = [0, 1, 2, 3, 4, 5].map((f) => {
    const d = mkPassDesc(1, "clear1", true, "cube" + f);
    d.colorAttachments[0].view = V.envFace[f][0];
    d.depthStencilAttachment.view = V.envDepth;
    return d;
  });
  D.mirrorHdr = mkPassDesc(1, "clear1", true, "mirrorHdr");
  D.mirrorHdr.colorAttachments[0].view = V.mirrorHdr;
  D.mirrorHdr.depthStencilAttachment.view = V.mirrorDepth;
  D.mirrorOut = mkPassDesc(1, null, false, "mirrorOut");
  D.light = mkPassDesc(1, null, false, "light");
  D.light.colorAttachments[0].view = V.hdr;
  D.trans = mkPassDesc(1, "ro", false, "trans");
  D.trans.colorAttachments[0].view = V.hdr;
  D.trans.depthStencilAttachment.view = V.depth;
  D.decal = mkPassDesc(3, "ro", false, "decal");
  D.decal.colorAttachments[0].view = V.gA;
  D.decal.colorAttachments[1].view = V.gB;
  D.decal.colorAttachments[2].view = V.gC;
  D.decal.depthStencilAttachment.view = V.depth;
  postInit();
  R.mirrorBG =
    R.post && R.post.mirror && V.ex
      ? [0, 1].map((i) =>
          bgOf(R.post.mirror, 0, [R.frameBuf, V.mirrorHdr, V.ex[i], R.sClamp]),
        )
      : null;
  R.submitArr = [null];
}
WGSL.__probe =
  "#include common\n#include gbuf\n#include mesh_vert\n#ifdef PASS_CUBE\n#include cube_light\n#endif\n";
