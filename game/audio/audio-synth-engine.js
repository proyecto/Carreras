"use strict";
function sndProcessEngine(C, m, view) {
  const { sr, PI, ctl, st, F, Z, wA, wB, ex, ni, tk, eg, t1, t2, VG, carSound, rnd16, svf, K8, K20, K50, K200 } = C;
  const { RP, LD, FP, AMP, CYL, GP, SHT, DG, DP, SPD, LSP, CLK, TPH, EPH, GPH, PLD, BFT, BFN, BFE, BFCD, TFL, TFP, TBST, VGS } = C.idx;
  // ---- controles suavizados
  const gear = ctl[3] | 0;
  const prevGear = st[GP] | 0;
  const ldRaw = ctl[2] * 0.001;
  if (gear !== prevGear) {
    if (gear > 0 && prevGear > 0) {
      st[SHT] = 0.21 * sr;
      // Petardeos de escape: ráfaga al reducir marcha o detonación seca de corte de encendido al subir a altas RPM
      if (carSound.backfireGain > 0.05) {
        if (gear < prevGear && st[RP] > 2600) {
          st[BFN] = 2 + (rnd16() % 3);
          st[BFT] = Math.floor((0.06 + 0.07 * (rnd16() / 65536)) * sr);
          st[BFE] = 0.92 + 0.08 * (rnd16() / 65536);
        } else if (gear > prevGear && st[RP] > 5200 && ldRaw > 0.55) {
          // Corte de encendido secuencial GT3 (flat-shift bang)
          st[BFE] = 0.95;
        }
      }
    }
    st[CLK] = 1;
    st[GP] = gear;
  }
  const sht = st[SHT];
  if (sht > 0) st[SHT] = sht - m;
  const rp = (st[RP] +=
    ((ctl[1] < 600 ? 600 : ctl[1]) - st[RP]) * (sht > 0 ? K50 : K20 * 1.3));
  const ld = (st[LD] +=
    ((sht > 0 ? 0.04 : ldRaw) - st[LD]) * (sht > 0 ? K8 * 2 : K20));
  const pld = st[PLD];
  const ldDrop = pld - ldRaw;
  st[PLD] = pld + (ldRaw - pld) * K200;
  if (st[BFCD] > 0) st[BFCD] -= m;
  // Petardeos por corte brusco de gas (overrun) desde RPM medias/altas
  if (
    st[BFCD] <= 0 &&
    rp > 3200 &&
    ldDrop > 0.22 &&
    ldRaw < 0.22 &&
    carSound.backfireGain > 0.05
  ) {
    st[BFN] = 2 + (rnd16() % 4);
    st[BFT] = Math.floor((0.05 + 0.06 * (rnd16() / 65536)) * sr);
    st[BFE] = 0.85 + 0.15 * (rnd16() / 65536);
    st[BFCD] = Math.floor(0.42 * sr);
  }
  const dp = (st[DP] += (ctl[10] * 1e-4 - st[DP]) * K50),
    dist = ctl[9] * 0.1;
  const dg = (st[DG] +=
    (Math.pow(9 / (9 + (dist > 7 ? dist - 7 : 0)), 0.85) - st[DG]) * K20);
  const spd = (st[SPD] += (ctl[4] * 0.01 - st[SPD]) * K20),
    lsp = (st[LSP] += (ctl[11] * 0.01 - st[LSP]) * K50);
  for (let k = 0; k < 8; k++)
    st[VGS + k] += (VG[view * 8 + k] - st[VGS + k]) * K20;
  // ---- Motor: pulsos de presión acústica y resonancias agnósticas del vehículo (carSound)
  const cDiv = carSound.cDiv;
  const nCyl = carSound.nCyl;
  const cgList = carSound.cylGains;

  const fc = ((rp / cDiv) * dp) / sr,
    ifc = 1 / fc;
  let tp = (0.0035 - 0.0027 * ld) * sr;
  if (tp > 0.85 * ifc) tp = 0.85 * ifc;
  const itp = 1 / tp,
    itk = 1 / (0.0007 * sr),
    idle = rp < 2500 ? (2500 - rp) / 1600 : 0,
    jit = 0.07 + (0.22 * (1 - ld) + 0.1) * idle + 0.1 * (1 - ld);
  let fp = st[FP],
    amp = st[AMP],
    cyl = st[CYL] | 0;
  for (let i = 0; i < m; i++) {
    fp += fc;
    if (fp >= 1) {
      fp -= 1;
      cyl = (cyl + 1) % nCyl;
      amp = cgList[cyl] * (1 + jit * (rnd16() / 32768 - 1));
    }
    const tn = fp * ifc;
    let u = tn * itp,
      p = 0;
    if (u < 1) {
      const v = 1 - u;
      p = u * u * v * v * v * 28.9;
    }
    ex[i] = amp * p;
    ni[i] = wA[i] * (0.25 + p) * amp;
    u = tn * itk;
    tk[i] = u < 1 ? wB[i] * (1 - u) : 0;
  }
  st[FP] = fp;
  st[AMP] = amp;
  st[CYL] = cyl;
  svf(ex, t1, m, 0, 2, 0); // tira o nível contínuo do trem de pulsos
  svf(ex, t1, m, 0, 2, 0); // elimina el nivel continuo del tren de pulsos
  for (let i = 0; i < m; i++) eg[i] = t1[i] * st[VGS];
  for (let k = 1; k <= 5; k++) {
    F[3 * k + 2] = st[VGS + k] * (k === 5 ? 0.3 + 0.7 * ld : 1);
    svf(t1, eg, m, k, 1, 1);
  }
  F[20] = st[VGS + 6] * ld * (0.25 + 0.75 * ld) * 0.5;
  svf(ni, eg, m, 6, 1, 1); // ruído de admissão: só com o pé embaixo
  F[20] = st[VGS + 6] * ld * (0.25 + 0.75 * ld) * 0.5;
  svf(ni, eg, m, 6, 1, 1); // ruido de admisión: solo a pleno gas
  F[23] = st[VGS + 7] * (0.5 + rp / 6500);
  svf(tk, eg, m, 7, 2, 1); // tuchos e válvulas

  // Efectos configurados por carSound:
  // 1. Silbido de Turbo + válvula de descarga (blow-off / flutter al soltar gas):
  if (carSound.turbo) {
    const tb = carSound.turbo;
    const targetBoost =
      ld > 0.15
        ? Math.max(0, ld - 0.15) *
          1.18 *
          (0.4 + (0.6 * rp) / (tb.maxRpm || 7000))
        : 0;
    const prevBoost = st[TBST];
    const turboBoost = (st[TBST] += (targetBoost - prevBoost) * K50);
    if (turboBoost > 0.02) {
      const tf =
        (((tb.baseHz || 2600) +
          (rp / (tb.maxRpm || 7000)) * (tb.rpmSpan || 1800)) *
          dp) /
        sr;
      let tph = st[TPH];
      const tg = turboBoost * (tb.gain || 0.045);
      const wgHiss = turboBoost > 0.72 ? (turboBoost - 0.72) * 0.14 : 0;
      for (let i = 0; i < m; i++) {
        tph += tf;
        if (tph >= 1) tph -= 1;
        const s1 = Math.sin(6.283185307 * tph);
        const s2 = Math.sin(12.566370614 * tph) * 0.25;
        eg[i] += (s1 + s2) * tg + wB[i] * wgHiss * tg;
      }
      st[TPH] = tph;
    }
    // Disparo de flutter al cortar gas con turbo cargado
    if (prevBoost > 0.34 && ldRaw < 0.16 && ldDrop > 0.18 && st[TFL] < 0.08) {
      st[TFL] = Math.min(1, prevBoost * (tb.flutter || 0.55));
      st[TFP] = 0;
    }
    let tfl = st[TFL];
    if (tfl > 0.008) {
      let tfp = st[TFP];
      const fMod = 18.5 / sr;
      for (let i = 0; i < m; i++) {
        tfp += fMod;
        if (tfp >= 1) tfp -= 1;
        const mod = 0.35 + 0.65 * Math.max(0, Math.sin(6.283185307 * tfp));
        t2[i] = wA[i] * tfl * mod;
        tfl *= 0.99935;
      }
      st[TFL] = tfl < 0.008 ? 0 : tfl;
      st[TFP] = tfp;
      F[36 * 3 + 2] = 0.24 * dg;
      svf(t2, eg, m, 36, 1, 1);
    }
  }

  // 2. Silbido de motor eléctrico híbrido:
  if (carSound.hybridWhine && spd > 2) {
    const ef = ((480 + spd * 32) * dp) / sr;
    const egain = Math.min(1.0, spd / 25) * (0.25 + 0.75 * ld) * 0.042;
    let eph = st[EPH];
    for (let i = 0; i < m; i++) {
      eph += ef;
      if (eph >= 1) eph -= 1;
      eg[i] +=
        (Math.sin(6.283185307 * eph) + 0.35 * Math.sin(12.566370614 * eph)) *
        egain;
    }
    st[EPH] = eph;
  }

  // 3. Silbido de caja de cambios de dientes rectos (straight-cut GT3 whine):
  if (carSound.gearWhine > 0.02 && spd > 4 && gear > 0) {
    const gwHz = (380 + spd * (15 + gear * 1.9)) * dp;
    const gwf = gwHz / sr;
    const loadFactor = 0.3 + 0.7 * Math.abs(ld - 0.12);
    const camFactor = view === 1 ? 1.35 : 0.72;
    const gwGain =
      Math.min(1, spd / 22) * loadFactor * camFactor * carSound.gearWhine * 0.032;
    let gph = st[GPH];
    for (let i = 0; i < m; i++) {
      gph += gwf;
      if (gph >= 1) gph -= 1;
      const s1 = Math.sin(6.283185307 * gph);
      const s2 = Math.sin(12.566370614 * gph);
      eg[i] += (s1 * 0.78 + s2 * 0.22) * gwGain;
    }
    st[GPH] = gph;
  }

  // tranco e estalo da troca de marcha
  // golpe y petardeo del cambio de marcha
  let clk = st[CLK];
  if (clk > 1e-4) {
    for (let i = 0; i < m; i++) {
      t2[i] = wB[i] * clk * clk;
      clk *= 0.9992;
    }
    st[CLK] = clk * (clk < 0.02 ? 0 : 1);
    F[98] = 1.6;
    svf(t2, eg, m, 32, 1, 1);
  }
  const drvBase = carSound.drvBase;
  const drv = drvBase + 2.6 * ld,
    ev =
      ((0.3 + 0.7 * Math.pow(ld, 0.8)) *
        (0.45 + (0.55 * rp) / 6500) *
        dg *
        0.4) /
      (drv / (1 + drv * 0.5));
  for (let i = 0; i < m; i++) {
    const x = eg[i] * drv;
    eg[i] = (x / (1 + (x < 0 ? -x : x) * 0.5)) * ev;
  } // saturación: más armónicos con carga
  // 4. Petardeos de escape (post-motor en cola de escape: detonaciones secas al reducir, cortar gas o flat-shift)
  if (st[BFN] > 0) {
    st[BFT] -= m;
    if (st[BFT] <= 0) {
      st[BFE] = 0.72 + 0.28 * (rnd16() / 65536);
      st[BFN]--;
      st[BFT] = Math.floor((0.055 + 0.095 * (rnd16() / 65536)) * sr);
    }
  }
  let bfe = st[BFE];
  if (bfe > 0.008) {
    const bfGain = carSound.backfireGain * 1.45 * dg;
    for (let i = 0; i < m; i++) {
      const env2 = bfe * bfe;
      // Onda de presión grave de escape (sub-boom) + combustión rugosa, sin chasquido agudo de madera
      const thump = Math.sin(bfe * 22) * env2 * 2.4;
      const raw = (wA[i] * 0.65 + wB[i] * 0.45) * env2 * 3.1 + thump;
      t2[i] = raw / (1 + (raw < 0 ? -raw : raw) * 0.42);
      bfe *= 0.9993;
    }
    st[BFE] = bfe < 0.008 ? 0 : bfe;
    // Cuerpo sub-grave de escape (lowpass resonante 130 Hz) + garganta cálida medio-grave (bandpass 310 Hz)
    F[34 * 3 + 2] = bfGain * 1.65;
    F[35 * 3 + 2] = bfGain * 0.45;
    svf(t2, eg, m, 34, 0, 1);
    svf(t2, eg, m, 35, 1, 1);
  }
  svf(eg, eg, m, 33, 2, 0);
  C.dp = dp;
  C.dist = dist;
  C.dg = dg;
  C.spd = spd;
  C.lsp = lsp;
  C.view = view;
}
