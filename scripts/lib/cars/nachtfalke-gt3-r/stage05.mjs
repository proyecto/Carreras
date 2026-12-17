import fs from "fs";
import path from "path";
import { PrimBuilder } from "../../glb/prim-builder.mjs";
import { clamp, lerp, smoothstep, evalCurve } from "../../glb/math.mjs";
import { exportCarGlb } from "../index.mjs";

export function stage05(ctx) {
  const { bodyBlack, bodyCarbon, bodyTrimDark, glassCabin, glassHeadlight, headlights, taillights, interiorBeige, interiorCream, interiorMocha, bodyMetal, cockpitLeds, bodyGold, bodyMirrorGlass, wheelTire, wheelRim, wheelBrakeDisc, X_REAR, X_FRONT, WHEEL_R, RIDE_DROP, XF_HUB, XR_HUB, HUBS, HW_CURVE, hwAt, beltYAt, SIDE_TOP_TUMBLE, topEdgeZ, flankZAbs, hoodNostrilDepth, hoodSurfaceY, ROOF_X_FRONT, ROOF_X_REAR, roofYCenter, roofYEdge, roofZEdge, wheelArchCutY } = ctx;

// ============================================================================
// 8. VANO MOTOR TRASERO FLAT-6 4.2L ATMOSFÉRICO (VISIBLE BAJO LA LUNETA FASTBACK)
// ============================================================================
{
  // Cuna trasera y cerramientos laterales en carbono tapando las ruedas desde la luneta
  bodyCarbon.addBox(-1.66, -0.64, 0.24, 0.62, -0.48, 0.48);
  for (const side of [-1, 1]) {
    bodyCarbon.addBox(-1.62, -0.64, 0.24, 0.86, side * 0.47, side * 0.55);
    // Bancadas horizontales opuestas Boxer-6 en aluminio en la parte baja
    bodyMetal.addBox(-1.54, -0.92, 0.40, 0.58, side * 0.18, side * 0.44);
  }

  // Gran caja de resonancia / plenum de admisión central en fibra de carbono del Flat-6 GT3 R
  const plenumRings = [
    [
      [-1.52, 0.64, -0.22],
      [-1.52, 0.78, -0.18],
      [-1.52, 0.81, 0.0],
      [-1.52, 0.78, 0.18],
      [-1.52, 0.64, 0.22],
    ],
    [
      [-0.86, 0.66, -0.25],
      [-0.86, 0.82, -0.20],
      [-0.86, 0.85, 0.0],
      [-0.86, 0.82, 0.20],
      [-0.86, 0.66, 0.25],
    ],
  ];
  bodyCarbon.addLoft(plenumRings, true, true);

  // Placa central superior en titanio/oro champán sobre el plenum + 6 trompetas de admisión (3 por lado)
  bodyMetal.addBox(-1.42, -0.96, 0.82, 0.858, -0.085, 0.085);
  for (const side of [-1, 1]) {
    for (const rx of [-1.42, -1.20, -0.98]) {
      bodyMetal.addCurvedPipe(
        [
          [rx, 0.76, side * 0.19],
          [rx, 0.71, side * 0.33],
          [rx, 0.57, side * 0.36],
        ],
        0.026,
        0.024,
        10,
        1,
      );
      // Abrazadera dorada anodizada en cada conducto de admisión
      bodyGold.addTube(
        [rx, 0.742, side * 0.22],
        [rx, 0.728, side * 0.26],
        0.029,
        0.029,
        10,
      );
    }
    // Cruceta estructural de refuerzo en X de titanio sobre el vano trasero
    bodyMetal.addTube(
      [-0.68, 0.90, side * 0.44],
      [-1.54, 0.83, -side * 0.44],
      0.014,
      0.014,
      8,
    );
  }

  // Depósito cilíndrico de aluminio de cárter seco delante del bloque Boxer + tapón dorado
  bodyMetal.addTube([-0.76, 0.62, -0.24], [-0.76, 0.86, -0.24], 0.075, 0.075, 18);
  bodyGold.addTube([-0.76, 0.86, -0.24], [-0.76, 0.888, -0.24], 0.024, 0.022, 12);
}

// ============================================================================
// 9. RUEDAS SLICK LIMPIAS (0 LOGOS), LLANTAS FORJADAS CENTER-LOCK 992 GT3 R (10 BRAZOS EN Y) Y FRENOS PCCB
// ============================================================================
{
  const rTire = WHEEL_R; // 0.345 m
  const rRim = 0.244; // Llanta 18" GT3 de competición con perfil slick generoso
  const halfW = 0.162; // 324 mm de ancho slick GT3
  const N_RAD = 36;

  // Neumático slick 100% limpio con hombros redondeados realistas (cero letras ni marcas)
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

  // Garganta escalonada de llanta forjada + aro exterior pulido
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

  // Cubo central + tuerca monotuerca (Center-Lock) Porsche Motorsport
  wheelRim.addTube([0, 0, -0.082], [0, 0, 0.082], 0.068, 0.068, 20);
  wheelRim.addTube([0, 0, -0.112], [0, 0, 0.112], 0.036, 0.036, 6);

  // 5 radios dobles en Y (10 puntas finas cóncavas típicas del 992 GT3 R, simétricas en ±Z para izq/der)
  for (const faceSign of [-1, 1]) {
    const zHub = faceSign * 0.064;
    const zFork = faceSign * 0.092;
    const zLip = faceSign * (halfW * 0.76);
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      const ca = Math.cos(a),
        sa = Math.sin(a);
      // Tronco radial desde el centro cóncavo
      wheelRim.addTube(
        [ca * 0.056, sa * 0.056, zHub],
        [ca * 0.118, sa * 0.118, zFork],
        0.0135,
        0.0115,
        8,
      );
      // Bifurcación en Y abierta hasta el aro de 18"
      for (const da of [-0.265, 0.265]) {
        const ab = a + da;
        wheelRim.addTube(
          [ca * 0.114, sa * 0.114, zFork],
          [Math.cos(ab) * (rRim - 0.014), Math.sin(ab) * (rRim - 0.014), zLip],
          0.0102,
          0.0085,
          8,
        );
      }
    }
  }

  // Disco carbocerámico ventilado PCCB de 390 mm + campana central mecanizada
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

// 4 Pinzas de freno monobloque de 6 pistones en Oro Champán PCCB (fijas al chasis en cada buje)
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
  bodyGold.addLoft(calRings, true, true);
}

