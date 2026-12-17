import fs from "fs";
import path from "path";
import { PrimBuilder } from "../../glb/prim-builder.mjs";
import { clamp, lerp, smoothstep, evalCurve } from "../../glb/math.mjs";
import { exportCarGlb } from "../index.mjs";

export function stage03(ctx) {
  const { bodyWhite, bodyStripe, bodyOrange, bodyCarbon, glassCab, headlights, taillights, wheelTire, wheelRim, wheelBrakeDisc, bodyInterior, bodyMetal, bodyGold, bodyMirrorGlass, wheelSidewallYellow, bodyRedAccent, X_REAR, X_FRONT, WHEEL_R, RIDE_DROP, HUBS, HW_CURVE, hwAt, beltYAt, SIDE_TOP_Z_OFFSET, topEdgeZ, hoodVentDepth, hoodSurfaceY, ROOF_X0, ROOF_X1, roofYCenter, roofYEdge, roofZEdge, wheelArchCutY } = ctx;

// ---- 5. ZAGA GT3 2026: REJILLA ABIERTA DE LADO A LADO, FIRMA LED FINA, DIFUSOR ALTO, ESCAPES ALTOS Y ALERÓN SWAN-NECK ----
{
  // Marco exterior fino en Blanco (labio superior + pilares laterales envolviendo la zaga abierta)
  bodyWhite.addBox(X_REAR - 0.015, X_REAR + 0.06, 0.778, 0.832, -0.90, 0.90);
  for (const side of [-1, 1]) {
    bodyWhite.addBox(X_REAR - 0.015, X_REAR + 0.06, 0.36, 0.785, side * 0.835, side * 0.90);
  }

  // Gran rejilla oscura de evacuación de calor de lado a lado (z = -0.84 .. +0.84, y = 0.42 .. 0.78)
  bodyCarbon.addBox(X_REAR + 0.025, X_REAR + 0.075, 0.415, 0.78, -0.845, 0.845);
  // 5 lamas horizontales finas de carbono dando profundidad real a la rejilla abierta
  for (const gy of [0.47, 0.535, 0.60, 0.665, 0.72]) {
    bodyCarbon.addBox(X_REAR - 0.008, X_REAR + 0.032, gy - 0.006, gy + 0.006, -0.835, 0.835);
  }
  // 2 refuerzos verticales finos interiores de carbono en la rejilla
  for (const gz of [-0.46, 0.46]) {
    bodyCarbon.addBox(X_REAR - 0.006, X_REAR + 0.032, 0.42, 0.775, gz - 0.008, gz + 0.008);
  }

  // Firma LED horizontal muy estrecha en 2 módulos segmentados integrada en el borde superior (y = 0.746 .. 0.768)
  for (const side of [-1, 1]) {
    const segs = [
      [0.14, 0.34],
      [0.37, 0.58],
      [0.61, 0.825],
    ];
    for (const [z0, z1] of segs) {
      const za = side * z0;
      const zb = side * z1;
      taillights.addBox(X_REAR - 0.024, X_REAR + 0.012, 0.746, 0.768, za, zb);
    }
    // Pequeño módulo blanco fino de marcha atrás bajo el segmento interior
    headlights.addBox(X_REAR - 0.018, X_REAR + 0.012, 0.718, 0.732, side * 0.14, side * 0.28);
  }
  // Luz de lluvia FIA vertical central
  taillights.addBox(X_REAR - 0.022, X_REAR + 0.012, 0.52, 0.62, -0.022, 0.022);

  // Dos salidas de escape de titanio ALTAS integradas por encima del difusor (sin cortar el túnel central)
  for (const side of [-1, 1]) {
    const ez = side * 0.34;
    const ey = 0.495;
    // Aro/alojamiento de carbono en la rejilla
    bodyCarbon.addTube([X_REAR + 0.04, ey, ez], [X_REAR - 0.022, ey, ez], 0.068, 0.066, 18, false);
    // Tubo de escape de titanio sobresaliendo limpio sobre el arco del difusor
    bodyMetal.addTube([X_REAR + 0.08, ey, ez], [X_REAR - 0.055, ey, ez], 0.052, 0.050, 18, false);
  }

  // Difusor trasero GT3 ALTO (hasta y = 0.415 m) con túnel central despejado y 6 aletas verticales finas y afiladas
  {
    // Arco estructural superior de carbono sobre el difusor
    bodyCarbon.addBox(X_REAR - 0.025, X_REAR + 0.055, 0.395, 0.432, -0.86, 0.86);
    // Rampa profunda ascendente del difusor
    const diffGrid = [];
    for (let ix = 0; ix <= 8; ix++) {
      const t = ix / 8;
      const x = lerp(-1.72, X_REAR - 0.025, t);
      const y = lerp(0.078, 0.405, t * t * 0.65 + t * 0.35);
      diffGrid.push([
        [x, y, -0.84],
        [x, y, 0.84],
      ]);
    }
    bodyCarbon.addGrid(diffGrid, true);
    // Paredes exteriores laterales del difusor
    for (const side of [-1, 1]) {
      bodyCarbon.addBox(X_REAR - 0.02, -1.74, 0.072, 0.415, side * 0.835, side * 0.865);
    }
    // 6 aletas verticales muy finas y afiladas (0.012 m) subiendo hasta y = 0.405 m
    for (const fz of [-0.66, -0.40, -0.14, 0.14, 0.40, 0.66]) {
      bodyCarbon.addBox(X_REAR - 0.058, -1.76, 0.068, 0.405, fz - 0.006, fz + 0.006);
    }
  }

  // Alerón trasero GT3 2026 con soportes CUELLO DE CISNE (swan-neck por arriba) y ENDPLATES POLIGONALES CON RECORTE INFERIOR
  {
    const wingY = 1.115;
    const wingHalfZ = 0.96;
    const chord = 0.31;
    const wingRings = [];
    const N_SPAN = 24;
    const N_AIRFOIL = 12;
    for (let j = 0; j <= N_SPAN; j++) {
      const s = lerp(-1, 1, j / N_SPAN);
      const z = s * wingHalfZ;
      const camber = (1 - s * s) * 0.020;
      const sweep = s * s * 0.028;
      const ring = [];
      for (let k = 0; k < N_AIRFOIL; k++) {
        const a = (k / N_AIRFOIL) * Math.PI * 2;
        const u = 0.5 * (1 - Math.cos(a));
        const thick = 0.017 * Math.sin(u * Math.PI) * (1 - 0.35 * u);
        const yOff = (a <= Math.PI ? thick : -thick * 0.65) + u * 0.032;
        const x = -2.04 - u * chord - sweep;
        const y = wingY + yOff + camber;
        ring.push([x, y, z]);
      }
      wingRings.push(ring);
    }
    bodyCarbon.addLoft(wingRings, true, true);

    for (const side of [-1, 1]) {
      const sz = side * 0.38;
      // Soporte curvado CUELLO DE CISNE (swan-neck) que nace en la cola, sube por encima del ala y la sujeta desde ARRIBA
      const swanPts = [
        [-1.94, 0.82, sz],
        [-1.96, 0.95, sz],
        [-2.00, 1.09, sz],
        [-2.06, 1.195, sz], // Codo superior por encima del perfil alar
        [-2.17, 1.192, sz],
        [-2.20, 1.132, sz], // Bajada final sujetando la cara superior del ala
      ];
      for (let k = 0; k < swanPts.length - 1; k++) {
        const pA = swanPts[k];
        const pB = swanPts[k + 1];
        // Perfil plano aerodinámico fino en Z (1.4 cm) y ancho en X (5.5 cm)
        const rA = [
          [pA[0] + 0.028, pA[1], pA[2] - 0.008],
          [pA[0] + 0.028, pA[1], pA[2] + 0.008],
          [pA[0] - 0.028, pA[1], pA[2] + 0.008],
          [pA[0] - 0.028, pA[1], pA[2] - 0.008],
        ];
        const rB = [
          [pB[0] + 0.028, pB[1], pB[2] - 0.008],
          [pB[0] + 0.028, pB[1], pB[2] + 0.008],
          [pB[0] - 0.028, pB[1], pB[2] + 0.008],
          [pB[0] - 0.028, pB[1], pB[2] - 0.008],
        ];
        bodyCarbon.addLoft([rA, rB], true, true);
      }
      // Herraje metálico de sujeción superior sobre el ala
      bodyMetal.addBox(-2.24, -2.14, 1.125, 1.158, sz - 0.014, sz + 0.014);

      // Endplate POLIGONAL / ANGULOSO 2026 con recorte inferior trasero (cutout aerodinámico)
      const ez = side * wingHalfZ;
      const poly2D = [
        [-1.96, 1.01], // Borde de ataque inferior
        [-2.02, 1.22], // Esquina superior delantera
        [-2.39, 1.25], // Esquina superior trasera (más alta)
        [-2.42, 1.08], // Borde de fuga superior
        [-2.26, 1.06], // Escalón del recorte inferior trasero (cutout)
        [-2.22, 0.96], // Base inferior trasera recortada
        [-2.02, 0.96], // Base inferior delantera
      ];
      const epIn = poly2D.map(([x, y]) => [x, y, ez - 0.008]);
      const epOut = poly2D.map(([x, y]) => [x, y, ez + 0.008]);
      bodyCarbon.addLoft([epIn, epOut], true, true);
    }
  }
}

// ---- 6. ESPEJOS NARANJA FLÚOR SOBRE BRAZOS ALTOS + SUELO PLANO ----
{
  bodyCarbon.addBox(-2.22, 2.24, 0.065, 0.09, -0.88, 0.88);
  for (const side of [-1, 1]) {
    // Brazo aerodinámico de carbono con perfil de ala anclado más bajo en la puerta
    const armRings = [];
    for (let k = 0; k <= 5; k++) {
      const t = k / 5;
      const ax = lerp(0.56, 0.48, t);
      const ay = lerp(0.685, 0.805, t) + Math.sin(t * Math.PI) * 0.012;
      const az = side * lerp(0.87, 1.03, t);
      const chordX = lerp(0.068, 0.048, t);
      const thickY = lerp(0.013, 0.010, t);
      const ring = [];
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        ring.push([ax + Math.cos(a) * chordX, ay + Math.sin(a) * thickY, az]);
      }
      armRings.push(ring);
    }
    bodyCarbon.addLoft(
      side === 1 ? armRings : armRings.slice().reverse(),
      true,
      false,
    );

    // Carcasa aerodinámica redondeada de carbono en gota de agua
    const mRings = [];
    for (let k = 0; k <= 4; k++) {
      const t = k / 4;
      const z = side * lerp(0.985, 1.135, t);
      const rX = Math.sin(clamp(t * 0.85 + 0.08, 0.08, 0.92) * Math.PI) * 0.072;
      const rY = Math.sin(clamp(t * 0.85 + 0.08, 0.08, 0.92) * Math.PI) * 0.042;
      const ring = [];
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2;
        const ca = Math.cos(a);
        const dx = ca >= 0 ? ca * rX * 1.15 : ca * rX * 0.72;
        ring.push([0.485 + dx, 0.815 + Math.sin(a) * rY, z]);
      }
      mRings.push(ring);
    }
    bodyCarbon.addLoft(
      side === 1 ? mRings : mRings.slice().reverse(),
      true,
      true,
    );
    // Cristal espejo retrovisor opaco encajado en la boca trasera de la carcasa
    bodyMirrorGlass.addBox(
      0.428,
      0.436,
      0.788,
      0.842,
      side * 1.00,
      side * 1.105,
    );
  }
}

