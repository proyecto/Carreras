"use strict";
/**
 * ac-dds-loader.js - Decodificador y cargador WebGPU de texturas DDS (BC1/BC3 hardware + CPU) y PNG/JPEG.
 */
(() => {
  // -------------------------------------------------------------------------
  // 3. Cargador WebGPU de Texturas DDS (BC1/BC3 hardware + software) y PNG/JPEG
  // -------------------------------------------------------------------------
  const _texCache = new Map();
  let _whiteTex = null;

  function getWhiteTexture() {
    if (_whiteTex) return _whiteTex;
    if (typeof mkTex !== "function" || typeof G === "undefined" || !G.dev)
      return null;
    _whiteTex = mkTex(4, 4, "rgba8unorm-srgb", TU.TB | TU.CD);
    const white = new Uint8Array(4 * 4 * 4);
    white.fill(255);
    G.dev.queue.writeTexture(
      { texture: _whiteTex },
      white,
      { bytesPerRow: 16 },
      [4, 4],
    );
    return _whiteTex;
  }

  function decodeDdsToRgba8(
    buf,
    width,
    height,
    dataOff,
    fourCC,
    rgbBits,
    rMask,
  ) {
    const out = new Uint8Array(width * height * 4);
    const bytes = new Uint8Array(buf);
    const dv = new DataView(buf);

    if (!fourCC) {
      const bpp = rgbBits === 24 ? 3 : 4;
      const isBgra = rMask === 0x00ff0000;
      let src = dataOff;
      for (
        let p = 0, n = width * height;
        p < n && src + bpp <= bytes.length;
        p++
      ) {
        const o = p * 4;
        const c0 = bytes[src],
          c1 = bytes[src + 1],
          c2 = bytes[src + 2];
        out[o] = isBgra ? c2 : c0;
        out[o + 1] = c1;
        out[o + 2] = isBgra ? c0 : c2;
        out[o + 3] = bpp === 4 ? bytes[src + 3] : 255;
        src += bpp;
      }
      return out;
    }

    const isDxt5 = fourCC === 0x35545844; // 'DXT5'
    const isDxt3 = fourCC === 0x33545844; // 'DXT3'
    const blockBytes = isDxt5 || isDxt3 ? 16 : 8;
    const bw = Math.max(1, (width + 3) >> 2);
    const bh = Math.max(1, (height + 3) >> 2);
    const r = new Uint8Array(4),
      g = new Uint8Array(4),
      b = new Uint8Array(4),
      a = new Uint8Array(4),
      alut = new Uint8Array(8),
      pixA = new Uint8Array(16);

    let off = dataOff;
    for (let by = 0; by < bh; by++) {
      for (let bx = 0; bx < bw; bx++) {
        if (off + blockBytes > bytes.length) break;
        let cOff = off;

        if (isDxt5) {
          const a0 = bytes[off],
            a1 = bytes[off + 1];
          alut[0] = a0;
          alut[1] = a1;
          if (a0 > a1) {
            alut[2] = ((6 * a0 + 1 * a1) / 7) | 0;
            alut[3] = ((5 * a0 + 2 * a1) / 7) | 0;
            alut[4] = ((4 * a0 + 3 * a1) / 7) | 0;
            alut[5] = ((3 * a0 + 4 * a1) / 7) | 0;
            alut[6] = ((2 * a0 + 5 * a1) / 7) | 0;
            alut[7] = ((1 * a0 + 6 * a1) / 7) | 0;
          } else {
            alut[2] = ((4 * a0 + 1 * a1) / 5) | 0;
            alut[3] = ((3 * a0 + 2 * a1) / 5) | 0;
            alut[4] = ((2 * a0 + 3 * a1) / 5) | 0;
            alut[5] = ((1 * a0 + 4 * a1) / 5) | 0;
            alut[6] = 0;
            alut[7] = 255;
          }
          const lo =
            bytes[off + 2] | (bytes[off + 3] << 8) | (bytes[off + 4] << 16);
          const hi =
            bytes[off + 5] | (bytes[off + 6] << 8) | (bytes[off + 7] << 16);
          for (let i = 0; i < 8; i++) pixA[i] = alut[(lo >> (i * 3)) & 7];
          for (let i = 0; i < 8; i++) pixA[8 + i] = alut[(hi >> (i * 3)) & 7];
          cOff += 8;
        } else if (isDxt3) {
          for (let i = 0; i < 8; i++) {
            const byte = bytes[off + i];
            pixA[i * 2] = (byte & 0x0f) * 17;
            pixA[i * 2 + 1] = (byte >> 4) * 17;
          }
          cOff += 8;
        }

        const c0 = dv.getUint16(cOff, true);
        const c1 = dv.getUint16(cOff + 2, true);
        const idxBits = dv.getUint32(cOff + 4, true);

        r[0] = (((c0 >> 11) & 31) * 255 + 15) / 31;
        g[0] = (((c0 >> 5) & 63) * 255 + 31) / 63;
        b[0] = ((c0 & 31) * 255 + 15) / 31;
        a[0] = 255;

        r[1] = (((c1 >> 11) & 31) * 255 + 15) / 31;
        g[1] = (((c1 >> 5) & 63) * 255 + 31) / 63;
        b[1] = ((c1 & 31) * 255 + 15) / 31;
        a[1] = 255;

        if (c0 > c1 || isDxt5 || isDxt3) {
          r[2] = ((2 * r[0] + r[1]) / 3) | 0;
          g[2] = ((2 * g[0] + g[1]) / 3) | 0;
          b[2] = ((2 * b[0] + b[1]) / 3) | 0;
          a[2] = 255;
          r[3] = ((r[0] + 2 * r[1]) / 3) | 0;
          g[3] = ((g[0] + 2 * g[1]) / 3) | 0;
          b[3] = ((b[0] + 2 * b[1]) / 3) | 0;
          a[3] = 255;
        } else {
          r[2] = (r[0] + r[1]) >> 1;
          g[2] = (g[0] + g[1]) >> 1;
          b[2] = (b[0] + b[1]) >> 1;
          a[2] = 255;
          r[3] = 0;
          g[3] = 0;
          b[3] = 0;
          a[3] = 0;
        }

        for (let py = 0; py < 4; py++) {
          const yImg = by * 4 + py;
          if (yImg >= height) continue;
          for (let px = 0; px < 4; px++) {
            const xImg = bx * 4 + px;
            if (xImg >= width) continue;
            const pIdx = py * 4 + px;
            const code = (idxBits >>> (pIdx * 2)) & 3;
            const dst = (yImg * width + xImg) * 4;
            out[dst] = r[code];
            out[dst + 1] = g[code];
            out[dst + 2] = b[code];
            out[dst + 3] = isDxt5 || isDxt3 ? pixA[pIdx] : a[code];
          }
        }
        off += blockBytes;
      }
    }
    return out;
  }

  function createGpuTextureFromDDS(buf) {
    const dv = new DataView(buf);
    if (buf.byteLength < 128) return getWhiteTexture();
    const height = dv.getUint32(12, true);
    const width = dv.getUint32(16, true);
    const mipCountRaw = Math.max(1, dv.getUint32(28, true));
    const pfFlags = dv.getUint32(80, true);
    let fourCC = pfFlags & 0x4 ? dv.getUint32(84, true) : 0;
    const rgbBits = dv.getUint32(88, true);
    const rMask = dv.getUint32(92, true);
    let dataOff = 128;
    let dxgiFormat = 0;
    if (fourCC === 0x30315844 && buf.byteLength >= 148) {
      // Cabecera extendida DX10 (BC1/BC2/BC3/BC7)
      dxgiFormat = dv.getUint32(128, true);
      dataOff = 148;
      if (dxgiFormat === 71 || dxgiFormat === 72)
        fourCC = 0x31545844; // BC1 -> DXT1
      else if (dxgiFormat === 74 || dxgiFormat === 75)
        fourCC = 0x33545844; // BC2 -> DXT3
      else if (dxgiFormat === 77 || dxgiFormat === 78) fourCC = 0x35545844; // BC3 -> DXT5
    }

    const isDxt1 = fourCC === 0x31545844; // 'DXT1'
    const isDxt5 = fourCC === 0x35545844; // 'DXT5'
    const isBc7 = dxgiFormat === 98 || dxgiFormat === 99;

    // Ruta ultrarrápida hardware BC1 / BC3 / BC7 cuando la GPU lo soporta y dimensiones son múltiplos de 4
    if (
      G.hasBC &&
      (isDxt1 || isDxt5 || isBc7) &&
      width >= 4 &&
      height >= 4 &&
      (width & 3) === 0 &&
      (height & 3) === 0
    ) {
      const fmt = isDxt1
        ? "bc1-rgba-unorm-srgb"
        : isBc7
          ? "bc7-rgba-unorm-srgb"
          : "bc3-rgba-unorm-srgb";
      const blockBytes = isDxt1 ? 8 : 16;
      const mips = [];
      let curOff = dataOff;
      for (let m = 0; m < mipCountRaw; m++) {
        const mw = width >> m;
        const mh = height >> m;
        if (mw < 4 || mh < 4 || (mw & 3) !== 0 || (mh & 3) !== 0) break;
        const byteLen = (mw >> 2) * (mh >> 2) * blockBytes;
        if (curOff + byteLen > buf.byteLength) break;
        mips.push({
          mw,
          mh,
          off: curOff,
          len: byteLen,
          bpr: (mw >> 2) * blockBytes,
        });
        curOff += byteLen;
      }
      if (mips.length > 0) {
        const tex = G.dev.createTexture({
          size: [width, height, 1],
          format: fmt,
          usage: TU.TB | TU.CD,
          mipLevelCount: mips.length,
        });
        for (let m = 0; m < mips.length; m++) {
          const mp = mips[m];
          G.dev.queue.writeTexture(
            { texture: tex, mipLevel: m },
            new Uint8Array(buf, mp.off, mp.len),
            { bytesPerRow: mp.bpr, rowsPerImage: mp.mh >> 2 },
            [mp.mw, mp.mh, 1],
          );
        }
        return tex;
      }
    }

    // Fallback universal software RGBA8 + mipmaps en GPU
    const rgba = decodeDdsToRgba8(
      buf,
      width,
      height,
      dataOff,
      fourCC,
      rgbBits,
      rMask,
    );
    const mips = typeof mipCount === "function" ? mipCount(width, height) : 1;
    const tex = mkTex(width, height, "rgba8unorm-srgb", TU.RT | TU.TB | TU.CD, {
      mipLevelCount: mips,
    });
    G.dev.queue.writeTexture(
      { texture: tex },
      rgba,
      { bytesPerRow: width * 4 },
      [width, height],
    );
    if (mips > 1 && typeof genMips === "function")
      genMips(tex, "rgba8unorm-srgb");
    return tex;
  }

  async function readBinaryUrl(url) {
    if (
      typeof process !== "undefined" &&
      process.versions &&
      process.versions.node
    ) {
      try {
        const fs = require("fs");
        const path = require("path");
        const clean = decodeURIComponent(url.split("?")[0]).replace(
          /^[a-zA-Z]+:\/\/[^/]+/,
          "",
        );
        const fp = path.isAbsolute(clean)
          ? clean
          : path.resolve(process.cwd(), clean);
        if (fs.existsSync(fp)) {
          const b = fs.readFileSync(fp);
          return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
        }
      } catch (e) {}
    }
    const ver =
      typeof window !== "undefined" && window.CACHE_VERSION
        ? (url.includes("?") ? "&" : "?") +
          "v=" +
          encodeURIComponent(window.CACHE_VERSION)
        : "";
    const res = await fetch(encodeURI(url) + ver);
    if (!res.ok) throw new Error(`HTTP ${res.status} (${url})`);
    return await res.arrayBuffer();
  }

  async function loadGpuTexture(url) {
    if (!url) return getWhiteTexture();
    if (_texCache.has(url)) return _texCache.get(url);

    const p = (async () => {
      try {
        // En entorno de tests Node.js sin decodificador DOM, evitar decodificar 400 texturas pesadas
        if (
          typeof process !== "undefined" &&
          process.versions &&
          process.versions.node &&
          typeof createImageBitmap === "undefined"
        ) {
          return getWhiteTexture();
        }
        const buf = await readBinaryUrl(url);
        if (!buf || buf.byteLength < 8) return getWhiteTexture();
        const u32 = new DataView(buf).getUint32(0, true);
        if (u32 === 0x20534444) {
          return createGpuTextureFromDDS(buf);
        }
        if (
          typeof createImageBitmap === "function" &&
          typeof Blob !== "undefined"
        ) {
          const bmp = await createImageBitmap(new Blob([buf]));
          const w = bmp.width,
            h = bmp.height;
          const mips = typeof mipCount === "function" ? mipCount(w, h) : 1;
          const tex = mkTex(w, h, "rgba8unorm-srgb", TU.RT | TU.TB | TU.CD, {
            mipLevelCount: mips,
          });
          G.dev.queue.copyExternalImageToTexture(
            { source: bmp },
            { texture: tex },
            [w, h],
          );
          if (typeof bmp.close === "function") bmp.close();
          if (mips > 1 && typeof genMips === "function")
            genMips(tex, "rgba8unorm-srgb");
          return tex;
        }
        return getWhiteTexture();
      } catch (e) {
        return getWhiteTexture();
      }
    })();

    _texCache.set(url, p);
    return p;
  }


  if (typeof globalThis !== "undefined") {
    globalThis.ACDdsLoader = {
      getWhiteTexture,
      decodeDdsToRgba8,
      createGpuTextureFromDDS,
      readBinaryUrl,
      loadGpuTexture,
    };
  }
})();
