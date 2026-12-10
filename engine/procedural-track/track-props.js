"use strict";
/*
 * engine/procedural-track/track-props.js
 * Constructores genéricos impulsados por los catálogos reutilizables de models/:
 *   - models/bridges/  (puentes peatonales y arcos de sector/publicidad)
 *   - models/paddock/  (torre de control FIA y carpas de paddock/fan zone)
 *   - models/fences/   (vallas de seguridad FIA catch-fencing)
 *   - models/signage/  (vallas publicitarias trackside)
 */

function _addOrientedPrism(mb, cx, cy, cz, tx, tz, halfL, halfW, y0, y1, col, matId = 5) {
  const nx = -tz, nz = tx;
  const p0x = cx - tx * halfL - nx * halfW, p0z = cz - tz * halfL - nz * halfW;
  const p1x = cx + tx * halfL - nx * halfW, p1z = cz + tz * halfL - nz * halfW;
  const p2x = cx + tx * halfL + nx * halfW, p2z = cz + tz * halfL + nz * halfW;
  const p3x = cx - tx * halfL + nx * halfW, p3z = cz - tz * halfL + nz * halfW;
  const ay0 = cy + y0, ay1 = cy + y1;
  mb.mat(matId).color(col[0], col[1], col[2]);
  // Tapa superior (+Y): (+n) × (+u) = +Y
  mb.quad(p0x, ay1, p0z, p3x, ay1, p3z, p2x, ay1, p2z, p1x, ay1, p1z);
  // Tapa inferior (-Y): (+u) × (+n) = -Y
  mb.quad(p0x, ay0, p0z, p1x, ay0, p1z, p2x, ay0, p2z, p3x, ay0, p3z);
  // 4 caras laterales con normales hacia el exterior del prisma:
  // Cara -n (p0 -> p1): (+Y) × (+u) = -n
  mb.quad(p0x, ay0, p0z, p0x, ay1, p0z, p1x, ay1, p1z, p1x, ay0, p1z);
  // Cara +n (p3 -> p2): (+u) × (+Y) = +n
  mb.quad(p3x, ay0, p3z, p2x, ay0, p2z, p2x, ay1, p2z, p3x, ay1, p3z);
  // Cara +u (p1 -> p2): (+Y) × (+n) = +u
  mb.quad(p1x, ay0, p1z, p1x, ay1, p1z, p2x, ay1, p2z, p2x, ay0, p2z);
  // Cara -u (p3 -> p0): (+Y) × (-n) = -u
  mb.quad(p3x, ay0, p3z, p3x, ay1, p3z, p0x, ay1, p0z, p0x, ay0, p0z);
}

