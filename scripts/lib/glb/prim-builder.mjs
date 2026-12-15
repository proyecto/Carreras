"use strict";
/*
 * scripts/lib/glb/prim-builder.mjs
 * Constructor reutilizable de primitivas glTF 2.0 (quads, cajas alineadas a mundo,
 * cajas orientadas y cajas sobre coordenadas locales de pista).
 */

export class PrimBuilder {
  constructor() {
    this.pos = [];
    this.nrm = [];
    this.uv = [];
    this.idx = [];
  }

  addQuad(
    p0,
    p1,
    p2,
    p3,
    nrm = null,
    uv0 = [0, 0],
    uv1 = [1, 0],
    uv2 = [1, 1],
    uv3 = [0, 1],
  ) {
    let n = nrm;
    if (!n) {
      const ux = p1[0] - p0[0],
        uy = p1[1] - p0[1],
        uz = p1[2] - p0[2];
      const vx = p3[0] - p0[0],
        vy = p3[1] - p0[1],
        vz = p3[2] - p0[2];
      const nx = uy * vz - uz * vy;
      const ny = uz * vx - ux * vz;
      const nz = ux * vy - uy * vx;
      const len = Math.hypot(nx, ny, nz) || 1;
      n = [nx / len, ny / len, nz / len];
    }
    const base = this.pos.length / 3;
    this.pos.push(
      p0[0], p0[1], p0[2],
      p1[0], p1[1], p1[2],
      p2[0], p2[1], p2[2],
      p3[0], p3[1], p3[2],
    );
    for (let i = 0; i < 4; i++) this.nrm.push(n[0], n[1], n[2]);
    this.uv.push(uv0[0], uv0[1], uv1[0], uv1[1], uv2[0], uv2[1], uv3[0], uv3[1]);
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  /** Caja alineada a ejes mundo con UVs proporcionales en metros */
  addWorldBox(x0, x1, y0, y1, z0, z1, uvScale = 0.28) {
    const p = (x, y, z) => [x, y, z];
    const ux = Math.max(0.5, Math.abs(x1 - x0) * uvScale);
    const uy = Math.max(0.5, Math.abs(y1 - y0) * uvScale);
    const uz = Math.max(0.5, Math.abs(z1 - z0) * uvScale);
    this.addQuad(p(x0, y1, z0), p(x0, y1, z1), p(x1, y1, z1), p(x1, y1, z0), [0, 1, 0], [0, 0], [0, uz], [ux, uz], [ux, 0]);
    this.addQuad(p(x0, y0, z1), p(x0, y0, z0), p(x1, y0, z0), p(x1, y0, z1), [0, -1, 0], [0, 0], [0, uz], [ux, uz], [ux, 0]);
    this.addQuad(p(x1, y0, z0), p(x1, y1, z0), p(x1, y1, z1), p(x1, y0, z1), [1, 0, 0], [0, 0], [0, uy], [uz, uy], [uz, 0]);
    this.addQuad(p(x0, y0, z1), p(x0, y1, z1), p(x0, y1, z0), p(x0, y0, z0), [-1, 0, 0], [0, 0], [0, uy], [uz, uy], [uz, 0]);
    this.addQuad(p(x0, y0, z1), p(x1, y0, z1), p(x1, y1, z1), p(x0, y1, z1), [0, 0, 1], [0, 0], [ux, 0], [ux, uy], [0, uy]);
    this.addQuad(p(x1, y0, z0), p(x0, y0, z0), p(x0, y1, z0), p(x1, y1, z0), [0, 0, -1], [0, 0], [ux, 0], [ux, uy], [0, uy]);
  }

  /** Caja orientada según vectores unitarios tangente (tX, tZ) y normal (nX, nZ) */
  addOrientedBox(cx, cy0, cy1, cz, tX, tZ, nX, nZ, halfW, halfD) {
    const p = (w, y, d) => [cx + tX * w + nX * d, y, cz + tZ * w + nZ * d];
    const b0 = p(-halfW, cy0, -halfD), b1 = p(halfW, cy0, -halfD), b2 = p(halfW, cy0, halfD), b3 = p(-halfW, cy0, halfD);
    const u0 = p(-halfW, cy1, -halfD), u1 = p(halfW, cy1, -halfD), u2 = p(halfW, cy1, halfD), u3 = p(-halfW, cy1, halfD);
    this.addQuad(u0, u3, u2, u1);
    this.addQuad(b0, b1, b2, b3);
    this.addQuad(b3, b2, u2, u3);
    this.addQuad(b1, b0, u0, u1);
    this.addQuad(b0, b3, u3, u0);
    this.addQuad(b2, b1, u1, u2);
  }
}
