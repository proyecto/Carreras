"use strict";
/**
 * ac-track-queries.js - Consultas espaciales en caliente del circuito (trackLocateQ, hfAtQ, zoneAtQ).
 * Responsabilidad Única (SRP):
 * - Instalar las funciones globales zero-allocation de proyección sobre la spline del circuito.
 * - Evaluar altura del suelo (con peraltes, escapatorias y groundGrid) y tipo de superficie por posición.
 */
(() => {
  /**
   * Instala las funciones globales de consulta espacial ligadas a los buffers del circuito activo.
   * @param {any} qCtx Referencias a los arrays tipados, rejilla espacial y configuración del circuito.
   * @returns {void}
   */
  function installTrackSpatialQueries(qCtx) {
    const {
      N, ds, hw, x, y, z, tx, tz, bank,
      roadL, roadR, barL, barR, gravL, gravR, offL, offR,
      cellSz, gx0, gz0, gw, gh, buckets, trkObj, spec,
    } = qCtx;
    const sampleGroundGrid = globalThis.sampleGroundGrid;

    // Precompilar segmentos 3D [ax, az, ay, bx, bz, by, halfW] de entrada/salida de boxes
    // para que la física (hfAtQ) ruede exactamente sobre el corredor 3D sin saltos en horquillas.
    const pitSegList = [];
    if (spec && spec.pit) {
      for (const [wps, defW] of [
        [spec.pit.entryWaypoints, (spec.pit.entryRoadWidth || 9.5) * 0.5],
        [spec.pit.exitWaypoints, (spec.pit.exitRoadWidth || 9.0) * 0.5],
      ]) {
        if (!Array.isArray(wps) || wps.length < 2) continue;
        for (let k = 0; k < wps.length - 1; k++) {
          const a = wps[k], b = wps[k + 1];
          if (!Number.isFinite(a[2]) || !Number.isFinite(b[2])) continue;
          const halfW = Math.max(
            defW,
            ((Number.isFinite(a[3]) ? a[3] : defW) + (Number.isFinite(a[4]) ? a[4] : defW)) * 0.5,
          ) + 1.5;
          pitSegList.push(a[0], a[1], a[2], b[0], b[1], b[2], halfW);
        }
      }
    }
    const pitSegs = pitSegList.length > 0 ? new Float32Array(pitSegList) : null;
    const tGridSpec = spec && spec.terrainGrid && Array.isArray(spec.terrainGrid.y) && spec.terrainGrid.w > 1 ? spec.terrainGrid : null;
    const tGridY = tGridSpec ? new Float32Array(tGridSpec.y) : null;
    const tGridX0 = tGridSpec ? tGridSpec.x0 : 0;
    const tGridZ0 = tGridSpec ? tGridSpec.z0 : 0;
    const tGridCell = tGridSpec ? tGridSpec.cell : 20;
    const tGridW = tGridSpec ? tGridSpec.w : 0;
    const tGridH = tGridSpec ? tGridSpec.h : 0;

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

    globalThis.hfAtQ = function hfAtQ(q, hintS = -1) {
      if (!q) return;
      _tmpQ[0] = q[0];
      _tmpQ[1] = q[1];
      globalThis.trackLocateQ(hintS >= 0 ? hintS : -1, _tmpQ);
      const i0 = _tmpQ[4] | 0;
      const f = _tmpQ[5];
      const i1 = (i0 + 1) % N;
      const d = _tmpQ[3];
      const b = bank[i0] + (bank[i1] - bank[i0]) * f;
      const clampedD = d < -hw ? -hw : d > hw ? hw : d;
      let gy = y[i0] + (y[i1] - y[i0]) * f - clampedD * b;
      let usedPitCorridor = false;
      if (pitSegs) {
        let bestD2 = Infinity;
        let bestY = gy;
        let bestW = 1;
        for (let p = 0; p < pitSegs.length; p += 7) {
          const ax = pitSegs[p], az = pitSegs[p + 1], ay = pitSegs[p + 2];
          const bx = pitSegs[p + 3], bz = pitSegs[p + 4], by = pitSegs[p + 5];
          const hwSeg = pitSegs[p + 6];
          const abx = bx - ax, abz = bz - az;
          const ab2 = abx * abx + abz * abz || 1;
          let t = ((q[0] - ax) * abx + (q[1] - az) * abz) / ab2;
          if (t < 0) t = 0;
          else if (t > 1) t = 1;
          const dx = q[0] - (ax + abx * t);
          const dz = q[1] - (az + abz * t);
          const d2 = dx * dx + dz * dz;
          if (d2 < hwSeg * hwSeg && d2 < bestD2) {
            bestD2 = d2;
            bestY = ay + (by - ay) * t;
            bestW = hwSeg;
          }
        }
        if (bestD2 < Infinity) {
          const dist = Math.sqrt(bestD2);
          const fadeStart = Math.max(1.0, bestW - 2.2);
          const blend = dist <= fadeStart ? 1.0 : Math.max(0.0, 1.0 - (dist - fadeStart) / 2.2);
          gy = gy + (bestY - gy) * blend;
          usedPitCorridor = blend > 0.5;
        }
      }
      const ePlanes = trkObj.escapeElevPlanes;
      let usedEscapePlane = false;
      if (!usedPitCorridor && ePlanes) {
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
      const inPitLaneAsph =
        typeof PitSystem !== "undefined" &&
        PitSystem.isPitAsphalt(q[2], d, trkObj);
      if (!usedPitCorridor && !usedEscapePlane && !inPitLaneAsph && tGridY) {
        const ad = d < 0 ? -d : d;
        const barEdgeG = d < 0 ? barL[i0] : barR[i0];
        if (ad > barEdgeG + 0.5) {
          const fx = (q[0] - tGridX0) / tGridCell;
          const fz = (q[1] - tGridZ0) / tGridCell;
          const ix = Math.floor(fx), iz = Math.floor(fz);
          if (ix >= 0 && iz >= 0 && ix < tGridW - 1 && iz < tGridH - 1) {
            const tx = fx - ix, tz = fz - iz, o = iz * tGridW + ix;
            const dY =
              (tGridY[o] * (1 - tx) + tGridY[o + 1] * tx) * (1 - tz) +
              (tGridY[o + tGridW] * (1 - tx) + tGridY[o + tGridW + 1] * tx) * tz;
            let bl = (ad - (barEdgeG + 0.5)) / 10.0;
            if (bl > 1) bl = 1;
            gy = gy + (dY - gy) * bl;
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

    /**
     * Indica si el punto 2D (qx, qz) cae sobre el asfalto 3D de entrada o salida de boxes.
     * @param {number} qx Coordenada X en mundo.
     * @param {number} qz Coordenada Z en mundo.
     * @returns {boolean} True si está dentro de algún segmento de pitSegs.
     */
    globalThis.isInsidePitCorridor = function isInsidePitCorridor(qx, qz) {
      if (!pitSegs) return false;
      for (let p = 0; p < pitSegs.length; p += 7) {
        const ax = pitSegs[p], az = pitSegs[p + 1];
        const abx = pitSegs[p + 3] - ax, abz = pitSegs[p + 4] - az;
        const ab2 = abx * abx + abz * abz || 1;
        let t = ((qx - ax) * abx + (qz - az) * abz) / ab2;
        if (t < 0) t = 0;
        else if (t > 1) t = 1;
        const dx = qx - (ax + abx * t), dz = qz - (az + abz * t);
        const hwSeg = pitSegs[p + 6];
        if (dx * dx + dz * dz < hwSeg * hwSeg) return true;
      }
      return false;
    };

    globalThis.hfAt = function hfAt(qx, qz, hintS = -1) {
      _tmpQ[0] = qx;
      _tmpQ[1] = qz;
      globalThis.hfAtQ(_tmpQ, hintS);
      return _tmpQ[6];
    };

    const allowKerbs = spec.hasKerbs !== false;

    globalThis.zoneAtQ = function zoneAtQ(q) {
      if (!q) return 0;
      const i0 = (q[4] | 0) % N;
      const d = q[3];
      if (
        globalThis.isInsidePitCorridor(q[0], q[1]) ||
        (typeof PitSystem !== "undefined" &&
          PitSystem.isPitAsphalt(q[2], d, trkObj))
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

  }

  if (typeof globalThis !== "undefined") {
    globalThis.installTrackSpatialQueries = installTrackSpatialQueries;
  }
})();
