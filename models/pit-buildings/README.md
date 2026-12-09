# Procedural pit buildings

Each model is a JSON parameter set consumed by `PaddockProps.createPitBuilding`
in `engine/props/paddock-buildings.js`. The `generator` field selects the
geometry builder; `params` controls the garage count and building heights.
`seed` keeps the arrangement of open and closed garage shutters repeatable.

To place a model on a track, set `pitBuildingModel` to its ID and add
`bldS0`, `bldS1`, `bldD0`, and `bldD1` to the track's `pit` object. The S
values define the building's longitudinal extent; the D values define its
front and rear offsets from the track centerline. The pit side determines
which side of the track the runtime places it on.

Register new model JSON files in `manifest.json`. Keep placement in each
track specification so the same building model can be reused elsewhere.
