"use strict";
/**
 * ============================================================================
 * SISTEMA Y ESTRATEGIAS DE CÁMARA (game/camera-system.js)
 * ============================================================================
 * Patrón: STRATEGY
 * Responsabilidad Única (SRP):
 * - Cálculo cinemático de posiciones de cámara (ojo, objetivo, FOV y alabeo).
 * - Desacopla la lógica de cámara del bucle de física y del renderizador WebGPU.
 */

const CAM_CFG =
  (typeof window !== "undefined" && window.__CFG_GAME_CORE_CAMERA_SYSTEM) ||
  (typeof require === "function"
    ? (() => {
        try {
          return require("../../config/game/core/camera-system.json");
        } catch {
          return {};
        }
      })()
    : {});
const _chaseC = CAM_CFG.ChaseCameraStrategy || {};

class ChaseCameraStrategy {
  constructor() {
    this.id = 0;
    this.name = "Chase";
  }

  update(gs, veh, dt, q, lb) {
    const c = Math.cos(gs.yaw),
      s = Math.sin(gs.yaw);
    let tgt = gs.yaw;
    const sMin = _chaseC.slipMinSpeed ? _chaseC.slipMinSpeed.value : 4;
    const sCl = _chaseC.slipClamp ? _chaseC.slipClamp.value : 0.5;
    const sFac = _chaseC.slipYawFactor ? _chaseC.slipYawFactor.value : 0.55;
    if (gs.speed > sMin) {
      let sa = Math.atan2(veh.vy, veh.vx > 1 ? veh.vx : 1);
      sa = sa < -sCl ? -sCl : sa > sCl ? sCl : sa;
      tgt = gs.yaw + sa * sFac;
    }
    if (!gs.chaseInit) {
      gs.chaseYaw = tgt;
      gs.chaseY = gs.cy;
      gs.chasePitch = veh.gPitch || 0;
      gs.chaseInit = true;
    }
    let dy = tgt - gs.chaseYaw;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    gs.chaseYaw +=
      dy *
      (1 -
        Math.exp(
          -dt * (_chaseC.yawSmoothRate ? _chaseC.yawSmoothRate.value : 5.5),
        ));
    gs.chaseY +=
      (gs.cy - gs.chaseY) *
      (1 -
        Math.exp(-dt * (_chaseC.ySmoothRate ? _chaseC.ySmoothRate.value : 7)));

    // Pendiente efectiva suavizada (combinando inclinación actual + lectura anticipada de la pista 22 m adelante)
    let targetPitch = veh.gPitch || 0;
    if (
      lb > 0 &&
      typeof TRK !== "undefined" &&
      TRK &&
      TRK.L > 40 &&
      typeof trackPos === "function"
    ) {
      if (!this._aheadP) this._aheadP = new Float64Array(5);
      const sAhead = (((veh.s || 0) + 22.0) % TRK.L + TRK.L) % TRK.L;
      trackPos(sAhead, veh.d || 0, this._aheadP);
      const aheadSlope = Math.max(
        -0.25,
        Math.min(0.25, (this._aheadP[1] - gs.cy) / 22.0),
      );
      targetPitch = targetPitch * 0.5 + aheadSlope * 0.5;
    }
    if (!Number.isFinite(gs.chasePitch)) gs.chasePitch = targetPitch;
    gs.chasePitch +=
      (targetPitch - gs.chasePitch) * (1 - Math.exp(-dt * 4.5));

    const gDistShift = Math.max(-0.32, Math.min(0.32, (veh.ax || 0) * 0.018));
    const dist =
      (_chaseC.baseDist ? _chaseC.baseDist.value : 5.3) +
      gs.speed *
        (_chaseC.speedDistFactor ? _chaseC.speedDistFactor.value : 0.022) +
      gDistShift;
    const cc = Math.cos(gs.chaseYaw),
      ss = Math.sin(gs.chaseYaw);
    const latGShift = Math.max(-0.22, Math.min(0.22, (veh.ay || 0) * 0.012));
    const ex = gs.cx + c * 0.2 * lb - cc * dist * lb - ss * latGShift;
    const ez = gs.cz + s * 0.2 * lb - ss * dist * lb + cc * latGShift;
    const effPitch = gs.chasePitch * lb;
    // En subida (effPitch > 0) elevar la cámara para ver por encima del techo y el alerón;
    // en bajada/rasante (effPitch < 0) elevar suavemente para ver la caída por delante del morro
    const climbLift =
      effPitch > 0
        ? Math.min(0.95, effPitch * 5.2)
        : Math.min(0.45, -effPitch * 2.2);
    const baseEyeH = _chaseC.eyeHeight
      ? Math.max(1.72, _chaseC.eyeHeight.value)
      : 1.72;
    const whlVib =
      typeof DamageSystem !== "undefined" && typeof DamageSystem.getWheelVibration === "function"
        ? DamageSystem.getWheelVibration(veh) * Math.min(1, (gs.speed || 0) / 14)
        : 0;
    const suspShake =
      ((veh.kerbJolt || 0) * 0.009 + (veh.bottoming || 0) * 0.014) *
        Math.sin((veh.time || 0) * 48) +
      whlVib * 0.014;
    let ey = gs.chaseY + baseEyeH + climbLift + suspShake;

    const minClr = Math.max(
      0.85,
      _chaseC.minGroundClearance ? _chaseC.minGroundClearance.value : 0.85,
    );
    if (typeof _gq !== "undefined" && typeof hfAtQ === "function") {
      _gq[0] = ex;
      _gq[1] = ez;
      hfAtQ(_gq);
      if (ey < _gq[6] + minClr) ey = _gq[6] + minClr;
    }

    let rl = -veh.ay * (_chaseC.rollFactor ? _chaseC.rollFactor.value : 0.004);
    const maxR = _chaseC.maxRoll ? _chaseC.maxRoll.value : 0.05;
    rl = rl < -maxR ? -maxR : rl > maxR ? maxR : rl;

    q[0] = ex;
    q[1] = ey;
    q[2] = ez;
    q[3] = gs.cx + c * 3.2 * lb;
    q[4] = gs.cy + 1.08 + effPitch * 3.8;
    q[5] = gs.cz + s * 3.2 * lb;
    // Apertura sutil de FOV por encima de 220 km/h (61.1 m/s) para potenciar la sensación de velocidad
    const hiFovBoost = gs.speed > 61.1 ? Math.min(0.095, (gs.speed - 61.1) * 0.0036) : 0;
    q[6] = 0.93 + (gs.speed < 50 ? gs.speed : 50) * 0.0042 + hiFovBoost;
    q[7] = rl;
  }
}

