import fs from "fs";
import path from "path";
import { PrimBuilder } from "../../glb/prim-builder.mjs";
import { clamp, lerp, smoothstep, evalCurve } from "../../glb/math.mjs";
import { exportCarGlb } from "../index.mjs";

export function stage02(ctx) {
  const { bodyPapaya, bodyCarbon, bodyTrimDark, glassCabin, glassHeadlight, headlights, taillights, interiorAlcantara, interiorSlate, interiorPapaya, bodyMetal, cockpitLeds, bodyCalipers, bodyMirrorGlass, wheelTire, wheelRim, wheelBrakeDisc, X_REAR, X_FRONT, WHEEL_R, RIDE_DROP, XF_HUB, XR_HUB, HUBS, HW_CURVE, hwAt, beltYAt, SIDE_TOP_TUMBLE, topEdgeZ, flankZAbs, hoodVentDepth, hoodSurfaceY, ROOF_X_FRONT, ROOF_X_REAR, roofYCenter, roofYEdge, roofZEdge, wheelArchCutY } = ctx;

// ============================================================================
// 3. MORRO 650S GT3 CON COLMILLOS DE CARBONO P1/650S, GRAN SPLITTER Y CANARDS
// ============================================================================
{
  // Fascia delantera redondeada en punta + respaldo oscuro sellado al 100%
  bodyTrimDark.addBox(X_FRONT - 0.18, X_FRONT - 0.02, 0.095, 0.30, -0.66, 0.66);

  const frontFascia = [];
  for (let iv = 0; iv <= 10; iv++) {
    const v = iv / 10;
    const row = [];
    for (let j = 0; j <= 34; j++) {
      const s = lerp(-1, 1, j / 34);
      const zeTop = topEdgeZ(X_FRONT);
      const zBot = flankZAbs(X_FRONT, 0);
      const z = s * lerp(zBot, zeTop, v);
      const noseProtrude = (1 - s * s) * 0.095 * Math.sin(v * Math.PI * 0.82);
      const x = X_FRONT + noseProtrude - (1 - v) * 0.032;
      const yTop = hoodSurfaceY(X_FRONT, clamp(z, -zeTop, zeTop));
      row.push([x, lerp(0.100, yTop, v), z]);
    }
    frontFascia.push(row);
  }
  bodyPapaya.addGrid(frontFascia, false);

  // Dos enormes bocas laterales en boomerang de carbono del paragolpes 650S empotradas tras el labio
  const lowerGrille = [];
  for (let iv = 0; iv <= 5; iv++) {
    const v = iv / 5;
    const hwM = lerp(0.56, 0.48, v);
    const row = [];
    for (let iz = 0; iz <= 24; iz++) {
      const s = lerp(-1, 1, iz / 24);
      const z = s * hwM;
      const x = X_FRONT + (1 - s * s) * 0.042 - 0.022;
      row.push([x, lerp(0.102, 0.258, v), z]);
    }
    lowerGrille.push(row);
  }
  bodyTrimDark.addGrid(lowerGrille, false);

  // "Colmillos" diagonales en Naranja Papaya bajando desde la punta central hacia el splitter
  for (const side of [-1, 1]) {
    const fang = [
      [
        [X_FRONT + 0.065, 0.285, side * 0.08],
        [X_FRONT + 0.055, 0.285, side * 0.18],
      ],
      [
        [X_FRONT + 0.035, 0.105, side * 0.24],
        [X_FRONT + 0.025, 0.105, side * 0.34],
      ],
    ];
    bodyPapaya.addGrid(fang, side === -1);
  }

  // Gran splitter delantero GT3 en fibra de carbono con quilla central elevada
  const splitRings = [];
  for (let j = 0; j <= 34; j++) {
    const s = lerp(-1, 1, j / 34);
    const a = Math.abs(s);
    const z = s * 0.95;
    const xFront = X_FRONT + 0.135 - Math.pow(a, 1.9) * 0.28;
    const xBack = xFront - 0.28;
    const centerRaise = (1 - smoothstep(0.0, 0.26, a)) * 0.018;
    splitRings.push([
      [xBack, 0.098 + centerRaise, z],
      [xFront - 0.012, 0.096 + centerRaise, z],
      [xFront, 0.088 + centerRaise, z],
      [xFront - 0.010, 0.079, z],
      [xBack, 0.079, z],
    ]);
  }
  bodyCarbon.addLoft(splitRings, true, true);

  // Canards delanteros anchos 650S GT3
  for (const side of [-1, 1]) {
    for (const [yOff, xShift] of [
      [0.0, 0.0],
      [0.078, -0.048],
    ]) {
      const xF = 2.16 + xShift,
        xB = 1.88 + xShift;
      const vF = 0.25 + yOff,
        vB = 0.35 + yOff;
      const zInF = side * (flankZAbs(xF, vF) - 0.015);
      const zInB = side * (flankZAbs(xB, vB) - 0.015);
      const zOutF = side * (flankZAbs(xF, vF) + 0.072);
      const zOutB = side * (flankZAbs(xB, vB) + 0.080);
      const cA = [
        [xF, 0.175 + yOff, zInF],
        [xB, 0.248 + yOff, zInB],
        [xB, 0.259 + yOff, zInB],
        [xF, 0.186 + yOff, zInF],
      ];
      const cB = [
        [xF - 0.03, 0.188 + yOff, zOutF],
        [xB + 0.01, 0.268 + yOff, zOutB],
        [xB + 0.01, 0.278 + yOff, zOutB],
        [xF - 0.03, 0.198 + yOff, zOutF],
      ];
      bodyCarbon.addLoft(side === 1 ? [cA, cB] : [cB, cA], true, true);
    }
  }
}

// ============================================================================
// 4. CABINA EN LÁGRIMA ADELANTADA + CONTRAFUEGOS TRASEROS + LUNETA SOBRE MOTOR V8 3.8L BITURBO
// ============================================================================
{
  function roofFrontX(zn) {
    return ROOF_X_FRONT + (1 - zn * zn) * 0.075;
  }

  // Techo en Naranja Papaya con panel central en fibra de carbono
  {
    const grid = [];
    for (let i = 0; i <= 16; i++) {
      const u = i / 16;
      const row = [];
      for (let j = 0; j <= 12; j++) {
        const s = lerp(-1, 1, j / 12);
        const zn = Math.abs(s);
        const x = lerp(ROOF_X_REAR, roofFrontX(zn), u);
        const ze = roofZEdge(x);
        row.push([x, lerp(roofYCenter(x), roofYEdge(x), zn * zn), s * ze]);
      }
      grid.push(row);
    }
    bodyPapaya.addGrid(grid, true);
  }

  for (const side of [-1, 1]) {
    // Pilar A fino en carbono oscuro estilo visera McLaren
    const pAPts = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      const x = lerp(0.92, ROOF_X_FRONT + 0.01, t);
      const y =
        lerp(beltYAt(0.92) - 0.004, roofYEdge(ROOF_X_FRONT) - 0.004, t) +
        Math.sin(t * Math.PI) * 0.025;
      const z = side * lerp(topEdgeZ(0.92) - 0.048, roofZEdge(ROOF_X_FRONT) - 0.008, t);
      pAPts.push([x, y, z]);
    }
    bodyCarbon.addCurvedPipe(pAPts, 0.020, 0.017, 10, 1);

    // Pilar B inclinado en carbono
    bodyCarbon.addTube(
      [-0.36, beltYAt(-0.36), side * (topEdgeZ(-0.36) - 0.045)],
      [ROOF_X_REAR + 0.01, roofYEdge(ROOF_X_REAR) - 0.008, side * (roofZEdge(ROOF_X_REAR) - 0.010)],
      0.018,
      0.015,
      8,
    );

    // Contrafuertes traseros (flying buttresses sólidos 650S) desde el techo hasta la zaga flanqueando la cubierta V8
    const buttressGrid = [];
    for (let i = 0; i <= 16; i++) {
      const t = i / 16;
      const x = lerp(ROOF_X_REAR, X_REAR + 0.02, t);
      const yIn = lerp(roofYEdge(ROOF_X_REAR), 0.835, Math.pow(t, 0.82));
      const zIn = side * lerp(roofZEdge(ROOF_X_REAR) - 0.02, 0.48, t);
      const yOut = beltYAt(x);
      const zOut = side * topEdgeZ(x);
      const row =
        side === 1
          ? [
              [x, yIn, zIn],
              [x, lerp(yIn, yOut, 0.45) + 0.012, lerp(zIn, zOut, 0.48)],
              [x, yOut, zOut],
            ]
          : [
              [x, yOut, zOut],
              [x, lerp(yIn, yOut, 0.45) + 0.012, lerp(zIn, zOut, 0.48)],
              [x, yIn, zIn],
            ];
      buttressGrid.push(row);
    }
    bodyPapaya.addGrid(buttressGrid, true);
  }

  // Parabrisas panorámico envolvente + limpiaparabrisas central vertical
  {
    const wsGrid = [];
    for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      const hw = lerp(roofZEdge(ROOF_X_FRONT) - 0.008, topEdgeZ(0.92) - 0.050, t);
      const row = [];
      for (let j = 0; j <= 18; j++) {
        const s = lerp(-1, 1, j / 18);
        const s2 = s * s;
        const xTop = roofFrontX(Math.abs(s));
        const xBot = 0.92 + (1 - s2) * 0.16;
        const x = lerp(xTop, xBot, t);
        const yC =
          lerp(roofYCenter(xTop) - 0.005, beltYAt(0.92) + 0.008, t) +
          Math.sin(t * Math.PI) * 0.028;
        row.push([x, yC - s2 * 0.026, s * hw]);
      }
      wsGrid.push(row);
    }
    glassCabin.addGrid(wsGrid, true);
    bodyTrimDark.addTube([1.05, 0.822, 0.0], [0.54, 1.135, 0.01], 0.007, 0.006, 6);
  }

  // Ventanillas laterales de las puertas diedras
  for (const side of [-1, 1]) {
    const winXs = [-0.36, -0.10, 0.18, 0.48, 0.70, 0.91];
    const winGrid = [];
    for (const x of winXs) {
      let yTop, zTopAbs;
      if (x >= ROOF_X_FRONT) {
        const u = (x - ROOF_X_FRONT) / (0.92 - ROOF_X_FRONT);
        yTop = lerp(roofYEdge(ROOF_X_FRONT) - 0.010, beltYAt(0.92) + 0.004, u) + Math.sin(u * Math.PI) * 0.022;
        zTopAbs = lerp(roofZEdge(ROOF_X_FRONT) - 0.010, topEdgeZ(0.92) - 0.050, u);
      } else {
        yTop = roofYEdge(x) - 0.010;
        zTopAbs = roofZEdge(x) - 0.010;
      }
      const yBot = beltYAt(x) + 0.004;
      const zBotAbs = topEdgeZ(x) - 0.046;
      winGrid.push([
        [x, yBot, side * zBotAbs],
        [x, lerp(yBot, yTop, 0.52), side * (lerp(zBotAbs, zTopAbs, 0.52) + 0.010)],
        [x, yTop, side * zTopAbs],
      ]);
    }
    glassCabin.addGrid(winGrid, side === -1);
  }

  // Luneta trasera plana inclinada mostrando el motor M838T V8 3.8L Biturbo
  {
    const engGlass = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      const x = lerp(-1.72, ROOF_X_REAR, t);
      const y = lerp(0.845, roofYCenter(ROOF_X_REAR) - 0.010, Math.pow(t, 0.85));
      const hw = lerp(0.45, roofZEdge(ROOF_X_REAR) - 0.025, t);
      const row = [];
      for (let j = 0; j <= 8; j++) {
        const s = lerp(-1, 1, j / 8);
        row.push([x, y - s * s * 0.012, s * hw]);
      }
      engGlass.push(row);
    }
    glassCabin.addGrid(engGlass, true);

    // Cubierta trasera de carbono entre la luneta del V8 y el borde Kamm-tail (-2.26 .. -1.72)
    const rearDeck = [];
    for (let i = 0; i <= 6; i++) {
      const x = lerp(X_REAR, -1.72, i / 6);
      const row = [];
      for (let j = 0; j <= 8; j++) {
        const z = lerp(-0.48, 0.48, j / 8);
        row.push([x, 0.838 - z * z * 0.015, z]);
      }
      rearDeck.push(row);
    }
    bodyCarbon.addGrid(rearDeck, true);
  }
}

