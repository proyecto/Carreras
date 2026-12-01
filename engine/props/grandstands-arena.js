"use strict";
// Grada monumental de circuito (Mercedes Arena)
const _GrandstandArena = {
  createMercedesArenaGrandstand(ctx, config = {}) {
    const { mb, md, mp, S1, S2, SP, P, CROWD, sitter, stander } = ctx;
    if (!mb || !md || typeof P !== "function") return;

    const maCfg = (GRANDSTANDS_CFG && GRANDSTANDS_CFG.mercedesArena) || {};
    const arenaS0 = config.s0 ?? (maCfg.s0 ? maCfg.s0.value : 865),
      arenaS1 = config.s1 ?? (maCfg.s1 ? maCfg.s1.value : 1055);
    const dS_arena = config.step ?? (maCfg.step ? maCfg.step.value : 5.5);
    const nS_arena = Math.round((arenaS1 - arenaS0) / dS_arena);
    const colSeatMercedesBlue = maCfg.seatBlue
      ? maCfg.seatBlue.value
      : [0.06, 0.28, 0.76];
    const colFasciaBlack = maCfg.fasciaBlack
      ? maCfg.fasciaBlack.value
      : [0.08, 0.08, 0.1];
    const colRoofWhite = maCfg.roofWhite
      ? maCfg.roofWhite.value
      : [0.93, 0.94, 0.96];
    const colSteelDark = maCfg.steelDark
      ? maCfg.steelDark.value
      : [0.18, 0.2, 0.24];
    const colChrome = maCfg.chrome ? maCfg.chrome.value : [0.95, 0.96, 0.98];
    const rnd = typeof config.rng === "function" ? config.rng : Math.random;

    let mbI0 = mb.ni,
      mdI0 = md.ni,
      mpI0 = mp ? mp.ni : 0;

    for (let seg = 0; seg < nS_arena; seg++) {
      const sA = arenaS0 + seg * dS_arena,
        sB = arenaS0 + (seg + 1) * dS_arena;
      const isAisle = seg % 5 === 0;

      const pA_base = P(sA, -25.0),
        pB_base = P(sB, -25.0);
      const yBaseA = pA_base[1],
        yBaseB = pB_base[1];

      // Muro frontal blanco bajo con valla de seguridad FIA transparente
      {
        const fiaD = maCfg.fiaWallD ? maCfg.fiaWallD.value : -24.8;
        const fiaH = maCfg.fiaWallHeight ? maCfg.fiaWallHeight.value : 0.85;
        const fiaWC = maCfg.fiaWallColor
          ? maCfg.fiaWallColor.value
          : [0.94, 0.95, 0.96];
        const fiaSC = maCfg.fiaStripeColor
          ? maCfg.fiaStripeColor.value
          : [0.08, 0.25, 0.65];
        const fiaFC = maCfg.fiaFenceColor
          ? maCfg.fiaFenceColor.value
          : [0.72, 0.74, 0.78];
        const fiaTop = maCfg.fiaFenceTop ? maCfg.fiaFenceTop.value : 2.5;
        const fiaCables = maCfg.fiaCableHeights
          ? maCfg.fiaCableHeights.value
          : [1.45, 1.95, 2.45];
        const pA_w = P(sA, fiaD),
          pB_w = P(sB, fiaD);
        mb.mat(3);
        this.setColor(mb, fiaWC[0], fiaWC[1], fiaWC[2]);
        mb.quad(
          pA_w[0],
          yBaseA,
          pA_w[2],
          pB_w[0],
          yBaseB,
          pB_w[2],
          pB_w[0],
          yBaseB + fiaH,
          pB_w[2],
          pA_w[0],
          yBaseA + fiaH,
          pA_w[2],
        );
        md.mat(2, 240, 240);
        this.setColor(md, fiaSC[0], fiaSC[1], fiaSC[2]);
        md.quad(
          pA_w[0],
          yBaseA + 0.12,
          pA_w[2],
          pB_w[0],
          yBaseB + 0.12,
          pB_w[2],
          pB_w[0],
          yBaseB + fiaH - 0.13,
          pB_w[2],
          pA_w[0],
          yBaseA + fiaH - 0.13,
          pA_w[2],
        );

        mb.mat(1);
        this.setColor(mb, fiaFC[0], fiaFC[1], fiaFC[2]);
        mb.cyl(
          pA_w[0],
          yBaseA + fiaH,
          pA_w[2],
          0.04,
          yBaseA + fiaTop,
          0.035,
          5,
          true,
          true,
        );
        for (const ch of fiaCables) {
          mb.tube(
            [
              [pA_w[0], yBaseA + ch, pA_w[2]],
              [pB_w[0], yBaseB + ch, pB_w[2]],
            ],
            0.009,
            3,
          );
        }
      }

      // Graderío inferior (Lower Bowl): 10 filas
      const nLowRows = 10,
        lowRun = 0.88,
        lowRise = 0.42;
      for (let r = 0; r < nLowRows; r++) {
        const dFront = -(25.2 + r * lowRun),
          dBack = -(25.2 + (r + 1) * lowRun);
        const y0A = yBaseA + r * lowRise,
          y1A = y0A + lowRise;
        const y0B = yBaseB + r * lowRise,
          y1B = y0B + lowRise;

        const pA_f = P(sA, dFront),
          pB_f = P(sB, dFront);
        const pA_b = P(sA, dBack),
          pB_b = P(sB, dBack);

        mb.mat(3);
        this.setColor(mb, 0.62, 0.63, 0.65, 1.0 - 0.2 * (r / nLowRows));
        mb.quad(
          pA_f[0],
          y0A,
          pA_f[2],
          pB_f[0],
          y0B,
          pB_f[2],
          pB_f[0],
          y1B,
          pB_f[2],
          pA_f[0],
          y1A,
          pA_f[2],
        );
        mb.quad(
          pA_f[0],
          y1A,
          pA_f[2],
          pB_f[0],
          y1B,
          pB_f[2],
          pB_b[0],
          y1B,
          pB_b[2],
          pA_b[0],
          y1A,
          pA_b[2],
        );

        if (!isAisle) {
          md.mat(8);
          this.setColor(
            md,
            colSeatMercedesBlue[0],
            colSeatMercedesBlue[1],
            colSeatMercedesBlue[2],
          );
          const pA_sf = P(sA, dFront - 0.12),
            pB_sf = P(sB, dFront - 0.12);
          const pA_sb = P(sA, dBack + 0.12),
            pB_sb = P(sB, dBack + 0.12);
          md.quad(
            pA_sf[0],
            y1A + 0.35,
            pA_sf[2],
            pB_sf[0],
            y1B + 0.35,
            pB_sf[2],
            pB_sb[0],
            y1B + 0.35,
            pB_sb[2],
            pA_sb[0],
            y1A + 0.35,
            pA_sb[2],
          );
          md.quad(
            pA_sb[0],
            y1A + 0.35,
            pA_sb[2],
            pB_sb[0],
            y1B + 0.35,
            pB_sb[2],
            pB_sb[0],
            y1B + 0.75,
            pB_sb[2],
            pA_sb[0],
            y1A + 0.75,
            pA_sb[2],
          );

          if (mp && SP && typeof sitter === "function" && rnd() < 0.72) {
            const pMid_s = P((sA + sB) * 0.5, (dFront + dBack) * 0.5);
            const yMid = (y1A + y1B) * 0.5;
            const crowdColor =
              CROWD && CROWD.length
                ? CROWD[Math.floor(rnd() * CROWD.length)]
                : [0.8, 0.2, 0.2];
            if (rnd() < 0.18 && typeof stander === "function") {
              stander(pMid_s[0], yMid + 0.05, pMid_s[2], crowdColor, 0.95);
            } else {
              sitter(pMid_s[0], yMid + 0.35, pMid_s[2], 0.95);
            }
          }
        }
      }

      // Balcón y Fascia intermedia VIP
      const dMidFront = -(25.2 + nLowRows * lowRun);
      const dMidBack = dMidFront - 3.2;
      const yMidBotA = yBaseA + nLowRows * lowRise,
        yMidBotB = yBaseB + nLowRows * lowRise;
      const yMidTopA = yMidBotA + 3.8,
        yMidTopB = yMidBotB + 3.8;

      const pA_mf = P(sA, dMidFront),
        pB_mf = P(sB, dMidFront);
      const pA_mb = P(sA, dMidBack),
        pB_mb = P(sB, dMidBack);

      mb.mat(2, 40, 30);
      this.setColor(
        mb,
        colFasciaBlack[0],
        colFasciaBlack[1],
        colFasciaBlack[2],
      );
      mb.quad(
        pA_mf[0],
        yMidBotA,
        pA_mf[2],
        pB_mf[0],
        yMidBotB,
        pB_mf[2],
        pB_mf[0],
        yMidBotB + 1.25,
        pB_mf[2],
        pA_mf[0],
        yMidBotA + 1.25,
        pA_mf[2],
      );

      // Ventanales VIP
      mb.mat(5);
      this.setColor(mb, 1, 1, 1);
      mb.quad(
        pA_mf[0],
        yMidBotA + 1.25,
        pA_mf[2],
        pB_mf[0],
        yMidBotB + 1.25,
        pB_mf[2],
        pB_mf[0],
        yMidTopB,
        pB_mf[2],
        pA_mf[0],
        yMidTopA,
        pA_mf[2],
      );

      // Graderío superior (Upper Bowl): 12 filas
      const nUpRows = 12,
        upRun = 0.85,
        upRise = 0.52;
      for (let r = 0; r < nUpRows; r++) {
        const dFront = dMidBack - r * upRun,
          dBack = dMidBack - (r + 1) * upRun;
        const y0A = yMidTopA + r * upRise,
          y1A = y0A + upRise;
        const y0B = yMidTopB + r * upRise,
          y1B = y0B + upRise;

        const pA_uf = P(sA, dFront),
          pB_uf = P(sB, dFront);
        const pA_ub = P(sA, dBack),
          pB_ub = P(sB, dBack);

        mb.mat(3);
        const cConcLight =
          GRANDSTANDS_CFG &&
          GRANDSTANDS_CFG.materials &&
          GRANDSTANDS_CFG.materials.concreteLight
            ? GRANDSTANDS_CFG.materials.concreteLight.value
            : [0.58, 0.59, 0.61];
        this.setColor(mb, cConcLight[0], cConcLight[1], cConcLight[2]);
        mb.quad(
          pA_uf[0],
          y0A,
          pA_uf[2],
          pB_uf[0],
          y0B,
          pB_uf[2],
          pB_uf[0],
          y1B,
          pB_uf[2],
          pA_uf[0],
          y1A,
          pA_uf[2],
        );
        mb.quad(
          pA_uf[0],
          y1A,
          pA_uf[2],
          pB_uf[0],
          y1B,
          pB_uf[2],
          pB_ub[0],
          y1B,
          pB_ub[2],
          pA_ub[0],
          y1A,
          pA_ub[2],
        );

        if (!isAisle) {
          md.mat(8);
          this.setColor(
            md,
            colSeatMercedesBlue[0],
            colSeatMercedesBlue[1],
            colSeatMercedesBlue[2],
          );
          const pA_sf = P(sA, dFront - 0.12),
            pB_sf = P(sB, dFront - 0.12);
          const pA_sb = P(sA, dBack + 0.12),
            pB_sb = P(sB, dBack + 0.12);
          md.quad(
            pA_sf[0],
            y1A + 0.35,
            pA_sf[2],
            pB_sf[0],
            y1B + 0.35,
            pB_sf[2],
            pB_sb[0],
            y1B + 0.35,
            pB_sb[2],
            pA_sb[0],
            y1A + 0.35,
            pA_sb[2],
          );
          md.quad(
            pA_sb[0],
            y1A + 0.35,
            pA_sb[2],
            pB_sb[0],
            y1B + 0.35,
            pB_sb[2],
            pB_sb[0],
            y1B + 0.75,
            pB_sb[2],
            pA_sb[0],
            y1A + 0.75,
            pA_sb[2],
          );
        }
      }

      // Cubierta en voladizo (cantilever canopy)
      const maOver = maCfg.roofOverhang ? maCfg.roofOverhang.value : 1.5;
      const maBackH = maCfg.roofBackHeight ? maCfg.roofBackHeight.value : 6.8;
      const maDrop = maCfg.roofDrop ? maCfg.roofDrop.value : 3.2;
      const dRoofBack = dMidBack - nUpRows * upRun - maOver;
      const dRoofTip = -(25.0 - maOver);
      const yRoofBackA = yMidTopA + nUpRows * upRise + maBackH;
      const yRoofBackB = yMidTopB + nUpRows * upRise + maBackH;
      const yRoofTipA = yRoofBackA - maDrop;
      const yRoofTipB = yRoofBackB - maDrop;

      const pA_rb = P(sA, dRoofBack),
        pB_rb = P(sB, dRoofBack);
      const pA_rt = P(sA, dRoofTip),
        pB_rt = P(sB, dRoofTip);

      md.mat(9);
      this.setColor(md, colRoofWhite[0], colRoofWhite[1], colRoofWhite[2]);
      md.quad(
        pA_rb[0],
        yRoofBackA,
        pA_rb[2],
        pB_rb[0],
        yRoofBackB,
        pB_rb[2],
        pB_rt[0],
        yRoofTipB,
        pB_rt[2],
        pA_rt[0],
        yRoofTipA,
        pA_rt[2],
      );

      // Vigas y columnas en V
      mb.mat(2, 120, 140);
      this.setColor(mb, colSteelDark[0], colSteelDark[1], colSteelDark[2]);
      const beamDrop = maCfg.beamDrop ? maCfg.beamDrop.value : 0.25;
      const beamR = maCfg.beamRadius ? maCfg.beamRadius.value : 0.16;
      const pilBaseR = maCfg.pillarBaseR ? maCfg.pillarBaseR.value : 0.38;
      const pilTopR = maCfg.pillarTopR ? maCfg.pillarTopR.value : 0.32;
      mb.tube(
        [
          [pA_rb[0], yRoofBackA - beamDrop, pA_rb[2]],
          [pA_rt[0], yRoofTipA - beamDrop, pA_rt[2]],
        ],
        beamR,
        6,
      );
      mb.cyl(
        pA_rb[0],
        yBaseA,
        pA_rb[2],
        pilBaseR,
        yRoofBackA,
        pilTopR,
        10,
        true,
        true,
      );
    }

    // Estrella monumental de Mercedes-Benz 3D en la cima central
    {
      const sCenter = (arenaS0 + arenaS1) * 0.5;
      const dRoofBackC = maCfg.starD ? maCfg.starD.value : -48.0;
      const pCenter = P(sCenter, dRoofBackC);
      const yStarCenter =
        pCenter[1] + (maCfg.starHeight ? maCfg.starHeight.value : 25.5);

      mb.mat(1);
      this.setColor(mb, colChrome[0], colChrome[1], colChrome[2]);
      const rRing = maCfg.starRadius ? maCfg.starRadius.value : 4.2;
      const nRingPts = maCfg.starSegments ? maCfg.starSegments.value : 24;
      const ringTubeR = maCfg.starRingRadius
        ? maCfg.starRingRadius.value
        : 0.14;
      const armTubeR = maCfg.starArmRadius ? maCfg.starArmRadius.value : 0.18;
      const ringPts = [];
      for (let i = 0; i <= nRingPts; i++) {
        const ang = (i / nRingPts) * Math.PI * 2;
        ringPts.push([
          pCenter[0],
          yStarCenter + Math.sin(ang) * rRing,
          pCenter[2] + Math.cos(ang) * rRing,
        ]);
      }
      mb.tube(ringPts, ringTubeR, 8);

      for (let arm = 0; arm < 3; arm++) {
        const ang = arm * ((Math.PI * 2) / 3) + Math.PI * 0.5;
        const tipX = pCenter[0],
          tipY = yStarCenter + Math.sin(ang) * (rRing - 0.15),
          tipZ = pCenter[2] + Math.cos(ang) * (rRing - 0.15);
        mb.tube(
          [
            [pCenter[0], yStarCenter, pCenter[2]],
            [tipX, tipY, tipZ],
          ],
          armTubeR,
          6,
        );
      }
    }

    const maMaxD = maCfg.maxDist ? maCfg.maxDist.value : 2600;
    const maCrowdD = maCfg.crowdMaxDist ? maCfg.crowdMaxDist.value : 1400;
    if (S1 && mb.ni > mbI0) S1.add(mb, mbI0, 7, maMaxD);
    if (S2 && md.ni > mdI0) S2.add(md, mdI0, 7, maMaxD);
    if (mp && SP && mp.ni > mpI0) SP.add(mp, mpI0, 1, maCrowdD);
  },
};
if (typeof GrandstandProps !== "undefined") Object.assign(GrandstandProps, _GrandstandArena);
