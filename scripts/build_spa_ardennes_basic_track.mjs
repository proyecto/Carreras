"use strict";
/*
 * scripts/build_spa_ardennes_basic_track.mjs
 * Acceso directo para compilar Spa-Ardennes desde sus JSON en scripts/lib/tracks/spa-ardennes/.
 */

import { compileProceduralTrack } from "./lib/tracks/compile-track.mjs";

compileProceduralTrack("scripts/lib/tracks/spa-ardennes");