// ============================================================================
// 5. ZAGA ABIERTA 650S GT3: REJILLA COMPLETA, DOBLE TIRA HORIZONTAL LED, ESCAPES MEDIO-ALTOS, DIFUSOR Y ALERÓN GT3
// ============================================================================
{
  // Marco perimetral y mejillas traseras en Naranja Papaya
  const rearTop = [];
  for (let iv = 0; iv <= 3; iv++) {
    const y = lerp(0.77, 0.832, iv / 3);
    const row = [];
    for (let iz = 0; iz <= 20; iz++) {
      const s = lerp(-1, 1, iz / 20);
      row.push([X_REAR - (1 - s * s) * 0.03, y, s * topEdgeZ(X_REAR)]);
    }
    rearTop.push(row);
  }
  bodyPapaya.addGrid(rearTop, true);

  for (const side of [-1, 1]) {
    const cheek = [];
    for (let iv = 0; iv <= 10; iv++) {
      const v = iv / 10;
      const y = lerp(0.22, 0.825, v);
      const zOut = side * flankZAbs(X_REAR, v);
      const zIn = side * Math.min(0.75, Math.abs(zOut) - 0.02);
      cheek.push(
        side > 0
          ? [
              [X_REAR - 0.015, y, zIn],
              [X_REAR, y, zOut],
            ]
          : [
              [X_REAR, y, zOut],
              [X_REAR - 0.015, y, zIn],
            ],
      );
    }
    bodyPapaya.addGrid(cheek, true);
  }

  // Gran panel de rejilla abierta trasera de lado a lado (rasgo icónico MP4-12C / 650S)
  bodyTrimDark.addBox(X_REAR - 0.01, X_REAR + 0.06, 0.35, 0.775, -0.77, 0.77);
  for (const gy of [0.42, 0.49, 0.56, 0.63, 0.70]) {
    bodyCarbon.addBox(X_REAR - 0.022, X_REAR + 0.01, gy - 0.004, gy + 0.004, -0.75, 0.75);
  }

  // PILOTOS TRASEROS HORIZONTALES DE DOBLE BARRA LED DEL 650S INTEGRADOS EN LA REJILLA
  for (const side of [-1, 1]) {
    const zIn = side * 0.38;
    const zOut = side * 0.755;
    const zA = Math.min(zIn, zOut),
      zB = Math.max(zIn, zOut);
    // Dos lamas horizontales rojas paralelas muy finas y nítidas
    taillights.addBox(X_REAR - 0.032, X_REAR - 0.005, 0.728, 0.744, zA, zB);
    taillights.addBox(X_REAR - 0.032, X_REAR - 0.005, 0.684, 0.700, zA, zB);
    // Pequeño puente exterior uniendo ambas barras
    taillights.addBox(
      X_REAR - 0.032,
      X_REAR - 0.005,
      0.684,
      0.744,
      side > 0 ? zB - 0.018 : zA,
      side > 0 ? zB : zA + 0.018,
    );
    // Tira ámbar/blanca fina entre las dos barras rojas
    headlights.addBox(X_REAR - 0.028, X_REAR - 0.006, 0.709, 0.718, side > 0 ? zA + 0.08 : zA, side > 0 ? zB : zB - 0.08);
  }

  // DOS CAÑONES DE ESCAPE CIRCULARES MEDIO-ALTOS SALIENDO A TRAVÉS DE LA REJILLA (Y = 0.53, Z = ±0.23)
  for (const side of [-1, 1]) {
    const ez = side * 0.23;
    const ey = 0.535;
    bodyCarbon.addTube([X_REAR + 0.05, ey, ez], [X_REAR - 0.028, ey, ez], 0.064, 0.062, 20, false);
    bodyMetal.addTube([X_REAR + 0.08, ey, ez], [X_REAR - 0.052, ey, ez], 0.050, 0.048, 20, false);
    bodyTrimDark.addTube([X_REAR + 0.06, ey, ez], [X_REAR - 0.048, ey, ez], 0.042, 0.041, 18, false);
  }
  // Luz central de lluvia FIA
  taillights.addBox(X_REAR - 0.035, X_REAR - 0.012, 0.39, 0.455, -0.028, 0.028);

  // Difusor trasero GT3 de 6 aletas + suelo plano
  {
    bodyCarbon.addBox(-1.66, X_FRONT - 0.16, 0.080, 0.100, -0.76, 0.76);
    const diffRamp = [];
    for (let ix = 0; ix <= 10; ix++) {
      const t = ix / 10;
      const x = lerp(-1.66, X_REAR - 0.045, t);
      const y = lerp(0.082, 0.348, t * t * 0.62 + t * 0.38);
      diffRamp.push([
        [x, y, -0.76],
        [x, y, 0.76],
      ]);
    }
    bodyCarbon.addGrid(diffRamp, true);
    bodyCarbon.addBox(X_REAR - 0.052, X_REAR + 0.01, 0.338, 0.360, -0.77, 0.77);

    for (const fz of [-0.65, -0.43, -0.21, 0.21, 0.43, 0.65]) {
      const finRings = [];
      for (let ix = 0; ix <= 6; ix++) {
        const t = ix / 6;
        const x = lerp(-1.60, X_REAR - 0.058, t);
        const yTop = lerp(0.088, 0.345, t * t * 0.62 + t * 0.38);
        const yBot = lerp(0.080, 0.125, t * t);
        finRings.push([
          [x, yBot, fz - 0.0055],
          [x, yTop, fz - 0.0055],
          [x, yTop, fz + 0.0055],
          [x, yBot, fz + 0.0055],
        ]);
      }
      bodyCarbon.addLoft(finRings, true, true);
    }
  }

  // ALERÓN TRASERO 650S GT3 (soportes inferiores rectos de aluminio negro/carbono anclados a la zaga + grandes endplates)
  {
    const wingY = 1.155;
    const wingHalfZ = 0.96;
    const chord = 0.295;
    const wingRings = [];
    for (let j = 0; j <= 26; j++) {
      const s = lerp(-1, 1, j / 26);
      const z = s * wingHalfZ;
      const sweep = s * s * 0.025;
      const ring = [];
      for (let k = 0; k < 14; k++) {
        const a = (k / 14) * Math.PI * 2;
        const u = 0.5 * (1 - Math.cos(a));
        const thick = 0.016 * Math.sin(u * Math.PI) * (1 - 0.3 * u);
        const yOff = (a <= Math.PI ? thick : -thick * 0.7) + u * 0.038;
        ring.push([-1.98 - u * chord - sweep, wingY + yOff, z]);
      }
      wingRings.push(ring);
    }
    bodyCarbon.addLoft(wingRings, true, true);

    for (const side of [-1, 1]) {
      const sz = side * 0.30;
      // Pilón inferior inclinado hacia atrás típico del 650S GT3 (anclado por debajo del ala)
      const pylonPoly = [
        [-1.92, 0.835],
        [-2.04, 1.155],
        [-2.20, 1.168],
        [-2.10, 0.835],
      ];
      bodyCarbon.addLoft(
        [
          pylonPoly.map(([x, y]) => [x, y, sz - 0.009]),
          pylonPoly.map(([x, y]) => [x, y, sz + 0.009]),
        ],
        true,
        true,
      );
      bodyMetal.addBox(-2.12, -1.91, 0.832, 0.852, sz - 0.015, sz + 0.015);

      // Endplates rectangulares barridos del 650S GT3 con ranuras inferiores
      const ez = side * wingHalfZ;
      const epPoly = [
        [-1.93, 1.07],
        [-1.96, 1.215],
        [-2.35, 1.228],
        [-2.38, 0.99],
        [-2.16, 0.99],
        [-2.08, 1.05],
      ];
      bodyCarbon.addLoft(
        [
          epPoly.map(([x, y]) => [x, y, ez - 0.0065]),
          epPoly.map(([x, y]) => [x, y, ez + 0.0065]),
        ],
        true,
        true,
      );
    }
  }
}
}
