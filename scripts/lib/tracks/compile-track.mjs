"use strict";
/*
 * scripts/lib/tracks/compile-track.mjs
 * Compilador 100% genérico para circuitos procedurales definidos únicamente en JSON:
 *   <trackDir>/geometry.json  (meta, controls, elevKnots, sectors, corners, brakingZones)
 *   <trackDir>/surfaces.json  (anchos, escapatorias, barreras, bosque, peraltes, pianos)
 *   <trackDir>/props.json     (boxes, gradas, puentes, torre, chalets, carpas, vallas, poses)
 */

import fs from "fs";
import path from "path";
import { upsertTrackManifest } from "./manifest-utils.mjs";
import {
  closedSpline,
  resampleClosed,
  buildSmoothElevation,
  windowS,
} from "./spline.mjs";

function evaluateSurfaceProfiles(cfg, N, ds, hw) {
  const baseMargin = cfg.baseMarginM ?? 4.2;
  const rightRatio = cfg.rightWidthRatio ?? 1.0;
  const mainZone = cfg.mainStraightZone || null;
  const widthZones = cfg.roadWidthZones || [];
  const runoffsL = cfg.runoffZonesL || [];
  const runoffsR = cfg.runoffZonesR || [];
  const astroR = cfg.astroturfZonesR || [];
  const fol = cfg.foliage || { baseL: 0.5, baseR: 0.5, addL: [], clearL: [], addR: [], clearR: [] };
  const bankZones = cfg.bankZones || [];
  const kerbZones = cfg.kerbZones || [];
  const tealZonesR = cfg.tealKerbZonesR || [];
  const sausageZonesL = cfg.sausageKerbZonesL || [];
  const sausageZonesR = cfg.sausageKerbZonesR || [];

  const roadL = new Array(N);
  const roadR = new Array(N);
  const barL = new Array(N);
  const barR = new Array(N);
  const offL = new Array(N);
  const offR = new Array(N);
  const gravL = new Array(N);
  const gravR = new Array(N);
  const runoffStyleL = new Array(N);
  const runoffStyleR = new Array(N);
  const barrierStyleL = new Array(N);
  const barrierStyleR = new Array(N);
  const foliageDensityL = new Array(N);
  const foliageDensityR = new Array(N);
  const bank = new Array(N);
  const kerbL = new Array(N);
  const kerbR = new Array(N);

  for (let i = 0; i < N; i++) {
    const s = i * ds;

    // 1. Ancho de pista variable
    let extraRoad = 0;
    for (const z of widthZones) {
      extraRoad += z.extra * windowS(s, z.s0, z.s1, z.ramp);
    }
    const rL = Number((hw + extraRoad).toFixed(2));
    const rR = Number((hw + extraRoad * rightRatio).toFixed(2));
    roadL[i] = rL;
    roadR[i] = rR;

    // 2. Escapatorias asimétricas, superficie física y tipo de barrera (L y R)
    const wMain = mainZone ? windowS(s, mainZone.s0, mainZone.s1, mainZone.ramp) : 0;
    let extraBarL = baseMargin + (mainZone && mainZone.extraBarL ? mainZone.extraBarL * wMain : 0);
    let extraBarR = baseMargin + (mainZone && mainZone.extraBarR ? mainZone.extraBarR * wMain : 0);

    let activeStripedL = null;
    let activeGravelL = null;
    for (const z of runoffsL) {
      const w = windowS(s, z.s0, z.s1, z.ramp);
      extraBarL = Math.max(extraBarL, baseMargin + z.extra * w);
      if (w > 0.22) {
        if (
          z.style === "asphalt_striped" ||
          z.style === "asphalt" ||
          z.style === "asphalt_bypass" ||
          z.style === "grass"
        ) {
          activeStripedL = z;
        } else if (z.style === "gravel" && !activeGravelL) activeGravelL = z;
      }
    }

    let activeStripedR = null;
    let activeGravelR = null;
    for (const z of runoffsR) {
      const w = windowS(s, z.s0, z.s1, z.ramp);
      extraBarR = Math.max(extraBarR, baseMargin + z.extra * w);
      if (w > 0.22) {
        if (
          z.style === "asphalt_striped" ||
          z.style === "asphalt" ||
          z.style === "asphalt_bypass"
        ) {
          activeStripedR = z;
        } else if (z.style === "gravel" && !activeGravelR) activeGravelR = z;
      }
    }

    barL[i] = Number((rL + extraBarL).toFixed(2));
    barR[i] = Number((rR + extraBarR).toFixed(2));

    // Resolver estilo y barrera lado L
    if (activeStripedL) {
      runoffStyleL[i] = activeStripedL.style;
      barrierStyleL[i] = activeStripedL.barrier || "painted_wall";
      offL[i] = activeStripedL.offSurface ?? 6;
      gravL[i] = 0;
    } else if (activeGravelL) {
      runoffStyleL[i] = "gravel";
      barrierStyleL[i] = activeGravelL.barrier || "tecpro";
      offL[i] = 2;
      gravL[i] = Number((rL + (activeGravelL.gravelOffset ?? 3.2)).toFixed(2));
    } else {
      const isMainAstro = mainZone && wMain > (mainZone.astroturfThreshold ?? 0.35);
      runoffStyleL[i] = isMainAstro ? "astroturf" : "grass";
      barrierStyleL[i] = isMainAstro ? "painted_wall" : "armco";
      offL[i] = 2;
      gravL[i] = 0;
    }

    // Resolver estilo y barrera lado R
    if (activeStripedR) {
      runoffStyleR[i] = activeStripedR.style;
      barrierStyleR[i] = activeStripedR.barrier || "painted_wall";
      offR[i] = activeStripedR.offSurface ?? 6;
      gravR[i] = 0;
    } else if (activeGravelR) {
      runoffStyleR[i] = "gravel";
      barrierStyleR[i] = activeGravelR.barrier || "tecpro";
      offR[i] = 2;
      gravR[i] = Number((rR + (activeGravelR.gravelOffset ?? 3.0)).toFixed(2));
    } else {
      let matchedAstro = null;
      for (const az of astroR) {
        if (windowS(s, az.s0, az.s1, az.ramp) > (az.threshold ?? 0.22)) {
          matchedAstro = az;
        }
      }
      runoffStyleR[i] = matchedAstro ? "astroturf" : "grass";
      barrierStyleR[i] = matchedAstro ? (matchedAstro.barrier || "armco") : "armco";
      offR[i] = 2;
      gravR[i] = 0;
    }

    // 3. Densidad forestal
    let dL = fol.baseL ?? 0.2;
    for (const z of fol.addL || []) dL += z.weight * windowS(s, z.s0, z.s1, z.ramp);
    for (const z of fol.clearL || []) dL *= 1 - z.weight * windowS(s, z.s0, z.s1, z.ramp);

    let dR = fol.baseR ?? 0.2;
    for (const z of fol.addR || []) dR += z.weight * windowS(s, z.s0, z.s1, z.ramp);
    for (const z of fol.clearR || []) dR *= 1 - z.weight * windowS(s, z.s0, z.s1, z.ramp);

    foliageDensityL[i] = Number(Math.max(0, Math.min(1, dL)).toFixed(2));
    foliageDensityR[i] = Number(Math.max(0, Math.min(1, dR)).toFixed(2));

    // 4. Peralte por curva
    let bVal = 0;
    for (const z of bankZones) bVal += z.value * windowS(s, z.s0, z.s1, z.ramp);
    bank[i] = Number(bVal.toFixed(4));

    // 5. Pianos selectivos (1=escalonado 3D, 2=turquesa FIA, 3=sausage kerb 3D)
    const inCorner = kerbZones.some(([a, b]) => s >= a && s <= b);
    const inTealR = tealZonesR.some(([a, b]) => s >= a && s <= b);
    const inSausageL = sausageZonesL.some(([a, b]) => s >= a && s <= b);
    const inSausageR = sausageZonesR.some(([a, b]) => s >= a && s <= b);
    kerbL[i] = inSausageL ? 3 : inCorner ? 1 : 0;
    kerbR[i] = inSausageR ? 3 : inTealR ? 2 : inCorner ? 1 : 0;
  }

  return {
    roadL,
    roadR,
    barL,
    barR,
    offL,
    offR,
    gravL,
    gravR,
    runoffStyleL,
    runoffStyleR,
    barrierStyleL,
    barrierStyleR,
    foliageDensityL,
    foliageDensityR,
    bank,
    kerbL,
    kerbR,
  };
}

