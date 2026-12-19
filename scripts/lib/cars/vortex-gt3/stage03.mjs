import fs from "fs";
import path from "path";
import { PrimBuilder } from "../../glb/prim-builder.mjs";
import { clamp, lerp, smoothstep, evalCurve } from "../../glb/math.mjs";
import { exportCarGlb } from "../index.mjs";

export function stage03(ctx) {
  const { bodyPapaya, bodyCarbon, bodyTrimDark, glassCabin, glassHeadlight, headlights, taillights, interiorAlcantara, interiorSlate, interiorPapaya, bodyMetal, cockpitLeds, bodyCalipers, bodyMirrorGlass, wheelTire, wheelRim, wheelBrakeDisc, X_REAR, X_FRONT, WHEEL_R, RIDE_DROP, XF_HUB, XR_HUB, HUBS, HW_CURVE, hwAt, beltYAt, SIDE_TOP_TUMBLE, topEdgeZ, flankZAbs, hoodVentDepth, hoodSurfaceY, ROOF_X_FRONT, ROOF_X_REAR, roofYCenter, roofYEdge, roofZEdge, wheelArchCutY } = ctx;

// ============================================================================
// 6. RETROVISORES SOBRE BRAZOS LARGOS AERODINÁMICOS DE CARBONO (ESTILO 650S)
// ============================================================================
for (const side of [-1, 1]) {
  const zDoor = side * (topEdgeZ(0.66) - 0.02);
  const mx = 0.56,
    my = 0.915,
    mz = side * 0.995;
  bodyCarbon.addCurvedPipe(
    [
      [0.68, 0.805, zDoor],
      [0.62, 0.875, side * 0.90],
      [mx + 0.02, my - 0.01, mz - side * 0.04],
    ],
    0.014,
    0.011,
    8,
    1,
  );
  const podRings = [];
  for (const [zOff, ry, xf] of [
    [0.91, 0.022, 0.61],
    [0.95, 0.038, 0.64],
    [1.00, 0.041, 0.645],
    [1.05, 0.034, 0.625],
    [1.08, 0.016, 0.59],
  ]) {
    const z = side * zOff;
    const xb = 0.52;
    const xm = (xf + xb) * 0.5,
      hx = (xf - xb) * 0.5;
    const ring = [];
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      ring.push([xm + Math.cos(a) * hx, my + Math.sin(a) * ry, z]);
    }
    podRings.push(side > 0 ? ring : ring.slice().reverse());
  }
  bodyCarbon.addLoft(podRings, true, true);

  const zIn = side * 0.925,
    zOut = side * 1.06;
  const nrm = [-0.985, 0.0, -side * 0.17];
  if (side > 0) {
    bodyMirrorGlass.addQuad([0.522, my - 0.026, zIn], [0.510, my - 0.026, zOut], [0.510, my + 0.026, zOut], [0.522, my + 0.026, zIn], nrm);
  } else {
    bodyMirrorGlass.addQuad([0.510, my - 0.026, zOut], [0.522, my - 0.026, zIn], [0.522, my + 0.026, zIn], [0.510, my + 0.026, zOut], nrm);
  }
}