class BonnetCameraStrategy {
  constructor() {
    this.id = 1;
    this.name = "Bonnet";
  }

  update(gs, veh, dt, q, lb) {
    const B = gs.body;
    const hiFovBoost = gs.speed > 61.1 ? Math.min(0.075, (gs.speed - 61.1) * 0.003) : 0;
    const shakeY =
      ((veh.kerbJolt || 0) * 0.005 + (veh.bottoming || 0) * 0.008) *
      Math.sin((veh.time || 0) * 48);
    q[0] = B[0] * 0.5 + B[4] * (1.15 + shakeY) + B[12];
    q[1] = B[1] * 0.5 + B[5] * (1.15 + shakeY) + B[13];
    q[2] = B[2] * 0.5 + B[6] * (1.15 + shakeY) + B[14];
    q[3] = B[0] * 6.5 + B[4] * 0.52 + B[12];
    q[4] = B[1] * 6.5 + B[5] * 0.52 + B[13];
    q[5] = B[2] * 6.5 + B[6] * 0.52 + B[14];
    q[6] = 1.0 + hiFovBoost;
    q[7] = -(veh.gRoll + veh.roll) * 0.8;

    if (lb < 0) {
      // Vista hacia atrás desde portón trasero
      q[0] = B[0] * -2.0 + B[4] * 1.05 + B[12];
      q[1] = B[1] * -2.0 + B[5] * 1.05 + B[13];
      q[2] = B[2] * -2.0 + B[6] * 1.05 + B[14];
      q[3] = B[0] * -9.0 + B[4] * 0.6 + B[12];
      q[4] = B[1] * -9.0 + B[5] * 0.6 + B[13];
      q[5] = B[2] * -9.0 + B[6] * 0.6 + B[14];
      q[7] = -q[7];
    }
  }
}

