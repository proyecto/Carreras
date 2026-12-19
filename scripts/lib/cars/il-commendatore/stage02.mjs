import fs from "fs";
import path from "path";
import { PrimBuilder } from "../../glb/prim-builder.mjs";
import { clamp, lerp, smoothstep, evalCurve } from "../../glb/math.mjs";
import { exportCarGlb } from "../index.mjs";
import { applyRideDrop } from "../materials.mjs";
import { buildCanonicalGt3Wheel, buildHubBrakeCalipers } from "../canonical-wheel.mjs";

export function stage02(ctx) {
  const { bodyRosso, bodyCarbon, glassCab, headlights, taillights, wheelTire, wheelRim, wheelBrakeDisc, bodyInterior, bodyMetal, bodyYellow, bodyMirrorGlass, wheelSidewallYellow, bodyRedAccent, X_REAR, X_FRONT, WHEEL_R, RIDE_DROP, HUBS, HW_CURVE, hwAt, beltYAt, SIDE_TOP_Z_OFFSET, topEdgeZ, hoodVentDepth, hoodSurfaceY, ROOF_X0, ROOF_X1, roofYCenter, roofYEdge, roofZEdge, wheelArchCutY } = ctx;

// ---- 3. FRONTAL GT3 LIMPIO: ÚNICA BOCA INFERIOR ANCHA Y CONTINUA EN CARBONO + SPLITTER FINO + CANARDS ----
{
  // Única boca inferior ancha y continua en carbono (z = -0.74 .. +0.74, sin joroba central dividiéndola)
  const mouthGrid = [];
  for (let iv = 0; iv <= 6; iv++) {
    const v = iv / 6;
    const halfW = lerp(0.76, 0.68, v);
    const row = [];
    for (let j = 0; j <= 18; j++) {
      const s = lerp(-1, 1, j / 18);
      const z = s * halfW;
      const x = X_FRONT - z * z * 0.25 - 0.045 - (1 - v) * 0.02;
      const y = lerp(0.102, 0.35 - Math.abs(z) * 0.02, v);
      row.push([x, y, z]);
    }
    mouthGrid.push(row);
  }
  bodyCarbon.addGrid(mouthGrid, false);

  // Dos lamas horizontales finas de carbono recorriendo toda la boca inferior continua
  for (const ly of [0.185, 0.26]) {
    bodyCarbon.addBox(2.24, 2.33, ly - 0.006, ly + 0.006, -0.68, 0.68);
  }

  // Esquinas del paragolpes en Rosso Corsa suave, soldadas al contorno de la aleta
  for (const side of [-1, 1]) {
    const cornerGrid = [];
    for (let iv = 0; iv <= 6; iv++) {
      const v = iv / 6;
      const zIn = side * lerp(0.75, 0.67, v);
      const zOut = side * lerp(0.92, 0.84, v);
      const zA = Math.min(zIn, zOut);
      const zB = Math.max(zIn, zOut);
      const row = [];
      for (let j = 0; j <= 6; j++) {
        const z = lerp(zA, zB, j / 6);
        const x = X_FRONT - z * z * 0.27 - (1 - v) * 0.015;
        const y = lerp(0.098, 0.365 - Math.abs(z) * 0.03, v);
        row.push([x, y, z]);
      }
      cornerGrid.push(row);
    }
    bodyRosso.addGrid(cornerGrid, false);
  }

  // Splitter delantero fino y continuo de carbono (1.6 cm) siguiendo la curvatura del morro
  const splitRings = [];
  for (let j = 0; j <= 28; j++) {
    const s = lerp(-1, 1, j / 28);
    const a = Math.abs(s);
    const z = s * 0.945;
    const xFront = X_FRONT + 0.075 - a * a * 0.30;
    const xBack = xFront - 0.25;
    splitRings.push([
      [xBack, 0.094, z],
      [xFront - 0.01, 0.092, z],
      [xFront, 0.084, z],
      [xFront - 0.008, 0.076, z],
      [xBack, 0.076, z],
    ]);
  }
  bodyCarbon.addLoft(splitRings, true, true);

  // Canards finos de carbono en las esquinas del paragolpes delantero
  for (const side of [-1, 1]) {
    const zIn = side * 0.86;
    const zOut = side * 0.965;
    const cLow = [
      [
        [2.23, 0.19, zIn],
        [1.94, 0.255, zIn],
        [1.94, 0.268, zIn],
        [2.23, 0.20, zIn],
      ],
      [
        [2.19, 0.20, zOut],
        [1.96, 0.275, zOut],
        [1.96, 0.286, zOut],
        [2.19, 0.21, zOut],
      ],
    ];
    bodyCarbon.addLoft(side === 1 ? cLow : cLow.slice().reverse(), true, true);
  }
}

// ---- 4. CABINA EN LÁGRIMA + PARABRISAS VISERA + LUNETA TRASERA V12 CON COLECTORES ROJOS ----
{
  const NX = 18;
  function roofFrontX(zn) {
    return ROOF_X1 + (1 - zn * zn) * 0.075;
  }

  // Techo continuo en Rosso Corsa
  {
    const grid = [];
    for (let i = 0; i <= NX; i++) {
      const u = i / NX;
      const row = [];
      for (let j = 0; j <= 10; j++) {
        const s = lerp(-1, 1, j / 10);
        const zn = Math.abs(s);
        const x = lerp(ROOF_X0, roofFrontX(zn), u);
        const ze = roofZEdge(Math.min(x, ROOF_X1));
        const z = s * ze;
        const yC = roofYCenter(x);
        const yE = roofYEdge(x);
        row.push([x, lerp(yC, yE, zn * zn), z]);
      }
      grid.push(row);
    }
    bodyRosso.addGrid(grid, false);
  }

  // Largueros laterales del techo embutidos al ras sin sobresalir en las esquinas
  for (const side of [-1, 1]) {
    const railRings = [];
    for (let i = 0; i <= NX; i++) {
      const t = i / NX;
      const x = lerp(ROOF_X0 + 0.01, ROOF_X1 - 0.01, t);
      const taper = 0.65 + 0.35 * Math.sin(t * Math.PI);
      const yMid = roofYEdge(x) - 0.012;
      const zMid = side * (roofZEdge(x) - 0.018);
      const ring = [];
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2;
        ring.push([x, yMid + Math.sin(a) * 0.013 * taper, zMid + Math.cos(a) * 0.013 * taper]);
      }
      railRings.push(ring);
    }
    bodyRosso.addLoft(railRings, true, false);
  }

  // Pilares A y B cerrando sólidamente el techo con el parabrisas y ventanillas + contrafuertes traseros
  for (const side of [-1, 1]) {
    // Pilar A en carbono oscuro fundiéndose en la esquina delantera del techo
    const pA = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      const x = lerp(0.84, ROOF_X1 + 0.005, t);
      const y =
        lerp(0.765, roofYEdge(ROOF_X1) - 0.008, t) +
        Math.sin(t * Math.PI) * 0.022;
      const z = side * lerp(0.77, roofZEdge(ROOF_X1) - 0.010, t);
      const ring = [];
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2;
        ring.push([x + Math.cos(a) * 0.024, y, z + Math.sin(a) * 0.015]);
      }
      pA.push(ring);
    }
    bodyCarbon.addLoft(pA, true, true);

    // Pilar B en carbono adelantado ligeramente delante del contrafuerte rojo (0 clipping/mordida)
    const pB = [];
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      const x = lerp(ROOF_X0 + 0.024, ROOF_X0 + 0.012, t);
      const y = lerp(beltYAt(ROOF_X0) - 0.004, roofYEdge(ROOF_X0) - 0.008, t);
      const z = side * lerp(hwAt(ROOF_X0) - 0.135, roofZEdge(ROOF_X0) - 0.015, t);
      const ring = [];
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2;
        ring.push([x + Math.cos(a) * 0.017, y, z + Math.sin(a) * 0.012]);
      }
      pB.push(ring);
    }
    bodyCarbon.addLoft(pB, true, true);

    // Contrafuerte trasero Rosso Corsa envolviendo la luneta del motor V12
    const cGrid = [];
    for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      const x = lerp(ROOF_X0, X_REAR + 0.02, t);
      const yIn = lerp(roofYEdge(ROOF_X0), 0.87, Math.pow(t, 0.85));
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
    bodyRosso.addGrid(cGrid, false);

    // 4 branquias oscuras de refrigeración sobre los hombros traseros (rasgo clásico Enzo)
    for (let k = 0; k < 4; k++) {
      const lx = lerp(-1.12, -1.68, k / 3);
      const zA = side * 0.62;
      const zB = side * 0.82;
      bodyCarbon.addBox(lx - 0.022, lx + 0.022, 0.858, 0.872, zA, zB);
    }
  }

  // Parabrisas curvo envolvente (efecto visera) + limpiaparabrisas central único
  {
    const grid = [];
    for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      const hw = lerp(roofZEdge(ROOF_X1) - 0.006, 0.785, t);
      const row = [];
      for (let j = 0; j <= 18; j++) {
        const s = lerp(-1, 1, j / 18);
        const s2 = s * s;
        const xTop = ROOF_X1 + (1 - s2) * 0.075;
        const xBot = 0.84 + (1 - s2) * 0.19;
        const x = lerp(xTop, xBot, t);
        const yTopC = roofYCenter(xTop) - 0.006;
        const yBotC = 0.782;
        const yC = lerp(yTopC, yBotC, t) + Math.sin(t * Math.PI) * 0.028;
        const yDrop = s2 * lerp(0.028, 0.044, t);
        row.push([x, yC - yDrop, s * hw]);
      }
      grid.push(row);
    }
    glassCab.addGrid(grid, false);
    bodyCarbon.addTube([1.01, 0.792, 0.0], [0.56, 1.095, -0.02], 0.008, 0.007, 6);
  }

  // Ventanillas laterales de puertas mariposa
  for (const side of [-1, 1]) {
    const grid = [];
    for (const x of [-0.56, -0.18, 0.22, 0.56, 0.83]) {
      const yBot = beltYAt(x) + 0.008;
      const yTop =
        x <= ROOF_X1
          ? roofYEdge(x) - 0.012
          : lerp(
              roofYEdge(ROOF_X1) - 0.012,
              0.775,
              (x - ROOF_X1) / (0.84 - ROOF_X1),
            );
      const zBot = side * (hwAt(x) - 0.135);
      const zTop =
        side *
        (x <= ROOF_X1
          ? roofZEdge(x) - 0.012
          : lerp(
              roofZEdge(ROOF_X1) - 0.012,
              0.778,
              (x - ROOF_X1) / (0.84 - ROOF_X1),
            ));
      grid.push([
        [x, yBot, zBot],
        [x, yTop, zTop],
      ]);
    }
    glassCab.addGrid(grid, side === 1);
  }

  // Luneta trasera transparente mostrando el MOTOR V12 6.0L ATMOSFÉRICO con colectores ROJO CRINKLE
  {
    const glassGrid = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      const x = lerp(-1.76, ROOF_X0, t);
      const yC = lerp(0.875, roofYCenter(ROOF_X0) - 0.008, t);
      const hw = lerp(0.48, roofZEdge(ROOF_X0) - 0.04, t);
      const row = [];
      for (let j = 0; j <= 8; j++) {
        const s = lerp(-1, 1, j / 8);
        row.push([x, yC - s * s * 0.018, s * hw]);
      }
      glassGrid.push(row);
    }
    glassCab.addGrid(glassGrid, false);

    // Bloque motor V12 central + caja de aire de carbono
    bodyCarbon.addBox(-1.68, -0.78, 0.34, 0.64, -0.34, 0.34);
    for (const side of [-1, 1]) {
      // Dos enormes plenums de admisión en ROJO CRINKLE icónico V12 italiano
      bodyRedAccent.addTube(
        [-1.62, 0.71, side * 0.175],
        [-0.84, 0.77, side * 0.175],
        0.072,
        0.066,
        14,
      );
      // 6 trompetas/conductos metálicos por bancada (12 cilindros visibles)
      for (let cyl = 0; cyl < 6; cyl++) {
        const cx = lerp(-1.56, -0.90, cyl / 5);
        bodyMetal.addTube(
          [cx, 0.66, side * 0.17],
          [cx, 0.62, side * 0.04],
          0.022,
          0.020,
          8,
        );
      }
      // Barras de refuerzo de titanio en X sobre el vano motor V12
      bodyMetal.addTube(
        [-0.64, 1.06, side * 0.42],
        [-1.66, 0.79, -side * 0.42],
        0.015,
        0.015,
        8,
      );
    }

    // Cubierta trasera plana entre la luna V12 y el borde posterior (x = -2.32 .. -1.76)
    const tailGrid = [];
    for (let i = 0; i <= 6; i++) {
      const x = lerp(X_REAR, -1.76, i / 6);
      const row = [];
      for (let j = 0; j <= 6; j++) {
        const z = lerp(-0.56, 0.56, j / 6);
        row.push([x, 0.865 - z * z * 0.018, z]);
      }
      tailGrid.push(row);
    }
    bodyRosso.addGrid(tailGrid, false);
  }
}

