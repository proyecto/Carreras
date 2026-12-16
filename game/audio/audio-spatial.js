"use strict";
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

    if (!Number.isFinite(baseHz) || !Number.isFinite(vol) || !Number.isFinite(pan)) {
      voice.gain.gain.setTargetAtTime(0, now, 0.03);
      continue;
    }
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
