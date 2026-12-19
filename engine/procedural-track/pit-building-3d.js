"use strict";
/*
 * engine/procedural-track/pit-building-3d.js
 * Modelo reutilizable de Edificio de Boxes GT3 / F1 con garajes huecos 3D reales de 5 caras
 * (suelo epoxi, techo LED, lateral herramientas, lateral neumáticos, fondo telemetría) +
 * rótulos de escuderías y galería VIP Paddock Club (models/pit-buildings/standard_pit_building.json).
 * Compatible tanto con circuitos procedurales (Spa) como híbridos/GLB (Atlantic Superspeedway).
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

function buildProceduralTexturedPitBuilding(trk, fallbackSet, modelParams = {}) {
  const pit = trk && trk.pit;
  if (
    !pit ||
    !Number.isFinite(pit.bldS0) ||
    !Number.isFinite(pit.bldS1) ||
    !Number.isFinite(pit.bldD0) ||
    !Number.isFinite(pit.bldD1) ||
    typeof trackPos !== "function" ||
    typeof MeshBuilder === "undefined"
  ) {
    return false;
  }

  const catalog =
    typeof window !== "undefined" && Array.isArray(window.PIT_BUILDING_MODELS)
      ? window.PIT_BUILDING_MODELS
      : [];
  const catModel = catalog.find((m) => m && m.id === (trk.pitBuildingModel || "standard_pit_building"));
  const p = { ...((catModel && catModel.params) || {}), ...(modelParams || {}) };
  const surfacesUrl = (catModel && catModel.surfacesTexture) || "models/pit-buildings/pit_garage_surfaces.jpg";

  const side = pit.side < 0 ? -1 : 1;
  const s0 = Math.min(pit.bldS0, pit.bldS1);
  const s1 = Math.max(pit.bldS0, pit.bldS1);
  const totalLen = s1 - s0;
  if (totalLen < 20) return false;

  const dFront = Math.abs(pit.bldD0);
  const dBack = Math.max(dFront + 11, Math.abs(pit.bldD1));
  const roomDepth = p.roomDepthM || 9.6;
  const dRoomBack = Math.min(dBack - 1.2, dFront + roomDepth);
  const apronD = Math.max(12, Math.abs(pit.outerD || dFront - 3));
  const nBays = Math.max(8, pit.nBays || p.nBays || 28);
  const bayLen = totalLen / nBays;
  const hGar = p.hGarage || 4.3;
  const hFasciaTop = p.hFirstFloor || 5.45;
  const hSlabTop = hFasciaTop + 0.36;
  const hVipTop = (p.hTotal || 9.9) - 0.55;
  const hRoofTop = p.hTotal || 9.9;
  const pilHalf = 0.44;
  const dPillarBack = dFront + 0.90;
  const hasFlatY = Number.isFinite(pit.flatGroundY);
  const flatY = hasFlatY ? pit.flatGroundY : 0;
  const floorLift = hasFlatY ? 0.014 : 0.062;
  const apronLift = hasFlatY ? 0.010 : 0.060;

  const mb = new MeshBuilder(1 << 15);
  const mbLit = new MeshBuilder(4096);
  const posA = new Float64Array(5);
  const posB = new Float64Array(5);

  const ptAt = (sVal, dAbs, yOff, outPos) => {
    trackPos(sVal, side * dAbs, outPos);
    const baseY = hasFlatY ? flatY : outPos[1];
    return [outPos[0], baseY + yOff, outPos[2]];
  };

  const uvBackWall  = [[0.003, 0.247], [0.497, 0.247], [0.497, 0.003], [0.003, 0.003]];
  const uvLeftWall  = [[0.503, 0.247], [0.997, 0.247], [0.997, 0.003], [0.503, 0.003]];
  const uvRightWall = [[0.003, 0.497], [0.497, 0.497], [0.497, 0.253], [0.003, 0.253]];
  const uvFloor     = [[0.503, 0.497], [0.810, 0.497], [0.810, 0.253], [0.503, 0.253]];
  const uvCeiling   = [[0.815, 0.497], [0.997, 0.497], [0.997, 0.253], [0.815, 0.253]];
  const uvShutter   = [[0.510, 0.745], [0.810, 0.745], [0.810, 0.505], [0.510, 0.505]];
  const uvVipGlass  = [[0.002, 0.748], [0.498, 0.748], [0.498, 0.502], [0.002, 0.502]];
  const uvConcrete  = [[0.825, 0.640], [0.995, 0.640], [0.995, 0.505], [0.825, 0.505]];
  const uvDarkCorn  = [[0.825, 0.748], [0.995, 0.748], [0.995, 0.650], [0.825, 0.650]];

  // Pilares únicos entre garajes (sin caras interiores duplicadas)
  mb.mat(0, 185, 12, 0).color(1, 1, 1, 1);
  for (let pIdx = 0; pIdx <= nBays; pIdx++) {
    const sDiv = s0 + pIdx * bayLen;
    const ps0 = pIdx === 0 ? s0 : sDiv - pilHalf;
    const ps1 = pIdx === nBays ? s1 : sDiv + pilHalf;
    trackPos(sDiv, side * dFront, posA);
    const tx = posA[3], tz = posA[4];
    const toTrackNx = side * tz, toTrackNz = -side * tx;

    const f0 = ptAt(ps0, dFront, 0, posA), f1 = ptAt(ps1, dFront, 0, posB);
    const f2 = ptAt(ps1, dFront, hGar, posB), f3 = ptAt(ps0, dFront, hGar, posA);
    const r0 = ptAt(ps0, dPillarBack, 0, posA), r1 = ptAt(ps1, dPillarBack, 0, posB);
    const r2 = ptAt(ps1, dPillarBack, hGar, posB), r3 = ptAt(ps0, dPillarBack, hGar, posA);
    _addPaddockQuadChecked(mb, f0, f1, f2, f3, uvConcrete[0], uvConcrete[1], uvConcrete[2], uvConcrete[3], toTrackNx, 0, toTrackNz);
    _addPaddockQuadChecked(mb, r1, r0, r3, r2, uvConcrete[0], uvConcrete[1], uvConcrete[2], uvConcrete[3], -toTrackNx, 0, -toTrackNz);
    if (pIdx > 0) {
      _addPaddockQuadChecked(mb, r0, f0, f3, r3, uvConcrete[0], uvConcrete[1], uvConcrete[2], uvConcrete[3], -tx, 0, -tz);
    }
    if (pIdx < nBays) {
      _addPaddockQuadChecked(mb, f1, r1, r2, f2, uvConcrete[0], uvConcrete[1], uvConcrete[2], uvConcrete[3], tx, 0, tz);
    }
  }

  for (let b = 0; b < nBays; b++) {
    const sb0 = s0 + b * bayLen;
    const sb1 = sb0 + bayLen;
    const sbMid = (sb0 + sb1) * 0.5;
    trackPos(sbMid, side * dFront, posA);
    const tx = posA[3], tz = posA[4];
    const toTrackNx = side * tz;
    const toTrackNz = -side * tx;

    const sOpen0 = b === 0 ? sb0 + pilHalf * 2 : sb0 + pilHalf;
    const sOpen1 = b === nBays - 1 ? sb1 - pilHalf * 2 : sb1 - pilHalf;
    const sOpenL = side > 0 ? sOpen1 : sOpen0;
    const sOpenR = side > 0 ? sOpen0 : sOpen1;
    const sBayL = side > 0 ? sb1 : sb0;
    const sBayR = side > 0 ? sb0 : sb1;
    const inLeftNx = side > 0 ? -tx : tx;
    const inLeftNz = side > 0 ? -tz : tz;

    mb.mat(0, 185, 12, 0).color(1, 1, 1, 1);

    if (dFront > apronD + 0.05) {
      const ap0 = ptAt(sb0, apronD, apronLift, posA);
      const ap1 = ptAt(sb1, apronD, apronLift, posB);
      const ap2 = ptAt(sb1, dFront, apronLift, posB);
      const ap3 = ptAt(sb0, dFront, apronLift, posA);
      _addPaddockQuadChecked(mb, ap0, ap1, ap2, ap3, uvConcrete[0], uvConcrete[1], uvConcrete[2], uvConcrete[3], 0, 1, 0);
    }

    const isClosed = b === 0 || b === 7 || b === 15 || b === 22 || b === nBays - 1;
    if (isClosed) {
      const sh0 = ptAt(sOpenL, dPillarBack, apronLift, posA);
      const sh1 = ptAt(sOpenR, dPillarBack, apronLift, posB);
      const sh2 = ptAt(sOpenR, dPillarBack, hGar, posB);
      const sh3 = ptAt(sOpenL, dPillarBack, hGar, posA);
      _addPaddockQuadChecked(mb, sh0, sh1, sh2, sh3, uvShutter[0], uvShutter[1], uvShutter[2], uvShutter[3], toTrackNx, 0, toTrackNz);

      const th0 = ptAt(sOpen0, dFront, floorLift, posA), th1 = ptAt(sOpen1, dFront, floorLift, posB);
      const th2 = ptAt(sOpen1, dPillarBack, floorLift, posB), th3 = ptAt(sOpen0, dPillarBack, floorLift, posA);
      _addPaddockQuadChecked(mb, th0, th1, th2, th3, uvConcrete[0], uvConcrete[1], uvConcrete[2], uvConcrete[3], 0, 1, 0);

      const sf0 = ptAt(sOpen0, dFront, hGar, posA), sf1 = ptAt(sOpen1, dFront, hGar, posB);
      const sf2 = ptAt(sOpen1, dPillarBack, hGar, posB), sf3 = ptAt(sOpen0, dPillarBack, hGar, posA);
      _addPaddockQuadChecked(mb, sf0, sf1, sf2, sf3, uvConcrete[0], uvConcrete[1], uvConcrete[2], uvConcrete[3], 0, -1, 0);
    } else {
      // CUBO HUECO 3D REAL DE 5 CARAS
      mb.mat(0, 175, 16, 0).color(1.18, 1.18, 1.20, 1);

      // CARA 1: SUELO EPOXI
      const flFL = ptAt(sOpenL, dFront, floorLift, posA);
      const flFR = ptAt(sOpenR, dFront, floorLift, posB);
      const flBR = ptAt(sOpenR, dRoomBack, floorLift, posB);
      const flBL = ptAt(sOpenL, dRoomBack, floorLift, posA);
      _addPaddockQuadChecked(mb, flFL, flFR, flBR, flBL, uvFloor[0], uvFloor[1], uvFloor[2], uvFloor[3], 0, 1, 0);

      // CARA 2: TECHO INDUSTRIAL
      const ceFL = ptAt(sOpenL, dFront, hGar, posA);
      const ceFR = ptAt(sOpenR, dFront, hGar, posB);
      const ceBR = ptAt(sOpenR, dRoomBack, hGar, posB);
      const ceBL = ptAt(sOpenL, dRoomBack, hGar, posA);
      _addPaddockQuadChecked(mb, ceFL, ceFR, ceBR, ceBL, uvCeiling[0], uvCeiling[1], uvCeiling[2], uvCeiling[3], 0, -1, 0);

      // CARA 3: PARED LATERAL IZQUIERDA (herramientas)
      const lwFB = ptAt(sOpenL, dPillarBack, floorLift, posA);
      const lwBB = ptAt(sOpenL, dRoomBack, floorLift, posB);
      const lwBT = ptAt(sOpenL, dRoomBack, hGar, posB);
      const lwFT = ptAt(sOpenL, dPillarBack, hGar, posA);
      _addPaddockQuadChecked(mb, lwFB, lwBB, lwBT, lwFT, uvLeftWall[0], uvLeftWall[1], uvLeftWall[2], uvLeftWall[3], inLeftNx, 0, inLeftNz);

      // CARA 4: PARED LATERAL DERECHA (neumáticos slick)
      const rwBB = ptAt(sOpenR, dRoomBack, floorLift, posA);
      const rwFB = ptAt(sOpenR, dPillarBack, floorLift, posB);
      const rwFT = ptAt(sOpenR, dPillarBack, hGar, posB);
      const rwBT = ptAt(sOpenR, dRoomBack, hGar, posA);
      _addPaddockQuadChecked(mb, rwBB, rwFB, rwFT, rwBT, uvRightWall[0], uvRightWall[1], uvRightWall[2], uvRightWall[3], -inLeftNx, 0, -inLeftNz);

      // CARA 5: PARED DE FONDO (telemetría + alerón carbono)
      const bwBL = ptAt(sOpenL, dRoomBack, floorLift, posA);
      const bwBR = ptAt(sOpenR, dRoomBack, floorLift, posB);
      const bwTR = ptAt(sOpenR, dRoomBack, hGar, posB);
      const bwTL = ptAt(sOpenL, dRoomBack, hGar, posA);
      _addPaddockQuadChecked(mb, bwBL, bwBR, bwTR, bwTL, uvBackWall[0], uvBackWall[1], uvBackWall[2], uvBackWall[3], toTrackNx, 0, toTrackNz);

      mbLit.mat(6).color(1.0, 0.96, 0.88, 1);
      for (const dLed of [dFront + 2.8, dFront + 6.4]) {
        const l0 = ptAt(sOpen0 + 1.8, dLed - 0.32, hGar - 0.04, posA);
        const l1 = ptAt(sOpen1 - 1.8, dLed - 0.32, hGar - 0.04, posB);
        const l2 = ptAt(sOpen1 - 1.8, dLed + 0.32, hGar - 0.04, posB);
        const l3 = ptAt(sOpen0 + 1.8, dLed + 0.32, hGar - 0.04, posA);
        if (side > 0) {
          mbLit.quad(l0[0], l0[1], l0[2], l1[0], l1[1], l1[2], l2[0], l2[1], l2[2], l3[0], l3[1], l3[2]);
        } else {
          mbLit.quad(l0[0], l0[1], l0[2], l3[0], l3[1], l3[2], l2[0], l2[1], l2[2], l1[0], l1[1], l1[2]);
        }
      }

      mb.mat(0, 185, 12, 0).color(1, 1, 1, 1);
    }

    // Rótulo oficial de escudería GT3
    const teamIdx = Math.floor(b / 2) % 8;
    const tCol = teamIdx % 4;
    const tRow = (teamIdx / 4) | 0;
    const uA = tCol * 0.25 + 0.002, uB = (tCol + 1) * 0.25 - 0.002;
    const vTop = 0.75 + tRow * 0.125 + 0.002, vBot = 0.75 + (tRow + 1) * 0.125 - 0.002;
    const dFascia = dFront - 0.14;
    const fa0 = ptAt(sBayL, dFascia, hGar, posA);
    const fa1 = ptAt(sBayR, dFascia, hGar, posB);
    const fa2 = ptAt(sBayR, dFascia, hFasciaTop, posB);
    const fa3 = ptAt(sBayL, dFascia, hFasciaTop, posA);
    _addPaddockQuadChecked(mb, fa0, fa1, fa2, fa3, [uA, vBot], [uB, vBot], [uB, vTop], [uA, vTop], toTrackNx, 0, toTrackNz);
    const fb0 = ptAt(sb0, dFront, hGar, posA), fb1 = ptAt(sb1, dFront, hGar, posB);
    const fBase0 = ptAt(sb0, dFascia, hGar, posA), fBase1 = ptAt(sb1, dFascia, hGar, posB);
    _addPaddockQuadChecked(mb, fBase0, fBase1, fb1, fb0, uvDarkCorn[0], uvDarkCorn[1], uvDarkCorn[2], uvDarkCorn[3], 0, -1, 0);

    // Terraza VIP Paddock Club + barandilla con espesor 3D real
    const dTerrace = dFront - 1.45;
    const ts0 = ptAt(sb0, dTerrace, hFasciaTop, posA), ts1 = ptAt(sb1, dTerrace, hFasciaTop, posB);
    const ts2 = ptAt(sb1, dTerrace, hSlabTop, posB), ts3 = ptAt(sb0, dTerrace, hSlabTop, posA);
    const tb0 = ptAt(sb0, dFascia, hFasciaTop, posA), tb1 = ptAt(sb1, dFascia, hFasciaTop, posB);
    const tt0 = ptAt(sb0, dFront + 0.35, hSlabTop, posA), tt1 = ptAt(sb1, dFront + 0.35, hSlabTop, posB);
    _addPaddockQuadChecked(mb, ts0, ts1, ts2, ts3, uvConcrete[0], uvConcrete[1], uvConcrete[2], uvConcrete[3], toTrackNx, 0, toTrackNz);
    _addPaddockQuadChecked(mb, ts0, ts1, tb1, tb0, uvConcrete[0], uvConcrete[1], uvConcrete[2], uvConcrete[3], 0, -1, 0);
    _addPaddockQuadChecked(mb, ts3, ts2, tt1, tt0, uvConcrete[0], uvConcrete[1], uvConcrete[2], uvConcrete[3], 0, 1, 0);

    const dBalF = dTerrace + 0.10;
    const dBalB = dTerrace + 0.24;
    const hBalTop = hSlabTop + 0.92;
    const bf0 = ptAt(sBayL, dBalF, hSlabTop, posA), bf1 = ptAt(sBayR, dBalF, hSlabTop, posB);
    const bf2 = ptAt(sBayR, dBalF, hBalTop, posB), bf3 = ptAt(sBayL, dBalF, hBalTop, posA);
    const bb0 = ptAt(sBayL, dBalB, hSlabTop, posA), bb1 = ptAt(sBayR, dBalB, hSlabTop, posB);
    const bb2 = ptAt(sBayR, dBalB, hBalTop, posB), bb3 = ptAt(sBayL, dBalB, hBalTop, posA);
    _addPaddockQuadChecked(mb, bf0, bf1, bf2, bf3, uvVipGlass[0], uvVipGlass[1], [0.498, 0.62], [0.002, 0.62], toTrackNx, 0, toTrackNz);
    _addPaddockQuadChecked(mb, bb1, bb0, bb3, bb2, uvVipGlass[0], uvVipGlass[1], [0.498, 0.62], [0.002, 0.62], -toTrackNx, 0, -toTrackNz);
    _addPaddockQuadChecked(mb, bf3, bf2, bb2, bb3, uvConcrete[0], uvConcrete[1], uvConcrete[2], uvConcrete[3], 0, 1, 0);

    // Fachada superior VIP Paddock Club
    const dVip = dFront + 0.35;
    const vp0 = ptAt(sBayL, dVip, hSlabTop, posA);
    const vp1 = ptAt(sBayR, dVip, hSlabTop, posB);
    const vp2 = ptAt(sBayR, dVip, hVipTop, posB);
    const vp3 = ptAt(sBayL, dVip, hVipTop, posA);
    _addPaddockQuadChecked(mb, vp0, vp1, vp2, vp3, uvVipGlass[0], uvVipGlass[1], uvVipGlass[2], uvVipGlass[3], toTrackNx, 0, toTrackNz);

    // Cornisa superior y alero FIA
    const dRoofFront = dFront - 1.55;
    const rf0 = ptAt(sb0, dRoofFront, hVipTop, posA), rf1 = ptAt(sb1, dRoofFront, hVipTop, posB);
    const rf2 = ptAt(sb1, dRoofFront, hRoofTop, posB), rf3 = ptAt(sb0, dRoofFront, hRoofTop, posA);
    const rv0 = ptAt(sb0, dVip, hVipTop, posA), rv1 = ptAt(sb1, dVip, hVipTop, posB);
    const rb2 = ptAt(sb1, dBack, hRoofTop, posB), rb3 = ptAt(sb0, dBack, hRoofTop, posA);
    _addPaddockQuadChecked(mb, rf0, rf1, rf2, rf3, uvDarkCorn[0], uvDarkCorn[1], uvDarkCorn[2], uvDarkCorn[3], toTrackNx, 0, toTrackNz);
    _addPaddockQuadChecked(mb, rf0, rf1, rv1, rv0, uvDarkCorn[0], uvDarkCorn[1], uvDarkCorn[2], uvDarkCorn[3], 0, -1, 0);
    _addPaddockQuadChecked(mb, rf3, rf2, rb2, rb3, uvDarkCorn[0], uvDarkCorn[1], uvDarkCorn[2], uvDarkCorn[3], 0, 1, 0);

    // Fachada trasera exterior hacia el paddock
    const bk0 = ptAt(sb0, dBack, 0, posA), bk1 = ptAt(sb1, dBack, 0, posB);
    const bkMid1 = ptAt(sb1, dBack, hSlabTop, posB), bkMid0 = ptAt(sb0, dBack, hSlabTop, posA);
    const bkTop1 = ptAt(sb1, dBack, hRoofTop, posB), bkTop0 = ptAt(sb0, dBack, hRoofTop, posA);
    _addPaddockQuadChecked(mb, bk1, bk0, bkMid0, bkMid1, uvConcrete[0], uvConcrete[1], uvConcrete[2], uvConcrete[3], -toTrackNx, 0, -toTrackNz);
    _addPaddockQuadChecked(mb, bkMid1, bkMid0, bkTop0, bkTop1, uvVipGlass[0], uvVipGlass[1], uvVipGlass[2], uvVipGlass[3], -toTrackNx, 0, -toTrackNz);

    // Percha aérea de pistolas neumáticas (Pit Boom)
    if (!isClosed && b % 2 === 1 && typeof mbLit.tube === "function") {
      const boomBase = ptAt(sbMid, dFront - 0.05, hGar - 0.16, posA);
      const boomTip = ptAt(sbMid, dFront - 2.65, hGar - 0.16, posB);
      mbLit.mat(5, 160, 50, 0).color(0.20, 0.22, 0.27, 1);
      mbLit.tube([boomBase, boomTip], 0.07, 6, true);
    }
  }

  for (const [sEnd, dirSign] of [[s0, -1], [s1, 1]]) {
    trackPos(sEnd, side * dFront, posA);
    const etx = posA[3] * dirSign, etz = posA[4] * dirSign;
    const e0 = ptAt(sEnd, dFront - 0.14, 0, posA);
    const e1 = ptAt(sEnd, dBack, 0, posB);
    const e2 = ptAt(sEnd, dBack, hRoofTop, posB);
    const e3 = ptAt(sEnd, dFront - 0.14, hRoofTop, posA);
    _addPaddockQuadChecked(mb, e0, e1, e2, e3, uvConcrete[0], uvConcrete[1], uvConcrete[2], uvConcrete[3], etx, 0, etz);
  }

  // Si no se pasa fallbackSet (ej. circuitos GLB híbridos como Speedring), creamos un MeshSet ligero para mbLit
  if (mbLit.ni > 0) {
    if (fallbackSet) {
      fallbackSet.add(mbLit.upload(), 0, 5, 1100);
    } else if (typeof R !== "undefined" && R && typeof mkFamily === "function" && typeof MeshSet !== "undefined") {
      const litFam = R.families.proc_track || mkFamily("proc_track", { src: "mat_test", cull: "none" });
      const litSet = new MeshSet(litFam);
      litSet.add(mbLit.upload(), 0, 5, 1100);
      R.drawables.push(litSet);
    }
  }

  const tex = _getPitBuildingMasterTexture(surfacesUrl);
  return _uploadTexturedDrawable(mb, tex, fallbackSet, 1600, 7);
}
