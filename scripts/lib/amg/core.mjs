"use strict";
/**
 * Núcleo compartido por los generadores procedurales de los Affalterbach Silberpfeil GT3 / GT3 Evo:
 *  - PrimBuilder: constructor de geometría con orientación automática de normales/winding.
 *  - Utilidades matemáticas (curvas suavizadas, clamp, lerp...).
 *  - Empaquetado GLB 2.0 (sin texturas, materiales PBR + extras.matId del motor).
 *
 * Convención del motor: +X adelante, +Y arriba, +Z derecha. Cull "none": el winding sólo
 * importa para la dirección de normales, que aquí queda siempre hacia el exterior.
 */
import fs from "fs";
import path from "path";
import { PrimBuilderBase } from "./prim-builder-base.mjs";
import { packGlb } from "../glb/glb-writer.mjs";
export { clamp, lerp, smoothstep, evalCurve } from "../glb/math.mjs";
/** Curva Catmull-Rom (más fluida que smoothstep para siluetas largas). */
export function evalSpline(pts, x) {
  const n = pts.length;
  if (x <= pts[0][0]) return pts[0][1];
  if (x >= pts[n - 1][0]) return pts[n - 1][1];
  let i = 0;
  while (i < n - 2 && x > pts[i + 1][0]) i++;
  const p0 = pts[Math.max(0, i - 1)];
  const p1 = pts[i];
  const p2 = pts[i + 1];
  const p3 = pts[Math.min(n - 1, i + 2)];
  const t = (x - p1[0]) / (p2[0] - p1[0]);
  // tangentes no uniformes (Catmull-Rom con espaciado desigual)
  const m1 = ((p2[1] - p0[1]) / (p2[0] - p0[0])) * (p2[0] - p1[0]);
  const m2 = ((p3[1] - p1[1]) / (p3[0] - p1[0])) * (p2[0] - p1[0]);
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    (2 * t3 - 3 * t2 + 1) * p1[1] +
    (t3 - 2 * t2 + t) * m1 +
    (-2 * t3 + 3 * t2) * p2[1] +
    (t3 - t2) * m2
  );
}

export class PrimBuilder extends PrimBuilderBase {
  /** Invierte normales y winding de todo lo añadido desde (v0, i0). */
  _flipRange(v0, i0) {
    for (let k = v0 * 3; k < this.nrm.length; k++) this.nrm[k] = -this.nrm[k];
    for (let t = i0; t < this.idx.length; t += 3) {
      const tmp = this.idx[t + 1];
      this.idx[t + 1] = this.idx[t + 2];
      this.idx[t + 2] = tmp;
    }
  }

  /** Orienta hacia fuera un sólido cerrado comparando normales con el vector centroide→vértice. */
  _orientOutward(v0, i0) {
    const n = this.pos.length / 3 - v0;
    if (n < 3) return;
    let cx = 0,
      cy = 0,
      cz = 0;
    for (let k = v0; k < v0 + n; k++) {
      cx += this.pos[k * 3];
      cy += this.pos[k * 3 + 1];
      cz += this.pos[k * 3 + 2];
    }
    cx /= n;
    cy /= n;
    cz /= n;
    let s = 0;
    for (let k = v0; k < v0 + n; k++) {
      s +=
        this.nrm[k * 3] * (this.pos[k * 3] - cx) +
        this.nrm[k * 3 + 1] * (this.pos[k * 3 + 1] - cy) +
        this.nrm[k * 3 + 2] * (this.pos[k * 3 + 2] - cz);
    }
    if (s < 0) this._flipRange(v0, i0);
  }

  /** Loft con orientación saliente automática cuando el anillo está cerrado. */
  addLoft(rings, closed = true, capEnds = false, auto = true) {
    const v0 = this.pos.length / 3;
    const i0 = this.idx.length;
    super.addLoft(rings, closed, capEnds);
    if (auto && closed) this._orientOutward(v0, i0);
  }

