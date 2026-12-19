import fs from "fs";
import path from "path";
import { PrimBuilder } from "../../glb/prim-builder.mjs";
import { clamp, lerp, smoothstep, evalCurve } from "../../glb/math.mjs";
import { exportCarGlb } from "../index.mjs";

export function stage03(ctx) {
  const { bodyBlue, bodyCarbon, bodyTrimDark, glassCabin, glassHeadlight, headlights, taillights, interiorPorcelain, interiorSlate, interiorPapaya, bodyMetal, cockpitLeds, bodyCalipers, bodyMirrorGlass, wheelTire, wheelRim, wheelBrakeDisc, X_REAR, X_FRONT, WHEEL_R, RIDE_DROP, XF_HUB, XR_HUB, HUBS, HW_CURVE, hwAt, beltYAt, SIDE_TOP_TUMBLE, topEdgeZ, flankZAbs, hoodSculptDepth, hoodSurfaceY, ROOF_X_FRONT, ROOF_X_REAR, roofYCenter, roofYEdge, roofZEdge, wheelArchCutY } = ctx;

// ============================================================================
// 6. RETROVISORES FLOTANTES DE DOBLE BRAZO FINO 720S (VISIBLES DESDE COCKPIT)
// ============================================================================
for (const side of [-1, 1]) {
  const zDoor = side * (topEdgeZ(0.70) - 0.02);
  const mx = 0.60,
    my = 0.915,
    mz = side * 0.995;
  bodyCarbon.addCurvedPipe(
    [
      [0.72, 0.798, zDoor],
      [0.65, 0.875, side * 0.90],
      [mx + 0.02, my - 0.01, mz - side * 0.04],
    ],
    0.013,
    0.010,
    8,
    1,
  );
  const podRings = [];
  for (const [zOff, ry, xf] of [
    [0.91, 0.020, 0.65],
    [0.95, 0.036, 0.68],
    [1.00, 0.039, 0.685],
    [1.05, 0.032, 0.665],
    [1.08, 0.015, 0.63],
  ]) {
    const z = side * zOff,
      xb = 0.56;
    const xm = (xf + xb) * 0.5,
      hx = (xf - xb) * 0.5;
    const ring = [];
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      ring.push([xm + Math.cos(a) * hx, my + Math.sin(a) * ry, z]);
    }
    podRings.push(side > 0 ? ring : ring.slice().reverse());
  }
  bodyBlue.addLoft(podRings, true, true);

  const zIn = side * 0.925,
    zOut = side * 1.06;
  const nrm = [-0.985, 0.0, -side * 0.17];
  if (side > 0) {
    bodyMirrorGlass.addQuad([0.562, my - 0.025, zIn], [0.550, my - 0.025, zOut], [0.550, my + 0.025, zOut], [0.562, my + 0.025, zIn], nrm);
  } else {
    bodyMirrorGlass.addQuad([0.550, my - 0.025, zOut], [0.562, my - 0.025, zIn], [0.562, my + 0.025, zIn], [0.550, my + 0.025, zOut], nrm);
  }
}

