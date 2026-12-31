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
  const bridgeBanners = [];

  for (let bIdx = 0; bIdx < trk.bridges.length; bIdx++) {
    const br = trk.bridges[bIdx];
    if (!br || !Number.isFinite(br.s)) continue;
    const model = catalog.find((m) => m && m.id === br.model);
    const p = (model && model.params) || {};
    const type = (model && model.type) || (br.model === "concrete_oval_bridge" ? "concrete_oval_bridge" : br.model === "fia_pedestrian_bridge" ? "pedestrian_bridge" : "sponsor_gantry");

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

    if (type === "concrete_oval_bridge") {
      const concCol = br.bodyColor || [0.56, 0.56, 0.54];
      _addOrientedPrism(mb, cx, cy, cz, tx, tz, 4.8, halfSpan + 3.2, clearH, clearH + 2.4, concCol);
      _addOrientedPrism(mb, cx, cy, cz, tx, tz, 5.1, halfSpan + 3.4, clearH + 2.4, clearH + 3.4, [0.36, 0.36, 0.35]);
      for (const side of [-1, 1]) _addOrientedPrism(mb, cx + nx * side * (halfSpan + 1.4), cy, cz + nz * side * (halfSpan + 1.4), tx, tz, 4.6, 1.8, -1.5, clearH + 0.2, concCol);
    } else if (type === "pedestrian_bridge") {
      const halfD = (p.deckDepth || 4.2) * 0.5;
      const deckH = p.deckHeight || 3.1;
      const bodyCol = br.bodyColor || p.bodyColor || [0.16, 0.18, 0.21];
      const glassCol = br.glassColor || p.glassColor || [0.10, 0.17, 0.24];
      const accCol = br.accentColor || p.accentColor || [0.82, 0.11, 0.11];
      const strCol = br.stripeColor || p.stripeColor || [0.92, 0.74, 0.06];
      // Estructura principal inferior y techo
      _addOrientedPrism(mb, cx, cy, cz, tx, tz, halfD, halfSpan + 0.6, clearH, clearH + 0.85, bodyCol);
      _addOrientedPrism(mb, cx, cy, cz, tx, tz, halfD + 0.15, halfSpan + 0.7, clearH + deckH - 0.55, clearH + deckH, bodyCol);
      // Franja acristalada panorámica central
      _addOrientedPrism(mb, cx, cy, cz, tx, tz, halfD - 0.06, halfSpan + 0.3, clearH + 0.85, clearH + deckH - 0.55, glassCol);
      // Bandas roja y amarilla FIA + cartel texturizado sobre el faldón del puente
      _addOrientedPrism(mb, cx, cy, cz, tx, tz, halfD + 0.08, halfSpan + 0.65, clearH + 0.12, clearH + 0.42, accCol);
      _addOrientedPrism(mb, cx, cy, cz, tx, tz, halfD + 0.08, halfSpan + 0.65, clearH + 0.46, clearH + 0.66, strCol);
      bridgeBanners.push({
        cx, cy, cz, tx, tz,
        halfD: halfD + 0.12,
        halfW: halfSpan - 0.6,
        y0: clearH + 0.72,
        y1: clearH + deckH - 0.45,
        slot: br.bannerSlot != null ? br.bannerSlot : bIdx,
      });
    } else {
      // Arco ligero de sector / publicidad con rótulo texturizado nítido
      const halfD = (p.bannerDepth || 0.75) * 0.5;
      const banH = p.bannerHeight || 1.65;
      const banCol = br.color || p.bannerColor || [0.06, 0.34, 0.16];
      const accCol = p.accentColor || [0.92, 0.74, 0.06];
      const trimCol = p.trimColor || [0.80, 0.10, 0.10];
      _addOrientedPrism(mb, cx, cy, cz, tx, tz, halfD, halfSpan + 0.4, clearH, clearH + banH, banCol);
      _addOrientedPrism(mb, cx, cy, cz, tx, tz, halfD + 0.05, halfSpan + 0.45, clearH + banH - 0.20, clearH + banH, accCol);
      _addOrientedPrism(mb, cx, cy, cz, tx, tz, halfD + 0.05, halfSpan + 0.45, clearH, clearH + 0.16, trimCol);
      // Tira LED nocturna discreta (mat 6) en el borde inferior del arco
      _addOrientedPrism(mb, cx, cy, cz, tx, tz, halfD + 0.07, halfSpan - 1.2, clearH - 0.08, clearH + 0.04, [1.0, 0.96, 0.86], 6);
      bridgeBanners.push({
        cx, cy, cz, tx, tz,
        halfD: halfD + 0.04,
        halfW: halfSpan + 0.2,
        y0: clearH + 0.14,
        y1: clearH + banH - 0.14,
        slot: br.bannerSlot != null ? br.bannerSlot : bIdx,
      });
    }
  }

  if (mb.ni > 0 && set) set.add(mb.upload(), 0, 5);
  if (bridgeBanners.length > 0 && typeof buildProceduralTexturedBridgeBanners === "function") {
    buildProceduralTexturedBridgeBanners(bridgeBanners, set, trk.signageBanners);
  }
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
  const chaletsToBuild = [];
  const trucksToBuild = [];
  const towersToBuild = [];
  const enduranceBaysToBuild = [];
  const tentsToBuild = [];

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
            : prop.model === "team_truck"
              ? "team_truck"
              : "tent");
    const side = prop.side < 0 ? -1 : 1;
    const d = side * Math.abs(prop.d || 44);

    if (type === "endurance_pits") {
      // Boxes antiguos de resistencia escalonados siguiendo la pendiente (texturizados en 1 draw call)
      const bayCount = prop.bayCount || p.bayCount || 10;
      const bayLen = p.bayLength || 14.0;
      const halfW = (p.depth || 11.0) * 0.5;
      const bH = p.height || 6.4;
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
        const halfL = bayLen * 0.5 - 0.08;
        enduranceBaysToBuild.push({ bx, by, bz, btx, btz, halfL, halfW, bH });
        // Luz cálida nocturna (mat 6) en el dintel de cada garaje
        _addOrientedPrism(
          mb,
          bx + bnx * (-side * (halfW + 0.12)),
          by,
          bz + bnz * (-side * (halfW + 0.12)),
          btx,
          btz,
          halfL * 0.45,
          0.10,
          3.9,
          4.08,
          [1.0, 0.93, 0.76],
          6,
        );
      }
      continue;
    }

    trackPos(prop.s, d, pos);
    const cx = pos[0], cz = pos[2];
    const terrainY =
      typeof sampleTerrain === "function" ? sampleTerrain(cx, cz).y : pos[1];
    const groundY =
      type === "chalet" || prop.followTerrain
        ? terrainY
        : Math.min(pos[1], terrainY);
    const cy = groundY - 0.25 + (prop.yOffset || 0);
    const tx = pos[3], tz = pos[4];

    if (type === "control_tower") {
      const halfL = (p.width || 9.5) * 0.5;
      const halfW = (p.depth || 9.5) * 0.5;
      const floors = p.floors || 4;
      const floorH = p.floorHeight || 3.8;
      const totalH = 1.2 + floors * floorH;
      const beaconCol = p.beaconColor || [1.0, 0.2, 0.15];
      towersToBuild.push({ cx, cy, cz, tx, tz, halfL, halfW, totalH });
      // Mástil de comunicaciones + baliza emisiva nocturna (mat 6) sobre la torre texturizada
      mb.mat(5).color(0.75, 0.78, 0.82);
      mb.cyl(cx, cy + totalH + 0.3, cz, 0.14, cy + totalH + 6.5, 0.05, 6, true, true);
      mb.mat(6).color(beaconCol[0], beaconCol[1], beaconCol[2]);
      mb.box(cx, cy + totalH + 6.65, cz, 0.42, 0.42, 0.42);
    } else if (type === "team_truck") {
      trucksToBuild.push({
        cx,
        cy: cy + 0.25,
        cz,
        tx,
        tz,
        trailerLength: p.trailerLength || 12.2,
        cabLength: p.cabLength || 2.8,
        width: p.width || 2.6,
        trailerHeight: p.trailerHeight || 3.9,
        cabHeight: p.cabHeight || 3.25,
        color: prop.color || [0.92, 0.92, 0.94],
      });
    } else if (type === "chalet") {
      // Recolectar chalets para renderizarlos juntos en 1 solo draw call con textura 512x512 y tejado inclinado real.
      // Muestrear las 4 esquinas para añadir un zócalo de cimentación de piedra que ancle la casa en laderas.
      const halfL = (p.width || 13.0) * 0.5;
      const halfW = (p.depth || 9.0) * 0.5;
      let minCornerY = groundY;
      if (typeof sampleTerrain === "function") {
        const cnx = -tz, cnz = tx;
        for (const sl of [-1, 1]) {
          for (const sw of [-1, 1]) {
            const ex = cx + tx * (sl * halfL) + cnx * (sw * halfW);
            const ez = cz + tz * (sl * halfL) + cnz * (sw * halfW);
            const ey = sampleTerrain(ex, ez).y;
            if (ey < minCornerY) minCornerY = ey;
          }
        }
      }
      const foundationDepth = Math.max(1.2, cy - minCornerY + 1.8);
      chaletsToBuild.push({
        cx,
        cy,
        cz,
        tx,
        tz,
        halfL,
        halfW,
        wallH: (p.lowerHeight || 3.2) + (p.upperHeight || 2.8),
        roofH: p.roofHeight || 3.4,
        foundationDepth,
        variant: prop.variant || "brown",
      });
    } else {
      // Pabellón / Carpa Hospitality VIP fotorrealista con cubierta tensada a 4 aguas (1 draw call)
      tentsToBuild.push({
        cx,
        cy: cy + 0.22,
        cz,
        tx,
        tz,
        halfL: (p.width || 13.5) * 0.5,
        halfW: (p.depth || 9.0) * 0.5,
        wallH: p.wallHeight || 3.4,
        roofH: p.roofHeight || 2.1,
      });
    }
  }

  if (mb.ni > 0 && set) set.add(mb.upload(), 0, 5);
  if (chaletsToBuild.length > 0 && typeof buildProceduralTexturedChalets === "function") {
    buildProceduralTexturedChalets(chaletsToBuild, set);
  }
  if (trucksToBuild.length > 0 && typeof buildProceduralTexturedTrucks === "function") {
    buildProceduralTexturedTrucks(trucksToBuild, set);
  }
  if (towersToBuild.length > 0 && typeof buildProceduralTexturedTowers === "function") {
    buildProceduralTexturedTowers(towersToBuild, set);
  }
  if (enduranceBaysToBuild.length > 0 && typeof buildProceduralTexturedEndurancePits === "function") {
    buildProceduralTexturedEndurancePits(enduranceBaysToBuild, set);
  }
  if (tentsToBuild.length > 0 && typeof buildProceduralTexturedTents === "function") {
    buildProceduralTexturedTents(tentsToBuild, set);
  }
}

