"use strict";
/*
 * engine/procedural-track/structures.js
 * Gradas, edificio de boxes y farolas procedurales con registro nocturno (TRK.nightLamps).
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

function buildProceduralGrandstand(trk, set) {
  const stand = trk && trk.stand;
  if (
    !stand ||
    !Number.isFinite(stand.s0) ||
    !Number.isFinite(stand.s1) ||
    !Number.isFinite(stand.d0) ||
    typeof trackPos !== "function" ||
    typeof GrandstandProps === "undefined" ||
    typeof MeshBuilder === "undefined"
  ) {
    return;
  }

  const standModels =
    typeof window !== "undefined" && Array.isArray(window.STAND_MODELS)
      ? window.STAND_MODELS
      : [];
  const model = standModels.find((item) => item.id === trk.standModel);
  if (!model) {
    globalThis.Logger?.warn(
      `[track] Falta el modelo de grada ${trk.standModel} para ${trk.id}`,
    );
    return;
  }

  const mb = new MeshBuilder();
  const md = new MeshBuilder();
  const baseS = Number.isFinite(trk.startS) ? trk.startS : 0;
  const mainLateralSign = stand.side === -1 ? 1 : -1;
  const toTrackMain = (builder, startVertex) => {
    transformProceduralPropToTrack(builder, startVertex, baseS, mainLateralSign);
  };

  GrandstandProps.createGrandstand(
    { mb, md, toStraight: toTrackMain },
    {
      ...model.params,
      s0: stand.s0,
      s1: stand.s1,
      d0: -Math.abs(stand.d0),
    },
  );

  // Gradas adicionales en chicanes y horquillas (coordenadas absolutas s0..s1)
  if (Array.isArray(trk.stands)) {
    for (const extra of trk.stands) {
      if (
        !extra ||
        !Number.isFinite(extra.s0) ||
        !Number.isFinite(extra.s1) ||
        !Number.isFinite(extra.d0)
      ) {
        continue;
      }
      const lateralSign = extra.side === -1 ? 1 : -1;
      const toExtra = (builder, startVertex) => {
        transformProceduralPropToTrack(builder, startVertex, 0, lateralSign);
      };
      GrandstandProps.createGrandstand(
        { mb, md, toStraight: toExtra },
        {
          ...model.params,
          s0: -extra.s1,
          s1: -extra.s0,
          d0: -Math.abs(extra.d0),
        },
      );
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

function buildProceduralStreetLights(trk, set, sampleTerrain, railDistanceAt) {
  if (
    !trk ||
    !trk.streetLightModel ||
    typeof trackPos !== "function" ||
    typeof MeshBuilder === "undefined"
  ) {
    return;
  }
  const pitTrk =
    typeof TRK !== "undefined" && TRK && TRK.L > 0 ? TRK : trk;
  const length =
    (pitTrk && pitTrk.L > 0 ? pitTrk.L : 0) ||
    (trk.N && trk.ds ? trk.N * trk.ds : 0) ||
    (Array.isArray(trk.points) && trk.ds ? trk.points.length * trk.ds : 0);
  if (length <= 0) return;

  const catalog =
    typeof window !== "undefined" && Array.isArray(window.LIGHTNING_MODELS)
      ? window.LIGHTNING_MODELS
      : [];
  const model = catalog.find((item) => item && item.id === trk.streetLightModel);
  const p = (model && model.params) || {
    poleHeight: 12.5,
    poleRadiusBottom: 0.2,
    poleRadiusTop: 0.11,
    baseHeight: 0.5,
    baseRadius: 0.4,
    armLength: 3.4,
    armRadius: 0.075,
    strutHeight: 11.1,
    lampCount: 4,
    stepM: 50,
    lateralMarginM: 1.6,
    poleColor: [0.76, 0.78, 0.82],
    baseColor: [0.52, 0.54, 0.56],
    housingColor: [0.14, 0.15, 0.17],
    lampColor: [1.0, 0.97, 0.9],
  };

  const step = Math.max(20, p.stepM || 50);
  const margin = p.lateralMarginM || 1.6;
  const poleH = p.poleHeight || 12.5;
  const rBot = p.poleRadiusBottom || 0.2;
  const rTop = p.poleRadiusTop || 0.11;
  const baseH = p.baseHeight || 0.5;
  const baseR = p.baseRadius || 0.4;
  const armLen = p.armLength || 3.4;
  const armR = p.armRadius || 0.075;
  const strutH = p.strutHeight || poleH - 1.4;
  const lampCount = Math.max(1, p.lampCount || 4);
  const poleCol = p.poleColor || [0.76, 0.78, 0.82];
  const baseCol = p.baseColor || [0.52, 0.54, 0.56];
  const houseCol = p.housingColor || [0.14, 0.15, 0.17];
  const lampCol = p.lampColor || [1.0, 0.97, 0.9];

  const mb = new MeshBuilder(1 << 16);
  const pos = new Float64Array(5);
  const nLamps = Math.floor(length / step);
  const lampCoords = [];

  for (let i = 0; i < nLamps; i++) {
    const s = i * step + 15;
    for (const side of [-1, 1]) {
      const barD =
        typeof railDistanceAt === "function"
          ? railDistanceAt(s, side)
          : (trk.hw || 6) + 3.4;
      const d = side * (barD + margin);
      trackPos(s, d, pos);
      const x = pos[0];
      const z = pos[2];
      const groundY =
        typeof sampleTerrain === "function"
          ? Math.min(pos[1], sampleTerrain(x, z).y)
          : pos[1];
      const y = groundY - 0.2;
      const tx = pos[3];
      const tz = pos[4];
      // Vector hacia el interior de la pista: -side * (-tz, +tx) = (tz * side, -tx * side)
      const inX = tz * side;
      const inZ = -tx * side;

      // Base de hormigón
      mb.mat(5).color(baseCol[0], baseCol[1], baseCol[2]);
      mb.cyl(x, y, z, baseR, y + baseH, baseR * 0.92, 8, true, true);

      // Mástil galvanizado troncocónico
      mb.mat(5).color(poleCol[0], poleCol[1], poleCol[2]);
      mb.cyl(x, y + baseH * 0.8, z, rBot, y + poleH, rTop, 8, true, true);

      // Brazo en voladizo hacia la pista + tirante diagonal
      const armY = y + poleH - 0.25;
      const armEndX = x + inX * armLen;
      const armEndZ = z + inZ * armLen;
      mb.tube(
        [
          [x, armY, z],
          [armEndX, armY, armEndZ],
        ],
        armR,
        6,
      );
      mb.tube(
        [
          [x, y + strutH, z],
          [x + inX * (armLen * 0.58), armY, z + inZ * (armLen * 0.58)],
        ],
        armR * 0.65,
        5,
      );

      // Luminarias LED orientadas hacia el asfalto (todas emisivas en modo noche)
      for (let q = 0; q < lampCount; q++) {
        const frac = lampCount === 1 ? 0.75 : 0.42 + (q / (lampCount - 1)) * 0.54;
        const fx = x + inX * (armLen * frac);
        const fz = z + inZ * (armLen * frac);
        const fy = armY - 0.16;
        mb.mat(5).color(houseCol[0], houseCol[1], houseCol[2]);
        mb.box(fx, fy, fz, 0.44, 0.22, 0.44);
        mb.mat(6).color(lampCol[0], lampCol[1], lampCol[2]);
        mb.box(fx, fy - 0.14, fz, 0.4, 0.1, 0.4);
      }

      // Registrar foco principal de la farola para iluminación dinámica nocturna (F.lamp0..lamp7)
      const lampMidX = x + inX * (armLen * 0.72);
      const lampMidZ = z + inZ * (armLen * 0.72);
      lampCoords.push(lampMidX, armY - 0.35, lampMidZ);
    }
  }

  if (typeof TRK !== "undefined" && TRK && lampCoords.length >= 3) {
    TRK.nightLamps = new Float32Array(lampCoords);
  }

  if (mb.ni > 0) set.add(mb.upload(), 0, 5);
}
