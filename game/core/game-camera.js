"use strict";
/**
 * game-camera.js - Control de cámara activa en pista (persecución, cockpit, capó, TV y showroom).
 * Responsabilidad Única (SRP):
 * - Calcular posición, objetivo y FOV de la cámara según el modo activo y realizar cortes limpios.
 */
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
    // Cámara Cockpit con física de cabeza del piloto (inercia G, Lock-to-Horizon suave y vibración por baches/pianos)
    const B = GS.body;
    const headLat = Math.max(-0.045, Math.min(0.045, -(V.ay || 0) * 0.0022));
    const headLon = Math.max(-0.035, Math.min(0.035, -(V.ax || 0) * 0.0018));
    const flatPeak = V.flatspot ? Math.max(V.flatspot[0], V.flatspot[1]) : 0;
    const vibAmp = Math.min(0.012, (V.kerbJolt || 0) * 0.006 + flatPeak * 0.005) * Math.min(1, GS.speed / 25);
    const vibY = vibAmp * Math.sin((V.time || 0) * 48.0);
    const ex = -0.15 + headLon,
      ey = 0.96 + vibY,
      ez = -0.34 + headLat;
    const tx = 8.0 * lb,
      ty = 0.85 + vibY * 0.5,
      tz = -0.34 + headLat * 1.6;
    q[0] = B[0] * ex + B[4] * ey + B[8] * ez + B[12];
    q[1] = B[1] * ex + B[5] * ey + B[9] * ez + B[13];
    q[2] = B[2] * ex + B[6] * ey + B[10] * ez + B[14];
    q[3] = B[0] * tx + B[4] * ty + B[8] * tz + B[12];
    q[4] = B[1] * tx + B[5] * ty + B[9] * tz + B[13];
    q[5] = B[2] * tx + B[6] * ty + B[10] * tz + B[14];
    q[6] = 1.05;
    // Lock-to-Horizon amortiguado: absorbe el 45% del balanceo de chasis como hace el oído interno
    q[7] = -(V.gRoll * 0.55 + V.roll * 0.45) * lb;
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
