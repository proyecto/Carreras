"use strict";
/**
 * game/physics/damage-system.js
 * Modelo progresivo de daños mecánicos (aero, suspensión/dirección, motor y frenos) y reparaciones en boxes.
 *
 * Responsabilidad Única (SRP):
 * - Calcular penalizaciones físicas zero-allocation por daños (downforce, drag, volante torcido, potencia y frenada).
 * - Calcular el tiempo realista de reparación en boxes y generar los avisos de alerta para el DDU 3D.
 */

const DamageSystem = (() => {
  const _aeroOut = { dragMult: 1, downforceMult: 1 };
  const _alerts = [];

  /**
   * Calcula penalizaciones aerodinámicas (pérdida de downforce y aumento de drag) sin asignaciones.
   * @param {object|null} dmg - Objeto V.damage del vehículo.
   * @returns {{ dragMult: number, downforceMult: number }} Multiplicadores de resistencia y carga aerodinámica.
   */
  function getAeroPenalties(dmg) {
    if (!dmg) {
      _aeroOut.dragMult = 1;
      _aeroOut.downforceMult = 1;
      return _aeroOut;
    }
    const front = Math.max(0, Math.min(1, dmg.front || 0));
    const rear = Math.max(0, Math.min(1, dmg.rear || 0));
    const avg = (front + rear) * 0.5;
    _aeroOut.dragMult = 1 + avg * 0.28;
    _aeroOut.downforceMult = Math.max(0.58, 1 - front * 0.22 - rear * 0.2);
    return _aeroOut;
  }

  /**
   * Devuelve la desviación de dirección (volante torcido) en radianes por daño asimétrico de suspensión.
   * @param {object|null} dmg - Objeto V.damage.
   * @returns {number} Sesgo de dirección en radianes.
   */
  function getSteeringBias(dmg) {
    if (!dmg) return 0;
    const diff = (dmg.suspR || 0) - (dmg.suspL || 0);
    return Math.max(-0.065, Math.min(0.065, diff * 0.065));
  }

  /**
   * Devuelve la eficiencia residual de frenado [0.58..1.0] por daños en discos/pinzas.
   * @param {object|null} dmg - Objeto V.damage.
   * @returns {number} Multiplicador de potencia de frenada.
   */
  function getBrakeEfficiency(dmg) {
    if (!dmg || !(dmg.brakes > 0)) return 1.0;
    return Math.max(0.58, 1.0 - Math.min(1, dmg.brakes) * 0.42);
  }

  /**
   * Devuelve el multiplicador de potencia de motor [0.55..1.0] por daño mecánico.
   * @param {object|null} dmg - Objeto V.damage.
   * @returns {number} Multiplicador de par/potencia.
   */
  function getEnginePowerMult(dmg) {
    if (!dmg || !(dmg.engine > 0)) return 1.0;
    return Math.max(0.55, 1.0 - Math.min(1, dmg.engine) * 0.45);
  }

  /**
   * Calcula los segundos realistas adicionales necesarios para reparar todos los daños en boxes.
   * @param {object|null} dmg - Objeto V.damage.
   * @returns {number} Tiempo extra de parada en segundos (0..26 s).
   */
  function computeRepairSeconds(dmg) {
    if (!dmg) return 0;
    const raw =
      (dmg.front || 0) * 6.5 +
      (dmg.rear || 0) * 5.5 +
      ((dmg.suspL || 0) + (dmg.suspR || 0)) * 7.5 +
      (dmg.engine || 0) * 9.5 +
      (dmg.brakes || 0) * 4.5;
    if (raw < 0.25) return 0;
    return Math.min(26.0, Math.round(raw * 10) / 10);
  }

  /**
   * Reinicia todos los subsistemas de daño de un vehículo tras una reparación completa.
   * @param {object|null} dmg - Objeto V.damage a limpiar.
   * @returns {void}
   */
  function clearDamage(dmg) {
    if (!dmg) return;
    dmg.front = 0;
    dmg.rear = 0;
    dmg.suspL = 0;
    dmg.suspR = 0;
    dmg.engine = 0;
    dmg.brakes = 0;
    if (Array.isArray(dmg.zones)) dmg.zones.fill(0);
    else dmg.zones = [0, 0, 0, 0, 0, 0];
  }

  /**
   * Devuelve avisos cortos para el cuadro Bosch DDU 3D ("AERO", "SUSP", "ENG", "BRK").
   * Reutiliza un array interno para evitar asignaciones por frame.
   * @param {object|null} dmg - Objeto V.damage.
   * @returns {Array<string>} Lista de códigos de alerta activos.
   */
  function getDduAlerts(dmg) {
    _alerts.length = 0;
    if (!dmg) return _alerts;
    if ((dmg.front || 0) > 0.14 || (dmg.rear || 0) > 0.14) _alerts.push("AERO");
    if ((dmg.suspL || 0) > 0.14 || (dmg.suspR || 0) > 0.14) _alerts.push("SUSP");
    if ((dmg.engine || 0) > 0.12) _alerts.push("ENG");
    if ((dmg.brakes || 0) > 0.14) _alerts.push("BRK");
    return _alerts;
  }

  return {
    getAeroPenalties,
    getSteeringBias,
    getBrakeEfficiency,
    getEnginePowerMult,
    computeRepairSeconds,
    clearDamage,
    getDduAlerts,
  };
})();

if (typeof globalThis !== "undefined") globalThis.DamageSystem = DamageSystem;
if (typeof module !== "undefined" && module.exports) module.exports = DamageSystem;
