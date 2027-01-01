"use strict";
/**
 * game/weather-system.js
 * Sistema de clima dinámico (seco -> llovizna -> lluvia intensa -> secado) y carril seco (Dry Line).
 *
 * Responsabilidad Única (SRP):
 * - Evolucionar de forma determinista y zero-allocation la intensidad de lluvia, la humedad
 *   del asfalto y la formación progresiva de la trazada seca (Dry Line) al paso de los coches.
 * - Exponer consultas rápidas de humedad local en (s, d) para física de neumáticos y shaders WebGPU.
 */

const WeatherSystem = (() => {
  const _state = {
    mode: "dry", // "dry" | "wet" | "dynamic"
    phase: "SECO", // "SECO" | "LLOVIZNA" | "LLUVIA INTENSA" | "SECADO"
    elapsed: 0,
    cycleDurSec: 180,
    rainIntensity: 0,
    wetness: 0,
    dryLine: 0,
  };

  /**
   * Reinicia el estado climático al comenzar o reiniciar una sesión.
   * @param {string} [mode="dry"] - Modo climático: "dry", "wet" o "dynamic".
   * @param {number} [cycleDurSec=180] - Duración del ciclo completo en modo dinámico (segundos).
   * @returns {void}
   */
  function reset(mode = "dry", cycleDurSec = 180) {
    _state.mode = mode === "wet" || mode === "dynamic" ? mode : "dry";
    _state.cycleDurSec = Math.max(40, Number(cycleDurSec) || 180);
    _state.elapsed = 0;
    if (_state.mode === "wet") {
      _state.phase = "LLUVIA INTENSA";
      _state.rainIntensity = 0.85;
      _state.wetness = 0.9;
      _state.dryLine = 0.0;
    } else {
      _state.phase = "SECO";
      _state.rainIntensity = 0.0;
      _state.wetness = 0.0;
      _state.dryLine = 0.0;
    }
    _syncToGame();
  }

  /**
   * Sincroniza los escalares climáticos con el objeto global GAME sin alojar objetos nuevos.
   * @returns {void}
   */
  function _syncToGame() {
    if (typeof GAME === "undefined" || !GAME) return;
    GAME.rainIntensity = _state.rainIntensity;
    GAME.wetness = _state.wetness;
    GAME.dryLine = _state.dryLine;
    GAME.weatherPhase = _state.phase;
  }

  /**
   * Calcula el desplazamiento lateral ideal (aiLine) en la coordenada longitudinal s.
   * @param {number} s - Distancia longitudinal en metros.
   * @returns {number} Desplazamiento lateral d de la trazada ideal.
   */
  function _idealLineD(s) {
    if (typeof TRK === "undefined" || !TRK || !TRK.aiLine || !TRK.N) return 0;
    const ds = TRK.ds || 4;
    const L = TRK.L || TRK.N * ds;
    const sm = ((s % L) + L) % L;
    const idx = Math.floor(sm / ds) % TRK.N;
    return TRK.aiLine[idx] || 0;
  }

  /**
   * Avanza la simulación climática y el secado de la trazada en un paso fijo dt (zero-allocation).
   * @param {number} dt - Paso de tiempo en segundos.
   * @param {object|null} [playerVeh] - Vehículo del jugador.
   * @param {number} [activeRivalCount=0] - Número de rivales activos rodando en pista.
   * @returns {void}
   */
  function step(dt, playerVeh, activeRivalCount = 0) {
    if (!(dt > 0)) return;
    if (typeof GAME !== "undefined" && GAME && GAME.weather && GAME.weather !== _state.mode) {
      reset(GAME.weather, _state.cycleDurSec);
    }

    let rainTarget = 0.0;
    if (_state.mode === "wet") {
      rainTarget = 0.85;
      _state.phase = "LLUVIA INTENSA";
    } else if (_state.mode === "dynamic") {
      _state.elapsed += dt;
      const u = (_state.elapsed % _state.cycleDurSec) / _state.cycleDurSec;
      if (u < 0.16) {
        rainTarget = 0.0;
        _state.phase = "SECO";
      } else if (u < 0.36) {
        rainTarget = 0.38;
        _state.phase = "LLOVIZNA";
      } else if (u < 0.64) {
        rainTarget = 0.95;
        _state.phase = "LLUVIA INTENSA";
      } else {
        rainTarget = 0.0;
        _state.phase = _state.wetness > 0.04 ? "SECADO" : "SECO";
      }
    } else {
      rainTarget = 0.0;
      _state.phase = "SECO";
    }

    // Transición suave de intensidad de lluvia
    const rainRate = rainTarget > _state.rainIntensity ? 0.09 : 0.11;
    _state.rainIntensity += (rainTarget - _state.rainIntensity) * Math.min(1, dt * rainRate);
    if (_state.rainIntensity < 0.002 && rainTarget === 0) _state.rainIntensity = 0;

    // Acumulación y evaporación del agua en el asfalto
    if (_state.rainIntensity > 0.05) {
      _state.wetness = Math.min(1.0, _state.wetness + _state.rainIntensity * 0.032 * dt);
    } else if (_state.wetness > 0) {
      _state.wetness = Math.max(0.0, _state.wetness - 0.0085 * dt);
    }

    // Secado progresivo de la trazada ideal (Dry Line) por el paso de los neumáticos
    if (_state.wetness > 0.03) {
      if (_state.rainIntensity > 0.55) {
        // Lluvia fuerte lava el carril seco
        _state.dryLine = Math.max(0.0, _state.dryLine - _state.rainIntensity * 0.045 * dt);
      } else {
        let onLineCars = 0;
        if (playerVeh) {
          const spd = Math.hypot(playerVeh.vx || 0, playerVeh.vy || 0);
          if (spd > 10 && Math.abs((playerVeh.d || 0) - _idealLineD(playerVeh.s || 0)) < 2.6) {
            onLineCars += 1.0;
          }
        }
        onLineCars += Math.min(12, activeRivalCount || 0) * 0.55;
        const dryGain = onLineCars * (1.0 - _state.rainIntensity * 1.4) * 0.0065 * dt;
        if (dryGain > 0) {
          _state.dryLine = Math.min(1.0, _state.dryLine + dryGain);
        }
      }
    } else {
      _state.dryLine = 0.0;
    }

    _syncToGame();
  }

  /**
   * Devuelve la humedad efectiva del asfalto en (s, d) considerando el carril seco (Dry Line).
   * @param {number} s - Coordenada longitudinal.
   * @param {number} d - Desplazamiento lateral.
   * @returns {number} Humedad efectiva [0..1].
   */
  function getLocalWetness(s, d) {
    if (_state.wetness <= 0.005) return 0;
    if (_state.dryLine <= 0.005) return _state.wetness;
    const dl = (d || 0) - _idealLineD(s || 0);
    const onLine = Math.exp(-(dl * dl) / (2 * 1.65 * 1.65));
    return Math.max(0, _state.wetness * (1 - _state.dryLine * onLine * 0.78));
  }

  /** @returns {number} Humedad global [0..1]. */
  function getWetness() { return _state.wetness; }
  /** @returns {number} Intensidad de lluvia actual [0..1]. */
  function getRainIntensity() { return _state.rainIntensity; }
  /** @returns {number} Intensidad del carril seco [0..1]. */
  function getDryLine() { return _state.dryLine; }
  /** @returns {string} Fase climática legible. */
  function getPhase() { return _state.phase; }

  return {
    reset,
    step,
    getLocalWetness,
    getWetness,
    getRainIntensity,
    getDryLine,
    getPhase,
  };
})();

if (typeof globalThis !== "undefined") globalThis.WeatherSystem = WeatherSystem;
if (typeof module !== "undefined" && module.exports) module.exports = WeatherSystem;