// ---- 7. HABITÁCULO GT3 SELLADO (asientos baquet, volante GT3, jaula, pasos de rueda cerrados) ----
{
  bodyInterior.addBox(-0.78, 0.88, 0.1, 0.145, -0.76, 0.76);
  bodyInterior.addBox(-0.82, -0.74, 0.14, 0.82, -0.74, 0.74); // Mamparo motor
  bodyInterior.addBox(-0.74, 0.82, 0.14, 0.4, -0.13, 0.13); // Túnel central
  bodyCarbon.addBox(0.36, 0.88, 0.56, 0.75, -0.74, 0.74); // Salpicadero carbono
  // Pantalla digital GT3 tras el volante (fondo negro mate para que #hdash encaje exacto)
  bodyCarbon.addBox(0.34, 0.39, 0.74, 0.845, -0.492, -0.268);
  bodyInterior.addBox(0.335, 0.342, 0.748, 0.836, -0.484, -0.276);

  // Dos asientos baquet FIA de carbono (piloto z=-0.38, copiloto z=+0.38)
  for (const sz of [-0.38, 0.38]) {
    bodyCarbon.addBox(-0.46, 0.08, 0.16, 0.25, sz - 0.21, sz + 0.21);
    bodyCarbon.addBox(-0.66, -0.44, 0.2, 0.9, sz - 0.21, sz + 0.21);
    bodyInterior.addBox(-0.42, 0.06, 0.22, 0.27, sz - 0.17, sz + 0.17);
    bodyInterior.addBox(-0.56, -0.43, 0.26, 0.86, sz - 0.17, sz + 0.17);
    // Orejeras HANS
    for (const side of [-1, 1]) {
      bodyCarbon.addBox(
        -0.64,
        -0.38,
        0.7,
        0.89,
        sz + side * 0.18,
        sz + side * 0.22,
      );
      bodyRedAccent.addTube(
        [-0.68, 0.64, sz + side * 0.1],
        [-0.36, 0.32, sz + side * 0.03],
        0.02,
        0.018,
        6,
      );
    }
  }

  // Volante GT3 de mariposa esculpido (empuñaduras curvas, radios abiertos, buje central y levas)
  {
    const wx = 0.175, wy = 0.655, wz = -0.38;
    // Columna de dirección + quick-release metálico
    bodyMetal.addTube([0.46, 0.62, wz], [wx + 0.02, wy, wz], 0.022, 0.02, 10);
    bodyMetal.addTube([wx + 0.03, wy, wz], [wx - 0.015, wy, wz], 0.032, 0.028, 12);
    // Placa central compacta de carbono (deja completamente libre la vista de la pantalla DDU)
    bodyCarbon.addBox(wx - 0.014, wx + 0.012, wy - 0.042, wy + 0.042, wz - 0.072, wz + 0.072);
    // Empuñaduras laterales ergonómicas curvas (alcántara oscura) en 3 tramos por lado
    for (const s of [-1, 1]) {
      bodyInterior.addTube([wx, wy - 0.088, wz + s * 0.125], [wx, wy - 0.035, wz + s * 0.148], 0.016, 0.018, 8);
      bodyInterior.addTube([wx, wy - 0.035, wz + s * 0.148], [wx, wy + 0.035, wz + s * 0.148], 0.018, 0.018, 8);
      bodyInterior.addTube([wx, wy + 0.035, wz + s * 0.148], [wx, wy + 0.085, wz + s * 0.122], 0.018, 0.016, 8);
      // Radios superior e inferior de carbono conectando las empuñaduras al buje
      bodyCarbon.addTube([wx, wy + 0.082, wz + s * 0.122], [wx, wy + 0.032, wz + s * 0.055], 0.013, 0.013, 6);
      bodyCarbon.addTube([wx, wy - 0.085, wz + s * 0.125], [wx, wy - 0.032, wz + s * 0.055], 0.013, 0.013, 6);
      // Levas de cambio secuencial metálicas detrás del volante
      bodyMetal.addBox(wx + 0.026, wx + 0.036, wy - 0.025, wy + 0.035, wz + s * 0.085, wz + s * 0.132);
    }
    // Puente inferior curvo (el superior queda abierto tipo GT3/F1 para no tapar el DDU)
    bodyCarbon.addTube([wx, wy - 0.085, wz - 0.122], [wx, wy - 0.095, wz], 0.013, 0.013, 6);
    bodyCarbon.addTube([wx, wy - 0.095, wz], [wx, wy - 0.085, wz + 0.122], 0.013, 0.013, 6);
    // Botonera / diales rotativos GT3 en la placa central
    bodyRedAccent.addBox(wx - 0.022, wx - 0.012, wy + 0.012, wy + 0.028, wz - 0.058, wz - 0.042);
    bodyGold.addBox(wx - 0.022, wx - 0.012, wy + 0.012, wy + 0.028, wz + 0.042, wz + 0.058);
    bodyGold.addBox(wx - 0.022, wx - 0.012, wy - 0.028, wy - 0.012, wz - 0.022, wz - 0.006);
    bodyRedAccent.addBox(wx - 0.022, wx - 0.012, wy - 0.028, wy - 0.012, wz + 0.006, wz + 0.022);
  }

  // Jaula antivuelco FIA + cierre interior de los 4 pasos de rueda
  for (const side of [-1, 1]) {
    bodyMetal.addTube(
      [-0.64, 0.18, side * 0.56],
      [-0.64, 1.06, side * 0.5],
      0.02,
      0.02,
      10,
    );
    bodyMetal.addTube(
      [-0.64, 1.06, side * 0.5],
      [0.4, 1.04, side * 0.52],
      0.018,
      0.018,
      10,
    );
    bodyMetal.addTube(
      [0.4, 1.04, side * 0.52],
      [0.8, 0.42, side * 0.68],
      0.018,
      0.018,
      10,
    );
    // Paneles interiores de puerta + pasos de rueda cerrados (siempre por debajo de la pendiente del capó)
    bodyInterior.addBox(-0.8, 0.86, 0.14, 0.74, side * 0.74, side * 0.78);
    bodyInterior.addBox(-1.74, -0.82, 0.14, 0.74, side * 0.58, side * 0.64);
    bodyInterior.addBox(0.86, 1.48, 0.14, 0.64, side * 0.58, side * 0.64);
  }
  bodyMetal.addTube([-0.64, 1.06, -0.5], [-0.64, 1.06, 0.5], 0.02, 0.02, 10);
  bodyInterior.addBox(0.82, 0.9, 0.12, 0.74, -0.78, 0.78); // Cortafuegos
}

