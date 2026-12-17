import fs from "fs";
import path from "path";
import { PrimBuilder } from "../../glb/prim-builder.mjs";
import { clamp, lerp, smoothstep, evalCurve } from "../../glb/math.mjs";
import { exportCarGlb } from "../index.mjs";
import { applyRideDrop } from "../materials.mjs";
import { buildCanonicalGt3Wheel, buildHubBrakeCalipers } from "../canonical-wheel.mjs";

export function stage04(ctx) {
  const { bodyRosso, bodyCarbon, glassCab, headlights, taillights, wheelTire, wheelRim, wheelBrakeDisc, bodyInterior, bodyMetal, bodyYellow, bodyMirrorGlass, wheelSidewallYellow, bodyRedAccent, X_REAR, X_FRONT, WHEEL_R, RIDE_DROP, HUBS, HW_CURVE, hwAt, beltYAt, SIDE_TOP_Z_OFFSET, topEdgeZ, hoodVentDepth, hoodSurfaceY, ROOF_X0, ROOF_X1, roofYCenter, roofYEdge, roofZEdge, wheelArchCutY } = ctx;

// ---- 8. RUEDA CANÓNICA ÚNICA EN (0,0,0) + PINZAS EN BUJES ----
buildCanonicalGt3Wheel({
  wheelTire,
  wheelRim,
  wheelBrakeDisc,
  wheelSidewall: wheelSidewallYellow,
  rTire: 0.34,
  rRim: 0.238,
  halfW: 0.152,
  discR: 0.205,
  spokeCount: 7,
  spokeStyle: "y",
  topText: "IL CAVALLO",
  bottomText: "V12 CORSA",
});
buildHubBrakeCalipers(bodyYellow, HUBS, RIDE_DROP);

// ---- Empaquetado GLB 2.0 ----
const parts = [
  { name: "body_chassis", prim: bodyRosso, matIdx: 0 },
  { name: "body_aero_carbon", prim: bodyCarbon, matIdx: 1 },
  { name: "glass_cabin", prim: glassCab, matIdx: 2 },
  { name: "body_headlights", prim: headlights, matIdx: 3 },
  { name: "body_taillights", prim: taillights, matIdx: 4 },
  { name: "wheel_tire", prim: wheelTire, matIdx: 5 },
  { name: "wheel_rim", prim: wheelRim, matIdx: 6 },
  { name: "wheel_brake_disc", prim: wheelBrakeDisc, matIdx: 7 },
  { name: "body_interior", prim: bodyInterior, matIdx: 8 },
  { name: "body_engine_metal", prim: bodyMetal, matIdx: 9 },
  { name: "body_calipers_yellow", prim: bodyYellow, matIdx: 10 },
  { name: "body_mirror_glass", prim: bodyMirrorGlass, matIdx: 11 },
  { name: "wheel_sidewall_yellow", prim: wheelSidewallYellow, matIdx: 12 },
  { name: "body_red_accent", prim: bodyRedAccent, matIdx: 13 },
];

const materials = JSON.parse(fs.readFileSync(new URL("./materials.json", import.meta.url), "utf8"));

applyRideDrop(parts, RIDE_DROP);

exportCarGlb({
  parts,
  materials,
  outPath: "models/cars/models/il_cavallo_italiano_il_commendatore_part01.glb",
  generator: "Carreras Scratch Car Builder - Il Cavallo Italiano Il Commendatore",
});

  Object.assign(ctx, { parts, materials });
}
