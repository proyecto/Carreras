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
  const _buf = new Float32Array(MAX_FRAMES * STRIDE);
  let _head = 0;
  let _count = 0;
  let _acc = 0;

  let _active = false;
  let _paused = false;
  let _speed = 1.0;
  let _playIdx = 0;
  let _heliCam = false;
  let _bar = null;

  function reset() {
    _head = 0;
    _count = 0;
    _acc = 0;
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
    _head = (_head + 1) % MAX_FRAMES;
    if (_count < MAX_FRAMES) _count++;
  }

  function _ensureBar() {
    if (_bar || typeof document === "undefined" || !document.head || !document.body) return _bar;
    const style = document.createElement("style");
    style.textContent = `
      #replay-bar {
        position: fixed; left: 50%; bottom: 20px; transform: translateX(-50%);
        z-index: 60; display: none; align-items: center; gap: 10px;
        width: min(760px, 94vw); padding: 10px 14px; border-radius: 12px;
        background: rgba(9, 13, 22, 0.92); border: 1px solid rgba(250, 204, 21, 0.5);
        box-shadow: 0 12px 30px rgba(0,0,0,0.6); color: #f8fafc;
        font: 700 12px/1 system-ui, sans-serif;
      }
      #replay-bar.is-open { display: flex; }
      .rp-btn { background:#1e293b; color:#f8fafc; border:1px solid rgba(255,255,255,0.16); border-radius:7px; padding:6px 10px; font-weight:700; cursor:pointer; }
      .rp-btn:hover { background:#334155; }
      .rp-btn.is-on { background:#eab308; color:#0f172a; }
      #rp-scrub { flex:1; accent-color:#eab308; cursor:pointer; }
      #rp-time { font-family: ui-monospace, monospace; min-width: 72px; text-align:right; color:#fde047; }
    `;
    document.head.appendChild(style);
    _bar = document.createElement("div");
    _bar.id = "replay-bar";
    _bar.innerHTML =
      `<button type="button" class="rp-btn" id="rp-play">⏸</button>` +
      `<button type="button" class="rp-btn" id="rp-spd">1.0x</button>` +
      `<input type="range" id="rp-scrub" min="0" max="100" value="0">` +
      `<span id="rp-time">0.0s</span>` +
      `<button type="button" class="rp-btn" id="rp-cam">🎥 Cam</button>` +
      `<button type="button" class="rp-btn" id="rp-heli">🚁 Heli</button>` +
      `<button type="button" class="rp-btn" id="rp-exit">✕ Salir</button>`;
    _bar.querySelector("#rp-play").onclick = () => {
      _paused = !_paused;
      _syncBar();
    };
    _bar.querySelector("#rp-spd").onclick = () => {
      const speeds = [0.25, 0.5, 1.0, 2.0];
      _speed = speeds[(speeds.indexOf(_speed) + 1) % speeds.length];
      _syncBar();
    };
    _bar.querySelector("#rp-scrub").oninput = (e) => {
      _playIdx = Math.max(0, Math.min(_count - 1, Number(e.target.value) || 0));
      _applyFrame();
    };
    _bar.querySelector("#rp-cam").onclick = () => {
      _heliCam = false;
      if (typeof GS !== "undefined") {
        GS.cam = (GS.cam + 1) % 4;
        GS.cut = true;
        GS.freeCam = false;
      }
      _syncBar();
    };
    _bar.querySelector("#rp-heli").onclick = () => {
      _heliCam = !_heliCam;
      if (typeof GS !== "undefined") GS.freeCam = _heliCam;
      _syncBar();
    };
    _bar.querySelector("#rp-exit").onclick = exit;
    document.body.appendChild(_bar);
    return _bar;
  }

  function _syncBar() {
    if (!_bar) return;
    _bar.classList.toggle("is-open", _active);
    const playBtn = _bar.querySelector("#rp-play");
    const spdBtn = _bar.querySelector("#rp-spd");
    const scrub = _bar.querySelector("#rp-scrub");
    const tm = _bar.querySelector("#rp-time");
    const heliBtn = _bar.querySelector("#rp-heli");
    if (playBtn) playBtn.textContent = _paused ? "▶" : "⏸";
    if (spdBtn) spdBtn.textContent = `${_speed}x`;
    if (scrub) {
      scrub.max = String(Math.max(1, _count - 1));
      scrub.value = String(Math.floor(_playIdx));
    }
    if (tm) tm.textContent = `${(_playIdx * SAMPLE_DT).toFixed(1)}s`;
    if (heliBtn) heliBtn.classList.toggle("is-on", _heliCam);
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

    if (_heliCam && typeof setCamera === "function") {
      setCamera(
        VEH.x - Math.cos(VEH.yaw) * 18 + 12,
        VEH.y + 22,
        VEH.z - Math.sin(VEH.yaw) * 18 + 12,
        VEH.x,
        VEH.y + 1.0,
        VEH.z,
        0.55,
      );
    }
  }

  function enter() {
    if (_count < 4) return false;
    _ensureBar();
    _active = true;
    _paused = false;
    _speed = 1.0;
    _heliCam = false;
    _playIdx = 0;
    if (typeof GS !== "undefined") {
      GS.frozen = true;
      GS.freeCam = false;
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
    _active = false;
    _heliCam = false;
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

  return {
    reset,
    recordStep,
    enter,
    exit,
    tick,
    isActive: () => _active,
    hasFrames: () => _count >= 4,
  };
})();

if (typeof globalThis !== "undefined") globalThis.ReplaySystem = ReplaySystem;
if (typeof module !== "undefined" && module.exports) module.exports = ReplaySystem;
