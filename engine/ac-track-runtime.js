"use strict";
/**
 * ac-track-runtime.js - Hidratación de la spline 3D del circuito y construcción de índice espacial.
 * Responsabilidad Única (SRP):
 * - Hidratar el objeto global TRK con buffers tipados (x, y, z, tangentes, peralte, barreras, grava).
 * - Construir la tabla espacial de cubetas (buckets) y delegar la instalación de consultas en ac-track-queries.js.
 */
(() => {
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
      pitWallSegs: (() => {
        if (!spec || !spec.pit) return null;
        const pSide = spec.pit.side < 0 ? -1 : 1;
        const segs = [];
        for (const [wps, defHW] of [
          [spec.pit.entryWaypoints, (spec.pit.entryRoadWidth || 9.5) * 0.5],
          [spec.pit.exitWaypoints, (spec.pit.exitRoadWidth || 9.0) * 0.5],
        ]) {
          if (!Array.isArray(wps) || wps.length < 2) continue;
          const m = wps.length;
          const addWall = (isInner) => {
            const mode = isInner ? 2 : 1;
            const flagIdx = isInner ? 5 : 6;
            let prevW = null;
            let prevC = null;
            for (let i = 0; i < m; i++) {
              const hasW = wps[i].length > flagIdx ? !!wps[i][flagIdx] : !isInner;
              if (!hasW) {
                prevW = null;
                prevC = null;
                continue;
              }
              const p0 = wps[Math.max(0, i - 1)];
              const p1 = wps[Math.min(m - 1, i + 1)];
              const dx = p1[0] - p0[0], dz = p1[1] - p0[1];
              const l = Math.hypot(dx, dz) || 1;
              const nx = (-dz / l) * pSide, nz = (dx / l) * pSide;
              const wOff = isInner
                ? -((Number.isFinite(wps[i][3]) ? wps[i][3] : defHW) + 0.35)
                : (Number.isFinite(wps[i][4]) ? wps[i][4] : defHW) + 0.45;
              const curW = [wps[i][0] + nx * wOff, wps[i][1] + nz * wOff];
              const curC = [wps[i][0], wps[i][1]];
              if (prevW) {
                const sdx = curW[0] - prevW[0], sdz = curW[1] - prevW[1];
                const sl = Math.hypot(sdx, sdz);
                if (sl > 0.1) {
                  let wnx = -sdz / sl, wnz = sdx / sl;
                  const toCx = (prevC[0] + curC[0] - prevW[0] - curW[0]) * 0.5;
                  const toCz = (prevC[1] + curC[1] - prevW[1] - curW[1]) * 0.5;
                  if (wnx * toCx + wnz * toCz < 0) { wnx = -wnx; wnz = -wnz; }
                  segs.push(prevW[0], prevW[1], curW[0], curW[1], wnx, wnz, mode);
                }
              }
              prevW = curW;
              prevC = curC;
            }
          };
          addWall(true);
          addWall(false);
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

    if (typeof globalThis.installTrackSpatialQueries === "function") {
      globalThis.installTrackSpatialQueries({
        N, ds, hw, x, y, z, tx, tz, bank,
        roadL, roadR, barL, barR, gravL, gravR, offL, offR,
        cellSz, gx0, gz0, gw, gh, buckets, trkObj, spec,
      });
    }
    return trkObj;
  }

  if (typeof globalThis !== "undefined") {
    globalThis.trackBuild = trackBuild;
  }
})();
