"use strict";
/*
 * engine/procedural-track/signage-textured.js
 * Señalización texturizada y puestos de comisarios FIA (1 draw call por atlas):
 *   - Arcos/puentes con tipografía nítida (SPA-ARDENNES, SECTOR 1/2/3, EAU ROUGE, etc.)
 *   - Vallas publicitarias laterales con gráficos y rótulos nítidos
 *   - Señalización de Pit Lane (pórtico PIT IN, cartel 70 KM/H y cartel PIT EXIT)
 *   - Puestos de comisarios FIA con caseta abierta y paneles LED luminosos día/noche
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

function _addSignageUvQuad(mb, p0, p1, p2, p3, uv0, uv1, uv2, uv3) {
  const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2];
  const vx = p3[0] - p0[0], vy = p3[1] - p0[1], vz = p3[2] - p0[2];
  let nx = uy * vz - uz * vy;
  let ny = uz * vx - ux * vz;
  let nz = ux * vy - uy * vx;
  const nl = Math.hypot(nx, ny, nz) || 1;
  nx /= nl; ny /= nl; nz /= nl;
  const i0 = mb.v(p0[0], p0[1], p0[2], nx, ny, nz, uv0[0], uv0[1]);
  const i1 = mb.v(p1[0], p1[1], p1[2], nx, ny, nz, uv1[0], uv1[1]);
  const i2 = mb.v(p2[0], p2[1], p2[2], nx, ny, nz, uv2[0], uv2[1]);
  const i3 = mb.v(p3[0], p3[1], p3[2], nx, ny, nz, uv3[0], uv3[1]);
  mb.tri(i0, i1, i2);
  mb.tri(i0, i2, i3);
}

function _uploadTexturedSignageSet(mb, texKey, fallbackSet, maxDist = 900, customItems = null) {
  if (!mb || mb.ni <= 0) return;
  const tex = _getSignageTexture(texKey, customItems);
  if (
    tex &&
    typeof R !== "undefined" &&
    R &&
    typeof mkFamily === "function" &&
    typeof MeshSet !== "undefined" &&
    typeof WGSL !== "undefined" &&
    WGSL["mat_ac_track"]
  ) {
    const fam =
      R.families.ac_track_opaque ||
      mkFamily("ac_track_opaque", { src: "mat_ac_track", cull: "none" });
    const meshSet = new MeshSet(fam);
    meshSet.add(mb.upload(), 0, 7, maxDist);
    let bg3 = null;
    R.drawables.push({
      draw(pass, ctx) {
        if (!fam.bgl3) return;
        if (!bg3) {
          bg3 = G.dev.createBindGroup({
            layout: fam.bgl3,
            entries: [{ binding: 0, resource: tex.createView() }],
          });
        }
        pass.setBindGroup(3, bg3);
        meshSet.draw(pass, ctx);
      },
    });
  } else if (fallbackSet) {
    fallbackSet.add(mb.upload(), 0, 5);
  }
}

// 1. Paneles frontales y traseros texturizados para arcos y puentes (1 draw call)
function buildProceduralTexturedBridgeBanners(banners, fallbackSet, customBanners = null) {
  if (!Array.isArray(banners) || banners.length === 0 || typeof MeshBuilder === "undefined") return;
  const mb = new MeshBuilder(banners.length * 16 + 16);
  mb.mat(0).color(1, 1, 1);

  for (let i = 0; i < banners.length; i++) {
    const b = banners[i];
    const slot = ((b.slot != null ? b.slot : i) % 4 + 4) % 4;
    const v0 = slot * 0.25 + 0.004;
    const v1 = (slot + 1) * 0.25 - 0.004;
    const nx = -b.tz, nz = b.tx;
    const pt = (l, y, w) => [b.cx + b.tx * l + nx * w, b.cy + y, b.cz + b.tz * l + nz * w];

    // Cara frontal (mirando hacia el piloto que se acerca desde -t): izquierda = -n, derecha = +n
    const fBL = pt(-b.halfD, b.y0, -b.halfW);
    const fTL = pt(-b.halfD, b.y1, -b.halfW);
    const fTR = pt(-b.halfD, b.y1, b.halfW);
    const fBR = pt(-b.halfD, b.y0, b.halfW);
    _addSignageUvQuad(mb, fBL, fTL, fTR, fBR, [0, v1], [0, v0], [1, v0], [1, v1]);

    // Cara posterior (visible en el retrovisor al pasar): izquierda = +n, derecha = -n
    const rBL = pt(b.halfD, b.y0, b.halfW);
    const rTL = pt(b.halfD, b.y1, b.halfW);
    const rTR = pt(b.halfD, b.y1, -b.halfW);
    const rBR = pt(b.halfD, b.y0, -b.halfW);
    _addSignageUvQuad(mb, rBL, rTL, rTR, rBR, [0, v1], [0, v0], [1, v0], [1, v1]);
  }

  _uploadTexturedSignageSet(mb, "gantry", fallbackSet, 1000, customBanners);
}

// 2. Vallas publicitarias laterales texturizadas (1 draw call)
function buildProceduralTexturedBillboards(boards, fallbackSet, customBoards = null) {
  if (!Array.isArray(boards) || boards.length === 0 || typeof MeshBuilder === "undefined") return;
  const mb = new MeshBuilder(boards.length * 12 + 16);
  mb.mat(0).color(1, 1, 1);

  for (let i = 0; i < boards.length; i++) {
    const b = boards[i];
    const slot = ((b.slot != null ? b.slot : i) % 4 + 4) % 4;
    const v0 = slot * 0.25 + 0.004;
    const v1 = (slot + 1) * 0.25 - 0.004;
    const nx = -b.tz, nz = b.tx;
    // Cara que mira hacia la pista (-side * n)
    const faceW = -b.side * (b.halfT + 0.015);
    const pt = (l, y) => [b.cx + b.tx * l + nx * faceW, b.cy + y, b.cz + b.tz * l + nz * faceW];

    // Orientación para lectura izquierda->derecha desde el coche:
    // side = +1 (derecha): izq = +halfL, der = -halfL
    // side = -1 (izquierda): izq = -halfL, der = +halfL
    const lLeft = b.side > 0 ? b.halfL : -b.halfL;
    const lRight = -lLeft;
    const bl = pt(lLeft, b.y0);
    const tl = pt(lLeft, b.y1);
    const tr = pt(lRight, b.y1);
    const br = pt(lRight, b.y0);
    _addSignageUvQuad(mb, bl, tl, tr, br, [0, v1], [0, v0], [1, v0], [1, v1]);
  }

  _uploadTexturedSignageSet(mb, "billboard", fallbackSet, 850, customBoards);
}

// 3. Señalización de Pit Lane (PIT IN, 70 KM/H, PIT EXIT) desde trk.pit (1 draw call texturizado)
function buildProceduralPitLaneSigns(ctx, set) {
  const { trk, sampleTerrain } = ctx;
  if (!trk || !trk.pit || typeof trackPos !== "function" || typeof MeshBuilder === "undefined") return;
  const pit = trk.pit;
  const side = pit.side < 0 ? -1 : 1;
  const wallD = Math.abs(pit.wallD || 12);
  const outerD = Math.abs(pit.outerD || (wallD + 16));
  const midD = (wallD + outerD) * 0.5;
  const laneSpan = Math.max(8, outerD - wallD);
  const laneS0 = Number.isFinite(pit.laneS0) ? pit.laneS0 : (Number.isFinite(pit.entryS) ? pit.entryS + 70 : null);
  const laneS1 = Number.isFinite(pit.laneS1) ? pit.laneS1 : (Number.isFinite(pit.exitS) ? pit.exitS - 50 : null);

  const catalog =
    typeof window !== "undefined" && Array.isArray(window.SIGNAGE_MODELS)
      ? window.SIGNAGE_MODELS
      : [];
  const model = catalog.find((m) => m && m.id === "pit_lane_sign");
  const p = (model && model.params) || {};

  const mbStruct = new MeshBuilder(512);
  const mbSign = new MeshBuilder(128);
  mbSign.mat(0).color(1, 1, 1);

  const pos = new Float64Array(5);
  const pCol = p.pillarColor || [0.36, 0.39, 0.43];

  // A) Pórtico PIT IN cruzando limpiamente de muro interior (wallD) a muro exterior (outerD) al inicio del pit lane
  if (Number.isFinite(laneS0)) {
    const sIn = laneS0;
    const dIn = side * midD;
    trackPos(sIn, dIn, pos);
    const cx = pos[0], cy = pos[1], cz = pos[2], tx = pos[3], tz = pos[4];
    const nx = -tz, nz = tx;
    const halfSpan = laneSpan * 0.5 + 0.35;
    const clearH = p.gantryClearance || 4.8;
    const signH = p.gantrySignHeight || 1.55;

    mbStruct.mat(5).color(pCol[0], pCol[1], pCol[2]);
    for (const sgn of [-1, 1]) {
      const px = cx + nx * sgn * halfSpan;
      const pz = cz + nz * sgn * halfSpan;
      mbStruct.cyl(px, cy - 0.5, pz, 0.24, cy + clearH + signH + 0.1, 0.22, 6, true, true);
    }
    if (typeof _addOrientedPrism === "function") {
      _addOrientedPrism(mbStruct, cx, cy, cz, tx, tz, 0.22, halfSpan + 0.25, clearH, clearH + signH, [0.14, 0.17, 0.22]);
    }
    const pt = (l, y, w) => [cx + tx * l + nx * w, cy + y, cz + tz * l + nz * w];
    const v0 = 0.004, v1 = 320 / 1024 - 0.004;
    _addSignageUvQuad(
      mbSign,
      pt(-0.24, clearH, -halfSpan + 0.2),
      pt(-0.24, clearH + signH, -halfSpan + 0.2),
      pt(-0.24, clearH + signH, halfSpan - 0.2),
      pt(-0.24, clearH, halfSpan - 0.2),
      [0, v1], [0, v0], [1, v0], [1, v1],
    );
  }

  // Helper para tótem vertical FIA (proporción exacta 1 : 1.375 = 1.36 m × 1.87 m => círculo 100% redondo y nítido)
  // Colocado junto al borde interior del pit lane y por encima de la valla del muro para que nada lo tape
  const addPoleSign = (sPos, dPos, u0, u1, v0, v1) => {
    trackPos(sPos, dPos, pos);
    const cx = pos[0], cz = pos[2], tx = pos[3], tz = pos[4];
    const tHit = typeof sampleTerrain === "function" ? sampleTerrain(cx, cz) : null;
    const cy = tHit && Number.isFinite(tHit.y) ? Math.max(pos[1], tHit.y) : pos[1];
    const nx = -tz, nz = tx;
    const halfW = 0.68; // 1.36 m de ancho
    const boardH = 1.87; // 1.87 m de alto (ratio exacto 704 / 512 = 1.375)
    const y0 = 2.40;
    const y1 = y0 + boardH;

    mbStruct.mat(5).color(pCol[0], pCol[1], pCol[2]);
    mbStruct.cyl(cx, cy - 0.3, cz, 0.10, cy + y0 + 0.1, 0.095, 8, true, true);
    if (typeof _addOrientedPrism === "function") {
      _addOrientedPrism(mbStruct, cx, cy, cz, tx, tz, 0.08, halfW + 0.04, y0, y1, [0.16, 0.18, 0.22]);
    }
    const pt = (l, y, w) => [cx + tx * l + nx * w, cy + y, cz + tz * l + nz * w];
    // Ligero realce lumínico para máxima legibilidad del límite 70 a cualquier hora solar
    mbSign.mat(0, 175, 0, 0).color(1.08, 1.08, 1.10, 1);
    // Doble cara (-0.10 y +0.10) para que la señal de límite de velocidad se vea siempre nítida al entrar a boxes
    _addSignageUvQuad(
      mbSign,
      pt(-0.10, y0, -halfW),
      pt(-0.10, y0, halfW),
      pt(-0.10, y1, halfW),
      pt(-0.10, y1, -halfW),
      [u0, v1], [u1, v1], [u1, v0], [u0, v0],
    );
    _addSignageUvQuad(
      mbSign,
      pt(0.10, y0, halfW),
      pt(0.10, y0, -halfW),
      pt(0.10, y1, -halfW),
      pt(0.10, y1, halfW),
      [u0, v1], [u1, v1], [u1, v0], [u0, v0],
    );
  };

  // B) Cartel 70 KM/H justo al comienzo de la zona de limitación (lado pit lane del muro divisor)
  const vSign0 = 320 / 1024 + 0.004;
  const vSign1 = 1.0 - 0.004;
  if (Number.isFinite(laneS0)) {
    addPoleSign(laneS0 + 18, side * (wallD + 0.38), 0.004, 0.5 - 0.004, vSign0, vSign1);
  }
  // C) Cartel PIT EXIT / Fin de limitador al final de boxes
  if (Number.isFinite(laneS1)) {
    addPoleSign(laneS1 - 8, side * (wallD + 0.38), 0.5 + 0.004, 1.0 - 0.004, vSign0, vSign1);
  }

  if (mbStruct.ni > 0 && set) set.add(mbStruct.upload(), 0, 5);
  _uploadTexturedSignageSet(mbSign, "pit_signs", set, 850);
}

// 4. Puestos de comisarios FIA + paneles LED luminosos en curvas clave
function buildProceduralMarshalPosts(ctx, set) {
  const { trk, railDistanceAt, sampleTerrain } = ctx;
  if (
    !trk ||
    !Array.isArray(trk.marshalPosts) ||
    trk.marshalPosts.length === 0 ||
    typeof trackPos !== "function" ||
    typeof MeshBuilder === "undefined"
  ) {
    return;
  }
  const catalog =
    typeof window !== "undefined" && Array.isArray(window.SIGNAGE_MODELS)
      ? window.SIGNAGE_MODELS
      : [];
  const model = catalog.find((m) => m && m.id === "fia_marshal_post");
  const p = (model && model.params) || {};

  const mb = new MeshBuilder(trk.marshalPosts.length * 96 + 64);
  const pos = new Float64Array(5);

  const halfL = (p.boothLength || 2.8) * 0.5;
  const halfD = (p.boothDepth || 2.0) * 0.5;
  const boothH = p.boothHeight || 2.45;
  const wallH = p.wallHeight || 1.15;
  const wallCol = p.wallColor || [0.92, 0.36, 0.04];
  const trimCol = p.trimColor || [0.92, 0.93, 0.94];
  const roofCol = p.roofColor || [0.20, 0.22, 0.26];
  const poleCol = p.poleColor || [0.42, 0.45, 0.48];
  const mastH = p.ledMastHeight || 4.4;
  const ledHalfW = (p.ledWidth || 1.35) * 0.5;
  const ledHalfH = (p.ledHeight || 0.95) * 0.5;

  for (const mp of trk.marshalPosts) {
    if (!mp || !Number.isFinite(mp.s)) continue;
    const side = mp.side < 0 ? -1 : 1;
    const railOff = railDistanceAt(mp.s, side);
    const dOff = side * (railOff + (mp.extraD || 2.8));
    trackPos(mp.s, dOff, pos);
    const cx = pos[0], cz = pos[2], tx = pos[3], tz = pos[4];
    const tHit = typeof sampleTerrain === "function" ? sampleTerrain(cx, cz) : null;
    const cy = tHit && Number.isFinite(tHit.y) ? Math.max(pos[1] - 0.1, tHit.y) : pos[1];
    const nx = -tz, nz = tx;

    // Caseta abierta de comisarios: base + parapeto naranja FIA + franja blanca + 4 postes + techo
    if (typeof _addOrientedPrism === "function") {
      _addOrientedPrism(mb, cx, cy, cz, tx, tz, halfL, halfD, 0, wallH * 0.72, wallCol);
      _addOrientedPrism(mb, cx, cy, cz, tx, tz, halfL + 0.03, halfD + 0.03, wallH * 0.72, wallH, trimCol);
      _addOrientedPrism(mb, cx, cy, cz, tx, tz, halfL + 0.25, halfD + 0.25, boothH, boothH + 0.16, roofCol);
    }
    mb.mat(5).color(poleCol[0], poleCol[1], poleCol[2]);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const px = cx + tx * sx * (halfL - 0.14) + nx * sz * (halfD - 0.14);
        const pz = cz + tz * sx * (halfL - 0.14) + nz * sz * (halfD - 0.14);
        mb.cyl(px, cy + wallH - 0.05, pz, 0.06, cy + boothH + 0.02, 0.06, 5, false, true);
      }
    }

    // Mástil lateral + panel LED elevado FIA (orientado transversalmente para máxima visibilidad al llegar)
    const mx = cx + tx * (halfL + 1.0) - nx * side * 0.75;
    const mz = cz + tz * (halfL + 1.0) - nz * side * 0.75;
    mb.mat(5).color(poleCol[0], poleCol[1], poleCol[2]);
    mb.cyl(mx, cy - 0.3, mz, 0.10, cy + mastH, 0.09, 6, true, true);

    const ledCol =
      mp.led === "amber" || mp.led === "yellow"
        ? [1.0, 0.74, 0.04]
        : mp.led === "blue"
          ? [0.10, 0.55, 1.0]
          : mp.color || p.ledDefaultColor || [0.08, 1.0, 0.28];

    if (typeof _addOrientedPrism === "function") {
      // Carcasa negra del panel LED
      _addOrientedPrism(mb, mx, cy, mz, tx, tz, 0.12, ledHalfW + 0.10, mastH - ledHalfH - 0.10, mastH + ledHalfH + 0.10, [0.08, 0.09, 0.11]);
      // Matriz LED emissive (mat 7: brilla 0.65 de día y 1.5 de noche)
      _addOrientedPrism(mb, mx, cy, mz, tx, tz, 0.15, ledHalfW, mastH - ledHalfH, mastH + ledHalfH, ledCol, 7);
    }
  }

  if (mb.ni > 0 && set) set.add(mb.upload(), 0, 5);
}
