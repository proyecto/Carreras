"use strict";
// ---- 50_som.js
// Sistema de audio procedural sintetizado en tiempo real (cero samples pregrabados). sndCore es JS determinista:
// corre en AudioWorklet (en vivo) y offline (capturas y tests), a partir de 16 controles enteros
// de la física (sndControl). Cero asignaciones por bloque de audio o frame.
//
// Controles enteros (viajan como AudioParams de tasa k por bloque):
//  0 bits: 1 = juego activo (0 = pausa: silencia y congela estado), 2 = mudo, 4/8 = cámara (0 persecución, 1 capó, 2 TV)
//  1 rpm   2 acelerador ×1000   3 marcha (0 = marcha atrás)   4 velocidad del coche (cm/s)
//  5/6 chirrido de neumático izq/der ×1000   7 ruedas en hierba/grava ×1000   8 ruedas en piano ×1000
//  9 distancia oyente-coche (dm)   10 factor Doppler ×10000   11 velocidad del oyente (cm/s)
//  12 proximidad de grada ×1000   13 lado de grada (-1000 izq .. 1000 der)   14 impactos
// Capas: 0 motor, 1 neumáticos, 2 viento, 3 rodadura/pianos/impactos, 4 ambiente, 5 público.
// Niveles: VOL = volumen general; AMB = ganancia de capas ambientales.

const AUDIO_CFG =
  typeof ConfigLoader !== "undefined"
    ? ConfigLoader.get("__CFG_GAME_AUDIO", "../config/game/audio.json")
    : (typeof window !== "undefined" && window.__CFG_GAME_AUDIO) ||
      (typeof require === "function"
        ? (() => {
            try {
              return require("../config/game/audio.json");
            } catch {
              return {};
            }
          })()
        : {});
