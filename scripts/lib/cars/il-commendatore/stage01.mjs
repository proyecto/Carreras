import fs from "fs";
import path from "path";
import { PrimBuilder } from "../../glb/prim-builder.mjs";
import { clamp, lerp, smoothstep, evalCurve } from "../../glb/math.mjs";
import { exportCarGlb } from "../index.mjs";
import { applyRideDrop } from "../materials.mjs";
import { buildCanonicalGt3Wheel, buildHubBrakeCalipers } from "../canonical-wheel.mjs";

export function stage01(ctx) {



// ---- Contenedores de geometría por material ----
const bodyRosso = new PrimBuilder(); // 0: Rosso Corsa clásico brillante
const bodyCarbon = new PrimBuilder(); // 1: Fibra de carbono satinada (difusor, rejillas, tomas)
const glassCab = new PrimBuilder(); // 2: Parabrisas visera, ventanillas y luna V12
const headlights = new PrimBuilder(); // 3: Proyectores LED delanteros
const taillights = new PrimBuilder(); // 4: 4 pilotos traseros redondos LED
const wheelTire = new PrimBuilder(); // 5: Neumático slick
const wheelRim = new PrimBuilder(); // 6: Llantas forjadas 5 radios estrella plata
const wheelBrakeDisc = new PrimBuilder(); // 7: Discos carbocerámicos
const bodyInterior = new PrimBuilder(); // 8: Habitáculo carbono / cuero oscuro
const bodyMetal = new PrimBuilder(); // 9: Escapes cuádruples, admisión V12, aros pilotos
const bodyYellow = new PrimBuilder(); // 10: Pinzas freno amarillas, tacómetro, escudo lateral
const bodyMirrorGlass = new PrimBuilder(); // 11: Cristal espejos
const wheelSidewallYellow = new PrimBuilder(); // 12: Letras amarillas neumático
const bodyRedAccent = new PrimBuilder(); // 13: Colectores V12 rojo crinkle + tapicería roja

// ---- Parámetros geométricos Il Commendatore (4.70 m x 2.035 m x 1.15 m, batalla 2.65 m) ----
const X_REAR = -2.32;
const X_FRONT = 2.38;
const WHEEL_R = 0.335;
const RIDE_DROP = 0.03;
const HUBS = [
  { x: 1.38, y: WHEEL_R, z: -0.835, front: true, side: -1 },
  { x: 1.38, y: WHEEL_R, z: 0.835, front: true, side: 1 },
  { x: -1.27, y: WHEEL_R, z: -0.875, front: false, side: -1 },
  { x: -1.27, y: WHEEL_R, z: 0.875, front: false, side: 1 },
];

// Anchura media: aletas anchas estilo Enzo + morro en cuña afilado
const HW_CURVE = [
  [-2.32, 0.91],
  [-1.95, 0.995],
  [-1.27, 1.018], // Paso de rueda trasero ancho
  [-0.65, 1.005],
  [-0.05, 0.965], // Cintura esculpida
  [0.65, 0.965],
  [1.38, 1.018], // Aleta delantera ancha cubriendo el neumático en giro
];

function hwAt(x) {
  if (x <= 1.38) return evalCurve(HW_CURVE, x);
  const t = clamp((x - 1.38) / (X_FRONT - 1.38), 0, 1);
  return 1.018 - 0.32 * Math.pow(t, 2.5);
}

// Línea de cintura en cuña ascendente + arcos altos sobre ruedas delanteras (0 clipping en peralte)
function beltYAt(x) {
  if (x <= 0.7) {
    const pts = [
      [-2.32, 0.855], // Trasera alta Kamm-tail estilo Enzo
      [-1.7, 0.86],
      [-1.27, 0.845],
      [-0.55, 0.805],
      [0.2, 0.775],
      [0.7, 0.79],
    ];
    return evalCurve(pts, x);
  }
  const t = clamp((x - 0.7) / (X_FRONT - 0.7), 0, 1);
  const baseDrop = 0.79 - 0.45 * Math.pow(t, 2.45);
  const frontArchHaunch = 0.082 * Math.exp(-Math.pow((x - 1.44) / 0.36, 2));
  return baseDrop + frontArchHaunch;
}

const SIDE_TOP_Z_OFFSET = Math.sin(Math.PI * 0.85) * 0.045 - 0.088;
function topEdgeZ(x) {
  return hwAt(x) + SIDE_TOP_Z_OFFSET;
}

// Boca de extracción S-duct central hundida y suave en el capó (reemplaza la joroba F1)
function hoodVentDepth(x, z) {
  if (x < 1.06 || x > 1.64) return 0;
  const u = clamp((x - 1.06) / (1.64 - 1.06), 0, 1);
  const halfW = lerp(0.35, 0.22, u);
  const az = Math.abs(z);
  if (az > halfW + 0.03) return 0;
  const tx = smoothstep(1.06, 1.22, x) * (1 - smoothstep(1.48, 1.64, x));
  const tz = 1 - smoothstep(halfW - 0.095, halfW + 0.025, az);
  return -0.064 * tx * tz * lerp(0.55, 1.0, u);
}

// Superficie del capó lisa y moderna con canal S-duct central hundido (0.000 mm de grieta en los bordes)
function hoodSurfaceY(x, z) {
  const yE = beltYAt(x);
  const t = clamp((x - 0.7) / (X_FRONT - 0.7), 0, 1);
  const zEdge = Math.max(0.05, topEdgeZ(x));
  const zn = clamp(Math.abs(z) / zEdge, 0, 1);
  const crown = 0.018 * Math.sin(t * Math.PI) * Math.sin(zn * Math.PI) * zn;
  const baseY = yE - 0.022 * (1 - zn * zn) * Math.sin(t * Math.PI * 0.9) + crown;
  return baseY + hoodVentDepth(x, z);
}

// Cabina en lágrima adelantada (techo ultra-bajo 1.15m)
const ROOF_X0 = -0.58;
const ROOF_X1 = 0.44;
function roofYCenter(x) {
  return 1.175 - 0.145 * (x + 0.08) * (x + 0.08);
}
function roofYEdge(x) {
  return roofYCenter(x) - 0.030;
}
function roofZEdge(x) {
  return 0.555 + 0.045 * (x + 0.08) * (x + 0.08);
}

// Arco de rueda concéntrico exacto (3.5 cm de holgura radial)
function wheelArchCutY(x, zAbs) {
  let archY = 0;
  const rArch = WHEEL_R + 0.035;
  const yCenterPreDrop = WHEEL_R + RIDE_DROP;
  for (const wx of [1.38, -1.27]) {
    const dx = x - wx;
    if (Math.abs(dx) < rArch && zAbs > 0.65) {
      const h = yCenterPreDrop + Math.sqrt(Math.max(0, rArch * rArch - dx * dx));
      if (h > archY) archY = h;
    }
  }
  return archY;
}

// ---- 1. LATERALES ESCULPIDOS EN ROSSO CORSA + GRAN TOMA TRIANGULAR ENZO + FALDONES DE CARBONO ----
{
  const NV = 16;
  const xSet = new Set();
  for (let i = 0; i <= 60; i++)
    xSet.add(Number(lerp(X_REAR, X_FRONT, i / 60).toFixed(4)));
  for (const wx of [1.38, -1.27]) {
    for (let k = -10; k <= 10; k++) {
      const a = (k / 10) * (Math.PI * 0.5);
      xSet.add(Number(clamp(wx + Math.sin(a) * 0.37, X_REAR, X_FRONT).toFixed(4)));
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
      const yFloor = x < -1.85 ? lerp(0.088, 0.18, (-1.85 - x) / 0.47) : 0.085;
      const yBot = Math.max(yFloor, wheelArchCutY(x, hw));
      const row = [];
      for (let j = 0; j <= NV; j++) {
        const v = j / NV;
        const y = lerp(yBot, yBelt, v);
        // Línea diagonal ascendente icónica en la puerta (sculp Enzo)
        const doorCanal =
          -0.075 *
          Math.sin(smoothstep(-0.7, 0.72, x) * Math.PI) *
          Math.sin(v * Math.PI);
        // Cavidad ORGÁNICA en cuña/lágrima esculpida suavemente en el flanco para la toma lateral (sin cajón cúbico)
        const leadX = lerp(-0.26, -0.58, v);
        const intakeX =
          smoothstep(-0.90, -0.78, x) * (1 - smoothstep(leadX - 0.24, leadX + 0.08, x));
        const intakeV =
          Math.pow(smoothstep(0.18, 0.34, v), 1.1) * (1 - smoothstep(0.76, 0.92, v));
        const intakePocket = -0.155 * intakeX * intakeV;

        const tumble =
          Math.sin(v * Math.PI * 0.85) * 0.045 - (1 - v) * (1 - v) * 0.048;
        const topRoll =
          v > 0.65 ? -0.088 * Math.pow((v - 0.65) / 0.35, 1.85) : 0;
        row.push([x, y, side * (hw + tumble + doorCanal + intakePocket + topRoll)]);
      }
      grid.push(row);
    }
    bodyRosso.addGrid(grid, side === 1);

    // Talonera lateral fina de carbono bajo la puerta
    bodyCarbon.addBox(-0.92, 0.98, 0.074, 0.114, side * 0.82, side * 0.985);

    // Fondo oscuro de carbono CONFORMAL limpio dentro del hueco de la toma lateral (0 artefactos ni tiras negras en el borde)
    const linerGrid = [];
    const NLX = 14;
    const NLV = 16;
    for (let ix = 0; ix <= NLX; ix++) {
      const tx = ix / NLX;
      const x = lerp(-0.855, -0.49, tx);
      const hw = hwAt(x);
      const yBelt = beltYAt(x);
      const yBot = Math.max(0.085, wheelArchCutY(x, hw));
      const row = [];
      for (let jv = 0; jv <= NLV; jv++) {
        const v = lerp(0.19, 0.80, jv / NLV);
        const y = lerp(yBot, yBelt, v);
        const doorCanal =
          -0.075 *
          Math.sin(smoothstep(-0.7, 0.72, x) * Math.PI) *
          Math.sin(v * Math.PI);
        const leadX = lerp(-0.26, -0.58, v);
        const intakeX =
          smoothstep(-0.90, -0.78, x) * (1 - smoothstep(leadX - 0.24, leadX + 0.08, x));
        const intakeV =
          Math.pow(smoothstep(0.18, 0.34, v), 1.1) * (1 - smoothstep(0.76, 0.92, v));
        const pocketWeight = intakeX * intakeV;
        const intakePocket = -0.155 * pocketWeight;
        const tumble =
          Math.sin(v * Math.PI * 0.85) * 0.045 - (1 - v) * (1 - v) * 0.048;
        const topRoll =
          v > 0.65 ? -0.088 * Math.pow((v - 0.65) / 0.35, 1.85) : 0;
        // Esconde profundamente los bordes (-2.2 cm bajo la chapa roja) y aflora limpio (+1.0 cm) solo en el fondo oscuro
        const edgeMask = smoothstep(0.0, 0.14, tx) * (1 - smoothstep(0.86, 1.0, tx));
        const innerMask = smoothstep(0.28, 0.56, pocketWeight) * edgeMask;
        const offsetOut = lerp(-0.022, 0.010, innerMask);
        row.push([
          x,
          y,
          side * (hw + tumble + doorCanal + intakePocket + topRoll + offsetOut),
        ]);
      }
      linerGrid.push(row);
    }
    bodyCarbon.addGrid(linerGrid, side === 1);
  }
}

// ---- 2. CAPÓ LISO CON CANAL S-DUCT + MARCO DE CARBONO + FAROS AFILADOS ----
{
  const NX = 46;
  const NZ = 40;
  const xStart = 0.7;
  const xEnd = X_FRONT;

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
  bodyRosso.addGrid(hoodGrid, false);

  // Rejilla oscura trapezoidal de carbono + marco fino perimetral en carbono limpiando 100% el borde del S-duct
  {
    const ventFloor = [];
    for (let ix = 0; ix <= 8; ix++) {
      const u = ix / 8;
      const x = lerp(1.16, 1.54, u);
      const hw = lerp(0.295, 0.188, u);
      const row = [];
      for (let iz = 0; iz <= 8; iz++) {
        const z = lerp(-hw, hw, iz / 8);
        row.push([x, hoodSurfaceY(x, z) + 0.002, z]);
      }
      ventFloor.push(row);
    }
    bodyCarbon.addGrid(ventFloor, false);

    // Labio fino perimetral de carbono rodeando el recorte trapezoidal del S-duct (elimina bordes dentados)
    const rimPts = [
      [1.14, -0.325],
      [1.56, -0.205],
      [1.56, 0.205],
      [1.14, 0.325],
    ];
    for (let e = 0; e < 4; e++) {
      const p0 = rimPts[e];
      const p1 = rimPts[(e + 1) % 4];
      for (let s = 0; s < 6; s++) {
        const t0 = s / 6;
        const t1 = (s + 1) / 6;
        const x0 = lerp(p0[0], p1[0], t0),
          z0 = lerp(p0[1], p1[1], t0);
        const x1 = lerp(p0[0], p1[0], t1),
          z1 = lerp(p0[1], p1[1], t1);
        bodyCarbon.addTube(
          [x0, hoodSurfaceY(x0, z0) + 0.004, z0],
          [x1, hoodSurfaceY(x1, z1) + 0.004, z1],
          0.011,
          0.011,
          8,
          false,
        );
      }
    }

    // Fina aleta divisoria aerodinámica en el centro del S-duct
    bodyCarbon.addBox(
      1.17,
      1.53,
      hoodSurfaceY(1.35, 0) - 0.004,
      hoodSurfaceY(1.35, 0) + 0.032,
      -0.007,
      0.007,
    );
  }

  // Faros delanteros AFILADOS y ALARGADOS hacia el borde exterior de la aleta con cuchilla LED marcando la mirada
  for (const side of [-1, 1]) {
    const hlGrid = [];
    const lensGrid = [];
    const NX_HL = 10;
    const NZ_HL = 10;
    for (let ix = 0; ix <= NX_HL; ix++) {
      const t = ix / NX_HL; // 0 = cola afilada exterior en la aleta (x=1.74), 1 = punta interior delantera (x=2.22)
      const x = lerp(1.74, 2.22, t);
      // Se estrecha en punta hacia el borde exterior de la aleta (x=1.74, z=0.81..0.88) y se abre hacia delante (x=2.22, z=0.45..0.72)
      const zIn = side * lerp(0.81, 0.45, Math.pow(t, 0.72));
      const zOut = side * lerp(0.885, 0.72, Math.pow(t, 1.45));
      const zA = Math.min(zIn, zOut);
      const zB = Math.max(zIn, zOut);
      const rowBase = [];
      const rowLens = [];
      for (let iz = 0; iz <= NZ_HL; iz++) {
        const u = iz / NZ_HL;
        const z = lerp(zA, zB, u);
        const ySurf = hoodSurfaceY(x, z);
        const dish = Math.sin(t * Math.PI) * Math.sin(u * Math.PI) * 0.007;
        rowBase.push([x, ySurf + 0.004 - dish, z]);
        rowLens.push([x, ySurf + 0.015, z]);
      }
      hlGrid.push(rowBase);
      lensGrid.push(rowLens);
    }
    bodyCarbon.addGrid(hlGrid, false);
    glassCab.addGrid(lensGrid, false);

    // Tira LED DRL fina y afilada recorriendo desde el borde exterior de la aleta hasta la punta delantera
    const drlGrid = [];
    for (let ix = 0; ix <= 1; ix++) {
      const xOff = ix === 0 ? -0.020 : 0.0;
      const row = [];
      for (let iz = 0; iz <= 12; iz++) {
        const u = iz / 12; // 0 = punta interior delantera, 1 = extremo afilado sobre la aleta
        const z = side * lerp(0.46, 0.855, u);
        const x = lerp(2.20, 1.78, Math.pow(u, 1.15)) + xOff;
        row.push([x, hoodSurfaceY(x, z) + 0.013, z]);
      }
      drlGrid.push(side === 1 ? row : row.slice().reverse());
    }
    headlights.addGrid(drlGrid, false);

    // Módulo proyector LED compacto interior
    const modGrid = [];
    for (let ix = 0; ix <= 2; ix++) {
      const x = lerp(1.98, 2.08, ix / 2);
      const zA = Math.min(side * 0.61, side * 0.74);
      const zB = Math.max(side * 0.61, side * 0.74);
      modGrid.push([
        [x, hoodSurfaceY(x, zA) + 0.010, zA],
        [x, hoodSurfaceY(x, zB) + 0.010, zB],
      ]);
    }
    headlights.addGrid(modGrid, false);
  }
}
  Object.assign(ctx, { bodyRosso, bodyCarbon, glassCab, headlights, taillights, wheelTire, wheelRim, wheelBrakeDisc, bodyInterior, bodyMetal, bodyYellow, bodyMirrorGlass, wheelSidewallYellow, bodyRedAccent, X_REAR, X_FRONT, WHEEL_R, RIDE_DROP, HUBS, HW_CURVE, hwAt, beltYAt, SIDE_TOP_Z_OFFSET, topEdgeZ, hoodVentDepth, hoodSurfaceY, ROOF_X0, ROOF_X1, roofYCenter, roofYEdge, roofZEdge, wheelArchCutY });
}
