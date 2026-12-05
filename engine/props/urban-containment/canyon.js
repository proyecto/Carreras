"use strict";
(globalThis.UrbanContainmentBuilders ||= {}).canyon = function (state) {
  const { config, TRK, rnd, getWallD, P, frame, locQ, mb, S1, colorFn, bxFn, addBuildingCollider } = state;
  // =========================================================================
  // 4. CAÑÓN URBANO DE RASCACIELOS CONTINUO (ZONA NO-BUILD ZONE >= 16M / >= 22M)
  // =========================================================================
  const stepS = config.urbanCanyon?.step || 40;
  const nSteps = Math.floor(TRK.L / stepS);
  const sphPosRef = (TRK.spec && TRK.spec.spherePos) || [
    -750.0, 0.0, -1410.0,
  ];
  const hrPosRef = (TRK.spec && TRK.spec.highRollerPos) || [
    90.0, 0.0, -900.0,
  ];
  const sphCX = sphPosRef[0],
    sphCZ = sphPosRef[2];
  const hrCX = hrPosRef[0],
    hrCZ = hrPosRef[2];

  for (let st = 0; st < nSteps; st++) {
    const s = st * stepS;
    for (const side of [-1, 1]) {
      if (s >= 2100 && s <= 3750 && side < 0) continue;
      if (s >= 800 && s <= 1200 && side < 0) continue;
      if (s >= 4500 && s <= 4900 && side > 0) continue;
      if (s >= 4000 && s <= 4350) continue;
      if (
        TRK.pit &&
        s >= TRK.pit.bldS0 - 30 &&
        s <= TRK.pit.bldS1 + 35 &&
        side > 0
      )
        continue;
      if (
        TRK.stand &&
        s >= TRK.stand.s0 - 30 &&
        s <= TRK.stand.s1 + 30 &&
        side < 0
      )
        continue;

      const w = 24.0 + rnd() * 14.0;
      const depth = 20.0 + rnd() * 10.0;
      const h = 55.0 + rnd() * 85.0;

      const isUpperLeftCurve = s >= 2500 && s <= 3350;
      const minRequiredDist = isUpperLeftCurve ? 22.0 : 16.0;

      let curD =
        side *
        Math.max(
          minRequiredDist + depth * 0.5,
          getWallD(s, side) + side * (depth * 0.5 + 2.0),
        );
      let valid = false;
      let finalX = 0,
        finalZ = 0,
        finalTx = 0,
        finalTz = 0,
        finalNx = 0,
        finalNz = 0;

      for (let attempt = 0; attempt < 4; attempt++) {
        const pC = P(s, curD);
        finalX = pC[0];
        finalZ = pC[2];
        finalTx = pC[3];
        finalTz = pC[4];
        finalNx = -finalTz;
        finalNz = finalTx;

        const halfW = w * 0.5,
          halfD = depth * 0.5;
        const testCorners = [
          [-halfW, -halfD],
          [halfW, -halfD],
          [-halfW, halfD],
          [halfW, halfD],
          [0, -halfD],
          [0, halfD],
          [-halfW, 0],
          [halfW, 0],
        ];

        let minObservedDist = Infinity;
        for (const [lu, lv] of testCorners) {
          const wx = finalX + finalTx * lu + finalNx * lv;
          const wz = finalZ + finalTz * lu + finalNz * lv;
          locQ[0] = wx;
          locQ[1] = wz;
          if (typeof trackLocateQ === "function") {
            trackLocateQ(-1, locQ);
            const dCenterline = Math.abs(locQ[3]);
            if (dCenterline < minObservedDist) minObservedDist = dCenterline;
          } else {
            minObservedDist = minRequiredDist;
          }
        }

        if (minObservedDist >= minRequiredDist) {
          valid = true;
          break;
        } else {
          const pushAmount = minRequiredDist - minObservedDist + 1.5;
          curD += side * pushAmount;
          if (Math.abs(curD) > 55.0) break;
        }
      }

      if (!valid) continue;

      const distToSph = Math.hypot(finalX - sphCX, finalZ - sphCZ);
      const distToHR = Math.hypot(finalX - hrCX, finalZ - hrCZ);
      if (distToSph < 185.0 && s >= 2500 && s <= 3750 && side < 0) continue;
      if (distToHR < 125.0 && s >= 820 && s <= 1140 && side < 0) continue;

      const m = frame(s, curD, 0, 0);
      const bI0 = mb.ni;
      mb.push(m);
      mb.mat(2, 60, 100);
      colorFn(
        mb,
        0.16 + rnd() * 0.18,
        0.17 + rnd() * 0.18,
        0.2 + rnd() * 0.22,
      );
      bxFn(mb, -w * 0.5, w * 0.5, 0, h, -depth * 0.5, depth * 0.5);

      const nFl = Math.floor(h / 4.2);
      for (let fl = 2; fl < nFl; fl += 2) {
        mb.mat(6, 170, 0);
        colorFn(mb, 1.0, 0.94, 0.78);
        bxFn(
          mb,
          -w * 0.46,
          w * 0.46,
          fl * 4.2,
          fl * 4.2 + 2.2,
          -depth * 0.52,
          -depth * 0.48,
        );
      }

      const neonC = [
        [1.0, 0.15, 0.65],
        [0.1, 0.92, 1.0],
        [1.0, 0.85, 0.25],
        [0.75, 0.25, 1.0],
      ][st % 4];
      mb.mat(6, 255, 0);
      colorFn(mb, neonC[0], neonC[1], neonC[2]);
      bxFn(mb, -w * 0.52, w * 0.52, h - 1.2, h, -depth * 0.53, -depth * 0.47);
      mb.pop();
      if (S1) S1.add(mb, bI0, 7, 2800);

      addBuildingCollider(
        finalX,
        finalZ,
        w * 0.5,
        depth * 0.5,
        finalTx,
        finalTz,
        finalNx,
        finalNz,
      );
    }
  }

};
if (typeof module !== "undefined" && module.exports) {
  module.exports = globalThis.UrbanContainmentBuilders.canyon;
}
