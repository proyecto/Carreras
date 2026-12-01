"use strict";
// ---- 45_game.js
const GAME_CFG = (typeof window !== 'undefined' && window.__CFG_GAME_CORE_GAME)
  || (typeof require === 'function' ? (() => { try { return require('../../config/game/core/game.json'); } catch { return {}; } })() : {});
const _gsC = GAME_CFG.GS || {};
// Lógica de juego: entradas, simulación a paso fijo, cámaras y pose del coche.
const GS = {
  held: 0,
  keys: 0,
  prevKeys: 0,
  rivalKeys: 0,
  cam: 0,
  replay: null,
  replayOn: false,
  ai: false,
  tick60: 0,
  acc: 0,
  sub: 0,
  alpha: 1,
  cut: true,
  body: m4(),
  tmp: m4(),
  tmp2: m4(),
  ground: m4(),
  spin: new Float32Array(4),
  susp: new Float32Array(4),
  cx: 0,
  cy: 0,
  cz: 0,
  yaw: 0,
  steer: 0,
  speed: 0, // Estado interpolado para render
  chaseYaw: 0,
  chaseY: 0,
  chaseInit: false,
  hoodPos: new Float32Array(6),
  tvData: new Float32Array((_gsC.tvMaxCams ? _gsC.tvMaxCams.value : 64) * 4),
  tvN: 0,
  tvCur: -1,
  tvAim: new Float32Array(3),
  tvFov: _gsC.tvFov ? _gsC.tvFov.value : 0.3,
  pl: new Float64Array(2),
  v3: new Float32Array(6),
  fxOn: true,
  frozen: false,
  freeCam: false,
  padKeys: 0,
  lapSeen: 0,
  lapMax: 0,
  lapNew: false,
};
function createGsRival() {
  return {
    body: m4(),
    tmp: m4(),
    ground: m4(),
    spin: new Float32Array(4),
    susp: new Float32Array(4),
    cx: 0,
    cy: 0,
    cz: 0,
    yaw: 0,
    steer: 0,
    speed: 0,
  };
}
const GS_RIVAL = createGsRival();
const GS_RIVAL2 = createGsRival();
const GS_RIVAL3 = createGsRival();
// Cronómetro: LAP[0] tiempo inicio de vuelta actual, [1] última vuelta, [2] mejor vuelta, [3] estado
const LAP = new Float64Array(4);
// Entradas Gamepad API: acelerador, freno y dirección analógicos con zona muerta
const PADV = new Float64Array(3);

// Semáforo de salida FIA: delegado en raceDirectorInstance si está disponible
var RACE_START =
  typeof raceDirectorInstance !== "undefined"
    ? raceDirectorInstance
    : {
        active: false,
        state: "idle",
        t: 0,
        lightsCount: 0,
        goTime: 6.0,
        doneTime: 7.8,
        lastBeep: -1,
        triggerStart() {
          this.active = true;
          this.state = "countdown";
          this.t = 0;
          this.lightsCount = 0;
          this.lastBeep = -1;
          this.goTime = 5.0 + 0.8 + Math.random() * 1.2;
          this.doneTime = this.goTime + 1.8;
        },
        step(dt, vehicles = []) {
          if (!this.active) return;
          this.t += dt;
          if (this.state === "countdown") {
            const curLight = Math.min(5, Math.floor(this.t));
            if (curLight !== this.lightsCount) {
              this.lightsCount = curLight;
              if (curLight > 0 && curLight !== this.lastBeep) {
                this.lastBeep = curLight;
                if (typeof sndBeep === "function") sndBeep(480, 0.16, 0.28);
              }
            }
            if (this.t >= this.goTime) {
              this.state = "lights_out";
              if (typeof sndBeep === "function") sndBeep(1150, 0.38, 0.36);
              const tNow = typeof VEH !== "undefined" ? VEH.time : 0;
              if (typeof LAP !== "undefined") {
                LAP[0] = tNow;
                LAP[3] = 1;
              }
              if (typeof GAME !== "undefined") GAME.raceStartTime = tNow;
            } else {
              for (let i = 0; i < vehicles.length; i++) {
                if (vehicles[i]) {
                  vehicles[i].vx = 0;
                  vehicles[i].vy = 0;
                  vehicles[i].vz = 0;
                }
              }
            }
          } else if (this.state === "lights_out") {
            if (this.t >= this.doneTime) {
              this.active = false;
              this.state = "racing";
            }
          }
        },
      };

