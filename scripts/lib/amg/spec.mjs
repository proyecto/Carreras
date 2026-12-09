"use strict";
/**
 * Especificación geométrica y de identidad de los dos coches:
 *   - Affalterbach Motorsport · Silberpfeil GT3      (réplica del Mercedes-AMG GT3 2016-2019)
 *   - Affalterbach Motorsport · Silberpfeil GT3 Evo  (réplica del Mercedes-AMG GT3 Evo 2020+)
 *
 * Marca inventada: "Affalterbach Motorsport" (Affalterbach es la localidad donde nace la división
 * de alto rendimiento alemana en la que se inspira). Emblema propio: flecha plateada (Silberpfeil)
 * en lugar de la estrella de tres puntas. Sin logotipos, texturas ni publicidad.
 *
 * Marco de coordenadas (pre-rebaje de suspensión): +X adelante, +Y arriba, +Z derecha; el origen
 * está en el centro de gravedad en planta (reparto de pesos 47/53, motor delantero-central).
 */
import { clamp, lerp, smoothstep, evalCurve, evalSpline } from "./core.mjs";

export const RIDE_DROP = 0.022; // rebaje de suspensión aplicado a carrocería/interior
export const WHEEL_R = 0.348; // neumático slick 30/68-18 y 31/71-18 (radio de rodadura medio)

export const VARIANTS = {
  gt3: {
    key: "gt3",
    id: "affalterbach_silberpfeil_gt3",
    name: "Silberpfeil GT3",
    realModel: "Mercedes-AMG GT3 (2016-2019)",
    evo: false,
    // ----- Dimensiones (m) -----
    xHubF: 1.412,
    xHubR: -1.253,
    zHubF: 0.8600,
    zHubR: 0.8570,
    hwBias: 0.0, // semiancho extra de carrocería
    splitterX: 2.355,
    wingChord: 0.285,
    wingSpan: 1.83,
    wingY: 1.215,
    wingX: -2.045,
    // ----- Pintura / color -----
    paintName: "paint_silberpfeil_silver",
    paint: [0.60, 0.62, 0.65, 1.0],
    paintMetal: 0.80,
    paintRough: 0.20,
    accentHex: "#c9ccd1",
    skin: "Silberpfeil Silver Metallic & Obsidian Black",
    // Interior (asientos / volante / arneses)
    seatBase: [0.030, 0.031, 0.034, 1.0], // Alcantara negra
    seatAccent: [0.72, 0.74, 0.78, 1.0], // costuras / ribetes plateados
    harness: [0.74, 0.04, 0.05, 1.0], // arneses rojos
    caliper: [0.74, 0.05, 0.06, 1.0], // pinzas rojas
    rimTone: [0.035, 0.036, 0.040, 1.0], // llanta negro mate satinado
    rimSpokes: 10,
    rimLip: [0.74, 0.75, 0.77, 1.0],
    wheelDisplay: [0.20, 0.95, 0.40], // leds del display (verde)
    lampAmber: [1.0, 0.55, 0.06],
  },
  evo: {
    key: "evo",
    id: "affalterbach_silberpfeil_gt3_evo",
    name: "Silberpfeil GT3 Evo",
    realModel: "Mercedes-AMG GT3 Evo (2020+)",
    evo: true,
    xHubF: 1.412,
    xHubR: -1.253,
    zHubF: 0.8685,
    zHubR: 0.8631,
    hwBias: 0.006,
    splitterX: 2.385,
    wingChord: 0.335,
    wingSpan: 1.832,
    wingY: 1.225,
    wingX: -2.035,
    paintName: "paint_petrol_teal",
    paint: [0.020, 0.205, 0.215, 1.0],
    paintMetal: 0.62,
    paintRough: 0.17,
    accentHex: "#05555b",
    skin: "Petrol Teal Metallic & Graphite",
    seatBase: [0.050, 0.052, 0.056, 1.0],
    seatAccent: [0.00, 0.62, 0.62, 1.0], // ribetes petróleo
    harness: [0.00, 0.50, 0.52, 1.0],
    caliper: [0.80, 0.62, 0.18, 1.0], // pinzas oro
    rimTone: [0.060, 0.062, 0.068, 1.0], // forjada antracita satinada
    rimSpokes: 12,
    rimLip: [0.62, 0.64, 0.66, 1.0],
    wheelDisplay: [0.20, 0.85, 1.0],
    lampAmber: [1.0, 0.55, 0.06],
  },
};

