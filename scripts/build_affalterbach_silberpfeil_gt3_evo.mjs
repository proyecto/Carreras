"use strict";
/**
 * Genera el modelo 3D GLB 2.0 del Affalterbach Motorsport — Silberpfeil GT3 Evo
 * (réplica procedural 100% PBR sin texturas ni publicidad del Mercedes-AMG GT3 Evo 2020+).
 */
import { buildCar, writeGlb } from "./lib/amg/model.mjs";

const { parts, materials, V } = buildCar("evo");
const outPath = `models/cars/models/${V.id}_part01.glb`;
const info = writeGlb(
  parts,
  materials,
  outPath,
  `Carreras Scratch Car Builder - Affalterbach Motorsport ${V.name}`,
);
console.log(
  `GLB generado: ${info.path} (${(info.bytes / 1024).toFixed(1)} KB, ${info.meshes} mallas, ${info.verts} vértices, ${info.tris} triángulos)`,
);
