"use strict";
/**
 * boot.js - Orquestador del arranque de la simulación WebGPU.
 * Responsabilidad Única (SRP):
 * - Inicializar el dispositivo WebGPU, seleccionar circuito/coche activos y configurar el entorno.
 * - Delegar la carga de manifiestos y la fase final de escena en boot-manifests.js.
 */

/**
 * Arranca la simulación WebGPU y prepara el circuito, vehículo y bucle de renderizado.
 * @param {boolean} autoDrive - Si es true, entra directamente en modo conducción al finalizar.
 * @returns {Promise<void>} Promesa del proceso de arranque.
 */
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
    const rawWeather =
      weatherParam !== null
        ? weatherParam
        : typeof window !== "undefined" && typeof window.__weather === "string"
          ? window.__weather
          : saved.weather || "dry";
    const resolvedWeather =
      rawWeather === "wet" || rawWeather === "rain" || rawWeather === "1"
        ? "wet"
        : rawWeather === "dynamic"
          ? "dynamic"
          : "dry";
    GAME.weather = resolvedWeather;
    GAME.trackGrip = 0.97; // Green (97%) -> Fast (98.5%) -> Optimum (100%)
    GAME.trackRubberKm = 0;
    if (typeof WeatherSystem !== "undefined") WeatherSystem.reset(resolvedWeather);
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

    await bootFinalizeScene({
      activeCar,
      activeTrack,
      rivalEnabled,
      ghostEnabled,
      autoDrive,
      setLoadingProgress,
      setLoadingProgressAsync,
    });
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
