"use strict";
/**
 * structures.js - Transformadores espaciales, gradas principales y edificio de boxes procedural.
 * Responsabilidad Única (SRP):
 * - Transformar vértices de props locales a coordenadas curvadas o rectas del trazado.
 * - Construir gradas principales y edificios de boxes genéricos sobre el circuito.
 */

function transformProceduralPropToTrack(
  builder,
  startVertex,
  baseS,
  lateralSign = -1,
) {
  const position = new Float64Array(5);
  for (let i = startVertex; i < builder.nv; i++) {
    const f = i * 9;
    const s = baseS - builder.f32[f];
    const d = lateralSign * builder.f32[f + 2];
    trackPos(s, d, position);
    builder.f32[f] = position[0];
    builder.f32[f + 1] += position[1];
    builder.f32[f + 2] = position[2];

    const n = i * 18;
    const nx = builder.i16[n + 6] / 32767;
    const ny = builder.i16[n + 7] / 32767;
    const nz = builder.i16[n + 8] / 32767;
    const materialOffset = i * 36 + 28;
    if (builder.u8[materialOffset] === 3) {
      builder.u8[materialOffset] = 5;
    }
    builder.i16[n + 6] = Math.round(
      (-position[3] * nx - lateralSign * position[4] * nz) * 32767,
    );
    builder.i16[n + 7] = Math.round(ny * 32767);
    builder.i16[n + 8] = Math.round(
      (-position[4] * nx + lateralSign * position[3] * nz) * 32767,
    );
  }
  // Cuando lateralSign > 0 la transformación invierte la orientación (det = -1):
  // invertimos el devanado de los triángulos recién añadidos para mantener caras exteriores.
  if (lateralSign > 0 && builder.idx && builder.ni > 0) {
    for (let t = 0; t + 2 < builder.ni; t += 3) {
      if (
        builder.idx[t] >= startVertex ||
        builder.idx[t + 1] >= startVertex ||
        builder.idx[t + 2] >= startVertex
      ) {
        const tmp = builder.idx[t + 1];
        builder.idx[t + 1] = builder.idx[t + 2];
        builder.idx[t + 2] = tmp;
      }
    }
  }
}

function transformProceduralPropStraight(
  builder,
  startVertex,
  midS,
  lateralSign = -1,
  yawOffset = 0,
) {
  const origin = new Float64Array(5);
  trackPos(midS, 0, origin);
  const ox = origin[0];
  const oy = origin[1];
  const oz = origin[2];
  let tx = origin[3];
  let tz = origin[4];
  if (yawOffset !== 0) {
    const c = Math.cos(yawOffset);
    const s = Math.sin(yawOffset);
    const ntx = tx * c - tz * s;
    const ntz = tx * s + tz * c;
    tx = ntx;
    tz = ntz;
  }
  const rx = -tz;
  const rz = tx;
  for (let i = startVertex; i < builder.nv; i++) {
    const f = i * 9;
    const ds = -midS - builder.f32[f];
    const d = lateralSign * builder.f32[f + 2];
    builder.f32[f] = ox + tx * ds + rx * d;
    builder.f32[f + 1] += oy;
    builder.f32[f + 2] = oz + tz * ds + rz * d;

    const n = i * 18;
    const nx = builder.i16[n + 6] / 32767;
    const ny = builder.i16[n + 7] / 32767;
    const nz = builder.i16[n + 8] / 32767;
    const materialOffset = i * 36 + 28;
    if (builder.u8[materialOffset] === 3) {
      builder.u8[materialOffset] = 5;
    }
    builder.i16[n + 6] = Math.round((-tx * nx - lateralSign * tz * nz) * 32767);
    builder.i16[n + 7] = Math.round(ny * 32767);
    builder.i16[n + 8] = Math.round((-tz * nx + lateralSign * tx * nz) * 32767);
  }
  if (lateralSign > 0 && builder.idx && builder.ni > 0) {
    for (let t = 0; t + 2 < builder.ni; t += 3) {
      if (
        builder.idx[t] >= startVertex ||
        builder.idx[t + 1] >= startVertex ||
        builder.idx[t + 2] >= startVertex
      ) {
        const tmp = builder.idx[t + 1];
        builder.idx[t + 1] = builder.idx[t + 2];
        builder.idx[t + 2] = tmp;
      }
    }
  }
}

