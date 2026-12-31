"use strict";
// Cubemap de entorno, retrovisor y ejecución del frame principal
// Caras del cubemap: direcciones (objetivo, arriba) según convención WebGPU/D3D
const CUBE_DIRS = new Float32Array([
  1, 0, 0, 0, -1, 0, -1, 0, 0, 0, -1, 0, 0, 1, 0, 0, 0, 1, 0, -1, 0, 0, 0, -1,
  0, 0, 1, 0, -1, 0, 0, 0, -1, 0, -1, 0,
]);
function cubeSetup(f) {
  const c = R.cube,
    d = CUBE_DIRS,
    v = _sv,
    x = c.cur[0],
    y = c.cur[1],
    z = c.cur[2],
    o = f * 6;
  v[0] = x;
  v[1] = y;
  v[2] = z;
  v[3] = x + d[o];
  v[4] = y + d[o + 1];
  v[5] = z + d[o + 2];
  v[6] = d[o + 3];
  v[7] = d[o + 4];
  v[8] = d[o + 5];
  m4lookAtV(c.view, v);
  // Perspectiva 90°, near/far desde config/engine/mirror.json, invertida en Y
  const _mCfg =
    typeof ConfigLoader !== "undefined"
      ? ConfigLoader.get("__CFG_ENGINE_MIRROR", "../config/engine/mirror.json")
      : (typeof window !== "undefined" && /** @type {any} */ (window).__CFG_ENGINE_MIRROR) || {};
  const p = c.proj,
    n = typeof ConfigLoader !== "undefined" ? ConfigLoader.val(_mCfg, "cubemap.nearM", 0.3) : 0.3,
    fa = typeof ConfigLoader !== "undefined" ? ConfigLoader.val(_mCfg, "cubemap.farM", 4000) : 4000;
  p.fill(0);
  p[0] = 1;
  p[5] = -1;
  p[10] = fa / (n - fa);
  p[11] = -1;
  p[14] = (n * fa) / (n - fa);
  m4mul(c.vp, p, c.view);
}
function mirrorSetup() {
  const m = R.mirror;
  if (!m || !m.active) return;
  const _mCfg =
    typeof ConfigLoader !== "undefined"
      ? ConfigLoader.get("__CFG_ENGINE_MIRROR", "../config/engine/mirror.json")
      : (typeof window !== "undefined" && /** @type {any} */ (window).__CFG_ENGINE_MIRROR) || {};
  m4lookAt(
    m.view,
    m.eye[0],
    m.eye[1],
    m.eye[2],
    m.target[0],
    m.target[1],
    m.target[2],
    m.up[0],
    m.up[1],
    m.up[2],
  );
  const p = m.proj,
    n = typeof ConfigLoader !== "undefined" ? ConfigLoader.val(_mCfg, "mirror.nearM", 0.3) : 0.3,
    fa = typeof ConfigLoader !== "undefined" ? ConfigLoader.val(_mCfg, "mirror.farM", 900) : 900,
    fov = typeof ConfigLoader !== "undefined" ? ConfigLoader.val(_mCfg, "mirror.fovRad", 0.36) : 0.36,
    aspect = typeof ConfigLoader !== "undefined" ? ConfigLoader.val(_mCfg, "mirror.aspectRatio", 6.3) : 6.3,
    fl = 1 / Math.tan(fov / 2);
  p.fill(0);
  p[0] = fl / aspect; // Proyección positiva (preserva frustum y winding; el reflejo horizontal se aplica en el blit)
  p[5] = fl;
  p[10] = fa / (n - fa);
  p[11] = -1;
  p[14] = (n * fa) / (n - fa);
  m4mul(m.vp, p, m.view);
  setPass(13, m.vp, m.eye);
  m4inv(m.invVp, m.vp);
  R.passData.set(m.invVp, 14 * 64);
}

