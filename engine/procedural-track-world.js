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

  const fam = R.families.test || mkFamily("test", { src: "mat_test" });
  const set = new MeshSet(fam);
  R.drawables.push(set);
  const mb = new MeshBuilder(trk.points.length * 8 + 4);

  const ctx = createProceduralTrackContext(trk);
  buildProceduralTerrain(ctx, set);
  buildProceduralRoadAndRunoffs(ctx, mb);
  buildProceduralBarriers(ctx, mb);
  buildProceduralFoliage(ctx, mb);
  set.add(mb.upload(), 0, 7);

  buildProceduralStartGrid(trk, set);
  buildProceduralPitLane(trk, set);
  buildProceduralGrandstand(trk, set);
  buildProceduralPitBuilding(trk, set);
  buildProceduralStreetLights(trk, set, ctx.sampleTerrain, ctx.railDistanceAt);
}
