"use strict";
/*
 * engine/procedural-track-world.js
 * Orquestador ligero para construir mundos 3D procedurales de circuitos sin .glb.
 * Delega cada responsabilidad en engine/procedural-track/*.js:
 *   - terrain.js      (contexto por muestra y terreno 3D esculpido)
 *   - road.js         (asfalto variable, pianos, escapatorias y barreras)
 *   - foliage.js      (arbolado perimetral)
 *   - grid-and-pit.js (parrilla de salida y pit lane)
 *   - structures.js   (gradas, edificio de boxes y farolas nocturnas)
 */

function buildProceduralTrackWorld(trk) {
  if (
    !trk ||
    !Array.isArray(trk.points) ||
    trk.points.length < 3 ||
    typeof R === "undefined" ||
    typeof MeshBuilder === "undefined" ||
    typeof MeshSet === "undefined" ||
    typeof trackPos !== "function"
  ) {
    return;
  }

  const fam =
    R.families.proc_track ||
    mkFamily("proc_track", { src: "mat_test", cull: "none" });
  const set = new MeshSet(fam);
  R.drawables.push(set);
  const mb = new MeshBuilder(trk.points.length * 8 + 4);

  const ctx = createProceduralTrackContext(trk);
  buildProceduralTerrain(ctx, set);
  buildProceduralRoadAndRunoffs(ctx, mb, set);
  buildProceduralBarriers(ctx, mb, set);
  set.add(mb.upload(), 0, 7);
  buildProceduralFoliage(ctx, set);

  buildProceduralStartGrid(trk, set);
  buildProceduralPitLane(trk, set);
  buildProceduralGrandstand(trk, set, ctx.sampleTerrain);
  buildProceduralPitBuilding(trk, set);
  buildProceduralStreetLights(trk, set, ctx.sampleTerrain, ctx.railDistanceAt);
  buildProceduralBrakingBoards(ctx, set);
  if (typeof buildProceduralBridges === "function") buildProceduralBridges(ctx, set);
  if (typeof buildProceduralPaddockProps === "function") buildProceduralPaddockProps(ctx, set);
  if (typeof buildProceduralOsmBuildings === "function") buildProceduralOsmBuildings(ctx, set);
  if (typeof buildProceduralCatchFences === "function") buildProceduralCatchFences(ctx, set);
  if (typeof buildProceduralBillboards === "function") buildProceduralBillboards(ctx, set);
  if (typeof buildProceduralMarshalPosts === "function") buildProceduralMarshalPosts(ctx, set);
  if (typeof buildProceduralFiaTrackside === "function") buildProceduralFiaTrackside(ctx, set);
  if (typeof buildProceduralPitLaneSigns === "function") buildProceduralPitLaneSigns(ctx, set);
  if (typeof buildProceduralCampingAndRoundabout === "function") buildProceduralCampingAndRoundabout(ctx, set);
  if (typeof buildProceduralCrowd === "function") buildProceduralCrowd(ctx);
}

/*
 * Monta los modelos reutilizables de catálogo (models/pit-buildings/ y models/crowd/)
 * sobre circuitos basados en GLB (ej. Atlantic Superspeedway) que declaren pitBuildingModel o crowdModels.
 */
function buildTrackReusableModels(trk) {
  if (!trk || typeof R === "undefined" || !R || typeof trackPos !== "function") return;
  if (trk.pitBuildingModel && typeof buildProceduralTexturedPitBuilding === "function") {
    buildProceduralTexturedPitBuilding(trk, null);
  }
  if (Array.isArray(trk.paddockTrucks) && trk.paddockTrucks.length > 0 && typeof buildProceduralTexturedTrucks === "function") {
    buildProceduralTexturedTrucks(trk.paddockTrucks, null);
  }
  if (Array.isArray(trk.paddockTents) && trk.paddockTents.length > 0 && typeof buildProceduralTexturedTents === "function") {
    buildProceduralTexturedTents(trk.paddockTents, null);
  }
  if (Array.isArray(trk.billboards) && trk.billboards.length > 0 && typeof buildProceduralBillboards === "function") {
    const railFallback = (sVal, side) => {
      const arr = side < 0 ? trk.barL : trk.barR;
      if (Array.isArray(arr) && arr.length > 0 && trk.ds > 0) {
        const idx = ((Math.floor(sVal / trk.ds) % arr.length) + arr.length) % arr.length;
        return arr[idx];
      }
      return (trk.hw || 11) + 1.0;
    };
    buildProceduralBillboards({ trk, sampleTerrain: null, railDistanceAt: railFallback }, null);
  }
  if (Array.isArray(trk.crowdModels) && trk.crowdModels.length > 0 && typeof buildProceduralCrowd === "function") {
    buildProceduralCrowd({ trk, sampleTerrain: null, railDistanceAt: null });
  }
}
