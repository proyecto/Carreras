import fs from "fs";
import path from "path";
import { PrimBuilder } from "../../glb/prim-builder.mjs";
import { clamp, lerp, smoothstep, evalCurve } from "../../glb/math.mjs";
import { exportCarGlb } from "../index.mjs";

export function stage01(ctx) {


// ---- Utilidades matemáticas ----

// ---- Contenedores de geometría por material ----
const bodyPearl = new PrimBuilder(); // 0: Blanco Perla metálico
const bodyBlue = new PrimBuilder(); // 1: Franja Azul Real metálico
const bodyGold = new PrimBuilder(); // 2: Detalles Oro satinado
const bodyCarbon = new PrimBuilder(); // 3: Carbono aero visto
const glassCab = new PrimBuilder(); // 4: Cristales ahumados
const headlights = new PrimBuilder(); // 5: Faros LED delanteros
const taillights = new PrimBuilder(); // 6: Barra LED trasera
const wheelTire = new PrimBuilder(); // 7: Neumáticos slick GT3
const wheelRim = new PrimBuilder(); // 8: Llantas forjadas oro champán
const wheelBrakeDisc = new PrimBuilder(); // 9: Discos carbocerámicos
const bodyInterior = new PrimBuilder(); // 10: Interior alcántara oscuro
const bodyHarnesses = new PrimBuilder(); // 11: Arneses azul real
const bodyMetal = new PrimBuilder(); // 12: Jaula titanio / escapes / pedales
const bodyCalipersGold = new PrimBuilder(); // 13: Pinzas de freno doradas
const bodyMirrorGlass = new PrimBuilder(); // 14: Espejo cromado retrovisores
const wheelAccentGold = new PrimBuilder(); // 15: Acentos LED volante / tuercas
const bodyIndicators = new PrimBuilder(); // 16: Intermitentes delanteros planos ámbar
const wheelAccentRed = new PrimBuilder(); // 17: Aro rojo anodizado monotuerca + arco rojo llanta
const wheelAccentBlue = new PrimBuilder(); // 18: Tuerca central azul real anodizada
const wheelSidewallYellow = new PrimBuilder(); // 19: Letras amarillas en el flanco del neumático ("MY LORD" / "SPECIAL GT3")

// ---- Parámetros geométricos GT3 Gran Turismo (4.62m x 1.92m x 1.25m) ----
const X_REAR = -2.26;
const X_FRONT = 2.36;
const WHEEL_R = 0.335;
const HUBS = [
  { x: 1.38, y: WHEEL_R, z: -0.81, front: true, side: -1 },
  { x: 1.38, y: WHEEL_R, z: 0.81, front: true, side: 1 },
  { x: -1.28, y: WHEEL_R, z: -0.82, front: false, side: -1 },
  { x: -1.28, y: WHEEL_R, z: 0.82, front: false, side: 1 },
];

// Perfil lateral de anchura media (half-width) a lo largo de X
const HW_CURVE = [
  [-2.26, 0.82],
  [-2.05, 0.9],
  [-1.65, 0.955], // Paso de rueda trasero ancho (widebody GT3)
  [-1.28, 0.96],
  [-0.85, 0.935],
  [-0.35, 0.895], // Cintura esculpida de puertas
  [0.4, 0.895],
  [0.95, 0.945], // Aleta delantera ensanchada
  [1.38, 0.95],
  [1.88, 0.885],
  [2.18, 0.78],
  [2.36, 0.56],
];

// Altura de la línea de cintura (beltline) a lo largo de X
const BELT_Y_CURVE = [
  [-2.26, 0.88],
  [-1.85, 0.9],
  [-1.28, 0.89], // Hombro trasero musculoso
  [-0.6, 0.85],
  [0.25, 0.835],
  [0.82, 0.835], // Base parabrisas
];

// Curva analítica monolítica y aerodinámica para todo el morro/capó (x >= 0.82): +9.0 cm de margen sobre la rueda delantera para frenadas fuertes y baches
function beltYAt(x) {
  if (x <= 0.82) return evalCurve(BELT_Y_CURVE, x);
  const t = clamp((x - 0.82) / (X_FRONT - 0.82), 0, 1);
  // A x=1.38 (eje delantero) -> y=0.795 (0.760 tras rebaje = +9.0 cm sobre el neumático de 0.670 m, aguanta frenazos y baches a tope de compresión)
  return 0.835 - 0.435 * Math.pow(t, 2.35);
}

// Borde superior exacto en Z de los costados (v = 1) para soldar el capó sin rendija
const SIDE_TOP_Z_OFFSET = Math.sin(Math.PI * 0.85) * 0.045 - 0.065; // -0.0446m
function hoodEdgeZ(x) {
  return evalCurve(HW_CURVE, x) + SIDE_TOP_Z_OFFSET;
}

// Altura exacta de la superficie del capó en cualquier (x, z) para alinear branquias y faros a ras
function hoodSurfaceY(x, z) {
  const yE = beltYAt(x);
  const t = clamp((x - 0.82) / (X_FRONT - 0.82), 0, 1);
  const yC = yE + 0.022 * Math.sin(t * Math.PI);
  const zEdge = Math.max(0.05, hoodEdgeZ(x));
  const zn = clamp(Math.abs(z) / zEdge, 0, 1);
  return lerp(yC, yE, zn * zn);
}

// Altura del borde inferior (suelo/talonera) a lo largo de X
const FLOOR_Y_CURVE = [
  [-2.26, 0.17],
  [-1.8, 0.11],
  [-1.28, 0.095],
  [0.0, 0.088],
  [1.38, 0.092],
  [2.05, 0.098],
  [2.36, 0.115],
];

// Altura central del capó / cola (zona fuera del habitáculo)
function deckCenterY(x) {
  if (x >= 0.82) {
    return hoodSurfaceY(x, 0);
  }
  if (x < -1.15) {
    // Maletero / cola fastback con ligero alerón ducktail integrado
    const base = beltYAt(x);
    const duck = 0.032 * smoothstep(-1.95, -2.24, x);
    return base + 0.02 + duck;
  }
  return beltYAt(x);
}

// Perfil del techo (fastback retrasado estilo GT3 británico)
const ROOF_Y_CURVE = [
  [-1.68, 0.91], // Unión luna trasera con cola
  [-1.25, 1.06],
  [-0.78, 1.205],
  [-0.35, 1.248], // Punto más alto del techo
  [0.05, 1.242],
  [0.42, 1.175], // Cabecera parabrisas
  [0.92, 0.795], // Base parabrisas
];

const ROOF_HW_CURVE = [
  [-1.68, 0.64],
  [-1.2, 0.62],
  [-0.65, 0.58],
  [-0.15, 0.575],
  [0.35, 0.59],
  [0.92, 0.76],
];

// Recorte de arco de rueda concéntrico y exacto: holgura radial uniforme de 3,0 cm (rArch = 0.365m, centro compensado +0.035m por RIDE_HEIGHT_DROP)
function wheelArchCutY(x, zAbs) {
  let archY = 0;
  const rArch = WHEEL_R + 0.03; // 0.365 m -> exactamente 3.0 cm de holgura uniforme alrededor del neumático de 0.335 m
  const yCenterPreDrop = WHEEL_R + 0.035; // 0.370 m -> tras RIDE_HEIGHT_DROP (-0.035 m) queda clavado en Y = 0.335 m (concéntrico con el buje)
  for (const wx of [1.38, -1.28]) {
    const dx = x - wx;
    if (Math.abs(dx) < rArch && zAbs > 0.62) {
      const h =
        yCenterPreDrop + Math.sqrt(Math.max(0, rArch * rArch - dx * dx));
      if (h > archY) archY = h;
    }
  }
  return archY;
}

// ---- 1. CARROCERÍA PRINCIPAL (Lados izquierdo y derecho esculpidos con muestreo fino en pasos de rueda) ----
{
  const NV = 12;
  // Muestreo fino alrededor de los 2 arcos de rueda para que el recorte circular de 3 cm quede perfecto
  const xSet = new Set();
  for (let i = 0; i <= 58; i++)
    xSet.add(Number(lerp(X_REAR, X_FRONT, i / 58).toFixed(4)));
  for (const wx of [1.38, -1.28]) {
    for (let k = -10; k <= 10; k++) {
      const a = (k / 10) * (Math.PI * 0.5);
      const rx = clamp(wx + Math.sin(a) * 0.364, X_REAR, X_FRONT);
      xSet.add(Number(rx.toFixed(4)));
    }
  }
  const xs = Array.from(xSet).sort((a, b) => a - b);
  const NX = xs.length - 1;

  for (const side of [-1, 1]) {
    const grid = [];
    for (let i = 0; i <= NX; i++) {
      const x = xs[i];
      const hw = evalCurve(HW_CURVE, x);
      const yBelt = beltYAt(x);
      const yFloor = evalCurve(FLOOR_Y_CURVE, x);
      const yArch = wheelArchCutY(x, hw);
      const yBot = Math.max(yFloor, yArch);

      const row = [];
      for (let j = 0; j <= NV; j++) {
        const v = j / NV; // 0 = abajo (talonera/arco), 1 = hombro superior
        const y = lerp(yBot, yBelt, v);
        // Esculpido cóncavo en puerta + bombeo musculoso en hombro
        const doorScoop =
          -0.042 *
          Math.sin(smoothstep(-0.75, 0.72, x) * Math.PI) *
          Math.sin(v * Math.PI);
        const tumble =
          Math.sin(v * Math.PI * 0.85) * 0.045 - (1 - v) * (1 - v) * 0.055;
        const topRoll = v > 0.82 ? -0.065 * ((v - 0.82) / 0.18) ** 2 : 0;
        const z = side * (hw + tumble + doorScoop + topRoll);
        row.push([x, y, z]);
      }
      grid.push(row);
    }
    bodyPearl.addGrid(grid, side === 1);
  }
}

// ---- 2. CAPÓ DELANTERO + MORRO (con franja Azul Real central y ribetes Oro) ----
{
  const NX = 28;
  const NZ = 22;
  const xStart = 0.82;
  const xEnd = X_FRONT;

  // Dividimos en bandas por |z| para que la librea Blanco Perla / Azul Real / Oro sea limpia y nítida
  // |z| < 0.145 -> Azul Real; 0.145..0.178 -> Oro; > 0.178 -> Blanco Perla
  function buildDeckBand(
    x0,
    x1,
    nx,
    fracA,
    fracB,
    targetPrim,
    zMaxFn,
    yCenterFn,
    yEdgeFn,
  ) {
    const NZ_BAND = 6;
    const grid = [];
    for (let i = 0; i <= nx; i++) {
      const x = lerp(x0, x1, i / nx);
      const zEdge = zMaxFn(x);
      const yC = yCenterFn(x);
      const yE = yEdgeFn(x);
      const row = [];
      for (let j = 0; j <= NZ_BAND; j++) {
        const z = lerp(fracA(x, zEdge), fracB(x, zEdge), j / NZ_BAND);
        const zn = Math.min(1, Math.abs(z) / Math.max(0.05, zEdge));
        const y = lerp(yC, yE, zn * zn * 0.88 + zn * 0.12);
        row.push([x, y, z]);
      }
      grid.push(row);
    }
    targetPrim.addGrid(grid, false);
  }

  const hoodZEdge = (x) => hoodEdgeZ(x);
  const hoodYCenter = (x) => deckCenterY(x);
  const hoodYEdge = (x) => beltYAt(x);

  // Capó completo en Blanco Perla limpio
  buildDeckBand(
    xStart,
    xEnd,
    NX,
    (x, ze) => -ze,
    (x, ze) => ze,
    bodyPearl,
    hoodZEdge,
    hoodYCenter,
    hoodYEdge,
  );

  // Dos branquias de extracción de carbono ENRASADAS siguiendo la pendiente exacta del capó
  for (const side of [-1, 1]) {
    const zIn = side * 0.23;
    const zOut = side * 0.49;
    const zA = Math.min(zIn, zOut);
    const zB = Math.max(zIn, zOut);
    const ventGrid = [];
    for (let ix = 0; ix <= 6; ix++) {
      const x = lerp(1.18, 1.66, ix / 6);
      const row = [];
      for (let iz = 0; iz <= 4; iz++) {
        const z = lerp(zA, zB, iz / 4);
        row.push([x, hoodSurfaceY(x, z) + 0.004, z]);
      }
      ventGrid.push(row);
    }
    bodyCarbon.addGrid(ventGrid, false);

    // 4 lamas finas doradas enrasadas dentro de cada branquia
    for (let k = 0; k < 4; k++) {
      const lx0 = 1.24 + k * 0.105;
      const lx1 = lx0 + 0.022;
      const slatGrid = [
        [
          [lx0, hoodSurfaceY(lx0, zA + 0.015) + 0.008, zA + 0.015],
          [lx0, hoodSurfaceY(lx0, zB - 0.015) + 0.008, zB - 0.015],
        ],
        [
          [lx1, hoodSurfaceY(lx1, zA + 0.015) + 0.008, zA + 0.015],
          [lx1, hoodSurfaceY(lx1, zB - 0.015) + 0.008, zB - 0.015],
        ],
      ];
      bodyGold.addGrid(slatGrid, false);
    }
  }
}

// ---- 3. COLA TRASERA (Deck trasero con franja Azul Real + ribetes Oro) ----
{
  const NX = 14;
  const xStart = X_REAR;
  const xEnd = -1.58;
  const rearZEdge = (x) => evalCurve(HW_CURVE, x) - 0.065;
  const rearYCenter = (x) => deckCenterY(x);
  const rearYEdge = (x) => evalCurve(BELT_Y_CURVE, x);

  function buildRearBand(fracA, fracB, targetPrim) {
    const NZB = 6;
    const grid = [];
    for (let i = 0; i <= NX; i++) {
      const x = lerp(xStart, xEnd, i / NX);
      const ze = rearZEdge(x);
      const yC = rearYCenter(x);
      const yE = rearYEdge(x);
      const row = [];
      for (let j = 0; j <= NZB; j++) {
        const z = lerp(fracA(x, ze), fracB(x, ze), j / NZB);
        const zn = Math.min(1, Math.abs(z) / Math.max(0.05, ze));
        const y = lerp(yC, yE, zn * zn);
        row.push([x, y, z]);
      }
      grid.push(row);
    }
    targetPrim.addGrid(grid, false);
  }

  // Cola trasera completa en Blanco Perla limpio
  buildRearBand(
    (x, ze) => -ze,
    (x, ze) => ze,
    bodyPearl,
  );

  // Hombros laterales junto al habitáculo (entre X=-1.60 y X=+0.85)
  for (const side of [-1, 1]) {
    const grid = [];
    const N = 22;
    for (let i = 0; i <= N; i++) {
      const x = lerp(-1.6, 0.85, i / N);
      const hwOut = evalCurve(HW_CURVE, x) - 0.065;
      const hwIn = evalCurve(ROOF_HW_CURVE, clamp(x, -1.68, 0.92)) + 0.06;
      const yOut = evalCurve(BELT_Y_CURVE, x);
      const yIn = yOut + 0.025;
      const zA = side * Math.min(hwOut, hwIn);
      const zB = side * hwOut;
      grid.push(
        side === 1
          ? [
              [x, yIn, zA],
              [x, yOut, zB],
            ]
          : [
              [x, yOut, zB],
              [x, yIn, zA],
            ],
      );
    }
    bodyPearl.addGrid(grid, false);
  }
}
  Object.assign(ctx, { bodyPearl, bodyBlue, bodyGold, bodyCarbon, glassCab, headlights, taillights, wheelTire, wheelRim, wheelBrakeDisc, bodyInterior, bodyHarnesses, bodyMetal, bodyCalipersGold, bodyMirrorGlass, wheelAccentGold, bodyIndicators, wheelAccentRed, wheelAccentBlue, wheelSidewallYellow, X_REAR, X_FRONT, WHEEL_R, HUBS, HW_CURVE, BELT_Y_CURVE, beltYAt, SIDE_TOP_Z_OFFSET, hoodEdgeZ, hoodSurfaceY, FLOOR_Y_CURVE, deckCenterY, ROOF_Y_CURVE, ROOF_HW_CURVE, wheelArchCutY });
}
