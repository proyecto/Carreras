"use strict";
// Edificio principal de Paddock F1 con boxes y terrazas
const _LandmarkPaddock = {
  createPaddockBuildingF1(ctx) {
    const {
      mb,
      md,
      mp,
      S1,
      S2,
      SP,
      TRK,
      frame,
      P,
      sign,
      REG,
      sitter,
      stander,
      CROWD,
      rnd = Math.random,
      addCollider,
    } = ctx;
    if (!mb || typeof frame !== "function") return;

    const padI0 = mb.ni;
    const bldS0 = TRK.pit.bldS0,
      bldS1 = TRK.pit.bldS1,
      padLen = bldS1 - bldS0;
    const padMidS = (bldS0 + bldS1) * 0.5;
    const padDepth = 15.0;
    const mPad = frame(padMidS, TRK.pit.bldD0, 0, 0);
    mb.push(mPad);

    // Bloque principal: negro mate oficial F1
    mb.mat(2, 60, 40);
    this.col(mb, 0.09, 0.1, 0.11);
    this.Bx(mb, -padLen * 0.5, padLen * 0.5, 0.0, 14.0, 0.0, padDepth);

    // 20 Garajes de boxes en planta baja
    const nBays = 20;
    const bayW = padLen / nBays;
    for (let b = 0; b < nBays; b++) {
      const u0 = -padLen * 0.5 + b * bayW + 0.3;
      const u1 = u0 + bayW - 0.6;
      mb.mat(11);
      this.col(mb, 0.16, 0.17, 0.19);
      this.Bx(mb, u0, u1, 0.0, 3.8, -0.05, 0.05);
      mb.mat(6, 200, 0);
      this.col(mb, 1.0, 0.9, 0.7);
      this.Bx(mb, u0 + 1.0, u1 - 1.0, 3.4, 3.7, -0.08, -0.02);
    }

    // Cristaleras panorámicas VIP en plantas 2 y 3
    mb.mat(6, 180, 0);
    this.col(mb, 1.0, 0.94, 0.78);
    this.Bx(mb, -padLen * 0.48, padLen * 0.48, 5.0, 8.8, -0.08, 0.05);
    this.Bx(mb, -padLen * 0.48, padLen * 0.48, 9.8, 13.6, -0.08, 0.05);

    // Línea de neón rojo F1 en cornisa superior
    mb.mat(6, 255, 0);
    this.col(mb, 1.0, 0.05, 0.02);
    this.Bx(mb, -padLen * 0.5, padLen * 0.5, 13.9, 14.15, -0.1, 0.1);

    // MONUMENTAL LOGO F1 EN LA AZOTEA (Tiras LED rojas visibles desde arriba)
    const f1Red = [1.0, 0.04, 0.02];
    mb.mat(6, 255, 0);
    this.col(mb, f1Red[0], f1Red[1], f1Red[2]);
    this.Bx(mb, -26.0, 14.0, 14.05, 14.3, 3.0, 4.8);
    this.Bx(mb, -22.0, 4.0, 14.05, 14.3, 7.5, 9.3);
    this.Bx(mb, -26.0, -22.5, 14.05, 14.3, 3.0, 13.0);
    this.Bx(mb, 20.0, 24.5, 14.05, 14.3, 3.0, 13.0);
    this.Bx(mb, 14.0, 22.0, 14.05, 14.3, 3.0, 4.8);
    mb.pop();
    if (S1) S1.add(mb, padI0, 7, 2500);

    if (typeof addCollider === "function" && typeof P === "function") {
      const pPadCenter = P(padMidS, TRK.pit.bldD0 + padDepth * 0.5);
      addCollider(
        pPadCenter[0],
        pPadCenter[2],
        padLen * 0.5,
        padDepth * 0.5,
        pPadCenter[3],
        pPadCenter[4],
        -pPadCenter[4],
        pPadCenter[3],
      );
    }

    // Grada principal F1 Las Vegas enfrente
    const stI0 = mb.ni,
      stD0 = md ? md.ni : 0;
    const standLen = 200.0,
      standDepth = 22.0;
    const mStand = frame(0, -14.0, 0, 0);
    mb.push(mStand);
    if (md) md.push(mStand);

    const nRow = 18,
      rowRise = 0.52,
      rowRun = 1.05,
      yBase = 1.25;
    const nSec = 6,
      aisleW = 2.4;
    const secW = (standLen - (nSec + 1) * aisleW) / nSec;
    const seatTones = [
      [0.92, 0.12, 0.12], // F1 Red
      [0.96, 0.96, 0.96], // Pure White
      [0.08, 0.45, 0.95], // Electric Blue
      [0.92, 0.12, 0.12],
      [0.96, 0.96, 0.96],
      [0.08, 0.45, 0.95],
    ];

    mb.mat(3);
    this.col(mb, 0.65, 0.65, 0.66);
    this.Bx(mb, -standLen * 0.5, standLen * 0.5, 0.0, yBase + 0.15, -0.6, 0.0);
    if (md && typeof sign === "function") {
      const bannerW = 24.0;
      for (
        let bx = -standLen * 0.5 + 4.0;
        bx < standLen * 0.5 - bannerW;
        bx += bannerW + 6.0
      ) {
        const brand = ["heineken", "name", "b1", "b5", "b2"][
          Math.floor((bx + 100) / 30) % 5
        ];
        sign(md, bx + bannerW, 0.25, 0.02, -bannerW, 0, 0, 1.05, brand);
      }
    }

    for (let sec = 0; sec < nSec; sec++) {
      const u0 = -standLen * 0.5 + aisleW + sec * (secW + aisleW);
      const u1 = u0 + secW;
      const sTone = seatTones[sec % seatTones.length];

      for (let r = 0; r < nRow; r++) {
        const vFront = -0.7 - r * rowRun;
        const vBack = vFront - rowRun;
        const yFloor = yBase + r * rowRise;
        const yTop = yFloor + rowRise;

        mb.mat(3);
        this.col(mb, 0.55, 0.56, 0.58);
        mb.quad(
          u0,
          yFloor,
          vFront,
          u1,
          yFloor,
          vFront,
          u1,
          yTop,
          vFront,
          u0,
          yTop,
          vFront,
        );
        mb.quad(
          u0,
          yTop,
          vFront,
          u1,
          yTop,
          vFront,
          u1,
          yTop,
          vBack,
          u0,
          yTop,
          vBack,
        );

        if (md) {
          md.mat(8);
          this.col(md, sTone[0], sTone[1], sTone[2]);
          const seatV0 = vFront - 0.22,
            seatV1 = vBack + 0.18;
          md.quad(
            u0,
            yTop + 0.38,
            seatV0,
            u1,
            yTop + 0.38,
            seatV0,
            u1,
            yTop + 0.38,
            seatV1,
            u0,
            yTop + 0.38,
            seatV1,
          );
          md.quad(
            u0,
            yTop + 0.38,
            seatV1,
            u1,
            yTop + 0.38,
            seatV1,
            u1,
            yTop + 0.82,
            seatV1,
            u0,
            yTop + 0.82,
            seatV1,
          );
        }
      }

      const uAisle0 = u0 - aisleW,
        uAisle1 = u0;
      mb.mat(2, 100, 150);
      this.col(mb, 0.72, 0.73, 0.75);
      for (let r = 0; r < nRow; r++) {
        const vF = -0.7 - r * rowRun,
          vB = vF - rowRun;
        const yF = yBase + r * rowRise,
          yT = yF + rowRise;
        mb.quad(
          uAisle0,
          yF,
          vF,
          uAisle1,
          yF,
          vF,
          uAisle1,
          yT,
          vF,
          uAisle0,
          yT,
          vF,
        );
        mb.quad(
          uAisle0,
          yT,
          vF,
          uAisle1,
          yT,
          vF,
          uAisle1,
          yT,
          vB,
          uAisle0,
          yT,
          vB,
        );
      }
    }

    // Público en las gradas
    if (mp && SP && typeof sitter === "function") {
      const qCrowd0 = mp.ni;
      mp.push(mStand);
      for (let sec = 0; sec < nSec; sec++) {
        const u0 = -standLen * 0.5 + aisleW + sec * (secW + aisleW);
        const u1 = u0 + secW;
        for (let r = 0; r < nRow; r++) {
          const vBack = -0.7 - (r + 1) * rowRun;
          const yFloor = yBase + r * rowRise + rowRise;
          for (let ux = u0 + 0.55; ux < u1 - 0.55; ux += 0.85) {
            if (rnd() < 0.82) {
              if (rnd() < 0.12 && typeof stander === "function") {
                stander(
                  ux + (rnd() - 0.5) * 0.2,
                  yFloor + 0.05,
                  vBack + 0.4,
                  CROWD && CROWD.length
                    ? CROWD[Math.floor(rnd() * CROWD.length)]
                    : [0.9, 0.2, 0.2],
                  0.95,
                );
              } else {
                sitter(ux, yFloor + 0.38, vBack + 0.25, 0.95);
              }
            }
          }
        }
      }
      mp.pop();
      SP.add(mp, qCrowd0, 1, 950);
    }

    const yTopStand = yBase + nRow * rowRise;
    const vBackTotal = -0.7 - nRow * rowRun;
    mb.mat(3);
    this.col(mb, 0.35, 0.36, 0.38);
    mb.quad(
      standLen * 0.5,
      0,
      vBackTotal,
      -standLen * 0.5,
      0,
      vBackTotal,
      -standLen * 0.5,
      yTopStand + 3.0,
      vBackTotal,
      standLen * 0.5,
      yTopStand + 3.0,
      vBackTotal,
    );
    mb.quad(
      -standLen * 0.5,
      0,
      0,
      -standLen * 0.5,
      0,
      vBackTotal,
      -standLen * 0.5,
      yTopStand + 3.0,
      vBackTotal,
      -standLen * 0.5,
      yBase,
      0,
    );
    mb.quad(
      standLen * 0.5,
      0,
      vBackTotal,
      standLen * 0.5,
      0,
      0,
      standLen * 0.5,
      yBase,
      0,
      standLen * 0.5,
      yTopStand + 3.0,
      vBackTotal,
    );

    const yRoofBack = yTopStand + 5.5;
    const yRoofFront = yTopStand + 2.8;
    mb.mat(11);
    this.col(mb, 0.92, 0.93, 0.95);
    mb.quad(
      -standLen * 0.52,
      yRoofBack,
      vBackTotal - 1.5,
      standLen * 0.52,
      yRoofBack,
      vBackTotal - 1.5,
      standLen * 0.52,
      yRoofFront,
      0.5,
      -standLen * 0.52,
      yRoofFront,
      0.5,
    );

    mb.mat(2, 120, 80);
    this.col(mb, 0.82, 0.12, 0.12);
    this.Bx(
      mb,
      -standLen * 0.52,
      standLen * 0.52,
      yRoofFront - 0.25,
      yRoofFront + 0.15,
      0.4,
      0.6,
    );

    mb.mat(2, 130, 90);
    this.col(mb, 0.22, 0.24, 0.28);
    for (
      let px = -standLen * 0.48;
      px <= standLen * 0.48 + 1.0;
      px += standLen / 8
    ) {
      mb.cyl(
        px,
        0.0,
        vBackTotal - 1.0,
        0.35,
        yRoofBack + 2.5,
        0.35,
        10,
        false,
        true,
      );
      mb.tube(
        [
          [px, yRoofBack + 2.3, vBackTotal - 1.0],
          [px, yRoofFront + 0.1, -1.0],
        ],
        0.08,
        6,
      );
    }

    mb.mat(6, 255, 0);
    this.col(mb, 1.0, 0.98, 0.92);
    for (let lx = -standLen * 0.48; lx <= standLen * 0.48; lx += 12.0) {
      this.Bx(
        mb,
        lx - 1.8,
        lx + 1.8,
        yRoofFront - 0.4,
        yRoofFront - 0.1,
        0.1,
        0.45,
      );
    }

    mb.mat(6, 220, 0);
    this.col(mb, 0.15, 0.65, 1.0);
    for (const sx of [-standLen * 0.5 + 1.5, standLen * 0.5 - 1.5]) {
      this.Bx(
        mb,
        sx - 0.2,
        sx + 0.2,
        yTopStand - 4.0,
        yTopStand + 2.5,
        -1.2,
        0.2,
      );
    }

    mb.pop();
    if (md) md.pop();
    if (S1) S1.add(mb, stI0, 3, 2200);
    if (md && S2 && md.ni > stD0) S2.add(md, stD0, 7, 1600);

    if (typeof addCollider === "function" && typeof P === "function") {
      const pStandCenter = P(0, -14.0 - standDepth * 0.5);
      addCollider(
        pStandCenter[0],
        pStandCenter[2],
        standLen * 0.5,
        standDepth * 0.5,
        pStandCenter[3],
        pStandCenter[4],
        -pStandCenter[4],
        pStandCenter[3],
      );
    }
  },
};
if (typeof LandmarkFactory !== "undefined") Object.assign(LandmarkFactory, _LandmarkPaddock);
