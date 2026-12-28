#!/usr/bin/env node
"use strict";
/**
 * scripts/track-pipeline/build_track.mjs
 * Orquestador único de compilación y validación de circuitos procedurales.
 *
 * Responsabilidad Única (SRP):
 * - Ejecutar en orden determinista las fases de extracción OSM (Python),
 *   construcción de superficies, mobiliario y compilación final (Node).
 * - Ejecutar el validador geométrico estricto con recortes ampliados de boxes
 *   (pit_entry.png, pit_exit.png, start_finish.png) y la suite npm run test:tracks.
 * - Opcionalmente incrementar window.CACHE_VERSION en index.html tras un build verde.
 */

import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const ROOT = path.resolve(process.cwd());

/**
 * Localiza un ejecutable Python 3.10+ disponible en el sistema (priorizando Homebrew en macOS).
 * @returns {string} Ruta o comando del intérprete Python.
 */
function resolvePythonBin() {
  const candidates = ["/opt/homebrew/bin/python3", "python3.14", "python3.12", "python3.11", "python3"];
  for (const bin of candidates) {
    const res = spawnSync(bin, ["-c", "import sys; assert sys.version_info >= (3, 10)"], { stdio: "ignore" });
    if (res.status === 0) return bin;
  }
  return "python3";
}

/**
 * Parsea los argumentos CLI del orquestador.
 * @param {string[]} argv - Argumentos recibidos tras el nombre del script.
 * @returns {{ trackDir: string, slug: string, runImport: boolean, query: string|null, part: string, strict: boolean, crops: boolean, bumpCache: boolean }}
 */
function parseArgs(argv) {
  let rawTarget = null;
  let runImport = false;
  let bbox = null;
  let biome = "ardennes";
  let trackName = null;
  let part = "2";
  let strict = true;
  let crops = true;
  let bumpCache = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--import") runImport = true;
    else if (arg === "--bbox" && argv[i + 1]) bbox = argv[++i];
    else if (arg === "--biome" && argv[i + 1]) biome = argv[++i];
    else if (arg === "--name" && argv[i + 1]) trackName = argv[++i];
    else if (arg === "--part" && argv[i + 1]) part = argv[++i];
    else if (arg === "--no-strict") strict = false;
    else if (arg === "--no-crops") crops = false;
    else if (arg === "--bump-cache") bumpCache = true;
    else if (!arg.startsWith("-") && !rawTarget) rawTarget = arg;
  }

  if (!rawTarget) {
    console.error(
      "Uso: npm run build:track -- <slug|tracks/slug> [--import --bbox S,W,N,E] [--biome ardennes|parkland|sparse] [--name \"...\"] [--part 1|2] [--no-strict] [--no-crops] [--bump-cache]",
    );
    process.exit(1);
  }
  const trackDir = rawTarget.includes("/") ? rawTarget : path.join("tracks", rawTarget);
  const slug = path.basename(trackDir);
  return { trackDir, slug, runImport, bbox, biome, trackName, part, strict, crops, bumpCache };
}

/**
 * Ejecuta un subproceso de forma síncrona mostrando tiempo de ejecución y abortando si falla.
 * @param {string} label - Nombre legible de la fase.
 * @param {string} cmd - Ejecutable.
 * @param {string[]} args - Argumentos del comando.
 * @returns {number} Duración en milisegundos.
 */
function runStep(label, cmd, args) {
  const t0 = Date.now();
  console.log(`\n▶ ${label}`);
  const res = spawnSync(cmd, args, { cwd: ROOT, stdio: "inherit" });
  const ms = Date.now() - t0;
  if (res.status !== 0) {
    console.error(`\n❌ Fallo en "${label}" (código ${res.status ?? "desconocido"}) tras ${ms} ms.`);
    process.exit(res.status || 1);
  }
  console.log(`✓ ${label} (${ms} ms)`);
  return ms;
}

/**
 * Resuelve la ruta del archivo JSON compilado final en models/tracks/ desde 01_centerline.json.
 * @param {string} trackDir - Carpeta del circuito (ej. tracks/spa-francorchamps).
 * @returns {string} Ruta relativa al JSON compilado.
 */
function resolveCompiledJsonPath(trackDir) {
  const c1Path = path.join(ROOT, trackDir, "01_centerline.json");
  if (fs.existsSync(c1Path)) {
    const c1 = JSON.parse(fs.readFileSync(c1Path, "utf8"));
    const id = (c1.meta && c1.meta.id) || c1.id;
    if (id) return path.join("models", "tracks", `${id}.json`);
  }
  const trackId = path.basename(trackDir).replace(/-/g, "_");
  return path.join("models", "tracks", `${trackId}.json`);
}

/**
 * Incrementa automáticamente window.CACHE_VERSION en index.html tras un build exitoso.
 * @returns {string|null} Nueva versión aplicada o null si no se encontró el patrón.
 */
