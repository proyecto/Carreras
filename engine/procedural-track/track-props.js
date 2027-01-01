"use strict";
/**
 * track-props.js - Constructores genéricos 3D impulsados por catálogos de models/.
 * Responsabilidad Única (SRP):
 * - Construir puentes peatonales, puentes de hormigón y arcos publicitarios sobre pista.
 * - Construir torres de control, boxes antiguos, carpas, vallas FIA y cartelería trackside.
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

// buildProceduralCatchFences y buildProceduralBillboards extraídos a engine/procedural-track/track-props-fences.js (SRP).
