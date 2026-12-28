"use strict";
/**
 * GrandstandProps - Graderíos, tribunas escalonadas y estadios para público
 *
 * Incluye:
 * - createGrandstand: Grada/tribuna escalonada estándar con asientos, pasillos y marquesina.
 * - createMercedesArenaGrandstand: Gran graderío radial monumental Mercedes-Benz Arena con palcos VIP.
 */

let GRANDSTANDS_CFG = null;
if (typeof fetch === "function") {
  fetch(
    "config/grandstands.json" +
      (typeof window !== "undefined" && window.CACHE_VERSION
        ? "?v=" + window.CACHE_VERSION
        : ""),
  )
    .then((r) => r.json())
    .then((d) => {
      GRANDSTANDS_CFG = d;
    })
    .catch(() => {});
}

const GrandstandProps = {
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
   * 1. GRADA ESCALONADA (Haupttribüne / Grandstand Estándar)
   */
  createGrandstand(ctx, config = {}) {
    const { mb, md, mp, S1, S2, SP, toStraight, sign, CROWD, sitter, stander } =
      ctx;
    if (!mb || !md) return;

    const def = (GRANDSTANDS_CFG && GRANDSTANDS_CFG.standard) || {};
    const u0 = config.s0 ?? (def.s0 ? def.s0.value : -90),
      u1 = config.s1 ?? (def.s1 ? def.s1.value : 135),
      vF = config.d0 ?? (def.d0 ? def.d0.value : -15.5);
    const nRow = config.nRows ?? (def.nRows ? def.nRows.value : 22),
      run = config.run ?? (def.run ? def.run.value : 0.85),
      rise = config.rise ?? (def.rise ? def.rise.value : 0.42),
      yF = config.yF ?? (def.yF ? def.yF.value : 1.25);
    const vB = vF - 1.0 - nRow * run,
      yB = yF + nRow * rise;
    const nSec = config.nSec ?? (def.nSec ? def.nSec.value : 6),
      aisle = config.aisle ?? (def.aisle ? def.aisle.value : 2.4);
    const secW = (u1 - u0 - (nSec + 1) * aisle) / nSec;
    const seatCols =
      config.seatColors ||
      (def.seatColors
        ? def.seatColors.value
        : [
            [0.78, 0.12, 0.12],
            [0.94, 0.94, 0.95],
          ]);
    const seatCfg = (GRANDSTANDS_CFG && GRANDSTANDS_CFG.seat) || {};
    const sH = seatCfg.height ? seatCfg.height.value : 0.38;
    const sF = seatCfg.frontOffset ? seatCfg.frontOffset.value : 0.22;
    const sB = seatCfg.backOffset ? seatCfg.backOffset.value : 0.72;
    const sBY = seatCfg.backTopY ? seatCfg.backTopY.value : 0.82;
    const sBZ = seatCfg.backTopZ ? seatCfg.backTopZ.value : 0.74;
    const matCfg = (GRANDSTANDS_CFG && GRANDSTANDS_CFG.materials) || {};
    const crdCfg = (GRANDSTANDS_CFG && GRANDSTANDS_CFG.crowd) || {};
    const cConc = config.concreteColor || (matCfg.concrete ? matCfg.concrete.value : [0.52, 0.53, 0.54]);
    const cStair = matCfg.stairs
      ? matCfg.stairs.value
      : [0.65, 0.65, 0.66, 0.9];
    const cRail = matCfg.handrail ? matCfg.handrail.value : [0.8, 0.8, 0.82];
    const cWall = config.frontWallColor || config.concreteColor || (matCfg.frontWall ? matCfg.frontWall.value : [0.6, 0.6, 0.62]);
    const crBase = crdCfg.baseOcc ? crdCfg.baseOcc.value : 0.75;
    const crWave = crdCfg.waveOcc ? crdCfg.waveOcc.value : 0.2;
    const crStep = crdCfg.spacing ? crdCfg.spacing.value : 0.55;
    const crStand = crdCfg.standProb ? crdCfg.standProb.value : 0.12;
    const crDist = crdCfg.maxDist ? crdCfg.maxDist.value : 950;
    const crDefCol = crdCfg.defaultColor
      ? crdCfg.defaultColor.value
      : [0.85, 0.2, 0.1];
    const sponsors = crdCfg.sponsors
      ? crdCfg.sponsors.value
      : ["name", "b0", "b5", "b2", "b7", "name"];
    const rnd = typeof config.rng === "function" ? config.rng : Math.random;

    for (let sec = 0; sec < nSec; sec++) {
      const a = u0 + aisle + sec * (secW + aisle),
        c = a + secW;
      const v0 = mb.nv,
        i0 = mb.ni,
        w0 = md.nv,
        k0 = md.ni;

      // Huellas y contrahuellas de hormigón
      for (let r = 0; r < nRow; r++) {
        const v = vF - 1.0 - r * run,
          y = yF + r * rise,
          ao = 1.0 - 0.35 * (r / nRow);
        mb.mat(3);
        this.setColor(mb, cConc[0], cConc[1], cConc[2], ao);
        mb.quad(a, y, v, c, y, v, c, y + rise, v, a, y + rise, v);
        mb.quad(
          a,
          y + rise,
          v,
          c,
          y + rise,
          v,
          c,
          y + rise,
          v - run,
          a,
          y + rise,
          v - run,
        );

        const sTone = seatCols[(sec + r) % seatCols.length];
        md.mat(8);
        this.setColor(md, sTone[0], sTone[1], sTone[2], ao);
        md.quad(
          a,
          y + rise + sH,
          v - sF,
          c,
          y + rise + sH,
          v - sF,
          c,
          y + rise + sH,
          v - sB,
          a,
          y + rise + sH,
          v - sB,
          0,
          0,
          c - a,
          sB - sF,
        );
        md.quad(
          a,
          y + rise + sH,
          v - sB,
          c,
          y + rise + sH,
          v - sB,
          c,
          y + rise + sBY,
          v - sBZ,
          a,
          y + rise + sBY,
          v - sBZ,
          0,
          0,
          c - a,
          sBY - sH,
        );
      }

      // Público en las gradas
      if (
        mp &&
        SP &&
        typeof sitter === "function" &&
        config.withCrowd !== false
      ) {
        const pv0 = mp.nv,
          pi0 = mp.ni;
        const crMargin = crdCfg.marginX ? crdCfg.marginX.value : 0.4;
        const crJitter = crdCfg.standJitter ? crdCfg.standJitter.value : 0.2;
        const crStY = crdCfg.standYOffset ? crdCfg.standYOffset.value : 0.05;
        const crStZ = crdCfg.standZOffset ? crdCfg.standZOffset.value : 0.45;
        const crScale = crdCfg.scale ? crdCfg.scale.value : 0.95;
        for (let r = 0; r < nRow; r++) {
          const v = vF - 1.0 - r * run,
            y = yF + r * rise;
          const occ =
            crBase + crWave * Math.sin(((r + 1) / (nRow + 1)) * Math.PI);
          for (let x = a + crMargin; x < c - crMargin; x += crStep) {
            if (rnd() < occ) {
              const crowdColor =
                CROWD && CROWD.length
                  ? CROWD[Math.floor(rnd() * CROWD.length)]
                  : crDefCol;
              if (rnd() < crStand && typeof stander === "function") {
                stander(
                  x + (rnd() - 0.5) * crJitter,
                  y + rise + crStY,
                  v - crStZ,
                  crowdColor,
                  crScale,
                );
              } else {
                sitter(x, y + rise + sH, v - sB, crScale);
              }
            }
          }
        }
        if (typeof toStraight === "function") toStraight(mp, pv0);
        SP.add(mp, pi0, 1, crDist);
      }

      // Escaleras laterales de acceso
      for (const [x0, x1] of sec === 0
        ? [
            [a - aisle, a],
            [c, c + aisle],
          ]
        : [[c, c + aisle]]) {
        mb.mat(3);
        this.setColor(mb, cStair[0], cStair[1], cStair[2], cStair[3]);
        for (let r = 0; r < nRow; r++) {
          const v = vF - 1.0 - r * run,
            y = yF + r * rise;
          mb.quad(x0, y, v, x1, y, v, x1, y + rise, v, x0, y + rise, v);
          mb.quad(
            x0,
            y + rise,
            v,
            x1,
            y + rise,
            v,
            x1,
            y + rise,
            v - run,
            x0,
            y + rise,
            v - run,
          );
        }
        mb.mat(2, 102, 153);
        this.setColor(mb, cRail[0], cRail[1], cRail[2]);
        const railCfg = (GRANDSTANDS_CFG && GRANDSTANDS_CFG.handrail) || {};
        const rH = railCfg.height ? railCfg.height.value : 0.95;
        const rRad = railCfg.radius ? railCfg.radius.value : 0.035;
        const rSeg = railCfg.segments ? railCfg.segments.value : 5;
        mb.tube(
          [
            [(x0 + x1) / 2, yF + rH, vF - 1.0],
            [(x0 + x1) / 2, yB + rH, vB],
          ],
          rRad,
          rSeg,
        );
      }

      // Murete frontal con rótulo de patrocinio
      const ea = sec === 0 ? u0 : a - aisle / 2,
        ec = sec === nSec - 1 ? u1 : c + aisle / 2;
      mb.mat(3);
      this.setColor(mb, cWall[0], cWall[1], cWall[2]);
      const fwCfg = (GRANDSTANDS_CFG && GRANDSTANDS_CFG.frontWall) || {};
      const fwBaseY = fwCfg.baseY ? fwCfg.baseY.value : -0.5;
      const fwTop = fwCfg.topOffset ? fwCfg.topOffset.value : 0.9;
      const fwBack = fwCfg.backOffset ? fwCfg.backOffset.value : 1.0;
      const fwFront = fwCfg.frontOffset ? fwCfg.frontOffset.value : 0.75;
      this.boxMinMax(
        mb,
        ea,
        ec,
        fwBaseY,
        yF + fwTop,
        vF - fwBack,
        vF - fwFront,
      );
      if (typeof sign === "function") {
        const nm = sponsors[sec % sponsors.length];
        sign(md, ea + 2, 0.25, vF - 0.73, ec - ea - 4, 0, 0, 1.4, nm);
      }

      // Pared trasera (maciza en tribuna estándar; barandilla tubular ligera en grada modular abierta)
      const bwCfg = (GRANDSTANDS_CFG && GRANDSTANDS_CFG.backWall) || {};
      const bwCol = config.backWallColor || config.concreteColor || (bwCfg.color ? bwCfg.color.value : [0.48, 0.48, 0.5]);
      const bwH = bwCfg.height ? bwCfg.height.value : 5.8;
      const bwT = bwCfg.thickness ? bwCfg.thickness.value : 0.3;
      const cStruct = config.structureColor || [0.68, 0.7, 0.74];
      if (config.openBack) {
        mb.mat(2, 110, 140);
        this.setColor(mb, cStruct[0], cStruct[1], cStruct[2]);
        mb.tube([[ea, yB + 1.05, vB], [ec, yB + 1.05, vB]], 0.04, 5);
        mb.tube([[ea, yB + 0.55, vB], [ec, yB + 0.55, vB]], 0.03, 4);
        for (const x of [ea + 0.2, (ea + ec) * 0.5, ec - 0.2]) {
          this.boxMinMax(mb, x - 0.09, x + 0.09, fwBaseY - 1.2, yB + 1.05, vB - 0.1, vB + 0.08);
          this.boxMinMax(mb, x - 0.08, x + 0.08, fwBaseY - 1.2, yF, vF - 0.9, vF - 0.74);
        }
      } else {
        mb.mat(3);
        this.setColor(mb, bwCol[0], bwCol[1], bwCol[2]);
        mb.quad(ec, fwBaseY, vB - bwT, ea, fwBaseY, vB - bwT, ea, yB + bwH, vB - bwT, ec, yB + bwH, vB - bwT);
        mb.quad(ea, yB, vB, ec, yB, vB, ec, yB + bwH, vB, ea, yB + bwH, vB);
      }

      // Marquesina superior (carpa configurable en grada modular o voladizo de acero en estándar)
      const cpCfg = (GRANDSTANDS_CFG && GRANDSTANDS_CFG.canopy) || {};
      const cpMaxD = cpCfg.maxDist ? cpCfg.maxDist.value : 2400;
      if (config.withRoof !== false && config.tentRoof) {
        const yEave = yB + 3.05;
        const yRidge = yB + 4.35;
        const vFront = vF + 0.4;
        const vBack = vB - 0.5;
        const vMid = (vFront + vBack) * 0.5;
        const cRoof = config.roofColor || [0.96, 0.96, 0.97];
        const cFascia = config.fasciaColor || cRoof;
        const cPost = config.structureColor || [0.72, 0.74, 0.78];
        md.mat(9);
        this.setColor(md, cRoof[0], cRoof[1], cRoof[2]);
        md.quad(ec, yRidge, vMid, ea, yRidge, vMid, ea, yEave, vFront, ec, yEave, vFront, 0, 0, ec - ea, vFront - vMid);
        md.quad(ea, yRidge, vMid, ec, yRidge, vMid, ec, yEave, vBack, ea, yEave, vBack, 0, 0, ec - ea, vMid - vBack);
        this.setColor(md, cFascia[0], cFascia[1], cFascia[2]);
        md.quad(ea, yEave - 0.42, vFront, ec, yEave - 0.42, vFront, ec, yEave, vFront, ea, yEave, vFront, 0, 0, ec - ea, 0.42);
        mb.mat(2, 115, 145);
        this.setColor(mb, cPost[0], cPost[1], cPost[2]);
        for (const x of [ea + 0.2, ec - 0.2]) {
          this.boxMinMax(mb, x - 0.08, x + 0.08, yB, yEave, vB - 0.08, vB + 0.08);
          this.boxMinMax(mb, x - 0.08, x + 0.08, yF, yEave, vF - 0.85, vF - 0.69);
        }
      } else if (config.withRoof !== false) {
        const cpBackH = cpCfg.backHeight ? cpCfg.backHeight.value : 6.0;
        const cpFrontH = cpCfg.frontHeight ? cpCfg.frontHeight.value : 3.8;
        const cpInset = cpCfg.frontInset ? cpCfg.frontInset.value : 0.2;
        const cpOver = cpCfg.backOverhang ? cpCfg.backOverhang.value : 0.8;
        const cpRoofC =
          config.roofColor ||
          (cpCfg.roofColor ? cpCfg.roofColor.value : [0.72, 0.74, 0.76]);
        const cpSteelC =
          config.structureColor ||
          (cpCfg.steelColor ? cpCfg.steelColor.value : [0.22, 0.24, 0.26]);
        const yr0 = yB + cpBackH,
          yr1 = yB + cpFrontH,
          vr1 = vF - cpInset;
        md.mat(9);
        this.setColor(md, cpRoofC[0], cpRoofC[1], cpRoofC[2]);
        md.quad(
          ec,
          yr0,
          vB - cpOver,
          ea,
          yr0,
          vB - cpOver,
          ea,
          yr1,
          vr1,
          ec,
          yr1,
          vr1,
          0,
          0,
          ec - ea,
          vr1 - vB + cpOver,
        );

        mb.mat(2, 128, 128);
        this.setColor(mb, cpSteelC[0], cpSteelC[1], cpSteelC[2]);
        for (const x of [ea + 0.4, (ea + ec) / 2, ec - 0.4]) {
          this.boxMinMax(
            mb,
            x - 0.22,
            x + 0.22,
            fwBaseY,
            yr0 - 0.1,
            vB - bwT,
            vB + 0.15,
          );
          const bm = mb.nv;
          this.boxMinMax(mb, x - 0.12, x + 0.12, fwBaseY, 0.0, 0, 1);
          for (let q = bm; q < mb.nv; q++) {
            const t = mb.f32[q * 9 + 2],
              top = mb.f32[q * 9 + 1] > -0.25;
            mb.f32[q * 9 + 2] = vB - bwT + (vr1 - vB) * t;
            mb.f32[q * 9 + 1] =
              yr0 + (yr1 - yr0) * t - (top ? 0.06 : 0.95 - 0.65 * t);
          }
        }
      }

      if (typeof toStraight === "function") {
        toStraight(mb, v0);
        toStraight(md, w0);
      }
      if (S1) S1.add(mb, i0, 7, cpMaxD);
      if (S2) S2.add(md, k0, 7, cpMaxD);
    }
  },

  /**
   * 2. GRADA MONUMENTAL MERCEDES-ARENA (Radial con palcos VIP y cubierta en voladizo)
   */
};

