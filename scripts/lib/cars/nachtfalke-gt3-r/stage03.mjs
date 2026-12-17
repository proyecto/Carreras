import fs from "fs";
import path from "path";
import { PrimBuilder } from "../../glb/prim-builder.mjs";
import { clamp, lerp, smoothstep, evalCurve } from "../../glb/math.mjs";
import { exportCarGlb } from "../index.mjs";

export function stage03(ctx) {
  const { bodyBlack, bodyCarbon, bodyTrimDark, glassCabin, glassHeadlight, headlights, taillights, interiorBeige, interiorCream, interiorMocha, bodyMetal, cockpitLeds, bodyGold, bodyMirrorGlass, wheelTire, wheelRim, wheelBrakeDisc, X_REAR, X_FRONT, WHEEL_R, RIDE_DROP, XF_HUB, XR_HUB, HUBS, HW_CURVE, hwAt, beltYAt, SIDE_TOP_TUMBLE, topEdgeZ, flankZAbs, hoodNostrilDepth, hoodSurfaceY, ROOF_X_FRONT, ROOF_X_REAR, roofYCenter, roofYEdge, roofZEdge, wheelArchCutY } = ctx;

// ============================================================================
// 4. SILUETA FASTBACK "FLYLINE" 911 (992): TECHO CON TRAMPILLA FIA, PARABRISAS, VENTANILLAS CURVAS Y LUNETA TRASERA
// ============================================================================
{
  const NX_ROOF = 18;
  function roofFrontX(zn) {
    return ROOF_X_FRONT + (1 - zn * zn) * 0.065;
  }

  // Panel del techo en Negro Jet Black
  {
    const grid = [];
    for (let i = 0; i <= NX_ROOF; i++) {
      const u = i / NX_ROOF;
      const row = [];
      for (let j = 0; j <= 14; j++) {
        const s = lerp(-1, 1, j / 14);
        const zn = Math.abs(s);
        const x = lerp(ROOF_X_REAR, roofFrontX(zn), u);
        const ze = roofZEdge(x);
        const z = s * ze;
        row.push([x, lerp(roofYCenter(x), roofYEdge(x), zn * zn), z]);
      }
      grid.push(row);
    }
    bodyBlack.addGrid(grid, true);

    // Junta rectangular redondeada de la trampilla de extracción FIA en el techo del 992 GT3 R
    const hatch = [
      [-0.28, -0.24],
      [0.14, -0.24],
      [0.14, 0.24],
      [-0.28, 0.24],
      [-0.28, -0.24],
    ].map(([hx, hz]) => {
      const zn = Math.abs(hz) / roofZEdge(hx);
      const hy = lerp(roofYCenter(hx), roofYEdge(hx), zn * zn) + 0.0025;
      return [hx, hy, hz];
    });
    bodyTrimDark.addCurvedPipe(hatch, 0.0028, 0.0028, 6, 1);

    // Pequeña aleta dorsal / antena GPS de techo en carbono
    bodyCarbon.addBox(-0.42, -0.30, roofYCenter(-0.36) - 0.005, roofYCenter(-0.36) + 0.032, -0.012, 0.012);
  }

  // Pilares A, B y largos montantes C Fastback 911 bajando suavemente hasta las caderas traseras
  for (const side of [-1, 1]) {
    // Pilar A aerodinámico en Negro Jet Black
    const pA = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      const x = lerp(0.84, ROOF_X_FRONT + 0.01, t);
      const y =
        lerp(beltYAt(0.84) - 0.005, roofYEdge(ROOF_X_FRONT) - 0.004, t) +
        Math.sin(t * Math.PI) * 0.026;
      const z = side * lerp(topEdgeZ(0.84) - 0.045, roofZEdge(ROOF_X_FRONT) - 0.008, t);
      const ring = [];
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2;
        ring.push([x + Math.cos(a) * 0.024, y + Math.sin(a) * 0.014, z + Math.sin(a) * 0.016]);
      }
      pA.push(ring);
    }
    bodyBlack.addLoft(pA, true, true);

    // Larguero lateral del techo sobre la ventanilla
    const railPts = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      const x = lerp(ROOF_X_REAR, ROOF_X_FRONT, t);
      railPts.push([x, roofYEdge(x) - 0.006, side * (roofZEdge(x) - 0.006)]);
    }
    bodyBlack.addCurvedPipe(railPts, 0.020, 0.020, 10, 1);

    // Fino pilar B negro satinado dividiendo ventanilla de puerta y cristal de custodia 911 (x = -0.32)
    const xbBot = -0.36,
      xbTop = -0.28;
    bodyTrimDark.addTube(
      [xbBot, beltYAt(xbBot) + 0.005, side * (topEdgeZ(xbBot) - 0.055)],
      [xbTop, roofYEdge(xbTop) - 0.015, side * (roofZEdge(xbTop) - 0.015)],
      0.014,
      0.012,
      8,
    );

    // Icónico pilar C / arco Fastback "Flyline" del 911 (x = ROOF_X_REAR .. -1.62) soldado al hombro trasero
    const cPillarGrid = [];
    const NC = 18;
    for (let i = 0; i <= NC; i++) {
      const t = i / NC;
      const x = lerp(ROOF_X_REAR, -1.62, t);
      // Curva convexa suave típica del perfil Porsche 911
      const yInner =
        lerp(roofYEdge(ROOF_X_REAR), 0.905, Math.pow(t, 0.92)) +
        Math.sin(t * Math.PI) * 0.032;
      const zInner = side * lerp(roofZEdge(ROOF_X_REAR) - 0.02, 0.54, Math.pow(t, 0.85));

      // Borde inferior del pilar C envuelve la punta redondeada de la ventanilla trasera de custodia (x = -0.46 .. -1.06)
      const qWin = t < 0.52 ? Math.sin((t / 0.52) * Math.PI) : 0;
      const yOuter =
        t < 0.52
          ? lerp(yInner - 0.04, beltYAt(x) + 0.10, qWin * 0.35)
          : beltYAt(x);
      // Soldamos siempre hasta beltYAt(x) / topEdgeZ(x) a partir de x = -1.06, y delante cerramos contra el marco superior de la ventanilla de custodia
      const yWeld = t < 0.52 ? lerp(roofYEdge(ROOF_X_REAR) - 0.02, beltYAt(-1.06), t / 0.52) + Math.sin((t / 0.52) * Math.PI) * 0.045 : beltYAt(x);
      const zWeld =
        side *
        (t < 0.52
          ? lerp(roofZEdge(ROOF_X_REAR) - 0.01, topEdgeZ(-1.06), Math.pow(t / 0.52, 0.85))
          : topEdgeZ(x));

      const row =
        side === 1
          ? [
              [x, yInner, zInner],
              [x, lerp(yInner, yWeld, 0.5) + 0.008, lerp(zInner, zWeld, 0.52)],
              [x, yWeld, zWeld],
            ]
          : [
              [x, yWeld, zWeld],
              [x, lerp(yInner, yWeld, 0.5) + 0.008, lerp(zInner, zWeld, 0.52)],
              [x, yInner, zInner],
            ];
      cPillarGrid.push(row);
    }
    bodyBlack.addGrid(cPillarGrid, true);

    // Panel triangular bajo la esquina trasera de la ventanilla de custodia cerrando hasta beltYAt(x) (x = -1.08 .. -0.46)
    const rearSail = [];
    for (let i = 0; i <= 8; i++) {
      const u = i / 8;
      const x = lerp(-0.46, -1.08, u);
      const yBot = beltYAt(x);
      const zBot = side * topEdgeZ(x);
      // Sube solo en la cola para crear la punta redondeada icónica de la ventanilla lateral Porsche 911!
      const yWindowBottom = lerp(yBot, yBot + 0.065, Math.pow(u, 2.2));
      const zWindowBottom = side * lerp(topEdgeZ(x) - 0.048, topEdgeZ(-1.06), Math.pow(u, 1.5));
      rearSail.push(
        side === 1
          ? [
              [x, yWindowBottom, zWindowBottom],
              [x, yBot, zBot],
            ]
          : [
              [x, yBot, zBot],
              [x, yWindowBottom, zWindowBottom],
            ],
      );
    }
    bodyBlack.addGrid(rearSail, true);
  }

  // PARABRISAS CURVO ENVOLVENTE 992 + LIMPIAPARABRISAS CENTRAL VERTICAL GT3
  {
    const wsGrid = [];
    for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      const hw = lerp(roofZEdge(ROOF_X_FRONT) - 0.008, topEdgeZ(0.84) - 0.048, t);
      const row = [];
      for (let j = 0; j <= 18; j++) {
        const s = lerp(-1, 1, j / 18);
        const s2 = s * s;
        const xTop = roofFrontX(Math.abs(s));
        const xBot = 0.84 + (1 - s2) * 0.14;
        const x = lerp(xTop, xBot, t);
        const yTopC = roofYCenter(xTop) - 0.005;
        const yBotC = beltYAt(0.84) + 0.012;
        const yC = lerp(yTopC, yBotC, t) + Math.sin(t * Math.PI) * 0.025;
        const yDrop = s2 * lerp(0.030, 0.022, t);
        row.push([x, yC - yDrop, s * hw]);
      }
      wsGrid.push(row);
    }
    glassCabin.addGrid(wsGrid, true);

    // Base oscura del vierteaguas + limpiaparabrisas central vertical de competición
    bodyTrimDark.addBox(0.82, 0.98, 0.825, 0.855, -0.68, 0.68);
    bodyTrimDark.addTube([0.94, 0.858, 0.0], [0.44, 1.175, 0.015], 0.0075, 0.006, 6);
  }

  // VENTANILLAS LATERALES CURVAS PORSCHE 911 (puerta + custodia trasera redondeada)
  for (const side of [-1, 1]) {
    const winXs = [-1.05, -0.88, -0.68, -0.46, -0.22, 0.05, 0.34, 0.60, 0.83];
    const winGrid = [];
    for (const x of winXs) {
      let yTop, zTopAbs;
      if (x >= ROOF_X_FRONT) {
        const u = (x - ROOF_X_FRONT) / (0.84 - ROOF_X_FRONT);
        yTop = lerp(roofYEdge(ROOF_X_FRONT) - 0.012, beltYAt(0.84) + 0.006, u) + Math.sin(u * Math.PI) * 0.020;
        zTopAbs = lerp(roofZEdge(ROOF_X_FRONT) - 0.012, topEdgeZ(0.84) - 0.048, u);
      } else if (x >= ROOF_X_REAR) {
        yTop = roofYEdge(x) - 0.012;
        zTopAbs = roofZEdge(x) - 0.012;
      } else {
        const u = (ROOF_X_REAR - x) / (ROOF_X_REAR - -1.06);
        yTop = lerp(roofYEdge(ROOF_X_REAR) - 0.014, beltYAt(-1.06) + 0.055, u) + Math.sin(u * Math.PI) * 0.038;
        zTopAbs = lerp(roofZEdge(ROOF_X_REAR) - 0.012, topEdgeZ(-1.06) - 0.01, Math.pow(u, 0.85));
      }

      const uTail = x < -0.46 ? clamp((-0.46 - x) / 0.60, 0, 1) : 0;
      const yBot = beltYAt(x) + 0.005 + Math.pow(uTail, 2.2) * 0.055;
      const zBotAbs = topEdgeZ(x) - lerp(0.048, 0.012, Math.pow(uTail, 1.5));

      winGrid.push([
        [x, yBot, side * zBotAbs],
        [x, lerp(yBot, yTop, 0.52), side * (lerp(zBotAbs, zTopAbs, 0.52) + 0.010)],
        [x, yTop, side * zTopAbs],
      ]);
    }
    glassCabin.addGrid(winGrid, side === -1);

    // Moldura perimetral negra satinada enmarcando la silueta icónica de la ventanilla 911
    const lowerTrim = winGrid.map((col) => col[0]);
    const upperTrim = winGrid.map((col) => col[2]);
    bodyTrimDark.addCurvedPipe(lowerTrim, 0.006, 0.006, 6, 1);
    bodyTrimDark.addCurvedPipe(upperTrim, 0.006, 0.006, 6, 1);
  }

  // LUNETA TRASERA FASTBACK TRANSPARENTE (deja ver la jaula FIA, el mamparo beige y el motor Flat-6)
  {
    const rwGrid = [];
    for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      const x = lerp(-1.58, ROOF_X_REAR, t);
      const yC =
        lerp(0.912, roofYCenter(ROOF_X_REAR) - 0.006, Math.pow(t, 0.92)) +
        Math.sin(t * Math.PI) * 0.028;
      const hw = lerp(0.52, roofZEdge(ROOF_X_REAR) - 0.022, Math.pow(t, 0.85));
      const row = [];
      for (let j = 0; j <= 12; j++) {
        const s = lerp(-1, 1, j / 12);
        row.push([x, yC - s * s * 0.020, s * hw]);
      }
      rwGrid.push(row);
    }
    glassCabin.addGrid(rwGrid, true);
  }

  // CAPÓ MOTOR TRASERO 992 GT3 R CON REJILLA DE LAMAS VERTICALES, DOBLE TOMA RAM-AIR Y COLA DUCKTAIL
  {
    const deckGrid = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12; // 0 en X_REAR (-2.30) -> 1 junto a la luneta (-1.58)
      const x = lerp(X_REAR, -1.58, t);
      const ze = topEdgeZ(x);
      const yOuter = beltYAt(x);
      // Sutil labio ducktail elevado en la cola (x = -2.28 .. -2.14) característico del 992 GT3 / GT3 R
      const ducktail = 0.028 * Math.exp(-Math.pow((x - -2.24) / 0.11, 2));
      const row = [];
      for (let j = 0; j <= 18; j++) {
        const s = lerp(-1, 1, j / 18);
        const zn = Math.abs(s);
        const yCenter = lerp(0.795, 0.908, Math.pow(t, 0.88)) + ducktail * (1 - zn * 0.5);
        row.push([x, lerp(yCenter, yOuter, Math.pow(zn, 1.6)), s * ze]);
      }
      deckGrid.push(row);
    }
    bodyBlack.addGrid(deckGrid, true);

    // Rejilla central oscura de refrigeración bajo la luneta (x = -1.96 .. -1.62, z = -0.44 .. +0.44)
    const grilleBase = [
      [
        [-1.96, 0.842, -0.44],
        [-1.96, 0.842, 0.44],
      ],
      [
        [-1.62, 0.904, -0.44],
        [-1.62, 0.904, 0.44],
      ],
    ];
    bodyTrimDark.addGrid(grilleBase, false);
    // 11 lamas longitudinales finas Porsche 992 + tercera luz de freno integrada
    for (let k = -5; k <= 5; k++) {
      const gz = k * 0.078;
      bodyCarbon.addTube([-1.95, 0.848, gz], [-1.63, 0.908, gz], 0.0045, 0.0045, 6);
    }
    taillights.addBox(-1.64, -1.60, 0.906, 0.916, -0.22, 0.22);

    // Dos tomas dinámicas Ram-Air en fibra de carbono para el Flat-6 4.2L (x = -2.06 .. -1.82, z = ±0.22)
    for (const side of [-1, 1]) {
      const sz = side * 0.22;
      const scoopRings = [
        [
          [-1.82, 0.865, sz - 0.085],
          [-1.82, 0.902, sz - 0.072],
          [-1.82, 0.902, sz + 0.072],
          [-1.82, 0.865, sz + 0.085],
        ],
        [
          [-2.05, 0.825, sz - 0.075],
          [-2.05, 0.858, sz - 0.065],
          [-2.05, 0.858, sz + 0.065],
          [-2.05, 0.825, sz + 0.075],
        ],
      ];
      bodyCarbon.addLoft(scoopRings, true, true);
      bodyTrimDark.addBox(-1.83, -1.80, 0.868, 0.898, sz - 0.064, sz + 0.064);
    }
  }
}

