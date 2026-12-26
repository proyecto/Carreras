"use strict";
/**
 * ac-track-ground.js - Shaders de circuito AC y rejilla espacial de elevación del suelo.
 * Responsabilidad Única (SRP):
 * - Registrar los shaders WGSL de circuito texturizado (mat_ac_track y mat_ac_track_alpha).
 * - Construir y muestrear la rejilla espacial 2D (groundGrid) para colisiones de suelo fuera de pista.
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

  if (typeof globalThis !== "undefined") {
    globalThis.registerTrackShaders = registerTrackShaders;
    globalThis.createGroundGridBuilder = createGroundGridBuilder;
    globalThis.sampleGroundGrid = sampleGroundGrid;
  }
})();
