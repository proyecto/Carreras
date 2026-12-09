"use strict";
// ---- engine/vegetation-factory.js
// Factoría central de vegetación (SOLID: Single Responsibility & Factory Pattern).
// Genera proceduralmente el atlas 2D de texturas foliares (con mipmaps y preservación de cobertura alfa)
// y las mallas 3D de arquetipos arbóreos (árboles, palmeras, arbustos, helechos, sotobosque).

(() => {
  const VEG_CFG =
    (typeof window !== "undefined" && window.__CFG_ENGINE_VEGETATION_FACTORY) ||
    (typeof require === "function"
      ? (() => {
          try {
            return require("../../config/engine/vegetation-factory.json");
          } catch {
            return {};
          }
        })()
      : {});
  const _vfC = VEG_CFG.vegetationFactory || {};
  const VEG_TS = _vfC.tileSize ? _vfC.tileSize.value : 1024;
  const VEG_TW = _vfC.tileCols ? _vfC.tileCols.value : 4;
  const VEG_TH = _vfC.tileRows ? _vfC.tileRows.value : 2;
  const VEG_NT = _vfC.impostorTypes ? _vfC.impostorTypes.value : 6;
  const VEG_NA = _vfC.totalArchetypes ? _vfC.totalArchetypes.value : 9;
  const VEG_BARK = _vfC.barkColors
    ? _vfC.barkColors.value
    : [
        [0.135, 0.108, 0.083],
        [0.19, 0.172, 0.146],
        [0.15, 0.128, 0.1],
      ];

  // Capa de hojas individuales (visión cercana): un quad por hoja, silueta y nervaduras analíticas en el shader.
  // Vértice (32 bytes): pos f32x3 | off snorm16x4 (esquina - base de la hoja, en 0,6 m; w = peso de balanceo) | normal snorm8x4 (w = temblor)
  //                     | uint8x4 (u, v, fase, AO) | unorm8x4 (tinte rgb, tipo de hoja)
  const VEG_LEAF_LAYOUT = {
    arrayStride: 32,
    attributes: [
      { shaderLocation: 0, offset: 0, format: "float32x3" },
      { shaderLocation: 1, offset: 12, format: "snorm16x4" },
      { shaderLocation: 2, offset: 20, format: "snorm8x4" },
      { shaderLocation: 3, offset: 24, format: "uint8x4" },
      { shaderLocation: 4, offset: 28, format: "unorm8x4" },
    ],
  };

  class VegLeafBuf {
    constructor() {
      this.cap = _vfC.leafBufCap ? _vfC.leafBufCap.value : 4096;
      this.n = 0;
      this._mk();
    }
    _mk() {
      const b = new ArrayBuffer(this.cap * 4 * 32);
      if (this.u8) new Uint8Array(b).set(this.u8);
      this.buf = b;
      this.f32 = new Float32Array(b);
      this.i16 = new Int16Array(b);
      this.i8 = new Int8Array(b);
      this.u8 = new Uint8Array(b);
    }
    // hoja: base b, eje ax (unitario), lado sd (unitario), normal nl, longitud L, semianchura hw
    add(b, ax, sd, nl, L, hw, sway, ph, ao, tint, type) {
      if (this.n >= this.cap) {
        this.cap *= 2;
        this._mk();
      }
      for (let k = 0; k < 4; k++) {
        const u = k >> 1,
          v = (k & 1) * 2 - 1,
          i = this.n * 4 + k,
          ox = ax[0] * L * u + sd[0] * hw * v,
          oy = ax[1] * L * u + sd[1] * hw * v,
          oz = ax[2] * L * u + sd[2] * hw * v;
        this.f32[i * 8] = b[0] + ox;
        this.f32[i * 8 + 1] = b[1] + oy;
        this.f32[i * 8 + 2] = b[2] + oz;
        const c = (x) => Math.round(clamp(x / 0.6, -1, 1) * 32767);
        this.i16[i * 16 + 6] = c(ox);
        this.i16[i * 16 + 7] = c(oy);
        this.i16[i * 16 + 8] = c(oz);
        this.i16[i * 16 + 9] = Math.round(clamp(sway, 0, 1) * 32767);
        // normal con pliegue en la nervadura: las dos mitades inclinan hacia lados opuestos (hoja acanalada)
        const nx = nl[0] + sd[0] * v * 0.32,
          ny = nl[1] + sd[1] * v * 0.32,
          nz = nl[2] + sd[2] * v * 0.32,
          l = Math.hypot(nx, ny, nz) || 1;
        this.i8[i * 32 + 20] = Math.round((nx / l) * 127);
        this.i8[i * 32 + 21] = Math.round((ny / l) * 127);
        this.i8[i * 32 + 22] = Math.round((nz / l) * 127);
        this.i8[i * 32 + 23] = Math.round((0.35 + 0.65 * u) * 127);
        this.u8[i * 32 + 24] = u * 255;
        this.u8[i * 32 + 25] = (v + 1) * 127.5;
        this.u8[i * 32 + 26] = ph;
        this.u8[i * 32 + 27] = Math.round(sat(ao) * 255);
        this.u8[i * 32 + 28] = Math.round(sat(tint[0] * 0.5) * 255);
        this.u8[i * 32 + 29] = Math.round(sat(tint[1] * 0.5) * 255);
        this.u8[i * 32 + 30] = Math.round(sat(tint[2] * 0.5) * 255);
        this.u8[i * 32 + 31] = type;
      }
      this.n++;
    }
    upload() {
      const n = this.n,
        idx = new Uint32Array(n * 6);
      // reordena por fase creciente: el shader hace desvanecer las hojas de fase alta a menor distancia; para un bloque lejano
      // basta dibujar el inicio del buffer (la densidad foliar disminuye con la distancia sin coste de CPU ni artefactos visuales)
      const ord = new Uint32Array(n);
      for (let i = 0; i < n; i++) ord[i] = i;
      const ph = this.u8,
        key = (i) => ph[i * 4 * 32 + 26];
      ord.sort((a, b) => key(a) - key(b));
      const src = new Uint8Array(this.buf.slice(0, n * 4 * 32)),
        dst = new Uint8Array(this.buf);
      for (let i = 0; i < n; i++)
        dst.set(src.subarray(ord[i] * 128, ord[i] * 128 + 128), i * 128);
      for (let i = 0; i < n; i++) {
        const a = i * 4;
        idx.set([a, a + 1, a + 3, a, a + 3, a + 2], i * 6);
      }
      return {
        vb: mkBuf(n * 4 * 32, BU.V, new Uint8Array(this.buf, 0, n * 4 * 32)),
        ib: mkBuf(idx.byteLength, BU.I, idx),
        count: n * 6,
        n,
      };
    }
  }

  function vegTileUV(t) {
    return [
      (t % VEG_TW) / VEG_TW,
      Math.floor(t / VEG_TW) / VEG_TH,
      1 / VEG_TW,
      1 / VEG_TH,
    ];
  }
  const _vn = (v) => {
    const l = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
  };
  const _vx = (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];

  // tubo a lo largo de puntos; rad(i) radio en el punto i; pesos de balanceo w0→w1
  function vegTube(mb, pts, rad, seg, w0, w1, barkType, vOff) {
    const n = pts.length,
      base = mb.nv;
    let len = vOff || 0;
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)],
        b = pts[Math.min(n - 1, i + 1)],
        t = _vn([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
      const ref = Math.abs(t[1]) > 0.92 ? [1, 0, 0] : [0, 1, 0],
        s = _vn(_vx(t, ref)),
        u = _vx(s, t),
        r = rad(i),
        p = pts[i];
      if (i)
        len += Math.hypot(
          p[0] - pts[i - 1][0],
          p[1] - pts[i - 1][1],
          p[2] - pts[i - 1][2],
        );
      mb.weight(w0 + ((w1 - w0) * i) / (n - 1));
      mb.mat(0, 0, barkType, 0);
      // sección con lóbulos (raíces/acanaladuras) que giran despacio a lo largo del tronco: silueta irregular en lugar de cilindro
      const lob = barkType === 0 ? 0.085 : barkType === 1 ? 0.035 : 0,
        ph = (vOff || 0) * 1.7;
      for (let k = 0; k <= seg; k++) {
        const an = (k / seg) * TAU,
          c = Math.cos(an),
          sn = Math.sin(an),
          nx = s[0] * c + u[0] * sn,
          ny = s[1] * c + u[1] * sn,
          nz = s[2] * c + u[2] * sn;
        const rk =
          r *
          (1 +
            lob *
              (Math.sin(an * 3 + ph + len * 0.35) +
                0.6 * Math.sin(an * 5 + 1.3 - len * 0.22 + ph)));
        mb.v(
          p[0] + nx * rk,
          p[1] + ny * rk,
          p[2] + nz * rk,
          nx,
          ny,
          nz,
          (k / seg) * Math.max(1, Math.round(r * 6)),
          len,
        );
      }
    }
    for (let i = 0; i < n - 1; i++)
      for (let k = 0; k < seg; k++) {
        const a = base + i * (seg + 1) + k;
        mb.quadI(a, a + seg + 1, a + seg + 2, a + 1);
      }
  }

  // tarjeta de follaje con 2 segmentos (base → centro → punta), curvada por 'droop'. C = {c:[x,y,z], r, h} para normal esférica y AO
  function vegCard(mb, b, dir, side, L, Wd, tile, C, w, rnd, droop, segs) {
    const uv = vegTileUV(tile),
      nrm = _vn(_vx(side, dir)),
      ph = Math.floor(rnd() * 255);
    segs = segs || 2;
    const base = mb.nv;
    for (let j = 0; j <= segs; j++) {
      const t = j / segs,
        dr = -(droop || 0) * t * t * L;
      const cx = b[0] + dir[0] * L * t,
        cy = b[1] + dir[1] * L * t + dr,
        cz = b[2] + dir[2] * L * t;
      for (let k = -1; k <= 1; k += 2) {
        const px = cx + side[0] * Wd * 0.5 * k,
          py = cy + side[1] * Wd * 0.5 * k,
          pz = cz + side[2] * Wd * 0.5 * k;
        const ex = (px - C.c[0]) / C.r,
          ey = (py - C.c[1]) / C.r,
          ez = (pz - C.c[2]) / C.r,
          d = Math.hypot(ex, ey, ez);
        const ao =
            (0.3 + 0.7 * Math.pow(sat(d), 1.7)) * (0.72 + 0.28 * sat(py / C.h)),
          kc = 0.6 + 0.4 * ao;
        mb.color(C.tint[0] * kc, C.tint[1] * kc, C.tint[2] * kc, ao);
        mb.weight(Math.min(1, w + 0.2 * t));
        mb.mat(1, ph, 0, Math.round(lerp(50, 255, t)));
        const dl = d || 1,
        fs = nrm[0] * ex + nrm[1] * ey + nrm[2] * ez < 0 ? -0.2 : 0.2; // normal de la tarjeta orientada hacia fuera de la copa
        mb.v(
          px,
          py,
          pz,
          ex / dl + nrm[0] * fs,
          ey / dl + 0.35 + nrm[1] * fs,
          ez / dl + nrm[2] * fs,
          uv[0] + (k > 0 ? uv[2] : 0),
          uv[1] + uv[3] * (1 - t),
        );
      }
    }
    for (let j = 0; j < segs; j++) {
      const a = base + j * 2;
      mb.quadI(a, a + 1, a + 3, a + 2);
    }
  }


  const VegetationFactory = {
    VEG_TS,
    VEG_TW,
    VEG_TH,
    VEG_NT,
    VEG_NA,
    VEG_LEAF_LAYOUT,
    VEG_BARK,
    VegLeafBuf,
    vegTileUV,
    vegTube,
    vegCard,
    _vn,
    _vx,
  };
  if (typeof window !== "undefined")
    window.VegetationFactory = VegetationFactory;
  if (typeof globalThis !== "undefined")
    globalThis.VegetationFactory = VegetationFactory;
})();
