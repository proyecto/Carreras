"use strict";
/**
 * Carrocería principal (flancos widebody, fascias delantera y trasera con calandra Panamericana,
 * capó largo V8, techo fastback, pilares A/B/C, cristales, pasos de rueda y suelo plano).
 */
import { clamp, lerp, smoothstep } from "./core.mjs";

export function buildShell({ S, V, B }) {
  const { paint, carbon, trim, glass } = B;

  // =========================================================================
  // 1. FLANCOS WIDEBODY (x = -2.00 .. +2.00) con recorte de arcos de rueda
  // =========================================================================
  const xSet = new Set();
  for (let i = 0; i <= 64; i++) {
    xSet.add(Number(lerp(S.REAR_EDGE_X, S.FRONT_EDGE_X, i / 64).toFixed(4)));
  }
  for (const wx of [S.XF, S.XR]) {
    for (let k = -14; k <= 14; k++) {
      const a = (k / 14) * (Math.PI * 0.5);
      xSet.add(Number(clamp(wx + Math.sin(a) * (S.archR + 0.01), S.REAR_EDGE_X, S.FRONT_EDGE_X).toFixed(4)));
    }
  }
  const xs = Array.from(xSet).sort((a, b) => a - b);
  const NV = 18;

  for (const side of [-1, 1]) {
    const grid = [];
    for (let i = 0; i < xs.length; i++) {
      const x = xs[i];
      const hw = S.hw(x);
      const yBelt = S.belt(x);
      const yBot = Math.max(S.floorY(x), S.archCutY(x, hw));
      // Detrás de la rueda delantera (x = 0.62..1.04) el flanco se entalla para el extractor lateral AMG
      const ventIndent =
        -0.055 *
        smoothstep(0.58, 0.72, x) *
        (1 - smoothstep(0.96, 1.08, x));
      // Puerta ligeramente esculpida en la parte media
      const doorSculpt =
        -0.030 *
        Math.sin(smoothstep(-0.72, 0.58, x) * Math.PI);
      const row = [];
      for (let j = 0; j <= NV; j++) {
        const v = j / NV;
        const y = lerp(yBot, yBelt, v);
        const weldFade = 1 - smoothstep(0.84, 1.0, v);
        const midBump = Math.sin(clamp(v * 1.15, 0, 1) * Math.PI);
        const zAbs = S.flankZ(x, v, 1) + (ventIndent + doorSculpt) * midBump * weldFade;
        row.push([x, y, side * zAbs]);
      }
      grid.push(row);
    }
    paint.addGridDir(grid, [0, 0.15, side]);

    // Guardabarros interiores oscuros (sellan completamente los 4 pasos de rueda)
    trim.addWheelWellLiner(S.XF, S.HUB_Y, S.archR - 0.004, 0.50, 0.99, side, 32);
    trim.addWheelWellLiner(S.XR, S.HUB_Y, S.archR - 0.004, 0.50, 1.00, side, 32);

    // Aletines de paso de rueda en carbono (labio fino rodeando cada arco)
    for (const wx of [S.XF, S.XR]) {
      const rIn = S.archR - 0.004;
      const rOut = S.archR + 0.022;
      const lipRings = [];
      const N_ARC = 24;
      for (let k = 0; k <= N_ARC; k++) {
        const a = lerp(-0.08, Math.PI + 0.08, k / N_ARC);
        const ax = wx + Math.cos(a) * rIn;
        const ay = S.HUB_Y + Math.sin(a) * rIn;
        const ox = wx + Math.cos(a) * rOut;
        const oy = S.HUB_Y + Math.sin(a) * rOut;
        if (ay < 0.10) continue;
        const zSurf = S.hw(clamp(ax, S.REAR_EDGE_X, S.FRONT_EDGE_X));
        const ring = [
          [ax, ay, side * (zSurf - 0.025)],
          [ax, ay, side * (zSurf + 0.012)],
          [ox, oy, side * (zSurf + 0.008)],
          [ox, oy, side * (zSurf - 0.018)],
        ];
        lipRings.push(side > 0 ? ring : ring.slice().reverse());
      }
      if (lipRings.length >= 2) carbon.addLoft(lipRings, true, false);
    }
  }

  // =========================================================================
  // 2. FASCIA DELANTERA (calandra Panamericana abierta + tomas laterales)
  // =========================================================================
  {
    const NU = 44;
    const NW = 20;
    const fGrid = [];
    for (let iw = 0; iw <= NW; iw++) {
      const w = iw / NW;
      const row = [];
      for (let iu = 0; iu <= NU; iu++) {
        const u = lerp(-1, 1, iu / NU);
        row.push(S.frontPoint(u, w));
      }
      fGrid.push(row);
    }
    const grilleHalfU = V.evo ? 0.62 : 0.56;
    const grilleW0 = V.evo ? 0.11 : 0.16;
    const grilleW1 = V.evo ? 0.77 : 0.73;
    const keepFront = (iw, iu) => {
      const w = (iw + 0.5) / NW;
      const u = Math.abs(lerp(-1, 1, (iu + 0.5) / NU));
      // Boca central Panamericana (trapecio invertido agresivo en Evo, óvalo-trapecio en GT3)
      const taper = V.evo ? lerp(1.06, 0.86, (w - grilleW0) / Math.max(0.01, grilleW1 - grilleW0)) : lerp(0.95, 0.90, (w - grilleW0) / Math.max(0.01, grilleW1 - grilleW0));
      if (w >= grilleW0 && w <= grilleW1 && u <= grilleHalfU * taper) return false;
      // Tomas laterales de refrigeración de frenos
      if (w >= 0.14 && w <= 0.52 && u >= (V.evo ? 0.70 : 0.66) && u <= 0.91) return false;
      return true;
    };
    paint.addGridMasked(fGrid, keepFront, (x, y, z) => [1, 0.12, z * 0.4]);

    // Fondo oscuro del vano delantero (radiadores y conductos de freno)
    trim.addBox(1.88, 2.06, 0.14, 0.68, -0.82, 0.82);
  }

  // =========================================================================
  // 3. FASCIA TRASERA (hueco para difusor Venturi + extractores laterales)
  // =========================================================================
  {
    const NU = 40;
    const NW = 18;
    const rGrid = [];
    for (let iw = 0; iw <= NW; iw++) {
      const w = iw / NW;
      const row = [];
      for (let iu = 0; iu <= NU; iu++) {
        const u = lerp(-1, 1, iu / NU);
        row.push(S.rearPoint(u, w));
      }
      rGrid.push(row);
    }
    const keepRear = (iw, iu) => {
      const w = (iw + 0.5) / NW;
      const u = Math.abs(lerp(-1, 1, (iu + 0.5) / NU));
      // Hueco inferior del difusor central
      if (w <= 0.28 && u <= 0.72) return false;
      // Extractores verticales detrás de las ruedas traseras
      if (w >= 0.22 && w <= 0.66 && u >= 0.76 && u <= 0.90) return false;
      return true;
    };
    paint.addGridMasked(rGrid, keepRear, (x, y, z) => [-1, 0.1, z * 0.35]);

    // Fondo oscuro detrás del paragolpes trasero y extractores
    trim.addBox(-2.14, -1.96, 0.24, 0.78, -0.86, 0.86);
  }

  // =========================================================================
  // 4. CAPÓ LARGO V8 (x = 0.60 .. borde superior de fascia delantera)
  // =========================================================================
  {
    const NX = 42;
    const NZ = 36;
    const hGrid = [];
    for (let ix = 0; ix <= NX; ix++) {
      const tx = ix / NX;
      const row = [];
      for (let iz = 0; iz <= NZ; iz++) {
        const u = lerp(-1, 1, iz / NZ);
        const au = Math.abs(u);
        const xEnd = 2.130 - 0.130 * au * au * au;
        const x = lerp(S.COWL_X, xEnd, tx);
        const zEdge = S.zTop(Math.min(x, S.FRONT_EDGE_X));
        const z = u * zEdge;
        // Hundimiento del extractor central de aire caliente del V8 6.2L (x = 1.15..1.64, |z| < 0.33)
        const vTx = smoothstep(1.12, 1.24, x) * (1 - smoothstep(1.58, 1.70, x));
        const vTz = 1 - smoothstep(0.24, 0.35, Math.abs(z));
        const ventDrop = -0.048 * vTx * vTz;
        row.push([x, S.hoodY(x, z) + ventDrop, z]);
      }
      hGrid.push(row);
    }
    paint.addGridDir(hGrid, [0, 1, 0]);
  }

  // =========================================================================
  // 5. TAPA DE MALETERO Y COLA FASTBACK (x = -1.55 .. borde superior trasero)
  // =========================================================================
  {
    const NX = 24;
    const NZ = 30;
    const dGrid = [];
    for (let ix = 0; ix <= NX; ix++) {
      const tx = ix / NX;
      const row = [];
      for (let iz = 0; iz <= NZ; iz++) {
        const u = lerp(-1, 1, iz / NZ);
        const au = Math.abs(u);
        const xEnd = -2.215 + 0.215 * au * au * au;
        const x = lerp(S.DECK_X, xEnd, tx);
        const zEdge = S.zTop(Math.max(x, S.REAR_EDGE_X));
        const z = u * zEdge;
        // Sutil labio ducktail al final de la tapa trasera
        const lip = 0.022 * Math.pow(tx, 3.2) * (1 - 0.35 * au * au);
        row.push([x, S.deckY(x, z) + lip, z]);
      }
      dGrid.push(row);
    }
    paint.addGridDir(dGrid, [0, 1, 0]);
  }

  // =========================================================================
  // 6. HOMBROS DE PUERTA (entre x = -1.55 y x = +0.60, conectan flanco y cabina)
  // =========================================================================
  for (const side of [-1, 1]) {
    const N = 24;
    const sGrid = [];
    for (let i = 0; i <= N; i++) {
      const x = lerp(S.DECK_X, S.COWL_X, i / N);
      const yB = S.belt(x);
      const zOut = S.zTop(x);
      const zIn = zOut - 0.105;
      sGrid.push([
        [x, yB, side * zOut],
        [x, yB + 0.008, side * (zOut - 0.05)],
        [x, yB - 0.005, side * zIn],
      ]);
    }
    paint.addGridDir(sGrid, [0, 1, 0]);
  }

  // =========================================================================
  // 7. TECHO, PARABRISAS, LUNETA FASTBACK, VENTANILLAS Y PILARES A/B/C
  // =========================================================================
  // 7a. Techo (con ligera doble burbuja y trampilla de rescate FIA)
  {
    const NX = 18;
    const NZ = 22;
    const rGrid = [];
    for (let ix = 0; ix <= NX; ix++) {
      const x = lerp(S.RG_TOP_X, S.WS_TOP_X, ix / NX);
      const yc = S.roofYc(x);
      const hw = S.roofHalf(x);
      const row = [];
      for (let iz = 0; iz <= NZ; iz++) {
        const u = lerp(-1, 1, iz / NZ);
        const z = u * hw;
        const drop = 0.036 * u * u;
        const bubble = 0.007 * Math.exp(-Math.pow((Math.abs(u) - 0.45) / 0.22, 2));
        row.push([x, yc - drop + bubble, z]);
      }
      rGrid.push(row);
    }
    paint.addGridDir(rGrid, [0, 1, 0]);

    // Contorno de trampilla de rescate FIA en el techo + toma de ventilación NACA del cockpit
    const hatchY = S.roofYc(-0.42) + 0.003;
    const hPts = [
      [-0.72, hatchY, -0.26],
      [-0.14, hatchY, -0.26],
      [-0.14, hatchY, 0.26],
      [-0.72, hatchY, 0.26],
      [-0.72, hatchY, -0.26],
    ];
    trim.addPolyTube(hPts, 0.0035, 6);
    // Toma de aire de refrigeración del piloto sobre el techo
    carbon.addBevelBox(-0.34, -0.08, S.roofYc(-0.20) - 0.005, S.roofYc(-0.20) + 0.034, -0.075, 0.075, 0.01);
    trim.addBox(-0.085, -0.072, S.roofYc(-0.20) + 0.002, S.roofYc(-0.20) + 0.026, -0.058, 0.058);
  }

  // 7b. Parabrisas delantero (muy inclinado, típico AMG GT)
  {
    const NT = 10;
    const NZ = 22;
    const wsGrid = [];
    for (let it = 0; it <= NT; it++) {
      const t = it / NT;
      const x = lerp(S.WS_BASE_X, S.WS_TOP_X, t);
      const zBot = S.zTop(S.WS_BASE_X) - 0.055;
      const zTop = S.roofHalf(S.WS_TOP_X);
      const hw = lerp(zBot, zTop, t);
      const yBotC = S.hoodY(S.WS_BASE_X, 0);
      const yTopC = S.roofYc(S.WS_TOP_X);
      const row = [];
      for (let iz = 0; iz <= NZ; iz++) {
        const u = lerp(-1, 1, iz / NZ);
        const z = u * hw;
        const bowX = (1 - u * u) * 0.055 * (1 - t * 0.55);
        const yEdgeDrop = lerp(0.030, 0.036, t) * u * u;
        row.push([x + bowX, lerp(yBotC, yTopC, t) - yEdgeDrop, z]);
      }
      wsGrid.push(row);
    }
    glass.addGridDir(wsGrid, [0.55, 0.85, 0]);

    // Visera parasol superior del parabrisas (franja oscura con borde limpio)
    const sunStrip = wsGrid.slice(NT - 2);
    trim.addGridDir(sunStrip, [0.55, 0.85, 0]);
  }

  // 7c. Luneta trasera fastback (cristal inclinado sobre el eje trasero)
  {
    const NT = 10;
    const NZ = 20;
    const rgGrid = [];
    for (let it = 0; it <= NT; it++) {
      const t = it / NT;
      const x = lerp(S.RG_TOP_X, S.RG_BASE_X, t);
      const zTop = S.roofHalf(S.RG_TOP_X);
      const zBot = S.zTop(S.RG_BASE_X) - 0.085;
      const hw = lerp(zTop, zBot, t);
      const yTopC = S.roofYc(S.RG_TOP_X);
      const yBotC = S.deckY(S.RG_BASE_X, 0);
      const row = [];
      for (let iz = 0; iz <= NZ; iz++) {
        const u = lerp(-1, 1, iz / NZ);
        const z = u * hw;
        const yDrop = lerp(0.036, 0.028, t) * u * u;
        row.push([x, lerp(yTopC, yBotC, t) - yDrop, z]);
      }
      rgGrid.push(row);
    }
    glass.addGridDir(rgGrid, [-0.55, 0.85, 0]);
  }

  // 7d. Pilares A, B y C + ventanillas laterales de policarbonato con marco
  for (const side of [-1, 1]) {
    const zBaseA = S.zTop(S.WS_BASE_X) - 0.055;
    const zTopA = S.roofHalf(S.WS_TOP_X);
    const zTopC = S.roofHalf(S.RG_TOP_X);
    const zBaseC = S.zTop(S.RG_BASE_X) - 0.085;

    // Pilar A (negro brillante / carrocería)
    const pA0 = [S.WS_BASE_X, S.belt(S.WS_BASE_X) + 0.005, side * zBaseA];
    const pA1 = [S.WS_TOP_X, S.roofYc(S.WS_TOP_X) - 0.036, side * zTopA];
    paint.addTube(pA0, pA1, 0.032, 0.028, 10);
    trim.addTube(
      [pA0[0] + 0.012, pA0[1], side * (zBaseA - 0.01)],
      [pA1[0] + 0.012, pA1[1], side * (zTopA - 0.01)],
      0.018,
      0.016,
      8,
    );

    // Arco de techo lateral (cantrail)
    const cantPts = [];
    for (let k = 0; k <= 8; k++) {
      const cx = lerp(S.WS_TOP_X, S.RG_TOP_X, k / 8);
      cantPts.push([cx, S.roofYc(cx) - 0.036, side * S.roofHalf(cx)]);
    }
    paint.addCurvedPipe(cantPts, 0.026, 0.028, 10, 1);

    // Pilar C fastback musculoso
    const pC0 = [S.RG_TOP_X, S.roofYc(S.RG_TOP_X) - 0.036, side * zTopC];
    const pC1 = [S.RG_BASE_X, S.belt(S.RG_BASE_X) + 0.008, side * zBaseC];
    // Panel triangular suave del pilar C que funde techo y cadera trasera
    const cGrid = [];
    for (let it = 0; it <= 8; it++) {
      const t = it / 8;
      const xOuter = lerp(S.RG_TOP_X, S.RG_BASE_X, t);
      const xInner = lerp(S.RG_TOP_X - 0.02, S.RG_BASE_X + 0.24, t);
      const yTop = lerp(pC0[1], pC1[1], t);
      const zOut = lerp(zTopC, S.zTop(xOuter) - 0.015, t);
      const zIn = lerp(zTopC, zBaseC, t);
      cGrid.push([
        [xOuter, yTop, side * zOut],
        [lerp(xOuter, xInner, 0.5), yTop + 0.006, side * lerp(zOut, zIn, 0.5)],
        [xInner, yTop, side * zIn],
      ]);
    }
    paint.addGridDir(cGrid, [-0.25, 0.6, side * 0.75]);

    // Pilar B fino oscuro entre ventanilla delantera y custodio trasero
    const xB = -0.62;
    trim.addTube(
      [xB, S.belt(xB), side * (S.zTop(xB) - 0.06)],
      [xB, S.roofYc(xB) - 0.038, side * S.roofHalf(xB)],
      0.016,
      0.015,
      8,
    );

    // Ventanilla lateral (delantera + trasera)
    const wGrid = [];
    const NW = 12;
    for (let i = 0; i <= NW; i++) {
      const u = i / NW;
      const xBot = lerp(S.RG_BASE_X + 0.26, S.WS_BASE_X - 0.02, u);
      const xTop = lerp(S.RG_TOP_X, S.WS_TOP_X, u);
      const yBot = S.belt(xBot) + 0.004;
      const yTop = S.roofYc(xTop) - 0.038;
      const zBot = S.zTop(xBot) - 0.062;
      const zTop = S.roofHalf(xTop);
      wGrid.push([
        [xBot, yBot, side * zBot],
        [lerp(xBot, xTop, 0.5), lerp(yBot, yTop, 0.5), side * lerp(zBot, zTop, 0.5)],
        [xTop, yTop, side * zTop],
      ]);
    }
    glass.addGridDir(wGrid, [0, 0.2, side]);

    // Ventanilla corredera de policarbonato de competición en el lado del piloto (side === -1)
    if (side === -1) {
      const sx0 = -0.35,
        sx1 = 0.14;
      const y0 = S.belt(-0.10) + 0.045;
      const y1 = y0 + 0.14;
      const z0 = -(S.zTop(-0.10) - 0.088);
      const z1 = z0 + 0.042;
      trim.addPolyTube(
        [
          [sx0, y0, z0],
          [sx1, y0, z0],
          [sx1, y1, z1],
          [sx0, y1, z1],
          [sx0, y0, z0],
        ],
        0.0045,
        6,
      );
    }
  }

  // =========================================================================
  // 8. SUELO PLANO DE CARBONO + MAMPAROS INTERNOS (cierre total inferior)
  // =========================================================================
  carbon.addBox(-1.82, 2.02, 0.098, 0.118, -0.84, 0.84);
  // Mamparo cortafuegos delantero (entre vano motor V8 y habitáculo)
  trim.addBox(0.56, 0.62, 0.12, 0.88, -0.78, 0.78);
  // Mamparo trasero detrás del habitáculo (separa cabina del depósito/transaxle)
  carbon.addBox(-1.12, -1.06, 0.12, 0.94, -0.78, 0.78);
}