// 1. Puentes peatonales y arcos sobre pista (models/bridges/)
function buildProceduralBridges(ctx, set) {
  const { trk, n, roadEdgeAt } = ctx;
  if (
    !trk ||
    !Array.isArray(trk.bridges) ||
    trk.bridges.length === 0 ||
    typeof trackPos !== "function" ||
    typeof MeshBuilder === "undefined"
  ) {
    return;
  }
  const catalog =
    typeof window !== "undefined" && Array.isArray(window.BRIDGE_MODELS)
      ? window.BRIDGE_MODELS
      : [];
  const mb = new MeshBuilder(4096);
  const pos = new Float64Array(5);
  const dsVal = trk.ds || 4;

  for (const br of trk.bridges) {
    if (!br || !Number.isFinite(br.s)) continue;
    const model = catalog.find((m) => m && m.id === br.model);
    const p = (model && model.params) || {};
    const type = (model && model.type) || (br.model === "fia_pedestrian_bridge" ? "pedestrian_bridge" : "sponsor_gantry");

    const idx = ((Math.floor(br.s / dsVal) % n) + n) % n;
    const spanL = roadEdgeAt(idx, -1) + (p.pillarMargin || 2.2);
    const spanR = roadEdgeAt(idx, 1) + (p.pillarMargin || 2.2);
    const halfSpan = (spanL + spanR) * 0.5;
    const midD = (spanR - spanL) * 0.5;
    trackPos(br.s, midD, pos);
    const cx = pos[0], cy = pos[1], cz = pos[2];
    const tx = pos[3], tz = pos[4];
    const nx = -tz, nz = tx;

    const clearH = p.clearanceHeight || 6.4;
    const pRad = p.pillarRadius || 0.45;
    const pCol = p.pillarColor || [0.36, 0.38, 0.42];
    const topH = clearH + (type === "pedestrian_bridge" ? (p.deckHeight || 3.1) : (p.bannerHeight || 1.65));

    // Dos pilares laterales fuera del asfalto
    mb.mat(5).color(pCol[0], pCol[1], pCol[2]);
    for (const side of [-1, 1]) {
      const px = cx + nx * side * halfSpan;
      const pz = cz + nz * side * halfSpan;
      mb.cyl(px, cy - 0.5, pz, pRad, cy + topH, pRad * 0.92, 8, true, true);
    }

    if (type === "pedestrian_bridge") {
      const halfD = (p.deckDepth || 4.2) * 0.5;
      const deckH = p.deckHeight || 3.1;
      const bodyCol = p.bodyColor || [0.16, 0.18, 0.21];
      const glassCol = p.glassColor || [0.10, 0.17, 0.24];
      const accCol = p.accentColor || [0.82, 0.11, 0.11];
      const strCol = p.stripeColor || [0.92, 0.74, 0.06];
      // Estructura principal inferior y techo
      _addOrientedPrism(mb, cx, cy, cz, tx, tz, halfD, halfSpan + 0.6, clearH, clearH + 0.85, bodyCol);
      _addOrientedPrism(mb, cx, cy, cz, tx, tz, halfD + 0.15, halfSpan + 0.7, clearH + deckH - 0.55, clearH + deckH, bodyCol);
      // Franja acristalada panorámica central
      _addOrientedPrism(mb, cx, cy, cz, tx, tz, halfD - 0.06, halfSpan + 0.3, clearH + 0.85, clearH + deckH - 0.55, glassCol);
      // Bandas roja y amarilla FIA
      _addOrientedPrism(mb, cx, cy, cz, tx, tz, halfD + 0.08, halfSpan + 0.65, clearH + 0.12, clearH + 0.42, accCol);
      _addOrientedPrism(mb, cx, cy, cz, tx, tz, halfD + 0.08, halfSpan + 0.65, clearH + 0.46, clearH + 0.66, strCol);
    } else {
      // Arco ligero de sector / publicidad
      const halfD = (p.bannerDepth || 0.75) * 0.5;
      const banH = p.bannerHeight || 1.65;
      const banCol = br.color || p.bannerColor || [0.06, 0.34, 0.16];
      const accCol = p.accentColor || [0.92, 0.74, 0.06];
      const trimCol = p.trimColor || [0.80, 0.10, 0.10];
      _addOrientedPrism(mb, cx, cy, cz, tx, tz, halfD, halfSpan + 0.4, clearH, clearH + banH, banCol);
      _addOrientedPrism(mb, cx, cy, cz, tx, tz, halfD + 0.05, halfSpan + 0.45, clearH + banH - 0.24, clearH + banH, accCol);
      _addOrientedPrism(mb, cx, cy, cz, tx, tz, halfD + 0.05, halfSpan + 0.45, clearH, clearH + 0.20, trimCol);
      // Tira LED nocturna discreta (mat 6) en el borde inferior del arco
      _addOrientedPrism(mb, cx, cy, cz, tx, tz, halfD + 0.07, halfSpan - 1.2, clearH - 0.08, clearH + 0.04, [1.0, 0.96, 0.86], 6);
    }
  }

  if (mb.ni > 0) set.add(mb.upload(), 0, 5);
}

