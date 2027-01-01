"use strict";
/**
 * scripts/track-pipeline/03_populate_furniture.mjs
 * Fase 3 del pipeline modular de circuitos: biomas/vegetación, taludes, packs de branding,
 * colocación automática por reglas y overrides de mobiliario (boxes, gradas, comisarios,
 * vallas publicitarias, puentes y edificios de paddock).
 *
 * Responsabilidad Única (SRP):
 * - Leer <trackDir>/01_centerline.json, 02_surfaces_compiled.json y las capas opcionales
 *   03_terrain.json y 04_furniture.json.
 * - Resolver biomas de árboles (models/trees/biomes.json) y packs de publicidad
 *   (models/branding/<pack>.json) desacoplados del circuito.
 * - Auto-colocar casetas de comisarios y vallas publicitarias según curvas/frenadas, y validar
 *   márgenes de seguridad contra barL/barR según models/tracks/TRACK_RULES.md.
 * - Escribir <trackDir>/03_terrain_compiled.json y <trackDir>/04_furniture_compiled.json.
 */

import fs from "node:fs";
import path from "node:path";
import { mapOsmBuildingsToFurniture } from "./lib/osm-buildings-mapper.mjs";
import { trimEmbankmentsAgainstWorld } from "./lib/embankment-trimmer.mjs";
import { deriveAutoBridges, deriveAutoStandingCrowds, deriveAuxRoadCatchFences } from "./lib/furniture-auto.mjs";
import {
  evaluateFoliage,
  deriveAutoMarshalPosts,
  deriveAutoBillboards,
  resolvePaddockProps,
  derivePitCornerCatchFences,
  normalizeStand,
} from "./lib/furniture-helpers.mjs";

const round2 = (v) => Number(v.toFixed(2));

/**
 * Lee un JSON si existe en disco; en caso contrario devuelve fallback.
 * @param {string} filePath - Ruta al archivo JSON.
 * @param {object} [fallback={}] - Valor por defecto.
 * @returns {object}
 */
