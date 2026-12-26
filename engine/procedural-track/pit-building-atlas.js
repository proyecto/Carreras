"use strict";
/**
 * pit-building-atlas.js - Atlas maestro de texturas PBR/sRGB para el edificio de boxes 3D.
 * Responsabilidad Única (SRP):
 * - Componer el atlas 1024x1024 de interiores de garaje, rótulos de escuderías y fachada VIP.
 * - Cargar la hoja fotográfica de superficies de garaje y actualizar la textura WebGPU en caché.
 */

let _pitMasterTex = null;
let _pitMasterPhotoLoaded = false;

function _drawPitMasterAtlas(cvs, surfBmp) {
  const W = 1024, H = 1024;
  const g = cvs.getContext("2d");
  if (!g) return;

  g.fillStyle = "#1e232b";
  g.fillRect(0, 0, W, 512);
  if (surfBmp) {
    const hw = Math.floor(surfBmp.width * 0.5);
    const hh = Math.floor(surfBmp.height * 0.5);
    g.drawImage(surfBmp, 0, 0, hw, hh, 0, 0, 512, 256);
    g.drawImage(surfBmp, hw, 0, hw, hh, 512, 0, 512, 256);
    g.drawImage(surfBmp, 0, hh, hw, hh, 0, 256, 512, 256);
    g.drawImage(surfBmp, hw, hh, hw, hh, 512, 256, 320, 256);
  } else {
    g.fillStyle = "#262b33";
    g.fillRect(0, 0, 512, 256);
    g.fillStyle = "#b91c1c";
    g.fillRect(18, 128, 108, 124);
    g.fillRect(386, 128, 108, 124);
    g.fillStyle = "#11161d";
    g.fillRect(142, 92, 228, 86);
    g.fillStyle = "#38bdf8";
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 3; c++) g.fillRect(152 + c * 72, 100 + r * 38, 64, 30);
    }
    g.fillStyle = "#2a3038";
    g.fillRect(512, 0, 512, 256);
    g.fillStyle = "#c81e1e";
    g.fillRect(524, 138, 488, 114);
    g.fillStyle = "#1f242b";
    for (let x = 536; x < 996; x += 92) g.fillRect(x, 152, 76, 88);
    g.fillStyle = "#282d35";
    g.fillRect(0, 256, 512, 256);
    for (let row = 0; row < 3; row++) {
      g.fillStyle = "#94a3b8";
      g.fillRect(20, 356 + row * 48, 440, 5);
      g.fillStyle = "#14171c";
      for (let tx = 28; tx < 448; tx += 34) g.fillRect(tx, 316 + row * 48, 28, 40);
    }
    g.fillStyle = "#b8bec7";
    g.fillRect(512, 256, 320, 256);
    g.fillStyle = "#343a42";
    g.fillRect(544, 292, 112, 184);
    g.fillRect(688, 292, 112, 184);
    g.strokeStyle = "#dc2626";
    g.lineWidth = 6;
    g.strokeRect(544, 292, 112, 184);
    g.strokeRect(688, 292, 112, 184);
  }

  // Cara 2 — Techo industrial con cerchas y paneles LED
  g.fillStyle = "#2b3038";
  g.fillRect(832, 256, 192, 256);
  g.fillStyle = "#47505c";
  for (let ty = 270; ty < 506; ty += 36) g.fillRect(832, ty, 192, 6);
  for (let tx = 848; tx < 1016; tx += 44) g.fillRect(tx, 256, 4, 256);
  g.fillStyle = "#f8fbff";
  for (let ly = 284; ly < 490; ly += 54) {
    g.fillRect(854, ly, 58, 24);
    g.fillRect(944, ly, 58, 24);
  }

  // VIP Paddock Club Curtain-Wall Glass (x: 0..512, y: 512..768)
  const vipGrad = g.createLinearGradient(0, 524, 0, 756);
  vipGrad.addColorStop(0, "#0f1e2e");
  vipGrad.addColorStop(0.35, "#23415e");
  vipGrad.addColorStop(0.55, "#325677");
  vipGrad.addColorStop(0.85, "#162638");
  vipGrad.addColorStop(1, "#0e1722");
  g.fillStyle = vipGrad;
  g.fillRect(0, 512, 512, 256);
  g.fillStyle = "#d8dce2";
  g.fillRect(0, 512, 512, 18);
  g.fillRect(0, 746, 512, 22);
  g.fillStyle = "rgba(255, 236, 190, 0.34)";
  for (let lx = 24; lx < 490; lx += 82) g.fillRect(lx, 548, 54, 10);
  g.fillStyle = "rgba(180, 225, 255, 0.16)";
  for (let wx = 32; wx < 480; wx += 116) g.fillRect(wx, 608, 72, 42);
  g.fillStyle = "rgba(255, 255, 255, 0.08)";
  g.beginPath();
  g.moveTo(40, 530);
  g.lineTo(150, 530);
  g.lineTo(70, 746);
  g.lineTo(0, 746);
  g.closePath();
  g.fill();
  g.fillStyle = "#1a1e24";
  for (let mx = 0; mx <= 512; mx += 64) g.fillRect(mx - 3, 530, 6, 216);
  g.fillRect(0, 668, 512, 5);

  // Persiana metálica enrollable cerrada (x: 512..840, y: 512..768)
  g.fillStyle = "#b9bfc7";
  g.fillRect(512, 512, 328, 256);
  for (let sy = 516; sy < 748; sy += 8) {
    g.fillStyle = sy % 16 === 0 ? "#aeb5be" : "#cfd5dc";
    g.fillRect(524, sy, 304, 5);
    g.fillStyle = "rgba(20,24,30,0.22)";
    g.fillRect(524, sy + 5, 304, 3);
  }
  g.fillStyle = "#1c222b";
  g.fillRect(544, 596, 264, 22);
  g.fillStyle = "rgba(140,195,240,0.25)";
  for (let vx = 554; vx < 796; vx += 32) g.fillRect(vx, 600, 22, 14);
  g.fillStyle = "#20242b";
  g.fillRect(520, 748, 312, 20);
  g.fillStyle = "#eab308";
  for (let hx = 528; hx < 820; hx += 28) g.fillRect(hx, 752, 14, 12);

  // Hormigón cepillado y cornisa FIA (x: 840..1024, y: 512..768)
  g.fillStyle = "#d5d9df";
  g.fillRect(840, 512, 184, 256);
  g.fillStyle = "rgba(0,0,0,0.08)";
  for (let cy = 536; cy < 760; cy += 36) g.fillRect(840, cy, 184, 2);
  for (let cx = 864; cx < 1020; cx += 46) g.fillRect(cx, 512, 2, 256);
  g.fillStyle = "#232730";
  g.fillRect(840, 660, 184, 108);
  g.fillStyle = "#dc2626";
  g.fillRect(840, 666, 92, 14);
  g.fillStyle = "#eab308";
  g.fillRect(932, 666, 92, 14);

  // 8 rótulos oficiales de escuderías GT3 (y: 768..1024)
  const teams = [
    { bg: "#9e1419", acc: "#facc15", stripe: "#16a34a", fg: "#ffffff", name: "SCUDERIA CORSE", sub: "GT3 FACTORY RACING", num: "01" },
    { bg: "#eceff3", acc: "#d91e26", stripe: "#181b20", fg: "#14171c", name: "STUTTGART SPORT", sub: "WEISSACH MOTORSPORT", num: "03" },
    { bg: "#141920", acc: "#00d2be", stripe: "#94a3b8", fg: "#f8fafc", name: "SILVER ARROWS", sub: "AMG CUSTOMER RACING", num: "05" },
    { bg: "#102042", acc: "#38bdf8", stripe: "#ef4444", fg: "#ffffff", name: "BAVARIA M TEAM", sub: "ENDURANCE MOTORSPORT", num: "07" },
    { bg: "#1c2028", acc: "#ff7a00", stripe: "#38bdf8", fg: "#ffffff", name: "WOKING RACING", sub: "GT3 INTERNATIONAL", num: "09" },
    { bg: "#142418", acc: "#4ade80", stripe: "#eab308", fg: "#f8fafc", name: "SQUADRA VERDE", sub: "SANT'AGATA CORSE", num: "11" },
    { bg: "#083b32", acc: "#d9f99d", stripe: "#facc15", fg: "#ffffff", name: "AMR PERFORMANCE", sub: "GAYDON GT3 RACING", num: "13" },
    { bg: "#23272f", acc: "#e11d48", stripe: "#cbd5e1", fg: "#ffffff", name: "SPORT CUSTOMER", sub: "INGOLSTADT GT3 EVO", num: "15" },
  ];
  for (let ti = 0; ti < 8; ti++) {
    const col = ti % 4;
    const row = (ti / 4) | 0;
    const x0 = col * 256;
    const y0 = 768 + row * 128;
    const t = teams[ti];

    g.fillStyle = t.bg;
    g.fillRect(x0, y0, 256, 128);
    g.fillStyle = "#12151a";
    g.fillRect(x0, y0, 256, 10);
    g.fillRect(x0, y0 + 116, 256, 12);
    g.fillStyle = t.acc;
    g.fillRect(x0, y0 + 10, 256, 8);
    g.fillRect(x0 + 8, y0 + 26, 54, 76);
    g.fillStyle = t.stripe;
    g.fillRect(x0, y0 + 108, 256, 8);

    g.fillStyle = "#111418";
    g.font = "900 32px system-ui, -apple-system, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(t.num, x0 + 35, y0 + 66);

    g.fillStyle = t.fg;
    g.textAlign = "left";
    g.font = "800 20px system-ui, -apple-system, sans-serif";
    g.fillText(t.name, x0 + 72, y0 + 53);
    g.globalAlpha = 0.82;
    g.font = "600 12px system-ui, -apple-system, sans-serif";
    g.fillText(t.sub, x0 + 72, y0 + 82);
    g.globalAlpha = 1.0;
  }
}

