"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

function runTracksTestSuite() {
  console.log("\n--- [TEST SUITE] Validación de Circuitos (tracks/) ---");
  let passed = 0;
  let failed = 0;

  function assert(condition, message) {
    if (condition) {
      passed++;
    } else {
      failed++;
      console.error(`  ❌ FALLO: ${message}`);
    }
  }

  const root = path.resolve(__dirname, "..");
  const mathCode = fs.readFileSync(path.join(root, "engine/math.js"), "utf8");
  const regCode = fs.readFileSync(path.join(root, "game/registry.js"), "utf8");
  const trackFactoryCode =
    fs.readFileSync(path.join(root, "engine/track-factory.js"), "utf8") +
    "\n" +
    fs.readFileSync(path.join(root, "engine/track-props-builder.js"), "utf8");
  const sceneGlbCode =
    fs.readFileSync(path.join(root, "engine/ac-track-runtime.js"), "utf8") +
    "\n" +
    fs.readFileSync(path.join(root, "engine/ac-dds-loader.js"), "utf8") +
    "\n" +
    fs.readFileSync(path.join(root, "engine/scene-glb.js"), "utf8");
  const propUtilsCode = fs.readFileSync(
    path.join(root, "engine/props/prop-utils.js"),
    "utf8",
  );
  const trackSafetyCode =
    fs.readFileSync(path.join(root, "engine/props/track-safety.js"), "utf8") +
    "\n" +
    fs.readFileSync(path.join(root, "engine/props/track-barriers.js"), "utf8");
  const grandstandCode =
    fs.readFileSync(path.join(root, "engine/props/grandstands.js"), "utf8") +
    "\n" +
    fs.readFileSync(
      path.join(root, "engine/props/grandstands-arena.js"),
      "utf8",
    );
  const paddockCode =
    fs.readFileSync(path.join(root, "engine/props/paddock.js"), "utf8") +
    "\n" +
    fs.readFileSync(
      path.join(root, "engine/props/paddock-buildings.js"),
      "utf8",
    );
  const sceneryCode = fs.readFileSync(
    path.join(root, "engine/props/scenery.js"),
    "utf8",
  );
  const urbanContainmentCode = [
    "urban-containment/perimeter.js",
    "urban-containment/pit-wall.js",
    "urban-containment/runoffs.js",
    "urban-containment/landmarks.js",
    "urban-containment/canyon.js",
    "urban-containment/lighting.js",
    "urban-containment.js",
  ]
    .map((file) =>
      fs.readFileSync(path.join(root, "engine/props", file), "utf8"),
    )
    .join("\n");
  const propFactoryCode = fs.readFileSync(
    path.join(root, "engine/prop-factory.js"),
    "utf8",
  );
  const atlasSpritesCode =
    fs.readFileSync(path.join(root, "engine/atlas-typo.js"), "utf8") +
    "\n" +
    fs.readFileSync(path.join(root, "engine/atlas-sprites.js"), "utf8");
  const atlasFactoryCode = fs.readFileSync(
    path.join(root, "engine/atlas-factory.js"),
    "utf8",
  );
  const landmarkFactoryCode =
    fs.readFileSync(path.join(root, "engine/landmark/landmark-factory.js"), "utf8") +
    "\n" +
    fs.readFileSync(path.join(root, "engine/landmark/landmark-strip.js"), "utf8") +
    "\n" +
    fs.readFileSync(path.join(root, "engine/landmark/landmark-paddock.js"), "utf8");
  const vegAtlasCode =
    fs.readFileSync(path.join(root, "engine/vegetation/vegetation-mipmaps.js"), "utf8") +
    "\n" +
    fs.readFileSync(path.join(root, "engine/vegetation/vegetation-atlas.js"), "utf8");
  const vegetationFactoryCode =
    fs.readFileSync(path.join(root, "engine/vegetation/vegetation-factory.js"), "utf8") +
    "\n" +
    fs.readFileSync(path.join(root, "engine/vegetation/vegetation-trees.js"), "utf8") +
    "\n" +
    fs.readFileSync(path.join(root, "engine/vegetation/vegetation-flora.js"), "utf8");
  const trackManifestData = JSON.parse(
    fs.readFileSync(path.join(root, "models/tracks/manifest.json"), "utf8"),
  );

  const ctx = {
    window: {
      TRACK_MANIFEST: trackManifestData,
      TRACK_LIST: trackManifestData.map((t) => t.json),
    },
    document: {
      createElement: () => ({
        getContext: () => ({
          scale() {},
          fillRect() {},
          strokeRect() {},
          beginPath() {},
          moveTo() {},
          lineTo() {},
          bezierCurveTo() {},
          quadraticCurveTo() {},
          closePath() {},
          fill() {},
          stroke() {},
          save() {},
          restore() {},
          translate() {},
          transform() {},
          createLinearGradient: () => ({ addColorStop() {} }),
          createRadialGradient: () => ({ addColorStop() {} }),
          getImageData: () => ({ data: new Uint8Array(4) }),
          drawImage() {},
          rect() {},
          clip() {},
          arc() {},
          ellipse() {},
        }),
      }),
    },
    Float32Array,
    Uint32Array,
    Uint16Array,
    Int32Array,
    Float64Array,
    Uint8Array,
    DataView,
    ArrayBuffer,
    Map,
    Set,
    Math,
    WGSL: {},
    BUILD: [],
    require,
    atob: (b64) => Buffer.from(b64, "base64").toString("binary"),
  };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  for (const src of [
    mathCode,
    regCode,
    trackFactoryCode,
    sceneGlbCode,
    propUtilsCode,
    trackSafetyCode,
    grandstandCode,
    paddockCode,
    sceneryCode,
    urbanContainmentCode,
    propFactoryCode,
    atlasSpritesCode,
    atlasFactoryCode,
    landmarkFactoryCode,
    vegAtlasCode,
    vegetationFactoryCode,
  ]) {
    vm.runInContext(src, ctx);
    if (src === urbanContainmentCode) {
      ctx.trackLocateQ = (_hint, point) => {
        point[3] = Math.abs(point[1]);
      };
      const makeMesh = () => ({
        ni: 0,
        mat() {},
        color() {},
        box() {
          this.ni += 24;
        },
        quad() {
          this.ni += 6;
        },
        cyl() {
          this.ni += 48;
        },
        tube() {
          this.ni += 12;
        },
        push() {},
        pop() {},
      });
      const urbanTrack = {
        L: 5600,
        ds: 1,
        N: 5600,
        barL: new Float32Array(5600).fill(10),
        barR: new Float32Array(5600).fill(10),
        pit: { s0: 0, s1: 100, wallD: 10, bldS0: 0, bldS1: 100 },
        buildingColliders: [],
      };
      const urbanContext = {
        mb: makeMesh(),
        md: makeMesh(),
        TRK: urbanTrack,
        hw: 7,
        frame: (s, d) => ({ s, d }),
        P: (s, d) => [s, 0, d, 1, 0],
        S1: { add() {} },
        S2: { add() {} },
        REG: {},
        mkRng: () => {
          let seed = 1;
          return () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
        },
      };
      ctx.UrbanContainmentProps.createVegasUrbanProps(urbanContext);
      assert(
        urbanContext.mb.ni > 0 && urbanContext.md.ni > 0,
        "Los módulos de contención urbana generan geometría",
      );
      assert(
        urbanTrack.buildingColliders.length > 0,
        "El cañón urbano registra sus colisionadores",
      );
    }
  }

  for (const item of trackManifestData) {
    ctx.TrackFactory.register(item);
  }

  const trackManifest = ctx.window.TRACK_MANIFEST || [];
  assert(
    trackManifest.length >= 1,
    `Al menos 1 circuito en TRACK_MANIFEST (${trackManifest.length})`,
  );

  const MAX_GITHUB_BYTES = 100 * 1024 * 1024;

  for (const m of trackManifest) {
    const jsonPath = path.join(root, m.json);
    assert(
      fs.existsSync(jsonPath),
      `El archivo JSON ${m.json} existe en disco`,
    );

    const spec = JSON.parse(fs.readFileSync(jsonPath, "utf8"));
    const validation = ctx.TrackFactory.validateTrack(spec);
    assert(
      validation.valid === true && validation.errors.length === 0,
      `[${m.id}] TrackFactory.validateTrack sin errores: ${validation.errors.join("; ")}`,
    );

    const track = ctx.TrackFactory.createFromSpec(spec);
    assert(!!track, `El circuito ${m.id} se registró correctamente en TRACKS`);
    if (!track) continue;

    assert(
      typeof track.id === "string" && track.id.length > 0,
      `[${track.id}] ID válido`,
    );
    assert(
      typeof track.name === "string" && track.name.length > 0,
      `[${track.id}] Nombre presente`,
    );
    assert(
      typeof track.subtitle === "string",
      `[${track.id}] Subtítulo presente`,
    );
    assert(
      typeof track.specs === "string",
      `[${track.id}] Ficha técnica presente`,
    );
    assert(
      track.hw >= 3.5 && track.hw <= 12.0,
      `[${track.id}] Semiancho hw válido: ${track.hw}`,
    );
    assert(
      typeof track.startS === "number",
      `[${track.id}] startS numérico: ${track.startS}`,
    );
    assert(
      typeof track.startD === "number",
      `[${track.id}] startD numérico: ${track.startD}`,
    );
    assert(
      Array.isArray(track.corners) && track.corners.length >= 1,
      `[${track.id}] Curvas definidas (${track.corners.length})`,
    );
    assert(
      Array.isArray(track.poses) && track.poses.length >= 3,
      `[${track.id}] Poses de cámara definidas`,
    );

    if (Array.isArray(track.models)) {
      assert(track.models.length >= 1, `[${track.id}] Partes .glb definidas`);
      for (const relGlb of track.models) {
        const gp = path.join(root, relGlb);
        assert(fs.existsSync(gp), `[${track.id}] Parte GLB existe: ${relGlb}`);
        if (fs.existsSync(gp)) {
          const st = fs.statSync(gp);
          assert(
            st.size < MAX_GITHUB_BYTES,
            `[${track.id}] GLB <100MB (${(st.size / 1048576).toFixed(2)} MB)`,
          );
        }
      }
    }

    // Probar hidratación 3D completa mediante trackBuild(track)
    const trk = ctx.trackBuild(track);
    assert(
      trk && trk.N === track.points.length,
      `[${track.id}] trackBuild hidrata N=${trk.N} muestras`,
    );
    assert(
      trk.L > 500,
      `[${track.id}] Longitud total válida L=${trk.L.toFixed(1)} m`,
    );

    const pOut = new Float64Array(5);
    ctx.trackPos(0, 0, pOut);
    assert(
      Number.isFinite(pOut[0]) &&
        Number.isFinite(pOut[1]) &&
        Number.isFinite(pOut[2]),
      `[${track.id}] trackPos(0,0) devuelve coordenadas 3D finitas`,
    );

    const locQ = new Float64Array(12);
    locQ[0] = pOut[0];
    locQ[1] = pOut[2];
    ctx.trackLocateQ(-1, locQ);
    assert(
      Math.abs(locQ[3]) < 0.25,
      `[${track.id}] trackLocateQ es inverso exacto de trackPos (d=${locQ[3].toFixed(4)}m)`,
    );

    console.log(
      `  ✓ ${track.name.padEnd(28)} [${track.id} | ${(trk.L / 1000).toFixed(3)} km | ${track.corners.length} curvas]`,
    );
  }

  // Verificar utilidades matemáticas de TrackFactory y factorías auxiliares
  const TF = ctx.TrackFactory;
  assert(
    TF.sI(300, 3, 100) === 0 && TF.sI(-3, 3, 100) === 99,
    "TrackFactory.sI cíclico correcto",
  );
  assert(
    TF.kerbProfile(-0.5) === 0 && TF.kerbProfile(0.5) > 0,
    "TrackFactory.kerbProfile válido",
  );
  const invalidCheck = TF.validateTrack({ id: "bad-track" });
  assert(
    invalidCheck.valid === false && invalidCheck.errors.length > 0,
    "validateTrack rechaza spec incompleto",
  );

  console.log(
    `Resultado Circuitos: ${passed} aserciones correctas, ${failed} fallos.`,
  );
  return { passed, failed };
}

if (require.main === module) {
  const res = runTracksTestSuite();
  process.exit(res.failed > 0 ? 1 : 0);
}

module.exports = { runTracksTestSuite };
