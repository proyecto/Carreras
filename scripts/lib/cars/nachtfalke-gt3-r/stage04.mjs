/**
 * stage04.mjs - Retrovisores exteriores y puesto de conducción delantero del Nachtfalke GT3 R.
 * Responsabilidad Única (SRP):
 * - Construir los retrovisores aerodinámicos, bañera, paneles de puerta, salpicadero, cuadro DDU y caña de volante.
 * - Delegar la consola central, pedalera, asientos baquet y jaula FIA en stage04-seats-cage.mjs.
 */
import { clamp, lerp, smoothstep, evalCurve } from "../../glb/math.mjs";
import { buildStage04SeatsAndCage } from "./stage04-seats-cage.mjs";

/**
 * Ejecuta la etapa 4 de construcción geométrica de retrovisores e interior del Nachtfalke GT3 R.
 * @param {any} ctx Contexto compartido de builders y curvas paramétricas del vehículo.
 * @returns {void}
 */
export function stage04(ctx) {
  const { bodyBlack, bodyCarbon, bodyTrimDark, glassCabin, glassHeadlight, headlights, taillights, interiorBeige, interiorCream, interiorMocha, bodyMetal, cockpitLeds, bodyGold, bodyMirrorGlass, wheelTire, wheelRim, wheelBrakeDisc, X_REAR, X_FRONT, WHEEL_R, RIDE_DROP, XF_HUB, XR_HUB, HUBS, HW_CURVE, hwAt, beltYAt, SIDE_TOP_TUMBLE, topEdgeZ, flankZAbs, hoodNostrilDepth, hoodSurfaceY, ROOF_X_FRONT, ROOF_X_REAR, roofYCenter, roofYEdge, roofZEdge, wheelArchCutY } = ctx;


// ============================================================================
// 6. RETROVISORES EXTERIORES AERODINÁMICOS 992 GT3 R (POSICIÓN ADELANTADA VISIBLE DESDE COCKPIT)
// ============================================================================
for (const side of [-1, 1]) {
  // Brazo doble hueco aerodinámico en carbono saliendo de la esquina delantera de la puerta (x = 0.64)
  const zDoor = side * (topEdgeZ(0.64) - 0.015);
  const mx = 0.56,
    my = 0.945,
    mz = side * 0.995;
  bodyCarbon.addTube([0.66, 0.848, zDoor], [mx + 0.035, my - 0.020, mz - side * 0.045], 0.013, 0.010, 8);
  bodyCarbon.addTube([0.58, 0.846, zDoor], [mx - 0.010, my - 0.022, mz - side * 0.045], 0.011, 0.009, 8);

  // Carcasa redondeada en Negro Jet Black
  const podRings = [];
  const zStations = [0.905, 0.945, 0.995, 1.045, 1.078];
  const rYs = [0.024, 0.040, 0.043, 0.036, 0.017];
  const xFs = [0.615, 0.645, 0.650, 0.632, 0.595];
  for (let i = 0; i < zStations.length; i++) {
    const z = side * zStations[i];
    const ry = rYs[i];
    const xf = xFs[i];
    const xb = 0.525;
    const xm = (xf + xb) * 0.5;
    const hx = (xf - xb) * 0.5;
    const ring = [];
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      ring.push([xm + Math.cos(a) * hx, my + Math.sin(a) * ry, z]);
    }
    podRings.push(side > 0 ? ring : ring.slice().reverse());
  }
  bodyBlack.addLoft(podRings, true, true);

  // Cristal espejo reflectante (matId 10) orientado hacia el piloto (-X) con winding CCW coherente
  const zIn = side * 0.922;
  const zOut = side * 1.058;
  const xIn = 0.528;
  const xOut = 0.514;
  const nrm = [-0.985, 0.0, -side * 0.17];
  if (side > 0) {
    bodyMirrorGlass.addQuad(
      [xIn, my - 0.028, zIn],
      [xOut, my - 0.028, zOut],
      [xOut, my + 0.028, zOut],
      [xIn, my + 0.028, zIn],
      nrm,
    );
  } else {
    bodyMirrorGlass.addQuad(
      [xOut, my - 0.028, zOut],
      [xIn, my - 0.028, zIn],
      [xIn, my + 0.028, zIn],
      [xOut, my + 0.028, zOut],
      nrm,
    );
  }
}

