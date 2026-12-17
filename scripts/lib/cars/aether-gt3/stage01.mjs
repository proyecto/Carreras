import fs from "fs";
import path from "path";
import { PrimBuilder } from "../../glb/prim-builder.mjs";
import { clamp, lerp, smoothstep, evalCurve } from "../../glb/math.mjs";
import { exportCarGlb } from "../index.mjs";

export function stage01(ctx) {



// ---- Materiales PBR puros (0 texturas, 0 publicidades) ----
const bodyBlue = new PrimBuilder(); // 0: Pintura Azul Curacao / Ludus Metálico
const bodyCarbon = new PrimBuilder(); // 1: Fibra de carbono vista twill 2x2 (Monocage II, eye-sockets, alerón swan-neck)
const bodyTrimDark = new PrimBuilder(); // 2: Negro técnico satinado (fosas oculares, rejillas, jaula FIA)
const glassCabin = new PrimBuilder(); // 3: Cúpula Monocage II 360° en lágrima + contrafuertes acristalados
const glassHeadlight = new PrimBuilder(); // 4: Viseras aerodinámicas de las cuencas oculares 720S
const headlights = new PrimBuilder(); // 5: Cuchillas LED horizontales flotantes en las cuencas oculares
const taillights = new PrimBuilder(); // 6: Finos arcos LED curvos traseros 720S + luz lluvia FIA
const interiorPorcelain = new PrimBuilder(); // 7: Cuero Nappa Porcelain Cream / Arena clara
const interiorSlate = new PrimBuilder(); // 8: Alcántara Slate Gris Azulado oscuro antirreflejos
const interiorPapaya = new PrimBuilder(); // 9: Arneses FIA y detalles Naranja Papaya
const bodyMetal = new PrimBuilder(); // 10: Titanio / Aluminio CNC (escapes altos, chargecoolers V8, pedales)
const cockpitLeds = new PrimBuilder(); // 11: Pantalla plegable DDU y telemetría cian
const bodyCalipers = new PrimBuilder(); // 12: Pinzas de freno Naranja Papaya McLaren
const bodyMirrorGlass = new PrimBuilder(); // 13: Espejos retrovisores físicos
const wheelTire = new PrimBuilder(); // 14: Neumático slick limpio
const wheelRim = new PrimBuilder(); // 15: Llanta forjada 5 radios dobles Bronce Champán Satinado
const wheelBrakeDisc = new PrimBuilder(); // 16: Disco carbocerámico perforado

// ---- Dimensiones anatómicas 720S GT3 (4.66 m x 2.04 m x 1.18 m, batalla 2.684 m) ----
const X_REAR = -2.20;
const X_FRONT = 2.38;
const WHEEL_R = 0.346;
const RIDE_DROP = 0.024;
const XF_HUB = 1.347;
const XR_HUB = -1.337;
const HUBS = [
  { x: XF_HUB, y: WHEEL_R, z: -0.845, front: true, side: -1 },
  { x: XF_HUB, y: WHEEL_R, z: 0.845, front: true, side: 1 },
  { x: XR_HUB, y: WHEEL_R, z: -0.840, front: false, side: -1 },
  { x: XR_HUB, y: WHEEL_R, z: 0.840, front: false, side: 1 },
];

// Planta fluida en gota de agua del 720S GT3: morro afilado de tiburón, cintura limpia de doble piel y cola estrechada aerodinámica
const HW_CURVE = [
  [-2.20, 0.78],
  [-1.98, 0.92],
  [-1.65, 0.995],
  [-1.337, 1.020], // Aleta trasera fluida 720S GT3
  [-0.85, 0.990],
  [-0.25, 0.952], // Cintura orgánica limpia (double-skin door)
  [0.45, 0.958],
  [0.98, 1.005],
  [1.347, 1.022], // Aleta delantera ancha GT3
  [1.70, 0.985],
  [2.00, 0.905],
  [2.22, 0.770],
  [2.33, 0.610],
  [2.38, 0.470],
];

function hwAt(x) {
  return evalCurve(HW_CURVE, x);
}

// Cintura ultra-baja y fluida del 720S con arcos de rueda esculturales y morro tiburón muy bajo
function beltYAt(x) {
  if (x <= 0.90) {
    const pts = [
      [-2.20, 0.805], // Cola curvada 720S
      [-1.80, 0.855],
      [-1.337, 0.895], // Hombro trasero sobre rueda
      [-0.85, 0.840],
      [-0.20, 0.775], // Cintura muy baja de la cúpula de cristal 720S!
      [0.50, 0.778],
      [0.90, 0.808],
    ];
    return evalCurve(pts, x);
  }
  const t = clamp((x - 0.90) / (X_FRONT - 0.90), 0, 1);
  const baseDrop = 0.808 - 0.515 * Math.pow(t, 1.95);
  const frontArchCrest = 0.072 * Math.exp(-Math.pow((x - 1.36) / 0.38, 2));
  return baseDrop + frontArchCrest;
}

const SIDE_TOP_TUMBLE = Math.sin(Math.PI * 0.86) * 0.040 - 0.088;
function topEdgeZ(x) {
  return hwAt(x) + SIDE_TOP_TUMBLE;
}

function flankZAbs(x, v) {
  const hw = hwAt(x);
  // Canal aerodinámico superior de "doble piel" (Double-Skin Door del 720S):
  // Hundimiento suave en la mitad alta de la puerta (v = 0.55..0.92) que guía el aire hacia el hombro trasero oculto!
  const doubleSkinUpper =
    -0.072 *
    smoothstep(-0.88, -0.58, x) *
    (1 - smoothstep(0.45, 0.82, x)) *
    Math.sin(clamp((v - 0.32) / 0.62, 0, 1) * Math.PI);
  // Entalladura baja limpia tras el arco delantero
  const lowerUndercut =
    -0.042 *
    smoothstep(-0.65, 0.25, x) *
    (1 - smoothstep(0.75, 0.98, x)) *
    (1 - smoothstep(0.15, 0.58, v));
  const tumble =
    Math.sin(v * Math.PI * 0.86) * 0.040 - (1 - v) * (1 - v) * 0.044;
  const topRoll = v > 0.64 ? -0.088 * Math.pow((v - 0.64) / 0.36, 1.8) : 0;
  const weldFade = 1 - smoothstep(0.88, 1.0, v);
  return hw + (doubleSkinUpper + lowerUndercut) * weldFade + tumble + topRoll;
}

// Fosa central ancha GT3 de extracción de radiador + cuencas oculares hundidas ("Eye-Sockets") del 720S!
function hoodSculptDepth(x, z) {
  const az = Math.abs(z);
  let d = 0;
  // 1) Extractor central doble 720S GT3 en el capó (x = 1.32 .. 1.84, z = ±0.04 .. ±0.30)
  if (x > 1.28 && x < 1.88) {
    const tx = smoothstep(1.28, 1.40, x) * (1 - smoothstep(1.72, 1.88, x));
    const tz = smoothstep(0.035, 0.075, az) * (1 - smoothstep(0.25, 0.32, az));
    d -= 0.054 * tx * tz;
  }
  // 2) ICÓNICAS CUENCAS OCULARES HUNDIDAS ("EYE-SOCKETS") DEL 720S (x = 1.82 .. 2.24, z = ±0.45 .. ±0.82)
  if (x > 1.78 && x < 2.28 && az > 0.40) {
    const uX = (x - 2.04) / 0.21;
    const uZ = (az - 0.63) / 0.18;
    const r2 = uX * uX + uZ * uZ;
    if (r2 < 1.0) {
      d -= 0.068 * Math.pow(1 - r2, 1.45);
    }
  }
  return d;
}

function hoodSurfaceY(x, z) {
  const yE = beltYAt(x);
  const ze = Math.max(0.06, topEdgeZ(x));
  const zn = clamp(Math.abs(z) / ze, 0, 1);
  const tFront = clamp((x - 0.90) / (X_FRONT - 0.90), 0, 1);
  const archCrown =
    0.042 *
    Math.sin(Math.pow(zn, 1.32) * Math.PI) *
    smoothstep(0.42, 0.72, zn) *
    Math.sin(clamp(tFront * 1.12, 0, 1) * Math.PI);
  const centerValley =
    -0.056 *
    Math.pow(1 - smoothstep(0.0, 0.66, zn), 1.35) *
    Math.sin(Math.pow(tFront, 0.78) * Math.PI * 0.92);
  return yE + archCrown + centerValley + hoodSculptDepth(x, z);
}

// Cúpula en lágrima Monocage II tipo caza de combate (estrecha y muy acristalada, cima Y = 1.182 m en X = +0.08)
const ROOF_X_FRONT = 0.52;
const ROOF_X_REAR = -0.34;
function roofYCenter(x) {
  return 1.206 - 0.140 * Math.pow(x - 0.08, 2);
}
function roofYEdge(x) {
  return roofYCenter(x) - 0.034;
}
function roofZEdge(x) {
  // Se estrecha notablemente hacia atrás formando la lágrima aerodinámica del 720S
  return 0.525 - 0.055 * clamp((0.15 - x) / 0.65, -0.3, 1.2);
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
// 1. FLANCOS ESCULPIDOS "DOUBLE-SKIN" EN AZUL CURACAO + TALONERAS FINAS DE CARBONO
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
      const yFloor = x < -1.80 ? lerp(0.090, 0.23, (-1.80 - x) / (-1.80 - X_REAR)) : 0.090;
      const yBot = Math.max(yFloor, wheelArchCutY(x, hw));
      const row = [];
      for (let j = 0; j <= NV; j++) {
        const v = j / NV;
        row.push([x, lerp(yBot, yBelt, v), side * flankZAbs(x, v)]);
      }
      grid.push(row);
    }
    bodyBlue.addGrid(grid, side === -1);

    bodyTrimDark.addWheelWellLiner(XF_HUB, WHEEL_R + RIDE_DROP, WHEEL_R + 0.032, 0.55, 0.99, side, 32);
    bodyTrimDark.addWheelWellLiner(XR_HUB, WHEEL_R + RIDE_DROP, WHEEL_R + 0.032, 0.54, 1.00, side, 32);

    // Toma de radiador oculta bajo el pliegue superior de doble piel de la puerta (x = -0.86 .. -0.52, y = 0.62 .. 0.81)
    bodyCarbon.addBox(-0.86, -0.52, 0.60, 0.80, side * 0.82, side * 0.915);
    // Cuchilla guía horizontal de carbono en la entrada del conducto double-skin
    bodyCarbon.addBox(-0.85, -0.46, 0.70, 0.715, side * 0.83, side * 0.945);

    // Talonera inferior ultra-afilada 720S GT3 con aleta vertical final delante de la rueda trasera
    const sillRings = [];
    for (let ix = 0; ix <= 12; ix++) {
      const sx = lerp(-0.92, 0.92, ix / 12);
      const zIn = side * 0.83;
      const zOut = side * (hwAt(sx) + 0.022);
      const ring = [
        [sx, 0.080, zIn],
        [sx, 0.080, zOut],
        [sx, 0.098, zOut],
        [sx, 0.114, side * (hwAt(sx) - 0.012)],
        [sx, 0.114, zIn],
      ];
      sillRings.push(side > 0 ? ring : ring.slice().reverse());
    }
    bodyCarbon.addLoft(sillRings, true, true);

    // Aleta vertical aerodinámica delante del neumático trasero
    const finPoly = [
      [-0.93, 0.082],
      [-0.76, 0.082],
      [-0.85, 0.275],
      [-0.94, 0.295],
    ];
    bodyCarbon.addLoft(
      [
        finPoly.map(([fx, fy]) => [fx, fy, side * (hwAt(-0.88) - 0.004)]),
        finPoly.map(([fx, fy]) => [fx, fy, side * (hwAt(-0.88) + 0.015)]),
      ],
      true,
      true,
    );

    // Aleta extractora abierta tras la rueda delantera (rasgo agresivo 720S GT3)
    bodyCarbon.addBox(0.88, 0.97, 0.14, 0.58, side * 0.91, side * 0.985);
  }
}

