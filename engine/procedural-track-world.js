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
  buildProceduralBarriers(ctx, mb);
  set.add(mb.upload(), 0, 7);
  buildProceduralFoliage(ctx, set);

  buildProceduralStartGrid(trk, set);
  buildProceduralPitLane(trk, set);
  buildProceduralGrandstand(trk, set);
  buildProceduralPitBuilding(trk, set);
  buildProceduralStreetLights(trk, set, ctx.sampleTerrain, ctx.railDistanceAt);
  buildProceduralBrakingBoards(ctx, set);
  if (typeof buildProceduralBridges === "function") buildProceduralBridges(ctx, set);
  if (typeof buildProceduralPaddockProps === "function") buildProceduralPaddockProps(ctx, set);
  if (typeof buildProceduralCatchFences === "function") buildProceduralCatchFences(ctx, set);
  if (typeof buildProceduralBillboards === "function") buildProceduralBillboards(ctx, set);
  if (typeof buildProceduralMarshalPosts === "function") buildProceduralMarshalPosts(ctx, set);
  if (typeof buildProceduralPitLaneSigns === "function") buildProceduralPitLaneSigns(ctx, set);
  if (typeof buildProceduralCampingAndRoundabout === "function") buildProceduralCampingAndRoundabout(ctx, set);
  if (typeof buildProceduralCrowd === "function") buildProceduralCrowd(ctx);
}
