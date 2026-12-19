"use strict";
/** Orquestador modular (the-special-one) — subsistemas en scripts/lib/cars/the-special-one/ */
import { stage01 } from "./lib/cars/the-special-one/stage01.mjs";
import { stage02 } from "./lib/cars/the-special-one/stage02.mjs";
import { stage03 } from "./lib/cars/the-special-one/stage03.mjs";
import { stage04 } from "./lib/cars/the-special-one/stage04.mjs";
import { stage05 } from "./lib/cars/the-special-one/stage05.mjs";
import { stage06 } from "./lib/cars/the-special-one/stage06.mjs";

const ctx = {};
stage01(ctx);
stage02(ctx);
stage03(ctx);
stage04(ctx);
stage05(ctx);
stage06(ctx);
