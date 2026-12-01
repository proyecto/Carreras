"use strict";
/**
 * PaddockProps - Estructuras de boxes, paddock, hospitalities y pórticos de meta
 *
 * Incluye:
 * - createStartGantry: Pórtico de salida con celosía espacial, cartel y semáforo FIA.
 * - createPitBuilding: Edificio oficial de boxes con garajes, terraza VIP y torre de control.
 * - createPaddockTruck: Camión trailer de competición con tractora y remolque con librea.
 * - createPaddockTent: Carpas de hospitalidad de paddock.
 */

let PADDOCK_CFG = null;
if (typeof fetch === "function") {
  fetch(
    "config/paddock.json" +
      (typeof window !== "undefined" && window.CACHE_VERSION
        ? "?v=" + window.CACHE_VERSION
        : ""),
  )
    .then((r) => r.json())
    .then((d) => {
      PADDOCK_CFG = d;
    })
    .catch(() => {});
}

const PaddockProps = {
  setColor(m, r, g, b, a = 1.0) {
    if (
      typeof PropUtils !== "undefined" &&
      typeof PropUtils.setColor === "function"
    ) {
      PropUtils.setColor(m, r, g, b, a);
    } else if (m && typeof m.color === "function") {
      m.color(r, g, b, a);
    }
  },

  boxMinMax(m, u0, u1, y0, y1, v0, v1) {
    if (
      typeof PropUtils !== "undefined" &&
      typeof PropUtils.boxMinMax === "function"
    ) {
      PropUtils.boxMinMax(m, u0, u1, y0, y1, v0, v1);
    } else if (m && typeof m.box === "function") {
      const cx = (u0 + u1) * 0.5,
        cy = (y0 + y1) * 0.5,
        cz = (v0 + v1) * 0.5;
      m.box(
        cx,
        cy,
        cz,
        Math.abs(u1 - u0),
        Math.abs(y1 - y0),
        Math.abs(v1 - v0),
      );
    }
  },

  /**
   * 1. PÓRTICO DE SALIDA Y SEMÁFORO FIA
   */
  createStartGantry(ctx, config = {}) {
    const { mb, md, S1, S2, REG, toStraight } = ctx;
    if (!mb || !md) return;

    const gCfg = (
      (typeof window !== "undefined" && window.__CFG_PADDOCK) ||
      PADDOCK_CFG
    ).gantry;
    const s = config.s ?? gCfg.s.value;
    const dL = config.dL ?? gCfg.dL.value;
    const dR = config.dR ?? gCfg.dR.value;
    const nameReg = config.nameReg || "name";
    const lights = config.lights !== false;
    const local = config.local || false;

    const v0 = mb.nv,
      i0 = mb.ni,
      w0 = md.nv,
      k0 = md.ni;
    const yB = config.yBottom ?? gCfg.yBottom.value,
      yT = config.yTop ?? gCfg.yTop.value,
      hwB = gCfg.beamHalfWidth.value;
    const mt = typeof m4 === "function" ? m4() : new Float32Array(16);

    const twCol = gCfg.towerColor.value;
    for (const d of [dL, dR]) {
      const twJCol = gCfg.towerJointColor.value;
      const plCol = gCfg.plinthColor.value;
      const twHW = gCfg.towerHalfW.value;
      const twStep = gCfg.towerStepY.value;
      const twPostR = gCfg.towerPostR.value;
      mb.mat(2, 120, 70);
      this.setColor(mb, twCol[0], twCol[1], twCol[2]);
      for (const [a, b] of [
        [-twHW, -twHW],
        [twHW, -twHW],
        [twHW, twHW],
        [-twHW, twHW],
      ]) {
        mb.cyl(s + a, 0, d + b, twPostR, yT, twPostR, 10, false, true);
      }
      for (let y = 0.5; y < yB; y += twStep) {
        for (const [a0, b0, a1, b1] of [
          [-twHW, -twHW, twHW, -twHW],
          [twHW, -twHW, twHW, twHW],
          [twHW, twHW, -twHW, twHW],
          [-twHW, twHW, -twHW, -twHW],
        ]) {
          mb.tube(
            [
              [s + a0, y, d + b0],
              [s + a1, y + twStep, d + b1],
            ],
            0.05,
            6,
          );
          mb.tube(
            [
              [s + a0, y, d + b0],
              [s + a1, y, d + b1],
            ],
            0.045,
            6,
          );
        }
      }
      mb.mat(2, 130, 60);
      this.setColor(mb, twJCol[0], twJCol[1], twJCol[2]);
      for (let y = 0.5; y <= yB + 0.01; y += twStep) {
        for (const [a, b] of [
          [-twHW, -twHW],
          [twHW, -twHW],
          [twHW, twHW],
          [-twHW, twHW],
        ]) {
          mb.box(s + a, y, d + b, 0.2, 0.14, 0.2);
        }
      }
      this.boxMinMax(mb, s - 0.62, s + 0.62, 0.33, 0.4, d - 0.62, d + 0.62);
      mb.mat(3);
      this.setColor(mb, plCol[0], plCol[1], plCol[2]);
      this.boxMinMax(mb, s - 0.8, s + 0.8, -0.4, 0.35, d - 0.8, d + 0.8);
      mb.mat(1);
      this.setColor(mb, 1, 1, 1);
      const boltOffs = gCfg.anchorBoltOffsets
        ? gCfg.anchorBoltOffsets.value
        : [
            [-0.54, -0.54],
            [0.54, -0.54],
            [0.54, 0.54],
            [-0.54, 0.54],
            [0, -0.56],
            [0, 0.56],
            [-0.56, 0],
            [0.56, 0],
          ];
      const boltCyl = gCfg.anchorBoltCyl
        ? gCfg.anchorBoltCyl.value
        : [0.4, 0.028, 0.47, 6];
      for (const [a2, b2] of boltOffs) {
        mb.cyl(
          s + a2,
          boltCyl[0],
          d + b2,
          boltCyl[1],
          boltCyl[2],
          boltCyl[1],
          boltCyl[3],
          false,
          true,
        );
      }
    }

    mb.mat(2, 120, 70);
    this.setColor(mb, twCol[0], twCol[1], twCol[2]);
    for (const a of [-hwB, hwB]) {
      for (const y of [yB, yT])
        mb.tube(
          [
            [s + a, y, dL],
            [s + a, y, dR],
          ],
          0.085,
          8,
        );
    }
    const nb = Math.max(2, Math.round(Math.abs(dR - dL) / 1.25));
    for (let k = 0; k <= nb; k++) {
      const d = dL + (dR - dL) * (k / nb);
      const d2 = dL + (dR - dL) * Math.min(1, (k + 1) / nb);
      for (const a of [-hwB, hwB]) {
        mb.tube(
          [
            [s + a, yB, d],
            [s + a, yT, d],
          ],
          0.045,
          5,
        );
        if (k < nb)
          mb.tube(
            [
              [s + a, k & 1 ? yT : yB, d],
              [s + a, k & 1 ? yB : yT, d2],
            ],
            0.045,
            5,
          );
      }
      mb.tube(
        [
          [s - hwB, yT, d],
          [s + hwB, yT, d],
        ],
        0.045,
        5,
      );
      mb.tube(
        [
          [s - hwB, yB, d],
          [s + hwB, yB, d],
        ],
        0.045,
        5,
      );
      if (k < nb)
        mb.tube(
          [
            [s - hwB, yT, d],
            [s + hwB, yT, d2],
          ],
          0.035,
          4,
        );
    }

    if (REG && REG[nameReg]) {
      const r = REG[nameReg];
      md.mat(7);
      const bnC = gCfg.bannerColor ? gCfg.bannerColor.value : [1, 1, 1];
      const bnO = gCfg.bannerOffsets
        ? gCfg.bannerOffsets.value
        : [0.07, 0.1, 0.3];
      this.setColor(md, bnC[0], bnC[1], bnC[2]);
      md.quad(
        s - hwB - bnO[0],
        yB - bnO[1],
        dL + bnO[2],
        s - hwB - bnO[0],
        yB - bnO[1],
        dR - bnO[2],
        s - hwB - bnO[0],
        yT + bnO[1],
        dR - bnO[2],
        s - hwB - bnO[0],
        yT + bnO[1],
        dL + bnO[2],
        r[0],
        r[3],
        r[2],
        r[1],
      );
      md.quad(
        s + hwB + bnO[0],
        yB - bnO[1],
        dR - bnO[2],
        s + hwB + bnO[0],
        yB - bnO[1],
        dL + bnO[2],
        s + hwB + bnO[0],
        yT + bnO[1],
        dL + bnO[2],
        s + hwB + bnO[0],
        yT + bnO[1],
        dR - bnO[2],
        r[0],
        r[3],
        r[2],
        r[1],
      );
    }

    if (lights) {
      mb.mat(2, 153, 51);
      this.setColor(mb, 0.03, 0.03, 0.035);
      this.boxMinMax(mb, s - hwB - 0.45, s - hwB - 0.2, 5.0, 5.75, -2.6, 2.6);
      for (const d of [-2.6, 2.6])
        mb.tube(
          [
            [s - hwB - 0.32, 5.7, d * 0.9],
            [s - hwB, yB, d * 0.9],
          ],
          0.03,
          4,
        );
      this.boxMinMax(mb, s - hwB - 0.75, s - hwB - 0.45, 5.75, 5.8, -2.7, 2.7);
      mb.mat(2, 128, 128);
      this.setColor(mb, 0.7, 0.7, 0.68);
      this.boxMinMax(
        mb,
        s - hwB - 0.47,
        s - hwB - 0.45,
        4.96,
        5.0,
        -2.64,
        2.64,
      );
      for (const z of [-2.62, 2.62])
        this.boxMinMax(
          mb,
          s - hwB - 0.47,
          s - hwB - 0.45,
          5.0,
          5.75,
          z - 0.02,
          z + 0.02,
        );

      const rotZ =
        typeof m4rotZ === "function"
          ? m4rotZ(m4(), Math.PI * 0.5)
          : new Float32Array(16);
      const lCnt = gCfg.lightCount ? gCfg.lightCount.value : 5;
      const lRowsY = gCfg.lightRowsY ? gCfg.lightRowsY.value : [5.2, 5.55];
      const lXOff = gCfg.lightXOffset ? gCfg.lightXOffset.value : 0.46;
      const lZ0 = gCfg.lightZStart ? gCfg.lightZStart.value : -2.0;
      const lHMat = gCfg.lightHousingMat
        ? gCfg.lightHousingMat.value
        : [2, 150, 60];
      const lHCol = gCfg.lightHousingColor
        ? gCfg.lightHousingColor.value
        : [0.02, 0.02, 0.022];
      const lCol = gCfg.lightColor ? gCfg.lightColor.value : [1.0, 0.02, 0.01];
      const lSegs = gCfg.lightSegs ? gCfg.lightSegs.value : 16;
      const lOut = gCfg.lightOuterCyl ? gCfg.lightOuterCyl.value : [0.185, 0.2, 0.195];
      const lIn = gCfg.lightInnerCyl ? gCfg.lightInnerCyl.value : [0.17, 0.2, 0.18];
      const lLens = gCfg.lightLensCyl ? gCfg.lightLensCyl.value : [0.165, 0.04, 0.145];
      for (let k = 0; k < lCnt; k++) {
        for (const y of lRowsY) {
          mb.push(
            typeof m4mul === "function"
              ? m4mul(m4(), m4translate(mt, s - hwB - lXOff, y, lZ0 + k), rotZ)
              : mt,
          );
          mb.mat(lHMat[0], lHMat[1], lHMat[2]);
          this.setColor(mb, lHCol[0], lHCol[1], lHCol[2]);
          mb.cyl(0, 0, 0, lOut[0], lOut[1], lOut[2], lSegs, false, false);
          mb.cyl(0, 0, 0, lIn[0], lIn[1], lIn[2], lSegs, false, false);
          mb.mat(18, 255, k + 1, 0);
          this.setColor(mb, lCol[0], lCol[1], lCol[2]);
          mb.cyl(0, 0, 0, lLens[0], lLens[1], lLens[2], lSegs, false, true);
          mb.pop();
        }
      }
    }

    if (!local) {
      if (typeof toStraight === "function") {
        toStraight(mb, v0);
        toStraight(md, w0);
      }
      const cS1 = gCfg.cullS1 ? gCfg.cullS1.value : [3, 900];
      const cS2 = gCfg.cullS2 ? gCfg.cullS2.value : [5, 1500];
      if (S1) S1.add(mb, i0, cS1[0], cS1[1]);
      if (S2) S2.add(md, k0, cS2[0], cS2[1]);
    }
  },

  /**
   * 2. EDIFICIO OFICIAL DE BOXES Y TORRE DE CONTROL
   */
};

if (typeof window !== "undefined") {
  window.PaddockProps = PaddockProps;
}
if (typeof globalThis !== "undefined") {
  globalThis.PaddockProps = PaddockProps;
}
if (typeof module !== "undefined" && module.exports) {
  module.exports = { PaddockProps };
}
