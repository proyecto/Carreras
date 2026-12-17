import fs from "fs";
import path from "path";
import { PrimBuilder } from "../../glb/prim-builder.mjs";
import { clamp, lerp, smoothstep, evalCurve } from "../../glb/math.mjs";
import { exportCarGlb } from "../index.mjs";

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
    const swX = 0.225;
    const swY = 0.695;
    const swZ = STEER_Z;

    // Caña de dirección telescópica en carbono/aluminio + buje quick-release dorado champán
    bodyCarbon.addTube([0.44, 0.725, swZ], [swX + 0.045, swY + 0.005, swZ], 0.034, 0.030, 14);
    bodyGold.addTube([swX + 0.048, swY + 0.005, swZ], [swX + 0.016, swY, swZ], 0.028, 0.028, 14);

    // Placa central esculpida en fibra de carbono del volante mariposa 992 GT3 R (300 mm ancho)
    bodyCarbon.addBox(swX - 0.006, swX + 0.016, swY - 0.062, swY + 0.062, swZ - 0.118, swZ + 0.118);
    // Puente superior fino en carbono con marca central de las 12 en punto en Cream Beige
    bodyCarbon.addTube(
      [swX, swY + 0.088, swZ - 0.095],
      [swX, swY + 0.088, swZ + 0.095],
      0.011,
      0.011,
      10,
    );
    interiorCream.addTube(
      [swX, swY + 0.088, swZ - 0.011],
      [swX, swY + 0.088, swZ + 0.011],
      0.0125,
      0.0125,
      10,
    );
    // Puente inferior achatado GT3 R
    bodyCarbon.addTube(
      [swX, swY - 0.082, swZ - 0.088],
      [swX, swY - 0.082, swZ + 0.088],
      0.011,
      0.011,
      10,
    );

    // Dos empuñaduras ergonómicas laterales esculpidas en Cuero Beige/Mocha
    for (const side of [-1, 1]) {
      const gripPts = [
        [swX, swY + 0.088, swZ + side * 0.095],
        [swX - 0.004, swY + 0.055, swZ + side * 0.142],
        [swX - 0.006, swY + 0.002, swZ + side * 0.148],
        [swX - 0.004, swY - 0.052, swZ + side * 0.138],
        [swX, swY - 0.082, swZ + side * 0.088],
      ];
      interiorBeige.addCurvedPipe(gripPts, 0.0185, 0.0185, 12, 2);

      // Ruedas codificadoras de pulgar (thumb rotary encoders) en oro champán
      bodyGold.addTube(
        [swX - 0.010, swY + 0.025, swZ + side * 0.096],
        [swX + 0.004, swY + 0.025, swZ + side * 0.096],
        0.011,
        0.011,
        10,
      );

      // Levas magnéticas traseras superiores (cambio secuencial) + inferiores (doble embrague) en carbono/aluminio
      bodyCarbon.addBox(
        swX + 0.024,
        swX + 0.032,
        swY + 0.010,
        swY + 0.068,
        swZ + side * 0.085,
        swZ + side * 0.132,
      );
      bodyMetal.addBox(
        swX + 0.026,
        swX + 0.034,
        swY - 0.058,
        swY - 0.012,
        swZ + side * 0.075,
        swZ + side * 0.116,
      );
    }

    // 3 selectores rotativos centrales (ABS, TC, Map) en el frente del volante
    for (const [dy, dz] of [
      [-0.022, -0.044],
      [-0.032, 0.0],
      [-0.022, 0.044],
    ]) {
      bodyMetal.addTube(
        [swX - 0.006, swY + dy, swZ + dz],
        [swX - 0.016, swY + dy, swZ + dz],
        0.013,
        0.011,
        12,
      );
      bodyGold.addTube(
        [swX - 0.014, swY + dy, swZ + dz],
        [swX - 0.020, swY + dy, swZ + dz],
        0.007,
        0.006,
        10,
      );
    }

    // 8 botones táctiles retroiluminados con guardas protectoras
    for (const [dy, dz, btnMat] of [
      [0.042, -0.078, cockpitLeds],
      [0.022, -0.068, bodyGold],
      [-0.002, -0.074, taillights],
      [-0.038, -0.076, interiorCream],
      [0.042, 0.078, cockpitLeds],
      [0.022, 0.068, bodyGold],
      [-0.002, 0.074, taillights],
      [-0.038, 0.076, interiorCream],
    ]) {
      bodyMetal.addTube(
        [swX - 0.005, swY + dy, swZ + dz],
        [swX - 0.011, swY + dy, swZ + dz],
        0.0085,
        0.0085,
        10,
      );
      btnMat.addTube(
        [swX - 0.009, swY + dy, swZ + dz],
        [swX - 0.014, swY + dy, swZ + dz],
        0.0058,
        0.0058,
        10,
      );
    }
  }

  // 7.6) CONSOLA CENTRAL INCLINADA GT3 R EN CARBONO + FLANCOS EN CUERO BEIGE + CAMBIO SECUENCIAL + FRENO DE MANO
  {
    // Puente inclinado con flancos tapizados en Cuero Luxor Beige y frontal técnico en fibra de carbono
    const consoleLeather = [
      [
        [0.45, 0.56, -0.105],
        [0.45, 0.56, 0.105],
        [0.50, 0.44, 0.120],
        [0.50, 0.44, -0.120],
      ],
      [
        [0.06, 0.34, -0.098],
        [0.06, 0.34, 0.098],
        [0.12, 0.28, 0.115],
        [0.12, 0.28, -0.115],
      ],
    ];
    interiorBeige.addLoft(consoleLeather, true, true);

    const consoleCarbon = [
      [
        [0.442, 0.566, -0.088],
        [0.442, 0.566, 0.088],
        [0.46, 0.52, 0.088],
        [0.46, 0.52, -0.088],
      ],
      [
        [0.08, 0.348, -0.082],
        [0.08, 0.348, 0.082],
        [0.10, 0.31, 0.082],
        [0.10, 0.31, -0.082],
      ],
    ];
    bodyCarbon.addLoft(consoleCarbon, true, true);

    // Botón rojo maestro Engine Start + 8 interruptores/diales retroiluminados en la consola inclinada
    bodyMetal.addTube([0.39, 0.538, -0.045], [0.375, 0.556, -0.045], 0.018, 0.017, 14);
    taillights.addTube([0.382, 0.548, -0.045], [0.370, 0.562, -0.045], 0.013, 0.013, 14);

    for (let row = 0; row < 3; row++) {
      for (const colZ of [-0.052, 0.0, 0.052]) {
        if (row === 0 && colZ < -0.02) continue;
        const t = (row + 0.4) / 3.2;
        const bx = lerp(0.39, 0.17, t);
        const by = lerp(0.535, 0.402, t);
        bodyMetal.addTube([bx, by, colZ], [bx - 0.012, by + 0.016, colZ], 0.011, 0.009, 10);
        const ind = (row + (colZ > 0 ? 1 : 0)) % 2 === 0 ? cockpitLeds : bodyGold;
        ind.addSphere(bx - 0.012, by + 0.016, colZ, 0.0055, 6, 8);
      }
    }

    // Torreta de cambio secuencial CNC + palanca inclinada con pomo en Alcántara Beige y virola dorada
    bodyCarbon.addBox(0.12, 0.24, 0.34, 0.43, -0.075, -0.015);
    bodyMetal.addTube([0.18, 0.43, -0.045], [0.155, 0.615, -0.052], 0.009, 0.008, 10);
    bodyGold.addTube([0.157, 0.595, -0.051], [0.154, 0.615, -0.052], 0.013, 0.013, 12);
    interiorBeige.addTube([0.155, 0.612, -0.052], [0.148, 0.668, -0.054], 0.018, 0.017, 14);

    // Freno de mano hidráulico vertical junto a la torreta
    bodyMetal.addTube([0.08, 0.36, 0.042], [-0.02, 0.54, 0.042], 0.0085, 0.008, 10);
    interiorMocha.addTube([0.02, 0.47, 0.042], [-0.03, 0.558, 0.042], 0.0135, 0.013, 10);
  }

  // 7.7) PEDALERA FLOOR-MOUNTED EN ALUMINIO CNC + REPOSAPIÉS Y EXTINTOR FIA EN LADO COPILOTO
  {
    bodyTrimDark.addBox(0.68, 0.82, 0.168, 0.215, -0.50, -0.18);
    // Embrague, freno con doble cilindro maestro y acelerador largo Porsche
    for (const [pz, hPed] of [
      [-0.45, 0.31],
      [-0.34, 0.32],
      [-0.23, 0.35],
    ]) {
      bodyMetal.addTube([0.76, 0.20, pz], [0.71, hPed, pz], 0.008, 0.007, 8);
      bodyMetal.addBox(0.695, 0.715, hPed - 0.045, hPed + 0.035, pz - 0.026, pz + 0.026);
    }
    // Reposapiés inclinado de aluminio en el lado copiloto + extintor de competición cromado/dorado
    const footRest = [
      [
        [0.64, 0.17, 0.18],
        [0.64, 0.17, 0.58],
      ],
      [
        [0.80, 0.38, 0.18],
        [0.80, 0.38, 0.58],
      ],
    ];
    bodyMetal.addGrid(footRest, true);
    // Extintor FIA montado longitudinalmente delante del asiento del copiloto
    bodyMetal.addTube([0.22, 0.215, 0.34], [0.50, 0.215, 0.34], 0.046, 0.046, 16);
    bodyGold.addTube([0.50, 0.215, 0.34], [0.545, 0.215, 0.34], 0.020, 0.016, 12);
    bodyTrimDark.addTube([0.28, 0.215, 0.34], [0.30, 0.215, 0.34], 0.049, 0.049, 16);
    bodyTrimDark.addTube([0.42, 0.215, 0.34], [0.44, 0.215, 0.34], 0.049, 0.049, 16);
  }

  // 7.8) DOS ASIENTOS BAQUET FIA PORSCHE GT3 ESCULPIDOS EN CUERO BEIGE + CENTRO ALCÁNTARA CREAM + CARCASA CARBONO + ARNESES 6 PUNTOS
  // Nota: El reposacabezas del piloto queda en X = -0.36 .. -0.29, detrás de cockpitCam [-0.18, 0.955, -0.34] (0 obstrucción!)
  for (const sz of [-0.34, 0.34]) {
    // Raíles laterales de aluminio anodizado anclados al piso
    for (const rz of [-0.20, 0.20]) {
      bodyMetal.addBox(-0.34, 0.14, 0.165, 0.215, sz + rz - 0.014, sz + rz + 0.014);
    }

    // 1) Banqueta anatómica con orejeras altas en Cuero Luxor Beige y carcasa inferior en carbono
    const baseSlices = [
      // [x, yBot, yTop, halfW, bolsterH]
      [-0.32, 0.185, 0.235, 0.215, 0.095],
      [-0.18, 0.190, 0.242, 0.225, 0.105],
      [-0.04, 0.202, 0.255, 0.222, 0.095],
      [0.10, 0.220, 0.272, 0.205, 0.072],
      [0.18, 0.232, 0.262, 0.185, 0.038],
    ];
    const cushionRings = [];
    const shellBaseRings = [];
    for (const [bx, by0, by1, bhw, bh] of baseSlices) {
      cushionRings.push([
        [bx, by1 + bh, sz - bhw],
        [bx, by1 + bh * 0.92, sz - bhw * 0.78],
        [bx, by1 + 0.008, sz - bhw * 0.50],
        [bx, by1, sz],
        [bx, by1 + 0.008, sz + bhw * 0.50],
        [bx, by1 + bh * 0.92, sz + bhw * 0.78],
        [bx, by1 + bh, sz + bhw],
        [bx, by0 + 0.018, sz + bhw * 0.92],
        [bx, by0 + 0.018, sz - bhw * 0.92],
      ]);
      shellBaseRings.push([
        [bx, by1 + bh * 0.85, sz - bhw - 0.012],
        [bx, by0, sz - bhw * 0.92],
        [bx, by0 - 0.012, sz],
        [bx, by0, sz + bhw * 0.92],
        [bx, by1 + bh * 0.85, sz + bhw + 0.012],
      ]);
    }
    interiorBeige.addLoft(cushionRings, true, true);
    bodyCarbon.addLoft(shellBaseRings, false, false);

    // Cojín central acanalado en Alcántara Cream Beige sobre la banqueta
    for (let q = 0; q < 4; q++) {
      const qx0 = lerp(-0.24, 0.08, q / 4);
      const qx1 = qx0 + 0.068;
      const qy = lerp(0.242, 0.270, (q + 0.5) / 4);
      interiorCream.addBox(qx0, qx1, qy, qy + 0.018, sz - 0.115, sz + 0.115);
    }

    // 2) Respaldo envolvente FIA con hombros anchos, orejeras de protección lateral y carcasa trasera de fibra de carbono
    const backSlices = [
      // [y, xCenter, halfW, bolsterDepth]
      [0.24, -0.25, 0.210, 0.080],
      [0.38, -0.28, 0.218, 0.095],
      [0.54, -0.31, 0.228, 0.105],
      [0.70, -0.34, 0.250, 0.110], // Hombros envolventes GT3
      [0.82, -0.355, 0.185, 0.070], // Cuello / ojales de arnés
      [0.95, -0.37, 0.162, 0.095], // Orejeras laterales del reposacabezas FIA
      [1.04, -0.38, 0.135, 0.055], // Cima redondeada del baquet
    ];
    const backLeatherRings = [];
    const backCarbonRings = [];
    for (const [by, bxc, bhw, bd] of backSlices) {
      backLeatherRings.push([
        [bxc + bd, by, sz - bhw],
        [bxc + bd * 0.88, by, sz - bhw * 0.78],
        [bxc + 0.016, by, sz - bhw * 0.48],
        [bxc + 0.010, by, sz],
        [bxc + 0.016, by, sz + bhw * 0.48],
        [bxc + bd * 0.88, by, sz + bhw * 0.78],
        [bxc + bd, by, sz + bhw],
        [bxc - 0.022, by, sz + bhw * 0.94],
        [bxc - 0.028, by, sz],
        [bxc - 0.022, by, sz - bhw * 0.94],
      ]);
      backCarbonRings.push([
        [bxc + bd * 0.65, by, sz - bhw - 0.010],
        [bxc - 0.032, by, sz - bhw * 0.92],
        [bxc - 0.042, by, sz],
        [bxc - 0.032, by, sz + bhw * 0.92],
        [bxc + bd * 0.65, by, sz + bhw + 0.010],
      ]);
    }
    interiorBeige.addLoft(backLeatherRings, true, true);
    bodyCarbon.addLoft(backCarbonRings, false, false);

    // Inserciones acanaladas en Alcántara Cream Beige en respaldo dorsal y almohadilla de cabeza
    for (let r = 0; r < 5; r++) {
      const ry0 = lerp(0.32, 0.68, r / 5);
      const ry1 = ry0 + 0.058;
      const rx = lerp(-0.26, -0.325, (r + 0.5) / 5);
      interiorCream.addBox(rx, rx + 0.024, ry0, ry1, sz - 0.105, sz + 0.105);
    }
    // Almohadilla anatómica del reposacabezas en Alcántara Cream Beige
    interiorCream.addBox(-0.365, -0.335, 0.88, 1.00, sz - 0.088, sz + 0.088);

    // Dos pasacintas metálicos de aluminio cepillado en la zona de hombros para los arneses
    for (const hz of [-0.072, 0.072]) {
      bodyMetal.addBox(-0.385, -0.328, 0.785, 0.832, sz + hz - 0.032, sz + hz + 0.032);
      bodyTrimDark.addBox(-0.388, -0.325, 0.793, 0.824, sz + hz - 0.022, sz + hz + 0.022);
    }

    // Arneses FIA de 6 puntos en tono Saddle Mocha/Cognac con hebilla central rotativa en oro/aluminio
    for (const hz of [-0.072, 0.072]) {
      // Tirantes desde la barra trasera de la jaula atravesando el baquet y bajando al abdomen
      interiorMocha.addCurvedPipe(
        [
          [-0.50, 0.78, sz + hz],
          [-0.34, 0.81, sz + hz],
          [-0.27, 0.60, sz + hz * 0.92],
          [-0.18, 0.39, sz + hz * 0.68],
          [-0.08, 0.275, sz + hz * 0.32],
        ],
        0.015,
        0.015,
        6,
        1,
      );
      // Ajustadores metálicos de pecho
      bodyMetal.addBox(-0.26, -0.23, 0.54, 0.57, sz + hz * 0.9 - 0.022, sz + hz * 0.9 + 0.022);
    }
    // Cinturón pélvico y submarino + hebilla rotativa CNC
    interiorMocha.addTube([-0.10, 0.265, sz - 0.17], [-0.07, 0.275, sz + 0.17], 0.014, 0.014, 6);
    interiorMocha.addTube([0.06, 0.258, sz], [-0.07, 0.275, sz], 0.012, 0.012, 6);
    bodyGold.addTube([-0.085, 0.272, sz], [-0.068, 0.286, sz], 0.024, 0.024, 14);
  }

  // Espejo retrovisor interior panorámico GT3 en el borde superior del parabrisas
  bodyTrimDark.addTube([0.38, 1.205, 0.0], [0.40, 1.155, 0.0], 0.0065, 0.0065, 6);
  bodyTrimDark.addBox(0.385, 0.408, 1.125, 1.164, -0.095, 0.095);
  bodyMirrorGlass.addQuad(
    [0.383, 1.129, -0.088],
    [0.383, 1.129, 0.088],
    [0.383, 1.160, 0.088],
    [0.383, 1.160, -0.088],
    [-1, 0, 0],
  );

  // 7.9) JAULA ANTIVUELCO FIA GT3 COMPLETA EN ACERO CROMO-MOLIBDENO NEGRO SATINADO (pegada al pilar A, 0 obstrucción de vista)
  {
    const rcR = 0.0175;
    for (const side of [-1, 1]) {
      // Arco principal detrás de los baquets (x = -0.50)
      bodyTrimDark.addTube([-0.50, 0.18, side * 0.64], [-0.50, 1.175, side * 0.51], rcR, rcR, 10);
      // Larguero superior lateral pegado al techo
      bodyTrimDark.addTube([-0.50, 1.175, side * 0.51], [0.33, 1.192, side * 0.535], rcR * 0.9, rcR * 0.9, 10);
      // Bajante frontal curvado abrazando por dentro el pilar A real (vista panorámica limpia desde cockpit!)
      const cageAPts = [];
      for (let i = 0; i <= 8; i++) {
        const t = i / 8;
        const cx = lerp(0.33, 0.80, t);
        const cy =
          lerp(1.192, 0.80, t) +
          Math.sin(t * Math.PI) * 0.024;
        const cz = side * lerp(0.535, topEdgeZ(0.82) - 0.082, t);
        cageAPts.push([cx, cy, cz]);
      }
      bodyTrimDark.addCurvedPipe(cageAPts, rcR * 0.9, rcR * 0.9, 10, 1);
      // Barra lateral anti-intrusión en puerta
      bodyTrimDark.addTube([-0.50, 0.52, side * 0.65], [0.76, 0.36, side * 0.68], rcR * 0.88, rcR * 0.88, 8);
      // Tirantes traseros bajando hacia las torretas de suspensión trasera (visibles por la luneta fastback!)
      bodyTrimDark.addTube([-0.50, 1.15, side * 0.49], [-1.34, 0.78, side * 0.46], rcR * 0.92, rcR * 0.92, 10);
    }
    // Travesaño superior del arco principal, barra horizontal de arneses y cruceta diagonal en X
    bodyTrimDark.addTube([-0.50, 1.175, -0.51], [-0.50, 1.175, 0.51], rcR, rcR, 10);
    bodyTrimDark.addTube([-0.50, 0.78, -0.57], [-0.50, 0.78, 0.57], rcR * 0.95, rcR * 0.95, 10);
    bodyTrimDark.addTube([-0.50, 1.16, -0.49], [-0.50, 0.24, 0.60], rcR * 0.85, rcR * 0.85, 8);
    bodyTrimDark.addTube([-0.50, 1.16, 0.49], [-0.50, 0.24, -0.60], rcR * 0.85, rcR * 0.85, 8);
    // Travesaño superior delantero pegado al borde superior del parabrisas (fuera del campo visual)
    bodyTrimDark.addTube([0.33, 1.196, -0.535], [0.33, 1.196, 0.535], rcR * 0.8, rcR * 0.8, 8);
  }
}
}