GrandstandProps.loadModels = async function loadModels() {
  const version =
    typeof window !== "undefined" && window.CACHE_VERSION
      ? "?v=" + encodeURIComponent(window.CACHE_VERSION)
      : "";
  const manifestResponse = await fetch("models/stands/manifest.json" + version);
  if (!manifestResponse.ok) {
    throw new Error(
      `No se pudo cargar el catálogo de gradas (${manifestResponse.status})`,
    );
  }
  const manifest = await manifestResponse.json();
  if (!Array.isArray(manifest)) {
    throw new TypeError("El catálogo de gradas debe ser una lista");
  }

  const activeModels = manifest.filter(
    (entry) => entry && entry.active !== false && entry.active !== "no",
  );
  const models = await Promise.all(
    activeModels.map(async (entry) => {
      if (typeof entry.id !== "string" || typeof entry.json !== "string") {
        throw new TypeError("Entrada inválida en models/stands/manifest.json");
      }
      const separator = entry.json.includes("?") ? "&" : "?";
      const response = await fetch(
        entry.json + (version ? separator + version.slice(1) : ""),
      );
      if (!response.ok) {
        throw new Error(
          `No se pudo cargar el modelo de grada ${entry.id} (${response.status})`,
        );
      }
      const model = await response.json();
      if (
        !model ||
        model.id !== entry.id ||
        model.type !== "procedural-grandstand" ||
        (model.generator !== "standard" && model.generator !== "modular") ||
        !model.params ||
        typeof model.params !== "object"
      ) {
        throw new TypeError(`Modelo de grada inválido: ${entry.id}`);
      }
      return model;
    }),
  );
  return models;
};

if (typeof window !== "undefined") {
  window.GrandstandProps = GrandstandProps;
}
if (typeof globalThis !== "undefined") {
  globalThis.GrandstandProps = GrandstandProps;
}
if (typeof module !== "undefined" && module.exports) {
  module.exports = { GrandstandProps };
}
