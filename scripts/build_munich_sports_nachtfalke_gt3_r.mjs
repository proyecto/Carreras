"use strict";
/** Orquestador modular (nachtfalke-gt3-r) — subsistemas en scripts/lib/cars/nachtfalke-gt3-r/ */
import { stage01 } from "./lib/cars/nachtfalke-gt3-r/stage01.mjs";
import { stage02 } from "./lib/cars/nachtfalke-gt3-r/stage02.mjs";
import { stage03 } from "./lib/cars/nachtfalke-gt3-r/stage03.mjs";
import { stage04 } from "./lib/cars/nachtfalke-gt3-r/stage04.mjs";
import { stage05 } from "./lib/cars/nachtfalke-gt3-r/stage05.mjs";
import { stage06 } from "./lib/cars/nachtfalke-gt3-r/stage06.mjs";

const ctx = {};
stage01(ctx);
stage02(ctx);
stage03(ctx);
stage04(ctx);
stage05(ctx);
stage06(ctx);
