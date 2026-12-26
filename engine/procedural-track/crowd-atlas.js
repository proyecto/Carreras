"use strict";
/**
 * crowd-atlas.js - Carga y limpieza chroma-key de atlas fotográficos de público y personal.
 * Responsabilidad Única (SRP):
 * - Descargar hojas de sprites fotográficos (público, comisarios, mecánicos).
 * - Eliminar fondo blanco/gris por chroma-key con suavizado de bordes y generar textura WebGPU con mipmaps.
 */

/**
 * Carga un atlas fotográfico con chroma-key y genera su textura WebGPU.
 * @param {string} url Ruta relativa de la imagen del atlas.
 * @param {number} cols Número de columnas del atlas.
 * @param {number} rows Número de filas del atlas.
 * @param {number} cellW Ancho en píxeles de cada celda.
 * @param {number} cellH Alto en píxeles de cada celda.
 * @param {Function} onReady Callback que recibe la GPUTexture resultante.
 * @returns {void}
 */
let _photoCrewTex = null;
let _photoCrewLoading = false;
let _photoFansTex = null;
let _photoFansLoading = false;

function _loadChromaAtlas(url, cols, rows, cellW, cellH, onReady) {
  if (typeof cellH === "function") {
    onReady = cellH;
    cellH = cellW;
    cellW = rows;
    rows = 1;
  }
  rows = Math.max(1, rows | 0);
  if (
    typeof fetch !== "function" ||
    typeof document === "undefined" ||
    typeof G === "undefined" ||
    !G ||
    !G.dev
  ) {
    return;
  }
  const ver =
    typeof window !== "undefined" && window.CACHE_VERSION
      ? "?v=" + encodeURIComponent(window.CACHE_VERSION)
      : "";
  fetch(url + ver)
    .then((r) => (r.ok ? r.blob() : null))
    .then((blob) =>
      blob && typeof createImageBitmap === "function" ? createImageBitmap(blob) : null,
    )
    .then((bmp) => {
      if (!bmp) return;
      const srcW = bmp.width,
        srcH = bmp.height;
      const tmp = document.createElement("canvas");
      tmp.width = srcW;
      tmp.height = srcH;
      const tctx = tmp.getContext("2d");
      tctx.drawImage(bmp, 0, 0);
      if (bmp.close) bmp.close();
      const img = tctx.getImageData(0, 0, srcW, srcH);
      const d = img.data;
      // Chroma-key verde (#00FF00) + supresión de halo verde (despill)
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i],
          g = d[i + 1],
          b = d[i + 2];
        const rb = r > b ? r : b;
        const gx = g - rb;
        if (gx > 42 && g > 105) {
          d[i + 3] = 0;
        } else if (gx > 12 && g > 85) {
          const a = Math.max(0, Math.min(255, Math.round(255 * (1 - (gx - 12) / 30))));
          d[i + 1] = Math.min(g, rb + 5);
          d[i + 3] = a;
        } else if (g > rb + 8) {
          d[i + 1] = Math.min(g, rb + 8);
        }
      }
      tctx.putImageData(img, 0, 0);

      const outW = cellW * cols,
        outH = cellH * rows;
      const out = document.createElement("canvas");
      out.width = outW;
      out.height = outH;
      const octx = out.getContext("2d");
      const colW = Math.floor(srcW / cols);
      const rowH = Math.floor(srcH / rows);
      for (let r = 0; r < rows; r++) {
        const y0 = r * rowH;
        for (let c = 0; c < cols; c++) {
          const x0 = c * colW;
          let minX = colW,
            maxX = 0,
            minY = rowH,
            maxY = 0;
          for (let y = 0; y < rowH; y++) {
            const rowOff = (y0 + y) * srcW;
            for (let x = 0; x < colW; x++) {
              if (d[(rowOff + x0 + x) * 4 + 3] > 32) {
                if (x < minX) minX = x;
                if (x > maxX) maxX = x;
                if (y < minY) minY = y;
                if (y > maxY) maxY = y;
              }
            }
          }
          if (maxX <= minX || maxY <= minY) continue;
          const fw = maxX - minX + 1,
            fh = maxY - minY + 1;
          const sc = Math.min((cellW - 10) / fw, (cellH - 10) / fh);
          const nw = Math.max(1, Math.round(fw * sc));
          const nh = Math.max(1, Math.round(fh * sc));
          const dx = c * cellW + Math.floor((cellW - nw) / 2);
          const dy = r * cellH + (cellH - nh - 2);
          octx.drawImage(tmp, x0 + minX, y0 + minY, fw, fh, dx, dy, nw, nh);
        }
      }

      const finalData = octx.getImageData(0, 0, outW, outH).data;
      const mips = typeof mipCount === "function" ? mipCount(outW, outH) : 1;
      const tex =
        typeof mkTex === "function"
          ? mkTex(outW, outH, "rgba8unorm-srgb", TU.RT | TU.TB | TU.CD, {
              mipLevelCount: mips,
            })
          : G.dev.createTexture({
              size: [outW, outH, 1],
              format: "rgba8unorm-srgb",
              usage:
                GPUTextureUsage.TEXTURE_BINDING |
                GPUTextureUsage.COPY_DST |
                GPUTextureUsage.RENDER_ATTACHMENT,
            });
      G.dev.queue.writeTexture(
        { texture: tex },
        finalData,
        { bytesPerRow: outW * 4, rowsPerImage: outH },
        [outW, outH, 1],
      );
      if (mips > 1 && typeof genMips === "function") genMips(tex, "rgba8unorm-srgb");
      onReady(tex);
    })
    .catch((e) => {
      globalThis.Logger?.warn("[crowd] Error cargando atlas fotorrealista:", url, e);
    });
}
