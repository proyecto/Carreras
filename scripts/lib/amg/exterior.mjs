"use strict";
/**
 * Detalles exteriores de alta fidelidad (Mercedes-AMG GT3 2016 vs GT3 Evo 2020+):
 *  - Parrilla Panamericana con lamas verticales curvadas y emblema propio "Affalterbach Silver Arrow"
 *  - Faros delanteros LED (teardrop GT3 vs boomerang angular Evo + antinieblas ámbar de resistencia)
 *  - Pilotos traseros LED horizontales (barra simple GT3 vs bloques 3D doble nivel Evo) + luz lluvia FIA
 *  - Escapes laterales de titanio azulado (doble salida por costado delante de las ruedas traseras)
 *  - Branquias laterales de aletas delanteras, salidas de capó V8 y louvers sobre aletas
 *  - Retrovisores aerodinámicos de carbono con espejo físico, limpiaparabrisas central, ganchos de remolque,
 *    bocas de repostaje rápido endurance, antena de techo y juntas de paneles.
 */
import { clamp, lerp } from "./core.mjs";

export function buildExteriorDetails({ S, V, B }) {
  const { paint, carbon, trim, glassHL, headlights, tail, metal, chrome, amber, mirror, exhaust, rubber } = B;

  // =========================================================================
  // 1. PARRILLA PANAMERICANA + RADIADOR INTERNO + EMBLEMA FLECHA PLATEADA
  // =========================================================================
  {
    const grilleHalfU = V.evo ? 0.61 : 0.55;
    const w0 = V.evo ? 0.11 : 0.16;
    const w1 = V.evo ? 0.76 : 0.72;

    // Núcleo de radiador metálico inclinado detrás de la parrilla
    metal.addBox(2.04, 2.09, 0.18, 0.56, -0.48, 0.48);
    // Rejilla protectora de malla oscura delante del radiador
    for (let k = -6; k <= 6; k++) {
      const y = lerp(0.19, 0.55, (k + 6) / 12);
      trim.addBox(2.09, 2.11, y - 0.004, y + 0.004, -0.50, 0.50);
    }

    // Marco perimetral de la parrilla Panamericana
    const frameTop = [];
    const frameBot = [];
    for (let i = 0; i <= 16; i++) {
      const u = lerp(-grilleHalfU, grilleHalfU, i / 16);
      const ptT = S.frontPoint(u * (V.evo ? 0.87 : 0.90), w1);
      const ptB = S.frontPoint(u * (V.evo ? 1.04 : 0.95), w0);
      frameTop.push([ptT[0] - 0.005, ptT[1], ptT[2]]);
      frameBot.push([ptB[0] - 0.005, ptB[1], ptB[2]]);
    }
    const frameMat = V.evo ? carbon : chrome;
    frameMat.addCurvedPipe(frameTop, 0.011, 0.011, 8, 1);
    frameMat.addCurvedPipe(frameBot, 0.011, 0.011, 8, 1);
    frameMat.addTube(frameTop[0], frameBot[0], 0.011, 0.011, 8);
    frameMat.addTube(frameTop[frameTop.length - 1], frameBot[frameBot.length - 1], 0.011, 0.011, 8);

    // Lamas verticales icónicas Panamericana (14 cromadas en GT3, 16 negras/filo cromo en Evo)
    const nSlats = V.evo ? 16 : 14;
    for (let k = 0; k < nSlats; k++) {
      const frac = (k + 0.5) / nSlats;
      const u = lerp(-grilleHalfU * 0.92, grilleHalfU * 0.92, frac);
      const slatPts = [];
      for (let j = 0; j <= 6; j++) {
        const w = lerp(w0 + 0.02, w1 - 0.02, j / 6);
        const pt = S.frontPoint(u, w);
        slatPts.push([pt[0] - 0.018, pt[1], pt[2]]);
      }
      if (V.evo) {
        trim.addCurvedPipe(slatPts, 0.0085, 0.0085, 6, 0);
        // Filo delantero metálico brillante
        const edgePts = slatPts.map(([x, y, z]) => [x + 0.006, y, z]);
        chrome.addCurvedPipe(edgePts, 0.0032, 0.0032, 6, 0);
      } else {
        chrome.addCurvedPipe(slatPts, 0.0082, 0.0082, 8, 0);
      }
    }

    // Barra horizontal central portadora del emblema propio "Affalterbach Silver Arrow"
    const wMid = lerp(w0, w1, 0.54);
    const barPts = [];
    for (let i = 0; i <= 12; i++) {
      const u = lerp(-grilleHalfU * 0.90, grilleHalfU * 0.90, i / 12);
      const pt = S.frontPoint(u, wMid);
      barPts.push([pt[0] - 0.008, pt[1], pt[2]]);
    }
    (V.evo ? carbon : chrome).addCurvedPipe(barPts, 0.012, 0.012, 8, 1);

    // Emblema circular con Flecha Plateada (Silberpfeil) en el centro de la calandra
    const embPt = S.frontPoint(0, wMid);
    const ex = embPt[0] + 0.002;
    const ey = embPt[1];
    // Disco base oscuro + aro plateado + flecha estilizada apuntando arriba/adelante
    trim.addTube([ex - 0.018, ey, 0], [ex - 0.002, ey, 0], 0.064, 0.064, 24);
    const ringPts = [];
    for (let i = 0; i <= 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      ringPts.push([ex + 0.002, ey + Math.sin(a) * 0.062, Math.cos(a) * 0.062]);
    }
    chrome.addCurvedPipe(ringPts, 0.0065, 0.0065, 8, 0);
    // Flecha plateada interior (trazo en V invertida + mástil central)
    chrome.addTube([ex + 0.004, ey - 0.048, 0], [ex + 0.004, ey + 0.048, 0], 0.006, 0.004, 8);
    chrome.addTube([ex + 0.004, ey + 0.048, 0], [ex + 0.004, ey + 0.002, -0.040], 0.006, 0.005, 8);
    chrome.addTube([ex + 0.004, ey + 0.048, 0], [ex + 0.004, ey + 0.002, 0.040], 0.006, 0.005, 8);
    chrome.addTube([ex + 0.004, ey - 0.010, -0.026], [ex + 0.004, ey - 0.010, 0.026], 0.0045, 0.0045, 8);

    // Tomas laterales de frenos con aletas horizontales de carbono
    for (const side of [-1, 1]) {
      for (const wy of [0.24, 0.36, 0.46]) {
        const pIn = S.frontPoint(side * (V.evo ? 0.69 : 0.65), wy);
        const pOut = S.frontPoint(side * 0.90, wy);
        carbon.addTube([pIn[0] - 0.02, pIn[1], pIn[2]], [pOut[0] - 0.01, pOut[1], pOut[2]], 0.009, 0.009, 6);
      }
      // En el Evo: luces auxiliares ámbar de resistencia integradas en los conductos laterales
      if (V.evo) {
        const pAux = S.frontPoint(side * 0.80, 0.30);
        trim.addBox(pAux[0] - 0.04, pAux[0] - 0.005, pAux[1] - 0.026, pAux[1] + 0.026, pAux[2] - 0.045, pAux[2] + 0.045);
        amber.addBox(pAux[0] - 0.008, pAux[0] + 0.004, pAux[1] - 0.018, pAux[1] + 0.018, pAux[2] - 0.036, pAux[2] + 0.036);
      }
    }
  }

  // =========================================================================
  // 2. FAROS DELANTEROS LED (AMG GT3 teardrop vs AMG GT3 Evo boomerang angular)
  // =========================================================================
  for (const side of [-1, 1]) {
    // Centro del faro sobre la esquina delantera del capó
    const hlX = 1.90;
    const hlZ = side * 0.64;
    const rx = V.evo ? 0.195 : 0.180;
    const rz = V.evo ? 0.098 : 0.112;

    const housingGrid = [];
    const lensGrid = [];
    const NR = 6,
      NA = 20;
    for (let ir = 0; ir <= NR; ir++) {
      const rf = ir / NR;
      const rowH = [];
      const rowL = [];
      for (let ia = 0; ia <= NA; ia++) {
        const ang = (ia / NA) * Math.PI * 2;
        const ca = Math.cos(ang),
          sa = Math.sin(ang);
        // Perfil más afilado en Evo (punta interior hacia la parrilla)
        const sharp = V.evo ? 1 + 0.14 * Math.cos(ang * 2) : 1.0;
        const lx = ca * rx * rf * sharp;
        const lz = sa * rz * rf;
        const wx = clamp(hlX + lx - side * lz * 0.35, 1.55, 2.09);
        const wz = hlZ + lz + side * lx * 0.16;
        const yS = S.hoodY(wx, wz);
        const bowl = (1 - rf * rf) * 0.022;
        const dome = (1 - rf * rf) * 0.016;
        rowH.push([wx, yS - bowl + 0.002, wz]);
        rowL.push([wx, yS + dome + 0.005, wz]);
      }
      housingGrid.push(rowH);
      lensGrid.push(rowL);
    }
    trim.addGridDir(housingGrid, [0.35, 0.9, side * 0.2]);
    glassHL.addGridDir(lensGrid, [0.35, 0.9, side * 0.2]);

    // Proyectores LED internos (doble en GT3, triple bloque en Evo)
    const projOffsets = V.evo ? [-0.055, 0.005, 0.062] : [-0.042, 0.042];
    for (const dx of projOffsets) {
      const px = hlX + dx;
      const pz = hlZ + side * dx * 0.14;
      const py = S.hoodY(px, pz) + 0.003;
      metal.addTube([px - 0.022, py - 0.006, pz], [px + 0.018, py + 0.006, pz], 0.024, 0.020, 12);
      headlights.addSphere(px + 0.015, py + 0.005, pz, 0.017, 7, 10);
    }

    // Firma DRL LED: ceja curva en GT3, boomerang en C agresivo en Evo
    const drlPts = V.evo
      ? [
          [hlX - 0.13, hlZ + side * 0.055],
          [hlX + 0.02, hlZ + side * 0.078],
          [hlX + 0.145, hlZ + side * 0.020],
          [hlX + 0.11, hlZ - side * 0.052],
        ]
      : [
          [hlX - 0.12, hlZ + side * 0.055],
          [hlX + 0.00, hlZ + side * 0.075],
          [hlX + 0.13, hlZ + side * 0.035],
        ];
    const drl3D = drlPts.map(([x, z]) => [x, S.hoodY(x, z) + 0.008, z]);
    headlights.addCurvedPipe(drl3D, 0.0068, 0.0068, 8, 1);

    // Intermitente ámbar lateral en el borde exterior del faro
    const ambX = hlX - 0.09;
    const ambZ = hlZ + side * 0.080;
    amber.addTube(
      [ambX - 0.03, S.hoodY(ambX - 0.03, ambZ) + 0.007, ambZ],
      [ambX + 0.03, S.hoodY(ambX + 0.03, ambZ) + 0.007, ambZ],
      0.0055,
      0.0055,
      6,
    );
  }

  // =========================================================================
  // 3. PILOTOS TRASEROS HORIZONTALES AMG GT + LUZ DE LLUVIA FIA + GANCHO
  // =========================================================================
  for (const side of [-1, 1]) {
    const wLo = 0.72;
    const wHi = V.evo ? 0.85 : 0.83;
    const u0 = side * 0.34;
    const u1 = side * 0.88;
    const housing = [];
    for (let iw = 0; iw <= 4; iw++) {
      const w = lerp(wLo, wHi, iw / 4);
      const row = [];
      for (let iu = 0; iu <= 10; iu++) {
        const u = lerp(u0, u1, iu / 10);
        const pt = S.rearPoint(u, w);
        row.push([pt[0] - 0.008, pt[1], pt[2]]);
      }
      housing.push(row);
    }
    trim.addGridDir(housing, [-1, 0.1, side * 0.2]);

    // Firma luminosa LED trasera
    const ledPts = [];
    for (let iu = 0; iu <= 10; iu++) {
      const u = lerp(u0 * 1.04, u1 * 0.98, iu / 10);
      const pt = S.rearPoint(u, lerp(wLo, wHi, 0.52));
      ledPts.push([pt[0] - 0.013, pt[1], pt[2]]);
    }
    tail.addCurvedPipe(ledPts, 0.012, 0.010, 8, 1);

    if (V.evo) {
      // Segundo nivel de bloques LED 3D característicos del restyling Evo
      for (let b = 0; b < 5; b++) {
        const u = lerp(u0 * 1.12, u1 * 0.92, b / 4);
        const pt = S.rearPoint(u, lerp(wLo, wHi, 0.25));
        tail.addBox(pt[0] - 0.018, pt[0] - 0.004, pt[1] - 0.008, pt[1] + 0.008, pt[2] - 0.022, pt[2] + 0.022);
      }
    }
    // Franja fina intermitente ámbar integrada
    const indPts = [];
    for (let iu = 0; iu <= 6; iu++) {
      const u = lerp(u0 * 1.10, u1 * 0.92, iu / 6);
      const pt = S.rearPoint(u, lerp(wLo, wHi, 0.80));
      indPts.push([pt[0] - 0.012, pt[1], pt[2]]);
    }
    amber.addCurvedPipe(indPts, 0.0045, 0.0045, 6, 0);
  }

  // Luz de lluvia FIA central trasera (columna vertical LED en el eje del difusor)
  trim.addBox(-2.265, -2.235, 0.27, 0.41, -0.028, 0.028);
  tail.addBox(-2.272, -2.260, 0.285, 0.395, -0.018, 0.018);

  // Emblema trasero Flecha Plateada en la tapa del maletero
  {
    const rPt = S.rearPoint(0, 0.80);
    const rx = rPt[0] - 0.006;
    const ry = rPt[1];
    const rRing = [];
    for (let i = 0; i <= 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      rRing.push([rx, ry + Math.sin(a) * 0.044, Math.cos(a) * 0.044]);
    }
    chrome.addCurvedPipe(rRing, 0.0045, 0.0045, 6, 0);
    chrome.addTube([rx - 0.002, ry - 0.032, 0], [rx - 0.002, ry + 0.034, 0], 0.004, 0.003, 6);
    chrome.addTube([rx - 0.002, ry + 0.034, 0], [rx - 0.002, ry + 0.002, -0.028], 0.004, 0.0035, 6);
    chrome.addTube([rx - 0.002, ry + 0.034, 0], [rx - 0.002, ry + 0.002, 0.028], 0.004, 0.0035, 6);
  }

  // Ganchos de remolque FIA (delantero y trasero, en color de pinza para visibilidad)
  B.caliper.addTube([2.28, 0.24, 0.32], [2.36, 0.24, 0.32], 0.007, 0.007, 8);
  const towF = [];
  for (let i = 0; i <= 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    towF.push([2.385 + Math.cos(a) * 0.028, 0.24, 0.32 + Math.sin(a) * 0.028]);
  }
  B.caliper.addCurvedPipe(towF, 0.0065, 0.0065, 6, 0);

  const towR = [];
  for (let i = 0; i <= 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    towR.push([-2.31 - Math.cos(a) * 0.026, 0.44, -0.34 + Math.sin(a) * 0.026]);
  }
  B.caliper.addCurvedPipe(towR, 0.0065, 0.0065, 6, 0);

  // =========================================================================
  // 4. ESCAPES LATERALES DE TITANIO AZULADO (RASGO ICÓNICO DEL AMG GT3)
  //    Salen por los costados justo delante de las ruedas traseras (x = -0.74..-0.54)
  // =========================================================================
  for (const side of [-1, 1]) {
    const zSkirt = S.hw(-0.64) - 0.02;
    // Escudo térmico metálico cepillado rodeando la salida lateral
    metal.addBox(-0.79, -0.49, 0.125, 0.235, side * (zSkirt - 0.045), side * (zSkirt + 0.006));
    // Cavidad oscura interior
    trim.addBox(-0.76, -0.52, 0.140, 0.220, side * (zSkirt - 0.050), side * (zSkirt + 0.010));

    // Doble cola de escape lateral en titanio azulado con bisel hacia atrás
    for (const exX of [-0.70, -0.58]) {
      exhaust.addTube(
        [exX + 0.04, 0.178, side * (zSkirt - 0.075)],
        [exX - 0.015, 0.178, side * (zSkirt + 0.034)],
        0.033,
        0.035,
        16,
      );
      // Interior negro del tubo de escape
      rubber.addTube(
        [exX - 0.005, 0.178, side * (zSkirt + 0.012)],
        [exX - 0.016, 0.178, side * (zSkirt + 0.036)],
        0.027,
        0.028,
        14,
      );
    }
  }

  // =========================================================================
  // 5. BRANQUIAS DE CAPÓ V8, LOUVERS DE ALETAS DELANTERAS Y EXTRACTORES LATERALES
  // =========================================================================
  // 5a. Gran extractor central de capó en carbono con lamas transversales
  {
    const nx = 6;
    for (let k = 0; k < nx; k++) {
      const lx = lerp(1.18, 1.60, k / (nx - 1));
      const yBase = S.hoodY(lx, 0) - 0.036;
      carbon.addGridDir(
        [
          [
            [lx - 0.022, yBase, -0.28],
            [lx - 0.022, yBase, 0.28],
          ],
          [
            [lx + 0.020, yBase + 0.028, -0.27],
            [lx + 0.020, yBase + 0.028, 0.27],
          ],
        ],
        [0, 1, 0],
      );
    }
    // Nervio divisor longitudinal central del extractor
    carbon.addBox(1.15, 1.64, S.hoodY(1.38, 0) - 0.042, S.hoodY(1.38, 0) - 0.005, -0.014, 0.014);
    // Cierres rápidos de capó Aerocatch
    for (const side of [-1, 1]) {
      const cx = 1.88,
        cz = side * 0.36;
      const cy = S.hoodY(cx, cz);
      carbon.addBox(cx - 0.028, cx + 0.028, cy - 0.002, cy + 0.005, cz - 0.014, cz + 0.014);
      metal.addBox(cx - 0.015, cx + 0.015, cy + 0.002, cy + 0.008, cz - 0.006, cz + 0.006);
    }
  }

  // 5b. Louvers de evacuación sobre las aletas delanteras + branquias laterales tras la rueda delantera
  for (const side of [-1, 1]) {
    // 6 branquias sobre el paso de rueda delantero
    for (let k = 0; k < 6; k++) {
      const lx = lerp(1.22, 1.56, k / 5);
      const zA = side * 0.68,
        zB = side * 0.84;
      const yA = S.hoodY(lx, zA),
        yB = S.hoodY(lx, zB);
      carbon.addGridDir(
        [
          [
            [lx + 0.018, yA + 0.001, Math.min(zA, zB)],
            [lx + 0.018, yB + 0.001, Math.max(zA, zB)],
          ],
          [
            [lx - 0.016, yA + 0.018, Math.min(zA, zB)],
            [lx - 0.016, yB + 0.018, Math.max(zA, zB)],
          ],
        ],
        [0, 1, 0],
      );
    }

    // Gran extractor lateral detrás de la rueda delantera (x = 0.68..0.98) con aletas en carbono
    const zVent = S.hw(0.84) - 0.055;
    trim.addBox(0.68, 0.96, 0.22, 0.72, side * (zVent - 0.03), side * (zVent + 0.008));
    const nStrakes = V.evo ? 2 : 3;
    for (let k = 0; k < nStrakes; k++) {
      const sy = lerp(0.32, 0.60, k / Math.max(1, nStrakes - 1));
      carbon.addBox(
        0.66,
        0.97,
        sy - 0.010,
        sy + 0.010,
        side * (zVent - 0.025),
        side * (zVent + 0.032),
      );
    }

    // Retrovisores exteriores de carbono sobre peana aerodinámica
    const mx = 0.42;
    const my = S.belt(mx) + 0.075;
    const mz = side * (S.zTop(mx) + 0.115);
    carbon.addTube([mx + 0.03, S.belt(mx) - 0.01, side * (S.zTop(mx) - 0.02)], [mx, my - 0.02, mz - side * 0.03], 0.015, 0.012, 8);
    carbon.addEllipsoid(mx, my, mz, 0.068, 0.044, 0.088, 8, 14);
    mirror.addBox(mx - 0.058, mx - 0.048, my - 0.032, my + 0.032, mz - 0.068, mz + 0.068);

    // Bocas de repostaje rápido endurance en la aleta trasera superior
    const fx = -1.32,
      fz = side * (S.zTop(fx) - 0.02);
    const fy = S.belt(fx) + 0.005;
    metal.addTube([fx, fy, fz], [fx, fy + 0.018, fz + side * 0.012], 0.032, 0.030, 14);
    trim.addTube([fx, fy + 0.016, fz + side * 0.011], [fx, fy + 0.024, fz + side * 0.016], 0.020, 0.020, 12);
  }

  // Limpiaparabrisas central de competición (reposando sobre el parabrisas)
  trim.addTube([0.58, S.hoodY(0.58, 0) + 0.018, 0.04], [0.16, 1.15, -0.02], 0.006, 0.005, 6);
  rubber.addTube([0.46, 0.99, 0.02], [0.06, 1.21, -0.04], 0.007, 0.007, 6);

  // Antena de telemetría en el techo
  trim.addTube([-0.82, S.roofYc(-0.82) - 0.004, 0], [-0.88, S.roofYc(-0.82) + 0.14, 0], 0.006, 0.0025, 8);
}
