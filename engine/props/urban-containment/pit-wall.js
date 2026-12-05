"use strict";
(globalThis.UrbanContainmentBuilders ||= {}).pitWall = function (state) {
  const { TRK, mb, md, P, colorFn, REG, S1, S2 } = state;
  // Muro divisor de boxes (Pit Wall)
  if (TRK.pit && md) {
    const pwStep = 4.0;
    const nPwSegs = Math.round((TRK.pit.s1 - TRK.pit.s0) / pwStep);
    const dPwS = (TRK.pit.s1 - TRK.pit.s0) / nPwSegs;
    const pwI0 = mb.ni,
      pwfI0 = md.ni;

    for (let st = 0; st < nPwSegs; st++) {
      const s0 = TRK.pit.s0 + st * dPwS,
        s1 = TRK.pit.s0 + (st + 1) * dPwS;
      const p0 = P(s0, TRK.pit.wallD),
        p1 = P(s1, TRK.pit.wallD);
      const dx = p1[0] - p0[0],
        dz = p1[2] - p0[2];
      const segLen = Math.hypot(dx, dz);
      if (segLen < 1e-3) continue;
      const tx = dx / segLen,
        tz = dz / segLen;
      const inX = tz,
        inZ = -tx;

      mb.mat(2, 90, 80);
      colorFn(mb, 0.74, 0.75, 0.77);
      mb.quad(
        p1[0],
        p1[1] - 0.25,
        p1[2],
        p0[0],
        p0[1] - 0.25,
        p0[2],
        p0[0],
        p0[1] + 1.05,
        p0[2],
        p1[0],
        p1[1] + 1.05,
        p1[2],
        0,
        0,
        segLen,
        1.3,
      );

      const pBrandKey = "b" + (st % 12);
      const rPitBan =
        REG && REG[pBrandKey]
          ? REG[pBrandKey]
          : REG && REG["b0"]
            ? REG["b0"]
            : null;
      if (rPitBan) {
        md.mat(7, 0, 0);
        colorFn(md, 1, 1, 1);
        const bx0 = p0[0] + inX * 0.015,
          bz0 = p0[2] + inZ * 0.015;
        const bx1 = p1[0] + inX * 0.015,
          bz1 = p1[2] + inZ * 0.015;
        md.quad(
          bx1,
          p1[1] + 0.12,
          bz1,
          bx0,
          p0[1] + 0.12,
          bz0,
          bx0,
          p0[1] + 0.88,
          bz0,
          bx1,
          p1[1] + 0.88,
          bz1,
          rPitBan[2],
          rPitBan[3],
          rPitBan[0],
          rPitBan[1],
        );
      }

      mb.mat(11);
      colorFn(mb, 0.15, 0.16, 0.18);
      mb.cyl(
        p0[0],
        p0[1] + 1.05,
        p0[2],
        0.045,
        p0[1] + 3.8,
        0.045,
        6,
        false,
        true,
      );

      md.mat(7);
      colorFn(md, 0.18, 0.18, 0.2, 0.65);
      md.quad(
        p1[0],
        p1[1] + 1.05,
        p1[2],
        p0[0],
        p0[1] + 1.05,
        p0[2],
        p0[0],
        p0[1] + 3.75,
        p0[2],
        p1[0],
        p1[1] + 3.75,
        p1[2],
        0,
        0,
        segLen,
        2.7,
      );
    }
    if (S1) S1.add(mb, pwI0, 3, 500);
    if (S2) S2.add(md, pwfI0, 7, 700);
  }

};
if (typeof module !== "undefined" && module.exports) {
  module.exports = globalThis.UrbanContainmentBuilders.pitWall;
}
