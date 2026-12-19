"use strict";
// Factoría de vehículos (definición, registro y carga)
const CAR_FACTORY_CFG =
  (typeof window !== "undefined" && window.__CFG_ENGINE_CAR_FACTORY) ||
  (typeof require === "function"
    ? (() => {
        try {
          return require("../../config/engine/car-factory.json");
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
    let steerV = config.steerV || null;
    let steerC = config.steerC || null;
    let steerM = config.steerM || null;
    let steerI = config.steerI || null;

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
      if (!steerV && config.model.steerV) steerV = config.model.steerV;
      if (!steerC && config.model.steerC) steerC = config.model.steerC;
      if (!steerM && config.model.steerM) steerM = config.model.steerM;
      if (!steerI && config.model.steerI) steerI = config.model.steerI;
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
      if (typeof buildTexturedAcCar === "function") {
        const done = await buildTexturedAcCar({
          CAR, target: this, config, id, name, partUrls, bodyV, shaderSrc,
        });
        if (done) return;
      }
      if (typeof buildStandardCar === "function") {
        await buildStandardCar({
          CAR, target: this, id, name, shaderSrc, glbParts, glbUrl, atlasB64, textureUrl, onCustomBuild,
          bodyV, bodyC, bodyM, bodyI, glassV, glassC, glassI, wheelV, wheelC, wheelM, wheelI, steerV, steerC, steerM, steerI,
        });
      }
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
      if (CAR.slotSteer > 0 && CAR.slotSteer !== CAR.slotBody) {
        objPrev(CAR.slotSteer).set(objModel(CAR.slotSteer));
        objModel(CAR.slotSteer).set(body);
      }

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
