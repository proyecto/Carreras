"use strict";
/**
 * UrbanContainmentProps - Sistemas de contención urbana y escenografía de circuito callejero (F1)
 *
 * Incluye:
 * - createVegasUrbanProps: Escenografía urbana completa de Las Vegas Strip F1:
 *   1. Túnel de contención continuo de muro Jersey y valla metálica FIA (Catch Fencing).
 *   2. Muro divisor de boxes (Pit Wall) con paneles de patrocinadores oficiales F1.
 *   3. Escapatorias urbanas de asfalto pintado y barreras Tecpro (rojo/blanco).
 *   4. Pintura monumental en el asfalto: rótulo "LAS VEGAS" y flechas de neón rosa y azul cian.
 *   5. Delegación arquitectónica a LandmarkFactory (Torres Y / Tri-Wing Towers, MSG Sphere, High Roller, Strip Hotels, Paddock F1).
 *   6. Cañón urbano de rascacielos con zonas No-Build Zone verificadas.
 *   7. Farolas de iluminación nocturna F1 cada 35m y puentes peatonales con pantallas LED.
 */

const URBAN_CFG =
  (typeof window !== "undefined" &&
    window.__CFG_ENGINE_PROPS_URBAN_CONTAINMENT) ||
  (typeof require === "function"
    ? (() => {
        try {
          return require("../../config/engine/props/urban-containment.json");
        } catch {
          return {};
        }
      })()
    : {});


const _urbanContainmentBuilders =
  typeof module !== "undefined" && module.exports
    ? {
        perimeter: require("./urban-containment/perimeter.js"),
        pitWall: require("./urban-containment/pit-wall.js"),
        runoffs: require("./urban-containment/runoffs.js"),
        landmarks: require("./urban-containment/landmarks.js"),
        canyon: require("./urban-containment/canyon.js"),
        lighting: require("./urban-containment/lighting.js"),
      }
    : globalThis.UrbanContainmentBuilders;

