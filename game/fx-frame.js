"use strict";
/**
 * fx-frame.js - Sincronización por frame de buffers GPU para partículas y marcas de frenada.
 * Responsabilidad Única (SRP):
 * - Empaquetar y subir a la GPU los buffers de partículas, lluvia y marcas de neumático en cada frame.
 */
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
          : kind === 6
            ? p[q + 8]
            : p[q + 8] * (1 + Math.sqrt(t) * (kind === 7 ? 3.8 : kind === 0 ? 3.4 : 3.2));
    const a =
      isEmissiveFx
        ? Math.max(0, 1 - t * t)
        : kind === 6
          ? 0.92
          : kind === 7
            ? (Math.min(1, t * 35) * Math.pow(1 - t, 1.3) * 0.72) / (1 + t * 1.4)
            : kind === 8
              ? (Math.min(1, t * 35) * Math.pow(1 - t, 1.4) * 0.65) / (1 + t * 1.5)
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
    } else if (kind === 6) {
      // Escombro de carbono / chapa oscura sobre el asfalto
      o[w + 4] = 0.12;
      o[w + 5] = 0.13;
      o[w + 6] = 0.15;
    } else if (kind === 7) {
      // Vapor blanco denso de radiador
      o[w + 4] = 0.95;
      o[w + 5] = 0.97;
      o[w + 6] = 1.0;
    } else if (kind === 8) {
      // Humo azulado-gris de aceite/motor
      o[w + 4] = 0.36;
      o[w + 5] = 0.42;
      o[w + 6] = 0.54;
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
