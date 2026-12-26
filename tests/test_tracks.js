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
    fs.readFileSync(path.join(root, "engine/ac-track-ground.js"), "utf8") +
    "\n" +
    fs.readFileSync(path.join(root, "engine/ac-track-queries.js"), "utf8") +
    "\n" +
    fs.readFileSync(path.join(root, "engine/ac-track-runtime.js"), "utf8") +
    "\n" +
    fs.readFileSync(path.join(root, "engine/ac-dds-loader.js"), "utf8") +
    "\n" +
    fs.readFileSync(path.join(root, "engine/textured-mesh-set.js"), "utf8") +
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
    fs.readFileSync(path.join(root, "engine/atlas-sprites-head.js"), "utf8") +
    "\n" +
    fs.readFileSync(path.join(root, "engine/atlas-sprites.js"), "utf8");
  const atlasFactoryCode =
    fs.readFileSync(path.join(root, "engine/atlas-factory-brands.js"), "utf8") +
    "\n" +
    fs.readFileSync(path.join(root, "engine/atlas-factory.js"), "utf8");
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
  const meshBuilderCode =
    fs.readFileSync(path.join(root, "engine/mesh.js"), "utf8") +
    "\n" +
    fs.readFileSync(path.join(root, "engine/mesh-primitives.js"), "utf8");
  const trackManifestData = JSON.parse(
    fs.readFileSync(path.join(root, "models/tracks/manifest.json"), "utf8"),
  );
  const treeManifestData = JSON.parse(
    fs.readFileSync(path.join(root, "models/trees/manifest.json"), "utf8"),
  );
  const standManifestData = JSON.parse(
    fs.readFileSync(path.join(root, "models/stands/manifest.json"), "utf8"),
  );
  const pitBuildingManifestData = JSON.parse(
    fs.readFileSync(path.join(root, "models/pit-buildings/manifest.json"), "utf8"),
  );
  const paddockConfigData = JSON.parse(
    fs.readFileSync(path.join(root, "config/paddock.json"), "utf8"),
  );

  const ctx = {
    window: {
      TRACK_MANIFEST: trackManifestData,
      TRACK_LIST: trackManifestData.map((t) => t.json),
      __CFG_PADDOCK: paddockConfigData,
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
    meshBuilderCode,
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

  const treeIds = new Set(treeManifestData.map((tree) => tree.id));
  assert(treeManifestData.length >= 4, "Al menos cuatro modelos de árbol en el catálogo");
  for (const entry of treeManifestData) {
    const treePath = path.join(root, entry.json);
    assert(
      fs.existsSync(treePath),
      `El archivo del modelo de árbol ${entry.json} existe`,
    );
    if (!fs.existsSync(treePath)) continue;
    const tree = JSON.parse(fs.readFileSync(treePath, "utf8"));
    assert(
      tree.id === entry.id &&
        tree.type === "procedural-tree" &&
        Number.isFinite(tree.seed) &&
        Number.isFinite(tree.params?.H) &&
        tree.params.H > 0,
      `[${entry.id}] Definición válida para un arquetipo de árbol`,
    );
    const generated = ctx.VegetationFactory.vegGenTree(tree.params, tree.seed);
    assert(
      generated.nv > 0 && generated.ni > 0,
      `[${entry.id}] El generador produce geometría de árbol`,
    );
  }

  const standIds = new Set(standManifestData.map((stand) => stand.id));
  assert(standManifestData.length > 0, "El catálogo de gradas no está vacío");
  for (const entry of standManifestData) {
    const standPath = path.join(root, entry.json);
    assert(
      fs.existsSync(standPath),
      `El archivo del modelo de grada ${entry.json} existe`,
    );
    if (!fs.existsSync(standPath)) continue;
    const stand = JSON.parse(fs.readFileSync(standPath, "utf8"));
    assert(
      stand.id === entry.id &&
        stand.type === "procedural-grandstand" &&
        (stand.generator === "standard" || stand.generator === "modular") &&
        Number.isInteger(stand.params?.nRows) &&
        stand.params.nRows > 0,
      `[${entry.id}] Definición válida para un modelo procedural de grada`,
    );
    const MeshBuilder = vm.runInContext("MeshBuilder", ctx);
    const standMesh = new MeshBuilder();
    const seatMesh = new MeshBuilder();
    ctx.GrandstandProps.createGrandstand(
      { mb: standMesh, md: seatMesh },
      stand.params,
    );
    assert(
      standMesh.ni > 0 && seatMesh.ni > 0,
      `[${entry.id}] El generador produce geometría de grada y asientos`,
    );
  }

  const pitBuildingIds = new Set(
    pitBuildingManifestData.map((building) => building.id),
  );
  assert(
    pitBuildingManifestData.length > 0,
    "El catálogo de edificios de boxes no está vacío",
  );
  for (const entry of pitBuildingManifestData) {
    const modelPath = path.join(root, entry.json);
    assert(
      fs.existsSync(modelPath),
      `El archivo del modelo de boxes ${entry.json} existe`,
    );
    if (!fs.existsSync(modelPath)) continue;
    const building = JSON.parse(fs.readFileSync(modelPath, "utf8"));
    assert(
      building.id === entry.id &&
        building.type === "procedural-pit-building" &&
        building.generator === "standard" &&
        Number.isInteger(building.params?.nBays) &&
        building.params.nBays > 0,
      `[${entry.id}] Definición válida para un modelo procedural de boxes`,
    );
    const MeshBuilder = vm.runInContext("MeshBuilder", ctx);
    const buildingMesh = new MeshBuilder();
    const detailMesh = new MeshBuilder();
    ctx.PaddockProps.createPitBuilding(
      {
        mb: buildingMesh,
        md: detailMesh,
        TRK: { pit: {} },
      },
      { ...building.params, s0: -620, s1: 0, d0: 31, d1: 47, rng: () => 0.5 },
    );
    assert(
      buildingMesh.ni > 0,
      `[${entry.id}] El generador produce geometría de boxes`,
    );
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
    if (Array.isArray(spec.treeModels)) {
      for (const treeId of spec.treeModels) {
        assert(
          treeIds.has(treeId),
          `[${spec.id}] Modelo de árbol registrado: ${treeId}`,
        );
      }
    }
    if (spec.standModel) {
      assert(
        standIds.has(spec.standModel),
        `[${spec.id}] Modelo de grada registrado: ${spec.standModel}`,
      );
    }
    if (spec.pitBuildingModel) {
      assert(
        pitBuildingIds.has(spec.pitBuildingModel),
        `[${spec.id}] Modelo de boxes registrado: ${spec.pitBuildingModel}`,
      );
      assert(
        Number.isFinite(spec.pit?.bldS0) &&
          Number.isFinite(spec.pit?.bldS1) &&
          Number.isFinite(spec.pit?.bldD0) &&
          Number.isFinite(spec.pit?.bldD1),
        `[${spec.id}] Dimensiones de colocación del edificio de boxes`,
      );
    }
    if (Number.isFinite(spec.pit?.commitS)) {
      assert(
        Number.isFinite(spec.pit.commitD) && spec.pit.commitD >= 0,
        `[${spec.id}] La distancia lateral de compromiso es positiva`,
      );
      const trackL = spec.points.length * (spec.ds || 4);
      const pitOff = (v) => (((v - spec.pit.entryS) % trackL) + trackL) % trackL;
      const oCommit = pitOff(spec.pit.commitS);
      const oLane0 = pitOff(spec.pit.laneS0);
      const oLane1 = pitOff(spec.pit.laneS1);
      const oExit = pitOff(spec.pit.exitS);
      assert(
        oCommit >= 0 &&
          oCommit < oLane0 &&
          oLane0 < oLane1 &&
          oLane1 < oExit,
        `[${spec.id}] Entrada, compromiso y salida del pitlane están ordenados`,
      );
    }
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
