"use strict";
// Primitivas avanzadas de MeshBuilder: barrido (sweep), tubos y superficies paramétricas (patch)
class _MeshPrimitivesMixin {
  sweep(path, prof, opts) {
    opts = opts || {};
    const up = opts.up || [0, 1, 0],
      n = path.length,
      np = prof.length,
      closedP = !!opts.closedProfile,
      hard = !!opts.hard;
    const frames = [];
    for (let i = 0; i < n; i++) {
      const a = path[opts.closed ? (i - 1 + n) % n : Math.max(0, i - 1)],
        b = path[opts.closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
      let tx = b[0] - a[0],
        ty = b[1] - a[1],
        tz = b[2] - a[2];
      let l = 1 / (Math.hypot(tx, ty, tz) || 1);
      tx *= l;
      ty *= l;
      tz *= l;
      let sx = ty * up[2] - tz * up[1],
        sy = tz * up[0] - tx * up[2],
        sz = tx * up[1] - ty * up[0];
      l = 1 / (Math.hypot(sx, sy, sz) || 1);
      sx *= l;
      sy *= l;
      sz *= l;
      const ux = sy * tz - sz * ty,
        uy = sz * tx - sx * tz,
        uz = sx * ty - sy * tx;
      frames.push([sx, sy, sz, ux, uy, uz]);
    }
    const cnt = closedP ? np : np - 1;
    const rows = opts.closed ? n + 1 : n;
    const emit = (k0, k1) => {
      // franja para el segmento de perfil k0->k1 (hard) o todos (suave)
      const base = this.nv;
      const ks = hard ? [k0, k1] : null;
      const m = hard ? 2 : closedP ? np + 1 : np;
      for (let r = 0; r < rows; r++) {
        const i = r % n,
          p = path[i],
          f = frames[i];
        let dist = opts.vScale ? r * opts.vScale : r / (rows - 1);
        for (let q = 0; q < m; q++) {
          const k = hard ? ks[q] : q % np;
          const pr = prof[k];
          let na, nb;
          if (hard) {
            const pa = prof[k0],
              pb = prof[k1];
            na = pb[1] - pa[1];
            nb = -(pb[0] - pa[0]);
          } else {
            const pa = prof[closedP ? (k - 1 + np) % np : Math.max(0, k - 1)],
              pb = prof[closedP ? (k + 1) % np : Math.min(np - 1, k + 1)];
            na = pb[1] - pa[1];
            nb = -(pb[0] - pa[0]);
          }
          this.v(
            p[0] + f[0] * pr[0] + f[3] * pr[1],
            p[1] + f[1] * pr[0] + f[4] * pr[1],
            p[2] + f[2] * pr[0] + f[5] * pr[1],
            f[0] * na + f[3] * nb,
            f[1] * na + f[4] * nb,
            f[2] * na + f[5] * nb,
            q / (m - 1),
            dist,
          );
        }
      }
      for (let r = 0; r < rows - 1; r++)
        for (let q = 0; q < m - 1; q++) {
          const a = base + r * m + q;
          this.quadI(a, a + m, a + m + 1, a + 1);
        }
    };
    if (hard) for (let k = 0; k < cnt; k++) emit(k, (k + 1) % np);
    else emit();
  }
  // Tubo cilíndrico a lo largo de una trayectoria
  tube(path, r, seg, opts) {
    const prof = [];
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * TAU;
      prof.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
    this.sweep(path, prof, Object.assign({ closedProfile: true }, opts || {}));
  }
  // Superficie paramétrica P=fn(u,v,out) en [u0,u1]x[v0,v1], con recorte por campo escalar field(u,v,P) < 0 = conservar
  // (marching squares: borde nítido en nivel cero). opts: nu,nv, field, flip, rim (profundidad del reborde en el corte),
  // rimMat (fn invocada antes de emitir el reborde), uv(u,v,P)->[u,v], eps (paso de diferencia finita)
  patch(fn, u0, u1, v0, v1, opts) {
    const nu = opts.nu,
      nv = opts.nv,
      field = opts.field,
      flip = !!opts.flip,
      eps = opts.eps || 1e-3;
    const du = (u1 - u0) / nu,
      dv = (v1 - v0) / nv,
      W = nu + 1;
    const P = _fd0,
      Pa = _fd1,
      Pb = _fd2,
      N = _fd3;
    const sv = field ? new Float32Array(W * (nv + 1)) : null;
    const vi = new Int32Array(W * (nv + 1)).fill(-1),
      eh = new Int32Array(W * (nv + 1)).fill(-1),
      ev = new Int32Array(W * (nv + 1)).fill(-1);
    const eu = eps * (u1 - u0),
      evv = eps * (v1 - v0);
    const nrm = (u, v) => {
      const ua = Math.max(u0, u - eu),
        ub = Math.min(u1, u + eu),
        va = Math.max(v0, v - evv),
        vb = Math.min(v1, v + evv);
      fn(ua, v, Pa);
      fn(ub, v, Pb);
      const ax = Pb[0] - Pa[0],
        ay = Pb[1] - Pa[1],
        az = Pb[2] - Pa[2];
      fn(u, va, Pa);
      fn(u, vb, Pb);
      const bx = Pb[0] - Pa[0],
        by = Pb[1] - Pa[1],
        bz = Pb[2] - Pa[2];
      let nx = ay * bz - az * by,
        ny = az * bx - ax * bz,
        nz = ax * by - ay * bx;
      if (flip) {
        nx = -nx;
        ny = -ny;
        nz = -nz;
      }
      const l = Math.hypot(nx, ny, nz) || 1;
      N[0] = nx / l;
      N[1] = ny / l;
      N[2] = nz / l;
    };
    const emit = (u, v) => {
      fn(u, v, P);
      const px = P[0],
        py = P[1],
        pz = P[2];
      nrm(u, v);
      let tu = u,
        tv = v;
      if (opts.uv) {
        const t = opts.uv(u, v, P);
        tu = t[0];
        tv = t[1];
      }
      return this.v(px, py, pz, N[0], N[1], N[2], tu, tv);
    };
    if (field)
      for (let j = 0; j <= nv; j++)
        for (let i = 0; i <= nu; i++) {
          const u = u0 + i * du,
            v = v0 + j * dv;
          fn(u, v, P);
          sv[j * W + i] = field(u, v, P);
        }
    const gv = (i, j) => {
      const k = j * W + i;
      if (vi[k] < 0) vi[k] = emit(u0 + i * du, v0 + j * dv);
      return vi[k];
    };
    // Cruce en arista entre (i,j) y vecino (horizontal: i+1; vertical: j+1), refinado por bisección
    const cross = (i, j, horiz) => {
      const k = j * W + i;
      const cache = horiz ? eh : ev;
      if (cache[k] >= 0) return cache[k];
      const sa = sv[k],
        sb = horiz ? sv[k + 1] : sv[k + W];
      let ta = 0,
        tb = 1,
        fa = sa,
        fb = sb,
        t = sa / (sa - sb);
      for (let it = 0; it < 6; it++) {
        const u = u0 + (i + (horiz ? t : 0)) * du,
          v = v0 + (j + (horiz ? 0 : t)) * dv;
        fn(u, v, P);
        const f = field(u, v, P);
        if (Math.abs(f) < 1e-5) break;
        if (f < 0 === fa < 0) {
          ta = t;
          fa = f;
        } else {
          tb = t;
          fb = f;
        }
        t = ta + ((tb - ta) * fa) / (fa - fb);
      }
      return (cache[k] = emit(
        u0 + (i + (horiz ? t : 0)) * du,
        v0 + (j + (horiz ? 0 : t)) * dv,
      ));
    };
    const poly = new Int32Array(8),
      isX = new Uint8Array(8);
    const rims = [];
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        if (!field) {
          const a = gv(i, j),
            b = gv(i + 1, j),
            c = gv(i + 1, j + 1),
            d = gv(i, j + 1);
          if (flip) this.quadI(a, d, c, b);
          else this.quadI(a, b, c, d);
          continue;
        }
        const k = j * W + i,
          s0 = sv[k] < 0,
          s1 = sv[k + 1] < 0,
          s2 = sv[k + W + 1] < 0,
          s3 = sv[k + W] < 0;
        if (!(s0 || s1 || s2 || s3)) continue;
        if (s0 && s1 && s2 && s3) {
          const a = gv(i, j),
            b = gv(i + 1, j),
            c = gv(i + 1, j + 1),
            d = gv(i, j + 1);
          if (flip) this.quadI(a, d, c, b);
          else this.quadI(a, b, c, d);
          continue;
        }
        let n = 0;
        if (s0) {
          isX[n] = 0;
          poly[n++] = gv(i, j);
        }
        if (s0 !== s1) {
          isX[n] = 1;
          poly[n++] = cross(i, j, true);
        }
        if (s1) {
          isX[n] = 0;
          poly[n++] = gv(i + 1, j);
        }
        if (s1 !== s2) {
          isX[n] = 1;
          poly[n++] = cross(i + 1, j, false);
        }
        if (s2) {
          isX[n] = 0;
          poly[n++] = gv(i + 1, j + 1);
        }
        if (s2 !== s3) {
          isX[n] = 1;
          poly[n++] = cross(i, j + 1, true);
        }
        if (s3) {
          isX[n] = 0;
          poly[n++] = gv(i, j + 1);
        }
        if (s3 !== s0) {
          isX[n] = 1;
          poly[n++] = cross(i, j, false);
        }
        for (let q = 1; q < n - 1; q++) {
          if (flip) this.tri(poly[0], poly[q + 1], poly[q]);
          else this.tri(poly[0], poly[q], poly[q + 1]);
        }
        if (opts.rim)
          for (let q = 0; q < n; q++) {
            const q2 = (q + 1) % n;
            if (isX[q] && isX[q2])
              rims.push(flip ? poly[q2] : poly[q], flip ? poly[q] : poly[q2]);
          }
      }
    if (opts.rim && rims.length) {
      if (opts.rimMat) opts.rimMat(this);
      const d = opts.rim,
        f = this.f32,
        s16 = this.i16;
      for (let q = 0; q < rims.length; q += 2) {
        const a = rims[q],
          b = rims[q + 1];
        const ax = f[a * 9],
          ay = f[a * 9 + 1],
          az = f[a * 9 + 2],
          bx = f[b * 9],
          by = f[b * 9 + 1],
          bz = f[b * 9 + 2];
        const anx = s16[a * 18 + 6] / 32767,
          any = s16[a * 18 + 7] / 32767,
          anz = s16[a * 18 + 8] / 32767;
        const bnx = s16[b * 18 + 6] / 32767,
          bny = s16[b * 18 + 7] / 32767,
          bnz = s16[b * 18 + 8] / 32767;
        const ex = bx - ax,
          ey = by - ay,
          ez = bz - az;
        // Normal del reborde = e × n (apunta hacia fuera). Las posiciones ya están en espacio final: escritura directa.
        const rx = ey * anz - ez * any,
          ry = ez * anx - ex * anz,
          rz = ex * any - ey * anx;
        const sx = this.xf;
        this.xf = null;
        const i0 = this.v(ax, ay, az, rx, ry, rz, 0, 0),
          i1 = this.v(
            ax - anx * d,
            ay - any * d,
            az - anz * d,
            rx,
            ry,
            rz,
            0,
            1,
          );
        const i2 = this.v(
            bx - bnx * d,
            by - bny * d,
            bz - bnz * d,
            rx,
            ry,
            rz,
            1,
            1,
          ),
          i3 = this.v(bx, by, bz, rx, ry, rz, 1, 0);
        this.xf = sx;
        this.tri(i0, i1, i2);
        this.tri(i0, i2, i3);
      }
    }
  }
  // Refleja (en plano de coordenadas) vértices/índices añadidos desde (v0,i0): axis 0=x,1=y,2=z
}
for (const k of Object.getOwnPropertyNames(_MeshPrimitivesMixin.prototype)) {
  if (k !== "constructor") MeshBuilder.prototype[k] = _MeshPrimitivesMixin.prototype[k];
}
