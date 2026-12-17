import fs from "fs";
import path from "path";
import { PrimBuilder } from "../../glb/prim-builder.mjs";
import { clamp, lerp, smoothstep, evalCurve } from "../../glb/math.mjs";
import { exportCarGlb } from "../index.mjs";

export function stage04(ctx) {
  const { bodyWhite, bodyStripe, bodyOrange, bodyCarbon, glassCab, headlights, taillights, wheelTire, wheelRim, wheelBrakeDisc, bodyInterior, bodyMetal, bodyGold, bodyMirrorGlass, wheelSidewallYellow, bodyRedAccent, X_REAR, X_FRONT, WHEEL_R, RIDE_DROP, HUBS, HW_CURVE, hwAt, beltYAt, SIDE_TOP_Z_OFFSET, topEdgeZ, hoodVentDepth, hoodSurfaceY, ROOF_X0, ROOF_X1, roofYCenter, roofYEdge, roofZEdge, wheelArchCutY } = ctx;

// 4 Pinzas de freno doradas fijas en los 4 bujes
for (const h of HUBS) {
  const calRings = [];
  const a0 = h.front ? Math.PI * 0.5 - 0.45 : -0.45;
  const a1 = h.front ? Math.PI * 0.5 + 0.45 : 0.45;
  for (let i = 0; i <= 6; i++) {
    const a = lerp(a0, a1, i / 6);
    const ca = Math.cos(a),
      sa = Math.sin(a);
    const cy = h.y + RIDE_DROP;
    calRings.push([
      [h.x + ca * 0.165, cy + sa * 0.165, h.z - 0.038],
      [h.x + ca * 0.165, cy + sa * 0.165, h.z + 0.038],
      [h.x + ca * 0.23, cy + sa * 0.23, h.z + 0.032],
      [h.x + ca * 0.23, cy + sa * 0.23, h.z - 0.032],
    ]);
  }
  bodyGold.addLoft(calRings, true, true);
}

// ---- Empaquetado GLB 2.0 ----
const parts = [
  { name: "body_chassis", prim: bodyWhite, matIdx: 0 },
  { name: "body_livery_stripe", prim: bodyStripe, matIdx: 1 },
  { name: "body_aero_orange", prim: bodyOrange, matIdx: 2 },
  { name: "body_aero_carbon", prim: bodyCarbon, matIdx: 3 },
  { name: "glass_cabin", prim: glassCab, matIdx: 4 },
  { name: "body_headlights", prim: headlights, matIdx: 5 },
  { name: "body_taillights", prim: taillights, matIdx: 6 },
  { name: "wheel_tire", prim: wheelTire, matIdx: 7 },
  { name: "wheel_rim", prim: wheelRim, matIdx: 8 },
  { name: "wheel_brake_disc", prim: wheelBrakeDisc, matIdx: 9 },
  { name: "body_interior", prim: bodyInterior, matIdx: 10 },
  { name: "body_rollcage_engine", prim: bodyMetal, matIdx: 11 },
  { name: "body_calipers_gold", prim: bodyGold, matIdx: 12 },
  { name: "body_mirror_glass", prim: bodyMirrorGlass, matIdx: 13 },
  { name: "wheel_sidewall_yellow", prim: wheelSidewallYellow, matIdx: 14 },
  { name: "body_red_accent", prim: bodyRedAccent, matIdx: 15 },
];

const materials = JSON.parse(fs.readFileSync(new URL("./materials.json", import.meta.url), "utf8"));

// Rebaje de suspensión GT3 (-3.0 cm en carrocería/interior/aero)
for (const part of parts) {
  if (/^wheel_/i.test(part.name)) continue;
  const pos = part.prim.pos;
  for (let i = 1; i < pos.length; i += 3) pos[i] -= RIDE_DROP;
}

exportCarGlb({
  parts,
  materials,
  outPath: "models/cars/models/my_lord_sovereign_gt3_part01.glb",
  generator: "Carreras Scratch Car Builder - My Lord Sovereign GT3",
});

  Object.assign(ctx, { parts, materials });
}