function readJsonOr(filePath, fallback = {}) {
  if (!fs.existsSync(filePath)) return fallback;
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

/**
 * Ejecuta la Fase 3 sobre <trackDir> y escribe 03_terrain_compiled.json y 04_furniture_compiled.json.
 * @param {string} trackDir - Ruta a la carpeta del circuito (ej. tracks/<circuito>).
 * @returns {{ terrainOut: string, furnitureOut: string }}
 */
export function populateFurniture(trackDir) {
  const c1 = JSON.parse(fs.readFileSync(path.join(trackDir, "01_centerline.json"), "utf8"));
  const c2 = JSON.parse(fs.readFileSync(path.join(trackDir, "02_surfaces_compiled.json"), "utf8"));
  const tCfg = readJsonOr(path.join(trackDir, "03_terrain.json"), {});
  const fCfg = readJsonOr(path.join(trackDir, "04_furniture.json"), {});

  const n = c1.points.length;
  const ds = c1.meta.ds || 4;
  const totalL = n * ds;

  // 1. Terreno, bioma y vegetación (prioriza capas ricas de osm_vegetation.json si existen)
  const biomes = readJsonOr("models/trees/biomes.json", {});
  const biomeTrees = tCfg.biome && biomes[tCfg.biome] ? biomes[tCfg.biome].treeModels : [];
  const treeModels = Array.isArray(tCfg.treeModels) && tCfg.treeModels.length > 0 ? tCfg.treeModels : biomeTrees;
  const osmVeg = readJsonOr(path.join(trackDir, "source", "osm_vegetation.json"), null);
  const baseFol = evaluateFoliage(tCfg.foliage || {}, c2, n, ds);
  const useOsmVeg =
    osmVeg &&
    Array.isArray(osmVeg.foliageDensityL) &&
    osmVeg.foliageDensityL.length === n &&
    Array.isArray(osmVeg.foliageDensityR) &&
    osmVeg.foliageDensityR.length === n;
  const foliageDensityL = useOsmVeg ? osmVeg.foliageDensityL.slice() : baseFol.foliageDensityL;
  const foliageDensityR = useOsmVeg ? osmVeg.foliageDensityR.slice() : baseFol.foliageDensityR;
  const shrubDensityL =
    useOsmVeg && Array.isArray(osmVeg.shrubDensityL) && osmVeg.shrubDensityL.length === n
      ? osmVeg.shrubDensityL.slice()
      : new Array(n).fill(0);
  const shrubDensityR =
    useOsmVeg && Array.isArray(osmVeg.shrubDensityR) && osmVeg.shrubDensityR.length === n
      ? osmVeg.shrubDensityR.slice()
      : new Array(n).fill(0);
  const foliageTypeL =
    useOsmVeg && Array.isArray(osmVeg.foliageTypeL) && osmVeg.foliageTypeL.length === n
      ? osmVeg.foliageTypeL.slice()
      : new Array(n).fill(0);
  const foliageTypeR =
    useOsmVeg && Array.isArray(osmVeg.foliageTypeR) && osmVeg.foliageTypeR.length === n
      ? osmVeg.foliageTypeR.slice()
      : new Array(n).fill(0);
  for (let i = 0; i < n; i++) {
    if (c2.barrierStyleL && c2.barrierStyleL[i] === "none") { foliageDensityL[i] = 0; shrubDensityL[i] = 0; }
    if (c2.barrierStyleR && c2.barrierStyleR[i] === "none") { foliageDensityR[i] = 0; shrubDensityR[i] = 0; }
    if (c2.barL && c2.roadL && c2.barL[i] < c2.roadL[i] + 1.5) foliageDensityL[i] = Math.min(foliageDensityL[i], 0.45);
    if (c2.barR && c2.roadR && c2.barR[i] < c2.roadR[i] + 1.5) foliageDensityR[i] = Math.min(foliageDensityR[i], 0.45);
  }

  const osmEmbankments = readJsonOr(path.join(trackDir, "source", "osm_embankments.json"), []);
  const escapeIslands = Array.isArray(c2.escapeIslands) ? c2.escapeIslands : [];
  const rawEmbankments = [...(Array.isArray(osmEmbankments) ? osmEmbankments : []), ...(tCfg.embankments || [])];

  // 2. Branding pack desacoplado (models/branding/<pack>.json)
  const packId = fCfg.brandingPack || "fia_gt3";
  const brandPack = readJsonOr(path.join("models/branding", `${packId}.json`), {});
  const signageBanners = fCfg.signageBanners || brandPack.signageBanners || [];
  const signageBoards = fCfg.signageBoards || brandPack.signageBoards || [];

  // 3. Edificios, gradas, boxes, campings y puentes automáticos desde OSM + overrides de 04_furniture.json
  const osmBuildingsRaw = readJsonOr(path.join(trackDir, "source", "osm_buildings.json"), []);
  const osmBridgesRaw = readJsonOr(path.join(trackDir, "source", "osm_bridges.json"), []);
  const osmCaravanParksRaw = readJsonOr(path.join(trackDir, "source", "osm_caravan_parks.json"), []);
  const autoCaravanParks = Array.isArray(osmCaravanParksRaw) ? osmCaravanParksRaw : [];
  const autoCaravanPark = autoCaravanParks.length > 0 ? autoCaravanParks[0] : null;
  const osmMapped =
    fCfg.autoRules?.buildings !== false
      ? mapOsmBuildingsToFurniture(osmBuildingsRaw, osmBridgesRaw, c2, ds, totalL)
      : { pitPatch: null, pitBuildingModel: null, standModel: null, stands: [], catchFences: [], bridges: [], paddockProps: [], osmBuildings: [] };

  const marshalPosts =
    Array.isArray(fCfg.marshalPosts) && fCfg.marshalPosts.length > 0
      ? fCfg.marshalPosts
      : fCfg.autoRules?.marshalPosts !== false
        ? deriveAutoMarshalPosts(c1.brakingZones, c1.corners, totalL)
        : [];
  const billboards =
    Array.isArray(fCfg.billboards) && fCfg.billboards.length > 0
      ? fCfg.billboards
      : fCfg.autoRules?.billboards !== false
        ? deriveAutoBillboards(c1.corners, totalL, signageBanners.length)
        : [];

  const stand =
    fCfg.stand && Object.keys(fCfg.stand).length > 0
      ? normalizeStand(fCfg.stand, c2, ds, c1.meta.startS || 0)
      : {};
  const rawStands =
    Array.isArray(fCfg.stands) && fCfg.stands.length > 0 ? fCfg.stands : osmMapped.stands;
  const stands = rawStands.map((st) => normalizeStand(st, c2, ds, 0));
  const rawProps =
    Array.isArray(fCfg.paddockProps) && fCfg.paddockProps.length > 0
      ? fCfg.paddockProps
      : osmMapped.paddockProps;
  const paddockProps = resolvePaddockProps(rawProps, c1.corners, c2, ds);
  const autoBridges = deriveAutoBridges(c1.corners, totalL, c2.pit);
  const bridges = Array.isArray(fCfg.bridges) && fCfg.bridges.length > 0 ? fCfg.bridges : [...osmMapped.bridges, ...autoBridges];
  const osmFencesRaw = readJsonOr(path.join(trackDir, "source", "osm_catch_fences.json"), []);
  const auxRoadsRaw = readJsonOr(path.join(trackDir, "source", "osm_aux_roads.json"), []);
  const pitCornerFences = derivePitCornerCatchFences(c1.corners, c2.pit, c1.points, c2, ds);
  const auxFences = deriveAuxRoadCatchFences(auxRoadsRaw, c1.points, ds);
  const catchFences = [
    ...(osmMapped.catchFences || []),
    ...(Array.isArray(osmFencesRaw) ? osmFencesRaw : []),
    ...pitCornerFences,
    ...auxFences,
    ...(Array.isArray(fCfg.catchFences) ? fCfg.catchFences : []),
  ];
  const standingCrowds = Array.isArray(fCfg.standingCrowds) && fCfg.standingCrowds.length > 0 ? fCfg.standingCrowds : deriveAutoStandingCrowds(c1.corners, c2, ds, totalL, c2.pit);
  const osmBuildings =
    Array.isArray(fCfg.osmBuildings) && fCfg.osmBuildings.length > 0
      ? fCfg.osmBuildings
      : osmMapped.osmBuildings;
  const pitMerged =
    osmMapped.pitPatch || fCfg.pit
      ? { ...(osmMapped.pitPatch || {}), ...(fCfg.pit || {}) }
      : null;

  // Recortar taludes contra gradas, carreteras/boxes, búnkers/edificios y escapatorias
  const embankments = trimEmbankmentsAgainstWorld({
    rawEmbankments,
    points: c1.points,
    c2,
    ds,
    stands,
    stand,
    osmBuildings,
    paddockProps,
    pit: c2.pit,
    escapeIslands,
  });
  const terrainCompiled = {
    schemaVersion: 1,
    phase: 3,
    terrain: tCfg.terrain || { type: "flat" },
    ambient: tCfg.ambient || { sunYaw: 0.82, sunElev: 0.58 },
    treeModels,
    foliageDensityL,
    foliageDensityR,
    shrubDensityL,
    shrubDensityR,
    foliageTypeL,
    foliageTypeR,
    embankments,
  };
  const terrainOut = path.join(trackDir, "03_terrain_compiled.json");
  fs.writeFileSync(terrainOut, `${JSON.stringify(terrainCompiled, null, 2)}\n`);

  const furnitureCompiled = {
    schemaVersion: 1,
    phase: 3,
    pit: pitMerged,
    startLightsS: fCfg.startLightsS ?? null,
    pitBuildingModel: fCfg.pitBuildingModel || tCfg.pitBuildingModel || osmMapped.pitBuildingModel || null,
    pitBuildingParams: fCfg.pitBuildingParams || tCfg.pitBuildingParams || osmMapped.pitBuildingParams || null,
    crowdModels: fCfg.crowdModels || [],
    standModel: fCfg.standModel || osmMapped.standModel || null,
    standColors: fCfg.standColors || tCfg.standColors || null,
    streetLightModel: fCfg.streetLightModel || null,
    stand,
    stands,
    bridges,
    catchFences,
    paddockProps,
    osmBuildings,
    marshalPosts,
    billboards,
    signageBanners,
    signageBoards,
    standingCrowds,
    kerbColors: fCfg.kerbColors || tCfg.kerbColors || null,
    fiaVergeColor: fCfg.fiaVergeColor || tCfg.fiaVergeColor || null,
    runoffAccentColors: fCfg.runoffAccentColors || tCfg.runoffAccentColors || null,
    caravanPark: fCfg.caravanPark || autoCaravanPark || null,
    caravanParks:
      Array.isArray(fCfg.caravanParks) && fCfg.caravanParks.length > 0
        ? fCfg.caravanParks
        : fCfg.caravanPark
          ? [fCfg.caravanPark]
          : autoCaravanParks,
  };
  const furnitureOut = path.join(trackDir, "04_furniture_compiled.json");
  fs.writeFileSync(furnitureOut, `${JSON.stringify(furnitureCompiled, null, 2)}\n`);

  console.log(
    `[Fase 3] Entorno y mobiliario generados: bioma=${tCfg.biome || "custom"} (${treeModels.length} especies) · branding=${packId} · comisarios=${marshalPosts.length} · vallas=${billboards.length} · gradas=${stands.length + (stand.s0 !== undefined ? 1 : 0)} · puentes=${bridges.length} · props=${paddockProps.length} · edificiosOSM=${osmBuildings.length}`,
  );
  return { terrainOut, furnitureOut };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const dir = process.argv[2];
  if (!dir) {
    console.error("Uso: node scripts/track-pipeline/03_populate_furniture.mjs <trackDir>");
    process.exit(1);
  }
  populateFurniture(dir);
}