/**
 * Calcula el desplazamiento vertical de una grada respecto a la calzada para apoyarla en el terreno.
 * @param {object} stand - Definición de grada (d0, side, yOffset).
 * @param {number} midS - Coordenada longitudinal central de la grada en metros.
 * @param {number} trackY - Elevación de la línea central del circuito en midS.
 * @param {function | null} [sampleTerrain] - Función opcional sampleTerrain(x, z) -> { y }.
 * @returns {number} Desplazamiento vertical Y en metros.
 */
function resolveProceduralStandYOffset(stand, midS, trackY, sampleTerrain) {
  if (stand && Number.isFinite(stand.yOffset)) return stand.yOffset;
  if (
    !stand ||
    typeof sampleTerrain !== "function" ||
    typeof trackPos !== "function" ||
    !Number.isFinite(stand.d0)
  ) {
    return 0;
  }
  const side = stand.side === -1 ? -1 : 1;
  const probe = new Float64Array(5);
  trackPos(midS, side * Math.abs(stand.d0), probe);
  const terr = sampleTerrain(probe[0], probe[2]);
  if (!terr || !Number.isFinite(terr.y)) return 0;
  return Math.max(0, terr.y - trackY);
}

/**
 * Construye la grada principal (trk.stand) y todas las gradas adicionales (trk.stands).
 * @param {object} trk - Especificación hidratada del circuito.
 * @param {object} set - MeshSet donde registrar la geometría generada.
 * @param {function | null} [sampleTerrain] - Muestreador opcional de elevación del terreno.
 * @returns {void}
 */
