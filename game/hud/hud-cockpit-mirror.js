"use strict";
/**
 * game/hud/hud-cockpit-mirror.js
 * Retrovisor virtual configurable en cockpit (Panorámico superior / Cámara trasera CAS-M3)
 * y radar de punto ciego estilo ACC alrededor del coche cuando un rival rueda en paralelo.
 *
 * Responsabilidad Única (SRP):
 * - Permitir alternar modos de visibilidad trasera en cabina ("panoramic", "cas_m3", "both", "off").
 * - Dibujar el radar circular estilo ACC con detección de coches en paralelo (punto ciego) sin asignaciones por frame.
 */

const CockpitMirrorHUD = (() => {
  const STORAGE_KEY = "carreras_mirror_mode_v1";
  const MODES = Object.freeze(["panoramic", "cas_m3", "both", "off"]);
  let _mode = (() => {
    try {
      const saved = typeof localStorage !== "undefined" ? localStorage.getItem(STORAGE_KEY) : null;
      return MODES.includes(saved) ? saved : "panoramic";
    } catch {
      return "panoramic";
    }
  })();

  let _radarWrap = null;
  let _radarCv = null;
  let _radarCtx = null;
  let _casBadge = null;
  let _lastOverlapL = false;
  let _lastOverlapR = false;
  const _proxOut = { active: false, left: false, right: false };

  /**
   * Establece o alterna el modo de retrovisor en cabina.
   * @param {string} [nextMode] - Modo explícito o indefinido para ciclar al siguiente.
   * @returns {string} Modo activo resultante.
   */
  function setMode(nextMode) {
    if (nextMode && MODES.includes(nextMode)) {
      _mode = nextMode;
    } else {
      const idx = MODES.indexOf(_mode);
      _mode = MODES[(idx + 1) % MODES.length];
    }
    try {
      if (typeof localStorage !== "undefined") localStorage.setItem(STORAGE_KEY, _mode);
    } catch {}
    _applyMirrorLayout();
    return _mode;
  }

  /**
   * Cicla al siguiente modo de retrovisor (Panorámico -> CAS-M3 -> Ambos -> Oculto).
   * @returns {string} Nuevo modo activo.
   */
  function cycleMode() {
    return setMode();
  }

  /**
   * Devuelve el modo actual de retrovisor virtual.
   * @returns {string} Modo activo.
   */
  function getMode() {
    return _mode;
  }

  /**
   * Aplica la posición y estilo del retrovisor (#hmirror) según el modo activo.
   * @returns {void}
   */
  function _applyMirrorLayout() {
    if (typeof document === "undefined") return;
    const mir = document.getElementById("hmirror");
    if (!mir) return;
    if (_mode === "off") {
      mir.style.opacity = "0";
      return;
    }
    mir.style.opacity = "1";
    if (_mode === "cas_m3") {
      mir.style.top = "auto";
      mir.style.bottom = "92px";
      mir.style.left = "50%";
      mir.style.transform = "translateX(-50%)";
      mir.style.borderColor = "rgba(56, 189, 248, 0.72)";
      mir.style.boxShadow = "0 0 18px rgba(14, 165, 233, 0.35)";
    } else {
      mir.style.top = "12px";
      mir.style.bottom = "auto";
      mir.style.left = "50%";
      mir.style.transform = "translateX(-50%)";
      mir.style.borderColor = "rgba(255, 255, 255, 0.28)";
      mir.style.boxShadow = "0 8px 24px rgba(0, 0, 0, 0.55)";
    }
  }

  function _ensureDOM() {
    if (_radarWrap || typeof document === "undefined" || !document.body) return;
    _radarWrap = document.createElement("div");
    _radarWrap.id = "hud-acc-radar";
    // Encajado en el hueco derecho (100x100) bajo el retrovisor ampliado (680px), junto al panel de próxima curva (572px)
    _radarWrap.style.cssText =
      "position:fixed;left:calc(50% + 240px);top:calc(1.6vh + 104px);z-index:11;" +
      "width:100px;height:100px;pointer-events:none;display:none;" +
      "border-radius:10px;background:rgba(6,10,18,0.78);border:1px solid rgba(255,255,255,0.16);" +
      "box-shadow:0 8px 20px rgba(0,0,0,0.52);box-sizing:border-box;";
    _radarWrap.innerHTML =
      `<canvas id="hud-acc-radar-cv" width="100" height="100" style="display:block;width:100px;height:100px;"></canvas>`;
    document.body.appendChild(_radarWrap);
    _radarCv = _radarWrap.querySelector("#hud-acc-radar-cv");
    _radarCtx = _radarCv ? _radarCv.getContext("2d") : null;

    _casBadge = document.createElement("div");
    _casBadge.id = "hud-mirror-badge";
    _casBadge.style.cssText =
      "position:fixed;top:12px;right:18px;z-index:12;pointer-events:none;display:none;" +
      "padding:3px 8px;border-radius:6px;background:rgba(8,12,22,0.72);" +
      "border:1px solid rgba(56,189,248,0.35);color:#cbd5e1;font:700 10px/1.2 ui-monospace,monospace;";
    document.body.appendChild(_casBadge);
  }

  /**
   * Evalúa proximidad de rivales en punto ciego (sin asignaciones) y devuelve estado de solape.
   * @param {object} playerVeh - Vehículo del jugador.
   * @param {Array<object>} rivals - Lista de rivales en pista.
   * @returns {{ active: boolean, left: boolean, right: boolean }} Estado de alerta lateral.
   */
  function evaluateProximity(playerVeh, rivals) {
    let active = false;
    let left = false;
    let right = false;
    if (!playerVeh || !Array.isArray(rivals) || !rivals.length) {
      _lastOverlapL = false;
      _lastOverlapR = false;
      _proxOut.active = false;
      _proxOut.left = false;
      _proxOut.right = false;
      return _proxOut;
    }
    const px = playerVeh.x || 0;
    const pz = playerVeh.z || 0;
    const yaw = playerVeh.yaw || 0;
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);

    for (let i = 0; i < rivals.length; i++) {
      const rv = rivals[i] && (rivals[i].veh || rivals[i]);
      if (!rv || rv === playerVeh) continue;
      const dx = (rv.x || 0) - px;
      const dz = (rv.z || 0) - pz;
      const fwd = dx * cy + dz * sy;
      const lat = -dx * sy + dz * cy; // + derecha, - izquierda
      if (Math.abs(fwd) < 16.0 && Math.abs(lat) < 7.0) {
        active = true;
        if (Math.abs(fwd) < 5.4 && Math.abs(lat) < 3.8) {
          if (lat < 0) left = true;
          else right = true;
        }
      }
    }
    _lastOverlapL = left;
    _lastOverlapR = right;
    _proxOut.active = active;
    _proxOut.left = left;
    _proxOut.right = right;
    return _proxOut;
  }

  /**
   * Actualiza y dibuja el radar ACC de punto ciego y el indicador del retrovisor en cabina.
   * @returns {void}
   */
  function draw() {
    if (typeof document === "undefined") return;
    const inRace =
      typeof UI === "undefined" || (typeof ST !== "undefined" && UI.state === ST.RACE);
    if (!inRace || typeof VEH === "undefined") {
      if (_radarWrap) _radarWrap.style.display = "none";
      if (_casBadge) _casBadge.style.display = "none";
      return;
    }
    _ensureDOM();
    if (_mode === "cas_m3" || _mode === "off") _applyMirrorLayout();

    const isCockpit = typeof GS !== "undefined" && GS.cam === 3;
    if (_casBadge) {
      _casBadge.style.display = isCockpit ? "block" : "none";
      if (isCockpit) {
        const lbl =
          _mode === "cas_m3"
            ? "CAS-M3 CAM [N]"
            : _mode === "both"
              ? "MIRROR + CAS-M3 [N]"
              : _mode === "off"
                ? "MIRROR OFF [N]"
                : "PANORAMIC MIRROR [N]";
        _casBadge.textContent = lbl;
      }
    }

    const rivals =
      typeof gridManagerInstance !== "undefined" &&
      gridManagerInstance &&
      Array.isArray(gridManagerInstance.rivals)
        ? gridManagerInstance.rivals
        : [];
    const prox = evaluateProximity(VEH, rivals);
    if (!_radarWrap || !_radarCtx) return;
    if (!prox.active) {
      _radarWrap.style.display = "none";
      return;
    }

    _radarWrap.style.display = "block";
    const ctx = _radarCtx;
    const W = 100,
      H = 100,
      cx = 50,
      cyC = 50;
    ctx.clearRect(0, 0, W, H);

    // Anillo translúcido estilo ACC adaptado al módulo superior de 100x100
    ctx.beginPath();
    ctx.arc(cx, cyC, 42, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(8, 13, 24, 0.55)";
    ctx.fill();
    ctx.strokeStyle = "rgba(148, 163, 184, 0.28)";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Arcos laterales de aviso de punto ciego (izquierda / derecha)
    if (prox.left) {
      ctx.beginPath();
      ctx.arc(cx, cyC, 40, Math.PI * 0.65, Math.PI * 1.35);
      ctx.strokeStyle = "#ef4444";
      ctx.lineWidth = 3.5;
      ctx.stroke();
    }
    if (prox.right) {
      ctx.beginPath();
      ctx.arc(cx, cyC, 40, -Math.PI * 0.35, Math.PI * 0.35);
      ctx.strokeStyle = "#ef4444";
      ctx.lineWidth = 3.5;
      ctx.stroke();
    }

    // Coche del jugador en el centro
    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(cx - 4, cyC - 8, 8, 16);

    // Rivales cercanos proyectados en coordenadas locales del coche
    const px = VEH.x || 0,
      pz = VEH.z || 0,
      yaw = VEH.yaw || 0;
    const cYaw = Math.cos(yaw),
      sYaw = Math.sin(yaw);
    const scale = 2.65; // px/m
    for (let i = 0; i < rivals.length; i++) {
      const rv = rivals[i] && rivals[i].veh;
      if (!rv) continue;
      const dx = (rv.x || 0) - px;
      const dz = (rv.z || 0) - pz;
      const fwd = dx * cYaw + dz * sYaw;
      const lat = -dx * sYaw + dz * cYaw;
      if (Math.abs(fwd) >= 16.0 || Math.abs(lat) >= 7.0) continue;
      const rx = cx + lat * scale;
      const ry = cyC - fwd * scale;
      const isCrit = Math.abs(fwd) < 5.4 && Math.abs(lat) < 3.8;
      ctx.fillStyle = isCrit ? "#ef4444" : "#f59e0b";
      ctx.fillRect(rx - 4, ry - 8, 8, 16);
    }
  }

  if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
    window.addEventListener("keydown", (e) => {
      if (e.code === "KeyN" && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const tag = e.target && e.target.tagName;
        if (tag !== "INPUT" && tag !== "TEXTAREA" && tag !== "SELECT") {
          cycleMode();
        }
      }
    });
  }

  return {
    MODES,
    setMode,
    cycleMode,
    getMode,
    evaluateProximity,
    draw,
    hasBlindSpotWarning: () => _lastOverlapL || _lastOverlapR,
  };
})();

if (typeof globalThis !== "undefined") globalThis.CockpitMirrorHUD = CockpitMirrorHUD;
if (typeof module !== "undefined" && module.exports) module.exports = CockpitMirrorHUD;