// 2. Estructuras de paddock y torre de control FIA (models/paddock/)
function buildProceduralPaddockProps(ctx, set) {
  const { trk, sampleTerrain } = ctx;
  if (
    !trk ||
    !Array.isArray(trk.paddockProps) ||
    trk.paddockProps.length === 0 ||
    typeof trackPos !== "function" ||
    typeof MeshBuilder === "undefined"
  ) {
    return;
  }
  const catalog =
    typeof window !== "undefined" && Array.isArray(window.PADDOCK_MODELS)
      ? window.PADDOCK_MODELS
      : [];
  const mb = new MeshBuilder(4096);
  const pos = new Float64Array(5);

  for (const prop of trk.paddockProps) {
    if (!prop || !Number.isFinite(prop.s)) continue;
    const model = catalog.find((m) => m && m.id === prop.model);
    const p = (model && model.params) || {};
    const type =
      (model && model.type) ||
      (prop.model === "fia_control_tower"
        ? "control_tower"
        : prop.model === "endurance_pit_building"
          ? "endurance_pits"
          : prop.model === "ardennes_chalet"
            ? "chalet"
            : "tent");
    const side = prop.side < 0 ? -1 : 1;
    const d = side * Math.abs(prop.d || 44);

    if (type === "endurance_pits") {
      // Boxes antiguos de resistencia escalonados siguiendo la pendiente (estilo bajada a Eau Rouge)
      const bayCount = prop.bayCount || p.bayCount || 10;
      const bayLen = p.bayLength || 14.0;
      const halfW = (p.depth || 11.0) * 0.5;
      const bH = p.height || 6.4;
      const wallCol = p.wallColor || [0.82, 0.83, 0.84];
      const garCol = p.garageColor || [0.10, 0.11, 0.13];
      const roofCol = p.roofColor || [0.22, 0.24, 0.27];
      const accCol = p.accentColor || [0.80, 0.10, 0.10];
      const strCol = p.stripeColor || [0.92, 0.74, 0.06];

      for (let b = 0; b < bayCount; b++) {
        const sBay = prop.s + (b - (bayCount - 1) * 0.5) * bayLen;
        trackPos(sBay, d, pos);
        const bx = pos[0], bz = pos[2];
        const bGround =
          typeof sampleTerrain === "function"
            ? Math.min(pos[1], sampleTerrain(bx, bz).y)
            : pos[1];
        const by = bGround - 0.8;
        const btx = pos[3], btz = pos[4];
        const bnx = -btz, bnz = btx;
        const halfL = bayLen * 0.5 - 0.12;

        // Cuerpo principal escalonado de la nave (hormigón blanco) + terraza cubierta
        _addOrientedPrism(mb, bx, by, bz, btx, btz, halfL, halfW, 0, bH, wallCol);
        // Techo en voladizo hacia la pista + cornisa roja y amarilla
        const overhangShift = -side * 1.1;
        _addOrientedPrism(
          mb,
          bx + bnx * overhangShift,
          by,
          bz + bnz * overhangShift,
          btx,
          btz,
          halfL + 0.12,
          halfW + 1.2,
          bH,
          bH + 0.65,
          roofCol,
        );
        _addOrientedPrism(
          mb,
          bx + bnx * overhangShift,
          by,
          bz + bnz * overhangShift,
          btx,
          btz,
          halfL + 0.15,
          halfW + 1.25,
          bH + 0.65,
          bH + 0.95,
          b % 2 === 0 ? accCol : strCol,
        );
        // Hueco oscuro de garaje mirando hacia la pista (-side * halfW)
        const faceShift = -side * (halfW - 0.1);
        _addOrientedPrism(
          mb,
          bx + bnx * faceShift,
          by,
          bz + bnz * faceShift,
          btx,
          btz,
          halfL * 0.72,
          0.35,
          0.6,
          3.9,
          garCol,
        );
        // Ventanal superior de terraza/prensa + luz cálida nocturna (mat 6) en el dintel del box
        _addOrientedPrism(
          mb,
          bx + bnx * faceShift,
          by,
          bz + bnz * faceShift,
          btx,
          btz,
          halfL * 0.82,
          0.32,
          4.4,
          5.8,
          [0.09, 0.15, 0.22],
        );
        _addOrientedPrism(
          mb,
          bx + bnx * (-side * (halfW + 0.25)),
          by,
          bz + bnz * (-side * (halfW + 0.25)),
          btx,
          btz,
          halfL * 0.5,
          0.12,
          3.95,
          4.15,
          [1.0, 0.93, 0.76],
          6,
        );
      }
      continue;
    }

    trackPos(prop.s, d, pos);
    const cx = pos[0], cz = pos[2];
    const groundY =
      typeof sampleTerrain === "function"
        ? Math.min(pos[1], sampleTerrain(cx, cz).y)
        : pos[1];
    const cy = groundY - 0.25;
    const tx = pos[3], tz = pos[4];

    if (type === "control_tower") {
      const halfL = (p.width || 9.5) * 0.5;
      const halfW = (p.depth || 9.5) * 0.5;
      const floors = p.floors || 4;
      const floorH = p.floorHeight || 3.8;
      const baseCol = p.baseColor || [0.78, 0.80, 0.82];
      const glassCol = p.glassColor || [0.08, 0.14, 0.22];
      const trimCol = p.trimColor || [0.16, 0.18, 0.21];
      const accCol = p.accentColor || [0.82, 0.10, 0.10];
      const beaconCol = p.beaconColor || [1.0, 0.2, 0.15];

      // Podio base + pisos acristalados con cornisas
      _addOrientedPrism(mb, cx, cy, cz, tx, tz, halfL + 0.6, halfW + 0.6, 0, 1.2, trimCol);
      for (let f = 0; f < floors; f++) {
        const y0 = 1.2 + f * floorH;
        const inset = f === floors - 1 ? -0.55 : 0; // Última planta ligeramente en voladizo
        _addOrientedPrism(mb, cx, cy, cz, tx, tz, halfL - inset, halfW - inset, y0, y0 + 0.95, baseCol);
        _addOrientedPrism(mb, cx, cy, cz, tx, tz, halfL - inset - 0.15, halfW - inset - 0.15, y0 + 0.95, y0 + floorH - 0.35, glassCol);
        _addOrientedPrism(mb, cx, cy, cz, tx, tz, halfL - inset + 0.15, halfW - inset + 0.15, y0 + floorH - 0.35, y0 + floorH, trimCol);
      }
      const roofY = 1.2 + floors * floorH;
      _addOrientedPrism(mb, cx, cy, cz, tx, tz, halfL + 0.7, halfW + 0.7, roofY, roofY + 0.45, accCol);
      // Mástil de comunicaciones + baliza emisiva nocturna (mat 6)
      mb.mat(5).color(0.75, 0.78, 0.82);
      mb.cyl(cx, cy + roofY + 0.4, cz, 0.14, cy + roofY + 6.5, 0.05, 6, true, true);
      mb.mat(6).color(beaconCol[0], beaconCol[1], beaconCol[2]);
      mb.box(cx, cy + roofY + 6.65, cz, 0.42, 0.42, 0.42);
    } else if (type === "chalet") {
      // Chalet alpino de las Ardenas: planta baja de piedra, piso de madera, tejado inclinado de pizarra y ventanas cálidas
      const halfL = (p.width || 13.0) * 0.5;
      const halfW = (p.depth || 9.0) * 0.5;
      const lowH = p.lowerHeight || 3.2;
      const upH = p.upperHeight || 2.8;
      const roofH = p.roofHeight || 3.4;
      const stoneCol = p.stoneColor || [0.76, 0.74, 0.69];
      const timbCol = p.timberColor || [0.34, 0.21, 0.12];
      const roofCol = p.roofColor || [0.20, 0.22, 0.25];
      const winCol = p.windowColor || [1.0, 0.88, 0.62];
      const nx = -tz, nz = tx;

      // Planta baja (piedra) + planta superior (madera oscura) + balcón
      _addOrientedPrism(mb, cx, cy, cz, tx, tz, halfL, halfW, 0, lowH, stoneCol);
      _addOrientedPrism(mb, cx, cy, cz, tx, tz, halfL + 0.25, halfW + 0.25, lowH, lowH + upH, timbCol);
      // Tejado inclinado a dos aguas (3 niveles escalonados de pizarra oscura)
      const r0 = lowH + upH;
      _addOrientedPrism(mb, cx, cy, cz, tx, tz, halfL + 0.8, halfW + 0.9, r0, r0 + roofH * 0.34, roofCol);
      _addOrientedPrism(mb, cx, cy, cz, tx, tz, halfL + 0.6, halfW * 0.66, r0 + roofH * 0.34, r0 + roofH * 0.68, roofCol);
      _addOrientedPrism(mb, cx, cy, cz, tx, tz, halfL + 0.4, halfW * 0.30, r0 + roofH * 0.68, r0 + roofH, roofCol);
      // Chimenea de piedra
      _addOrientedPrism(mb, cx + tx * (halfL * 0.45), cy, cz + tz * (halfL * 0.45), tx, tz, 0.55, 0.55, r0 + roofH * 0.4, r0 + roofH + 1.3, stoneCol);
      // Ventanas cálidas mirando a pista (emisivas en modo noche con mat 6)
      const faceShift = -side * (halfW + 0.18);
      for (const wx of [-halfL * 0.52, 0, halfL * 0.52]) {
        _addOrientedPrism(
          mb,
          cx + tx * wx + nx * faceShift,
          cy,
          cz + tz * wx + nz * faceShift,
          tx,
          tz,
          0.95,
          0.12,
          lowH + 0.65,
          lowH + 2.05,
          winCol,
          6,
        );
      }
    } else {
      // Carpa blanca de paddock / fan zone
      const halfL = (p.width || 12.0) * 0.5;
      const halfW = (p.depth || 8.0) * 0.5;
      const wallH = p.wallHeight || 3.0;
      const roofH = p.roofHeight || 2.2;
      const roofCol = p.roofColor || [0.92, 0.93, 0.94];
      const accCol = p.accentColor || [0.80, 0.10, 0.10];
      const poleCol = p.poleColor || [0.42, 0.44, 0.48];
      const nx = -tz, nz = tx;

      // 4 postes de esquina
      mb.mat(5).color(poleCol[0], poleCol[1], poleCol[2]);
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const px = cx + tx * sx * (halfL - 0.3) + nx * sz * (halfW - 0.3);
          const pz = cz + tz * sx * (halfL - 0.3) + nz * sz * (halfW - 0.3);
          mb.cyl(px, cy, pz, 0.1, cy + wallH, 0.1, 6, true, true);
        }
      }
      // Techo blanco escalonado + faldón de color
      _addOrientedPrism(mb, cx, cy, cz, tx, tz, halfL, halfW, wallH - 0.35, wallH, accCol);
      _addOrientedPrism(mb, cx, cy, cz, tx, tz, halfL, halfW, wallH, wallH + roofH * 0.5, roofCol);
      _addOrientedPrism(mb, cx, cy, cz, tx, tz, halfL * 0.62, halfW * 0.62, wallH + roofH * 0.5, wallH + roofH, roofCol);
    }
  }

  if (mb.ni > 0) set.add(mb.upload(), 0, 5);
}

