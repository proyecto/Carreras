"use strict";
/**
 * car-builder-ac.js - Builder WebGPU de vehículos texturizados (mods AC y GLB Sketchfab).
 * Responsabilidad Única (SRP):
 * - Decodificar texturas externas (DDS/PNG) o embebidas (bufferView) a GPUTexture.
 * - Agrupar mallas de carrocería, cristales, ruedas y volante por textura y subirlas a GPU.
 */
/**
 * Decodifica una imagen PNG/JPEG embebida en un bufferView GLB a una textura WebGPU.
 * @param {ArrayBuffer} buf - Buffer binario completo del GLB.
 * @param {number} binOffset - Offset de inicio del chunk BIN dentro de `buf`.
 * @param {object} bv - Descriptor bufferView glTF.
 * @param {string} [mimeType] - Tipo MIME de la imagen (image/jpeg o image/png).
 * @returns {Promise<GPUTexture | null>} Textura GPU o null si falla.
 */
async function _decodeEmbeddedGlbTexture(buf, binOffset, bv, mimeType, isSrgb = true) {
  if (!bv || typeof createImageBitmap !== "function" || typeof Blob === "undefined") return null;
  try {
    const bytes = new Uint8Array(buf, binOffset + (bv.byteOffset || 0), bv.byteLength);
    const bmp = await createImageBitmap(new Blob([bytes], { type: mimeType || "image/jpeg" }));
    const tex = G.dev.createTexture({
      size: [bmp.width, bmp.height, 1],
      format: isSrgb ? "rgba8unorm-srgb" : "rgba8unorm",
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
    });
    G.dev.queue.copyExternalImageToTexture({ source: bmp }, { texture: tex }, [bmp.width, bmp.height]);
    if (typeof bmp.close === "function") bmp.close();
    return tex;
  } catch (err) {
    globalThis.Logger?.warn("[car-builder-ac] Error decodificando textura embebida GLB:", err);
    return null;
  }
}

