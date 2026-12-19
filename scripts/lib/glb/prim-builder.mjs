export class PrimBuilder {
  constructor() {
    this.pos = [];
    this.nrm = [];
    this.uv = [];
    this.idx = [];
  }

  addQuad(p0, p1, p2, p3, n = null, uv0 = [0, 0], uv1 = [1, 0], uv2 = [1, 1], uv3 = [0, 1]) {
    let nrm = n;
    if (!nrm) {
      const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2];
      const vx = p3[0] - p0[0], vy = p3[1] - p0[1], vz = p3[2] - p0[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const len = Math.hypot(nx, ny, nz) || 1;
      nrm = [nx / len, ny / len, nz / len];
    }
    const base = this.pos.length / 3;
    const pts = [p0, p1, p2, p3];
    const uvs = [uv0, uv1, uv2, uv3];
    for (let i = 0; i < 4; i++) {
      this.pos.push(pts[i][0], pts[i][1], pts[i][2]);
      this.nrm.push(nrm[0], nrm[1], nrm[2]);
      this.uv.push(uvs[i][0], uvs[i][1]);
    }
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  addQuadAuto(p0, p1, p2, p3, flip = false) {
    const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2];
    const vx = p3[0] - p0[0], vy = p3[1] - p0[1], vz = p3[2] - p0[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;
    if (flip) this.addQuad(p0, p3, p2, p1, [-nx, -ny, -nz]);
    else this.addQuad(p0, p1, p2, p3, [nx, ny, nz]);
  }

  addBox(x0, x1, y0, y1, z0, z1) {
    const xa = Math.min(x0, x1),
      xb = Math.max(x0, x1);
    const ya = Math.min(y0, y1),
      yb = Math.max(y0, y1);
    const za = Math.min(z0, z1),
      zb = Math.max(z0, z1);
    this.addQuad([xb, ya, zb], [xb, ya, za], [xb, yb, za], [xb, yb, zb], [1, 0, 0]);
    this.addQuad([xa, ya, za], [xa, ya, zb], [xa, yb, zb], [xa, yb, za], [-1, 0, 0]);
    this.addQuad([xa, yb, zb], [xb, yb, zb], [xb, yb, za], [xa, yb, za], [0, 1, 0]);
    this.addQuad([xa, ya, za], [xb, ya, za], [xb, ya, zb], [xa, ya, zb], [0, -1, 0]);
    this.addQuad([xa, ya, zb], [xb, ya, zb], [xb, yb, zb], [xa, yb, zb], [0, 0, 1]);
    this.addQuad([xb, ya, za], [xa, ya, za], [xa, yb, za], [xb, yb, za], [0, 0, -1]);
  }

  addSphere(cx, cy, cz, r, latSegs = 10, lonSegs = 14) {
    const base = this.pos.length / 3;
    for (let i = 0; i <= latSegs; i++) {
      const phi = (i / latSegs) * Math.PI;
      const sp = Math.sin(phi),
        cp = Math.cos(phi);
      for (let j = 0; j <= lonSegs; j++) {
        const theta = (j / lonSegs) * Math.PI * 2;
        const nx = sp * Math.cos(theta);
        const ny = cp;
        const nz = sp * Math.sin(theta);
        this.pos.push(cx + nx * r, cy + ny * r, cz + nz * r);
        this.nrm.push(nx, ny, nz);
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

  addTube(p0, p1, r0, r1 = r0, segs = 12, cap = true) {
    const dx = p1[0] - p0[0],
      dy = p1[1] - p0[1],
      dz = p1[2] - p0[2];
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-6) return;
    const tx = dx / len,
      ty = dy / len,
      tz = dz / len;
    const up = Math.abs(ty) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    let bx = ty * up[2] - tz * up[1];
    let by = tz * up[0] - tx * up[2];
    let bz = tx * up[1] - ty * up[0];
    const bl = Math.hypot(bx, by, bz) || 1;
    bx /= bl;
    by /= bl;
    bz /= bl;
    const nx = by * tz - bz * ty;
    const ny = bz * tx - bx * tz;
    const nz = bx * ty - by * tx;
    const ring0 = [];
    const ring1 = [];
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const c = Math.cos(a),
        s = Math.sin(a);
      ring0.push([
        p0[0] + (bx * c + nx * s) * r0,
        p0[1] + (by * c + ny * s) * r0,
        p0[2] + (bz * c + nz * s) * r0,
      ]);
      ring1.push([
        p1[0] + (bx * c + nx * s) * r1,
        p1[1] + (by * c + ny * s) * r1,
        p1[2] + (bz * c + nz * s) * r1,
      ]);
    }
    this.addLoft([ring0, ring1], true, cap);
  }

  addCurvedPipe(ctrlPts, r0, r1 = r0, radialSegs = 10, subSteps = 2, cap = true) {
    let pts = ctrlPts;
    for (let s = 0; s < subSteps; s++) {
      const next = [pts[0]];
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i],
          b = pts[i + 1];
        next.push([
          a[0] * 0.75 + b[0] * 0.25,
          a[1] * 0.75 + b[1] * 0.25,
          a[2] * 0.75 + b[2] * 0.25,
        ]);
        next.push([
          a[0] * 0.25 + b[0] * 0.75,
          a[1] * 0.25 + b[1] * 0.75,
          a[2] * 0.25 + b[2] * 0.75,
        ]);
      }
      next.push(pts[pts.length - 1]);
      pts = next;
    }

    const rings = [];
    let prevB = null;
    for (let i = 0; i < pts.length; i++) {
      const pPrev = pts[Math.max(0, i - 1)];
      const pNext = pts[Math.min(pts.length - 1, i + 1)];
      let tx = pNext[0] - pPrev[0],
        ty = pNext[1] - pPrev[1],
        tz = pNext[2] - pPrev[2];
      const tl = Math.hypot(tx, ty, tz) || 1;
      tx /= tl;
      ty /= tl;
      tz /= tl;

      let bx, by, bz;
      if (!prevB) {
        const up = Math.abs(ty) < 0.9 ? [0, 1, 0] : [1, 0, 0];
        bx = ty * up[2] - tz * up[1];
        by = tz * up[0] - tx * up[2];
        bz = tx * up[1] - ty * up[0];
      } else {
        const dot = prevB[0] * tx + prevB[1] * ty + prevB[2] * tz;
        bx = prevB[0] - dot * tx;
        by = prevB[1] - dot * ty;
        bz = prevB[2] - dot * tz;
      }
      const bl = Math.hypot(bx, by, bz) || 1;
      bx /= bl;
      by /= bl;
      bz /= bl;
      prevB = [bx, by, bz];

      const nx = by * tz - bz * ty;
      const ny = bz * tx - bx * tz;
      const nz = bx * ty - by * tx;
      const t = i / Math.max(1, pts.length - 1);
      const r = r0 + (r1 - r0) * t;
      const ring = [];
      for (let k = 0; k < radialSegs; k++) {
        const a = (k / radialSegs) * Math.PI * 2;
        const ca = Math.cos(a),
          sa = Math.sin(a);
        ring.push([
          pts[i][0] + (bx * ca + nx * sa) * r,
          pts[i][1] + (by * ca + ny * sa) * r,
          pts[i][2] + (bz * ca + nz * sa) * r,
        ]);
      }
      rings.push(ring);
    }
    this.addLoft(rings, true, cap);
  }

  addGrid(grid, flip = false) {
    const R = grid.length;
    const C = grid[0].length;
    const norms = Array.from({ length: R }, () =>
      Array.from({ length: C }, () => [0, 0, 0]),
    );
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
        let nx = uy * vz - uz * vy;
        let ny = uz * vx - ux * vz;
        let nz = ux * vy - uy * vx;
        if (flip) {
          nx = -nx;
          ny = -ny;
          nz = -nz;
        }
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
    for (let r = 0; r < R; r++) {
      for (let c = 0; c < C; c++) {
        const p = grid[r][c];
        const n = norms[r][c];
        const l = Math.hypot(n[0], n[1], n[2]) || 1;
        this.pos.push(p[0], p[1], p[2]);
        this.nrm.push(n[0] / l, n[1] / l, n[2] / l);
        this.uv.push(c / Math.max(1, C - 1), r / Math.max(1, R - 1));
      }
    }
    for (let r = 0; r < R - 1; r++) {
      for (let c = 0; c < C - 1; c++) {
        const a = base + r * C + c;
        const b = base + (r + 1) * C + c;
        const d = base + r * C + c + 1;
        const e = base + (r + 1) * C + c + 1;
        if (flip) this.idx.push(a, d, b, b, d, e);
        else this.idx.push(a, b, d, b, e, d);
      }
    }
  }

  addLoft(rings, closed = true, capEnds = false) {
    const R = rings.length;
    const N = rings[0].length;
    const M = closed ? N : N - 1;
    const norms = Array.from({ length: R }, () =>
      Array.from({ length: N }, () => [0, 0, 0]),
    );
    for (let r = 0; r < R - 1; r++) {
      for (let i = 0; i < M; i++) {
        const j = (i + 1) % N;
        const a = rings[r][i];
        const b = rings[r + 1][i];
        const c = rings[r][j];
        const ux = b[0] - a[0],
          uy = b[1] - a[1],
          uz = b[2] - a[2];
        const vx = c[0] - a[0],
          vy = c[1] - a[1],
          vz = c[2] - a[2];
        const nx = uy * vz - uz * vy;
        const ny = uz * vx - ux * vz;
        const nz = ux * vy - uy * vx;
        for (const [rr, ii] of [
          [r, i],
          [r + 1, i],
          [r, j],
          [r + 1, j],
        ]) {
          norms[rr][ii][0] += nx;
          norms[rr][ii][1] += ny;
          norms[rr][ii][2] += nz;
        }
      }
    }
    const base = this.pos.length / 3;
    for (let r = 0; r < R; r++) {
      for (let i = 0; i < N; i++) {
        const p = rings[r][i];
        const n = norms[r][i];
        const l = Math.hypot(n[0], n[1], n[2]) || 1;
        this.pos.push(p[0], p[1], p[2]);
        this.nrm.push(n[0] / l, n[1] / l, n[2] / l);
        this.uv.push(i / N, r / Math.max(1, R - 1));
      }
    }
    for (let r = 0; r < R - 1; r++) {
      for (let i = 0; i < M; i++) {
        const j = (i + 1) % N;
        const a = base + r * N + i;
        const b = base + (r + 1) * N + i;
        const c = base + r * N + j;
        const d = base + (r + 1) * N + j;
        this.idx.push(a, b, c, b, d, c);
      }
    }
    if (capEnds && closed && N >= 3 && R >= 2) {
      for (const endIdx of [0, R - 1]) {
        const ring = rings[endIdx];
        const adjRing = rings[endIdx === 0 ? 1 : R - 2];
        let cx = 0,
          cy = 0,
          cz = 0;
        let ax = 0,
          ay = 0,
          az = 0;
        for (let i = 0; i < N; i++) {
          cx += ring[i][0];
          cy += ring[i][1];
          cz += ring[i][2];
          ax += adjRing[i][0];
          ay += adjRing[i][1];
          az += adjRing[i][2];
        }
        cx /= N;
        cy /= N;
        cz /= N;
        ax /= N;
        ay /= N;
        az /= N;
        const dirX = cx - ax,
          dirY = cy - ay,
          dirZ = cz - az;
        const p0 = ring[0],
          p1 = ring[1];
        const ux = p0[0] - cx,
          uy = p0[1] - cy,
          uz = p0[2] - cz;
        const vx = p1[0] - cx,
          vy = p1[1] - cy,
          vz = p1[2] - cz;
        let nx = uy * vz - uz * vy;
        let ny = uz * vx - ux * vz;
        let nz = ux * vy - uy * vx;
        const l = Math.hypot(nx, ny, nz) || 1;
        nx /= l;
        ny /= l;
        nz /= l;
        const flipCap = nx * dirX + ny * dirY + nz * dirZ < 0;
        if (flipCap) {
          nx = -nx;
          ny = -ny;
          nz = -nz;
        }
        const cVert = this.pos.length / 3;
        this.pos.push(cx, cy, cz);
        this.nrm.push(nx, ny, nz);
        this.uv.push(0.5, 0.5);
        const startV = this.pos.length / 3;
        for (let i = 0; i < N; i++) {
          this.pos.push(ring[i][0], ring[i][1], ring[i][2]);
          this.nrm.push(nx, ny, nz);
          this.uv.push(i / N, 0);
        }
        for (let i = 0; i < N; i++) {
          const j = (i + 1) % N;
          if (flipCap) this.idx.push(cVert, startV + j, startV + i);
          else this.idx.push(cVert, startV + i, startV + j);
        }
      }
    }
  }

  /** Guardabarros interior cilíndrico suave cerrando el paso de rueda */
  addWheelWellLiner(cx, cy, rWell, zInner, zOuter, side, segs = 32) {
    const base = this.pos.length / 3;
    const aStart = -0.14;
    const aEnd = Math.PI + 0.14;
    for (let i = 0; i <= segs; i++) {
      const a = aStart + (i / segs) * (aEnd - aStart);
      const ca = Math.cos(a),
        sa = Math.sin(a);
      const x = cx + ca * rWell;
      const y = cy + sa * rWell;
      const nx = -ca,
        ny = -sa;
      this.pos.push(x, y, side * zInner, x, y, side * zOuter);
      this.nrm.push(nx, ny, 0, nx, ny, 0);
      this.uv.push(i / segs, 0, i / segs, 1);
    }
    for (let i = 0; i < segs; i++) {
      const k = base + i * 2;
      if (side > 0) this.idx.push(k, k + 2, k + 3, k, k + 3, k + 1);
      else this.idx.push(k, k + 3, k + 2, k, k + 1, k + 3);
    }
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
