"use strict";
// ---- 42_ai.js
// Trazada ideal y piloto automático. La IA utiliza las mismas entradas que el jugador;
// se utiliza para trazar vueltas guiadas y demostraciones automáticas.
const AI_CFG =
  typeof ConfigLoader !== "undefined"
    ? ConfigLoader.get("__CFG_GAME_AI", "../config/game/ai.json")
    : (typeof window !== "undefined" && window.__CFG_GAME_AI) ||
      (typeof require === "function"
        ? (() => {
            try {
              return require("../config/game/ai.json");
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
function aiBuild() {
  const N = TRK.N,
    ds = TRK.ds,
    hw = TRK.hw,
    margin = _aiV("trackMargin", 1.65);
  const limL = new Float64Array(N),
    limR = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const rL = TRK.roadL ? TRK.roadL[i] : TRK.barL ? TRK.barL[i] : hw + 0.65;
    const rR = TRK.roadR ? TRK.roadR[i] : TRK.barR ? TRK.barR[i] : hw + 0.65;
    limL[i] = -Math.max(1.2, rL - margin);
    limR[i] = Math.max(1.2, rR - margin);
  }
  const o = new Float64Array(N),
    px = new Float64Array(N),
    pz = new Float64Array(N);
  const upd = (i) => {
    px[i] = TRK.x[i] - TRK.tz[i] * o[i];
    pz[i] = TRK.z[i] + TRK.tx[i] * o[i];
  };
  if (TRK.aiLine && TRK.aiLine.length === N) {
    for (let i = 0; i < N; i++) {
      o[i] = clamp(TRK.aiLine[i], limL[i], limR[i]);
      upd(i);
    }
  } else {
    for (let i = 0; i < N; i++) upd(i);
    // Minimiza la curvatura (energía de 2ª diferencia) mediante descenso de gradiente
    for (const k of [16, 8, 4]) {
      const M = Math.max(4, Math.floor(N / k)),
        id = new Int32Array(M),
        oo = new Float64Array(M),
        qx = new Float64Array(M),
        qz = new Float64Array(M),
        dx = new Float64Array(M),
        dz = new Float64Array(M);
      for (let j = 0; j < M; j++) {
        id[j] = Math.round((j * N) / M) % N;
        oo[j] = o[id[j]];
      }
      const iters = k === 16 ? 9000 : k === 8 ? 3000 : 800;
      for (let it = 0; it < iters; it++) {
        for (let j = 0; j < M; j++) {
          const i = id[j];
          qx[j] = TRK.x[i] - TRK.tz[i] * oo[j];
          qz[j] = TRK.z[i] + TRK.tx[i] * oo[j];
        }
        for (let j = 0; j < M; j++) {
          const a = (j - 1 + M) % M,
            b = (j + 1) % M;
          dx[j] = qx[a] - 2 * qx[j] + qx[b];
          dz[j] = qz[a] - 2 * qz[j] + qz[b];
        }
        for (let j = 0; j < M; j++) {
          const a = (j - 1 + M) % M,
            b = (j + 1) % M,
            i = id[j];
          const gx = dx[a] - 2 * dx[j] + dx[b],
            gz = dz[a] - 2 * dz[j] + dz[b];
          oo[j] = clamp(
            oo[j] - 0.05 * (gx * -TRK.tz[i] + gz * TRK.tx[i]),
            limL[i],
            limR[i],
          );
        }
      }
      for (let i = 0; i < N; i++) {
        const u = (i * M) / N,
          j = Math.floor(u) % M,
          f = u - Math.floor(u);
        o[i] = clamp(oo[j] + (oo[(j + 1) % M] - oo[j]) * f, limL[i], limR[i]);
      }
    }
    for (let i = 0; i < N; i++) upd(i);
  }
  // Suaviza y almacena
  const line = (AI.line = new Float32Array(N)),
    kl = (AI.kline = new Float32Array(N)),
    vt = (AI.vt = new Float32Array(N));
  for (let i = 0; i < N; i++) {
    let s = 0,
      w = 0;
    for (let q = -6; q <= 6; q++) {
      const g = Math.exp((-q * q) / 18);
      s += o[(i + q + N) % N] * g;
      w += g;
    }
    line[i] = clamp(s / w, limL[i], limR[i]);
  }
  for (let i = 0; i < N; i++) {
    o[i] = line[i];
    upd(i);
  }
  TRK.line = line;
  for (let i = 0; i < N; i++) {
    const a = (i - 4 + N) % N,
      b = (i + 4) % N;
    const x1 = px[i] - px[a],
      z1 = pz[i] - pz[a],
      x2 = px[b] - px[i],
      z2 = pz[b] - pz[i];
    const cr = x1 * z2 - z1 * x2,
      l1 = Math.hypot(x1, z1),
      l2 = Math.hypot(x2, z2),
      l3 = Math.hypot(px[b] - px[a], pz[b] - pz[a]);
    kl[i] = (2 * cr) / (l1 * l2 * l3 + 1e-9);
  }
  // Perfil de velocidad GT3 leído desde config/game/ai.json (con física de peralte real)
  const aLat = _aiV("maxLatAccel", 16.2);
  const aBrk = _aiV("maxBrakeAccel", 15.0);
  const vMax = _aiV("maxSpeed", 98.0);
  for (let i = 0; i < N; i++) {
    let k = 0;
    let kSigned = kl[i];
    for (let q = -3; q <= 3; q++) {
      const kq = kl[(i + q + N) % N];
      if (Math.abs(kq) > k) {
        k = Math.abs(kq);
        kSigned = kq;
      }
    }
    const bankHere = TRK.bank ? TRK.bank[i] : 0;
    let effALat = aLat;
    if (Math.abs(bankHere) > 1e-4 && k > 1e-5) {
      // Peralte favorable cuando signo(kl) === signo(bank) (exterior más alto: gravedad + carga normal extra)
      const bSign = kSigned * bankHere >= 0 ? 1 : -1;
      const tanB = Math.min(0.75, Math.abs(bankHere)) * bSign;
      effALat = Math.max(4.0, aLat + 6.5 * tanB);
    }
    vt[i] = Math.min(vMax, Math.sqrt(effALat / Math.max(k, 1e-4)));
  }
  for (let pass = 0; pass < 3; pass++)
    for (let i = N - 1; i >= 0; i--) {
      const nx = (i + 1) % N;
      const g = -9.81 * TRK.slope[i];
      vt[i] = Math.min(
        vt[i],
        Math.sqrt(vt[nx] * vt[nx] + 2 * Math.max(2, aBrk + g) * ds),
      );
    }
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
  let aiSpeedCap = 1e9;
  let inPitGuidance = false;

  // Cumplimiento automático de sanción Pass-Through para la IA:
  // entra por la boca respetando el muro diagonal, reduce a 80 km/h en el carril rápido SIN parar ni esperar,
  // y se reincorpora limpiamente por la salida de boxes.
  if (
    V.aiPitMode === "PASS_THROUGH" &&
    typeof PitSystem !== "undefined" &&
    TRK.pit &&
    typeof TRK.pit.entryS === "number"
  ) {
    const pit = TRK.pit;
    const pq = PitSystem.query(V.s, V.d, TRK);
    const dToEntry = PitSystem.circSignedDist(V.s, pit.entryS, TRK.L);
    const dToLane0 = PitSystem.circSignedDist(V.s, pit.laneS0, TRK.L);
    const dFromLane1 = PitSystem.circSignedDist(pit.laneS1, V.s, TRK.L);
    const side = pit.side < 0 ? -1 : 1;
    const wallD = pit.wallD || 15.5;
    const limMs = (pit.speedLimitKmh || 80) / 3.6;
    // 3 sub-carriles dentro del carril rápido de boxes para fluidez sin atascos si entran varios coches a la vez
    const desiredFastAbsD = wallD + 2.8 + (slot % 3) * 1.45;

    if (pq.inPitZone) {
      inPitGuidance = true;
      aiSpeedCap = limMs - 0.3;
      const safeOuter = Math.max(wallD + 2.2, (pq.outerLimit || wallD + 12) - 2.0);
      targetD = side * Math.min(desiredFastAbsD, safeOuter);
    } else if (pq.inCorridor) {
      inPitGuidance = true;
      if (dFromLane1 >= 0) {
        // Boca de salida de boxes: acelerar suavemente siguiendo el estrechamiento diagonal hacia la pista
        aiSpeedCap = limMs + 14.0;
        const exitSafeAbsD = Math.max(
          wallD - 2.5,
          Math.min(desiredFastAbsD, (pq.outerLimit || wallD + 12) - 2.2),
        );
        targetD = side * exitSafeAbsD;
      } else {
        // Boca de entrada de boxes: seguir la rampa diagonal sin chocar contra el muro interior ni el pitwall
        const safeOuter = Math.max(wallD - 2.0, (pq.outerLimit || wallD) - 2.2);
        const entryTargetAbsD =
          dToLane0 < 55
            ? Math.min(desiredFastAbsD, safeOuter)
            : Math.min(wallD + 1.8, safeOuter);
        targetD = side * entryTargetAbsD;
        // Frenada progresiva para llegar clavado a 80 km/h justo en la línea amarilla (laneS0)
        aiSpeedCap = Math.max(
          limMs,
          Math.min(limMs + 18.0, limMs + Math.max(0, dToLane0 - 8) * 0.22),
        );
      }
    } else if (dToEntry <= 220 && dToEntry >= -20) {
      inPitGuidance = true;
      // Bajar al arcén con las 4 ruedas por debajo de la línea naranja de compromiso antes de commitS
      targetD = side * (wallD - 2.4);
      aiSpeedCap = Math.max(
        limMs + 8.0,
        Math.min(58.0, limMs + 6.0 + Math.max(0, dToEntry) * 0.16),
      );
    }

    // Seguimiento fluido en carril rápido de boxes: mantener distancia segura sin detenerse nunca
    if (
      inPitGuidance &&
      typeof gridManagerInstance !== "undefined" &&
      gridManagerInstance &&
      Array.isArray(gridManagerInstance.rivals)
    ) {
      let minPitGap = 1e9;
      let leadPitSpd = 1e9;
      const checkPitLead = (o) => {
        if (!o || o === V || o.aiPitMode === "PARKED") return;
        const sDiff = PitSystem.circSignedDist(V.s, o.s, TRK.L);
        if (sDiff > 1.5 && sDiff < 24.0 && Math.abs(o.d - V.d) < 2.2) {
          if (sDiff < minPitGap) {
            minPitGap = sDiff;
            leadPitSpd = Math.hypot(o.vx || 0, o.vy || 0);
          }
        }
      };
      if (typeof VEH !== "undefined") checkPitLead(VEH);
      for (let r = 0; r < gridManagerInstance.rivals.length; r++) {
        checkPitLead(gridManagerInstance.rivals[r].veh);
      }
      if (minPitGap < 14.0) {
        const safeFollow = Math.max(
          6.0,
          leadPitSpd - Math.max(0, (7.5 - minPitGap) * 1.4),
        );
        aiSpeedCap = Math.min(aiSpeedCap, safeFollow);
      }
    }
  }

  // Vuelta extra tras terminar carrera -> entrada a boxes y aparcamiento en el box de SU equipo
  // (como máximo espera a su propio compañero si ocupa su mismo box; nunca a otros equipos)
  if (
    (V.aiPitMode === "COOLDOWN" || V.aiPitMode === "PIT_IN") &&
    typeof PitSystem !== "undefined" &&
    TRK.pit &&
    typeof TRK.pit.entryS === "number"
  ) {
    const pit = TRK.pit;
    const stall = PitSystem.getRivalStall(slot, TRK, V);
    if (V.aiPitMode === "COOLDOWN") {
      aiSpeedCap = 34.0;
      const doneExtra =
        (V.lapS || 0) - (V.cooldownStartLapS || 0) >= TRK.L * 0.65;
      const dToEntry = PitSystem.circSignedDist(V.s, pit.entryS, TRK.L);
      if (doneExtra && dToEntry <= 110 && dToEntry >= -40) {
        V.aiPitMode = "PIT_IN";
      }
    }
    if (V.aiPitMode === "PIT_IN" && stall) {
      inPitGuidance = true;
      const pq = PitSystem.query(V.s, V.d, TRK);
      const dToStall = PitSystem.circSignedDist(V.s, stall.s, TRK.L);
      const limMs = (pit.speedLimitKmh || 80) / 3.6;
      if (pq.inPitZone) {
        aiSpeedCap = limMs - 0.6;
        // Comprobar ÚNICAMENTE si el compañero del mismo equipo ocupa ya el box compartido
        let teammateInBox = false;
        if (
          V.teamId &&
          typeof gridManagerInstance !== "undefined" &&
          gridManagerInstance &&
          Array.isArray(gridManagerInstance.rivals)
        ) {
          for (let r = 0; r < gridManagerInstance.rivals.length; r++) {
            const o = gridManagerInstance.rivals[r].veh;
            if (
              o &&
              o !== V &&
              o.teamId === V.teamId &&
              Math.abs(PitSystem.circSignedDist(o.s, stall.s, TRK.L)) < 6.5 &&
              Math.hypot(o.vx || 0, o.vy || 0) < 3.0
            ) {
              teammateInBox = true;
              break;
            }
          }
        }
        const stopTargetS = teammateInBox ? dToStall - 6.5 : dToStall;
        targetD = stopTargetS < 28 ? stall.d : stall.laneD;
        if (stopTargetS < 26) {
          aiSpeedCap = Math.max(
            0,
            Math.min(aiSpeedCap, Math.max(0, stopTargetS) * 0.55),
          );
        }
        if (stopTargetS <= 3.5 && stopTargetS >= -4.5 && speed < 2.2) {
          if (!teammateInBox) {
            V.aiPitMode = "PARKED";
            return emitAnalog(0, 1, 0);
          }
          aiSpeedCap = 0;
        }
      } else if (pq.inCorridor) {
        const wallD = pit.wallD || 15.5;
        const safeOuter = Math.max(wallD - 2.0, (pq.outerLimit || wallD) - 2.2);
        targetD = stall.side * Math.min(Math.abs(stall.laneD), safeOuter);
        aiSpeedCap = Math.min(26.0, limMs + 4.0);
      } else {
        targetD = stall.side < 0 ? -maxL - 2.0 : maxR + 2.0;
        aiSpeedCap = 28.0;
      }
    }
  }

  // Conciencia real de tráfico multi-coche (jugador + todos los demás rivales):
  // pasillo libre lateral [freeL, freeR] + distancia física de frenada newtoniana
  if (!inPitGuidance) {
    let freeL = -maxL;
    let freeR = maxR;
    let closestAhead = 1e9;
    let blockingOther = null;
    let chaserBehind = null;
    let closestBehind = 1e9;

    const startRefT =
      typeof GAME !== "undefined" && typeof GAME.lightsOutTime === "number"
        ? GAME.lightsOutTime
        : typeof GAME !== "undefined" && typeof GAME.raceStartTime === "number"
          ? GAME.raceStartTime
          : 0;
    const tLaunch = Math.max(0, t - startRefT);

    // Estrategia inteligente de salida: en vez de lanzarse todos al interior en fila india,
    // cada piloto elige un carril inicial (especialmente los buenos pilotos que salen atrás,
    // que buscan el exterior limpio para remontar) y se funde suavemente hacia la trazada ideal.
    if (veh !== VEH) {
      const startDur = V.aiStartDur || 7.5;
      if (tLaunch < 0.45) {
        const holdW = 1.0 - tLaunch / 0.45;
        const laneHold = clamp(V.d, -maxL, maxR);
        targetD = targetD * (1 - holdW) + laneHold * holdW;
      } else if (tLaunch < startDur && typeof V.aiStartLane === "number") {
        // Peso pleno al principio y transición suave hacia la trazada ideal al final de la salida
        const fade = tLaunch < startDur * 0.65
          ? 1.0
          : 1.0 - (tLaunch - startDur * 0.65) / (startDur * 0.35);
        const startLaneD = clamp(V.aiStartLane, -maxL + 0.4, maxR - 0.4);
        targetD = targetD * (1 - fade) + startLaneD * fade;
      }
    }

    let crowdInAhead = 0;
    let crowdOutAhead = 0;

    const considerCar = (o) => {
      if (!o || o === V || o.aiPitMode === "PARKED") return;
      let sDiff = o.s - V.s;
      if (sDiff < -TRK.L * 0.5) sDiff += TRK.L;
      else if (sDiff > TRK.L * 0.5) sDiff -= TRK.L;
      if (sDiff < -22.0 || sDiff > 74) return;

      const dDiff = o.d - V.d;
      const oSpd = Math.hypot(o.vx || 0, o.vy || 0);

      // Coche perseguidor detrás (para defensa del interior antes de frenada/curva)
      if (sDiff < -2.6 && sDiff > -21.0 && Math.abs(dDiff) < 5.5) {
        const backDist = -sDiff;
        if (
          (oSpd > speed + 0.6 || backDist < 9.5) &&
          backDist < closestBehind
        ) {
          closestBehind = backDist;
          chaserBehind = { backDist, d: o.d, spd: oSpd };
        }
      }

      // Coche realmente en paralelo (solape longitudinal real ~5.4 m): prohibir invadir su carril
      if (sDiff > -5.4 && sDiff < 5.4) {
        if (dDiff < -0.1 && dDiff > -4.2) {
          freeL = Math.max(freeL, o.d + 2.35);
        } else if (dDiff > 0.1 && dDiff < 4.2) {
          freeR = Math.min(freeR, o.d - 2.35);
        }
      }

      // En zona de frenada fuerte o curva cerrada, ampliar conciencia lateral
      const inZone =
        Math.abs(AI.kline[ia]) > 0.011 ||
        AI.vt[(i0 + Math.min(16, Math.round((speed * 0.7) / ds))) % N] <
          speed * 0.84;
      const latTol = inZone ? 3.6 : 2.35;

      // Conteo de densidad de tráfico por carril delante (interior vs exterior) para abrirse antes de atascarse
      if (sDiff > 2.0 && sDiff < 55.0) {
        if (o.d < 0) crowdInAhead++;
        else crowdOutAhead++;
      }

      // Coche delante en trayectoria: detectar pronto (hasta 72 m) para abrirse sin levantar el pie
      if (sDiff > 1.2 && sDiff < 72) {
        if (
          Math.abs(dDiff) < latTol ||
          (sDiff < 46 && Math.abs(o.d - targetD) < latTol)
        ) {
          if (sDiff < closestAhead) {
            closestAhead = sDiff;
            blockingOther = { sDiff, d: o.d, spd: oSpd, dDiff, inZone };
          }
        }
      }
    };

    if (typeof VEH !== "undefined") considerCar(VEH);
    if (
      typeof gridManagerInstance !== "undefined" &&
      gridManagerInstance &&
      Array.isArray(gridManagerInstance.rivals)
    ) {
      for (let r = 0; r < gridManagerInstance.rivals.length; r++) {
        considerCar(gridManagerInstance.rivals[r].veh);
      }
    }

    // Lectura táctica de densidad en salida: si el interior está saturado (2+ coches), desviarse hacia el exterior libre
    if (veh !== VEH && tLaunch >= 0.45 && tLaunch < 10.0) {
      if (crowdInAhead >= 2 && crowdInAhead > crowdOutAhead && targetD < 1.5 && freeR > 2.0) {
        const altOut = Math.min(freeR - 0.4, Math.max(targetD + 3.8, 2.8 + aggr * 4.5));
        targetD = targetD * 0.45 + altOut * 0.55;
      } else if (crowdOutAhead >= 2 && crowdOutAhead > crowdInAhead && targetD > -1.5 && freeL < -2.0) {
        const altIn = Math.max(freeL + 0.4, Math.min(targetD - 3.8, -2.8 - aggr * 4.5));
        targetD = targetD * 0.45 + altIn * 0.55;
      }
    }

    // 1) Adelantamiento agresivo y decidido (config/game/ai.json)
    const curK = Math.abs(AI.kline[i0]);
    const aheadK = Math.abs(AI.kline[ia]);
    const slowRatio = _aiV("slowObstacleSpeedRatio", 0.82);
    const slowAbs = _aiV("slowObstacleAbsMs", 24.0);
    const isSlowObstacle =
      !!blockingOther &&
      (blockingOther.spd <
        Math.min(AI.vt[i0], Math.max(speed, 22)) * slowRatio ||
        blockingOther.spd < slowAbs);
    const straightCurv = _aiV("straightCurvMax", 0.016);
    const isStraightOrSweeper = curK < straightCurv && aheadK < straightCurv;
    let wantOff = 0;
    let passingClean = false;
    const overtakeDist = isSlowObstacle
      ? _aiV("overtakeSlowDist", 68.0)
      : _aiV("overtakeMaxDist", 48.0) +
        aggr * _aiV("overtakeAggrDistBonus", 14.0);
    const canOvertakeNow =
      tLaunch >= _aiV("overtakeLaunchMinSec", 0.35) &&
      (isStraightOrSweeper ||
        (isSlowObstacle && curK < _aiV("slowObstacleCurvMax", 0.028)) ||
        (tLaunch < 6.0 && curK < 0.018));
    if (blockingOther && blockingOther.sDiff < overtakeDist && canOvertakeNow) {
      const roomL = blockingOther.d - freeL;
      const roomR = freeR - blockingOther.d;
      const prefSide = V.aiPassSide || 0;
      const minRoom =
        isSlowObstacle || tLaunch < 6.0
          ? _aiV("overtakeMinRoomSlowM", 2.15)
          : _aiV("overtakeMinRoomM", 2.35);
      const passGap = _aiV("overtakeLateralOffset", 2.55);
      // Preferencia táctica: en salida o con interior más congestionado, favorecer el lado más despejado
      const scoreL = roomL - crowdInAhead * 1.4;
      const scoreR = roomR - crowdOutAhead * 1.4;
      if (
        (prefSide < 0 && roomL > minRoom - 0.15) ||
        (prefSide === 0 && roomL > minRoom && scoreL >= scoreR) ||
        (prefSide > 0 && roomR <= minRoom && roomL > minRoom)
      ) {
        const passD = Math.max(freeL + 0.15, blockingOther.d - passGap);
        wantOff = passD - targetD;
        V.aiPassSide = -1;
        passingClean = true;
      } else if (roomR > minRoom) {
        const passD = Math.min(freeR - 0.15, blockingOther.d + passGap);
        wantOff = passD - targetD;
        V.aiPassSide = 1;
        passingClean = true;
      } else {
        V.aiPassSide = 0;
      }
    } else if (!blockingOther) {
      V.aiPassSide = 0;
    }

    // Aplicar frenada newtoniana de seguimiento SOLO si NO hay hueco para adelantar
    // o si estamos a punto de embestir por detrás antes de terminar de salir del rebufo
    if (blockingOther) {
      const stillDirectlyBehind =
        Math.abs(blockingOther.dDiff) < _aiV("headwayOverlapLatM", 1.9);
      const needHeadwayBrake =
        !passingClean ||
        (blockingOther.sDiff < _aiV("headwayEmergencyDistM", 5.6) &&
          stillDirectlyBehind);
      if (needHeadwayBrake) {
        const minGap =
          (blockingOther.inZone ? 6.0 : 4.2) +
          speed * (blockingOther.inZone ? 0.14 : 0.08);
        const gap = blockingOther.sDiff - minGap;
        const brkDecel = _aiV("headwayBrakeDecel", 9.0);
        if (gap <= 0) {
          aiSpeedCap = Math.min(
            aiSpeedCap,
            Math.max(0, blockingOther.spd - Math.min(11.0, -gap * 2.0)),
          );
        } else {
          const vSafe = Math.sqrt(
            blockingOther.spd * blockingOther.spd + 2 * brkDecel * gap,
          );
          aiSpeedCap = Math.min(aiSpeedCap, vSafe);
        }
      }
    }

    // 2) Defensa del interior antes de curvas ("cubrir la trazada") modulada por agresividad del piloto
    if (V.aiDefendT > 0) V.aiDefendT = Math.max(0, V.aiDefendT - 1 / 60);
    const defendDistLimit = 10.0 + aggr * 12.0; // Tier D ~12 m, Tier S ~21 m
    if (
      !passingClean &&
      chaserBehind &&
      aggr >= 0.3 &&
      chaserBehind.backDist <= defendDistLimit &&
      t >= 4.5 &&
      Math.abs(AI.kline[i0]) < 0.0075 &&
      freeL <= freeR - 0.8
    ) {
      // Buscar dirección de la próxima curva entre 22 m y 90 m adelante
      let peakK = 0;
      const s0 = Math.max(4, Math.round(22 / ds));
      const s1 = Math.min(42, Math.round(90 / ds));
      for (let q = s0; q <= s1; q += 2) {
        const kq = AI.kline[(i0 + q) % N];
        if (Math.abs(kq) > Math.abs(peakK)) peakK = kq;
      }
      if (Math.abs(peakK) > 0.0065) {
        const turnSign = peakK > 0 ? 1 : -1; // >0 = derecha (+d), <0 = izquierda (-d)
        if (!V.aiDefendT || V.aiDefendSide === turnSign) {
          V.aiDefendSide = turnSign;
          V.aiDefendT = 1.4 + aggr * 0.9;
          const defShift = Math.min(2.4, (maxL + maxR) * (0.14 + aggr * 0.12));
          const defendD =
            turnSign > 0
              ? Math.min(maxR - 1.1, Math.max(targetD, AI.line[ia] + defShift))
              : Math.max(
                  -maxL + 1.1,
                  Math.min(targetD, AI.line[ia] - defShift),
                );
          wantOff = defendD - targetD;
        }
      }
    } else if (V.aiDefendT <= 0) {
      V.aiDefendSide = 0;
    }

    const prevOff = V.aiLaneOff || 0;
    const maxStep = passingClean
      ? _aiV("laneChangeStepPassBase", 0.36) +
        aggr * _aiV("laneChangeStepPassAggr", 0.18)
      : _aiV("laneChangeStepNormalBase", 0.14) + aggr * 0.08;
    V.aiLaneOff = prevOff + clamp(wantOff - prevOff, -maxStep, maxStep);
    targetD += V.aiLaneOff;

    // Respetar estrictamente el pasillo libre entre coches en paralelo
    if (freeL <= freeR) {
      targetD = clamp(targetD, freeL, freeR);
    } else {
      targetD = clamp((freeL + freeR) * 0.5, -maxL, maxR);
    }

    // Si se sale del asfalto, bajar ritmo y volver limpio a pista
    const curEdgeL = TRK.roadL ? TRK.roadL[i0] : TRK.hw;
    const curEdgeR = TRK.roadR ? TRK.roadR[i0] : TRK.hw;
    if (V.d < -curEdgeL - 0.2 || V.d > curEdgeR + 0.2) {
      aiSpeedCap = Math.min(aiSpeedCap, _aiV("offTrackSpeedCapMs", 22.0));
      targetD = clamp(targetD, -curEdgeL + 1.6, curEdgeR - 1.6);
    }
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

  // Escala analógica exacta respecto a sMax de physics.js (cero banda muerta, cero zigzagueo)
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
  // paceMul modula el paso por curva (incluyendo curvas rápidas peraltadas para diferenciar Tier S vs C)
  const inFastTurn = Math.abs(AI.kline[i0]) > 0.002;
  const cornerW = clamp((76 - rawVt) / 26, inFastTurn ? 0.35 : 0, 1);
  const effPace = 1.0 - cornerW * (1.0 - paceMul);
  const vT = Math.min(aiSpeedCap, rawVt * effPace);

  // Acelerador al 100% en rectas y salida de curva; en curva rápida (>187 km/h) modular gas sin frenazos bruscos
  const vErr = vT - speed;
  let thr = 0,
    brk = 0;
  if (rawVt > 60 && vErr > -0.2) {
    thr = 1.0;
  } else if (vErr > 0.05) {
    thr = clamp(vErr * 1.6, 0.35, 1.0);
  } else if (rawVt > 52 && vErr > -2.8) {
    thr = clamp(0.82 + vErr * 0.32, 0.0, 0.88);
  } else if (vErr < -0.35) {
    brk = clamp(-vErr * 0.78, 0.18, 1.0);
    if (V.vx < 1.2) brk = 0;
  } else {
    thr = 0.65;
  }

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
