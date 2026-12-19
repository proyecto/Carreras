import fs from "fs";
import path from "path";
import { writeGlb } from "../../glb/glb-writer.mjs";
import { GT3PrimBuilder as PrimBuilder } from "../gt3-prim-builder.mjs";
import { exportCarGlb } from "../index.mjs";

export function stage02(ctx) {
  const { wheelArchCutout, makeBodyRing, bodyStations, denseBodyStations, bodyMain } = ctx;

// Pasos de rueda finos e integrados directamente en la chapa de la carrocería (mitad de saliente, sin bordes pegados)
for (const side of [-1, 1]) {
  bodyMain.addFenderFlare(
    1.2,
    0.365,
    0.39,
    0.445,
    0.56,
    0.828,
    0.858,
    side,
    40,
  );
  bodyMain.addFenderFlare(
    -1.15,
    0.365,
    0.398,
    0.455,
    0.56,
    0.838,
    0.87,
    side,
    40,
  );
}

// Techo esculpido suavemente (bajado 10 cm para reducir el hueco sobre los pilotos!)
function makeRoofPanelRing(x, yBot, yTop, w) {
  const pts = [];
  const n = 16;
  const yc = (yBot + yTop) * 0.5;
  const ry = (yTop - yBot) * 0.5;
  for (let i = 0; i < n; i++) {
    const a = -Math.PI * 0.5 + (i / n) * Math.PI * 2;
    pts.push([x, yc + Math.sin(a) * ry, Math.cos(a) * w]);
  }
  return pts;
}
bodyMain.addLoft(
  [
    makeRoofPanelRing(0.41, 1.142, 1.168, 0.47),
    makeRoofPanelRing(0.34, 1.155, 1.192, 0.505),
    makeRoofPanelRing(0.2, 1.17, 1.21, 0.525),
    makeRoofPanelRing(0.02, 1.175, 1.215, 0.53),
    makeRoofPanelRing(-0.18, 1.17, 1.21, 0.525),
    makeRoofPanelRing(-0.34, 1.152, 1.19, 0.505),
    makeRoofPanelRing(-0.44, 1.13, 1.16, 0.48),
  ],
  true,
  true,
);

// Arcos laterales CONTINUOS y suaves ajustados al techo rebajado 10 cm
for (const side of [-1, 1]) {
  bodyMain.addCurvedPipe(
    [
      [1.04, 0.77, side * 0.65],
      [0.92, 0.85, side * 0.64],
      [0.64, 1.02, side * 0.58],
      [0.37, 1.162, side * 0.505],
      [0.02, 1.188, side * 0.522],
      [-0.38, 1.158, side * 0.505],
      [-0.78, 1.08, side * 0.555],
      [-1.22, 0.985, side * 0.585],
      [-1.66, 0.885, side * 0.595],
      [-1.88, 0.78, side * 0.585],
    ],
    0.035,
    16,
    3,
  );
}

// Saliente aerodinámico REDONDEADO del paragolpes delantero (loft curvo en Z que envuelve el morro sin esquinas cuadradas)
// con marco 3D para hueco de matrícula en el centro (520×110 mm).
{
  const lipRings = [];
  const segsZ = 14;
  for (let i = 0; i <= segsZ; i++) {
    const t = (i / segsZ) * 2 - 1; // -1 .. +1
    const z = t * 0.56;
    // Curvatura suave en planta: centro plano para la matrícula (|t| < 0.46), extremos redondeados hacia atrás
    const bend = Math.max(0, Math.abs(t) - 0.44) / 0.56;
    const xFront = 2.134 - 0.095 * (bend * bend);
    const xBack = 2.02 - 0.06 * (bend * bend);
    const hHalf = 0.068 * (1 - 0.35 * bend * bend);
    const yc = 0.352;
    // Sección redondeada de 8 puntos en plano XY
    lipRings.push([
      [xBack, yc - hHalf, z],
      [xFront - 0.018, yc - hHalf, z],
      [xFront, yc - hHalf * 0.55, z],
      [xFront + 0.005, yc, z],
      [xFront, yc + hHalf * 0.55, z],
      [xFront - 0.018, yc + hHalf, z],
      [xBack, yc + hHalf, z],
      [xBack - 0.01, yc, z],
    ]);
  }
  bodyMain.addLoft(lipRings, true, true);
}
// Marco perimetral redondeado alrededor del hueco de matrícula (Z: -0.265..+0.265, Y: 0.295..0.405)
bodyMain.addCurvedPipe(
  [
    [2.138, 0.405, -0.275],
    [2.142, 0.405, 0],
    [2.138, 0.405, 0.275],
  ],
  0.01,
  8,
  1,
);
bodyMain.addCurvedPipe(
  [
    [2.138, 0.298, -0.275],
    [2.142, 0.298, 0],
    [2.138, 0.298, 0.275],
  ],
  0.01,
  8,
  1,
);
bodyMain.addTube([2.138, 0.298, -0.275], [2.138, 0.405, -0.275], 0.01, 8);
bodyMain.addTube([2.138, 0.298, 0.275], [2.138, 0.405, 0.275], 0.01, 8);

// (Los espejos retrovisores exteriores bicolores en carbono + carrocería + cristal espejo se construyen en la sección 6c)

// ---- 2) Cristales estilizados GT3 (ajustados al techo rebajado 10 cm) ----
const glassCab = new PrimBuilder();
glassCab.addQuad(
  [0.92, 0.85, -0.63],
  [0.92, 0.85, 0.63],
  [0.37, 1.16, 0.5],
  [0.37, 1.16, -0.5],
  [0.49, 0.87, 0],
);
glassCab.addQuad(
  [0.86, 0.86, 0.65],
  [-0.42, 0.9, 0.64],
  [-0.38, 1.14, 0.5],
  [0.36, 1.15, 0.5],
  [0, 0.42, 0.91],
);
glassCab.addQuad(
  [-0.42, 0.9, -0.64],
  [0.86, 0.86, -0.65],
  [0.36, 1.15, -0.5],
  [-0.38, 1.14, -0.5],
  [0, 0.42, -0.91],
);
glassCab.addQuad(
  [-0.42, 1.14, -0.48],
  [-0.42, 1.14, 0.48],
  [-1.12, 1.01, 0.55],
  [-1.12, 1.01, -0.55],
  [-0.18, 0.98, 0],
);
glassCab.addQuad(
  [-1.12, 1.01, -0.55],
  [-1.12, 1.01, 0.55],
  [-1.8, 0.86, 0.56],
  [-1.8, 0.86, -0.56],
  [-0.22, 0.97, 0],
);
// Ventanillas laterales traseras triangulares (cierran limpiamente el hueco entre el pilar C fastback y las aletas traseras)
for (const side of [-1, 1]) {
  const qTop = [
    [-0.38, 1.145, side * 0.502],
    [-0.82, 1.072, side * 0.555],
    [-1.24, 0.98, side * 0.585],
    [-1.66, 0.882, side * 0.595],
  ];
  const qBot = [
    [-0.42, 0.895, side * 0.64],
    [-0.82, 0.93, side * 0.67],
    [-1.24, 0.925, side * 0.67],
    [-1.66, 0.862, side * 0.625],
  ];
  for (let i = 0; i < qTop.length - 1; i++) {
    if (side > 0) {
      glassCab.addQuad(
        qBot[i],
        qBot[i + 1],
        qTop[i + 1],
        qTop[i],
        [0, 0.35, 0.94],
      );
    } else {
      glassCab.addQuad(
        qBot[i + 1],
        qBot[i],
        qTop[i],
        qTop[i + 1],
        [0, 0.35, -0.94],
      );
    }
  }
}

// ---- 3) Aerodinámica en carbono + pasos de rueda interiores mate (estrictamente dentro del arco, sin asomar) ----
const bodyCarbon = new PrimBuilder();
for (const side of [-1, 1]) {
  bodyCarbon.addWheelWellLiner(1.2, 0.365, 0.378, 0.54, 0.8, side, 36);
  bodyCarbon.addWheelWellLiner(-1.15, 0.365, 0.386, 0.54, 0.81, side, 36);
}
// Marco / vierteaguas negro de carbono en la base del parabrisas y base de la luna trasera (tapa limpiamente la junta capó-habitáculo)
bodyCarbon.addBox(0.84, 0.95, 0.83, 0.875, -0.65, 0.65);
bodyCarbon.addBox(-1.82, -1.7, 0.83, 0.875, -0.6, 0.6);

// Ranuras de ventilación horizontales estilo F40 moldeadas en la luna trasera (labio fino translúcido sin aspecto de aro flotante,
// dejando despejada la franja central del retrovisor y el motor V8 biturbo 100% visible)
{
  const rearGlassY = (x) => {
    if (x >= -1.12) {
      const t = (-0.42 - x) / 0.7;
      return 1.14 - t * 0.13;
    }
    const t = (-1.12 - x) / 0.68;
    return 1.01 - t * 0.15;
  };
  const rearGlassHalfW = (x) => {
    if (x >= -1.12) {
      const t = (-0.42 - x) / 0.7;
      return 0.48 + t * 0.07;
    }
    const t = (-1.12 - x) / 0.68;
    return 0.55 + t * 0.01;
  };

  // 6 filas de ranuras escalonadas por lado (borde delantero oscuro de sombra + labio trasero en cristal/policarbonato)
  const slotXs = [-0.58, -0.76, -0.95, -1.15, -1.36, -1.58];
  for (const side of [-1, 1]) {
    for (const xc of slotXs) {
      const xF = xc + 0.016;
      const xB = xc - 0.016;
      const yF = rearGlassY(xF);
      const yB = rearGlassY(xB);
      const zIn = side * 0.13;
      const zOut = side * (rearGlassHalfW(xc) - 0.055);
      const z0 = Math.min(zIn, zOut);
      const z1 = Math.max(zIn, zOut);
      // Fina sombra de abertura en el borde delantero (efecto corte real en el policarbonato)
      bodyCarbon.addBox(xF - 0.008, xF + 0.004, yF - 0.002, yF + 0.003, z0 + 0.008, z1 - 0.008);
      // Pequeño escalón translúcido en el propio cristal/policarbonato levantándose hacia atrás
      glassCab.addQuad(
        [xF, yF + 0.001, z0],
        [xF, yF + 0.001, z1],
        [xB, yB + 0.011, z1],
        [xB, yB + 0.011, z0],
        [-0.25, 0.96, 0],
      );
    }
  }
}
// Splitter delantero con borde frontal redondeado (sin esquinas cuadradas)
{
  const splRings = [];
  const segsZ = 16;
  for (let i = 0; i <= segsZ; i++) {
    const t = (i / segsZ) * 2 - 1;
    const z = t * 0.83;
    const xFront = 2.145 - 0.16 * (t * t);
    const xBack = 1.84;
    splRings.push([
      [xBack, 0.085, z],
      [xFront - 0.018, 0.085, z],
      [xFront, 0.105, z],
      [xFront, 0.128, z],
      [xFront - 0.018, 0.145, z],
      [xBack, 0.145, z],
    ]);
  }
  bodyCarbon.addLoft(splRings, true, true);
}
bodyCarbon.addBox(1.82, 2.04, 0.24, 0.27, -0.87, -0.79);
bodyCarbon.addBox(1.82, 2.04, 0.24, 0.27, 0.79, 0.87);
// Rejilla / boca de radiador delantera separada limpiamente del paragolpes (cero Z-fighting)
bodyCarbon.addBox(2.04, 2.115, 0.15, 0.275, -0.5, 0.5);
// Lama horizontal aerodinámica dentro de la boca frontal
bodyCarbon.addBox(2.105, 2.125, 0.205, 0.222, -0.46, 0.46);
// Fondo oscuro del hueco de matrícula (retranqueado en X = 2.138, listo para pegatina/placa)
bodyCarbon.addBox(2.132, 2.14, 0.304, 0.398, -0.266, 0.266);
bodyCarbon.addBox(-0.68, 0.72, 0.09, 0.135, -0.825, -0.76);
bodyCarbon.addBox(-0.68, 0.72, 0.09, 0.135, 0.76, 0.825);
// ---- Zaga arquitectónica GT3 en carbono: fascia ventilada completa + marco trapezoidal + extractores laterales + difusor 6 aletas ----
// 1. Rejilla superior trasera de ancho completo en carbono oscuro (entre ambos pilotos) + 2 lamas horizontales
bodyCarbon.addBox(-2.104, -2.05, 0.63, 0.775, -0.73, 0.73);
bodyCarbon.addBox(-2.112, -2.095, 0.695, 0.71, -0.44, 0.44);
bodyCarbon.addBox(-2.112, -2.095, 0.742, 0.756, -0.44, 0.44);

// 2. Marco trapezoidal central en carbono para los 2 escapes altos y hueco de matrícula (estilo Huracán EVO / Ford GT / SVJ)
bodyCarbon.addBox(-2.104, -2.05, 0.38, 0.63, -0.44, 0.44);
// Barras diagonales esculpidas del trapecio trasero + borde superior e inferior
for (const side of [-1, 1]) {
  bodyCarbon.addTube(
    [-2.108, 0.37, side * 0.58],
    [-2.108, 0.625, side * 0.42],
    0.018,
    8,
  );
  // Extractores triangulares de calor en las esquinas inferiores traseras (detrás de cada rueda trasera)
  const z0 = side > 0 ? 0.57 : -0.74;
  const z1 = side > 0 ? 0.74 : -0.57;
  bodyCarbon.addBox(-2.098, -2.04, 0.33, 0.56, z0, z1);
  bodyCarbon.addBox(-2.108, -2.088, 0.435, 0.452, z0 + 0.01, z1 - 0.01);
}
bodyCarbon.addTube([-2.108, 0.625, -0.42], [-2.108, 0.625, 0.42], 0.018, 8);
// Hueco central de matrícula trasera entre los dos escapes altos
bodyCarbon.addBox(-2.114, -2.095, 0.45, 0.575, -0.145, 0.145);

// 3. Difusor trasero GT3 musculoso de 6 aletas enrasado en X = -2.08 (ancho Z = ±0.68, canales limpios sin escapes bajos)
bodyCarbon.addQuad(
  [-1.68, 0.11, -0.68],
  [-1.68, 0.11, 0.68],
  [-2.08, 0.25, 0.68],
  [-2.08, 0.25, -0.68],
  [-0.33, -0.94, 0],
);
bodyCarbon.addBox(-2.095, -1.78, 0.26, 0.355, -0.68, 0.68);
for (const sz of [-0.65, -0.4, -0.16, 0.16, 0.4, 0.65]) {
  bodyCarbon.addBox(-2.09, -1.74, 0.095, 0.33, sz - 0.013, sz + 0.013);
}
// Interiores huecos negros profundos de los 2 grandes cañones de escape centrales altos (Z = ±0.25, Y = 0.525)
for (const ez of [-0.25, 0.25]) {
  bodyCarbon.addTube([-2.142, 0.525, ez], [-1.96, 0.525, ez], 0.056, 18);
}

// Alerón trasero GT3 moderno "cuello de cisne" (swan-neck):
// - Envergadura 1,68 m (Z = ±0.84), altura en aire limpio (Y ~ 1.135 m, alineado con el techo)
// - Dos mástiles perfilados en cuello de cisne colgando el plano por ARRIBA (cara inferior de succión 100% limpia)
// - Endplates orgánicos redondeados en forma de lágrima/ala (sin cajas cuadradas)
{
  const wingSpanSegs = 16;
  const wingLoftRings = [];
  for (let i = 0; i <= wingSpanSegs; i++) {
    const t = (i / wingSpanSegs) * 2 - 1;
    const z = t * 0.84;
    const archY = 1.135 - 0.028 * (t * t);
    const sweepX = -0.055 * (t * t);
    const chord = 0.275 * (1 - 0.18 * t * t);
    const thick = 0.025 * (1 - 0.24 * t * t);
    const xLead = -1.86 + sweepX;
    const xTrail = xLead - chord;
    wingLoftRings.push([
      [xLead, archY, z],
      [xLead - chord * 0.22, archY - thick * 0.6, z],
      [xLead - chord * 0.6, archY - thick * 0.28, z],
      [xTrail, archY + 0.032, z],
      [xTrail - 0.004, archY + 0.046, z], // Labio Gurney trasero
      [xLead - chord * 0.58, archY + thick * 0.98, z],
      [xLead - chord * 0.22, archY + thick * 1.02, z],
      [xLead + 0.008, archY + thick * 0.35, z],
    ]);
  }
  bodyCarbon.addLoft(wingLoftRings, true, true);

  // Soportes aerodinámicos "cuello de cisne" (swan-neck) perfilados: suben desde la zaga, rodean el borde de ataque
  // y sujetan el plano por su cara SUPERIOR (dejando la cara inferior aerodinámica completamente libre)
  const swanPath = [
    // [xCenter, yCenter, halfChordX, halfThickZ]
    [-1.78, 0.82, 0.052, 0.011],
    [-1.805, 0.94, 0.044, 0.0095],
    [-1.82, 1.06, 0.04, 0.009],
    [-1.825, 1.155, 0.036, 0.0085],
    [-1.86, 1.188, 0.034, 0.0085],
    [-1.935, 1.178, 0.038, 0.0095],
    [-1.965, 1.148, 0.044, 0.012],
  ];
  for (const side of [-1, 1]) {
    const zp = side * 0.26;
    const pylonRings = swanPath.map(([xc, yc, hx, hz]) => [
      [xc + hx, yc, zp],
      [xc + hx * 0.25, yc, zp + hz],
      [xc - hx * 0.65, yc, zp + hz * 0.85],
      [xc - hx, yc, zp],
      [xc - hx * 0.65, yc, zp - hz * 0.85],
      [xc + hx * 0.25, yc, zp - hz],
    ]);
    bodyCarbon.addLoft(pylonRings, true, true);
  }

  // Endplates esculpidos y redondeados en lágrima/ala (sin esquinas cuadradas ni cajas rectas)
  const endplateContour = [
    [-1.88, 1.085], // Nariz delantera redondeada
    [-1.92, 1.135],
    [-1.99, 1.168], // Arco superior suave
    [-2.09, 1.166],
    [-2.175, 1.142], // Cola trasera estilizada
    [-2.185, 1.105],
    [-2.145, 1.042], // Recorte inferior aerodinámico curvo
    [-2.055, 1.018],
    [-1.955, 1.028],
    [-1.895, 1.055],
  ];
  for (const side of [-1, 1]) {
    const zIn = side * 0.836;
    const zMid = side * 0.844;
    const zOut = side * 0.852;
    const z0 = Math.min(zIn, zOut);
    const z1 = Math.max(zIn, zOut);
    const epRings = [
      endplateContour.map(([x, y]) => [x, y, z0]),
      endplateContour.map(([x, y]) => [
        x + (x < -2.03 ? -0.004 : 0.004),
        y,
        zMid,
      ]),
      endplateContour.map(([x, y]) => [x, y, z1]),
    ];
    bodyCarbon.addLoft(epRings, true, true);
  }
}
  Object.assign(ctx, { makeRoofPanelRing, glassCab, bodyCarbon });
}
