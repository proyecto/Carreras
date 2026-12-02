"use strict";
/**
 * LandmarkFactory - Fábrica centralizada de monumentos y edificios arquitectónicos singulares (SOLID)
 *
 * Encapsula la construcción procedural de grandes estructuras y monumentos urbanos:
 * 1. createMsgSphere: MSG Sphere con orbe monumental, cúpula geodésica, base de hormigón y textura Planet Earth (earthColor).
 * 2. createHighRoller: Noria gigante High Roller (The LINQ) con patas de acero, buje, llanta de 56 radios (nRim = 56) y 28 cabinas esféricas.
 * 3. createTriWingTower: Torres rascacielos con planta en forma de 'Y' (The Venetian/Palazzo, The Mirage, Caesars Tower) a 120º.
 * 4. createEiffelTowerAndBalloon: Réplica monumental de la Torre Eiffel de París (165 m) y Globo Aerostático de neón.
 * 5. createBellagioFountains: Fuentes del Bellagio (lago de 140 m x 65 m, surtidores y chorros de agua iluminados) y tribuna VIP.
 * 6. createVenetianResort: Fachada de The Venetian y Campanario monumental de San Marcos con pináculo dorado.
 * 7. createStripHotels: Rascacielos emblemáticos del Strip (Wynn & Encore, Caesars Palace, The Cosmopolitan con columnas LED).
 * 8. createPaddockBuildingF1: Edificio de boxes oficial de 3 plantas en negro mate con MONUMENTAL LOGO F1 EN LA AZOTEA (f1Red) y grada F1.
 */

const LANDMARK_CFG =
  (typeof window !== "undefined" && window.__CFG_ENGINE_LANDMARK_FACTORY) ||
  (typeof require === "function"
    ? (() => {
        try {
          return require("../../config/engine/landmark-factory.json");
        } catch {
          return {};
        }
      })()
    : {});

