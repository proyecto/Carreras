import fs from "fs";
import path from "path";
import { PrimBuilder } from "../../glb/prim-builder.mjs";
import { clamp, lerp, smoothstep, evalCurve } from "../../glb/math.mjs";
import { exportCarGlb } from "../index.mjs";

export function stage02(ctx) {
  const { bodyBlack, bodyCarbon, bodyTrimDark, glassCabin, glassHeadlight, headlights, taillights, interiorBeige, interiorCream, interiorMocha, bodyMetal, cockpitLeds, bodyGold, bodyMirrorGlass, wheelTire, wheelRim, wheelBrakeDisc, X_REAR, X_FRONT, WHEEL_R, RIDE_DROP, XF_HUB, XR_HUB, HUBS, HW_CURVE, hwAt, beltYAt, SIDE_TOP_TUMBLE, topEdgeZ, flankZAbs, hoodNostrilDepth, hoodSurfaceY, ROOF_X_FRONT, ROOF_X_REAR, roofYCenter, roofYEdge, roofZEdge, wheelArchCutY } = ctx;

// ============================================================================
// 2. CAPÓ HUNDIDO 911 + ALETAS "TORPEDO" CON BRANQUIAS GT3 R + FAROS OVALADOS 992 MATRIX LED
// ============================================================================
{
  const NX = 52;
  const NZ = 46;
  const xStart = 0.82;
  const xEnd = X_FRONT;

  const hoodGrid = [];
  for (let i = 0; i <= NX; i++) {
    const x = lerp(xStart, xEnd, i / NX);
    const ze = topEdgeZ(x);
    const row = [];
    for (let j = 0; j <= NZ; j++) {
      const z = lerp(-ze, ze, j / NZ);
      row.push([x, hoodSurfaceY(x, z), z]);
    }
    hoodGrid.push(row);
  }
  bodyBlack.addGrid(hoodGrid, true);

  // Juntas del capó delantero estilo Porsche 911 (maletero frontal rectangular redondeado entre las dos aletas)
  for (const side of [-1, 1]) {
    const seamHood = [];
    for (let k = 0; k <= 10; k++) {
      const t = k / 10;
      const sx = lerp(0.88, 2.04, t);
      const sz = side * lerp(0.54, 0.41, Math.pow(t, 1.1));
      seamHood.push([sx, hoodSurfaceY(sx, sz) + 0.0025, sz]);
    }
    bodyTrimDark.addCurvedPipe(seamHood, 0.0028, 0.0028, 6, 1);

    // Cierres rápidos de capó empotrados de competición
    const lx = 1.94,
      lz = side * 0.34;
    const ly = hoodSurfaceY(lx, lz);
    bodyCarbon.addBox(lx - 0.026, lx + 0.022, ly - 0.002, ly + 0.005, lz - 0.014, lz + 0.014);
    bodyMetal.addBox(lx - 0.014, lx + 0.012, ly + 0.002, ly + 0.007, lz - 0.006, lz + 0.006);
  }
  const frontHoodSeam = [];
  for (let k = 0; k <= 10; k++) {
    const sz = lerp(-0.41, 0.41, k / 10);
    const sx = 2.04 + (1 - (sz / 0.41) ** 2) * 0.045;
    frontHoodSeam.push([sx, hoodSurfaceY(sx, sz) + 0.0025, sz]);
  }
  bodyTrimDark.addCurvedPipe(frontHoodSeam, 0.0028, 0.0028, 6, 1);

  // Bocas de extracción gemelas S-Duct en fibra de carbono del capó 992 GT3 R + divisores aerodinámicos
  for (const side of [-1, 1]) {
    const ventFloor = [];
    for (let ix = 0; ix <= 8; ix++) {
      const u = ix / 8;
      const vx = lerp(1.27, 1.63, u);
      const zIn = side * 0.055;
      const zOut = side * lerp(0.295, 0.245, u);
      const zA = Math.min(zIn, zOut);
      const zB = Math.max(zIn, zOut);
      const row = [];
      for (let iz = 0; iz <= 6; iz++) {
        const vz = lerp(zA, zB, iz / 6);
        row.push([vx, hoodSurfaceY(vx, vz) + 0.002, vz]);
      }
      ventFloor.push(row);
    }
    bodyCarbon.addGrid(ventFloor, true);

    // 3 lamas guía horizontales/inclinadas de carbono dentro de cada boca S-duct
    for (const lx of [1.36, 1.47, 1.57]) {
      const zA = Math.min(side * 0.06, side * 0.26);
      const zB = Math.max(side * 0.06, side * 0.26);
      const yBase = hoodSurfaceY(lx, side * 0.16);
      const vane = [
        [
          [lx - 0.022, yBase + 0.001, zA],
          [lx - 0.022, yBase + 0.001, zB],
        ],
        [
          [lx + 0.018, yBase + 0.022, zA],
          [lx + 0.018, yBase + 0.022, zB],
        ],
      ];
      bodyCarbon.addGrid(vane, false);
    }

    // Labio perimetral fino en carbono enmarcando cada boca S-duct
    const perim = [
      [1.26, side * 0.052],
      [1.64, side * 0.052],
      [1.64, side * 0.25],
      [1.26, side * 0.30],
      [1.26, side * 0.052],
    ].map(([px, pz]) => [px, hoodSurfaceY(px, pz) + 0.005, pz]);
    bodyCarbon.addCurvedPipe(perim, 0.007, 0.007, 8, 1);

    // BRANQUIAS DE EXTRACCIÓN DENTADAS EN CARBONO SOBRE LAS ALETAS DELANTERAS (rasgo puro 992 GT3 R)
    // Ubicadas encima de la rueda delantera: x = 1.14 .. 1.48, z = ±0.69 .. ±0.83
    const louverBase = [];
    for (let ix = 0; ix <= 8; ix++) {
      const lx = lerp(1.13, 1.49, ix / 8);
      const zA = Math.min(side * 0.68, side * 0.82);
      const zB = Math.max(side * 0.68, side * 0.82);
      louverBase.push([
        [lx, hoodSurfaceY(lx, zA) + 0.002, zA],
        [lx, hoodSurfaceY(lx, zB) + 0.002, zB],
      ]);
    }
    bodyTrimDark.addGrid(louverBase, true);

    for (let k = 0; k < 6; k++) {
      const lx = lerp(1.16, 1.46, k / 5);
      const zA = Math.min(side * 0.685, side * 0.815);
      const zB = Math.max(side * 0.685, side * 0.815);
      const yA = hoodSurfaceY(lx, zA);
      const yB = hoodSurfaceY(lx, zB);
      const slat = [
        [
          [lx + 0.018, yA + 0.001, zA],
          [lx + 0.018, yB + 0.001, zB],
        ],
        [
          [lx - 0.014, yA + 0.016, zA],
          [lx - 0.014, yB + 0.016, zB],
        ],
      ];
      bodyCarbon.addGrid(slat, false);
    }

    // FAROS OVALADOS INCLINADOS PORSCHE 992 MATRIX LED CON FIRMA DE 4 PUNTOS Y LENTE ESTRIADA
    // Integrados sobre la caída del cañón torpedo: centro en x = 1.83, z = ±0.655
    const hlCx = 1.83;
    const hlCz = side * 0.655;
    const rx = 0.180; // Semieje longitudinal (alargado e inclinado siguiendo la aleta 911)
    const rz = 0.105; // Semieje transversal

    const housingGrid = [];
    const lensGrid = [];
    const NR = 8;
    const NA = 20;
    for (let ir = 0; ir <= NR; ir++) {
      const rFrac = ir / NR;
      const rowH = [];
      const rowL = [];
      for (let ia = 0; ia <= NA; ia++) {
        const ang = (ia / NA) * Math.PI * 2;
        const ca = Math.cos(ang),
          sa = Math.sin(ang);
        // Ligera rotación en planta hacia afuera para seguir el óvalo de la aleta 992
        const localX = ca * rx * rFrac;
        const localZ = sa * rz * rFrac;
        const wx = hlCx + localX - side * localZ * 0.18;
        const wz = hlCz + localZ + side * localX * 0.08;
        const ySurf = hoodSurfaceY(wx, wz);
        const dome = (1 - rFrac * rFrac) * 0.019;
        const bowl = (1 - rFrac * rFrac) * 0.012;
        rowH.push([wx, ySurf + 0.002 - bowl, wz]);
        rowL.push([wx, ySurf + 0.005 + dome, wz]);
      }
      housingGrid.push(rowH);
      lensGrid.push(rowL);
    }
    bodyTrimDark.addGrid(housingGrid, true);
    glassHeadlight.addGrid(lensGrid, true);

    // Aro exterior negro brillante / grafito biselado enmarcando el faro ovalado 992
    const bezelPts = [];
    for (let ia = 0; ia <= 24; ia++) {
      const ang = (ia / 24) * Math.PI * 2;
      const localX = Math.cos(ang) * rx * 1.01;
      const localZ = Math.sin(ang) * rz * 1.01;
      const wx = hlCx + localX - side * localZ * 0.18;
      const wz = hlCz + localZ + side * localX * 0.08;
      bezelPts.push([wx, hoodSurfaceY(wx, wz) + 0.0055, wz]);
    }
    bodyTrimDark.addCurvedPipe(bezelPts, 0.0065, 0.0065, 8, 0);

    // Proyector central Matrix LED + Firma inconfundible Porsche de 4 puntos DRL alrededor del proyector
    const pY = hoodSurfaceY(hlCx, hlCz) + 0.005;
    bodyMetal.addTube(
      [hlCx - 0.03, pY - 0.002, hlCz],
      [hlCx + 0.025, pY + 0.008, hlCz],
      0.036,
      0.032,
      16,
    );
    headlights.addSphere(hlCx + 0.022, pY + 0.008, hlCz, 0.025, 8, 12);

    // 4 puntos LED DRL horizontales dispuestos en trapecio Porsche 992
    for (const [dx, dz] of [
      [-0.055, -0.052],
      [-0.055, 0.052],
      [0.068, -0.044],
      [0.068, 0.044],
    ]) {
      const px = hlCx + dx;
      const pz = hlCz + side * dz;
      const py = hoodSurfaceY(px, pz) + 0.007;
      headlights.addTube(
        [px - 0.016, py + 0.002, pz - 0.011],
        [px + 0.016, py - 0.003, pz + 0.011],
        0.0072,
        0.0072,
        8,
      );
    }
  }
}

// ============================================================================
// 3. PARAGOLPES DELANTERO 992 GT3 R: TRIPLE TOMA DE RADIADOR, SPLITTER CARBONO CON TIRANTES Y DOBLE CANARD
// ============================================================================
{
  // Fascia frontal convexa redondeada estilo Porsche 911 (992) soldada exactamente al morro y aletas
  const frontFascia = [];
  const NFZ = 36;
  for (let iv = 0; iv <= 10; iv++) {
    const v = iv / 10;
    const row = [];
    for (let j = 0; j <= NFZ; j++) {
      const s = lerp(-1, 1, j / NFZ);
      const zeTop = topEdgeZ(X_FRONT);
      const zBot = flankZAbs(X_FRONT, 0);
      const z = s * lerp(zBot, zeTop, v);
      // Perfil convexo redondeado Porsche 911: sobresale suavemente en v≈0.72 y recoge hacia el splitter abajo
      const noseRound = Math.sin(Math.pow(v, 0.72) * Math.PI) * 0.072;
      const planCurve = (1 - s * s) * 0.085;
      const x = X_FRONT + planCurve * Math.sin(v * Math.PI * 0.85) + noseRound * (1 - 0.35 * s * s) - (1 - v) * 0.035;
      const yTop = hoodSurfaceY(X_FRONT, clamp(z, -zeTop, zeTop));
      const y = lerp(0.102, yTop, v);
      row.push([x, y, z]);
    }
    frontFascia.push(row);
  }
  bodyBlack.addGrid(frontFascia, false);

  // Gran boca frontal unificada de triple cámara 992 GT3 R empotrada limpiamente y sellada al 100%
  bodyTrimDark.addBox(X_FRONT - 0.16, X_FRONT - 0.025, 0.095, 0.295, -0.66, 0.66);
  const mouthGrid = [];
  for (let iv = 0; iv <= 5; iv++) {
    const v = iv / 5;
    const hwM = lerp(0.66, 0.60, v);
    const row = [];
    for (let iz = 0; iz <= 24; iz++) {
      const s = lerp(-1, 1, iz / 24);
      const z = s * hwM;
      const x = X_FRONT + (1 - s * s) * 0.045 - 0.012;
      const y = lerp(0.106, 0.276 - s * s * 0.018, v);
      row.push([x, y, z]);
    }
    mouthGrid.push(row);
  }
  bodyTrimDark.addGrid(mouthGrid, false);

  // Dos pilares divisorios pintados en Negro Jet Black separando la toma central de las dos laterales (diseño 992 GT3 R)
  for (const side of [-1, 1]) {
    const pz0 = side * 0.36;
    const pz1 = side * 0.43;
    const pillar = [
      [
        [X_FRONT + 0.01, 0.106, Math.min(pz0, pz1)],
        [X_FRONT + 0.01, 0.106, Math.max(pz0, pz1)],
      ],
      [
        [X_FRONT + 0.068, 0.195, Math.min(pz0, pz1)],
        [X_FRONT + 0.068, 0.195, Math.max(pz0, pz1)],
      ],
      [
        [X_FRONT + 0.052, 0.282, Math.min(pz0, pz1)],
        [X_FRONT + 0.052, 0.282, Math.max(pz0, pz1)],
      ],
    ];
    bodyBlack.addGrid(pillar, false);

    // Tira fina LED DRL horizontal 992 en la parte alta de cada boca lateral
    const zLedA = Math.min(side * 0.45, side * 0.63);
    const zLedB = Math.max(side * 0.45, side * 0.63);
    headlights.addTube(
      [X_FRONT + 0.048, 0.262, zLedA],
      [X_FRONT + 0.022, 0.258, zLedB],
      0.0055,
      0.0055,
      8,
    );
  }

  // Dos lamas horizontales internas de carbono dentro de la boca triple
  for (const ly of [0.165, 0.220]) {
    const slatPts = [];
    for (let iz = 0; iz <= 16; iz++) {
      const s = lerp(-1, 1, iz / 16);
      slatPts.push([X_FRONT + (1 - s * s) * 0.052 + 0.026, ly, s * 0.63]);
    }
    bodyCarbon.addCurvedPipe(slatPts, 0.0045, 0.0045, 6, 0);
  }

  // SPLITTER DELANTERO ANCHO EN FIBRA DE CARBONO + 2 TIRANTES METÁLICOS DISCRETOS
  const splitRings = [];
  for (let j = 0; j <= 34; j++) {
    const s = lerp(-1, 1, j / 34);
    const a = Math.abs(s);
    const z = s * 0.94;
    const xFront = X_FRONT + 0.125 - Math.pow(a, 1.95) * 0.29;
    const xBack = xFront - 0.28;
    splitRings.push([
      [xBack, 0.102, z],
      [xFront - 0.012, 0.100, z],
      [xFront, 0.091, z],
      [xFront - 0.010, 0.082, z],
      [xBack, 0.082, z],
    ]);
  }
  bodyCarbon.addLoft(splitRings, true, true);

  for (const side of [-1, 1]) {
    bodyMetal.addTube(
      [X_FRONT + 0.092, 0.098, side * 0.25],
      [X_FRONT + 0.052, 0.175, side * 0.25],
      0.0042,
      0.0042,
      8,
    );
  }

  // DOBLE CANARD (DIVE-PLANES) DE CARBONO CURVADO SIGUIENDO EL MORRO REDONDEADO 992 GT3 R
  for (const side of [-1, 1]) {
    for (const [yOff, xShift] of [
      [0.0, 0.0],
      [0.075, -0.045],
    ]) {
      const xF = 2.15 + xShift;
      const xB = 1.90 + xShift;
      const vF = clamp((0.18 + yOff - 0.10) / 0.45, 0, 1);
      const vB = clamp((0.25 + yOff - 0.10) / 0.55, 0, 1);
      const zInF = side * (flankZAbs(xF, vF) - 0.012);
      const zInB = side * (flankZAbs(xB, vB) - 0.012);
      const zOutF = side * (flankZAbs(xF, vF) + 0.068);
      const zOutB = side * (flankZAbs(xB, vB) + 0.075);
      const cA = [
        [xF, 0.178 + yOff, zInF],
        [xB, 0.248 + yOff, zInB],
        [xB, 0.259 + yOff, zInB],
        [xF, 0.188 + yOff, zInF],
      ];
      const cB = [
        [xF - 0.03, 0.190 + yOff, zOutF],
        [xB + 0.01, 0.266 + yOff, zOutB],
        [xB + 0.01, 0.276 + yOff, zOutB],
        [xF - 0.03, 0.200 + yOff, zOutF],
      ];
      bodyCarbon.addLoft(side === 1 ? [cA, cB] : [cB, cA], true, true);
    }
  }
}
}