// 3. Vallas metálicas de seguridad FIA catch-fencing sobre los muros delante de gradas (models/fences/)
function buildProceduralCatchFences(ctx, set) {
  const { trk, railDistanceAt } = ctx;
  if (
    !trk ||
    !Array.isArray(trk.catchFences) ||
    trk.catchFences.length === 0 ||
    typeof trackPos !== "function" ||
    typeof MeshBuilder === "undefined"
  ) {
    return;
  }
  const catalog =
    typeof window !== "undefined" && Array.isArray(window.FENCE_MODELS)
      ? window.FENCE_MODELS
      : [];
  const mb = new MeshBuilder(4096);
  const posA = new Float64Array(5);
  const posB = new Float64Array(5);

  for (const f of trk.catchFences) {
    if (!f || !Number.isFinite(f.s0) || !Number.isFinite(f.s1)) continue;
    const model = catalog.find((m) => m && m.id === (f.model || "fia_catch_fence"));
    const p = (model && model.params) || {};
    const side = f.side < 0 ? -1 : 1;
    const baseH = p.baseHeight || 1.1;
    const fenceH = p.fenceHeight || 3.1;
    const step = Math.max(3, p.postStep || 5.0);
    const pRad = p.postRadius || 0.05;
    const cableCount = p.cableCount || 5;
    const postCol = p.postColor || [0.42, 0.45, 0.48];
    const cabCol = p.cableColor || [0.62, 0.65, 0.68];

    const span = Math.max(step, f.s1 - f.s0);
    const count = Math.ceil(span / step);
    for (let i = 0; i < count; i++) {
      const sA = f.s0 + (span * i) / count;
      const sB = f.s0 + (span * (i + 1)) / count;
      const offA = railDistanceAt(sA, side);
      const offB = railDistanceAt(sB, side);
      trackPos(sA, side * offA, posA);
      trackPos(sB, side * offB, posB);

      // Poste vertical + brazo superior FIA inclinado 35° hacia la pista (catch-fence)
      const inAx = posA[4] * side, inAz = -posA[3] * side;
      const inBx = posB[4] * side, inBz = -posB[3] * side;
      const topAy = posA[1] + baseH + fenceH;
      const topBy = posB[1] + baseH + fenceH;
      const cantLen = 0.72;
      const cantY = 0.55;

      mb.mat(5).color(postCol[0], postCol[1], postCol[2]);
      mb.cyl(posA[0], posA[1] + baseH, posA[2], pRad, topAy, pRad * 0.85, 5, false, true);
      mb.tube(
        [
          [posA[0], topAy, posA[2]],
          [posA[0] + inAx * cantLen, topAy + cantY, posA[2] + inAz * cantLen],
        ],
        pRad * 0.8,
        4,
      );

      // Cables horizontales de retención + cable superior en el voladizo inclinado
      mb.mat(5).color(cabCol[0], cabCol[1], cabCol[2]);
      for (let c = 1; c <= cableCount; c++) {
        const yOff = baseH + (fenceH * c) / cableCount;
        mb.tube(
          [
            [posA[0], posA[1] + yOff, posA[2]],
            [posB[0], posB[1] + yOff, posB[2]],
          ],
          0.028,
          4,
        );
      }
      mb.tube(
        [
          [posA[0] + inAx * cantLen, topAy + cantY, posA[2] + inAz * cantLen],
          [posB[0] + inBx * cantLen, topBy + cantY, posB[2] + inBz * cantLen],
        ],
        0.03,
        4,
      );
    }
  }

  if (mb.ni > 0) set.add(mb.upload(), 0, 5);
}

