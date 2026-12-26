"use strict";
/**
 * caravan-atlas.js - Generador y caché de atlas WebGPU para autocaravanas del camping.
 * Responsabilidad Única (SRP):
 * - Cargar la fotografía lateral de autocaravana y recortar automáticamente márgenes blancos.
 * - Componer en canvas el atlas completo (lateral, frontal, trasera y techo) con mipmaps GPU.
 * - Exponer la textura cargada de forma perezosa para el lote de autocaravanas.
 */

let _caravanAtlasTex = null;
let _caravanAtlasLoading = false;

/**
 * Devuelve la textura WebGPU del atlas de autocaravanas si ya está cargada.
 * @returns {GPUTexture | null} Textura GPU del atlas o null si sigue cargando.
 */
function getCaravanAtlasTex() {
  return _caravanAtlasTex;
}

/**
 * Carga y construye de forma asíncrona el atlas 1024x512 de autocaravanas en GPU.
 * @returns {void}
 */
function loadCaravanAtlas() {
  if (_caravanAtlasTex || _caravanAtlasLoading) return;
  if (
    typeof fetch !== "function" ||
    typeof document === "undefined" ||
    typeof G === "undefined" ||
    !G ||
    !G.dev
  ) {
    return;
  }
  _caravanAtlasLoading = true;
  const ver =
    typeof window !== "undefined" && window.CACHE_VERSION
      ? "?v=" + encodeURIComponent(window.CACHE_VERSION)
      : "";
  fetch("models/paddock/caravan_side.jpg" + ver)
    .then((r) => (r.ok ? r.blob() : null))
    .then((blob) =>
      blob && typeof createImageBitmap === "function" ? createImageBitmap(blob) : null,
    )
    .then((bmp) => {
      if (!bmp) return;
      const sw = bmp.width,
        sh = bmp.height;
      const tmp = document.createElement("canvas");
      tmp.width = sw;
      tmp.height = sh;
      const tctx = tmp.getContext("2d");
      tctx.drawImage(bmp, 0, 0);
      if (bmp.close) bmp.close();

      // Recortar automáticamente el margen blanco puro alrededor de la autocaravana
      const img = tctx.getImageData(0, 0, sw, sh).data;
      let minX = sw,
        maxX = 0,
        minY = sh,
        maxY = 0;
      for (let y = 0; y < sh; y += 2) {
        const row = y * sw;
        for (let x = 0; x < sw; x += 2) {
          const i = (row + x) * 4;
          if (img[i] < 244 || img[i + 1] < 244 || img[i + 2] < 244) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }
      if (maxX <= minX || maxY <= minY) {
        minX = 0;
        minY = 0;
        maxX = sw - 1;
        maxY = sh - 1;
      }

      const W = 1024,
        H = 512;
      const cv = document.createElement("canvas");
      cv.width = W;
      cv.height = H;
      const g = cv.getContext("2d");

      // Fondo blanco limpio
      g.fillStyle = "#eef0f2";
      g.fillRect(0, 0, W, H);

      // 1. Mitad superior (v: 0..0.52): lateral fotorrealista recortado a sangre
      const sideH = 266;
      g.drawImage(tmp, minX, minY, maxX - minX + 1, maxY - minY + 1, 0, 0, W, sideH);

      // 2. Mitad inferior izquierda (u: 0..0.34, v: 0.52..1.0): Frontal de autocaravana
      const yB = sideH,
        hB = H - sideH;
      const wF = 348;
      g.fillStyle = "#f1f3f5";
      g.fillRect(0, yB, wF, hB);
      g.fillStyle = "#182230";
      g.fillRect(26, yB + 42, wF - 52, 84);
      g.fillStyle = "rgba(180,210,240,0.22)";
      g.fillRect(34, yB + 48, wF - 68, 22);
      g.fillStyle = "#22262c";
      g.fillRect(88, yB + 150, wF - 176, 36);
      g.fillStyle = "#dce6f2";
      g.fillRect(24, yB + 148, 52, 26);
      g.fillRect(wF - 76, yB + 148, 52, 26);
      g.fillStyle = "#3a3f47";
      g.fillRect(0, yB + 196, wF, hB - 196);

      // 3. Mitad inferior centro (u: 0.34..0.68, v: 0.52..1.0): Trasera de autocaravana
      const xR = 348,
        wR = 348;
      g.fillStyle = "#eff1f3";
      g.fillRect(xR, yB, wR, hB);
      g.fillStyle = "#2b3b54";
      g.fillRect(xR, yB + 74, wR, 18);
      g.fillStyle = "#4b525c";
      g.fillRect(xR, yB + 92, wR, 12);
      g.fillStyle = "#1b2430";
      g.fillRect(xR + 74, yB + 32, wR - 148, 52);
      g.strokeStyle = "#8a929c";
      g.lineWidth = 4;
      g.strokeRect(xR + 76, yB + 114, wR - 152, 62);
      g.fillStyle = "#ffffff";
      g.fillRect(xR + 132, yB + 202, 84, 20);
      g.fillStyle = "#3a3f47";
      g.fillRect(xR, yB + 192, wR, hB - 192);
      g.fillStyle = "#c81e1e";
      g.fillRect(xR + 16, yB + 168, 42, 42);
      g.fillRect(xR + wR - 58, yB + 168, 42, 42);

      // 4. Mitad inferior derecha (u: 0.68..1.0, v: 0.52..1.0): Techo con claraboyas y placa solar
      const xT = 696,
        wT = W - xT;
      g.fillStyle = "#eaedf0";
      g.fillRect(xT, yB, wT, hB);
      g.fillStyle = "#cfd5dc";
      g.fillRect(xT + 38, yB + 32, 92, 68);
      g.fillStyle = "#1b2c4a";
      g.fillRect(xT + 158, yB + 36, 126, 84);
      g.strokeStyle = "#94a3b8";
      g.lineWidth = 2;
      g.strokeRect(xT + 158, yB + 36, 126, 84);
      g.fillStyle = "#d8dee6";
      g.fillRect(xT + 68, yB + 136, 78, 72);

      const data = g.getImageData(0, 0, W, H).data;
      const mips = typeof mipCount === "function" ? mipCount(W, H) : 1;
      const tex =
        typeof mkTex === "function"
          ? mkTex(W, H, "rgba8unorm-srgb", TU.RT | TU.TB | TU.CD, {
              mipLevelCount: mips,
            })
          : G.dev.createTexture({
              size: [W, H, 1],
              format: "rgba8unorm-srgb",
              usage:
                GPUTextureUsage.TEXTURE_BINDING |
                GPUTextureUsage.COPY_DST |
                GPUTextureUsage.RENDER_ATTACHMENT,
            });
      G.dev.queue.writeTexture(
        { texture: tex },
        data,
        { bytesPerRow: W * 4, rowsPerImage: H },
        [W, H, 1],
      );
      if (mips > 1 && typeof genMips === "function") genMips(tex, "rgba8unorm-srgb");
      _caravanAtlasTex = tex;
    })
    .catch((e) => {
      globalThis.Logger?.warn("[camping] Error cargando caravan_side.jpg:", e);
    });
}
