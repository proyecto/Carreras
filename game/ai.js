"use strict";
// ---- 42_ai.js
// Trazada ideal y piloto automático. La IA utiliza las mismas entradas que el jugador;
// se utiliza para trazar vueltas guiadas y demostraciones automáticas.
const AI_CFG =
  (typeof window !== "undefined" && window.__CFG_GAME_AI) ||
  (typeof require === "function"
    ? (() => {
        try {
          return require("../config/game/ai.json");
        } catch {
          return {};
        }
      })()
    : {});
const _aiC = AI_CFG.ai || {};
const AI = { line: null, vt: null, kline: null, enabled: false, script: null };
function aiBuild() {
  const N = TRK.N,
    ds = TRK.ds,
    hw = TRK.hw,
    margin = _aiC.trackMargin ? _aiC.trackMargin.value : 1.65;
  const limL = new Float64Array(N),
    limR = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const rL = TRK.roadL ? TRK.roadL[i] : (TRK.barL ? TRK.barL[i] : hw + 0.65);
    const rR = TRK.roadR ? TRK.roadR[i] : (TRK.barR ? TRK.barR[i] : hw + 0.65);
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
  // Perfil de velocidad: límite lateral realista, seguido de 3 pases de frenada anticipada
  const aLat = _aiC.maxLatAccel ? Math.min(10.5, _aiC.maxLatAccel.value) : 10.4;
  const aBrk = _aiC.maxBrakeAccel ? Math.min(7.1, _aiC.maxBrakeAccel.value) : 7.0;
  const vMax = _aiC.maxSpeed ? _aiC.maxSpeed.value : 62;
  for (let i = 0; i < N; i++) {
    let k = 0;
    for (let q = -4; q <= 4; q++)
      k = Math.max(k, Math.abs(kl[(i + q + N) % N]));
    vt[i] = Math.min(vMax, Math.sqrt(aLat / Math.max(k, 1e-4)));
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
// Determina las entradas de control en función del estado actual del vehículo
function aiKeys(t, veh = VEH) {
  if (!TRK || !TRK.N || !AI.line) return 0;
  const V = veh,
    N = TRK.N,
    ds = TRK.ds;
  if (V.aiPitMode === "PARKED") return K_S;

  let keys = 0;
  const speed = Math.hypot(V.vx, V.vy),
    i0 = ((Math.floor(V.s / ds) % N) + N) % N;

  // Recuperación inteligente si un coche IA se queda atascado contra un muro (sin estar empanzado en grava)
  if (veh !== VEH && !V.beached && (!V.aiPitMode || V.aiPitMode === "RACE")) {
    if (V.aiRevT > 0) {
      V.aiRevT = Math.max(0, V.aiRevT - 1 / 60);
      return K_S | (V.d > 0 ? K_D : K_A);
    }
    if (t > 2.5 && speed < 1.2) {
      V.aiStuckT = (V.aiStuckT || 0) + 1 / 60;
      if (V.aiStuckT > 1.5) {
        V.aiStuckT = 0;
        V.aiRevT = 1.1;
        return K_S | (V.d > 0 ? K_D : K_A);
      }
    } else {
      V.aiStuckT = 0;
    }
  }

  // Punto de mira adaptativo sobre la trazada (evita zigzagueo en recta y clava ápices en curva)
  const Ld = clamp(6.0 + speed * 0.42, 6.0, 34.0),
    ia = (i0 + Math.round(Ld / ds)) % N;
  const maxL = Math.max(
    1.2,
    (TRK.roadL ? TRK.roadL[ia] : TRK.barL ? TRK.barL[ia] : TRK.hw) - 1.45,
  );
  const maxR = Math.max(
    1.2,
    (TRK.roadR ? TRK.roadR[ia] : TRK.barR ? TRK.barR[ia] : TRK.hw) - 1.45,
  );
  const slot = V.aiSlot || 0;
  const paceMul = veh === VEH ? 1.0 : 0.94 + ((slot * 7) % 10) * 0.01;
  const prefBias = veh === VEH ? 0 : (((slot % 3) - 1) * 0.35);

  let targetD = clamp(AI.line[ia] + prefBias, -maxL, maxR);
  let aiSpeedCap = 1e9;
  let inPitGuidance = false;

  // Vuelta extra tras terminar carrera -> entrada a boxes y aparcamiento en su cajón
  if (
    (V.aiPitMode === "COOLDOWN" || V.aiPitMode === "PIT_IN") &&
    typeof PitSystem !== "undefined" &&
    TRK.pit &&
    typeof TRK.pit.entryS === "number"
  ) {
    const pit = TRK.pit;
    const stall = PitSystem.getRivalStall(slot, TRK);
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
      if (pq.inPitZone) {
        const limMs = (pit.speedLimitKmh || 80) / 3.6;
        aiSpeedCap = limMs - 0.8;
        targetD = dToStall < 28 ? stall.d : stall.laneD;
        if (dToStall < 26) {
          aiSpeedCap = Math.max(
            0,
            Math.min(aiSpeedCap, Math.max(0, dToStall) * 0.55),
          );
        }
        if (dToStall <= 3.5 && dToStall >= -4.5 && speed < 2.2) {
          V.aiPitMode = "PARKED";
          return K_S;
        }
      } else if (pq.inCorridor) {
        targetD = stall.laneD;
        aiSpeedCap = Math.min(26.0, (pit.speedLimitKmh || 80) / 3.6 + 4.0);
      } else {
        const edgeSide =
          stall.side < 0 ? -maxL + 0.15 : maxR - 0.15;
        targetD = edgeSide;
        aiSpeedCap = 28.0;
      }
    }
  }

  // Conciencia real de tráfico multi-coche (jugador + todos los demás rivales):
  // frenada preventiva, adelantamiento por el hueco libre y respeto en paralelo
  if (!inPitGuidance) {
    let wantOff = 0;
    let leftBlocked = false;
    let rightBlocked = false;
    let closestAhead = 1e9;
    let blockingOther = null;

    const considerCar = (o) => {
      if (!o || o === V || o.aiPitMode === "PARKED") return;
      let sDiff = o.s - V.s;
      if (sDiff < -TRK.L * 0.5) sDiff += TRK.L;
      else if (sDiff > TRK.L * 0.5) sDiff -= TRK.L;
      if (sDiff < -6.5 || sDiff > 46) return;

      const dDiff = o.d - V.d;
      const oSpd = Math.hypot(o.vx || 0, o.vy || 0);

      // Coche en paralelo: dejar espacio lateral limpio (rueda a rueda sin engancharse)
      if (Math.abs(sDiff) < 5.5 && Math.abs(dDiff) < 3.0) {
        if (dDiff < 0) leftBlocked = true;
        else rightBlocked = true;
        wantOff += dDiff < 0 ? 1.6 : -1.6;
        return;
      }

      // Coche delante en trayectoria
      if (sDiff > 2.5 && sDiff < 44) {
        if (Math.abs(o.d - targetD) < 2.5 || Math.abs(dDiff) < 2.35) {
          if (sDiff < closestAhead) {
            closestAhead = sDiff;
            blockingOther = { sDiff, d: o.d, spd: oSpd };
          }
          // Frenada anticipada proporcional a distancia de seguridad para no embestir por detrás
          const safeGap = 7.5 + speed * 0.18;
          if (sDiff < safeGap + 14) {
            const vSafe = oSpd + Math.max(0, (sDiff - safeGap) * 0.7);
            aiSpeedCap = Math.min(aiSpeedCap, vSafe);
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

    if (blockingOther && blockingOther.sDiff < 34) {
      const roomL = blockingOther.d - -maxL;
      const roomR = maxR - blockingOther.d;
      const canL = !leftBlocked && roomL > 2.6;
      const canR = !rightBlocked && roomR > 2.6;
      if (canL && (!canR || roomL >= roomR)) {
        wantOff = Math.min(wantOff, blockingOther.d - 2.85 - targetD);
      } else if (canR) {
        wantOff = Math.max(wantOff, blockingOther.d + 2.85 - targetD);
      }
    }

    // Suavizado temporal del desplazamiento lateral para cambios de carril limpios sin bandazos
    const prevOff = V.aiLaneOff || 0;
    V.aiLaneOff = prevOff + clamp(wantOff - prevOff, -0.18, 0.18);
    targetD = clamp(targetD + V.aiLaneOff, -maxL, maxR);

    // Si se sale del asfalto, reducir ritmo y volver suavemente a la pista sin trompear
    const curEdgeL = TRK.roadL ? TRK.roadL[i0] : TRK.hw;
    const curEdgeR = TRK.roadR ? TRK.roadR[i0] : TRK.hw;
    if (V.d < -curEdgeL - 0.3 || V.d > curEdgeR + 0.3) {
      aiSpeedCap = Math.min(aiSpeedCap, 21.0);
      targetD = clamp(targetD, -curEdgeL + 1.5, curEdgeR - 1.5);
    }
  }

  trackPos(ia * ds, targetD, _ai);
  const dx = _ai[0] - V.x,
    dz = _ai[2] - V.z,
    c = Math.cos(V.yaw),
    s = Math.sin(V.yaw);
  const lx = dx * c + dz * s,
    lz = -dx * s + dz * c,
    eta = Math.atan2(lz, lx);
  let want = Math.atan((2 * VP.L * Math.sin(eta)) / Math.max(1.5, Math.hypot(lx, lz)));
  const slip = Math.atan2(V.vy, Math.max(V.vx, 4.0));
  want += clamp(slip * 0.55 - V.r * 0.04, -0.24, 0.24);
  const err = want - V.steer,
    db = 0.012 + speed * 0.00045;
  if (err > db) keys |= K_D;
  else if (err < -db) keys |= K_A;

  // Velocidad objetivo anticipada dinámica según velocidad actual (hasta ~75 m por delante)
  let vT = aiSpeedCap;
  const lookSteps = Math.max(8, Math.min(32, Math.round((speed * 1.15) / ds)));
  for (let q = 0; q <= lookSteps; q += 2) {
    vT = Math.min(vT, AI.vt[(i0 + q) % N] * paceMul);
  }
  const sc = AI.script;
  if (speed < vT - 0.4) {
    if (!(keys & K_S)) keys |= K_W;
  } else if (speed > vT + 1.0) {
    keys |= K_S;
  } else if (speed < vT + 0.25 && (V.steps & 1)) {
    if (!(keys & K_S)) keys |= K_W;
  }
  // Secuencia: eventos temporizados (freno de mano, cambios de cámara)
  if (sc && veh === VEH)
    for (let i = 0; i < sc.length; i++) {
      const e = sc[i];
      if (t >= e[0] && t < e[1]) {
        keys |= e[2];
        if (e[3]) keys &= ~e[3];
      }
    }
  return keys;
}
