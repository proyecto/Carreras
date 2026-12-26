"use strict";
/**
 * atlas-sprites-head.js - Dibujado procedural de cabeza, rostro, cabello y accesorios de sprites.
 * Responsabilidad Única (SRP):
 * - Renderizar cráneo, orejas, rasgos faciales, peinados, gorras y gafas de sol en canvas 2D.
 */

/**
 * Dibuja la cabeza, rasgos faciales, cabello y accesorios de una figura humana en el atlas.
 * @param {CanvasRenderingContext2D} g Contexto 2D del canvas de destino.
 * @param {any} p Parámetros geométricos y helpers de color/azar de la figura.
 * @returns {void}
 */
function drawPersonHead(g, p) {
  const { hx, hy, rx, ry, u, look, fem, kind, rnd, TAU, PI, C, CA, grad, _asV } = p;
  // orelhas, crânio oval com queixo mais estreito
  g.fillStyle = C(185, 0);
  for (const sd of [-1, 1]) {
    g.beginPath();
    g.ellipse(
      hx + sd * rx * 0.98 - look * 2,
      hy + ry * 0.08,
      rx * 0.16,
      ry * 0.2,
      0,
      0,
      TAU,
    );
    g.fill();
  }
  const hg = g.createRadialGradient(
    hx - rx * 0.3 + look * 3,
    hy - ry * 0.35,
    1,
    hx,
    hy,
    ry * 1.25,
  );
  hg.addColorStop(0, C(246, 0));
  hg.addColorStop(0.65, C(205, 0));
  hg.addColorStop(1, C(150, 0));
  const skull = () => {
    g.beginPath();
    g.moveTo(hx, hy - ry);
    g.bezierCurveTo(
      hx + rx * 1.1,
      hy - ry,
      hx + rx * 1.12,
      hy + ry * 0.1,
      hx + rx * 0.82,
      hy + ry * 0.55,
    );
    g.bezierCurveTo(
      hx + rx * 0.55,
      hy + ry * 1.0,
      hx - rx * 0.55,
      hy + ry * 1.0,
      hx - rx * 0.82,
      hy + ry * 0.55,
    );
    g.bezierCurveTo(
      hx - rx * 1.12,
      hy + ry * 0.1,
      hx - rx * 1.1,
      hy - ry,
      hx,
      hy - ry,
    );
    g.closePath();
  };
  g.fillStyle = hg;
  skull();
  g.fill();

  // rosto sugerido
  const fxo = look * rx * 0.3,
    ey0 = hy - ry * 0.02;
  g.save();
  skull();
  g.clip();
  g.fillStyle = CA(120, 0, 0.42);
  for (const sd of [-1, 1]) {
    g.beginPath();
    g.ellipse(hx + fxo + sd * rx * 0.42, ey0, rx * 0.26, ry * 0.11, 0, 0, TAU);
    g.fill();
  }
  g.fillStyle = CA(40, 0, 0.75);
  for (const sd of [-1, 1]) {
    g.beginPath();
    g.ellipse(
      hx + fxo + sd * rx * 0.42,
      ey0 + 0.5,
      rx * 0.13,
      ry * 0.05,
      0,
      0,
      TAU,
    );
    g.fill();
  }
  g.strokeStyle = CA(70, 0, 0.6);
  g.lineWidth = 1.5;
  for (const sd of [-1, 1]) {
    g.beginPath();
    g.moveTo(hx + fxo + sd * rx * 0.2, ey0 - ry * 0.16);
    g.lineTo(hx + fxo + sd * rx * 0.66, ey0 - ry * 0.18);
    g.stroke();
  }
  g.strokeStyle = CA(120, 0, 0.5);
  g.lineWidth = 1.6;
  g.beginPath();
  g.moveTo(hx + fxo * 1.3 + rx * 0.06, ey0 + ry * 0.05);
  g.lineTo(hx + fxo * 1.5 + rx * 0.1, ey0 + ry * 0.36);
  g.lineTo(hx + fxo * 1.3 - rx * 0.06, ey0 + ry * 0.38);
  g.stroke();
  g.strokeStyle = CA(105, 0, 0.6);
  g.lineWidth = 1.7;
  g.beginPath();
  g.moveTo(hx + fxo - rx * 0.26, hy + ry * 0.6);
  g.quadraticCurveTo(
    hx + fxo,
    hy + ry * (0.62 + rnd() * 0.08),
    hx + fxo + rx * 0.26,
    hy + ry * 0.6,
  );
  g.stroke();
  {
    const q = g.createLinearGradient(hx - rx, 0, hx + rx, 0);
    q.addColorStop(0, CA(90, 0, look > 0 ? 0.05 : 0.38));
    q.addColorStop(0.5, CA(90, 0, 0));
    q.addColorStop(1, CA(90, 0, look > 0 ? 0.38 : 0.05));
    g.fillStyle = q;
    g.fillRect(hx - rx * 1.2, hy - ry, rx * 2.4, ry * 2);
  }
  if (!fem && rnd() < _asV("personSprite.beardProb", 0.3)) {
    g.fillStyle = CA(70, 2, 0.5);
    g.beginPath();
    g.ellipse(hx + fxo, hy + ry * 0.72, rx * 0.62, ry * 0.3, 0, 0, PI);
    g.fill();
  }
  g.restore();

  // ---- pelo / gorra / sombrero ----
  const hs = rnd();
  const hairTop = (lowY) => {
    g.beginPath();
    g.moveTo(hx - rx * 1.08, lowY);
    g.bezierCurveTo(
      hx - rx * 1.25,
      hy - ry * 1.0,
      hx - rx * 0.6,
      hy - ry * 1.22,
      hx,
      hy - ry * 1.18,
    );
    g.bezierCurveTo(
      hx + rx * 0.6,
      hy - ry * 1.22,
      hx + rx * 1.25,
      hy - ry * 1.0,
      hx + rx * 1.08,
      lowY,
    );
  };
  const fr = hy - ry * (0.48 + rnd() * 0.2);
  if (fem && hs < _asV("personSprite.femLongHairMax", 0.7)) {
    const len = hs < 0.45 ? sy + u * (0.2 + rnd() * 0.5) : hy + ry * 0.7;
    g.fillStyle = grad(0, hy - ry, 0, len, 215, 110, 2);
    hairTop(hy);
    g.bezierCurveTo(
      hx + rx * 1.35,
      hy + ry,
      hx + rx * 1.2,
      len,
      hx + rx * 0.75,
      len,
    );
    g.lineTo(hx + rx * 0.72, hy + ry * 0.2);
    g.bezierCurveTo(
      hx + rx * 0.7,
      fr,
      hx - rx * 0.3 + fxo,
      fr - 4,
      hx - rx * 0.72,
      hy + ry * 0.2,
    );
    g.lineTo(hx - rx * 0.75, len);
    g.bezierCurveTo(
      hx - rx * 1.2,
      len,
      hx - rx * 1.35,
      hy + ry,
      hx - rx * 1.08,
      hy,
    );
    g.closePath();
    g.fill();
  } else if (hs < _asV("personSprite.shortHairMax", 0.62)) {
    g.fillStyle = grad(0, hy - ry * 1.2, 0, hy, 205, 120, 2);
    const sideY = hy + ry * (rnd() * 0.25 - 0.05);
    hairTop(sideY);
    g.bezierCurveTo(
      hx + rx * 0.9,
      hy - ry * 0.3,
      hx + rx * 0.5 + fxo,
      fr,
      hx + fxo,
      fr + 2,
    );
    g.bezierCurveTo(
      hx - rx * 0.5 + fxo,
      fr - 2,
      hx - rx * 0.9,
      hy - ry * 0.3,
      hx - rx * 1.08,
      sideY,
    );
    g.closePath();
    g.fill();
  } else if (hs < _asV("personSprite.capMax", 0.84)) {
    const m = rnd() < 0.5 ? 1 : 2;
    g.fillStyle = grad(0, hy - ry * 1.2, 0, hy - ry * 0.3, 235, 150, m);
    hairTop(hy - ry * 0.38);
    g.closePath();
    g.fill();
    g.fillStyle = C(120, m);
    g.beginPath();
    g.ellipse(hx + fxo * 2.5, hy - ry * 0.36, rx * 1.25, ry * 0.13, 0, 0, TAU);
    g.fill();
    g.fillStyle = CA(70, 0, 0.45);
    g.beginPath();
    g.ellipse(hx + fxo, hy - ry * 0.2, rx * 0.9, ry * 0.14, 0, 0, TAU);
    g.fill();
  } else if (hs < _asV("personSprite.hatMax", 0.92)) {
    g.fillStyle = grad(0, hy - ry * 1.3, 0, hy - ry * 0.4, 240, 170, 1);
    g.beginPath();
    g.ellipse(hx, hy - ry * 0.5, rx * 1.9, ry * 0.2, 0, 0, TAU);
    g.fill();
    hairTop(hy - ry * 0.5);
    g.closePath();
    g.fill();
    g.fillStyle = CA(70, 0, 0.5);
    g.beginPath();
    g.ellipse(hx + fxo, hy - ry * 0.28, rx * 0.95, ry * 0.17, 0, 0, TAU);
    g.fill();
  } else {
    g.fillStyle = CA(120, 2, 0.5);
    hairTop(hy - ry * 0.55);
    g.closePath();
    g.fill();
  }
  if (rnd() < _asV("personSprite.sunglassesProb", 0.18)) {
    g.strokeStyle = C(30, 2);
    g.lineWidth = 2.6;
    g.beginPath();
    for (const sd of [-1, 1]) {
      g.moveTo(hx + fxo + sd * rx * 0.2, ey0);
      g.lineTo(hx + fxo + sd * rx * 0.68, ey0);
    }
    g.stroke();
    g.lineWidth = 1.2;
    g.beginPath();
    g.moveTo(hx + fxo - rx * 0.2, ey0);
    g.lineTo(hx + fxo + rx * 0.2, ey0);
    g.stroke();
  }
}
