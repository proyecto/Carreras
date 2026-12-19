import fs from "fs";
import path from "path";
import { writeGlb } from "../../glb/glb-writer.mjs";
import { GT3PrimBuilder as PrimBuilder } from "../gt3-prim-builder.mjs";
import { exportCarGlb } from "../index.mjs";

export function stage01(ctx) {

function wheelArchCutout(x) {
  const arches = [
    { cx: 1.2, r: 0.395 },
    { cx: -1.15, r: 0.405 },
  ];
  let factor = 0;
  for (const a of arches) {
    const dx = Math.abs(x - a.cx);
    if (dx < a.r) {
      const t = Math.sqrt(Math.max(0, 1 - (dx / a.r) ** 2));
      if (t > factor) factor = t;
    }
  }
  return factor;
}

/**
 * Sección transversal de carrocería con RECORTES DE RUEDA y BAÑERA INTERIOR ABIERTA:
 * - Si `s.openY` está definido (zona del habitáculo y vano motor), el techo de la sección
 *   baja por el interior de las puertas hasta `s.openY` (suelo del cockpit / vano motor),
 *   dejando TODO el interior 100% visible desde las ventanillas, parabrisas y luna trasera!
 */
function makeBodyRing(x, s) {
  const cut = wheelArchCutout(x);
  const wBot = s.wBot * (1 - cut) + 0.54 * cut;
  const wSill = s.wMid * 0.96 * (1 - cut) + 0.56 * cut;
  const wMid = s.wMid * (1 - cut * 0.05);
  const ySill = s.ySill * (1 - cut) + 0.56 * cut;
  const yMid = s.yMid * (1 - cut) + 0.74 * cut;
  const hasTub = s.openY != null;
  const yCenter = hasTub ? s.openY : s.yTop;
  const wInner = hasTub ? s.openW : s.wCrown * 0.45;
  return [
    [x, s.yBot, 0],
    [x, s.yBot, wBot],
    [x, ySill, wSill],
    [x, yMid, wMid],
    [x, s.yBelt, s.wBelt],
    [x, s.yTop * 0.95 + s.yBelt * 0.05, s.wCrown],
    [x, yCenter, wInner],
    [x, yCenter, 0],
    [x, yCenter, -wInner],
    [x, s.yTop * 0.95 + s.yBelt * 0.05, -s.wCrown],
    [x, s.yBelt, -s.wBelt],
    [x, yMid, -wMid],
    [x, ySill, -wSill],
    [x, s.yBot, -wBot],
  ];
}

// ---- 1) Carrocería principal esculpida (proporción GT3 real: cintura alta 0.86-0.95 m, morro redondeado) ----
const bodyStations = [
  // Morro suavemente redondeado (sin pared plana ni Z-fighting)
  {
    x: 2.11,
    yBot: 0.16,
    ySill: 0.25,
    yMid: 0.36,
    yBelt: 0.44,
    yTop: 0.46,
    wBot: 0.44,
    wMid: 0.54,
    wBelt: 0.48,
    wCrown: 0.34,
  },
  {
    x: 2.05,
    yBot: 0.15,
    ySill: 0.26,
    yMid: 0.41,
    yBelt: 0.54,
    yTop: 0.56,
    wBot: 0.62,
    wMid: 0.72,
    wBelt: 0.67,
    wCrown: 0.48,
  },
  {
    x: 1.94,
    yBot: 0.14,
    ySill: 0.28,
    yMid: 0.48,
    yBelt: 0.64,
    yTop: 0.67,
    wBot: 0.72,
    wMid: 0.82,
    wBelt: 0.78,
    wCrown: 0.58,
  },
  {
    x: 1.66,
    yBot: 0.14,
    ySill: 0.31,
    yMid: 0.55,
    yBelt: 0.77,
    yTop: 0.8,
    wBot: 0.76,
    wMid: 0.85,
    wBelt: 0.82,
    wCrown: 0.63,
  },
  {
    x: 1.46,
    yBot: 0.14,
    ySill: 0.32,
    yMid: 0.58,
    yBelt: 0.82,
    yTop: 0.84,
    wBot: 0.76,
    wMid: 0.85,
    wBelt: 0.83,
    wCrown: 0.64,
  },
  {
    x: 1.2,
    yBot: 0.14,
    ySill: 0.33,
    yMid: 0.6,
    yBelt: 0.85,
    yTop: 0.86,
    wBot: 0.76,
    wMid: 0.85,
    wBelt: 0.83,
    wCrown: 0.65,
  },
  {
    x: 0.94,
    yBot: 0.13,
    ySill: 0.3,
    yMid: 0.58,
    yBelt: 0.85,
    yTop: 0.86,
    wBot: 0.75,
    wMid: 0.84,
    wBelt: 0.81,
    wCrown: 0.65,
  },
  // Bañera abierta del habitáculo biplaza (cintura GT3 alta en Y=0.86..0.90 m, suelo real en Y=0.21 m)
  {
    x: 0.84,
    yBot: 0.13,
    ySill: 0.29,
    yMid: 0.58,
    yBelt: 0.86,
    yTop: 0.87,
    wBot: 0.75,
    wMid: 0.83,
    wBelt: 0.8,
    wCrown: 0.66,
    openY: 0.21,
    openW: 0.6,
  },
  {
    x: 0.35,
    yBot: 0.13,
    ySill: 0.29,
    yMid: 0.58,
    yBelt: 0.87,
    yTop: 0.88,
    wBot: 0.75,
    wMid: 0.82,
    wBelt: 0.8,
    wCrown: 0.66,
    openY: 0.21,
    openW: 0.6,
  },
  {
    x: -0.35,
    yBot: 0.13,
    ySill: 0.3,
    yMid: 0.6,
    yBelt: 0.9,
    yTop: 0.91,
    wBot: 0.76,
    wMid: 0.84,
    wBelt: 0.82,
    wCrown: 0.67,
    openY: 0.21,
    openW: 0.6,
  },
  // Vano motor trasero abierto bajo la luna trasera (caderas musculosas en Y=0.93..0.95 m)
  {
    x: -0.58,
    yBot: 0.14,
    ySill: 0.32,
    yMid: 0.63,
    yBelt: 0.93,
    yTop: 0.94,
    wBot: 0.78,
    wMid: 0.86,
    wBelt: 0.85,
    wCrown: 0.67,
    openY: 0.42,
    openW: 0.56,
  },
  {
    x: -0.9,
    yBot: 0.14,
    ySill: 0.33,
    yMid: 0.64,
    yBelt: 0.94,
    yTop: 0.95,
    wBot: 0.78,
    wMid: 0.86,
    wBelt: 0.85,
    wCrown: 0.67,
    openY: 0.42,
    openW: 0.55,
  },
  {
    x: -1.15,
    yBot: 0.15,
    ySill: 0.34,
    yMid: 0.64,
    yBelt: 0.94,
    yTop: 0.95,
    wBot: 0.78,
    wMid: 0.86,
    wBelt: 0.85,
    wCrown: 0.67,
    openY: 0.42,
    openW: 0.54,
  },
  {
    x: -1.42,
    yBot: 0.16,
    ySill: 0.35,
    yMid: 0.63,
    yBelt: 0.91,
    yTop: 0.92,
    wBot: 0.77,
    wMid: 0.85,
    wBelt: 0.83,
    wCrown: 0.65,
    openY: 0.44,
    openW: 0.52,
  },
  {
    x: -1.7,
    yBot: 0.19,
    ySill: 0.37,
    yMid: 0.62,
    yBelt: 0.86,
    yTop: 0.87,
    wBot: 0.75,
    wMid: 0.83,
    wBelt: 0.8,
    wCrown: 0.62,
    openY: 0.48,
    openW: 0.5,
  },
  // Zaga ancha, musculosa y cortada en Kamm-tail estilo superdeportivo / GT3 moderno (nada de culo redondo soso)
  {
    x: -1.8,
    yBot: 0.2,
    ySill: 0.36,
    yMid: 0.62,
    yBelt: 0.85,
    yTop: 0.86,
    wBot: 0.76,
    wMid: 0.84,
    wBelt: 0.81,
    wCrown: 0.64,
  },
  {
    x: -1.98,
    yBot: 0.22,
    ySill: 0.36,
    yMid: 0.62,
    yBelt: 0.84,
    yTop: 0.85,
    wBot: 0.75,
    wMid: 0.83,
    wBelt: 0.8,
    wCrown: 0.63,
  },
  {
    x: -2.06,
    yBot: 0.24,
    ySill: 0.37,
    yMid: 0.62,
    yBelt: 0.82,
    yTop: 0.83,
    wBot: 0.72,
    wMid: 0.8,
    wBelt: 0.77,
    wCrown: 0.6,
  },
  {
    x: -2.09,
    yBot: 0.26,
    ySill: 0.38,
    yMid: 0.62,
    yBelt: 0.8,
    yTop: 0.81,
    wBot: 0.68,
    wMid: 0.76,
    wBelt: 0.73,
    wCrown: 0.56,
  },
];

// Subdivisión densa de bodyStations (~cada 6.5 cm en X) para que los arcos de rueda y la chapa queden 100% suaves sin pliegues
const denseBodyStations = [];
for (let i = 0; i < bodyStations.length - 1; i++) {
  const a = bodyStations[i];
  const b = bodyStations[i + 1];
  const sameTub = (a.openY != null) === (b.openY != null);
  const steps = sameTub
    ? Math.max(1, Math.round(Math.abs(a.x - b.x) / 0.065))
    : 1;
  for (let k = 0; k < steps; k++) {
    const t = k / steps;
    const lerp = (u, v) => u + (v - u) * t;
    const st = {
      x: lerp(a.x, b.x),
      yBot: lerp(a.yBot, b.yBot),
      ySill: lerp(a.ySill, b.ySill),
      yMid: lerp(a.yMid, b.yMid),
      yBelt: lerp(a.yBelt, b.yBelt),
      yTop: lerp(a.yTop, b.yTop),
      wBot: lerp(a.wBot, b.wBot),
      wMid: lerp(a.wMid, b.wMid),
      wBelt: lerp(a.wBelt, b.wBelt),
      wCrown: lerp(a.wCrown, b.wCrown),
    };
    if (a.openY != null && b.openY != null) {
      st.openY = lerp(a.openY, b.openY);
      st.openW = lerp(a.openW, b.openW);
    }
    denseBodyStations.push(st);
  }
}
denseBodyStations.push(bodyStations[bodyStations.length - 1]);

const bodyMain = new PrimBuilder();
bodyMain.addLoft(
  denseBodyStations.map((s) => makeBodyRing(s.x, s)),
  true,
  true,
);
  Object.assign(ctx, { wheelArchCutout, makeBodyRing, bodyStations, denseBodyStations, bodyMain });
}
