/**
 * scripts/lib/cars/index.mjs
 * Punto de entrada unificado (Facade) de la librería de generación de coches GT3.
 */
export { GT3CarBuilder } from "./gt3-car-builder.mjs";
export { exportCarGlb } from "./gt3-glb-exporter.mjs";
export {
  clamp,
  lerp,
  smoothstep,
  evalCurve,
  makeCurveEvaluator,
} from "./gt3-chassis-helpers.mjs";
export {
  addSwanNeckWing,
  addRearDiffuser,
  addSideMirrors,
  addExhaustTips,
  addRollCage,
} from "./gt3-aero.mjs";
export * from "./canonical-wheel.mjs";
export * from "./gt3-cockpit.mjs";
export * from "./materials.mjs";
