"use strict";
/*
 * scripts/lib/cars/canonical-wheel.mjs
 * Generador reutilizable de rueda canónica GT3 en (0, 0, 0):
 * neumático slick con perfil redondeado, llanta forjada (radios en Y o estrella),
 * monotuerca central, disco carbocerámico, letras vectoriales en el flanco y pinzas en bujes.
 */

import { lerp } from "../glb/math.mjs";

export const TIRE_GLYPHS = {
  0: [[0.5, 1, 0.95, 0.5], [0.95, 0.5, 0.5, 0], [0.5, 0, 0.05, 0.5], [0.05, 0.5, 0.5, 1]],
  1: [[0.5, 0, 0.5, 1], [0.25, 0.78, 0.5, 1]],
  2: [[0.1, 0.85, 0.5, 1], [0.5, 1, 0.9, 0.78], [0.9, 0.78, 0.1, 0], [0.1, 0, 0.95, 0]],
  3: [[0.1, 0.9, 0.85, 0.9], [0.85, 0.9, 0.45, 0.52], [0.45, 0.52, 0.9, 0.25], [0.9, 0.25, 0.5, 0], [0.5, 0, 0.1, 0.1]],
  A: [[0, 0, 0.5, 1], [0.5, 1, 1, 0], [0.22, 0.4, 0.78, 0.4]],
  C: [[1, 0.85, 0.3, 1], [0.3, 1, 0, 0.5], [0, 0.5, 0.3, 0], [0.3, 0, 1, 0.15]],
  D: [[0, 0, 0, 1], [0, 1, 0.65, 1], [0.65, 1, 1, 0.5], [1, 0.5, 0.65, 0], [0.65, 0, 0, 0]],
  E: [[0.9, 1, 0, 1], [0, 1, 0, 0], [0, 0, 0.9, 0], [0, 0.5, 0.7, 0.5]],
  F: [[0.9, 1, 0, 1], [0, 1, 0, 0], [0, 0.52, 0.7, 0.52]],
  G: [[0.95, 0.85, 0.35, 1], [0.35, 1, 0, 0.5], [0, 0.5, 0.35, 0], [0.35, 0, 0.95, 0.15], [0.95, 0.15, 0.95, 0.48], [0.5, 0.48, 0.95, 0.48]],
  I: [[0.5, 0, 0.5, 1]],
  J: [[0.2, 1, 0.85, 1], [0.65, 1, 0.65, 0.2], [0.65, 0.2, 0.35, 0], [0.35, 0, 0.05, 0.2]],
  K: [[0, 0, 0, 1], [0.9, 1, 0, 0.48], [0.25, 0.6, 0.95, 0]],
  L: [[0, 1, 0, 0], [0, 0, 0.85, 0]],
  M: [[0, 0, 0, 1], [0, 1, 0.5, 0.4], [0.5, 0.4, 1, 1], [1, 1, 1, 0]],
  N: [[0, 0, 0, 1], [0, 1, 1, 0], [1, 0, 1, 1]],
  O: [[0.5, 1, 1, 0.5], [1, 0.5, 0.5, 0], [0.5, 0, 0, 0.5], [0, 0.5, 0.5, 1]],
  P: [[0, 0, 0, 1], [0, 1, 0.8, 1], [0.8, 1, 0.8, 0.52], [0.8, 0.52, 0, 0.52]],
  R: [[0, 0, 0, 1], [0, 1, 0.8, 1], [0.8, 1, 0.8, 0.55], [0.8, 0.55, 0, 0.55], [0.45, 0.55, 1, 0]],
  S: [[0.9, 0.88, 0.25, 1], [0.25, 1, 0, 0.72], [0, 0.72, 0.9, 0.28], [0.9, 0.28, 0.65, 0], [0.65, 0, 0, 0.12]],
  T: [[0, 1, 1, 1], [0.5, 1, 0.5, 0]],
  V: [[0, 1, 0.5, 0], [0.5, 0, 1, 1]],
  Z: [[0.05, 1, 0.95, 1], [0.95, 1, 0.05, 0], [0.05, 0, 0.95, 0]],
};

export function drawTireSidewallText(
  prim,
  text,
  {
    faceSign = 1,
    halfW = 0.152,
    rBot = 0.274,
    rTop = 0.304,
    centerAngle = Math.PI * 0.5,
    spanAngle = 1.35,
    flipRadial = false,
    tubeRadius = 0.0034,
  } = {},
) {
  if (!prim || !text) return;
  const zText = faceSign * (halfW * 0.985);
  const n = text.length;
  const charAng = spanAngle / Math.max(1, n);
  for (let ci = 0; ci < n; ci++) {
    const strokes = TIRE_GLYPHS[text[ci]];
    if (!strokes) continue;
    const idx = faceSign === 1 ? ci : n - 1 - ci;
    const a0 = centerAngle + (flipRadial ? 1 : -1) * ((idx - (n - 1) * 0.5) * charAng);
    const wAng = charAng * 0.68;
    for (const [u0, v0, u1, v1] of strokes) {
      const angA = a0 + (flipRadial ? 1 : -1) * (u0 - 0.5) * wAng;
      const angB = a0 + (flipRadial ? 1 : -1) * (u1 - 0.5) * wAng;
      const rA = flipRadial ? lerp(rTop, rBot, v0) : lerp(rBot, rTop, v0);
      const rB = flipRadial ? lerp(rTop, rBot, v1) : lerp(rBot, rTop, v1);
      prim.addTube(
        [Math.cos(angA) * rA, Math.sin(angA) * rA, zText],
        [Math.cos(angB) * rB, Math.sin(angB) * rB, zText],
        tubeRadius,
        tubeRadius,
        6,
      );
    }
  }
}

