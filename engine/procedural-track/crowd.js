"use strict";
/*
 * engine/procedural-track/crowd.js
 * Público fotorrealista en gradas (ocupación dinámica: ~92% en Carrera, ~75% en Clasificación, 50% en Práctica),
 * comisarios FIA y mecánicos GT3 en el pit lane — renderizados en 2 draw calls (`world_crowd_photo`).
 */

let _photoCrewTex = null;
let _photoCrewLoading = false;
let _photoFansTex = null;
let _photoFansLoading = false;

function _loadChromaAtlas(url, cols, rows, cellW, cellH, onReady) {
  if (typeof cellH === "function") {
    onReady = cellH;
    cellH = cellW;
    cellW = rows;
    rows = 1;
  }
  rows = Math.max(1, rows | 0);
  if (
    typeof fetch !== "function" ||
    typeof document === "undefined" ||
    typeof G === "undefined" ||
    !G ||
    !G.dev
  ) {
    return;
  }
  const ver =
    typeof window !== "undefined" && window.CACHE_VERSION
      ? "?v=" + encodeURIComponent(window.CACHE_VERSION)
      : "";
  fetch(url + ver)
    .then((r) => (r.ok ? r.blob() : null))
    .then((blob) =>
      blob && typeof createImageBitmap === "function" ? createImageBitmap(blob) : null,
    )
    .then((bmp) => {
      if (!bmp) return;
      const srcW = bmp.width,
        srcH = bmp.height;
      const tmp = document.createElement("canvas");
      tmp.width = srcW;
      tmp.height = srcH;
      const tctx = tmp.getContext("2d");
      tctx.drawImage(bmp, 0, 0);
      if (bmp.close) bmp.close();
      const img = tctx.getImageData(0, 0, srcW, srcH);
      const d = img.data;
      // Chroma-key verde (#00FF00) + supresión de halo verde (despill)
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i],
          g = d[i + 1],
          b = d[i + 2];
        const rb = r > b ? r : b;
        const gx = g - rb;
        if (gx > 42 && g > 105) {
          d[i + 3] = 0;
        } else if (gx > 12 && g > 85) {
          const a = Math.max(0, Math.min(255, Math.round(255 * (1 - (gx - 12) / 30))));
          d[i + 1] = Math.min(g, rb + 5);
          d[i + 3] = a;
        } else if (g > rb + 8) {
          d[i + 1] = Math.min(g, rb + 8);
        }
      }
      tctx.putImageData(img, 0, 0);

      const outW = cellW * cols,
        outH = cellH * rows;
      const out = document.createElement("canvas");
      out.width = outW;
      out.height = outH;
      const octx = out.getContext("2d");
      const colW = Math.floor(srcW / cols);
      const rowH = Math.floor(srcH / rows);
      for (let r = 0; r < rows; r++) {
        const y0 = r * rowH;
        for (let c = 0; c < cols; c++) {
          const x0 = c * colW;
          let minX = colW,
            maxX = 0,
            minY = rowH,
            maxY = 0;
          for (let y = 0; y < rowH; y++) {
            const rowOff = (y0 + y) * srcW;
            for (let x = 0; x < colW; x++) {
              if (d[(rowOff + x0 + x) * 4 + 3] > 32) {
                if (x < minX) minX = x;
                if (x > maxX) maxX = x;
                if (y < minY) minY = y;
                if (y > maxY) maxY = y;
              }
            }
          }
          if (maxX <= minX || maxY <= minY) continue;
          const fw = maxX - minX + 1,
            fh = maxY - minY + 1;
          const sc = Math.min((cellW - 10) / fw, (cellH - 10) / fh);
          const nw = Math.max(1, Math.round(fw * sc));
          const nh = Math.max(1, Math.round(fh * sc));
          const dx = c * cellW + Math.floor((cellW - nw) / 2);
          const dy = r * cellH + (cellH - nh - 2);
          octx.drawImage(tmp, x0 + minX, y0 + minY, fw, fh, dx, dy, nw, nh);
        }
      }

      const finalData = octx.getImageData(0, 0, outW, outH).data;
      const mips = typeof mipCount === "function" ? mipCount(outW, outH) : 1;
      const tex =
        typeof mkTex === "function"
          ? mkTex(outW, outH, "rgba8unorm-srgb", TU.RT | TU.TB | TU.CD, {
              mipLevelCount: mips,
            })
          : G.dev.createTexture({
              size: [outW, outH, 1],
              format: "rgba8unorm-srgb",
              usage:
                GPUTextureUsage.TEXTURE_BINDING |
                GPUTextureUsage.COPY_DST |
                GPUTextureUsage.RENDER_ATTACHMENT,
            });
      G.dev.queue.writeTexture(
        { texture: tex },
        finalData,
        { bytesPerRow: outW * 4, rowsPerImage: outH },
        [outW, outH, 1],
      );
      if (mips > 1 && typeof genMips === "function") genMips(tex, "rgba8unorm-srgb");
      onReady(tex);
    })
    .catch((e) => {
      globalThis.Logger?.warn("[crowd] Error cargando atlas fotorrealista:", url, e);
    });
}

