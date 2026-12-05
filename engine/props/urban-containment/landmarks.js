"use strict";
(globalThis.UrbanContainmentBuilders ||= {}).landmarks = function (state) {
  const { ctx, TRK, addBuildingCollider, rnd } = state;
  // =========================================================================
  // 3. PADDOCK BUILDING OFICIAL F1 LAS VEGAS Y ARQUITECTURA SINGULAR
  // =========================================================================
  if (typeof LandmarkFactory !== "undefined") {
    if (typeof LandmarkFactory.createPaddockBuildingF1 === "function") {
      LandmarkFactory.createPaddockBuildingF1({
        ...ctx,
        addCollider: addBuildingCollider,
        rnd,
      });
    }

    function buildTriWingTower(
      cx,
      cy,
      cz,
      h,
      wingLen,
      wingWid,
      yaw,
      facadeMat,
      wallColor,
      winColor,
      crownColor,
    ) {
      if (typeof LandmarkFactory.createTriWingTower === "function") {
        LandmarkFactory.createTriWingTower(ctx, {
          cx,
          cy,
          cz,
          h,
          wingLen,
          wingWid,
          yaw,
          facadeMat,
          wallColor,
          winColor,
          crownColor,
          addCollider: addBuildingCollider,
        });
      }
    }

    // Torres Y: Torre Y 1 (The Venetian), Torre Y 2 (The Mirage), Torre Y 3 (Caesars)
    buildTriWingTower(
      -560.0,
      0.0,
      -1450.0,
      185.0,
      52.0,
      20.0,
      0.35,
      2,
      [0.82, 0.76, 0.62],
      [1.0, 0.94, 0.75],
      [1.0, 0.85, 0.3],
    );
    buildTriWingTower(
      -820.0,
      0.0,
      -550.0,
      142.0,
      44.0,
      18.0,
      0.82,
      2,
      [0.72, 0.62, 0.38],
      [1.0, 0.9, 0.65],
      [1.0, 0.65, 0.1],
    );
    buildTriWingTower(
      -520.0,
      0.0,
      -220.0,
      156.0,
      48.0,
      19.0,
      -0.45,
      2,
      [0.85, 0.78, 0.68],
      [0.95, 0.92, 1.0],
      [0.2, 0.85, 1.0],
    );

    // MSG Sphere
    const spherePos = (TRK.spec && TRK.spec.spherePos) || [
      -750.0, 0.0, -1410.0,
    ];
    const sphR = (TRK.spec && TRK.spec.sphereR) || 64.0;
    if (typeof LandmarkFactory.createMsgSphere === "function") {
      LandmarkFactory.createMsgSphere(ctx, { pos: spherePos, radius: sphR });
    }

    // High Roller
    const hrPos = (TRK.spec && TRK.spec.highRollerPos) || [90.0, 0.0, -900.0];
    if (typeof LandmarkFactory.createHighRoller === "function") {
      LandmarkFactory.createHighRoller(ctx, { pos: hrPos });
    }

    // The Venetian & Campanario
    if (typeof LandmarkFactory.createVenetianResort === "function") {
      LandmarkFactory.createVenetianResort({
        ...ctx,
        addCollider: addBuildingCollider,
      });
    }

    // Strip Hotels, Paris Eiffel Tower & Bellagio Fountains
    if (typeof LandmarkFactory.createStripHotels === "function") {
      LandmarkFactory.createStripHotels({
        ...ctx,
        addCollider: addBuildingCollider,
      });
    }
    if (typeof LandmarkFactory.createEiffelTowerAndBalloon === "function") {
      LandmarkFactory.createEiffelTowerAndBalloon({
        ...ctx,
        addCollider: addBuildingCollider,
      });
    }
    if (typeof LandmarkFactory.createBellagioFountains === "function") {
      LandmarkFactory.createBellagioFountains({
        ...ctx,
        addCollider: addBuildingCollider,
      });
    }
  }

};
if (typeof module !== "undefined" && module.exports) {
  module.exports = globalThis.UrbanContainmentBuilders.landmarks;
}