function buildProceduralGrandstand(trk, set, sampleTerrain = null) {
  if (
    !trk ||
    typeof trackPos !== "function" ||
    typeof GrandstandProps === "undefined" ||
    typeof MeshBuilder === "undefined"
  ) {
    return;
  }

  const stand = trk.stand;
  const hasMainStand =
    !!stand &&
    Number.isFinite(stand.s0) &&
    Number.isFinite(stand.s1) &&
    Number.isFinite(stand.d0);
  const extraStands = Array.isArray(trk.stands)
    ? trk.stands.filter(
        (extra) =>
          extra &&
          Number.isFinite(extra.s0) &&
          Number.isFinite(extra.s1) &&
          Number.isFinite(extra.d0),
      )
    : [];

  if (!hasMainStand && extraStands.length === 0) {
    return;
  }

  const standModels =
    typeof window !== "undefined" && Array.isArray(window.STAND_MODELS)
      ? window.STAND_MODELS
      : [];
  const defaultModel =
    standModels.find((item) => item.id === trk.standModel) || standModels[0] || null;
  if (!defaultModel) {
    globalThis.Logger?.warn(
      `[track] Falta el modelo de grada ${trk.standModel} para ${trk.id}`,
    );
    return;
  }

  const mb = new MeshBuilder();
  const md = new MeshBuilder();
  const baseS = Number.isFinite(trk.startS) ? trk.startS : 0;
  const trackStandColors =
    trk.standColors && typeof trk.standColors === "object" ? trk.standColors : {};

  if (hasMainStand) {
    const mainLateralSign = stand.side === -1 ? 1 : -1;
    const toTrackMain = (builder, startVertex) => {
      transformProceduralPropToTrack(builder, startVertex, baseS, mainLateralSign);
    };
    const mainRise = Number.isFinite(stand.rowRise)
      ? stand.rowRise
      : defaultModel.params.rise;
    const mainYF = Number.isFinite(stand.params?.yF)
      ? stand.params.yF
      : Number.isFinite(stand.baseY)
        ? Math.max(0.4, stand.baseY - mainRise)
        : defaultModel.params.yF;

    GrandstandProps.createGrandstand(
      { mb, md, toStraight: toTrackMain },
      {
        ...defaultModel.params,
        ...trackStandColors,
        ...(Number.isFinite(stand.rows) ? { nRows: stand.rows } : {}),
        ...(Number.isFinite(stand.rowDepth) ? { run: stand.rowDepth } : {}),
        ...(Number.isFinite(stand.rowRise) ? { rise: stand.rowRise } : {}),
        yF: mainYF,
        ...(stand.params || {}),
        s0: stand.s0,
        s1: stand.s1,
        d0: -Math.abs(stand.d0),
      },
    );
    // Pantalla gigante LED broadcast junto a la grada principal
    const scrStart = mb.nv;
    const scrS = stand.s1 + 9.0;
    const scrD = -(Math.abs(stand.d0) - 1.2);
    mb.mat(1, 0, 0, 0).color(0.22, 0.24, 0.26);
    mb.box(scrS - 2.6, 2.2, scrD, 0.35, 4.4, 0.35);
    mb.box(scrS + 2.6, 2.2, scrD, 0.35, 4.4, 0.35);
    mb.box(scrS, 6.4, scrD - 0.22, 7.4, 4.3, 0.42);
    mb.mat(19, 0, 0, 0).color(1, 1, 1);
    mb.quad(
      scrS - 3.4, 4.5, scrD + 0.04,
      scrS + 3.4, 4.5, scrD + 0.04,
      scrS + 3.4, 8.3, scrD + 0.04,
      scrS - 3.4, 8.3, scrD + 0.04,
      0, 0, 1, 0, 1, 1, 0, 1,
    );
    toTrackMain(mb, scrStart);
  }

  // Gradas adicionales en chicanes, rectas y horquillas (coordenadas absolutas s0..s1)
  const originProbe = new Float64Array(5);
  for (const extra of extraStands) {
    const extraModel =
      (extra.model && standModels.find((item) => item.id === extra.model)) ||
      defaultModel;
    const lateralSign = extra.side === -1 ? 1 : -1;
    const useStraight =
      extra.straight === true || extraModel.generator === "modular";
    const midS = (extra.s0 + extra.s1) * 0.5;
    trackPos(midS, 0, originProbe);
    const yOff = resolveProceduralStandYOffset(
      extra,
      midS,
      originProbe[1],
      sampleTerrain,
    );
    const yawOff = Number.isFinite(extra.yawOffset) ? extra.yawOffset : 0;
    const toExtra = (builder, startVertex) => {
      if (useStraight) {
        transformProceduralPropStraight(
          builder,
          startVertex,
          midS,
          lateralSign,
          yawOff,
        );
      } else {
        transformProceduralPropToTrack(builder, startVertex, 0, lateralSign);
      }
      if (yOff !== 0) {
        for (let i = startVertex; i < builder.nv; i++) {
          builder.f32[i * 9 + 1] += yOff;
        }
      }
    };
    const extraRise = Number.isFinite(extra.rowRise)
      ? extra.rowRise
      : extraModel.params.rise;
    const extraYF = Number.isFinite(extra.params?.yF)
      ? extra.params.yF
      : Number.isFinite(extra.baseY)
        ? Math.max(0.4, extra.baseY - extraRise)
        : extraModel.params.yF;

    GrandstandProps.createGrandstand(
      { mb, md, toStraight: toExtra },
      {
        ...extraModel.params,
        ...trackStandColors,
        ...(Number.isFinite(extra.rows) ? { nRows: extra.rows } : {}),
        ...(Number.isFinite(extra.rowDepth) ? { run: extra.rowDepth } : {}),
        ...(Number.isFinite(extra.rowRise) ? { rise: extra.rowRise } : {}),
        yF: extraYF,
        ...(extra.params || {}),
        s0: -extra.s1,
        s1: -extra.s0,
        d0: -Math.abs(extra.d0),
      },
    );
    // Podio/muro de hormigón bajo gradas elevadas (ej. Raidillon sobre la ladera)
    if (yOff > 0.5) {
      const podStart = mb.nv;
      const pLen = extra.s1 - extra.s0;
      const pDep = Math.max(8, (extra.d1 || extra.d0 + 16) - extra.d0);
      mb.mat(5, 220, 0, 0);
      mb.color(0.24, 0.25, 0.27);
      mb.box(
        -(extra.s0 + extra.s1) * 0.5,
        yOff * 0.5 - 1.0,
        -(Math.abs(extra.d0) + pDep * 0.5),
        pLen,
        yOff + 2.0,
        pDep,
      );
      if (useStraight) {
        transformProceduralPropStraight(mb, podStart, midS, lateralSign, yawOff);
      } else {
        transformProceduralPropToTrack(mb, podStart, 0, lateralSign);
      }
    }
  }
  // Excluir la grada del pase de sombras evita oscurecer la pista a corta distancia.
  if (mb.ni > 0) set.add(mb.upload(), 0, 5);
  if (md.ni > 0) set.add(md.upload(), 0, 5);
}