// ---- 5. ZAGA GT3/FXX SOLDADA: 4 PILOTOS REDONDOS, REJILLA ABIERTA, 4 ESCAPES, DIFUSOR INTEGRADO Y ALERÓN SWAN-NECK ----
{
  // Banda superior trasera continua en Rosso Corsa soldada EXACTAMENTE a topEdgeZ(X_REAR) (0 rendijas)
  const zRearTop = topEdgeZ(X_REAR);
  const rearTopGrid = [];
  for (let iv = 0; iv <= 4; iv++) {
    const v = iv / 4;
    const row = [];
    for (let j = 0; j <= 16; j++) {
      const s = lerp(-1, 1, j / 16);
      const z = s * zRearTop;
      const y = lerp(0.775, 0.856 - s * s * 0.012, v);
      const x = X_REAR;
      row.push([x, y, z]);
    }
    rearTopGrid.push(row);
  }
  bodyRosso.addGrid(rearTopGrid, true);

  // Mejillas laterales traseras siguiendo EXACTAMENTE la curva lateral de las aletas en X_REAR (0 ranuras verticales)
  const hwRear = hwAt(X_REAR);
  for (const side of [-1, 1]) {
    const cheekGrid = [];
    for (let iv = 0; iv <= 12; iv++) {
      const v = iv / 12;
      const y = lerp(0.18, 0.855, v);
      const tumbleR = Math.sin(v * Math.PI * 0.85) * 0.045 - (1 - v) * (1 - v) * 0.048;
      const topRollR = v > 0.65 ? -0.088 * Math.pow((v - 0.65) / 0.35, 1.85) : 0;
      const zFlankExact = hwRear + tumbleR + topRollR;
      const zIn = side * Math.min(0.835, zFlankExact - 0.015);
      const zOut = side * zFlankExact;
      const zA = Math.min(zIn, zOut);
      const zB = Math.max(zIn, zOut);
      const row = [];
      for (let j = 0; j <= 4; j++) {
        const z = lerp(zA, zB, j / 4);
        row.push([X_REAR, y, z]);
      }
      cheekGrid.push(row);
    }
    bodyRosso.addGrid(cheekGrid, true);
  }

  // Rejilla oscura de lado a lado en la zaga (y = 0.37 .. 0.78)
  bodyCarbon.addBox(X_REAR + 0.022, X_REAR + 0.072, 0.37, 0.78, -0.845, 0.845);
  for (const gy of [0.44, 0.51, 0.58, 0.65, 0.72]) {
    bodyCarbon.addBox(X_REAR - 0.006, X_REAR + 0.030, gy - 0.005, gy + 0.005, -0.835, 0.835);
  }

  // FIRMA LED TRASERA FINA EN FORMA DE DOBLE CORCHETE / C INVERTIDA ([  ]) integrada en la rejilla oscura
  for (const side of [-1, 1]) {
    const zIn = side * 0.42;
    const zOut = side * 0.815;
    const zOuterVert = side * 0.795;
    // Trazo horizontal superior ultrafino
    taillights.addBox(X_REAR - 0.026, X_REAR + 0.010, 0.742, 0.762, zIn, zOut);
    // Trazo horizontal inferior ultrafino
    taillights.addBox(X_REAR - 0.026, X_REAR + 0.010, 0.648, 0.668, side * 0.48, zOut);
    // Brazo vertical exterior cerrando el corchete / C invertida
    taillights.addBox(X_REAR - 0.026, X_REAR + 0.010, 0.648, 0.762, zOuterVert, zOut);
    // Fina luz blanca de marcha atrás en el interior del corchete
    headlights.addBox(X_REAR - 0.018, X_REAR + 0.010, 0.695, 0.712, side * 0.50, side * 0.64);
  }
  // Luz de lluvia FIA vertical central
  taillights.addBox(X_REAR - 0.022, X_REAR + 0.010, 0.48, 0.58, -0.020, 0.020);

  // DOS GRANDES SALIDAS DE ESCAPE DE TITANIO integradas MÁS ARRIBA dentro de la rejilla (una a cada lado)
  for (const side of [-1, 1]) {
    const ez = side * 0.30;
    const ey = 0.535;
    bodyCarbon.addTube([X_REAR + 0.04, ey, ez], [X_REAR - 0.022, ey, ez], 0.072, 0.070, 20, false);
    bodyMetal.addTube([X_REAR + 0.08, ey, ez], [X_REAR - 0.062, ey, ez], 0.056, 0.054, 20, false);
  }

  // Difusor trasero GT3/FXX INTEGRADO con el suelo plano y 5 túneles Venturi (sin caja gris desconectada)
  {
    // Rampa continua ascendente soldada desde el suelo plano (x=-1.68, y=0.078) hasta la zaga (x=X_REAR, y=0.375)
    const diffFloor = [];
    for (let ix = 0; ix <= 10; ix++) {
      const t = ix / 10;
      const x = lerp(-1.68, X_REAR - 0.018, t);
      const y = lerp(0.078, 0.375, t * t * 0.62 + t * 0.38);
      diffFloor.push([
        [x, y, -0.845],
        [x, y, 0.845],
      ]);
    }
    bodyCarbon.addGrid(diffFloor, true);
    // Labio superior fino del arco del difusor en carbono
    bodyCarbon.addBox(X_REAR - 0.025, X_REAR + 0.045, 0.362, 0.388, -0.855, 0.855);

    // Paredes exteriores cerrando los túneles del difusor contra las mejillas traseras (sin huecos colgando)
    for (const side of [-1, 1]) {
      const wall = [
        [
          [-1.68, 0.078, side * 0.845],
          [-1.68, 0.18, side * 0.845],
        ],
        [
          [X_REAR - 0.018, 0.16, side * 0.845],
          [X_REAR - 0.018, 0.385, side * 0.845],
        ],
      ];
      bodyCarbon.addGrid(wall, side === -1);
    }

    // 6 aletas verticales afiladas (1.2 cm) integradas exactamente bajo la rampa Venturi hasta el plano del suelo
    for (const fz of [-0.66, -0.40, -0.14, 0.14, 0.40, 0.66]) {
      const finRings = [];
      for (let ix = 0; ix <= 6; ix++) {
        const t = ix / 6;
        const x = lerp(-1.66, X_REAR - 0.032, t);
        const yTop = lerp(0.088, 0.372, t * t * 0.62 + t * 0.38);
        const yBot = lerp(0.076, 0.145, t * t);
        finRings.push([
          [x, yBot, fz - 0.006],
          [x, yTop, fz - 0.006],
          [x, yTop, fz + 0.006],
          [x, yBot, fz + 0.006],
        ]);
      }
      bodyCarbon.addLoft(finRings, true, true);
    }
  }

  // ALERÓN TRASERO GT3 ESTILIZADO: MÁS BAJO (1.025 m) Y MÁS ANCHO (2.02 m) con endplates afilados en flecha
  {
    const wingY = 1.025;
    const wingHalfZ = 1.01;
    const chord = 0.28;
    const wingRings = [];
    const N_SPAN = 26;
    const N_AIRFOIL = 12;
    for (let j = 0; j <= N_SPAN; j++) {
      const s = lerp(-1, 1, j / N_SPAN);
      const z = s * wingHalfZ;
      const camber = (1 - s * s) * 0.014;
      const sweep = s * s * 0.042; // Flecha elegante más marcada diferenciándolo del Sovereign
      const ring = [];
      for (let k = 0; k < N_AIRFOIL; k++) {
        const a = (k / N_AIRFOIL) * Math.PI * 2;
        const u = 0.5 * (1 - Math.cos(a));
        const thick = 0.015 * Math.sin(u * Math.PI) * (1 - 0.35 * u);
        const yOff = (a <= Math.PI ? thick : -thick * 0.65) + u * 0.026;
        const x = -2.06 - u * chord - sweep;
        const y = wingY + yOff + camber;
        ring.push([x, y, z]);
      }
      wingRings.push(ring);
    }
    bodyCarbon.addLoft(wingRings, true, true);

    for (const side of [-1, 1]) {
      const sz = side * 0.42;
      // Soportes swan-neck más bajos y tendidos sujetando el ala por encima
      const swanPts = [
        [-1.96, 0.855, sz],
        [-2.00, 0.96, sz],
        [-2.06, 1.075, sz],
        [-2.16, 1.092, sz],
        [-2.22, 1.045, sz],
      ];
      for (let k = 0; k < swanPts.length - 1; k++) {
        const pA = swanPts[k];
        const pB = swanPts[k + 1];
        const rA = [
          [pA[0] + 0.026, pA[1], pA[2] - 0.008],
          [pA[0] + 0.026, pA[1], pA[2] + 0.008],
          [pA[0] - 0.026, pA[1], pA[2] + 0.008],
          [pA[0] - 0.026, pA[1], pA[2] - 0.008],
        ];
        const rB = [
          [pB[0] + 0.026, pB[1], pB[2] - 0.008],
          [pB[0] + 0.026, pB[1], pB[2] + 0.008],
          [pB[0] - 0.026, pB[1], pB[2] + 0.008],
          [pB[0] - 0.026, pB[1], pB[2] - 0.008],
        ];
        bodyCarbon.addLoft([rA, rB], true, true);
      }
      bodyMetal.addBox(-2.25, -2.16, 1.036, 1.062, sz - 0.013, sz + 0.013);

      // Endplates afilados en flecha/cuchilla (perfil más bajo y estilizado que el Sovereign)
      const ez = side * wingHalfZ;
      const poly2D = [
        [-1.98, 0.97], // Punta delantera afilada
        [-2.08, 1.105], // Borde superior inclinado
        [-2.46, 1.135], // Punta trasera alta y alargada
        [-2.49, 1.015], // Filo trasero
        [-2.30, 0.995], // Recorte inferior afilado
        [-2.24, 0.935], // Base inferior
        [-2.04, 0.935],
      ];
      const epIn = poly2D.map(([x, y]) => [x, y, ez - 0.007]);
      const epOut = poly2D.map(([x, y]) => [x, y, ez + 0.007]);
      bodyCarbon.addLoft([epIn, epOut], true, true);
    }
  }
}
}