// ============================================================================
// 7. INTERIOR MONOCELL DE FIBRA DE CARBONO + ALCÁNTARA ANTRACITA + ACENTOS PAPAYA + CONSOLA VERTICAL IRIS
// ============================================================================
{
  const STEER_Z = -0.32; // Posición piloto McLaren ligeramente más centrada en la bañera MonoCell!

  // Bañera MonoCell de fibra de carbono vista (suelo, estribos altos laterales, mamparos delantero y trasero)
  bodyCarbon.addBox(-0.56, 1.02, 0.135, 0.162, -0.70, 0.70);
  bodyCarbon.addBox(0.92, 1.02, 0.15, 0.74, -0.68, 0.68);
  bodyCarbon.addBox(-0.58, -0.48, 0.15, 0.84, -0.66, 0.66);

  // Estribos altos de entrada del chasis monocasco de carbono + paneles interiores de puerta diedra
  for (const side of [-1, 1]) {
    const zA = Math.min(side * 0.65, side * 0.74);
    const zB = Math.max(side * 0.65, side * 0.74);
    bodyCarbon.addBox(-0.48, 0.88, 0.15, 0.34, zA, zB);
    interiorAlcantara.addBox(-0.46, 0.56, 0.34, 0.70, side * 0.69, side * 0.74);
    // Costura longitudinal Papaya en la puerta + correa tirador Papaya
    interiorPapaya.addTube([-0.40, 0.56, side * 0.685], [0.72, 0.58, side * 0.685], 0.004, 0.004, 6);
    interiorPapaya.addCurvedPipe(
      [
        [0.32, 0.55, side * 0.685],
        [0.30, 0.50, side * 0.655],
        [0.32, 0.53, side * 0.685],
      ],
      0.006,
      0.006,
      6,
      1,
    );

    // Guarnicionado interior curvado del pilar A
    const aTrim = [];
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      aTrim.push([
        lerp(0.90, ROOF_X_FRONT + 0.01, t),
        lerp(beltYAt(0.92) - 0.015, roofYEdge(ROOF_X_FRONT) - 0.018, t) + Math.sin(t * Math.PI) * 0.024,
        side * lerp(topEdgeZ(0.92) - 0.068, roofZEdge(ROOF_X_FRONT) - 0.026, t),
      ]);
    }
    interiorAlcantara.addCurvedPipe(aTrim, 0.012, 0.011, 8, 1);
  }

  // Salpicadero minimalista y bajo en Alcántara Antracita con nervio Papaya y toberas tipo turbina 650S
  {
    const dashGrid = [];
    for (let ix = 0; ix <= 6; ix++) {
      const u = ix / 6;
      const x = lerp(0.56, 0.94, u);
      const y = lerp(0.715, 0.790, u);
      const row = [];
      for (let iz = 0; iz <= 16; iz++) {
        const s = lerp(-1, 1, iz / 16);
        row.push([x, y + (1 - s * s) * 0.015, s * 0.68]);
      }
      dashGrid.push(row);
    }
    interiorAlcantara.addGrid(dashGrid, false);

    // Fina línea de costura Papaya recorriendo el frente del salpicadero
    const stitch = [];
    for (let iz = 0; iz <= 16; iz++) {
      const s = lerp(-1, 1, iz / 16);
      stitch.push([0.556, 0.715 + (1 - s * s) * 0.015, s * 0.67]);
    }
    interiorPapaya.addCurvedPipe(stitch, 0.0032, 0.0032, 6, 0);
    interiorSlate.addBox(0.57, 0.90, 0.54, 0.715, -0.67, 0.67);

    // Aireadores elípticos estilo turbina en los extremos y centro
    for (const vz of [-0.58, -0.06, 0.06, 0.58]) {
      bodyMetal.addTube([0.58, 0.675, vz], [0.552, 0.675, vz], 0.028, 0.026, 16);
      bodyTrimDark.addTube([0.575, 0.675, vz], [0.550, 0.675, vz], 0.022, 0.022, 14);
    }
  }

  // CONSOLA CENTRAL FLOTANTE VERTICAL ESTRECHA ("IRIS" 650S) EN FIBRA DE CARBONO + TÚNEL ESTRECHO
  {
    bodyCarbon.addBox(-0.48, 0.36, 0.16, 0.28, -0.085, 0.085);
    const irisBridge = [
      [
        [0.56, 0.69, -0.068],
        [0.56, 0.69, 0.068],
        [0.60, 0.63, 0.075],
        [0.60, 0.63, -0.075],
      ],
      [
        [0.24, 0.29, -0.062],
        [0.24, 0.29, 0.062],
        [0.30, 0.25, 0.072],
        [0.30, 0.25, -0.072],
      ],
    ];
    bodyCarbon.addLoft(irisBridge, true, true);

    // Pantalla/panel táctil vertical IRIS + selectores rotativos Active Dynamics (Normal / Sport / Track)
    cockpitLeds.addBox(0.45, 0.54, 0.53, 0.65, -0.048, 0.048);
    bodyTrimDark.addBox(0.446, 0.535, 0.538, 0.642, -0.042, 0.042);

    // Botón rojo Engine Start + 4 diales de chasis/motor en aluminio y naranja anodizado
    interiorPapaya.addTube([0.40, 0.485, 0.0], [0.388, 0.498, 0.0], 0.015, 0.015, 14);
    for (const [bx, by, bz] of [
      [0.35, 0.43, -0.034],
      [0.35, 0.43, 0.034],
      [0.29, 0.36, -0.034],
      [0.29, 0.36, 0.034],
    ]) {
      bodyMetal.addTube([bx, by, bz], [bx - 0.012, by + 0.014, bz], 0.011, 0.010, 12);
      cockpitLeds.addSphere(bx - 0.012, by + 0.014, bz, 0.005, 6, 8);
    }
  }

  // CUADRO DIGITAL COMPACTO MONTADO SOBRE LA COLUMNA DE DIRECCIÓN + VOLANTE GT3 F1 CARBONO
  // cockpitCam = [-0.08, 0.905, -0.32] -> volante en X=0.33 queda a 41 cm exactos con visión completa!
  {
    const dduX = 0.49;
    // Capilla compacta en carbono solidaria a la columna enmarcando por encima los 9 LEDs de cambio
    const cowlRings = [];
    for (const [cx, rZ, rY] of [
      [0.495, 0.148, 0.095],
      [0.56, 0.152, 0.098],
      [0.65, 0.134, 0.078],
    ]) {
      const outer = [],
        inner = [];
      for (let k = 0; k <= 10; k++) {
        const a = (k / 10) * Math.PI;
        outer.push([cx, 0.722 + Math.sin(a) * rY, STEER_Z + Math.cos(a) * rZ]);
        inner.push([cx, 0.722 + Math.sin(a) * (rY - 0.010), STEER_Z + Math.cos(a) * (rZ - 0.010)]);
      }
      cowlRings.push([...outer, ...inner.reverse()]);
    }
    bodyCarbon.addLoft(cowlRings, true, true);

    // Pantalla Bosch/McLaren DDU + barra de 9 LEDs de revoluciones
    bodyCarbon.addBox(dduX, dduX + 0.03, 0.658, 0.778, STEER_Z - 0.125, STEER_Z + 0.125);
    cockpitLeds.addBox(dduX - 0.004, dduX + 0.002, 0.670, 0.762, STEER_Z - 0.112, STEER_Z + 0.112);
    bodyTrimDark.addBox(dduX - 0.006, dduX - 0.001, 0.678, 0.754, STEER_Z - 0.104, STEER_Z + 0.104);
    cockpitLeds.addBox(dduX - 0.008, dduX - 0.003, 0.736, 0.748, STEER_Z - 0.085, STEER_Z + 0.055);
    interiorPapaya.addBox(dduX - 0.008, dduX - 0.003, 0.736, 0.748, STEER_Z + 0.058, STEER_Z + 0.092);

    for (let i = -4; i <= 4; i++) {
      const lz = STEER_Z + i * 0.018;
      const m = Math.abs(i) >= 3 ? taillights : Math.abs(i) >= 2 ? interiorPapaya : cockpitLeds;
      m.addSphere(dduX - 0.005, 0.770, lz, 0.0042, 6, 8);
    }

    // Volante GT3 estilo McLaren F1 en fibra de carbono (X = 0.33, Y = 0.675, Z = -0.32)
    const swX = 0.33,
      swY = 0.675,
      swZ = STEER_Z;
    bodyCarbon.addTube([0.55, 0.685, swZ], [swX + 0.03, swY, swZ], 0.030, 0.026, 12);
    interiorPapaya.addTube([swX + 0.036, swY, swZ], [swX + 0.014, swY, swZ], 0.025, 0.025, 12);

    // Cuerpo mariposa hexagonal 650S GT3 (derivado del volante del MP4-24 F1!)
    bodyCarbon.addBox(swX - 0.006, swX + 0.014, swY - 0.058, swY + 0.058, swZ - 0.115, swZ + 0.115);
    bodyCarbon.addTube([swX, swY + 0.076, swZ - 0.085], [swX, swY + 0.076, swZ + 0.085], 0.010, 0.010, 8);
    interiorPapaya.addTube([swX, swY + 0.076, swZ - 0.010], [swX, swY + 0.076, swZ + 0.010], 0.0115, 0.0115, 8);

    for (const side of [-1, 1]) {
      const grip = [
        [swX, swY + 0.076, swZ + side * 0.085],
        [swX - 0.004, swY + 0.045, swZ + side * 0.138],
        [swX - 0.006, swY, swZ + side * 0.144],
        [swX - 0.004, swY - 0.052, swZ + side * 0.132],
        [swX, swY - 0.070, swZ + side * 0.085],
      ];
      interiorAlcantara.addCurvedPipe(grip, 0.0175, 0.0175, 10, 2);
      // Leva basculante monopieza McLaren rocker-paddle en carbono/naranja
      bodyCarbon.addBox(swX + 0.020, swX + 0.028, swY - 0.042, swY + 0.058, swZ + side * 0.082, swZ + side * 0.126);
    }

    // 3 diales rotativos Papaya en el centro del volante + 6 botones luminosos
    for (const [dy, dz] of [
      [-0.016, -0.042],
      [-0.028, 0.0],
      [-0.016, 0.042],
    ]) {
      interiorPapaya.addTube([swX - 0.006, swY + dy, swZ + dz], [swX - 0.016, swY + dy, swZ + dz], 0.011, 0.010, 10);
    }
    for (const [dy, dz, mat] of [
      [0.036, -0.074, cockpitLeds],
      [0.010, -0.072, interiorPapaya],
      [-0.032, -0.074, taillights],
      [0.036, 0.074, cockpitLeds],
      [0.010, 0.072, interiorPapaya],
      [-0.032, 0.074, taillights],
    ]) {
      mat.addTube([swX - 0.006, swY + dy, swZ + dz], [swX - 0.013, swY + dy, swZ + dz], 0.0065, 0.0065, 8);
    }
  }

  // DOS BAQUETS FIA GT3 EN ALCÁNTARA ANTRACITA CON CARCASA DE CARBONO Y COSTURAS/ARNESES PAPAYA
  // Reposacabezas en X = -0.34 .. -0.25, detrás de cockpitCam [-0.08, 0.905, -0.32]!
  for (const sz of [-0.32, 0.32]) {
    const baseSlices = [
      [-0.26, 0.175, 0.220, 0.205, 0.088],
      [-0.12, 0.180, 0.228, 0.215, 0.095],
      [0.02, 0.192, 0.242, 0.210, 0.085],
      [0.16, 0.210, 0.256, 0.195, 0.055],
    ];
    const cushionRings = [];
    for (const [bx, by0, by1, bhw, bh] of baseSlices) {
      cushionRings.push([
        [bx, by1 + bh, sz - bhw],
        [bx, by1 + bh * 0.9, sz - bhw * 0.78],
        [bx, by1 + 0.006, sz - bhw * 0.48],
        [bx, by1, sz],
        [bx, by1 + 0.006, sz + bhw * 0.48],
        [bx, by1 + bh * 0.9, sz + bhw * 0.78],
        [bx, by1 + bh, sz + bhw],
        [bx, by0 + 0.015, sz + bhw * 0.92],
        [bx, by0 + 0.015, sz - bhw * 0.92],
      ]);
    }
    interiorAlcantara.addLoft(cushionRings, true, true);

    const backSlices = [
      [0.23, -0.20, 0.200, 0.075],
      [0.38, -0.24, 0.208, 0.088],
      [0.54, -0.28, 0.218, 0.096],
      [0.68, -0.31, 0.238, 0.102],
      [0.80, -0.33, 0.175, 0.065],
      [0.92, -0.35, 0.155, 0.088],
      [1.00, -0.36, 0.128, 0.050],
    ];
    const backRings = [],
      shellRings = [];
    for (const [by, bxc, bhw, bd] of backSlices) {
      backRings.push([
        [bxc + bd, by, sz - bhw],
        [bxc + bd * 0.86, by, sz - bhw * 0.78],
        [bxc + 0.015, by, sz - bhw * 0.46],
        [bxc + 0.008, by, sz],
        [bxc + 0.015, by, sz + bhw * 0.46],
        [bxc + bd * 0.86, by, sz + bhw * 0.78],
        [bxc + bd, by, sz + bhw],
        [bxc - 0.020, by, sz + bhw * 0.94],
        [bxc - 0.026, by, sz],
        [bxc - 0.020, by, sz - bhw * 0.94],
      ]);
      shellRings.push([
        [bxc + bd * 0.6, by, sz - bhw - 0.010],
        [bxc - 0.032, by, sz - bhw * 0.92],
        [bxc - 0.040, by, sz],
        [bxc - 0.032, by, sz + bhw * 0.92],
        [bxc + bd * 0.6, by, sz + bhw + 0.010],
      ]);
    }
    interiorAlcantara.addLoft(backRings, true, true);
    bodyCarbon.addLoft(shellRings, false, false);

    // Franjas centrales gris grafito + arneses FIA de 6 puntos en Naranja Papaya brillante
    for (let r = 0; r < 4; r++) {
      const ry = lerp(0.32, 0.64, r / 4);
      const rx = lerp(-0.22, -0.295, r / 4);
      interiorSlate.addBox(rx, rx + 0.022, ry, ry + 0.055, sz - 0.095, sz + 0.095);
    }
    for (const hz of [-0.068, 0.068]) {
      bodyMetal.addBox(-0.36, -0.305, 0.755, 0.798, sz + hz - 0.028, sz + hz + 0.028);
      interiorPapaya.addCurvedPipe(
        [
          [-0.42, 0.75, sz + hz],
          [-0.32, 0.775, sz + hz],
          [-0.24, 0.56, sz + hz * 0.9],
          [-0.14, 0.36, sz + hz * 0.65],
          [-0.04, 0.255, sz + hz * 0.3],
        ],
        0.014,
        0.014,
        6,
        1,
      );
    }
    interiorPapaya.addTube([-0.06, 0.248, sz - 0.16], [-0.03, 0.255, sz + 0.16], 0.013, 0.013, 6);
    bodyMetal.addTube([-0.045, 0.252, sz], [-0.03, 0.265, sz], 0.022, 0.022, 12);
  }

  // Pedalera CNC de aluminio + extintor de aluminio en hueco del copiloto
  for (const [pz, hp] of [
    [-0.42, 0.30],
    [-0.32, 0.31],
    [-0.22, 0.34],
  ]) {
    bodyMetal.addTube([0.86, 0.19, pz], [0.81, hp, pz], 0.008, 0.007, 8);
    bodyMetal.addBox(0.795, 0.815, hp - 0.042, hp + 0.032, pz - 0.024, pz + 0.024);
  }
  bodyMetal.addTube([0.42, 0.205, 0.32], [0.68, 0.205, 0.32], 0.044, 0.044, 16);
  interiorPapaya.addTube([0.68, 0.205, 0.32], [0.72, 0.205, 0.32], 0.018, 0.015, 10);

  // Retrovisor interior + Jaula FIA negra satinada ceñida a los pilares
  bodyTrimDark.addTube([0.50, 1.155, 0.0], [0.52, 1.110, 0.0], 0.006, 0.006, 6);
  bodyTrimDark.addBox(0.505, 0.525, 1.082, 1.118, -0.088, 0.088);
  bodyMirrorGlass.addQuad([0.503, 1.086, -0.082], [0.503, 1.086, 0.082], [0.503, 1.114, 0.082], [0.503, 1.114, -0.082], [-1, 0, 0]);

  {
    const rcR = 0.0165;
    for (const side of [-1, 1]) {
      bodyTrimDark.addTube([-0.38, 0.20, side * 0.60], [-0.38, 1.125, side * 0.48], rcR, rcR, 10);
      bodyTrimDark.addTube([-0.38, 1.125, side * 0.48], [0.46, 1.142, side * 0.50], rcR * 0.9, rcR * 0.9, 10);
      const cageA = [];
      for (let i = 0; i <= 8; i++) {
        const t = i / 8;
        cageA.push([
          lerp(0.46, 0.89, t),
          lerp(1.142, 0.77, t) + Math.sin(t * Math.PI) * 0.022,
          side * lerp(0.50, topEdgeZ(0.92) - 0.082, t),
        ]);
      }
      bodyTrimDark.addCurvedPipe(cageA, rcR * 0.9, rcR * 0.9, 10, 1);
    }
    bodyTrimDark.addTube([-0.38, 1.125, -0.48], [-0.38, 1.125, 0.48], rcR, rcR, 10);
    bodyTrimDark.addTube([-0.38, 0.75, -0.54], [-0.38, 0.75, 0.54], rcR * 0.95, rcR * 0.95, 10);
    bodyTrimDark.addTube([-0.38, 1.11, -0.46], [-0.38, 0.25, 0.56], rcR * 0.82, rcR * 0.82, 8);
    bodyTrimDark.addTube([-0.38, 1.11, 0.46], [-0.38, 0.25, -0.56], rcR * 0.82, rcR * 0.82, 8);
  }
}
}
