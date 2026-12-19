import fs from "fs";
import path from "path";
import { PrimBuilder } from "../../glb/prim-builder.mjs";
import { clamp, lerp, smoothstep, evalCurve } from "../../glb/math.mjs";
import { exportCarGlb } from "../index.mjs";

export function stage01(ctx) {



// ---- Contenedores de geometría por material ----
const bodyWhite = new PrimBuilder(); // 0: Blanco competición perla
const bodyStripe = new PrimBuilder(); // 1: Franja doble negro grafito satinado
const bodyOrange = new PrimBuilder(); // 2: Naranja flúor (splitter + espejos)
const bodyCarbon = new PrimBuilder(); // 3: Carbono visto (alerón, difusor, rejillas, tomas)
const glassCab = new PrimBuilder(); // 4: Parabrisas, ventanillas y luna motor
const headlights = new PrimBuilder(); // 5: Proyectores LED delanteros
const taillights = new PrimBuilder(); // 6: Pilotos traseros redondos LED rojos
const wheelTire = new PrimBuilder(); // 7: Neumático slick GT3
const wheelRim = new PrimBuilder(); // 8: Llantas forjadas plata pulida / multiradio BBS
const wheelBrakeDisc = new PrimBuilder(); // 9: Discos carbocerámicos
const bodyInterior = new PrimBuilder(); // 10: Interior alcántara oscuro / baquets
const bodyMetal = new PrimBuilder(); // 11: Jaula titanio, escapes centrales, motor V8
const bodyGold = new PrimBuilder(); // 12: Pinzas freno / tapas válvulas V8 / acentos
const bodyMirrorGlass = new PrimBuilder(); // 13: Cristal espejo retrovisores
const wheelSidewallYellow = new PrimBuilder(); // 14: Letras amarillas neumático
const bodyRedAccent = new PrimBuilder(); // 15: Cincha remolque + arneses + botón FIRE

// ---- Parámetros geométricos GT de resistencia motor central-trasero (4.64m x 2.02m x 1.11m) ----
const X_REAR = -2.3;
const X_FRONT = 2.34;
const WHEEL_R = 0.335;
const RIDE_DROP = 0.03;
const HUBS = [
  { x: 1.4, y: WHEEL_R, z: -0.835, front: true, side: -1 },
  { x: 1.4, y: WHEEL_R, z: 0.835, front: true, side: 1 },
  { x: -1.31, y: WHEEL_R, z: -0.88, front: false, side: -1 },
  { x: -1.31, y: WHEEL_R, z: 0.88, front: false, side: 1 },
];

// Perfil de anchura media (superdeportivo ultra-ancho 2.02m) con aleta delantera redondeada sin pico
const HW_CURVE = [
  [-2.3, 0.9],
  [-1.95, 0.985],
  [-1.31, 1.01], // Aleta trasera ancha sobre neumático posterior
  [-0.7, 0.99],
  [-0.1, 0.96], // Cintura con toma lateral profunda
  [0.65, 0.965],
  [1.4, 1.015], // Aleta delantera ensanchada GT3 cubriendo el neumático incluso en giro
];

function hwAt(x) {
  if (x <= 1.4) return evalCurve(HW_CURVE, x);
  const t = clamp((x - 1.4) / (X_FRONT - 1.4), 0, 1);
  // Curva elíptica suave sin picos que envuelve completamente el paso de rueda delantero antes de cerrar el morro
  return 1.015 - 0.305 * Math.pow(t, 2.65);
}

// Altura de cintura / aletas (perfil ultra-bajo con arco GT3 elevado sobre las ruedas delanteras para 0 clipping en peralte)
function beltYAt(x) {
  if (x <= 0.72) {
    const pts = [
      [-2.3, 0.815],
      [-1.7, 0.825],
      [-1.31, 0.82],
      [-0.55, 0.775],
      [0.25, 0.765],
      [0.72, 0.795],
    ];
    return evalCurve(pts, x);
  }
  const t = clamp((x - 0.72) / (X_FRONT - 0.72), 0, 1);
  const baseDrop = 0.795 - 0.445 * Math.pow(t, 2.55);
  // Arco aerodinámico GT3 sobre la rueda delantera (+7.8 cm) garantizando holgura total en frenada y peralte de 28°
  const frontFenderHaunch = 0.078 * Math.exp(-Math.pow((x - 1.48) / 0.36, 2));
  return baseDrop + frontFenderHaunch;
}

const SIDE_TOP_Z_OFFSET = Math.sin(Math.PI * 0.85) * 0.045 - 0.088;
function topEdgeZ(x) {
  return hwAt(x) + SIDE_TOP_Z_OFFSET;
}

// Boca de extracción S-duct central ÚNICA, ancha, profunda y trapezoidal en el capó
function hoodVentDepth(x, z) {
  if (x < 1.04 || x > 1.58) return 0;
  const u = clamp((x - 1.04) / (1.58 - 1.04), 0, 1); // 0 = atrás (más ancho), 1 = delante (más estrecho)
  const halfW = lerp(0.39, 0.24, u);
  const az = Math.abs(z);
  if (az > halfW) return 0;
  const tx = smoothstep(1.04, 1.16, x) * (1 - smoothstep(1.48, 1.58, x));
  const tz = 1 - smoothstep(halfW - 0.06, halfW, az);
  // Rampa de S-duct más profunda en la salida delantera del radiador
  const ramp = lerp(0.5, 1.0, u);
  return -0.076 * tx * tz * ramp;
}

function hoodSurfaceY(x, z) {
  const yE = beltYAt(x);
  const t = clamp((x - 0.72) / (X_FRONT - 0.72), 0, 1);
  const zEdge = Math.max(0.05, topEdgeZ(x));
  const zn = clamp(Math.abs(z) / zEdge, 0, 1);
  // Aletas delanteras redondeadas y suaves + dos respiraderos hundidos HACIA DENTRO
  const fenderCrown = 0.026 * Math.sin(t * Math.PI) * Math.sin(zn * Math.PI);
  const baseY =
    yE - 0.022 * (1 - zn * zn) * Math.sin(t * Math.PI * 0.9) + fenderCrown;
  return baseY + hoodVentDepth(x, z);
}

// Arco de techo ultra-bajo (1.11 m de altura total!) y parabrisas adelantado
const ROOF_X0 = -0.62;
const ROOF_X1 = 0.42;
function roofYCenter(x) {
  return 1.142 - 0.145 * (x + 0.1) * (x + 0.1);
}
function roofYEdge(x) {
  return roofYCenter(x) - 0.028;
}
function roofZEdge(x) {
  return 0.565 + 0.045 * (x + 0.1) * (x + 0.1);
}

// Arco de rueda concéntrico exacto (holgura uniforme 3.0 cm alrededor de 0.335 m)
function wheelArchCutY(x, zAbs) {
  let archY = 0;
  const rArch = WHEEL_R + 0.03;
  const yCenterPreDrop = WHEEL_R + RIDE_DROP;
  for (const wx of [1.4, -1.31]) {
    const dx = x - wx;
    if (Math.abs(dx) < rArch && zAbs > 0.65) {
      const h =
        yCenterPreDrop + Math.sqrt(Math.max(0, rArch * rArch - dx * dx));
      if (h > archY) archY = h;
    }
  }
  return archY;
}

// ---- 1. COSTADOS ESCULPIDOS + TOMAS DE AIRE LATERALES PROFUNDAS ----
{
  const NV = 12;
  const xSet = new Set();
  for (let i = 0; i <= 60; i++)
    xSet.add(Number(lerp(X_REAR, X_FRONT, i / 60).toFixed(4)));
  for (const wx of [1.4, -1.31]) {
    for (let k = -10; k <= 10; k++) {
      const a = (k / 10) * (Math.PI * 0.5);
      xSet.add(
        Number(clamp(wx + Math.sin(a) * 0.364, X_REAR, X_FRONT).toFixed(4)),
      );
    }
  }
  const xs = Array.from(xSet).sort((a, b) => a - b);
  const NX = xs.length - 1;

  for (const side of [-1, 1]) {
    const grid = [];
    for (let i = 0; i <= NX; i++) {
      const x = xs[i];
      const hw = hwAt(x);
      const yBelt = beltYAt(x);
      const yFloor = x < -1.9 ? lerp(0.085, 0.17, (-1.9 - x) / 0.4) : 0.082;
      const yBot = Math.max(yFloor, wheelArchCutY(x, hw));
      const row = [];
      for (let j = 0; j <= NV; j++) {
        const v = j / NV;
        const y = lerp(yBot, yBelt, v);
        // Undercut profundo GT3 moderno justo detrás del paso de rueda delantero (x = 0.05 .. 1.03):
        // la puerta se mete -14.5 cm hacia dentro para evacuar aire sucio dejando el borde de la aleta delantera flotando
        const undercutX =
          smoothstep(-0.35, 0.68, x) * (1 - smoothstep(0.95, 1.045, x));
        const undercutV = Math.pow(1 - v, 0.72) * (1 - smoothstep(0.74, 0.96, v));
        const undercut = -0.145 * undercutX * undercutV;

        // Esculpido cóncavo continuo en la puerta guiando el flujo hacia la toma trasera
        const scoop =
          -0.050 *
          Math.sin(smoothstep(-0.75, 0.45, x) * Math.PI) *
          Math.sin(v * Math.PI);
        // Cavidad REAL hundida hacia dentro en el flanco blanco para la toma lateral trasera (x = -0.92 .. -0.40)
        // El borde delantero entra progresivamente y la pared trasera cae bruscamente detrás del labio de carbono
        const rearLeadX = lerp(-0.38, -0.52, v);
        const rearIntakeX =
          smoothstep(-0.95, -0.87, x) * (1 - smoothstep(rearLeadX - 0.14, rearLeadX + 0.04, x));
        const rearIntakeV =
          smoothstep(0.18, 0.28, v) * (1 - smoothstep(0.82, 0.93, v));
        const rearIntakePocket = -0.175 * rearIntakeX * rearIntakeV;

        const tumble =
          Math.sin(v * Math.PI * 0.85) * 0.045 - (1 - v) * (1 - v) * 0.05;
        // Hombro redondeado continuo (sin pico en los guardabarros delanteros)
        const topRoll =
          v > 0.65 ? -0.088 * Math.pow((v - 0.65) / 0.35, 1.85) : 0;
        row.push([
          x,
          y,
          side * (hw + tumble + scoop + undercut + rearIntakePocket + topRoll),
        ]);
      }
      grid.push(row);
    }
    bodyWhite.addGrid(grid, side === 1);

    // Canal oscuro de evacuación de aire sucio tras la aleta delantera (sin bloque blanco saliente) + 2 deflectores de carbono
    const zChannelIn = side * 0.825;
    // Cavidad oscura interior de evacuación tras el paso de rueda delantero
    bodyCarbon.addBox(0.76, 1.01, 0.13, 0.56, zChannelIn, side * 0.89);
    // Dos deflectores horizontales (turning vanes) de carbono guiando el aire sucio fuera del paso de rueda
    for (const vy of [0.26, 0.42]) {
      bodyCarbon.addBox(0.70, 0.99, vy - 0.008, vy + 0.008, zChannelIn, side * 0.955);
    }
    // Talonera / bargeboard inferior fina en carbono cerrando la parte baja bajo el undercut
    bodyCarbon.addBox(-0.92, 1.01, 0.072, 0.115, side * 0.82, side * 0.975);
    // Aleta vertical trasera ante rueda posterior
    bodyCarbon.addBox(-0.94, -0.82, 0.075, 0.25, side * 0.95, side * 0.98);

    // Toma de aire lateral PROFUNDA y HUECA integrada en la cavidad real del flanco (motor central + frenos traseros)
    const zDuctDeep = side * 0.77;
    const zDuctMid = side * 0.84;
    const zScoopOut = side * 0.998;
    // Fondo oscuro real hundido en el interior del conducto (sin tapa exterior plana)
    bodyCarbon.addBox(-0.93, -0.44, 0.23, 0.73, zDuctDeep, zDuctMid);
    // Paredes interiores del conducto (techo, suelo y pared trasera) dando profundidad real desde vista lateral
    bodyCarbon.addBox(-0.93, -0.42, 0.225, 0.255, zDuctDeep, side * 0.985); // Suelo del conducto
    bodyCarbon.addBox(-0.93, -0.52, 0.715, 0.742, zDuctDeep, side * 0.985); // Techo del conducto
    bodyCarbon.addBox(-0.945, -0.89, 0.23, 0.74, zDuctDeep, side * 0.992); // Pared trasera profunda del conducto

    // Labio exterior afilado en C / cuña de carbono en el borde de ataque capturando el aire hacia el hueco real
    const lipOut = [
      [-0.43, 0.24, zScoopOut - side * 0.032],
      [-0.38, 0.24, zScoopOut + side * 0.016],
      [-0.51, 0.738, zScoopOut + side * 0.016],
      [-0.56, 0.738, zScoopOut - side * 0.032],
    ];
    const lipBack = lipOut.map(([x, y, z]) => [x - 0.055, y, z - side * 0.014]);
    bodyCarbon.addLoft(
      side === 1 ? [lipBack, lipOut] : [lipOut, lipBack],
      true,
      true,
    );
    // Dos álabes divisores horizontales finos de carbono cruzando el hueco oscuro real
    for (const iy of [0.40, 0.56]) {
      bodyCarbon.addBox(-0.90, -0.46, iy - 0.008, iy + 0.008, zDuctDeep, side * 0.988);
    }
  }
}

// ---- 2. CAPÓ DELANTERO LIMPIO EN BLANCO + EXTRACTORES HUNDIDOS HACIA DENTRO + FAROS ----
{
  const NX = 36;
  const NZ = 32;
  const xStart = 0.72;
  const xEnd = X_FRONT;

  // Malla continua de alta resolución en Blanco para esculpir limpiamente los dos respiraderos hundidos hacia dentro
  const hoodGrid = [];
  for (let i = 0; i <= NX; i++) {
    const x = lerp(xStart, xEnd, i / NX);
    const ze = topEdgeZ(x);
    const row = [];
    for (let j = 0; j <= NZ; j++) {
      const z = lerp(-ze, ze, j / NZ);
      row.push([x, hoodSurfaceY(x, z), z]);
    }
    hoodGrid.push(row);
  }
  bodyWhite.addGrid(hoodGrid, false);

  // Rejilla oscura trapezoidal de carbono en el FONDO de la boca S-duct central única
  {
    const ventFloor = [];
    for (let ix = 0; ix <= 6; ix++) {
      const u = ix / 6;
      const x = lerp(1.14, 1.5, u);
      const hw = lerp(0.33, 0.2, u);
      const row = [];
      for (let iz = 0; iz <= 6; iz++) {
        const z = lerp(-hw, hw, iz / 6);
        row.push([x, hoodSurfaceY(x, z) + 0.002, z]);
      }
      ventFloor.push(row);
    }
    bodyCarbon.addGrid(ventFloor, false);
    // Fina aleta divisoria aerodinámica en el centro del S-duct
    bodyCarbon.addBox(
      1.16,
      1.49,
      hoodSurfaceY(1.32, 0) - 0.005,
      hoodSurfaceY(1.32, 0) + 0.035,
      -0.008,
      0.008,
    );
  }

  // Branquias (louvres) GT3 encima de los pasos de rueda delanteros
  for (const side of [-1, 1]) {
    const zIn = side * 0.62;
    const zOut = side * 0.83;
    const zA = Math.min(zIn, zOut);
    const zB = Math.max(zIn, zOut);
    // Nicho oscuro enrasado sobre la aleta delantera (x = 1.14 .. 1.56)
    const louvreBase = [];
    for (let ix = 0; ix <= 6; ix++) {
      const x = lerp(1.14, 1.56, ix / 6);
      const row = [];
      for (let iz = 0; iz <= 4; iz++) {
        const z = lerp(zA, zB, iz / 4);
        row.push([x, hoodSurfaceY(x, z) + 0.003, z]);
      }
      louvreBase.push(row);
    }
    bodyCarbon.addGrid(louvreBase, false);

    // 5 branquias (lamas) blancas inclinadas hacia atrás extrayendo aire del paso de rueda
    for (let k = 0; k < 5; k++) {
      const lx0 = lerp(1.18, 1.48, k / 4);
      const lx1 = lx0 + 0.038;
      const slat = [
        [
          [lx0, hoodSurfaceY(lx0, zA + 0.01) + 0.015, zA + 0.01],
          [lx0, hoodSurfaceY(lx0, zB - 0.01) + 0.015, zB - 0.01],
        ],
        [
          [lx1, hoodSurfaceY(lx1, zA + 0.01) + 0.005, zA + 0.01],
          [lx1, hoodSurfaceY(lx1, zB - 0.01) + 0.005, zB - 0.01],
        ],
      ];
      bodyWhite.addGrid(slat, false);
    }
  }

  // Faros delanteros triangulares afilados con tira LED DRL tipo cuchilla siguiendo el borde exterior/inferior + doble proyector 3D
  for (const side of [-1, 1]) {
    const hlGrid = [];
    const lensGrid = [];
    const NX_HL = 12;
    const NZ_HL = 8;
    for (let ix = 0; ix <= NX_HL; ix++) {
      const t = ix / NX_HL; // 0 = parte trasera ancha (x=1.60), 1 = punta delantera afilada (x=2.18)
      const x = lerp(1.6, 2.18, t);
      const zIn = side * lerp(0.47, 0.54, t);
      const zOut = side * (0.81 - 0.24 * Math.pow(t, 1.55));
      const zA = Math.min(zIn, zOut);
      const zB = Math.max(zIn, zOut);
      const rowBase = [];
      const rowLens = [];
      for (let iz = 0; iz <= NZ_HL; iz++) {
        const u = iz / NZ_HL;
        const z = lerp(zA, zB, u);
        const ySurf = hoodSurfaceY(x, z);
        // Fondo óptico ligeramente cóncavo para dar profundidad 3D real bajo el cristal
        const dish = Math.sin(t * Math.PI) * Math.sin(u * Math.PI) * 0.008;
        rowBase.push([x, ySurf + 0.004 - dish, z]);
        rowLens.push([x, ySurf + 0.015, z]);
      }
      hlGrid.push(rowBase);
      lensGrid.push(rowLens);
    }
    bodyCarbon.addGrid(hlGrid, false);
    glassCab.addGrid(lensGrid, false);

    // Tira LED DRL tipo cuchilla (L-blade) siguiendo todo el borde exterior curvado hasta la punta inferior del triángulo
    const drlOuter = [];
    const N_DRL = 16;
    for (let k = 0; k <= N_DRL; k++) {
      const t = lerp(0.05, 0.97, k / N_DRL);
      const x = lerp(1.6, 2.18, t);
      const zEdge = side * (0.81 - 0.24 * Math.pow(t, 1.55));
      const z0 = zEdge - side * 0.008;
      const z1 = zEdge - side * 0.032;
      const zMin = Math.min(z0, z1);
      const zMax = Math.max(z0, z1);
      drlOuter.push([
        [x, hoodSurfaceY(x, zMin) + 0.013, zMin],
        [x, hoodSurfaceY(x, zMax) + 0.013, zMax],
      ]);
    }
    headlights.addGrid(drlOuter, false);

    // Tramo inferior/delantero de la cuchilla DRL cerrando el ángulo afilado en la punta
    const drlTip = [];
    for (let k = 0; k <= 6; k++) {
      const u = k / 6;
      const x = lerp(1.98, 2.15, u);
      const zCenter = side * lerp(0.515, 0.56, u);
      const zMin = zCenter - 0.013;
      const zMax = zCenter + 0.013;
      drlTip.push([
        [x, hoodSurfaceY(x, zMin) + 0.013, zMin],
        [x, hoodSurfaceY(x, zMax) + 0.013, zMax],
      ]);
    }
    headlights.addGrid(drlTip, false);

    // Dos proyectores ópticos 3D más refinados (cañón oscuro + aro cromado fino + núcleo LED compacto)
    function addFlushDisc(prim, cx, cz, r, yOff, segs = 16) {
      const cIdx = prim.pos.length / 3;
      const cy = hoodSurfaceY(cx, cz) + yOff;
      prim.pos.push(cx, cy, cz);
      prim.nrm.push(0.25, 0.96, 0);
      prim.uv.push(0.5, 0.5);
      const startV = prim.pos.length / 3;
      for (let k = 0; k < segs; k++) {
        const a = (k / segs) * Math.PI * 2;
        const px = cx + Math.cos(a) * r;
        const pz = cz + Math.sin(a) * r;
        prim.pos.push(px, hoodSurfaceY(px, pz) + yOff, pz);
        prim.nrm.push(0.25, 0.96, 0);
        prim.uv.push(0.5 + Math.cos(a) * 0.5, 0.5 + Math.sin(a) * 0.5);
      }
      for (let k = 0; k < segs; k++) {
        const j = (k + 1) % segs;
        prim.idx.push(cIdx, startV + j, startV + k);
      }
    }
    for (const [px, pz] of [
      [1.76, side * 0.565],
      [1.82, side * 0.675],
    ]) {
      addFlushDisc(bodyMetal, px, pz, 0.036, 0.006, 16); // Aro exterior metálico fino
      addFlushDisc(bodyCarbon, px, pz, 0.028, 0.0075, 16); // Cañón óptico oscuro interior
      addFlushDisc(headlights, px, pz, 0.020, 0.009, 16); // Lente LED compacta de precisión
    }
  }
}
  Object.assign(ctx, { bodyWhite, bodyStripe, bodyOrange, bodyCarbon, glassCab, headlights, taillights, wheelTire, wheelRim, wheelBrakeDisc, bodyInterior, bodyMetal, bodyGold, bodyMirrorGlass, wheelSidewallYellow, bodyRedAccent, X_REAR, X_FRONT, WHEEL_R, RIDE_DROP, HUBS, HW_CURVE, hwAt, beltYAt, SIDE_TOP_Z_OFFSET, topEdgeZ, hoodVentDepth, hoodSurfaceY, ROOF_X0, ROOF_X1, roofYCenter, roofYEdge, roofZEdge, wheelArchCutY });
}
