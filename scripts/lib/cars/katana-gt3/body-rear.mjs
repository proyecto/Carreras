import { clamp, lerp, smoothstep, evalCurve } from "../../glb/math.mjs";
export function buildKatanaRear(ctx) {
  const { bodyGunmetal, bodyCarbon, glassCab, headlights, taillights, wheelTire, wheelRim, wheelBrakeDisc, bodyInterior, bodyMetal, bodyRedAccent, bodyMirrorGlass, wheelSidewallYellow, X_REAR, X_FRONT, WHEEL_R, RIDE_DROP, HUBS, ROOF_X0, ROOF_X1, hwAt, beltYAt, topEdgeZ, hoodVentDepth, hoodSurfaceY, roofYCenter, roofYEdge, roofZEdge, wheelArchCutY } = ctx;
// ---- 4. CABINA COUPÉ R35 (TECHO FLOTANTE CON PILARES A NEGROS) + LUNETA TRASERA + MALETERO CORTO ----
{
  const NX = 18;
  function roofFrontX(zn) {
    return ROOF_X1 + (1 - zn * zn) * 0.06;
  }

  // Techo de fibra de carbono vista (contraste GT3 japonés brutal con el Gris Titanio Stealth!)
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
    bodyCarbon.addGrid(grid, false);
  }

  // Pilares A negros oscurecidos (efecto techo flotante icónico) + Pilares B + Pilares C musculosos en Gris Titanio
  for (const side of [-1, 1]) {
    // Pilar A en carbono oscuro
    const pA = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      const x = lerp(0.76, ROOF_X1 + 0.005, t);
      const y =
        lerp(0.875, roofYEdge(ROOF_X1) - 0.008, t) +
        Math.sin(t * Math.PI) * 0.02;
      const z = side * lerp(0.82, roofZEdge(ROOF_X1) - 0.010, t);
      const ring = [];
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2;
        ring.push([x + Math.cos(a) * 0.024, y, z + Math.sin(a) * 0.015]);
      }
      pA.push(ring);
    }
    bodyCarbon.addLoft(pA, true, true);

    // Pilar B fino de carbono
    const pB = [];
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      const x = lerp(-0.34, -0.36, t);
      const y = lerp(beltYAt(-0.34) - 0.004, roofYEdge(-0.35) - 0.008, t);
      const z = side * lerp(hwAt(-0.34) - 0.135, roofZEdge(-0.35) - 0.015, t);
      const ring = [];
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2;
        ring.push([x + Math.cos(a) * 0.018, y, z + Math.sin(a) * 0.012]);
      }
      pB.push(ring);
    }
    bodyCarbon.addLoft(pB, true, true);

    // Pilar C musculoso en Gris Titanio Stealth bajando limpio hacia el maletero
    const cGrid = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      const x = lerp(ROOF_X0, -1.78, t);
      const yIn = lerp(roofYEdge(ROOF_X0), 0.955, Math.pow(t, 0.9));
      const yOut = beltYAt(x);
      const zIn = side * lerp(roofZEdge(ROOF_X0) - 0.02, 0.65, t);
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
    bodyGunmetal.addGrid(cGrid, false);
  }

  // Parabrisas curvo envolvente + limpiaparabrisas central
  {
    const grid = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      const hw = lerp(roofZEdge(ROOF_X1) - 0.006, 0.82, t);
      const row = [];
      for (let j = 0; j <= 16; j++) {
        const s = lerp(-1, 1, j / 16);
        const s2 = s * s;
        const xTop = ROOF_X1 + (1 - s2) * 0.06;
        const xBot = 0.76 + (1 - s2) * 0.15;
        const x = lerp(xTop, xBot, t);
        const yTopC = roofYCenter(xTop) - 0.005;
        const yBotC = 0.892;
        const yC = lerp(yTopC, yBotC, t) + Math.sin(t * Math.PI) * 0.025;
        const yDrop = s2 * lerp(0.030, 0.042, t);
        row.push([x, yC - yDrop, s * hw]);
      }
      grid.push(row);
    }
    glassCab.addGrid(grid, false);
    bodyCarbon.addTube([0.90, 0.90, 0.0], [0.46, 1.24, -0.02], 0.008, 0.007, 6);
  }

  // Ventanillas laterales de coupé GT3
  for (const side of [-1, 1]) {
    const grid = [];
    for (const x of [-0.82, -0.35, 0.05, 0.34, 0.74]) {
      const yBot = beltYAt(x) + 0.008;
      const yTop =
        x <= ROOF_X1
          ? roofYEdge(x) - 0.010
          : lerp(roofYEdge(ROOF_X1) - 0.010, 0.885, (x - ROOF_X1) / (0.76 - ROOF_X1));
      const zBot = side * (hwAt(x) - 0.13);
      const zTop =
        side *
        (x <= ROOF_X1
          ? roofZEdge(x) - 0.010
          : lerp(roofZEdge(ROOF_X1) - 0.010, 0.815, (x - ROOF_X1) / (0.76 - ROOF_X1)));
      grid.push([
        [x, yBot, zBot],
        [x, yTop, zTop],
      ]);
    }
    glassCab.addGrid(grid, side === 1);
  }

  // Luneta trasera inclinada + tapa de maletero corta y plana en Gris Titanio Stealth
  {
    const rearGlass = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      const x = lerp(-1.78, ROOF_X0, t);
      const yC = lerp(0.96, roofYCenter(ROOF_X0) - 0.008, t);
      const hw = lerp(0.65, roofZEdge(ROOF_X0) - 0.02, t);
      const row = [];
      for (let j = 0; j <= 8; j++) {
        const s = lerp(-1, 1, j / 8);
        row.push([x, yC - s * s * 0.020, s * hw]);
      }
      rearGlass.push(row);
    }
    glassCab.addGrid(rearGlass, false);

    // Tapa del maletero (x = -2.35 .. -1.78) soldada exactamente a los flancos traseros
    const trunkGrid = [];
    for (let i = 0; i <= 8; i++) {
      const x = lerp(X_REAR, -1.78, i / 8);
      const zEdge = topEdgeZ(x);
      const yB = beltYAt(x);
      const row = [];
      for (let j = 0; j <= 10; j++) {
        const s = lerp(-1, 1, j / 10);
        const z = s * zEdge;
        row.push([x, yB + (1 - s * s) * 0.016, z]);
      }
      trunkGrid.push(row);
    }
    bodyGunmetal.addGrid(trunkGrid, false);
  }
}

