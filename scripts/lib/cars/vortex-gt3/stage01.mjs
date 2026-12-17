import fs from "fs";
import path from "path";
import { PrimBuilder } from "../../glb/prim-builder.mjs";
import { clamp, lerp, smoothstep, evalCurve } from "../../glb/math.mjs";
import { exportCarGlb } from "../index.mjs";

export function stage01(ctx) {



// ---- Materiales PBR puros (0 texturas, 0 publicidades) ----
const bodyPapaya = new PrimBuilder(); // 0: Pintura Naranja Papaya Volcano Metálico
const bodyCarbon = new PrimBuilder(); // 1: Fibra de carbono vista twill 2x2 (door-blades, splitter, difusor, MonoCell)
const bodyTrimDark = new PrimBuilder(); // 2: Negro técnico satinado (rejillas, pasos rueda, jaula FIA)
const glassCabin = new PrimBuilder(); // 3: Cúpula acristalada y cubierta motor V8
const glassHeadlight = new PrimBuilder(); // 4: Lentes boomerang de faros
const headlights = new PrimBuilder(); // 5: Firma LED boomerang "Speedmark" + proyectores
const taillights = new PrimBuilder(); // 6: Doble barra horizontal LED trasera 650S + luz lluvia FIA
const interiorAlcantara = new PrimBuilder(); // 7: Alcántara Antracita oscura de competición
const interiorSlate = new PrimBuilder(); // 8: Cuero Técnico Gris Grafito / Titanio oscuro
const interiorPapaya = new PrimBuilder(); // 9: Cuero / Costuras / Arneses Naranja Papaya
const bodyMetal = new PrimBuilder(); // 10: Aluminio CNC / Titanio cepillado (escapes, motor V8, pedales)
const cockpitLeds = new PrimBuilder(); // 11: Telemetría IRIS / DDU luminosa
const bodyCalipers = new PrimBuilder(); // 12: Pinzas de freno Naranja Papaya / Oro anodizado
const bodyMirrorGlass = new PrimBuilder(); // 13: Espejos retrovisores físicos
const wheelTire = new PrimBuilder(); // 14: Neumático slick limpio
const wheelRim = new PrimBuilder(); // 15: Llanta forjada 10 radios Stealth Gunmetal
const wheelBrakeDisc = new PrimBuilder(); // 16: Disco carbocerámico perforado

// ---- Dimensiones anatómicas 650S GT3 (4.64 m x 2.04 m x 1.16 m, batalla 2.684 m) ----
const X_REAR = -2.26;
const X_FRONT = 2.34;
const WHEEL_R = 0.346;
const RIDE_DROP = 0.024;
const XF_HUB = 1.280;
const XR_HUB = -1.404;
const HUBS = [
  { x: XF_HUB, y: WHEEL_R, z: -0.854, front: true, side: -1 },
  { x: XF_HUB, y: WHEEL_R, z: 0.854, front: true, side: 1 },
  { x: XR_HUB, y: WHEEL_R, z: -0.843, front: false, side: -1 },
  { x: XR_HUB, y: WHEEL_R, z: 0.843, front: false, side: 1 },
];

// Planta esculpida 650S GT3: morro afilado en V redondeada, aletas anchas 1.02 m, cintura muy entallada para los door-blades
const HW_CURVE = [
  [-2.26, 0.84],
  [-2.05, 0.96],
  [-1.70, 1.015],
  [-1.404, 1.022], // Aleta trasera ancha GT3
  [-0.90, 1.005],
  [-0.35, 0.942], // Cintura entallada delante de la toma lateral
  [0.25, 0.948],
  [0.85, 1.008],
  [1.280, 1.022], // Aleta delantera ancha GT3
  [1.64, 0.995],
  [1.94, 0.915],
  [2.16, 0.785],
  [2.28, 0.635],
  [2.34, 0.495],
];

function hwAt(x) {
  return evalCurve(HW_CURVE, x);
}

// Línea de cintura baja de superdeportivo motor central con arcos de rueda marcados
function beltYAt(x) {
  if (x <= 0.85) {
    const pts = [
      [-2.26, 0.825], // Zaga alta rectangular Kamm-tail típica 650S
      [-1.85, 0.855],
      [-1.404, 0.885], // Cresta sobre rueda trasera
      [-0.95, 0.845],
      [-0.25, 0.795], // Cintura baja de puerta diedra
      [0.45, 0.790],
      [0.85, 0.812],
    ];
    return evalCurve(pts, x);
  }
  const t = clamp((x - 0.85) / (X_FRONT - 0.85), 0, 1);
  const baseDrop = 0.812 - 0.485 * Math.pow(t, 2.05);
  const frontArchCrest = 0.068 * Math.exp(-Math.pow((x - 1.32) / 0.38, 2));
  return baseDrop + frontArchCrest;
}

const SIDE_TOP_TUMBLE = Math.sin(Math.PI * 0.86) * 0.038 - 0.084;
function topEdgeZ(x) {
  return hwAt(x) + SIDE_TOP_TUMBLE;
}

function flankZAbs(x, v) {
  const hw = hwAt(x);
  // Profunda cavidad lateral esculpida para el enorme Door-Blade de carbono del 650S GT3 (x = -0.85 .. +0.78)
  const bladeChannel =
    -0.095 *
    smoothstep(-0.92, -0.72, x) *
    (1 - smoothstep(0.55, 0.85, x)) *
    Math.sin(clamp(v * 1.18, 0, 1) * Math.PI);
  const tumble =
    Math.sin(v * Math.PI * 0.86) * 0.038 - (1 - v) * (1 - v) * 0.042;
  const topRoll = v > 0.64 ? -0.084 * Math.pow((v - 0.64) / 0.36, 1.8) : 0;
  const weldFade = 1 - smoothstep(0.85, 1.0, v);
  return hw + bladeChannel * weldFade + tumble + topRoll;
}

// Doble canal profundo de extracción de radiador en el capó + cuencas boomerang de faros 650S GT3
function hoodVentDepth(x, z) {
  const az = Math.abs(z);
  let d = 0;
  if (x >= 1.20 && x <= 1.82) {
    const tx = smoothstep(1.20, 1.32, x) * (1 - smoothstep(1.66, 1.82, x));
    const tz = smoothstep(0.045, 0.09, az) * (1 - smoothstep(0.28, 0.36, az));
    d -= 0.058 * tx * tz;
  }
  // Cuenca boomerang hundida bajo el faro Speedmark (evita que la chapa naranja asome bajo la lente!)
  if (x >= 1.72 && x <= 2.18 && az >= 0.42) {
    const zCenter = lerp(0.79, 0.45, clamp((x - 1.75) / 0.40, 0, 1));
    const distZ = Math.abs(az - zCenter);
    const maskX = smoothstep(1.72, 1.78, x) * (1 - smoothstep(2.12, 2.18, x));
    const maskZ = 1 - smoothstep(0.035, 0.085, distZ);
    d -= 0.038 * maskX * maskZ;
  }
  return d;
}

function hoodSurfaceY(x, z) {
  const yE = beltYAt(x);
  const ze = Math.max(0.06, topEdgeZ(x));
  const zn = clamp(Math.abs(z) / ze, 0, 1);
  const tFront = clamp((x - 0.85) / (X_FRONT - 0.85), 0, 1);
  // Aletas musculosas sobre ruedas + morro central bajo afilado estilo McLaren P1/650S
  const archCrown =
    0.038 *
    Math.sin(Math.pow(zn, 1.3) * Math.PI) *
    smoothstep(0.40, 0.70, zn) *
    Math.sin(clamp(tFront * 1.15, 0, 1) * Math.PI);
  const centerValley =
    -0.052 *
    Math.pow(1 - smoothstep(0.0, 0.68, zn), 1.3) *
    Math.sin(Math.pow(tFront, 0.8) * Math.PI * 0.92);
  return yE + archCrown + centerValley + hoodVentDepth(x, z);
}

// Cúpula cabina adelantada 650S (posición cockpitCam adelantada X = +0.06, altura techo 1.16 m)
const ROOF_X_FRONT = 0.48;
const ROOF_X_REAR = -0.38;
function roofYCenter(x) {
  return 1.186 - 0.145 * Math.pow(x - 0.04, 2);
}
function roofYEdge(x) {
  return roofYCenter(x) - 0.030;
}
function roofZEdge(x) {
  return 0.545 - 0.025 * Math.pow(x - 0.04, 2);
}

function wheelArchCutY(x, zAbs) {
  let archY = 0;
  const rArch = WHEEL_R + 0.033;
  const yCenterPreDrop = WHEEL_R + RIDE_DROP;
  for (const wx of [XF_HUB, XR_HUB]) {
    const dx = x - wx;
    if (Math.abs(dx) < rArch && zAbs > 0.64) {
      const h = yCenterPreDrop + Math.sqrt(Math.max(0, rArch * rArch - dx * dx));
      if (h > archY) archY = h;
    }
  }
  return archY;
}

// ============================================================================
// 1. FLANCOS PAPAYA + ICÓNICOS DOOR-BLADES LATERALES GIGANTES EN FIBRA DE CARBONO (650S GT3)
// ============================================================================
{
  const NV = 18;
  const xSet = new Set();
  for (let i = 0; i <= 68; i++) {
    xSet.add(Number(lerp(X_REAR, X_FRONT, i / 68).toFixed(4)));
  }
  for (const wx of [XF_HUB, XR_HUB]) {
    for (let k = -12; k <= 12; k++) {
      const a = (k / 12) * (Math.PI * 0.5);
      xSet.add(Number(clamp(wx + Math.sin(a) * 0.38, X_REAR, X_FRONT).toFixed(4)));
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
      const yFloor = x < -1.85 ? lerp(0.092, 0.22, (-1.85 - x) / (-1.85 - X_REAR)) : 0.092;
      const yBot = Math.max(yFloor, wheelArchCutY(x, hw));
      const row = [];
      for (let j = 0; j <= NV; j++) {
        const v = j / NV;
        row.push([x, lerp(yBot, yBelt, v), side * flankZAbs(x, v)]);
      }
      grid.push(row);
    }
    bodyPapaya.addGrid(grid, side === -1);

    bodyTrimDark.addWheelWellLiner(XF_HUB, WHEEL_R + RIDE_DROP, WHEEL_R + 0.032, 0.55, 0.99, side, 32);
    bodyTrimDark.addWheelWellLiner(XR_HUB, WHEEL_R + RIDE_DROP, WHEEL_R + 0.032, 0.54, 1.00, side, 32);

    // ENORME DOOR-BLADE AERODINÁMICO DE FIBRA DE CARBONO DEL 650S GT3:
    // Nace detrás de la rueda delantera (x=+0.84) como faldón/cuchilla y sube formando la gran pala de toma lateral (x=-0.92)
    const bladeRings = [];
    const bladeStations = [
      // [x, yBot, yTop, zInnerAbs, zOuterAbs]
      [0.86, 0.084, 0.42, 0.92, 1.005],
      [0.52, 0.084, 0.38, 0.89, 0.975],
      [0.05, 0.084, 0.44, 0.87, 0.965],
      [-0.42, 0.084, 0.68, 0.86, 0.985],
      [-0.78, 0.084, 0.79, 0.88, 1.012],
      [-0.96, 0.088, 0.81, 0.93, 1.016],
    ];
    for (const [bx, y0, y1, zInA, zOutA] of bladeStations) {
      const zIn = side * zInA;
      const zOut = side * zOutA;
      const ring = [
        [bx, y0, zIn],
        [bx, y0, zOut],
        [bx, lerp(y0, y1, 0.65), side * (zOutA + 0.012)],
        [bx, y1, zOut],
        [bx, y1 - 0.015, zIn],
      ];
      bladeRings.push(side > 0 ? ring : ring.slice().reverse());
    }
    bodyCarbon.addLoft(bladeRings, true, true);

    // Boca oscura profunda del radiador lateral detrás del door-blade (x = -0.76)
    bodyTrimDark.addBox(-0.82, -0.56, 0.32, 0.75, side * 0.80, side * 0.94);

    // Extractor vertical de carbono tras el paso de rueda delantero
    bodyCarbon.addBox(0.82, 0.91, 0.14, 0.54, side * 0.92, side * 0.99);
  }
}

// ============================================================================
// 2. CAPÓ CON DOBLE EXTRACTOR PROFUNDO, BRANQUIAS GT3 Y FAROS BOOMERANG "SPEEDMARK" (650S)
// ============================================================================
{
  const NX = 50;
  const NZ = 44;
  const hoodGrid = [];
  for (let i = 0; i <= NX; i++) {
    const x = lerp(0.85, X_FRONT, i / NX);
    const ze = topEdgeZ(x);
    const row = [];
    for (let j = 0; j <= NZ; j++) {
      const z = lerp(-ze, ze, j / NZ);
      row.push([x, hoodSurfaceY(x, z), z]);
    }
    hoodGrid.push(row);
  }
  bodyPapaya.addGrid(hoodGrid, true);

  for (const side of [-1, 1]) {
    // Revestimiento en carbono de las dos fosas de extracción del capó 650S GT3
    const ventFloor = [];
    for (let ix = 0; ix <= 8; ix++) {
      const u = ix / 8;
      const vx = lerp(1.25, 1.76, u);
      const zA = Math.min(side * 0.065, side * lerp(0.32, 0.25, u));
      const zB = Math.max(side * 0.065, side * lerp(0.32, 0.25, u));
      const row = [];
      for (let iz = 0; iz <= 6; iz++) {
        const vz = lerp(zA, zB, iz / 6);
        row.push([vx, hoodSurfaceY(vx, vz) + 0.002, vz]);
      }
      ventFloor.push(row);
    }
    bodyCarbon.addGrid(ventFloor, true);

    for (const lx of [1.36, 1.50, 1.64]) {
      const zA = Math.min(side * 0.07, side * 0.27);
      const zB = Math.max(side * 0.07, side * 0.27);
      const yB = hoodSurfaceY(lx, side * 0.17);
      bodyCarbon.addGrid(
        [
          [
            [lx - 0.02, yB + 0.001, zA],
            [lx - 0.02, yB + 0.001, zB],
          ],
          [
            [lx + 0.02, yB + 0.024, zA],
            [lx + 0.02, yB + 0.024, zB],
          ],
        ],
        true,
      );
    }

    // Branquias dentadas de carbono enrasadas sobre las aletas delanteras (x = 1.10 .. 1.44)
    const louverBed = [];
    for (let ix = 0; ix <= 6; ix++) {
      const lx = lerp(1.10, 1.45, ix / 6);
      const zA = Math.min(side * 0.68, side * 0.80);
      const zB = Math.max(side * 0.68, side * 0.80);
      louverBed.push([
        [lx, hoodSurfaceY(lx, zA) + 0.0015, zA],
        [lx, hoodSurfaceY(lx, zB) + 0.0015, zB],
      ]);
    }
    bodyTrimDark.addGrid(louverBed, true);
    for (let k = 0; k < 6; k++) {
      const lx = lerp(1.12, 1.43, k / 5);
      const zA = Math.min(side * 0.685, side * 0.795);
      const zB = Math.max(side * 0.685, side * 0.795);
      const yA = hoodSurfaceY(lx, zA);
      const yB = hoodSurfaceY(lx, zB);
      bodyCarbon.addGrid(
        [
          [
            [lx + 0.015, yA + 0.001, zA],
            [lx + 0.015, yB + 0.001, zB],
          ],
          [
            [lx - 0.012, yA + 0.009, zA],
            [lx - 0.012, yB + 0.009, zB],
          ],
        ],
        true,
      );
    }

    // FAROS BOOMERANG ("SPEEDMARK") INCONFUNDIBLES DEL 650S GT3 (x = 1.72 .. 2.18, z = ±0.46 .. ±0.82)
    const boomOuter = [
      [2.16, side * 0.46],
      [2.10, side * 0.62],
      [1.96, side * 0.77],
      [1.75, side * 0.83],
    ];
    const boomInner = [
      [2.08, side * 0.44],
      [2.00, side * 0.56],
      [1.88, side * 0.67],
      [1.74, side * 0.75],
    ];
    const hGrid = [];
    const lGrid = [];
    for (let i = 0; i < boomOuter.length; i++) {
      const [xo, zo] = boomOuter[i];
      const [xi, zi] = boomInner[i];
      const rowH = [];
      const rowL = [];
      for (let j = 0; j <= 6; j++) {
        const u = j / 6;
        const px = side > 0 ? lerp(xi, xo, u) : lerp(xo, xi, u);
        const pz = side > 0 ? lerp(zi, zo, u) : lerp(zo, zi, u);
        const py = hoodSurfaceY(px, pz);
        const pyFlush = py - hoodVentDepth(px, pz);
        rowH.push([px, py + 0.003, pz]);
        rowL.push([px, pyFlush + 0.003, pz]);
      }
      hGrid.push(rowH);
      lGrid.push(rowL);
    }
    bodyTrimDark.addGrid(hGrid, false);
    glassHeadlight.addGrid(lGrid, false);

    // Firma luminosa LED en forma de Boomerang / Speedmark (arco exterior que gira en gancho hacia adentro)
    const speedmarkLed = [
      [2.14, side * 0.46],
      [2.07, side * 0.63],
      [1.94, side * 0.76],
      [1.77, side * 0.80],
      [1.83, side * 0.71],
      [1.97, side * 0.60],
    ].map(([px, pz]) => [px, hoodSurfaceY(px, pz) - hoodVentDepth(px, pz) - 0.010, pz]);
    headlights.addCurvedPipe(speedmarkLed, 0.0085, 0.0065, 8, 2);

    // Proyector bi-LED principal anidado dentro del boomerang
    const prX = 1.98,
      prZ = side * 0.62;
    headlights.addSphere(prX, hoodSurfaceY(prX, prZ) - hoodVentDepth(prX, prZ) - 0.008, prZ, 0.019, 8, 12);
  }
}
  Object.assign(ctx, { bodyPapaya, bodyCarbon, bodyTrimDark, glassCabin, glassHeadlight, headlights, taillights, interiorAlcantara, interiorSlate, interiorPapaya, bodyMetal, cockpitLeds, bodyCalipers, bodyMirrorGlass, wheelTire, wheelRim, wheelBrakeDisc, X_REAR, X_FRONT, WHEEL_R, RIDE_DROP, XF_HUB, XR_HUB, HUBS, HW_CURVE, hwAt, beltYAt, SIDE_TOP_TUMBLE, topEdgeZ, flankZAbs, hoodVentDepth, hoodSurfaceY, ROOF_X_FRONT, ROOF_X_REAR, roofYCenter, roofYEdge, roofZEdge, wheelArchCutY });
}
