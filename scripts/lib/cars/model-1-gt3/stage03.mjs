import fs from "fs";
import path from "path";
import { writeGlb } from "../../glb/glb-writer.mjs";
import { GT3PrimBuilder as PrimBuilder } from "../gt3-prim-builder.mjs";
import { exportCarGlb } from "../index.mjs";

export function stage03(ctx) {
  const { wheelArchCutout, makeBodyRing, bodyStations, denseBodyStations, bodyMain, makeRoofPanelRing, glassCab, bodyCarbon } = ctx;

// ---- 4) Interior GT3 COMPLETO (visible hasta el suelo en Y = 0.22 m!) ----
const bodyInterior = new PrimBuilder();
const bodyHarnesses = new PrimBuilder();
const bodyMetal = new PrimBuilder();
const bodyCouplers = new PrimBuilder();
const headlights = new PrimBuilder();
const taillights = new PrimBuilder();
const wheelAccentGreen = new PrimBuilder();
const bodyMirrorGlass = new PrimBuilder();
// Suelo del habitáculo (alfombra/carbono oscuro) + mamparo cortafuegos trasero + paneles interiores de puerta
bodyInterior.addBox(-0.46, 0.86, 0.21, 0.24, -0.6, 0.6);
bodyInterior.addBox(-0.5, -0.42, 0.24, 0.85, -0.6, 0.6);
// Paneles interiores de puertas (izquierda y derecha) con reposabrazos
bodyInterior.addBox(-0.4, 0.78, 0.24, 0.74, -0.63, -0.58);
bodyInterior.addBox(-0.4, 0.78, 0.24, 0.74, 0.58, 0.63);
bodyInterior.addBox(-0.1, 0.45, 0.5, 0.56, -0.58, -0.53);
bodyInterior.addBox(-0.1, 0.45, 0.5, 0.56, 0.53, 0.58);

// Huecos de los pies (footwells) de piloto y copiloto: suelo inclinado frontal + pared cortafuegos delantera
bodyInterior.addBox(0.78, 0.86, 0.23, 0.64, -0.58, 0.58);
bodyInterior.addQuad(
  [0.64, 0.24, -0.56],
  [0.64, 0.24, 0.56],
  [0.82, 0.44, 0.56],
  [0.82, 0.44, -0.56],
  [-0.75, 0.66, 0],
);

// Túnel / puente central elevado (Y = 0.24 .. 0.60, donde apoyan el cambio y el freno de mano)
bodyInterior.addBox(-0.42, 0.72, 0.24, 0.6, -0.115, 0.115);
// Placa superior de fibra de carbono del puente central + fuelles/base del cambio
bodyCarbon.addBox(-0.38, 0.52, 0.598, 0.614, -0.102, 0.102);
// Rampa delantera del puente conectando limpiamente con el salpicadero
bodyInterior.addQuad(
  [0.44, 0.6, -0.105],
  [0.44, 0.6, 0.105],
  [0.6, 0.71, 0.105],
  [0.6, 0.71, -0.105],
  [-0.58, 0.81, 0],
);
// Fuelle / base cónica de la palanca de cambios sobre el puente elevado
bodyInterior.addTube([0.27, 0.61, -0.02], [0.265, 0.65, -0.02], 0.024, 10);

// Salpicadero completo ajustado a la línea de cintura GT3 alta (Y = 0.68 .. 0.85)
bodyInterior.addBox(0.52, 0.86, 0.68, 0.85, -0.59, 0.59);
// Visera compacta del cuadro de instrumentos del piloto (baja para no tapar visibilidad)
bodyInterior.addBox(0.52, 0.74, 0.84, 0.872, -0.48, -0.14);
// Guantera del copiloto (lado derecho Z = +0.14 .. +0.55)
bodyInterior.addBox(0.49, 0.55, 0.54, 0.7, 0.14, 0.55);

// 2 Asientos baquet GT3 COMPLETOS y redondeados (desde el suelo Y=0.23 hasta Y=1.12)
bodyInterior.addGT3Seat(-0.31, true);
bodyInterior.addGT3Seat(0.31, true);

// Volante GT3 estilo mariposa en fibra de carbono (sin marcas) con pantalla central, LEDs de RPM,
// 4 selectores rotativos, 10 botones iluminados, encoders de pulgar y levas traseras (centrado en X=0.34, Y=0.78, Z=-0.31)
const swX = 0.34,
  swY = 0.825,
  swZ = -0.31;
// Columna de dirección y piña de liberación rápida (quick-release)
bodyInterior.addTube([0.62, 0.73, swZ], [swX + 0.025, swY, swZ], 0.022, 10);
// Placa frontal de fibra de carbono en forma de mariposa (cuerpo central + alas superiores e inferiores)
bodyCarbon.addBox(
  swX - 0.008,
  swX + 0.012,
  swY - 0.072,
  swY + 0.082,
  swZ - 0.082,
  swZ + 0.082,
);
bodyCarbon.addBox(
  swX - 0.008,
  swX + 0.012,
  swY + 0.042,
  swY + 0.078,
  swZ - 0.132,
  swZ + 0.132,
);
bodyCarbon.addBox(
  swX - 0.008,
  swX + 0.012,
  swY - 0.078,
  swY - 0.046,
  swZ - 0.125,
  swZ + 0.125,
);
// Protuberancia central triangular del botón naranja
bodyCarbon.addBox(
  swX - 0.014,
  swX - 0.005,
  swY - 0.032,
  swY + 0.006,
  swZ - 0.024,
  swZ + 0.024,
);

// Empuñaduras ergonómicas curvadas de alcántara/goma (izquierda y derecha, con radio intermedio)
for (const side of [-1, 1]) {
  bodyInterior.addCurvedPipe(
    [
      [swX, swY + 0.068, swZ + side * 0.105],
      [swX, swY + 0.058, swZ + side * 0.138],
      [swX, swY + 0.012, swZ + side * 0.148],
      [swX, swY - 0.036, swZ + side * 0.142],
      [swX, swY - 0.07, swZ + side * 0.122],
      [swX, swY - 0.068, swZ + side * 0.092],
    ],
    0.019,
    12,
    2,
  );
  // Radio horizontal interior conectando la empuñadura con la placa de carbono
  bodyInterior.addTube(
    [swX, swY + 0.004, swZ + side * 0.082],
    [swX, swY + 0.004, swZ + side * 0.142],
    0.013,
    8,
  );
  // Levas de cambio + levas de embrague traseras en carbono
  bodyCarbon.addBox(
    swX + 0.022,
    swX + 0.03,
    swY - 0.008,
    swY + 0.034,
    swZ + side * 0.072,
    swZ + side * 0.124,
  );
  bodyCarbon.addBox(
    swX + 0.024,
    swX + 0.031,
    swY - 0.048,
    swY - 0.022,
    swZ + side * 0.068,
    swZ + side * 0.114,
  );
}

// Pantalla central oscura integrada del volante (encaja justo detrás del display digital vivo #hdash del HUD)
bodyCarbon.addBox(
  swX - 0.012,
  swX - 0.006,
  swY + 0.006,
  swY + 0.072,
  swZ - 0.056,
  swZ + 0.056,
);
bodyInterior.addBox(
  swX - 0.015,
  swX - 0.01,
  swY + 0.01,
  swY + 0.06,
  swZ - 0.05,
  swZ + 0.05,
);
for (let i = 0; i < 9; i++) {
  const lz = swZ - 0.044 + i * 0.011;
  headlights.addTube(
    [swX - 0.014, swY + 0.072, lz],
    [swX - 0.009, swY + 0.072, lz],
    0.0032,
    6,
  );
}
for (const side of [-1, 1]) {
  for (let i = 0; i < 3; i++) {
    headlights.addTube(
      [swX - 0.014, swY + 0.064 - i * 0.009, swZ + side * 0.066],
      [swX - 0.009, swY + 0.064 - i * 0.009, swZ + side * 0.066],
      0.0028,
      6,
    );
  }
}

// Botón central naranja + 4 selectores rotativos (verde, rojo, azul, verde-lima) con perillas negras
bodyMain.addTube(
  [swX - 0.018, swY - 0.012, swZ],
  [swX - 0.012, swY - 0.012, swZ],
  0.0065,
  8,
);
const rotarySpecs = [
  { dy: -0.026, dz: -0.048, target: wheelAccentGreen }, // superior izq (verde)
  { dy: -0.054, dz: -0.028, target: bodyHarnesses }, // inferior izq (rojo)
  { dy: -0.026, dz: 0.048, target: bodyCouplers }, // superior der (azul)
  { dy: -0.054, dz: 0.028, target: wheelAccentGreen }, // inferior der (verde-lima)
];
for (const rs of rotarySpecs) {
  // Aro iluminado de color
  rs.target.addTube(
    [swX - 0.015, swY + rs.dy, swZ + rs.dz],
    [swX - 0.008, swY + rs.dy, swZ + rs.dz],
    0.0135,
    12,
  );
  // Cuerpo negro del selector + pestaña de giro
  bodyInterior.addTube(
    [swX - 0.02, swY + rs.dy, swZ + rs.dz],
    [swX - 0.011, swY + rs.dy, swZ + rs.dz],
    0.01,
    10,
  );
  bodyInterior.addBox(
    swX - 0.024,
    swX - 0.016,
    swY + rs.dy - 0.009,
    swY + rs.dy + 0.009,
    swZ + rs.dz - 0.003,
    swZ + rs.dz + 0.003,
  );
}

// 10 botones iluminados perimetrales (5 a izquierda, 5 a derecha) + 2 encoders metálicos de pulgar
const btnLayout = [
  // Izquierda (de arriba-fuera hacia abajo)
  { dy: 0.062, dz: -0.112, t: wheelAccentGreen },
  { dy: 0.055, dz: -0.09, t: bodyCouplers },
  { dy: 0.036, dz: -0.076, t: bodyCouplers },
  { dy: 0.006, dz: -0.073, t: bodyHarnesses },
  { dy: -0.018, dz: -0.072, t: bodyCouplers },
  // Derecha (de arriba-fuera hacia abajo)
  { dy: 0.062, dz: 0.112, t: wheelAccentGreen },
  { dy: 0.055, dz: 0.09, t: bodyHarnesses },
  { dy: 0.036, dz: 0.076, t: bodyCouplers },
  { dy: 0.006, dz: 0.073, t: wheelAccentGreen },
  { dy: -0.018, dz: 0.072, t: bodyCouplers },
];
for (const b of btnLayout) {
  b.t.addTube(
    [swX - 0.015, swY + b.dy, swZ + b.dz],
    [swX - 0.008, swY + b.dy, swZ + b.dz],
    0.0075,
    10,
  );
}

// Espejo retrovisor interior discreto pegado al borde superior del parabrisas (el reflejo en vivo va en #hmirror)
bodyInterior.addTube([0.43, 1.155, 0], [0.445, 1.122, 0], 0.006, 6);
bodyInterior.addBox(0.43, 0.452, 1.095, 1.128, -0.08, 0.08);
bodyMirrorGlass.addQuad(
  [0.428, 1.099, 0.075],
  [0.428, 1.099, -0.075],
  [0.428, 1.124, -0.075],
  [0.428, 1.124, 0.075],
  [-0.985, 0, -0.17],
);

// ---- 5) Arneses de seguridad FIA rojos (6 puntos completos) + detalles rojos de motor ----
for (const sz of [-0.31, 0.31]) {
  // Tirantes de hombro bajando por el baquet hasta la hebilla abdominal
  bodyHarnesses.addTube(
    [-0.24, 0.94, sz - 0.09],
    [-0.14, 0.66, sz - 0.08],
    0.022,
    6,
  );
  bodyHarnesses.addTube(
    [-0.24, 0.94, sz + 0.09],
    [-0.14, 0.66, sz + 0.08],
    0.022,
    6,
  );
  bodyHarnesses.addTube(
    [-0.14, 0.66, sz - 0.08],
    [-0.02, 0.42, sz - 0.04],
    0.022,
    6,
  );
  bodyHarnesses.addTube(
    [-0.14, 0.66, sz + 0.08],
    [-0.02, 0.42, sz + 0.04],
    0.022,
    6,
  );
  // Cinturón abdominal
  bodyHarnesses.addTube(
    [-0.04, 0.41, sz - 0.19],
    [-0.01, 0.42, sz + 0.19],
    0.02,
    6,
  );
  // Correas traseras hacia la barra de arneses de la jaula
  bodyHarnesses.addTube(
    [-0.26, 0.92, sz - 0.09],
    [-0.41, 0.88, sz - 0.09],
    0.018,
    6,
  );
  bodyHarnesses.addTube(
    [-0.26, 0.92, sz + 0.09],
    [-0.41, 0.88, sz + 0.09],
    0.018,
    6,
  );
}
// Tapas de culata rojas del motor trasero
bodyHarnesses.addBox(-1.46, -0.7, 0.68, 0.78, -0.44, -0.3);
bodyHarnesses.addBox(-1.46, -0.7, 0.68, 0.78, 0.3, 0.44);

// ---- 6) Metal / Aluminio interior y exterior: Jaula antivuelco, Palanca de cambio, Pedales, Guantera, Motor ----
const rcR = 0.021;
// Jaula antivuelco completa (ajustada al techo rebajado 10 cm)
bodyMetal.addTube([-0.39, 0.25, -0.56], [-0.39, 1.11, -0.47], rcR, 8);
bodyMetal.addTube([-0.39, 0.25, 0.56], [-0.39, 1.11, 0.47], rcR, 8);
bodyMetal.addTube([-0.39, 1.11, -0.47], [-0.39, 1.11, 0.47], rcR, 8);
bodyMetal.addTube([-0.41, 0.86, -0.52], [-0.41, 0.86, 0.52], rcR, 8);
bodyMetal.addTube([-0.4, 1.1, -0.46], [-0.4, 0.3, 0.53], rcR * 0.9, 8);
bodyMetal.addTube([-0.4, 1.1, 0.46], [-0.4, 0.3, -0.53], rcR * 0.9, 8);
bodyMetal.addTube([-0.39, 1.11, -0.47], [0.35, 1.148, -0.47], rcR * 0.9, 8);
bodyMetal.addTube([-0.39, 1.11, 0.47], [0.35, 1.148, 0.47], rcR * 0.9, 8);
bodyMetal.addTube([0.35, 1.148, -0.47], [0.35, 1.148, 0.47], rcR * 0.8, 8);
bodyMetal.addTube([0.35, 1.148, -0.47], [0.82, 0.72, -0.58], rcR * 0.9, 8);
bodyMetal.addTube([0.35, 1.148, 0.47], [0.82, 0.72, 0.58], rcR * 0.9, 8);
bodyMetal.addTube([-0.39, 1.09, -0.46], [-1.25, 0.74, -0.45], rcR, 8);
bodyMetal.addTube([-0.39, 1.09, 0.46], [-1.25, 0.74, 0.45], rcR, 8);
bodyMetal.addTube([-1.15, 0.74, -0.46], [-1.15, 0.74, 0.46], rcR, 8);
bodyMetal.addTube([-0.39, 0.52, -0.56], [0.76, 0.42, -0.58], rcR * 0.85, 8);
bodyMetal.addTube([-0.39, 0.52, 0.56], [0.76, 0.42, 0.58], rcR * 0.85, 8);

// Palanca de cambio corta sobre el puente elevado (X = +0.27, Y = 0.61 -> 0.72) con pomo esférico clásico
bodyMetal.addTube([0.27, 0.61, -0.02], [0.255, 0.715, -0.025], 0.0085, 10);
bodyMetal.addSphere(0.252, 0.735, -0.026, 0.024, 10, 14);
// Palanca de freno de mano sobre el puente elevado (X = +0.14 -> +0.02, Y = 0.61 -> 0.71)
bodyMetal.addTube([0.14, 0.61, 0.045], [0.02, 0.705, 0.045], 0.009, 8);
bodyInterior.addTube([0.07, 0.665, 0.045], [0.0, 0.718, 0.045], 0.014, 10);
// Tirador metálico de la guantera del copiloto (Z = +0.28 .. +0.38)
bodyMetal.addBox(0.475, 0.5, 0.62, 0.645, 0.28, 0.4);
// Encoders rotativos metálicos de pulgar (thumb wheels) en los laterales interiores del volante
bodyMetal.addTube(
  [swX - 0.002, swY + 0.018, swZ - 0.088],
  [swX - 0.002, swY + 0.036, swZ - 0.088],
  0.008,
  10,
);
bodyMetal.addTube(
  [swX - 0.002, swY + 0.018, swZ + 0.088],
  [swX - 0.002, swY + 0.036, swZ + 0.088],
  0.008,
  10,
);
  Object.assign(ctx, { bodyInterior, bodyHarnesses, bodyMetal, bodyCouplers, headlights, taillights, wheelAccentGreen, bodyMirrorGlass, swX, rotarySpecs, btnLayout, rcR });
}
