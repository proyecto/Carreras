"use strict";
// Motor determinista de síntesis: procesa y mezcla las capas de audio por bloques.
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
  const VG = new Float64Array(
    C.cameraResonatorGains || new Array(24).fill(0.5),
  );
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
    TBST = 81,
    OPH = 82,
    SPH = 83,
    LPH = 84;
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
    redline: _dcs.redline || 7600,
    idleRpm: _dcs.idleRpm || 1200,
    cylGains: _dcs.cylGains || [1.0, 0.8, 0.92, 0.74],
    firingIntervals: _dcs.firingIntervals || null,
    orders: _dcs.orders || [0.2, 0.58, 0.36, 0.2],
    exhaustTone: _dcs.exhaustTone != null ? _dcs.exhaustTone : 1.0,
    intakeGain: _dcs.intakeGain != null ? _dcs.intakeGain : 1.2,
    intakeHz: _dcs.intakeHz || 1400,
    rasp: _dcs.rasp != null ? _dcs.rasp : 0.4,
    drvBase: _dcs.drvBase != null ? _dcs.drvBase : 1.4,
    turbo: _dcs.turbo || null,
    supercharger: _dcs.supercharger || null,
    hybridWhine: !!_dcs.hybridWhine,
    gearWhine: _dcs.gearWhine != null ? _dcs.gearWhine : 0.35,
    gearWhineHz: _dcs.gearWhineHz || 400,
    backfireGain: _dcs.backfireGain != null ? _dcs.backfireGain : 0.85,
    backfireFreq: _dcs.backfireFreq || 130,
    limiterHz: _dcs.limiterHz || 21,
  };
  function setCarSound(s) {
    if (!s) return;
    if (s.freq) carSound.freq = s.freq;
    if (s.q) carSound.q = s.q;
    if (s.cDiv != null) carSound.cDiv = s.cDiv;
    if (s.nCyl != null) carSound.nCyl = s.nCyl;
    if (s.redline != null) carSound.redline = s.redline;
    if (s.idleRpm != null) carSound.idleRpm = s.idleRpm;
    if (s.cylGains) carSound.cylGains = s.cylGains;
    carSound.firingIntervals = s.firingIntervals || null;
    if (s.orders) carSound.orders = s.orders;
    if (s.exhaustTone != null) carSound.exhaustTone = s.exhaustTone;
    if (s.intakeGain != null) carSound.intakeGain = s.intakeGain;
    if (s.intakeHz != null) carSound.intakeHz = s.intakeHz;
    if (s.rasp != null) carSound.rasp = s.rasp;
    if (s.drvBase != null) carSound.drvBase = s.drvBase;
    carSound.turbo = s.turbo || null;
    carSound.supercharger = s.supercharger || null;
    carSound.hybridWhine = !!s.hybridWhine;
    if (s.gearWhine != null) carSound.gearWhine = s.gearWhine;
    if (s.gearWhineHz != null) carSound.gearWhineHz = s.gearWhineHz;
    if (s.backfireGain != null) carSound.backfireGain = s.backfireGain;
    if (s.backfireFreq != null) carSound.backfireFreq = s.backfireFreq;
    if (s.limiterHz != null) carSound.limiterHz = s.limiterHz;
    for (let k = 0; k < 5; k++) fset(k + 1, carSound.freq[k], carSound.q[k], 1);
    fset(6, carSound.intakeHz, 1.35, 1);
    fset(34, carSound.backfireFreq, 1.9, 1);
    fset(35, Math.min(620, carSound.backfireFreq * 2.35), 1.0, 1);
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
    const _bp =
      C.birdPhrases && C.birdPhrases.length
        ? C.birdPhrases
        : [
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
  const core = {
    sr,
    PI,
    ctl,
    st,
    F,
    Z,
    RS,
    BI,
    PHN,
    mix,
    wA,
    wB,
    ex,
    ni,
    tk,
    eg,
    cb,
    sL,
    sR,
    t1,
    t2,
    oL,
    oR,
    L2,
    R2,
    L4,
    R4,
    L5,
    R5,
    VG,
    carSound,
    trackAmbient,
    rnd16,
    svf,
    birdStart,
    birdNote,
    K8,
    K20,
    K50,
    K200,
    K30,
    idx: {
      MG,
      RP,
      LD,
      FP,
      AMP,
      CYL,
      GP,
      SHT,
      DG,
      DP,
      SPD,
      SQ,
      SQP,
      SQJ,
      LSP,
      GUST,
      LOO,
      KRB,
      KPH,
      CRW,
      CPN,
      HIT,
      HITE,
      CLK,
      TM,
      CRE,
      VGS,
      NEXT,
      BV,
      FOL,
      SQA,
      SQW,
      CART,
      TPH,
      EPH,
      GPH,
      PLD,
      BFT,
      BFN,
      BFE,
      BFCD,
      TFL,
      TFP,
      TBST,
      OPH,
      SPH,
      LPH,
    },
    dp: 1,
    dist: 0,
    dg: 1,
    spd: 0,
  };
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
    sndProcessEngine(core, m, view);
    sndProcessVehicle(core, m);
    sndProcessEnvironment(core, m);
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