class TvCameraStrategy {
  constructor() {
    this.id = 2;
    this.name = "TV";
  }

  update(gs, veh, dt, q, lb) {
    const c = Math.cos(gs.yaw),
      s = Math.sin(gs.yaw);
    let best = gs.tvCur,
      bd = 1e9;
    const n = gs.tvN,
      TV = gs.tvData;
    if (!n || n <= 0) {
      new ChaseCameraStrategy().update(gs, veh, dt, q, lb);
      return;
    }

    for (let i = 0; i < n; i++) {
      let d = TV[i * 4] - veh.s;
      const hl = TRK.L * 0.5;
      while (d > hl) d -= TRK.L;
      while (d < -hl) d += TRK.L;
      d = (d < 0 ? -d * 0.7 : d) - (i === gs.tvCur ? 14 : 0);
      if (d < bd) {
        bd = d;
        best = i;
      }
    }

    const cut = best !== gs.tvCur;
    gs.tvCur = best;
    const tx = TV[best * 4 + 1],
      ty = TV[best * 4 + 2],
      tz = TV[best * 4 + 3];
    const ld = 0.8 + gs.speed * 0.1;
    const ax = gs.cx + c * ld,
      ay = gs.cy + 0.75,
      az = gs.cz + s * ld;
    const dist = Math.sqrt(
      (ax - tx) * (ax - tx) + (ay - ty) * (ay - ty) + (az - tz) * (az - tz),
    );

    let fov = 2 * Math.atan(3.3 / dist);
    fov = fov < 0.04 ? 0.04 : fov > 0.62 ? 0.62 : fov;

    if (cut) {
      gs.tvAim[0] = ax;
      gs.tvAim[1] = ay;
      gs.tvAim[2] = az;
      gs.tvFov = fov;
      gs.cut = true;
    }

    const k = 1 - Math.exp(-dt * 16);
    gs.tvAim[0] += (ax - gs.tvAim[0]) * k;
    gs.tvAim[1] += (ay - gs.tvAim[1]) * k;
    gs.tvAim[2] += (az - gs.tvAim[2]) * k;
    gs.tvFov += (fov - gs.tvFov) * (1 - Math.exp(-dt * 3));

    q[0] = tx;
    q[1] = ty;
    q[2] = tz;
    q[3] = gs.tvAim[0];
    q[4] = gs.tvAim[1];
    q[5] = gs.tvAim[2];
    q[6] = gs.tvFov;
    q[7] = 0;
  }
}

class CockpitCameraStrategy {
  constructor() {
    this._headLon = 0;
    this._headLat = 0;
    this._lookApex = 0;
  }

