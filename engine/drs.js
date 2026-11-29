'use strict';
/**
 * DynamicResScaler (DRS) - Ajuste dinámico de escala de renderizado según frametime GPU/CPU.
 * Mantiene los FPS estables entre minScale (0.75) y maxScale (1.0) con histéresis.
 */
class DynamicResScaler {
  constructor(targetMs = 15.5, minScale = 0.75, maxScale = 1.0) {
    this.targetMs = targetMs;
    this.minScale = minScale;
    this.maxScale = maxScale;
    this.scale = maxScale;
    this._avgMs = targetMs;
    this._cooldown = 0;
  }

  update(frameMs) {
    if (!frameMs || frameMs <= 0) return this.scale;
    this._avgMs = this._avgMs * 0.9 + frameMs * 0.1;
    if (this._cooldown > 0) {
      this._cooldown--;
      return this.scale;
    }
    if (this._avgMs > this.targetMs * 1.12 && this.scale > this.minScale) {
      this.scale = Math.max(this.minScale, +(this.scale - 0.05).toFixed(2));
      this._cooldown = 30;
    } else if (this._avgMs < this.targetMs * 0.78 && this.scale < this.maxScale) {
      this.scale = Math.min(this.maxScale, +(this.scale + 0.05).toFixed(2));
      this._cooldown = 60;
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
