"use strict";
/**
 * scripts/build_spa_ardennes_basic_track.mjs
 * Punto de entrada para compilar Spa-Francorchamps mediante el pipeline modular por capas.
 *
 * Responsabilidad Única (SRP):
 * - Ejecutar secuencialmente las fases del pipeline (Fase 1 -> Fase 2 -> Fase 3 -> Compilación)
 *   desde tracks/spa-francorchamps/ hacia models/tracks/spa_ardennes_basic.json.
 */

import { ingestCenterline } from "./track-pipeline/01_ingest_centerline.mjs";
import { buildSurfaces } from "./track-pipeline/02_build_surfaces.mjs";
import { populateFurniture } from "./track-pipeline/03_populate_furniture.mjs";
import { compileTrackPipeline } from "./track-pipeline/05_compile_track.mjs";

const TRACK_DIR = "tracks/spa-francorchamps";
ingestCenterline(TRACK_DIR);
buildSurfaces(TRACK_DIR);
populateFurniture(TRACK_DIR);
compileTrackPipeline(TRACK_DIR);
