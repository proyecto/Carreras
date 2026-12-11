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

function _loadChromaAtlas(url, cols, cellW, cellH, onReady) {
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
        outH = cellH;
      const out = document.createElement("canvas");
      out.width = outW;
      out.height = outH;
      const octx = out.getContext("2d");
      const colW = Math.floor(srcW / cols);
      for (let c = 0; c < cols; c++) {
        const x0 = c * colW;
        let minX = colW,
          maxX = 0,
          minY = srcH,
          maxY = 0;
        for (let y = 0; y < srcH; y++) {
          const row = y * srcW;
          for (let x = 0; x < colW; x++) {
            if (d[(row + x0 + x) * 4 + 3] > 32) {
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
        const sc = Math.min((cellW - 14) / fw, (cellH - 14) / fh);
        const nw = Math.max(1, Math.round(fw * sc));
        const nh = Math.max(1, Math.round(fh * sc));
        const dx = c * cellW + Math.floor((cellW - nw) / 2);
        const dy = cellH - nh - 2;
        octx.drawImage(tmp, x0 + minX, minY, fw, fh, dx, dy, nw, nh);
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
  const { trk, sampleTerrain, railDistanceAt } = ctx;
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

  if (!_photoCrewTex && !_photoCrewLoading) {
    _photoCrewLoading = true;
    _loadChromaAtlas("models/crowd/pit_crew_atlas.jpg", 4, 256, 512, (t) => {
      _photoCrewTex = t;
    });
  }
  if (!_photoFansTex && !_photoFansLoading) {
    _photoFansLoading = true;
    _loadChromaAtlas("models/crowd/spectators_atlas.jpg", 6, 256, 512, (t) => {
      _photoFansTex = t;
    });
  }

  const hash01 = (a, b, c) => {
    const h = Math.sin(a * 12.9898 + b * 78.233 + c * 37.719) * 43758.5453;
    return h - Math.floor(h);
  };

  // Ocupación dinámica de gradas según modo de sesión:
  // Carrera = llenas (~92%), Clasificación = ~75%, Práctica Libre = 50%
  const mode = (typeof GAME !== "undefined" && GAME.sessionMode) || "race";
  const occupancy = mode === "practice" ? 0.50 : mode === "quali" ? 0.75 : 0.92;
  const seatStep = mode === "practice" ? 1.05 : mode === "quali" ? 0.95 : 0.85;

  const mbFans = new MeshBuilder(1 << 15);
  const mbCrew = new MeshBuilder(2048);
  const pos = new Float64Array(5);

  const addBillboard = (mb, x, y, z, slotIdx, totalSlots, heightM, flipX, tint, ao) => {
    let u0 = slotIdx / totalSlots;
    let u1 = (slotIdx + 1) / totalSlots;
    if (flipX) {
      const tmp = u0;
      u0 = u1;
      u1 = tmp;
    }
    const hw = Math.min(0.46, heightM * 0.25); // Celdas 256x512 (1:2)
    const hh = Math.min(0.96, heightM * 0.5);
    mb.mat(0, 0, 0, 0).color(tint, tint, tint, ao);
    const setRaw = (vi, nx, ny) => {
      const n = vi * 18;
      mb.i16[n + 6] = Math.round(Math.max(-1, Math.min(1, nx)) * 32767);
      mb.i16[n + 7] = Math.round(Math.max(-1, Math.min(1, ny)) * 32767);
      mb.i16[n + 8] = 0;
    };
    const i0 = mb.v(x, y, z, 0, 1, 0, u0, 1);
    const i1 = mb.v(x, y, z, 0, 1, 0, u1, 1);
    const i2 = mb.v(x, y, z, 0, 1, 0, u1, 0);
    const i3 = mb.v(x, y, z, 0, 1, 0, u0, 0);
    setRaw(i0, -hw, 0);
    setRaw(i1, hw, 0);
    setRaw(i2, hw, hh);
    setRaw(i3, -hw, hh);
    mb.tri(i0, i1, i2);
    mb.tri(i0, i2, i3);
  };

  // 1. Espectadores fotorrealistas en todas las gradas (6 modelos × espejo = 12 siluetas)
  const allStands = [];
  if (trk.stand && Number.isFinite(trk.stand.s0) && Number.isFinite(trk.stand.s1)) {
    const baseS = Number.isFinite(trk.startS) ? trk.startS : 0;
    allStands.push({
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
    const dStart = Math.abs(st.d0 || 26) + 1.8;
    const len = Math.max(10, st.s1 - st.s0);
    const rows = 9;
    const cols = Math.max(4, Math.floor((len - 4) / seatStep));
    const yOff = st.yOffset || 0;
    for (let r = 0; r < rows; r++) {
      const dRow = side * (dStart + r * 1.15);
      const yLift = 1.4 + r * 0.56 + yOff;
      const ao = 0.82 + (r / rows) * 0.14;
      for (let c = 0; c < cols; c++) {
        if (hash01(si * 97 + r, c, 11) > occupancy) continue;
        const sPos = st.s0 + 2.5 + c * seatStep + (hash01(si, r, c) - 0.5) * 0.55;
        trackPos(sPos, dRow, pos);
        const slot = Math.floor(hash01(si, r * 31, c) * 6) % 6;
        const flip = hash01(c, si, r * 7) > 0.5;
        const h = 1.56 + hash01(si, c, r) * 0.22;
        const tint = 0.86 + hash01(r, c, si * 5) * 0.16;
        addBillboard(mbFans, pos[0], pos[1] + yLift, pos[2], slot, 6, h, flip, tint, ao);
      }
    }
  }

  // 1b. Público de pie tras las vallas en zonas de pelouse (sin grada: Kemmel, Les Combes, Bruxelles)
  if (Array.isArray(trk.standingCrowds)) {
    for (let zi = 0; zi < trk.standingCrowds.length; zi++) {
      const sc = trk.standingCrowds[zi];
      if (!sc || !Number.isFinite(sc.s0) || !Number.isFinite(sc.s1)) continue;
      const side = sc.side < 0 ? -1 : 1;
      const rows = Math.max(1, sc.rows || 2);
      const extraD = sc.extraD || 2.8;
      const len = Math.max(8, sc.s1 - sc.s0);
      const cols = Math.max(6, Math.floor(len / 1.45));
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (hash01(zi * 113 + r, c, 37) > occupancy * 0.92) continue;
          const sPos = sc.s0 + (c + 0.5) * (len / cols) + (hash01(zi, r, c) - 0.5) * 0.7;
          const railOff = railDistanceAt(sPos, side);
          const dOff = side * (railOff + extraD + r * 1.35 + hash01(c, r, zi) * 0.45);
          trackPos(sPos, dOff, pos);
          const hit = typeof sampleTerrain === "function" ? sampleTerrain(pos[0], pos[2]) : null;
          const py = hit && Number.isFinite(hit.y) ? Math.max(pos[1] - 0.15, hit.y) : pos[1];
          const slot = Math.floor(hash01(zi, r * 29, c) * 6) % 6;
          const flip = hash01(c, zi, r * 11) > 0.5;
          const h = 1.62 + hash01(zi, c, r) * 0.22;
          const tint = 0.85 + hash01(r, c, zi * 7) * 0.18;
          addBillboard(mbFans, pos[0], py, pos[2], slot, 6, h, flip, tint, 0.92);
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
          const dOff = halfRW + 4.3 + r * 1.25 + hash01(i, r, 59) * 0.4;
          const fx = ePts[i][0] + enx * dOff;
          const fz = ePts[i][1] + enz * dOff;
          const hit = typeof sampleTerrain === "function" ? sampleTerrain(fx, fz) : null;
          const fy = hit && Number.isFinite(hit.y) ? hit.y : (typeof hfAt === "function" ? hfAt(fx, fz) : 136);
          const slot = Math.floor(hash01(ei, r * 37, i) * 6) % 6;
          const flip = hash01(i, ei, r * 13) > 0.5;
          const h = 1.62 + hash01(ei, i, r) * 0.22;
          const tint = 0.85 + hash01(r, i, ei * 9) * 0.18;
          addBillboard(mbFans, fx, fy, fz, slot, 6, h, flip, tint, 0.92);
        }
      }
    }
  }

  // 2. Comisarios FIA fotorrealistas en cada puesto de pista (slot 3 = mono naranja + bandera)
  if (Array.isArray(trk.marshalPosts)) {
    for (let mi = 0; mi < trk.marshalPosts.length; mi++) {
      const mp = trk.marshalPosts[mi];
      if (!mp || !Number.isFinite(mp.s)) continue;
      const side = mp.side < 0 ? -1 : 1;
      const railOff = railDistanceAt(mp.s, side);
      const dOff = side * (railOff + (mp.extraD || 2.8));
      for (const ds of [-0.65, 0.65]) {
        trackPos(mp.s + ds, dOff, pos);
        const hit = typeof sampleTerrain === "function" ? sampleTerrain(pos[0], pos[2]) : null;
        const py = hit && Number.isFinite(hit.y) ? Math.max(pos[1] - 0.05, hit.y) : pos[1];
        addBillboard(mbCrew, pos[0], py, pos[2], 3, 4, 1.78, ds > 0, 1.0, 0.96);
      }
    }
  }

  // 3. Mecánicos e ingenieros GT3 fotorrealistas delante de boxes (slots 0, 1, 2)
  if (trk.pit && Number.isFinite(trk.pit.boxStartS) && Number.isFinite(trk.pit.laneS1)) {
    const pSide = trk.pit.side < 0 ? -1 : 1;
    const outerD = Math.abs(trk.pit.outerD || 28);
    const boxCount = trk.pit.boxCount || 12;
    const spacing = trk.pit.boxSpacing || 30;
    for (let bi = 0; bi < boxCount; bi++) {
      const sBox = trk.pit.boxStartS + bi * spacing;
      if (sBox > trk.pit.laneS1 - 8) break;
      for (let m = 0; m < 3; m++) {
        const sMech = sBox + (m - 1) * 2.4;
        const dMech = pSide * (outerD - 1.3 - (m % 2) * 0.7);
        trackPos(sMech, dMech, pos);
        addBillboard(mbCrew, pos[0], pos[1] + 0.02, pos[2], (bi + m) % 3, 4, 1.80, (bi + m) % 2 === 1, 1.0, 0.96);
      }
    }
  }

  const famP =
    R.families.proc_crowd_photo ||
    mkFamily("proc_crowd_photo", { src: "world_crowd_photo", cull: "none" });

  if (mbFans.ni > 0) {
    const fansSet = new MeshSet(famP);
    fansSet.add(mbFans.upload(), 0, 1, 750);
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
    crewSet.add(mbCrew.upload(), 0, 1, 650);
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
