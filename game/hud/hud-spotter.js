"use strict";
/**
 * game/hud/hud-spotter.js
 * Spotter / Copiloto por voz (Web Speech API con ducking de audio del motor)
 * + radar visual discreto de ángulo muerto, curvas próximas y cambios de rasante.
 */
const SpotterHud = (() => {
  const STORAGE_KEY = "carreras_spotter_voice";
  let _el = null;
  let _leftEl = null;
  let _centerEl = null;
  let _rightEl = null;
  let _state = "none"; // "none" | "left" | "right" | "both"
  let _clearUntil = 0;
  let _calloutUntil = 0;
  let _calloutText = "";
  let _lastSpeakMs = 0;
  let _lastCornerIdx = -1;
  let _lastCrestS = -9999;
  let _duckTimer = null;
  let _enabled = (() => {
    try {
      const v = typeof localStorage !== "undefined" ? localStorage.getItem(STORAGE_KEY) : null;
      return v === "1";
    } catch {
      return false;
    }
  })();

  function _ensureDOM() {
    if (_el || typeof document === "undefined" || !document.head || !document.body) return _el;
    const style = document.createElement("style");
    style.textContent = `
      #hud-spotter {
        position: fixed; left: 50%; bottom: 196px; transform: translateX(-50%);
        z-index: 13; pointer-events: none; display: none; align-items: center; gap: 10px;
        padding: 5px 14px; border-radius: 999px;
        background: rgba(8, 12, 20, 0.86); border: 1px solid rgba(255, 255, 255, 0.16);
        box-shadow: 0 6px 20px rgba(0, 0, 0, 0.45);
        font: 800 12px/1.2 system-ui, -apple-system, sans-serif; letter-spacing: 0.06em;
        text-transform: uppercase; color: #f8fafc;
      }
      #hud-spotter.is-show { display: flex; }
      .sp-side { width: 10px; height: 18px; border-radius: 4px; background: rgba(255,255,255,0.12); transition: background 0.08s; }
      .sp-side.is-warn { background: #f59e0b; box-shadow: 0 0 10px rgba(245,158,11,0.85); }
      .sp-side.is-crit { background: #ef4444; box-shadow: 0 0 12px rgba(239,68,68,0.95); }
      .sp-txt { min-width: 128px; text-align: center; }
      #hud-spotter[data-state="clear"] .sp-txt { color: #4ade80; }
      #hud-spotter[data-state="both"] .sp-txt { color: #f87171; }
      #hud-spotter[data-state="left"] .sp-txt,
      #hud-spotter[data-state="right"] .sp-txt { color: #fbbf24; }
      #hud-spotter[data-state="note"] .sp-txt { color: #38bdf8; }
    `;
    document.head.appendChild(style);
    _el = document.createElement("div");
    _el.id = "hud-spotter";
    _el.setAttribute("role", "status");
    _el.setAttribute("aria-live", "polite");
    _el.innerHTML =
      `<span class="sp-side" id="sp-l"></span>` +
      `<span class="sp-txt" id="sp-t"></span>` +
      `<span class="sp-side" id="sp-r"></span>`;
    document.body.appendChild(_el);
    _leftEl = _el.querySelector("#sp-l");
    _centerEl = _el.querySelector("#sp-t");
    _rightEl = _el.querySelector("#sp-r");
    return _el;
  }

  function _duckEngine(duck) {
    if (typeof SND === "undefined" || !SND || !SND.m || !SND.c) return;
    if (SND.muted) return;
    try {
      const target = duck ? 0.36 : 1.0;
      SND.m.gain.setTargetAtTime(target, SND.c.currentTime, 0.06);
    } catch (err) {
      globalThis.Logger?.warn("[SpotterHud] Error ajustando ganancia de motor:", err);
    }
  }

  function _speakText(text, priority = false) {
    if (
      !_enabled ||
      !text ||
      typeof window === "undefined" ||
      !window.speechSynthesis ||
      typeof SpeechSynthesisUtterance === "undefined"
    ) {
      return;
    }
    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    const minGap = priority ? 1400 : 2800;
    if (now - _lastSpeakMs < minGap) return;
    _lastSpeakMs = now;
    const isEn =
      typeof I18N !== "undefined" && I18N.lang && String(I18N.lang).startsWith("en");
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = isEn ? "en-US" : "es-ES";
      u.rate = 1.1;
      u.pitch = 1.0;
      u.volume = 1.0; // Volumen máximo para destacar sobre el motor
      _duckEngine(true);
      if (_duckTimer) clearTimeout(_duckTimer);
      const restore = () => {
        if (_duckTimer) {
          clearTimeout(_duckTimer);
          _duckTimer = null;
        }
        _duckEngine(false);
      };
      u.onend = restore;
      u.onerror = restore;
      _duckTimer = setTimeout(restore, 2600);
      window.speechSynthesis.speak(u);
    } catch {
      _duckEngine(false);
    }
  }

  function _checkCornersAndCrests(speed, now, isEn) {
    if (typeof TRK === "undefined" || !TRK || !TRK.L || !TRK.N || !TRK.ds) return;
    const L = TRK.L;
    const sCur = ((VEH.s % L) + L) % L;
    const lookAhead = Math.max(95, Math.min(230, speed * 3.0));

    // 1) Próximas curvas definidas en el circuito
    if (Array.isArray(TRK.corners) && TRK.corners.length > 0) {
      for (let i = 0; i < TRK.corners.length; i++) {
        const c = TRK.corners[i];
        if (!c || !Number.isFinite(c.s0)) continue;
        let ds = c.s0 - sCur;
        if (ds < -L * 0.5) ds += L;
        if (ds > L * 0.5) ds -= L;
        if (ds > 45 && ds < lookAhead && _lastCornerIdx !== i) {
          _lastCornerIdx = i;
          // Calcular dirección y severidad desde la curvatura TRK.k
          let kSum = 0;
          let kMax = 0;
          const idx0 = ((Math.floor(c.s0 / TRK.ds) % TRK.N) + TRK.N) % TRK.N;
          const span = Math.max(4, Math.min(30, Math.round(((c.s1 || c.s0 + 60) - c.s0) / TRK.ds)));
          if (TRK.k) {
            for (let j = 0; j < span; j++) {
              const kv = TRK.k[(idx0 + j) % TRK.N] || 0;
              kSum += kv;
              if (Math.abs(kv) > kMax) kMax = Math.abs(kv);
            }
          }
          const dir =
            kSum > 0.001
              ? isEn ? "left" : "izquierda"
              : kSum < -0.001
                ? isEn ? "right" : "derecha"
                : "";
          const sev =
            kMax > 0.016
              ? isEn ? "Tight" : "Cerrada"
              : kMax > 0.007
                ? isEn ? "Medium" : "Media"
                : isEn ? "Fast" : "Rápida";
          const cleanName = (c.name || "").replace(/\s*\([^)]*\)/g, "").trim();
          const spoken = isEn
            ? `${sev} ${dir} ahead${cleanName ? ", " + cleanName : ""}`.trim()
            : `Curva ${sev.toLowerCase()} a ${dir}${cleanName ? ", " + cleanName : ""}`.trim();
          _calloutText = cleanName || spoken;
          _calloutUntil = now + 2200;
          _speakText(spoken, false);
          return;
        }
      }
    }

    // 2) Cambios de rasante (pendiente positiva que cae bruscamente adelante)
    if (TRK.slope && TRK.slope.length === TRK.N) {
      const dSinceCrest = Math.min(
        Math.abs(sCur - _lastCrestS),
        L - Math.abs(sCur - _lastCrestS),
      );
      if (dSinceCrest > 240) {
        const iNear = ((Math.floor((sCur + 65) / TRK.ds) % TRK.N) + TRK.N) % TRK.N;
        const iFar = ((Math.floor((sCur + 135) / TRK.ds) % TRK.N) + TRK.N) % TRK.N;
        const slNear = TRK.slope[iNear] || 0;
        const slFar = TRK.slope[iFar] || 0;
        if (slNear > 0.045 && slFar < slNear - 0.065) {
          _lastCrestS = sCur;
          const txt = isEn ? "Crest ahead" : "Cambio de rasante";
          _calloutText = txt;
          _calloutUntil = now + 2000;
          _speakText(txt, false);
        }
      }
    }
  }

  function update(visible) {
    const el = _ensureDOM();
    if (!el) return;
    const racing =
      visible &&
      typeof VEH !== "undefined" &&
      VEH &&
      (typeof UI === "undefined" || UI.st === ST.JOGO);

    if (!racing) {
      el.classList.remove("is-show");
      _state = "none";
      return;
    }

    const speed = Math.hypot(VEH.vx || 0, VEH.vy || 0);
    if (speed < 10) {
      el.classList.remove("is-show");
      _state = "none";
      return;
    }

    const isEn =
      typeof I18N !== "undefined" && I18N.lang && String(I18N.lang).startsWith("en");
    const c = Math.cos(VEH.yaw || 0);
    const s = Math.sin(VEH.yaw || 0);
    let hasL = false;
    let hasR = false;
    let critL = false;
    let critR = false;

    const rivals =
      typeof gridManagerInstance !== "undefined" &&
      gridManagerInstance &&
      Array.isArray(gridManagerInstance.rivals)
        ? gridManagerInstance.rivals
        : null;
    if (rivals) {
      for (let i = 0; i < rivals.length; i++) {
        const rv = rivals[i] && rivals[i].veh;
        if (!rv) continue;
        const dx = rv.x - VEH.x;
        const dz = rv.z - VEH.z;
        if (dx * dx + dz * dz > 64) continue;
        const fwd = dx * c + dz * s;
        const lat = -dx * s + dz * c;
        if (fwd > -5.4 && fwd < 5.4 && Math.abs(lat) > 0.9 && Math.abs(lat) < 4.5) {
          if (lat < 0) {
            hasL = true;
            if (Math.abs(lat) < 2.65) critL = true;
          } else {
            hasR = true;
            if (Math.abs(lat) < 2.65) critR = true;
          }
        }
      }
    }

    const next = hasL && hasR ? "both" : hasL ? "left" : hasR ? "right" : "none";
    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    if (next !== _state) {
      if (next === "none" && _state !== "none") {
        _clearUntil = now + 1100;
        _speakText(isEn ? "Clear" : "Libre", true);
      } else if (next !== "none") {
        const phrase =
          next === "both"
            ? isEn ? "Three wide" : "Tres en paralelo"
            : next === "left"
              ? isEn ? "Car left" : "Coche a la izquierda"
              : isEn ? "Car right" : "Coche a la derecha";
        _speakText(phrase, true);
      }
      _state = next;
    }

    if (_state === "none" && speed > 18) {
      _checkCornersAndCrests(speed, now, isEn);
    }

    if (_state !== "none") {
      el.dataset.state = _state;
      el.classList.add("is-show");
      _leftEl.className = "sp-side" + (hasL ? (critL ? " is-crit" : " is-warn") : "");
      _rightEl.className = "sp-side" + (hasR ? (critR ? " is-crit" : " is-warn") : "");
      _centerEl.textContent =
        _state === "both"
          ? isEn ? "◀ 3 WIDE ▶" : "◀ 3 EN PARALELO ▶"
          : _state === "left"
            ? isEn ? "◀ CAR LEFT" : "◀ COCHE IZQ"
            : isEn ? "CAR RIGHT ▶" : "COCHE DER ▶";
    } else if (now < _clearUntil) {
      el.dataset.state = "clear";
      el.classList.add("is-show");
      _leftEl.className = "sp-side";
      _rightEl.className = "sp-side";
      _centerEl.textContent = isEn ? "CLEAR" : "LIBRE";
    } else if (now < _calloutUntil && _calloutText) {
      el.dataset.state = "note";
      el.classList.add("is-show");
      _leftEl.className = "sp-side";
      _rightEl.className = "sp-side";
      _centerEl.textContent = _calloutText;
    } else {
      el.classList.remove("is-show");
    }
  }

  return {
    update,
    isEnabled() {
      return _enabled;
    },
    setEnabled(on) {
      _enabled = !!on;
      try {
        if (typeof localStorage !== "undefined") {
          localStorage.setItem(STORAGE_KEY, _enabled ? "1" : "0");
        }
      } catch (err) {
        globalThis.Logger?.warn("[SpotterHud] No se pudo persistir preferencia:", err);
      }
      if (!_enabled && typeof window !== "undefined" && window.speechSynthesis) {
        try {
          window.speechSynthesis.cancel();
        } catch (err) {
          globalThis.Logger?.warn("[SpotterHud] Error cancelando síntesis de voz:", err);
        }
        _duckEngine(false);
      }
    },
  };
})();

if (typeof window !== "undefined") window.SpotterHud = SpotterHud;
