"use strict";
/**
 * gamepad-ffb.js
 * Vibración progresiva (Rumble FFB) en mando/volante según bloqueo de frenos,
 * pianos (kerbJolt), subviraje, derrape trasero y choques + calibración de zona muerta/curva.
 */
const GamepadFFB = (() => {
  const KEY = "carreras_ffb_v1";
  let _cfg = { enabled: true, gain: 0.8, deadzone: 0.08, steerGamma: 1.35 };
  let _acc = 0;

  try {
    if (typeof localStorage !== "undefined") {
      const saved = JSON.parse(localStorage.getItem(KEY) || "null");
      if (saved && typeof saved === "object") _cfg = Object.assign(_cfg, saved);
    }
  } catch (err) {
    globalThis.Logger?.warn("[GamepadFFB] No se pudo leer configuración FFB:", err);
  }

  function save(patch) {
    _cfg = Object.assign(_cfg, patch || {});
    try {
      if (typeof localStorage !== "undefined") {
        localStorage.setItem(KEY, JSON.stringify(_cfg));
      }
    } catch (err) {
    globalThis.Logger?.warn("[GamepadFFB] No se pudo leer configuración FFB:", err);
  }
    return _cfg;
  }

  function applyCurve(raw, dz, gamma) {
    const dead = dz != null ? dz : _cfg.deadzone;
    const g = gamma != null ? gamma : _cfg.steerGamma;
    const a = Math.abs(raw);
    if (a <= dead) return 0;
    const norm = (a - dead) / Math.max(1e-4, 1 - dead);
    return Math.sign(raw) * Math.pow(Math.min(1, norm), g);
  }

  function step(veh, dt) {
    if (!_cfg.enabled || _cfg.gain <= 0.01 || !veh) return;
    if (typeof navigator === "undefined" || !navigator.getGamepads) return;
    _acc += dt;
    if (_acc < 0.05) return; // 20 Hz
    _acc = 0;
    const pads = navigator.getGamepads();
    let gp = null;
    for (let i = 0; i < pads.length; i++) {
      if (pads[i] && pads[i].connected && pads[i].vibrationActuator) {
        gp = pads[i];
        break;
      }
    }
    if (!gp || typeof gp.vibrationActuator.playEffect !== "function") return;

    const locked =
      veh.wheelLocked && (veh.wheelLocked[0] || veh.wheelLocked[1] || veh.wheelLocked[2] || veh.wheelLocked[3])
        ? 0.72
        : 0;
    const kerb = Math.min(1, (veh.kerbJolt || 0) * 1.6);
    const us = Math.min(1, (veh.understeer || 0) * 0.75);
    const bot = Math.min(1, (veh.bottoming || 0) * 0.9);
    const mzLoad = Math.min(0.65, Math.abs(veh.steerMz || 0) * 0.55);
    const flatPeak = veh.flatspot ? Math.max(veh.flatspot[0], veh.flatspot[1]) : 0;
    const flatPulse = flatPeak > 0.05 && veh.spin ? flatPeak * Math.max(0, Math.sin(veh.spin[0] || 0)) * 0.65 : 0;
    const calGain = typeof PedalCalibration !== "undefined" ? PedalCalibration.getConfig().ffbGain : 1.0;
    const effGain = _cfg.gain * (Number.isFinite(calGain) ? calGain : 1.0);
    const strong = Math.min(1, Math.max(kerb, bot, locked * 0.8, flatPulse) * effGain);
    const weak = Math.min(1, Math.max(us, locked, kerb * 0.6, mzLoad, flatPulse * 0.8) * effGain);
    if (strong < 0.04 && weak < 0.04) return;
    try {
      gp.vibrationActuator.playEffect("dual-rumble", {
        startDelay: 0,
        duration: 65,
        strongMagnitude: strong,
        weakMagnitude: weak,
      });
    } catch (err) {
    globalThis.Logger?.warn("[GamepadFFB] No se pudo leer configuración FFB:", err);
  }
  }

  return {
    get: () => Object.assign({}, _cfg),
    save,
    applyCurve,
    step,
  };
})();

if (typeof globalThis !== "undefined") globalThis.GamepadFFB = GamepadFFB;
if (typeof module !== "undefined" && module.exports) module.exports = GamepadFFB;
