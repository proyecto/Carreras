/**
 * scripts/lib/cars/gt3-car-builder.mjs
 * Builder + Template Method para construir y exportar coches GT3 procedurales (.glb + .json).
 */
import fs from "node:fs";
import path from "node:path";
import { PrimBuilder } from "../glb/prim-builder.mjs";
import { packGlb } from "../glb/glb-writer.mjs";

export class GT3CarBuilder {
  constructor(rootDir, carId, materials = []) {
    this.rootDir = rootDir;
    this.carId = carId;
    this.materials = materials;
    this.prims = new Map();
    this.order = [];
  }

  /** Registra o recupera un PrimBuilder asociado a un nombre de nodo y material. */
  part(name, matIdx) {
    if (!this.prims.has(name)) {
      const pb = new PrimBuilder();
      this.prims.set(name, { name, prim: pb, matIdx });
      this.order.push(name);
    }
    return this.prims.get(name).prim;
  }

  /** Empaqueta todas las mallas no vacías en GLB y opcionalmente actualiza el JSON del coche. */
  exportGlb(opts = {}) {
    const outGlb =
      opts.outGlb ||
      path.join(this.rootDir, `models/cars/models/${this.carId}_part01.glb`);
    const parts = this.order
      .map((k) => this.prims.get(k))
      .filter((p) => p && p.prim && p.prim.idx.length > 0);

    const { glb, meshCount } = packGlb({
      parts,
      materials: this.materials,
      images: opts.images || [],
      textures: opts.textures || [],
      generator: opts.generator || `GT3CarBuilder (${this.carId})`,
    });

    fs.mkdirSync(path.dirname(outGlb), { recursive: true });
    fs.writeFileSync(outGlb, glb);

    let totalTris = 0;
    for (const p of parts) totalTris += p.prim.idx.length / 3;
    return { outGlb, bytes: glb.length, meshCount, totalTris: Math.round(totalTris) };
  }
}
