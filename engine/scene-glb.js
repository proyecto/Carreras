"use strict";
/**
 * scene-glb.js - Cargador de escenas 3D GLB y construcción de lotes texturizados de circuito.
 * Responsabilidad Única (SRP):
 * - Descargar y parsear archivos GLB de circuitos junto con sus texturas DDS/PNG/JPG.
 * - Subir mallas GLB al TexturedMeshSet y poblar la rejilla de altura del suelo (groundGrid).
 */

(() => {
  const _dds = (typeof globalThis !== "undefined" && globalThis.ACDdsLoader) || {};
  const getWhiteTexture = (...a) => _dds.getWhiteTexture && _dds.getWhiteTexture(...a);
  const readBinaryUrl = (...a) => _dds.readBinaryUrl && _dds.readBinaryUrl(...a);
  const loadGpuTexture = (...a) => _dds.loadGpuTexture && _dds.loadGpuTexture(...a);
  const registerTrackShaders = (...a) => globalThis.registerTrackShaders && globalThis.registerTrackShaders(...a);
  // -------------------------------------------------------------------------
  // 4. TexturedMeshSet: Drawable con culling por esfera y agrupación por textura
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
    if (
      gltf &&
      typeof GLBParser !== "undefined" &&
      GLBParser.decodeMeshoptGlbAsync
    ) {
      const decoded = await GLBParser.decodeMeshoptGlbAsync(gltf, buf, binOffset);
      return { gltf, buf: decoded.buf, binOffset: decoded.binOffset, binLength: decoded.binLength };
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

    const texDir = trk.textureDir || `models/tracks/textures/${trk.id}/`;
    const loadedParts = await Promise.all(
      trk.models.map((u) =>
        parseGlbFromUrl(u).catch((e) => {
          globalThis.Logger?.warn("[scene-glb] Error cargando parte GLB:", u, e);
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

    // Precarga concurrente con pool controlado (config/engine/scene-glb.json)
    const _sgCfg =
      typeof ConfigLoader !== "undefined"
        ? ConfigLoader.get("__CFG_ENGINE_SCENE_GLB", "../config/engine/scene-glb.json")
        : {};
    const sgV = (k, fb) =>
      typeof ConfigLoader !== "undefined" ? ConfigLoader.val(_sgCfg, "sceneGlb." + k, fb) : fb;
    const texList = Array.from(uniqueTexUrls);
    const texMap = new Map();
    const CONCURRENCY = sgV("textureConcurrency", 24);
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

    const lampClusters = new Map();
    const groundBuilder =
      typeof createGroundGridBuilder === "function"
        ? createGroundGridBuilder(typeof TRK !== "undefined" && TRK ? TRK : trk)
        : null;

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
          let matKind = extras.matKind !== undefined ? extras.matKind : 0;
          if (matKind === 0) {
            const mKey = ((mat && mat.name) || "") + " " + texUrl;
            if (
              /(lamp|lightpole|light_rig|extra_lights|box_lights|lights_emissive|street_proj|farol|bulb|lantern|\blights\b)/i.test(
                mKey,
              ) &&
              !/(startlight|start_light|traffic_light)/i.test(mKey)
            ) {
              matKind = 5;
            } else if (
              /(jumbotron|screendisplay|marshal_light|pit_exit_light)/i.test(
                mKey,
              )
            ) {
              matKind = 4;
            }
          }
          const roughB = Math.round(
            (pbr.roughnessFactor !== undefined ? pbr.roughnessFactor : sgV("defaultRoughness", 0.72)) *
              255,
          );
          const metalB = Math.round(
            (pbr.metallicFactor !== undefined ? pbr.metallicFactor : sgV("defaultMetallic", 0.04)) *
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

          const isLanternMat =
            matKind === 5 &&
            /(ornate|hist|lantern)/i.test(((mat && mat.name) || "") + " " + texUrl);
          for (let i = 0; i < aPos.count; i++) {
            const i3 = i * 3;
            const px = pos[i3],
              py = pos[i3 + 1],
              pz = pos[i3 + 2];
            const ny = nrm ? nrm[i3 + 1] : 1;
            mb.v(
              px,
              py,
              pz,
              nrm ? nrm[i3] : 0,
              ny,
              nrm ? nrm[i3 + 2] : 0,
              uv ? uv[i * 2] : 0,
              uv ? uv[i * 2 + 1] : 0,
            );
            if (matKind === 5 && (ny < -0.45 || isLanternMat)) {
              const lk = `${Math.round(px / 3.0)}_${Math.round(pz / 3.0)}`;
              const prev = lampClusters.get(lk);
              if (!prev || py > prev[1]) {
                lampClusters.set(lk, [px, py, pz, isLanternMat ? 1 : 0]);
              }
            }
          }
          for (let i = 0; i + 2 < idx.length; i += 3) {
            mb.tri(idx[i], idx[i + 1], idx[i + 2]);
          }

          if (
            groundBuilder &&
            groundBuilder.isGround(mat && mat.name, texUrl, isAlpha, matKind)
          ) {
            groundBuilder.addPrimitive(pos, nrm, idx);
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

    // Registrar coordenadas reales de farolas en TRK y montar bombillas 3D en modo noche
    if (lampClusters.size > 0) {
      const lampArr = new Float32Array(lampClusters.size * 3);
      let li = 0;
      const isNight = !!(
        (typeof GAME !== "undefined" && GAME.night) ||
        (typeof window !== "undefined" && window.__nightMode)
      );
      const bulbMb = isNight
        ? new MeshBuilder(Math.min(65536, lampClusters.size * 24))
        : null;
      if (bulbMb) {
        bulbMb.mat(4, 20, 0, 255);
        bulbMb.color(1.0, 0.9, 0.66, 1.0);
      }
      for (const [lx, ly, lz, isLant] of lampClusters.values()) {
        const by = ly - (isLant ? 0.25 : 0.12);
        lampArr[li++] = lx;
        lampArr[li++] = by;
        lampArr[li++] = lz;
        if (bulbMb) {
          bulbMb.box(lx, by, lz, isLant ? 0.28 : 0.42, isLant ? 0.34 : 0.14, isLant ? 0.28 : 0.42);
        }
      }
      if (typeof TRK !== "undefined" && TRK) {
        TRK.nightLamps = lampArr;
      }
      if (bulbMb && bulbMb.ni > 0) {
        const bgBulb = getBG(famOpaque, bgOpaqueCache, "");
        opaqueSet.add(bulbMb.upload(), 0, 1, 900, bgBulb, "__lamp_bulbs__");
      }
    }

    // Ordenar lotes por clave de textura para minimizar cambios de BindGroup por frame
    opaqueSet.items.sort((a, b) =>
      a.texKey < b.texKey ? -1 : a.texKey > b.texKey ? 1 : 0,
    );
    alphaSet.items.sort((a, b) =>
      a.texKey < b.texKey ? -1 : a.texKey > b.texKey ? 1 : 0,
    );

    if (groundBuilder) {
      const gg = groundBuilder.finalize();
      if (typeof TRK !== "undefined" && TRK) TRK.groundGrid = gg;
      trk.groundGrid = gg;
    }

    if (opaqueSet.items.length > 0) R.drawables.push(opaqueSet);
    if (alphaSet.items.length > 0) R.drawables.push(alphaSet);
  }


  if (typeof globalThis !== "undefined") {
        globalThis.loadTrackGlbScene = loadTrackGlbScene;
    globalThis.ACGlbRuntime = {
      loadGpuTexture,
      parseGlbFromUrl,
      getWhiteTexture,
      TexturedMeshSet: globalThis.TexturedMeshSet,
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
