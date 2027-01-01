"use strict";
function sndProcessVehicle(C, m) {
  const { sr, PI, ctl, st, F, Z, wA, wB, sL, sR, t1, t2, oL, L2, R2, cb, rnd16, svf, K20, K30, K50 } = C;
  const { SQ, SQP, SQJ, SQW, SQA, GUST, LOO, KRB, KPH, HIT, HITE } = C.idx;
  const { spd, dg, dp, dist, lsp, view } = C;
  // ---- Neumáticos progresivos en 3 etapas (estilo Assetto Corsa):
  // 1) Scrub temprano (goma cargando en apoyo) -> 2) Singing al límite de agarre -> 3) Chillido saturado en deriva/bloqueo
  for (let s = 0; s < 2; s++) {
    const tgt = ctl[5 + s] * 0.001,
      a = (st[SQ + s] += (tgt - st[SQ + s]) * (tgt > st[SQ + s] ? K20 : K30)),
      o = s ? sR : sL,
      w = s ? wB : wA;
    if (a < 0.005) {
      st[SQ + s] = tgt > 0 ? a : 0;
      o.fill(0);
      continue;
    }
    const spNorm = spd < 35 ? spd / 35 : 1;
    // Etapa 1: rumor de goma cargando (scrub) desde slip ~0.035
    const scrub = Math.max(0, Math.min(1, (a - 0.03) / 0.22));
    // Etapa 2: canto progresivo al límite de agarre desde slip ~0.12
    const sing = Math.max(0, Math.min(1, (a - 0.11) / 0.32));
    // Etapa 3: saturación de pérdida de adherencia / bloqueo desde slip ~0.32
    const slide = Math.max(0, Math.min(1, (a - 0.32) / 0.45));

    const j =
        (st[SQJ + s] += ((rnd16() / 32768 - 1) * 0.075 - st[SQJ + s]) * 0.18) +
        (st[SQW + s] += ((rnd16() / 32768 - 1) * 1.9 - st[SQW + s]) * 0.004),
      env = (st[SQA + s] += (rnd16() / 65536 - st[SQA + s]) * 0.055);

    // Tono del canto de neumático (sube de frecuencia y mordiente con el deslizamiento)
    const f =
        ((660 + 440 * sing + 180 * slide) *
          (0.84 + 0.24 * spNorm) *
          (s ? 1.065 : 1) *
          (1 + j) *
          dp) /
        sr;
    const gSing =
      Math.pow(sing, 1.35) * (0.48 + 0.95 * env) * (0.28 + 0.16 * slide) * dg;
    const gScrub = scrub * (1 - 0.35 * slide) * 0.42 * dg;
    const gFric = (Math.pow(sing, 0.9) * 0.32 + slide * 0.45) * dg;

    let ph = st[SQP + s];
    for (let i = 0; i < m; i++) {
      ph += f;
      if (ph >= 1) ph -= 1;
      const q = Math.sin(6.283185307 * ph);
      // Armónicos progresivos: suave al límite, más áspero en deriva fuerte/bloqueo
      const harm =
        q +
        (0.28 + 0.25 * slide) * (1 - 2 * q * q) +
        (0.06 + 0.16 * slide) * (3 * q - 4 * q * q * q);
      t1[i] = harm * gSing;
      t2[i] = w[i] * gFric;
      o[i] = w[i] * gScrub;
    }
    st[SQP + s] = ph;
    // Filtro de scrub temprano (520..880 Hz según carga)
    const scrubHz = 520 + 360 * scrub;
    F[(37 + s) * 3] = 2 * Math.sin((PI * scrubHz) / sr);
    svf(o, t1, m, 37 + s, 1, 1);
    // Filtro de fricción aguda en deslizamiento/bloqueo
    svf(t2, t1, m, 8 + s, 1, 1);
    o.set(t1);
  }
  // ---- Bus del coche hacia el oyente: absorción por distancia
  const air = 15000 / (1 + dist * 0.02);
  F[90] = F[93] =
    2 * Math.sin((PI * (air < sr * 0.16 ? air : sr * 0.16)) / sr);
  // ---- Viento y rodadura según velocidad
  const gust = (st[GUST] += (rnd16() / 65536 - st[GUST]) * 0.004),
    wv = lsp / 42,
    wg = wv * wv * (0.7 + 0.6 * gust) * (view === 1 ? 0.85 : 0.6),
    wf = 2 * Math.sin((PI * (260 + 21 * lsp)) / sr);
  F[30] = F[33] = wf;
  F[32] = F[35] = wg;
  svf(wA, L2, m, 10, 1, 0);
  svf(wB, R2, m, 11, 1, 0);
  const rv = spd / 40;
  F[36] = 2 * Math.sin((PI * (130 + 9 * spd)) / sr);
  F[38] = Math.pow(rv, 1.3) * 0.5 * dg;
  for (let i = 0; i < m; i++) t1[i] = wA[i] - wB[i];
  svf(t1, cb, m, 12, 0, 0);
  const rawLoo = ctl[7];
  const isGravel = rawLoo >= 1000;
  const looTgt = (isGravel ? rawLoo - 1000 : rawLoo) * 0.001;
  const loo = (st[LOO] += (looTgt - st[LOO]) * K50);
  if (loo > 0.003) {
    F[41] = loo * (isGravel ? 0.68 : 0.5) * dg;
    svf(wB, cb, m, 13, 1, 1);
    const dn = (isGravel ? 0.012 : 0.004) + (isGravel ? 0.036 : 0.02) * loo;
    const pingGain = isGravel ? 4.4 : 3.0;
    for (let i = 0; i < m; i++) t2[i] = (wA[i] > 1 - dn ? 1 : 0) * loo * pingGain;
    F[44] = dg;
    svf(t2, cb, m, 14, 1, 1);
  }
  const rawKrb = ctl[8];
  const isSausage = rawKrb >= 1000;
  const krbTgt = (isSausage ? rawKrb - 1000 : rawKrb) * 0.001;
  const krb = (st[KRB] += (krbTgt - st[KRB]) * K20);
  if (krb > 0.003 || Z[30] > 1e-5 || Z[30] < -1e-5) {
    let kp = st[KPH];
    const pitchSpacing = isSausage ? 1.15 : 0.6;
    const kf = spd / pitchSpacing / sr;
    const pulseGain = isSausage ? 10.5 : 7.0;
    for (let i = 0; i < m; i++) {
      kp += kf;
      if (kp >= 1) {
        kp -= 1;
        t2[i] = krb * pulseGain;
      } else t2[i] = isSausage && kp < 0.14 ? krb * 2.2 : 0;
    }
    st[KPH] = kp;
    F[47] = dg * (isSausage ? 1.35 : 1.0);
    F[50] = dg * (isSausage ? 0.35 : 0.5);
    svf(t2, cb, m, 15, 1, 1);
    svf(t2, cb, m, 16, 1, 1);
  }
  // Agua golpeando pasos de rueda y spray en mojado (ctl[15] = humedad 0..1000)
  const wetAmt = ctl[15] * 0.001;
  if (wetAmt > 0.03 && spd > 4.0) {
    const wetSpd = Math.min(1.3, spd / 55.0);
    const splashG = wetAmt * wetSpd * wetSpd * 0.24 * dg;
    for (let i = 0; i < m; i++) {
      const droplet = wA[i] * wB[i];
      L2[i] += (wA[i] * 0.6 + droplet * 0.4) * splashG;
      R2[i] += (wB[i] * 0.6 - droplet * 0.4) * splashG;
      cb[i] += droplet * splashG * 0.55;
    }
  }
  const hits = ctl[14] | 0;
  if (hits !== st[HIT]) {
    st[HIT] = hits;
    if (st[HITE] < 0.05) st[HITE] = 1;
  }
  let he = st[HITE];
  if (he > 1e-4) {
    for (let i = 0; i < m; i++) {
      t2[i] = wA[i] * he * he;
      he *= 0.9984;
    }
    st[HITE] = he < 0.01 ? 0 : he;
    F[53] = 2.2 * dg;
    F[56] = 0.7 * dg;
    svf(t2, cb, m, 17, 0, 1);
    svf(t2, cb, m, 18, 1, 1);
  }
}
