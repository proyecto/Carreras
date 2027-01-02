"use strict";
/**
 * game-pose.js - Cálculo de matrices de pose 3D del coche del jugador y coche fantasma.
 * Responsabilidad Única (SRP):
 * - Actualizar las matrices de chasis, suspensión, ruedas, dirección y coche fantasma sin asignaciones por frame.
 */
const _nearRivalIdx = new Int32Array(4);
function gamePose() {
  const V = VEH,
    inShowroom =
      typeof SHOWROOM !== "undefined" && SHOWROOM.active && SHOWROOM.carModel,
    C = inShowroom ? SHOWROOM.carModel : carObj(),
    P = VP,
    al = GS.alpha;
  if (!C || !Array.isArray(C.hubs) || C.hubs.length < 4 || typeof C.place !== "function") {
    return;
  }
  const x = V.px + (V.x - V.px) * al,
    z = V.pz + (V.z - V.pz) * al,
    y = V.py + (V.y - V.py) * al;
  let dy = V.yaw - V.pyaw;
  if (dy > PI) dy -= TAU;
  else if (dy < -PI) dy += TAU;
  const yaw = V.pyaw + dy * al;
  const gp = V.pgPitch + (V.gPitch - V.pgPitch) * al,
    gr = V.pgRoll + (V.gRoll - V.pgRoll) * al,
    roll = V.proll + (V.roll - V.proll) * al,
    pitch = V.ppitch + (V.pitch - V.ppitch) * al,
    heave = V.pheave + (V.heave - V.pheave) * al;
  const c = Math.cos(yaw),
    s = Math.sin(yaw),
    ox = -(P.L / 2 - P.a); // Origen de coordenadas en centro de batalla sobre el suelo
  GS.cx = x + c * ox;
  GS.cz = z + s * ox;
  GS.cy = y;
  GS.yaw = yaw;
  GS.steer = V.psteer + (V.steer - V.psteer) * al;
  GS.speed = Math.sqrt(V.vx * V.vx + V.vy * V.vy);
  const B = GS.body,
    T = GS.tmp,
    G0 = GS.ground;
  // Orientación respecto al peralte de la pista
  G0[0] = c;
  G0[1] = 0;
  G0[2] = s;
  G0[3] = 0;
  G0[4] = 0;
  G0[5] = 1;
  G0[6] = 0;
  G0[7] = 0;
  G0[8] = -s;
  G0[9] = 0;
  G0[10] = c;
  G0[11] = 0;
  G0[12] = GS.cx;
  G0[13] = GS.cy;
  G0[14] = GS.cz;
  G0[15] = 1;
  ROTQ[0] = gp;
  rotZQ(T);
  m4mul(G0, G0, T);
  ROTQ[0] = -gr;
  rotXQ(T);
  m4mul(G0, G0, T);
  // Carrocería: cabeceo y balanceo sobre la suspensión alrededor de un centro bajo (+ altura de setup)
  m4ident(T);
  T[13] = 0.18 + heave + (P.rideHeightM || 0);
  m4mul(B, G0, T);
  ROTQ[0] = -pitch;
  rotZQ(T);
  m4mul(B, B, T);
  ROTQ[0] = -roll;
  rotXQ(T);
  m4mul(B, B, T);
  m4ident(T);
  T[13] = -0.18;
  m4mul(B, B, T);
  // Recorrido de suspensión para mantener cada rueda sobre el suelo
  for (let i = 0; i < 4; i++) {
    const h = C.hubs[i],
      hy = B[1] * h[0] + B[5] * h[1] + B[9] * h[2] + B[13];
    let su = V.wy[i] + C.wheelR - hy;
    su = su < -0.09 ? -0.09 : su > 0.09 ? 0.09 : su;
    GS.susp[i] = su;
    GS.spin[i] = V.pspin[i] + (V.spin[i] - V.pspin[i]) * al;
  }
  C.inp[0] = inShowroom ? 0.22 : GS.steer;
  C.inp[1] = inShowroom ? 3.0 : GS.steer * 14;
  C.place(B, GS.spin, GS.susp);
  const bp = C.slotBody !== undefined ? objParams(C.slotBody) : null,
    k = GS.keys;
  if (bp) {
    bp[0] = (k & K_S && V.gear !== 0) || (k & K_W && V.gear === 0) ? 1 : 0;
    bp[1] = V.gear === 0 ? 1 : 0;
    bp[2] = 1;
    bp[3] = 0;
    if (typeof getCarLiveryTint === "function") {
      const liv = getCarLiveryTint(C.id);
      bp[4] = liv.rgb[0];
      bp[5] = liv.rgb[1];
      bp[6] = liv.rgb[2];
      bp[7] = liv.strength;
    } else {
      bp[7] = 0;
    }
  }
  for (let i = 0; i < 4; i++) {
    const w = V.omega[i];
    const wp = objParams(C.slotWheel[i]);
    wp[0] = w < 0 ? -w : w;
    const bt = V.brakeTemp ? V.brakeTemp[i] : 120;
    wp[1] = Math.max(0, Math.min(1, (bt - 420) / 360));
    wp[3] = 0;
  }
  if (typeof R !== "undefined") {
    R.playerSlotBody = C.slotBody;
    R.playerSlotWheels = C.slotWheel;
  }

  // Pose e interpolación del rival IA utilizando exclusivamente el modelo real
  if (GAME.rivalEnabled !== false) {
    if (
      typeof gridManagerInstance !== "undefined" &&
      gridManagerInstance.rivals &&
      gridManagerInstance.rivals.length
    ) {
      gridManagerInstance.poseAll(al);
    } else {
      const rM = rivalObj();
      if (typeof VEH_RIVAL !== "undefined" && rM)
        poseRival(rM, VEH_RIVAL, GS_RIVAL, GS.rivalKeys, al);
    }
  } else {
    poseGhost(inShowroom);
  }

  FR.data.set(B, FO.carMat);
  m4inv(T, B);
  FR.data.set(T, FO.carInv);
  // Ruedas: transformaciones anteriores para motion blur coherente sin dispersión angular
  if (C.slotWheel[0] !== C.slotBody) {
    const D2 = GS.tmp2;
    m4mul(D2, objPrev(C.slotBody), T);
    for (let i = 0; i < 4; i++)
      m4mul(objPrev(C.slotWheel[i]), D2, objModel(C.slotWheel[i]));
  }
  // Giro realista del volante 3D alrededor de su pivote local (eje X)
  if (C.slotSteer > 0 && C.slotSteer !== C.slotBody) {
    const pv = C.steerPivot || C.steeringWheelPos || [0.205, 0.761, -0.34];
    const ang = (GS.steer || 0) * 3.2;
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const px = pv[0], py = pv[1], pz = pv[2];
    const M = C.steerMat;
    M[0] = 1; M[1] = 0;   M[2] = 0;  M[3] = 0;
    M[4] = 0; M[5] = ca;  M[6] = sa; M[7] = 0;
    M[8] = 0; M[9] = -sa; M[10] = ca; M[11] = 0;
    M[12] = 0;
    M[13] = py - ca * py + sa * pz;
    M[14] = pz - sa * py - ca * pz;
    M[15] = 1;
    m4mul(objModel(C.slotSteer), B, M);
    const D2s = GS.tmp2;
    m4mul(D2s, objPrev(C.slotBody), T);
    m4mul(objPrev(C.slotSteer), D2s, objModel(C.slotSteer));
    const sp = objParams(C.slotSteer);
    sp[0] = bp[0]; sp[1] = bp[1]; sp[2] = bp[2]; sp[3] = bp[3];
  }
  const f = FR.data,
    o = FO.car;
  f[o] = bp[0];
  f[o + 1] = GS.speed;
  f[o + 2] = GS.steer;
  const dmgScuff = V.damage
    ? (V.damage.bodywork || 0) * 0.5 + (V.damage.front || 0) * 0.4 + (V.damage.rear || 0) * 0.3
    : 0;
  f[o + 3] = Math.min(
    1.0,
    (V.laps || 0) * 0.12 + (V.gravelTime || 0) * 0.24 + dmgScuff,
  );
  const rs =
    typeof raceDirectorInstance !== "undefined"
      ? raceDirectorInstance
      : typeof RACE_START !== "undefined"
        ? RACE_START
        : null;
  if (typeof RacingLine3D !== "undefined") {
    RacingLine3D.update(V);
  }
  if (typeof SolarCycle !== "undefined") {
    SolarCycle.step(typeof RT !== "undefined" ? RT[1] || 1 / 60 : 1 / 60);
  }
  // Subir posiciones de los 4 rivales más cercanos para sombras de contacto y faros en lighting.js
  if (typeof FO !== "undefined" && FO.rival0 !== undefined) {
    const rBase = FO.rival0;
    const rList =
      typeof gridManagerInstance !== "undefined" &&
      gridManagerInstance &&
      gridManagerInstance.rivals
        ? gridManagerInstance.rivals
        : null;
    for (let k = 0; k < 4; k++) {
      const ro = rBase + k * 4;
      f[ro] = 0;
      f[ro + 1] = -9999.0;
      f[ro + 2] = 0;
      f[ro + 3] = 0;
    }
    if (rList && rList.length > 0 && GAME.rivalEnabled !== false) {
      let d0 = 1e9, d1 = 1e9, d2 = 1e9, d3 = 1e9;
      let i0 = -1, i1 = -1, i2 = -1, i3 = -1;
      for (let ri = 0; ri < rList.length; ri++) {
        const rv = rList[ri] && rList[ri].veh;
        if (!rv || rv.retired) continue;
        const dx = rv.x - GS.cx, dz = rv.z - GS.cz;
        const dd = dx * dx + dz * dz;
        if (dd > 150 * 150) continue;
        if (dd < d0) { d3 = d2; i3 = i2; d2 = d1; i2 = i1; d1 = d0; i1 = i0; d0 = dd; i0 = ri; }
        else if (dd < d1) { d3 = d2; i3 = i2; d2 = d1; i2 = i1; d1 = dd; i1 = ri; }
        else if (dd < d2) { d3 = d2; i3 = i2; d2 = dd; i2 = ri; }
        else if (dd < d3) { d3 = dd; i3 = ri; }
      }
      _nearRivalIdx[0] = i0; _nearRivalIdx[1] = i1; _nearRivalIdx[2] = i2; _nearRivalIdx[3] = i3;
      for (let k = 0; k < 4; k++) {
        const idx = _nearRivalIdx[k];
        if (idx < 0) continue;
        const rv = rList[idx].veh;
        const ro = rBase + k * 4;
        f[ro] = rv.x;
        f[ro + 1] = rv.y;
        f[ro + 2] = rv.z;
        f[ro + 3] = rv.yaw;
      }
    }
  }
  const o2 = FO.car2;
  if (rs && rs.active && rs.state === "countdown") {
    f[o2] = rs.lightsCount;
    f[o2 + 1] = 1.0;
  } else {
    f[o2] =
      typeof WeatherSystem !== "undefined" ? WeatherSystem.getDryLine() : 0.0;
    f[o2 + 1] = 0.0;
  }
  f[o2 + 2] =
    typeof WeatherSystem !== "undefined"
      ? WeatherSystem.getWetness()
      : typeof GAME !== "undefined" && GAME.weather === "wet"
        ? 1.0
        : 0.0;
  const hlMask =
    (V.damage && V.damage.headlightL ? 1 : 0) +
    (V.damage && V.damage.headlightR ? 2 : 0);
  f[o2 + 3] = Math.min(0.95, Math.max(V.bottoming || 0, V.backfire || 0)) + hlMask * 2.0;
  const POSE_CFG =
    (typeof window !== "undefined" && window.__CFG_GAME_CORE_GAME_POSE) ||
    (typeof require === "function"
      ? (() => {
          try {
            return require("../../config/game/core/game-pose.json");
          } catch {
            return {};
          }
        })()
      : {});
  const _gpC = POSE_CFG.gamePose || {};
  const _cH = _gpC.cubePosHeight ? _gpC.cubePosHeight.value : 1.15;
  R.cube.pos[0] = B[4] * _cH + B[12];
  R.cube.pos[1] = B[5] * _cH + B[13];
  R.cube.pos[2] = B[6] * _cH + B[14];
  const m = R.mirror;
  if (m) {
    const mEye = _gpC.mirrorEye ? _gpC.mirrorEye.value : [-1.8, 1.35];
    const mTgt = _gpC.mirrorTarget ? _gpC.mirrorTarget.value : [-20.0, 1.25];
    m.eye[0] = B[0] * mEye[0] + B[4] * mEye[1] + B[12];
    m.eye[1] = B[1] * mEye[0] + B[5] * mEye[1] + B[13];
    m.eye[2] = B[2] * mEye[0] + B[6] * mEye[1] + B[14];
    m.target[0] = B[0] * mTgt[0] + B[4] * mTgt[1] + B[12];
    m.target[1] = B[1] * mTgt[0] + B[5] * mTgt[1] + B[13];
    m.target[2] = B[2] * mTgt[0] + B[6] * mTgt[1] + B[14];
    m.up[0] = B[4];
    m.up[1] = B[5];
    m.up[2] = B[6];
  }
}

