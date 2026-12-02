'use strict';
/**
 * DynamicResScaler (DRS) - Ajuste dinámico de escala de renderizado según frametime GPU/CPU.
 * Mantiene los FPS estables entre minScale y maxScale con histéresis (config/engine/drs.json).
 */
const _DRS_CFG =
  typeof ConfigLoader !== "undefined"
    ? ConfigLoader.get("__CFG_ENGINE_DRS", "../config/engine/drs.json")
    : (typeof window !== "undefined" && /** @type {any} */ (window).__CFG_ENGINE_DRS) ||
      (typeof require === "function"
        ? (() => { try { return require("../config/engine/drs.json"); } catch { return {}; } })()
        : {});
function _drsV(path, fb) {
  return typeof ConfigLoader !== "undefined" ? ConfigLoader.val(_DRS_CFG, path, fb) : fb;
}

class DynamicResScaler {
  constructor(
    targetMs = _drsV("drs.targetMs", 15.5),
    minScale = _drsV("drs.minScale", 0.75),
    maxScale = _drsV("drs.maxScale", 1.0),
  ) {
    this.targetMs = targetMs;
    this.minScale = minScale;
    this.maxScale = maxScale;
    this.scale = maxScale;
    this._avgMs = targetMs;
    this._cooldown = 0;
  }

  update(frameMs) {
    if (!frameMs || frameMs <= 0) return this.scale;
    const alpha = _drsV("drs.emaAlpha", 0.1);
    this._avgMs = this._avgMs * (1 - alpha) + frameMs * alpha;
    if (this._cooldown > 0) {
      this._cooldown--;
      return this.scale;
    }
    const downTh = _drsV("drs.scaleDownThreshold", 1.12);
    const upTh = _drsV("drs.scaleUpThreshold", 0.78);
    const step = _drsV("drs.stepScale", 0.05);
    if (this._avgMs > this.targetMs * downTh && this.scale > this.minScale) {
      this.scale = Math.max(this.minScale, +(this.scale - step).toFixed(2));
      this._cooldown = _drsV("drs.cooldownDownFrames", 30);
    } else if (this._avgMs < this.targetMs * upTh && this.scale < this.maxScale) {
      this.scale = Math.min(this.maxScale, +(this.scale + step).toFixed(2));
      this._cooldown = _drsV("drs.cooldownUpFrames", 60);
    }
    return this.scale;
  }
}

const DRS = new DynamicResScaler();
if (typeof window !== 'undefined') {
  window.DynamicResScaler = DynamicResScaler;
  window.DRS = DRS;
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { DynamicResScaler, DRS };
}
