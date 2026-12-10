"use strict";
/*
 * scripts/lib/cars/materials.mjs
 * Constructores de materiales PBR y utilidades de ensamblado comunes para coches GT3.
 */

export function pbrMat(name, baseColorFactor, metallicFactor = 0.0, roughnessFactor = 0.5, extra = {}) {
  return {
    name,
    pbrMetallicRoughness: {
      baseColorFactor,
      metallicFactor,
      roughnessFactor,
    },
    ...extra,
  };
}

export function applyRideDrop(parts, rideDrop) {
  if (!rideDrop) return;
  for (const part of parts) {
    if (/^wheel_/i.test(part.name)) continue;
    const pos = (part.prim || part.pb || part).pos;
    for (let i = 1; i < pos.length; i += 3) pos[i] -= rideDrop;
  }
}

export const GT3_COMMON_MATERIALS = {
  carbonAero: () => pbrMat("carbon_aero", [0.08, 0.085, 0.095, 1.0], 0.16, 0.4),
  glassCabin: () =>
    pbrMat("glass_windshield", [0.04, 0.07, 0.12, 0.15], 0.08, 0.03, { alphaMode: "BLEND" }),
  headlightLed: () =>
    pbrMat("headlight_led", [1.0, 0.99, 0.95, 1.0], 0.0, 0.08, { emissiveFactor: [1.0, 0.97, 0.9] }),
  taillightLed: () =>
    pbrMat("taillight_led", [0.98, 0.04, 0.04, 1.0], 0.0, 0.1, { emissiveFactor: [0.98, 0.04, 0.04] }),
  tireSlick: () => pbrMat("tire_slick", [0.075, 0.075, 0.08, 1.0], 0.0, 0.78),
  brakeDisc: () => pbrMat("brake_disc_carbon_ceramic", [0.22, 0.23, 0.25, 1.0], 0.55, 0.45),
  interiorAlcantara: () => pbrMat("interior_alcantara", [0.11, 0.12, 0.14, 1.0], 0.05, 0.85),
  metalTitanium: () => pbrMat("metal_titanium", [0.8, 0.82, 0.86, 1.0], 0.9, 0.2),
  mirrorChrome: () => pbrMat("mirror_chrome_glass", [0.96, 0.98, 1.0, 1.0], 1.0, 0.02),
};