const _GHOST_SAMPLE = new Float64Array(9);
const _GHOST_B = new Float64Array(16);
const _GHOST_T = new Float64Array(16);
const _GHOST_SPIN = new Float64Array(4);
const _GHOST_SUSP = new Float64Array(4);

function _setGhostVisible(G, vis) {
  if (!G) return;
  if (Array.isArray(G._clonedItems)) {
    for (let i = 0; i < G._clonedItems.length; i++) {
      G._clonedItems[i].on = !!vis;
    }
  }
  if (!vis && typeof objParams === "function") {
    if (G.slotBody > 0) objParams(G.slotBody)[3] = 1.0;
    if (Array.isArray(G.slotWheel)) {
      for (let i = 0; i < 4; i++) {
        if (G.slotWheel[i] > 0) objParams(G.slotWheel[i])[3] = 1.0;
      }
    }
  }
}

function poseGhost(inShowroom) {
  const G = typeof CARS !== "undefined" ? CARS.ghost : null;
  if (!G) return;
  if (
    inShowroom ||
    !GAME.ghostEnabled ||
    typeof GhostSystem === "undefined" ||
    !GhostSystem.hasGhost() ||
    typeof LAP === "undefined" ||
    LAP[3] !== 1
  ) {
    _setGhostVisible(G, false);
    return;
  }
  const lapTime = Math.max(0, VEH.time - LAP[0]);
  if (!GhostSystem.sampleAt(lapTime, _GHOST_SAMPLE)) {
    _setGhostVisible(G, false);
    return;
  }

  _setGhostVisible(G, true);
  const gx = _GHOST_SAMPLE[1],
    gy = _GHOST_SAMPLE[2],
    gz = _GHOST_SAMPLE[3],
    gyaw = _GHOST_SAMPLE[4],
    ggp = _GHOST_SAMPLE[5],
    ggr = _GHOST_SAMPLE[6],
    gsteer = _GHOST_SAMPLE[7],
    gspin = _GHOST_SAMPLE[8];
  const P = VP;
  const c = Math.cos(gyaw),
    s = Math.sin(gyaw),
    ox = -(P.L / 2 - P.a);
  const cx = gx + c * ox,
    cz = gz + s * ox;
  const B = _GHOST_B,
    T = _GHOST_T;
  B[0] = c;
  B[1] = 0;
  B[2] = s;
  B[3] = 0;
  B[4] = 0;
  B[5] = 1;
  B[6] = 0;
  B[7] = 0;
  B[8] = -s;
  B[9] = 0;
  B[10] = c;
  B[11] = 0;
  B[12] = cx;
  B[13] = gy + (P.rideHeightM || 0);
  B[14] = cz;
  B[15] = 1;
  ROTQ[0] = ggp;
  rotZQ(T);
  m4mul(B, B, T);
  ROTQ[0] = -ggr;
  rotXQ(T);
  m4mul(B, B, T);

  _GHOST_SPIN[0] = gspin;
  _GHOST_SPIN[1] = gspin;
  _GHOST_SPIN[2] = gspin;
  _GHOST_SPIN[3] = gspin;
  _GHOST_SUSP[0] = 0;
  _GHOST_SUSP[1] = 0;
  _GHOST_SUSP[2] = 0;
  _GHOST_SUSP[3] = 0;

  if (G.inp) {
    G.inp[0] = gsteer;
    G.inp[1] = gsteer * 14;
  }
  G.place(B, _GHOST_SPIN, _GHOST_SUSP);

  // Desvanecer el fantasma cuando el jugador está muy cerca para no tapar la visión
  const dx = cx - GS.cx,
    dz = cz - GS.cz;
  const dist = Math.hypot(dx, dz);
  let ghostK = 0.56;
  if (dist < 1.8) ghostK = 1.0;
  else if (dist < 4.5) ghostK = 0.56 + (1.0 - (dist - 1.8) / 2.7) * 0.39;

  const gp = objParams(G.slotBody);
  gp[0] = 0;
  gp[1] = 0;
  gp[2] = 1;
  gp[3] = ghostK;
  if (Array.isArray(G.slotWheel)) {
    for (let i = 0; i < 4; i++) {
      const wp = objParams(G.slotWheel[i]);
      wp[0] = 0;
      wp[3] = ghostK;
    }
  }
}
// Rotaciones leyendo ángulo del registro ROTQ[0]
const ROTQ = new Float64Array(1);
function rotZQ(o) {
  const a = ROTQ[0],
    c = Math.cos(a),
    s = Math.sin(a);
  o.fill(0);
  o[0] = c;
  o[1] = s;
  o[4] = -s;
  o[5] = c;
  o[10] = 1;
  o[15] = 1;
}
function rotXQ(o) {
  const a = ROTQ[0],
    c = Math.cos(a),
    s = Math.sin(a);
  o.fill(0);
  o[0] = 1;
  o[5] = c;
  o[6] = s;
  o[9] = -s;
  o[10] = c;
  o[15] = 1;
}
