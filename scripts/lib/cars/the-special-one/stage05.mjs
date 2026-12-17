import fs from "fs";
import path from "path";
import { PrimBuilder } from "../../glb/prim-builder.mjs";
import { clamp, lerp, smoothstep, evalCurve } from "../../glb/math.mjs";
import { exportCarGlb } from "../index.mjs";

export function stage05(ctx) {
  const { bodyPearl, bodyBlue, bodyGold, bodyCarbon, glassCab, headlights, taillights, wheelTire, wheelRim, wheelBrakeDisc, bodyInterior, bodyHarnesses, bodyMetal, bodyCalipersGold, bodyMirrorGlass, wheelAccentGold, bodyIndicators, wheelAccentRed, wheelAccentBlue, wheelSidewallYellow, X_REAR, X_FRONT, WHEEL_R, HUBS, HW_CURVE, BELT_Y_CURVE, beltYAt, SIDE_TOP_Z_OFFSET, hoodEdgeZ, hoodSurfaceY, FLOOR_Y_CURVE, deckCenterY, ROOF_Y_CURVE, ROOF_HW_CURVE, wheelArchCutY } = ctx;

// ---- 9. RUEDA CANÓNICA GT3 FORJADA EN Y CENTRADA EN (0, 0, 0) (estilo competición con letras amarillas en flanco) ----
{
  const rOut = WHEEL_R;
  const rRim = 0.244;
  const halfW = 0.142;
  const SEGS = 36;

  // 9a. Neumático slick GT3 perfilado con hombro redondeado
  const tireRings = [];
  const profile = [
    [rRim, -halfW * 0.92],
    [rOut * 0.975, -halfW],
    [rOut, -halfW * 0.72],
    [rOut, halfW * 0.72],
    [rOut * 0.975, halfW],
    [rRim, halfW * 0.92],
  ];
  for (const [rp, dz] of profile) {
    const ring = [];
    for (let i = 0; i < SEGS; i++) {
      const a = (i / SEGS) * Math.PI * 2;
      ring.push([Math.cos(a) * rp, Math.sin(a) * rp, dz]);
    }
    tireRings.push(ring);
  }
  wheelTire.addLoft(tireRings, true, false);

  // 9b. Llanta forjada antracita GT3 (barril abierto + 6 radios dobles en Y enlazados en panal + aro rojo + tuerca azul)
  const rimRings = [];
  for (const [rp, dz] of [
    [rRim, -halfW * 0.9],
    [rRim * 0.9, -halfW * 0.9],
    [rRim * 0.9, halfW * 0.9],
    [rRim, halfW * 0.9],
  ]) {
    const ring = [];
    for (let i = 0; i < SEGS; i++) {
      const a = (i / SEGS) * Math.PI * 2;
      ring.push([Math.cos(a) * rp, Math.sin(a) * rp, dz]);
    }
    rimRings.push(ring);
  }
  wheelRim.addLoft(rimRings, true, false);

  // Buje central oscuro + aro rojo anodizado monotuerca + tuerca hexagonal azul real (en ambas caras)
  wheelRim.addTube([0, 0, -0.072], [0, 0, 0.072], 0.078, 0.078, 20);
  for (const faceSign of [-1, 1]) {
    const zHub = faceSign * 0.068;
    const zMid = faceSign * 0.095;
    const zFace = faceSign * (halfW * 0.8);

    // Aro rojo anodizado alrededor de la tuerca central
    wheelAccentRed.addTube(
      [0, 0, zHub],
      [0, 0, zHub + faceSign * 0.016],
      0.064,
      0.06,
      20,
    );
    // Tuerca central azul real anodizada
    wheelAccentBlue.addTube(
      [0, 0, zHub + faceSign * 0.012],
      [0, 0, zHub + faceSign * 0.036],
      0.036,
      0.031,
      6,
    );

    // 6 radios principales que se bifurcan en Y y se conectan en arco perimetral (malla GT3 de la foto)
    const N_Y = 6;
    for (let k = 0; k < N_Y; k++) {
      const a = (k / N_Y) * Math.PI * 2;
      const ca = Math.cos(a),
        sa = Math.sin(a);
      const r0 = 0.062;
      const rSplit = 0.132;
      const rOuter = rRim - 0.014;
      // Tronco interior cóncavo
      wheelRim.addTube(
        [ca * r0, sa * r0, zHub],
        [ca * rSplit, sa * rSplit, zMid],
        0.014,
        0.012,
        8,
      );
      // Dos brazos en Y hacia el aro exterior
      const aL = a - 0.255;
      const aR = a + 0.255;
      wheelRim.addTube(
        [ca * rSplit, sa * rSplit, zMid],
        [Math.cos(aL) * rOuter, Math.sin(aL) * rOuter, zFace],
        0.011,
        0.01,
        8,
      );
      wheelRim.addTube(
        [ca * rSplit, sa * rSplit, zMid],
        [Math.cos(aR) * rOuter, Math.sin(aR) * rOuter, zFace],
        0.011,
        0.01,
        8,
      );
      // Puente interior en U entre ramas vecinas (forma de pétalo/panal característica de la llanta)
      const aNextL = ((k + 1) / N_Y) * Math.PI * 2 - 0.255;
      const rBridge = 0.19;
      wheelRim.addTube(
        [
          Math.cos(aR) * rBridge,
          Math.sin(aR) * rBridge,
          lerp(zMid, zFace, 0.6),
        ],
        [
          Math.cos(aNextL) * rBridge,
          Math.sin(aNextL) * rBridge,
          lerp(zMid, zFace, 0.6),
        ],
        0.009,
        0.009,
        6,
      );
    }

    // Arco rojo de identificación en un sector del labio exterior de la llanta (como a las 7h en la foto)
    const arcSegs = 8;
    const arcRings = [];
    for (let i = 0; i <= arcSegs; i++) {
      const a = lerp(Math.PI * 1.12, Math.PI * 1.38, i / arcSegs);
      const ca = Math.cos(a),
        sa = Math.sin(a);
      const r1 = rRim * 0.895,
        r2 = rRim * 0.985;
      const zA = faceSign * (halfW * 0.86);
      const zB = faceSign * (halfW * 0.91);
      arcRings.push([
        [ca * r1, sa * r1, zA],
        [ca * r2, sa * r2, zA],
        [ca * r2, sa * r2, zB],
        [ca * r1, sa * r1, zB],
      ]);
    }
    wheelAccentRed.addLoft(
      faceSign === 1 ? arcRings : arcRings.slice().reverse(),
      true,
      true,
    );

    // Letras amarillas curvadas en el flanco del neumático: "MY LORD" arriba y "SPECIAL GT3" abajo
    const GLYPHS = {
      M: [
        [0, 0, 0, 1],
        [0, 1, 0.5, 0.4],
        [0.5, 0.4, 1, 1],
        [1, 1, 1, 0],
      ],
      Y: [
        [0, 1, 0.5, 0.45],
        [1, 1, 0.5, 0.45],
        [0.5, 0.45, 0.5, 0],
      ],
      L: [
        [0, 1, 0, 0],
        [0, 0, 1, 0],
      ],
      O: [
        [0, 0, 0, 1],
        [0, 1, 1, 1],
        [1, 1, 1, 0],
        [1, 0, 0, 0],
      ],
      R: [
        [0, 0, 0, 1],
        [0, 1, 0.9, 1],
        [0.9, 1, 0.9, 0.5],
        [0.9, 0.5, 0, 0.5],
        [0.35, 0.5, 1, 0],
      ],
      D: [
        [0, 0, 0, 1],
        [0, 1, 0.75, 1],
        [0.75, 1, 1, 0.75],
        [1, 0.75, 1, 0.25],
        [1, 0.25, 0.75, 0],
        [0.75, 0, 0, 0],
      ],
      S: [
        [1, 1, 0, 1],
        [0, 1, 0, 0.52],
        [0, 0.52, 1, 0.52],
        [1, 0.52, 1, 0],
        [1, 0, 0, 0],
      ],
      P: [
        [0, 0, 0, 1],
        [0, 1, 0.9, 1],
        [0.9, 1, 0.9, 0.5],
        [0.9, 0.5, 0, 0.5],
      ],
      E: [
        [1, 1, 0, 1],
        [0, 1, 0, 0],
        [0, 0, 1, 0],
        [0, 0.5, 0.8, 0.5],
      ],
      C: [
        [1, 1, 0, 1],
        [0, 1, 0, 0],
        [0, 0, 1, 0],
      ],
      I: [[0.5, 0, 0.5, 1]],
      A: [
        [0, 0, 0.5, 1],
        [0.5, 1, 1, 0],
        [0.2, 0.4, 0.8, 0.4],
      ],
      G: [
        [1, 1, 0, 1],
        [0, 1, 0, 0],
        [0, 0, 1, 0],
        [1, 0, 1, 0.48],
        [1, 0.48, 0.55, 0.48],
      ],
      T: [
        [0, 1, 1, 1],
        [0.5, 1, 0.5, 0],
      ],
      3: [
        [0, 1, 1, 1],
        [1, 1, 1, 0],
        [1, 0, 0, 0],
        [0.2, 0.5, 1, 0.5],
      ],
    };
    function drawTireText(text, centerAngle, spanAngle, flipRadial) {
      const rBot = 0.272;
      const rTop = 0.304;
      const zText = faceSign * (halfW * 0.985);
      const n = text.length;
      const charAng = spanAngle / Math.max(1, n);
      for (let ci = 0; ci < n; ci++) {
        const ch = text[ci];
        const strokes = GLYPHS[ch];
        if (!strokes) continue;
        // Orientación legible desde fuera según cara izquierda/derecha
        const idx = faceSign === 1 ? ci : n - 1 - ci;
        const a0 =
          centerAngle +
          (flipRadial ? 1 : -1) * ((idx - (n - 1) * 0.5) * charAng);
        const wAng = charAng * 0.68;
        for (const [u0, v0, u1, v1] of strokes) {
          const angA = a0 + (flipRadial ? 1 : -1) * (u0 - 0.5) * wAng;
          const angB = a0 + (flipRadial ? 1 : -1) * (u1 - 0.5) * wAng;
          const rA = flipRadial ? lerp(rTop, rBot, v0) : lerp(rBot, rTop, v0);
          const rB = flipRadial ? lerp(rTop, rBot, v1) : lerp(rBot, rTop, v1);
          wheelSidewallYellow.addTube(
            [Math.cos(angA) * rA, Math.sin(angA) * rA, zText],
            [Math.cos(angB) * rB, Math.sin(angB) * rB, zText],
            0.0038,
            0.0038,
            6,
          );
        }
      }
    }
    drawTireText("MY LORD", Math.PI * 0.5, 1.05, false);
    drawTireText("SPECIAL GT3", -Math.PI * 0.5, 1.45, true);
  }

  // 9c. Disco de freno carbocerámico centrado en (0, 0, 0)
  const discR = 0.205;
  const discRings = [];
  for (const dz of [-0.016, 0.016]) {
    const ring = [];
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      ring.push([Math.cos(a) * discR, Math.sin(a) * discR, dz]);
    }
    discRings.push(ring);
  }
  wheelBrakeDisc.addLoft(discRings, true, true);
}

