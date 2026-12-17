import fs from "node:fs";
import { PrimBuilder } from "../../glb/prim-builder.mjs";
import { clamp, lerp, smoothstep, evalCurve } from "../../glb/math.mjs";

export function createKatanaContext() {
// ---- Contenedores de geometría por material ----
const bodyGunmetal = new PrimBuilder(); // 0: Gris Titanio Stealth metálico
const bodyCarbon = new PrimBuilder(); // 1: Fibra de carbono aero satinada
const glassCab = new PrimBuilder(); // 2: Parabrisas, ventanillas y luna trasera
const headlights = new PrimBuilder(); // 3: Faros LED DRL afilados
const taillights = new PrimBuilder(); // 4: Pilotos traseros LED dobles hexagonales/anillo
const wheelTire = new PrimBuilder(); // 5: Neumático slick GT3
const wheelRim = new PrimBuilder(); // 6: Llantas forjadas JDM 6 radios negro satinado
const wheelBrakeDisc = new PrimBuilder(); // 7: Discos carbocerámicos
const bodyInterior = new PrimBuilder(); // 8: Habitáculo competición oscuro
const bodyMetal = new PrimBuilder(); // 9: Jaula titanio, escapes dobles, herrajes
const bodyRedAccent = new PrimBuilder(); // 10: Acentos carmesí Ninja Motorsport + pinzas freno
const bodyMirrorGlass = new PrimBuilder(); // 11: Cristal espejos
const wheelSidewallYellow = new PrimBuilder(); // 12: Letras amarillas neumático

// ---- Parámetros geométricos Katana GT3 (4.74m x 2.03m x 1.32m, batalla 2.78m) ----
const X_REAR = -2.35;
const X_FRONT = 2.39;
const WHEEL_R = 0.335;
const RIDE_DROP = 0.03;
const HUBS = [
  { x: 1.44, y: WHEEL_R, z: -0.835, front: true, side: -1 },
  { x: 1.44, y: WHEEL_R, z: 0.835, front: true, side: 1 },
  { x: -1.34, y: WHEEL_R, z: -0.875, front: false, side: -1 },
  { x: -1.34, y: WHEEL_R, z: 0.875, front: false, side: 1 },
];

// Anchura media: coupé GT3 japonés musculoso y cuadrado-atlético
const HW_CURVE = [
  [-2.35, 0.92],
  [-1.95, 0.995],
  [-1.34, 1.015], // Aleta trasera musculosa
  [-0.60, 0.995],
  [0.10, 0.975], // Puertas rectas musculosas
  [0.80, 0.99],
  [1.44, 1.015], // Paso de rueda delantero ancho GT3
];

function hwAt(x) {
  if (x <= 1.44) return evalCurve(HW_CURVE, x);
  const t = clamp((x - 1.44) / (X_FRONT - 1.44), 0, 1);
  return 1.015 - 0.285 * Math.pow(t, 2.55);
}

// Línea de cintura alta y musculosa de coupé motor delantero (sobrada holgura sobre las ruedas delanteras)
function beltYAt(x) {
  if (x <= 0.62) {
    const pts = [
      [-2.35, 0.94], // Maletero alto musculoso estilo R35
      [-1.70, 0.955],
      [-1.34, 0.945],
      [-0.55, 0.91],
      [0.15, 0.885],
      [0.62, 0.89],
    ];
    return evalCurve(pts, x);
  }
  const t = clamp((x - 0.62) / (X_FRONT - 0.62), 0, 1);
  // Capó largo de motor delantero V6 bajando limpio hacia el frontal (y = 0.89 -> 0.44)
  return 0.89 - 0.45 * Math.pow(t, 2.15);
}

const SIDE_TOP_Z_OFFSET = Math.sin(Math.PI * 0.85) * 0.042 - 0.072;
function topEdgeZ(x) {
  return hwAt(x) + SIDE_TOP_Z_OFFSET;
}

// Doble respiradero hundido de extracción de calor del V6 Biturbo en el capó delantero
function hoodVentDepth(x, z) {
  if (x < 1.02 || x > 1.62) return 0;
  const az = Math.abs(z);
  if (az < 0.14 || az > 0.56) return 0;
  const tx = smoothstep(1.02, 1.18, x) * (1 - smoothstep(1.48, 1.62, x));
  const tz = smoothstep(0.14, 0.22, az) * (1 - smoothstep(0.48, 0.56, az));
  const ramp = lerp(0.55, 1.0, (x - 1.02) / 0.60);
  return -0.048 * tx * tz * ramp;
}

// Superficie del capó soldada exactamente a beltYAt(x) en zn = 1 (0 grietas)
function hoodSurfaceY(x, z) {
  const yE = beltYAt(x);
  const t = clamp((x - 0.62) / (X_FRONT - 0.62), 0, 1);
  const zEdge = Math.max(0.05, topEdgeZ(x));
  const zn = clamp(Math.abs(z) / zEdge, 0, 1);
  // Abombamiento central musculoso para el V6 Biturbo delantero (se anula exactamente en zn = 1)
  const powerDome = 0.032 * (1 - zn * zn) * Math.sin(t * Math.PI * 0.92);
  return yE + powerDome + hoodVentDepth(x, z);
}

// Techo de coupé deportivo japonés (1.32 m de alto, pilar A retrasado, línea limpia)
const ROOF_X0 = -0.84;
const ROOF_X1 = 0.34;
function roofYCenter(x) {
  return 1.35 - 0.12 * (x + 0.25) * (x + 0.25);
}
function roofYEdge(x) {
  return roofYCenter(x) - 0.032;
}
function roofZEdge(x) {
  return 0.615 + 0.035 * (x + 0.25) * (x + 0.25);
}

// Arco de rueda concéntrico (3.5 cm de holgura radial)
function wheelArchCutY(x, zAbs) {
  let archY = 0;
  const rArch = WHEEL_R + 0.035;
  const yCenterPreDrop = WHEEL_R + RIDE_DROP;
  for (const wx of [1.44, -1.34]) {
    const dx = x - wx;
    if (Math.abs(dx) < rArch && zAbs > 0.65) {
      const h = yCenterPreDrop + Math.sqrt(Math.max(0, rArch * rArch - dx * dx));
      if (h > archY) archY = h;
    }
  }
  return archY;
}

const parts = [
  { name: "body_chassis", prim: bodyGunmetal, matIdx: 0 },
  { name: "body_aero_carbon", prim: bodyCarbon, matIdx: 1 },
  { name: "glass_cabin", prim: glassCab, matIdx: 2 },
  { name: "body_headlights", prim: headlights, matIdx: 3 },
  { name: "body_taillights", prim: taillights, matIdx: 4 },
  { name: "wheel_tire", prim: wheelTire, matIdx: 5 },
  { name: "wheel_rim", prim: wheelRim, matIdx: 6 },
  { name: "wheel_brake_disc", prim: wheelBrakeDisc, matIdx: 7 },
  { name: "body_interior", prim: bodyInterior, matIdx: 8 },
  { name: "body_rollcage_metal", prim: bodyMetal, matIdx: 9 },
  { name: "body_crimson_accent", prim: bodyRedAccent, matIdx: 10 },
  { name: "body_mirror_glass", prim: bodyMirrorGlass, matIdx: 11 },
  { name: "wheel_sidewall_yellow", prim: wheelSidewallYellow, matIdx: 12 },
];
const materials = JSON.parse(fs.readFileSync(new URL("./materials.json", import.meta.url), "utf8"));
  return { bodyGunmetal, bodyCarbon, glassCab, headlights, taillights, wheelTire, wheelRim, wheelBrakeDisc, bodyInterior, bodyMetal, bodyRedAccent, bodyMirrorGlass, wheelSidewallYellow, X_REAR, X_FRONT, WHEEL_R, RIDE_DROP, HUBS, ROOF_X0, ROOF_X1, hwAt, beltYAt, topEdgeZ, hoodVentDepth, hoodSurfaceY, roofYCenter, roofYEdge, roofZEdge, wheelArchCutY, parts, materials };
}