const UrbanContainmentProps = {
  setColor(m, r, g, b, a = 1.0) {
    if (
      typeof PropUtils !== "undefined" &&
      typeof PropUtils.setColor === "function"
    ) {
      PropUtils.setColor(m, r, g, b, a);
    } else if (m && typeof m.color === "function") {
      m.color(r, g, b, a);
    }
  },

  boxMinMax(m, u0, u1, y0, y1, v0, v1) {
    if (
      typeof PropUtils !== "undefined" &&
      typeof PropUtils.boxMinMax === "function"
    ) {
      PropUtils.boxMinMax(m, u0, u1, y0, y1, v0, v1);
    } else if (m && typeof m.box === "function") {
      const cx = (u0 + u1) * 0.5,
        cy = (y0 + y1) * 0.5,
        cz = (v0 + v1) * 0.5;
      m.box(
        cx,
        cy,
        cz,
        Math.abs(u1 - u0),
        Math.abs(y1 - y0),
        Math.abs(v1 - v0),
      );
    }
  },

  /**
   * ESCENOGRAFÍA URBANA COMPLETA DE LAS VEGAS STRIP F1 (SOLID)
   * Túnel de contención Jersey + Catch Fencing FIA, escapatorias Tecpro, Paddock F1,
   * Torres Tri-Wing, MSG Sphere, High Roller, Strip Hotels, Cañón de Rascacielos y Farolas F1.
   */
  createVegasUrbanProps(ctx, config = {}) {
    const {
      mb,
      md,
      mp,
      S1,
      S2,
      SP,
      TRK,
      hw,
      frame,
      P,
      col,
      sign,
      REG,
      Bx,
      gantry,
      figure,
      sitter,
      stander,
      CROWD,
      mkRng,
    } = ctx;
    if (!mb || !TRK) return;
    const ucCfg = URBAN_CFG.createVegasUrbanProps || {};
    const seed = ucCfg.rngSeed ? ucCfg.rngSeed.value : 777;
    const rnd = typeof mkRng === "function" ? mkRng(seed) : Math.random;
    const PI = Math.PI,
      PI2 = PI * 2;
    const sI = (s) => ((Math.round(s / TRK.ds) % TRK.N) + TRK.N) % TRK.N;
    const locQ = new Float64Array(6);

    const colorFn =
      typeof col === "function"
        ? col
        : (m, r, g, b, a = 1.0) => this.setColor(m, r, g, b, a);
    const bxFn =
      typeof Bx === "function"
        ? Bx
        : (m, u0, u1, y0, y1, v0, v1) =>
            this.boxMinMax(m, u0, u1, y0, y1, v0, v1);

    // Asegurar registro de colisionadores físicos de edificios
    if (!TRK.buildingColliders) TRK.buildingColliders = [];

    // Helper para registrar un OBB (Oriented Bounding Box) en TRK.buildingColliders
    const addBuildingCollider = (cx, cz, halfW, halfD, tx, tz, nx, nz) => {
      const rx = Math.abs(tx * halfW) + Math.abs(nx * halfD);
      const rz = Math.abs(tz * halfW) + Math.abs(nz * halfD);
      TRK.buildingColliders.push({
        cx,
        cz,
        hw: halfW,
        hd: halfD,
        tx,
        tz,
        nx,
        nz,
        minX: cx - rx,
        maxX: cx + rx,
        minZ: cz - rz,
        maxZ: cz + rz,
      });
    };

    // =========================================================================
    // 1. SISTEMA DE VALLADO CONTINUO Y TÚNEL DE CONTENCIÓN EN LÍNEA (Muro Jersey + Catch Fencing)
    // =========================================================================
    const wallStep =
      config.perimeterJerseyWall?.step ||
      (ucCfg.defaultWallStep ? ucCfg.defaultWallStep.value : 4.0);
    const nSegs = Math.round(TRK.L / wallStep);
    const dS = TRK.L / nSegs;

    const getWallD = (s, side) => {
      const u = (((s / TRK.ds) % TRK.N) + TRK.N) % TRK.N;
      const i0 = Math.floor(u),
        f = u - i0,
        i1 = (i0 + 1) % TRK.N;
      const bar = side < 0 ? TRK.barL : TRK.barR;
      const b0 = bar ? bar[i0] : hw + 0.85,
        b1 = bar ? bar[i1] : hw + 0.85;
      return side * (b0 + (b1 - b0) * f);
    };

    const th = ucCfg.jerseyThickness ? ucCfg.jerseyThickness.value : 0.42; // Espesor del muro Jersey hacia el exterior

    const buildState = {
      ctx,
      config,
      mb,
      md,
      mp,
      S1,
      S2,
      SP,
      TRK,
      hw,
      frame,
      P,
      col,
      sign,
      REG,
      Bx,
      gantry,
      figure,
      sitter,
      stander,
      CROWD,
      mkRng,
      rnd,
      PI,
      PI2,
      sI,
      locQ,
      colorFn,
      bxFn,
      addBuildingCollider,
      wallStep,
      nSegs,
      dS,
      getWallD,
      th,
    };
    _urbanContainmentBuilders.perimeter(buildState);
    _urbanContainmentBuilders.pitWall(buildState);
    _urbanContainmentBuilders.runoffs(buildState);
    _urbanContainmentBuilders.landmarks(buildState);
    _urbanContainmentBuilders.canyon(buildState);
    _urbanContainmentBuilders.lighting(buildState);

  },
};

if (typeof window !== "undefined") {
  window.UrbanContainmentProps = UrbanContainmentProps;
}
if (typeof globalThis !== "undefined") {
  globalThis.UrbanContainmentProps = UrbanContainmentProps;
}
if (typeof module !== "undefined" && module.exports) {
  module.exports = { UrbanContainmentProps };
}
