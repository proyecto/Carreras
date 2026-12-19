"use strict";
/** Orquestador modular (model-1-gt3) — subsistemas en scripts/lib/cars/model-1-gt3/ */
import { stage01 } from "./lib/cars/model-1-gt3/stage01.mjs";
import { stage02 } from "./lib/cars/model-1-gt3/stage02.mjs";
import { stage03 } from "./lib/cars/model-1-gt3/stage03.mjs";
import { stage04 } from "./lib/cars/model-1-gt3/stage04.mjs";
import { stage05 } from "./lib/cars/model-1-gt3/stage05.mjs";
import { stage06 } from "./lib/cars/model-1-gt3/stage06.mjs";

const ctx = {};
stage01(ctx);
stage02(ctx);
stage03(ctx);
stage04(ctx);
stage05(ctx);
stage06(ctx);
