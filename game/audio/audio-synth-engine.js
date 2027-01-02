/**
 * game/audio/audio-synth-engine.js
 *
 * Responsabilidad Única (SRP):
 * - Sintetizar en tiempo real (zero-allocation, 48 kHz AudioWorklet) la capa de motor y transmisión:
 *   - Tren de pulsos de combustión con intervalos de encendido reales por cigüeñal (`firingIntervals`) y asimetría por cilindro.
 *   - Síntesis de órdenes armónicos de fase coherente (`0.5x`, `1x`, `2x`, `3x`) + carácter metálico (`rasp`) y resonadores de escape.
 *   - Resonancia dinámica de admisión/airbox (`intakeHz`, `intakeGain`), valvetrain, corte de encendido (`limiterHz`),
 *     silbido de turbo/wastegate/blow-off, compresor volumétrico (`supercharger`), caja secuencial (`gearWhine`) y petardeos (`backfireFreq`).
 */
"use strict";

/**
 * Procesa un bloque de `m` muestras de la capa de motor y transmisión sobre el estado `C`.
 * @param {object} C Estado y búferes preasignados del sintetizador `sndCore`.
 * @param {number} m Número de muestras del bloque actual.
 * @param {number} view Cámara activa (0 = persecución, 1 = cabina/capó, 2 = TV).
 * @returns {void}
 */