function buildProceduralCrowd(ctx) {
  const { trk, sampleTerrain, railDistanceAt } = ctx || {};
  if (
    !trk ||
    typeof trackPos !== "function" ||
    typeof MeshBuilder === "undefined" ||
    typeof MeshSet === "undefined" ||
    typeof mkFamily !== "function" ||
    typeof R === "undefined" ||
    !R ||
    typeof WGSL === "undefined" ||
    !WGSL["world_crowd_photo"]
  ) {
    return;
  }

  // Resolver modelos reutilizables desde window.CROWD_MODELS (models/crowd/manifest.json)
  const catalog =
    typeof window !== "undefined" && Array.isArray(window.CROWD_MODELS)
      ? window.CROWD_MODELS
      : [];
  const crewModel = catalog.find((m) => m && m.id === "pit_crew_gt3") || null;
  const specModel = catalog.find((m) => m && m.id === "track_spectators") || null;
  const crewUrl = (crewModel && crewModel.texture) || "models/crowd/pit_crew_atlas.jpg";
  const fansUrl = (specModel && specModel.texture) || "models/crowd/spectators_atlas.jpg";
  const crewSlots = (crewModel && crewModel.slots) || 4;
  const fanCols = (specModel && specModel.cols) || 6;
  const fanRows = (specModel && specModel.rows) || 4;
  const fanSlots = (specModel && specModel.slots) || fanCols * fanRows;

  if (!_photoCrewTex && !_photoCrewLoading) {
    _photoCrewLoading = true;
    _loadChromaAtlas(crewUrl, crewSlots, 1, 256, 512, (t) => {
      _photoCrewTex = t;
    });
  }
  if (!_photoFansTex && !_photoFansLoading) {
    _photoFansLoading = true;
    _loadChromaAtlas(fansUrl, fanCols, fanRows, 256, 384, (t) => {
      _photoFansTex = t;
    });
  }

  const hash01 = (a, b, c) => {
    const h = Math.sin(a * 12.9898 + b * 78.233 + c * 37.719) * 43758.5453;
    return h - Math.floor(h);
  };

  const mode = (typeof GAME !== "undefined" && GAME.sessionMode) || "race";
  const occCfg = (specModel && specModel.params && specModel.params.occupancy) || null;
  const occupancy =
    mode === "practice"
      ? (occCfg && occCfg.practice) || 0.50
      : mode === "quali"
        ? (occCfg && occCfg.quali) || 0.75
        : (occCfg && occCfg.race) || 0.92;
  const defaultSeatStep = mode === "practice" ? 1.05 : mode === "quali" ? 0.95 : 0.85;

  const famP =
    R.families.proc_crowd_photo ||
    mkFamily("proc_crowd_photo", { src: "world_crowd_photo", cull: "none" });
  const fansSet = new MeshSet(famP);
  let fansSubCount = 0;
  let mbFans = new MeshBuilder(1 << 14);
  const flushFansChunk = () => {
    if (mbFans.ni > 0) {
      fansSet.add(mbFans.upload(), 0, 1, 950);
      fansSubCount++;
      mbFans = new MeshBuilder(1 << 14);
    }
  };

  const mbCrew = new MeshBuilder(4096);
  const pos = new Float64Array(5);
  const posB = new Float64Array(5);
  const posC0 = new Float64Array(5);
  const posC1 = new Float64Array(5);
  const trkLen =
    (typeof TRK !== "undefined" && TRK && TRK.L > 0 ? TRK.L : 0) ||
    (Array.isArray(trk.points) && trk.ds ? trk.points.length * trk.ds : 4000);

  const railOffFallback = (sPos, side) => {
    if (typeof railDistanceAt === "function") return railDistanceAt(sPos, side);
    const arr = side < 0 ? trk.barL : trk.barR;
    if (Array.isArray(arr) && arr.length > 0) {
      const ds = trk.ds || trkLen / arr.length;
      const idx = ((Math.floor(sPos / ds) % arr.length) + arr.length) % arr.length;
      return arr[idx];
    }
    return (trk.hw || 6) + 4;
  };

  const addBillboard = (mb, x, y, z, slotIdx, totalSlots, heightM, flipX, tint, ao) => {
    const isFan = mb === mbFans;
    if (isFan && mbFans.nv >= 48000) {
      flushFansChunk();
      mb = mbFans;
    }
    const rows = isFan ? fanRows : 1;
    const cols = Math.max(1, Math.round(totalSlots / rows));
    const col = slotIdx % cols;
    const row = Math.floor(slotIdx / cols) % rows;
    let u0 = col / cols;
    let u1 = (col + 1) / cols;
    const v0 = row / rows;
    const v1 = (row + 1) / rows;
    if (flipX) {
      const tmp = u0;
      u0 = u1;
      u1 = tmp;
    }
    const hw = Math.min(0.46, heightM * 0.25);
    const hh = Math.min(0.96, heightM * 0.5);
    mb.mat(0, 0, 0, 0).color(tint, tint, tint, ao);
    const setRaw = (vi, nx, ny) => {
      const n = vi * 18;
      mb.i16[n + 6] = Math.round(Math.max(-1, Math.min(1, nx)) * 32767);
      mb.i16[n + 7] = Math.round(Math.max(-1, Math.min(1, ny)) * 32767);
      mb.i16[n + 8] = 0;
    };
    const i0 = mb.v(x, y, z, 0, 1, 0, u0, v1);
    const i1 = mb.v(x, y, z, 0, 1, 0, u1, v1);
    const i2 = mb.v(x, y, z, 0, 1, 0, u1, v0);
    const i3 = mb.v(x, y, z, 0, 1, 0, u0, v0);
    setRaw(i0, -hw, 0);
    setRaw(i1, hw, 0);
    setRaw(i2, hw, hh);
    setRaw(i3, -hw, hh);
    mb.tri(i0, i1, i2);
    mb.tri(i0, i2, i3);
  };

  // 1. Espectadores fotorrealistas en todas las gradas (procedurales y estadios 360° GLB como Speedring)
  const allStands = [];
  if (trk.stand && Number.isFinite(trk.stand.s0) && Number.isFinite(trk.stand.s1)) {
    const baseS = trk.stand.absoluteS ? 0 : Number.isFinite(trk.startS) ? trk.startS : 0;
    allStands.push({
      ...trk.stand,
      s0: baseS + trk.stand.s0,
      s1: baseS + trk.stand.s1,
      d0: trk.stand.d0 || 26,
      d1: trk.stand.d1 || 46,
      side: trk.stand.side === -1 ? -1 : 1,
      yOffset: trk.stand.yOffset || 0,
    });
  }
  if (Array.isArray(trk.stands)) {
    for (const st of trk.stands) {
      if (st && Number.isFinite(st.s0) && Number.isFinite(st.s1)) allStands.push(st);
    }
  }

  for (let si = 0; si < allStands.length; si++) {
    const st = allStands[si];
    const side = st.side === -1 ? -1 : 1;
    const dOff = Number.isFinite(st.dOffset) ? st.dOffset : 1.8;
    const dStart = Math.abs(st.d0 || 26) + dOff;
    const len = Math.max(10, st.s1 - st.s0);
    const stParams = st.params || {};
    const rows = st.rows || stParams.nRows || 9;
    const rowDepth = st.rowDepth || stParams.run || 1.15;
    const rowRise = st.rowRise || stParams.rise || 0.56;
    const baseY = Number.isFinite(st.baseY)
      ? st.baseY
      : Number.isFinite(stParams.yF)
        ? stParams.yF + 0.35
        : 1.4;
    const stepS = st.seatStep || defaultSeatStep;
    const cols = Math.max(4, Math.floor((len - 4) / stepS));
    const yOff = st.yOffset || 0;
    const bankLift = !!st.bankOuterLift;
    const isStraight = !!st.straight;
    const midS = (st.s0 + st.s1) * 0.5;
    let stOx = 0, stOy = 0, stOz = 0, stTx = 1, stTz = 0, stRx = 0, stRz = 1;
    if (isStraight) {
      trackPos(midS, 0, pos);
      stOx = pos[0];
      stOy = pos[1];
      stOz = pos[2];
      stTx = pos[3];
      stTz = pos[4];
      const yawOff = Number.isFinite(st.yawOffset) ? st.yawOffset : 0;
      if (yawOff !== 0) {
        const cy = Math.cos(yawOff), sy = Math.sin(yawOff);
        const ntx = stTx * cy - stTz * sy;
        const ntz = stTx * sy + stTz * cy;
        stTx = ntx;
        stTz = ntz;
      }
      stRx = -stTz;
      stRz = stTx;
    }
    const bowlSegs = st.aisleBowlSegs || 0;
    const segLen = bowlSegs > 0 ? trkLen / bowlSegs : 0;
    const aisleEvery = st.aisleEverySeg || 16;
    const chunkSpanS = 520;
    let lastChunkBucket = 0;

    for (let c = 0; c < cols; c++) {
      const sBase = st.s0 + 2.0 + c * stepS;
      if (bowlSegs > 0) {
        const baseSegIdx = Math.floor((((sBase % trkLen) + trkLen) % trkLen) / segLen);
        if (baseSegIdx % aisleEvery === 0) continue; // Dejar libres los pasillos de escaleras
      }
      const bucket = Math.floor((sBase - st.s0) / chunkSpanS);
      if (bucket !== lastChunkBucket && mbFans.nv > 6000) {
        flushFansChunk();
        lastChunkBucket = bucket;
      }
      for (let r = 0; r < rows; r++) {
        if (hash01(si * 97 + r, c, 11) > occupancy) continue;
        // En gradas de doble fila por escalón (tierRows = 2, ej. Speedring)
        let dRel, yRel;
        if (st.tierRows === 2) {
          const tier = (r / 2) | 0;
          const sub = r % 2;
          dRel = tier * rowDepth + 0.65 + sub * 1.45;
          yRel = baseY + tier * rowRise + yOff;
        } else {
          dRel = r * rowDepth;
          yRel = baseY + r * rowRise + yOff;
        }
        const dRow = side * (dStart + dRel + (hash01(c, r, 19) - 0.5) * 0.25);
        const sPos = sBase + (hash01(si, r, c) - 0.5) * (stepS * 0.45);
        let px, py, pz;
        if (bowlSegs > 0 && segLen > 0) {
          const sNorm = ((sPos % trkLen) + trkLen) % trkLen;
          const segFloat = sNorm / segLen;
          const segIdx = Math.floor(segFloat);
          if (segIdx % aisleEvery === 0) continue;
          const segFrac = segFloat - segIdx;
          const sSeg0 = segIdx * segLen;
          const sSeg1 = (segIdx + 1) * segLen;
          trackPos(sSeg0, dRow, pos);
          trackPos(sSeg1, dRow, posB);
          let y0 = pos[1];
          let y1 = posB[1];
          if (bankLift) {
            // trackPos(s, dRow) ya incluye -clampedD * bank; para coincidir con worldPt(s, d>=HW)
            // usamos 2 * Y_centro (trackPos en d=0), evitando duplicar la elevación del peralte.
            trackPos(sSeg0, 0, posC0);
            trackPos(sSeg1, 0, posC1);
            y0 = posC0[1] * 2.0;
            y1 = posC1[1] * 2.0;
          }
          px = pos[0] + (posB[0] - pos[0]) * segFrac;
          py = y0 + (y1 - y0) * segFrac + yRel;
          pz = pos[2] + (posB[2] - pos[2]) * segFrac;
        } else if (isStraight) {
          const ds = sPos - midS;
          px = stOx + stTx * ds + stRx * dRow;
          py = stOy + yRel;
          pz = stOz + stTz * ds + stRz * dRow;
        } else {
          trackPos(sPos, dRow, pos);
          let baseTrackY = pos[1];
          if (bankLift) {
            trackPos(sPos, 0, posC0);
            baseTrackY = posC0[1] * 2.0;
          }
          px = pos[0];
          py = baseTrackY + yRel;
          pz = pos[2];
        }
        const ao = 0.82 + (r / rows) * 0.14;
        const slot = Math.floor(hash01(si, r * 31, c) * fanSlots) % fanSlots;
        const flip = hash01(c, si, r * 7) > 0.5;
        const h = 1.56 + hash01(si, c, r) * 0.22;
        const tint = 0.86 + hash01(r, c, si * 5) * 0.16;
        addBillboard(mbFans, px, py, pz, slot, fanSlots, h, flip, tint, ao);
      }
    }
  }

  // 1b. Público de pie tras las vallas en zonas de pelouse / barrera interior
  if (Array.isArray(trk.standingCrowds)) {
    for (let zi = 0; zi < trk.standingCrowds.length; zi++) {
      const sc = trk.standingCrowds[zi];
      if (!sc || !Number.isFinite(sc.s0) || !Number.isFinite(sc.s1)) continue;
      const side = sc.side < 0 ? -1 : 1;
      const rows = Math.max(1, sc.rows || 2);
      const extraD = sc.extraD || 2.8;
      const stepM = sc.stepM || 1.45;
      const len = Math.max(8, sc.s1 - sc.s0);
      const cols = Math.max(6, Math.floor(len / stepM));
      const hasFlat = Number.isFinite(sc.flatGroundY);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (hash01(zi * 113 + r, c, 37) > occupancy * 0.92) continue;
          const sPos = sc.s0 + (c + 0.5) * (len / cols) + (hash01(zi, r, c) - 0.5) * 0.7;
          const railOff = Number.isFinite(sc.baseD) ? sc.baseD : railOffFallback(sPos, side);
          const dOff = side * (railOff + extraD + r * 1.35 + hash01(c, r, zi) * 0.45);
          trackPos(sPos, dOff, pos);
          let py = pos[1];
          if (hasFlat) {
            py = sc.flatGroundY;
          } else if (typeof sampleTerrain === "function") {
            const hit = sampleTerrain(pos[0], pos[2]);
            if (hit && Number.isFinite(hit.y)) py = Math.max(pos[1] - 0.15, hit.y);
          }
          const slot = Math.floor(hash01(zi, r * 29, c) * fanSlots) % fanSlots;
          const flip = hash01(c, zi, r * 11) > 0.5;
          const h = 1.62 + hash01(zi, c, r) * 0.22;
          const tint = 0.85 + hash01(r, c, zi * 7) * 0.18;
          addBillboard(mbFans, pos[0], py, pos[2], slot, fanSlots, h, flip, tint, 0.92);
        }
      }
    }
  }

  // 1c. Público de pie tras la valla exterior de las escapatorias (ej. Les Combes Pelouse)
  if (Array.isArray(trk.escapeIslands)) {
    const catmullPts = (pts, steps) => {
      const out = [];
      for (let i = 0; i < pts.length - 1; i++) {
        const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
        for (let k = 0; k < steps; k++) {
          const u = k / steps, u2 = u * u, u3 = u2 * u;
          out.push([
            0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * u + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * u2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * u3),
            0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * u + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * u2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * u3),
          ]);
        }
      }
      out.push(pts[pts.length - 1]);
      return out;
    };
    for (let ei = 0; ei < trk.escapeIslands.length; ei++) {
      const isl = trk.escapeIslands[ei];
      if (!isl || !Array.isArray(isl.escapeWaypoints) || isl.escapeWaypoints.length < 3) continue;
      const halfRW = (isl.roadWidth ?? 10.5) * 0.5;
      const ePts = catmullPts(isl.escapeWaypoints, 14);
      for (let i = 2; i < ePts.length - 2; i++) {
        const pPrev = ePts[i - 1], pNext = ePts[i + 1];
        const dx = pNext[0] - pPrev[0], dz = pNext[1] - pPrev[1];
        const len = Math.hypot(dx, dz) || 1;
        const enx = dz / len, enz = -dx / len;
        for (let r = 0; r < 2; r++) {
          if (hash01(ei * 71 + r, i, 53) > occupancy * 0.90) continue;
          const dOff = halfRW + 4.5 + r * 1.25 + hash01(i, r, 59) * 0.4;
          const fx = ePts[i][0] + enx * dOff;
          const fz = ePts[i][1] + enz * dOff;
          const hit = typeof sampleTerrain === "function" ? sampleTerrain(fx, fz) : null;
          const hy = typeof hfAt === "function" ? hfAt(fx, fz) : NaN;
          const sy = hit && Number.isFinite(hit.y) ? hit.y : hy;
          const fy = Number.isFinite(hy) && Number.isFinite(sy) ? Math.max(sy, hy - 0.04) : (Number.isFinite(sy) ? sy : 136);
          const slot = Math.floor(hash01(ei, r * 37, i) * fanSlots) % fanSlots;
          const flip = hash01(i, ei, r * 13) > 0.5;
          const h = 1.62 + hash01(ei, i, r) * 0.22;
          const tint = 0.85 + hash01(r, i, ei * 9) * 0.18;
          addBillboard(mbFans, fx, fy, fz, slot, fanSlots, h, flip, tint, 0.92);
        }
      }
    }
  }

  // 1d. Público y personal paseando por explanadas de paddock / fan zones (ej. infield de Speedring)
  if (Array.isArray(trk.paddockCrowds)) {
    for (let pi = 0; pi < trk.paddockCrowds.length; pi++) {
      const pc = trk.paddockCrowds[pi];
      if (!pc || !Number.isFinite(pc.x0) || !Number.isFinite(pc.x1)) continue;
      const count = Math.round((pc.count || 120) * occupancy);
      const py = Number.isFinite(pc.y) ? pc.y : 0;
      const exR = pc.excludeCenterR || 0;
      for (let k = 0; k < count; k++) {
        const px = pc.x0 + hash01(pi, k, 171) * (pc.x1 - pc.x0);
        const pz = pc.z0 + hash01(pi, k, 179) * (pc.z1 - pc.z0);
        if (exR > 0 && Math.abs(px) < exR && Math.abs(pz) < exR) continue;
        const slot = Math.floor(hash01(pi, k, 181) * fanSlots) % fanSlots;
        const flip = hash01(k, pi, 191) > 0.5;
        const h = 1.62 + hash01(pi, k, 193) * 0.20;
        const tint = 0.86 + hash01(k, pi, 197) * 0.16;
        addBillboard(mbFans, px, py, pz, slot, fanSlots, h, flip, tint, 0.94);
      }
    }
  }

  // 2. Comisarios FIA fotorrealistas en cada puesto de pista (slot 3 = mono naranja + bandera)
  if (Array.isArray(trk.marshalPosts)) {
    for (let mi = 0; mi < trk.marshalPosts.length; mi++) {
      const mp = trk.marshalPosts[mi];
      if (!mp || !Number.isFinite(mp.s)) continue;
      const side = mp.side < 0 ? -1 : 1;
      const railOff = Number.isFinite(mp.baseD) ? mp.baseD : railOffFallback(mp.s, side);
      const dOff = side * (railOff + (mp.extraD || 2.8));
      for (const ds of [-0.65, 0.65]) {
        trackPos(mp.s + ds, dOff, pos);
        let py = pos[1];
        if (Number.isFinite(mp.flatGroundY)) {
          py = mp.flatGroundY;
        } else if (typeof sampleTerrain === "function") {
          const hit = sampleTerrain(pos[0], pos[2]);
          if (hit && Number.isFinite(hit.y)) py = Math.max(pos[1] - 0.05, hit.y);
        }
        addBillboard(mbCrew, pos[0], py, pos[2], 3, crewSlots, 1.78, ds > 0, 1.0, 0.96);
      }
    }
  }

  // 3. Mecánicos e ingenieros GT3 fotorrealistas delante de boxes y junto al muro de boxes
  if (trk.pit && Number.isFinite(trk.pit.boxStartS) && Number.isFinite(trk.pit.laneS1)) {
    const pSide = trk.pit.side < 0 ? -1 : 1;
    const outerD = Math.abs(trk.pit.outerD || 28);
    const wallD = Math.abs(trk.pit.wallD || 12);
    const boxCount = trk.pit.boxCount || 12;
    const spacing = trk.pit.boxSpacing || 30;
    const hasFlatPitY = Number.isFinite(trk.pit.flatGroundY);
    for (let bi = 0; bi < boxCount; bi++) {
      const sBox = trk.pit.boxStartS + bi * spacing;
      if (sBox > trk.pit.laneS1 - 6) break;
      for (let m = 0; m < 3; m++) {
        const sMech = sBox + (m - 1) * 2.4;
        const dMech = pSide * (outerD - 1.3 - (m % 2) * 0.7);
        trackPos(sMech, dMech, pos);
        const py = hasFlatPitY ? trk.pit.flatGroundY + 0.02 : pos[1] + 0.02;
        addBillboard(mbCrew, pos[0], py, pos[2], (bi + m) % 3, crewSlots, 1.80, (bi + m) % 2 === 1, 1.0, 0.96);
      }
      // Ingeniero de telemetría junto al muro divisor de boxes (lado pit lane)
      if (bi % 2 === 0) {
        trackPos(sBox + 1.2, pSide * (wallD + 1.25), pos);
        const py = hasFlatPitY ? trk.pit.flatGroundY + 0.02 : pos[1] + 0.02;
        addBillboard(mbCrew, pos[0], py, pos[2], 2, crewSlots, 1.76, bi % 4 === 0, 0.96, 0.96);
      }
    }
  }

  flushFansChunk();
  if (fansSubCount > 0) {
    let bg3F = null;
    R.drawables.push({
      draw(pass, ctxPass) {
        if (!famP.bgl3 || !_photoFansTex) return;
        if (!bg3F) {
          bg3F = G.dev.createBindGroup({
            layout: famP.bgl3,
            entries: [{ binding: 0, resource: _photoFansTex.createView() }],
          });
        }
        pass.setBindGroup(3, bg3F);
        fansSet.draw(pass, ctxPass);
      },
    });
  }

  if (mbCrew.ni > 0) {
    const crewSet = new MeshSet(famP);
    crewSet.add(mbCrew.upload(), 0, 1, 750);
    let bg3C = null;
    R.drawables.push({
      draw(pass, ctxPass) {
        if (!famP.bgl3 || !_photoCrewTex) return;
        if (!bg3C) {
          bg3C = G.dev.createBindGroup({
            layout: famP.bgl3,
            entries: [{ binding: 0, resource: _photoCrewTex.createView() }],
          });
        }
        pass.setBindGroup(3, bg3C);
        crewSet.draw(pass, ctxPass);
      },
    });
  }
}
