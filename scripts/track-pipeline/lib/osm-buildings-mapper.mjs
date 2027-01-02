"use strict";
/**
 * scripts/track-pipeline/lib/osm-buildings-mapper.mjs
 * Traduce los edificios y puentes extraídos de OpenStreetMap (source/osm_buildings.json y
 * source/osm_bridges.json) a estructuras 3D del motor WebGPU respetando TRACK_RULES.md.
 *
 * Responsabilidad Única (SRP):
 * - Mapear el edificio de boxes principal al bloque `pit` (bldS0, bldS1, bldD0, bldD1, nBays).
 * - Mapear gradas OSM a `stands` + `catchFences` con márgenes seguros sobre barL/barR.
 * - Mapear torres de control, chalets, carpas y boxes antiguos a `paddockProps`.
 * - Emitir el resto de edificios reales con su huella poligonal exacta en `osmBuildings`.
 */

const round2 = (v) => Number(v.toFixed(2));

/**
 * Calcula el rango unwrapped [s0, s1] con s0 < s1 soportando cruce por meta (s0 > s1).
 * @param {number} s0 - Inicio del tramo en [0, totalL).
 * @param {number} s1 - Fin del tramo en [0, totalL).
 * @param {number} totalL - Longitud total del circuito en metros.
 * @returns {{ s0: number, s1: number, span: number }}
 */
function unwrapSpan(s0, s1, totalL) {
  const span = (((s1 - s0) % totalL) + totalL) % totalL;
  if (s0 > s1 && span < totalL * 0.5) {
    return { s0: round2(s0 - totalL), s1: round2(s1), span: round2(span) };
  }
  return { s0: round2(s0), s1: round2(s0 + span), span: round2(span) };
}

/**
 * Devuelve el máximo de barL o barR en el rango [s0, s1].
 * @param {Array<number>} barArr - Array de distancias de barrera.
 * @param {number} ds - Paso en metros.
 * @param {number} s0 - Inicio en metros.
 * @param {number} s1 - Fin en metros.
 * @returns {number}
 */
function maxBarBetween(barArr, ds, s0, s1) {
  const n = barArr.length;
  const totalL = n * ds;
  const span = Math.max(ds, (((s1 - s0) % totalL) + totalL) % totalL);
  const steps = Math.max(1, Math.ceil(span / ds));
  let maxB = 0;
  for (let k = 0; k <= steps; k++) {
    const idx = ((Math.round((s0 + k * ds) / ds) % n) + n) % n;
    if (barArr[idx] > maxB) maxB = barArr[idx];
  }
  return maxB;
}

/**
 * Comprueba si un edificio arquitectónico OSM está libre de la calzada y barreras.
 * @param {object} b - Edificio extraído de source/osm_buildings.json.
 * @param {object} c2 - Superficies compiladas (barL, barR).
 * @param {number} ds - Paso longitudinal en metros.
 * @returns {boolean} True si el edificio está fuera de las barreras con margen seguro.
 */
function isOutsideBarriers(b, c2, ds) {
  const barArr = b.side < 0 ? c2.barL : c2.barR;
  let maxBar = maxBarBetween(barArr, ds, b.s0, b.s1);
  const pit = c2 && c2.pit;
  if (pit && Number.isFinite(pit.outerD) && (pit.side < 0 ? -1 : 1) === (b.side < 0 ? -1 : 1)) {
    const totalL = barArr.length * ds;
    const pStart = Number.isFinite(pit.entryS) ? pit.entryS : pit.laneS0;
    const pEnd = Number.isFinite(pit.exitS) ? pit.exitS : pit.laneS1;
    if (Number.isFinite(pStart) && Number.isFinite(pEnd)) {
      const pSpan = (((pEnd - pStart) % totalL) + totalL) % totalL;
      const dMid = (((b.s - pStart) % totalL) + totalL) % totalL;
      const halfL = Math.max(10, (b.length || 0) * 0.5);
      if (dMid <= pSpan + halfL || dMid >= totalL - halfL) {
        maxBar = Math.max(maxBar, Math.abs(pit.outerD));
      }
    }
  }
  return Number.isFinite(b.d0) && b.d0 >= maxBar + 1.2;
}

/**
 * Determina el estilo arquitectónico y tipo de cubierta realistas a partir del nombre/etiquetas OSM.
 * @param {object} b - Edificio extraído de source/osm_buildings.json.
 * @returns {{ style: string, roofShape: string, height: number }}
 */
