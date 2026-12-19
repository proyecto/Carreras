import fs from "fs";
import path from "path";
import { PrimBuilder } from "../../glb/prim-builder.mjs";
import { clamp, lerp, smoothstep, evalCurve } from "../../glb/math.mjs";
import { exportCarGlb } from "../index.mjs";

export function stage04(ctx) {
  const { bodyBlue, bodyCarbon, bodyTrimDark, glassCabin, glassHeadlight, headlights, taillights, interiorPorcelain, interiorSlate, interiorPapaya, bodyMetal, cockpitLeds, bodyCalipers, bodyMirrorGlass, wheelTire, wheelRim, wheelBrakeDisc, X_REAR, X_FRONT, WHEEL_R, RIDE_DROP, XF_HUB, XR_HUB, HUBS, HW_CURVE, hwAt, beltYAt, SIDE_TOP_TUMBLE, topEdgeZ, flankZAbs, hoodSculptDepth, hoodSurfaceY, ROOF_X_FRONT, ROOF_X_REAR, roofYCenter, roofYEdge, roofZEdge, wheelArchCutY } = ctx;

// ============================================================================
// 9. NEUMÁTICOS SLICK LIMPIOS + LLANTAS 5 RADIOS DOBLES EN BRONCE CHAMPÁN + PINZAS PAPAYA
// ============================================================================
{
  const rTire = WHEEL_R;
  const rRim = 0.245;
  const halfW = 0.162;
  const N_RAD = 36;

  const tireProfile = [
    [-halfW * 0.80, rRim],
    [-halfW * 0.96, rRim + 0.028],
    [-halfW, (rRim + rTire) * 0.52],
    [-halfW * 0.95, rTire - 0.016],
    [-halfW * 0.78, rTire - 0.003],
    [0.0, rTire],
    [halfW * 0.78, rTire - 0.003],
    [halfW * 0.95, rTire - 0.016],
    [halfW, (rRim + rTire) * 0.52],
    [halfW * 0.96, rRim + 0.028],
    [halfW * 0.80, rRim],
  ];
  const tireRings = tireProfile.map(([dz, rad]) => {
    const ring = [];
    for (let i = 0; i < N_RAD; i++) {
      const a = (i / N_RAD) * Math.PI * 2;
      ring.push([Math.cos(a) * rad, Math.sin(a) * rad, dz]);
    }
    return ring;
  });
  wheelTire.addLoft(tireRings.slice().reverse(), true, false);

  const barrelProfile = [
    [-halfW * 0.82, rRim + 0.003],
    [-halfW * 0.75, rRim - 0.016],
    [-halfW * 0.55, rRim - 0.024],
    [halfW * 0.55, rRim - 0.024],
    [halfW * 0.75, rRim - 0.016],
    [halfW * 0.82, rRim + 0.003],
  ];
  const barrelRings = barrelProfile.map(([dz, rad]) => {
    const ring = [];
    for (let i = 0; i < N_RAD; i++) {
      const a = (i / N_RAD) * Math.PI * 2;
      ring.push([Math.cos(a) * rad, Math.sin(a) * rad, dz]);
    }
    return ring;
  });
  wheelRim.addLoft(barrelRings.slice().reverse(), true, false);

  wheelRim.addTube([0, 0, -0.080], [0, 0, 0.080], 0.066, 0.066, 20);
  wheelRim.addTube([0, 0, -0.110], [0, 0, 0.110], 0.034, 0.034, 6);

  // 5 pares de radios gemelos paralelos estilo 720S GT3 forjados en Bronce Champán Satinado
  for (const faceSign of [-1, 1]) {
    const zHub = faceSign * 0.062;
    const zLip = faceSign * (halfW * 0.76);
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      for (const da of [-0.145, 0.145]) {
        const a0 = a + da * 0.55;
        const a1 = a + da;
        wheelRim.addTube(
          [Math.cos(a0) * 0.060, Math.sin(a0) * 0.060, zHub],
          [Math.cos(a1) * (rRim - 0.014), Math.sin(a1) * (rRim - 0.014), zLip],
          0.0108,
          0.0085,
          8,
        );
      }
    }
  }

  const discRings = [];
  for (const dz of [-0.018, 0.018]) {
    const ring = [];
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      ring.push([Math.cos(a) * 0.206, Math.sin(a) * 0.206, dz]);
    }
    discRings.push(ring);
  }
  wheelBrakeDisc.addLoft(discRings, true, true);
}

for (const h of HUBS) {
  const calRings = [];
  const a0 = h.front ? -0.44 : Math.PI - 0.44;
  const a1 = h.front ? 0.44 : Math.PI + 0.44;
  const cy = h.y + RIDE_DROP;
  for (let i = 0; i <= 7; i++) {
    const a = lerp(a0, a1, i / 7);
    const ca = Math.cos(a),
      sa = Math.sin(a);
    calRings.push([
      [h.x + ca * 0.158, cy + sa * 0.158, h.z - 0.040],
      [h.x + ca * 0.158, cy + sa * 0.158, h.z + 0.040],
      [h.x + ca * 0.224, cy + sa * 0.224, h.z + 0.034],
      [h.x + ca * 0.224, cy + sa * 0.224, h.z - 0.034],
    ]);
  }
  bodyCalipers.addLoft(calRings, true, true);
}

// ============================================================================
// EMPAQUETADO GLB 2.0
// ============================================================================
const parts = [
  { name: "body_chassis", prim: bodyBlue, matIdx: 0 },
  { name: "body_aero_carbon", prim: bodyCarbon, matIdx: 1 },
  { name: "body_trim_dark", prim: bodyTrimDark, matIdx: 2 },
  { name: "glass_cabin", prim: glassCabin, matIdx: 3 },
  { name: "glass_headlight_lenses", prim: glassHeadlight, matIdx: 4 },
  { name: "body_headlights", prim: headlights, matIdx: 5 },
  { name: "body_taillights", prim: taillights, matIdx: 6 },
  { name: "body_interior_porcelain", prim: interiorPorcelain, matIdx: 7 },
  { name: "body_interior_slate", prim: interiorSlate, matIdx: 8 },
  { name: "body_interior_papaya", prim: interiorPapaya, matIdx: 9 },
  { name: "body_metal_parts", prim: bodyMetal, matIdx: 10 },
  { name: "body_cockpit_leds", prim: cockpitLeds, matIdx: 11 },
  { name: "body_calipers_papaya", prim: bodyCalipers, matIdx: 12 },
  { name: "body_mirror_glass", prim: bodyMirrorGlass, matIdx: 13 },
  { name: "wheel_tire", prim: wheelTire, matIdx: 14 },
  { name: "wheel_rim", prim: wheelRim, matIdx: 15 },
  { name: "wheel_brake_disc", prim: wheelBrakeDisc, matIdx: 16 },
];

const materials = JSON.parse(fs.readFileSync(new URL("./materials.json", import.meta.url), "utf8"));

for (const part of parts) {
  if (/^wheel_/i.test(part.name)) continue;
  const pos = part.prim.pos;
  for (let i = 1; i < pos.length; i += 3) pos[i] -= RIDE_DROP;
}

exportCarGlb({
  parts,
  materials,
  outPath: "models/cars/models/woking_dynamics_aether_gt3_part01.glb",
  generator: "Carreras Scratch Car Builder - Woking Dynamics Aether GT3",
});

  Object.assign(ctx, { parts, materials });
}
