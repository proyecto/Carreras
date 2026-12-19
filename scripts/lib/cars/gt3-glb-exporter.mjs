/**
 * scripts/lib/cars/gt3-glb-exporter.mjs
 * Template Method compartido para aplicar rebaje de suspensión, empaquetar GLB 2.0 y escribir en disco.
 */
import fs from "node:fs";
import path from "node:path";
import { packGlb } from "../glb/glb-writer.mjs";

export function exportCarGlb({
  outPath,
  parts,
  materials,
  rideDrop = 0,
  generator = "Carreras GT3 Car Builder",
  label = "",
}) {
  if (rideDrop) {
    for (const part of parts) {
      if (!part || !part.prim || /^wheel_/i.test(part.name || "")) continue;
      const pos = part.prim.pos;
      for (let i = 1; i < pos.length; i += 3) pos[i] -= rideDrop;
    }
  }
  const activeParts = parts.filter((p) => p && p.prim && p.prim.idx && p.prim.idx.length > 0);
  const { glb, meshCount } = packGlb({ parts: activeParts, materials, generator });
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, glb);
  let totalTris = 0;
  for (const p of activeParts) totalTris += p.prim.idx.length / 3;
  const tag = label || path.basename(outPath);
  console.log(
    `[GT3CarBuilder] ${tag}: ${(glb.length / 1024).toFixed(1)} KB, ${meshCount} mallas, ${Math.round(totalTris)} triángulos`,
  );
  return { outPath, bytes: glb.length, meshCount, totalTris: Math.round(totalTris) };
}
