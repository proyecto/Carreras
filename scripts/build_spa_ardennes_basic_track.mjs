"use strict";
/**
 * scripts/build_spa_ardennes_basic_track.mjs
 * Punto de entrada para compilar Spa-Francorchamps mediante el pipeline en 2 Partes.
 *
 * Responsabilidad Única (SRP):
 * - Ejecutar Parte 1 (geografía, pista, superficies, taludes y vegetación) y, solo cuando
 *   exista 04_furniture.json activo, compilar también la Parte 2 (edificios y mobiliario).
 */

import fs from "node:fs";
import path from "node:path";
import { ingestCenterline } from "./track-pipeline/01_ingest_centerline.mjs";
import { buildSurfaces } from "./track-pipeline/02_build_surfaces.mjs";
import { populateFurniture } from "./track-pipeline/03_populate_furniture.mjs";
import { compileTrackPipeline } from "./track-pipeline/05_compile_track.mjs";

const TRACK_DIR = "tracks/spa-francorchamps";
const hasPart2 = fs.existsSync(path.join(TRACK_DIR, "04_furniture.json"));

ingestCenterline(TRACK_DIR);
buildSurfaces(TRACK_DIR);
populateFurniture(TRACK_DIR);
compileTrackPipeline(TRACK_DIR, "models/tracks", { part: hasPart2 ? 2 : 1 });

