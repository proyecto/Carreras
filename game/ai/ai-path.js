"use strict";

// Construye la trazada ideal, su curvatura y el perfil de velocidad de la IA.
function aiBuildPath() {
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
  // Perfil de velocidad GT3 realista (agarre mecánico + peralte + frenada alcanzable sin pasarse de largo)
  const aLat = Math.min(12.2, Math.max(10.0, _aiV("maxLatAccel", 12.2)));
  const aBrk = Math.min(11.2, Math.max(9.5, _aiV("maxBrakeAccel", 11.2)));
  const vMax = Math.max(102.0, _aiV("maxSpeed", 102.0));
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
      // Peralte favorable: gravedad (9.81 * tanB) + incremento de carga normal sobre neumáticos
      const bSign = kSigned * bankHere >= 0 ? 1 : -1;
      const tanB = Math.min(0.75, Math.abs(bankHere)) * bSign;
      effALat = Math.max(4.0, aLat + 10.5 * tanB);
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