function _getPitBuildingMasterTexture(surfacesUrl) {
  if (_pitMasterTex) return _pitMasterTex;
  if (typeof document === "undefined" || typeof G === "undefined" || !G || !G.dev) return null;

  const W = 2048, H = 2048;
  const cvs = document.createElement("canvas");
  cvs.width = W;
  cvs.height = H;
  const g0 = cvs.getContext("2d");
  if (g0) g0.scale(2, 2);
  _drawPitMasterAtlas(cvs, null);

  const mips = typeof mipCount === "function" ? mipCount(W, H) : 1;
  const tex = _uploadPaddockCanvas("pit_building_master", cvs);
  _pitMasterTex = tex;

  if (tex && !_pitMasterPhotoLoaded && typeof fetch === "function" && typeof createImageBitmap === "function") {
    _pitMasterPhotoLoaded = true;
    const url = surfacesUrl || "models/pit-buildings/pit_garage_surfaces.jpg";
    const ver =
      typeof window !== "undefined" && window.CACHE_VERSION
        ? "?v=" + encodeURIComponent(window.CACHE_VERSION)
        : "";
    fetch(url + ver)
      .then((r) => (r.ok ? r.blob() : null))
      .then((blob) => (blob ? createImageBitmap(blob) : null))
      .then((bmp) => {
        if (!bmp || !_pitMasterTex) return;
        _drawPitMasterAtlas(cvs, bmp);
        if (bmp.close) bmp.close();
        G.dev.queue.copyExternalImageToTexture({ source: cvs }, { texture: _pitMasterTex }, [W, H]);
        if (mips > 1 && typeof genMips === "function") genMips(_pitMasterTex, "rgba8unorm-srgb");
      })
      .catch((e) => {
        globalThis.Logger?.warn("[pit-building-3d] No se pudo cargar pit_garage_surfaces.jpg:", e);
      });
  }
  return _pitMasterTex;
}
