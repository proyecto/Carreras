"use strict";
/**
 * logger.js - Clase centralizada de registro en consola.
 * Solo imprime mensajes cuando se activa el modo debug mediante la URL (?debug=1 / ?debug=true / ?debug)
 * o explícitamente vía Logger.setDebug(true).
 */
(() => {
  class AppLogger {
    constructor() {
      this._debug = this._detectDebugFromUrl();
    }

    _detectDebugFromUrl() {
      try {
        if (typeof location !== "undefined" && location.search) {
          const params = new URLSearchParams(location.search);
          const val = params.get("debug");
          if (val !== null) {
            const low = val.trim().toLowerCase();
            return low !== "0" && low !== "false" && low !== "off";
          }
        }
      } catch (_) {
        // Entorno sin URLSearchParams o sin location
      }
      return false;
    }

    isDebug() {
      return this._debug;
    }

    setDebug(enabled) {
      this._debug = Boolean(enabled);
    }

    _print(method, args) {
      if (!this._debug) return;
      if (typeof console !== "undefined" && typeof console[method] === "function") {
        console[method](...args);
      }
    }

    log(...args) {
      this._print("log", args);
    }

    info(...args) {
      this._print("info", args);
    }

    debug(...args) {
      this._print("debug", args);
    }

    warn(...args) {
      this._print("warn", args);
    }

    error(...args) {
      this._print("error", args);
    }
  }

  if (typeof globalThis !== "undefined") {
    globalThis.AppLogger = AppLogger;
    if (!globalThis.Logger) globalThis.Logger = new AppLogger();
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = { AppLogger, Logger: globalThis.Logger };
  }
})();
