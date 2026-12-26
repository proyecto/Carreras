"use strict";
/**
 * atlas-factory-brands.js - Pintado procedural de paneles publicitarios de marcas en el atlas de props.
 * Responsabilidad Única (SRP):
 * - Renderizar los iconos vectoriales y tipografía de las vallas de patrocinadores en el canvas del atlas.
 * - Registrar las regiones UV de cada marca en el mapa del atlas.
 */

/**
 * Dibuja los mosaicos de marcas patrocinadoras y registra sus regiones UV en el atlas.
 * @param {CanvasRenderingContext2D | null} g Contexto 2D del canvas (o null en modo headless).
 * @param {any[]} brands Lista de definiciones de marcas [nombre, bg, fg, icono].
 * @param {any} brLay Configuración de layout de mosaicos de marcas.
 * @param {number} TAU Constante 2*PI.
 * @param {Function} textW Helper de medición de ancho tipográfico.
 * @param {Function} centered Helper de dibujo de texto centrado.
 * @param {Function} reg Función de registro de regiones UV del atlas.
 * @returns {void}
 */
function drawAtlasBrandTiles(g, brands, brLay, TAU, textW, centered, reg) {
      brands.forEach((b, i) => {
        const x = (i % 4) * brLay.tileW,
          y = brLay.tileH + Math.floor(i / 4) * brLay.tileH;
        if (g) {
          g.fillStyle = b[1];
          g.fillRect(x, y, brLay.tileW, brLay.tileH);
          g.fillStyle = b[2];
          g.strokeStyle = b[2];
          g.lineWidth = brLay.iconLineWidth || 7;
          const ic = b[3],
            ix = x + (brLay.iconXOffset || 62),
            iy = y + (brLay.iconYOffset || 64);
          if (ic === 0) {
            const ci = brLay.circleIcon || [36, 14];
            g.beginPath();
            g.arc(ix, iy, ci[0], 0, TAU);
            g.stroke();
            g.beginPath();
            g.arc(ix, iy, ci[1], 0, TAU);
            g.fill();
          } else if (ic === 1) {
            g.beginPath();
            g.moveTo(ix - 34, iy + 32);
            g.lineTo(ix + 4, iy - 36);
            g.lineTo(ix + 2, iy - 2);
            g.lineTo(ix + 34, iy - 32);
            g.lineTo(ix - 2, iy + 36);
            g.lineTo(ix, iy + 4);
            g.closePath();
            g.fill();
          } else if (ic === 2) {
            const el = brLay.ellipseIcon || [26, 38, 0.5];
            g.beginPath();
            g.ellipse(ix, iy, el[0], el[1], el[2], 0, TAU);
            g.fill();
            g.strokeStyle = b[1];
            g.lineWidth = 5;
            g.beginPath();
            g.moveTo(ix - 12, iy + 30);
            g.quadraticCurveTo(ix + 10, iy, ix + 8, iy - 34);
            g.stroke();
          } else if (ic === 3) {
            g.beginPath();
            g.moveTo(ix, iy - 40);
            g.lineTo(ix + 36, iy - 22);
            g.lineTo(ix + 30, iy + 18);
            g.lineTo(ix, iy + 40);
            g.lineTo(ix - 30, iy + 18);
            g.lineTo(ix - 36, iy - 22);
            g.closePath();
            g.stroke();
          } else if (ic === 4) {
            g.beginPath();
            g.moveTo(ix - 36, iy + 34);
            g.lineTo(ix, iy - 38);
            g.lineTo(ix + 36, iy + 34);
            g.closePath();
            g.fill();
          } else if (ic === 5) {
            g.lineWidth = 8;
            g.beginPath();
            g.moveTo(ix - 22, iy - 40);
            g.lineTo(ix - 22, iy + 40);
            g.moveTo(ix + 22, iy - 40);
            g.lineTo(ix + 22, iy + 40);
            for (let k = -2; k <= 2; k++) {
              g.moveTo(ix - 22, iy + k * 16);
              g.lineTo(ix + 22, iy + k * 16);
            }
            g.stroke();
          } else {
            for (let k = 0; k < 5; k++) {
              g.beginPath();
              g.moveTo(ix - 40 + k * 18, iy + 38);
              g.lineTo(ix - 22 + k * 18, iy - 38);
              g.lineTo(ix - 12 + k * 18, iy - 38);
              g.lineTo(ix - 30 + k * 18, iy + 38);
              g.closePath();
              g.fill();
            }
          }
          const th = Math.min(
            brLay.maxFontSize,
            brLay.maxTextW / textW(b[0], 1),
          );
          centered(
            b[0],
            x + brLay.textXOffset,
            y,
            brLay.textW,
            brLay.tileH,
            th,
            b[2],
            brLay.weight,
            brLay.skew,
          );
        }
        reg("b" + i, x, y, brLay.tileW, brLay.tileH);
        if (b[0].startsWith("HEINEKEN"))
          reg("heineken", x, y, brLay.tileW, brLay.tileH);
      });
}
