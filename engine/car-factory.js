"use strict";
// Factoría de vehículos (definición, registro y carga)
const CAR_FACTORY_CFG =
  (typeof window !== "undefined" && window.__CFG_ENGINE_CAR_FACTORY) ||
  (typeof require === "function"
    ? (() => {
        try {
          return require("../config/engine/car-factory.json");
        } catch {
          return {};
        }
      })()
    : {});
const _cfCfg = CAR_FACTORY_CFG.CarFactory || {};
const CarFactory = {
  /**
   * Decodificador canónico base64 a Uint8Array compatible con Browser (atob) y Node (Buffer).
   */
  _decodeB64(b64) {
    if (!b64) return new Uint8Array(0);
    if (typeof atob === "function") {
      const bin = atob(b64);
      const len = bin.length;
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
      return bytes;
    }
    if (typeof Buffer !== "undefined") {
      return new Uint8Array(Buffer.from(b64, "base64"));
    }
    return new Uint8Array(0);
  },

  /**
   * Decodifica una cadena base64 en Float32Array (para vértices).
   */
  b64ToF32(b64) {
    const bytes = CarFactory._decodeB64(b64);
    return new Float32Array(
      bytes.buffer,
      bytes.byteOffset,
      Math.floor(bytes.byteLength / 4),
    );
  },

  /**
   * Decodifica una cadena base64 en Uint32Array (para índices).
   */
  b64ToU32(b64) {
    const bytes = CarFactory._decodeB64(b64);
    return new Uint32Array(
      bytes.buffer,
      bytes.byteOffset,
      Math.floor(bytes.byteLength / 4),
    );
  },

  /**
   * Decodifica una cadena base64 en Uint16Array (para índices compactos de 16 bits).
   */
  b64ToU16(b64) {
    const bytes = CarFactory._decodeB64(b64);
    return new Uint16Array(
      bytes.buffer,
      bytes.byteOffset,
      Math.floor(bytes.byteLength / 2),
    );
  },

  /**
   * Crea un atlas de texturas GPU con precarga asíncrona y generación de mipmaps.
   * Acepta base64 data URI o URLs de imagen tradicionales.
   */
  createAtlasTexture(
    atlasSource,
    W = _cfCfg.defaultAtlasW ? _cfCfg.defaultAtlasW.value : 2048,
    H = _cfCfg.defaultAtlasH ? _cfCfg.defaultAtlasH.value : 2048,
    defaultColor = _cfCfg.defaultAtlasColor
      ? _cfCfg.defaultAtlasColor.value
      : 40,
  ) {
    if (typeof mkTex !== "function") return null;
    const reqMips = _cfCfg.atlasMipLevels ? _cfCfg.atlasMipLevels.value : 7;
    const mips = Math.max(
      1,
      Math.min(reqMips, 1 + Math.floor(Math.log2(Math.max(1, W, H)))),
    );
    const tex = mkTex(W, H, "rgba8unorm-srgb", TU.RT | TU.TB | TU.CD, {
      mipLevelCount: mips,
    });
    const initData = new Uint8Array(W * H * 4);
    initData.fill(defaultColor);
    if (typeof G !== "undefined" && G.dev && G.dev.queue) {
      G.dev.queue.writeTexture(
        { texture: tex },
        initData,
        { bytesPerRow: W * 4 },
        [W, H],
      );
    }

    if (typeof Image !== "undefined" && atlasSource) {
      const img = new Image();
      if (typeof atlasSource === "string" && !atlasSource.startsWith("data:")) {
        img.crossOrigin = "anonymous";
        const ver =
          typeof window !== "undefined" && window.CACHE_VERSION
            ? window.CACHE_VERSION
            : "racing_mirror_f1_v23";
        img.src =
          atlasSource +
          (atlasSource.includes("?") ? "&" : "?") +
          "v=" +
          encodeURIComponent(ver);
      } else {
        img.src = atlasSource;
      }
      img.onload = () => {
        if (typeof createImageBitmap !== "undefined") {
          createImageBitmap(img)
            .then((bmp) => {
              if (typeof G !== "undefined" && G.dev && G.dev.queue) {
                G.dev.queue.copyExternalImageToTexture(
                  { source: bmp },
                  { texture: tex },
                  [W, H],
                );
              }
              if (typeof genMips === "function")
                genMips(tex, "rgba8unorm-srgb");
            })
            .catch(() => {
              CarFactory._writeImageFallback(img, tex, W, H);
            });
        } else {
          CarFactory._writeImageFallback(img, tex, W, H);
        }
      };
    }
    return tex;
  },

  _writeImageFallback(img, tex, W, H) {
    if (typeof document !== "undefined") {
      const cvs = document.createElement("canvas");
      cvs.width = W;
      cvs.height = H;
      const ctx2d = cvs.getContext("2d");
      ctx2d.drawImage(img, 0, 0);
      const id = ctx2d.getImageData(0, 0, W, H);
      if (typeof G !== "undefined" && G.dev && G.dev.queue) {
        G.dev.queue.writeTexture(
          { texture: tex },
          id.data,
          { bytesPerRow: W * 4 },
          [W, H],
        );
      }
      if (typeof genMips === "function") genMips(tex, "rgba8unorm-srgb");
    }
  },

  /**
   * Genera un objeto de vehículo listo para registrar en CARS.register(car).
   */
  defineCar(config) {
    const {
      id,
      name,
      subtitle,
      specs,
      accent = "#ffffff",
      physics,
      hud,
      wheelbase,
      trackF,
      trackR,
      wheelR = 0.34,
      cockpitCam = null,
      hubs,
      shaderSrc = "mat_car_default",
      atlasB64,
      onCustomBuild = null,
      onCustomPlace = null,
      autoRegister = true,
    } = config;

    const glbParts =
      (Array.isArray(config.glbParts) && config.glbParts.length
        ? config.glbParts
        : null) ||
      (config.model &&
      typeof config.model === "object" &&
      Array.isArray(config.model.glbParts)
        ? config.model.glbParts
        : null) ||
      (Array.isArray(config.models) && config.models.length
        ? config.models
        : null);
    const glbUrl =
      config.glbUrl ||
      (typeof config.model === "string" && config.model.endsWith(".glb")
        ? config.model
        : glbParts && glbParts.length === 1
          ? glbParts[0]
          : null);
    const textureUrl =
      config.textureUrl ||
      (typeof config.texture === "string" && !config.texture.startsWith("data:")
        ? config.texture
        : null);

    let bodyV = config.bodyV || null;
    let bodyC = config.bodyC || null;
    let bodyM = config.bodyM || null;
    let bodyI = config.bodyI || null;
    let glassV = config.glassV || null;
    let glassC = config.glassC || null;
    let glassI = config.glassI || null;
    let wheelV = config.wheelV || null;
    let wheelC = config.wheelC || null;
    let wheelM = config.wheelM || null;
    let wheelI = config.wheelI || null;

    if (config.model && typeof config.model === "object") {
      if (!bodyV && config.model.bodyV) bodyV = config.model.bodyV;
      if (!bodyC && config.model.bodyC) bodyC = config.model.bodyC;
      if (!bodyM && config.model.bodyM) bodyM = config.model.bodyM;
      if (!bodyI && config.model.bodyI) bodyI = config.model.bodyI;
      if (!glassV && config.model.glassV) glassV = config.model.glassV;
      if (!glassC && config.model.glassC) glassC = config.model.glassC;
      if (!glassI && config.model.glassI) glassI = config.model.glassI;
      if (!wheelV && config.model.wheelV) wheelV = config.model.wheelV;
      if (!wheelC && config.model.wheelC) wheelC = config.model.wheelC;
      if (!wheelM && config.model.wheelM) wheelM = config.model.wheelM;
      if (!wheelI && config.model.wheelI) wheelI = config.model.wheelI;
    }

    // Validación básica del contrato
    if (!id || !name || !physics || !hud || !hubs) {
      throw new Error(
        `[CarFactory] Error al definir el coche: campos obligatorios ausentes en ${id || "desconocido"}`,
      );
    }

    const CAR = Object.assign(
      {
        slotBody: 0,
        slotWheel: [0, 0, 0, 0],
        slotSteer: 0,
        steerMat: typeof m4 === "function" ? m4() : new Float32Array(16),
        tris: 0,
        _t: typeof m4 === "function" ? m4() : new Float32Array(16),
        _t2: typeof m4 === "function" ? m4() : new Float32Array(16),
        _t3: typeof m4 === "function" ? m4() : new Float32Array(16),
        set: null,
        glass: null,
        atlasBG: null,
        fam: null,
        _z4: new Float32Array(4),
        inp: new Float64Array(2),
      },
      config,
      {
        id,
        name,
        subtitle: subtitle || name,
        specs: specs || "",
        accent,
        physics,
        hud,
        wheelbase:
          wheelbase !== undefined
            ? wheelbase
            : hubs
              ? Math.abs(hubs[0][0] - hubs[2][0])
              : 2.6,
        trackF:
          trackF !== undefined
            ? trackF
            : hubs
              ? Math.abs(hubs[1][2] - hubs[0][2])
              : 1.7,
        trackR:
          trackR !== undefined
            ? trackR
            : hubs
              ? Math.abs(hubs[3][2] - hubs[2][2])
              : 1.7,
        wheelR:
          wheelR !== undefined
            ? wheelR
            : physics && physics.R
              ? physics.R
              : 0.34,
        cockpitCam,
        hubs,
      },
    );

    CAR.build = async function () {
      const partUrls =
        glbParts && glbParts.length ? glbParts : glbUrl ? [glbUrl] : [];

      // Ruta de alta fidelidad con texturas DDS/PNG por material (mods AC texturizados)
      if (
        partUrls.length > 0 &&
        (config.textureDir || !bodyV) &&
        typeof ACGlbRuntime !== "undefined" &&
        ACGlbRuntime.parseGlbFromUrl &&
        ACGlbRuntime.TexturedMeshSet
      ) {
        try {
          const loadedParts = await Promise.all(
            partUrls.map((u) => ACGlbRuntime.parseGlbFromUrl(u)),
          );
          const hasUriTextures = loadedParts.some(
            (p) =>
              p &&
              p.gltf &&
              Array.isArray(p.gltf.images) &&
              p.gltf.images.some((im) => im && im.uri),
          );
          if (hasUriTextures) {
            const famName = `car_${id.replace(/[^a-zA-Z0-9_]/g, "_")}`;
            const actualShader =
              typeof WGSL !== "undefined" && shaderSrc && WGSL[shaderSrc]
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
            const texDir = config.textureDir || `cars/textures/${id}/`;

            // Precarga concurrente de todas las texturas únicas del vehículo
            const uniqueUrls = new Set();
            for (const part of loadedParts) {
              if (!part || !part.gltf) continue;
              for (const img of part.gltf.images || []) {
                if (img && img.uri) {
                  uniqueUrls.add(img.uri.includes("/") ? img.uri : texDir + img.uri);
                }
              }
            }
            const texMap = new Map();
            await Promise.all(
              Array.from(uniqueUrls).map(async (tUrl) => {
                texMap.set(tUrl, await ACGlbRuntime.loadGpuTexture(tUrl));
              }),
            );

            const bgCache = new Map();
            const fallbackTex = CarFactory.createAtlasTexture(null, 4, 4, 40);
            const getBG = (tUrl) => {
              if (!fam.bgl3) return null;
              const k = tUrl || "__notex__";
              if (bgCache.has(k)) return bgCache.get(k);
              const t = tUrl ? texMap.get(tUrl) || fallbackTex : fallbackTex;
              if (!t) return null;
              const bg = G.dev.createBindGroup({
                layout: fam.bgl3,
                entries: [{ binding: 0, resource: t.createView() }],
              });
              bgCache.set(k, bg);
              return bg;
            };

            const bodyBuckets = new Map();
            const wheelBuckets = new Map();
            const gl = new MeshBuilder(1 << 11);
            let totalTris = 0;

            for (const part of loadedParts) {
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
                  let texUrl = "";
                  if (pbr.baseColorTexture && pbr.baseColorTexture.index !== undefined) {
                    const gTex = texs[pbr.baseColorTexture.index];
                    const gImg = gTex && gTex.source !== undefined ? imgs[gTex.source] : null;
                    if (gImg && gImg.uri) {
                      texUrl = gImg.uri.includes("/") ? gImg.uri : texDir + gImg.uri;
                    }
                  }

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
                    const bMap = info.role === "wheel" ? wheelBuckets : bodyBuckets;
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

            m4ident(CAR._t);
            CAR.place(CAR._t, CAR._z4, CAR._z4);
            CAR.place(CAR._t, CAR._z4, CAR._z4);
            if (this && this !== CAR) {
              this.fam = CAR.fam;
              this.slotBody = CAR.slotBody;
              this.slotWheel = CAR.slotWheel;
              this.set = CAR.set;
              this.glass = CAR.glass;
              this.atlasBG = CAR.atlasBG;
              this.tris = CAR.tris;
            }
            console.log(
              `[${name}] Modelo texturizado inicializado (${uniqueUrls.size} texturas). Triángulos: ${CAR.tris}`,
            );
            return;
          }
        } catch (err) {
          console.warn(`[CarFactory] Fallback a carga sin texturas (${id}):`, err);
        }
      }

      if ((!bodyV || !bodyI) && (glbParts || glbUrl)) {
        try {
          const glbData =
            glbParts && glbParts.length > 1
              ? await CarFactory.loadGLBParts(glbParts)
              : await CarFactory.loadGLB(glbUrl || glbParts[0]);
          if (glbData) {
            bodyV = glbData.bodyV;
            bodyC = glbData.bodyC || null;
            bodyM = glbData.bodyM || null;
            bodyI = glbData.bodyI;
            glassV = glbData.glassV;
            glassC = glbData.glassC || null;
            glassI = glbData.glassI;
            wheelV = glbData.wheelV;
            wheelC = glbData.wheelC || null;
            wheelM = glbData.wheelM || null;
            wheelI = glbData.wheelI;
          }
        } catch (err) {
          console.warn(
            `[CarFactory] Advertencia al cargar GLB (${glbUrl || glbParts}):`,
            err,
          );
        }
      }

      const famName = `car_${id.replace(/[^a-zA-Z0-9_]/g, "_")}`;
      const actualShader =
        typeof WGSL !== "undefined" && shaderSrc && WGSL[shaderSrc]
          ? shaderSrc
          : "mat_car_default";
      const fam = (CAR.fam = mkFamily(famName, {
        src: actualShader,
        cull: "none",
      }));
      CAR.slotBody = objSlot();
      for (let i = 0; i < 4; i++) CAR.slotWheel[i] = objSlot();

      const set = (CAR.set = new MeshSet(fam));
      const glass = (CAR.glass = new GlassSet());

      const estBodyV =
        bodyV && bodyV.length
          ? Math.max(4096, Math.ceil(bodyV.length / 9))
          : 1 << 14;
      const estGlassV =
        glassV && glassV.length
          ? Math.max(1024, Math.ceil(glassV.length / 9))
          : 1 << 11;
      const estWheelV =
        wheelV && wheelV.length
          ? Math.max(2048, Math.ceil(wheelV.length / 9))
          : 1 << 13;
      const mb = new MeshBuilder(estBodyV);
      const gl = new MeshBuilder(estGlassV);
      const w = new MeshBuilder(estWheelV);

      // Subida de carrocería principal
      if (bodyV && bodyI) {
        const bV =
          typeof bodyV === "string" ? CarFactory.b64ToF32(bodyV) : bodyV;
        const bI =
          typeof bodyI === "string" ? CarFactory.b64ToU32(bodyI) : bodyI;
        const nbV = bV.length / 9;
        const hasBC = bodyC && bodyC.length >= nbV * 4;
        const hasBM = bodyM && bodyM.length >= nbV * 3;
        for (let i = 0; i < nbV; i++) {
          const i9 = i * 9;
          if (hasBM) {
            const i3 = i * 3;
            mb.mat(bV[i9 + 8], bodyM[i3], bodyM[i3 + 1], bodyM[i3 + 2]);
          } else {
            mb.mat(bV[i9 + 8]);
          }
          if (hasBC) {
            const i4 = i * 4;
            mb.color(bodyC[i4], bodyC[i4 + 1], bodyC[i4 + 2], bodyC[i4 + 3]);
          }
          mb.v(
            bV[i9],
            bV[i9 + 1],
            bV[i9 + 2],
            bV[i9 + 3],
            bV[i9 + 4],
            bV[i9 + 5],
            bV[i9 + 6],
            bV[i9 + 7],
          );
        }
        for (let i = 0; i < bI.length; i += 3)
          mb.tri(bI[i], bI[i + 1], bI[i + 2]);
      }

      // Subida de cristales (transparencias)
      if (glassV && glassI) {
        const gV =
          typeof glassV === "string" ? CarFactory.b64ToF32(glassV) : glassV;
        const gI =
          typeof glassI === "string" ? CarFactory.b64ToU32(glassI) : glassI;
        const ngV = gV.length / 9;
        const hasGC = glassC && glassC.length >= ngV * 4;
        for (let i = 0; i < ngV; i++) {
          const mat = gV[i * 9 + 8];
          gl.mat(mat === 18 ? 1 : 0); // 1 = lente de faro, 0 = cristal estándar
          if (hasGC) {
            const i4 = i * 4;
            gl.color(
              glassC[i4],
              glassC[i4 + 1],
              glassC[i4 + 2],
              glassC[i4 + 3],
            );
          }
          gl.v(
            gV[i * 9],
            gV[i * 9 + 1],
            gV[i * 9 + 2],
            gV[i * 9 + 3],
            gV[i * 9 + 4],
            gV[i * 9 + 5],
            gV[i * 9 + 6],
            gV[i * 9 + 7],
          );
        }
        for (let i = 0; i < gI.length; i += 3)
          gl.tri(gI[i], gI[i + 1], gI[i + 2]);
      }

      // Subida de rueda estándar
      if (wheelV && wheelI) {
        const wV =
          typeof wheelV === "string" ? CarFactory.b64ToF32(wheelV) : wheelV;
        const wI =
          typeof wheelI === "string" ? CarFactory.b64ToU32(wheelI) : wheelI;
        const nwV = wV.length / 9;
        const hasWC = wheelC && wheelC.length >= nwV * 4;
        const hasWM = wheelM && wheelM.length >= nwV * 3;
        for (let i = 0; i < nwV; i++) {
          const i9 = i * 9;
          if (hasWM) {
            const i3 = i * 3;
            w.mat(wV[i9 + 8], wheelM[i3], wheelM[i3 + 1], wheelM[i3 + 2]);
          } else {
            w.mat(wV[i9 + 8]);
          }
          if (hasWC) {
            const i4 = i * 4;
            w.color(wheelC[i4], wheelC[i4 + 1], wheelC[i4 + 2], wheelC[i4 + 3]);
          }
          w.v(
            wV[i9],
            wV[i9 + 1],
            wV[i9 + 2],
            wV[i9 + 3],
            wV[i9 + 4],
            wV[i9 + 5],
            wV[i9 + 6],
            wV[i9 + 7],
          );
        }
        for (let i = 0; i < wI.length; i += 3)
          w.tri(wI[i], wI[i + 1], wI[i + 2]);
      }

      // Hook para personalizaciones adicionales del modelo
      if (typeof onCustomBuild === "function") {
        onCustomBuild({ CAR, fam, set, glass, mb, gl, w });
      }

      CAR.tris = mb.ni / 3 + gl.ni / 3;
      if (mb.ni > 0) {
        set.add(mb.upload(), CAR.slotBody, 3);
      }

      if (gl.ni > 0) {
        glass.add_(gl.upload(), CAR.slotBody);
        R.transparents.push(glass);
      }

      if (w.ni > 0) {
        const wm = w.upload();
        CAR.tris += 4 * (w.ni / 3);
        for (let i = 0; i < 4; i++) set.add(wm, CAR.slotWheel[i], 3);
      }

      const hasExtAtlas = !!(atlasB64 || textureUrl);
      const tex = hasExtAtlas
        ? CarFactory.createAtlasTexture(atlasB64 || textureUrl)
        : CarFactory.createAtlasTexture(null, 4, 4, 40);
      R.drawables.push({
        draw(pass, ctx) {
          if (ctx.kind === KIND.SHADOW && ctx.cascade === 3) return;
          if (!CAR.atlasBG) {
            if (!fam.bgl3) return;
            CAR.atlasBG = G.dev.createBindGroup({
              layout: fam.bgl3,
              entries: [{ binding: 0, resource: tex.createView() }],
            });
          }
          pass.setBindGroup(3, CAR.atlasBG);
          set.draw(pass, ctx);
        },
      });

      m4ident(CAR._t);
      CAR.place(CAR._t, CAR._z4, CAR._z4);
      CAR.place(CAR._t, CAR._z4, CAR._z4);
      if (this && this !== CAR) {
        this.fam = CAR.fam;
        this.slotBody = CAR.slotBody;
        this.slotWheel = CAR.slotWheel;
        this.set = CAR.set;
        this.glass = CAR.glass;
        this.atlasBG = CAR.atlasBG;
        this.tris = CAR.tris;
      }
      console.log(
        `[${name}] Modelo inicializado con éxito. Triángulos: ${CAR.tris}`,
      );
    };

    /**
     * Cinemática de suspensión, dirección y rotación de ruedas.
     * Implementada en un único paso matricial directo sin allocations intermedias.
     */
    CAR.place = function (body, spin, susp) {
      const steer = CAR.inp[0];
      const t = CAR._t2;
      objPrev(CAR.slotBody).set(objModel(CAR.slotBody));
      objModel(CAR.slotBody).set(body);

      const PI_VAL = typeof PI !== "undefined" ? PI : Math.PI;

      for (let i = 0; i < 4; i++) {
        const sl = CAR.slotWheel[i],
          h = CAR.hubs[i],
          left = (i & 1) === 0;
        objPrev(sl).set(objModel(sl));

        const a = -(i < 2 ? steer : 0) + (left ? PI_VAL : 0);
        const c = Math.cos(a),
          sn = Math.sin(a);
        const g =
          spin && spin[i] !== undefined ? (left ? spin[i] : -spin[i]) : 0;
        const cg = Math.cos(g),
          sg = Math.sin(g);

        t[0] = c * cg;
        t[1] = sg;
        t[2] = -sn * cg;
        t[3] = 0;
        t[4] = -c * sg;
        t[5] = cg;
        t[6] = sn * sg;
        t[7] = 0;
        t[8] = sn;
        t[9] = 0;
        t[10] = c;
        t[11] = 0;
        t[12] = h[0];
        t[13] = h[1] + (susp ? susp[i] : 0);
        t[14] = h[2];
        t[15] = 1;

        m4mul(objModel(sl), body, t);
      }

      if (typeof onCustomPlace === "function") {
        onCustomPlace({ CAR, body, spin, susp });
      }
    };

    if (
      autoRegister &&
      typeof CARS !== "undefined" &&
      typeof CARS.register === "function"
    ) {
      CARS.register(CAR);
    }

    return CAR;
  },

  /**
   * Crea un vehículo a partir de un objeto de especificación declarativa (JSON o plain JS object).
   * Estandariza la carga sin boilerplate.
   */
  createFromSpec(spec) {
    if (!spec || typeof spec !== "object") {
      throw new Error(
        "[CarFactory] createFromSpec requiere un objeto de especificación válido",
      );
    }

    let glbUrl = null;
    let glbParts =
      Array.isArray(spec.models) && spec.models.length ? spec.models : null;
    let bodyV = null,
      bodyC = null,
      bodyM = null,
      bodyI = null,
      glassV = null,
      glassC = null,
      glassI = null,
      wheelV = null,
      wheelC = null,
      wheelM = null,
      wheelI = null;
    if (typeof spec.model === "string") {
      if (spec.model.endsWith(".glb")) glbUrl = spec.model;
    } else if (spec.model && typeof spec.model === "object") {
      glbUrl = spec.model.glbUrl || null;
      if (Array.isArray(spec.model.glbParts)) glbParts = spec.model.glbParts;
      bodyV = spec.model.bodyV || null;
      bodyC = spec.model.bodyC || null;
      bodyM = spec.model.bodyM || null;
      bodyI = spec.model.bodyI || null;
      glassV = spec.model.glassV || null;
      glassC = spec.model.glassC || null;
      glassI = spec.model.glassI || null;
      wheelV = spec.model.wheelV || null;
      wheelC = spec.model.wheelC || null;
      wheelM = spec.model.wheelM || null;
      wheelI = spec.model.wheelI || null;
    }

    let atlasB64 = null;
    let textureUrl = null;
    if (typeof spec.texture === "string") {
      if (spec.texture.startsWith("data:")) atlasB64 = spec.texture;
      else textureUrl = spec.texture;
    } else if (spec.texture && typeof spec.texture === "object") {
      atlasB64 = spec.texture.atlasB64 || null;
      textureUrl = spec.texture.url || spec.texture.atlasUrl || null;
    }

    const hubs = spec.hubs || [
      [1.4, 0.35, -0.85],
      [1.4, 0.35, 0.85],
      [-1.3, 0.35, -0.85],
      [-1.3, 0.35, 0.85],
    ];
    const fl = hubs[0],
      fr = hubs[1],
      rl = hubs[2],
      rr = hubs[3];
    const inferredWheelbase = Math.abs(fl[0] - rl[0]);
    const inferredTrackF = Math.abs(fr[2] - fl[2]);
    const inferredTrackR = Math.abs(rr[2] - rl[2]);

    const config = {
      id: spec.id,
      name: spec.name,
      subtitle: spec.subtitle || spec.name,
      specs: spec.specs || "",
      accent: spec.accent || "#ffffff",
      physics: spec.physics,
      hud: spec.hud || { maxKmh: 300, maxRpm: 8.0, redlineRpm: 7.2 },
      wheelbase:
        spec.wheelbase !== undefined ? spec.wheelbase : inferredWheelbase,
      trackF: spec.trackF !== undefined ? spec.trackF : inferredTrackF,
      trackR: spec.trackR !== undefined ? spec.trackR : inferredTrackR,
      wheelR:
        spec.wheelR !== undefined
          ? spec.wheelR
          : spec.physics && spec.physics.R
            ? spec.physics.R
            : 0.34,
      cockpitCam: spec.cockpitCam || null,
      hubs,
      shaderSrc: spec.shaderSrc || "mat_car_default",
      atlasB64,
      textureUrl,
      glbUrl,
      glbParts,
      sound: spec.sound || null,
      model: spec.model,
      models: spec.models || null,
      texture: spec.texture,
      bodyV,
      bodyC,
      bodyM,
      bodyI,
      glassV,
      glassC,
      glassI,
      wheelV,
      wheelC,
      wheelM,
      wheelI,
      autoRegister: spec.autoRegister !== false,
    };

    return CarFactory.defineCar(config);
  },

  /**
   * Parser nativo WebGPU de binarios GLB para coches.
   * Separa carrocería, transparencias y ruedas según semántica de nodos y materiales.
   */
  parseGLB(buf) {
    return GLBParser.parseGLB(buf);
  },

  async loadGLB(url) {
    if (
      typeof process !== "undefined" &&
      process.versions &&
      process.versions.node
    ) {
      try {
        const nodeFs = require("fs");
        const nodePath = require("path");
        const cleanPath = url.replace(/^[a-zA-Z]+:\/\/[^/]+/, "");
        const filePath = nodePath.isAbsolute(cleanPath)
          ? cleanPath
          : nodePath.resolve(process.cwd(), cleanPath);
        if (nodeFs.existsSync(filePath)) {
          const buf = nodeFs.readFileSync(filePath);
          return CarFactory.parseGLB(
            buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
          );
        }
      } catch (e) {
        // Fallback a fetch
      }
    }
    const version =
      typeof window !== "undefined" && window.CACHE_VERSION
        ? window.CACHE_VERSION
        : "racing_mirror_f1_v23";
    const safeUrl = encodeURI(url);
    const busterUrl =
      safeUrl +
      (safeUrl.includes("?") ? "&" : "?") +
      "v=" +
      encodeURIComponent(version);
    const res = await fetch(busterUrl);
    if (!res.ok)
      throw new Error(
        `[CarFactory] Error al cargar modelo GLB: ${safeUrl} (HTTP ${res.status})`,
      );
    const buf = await res.arrayBuffer();
    return CarFactory.parseGLB(buf);
  },

  async loadGLBParts(urls) {
    if (!Array.isArray(urls) || !urls.length) return null;
    const loaded = await Promise.all(urls.map((u) => CarFactory.loadGLB(u)));
    return GLBParser.mergeParts(loaded);
  },

  /**
   * Carga asíncrona de una especificación JSON de vehículo.
   * Soporta ejecución isomórfica en navegador (fetch) y Node.js (fs).
   */
  async loadFromJSON(url, opts) {
    let spec = null;
    if (
      typeof process !== "undefined" &&
      process.versions &&
      process.versions.node
    ) {
      try {
        const nodeFs = require("fs");
        const nodePath = require("path");
        const cleanPath = url.replace(/^[a-zA-Z]+:\/\/[^/]+/, "");
        const filePath = nodePath.isAbsolute(cleanPath)
          ? cleanPath
          : nodePath.resolve(process.cwd(), cleanPath);
        if (nodeFs.existsSync(filePath)) {
          spec = JSON.parse(nodeFs.readFileSync(filePath, "utf8"));
        }
      } catch (e) {
        // Fallback a fetch
      }
    }
    if (!spec) {
      const version =
        typeof window !== "undefined" && window.CACHE_VERSION
          ? window.CACHE_VERSION
          : "racing_mirror_f1_v23";
      const safeUrl = encodeURI(url);
      const busterUrl =
        safeUrl +
        (safeUrl.includes("?") ? "&" : "?") +
        "v=" +
        encodeURIComponent(version);
      const res = await fetch(busterUrl);
      if (!res.ok)
        throw new Error(
          `[CarFactory] Error al cargar especificación de coche: ${safeUrl} (HTTP ${res.status})`,
        );
      spec = await res.json();
    }

    // Los mods AC con textureDir cargan su GLB + texturas DDS directamente en CAR.build() sin doble descarga
    const isTexturedAcMod = !!(
      spec.textureDir &&
      spec.textureCount > 0 &&
      typeof ACGlbRuntime !== "undefined"
    );

    const partsList =
      (spec.model &&
        typeof spec.model === "object" &&
        Array.isArray(spec.model.glbParts) &&
        spec.model.glbParts) ||
      (Array.isArray(spec.models) && spec.models.length > 1
        ? spec.models
        : null);

    if (!isTexturedAcMod && partsList && partsList.length > 0) {
      try {
        spec.model = await CarFactory.loadGLBParts(partsList);
      } catch (err) {
        console.warn(
          `[CarFactory] Advertencia: No se pudieron precargar las partes GLB:`,
          err,
        );
      }
    } else if (
      !isTexturedAcMod &&
      ((spec.model &&
        typeof spec.model === "string" &&
        spec.model.endsWith(".glb")) ||
        (Array.isArray(spec.models) && spec.models.length === 1))
    ) {
      const rawModelUrl =
        typeof spec.model === "string" && spec.model.endsWith(".glb")
          ? spec.model
          : spec.models[0];
      const glbPath =
        rawModelUrl.startsWith("http") || rawModelUrl.startsWith("/")
          ? rawModelUrl
          : url.includes("://")
            ? new URL(rawModelUrl, url).href
            : rawModelUrl;
      try {
        const glbData = await CarFactory.loadGLB(glbPath);
        spec.model = glbData;
      } catch (err) {
        console.warn(
          `[CarFactory] Advertencia: No se pudo precargar la geometría GLB (${glbPath}):`,
          err,
        );
      }
    }

    if (opts && opts.autoRegister === false) {
      spec.autoRegister = false;
    }

    return CarFactory.createFromSpec(spec);
  },
};

// Funciones globales canónicas para retrocompatibilidad directa con vehículos modulares (DRY)
function b64ToF32(b64) {
  return CarFactory.b64ToF32(b64);
}
function b64ToU32(b64) {
  return CarFactory.b64ToU32(b64);
}
function b64ToU16(b64) {
  return CarFactory.b64ToU16(b64);
}

if (typeof window !== "undefined") {
  window.CarFactory = CarFactory;
  window.b64ToF32 = b64ToF32;
  window.b64ToU32 = b64ToU32;
  window.b64ToU16 = b64ToU16;
}
if (typeof globalThis !== "undefined") {
  globalThis.CarFactory = CarFactory;
  globalThis.b64ToF32 = b64ToF32;
  globalThis.b64ToU32 = b64ToU32;
  globalThis.b64ToU16 = b64ToU16;
}
if (typeof module !== "undefined" && module.exports) {
  module.exports = { CarFactory, b64ToF32, b64ToU32, b64ToU16 };
}