function bumpIndexCacheVersion() {
  const indexPath = path.join(ROOT, "index.html");
  if (!fs.existsSync(indexPath)) return null;
  const html = fs.readFileSync(indexPath, "utf8");
  let nextVer = null;
  const updated = html.replace(/(window\.CACHE_VERSION\s*=\s*['"][^'"]*?_v)(\d+)(['"])/, (_, p1, num, p3) => {
    nextVer = `v${Number(num) + 1}`;
    return `${p1}${Number(num) + 1}${p3}`;
  });
  if (nextVer && updated !== html) {
    fs.writeFileSync(indexPath, updated, "utf8");
  }
  return nextVer;
}

/**
 * Punto de entrada principal del orquestador.
 * @returns {void}
 */
function main() {
  const opts = parseArgs(process.argv.slice(2));
  const py = resolvePythonBin();
  const absTrackDir = path.join(ROOT, opts.trackDir);
  const tStart = Date.now();

  console.log(`=== Carreras Track Pipeline · ${opts.slug} (Python: ${py}) ===`);

  if (opts.runImport) {
    if (!opts.bbox) {
      console.error("❌ --import requiere --bbox south,west,north,east");
      process.exit(1);
    }
    const trackId = opts.slug.replace(/-/g, "_");
    const impArgs = [
      "scripts/track-pipeline/00_import_osm.py",
      "--id", trackId,
      "--name", opts.trackName || opts.slug.replace(/-/g, " "),
      "--dir", opts.trackDir,
      "--bbox", opts.bbox,
      "--biome", opts.biome,
    ];
    runStep("Fase 0 · Importación OSM + DEM + TUMFTM", py, impArgs);
  }

  if (!fs.existsSync(absTrackDir)) {
    console.error(`❌ No existe la carpeta del circuito: ${opts.trackDir}`);
    process.exit(1);
  }

  const centerlinePath = path.join(absTrackDir, "01_centerline.json");
  if (opts.runImport || !fs.existsSync(centerlinePath)) {
    runStep("Fase 1 · Ingesta de centerline", "node", ["scripts/track-pipeline/01_ingest_centerline.mjs", opts.trackDir]);
  }

  const osmRawPath = path.join(absTrackDir, "source", "osm_raw.json");
  if (fs.existsSync(osmRawPath)) {
    runStep("OSM · Extracción de pit lane 3D", py, ["scripts/track-pipeline/lib/osm_pit_extractor.py", opts.trackDir]);
    runStep("OSM · Extracción de edificios y gradas", py, ["scripts/track-pipeline/lib/osm_buildings_extractor.py", opts.trackDir]);
    runStep("OSM · Extracción de parkings de autocaravanas", py, ["scripts/track-pipeline/lib/osm_camping_extractor.py", opts.trackDir]);
    runStep("OSM · Extracción de densidad y tipo de vegetación", py, ["scripts/track-pipeline/lib/osm_vegetation_extractor.py", opts.trackDir]);
    runStep("OSM · Extracción de viales secundarios decorativos", py, ["scripts/track-pipeline/lib/osm_aux_roads_extractor.py", opts.trackDir]);
  }

  runStep("Fase 2 · Superficies, escapatorias y barreras", "node", ["scripts/track-pipeline/02_build_surfaces.mjs", opts.trackDir]);
  runStep("Fase 3 · Mobiliario, vallas y entorno", "node", ["scripts/track-pipeline/03_populate_furniture.mjs", opts.trackDir]);
  if (fs.existsSync(path.join(absTrackDir, "source", "dem_tiles"))) {
    runStep("DEM · Horneado de rejilla 3D tallada (terrainGrid)", py, [
      "scripts/track-pipeline/lib/osm_terrain_grid.py",
      opts.trackDir,
    ]);
  }
  runStep("Fase 5 · Compilación de circuito y manifest", "node", [
    "scripts/track-pipeline/05_compile_track.mjs",
    opts.trackDir,
    "models/tracks",
    "--part",
    opts.part,
  ]);

  const compiledJson = resolveCompiledJsonPath(opts.trackDir);
  const mapPng = path.join(opts.trackDir, "track_check.png");
  const cropsDir = path.join(opts.trackDir, "diagnostics");
  const valArgs = ["models/tracks/validate_track.py", compiledJson, "--out", mapPng];
  if (opts.strict) valArgs.push("--strict");
  if (opts.crops) valArgs.push("--crops", cropsDir);
  runStep("Validación geométrica 2D + recortes de diagnóstico", py, valArgs);

  runStep("Suite de tests de circuitos (npm run test:tracks)", "npm", ["run", "test:tracks"]);

  const bumped = opts.bumpCache ? bumpIndexCacheVersion() : null;
  const totalSec = ((Date.now() - tStart) / 1000).toFixed(1);
  console.log(`\n✅ Circuito compilado y validado en ${totalSec}s:`);
  console.log(`   - JSON: ${compiledJson}`);
  console.log(`   - Mapa cenital: ${mapPng}`);
  if (opts.crops) console.log(`   - Recortes boxes/meta: ${cropsDir}/{pit_entry,pit_exit,start_finish}.png`);
  if (bumped) console.log(`   - CACHE_VERSION incrementada a ${bumped} en index.html`);
}

main();
