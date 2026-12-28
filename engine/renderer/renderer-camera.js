"use strict";
// Cámara, uniforms de frame, cascadas de sombra y gestión de pases
// ---- Cámara y uniforms de frame ----
// CAMQ: registro de cámara [ojo xyz, objetivo xyz, fov vertical, alabeo]. setCameraQ() lee de él (cero boxing).
const CAMQ = new Float64Array(8),
  _lk = new Float64Array(9);
function setCamera(ex, ey, ez, tx, ty, tz, fovy, roll) {
  CAMQ[0] = ex;
  CAMQ[1] = ey;
  CAMQ[2] = ez;
  CAMQ[3] = tx;
  CAMQ[4] = ty;
  CAMQ[5] = tz;
  CAMQ[6] = fovy;
  CAMQ[7] = roll || 0;
  setCameraQ();
}
function setCameraQ() {
  const c = R.cam,
    q = CAMQ,
    v = _lk,
    roll = q[7];
  let fx = q[3] - q[0],
    fy = q[4] - q[1],
    fz = q[5] - q[2];
  const l = 1 / Math.sqrt(fx * fx + fy * fy + fz * fz);
  fx *= l;
  fy *= l;
  fz *= l;
  v[0] = q[0];
  v[1] = q[1];
  v[2] = q[2];
  v[3] = q[3];
  v[4] = q[4];
  v[5] = q[5];
  v[6] = 0;
  v[7] = 1;
  v[8] = 0;
  if (roll !== 0) {
    // Inclina el vector "up" alrededor del eje de visión
    let rx = -fz,
      rz = fx;
    const rl = 1 / Math.sqrt(rx * rx + rz * rz);
    rx *= rl;
    rz *= rl;
    const cr = Math.cos(roll),
      sr = Math.sin(roll);
    v[6] = rx * sr;
    v[7] = cr;
    v[8] = rz * sr;
  }
  m4lookAtV(c.view, v);
  c.pos[0] = q[0];
  c.pos[1] = q[1];
  c.pos[2] = q[2];
  // Sensación de velocidad: expansión sutil de FOV (> 175 km/h) y micro-vibración en pianos (zero-allocation)
  let dynFov = q[6];
  if (typeof VEH !== "undefined" && VEH && (typeof CAM === "undefined" || CAM.mode !== 2)) {
    const spd = Math.hypot(VEH.vx || 0, VEH.vy || 0);
    if (spd > 48.0) dynFov += Math.min(0.065, ((spd - 48.0) / 42.0) * 0.065);
    if ((VEH.kerbJolt || 0) > 0.02) {
      c.pos[1] += Math.sin((VEH.time || 0) * 62.0) * Math.min(0.028, VEH.kerbJolt * 0.045);
    }
  }
  c.fovy = dynFov;
  c.fwd[0] = fx;
  c.fwd[1] = fy;
  c.fwd[2] = fz;
}
const JIT = new Float32Array(16);
for (let i = 0; i < 8; i++) {
  JIT[i * 2] = halton(i + 1, 2) - 0.5;
  JIT[i * 2 + 1] = halton(i + 1, 3) - 0.5;
}
const FO = FR.o;
function frameUniforms() {
  const c = R.cam,
    W = G.W,
    H = G.H,
    f = FR.data,
    o = FO;
  c.prevVp.set(c.vp);
  // Proyección con Reverse-Z y far infinito
  const p = c.proj,
    fl = 1 / Math.tan(c.fovy / 2);
  p.fill(0);
  p[0] = (fl * H) / W;
  p[5] = fl;
  p[11] = -1;
  p[14] = c.near;
  m4mul(c.vp, p, c.view);
  if (c.first) {
    c.prevVp.set(c.vp);
    c.first = false;
  }
  const ji = (R.frameIdx % 8) * 2,
    js = R.noJitter ? 0 : 1,
    jx = JIT[ji] * js,
    jy = JIT[ji + 1] * js;
  f[o.jitter + 2] = f[o.jitter];
  f[o.jitter + 3] = f[o.jitter + 1];
  f[o.jitter] = (jx * 2) / W;
  f[o.jitter + 1] = (jy * 2) / H;
  c.projJ.set(p);
  c.projJ[8] = (-jx * 2) / W;
  c.projJ[9] = (-jy * 2) / H;
  m4mul(c.vpJ, c.projJ, c.view);
  f.set(c.vp, o.viewProj);
  f.set(c.vpJ, o.viewProjJ);
  f.set(c.prevVp, o.prevViewProj);
  m4inv(c.inv, c.vpJ);
  f.set(c.inv, o.invViewProjJ);
  f.set(c.view, o.view);
  m4inv(c.tmp, c.view);
  f.set(c.tmp, o.invView);
  f.set(c.projJ, o.projJ);
  m4inv(c.tmp, c.projJ);
  f.set(c.tmp, o.invProjJ);
  let k = o.camPos;
  f[k] = c.pos[0];
  f[k + 1] = c.pos[1];
  f[k + 2] = c.pos[2];
  f[k + 3] = RT[0];
  k = o.camFwd;
  f[k] = c.fwd[0];
  f[k + 1] = c.fwd[1];
  f[k + 2] = c.fwd[2];
  f[k + 3] = c.near;
  const trk =
    (typeof TRK !== "undefined" && TRK.spec) ||
    (typeof TRACKS !== "undefined" && TRACKS.active) ||
    null;
  const isNight = !!(
    (typeof GAME !== "undefined" && GAME.night) ||
    (typeof window !== "undefined" && window.__nightMode) ||
    (trk &&
      (trk.night || trk.id === "las-vegas-strip" || (trk.sun && trk.sun.night)))
  );
  // Actualizar las 8 farolas reales más cercanas en modo noche (iluminación descendente PBR, zero-alloc)
  const lamps =
    isNight && typeof TRK !== "undefined" && TRK && TRK.nightLamps
      ? TRK.nightLamps
      : null;
  if (!frameUniforms._bestD) {
    frameUniforms._bestD = new Float32Array(8);
    frameUniforms._bestI = new Int32Array(8);
    frameUniforms._lampOffs = new Int32Array([
      o.lamp0, o.lamp1, o.lamp2, o.lamp3,
      o.lamp4, o.lamp5, o.lamp6, o.lamp7,
    ]);
  }
  const lampOffs = frameUniforms._lampOffs;
  if (lamps && lamps.length >= 3) {
    const qx = c.pos[0] + c.fwd[0] * 18;
    const qz = c.pos[2] + c.fwd[2] * 18;
    const bestD = frameUniforms._bestD;
    const bestI = frameUniforms._bestI;
    bestD.fill(1e12);
    bestI.fill(-1);
    for (let i = 0; i < lamps.length; i += 3) {
      const dx = lamps[i] - qx;
      const dz = lamps[i + 2] - qz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= bestD[7]) continue;
      let slot = 7;
      while (slot > 0 && d2 < bestD[slot - 1]) {
        bestD[slot] = bestD[slot - 1];
        bestI[slot] = bestI[slot - 1];
        slot--;
      }
      bestD[slot] = d2;
      bestI[slot] = i;
    }
    for (let j = 0; j < 8; j++) {
      const lk = lampOffs[j];
      const idx = bestI[j];
      if (idx >= 0 && bestD[j] < 3600) {
        f[lk] = lamps[idx];
        f[lk + 1] = lamps[idx + 1];
        f[lk + 2] = lamps[idx + 2];
        f[lk + 3] = 1.0;
      } else {
        f[lk] = 0;
        f[lk + 1] = 0;
        f[lk + 2] = 0;
        f[lk + 3] = 0;
      }
    }
  } else {
    for (let j = 0; j < 8; j++) {
      f[lampOffs[j] + 3] = 0;
    }
  }
  k = o.sunDir;
  f[k] = R.sun[0];
  f[k + 1] = R.sun[1];
  f[k + 2] = R.sun[2];
  f[k + 3] = isNight ? 1 : 0;
  k = o.sunCol;
  f[k] = R.sunCol[0];
  f[k + 1] = R.sunCol[1];
  f[k + 2] = R.sunCol[2];
  f[k + 3] = 1;
  k = o.screen;
  f[k] = W;
  f[k + 1] = H;
  f[k + 2] = 1 / W;
  f[k + 3] = 1 / H;
  k = o.misc;
  f[k] = RT[1];
  f[k + 1] = R.frameIdx % 64;
  f[k + 2] = R.exposure;
  f[k + 3] = R.debug;
  k = o.shadowP;
  f[k] = R.casc.texel[0];
  f[k + 1] = R.casc.texel[1];
  f[k + 2] = R.casc.texel[2];
  f[k + 3] = R.casc.texel[3];
  k = o.shadowSplit;
  f[k] = R.casc.splits[0];
  f[k + 1] = R.casc.splits[1];
  f[k + 2] = R.casc.splits[2];
  f[k + 3] = R.flagMode || 0;
  k = o.fog;
  f[k] = R.fog[0];
  f[k + 1] = R.fog[1];
  f[k + 2] = R.fog[2];
  f[k + 3] = R.fog[3];
  k = o.fogCol;
  f[k] = R.fogCol[0];
  f[k + 1] = R.fogCol[1];
  f[k + 2] = R.fogCol[2];
  f[k + 3] = R.fogCol[3];
  k = o.wind;
  f[k] = R.wind[0];
  f[k + 1] = R.wind[1];
  f[k + 2] = R.wind[2];
  f[k + 3] = RT[0];
  k = o.wm;
  f[k] = WM.x0;
  f[k + 1] = WM.z0;
  f[k + 2] = WM.sx;
  f[k + 3] = WM.sz;
  // Posición del sol en pantalla (UV) para lens flare; z = 1 si está frente a la cámara (desactivado de noche)
  {
    const m = c.vp,
      sx = R.sun[0],
      sy = R.sun[1],
      sz = R.sun[2],
      cw = m[3] * sx + m[7] * sy + m[11] * sz;
    k = o.sunScr;
    if (!isNight && cw > 1e-4) {
      f[k] = ((m[0] * sx + m[4] * sy + m[8] * sz) / cw) * 0.5 + 0.5;
      f[k + 1] = 0.5 - ((m[1] * sx + m[5] * sy + m[9] * sz) / cw) * 0.5;
      f[k + 2] = 1;
    } else {
      f[k] = -5;
      f[k + 1] = -5;
      f[k + 2] = 0;
    }
    f[k + 3] = 0;
  }
  const dtc = RT[1] > 1e-4 ? RT[1] : 1e-4;
  k = o.post;
  f[k] = 1 / 120 / dtc;
  f[k + 1] = Math.tan(c.fovy / 2);
  f[k + 2] = W / H;
  f[k + 3] = 0;
}
// ---- Cascadas de sombra (estables: esfera envolvente + alineación con texels) ----
const _cs = new Float32Array(3),
  _sv = new Float64Array(9);
