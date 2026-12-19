import fs from "fs";
import path from "path";
import { writeGlb } from "../../glb/glb-writer.mjs";
import { GT3PrimBuilder as PrimBuilder } from "../gt3-prim-builder.mjs";
import { exportCarGlb } from "../index.mjs";

export function stage05(ctx) {
  const { wheelArchCutout, makeBodyRing, bodyStations, denseBodyStations, bodyMain, makeRoofPanelRing, glassCab, bodyCarbon, bodyInterior, bodyHarnesses, bodyMetal, bodyCouplers, headlights, taillights, wheelAccentGreen, bodyMirrorGlass, swX, rotarySpecs, btnLayout, rcR } = ctx;

// ---- 6c) Líneas de corte / juntas de apertura (puertas laterales + manillas enrasadas + capó delantero + cierres rápidos) ----
{
  // Interpolador exacto de la superficie de bodyStations en cualquier X (para que las juntas vayan pegadas al milímetro)
  const sampleBody = (x) => {
    for (let i = 0; i < bodyStations.length - 1; i++) {
      const a = bodyStations[i],
        b = bodyStations[i + 1];
      if ((x <= a.x && x >= b.x) || (x >= a.x && x <= b.x)) {
        const t = (a.x - x) / (a.x - b.x || 1);
        const lerp = (u, v) => u + (v - u) * t;
        return {
          ySill: lerp(a.ySill, b.ySill),
          yMid: lerp(a.yMid, b.yMid),
          yBelt: lerp(a.yBelt, b.yBelt),
          yTop: lerp(a.yTop, b.yTop),
          wSill: lerp(a.wMid * 0.96, b.wMid * 0.96),
          wMid: lerp(a.wMid, b.wMid),
          wBelt: lerp(a.wBelt, b.wBelt),
          wCrown: lerp(a.wCrown, b.wCrown),
        };
      }
    }
    const last = bodyStations[bodyStations.length - 1];
    return { ...last, wSill: last.wMid * 0.96 };
  };

  // Superficie exacta del capó en (x, z) interpolando entre el centro (yTop) y el hombro (wCrown)
  const hoodSurfY = (x, zAbs) => {
    const s = sampleBody(x);
    const yCrown = s.yTop * 0.95 + s.yBelt * 0.05;
    const zInner = s.wCrown * 0.45;
    if (zAbs <= zInner) return s.yTop;
    const t = Math.min(1, (zAbs - zInner) / Math.max(0.01, s.wCrown - zInner));
    return s.yTop + (yCrown - s.yTop) * t;
  };

  const seamR = 0.0036; // Junta fina de carrocería (~7 mm de línea limpia y legible)

  // 1. JUNTAS DE APERTURA DE LAS DOS PUERTAS (delantera, inferior y trasera + manillas aerodinámicas enrasadas)
  for (const side of [-1, 1]) {
    // Corte vertical delantero de puerta (en X = 0.72, justo detrás del paso de rueda delantero)
    const sf = sampleBody(0.72);
    bodyCarbon.addCurvedPipe(
      [
        [0.72, sf.ySill + 0.01, side * (sf.wSill + 0.003)],
        [0.72, sf.yMid, side * (sf.wMid + 0.003)],
        [0.72, sf.yBelt, side * (sf.wBelt + 0.003)],
        [0.72, sf.yTop * 0.95 + sf.yBelt * 0.05, side * (sf.wCrown + 0.003)],
      ],
      seamR,
      6,
      1,
    );

    // Corte vertical trasero de puerta (inclinado deportivamente: X = -0.52 abajo -> X = -0.45 arriba)
    const srBot = sampleBody(-0.52);
    const srMid = sampleBody(-0.49);
    const srTop = sampleBody(-0.45);
    bodyCarbon.addCurvedPipe(
      [
        [-0.52, srBot.ySill + 0.01, side * (srBot.wSill + 0.003)],
        [-0.49, srMid.yMid, side * (srMid.wMid + 0.003)],
        [-0.46, srTop.yBelt, side * (srTop.wBelt + 0.003)],
        [
          -0.45,
          srTop.yTop * 0.95 + srTop.yBelt * 0.05,
          side * (srTop.wCrown + 0.003),
        ],
      ],
      seamR,
      6,
      1,
    );

    // Corte horizontal inferior de puerta sobre el estribo/talonera (de X = 0.72 a X = -0.52)
    const sillPts = [];
    for (const sx of [0.72, 0.42, 0.1, -0.22, -0.52]) {
      const s = sampleBody(sx);
      sillPts.push([sx, s.ySill + 0.012, side * (s.wSill + 0.003)]);
    }
    bodyCarbon.addCurvedPipe(sillPts, seamR, 6, 1);

    // Manilla de puerta aerodinámica enrasada (bolsillo oscuro + tirador fino metálico junto al corte trasero)
    const sh = sampleBody(-0.34);
    const hz = side * (sh.wBelt + 0.004);
    const hz0 = side > 0 ? sh.wBelt - 0.006 : -(sh.wBelt + 0.008);
    const hz1 = side > 0 ? sh.wBelt + 0.008 : -(sh.wBelt - 0.006);
    bodyCarbon.addBox(-0.4, -0.26, 0.765, 0.798, hz0, hz1);
    bodyMetal.addBox(
      -0.385,
      -0.275,
      0.774,
      0.789,
      hz - 0.004,
      hz + 0.004,
    );
  }

  // 2. JUNTAS DE APERTURA DEL CAPÓ DELANTERO (laterales izq/der + línea transversal curva delantera + cierres AeroCatch)
  const hoodSideXs = [0.94, 1.15, 1.38, 1.6, 1.78, 1.88];
  const hoodSideZs = [0.56, 0.54, 0.52, 0.49, 0.45, 0.41];
  for (const side of [-1, 1]) {
    const pts = hoodSideXs.map((x, idx) => {
      const zAbs = hoodSideZs[idx];
      return [x, hoodSurfY(x, zAbs) + 0.003, side * zAbs];
    });
    bodyCarbon.addCurvedPipe(pts, seamR, 6, 1);
  }
  // Línea transversal frontal curva cerrando el borde delantero del capó entre los faros
  const frontSeamPts = [
    [1.88, -0.41],
    [1.915, -0.22],
    [1.928, 0.0],
    [1.915, 0.22],
    [1.88, 0.41],
  ].map(([x, z]) => [x, hoodSurfY(x, Math.abs(z)) + 0.003, z]);
  bodyCarbon.addCurvedPipe(frontSeamPts, seamR, 6, 1);

  // Dos pequeños cierres rápidos empotrados de competición (AeroCatch) en las esquinas delanteras del capó
  for (const side of [-1, 1]) {
    const lx = 1.8,
      lz = side * 0.34;
    const ly = hoodSurfY(lx, Math.abs(lz));
    bodyCarbon.addBox(lx - 0.032, lx + 0.024, ly - 0.002, ly + 0.005, lz - 0.015, lz + 0.015);
    bodyMetal.addBox(lx - 0.018, lx + 0.012, ly + 0.002, ly + 0.007, lz - 0.007, lz + 0.007);
  }

  // 3. RETROVISORES EXTERIORES BICOLORES ESTILO HYPERCAR GT3 (brazo horizontal en carbono + carcasa inferior carbono
  //    + cubierta superior pintada en el color del coche + amplio espejo reflectante 16 × 7.5 cm orientado al piloto!)
  for (const side of [-1, 1]) {
    // 3a. Brazo aerodinámico horizontal estilizado en fibra de carbono vista saliendo de la puerta junto al pilar A
    const stalkProfile = [
      // [xCenter, yCenter, zPos, halfChordX, halfThickY]
      [0.8, 0.875, side * 0.78, 0.044, 0.014],
      [0.74, 0.915, side * 0.835, 0.03, 0.011],
      [0.67, 0.942, side * 0.895, 0.028, 0.01],
      [0.61, 0.954, side * 0.948, 0.032, 0.012],
    ];
    const stalkRings = stalkProfile.map(([xc, yc, z, hx, hy]) => {
      const ring = [
        [xc + hx, yc, z],
        [xc + hx * 0.3, yc + hy, z],
        [xc - hx * 0.6, yc + hy * 0.85, z],
        [xc - hx, yc, z],
        [xc - hx * 0.6, yc - hy * 0.85, z],
        [xc + hx * 0.3, yc - hy, z],
      ];
      return side > 0 ? ring : ring.reverse();
    });
    bodyCarbon.addLoft(stalkRings, true, true);

    // 3b. Carcasa inferior en fibra de carbono (se funde desde el brazo hasta la punta exterior del retrovisor)
    //     y cubierta superior abombada pintada en color carrocería (elevada +4.5 cm para verse completa desde el cockpit)
    const capStations = [
      // [zOffset, xFront, xBack, ySplit, yTop, yBot]
      [0.915, 0.645, 0.545, 0.968, 1.014, 0.938],
      [0.955, 0.675, 0.535, 0.971, 1.031, 0.931],
      [1.005, 0.685, 0.528, 0.974, 1.038, 0.93],
      [1.055, 0.665, 0.524, 0.978, 1.03, 0.936],
      [1.1, 0.625, 0.522, 0.982, 1.01, 0.954],
      [1.128, 0.578, 0.532, 0.986, 0.992, 0.978],
    ];

    // Mitad superior pintada (bodyMain)
    const upperRings = capStations.map(([zAbs, xF, xB, yMid, yT]) => {
      const z = side * zAbs;
      const xPeak = xB + (xF - xB) * 0.42;
      const ring = [
        [xF, yMid, z],
        [xPeak + (xF - xPeak) * 0.5, yMid + (yT - yMid) * 0.72, z],
        [xPeak, yT, z],
        [xB + 0.012, yT - (yT - yMid) * 0.14, z],
        [xB, yMid, z],
      ];
      return side > 0 ? ring : ring.reverse();
    });
    bodyMain.addLoft(upperRings, true, true);

    // Mitad inferior en fibra de carbono vista (bodyCarbon)
    const lowerRings = capStations.map(([zAbs, xF, xB, yMid, , yB]) => {
      const z = side * zAbs;
      const xLow = xB + (xF - xB) * 0.46;
      const ring = [
        [xF, yMid + 0.002, z],
        [xB, yMid + 0.002, z],
        [xB + 0.012, yB + (yMid - yB) * 0.16, z],
        [xLow, yB, z],
        [xLow + (xF - xLow) * 0.55, yB + (yMid - yB) * 0.3, z],
      ];
      return side > 0 ? ring : ring.reverse();
    });
    bodyCarbon.addLoft(lowerRings, true, true);

    // 3c. Amplio cristal espejo cromado reflectante (16 × 7.5 cm) mirando hacia atrás/piloto en la cara posterior
    const zIn = side * 0.932;
    const zOut = side * 1.09;
    const xIn = 0.533;
    const xOut = 0.518; // Ligera orientación hacia el piloto para reflejo limpio
    const yBotG = 0.942;
    const yTopG = 1.02;
    const nrm = [-0.985, 0.0, -side * 0.17];
    if (side > 0) {
      bodyMirrorGlass.addQuad(
        [xOut, yBotG, zOut],
        [xIn, yBotG, zIn],
        [xIn, yTopG, zIn],
        [xOut, yTopG, zOut],
        nrm,
      );
    } else {
      bodyMirrorGlass.addQuad(
        [xIn, yBotG, zIn],
        [xOut, yBotG, zOut],
        [xOut, yTopG, zOut],
        [xIn, yTopG, zIn],
        nrm,
      );
    }
  }
}

// ---- 7) Faros LED delanteros estilo GT3 Endurance (enrasados al milímetro en la chapa del morro sin salirse) ----
for (const side of [-1, 1]) {
  // 1. Doble tira LED horizontal envolvente pegada al contorno exacto del morro (+1.2 cm para verse continua sin huecos)
  const upperBlade = [
    [2.094, 0.446, side * 0.41], // Punta interior metida suavemente en el morro
    [2.118, 0.452, side * 0.47],
    [2.058, 0.484, side * 0.698],
    [1.944, 0.528, side * 0.818],
    [1.778, 0.568, side * 0.844],
    [1.735, 0.576, side * 0.818], // Punta trasera metida suavemente dentro de la aleta
  ];
  const lowerBlade = [
    [2.1, 0.394, side * 0.41],
    [2.124, 0.4, side * 0.47],
    [2.064, 0.432, side * 0.716],
    [1.95, 0.476, side * 0.828],
    [1.785, 0.516, side * 0.85],
    [1.742, 0.524, side * 0.822],
  ];
  headlights.addCurvedPipe(upperBlade, 0.011, 8, 2);
  headlights.addCurvedPipe(lowerBlade, 0.011, 8, 2);
  // Fino bisel oscuro enrasado justo detrás de cada tira LED (sin sobresalir de la chapa)
  bodyCarbon.addCurvedPipe(
    upperBlade.map(([x, y, z]) => [x - 0.005, y - 0.002, z * 0.992]),
    0.0145,
    8,
    2,
  );
  bodyCarbon.addCurvedPipe(
    lowerBlade.map(([x, y, z]) => [x - 0.005, y - 0.002, z * 0.992]),
    0.0145,
    8,
    2,
  );

  // 2. Módulo principal LED trapezoidal inferior enrasado en el paragolpes
  const podZ0 = side > 0 ? 0.52 : -0.66;
  const podZ1 = side > 0 ? 0.66 : -0.52;
  bodyCarbon.addBox(2.0, 2.092, 0.238, 0.352, podZ0 - 0.012, podZ1 + 0.012);
  headlights.addBox(2.088, 2.104, 0.254, 0.336, podZ0 + 0.01, podZ1 - 0.01);

  // 3. Pareja de barras auxiliares GT3 Endurance de 4 LEDs empotradas a ras en el centro del morro
  const barZ0 = side > 0 ? 0.1 : -0.3;
  const barZ1 = side > 0 ? 0.3 : -0.1;
  bodyCarbon.addBox(2.05, 2.116, 0.432, 0.482, barZ0 - 0.01, barZ1 + 0.01);
  for (let d = 0; d < 4; d++) {
    const dz = barZ0 + 0.025 + d * 0.05;
    headlights.addTube([2.112, 0.457, dz], [2.126, 0.457, dz], 0.0155, 10);
  }
}
// Carcasa oscura del cuadro de instrumentos GT3 (detrás del volante, sin rectángulo blanco cegador)
bodyCarbon.addBox(0.505, 0.525, 0.77, 0.845, -0.41, -0.21);

// Pilotos traseros LED agresivos en firma Y angular (embutidos en la rejilla superior de carbono) + 3ª luz freno + luz FIA
for (const side of [-1, 1]) {
  // 1. Barra principal horizontal superior afilada
  taillights.addCurvedPipe(
    [
      [-2.114, 0.725, side * 0.44],
      [-2.114, 0.735, side * 0.62],
      [-2.092, 0.728, side * 0.745],
    ],
    0.013,
    8,
    1,
  );
  // 2. Rama diagonal superior de la firma Y hacia la esquina exterior
  taillights.addCurvedPipe(
    [
      [-2.114, 0.728, side * 0.58],
      [-2.096, 0.758, side * 0.72],
    ],
    0.011,
    8,
    1,
  );
  // 3. Rama diagonal inferior de la firma Y + barra inferior de freno
  taillights.addCurvedPipe(
    [
      [-2.114, 0.725, side * 0.58],
      [-2.104, 0.668, side * 0.715],
      [-2.114, 0.662, side * 0.46],
    ],
    0.011,
    8,
    1,
  );
}
// 3ª luz de freno LED central alta bajo el borde del capó trasero (estilo superdeportivo)
taillights.addBox(-2.106, -2.092, 0.79, 0.808, -0.16, 0.16);
// Luz central vertical FIA de lluvia/freno centrada sobre el difusor
bodyCarbon.addBox(-2.112, -2.08, 0.275, 0.375, -0.044, 0.044);
taillights.addBox(-2.12, -2.104, 0.286, 0.364, -0.03, 0.03);

// ---- 8) Rueda canónica centrada en (0, 0, 0): neumático ultra-bajo perfil (4,7 cm) + llanta 22" ultraligera de radios en Y + disco carbocerámico ----
const wheelTire = new PrimBuilder();
wheelTire.addWheelProfile(
  [
    [0.275, -0.132],
    [0.304, -0.138],
    [0.318, -0.132],
    [0.325, -0.116],
    [0.325, 0.116],
    [0.318, 0.132],
    [0.304, 0.138],
    [0.275, 0.132],
  ],
  36,
);

const wheelRim = new PrimBuilder();
// Aro exterior 22" HUECO (barril abierto por completo para ver los frenos a través de los radios!)
wheelRim.addWheelProfile(
  [
    [0.264, -0.128],
    [0.278, -0.13],
    [0.278, -0.112],
    [0.264, -0.108],
    [0.264, 0.108],
    [0.278, 0.112],
    [0.278, 0.13],
    [0.264, 0.128],
  ],
  36,
);
  Object.assign(ctx, { wheelTire, wheelRim });
}