function sndProcessEngine(C, m, view) {
  const { sr, ctl, st, F, wA, wB, ex, ni, tk, eg, t1, t2, VG, carSound, rnd16, svf, K8, K20, K50, K200 } = C;
  const { RP, LD, FP, AMP, CYL, GP, SHT, DG, DP, SPD, LSP, CLK, TPH, EPH, GPH, PLD, BFT, BFN, BFE, BFCD, TFL, TFP, TBST, OPH, SPH, LPH, VGS } = C.idx;
  const TWO_PI = 6.283185307;

  // ---- 1. Controles suavizados, cambios de marcha y detección de overrun
  const gear = ctl[3] | 0;
  const prevGear = st[GP] | 0;
  const ldRaw = ctl[2] * 0.001;
  const redline = carSound.redline || 7600;
  if (gear !== prevGear) {
    if (gear > 0 && prevGear > 0) {
      st[SHT] = 0.19 * sr;
      if (carSound.backfireGain > 0.05) {
        if (gear < prevGear && st[RP] > redline * 0.36) {
          st[BFN] = 2 + (rnd16() % 3);
          st[BFT] = Math.floor((0.055 + 0.065 * (rnd16() / 65536)) * sr);
          st[BFE] = 0.90 + 0.10 * (rnd16() / 65536);
        } else if (gear > prevGear && st[RP] > redline * 0.72 && ldRaw > 0.55) {
          // Detonación seca de corte de encendido secuencial (flat-shift bang)
          st[BFE] = 0.96;
        }
      }
    }
    st[CLK] = 1;
    st[GP] = gear;
  }
  const sht = st[SHT];
  if (sht > 0) st[SHT] = sht - m;
  const minRpm = Math.max(600, (carSound.idleRpm || 1100) * 0.65);
  const rp = (st[RP] += ((ctl[1] < minRpm ? minRpm : ctl[1]) - st[RP]) * (sht > 0 ? K50 : K20 * 1.35));
  const rpmNorm = rp / redline;
  const ld = (st[LD] += ((sht > 0 ? 0.04 : ldRaw) - st[LD]) * (sht > 0 ? K8 * 2 : K20));
  const pld = st[PLD];
  const ldDrop = pld - ldRaw;
  st[PLD] = pld + (ldRaw - pld) * K200;
  if (st[BFCD] > 0) st[BFCD] -= m;
  if (st[BFCD] <= 0 && rp > redline * 0.44 && ldDrop > 0.22 && ldRaw < 0.22 && carSound.backfireGain > 0.05) {
    st[BFN] = 2 + (rnd16() % 4);
    st[BFT] = Math.floor((0.05 + 0.06 * (rnd16() / 65536)) * sr);
    st[BFE] = 0.84 + 0.16 * (rnd16() / 65536);
    st[BFCD] = Math.floor(0.42 * sr);
  }
  const dp = (st[DP] += (ctl[10] * 1e-4 - st[DP]) * K50);
  const dist = ctl[9] * 0.1;
  const dg = (st[DG] += (Math.pow(9 / (9 + (dist > 7 ? dist - 7 : 0)), 0.85) - st[DG]) * K20);
  const spd = (st[SPD] += (ctl[4] * 0.01 - st[SPD]) * K20);
  const lsp = (st[LSP] += (ctl[11] * 0.01 - st[LSP]) * K50);
  for (let k = 0; k < 8; k++) st[VGS + k] += (VG[view * 8 + k] - st[VGS + k]) * K20;

  // ---- 2. Limitador de revoluciones (corte de encendido rítmico cerca de redline)
  let limGate = 1;
  if (rpmNorm >= 0.985 && ldRaw > 0.45 && gear > 0) {
    const lInc = ((carSound.limiterHz || 21) * m) / sr;
    let lph = st[LPH] + lInc;
    if (lph >= 1) {
      lph -= 1;
      if (carSound.backfireGain > 0.05 && st[BFE] < 0.25) st[BFE] = 0.55;
    }
    st[LPH] = lph;
    limGate = lph < 0.48 ? 0.12 : 1.0;
  } else {
    st[LPH] = 0;
  }

  // ---- 3. Pulsos de combustión con ángulos de encendido reales (firingIntervals) + órdenes armónicos
  const cDiv = carSound.cDiv || 15;
  const nCyl = carSound.nCyl || 8;
  const cgList = carSound.cylGains;
  const fInts = carSound.firingIntervals;
  const orders = carSound.orders || [0.2, 0.58, 0.36, 0.2];
  const o05 = orders[0], o1 = orders[1], o2 = orders[2], o3 = orders[3];
  const rasp = carSound.rasp != null ? carSound.rasp : 0.4;
  const tone = carSound.exhaustTone != null ? carSound.exhaustTone : 1.0;

  const fc = ((rp / cDiv) * dp) / sr;
  const ifc = 1 / fc;
  let tp = ((0.0036 - 0.0026 * ld) / Math.max(0.75, Math.min(1.35, tone))) * sr;
  if (tp > 0.85 * ifc) tp = 0.85 * ifc;
  const itp = 1 / tp;
  const itk = 1 / (0.0007 * sr);
  const idleRpm = carSound.idleRpm || 1200;
  const idle = rp < idleRpm * 2.1 ? (idleRpm * 2.1 - rp) / (idleRpm * 1.4) : 0;
  const jit = 0.065 + (0.22 * (1 - ld) + 0.10) * idle + 0.09 * (1 - ld);

  let fp = st[FP];
  let oph = st[OPH];
  let amp = st[AMP];
  let cyl = st[CYL] | 0;
  const ordMix = (0.26 + 0.44 * ld) * (0.55 + 0.65 * Math.min(1.15, rpmNorm)) * limGate;
  const raspHi = rasp * (0.35 + 0.65 * ld) * Math.min(1.2, rpmNorm * 1.15);

  for (let i = 0; i < m; i++) {
    const fThresh = fInts ? fInts[cyl] : 1.0;
    fp += fc;
    if (fp >= fThresh) {
      fp -= fThresh;
      cyl = (cyl + 1) % nCyl;
      amp = cgList[cyl] * (1 + jit * (rnd16() / 32768 - 1)) * limGate;
    }
    oph += fc * 0.5;
    if (oph >= 1) oph -= 1;
    const tn = fp * ifc;
    let u = tn * itp;
    let p = 0;
    if (u < 1) {
      const v = 1 - u;
      p = u * u * v * v * v * 28.9;
    }
    // Órdenes armónicos coherentes en fase (0.5x sub-rumble, 1x fundamental, 2x octava metálica, 3x grito agudo)
    const ph05 = TWO_PI * oph;
    const ph1 = ph05 * 2;
    const s05 = Math.sin(ph05);
    const s1 = Math.sin(ph1);
    const s2 = Math.sin(ph1 * 2);
    const s3 = Math.sin(ph1 * 3);
    const ordSig = (s05 * o05 + s1 * o1 + s2 * o2 * (0.7 + 0.6 * raspHi) + s3 * o3 * (0.5 + 0.9 * raspHi)) * ordMix;
    ex[i] = amp * p + ordSig * 0.62;
    ni[i] = wA[i] * (0.22 + p * 0.95) * amp;
    u = tn * itk;
    tk[i] = u < 1 ? wB[i] * (1 - u) : 0;
  }
  st[FP] = fp;
  st[OPH] = oph;
  st[AMP] = amp;
  st[CYL] = cyl;

  // Eliminación de DC y banco de 5 resonadores de escape
  svf(ex, t1, m, 0, 2, 0);
  for (let i = 0; i < m; i++) eg[i] = t1[i] * st[VGS];
  const hiLift = (0.28 + 0.72 * ld) * (0.75 + 0.5 * rasp);
  for (let k = 1; k <= 5; k++) {
    F[3 * k + 2] = st[VGS + k] * (k >= 4 ? (k === 5 ? hiLift : 0.75 + 0.35 * ld) : 1);
    svf(t1, eg, m, k, 1, 1);
  }
  // Resonancia de admisión / airbox (destaca en cabina/capó y a pleno gas)
  const inCam = view === 1 ? 1.35 : 0.85;
  F[20] = st[VGS + 6] * ld * (0.25 + 0.75 * ld) * (carSound.intakeGain || 1.2) * inCam * 0.55;
  svf(ni, eg, m, 6, 1, 1);
  // Tren de válvulas y taqués mecánicos
  F[23] = st[VGS + 7] * (0.45 + 0.65 * rpmNorm);
  svf(tk, eg, m, 7, 2, 1);

  // ---- 4. Sobrealimentación: Turbo (+ wastegate + blow-off flutter) o Compresor volumétrico
  if (carSound.turbo) {
    const tb = carSound.turbo;
    const tbMax = tb.maxRpm || redline;
    const targetBoost = ld > 0.14 ? Math.max(0, ld - 0.14) * 1.16 * (0.38 + (0.62 * rp) / tbMax) : 0;
    const prevBoost = st[TBST];
    const turboBoost = (st[TBST] += (targetBoost - prevBoost) * K50);
    if (turboBoost > 0.02) {
      const tf = (((tb.baseHz || 2550) + (rp / tbMax) * (tb.rpmSpan || 2100)) * dp) / sr;
      let tph = st[TPH];
      const tg = turboBoost * (tb.gain || 0.055);
      const wgAmt = tb.wastegate != null ? tb.wastegate : 0.22;
      const wgHiss = turboBoost > 0.68 ? (turboBoost - 0.68) * wgAmt : 0;
      for (let i = 0; i < m; i++) {
        tph += tf;
        if (tph >= 1) tph -= 1;
        const s1 = Math.sin(TWO_PI * tph);
        const s2 = Math.sin(TWO_PI * 2 * tph) * 0.24;
        eg[i] += (s1 + s2) * tg + wB[i] * wgHiss * tg * 1.8;
      }
      st[TPH] = tph;
    }
    if (prevBoost > 0.32 && ldRaw < 0.16 && ldDrop > 0.18 && st[TFL] < 0.08) {
      st[TFL] = Math.min(1, prevBoost * (tb.flutter || 0.65));
      st[TFP] = 0;
    }
    let tfl = st[TFL];
    if (tfl > 0.008) {
      let tfp = st[TFP];
      const fMod = 18.5 / sr;
      for (let i = 0; i < m; i++) {
        tfp += fMod;
        if (tfp >= 1) tfp -= 1;
        const mod = 0.35 + 0.65 * Math.max(0, Math.sin(TWO_PI * tfp));
        t2[i] = wA[i] * tfl * mod;
        tfl *= 0.99935;
      }
      st[TFL] = tfl < 0.008 ? 0 : tfl;
      st[TFP] = tfp;
      F[36 * 3 + 2] = 0.24 * dg;
      svf(t2, eg, m, 36, 1, 1);
    }
  }
  if (carSound.supercharger) {
    const sc = carSound.supercharger;
    const scMax = sc.maxRpm || redline;
    const scLoad = 0.25 + 0.75 * ld;
    const scf = (((sc.baseHz || 1850) + (rp / scMax) * (sc.rpmSpan || 3400)) * dp) / sr;
    const scg = Math.min(1.1, rp / scMax) * scLoad * (sc.gain || 0.055) * (view === 1 ? 1.25 : 0.85);
    let sph = st[SPH];
    for (let i = 0; i < m; i++) {
      sph += scf;
      if (sph >= 1) sph -= 1;
      eg[i] += (Math.sin(TWO_PI * sph) * 0.78 + Math.sin(TWO_PI * 2 * sph) * 0.22) * scg;
    }
    st[SPH] = sph;
  }

  // ---- 5. Motor eléctrico híbrido y caja secuencial de dientes rectos
  if (carSound.hybridWhine && spd > 2) {
    const ef = ((480 + spd * 32) * dp) / sr;
    const egain = Math.min(1.0, spd / 25) * (0.25 + 0.75 * ld) * 0.042;
    let eph = st[EPH];
    for (let i = 0; i < m; i++) {
      eph += ef;
      if (eph >= 1) eph -= 1;
      eg[i] += (Math.sin(TWO_PI * eph) + 0.35 * Math.sin(TWO_PI * 2 * eph)) * egain;
    }
    st[EPH] = eph;
  }
  if (carSound.gearWhine > 0.02 && spd > 4 && gear > 0) {
    const gwBase = carSound.gearWhineHz || 400;
    const gwHz = (gwBase + spd * (15 + gear * 1.9)) * dp;
    const gwf = gwHz / sr;
    const loadFactor = 0.3 + 0.7 * Math.abs(ld - 0.12);
    const camFactor = view === 1 ? 1.38 : 0.70;
    const gwGain = Math.min(1, spd / 22) * loadFactor * camFactor * carSound.gearWhine * 0.032;
    let gph = st[GPH];
    for (let i = 0; i < m; i++) {
      gph += gwf;
      if (gph >= 1) gph -= 1;
      eg[i] += (Math.sin(TWO_PI * gph) * 0.78 + Math.sin(TWO_PI * 2 * gph) * 0.22) * gwGain;
    }
    st[GPH] = gph;
  }

  // ---- 6. Golpe mecánico de cambio secuencial y saturación armónica asimétrica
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
  const drv = (carSound.drvBase || 1.6) + (2.2 + 0.9 * rasp) * ld;
  const asym = 0.14 * rasp;
  const ev = ((0.30 + 0.70 * Math.pow(ld, 0.8)) * (0.45 + 0.55 * Math.min(1.15, rpmNorm)) * dg * 0.40) / (drv / (1 + drv * 0.5));
  for (let i = 0; i < m; i++) {
    const x = eg[i] * drv;
    const xs = x + asym * x * x;
    eg[i] = (xs / (1 + (xs < 0 ? -xs : xs) * 0.5)) * ev;
  }

  // ---- 7. Petardeos de escape (reducciones, overrun, flat-shift y corte de encendido)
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
      const thump = Math.sin(bfe * 22) * env2 * 2.4;
      const raw = (wA[i] * 0.65 + wB[i] * 0.45) * env2 * 3.1 + thump;
      t2[i] = raw / (1 + (raw < 0 ? -raw : raw) * 0.42);
      bfe *= 0.9993;
    }
    st[BFE] = bfe < 0.008 ? 0 : bfe;
    F[34 * 3 + 2] = bfGain * 1.65;
    F[35 * 3 + 2] = bfGain * 0.48;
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