function lightView(o) {
  const v = _sv;
  v[0] = R.sun[0];
  v[1] = R.sun[1];
  v[2] = R.sun[2];
  v[3] = 0;
  v[4] = 0;
  v[5] = 0;
  v[6] = 0;
  v[7] = 1;
  v[8] = 0;
  m4lookAtV(o, v);
}
function orthoInto(o, l, r, b, t, n, f) {
  o.fill(0);
  o[0] = 2 / (r - l);
  o[5] = 2 / (t - b);
  o[10] = 1 / (n - f);
  o[12] = (l + r) / (l - r);
  o[13] = (t + b) / (b - t);
  o[14] = n / (n - f);
  o[15] = 1;
}
function cascadeSetup(i) {
  const c = R.cam,
    cs = R.casc,
    n = i === 0 ? c.near : cs.splits[i - 1],
    fa = cs.splits[i];
  if (cs.focusOn) {
    cascadeFocus(i);
    return;
  }
  const th = Math.tan(c.fovy / 2),
    tw = (th * G.W) / G.H;
  // Esfera envolvente del frustum [near, far]
  const k2 = 1 + th * th + tw * tw;
  let cd = 0.5 * (fa + n) * k2;
  let rad;
  if (cd > fa) {
    cd = fa;
    rad = fa * Math.sqrt(th * th + tw * tw);
  } else {
    const a = fa - cd,
      b = fa * Math.sqrt(th * th + tw * tw);
    rad = Math.sqrt(a * a + b * b);
  }
  rad = ((rad * 16 + 0.999999) | 0) / 16;
  const px = c.pos[0] + c.fwd[0] * cd,
    py = c.pos[1] + c.fwd[1] * cd,
    pz = c.pos[2] + c.fwd[2] * cd;
  lightView(cs.view);
  // Centro en espacio de luz, alineado con cuadrícula de texels
  const m = cs.view;
  let lx = m[0] * px + m[4] * py + m[8] * pz + m[12],
    ly = m[1] * px + m[5] * py + m[9] * pz + m[13];
  const lz = m[2] * px + m[6] * py + m[10] * pz + m[14];
  const tex = (2 * rad) / SHADOW_RES;
  const qx = lx / tex,
    qy = ly / tex;
  lx = (qx >= 0 ? (qx + 0.5) | 0 : -((0.5 - qx) | 0)) * tex;
  ly = (qy >= 0 ? (qy + 0.5) | 0 : -((0.5 - qy) | 0)) * tex;
  const o = cs.tmp,
    l = lx - rad,
    r = lx + rad,
    b = ly - rad,
    t = ly + rad,
    nn = -lz - 105,
    ff = -lz + rad + 30; // Emisores de sombra hasta 105 m en dirección al sol (árbol de 28 m con sol a 17° proyecta ~90 m)
  o.fill(0);
  o[0] = 2 / (r - l);
  o[5] = 2 / (t - b);
  o[10] = 1 / (nn - ff);
  o[12] = (l + r) / (l - r);
  o[13] = (t + b) / (b - t);
  o[14] = nn / (nn - ff);
  o[15] = 1;
  m4mul(cs.vp[i], o, cs.view);
  cs.texel[i] = tex;
  FR.data.set(cs.vp[i], FO.shadowVP + i * 16);
}
// Modo foco (cámara de TV con teleobjetivo): las cascadas se convierten en esferas concéntricas alrededor
// del objetivo (el coche), concentrando la resolución donde apunta la lente.
const FOCUS_R = [9, 30, 105];
function cascadeFocus(i) {
  const cs = R.casc,
    rad = FOCUS_R[i],
    px = cs.focus[0],
    py = cs.focus[1],
    pz = cs.focus[2];
  lightView(cs.view);
  const m = cs.view;
  let lx = m[0] * px + m[4] * py + m[8] * pz + m[12],
    ly = m[1] * px + m[5] * py + m[9] * pz + m[13];
  const lz = m[2] * px + m[6] * py + m[10] * pz + m[14];
  const tex = (2 * rad) / SHADOW_RES;
  const qx = lx / tex,
    qy = ly / tex;
  lx = (qx >= 0 ? (qx + 0.5) | 0 : -((0.5 - qx) | 0)) * tex;
  ly = (qy >= 0 ? (qy + 0.5) | 0 : -((0.5 - qy) | 0)) * tex;
  const o = cs.tmp,
    l = lx - rad,
    r = lx + rad,
    b = ly - rad,
    t = ly + rad,
    nn = -lz - 105,
    ff = -lz + rad + 30;
  o.fill(0);
  o[0] = 2 / (r - l);
  o[5] = 2 / (t - b);
  o[10] = 1 / (nn - ff);
  o[12] = (l + r) / (l - r);
  o[13] = (t + b) / (b - t);
  o[14] = nn / (nn - ff);
  o[15] = 1;
  m4mul(cs.vp[i], o, cs.view);
  cs.texel[i] = tex;
  FR.data.set(cs.vp[i], FO.shadowVP + i * 16);
}
function staticShadowSetup() {
  const cs = R.casc,
    rad = 1250;
  lightView(cs.view);
  m4point(_cs, 0, cs.view, TRK.cx, 20, TRK.cz);
  orthoInto(
    cs.tmp,
    _cs[0] - rad,
    _cs[0] + rad,
    _cs[1] - rad * 0.62,
    _cs[1] + rad * 0.62,
    -_cs[2] - 2600,
    -_cs[2] + 2600,
  );
  m4mul(cs.vp[3], cs.tmp, cs.view);
  cs.texel[3] = (2 * rad) / SHADOW_S_RES;
  frMat("shadowVP", cs.vp[3], 3);
}
function setPass(slot, vp, pos) {
  const p = R.passData,
    o = slot * 64;
  p.set(vp, o);
  p[o + 16] = pos[0];
  p[o + 17] = pos[1];
  p[o + 18] = pos[2];
  p[o + 19] = slot;
}
function ctxFrom(kind, vp, nPlanes, pos, cascade, isMirror = false) {
  const c = R.ctx;
  c.kind = kind;
  frustumPlanes(c.planes, vp, nPlanes);
  c.nPlanes = nPlanes;
  c.cx = pos[0];
  c.cy = pos[1];
  c.cz = pos[2];
  c.cascade = cascade;
  c.isMirror = !!isMirror;
  return c;
}
function drawAll(pass, ctx, slot, bg1) {
  drawRange(pass, ctx, slot, bg1, 0, R.drawables.length);
}
function drawRange(pass, ctx, slot, bg1, i0, i1) {
  pass.setBindGroup(0, R.globBG);
  R.dyn1[0] = slot * 256;
  pass.setBindGroup(1, bg1, R.dyn1, 0, 1);
  R.dyn2[0] = 0;
  pass.setBindGroup(2, R.objBG, R.dyn2, 0, 1);
  const d = R.drawables;
  for (let i = i0; i < i1; i++) d[i].draw(pass, ctx);
}
