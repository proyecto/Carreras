"use strict";
// Generación procedural de palmeras, sotobosque, arbustos y catálogo de arquetipos
(() => {
  const VF = (typeof globalThis !== "undefined" && globalThis.VegetationFactory) || {};
  const {
    VEG_BARK,
    VegLeafBuf,
    vegTileUV,
    vegTube,
    vegCard,
    vegGenTree,
    _vn,
    _vx,
  } = VF;
  function vegGenPalm(seed) {
    const mb = new MeshBuilder(2048),
      rnd = mkRng(seed),
      rr = (a, b) => a + (b - a) * rnd(),
      H = 9.5,
      tp = [],
      nT = 10,
      la = rr(0, TAU);
    for (let i = 0; i <= nT; i++) {
      const t = i / nT;
      tp.push([Math.cos(la) * 1.3 * t * t, H * t, Math.sin(la) * 1.3 * t * t]);
    }
    const bc = VEG_BARK[2];
    mb.color(bc[0], bc[1], bc[2], 1);
    vegTube(
      mb,
      tp,
      (i) => 0.17 * (1 + 0.5 * Math.exp(-i * 0.9)) - (0.04 * i) / nT,
      7,
      0,
      0.25,
      2,
      0,
    );
    const top = tp[nT],
      C = { c: [top[0], H + 0.4, top[2]], r: 3.6, h: H + 2.5, tint: [1, 1, 1] },
      uv = vegTileUV(2),
      nF = 19;
    for (let k = 0; k < nF; k++) {
      const u = k / (nF - 1),
        az = k * 2.39996 + rr(-0.2, 0.2),
        el = lerp(1.25, -0.25, Math.pow(u, 0.8)) + rr(-0.1, 0.1),
        L = rr(3.3, 4.1) * (0.8 + 0.2 * Math.sin(u * PI)),
        Wd = 1.45,
        nS = 5;
      let d = [
          Math.cos(el) * Math.cos(az),
          Math.sin(el),
          Math.cos(el) * Math.sin(az),
        ],
        p = [top[0], top[1] - 0.1, top[2]];
      const base = mb.nv,
        ph = Math.floor(rnd() * 255);
      const dead = u > 0.9 ? 0.6 : 1;
      C.tint = [rr(0.9, 1.1) / dead, rr(0.92, 1.05) * dead, rr(0.8, 1) * dead];
      for (let j = 0; j <= nS; j++) {
        const t = j / nS,
          side = _vn(_vx(d, [0, 1, 0])),
          n = _vn(_vx(side, d));
        for (let q = -1; q <= 1; q++) {
          const fall = Math.abs(q) * Wd * (0.16 + 0.22 * t);
          const px = p[0] + side[0] * Wd * 0.5 * q - n[0] * fall,
            py = p[1] + side[1] * Wd * 0.5 * q - Math.abs(n[1]) * fall,
            pz = p[2] + side[2] * Wd * 0.5 * q - n[2] * fall;
          const ao = (q === 0 ? 0.5 : 0.75) + 0.25 * t,
            kc = 0.7 + 0.3 * ao;
          mb.color(C.tint[0] * kc, C.tint[1] * kc, C.tint[2] * kc, ao);
          mb.weight(0.25 + 0.75 * t);
          mb.mat(1, ph, 0, Math.round(lerp(30, 255, t) * (q === 0 ? 0.5 : 1)));
          mb.v(
            px,
            py,
            pz,
            n[0] * 0.5 + d[0] * 0.3 + side[0] * q * 0.5,
            Math.abs(n[1]) * 0.6 + 0.5,
            n[2] * 0.5 + d[2] * 0.3 + side[2] * q * 0.5,
            uv[0] + uv[2] * (0.5 + 0.5 * q),
            uv[1] + uv[3] * (1 - t),
          );
        }
        p = [
          p[0] + (d[0] * L) / nS,
          p[1] + (d[1] * L) / nS,
          p[2] + (d[2] * L) / nS,
        ];
        d = _vn([d[0], d[1] - 0.2 - 0.16 * j, d[2]]);
      }
      for (let j = 0; j < nS; j++) {
        const a = base + j * 3;
        mb.quadI(a, a + 1, a + 4, a + 3);
        mb.quadI(a + 1, a + 2, a + 5, a + 4);
      }
    }
    return mb;
  }

  function vegGenUnder(kind, seed) {
    const mb = new MeshBuilder(512),
      rnd = mkRng(seed),
      rr = (a, b) => a + (b - a) * rnd();
    const n = kind === 0 ? 18 : kind === 1 ? 11 : 15;
    const C = {
      c: [0, kind === 0 ? 0.8 : 0.3, 0],
      r: kind === 0 ? 1.5 : 1.1,
      h: kind === 0 ? 2.2 : 1.4,
      tint: [1, 1, 1],
    };
    for (let k = 0; k < n; k++) {
      const az = k * 2.39996 + rr(-0.3, 0.3),
        el =
          kind === 0
            ? rr(0.35, 1.35)
            : kind === 1
              ? rr(0.5, 1.0)
              : rr(1.0, 1.45);
      const dir = [
          Math.cos(el) * Math.cos(az),
          Math.sin(el),
          Math.cos(el) * Math.sin(az),
        ],
        side = _vn(_vx(dir, [0, 1, 0]));
      const L =
          kind === 0 ? rr(1.2, 1.9) : kind === 1 ? rr(0.9, 1.3) : rr(0.6, 1.45),
        Wd = kind === 0 ? L * 0.95 : kind === 1 ? L * 0.42 : rr(0.7, 1.1);
      const tk = kind === 0 ? 0.72 : 0.9;
      C.tint = [rr(0.85, 1.1) * tk, rr(0.9, 1.06) * tk, rr(0.8, 1) * tk];
      const off = kind === 0 ? rr(0, 0.5) : 0.05;
      vegCard(
        mb,
        [
          Math.cos(az) * off,
          kind === 0 ? rr(0.05, 0.5) : 0.02,
          Math.sin(az) * off,
        ],
        dir,
        side,
        L,
        Wd,
        kind === 0 ? (k % 3 ? 7 : 1) : kind === 1 ? 3 : 5,
        C,
        0.35,
        rnd,
        kind === 0 ? 0.12 : kind === 1 ? 0.55 : 0.3,
        3,
      );
    }
    return mb;
  }

  function vegGenBush(seed) {
    const mb = new MeshBuilder(1024),
      rnd = mkRng(seed),
      rr = (a, b) => a + (b - a) * rnd(),
      LB = new VegLeafBuf();
    mb.leaves = LB;
    const bc = VEG_BARK[0],
      C = { c: [0, 1.5, 0], r: 2.1, h: 3.4, tint: [1, 1, 1] };
    for (let k = 0; k < 6; k++) {
      const az = k * 2.39996 + rr(-0.4, 0.4),
        el = rr(0.75, 1.35),
        L = rr(1.5, 2.9),
        d = [
          Math.cos(el) * Math.cos(az),
          Math.sin(el),
          Math.cos(el) * Math.sin(az),
        ];
      const p0 = [Math.cos(az) * 0.12, 0, Math.sin(az) * 0.12],
        p1 = [p0[0] + d[0] * L * 0.5, d[1] * L * 0.5, p0[2] + d[2] * L * 0.5],
        p2 = [
          p1[0] + d[0] * L * 0.5,
          p1[1] + d[1] * L * 0.45 + 0.15,
          p1[2] + d[2] * L * 0.5,
        ];
      mb.color(bc[0], bc[1], bc[2], 0.75);
      vegTube(mb, [p0, p1, p2], (i) => 0.045 - 0.014 * i, 4, 0.1, 0.8, 0, k);
      for (const [pt, n, w] of [
        [p1, 3, 0.5],
        [p2, 6, 0.85],
      ])
        for (let q = 0; q < n; q++) {
          const dir = _vn([
              d[0] * 0.5 + rr(-1, 1),
              d[1] * 0.4 + rr(-0.3, 0.9),
              d[2] * 0.5 + rr(-1, 1),
            ]),
            side = _vn(
              _vx(dir, _vn([rr(-0.8, 0.8), rr(0.2, 1), rr(-0.8, 0.8)])),
            );
          const L2 = rr(0.85, 1.35),
            cb = [
              pt[0] + rr(-0.35, 0.35),
              pt[1] + rr(-0.3, 0.3),
              pt[2] + rr(-0.35, 0.35),
            ];
          C.tint = [rr(0.8, 1.05), rr(0.88, 1.06), rr(0.75, 0.98)];
          vegCard(
            mb,
            cb,
            dir,
            side,
            L2,
            L2 * 0.98,
            [7, 1, 0, 1][Math.floor(rnd() * 4)],
            C,
            w,
            rnd,
            0.12,
            2,
          );
          for (let e = 0; e < 22; e++) {
            const t = rr(0.15, 1.05),
              lb = [
                cb[0] + dir[0] * L2 * t + side[0] * L2 * rr(-0.5, 0.5),
                cb[1] + dir[1] * L2 * t + side[1] * L2 * rr(-0.5, 0.5),
                cb[2] + dir[2] * L2 * t + side[2] * L2 * rr(-0.5, 0.5),
              ];
            const ex = lb[0] / C.r,
              ey = (lb[1] - C.c[1]) / C.r,
              ez = lb[2] / C.r,
              dd = Math.hypot(ex, ey, ez) || 1,
              ao = 0.35 + 0.65 * sat(dd) * (0.7 + 0.3 * sat(lb[1] / C.h));
            let ax = _vn([
                dir[0] * 0.4 + (ex / dd) * 0.6 + rr(-0.7, 0.7),
                rr(-0.6, 0.4),
                dir[2] * 0.4 + (ez / dd) * 0.6 + rr(-0.7, 0.7),
              ]),
              nl = _vn([
                (ex / dd) * 0.5 + rr(-0.5, 0.5),
                0.9,
                (ez / dd) * 0.5 + rr(-0.5, 0.5),
              ]);
            const sd = _vn(_vx(ax, nl));
            nl = _vx(sd, ax);
            const ll = rr(0.09, 0.16);
            LB.add(
              lb,
              ax,
              sd,
              nl,
              ll,
              ll * 0.27,
              w,
              Math.floor(rnd() * 255),
              ao,
              [rr(0.8, 1.15), rr(0.9, 1.12), rr(0.75, 1.0)],
              0,
            );
          }
        }
    }
    return mb;
  }

  let VEG_TREE_MODELS = [];

  async function loadTreeModels() {
    const version =
      typeof window !== "undefined" && window.CACHE_VERSION
        ? "?v=" + encodeURIComponent(window.CACHE_VERSION)
        : "";
    const manifestResponse = await fetch("models/trees/manifest.json" + version);
    if (!manifestResponse.ok) {
      throw new Error(
        `No se pudo cargar el catálogo de árboles (${manifestResponse.status})`,
      );
    }
    const manifest = await manifestResponse.json();
    if (!Array.isArray(manifest)) {
      throw new TypeError("El catálogo de árboles debe ser una lista");
    }

    const activeModels = manifest.filter(
      (entry) => entry && entry.active !== false && entry.active !== "no",
    );
    const models = await Promise.all(
      activeModels.map(async (entry) => {
        if (typeof entry.id !== "string" || typeof entry.json !== "string") {
          throw new TypeError("Entrada inválida en models/trees/manifest.json");
        }
        const separator = entry.json.includes("?") ? "&" : "?";
        const response = await fetch(
          entry.json + (version ? separator + version.slice(1) : ""),
        );
        if (!response.ok) {
          throw new Error(
            `No se pudo cargar el modelo de árbol ${entry.id} (${response.status})`,
          );
        }
        const model = await response.json();
        if (
          !model ||
          model.id !== entry.id ||
          model.type !== "procedural-tree" ||
          !model.params ||
          typeof model.params !== "object"
        ) {
          throw new TypeError(`Modelo de árbol inválido: ${entry.id}`);
        }
        return model;
      }),
    );
    VEG_TREE_MODELS = models;
    return models;
  }

  function buildArchetypes() {
    const A = [];
    const trees = VEG_TREE_MODELS;
    if (trees.length >= 4) {
      A.push(vegGenTree(trees[0].params, trees[0].seed));
      A.push(vegGenTree(trees[1].params, trees[1].seed));
      A.push(vegGenTree(trees[2].params, trees[2].seed));
      A.push(vegGenPalm(41));
      A.push(vegGenTree(trees[3].params, trees[3].seed));
    }
    A.push(vegGenBush(59));
    A.push(vegGenUnder(0, 61));
    A.push(vegGenUnder(1, 67));
    A.push(vegGenUnder(2, 71));
    return A;
  }

  const buildAtlas = () => window.buildVegAtlas();


  Object.assign(VF, {
    vegGenPalm,
    vegGenUnder,
    vegGenBush,
    loadTreeModels,
    buildArchetypes,
    buildAtlas,
  });
  if (typeof module !== "undefined" && module.exports) module.exports = { VegetationFactory: VF, VegLeafBuf };
})();
