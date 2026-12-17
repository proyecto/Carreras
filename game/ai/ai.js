"use strict";
// Control de conducción, ritmo y tráfico. La trazada y la estrategia de boxes
// se calculan en ai-path.js y ai-pit.js, respectivamente.
const AI_CFG =
  typeof ConfigLoader !== "undefined"
    ? ConfigLoader.get("__CFG_GAME_AI", "../config/game/ai.json")
    : (typeof window !== "undefined" && window.__CFG_GAME_AI) ||
      (typeof require === "function"
        ? (() => {
            try {
              return require("../../config/game/ai.json");
            } catch {
              return {};
            }
          })()
        : {});
function _aiV(key, fb) {
  if (typeof ConfigLoader !== "undefined")
    return ConfigLoader.val(AI_CFG, "ai." + key, fb);
  const c = AI_CFG && AI_CFG.ai && AI_CFG.ai[key];
  return c && typeof c === "object" && "value" in c
    ? c.value
    : c !== undefined
      ? c
      : fb;
}
const _aiC = AI_CFG.ai || {};
const AI = { line: null, vt: null, kline: null, enabled: false, script: null };
// Conserva el punto de entrada usado por el arranque y el constructor de pista.
function aiBuild() {
  aiBuildPath();
}
const _ai = new Float64Array(5);
// Determina las entradas de control analógicas proporcionales (acelerador, freno y dirección)
function aiKeys(t, veh = VEH, vin = null) {
  if (!TRK || !TRK.N || !AI.line) return 0;
  const V = veh,
    N = TRK.N,
    ds = TRK.ds;
  const useAnalog =
    vin && typeof K_PAD !== "undefined" && typeof K_PADS !== "undefined";

  const emitAnalog = (thr, brk, steerNorm) => {
    if (useAnalog) {
      vin[0] = clamp(thr, 0, 1);
      vin[1] = clamp(brk, 0, 1);
      vin[2] = clamp(steerNorm, -1, 1);
      return K_PAD | K_PADS;
    }
    let k = 0;
    if (thr > 0.25) k |= K_W;
    else if (brk > 0.25) k |= K_S;
    if (steerNorm > 0.08) k |= K_D;
    else if (steerNorm < -0.08) k |= K_A;
    return k;
  };

  if (V.aiPitMode === "PARKED") {
    return emitAnalog(0, 1, 0);
  }

  const speed = Math.hypot(V.vx, V.vy),
    i0 = ((Math.floor(V.s / ds) % N) + N) % N;

  // Recuperación inteligente si un coche IA se queda bloqueado contra un muro
  if (veh !== VEH && !V.beached && (!V.aiPitMode || V.aiPitMode === "RACE")) {
    if (V.aiRevT > 0) {
      V.aiRevT = Math.max(0, V.aiRevT - 1 / 60);
      return emitAnalog(0, 0.7, V.d > 0 ? 0.8 : -0.8);
    }
    if (t > 2.5 && speed < _aiV("stuckSpeedMs", 1.2)) {
      V.aiStuckT = (V.aiStuckT || 0) + 1 / 60;
      if (V.aiStuckT > _aiV("stuckTriggerSec", 1.5)) {
        V.aiStuckT = 0;
        V.aiRevT = _aiV("stuckReverseSec", 1.1);
        return emitAnalog(0, 0.7, V.d > 0 ? 0.8 : -0.8);
      }
    } else {
      V.aiStuckT = 0;
    }
  }

  // Punto de mira adaptativo (compacto en chicanes, largo en rectas rápidas)
  const Ld = clamp(
      _aiV("lookaheadBase", 5.5) + speed * _aiV("lookaheadSpeedFactor", 0.28),
      _aiV("lookaheadBase", 5.5),
      _aiV("lookaheadMax", 22.0),
    ),
    ia = (i0 + Math.round(Ld / ds)) % N;
  const raceMargin = _aiV("raceWallMargin", 1.35);
  const maxL = Math.max(
    1.1,
    (TRK.roadL ? TRK.roadL[ia] : TRK.barL ? TRK.barL[ia] : TRK.hw) - raceMargin,
  );
  const maxR = Math.max(
    1.1,
    (TRK.roadR ? TRK.roadR[ia] : TRK.barR ? TRK.barR[ia] : TRK.hw) - raceMargin,
  );
  const slot = V.aiSlot || 0;
  const aggr =
    typeof V.aiAggression === "number" ? clamp(V.aiAggression, 0.1, 1.0) : 0.55;
  const brkSkill =
    typeof V.aiBraking === "number" ? clamp(V.aiBraking, 0.82, 1.08) : 0.98;
  const cons =
    typeof V.aiConsistency === "number"
      ? clamp(V.aiConsistency, 0.55, 1.0)
      : 0.9;
  const basePace =
    typeof V.aiPace === "number"
      ? clamp(V.aiPace, 0.8, 1.06)
      : veh === VEH
        ? 1.0
        : 0.97 + ((slot * 7) % 8) * 0.01;
  // Variación humana según consistencia (Tier S = metrónomo, Tier D = micro-errores ocasionales)
  const humanWave = Math.sin(t * 0.37 + slot * 2.13) * (1 - cons) * 0.055;
  const paceMul = clamp(basePace + humanWave, 0.78, 1.06);
  const prefBias = veh === VEH ? 0 : ((slot % 3) - 1) * 0.3;

  let targetD = clamp(AI.line[ia] + prefBias, -maxL, maxR);
  const pitGuidance = aiPitGuidance(V, slot, speed, targetD, maxL, maxR);
  targetD = pitGuidance.targetD;
  let aiSpeedCap = pitGuidance.aiSpeedCap;
  const inPitGuidance = pitGuidance.inPitGuidance;
  if (pitGuidance.parked) return emitAnalog(0, 1, 0);

  if (!inPitGuidance) {
    const racecraft = aiRacecraft({
      V,
      isPlayer: veh === VEH,
      t,
      speed,
      N,
      ds,
      i0,
      ia,
      maxL,
      maxR,
      aggr,
      targetD,
      aiSpeedCap,
    });
    targetD = racecraft.targetD;
    aiSpeedCap = racecraft.aiSpeedCap;
  }

  // Control direccional combinado Pure-Pursuit + feedforward de curvatura + contravolante
  trackPos(ia * ds, targetD, _ai);
  const dx = _ai[0] - V.x,
    dz = _ai[2] - V.z,
    c = Math.cos(V.yaw),
    s = Math.sin(V.yaw);
  const lx = dx * c + dz * s,
    lz = -dx * s + dz * c,
    distL = Math.max(1.5, Math.hypot(lx, lz)),
    eta = Math.atan2(lz, lx);
  let want = Math.atan((2 * VP.L * Math.sin(eta)) / distL);
  // Feedforward de ángulo de deriva en curva rápida + contravolante SOLO contra exceso de guiñada (no contra el giro nominal)
  const kRef = AI.kline[ia] || 0;
  const rExcess = V.r - V.vx * kRef;
  const slip = Math.atan2(V.vy, Math.max(V.vx, 4.0));
  want += clamp(kRef * V.vx * V.vx * 0.0015, -0.07, 0.07);
  want += clamp(slip * 0.45 - rExcess * 0.03, -0.22, 0.22);

  // Escala analógica exacta respecto a sMax de physics/physics.js (cero banda muerta, cero zigzagueo)
  const sMax = Math.min(
    0.6,
    Math.max(0.024, 0.6 / (1 + speed * 0.08 + speed * speed * 0.0028)),
  );
  const steerNorm = clamp(want / sMax, -1, 1);

  // Velocidad objetivo sin doble anticipación: AI.vt ya contiene la curva exacta de frenada
  // Pilotos con mayor `braking` (Tier S) frenan más tarde; novatos (Tier D) anticipan más
  let rawVt = AI.vt[i0];
  const brkLook = Math.max(3, Math.min(8, Math.round(5.0 / brkSkill)));
  for (let q = 1; q <= brkLook; q++) {
    rawVt = Math.min(rawVt, AI.vt[(i0 + q) % N]);
  }
  // paceMul diferencia claramente Tiers S/A/B/C/D tanto en recta (40%) como en curva (100%),
  // acotado a <= 1.015 para que los Tier S/A vayan al límite óptimo sin pasarse contra el muro
  const inFastTurn = Math.abs(AI.kline[i0]) > 0.002;
  const cornerW = clamp((76 - rawVt) / 26, inFastTurn ? 0.35 : 0, 1);
  const safePace = Math.min(1.04, paceMul);
  const wPace = 0.4 + 0.6 * cornerW;
  const effPace = 1.0 - wPace * (1.0 - safePace);
  const paceTarget = rawVt * effPace;
  const capped = aiSpeedCap < paceTarget;
  const vT = Math.min(aiSpeedCap, paceTarget);
  aiSpeedControl(rawVt, vT, speed, V.vx, capped, AI_SPEED_INPUTS);
  const thr = AI_SPEED_INPUTS[0];
  const brk = AI_SPEED_INPUTS[1];

  const sc = AI.script;
  if (sc && veh === VEH) {
    let k = emitAnalog(thr, brk, steerNorm);
    for (let i = 0; i < sc.length; i++) {
      const e = sc[i];
      if (t >= e[0] && t < e[1]) {
        k |= e[2];
        if (e[3]) k &= ~e[3];
      }
    }
    return k;
  }
  return emitAnalog(thr, brk, steerNorm);
}
