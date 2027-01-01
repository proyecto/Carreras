"use strict";
/**
 * game/physics/tyre-transient.js
 * Dinámica transitoria del neumático al límite (carcasa, flatspots, micro-baches 3D y par Mz).
 *
 * Responsabilidad Única (SRP):
 * - Calcular la longitud de relajación de la carcasa (progresividad real del ángulo de deriva).
 * - Acumular y evaluar planos por bloqueo de frenos (flatspots) con vibración a frecuencia de giro.
 * - Generar micro-baches deterministas del asfalto en zonas de frenada fuerte y par de autoalineamiento Mz para FFB.
 */

const TyreTransient = (() => {
  const RELAX_FRONT_M = 0.28;
  const RELAX_REAR_M = 0.34;

  /**
   * Reinicia los estados transitorios del neumático sin alojar nuevos arrays si ya existen.
   * @param {object} V - Estado físico del vehículo.
   * @returns {void}
   */
  function reset(V) {
    if (!V) return;
    if (!V.slipAlphaEff || V.slipAlphaEff.length !== 4) V.slipAlphaEff = new Float32Array(4);
    else V.slipAlphaEff.fill(0);
    if (!V.flatspot || V.flatspot.length !== 4) V.flatspot = new Float32Array(4);
    else V.flatspot.fill(0);
    V.steerMz = 0;
  }

  /**
   * Limpia únicamente los planos por bloqueo (flatspots) al cambiar neumáticos en boxes.
   * @param {object} V - Estado físico del vehículo.
   * @returns {void}
   */
  function clearFlatspots(V) {
    if (V && V.flatspot) V.flatspot.fill(0);
  }

  /**
   * Aplica la ecuación diferencial de primer orden de longitud de relajación de carcasa (zero-allocation).
   * @param {object} V - Vehículo.
   * @param {number} wheelIdx - Índice de rueda (0..3).
   * @param {number} rawAlpha - Ángulo de deriva cinemático instantáneo (rad).
   * @param {number} vl - Velocidad longitudinal en la rueda (m/s).
   * @param {number} dt - Paso fijo de simulación (s).
   * @returns {number} Ángulo de deriva efectivo de la carcasa (rad).
   */
  function relaxSlipAngle(V, wheelIdx, rawAlpha, vl, dt) {
    if (!V.slipAlphaEff || V.slipAlphaEff.length !== 4) V.slipAlphaEff = new Float32Array(4);
    const Lr = wheelIdx < 2 ? RELAX_FRONT_M : RELAX_REAR_M;
    const rate = Math.max(4.5, Math.abs(vl)) / Lr;
    const blend = Math.min(1.0, rate * dt);
    const eff = V.slipAlphaEff[wheelIdx] + (rawAlpha - V.slipAlphaEff[wheelIdx]) * blend;
    V.slipAlphaEff[wheelIdx] = eff;
    return eff;
  }

  /**
   * Actualiza el plano de neumático (flatspot) por bloqueo de frenos y devuelve factor de agarre residual.
   * @param {object} V - Vehículo.
   * @param {number} wheelIdx - Índice de rueda (0..3).
   * @param {boolean} isLocked - True si la rueda está bloqueada.
   * @param {number} speed - Velocidad del coche (m/s).
   * @param {number} dt - Paso fijo (s).
   * @returns {number} Multiplicador de agarre [0.86..1.0].
   */
  function stepFlatspot(V, wheelIdx, isLocked, speed, dt) {
    if (!V.flatspot || V.flatspot.length !== 4) V.flatspot = new Float32Array(4);
    if (isLocked && speed > 12.0) {
      const rate = 0.085 * Math.min(2.0, speed / 45.0);
      V.flatspot[wheelIdx] = Math.min(1.0, V.flatspot[wheelIdx] + rate * dt);
    }
    return 1.0 - V.flatspot[wheelIdx] * 0.14;
  }

  /**
   * Devuelve el micro-bache determinista del asfalto + vibración periódica de flatspot (m).
   * @param {object} V - Vehículo.
   * @param {number} wheelIdx - Índice de rueda (0..3).
   * @param {number} speed - Velocidad del coche (m/s).
   * @returns {number} Desplazamiento vertical en metros.
   */
  function roadMicroBumpM(V, wheelIdx, speed) {
    if (speed < 4.0) return 0;
    const s = (V.s || 0) + (wheelIdx < 2 ? 1.3 : -1.3);
    const d = (V.d || 0) + (wheelIdx & 1 ? 0.85 : -0.85);
    const spdK = Math.min(1.0, speed / 35.0);
    // Ondulaciones deterministas multi-frecuencia, amplificadas en frenada fuerte (ripples de frenada)
    const brakeAmp = V.ax < -4.5 ? 1.85 : 1.0;
    const wave =
      (Math.sin(s * 0.72 + d * 0.45) * 0.55 +
        Math.sin(s * 1.93 - d * 0.82) * 0.30 +
        Math.sin(s * 4.35 + wheelIdx * 1.7) * 0.15) *
      0.0032 *
      brakeAmp *
      spdK;
    const fs = V.flatspot ? V.flatspot[wheelIdx] || 0 : 0;
    const fsVib =
      fs > 0.02 && V.spin
        ? Math.pow(Math.max(0, Math.sin(V.spin[wheelIdx] || 0)), 4) * fs * 0.0095 * spdK
        : 0;
    return wave + fsVib;
  }

  /**
   * Calcula el par de autoalineamiento normalizado Mz [-1..1] en la columna de dirección para FFB.
   * @param {number} fyFL - Fuerza lateral rueda delantera izquierda (N).
   * @param {number} fyFR - Fuerza lateral rueda delantera derecha (N).
   * @param {number} alphaF - Deriva delantera media (rad).
   * @returns {number} Par de autoalineamiento normalizado [-1..1].
   */
  function computeAligningTorque(fyFL, fyFR, alphaF) {
    // El trail neumático cae al superar el pico de deriva (sensación real de "volante ligero" en subviraje)
    const trailScale = Math.max(0.15, 1.0 - Math.max(0, Math.abs(alphaF) - 0.13) * 4.2);
    const raw = ((fyFL + fyFR) * 0.5 * trailScale) / 9500;
    return Math.max(-1, Math.min(1, raw));
  }

  return {
    reset,
    clearFlatspots,
    relaxSlipAngle,
    stepFlatspot,
    roadMicroBumpM,
    computeAligningTorque,
  };
})();

if (typeof globalThis !== "undefined") globalThis.TyreTransient = TyreTransient;
if (typeof module !== "undefined" && module.exports) module.exports = TyreTransient;
