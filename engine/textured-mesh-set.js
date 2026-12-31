"use strict";
/**
 * textured-mesh-set.js - Contenedor de mallas con texturas por lote y ordenación por textura.
 * Responsabilidad Única (SRP):
 * - Agrupar mallas GLB/AC por clave de textura para minimizar cambios de BindGroup 3.
 * - Realizar frustum culling y culling de distancia en pases GBUF, sombra, cubemap y retrovisor.
 */
(() => {
  const _dds = (typeof globalThis !== "undefined" && globalThis.ACDdsLoader) || {};
  const getWhiteTexture = (...a) => _dds.getWhiteTexture && _dds.getWhiteTexture(...a);

  class TexturedMeshSet {
    constructor(fam) {
      this.fam = fam;
      this.items = [];
      this.defaultBG = null;
    }

    add(mesh, slot, flags, maxDist, texBG, texKey) {
      if (!mesh || !mesh.count) return null;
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
        texBG: texBG || null,
        texKey: texKey || "",
        on: true,
      };
      this.items.push(it);
      return it;
    }

    draw(pass, ctx) {
      const pipe = this.fam.pipe[ctx.kind];
      if (!pipe || !this.fam.bgl3) return;
      const bit = 1 << ctx.kind;
      const isOpaqueShadow = ctx.kind === KIND.SHADOW && !this.fam.def.alpha;

      if (!this.defaultBG) {
        for (let j = 0; j < this.items.length; j++) {
          if (this.items[j] && this.items[j].texBG) {
            this.defaultBG = this.items[j].texBG;
            break;
          }
        }
        if (!this.defaultBG) {
          const wt = getWhiteTexture();
          if (!wt) return;
          this.defaultBG = G.dev.createBindGroup({
            layout: this.fam.bgl3,
            entries: [{ binding: 0, resource: wt.createView() }],
          });
        }
      }

      let pipeSet = false;
      let lastBG = null;
      let lastSlot = -1;

      for (let i = 0; i < this.items.length; i++) {
        const it = this.items[i];
        if (!it.on || !it.count) continue;
        if (ctx.isMirror) {
          if (!(it.flags & 1)) continue;
          if (R.isPlayerSlot && R.isPlayerSlot(it.slot)) continue;
        } else {
          if (!(it.flags & bit)) continue;
        }

        const m = R.objData,
          o = it.slot * 64;
        const x =
            m[o] * it.cx + m[o + 4] * it.cy + m[o + 8] * it.cz + m[o + 12],
          y =
            m[o + 1] * it.cx + m[o + 5] * it.cy + m[o + 9] * it.cz + m[o + 13],
          z =
            m[o + 2] * it.cx + m[o + 6] * it.cy + m[o + 10] * it.cz + m[o + 14];

        const pl = ctx.planes,
          np = ctx.nPlanes,
          rr = it.r;
        let vis = true;
        for (let k = 0; k < np; k++) {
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
        }
        if (!vis) continue;

        const dx = x - ctx.cx,
          dy = y - ctx.cy,
          dz = z - ctx.cz,
          effMax = ctx.isMirror ? Math.min(it.maxDist, 450) : it.maxDist,
          md = effMax + rr;
        if (dx * dx + dy * dy + dz * dz > md * md) continue;

        if (!pipeSet) {
          pass.setPipeline(pipe);
          pipeSet = true;
          if (isOpaqueShadow) {
            pass.setBindGroup(3, this.defaultBG);
            lastBG = this.defaultBG;
          }
        }

        if (!isOpaqueShadow) {
          const bg = it.texBG || this.defaultBG;
          if (bg !== lastBG) {
            pass.setBindGroup(3, bg);
            lastBG = bg;
          }
        }

        if (it.slot !== lastSlot) {
          R.dyn2[0] = it.slot * 256;
          pass.setBindGroup(2, R.objBG, R.dyn2, 0, 1);
          lastSlot = it.slot;
        }
        pass.setVertexBuffer(0, it.vb);
        pass.setIndexBuffer(it.ib, "uint32");
        pass.drawIndexed(it.count);
      }
    }
  }

  // -------------------------------------------------------------------------
  // 5. Carga multiparte de escena .glb de circuito y subida a GPU
  // -------------------------------------------------------------------------
  if (typeof globalThis !== "undefined") {
    globalThis.TexturedMeshSet = TexturedMeshSet;
  }
})();
