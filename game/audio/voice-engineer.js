"use strict";
/**
 * game/audio/voice-engineer.js
 * Spotter e Ingeniero de Pista por voz en tiempo real (estilo Crew Chief / iRacing).
 *
 * Responsabilidad Única (SRP):
 * - Emitir avisos breves por radio (Web Speech API + tono squelch procedural) sobre punto ciego
 *   ("Coche a la izquierda / derecha / libre"), banderas amarillas, lluvia y desgaste/combustible.
 * - Aplicar control de cadencia (anti-spam) y permitir activar/silenciar con la tecla K.
 */

const VoiceEngineer = (() => {
  const STORAGE_KEY = "carreras_voice_engineer_v1";
  let _enabled = (() => {
    try {
      const v = typeof localStorage !== "undefined" ? localStorage.getItem(STORAGE_KEY) : null;
      return v === null ? true : v === "1";
    } catch {
      return true;
    }
  })();

  let _lastCheckMs = 0;
  let _lastSpeakMs = 0;
  let _prevLeft = false;
  let _prevRight = false;
  let _prevFlag = 0;
  let _rainWarned = false;
  let _tyreWarned = false;
  let _fuelWarned = false;
  let _lastDmgSeq = 0;
  let _overheatWarned = false;
  let _lastMsg = "";

  /**
   * Emite un breve beep de radio (squelch) usando el sintetizador nativo si está disponible.
   * @param {boolean} [closing=false] - True para tono de cierre más grave.
   * @returns {void}
   */
  function _radioBeep(closing = false) {
    if (typeof sndBeep === "function") {
      sndBeep(closing ? 680 : 1220, 0.045, 0.14);
    }
  }

  /**
   * Pronuncia un mensaje corto de radio con filtro de cadencia.
   * @param {string} text - Frase a locutar.
   * @param {boolean} [urgent=false] - True para interrumpir locuciones previas (punto ciego).
   * @returns {boolean} True si se encoló o registró el mensaje.
   */
  function speak(text, urgent = false) {
    if (!_enabled || !text) return false;
    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    if (!urgent && now - _lastSpeakMs < 3800) return false;
    if (urgent && now - _lastSpeakMs < 1100) return false;
    _lastSpeakMs = now;
    _lastMsg = text;
    _radioBeep(false);
    if (typeof window !== "undefined" && window.speechSynthesis && typeof SpeechSynthesisUtterance !== "undefined") {
      try {
        if (urgent) window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(text);
        u.lang = "es-ES";
        u.rate = 1.15;
        u.pitch = 0.92;
        u.volume = 0.85;
        u.onend = () => _radioBeep(true);
        window.speechSynthesis.speak(u);
      } catch {
        /* navegador bloqueó síntesis sin interacción previa */
      }
    }
    return true;
  }

  /**
   * Evalúa el estado de carrera a baja frecuencia (~5 Hz) y dispara avisos de spotter/ingeniero.
   * @returns {void}
   */
  function step() {
    if (!_enabled || typeof VEH === "undefined" || !VEH) return;
    const inRace =
      typeof UI === "undefined" || (typeof ST !== "undefined" && UI.state === ST.RACE);
    if (!inRace) return;
    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    if (now - _lastCheckMs < 200) return;
    _lastCheckMs = now;

    // 1. Spotter de punto ciego (izquierda / derecha / libre)
    if (
      typeof CockpitMirrorHUD !== "undefined" &&
      typeof gridManagerInstance !== "undefined" &&
      gridManagerInstance &&
      Array.isArray(gridManagerInstance.rivals)
    ) {
      const prox = CockpitMirrorHUD.evaluateProximity(VEH, gridManagerInstance.rivals);
      if (prox.left && prox.right && (!_prevLeft || !_prevRight)) {
        speak("Tres en paralelo, mantén el centro", true);
      } else if (prox.left && !_prevLeft) {
        speak("Coche a la izquierda, mantén línea", true);
      } else if (prox.right && !_prevRight) {
        speak("Coche a la derecha, mantén línea", true);
      } else if (!prox.left && !prox.right && (_prevLeft || _prevRight)) {
        speak("Libre", true);
      }
      _prevLeft = prox.left;
      _prevRight = prox.right;
    }

    // 2. Banderas FIA
    const flag = VEH.activeFlag || 0;
    if (flag === 1 && _prevFlag !== 1) speak("Bandera amarilla delante, precaución", false);
    _prevFlag = flag;

    // 3. Lluvia entrante en clima dinámico
    if (typeof WeatherSystem !== "undefined") {
      const rain = WeatherSystem.getRainIntensity();
      if (rain > 0.22 && !_rainWarned) {
        _rainWarned = true;
        speak("Empieza a llover, prepara neumáticos de lluvia", false);
      } else if (rain < 0.05) {
        _rainWarned = false;
      }
    }

    // 4. Desgaste crítico de neumáticos y combustible bajo
    if (VEH.tyreWear) {
      const maxW = Math.max(VEH.tyreWear[0], VEH.tyreWear[1], VEH.tyreWear[2], VEH.tyreWear[3]);
      if (maxW > 0.78 && !_tyreWarned) {
        _tyreWarned = true;
        speak("Neumáticos al límite, entra a boxes esta vuelta", false);
      } else if (maxW < 0.2) {
        _tyreWarned = false;
      }
    }
    if (Number.isFinite(VEH.fuel) && VEH.fuel < 6.5 && !_fuelWarned) {
      _fuelWarned = true;
      speak("Combustible bajo, box en esta vuelta", false);
    } else if (Number.isFinite(VEH.fuel) && VEH.fuel > 15) {
      _fuelWarned = false;
    }

    // 5. Avisos específicos de subsistemas dañados y averías espontáneas
    if (VEH.damage && VEH.damage.lastEventSeq && VEH.damage.lastEventSeq !== _lastDmgSeq) {
      _lastDmgSeq = VEH.damage.lastEventSeq;
      const ev = VEH.damage.lastEvent;
      if (ev === "BODYWORK") speak("Solo daño de chapa, pierdes algo de punta pero la dirección está bien", false);
      else if (ev === "RADIATOR") speak("Radiador tocado, vigila agua y aceite, haz lift and coast", true);
      else if (ev === "SUSP") speak("Daño en suspensión, cuidado con la dirección en frenada", true);
      else if (ev === "AERO") speak("Daño aerodinámico, menos carga en curva rápida", false);
      else if (ev === "GEARBOX") speak("Caja de cambios tocada, suaviza las reducciones", true);
      else if (ev === "ENGINE") speak("Daño de motor, pérdida de potencia", true);
      else if (ev === "FAIL_RADIATOR") speak("Avería mecánica: fuga en el radiador, controla la temperatura", true);
      else if (ev === "FAIL_GEARBOX") speak("Avería mecánica en la caja de cambios, cambios más lentos", true);
      else if (ev === "FAIL_BRAKES") speak("Avería en los frenos, anticipa las frenadas", true);
      else if (ev === "FAIL_ENGINE") speak("Avería de motor detectada, pérdida de potencia, valora entrar a boxes", true);
      else if (ev === "MEATBALL") speak("Bandera meatball por daño mecánico, tienes tres vueltas para entrar a boxes", true);
      else if (ev === "MEATBALL_REMIND") speak("Recuerda la bandera meatball, debes entrar a boxes a reparar", true);
      else if (ev === "MEATBALL_DSQ") speak("Descalificados por ignorar la bandera meatball", true);
      else if (ev && ev.startsWith("PUNCTURE_")) speak("Pinchazo lento detectado, la presión está cayendo, entra a boxes", true);
      else if (ev && ev.startsWith("BLOWOUT_")) speak("Reventón de neumático, reduce velocidad y vuelve despacio a boxes", true);
    }
    if ((VEH.waterTemp || 80) > 113 || (VEH.oilTemp || 85) > 125) {
      if (!_overheatWarned) {
        _overheatWarned = true;
        speak("Temperaturas críticas de agua y aceite, sal del rebufo y haz lift and coast", true);
      }
    } else if ((VEH.waterTemp || 80) < 104 && (VEH.oilTemp || 85) < 116) {
      _overheatWarned = false;
    }
  }

  /**
   * Activa o desactiva la radio del ingeniero (tecla K).
   * @param {boolean} [force] - Valor explícito o indefinido para alternar.
   * @returns {boolean} Estado resultante.
   */
  function toggle(force) {
    _enabled = typeof force === "boolean" ? force : !_enabled;
    try {
      if (typeof localStorage !== "undefined") localStorage.setItem(STORAGE_KEY, _enabled ? "1" : "0");
    } catch {}
    if (typeof VEH !== "undefined" && VEH) {
      VEH.trackLimitToast = _enabled ? "RADIO INGENIERO: ACTIVADA [K]" : "RADIO INGENIERO: SILENCIADA [K]";
      VEH.trackLimitToastTimer = 1.8;
    }
    return _enabled;
  }

  /** @returns {boolean} True si la radio por voz está activa. */
  function isEnabled() { return _enabled; }
  /** @returns {string} Último mensaje emitido por radio. */
  function getLastMessage() { return _lastMsg; }

  if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
    window.addEventListener("keydown", (e) => {
      if (e.code === "KeyK" && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const tag = e.target && e.target.tagName;
        if (tag !== "INPUT" && tag !== "TEXTAREA" && tag !== "SELECT") toggle();
      }
    });
  }

  return { speak, step, toggle, isEnabled, getLastMessage };
})();

if (typeof globalThis !== "undefined") globalThis.VoiceEngineer = VoiceEngineer;
if (typeof module !== "undefined" && module.exports) module.exports = VoiceEngineer;
