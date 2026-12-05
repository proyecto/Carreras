"use strict";
function sndProcessEnvironment(C, m) {
  const { sr, PI, ctl, st, F, Z, BI, wA, wB, t1, t2, L4, R4, L5, R5, trackAmbient, rnd16, svf, K200, birdStart, birdNote } = C;
  const { FOL, TM, NEXT, BV, CRW, CPN, CRE } = C.idx;
  const { spd, dg } = C;
  // ---- Ambiente: follaje, viento y pájaros (configurado por trackAmbient)
  const fol = (st[FOL] += (rnd16() / 65536 - st[FOL]) * 0.0015),
    fg = 0.024 * (0.5 + fol) * trackAmbient.foliage,
    tm = (st[TM] += m),
    ts = tm / sr;
  F[59] = fg;
  F[62] = fg;
  svf(wA, L4, m, 19, 1, 0);
  svf(wB, R4, m, 20, 1, 0);
  const cic = trackAmbient.cicadas;
  const c1 = Math.sin(ts * 0.48),
    c2 = Math.sin(ts * 0.37 + 2),
    a1 = c1 > 0 ? c1 * c1 * 0.07 * cic : 0,
    a2 = c2 > 0 ? c2 * c2 * 0.055 * cic : 0;
  if (a1 > 1e-5) {
    for (let i = 0; i < m; i++) {
      const q = Math.sin(ts * 327 + (i * 327) / sr);
      t1[i] = wA[i] * q * q * a1;
    }
    svf(t1, t2, m, 21, 1, 0);
    for (let i = 0; i < m; i++) {
      L4[i] += t2[i] * 0.8;
      R4[i] += t2[i] * 0.3;
    }
  }
  if (a2 > 1e-5) {
    for (let i = 0; i < m; i++) {
      const q = Math.sin(ts * 270 + (i * 270) / sr);
      t1[i] = wB[i] * q * q * a2;
    }
    svf(t1, t2, m, 22, 1, 0);
    for (let i = 0; i < m; i++) {
      L4[i] += t2[i] * 0.25;
      R4[i] += t2[i] * 0.8;
    }
  }
  if (trackAmbient.birds > 0 && (st[NEXT] -= m) <= 0) {
    st[NEXT] = (0.35 + 2.4 * (rnd16() / 65536)) * sr;
    birdStart();
  }
  for (let v = 0; v < 3; v++) {
    if (BI[v * 2] <= 0) continue;
    const b = BV + v * 10,
      dur = st[b + 1],
      f0 = st[b + 2],
      df = st[b + 3] - f0,
      vd = st[b + 5],
      a = st[b + 8] * trackAmbient.birds,
      pan = st[b + 9],
      idur = 1 / dur;
    let t = st[b],
      ph = st[b + 6];
    if (t < 0) {
      t += m;
      st[b] = t;
      if (t >= 0) birdNote(v);
      continue;
    } // Pausa entre trinos
    for (let i = 0; i < m && t < dur; i++, t++) {
      const u = t * idur,
        e = u < 0.2 ? u * 5 : (1 - u) * 1.25,
        f = f0 + df * u + (vd ? vd * Math.sin((t * 190) / sr) : 0);
      ph += f / sr;
      if (ph >= 1) ph -= 1;
      const q = Math.sin(6.283185307 * ph),
        y =
          (q + 0.2 * (1 - 2 * q * q)) *
          e *
          e *
          a *
          (vd ? 0.6 + 0.4 * Math.sin((t * 190) / sr) : 1);
      L4[i] += y * (1 - pan);
      R4[i] += y * pan;
    }
    st[b + 6] = ph;
    if (t >= dur) {
      if (--BI[v * 2] > 0) st[b] = -st[b + 4];
    } else st[b] = t;
  }
  // ---- Gradas: murmullo y aplausos según proximidad
  const crw =
    (st[CRW] += (ctl[12] * 0.001 - st[CRW]) * K200) * trackAmbient.crowd;
  if (crw > 0.004) {
    const cp = (st[CPN] += (ctl[13] * 0.001 - st[CPN]) * K200),
      sw = (st[CRE] += (rnd16() / 65536 - st[CRE]) * 0.003),
      cg =
        crw *
        (0.45 + 1.1 * sw) *
        (1 + 0.5 * (spd < 40 ? spd / 40 : 1)) *
        0.75,
      gl = cg * (1 - 0.6 * cp) * 0.5,
      gr = cg * (1 + 0.6 * cp) * 0.5;
    svf(wB, t1, m, 23, 1, 0);
    svf(wB, t1, m, 24, 1, 1);
    svf(wB, t1, m, 25, 1, 1);
    svf(wA, t2, m, 26, 1, 0);
    svf(wA, t2, m, 27, 1, 1);
    svf(wA, t2, m, 28, 1, 1);
    for (let i = 0; i < m; i++) {
      L5[i] = t1[i] * gl;
      R5[i] = t2[i] * gr;
    }
    const dn = 0.0035 * (0.4 + sw);
    for (let i = 0; i < m; i++)
      t1[i] = wA[i] < -1 + dn ? 9 * (0.3 + wB[i] * wB[i]) : 0;
    svf(t1, t2, m, 29, 1, 0);
    for (let i = 0; i < m; i++) {
      L5[i] += t2[i] * gl;
      R5[i] += t2[i] * gr;
    }
  } else {
    L5.fill(0);
    R5.fill(0);
  }
}
