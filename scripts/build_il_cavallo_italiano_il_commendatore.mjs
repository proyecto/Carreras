"use strict";
/** Orquestador modular (il-commendatore) — subsistemas en scripts/lib/cars/il-commendatore/ */
import { stage01 } from "./lib/cars/il-commendatore/stage01.mjs";
import { stage02 } from "./lib/cars/il-commendatore/stage02.mjs";
import { stage03 } from "./lib/cars/il-commendatore/stage03.mjs";
import { stage04 } from "./lib/cars/il-commendatore/stage04.mjs";

const ctx = {};
stage01(ctx);
stage02(ctx);
stage03(ctx);
stage04(ctx);