/** Construye todas las funciones de silueta del coche para una variante. */
export function makeShape(V) {
  const B = V.hwBias;
  const S = {};
  S.V = V;
  S.XF = V.xHubF;
  S.XR = V.xHubR;
  S.HUB_Y = WHEEL_R + RIDE_DROP; // altura del buje en coordenadas pre-rebaje

  // ---- Semianchura de carrocería (máx. 2.040 m con aletas ensanchadas) ----
  const HW = [
    [-2.28, 0.60],
    [-2.22, 0.76],
    [-2.08, 0.925],
    [-1.82, 0.998],
    [-1.52, 1.0185],
    [-1.253, 1.020],
    [-0.95, 1.006],
    [-0.50, 0.968],
    [-0.12, 0.945],
    [0.35, 0.955],
    [0.80, 0.990],
    [1.10, 1.004],
    [1.412, 1.010],
    [1.70, 0.993],
    [1.95, 0.940],
    [2.10, 0.870],
  ];
  S.hw = (x) => evalSpline(HW, x) + B * smoothstep(-1.9, -1.2, x) * (1 - smoothstep(-0.9, -0.4, x)) + B * smoothstep(0.7, 1.1, x) * (1 - smoothstep(1.8, 2.1, x));

  // ---- Línea de cintura / hombro (cima del flanco y borde del capó/maletero) ----
  const BELT = [
    [-2.28, 0.890],
    [-2.10, 0.935],
    [-1.80, 0.985],
    [-1.52, 0.995],
    [-1.25, 0.985],
    [-0.85, 0.945],
    [-0.35, 0.912],
    [0.15, 0.898],
    [0.60, 0.905],
    [1.00, 0.874],
    [1.40, 0.846],
    [1.70, 0.806],
    [1.95, 0.752],
    [2.10, 0.706],
  ];
  S.belt = (x) => evalSpline(BELT, x);
  // Semiancho de la cima del flanco (donde se suelda con capó/maletero/puerta)
  S.zTop = (x) => S.hw(x) - 0.135;

  // Perfil transversal del flanco: v∈[0,1] de abajo (talonera) a arriba (cintura).
  // tuck=1 recoge la talonera bajo el umbral; tuck=0 la deja a ancho completo (aletas ensanchadas en los arcos).
  S.flankZ = (x, v, tuck = 1) => {
    const hw = S.hw(x);
    const zt = S.zTop(x);
    const vW = 0.34; // altura relativa del punto más ancho
    const zb = hw - 0.075 * tuck; // talonera recogida
    if (v <= vW) {
      const t = v / vW;
      return lerp(zb, hw, Math.sin((t * Math.PI) / 2));
    }
    const t = (v - vW) / (1 - vW);
    return lerp(hw, zt, 1 - Math.cos((t * Math.PI) / 2));
  };

  // ---- Ruedas / pasos de rueda ----
  S.archR = WHEEL_R + 0.040;
  S.archCutY = (x, zAbs) => {
    let y = 0;
    for (const wx of [S.XF, S.XR]) {
      const dx = x - wx;
      if (Math.abs(dx) < S.archR && zAbs > 0.62) {
        const h = S.HUB_Y + Math.sqrt(Math.max(0, S.archR * S.archR - dx * dx));
        if (h > y) y = h;
      }
    }
    return y;
  };
  // Altura inferior del flanco (talonera) en función de x
  S.floorY = (x) => {
    if (x < -1.85) return lerp(0.115, 0.26, clamp((-1.85 - x) / 0.40, 0, 1));
    if (x > 1.9) return lerp(0.115, 0.15, clamp((x - 1.9) / 0.20, 0, 1));
    return 0.115;
  };

  // ---- Capó (superficie superior delantera) ----
  S.COWL_X = 0.60;
  S.hoodY = (x, z) => {
    const zt = Math.max(0.05, S.zTop(x));
    const zn = clamp(Math.abs(z) / zt, 0, 1);
    const tF = clamp((x - S.COWL_X) / (2.1 - S.COWL_X), 0, 1);
    // bombeo suave: centro más alto que las aletas, "power dome" central
    const crown = 0.034 * (1 - zn * zn) * Math.sin(Math.min(1, tF * 1.6) * Math.PI * 0.5) * (1 - 0.35 * tF);
    const dome =
      0.016 *
      (1 - smoothstep(0.10, 0.34, Math.abs(z))) *
      smoothstep(0.75, 1.15, x) *
      (1 - smoothstep(1.85, 2.05, x));
    // las aletas se elevan ligeramente sobre las ruedas (musculatura de aleta)
    const fender =
      0.020 *
      Math.sin(Math.pow(zn, 1.3) * Math.PI) *
      smoothstep(0.35, 0.75, zn) *
      Math.sin(clamp((x - 0.7) / 1.1, 0, 1) * Math.PI);
    return S.belt(x) + crown + dome + fender;
  };

  // ---- Tapa de maletero (superficie superior trasera) ----
  S.DECK_X = -1.55;
  S.deckY = (x, z) => {
    const zt = Math.max(0.05, S.zTop(x));
    const zn = clamp(Math.abs(z) / zt, 0, 1);
    const crown = 0.030 * (1 - zn * zn) * Math.sin(clamp((S.DECK_X - x) / 0.45, 0, 1) * Math.PI * 0.5);
    return S.belt(x) + crown;
  };

  // ---- Techo y cristales ----
  S.WS_BASE_X = 0.60; // base del parabrisas
  S.WS_TOP_X = -0.02; // borde superior del parabrisas
  S.roofYc = (x) => {
    const pts = [
      [-1.02, 1.215],
      [-0.70, 1.258],
      [-0.34, 1.282],
      [-0.02, 1.262],
    ];
    return evalSpline(pts, x);
  };
  S.roofHalf = (x) => {
    const pts = [
      [-1.00, 0.585],
      [-0.55, 0.625],
      [-0.02, 0.600],
    ];
    return evalSpline(pts, x);
  };
  S.RG_TOP_X = -1.02; // luneta: borde superior
  S.RG_BASE_X = -1.55; // luneta: base (unión con el maletero)

  // ---- Fascias (paragolpes) delantera y trasera: anillos horizontales apilados ----
  // u∈[-1,1] recorre el ancho (esquinas redondeadas con |u|^3), w∈[0,1] va del labio inferior al borde superior.
  S.FRONT_EDGE_X = 2.0; // la fascia delantera se suelda al flanco en x = +2.0
  S.REAR_EDGE_X = -2.0; // la trasera en x = -2.0
  const XP_F = [
    [0, 2.300],
    [0.10, 2.289],
    [0.35, 2.270],
    [0.60, 2.243],
    [0.80, 2.204],
    [1.0, 2.130],
  ];
  const XP_R = [
    [0, -2.206],
    [0.10, -2.246],
    [0.35, -2.268],
    [0.60, -2.273],
    [0.85, -2.252],
    [1.0, -2.215],
  ];
  S.frontPoint = (u, w) => {
    const au = Math.abs(u);
    const xP = evalSpline(XP_F, w);
    const x = xP - (xP - S.FRONT_EDGE_X) * au * au * au;
    const zF = S.flankZ(S.FRONT_EDGE_X, w, 1);
    const z = u * zF;
    const yLip = lerp(0.150, S.floorY(S.FRONT_EDGE_X), au * au);
    const xTop = 2.130 - 0.130 * au * au * au;
    const zTopRing = u * S.flankZ(S.FRONT_EDGE_X, 1, 1);
    const yTop = S.hoodY(xTop, zTopRing);
    return [x, lerp(yLip, yTop, w), z];
  };
  S.rearPoint = (u, w) => {
    const au = Math.abs(u);
    const xP = evalSpline(XP_R, w);
    const x = xP + (S.REAR_EDGE_X - xP) * au * au * au;
    const zF = S.flankZ(S.REAR_EDGE_X, w, 1);
    const z = u * zF;
    const yLip = lerp(0.290, S.floorY(S.REAR_EDGE_X), Math.pow(au, 2.2));
    const xTop = -2.215 + 0.215 * au * au * au;
    const zTopRing = u * S.flankZ(S.REAR_EDGE_X, 1, 1);
    const yTop = S.deckY(xTop, zTopRing);
    return [x, lerp(yLip, yTop, w), z];
  };

  return S;
}

export { clamp, lerp, smoothstep, evalCurve, evalSpline };
