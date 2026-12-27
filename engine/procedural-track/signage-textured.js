"use strict";
/**
 * signage-textured.js - Construcción 3D de señalización texturizada y puestos de comisarios FIA.
 * Responsabilidad Única (SRP):
 * - Generar mallas UV para pancartas de puentes, vallas laterales y pórticos/carteles de pit lane.
 * - Construir casetas de comisarios FIA con paneles LED luminosos.
 * - Subir cada categoría de señalización en un único draw call texturizado.
 */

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

  // B) Cartel 70 KM/H montado sobre la coronación del muro divisor (sin invadir el carril de boxes)
  const vSign0 = 320 / 1024 + 0.004;
  const vSign1 = 1.0 - 0.004;
  if (Number.isFinite(laneS0)) {
    addPoleSign(laneS0 + 18, side * (wallD - 0.18), 0.004, 0.5 - 0.004, vSign0, vSign1);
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
