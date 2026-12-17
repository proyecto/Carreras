"use strict";
/**
 * Orquestador modular del Ninja Motors Katana GT3.
 * Subsistemas en scripts/lib/cars/katana-gt3/ (spec, body-front, body-rear, cockpit-wheel).
 */
import { exportCarGlb } from "./lib/cars/index.mjs";
import { createKatanaContext } from "./lib/cars/katana-gt3/spec.mjs";
import { buildKatanaFront } from "./lib/cars/katana-gt3/body-front.mjs";
import { buildKatanaRear } from "./lib/cars/katana-gt3/body-rear.mjs";
import { buildKatanaCockpitAndWheel } from "./lib/cars/katana-gt3/cockpit-wheel.mjs";

const ctx = createKatanaContext();
buildKatanaFront(ctx);
buildKatanaRear(ctx);
buildKatanaCockpitAndWheel(ctx);

exportCarGlb({
  parts: ctx.parts,
  materials: ctx.materials,
  rideDrop: ctx.RIDE_DROP,
  outPath: "models/cars/models/ninja_motors_katana_gt3_part01.glb",
  generator: "Carreras Scratch Car Builder - Ninja Motors Katana GT3",
});
