"use strict";
/**
 * config-loader.js - Cargador centralizado de configuración JSON (config/manifest.json).
 * Carga todos los archivos config/**\/*.json en window.__CFG_* tanto en navegador como en Node.js
 * y permite acceder con ConfigLoader.get(...) / ConfigLoader.val(...) a valores con { value, desc }.
 */
(() => {
  const _targets = new Map();
  const _valCache = new WeakMap();
  const _MISS = Symbol("cfg_miss");
  let _loadPromise = null;
  let _loaded = false;

  function _cacheVer() {
    return typeof window !== "undefined" && window.CACHE_VERSION
      ? "?v=" + encodeURIComponent(window.CACHE_VERSION)
      : "";
  }

  function _mergeInto(globalKey, data) {
    if (!data || typeof data !== "object") return;
    if (typeof window !== "undefined") {
      if (!window[globalKey] || typeof window[globalKey] !== "object") {
        window[globalKey] = {};
      }
      Object.assign(window[globalKey], data);
      _valCache.delete(window[globalKey]);
    }
    const t = _targets.get(globalKey);
    if (t && t !== (typeof window !== "undefined" ? window[globalKey] : null)) {
      Object.assign(t, data);
      _valCache.delete(t);
    }
  }

  /**
   * Obtiene (y registra) el objeto vivo de configuración para un globalKey (ej. '__CFG_GAME_AI').
   * En Node.js hace require() síncrono del fallbackPath; en navegador devuelve un objeto
   * mutable que se rellena en cuanto ConfigLoader.loadAll() resuelve.
   */
  function get(globalKey, fallbackNodePath) {
    if (typeof window !== "undefined" && window[globalKey]) {
      _targets.set(globalKey, window[globalKey]);
      return window[globalKey];
    }
    if (typeof require === "function" && fallbackNodePath) {
      try {
        const loaded = require(fallbackNodePath);
        if (loaded && typeof loaded === "object") {
          _targets.set(globalKey, loaded);
          if (typeof window !== "undefined") window[globalKey] = loaded;
          return loaded;
        }
      } catch (e) {}
    }
    if (_targets.has(globalKey)) return _targets.get(globalKey);
    const box = {};
    _targets.set(globalKey, box);
    if (typeof window !== "undefined") window[globalKey] = box;
    return box;
  }

  /**
   * Extrae un valor de configuración siguiendo una ruta con puntos (ej. 'overtake.maxDist'),
   * desenvolviendo automáticamente objetos con esquema { value, desc }.
   */
  function val(cfgObj, dotPath, fallback) {
    if (!cfgObj || typeof cfgObj !== "object") return fallback;
    let map = _valCache.get(cfgObj);
    if (!map) {
      map = new Map();
      _valCache.set(cfgObj, map);
    }
    const key = typeof dotPath === "string" ? dotPath : String(dotPath);
    if (map.has(key)) {
      const cached = map.get(key);
      return cached === _MISS ? fallback : cached;
    }
    const parts = key.split(".");
    let cur = cfgObj;
    for (let i = 0; i < parts.length; i++) {
      if (cur == null || typeof cur !== "object") {
        map.set(key, _MISS);
        return fallback;
      }
      cur = cur[parts[i]];
    }
    if (cur == null) {
      map.set(key, _MISS);
      return fallback;
    }
    const resolved = typeof cur === "object" && "value" in cur ? cur.value : cur;
    map.set(key, resolved);
    return resolved;
  }

  /**
   * Carga todos los JSON declarados en config/manifest.json en paralelo.
   */
  async function loadAll() {
    if (_loadPromise) return _loadPromise;
    _loadPromise = (async () => {
      if (typeof fetch !== "function") {
        _loaded = true;
        return;
      }
      const ver = _cacheVer();
      let manifest = null;
      try {
        const res = await fetch("config/manifest.json" + ver);
        if (res.ok) manifest = await res.json();
      } catch (e) {
        globalThis.Logger?.warn("[config-loader] No se pudo cargar config/manifest.json:", e);
      }
      const entries = (manifest && Array.isArray(manifest.files)) ? manifest.files : [];
      await Promise.all(
        entries.map(async (entry) => {
          if (!entry || !entry.path || !entry.global) return;
          try {
            const r = await fetch(entry.path + ver);
            if (!r.ok) return;
            const json = await r.json();
            _mergeInto(entry.global, json);
          } catch (e) {}
        }),
      );
      _loaded = true;
    })();
    return _loadPromise;
  }

  const ConfigLoader = {
    get,
    val,
    loadAll,
    isLoaded: () => _loaded,
  };

  if (typeof globalThis !== "undefined") {
    globalThis.ConfigLoader = ConfigLoader;
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = ConfigLoader;
  }
})();
