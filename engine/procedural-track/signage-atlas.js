"use strict";
/**
 * signage-atlas.js - Generación procedural en canvas y caché GPU de atlas de señalización.
 * Responsabilidad Única (SRP):
 * - Pintar texturas de arcos/puentes, vallas publicitarias, señalización de pit lane y paneles LED.
 * - Subir los canvas generados como texturas WebGPU sRGB con mipmaps y cachearlas por clave.
 */

const _signageTexCache = {};

function _uploadSignageCanvas(key, cvs) {
  if (!cvs || typeof G === "undefined" || !G || !G.dev) return null;
  try {
    const w = cvs.width;
    const h = cvs.height;
    const mips = typeof mipCount === "function" ? mipCount(w, h) : 1;
    const tex =
      typeof mkTex === "function"
        ? mkTex(w, h, "rgba8unorm-srgb", TU.RT | TU.TB | TU.CD, {
            mipLevelCount: mips,
          })
        : G.dev.createTexture({
            size: [w, h, 1],
            format: "rgba8unorm-srgb",
            usage:
              GPUTextureUsage.TEXTURE_BINDING |
              GPUTextureUsage.COPY_DST |
              GPUTextureUsage.RENDER_ATTACHMENT,
          });
    G.dev.queue.copyExternalImageToTexture({ source: cvs }, { texture: tex }, [w, h]);
    if (mips > 1 && typeof genMips === "function") genMips(tex, "rgba8unorm-srgb");
    _signageTexCache[key] = tex;
    return tex;
  } catch (e) {
    globalThis.Logger?.warn(`[signage-textured] Error creando textura ${key}:`, e);
    return null;
  }
}

function _drawBelgianFlag(g, x, y, w, h) {
  const bw = w / 3;
  g.fillStyle = "#111316";
  g.fillRect(x, y, bw, h);
  g.fillStyle = "#f2c300";
  g.fillRect(x + bw, y, bw, h);
  g.fillStyle = "#d91e26";
  g.fillRect(x + bw * 2, y, bw, h);
}

function _drawCheckeredBar(g, x, y, w, h, sq) {
  const cols = Math.ceil(w / sq);
  const rows = Math.ceil(h / sq);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      g.fillStyle = (r + c) % 2 === 0 ? "#f2f4f7" : "#15181d";
      g.fillRect(x + c * sq, y + r * sq, Math.min(sq, w - c * sq), Math.min(sq, h - r * sq));
    }
  }
}

function _getProcTrackCfg() {
  return (
    (typeof window !== "undefined" &&
      window.__CFG_ENGINE_PROCEDURAL_TRACK &&
      window.__CFG_ENGINE_PROCEDURAL_TRACK.proceduralTrack) ||
    {}
  );
}

