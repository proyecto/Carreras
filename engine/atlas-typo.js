"use strict";
// Tipografía vectorial y sprites procedurales de público/comisarios
const _PI = Math.PI;
const _TAU = Math.PI * 2;
const ATLAS_SPRITES_CFG =
  (typeof window !== "undefined" && window.__CFG_ENGINE_ATLAS_SPRITES) ||
  (typeof require === "function"
    ? (() => {
        try {
          return require("../config/engine/atlas-sprites.json");
        } catch {
          return {};
        }
      })()
    : {});
const _typoCfg = ATLAS_SPRITES_CFG.typography || {};
const GLY = _typoCfg.GLY || {
  A: "M0,0L2,6L4,0M.8,2L3.2,2",
  B: "M0,0L0,6L2.2,6C4.2,6 4.2,3.2 2.2,3.2L0,3.2M2.2,3.2C4.7,3.2 4.7,0 2.2,0L0,0",
  C: "M4,4.6C3.4,6.4 0,6.6 0,3C0,-.6 3.4,-.4 4,1.4",
  D: "M0,0L0,6L1.6,6C5,6 5,0 1.6,0L0,0",
  E: "M4,6L0,6L0,0L4,0M0,3.1L3.2,3.1",
  F: "M4,6L0,6L0,0M0,3.1L3.2,3.1",
  G: "M4,4.6C3.4,6.4 0,6.6 0,3C0,-.6 3.6,-.5 4,1.2L4,2.8L2.2,2.8",
  H: "M0,0L0,6M4,0L4,6M0,3.1L4,3.1",
  I: "M1.1,0L1.1,6M0,0L2.2,0M0,6L2.2,6",
  J: "M3.6,6L3.6,1.8C3.6,-.6 .2,-.6 .2,1.6",
  K: "M0,0L0,6M4,6L0,2.4M1.5,3.7L4,0",
  L: "M0,6L0,0L3.8,0",
  M: "M0,0L0,6L2.35,2.2L4.7,6L4.7,0",
  N: "M0,0L0,6L4,0L4,6",
  O: "M2,6C-.7,6 -.7,0 2,0C4.7,0 4.7,6 2,6Z",
  P: "M0,0L0,6L2.2,6C4.6,6 4.6,2.8 2.2,2.8L0,2.8",
  Q: "M2,6C-.7,6 -.7,0 2,0C4.7,0 4.7,6 2,6ZM2.6,1.4L4.2,-.4",
  R: "M0,0L0,6L2.2,6C4.6,6 4.6,2.8 2.2,2.8L0,2.8M2.2,2.8L4,0",
  S: "M3.8,4.8C3.4,6.4 .2,6.5 .2,4.5C.2,2.6 3.9,3.5 3.9,1.5C3.9,-.6 .4,-.4 0,1.3",
  T: "M0,6L4,6M2,6L2,0",
  U: "M0,6L0,2C0,-.7 4,-.7 4,2L4,6",
  V: "M0,6L2,0L4,6",
  W: "M0,6L1.25,0L2.5,4.2L3.75,0L5,6",
  X: "M0,0L4,6M0,6L4,0",
  Y: "M0,6L2,3L4,6M2,3L2,0",
  Z: "M0,6L4,6L0,0L4,0",
  0: "M2,6C-.4,6 -.4,0 2,0C4.4,0 4.4,6 2,6Z",
  1: "M.1,4.6L1.5,6L1.5,0M.1,0L2.9,0",
  2: "M.2,4.6C.4,6.6 3.9,6.5 3.9,4.4C3.9,2.8 .2,1.6 .1,0L4,0",
  3: "M.2,5C.8,6.5 3.8,6.5 3.8,4.6C3.8,3.3 2.6,3.2 1.6,3.2C2.8,3.2 4,3 4,1.6C4,-.5 .6,-.5 0,1.2",
  4: "M3,0L3,6L0,1.8L4.2,1.8",
  5: "M3.8,6L.5,6L.3,3.4C1.6,4.2 4,3.9 4,1.8C4,-.5 .6,-.5 0,1.1",
  6: "M3.6,5.4C2.6,6.6 .1,6.2 .1,2.8C.1,-.7 4,-.6 4,1.9C4,4.2 .6,4.2 .1,2.4",
  7: "M0,6L4,6L1.4,0",
  8: "M2,3.2C-.2,3.2 -.2,6 2,6C4.2,6 4.2,3.2 2,3.2C-.6,3.2 -.6,0 2,0C4.6,0 4.6,3.2 2,3.2Z",
  9: "M.4,.6C1.4,-.6 3.9,-.2 3.9,3.2C3.9,6.7 0,6.6 0,4.1C0,1.8 3.4,1.8 3.9,3.6",
  "-": "M.2,2.8L2.6,2.8",
  ".": "M.55,.05L.65,.05",
};

// Fuente proporcional con interletraje
const GWID = _typoCfg.GWID || {
  I: 2.2,
  1: 3.0,
  " ": 1.9,
  "-": 2.8,
  ".": 1.2,
  J: 3.7,
  L: 3.8,
  M: 4.7,
  W: 5.0,
  E: 3.9,
  F: 3.8,
  T: 4.0,
  C: 4.0,
  S: 3.95,
};
const _defW = _typoCfg.defaultWidth ? _typoCfg.defaultWidth.value : 4.1;
const _kern = _typoCfg.kerning ? _typoCfg.kerning.value : 1.05;

const gAdv = (ch) => (GWID[ch] === undefined ? _defW : GWID[ch]) + _kern;

function textW(txt, h) {
  let w = 0;
  for (const ch of txt) w += gAdv(ch);
  return ((w - _kern) * h) / 6;
}

function strokeText(g, txt, x, y, h, color, weight, skew) {
  const u = h / 6;
  g.save();
  g.translate(x, y + h);
  if (skew) g.transform(1, 0, -skew, 1, 0, 0);
  g.strokeStyle = color;
  g.lineWidth = u * (weight || 1.0);
  g.lineCap = "round";
  g.lineJoin = "round";
  let cx = 0;
  for (const ch of txt) {
    const gl = GLY[ch];
    if (gl) {
      g.beginPath();
      for (const m of gl.matchAll(/([MLCZ])([^MLCZ]*)/g)) {
        const n = m[2]
          .trim()
          .split(/[ ,]+/)
          .filter((t) => t.length)
          .map(Number);
        const X = (k) => cx + n[k] * u;
        const Y = (k) => -n[k] * u;
        if (m[1] === "M") g.moveTo(X(0), Y(1));
        else if (m[1] === "L") g.lineTo(X(0), Y(1));
        else if (m[1] === "C")
          g.bezierCurveTo(X(0), Y(1), X(2), Y(3), X(4), Y(5));
        else g.closePath();
      }
      g.stroke();
    }
    cx += u * gAdv(ch);
  }
  g.restore();
}

/**
 * Figuras humanas en el atlas para público y comisarios
 * Canales: sombreado (R), máscara de vestimenta (G) y calzado/cabello (B)
 * kind 0 = sentada (160x224), kind 1 = en pie (104x288). Coordenadas lógicas; canvas en escala 2x.
 */
