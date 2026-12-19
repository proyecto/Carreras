import fs from "fs";
import path from "path";
import { PrimBuilder } from "../../glb/prim-builder.mjs";
import { clamp, lerp, smoothstep, evalCurve } from "../../glb/math.mjs";
import { exportCarGlb } from "../index.mjs";

export function stage02(ctx) {
  const { bodyWhite, bodyStripe, bodyOrange, bodyCarbon, glassCab, headlights, taillights, wheelTire, wheelRim, wheelBrakeDisc, bodyInterior, bodyMetal, bodyGold, bodyMirrorGlass, wheelSidewallYellow, bodyRedAccent, X_REAR, X_FRONT, WHEEL_R, RIDE_DROP, HUBS, HW_CURVE, hwAt, beltYAt, SIDE_TOP_Z_OFFSET, topEdgeZ, hoodVentDepth, hoodSurfaceY, ROOF_X0, ROOF_X1, roofYCenter, roofYEdge, roofZEdge, wheelArchCutY } = ctx;

// ---- 3. FRONTAL GT3 MODERNO: TOMA CENTRAL ANGULOSA LIMPIA + SPLITTER FINO DE CARBONO + DOBLE CANARD ----
{
  // Paragolpes delantero cerrado en Blanco en las esquinas + boca central limpia y angulosa en carbono
  const gridCenter = [];
  for (let iv = 0; iv <= 6; iv++) {
    const v = iv / 6;
    const row = [];
    const halfW = lerp(0.62, 0.52, v); // Silueta trapezoidal angulosa (más ancha abajo)
    for (let j = 0; j <= 16; j++) {
      const s = lerp(-1, 1, j / 16);
      const z = s * halfW;
      const x = X_FRONT - z * z * 0.24 - (1 - v) * 0.025;
      const y = lerp(0.11, 0.34 - Math.abs(z) * 0.02, v);
      row.push([x, y, z]);
    }
    gridCenter.push(row);
  }
  bodyCarbon.addGrid(gridCenter, false);

  // Esquinas del paragolpes en Blanco flanqueando limpiamente la toma trapezoidal (sin barras verticales gruesas)
  for (const side of [-1, 1]) {
    const cornerGrid = [];
    for (let iv = 0; iv <= 6; iv++) {
      const v = iv / 6;
      const zIn = side * lerp(0.6, 0.5, v);
      const zOut = side * lerp(0.9, 0.82, v);
      const zA = Math.min(zIn, zOut);
      const zB = Math.max(zIn, zOut);
      const row = [];
      for (let j = 0; j <= 6; j++) {
        const z = lerp(zA, zB, j / 6);
        const x = X_FRONT - z * z * 0.26 - (1 - v) * 0.02;
        const y = lerp(0.1, 0.35 - Math.abs(z) * 0.03, v);
        row.push([x, y, z]);
      }
      cornerGrid.push(row);
    }
    bodyWhite.addGrid(cornerGrid, false);
  }
  // Fina lama horizontal aerodinámica dentro de la boca central + cincha de remolque roja discreta
  bodyCarbon.addBox(2.26, 2.345, 0.205, 0.222, -0.54, 0.54);
  bodyRedAccent.addBox(2.31, 2.355, 0.105, 0.165, 0.4, 0.435);

  // Splitter fino y plano de carbono (1.6 cm de espesor) siguiendo la curva del morro sin bloque saliente
  const splitRings = [];
  for (let j = 0; j <= 28; j++) {
    const s = lerp(-1, 1, j / 28);
    const a = Math.abs(s);
    const z = s * 0.94;
    const xFront = X_FRONT + 0.088 - a * a * 0.29;
    const xBack = xFront - 0.24;
    splitRings.push([
      [xBack, 0.09, z],
      [xFront - 0.01, 0.088, z],
      [xFront, 0.08, z],
      [xFront - 0.008, 0.072, z],
      [xBack, 0.072, z],
    ]);
  }
  bodyCarbon.addLoft(splitRings, true, true);

  // Doble canard (dive planes) fino de carbono en ambas esquinas del paragolpes delantero
  for (const side of [-1, 1]) {
    const zIn = side * 0.855;
    const zOut = side * 0.965;
    // Canard inferior
    const cLow = [
      [
        [2.21, 0.195, zIn],
        [1.92, 0.265, zIn],
        [1.92, 0.278, zIn],
        [2.21, 0.206, zIn],
      ],
      [
        [2.17, 0.205, zOut],
        [1.94, 0.285, zOut],
        [1.94, 0.296, zOut],
        [2.17, 0.214, zOut],
      ],
    ];
    bodyCarbon.addLoft(side === 1 ? cLow : cLow.slice().reverse(), true, true);
    // Canard superior
    const cHigh = [
      [
        [2.15, 0.305, zIn],
        [1.88, 0.375, zIn],
        [1.88, 0.388, zIn],
        [2.15, 0.316, zIn],
      ],
      [
        [2.11, 0.315, zOut * 0.985],
        [1.9, 0.395, zOut * 0.985],
        [1.9, 0.406, zOut * 0.985],
        [2.11, 0.324, zOut * 0.985],
      ],
    ];
    bodyCarbon.addLoft(
      side === 1 ? cHigh : cHigh.slice().reverse(),
      true,
      true,
    );
  }
}

// ---- 4. CABINA ULTRA-BAJA (1.11m) + VISERA CURVA + ROOF SCOOP + SHARK FIN + V8 CENTRAL ----
{
  const NX = 18;
  // Borde delantero del techo curvado en planta para acoplarse al parabrisas efecto visera (+7.5 cm en el centro)
  function roofFrontX(zn) {
    return ROOF_X1 + (1 - zn * zn) * 0.075;
  }

  function buildRoofBand(zAFn, zBFn, targetPrim) {
    const grid = [];
    for (let i = 0; i <= NX; i++) {
      const u = i / NX;
      const row = [];
      for (let j = 0; j <= 10; j++) {
        const s = lerp(-1, 1, j / 10);
        const zn = Math.abs(s);
        const x = lerp(ROOF_X0, roofFrontX(zn), u);
        const ze = roofZEdge(Math.min(x, ROOF_X1));
        const z = lerp(zAFn(x, ze), zBFn(x, ze), j / 10);
        const yC = roofYCenter(x);
        const yE = roofYEdge(x);
        row.push([x, lerp(yC, yE, zn * zn), z]);
      }
      grid.push(row);
    }
    targetPrim.addGrid(grid, false);
  }

  buildRoofBand(
    (x, ze) => -ze,
    (x, ze) => ze,
    bodyWhite,
  );

  // Largueros laterales sólidos del techo en Blanco
  for (const side of [-1, 1]) {
    const railRings = [];
    for (let i = 0; i <= NX; i++) {
      const x = lerp(ROOF_X0, ROOF_X1, i / NX);
      const yMid = roofYEdge(x) - 0.016;
      const zMid = side * (roofZEdge(x) - 0.014);
      const ring = [];
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2;
        ring.push([x, yMid + Math.sin(a) * 0.018, zMid + Math.cos(a) * 0.02]);
      }
      railRings.push(ring);
    }
    bodyWhite.addLoft(railRings, true, true);
  }

  // Pilares A finos en carbono oscuro (efecto visera envolvente sin bordes duros) + contrafuertes traseros fastback
  for (const side of [-1, 1]) {
    const pA = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      // Siguen exactamente la esquina retrasada del parabrisas curvo (x = 0.84 -> ROOF_X1)
      const x = lerp(0.84, ROOF_X1, t);
      const y =
        lerp(0.758, roofYEdge(ROOF_X1) - 0.014, t) +
        Math.sin(t * Math.PI) * 0.020;
      const z = side * lerp(0.775, roofZEdge(ROOF_X1) - 0.016, t);
      const ring = [];
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2;
        ring.push([x + Math.cos(a) * 0.020, y, z + Math.sin(a) * 0.012]);
      }
      pA.push(ring);
    }
    bodyCarbon.addLoft(pA, true, false);

    // Contrafuerte trasero motor central (de techo x=-0.62 hasta la cola x=-2.26)
    const cGrid = [];
    for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      const x = lerp(ROOF_X0, X_REAR + 0.02, t);
      const yIn = lerp(roofYEdge(ROOF_X0), 0.825, Math.pow(t, 0.85));
      const yOut = beltYAt(x);
      const zIn = side * lerp(roofZEdge(ROOF_X0) - 0.04, 0.56, t);
      const zOut = side * topEdgeZ(x);
      cGrid.push(
        side === 1
          ? [
              [x, yIn, zIn],
              [x, yOut, zOut],
            ]
          : [
              [x, yOut, zOut],
              [x, yIn, zIn],
            ],
      );
    }
    bodyWhite.addGrid(cGrid, false);
  }

  // Parabrisas efecto VISERA (curvatura marcada en planta envolviendo los pilares A) + limpiaparabrisas central
  {
    const grid = [];
    for (let i = 0; i <= 14; i++) {
      const t = i / 14; // 0 = borde superior techo, 1 = base capó
      const hw = lerp(roofZEdge(ROOF_X1) - 0.006, 0.79, t);
      const row = [];
      for (let j = 0; j <= 18; j++) {
        const s = lerp(-1, 1, j / 18);
        const s2 = s * s;
        // Curvatura en planta (visor wrap): centro adelantado (+7.5 cm arriba, +20 cm en la base)
        const xTop = ROOF_X1 + (1 - s2) * 0.075;
        const xBot = 0.84 + (1 - s2) * 0.20;
        const x = lerp(xTop, xBot, t);
        const yTopC = roofYCenter(xTop) - 0.006;
        const yBotC = 0.778;
        const yC = lerp(yTopC, yBotC, t) + Math.sin(t * Math.PI) * 0.028;
        const yDrop = s2 * lerp(0.028, 0.044, t);
        row.push([x, yC - yDrop, s * hw]);
      }
      grid.push(row);
    }
    glassCab.addGrid(grid, false);
    // Limpiaparabrisas central único siguiendo el parabrisas adelantado
    bodyCarbon.addTube(
      [1.02, 0.788, 0.0],
      [0.56, 1.075, -0.02],
      0.008,
      0.007,
      6,
    );
  }

  // Ventanillas laterales bajas acopladas limpiamente a la visera delantera
  for (const side of [-1, 1]) {
    const grid = [];
    for (const x of [-0.6, -0.2, 0.22, 0.56, 0.83]) {
      const yBot = beltYAt(x) + 0.008;
      const yTop =
        x <= ROOF_X1
          ? roofYEdge(x) - 0.012
          : lerp(
              roofYEdge(ROOF_X1) - 0.012,
              0.768,
              (x - ROOF_X1) / (0.84 - ROOF_X1),
            );
      const zBot = side * (hwAt(x) - 0.135);
      const zTop =
        side *
        (x <= ROOF_X1
          ? roofZEdge(x) - 0.012
          : lerp(
              roofZEdge(ROOF_X1) - 0.012,
              0.782,
              (x - ROOF_X1) / (0.84 - ROOF_X1),
            ));
      grid.push([
        [x, yBot, zBot],
        [x, yTop, zTop],
      ]);
    }
    glassCab.addGrid(grid, side === 1);
  }

  // Toma de aire estrecha en el techo (ROOF SCOOP GT3 2026) alimentando el V8 central
  {
    const scoopSlices = [
      // [x, halfW, heightAboveRoof]
      [0.24, 0.105, 0.068],
      [0.14, 0.112, 0.076],
      [-0.08, 0.102, 0.072],
      [-0.36, 0.076, 0.056],
      [-0.62, 0.044, 0.036],
      [-0.84, 0.018, 0.015],
    ];
    const scoopRings = [];
    for (const [sx, shw, sh] of scoopSlices) {
      const baseY =
        sx >= ROOF_X0
          ? roofYCenter(sx) - 0.006
          : lerp(roofYCenter(ROOF_X0) - 0.008, 0.845, (ROOF_X0 - sx) / (ROOF_X0 - -1.72));
      const topY = baseY + sh;
      scoopRings.push([
        [sx, baseY, -shw],
        [sx, baseY + sh * 0.58, -shw * 0.88],
        [sx, topY, -shw * 0.45],
        [sx, topY + 0.006, 0],
        [sx, topY, shw * 0.45],
        [sx, baseY + sh * 0.58, shw * 0.88],
        [sx, baseY, shw],
      ]);
    }
    bodyWhite.addLoft(scoopRings, true, true);

    // Boca oscura de carbono y labio delantero fino del roof scoop
    const mouthBaseY = roofYCenter(0.24) - 0.002;
    const mouthTopY = mouthBaseY + 0.064;
    bodyCarbon.addBox(0.18, 0.255, mouthBaseY, mouthTopY, -0.094, 0.094);
    // Fino labio superior/lateral de carbono en el borde de ataque del scoop
    bodyCarbon.addBox(0.235, 0.268, mouthTopY - 0.006, mouthTopY + 0.008, -0.102, 0.102);
  }

  // Aleta dorsal baja (SHARK FIN GT3 2026) desde el techo/scoop hasta el alerón trasero
  {
    const finPts = [
      // [x, yBot, yTop]
      [-0.60, roofYCenter(-0.60) - 0.012, roofYCenter(-0.60) + 0.042],
      [-0.95, 1.015, 1.132],
      [-1.35, 0.925, 1.088],
      [-1.72, 0.835, 1.042],
      [-2.00, 0.830, 1.008],
      [-2.06, 0.830, 0.865], // Borde de fuga anguloso justo delante del alerón swan-neck
    ];
    // Construir perfil sólido fino en Blanco (más estrecho en la cresta superior)
    const bladeRings = [];
    for (const [fx, fyBot, fyTop] of finPts) {
      bladeRings.push([
        [fx, fyBot, -0.013],
        [fx, fyTop, -0.006],
        [fx, fyTop, 0.006],
        [fx, fyBot, 0.013],
      ]);
    }
    bodyWhite.addLoft(bladeRings, true, true);

    // Filo superior de carbono contrastando la cresta del shark fin
    const crestRings = [];
    for (const [fx, , fyTop] of finPts.slice(0, 5)) {
      crestRings.push([
        [fx, fyTop - 0.014, -0.008],
        [fx, fyTop + 0.006, -0.005],
        [fx, fyTop + 0.006, 0.005],
        [fx, fyTop - 0.014, 0.008],
      ]);
    }
    bodyCarbon.addLoft(crestRings, true, true);
  }

  // Luna trasera transparente sobre el V8 central + cubierta trasera con doble franja negra
  {
    const glassGrid = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      const x = lerp(-1.72, ROOF_X0, t);
      const yC = lerp(0.845, roofYCenter(ROOF_X0) - 0.008, t);
      const hw = lerp(0.48, roofZEdge(ROOF_X0) - 0.04, t);
      const row = [];
      for (let j = 0; j <= 8; j++) {
        const s = lerp(-1, 1, j / 8);
        row.push([x, yC - s * s * 0.018, s * hw]);
      }
      glassGrid.push(row);
    }
    glassCab.addGrid(glassGrid, false);

    // Motor V8 central-trasero visible bajo la luna (bloque + admisión doble metálica + tapas doradas)
    bodyCarbon.addBox(-1.65, -0.82, 0.34, 0.64, -0.34, 0.34);
    for (const side of [-1, 1]) {
      bodyMetal.addTube(
        [-1.58, 0.68, side * 0.16],
        [-0.9, 0.74, side * 0.16],
        0.062,
        0.056,
        12,
      );
      bodyGold.addBox(
        -1.55,
        -0.92,
        0.56,
        0.65,
        side * 0.24 - 0.06,
        side * 0.24 + 0.06,
      );
      // Barras de refuerzo en X sobre el vano motor
      bodyMetal.addTube(
        [-0.68, 1.04, side * 0.42],
        [-1.62, 0.76, -side * 0.42],
        0.016,
        0.016,
        8,
      );
    }

    // Cola trasera plana entre la luna del motor y el borde posterior (x = -2.30 .. -1.72)
    function buildTailDeck(zA, zB, prim) {
      const g = [];
      for (let i = 0; i <= 6; i++) {
        const x = lerp(X_REAR, -1.72, i / 6);
        const row = [];
        for (let j = 0; j <= 4; j++) {
          const z = lerp(zA, zB, j / 4);
          row.push([x, 0.835 - z * z * 0.02, z]);
        }
        g.push(row);
      }
      prim.addGrid(g, false);
    }
    buildTailDeck(-0.56, 0.56, bodyWhite);
  }
}
}
