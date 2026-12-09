"use strict";
// Generación procedural de árboles ramificados (tronco, ramas y copa)
(() => {
  const VF = (typeof globalThis !== "undefined" && globalThis.VegetationFactory) || {};
  const { VEG_BARK, VegLeafBuf, vegTileUV, vegTube, vegCard, _vn, _vx } = VF;
  function vegGenTree(P, seed) {
    const mb = new MeshBuilder(4096),
      rnd = mkRng(seed),
      rr = (a, b) => a + (b - a) * rnd(),
      LB = new VegLeafBuf(),
      rl = mkRng(seed * 7 + 3),
      rq = (a, b) => a + (b - a) * rl();
    mb.leaves = LB;
    const up = [0, 1, 0],
      H = P.H,
      la = rr(0, TAU),
      nT = P.trunkSeg || 9,
      tp = [];
    for (let i = 0; i <= nT; i++) {
      const t = i / nT;
      tp.push([
        Math.cos(la) * P.lean * H * t * t +
          Math.sin(t * 4.3 + seed) * P.wob * t,
        H * t,
        Math.sin(la) * P.lean * H * t * t +
          Math.cos(t * 3.7 + seed * 1.3) * P.wob * t,
      ]);
    }
    // radio del tronco: casi cilíndrico hasta la copa (ligero afinamiento), afina dentro de la copa; ensanchamiento corto en la base (raíces)
    const c0 = P.crown0,
      fl = P.flare === undefined ? 0.38 : P.flare;
    const tR = (t) =>
      P.r0 *
        (1 + fl * Math.exp((-t * H) / (P.r0 * 1.8))) *
        (t < c0
          ? 1 - (0.28 * t) / c0
          : 0.72 * Math.pow(Math.max(0.02, 1 - (t - c0) / (1 - c0)), 0.7)) +
      0.025;
    const tAt = (t) => {
      const f = sat(t) * nT,
        i = Math.min(nT - 1, Math.floor(f)),
        u = f - i;
      return [
        lerp(tp[i][0], tp[i + 1][0], u),
        lerp(tp[i][1], tp[i + 1][1], u),
        lerp(tp[i][2], tp[i + 1][2], u),
      ];
    };
    const bc = VEG_BARK[P.bark];
    mb.color(bc[0], bc[1], bc[2], 1);
    vegTube(mb, tp, (i) => tR(i / nT), P.trunkRad || 8, 0, 0.12, P.bark, 0);
    const top = tAt(1),
      C = {
        c: [
          top[0] * 0.6,
          H * (P.crown0 + (1 - P.crown0) * 0.6) + P.card * 0.3,
          top[2] * 0.6,
        ],
        r: H * P.bLen[0] * 0.9 + P.card,
        h: H + P.card,
        tint: [1, 1, 1],
      };
    let BT = [1, 1, 1]; // tono de la rama actual
    const newBT = () => {
      const y = rnd();
      BT =
        y < 0.16
          ? [1.14, 1.08, 0.84]
          : y > 0.86
            ? [0.84, 0.9, 0.88]
            : [rr(0.93, 1.07), rr(0.95, 1.05), rr(0.86, 1.0)];
    };
    const cards = (b, d, n, w, sz) => {
      for (let q = 0; q < n; q++) {
        const sp = P.spread || 0.9;
        let dir = _vn([
          d[0] * 0.8 + rr(-sp, sp),
          d[1] * 0.8 + rr(-sp * 0.5, sp),
          d[2] * 0.8 + rr(-sp, sp),
        ]);
        let side = _vn(
          _vx(dir, _vn([rr(-0.8, 0.8), rr(0.2, 1), rr(-0.8, 0.8)])),
        );
        const L = sz * rr(0.75, 1.25),
          o = (P.scat || sz * 0.35) * (0.4 + 0.6 * rnd());
        const cj = rr(0.93, 1.07);
        C.tint = [BT[0] * cj, BT[1] * cj, BT[2] * rr(0.94, 1.04)];
        const cb = [
          b[0] - dir[0] * L * 0.15 + rr(-o, o),
          b[1] - dir[1] * L * 0.15 + rr(-o, o) * 0.6,
          b[2] - dir[2] * L * 0.15 + rr(-o, o),
        ];
        vegCard(
          mb,
          cb,
          dir,
          side,
          L,
          L * P.aspect,
          P.tiles[Math.floor(rnd() * P.tiles.length)],
          C,
          w,
          rnd,
          q % 3 === 0 ? P.droop : 0,
          q % 3 === 0 ? 2 : 1,
        );
        const cn = _vn(_vx(side, dir)),
          nL = P.leafN || 0,
          Wd = L * P.aspect;
        for (let e = 0; e < nL; e++) {
          const t = rq(0.12, 1.08),
            lt = rq(-0.56, 0.56),
            no = rq(-0.22, 0.22) * L;
          const lb = [
            cb[0] + dir[0] * L * t + side[0] * Wd * lt + cn[0] * no,
            cb[1] +
              dir[1] * L * t +
              side[1] * Wd * lt +
              cn[1] * no -
              (q % 3 === 0 ? P.droop * t * t * L : 0),
            cb[2] + dir[2] * L * t + side[2] * Wd * lt + cn[2] * no,
          ];
          const ex = (lb[0] - C.c[0]) / C.r,
            ey = (lb[1] - C.c[1]) / C.r,
            ez = (lb[2] - C.c[2]) / C.r,
            dd = Math.hypot(ex, ey, ez) || 1;
          const ao =
            (0.3 + 0.7 * Math.pow(sat(dd), 1.7)) *
            (0.72 + 0.28 * sat(lb[1] / C.h));
          if (ao < 0.42 && rl() < 0.75) continue;
          const out = [ex / dd, ey / dd, ez / dd];
          let ax = _vn([
            dir[0] * 0.45 + out[0] * 0.55 + rq(-0.7, 0.7),
            dir[1] * 0.3 +
              out[1] * 0.3 +
              rq(-0.55, 0.45) -
              (P.leafDroop || 0.25),
            dir[2] * 0.45 + out[2] * 0.55 + rq(-0.7, 0.7),
          ]);
          let nl = _vn([
            out[0] * 0.5 + rq(-0.5, 0.5),
            0.8 + out[1] * 0.3 + rq(-0.3, 0.3),
            out[2] * 0.5 + rq(-0.5, 0.5),
          ]);
          const sd = _vn(_vx(ax, nl));
          nl = _vx(sd, ax);
          const ll = P.leafL * rq(0.72, 1.25),
            lj = rq(0.9, 1.1);
          const tn = [
            C.tint[0] * lj,
            C.tint[1] * lj,
            C.tint[2] * rq(0.92, 1.06),
          ];
          LB.add(
            lb,
            ax,
            sd,
            nl,
            ll,
            ll * (P.leafAsp || 0.42) * 0.5,
            Math.min(1, w + 0.1),
            Math.floor(rl() * 255),
            ao,
            tn,
            P.leafType || 0,
          );
        }
      }
    };
    for (let k = 0; k < P.nB; k++) {
      const u = (k + rr(0.2, 0.8)) / P.nB,
        t = P.crown0 + (1 - P.crown0) * Math.pow(u, 0.85),
        az = k * 2.39996 + rr(-0.3, 0.3);
      const el = (lerp(P.bAng[0], P.bAng[1], u) * PI) / 180,
        L = H * lerp(P.bLen[0], P.bLen[1], u) * rr(0.8, 1.2);
      let d = [
          Math.cos(el) * Math.cos(az),
          Math.sin(el),
          Math.cos(el) * Math.sin(az),
        ],
        p = tAt(t);
      const pts = [p],
        dirs = [d],
        nS = 4;
      for (let j = 0; j < nS; j++) {
        p = [
          p[0] + (d[0] * L) / nS,
          p[1] + (d[1] * L) / nS,
          p[2] + (d[2] * L) / nS,
        ];
        pts.push(p);
        d = _vn([
          d[0] + rr(-0.12, 0.12),
          d[1] + P.upCurve * 0.22 + rr(-0.08, 0.08),
          d[2] + rr(-0.12, 0.12),
        ]);
        dirs.push(d);
      }
      const r0 = Math.min(tR(t) * 0.6, 0.02 + L * 0.022);
      mb.color(bc[0], bc[1], bc[2], 0.8);
      vegTube(
        mb,
        pts,
        (i) => lerp(r0, 0.035, i / nS),
        P.brRad || 5,
        0.12,
        0.9,
        P.bark,
        k,
      );
      newBT();
      cards(p, d, P.tipCards, 0.9, P.card);
      for (let s = 0; s < P.sub; s++) {
        const f = 0.3 + (0.62 * (s + rr(0.1, 0.9))) / P.sub,
          fi = f * nS,
          i0 = Math.min(nS - 1, Math.floor(fi)),
          fu = fi - i0;
        const o = [
            lerp(pts[i0][0], pts[i0 + 1][0], fu),
            lerp(pts[i0][1], pts[i0 + 1][1], fu),
            lerp(pts[i0][2], pts[i0 + 1][2], fu),
          ],
          bd = dirs[i0];
        const perp = _vn(_vx(bd, up)),
          sg = s % 2 ? 1 : -1;
        let sd = _vn([
          bd[0] * 0.55 + perp[0] * sg * rr(0.6, 1.0),
          bd[1] * 0.55 + rr(-0.05, 0.55),
          bd[2] * 0.55 + perp[2] * sg * rr(0.6, 1.0),
        ]);
        const sl = L * rr(0.3, 0.5) * (1 - f * 0.35),
          e1 = [
            o[0] + sd[0] * sl * 0.5,
            o[1] + sd[1] * sl * 0.5,
            o[2] + sd[2] * sl * 0.5,
          ];
        sd = _vn([sd[0], sd[1] + P.upCurve * 0.2, sd[2]]);
        const e2 = [
          e1[0] + sd[0] * sl * 0.5,
          e1[1] + sd[1] * sl * 0.5,
          e1[2] + sd[2] * sl * 0.5,
        ];
        const rs = lerp(r0, 0.035, f) * 0.6;
        mb.color(bc[0], bc[1], bc[2], 0.7);
        vegTube(
          mb,
          [o, e1, e2],
          (i) => lerp(rs, 0.02, i / 2),
          3,
          0.12 + 0.78 * f,
          1,
          P.bark,
          s,
        );
        cards(e2, sd, P.subCards, 0.95, P.card * 0.92);
        if (P.midCards) cards(e1, sd, P.midCards, 0.8, P.card * 0.8);
      }
    }
    cards(top, up, P.topCards || 3, 0.6, P.card);
    return mb;
  }


  VF.vegGenTree = vegGenTree;
})();