// ============================================================================
// 7. INTERIOR DE ALTA FIDELIDAD EN BEIGE (LUXOR BEIGE + CREAM ALCANTARA + SADDLE MOCHA)
// ============================================================================
{
  // 7.1) Bañera del habitáculo: suelo en Mocha Tan, túnel central acolchado en Cuero Luxor Beige y mamparo trasero capitoné
  interiorMocha.addBox(-0.66, 0.94, 0.135, 0.162, -0.74, 0.74);

  // Alfombrillas ribeteadas en Beige claro en los huecos de pies de piloto y copiloto
  for (const fz of [-0.40, 0.40]) {
    interiorMocha.addBox(-0.08, 0.78, 0.161, 0.168, fz - 0.22, fz + 0.22);
    // Ribete perimetral en cuero Luxor Beige
    const matBorder = [
      [-0.07, 0.170, fz - 0.215],
      [0.77, 0.170, fz - 0.215],
      [0.77, 0.170, fz + 0.215],
      [-0.07, 0.170, fz + 0.215],
      [-0.07, 0.170, fz - 0.215],
    ];
    interiorBeige.addCurvedPipe(matBorder, 0.0055, 0.0055, 6, 0);
  }
  // Talonera antideslizante de aluminio fresado bajo los pedales del piloto
  bodyMetal.addBox(0.38, 0.66, 0.167, 0.174, -0.51, -0.23);

  // Cierre frontal del hueco de pies (cortafuegos delantero tapizado en cuero Beige)
  interiorBeige.addBox(0.84, 0.94, 0.15, 0.76, -0.72, 0.72);

  // Mamparo trasero / bandeja posterior 911 contorneada bajo los pilares C en Cuero Luxor Beige + costillas Alcántara Cream
  {
    const bhRings = [];
    for (const bx of [-0.66, -0.58]) {
      const ring = [
        [bx, 0.16, -0.68],
        [bx, 0.74, -0.66],
        [bx, 0.84, -0.44],
        [bx, 0.87, 0.0],
        [bx, 0.84, 0.44],
        [bx, 0.74, 0.66],
        [bx, 0.16, 0.68],
      ];
      bhRings.push(ring);
    }
    interiorBeige.addLoft(bhRings, true, true);
    for (let k = -4; k <= 4; k++) {
      const qz = k * 0.12;
      const yTopQ = 0.85 - (qz * qz) * 0.18;
      interiorCream.addTube([-0.575, 0.30, qz], [-0.575, yTopQ, qz], 0.015, 0.013, 8);
    }
  }

  // Túnel central estructural Porsche 992 tapizado en Cuero Luxor Beige con costura doble Cream Beige
  const tunnelRings = [
    [
      [-0.60, 0.16, -0.135],
      [-0.60, 0.31, -0.112],
      [-0.60, 0.33, 0.0],
      [-0.60, 0.31, 0.112],
      [-0.60, 0.16, 0.135],
    ],
    [
      [0.14, 0.16, -0.132],
      [0.14, 0.33, -0.108],
      [0.14, 0.35, 0.0],
      [0.14, 0.33, 0.108],
      [0.14, 0.16, 0.132],
    ],
    [
      [0.54, 0.16, -0.145],
      [0.54, 0.44, -0.115],
      [0.54, 0.46, 0.0],
      [0.54, 0.44, 0.115],
      [0.54, 0.16, 0.145],
    ],
  ];
  interiorBeige.addLoft(tunnelRings, false, false);
  for (const sz of [-0.095, 0.095]) {
    interiorCream.addCurvedPipe(
      [
        [-0.58, 0.318, sz],
        [0.14, 0.338, sz],
        [0.48, 0.435, sz],
      ],
      0.004,
      0.004,
      6,
      1,
    );
  }

  // 7.2) PANELES INTERIORES DE PUERTA ESCULPIDOS EN CUERO BEIGE + ALCÁNTARA CREAM + ALTAVOZ BURMESTER + TIRADOR GT3
  for (const side of [-1, 1]) {
    const zOut = side * 0.78;
    const zIn = side * 0.725;
    const zA = Math.min(zIn, zOut);
    const zB = Math.max(zIn, zOut);

    // Cuerpo principal del panel de puerta en Cuero Nappa Luxor Beige
    interiorBeige.addBox(-0.56, 0.72, 0.16, 0.745, zA, zB);
    // Lomo superior del panel de puerta en Mocha Tan antirreflejos (enrasado exactamente con el salpicadero 992)
    interiorMocha.addBox(-0.56, 0.70, 0.742, 0.808, zA, zB);
    // Moldura horizontal de aluminio cepillado bajo el lomo superior
    bodyMetal.addBox(-0.48, 0.74, 0.742, 0.756, side * 0.715, side * 0.735);

    // Panel central acanalado en Alcántara Cream Beige
    const zCard = side * 0.718;
    interiorCream.addBox(-0.38, 0.56, 0.38, 0.68, zCard - 0.008, zCard + 0.008);
    for (const ry of [0.44, 0.51, 0.58, 0.64]) {
      interiorBeige.addTube([-0.36, ry, zCard - side * 0.006], [0.54, ry, zCard - side * 0.006], 0.004, 0.004, 6);
    }

    // Reposabrazos ergonómico acolchado en Cuero Luxor Beige
    const zArmA = Math.min(side * 0.665, side * 0.728);
    const zArmB = Math.max(side * 0.665, side * 0.728);
    interiorBeige.addBox(-0.30, 0.42, 0.46, 0.515, zArmA, zArmB);

    // Tirador de correa textil GT3 (pull strap) en Saddle/Gold + marco metálico
    bodyMetal.addBox(0.18, 0.24, 0.54, 0.585, side * 0.708, side * 0.724);
    bodyGold.addCurvedPipe(
      [
        [0.21, 0.565, side * 0.714],
        [0.19, 0.525, side * 0.685],
        [0.21, 0.545, side * 0.714],
      ],
      0.0065,
      0.0065,
      6,
      1,
    );

    // Altavoz circular delantero con rejilla y aro de aluminio cepillado
    bodyMetal.addTube(
      [0.58, 0.31, side * 0.728],
      [0.58, 0.31, side * 0.706],
      0.078,
      0.075,
      20,
    );
    bodyTrimDark.addTube(
      [0.58, 0.31, side * 0.718],
      [0.58, 0.31, side * 0.703],
      0.066,
      0.065,
      18,
    );

    // Guarnicionado interior beige curvado siguiendo exactamente el pilar A exterior (0 intrusión en el parabrisas!)
    const aTrimPts = [];
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      const ax = lerp(0.82, ROOF_X_FRONT + 0.01, t);
      const ay =
        lerp(beltYAt(0.84) - 0.012, roofYEdge(ROOF_X_FRONT) - 0.018, t) +
        Math.sin(t * Math.PI) * 0.026;
      const az = side * lerp(topEdgeZ(0.84) - 0.068, roofZEdge(ROOF_X_FRONT) - 0.028, t);
      aTrimPts.push([ax, ay, az]);
    }
    interiorCream.addCurvedPipe(aTrimPts, 0.013, 0.012, 8, 1);
  }

  // Tapizado interior del techo (headliner) en Alcántara Cream Beige ligeramente rehundido bajo la chapa
  {
    const hlGrid = [];
    for (let i = 0; i <= 8; i++) {
      const x = lerp(ROOF_X_REAR + 0.03, ROOF_X_FRONT - 0.03, i / 8);
      const ze = roofZEdge(x) - 0.04;
      const row = [];
      for (let j = 0; j <= 8; j++) {
        const s = lerp(-1, 1, j / 8);
        const zn = Math.abs(s);
        row.push([x, lerp(roofYCenter(x), roofYEdge(x), zn * zn) - 0.016, s * ze]);
      }
      hlGrid.push(row);
    }
    interiorCream.addGrid(hlGrid, true);
  }

  // 7.3) SALPICADERO ESCALONADO HORIZONTAL PORSCHE 992 BICOLOR (MOCHA ARRIBA + CUERO BEIGE ABAJO + SPORT CHRONO)
  {
    // Plancha superior antirreflejos en Cuero Mocha Tan con pespunte frontal Cream Beige
    const dashTop = [];
    for (let ix = 0; ix <= 6; ix++) {
      const u = ix / 6;
      const x = lerp(0.46, 0.85, u);
      const y = lerp(0.755, 0.828, u);
      const row = [];
      for (let iz = 0; iz <= 16; iz++) {
        const s = lerp(-1, 1, iz / 16);
        const z = s * 0.72;
        const arch = (1 - s * s) * 0.012;
        row.push([x, y + arch, z]);
      }
      dashTop.push(row);
    }
    interiorMocha.addGrid(dashTop, false);

    // Pespunte frontal en Cream Beige a todo lo ancho del salpicadero 992
    const dashStitch = [];
    for (let iz = 0; iz <= 16; iz++) {
      const s = lerp(-1, 1, iz / 16);
      dashStitch.push([0.456, 0.756 + (1 - s * s) * 0.012, s * 0.71]);
    }
    interiorCream.addCurvedPipe(dashStitch, 0.0035, 0.0035, 6, 0);

    // Repisa horizontal característica del 992 con moldura de aluminio cepillado y fascia inferior en Cuero Luxor Beige
    bodyMetal.addBox(0.438, 0.49, 0.732, 0.748, -0.71, 0.71);
    interiorBeige.addBox(0.445, 0.82, 0.535, 0.734, -0.71, 0.71);

    // Guantera acolchada del lado copiloto + moldura posavasos 992 + asidero metálico
    interiorCream.addBox(0.440, 0.452, 0.565, 0.695, 0.18, 0.64);
    bodyMetal.addBox(0.435, 0.446, 0.680, 0.694, 0.34, 0.48);

    // Aireadores de climatización (izquierdo, central doble y derecho) con marcos metálicos y lamas oscuras
    for (const [vz0, vz1] of [
      [-0.68, -0.56],
      [-0.12, -0.015],
      [0.015, 0.12],
      [0.56, 0.68],
    ]) {
      bodyMetal.addBox(0.436, 0.455, 0.688, 0.728, vz0, vz1);
      bodyTrimDark.addBox(0.434, 0.452, 0.693, 0.723, vz0 + 0.006, vz1 - 0.006);
      bodyMetal.addBox(0.432, 0.445, 0.706, 0.710, vz0 + 0.008, vz1 - 0.008);
    }

    // CRONÓMETRO ICÓNICO PORSCHE SPORT CHRONO EN LA CIMA CENTRAL DEL SALPICADERO
    {
      const cx = 0.56,
        cy = 0.805,
        cz = 0.0;
      // Capilla aerodinámica en cuero Mocha sobre el reloj
      interiorMocha.addTube([cx + 0.08, cy - 0.01, cz], [cx - 0.02, cy, cz], 0.044, 0.048, 18);
      // Bisel circular de titanio cepillado
      bodyMetal.addTube([cx - 0.012, cy, cz], [cx - 0.026, cy, cz], 0.044, 0.042, 20);
      // Esfera del cronómetro en Cream Beige con aguja dorada
      interiorCream.addTube([cx - 0.018, cy, cz], [cx - 0.028, cy, cz], 0.037, 0.037, 18);
      bodyGold.addBox(cx - 0.032, cx - 0.026, cy - 0.003, cy + 0.028, cz - 0.003, cz + 0.003);
    }
  }

  // 7.4) CÚPULA DEL CUADRO, PANTALLA DIGITAL PORSCHE GT3 DDU 10.3" Y BARRA DE CAMBIO LED
  const STEER_Z = -0.34;
  {
    // Visera curva gruesa sobre el cuadro tapizada en Cuero Mocha (enmarcando limpiamente los 9 LEDs y la pantalla DDU)
    const binnacleRings = [];
    for (const [bx, rZ, rY] of [
      [0.392, 0.192, 0.108],
      [0.47, 0.198, 0.112],
      [0.60, 0.172, 0.088],
    ]) {
      const outer = [];
      const inner = [];
      for (let k = 0; k <= 12; k++) {
        const a = (k / 12) * Math.PI;
        outer.push([bx, 0.746 + Math.sin(a) * rY, STEER_Z + Math.cos(a) * rZ]);
        inner.push([bx, 0.746 + Math.sin(a) * (rY - 0.012), STEER_Z + Math.cos(a) * (rZ - 0.012)]);
      }
      binnacleRings.push([...outer, ...inner.reverse()]);
    }
    interiorMocha.addLoft(binnacleRings, true, true);

    // Carcasa en fibra de carbono de la pantalla Porsche Motorsport DDU 10.3"
    bodyCarbon.addBox(0.395, 0.435, 0.675, 0.805, STEER_Z - 0.155, STEER_Z + 0.155);
    bodyTrimDark.addBox(0.390, 0.398, 0.684, 0.794, STEER_Z - 0.145, STEER_Z + 0.145);

    // Gran esfera central del tacómetro Porsche (anillo metálico + arco RPM luminoso + aguja dorada)
    bodyMetal.addTube(
      [0.396, 0.740, STEER_Z],
      [0.385, 0.740, STEER_Z],
      0.052,
      0.050,
      24,
    );
    bodyTrimDark.addTube(
      [0.392, 0.740, STEER_Z],
      [0.383, 0.740, STEER_Z],
      0.045,
      0.045,
      22,
    );
    bodyGold.addBox(0.380, 0.385, 0.738, 0.778, STEER_Z - 0.003, STEER_Z + 0.003);

    // Dos sub-pantallas digitales de telemetría a izquierda y derecha del tacómetro
    for (const dz of [-0.098, 0.098]) {
      cockpitLeds.addBox(0.386, 0.391, 0.702, 0.772, STEER_Z + dz - 0.036, STEER_Z + dz + 0.036);
      bodyTrimDark.addBox(0.384, 0.388, 0.708, 0.764, STEER_Z + dz - 0.031, STEER_Z + dz + 0.031);
    }

    // Barra superior de 9 LEDs de cambio (shift lights) sobre la pantalla DDU
    bodyCarbon.addBox(0.386, 0.412, 0.804, 0.824, STEER_Z - 0.095, STEER_Z + 0.095);
    for (let i = -4; i <= 4; i++) {
      const lz = STEER_Z + i * 0.019;
      const ledTarget = Math.abs(i) >= 3 ? taillights : Math.abs(i) >= 2 ? bodyGold : cockpitLeds;
      ledTarget.addSphere(0.384, 0.814, lz, 0.0048, 6, 8);
    }
  }

  // 7.5) VOLANTE MARIPOSA PORSCHE 992 GT3 R (2023) CON EMPUÑADURAS BEIGE/MOCHA, 10 BOTONES, ENCODERS Y 4 LEVAS
  {
    const swX = 0.205;
    const swY = 0.785;
    const swZ = STEER_Z;

    // Caña de dirección telescópica fija en carbono/aluminio + soporte CNC + quick-release
    bodyCarbon.addTube([0.44, 0.795, swZ], [swX + 0.052, swY + 0.004, swZ], 0.034, 0.030, 14);
    bodyMetal.addBox(swX + 0.048, swX + 0.095, swY - 0.042, swY + 0.042, swZ - 0.048, swZ + 0.048);
    bodyGold.addTube([swX + 0.050, swY + 0.002, swZ], [swX + 0.018, swY, swZ], 0.028, 0.028, 14);

    // El aro del volante GT3 RSR se carga desde models/cars/parts/steering_wheel_gt3_rsr_fitted.glb
    ctx.steeringWheelParts = [];
  }
}

  buildStage04SeatsAndCage(ctx);
}
