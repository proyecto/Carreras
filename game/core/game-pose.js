"use strict";
// Pose de vehículos en pista y actualización de cámara
function gamePose() {
  const V = VEH,
    inShowroom =
      typeof SHOWROOM !== "undefined" && SHOWROOM.active && SHOWROOM.carModel,
    C = inShowroom ? SHOWROOM.carModel : carObj(),
    P = VP,
    al = GS.alpha;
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
  const bp = objParams(C.slotBody),
    k = GS.keys;
  bp[0] = (k & K_S && V.gear !== 0) || (k & K_W && V.gear === 0) ? 1 : 0;
  bp[1] = V.gear === 0 ? 1 : 0;
  bp[2] = 1;
  bp[3] = 0;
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
  f[o + 3] = 0;
  const rs =
    typeof raceDirectorInstance !== "undefined"
      ? raceDirectorInstance
      : typeof RACE_START !== "undefined"
        ? RACE_START
        : null;
  const o2 = FO.car2;
  if (rs && rs.active && rs.state === "countdown") {
    f[o2] = rs.lightsCount;
    f[o2 + 1] = 1.0;
  } else {
    f[o2] = 0.0;
    f[o2 + 1] = 0.0;
  }
  f[o2 + 2] =
    typeof GAME !== "undefined" && GAME.weather === "wet" ? 1.0 : 0.0;
  f[o2 + 3] = Math.min(1.0, Math.max(V.bottoming || 0, V.backfire || 0));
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
function camCut() {
  GS.cut = true;
}
function gameCamera() {
  if (
    typeof SHOWROOM !== "undefined" &&
    SHOWROOM.active &&
    typeof showroomCamera === "function"
  ) {
    showroomCamera(CAMQ, RT[1]);
    return;
  }
  if (
    typeof cameraSystemInstance !== "undefined" &&
    typeof cameraSystemInstance.updateCamera === "function"
  ) {
    cameraSystemInstance.updateCamera(
      GS,
      VEH,
      RT[1],
      CAMQ,
      GS.keys & K_V ? -1 : 1,
    );
    return;
  }
  const V = VEH,
    c = Math.cos(GS.yaw),
    s = Math.sin(GS.yaw),
    dt = RT[1],
    q = CAMQ,
    lb = GS.keys & K_V ? -1 : 1; // lb = -1: mirando hacia atrás
  if (GS.cam === 0) {
    // Cámara de persecución (Chase): sigue la orientación con inercia elástica
    let tgt = GS.yaw;
    if (GS.speed > 4) {
      let sa = Math.atan2(V.vy, V.vx > 1 ? V.vx : 1);
      sa = sa < -0.5 ? -0.5 : sa > 0.5 ? 0.5 : sa;
      tgt = GS.yaw + sa * 0.55;
    }
    if (!GS.chaseInit) {
      GS.chaseYaw = tgt;
      GS.chaseY = GS.cy;
      GS.chasePitch = V.gPitch || 0;
      GS.chaseInit = true;
    }
    let dy = tgt - GS.chaseYaw;
    while (dy > PI) dy -= TAU;
    while (dy < -PI) dy += TAU;
    GS.chaseYaw += dy * (1 - Math.exp(-dt * 5.5));
    GS.chaseY += (GS.cy - GS.chaseY) * (1 - Math.exp(-dt * 7));
    let targetPitch = V.gPitch || 0;
    if (lb > 0 && typeof TRK !== "undefined" && TRK && TRK.L > 40 && typeof trackPos === "function") {
      if (!GS._aheadP) GS._aheadP = new Float64Array(5);
      const sAhead = (((V.s || 0) + 22.0) % TRK.L + TRK.L) % TRK.L;
      trackPos(sAhead, V.d || 0, GS._aheadP);
      const aheadSlope = Math.max(-0.25, Math.min(0.25, (GS._aheadP[1] - GS.cy) / 22.0));
      targetPitch = targetPitch * 0.5 + aheadSlope * 0.5;
    }
    if (!Number.isFinite(GS.chasePitch)) GS.chasePitch = targetPitch;
    GS.chasePitch += (targetPitch - GS.chasePitch) * (1 - Math.exp(-dt * 4.5));
    const dist = 5.3 + GS.speed * 0.022,
      cc = Math.cos(GS.chaseYaw),
      ss = Math.sin(GS.chaseYaw);
    const ex = GS.cx + c * 0.2 * lb - cc * dist * lb,
      ez = GS.cz + s * 0.2 * lb - ss * dist * lb;
    const effPitch = GS.chasePitch * lb;
    const climbLift =
      effPitch > 0
        ? Math.min(0.95, effPitch * 5.2)
        : Math.min(0.45, -effPitch * 2.2);
    let ey = GS.chaseY + 1.72 + climbLift;
    _gq[0] = ex;
    _gq[1] = ez;
    hfAtQ(_gq);
    if (ey < _gq[6] + 0.85) ey = _gq[6] + 0.85;
    let rl = -V.ay * 0.004;
    rl = rl < -0.05 ? -0.05 : rl > 0.05 ? 0.05 : rl;
    q[0] = ex;
    q[1] = ey;
    q[2] = ez;
    q[3] = GS.cx + c * 3.2 * lb;
    q[4] = GS.cy + 1.08 + effPitch * 3.8;
    q[5] = GS.cz + s * 3.2 * lb;
    q[6] = 0.93 + (GS.speed < 50 ? GS.speed : 50) * 0.0042;
    q[7] = rl;
  } else if (GS.cam === 1) {
    // Cámara de capó (Bonnet): anclada rígidamente a la carrocería
    const B = GS.body;
    q[0] = B[0] * 0.5 + B[4] * 1.15 + B[12];
    q[1] = B[1] * 0.5 + B[5] * 1.15 + B[13];
    q[2] = B[2] * 0.5 + B[6] * 1.15 + B[14];
    q[3] = B[0] * 6.5 + B[4] * 0.52 + B[12];
    q[4] = B[1] * 6.5 + B[5] * 0.52 + B[13];
    q[5] = B[2] * 6.5 + B[6] * 0.52 + B[14];
    q[6] = 1.0;
    q[7] = -(V.gRoll + V.roll) * 0.8;
    if (lb < 0) {
      // Vista hacia atrás: desde el portón trasero
      q[0] = B[0] * -2.0 + B[4] * 1.05 + B[12];
      q[1] = B[1] * -2.0 + B[5] * 1.05 + B[13];
      q[2] = B[2] * -2.0 + B[6] * 1.05 + B[14];
      q[3] = B[0] * -9 + B[4] * 0.6 + B[12];
      q[4] = B[1] * -9 + B[5] * 0.6 + B[13];
      q[5] = B[2] * -9 + B[6] * 0.6 + B[14];
      q[7] = -q[7];
    }
  } else if (GS.cam === 3) {
    // Cámara Cockpit: interior del habitáculo (asiento del piloto, lado izquierdo)
    const B = GS.body;
    const ex = -0.15,
      ey = 0.96,
      ez = -0.34;
    const tx = 8.0 * lb,
      ty = 0.85,
      tz = -0.34;
    q[0] = B[0] * ex + B[4] * ey + B[8] * ez + B[12];
    q[1] = B[1] * ex + B[5] * ey + B[9] * ez + B[13];
    q[2] = B[2] * ex + B[6] * ey + B[10] * ez + B[14];
    q[3] = B[0] * tx + B[4] * ty + B[8] * tz + B[12];
    q[4] = B[1] * tx + B[5] * ty + B[9] * tz + B[13];
    q[5] = B[2] * tx + B[6] * ty + B[10] * tz + B[14];
    q[6] = 1.05;
    q[7] = -(V.gRoll + V.roll) * 0.8 * lb;
  } else {
    // Cámara de TV: cámaras fijas en borde de pista con teleobjetivo y seguimiento dinámico
    let best = GS.tvCur,
      bd = 1e9;
    const n = GS.tvN,
      TV = GS.tvData;
    if (!n || n <= 0) {
      GS.cam = 0;
      gameCamera();
      return;
    }
    // Selecciona la cámara más conveniente siguiendo el avance del coche
    for (let i = 0; i < n; i++) {
      let d = TV[i * 4] - V.s;
      const hl = TRK.L * 0.5;
      while (d > hl) d -= TRK.L;
      while (d < -hl) d += TRK.L;
      d = (d < 0 ? -d * 0.7 : d) - (i === GS.tvCur ? 14 : 0);
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    const cut = best !== GS.tvCur;
    GS.tvCur = best;
    const tx = TV[best * 4 + 1],
      ty = TV[best * 4 + 2],
      tz = TV[best * 4 + 3];
    const ld = 0.8 + GS.speed * 0.1,
      ax = GS.cx + c * ld,
      ay = GS.cy + 0.75,
      az = GS.cz + s * ld,
      dist = Math.sqrt(
        (ax - tx) * (ax - tx) + (ay - ty) * (ay - ty) + (az - tz) * (az - tz),
      );
    let fov = 2 * Math.atan(3.3 / dist);
    fov = fov < 0.04 ? 0.04 : fov > 0.62 ? 0.62 : fov;
    if (cut) {
      GS.tvAim[0] = ax;
      GS.tvAim[1] = ay;
      GS.tvAim[2] = az;
      GS.tvFov = fov;
      GS.cut = true;
    }
    const k = 1 - Math.exp(-dt * 16);
    GS.tvAim[0] += (ax - GS.tvAim[0]) * k;
    GS.tvAim[1] += (ay - GS.tvAim[1]) * k;
    GS.tvAim[2] += (az - GS.tvAim[2]) * k;
    GS.tvFov += (fov - GS.tvFov) * (1 - Math.exp(-dt * 3));
    q[0] = tx;
    q[1] = ty;
    q[2] = tz;
    q[3] = GS.tvAim[0];
    q[4] = GS.tvAim[1];
    q[5] = GS.tvAim[2];
    q[6] = GS.tvFov;
    q[7] = 0;
  }
  // Sombras: con teleobjetivo de TV, las cascadas siguen al coche
  R.casc.focusOn = GS.cam === 2;
  if (R.casc.focusOn) {
    R.casc.focus[0] = GS.cx;
    R.casc.focus[1] = GS.cy + 0.6;
    R.casc.focus[2] = GS.cz;
  }
  setCameraQ();
}