// ============================================================================
// EMPAQUETADO BINARIO GLB 2.0
// ============================================================================
const parts = [
  { name: "body_chassis", prim: bodyBlack, matIdx: 0 },
  { name: "body_aero_carbon", prim: bodyCarbon, matIdx: 1 },
  { name: "body_trim_dark", prim: bodyTrimDark, matIdx: 2 },
  { name: "glass_cabin", prim: glassCabin, matIdx: 3 },
  { name: "glass_headlight_lenses", prim: glassHeadlight, matIdx: 4 },
  { name: "body_headlights", prim: headlights, matIdx: 5 },
  { name: "body_taillights", prim: taillights, matIdx: 6 },
  { name: "body_interior_beige", prim: interiorBeige, matIdx: 7 },
  { name: "body_interior_cream", prim: interiorCream, matIdx: 8 },
  { name: "body_interior_mocha", prim: interiorMocha, matIdx: 9 },
  { name: "body_metal_parts", prim: bodyMetal, matIdx: 10 },
  { name: "body_cockpit_leds", prim: cockpitLeds, matIdx: 11 },
  { name: "body_calipers_gold", prim: bodyGold, matIdx: 12 },
  { name: "body_mirror_glass", prim: bodyMirrorGlass, matIdx: 13 },
  { name: "wheel_tire", prim: wheelTire, matIdx: 14 },
  { name: "wheel_rim", prim: wheelRim, matIdx: 15 },
  { name: "wheel_brake_disc", prim: wheelBrakeDisc, matIdx: 16 },
];

const materials = JSON.parse(fs.readFileSync(new URL("./materials.json", import.meta.url), "utf8"));
  Object.assign(ctx, { parts, materials });
}
