"use strict";
(globalThis.UrbanContainmentBuilders ||= {}).lighting = function (state) {
  const { config, TRK, getWallD, P, mb, hw, frame, S1, colorFn, bxFn } = state;
  // =========================================================================
  // 5. FAROLAS F1 CADA 35M Y PUENTES PEATONALES CON PANTALLAS LED
  // =========================================================================
  const floodStep = config.streetLights?.step || 35;
  const nFloods = Math.floor(TRK.L / floodStep);
  for (let f = 0; f < nFloods; f++) {
    const s = f * floodStep;
    for (const side of [-1, 1]) {
      const wallD = getWallD(s, side);
      const d = wallD + side * 1.6;
      const pM = P(s, d);
      const tx = pM[3],
        tz = pM[4];
      const inX = tz * side,
        inZ = -tx * side;
      const xM = pM[0],
        yM = pM[1],
        zM = pM[2];
      const flI0 = mb.ni;

      mb.mat(1);
      colorFn(mb, 0.85, 0.86, 0.9);
      mb.cyl(xM, yM, zM, 0.22, yM + 15.5, 0.12, 8, true, true);

      mb.mat(2, 80, 80);
      colorFn(mb, 0.55, 0.56, 0.58);
      mb.cyl(xM, yM - 0.2, zM, 0.45, yM + 0.45, 0.42, 8, true, true);

      const armEndX = xM + inX * 4.0,
        armEndY = yM + 15.2,
        armEndZ = zM + inZ * 4.0;
      mb.tube(
        [
          [xM, yM + 15.2, zM],
          [armEndX, armEndY, armEndZ],
        ],
        0.08,
        6,
      );
      mb.tube(
        [
          [xM, yM + 13.8, zM],
          [xM + inX * 2.2, yM + 15.2, zM + inZ * 2.2],
        ],
        0.05,
        5,
      );

      for (let q = 0; q < 4; q++) {
        const t = 1.6 + q * 0.75;
        const fx = xM + inX * t,
          fy = yM + 15.0,
          fz = zM + inZ * t;
        mb.mat(2, 120, 140);
        colorFn(mb, 0.14, 0.15, 0.17);
        mb.box(fx, fy, fz, 0.45, 0.35, 0.45);
        mb.mat(6, 255, 0);
        colorFn(mb, 1.0, 0.98, 0.94);
        mb.box(fx, fy - 0.16, fz, 0.4, 0.04, 0.4);
      }

      if (S1) S1.add(mb, flI0, 7, 1800);
    }
  }

  // Puentes peatonales cerrados
  const bridges = config.pedestrianBridges || [
    0, 800, 1750, 3600, 4250, 4800, 5600,
  ];
  for (const gS of bridges) {
    const mB = frame(gS, 0.0, 0, 0);
    const pbI0 = mb.ni;
    mb.push(mB);
    const bridgeW = hw + 3.8;
    mb.mat(11);
    colorFn(mb, 0.22, 0.24, 0.26);
    mb.cyl(-bridgeW, 0, 0, 0.65, 8.5, 0.65, 8, true, true);
    mb.cyl(bridgeW, 0, 0, 0.65, 8.5, 0.65, 8, true, true);

    mb.mat(2, 60, 80);
    colorFn(mb, 0.15, 0.16, 0.18);
    bxFn(mb, -2.5, 2.5, 6.5, 9.8, -bridgeW, bridgeW);

    mb.mat(6, 200, 0);
    colorFn(mb, 0.9, 0.95, 1.0);
    bxFn(mb, -2.6, -2.4, 7.2, 8.8, -(bridgeW - 0.5), bridgeW - 0.5);
    bxFn(mb, 2.4, 2.6, 7.2, 8.8, -(bridgeW - 0.5), bridgeW - 0.5);

    mb.mat(6, 255, 0);
    colorFn(mb, 0.0, 0.88, 1.0);
    bxFn(mb, -2.7, -2.5, 6.6, 9.6, -6.5, 6.5);
    mb.pop();
    if (S1) S1.add(mb, pbI0, 7, 2400);
  }
};
if (typeof module !== "undefined" && module.exports) {
  module.exports = globalThis.UrbanContainmentBuilders.lighting;
}
