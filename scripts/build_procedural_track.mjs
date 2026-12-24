"use strict";
/*
 * scripts/build_procedural_track.mjs
 * CLI genérico para compilar cualquier circuito procedural desde su carpeta de JSONs.
 * Uso: node scripts/build_procedural_track.mjs scripts/lib/tracks/<circuito>
 */

import { compileProceduralTrack } from "./lib/tracks/compile-track.mjs";

const trackDir = process.argv[2];
if (!trackDir) {
  console.error("Uso: node scripts/build_procedural_track.mjs <ruta-carpeta-circuito>");
  process.exit(1);
}
compileProceduralTrack(trackDir);