// ---- 8. RUEDA CANÓNICA GT3 FORJADA DE GARGANTA PROFUNDA (plata pulida + letras amarillas) ----
{
  const rOut = WHEEL_R;
  const rRim = 0.244;
  const halfW = 0.148;
  const SEGS = 36;

  // Neumático slick GT3
  const tireRings = [];
  for (const [rp, dz] of [
    [rRim, -halfW * 0.92],
    [rOut * 0.975, -halfW],
    [rOut, -halfW * 0.72],
    [rOut, halfW * 0.72],
    [rOut * 0.975, halfW],
    [rRim, halfW * 0.92],
  ]) {
    const ring = [];
    for (let i = 0; i < SEGS; i++) {
      const a = (i / SEGS) * Math.PI * 2;
      ring.push([Math.cos(a) * rp, Math.sin(a) * rp, dz]);
    }
    tireRings.push(ring);
  }
  wheelTire.addLoft(tireRings, true, false);

  // Llanta forjada BBS-style de garganta profunda en plata pulida (como en las fotos!)
  const rimRings = [];
  for (const [rp, dz] of [
    [rRim, -halfW * 0.9],
    [rRim * 0.9, -halfW * 0.9],
    [rRim * 0.9, halfW * 0.9],
    [rRim, halfW * 0.9],
  ]) {
    const ring = [];
    for (let i = 0; i < SEGS; i++) {
      const a = (i / SEGS) * Math.PI * 2;
      ring.push([Math.cos(a) * rp, Math.sin(a) * rp, dz]);
    }
    rimRings.push(ring);
  }
  wheelRim.addLoft(rimRings, true, false);
  wheelRim.addTube([0, 0, -0.07], [0, 0, 0.07], 0.072, 0.072, 18);

  for (const faceSign of [-1, 1]) {
    const zHub = faceSign * 0.064;
    const zMid = faceSign * 0.082;
    const zFace = faceSign * (halfW * 0.64); // Garganta profunda hacia adentro
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      const ca = Math.cos(a),
        sa = Math.sin(a);
      wheelRim.addTube(
        [ca * 0.058, sa * 0.058, zHub],
        [ca * 0.125, sa * 0.125, zMid],
        0.011,
        0.01,
        8,
      );
      for (const da of [-0.19, 0.19]) {
        wheelRim.addTube(
          [ca * 0.125, sa * 0.125, zMid],
          [
            Math.cos(a + da) * (rRim - 0.014),
            Math.sin(a + da) * (rRim - 0.014),
            zFace,
          ],
          0.009,
          0.0085,
          6,
        );
      }
    }
    // Letras amarillas curvadas en el flanco del neumático ("MY LORD" / "SOVEREIGN GT3")
    const GLYPHS = {
      M: [
        [0, 0, 0, 1],
        [0, 1, 0.5, 0.4],
        [0.5, 0.4, 1, 1],
        [1, 1, 1, 0],
      ],
      Y: [
        [0, 1, 0.5, 0.45],
        [1, 1, 0.5, 0.45],
        [0.5, 0.45, 0.5, 0],
      ],
      L: [
        [0, 1, 0, 0],
        [0, 0, 1, 0],
      ],
      O: [
        [0, 0, 0, 1],
        [0, 1, 1, 1],
        [1, 1, 1, 0],
        [1, 0, 0, 0],
      ],
      R: [
        [0, 0, 0, 1],
        [0, 1, 0.9, 1],
        [0.9, 1, 0.9, 0.5],
        [0.9, 0.5, 0, 0.5],
        [0.35, 0.5, 1, 0],
      ],
      D: [
        [0, 0, 0, 1],
        [0, 1, 0.75, 1],
        [0.75, 1, 1, 0.75],
        [1, 0.75, 1, 0.25],
        [1, 0.25, 0.75, 0],
        [0.75, 0, 0, 0],
      ],
      S: [
        [1, 1, 0, 1],
        [0, 1, 0, 0.52],
        [0, 0.52, 1, 0.52],
        [1, 0.52, 1, 0],
        [1, 0, 0, 0],
      ],
      V: [
        [0, 1, 0.5, 0],
        [0.5, 0, 1, 1],
      ],
      E: [
        [1, 1, 0, 1],
        [0, 1, 0, 0],
        [0, 0, 1, 0],
        [0, 0.5, 0.8, 0.5],
      ],
      I: [[0.5, 0, 0.5, 1]],
      G: [
        [1, 1, 0, 1],
        [0, 1, 0, 0],
        [0, 0, 1, 0],
        [1, 0, 1, 0.48],
        [1, 0.48, 0.55, 0.48],
      ],
      N: [
        [0, 0, 0, 1],
        [0, 1, 1, 0],
        [1, 0, 1, 1],
      ],
      T: [
        [0, 1, 1, 1],
        [0.5, 1, 0.5, 0],
      ],
      3: [
        [0, 1, 1, 1],
        [1, 1, 1, 0],
        [1, 0, 0, 0],
        [0.2, 0.5, 1, 0.5],
      ],
    };
    function drawTireText(text, centerAngle, spanAngle, flipRadial) {
      const rBot = 0.272,
        rTop = 0.304;
      const zText = faceSign * (halfW * 0.985);
      const n = text.length;
      const charAng = spanAngle / Math.max(1, n);
      for (let ci = 0; ci < n; ci++) {
        const strokes = GLYPHS[text[ci]];
        if (!strokes) continue;
        const idx = faceSign === 1 ? ci : n - 1 - ci;
        const a0 =
          centerAngle +
          (flipRadial ? 1 : -1) * ((idx - (n - 1) * 0.5) * charAng);
        const wAng = charAng * 0.68;
        for (const [u0, v0, u1, v1] of strokes) {
          const angA = a0 + (flipRadial ? 1 : -1) * (u0 - 0.5) * wAng;
          const angB = a0 + (flipRadial ? 1 : -1) * (u1 - 0.5) * wAng;
          const rA = flipRadial ? lerp(rTop, rBot, v0) : lerp(rBot, rTop, v0);
          const rB = flipRadial ? lerp(rTop, rBot, v1) : lerp(rBot, rTop, v1);
          wheelSidewallYellow.addTube(
            [Math.cos(angA) * rA, Math.sin(angA) * rA, zText],
            [Math.cos(angB) * rB, Math.sin(angB) * rB, zText],
            0.0036,
            0.0036,
            6,
          );
        }
      }
    }
    drawTireText("MY LORD", Math.PI * 0.5, 1.05, false);
    drawTireText("SOVEREIGN GT3", -Math.PI * 0.5, 1.65, true);
  }

  // Disco de freno carbocerámico
  const discRings = [];
  for (const dz of [-0.016, 0.016]) {
    const ring = [];
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      ring.push([Math.cos(a) * 0.205, Math.sin(a) * 0.205, dz]);
    }
    discRings.push(ring);
  }
  wheelBrakeDisc.addLoft(discRings, true, true);
}
}
