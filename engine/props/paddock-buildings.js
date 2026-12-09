"use strict";
// Edificios de boxes, camiones y carpas del paddock
const _PaddockBuildings = {
  createPitBuilding(ctx, config = {}) {
    const { mb, md, S1, S2, toStraight, TRK } = ctx;
    if (!mb || !md) return;

    const pit = TRK && TRK.pit ? TRK.pit : {};
    const u0 = config.s0 ?? pit.bldS0 ?? -75;
    const u1 = config.s1 ?? pit.bldS1 ?? 95;
    const vF = config.d0 ?? pit.bldD0 ?? 22.8;
    const vB = config.d1 ?? pit.bldD1 ?? 38.0;
    const nBay = config.nBays ?? 33;
    const bw = (u1 - u0) / nBay;
    const hG = config.hGarage ?? 4.2,
      hS = config.hFirstFloor ?? 5.2,
      hT = config.hTotal ?? 9.8;
    const v0 = mb.nv,
      i0 = mb.ni,
      w0 = md.nv,
      k0 = md.ni;
    const rnd = typeof config.rng === "function" ? config.rng : Math.random;

    for (let b = 0; b < nBay; b++) {
      const a = u0 + b * bw,
        c = a + bw,
        closed = rnd() < 0.25;

      const pbCfg = (
        (typeof window !== "undefined" && window.__CFG_PADDOCK) ||
        PADDOCK_CFG
      ).pitBuilding;
      const colC = pbCfg.columnColor.value;
      const colD = pbCfg.columnDims.value;
      mb.mat(3);
      this.setColor(mb, colC[0], colC[1], colC[2]);
      this.boxMinMax(
        mb,
        a - colD[0],
        a + colD[0],
        colD[1],
        hG,
        vF + colD[2],
        vF + colD[3],
      );
      if (b === nBay - 1)
        this.boxMinMax(
          mb,
          c - colD[0],
          c + colD[0],
          colD[1],
          hG,
          vF + colD[2],
          vF + colD[3],
        );

      const tCols = pbCfg.teamColors.value;
      const teamCol = tCols[b % tCols.length];
      const fDepth = pbCfg.fasciaDepth.value;
      mb.mat(pbCfg.fasciaMat.value);
      this.setColor(mb, teamCol[0], teamCol[1], teamCol[2]);
      this.boxMinMax(mb, a, c, hG, hS, vF + fDepth[0], vF + fDepth[1]);

      const dp = pbCfg.bayDepth.value;
      const bMarg = pbCfg.bayWallMargin.value;
      const x0 = a + bMarg,
        x1 = c - bMarg;
      const intC = pbCfg.interiorColor.value;
      mb.mat(pbCfg.interiorMat.value);
      this.setColor(mb, intC[0], intC[1], intC[2], intC[3]);
      mb.quad(x0, 0.02, vF + dp, x1, 0.02, vF + dp, x1, 0.02, vF, x0, 0.02, vF);
      mb.quad(x1, 0, vF + dp, x0, 0, vF + dp, x0, hG, vF + dp, x1, hG, vF + dp);
      mb.quad(x0, 0, vF + dp, x0, 0, vF, x0, hG, vF, x0, hG, vF + dp);
      mb.quad(x1, 0, vF, x1, 0, vF + dp, x1, hG, vF + dp, x1, hG, vF);

      if (!closed) {
        const cabM = pbCfg.cabinetMat.value;
        const cabS = pbCfg.cabinetColorScale.value;
        const cabB = pbCfg.cabinetBox.value;
        const tsC = pbCfg.tireStackColor.value;
        const tsCyl = pbCfg.tireStackCyl.value;
        mb.mat(cabM[0], cabM[1], cabM[2]);
        this.setColor(
          mb,
          teamCol[0] * cabS,
          teamCol[1] * cabS,
          teamCol[2] * cabS,
        );
        this.boxMinMax(
          mb,
          x0 + cabB[0],
          x0 + cabB[1],
          cabB[2],
          cabB[3],
          vF + dp - cabB[4],
          vF + dp - cabB[5],
        );
        mb.mat(pbCfg.tireStackMat.value);
        this.setColor(mb, tsC[0], tsC[1], tsC[2]);
        mb.cyl(
          x1 - tsCyl[0],
          0,
          vF + tsCyl[1],
          tsCyl[2],
          tsCyl[3],
          tsCyl[2],
          tsCyl[4],
          false,
          true,
        );
      } else {
        const shC = pbCfg.shutterColor.value;
        const shO = pbCfg.shutterOffset.value;
        mb.mat(pbCfg.shutterMat.value);
        this.setColor(mb, shC[0], shC[1], shC[2]);
        mb.quad(
          x1,
          0,
          vF + shO,
          x0,
          0,
          vF + shO,
          x0,
          hG,
          vF + shO,
          x1,
          hG,
          vF + shO,
        );
      }
    }

    // Planta superior y barandillas acristaladas
    const pbCfg = (
      (typeof window !== "undefined" && window.__CFG_PADDOCK) ||
      PADDOCK_CFG
    ).pitBuilding;
    const pbSlabC = pbCfg.slabColor.value;
    const pbSlabT = pbCfg.slabThickness.value;
    const pbTerIn = pbCfg.terraceInset.value;
    const pbRailIn = pbCfg.railGlassInset.value;
    const pbRailTop = pbCfg.railTopOffset.value;
    const pbFacOff = pbCfg.facadeOffset.value;
    mb.mat(3);
    this.setColor(mb, pbSlabC[0], pbSlabC[1], pbSlabC[2]);
    this.boxMinMax(mb, u0, u1, hS, hS + pbSlabT, vF - pbTerIn, vB);
    mb.mat(5);
    this.setColor(mb, 1, 1, 1);
    mb.quad(
      u1,
      hS + pbSlabT,
      vF - pbRailIn,
      u0,
      hS + pbSlabT,
      vF - pbRailIn,
      u0,
      hS + pbRailTop,
      vF - pbRailIn,
      u1,
      hS + pbRailTop,
      vF - pbRailIn,
    );
    mb.quad(
      u1,
      hS + pbSlabT,
      vF + pbFacOff,
      u0,
      hS + pbSlabT,
      vF + pbFacOff,
      u0,
      hT,
      vF + pbFacOff,
      u1,
      hT,
      vF + pbFacOff,
    );

    // Torre de Control (Rennleitung)
    const ctCfg = (
      (typeof window !== "undefined" && window.__CFG_PADDOCK) ||
      PADDOCK_CFG
    ).controlTower;
    const tu0 = u0 + ctCfg.u0Offset.value,
      tu1 = u0 + ctCfg.u1Offset.value,
      tv0 = vF + ctCfg.v0Offset.value,
      tv1 = vF + ctCfg.v1Offset.value;
    const ctCol = ctCfg.color.value,
      ctH = ctCfg.height.value,
      antC = ctCfg.antennaColor.value,
      antH = ctCfg.antennaHeight.value;
    mb.mat(3);
    this.setColor(mb, ctCol[0], ctCol[1], ctCol[2]);
    this.boxMinMax(mb, tu0, tu1, 0, ctH, tv0, tv1);
    mb.mat(5);
    this.setColor(mb, 1, 1, 1);
    mb.quad(
      tu1 + 1.2,
      14.5,
      tv0 - 1.2,
      tu0 - 1.2,
      14.5,
      tv0 - 1.2,
      tu0 - 1.2,
      18.0,
      tv0 - 1.2,
      tu1 + 1.2,
      18.0,
      tv0 - 1.2,
    );
    mb.mat(1, 0, 0, 80);
    this.setColor(mb, antC[0], antC[1], antC[2]);
    mb.cyl(
      (tu0 + tu1) * 0.5,
      ctH,
      (tv0 + tv1) * 0.5,
      0.12,
      antH,
      0.04,
      6,
      false,
      true,
    );

    if (typeof toStraight === "function") {
      toStraight(mb, v0);
      toStraight(md, w0);
    }
    if (S1) S1.add(mb, i0, 7, 2600);
    if (S2) S2.add(md, k0, 7, 1200);
  },

  /**
   * 3. CAMIÓN TRANSPORTER DE PADDOCK
   */
  createPaddockTruck(ctx, config = {}) {
    const { mb } = ctx;
    if (!mb) return;

    const c = config.color || [0.08, 0.32, 0.75];
    const mt = typeof m4 === "function" ? m4() : new Float32Array(16);
    const rotX =
      typeof m4rotX === "function"
        ? m4rotX(m4(), Math.PI * 0.5)
        : new Float32Array(16);

    const trkCfg = (PADDOCK_CFG && PADDOCK_CFG.truck) || {};
    const tb = trkCfg.trailerBox
      ? trkCfg.trailerBox.value
      : [-6.5, 3.2, 1.25, 4.0, -1.25, 1.25];
    const cb = trkCfg.cabBox
      ? trkCfg.cabBox.value
      : [3.6, 5.9, 0.9, 3.3, -1.2, 1.2];
    const chb = trkCfg.chassisBox
      ? trkCfg.chassisBox.value
      : [-6.3, 5.6, 0.75, 1.25, -1.1, 1.1];
    const cabC = trkCfg.cabColor ? trkCfg.cabColor.value : [0.88, 0.88, 0.88];
    const chsC = trkCfg.chassisColor
      ? trkCfg.chassisColor.value
      : [0.08, 0.08, 0.09];
    const tireC = trkCfg.tireColor
      ? trkCfg.tireColor.value
      : [0.02, 0.02, 0.02];
    const wXs = trkCfg.wheelX ? trkCfg.wheelX.value : [-5.4, -4.2, 2.2, 4.9];
    const wZs = trkCfg.wheelZ ? trkCfg.wheelZ.value : [-1.22, 0.92];
    const wR = trkCfg.wheelRadius ? trkCfg.wheelRadius.value : 0.5;
    const wW = trkCfg.wheelWidth ? trkCfg.wheelWidth.value : 0.3;

    const bMat = trkCfg.bodyMat ? trkCfg.bodyMat.value : [2, 89, 51];
    mb.mat(bMat[0], bMat[1], bMat[2]);
    this.setColor(mb, c[0], c[1], c[2]);
    this.boxMinMax(mb, tb[0], tb[1], tb[2], tb[3], tb[4], tb[5]);

    this.setColor(mb, cabC[0], cabC[1], cabC[2]);
    this.boxMinMax(mb, cb[0], cb[1], cb[2], cb[3], cb[4], cb[5]);

    const ws = trkCfg.windshield
      ? trkCfg.windshield.value
      : [5.92, 2.0, 3.1, 1.1];
    const wsC = trkCfg.windshieldColor
      ? trkCfg.windshieldColor.value
      : [1, 1, 1];
    mb.mat(5);
    this.setColor(mb, wsC[0], wsC[1], wsC[2]);
    mb.quad(
      ws[0],
      ws[1],
      ws[3],
      ws[0],
      ws[1],
      -ws[3],
      ws[0],
      ws[2],
      -ws[3],
      ws[0],
      ws[2],
      ws[3],
      0.2,
      0.2,
      1.5,
      1.2,
    );

    const chsMat = trkCfg.chassisMat ? trkCfg.chassisMat.value : [2, 153, 76];
    mb.mat(chsMat[0], chsMat[1], chsMat[2]);
    this.setColor(mb, chsC[0], chsC[1], chsC[2]);
    this.boxMinMax(mb, chb[0], chb[1], chb[2], chb[3], chb[4], chb[5]);

    const wSegs = trkCfg.wheelSegs ? trkCfg.wheelSegs.value : 12;
    mb.mat(4);
    this.setColor(mb, tireC[0], tireC[1], tireC[2]);
    for (const x of wXs) {
      for (const z of wZs) {
        if (typeof m4mul === "function" && typeof m4translate === "function") {
          mb.push(m4mul(m4(), m4translate(mt, x, wR, z), rotX));
          mb.cyl(0, 0, 0, wR, wW, wR, wSegs, true, true);
          mb.pop();
        }
      }
    }
  },

  /**
   * 4. CARPA DE HOSPITALIDAD DE PADDOCK
   */
  createPaddockTent(ctx, config = {}) {
    const { mb } = ctx;
    if (!mb) return;

    const c = config.color || [0.95, 0.95, 0.95];
    mb.mat(10);
    this.setColor(mb, c[0], c[1], c[2]);
    const tCfg = (PADDOCK_CFG && PADDOCK_CFG.tent) || {};
    const tHS = tCfg.halfSize ? tCfg.halfSize.value : 3.5;
    const tEH = tCfg.eaveHeight ? tCfg.eaveHeight.value : 2.5;
    const tPH = tCfg.peakHeight ? tCfg.peakHeight.value : 4.0;
    mb.quad(-tHS, tEH, tHS, tHS, tEH, tHS, 0, tPH, 0, 0, tPH, 0);
    mb.quad(tHS, tEH, tHS, tHS, tEH, -tHS, 0, tPH, 0, 0, tPH, 0);
    mb.quad(tHS, tEH, -tHS, -tHS, tEH, -tHS, 0, tPH, 0, 0, tPH, 0);
    mb.quad(-tHS, tEH, -tHS, -tHS, tEH, tHS, 0, tPH, 0, 0, tPH, 0);

    mb.mat(1, 0, 0, 80);
    this.setColor(mb, 1, 1, 1);
    const pOff = tCfg.poleOffset ? tCfg.poleOffset.value : 3.4;
    const pRad = tCfg.poleRadius ? tCfg.poleRadius.value : 0.05;
    for (const x of [-pOff, pOff]) {
      for (const z of [-pOff, pOff]) {
        mb.cyl(x, 0, z, pRad, tEH, pRad, 6, false, false);
      }
    }
  },
};
if (typeof PaddockProps !== "undefined") Object.assign(PaddockProps, _PaddockBuildings);