// ---- Render loop por frame ----
// Los únicos objetos creados por frame son los exigidos por WebGPU (command encoder, passes,
// command buffer y textura/vista del canvas); aislados para garantizar cero asignaciones en el resto.
function apiEncoder() {
  return G.dev.createCommandEncoder();
}
function apiPass(enc, desc) {
  return enc.beginRenderPass(desc);
}
function apiFinish(enc) {
  return enc.finish();
}
function apiCanvasView() {
  return G.ctx.getCurrentTexture().createView();
}
function shadowCascadeDue(cascade, frameIdx, largeGrid) {
  if (cascade === 0) return true;
  const phase = frameIdx & (largeGrid ? 3 : 1);
  return phase === (cascade - 1) * (largeGrid ? 2 : 1);
}
function renderFrame() {
  const dev = G.dev,
    c = R.cam,
    D = R.pd;
  const rivalCount =
    typeof gridManagerInstance !== "undefined" && gridManagerInstance
      ? gridManagerInstance.rivals.length
      : 0;
  const largeGrid = rivalCount >= 16;
  frameUniforms();
  for (let i = 0; i < 3; i++) {
    if (shadowCascadeDue(i, R.frameIdx, largeGrid)) {
      cascadeSetup(i);
      setPass(1 + i, R.casc.vp[i], c.pos);
    }
  }
  setPass(0, c.vpJ, c.pos);
  const cubeInterval = largeGrid ? 3 : 1;
  const updateCube = R.frameIdx % cubeInterval === 0;
  const face = Math.floor(R.frameIdx / cubeInterval) % 6;
  if (updateCube) {
    R.cube.cur.set(R.cube.pos);
    cubeSetup(face);
    setPass(5 + face, R.cube.vp, R.cube.cur);
    m4inv(R.cube.view, R.cube.vp);
    R.passData.set(R.cube.view, 11 * 64);
  }
  const needRearScreen =
    typeof GS !== "undefined" &&
    GS.cam === 3 &&
    typeof GAME !== "undefined" &&
    GAME.centerScreenMode === "rear";
  const doMirrorRender =
    !!(R.mirror && (R.mirror.active || needRearScreen)) &&
    (!!R.mirrorCtx || needRearScreen) &&
    (!largeGrid || R.frameIdx % 2 === 0);
  if (doMirrorRender) mirrorSetup();
  dev.queue.writeBuffer(R.frameBuf, 0, FR.data);
  dev.queue.writeBuffer(R.passBuf, 0, R.passData, 0, 15 * 64);
  dev.queue.writeBuffer(R.objBuf, 0, R.objData, 0, R.objCount * 64);
  for (let i = 0; i < R.preFrame.length; i++) R.preFrame[i]();
  const enc = apiEncoder();
  // La cascada cercana se actualiza siempre; en parrillas grandes las lejanas cada cuatro frames.
  for (let i = 0; i < 3; i++) {
    if (!shadowCascadeDue(i, R.frameIdx, largeGrid)) continue;
    const p = apiPass(enc, D.shadow[i]);
    drawAll(
      p,
      ctxFrom(KIND.SHADOW, R.casc.vp[i], 6, c.pos, i),
      1 + i,
      R.passBG,
    );
    p.end();
  }
  // Pase del espejo retrovisor digital (escena HDR adelantada; salida tras calcular auto-exposición)
  if (doMirrorRender) {
    const pm = apiPass(enc, D.mirrorHdr);
    cubeSky(pm, 14);
    drawAll(
      pm,
      ctxFrom(KIND.CUBE, R.mirror.vp, 5, R.mirror.eye, 0, true),
      13,
      R.passBGCube,
    );
    pm.end();
  }
  // En parrillas grandes se actualiza una cara cada tres frames para reducir trabajo de GPU.
  if (updateCube) {
    const f = face;
    const p = apiPass(enc, D.cube[f]);
    cubeSky(p, 11);
    drawAll(
      p,
      ctxFrom(KIND.CUBE, R.cube.vp, 6, R.cube.cur, 0),
      5 + f,
      R.passBGCube,
    );
    p.end();
    envMips(enc, f);
  }
  // Pase G-buffer
  {
    const p = apiPass(enc, D.gbuf);
    drawAll(p, ctxFrom(KIND.GBUF, c.vpJ, 5, c.pos, 0), 0, R.passBG);
    p.end();
  }
  postFrame(enc);
  if (doMirrorRender && R.mirrorCtx && R.mirror.active) {
    D.mirrorOut.colorAttachments[0].view = R.mirrorCtx
      .getCurrentTexture()
      .createView();
    fsPass(enc, D.mirrorOut, R.post.mirror, R.mirrorBG[R.frameIdx & 1]);
  }
  perfResolve(enc);
  R.submitArr[0] = apiFinish(enc);
  dev.queue.submit(R.submitArr);
  perfAfterSubmit();
  R.frameIdx++;
}
R.preFrame = [];
// Renderiza el mapa de sombras estático del mundo (una sola vez tras generar mallas estáticas)
function renderStaticShadow() {
  const ctr = new Float32Array([TRK.cx, 0, TRK.cz]);
  staticShadowSetup();
  setPass(4, R.casc.vp[3], ctr);
  G.dev.queue.writeBuffer(R.frameBuf, 0, FR.data);
  G.dev.queue.writeBuffer(R.passBuf, 0, R.passData, 0, 12 * 64);
  G.dev.queue.writeBuffer(R.objBuf, 0, R.objData, 0, R.objCount * 64);
  const enc = G.dev.createCommandEncoder();
  const p = enc.beginRenderPass(R.pd.shadowS);
  drawAll(p, ctxFrom(KIND.SHADOW, R.casc.vp[3], 4, ctr, 3), 4, R.passBG);
  p.end();
  G.dev.queue.submit([enc.finish()]);
}
