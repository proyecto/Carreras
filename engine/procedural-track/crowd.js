"use strict";
/*
 * engine/procedural-track/crowd.js
 * Público en gradas, comisarios FIA en puestos de pista y mecánicos en el pit lane
 * renderizados en 1 solo draw call usando el shader `world_crowd` y `personStrip`.
 */

let _procCrowdTex = null;

function _getProceduralCrowdAtlas() {
  if (_procCrowdTex) return _procCrowdTex;
  if (
    typeof personStrip !== "function" ||
    typeof G === "undefined" ||
    !G ||
    !G.dev
  ) {
    return null;
  }
  try {
    const strip = personStrip(8, 1, 77, 64, 128);
    if (!strip || !strip.data || !strip.w || !strip.h) return null;
    const mips = typeof mipCount === "function" ? mipCount(strip.w, strip.h) : 1;
    const tex =
      typeof mkTex === "function"
        ? mkTex(strip.w, strip.h, "rgba8unorm", TU.RT | TU.TB | TU.CD, {
            mipLevelCount: mips,
          })
        : G.dev.createTexture({
            size: [strip.w, strip.h, 1],
            format: "rgba8unorm",
            usage:
              GPUTextureUsage.TEXTURE_BINDING |
              GPUTextureUsage.COPY_DST |
              GPUTextureUsage.RENDER_ATTACHMENT,
          });
    G.dev.queue.writeTexture(
      { texture: tex },
      strip.data,
      { bytesPerRow: strip.w * 4, rowsPerImage: strip.h },
      [strip.w, strip.h, 1],
    );
    if (mips > 1 && typeof genMips === "function") genMips(tex, "rgba8unorm");
    _procCrowdTex = tex;
    return tex;
  } catch (e) {
    globalThis.Logger?.warn("[crowd] Error creando atlas de público:", e);
    return null;
  }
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
    !WGSL["world_crowd"]
  ) {
    return;
  }

  const tex = _getProceduralCrowdAtlas();
  if (!tex) return;

  const hash01 = (a, b, c) => {
    const h = Math.sin(a * 12.9898 + b * 78.233 + c * 37.719) * 43758.5453;
    return h - Math.floor(h);
  };

  const ptCfg =
    typeof window !== "undefined" &&
    window.__CFG_ENGINE_PROCEDURAL_TRACK &&
    window.__CFG_ENGINE_PROCEDURAL_TRACK.proceduralTrack;
  const crowdCfg = (ptCfg && ptCfg.crowd) || {};
  const fanPalette =
    Array.isArray(crowdCfg.fanPalette) && crowdCfg.fanPalette.length
      ? crowdCfg.fanPalette
      : [[0.86, 0.14, 0.14], [0.92, 0.78, 0.08], [0.14, 0.42, 0.85], [0.92, 0.93, 0.95]];
  const teamSuits =
    Array.isArray(crowdCfg.teamSuits) && crowdCfg.teamSuits.length
      ? crowdCfg.teamSuits
      : [[0.85, 0.12, 0.12], [0.78, 0.82, 0.86], [0.12, 0.34, 0.82], [0.92, 0.93, 0.95]];

  const slots = 8;
  const mb = new MeshBuilder(1 << 14);
  const pos = new Float64Array(5);

  // Añade una tarjeta humana orientada a cámara (world_crowd: nrm.x = ancho lateral, nrm.y = altura/2)
  const addPerson = (x, y, z, col, heightM, seedA, seedB, ao = 0.92) => {
    const slot = Math.floor(hash01(seedA, seedB, 1) * slots) % slots;
    const u0 = slot / slots;
    const u1 = (slot + 1) / slots;
    const skin = Math.floor(hash01(seedA, seedB, 2) * 255);
    const hair = Math.floor(hash01(seedA, seedB, 3) * 255);
    const hw = Math.min(0.48, heightM * 0.24);
    const hh = Math.min(0.98, heightM * 0.5);
    mb.mat(0, skin, hair, 0).color(col[0], col[1], col[2], ao);
    const i0 = mb.v(x, y, z, -hw, 0, 0, u0, 1);
    const i1 = mb.v(x, y, z, hw, 0, 0, u1, 1);
    const i2 = mb.v(x, y, z, hw, hh, 0, u1, 0);
    const i3 = mb.v(x, y, z, -hw, hh, 0, u0, 0);
    mb.tri(i0, i1, i2);
    mb.tri(i0, i2, i3);
  };

  // 1. Público en todas las gradas (principal + extras)
  const allStands = [];
  if (trk.stand && Number.isFinite(trk.stand.s0) && Number.isFinite(trk.stand.s1)) {
    const baseS = Number.isFinite(trk.startS) ? trk.startS : 0;
    allStands.push({
      s0: baseS + trk.stand.s0,
      s1: baseS + trk.stand.s1,
      d0: trk.stand.d0 || 26,
      d1: trk.stand.d1 || 46,
      side: trk.stand.side === -1 ? -1 : 1,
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
    const d0 = Math.abs(st.d0 || 26);
    const d1 = Math.abs(st.d1 || d0 + 18);
    const depth = Math.max(8, d1 - d0);
    const span = Math.max(20, st.s1 - st.s0);
    const rows = 6;
    const seatStep = 4.2;
    const cols = Math.floor((span - 8) / seatStep);

    for (let r = 0; r < rows; r++) {
      const frac = (r + 0.45) / rows;
      const dRow = side * (d0 + 2.2 + frac * (depth - 4.0));
      const yLift = 1.65 + r * 1.15;
      const ao = 1.0 - frac * 0.25;
      for (let c = 0; c < cols; c++) {
        if (hash01(si * 97 + r, c, 11) > 0.68) continue;
        const sPos = st.s0 + 4.0 + c * seatStep + (hash01(si, r, c) - 0.5) * 1.4;
        trackPos(sPos, dRow, pos);
        const col = fanPalette[Math.floor(hash01(si, r * 31, c) * fanPalette.length) % fanPalette.length];
        const h = 1.42 + hash01(si, c, r) * 0.22;
        addPerson(pos[0], pos[1] + yLift, pos[2], col, h, si * 100 + r, c, ao);
      }
    }
  }

  // 2. Comisarios FIA en cada puesto de pista (mono naranja fluorescente)
  if (Array.isArray(trk.marshalPosts)) {
    const marshalCol = [0.95, 0.36, 0.04];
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
        addPerson(pos[0], py, pos[2], marshalCol, 1.72, 500 + mi, ds > 0 ? 1 : 2, 0.96);
      }
    }
  }

  // 3. Mecánicos de escuderías delante de boxes en el Pit Lane
  if (trk.pit && Number.isFinite(trk.pit.boxStartS) && Number.isFinite(trk.pit.laneS1)) {
    const pSide = trk.pit.side < 0 ? -1 : 1;
    const outerD = Math.abs(trk.pit.outerD || 28);
    const boxCount = trk.pit.boxCount || 12;
    const spacing = trk.pit.boxSpacing || 30;
    for (let bi = 0; bi < boxCount; bi++) {
      const sBox = trk.pit.boxStartS + bi * spacing;
      if (sBox > trk.pit.laneS1 - 8) break;
      const suit = teamSuits[bi % teamSuits.length];
      for (let m = 0; m < 3; m++) {
        const sMech = sBox + (m - 1) * 2.4;
        const dMech = pSide * (outerD - 1.3 - (m % 2) * 0.7);
        trackPos(sMech, dMech, pos);
        addPerson(pos[0], pos[1] + 0.02, pos[2], suit, 1.74, 900 + bi, m, 0.95);
      }
    }
  }

  if (mb.ni <= 0) return;

  const fam =
    R.families.proc_crowd ||
    mkFamily("proc_crowd", { src: "world_crowd", cull: "none" });
  const crowdSet = new MeshSet(fam);
  crowdSet.add(mb.upload(), 0, 1, 750); // flags = 1 (solo cámara principal, sin sombra extra -> 100 FPS!)
  let bg3 = null;
  R.drawables.push({
    draw(pass, ctxPass) {
      if (!fam.bgl3) return;
      if (!bg3) {
        bg3 = G.dev.createBindGroup({
          layout: fam.bgl3,
          entries: [{ binding: 0, resource: tex.createView() }],
        });
      }
      pass.setBindGroup(3, bg3);
      crowdSet.draw(pass, ctxPass);
    },
  });
}
