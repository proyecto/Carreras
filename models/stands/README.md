# Procedural grandstands

Each model is a JSON parameter set consumed by `GrandstandProps.createGrandstand`
in `engine/props/grandstands.js`. The `generator` field selects the geometry
builder, while `params` contains its dimensions and appearance settings.

To place a model on a procedural track, add its ID as `standModel` and define
the placement as `stand: { "s0", "s1", "d0", "d1" }` in the track JSON. The
runtime aligns the generated rows with the track and uses the track's
`GrandstandProps` implementation for seats, aisles, walls, and canopy.

Register new model JSON files in `manifest.json`. Keep placement in the track
specification so the same grandstand model can be reused at different circuits.