function _auV(path, fb) {
  return typeof ConfigLoader !== "undefined"
    ? ConfigLoader.val(AUDIO_CFG, "audio." + path, fb)
    : fb;
}
const _auC = AUDIO_CFG.audio || {};
function _sndCoreCfg() {
  const archs = _auC.engineArchitectures || {};
  const defArch = archs.i4_turbo || {};
  return {
    masterVolume: _auV("masterVolume", 0.4),
    ambientGain: _auV("ambientGain", 0.5),
    blockSize: _auV("blockSize", 32),
    cylinderGains: _auV("cylinderGains", [1, 0.8, 0.92, 0.74]),
    cameraResonatorGains: _auV("cameraResonatorGains", []),
    filters: _auV("filters", []),
    birdRngSeed: _auV("birdRngSeed", 20261116),
    birdPhrases: _auV("birdPhrases", []),
    defaultCarSound: {
      freq: defArch.freq || [105, 235, 470, 980, 2100],
      q: defArch.q || [2.2, 3.0, 3.5, 3.0, 2.5],
      cDiv: defArch.cDiv != null ? defArch.cDiv : 30,
      nCyl: defArch.nCyl != null ? defArch.nCyl : 4,
      cylGains: defArch.cylGains || [1, 0.8, 0.92, 0.74],
      drvBase: defArch.drvBase != null ? defArch.drvBase : 1.4,
      turbo: defArch.turbo || null,
      hybridWhine: !!defArch.hybridWhine,
      gearWhine: defArch.gearWhine != null ? defArch.gearWhine : 0.35,
      backfireGain: defArch.backfireGain != null ? defArch.backfireGain : 0.85,
    },
  };
}
function sndCore(sr, cfg) {
  const C = cfg || (typeof _sndCoreCfg === "function" ? _sndCoreCfg() : {});
  const VOL = C.masterVolume != null ? C.masterVolume : 0.4;
  const AMB = C.ambientGain != null ? C.ambientGain : 0.5;
  const NC = C.blockSize || 32,
    PI = Math.PI,
    NPH = 40,
    PH0 = 128,
    ctl = new Float32Array(16),
    st = new Float64Array(PH0 + NPH * 22),
    F = new Float64Array(120),
    Z = new Float64Array(80);
  const RS = new Int32Array(2),
    BI = new Int32Array(6),
    PHN = new Int32Array(NPH),
    mix = new Float32Array(6).fill(1);
  const mk = () => new Float32Array(NC);
  const wA = mk(),
    wB = mk(),
    ex = mk(),
    ni = mk(),
    tk = mk(),
    eg = mk(),
    cb = mk(),
    sL = mk(),
    sR = mk(),
    t1 = mk(),
    t2 = mk(),
    oL = mk(),
    oR = mk();
  const L2 = mk(),
    R2 = mk(),
    L4 = mk(),
    R4 = mk(),
    L5 = mk(),
    R5 = mk(); // Buses estéreo: viento, ambiente, público
  const CG = new Float64Array(C.cylinderGains || [1, 0.8, 0.92, 0.74]);
  // Ganancias de resonadores del motor por cámara (desde config/game/audio.json)
  const VG = new Float64Array(C.cameraResonatorGains || new Array(24).fill(0.5));
  const kc = (t) => 1 - Math.exp(-NC / (sr * t)),
    K8 = kc(0.008),
    K20 = kc(0.02),
    K50 = kc(0.05),
    K200 = kc(0.2),
    K30 = kc(0.03);
  const fset = (k, hz, Q, g) => {
    F[3 * k] = 2 * Math.sin((PI * Math.min(hz, sr * 0.16)) / sr);
    F[3 * k + 1] = 1 / Q;
    F[3 * k + 2] = g;
  };
  // Banco de filtros SVF cargado desde config/game/audio.json
  const _flt = C.filters || [];
  for (let i = 0; i < _flt.length; i++)
    fset(_flt[i][0], _flt[i][1], _flt[i][2], _flt[i][3]);
  // índices do estado
  // índices del estado
  const MG = 0,
    RP = 1,
    LD = 2,
    FP = 3,
    AMP = 4,
    CYL = 5,
    GP = 6,
    SHT = 7,
    DG = 8,
    DP = 9,
    SPD = 10,
    SQ = 11,
    SQP = 13,
    SQJ = 15,
    LSP = 17,
    GUST = 18,
    LOO = 19,
    KRB = 20,
    KPH = 21,
    CRW = 22,
    CPN = 23,
    HIT = 24,
    HITE = 25,
    CLK = 26,
    TM = 27,
    CRE = 28,
    VGS = 32,
    NEXT = 40,
    BV = 44,
    FOL = 41,
    SQA = 100,
    SQW = 102;
  const CART = 70,
    TPH = 71,
    EPH = 72,
    GPH = 73,
    PLD = 74,
    BFT = 75,
    BFN = 76,
    BFE = 77,
    BFCD = 78,
    TFL = 79,
    TFP = 80,
    TBST = 81;
  // estado inicial (também usado para zerar o sintetizador depois do aquecimento)
  // estado inicial (también usado para reiniciar el sintetizador tras el calentamiento)
  function reset() {
    st.fill(0, 0, PH0);
    Z.fill(0);
    BI.fill(0);
    ctl.fill(0);
    RS[0] = 0x2f6e2b1;
    RS[1] = 0x1b873593;
    st[RP] = 900;
    st[DG] = 1;
    st[DP] = 1;
    st[GP] = 1;
    st[NEXT] = sr * 0.7;
    for (let k = 0; k < 8; k++) st[VGS + k] = VG[k];
    st[CART] = -1;
    st[TPH] = 0;
    st[EPH] = 0;
  }
  reset();
  const _dcs = C.defaultCarSound || {};
  const carSound = {
    freq: _dcs.freq || [105, 235, 470, 980, 2100],
    q: _dcs.q || [2.2, 3.0, 3.5, 3.0, 2.5],
    cDiv: _dcs.cDiv != null ? _dcs.cDiv : 30,
    nCyl: _dcs.nCyl != null ? _dcs.nCyl : 4,
    cylGains: _dcs.cylGains || [1.0, 0.8, 0.92, 0.74],
    drvBase: _dcs.drvBase != null ? _dcs.drvBase : 1.4,
    turbo: _dcs.turbo || null,
    hybridWhine: !!_dcs.hybridWhine,
    gearWhine: _dcs.gearWhine != null ? _dcs.gearWhine : 0.35,
    backfireGain: _dcs.backfireGain != null ? _dcs.backfireGain : 0.85,
  };
  function setCarSound(s) {
    if (!s) return;
    if (s.freq) carSound.freq = s.freq;
    if (s.q) carSound.q = s.q;
    if (s.cDiv != null) carSound.cDiv = s.cDiv;
    if (s.nCyl != null) carSound.nCyl = s.nCyl;
    if (s.cylGains) carSound.cylGains = s.cylGains;
    if (s.drvBase != null) carSound.drvBase = s.drvBase;
    carSound.turbo = s.turbo || null;
    carSound.hybridWhine = !!s.hybridWhine;
    if (s.gearWhine != null) carSound.gearWhine = s.gearWhine;
    if (s.backfireGain != null) carSound.backfireGain = s.backfireGain;
    for (let k = 0; k < 5; k++) fset(k + 1, carSound.freq[k], carSound.q[k], 1);
  }
  const trackAmbient = { foliage: 1.0, cicadas: 1.0, birds: 1.0, crowd: 1.0 };
  function setTrackAmbient(a) {
    if (!a) return;
    if (a.foliage != null) trackAmbient.foliage = a.foliage;
    if (a.cicadas != null) trackAmbient.cicadas = a.cicadas;
    if (a.birds != null) trackAmbient.birds = a.birds;
    if (a.crowd != null) trackAmbient.crowd = a.crowd;
  }
  function noise(o) {
    let x = RS[0];
    for (let i = 0; i < NC; i++) {
      x ^= x << 13;
      x ^= x >>> 17;
      x ^= x << 5;
      o[i] = x * 4.656612873e-10;
    }
    RS[0] = x;
  }
  function rnd16() {
    let x = RS[1];
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    RS[1] = x;
    return (x >>> 8) & 0xffff;
  }
  // filtro de estado variável em bloco. modo 0 passa-baixa, 1 passa-banda (pico unitário), 2 passa-alta; acc soma em y
  function svf(x, y, m, k, mode, acc) {
    const f = F[3 * k],
      q = F[3 * k + 1],
      g = F[3 * k + 2];
    let lo = Z[2 * k],
      bd = Z[2 * k + 1];
    for (let i = 0; i < m; i++) {
      lo += f * bd + 1e-18;
      const hi = x[i] - lo - q * bd;
      bd += f * hi;
      const o = (mode === 0 ? lo : mode === 1 ? bd * q : hi) * g;
      if (acc) y[i] += o;
      else y[i] = o;
    }
    Z[2 * k] = lo;
    Z[2 * k + 1] = bd;
  }
  // Pássaros: 40 frases calculadas uma vez — até 4 notas de [duração, f0, f1, pausa, vibrato] + volume e posição no estéreo:
  // assobios que deslizam, o bem-te-vi de três notas, trinados. Três vozes sorteiam frases. O disparo de uma nota é código
  // raro (nunca chega a ser otimizado), por isso só usa inteiros e cópias dentro do vetor de estado: assim não aloca nada.
  // Pájaros: 40 frases calculadas una vez — hasta 4 notas de [duración, f0, f1, pausa, vibrato] + volumen y posición en estéreo:
  // silbidos deslizantes, cantos de tres notas y trinos. Tres voces sortean frases. El disparo de una nota es código
  // poco frecuente (nunca llega a optimizarse), por eso solo usa enteros y copias dentro del vector de estado: así no asigna memoria.
  {
    let q = C.birdRngSeed || 20261116;
    const r = () => (q = (q * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    const _bp = C.birdPhrases && C.birdPhrases.length ? C.birdPhrases : [
      [0.11, 2350, 2550, 0.035, 0],
      [0.09, 3050, 2900, 0.035, 0],
      [0.27, 2750, 2050, 0.035, 0],
    ];
    for (let p = 0; p < NPH; p++) {
      const o = PH0 + p * 22,
        ty = p % 5 === 0 ? 1 : p % 5 === 1 ? 2 : 0,
        base = 2300 + 2400 * r(),
        tr = 0.95 + 0.1 * r();
      st[o] = 0.009 + 0.03 * r();
      st[o + 1] = r();
      const N = _bp.map((x) => [x[0], x[1] * tr, x[2] * tr, x[3], x[4]]);
      PHN[p] = ty === 1 ? 3 : ty === 2 ? 1 : 1 + Math.floor(r() * 4);
      for (let k = 0; k < PHN[p]; k++) {
        const f0 = base * (0.92 + 0.16 * r()),
          n =
            ty === 1
              ? N[k]
              : ty === 2
                ? [0.3 + 0.35 * r(), 3200 + 1700 * r(), 0, 0.3, 380]
                : [
                    0.07 + 0.14 * r(),
                    f0,
                    f0 * (0.72 + 0.5 * r()),
                    0.05 + 0.12 * r(),
                    0,
                  ];
        if (ty === 2) n[2] = n[1] * 0.96;
        st.set([n[0] * sr, n[1], n[2], n[3] * sr, n[4]], o + 2 + k * 5);
      }
    }
  }
  // voz v (10 números em st a partir de BV + 10 v): [0] tempo na nota, [1..5] a nota, [6] fase, [8] volume, [9] posição
  // voz v (10 números en st a partir de BV + 10 v): [0] tiempo en la nota, [1..5] la nota, [6] fase, [8] volumen, [9] posición
  function birdNote(v) {
    const b = BV + v * 10,
      p = BI[v * 2 + 1];
    st.copyWithin(b + 1, p, p + 5);
    st[b] = 0;
    BI[v * 2 + 1] = p + 5;
  }
  function birdStart() {
    for (let v = 0; v < 3; v++) {
      if (BI[v * 2] > 0) continue;
      const p = rnd16() % NPH,
        o = PH0 + p * 22,
        b = BV + v * 10;
      BI[v * 2] = PHN[p];
      BI[v * 2 + 1] = o + 2;
      st.copyWithin(b + 8, o, o + 2);
      birdNote(v);
      return;
    }
  }
  function chunk(m) {
    const fl = ctl[0] | 0,
      view = (fl >> 2) & 3,
      on = (fl & 3) === 1 ? 1 : 0,
      mg0 = st[MG];
    if (!on && mg0 < 2e-4) {
      st[MG] = 0;
      oL.fill(0);
      oR.fill(0);
      return;
    } // pausa o silencio: salida exactamente a cero y estado congelado
    const mg1 = mg0 + (on - mg0) * K8 * 1.6;
    st[MG] = mg1;
    noise(wA);
    noise(wB);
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
        for (let i = 0; i < m; i++) {
          tph += tf;
          if (tph >= 1) tph -= 1;
          eg[i] += Math.sin(6.283185307 * tph) * tg;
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
    const loo = (st[LOO] += (ctl[7] * 0.001 - st[LOO]) * K50);
    if (loo > 0.003) {
      F[41] = loo * 0.5 * dg;
      svf(wB, cb, m, 13, 1, 1);
      const dn = 0.004 + 0.02 * loo;
      for (let i = 0; i < m; i++) t2[i] = (wA[i] > 1 - dn ? 1 : 0) * loo * 3;
      F[44] = dg;
      svf(t2, cb, m, 14, 1, 1);
    }
    const krb = (st[KRB] += (ctl[8] * 0.001 - st[KRB]) * K20);
    if (krb > 0.003 || Z[30] > 1e-5 || Z[30] < -1e-5) {
      let kp = st[KPH];
      const kf = spd / 0.6 / sr;
      for (let i = 0; i < m; i++) {
        kp += kf;
        if (kp >= 1) {
          kp -= 1;
          t2[i] = krb * 7;
        } else t2[i] = 0;
      }
      st[KPH] = kp;
      F[47] = dg;
      F[50] = dg * 0.5;
      svf(t2, cb, m, 15, 1, 1);
      svf(t2, cb, m, 16, 1, 1);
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
    // ---- Mezcla, atenuación y limitador suave
    const m0 = mix[0],
      m1 = mix[1],
      m2 = mix[2],
      m3 = mix[3],
      m4 = mix[4] * AMB,
      m5 = mix[5] * AMB,
      near = view === 1 ? 1.25 : 1;
    for (let i = 0; i < m; i++) {
      const e = eg[i] * m0 * near,
        c = cb[i] * m3;
      t1[i] = e + c + (sL[i] * 0.85 + sR[i] * 0.4) * m1;
      t2[i] = e + c + (sL[i] * 0.4 + sR[i] * 0.85) * m1;
    }
    svf(t1, t1, m, 30, 0, 0);
    svf(t2, t2, m, 31, 0, 0);
    const dm = (mg1 - mg0) / m;
    for (let i = 0; i < m; i++) {
      const g = mg0 + dm * (i + 1);
      let l = (t1[i] + L2[i] * m2 + L4[i] * m4 + L5[i] * m5) * g,
        r = (t2[i] + R2[i] * m2 + R4[i] * m4 + R5[i] * m5) * g;
      let a = l < 0 ? -l : l;
      if (a > 0.55) {
        a = 0.55 + (a - 0.55) / (1 + (a - 0.55) / 0.42);
        l = l < 0 ? -a : a;
      }
      a = r < 0 ? -r : r;
      if (a > 0.55) {
        a = 0.55 + (a - 0.55) / (1 + (a - 0.55) / 0.42);
        r = r < 0 ? -a : a;
      }
      oL[i] = l * VOL;
      oR[i] = r * VOL;
    }
  }
  // Escribe n muestras en canales L y R a partir de offset
  function render(L, R, off, n) {
    for (let o = 0; o < n; o += NC) {
      const m = n - o < NC ? n - o : NC;
      chunk(m);
      for (let i = 0; i < m; i++) {
        L[off + o + i] = oL[i];
        R[off + o + i] = oR[i];
      }
    }
  }
  return { ctl, mix, render, reset, setCarSound, setTrackAmbient };
}
// ==== Conexión del sintetizador con la simulación
const SND = {
  ctx: null,
  node: null,
  core: null,
  P: null,
  ok: false,
  run: false,
  mute: false,
  sc: new Int32Array(16),
  last: new Int32Array(16),
  stand: new Float64Array(4),
  rec: null,
  recN: 0,
  pcm: null,
  an: null,
  anBuf: null,
};

/**
 * Resuelve el perfil acústico completo de un vehículo a partir de su `sound.architecture`
 * (definido en config/game/audio.json) con fallback por número de cilindros.
 */
const _SND_ARCH_CACHE = {};

function sndResolveCarSound(carModel) {
  if (carModel && carModel._soundProfile) return carModel._soundProfile;
  const archs = (AUDIO_CFG.audio && AUDIO_CFG.audio.engineArchitectures) || {};
  const cs = (carModel && carModel.sound) || {};
  let key = cs.architecture;
  if (!key || !archs[key]) {
    const nc = cs.cylinders || 8;
    if (nc <= 4) key = "i4_turbo";
    else if (nc === 6) key = "v6_tt";
    else if (nc === 10) key = "v10";
    else if (nc >= 12) key = "v12_hybrid";
    else key = "v8_cross";
  }
  const base = archs[key] || archs.v8_cross || {
    nCyl: 8,
    cDiv: 15,
    freq: [66, 138, 280, 610, 1350],
    q: [2.1, 2.8, 3.4, 2.9, 2.2],
    cylGains: [1.0, 0.72, 0.98, 0.68, 1.05, 0.7, 0.96, 0.74],
    drvBase: 1.75,
    turbo: null,
    hybridWhine: false,
    gearWhine: 0.44,
    backfireGain: 0.95,
    rivalFilterMul: 2.4,
  };
  const prof = {
    architecture: key,
    freq: base.freq,
    q: base.q,
    cDiv: cs.cDiv != null ? cs.cDiv : base.cDiv,
    nCyl: base.nCyl,
    cylGains: base.cylGains,
    drvBase: base.drvBase,
    turbo: base.turbo || null,
    hybridWhine: !!base.hybridWhine,
    gearWhine: cs.gearWhine != null ? cs.gearWhine : base.gearWhine,
    backfireGain:
      base.backfireGain != null
        ? base.backfireGain * _auV("backfires.masterGain", 0.95)
        : 0.85,
    rivalFilterMul: base.rivalFilterMul || 2.6,
  };
  if (carModel) carModel._soundProfile = prof;
  return prof;
}

function sndApplyCarSound(carModel) {
  if (!carModel) return;
  const profile = sndResolveCarSound(carModel);
  _SND_EXTRA.activeCarId = carModel.id || null;
  _SND_EXTRA.activeSound = profile;
  try {
    if (SND.node && SND.node.port && typeof SND.node.port.postMessage === "function") {
      SND.node.port.postMessage({ type: "carSound", sound: profile });
    } else if (SND.core && typeof SND.core.setCarSound === "function") {
      SND.core.setCarSound(profile);
    }
  } catch (e) {}
}
function sndInit() {
  const p = new Float64Array(5),
    S = TRK.stand,
    d = (S.d0 + S.d1) / 2;
  trackPos(TRK.L + S.s0, d, p);
  SND.stand[0] = p[0];
  SND.stand[1] = p[2];
  trackPos(S.s1, d, p);
  SND.stand[2] = p[0];
  SND.stand[3] = p[2];
}
// Muestrea simulación y cámara para actualizar los 16 controles enteros (SND.sc).
function sndControl() {
  const V = VEH,
    c = SND.sc,
    cam = R.cam,
    cp = cam.pos,
    view = GS.cam === 3 ? 1 : GS.cam,
    sp = GS.speed;
  let sl = 0,
    sr = 0,
    loose = 0,
    kerb = 0;
  for (let i = 0; i < 4; i++) {
    const z = V.wzone[i],
      s = V.slip[i];
    if (z === ZONE.GRASS || z === ZONE.GRAVEL || z === ZONE.ROUGH)
      loose += 0.25;
    else {
      if (z === ZONE.KERB) kerb += 0.25;
      if (s > 0.03) {
        if (i & 1) {
          if (s > sr) sr = s;
        } else if (s > sl) sl = s;
      }
    } // El neumático solo chirría en asfalto/superficie dura
  }
  const kv = sp < 12 ? sp / 12 : 1,
    kvTire = sp < 4 ? sp / 4 : 1,
    dx = GS.cx - cp[0],
    dy = GS.cy + 0.6 - cp[1],
    dz = GS.cz - cp[2],
    dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
  let dop = 1,
    lsp = sp;
  if (view === 2) {
    // Cámara de TV estática: efecto Doppler según velocidad relativa de aproximación
    const cy = Math.cos(V.yaw),
      sy = Math.sin(V.yaw),
      vr =
        -((V.vx * cy - V.vy * sy) * dx + (V.vx * sy + V.vy * cy) * dz) /
        (dist > 1 ? dist : 1);
    dop = 343 / (343 - vr);
    lsp = 0;
  }
  // Distancia y orientación del oyente a las gradas
  const A = SND.stand,
    bx = A[2] - A[0],
    bz = A[3] - A[1];
  let t = ((cp[0] - A[0]) * bx + (cp[2] - A[1]) * bz) / (bx * bx + bz * bz);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const px = A[0] + bx * t - cp[0],
    pz = A[1] + bz * t - cp[2],
    pd = Math.sqrt(px * px + pz * pz) + 0.01,
    fw = cam.fwd,
    fl = Math.sqrt(fw[0] * fw[0] + fw[2] * fw[2]) + 1e-6;
  c[0] = (SND.run ? 1 : 0) | (SND.mute ? 2 : 0) | (view << 2);
  c[1] = V.rpm;
  c[2] = V.ctl[0] * 1000;
  c[3] = V.gear;
  c[4] = sp * 100;
  c[5] = sl * kvTire * 1000;
  c[6] = sr * kvTire * 1000;
  c[7] = loose * kv * 1000;
  c[8] = kerb * kv * 1000;
  c[9] = dist * 10;
  c[10] = dop * 10000;
  c[11] = lsp * 100;
  c[12] = 1000 / (1 + (pd * pd) / 2025);
  c[13] = ((px * -fw[2] + pz * fw[0]) / (pd * fl)) * 1000;
  c[14] = _SND_EXTRA.busBound ? 0 : V.hits & 1023;
  c[15] = 0;
}
// El AudioContext requiere interacción del usuario (click de inicio)
function sndStart() {
  if (SND.ctx) return;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  const ctx = (SND.ctx = new AC({ latencyHint: "interactive" }));
  _sndInitSpatialExtras(ctx);
  const coreCfg = _sndCoreCfg();
  const fallback = () => {
    // Fallback a ScriptProcessor si no hay AudioWorklet
    const s = (SND.core = sndCore(ctx.sampleRate, coreCfg)),
      n = (SND.node = ctx.createScriptProcessor(1024, 0, 2));
    n.onaudioprocess = (e) => {
      const b = e.outputBuffer;
      for (let k = 0; k < 16; k++) s.ctl[k] = SND.sc[k];
      s.render(b.getChannelData(0), b.getChannelData(1), 0, b.length);
    };
    n.connect(ctx.destination);
    SND.ok = true;
    if (typeof CARS !== "undefined" && CARS.active) sndApplyCarSound(CARS.active);
  };
  if (!ctx.audioWorklet) {
    fallback();
    return;
  }
  // Precalentamiento del sintetizador para optimización anticipada en V8 (inyecta config desde config/game/audio.json)
  const code =
    "const CFG=" +
    JSON.stringify(coreCfg) +
    ";const mk=" +
    sndCore.toString() +
    ';const N=[];for(let i=0;i<16;i++)N.push("p"+i);registerProcessor("uno",class extends AudioWorkletProcessor{static get parameterDescriptors(){return N.map(n=>({name:n,defaultValue:0,automationRate:"k-rate"}))}constructor(){super();const s=this.s=mk(sampleRate,CFG),a=new Float32Array(128),b=new Float32Array(128),c=s.ctl;this.port.onmessage=e=>{if(e.data&&e.data.type==="carSound")s.setCarSound(e.data.sound);if(e.data&&e.data.type==="trackAmbient")s.setTrackAmbient(e.data.ambient);};for(let i=0;i<1600;i++){c[0]=1|(i>>8)%3<<2;c[1]=900+i*37%5600;c[2]=i*13%1001;c[3]=(i>>6)%6;c[4]=i*29%5000;c[5]=i&256?i*7%1000:0;c[6]=i&512?i*11%1000:0;c[7]=i&128?500:0;c[8]=i&64?500:0;c[9]=i*3%900;c[10]=9000+i*17%2000;c[11]=i*29%5000;c[12]=i*5%1000;c[13]=i*19%2000-1000;c[14]=i>>5;s.render(a,b,0,128)}s.reset()}process(i,o,p){const s=this.s,c=s.ctl,q=o[0];for(let k=0;k<16;k++)c[k]=p[N[k]][0];s.render(q[0],q[1],0,q[0].length);return true}})';
  // Carga de AudioWorklet vía URL data: o blob: con fallback robusto
  const mod = (u) => ctx.audioWorklet.addModule(u);
  mod("data:application/javascript;charset=utf-8," + encodeURIComponent(code))
    .catch(() =>
      mod(
        URL.createObjectURL(
          new Blob([code], { type: "application/javascript" }),
        ),
      ),
    )
    .then(() => {
      const n = (SND.node = new AudioWorkletNode(ctx, "uno", {
        numberOfInputs: 0,
        numberOfOutputs: 1,
        outputChannelCount: [2],
      }));
      SND.P = [];
      for (let i = 0; i < 16; i++) SND.P.push(n.parameters.get("p" + i));
      n.connect(ctx.destination);
      SND.last.fill(-1);
      SND.ok = true;
      sndFlags();
      if (typeof CARS !== "undefined" && CARS.active) sndApplyCarSound(CARS.active);
    })
    .catch((e) => {
      globalThis.Logger?.warn(
        "AudioWorklet indisponível (" +
          e.message +
          "): som pelo ScriptProcessor",
      );
      SND.P = null;
      fallback();
    });
}
// Envía controles del frame actual como AudioParams (cero allocations)
function sndFrame() {
  if (!SND.ok) return;
  if (
    typeof CARS !== "undefined" &&
    CARS.active &&
    CARS.active.id !== _SND_EXTRA.activeCarId
  ) {
    sndApplyCarSound(CARS.active);
  }
  sndControl();
  sndUpdateRivals();
  const P = SND.P;
  if (!P) return;
  const c = SND.sc,
    l = SND.last;
  for (let i = 0; i < 16; i++) {
    const v = c[i];
    if (v !== l[i]) {
      l[i] = v;
      P[i].value = v;
    }
  }
}
function sndFlags() {
  const c = SND.sc;
  c[0] = (SND.run ? 1 : 0) | (SND.mute ? 2 : 0) | (c[0] & 12);
  if (SND.P) {
    SND.P[0].value = c[0];
    SND.last[0] = c[0];
  }
}
// Pausa y reanudación instantáneas
function sndRun(on) {
  SND.run = on;
  if (!SND.ctx) return;
  sndFlags();
  if (on) SND.ctx.resume();
  else
    setTimeout(() => {
      if (!SND.run && SND.ctx.state === "running") SND.ctx.suspend();
    }, 150);
}
function sndMute(m) {
  SND.mute = m;
  sndFlags();
}
// Registro de controles a 60 Hz para render offline
function sndRecTick() {
  const r = SND.rec;
  if (SND.recN * 16 >= r.length) return;
  const was = SND.run;
  SND.run = true;
  sndControl();
  SND.run = was;
  r.set(SND.sc, SND.recN++ * 16);
}
// Síntesis offline → PCM estéreo 16-bit a 48 kHz (800 muestras por frame a 60 Hz).
// mix: máscara de capas (63 = todas).
function sndOffline(mix, mudoDe, pausaDe) {
  const n = SND.recN,
    S = sndCore(48000, _sndCoreCfg()),
    L = new Float32Array(n * 800),
    Rr = new Float32Array(n * 800),
    pcm = (SND.pcm = new Int16Array(n * 1600)),
    rec = SND.rec;
  for (let i = 0; i < 6; i++) S.mix[i] = (mix >> i) & 1;
  for (let f = 0; f < n; f++) {
    for (let k = 0; k < 16; k++) S.ctl[k] = rec[f * 16 + k];
    if (mudoDe >= 0 && f >= mudoDe) S.ctl[0] = rec[f * 16] | 2;
    if (pausaDe >= 0 && f >= pausaDe) S.ctl[0] = rec[f * 16] & ~1;
    S.render(L, Rr, f * 800, 800);
  }
  let pk = 0;
  for (let i = 0; i < n * 800; i++) {
    const a = Math.abs(L[i]),
      b = Math.abs(Rr[i]);
    if (a > pk) pk = a;
    if (b > pk) pk = b;
    pcm[i * 2] = Math.round(L[i] * 32767);
    pcm[i * 2 + 1] = Math.round(Rr[i] * 32767);
  }
  return { frames: n, muestras: n * 800, tasa: 48000, pico: pk };
}

// Emite tonos de beeps para el semáforo de salida FIA
function sndBeep(freq = 440, duration = 0.12, gainVal = 0.22) {
  if (typeof SND === "undefined" || !SND.ctx || SND.mute) return;
  try {
    const ctx = SND.ctx;
    if (ctx.state === "suspended") ctx.resume();
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    g.gain.setValueAtTime(gainVal, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration);
  } catch (e) {}
}

// ============================================================================
// Audio espacial 3D de motores rivales + síntesis de impactos coche/escenario
// ============================================================================
const _SND_EXTRA = {
  voices: [],
  noiseBuf: null,
  crunchCurve: null,
  lastImpactMs: 0,
  busBound: false,
  candidates: [],
  activeCarId: null,
  activeSound: null,
};

function _sndInitSpatialExtras(ctx) {
  if (!ctx) return;
  // Buffer reutilizable de ruido texturizado con micro-impulsos (0.5 s) para crujido metálico y vallas
  try {
    const len = Math.floor(ctx.sampleRate * 0.5);
    const nb = ctx.createBuffer(1, len, ctx.sampleRate);
    const ch = nb.getChannelData(0);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      lp = lp * 0.72 + w * 0.28;
      // Picos aleatorios de escombros / chapa golpeando
      const crack = Math.random() < 0.015 ? (Math.random() * 2 - 1) * 2.4 : 0;
      ch[i] = Math.max(-1, Math.min(1, w * 0.65 + lp * 0.55 + crack));
    }
    _SND_EXTRA.noiseBuf = nb;
    // Curva de distorsión asimétrica (overdrive metálico, elimina el efecto "balón")
    const curve = new Float32Array(256);
    for (let i = 0; i < 256; i++) {
      const x = (i * 2) / 255 - 1;
      curve[i] = Math.tanh(x * 4.5 + 0.15 * x * x);
    }
    _SND_EXTRA.crunchCurve = curve;
  } catch (e) {}

  // Pool de voces de motores rivales (sawtooth + subarmónico → filtro resonante → panner → gain)
  const nVoices = Math.max(1, Math.min(8, _auV("rivals.maxVoices", 5) | 0));
  _SND_EXTRA.voices = [];
  for (let i = 0; i < nVoices; i++) {
    try {
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const g2 = ctx.createGain();
      const flt = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      const panner =
        typeof ctx.createStereoPanner === "function"
          ? ctx.createStereoPanner()
          : null;

      osc1.type = "sawtooth";
      osc2.type = "triangle";
      osc1.frequency.value = 60;
      osc2.frequency.value = 120;
      g2.gain.value = 0.55;

      flt.type = "lowpass";
      flt.frequency.value = 420;
      flt.Q.value = 2.4;

      gain.gain.value = 0;

      osc1.connect(flt);
      osc2.connect(g2);
      g2.connect(flt);
      flt.connect(gain);
      if (panner) {
        gain.connect(panner);
        panner.connect(ctx.destination);
      } else {
        gain.connect(ctx.destination);
      }
      osc1.start();
      osc2.start();
      _SND_EXTRA.voices.push({ osc1, osc2, flt, gain, panner });
    } catch (e) {}
  }

  // Suscripción única al bus de eventos para golpes coche-coche y coche-escenario
  if (
    !_SND_EXTRA.busBound &&
    typeof Patterns !== "undefined" &&
    Patterns.EventBusSingleton
  ) {
    _SND_EXTRA.busBound = true;
    Patterns.EventBusSingleton.on("collision:vehicle", (ev) => {
      if (!ev) return;
      _sndTriggerCollision("car", Math.abs(ev.relVn || ev.impulse || 0), ev);
    });
    Patterns.EventBusSingleton.on("collision:wall", (ev) => {
      if (!ev) return;
      _sndTriggerCollision("wall", Math.abs(ev.vn || 0), ev);
    });
  }
}

function _sndListenerPanAndDist(wx, wz) {
  if (typeof R === "undefined" || !R.cam || !R.cam.pos || !R.cam.fwd) {
    return { dist: 0, pan: 0 };
  }
  const cp = R.cam.pos,
    fw = R.cam.fwd;
  const dx = wx - cp[0],
    dz = wz - cp[2];
  const dist = Math.hypot(dx, dz);
  const fl = Math.hypot(fw[0], fw[2]) || 1;
  // Vector derecha del oyente en XZ: (-fw.z, fw.x)
  const pan =
    dist > 0.25 ? Math.max(-1, Math.min(1, (dx * -fw[2] + dz * fw[0]) / (dist * fl))) : 0;
  return { dist, pan };
}

function _sndTriggerCollision(kind, speedMs, ev) {
  if (!SND.ctx || !SND.run || SND.mute) return;
  const minSpd = _auV("impacts.minImpactSpeedMs", 1.2);
  if (speedMs < minSpd) return;
  const now = typeof performance !== "undefined" ? performance.now() : Date.now();
  const cd = _auV("impacts.cooldownMs", 75);
  if (now - _SND_EXTRA.lastImpactMs < cd) return;
  _SND_EXTRA.lastImpactMs = now;

  let distGain = 1.0,
    pan = 0;
  if (ev && !ev.involvesPlayer && typeof ev.x === "number") {
    const pd = _sndListenerPanAndDist(ev.x, ev.z);
    const maxD = _auV("impacts.maxHearDistM", 55.0);
    if (pd.dist > maxD) return;
    distGain = Math.max(0, 1 - pd.dist / maxD) ** 1.6;
    pan = pd.pan;
  } else if (ev && typeof ev.x === "number") {
    pan = _sndListenerPanAndDist(ev.x, ev.z).pan * 0.6;
  }

  const norm = Math.max(0.18, Math.min(1.0, speedMs / (kind === "car" ? 13.0 : 15.0)));
  sndImpact(kind, norm, pan, distGain);
}

/**
 * Sintetiza un impacto mecánico realista (sin tonos "balón"):
 * ruido texturizado con distorsión asimétrica + golpe grave no tonal de chasis + crujido metálico/valla.
 */
function sndImpact(kind, intensity = 0.6, pan = 0, distGain = 1.0) {
  if (!SND.ctx || SND.mute || !_SND_EXTRA.noiseBuf) return;
  try {
    const ctx = SND.ctx;
    if (ctx.state === "suspended") ctx.resume();
    const t0 = ctx.currentTime;
    const isCar = kind === "car";
    const baseGain =
      (isCar ? _auV("impacts.carGain", 0.55) : _auV("impacts.wallGain", 0.62)) *
      intensity *
      distGain;
    if (baseGain < 0.01) return;

    const out =
      typeof ctx.createStereoPanner === "function" ? ctx.createStereoPanner() : null;
    if (out) {
      out.pan.value = Math.max(-1, Math.min(1, pan));
      out.connect(ctx.destination);
    }
    const dest = out || ctx.destination;

    // Fuente principal de ruido texturizado (con desplazamiento aleatorio para que no suene repetitivo)
    const src = ctx.createBufferSource();
    src.buffer = _SND_EXTRA.noiseBuf;
    const startOff = Math.random() * 0.08;
    const dur = isCar ? 0.22 + intensity * 0.14 : 0.28 + intensity * 0.18;

    // Distorsión mecánica para textura de chapa / guardarraíl
    const shaper = ctx.createWaveShaper();
    if (_SND_EXTRA.crunchCurve) shaper.curve = _SND_EXTRA.crunchCurve;
    src.connect(shaper);

    // Capa 1: Golpe grave seco de masa/chasis (ruido filtrado lowpass, CERO tono de balón)
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(isCar ? 240 : 185, t0);
    lp.Q.value = 0.75;
    const lpG = ctx.createGain();
    lpG.gain.setValueAtTime(0.001, t0);
    lpG.gain.linearRampToValueAtTime(baseGain * 1.15, t0 + 0.006);
    lpG.gain.exponentialRampToValueAtTime(0.001, t0 + (isCar ? 0.13 : 0.18));
    shaper.connect(lp);
    lp.connect(lpG);
    lpG.connect(dest);

    // Capa 2: Crujido metálico principal (chapa / guardarraíl / fibra de carbono)
    const bp1 = ctx.createBiquadFilter();
    bp1.type = "bandpass";
    bp1.frequency.setValueAtTime(isCar ? 1150 + intensity * 450 : 720 + intensity * 380, t0);
    bp1.frequency.exponentialRampToValueAtTime(isCar ? 480 : 320, t0 + dur);
    bp1.Q.value = isCar ? 1.5 : 1.25;
    const bp1G = ctx.createGain();
    bp1G.gain.setValueAtTime(0.001, t0);
    bp1G.gain.linearRampToValueAtTime(baseGain * 0.85, t0 + 0.005);
    bp1G.gain.exponentialRampToValueAtTime(baseGain * 0.28, t0 + 0.065);
    bp1G.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    shaper.connect(bp1);
    bp1.connect(bp1G);
    bp1G.connect(dest);

    // Capa 3: Traqueteo / raspado agudo de valla metálica y restos
    const bp2 = ctx.createBiquadFilter();
    bp2.type = "bandpass";
    bp2.frequency.setValueAtTime(isCar ? 2650 + Math.random() * 500 : 2100 + Math.random() * 600, t0);
    bp2.Q.value = isCar ? 2.4 : 2.9;
    const bp2G = ctx.createGain();
    bp2G.gain.setValueAtTime(0.001, t0);
    bp2G.gain.linearRampToValueAtTime(baseGain * (isCar ? 0.42 : 0.52), t0 + 0.012);
    bp2G.gain.exponentialRampToValueAtTime(0.001, t0 + dur * 0.92);
    shaper.connect(bp2);
    bp2.connect(bp2G);
    bp2G.connect(dest);

    src.start(t0, startOff, dur + 0.02);
  } catch (e) {}
}

/**
 * Actualiza en cada frame las voces espaciales de los motores rivales más cercanos
 * con atenuación por distancia, paneo estéreo izquierda/derecha y efecto Doppler.
 */
function sndUpdateRivals() {
  const voices = _SND_EXTRA.voices;
  if (!voices.length || !SND.ctx) return;
  const ctx = SND.ctx;
  const now = ctx.currentTime;

  const active =
    SND.run &&
    !SND.mute &&
    typeof R !== "undefined" &&
    R.cam &&
    R.cam.pos &&
    typeof gridManagerInstance !== "undefined" &&
    gridManagerInstance &&
    Array.isArray(gridManagerInstance.rivals) &&
    gridManagerInstance.rivals.length > 0;

  if (!active) {
    for (let i = 0; i < voices.length; i++) {
      voices[i].gain.gain.setTargetAtTime(0, now, 0.04);
    }
    return;
  }

  const cp = R.cam.pos,
    fw = R.cam.fwd;
  const fl = Math.hypot(fw[0], fw[2]) || 1;
  const maxDist = _auV("rivals.maxDistM", 75.0);
  const refDist = _auV("rivals.refDistM", 9.5);
  const masterG = _auV("rivals.masterGain", 0.24);
  const dopMin = _auV("rivals.dopplerMin", 0.78);
  const dopMax = _auV("rivals.dopplerMax", 1.32);

  // Velocidad del oyente en mundo (para Doppler relativo respecto a la cámara/jugador)
  let lvx = 0,
    lvz = 0;
  if (typeof VEH !== "undefined" && typeof GS !== "undefined" && GS.cam !== 2) {
    const cy = Math.cos(VEH.yaw || 0),
      sy = Math.sin(VEH.yaw || 0);
    lvx = (VEH.vx || 0) * cy - (VEH.vy || 0) * sy;
    lvz = (VEH.vx || 0) * sy + (VEH.vy || 0) * cy;
  }

  const rivals = gridManagerInstance.rivals;
  const cands = _SND_EXTRA.candidates;
  cands.length = 0;

  for (let i = 0; i < rivals.length; i++) {
    const r = rivals[i];
    const rv = r && r.veh;
    if (!rv || rv.aiPitMode === "PARKED") continue;
    const dx = rv.x - cp[0],
      dy = (rv.y || 0) + 0.6 - cp[1],
      dz = rv.z - cp[2];
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (dist > maxDist || dist < 0.2) continue;
    cands.push({ r, rv, dx, dz, dist });
  }

  cands.sort((a, b) => a.dist - b.dist);

  for (let v = 0; v < voices.length; v++) {
    const voice = voices[v];
    if (v >= cands.length) {
      voice.gain.gain.setTargetAtTime(0, now, 0.05);
      continue;
    }
    const { r, rv, dx, dz, dist } = cands[v];
    const cy = Math.cos(rv.yaw || 0),
      sy = Math.sin(rv.yaw || 0);
    const rvx = (rv.vx || 0) * cy - (rv.vy || 0) * sy;
    const rvz = (rv.vx || 0) * sy + (rv.vy || 0) * cy;
    // Velocidad de acercamiento relativo al oyente (> 0 = acercándose)
    const relClose = -((rvx - lvx) * dx + (rvz - lvz) * dz) / Math.max(dist, 1.0);
    const dop = Math.max(dopMin, Math.min(dopMax, 343 / Math.max(120, 343 - relClose)));

    const rpm = Math.max(900, rv.rpm || 1200);
    const thr = Math.max(0, Math.min(1, rv.throttle != null ? rv.throttle : rv.ctl ? rv.ctl[0] : 0.4));
    const rProf = sndResolveCarSound(r.model);
    const cDiv = rProf.cDiv || 18;
    const baseHz = Math.max(38, Math.min(950, (rpm / cDiv) * dop));
    // Armónico secundario según arquitectura: quinta (1.5x) para rugido V8 cross-plane / Flat-6, octava (2.01x) para V10/V12/flat-plane
    const harmMul =
      rProf.architecture === "v8_cross" || rProf.architecture === "flat6" ? 1.5 : 2.01;
    const fltMul = rProf.rivalFilterMul || 2.6;

    const att = 1 / (1 + Math.pow(dist / refDist, 1.45));
    const edgeFade = dist > maxDist * 0.8 ? (maxDist - dist) / (maxDist * 0.2) : 1.0;
    const vol = masterG * att * Math.max(0, edgeFade) * (0.45 + 0.55 * thr);
    const pan = Math.max(-1, Math.min(1, (dx * -fw[2] + dz * fw[0]) / (dist * fl)));

    voice.osc1.frequency.setTargetAtTime(baseHz, now, 0.025);
    voice.osc2.frequency.setTargetAtTime(baseHz * harmMul, now, 0.025);
    voice.flt.frequency.setTargetAtTime(
      Math.min(3800, 240 + baseHz * (fltMul + thr * 2.2)),
      now,
      0.03,
    );
    voice.gain.gain.setTargetAtTime(vol, now, 0.03);
    if (voice.panner) voice.panner.pan.setTargetAtTime(pan, now, 0.03);
  }
}
