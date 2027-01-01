"use strict";
/**
 * replay-system.js
 * Grabador circular de 90 s (20 Hz) y reproductor completo de Replay con
 * barra de tiempo interactiva, cámara lenta (0.25x..2x), rebobinado y cámara Helicóptero/TV.
 */
const ReplaySystem = (() => {
  const MAX_FRAMES = 1800; // 90 s a 20 Hz
  const SAMPLE_DT = 0.05;
  const STRIDE = 9; // [x, y, z, yaw, gPitch, gRoll, steer, spin, speed]
  const MAX_RIVALS = 20;
  const R_STRIDE = 8; // [x, y, z, yaw, gPitch, gRoll, steer, spin]
  const _buf = new Float32Array(MAX_FRAMES * STRIDE);
  const _rbuf = new Float32Array(MAX_FRAMES * MAX_RIVALS * R_STRIDE);
  const _rcounts = new Uint8Array(MAX_FRAMES);
  let _head = 0;
  let _count = 0;
  let _acc = 0;
  let _savedSnapshot = null;

  let _active = false;
  let _paused = false;
  let _speed = 1.0;
  let _playIdx = 0;
  let _camMode = "tv"; // "tv" | "heli" | "onboard" | "chase"
  let _photoMode = false;
  let _focusCarIdx = 0; // 0 = jugador, 1..N = rivales
  let _bar = null;
  let _photoHud = null;

  function _getRivalVehs() {
    if (
      typeof gridManagerInstance !== "undefined" &&
      gridManagerInstance.rivals &&
      gridManagerInstance.rivals.length
    ) {
      const out = [];
      for (let i = 0; i < gridManagerInstance.rivals.length && out.length < MAX_RIVALS; i++) {
        if (gridManagerInstance.rivals[i] && gridManagerInstance.rivals[i].veh) {
          out.push(gridManagerInstance.rivals[i].veh);
        }
      }
      return out;
    }
    if (typeof VEH_RIVAL !== "undefined" && typeof GAME !== "undefined" && GAME.rivalEnabled !== false) {
      return [VEH_RIVAL];
    }
    return [];
  }

  function reset() {
    _head = 0;
    _count = 0;
    _acc = 0;
    _rcounts.fill(0);
  }

  function recordStep(veh, dt) {
    if (_active || !veh) return;
    _acc += dt;
    if (_acc < SAMPLE_DT) return;
    _acc -= SAMPLE_DT;
    const o = _head * STRIDE;
    _buf[o] = veh.x || 0;
    _buf[o + 1] = veh.y || 0;
    _buf[o + 2] = veh.z || 0;
    _buf[o + 3] = veh.yaw || 0;
    _buf[o + 4] = veh.gPitch || 0;
    _buf[o + 5] = veh.gRoll || 0;
    _buf[o + 6] = veh.steer || 0;
    _buf[o + 7] = veh.spin && veh.spin.length ? veh.spin[0] : 0;
    _buf[o + 8] = Math.hypot(veh.vx || 0, veh.vy || 0);

    // Grabar también todos los rivales activos en este mismo instante
    const rivals = _getRivalVehs();
    _rcounts[_head] = rivals.length;
    const rFrameBase = _head * MAX_RIVALS * R_STRIDE;
    for (let r = 0; r < rivals.length; r++) {
      const rv = rivals[r];
      const ro = rFrameBase + r * R_STRIDE;
      _rbuf[ro] = rv.x || 0;
      _rbuf[ro + 1] = rv.y || 0;
      _rbuf[ro + 2] = rv.z || 0;
      _rbuf[ro + 3] = rv.yaw || 0;
      _rbuf[ro + 4] = rv.gPitch || 0;
      _rbuf[ro + 5] = rv.gRoll || 0;
      _rbuf[ro + 6] = rv.steer || 0;
      _rbuf[ro + 7] = rv.spin && rv.spin.length ? rv.spin[0] : 0;
    }

    _head = (_head + 1) % MAX_FRAMES;
    if (_count < MAX_FRAMES) _count++;
  }

  function _ensureBar() {
    if (_bar || typeof document === "undefined" || !document.head || !document.body) return _bar;
    const style = document.createElement("style");
    style.textContent =
      `#replay-bar{position:fixed;left:50%;bottom:20px;transform:translateX(-50%);z-index:60;display:none;align-items:center;gap:10px;width:min(780px,94vw);padding:10px 14px;border-radius:12px;background:rgba(9,13,22,0.92);border:1px solid rgba(250,204,21,0.5);box-shadow:0 12px 30px rgba(0,0,0,0.6);color:#f8fafc;font:700 12px/1 system-ui,sans-serif}` +
      `#replay-bar.is-open{display:flex}` +
      `.rp-btn{background:#1e293b;color:#f8fafc;border:1px solid rgba(255,255,255,0.16);border-radius:7px;padding:6px 10px;font-weight:700;cursor:pointer}` +
      `.rp-btn:hover{background:#334155}.rp-btn.is-on{background:#eab308;color:#0f172a}` +
      `#rp-scrub{flex:1;accent-color:#eab308;cursor:pointer}` +
      `#rp-time{font-family:ui-monospace,monospace;min-width:72px;text-align:right;color:#fde047}`;
    document.head.appendChild(style);
    _bar = document.createElement("div");
    _bar.id = "replay-bar";
    _bar.innerHTML =
      `<button type="button" class="rp-btn" id="rp-rew" title="Rebobinar 10 s">⏪ -10s</button>` +
      `<button type="button" class="rp-btn" id="rp-play">⏸</button>` +
      `<button type="button" class="rp-btn" id="rp-spd">1.0x</button>` +
      `<input type="range" id="rp-scrub" min="0" max="100" value="0">` +
      `<span id="rp-time">0.0s</span>` +
      `<button type="button" class="rp-btn" id="rp-cam">🎥 TV</button>` +
      `<button type="button" class="rp-btn" id="rp-car">🏎️ Coche</button>` +
      `<button type="button" class="rp-btn" id="rp-photo" title="Modo Foto sin HUD [P]">📸 Foto</button>` +
      `<button type="button" class="rp-btn" id="rp-exit">✕ Salir</button>`;
    _bar.querySelector("#rp-rew").onclick = () => rewindSeconds(10);
    _bar.querySelector("#rp-play").onclick = () => { _paused = !_paused; _syncBar(); };
    _bar.querySelector("#rp-spd").onclick = () => {
      const speeds = [0.25, 0.5, 1.0, 2.0];
      _speed = speeds[(speeds.indexOf(_speed) + 1) % speeds.length];
      _syncBar();
    };
    _bar.querySelector("#rp-scrub").oninput = (e) => {
      _playIdx = Math.max(0, Math.min(_count - 1, Number(e.target.value) || 0));
      _applyFrame();
    };
    _bar.querySelector("#rp-cam").onclick = () => cycleCameraMode();
    _bar.querySelector("#rp-car").onclick = () => {
      const rLen =
        typeof gridManagerInstance !== "undefined" && gridManagerInstance.rivals
          ? gridManagerInstance.rivals.length
          : 0;
      _focusCarIdx = (_focusCarIdx + 1) % (rLen + 1);
      if (typeof GS !== "undefined") GS.freeCam = _focusCarIdx > 0 || _camMode === "heli";
      _applyFrame();
      _syncBar();
    };
    _bar.querySelector("#rp-photo").onclick = () => togglePhotoMode();
    _bar.querySelector("#rp-exit").onclick = exit;
    document.body.appendChild(_bar);
    return _bar;
  }

  /**
   * Rebobina la reproducción N segundos hacia atrás.
   * @param {number} [seconds=30] - Segundos a rebobinar.
   * @returns {number} Nuevo índice de fotograma.
   */
  function rewindSeconds(seconds = 30) {
    const frames = Math.round(Math.max(1, seconds) / SAMPLE_DT);
    _playIdx = Math.max(0, _playIdx - frames);
    _applyFrame();
    _syncBar();
    return _playIdx;
  }

  /**
   * Alterna entre las cámaras de Replay: TV del circuito, Helicóptero, Onboard y Chase.
   * @param {string} [mode] - Modo explícito opcional.
   * @returns {string} Modo de cámara resultante.
   */
  function cycleCameraMode(mode) {
    const modes = ["tv", "heli", "onboard", "chase"];
    _camMode = mode && modes.includes(mode) ? mode : modes[(modes.indexOf(_camMode) + 1) % modes.length];
    if (typeof GS !== "undefined") {
      if (_camMode === "tv") {
        GS.cam = 2;
        GS.freeCam = false;
      } else if (_camMode === "onboard") {
        GS.cam = 3;
        GS.freeCam = false;
      } else if (_camMode === "chase") {
        GS.cam = 0;
        GS.freeCam = false;
      } else {
        GS.freeCam = true;
      }
      GS.cut = true;
    }
    _applyFrame();
    _syncBar();
    return _camMode;
  }

  /**
   * Activa o desactiva el Modo Foto limpio sin HUD, con botón de captura PNG.
   * @param {boolean} [force] - Estado explícito opcional.
   * @returns {boolean} Nuevo estado del Modo Foto.
   */
  function togglePhotoMode(force) {
    _photoMode = typeof force === "boolean" ? force : !_photoMode;
    if (_photoMode) _paused = true;
    if (typeof hudShow === "function") hudShow(!_photoMode);
    if (typeof document !== "undefined") {
      const hideIds = ["hud", "hud-live-telem", "hud-acc-radar", "hud-mirror-badge", "weekend-banner"];
      for (const id of hideIds) {
        const el = document.getElementById(id);
        if (el) el.style.visibility = _photoMode ? "hidden" : "";
      }
      if (_photoMode && !_photoHud && document.body) {
        _photoHud = document.createElement("div");
        _photoHud.id = "replay-photo-hud";
        _photoHud.style.cssText =
          "position:fixed;bottom:16px;right:18px;z-index:65;display:flex;gap:8px;";
        _photoHud.innerHTML =
          `<button type="button" class="rp-btn is-on" id="rp-snap">📸 Capturar PNG</button>` +
          `<button type="button" class="rp-btn" id="rp-photo-exit">✕ Salir Modo Foto</button>`;
        _photoHud.querySelector("#rp-snap").onclick = captureScreenshot;
        _photoHud.querySelector("#rp-photo-exit").onclick = () => togglePhotoMode(false);
        document.body.appendChild(_photoHud);
      }
      if (_photoHud) _photoHud.style.display = _photoMode ? "flex" : "none";
    }
    _syncBar();
    return _photoMode;
  }

  /**
   * Captura una imagen PNG limpia del canvas WebGPU sin HUD.
   * @returns {boolean} True si la captura se inició correctamente.
   */
  function captureScreenshot() {
    if (typeof document === "undefined") return false;
    const cv = document.getElementById("c") || document.querySelector("canvas");
    if (!cv || typeof cv.toDataURL !== "function") return false;
    try {
      const url = cv.toDataURL("image/png");
      const a = document.createElement("a");
      a.href = url;
      a.download = `carreras_photo_${Date.now()}.png`;
      a.click();
      return true;
    } catch {
      return false;
    }
  }

  function _syncBar() {
    if (!_bar) return;
    _bar.classList.toggle("is-open", _active && !_photoMode);
    const playBtn = _bar.querySelector("#rp-play");
    const spdBtn = _bar.querySelector("#rp-spd");
    const scrub = _bar.querySelector("#rp-scrub");
    const tm = _bar.querySelector("#rp-time");
    const camBtn = _bar.querySelector("#rp-cam");
    if (playBtn) playBtn.textContent = _paused ? "▶" : "⏸";
    if (spdBtn) spdBtn.textContent = `${_speed}x`;
    if (scrub) {
      scrub.max = String(Math.max(1, _count - 1));
      scrub.value = String(Math.floor(_playIdx));
    }
    if (tm) tm.textContent = `${(_playIdx * SAMPLE_DT).toFixed(1)}s`;
    if (camBtn) {
      const lbl = { tv: "🎥 TV", heli: "🚁 Heli", onboard: "🏎️ Onboard", chase: "🎥 Chase" };
      camBtn.textContent = lbl[_camMode] || "🎥 TV";
    }
  }

  function _applyFrame() {
    if (!_active || _count < 2 || typeof VEH === "undefined") return;
    const base = _count < MAX_FRAMES ? 0 : _head;
    const idx0 = Math.floor(_playIdx);
    const idx1 = Math.min(_count - 1, idx0 + 1);
    const al = _playIdx - idx0;
    const o0 = ((base + idx0) % MAX_FRAMES) * STRIDE;
    const o1 = ((base + idx1) % MAX_FRAMES) * STRIDE;
    const lerp = (k) => _buf[o0 + k] + (_buf[o1 + k] - _buf[o0 + k]) * al;

    VEH.x = VEH.px = lerp(0);
    VEH.y = VEH.py = lerp(1);
    VEH.z = VEH.pz = lerp(2);
    let dy = _buf[o1 + 3] - _buf[o0 + 3];
    if (dy > Math.PI) dy -= Math.PI * 2;
    else if (dy < -Math.PI) dy += Math.PI * 2;
    VEH.yaw = VEH.pyaw = _buf[o0 + 3] + dy * al;
    VEH.gPitch = VEH.pgPitch = lerp(4);
    VEH.gRoll = VEH.pgRoll = lerp(5);
    VEH.steer = VEH.psteer = lerp(6);
    const sp = lerp(7);
    VEH.spin.fill(sp);
    VEH.pspin.fill(sp);
    VEH.vx = lerp(8);
    VEH.vy = 0;

    // Restaurar también la pose histórica interpolada de todos los rivales grabados
    const f0 = (base + idx0) % MAX_FRAMES;
    const f1 = (base + idx1) % MAX_FRAMES;
    const rivals = _getRivalVehs();
    const rCount = Math.min(rivals.length, _rcounts[f0], _rcounts[f1]);
    const rb0 = f0 * MAX_RIVALS * R_STRIDE;
    const rb1 = f1 * MAX_RIVALS * R_STRIDE;
    for (let r = 0; r < rCount; r++) {
      const rv = rivals[r];
      const ro0 = rb0 + r * R_STRIDE;
      const ro1 = rb1 + r * R_STRIDE;
      const rlerp = (k) => _rbuf[ro0 + k] + (_rbuf[ro1 + k] - _rbuf[ro0 + k]) * al;
      rv.x = rv.px = rlerp(0);
      rv.y = rv.py = rlerp(1);
      rv.z = rv.pz = rlerp(2);
      let rdy = _rbuf[ro1 + 3] - _rbuf[ro0 + 3];
      if (rdy > Math.PI) rdy -= Math.PI * 2;
      else if (rdy < -Math.PI) rdy += Math.PI * 2;
      rv.yaw = rv.pyaw = _rbuf[ro0 + 3] + rdy * al;
      rv.gPitch = rv.pgPitch = rlerp(4);
      rv.gRoll = rv.pgRoll = rlerp(5);
      rv.steer = rv.psteer = rlerp(6);
      const rsp = rlerp(7);
      if (rv.spin) rv.spin.fill(rsp);
      if (rv.pspin) rv.pspin.fill(rsp);
    }

    let tx = VEH.x,
      ty = VEH.y,
      tz = VEH.z,
      tyaw = VEH.yaw;
    if (
      _focusCarIdx > 0 &&
      typeof gridManagerInstance !== "undefined" &&
      gridManagerInstance.rivals &&
      gridManagerInstance.rivals[_focusCarIdx - 1] &&
      gridManagerInstance.rivals[_focusCarIdx - 1].veh
    ) {
      const rv = gridManagerInstance.rivals[_focusCarIdx - 1].veh;
      tx = rv.x;
      ty = rv.y;
      tz = rv.z;
      tyaw = rv.yaw;
    }

    if ((_camMode === "heli" || _focusCarIdx > 0) && typeof setCamera === "function") {
      if (_camMode === "heli") {
        setCamera(
          tx - Math.cos(tyaw) * 18 + 12,
          ty + 22,
          tz - Math.sin(tyaw) * 18 + 12,
          tx,
          ty + 1.0,
          tz,
          0.55,
        );
      } else {
        setCamera(
          tx - Math.cos(tyaw) * 6.2,
          ty + 2.1,
          tz - Math.sin(tyaw) * 6.2,
          tx + Math.cos(tyaw) * 8.0,
          ty + 0.9,
          tz + Math.sin(tyaw) * 8.0,
          0.62,
        );
      }
    }
  }

  function _captureLiveState() {
    if (typeof VEH === "undefined") return null;
    const snapVeh = (v) => ({
      v,
      x: v.x, y: v.y, z: v.z, yaw: v.yaw,
      gPitch: v.gPitch, gRoll: v.gRoll, steer: v.steer,
      vx: v.vx, vy: v.vy,
    });
    const list = [snapVeh(VEH)];
    for (const rv of _getRivalVehs()) list.push(snapVeh(rv));
    return list;
  }

  function _restoreLiveState() {
    if (!_savedSnapshot) return;
    for (const s of _savedSnapshot) {
      const v = s.v;
      v.x = v.px = s.x;
      v.y = v.py = s.y;
      v.z = v.pz = s.z;
      v.yaw = v.pyaw = s.yaw;
      v.gPitch = v.pgPitch = s.gPitch;
      v.gRoll = v.pgRoll = s.gRoll;
      v.steer = v.psteer = s.steer;
      v.vx = s.vx;
      v.vy = s.vy;
    }
    _savedSnapshot = null;
  }

  function enter(rewindSec = 30) {
    if (_count < 4) return false;
    _ensureBar();
    _savedSnapshot = _captureLiveState();
    _active = true;
    _paused = false;
    _photoMode = false;
    _speed = 1.0;
    _camMode = "tv";
    _focusCarIdx = 0;
    const framesBack = Math.round(Math.max(5, Math.min(60, Number(rewindSec) || 30)) / SAMPLE_DT);
    _playIdx = Math.max(0, _count - 1 - framesBack);
    if (typeof GS !== "undefined") {
      GS.frozen = true;
      GS.freeCam = false;
      GS.cam = 2;
      GS.cut = true;
    }
    if (typeof UI !== "undefined" && UI.el) UI.el.style.display = "none";
    const rf = typeof document !== "undefined" && document.getElementById("race-finish");
    if (rf) rf.style.display = "none";
    _applyFrame();
    _syncBar();
    return true;
  }

  function exit() {
    if (!_active) return;
    if (_photoMode) togglePhotoMode(false);
    _active = false;
    _camMode = "tv";
    _focusCarIdx = 0;
    _restoreLiveState();
    if (typeof GS !== "undefined") {
      GS.frozen = false;
      GS.freeCam = false;
      GS.cut = true;
    }
    _syncBar();
    if (typeof uiPause === "function") uiPause();
  }

  function tick(dt) {
    if (!_active) return;
    if (!_paused) {
      _playIdx += (dt / SAMPLE_DT) * _speed;
      if (_playIdx >= _count - 1) _playIdx = 0;
    }
    _applyFrame();
    _syncBar();
  }

  if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
    window.addEventListener("keydown", (e) => {
      if (e.code === "F9" && !e.repeat) {
        if (!_active) enter(30);
        else exit();
        e.preventDefault();
        return;
      }
      if (!_active) return;
      if (e.code === "KeyP" && !e.repeat) {
        togglePhotoMode();
        e.preventDefault();
      } else if (e.code === "Space") {
        _paused = !_paused;
        _syncBar();
        e.preventDefault();
      } else if (e.code === "Escape") {
        exit();
        e.preventDefault();
      } else if (e.code === "ArrowLeft") {
        _playIdx = Math.max(0, _playIdx - 20);
        _applyFrame();
        _syncBar();
        e.preventDefault();
      } else if (e.code === "ArrowRight") {
        _playIdx = Math.min(_count - 1, _playIdx + 20);
        _applyFrame();
        _syncBar();
        e.preventDefault();
      }
    });
  }

  return {
    reset,
    recordStep,
    enter,
    exit,
    tick,
    rewindSeconds,
    cycleCameraMode,
    togglePhotoMode,
    captureScreenshot,
    isActive: () => _active,
    isPhotoMode: () => _photoMode,
    getCameraMode: () => _camMode,
    hasFrames: () => _count >= 4,
  };
})();

if (typeof globalThis !== "undefined") globalThis.ReplaySystem = ReplaySystem;
if (typeof module !== "undefined" && module.exports) module.exports = ReplaySystem;
