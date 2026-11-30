"use strict";
/**
 * scene-glb.js - Runtime 3D de circuitos (TRK + grid espacial O(1)) y cargador WebGPU
 * de escenas .glb multiparte con soporte nativo para texturas DDS (BC1/BC3 hardware + fallback CPU) y PNG/JPEG.
 */
(() => {
  // -------------------------------------------------------------------------
  // 1. Shaders WGSL PBR para circuitos importados (opacos y recorte alfa)
  // -------------------------------------------------------------------------
  const TRACK_SHADER_BODY = `
#include mesh_vert
@group(3) @binding(0) var tBase: texture_2d<f32>;

fn surfAlpha(in: V2F) -> f32 {
  return textureSample(tBase, sLin, in.uv).a * in.col.a;
}

fn surf(in: V2F, ff: bool) -> Surface {
  var n = normalize(in.nrm);
  if (!ff) { n = -n; }
  var s = surfDefault(n);
  let tx = textureSample(tBase, sLin, in.uv);
#ifdef ALPHA
  if (tx.a * in.col.a < 0.45) { discard; }
#endif
  s.albedo = tx.rgb * in.col.rgb;
  s.rough = max(0.06, matA(in.mat));
  s.metal = matB(in.mat);
  let kind = matId(in.mat);
  if (kind == 1u) {
    // Micro-relieve de grano de asfalto en pista
    let g = textureSample(tNoise, sLin, in.wpos.xz * 2.2).rg - 0.5;
    s.normal = bumpXZ(s.normal, g * 0.12);
  } else if (kind == 2u) {
    // Follaje / palmeras: dispersión subsuperficial solar
    s.sss = 0.45;
  } else if (kind == 3u) {
    // Agua portuaria animada con ondas cruzadas y reflejo SSR/cubemap
    let w1 = textureSample(tNoise, sLin, in.wpos.xz * 0.075 + vec2f(F.wind.w * 0.018, F.wind.w * 0.013)).rg - 0.5;
    let w2 = textureSample(tNoise, sLin, in.wpos.xz * 0.21 - vec2f(F.wind.w * 0.015, 0.0)).rg - 0.5;
    s.normal = bumpXZ(vec3f(0.0, 1.0, 0.0), (w1 + w2 * 0.65) * 0.20);
    s.albedo = mix(tx.rgb * in.col.rgb, vec3f(0.012, 0.048, 0.082), 0.62);
    s.rough = 0.055;
    s.wet = 0.85;
  } else if (kind == 4u) {
    // Pantallas luminosas / iluminación de túnel
    s.emissive = max(0.25, matC(in.mat));
  }
  return s;
}
`;

  function registerTrackShaders() {
    if (typeof WGSL === "undefined") return;
    if (!WGSL["mat_ac_track"]) WGSL["mat_ac_track"] = TRACK_SHADER_BODY;
    if (!WGSL["mat_ac_track_alpha"])
      WGSL["mat_ac_track_alpha"] = TRACK_SHADER_BODY;
  }
  registerTrackShaders();

  // -------------------------------------------------------------------------
  // 2. Runtime 3D de Circuito: Hidratación de TRK, trackPos, trackLocateQ y hfAtQ
  // -------------------------------------------------------------------------
  function trackBuild(spec) {
    if (!spec || !Array.isArray(spec.points) || spec.points.length < 3) {
      return typeof TRK !== "undefined" ? TRK : null;
    }

    const pts = spec.points;
    const N = pts.length;
    const is3D = pts[0].length >= 3;

    const x = new Float64Array(N);
    const y = new Float64Array(N);
    const z = new Float64Array(N);
    let minX = 1e9,
      maxX = -1e9,
      minY = 1e9,
      maxY = -1e9,
      minZ = 1e9,
      maxZ = -1e9;

    for (let i = 0; i < N; i++) {
      const p = pts[i];
      const px = p[0];
      const py = is3D ? p[1] : 0;
      const pz = is3D ? p[2] : p[1];
      x[i] = px;
      y[i] = py;
      z[i] = pz;
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
      if (pz < minZ) minZ = pz;
      if (pz > maxZ) maxZ = pz;
    }

    // Paso longitudinal ds y longitud cerrada L
    let ds = spec.ds && spec.ds > 0 ? spec.ds : 0;
    if (!ds) {
      let sum = 0;
      for (let i = 0; i < N; i++) {
        const j = (i + 1) % N;
        sum += Math.hypot(x[j] - x[i], z[j] - z[i]);
      }
      ds = sum / N || 3.0;
    }
    const L = N * ds;

    const tx = new Float64Array(N);
    const tz = new Float64Array(N);
    const slope = new Float64Array(N);
    const k = new Float64Array(N);
    const bank = new Float64Array(N);
    const barL = new Float64Array(N);
    const barR = new Float64Array(N);
    const roadL = new Float64Array(N);
    const roadR = new Float64Array(N);
    const offL = new Uint8Array(N);
    const offR = new Uint8Array(N);
    const gravL = new Float32Array(N);
    const gravR = new Float32Array(N);

    const hw = typeof spec.hw === "number" && spec.hw > 0 ? spec.hw : 5.5;
    const srcBank =
      Array.isArray(spec.bank) && spec.bank.length === N ? spec.bank : null;
    const srcBarL =
      Array.isArray(spec.barL) && spec.barL.length === N ? spec.barL : null;
    const srcBarR =
      Array.isArray(spec.barR) && spec.barR.length === N ? spec.barR : null;
    const srcRoadL =
      Array.isArray(spec.roadL) && spec.roadL.length === N ? spec.roadL : null;
    const srcRoadR =
      Array.isArray(spec.roadR) && spec.roadR.length === N ? spec.roadR : null;
    const srcOffL =
      Array.isArray(spec.offL) && spec.offL.length === N ? spec.offL : null;
    const srcOffR =
      Array.isArray(spec.offR) && spec.offR.length === N ? spec.offR : null;
    const srcGravL =
      Array.isArray(spec.gravL) && spec.gravL.length === N ? spec.gravL : null;
    const srcGravR =
      Array.isArray(spec.gravR) && spec.gravR.length === N ? spec.gravR : null;

    let maxBar = hw;
    for (let i = 0; i < N; i++) {
      const ip = (i - 1 + N) % N;
      const inx = (i + 1) % N;
      const dx = x[inx] - x[ip];
      const dz = z[inx] - z[ip];
      const dl = Math.hypot(dx, dz) || 1.0;
      tx[i] = dx / dl;
      tz[i] = dz / dl;
      slope[i] = Math.max(
        -0.35,
        Math.min(0.35, (y[inx] - y[ip]) / Math.max(1e-3, 2 * ds)),
      );
      bank[i] = srcBank ? srcBank[i] : 0;
      barL[i] = srcBarL ? srcBarL[i] : hw + 0.85;
      barR[i] = srcBarR ? srcBarR[i] : hw + 0.85;
      roadL[i] = srcRoadL ? srcRoadL[i] : Math.max(3.0, barL[i] - 0.65);
      roadR[i] = srcRoadR ? srcRoadR[i] : Math.max(3.0, barR[i] - 0.65);
      offL[i] = srcOffL ? srcOffL[i] : 6;
      offR[i] = srcOffR ? srcOffR[i] : 6;
      gravL[i] = srcGravL ? srcGravL[i] : 0;
      gravR[i] = srcGravR ? srcGravR[i] : 0;
      if (barL[i] > maxBar) maxBar = barL[i];
      if (barR[i] > maxBar) maxBar = barR[i];
    }

    for (let i = 0; i < N; i++) {
      const ip = (i - 2 + N) % N;
      const inx = (i + 2) % N;
      const cross = tx[ip] * tz[inx] - tz[ip] * tx[inx];
      k[i] = cross / Math.max(1e-3, 4 * ds);
    }

    // Malla espacial 2D (celdas de 24 m) para localización O(1) sin asignaciones por consulta
    const cellSz = 24.0;
    const gx0 = Math.floor(minX / cellSz) - 2;
    const gz0 = Math.floor(minZ / cellSz) - 2;
    const gw = Math.max(4, Math.ceil(maxX / cellSz) - gx0 + 3);
    const gh = Math.max(4, Math.ceil(maxZ / cellSz) - gz0 + 3);
    const buckets = new Array(gw * gh);
    for (let i = 0; i < N; i++) {
      const cxCell = Math.floor(x[i] / cellSz) - gx0;
      const czCell = Math.floor(z[i] / cellSz) - gz0;
      for (let oz = -1; oz <= 1; oz++) {
        const zz = czCell + oz;
        if (zz < 0 || zz >= gh) continue;
        for (let ox = -1; ox <= 1; ox++) {
          const xx = cxCell + ox;
          if (xx < 0 || xx >= gw) continue;
          const idx = zz * gw + xx;
          if (!buckets[idx]) buckets[idx] = [];
          buckets[idx].push(i);
        }
      }
    }

    // Usar el percentil amplio de anchura para que physics.js nunca degrade el agarre dentro de los muros
    const effHw = Math.max(hw, Math.min(12.0, maxBar - 0.65));

    const trkObj = {
      spec,
      id: spec.id,
      name: spec.name,
      N,
      ds,
      L,
      hw: effHw,
      cx: (minX + maxX) * 0.5,
      cz: (minZ + maxZ) * 0.5,
      minX,
      maxX,
      minY,
      maxY,
      minZ,
      maxZ,
      startS: typeof spec.startS === "number" ? spec.startS : 0,
      startD: typeof spec.startD === "number" ? spec.startD : 0,
      x,
      y,
      z,
      tx,
      tz,
      k,
      bank,
      slope,
      barL,
      barR,
      roadL,
      roadR,
      offL,
      offR,
      gravL,
      gravR,
      aiLine:
        Array.isArray(spec.aiLine) && spec.aiLine.length === N
          ? new Float32Array(spec.aiLine)
          : null,
      corners: Array.isArray(spec.corners) ? spec.corners : [],
      pit: spec.pit || { s0: -110, s1: 160, wallD: effHw + 0.8 },
      stand: spec.stand || { s0: -80, s1: 80, d0: -16, d1: -36 },
      buildingColliders: spec.buildingColliders || [],
    };

    globalThis.TRK = trkObj;
    globalThis.WORLD = {
      tvCams: Array.isArray(spec.tvCams) ? spec.tvCams : [],
    };
    globalThis.ZONE = globalThis.ZONE || {
      ASPHALT: 0,
      KERB: 1,
      GRASS: 2,
      GRAVEL: 3,
      ROUGH: 4,
      PIT: 5,
      CONCRETE: 6,
    };
    if (typeof APRON === "undefined") globalThis.APRON = 2.6;
    if (typeof KERB_W === "undefined") globalThis.KERB_W = 1.3;

    globalThis.trackPos = function trackPos(s, d, out) {
      return TrackFactory.trackPos(s, d, trkObj, out);
    };

    function projectSegment(qx, qz, i0, outQ) {
      const i1 = (i0 + 1) % N;
      const x0 = x[i0],
        z0 = z[i0];
      const dx = x[i1] - x0,
        dz = z[i1] - z0;
      const segSq = dx * dx + dz * dz || 1e-6;
      let f = ((qx - x0) * dx + (qz - z0) * dz) / segSq;
      if (f < 0) f = 0;
      else if (f >= 1) f = 0.999999;

      const px = x0 + dx * f;
      const pz = z0 + dz * f;
      const txi = tx[i0] + (tx[i1] - tx[i0]) * f;
      const tzi = tz[i0] + (tz[i1] - tz[i0]) * f;
      const tl = Math.hypot(txi, tzi) || 1.0;
      const ux = txi / tl,
        uz = tzi / tl;
      const dLat = (qx - px) * -uz + (qz - pz) * ux;

      outQ[2] = (i0 + f) * ds;
      outQ[3] = dLat;
      outQ[4] = i0;
      outQ[5] = f;
    }

    globalThis.trackLocateQ = function trackLocateQ(hint, q) {
      if (!q) return;
      const qx = q[0],
        qz = q[1];
      let bestI = 0,
        bestD2 = 1e18;

      if (hint >= 0 && hint < N) {
        for (let off = -10; off <= 14; off++) {
          const idx = (hint + off + N) % N;
          const dx = qx - x[idx],
            dz = qz - z[idx];
          const d2 = dx * dx + dz * dz;
          if (d2 < bestD2) {
            bestD2 = d2;
            bestI = idx;
          }
        }
        if (bestD2 < 2500) {
          const prevI = (bestI - 1 + N) % N;
          const dPrev =
            (qx - (x[prevI] + x[bestI]) * 0.5) ** 2 +
            (qz - (z[prevI] + z[bestI]) * 0.5) ** 2;
          const dNext =
            (qx - (x[bestI] + x[(bestI + 1) % N]) * 0.5) ** 2 +
            (qz - (z[bestI] + z[(bestI + 1) % N]) * 0.5) ** 2;
          projectSegment(qx, qz, dPrev < dNext ? prevI : bestI, q);
          return;
        }
      }

      const cxCell = Math.floor(qx / cellSz) - gx0;
      const czCell = Math.floor(qz / cellSz) - gz0;
      let list = null;
      if (cxCell >= 0 && cxCell < gw && czCell >= 0 && czCell < gh) {
        list = buckets[czCell * gw + cxCell];
      }

      if (list && list.length > 0) {
        for (let k = 0; k < list.length; k++) {
          const idx = list[k];
          const dx = qx - x[idx],
            dz = qz - z[idx];
          const d2 = dx * dx + dz * dz;
          if (d2 < bestD2) {
            bestD2 = d2;
            bestI = idx;
          }
        }
      } else {
        for (let idx = 0; idx < N; idx += 4) {
          const dx = qx - x[idx],
            dz = qz - z[idx];
          const d2 = dx * dx + dz * dz;
          if (d2 < bestD2) {
            bestD2 = d2;
            bestI = idx;
          }
        }
        for (let off = -4; off <= 4; off++) {
          const idx = (bestI + off + N) % N;
          const dx = qx - x[idx],
            dz = qz - z[idx];
          const d2 = dx * dx + dz * dz;
          if (d2 < bestD2) {
            bestD2 = d2;
            bestI = idx;
          }
        }
      }

      const prevI = (bestI - 1 + N) % N;
      const dPrev =
        (qx - (x[prevI] + x[bestI]) * 0.5) ** 2 +
        (qz - (z[prevI] + z[bestI]) * 0.5) ** 2;
      const dNext =
        (qx - (x[bestI] + x[(bestI + 1) % N]) * 0.5) ** 2 +
        (qz - (z[bestI] + z[(bestI + 1) % N]) * 0.5) ** 2;
      projectSegment(qx, qz, dPrev < dNext ? prevI : bestI, q);
    };

    const _tmpQ = new Float64Array(12);
    globalThis.trackLocate = function trackLocate(qx, qz, hint, out) {
      _tmpQ[0] = qx;
      _tmpQ[1] = qz;
      globalThis.trackLocateQ(hint, _tmpQ);
      if (out) {
        out[0] = _tmpQ[4];
        out[1] = _tmpQ[5];
        out[2] = _tmpQ[2];
        out[3] = _tmpQ[3];
      }
      return out;
    };

    globalThis.hfAtQ = function hfAtQ(q) {
      if (!q) return;
      _tmpQ[0] = q[0];
      _tmpQ[1] = q[1];
      globalThis.trackLocateQ(-1, _tmpQ);
      const i0 = _tmpQ[4] | 0;
      const f = _tmpQ[5];
      const i1 = (i0 + 1) % N;
      q[6] = y[i0] + (y[i1] - y[i0]) * f;
      q[7] = 0;
      q[8] = q[6];
    };

    globalThis.hfAt = function hfAt(qx, qz) {
      _tmpQ[0] = qx;
      _tmpQ[1] = qz;
      globalThis.hfAtQ(_tmpQ);
      return _tmpQ[6];
    };

    globalThis.zoneAtQ = function zoneAtQ(q) {
      if (!q) return 0;
      const i0 = (q[4] | 0) % N;
      const d = q[3];
      const ad = d < 0 ? -d : d;
      const roadD = d < 0 ? roadL[i0] : roadR[i0];
      if (ad <= roadD) return 0; // ASPHALT
      const gravD = d < 0 ? gravL[i0] : gravR[i0];
      if (gravD > 0 && ad >= gravD) return 3; // GRAVEL (arenal real)
      if (ad <= roadD + 1.35) return 1; // KERB (piano pisable)
      return d < 0 ? offL[i0] : offR[i0]; // GRASS (2) o CONCRETE (6)
    };

    globalThis.zoneAt = function zoneAt(sVal, dVal) {
      const i0 = ((Math.floor(sVal / ds) % N) + N) % N;
      const ad = Math.abs(dVal);
      const roadD = dVal < 0 ? roadL[i0] : roadR[i0];
      if (ad <= roadD) return 0;
      const gravD = dVal < 0 ? gravL[i0] : gravR[i0];
      if (gravD > 0 && ad >= gravD) return 3;
      if (ad <= roadD + 1.35) return 1;
      return dVal < 0 ? offL[i0] : offR[i0];
    };

    globalThis.trackFarDist = function trackFarDist(qx, qz) {
      _tmpQ[0] = qx;
      _tmpQ[1] = qz;
      globalThis.trackLocateQ(-1, _tmpQ);
      return Math.abs(_tmpQ[3]);
    };

    return trkObj;
  }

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

  // -------------------------------------------------------------------------
  // 4. TexturedMeshSet: Drawable con culling por esfera y agrupación por textura
  // -------------------------------------------------------------------------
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
        const wt = getWhiteTexture();
        if (!wt) return;
        this.defaultBG = G.dev.createBindGroup({
          layout: this.fam.bgl3,
          entries: [{ binding: 0, resource: wt.createView() }],
        });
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
  async function parseGlbFromUrl(url) {
    if (
      typeof ASSET_POOL !== "undefined" &&
      ASSET_POOL.loadGLB &&
      !(
        typeof process !== "undefined" &&
        process.versions &&
        process.versions.node
      )
    ) {
      const ver =
        typeof window !== "undefined" && window.CACHE_VERSION
          ? (url.includes("?") ? "&" : "?") +
            "v=" +
            encodeURIComponent(window.CACHE_VERSION)
          : "";
      const loaded = await ASSET_POOL.loadGLB(url + ver);
      if (loaded && loaded.gltf && loaded.buf) return loaded;
    }
    const buf = await readBinaryUrl(url);
    const dv = new DataView(buf);
    let off = 12,
      gltf = null,
      binOffset = 0,
      binLength = 0;
    const dec =
      typeof TextDecoder !== "undefined"
        ? new TextDecoder()
        : { decode: (b) => Buffer.from(b).toString("utf8") };
    while (off + 8 <= buf.byteLength) {
      const len = dv.getUint32(off, true),
        typ = dv.getUint32(off + 4, true),
        ds = off + 8;
      if (typ === 0x4e4f534a)
        gltf = JSON.parse(dec.decode(new Uint8Array(buf, ds, len)));
      else if (typ === 0x004e4942) {
        binOffset = ds;
        binLength = len;
      }
      off = ds + len;
    }
    return { gltf, buf, binOffset, binLength };
  }

  async function loadTrackGlbScene(trk) {
    if (!trk || !Array.isArray(trk.models) || !trk.models.length) return;
    registerTrackShaders();

    const famOpaque =
      R.families.ac_track_opaque ||
      mkFamily("ac_track_opaque", { src: "mat_ac_track", cull: "none" });
    const famAlpha =
      R.families.ac_track_alpha ||
      mkFamily("ac_track_alpha", {
        src: "mat_ac_track_alpha",
        alpha: true,
        cull: "none",
      });

    const opaqueSet = new TexturedMeshSet(famOpaque);
    const alphaSet = new TexturedMeshSet(famAlpha);

    const texDir = trk.textureDir || `tracks/textures/${trk.id}/`;
    const loadedParts = await Promise.all(
      trk.models.map((u) =>
        parseGlbFromUrl(u).catch((e) => {
          console.warn("[scene-glb] Error cargando parte GLB:", u, e);
          return null;
        }),
      ),
    );

    // Recolectar todas las texturas únicas referenciadas
    const uniqueTexUrls = new Set();
    for (const part of loadedParts) {
      if (!part || !part.gltf) continue;
      for (const img of part.gltf.images || []) {
        if (img && img.uri) {
          const fullUrl = img.uri.includes("/") ? img.uri : texDir + img.uri;
          uniqueTexUrls.add(fullUrl);
        }
      }
    }

    // Precarga concurrente con pool controlado (24 peticiones simultáneas)
    const texList = Array.from(uniqueTexUrls);
    const texMap = new Map();
    const CONCURRENCY = 24;
    let cursor = 0;
    async function worker() {
      while (cursor < texList.length) {
        const idx = cursor++;
        const tUrl = texList[idx];
        const gpuTex = await loadGpuTexture(tUrl);
        texMap.set(tUrl, gpuTex);
      }
    }
    const workers = [];
    for (let w = 0; w < Math.min(CONCURRENCY, texList.length); w++) {
      workers.push(worker());
    }
    await Promise.all(workers);

    const bgOpaqueCache = new Map();
    const bgAlphaCache = new Map();
    const getBG = (fam, cache, tUrl) => {
      if (!fam.bgl3) return null;
      if (cache.has(tUrl)) return cache.get(tUrl);
      const tex = texMap.get(tUrl) || getWhiteTexture();
      if (!tex) return null;
      const bg = G.dev.createBindGroup({
        layout: fam.bgl3,
        entries: [{ binding: 0, resource: tex.createView() }],
      });
      cache.set(tUrl, bg);
      return bg;
    };

    for (const part of loadedParts) {
      if (!part || !part.gltf || !part.buf) continue;
      const { gltf, buf, binOffset } = part;
      const bvs = gltf.bufferViews || [];
      const accs = gltf.accessors || [];
      const mats = gltf.materials || [];
      const texs = gltf.textures || [];
      const imgs = gltf.images || [];

      for (const mesh of gltf.meshes || []) {
        for (const prim of mesh.primitives || []) {
          if (!prim.attributes || prim.attributes.POSITION === undefined)
            continue;
          const aPos = accs[prim.attributes.POSITION];
          const aNrm =
            prim.attributes.NORMAL !== undefined
              ? accs[prim.attributes.NORMAL]
              : null;
          const aUv =
            prim.attributes.TEXCOORD_0 !== undefined
              ? accs[prim.attributes.TEXCOORD_0]
              : null;
          const aIdx = prim.indices !== undefined ? accs[prim.indices] : null;
          if (!aPos || !aIdx || !aPos.count || !aIdx.count) continue;

          const mat = prim.material !== undefined ? mats[prim.material] : null;
          const pbr = (mat && mat.pbrMetallicRoughness) || {};
          const extras = (mat && mat.extras) || {};
          const isAlpha = !!(
            mat &&
            (mat.alphaMode === "MASK" || mat.alphaMode === "BLEND")
          );

          let texUrl = "";
          if (
            pbr.baseColorTexture &&
            pbr.baseColorTexture.index !== undefined
          ) {
            const gTex = texs[pbr.baseColorTexture.index];
            const gImg =
              gTex && gTex.source !== undefined ? imgs[gTex.source] : null;
            if (gImg && gImg.uri) {
              texUrl = gImg.uri.includes("/") ? gImg.uri : texDir + gImg.uri;
            }
          }

          const bcf = pbr.baseColorFactor || [1, 1, 1, 1];
          const matKind = extras.matKind !== undefined ? extras.matKind : 0;
          const roughB = Math.round(
            (pbr.roughnessFactor !== undefined ? pbr.roughnessFactor : 0.72) *
              255,
          );
          const metalB = Math.round(
            (pbr.metallicFactor !== undefined ? pbr.metallicFactor : 0.04) *
              255,
          );
          const emisB = Math.round((extras.emissive || 0) * 255);

          const bvP = bvs[aPos.bufferView];
          const pos = new Float32Array(
            buf,
            binOffset + (bvP.byteOffset || 0) + (aPos.byteOffset || 0),
            aPos.count * 3,
          );
          const nrm = aNrm
            ? new Float32Array(
                buf,
                binOffset +
                  (bvs[aNrm.bufferView].byteOffset || 0) +
                  (aNrm.byteOffset || 0),
                aNrm.count * 3,
              )
            : null;
          const uv = aUv
            ? new Float32Array(
                buf,
                binOffset +
                  (bvs[aUv.bufferView].byteOffset || 0) +
                  (aUv.byteOffset || 0),
                aUv.count * 2,
              )
            : null;
          const bvI = bvs[aIdx.bufferView];
          const idx =
            aIdx.componentType === 5125
              ? new Uint32Array(
                  buf,
                  binOffset + (bvI.byteOffset || 0) + (aIdx.byteOffset || 0),
                  aIdx.count,
                )
              : new Uint16Array(
                  buf,
                  binOffset + (bvI.byteOffset || 0) + (aIdx.byteOffset || 0),
                  aIdx.count,
                );

          const mb = new MeshBuilder(Math.max(16, aPos.count));
          mb.mat(matKind, roughB, metalB, emisB);
          mb.color(bcf[0], bcf[1], bcf[2], bcf[3] !== undefined ? bcf[3] : 1);

          for (let i = 0; i < aPos.count; i++) {
            const i3 = i * 3;
            mb.v(
              pos[i3],
              pos[i3 + 1],
              pos[i3 + 2],
              nrm ? nrm[i3] : 0,
              nrm ? nrm[i3 + 1] : 1,
              nrm ? nrm[i3 + 2] : 0,
              uv ? uv[i * 2] : 0,
              uv ? uv[i * 2 + 1] : 0,
            );
          }
          for (let i = 0; i + 2 < idx.length; i += 3) {
            mb.tri(idx[i], idx[i + 1], idx[i + 2]);
          }

          if (mb.ni > 0) {
            const up = mb.upload();
            if (isAlpha) {
              const bg = getBG(famAlpha, bgAlphaCache, texUrl);
              alphaSet.add(up, 0, 7, 1600, bg, texUrl);
            } else {
              const bg = getBG(famOpaque, bgOpaqueCache, texUrl);
              opaqueSet.add(up, 0, 7, 2800, bg, texUrl);
            }
          }
        }
      }
    }

    // Ordenar lotes por clave de textura para minimizar cambios de BindGroup por frame
    opaqueSet.items.sort((a, b) =>
      a.texKey < b.texKey ? -1 : a.texKey > b.texKey ? 1 : 0,
    );
    alphaSet.items.sort((a, b) =>
      a.texKey < b.texKey ? -1 : a.texKey > b.texKey ? 1 : 0,
    );

    if (opaqueSet.items.length > 0) R.drawables.push(opaqueSet);
    if (alphaSet.items.length > 0) R.drawables.push(alphaSet);
  }

  if (typeof globalThis !== "undefined") {
    globalThis.trackBuild = trackBuild;
    globalThis.TexturedMeshSet = TexturedMeshSet;
    globalThis.loadTrackGlbScene = loadTrackGlbScene;
    globalThis.ACGlbRuntime = {
      loadGpuTexture,
      parseGlbFromUrl,
      getWhiteTexture,
      TexturedMeshSet,
    };
  }

  if (typeof BUILD !== "undefined") {
    BUILD.push(async () => {
      if (typeof mkFamily !== "function" || typeof R === "undefined") return;
      const trk = typeof TRACKS !== "undefined" ? TRACKS.active : null;
      if (trk && trk.models && trk.models.length) {
        await loadTrackGlbScene(trk);
      }
    });
  }
})();
