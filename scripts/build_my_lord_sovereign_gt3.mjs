"use strict";
/** Orquestador modular (sovereign-gt3) — subsistemas en scripts/lib/cars/sovereign-gt3/ */
import { stage01 } from "./lib/cars/sovereign-gt3/stage01.mjs";
import { stage02 } from "./lib/cars/sovereign-gt3/stage02.mjs";
import { stage03 } from "./lib/cars/sovereign-gt3/stage03.mjs";
import { stage04 } from "./lib/cars/sovereign-gt3/stage04.mjs";

const ctx = {};
stage01(ctx);
stage02(ctx);
stage03(ctx);
stage04(ctx);
