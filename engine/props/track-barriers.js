"use strict";
// Guardarraíles Armco y vallas perimetrales de seguridad
const _TrackBarriers = {
  createArmcoGuardrail(ctx, config = {}) {
    const { mb, S1, P, TRK } = ctx;
    if (!mb || typeof P !== "function") return;

    const armCfg = TRACK_SAFETY_CFG.createArmcoGuardrail || {};
    const hw = TRK && TRK.hw ? TRK.hw : 7.0;
    const fiaI0 = mb.ni;
    const zones = config.zones || [];
    const segStep = armCfg.segStep ? armCfg.segStep.value : 5.0;
    const latOff = armCfg.lateralOffset ? armCfg.lateralOffset.value : 4.2;
    const aMat = armCfg.mat ? armCfg.mat.value : 1;
    const aCol = armCfg.color ? armCfg.color.value : [0.72, 0.74, 0.78];
    const rH = armCfg.railHeight ? armCfg.railHeight.value : 0.85;
    const pCyl = armCfg.postCyl ? armCfg.postCyl.value : [0.045, 0.95, 6];

    for (const [zS0, zS1, side] of zones) {
      const nSeg = Math.max(1, Math.round(Math.abs(zS1 - zS0) / segStep));
      for (let st = 0; st < nSeg; st++) {
        const s0 = zS0 + st * segStep,
          s1 = zS0 + (st + 1) * segStep;
        const d = side * (hw + latOff);
        const p0 = P(s0, d),
          p1 = P(s1, d);

        mb.mat(aMat);
        this.setColor(mb, aCol[0], aCol[1], aCol[2]);
        mb.quad(
          p0[0],
          p0[1],
          p0[2],
          p1[0],
          p1[1],
          p1[2],
          p1[0],
          p1[1] + rH,
          p1[2],
          p0[0],
          p0[1] + rH,
          p0[2],
        );
        mb.cyl(
          p0[0],
          p0[1],
          p0[2],
          pCyl[0],
          p0[1] + pCyl[1],
          pCyl[0],
          pCyl[2],
          true,
          true,
        );
      }
    }
    const aCull = armCfg.cullS1 ? armCfg.cullS1.value : [7, 1400];
    if (S1) S1.add(mb, fiaI0, aCull[0], aCull[1]);
  },

  /**
   * 5. MUROS Y VALLAS METÁLICAS DE CONTENCIÓN (Catch Fencing)
   */
  createWallFence(ctx, config = {}) {
    const { mb, fenceMB, S1, fenceR, P } = ctx;
    if (!mb || typeof P !== "function") return;

    const wfCfg = TRACK_SAFETY_CFG.createWallFence || {};
    const s0 = config.s0 ?? 0;
    const s1 = config.s1 ?? 100;
    const d = config.d ?? 10.0;
    const faceSide = config.faceSide ?? 1;
    const hWall =
      config.hWall ?? (wfCfg.defaultHWall ? wfCfg.defaultHWall.value : 1.05);
    const hf = config.hf ?? (wfCfg.defaultHF ? wfCfg.defaultHF.value : 3.3);
    const stripe = config.stripe || null;

    const pStep = wfCfg.pathStep ? wfCfg.pathStep.value : 4;
    const path = [];
    for (let s = s0; s <= s1 + 0.01; s += pStep) path.push(P(s, d));
    const t = wfCfg.wallHalfThick ? wfCfg.wallHalfThick.value : 0.14,
      prof = [
        [-t, 0],
        [t, 0],
        [t, hWall],
        [-t, hWall],
      ];
    const cSegs = wfCfg.chunkSegs ? wfCfg.chunkSegs.value : 12;
    const wMat = wfCfg.wallMat ? wfCfg.wallMat.value : 3;
    const wCol = wfCfg.wallColor ? wfCfg.wallColor.value : [0.52, 0.51, 0.49];
    const pCyl = wfCfg.postCyl ? wfCfg.postCyl.value : [0.035, 6];
    const tRad = wfCfg.tubeRadius ? wfCfg.tubeRadius.value : 0.02;
    const fRad = wfCfg.fenceRad ? wfCfg.fenceRad.value : 30;

    for (let k = 0; k < path.length - 1; k += cSegs) {
      const seg = path.slice(k, k + cSegs + 1),
        i0 = mb.ni;
      mb.mat(wMat);
      this.setColor(mb, wCol[0], wCol[1], wCol[2]);
      mb.sweep(
        seg.map((p) => [p[0], p[1] - 0.25, p[2]]),
        prof.map((p) => [p[0], p[1] + 0.25]),
        { closedProfile: true, hard: true },
      );

      if (stripe) {
        mb.mat(2, 128, 0);
        this.setColor(mb, stripe[0], stripe[1], stripe[2]);
        mb.sweep(
          seg.map((p) => [p[0], p[1] + hWall * 0.42, p[2]]),
          faceSide > 0
            ? [
                [t + 0.004, 0],
                [t + 0.004, 0.3],
              ]
            : [
                [-t - 0.004, 0.3],
                [-t - 0.004, 0],
              ],
          {},
        );
      }
      if (S1) S1.add(mb, i0, 3, 900);

      const p0 = mb.ni;
      mb.mat(11, 0, 0, 11);
      this.setColor(mb, 1, 1, 1);
      for (const p of seg.slice(0, cSegs))
        mb.cyl(
          p[0],
          p[1] + hWall,
          p[2],
          pCyl[0],
          p[1] + hf,
          pCyl[0],
          pCyl[1],
          false,
          true,
        );
      for (const hh of [hWall + 0.05, hf - 0.03])
        mb.tube(
          seg.map((p) => [p[0], p[1] + hh, p[2]]),
          tRad,
          5,
        );
      if (S1) S1.add(mb, p0, 1, 64);

      if (fenceMB) {
        const f0 = fenceMB.ni;
        let u = (k % 3) * 0.0;
        fenceMB.color((hf - hWall) / 25.5, 1, 1, 1);
        for (let q = 0; q < seg.length - 1; q++) {
          const a = seg[q],
            b = seg[q + 1],
            L = Math.hypot(b[0] - a[0], b[2] - a[2]);
          fenceMB.quad(
            a[0],
            a[1] + hWall,
            a[2],
            b[0],
            b[1] + hWall,
            b[2],
            b[0],
            b[1] + hf,
            b[2],
            a[0],
            a[1] + hf,
            a[2],
            u,
            0,
            u + L,
            hf - hWall,
          );
          u += L;
        }
        const m = seg[Math.floor(seg.length / 2)];
        if (fenceR)
          fenceR.push({
            first: f0,
            count: fenceMB.ni - f0,
            x: m[0],
            y: m[1] + 2,
            z: m[2],
            rad: fRad,
          });
      }
    }
  },
};
if (typeof TrackSafetyProps !== "undefined") Object.assign(TrackSafetyProps, _TrackBarriers);