// ============================================================================
// 2. MORRO DE TIBURÓN 720S GT3 + CUENCAS OCULARES HUNDIDAS ("EYE-SOCKETS") CON CUCHILLA LED FLOTANTE
// ============================================================================
{
  const NX = 54;
  const NZ = 48;
  const hoodGrid = [];
  for (let i = 0; i <= NX; i++) {
    const x = lerp(0.90, X_FRONT, i / NX);
    const ze = topEdgeZ(x);
    const row = [];
    for (let j = 0; j <= NZ; j++) {
      const z = lerp(-ze, ze, j / NZ);
      row.push([x, hoodSurfaceY(x, z), z]);
    }
    hoodGrid.push(row);
  }
  bodyBlue.addGrid(hoodGrid, true);

  for (const side of [-1, 1]) {
    // Revestimiento en carbono de los dos canales centrales de extracción del capó 720S GT3
    const ventFloor = [];
    for (let ix = 0; ix <= 8; ix++) {
      const u = ix / 8;
      const vx = lerp(1.33, 1.82, u);
      const zA = Math.min(side * 0.055, side * lerp(0.29, 0.22, u));
      const zB = Math.max(side * 0.055, side * lerp(0.29, 0.22, u));
      const row = [];
      for (let iz = 0; iz <= 6; iz++) {
        const vz = lerp(zA, zB, iz / 6);
        row.push([vx, hoodSurfaceY(vx, vz) + 0.002, vz]);
      }
      ventFloor.push(row);
    }
    bodyCarbon.addGrid(ventFloor, true);

    // Branquias dentadas de carbono enrasadas sobre las aletas delanteras (x = 1.18 .. 1.52)
    const louverBed = [];
    for (let ix = 0; ix <= 6; ix++) {
      const lx = lerp(1.18, 1.53, ix / 6);
      const zA = Math.min(side * 0.68, side * 0.80);
      const zB = Math.max(side * 0.68, side * 0.80);
      louverBed.push([
        [lx, hoodSurfaceY(lx, zA) + 0.0015, zA],
        [lx, hoodSurfaceY(lx, zB) + 0.0015, zB],
      ]);
    }
    bodyTrimDark.addGrid(louverBed, true);
    for (let k = 0; k < 6; k++) {
      const lx = lerp(1.20, 1.51, k / 5);
      const zA = Math.min(side * 0.685, side * 0.795);
      const zB = Math.max(side * 0.685, side * 0.795);
      const yA = hoodSurfaceY(lx, zA),
        yB = hoodSurfaceY(lx, zB);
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

    // CUENCAS OCULARES HUNDIDAS ("EYE-SOCKET HEADLIGHTS") INCONFUNDIBLES DEL 720S
    // Interior oscuro en carbono de la cuenca almendrada + cuchilla LED horizontal flotante que la divide en dos + proyector LED
    const sockCx = 2.04,
      sockCz = side * 0.63;
    const sockGrid = [];
    const lensGrid = [];
    for (let ir = 0; ir <= 6; ir++) {
      const rf = ir / 6;
      const rowS = [],
        rowL = [];
      for (let ia = 0; ia <= 18; ia++) {
        const a = (ia / 18) * Math.PI * 2;
        const lx = Math.cos(a) * 0.195 * rf;
        const lz = Math.sin(a) * 0.155 * rf;
        const wx = sockCx + lx - side * lz * 0.22;
        const wz = sockCz + lz + side * lx * 0.10;
        const ySurf = hoodSurfaceY(wx, wz);
        // La superficie exterior sin hundir para la visera de cristal rasa al capó
        const yFlush = ySurf - hoodSculptDepth(wx, wz);
        rowS.push([wx, ySurf + 0.003, wz]);
        rowL.push([wx, lerp(ySurf + 0.01, yFlush + 0.003, 0.82), wz]);
      }
      sockGrid.push(rowS);
      lensGrid.push(rowL);
    }
    bodyTrimDark.addGrid(sockGrid, true);
    glassHeadlight.addGrid(lensGrid, true);

    // Cuchilla horizontal LED DRL flotante cruzando de lado a lado toda la cuenca ocular del 720S!
    const eyeBladePts = [
      [2.19, side * 0.47],
      [2.13, side * 0.57],
      [2.04, side * 0.66],
      [1.92, side * 0.75],
      [1.83, side * 0.78],
    ].map(([px, pz]) => {
      const yFlush = hoodSurfaceY(px, pz) - hoodSculptDepth(px, pz);
      return [px, yFlush - 0.018, pz];
    });
    headlights.addCurvedPipe(eyeBladePts, 0.0078, 0.0055, 8, 2);

    // Módulo proyector Matrix LED encima de la cuchilla flotante (la mitad inferior de la cuenca es toma de aire!)
    const pyFlush = hoodSurfaceY(2.03, side * 0.62) - hoodSculptDepth(2.03, side * 0.62);
    headlights.addSphere(2.03, pyFlush - 0.008, side * 0.62, 0.021, 8, 12);
  }
}
  Object.assign(ctx, { bodyBlue, bodyCarbon, bodyTrimDark, glassCabin, glassHeadlight, headlights, taillights, interiorPorcelain, interiorSlate, interiorPapaya, bodyMetal, cockpitLeds, bodyCalipers, bodyMirrorGlass, wheelTire, wheelRim, wheelBrakeDisc, X_REAR, X_FRONT, WHEEL_R, RIDE_DROP, XF_HUB, XR_HUB, HUBS, HW_CURVE, hwAt, beltYAt, SIDE_TOP_TUMBLE, topEdgeZ, flankZAbs, hoodSculptDepth, hoodSurfaceY, ROOF_X_FRONT, ROOF_X_REAR, roofYCenter, roofYEdge, roofZEdge, wheelArchCutY });
}
