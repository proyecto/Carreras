"use strict";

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
    redline: 7600,
    idleRpm: 1350,
    freq: [64, 136, 278, 610, 1340],
    q: [2.1, 2.8, 3.4, 2.9, 2.2],
    cylGains: [1.0, 0.72, 0.98, 0.68, 1.05, 0.7, 0.96, 0.74],
    firingIntervals: [0.84, 1.16, 0.92, 1.08, 0.84, 1.16, 0.92, 1.08],
    orders: [0.42, 0.64, 0.30, 0.14],
    exhaustTone: 0.92,
    intakeGain: 1.2,
    intakeHz: 1200,
    rasp: 0.4,
    drvBase: 1.75,
    turbo: null,
    supercharger: null,
    hybridWhine: false,
    gearWhine: 0.44,
    gearWhineHz: 390,
    backfireGain: 0.95,
    backfireFreq: 125,
    limiterHz: 21,
    rivalFilterMul: 2.4,
  };
  const nCyl = cs.cylinders || base.nCyl || 8;
  const bfBase = cs.backfireGain != null ? cs.backfireGain : (base.backfireGain != null ? base.backfireGain : 0.88);
  const prof = {
    architecture: key,
    freq: Array.isArray(cs.freq) && cs.freq.length === 5 ? cs.freq : base.freq,
    q: Array.isArray(cs.q) && cs.q.length === 5 ? cs.q : base.q,
    cDiv: cs.cDiv != null ? cs.cDiv : (base.cDiv != null ? base.cDiv : Math.round(120 / nCyl)),
    nCyl,
    redline: cs.redline || base.redline || 7600,
    idleRpm: cs.idleRpm || base.idleRpm || 1300,
    cylGains: Array.isArray(cs.cylGains) && cs.cylGains.length >= nCyl ? cs.cylGains : base.cylGains,
    firingIntervals:
      Array.isArray(cs.firingIntervals) && cs.firingIntervals.length >= nCyl
        ? cs.firingIntervals
        : base.firingIntervals || null,
    orders: Array.isArray(cs.orders) && cs.orders.length === 4 ? cs.orders : (base.orders || [0.2, 0.58, 0.38, 0.22]),
    exhaustTone: cs.exhaustTone != null ? cs.exhaustTone : (base.exhaustTone != null ? base.exhaustTone : 1.0),
    intakeGain: cs.intakeGain != null ? cs.intakeGain : (base.intakeGain != null ? base.intakeGain : 1.2),
    intakeHz: cs.intakeHz != null ? cs.intakeHz : (base.intakeHz != null ? base.intakeHz : 1380),
    rasp: cs.rasp != null ? cs.rasp : (base.rasp != null ? base.rasp : 0.42),
    drvBase: cs.drvBase != null ? cs.drvBase : base.drvBase,
    turbo: cs.turbo !== undefined ? cs.turbo : (base.turbo || null),
    supercharger: cs.supercharger !== undefined ? cs.supercharger : (base.supercharger || null),
    hybridWhine: cs.hybridWhine != null ? !!cs.hybridWhine : !!base.hybridWhine,
    gearWhine: cs.gearWhine != null ? cs.gearWhine : base.gearWhine,
    gearWhineHz: cs.gearWhineHz != null ? cs.gearWhineHz : (base.gearWhineHz || 400),
    backfireGain: bfBase * _auV("backfires.masterGain", 0.95),
    backfireFreq: cs.backfireFreq != null ? cs.backfireFreq : (base.backfireFreq || 135),
    limiterHz: cs.limiterHz != null ? cs.limiterHz : (base.limiterHz || 21),
    rivalFilterMul: cs.rivalFilterMul != null ? cs.rivalFilterMul : (base.rivalFilterMul || 2.6),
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
    kerb = 0,
    hasGravel = false;
  const _tc = (typeof _auC !== "undefined" && _auC && _auC.tyreCue) || {};
  const usBoost = (V.understeer || 0) * (_tc.understeerBoost ? _tc.understeerBoost.value : 0.42);
  const lockSlip = _tc.lockedSlip ? _tc.lockedSlip.value : 0.92;
  const gravGain = _tc.gravelLooseGain ? _tc.gravelLooseGain.value : 0.35;
  const kerbGain = _tc.kerbGain ? _tc.kerbGain.value : 0.28;
  for (let i = 0; i < 4; i++) {
    const z = V.wzone[i];
    const locked = V.wheelLocked && V.wheelLocked[i] ? lockSlip : 0;
    const s = Math.max(V.slip[i], locked, i < 2 ? usBoost : 0);
    if (z === ZONE.GRASS || z === ZONE.GRAVEL || z === ZONE.ROUGH) {
      if (z === ZONE.GRAVEL) hasGravel = true;
      loose += z === ZONE.GRAVEL ? gravGain : 0.25;
    } else {
      if (z === ZONE.KERB) kerb += kerbGain;
      if (s > 0.03) {
        if (i & 1) {
          if (s > sr) sr = s;
        } else if (s > sl) sl = s;
      }
    } // El neumático solo chirría en asfalto/superficie dura
  }
  if ((V.kerbJolt || 0) > 0.02) kerb = Math.min(1.0, kerb + V.kerbJolt * 1.4);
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
  // Distinguir grava real (>1000) y sausage kerbs 3D (>1000) en los controles de superficie
  let isSausageKerb = false;
  if (kerb > 0.02 && typeof TRK !== "undefined" && TRK && TRK.N) {
    const ki = ((Math.floor((V.s || 0) / (TRK.ds || 4)) % TRK.N) + TRK.N) % TRK.N;
    const kArr = (V.d || 0) < 0 ? TRK.kerbL : TRK.kerbR;
    if (kArr && kArr[ki] === 3) isSausageKerb = true;
  }
  const looseVal = Math.min(999, loose * kv * 1000);
  const kerbVal = Math.min(999, kerb * kv * 1000);
  c[7] = hasGravel && looseVal > 5 ? 1000 + looseVal : looseVal;
  c[8] = isSausageKerb && kerbVal > 5 ? 1000 + kerbVal : kerbVal;
  c[9] = dist * 10;
  c[10] = dop * 10000;
  c[11] = lsp * 100;
  // Resonancia acústica al pasar pegado al muro de boxes o barreras laterales (> 25 m/s)
  let wallEcho = 0;
  if (typeof TRK !== "undefined" && TRK && TRK.N && sp > 25) {
    const wi = ((Math.floor((V.s || 0) / (TRK.ds || 4)) % TRK.N) + TRK.N) % TRK.N;
    const bD = (V.d || 0) < 0 ? (TRK.barL ? TRK.barL[wi] : 12) : (TRK.barR ? TRK.barR[wi] : 12);
    const gap = bD - Math.abs(V.d || 0);
    if (gap < 3.5) wallEcho = (1 - Math.max(0, gap) / 3.5) * Math.min(1, (sp - 25) / 45);
  }
  c[12] = Math.min(1000, 1000 / (1 + (pd * pd) / 2025) + wallEcho * 320);
  c[13] = ((px * -fw[2] + pz * fw[0]) / (pd * fl)) * 1000;
  c[14] = _SND_EXTRA.busBound ? 0 : V.hits & 1023;
  // Humedad local del asfalto en pasos de rueda (0..1000)
  const wetAudio =
    typeof WeatherSystem !== "undefined" && typeof WeatherSystem.getLocalWetness === "function"
      ? WeatherSystem.getLocalWetness(V.s || 0, V.d || 0)
      : typeof GAME !== "undefined" && GAME.weather === "wet"
        ? 0.9
        : 0;
  c[15] = Math.round(Math.max(0, Math.min(1, wetAudio)) * 1000);
}
function sndWorkletSource(coreCfg) {
  return (
    "const CFG=" +
    JSON.stringify(coreCfg) +
    ";" +
    [sndProcessEngine, sndProcessVehicle, sndProcessEnvironment]
      .map((fn) => fn.toString())
      .join(";") +
    ";const mk=" +
    sndCore.toString() +
    ';const N=[];for(let i=0;i<16;i++)N.push("p"+i);registerProcessor("uno",class extends AudioWorkletProcessor{static get parameterDescriptors(){return N.map(n=>({name:n,defaultValue:0,automationRate:"k-rate"}))}constructor(){super();const s=this.s=mk(sampleRate,CFG),a=new Float32Array(128),b=new Float32Array(128),c=s.ctl;this.port.onmessage=e=>{if(e.data&&e.data.type==="carSound")s.setCarSound(e.data.sound);if(e.data&&e.data.type==="trackAmbient")s.setTrackAmbient(e.data.ambient);};for(let i=0;i<1600;i++){c[0]=1|(i>>8)%3<<2;c[1]=900+i*37%5600;c[2]=i*13%1001;c[3]=(i>>6)%6;c[4]=i*29%5000;c[5]=i&256?i*7%1000:0;c[6]=i&512?i*11%1000:0;c[7]=i&128?500:0;c[8]=i&64?500:0;c[9]=i*3%900;c[10]=9000+i*17%2000;c[11]=i*29%5000;c[12]=i*5%1000;c[13]=i*19%2000-1000;c[14]=i>>5;s.render(a,b,0,128)}s.reset()}process(i,o,p){const s=this.s,c=s.ctl,q=o[0];for(let k=0;k<16;k++)c[k]=p[N[k]][0];s.render(q[0],q[1],0,q[0].length);return true}})'
  );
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
  // Precalentamiento del sintetizador para optimización anticipada en V8.
  const code = sndWorkletSource(coreCfg);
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