function buildProceduralPitBuilding(trk, set) {
  const pit = trk && trk.pit;
  if (
    !pit ||
    !Number.isFinite(pit.bldS0) ||
    !Number.isFinite(pit.bldS1) ||
    !Number.isFinite(pit.bldD0) ||
    !Number.isFinite(pit.bldD1) ||
    typeof trackPos !== "function" ||
    typeof PaddockProps === "undefined" ||
    typeof PaddockProps.createPitBuilding !== "function" ||
    typeof MeshBuilder === "undefined"
  ) {
    return;
  }

  const models =
    typeof window !== "undefined" && Array.isArray(window.PIT_BUILDING_MODELS)
      ? window.PIT_BUILDING_MODELS
      : [];
  const model = models.find((item) => item.id === trk.pitBuildingModel);
  if (typeof buildProceduralTexturedPitBuilding === "function") {
    const mergedPitParams = {
      ...((model && model.params) || {}),
      ...(trk.pitBuildingParams && typeof trk.pitBuildingParams === "object"
        ? trk.pitBuildingParams
        : {}),
    };
    if (buildProceduralTexturedPitBuilding(trk, set, mergedPitParams)) {
      return;
    }
  }
  if (!model) {
    globalThis.Logger?.warn(
      `[track] Falta el modelo de boxes ${trk.pitBuildingModel} para ${trk.id}`,
    );
    return;
  }
  if (
    typeof window === "undefined" ||
    !window.__CFG_PADDOCK?.pitBuilding ||
    !window.__CFG_PADDOCK?.controlTower
  ) {
    globalThis.Logger?.warn(
      `[track] Falta la configuración de paddock para ${trk.id}`,
    );
    return;
  }

  const mb = new MeshBuilder();
  const md = new MeshBuilder();
  // pit.bldS0 y pit.bldS1 son coordenadas absolutas sobre el circuito
  const baseS = 0;
  const lateralSign = pit.side === 1 ? 1 : -1;
  const toTrack = (builder, startVertex) =>
    transformProceduralPropToTrack(builder, startVertex, baseS, lateralSign);
  PaddockProps.createPitBuilding(
    { mb, md, TRK: trk, toStraight: toTrack },
    {
      ...model.params,
      s0: -pit.bldS1,
      s1: -pit.bldS0,
      d0: pit.bldD0,
      d1: pit.bldD1,
      rng: typeof mkRng === "function" ? mkRng(model.seed) : undefined,
    },
  );
  if (mb.ni > 0) set.add(mb.upload(), 0, 5);
  if (md.ni > 0) set.add(md.upload(), 0, 5);
}