async function buildTexturedAcCar({ CAR, target, config, id, name, partUrls, bodyV, shaderSrc }) {
  if (
    !(partUrls.length > 0 &&
      (config.textureDir || config.embeddedTextures || !bodyV) &&
      typeof ACGlbRuntime !== "undefined" &&
      ACGlbRuntime.parseGlbFromUrl &&
      ACGlbRuntime.TexturedMeshSet)
  ) {
    return false;
  }
        try {
          const cv = typeof window !== "undefined" && window.CACHE_VERSION ? window.CACHE_VERSION : "";
          const loadedParts = await Promise.all(
            partUrls.map((u) =>
              ACGlbRuntime.parseGlbFromUrl(cv && !u.includes("?") ? `${u}?v=${cv}` : u),
            ),
          );
          const hasUriTextures = loadedParts.some(
            (p) =>
              p &&
              p.gltf &&
              Array.isArray(p.gltf.images) &&
              p.gltf.images.some((im) => im && (im.uri || im.bufferView !== undefined)),
          );
          const hasPbrMaps = loadedParts.some(
            (p) =>
              p &&
              p.gltf &&
              Array.isArray(p.gltf.materials) &&
              p.gltf.materials.some(
                (m) =>
                  m &&
                  ((m.normalTexture && m.normalTexture.index !== undefined) ||
                    (m.pbrMetallicRoughness &&
                      m.pbrMetallicRoughness.metallicRoughnessTexture &&
                      m.pbrMetallicRoughness.metallicRoughnessTexture.index !== undefined)),
              ),
          );
          if (hasUriTextures) {
            const famName = `car_${id.replace(/[^a-zA-Z0-9_]/g, "_")}`;
            const usePbrShader =
              hasPbrMaps &&
              typeof WGSL !== "undefined" &&
              !!WGSL.mat_car_pbr &&
              (!shaderSrc || shaderSrc === "mat_car_default");
            const actualShader = usePbrShader
              ? "mat_car_pbr"
              : typeof WGSL !== "undefined" && shaderSrc && WGSL[shaderSrc]
                ? shaderSrc
                : "mat_car_default";
            const fam = (CAR.fam = mkFamily(famName, {
              src: actualShader,
              cull: "none",
            }));
            CAR.slotBody = objSlot();
            for (let i = 0; i < 4; i++) CAR.slotWheel[i] = objSlot();

            const set = (CAR.set = new ACGlbRuntime.TexturedMeshSet(fam));
            const glass = (CAR.glass = new GlassSet());
            const texDir = config.textureDir || `models/cars/textures/${id}/`;

            // Precarga concurrente de todas las texturas únicas (externas URI o embebidas bufferView)
            const uniqueUrls = new Set();
            const embeddedJobs = [];
            for (let pi = 0; pi < loadedParts.length; pi++) {
              const part = loadedParts[pi];
              if (!part || !part.gltf) continue;
              const imgsP = part.gltf.images || [];
              const bvsP = part.gltf.bufferViews || [];
              const texsP = part.gltf.textures || [];
              const matsP = part.gltf.materials || [];
              // Detectar qué imágenes embebidas son mapas lineales (normal / metallicRoughness) vs color sRGB
              const linearImgIdx = new Set();
              for (const mP of matsP) {
                if (!mP) continue;
                const nt = mP.normalTexture;
                if (nt && nt.index !== undefined && texsP[nt.index] && texsP[nt.index].source !== undefined) {
                  linearImgIdx.add(texsP[nt.index].source);
                }
                const mrt = mP.pbrMetallicRoughness && mP.pbrMetallicRoughness.metallicRoughnessTexture;
                if (mrt && mrt.index !== undefined && texsP[mrt.index] && texsP[mrt.index].source !== undefined) {
                  linearImgIdx.add(texsP[mrt.index].source);
                }
              }
              for (let ii = 0; ii < imgsP.length; ii++) {
                const img = imgsP[ii];
                if (img && img.uri) {
                  uniqueUrls.add(img.uri.includes("/") ? img.uri : texDir + img.uri);
                } else if (img && img.bufferView !== undefined && bvsP[img.bufferView]) {
                  const key = `__bv_${pi}_${ii}`;
                  embeddedJobs.push({
                    key,
                    buf: part.buf,
                    binOffset: part.binOffset,
                    bv: bvsP[img.bufferView],
                    mime: img.mimeType,
                    isSrgb: !linearImgIdx.has(ii),
                  });
                }
              }
            }
            const texMap = new Map();
            await Promise.all([
              ...Array.from(uniqueUrls).map(async (tUrl) => {
                texMap.set(tUrl, await ACGlbRuntime.loadGpuTexture(tUrl));
              }),
              ...embeddedJobs.map(async (job) => {
                const t = await _decodeEmbeddedGlbTexture(job.buf, job.binOffset, job.bv, job.mime, job.isSrgb);
                if (t) texMap.set(job.key, t);
              }),
            ]);

            const bgCache = new Map();
            const fallbackTex = CarFactory.createAtlasTexture(null, 4, 4, 40);
            const flatNrmTex = usePbrShader ? CarFactory.createAtlasTexture(null, 4, 4, 128) : null;
            const neutralMrTex = usePbrShader ? CarFactory.createAtlasTexture(null, 4, 4, 255) : null;
            const getBG = (keyStr) => {
              if (!fam.bgl3) return null;
              const k = keyStr || "__notex__";
              if (bgCache.has(k)) return bgCache.get(k);
              if (usePbrShader) {
                const partsK = k.split("|");
                const tBase = partsK[0] ? texMap.get(partsK[0]) || fallbackTex : fallbackTex;
                const tNrm = partsK[1] ? texMap.get(partsK[1]) || flatNrmTex : flatNrmTex;
                const tMr = partsK[2] ? texMap.get(partsK[2]) || neutralMrTex : neutralMrTex;
                if (!tBase || !tNrm || !tMr) return null;
                const bg = G.dev.createBindGroup({
                  layout: fam.bgl3,
                  entries: [
                    { binding: 0, resource: tBase.createView() },
                    { binding: 1, resource: tNrm.createView() },
                    { binding: 2, resource: tMr.createView() },
                  ],
                });
                bgCache.set(k, bg);
                return bg;
              }
              const t = keyStr ? texMap.get(keyStr) || fallbackTex : fallbackTex;
              if (!t) return null;
              const bg = G.dev.createBindGroup({
                layout: fam.bgl3,
                entries: [{ binding: 0, resource: t.createView() }],
              });
              bgCache.set(k, bg);
              return bg;
            };
            set.defaultBG = getBG("__notex__");

            const bodyBuckets = new Map();
            const wheelBuckets = new Map();
            const gl = new MeshBuilder(1 << 11);
            let totalTris = 0;

            for (let partIdx = 0; partIdx < loadedParts.length; partIdx++) {
              const part = loadedParts[partIdx];
              if (!part || !part.gltf || !part.buf) continue;
              const { gltf, buf, binOffset } = part;
              const bvs = gltf.bufferViews || [];
              const accs = gltf.accessors || [];
              const mats = gltf.materials || [];
              const texs = gltf.textures || [];
              const imgs = gltf.images || [];

              for (const node of gltf.nodes || []) {
                if (node.mesh === undefined) continue;
                const mesh = gltf.meshes[node.mesh];
                if (!mesh || !mesh.primitives) continue;
                const nodeName = node.name || mesh.name || "";

                for (const p of mesh.primitives) {
                  if (!p.attributes || p.attributes.POSITION === undefined) continue;
                  const aPos = accs[p.attributes.POSITION];
                  const aNrm =
                    p.attributes.NORMAL !== undefined ? accs[p.attributes.NORMAL] : null;
                  const aUv =
                    p.attributes.TEXCOORD_0 !== undefined ? accs[p.attributes.TEXCOORD_0] : null;
                  const aIdx = p.indices !== undefined ? accs[p.indices] : null;
                  if (!aPos || !aIdx || !aPos.count || !aIdx.count) continue;

                  const mat = p.material !== undefined ? mats[p.material] : null;
                  const info = GLBParser._classifyPrim(nodeName, mat);
                  const pbr = (mat && mat.pbrMetallicRoughness) || {};
                  const resolveTexKey = (texInfo) => {
                    if (!texInfo || texInfo.index === undefined) return "";
                    const gTex = texs[texInfo.index];
                    const gImg = gTex && gTex.source !== undefined ? imgs[gTex.source] : null;
                    if (gImg && gImg.uri) {
                      return gImg.uri.includes("/") ? gImg.uri : texDir + gImg.uri;
                    }
                    if (gImg && gImg.bufferView !== undefined) {
                      return `__bv_${partIdx}_${gTex.source}`;
                    }
                    return "";
                  };
                  const baseKey = resolveTexKey(pbr.baseColorTexture);
                  const nrmKey = usePbrShader ? resolveTexKey(mat && mat.normalTexture) : "";
                  const mrKey = usePbrShader ? resolveTexKey(pbr.metallicRoughnessTexture) : "";
                  const texUrl = usePbrShader ? `${baseKey}|${nrmKey}|${mrKey}` : baseKey;

                  const bvP = bvs[aPos.bufferView];
                  const pos = new Float32Array(
                    buf,
                    binOffset + (bvP.byteOffset || 0) + (aPos.byteOffset || 0),
                    aPos.count * 3,
                  );
                  const nrm = aNrm
                    ? new Float32Array(
                        buf,
                        binOffset + (bvs[aNrm.bufferView].byteOffset || 0) + (aNrm.byteOffset || 0),
                        aNrm.count * 3,
                      )
                    : null;
                  const uv = aUv
                    ? new Float32Array(
                        buf,
                        binOffset + (bvs[aUv.bufferView].byteOffset || 0) + (aUv.byteOffset || 0),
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

                  if (info.role === "glass") {
                    const base = gl.nv;
                    gl.mat(info.matId === 18 ? 1 : 0);
                    gl.color(info.col[0], info.col[1], info.col[2], info.col[3]);
                    for (let i = 0; i < aPos.count; i++) {
                      const i3 = i * 3;
                      gl.v(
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
                      gl.tri(base + idx[i], base + idx[i + 1], base + idx[i + 2]);
                    }
                  } else {
                    const steerRe = CAR._steerRe || (CAR.steerMeshPattern ? (CAR._steerRe = new RegExp(CAR.steerMeshPattern, "i")) : null);
                    const isSteer = /steer|volante/i.test(nodeName || "") || (steerRe ? steerRe.test(nodeName || "") : false);
                    let isRealWheel = !isSteer && info.role === "wheel";
                    if (isRealWheel && aPos.min && aPos.max) {
                      const wx = aPos.max[0] - aPos.min[0];
                      const wy = aPos.max[1] - aPos.min[1];
                      const wz = aPos.max[2] - aPos.min[2];
                      const wcx = (aPos.max[0] + aPos.min[0]) * 0.5;
                      if (wx > 0.90 || wy > 0.90 || wz > 0.65 || Math.abs(wcx) > 0.35) {
                        isRealWheel = false;
                      }
                    }
                    const isRim = isRealWheel && /rim|llanta/i.test(nodeName || "");
                    const bMap = isSteer
                      ? (CAR._steerBuckets || (CAR._steerBuckets = new Map()))
                      : isRim
                        ? (CAR._rimBuckets || (CAR._rimBuckets = new Map()))
                        : isRealWheel
                          ? wheelBuckets
                          : bodyBuckets;
                    const key = texUrl || "__notex__";
                    let mb = bMap.get(key);
                    if (!mb) {
                      mb = new MeshBuilder(Math.max(256, aPos.count));
                      bMap.set(key, mb);
                    }
                    const base = mb.nv;
                    mb.mat(info.matId, info.roughB, info.metalB, info.coatB);
                    mb.color(info.col[0], info.col[1], info.col[2], info.col[3]);
                    for (let i = 0; i < aPos.count; i++) {
                      const i3 = i * 3;
                      if (isSteer) {
                        const bb = CAR._steerBB || (CAR._steerBB = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]);
                        if (pos[i3] < bb[0]) bb[0] = pos[i3];
                        if (pos[i3 + 1] < bb[1]) bb[1] = pos[i3 + 1];
                        if (pos[i3 + 2] < bb[2]) bb[2] = pos[i3 + 2];
                        if (pos[i3] > bb[3]) bb[3] = pos[i3];
                        if (pos[i3 + 1] > bb[4]) bb[4] = pos[i3 + 1];
                        if (pos[i3 + 2] > bb[5]) bb[5] = pos[i3 + 2];
                      }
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
                      mb.tri(base + idx[i], base + idx[i + 1], base + idx[i + 2]);
                    }
                  }
                }
              }
            }

            for (const [key, mb] of bodyBuckets.entries()) {
              if (mb.ni > 0) {
                totalTris += mb.ni / 3;
                const tUrl = key === "__notex__" ? "" : key;
                set.add(mb.upload(), CAR.slotBody, 3, 1e9, getBG(tUrl), tUrl);
              }
            }
            if (CAR._steerBuckets) {
              if (!CAR.slotSteer || CAR.slotSteer === CAR.slotBody) {
                CAR.slotSteer = objSlot();
              }
              for (const [key, mb] of CAR._steerBuckets.entries()) {
                if (mb.ni > 0) {
                  totalTris += mb.ni / 3;
                  const tUrl = key === "__notex__" ? "" : key;
                  const it = set.add(mb.upload(), CAR.slotSteer, 3, 1e9, getBG(tUrl), tUrl);
                  if (it) it.isSteeringWheel = true;
                }
              }
              if (CAR._steerBB) {
                const bb = CAR._steerBB;
                CAR.steeringWheelPos = [(bb[0] + bb[3]) * 0.5, (bb[1] + bb[4]) * 0.5, (bb[2] + bb[5]) * 0.5];
              }
              delete CAR._steerBuckets;
              delete CAR._steerBB;
            }
            for (const [key, mb] of wheelBuckets.entries()) {
              if (mb.ni > 0) {
                const up = mb.upload();
                totalTris += 4 * (mb.ni / 3);
                const tUrl = key === "__notex__" ? "" : key;
                const bg = getBG(tUrl);
                for (let i = 0; i < 4; i++) {
                  set.add(up, CAR.slotWheel[i], 3, 1e9, bg, tUrl);
                }
              }
            }
            if (CAR._rimBuckets) {
              for (const [key, mb] of CAR._rimBuckets.entries()) {
                if (mb.ni > 0) {
                  const up = mb.upload();
                  totalTris += 4 * (mb.ni / 3);
                  const tUrl = key === "__notex__" ? "" : key;
                  const bg = getBG(tUrl);
                  for (let i = 0; i < 4; i++) {
                    const it = set.add(up, CAR.slotWheel[i], 3, 1e9, bg, tUrl);
                    if (it) it.isRim = true;
                  }
                }
              }
              delete CAR._rimBuckets;
            }
            // Sombra de contacto bajo el coche (id = 2 en shaders/glass.js, 0 draw calls extra)
            {
              const b = gl.nv;
              gl.mat(2);
              gl.color(1, 1, 1, 1);
              gl.v(-2.42, 0.032, -1.24, 0, 1, 0, -1, -1);
              gl.v(2.52, 0.032, -1.24, 0, 1, 0, 1, -1);
              gl.v(2.52, 0.032, 1.24, 0, 1, 0, 1, 1);
              gl.v(-2.42, 0.032, 1.24, 0, 1, 0, -1, 1);
              gl.tri(b, b + 1, b + 2);
              gl.tri(b, b + 2, b + 3);
            }
            if (gl.ni > 0) {
              totalTris += gl.ni / 3;
              glass.add_(gl.upload(), CAR.slotBody);
              R.transparents.push(glass);
            }

            set.items.sort((a, b) => (a.texKey < b.texKey ? -1 : a.texKey > b.texKey ? 1 : 0));
            CAR.tris = Math.round(totalTris);
            R.drawables.push({
              draw(pass, ctx) {
                if (ctx.kind === KIND.SHADOW && ctx.cascade === 3) return;
                set.draw(pass, ctx);
              },
            });

            if (typeof buildCarCockpitScreens3D === "function") {
              buildCarCockpitScreens3D(CAR);
            }

            m4ident(CAR._t);
            CAR.place(CAR._t, CAR._z4, CAR._z4);
            CAR.place(CAR._t, CAR._z4, CAR._z4);
            if (target && target !== CAR) {
              target.fam = CAR.fam;
              target.slotBody = CAR.slotBody;
              target.slotWheel = CAR.slotWheel;
              target.set = CAR.set;
              target.glass = CAR.glass;
              target.atlasBG = CAR.atlasBG;
              target.tris = CAR.tris;
              target._screens3D = CAR._screens3D || null;
              target._makeScreenTex = CAR._makeScreenTex || null;
              if (CAR.steeringWheelPos) target.steeringWheelPos = CAR.steeringWheelPos;
              if (CAR.slotSteer) target.slotSteer = CAR.slotSteer;
            }
            globalThis.Logger?.log(
              `[${name}] Modelo texturizado inicializado (${uniqueUrls.size} texturas). Triángulos: ${CAR.tris}`,
            );
            return true;
          }
        } catch (err) {
          globalThis.Logger?.warn(`[CarFactory] Fallback a carga sin texturas (${id}):`, err);
        }
  return false;
}
