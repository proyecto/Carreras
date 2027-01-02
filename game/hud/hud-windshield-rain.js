"use strict";
/**
 * game/hud/hud-windshield-rain.js
 * Efecto de gotas de lluvia dinámicas y limpiaparabrisas animado en vista Cockpit (zero-allocation).
 *
 * Responsabilidad Única (SRP):
 * - Simular un pool preasignado de gotas de agua en el parabrisas que se deslizan según la velocidad.
 * - Renderizar un brazo limpiaparabrisas animado que barre físicamente las gotas en su arco de barrido.
 */

const WindshieldRainHUD = (() => {
  const MAX_DROPS = 96;
  // [x, y, r, vy, vx, alpha] por gota (normalizado 0..1)
  const _drops = new Float32Array(MAX_DROPS * 6);
  let _canvas = null;
  let _ctx = null;
  let _wiperPhase = 0;
  let _seed = 1337;

  /**
   * Generador pseudoaleatorio ligero [0..1) sin asignaciones.
   * @returns {number} Número en [0..1).
   */
  function _rnd() {
    _seed = (_seed * 1664525 + 1013904223) | 0;
    return ((_seed >>> 0) & 0xffffff) / 0x1000000;
  }

  /**
   * Garantiza la existencia del canvas superpuesto para el parabrisas en vista cockpit.
   * @returns {CanvasRenderingContext2D|null} Contexto 2D o null fuera de navegador.
   */
  function _ensureCanvas() {
    if (typeof document === "undefined" || !document.body) return null;
    if (!_canvas) {
      _canvas = document.getElementById("hud-windshield-rain");
      if (!_canvas) {
        _canvas = document.createElement("canvas");
        _canvas.id = "hud-windshield-rain";
        _canvas.style.cssText =
          "position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:12;display:none;";
        document.body.appendChild(_canvas);
      }
      _ctx = _canvas.getContext("2d");
    }
    return _ctx;
  }

  /**
   * Avanza la simulación de gotas y limpiaparabrisas un paso dt (zero-allocation).
   * @param {number} dt - Paso de tiempo en segundos.
   * @param {number} rainIntensity - Intensidad de lluvia [0..1].
   * @param {number} speedMs - Velocidad actual del coche (m/s).
   * @returns {number} Ángulo actual del limpiaparabrisas en radianes [-1.15 .. +1.15].
   */
  function step(dt, rainIntensity, speedMs) {
    const rain = Math.max(0, Math.min(1, rainIntensity || 0));
    if (rain < 0.04) {
      _wiperPhase = 0;
      return -1.15;
    }
    const freq = 0.75 + rain * 1.45;
    _wiperPhase = (_wiperPhase + dt * freq * Math.PI) % (Math.PI * 2);
    const wiperAng = Math.sin(_wiperPhase) * 1.12;
    const spdK = Math.min(1.8, (speedMs || 0) / 40);

    for (let i = 0; i < MAX_DROPS; i++) {
      const o = i * 6;
      let a = _drops[o + 5];
      if (a <= 0.01) {
        if (_rnd() < rain * 0.25) {
          _drops[o] = 0.05 + _rnd() * 0.90;
          _drops[o + 1] = 0.04 + _rnd() * 0.82;
          _drops[o + 2] = 1.6 + _rnd() * 2.8;
          _drops[o + 3] = 0.06 + _rnd() * 0.14;
          _drops[o + 4] = (_drops[o] - 0.5) * 0.25;
          _drops[o + 5] = 0.45 + _rnd() * 0.45;
        }
        continue;
      }
      // En alta velocidad las gotas suben y se abren hacia los laterales por el flujo aerodinámico
      const dy = spdK > 0.35 ? -_drops[o + 3] * spdK * 1.6 : _drops[o + 3] * 0.45;
      _drops[o] += _drops[o + 4] * spdK * dt;
      _drops[o + 1] += dy * dt;
      _drops[o + 5] = Math.max(0, a - dt * 0.14);

      // Barrido físico del limpiaparabrisas centrado en (0.5, 1.04)
      const dxW = _drops[o] - 0.5;
      const dyW = 1.04 - _drops[o + 1];
      const distW = Math.hypot(dxW, dyW);
      if (distW < 0.82 && dyW > 0.05) {
        const dropAng = Math.atan2(dxW, dyW);
        if (Math.abs(dropAng - wiperAng) < 0.09) {
          _drops[o + 5] = 0;
        }
      }
      if (_drops[o + 1] < 0.0 || _drops[o + 1] > 1.0 || _drops[o] < 0.0 || _drops[o] > 1.0) {
        _drops[o + 5] = 0;
      }
    }
    return wiperAng;
  }

  /**
   * Dibuja gotas y limpiaparabrisas sobre el viewport cuando el jugador está en vista cockpit bajo lluvia.
   * @returns {void}
   */
  function draw() {
    const isCockpit = typeof GS !== "undefined" && GS.cam === 3;
    const isPhoto = typeof ReplaySystem !== "undefined" && ReplaySystem.isPhotoMode();
    const rain =
      typeof WeatherSystem !== "undefined"
        ? WeatherSystem.getRainIntensity()
        : typeof GAME !== "undefined" && GAME.weather === "wet"
          ? 0.8
          : 0.0;

    const wsCrack =
      typeof VEH !== "undefined" && VEH && VEH.damage ? VEH.damage.windshield || 0 : 0;

    if (!isCockpit || isPhoto || (rain < 0.04 && wsCrack < 0.15)) {
      if (_canvas && _canvas.style.display !== "none") _canvas.style.display = "none";
      return;
    }
    const ctx = _ensureCanvas();
    if (!ctx || !_canvas) return;
    if (_canvas.style.display !== "block") _canvas.style.display = "block";
    const W = window.innerWidth || 1280;
    const H = window.innerHeight || 720;
    if (_canvas.width !== W || _canvas.height !== H) {
      _canvas.width = W;
      _canvas.height = H;
    }
    const dt = typeof RT !== "undefined" && RT[1] > 0 && RT[1] < 0.2 ? RT[1] : 1 / 60;
    const spd = typeof GS !== "undefined" ? GS.speed || 0 : 0;
    const wiperAng = step(dt, rain, spd);

    ctx.clearRect(0, 0, W, H);
    const streakLen = Math.min(26, spd * 0.35);
    ctx.lineCap = "round";
    for (let i = 0; i < MAX_DROPS; i++) {
      const o = i * 6;
      const a = _drops[o + 5];
      if (a <= 0.02) continue;
      const x = _drops[o] * W;
      const y = _drops[o + 1] * H;
      const r = _drops[o + 2];
      ctx.strokeStyle = `rgba(215,232,248,${(a * 0.52).toFixed(2)})`;
      ctx.lineWidth = r;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - _drops[o + 4] * streakLen, y + Math.max(2, streakLen * 0.65));
      ctx.stroke();
    }

    // Brazo limpiaparabrisas central estilo GT3 (solo bajo lluvia)
    if (rain >= 0.04) {
      const pivX = W * 0.5;
      const pivY = H * 1.04;
      const armLen = H * 0.78;
      const tipX = pivX + Math.sin(wiperAng) * armLen;
      const tipY = pivY - Math.cos(wiperAng) * armLen;
      ctx.strokeStyle = "rgba(12,14,18,0.88)";
      ctx.lineWidth = Math.max(5, W * 0.0045);
      ctx.beginPath();
      ctx.moveTo(pivX, pivY);
      ctx.lineTo(tipX, tipY);
      ctx.stroke();
    }

    // Grietas en el parabrisas en vista cabina tras impacto frontal severo (se limpian al reparar en boxes)
    if (wsCrack >= 0.15) {
      ctx.save();
      const ox = W * 0.32;
      const oy = H * 0.30;
      const rays = wsCrack > 0.5 ? 11 : 7;
      const rad = Math.min(W, H) * (0.14 + wsCrack * 0.24);
      ctx.strokeStyle = `rgba(226, 238, 255, ${(0.28 + wsCrack * 0.42).toFixed(2)})`;
      ctx.lineWidth = 1.25;
      for (let r = 0; r < rays; r++) {
        const ang = (r / rays) * Math.PI * 2 + 0.35;
        const len = rad * (0.55 + ((r * 37) % 10) * 0.06);
        const mx = ox + Math.cos(ang + 0.12) * len * 0.52;
        const my = oy + Math.sin(ang + 0.12) * len * 0.52;
        ctx.beginPath();
        ctx.moveTo(ox, oy);
        ctx.lineTo(mx, my);
        ctx.lineTo(ox + Math.cos(ang) * len, oy + Math.sin(ang) * len);
        ctx.stroke();
      }
      if (wsCrack > 0.4) {
        ctx.beginPath();
        ctx.arc(ox, oy, rad * 0.28, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  return { step, draw };
})();

if (typeof globalThis !== "undefined") globalThis.WindshieldRainHUD = WindshieldRainHUD;
if (typeof module !== "undefined" && module.exports) module.exports = WindshieldRainHUD;