export function buildCanonicalGt3Wheel({
  wheelTire,
  wheelRim,
  wheelBrakeDisc,
  wheelSidewall = null,
  rTire = 0.34,
  rRim = 0.238,
  halfW = 0.152,
  discR = 0.205,
  spokeCount = 7,
  spokeStyle = "y",
  topText = "",
  bottomText = "",
  segs = 32,
}) {
  // 1. Perfil del neumático slick GT3
  const tireProfile = [
    [rRim, -halfW * 0.88],
    [rTire * 0.94, -halfW],
    [rTire, -halfW * 0.85],
    [rTire, halfW * 0.85],
    [rTire * 0.94, halfW],
    [rRim, halfW * 0.88],
  ];
  const tireRings = tireProfile.map(([rp, dz]) => {
    const ring = [];
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      ring.push([Math.cos(a) * rp, Math.sin(a) * rp, dz]);
    }
    return ring;
  });
  wheelTire.addLoft(tireRings, true, false);

  // 2. Garganta de llanta forjada + buje central + monotuerca
  const rimProfile = [
    [rRim * 0.92, -halfW * 0.84],
    [rRim * 1.01, -halfW * 0.86],
    [rRim * 1.01, halfW * 0.86],
    [rRim * 0.92, halfW * 0.84],
    [rRim * 0.92, -halfW * 0.84],
  ];
  const rimRings = rimProfile.map(([rp, dz]) => {
    const ring = [];
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      ring.push([Math.cos(a) * rp, Math.sin(a) * rp, dz]);
    }
    return ring;
  });
  wheelRim.addLoft(rimRings, true, false);
  wheelRim.addTube([0, 0, -0.075], [0, 0, 0.075], 0.068, 0.068, 18);
  wheelRim.addTube([0, 0, -0.105], [0, 0, 0.105], 0.036, 0.036, 6);

  // 3. Radios forjados (simétricos en ±Z) + letras de flanco
  for (const faceSign of [-1, 1]) {
    const zHub = faceSign * 0.062;
    const zMid = faceSign * 0.088;
    const zFace = faceSign * (halfW * 0.8);
    for (let k = 0; k < spokeCount; k++) {
      const a = (k / spokeCount) * Math.PI * 2;
      const ca = Math.cos(a),
        sa = Math.sin(a);
      if (spokeStyle === "y") {
        wheelRim.addTube([ca * 0.056, sa * 0.056, zHub], [ca * 0.125, sa * 0.125, zMid], 0.011, 0.0095, 8);
        for (const da of [-0.19, 0.19]) {
          const ab = a + da;
          wheelRim.addTube(
            [ca * 0.122, sa * 0.122, zMid],
            [Math.cos(ab) * (rRim * 0.92), Math.sin(ab) * (rRim * 0.92), zFace],
            0.0088,
            0.0076,
            8,
          );
        }
      } else {
        wheelRim.addTube(
          [ca * 0.055, sa * 0.055, zHub],
          [ca * (rRim * 0.92), sa * (rRim * 0.92), zFace],
          0.014,
          0.010,
          8,
        );
      }
    }
    if (wheelSidewall) {
      if (topText) {
        drawTireSidewallText(wheelSidewall, topText, {
          faceSign,
          halfW,
          centerAngle: Math.PI * 0.5,
          spanAngle: 1.35,
          flipRadial: false,
        });
      }
      if (bottomText) {
        drawTireSidewallText(wheelSidewall, bottomText, {
          faceSign,
          halfW,
          centerAngle: -Math.PI * 0.5,
          spanAngle: 1.35,
          flipRadial: true,
        });
      }
    }
  }

  // 4. Disco de freno carbocerámico
  if (wheelBrakeDisc) {
    const discRings = [-0.016, 0.016].map((dz) => {
      const ring = [];
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        ring.push([Math.cos(a) * discR, Math.sin(a) * discR, dz]);
      }
      return ring;
    });
    wheelBrakeDisc.addLoft(discRings, true, true);
  }
}

export function buildHubBrakeCalipers(caliperPrim, hubs, rideDrop = 0) {
  if (!caliperPrim || !Array.isArray(hubs)) return;
  for (const h of hubs) {
    const calRings = [];
    const a0 = h.front ? Math.PI * 0.5 - 0.45 : -0.45;
    const a1 = h.front ? Math.PI * 0.5 + 0.45 : 0.45;
    for (let i = 0; i <= 6; i++) {
      const a = lerp(a0, a1, i / 6);
      const ca = Math.cos(a),
        sa = Math.sin(a);
      const cy = h.y + rideDrop;
      calRings.push([
        [h.x + ca * 0.165, cy + sa * 0.165, h.z - 0.038],
        [h.x + ca * 0.165, cy + sa * 0.165, h.z + 0.038],
        [h.x + ca * 0.23, cy + sa * 0.23, h.z + 0.032],
        [h.x + ca * 0.23, cy + sa * 0.23, h.z - 0.032],
      ]);
    }
    caliperPrim.addLoft(calRings, true, true);
  }
}
