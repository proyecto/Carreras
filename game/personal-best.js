"use strict";
/**
 * game/personal-best.js - Persistencia local de mejores vueltas y sectores por circuito.
 *
 * Responsabilidad Única (SRP):
 * - Guardar y consultar el récord personal (tiempo de vuelta y parciales S1/S2/S3)
 *   de cada circuito en localStorage sin dependencias externas.
 * - Exponer el ajuste de calidad gráfica (low/medium/high) persistente para la UI.
 */

(() => {
  const PREFIX = "carreras_pb_";
  const GFX_KEY = "carreras_gfx_quality";

  /**
   * Lee el récord personal guardado para un circuito.
   * @param {string} trackId - Identificador del circuito (ej. "spa_ardennes_basic").
   * @returns {{ lapTime: number, sectors: number[], updatedAt: number } | null}
   */
  function get(trackId) {
    if (!trackId || typeof localStorage === "undefined") return null;
    try {
      const raw = localStorage.getItem(PREFIX + trackId);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && Number.isFinite(parsed.lapTime) ? parsed : null;
    } catch {
      return null;
    }
  }

  /**
   * Registra una vuelta completada y actualiza el récord personal si es más rápida.
   * @param {string} trackId - Identificador del circuito.
   * @param {number} lapTime - Tiempo de vuelta en segundos.
   * @param {number[]} [sectors=[]] - Parciales S1/S2/S3 en segundos.
   * @returns {boolean} True si se batió el récord personal.
   */
  function recordLap(trackId, lapTime, sectors = []) {
    if (!trackId || !Number.isFinite(lapTime) || lapTime <= 10 || typeof localStorage === "undefined") {
      return false;
    }
    const prev = get(trackId);
    if (prev && prev.lapTime <= lapTime) return false;
    try {
      localStorage.setItem(
        PREFIX + trackId,
        JSON.stringify({ lapTime: Number(lapTime.toFixed(3)), sectors, updatedAt: Date.now() }),
      );
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Devuelve o actualiza el perfil de calidad gráfica persistente ("low" | "medium" | "high").
   * @param {string} [nextQuality] - Si se indica, guarda el nuevo nivel.
   * @returns {string} Nivel activo.
   */
  function graphicsQuality(nextQuality) {
    const valid = nextQuality === "low" || nextQuality === "medium" || nextQuality === "high";
    if (valid) {
      if (typeof window !== "undefined") window.GFX_QUALITY = nextQuality;
      try {
        if (typeof localStorage !== "undefined") localStorage.setItem(GFX_KEY, nextQuality);
      } catch {
        // Ignorar en modos sin almacenamiento
      }
      return nextQuality;
    }
    try {
      const saved = typeof localStorage !== "undefined" ? localStorage.getItem(GFX_KEY) : null;
      if (saved === "low" || saved === "medium" || saved === "high") return saved;
    } catch {
      // Fallback a high
    }
    return (typeof window !== "undefined" && window.GFX_QUALITY) || "high";
  }

  if (typeof globalThis !== "undefined") {
    globalThis.PersonalBest = { get, recordLap, graphicsQuality };
  }
})();