// 4. Vallas publicitarias bajas al borde de pista/muro (models/signage/)
function buildProceduralBillboards(ctx, set) {
  const { trk, railDistanceAt } = ctx;
  if (
    !trk ||
    !Array.isArray(trk.billboards) ||
    trk.billboards.length === 0 ||
    typeof trackPos !== "function" ||
    typeof MeshBuilder === "undefined"
  ) {
    return;
  }
  const catalog =
    typeof window !== "undefined" && Array.isArray(window.SIGNAGE_MODELS)
      ? window.SIGNAGE_MODELS
      : [];
  const mb = new MeshBuilder(2048);
  const pos = new Float64Array(5);

  for (const bb of trk.billboards) {
    if (!bb || !Number.isFinite(bb.s)) continue;
    const model = catalog.find((m) => m && m.id === (bb.model || "trackside_billboard"));
    const p = (model && model.params) || {};
    const side = bb.side < 0 ? -1 : 1;
    const halfL = (bb.length || p.length || 12.0) * 0.5;
    const y0 = p.bottomHeight || 0.35;
    const y1 = p.topHeight || 1.55;
    const halfT = (p.thickness || 0.14) * 0.5;
    const col = bb.color || p.primaryColor || [0.06, 0.34, 0.16];
    const acc = p.secondaryColor || [0.92, 0.74, 0.06];

    const off = railDistanceAt(bb.s, side) - 0.55;
    trackPos(bb.s, side * off, pos);
    _addOrientedPrism(mb, pos[0], pos[1], pos[2], pos[3], pos[4], halfL, halfT, y0, y1, col);
    _addOrientedPrism(mb, pos[0], pos[1], pos[2], pos[3], pos[4], halfL, halfT + 0.02, y1 - 0.22, y1, acc);
  }

  if (mb.ni > 0) set.add(mb.upload(), 0, 5);
}
