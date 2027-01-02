"use strict";
/**
 * game/track-state.js
 * Evolución dinámica del agarre del asfalto (GREEN -> FAST -> OPTIMUM) y temperatura de pista.
 *
 * Responsabilidad Única (SRP):
 * - Simular el engomado progresivo de la trazada con el paso de la parrilla (zero-allocation).
 * - Calcular la temperatura real del asfalto (°C) a partir de la elevación solar y la lluvia.
 * - Sincronizar GAME.trackGrip, GAME.trackTempC y GAME.trackStateLabel para física y HUD.
 */

const TrackState = (() => {
  const PRESET_RUBBER = Object.freeze({
    green: 0.15,
    fast: 0.62,
    optimum: 0.96,
  });

  let _rubber = 0.62; // [0..1]
  let _asphaltTempC = 32.0;
  let _grip = 0.985;
  let _label = "FAST";

  /**
   * Reinicia el estado de goma y temperatura al inicio de una sesión.
   * @param {string} [preset="fast"] - "green" | "fast" | "optimum".
   * @returns {void}
   */
  function reset(preset = "fast") {
    _rubber = PRESET_RUBBER[preset] !== undefined ? PRESET_RUBBER[preset] : 0.62;
    _sync(0.45, 0.0, false);
  }

  /**
   * Recalcula agarre, temperatura de asfalto y etiqueta de estado.
   * @param {number} sunSinEl - Seno de la elevación solar [0..1].
   * @param {number} wetness - Humedad del asfalto [0..1].
   * @param {boolean} isNight - True si es sesión nocturna.
   * @returns {void}
   */
  function _sync(sunSinEl, wetness, isNight) {
    const baseAmbient = isNight ? 16.0 : 20.0 + Math.max(0, sunSinEl) * 14.0;
    const solarHeat = isNight ? 0.0 : Math.max(0, sunSinEl) * 16.0 * (1.0 - wetness * 0.75);
    const rainCool = wetness * 7.5;
    _asphaltTempC = Number(Math.max(10.0, baseAmbient + solarHeat - rainCool).toFixed(1));

    // Agarre base por engomado: GREEN (0.955) -> FAST (0.985) -> OPTIMUM (1.008)
    // Lavado parcial de goma si llueve fuerte
    const wetPenalty = wetness * 0.18;
    _grip = Number(Math.max(0.74, 0.952 + _rubber * 0.056 - wetPenalty).toFixed(4));
    _label = wetness > 0.35 ? "WET" : _rubber >= 0.85 ? "OPTIMUM" : _rubber >= 0.45 ? "FAST" : "GREEN";

    if (typeof GAME !== "undefined" && GAME) {
      GAME.trackGrip = _grip;
      GAME.trackTempC = _asphaltTempC;
      GAME.trackStateLabel = _label;
    }
  }

  /**
   * Avanza la evolución del asfalto en un paso dt (zero-allocation).
   * @param {number} dt - Paso de tiempo en segundos.
   * @param {number} [activeCars=1] - Coches rodando actualmente en pista.
   * @returns {void}
   */
  function step(dt, activeCars = 1) {
    if (!(dt > 0)) return;
    const wet = typeof WeatherSystem !== "undefined" ? WeatherSystem.getWetness() : 0;
    const rain = typeof WeatherSystem !== "undefined" ? WeatherSystem.getRainIntensity() : 0;
    if (rain > 0.45) {
      // La lluvia intensa lava progresivamente la goma depositada
      _rubber = Math.max(0.08, _rubber - rain * 0.012 * dt);
    } else {
      const cars = Math.max(1, Math.min(20, activeCars || 1));
      _rubber = Math.min(1.0, _rubber + cars * 0.00038 * (1 - wet * 0.6) * dt);
    }
    const sunSin = typeof R !== "undefined" && R.sun ? Math.max(0, R.sun[1]) : 0.45;
    const isNight = !!(typeof GAME !== "undefined" && GAME && GAME.night);
    _sync(sunSin, wet, isNight);
  }

  /** @returns {number} Multiplicador de agarre actual de la pista. */
  function getGrip() { return _grip; }
  /** @returns {number} Temperatura actual del asfalto en °C. */
  function getAsphaltTempC() { return _asphaltTempC; }
  /** @returns {string} Etiqueta de estado ("GREEN" | "FAST" | "OPTIMUM" | "WET"). */
  function getLabel() { return _label; }
  /** @returns {number} Nivel de engomado [0..1]. */
  function getRubber() { return _rubber; }

  return { reset, step, getGrip, getAsphaltTempC, getLabel, getRubber };
})();

if (typeof globalThis !== "undefined") globalThis.TrackState = TrackState;
if (typeof module !== "undefined" && module.exports) module.exports = TrackState;