// ============================================================================
// 5. ZAGA PORSCHE 992 GT3 R: BARRA LED CONTINUA DE LADO A LADO, BRANQUIAS TRASERAS, DOBLE ESCAPE TITANIO, DIFUSOR 6 ALETAS Y ALERÓN SWAN-NECK
// ============================================================================
{
  // Fascia trasera redondeada Porsche 992 en Negro Jet Black soldada suavemente a las caderas traseras
  const rearFascia = [];
  for (let iv = 0; iv <= 12; iv++) {
    const v = iv / 12;
    const y = lerp(0.23, 0.775, v);
    const row = [];
    for (let iz = 0; iz <= 28; iz++) {
      const s = lerp(-1, 1, iz / 28);
      const zMax = flankZAbs(X_REAR, clamp((y - 0.23) / (0.765 - 0.23), 0, 1));
      const z = s * zMax;
      // Nicho horizontal 992 de la barra LED + curvatura envolvente suave en planta
      const ledRecess =
        -0.028 * smoothstep(0.65, 0.70, y) * (1 - smoothstep(0.74, 0.775, y));
      const bumperBelly = Math.sin(v * Math.PI * 0.82) * 0.045;
      const curveX = X_REAR - (1 - s * s) * 0.085 - bumperBelly * (1 - 0.5 * s * s) - ledRecess;
      row.push([curveX, y, z]);
    }
    rearFascia.push(row);
  }
  bodyBlack.addGrid(rearFascia, true);

  // Nicho oscuro transversal continuo alojando la barra óptica trasera del 992
  const ledBackGrid = [];
  for (let iv = 0; iv <= 2; iv++) {
    const y = lerp(0.688, 0.746, iv / 2);
    const row = [];
    for (let iz = 0; iz <= 24; iz++) {
      const s = lerp(-1, 1, iz / 24);
      const z = s * 0.715;
      const x = X_REAR - (1 - s * s) * 0.085 - 0.012;
      row.push([x, y, z]);
    }
    ledBackGrid.push(row);
  }
  bodyTrimDark.addGrid(ledBackGrid, true);

  // BARRA DE LUZ LED TRASERA CONTINUA ENVOLVENTE INCONFUNDIBLE DEL PORSCHE 911 (992)
  {
    const barPts = [];
    for (let iz = 0; iz <= 32; iz++) {
      const s = lerp(-1, 1, iz / 32);
      const z = s * 0.78;
      // En los extremos exteriores (|s| > 0.85) envuelve suavemente hacia delante por la aleta trasera 992
      const wrapFwd = Math.pow(Math.max(0, Math.abs(s) - 0.78) / 0.22, 1.8) * 0.14;
      const x = X_REAR - (1 - s * s) * 0.088 - 0.032 + wrapFwd;
      barPts.push([x, 0.720, z]);
    }
    taillights.addCurvedPipe(barPts, 0.009, 0.009, 10, 1);

    // Engrosamiento tridimensional exterior en C en ambos extremos de la barra LED 992
    for (const side of [-1, 1]) {
      const lowerWing = [];
      for (let k = 0; k <= 10; k++) {
        const u = k / 10;
        const sAbs = lerp(0.58, 1.0, u);
        const z = side * (sAbs * 0.78);
        const wrapFwd = Math.pow(Math.max(0, sAbs - 0.78) / 0.22, 1.8) * 0.14;
        const x = X_REAR - (1 - sAbs * sAbs) * 0.088 - 0.033 + wrapFwd;
        const y = lerp(0.704, 0.695, Math.sin(u * Math.PI * 0.75));
        lowerWing.push([x, y, z]);
      }
      taillights.addCurvedPipe(lowerWing, 0.008, 0.0105, 8, 1);

      // Fina luz blanca de marcha atrás / indicador integrado bajo el extremo exterior
      headlights.addTube(
        [X_REAR - 0.068, 0.696, side * 0.48],
        [X_REAR - 0.042, 0.696, side * 0.64],
        0.0042,
        0.0042,
        6,
      );

      // Aberturas laterales de extracción del paso de rueda trasero en el paragolpes 992 GT3 R
      const zOut = side * 0.71;
      const zIn = side * 0.57;
      bodyTrimDark.addBox(
        X_REAR - 0.055,
        X_REAR + 0.02,
        0.34,
        0.58,
        Math.min(zIn, zOut),
        Math.max(zIn, zOut),
      );
      for (const ly of [0.39, 0.46, 0.53]) {
        bodyCarbon.addBox(
          X_REAR - 0.065,
          X_REAR - 0.02,
          ly - 0.005,
          ly + 0.005,
          Math.min(zIn, zOut),
          Math.max(zIn, zOut),
        );
      }
    }
  }

  // Luz central de lluvia FIA GT3 (matriz rectangular roja sobre el centro del difusor)
  bodyCarbon.addBox(X_REAR - 0.115, X_REAR - 0.05, 0.355, 0.435, -0.038, 0.038);
  taillights.addBox(X_REAR - 0.120, X_REAR - 0.105, 0.366, 0.424, -0.028, 0.028);

  // DOBLE SALIDA CENTRAL DE ESCAPE GT3 R EN TITANIO CEPILLADO
  bodyCarbon.addBox(X_REAR - 0.108, X_REAR - 0.03, 0.34, 0.455, -0.24, 0.24);
  for (const side of [-1, 1]) {
    const ez = side * 0.145;
    const ey = 0.398;
    bodyMetal.addTube(
      [X_REAR + 0.04, ey, ez],
      [X_REAR - 0.132, ey, ez],
      0.050,
      0.048,
      20,
      false,
    );
    bodyTrimDark.addTube(
      [X_REAR + 0.02, ey, ez],
      [X_REAR - 0.128, ey, ez],
      0.042,
      0.041,
      18,
      false,
    );
  }

  // DIFUSOR TRASERO VENTURI EN FIBRA DE CARBONO DE 6 ALETAS + SUELO PLANO CONTINUO
  {
    // Suelo plano aerodinámico bajo todo el chasis
    bodyCarbon.addBox(-1.68, X_FRONT - 0.16, 0.082, 0.102, -0.72, 0.72);

    // Rampa ascendente Venturi desde x = -1.68 hasta X_REAR - 0.09
    const diffRamp = [];
    for (let ix = 0; ix <= 10; ix++) {
      const t = ix / 10;
      const x = lerp(-1.68, X_REAR - 0.095, t);
      const y = lerp(0.084, 0.338, t * t * 0.65 + t * 0.35);
      diffRamp.push([
        [x, y, -0.68],
        [x, y, 0.68],
      ]);
    }
    bodyCarbon.addGrid(diffRamp, true);

    // Marco superior del difusor y paredes laterales
    bodyCarbon.addBox(X_REAR - 0.105, X_REAR - 0.03, 0.328, 0.350, -0.69, 0.69);
    for (const side of [-1, 1]) {
      const wall = [
        [
          [-1.68, 0.084, side * 0.68],
          [-1.68, 0.22, side * 0.68],
        ],
        [
          [X_REAR - 0.095, 0.135, side * 0.68],
          [X_REAR - 0.095, 0.342, side * 0.68],
        ],
      ];
      bodyCarbon.addGrid(wall, side === -1);
    }

    // 6 aletas verticales afiladas Venturi
    for (const fz of [-0.58, -0.39, -0.21, 0.21, 0.39, 0.58]) {
      const finRings = [];
      for (let ix = 0; ix <= 6; ix++) {
        const t = ix / 6;
        const x = lerp(-1.62, X_REAR - 0.108, t);
        const yTop = lerp(0.090, 0.335, t * t * 0.65 + t * 0.35);
        const yBot = lerp(0.082, 0.128, t * t);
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

  // ALERÓN TRASERO CUELLO DE CISNE (SWAN-NECK) 992 GT3 R EN FIBRA DE CARBONO
  {
    const wingY = 1.215;
    const wingHalfZ = 0.965; // 1.93 m de envergadura GT3 R
    const chord = 0.305;
    const wingRings = [];
    const N_SPAN = 28;
    const N_AIRFOIL = 14;
    for (let j = 0; j <= N_SPAN; j++) {
      const s = lerp(-1, 1, j / N_SPAN);
      const z = s * wingHalfZ;
      // Perfil central rebajado ligeramente estilo 992 GT3 R (3D contoured mainplane)
      const camber = (1 - s * s) * -0.014;
      const sweep = s * s * 0.032;
      const ring = [];
      for (let k = 0; k < N_AIRFOIL; k++) {
        const a = (k / N_AIRFOIL) * Math.PI * 2;
        const u = 0.5 * (1 - Math.cos(a)); // 0 = borde de ataque (+X), 1 = borde de salida (-X)
        const thick = 0.017 * Math.sin(u * Math.PI) * (1 - 0.32 * u);
        const yOff = (a <= Math.PI ? thick : -thick * 0.72) + u * 0.042;
        const x = -2.02 - u * chord - sweep;
        const y = wingY + yOff + camber;
        ring.push([x, y, z]);
      }
      wingRings.push(ring);
    }
    bodyCarbon.addLoft(wingRings, true, true);

    // Labio Gurney Flap en el borde de salida del alerón
    const gurneyPts = [];
    for (let j = 0; j <= 20; j++) {
      const s = lerp(-1, 1, j / 20);
      const z = s * (wingHalfZ - 0.01);
      const camber = (1 - s * s) * -0.014;
      const sweep = s * s * 0.032;
      gurneyPts.push([-2.02 - chord - sweep, wingY + 0.048 + camber, z]);
    }
    bodyCarbon.addCurvedPipe(gurneyPts, 0.0055, 0.0055, 6, 0);

    // Dos pilones cuello de cisne (Swan-Neck) anclados por encima del plano principal + herrajes CNC
    for (const side of [-1, 1]) {
      const sz = side * 0.36;
      const swanSections = [
        // [xCenter, yCenter, halfChord, halfThick]
        [-1.88, 0.865, 0.068, 0.009],
        [-1.93, 1.00, 0.056, 0.0085],
        [-1.99, 1.14, 0.050, 0.008],
        [-2.05, 1.258, 0.046, 0.008],
        [-2.13, 1.268, 0.042, 0.0075],
        [-2.17, 1.228, 0.036, 0.0075],
      ];
      const pylonRings = swanSections.map(([xc, yc, hc, ht]) => [
        [xc + hc, yc, sz - ht],
        [xc + hc, yc, sz + ht],
        [xc - hc, yc, sz + ht],
        [xc - hc, yc, sz - ht],
      ]);
      bodyCarbon.addLoft(pylonRings, true, true);

      // Herraje superior e inferior en aluminio mecanizado CNC
      bodyMetal.addBox(-1.96, -1.81, 0.858, 0.880, sz - 0.016, sz + 0.016);
      bodyMetal.addBox(-2.20, -2.11, 1.218, 1.242, sz - 0.013, sz + 0.013);

      // Endplates esculpidos 992 GT3 R (con recorte escalonado inferior e inclinación racing)
      const ez = side * wingHalfZ;
      const epPoly = [
        [-1.96, 1.13],
        [-2.02, 1.285],
        [-2.41, 1.305],
        [-2.44, 1.145],
        [-2.33, 1.115],
        [-2.27, 1.025],
        [-2.04, 1.035],
      ];
      const epIn = epPoly.map(([x, y]) => [x, y, ez - 0.0065]);
      const epOut = epPoly.map(([x, y]) => [x, y, ez + 0.0065]);
      bodyCarbon.addLoft([epIn, epOut], true, true);
    }
  }
}
}
