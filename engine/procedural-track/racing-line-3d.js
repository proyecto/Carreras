"use strict";
/**
 * engine/procedural-track/racing-line-3d.js
 * Cinta 3D dinámica de trazada óptima proyectada sobre el asfalto (estilo iRacing / ACC).
 *
 * Responsabilidad Única (SRP):
 * - Construir una malla 3D ligera siguiendo TRK.aiLine con la velocidad objetivo AI.vt[]
 *   y zonas de frenada horneadas en los vértices.
 * - Colorear dinámicamente en GPU (verde = gas, ámbar = transición, rojo = frenada) según la
 *   velocidad instantánea del jugador frente a la óptima en cada metro del circuito.
 * - Permitir alternar modos con la tecla L ("full" | "braking" | "off"), persistido en localStorage.
 */

if (typeof WGSL !== "undefined") {
  WGSL["mat_racing_line"] = `
#include mesh_vert
fn shade(in: V2F, ff: bool) -> vec4f {
  let mode = O.p0.y;
  if (mode < 0.5) { discard; }
  let vNow = O.p0.x;
  let carS = O.p0.z;
  let trkL = max(100.0, O.p0.w);

  // Distancia circular por delante del coche (visible de -10 m a +220 m)
  var ds = in.uv.y - carS;
  if (ds < -trkL * 0.5) { ds += trkL; }
  if (ds > trkL * 0.5) { ds -= trkL; }
  if (ds < -10.0 || ds > 225.0) { discard; }
  let distFade = smoothstep(-10.0, 2.0, ds) * (1.0 - smoothstep(145.0, 225.0, ds));

  let vt = max(0.08, in.col.r);
  let wet = clamp(O.p1.x, 0.0, 1.0);
  let animT = O.p1.y;
  // En lluvia/mojado la velocidad óptima cae y las frenadas se anticipan
  let vtEff = vt * (1.0 - wet * 0.18);
  let brakeZ = clamp(in.col.g * (1.0 + wet * 0.35), 0.0, 1.0);
  // Modo 1 = solo zonas de frenada
  if (mode < 1.5 && brakeZ < 0.16) { discard; }

  // Relación velocidad real vs velocidad óptima del tramo
  let over = (vNow - vtEff) / max(0.14, vtEff);
  let brakeNeed = clamp(max(brakeZ * 1.15, (over + 0.05) * 3.8), 0.0, 1.0);
  let colG = vec3f(0.10, 0.92, 0.36);
  let colY = vec3f(0.98, 0.76, 0.08);
  let colR = vec3f(0.98, 0.12, 0.10);
  let col = select(
    mix(colG, colY, clamp(brakeNeed * 2.0, 0.0, 1.0)),
    mix(colY, colR, clamp((brakeNeed - 0.5) * 2.0, 0.0, 1.0)),
    brakeNeed > 0.5
  );

  // Chevrons direccionales animados (>>>) cada 6 m + bordes suaves
  let u = abs(in.uv.x - 0.5) * 2.0; // 0 centro .. 1 borde
  let edgeMask = 1.0 - smoothstep(0.62, 1.0, u);
  let chevPhase = fract((in.uv.y - animT * 6.5 - u * 1.8) / 6.0);
  let chev = smoothstep(0.08, 0.22, chevPhase) * (1.0 - smoothstep(0.58, 0.76, chevPhase));
  let alpha = edgeMask * (0.28 + 0.52 * chev) * distFade * select(1.0, smoothstep(0.16, 0.42, brakeZ), mode < 1.5);
  if (alpha < 0.02) { discard; }
  return vec4f(col * 1.15, alpha * 0.78);
}
`;
}

