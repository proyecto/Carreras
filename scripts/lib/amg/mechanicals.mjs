"use strict";
/**
 * Mecánica visible y tren de rodaje:
 *  - Motor V8 6.2L atmosférico en posición delantera-central (visible bajo el extractor de capó)
 *    con caja de admisión de carbono, 8 trompetas/colectores, colectores de escape en titanio y barra de torretas.
 *  - Depósito de combustible FIA FT3 en carbono y torretas traseras visibles bajo la luneta fastback.
 *  - 4 pinzas de freno monobloque de 6 pistones fijas al chasis en cada buje.
 */
import { lerp } from "./core.mjs";
import { RIDE_DROP, WHEEL_R } from "./spec.mjs";

export function buildMechanicals({ S, V, B }) {
  const { carbon, metal, exhaust, caliper, chrome } = B;

  // =========================================================================
  // 1. MOTOR V8 6.2L ATMOSFÉRICO DELANTERO-CENTRAL (x = 0.72 .. 1.48)
  // =========================================================================
  // Bloque motor V8 y bancadas en V a 90°
  metal.addBox(0.76, 1.44, 0.24, 0.52, -0.22, 0.22);
  for (const side of [-1, 1]) {
    // Culatas y tapas de válvulas
    metal.addBevelBox(0.78, 1.42, 0.46, 0.62, side * 0.14, side * 0.34, 0.02);
    // 4 colectores de admisión / escape por bancada
    for (let k = 0; k < 4; k++) {
      const cx = lerp(0.84, 1.34, k / 3);
      exhaust.addCurvedPipe(
        [
          [cx, 0.52, side * 0.32],
          [cx - 0.06, 0.42, side * 0.42],
          [cx - 0.12, 0.22, side * 0.46],
        ],
        0.020,
        0.020,
        8,
        1,
      );
    }
  }
  // Gran plenum / caja de admisión en fibra de carbono sobre el V8 + placa plateada
  carbon.addBevelBox(0.82, 1.46, 0.58, 0.71, -0.24, 0.24, 0.028);
  chrome.addBox(0.96, 1.32, 0.708, 0.718, -0.075, 0.075);
  // Barra de torretas delantera en aluminio CNC
  metal.addTube([1.36, 0.70, -0.58], [1.36, 0.74, 0], 0.016, 0.016, 8);
  metal.addTube([1.36, 0.74, 0], [1.36, 0.70, 0.58], 0.016, 0.016, 8);

  // =========================================================================
  // 2. ZONA TRASERA BAJO LA LUNETA: DEPÓSITO FIA FT3 EN CARBONO + TRANSAXLE
  // =========================================================================
  carbon.addBevelBox(-1.46, -1.10, 0.26, 0.68, -0.46, 0.46, 0.03);
  metal.addBox(-1.38, -1.16, 0.68, 0.71, -0.18, 0.18);
  // Conductos de llenado rápido hacia las aletas traseras
  for (const side of [-1, 1]) {
    exhaust.addTube([-1.28, 0.64, side * 0.24], [-1.32, 0.90, side * 0.70], 0.024, 0.022, 10);
  }

  // =========================================================================
  // 3. 4 PINZAS DE FRENO MONOBLOQUE DE 6 PISTONES (fijas a la mangueta)
  // =========================================================================
  const hubs = [
    { x: V.xHubF, y: WHEEL_R, z: -V.zHubF, front: true },
    { x: V.xHubF, y: WHEEL_R, z: V.zHubF, front: true },
    { x: V.xHubR, y: WHEEL_R, z: -V.zHubR, front: false },
    { x: V.xHubR, y: WHEEL_R, z: V.zHubR, front: false },
  ];
  for (const h of hubs) {
    const rings = [];
    const a0 = h.front ? Math.PI - 0.46 : -0.46;
    const a1 = h.front ? Math.PI + 0.46 : 0.46;
    const cy = h.y + RIDE_DROP;
    for (let i = 0; i <= 7; i++) {
      const a = lerp(a0, a1, i / 7);
      const ca = Math.cos(a),
        sa = Math.sin(a);
      rings.push([
        [h.x + ca * 0.156, cy + sa * 0.156, h.z - 0.042],
        [h.x + ca * 0.156, cy + sa * 0.156, h.z + 0.042],
        [h.x + ca * 0.224, cy + sa * 0.224, h.z + 0.036],
        [h.x + ca * 0.224, cy + sa * 0.224, h.z - 0.036],
      ]);
    }
    caliper.addLoft(rings, true, true);
  }
}
