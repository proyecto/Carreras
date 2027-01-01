"use strict";
/**
 * car-io.js - Carga declarativa JSON/GLB e hidratación de especificaciones de vehículos.
 * Responsabilidad Única (SRP):
 * - Cargar fichas de coches (.json) y binarios 3D (.glb) de forma isomórfica (Navegador/Node).
 * - Normalizar hubs, dimensiones y banderas de texturizado antes de delegar a CarFactory.
 */
const CarFactoryIO = {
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
      wheelI = null,
      steerV = null,
      steerC = null,
      steerM = null,
      steerI = null;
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
      steerV = spec.model.steerV || null;
      steerC = spec.model.steerC || null;
      steerM = spec.model.steerM || null;
      steerI = spec.model.steerI || null;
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
      dash3d: spec.dash3d || null,
      mirror3d: spec.mirror3d || null,
      leftMirror3d: spec.leftMirror3d || null,
      centerScreen3d: spec.centerScreen3d || null,
      chronoDelta3d: spec.chronoDelta3d || null,
      steerPivot: spec.steerPivot || null,
      steerMeshPattern: spec.steerMeshPattern || null,
      hubs,
      shaderSrc: spec.shaderSrc || "mat_car_default",
      atlasB64,
      textureUrl,
      textureDir: spec.textureDir || "",
      embeddedTextures: !!spec.embeddedTextures,
      textureCount: spec.textureCount || 0,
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
      steerV,
      steerC,
      steerM,
      steerI,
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

    // Los mods AC con textureDir o GLB con texturas embebidas cargan directamente en CAR.build() sin doble descarga
    const isTexturedAcMod = !!(
      (spec.textureDir || spec.embeddedTextures) &&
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
        globalThis.Logger?.warn(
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
        globalThis.Logger?.warn(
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
if (typeof CarFactory !== "undefined") {
  Object.assign(CarFactory, CarFactoryIO);
}