const RacingLine3D = (() => {
  const STORAGE_KEY = "carreras_racing_line_v1";
  const MODES = Object.freeze(["off", "braking", "full"]);
  let _mode = (() => {
    try {
      const saved = typeof localStorage !== "undefined" ? localStorage.getItem(STORAGE_KEY) : null;
      return MODES.includes(saved) ? saved : "off";
    } catch {
      return "off";
    }
  })();

  let _fam = null;
  let _mesh = null;
  let _slot = -1;
  let _builtTrackId = null;
  let _toast = null;
  let _toastTimer = null;

  /**
   * Calcula el nivel de frenada [0..1] y color RGB sugerido según velocidad real vs objetivo.
   * @param {number} playerMs - Velocidad actual del jugador (m/s).
   * @param {number} targetMs - Velocidad óptima del tramo (m/s).
   * @param {number} [brakeZone=0] - Intensidad de zona de frenada [0..1].
   * @returns {{ brakeNeed: number, color: string }} Nivel de frenada y etiqueta de color.
   */
  function evaluateColor(playerMs, targetMs, brakeZone = 0, wetness = 0) {
    const wet = Math.max(0, Math.min(1, wetness || 0));
    const vt = Math.max(7.2, (targetMs || 30) * (1 - wet * 0.18));
    const over = ((playerMs || 0) - vt) / vt;
    const effBrakeZ = Math.min(1, brakeZone * (1 + wet * 0.35));
    const brakeNeed = Math.max(0, Math.min(1, Math.max(effBrakeZ * 1.15, (over + 0.05) * 3.8)));
    const color = brakeNeed > 0.62 ? "red" : brakeNeed > 0.25 ? "amber" : "green";
    return { brakeNeed, color };
  }

  /**
   * Establece o alterna el modo de la trazada óptima 3D ("off" | "braking" | "full").
   * @param {string} [nextMode] - Modo explícito o indefinido para ciclar.
   * @returns {string} Modo resultante.
   */
  function setMode(nextMode) {
    if (nextMode && MODES.includes(nextMode)) {
      _mode = nextMode;
    } else {
      _mode = MODES[(MODES.indexOf(_mode) + 1) % MODES.length];
    }
    try {
      if (typeof localStorage !== "undefined") localStorage.setItem(STORAGE_KEY, _mode);
    } catch {}
    _showToast();
    return _mode;
  }

  /** Cicla al siguiente modo de trazada óptima 3D. @returns {string} */
  function cycleMode() {
    return setMode();
  }

  /** Devuelve el modo activo ("off" | "braking" | "full"). @returns {string} */
  function getMode() {
    return _mode;
  }

  function _showToast() {
    if (typeof document === "undefined" || !document.body) return;
    if (!_toast) {
      _toast = document.createElement("div");
      _toast.id = "hud-racing-line-toast";
      _toast.style.cssText =
        "position:fixed;top:64px;left:50%;transform:translateX(-50%);z-index:25;" +
        "padding:6px 14px;border-radius:999px;background:rgba(9,13,22,0.88);" +
        "border:1px solid rgba(74,222,128,0.5);color:#f8fafc;font:800 11.5px/1.2 system-ui,sans-serif;" +
        "letter-spacing:0.05em;pointer-events:none;transition:opacity 0.25s;";
      document.body.appendChild(_toast);
    }
    const labels = {
      off: "TRAZADA ÓPTIMA 3D: OCULTA [L]",
      braking: "TRAZADA ÓPTIMA 3D: SOLO FRENADAS [L]",
      full: "TRAZADA ÓPTIMA 3D: COMPLETA [L]",
    };
    _toast.textContent = labels[_mode] || labels.off;
    _toast.style.opacity = "1";
    if (_toastTimer) clearTimeout(_toastTimer);
    _toastTimer = setTimeout(() => {
      if (_toast) _toast.style.opacity = "0";
    }, 2000);
  }

  /**
   * Construye la malla 3D de la cinta de trazada óptima para el circuito activo TRK.
   * @returns {boolean} True si se construyó correctamente en WebGPU.
   */
  function build() {
    if (
      typeof TRK === "undefined" ||
      !TRK ||
      !TRK.N ||
      typeof trackPos !== "function" ||
      typeof MeshBuilder === "undefined" ||
      typeof mkFwdFamily !== "function" ||
      typeof R === "undefined" ||
      !R ||
      typeof G === "undefined" ||
      !G ||
      !G.dev
    ) {
      return false;
    }
    if (_builtTrackId === TRK.id && _mesh) return true;
    if (!_fam) {
      _fam = mkFwdFamily("racingLine", {
        src: "mat_racing_line",
        blend: {
          color: { srcFactor: "src-alpha", dstFactor: "one-minus-src-alpha" },
          alpha: { srcFactor: "one", dstFactor: "one-minus-src-alpha" },
        },
        cull: "none",
      });
    }
    if (_slot < 0 && typeof objSlot === "function") {
      _slot = objSlot();
      if (typeof objModel === "function" && typeof m4ident === "function") {
        m4ident(objModel(_slot));
        if (typeof objPrev === "function") m4ident(objPrev(_slot));
      }
    }

    const n = TRK.N;
    const ds = TRK.ds || 4;
    const vtArr = typeof AI !== "undefined" && AI && AI.vt && AI.vt.length === n ? AI.vt : null;
    const lineArr = Array.isArray(TRK.aiLine) && TRK.aiLine.length === n ? TRK.aiLine : null;
    const halfW = 0.62;
    const mb = new MeshBuilder(n * 2 + 8);
    const pL = new Float64Array(5);
    const pR = new Float64Array(5);

    for (let i = 0; i <= n; i++) {
      const idx = i % n;
      const nxt = (idx + 3) % n;
      const s = i * ds;
      const dC = lineArr ? lineArr[idx] : 0;
      const vt = vtArr ? Math.max(8, vtArr[idx] || 40) : 55;
      const vtAhead = vtArr ? Math.max(8, vtArr[nxt] || 40) : 55;
      const decel = Math.max(0, (vt - vtAhead) / Math.max(12, 3 * ds));
      const brakeZ = Math.max(0, Math.min(1, decel * 1.45));
      const vtNorm = Math.max(0.08, Math.min(1.0, vt / 90.0));

      trackPos(s, dC - halfW, pL);
      trackPos(s, dC + halfW, pR);
      mb.color(vtNorm, brakeZ, 0.5, 1.0);
      mb.v(pL[0], pL[1] + 0.045, pL[2], 0, 1, 0, 0, s);
      mb.v(pR[0], pR[1] + 0.045, pR[2], 0, 1, 0, 1, s);
      if (i > 0) {
        const b = (i - 1) * 2;
        mb.tri(b, b + 1, b + 2);
        mb.tri(b + 1, b + 3, b + 2);
      }
    }

    _mesh = mb.upload();
    _builtTrackId = TRK.id || "__trk__";
    if (Array.isArray(R.transparents) && !R.transparents.includes(_drawable)) {
      R.transparents.push(_drawable);
    }
    return true;
  }

  const _drawable = {
    draw(pass) {
      if (_mode === "off" || !_fam || !_fam.pipe || !_mesh || !_mesh.count || _slot < 0) return;
      R.dyn2[0] = _slot * 256;
      pass.setPipeline(_fam.pipe);
      pass.setBindGroup(2, R.objBG, R.dyn2, 0, 1);
      pass.setVertexBuffer(0, _mesh.vb);
      pass.setIndexBuffer(_mesh.ib, "uint32");
      pass.drawIndexed(_mesh.count);
    },
  };

  /**
   * Actualiza los parámetros GPU de la cinta 3D (zero-allocation por frame).
   * @param {object} veh - Estado del vehículo del jugador.
   * @returns {void}
   */
  function update(veh) {
    if (_mode === "off" || !veh) return;
    if (typeof TRK !== "undefined" && TRK && TRK.N && (!_mesh || _builtTrackId !== (TRK.id || "__trk__"))) {
      build();
    }
    if (_slot < 0 || typeof objParams !== "function") return;
    const p = objParams(_slot);
    if (!p) return;
    const spd = Math.hypot(veh.vx || 0, veh.vy || 0);
    p[0] = spd / 90.0;
    p[1] = _mode === "full" ? 2.0 : 1.0;
    p[2] = veh.s || 0;
    p[3] = typeof TRK !== "undefined" && TRK && TRK.L ? TRK.L : 5000;
    p[4] = typeof WeatherSystem !== "undefined" ? WeatherSystem.getWetness() : 0.0;
    p[5] = (veh.time || 0) % 600.0;
    p[6] = 0;
    p[7] = 0;
  }

  if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
    window.addEventListener("keydown", (e) => {
      if (e.code === "KeyL" && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const tag = e.target && e.target.tagName;
        if (tag !== "INPUT" && tag !== "TEXTAREA" && tag !== "SELECT") {
          cycleMode();
        }
      }
    });
  }

  return {
    MODES,
    build,
    update,
    setMode,
    cycleMode,
    getMode,
    evaluateColor,
  };
})();

if (typeof globalThis !== "undefined") globalThis.RacingLine3D = RacingLine3D;
if (typeof module !== "undefined" && module.exports) module.exports = RacingLine3D;
