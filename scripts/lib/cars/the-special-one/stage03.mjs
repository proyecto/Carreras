import fs from "fs";
import path from "path";
import { PrimBuilder } from "../../glb/prim-builder.mjs";
import { clamp, lerp, smoothstep, evalCurve } from "../../glb/math.mjs";
import { exportCarGlb } from "../index.mjs";

export function stage03(ctx) {
  const { bodyPearl, bodyBlue, bodyGold, bodyCarbon, glassCab, headlights, taillights, wheelTire, wheelRim, wheelBrakeDisc, bodyInterior, bodyHarnesses, bodyMetal, bodyCalipersGold, bodyMirrorGlass, wheelAccentGold, bodyIndicators, wheelAccentRed, wheelAccentBlue, wheelSidewallYellow, X_REAR, X_FRONT, WHEEL_R, HUBS, HW_CURVE, BELT_Y_CURVE, beltYAt, SIDE_TOP_Z_OFFSET, hoodEdgeZ, hoodSurfaceY, FLOOR_Y_CURVE, deckCenterY, ROOF_Y_CURVE, ROOF_HW_CURVE, wheelArchCutY } = ctx;

// ---- 6. TRASERA ESCULPIDA ESTILO GT3 MUSCLE (Pilotos tri-barra, panel carbono, difusor alto y alerón desde pilares C) ----
{
  // Helper para curva X trasera (envuelve suavemente las esquinas hacia los pasos de rueda)
  function rearWrapX(z, y) {
    const hw = evalCurve(HW_CURVE, X_REAR); // ~0.82
    const zn = clamp(Math.abs(z) / hw, 0, 1);
    // Curvatura envolvente en las esquinas + concavidad elegante en la zona de pilotos (y=0.62..0.84)
    const cornerCurve = zn * zn * 0.14;
    const coveRecess =
      -0.045 *
      Math.sin(clamp((y - 0.56) / 0.3, 0, 1) * Math.PI) *
      (1 - zn * 0.35);
    // El labio superior sobresale un poco hacia atrás (visera) y el paragolpes inferior vuelve a salir
    const upperLip = -0.035 * smoothstep(0.76, 0.88, y);
    return X_REAR + cornerCurve - coveRecess + upperLip;
  }

  // 6a. Superficie trasera pintada (Blanco Perla + franja Azul Real + ribetes Oro)
  // Banda superior (labio/visera y=0.78..0.89) y paragolpes medio pintado (y=0.38..0.60)
  function buildRearPaintedBand(y0, y1, ny, zA, zB, nz, targetPrim) {
    const grid = [];
    for (let iv = 0; iv <= ny; iv++) {
      const v = iv / ny;
      const y = lerp(y0, y1, v);
      const row = [];
      for (let j = 0; j <= nz; j++) {
        const z = lerp(zA, zB, j / nz);
        const x = rearWrapX(z, y);
        row.push([x, y, z]);
      }
      grid.push(row);
    }
    targetPrim.addGrid(grid, true);
  }

  const hwR = 0.855;
  // Labio superior continuo (y = 0.78 .. 0.895) en Blanco Perla limpio
  buildRearPaintedBand(0.78, 0.895, 4, -hwR, hwR, 18, bodyPearl);

  // Esquinas pintadas envolviendo el lateral de los pilotos (y = 0.56 .. 0.78, |z| = 0.77 .. 0.865)
  buildRearPaintedBand(0.56, 0.78, 4, -0.865, -0.775, 3, bodyPearl);
  buildRearPaintedBand(0.56, 0.78, 4, 0.775, 0.865, 3, bodyPearl);

  // Paragolpes medio pintado esculpido (y = 0.36 .. 0.58) bajo los pilotos
  buildRearPaintedBand(0.36, 0.58, 5, -0.88, -0.34, 8, bodyPearl);
  buildRearPaintedBand(0.36, 0.58, 5, 0.34, 0.88, 8, bodyPearl);
  // Banda estrecha superior del paragolpes sobre el hueco central de matrícula (y = 0.51 .. 0.58)
  buildRearPaintedBand(0.51, 0.58, 2, -0.34, 0.34, 10, bodyPearl);

  // 6b. Centro del portón en Blanco Perla carrocería (rompe el panel negro) + 2 nichos compactos de carbono solo tras los pilotos
  {
    // Portón central pintado en Blanco Perla (z = -0.485 .. +0.485, y = 0.575 .. 0.785)
    buildRearPaintedBand(0.575, 0.785, 5, -0.485, 0.485, 12, bodyPearl);

    // Dos nichos oscuros compactos de carbono únicamente detrás de los módulos laterales de pilotos (|z| = 0.485 .. 0.78)
    for (const side of [-1, 1]) {
      const zA = side === -1 ? -0.78 : 0.485;
      const zB = side === -1 ? -0.485 : 0.78;
      const grid = [];
      for (let iv = 0; iv <= 5; iv++) {
        const y = lerp(0.58, 0.785, iv / 5);
        const row = [];
        for (let j = 0; j <= 6; j++) {
          const z = lerp(zA, zB, j / 6);
          const x = rearWrapX(z, y) + 0.026;
          row.push([x, y, z]);
        }
        grid.push(row);
      }
      bodyCarbon.addGrid(grid, true);
    }

    // Emblema dorado "My Lord" sobre el centro blanco del portón
    bodyGold.addBox(X_REAR - 0.012, X_REAR + 0.018, 0.645, 0.695, -0.065, 0.065);
  }

  // 6c. Firma luminosa trasera original "My Lord": barra horizontal LED continua + extremos en C invertida
  {
    // Barra horizontal superior continua de lado a lado (z = -0.76 .. +0.76) siguiendo la curvatura rearWrapX
    const barRings = [];
    const N_BAR = 24;
    const yBarBot = 0.722;
    const yBarTop = 0.754;
    for (let j = 0; j <= N_BAR; j++) {
      const z = lerp(-0.76, 0.76, j / N_BAR);
      const xF = rearWrapX(z, 0.738) - 0.004;
      const xB = xF + 0.032;
      barRings.push([
        [xB, yBarBot, z],
        [xF, yBarBot, z],
        [xF, yBarTop, z],
        [xB, yBarTop, z],
      ]);
    }
    taillights.addLoft(barRings, true, true);

    // Módulos laterales en C invertida (cierran el extremo exterior y vuelven hacia adentro como segunda hoja LED)
    for (const side of [-1, 1]) {
      const zOut = side * 0.752;
      const zIn = side * 0.50;
      const zHalf = 0.014;
      // Tramo vertical exterior fino conectando barra superior (0.74) con hoja inferior (0.625)
      const xTop = rearWrapX(zOut, 0.738) - 0.004;
      const xBot = rearWrapX(zOut, 0.625) - 0.004;
      taillights.addLoft(
        [
          [
            [xBot + 0.030, 0.618, zOut - zHalf],
            [xBot + 0.030, 0.618, zOut + zHalf],
            [xBot, 0.618, zOut + zHalf],
            [xBot, 0.618, zOut - zHalf],
          ],
          [
            [xTop + 0.030, 0.742, zOut - zHalf],
            [xTop + 0.030, 0.742, zOut + zHalf],
            [xTop, 0.742, zOut + zHalf],
            [xTop, 0.742, zOut - zHalf],
          ],
        ],
        true,
        true,
      );

      // Hoja horizontal inferior envolvente en C invertida (zOut -> zIn)
      const lowRings = [];
      for (let j = 0; j <= 8; j++) {
        const z = lerp(Math.min(zIn, zOut), Math.max(zIn, zOut), j / 8);
        const xF = rearWrapX(z, 0.630) - 0.004;
        const xB = xF + 0.030;
        lowRings.push([
          [xB, 0.618, z],
          [xF, 0.618, z],
          [xF, 0.642, z],
          [xB, 0.642, z],
        ]);
      }
      taillights.addLoft(lowRings, true, true);
    }
  }

  // 6d. Hueco trapezoidal central de carbono en el paragolpes (y = 0.34 .. 0.51, z = -0.35 .. +0.35)
  {
    const grid = [];
    for (let iv = 0; iv <= 3; iv++) {
      const t = iv / 3;
      const y = lerp(0.34, 0.51, t);
      const halfW = lerp(0.36, 0.27, t); // Trapecio más ancho abajo
      const row = [];
      for (let j = 0; j <= 8; j++) {
        const z = lerp(-halfW, halfW, j / 8);
        const x = rearWrapX(z, y) + 0.055;
        row.push([x, y, z]);
      }
      grid.push(row);
    }
    bodyCarbon.addGrid(grid, true);
    // Marco superior del hueco de carbono
    bodyCarbon.addBox(X_REAR + 0.01, X_REAR + 0.07, 0.495, 0.522, -0.31, 0.31);
    // Luz de lluvia FIA central en la parte superior del hueco
    taillights.addBox(
      X_REAR + 0.018,
      X_REAR + 0.055,
      0.445,
      0.495,
      -0.036,
      0.036,
    );
  }

  // 6e. DIFUSOR TRASERO GT3 MASIVO DE CARBONO (arco superior + 6 aletas verticales altas + salidas laterales)
  {
    // Arco estructural superior de carbono bordeando el difusor de lado a lado
    bodyCarbon.addBox(X_REAR - 0.01, X_REAR + 0.08, 0.32, 0.375, -0.84, 0.84);
    // Suelo profundo y rampa ascendente del difusor
    const diffGrid = [];
    for (let ix = 0; ix <= 6; ix++) {
      const t = ix / 6;
      const x = lerp(-1.72, X_REAR - 0.04, t);
      const y = lerp(0.085, 0.325, t * t * 0.7 + t * 0.3);
      diffGrid.push([
        [x, y, -0.84],
        [x, y, 0.84],
      ]);
    }
    bodyCarbon.addGrid(diffGrid, true);

    // Laterales envolventes del difusor en carbono (enmarcando las salidas tras las ruedas)
    for (const side of [-1, 1]) {
      const zIn = side * 0.78;
      const zOut = side * 0.88;
      const zMin = Math.min(zIn, zOut),
        zMax = Math.max(zIn, zOut);
      bodyCarbon.addBox(X_REAR + 0.01, X_REAR + 0.14, 0.09, 0.38, zMin, zMax);
    }

    // 6 aletas verticales altas y afiladas del difusor GT3
    const finZs = [-0.62, -0.38, -0.14, 0.14, 0.38, 0.62];
    for (const fz of finZs) {
      bodyCarbon.addBox(
        X_REAR - 0.055,
        -1.78,
        0.072,
        0.335,
        fz - 0.013,
        fz + 0.013,
      );
      // Borde dorado sutil en las 2 aletas exteriores
      if (Math.abs(fz) > 0.55) {
        bodyGold.addBox(
          X_REAR - 0.062,
          X_REAR - 0.045,
          0.076,
          0.325,
          fz - 0.011,
          fz + 0.011,
        );
      }
    }

    // Salidas de escape de competición (doble tubo inclinado lateral derecho e izquierdo bajo el arco)
    for (const side of [-1, 1]) {
      bodyMetal.addTube(
        [-2.05, 0.28, side * 0.68],
        [X_REAR - 0.04, 0.25, side * 0.73],
        0.034,
        0.034,
        12,
        false,
      );
    }
  }

  // 6f. ALERÓN TRASERO COMPACTO DE PEDESTAL BAJO CON ALETAS BARRIDAS (estilo Performance Pack)
  {
    const wingY = 1.005;
    const wingX0 = -2.29; // Borde de fuga
    const wingX1 = -2.06; // Borde de ataque
    const wingHalfZ = 0.775;

    // Perfil alar compacto, bajo, curvado y con espesor limpio (loft cerrado en sección)
    const airfoilRings = [];
    for (let j = 0; j <= 18; j++) {
      const s = lerp(-1, 1, j / 18);
      const z = s * wingHalfZ;
      const camberY = (1 - s * s) * 0.018;
      const sweepX = s * s * 0.036;
      const yMid = wingY + camberY;
      const xLead = wingX1 - sweepX;
      const xTrail = wingX0 - sweepX;
      const xMid = lerp(xLead, xTrail, 0.48);
      airfoilRings.push([
        [xLead, yMid - 0.004, z],
        [xMid, yMid + 0.014, z],
        [xTrail, yMid + 0.022, z],
        [xTrail, yMid + 0.008, z],
        [xMid, yMid - 0.008, z],
      ]);
    }
    bodyCarbon.addLoft(airfoilRings, true, true);

    // Dos pedestales cortos e inclinados desde el maletero directamente bajo el ala
    for (const side of [-1, 1]) {
      const sz = side * 0.34;
      const pedRings = [
        // Base apoyada sobre el maletero (y=0.885)
        [
          [-2.0, 0.885, sz - 0.028],
          [-2.0, 0.885, sz + 0.028],
          [-2.17, 0.885, sz + 0.024],
          [-2.17, 0.885, sz - 0.024],
        ],
        // Cuerpo inclinado hacia atrás integrándose bajo el perfil alar (y=1.005)
        [
          [-2.08, 1.005, sz - 0.022],
          [-2.08, 1.005, sz + 0.022],
          [-2.23, 1.005, sz + 0.018],
          [-2.23, 1.005, sz - 0.018],
        ],
      ];
      bodyCarbon.addLoft(pedRings, true, true);
    }

    // Dos aletas laterales esculpidas en flecha (winglets inclinadas hacia fuera como en la foto)
    for (const side of [-1, 1]) {
      const zIn = side * (wingHalfZ - 0.018);
      const zOut = side * (wingHalfZ + 0.048);
      const wThick = 0.014;
      const wingletRings = [
        // Cara interior unida al extremo del ala y bajando al borde del maletero
        [
          [-1.95, 0.905, zIn],
          [-2.16, 0.915, zIn],
          [-2.34, 1.045, zIn + side * 0.012],
          [-2.09, 1.032, zIn + side * 0.008],
        ],
        // Cara exterior ligeramente abierta hacia afuera (~20°)
        [
          [-1.95, 0.905, zIn + side * wThick],
          [-2.16, 0.915, zIn + side * wThick],
          [-2.34, 1.045, zOut],
          [-2.09, 1.032, zOut - side * 0.006],
        ],
      ];
      bodyCarbon.addLoft(wingletRings, true, true);
    }
  }
}

// ---- 7. TALONERAS LATERALES DE CARBONO + SUELO PLANO + ESPEJOS ----
{
  // Fondo plano integral
  bodyCarbon.addBox(-2.2, 2.22, 0.065, 0.092, -0.84, 0.84);

  // Taloneras laterales de carbono con aleta vertical
  for (const side of [-1, 1]) {
    const zMin = side === 1 ? 0.82 : -0.965;
    const zMax = side === 1 ? 0.965 : -0.82;
    bodyCarbon.addBox(-0.92, 0.98, 0.072, 0.135, zMin, zMax);
    // Aleta vertical trasera ante rueda posterior
    bodyCarbon.addBox(
      -0.96,
      -0.82,
      0.075,
      0.27,
      side === 1 ? 0.94 : -0.965,
      side === 1 ? 0.965 : -0.94,
    );
  }

  // Espejos retrovisores aerodinámicos redondeados en gota de agua (estilo Mustang GT3)
  for (const side of [-1, 1]) {
    // Brazo perfilado aerodinámico desde la puerta hacia afuera y arriba
    const stalkRings = [];
    for (let k = 0; k <= 4; k++) {
      const t = k / 4;
      const sx = lerp(0.5, 0.45, t);
      const sy = lerp(0.805, 0.895, t);
      const sz = side * lerp(0.835, 0.965, t);
      const rx = lerp(0.038, 0.026, t);
      const ry = lerp(0.016, 0.013, t);
      const ring = [];
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        ring.push([sx + Math.cos(a) * rx, sy + Math.sin(a) * ry, sz]);
      }
      stalkRings.push(ring);
    }
    bodyCarbon.addLoft(stalkRings, true, false);

    // Carcasa aerodinámica redondeada en gota de agua (loft elíptico de 16 segmentos, más ancha por delante y afilada hacia la punta exterior)
    const capStations = [
      // [tZ, xCenter, yCenter, rX, rY]
      [0.0, 0.455, 0.905, 0.022, 0.018],
      [0.18, 0.452, 0.912, 0.068, 0.046],
      [0.5, 0.436, 0.916, 0.078, 0.05],
      [0.8, 0.412, 0.914, 0.058, 0.04],
      [1.0, 0.392, 0.91, 0.012, 0.01],
    ];
    const zStart = side * 0.925;
    const zEnd = side * 1.115;
    const capRings = [];
    const M_SEGS = 16;
    for (const [tz, cx, cy, rx, ry] of capStations) {
      const z = lerp(zStart, zEnd, tz);
      const ring = [];
      for (let i = 0; i < M_SEGS; i++) {
        const a = (i / M_SEGS) * Math.PI * 2;
        // Perfil más afilado delante (+X) y plano atrás (-X) para alojar el cristal del espejo
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const dx = ca >= 0 ? ca * rx * 1.15 : ca * rx * 0.72;
        const dy = sa * ry;
        ring.push([cx + dx, cy + dy, z]);
      }
      capRings.push(ring);
    }
    // Invertimos orden en lado izquierdo para mantener normales hacia afuera
    bodyPearl.addLoft(
      side === 1 ? capRings : capRings.slice().reverse(),
      true,
      true,
    );

    // Tira fina de intermitente LED ámbar integrada en el borde delantero de la carcasa
    bodyIndicators.addTube(
      [0.515, 0.912, side * 0.975],
      [0.468, 0.912, side * 1.078],
      0.006,
      0.005,
      8,
    );

    // Cristal de espejo ovalado empotrado en la cara trasera (-X)
    const glassZ0 = side * 0.955;
    const glassZ1 = side * 1.085;
    const gRings = [];
    for (let k = 0; k <= 4; k++) {
      const u = k / 4;
      const z = lerp(glassZ0, glassZ1, u);
      const x = lerp(0.402, 0.372, u);
      const halfH =
        Math.sin(clamp(u * 0.85 + 0.08, 0.08, 0.92) * Math.PI) * 0.036;
      gRings.push([
        [x - 0.004, 0.914 - halfH, z],
        [x - 0.004, 0.914 + halfH, z],
      ]);
    }
    bodyMirrorGlass.addGrid(gRings, side === -1);
  }
}
}
