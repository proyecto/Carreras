"use strict";
/**
 * Ensambla las geometrías por material y empaqueta el GLB de cada variante.
 */
import { PrimBuilder, writeGlb } from "./core.mjs";
import { makeShape, VARIANTS, RIDE_DROP, WHEEL_R } from "./spec.mjs";
import { buildShell } from "./shell.mjs";
import { buildExteriorDetails } from "./exterior.mjs";
import { buildAero } from "./aero.mjs";
import { buildInterior } from "./interior.mjs";
import { buildCage } from "./cage.mjs";
import { buildWheels } from "./wheels.mjs";
import { buildMechanicals } from "./mechanicals.mjs";

export function createBuilders() {
  const names = [
    "paint", // 0  body_chassis
    "carbon", // 1  body_aero_carbon
    "trim", // 2  body_trim_dark
    "glass", // 3  glass_cabin
    "glassHL", // 4  glass_headlight_lenses
    "headlights", // 5  body_headlights
    "tail", // 6  body_taillights
    "intBlack", // 7  body_interior_alcantara
    "intAccent", // 8  body_interior_accent
    "intDash", // 9  body_interior_dash
    "metal", // 10 body_metal_parts
    "leds", // 11 body_cockpit_leds
    "caliper", // 12 body_calipers
    "mirror", // 13 body_mirror_glass
    "tire", // 14 wheel_tire
    "rim", // 15 wheel_rim
    "disc", // 16 wheel_brake_disc
    "cage", // 17 body_rollcage
    "harness", // 18 body_harness
    "chrome", // 19 body_emblem_silver
    "amber", // 20 body_indicator_amber
    "rubber", // 21 body_rubber_black
    "exhaust", // 22 body_exhaust_titanium
    "rimLip", // 23 wheel_rim_lip
    "hubNut", // 24 wheel_hub_nut
  ];
  const B = {};
  for (const n of names) B[n] = new PrimBuilder();
  return B;
}

const PART_DEFS = [
  ["body_chassis", "paint", 0],
  ["body_aero_carbon", "carbon", 1],
  ["body_trim_dark", "trim", 2],
  ["glass_cabin", "glass", 3],
  ["glass_headlight_lenses", "glassHL", 4],
  ["body_headlights", "headlights", 5],
  ["body_taillights", "tail", 6],
  ["body_interior_alcantara", "intBlack", 7],
  ["body_interior_accent", "intAccent", 8],
  ["body_interior_dash", "intDash", 9],
  ["body_metal_parts", "metal", 10],
  ["body_cockpit_leds", "leds", 11],
  ["body_calipers", "caliper", 12],
  ["body_mirror_glass", "mirror", 13],
  ["wheel_tire", "tire", 14],
  ["wheel_rim", "rim", 15],
  ["wheel_brake_disc", "disc", 16],
  ["body_rollcage", "cage", 17],
  ["body_harness", "harness", 18],
  ["body_emblem_silver", "chrome", 19],
  ["body_indicator_amber", "amber", 20],
  ["body_rubber_black", "rubber", 21],
  ["body_exhaust_titanium", "exhaust", 22],
  ["wheel_rim_lip", "rimLip", 23],
  ["wheel_hub_nut", "hubNut", 12],
];