function onKeyDown(e) {
  if (
    GAME.ui &&
    typeof UI !== "undefined" &&
    (UI.st === ST.INICIO || UI.st === ST.PAUSA || UI.st === ST.RESULT)
  )
    return;
  if (
    typeof raceDirectorInstance !== "undefined" &&
    raceDirectorInstance.active &&
    raceDirectorInstance.state === "countdown"
  ) {
    if (
      e.code === "Space" ||
      e.code === "Enter" ||
      e.code === "KeyW" ||
      e.code === "ArrowUp" ||
      (typeof CONTROLS !== "undefined" && CONTROLS.isKey("throttle", e.code))
    ) {
      raceDirectorInstance.skipToLightsOut();
    }
  }
  const k = KEYMAP[e.code];
  if (k) {
    GS.held |= k;
    e.preventDefault();
  }
}
function onKeyUp(e) {
  const k = KEYMAP[e.code];
  if (k) {
    GS.held &= ~k;
    e.preventDefault();
  }
}
function onBlur() {
  GS.held = 0;
}

// Obtención del coche activo y rival utilizando exclusivamente modelos reales del catálogo cars/
const carObj = () =>
  CAR || (typeof CARS !== "undefined" ? CARS.active || CARS.list[0] : null);
const rivalObj = () => {
  if (typeof CARS === "undefined") return null;
  if (CARS.rival) return CARS.rival;
  if (CARS.list && CARS.list.length > 0) {
    const activeId = (CARS.active && CARS.active.id) || (CAR && CAR.id);
    const other = CARS.list.find(
      (c) => c && c.id !== activeId && typeof c.build === "function",
    );
    if (other) return other;
    return CARS.list[0];
  }
  return CAR || null;
};

