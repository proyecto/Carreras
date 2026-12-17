import fs from "fs";
import path from "path";
import { writeGlb } from "../../glb/glb-writer.mjs";
import { GT3PrimBuilder as PrimBuilder } from "../gt3-prim-builder.mjs";
import { exportCarGlb } from "../index.mjs";

export function stage06(ctx) {
  const { wheelArchCutout, makeBodyRing, bodyStations, denseBodyStations, bodyMain, makeRoofPanelRing, glassCab, bodyCarbon, bodyInterior, bodyHarnesses, bodyMetal, bodyCouplers, headlights, taillights, wheelAccentGreen, bodyMirrorGlass, swX, rotarySpecs, btnLayout, rcR, wheelTire, wheelRim } = ctx;
// Disco de freno carbocerámico gigante (declarado aquí para compartir el material oscuro con los 5 asientos de tornillo)
const wheelBrakeDisc = new PrimBuilder();
// Buje central de 5 tornillos (5-lug): plato mecanizado + tapa central + 5 alojamientos y 5 tornillos hexagonales
wheelRim.addCylinderZ(0.082, -0.072, 0.072, 24);
// Tapa central enrasada del buje
wheelRim.addCylinderZ(0.03, -0.086, 0.086, 18);
// 5 radios principales que se dividen en 2 cada uno (10 brazos en Y) + 5 tornillos hexagonales en ambas caras
for (const faceSign of [-1, 1]) {
  const zHub = faceSign * 0.074;
  const zSplit = faceSign * 0.096;
  const zRim = faceSign * 0.12;
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2;
    const x0 = Math.cos(a) * 0.068,
      y0 = Math.sin(a) * 0.068;
    const xMid = Math.cos(a) * 0.138,
      yMid = Math.sin(a) * 0.138;
    // Tronco del radio desde el plato central hasta la bifurcación en 2
    wheelRim.addTube([x0, y0, zHub], [xMid, yMid, zSplit], 0.0115, 8);
    // Dos brazos en Y hacia el aro exterior 22"
    for (const da of [-0.21, 0.21]) {
      const a2 = a + da;
      wheelRim.addTube(
        [xMid, yMid, zSplit],
        [Math.cos(a2) * 0.268, Math.sin(a2) * 0.268, zRim],
        0.0092,
        8,
      );
    }
    // Alojamiento empotrado oscuro + tornillo hexagonal de acero (5 tornillos a 72° entre radios)
    const aBolt = ((k + 0.5) / 5) * Math.PI * 2;
    const bx = Math.cos(aBolt) * 0.056;
    const by = Math.sin(aBolt) * 0.056;
    // Asiento cónico oscuro del tornillo (usando material oscuro del disco)
    wheelBrakeDisc.addTube(
      [bx, by, faceSign * 0.068],
      [bx, by, faceSign * 0.078],
      0.0125,
      10,
    );
    // Cabeza hexagonal metálica del tornillo (6 caras reales!)
    wheelRim.addTube(
      [bx, by, faceSign * 0.072],
      [bx, by, faceSign * 0.088],
      0.0082,
      6,
    );
  }
}

// Disco de freno carbocerámico gigante (dentro del barril 22" abierto de la rueda, muy visible tras los radios)
wheelBrakeDisc.addCylinderZ(0.224, -0.018, 0.018, 32);
// Campana interior del disco
wheelRim.addCylinderZ(0.118, -0.026, 0.026, 20);

// 4 Pinzas de freno monobloque GT3 AMARILLAS fijas en los 4 bujes (no giran con la rueda!)
// Delante van a las 12 en punto (Math.PI/2, justo sobre el eje vertical de dirección) para que al girar las ruedas
// en el showroom o en curva sean 100% visibles y simétricas tanto en la rueda izquierda como en la derecha!
const bodyCalipersYellow = new PrimBuilder();
const caliperHubs = [
  {
    x: 1.2,
    y: 0.325,
    z: -0.76,
    ang0: Math.PI * 0.5 - 0.46,
    ang1: Math.PI * 0.5 + 0.46,
  }, // FL (12h, eje de dirección)
  {
    x: 1.2,
    y: 0.325,
    z: 0.76,
    ang0: Math.PI * 0.5 - 0.46,
    ang1: Math.PI * 0.5 + 0.46,
  }, // FR (12h, eje de dirección)
  { x: -1.15, y: 0.325, z: -0.77, ang0: -0.48, ang1: 0.48 }, // RL
  { x: -1.15, y: 0.325, z: 0.77, ang0: -0.48, ang1: 0.48 }, // RR
];
for (const h of caliperHubs) {
  const cRings = [];
  const cSegs = 10;
  for (let i = 0; i <= cSegs; i++) {
    const a = h.ang0 + (i / cSegs) * (h.ang1 - h.ang0);
    const ca = Math.cos(a),
      sa = Math.sin(a);
    const rIn = 0.168,
      rOut = 0.238;
    const zHalf = 0.046;
    // Nota: aplicaremos +0.050 en Y para compensar el RIDE_HEIGHT_DROP de -0.050 y quedar clavadas en Y=0.325!
    const cy = h.y + 0.05;
    cRings.push([
      [h.x + ca * rIn, cy + sa * rIn, h.z - zHalf],
      [h.x + ca * rIn, cy + sa * rIn, h.z + zHalf],
      [h.x + ca * rOut, cy + sa * rOut, h.z + zHalf * 0.85],
      [h.x + ca * rOut, cy + sa * rOut, h.z - zHalf * 0.85],
    ]);
  }
  bodyCalipersYellow.addLoft(cRings, true, true);
}

// ---- Empaquetado GLB 2.0 ----
const parts = [
  { name: "body_chassis", prim: bodyMain, matIdx: 0 },
  { name: "body_aero_carbon", prim: bodyCarbon, matIdx: 1 },
  { name: "glass_cabin", prim: glassCab, matIdx: 2 },
  { name: "body_headlights", prim: headlights, matIdx: 3 },
  { name: "body_taillights", prim: taillights, matIdx: 4 },
  { name: "wheel_tire", prim: wheelTire, matIdx: 5 },
  { name: "wheel_rim", prim: wheelRim, matIdx: 6 },
  { name: "wheel_brake_disc", prim: wheelBrakeDisc, matIdx: 12 },
  { name: "body_interior", prim: bodyInterior, matIdx: 7 },
  { name: "body_harnesses", prim: bodyHarnesses, matIdx: 8 },
  { name: "body_rollcage_engine", prim: bodyMetal, matIdx: 9 },
  { name: "body_turbo_couplers", prim: bodyCouplers, matIdx: 10 },
  { name: "body_wheel_accents", prim: wheelAccentGreen, matIdx: 11 },
  { name: "body_calipers_yellow", prim: bodyCalipersYellow, matIdx: 13 },
  { name: "body_mirror_glass", prim: bodyMirrorGlass, matIdx: 14 },
];

const materials = JSON.parse(fs.readFileSync(new URL("./materials.json", import.meta.url), "utf8"));

exportCarGlb({
  parts,
  materials,
  rideDrop: 0.05,
  outPath: "models/cars/models/munich_sports_model_1_gt3_part01.glb",
  generator: "Carreras Scratch Car Builder",
  label: "Munich Sports Model 1 GT3",
});

  Object.assign(ctx, { wheelBrakeDisc, bodyCalipersYellow, caliperHubs, parts, materials });
}