// ============================================================================
// 7. INTERIOR MONOCAGE II BICOLOR (CUERO PORCELAIN CREAM + ALCÁNTARA SLATE + CARBONO + ARNESES PAPAYA)
// ============================================================================
{
  const STEER_Z = -0.30; // Habitáculo lágrima Monocage II con asientos más centrados

  // Bañera de carbono Monocage II
  bodyCarbon.addBox(-0.52, 1.06, 0.135, 0.162, -0.68, 0.68);
  bodyCarbon.addBox(0.96, 1.06, 0.15, 0.74, -0.66, 0.66);
  // Mamparo trasero bajo en Cuero Porcelain Cream para permitir visión 360° por los flying buttresses!
  interiorPorcelain.addBox(-0.54, -0.45, 0.15, 0.78, -0.58, 0.58);

  for (const side of [-1, 1]) {
    const zA = Math.min(side * 0.63, side * 0.72),
      zB = Math.max(side * 0.63, side * 0.72);
    bodyCarbon.addBox(-0.44, 0.92, 0.15, 0.33, zA, zB);
    // Panel interior de puerta diedra en Cuero Porcelain Cream con lomo superior Slate antirreflejos
    interiorPorcelain.addBox(-0.42, 0.59, 0.33, 0.66, side * 0.67, side * 0.72);
    interiorSlate.addBox(-0.42, 0.59, 0.66, 0.71, side * 0.67, side * 0.72);
    interiorPapaya.addCurvedPipe(
      [
        [0.36, 0.54, side * 0.665],
        [0.34, 0.49, side * 0.635],
        [0.36, 0.52, side * 0.665],
      ],
      0.006,
      0.006,
      6,
      1,
    );

    const aTrim = [];
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      aTrim.push([
        lerp(0.94, ROOF_X_FRONT + 0.01, t),
        lerp(beltYAt(0.96) - 0.015, roofYEdge(ROOF_X_FRONT) - 0.018, t) + Math.sin(t * Math.PI) * 0.025,
        side * lerp(topEdgeZ(0.96) - 0.066, roofZEdge(ROOF_X_FRONT) - 0.025, t),
      ]);
    }
    interiorSlate.addCurvedPipe(aTrim, 0.011, 0.010, 8, 1);
  }

  // Salpicadero envolvente 720S (cubierta superior Slate Alcantara + faldón inferior en Cuero Porcelain Cream)
  {
    const dashGrid = [];
    for (let ix = 0; ix <= 6; ix++) {
      const u = ix / 6;
      const x = lerp(0.60, 0.98, u);
      const y = lerp(0.715, 0.788, u);
      const row = [];
      for (let iz = 0; iz <= 16; iz++) {
        const s = lerp(-1, 1, iz / 16);
        row.push([x, y + (1 - s * s) * 0.016, s * 0.65]);
      }
      dashGrid.push(row);
    }
    interiorSlate.addGrid(dashGrid, false);
    interiorPorcelain.addBox(0.61, 0.94, 0.54, 0.714, -0.64, 0.64);
    bodyMetal.addBox(0.596, 0.62, 0.704, 0.716, -0.64, 0.64);
  }

  // Consola central asimétrica 720S GT3 inclinada y orientada ligeramente hacia el piloto + túnel en Porcelain Cream
  {
    interiorPorcelain.addBox(-0.44, 0.36, 0.16, 0.28, -0.095, 0.095);
    const console720 = [
      [
        [0.60, 0.68, -0.085],
        [0.61, 0.68, 0.065],
        [0.65, 0.60, 0.075],
        [0.64, 0.60, -0.095],
      ],
      [
        [0.24, 0.29, -0.075],
        [0.25, 0.29, 0.065],
        [0.30, 0.25, 0.075],
        [0.29, 0.25, -0.085],
      ],
    ];
    bodyCarbon.addLoft(console720, true, true);

    cockpitLeds.addBox(0.48, 0.58, 0.52, 0.64, -0.060, 0.040);
    bodyTrimDark.addBox(0.476, 0.575, 0.528, 0.632, -0.054, 0.034);
    interiorPapaya.addTube([0.42, 0.46, -0.01], [0.408, 0.474, -0.01], 0.015, 0.015, 14);
    for (const [bx, by, bz] of [
      [0.37, 0.41, -0.042],
      [0.37, 0.41, 0.022],
      [0.31, 0.35, -0.042],
      [0.31, 0.35, 0.022],
    ]) {
      bodyMetal.addTube([bx, by, bz], [bx - 0.012, by + 0.014, bz], 0.011, 0.010, 12);
      cockpitLeds.addSphere(bx - 0.012, by + 0.014, bz, 0.005, 6, 8);
    }
  }

  // PANTALLA PLEGABLE "FOLDING DRIVER DISPLAY" 720S GT3 + VOLANTE HEXAGONAL ABIERTO F1/GT3 (cockpitCam = [0.10, 0.905, -0.30])
  {
    const dduX = 0.53;
    // Marco flotante ultra-plano estilo McLaren Folding Display (sin visera abultada, visión máxima del vértice!)
    bodyCarbon.addBox(dduX, dduX + 0.026, 0.665, 0.785, STEER_Z - 0.145, STEER_Z + 0.145);
    bodyMetal.addBox(dduX - 0.002, dduX + 0.028, 0.784, 0.794, STEER_Z - 0.145, STEER_Z + 0.145);
    cockpitLeds.addBox(dduX - 0.004, dduX + 0.002, 0.676, 0.768, STEER_Z - 0.132, STEER_Z + 0.132);
    bodyTrimDark.addBox(dduX - 0.006, dduX - 0.001, 0.684, 0.760, STEER_Z - 0.124, STEER_Z + 0.124);
    cockpitLeds.addBox(dduX - 0.008, dduX - 0.003, 0.736, 0.748, STEER_Z - 0.105, STEER_Z + 0.065);
    interiorPapaya.addBox(dduX - 0.008, dduX - 0.003, 0.736, 0.748, STEER_Z + 0.068, STEER_Z + 0.110);

    for (let i = -4; i <= 4; i++) {
      const lz = STEER_Z + i * 0.020;
      const m = Math.abs(i) >= 3 ? taillights : Math.abs(i) >= 2 ? interiorPapaya : cockpitLeds;
      m.addSphere(dduX - 0.005, 0.776, lz, 0.0042, 6, 8);
    }

    // Volante mariposa abierto arriba (open-top F1 yoke del 720S GT3!) en carbono con puños Porcelain Cream
    const swX = 0.36,
      swY = 0.685,
      swZ = STEER_Z;
    bodyCarbon.addTube([0.59, 0.695, swZ], [swX + 0.03, swY, swZ], 0.030, 0.026, 12);
    interiorPapaya.addTube([swX + 0.036, swY, swZ], [swX + 0.014, swY, swZ], 0.025, 0.025, 12);

    bodyCarbon.addBox(swX - 0.006, swX + 0.014, swY - 0.056, swY + 0.048, swZ - 0.120, swZ + 0.120);
    bodyCarbon.addTube([swX, swY - 0.068, swZ - 0.092], [swX, swY - 0.068, swZ + 0.092], 0.010, 0.010, 8);

    for (const side of [-1, 1]) {
      // Cuernos abiertos estilo yoke F1 / 720S GT3 (no cierran por arriba, dejan 100% libre el Folding Display!)
      const hornGrip = [
        [swX - 0.003, swY + 0.072, swZ + side * 0.126],
        [swX - 0.005, swY + 0.035, swZ + side * 0.146],
        [swX - 0.006, swY - 0.010, swZ + side * 0.148],
        [swX - 0.004, swY - 0.052, swZ + side * 0.136],
        [swX, swY - 0.068, swZ + side * 0.092],
      ];
      interiorPorcelain.addCurvedPipe(hornGrip, 0.0175, 0.0175, 10, 2);
      bodyCarbon.addBox(swX + 0.020, swX + 0.028, swY - 0.042, swY + 0.052, swZ + side * 0.084, swZ + side * 0.128);
    }

    for (const [dy, dz, mat] of [
      [-0.012, -0.046, interiorPapaya],
      [-0.024, 0.0, cockpitLeds],
      [-0.012, 0.046, interiorPapaya],
    ]) {
      mat.addTube([swX - 0.006, swY + dy, swZ + dz], [swX - 0.016, swY + dy, swZ + dz], 0.011, 0.010, 10);
    }
    for (const [dy, dz, mat] of [
      [0.028, -0.082, cockpitLeds],
      [0.002, -0.080, interiorPapaya],
      [-0.028, -0.082, taillights],
      [0.028, 0.082, cockpitLeds],
      [0.002, 0.080, interiorPapaya],
      [-0.028, 0.082, taillights],
    ]) {
      mat.addTube([swX - 0.006, swY + dy, swZ + dz], [swX - 0.013, swY + dy, swZ + dz], 0.0062, 0.0062, 8);
    }
  }

  // DOS BAQUETS FIA GT3 BICOLOR EN CUERO PORCELAIN CREAM + CENTRO ALCÁNTARA SLATE + CARCASA CARBONO + ARNESES PAPAYA
  for (const sz of [-0.30, 0.30]) {
    const baseSlices = [
      [-0.22, 0.175, 0.220, 0.198, 0.088],
      [-0.08, 0.180, 0.228, 0.208, 0.095],
      [0.06, 0.192, 0.242, 0.204, 0.085],
      [0.20, 0.210, 0.256, 0.188, 0.052],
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
    interiorPorcelain.addLoft(cushionRings, true, true);

    const backSlices = [
      [0.23, -0.16, 0.195, 0.075],
      [0.38, -0.20, 0.204, 0.088],
      [0.54, -0.24, 0.214, 0.095],
      [0.68, -0.27, 0.232, 0.100],
      [0.80, -0.29, 0.170, 0.064],
      [0.92, -0.31, 0.150, 0.086],
      [1.01, -0.32, 0.124, 0.048],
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
    interiorPorcelain.addLoft(backRings, true, true);
    bodyCarbon.addLoft(shellRings, false, false);

    for (let r = 0; r < 4; r++) {
      const ry = lerp(0.32, 0.64, r / 4);
      const rx = lerp(-0.18, -0.255, r / 4);
      interiorSlate.addBox(rx, rx + 0.022, ry, ry + 0.055, sz - 0.092, sz + 0.092);
    }
    for (const hz of [-0.066, 0.066]) {
      bodyMetal.addBox(-0.32, -0.265, 0.76, 0.802, sz + hz - 0.028, sz + hz + 0.028);
      interiorPapaya.addCurvedPipe(
        [
          [-0.38, 0.755, sz + hz],
          [-0.28, 0.78, sz + hz],
          [-0.20, 0.56, sz + hz * 0.9],
          [-0.10, 0.36, sz + hz * 0.65],
          [0.0, 0.255, sz + hz * 0.3],
        ],
        0.014,
        0.014,
        6,
        1,
      );
    }
    interiorPapaya.addTube([-0.02, 0.248, sz - 0.155], [0.01, 0.255, sz + 0.155], 0.013, 0.013, 6);
    bodyMetal.addTube([-0.005, 0.252, sz], [0.01, 0.265, sz], 0.022, 0.022, 12);
  }

  // Pedalera CNC + extintor + retrovisor interior + jaula Monocage II
  for (const [pz, hp] of [
    [-0.40, 0.30],
    [-0.30, 0.31],
    [-0.20, 0.34],
  ]) {
    bodyMetal.addTube([0.90, 0.19, pz], [0.85, hp, pz], 0.008, 0.007, 8);
    bodyMetal.addBox(0.835, 0.855, hp - 0.042, hp + 0.032, pz - 0.024, pz + 0.024);
  }
  bodyMetal.addTube([0.46, 0.205, 0.30], [0.72, 0.205, 0.30], 0.044, 0.044, 16);
  interiorPapaya.addTube([0.72, 0.205, 0.30], [0.76, 0.205, 0.30], 0.018, 0.015, 10);

  bodyTrimDark.addTube([0.54, 1.175, 0.0], [0.56, 1.130, 0.0], 0.006, 0.006, 6);
  bodyTrimDark.addBox(0.545, 0.565, 1.102, 1.138, -0.085, 0.085);
  bodyMirrorGlass.addQuad([0.543, 1.106, -0.080], [0.543, 1.106, 0.080], [0.543, 1.134, 0.080], [0.543, 1.134, -0.080], [-1, 0, 0]);

  {
    const rcR = 0.016;
    for (const side of [-1, 1]) {
      bodyTrimDark.addTube([-0.34, 0.20, side * 0.56], [-0.34, 1.145, side * 0.44], rcR, rcR, 10);
      bodyTrimDark.addTube([-0.34, 1.145, side * 0.44], [0.50, 1.162, side * 0.48], rcR * 0.9, rcR * 0.9, 10);
      const cageA = [];
      for (let i = 0; i <= 8; i++) {
        const t = i / 8;
        cageA.push([
          lerp(0.50, 0.93, t),
          lerp(1.162, 0.77, t) + Math.sin(t * Math.PI) * 0.024,
          side * lerp(0.48, topEdgeZ(0.96) - 0.080, t),
        ]);
      }
      bodyTrimDark.addCurvedPipe(cageA, rcR * 0.9, rcR * 0.9, 10, 1);
    }
    bodyTrimDark.addTube([-0.34, 1.145, -0.44], [-0.34, 1.145, 0.44], rcR, rcR, 10);
    bodyTrimDark.addTube([-0.34, 0.755, -0.50], [-0.34, 0.755, 0.50], rcR * 0.95, rcR * 0.95, 10);
    bodyTrimDark.addTube([-0.34, 1.13, -0.42], [-0.34, 0.25, 0.52], rcR * 0.82, rcR * 0.82, 8);
    bodyTrimDark.addTube([-0.34, 1.13, 0.42], [-0.34, 0.25, -0.52], rcR * 0.82, rcR * 0.82, 8);
  }
}

// ============================================================================
// 8. VANO MOTOR ULTRA-BAJO M840T V8 4.0L BITURBO CON DOBLE CHARGECOOLER DE ALUMINIO
// ============================================================================
{
  bodyCarbon.addBox(-1.62, -0.46, 0.22, 0.56, -0.44, 0.44);
  for (const side of [-1, 1]) {
    bodyCarbon.addBox(-1.62, -0.46, 0.22, 0.79, side * 0.43, side * 0.50);
    // Dos grandes chargecoolers aire-agua en aluminio mecanizado del M840T
    bodyMetal.addBox(-1.46, -0.74, 0.62, 0.73, side * 0.11, side * 0.30);
    bodyMetal.addCurvedPipe(
      [
        [-1.44, 0.71, side * 0.20],
        [-1.62, 0.70, side * 0.22],
        [-1.88, 0.665, side * 0.195],
      ],
      0.026,
      0.032,
      10,
      1,
    );
    bodyMetal.addTube([-0.50, 0.81, side * 0.38], [-1.52, 0.75, side * 0.08], 0.013, 0.013, 8);
  }
  // Placa central del plenum M840T en carbono y Naranja Papaya
  bodyCarbon.addBox(-1.40, -0.78, 0.71, 0.755, -0.10, 0.10);
  interiorPapaya.addBox(-1.32, -0.86, 0.745, 0.762, -0.045, 0.045);
}
}
