"use strict";
/**
 * ac-track-runtime.js - Shaders WGSL PBR y runtime 3D de circuitos (TRK + grid espacial O(1)).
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
    // Pantallas luminosas / iluminación de túnel / señalización luminosa
    let baseE = max(0.25, matC(in.mat));
    s.emissive = mix(baseE, max(0.85, baseE * 1.6), step(0.5, F.sunDir.w));
  } else if (kind == 5u) {
    // Farolas reales del circuito: los postes y carcasas permanecen oscuros; la bombilla 3D y el cono de luz real se montan en el cabezal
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


  if (typeof globalThis !== "undefined") {
    globalThis.registerTrackShaders = registerTrackShaders;
    globalThis.trackBuild = trackBuild;
  }
})();