const LandmarkFactory = {
  /**
   * Helper para asignar color RGBA
   */
  col(m, r, g, b, a = 1.0) {
    if (m && typeof m.color === "function") m.color(r, g, b, a);
  },

  /**
   * Helper para crear cajas delimitadas por min/max
   */
  Bx(m, u0, u1, y0, y1, v0, v1) {
    if (m && typeof m.box === "function") {
      m.box(
        (u0 + u1) / 2,
        (y0 + y1) / 2,
        (v0 + v1) / 2,
        Math.abs(u1 - u0),
        Math.abs(y1 - y0),
        Math.abs(v1 - v0),
      );
    }
  },

  /**
   * 1. MSG SPHERE (ORBE MONUMENTAL PLANET EARTH)
   */
  createMsgSphere(ctx, config = {}) {
    const { mb, md, S1, S2, TRK } = ctx;
    if (!mb || !md) return;

    const PI = Math.PI,
      PI2 = PI * 2;
    const msCfg = LANDMARK_CFG.createMsgSphere || {};
    const defPos = msCfg.defaultPos
      ? msCfg.defaultPos.value
      : [-750.0, 0.0, -1410.0];
    const spherePos =
      config.pos || (TRK && TRK.spec && TRK.spec.spherePos) || defPos;
    const sphR =
      config.radius ||
      (TRK && TRK.spec && TRK.spec.sphereR) ||
      (msCfg.defaultRadius ? msCfg.defaultRadius.value : 64.0);
    const sphH =
      config.height || (msCfg.defaultHeight ? msCfg.defaultHeight.value : 88.0);
    const sphCX = spherePos[0],
      sphCY = spherePos[1],
      sphCZ = spherePos[2];

    const sphBaseI0 = mb.ni;
    const bCol = msCfg.baseColor ? msCfg.baseColor.value : [0.22, 0.24, 0.26];
    const pCol = msCfg.plinthColor
      ? msCfg.plinthColor.value
      : [0.42, 0.44, 0.46];
    const lMat = msCfg.ledRingMat ? msCfg.ledRingMat.value : [6, 255, 0];
    const lCol = msCfg.ledRingColor
      ? msCfg.ledRingColor.value
      : [0.0, 0.88, 1.0];
    const cSegs = msCfg.cylSegs ? msCfg.cylSegs.value : 48;
    const cS1 = msCfg.cullS1 ? msCfg.cullS1.value : [7, 5000];
    mb.mat(msCfg.baseMat ? msCfg.baseMat.value : 3);
    this.col(mb, bCol[0], bCol[1], bCol[2]);
    mb.cyl(
      sphCX,
      sphCY - 0.5,
      sphCZ,
      sphR + 42.0,
      sphCY + 0.1,
      sphR + 40.0,
      cSegs,
      true,
      false,
    );
    mb.mat(msCfg.plinthMat ? msCfg.plinthMat.value : 2);
    this.col(mb, pCol[0], pCol[1], pCol[2]);
    mb.cyl(
      sphCX,
      sphCY,
      sphCZ,
      sphR + 18.0,
      sphCY + 4.5,
      sphR + 14.0,
      cSegs,
      true,
      false,
    );
    mb.mat(lMat[0], lMat[1], lMat[2]);
    this.col(mb, lCol[0], lCol[1], lCol[2]);
    mb.cyl(
      sphCX,
      sphCY + 4.4,
      sphCZ,
      sphR + 14.1,
      sphCY + 4.8,
      sphR + 13.9,
      cSegs,
      false,
      true,
    );
    if (S1) S1.add(mb, sphBaseI0, cS1[0], cS1[1]);

    const sphI0 = md.ni;
    const gSegs = msCfg.gridSegs ? msCfg.gridSegs.value : [32, 56];
    const nLat = gSegs[0],
      nLon = gSegs[1];
    function earthColor(lat, lon) {
      const latN = lat / (PI * 0.5);
      const n1 =
        Math.sin(lat * 5.0 + Math.sin(lon * 4.0)) * Math.cos(lon * 3.0);
      const n2 = Math.sin(lat * 11.0) * Math.cos(lon * 9.0 + lat * 4.0);
      const isLand = n1 + n2 * 0.5 > 0.15 && latN < 0.88;
      const isCloud =
        Math.sin(lat * 7.0 + lon * 5.0 + n2 * 2.0) +
          Math.cos(lat * 3.0 - lon * 8.0) >
        0.75;
      if (isCloud) return [0.95, 0.98, 1.0];
      if (latN > 0.82) return [0.92, 0.96, 1.0];
      if (isLand) {
        if (Math.abs(latN) < 0.25) return [0.12, 0.58, 0.22];
        if (Math.abs(latN) < 0.55) return [0.22, 0.65, 0.28];
        return [0.65, 0.55, 0.28];
      }
      return [0.03, 0.22, 0.75];
    }

    const vGrid = [];
    for (let j = 0; j <= nLat; j++) {
      const phi = (j / nLat) * (PI * 0.5);
      const y = sphCY + 4.5 + Math.sin(phi) * sphH;
      const rRing = Math.cos(phi) * sphR;
      const row = [];
      for (let k = 0; k <= nLon; k++) {
        const theta = (k / nLon) * PI2;
        const x = sphCX + Math.cos(theta) * rRing;
        const z = sphCZ + Math.sin(theta) * rRing;
        const ec = earthColor(phi, theta);
        md.mat(6, 255, 0);
        this.col(md, ec[0], ec[1], ec[2]);
        row.push(
          md.v(
            x,
            y,
            z,
            Math.cos(theta) * Math.cos(phi),
            Math.sin(phi),
            Math.sin(theta) * Math.cos(phi),
            k / nLon,
            j / nLat,
          ),
        );
      }
      vGrid.push(row);
    }
    for (let j = 0; j < nLat; j++) {
      for (let k = 0; k < nLon; k++) {
        const v0 = vGrid[j][k],
          v1 = vGrid[j][k + 1],
          v2 = vGrid[j + 1][k + 1],
          v3 = vGrid[j + 1][k];
        md.quadI(v0, v3, v2, v1);
      }
    }
    if (S2) S2.add(md, sphI0, 7, 5000);
    return { cx: sphCX, cz: sphCZ, radius: sphR };
  },

  /**
   * 2. THE HIGH ROLLER (NORIA GIGANTE MONUMENTAL DE THE LINQ)
   */
  createHighRoller(ctx, config = {}) {
    const { md, S2, TRK } = ctx;
    if (!md) return;

    const PI2 = Math.PI * 2;
    const hrPos = config.pos ||
      (TRK && TRK.spec && TRK.spec.highRollerPos) || [90.0, 0.0, -900.0];
    const hrCX = hrPos[0],
      hrCY = hrPos[1],
      hrCZ = hrPos[2];
    const hrHubY = hrCY + 88.0,
      hrR = 78.0,
      hrW = 5.6;
    const hrM =
      typeof m4basis === "function"
        ? m4basis(m4(), 0, 0, -1, 0, 1, 0, 1, 0, 0, hrCX, hrCY, hrCZ)
        : new Float32Array(16);
    const hrI0 = md.ni;
    md.push(hrM);

    md.mat(11);
    this.col(md, 0.85, 0.86, 0.9);
    for (const sX of [-1, 1]) {
      for (const sZ of [-1, 1]) {
        const legBaseX = sX * 28.0,
          legBaseZ = sZ * 18.0;
        md.cyl(legBaseX, 0.0, legBaseZ, 1.6, hrHubY, sZ * 3.8, 12, true, true);
      }
    }
    md.mat(2);
    this.col(md, 0.3, 0.32, 0.36);
    md.cyl(0, hrHubY, -hrW * 0.8, 4.2, hrHubY, hrW * 0.8, 4.2, 16, true, true);

    const nRim = 56;
    for (let i = 0; i < nRim; i++) {
      const a0 = (i / nRim) * PI2,
        a1 = ((i + 1) / nRim) * PI2;
      const y0 = hrHubY + Math.sin(a0) * hrR,
        y1 = hrHubY + Math.sin(a1) * hrR;
      const z0 = Math.cos(a0) * hrR,
        z1 = Math.cos(a1) * hrR;
      md.mat(6, 250, 0);
      this.col(md, 0.85, 0.2, 1.0);
      for (const sX of [-hrW * 0.5, hrW * 0.5]) {
        md.cyl(sX, y0, z0, 0.45, sX, y1, z1, 0.45, 6, false, true);
      }
    }

    const nCabins = 28; // 28 Cabinas
    for (let c = 0; c < nCabins; c++) {
      const ang = (c / nCabins) * PI2;
      const cy = hrHubY + Math.sin(ang) * hrR,
        cz = Math.cos(ang) * hrR;
      md.mat(6, 220, 0);
      this.col(md, 1.0, 0.94, 0.82);
      md.cyl(0, cy - 2.4, cz, 3.2, cy + 2.4, 3.2, 12, true, true);
      md.mat(6, 255, 0);
      this.col(md, 0.85, 0.2, 1.0);
      md.cyl(0, cy - 0.2, cz, 3.4, cy + 0.2, 3.4, 12, false, true);
    }
    md.pop();
    if (S2) S2.add(md, hrI0, 7, 5000);
    return { cx: hrCX, cz: hrCZ, radius: hrR };
  },

  /**
   * 3. RASCACIELOS CON PLANTA EN FORMA DE 'Y' (TRI-WING TOWERS)
   */
  createTriWingTower(ctx, config) {
    const { mb, S1, addCollider } = ctx;
    if (!mb) return;

    const {
      cx,
      cy = 0.0,
      cz,
      h,
      wingLen,
      wingWid,
      yaw = 0,
      facadeMat = 2,
      wallColor,
      winColor,
      crownColor,
    } = config;
    const PI2 = Math.PI * 2;
    const twI0 = mb.ni;
    const coreR = wingWid * 0.9;

    // Núcleo central hexagonal de ascensores
    mb.mat(facadeMat, 80, 100);
    this.col(mb, wallColor[0], wallColor[1], wallColor[2]);
    mb.cyl(cx, cy, cz, coreR, cy + h, coreR, 12, true, true);

    // Las tres alas simétricas a 120 grados
    for (let w = 0; w < 3; w++) {
      const ang = yaw + (w * PI2) / 3;
      const c = Math.cos(ang),
        s = Math.sin(ang);
      const nx = -s,
        nz = c;
      const midDist = coreR * 0.5 + wingLen * 0.5;
      const wx = cx + c * midDist,
        wz = cz + s * midDist;

      const mW =
        typeof m4basis === "function"
          ? m4basis(m4(), c, 0, s, 0, 1, 0, nx, 0, nz, wx, cy, wz)
          : new Float32Array(16);
      mb.push(mW);

      mb.mat(facadeMat, 80, 100);
      this.col(mb, wallColor[0], wallColor[1], wallColor[2]);
      this.Bx(
        mb,
        -wingLen * 0.5,
        wingLen * 0.5,
        0,
        h,
        -wingWid * 0.5,
        wingWid * 0.5,
      );

      const nFloors = Math.floor(h / 3.8);
      for (let fl = 2; fl < nFloors - 1; fl += 2) {
        const y0 = fl * 3.8,
          y1 = y0 + 2.1;
        mb.mat(6, 170, 0);
        this.col(mb, winColor[0], winColor[1], winColor[2]);
        this.Bx(
          mb,
          -wingLen * 0.46,
          wingLen * 0.46,
          y0,
          y1,
          -wingWid * 0.52,
          -wingWid * 0.49,
        );
        this.Bx(
          mb,
          -wingLen * 0.46,
          wingLen * 0.46,
          y0,
          y1,
          wingWid * 0.49,
          wingWid * 0.52,
        );
      }

      mb.mat(6, 255, 0);
      this.col(mb, crownColor[0], crownColor[1], crownColor[2]);
      this.Bx(mb, wingLen * 0.48, wingLen * 0.51, 10.0, h, -0.25, 0.25);
      mb.pop();

      if (typeof addCollider === "function") {
        addCollider(wx, wz, wingLen * 0.5, wingWid * 0.5, c, s, nx, nz);
      }
    }

    // Corona iluminada en el ático
    mb.mat(6, 250, 0);
    this.col(mb, crownColor[0], crownColor[1], crownColor[2]);
    mb.cyl(
      cx,
      cy + h,
      cz,
      coreR * 1.05,
      cy + h + 6.0,
      coreR * 0.75,
      12,
      true,
      true,
    );
    if (S1) S1.add(mb, twI0, 7, 4500);
  },

  /**
   * 4. PARIS LAS VEGAS: TORRE EIFFEL (165m) Y GLOBO AEROSTÁTICO
   */
};

// Exportar globalmente
if (typeof window !== "undefined") {
  window.LandmarkFactory = LandmarkFactory;
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { LandmarkFactory };
}
