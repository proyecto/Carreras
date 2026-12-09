"use strict";
/**
 * Jaula antivuelco multipunto FIA en acero cromo-molibdeno soldado al chasis:
 *  - Arco principal detrás de los asientos + travesaño horizontal de arneses
 *  - Patas delanteras pegadas a los pilares A + travesaño superior del parabrisas
 *  - Barras laterales en X (doble cruceta FIA en ambas puertas)
 *  - Cruceta trasera en X + tirantes hacia las torretas traseras + diagonal de techo
 */
export function buildCage({ S, B }) {
  const { cage } = B;
  const rMain = 0.022;
  const rSec = 0.018;

  // 1. Arco principal (Main Hoop) en x = -0.84
  const hoopPts = [
    [-0.84, 0.16, -0.72],
    [-0.84, 0.86, -0.68],
    [-0.84, 1.17, -0.54],
    [-0.84, 1.19, 0.0],
    [-0.84, 1.17, 0.54],
    [-0.84, 0.86, 0.68],
    [-0.84, 0.16, 0.72],
  ];
  cage.addPolyTube(hoopPts, rMain, 10);

  // Travesaño horizontal de anclaje de arneses (y = 0.68) y refuerzo inferior
  cage.addTube([-0.84, 0.68, -0.69], [-0.84, 0.68, 0.69], rSec, rSec, 10);
  // Cruceta diagonal en X dentro del arco principal
  cage.addTube([-0.84, 1.16, -0.53], [-0.84, 0.18, 0.68], rSec, rSec, 8);
  cage.addTube([-0.84, 1.16, 0.53], [-0.84, 0.18, -0.68], rSec, rSec, 8);

  // 2. Patas delanteras (Front Legs), arcos laterales de techo y crucetas X de puertas
  for (const side of [-1, 1]) {
    const legPts = [
      [-0.84, 1.17, side * 0.54],
      [-0.42, 1.22, side * 0.56],
      [-0.04, 1.21, side * 0.55],
      [0.48, 0.86, side * 0.69],
      [0.54, 0.16, side * 0.72],
    ];
    cage.addPolyTube(legPts, rMain, 10);

    // Doble barra en X de puerta (NASCAR/FIA side impact bars)
    cage.addTube([-0.84, 0.22, side * 0.71], [0.52, 0.62, side * 0.71], rSec, rSec, 8);
    cage.addTube([-0.84, 0.62, side * 0.71], [0.52, 0.22, side * 0.71], rSec, rSec, 8);

    // Tirante trasero desde el arco principal hasta la torreta trasera (visible bajo la luneta)
    cage.addTube([-0.84, 1.12, side * 0.52], [-1.36, 0.62, side * 0.54], rSec, rSec, 8);
    // Tirante bajo hasta el paso de rueda trasero
    cage.addTube([-0.84, 0.68, side * 0.60], [-1.36, 0.62, side * 0.54], rSec * 0.85, rSec * 0.85, 8);
  }

  // 3. Travesaño superior delantero (pegado al borde del techo, sin estorbar la vista cockpit)
  cage.addTube([-0.04, 1.21, -0.55], [-0.04, 1.21, 0.55], rSec, rSec, 8);
  // Diagonal de techo
  cage.addTube([-0.84, 1.17, -0.53], [-0.04, 1.21, 0.53], rSec * 0.85, rSec * 0.85, 8);
  // Barra transversal trasera uniendo ambas torretas traseras
  cage.addTube([-1.36, 0.62, -0.54], [-1.36, 0.62, 0.54], rSec, rSec, 8);
}
