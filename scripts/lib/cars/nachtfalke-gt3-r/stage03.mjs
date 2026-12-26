/**
 * stage03.mjs - Silueta fastback, techo, pilares, acristalamiento y capó motor del Nachtfalke GT3 R.
 * Responsabilidad Única (SRP):
 * - Construir el techo, pilares A/B/C, parabrisas, ventanillas laterales, luneta y capó motor trasero.
 * - Delegar la zaga y aerodinámica posterior en stage03-rear-aero.mjs.
 */
import { clamp, lerp, smoothstep, evalCurve } from "../../glb/math.mjs";
import { buildStage03RearAero } from "./stage03-rear-aero.mjs";

/**
 * Ejecuta la etapa 3 de construcción geométrica de la carrocería superior y zaga del Nachtfalke GT3 R.
 * @param {any} ctx Contexto compartido de builders y curvas paramétricas del vehículo.
 * @returns {void}
 */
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

  buildStage03RearAero(ctx);
}