  update(gs, veh, dt, q, lb) {
    const B = gs.body;
    const activeCar =
      typeof CARS !== "undefined" && CARS.active ? CARS.active : null;
    const cam = activeCar && activeCar.cockpitCam ? activeCar.cockpitCam : null;
    const kHead = 1 - Math.exp(-(dt || 1 / 60) * 11.0);
    const tgtLon = Math.max(-0.045, Math.min(0.045, -(veh.ax || 0) * 0.0038));
    const tgtLat = Math.max(-0.048, Math.min(0.048, -(veh.ay || 0) * 0.0042));
    this._headLon += (tgtLon - this._headLon) * kHead;
    this._headLat += (tgtLat - this._headLat) * kHead;

    // Look-to-Apex sutil del casco (hasta ~7° hacia el vértice según giro y guiñada)
    const tgtApex =
      lb > 0
        ? Math.max(-1.05, Math.min(1.05, (veh.steer || 0) * 1.45 + (veh.r || 0) * 0.35))
        : 0;
    this._lookApex += (tgtApex - this._lookApex) * (1 - Math.exp(-(dt || 1 / 60) * 7.5));

    const flatPeak = veh.flatspot ? Math.max(veh.flatspot[0], veh.flatspot[1]) : 0;
    const spdK = Math.min(1, (gs.speed || 0) / 25);
    const whlVib =
      typeof DamageSystem !== "undefined" && typeof DamageSystem.getWheelVibration === "function"
        ? DamageSystem.getWheelVibration(veh) * Math.min(1, (gs.speed || 0) / 12)
        : 0;
    const gVert =
      ((veh.kerbJolt || 0) * 0.0055 +
        (veh.bottoming || 0) * 0.008 +
        flatPeak * 0.0052 * spdK) *
        Math.sin((veh.time || 0) * 48) +
      whlVib * 0.011;

    const ex = (cam ? cam[0] : -0.15) + this._headLon;
    const ey = (cam ? cam[1] : 0.96) + gVert;
    const ez = (cam ? cam[2] : -0.34) + this._headLat;
    const tx = 8.0 * lb,
      ty = ey - 0.11 + gVert * 0.4,
      tz = ez + this._lookApex;
    q[0] = B[0] * ex + B[4] * ey + B[8] * ez + B[12];
    q[1] = B[1] * ex + B[5] * ey + B[9] * ez + B[13];
    q[2] = B[2] * ex + B[6] * ey + B[10] * ez + B[14];
    q[3] = B[0] * tx + B[4] * ty + B[8] * tz + B[12];
    q[4] = B[1] * tx + B[5] * ty + B[9] * tz + B[13];
    q[5] = B[2] * tx + B[6] * ty + B[10] * tz + B[14];
    const hiFovBoost = gs.speed > 61.1 ? Math.min(0.075, (gs.speed - 61.1) * 0.003) : 0;
    q[6] = 1.05 + hiFovBoost;
    // Lock-to-Horizon amortiguado: absorbe el 45% del balanceo de chasis como el oído interno
    q[7] = -(veh.gRoll * 0.55 + veh.roll * 0.45) * lb;
  }
}

class CameraSystem {
  constructor() {
    this.strategies = [
      new ChaseCameraStrategy(),
      new BonnetCameraStrategy(),
      new TvCameraStrategy(),
      new CockpitCameraStrategy(),
    ];
  }

  update(gs, veh, dt, camQ) {
    const lb = gs.keys & (typeof K_V !== "undefined" ? K_V : 16) ? -1 : 1;
    const strat = this.strategies[gs.cam] || this.strategies[0];
    strat.update(gs, veh, dt, camQ, lb);

    // Ajuste de sombras cascada para teleobjetivo TV
    if (typeof R !== "undefined" && R.casc) {
      R.casc.focusOn = gs.cam === 2;
      if (R.casc.focusOn) {
        R.casc.focus[0] = gs.cx;
        R.casc.focus[1] = gs.cy + 0.6;
        R.casc.focus[2] = gs.cz;
      }
    }

    if (typeof setCameraQ === "function") {
      setCameraQ();
    }
  }

  updateCamera(gs, veh, dt, camQ, lb) {
    const strat = this.strategies[gs.cam] || this.strategies[0];
    strat.update(
      gs,
      veh,
      dt,
      camQ,
      lb !== undefined
        ? lb
        : gs.keys & (typeof K_V !== "undefined" ? K_V : 16)
          ? -1
          : 1,
    );

    if (typeof R !== "undefined" && R.casc) {
      R.casc.focusOn = gs.cam === 2;
      if (R.casc.focusOn) {
        R.casc.focus[0] = gs.cx;
        R.casc.focus[1] = gs.cy + 0.6;
        R.casc.focus[2] = gs.cz;
      }
    }

    if (typeof setCameraQ === "function") {
      setCameraQ();
    }
  }
}

const cameraSystemInstance = new CameraSystem();

if (typeof window !== "undefined") {
  window.ChaseCameraStrategy = ChaseCameraStrategy;
  window.BonnetCameraStrategy = BonnetCameraStrategy;
  window.TvCameraStrategy = TvCameraStrategy;
  window.CameraSystem = CameraSystem;
  window.cameraSystemInstance = cameraSystemInstance;
}
if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    ChaseCameraStrategy,
    BonnetCameraStrategy,
    TvCameraStrategy,
    CameraSystem,
    cameraSystemInstance,
  };
}