// 9d. 4 Pinzas de freno doradas estáticas en los 4 bujes (compensan RIDE_HEIGHT_DROP en Y)
for (const h of HUBS) {
  const calRings = [];
  const a0 = h.front ? Math.PI * 0.5 - 0.45 : -0.45;
  const a1 = h.front ? Math.PI * 0.5 + 0.45 : 0.45;
  for (let i = 0; i <= 6; i++) {
    const a = lerp(a0, a1, i / 6);
    const ca = Math.cos(a),
      sa = Math.sin(a);
    const rIn = 0.165,
      rOutC = 0.23;
    const zHalf = 0.04;
    const cy = h.y + 0.035;
    calRings.push([
      [h.x + ca * rIn, cy + sa * rIn, h.z - zHalf],
      [h.x + ca * rIn, cy + sa * rIn, h.z + zHalf],
      [h.x + ca * rOutC, cy + sa * rOutC, h.z + zHalf * 0.85],
      [h.x + ca * rOutC, cy + sa * rOutC, h.z - zHalf * 0.85],
    ]);
  }
  bodyCalipersGold.addLoft(calRings, true, true);
}

// ---- Empaquetado GLB 2.0 ----
const parts = [
  { name: "body_chassis", prim: bodyPearl, matIdx: 0 },
  { name: "body_livery_blue", prim: bodyBlue, matIdx: 1 },
  { name: "body_livery_gold", prim: bodyGold, matIdx: 2 },
  { name: "body_aero_carbon", prim: bodyCarbon, matIdx: 3 },
  { name: "glass_cabin", prim: glassCab, matIdx: 4 },
  { name: "body_headlights", prim: headlights, matIdx: 5 },
  { name: "body_taillights", prim: taillights, matIdx: 6 },
  { name: "wheel_tire", prim: wheelTire, matIdx: 7 },
  { name: "wheel_rim", prim: wheelRim, matIdx: 8 },
  { name: "wheel_brake_disc", prim: wheelBrakeDisc, matIdx: 9 },
  { name: "body_interior", prim: bodyInterior, matIdx: 10 },
  { name: "body_harnesses", prim: bodyHarnesses, matIdx: 11 },
  { name: "body_rollcage_metal", prim: bodyMetal, matIdx: 12 },
  { name: "body_calipers_gold", prim: bodyCalipersGold, matIdx: 13 },
  { name: "body_mirror_glass", prim: bodyMirrorGlass, matIdx: 14 },
  { name: "body_wheel_accents", prim: wheelAccentGold, matIdx: 15 },
  { name: "body_indicators", prim: bodyIndicators, matIdx: 16 },
  { name: "wheel_accent_red", prim: wheelAccentRed, matIdx: 17 },
  { name: "wheel_accent_blue", prim: wheelAccentBlue, matIdx: 18 },
  { name: "wheel_sidewall_yellow", prim: wheelSidewallYellow, matIdx: 19 },
];

const materials = JSON.parse(fs.readFileSync(new URL("./materials.json", import.meta.url), "utf8"));
  Object.assign(ctx, { parts, materials });
}