function resolveRealBuildingStyle(b) {
  const nameL = String(b.name || "").toLowerCase();
  const baseH = Number.isFinite(b.height) ? b.height : 7.5;
  if (/(hotel|motel|auberge|inn|lodge|conciergerie|chalet|ferme|farm|barn|maison|villa|house|casa)/.test(nameL)) {
    return { style: "brick_villa", roofShape: "gabled", height: Math.max(6.2, Math.min(10.5, baseH)) };
  }
  if (/(campus|media|press|medical|vip|welcome|museum|simulation|fan shop|shop|center|centre|hospitality|paddock club|office|tower)/.test(nameL)) {
    return { style: "modern_glass", roofShape: "flat", height: Math.max(7.5, baseH) };
  }
  if (/(karting|kart|garage|box|hangar|atelier|workshop|service|warehouse|depot|scrutineering|tech)/.test(nameL)) {
    return { style: "industrial_hall", roofShape: "flat", height: Math.max(6.5, baseH) };
  }
  return {
    style: b.style || "concrete_office",
    roofShape: b.roofShape || "flat",
    height: baseH,
  };
}

/**
 * Comprueba si un edificio OSM tiene entidad suficiente para renderizarse junto al circuito.
 * Filtra casetas/cobertizos pequeños sin nombre y construcciones demasiado alejadas.
 * @param {object} b - Edificio de source/osm_buildings.json.
 * @returns {boolean} True si el edificio debe incluirse en el circuito compilado.
 */
function isNotableCircuitBuilding(b) {
  const nameL = String(b.name || "").trim().toLowerCase();
  const hasRealName = nameL.length > 0 && !["yes", "building", "house", "roof", "shed", "garage", "toilets"].includes(nameL);
  const area = Number.isFinite(b.area) ? b.area : (b.length || 0) * (b.width || 0);
  if (!Number.isFinite(b.d0) || b.d0 > 85) return false;
  if (hasRealName || b.hasAddress) return area >= 95;
  return area >= 180;
}

/**
 * Mapea los edificios y puentes OSM a las colecciones de mobiliario de Fase 3.
 * @param {Array<object>} osmBuildingsRaw - Lista de edificios de source/osm_buildings.json.
 * @param {Array<object>} osmBridgesRaw - Lista de puentes de source/osm_bridges.json.
 * @param {object} c2 - Superficies compiladas (barL, barR, pit).
 * @param {number} ds - Paso longitudinal en metros.
 * @param {number} totalL - Longitud total del circuito en metros.
 * @returns {{
 *   pitPatch: object | null,
 *   pitBuildingModel: string | null,
 *   standModel: string | null,
 *   stands: Array<object>,
 *   catchFences: Array<object>,
 *   bridges: Array<object>,
 *   paddockProps: Array<object>,
 *   osmBuildings: Array<object>,
 * }}
 */
