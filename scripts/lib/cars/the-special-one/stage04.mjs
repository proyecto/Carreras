import fs from "fs";
import path from "path";
import { PrimBuilder } from "../../glb/prim-builder.mjs";
import { clamp, lerp, smoothstep, evalCurve } from "../../glb/math.mjs";
import { exportCarGlb } from "../index.mjs";

export function stage04(ctx) {
  const { bodyPearl, bodyBlue, bodyGold, bodyCarbon, glassCab, headlights, taillights, wheelTire, wheelRim, wheelBrakeDisc, bodyInterior, bodyHarnesses, bodyMetal, bodyCalipersGold, bodyMirrorGlass, wheelAccentGold, bodyIndicators, wheelAccentRed, wheelAccentBlue, wheelSidewallYellow, X_REAR, X_FRONT, WHEEL_R, HUBS, HW_CURVE, BELT_Y_CURVE, beltYAt, SIDE_TOP_Z_OFFSET, hoodEdgeZ, hoodSurfaceY, FLOOR_Y_CURVE, deckCenterY, ROOF_Y_CURVE, ROOF_HW_CURVE, wheelArchCutY } = ctx;

// ---- 8. INTERIOR GT3 COMPLETO (visible en cámara cockpit y a través de cristales) ----
{
  // Bañera de habitáculo oscura
  bodyInterior.addBox(-0.95, 0.82, 0.1, 0.15, -0.72, 0.72);
  // Mamparo trasero del habitáculo
  bodyInterior.addBox(-0.98, -0.9, 0.14, 0.84, -0.7, 0.7);
  // Túnel central de transmisión en carbono + reposapiés/footbox de carbono ante el piloto
  bodyInterior.addBox(-0.9, 0.78, 0.14, 0.42, -0.14, 0.14);
  bodyCarbon.addBox(-0.28, 0.64, 0.42, 0.455, -0.13, 0.13);
  // Footbox / bandeja de talones de carbono del piloto (como en la foto)
  bodyCarbon.addBox(0.14, 0.66, 0.145, 0.205, -0.58, -0.17);
  bodyCarbon.addBox(0.14, 0.66, 0.15, 0.34, -0.6, -0.56);
  bodyCarbon.addBox(0.14, 0.66, 0.15, 0.34, -0.19, -0.15);

  // Salpicadero GT3 de carbono de ancho completo (con labio aerodinámico esculpido)
  bodyInterior.addBox(0.42, 0.84, 0.56, 0.77, -0.7, 0.7);
  bodyCarbon.addBox(0.36, 0.82, 0.73, 0.79, -0.71, 0.71);
  // Cortacorrientes / tirador rojo de emergencia en la barra izquierda junto al pilar A
  bodyCarbon.addTube([0.36, 0.74, -0.61], [0.32, 0.74, -0.6], 0.018, 0.016, 10);
  taillights.addTube([0.33, 0.74, -0.6], [0.31, 0.74, -0.6], 0.011, 0.011, 10);
  taillights.addBox(0.315, 0.33, 0.66, 0.73, -0.618, -0.604);

  // ---- TRIPLE PANTALLA DIGITAL GT3 TRAS EL VOLANTE DE MARIPOSA ----
  // 1) Pantalla auxiliar izquierda (tiempos / RPM)
  bodyCarbon.addBox(0.41, 0.45, 0.79, 0.875, -0.6, -0.5);
  bodyInterior.addBox(0.404, 0.415, 0.798, 0.862, -0.592, -0.508);
  for (let k = 0; k < 5; k++) {
    const lz = lerp(-0.585, -0.515, k / 4);
    (k < 3 ? wheelAccentGold : taillights).addBox(
      0.402,
      0.412,
      0.864,
      0.871,
      lz - 0.005,
      lz + 0.005,
    );
  }
  // 2) Pantalla principal central Bosch/MoTeC GT3 con barra superior de LEDs de cambio
  bodyCarbon.addBox(0.39, 0.44, 0.78, 0.9, -0.485, -0.285);
  wheelAccentGold.addBox(0.385, 0.394, 0.792, 0.88, -0.474, -0.296); // Pantalla telemetría iluminada
  bodyInterior.addBox(0.383, 0.388, 0.8, 0.872, -0.466, -0.304); // Contraste interior
  headlights.addBox(0.381, 0.385, 0.822, 0.862, -0.415, -0.355); // Indicador marcha + velocidad central
  bodyIndicators.addBox(0.381, 0.385, 0.83, 0.865, -0.46, -0.422); // Bloque presiones neumáticos izq.
  wheelAccentGold.addBox(0.381, 0.385, 0.83, 0.865, -0.348, -0.31); // Bloque tiempos der.
  // Barra superior de 9 LEDs de revoluciones
  for (let k = 0; k < 9; k++) {
    const lz = lerp(-0.465, -0.305, k / 8);
    const ledPrim =
      k < 3 ? wheelAccentGold : k < 6 ? bodyIndicators : taillights;
    ledPrim.addBox(0.384, 0.393, 0.884, 0.893, lz - 0.006, lz + 0.006);
  }
  // 3) Pantalla derecha (retrovisor digital de cámara trasera)
  bodyCarbon.addBox(0.42, 0.465, 0.805, 0.915, -0.265, -0.095);
  bodyMirrorGlass.addBox(0.414, 0.424, 0.815, 0.905, -0.255, -0.105);

  // ---- CONSOLA / SWITCHBOARD CENTRAL DE CARBONO ORIENTADA AL PILOTO ----
  {
    const SB_X = 0.315;
    const SB_Y = 0.605;
    const SB_Z = 0.015;
    const YAW = 0.26; // Girada ~15° hacia el piloto
    const PITCH = 0.14; // Inclinada ligeramente hacia arriba
    const cY = Math.cos(YAW),
      sY = Math.sin(YAW);
    const cP = Math.cos(PITCH),
      sP = Math.sin(PITCH);
    function sbPt(lx, ly, lz) {
      const x1 = lx * cP + ly * sP;
      const y1 = -lx * sP + ly * cP;
      const z1 = lz;
      return [SB_X + x1 * cY - z1 * sY, SB_Y + y1, SB_Z + x1 * sY + z1 * cY];
    }
    function sbBox(prim, x0, x1, y0, y1, z0, z1) {
      const p000 = sbPt(x0, y0, z0),
        p100 = sbPt(x1, y0, z0);
      const p010 = sbPt(x0, y1, z0),
        p110 = sbPt(x1, y1, z0);
      const p001 = sbPt(x0, y0, z1),
        p101 = sbPt(x1, y0, z1);
      const p011 = sbPt(x0, y1, z1),
        p111 = sbPt(x1, y1, z1);
      prim.addQuadAuto(p000, p001, p011, p010, true);
      prim.addQuadAuto(p100, p110, p111, p101, true);
      prim.addQuadAuto(p010, p011, p111, p110, true);
      prim.addQuadAuto(p000, p100, p101, p001, true);
      prim.addQuadAuto(p001, p101, p111, p011, true);
      prim.addQuadAuto(p000, p010, p110, p100, true);
    }

    // Caja biselada de carbono del switchboard (26 x 28 cm)
    sbBox(bodyCarbon, -0.025, 0.045, -0.145, 0.145, -0.135, 0.135);
    sbBox(bodyInterior, -0.028, -0.022, -0.125, 0.125, -0.115, 0.115);

    // Matriz de membrana 4x3 a la izquierda del switchboard
    sbBox(bodyCarbon, -0.032, -0.026, -0.025, 0.105, -0.105, -0.025);
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 3; c++) {
        const by = lerp(0.088, -0.008, r / 3);
        const bz = lerp(-0.092, -0.038, c / 2);
        sbBox(
          bodyMetal,
          -0.035,
          -0.031,
          by - 0.008,
          by + 0.008,
          bz - 0.008,
          bz + 0.008,
        );
      }
    }

    // Botones luminosos de competición a la derecha: FUEL (azul/verde), HAZ (rojo), FIRE (botón rojo grande), OPT, REV, CLUTCH
    const swButtons = [
      [0.055, 0.005, wheelAccentGold, 0.01], // FUEL
      [0.055, 0.048, taillights, 0.01], // HAZ
      [0.055, 0.095, taillights, 0.016], // FIRE (emergencia grande rojo)
      [0.005, 0.005, wheelAccentGold, 0.01], // OPT
      [0.005, 0.048, bodyIndicators, 0.01], // REV
      [0.005, 0.095, bodyIndicators, 0.01], // CLUTCH RESET
    ];
    for (const [by, bz, primB, rad] of swButtons) {
      bodyCarbon.addTube(
        sbPt(-0.027, by, bz),
        sbPt(-0.034, by, bz),
        rad + 0.004,
        rad + 0.003,
        12,
      );
      primB.addTube(
        sbPt(-0.033, by, bz),
        sbPt(-0.042, by, bz),
        rad,
        rad * 0.92,
        12,
      );
    }

    // Fila inferior de 3 selectores rotativos grandes: ABS (amarillo), AP Brake Bias (rojo/oscuro), RADIO (amarillo)
    const sbDials = [
      [-0.075, -0.068, bodyIndicators, 0.024], // ABS
      [-0.075, 0.002, taillights, 0.018], // AP Brake Bias
      [-0.075, 0.072, bodyIndicators, 0.024], // RADIO
    ];
    for (const [dy, dz, primD, rad] of sbDials) {
      primD.addTube(
        sbPt(-0.027, dy, dz),
        sbPt(-0.04, dy, dz),
        rad,
        rad * 0.94,
        16,
      );
      bodyCarbon.addTube(
        sbPt(-0.038, dy, dz),
        sbPt(-0.048, dy, dz),
        rad * 0.55,
        rad * 0.48,
        12,
      );
    }
  }

  // ---- TOBERAS CILÍNDRICAS DE VENTILACIÓN CON ARO CROMADO + TUBO FLEXIBLE + EXTINTOR FIA ----
  // Tobera superior derecha sobre el salpicadero orientada al piloto
  bodyCarbon.addTube(
    [0.42, 0.78, 0.14],
    [0.32, 0.85, 0.17],
    0.042,
    0.048,
    16,
    false,
  );
  bodyMetal.addTube(
    [0.33, 0.842, 0.168],
    [0.312, 0.856, 0.174],
    0.052,
    0.05,
    18,
    false,
  );
  // Tobera inferior derecha de refrigeración del piloto + manguera corrugada + extintor FIA
  bodyCarbon.addTube(
    [0.42, 0.5, 0.25],
    [0.22, 0.47, 0.27],
    0.044,
    0.048,
    16,
    false,
  );
  bodyMetal.addTube(
    [0.23, 0.472, 0.268],
    [0.21, 0.468, 0.272],
    0.052,
    0.05,
    18,
    false,
  );
  bodyGold.addTube([0.1, 0.24, 0.36], [0.34, 0.42, 0.26], 0.03, 0.032, 12); // Conducto flexible de aire
  bodyCarbon.addTube([0.08, 0.22, 0.24], [0.36, 0.22, 0.32], 0.056, 0.056, 14); // Botella extintor FIA suelo copiloto
  bodyMetal.addTube([0.35, 0.22, 0.32], [0.4, 0.23, 0.33], 0.022, 0.018, 10); // Válvula extintor

  // Limpiaparabrisas único central de competición (visible al fondo del parabrisas)
  bodyCarbon.addTube([0.84, 0.82, -0.02], [0.52, 1.13, -0.08], 0.008, 0.007, 6);

  // Dos asientos baquet Sparco ADV XT (FIA 8862-2009) monocasco de carbono (piloto z=-0.38, copiloto z=+0.38)
  for (const sz of [-0.38, 0.38]) {
    // 1) Raíles de suelo y soportes laterales reforzados FIA 8862-2009 (aluminio/titanio)
    for (const side of [-1, 1]) {
      const zBr = sz + side * 0.215;
      bodyMetal.addBox(-0.52, 0.04, 0.145, 0.175, zBr - 0.018, zBr + 0.018); // Raíl suelo
      bodyMetal.addBox(-0.48, -0.02, 0.17, 0.285, zBr - 0.008, zBr + 0.008); // Escuadra lateral FIA
      // Pernos de fijación laterales
      bodyGold.addTube(
        [-0.4, 0.245, zBr - side * 0.01],
        [-0.4, 0.245, zBr + side * 0.014],
        0.01,
        0.01,
        8,
      );
      bodyGold.addTube(
        [-0.1, 0.245, zBr - side * 0.01],
        [-0.1, 0.245, zBr + side * 0.014],
        0.01,
        0.01,
        8,
      );
    }

    // 2) Carcasa monocasco envolvente en carbono autoclave (perfil continuo base -> espalda -> cabecero)
    // Secciones a lo largo de la espina del asiento: [xSpine, ySpine, halfW, sideWrapX, sideLiftY]
    const spine = [
      [0.1, 0.255, 0.225, 0.0, 0.075], // Borde delantero bajo muslos
      [-0.14, 0.205, 0.232, 0.0, 0.135], // Centro banqueta (orejas de muslo altas)
      [-0.44, 0.185, 0.23, 0.05, 0.165], // Cadera / unión respaldo
      [-0.51, 0.34, 0.235, 0.16, 0.02], // Zona lumbar (contención lateral costillas)
      [-0.57, 0.54, 0.242, 0.17, 0.015], // Zona dorsal / costillas
      [-0.63, 0.72, 0.258, 0.14, 0.01], // Aletas anchas de hombros
      [-0.66, 0.84, 0.185, 0.18, 0.005], // Transición cuello -> halo cabeza
      [-0.69, 1.015, 0.165, 0.16, 0.0], // Corona superior cabecero ADV XT
    ];

    // Construimos la carcasa exterior e interior en carbono con perfil en U envolvente
    const shellOuter = [];
    const shellInner = [];
    const N_PROF = 10;
    for (let i = 0; i < spine.length; i++) {
      const [xs, ys, hw, wrapX, liftY] = spine[i];
      const rowOut = [];
      const rowIn = [];
      for (let j = 0; j <= N_PROF; j++) {
        const s = lerp(-1, 1, j / N_PROF); // -1 borde izq., 0 centro, +1 borde der.
        const a = Math.abs(s);
        const edge = Math.pow(a, 2.2);
        const z = sz + s * hw;
        const x = xs + edge * wrapX;
        const y = ys + edge * liftY;
        // Espesor real de 2.2 cm del monocasco de carbono 8862-2009
        const isBase = i <= 2;
        const dx = isBase ? 0 : -0.022;
        const dy = isBase ? -0.022 : 0;
        const dz = s * 0.012;
        rowOut.push([x + dx, y + dy, z + dz]);
        rowIn.push([x, y, z]);
      }
      shellOuter.push(rowOut);
      shellInner.push(rowIn);
    }
    bodyCarbon.addGrid(shellOuter, true);
    bodyCarbon.addGrid(shellInner, false);

    // Nervaduras estructurales FIA 8862-2009 en la espalda de carbono (muy visibles desde la luna trasera)
    for (const rz of [-0.1, 0.1]) {
      bodyCarbon.addTube(
        [-0.5, 0.28, sz + rz],
        [-0.68, 0.94, sz + rz * 0.75],
        0.018,
        0.015,
        8,
      );
    }
    // Placa dorada de homologación FIA 8862-2009 / logotipo en la espalda del carbono
    bodyGold.addBox(-0.675, -0.648, 0.77, 0.815, sz - 0.065, sz + 0.065);

    // 3) Orejeras HANS envolventes de contención de cabeza (firma inconfundible del Sparco ADV XT)
    for (const side of [-1, 1]) {
      const zShell = sz + side * 0.195;
      const zPad = sz + side * 0.172;
      // Carcasa lateral de carbono proyectada hacia adelante cubriendo el casco
      const haloRings = [
        [
          [-0.67, 0.8, zShell - side * 0.014],
          [-0.67, 0.8, zShell + side * 0.014],
          [-0.68, 1.005, zShell + side * 0.012],
          [-0.68, 1.005, zShell - side * 0.012],
        ],
        [
          [-0.5, 0.81, zShell - side * 0.014],
          [-0.5, 0.81, zShell + side * 0.014],
          [-0.52, 1.0, zShell + side * 0.012],
          [-0.52, 1.0, zShell - side * 0.012],
        ],
        [
          [-0.36, 0.835, zShell - side * 0.01],
          [-0.36, 0.835, zShell + side * 0.01],
          [-0.41, 0.965, zShell + side * 0.008],
          [-0.41, 0.965, zShell - side * 0.008],
        ],
      ];
      bodyCarbon.addLoft(haloRings, true, true);
      // Espuma interior absorbente de energía en las orejeras
      bodyInterior.addBox(
        -0.62,
        -0.4,
        0.825,
        0.965,
        Math.min(zPad, zShell),
        Math.max(zPad, zShell),
      );
      // Ribete superior dorado sutil en el halo ADV XT
      bodyGold.addTube(
        [-0.67, 1.005, zShell],
        [-0.42, 0.965, zShell],
        0.007,
        0.006,
        6,
      );
    }

    // 4) Cojines ergonómicos segmentados de alcántara (partidos bajo muslos + lumbar + dorsal + cabecero)
    // Cojín bajo muslo izquierdo y derecho (separados al frente para apoyo independiente de piernas)
    for (const side of [-1, 1]) {
      bodyInterior.addBox(
        -0.18,
        0.08,
        0.225,
        0.275,
        sz + side * 0.015,
        sz + side * 0.165,
      );
    }
    // Cojín principal de asiento (cadera)
    bodyInterior.addBox(-0.44, -0.17, 0.205, 0.255, sz - 0.175, sz + 0.175);
    // Cojín lumbar
    bodyInterior.addBox(-0.51, -0.44, 0.28, 0.48, sz - 0.165, sz + 0.165);
    // Cojín dorsal superior
    bodyInterior.addBox(-0.58, -0.51, 0.5, 0.7, sz - 0.175, sz + 0.175);
    // Cojín de reposacabezas
    bodyInterior.addBox(-0.66, -0.6, 0.83, 0.985, sz - 0.135, sz + 0.135);

    // 5) Dos ojales pasacinturón superiores en hombros (marcos FIA HANS)
    for (const side of [-1, 1]) {
      const zSlot = sz + side * 0.105;
      bodyGold.addBox(
        -0.645,
        -0.61,
        0.725,
        0.785,
        zSlot - 0.045,
        zSlot + 0.045,
      );
      bodyCarbon.addBox(
        -0.648,
        -0.605,
        0.735,
        0.775,
        zSlot - 0.036,
        zSlot + 0.036,
      );
    }

    // 6) Arneses de 6 puntos en Azul Real pasando por los ojales hasta la hebilla rotativa dorada
    for (const side of [-1, 1]) {
      const zSh = sz + side * 0.105;
      // Tramo trasero desde la barra de arneses de la jaula hasta el ojal del asiento
      bodyHarnesses.addTube(
        [-0.68, 0.68, zSh],
        [-0.63, 0.755, zSh],
        0.018,
        0.018,
        6,
      );
      // Tramo frontal bajando en V sobre el pecho hacia la hebilla central
      bodyHarnesses.addTube(
        [-0.6, 0.75, zSh],
        [-0.36, 0.34, sz + side * 0.035],
        0.022,
        0.02,
        6,
      );
      // Cincha abdominal lateral
      bodyHarnesses.addTube(
        [-0.42, 0.27, sz + side * 0.2],
        [-0.36, 0.33, sz + side * 0.04],
        0.018,
        0.018,
        6,
      );
    }
    // Hebilla rotativa FIA central dorada
    bodyGold.addTube([-0.37, 0.33, sz], [-0.32, 0.35, sz], 0.036, 0.036, 12);
  }

  // Columna de dirección y volante GT3 de mariposa (estilo oficial Mustang GT3, lado izquierdo z=-0.38)
  {
    const SW_X = 0.165;
    const SW_Y = 0.695;
    const SW_Z = -0.38;
    const TILT = 0.24; // ~14° inclinado hacia el piloto
    const cT = Math.cos(TILT);
    const sT = Math.sin(TILT);
    // Transforma coordenadas locales del volante (lx: +adelante/-piloto, ly: +arriba, lz: +der/-izq)
    function swPt(lx, ly, lz) {
      return [SW_X + lx * cT + ly * sT, SW_Y - lx * sT + ly * cT, SW_Z + lz];
    }
    function swBox(prim, x0, x1, y0, y1, z0, z1) {
      const p000 = swPt(x0, y0, z0),
        p100 = swPt(x1, y0, z0);
      const p010 = swPt(x0, y1, z0),
        p110 = swPt(x1, y1, z0);
      const p001 = swPt(x0, y0, z1),
        p101 = swPt(x1, y0, z1);
      const p011 = swPt(x0, y1, z1),
        p111 = swPt(x1, y1, z1);
      prim.addQuadAuto(p000, p001, p011, p010, true); // Cara piloto (-lx)
      prim.addQuadAuto(p100, p110, p111, p101, true); // Cara delantera (+lx)
      prim.addQuadAuto(p010, p011, p111, p110, true); // Arriba
      prim.addQuadAuto(p000, p100, p101, p001, true); // Abajo
      prim.addQuadAuto(p001, p101, p111, p011, true); // Derecha
      prim.addQuadAuto(p000, p010, p110, p100, true); // Izquierda
    }

    // Columna de dirección y quick-release de aluminio/titanio
    bodyMetal.addTube([0.46, 0.64, SW_Z], swPt(0.025, 0, 0), 0.022, 0.024, 12);
    bodyCarbon.addTube(swPt(0.008, 0, 0), swPt(0.052, 0, 0), 0.038, 0.036, 14);
    bodyGold.addTube(swPt(0.036, 0, 0), swPt(0.048, 0, 0), 0.041, 0.041, 14);

    // 1) Placa central de carbono en mariposa (escote superior en V + arco inferior)
    swBox(bodyCarbon, -0.014, 0.014, -0.068, 0.062, -0.082, 0.082);
    // Puente superior empotrado "GT3" (entre las dos alas superiores)
    swBox(bodyInterior, -0.017, 0.012, 0.048, 0.068, -0.048, 0.048);
    swBox(bodyGold, -0.019, -0.016, 0.055, 0.061, -0.024, 0.024);

    // 2) Alas superiores e inferiores inclinadas + empuñaduras ergonómicas de mariposa con hueco abierto y gancho de pulgar
    for (const side of [-1, 1]) {
      const sZ = side;
      // Cuerno superior inclinado hacia afuera (aloja los 3 botones superiores)
      const hornTop = [
        [
          swPt(-0.014, 0.045, sZ * 0.068),
          swPt(0.014, 0.045, sZ * 0.068),
          swPt(0.014, 0.072, sZ * 0.078),
          swPt(-0.014, 0.072, sZ * 0.078),
        ],
        [
          swPt(-0.014, 0.066, sZ * 0.138),
          swPt(0.014, 0.066, sZ * 0.138),
          swPt(0.014, 0.092, sZ * 0.122),
          swPt(-0.014, 0.092, sZ * 0.122),
        ],
      ];
      bodyCarbon.addLoft(
        side === 1 ? hornTop : hornTop.slice().reverse(),
        true,
        true,
      );

      // Cuerno inferior inclinado hacia afuera (cierra el aro por abajo)
      const hornBot = [
        [
          swPt(-0.014, -0.068, sZ * 0.068),
          swPt(0.014, -0.068, sZ * 0.068),
          swPt(0.014, -0.044, sZ * 0.076),
          swPt(-0.014, -0.044, sZ * 0.076),
        ],
        [
          swPt(-0.014, -0.088, sZ * 0.124),
          swPt(0.014, -0.088, sZ * 0.124),
          swPt(0.014, -0.062, sZ * 0.138),
          swPt(-0.014, -0.062, sZ * 0.138),
        ],
      ];
      bodyCarbon.addLoft(
        side === 1 ? hornBot : hornBot.slice().reverse(),
        true,
        true,
      );

      // Empuñadura ergonómica curva de goma/alcántara con hueco abierto real y apoyo para pulgar
      const gripPts = [
        [0.072, 0.132, 0.016],
        [0.042, 0.15, 0.019],
        [0.005, 0.156, 0.02],
        [-0.036, 0.15, 0.019],
        [-0.072, 0.13, 0.016],
      ];
      for (let k = 0; k < gripPts.length - 1; k++) {
        const [yA, zA, rA] = gripPts[k];
        const [yB, zB, rB] = gripPts[k + 1];
        bodyInterior.addTube(
          swPt(-0.002, yA, sZ * zA),
          swPt(-0.002, yB, sZ * zB),
          rA,
          rB,
          12,
        );
      }
      // Gancho interior ergonómico de apoyo para el pulgar
      bodyInterior.addTube(
        swPt(-0.002, 0.002, sZ * 0.145),
        swPt(-0.004, 0.008, sZ * 0.118),
        0.014,
        0.01,
        10,
      );

      // 3 botones redondos iluminados en cada ala superior (FLASH/RAD/ST a izq., -/+/PIT a der.)
      const topBtns = [
        [0.076, 0.124, side === -1 ? wheelAccentGold : bodyIndicators],
        [0.068, 0.105, side === -1 ? headlights : wheelAccentGold],
        [0.058, 0.086, side === -1 ? taillights : headlights],
      ];
      for (const [by, bz, primBtn] of topBtns) {
        bodyCarbon.addTube(
          swPt(-0.014, by, sZ * bz),
          swPt(-0.02, by, sZ * bz),
          0.0095,
          0.009,
          10,
        );
        primBtn.addTube(
          swPt(-0.019, by, sZ * bz),
          swPt(-0.023, by, sZ * bz),
          0.0068,
          0.0065,
          10,
        );
      }

      // Columna vertical interior de botones (encoder + 2 botones iluminados por lado: DRK/EC MAN y FCY/N)
      bodyInterior.addTube(
        swPt(-0.014, 0.012, sZ * 0.074),
        swPt(-0.024, 0.012, sZ * 0.074),
        0.007,
        0.006,
        8,
      );
      const colBtns = [
        [-0.014, 0.074, side === -1 ? wheelAccentGold : bodyGold],
        [-0.042, 0.074, side === -1 ? bodyIndicators : headlights],
      ];
      for (const [by, bz, primBtn] of colBtns) {
        bodyCarbon.addTube(
          swPt(-0.014, by, sZ * bz),
          swPt(-0.02, by, sZ * bz),
          0.0095,
          0.009,
          10,
        );
        primBtn.addTube(
          swPt(-0.019, by, sZ * bz),
          swPt(-0.023, by, sZ * bz),
          0.0068,
          0.0065,
          10,
        );
      }

      // Levas magnéticas de cambio de carbono + levas inferiores de embrague tras el volante
      swBox(bodyCarbon, 0.022, 0.032, 0.005, 0.055, sZ * 0.072, sZ * 0.125);
      swBox(bodyGold, 0.024, 0.034, -0.048, -0.012, sZ * 0.068, sZ * 0.112);
    }

    // 3) Tres diales rotativos centrales en triángulo (icono del volante oficial Mustang GT3)
    const dials = [
      [0.018, -0.032, wheelAccentGold], // Dial superior izq. (aro azul iluminado)
      [0.018, 0.032, headlights], // Dial superior der. (aro blanco/plata iluminado)
      [-0.034, 0.0, bodyIndicators], // Dial inferior central (aro multicolor/ámbar)
    ];
    for (const [dy, dz, ringPrim] of dials) {
      // Aro iluminado empotrado
      ringPrim.addTube(
        swPt(-0.013, dy, dz),
        swPt(-0.018, dy, dz),
        0.019,
        0.018,
        16,
      );
      // Base interior oscura del dial
      bodyCarbon.addTube(
        swPt(-0.016, dy, dz),
        swPt(-0.022, dy, dz),
        0.014,
        0.013,
        14,
      );
      // Pomo selector rotativo central sobresaliendo hacia el piloto
      swBox(
        bodyInterior,
        -0.031,
        -0.018,
        dy - 0.011,
        dy + 0.011,
        dz - 0.004,
        dz + 0.004,
      );
    }
  }

  // Pedales de aluminio en el hueco del piloto
  for (const pz of [-0.48, -0.38, -0.28]) {
    bodyMetal.addBox(0.68, 0.71, 0.18, 0.32, pz - 0.028, pz + 0.028);
  }

  // Jaula antivuelco FIA de titanio (habitáculo + jaula trasera completa en maletero bajo la luna fastback)
  for (const side of [-1, 1]) {
    const zR = side * 0.54;
    // Arco principal
    bodyMetal.addTube(
      [-0.68, 0.2, zR],
      [-0.68, 1.15, side * 0.5],
      0.022,
      0.022,
      10,
    );
    // Barra lateral de techo hacia pilar A
    bodyMetal.addTube(
      [-0.68, 1.15, side * 0.5],
      [0.36, 1.12, side * 0.52],
      0.02,
      0.02,
      10,
    );
    bodyMetal.addTube(
      [0.36, 1.12, side * 0.52],
      [0.76, 0.42, side * 0.64],
      0.02,
      0.02,
      10,
    );
    // Tirante trasero principal desde el arco superior hasta las torretas del maletero (muy visible por la luna trasera)
    bodyMetal.addTube(
      [-0.68, 1.14, side * 0.47],
      [-1.46, 0.73, side * 0.48],
      0.022,
      0.022,
      10,
    );
    // Refuerzo inferior desde la barra de arneses hacia las torretas traseras
    bodyMetal.addTube(
      [-0.68, 0.68, side * 0.49],
      [-1.46, 0.73, side * 0.48],
      0.018,
      0.018,
      10,
    );
    // Base y copela dorada de torreta de suspensión trasera en el maletero
    bodyCarbon.addBox(
      -1.54,
      -1.38,
      0.52,
      0.72,
      side * 0.48 - 0.075,
      side * 0.48 + 0.075,
    );
    bodyGold.addTube(
      [-1.46, 0.72, side * 0.48],
      [-1.46, 0.755, side * 0.48],
      0.045,
      0.042,
      12,
    );
  }
  // Barra transversal del arco principal y cruz en X completa en el arco principal
  bodyMetal.addTube([-0.68, 1.15, -0.5], [-0.68, 1.15, 0.5], 0.022, 0.022, 10);
  bodyMetal.addTube([-0.68, 0.68, -0.52], [-0.68, 0.68, 0.52], 0.02, 0.02, 10);
  bodyMetal.addTube(
    [-0.68, 1.14, -0.48],
    [-0.68, 0.22, 0.52],
    0.018,
    0.018,
    10,
  );
  bodyMetal.addTube(
    [-0.68, 1.14, 0.48],
    [-0.68, 0.22, -0.52],
    0.018,
    0.018,
    10,
  );

  // Cruz en X trasera en el maletero (visible a través de la luna fastback, estilo GT3)
  bodyMetal.addTube([-0.7, 1.12, -0.46], [-1.46, 0.74, 0.47], 0.021, 0.021, 10);
  bodyMetal.addTube([-0.7, 1.12, 0.46], [-1.46, 0.74, -0.47], 0.021, 0.021, 10);
  // Nudo/cartela central dorada en el cruce de la X trasera
  bodyGold.addBox(-1.11, -1.05, 0.905, 0.955, -0.045, 0.045);
  // Bandeja interior del maletero + paredes laterales + pasos de rueda interiores cerrados (ocultan las 4 ruedas desde dentro)
  bodyMetal.addTube([-1.46, 0.74, -0.5], [-1.46, 0.74, 0.5], 0.02, 0.02, 10);
  bodyInterior.addBox(-1.68, -0.92, 0.48, 0.54, -0.64, 0.64);
  // Mamparo trasero del maletero (cierra la parte posterior del maletero bajo la luna)
  bodyInterior.addBox(-1.72, -1.64, 0.48, 0.9, -0.66, 0.66);

  for (const side of [-1, 1]) {
    // Paneles laterales interiores del maletero (separan el maletero de los pasos de rueda traseros)
    const zIn = side * 0.58;
    const zOut = side * 0.65;
    bodyInterior.addBox(
      -1.7,
      -0.9,
      0.48,
      0.92,
      Math.min(zIn, zOut),
      Math.max(zIn, zOut),
    );

    // Paso de rueda interior trasero abovedado (cubre por completo el neumático trasero desde cualquier ángulo)
    const tubR = 0.41;
    const tubRings = [];
    for (let k = 0; k <= 12; k++) {
      const a = (k / 12) * Math.PI;
      const rx = -1.28 + Math.cos(a) * tubR;
      const ry = 0.37 + Math.sin(a) * tubR;
      tubRings.push([
        [rx, ry, side * 0.58],
        [rx, ry, side * 0.92],
      ]);
    }
    bodyInterior.addGrid(tubRings, side === -1);
    bodyInterior.addGrid(tubRings, side === 1);

    // Paneles interiores de puerta + mamparos de pasos de rueda delanteros (ocultan las ruedas delanteras desde el habitáculo)
    const zDoorIn = side * 0.71;
    const zDoorOut = side * 0.76;
    bodyInterior.addBox(
      -0.92,
      0.86,
      0.14,
      0.8,
      Math.min(zDoorIn, zDoorOut),
      Math.max(zDoorIn, zDoorOut),
    );
    // Cortafuegos delantero + cierre interior de pasos de rueda delanteros
    bodyInterior.addBox(0.8, 0.88, 0.12, 0.78, -0.76, 0.76);
    bodyInterior.addBox(
      0.86,
      1.76,
      0.14,
      0.72,
      Math.min(side * 0.58, side * 0.63),
      Math.max(side * 0.58, side * 0.63),
    );
  }

  // Retrovisor interior
  bodyCarbon.addBox(0.28, 0.33, 1.07, 1.13, -0.09, 0.09);
  bodyMirrorGlass.addBox(0.274, 0.282, 1.075, 1.125, -0.085, 0.085);
}
}