// Instanciación de modelos para parrillas multi-coche (reutilización eficiente de buffers WebGPU)
function gameInit() {
  addEventListener("keydown", onKeyDown);
  addEventListener("keyup", onKeyUp);
  addEventListener("blur", onBlur);
  if (REPLAY_B64) {
    const bin = atob(REPLAY_B64);
    let n = 0;
    for (let i = 1; i < bin.length; i += 2) n += bin.charCodeAt(i);
    GS.replay = new Uint8Array(n);
    let o = 0;
    for (let i = 0; i < bin.length; i += 2) {
      const k = bin.charCodeAt(i),
        c = bin.charCodeAt(i + 1);
      for (let q = 0; q < c; q++) GS.replay[o++] = k;
    }
  }
  GS.replayOn = Q.has("replay") && !!GS.replay;
  GS.ai = Q.has("auto");
  // Cámaras de TV: torres fijas y exteriores de curvas
  if (typeof WORLD !== "undefined" && WORLD.tvCams && WORLD.tvCams.length) {
    const q = new Float64Array(5);
    for (const c of WORLD.tvCams) {
      const o = GS.tvN++ * 4;
      GS.tvData[o] = ((c.s % TRK.L) + TRK.L) % TRK.L;
      GS.tvData[o + 1] = c.x;
      GS.tvData[o + 2] = c.y;
      GS.tvData[o + 3] = c.z;
      // Recta de meta: cámara junto al muro de boxes (solo para cámaras anónimas procedurales)
      if (GS.tvN === 1 && !c.name) {
        trackPos(TRK.L - 95, 5.9, q);
        GS.tvData[o] = TRK.L - 95;
        GS.tvData[o + 1] = q[0];
        GS.tvData[o + 2] = q[1] + 3.4;
        GS.tvData[o + 3] = q[2];
      }
    }
  } else {
    const st = [
      [70, -1, 5.5],
      [262, -1, 4.5],
      [330, 1, 4],
      [430, -1, 4.2],
      [545, -1, 4.5],
      [640, 1, 4.5],
      [745, -1, 4],
      [860, 1, 4.5],
      [985, -1, 4.2],
      [1090, -1, 5],
      [1200, 1, 4],
      [1300, -1, 4.2],
      [1390, -1, 4],
      [1470, -1, 4.5],
      [1548, -1, 5.5],
    ];
    const p = new Float64Array(5);
    if (TRK.N > 0 && TRK.barL && TRK.barR && typeof trackPos === "function") {
      for (const [s, side, h] of st) {
        const i = Math.round(s / TRK.ds) % TRK.N,
          bar = side < 0 ? TRK.barL[i] : TRK.barR[i];
        trackPos(s, side * (bar + 2.2), p);
        const o = GS.tvN++ * 4;
        GS.tvData[o] = s;
        GS.tvData[o + 1] = p[0];
        GS.tvData[o + 2] = Math.max(typeof hfAt === "function" ? hfAt(p[0], p[2]) : p[1], p[1]) + h;
        GS.tvData[o + 3] = p[2];
      }
    }
  }
  // Colisiones con guardarraíles
  if (typeof PROPS !== "undefined" && PROPS.railD)
    for (let i = 0; i < TRK.N; i++) {
      const l = PROPS.railD(-1, i),
        r = PROPS.railD(1, i);
      if (l === l) TRK.barL[i] = Math.abs(l);
      if (r === r) TRK.barR[i] = Math.abs(r);
    }
  sndInit();
  gameWarmup();
  gameRestart();
}
// Calentamiento JIT de la simulación para estabilizar optimizaciones en V8
function gameWarmup() {
  const fx = GS.fxOn,
    rp = GS.replayOn;
  GS.replayOn = false;
  GS.ai = false;
  RT[2] = 1 / 120;
  vehicleReset(TRK.L + TRK.startS, TRK.startD, 0);
  for (let i = 0; i < 9000; i++) {
    const ph = (i / 300) | 0,
      t = i / 120;
    let k = aiKeys(t);
    if (ph % 7 === 3) k = K_S;
    else if (ph % 7 === 5) k = K_W | K_D | (i % 60 < 30 ? K_SPACE : 0);
    else if (ph % 11 === 9) k = K_W | K_A;
    if (i % 1500 === 1499) k |= K_R;
    if (i % 400 === 399) k |= K_C;
    // Maniobras de prueba con entradas analógicas y digitales
    if (ph & 1) {
      const f = 0.3 + (i % 71) / 100;
      GS.padKeys =
        K_PAD |
        K_PADS |
        (ph % 4 === 1 ? K_V : 0) |
        (k & (K_W | K_S | K_SPACE | K_C | K_R));
      PADV[0] = k & K_W ? f : 0;
      PADV[1] = k & K_S ? f : 0;
      PADV[2] = ((k & K_D ? 1 : 0) - (k & K_A ? 1 : 0)) * f;
      k = i % 9 === 0 ? k & (K_A | K_D) : 0;
    } else GS.padKeys = 0;
    GS.held = k;
    GS.acc = PHYS_DT * (1 + (i % 3 === 0 ? 0.5 : 0));
    gameTick(i % 4 === 0);
    sndControl();
    for (let q = 0; q < 3; q++) cascadeSetup(q); // Cascadas de sombra calculadas para las cámaras
  }
  // Calentamiento de ramas en alineación de texels
  {
    const cs = R.casc,
      m = cs.view;
    lightView(m);
    const rx = m[0],
      ry = m[4],
      rz = m[8],
      ux = m[1],
      uy = m[5],
      uz = m[9],
      t0 = -m[12],
      s0 = -m[13];
    for (let k = 0; k < 3000; k++) {
      const sc = k < 1500 ? 0.004 : 0.9,
        t = t0 + ((k % 1000) - 500) * sc,
        u = s0 + (((k * 7) % 1000) - 500) * sc,
        x = rx * t + ux * u,
        y = ry * t + uy * u,
        z = rz * t + uz * u;
      cs.focusOn = true;
      cs.focus[0] = x;
      cs.focus[1] = y;
      cs.focus[2] = z;
      cascadeSetup(k % 3);
      cs.focusOn = false;
      setCamera(x, y, z, x + ux, y + uy, z + uz, 0.9);
      cascadeSetup(k % 3);
    }
  }
  GS.held = 0;
  GS.padKeys = 0;
  LAP[2] = 0;
  GS.fxOn = fx;
  GS.replayOn = rp;
  GS.ai = Q.has("auto");
  RT[0] = 0;
  RT[2] = 1 / 60;
}
// Precalentamiento de GPU: compila variantes de pipeline y precarga texturas
async function gamePrewarm() {
  RT[2] = 1 / 60;
  GS.frozen = true;
  let worst = 0;
  for (let i = 0; i < 36; i++) {
    vehicleReset((i * TRK.L) / 36, (i % 3) - 1, 0);
    VEH.slip.fill(1);
    VEH.vx = 25;
    for (let k = 0; k < 6; k++) fxStep();
    VEH.slip.fill(0);
    VEH.vx = 0; // Emisión de humo y partículas para compilar pipeline
    GS.cam = i % 3;
    GS.chaseInit = false;
    GS.tvCur = -1;
    GS.cut = true;
    gameTick(true);
    renderFrame();
    gameTick(true);
    renderFrame();
    if (i >= 6) {
      // Exclusión de los primeros frames de la media
      await G.dev.queue.onSubmittedWorkDone();
      const t0 = performance.now();
      for (let k = 0; k < 4; k++) {
        gameTick(true);
        renderFrame();
      }
      await G.dev.queue.onSubmittedWorkDone();
      const ms = (performance.now() - t0) / 4;
      if (ms > worst) worst = ms;
    }
  }
  GS.frozen = false;
  gameRestart();
  return worst;
}
