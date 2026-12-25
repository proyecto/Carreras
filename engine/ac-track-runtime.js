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
    // Micro-relieve de grano mineral + variación macro de desgaste/engomado de asfalto + reflejos/charcos en lluvia (F.car2.z)
    let g1 = textureSample(tNoise, sLin, in.wpos.xz * 2.4).rg - 0.5;
    let g2 = textureSample(tNoise, sLin, in.wpos.xz * 7.5 + vec2f(0.29, 0.73)).rg - 0.5;
    let g = g1 * 0.55 + g2 * 0.45;
    let m1 = textureSample(tNoise, sLin, in.wpos.xz * 0.022).r;
    let m2 = textureSample(tNoise, sLin, in.wpos.xz * 0.12 + vec2f(0.41, 0.23)).g;
    let m3 = textureSample(tNoise, sLin, in.wpos.xz * 0.55 + vec2f(0.17, 0.63)).r;
    let macVar = m1 * 0.42 + m2 * 0.36 + m3 * 0.22;
    s.albedo *= (0.74 + macVar * 0.44 + g2.x * 0.22);
    s.rough = clamp(s.rough - 0.14 + (0.5 - macVar) * 0.26, 0.38, 0.88);
    let wetK = sat(F.car2.z);
    if (wetK > 0.01) {
      let wn1 = textureSample(tNoise, sLin, in.wpos.xz * 0.032).r;
      let wn2 = textureSample(tNoise, sLin, in.wpos.xz * 0.14 + vec2f(0.37, 0.71)).g;
      let pud = smoothstep(0.46, 0.72, wn1 * 0.7 + wn2 * 0.3) * wetK;
      s.albedo *= mix(1.0, 0.54, wetK * 0.65 + pud * 0.35);
      s.rough = mix(s.rough, mix(0.24, 0.06, pud), wetK);
      s.wet = max(s.wet, wetK * 0.36 + pud * 0.60);
      s.normal = bumpXZ(n, g * 0.26 * (1.0 - pud * 0.85));
    } else {
      s.normal = bumpXZ(s.normal, g * 0.26);
    }
  } else if (kind == 2u) {
    // Follaje / palmeras: acabado mate sin reflejo especular del cielo, normal suavizada hacia arriba en billboards dobles y dispersión subsuperficial solar
    s.normal = normalize(vec3f(in.nrm.x * 0.55, abs(in.nrm.y) * 0.55 + 0.45, in.nrm.z * 0.55));
    s.albedo = min(s.albedo * FOLIAGE_LIFT, vec3f(0.95));
    s.rough = max(s.rough, FOLIAGE_ROUGH);
    s.metal = 0.0;
    s.sss = FOLIAGE_SSS;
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

  const _GROUND_INC = /(road|asph|tarmac|track|pit|rmbl|rumble|kerb|curb|astro|grass|sand|grav|verge|runoff|terr|ground|soil|dirt|\brd|conc)/i;
  const _GROUND_EXC = /(wall|fence|tree|roof|gstand|bridge|gantry|light|lamp|sign|ad|crowd|bus|truck|tent|build|pitbox|tower|crane|glass|metal|pole|wire|net|curtain|banner)/i;

  function createGroundGridBuilder(trk) {
    const cell = 10;
    const minX = (trk.bounds ? trk.bounds.minX : -2e4) - 80;
    const maxX = (trk.bounds ? trk.bounds.maxX : 2e4) + 80;
    const minZ = (trk.bounds ? trk.bounds.minZ : -2e4) - 80;
    const maxZ = (trk.bounds ? trk.bounds.maxZ : 2e4) + 80;
    const cells = new Map();
    const rawTris = [];
    return {
      isGround(matName, texUrl, isAlpha, matKind) {
        if (isAlpha || matKind > 1) return false;
        const key = (matName || "") + " " + (texUrl || "");
        return _GROUND_INC.test(key) && !_GROUND_EXC.test(key);
      },
      addPrimitive(pos, nrm, idx) {
        for (let i = 0; i + 2 < idx.length; i += 3) {
          const i0 = idx[i] * 3, i1 = idx[i + 1] * 3, i2 = idx[i + 2] * 3;
          if (nrm && nrm[i0 + 1] + nrm[i1 + 1] + nrm[i2 + 1] < 1.95) continue;
          const x0 = pos[i0], y0 = pos[i0 + 1], z0 = pos[i0 + 2];
          const x1 = pos[i1], y1 = pos[i1 + 1], z1 = pos[i1 + 2];
          const x2 = pos[i2], y2 = pos[i2 + 1], z2 = pos[i2 + 2];
          const tMinX = Math.min(x0, x1, x2), tMaxX = Math.max(x0, x1, x2);
          const tMinZ = Math.min(z0, z1, z2), tMaxZ = Math.max(z0, z1, z2);
          if (tMaxX < minX || tMinX > maxX || tMaxZ < minZ || tMinZ > maxZ) continue;
          const tId = (rawTris.length / 9) | 0;
          rawTris.push(x0, y0, z0, x1, y1, z1, x2, y2, z2);
          const cx0 = Math.floor(tMinX / cell), cx1 = Math.floor(tMaxX / cell);
          const cz0 = Math.floor(tMinZ / cell), cz1 = Math.floor(tMaxZ / cell);
          for (let cx = cx0; cx <= cx1; cx++) {
            for (let cz = cz0; cz <= cz1; cz++) {
              const k = (cx + 32768) * 65536 + (cz + 32768);
              let bucket = cells.get(k);
              if (!bucket) { bucket = []; cells.set(k, bucket); }
              bucket.push(tId);
            }
          }
        }
      },
      finalize() {
        return rawTris.length ? { cell, cells, tris: new Float32Array(rawTris) } : null;
      },
    };
  }

  function sampleGroundGrid(gg, qx, qz, roadY, ad, roadD) {
    const cx = Math.floor(qx / gg.cell);
    const cz = Math.floor(qz / gg.cell);
    const list = gg.cells.get((cx + 32768) * 65536 + (cz + 32768));
    if (!list) return roadY;
    const tris = gg.tris;
    const onRoad = ad <= roadD + 1.5;
    const minY = roadY - (onRoad ? 1.8 : 6.0);
    const maxY = roadY + (onRoad ? 1.8 : 9.0);
    let bestY = -1e9;
    for (let k = 0; k < list.length; k++) {
      const o = list[k] * 9;
      const x0 = tris[o], y0 = tris[o + 1], z0 = tris[o + 2];
      const v0x = tris[o + 6] - x0, v0z = tris[o + 8] - z0;
      const v1x = tris[o + 3] - x0, v1z = tris[o + 5] - z0;
      const v2x = qx - x0, v2z = qz - z0;
      const det = v0x * v1z - v1x * v0z;
      if (det > -1e-6 && det < 1e-6) continue;
      const inv = 1.0 / det;
      const u = (v2x * v1z - v1x * v2z) * inv;
      if (u < -1e-4 || u > 1.0001) continue;
      const v = (v0x * v2z - v2x * v0z) * inv;
      if (v < -1e-4 || u + v > 1.0001) continue;
      const hy = y0 + (tris[o + 7] - y0) * u + (tris[o + 4] - y0) * v;
      if (hy >= minY && hy <= maxY && hy > bestY) bestY = hy;
    }
    return bestY > -1e8 ? bestY : roadY;
  }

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
      const defaultBar =
        typeof spec.barrierOffset === "number" && spec.barrierOffset > hw
          ? spec.barrierOffset
          : hw + 0.85;
      barL[i] = srcBarL ? srcBarL[i] : defaultBar;
      barR[i] = srcBarR ? srcBarR[i] : defaultBar;
      const defaultRoad =
        typeof spec.barrierOffset === "number" && spec.barrierOffset > hw
          ? hw
          : Math.max(3.0, barL[i] - 0.65);
      roadL[i] = srcRoadL ? srcRoadL[i] : defaultRoad;
      roadR[i] = srcRoadR ? srcRoadR[i] : defaultRoad;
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
      sectors:
        typeof TrackFactory !== "undefined" &&
        typeof TrackFactory.normalizeSectors === "function"
          ? TrackFactory.normalizeSectors(spec.sectors)
          : Array.isArray(spec.sectors) && spec.sectors.length >= 2
            ? [spec.sectors[0], spec.sectors[1]]
            : [1 / 3, 2 / 3],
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
      kerbL:
        Array.isArray(spec.kerbL) && spec.kerbL.length === N
          ? new Uint8Array(spec.kerbL)
          : null,
      kerbR:
        Array.isArray(spec.kerbR) && spec.kerbR.length === N
          ? new Uint8Array(spec.kerbR)
          : null,
      barrierStyleL:
        Array.isArray(spec.barrierStyleL) && spec.barrierStyleL.length === N
          ? spec.barrierStyleL
          : null,
      barrierStyleR:
        Array.isArray(spec.barrierStyleR) && spec.barrierStyleR.length === N
          ? spec.barrierStyleR
          : null,
      escapeIslands: Array.isArray(spec.escapeIslands) ? spec.escapeIslands : [],
      escapeWallSegs: (() => {
        if (!Array.isArray(spec.escapeIslands) || !spec.escapeIslands.length) return null;
        const segs = [];
        for (const isl of spec.escapeIslands) {
          const wps = isl && isl.escapeWaypoints;
          if (!Array.isArray(wps) || wps.length < 3) continue;
          const halfRW = (isl.roadWidth ?? 11.0) * 0.5;
          const railOff = halfRW + 2.2;
          const pts = [];
          for (let i = 0; i < wps.length - 1; i++) {
            const p0 = wps[Math.max(0, i - 1)], p1 = wps[i], p2 = wps[i + 1], p3 = wps[Math.min(wps.length - 1, i + 2)];
            for (let k = 0; k < 7; k++) {
              const t = k / 7, t2 = t * t, t3 = t2 * t;
              pts.push([
                0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
                0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
              ]);
            }
          }
          pts.push([wps[wps.length - 1][0], wps[wps.length - 1][1]]);
          const rail = pts.map((p, idx) => {
            const a = pts[Math.max(0, idx - 1)], b = pts[Math.min(pts.length - 1, idx + 1)];
            const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
            return [p[0] + (dz / l) * railOff, p[1] + (-dx / l) * railOff];
          });
          for (let i = 0; i < rail.length - 1; i++) {
            const ax = rail[i][0], az = rail[i][1], bx = rail[i + 1][0], bz = rail[i + 1][1];
            const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz) || 1;
            segs.push(ax, az, bx, bz, -dz / l, dx / l);
          }
        }
        return segs.length ? new Float32Array(segs) : null;
      })(),
      escapeElevPlanes: (() => {
        if (!Array.isArray(spec.escapeIslands) || !spec.escapeIslands.length) return null;
        const planes = [];
        for (const isl of spec.escapeIslands) {
          const wps = isl && isl.escapeWaypoints;
          if (!Array.isArray(wps) || wps.length < 3) continue;
          const s0 = isl.sEntry ?? 0;
          const s1 = isl.sExit ?? 0;
          const i0 = ((Math.round(s0 / ds) % N) + N) % N;
          const i1 = ((Math.round(s1 / ds) % N) + N) % N;
          const ax = wps[0][0], az = wps[0][1];
          const bx = wps[wps.length - 1][0], bz = wps[wps.length - 1][1];
          planes.push(s0, s1, isl.side < 0 ? -1 : 1, ax, az, bx - ax, bz - az, y[i0], y[i1]);
        }
        return planes.length ? new Float32Array(planes) : null;
      })(),
      aiLine:
        Array.isArray(spec.aiLine) && spec.aiLine.length === N
          ? new Float32Array(spec.aiLine)
          : null,
      corners: Array.isArray(spec.corners) ? spec.corners : [],
      pit: spec.pit || { s0: -110, s1: 160, wallD: effHw + 0.8 },
      yellowLineRule: !!spec.yellowLineRule,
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
      const d = _tmpQ[3];
      const b = bank[i0] + (bank[i1] - bank[i0]) * f;
      const clampedD = d < -hw ? -hw : d > hw ? hw : d;
      let gy = y[i0] + (y[i1] - y[i0]) * f - clampedD * b;
      const ePlanes = trkObj.escapeElevPlanes;
      let usedEscapePlane = false;
      if (ePlanes) {
        const sPos = _tmpQ[2];
        const rEdge = d < 0 ? roadL[i0] : roadR[i0];
        for (let p = 0; p < ePlanes.length; p += 9) {
          const es0 = ePlanes[p], es1 = ePlanes[p + 1], eSide = ePlanes[p + 2];
          if (sPos >= es0 - 10 && sPos <= es1 + 10 && d * eSide > rEdge - 0.5) {
            const cdx = ePlanes[p + 5], cdz = ePlanes[p + 6];
            const cSq = cdx * cdx + cdz * cdz || 1;
            let ct = ((q[0] - ePlanes[p + 3]) * cdx + (q[1] - ePlanes[p + 4]) * cdz) / cSq;
            if (ct < 0) ct = 0;
            else if (ct > 1) ct = 1;
            const yPlane = ePlanes[p + 7] + (ePlanes[p + 8] - ePlanes[p + 7]) * ct;
            let blend = (d * eSide - rEdge) / 8.0;
            if (blend < 0) blend = 0;
            else if (blend > 1) blend = 1;
            gy = gy + (yPlane - gy) * blend;
            usedEscapePlane = true;
            break;
          }
        }
      }
      if (!usedEscapePlane && trkObj.groundGrid) {
        gy = sampleGroundGrid(
          trkObj.groundGrid,
          q[0],
          q[1],
          gy,
          d < 0 ? -d : d,
          d < 0 ? roadL[i0] : roadR[i0],
        );
      }
      q[6] = gy;
      q[7] = 0;
      q[8] = gy;
    };

    globalThis.hfAt = function hfAt(qx, qz) {
      _tmpQ[0] = qx;
      _tmpQ[1] = qz;
      globalThis.hfAtQ(_tmpQ);
      return _tmpQ[6];
    };

    const allowKerbs = spec.hasKerbs !== false;

    globalThis.zoneAtQ = function zoneAtQ(q) {
      if (!q) return 0;
      const i0 = (q[4] | 0) % N;
      const d = q[3];
      if (
        typeof PitSystem !== "undefined" &&
        PitSystem.isPitAsphalt(q[2], d, trkObj)
      ) {
        return 0; // ASPHALT (carril y accesos de boxes)
      }
      const ad = d < 0 ? -d : d;
      const roadD = d < 0 ? roadL[i0] : roadR[i0];
      if (ad <= roadD) return 0; // ASPHALT
      const gravD = d < 0 ? gravL[i0] : gravR[i0];
      if (gravD > 0 && ad >= gravD) return 3; // GRAVEL (arenal real)
      const barD = d < 0 ? barL[i0] : barR[i0];
      if (allowKerbs && barD - roadD >= 0.75 && ad <= roadD + 1.35) return 1; // KERB (piano pisable)
      return d < 0 ? offL[i0] : offR[i0]; // GRASS (2) o CONCRETE (6)
    };

    globalThis.zoneAt = function zoneAt(sVal, dVal) {
      if (
        typeof PitSystem !== "undefined" &&
        PitSystem.isPitAsphalt(sVal, dVal, trkObj)
      ) {
        return 0;
      }
      const i0 = ((Math.floor(sVal / ds) % N) + N) % N;
      const ad = Math.abs(dVal);
      const roadD = dVal < 0 ? roadL[i0] : roadR[i0];
      if (ad <= roadD) return 0;
      const gravD = dVal < 0 ? gravL[i0] : gravR[i0];
      if (gravD > 0 && ad >= gravD) return 3;
      const barD = dVal < 0 ? barL[i0] : barR[i0];
      if (allowKerbs && barD - roadD >= 0.75 && ad <= roadD + 1.35) return 1;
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
    globalThis.createGroundGridBuilder = createGroundGridBuilder;
  }
})();
