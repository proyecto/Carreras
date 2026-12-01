"use strict";
// Subida GPU y generación de pirámide de mipmaps preservando cobertura alfa foliar
function uploadVegAtlasWithMipmaps(g, W, H, TS) {
  // Lectura de pixels y pirámide de mipmaps preservando cobertura alfa
  const img = g.getImageData(0, 0, W, H).data;
  let cur = new Float32Array(W * H * 4);
  const s2l = new Float32Array(256);
  for (let i = 0; i < 256; i++) {
    const c = i / 255;
    s2l[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  }
  const l2s = (v) =>
    Math.round(
      255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055),
    );
  for (let i = 0; i < W * H; i++) {
    const a = img[i * 4 + 3] / 255;
    cur[i * 4] = s2l[img[i * 4]] * a;
    cur[i * 4 + 1] = s2l[img[i * 4 + 1]] * a;
    cur[i * 4 + 2] = s2l[img[i * 4 + 2]] * a;
    cur[i * 4 + 3] = a;
  }
  const levels = Math.log2(TS) + 1 - 2;
  const tex = G.dev.createTexture({
    size: [W, H],
    format: "rgba8unorm-srgb",
    usage: TU.TB | TU.CD,
    mipLevelCount: levels,
  });
  const coverage = (buf, w, h, scale) => {
    let c = 0;
    for (let i = 0; i < w * h; i++) if (buf[i * 4 + 3] * scale >= 0.5) c++;
    return c / (w * h);
  };
  const cov0 = coverage(cur, W, H, 1);

  const pyr = [{ d: cur, w: W, h: H }];
  while (pyr[pyr.length - 1].h > 1) {
    const s0 = pyr[pyr.length - 1],
      nw = s0.w >> 1,
      nh = s0.h >> 1,
      nx = new Float32Array(nw * nh * 4),
      c0 = s0.d,
      w0 = s0.w;
    for (let y = 0; y < nh; y++)
      for (let x = 0; x < nw; x++) {
        const o = (y * nw + x) * 4,
          a = (y * 2 * w0 + x * 2) * 4,
          b = a + 4,
          c = a + w0 * 4,
          d = c + 4;
        for (let k = 0; k < 4; k++)
          nx[o + k] = (c0[a + k] + c0[b + k] + c0[c + k] + c0[d + k]) * 0.25;
      }
    pyr.push({ d: nx, w: nw, h: nh });
  }

  const fillc = new Array(pyr.length);
  for (let m = pyr.length - 1; m >= 0; m--) {
    const s0 = pyr[m],
      n = s0.w * s0.h,
      f = new Float32Array(n * 3),
      up = m < pyr.length - 1 ? fillc[m + 1] : null,
      uw = up ? pyr[m + 1].w : 0,
      uh = up ? pyr[m + 1].h : 0;
    for (let y = 0; y < s0.h; y++)
      for (let x = 0; x < s0.w; x++) {
        const i = y * s0.w + x,
          a = s0.d[i * 4 + 3];
        let r = 0.06,
          g2 = 0.115,
          b = 0.03;
        if (up) {
          const q =
            (Math.min(uh - 1, y >> 1) * uw + Math.min(uw - 1, x >> 1)) * 3;
          r = up[q];
          g2 = up[q + 1];
          b = up[q + 2];
        }
        if (a > 1e-3) {
          const k = Math.min(1, a * 4);
          r = r + (Math.min(1, s0.d[i * 4] / a) - r) * k;
          g2 = g2 + (Math.min(1, s0.d[i * 4 + 1] / a) - g2) * k;
          b = b + (Math.min(1, s0.d[i * 4 + 2] / a) - b) * k;
        }
        f[i * 3] = r;
        f[i * 3 + 1] = g2;
        f[i * 3 + 2] = b;
      }
    fillc[m] = f;
  }

  const a0 = new Float32Array(W * H),
    a1 = new Float32Array(W * H),
    KB = [0.0625, 0.25, 0.375, 0.25, 0.0625];
  for (let i = 0; i < W * H; i++) a0[i] = cur[i * 4 + 3];
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        let v = 0;
        for (let k = -2; k <= 2; k++) {
          const xx = x + k < 0 ? 0 : x + k >= W ? W - 1 : x + k;
          v += a0[y * W + xx] * KB[k + 2];
        }
        a1[y * W + x] = v;
      }
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        let v = 0;
        for (let k = -2; k <= 2; k++) {
          const yy = y + k < 0 ? 0 : y + k >= H ? H - 1 : y + k;
          v += a1[yy * W + x] * KB[k + 2];
        }
        a0[y * W + x] = v;
      }
  }

  for (let m = 0; m < levels; m++) {
    const s0 = pyr[m],
      w = s0.w,
      h = s0.h,
      c0 = s0.d,
      f = fillc[m];
    let scale = 1;
    if (m > 0) {
      let lo = 0.5,
        hi = 6;
      for (let it = 0; it < 12; it++) {
        scale = (lo + hi) / 2;
        if (coverage(c0, w, h, scale) < cov0) lo = scale;
        else hi = scale;
      }
    }
    const out = new Uint8Array(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      out[i * 4] = l2s(f[i * 3]);
      out[i * 4 + 1] = l2s(f[i * 3 + 1]);
      out[i * 4 + 2] = l2s(f[i * 3 + 2]);
      out[i * 4 + 3] = Math.round(
        255 * Math.min(1, (m === 0 ? a0[i] : c0[i * 4 + 3]) * scale),
      );
    }
    G.dev.queue.writeTexture(
      { texture: tex, mipLevel: m },
      out,
      { bytesPerRow: w * 4 },
      [w, h],
    );
  }
  return tex;
}
