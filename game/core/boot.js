"use strict";
// Carga paralela de manifiestos, modelos, circuito e inicialización WebGPU
async function loadManifests() {
  if (typeof ConfigLoader !== "undefined" && typeof ConfigLoader.loadAll === "function") {
    await ConfigLoader.loadAll();
  }
  if (typeof window !== "undefined" && window.__manifestPromise) {
    await window.__manifestPromise;
  }
  if (
    typeof window !== "undefined" &&
    (!window.CAR_MANIFEST || window.CAR_MANIFEST.length === 0)
  ) {
    try {
      const resC = await fetch("models/cars/manifest.json");
      const rawManifest = await resC.json();
      window.CAR_MANIFEST = (rawManifest || []).filter(
        (c) => c.active !== "no" && c.active !== false,
      );
    } catch (e) {
      globalThis.Logger?.warn("[main] Fallo al cargar cars/manifest.json:", e);
    }
    window.CAR_LIST = (window.CAR_MANIFEST || []).map((c) => c.json);
    if (typeof CARS !== "undefined") {
      for (const item of window.CAR_MANIFEST || []) CARS.register(item);
    }
  }
  if (
    typeof window !== "undefined" &&
    (!window.TRACK_MANIFEST || window.TRACK_MANIFEST.length === 0)
  ) {
    try {
      const resT = await fetch("models/tracks/manifest.json");
      const rawT = await resT.json();
      window.TRACK_MANIFEST = (rawT || []).filter(
        (t) => t.active !== "no" && t.active !== false,
      );
    } catch (e) {
      globalThis.Logger?.warn("[main] Fallo al cargar tracks/manifest.json:", e);
    }
    window.TRACK_LIST = (window.TRACK_MANIFEST || []).map((t) => t.json);
    for (const item of window.TRACK_MANIFEST || []) {
      if (
        typeof TrackFactory !== "undefined" &&
        typeof TrackFactory.register === "function"
      ) {
        TrackFactory.register(item);
      } else if (typeof TRACKS !== "undefined") {
        TRACKS.register(item);
      }
    }
  }
  if (
    typeof VegetationFactory !== "undefined" &&
    typeof VegetationFactory.loadTreeModels === "function"
  ) {
    try {
      const models = await VegetationFactory.loadTreeModels();
      if (typeof window !== "undefined") window.TREE_MODELS = models;
    } catch (e) {
      if (typeof window !== "undefined") window.TREE_MODELS = [];
      globalThis.Logger?.warn("[main] Fallo al cargar models/trees/manifest.json:", e);
    }
  }
  if (
    typeof GrandstandProps !== "undefined" &&
    typeof GrandstandProps.loadModels === "function"
  ) {
    try {
      const models = await GrandstandProps.loadModels();
      if (typeof window !== "undefined") window.STAND_MODELS = models;
    } catch (e) {
      if (typeof window !== "undefined") window.STAND_MODELS = [];
      globalThis.Logger?.warn("[main] Fallo al cargar models/stands/manifest.json:", e);
    }
  }
  if (
    typeof PaddockProps !== "undefined" &&
    typeof PaddockProps.loadPitBuildingModels === "function"
  ) {
    try {
      const models = await PaddockProps.loadPitBuildingModels();
      if (typeof window !== "undefined") window.PIT_BUILDING_MODELS = models;
    } catch (e) {
      if (typeof window !== "undefined") window.PIT_BUILDING_MODELS = [];
      globalThis.Logger?.warn(
        "[main] Fallo al cargar models/pit-buildings/manifest.json:",
        e,
      );
    }
  }
  if (typeof fetch === "function") {
    const ver =
      typeof window !== "undefined" && window.CACHE_VERSION
        ? "?v=" + encodeURIComponent(window.CACHE_VERSION)
        : "";
    const loadJsonModelCatalog = async (manifestUrl, globalKey) => {
      try {
        const res = await fetch(manifestUrl + ver);
        if (!res.ok) return;
        const manifest = await res.json();
        const active = Array.isArray(manifest)
          ? manifest.filter((e) => e && e.active !== false && e.active !== "no")
          : [];
        const models = (
          await Promise.all(
            active.map(async (entry) => {
              if (!entry || typeof entry.json !== "string") return null;
              const sep = entry.json.includes("?") ? "&" : "?";
              const r = await fetch(entry.json + (ver ? sep + ver.slice(1) : ""));
              return r.ok ? r.json() : null;
            }),
          )
        ).filter(Boolean);
        if (typeof window !== "undefined") window[globalKey] = models;
      } catch (e) {
        if (typeof window !== "undefined") window[globalKey] = [];
        globalThis.Logger?.warn(`[main] Fallo al cargar ${manifestUrl}:`, e);
      }
    };
    await Promise.all([
      loadJsonModelCatalog("models/lightning/manifest.json", "LIGHTNING_MODELS"),
      loadJsonModelCatalog("models/bridges/manifest.json", "BRIDGE_MODELS"),
      loadJsonModelCatalog("models/signage/manifest.json", "SIGNAGE_MODELS"),
      loadJsonModelCatalog("models/paddock/manifest.json", "PADDOCK_MODELS"),
      loadJsonModelCatalog("models/fences/manifest.json", "FENCE_MODELS"),
      loadJsonModelCatalog("models/crowd/manifest.json", "CROWD_MODELS"),
    ]);
  }
}

