"use strict";
(globalThis.UrbanContainmentBuilders ||= {}).runoffs = function (state) {
  const { config, mb, P, getWallD, hw, frame, S1, REG, sign, colorFn, bxFn } = state;
  // =========================================================================
  // 2. ESCAPATORIAS URBANAS ASFALTADAS CON BARRERAS TECPRO
  // =========================================================================
  const tecproWall = (sStart, sEnd, side, offsetWall) => {
    const tpI0 = mb.ni;
    const bLen = 1.6,
      bH = 1.25,
      bD = 0.65;
    const nBlocks = Math.max(4, Math.round(Math.abs(sEnd - sStart) / bLen));
    const step = (sEnd - sStart) / nBlocks;

    for (let b = 0; b < nBlocks; b++) {
      const s0 = sStart + b * step,
        s1 = sStart + (b + 1) * step;
      const d0 = getWallD(s0, side) - side * offsetWall,
        d1 = getWallD(s1, side) - side * offsetWall;
      const p0 = P(s0, d0),
        p1 = P(s1, d1);
      const dx = p1[0] - p0[0],
        dz = p1[2] - p0[2];
      const segLen = Math.hypot(dx, dz);
      if (segLen < 1e-3) continue;

      const tx = dx / segLen,
        tz = dz / segLen;
      const inX = tz * side,
        inZ = -tx * side;
      const isRed = b % 2 === 0;

      mb.mat(2, 60, 40);
      if (isRed) colorFn(mb, 0.88, 0.06, 0.06);
      else colorFn(mb, 0.95, 0.95, 0.95);

      const x0 = p0[0],
        y0 = p0[1],
        z0 = p0[2];
      const x1 = p1[0],
        y1 = p1[1],
        z1 = p1[2];
      const x0_t = x0,
        y0_t = y0 + bH,
        z0_t = z0;
      const x1_t = x1,
        y1_t = y1 + bH,
        z1_t = z1;
      const x0_b = x0 - inX * bD,
        y0_b = y0 + bH,
        z0_b = z0 - inZ * bD;
      const x1_b = x1 - inX * bD,
        y1_b = y1 + bH,
        z1_b = z1 - inZ * bD;

      if (side < 0) {
        mb.quad(
          x0,
          y0,
          z0,
          x1,
          y1,
          z1,
          x1_t,
          y1_t,
          z1_t,
          x0_t,
          y0_t,
          z0_t,
          0,
          0,
          segLen,
          bH,
        );
        mb.quad(
          x0_t,
          y0_t,
          z0_t,
          x1_t,
          y1_t,
          z1_t,
          x1_b,
          y1_b,
          z1_b,
          x0_b,
          y0_b,
          z0_b,
          0,
          0,
          segLen,
          bD,
        );
      } else {
        mb.quad(
          x1,
          y1,
          z1,
          x0,
          y0,
          z0,
          x0_t,
          y0_t,
          z0_t,
          x1_t,
          y1_t,
          z1_t,
          0,
          0,
          segLen,
          bH,
        );
        mb.quad(
          x1_t,
          y1_t,
          z1_t,
          x0_t,
          y0_t,
          z0_t,
          x0_b,
          y0_b,
          z0_b,
          x1_b,
          y1_b,
          z1_b,
          0,
          0,
          segLen,
          bD,
        );
      }
    }
    if (S1) S1.add(mb, tpI0, 3, 750);
  };

  // A. Curva 1 (Koval Hairpin, s = 80..160, exterior derecha):
  {
    const ro1I0 = mb.ni;
    for (let s = 80; s <= 160; s += 8) {
      const m = frame(s, hw + 7.0, 0, 0);
      mb.push(m);
      mb.mat(2, 40, 60);
      colorFn(mb, 0.05, 0.35, 0.95);
      bxFn(mb, -4.0, 4.0, 0.01, 0.04, -3.5, 3.5);
      mb.mat(11);
      colorFn(mb, 0.96, 0.96, 0.98);
      for (let lx = -3.0; lx <= 3.0; lx += 3.0) {
        bxFn(mb, lx - 0.15, lx + 0.15, 0.041, 0.045, -3.4, 3.4);
      }
      mb.pop();
    }
    if (S1) S1.add(mb, ro1I0, 3, 850);
    tecproWall(95, 145, 1, 0.45);

    const hnkI0 = mb.ni;
    for (let s = 112; s <= 138; s += 8) {
      const m = frame(s, hw + 13.9, 0, 0);
      mb.push(m);
      mb.mat(2, 60, 40);
      colorFn(mb, 0.0, 0.48, 0.2);
      bxFn(mb, -4.0, 4.0, 1.15, 3.85, -0.1, 0.1);
      if (
        REG &&
        (REG["heineken"] || REG["b0"]) &&
        typeof sign === "function"
      ) {
        sign(
          mb,
          -3.9,
          1.25,
          -0.12,
          7.8,
          0,
          0,
          2.5,
          REG["heineken"] ? "heineken" : "b0",
          0,
        );
      }
      mb.pop();
    }
    if (S1) S1.add(mb, hnkI0, 3, 750);
  }

  // B. Curva 5 (Frenada hacia la Esfera, s = 1880..2010, exterior izquierda):
  {
    const ro5I0 = mb.ni;
    for (let s = 1880; s <= 2010; s += 8) {
      const m = frame(s, -(hw + 7.0), 0, 0);
      mb.push(m);
      const ph = ((s - 1880) / 24) | 0;
      mb.mat(2, 50, 70);
      if (ph % 3 === 0) colorFn(mb, 0.0, 0.88, 1.0);
      else if (ph % 3 === 1) colorFn(mb, 1.0, 0.05, 0.58);
      else colorFn(mb, 0.1, 0.1, 0.12);
      bxFn(mb, -4.0, 4.0, 0.01, 0.04, -3.5, 3.5);
      mb.pop();
    }
    if (S1) S1.add(mb, ro5I0, 3, 850);
    tecproWall(1900, 1980, -1, 0.45);
  }

  // C. Curva 12 (Entrada al Strip, s = 3300..3430, exterior derecha):
  {
    const ro12I0 = mb.ni;
    for (let s = 3300; s <= 3430; s += 8) {
      const m = frame(s, hw + 7.0, 0, 0);
      mb.push(m);
      mb.mat(2, 40, 60);
      colorFn(mb, 0.06, 0.18, 0.42);
      bxFn(mb, -4.0, 4.0, 0.01, 0.04, -3.5, 3.5);
      mb.mat(11);
      colorFn(mb, 0.0, 0.88, 1.0);
      bxFn(mb, -1.8, 1.8, 0.041, 0.045, -0.5, 0.5);
      mb.pop();
    }
    if (S1) S1.add(mb, ro12I0, 3, 850);
    tecproWall(3320, 3400, 1, 0.45);
  }

  // D. Curva 14 (Final del Strip, s = 5010..5190, exterior derecha):
  {
    const ro14I0 = mb.ni;
    for (let s = 5010; s <= 5190; s += 8) {
      const m = frame(s, hw + 7.5, 0, 0);
      mb.push(m);
      mb.mat(2, 30, 40);
      colorFn(mb, 0.08, 0.14, 0.28);
      bxFn(mb, -4.0, 4.0, 0.01, 0.04, -4.2, 4.2);
      mb.pop();
    }
    if (S1) S1.add(mb, ro14I0, 3, 850);
    tecproWall(5040, 5160, 1, 0.45);

    // E. Pintura monumental en el asfalto antes de Curva 14 (s = 4940):
    // Rótulo monumental "LAS VEGAS" y Flechas de neón rosa y azul cian
    const mDecal = frame(4940, 0.0, 0, 0.02);
    const lvI0 = mb.ni;
    mb.push(mDecal);
    mb.mat(2, 20, 20);
    colorFn(mb, 0.06, 0.06, 0.08);
    bxFn(mb, -18.0, 18.0, 0.01, 0.025, -(hw - 0.5), hw - 0.5);
    mb.mat(6, 255, 0);
    colorFn(mb, 1.0, 0.95, 0.85);
    for (let u = -10.0; u <= 10.0; u += 2.5) {
      bxFn(mb, u - 0.8, u + 0.8, 0.026, 0.035, -3.5, 3.5);
    }
    mb.mat(6, 250, 0);
    colorFn(mb, 1.0, 0.12, 0.65);
    bxFn(mb, 2.0, 14.0, 0.035, 0.045, -hw + 1.5, -hw + 3.2);
    mb.mat(6, 250, 0);
    colorFn(mb, 0.0, 0.88, 1.0);
    bxFn(mb, 4.0, 16.0, 0.035, 0.045, -hw + 3.6, -hw + 5.2);
    mb.pop();
    if (S1) S1.add(mb, lvI0, 7, 650);
  }

};
if (typeof module !== "undefined" && module.exports) {
  module.exports = globalThis.UrbanContainmentBuilders.runoffs;
}
