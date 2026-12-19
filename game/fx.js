"use strict";
// ---- 44_fx.js
// Efectos: marcas de neumáticos (calcomanías en quads) y humo/polvo (partículas instanciadas). Todo preasignado.
const FX_CFG =
  (typeof window !== "undefined" && window.__CFG_GAME_FX) ||
  (typeof require === "function"
    ? (() => {
        try {
          return require("../config/game/fx.json");
        } catch {
          return {};
        }
      })()
    : {});
const _fxC = FX_CFG.fx || {};
const SK_N = _fxC.maxSkidSegments ? _fxC.maxSkidSegments.value : 4096;
const PT_N = _fxC.maxParticles ? _fxC.maxParticles.value : 900;
const FX = {
  sk: new Float32Array(SK_N * 6 * 5),
  skHead: 0,
  skLo: 1e9,
  skHi: -1,
  skBuf: null,
  skPipe: null,
  last: new Float32Array(4 * 8),
  active: new Uint8Array(4),
  p: new Float32Array(PT_N * 12),
  pAlive: 0,
  pNext: 0,
  inst: new Float32Array(PT_N * 12),
  pBuf: null,
  pFam: null,
  pBG: null,
  seed: new Uint32Array([7]),
};
function fxInit() {
  FX.skBuf = mkBuf(FX.sk.byteLength, BU.V);
  const code = wgslPP("skid", SH_DEFS),
    mod = mkShader("skid", SH_DEFS),
    bgls = reflectBGLs(code);
  bgls[0] = R.bgl0;
  const none = { format: "rgba16float", writeMask: 0 };
  R.pending.push(
    G.dev
      .createRenderPipelineAsync({
        layout: G.dev.createPipelineLayout({
          bindGroupLayouts: [bgls[0], bgls[1]],
        }),
        vertex: {
          module: mod,
          entryPoint: "vs",
          buffers: [
            {
              arrayStride: 20,
              attributes: [
                { shaderLocation: 0, offset: 0, format: "float32x3" },
                { shaderLocation: 1, offset: 12, format: "float32x2" },
              ],
            },
          ],
        },
        fragment: {
          module: mod,
          entryPoint: "fs",
          targets: [
            {
              format: "rgba8unorm-srgb",
              blend: {
                color: {
                  srcFactor: "src-alpha",
                  dstFactor: "one-minus-src-alpha",
                },
                alpha: { srcFactor: "zero", dstFactor: "one" },
              },
            },
            none,
            { format: "rgba8unorm", writeMask: 0 },
          ],
        },
        primitive: { topology: "triangle-list", cullMode: "none" },
        depthStencil: {
          format: "depth32float",
          depthWriteEnabled: false,
          depthCompare: "greater-equal",
          depthBias: 6,
          depthBiasSlopeScale: 2,
        },
      })
      .then((p) => {
        FX.skPipe = p;
      }),
  );
  R.decals.push({
    draw(pass) {
      if (!FX.skPipe) return;
      pass.setPipeline(FX.skPipe);
      pass.setVertexBuffer(0, FX.skBuf);
      pass.draw(SK_N * 6);
    },
  });
  FX.pBuf = mkBuf(FX.inst.byteLength, BU.V);
  FX.pFam = mkFwdFamily("particles", {
    src: "particles",
    cull: "none",
    buffers: [
      {
        arrayStride: 48,
        stepMode: "instance",
        attributes: [
          { shaderLocation: 0, offset: 0, format: "float32x4" },
          { shaderLocation: 1, offset: 16, format: "float32x4" },
          { shaderLocation: 2, offset: 32, format: "float32x4" },
        ],
      },
    ],
    blend: {
      color: { srcFactor: "one", dstFactor: "one-minus-src-alpha" },
      alpha: { srcFactor: "zero", dstFactor: "one" },
    },
  });
  R.transparents.push({
    draw(pass) {
      if (!FX.pFam.pipe || !FX.pAlive) return;
      if (!FX.pBG) FX.pBG = fwdBindGroup(FX.pFam);
      pass.setPipeline(FX.pFam.pipe);
      pass.setBindGroup(3, FX.pBG);
      pass.setVertexBuffer(0, FX.pBuf);
      pass.draw(6, FX.pAlive);
    },
  });
}
function fxReset() {
  FX.sk.fill(0);
  FX.skLo = 0;
  FX.skHi = SK_N * 30;
  FX.skHead = 0;
  FX.active.fill(0);
  FX.p.fill(0);
  FX.pAlive = 0;
  FX.pNext = 0;
  FX.seed[0] = 7;
}
// Entero pseudoaleatorio 0..65535
function fxRnd() {
  const s = FX.seed;
  let x = s[0];
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  s[0] = x;
  return (s[0] >>> 8) & 0xffff;
}
// Por paso de física: extiende marcas y emite partículas en ruedas que derrapan
function fxStep() {
  const V = VEH,
    L = FX.last;
  for (let i = 0; i < 4; i++) {
    const sl = V.slip[i],
      zone = V.wzone[i],
      hard =
        zone === ZONE.ASPHALT ||
        zone === ZONE.KERB ||
        zone === ZONE.PIT ||
        zone === ZONE.CONCRETE;
    const x = V.wx[i],
      y = V.wy[i] + 0.012,
      z = V.wz[i],
      o = i * 8;
    if ((zone === ZONE.ASPHALT || zone === ZONE.PIT) && sl > 0.5) {
      if (!FX.active[i]) {
        FX.active[i] = 1;
        L[o] = x;
        L[o + 1] = y;
        L[o + 2] = z;
        L[o + 6] = 0;
        L[o + 7] = 0;
      } else {
        const dx = x - L[o],
          dz = z - L[o + 2],
          d = Math.sqrt(dx * dx + dz * dz);
        if (d > 0.14) {
          const nx = (-dz / d) * 0.082,
            nz = (dx / d) * 0.082,
            a = Math.min(1, (sl - 0.5) * 2.4) * 0.8;
          const hadPrev = L[o + 7] > 0,
            pnx = hadPrev ? L[o + 3] : nx,
            pnz = hadPrev ? L[o + 4] : nz,
            pa = L[o + 6];
          const b = FX.skHead * 30;
          FX.skHead = (FX.skHead + 1) % SK_N;
          const S = FX.sk,
            ax = L[o] - pnx,
            az = L[o + 2] - pnz,
            bx = L[o] + pnx,
            bz = L[o + 2] + pnz,
            py = L[o + 1];
          S[b] = ax;
          S[b + 1] = py;
          S[b + 2] = az;
          S[b + 3] = pa;
          S[b + 4] = -1;
          S[b + 5] = bx;
          S[b + 6] = py;
          S[b + 7] = bz;
          S[b + 8] = pa;
          S[b + 9] = 1;
          S[b + 10] = x + nx;
          S[b + 11] = y;
          S[b + 12] = z + nz;
          S[b + 13] = a;
          S[b + 14] = 1;
          S[b + 15] = ax;
          S[b + 16] = py;
          S[b + 17] = az;
          S[b + 18] = pa;
          S[b + 19] = -1;
          S[b + 20] = x + nx;
          S[b + 21] = y;
          S[b + 22] = z + nz;
          S[b + 23] = a;
          S[b + 24] = 1;
          S[b + 25] = x - nx;
          S[b + 26] = y;
          S[b + 27] = z - nz;
          S[b + 28] = a;
          S[b + 29] = -1;
          if (b < FX.skLo) FX.skLo = b;
          if (b + 30 > FX.skHi) FX.skHi = b + 30;
          L[o] = x;
          L[o + 1] = y;
          L[o + 2] = z;
          L[o + 3] = nx;
          L[o + 4] = nz;
          L[o + 6] = a;
          L[o + 7] = 1;
        }
      }
    } else FX.active[i] = 0;
    // Partículas (parámetros desde config/game/fx.json)
    const speed = Math.sqrt(V.vx * V.vx + V.vy * V.vy);
    const isLocked = !!(V.wheelLocked && V.wheelLocked[i]);
    const lockBase = _fxC.lockedSmokeBaseRate ? _fxC.lockedSmokeBaseRate.value : 0.55;
    const lockGain = _fxC.lockedSmokeSpeedGain ? _fxC.lockedSmokeSpeedGain.value : 0.02;
    const gravRate = _fxC.gravelDustRate ? _fxC.gravelDustRate.value : 0.55;
    const rate = hard
      ? isLocked && speed > 4
        ? Math.min(1.0, lockBase + speed * lockGain)
        : sl > 0.72
          ? (sl - 0.72) * 0.9 * Math.min(1, speed * 0.1)
          : 0
      : zone === ZONE.GRAVEL
        ? (speed > 5 ? Math.min(1, (speed - 5) / 16) * gravRate : 0)
        : zone === ZONE.ROUGH
          ? (speed > 6 ? Math.min(1, (speed - 6) / 18) * 0.22 : 0)
          : sl > 0.7 && speed > 18
            ? Math.min(0.045, (sl - 0.7) * 0.08)
            : 0;
    for (let rep = 0; rep < (isLocked ? 3 : 2); rep++)
      if (rate > 0 && fxRnd() < rate * (rep ? 0.6 : 1) * 65536) {
        const q = FX.pNext * 12,
          p = FX.p,
          K = 1 / 65536;
        FX.pNext = (FX.pNext + 1) % PT_N;
        const c = Math.cos(V.yaw),
          s = Math.sin(V.yaw),
          wvx = V.vx * c - V.vy * s,
          wvz = V.vx * s + V.vy * c;
        p[q] = x + (fxRnd() * K - 0.5) * 0.25;
        p[q + 1] = y + 0.08;
        p[q + 2] = z + (fxRnd() * K - 0.5) * 0.25;
        p[q + 3] = wvx * 0.18 + (fxRnd() * K - 0.5) * 1.1;
        p[q + 4] = 0.5 + fxRnd() * K * 0.7;
        p[q + 5] = wvz * 0.18 + (fxRnd() * K - 0.5) * 1.1;
        p[q + 6] = 0;
        p[q + 7] = hard ? 0.8 + fxRnd() * K * 0.9 : 0.8 + fxRnd() * K * 0.7;
        p[q + 8] = 0.16 + fxRnd() * K * 0.14;
        p[q + 9] = fxRnd() * K * 6.28;
        p[q + 10] = hard ? 0 : zone === ZONE.GRAVEL ? 1 : 2;
        p[q + 11] = fxRnd() * K;
      }
  }
  // Estela de spray de agua en lluvia (jugador + rivales cercanos sobre asfalto)
  if (typeof GAME !== "undefined" && GAME.weather === "wet") {
    const K = 1 / 65536;
    const emitSprayFor = (veh, isPlayer) => {
      if (!veh || !veh.wx) return;
      const spd = Math.sqrt(veh.vx * veh.vx + veh.vy * veh.vy);
      if (spd < 11) return;
      if (!isPlayer) {
        const dx = veh.x - V.x,
          dz = veh.z - V.z;
        if (dx * dx + dz * dz > 120 * 120) return;
      }
      const c = Math.cos(veh.yaw),
        s = Math.sin(veh.yaw),
        wvx = veh.vx * c - veh.vy * s,
        wvz = veh.vx * s + veh.vy * c;
      const spdK = Math.min(1.0, (spd - 10) / 55);
      const startIdx = isPlayer ? 0 : 2; // Rivales emiten desde eje trasero para máxima eficiencia
      for (let i = startIdx; i < 4; i++) {
        const z0 = veh.wzone ? veh.wzone[i] : ZONE.ASPHALT;
        if (
          z0 !== ZONE.ASPHALT &&
          z0 !== ZONE.KERB &&
          z0 !== ZONE.PIT &&
          z0 !== ZONE.CONCRETE
        )
          continue;
        if (fxRnd() < (isPlayer ? 0.45 : 0.65) * spdK * 65536) {
          const q = FX.pNext * 12,
            p = FX.p;
          FX.pNext = (FX.pNext + 1) % PT_N;
          p[q] = veh.wx[i] - c * 0.35 + (fxRnd() * K - 0.5) * 0.3;
          p[q + 1] = veh.wy[i] + 0.14 + fxRnd() * K * 0.16;
          p[q + 2] = veh.wz[i] - s * 0.35 + (fxRnd() * K - 0.5) * 0.3;
          p[q + 3] = wvx * 0.28 + (fxRnd() * K - 0.5) * 1.4;
          p[q + 4] = 0.65 + spdK * 1.65 + fxRnd() * K * 0.7;
          p[q + 5] = wvz * 0.28 + (fxRnd() * K - 0.5) * 1.4;
          p[q + 6] = 0;
          p[q + 7] = 0.42 + fxRnd() * K * 0.48;
          p[q + 8] = 0.24 + spdK * 0.28;
          p[q + 9] = fxRnd() * K * 6.28;
          p[q + 10] = 4; // Spray de agua
          p[q + 11] = fxRnd() * K;
        }
      }
    };
    emitSprayFor(V, true);
    if (
      typeof gridManagerInstance !== "undefined" &&
      gridManagerInstance.rivals
    ) {
      for (let r = 0; r < gridManagerInstance.rivals.length; r++) {
        emitSprayFor(gridManagerInstance.rivals[r].veh, false);
      }
    }
  }
  // Chispas metálicas del fondo plano cuando la suspensión toca tope (compresión Eau Rouge / pianos a alta velocidad)
  const bot = V.bottoming || 0;
  const spdSpark = Math.sqrt(V.vx * V.vx + V.vy * V.vy);
  const minBot = _fxC.sparkMinBottoming ? _fxC.sparkMinBottoming.value : 0.3;
  const minSparkSpd = _fxC.sparkMinSpeedMs ? _fxC.sparkMinSpeedMs.value : 42.0;
  if (bot > minBot && spdSpark > minSparkSpd) {
    const c = Math.cos(V.yaw),
      s = Math.sin(V.yaw),
      wvx = V.vx * c - V.vy * s,
      wvz = V.vx * s + V.vy * c;
    const K = 1 / 65536;
    const sparkCount = bot > 0.5 ? 4 : 2;
    for (let rep = 0; rep < sparkCount; rep++) {
      if (fxRnd() < bot * 0.9 * 65536) {
        const q = FX.pNext * 12,
          p = FX.p;
        FX.pNext = (FX.pNext + 1) % PT_N;
        const lat = (fxRnd() * K - 0.5) * 1.1;
        const lon = -0.35 - fxRnd() * K * 0.9;
        p[q] = V.x + c * lon - s * lat;
        p[q + 1] = V.y + 0.06;
        p[q + 2] = V.z + s * lon + c * lat;
        p[q + 3] = wvx * 0.35 - c * (4 + fxRnd() * K * 5) + (fxRnd() * K - 0.5) * 2.2;
        p[q + 4] = 0.8 + fxRnd() * K * 2.2;
        p[q + 5] = wvz * 0.35 - s * (4 + fxRnd() * K * 5) + (fxRnd() * K - 0.5) * 2.2;
        p[q + 6] = 0;
        p[q + 7] = 0.16 + fxRnd() * K * 0.22;
        p[q + 8] = 0.045 + fxRnd() * K * 0.045;
        p[q + 9] = fxRnd() * K * 6.28;
        p[q + 10] = 3; // Chispa incandescente
        p[q + 11] = fxRnd() * K;
      }
    }
  }
  // Llamaradas de escape (backfire) al reducir marcha o cortar gas a altas RPM
  if ((V.backfire || 0) > 0.25) {
    const c = Math.cos(V.yaw),
      s = Math.sin(V.yaw),
      wvx = V.vx * c - V.vy * s,
      wvz = V.vx * s + V.vy * c;
    const K = 1 / 65536;
    for (let rep = 0; rep < 2; rep++) {
      if (fxRnd() < V.backfire * 0.85 * 65536) {
        const q = FX.pNext * 12,
          p = FX.p;
        FX.pNext = (FX.pNext + 1) % PT_N;
        const side = (rep === 0 ? -0.34 : 0.34) + (fxRnd() * K - 0.5) * 0.08;
        const lon = -2.18;
        p[q] = V.x + c * lon - s * side;
        p[q + 1] = V.y + 0.34 + (fxRnd() * K - 0.5) * 0.05;
        p[q + 2] = V.z + s * lon + c * side;
        p[q + 3] = wvx * 0.5 - c * (6.5 + fxRnd() * K * 3.5);
        p[q + 4] = 0.15 + fxRnd() * K * 0.35;
        p[q + 5] = wvz * 0.5 - s * (6.5 + fxRnd() * K * 3.5);
        p[q + 6] = 0;
        p[q + 7] = 0.09 + fxRnd() * K * 0.07;
        p[q + 8] = 0.14 + fxRnd() * K * 0.1;
        p[q + 9] = fxRnd() * K * 6.28;
        p[q + 10] = 5; // Llamarada de escape
        p[q + 11] = fxRnd() * K;
      }
    }
  }
}
// Por frame: integra física de partículas y sube búferes modificados
function fxFrame() {
  const dt = RT[1];
  if (FX.skHi > FX.skLo) {
    G.dev.queue.writeBuffer(
      FX.skBuf,
      FX.skLo * 4,
      FX.sk,
      FX.skLo,
      FX.skHi - FX.skLo,
    );
    FX.skLo = 1e9;
    FX.skHi = -1;
  }
  const p = FX.p,
    o = FX.inst;
  let n = 0;
  for (let i = 0; i < PT_N; i++) {
    const q = i * 12,
      life = p[q + 7];
    if (life <= 0) continue;
    const age = p[q + 6] + dt;
    if (age >= life) {
      p[q + 7] = 0;
      continue;
    }
    p[q + 6] = age;
    const kind = p[q + 10];
    const isEmissiveFx = kind === 3 || kind === 5;
    if (kind === 3) {
      // Física balística rápida para chispas del fondo plano
      p[q + 4] -= 9.8 * dt;
      p[q] += p[q + 3] * dt;
      p[q + 1] = Math.max(0.02, p[q + 1] + p[q + 4] * dt);
      p[q + 2] += p[q + 5] * dt;
    } else if (kind === 5) {
      p[q] += p[q + 3] * dt;
      p[q + 1] += p[q + 4] * dt;
      p[q + 2] += p[q + 5] * dt;
    } else {
      const k = Math.exp(-dt * 1.6);
      p[q + 3] = p[q + 3] * k + R.wind[0] * 0.6 * dt;
      p[q + 5] = p[q + 5] * k + R.wind[1] * 0.6 * dt;
      p[q + 4] = p[q + 4] * Math.exp(-dt * 0.9) + 0.25 * dt;
      p[q] += p[q + 3] * dt;
      p[q + 1] += p[q + 4] * dt;
      p[q + 2] += p[q + 5] * dt;
    }
    const t = age / life,
      w = n * 12;
    o[w] = p[q];
    o[w + 1] = p[q + 1] + (isEmissiveFx ? 0 : p[q + 8] * 0.5);
    o[w + 2] = p[q + 2];
    o[w + 3] =
      kind === 3
        ? p[q + 8] * (1 - t * 0.55)
        : kind === 5
          ? p[q + 8] * (1 + t * 0.8)
          : p[q + 8] * (1 + Math.sqrt(t) * (kind === 0 ? 3.4 : 3.2));
    const a =
      isEmissiveFx
        ? Math.max(0, 1 - t * t)
        : kind === 4
          ? (Math.min(1, t * 28) * Math.pow(1 - t, 1.5) * 0.36) / (1 + t * 1.6)
          : (Math.min(1, t * 45) * Math.pow(1 - t, 1.6) * (kind === 0 ? 0.5 : 0.42)) /
            (1 + t * 2.2);
    if (kind === 3) {
      o[w + 4] = 1.0;
      o[w + 5] = 0.72 - t * 0.35;
      o[w + 6] = 0.22 - t * 0.18;
    } else if (kind === 5) {
      // Llamarada de escape: núcleo azul-blanco -> cola naranja
      o[w + 4] = 0.55 + t * 0.45;
      o[w + 5] = 0.65 - t * 0.25;
      o[w + 6] = 1.0 - t * 0.9;
    } else if (kind === 4) {
      // Spray de agua traslúcido en pista mojada
      o[w + 4] = 0.72;
      o[w + 5] = 0.79;
      o[w + 6] = 0.86;
    } else if (kind === 0) {
      o[w + 4] = 0.5;
      o[w + 5] = 0.52;
      o[w + 6] = 0.55;
    } else if (kind === 1) {
      o[w + 4] = 0.55;
      o[w + 5] = 0.48;
      o[w + 6] = 0.38;
    } else {
      o[w + 4] = 0.5;
      o[w + 5] = 0.44;
      o[w + 6] = 0.33;
    }
    o[w + 7] = a;
    o[w + 8] = p[q + 9] + t * 0.8;
    o[w + 9] = p[q + 11];
    o[w + 10] = isEmissiveFx ? 1.0 : 0.0;
    o[w + 11] = 0.0;
    n++;
  }
  FX.pAlive = n;
  if (n) G.dev.queue.writeBuffer(FX.pBuf, 0, o, 0, n * 12);
}
BUILD.push(async () => {
  if (GAME.mode !== "test" && GAME.mode !== "car") fxInit();
});