async function bootSimulation(autoDrive) {
  if (bootSimulation._promise) {
    await bootSimulation._promise;
    if (autoDrive && GAME.ui && GAME.ready) {
      sndStart();
      uiDrive();
    }
    return;
  }
  if (GAME.ready && typeof G !== "undefined" && G.dev) {
    if (autoDrive && GAME.ui) {
      sndStart();
      uiDrive();
    }
    return;
  }
  bootSimulation._promise = (async () => {
  try {
    if (typeof I18N !== "undefined" && I18N.ready) await I18N.ready;
    setMsg("Cargando simulación…");
    setLoadingProgress(2, "loading_init_gpu", "Preparando recursos…");

    const carManifest =
      (typeof window !== "undefined" && window.CAR_MANIFEST) || [];
    const saved = GAME.ui ? loadSelection() : {};
    const reqCarId =
      (typeof UI !== "undefined" && UI.selCar) ||
      (typeof Q !== "undefined" ? Q.get("car") : null) ||
      saved.car;
    const activeCarEntry =
      (typeof window !== "undefined" && window.__activeCarEntry) ||
      (reqCarId && carManifest.find((c) => c.id === reqCarId)) ||
      carManifest[0];

    const sessionParam = typeof Q !== "undefined" ? Q.get("session") : null;
    const sessionMode =
      sessionParam === "quali" || sessionParam === "practice"
        ? sessionParam
        : typeof window !== "undefined" && typeof window.__sessionMode === "string"
          ? window.__sessionMode
          : saved.sessionMode === "quali" || saved.sessionMode === "practice"
            ? saved.sessionMode
            : "race";
    GAME.sessionMode = sessionMode;
    const gridSlotParam = typeof Q !== "undefined" ? Q.get("gridSlot") : null;
    GAME.qualiGridSlot =
      gridSlotParam !== null && Number.isFinite(parseInt(gridSlotParam, 10))
        ? Math.max(0, parseInt(gridSlotParam, 10))
        : null;

    // Configuración del rival IA: omitir carga de rivales si se arranca solo para el concesionario 3D o clasificación/práctica
    const rivalParam = typeof Q !== "undefined" ? Q.get("rival") : null;
    const rawRivalEnabled =
      typeof window !== "undefined" && window.__showroomBootNoRivals
        ? false
        : rivalParam !== null
          ? rivalParam === "1" || rivalParam === "true"
          : typeof window !== "undefined" &&
              typeof window.__rivalEnabled !== "undefined"
            ? window.__rivalEnabled
            : saved.rival !== false;
    const rivalEnabled =
      sessionMode === "quali" || sessionMode === "practice"
        ? false
        : rawRivalEnabled;
    GAME.rivalEnabled = rivalEnabled;
    GAME.savedRivalCount = Math.max(
      1,
      Math.min(
        29,
        (typeof window !== "undefined" && window.__rivalCount) ||
          saved.rivalCount ||
          5,
      ),
    );

    const ghostParam = typeof Q !== "undefined" ? Q.get("ghost") : null;
    const ghostEnabled =
      !rivalEnabled &&
      (ghostParam !== null
        ? ghostParam !== "0" && ghostParam !== "false"
        : typeof window !== "undefined" &&
            typeof window.__ghostEnabled !== "undefined"
          ? !!window.__ghostEnabled
          : saved.ghost !== false);
    GAME.ghostEnabled = ghostEnabled;

    const rivalCountParam =
      typeof Q !== "undefined"
        ? parseInt(Q.get("rivals") || Q.get("rivalCount"), 10)
        : null;
    const rivalCount = rivalEnabled
      ? Math.max(
          1,
          Math.min(
            30,
            rivalCountParam ||
              (typeof window !== "undefined" && window.__rivalCount) ||
              saved.rivalCount ||
              1,
          ),
        )
      : 0;
    GAME.rivalCount = rivalCount;

    // Selección de rivales de la parrilla
    let rivalEntries = [];
    if (rivalEnabled) {
      rivalEntries =
        (typeof window !== "undefined" && window.__rivalCarEntries) || [];
      if (rivalEntries.length === 0 && carManifest.length > 0) {
        const availableRivals = carManifest.filter(
          (c) => !activeCarEntry || c.id !== activeCarEntry.id,
        );
        const pool = availableRivals.length > 0 ? availableRivals : carManifest;
        const reqRivalCarId =
          (typeof Q !== "undefined" ? Q.get("rivalCar") : null) ||
          saved.rivalCar;
        let chosenRival =
          reqRivalCarId && carManifest.find((c) => c.id === reqRivalCarId);
        if (
          !chosenRival ||
          (activeCarEntry && chosenRival.id === activeCarEntry.id)
        ) {
          chosenRival = pool[Math.floor(Math.random() * pool.length)];
        }
        rivalEntries = [];
        if (chosenRival) rivalEntries.push(chosenRival);
        for (
          let i = 0;
          i < pool.length && rivalEntries.length < rivalCount;
          i++
        ) {
          if (pool[i].id !== chosenRival.id) rivalEntries.push(pool[i]);
        }
        for (
          let i = 0;
          i < carManifest.length && rivalEntries.length < rivalCount;
          i++
        ) {
          if (!rivalEntries.some((r) => r.id === carManifest[i].id))
            rivalEntries.push(carManifest[i]);
        }
        if (typeof window !== "undefined") {
          window.__rivalCarEntries = rivalEntries;
          window.__rivalCarId = chosenRival ? chosenRival.id : null;
        }
      } else if (rivalEntries.length === 0) {
        const fallbackRival =
          carManifest.find(
            (c) => !activeCarEntry || c.id !== activeCarEntry.id,
          ) || carManifest[0];
        if (fallbackRival) rivalEntries = [fallbackRival];
      }
    }

    const trackManifest =
      (typeof window !== "undefined" && window.TRACK_MANIFEST) || [];
    const reqTrackId =
      (typeof UI !== "undefined" && UI.selTrack) ||
      (typeof Q !== "undefined" ? Q.get("track") : null) ||
      saved.track;
    const activeTrackEntry =
      (typeof window !== "undefined" && window.__activeTrackEntry) ||
      (reqTrackId && trackManifest.find((t) => t.id === reqTrackId)) ||
      trackManifest[0];

    // Carga en PARALELO de coche activo, rivales y circuito
    const loadCarSpec = async (entry) => {
      if (!entry || (CARS.byId[entry.id] && CARS.byId[entry.id].build)) return;
      if (
        typeof CarFactory !== "undefined" &&
        typeof CarFactory.loadFromJSON === "function"
      ) {
        await CarFactory.loadFromJSON(entry.json);
      } else {
        const res = await fetch(encodeURI(entry.json));
        const spec = await res.json();
        if (
          typeof CarFactory !== "undefined" &&
          typeof CarFactory.createFromSpec === "function"
        ) {
          CarFactory.createFromSpec(spec);
        } else {
          CARS.register(spec);
        }
      }
    };

    const loadTrackSpec = async (entry) => {
      if (!entry || (TRACKS.byId[entry.id] && TRACKS.byId[entry.id].points))
        return;
      if (
        typeof TrackFactory !== "undefined" &&
        typeof TrackFactory.loadFromJSON === "function"
      ) {
        await TrackFactory.loadFromJSON(entry.json);
      } else {
        const res = await fetch(encodeURI(entry.json));
        const spec = await res.json();
        if (
          typeof TrackFactory !== "undefined" &&
          typeof TrackFactory.createFromSpec === "function"
        ) {
          TrackFactory.createFromSpec(spec);
        } else {
          TRACKS.register(spec);
        }
      }
    };

    const tasks = [];
    if (activeCarEntry) tasks.push(loadCarSpec(activeCarEntry));
    for (const rEntry of rivalEntries) tasks.push(loadCarSpec(rEntry));
    if (activeTrackEntry) tasks.push(loadTrackSpec(activeTrackEntry));

    if (tasks.length > 0) {
      let done = 0;
      const total = tasks.length;
      await setLoadingProgressAsync(
        5,
        "loading_init_gpu",
        `Descargando modelos y circuito (0/${total})…`,
      );
      await Promise.all(
        tasks.map((p) =>
          p.then(() => {
            done++;
            const pct = 5 + Math.round((done / total) * 15);
            setLoadingProgress(
              pct,
              "loading_init_gpu",
              `Descargando modelos y circuito (${done}/${total})…`,
            );
          }),
        ),
      );
    }

    // Selecciona el coche y circuito activos (?car=<id>&track=<id>, última selección o predeterminados)
    const activeCar = CARS.select(
      activeCarEntry ? activeCarEntry.id : reqCarId,
    );
    const activeTrack = TRACKS.select(
      activeTrackEntry ? activeTrackEntry.id : reqTrackId,
    );

    if (activeCar && activeTrack) {
      updateLoadingHeader(activeCar.name, activeTrack.name);
    }
    setLoadingProgress(10, "loading_init_gpu", "Inicializando WebGPU…");
    await new Promise((r) => setTimeout(r, 16));
    GAME.rivalCount = rivalCount;

    const lapsParam =
      typeof Q !== "undefined"
        ? parseInt(Q.get("laps") || Q.get("totalLaps"), 10)
        : null;
    const totalLaps = Math.max(
      1,
      Math.min(
        50,
        lapsParam ||
          (typeof window !== "undefined" && window.__totalLaps) ||
          saved.totalLaps ||
          3,
      ),
    );
    GAME.totalLaps = totalLaps;

    const nightParam = typeof Q !== "undefined" ? Q.get("night") : null;
    const isNight =
      nightParam !== null
        ? nightParam === "1" || nightParam === "true"
        : typeof window !== "undefined" && typeof window.__nightMode === "boolean"
          ? window.__nightMode
          : !!saved.night;
    GAME.night = isNight;
    if (typeof window !== "undefined") window.__nightMode = isNight;

    const weatherParam = typeof Q !== "undefined" ? Q.get("weather") : null;
    const isWet =
      weatherParam !== null
        ? weatherParam === "wet" || weatherParam === "rain" || weatherParam === "1"
        : typeof window !== "undefined" && typeof window.__weather === "string"
          ? window.__weather === "wet"
          : saved.weather === "wet";
    GAME.weather = isWet ? "wet" : "dry";
    GAME.trackGrip = isWet ? 0.97 : 0.97; // Green (97%) -> Fast (98.5%) -> Optimum (100%)
    GAME.trackRubberKm = 0;
    if (typeof window !== "undefined") window.__weather = GAME.weather;

    if (rivalEnabled) {
      const rivalId =
        (typeof window !== "undefined" && window.__rivalCarId) ||
        (typeof Q !== "undefined" && Q.get("rivalCar")) ||
        saved.rivalCar;
      const rivalCar = CARS.get(rivalId);
      if (rivalCar && rivalCar !== activeCar) {
        CARS.selectRival(rivalCar.id);
      } else {
        const other = CARS.list.find(
          (c) => c.id !== activeCar.id && typeof c.build === "function",
        );
        if (other) {
          CARS.selectRival(other.id);
        } else if (activeCar) {
          CARS.selectRival(activeCar.id);
        }
      }
    } else {
      CARS.rival = null;
    }

    applyCarPhysics(activeCar);

    setLoadingProgress(15, "loading_init_gpu", "Inicializando WebGPU…");
    await gpuInit();
    await new Promise((r) => setTimeout(r, 16));

    setLoadingProgress(
      30,
      "loading_build_track",
      "Generando trazado y relieve…",
    );
    if (typeof trackBuild === "function") trackBuild(activeTrack);
    if (typeof heightFieldBuild === "function") heightFieldBuild();
    if (typeof worldMapBuild === "function") worldMapBuild();
    if (typeof aiBuild === "function" && typeof TRK !== "undefined" && TRK && TRK.N) aiBuild();
    if (typeof hudLayout === "function" && typeof HUD !== "undefined" && HUD.cm)
      hudLayout();
    rendererInit();
    if (
      typeof buildProceduralTrackWorld === "function" &&
      activeTrack &&
      Array.isArray(activeTrack.points) &&
      (!Array.isArray(activeTrack.models) || activeTrack.models.length === 0)
    ) {
      buildProceduralTrackWorld(activeTrack);
    } else if (
      typeof buildTrackReusableModels === "function" &&
      activeTrack &&
      (activeTrack.pitBuildingModel || Array.isArray(activeTrack.crowdModels))
    ) {
      buildTrackReusableModels(activeTrack);
    }
    await skyInit();
    await new Promise((r) => setTimeout(r, 16));

    if (GAME.mode === "test") buildTestScene();
    if (GAME.mode === "placeholder") {
      buildPlaceholderWorld();
      GAME.init = () => {
        const p = trackPos(40, 0, new Float64Array(5));
        setCamera(
          p[0] - 12,
          p[1] + 3,
          p[2] + 4,
          p[0] + 30,
          p[1] + 1,
          p[2],
          0.9,
        );
        R.cube.pos.set([p[0], p[1] + 1.2, p[2]]);
      };
    }

    setLoadingProgress(
      45,
      "loading_build_car",
      "Construyendo bólido y rivales…",
    );
    // Construye el coche activo antes del resto de la escena
    if (activeCar && typeof activeCar.build === "function") {
      await activeCar.build();
      activeCar.built = true;
      if (GAME.mode === "car") {
        buildTestGround();
        GAME.init = () => {
          setCamera(3.3, 1.25, -3.6, 0.1, 0.62, 0, 0.5);
          R.cube.pos.set([0, 0.9, 0]);
        };
        window.__car = activeCar;
      }
    }
    // Instancia el coche fantasma (clon ligero sin colisiones) solo cuando se corre sin rivales
    if (
      !rivalEnabled &&
      ghostEnabled &&
      activeCar &&
      typeof cloneCarModelForGrid === "function"
    ) {
      CARS.ghost = cloneCarModelForGrid(activeCar, "ghost");
    } else {
      CARS.ghost = null;
    }
    if (
      typeof GhostSystem !== "undefined" &&
      typeof GhostSystem.init === "function"
    ) {
      GhostSystem.init(
        (activeTrack && activeTrack.id) || "",
        (activeCar && activeCar.id) || "",
      );
    }
    // Construye todos los coches rivales registrados en CARS.list
    if (rivalEnabled && CARS.list && CARS.list.length > 0) {
      const pendingRivals = CARS.list.filter(
        (c) => c && typeof c.build === "function" && !c.built,
      );
      for (let ri = 0; ri < pendingRivals.length; ri++) {
        const c = pendingRivals[ri];
        const pct =
          45 + Math.round(((ri + 1) / Math.max(1, pendingRivals.length)) * 10);
        await setLoadingProgressAsync(
          pct,
          "loading_build_car",
          `Construyendo rival ${ri + 1}/${pendingRivals.length} (${c.name || c.id})…`,
        );
        await c.build();
        c.built = true;
      }
    }
    await new Promise((r) => setTimeout(r, 16));

    setLoadingProgress(
      55,
      "loading_build_world",
      "Construyendo pista, vegetación y entorno…",
    );
    if (typeof fetch === "function") {
      const ver =
        typeof window !== "undefined" && window.CACHE_VERSION
          ? "?v=" + window.CACHE_VERSION
          : "";
      const [pCfg, gCfg] = await Promise.all([
        fetch("config/paddock.json" + ver)
          .then((r) => r.json())
          .catch(() => null),
        fetch("config/grandstands.json" + ver)
          .then((r) => r.json())
          .catch(() => null),
      ]);
      if (typeof window !== "undefined") {
        if (pCfg) window.__CFG_PADDOCK = pCfg;
        if (gCfg) window.__CFG_GRANDSTANDS = gCfg;
      }
    }
    const nBuild = BUILD.length;
    for (let i = 0; i < nBuild; i++) {
      await BUILD[i]();
      const p = 55 + Math.round(((i + 1) / Math.max(1, nBuild)) * 22);
      setLoadingProgress(
        p,
        "loading_build_world",
        "Construyendo pista, vegetación y entorno…",
      );
      await new Promise((r) => setTimeout(r, 16));
    }
    await Promise.all(R.pending);
    if (G.lastErr) throw new Error(G.lastErr);

    setLoadingProgress(
      80,
      "loading_shadows",
      "Generando mapas de sombras estáticas…",
    );
    perfInit();
    renderStaticShadow();
    if (GAME.init) GAME.init();
    else {
      setCamera(6, 2.2, 7, 0, 0.6, 0, 0.9);
      R.cube.pos.set([0, 1.2, 0]);
    }

    setLoadingProgress(
      88,
      "loading_cubemap",
      "Calculando armónicos esféricos y reflejos…",
    );
    // Inicializa el cubemap ambiental y calcula armónicos esféricos solares y de entorno
    for (let k = 0; k < 2; k++) {
      for (let i = 0; i < 6; i++) renderFrame();
      await computeSH();
    }

    if (GAME.prewarm) {
      setLoadingProgress(
        94,
        "loading_prewarm",
        "Precalentando shaders y calibrando…",
      );
      const worst = await GAME.prewarm();
      await computeSH();
      // Cadencia: a 120 Hz solo quedan 8,3 ms por frame. Si la vista más pesada no cabe con holgura, los frames se encolan
      // en la GPU y el tiempo de frame oscila; en ese caso el juego corre estable a 60 fps (un frame cada dos
      // del monitor de 120 Hz). ?hz=120 o ?hz=60 fuerza la elección.
      GAME.gpuWorstMs = worst;
      GAME.minFrameMs = Q.get("hz") === "60" ? 14.6 : 0;
    }
    for (let i = 0; i < 8; i++) renderFrame();
    R.cam.first = true;

    setLoadingProgress(100, "loading_ready", "¡Listo para competir!");
    await new Promise((r) => setTimeout(r, 180));

    setMsg("");
    const hint = document.getElementById("hint");
    if (hint)
      setTimeout(() => {
        hint.style.opacity = 0;
      }, 9000);
    if (GAME.ui && !UI.el) uiInit();
    GAME.ready = true;
    if (autoDrive && GAME.ui) {
      sndStart();
      uiDrive();
    }
    if (!GAME.capture) requestAnimationFrame(rafLoop);
  } catch (e) {
    setMsg("Error: " + e.message);
    globalThis.Logger?.error(e);
    GAME.error = e.message;
  } finally {
    bootSimulation._promise = null;
  }
  })();
  return bootSimulation._promise;
}
