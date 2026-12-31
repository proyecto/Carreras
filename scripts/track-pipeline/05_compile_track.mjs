"use strict";
/**
 * scripts/track-pipeline/05_compile_track.mjs
 * Fase final del pipeline modular de circuitos: ensamblaje del JSON consumido por el motor WebGPU.
 *
 * Responsabilidad Única (SRP):
 * - Leer <trackDir>/01_centerline.json (obligatorio) y las capas opcionales
 *   (02_surfaces.json, 03_terrain.json, 04_furniture.json) cuando existan.
 * - Generar un baseline limpio de Fase 1 (solo pista, elevación y muros suaves, sin props ni árboles)
 *   cuando las capas posteriores todavía no estén definidas.
 * - Escribir models/tracks/<meta.id>.json listo para validación y carga en el simulador.
 * - Registrar o actualizar automáticamente el circuito en <outDir>/manifest.json.
 */

import fs from "node:fs";
import path from "node:path";
import { upsertTrackManifest } from "../lib/tracks/manifest-utils.mjs";

/**
 * Lee un JSON opcional si existe en disco; devuelve null si todavía no ha sido creado.
 * @param {string} filePath - Ruta absoluta o relativa al JSON.
 * @returns {object | null}
 */
function readOptionalJson(filePath) {
  if (!fs.existsSync(filePath)) return null;
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

/**
 * Construye el perfil de superficies limpio de Fase 1 (calzada uniforme, césped y armco suaves).
 * @param {number} n - Número de muestras del trazado.
 * @param {number} hw - Semiancho base de calzada en metros.
 * @param {number} [baseMargin=4.2] - Margen lateral uniforme hasta el muro en metros.
 * @returns {object}
 */
function buildPhase1BaselineSurfaces(n, hw, baseMargin = 4.2) {
  const bar = Number((hw + baseMargin).toFixed(2));
  return {
    roadL: new Array(n).fill(hw),
    roadR: new Array(n).fill(hw),
    barL: new Array(n).fill(bar),
    barR: new Array(n).fill(bar),
    offL: new Array(n).fill(2),
    offR: new Array(n).fill(2),
    gravL: new Array(n).fill(0),
    gravR: new Array(n).fill(0),
    runoffStyleL: new Array(n).fill("grass"),
    runoffStyleR: new Array(n).fill("grass"),
    barrierStyleL: new Array(n).fill("armco"),
    barrierStyleR: new Array(n).fill("armco"),
    foliageDensityL: new Array(n).fill(0),
    foliageDensityR: new Array(n).fill(0),
    bank: new Array(n).fill(0),
    kerbL: new Array(n).fill(0),
    kerbR: new Array(n).fill(0),
  };
}

/**
 * Compila las capas presentes en <trackDir> al archivo final models/tracks/<id>.json.
 * @param {string} trackDir - Carpeta de capas del circuito (ej. tracks/<circuito>).
 * @param {string} [outDir="models/tracks"] - Directorio de salida del JSON compilado.
 * @returns {string} Ruta del JSON compilado.
 */
export function compileTrackPipeline(trackDir, outDir = "models/tracks", options = {}) {
  const part = options.part ?? 2;
  const centerlinePath = path.join(trackDir, "01_centerline.json");
  if (!fs.existsSync(centerlinePath)) {
    throw new Error(`Falta ${centerlinePath}. Ejecuta primero 01_ingest_centerline.mjs.`);
  }

  const c1 = JSON.parse(fs.readFileSync(centerlinePath, "utf8"));
  const c2 = readOptionalJson(path.join(trackDir, "02_surfaces_compiled.json"));
  const c3 =
    readOptionalJson(path.join(trackDir, "03_terrain_compiled.json")) ||
    readOptionalJson(path.join(trackDir, "03_terrain.json"));
  const c4 = part >= 2 ? readOptionalJson(path.join(trackDir, "04_furniture_compiled.json")) : null;

  const meta = c1.meta;
  const n = c1.points.length;
  const baseSurfaces = buildPhase1BaselineSurfaces(n, meta.hw, meta.baseMarginM ?? 4.2);
  const surfaceKeys = Object.keys(baseSurfaces);
  const surfaces = {};
  for (const key of surfaceKeys) {
    surfaces[key] = c2 && Array.isArray(c2[key]) ? c2[key] : baseSurfaces[key];
  }
  if (c3 && Array.isArray(c3.foliageDensityL)) surfaces.foliageDensityL = c3.foliageDensityL;
  if (c3 && Array.isArray(c3.foliageDensityR)) surfaces.foliageDensityR = c3.foliageDensityR;
  if (c3 && Array.isArray(c3.shrubDensityL)) surfaces.shrubDensityL = c3.shrubDensityL;
  if (c3 && Array.isArray(c3.shrubDensityR)) surfaces.shrubDensityR = c3.shrubDensityR;
  if (c3 && Array.isArray(c3.foliageTypeL)) surfaces.foliageTypeL = c3.foliageTypeL;
  if (c3 && Array.isArray(c3.foliageTypeR)) surfaces.foliageTypeR = c3.foliageTypeR;

  const pitMerged = c2?.pit || c4?.pit ? { ...(c2?.pit || {}), ...(c4?.pit || {}) } : {};

  const osmCornerNames = readOptionalJson(path.join(trackDir, "source", "osm_corner_names.json")) || [];
  const resolveCornerName = (c) => {
    if (c.name && c.name.includes("·")) return c.name;
    const sMid = Number.isFinite(c.sApex) ? c.sApex : (c.s0 + c.s1) * 0.5;
    let match = osmCornerNames.find((o) => sMid >= o.s0 - 25 && sMid <= o.s1 + 25);
    if (!match) {
      let best = null;
      let bestDist = 75;
      for (const o of osmCornerNames) {
        const d = Math.min(Math.abs(sMid - o.s0), Math.abs(sMid - o.s1), Math.abs(sMid - o.sMid));
        if (d < bestDist) { bestDist = d; best = o; }
      }
      match = best;
    }
    return match ? `${c.name} · ${match.name}` : c.name;
  };

  const track = {
    id: meta.id,
    name: meta.name,
    subtitle: meta.subtitle,
    specs: meta.specs,
    country: meta.country,
    city: meta.city,
    length: `${meta.targetLength}m`,
    width: `${meta.hw * 2}m`,
    ds: meta.ds,
    hw: meta.hw,
    barrierOffset: meta.barrierOffset ?? Number((meta.hw + 4.2).toFixed(2)),
    kerbColors: meta.kerbColors || [[0.78, 0.08, 0.08], [0.92, 0.92, 0.92]],
    ...surfaces,
    brakingZones: c1.brakingZones || [],
    bridges: c4?.bridges || [],
    paddockProps: c4?.paddockProps || [],
    osmBuildings: c4?.osmBuildings || [],
    catchFences: [...(c2?.catchFences || []), ...(c4?.catchFences || [])],
    embankments: c3?.embankments || [],
    billboards: c4?.billboards || [],
    marshalPosts: c4?.marshalPosts || [],
    signageBanners: c4?.signageBanners || [],
    signageBoards: c4?.signageBoards || [],
    escapeIslands: [...(c2?.escapeIslands || []), ...(c4?.escapeIslands || [])],
    standingCrowds: c4?.standingCrowds || [],
    startS: meta.startS ?? 0,
    startD: meta.startD ?? 0,
    sectors: c1.sectors || [0.33, 0.67],
    treeModels: c3?.treeModels || [],
    points: c1.points,
    corners: c1.corners.map((c) => ({ name: resolveCornerName(c), s0: c.s0, s1: c.s1 })),
    terrain: c3?.terrain || { type: "flat" },
    pit: pitMerged,
    stand: c4?.stand || {},
    stands: c4?.stands || [],
    poses: Array.isArray(c3?.poses) && c3.poses.length >= 3 ? c3.poses : c1.poses,
    ambient: c3?.ambient || { sunYaw: 0.82, sunElev: 0.58 },
    textureCount: 0,
    meshCount: 0,
  };

  const terrainGrid = readOptionalJson(path.join(trackDir, "source", "terrain_grid.json"));
  if (terrainGrid && Array.isArray(terrainGrid.y) && terrainGrid.w > 1 && terrainGrid.h > 1) {
    track.terrainGrid = terrainGrid;
  }
  const auxRoads = readOptionalJson(path.join(trackDir, "source", "osm_aux_roads.json"));
  if (Array.isArray(auxRoads) && auxRoads.length > 0) {
    track.auxiliaryRoads = auxRoads;
  }
  if (c2 && Array.isArray(c2.aiLine) && c2.aiLine.length === n) {
    track.aiLine = c2.aiLine;
  }
  if (Number.isFinite(c4?.startLightsS)) track.startLightsS = c4.startLightsS;
  if (c4?.pitBuildingModel) track.pitBuildingModel = c4.pitBuildingModel;
  if (c4?.pitBuildingParams) track.pitBuildingParams = c4.pitBuildingParams;
  if (c4?.crowdModels) track.crowdModels = c4.crowdModels;
  if (c4?.standModel) track.standModel = c4.standModel;
  if (c4?.standColors) track.standColors = c4.standColors;
  if (Array.isArray(c4?.kerbColors) && c4.kerbColors.length >= 2) track.kerbColors = c4.kerbColors;
  if (Array.isArray(c4?.fiaVergeColor) && c4.fiaVergeColor.length >= 3) track.fiaVergeColor = c4.fiaVergeColor;
  if (c4?.runoffAccentColors) track.runoffAccentColors = c4.runoffAccentColors;
  if (c4?.streetLightModel) track.streetLightModel = c4.streetLightModel;
  if (c4?.caravanPark) track.caravanPark = c4.caravanPark;
  if (Array.isArray(c4?.caravanParks) && c4.caravanParks.length > 0) {
    track.caravanParks = c4.caravanParks;
  }

  // Aplicar capa no destructiva de overrides del Editor 2D (06_editor_overrides.json) si existe
  const editorOv = readOptionalJson(path.join(trackDir, "06_editor_overrides.json"));
  if (editorOv && typeof editorOv === "object") {
    const appliedKeys = [];
    for (const [k, v] of Object.entries(editorOv)) {
      if (k === "pit" && v && typeof v === "object") {
        track.pit = { ...(track.pit || {}), ...v };
      } else {
        track[k] = v;
      }
      appliedKeys.push(k);
    }
    if (appliedKeys.length > 0) {
      console.log(`[Fase 5] Overrides del Editor 2D aplicados (06_editor_overrides.json: ${appliedKeys.join(", ")})`);
    }
  }

  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, `${meta.id}.json`);
  fs.writeFileSync(outPath, `${JSON.stringify(track, null, 2)}\n`);
  const manifestPath = upsertTrackManifest(outDir, track, outPath);
  console.log(
    `[Fase 5] Circuito compilado: ${outPath} (${n} muestras · Parte ${c4 ? "1 + 2 (completo)" : "1 (solo geografía, pista y vegetación)"})`,
  );
  console.log(`[Fase 5] Manifest actualizado: ${manifestPath} (${meta.id})`);
  return outPath;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const positional = [];
  let partArg = 2;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--part1") {
      partArg = 1;
    } else if (args[i] === "--part" && args[i + 1]) {
      partArg = Number(args[++i]) || 2;
    } else if (!args[i].startsWith("--")) {
      positional.push(args[i]);
    }
  }
  const dir = positional[0];
  const rawOut = positional[1] || "models/tracks";
  const outDir = rawOut.endsWith(".json") ? path.dirname(rawOut) : rawOut;
  if (!dir) {
    console.error("Uso: node scripts/track-pipeline/05_compile_track.mjs <trackDir> [outDir] [--part 1|2]");
    process.exit(1);
  }
  compileTrackPipeline(dir, outDir, { part: partArg });
}