export function compileProceduralTrack(trackDir, outDir = "models/tracks") {
  const readJson = (file) =>
    JSON.parse(fs.readFileSync(path.join(trackDir, file), "utf8"));

  const geom = readJson("geometry.json");
  const surfCfg = readJson("surfaces.json");
  const props = readJson("props.json");
  const meta = geom.meta;

  const N = Math.round(meta.targetLength / meta.ds);
  const spline = closedSpline(geom.controls);
  const { result: planar, length: measuredLength } = resampleClosed(spline, N);
  const scale = meta.targetLength / measuredLength;
  const smoothElev = buildSmoothElevation(
    geom.elevKnots,
    N,
    meta.ds,
    meta.elevBlurRadius ?? 18,
    meta.elevBlurSigma ?? 6.0,
  );

  const points = planar.map(([x, z], i) => [
    Number((x * scale).toFixed(3)),
    Number(smoothElev[i].toFixed(3)),
    Number((z * scale).toFixed(3)),
  ]);

  const surfaces = evaluateSurfaceProfiles(surfCfg, N, meta.ds, meta.hw);

  const track = {
    id: meta.id,
    name: meta.name,
    subtitle: meta.subtitle,
    specs: meta.specs,
    country: meta.country,
    city: meta.city,
    length: `${meta.targetLength}m`,
    width: `${meta.hw * 2}m`,
    ds: meta.ds,
    hw: meta.hw,
    barrierOffset: meta.barrierOffset,
    kerbColors: meta.kerbColors,
    ...surfaces,
    brakingZones: geom.brakingZones,
    bridges: props.bridges,
    paddockProps: props.paddockProps,
    catchFences: props.catchFences,
    embankments: props.embankments,
    billboards: props.billboards,
    marshalPosts: props.marshalPosts,
    signageBanners: props.signageBanners,
    caravanPark: props.caravanPark,
    escapeIslands: props.escapeIslands,
    standingCrowds: props.standingCrowds,
    signageBoards: props.signageBoards,
    startS: meta.startS,
    startD: meta.startD,
    sectors: geom.sectors,
    treeModels: props.treeModels,
    points,
    corners: geom.corners,
    terrain: props.terrain,
    pit: props.pit,
    pitBuildingModel: props.pitBuildingModel,
    crowdModels: props.crowdModels,
    standModel: props.standModel,
    streetLightModel: props.streetLightModel,
    stand: props.stand,
    stands: props.stands,
    poses: props.poses,
    ambient: props.ambient,
    textureCount: 0,
    meshCount: 0,
  };

  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, `${meta.id}.json`);
  fs.writeFileSync(outPath, `${JSON.stringify(track, null, 2)}\n`);
  const manifestPath = upsertTrackManifest(outDir, track, outPath);
  console.log(`Circuito generado: ${outPath}`);
  console.log(`Manifest actualizado: ${manifestPath} (${meta.id})`);
  console.log(
    `${N} muestras · ${meta.targetLength.toFixed(0)} m objetivo · ${((measuredLength * scale) / 1000).toFixed(3)} km spline`,
  );
  return outPath;
}
