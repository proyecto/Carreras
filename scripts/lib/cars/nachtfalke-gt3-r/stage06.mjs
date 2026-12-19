import fs from "fs";
import path from "path";
import { PrimBuilder } from "../../glb/prim-builder.mjs";
import { clamp, lerp, smoothstep, evalCurve } from "../../glb/math.mjs";
import { exportCarGlb } from "../index.mjs";

export function stage06(ctx) {
  const { bodyBlack, bodyCarbon, bodyTrimDark, glassCabin, glassHeadlight, headlights, taillights, interiorBeige, interiorCream, interiorMocha, bodyMetal, cockpitLeds, bodyGold, bodyMirrorGlass, wheelTire, wheelRim, wheelBrakeDisc, X_REAR, X_FRONT, WHEEL_R, RIDE_DROP, XF_HUB, XR_HUB, HUBS, HW_CURVE, hwAt, beltYAt, SIDE_TOP_TUMBLE, topEdgeZ, flankZAbs, hoodNostrilDepth, hoodSurfaceY, ROOF_X_FRONT, ROOF_X_REAR, roofYCenter, roofYEdge, roofZEdge, wheelArchCutY, parts, materials } = ctx;

  if (Array.isArray(ctx.steeringWheelParts)) {
    for (let i = 0; i < ctx.steeringWheelParts.length; i++) {
      const sw = ctx.steeringWheelParts[i];
      if (!sw.prim.pos.length) continue;
      const src = parts.find((p) => p.prim === sw.origPrim);
      parts.push({ name: `steering_wheel_${src ? src.name : i}`, mat: src ? src.mat : 0, prim: sw.prim });
    }
  }

// Rebaje de suspensión (-2.4 cm en carrocería, cristales e interior)
for (const part of parts) {
  if (/^wheel_/i.test(part.name)) continue;
  const pos = part.prim.pos;
  for (let i = 1; i < pos.length; i += 3) pos[i] -= RIDE_DROP;
}

exportCarGlb({
  parts,
  materials,
  outPath: "models/cars/models/munich_sports_nachtfalke_gt3_r_part01.glb",
  generator: "Carreras Scratch Car Builder - Munich Sports Nachtfalke GT3 R",
});

}