function _getSignageTexture(key, customItems) {
  const cacheKey = customItems ? `${key}:${JSON.stringify(customItems).length}` : key;
  if (_signageTexCache[cacheKey]) return _signageTexCache[cacheKey];
  if (typeof document === "undefined") return null;

  const cvs = document.createElement("canvas");
  if (key === "gantry" || key === "billboard") {
    cvs.width = 1024;
    cvs.height = 512;
  } else if (key === "pit_signs") {
    cvs.width = 1024;
    cvs.height = 1024;
  } else {
    cvs.width = 512;
    cvs.height = 512;
  }
  const g = cvs.getContext("2d");
  if (!g) return null;
  const ptCfg = _getProcTrackCfg();
  const sigCfg = ptCfg.signage || {};

  if (key === "gantry") {
    // 4 bandas horizontales de 1024x128 desde JSON del circuito o config/engine/procedural-track.json
    const bands =
      Array.isArray(customItems) && customItems.length >= 4
        ? customItems
        : sigCfg.defaultGantryBands || [
            { bg: "#0d3d22", top: "#f2c300", bot: "#d41e24", title: "GT3 CHAMPIONSHIP", sub: "SECTOR 1", flag: false },
            { bg: "#10284e", top: "#28a9e0", bot: "#f2c300", title: "SECTOR 2", sub: "ENDURANCE GT3", flag: false },
            { bg: "#1b1f26", top: "#d41e24", bot: "#f2f4f7", title: "MOTORSPORT", sub: "GT3 SERIES", check: true },
            { bg: "#7a1216", top: "#f2c300", bot: "#14171c", title: "SECTOR 3", sub: "FINAL SECTOR", check: true },
          ];
    for (let i = 0; i < 4; i++) {
      const b = bands[i];
      const y0 = i * 128;
      g.fillStyle = b.bg;
      g.fillRect(0, y0, 1024, 128);
      // Borde superior e inferior de acento
      g.fillStyle = b.top;
      g.fillRect(0, y0, 1024, 14);
      g.fillStyle = b.bot;
      g.fillRect(0, y0 + 114, 1024, 14);
      // Detalles laterales
      if (b.flag) {
        _drawBelgianFlag(g, 28, y0 + 28, 78, 72);
        _drawBelgianFlag(g, 918, y0 + 28, 78, 72);
      } else if (b.check) {
        _drawCheckeredBar(g, 24, y0 + 24, 80, 80, 16);
        _drawCheckeredBar(g, 920, y0 + 24, 80, 80, 16);
      } else {
        g.fillStyle = "#28a9e0";
        g.fillRect(34, y0 + 30, 18, 68);
        g.fillRect(972, y0 + 30, 18, 68);
      }
      // Tipografía principal y subtítulo
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillStyle = "#ffffff";
      g.font = "900 54px 'Arial Black', Impact, sans-serif";
      g.fillText(b.title, 512, y0 + 54);
      g.fillStyle = "#f2d24b";
      g.font = "700 22px Arial, Helvetica, sans-serif";
      g.fillText(b.sub, 512, y0 + 96);
    }
  } else if (key === "billboard") {
    // 4 bandas horizontales de 1024x128 desde JSON del circuito o config/engine/procedural-track.json
    const boards =
      Array.isArray(customItems) && customItems.length >= 4
        ? customItems
        : sigCfg.defaultBillboardBoards || [
            { bg: "#0e4225", acc: "#f2c300", main: "GT3 WORLD SERIES", sub: "ENDURANCE CHAMPIONSHIP", style: "check" },
            { bg: "#b5181e", acc: "#ffffff", main: "MOTORSPORT RACING", sub: "OFFICIAL CIRCUIT", style: "check" },
            { bg: "#14161a", acc: "#f5c800", main: "PIRELLO  P ZERO", sub: "OFFICIAL TYRE SUPPLIER", style: "stripe" },
            { bg: "#123060", acc: "#e62429", main: "ENDURANCE GP", sub: "INTERNATIONAL CIRCUIT", style: "check" },
          ];
    for (let i = 0; i < 4; i++) {
      const b = boards[i];
      const y0 = i * 128;
      g.fillStyle = b.bg;
      g.fillRect(0, y0, 1024, 128);
      g.fillStyle = b.acc;
      g.fillRect(0, y0, 1024, 12);
      g.fillRect(0, y0 + 118, 1024, 10);
      if (b.style === "flag") {
        _drawBelgianFlag(g, 24, y0 + 26, 66, 76);
        _drawBelgianFlag(g, 934, y0 + 26, 66, 76);
      } else if (b.style === "check") {
        _drawCheckeredBar(g, 20, y0 + 22, 64, 84, 16);
        _drawCheckeredBar(g, 940, y0 + 22, 64, 84, 16);
      } else {
        g.fillStyle = "#f5c800";
        g.fillRect(28, y0 + 24, 24, 80);
        g.fillRect(972, y0 + 24, 24, 80);
      }
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillStyle = b.style === "stripe" ? "#f5c800" : "#ffffff";
      g.font = "900 56px 'Arial Black', Impact, sans-serif";
      g.fillText(b.main, 512, y0 + 54);
      g.fillStyle = "#e2e6ec";
      g.font = "700 22px Arial, Helvetica, sans-serif";
      g.fillText(b.sub, 512, y0 + 96);
    }
  } else if (key === "pit_signs") {
    // Atlas 1024x1024 de alta nitidez con proporciones exactas 1:1 (cero deformación):
    // 1) Franja superior (0..1024, 0..320) -> Pórtico ancho PIT IN
    g.fillStyle = "#0b3672";
    g.fillRect(0, 0, 1024, 320);
    for (let x = 0; x < 1024; x += 64) {
      g.fillStyle = (x / 64) % 2 === 0 ? "#f2c300" : "#14171c";
      g.fillRect(x, 0, 64, 34);
      g.fillRect(x, 286, 64, 34);
    }
    g.fillStyle = "#ffffff";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.font = "900 136px system-ui, -apple-system, 'Arial Black', sans-serif";
    g.fillText("PIT IN  ▼", 512, 162);

    // 2) Panel inferior izquierdo (0..512, 320..1024 -> 512x704, proporción exacta 1 : 1.375) -> PIT LIMIT 70
    g.fillStyle = "#141820";
    g.fillRect(0, 320, 512, 704);
    g.fillStyle = "#f4f6f9";
    g.fillRect(16, 336, 480, 672);
    // Disco circular reglamentario FIA 100% redondo y grande
    const cxL = 256, cyL = 576;
    g.beginPath();
    g.arc(cxL, cyL, 206, 0, Math.PI * 2);
    g.fillStyle = "#dc1f26";
    g.fill();
    g.beginPath();
    g.arc(cxL, cyL, 152, 0, Math.PI * 2);
    g.fillStyle = "#ffffff";
    g.fill();
    g.fillStyle = "#101318";
    g.font = "900 182px system-ui, -apple-system, 'Arial Black', sans-serif";
    g.fillText("70", cxL, cyL + 8);
    // Faldón inferior oscuro de alto contraste: PIT LIMIT · KM/H
    g.fillStyle = "#12161e";
    g.fillRect(16, 818, 480, 190);
    g.fillStyle = "#facc15";
    g.fillRect(16, 818, 480, 14);
    g.fillStyle = "#ffffff";
    g.font = "900 72px system-ui, -apple-system, 'Arial Black', sans-serif";
    g.fillText("PIT LIMIT", cxL, 888);
    g.fillStyle = "#facc15";
    g.font = "800 44px system-ui, -apple-system, Arial, sans-serif";
    g.fillText("70 KM/H MAX", cxL, 962);

    // 3) Panel inferior derecho (512..1024, 320..1024 -> 512x704, proporción exacta 1 : 1.375) -> PIT EXIT
    g.fillStyle = "#141820";
    g.fillRect(512, 320, 512, 704);
    g.fillStyle = "#f4f6f9";
    g.fillRect(528, 336, 480, 672);
    const cxR = 768, cyR = 576;
    g.beginPath();
    g.arc(cxR, cyR, 202, 0, Math.PI * 2);
    g.fillStyle = "#ffffff";
    g.fill();
    g.lineWidth = 16;
    g.strokeStyle = "#1c2026";
    g.stroke();
    g.fillStyle = "#8a929e";
    g.font = "900 172px system-ui, -apple-system, 'Arial Black', sans-serif";
    g.fillText("70", cxR, cyR + 8);
    // Banda diagonal FIA de fin de limitación
    g.strokeStyle = "#14171c";
    g.lineWidth = 34;
    g.beginPath();
    g.moveTo(cxR - 140, cyR + 140);
    g.lineTo(cxR + 140, cyR - 140);
    g.stroke();
    // Faldón inferior verde FIA: PIT EXIT
    g.fillStyle = "#0d5c2e";
    g.fillRect(528, 818, 480, 190);
    g.fillStyle = "#4ade80";
    g.fillRect(528, 818, 480, 14);
    g.fillStyle = "#ffffff";
    g.font = "900 74px system-ui, -apple-system, 'Arial Black', sans-serif";
    g.fillText("PIT EXIT", cxR, 888);
    g.fillStyle = "#bbf7d0";
    g.font = "800 38px system-ui, -apple-system, Arial, sans-serif";
    g.fillText("END SPEED LIMIT", cxR, 962);
  }

  return _uploadSignageCanvas(cacheKey, cvs);
}