// 3. Vallas metálicas de seguridad FIA catch-fencing sobre los muros delante de gradas y curvas con boxes (models/fences/)
function buildProceduralCatchFences(ctx, set) {
  const { trk, n, railDistanceAt, roadEdgeAt, barEdgeAt } = ctx;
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
  const dsVal = trk.ds || 4;
  const mb = new MeshBuilder(4096);
  const posA = new Float64Array(5);
  const posB = new Float64Array(5);
  const offsetAt = (f, sVal, side) => {
    if (Number.isFinite(f.d)) return f.d;
    if (Number.isFinite(f.useRoadMargin) && typeof roadEdgeAt === "function") {
      const idx = ((Math.round(sVal / dsVal) % n) + n) % n;
      const rD = roadEdgeAt(idx, side) + f.useRoadMargin;
      const bD = typeof barEdgeAt === "function" ? barEdgeAt(idx, side) : rD;
      return Math.min(bD, rD);
    }
    return railDistanceAt(sVal, side);
  };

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
    const wallPts = f.withWall ? [] : null;
    for (let i = 0; i < count; i++) {
      const sA = f.s0 + (span * i) / count;
      const sB = f.s0 + (span * (i + 1)) / count;
      const offA = offsetAt(f, sA, side);
      const offB = offsetAt(f, sB, side);
      trackPos(sA, side * offA, posA);
      trackPos(sB, side * offB, posB);
      if (wallPts) {
        if (i === 0) wallPts.push([posA[0], posA[1], posA[2]]);
        wallPts.push([posB[0], posB[1], posB[2]]);
      }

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
      // Malla vertical fina (varillas intermedias para el efecto visual de reja metálica)
      for (let sub = 1; sub <= 2; sub++) {
        const ft = sub / 3;
        const mx = posA[0] + (posB[0] - posA[0]) * ft;
        const my = posA[1] + (posB[1] - posA[1]) * ft;
        const mz = posA[2] + (posB[2] - posA[2]) * ft;
        mb.cyl(mx, my + baseH, mz, 0.016, my + baseH + fenceH, 0.016, 4, false, false);
      }
    }
    if (wallPts && wallPts.length >= 2) {
      mb.mat(5, 228, 0, 0).color(0.86, 0.86, 0.84).sweep(
        wallPts,
        [[-0.22, 0.0], [0.22, 0.0], [0.20, baseH], [-0.20, baseH]],
        { closedProfile: true },
      );
    }
  }

  if (mb.ni > 0 && set) set.add(mb.upload(), 0, 5);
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
  const texturedBoards = [];

  for (let bIdx = 0; bIdx < trk.billboards.length; bIdx++) {
    const bb = trk.billboards[bIdx];
    if (!bb || !Number.isFinite(bb.s)) continue;
    const model = catalog.find((m) => m && m.id === (bb.model || "trackside_billboard"));
    const p = (model && model.params) || {};
    const side = bb.side < 0 ? -1 : 1;
    const halfL = (bb.length || p.length || 12.0) * 0.5;
    const y0 = Math.max(0.55, p.bottomHeight || 0.55);
    const y1 = Math.max(y0 + 1.15, p.topHeight || 1.75);
    const halfT = (p.thickness || 0.14) * 0.5;
    const frameCol = [0.14, 0.16, 0.19];

    // Siempre detrás del guardarraíl Armco / muro (+0.55 m), nunca delante en la hierba interior
    const off = railDistanceAt(bb.s, side) + 0.55;
    trackPos(bb.s, side * off, pos);
    _addOrientedPrism(mb, pos[0], pos[1], pos[2], pos[3], pos[4], halfL, halfT, y0, y1, frameCol);
    texturedBoards.push({
      cx: pos[0], cy: pos[1], cz: pos[2],
      tx: pos[3], tz: pos[4],
      side, halfL, halfT, y0, y1,
      slot: bb.bannerSlot != null ? bb.bannerSlot : bIdx,
    });
  }

  if (mb.ni > 0 && set) set.add(mb.upload(), 0, 5);
  if (texturedBoards.length > 0 && typeof buildProceduralTexturedBillboards === "function") {
    buildProceduralTexturedBillboards(texturedBoards, set, trk.signageBoards);
  }
}
