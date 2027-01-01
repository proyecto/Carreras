"use strict";
/**
 * engine/solar-cycle.js
 * Ciclo solar progresivo y selector de hora del día (Amanecer, Mediodía, Hora Dorada, Atardecer, Noche, Dinámico).
 *
 * Responsabilidad Única (SRP):
 * - Calcular la dirección solar (R.sun) y el color atmosférico (R.sunCol) en función de la hora solar [0..24] sin alojar memoria por frame.
 * - Gestionar el modo de iluminación (tecla T) y activar automáticamente el modo nocturno/faros al caer el sol.
 */

const SolarCycle = (() => {
  const MODES = ["track", "golden", "dusk", "night", "dawn", "noon", "dynamic"];
  const LABELS = {
    track: "SOLAR: CIRCUITO",
    golden: "SOLAR: HORA DORADA",
    dusk: "SOLAR: ATARDECER",
    night: "SOLAR: NOCHE",
    dawn: "SOLAR: AMANECER",
    noon: "SOLAR: MEDIODÍA",
    dynamic: "SOLAR: CICLO DINÁMICO",
  };
  const PRESET_HOURS = {
    dawn: 6.6,
    noon: 12.8,
    golden: 17.6,
    dusk: 18.85,
    night: 22.0,
  };
  const STORAGE_KEY = "carreras_solar_mode";

  let _mode = "track";
  let _solarHour = 15.0; // [0..24]
  let _cycleSpeedHPerSec = 0.035; // ~1 hora solar cada 28 s en modo dinámico
  let _baseSaved = false;
  const _baseSun = new Float32Array(3);
  const _baseSunCol = new Float32Array(3);
  const _baseFogCol = new Float32Array(4);
  let _baseFogDensity = 0.0005;
  let _baseNight = false;

  /**
   * Carga el modo solar persistido en localStorage.
   * @returns {void}
   */
  function _loadSaved() {
    try {
      const saved =
        typeof localStorage !== "undefined" ? localStorage.getItem(STORAGE_KEY) : null;
      if (saved && MODES.indexOf(saved) >= 0) _mode = saved;
    } catch {
      /* sin localStorage en tests Node */
    }
  }
  _loadSaved();

  /**
   * Guarda la configuración solar original del circuito la primera vez que se ejecuta.
   * @returns {void}
   */
  function _captureBase() {
    if (_baseSaved || typeof R === "undefined" || !R.sun || !R.sunCol) return;
    _baseSun[0] = R.sun[0];
    _baseSun[1] = R.sun[1];
    _baseSun[2] = R.sun[2];
    _baseSunCol[0] = R.sunCol[0];
    _baseSunCol[1] = R.sunCol[1];
    _baseSunCol[2] = R.sunCol[2];
    if (R.fogCol) {
      _baseFogCol[0] = R.fogCol[0];
      _baseFogCol[1] = R.fogCol[1];
      _baseFogCol[2] = R.fogCol[2];
      _baseFogCol[3] = R.fogCol[3];
    }
    if (R.fog) _baseFogDensity = R.fog[0];
    _baseNight = !!(typeof GAME !== "undefined" && GAME && GAME.night);
    _baseSaved = true;
  }

  /**
   * Establece el modo del ciclo solar ("track" | "golden" | "dusk" | "night" | "dawn" | "noon" | "dynamic").
   * @param {string} mode - Nuevo modo solar.
   * @returns {string} Modo efectivo.
   */
  function setMode(mode) {
    if (MODES.indexOf(mode) >= 0) {
      _mode = mode;
      if (PRESET_HOURS[mode] !== undefined) {
        _solarHour = PRESET_HOURS[mode];
      } else if (mode === "dynamic") {
        _solarHour = 16.5; // Arranca entrando en hora dorada hacia el atardecer
      }
      try {
        if (typeof localStorage !== "undefined") localStorage.setItem(STORAGE_KEY, _mode);
      } catch {
        /* noop */
      }
    }
    return _mode;
  }

  /**
   * Alterna al siguiente modo solar (tecla T) y muestra un aviso en pantalla.
   * @returns {string} Nuevo modo activo.
   */
  function cycleMode() {
    const next = MODES[(MODES.indexOf(_mode) + 1) % MODES.length];
    setMode(next);
    if (typeof VEH !== "undefined" && VEH) {
      VEH.trackLimitToast = LABELS[next] || next.toUpperCase();
      VEH.trackLimitToastTimer = 2.0;
    }
    return next;
  }

  /**
   * Calcula elevación solar (rad), acimut (rad) y color RGB para una hora solar [0..24].
   * @param {number} hour - Hora solar [0..24].
   * @param {Float32Array} outDir - Vector salida [x, y, z] de dirección solar.
   * @param {Float32Array} outCol - Vector salida [r, g, b] de color solar.
   * @returns {boolean} True si corresponde a fase nocturna (sol bajo el horizonte).
   */
  function evaluateAtHour(hour, outDir, outCol, outFogCol) {
    const h = ((hour % 24) + 24) % 24;
    // Elevación: pico 56° a las 13:00, horizonte a las 6:00 y 19:20
    const phase = ((h - 6.0) / 13.333) * Math.PI;
    const rawEl = Math.sin(phase) * (56 * Math.PI / 180);
    const isNight = h < 5.85 || h > 19.35 || rawEl < 0.025;
    const az = ((h - 6.0) / 13.333) * Math.PI + 0.35;
    const el = isNight ? (46 * Math.PI / 180) : Math.max(0.05, rawEl);
    outDir[0] = Math.cos(el) * Math.cos(az);
    outDir[1] = Math.sin(el);
    outDir[2] = Math.cos(el) * Math.sin(az);
    if (isNight) {
      outCol[0] = 0.28;
      outCol[1] = 0.34;
      outCol[2] = 0.48;
      if (outFogCol) {
        outFogCol[0] = 0.0012;
        outFogCol[1] = 0.0018;
        outFogCol[2] = 0.0042;
      }
      return true;
    }
    // Curva cálida de transmitancia (dorada por debajo de ~30°, blanca al mediodía)
    const sinEl = Math.sin(el);
    const warm = Math.max(0, Math.min(1, 1 - (sinEl - 0.06) / 0.46));
    const intensity = 10.5 + sinEl * 16.5;
    outCol[0] = intensity * (1.0 + warm * 0.28);
    outCol[1] = intensity * (0.94 - warm * 0.34);
    outCol[2] = intensity * (0.86 - warm * 0.56);
    if (outFogCol) {
      // Niebla atmosférica cálida en amanecer/hora dorada, azul cielo limpia al mediodía
      outFogCol[0] = 0.42 + warm * 0.52;
      outFogCol[1] = 0.52 + warm * 0.04;
      outFogCol[2] = 0.68 - warm * 0.40;
    }
    return false;
  }

  /**
   * Avanza el ciclo solar un frame (zero-allocation) y sincroniza R.sun, R.sunCol y GAME.night.
   * @param {number} dt - Paso de tiempo en segundos.
   * @returns {void}
   */
  function step(dt) {
    if (typeof R === "undefined" || !R.sun || !R.sunCol) return;
    _captureBase();
    if (_mode === "track") {
      if (_baseSaved) {
        R.sun[0] = _baseSun[0];
        R.sun[1] = _baseSun[1];
        R.sun[2] = _baseSun[2];
        R.sunCol[0] = _baseSunCol[0];
        R.sunCol[1] = _baseSunCol[1];
        R.sunCol[2] = _baseSunCol[2];
        if (R.fogCol) {
          R.fogCol[0] = _baseFogCol[0];
          R.fogCol[1] = _baseFogCol[1];
          R.fogCol[2] = _baseFogCol[2];
          R.fogCol[3] = _baseFogCol[3];
        }
        if (R.fog) R.fog[0] = _baseFogDensity;
        if (typeof GAME !== "undefined" && GAME) GAME.night = _baseNight;
      }
      return;
    }
    if (_mode === "dynamic" && dt > 0 && dt < 0.5) {
      _solarHour = (_solarHour + dt * _cycleSpeedHPerSec) % 24;
    }
    const isNight = evaluateAtHour(_solarHour, R.sun, R.sunCol, R.fogCol || null);
    if (R.fog) R.fog[0] = isNight ? 0.00018 : _baseFogDensity;
    if (typeof GAME !== "undefined" && GAME) GAME.night = isNight;
  }

  /** @returns {string} Modo solar activo. */
  function getMode() { return _mode; }
  /** @returns {number} Hora solar actual [0..24]. */
  function getHour() { return _solarHour; }

  if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
    window.addEventListener("keydown", (e) => {
      if (e.repeat) return;
      const tag = e.target && e.target.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.code === "KeyT" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        cycleMode();
      }
    });
  }

  return {
    MODES,
    setMode,
    cycleMode,
    evaluateAtHour,
    step,
    getMode,
    getHour,
  };
})();

if (typeof globalThis !== "undefined") globalThis.SolarCycle = SolarCycle;
if (typeof module !== "undefined" && module.exports) module.exports = SolarCycle;
