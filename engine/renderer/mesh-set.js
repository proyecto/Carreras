"use strict";
/**
 * mesh-set.js - Contenedor de mallas estáticas y dinámicas con culling por frustum y distancia.
 * Responsabilidad Única (SRP):
 * - Registrar mallas compiladas junto con sus esferas envolventes y banderas de pase (GBUF, sombra, cubemap).
 * - Ejecutar el bucle de culling zero-allocation y emisión de drawIndexed por pase de renderizado.
 */

// Conjunto de mallas estáticas/dinámicas de una familia con vértice estándar. item: {mesh, slot, flags}
// flags: 1 = principal, 2 = sombra, 4 = cubo. maxDist: distancia máxima (sombra/cubo usan 0.6x)
class MeshSet {
  constructor(fam) {
    this.fam = fam;
    this.items = [];
  }
  add(mesh, slot, flags, maxDist) {
    const b = mesh.bounds;
    const it = {
      vb: mesh.vb,
      ib: mesh.ib,
      count: mesh.count,
      slot: slot || 0,
      flags: flags === undefined ? 7 : flags,
      cx: b.c[0],
      cy: b.c[1],
      cz: b.c[2],
      r: b.r,
      maxDist: maxDist || 1e9,
      wc: new Float32Array(3),
      on: true,
    };
    this.items.push(it);
    return it;
  }
  draw(pass, ctx) {
    const pipe = this.fam.pipe[ctx.kind];
    if (!pipe) return;
    const bit = 1 << ctx.kind;
    let set = false;
    for (let i = 0; i < this.items.length; i++) {
      const it = this.items[i];
      if (!it.on || !it.count) continue;
      if (ctx.isMirror) {
        if (!(it.flags & 1)) continue;
        if (R.isPlayerSlot && R.isPlayerSlot(it.slot)) continue;
        if (it.r < 0.75 && it.maxDist < 1e8) continue;
      } else {
        if (!(it.flags & bit)) continue;
      }
      const m = R.objData,
        o = it.slot * 64;
      const x = m[o] * it.cx + m[o + 4] * it.cy + m[o + 8] * it.cz + m[o + 12],
        y = m[o + 1] * it.cx + m[o + 5] * it.cy + m[o + 9] * it.cz + m[o + 13],
        z = m[o + 2] * it.cx + m[o + 6] * it.cy + m[o + 10] * it.cz + m[o + 14];
      const pl = ctx.planes,
        np = ctx.nPlanes,
        rr = it.r;
      let vis = true; // Test esfera × planos integrado (sin paso de números por argumento)
      for (let k = 0; k < np; k++)
        if (
          pl[k * 4] * x +
            pl[k * 4 + 1] * y +
            pl[k * 4 + 2] * z +
            pl[k * 4 + 3] <
          -rr
        ) {
          vis = false;
          break;
        }
      if (!vis) continue;
      const dx = x - ctx.cx,
        dy = y - ctx.cy,
        dz = z - ctx.cz,
        effMax = ctx.isMirror ? Math.min(it.maxDist, 180) : it.maxDist,
        md = effMax + it.r;
      if (dx * dx + dy * dy + dz * dz > md * md) continue;
      if (!set) {
        pass.setPipeline(pipe);
        set = true;
      }
      R.dyn2[0] = it.slot * 256;
      pass.setBindGroup(2, R.objBG, R.dyn2, 0, 1);
      pass.setVertexBuffer(0, it.vb);
      pass.setIndexBuffer(it.ib, "uint32");
      pass.drawIndexed(it.count);
    }
  }
}