PaddockProps.loadPitBuildingModels = async function loadPitBuildingModels() {
  const version =
    typeof window !== "undefined" && window.CACHE_VERSION
      ? "?v=" + encodeURIComponent(window.CACHE_VERSION)
      : "";
  const manifestResponse = await fetch(
    "models/pit-buildings/manifest.json" + version,
  );
  if (!manifestResponse.ok) {
    throw new Error(
      `No se pudo cargar el catálogo de boxes (${manifestResponse.status})`,
    );
  }
  const manifest = await manifestResponse.json();
  if (!Array.isArray(manifest)) {
    throw new TypeError("El catálogo de boxes debe ser una lista");
  }

  const activeModels = manifest.filter(
    (entry) => entry && entry.active !== false && entry.active !== "no",
  );
  return Promise.all(
    activeModels.map(async (entry) => {
      if (typeof entry.id !== "string" || typeof entry.json !== "string") {
        throw new TypeError(
          "Entrada inválida en models/pit-buildings/manifest.json",
        );
      }
      const separator = entry.json.includes("?") ? "&" : "?";
      const response = await fetch(
        entry.json + (version ? separator + version.slice(1) : ""),
      );
      if (!response.ok) {
        throw new Error(
          `No se pudo cargar el modelo de boxes ${entry.id} (${response.status})`,
        );
      }
      const model = await response.json();
      if (
        !model ||
        model.id !== entry.id ||
        model.type !== "procedural-pit-building" ||
        model.generator !== "standard" ||
        !model.params ||
        typeof model.params !== "object"
      ) {
        throw new TypeError(`Modelo de boxes inválido: ${entry.id}`);
      }
      return model;
    }),
  );
};
