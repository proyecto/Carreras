import fs from "fs";
import path from "path";
import { PrimBuilder } from "../../glb/prim-builder.mjs";
import { clamp, lerp, smoothstep, evalCurve } from "../../glb/math.mjs";
import { exportCarGlb } from "../index.mjs";

export function stage06(ctx) {
  const { bodyPearl, bodyBlue, bodyGold, bodyCarbon, glassCab, headlights, taillights, wheelTire, wheelRim, wheelBrakeDisc, bodyInterior, bodyHarnesses, bodyMetal, bodyCalipersGold, bodyMirrorGlass, wheelAccentGold, bodyIndicators, wheelAccentRed, wheelAccentBlue, wheelSidewallYellow, X_REAR, X_FRONT, WHEEL_R, HUBS, HW_CURVE, BELT_Y_CURVE, beltYAt, SIDE_TOP_Z_OFFSET, hoodEdgeZ, hoodSurfaceY, FLOOR_Y_CURVE, deckCenterY, ROOF_Y_CURVE, ROOF_HW_CURVE, wheelArchCutY, parts, materials } = ctx;

// Rebaje de suspensión GT3 (-3,5 cm en carrocería/interior/aero)
const RIDE_HEIGHT_DROP = 0.035;
for (const part of parts) {
  if (/^wheel_/i.test(part.name)) continue;
  const pos = part.prim.pos;
  for (let i = 1; i < pos.length; i += 3) pos[i] -= RIDE_HEIGHT_DROP;
}

exportCarGlb({
  parts,
  materials,
  outPath: "models/cars/models/my_lord_the_special_one_part01.glb",
  generator: "Carreras Scratch Car Builder - My Lord",
});

  Object.assign(ctx, { RIDE_HEIGHT_DROP });
}
