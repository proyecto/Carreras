"use strict";
/**
 * boot-manifests.js - Carga de manifiestos de recursos y fase final de construcción de escena.
 * Responsabilidad Única (SRP):
 * - Cargar en paralelo los manifiestos JSON de coches, circuitos, vegetación, gradas y props.
 * - Construir el coche activo, rivales, mundo (BUILD), sombras estáticas, cubemap SH y prewarm GPU.
 */

/**
 * Carga en paralelo todos los manifiestos de configuración y catálogos de modelos 3D.
 * @returns {Promise<void>} Promesa resuelta al completar la carga de manifiestos.
 */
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

/**
 * Ejecuta la fase final del arranque: construcción de coches, mundo, sombras, cubemap SH y prewarm.
 * @param {{ activeCar: any, activeTrack: any, rivalEnabled: boolean, ghostEnabled: boolean, autoDrive: boolean, setLoadingProgress: Function, setLoadingProgressAsync: Function }} opts - Opciones de escena.
 * @returns {Promise<void>} Promesa resuelta al iniciar el bucle principal.
 */
async function bootFinalizeScene(opts) {
  const {
    activeCar,
    activeTrack,
    rivalEnabled,
    ghostEnabled,
    autoDrive,
    setLoadingProgress,
    setLoadingProgressAsync,
  } = opts;

  setLoadingProgress(
    45,
    "loading_build_car",
    "Construyendo bólido y rivales…",
  );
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
        ? "?v=" + encodeURIComponent(window.CACHE_VERSION)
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
}