  /** Malla (rejilla) orientada para que su normal media apunte hacia `dir` ([x,y,z]). */
  addGridDir(grid, dir) {
    const v0 = this.pos.length / 3;
    const i0 = this.idx.length;
    super.addGrid(grid, false);
    // normal media de la rejilla recién creada
    let sx = 0,
      sy = 0,
      sz = 0;
    for (let k = v0; k < this.pos.length / 3; k++) {
      sx += this.nrm[k * 3];
      sy += this.nrm[k * 3 + 1];
      sz += this.nrm[k * 3 + 2];
    }
    if (sx * dir[0] + sy * dir[1] + sz * dir[2] < 0) this._flipRange(v0, i0);
  }

  /** Malla orientada con una función de punto → vector deseado (para superficies que cambian de orientación). */
  addGridOut(grid, fn) {
    const v0 = this.pos.length / 3;
    const i0 = this.idx.length;
    super.addGrid(grid, false);
    let s = 0;
    for (let k = v0; k < this.pos.length / 3; k++) {
      const d = fn(this.pos[k * 3], this.pos[k * 3 + 1], this.pos[k * 3 + 2]);
      s += this.nrm[k * 3] * d[0] + this.nrm[k * 3 + 1] * d[1] + this.nrm[k * 3 + 2] * d[2];
    }
    if (s < 0) this._flipRange(v0, i0);
  }

  /**
   * Rejilla con huecos: sólo emite las celdas (i,j) para las que keep(i,j) es true.
   * Las normales se suavizan sobre toda la rejilla y se orientan hacia fn(x,y,z).
   */
  addGridMasked(grid, keep, fn) {
    const R = grid.length;
    const C = grid[0].length;
    const norms = Array.from({ length: R }, () => Array.from({ length: C }, () => [0, 0, 0]));
    for (let r = 0; r < R - 1; r++) {
      for (let c = 0; c < C - 1; c++) {
        const a = grid[r][c];
        const b = grid[r + 1][c];
        const d = grid[r][c + 1];
        const ux = b[0] - a[0],
          uy = b[1] - a[1],
          uz = b[2] - a[2];
        const vx = d[0] - a[0],
          vy = d[1] - a[1],
          vz = d[2] - a[2];
        const nx = uy * vz - uz * vy;
        const ny = uz * vx - ux * vz;
        const nz = ux * vy - uy * vx;
        for (const [rr, cc] of [
          [r, c],
          [r + 1, c],
          [r, c + 1],
          [r + 1, c + 1],
        ]) {
          norms[rr][cc][0] += nx;
          norms[rr][cc][1] += ny;
          norms[rr][cc][2] += nz;
        }
      }
    }
    const base = this.pos.length / 3;
    const i0 = this.idx.length;
    let s = 0;
    for (let r = 0; r < R; r++) {
      for (let c = 0; c < C; c++) {
        const p = grid[r][c];
        const n = norms[r][c];
        const l = Math.hypot(n[0], n[1], n[2]) || 1;
        this.pos.push(p[0], p[1], p[2]);
        this.nrm.push(n[0] / l, n[1] / l, n[2] / l);
        this.uv.push(c / Math.max(1, C - 1), r / Math.max(1, R - 1));
        const d = fn(p[0], p[1], p[2]);
        s += (n[0] / l) * d[0] + (n[1] / l) * d[1] + (n[2] / l) * d[2];
      }
    }
    for (let r = 0; r < R - 1; r++) {
      for (let c = 0; c < C - 1; c++) {
        if (!keep(r, c)) continue;
        const a = base + r * C + c;
        const b = base + (r + 1) * C + c;
        const d = base + r * C + c + 1;
        const e = base + (r + 1) * C + c + 1;
        this.idx.push(a, b, d, b, e, d);
      }
    }
    if (s < 0) this._flipRange(base, i0);
  }