// ---- 5. ZAGA GT3 JAPONESA SOLDADA: DOBLE FIRMA LED HEXAGONAL/ANILLO, ESCAPES DOBLES, DIFUSOR Y ALERÓN SWAN-NECK ----
{
  const zRearTop = topEdgeZ(X_REAR);
  const hwRear = hwAt(X_REAR);

  // Banda superior trasera continua soldada a topEdgeZ(X_REAR)
  const rearTopGrid = [];
  for (let iv = 0; iv <= 4; iv++) {
    const v = iv / 4;
    const row = [];
    for (let j = 0; j <= 16; j++) {
      const s = lerp(-1, 1, j / 16);
      const z = s * zRearTop;
      const y = lerp(0.84, 0.94 + (1 - s * s) * 0.016, v);
      row.push([X_REAR, y, z]);
    }
    rearTopGrid.push(row);
  }
  bodyGunmetal.addGrid(rearTopGrid, true);

  // Mejillas laterales traseras siguiendo EXACTAMENTE la curva de los flancos en X_REAR (0 ranuras)
  for (const side of [-1, 1]) {
    const cheekGrid = [];
    for (let iv = 0; iv <= 12; iv++) {
      const v = iv / 12;
      const y = lerp(0.17, 0.94, v);
      const tumbleR = Math.sin(v * Math.PI * 0.85) * 0.042 - (1 - v) * (1 - v) * 0.042;
      const topRollR = v > 0.68 ? -0.072 * Math.pow((v - 0.68) / 0.32, 1.85) : 0;
      const zFlankExact = hwRear + tumbleR + topRollR;
      const zIn = side * Math.min(0.84, zFlankExact - 0.015);
      const zOut = side * zFlankExact;
      const zA = Math.min(zIn, zOut);
      const zB = Math.max(zIn, zOut);
      const row = [];
      for (let j = 0; j <= 4; j++) {
        row.push([X_REAR, y, lerp(zA, zB, j / 4)]);
      }
      cheekGrid.push(row);
    }
    bodyGunmetal.addGrid(cheekGrid, true);
  }

  // Panel trasero oscuro de carbono con rejilla de evacuación de lado a lado (y = 0.37 .. 0.845)
  bodyCarbon.addBox(X_REAR + 0.022, X_REAR + 0.072, 0.37, 0.845, -0.845, 0.845);
  for (const gy of [0.44, 0.52, 0.60, 0.68]) {
    bodyCarbon.addBox(X_REAR - 0.006, X_REAR + 0.030, gy - 0.005, gy + 0.005, -0.835, 0.835);
  }

  // Firma LED trasera moderna japonesa: DOBLE ANILLO HEXAGONAL PARTIDO por lado (homenaje futurista no denunciable)
  for (const side of [-1, 1]) {
    for (const [cz, r] of [
      [side * 0.52, 0.058],
      [side * 0.72, 0.068],
    ]) {
      const cy = 0.765;
      // Anillo hexagonal luminoso (6 segmentos) con centro oscuro
      for (let k = 0; k < 6; k++) {
        const a0 = (k / 6) * Math.PI * 2;
        const a1 = ((k + 1) / 6) * Math.PI * 2;
        taillights.addTube(
          [X_REAR - 0.016, cy + Math.sin(a0) * r, cz + Math.cos(a0) * r],
          [X_REAR - 0.016, cy + Math.sin(a1) * r, cz + Math.cos(a1) * r],
          0.011,
          0.011,
          8,
          false,
        );
      }
    }
  }
  // Luz de lluvia FIA vertical central
  taillights.addBox(X_REAR - 0.022, X_REAR + 0.010, 0.48, 0.58, -0.020, 0.020);

  // Dos grandes salidas de escape de titanio integradas sobre el difusor
  for (const side of [-1, 1]) {
    const ez = side * 0.46;
    const ey = 0.445;
    bodyCarbon.addTube([X_REAR + 0.04, ey, ez], [X_REAR - 0.020, ey, ez], 0.068, 0.066, 18, false);
    bodyMetal.addTube([X_REAR + 0.08, ey, ez], [X_REAR - 0.058, ey, ez], 0.052, 0.050, 18, false);
  }

  // Difusor trasero GT3 integrado con el suelo plano y 6 aletas afiladas
  {
    const diffFloor = [];
    for (let ix = 0; ix <= 10; ix++) {
      const t = ix / 10;
      const x = lerp(-1.72, X_REAR - 0.018, t);
      const y = lerp(0.078, 0.372, t * t * 0.62 + t * 0.38);
      diffFloor.push([
        [x, y, -0.845],
        [x, y, 0.845],
      ]);
    }
    bodyCarbon.addGrid(diffFloor, true);
    bodyCarbon.addBox(X_REAR - 0.025, X_REAR + 0.045, 0.360, 0.386, -0.855, 0.855);
    for (const fz of [-0.66, -0.40, -0.14, 0.14, 0.40, 0.66]) {
      const finRings = [];
      for (let ix = 0; ix <= 6; ix++) {
        const t = ix / 6;
        const x = lerp(-1.70, X_REAR - 0.032, t);
        const yTop = lerp(0.088, 0.370, t * t * 0.62 + t * 0.38);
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

  // ALERÓN TRASERO GT3 JAPONÉS SWAN-NECK (alto a la altura del techo coupé: 1.24 m) + endplates con acento carmesí
  {
    const wingY = 1.245;
    const wingHalfZ = 0.98;
    const chord = 0.31;
    const wingRings = [];
    for (let j = 0; j <= 24; j++) {
      const s = lerp(-1, 1, j / 24);
      const z = s * wingHalfZ;
      const camber = (1 - s * s) * 0.018;
      const sweep = s * s * 0.026;
      const ring = [];
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        const u = 0.5 * (1 - Math.cos(a));
        const thick = 0.016 * Math.sin(u * Math.PI) * (1 - 0.35 * u);
        const yOff = (a <= Math.PI ? thick : -thick * 0.65) + u * 0.030;
        ring.push([-2.06 - u * chord - sweep, wingY + yOff + camber, z]);
      }
      wingRings.push(ring);
    }
    bodyCarbon.addLoft(wingRings, true, true);

    for (const side of [-1, 1]) {
      const sz = side * 0.40;
      const swanPts = [
        [-1.98, 0.945, sz],
        [-2.00, 1.08, sz],
        [-2.04, 1.21, sz],
        [-2.10, 1.32, sz],
        [-2.20, 1.318, sz],
        [-2.23, 1.262, sz],
      ];
      for (let k = 0; k < swanPts.length - 1; k++) {
        const pA = swanPts[k],
          pB = swanPts[k + 1];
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
      bodyMetal.addBox(-2.26, -2.17, 1.255, 1.282, sz - 0.013, sz + 0.013);

      // Endplate poligonal anguloso GT3 con filo superior en Carmesí Ninja Motorsport
      const ez = side * wingHalfZ;
      const poly2D = [
        [-1.98, 1.13],
        [-2.05, 1.345],
        [-2.42, 1.375],
        [-2.45, 1.20],
        [-2.28, 1.18],
        [-2.24, 1.09],
        [-2.04, 1.09],
      ];
      bodyCarbon.addLoft(
        [
          poly2D.map(([x, y]) => [x, y, ez - 0.008]),
          poly2D.map(([x, y]) => [x, y, ez + 0.008]),
        ],
        true,
        true,
      );
      bodyRedAccent.addBox(-2.42, -2.05, 1.348, 1.368, ez - 0.011, ez + 0.011);
    }
  }
}

}
