"use strict";
/**
 * Rueda GT3 completa centrada en [0, 0, 0] (el motor la instancia en los 4 bujes):
 *  - Neumático slick limpio de 18" (sin textos ni marcas)
 *  - Llanta forjada monotuerca (10 radios dobles en GT3, 12 radios en Y aligerados en Evo)
 *  - Aro exterior mecanizado + tuerca central monotuerca anodizada + disco ventilado de 390 mm
 */
import { WHEEL_R } from "./spec.mjs";

export function buildWheels({ V, B }) {
  const { tire, rim, rimLip, hubNut, disc } = B;

  const rTire = WHEEL_R; // 0.348 m
  const rRim = 0.246;
  const halfW = 0.164; // 328 mm slick GT3
  const N_RAD = 36;

  // 1. Neumático slick limpio con perfil redondeado realista
  const tireProf = [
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
  const tireRings = tireProf.map(([dz, rad]) => {
    const ring = [];
    for (let i = 0; i < N_RAD; i++) {
      const a = (i / N_RAD) * Math.PI * 2;
      ring.push([Math.cos(a) * rad, Math.sin(a) * rad, dz]);
    }
    return ring;
  });
  tire.addLoft(tireRings.slice().reverse(), true, false, false);

  // 2. Garganta interior de la llanta forjada
  const barrelProf = [
    [-halfW * 0.80, rRim - 0.004],
    [-halfW * 0.72, rRim - 0.020],
    [-halfW * 0.52, rRim - 0.026],
    [halfW * 0.52, rRim - 0.026],
    [halfW * 0.72, rRim - 0.020],
    [halfW * 0.80, rRim - 0.004],
  ];
  const barrelRings = barrelProf.map(([dz, rad]) => {
    const ring = [];
    for (let i = 0; i < N_RAD; i++) {
      const a = (i / N_RAD) * Math.PI * 2;
      ring.push([Math.cos(a) * rad, Math.sin(a) * rad, dz]);
    }
    return ring;
  });
  rim.addLoft(barrelRings.slice().reverse(), true, false, false);

  // Aro exterior mecanizado (labio brillante en ambos lados para simetría izq/der)
  for (const s of [-1, 1]) {
    const lipRings = [];
    for (const [dz, rad] of [
      [s * halfW * 0.74, rRim - 0.008],
      [s * halfW * 0.83, rRim + 0.004],
      [s * halfW * 0.79, rRim + 0.004],
      [s * halfW * 0.70, rRim - 0.012],
    ]) {
      const ring = [];
      for (let i = 0; i < N_RAD; i++) {
        const a = (i / N_RAD) * Math.PI * 2;
        ring.push([Math.cos(a) * rad, Math.sin(a) * rad, dz]);
      }
      lipRings.push(ring);
    }
    rimLip.addLoft(lipRings, true, false);
  }

  // 3. Cubo central + tuerca hexagonal monotuerca (Center-Lock) anodizada
  rim.addTube([0, 0, -0.084], [0, 0, 0.084], 0.068, 0.068, 20);
  hubNut.addTube([0, 0, -0.114], [0, 0, 0.114], 0.036, 0.036, 6);

  // 4. Radios forjados: 5 pares (10 radios) en GT3, 6 pares en Y (12 puntas) en Evo
  const pairs = V.evo ? 6 : 5;
  for (const faceSign of [-1, 1]) {
    const zHub = faceSign * 0.062;
    const zMid = faceSign * 0.095;
    const zLip = faceSign * (halfW * 0.75);
    for (let k = 0; k < pairs; k++) {
      const a = (k / pairs) * Math.PI * 2;
      const ca = Math.cos(a),
        sa = Math.sin(a);
      if (V.evo) {
        // 6 brazos en Y estrechos estilo AMG GT3 Evo
        rim.addTube([ca * 0.056, sa * 0.056, zHub], [ca * 0.115, sa * 0.115, zMid], 0.0125, 0.0105, 8);
        for (const da of [-0.21, 0.21]) {
          const ab = a + da;
          rim.addTube(
            [ca * 0.112, sa * 0.112, zMid],
            [Math.cos(ab) * (rRim - 0.012), Math.sin(ab) * (rRim - 0.012), zLip],
            0.0095,
            0.0080,
            8,
          );
        }
      } else {
        // 5 radios dobles paralelos clásicos AMG GT3 2016
        for (const da of [-0.115, 0.115]) {
          const a0 = a + da * 1.4;
          const a1 = a + da * 0.95;
          rim.addTube(
            [Math.cos(a0) * 0.056, Math.sin(a0) * 0.056, zHub],
            [Math.cos(a1) * (rRim - 0.012), Math.sin(a1) * (rRim - 0.012), zLip],
            0.0115,
            0.0095,
            8,
          );
        }
      }
    }
  }

  // 5. Disco de freno ventilado de 390 mm
  const discRings = [];
  for (const dz of [-0.018, 0.018]) {
    const ring = [];
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      ring.push([Math.cos(a) * 0.205, Math.sin(a) * 0.205, dz]);
    }
    discRings.push(ring);
  }
  disc.addLoft(discRings, true, true);
}