export function makeMaterials(V) {
  const mat = (name, color, metal, rough, extras, extra = {}) => ({
    name,
    pbrMetallicRoughness: { baseColorFactor: color, metallicFactor: metal, roughnessFactor: rough },
    extras,
    ...extra,
  });
  return [
    /* 0 */ mat(V.paintName, V.paint, V.paintMetal, V.paintRough, { matId: 8, coat: 0.97 }),
    /* 1 */ mat("carbon_twill_aero", [0.052, 0.055, 0.062, 1], 0.15, 0.27, { matId: 9, coat: 0.74 }),
    /* 2 */ mat("trim_satin_black", [0.038, 0.040, 0.046, 1], 0.08, 0.55, { matId: 12, coat: 0.04 }),
    /* 3 */ mat("glass_cabin_tint", [0.62, 0.70, 0.70, 0.20], 0.06, 0.03, { matId: 0, coat: 1.0 }, { alphaMode: "BLEND" }),
    /* 4 */ mat("glass_headlight_lens", [0.93, 0.96, 1.0, 0.24], 0.05, 0.02, { matId: 18, coat: 1.0 }, { alphaMode: "BLEND" }),
    /* 5 */ mat("led_headlight_white", [0.97, 0.98, 1.0, 1], 0.0, 0.08, { matId: 47, coat: 0.5 }, { emissiveFactor: [1.0, 0.98, 0.95] }),
    /* 6 */ mat("led_taillight_red", [0.92, 0.02, 0.03, 1], 0.0, 0.10, { matId: 48, coat: 0.82 }, { emissiveFactor: [0.95, 0.03, 0.03] }),
    /* 7 */ mat("alcantara_black", V.seatBase, 0.02, 0.84, { matId: 12, coat: 0.0 }),
    /* 8 */ mat("seat_stitch_accent", V.seatAccent, 0.05, 0.50, { matId: 12, coat: 0.05 }),
    /* 9 */ mat("dash_softtouch_anthracite", [0.060, 0.062, 0.068, 1], 0.05, 0.62, { matId: 12, coat: 0.02 }),
    /* 10 */ mat("metal_brushed_aluminium", [0.74, 0.75, 0.78, 1], 0.90, 0.24, { matId: 6, coat: 0.2 }),
    /* 11 */ mat("display_cockpit_leds", [V.wheelDisplay[0], V.wheelDisplay[1], V.wheelDisplay[2], 1], 0.0, 0.10, { matId: 47, coat: 0.3 }, { emissiveFactor: V.wheelDisplay }),
    /* 12 */ mat("caliper_monobloc", V.caliper, 0.40, 0.22, { matId: 1, coat: 0.86 }),
    /* 13 */ mat("mirror_chrome_glass", [0.95, 0.97, 1.0, 1], 0.98, 0.02, { matId: 10, coat: 0.0 }),
    /* 14 */ mat("tire_slick_clean", [0.070, 0.071, 0.076, 1], 0.02, 0.77, { matId: 4, coat: 0.0 }),
    /* 15 */ mat("rim_forged_center_lock", V.rimTone, 0.82, 0.30, { matId: 2, coat: 0.40 }),
    /* 16 */ mat("brake_disc_cast_iron", [0.30, 0.30, 0.32, 1], 0.85, 0.30, { matId: 0, coat: 0.0 }),
    /* 17 */ mat("rollcage_chromoly_steel", [0.16, 0.17, 0.19, 1], 0.85, 0.34, { matId: 6, coat: 0.10 }),
    /* 18 */ mat("harness_webbing", V.harness, 0.0, 0.80, { matId: 12, coat: 0.0 }),
    /* 19 */ mat("emblem_silver_arrow", [0.88, 0.89, 0.92, 1], 0.96, 0.10, { matId: 6, coat: 0.6 }),
    /* 20 */ mat("indicator_amber", [1.0, 0.55, 0.06, 1], 0.0, 0.12, { matId: 47, coat: 0.3 }, { emissiveFactor: V.lampAmber }),
    /* 21 */ mat("rubber_matte_black", [0.020, 0.021, 0.024, 1], 0.0, 0.92, { matId: 12, coat: 0.0 }),
    /* 22 */ mat("exhaust_titanium_blued", [0.34, 0.36, 0.44, 1], 0.92, 0.32, { matId: 6, coat: 0.15 }),
    /* 23 */ mat("rim_lip_machined", V.rimLip, 0.92, 0.22, { matId: 2, coat: 0.5 }),
  ];
}

/**
 * Genera geometría completa de una variante y devuelve { parts, materials, S, B }.
 * @param {"gt3"|"evo"} key
 * @param {{stages?: string[]}} [opts] stages: subconjunto de etapas para depurar.
 */
export function buildCar(key, opts = {}) {
  const V = VARIANTS[key];
  const S = makeShape(V);
  const B = createBuilders();
  const ctx = { S, V, B };
  const stages = opts.stages || ["shell", "exterior", "aero", "interior", "cage", "mechanicals", "wheels"];
  const run = {
    shell: buildShell,
    exterior: buildExteriorDetails,
    aero: buildAero,
    interior: buildInterior,
    cage: buildCage,
    mechanicals: buildMechanicals,
    wheels: buildWheels,
  };
  for (const st of stages) run[st](ctx);

  const parts = PART_DEFS.map(([name, bk, matIdx]) => ({ name, prim: B[bk], matIdx }));
  // Rebaje de suspensión en carrocería, cristales e interior (las ruedas no se desplazan)
  for (const part of parts) {
    if (/^wheel_/i.test(part.name)) continue;
    const pos = part.prim.pos;
    for (let i = 1; i < pos.length; i += 3) pos[i] -= RIDE_DROP;
  }
  return { parts, materials: makeMaterials(V), S, B, V };
}

export { VARIANTS, WHEEL_R, RIDE_DROP, writeGlb };