export function mapOsmBuildingsToFurniture(osmBuildingsRaw, osmBridgesRaw, c2, ds, totalL) {
  const stands = [];
  const catchFences = [];
  const paddockProps = [];
  const osmBuildings = [];
  let pitPatch = null;
  let pitBuildingModel = null;
  let pitBuildingParams = null;
  let bestPitCand = null;

  const list = Array.isArray(osmBuildingsRaw) ? osmBuildingsRaw : [];
  for (const b of list) {
    if (!b || !Number.isFinite(b.s)) continue;
    const kind = b.kind || "circuit_building";

    if (kind === "pit_building") {
      if (!bestPitCand || (b.length || 0) > (bestPitCand.length || 0)) {
        bestPitCand = b;
      }
      continue;
    }

    if (kind === "grandstand") {
      let { s0, s1, span } = unwrapSpan(b.s0, b.s1, totalL);
      // En horquillas cerradas los vértices colapsan en un arco mínimo; usar la longitud real OBB.
      if (Number.isFinite(b.length) && b.length >= 12 && span < b.length * 0.55) {
        s0 = round2(b.s - b.length * 0.5);
        s1 = round2(b.s + b.length * 0.5);
        span = round2(b.length);
      }
      if (span < 12 || span > 420) continue;
      const barArr = b.side < 0 ? c2.barL : c2.barR;
      const maxBar = maxBarBetween(barArr, ds, s0, s1);
      const d0 = round2(Math.max(b.d0 || maxBar + 2.0, maxBar + 1.8));
      const rawDepth = Number.isFinite(b.width) ? b.width : (b.d1 || d0 + 14) - d0;
      const depth = Math.max(10, Math.min(28, rawDepth));
      const d1 = round2(d0 + depth);
      const arch = b.satArch && typeof b.satArch === "object" ? b.satArch : null;
      const isCovered = arch ? arch.covered === true : b.style === "covered_grandstand";
      const modelId = (arch && arch.model) || (isCovered ? "modular_tent_grandstand" : "modular_open_grandstand");
      const rows = Math.max(8, Math.min(24, Math.round(depth / 0.95)));
      const standEntry = {
        name: b.name || "Grandstand",
        model: modelId,
        s0,
        s1,
        d0,
        d1,
        side: b.side < 0 ? -1 : 1,
        straight: true,
        yawOffset: Number.isFinite(b.yawOffset) ? b.yawOffset : 0,
        rows,
        rowDepth: 0.95,
        rowRise: 0.42,
        baseY: 1.2,
      };
      if (arch) {
        standEntry.params = {
          withRoof: arch.withRoof !== false,
          tentRoof: arch.tentRoof === true,
          openBack: arch.openBack === true,
          ...(Array.isArray(arch.roofColor) ? { roofColor: arch.roofColor } : {}),
          ...(Array.isArray(arch.fasciaColor) ? { fasciaColor: arch.fasciaColor } : {}),
          ...(Array.isArray(arch.seatColors) ? { seatColors: arch.seatColors } : {}),
          ...(Array.isArray(arch.concreteColor) ? { concreteColor: arch.concreteColor } : {}),
          ...(Array.isArray(arch.structureColor) ? { structureColor: arch.structureColor } : {}),
        };
      }
      stands.push(standEntry);
      if (d0 < maxBar + 14) {
        catchFences.push({
          model: "fia_catch_fence",
          s0: round2(s0 - 6),
          s1: round2(s1 + 6),
          side: b.side < 0 ? -1 : 1,
        });
      }
      continue;
    }

    if (kind === "control_tower") {
      paddockProps.push({
        name: b.name || "Race Control Tower",
        model: "fia_control_tower",
        s: b.s,
        side: b.side < 0 ? -1 : 1,
        d: round2(Math.max(b.d || 30, b.d0 + 5.0)),
      });
      continue;
    }

    if (kind === "endurance_pit_building") {
      const bayCount = Math.max(4, Math.min(22, Math.round((b.length || 80) / 14)));
      paddockProps.push({
        name: b.name || "Endurance Pit Building",
        model: "endurance_pit_building",
        s: b.s,
        side: b.side < 0 ? -1 : 1,
        d: round2(Math.max(b.d || 28, b.d0 + 5.5)),
        bayCount,
      });
      continue;
    }

    if (kind === "chalet") {
      paddockProps.push({
        name: b.name || "Trackside Chalet",
        model: "ardennes_chalet",
        s: b.s,
        side: b.side < 0 ? -1 : 1,
        d: round2(Math.max(b.d || 32, b.d0 + 4.5)),
        followTerrain: true,
        onEmbankment: true,
      });
      continue;
    }

    if (kind === "tent") {
      const tSide = b.side < 0 ? -1 : 1;
      const tD = round2(Math.max(b.d || 32, b.d0 + 4.5));
      const overlapsTent = paddockProps.some((p) => {
        if (p.model !== "paddock_tent" || p.side !== tSide) return false;
        let dsT = Math.abs(p.s - b.s);
        if (dsT > totalL * 0.5) dsT = totalL - dsT;
        return dsT < 20 && Math.abs(p.d - tD) < 16;
      });
      if (!overlapsTent) {
        paddockProps.push({
          name: b.name || "Hospitality Pavilion",
          model: "paddock_tent",
          s: b.s,
          side: tSide,
          d: tD,
        });
      }
      continue;
    }

    // Edificio arquitectónico con huella poligonal exacta de OpenStreetMap (solo edificios relevantes)
    if (Array.isArray(b.footprint) && b.footprint.length >= 3 && isNotableCircuitBuilding(b)) {
      if (isOutsideBarriers(b, c2, ds)) {
        const arch = resolveRealBuildingStyle(b);
        osmBuildings.push({
          name: b.name || "Circuit Building",
          style: arch.style,
          height: arch.height,
          roofShape: arch.roofShape,
          wallColor: b.wallColor || null,
          roofColor: b.roofColor || null,
          cx: b.cx,
          cz: b.cz,
          length: b.length,
          width: b.width,
          ux: b.ux,
          uz: b.uz,
          s: b.s,
          side: b.side < 0 ? -1 : 1,
          d0: b.d0,
          footprint: b.footprint,
        });
      } else if (b.hasAddress && b.style === "brick_villa") {
        // Casa con dirección postal real rozando una escapatoria de curva -> colocar como chalet fuera del muro
        paddockProps.push({
          name: b.name && b.name !== "yes" ? b.name : "Trackside House",
          model: "ardennes_chalet",
          s: b.s,
          side: b.side < 0 ? -1 : 1,
          d: round2(Math.max(b.d || 34, b.d0 + 5.0)),
          followTerrain: true,
          onEmbankment: true,
        });
      }
    }
  }

  // Configurar edificio de boxes principal desde OSM o desde el pit lane detectado
  const pit = c2?.pit || null;
  if (bestPitCand && pit && Number.isFinite(pit.outerD)) {
    const { s0, s1, span } = unwrapSpan(bestPitCand.s0, bestPitCand.s1, totalL);
    const bldD0 = round2(Math.max(bestPitCand.d0 || 0, Math.abs(pit.outerD) + 1.0));
    const depth = Math.max(13, Math.min(24, (bestPitCand.d1 || bldD0 + 15) - bldD0));
    const pitArch = bestPitCand.satArch && typeof bestPitCand.satArch === "object" ? bestPitCand.satArch : null;
    pitPatch = {
      bldS0: s0,
      bldS1: s1,
      bldD0,
      bldD1: round2(bldD0 + depth),
      nBays: pitArch && Number.isFinite(pitArch.nBays) ? pitArch.nBays : Math.max(10, Math.min(36, Math.round(span / 12))),
      ...(pitArch && Array.isArray(pitArch.pitWallColor) ? { wallColor: pitArch.pitWallColor } : {}),
    };
    pitBuildingModel = "standard_pit_building";
    if (pitArch) {
      pitBuildingParams = {
        upperFloors: pitArch.upperFloors || 1,
        hTotal: pitArch.hTotal || 10.5,
        ...(Array.isArray(pitArch.roofColor) ? { roofColor: pitArch.roofColor } : {}),
        ...(Array.isArray(pitArch.claddingColor) ? { claddingColor: pitArch.claddingColor } : {}),
        ...(Array.isArray(pitArch.upperPillarColor) ? { upperPillarColor: pitArch.upperPillarColor } : {}),
        ...(pitArch.gableRoof ? { gableRoof: true } : {}),
        ...(pitArch.slantedFacade ? { slantedFacade: true } : {}),
        ...(pitArch.podiumOverhang ? { podiumOverhang: true } : {}),
        ...(Number.isFinite(pitArch.podiumS) ? { podiumS: pitArch.podiumS } : {}),
        ...(pitArch.timingTower ? { timingTower: pitArch.timingTower } : {}),
        ...(pitArch.accentCores ? { accentCores: pitArch.accentCores } : {}),
      };
    }
  } else if (pit && Number.isFinite(pit.laneS0) && Number.isFinite(pit.laneS1) && Number.isFinite(pit.outerD)) {
    const { s0, s1, span } = unwrapSpan(pit.laneS0, pit.laneS1, totalL);
    if (span >= 80 && span <= 900) {
      const marginS = Math.min(25, span * 0.08);
      const bldS0 = round2(s0 + marginS);
      const bldS1 = round2(s1 - marginS);
      const bldD0 = round2(Math.abs(pit.outerD) + 1.2);
      pitPatch = {
        bldS0,
        bldS1,
        bldD0,
        bldD1: round2(bldD0 + 15.0),
        nBays: Math.max(10, Math.min(32, Math.round((bldS1 - bldS0) / 13))),
      };
      pitBuildingModel = "standard_pit_building";
    }
  }

  const bridges = (Array.isArray(osmBridgesRaw) ? osmBridgesRaw : []).map((br, idx) => ({
    name: br.name || `Bridge ${idx + 1}`,
    model: br.model || "fia_pedestrian_bridge",
    s: br.s,
    bannerSlot: idx,
  }));

  return {
    pitPatch,
    pitBuildingModel,
    pitBuildingParams,
    standModel: stands.length > 0 ? "modular_tent_grandstand" : null,
    stands,
    catchFences,
    bridges,
    paddockProps,
    osmBuildings,
  };
}
