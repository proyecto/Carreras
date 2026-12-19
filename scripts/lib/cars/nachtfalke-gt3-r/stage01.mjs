import fs from "fs";
import path from "path";
import { PrimBuilder } from "../../glb/prim-builder.mjs";
import { clamp, lerp, smoothstep, evalCurve } from "../../glb/math.mjs";
import { exportCarGlb } from "../index.mjs";

export function stage01(ctx) {



// ---- Contenedores de geometría por material PBR (0 texturas, 0 publicidades) ----
const bodyBlack = new PrimBuilder(); // 0: Pintura Negro Jet Black Metálico (clearcoat alto brillo)
const bodyCarbon = new PrimBuilder(); // 1: Fibra de carbono vista twill 2x2
const bodyTrimDark = new PrimBuilder(); // 2: Negro satinado técnico (gomas, pasos rueda, juntas)
const glassCabin = new PrimBuilder(); // 3: Cristales habitáculo y luneta fastback
const glassHeadlight = new PrimBuilder(); // 4: Lentes transparentes estriadas de faros ovalados 992
const headlights = new PrimBuilder(); // 5: Firma Matrix LED 4 puntos + DRL
const taillights = new PrimBuilder(); // 6: Barra LED continua trasera 992 + luz lluvia FIA
const interiorBeige = new PrimBuilder(); // 7: Cuero Nappa Luxor/Mojave Beige
const interiorCream = new PrimBuilder(); // 8: Alcántara Cream/Champagne Beige + costuras
const interiorMocha = new PrimBuilder(); // 9: Cuero Saddle/Mocha Tan oscuro (visera antirreflejos, alfombras, arneses)
const bodyMetal = new PrimBuilder(); // 10: Aluminio CNC / Titanio cepillado (jaula, escapes, motor, pedales)
const cockpitLeds = new PrimBuilder(); // 11: Displays digitales DDU y testigos retroiluminados
const bodyGold = new PrimBuilder(); // 12: Oro Champán PCCB (pinzas freno, aguja Sport Chrono, encoders)
const bodyMirrorGlass = new PrimBuilder(); // 13: Espejos retrovisores físicos (exterior + interior)
const wheelTire = new PrimBuilder(); // 14: Neumático slick limpio sin marcas
const wheelRim = new PrimBuilder(); // 15: Llanta forjada center-lock 992 GT3 R (10 brazos en Y)
const wheelBrakeDisc = new PrimBuilder(); // 16: Disco de freno carbocerámico PCCB perforado/ranurado

// ---- Parámetros anatómicos exactos Porsche 911 (992) GT3 R (2023) ----
const X_REAR = -2.30; // Paragolpes trasero (el difusor/alerón llega a -2.42)
const X_FRONT = 2.32; // Punta redondeada del morro (el splitter llega a +2.39)
const WHEEL_R = 0.345;
const RIDE_DROP = 0.024;
const XF_HUB = 1.301;
const XR_HUB = -1.215;
const HUBS = [
  { x: XF_HUB, y: WHEEL_R, z: -0.841, front: true, side: -1 },
  { x: XF_HUB, y: WHEEL_R, z: 0.841, front: true, side: 1 },
  { x: XR_HUB, y: WHEEL_R, z: -0.835, front: false, side: -1 },
  { x: XR_HUB, y: WHEEL_R, z: 0.835, front: false, side: 1 },
];

// Curva C1 continua de semiancho 992 GT3 R: esquinas redondeadas Porsche 911 delante y detrás + caderas widebody 1.026 m
const HW_CURVE = [
  [-2.30, 0.735],
  [-2.20, 0.865],
  [-2.02, 0.968],
  [-1.65, 1.020],
  [-1.215, 1.026], // Paso de rueda trasero widebody GT3 R
  [-0.72, 1.002],
  [-0.18, 0.958], // Cintura de puerta esculpida
  [0.48, 0.964],
  [0.95, 1.006],
  [1.301, 1.020], // Paso de rueda delantero widebody GT3 R
  [1.62, 0.996],
  [1.90, 0.928],
  [2.12, 0.815],
  [2.25, 0.685],
  [2.32, 0.545],
];

function hwAt(x) {
  return evalCurve(HW_CURVE, x);
}

// Línea de hombro/cintura lateral (caderas traseras 911 + guardabarros "torpedo" delanteros cayendo a morro bajo Porsche)
function beltYAt(x) {
  if (x <= 0.82) {
    const pts = [
      [-2.30, 0.765], // Cola ducktail integrada 992
      [-1.98, 0.830],
      [-1.52, 0.892], // Caderas musculosas sobre rueda trasera
      [-1.15, 0.898],
      [-0.65, 0.872],
      [-0.05, 0.850],
      [0.50, 0.842],
      [0.82, 0.846], // Base del pilar A / parabrisas
    ];
    return evalCurve(pts, x);
  }
  const t = clamp((x - 0.82) / (X_FRONT - 0.82), 0, 1);
  // Aleta delantera "torpedo" Porsche 911: alta sobre la rueda (x=1.30..1.70) y cae baja y afilada hacia el labio del morro (0.34 m)
  const baseDrop = 0.846 - 0.505 * Math.pow(t, 2.05);
  const torpedoCrest = 0.064 * Math.exp(-Math.pow((x - 1.44) / 0.40, 2));
  return baseDrop + torpedoCrest;
}

// Desplazamiento lateral exacto en la coronación superior (v = 1) del flanco para soldadura a 0.000 mm
const SIDE_TOP_TUMBLE = Math.sin(Math.PI * 0.86) * 0.040 - 0.086;
function topEdgeZ(x) {
  return hwAt(x) + SIDE_TOP_TUMBLE;
}

// Perfil lateral exacto del flanco para cualquier (x, v ∈ [0,1])
function flankZAbs(x, v) {
  const hw = hwAt(x);
  // Entalladura aerodinámica GT3 R detrás del paso de rueda delantero y canal ascendente hacia la cadera trasera
  const behindFrontWheel =
    -0.048 *
    smoothstep(0.62, 0.84, x) *
    (1 - smoothstep(0.94, 1.08, x)) *
    Math.sin(clamp(v * 1.25, 0, 1) * Math.PI);
  const doorSculpt =
    -0.036 *
    Math.sin(smoothstep(-0.78, 0.76, x) * Math.PI) *
    Math.sin(v * Math.PI * 0.92);
  const rearHaunchSwage =
    0.022 *
    smoothstep(-1.72, -1.22, x) *
    (1 - smoothstep(-0.85, -0.45, x)) *
    smoothstep(0.35, 0.88, v);
  const tumble =
    Math.sin(v * Math.PI * 0.86) * 0.040 - (1 - v) * (1 - v) * 0.042;
  const topRoll = v > 0.64 ? -0.086 * Math.pow((v - 0.64) / 0.36, 1.8) : 0;
  // A v=1: behindFrontWheel(v=1)≈-0.014 solo en x=0.84..0.94, anulémoslo en v->1 para soldadura matemática perfecta
  const weldFade = 1 - smoothstep(0.86, 1.0, v);
  return (
    hw +
    (behindFrontWheel + doorSculpt + rearHaunchSwage) * weldFade +
    tumble +
    topRoll
  );
}

// Doble salida S-Duct / radiador hundida en el capó delantero del 992 GT3 R (x = 1.26 .. 1.66, dos bocas simétricas)
function hoodNostrilDepth(x, z) {
  if (x < 1.22 || x > 1.70) return 0;
  const az = Math.abs(z);
  // Dos conductos gemelos separados por un nervio central pintado en negro (z = ±0.045 .. ±0.31)
  const tx = smoothstep(1.22, 1.34, x) * (1 - smoothstep(1.56, 1.70, x));
  const tz = smoothstep(0.032, 0.075, az) * (1 - smoothstep(0.26, 0.33, az));
  const ramp = lerp(0.45, 1.0, clamp((x - 1.22) / 0.46, 0, 1));
  return -0.052 * tx * tz * ramp;
}

// Superficie icónica del morro 911 (992): capó central hundido flanqueado por los dos cañones/aletas redondas "torpedo"
function hoodSurfaceY(x, z) {
  const yE = beltYAt(x);
  const ze = Math.max(0.06, topEdgeZ(x));
  const zn = clamp(Math.abs(z) / ze, 0, 1);
  const tFront = clamp((x - 0.82) / (X_FRONT - 0.82), 0, 1);

  // Valle central característico del capó Porsche 911 (zn < 0.58) + cresta redonda del guardabarros torpedo (zn ≈ 0.78)
  // En zn = 1 vale exactamente 0 para soldarse a 0.000 mm con beltYAt(x)!
  const fenderBarrel =
    0.044 *
    Math.sin(Math.pow(zn, 1.35) * Math.PI) *
    smoothstep(0.42, 0.72, zn) *
    Math.sin(clamp(tFront * 1.12, 0, 1) * Math.PI);
  const centerHoodValley =
    -0.062 *
    Math.pow(1 - smoothstep(0.0, 0.66, zn), 1.35) *
    Math.sin(Math.pow(tFront, 0.75) * Math.PI * 0.92);
  // Sutil nervio central longitudinal Porsche en z=0
  const centerCrease =
    0.005 *
    (1 - smoothstep(0.0, 0.06, zn)) *
    smoothstep(0.95, 1.25, x) *
    (1 - smoothstep(2.05, 2.25, x));

  return yE + fenderBarrel + centerHoodValley + centerCrease + hoodNostrilDepth(x, z);
}

// Silueta fastback "Flyline" del techo Porsche 911 (992)
const ROOF_X_FRONT = 0.34;
const ROOF_X_REAR = -0.46;
function roofYCenter(x) {
  // Cima suave en X = -0.12 (Y = 1.246 pre-drop -> 1.222 m final)
  return 1.246 - 0.14 * Math.pow(x + 0.12, 2);
}
function roofYEdge(x) {
  return roofYCenter(x) - 0.032;
}
function roofZEdge(x) {
  // Cabina 911 ligeramente estrechada hacia atrás (lágrima Porsche)
  return 0.585 - 0.035 * clamp((-0.10 - x) / 0.5, -0.5, 1.2);
}

// Recorte circular exacto de pasos de rueda (3.3 cm de holgura radial respecto al neumático)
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
// 1. FLANCOS ESCULPIDOS WIDEBODY 992 GT3 R + ALETINES + FALDONES DE CARBONO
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
      const yFloor =
        x < -1.82
          ? lerp(0.095, 0.23, (-1.82 - x) / ( -1.82 - X_REAR))
          : x > 1.92
            ? lerp(0.095, 0.125, (x - 1.92) / (X_FRONT - 1.92))
            : 0.095;
      const yBot = Math.max(yFloor, wheelArchCutY(x, hw));
      const row = [];
      for (let j = 0; j <= NV; j++) {
        const v = j / NV;
        const y = lerp(yBot, yBelt, v);
        row.push([x, y, side * flankZAbs(x, v)]);
      }
      grid.push(row);
    }
    bodyBlack.addGrid(grid, side === -1);

    // Guardabarros interiores oscuros (sellan 100% los 4 pasos de rueda sin ver el vacío)
    bodyTrimDark.addWheelWellLiner(
      XF_HUB,
      WHEEL_R + RIDE_DROP,
      WHEEL_R + 0.032,
      0.56,
      0.99,
      side,
      32,
    );
    bodyTrimDark.addWheelWellLiner(
      XR_HUB,
      WHEEL_R + RIDE_DROP,
      WHEEL_R + 0.032,
      0.54,
      1.00,
      side,
      32,
    );

    // Talonera aerodinámica lateral de carbono GT3 R + aleta vertical delante de la rueda trasera
    const skirtRings = [];
    for (let ix = 0; ix <= 12; ix++) {
      const sx = lerp(-0.83, 0.90, ix / 12);
      const zIn = side * 0.84;
      const zOut = side * (hwAt(sx) + 0.018);
      const ring = [
        [sx, 0.082, zIn],
        [sx, 0.082, zOut],
        [sx, 0.106, zOut],
        [sx, 0.120, side * (hwAt(sx) - 0.008)],
        [sx, 0.120, zIn],
      ];
      skirtRings.push(side > 0 ? ring : ring.slice().reverse());
    }
    bodyCarbon.addLoft(skirtRings, true, true);

    // Aleta vertical aerodinámica de carbono delante del arco trasero (rasgo 992 GT3 R)
    const finPoly = [
      [-0.84, 0.084],
      [-0.70, 0.084],
      [-0.78, 0.245],
      [-0.85, 0.265],
    ];
    const zFinIn = side * (hwAt(-0.80) - 0.004);
    const zFinOut = side * (hwAt(-0.80) + 0.016);
    bodyCarbon.addLoft(
      [
        finPoly.map(([fx, fy]) => [fx, fy, Math.min(zFinIn, zFinOut)]),
        finPoly.map(([fx, fy]) => [fx, fy, Math.max(zFinIn, zFinOut)]),
      ],
      true,
      true,
    );

    // Extractor vertical de carbono detrás del paso de rueda delantero (x = 0.82 .. 0.93)
    bodyCarbon.addBox(
      0.83,
      0.91,
      0.16,
      0.56,
      side * (hwAt(0.87) - 0.065),
      side * (hwAt(0.87) - 0.022),
    );
    for (const ly of [0.24, 0.34, 0.44]) {
      bodyCarbon.addBox(
        0.81,
        0.92,
        ly - 0.006,
        ly + 0.006,
        side * (hwAt(0.87) - 0.06),
        side * (hwAt(0.87) - 0.005),
      );
    }

    // Líneas finas de junta de puerta 992 + manilla enrasada Porsche 992
    const seamPtsF = [];
    for (let k = 0; k <= 6; k++) {
      const v = k / 6;
      const sx = 0.75;
      const yBot = Math.max(0.095, wheelArchCutY(sx, hwAt(sx)));
      seamPtsF.push([
        sx,
        lerp(yBot + 0.02, beltYAt(sx) - 0.01, v),
        side * (flankZAbs(sx, v) + 0.0025),
      ]);
    }
    bodyTrimDark.addCurvedPipe(seamPtsF, 0.003, 0.003, 6, 1);

    const seamPtsR = [];
    for (let k = 0; k <= 6; k++) {
      const v = k / 6;
      const sx = lerp(-0.42, -0.34, v);
      const yBot = 0.115;
      seamPtsR.push([
        sx,
        lerp(yBot, beltYAt(sx) - 0.01, v),
        side * (flankZAbs(sx, v) + 0.0025),
      ]);
    }
    bodyTrimDark.addCurvedPipe(seamPtsR, 0.003, 0.003, 6, 1);

    // Manilla eléctrica enrasada del 992 (en Negro Jet Black con cavidad oscura inferior)
    const hx0 = -0.26,
      hx1 = -0.09;
    const hzSurf = flankZAbs(-0.175, 0.72);
    bodyTrimDark.addBox(
      hx0,
      hx1,
      0.642,
      0.674,
      side * (hzSurf - 0.012),
      side * (hzSurf + 0.003),
    );
    bodyBlack.addBox(
      hx0 + 0.008,
      hx1 - 0.008,
      0.654,
      0.676,
      side * (hzSurf - 0.004),
      side * (hzSurf + 0.007),
    );
  }
}
  Object.assign(ctx, { bodyBlack, bodyCarbon, bodyTrimDark, glassCabin, glassHeadlight, headlights, taillights, interiorBeige, interiorCream, interiorMocha, bodyMetal, cockpitLeds, bodyGold, bodyMirrorGlass, wheelTire, wheelRim, wheelBrakeDisc, X_REAR, X_FRONT, WHEEL_R, RIDE_DROP, XF_HUB, XR_HUB, HUBS, HW_CURVE, hwAt, beltYAt, SIDE_TOP_TUMBLE, topEdgeZ, flankZAbs, hoodNostrilDepth, hoodSurfaceY, ROOF_X_FRONT, ROOF_X_REAR, roofYCenter, roofYEdge, roofZEdge, wheelArchCutY });
}
