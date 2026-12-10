"use strict";
// Sistema de Coche Fantasma (grabación, persistencia y reproducción interpolada de la mejor vuelta)
const GhostSystem = (() => {
  const STRIDE = 10; // [t, x, y, z, yaw, gPitch, gRoll, steer, spin, lapS]
  const SAMPLE_DT = 0.05; // 20 Hz
  const MAX_SAMPLES = 7200; // Hasta 6 minutos por vuelta
  const STORAGE_PREFIX = "carreras_ghost_v1:";
  const PI = Math.PI;
  const TAU = Math.PI * 2;

  let _trackId = "";
  let _carId = "";
  let _bestTime = 0;
  let _bestData = null;
  let _hasLapS = false;
  let _rec = [];
  let _lastRecT = -1;
  let _cursor = 0;
  let _sCursor = 0;

  function _storageKey(trackId, carId) {
    return `${STORAGE_PREFIX}${trackId || "default"}:${carId || "default"}`;
  }

  function _saveToStorage() {
    if (typeof localStorage === "undefined" || !_bestData || _bestTime <= 0)
      return;
    try {
      const len = _bestData.length;
      const arr = new Array(len);
      for (let i = 0; i < len; i++) {
        arr[i] = Math.round(_bestData[i] * 1000) / 1000;
      }
      const payload = JSON.stringify({
        v: 2,
        bestTime: Math.round(_bestTime * 1000) / 1000,
        data: arr,
      });
      localStorage.setItem(_storageKey(_trackId, _carId), payload);
    } catch (e) {
      /* cuota de localStorage llena o modo privado */
    }
  }

  function _loadFromStorage(trackId, carId) {
    _bestTime = 0;
    _bestData = null;
    _hasLapS = false;
    if (typeof localStorage === "undefined") return;
    try {
      const raw = localStorage.getItem(_storageKey(trackId, carId));
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (
        !parsed ||
        (parsed.v !== 1 && parsed.v !== 2) ||
        typeof parsed.bestTime !== "number" ||
        parsed.bestTime <= 5 ||
        !Array.isArray(parsed.data)
      ) {
        return;
      }
      const srcStride = parsed.v === 1 ? 9 : STRIDE;
      if (
        parsed.data.length < srcStride * 2 ||
        parsed.data.length % srcStride !== 0
      ) {
        return;
      }
      const n = (parsed.data.length / srcStride) | 0;
      const buf = new Float32Array(n * STRIDE);
      for (let i = 0; i < n; i++) {
        const s0 = i * srcStride;
        const d0 = i * STRIDE;
        for (let k = 0; k < srcStride; k++) {
          const val = parsed.data[s0 + k];
          if (!Number.isFinite(val)) return;
          buf[d0 + k] = val;
        }
        if (srcStride === 9) buf[d0 + 9] = 0;
      }
      _bestTime = parsed.bestTime;
      _bestData = buf;
      _hasLapS = parsed.v >= 2;
    } catch (e) {
      _bestTime = 0;
      _bestData = null;
      _hasLapS = false;
    }
  }

  function init(trackId, carId) {
    _trackId = String(trackId || "");
    _carId = String(carId || "");
    resetCurrentLap();
    _loadFromStorage(_trackId, _carId);
  }

  function resetCurrentLap() {
    _rec.length = 0;
    _lastRecT = -1;
    _cursor = 0;
    _sCursor = 0;
  }

  function recordStep(veh, lapTime) {
    if (!veh || typeof lapTime !== "number" || lapTime < 0 || veh.lapInvalid)
      return;
    if (_lastRecT >= 0 && lapTime - _lastRecT < SAMPLE_DT) return;
    if (_rec.length >= MAX_SAMPLES * STRIDE) return;
    _rec.push(
      lapTime,
      veh.x || 0,
      veh.y || 0,
      veh.z || 0,
      veh.yaw || 0,
      veh.gPitch || 0,
      veh.gRoll || 0,
      veh.steer || 0,
      veh.spin && veh.spin.length ? veh.spin[0] : 0,
      veh.lapS || 0,
    );
    _lastRecT = lapTime;
  }

  function onLapComplete(lapTime, isInvalid) {
    const valid =
      !isInvalid &&
      typeof lapTime === "number" &&
      lapTime > 5 &&
      _rec.length >= STRIDE * 4 &&
      (_bestTime <= 0 || lapTime < _bestTime);
    let saved = false;
    if (valid) {
      _bestTime = lapTime;
      _bestData = Float32Array.from(_rec);
      _hasLapS = true;
      _saveToStorage();
      saved = true;
    }
    resetCurrentLap();
    return saved;
  }

  function sampleAt(lapTime, out) {
    if (
      !_bestData ||
      _bestData.length < STRIDE * 2 ||
      typeof lapTime !== "number" ||
      lapTime < 0
    ) {
      return false;
    }
    const n = (_bestData.length / STRIDE) | 0;
    const firstT = _bestData[0];
    const lastT = _bestData[(n - 1) * STRIDE];
    if (lapTime > lastT + 0.5) return false;
    const tClamped =
      lapTime <= firstT ? firstT : lapTime >= lastT ? lastT : lapTime;

    let i = _cursor;
    if (i < 0 || i >= n - 1 || _bestData[i * STRIDE] > tClamped) {
      i = 0;
    }
    if (i < n - 1 && _bestData[(i + 1) * STRIDE] < tClamped) {
      // Avanzar secuencialmente si está cerca; búsqueda binaria si saltó lejos
      if (i + 4 < n - 1 && _bestData[(i + 4) * STRIDE] < tClamped) {
        let lo = i;
        let hi = n - 2;
        while (lo <= hi) {
          const mid = (lo + hi) >> 1;
          if (_bestData[mid * STRIDE] <= tClamped) lo = mid + 1;
          else hi = mid - 1;
        }
        i = Math.max(0, Math.min(n - 2, hi));
      } else {
        while (i < n - 2 && _bestData[(i + 1) * STRIDE] < tClamped) i++;
      }
    }
    _cursor = i;

    const i0 = i * STRIDE;
    const i1 = (i + 1) * STRIDE;
    const t0 = _bestData[i0];
    const t1 = _bestData[i1];
    const alpha = t1 > t0 ? (tClamped - t0) / (t1 - t0) : 0;

    out[0] = tClamped;
    out[1] = _bestData[i0 + 1] + (_bestData[i1 + 1] - _bestData[i0 + 1]) * alpha;
    out[2] = _bestData[i0 + 2] + (_bestData[i1 + 2] - _bestData[i0 + 2]) * alpha;
    out[3] = _bestData[i0 + 3] + (_bestData[i1 + 3] - _bestData[i0 + 3]) * alpha;

    let dy = _bestData[i1 + 4] - _bestData[i0 + 4];
    if (dy > PI) dy -= TAU;
    else if (dy < -PI) dy += TAU;
    out[4] = _bestData[i0 + 4] + dy * alpha;

    out[5] = _bestData[i0 + 5] + (_bestData[i1 + 5] - _bestData[i0 + 5]) * alpha;
    out[6] = _bestData[i0 + 6] + (_bestData[i1 + 6] - _bestData[i0 + 6]) * alpha;
    out[7] = _bestData[i0 + 7] + (_bestData[i1 + 7] - _bestData[i0 + 7]) * alpha;
    out[8] = _bestData[i0 + 8] + (_bestData[i1 + 8] - _bestData[i0 + 8]) * alpha;
    return true;
  }

  function getDelta(lapS, curLapTime) {
    if (
      !_bestData ||
      !_hasLapS ||
      _bestData.length < STRIDE * 2 ||
      !Number.isFinite(lapS) ||
      !Number.isFinite(curLapTime) ||
      lapS < 15 ||
      curLapTime < 0
    ) {
      return null;
    }
    const n = (_bestData.length / STRIDE) | 0;
    const firstS = _bestData[9];
    const lastS = _bestData[(n - 1) * STRIDE + 9];
    if (lastS <= firstS + 10) return null;
    const sClamped = lapS <= firstS ? firstS : lapS >= lastS ? lastS : lapS;

    let i = _sCursor;
    if (i < 0 || i >= n - 1 || _bestData[i * STRIDE + 9] > sClamped) {
      i = 0;
    }
    if (i < n - 1 && _bestData[(i + 1) * STRIDE + 9] < sClamped) {
      if (i + 4 < n - 1 && _bestData[(i + 4) * STRIDE + 9] < sClamped) {
        let lo = i;
        let hi = n - 2;
        while (lo <= hi) {
          const mid = (lo + hi) >> 1;
          if (_bestData[mid * STRIDE + 9] <= sClamped) lo = mid + 1;
          else hi = mid - 1;
        }
        i = Math.max(0, Math.min(n - 2, hi));
      } else {
        while (i < n - 2 && _bestData[(i + 1) * STRIDE + 9] < sClamped) i++;
      }
    }
    _sCursor = i;

    const i0 = i * STRIDE;
    const i1 = (i + 1) * STRIDE;
    const s0 = _bestData[i0 + 9];
    const s1 = _bestData[i1 + 9];
    const alpha = s1 > s0 ? (sClamped - s0) / (s1 - s0) : 0;
    const bestT = _bestData[i0] + (_bestData[i1] - _bestData[i0]) * alpha;
    return curLapTime - bestT;
  }

  function hasGhost() {
    return !!(_bestData && _bestData.length >= STRIDE * 2);
  }

  function getBestTime() {
    return _bestTime;
  }

  return {
    STRIDE,
    SAMPLE_DT,
    init,
    resetCurrentLap,
    recordStep,
    onLapComplete,
    sampleAt,
    getDelta,
    hasGhost,
    getBestTime,
  };
})();

if (typeof module !== "undefined" && module.exports) {
  module.exports = GhostSystem;
}
