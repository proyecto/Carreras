"use strict";
/*
 * scripts/build_procedural_track.mjs
 * CLI genérico para compilar cualquier circuito procedural desde su carpeta de JSONs.
 * Uso: node scripts/build_procedural_track.mjs scripts/lib/tracks/spa-ardennes
 */

import { compileProceduralTrack } from "./lib/tracks/compile-track.mjs";

const trackDir = process.argv[2] || "scripts/lib/tracks/spa-ardennes";
compileProceduralTrack(trackDir);
