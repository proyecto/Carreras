"use strict";
/**
 * bootstrap-loader.js
 * Carga en paralelo los parciales HTML (opciones, showroom, final de carrera),
 * los manifiestos de coches/circuitos y la cadena ordenada de scripts (config/scripts.json).
 */
(() => {
  const ver = window.CACHE_VERSION
    ? "?v=" + encodeURIComponent(window.CACHE_VERSION)
    : "";

  const PARTIALS = [
    ["slot-options", "partials/options.html"],
    ["slot-credits", "partials/credits.html"],
    ["slot-showroom", "partials/showroom.html"],
    ["slot-race-finish", "partials/race-finish.html"],
  ];

  let _resolveManifest = null;
  window.__manifestPromise = new Promise((resolve) => {
    _resolveManifest = resolve;
  });

  function _showBootError(msg) {
    const st = document.getElementById("loading-status");
    const info = document.getElementById("loading-car-track");
    const bar = document.getElementById("loading-bar");
    if (st) st.textContent = "Error: " + msg;
    if (info) info.textContent = "Comprueba WebGPU o la conexión de red";
    if (bar) bar.style.background = "#e62020";
  }

  function _registerManifests(tracks, cars) {
    const activeTracks = (tracks || []).filter(
      (t) => t.active !== "no" && t.active !== false,
    );
    window.TRACK_MANIFEST = activeTracks;
    window.TRACK_LIST = activeTracks.map((t) => t.json);
    const activeCars = (cars || []).filter(
      (c) => c.active !== "no" && c.active !== false,
    );
    window.CAR_MANIFEST = activeCars;
    window.CAR_LIST = activeCars.map((c) => c.json);
    if (
      typeof TrackFactory !== "undefined" &&
      typeof TrackFactory.register === "function"
    ) {
      for (const t of activeTracks) TrackFactory.register(t);
    } else if (typeof TRACKS !== "undefined") {
      for (const t of activeTracks) TRACKS.register(t);
    }
    if (typeof CARS !== "undefined") {
      for (const c of activeCars) CARS.register(c);
    }
  }

  async function _boot() {
    try {
      const [partialTexts, scriptsCfg, tracks, cars] = await Promise.all([
        Promise.all(
          PARTIALS.map(([, url]) =>
            fetch(url + ver).then((r) => {
              if (!r.ok) throw new Error("No se pudo cargar " + url);
              return r.text();
            }),
          ),
        ),
        fetch("config/scripts.json" + ver).then((r) => {
          if (!r.ok) throw new Error("No se pudo cargar config/scripts.json");
          return r.json();
        }),
        fetch("models/tracks/manifest.json" + ver)
          .then((r) => (r.ok ? r.json() : []))
          .catch(() => []),
        fetch("models/cars/manifest.json" + ver)
          .then((r) => (r.ok ? r.json() : []))
          .catch(() => []),
      ]);

      // 1. Montar los parciales HTML en sus slots exactos antes de ejecutar ningún script de UI
      for (let i = 0; i < PARTIALS.length; i++) {
        const slot = document.getElementById(PARTIALS[i][0]);
        if (slot) slot.outerHTML = partialTexts[i];
      }

      // 2. Inyectar scripts con async=false (descarga en paralelo, ejecución estrictamente en orden)
      const list = Array.isArray(scriptsCfg && scriptsCfg.scripts)
        ? scriptsCfg.scripts
        : [];
      let manifestsDone = false;
      const flushManifests = () => {
        if (manifestsDone) return;
        manifestsDone = true;
        _registerManifests(tracks, cars);
        if (_resolveManifest) _resolveManifest();
      };

      const target = document.body || document.head;
      for (let i = 0; i < list.length; i++) {
        const src = list[i];
        const s = document.createElement("script");
        s.src = src + ver;
        s.async = false;
        if (src === "engine/config-loader.js") {
          s.onload = () => {
            if (typeof ConfigLoader !== "undefined") ConfigLoader.loadAll();
          };
        } else if (src === "engine/track-factory.js") {
          s.onload = flushManifests;
        }
        s.onerror = () => _showBootError("Fallo cargando " + src);
        target.appendChild(s);
      }

      if (!list.includes("engine/track-factory.js")) {
        flushManifests();
      }
    } catch (err) {
      _showBootError((err && err.message) || "Fallo iniciando la aplicación");
      if (_resolveManifest) _resolveManifest();
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", _boot, { once: true });
  } else {
    _boot();
  }
})();