  /** Polígono 2D (x,y) extruido en Z entre z0 y z1 (cerrado con tapas). */
  addExtrudeZ(poly, z0, z1) {
    this.addLoft(
      [poly.map(([x, y]) => [x, y, z0]), poly.map(([x, y]) => [x, y, z1])],
      true,
      true,
    );
  }
  /** Polígono 2D (y,z) extruido en X entre x0 y x1. */
  addExtrudeX(poly, x0, x1) {
    this.addLoft(
      [poly.map(([y, z]) => [x0, y, z]), poly.map(([y, z]) => [x1, y, z])],
      true,
      true,
    );
  }
  /** Polígono 2D (x,z) extruido en Y entre y0 y y1. */
  addExtrudeY(poly, y0, y1) {
    this.addLoft(
      [poly.map(([x, z]) => [x, y0, z]), poly.map(([x, z]) => [x, y1, z])],
      true,
      true,
    );
  }

  /** Elipsoide con normales correctas. */
  addEllipsoid(cx, cy, cz, rx, ry, rz, latSegs = 10, lonSegs = 16) {
    const base = this.pos.length / 3;
    for (let i = 0; i <= latSegs; i++) {
      const phi = (i / latSegs) * Math.PI;
      const sp = Math.sin(phi),
        cp = Math.cos(phi);
      for (let j = 0; j <= lonSegs; j++) {
        const th = (j / lonSegs) * Math.PI * 2;
        const ux = sp * Math.cos(th),
          uy = cp,
          uz = sp * Math.sin(th);
        this.pos.push(cx + ux * rx, cy + uy * ry, cz + uz * rz);
        let nx = ux / rx,
          ny = uy / ry,
          nz = uz / rz;
        const l = Math.hypot(nx, ny, nz) || 1;
        this.nrm.push(nx / l, ny / l, nz / l);
        this.uv.push(j / lonSegs, i / latSegs);
      }
    }
    const stride = lonSegs + 1;
    for (let i = 0; i < latSegs; i++) {
      for (let j = 0; j < lonSegs; j++) {
        const a = base + i * stride + j;
        const b = a + stride;
        this.idx.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
  }

  /** Caja con esquinas biseladas (chaflán simple) para piezas de interior. */
  addBevelBox(x0, x1, y0, y1, z0, z1, b = 0.01) {
    const xa = Math.min(x0, x1),
      xb = Math.max(x0, x1);
    const ya = Math.min(y0, y1),
      yb = Math.max(y0, y1);
    const za = Math.min(z0, z1),
      zb = Math.max(z0, z1);
    b = Math.min(b, (xb - xa) / 2.2, (yb - ya) / 2.2, (zb - za) / 2.2);
    // Perfil octogonal en YZ extruido en X (bordes largos biselados) + tapas
    const poly = [
      [ya + b, za],
      [yb - b, za],
      [yb, za + b],
      [yb, zb - b],
      [yb - b, zb],
      [ya + b, zb],
      [ya, zb - b],
      [ya, za + b],
    ];
    this.addExtrudeX(poly, xa, xb);
  }

  /** Tubo poligonal fino con puntos de control (sin suavizado adicional). */
  addPolyTube(points, r, segs = 8) {
    for (let i = 0; i < points.length - 1; i++) {
      this.addTube(points[i], points[i + 1], r, r, segs, false);
    }
    // nudos esféricos de unión para que no se vean huecos en las esquinas
    for (let i = 1; i < points.length - 1; i++) {
      this.addSphere(points[i][0], points[i][1], points[i][2], r * 1.02, 5, segs);
    }
  }
}

/**
 * Empaqueta partes y materiales en un GLB 2.0 binario (sin texturas).
 * @param {{name:string, prim:PrimBuilder, matIdx:number}[]} parts
 * @param {object[]} materials
 * @param {string} outPath
 * @param {string} generator
 */
export function writeGlb(parts, materials, outPath, generator) {
  let totalVerts = 0;
  let totalTris = 0;
  for (const part of parts) {
    if (!part.prim || !part.prim.pos.length || !part.prim.idx.length) continue;
    totalVerts += part.prim.pos.length / 3;
    totalTris += part.prim.idx.length / 3;
  }
  const { glb, meshCount } = packGlb({ parts, materials, generator });
  const out = path.resolve(outPath);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, glb);
  return { path: out, bytes: glb.length, meshes: meshCount, verts: totalVerts, tris: totalTris };
}
