"use strict";
/**
 * pit-hud.js - Interfaz HUD emergente de boxes, parada en pit y avisos de pass-through.
 * Responsabilidad Única (SRP):
 * - Crear y actualizar el panel DOM de estado de boxes y barra de progreso.
 * - Gestionar el selector interactivo de compuesto de neumático durante la parada.
 */
(() => {
  const PIT_CFG =
    (typeof window !== "undefined" &&
      /** @type {any} */ (window).__CFG_GAME_PIT_SYSTEM) ||
    (typeof require === "function"
      ? (() => {
          try {
            return require("../../config/game/pit-system.json");
          } catch {
            return {};
          }
        })()
      : {});
  const _pC = (PIT_CFG && PIT_CFG.pitSystem) || {};
  const _ypC = (_pC && _pC.yellowLinePenalty) || {};
  const _ypv = (k, def) =>
    _ypC[k] && _ypC[k].value !== undefined ? _ypC[k].value : def;

  let _hudEl = null;
  let _hudBar = null;
  let _hudTitle = null;
  let _hudSub = null;
  let _compoundOptions = null;
  let _compoundButtons = [];
  let _lastKey = "";

  /**
   * Crea el contenedor de botones para seleccionar compuesto de neumático durante la parada.
   * @param {(veh: any, compound: string) => boolean} onSelectCompound - Callback de selección.
   * @returns {HTMLDivElement} Elemento DOM con los botones de compuestos.
   */
  function createCompoundOptions(onSelectCompound) {
    const el = document.createElement("div");
    el.setAttribute("aria-label", "Elegir compuesto para la siguiente salida");
    el.style.cssText =
      "display:none;align-items:center;justify-content:center;gap:8px;margin-top:10px;" +
      "pointer-events:auto;";
    const parts =
      typeof GarageSetup !== "undefined" &&
      GarageSetup.parts &&
      Array.isArray(GarageSetup.parts.tyre)
        ? GarageSetup.parts.tyre
        : [
            { id: "soft", short: "SOFT" },
            { id: "medium", short: "MED" },
            { id: "hard", short: "HARD" },
          ];
    _compoundButtons = parts.map((part) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = part.short || part.name || part.id;
      button.setAttribute(
        "aria-label",
        `Elegir compuesto ${part.name || part.short || part.id}`,
      );
      button.setAttribute("aria-pressed", "false");
      button.style.cssText =
        "pointer-events:auto;padding:6px 12px;border:1px solid rgba(255,255,255,.25);" +
        "border-radius:6px;background:rgba(255,255,255,.08);color:#fff;" +
        "font:700 12px/1.2 'Helvetica Neue',Arial,sans-serif;cursor:pointer;";
      button.addEventListener("click", () => {
        const vehicle = typeof VEH !== "undefined" ? VEH : null;
        if (onSelectCompound && onSelectCompound(vehicle, part.id)) {
          _lastKey = "";
          updateHud(true, onSelectCompound);
        }
      });
      el.appendChild(button);
      return { button, id: part.id };
    });
    return el;
  }

  /**
   * Actualiza el estado visual de los botones de compuesto según el seleccionado en el vehículo.
   * @param {any} veh - Vehículo del jugador.
   * @returns {void}
   */
  function updateCompoundOptions(veh) {
    const selected = veh.pitTargetCompound || veh.tyreCompound || "medium";
    for (const { button, id } of _compoundButtons) {
      const isSelected = id === selected;
      button.setAttribute("aria-pressed", String(isSelected));
      button.style.background = isSelected
        ? "rgba(56,189,248,.28)"
        : "rgba(255,255,255,.08)";
      button.style.borderColor = isSelected
        ? "rgba(56,189,248,.95)"
        : "rgba(255,255,255,.25)";
    }
  }

  /**
   * Crea o actualiza el panel HUD emergente de boxes y penalizaciones pass-through.
   * @param {boolean} visible - Indica si el HUD está activo en la vista actual.
   * @param {(veh: any, compound: string) => boolean} [onSelectCompound] - Callback de selección de compuesto.
   * @returns {void}
   */
  function updateHud(visible, onSelectCompound) {
    if (
      typeof document === "undefined" ||
      !document.body ||
      typeof VEH === "undefined"
    )
      return;
    const v = /** @type {any} */ (VEH);
    const active = !!(
      visible &&
      (v.pitLimiter ||
        v.pitState === "SERVICING" ||
        v.pitState === "BOX" ||
        (v.pitDoneFlash || 0) > 0 ||
        v.passThroughPending ||
        (v.passThroughClearFlash || 0) > 0)
    );
    if (!active) {
      if (_hudEl && _lastKey !== "OFF") {
        _hudEl.style.display = "none";
        _lastKey = "OFF";
      }
      return;
    }
    if (!_hudEl) {
      const el = document.createElement("div");
      el.id = "hpit";
      el.style.cssText =
        "position:fixed;top:22%;left:50%;transform:translateX(-50%);z-index:16;" +
        "min-width:290px;padding:10px 20px;border-radius:8px;background:rgba(14,16,22,0.92);" +
        "border:1.5px solid rgba(255,190,40,0.9);color:#fff;font-family:'Helvetica Neue',Arial,sans-serif;" +
        "box-shadow:0 8px 28px rgba(0,0,0,0.6);pointer-events:none;text-align:center;";
      const t = document.createElement("div");
      t.style.cssText =
        "font:800 15px/1.25 'Helvetica Neue',Arial,sans-serif;letter-spacing:0.08em;text-transform:uppercase;";
      const s = document.createElement("div");
      s.style.cssText =
        "font:600 12px/1.3 'Helvetica Neue',Arial,sans-serif;color:#d6dce6;margin-top:3px;";
      const track = document.createElement("div");
      track.style.cssText =
        "height:6px;margin-top:8px;border-radius:4px;background:rgba(255,255,255,0.16);overflow:hidden;display:none;";
      const bar = document.createElement("div");
      bar.style.cssText =
        "height:100%;width:0%;background:linear-gradient(90deg,#f59e0b,#22c55e);transition:width 0.08s linear;";
      track.appendChild(bar);
      _compoundOptions = createCompoundOptions(onSelectCompound);
      el.appendChild(t);
      el.appendChild(s);
      el.appendChild(track);
      el.appendChild(_compoundOptions);
      document.body.appendChild(el);
      _hudEl = el;
      _hudTitle = t;
      _hudSub = s;
      _hudBar = bar;
      _hudEl._track = track;
    }

    let title = "";
    let sub = "";
    let border = "rgba(255,190,40,0.9)";
    let pct = -1;
    if (v.pitState === "SERVICING") {
      const dur = v.pitDuration || 3.5;
      const rem = Math.max(0, v.pitTimer || 0);
      pct = Math.min(100, Math.max(0, ((dur - rem) / dur) * 100));
      title = "PARADA EN BOXES";
      const fTxt =
        typeof v.fuel === "number" ? ` · ⛽ ${v.fuel.toFixed(0)} L` : "";
      sub = `Repostando y reparando… ${rem.toFixed(1)} s${fTxt} · Elige compuesto`;
      border = "rgba(56,189,248,0.95)";
    } else if (v.passThroughPending && v.pitLimiter) {
      const minSec = _ypv("minPitZoneSec", 3.0);
      pct = Math.min(
        100,
        Math.max(0, ((v.passThroughPitTime || 0) / minSec) * 100),
      );
      title = `CUMPLIENDO PASS-THROUGH — ${v.pitSpeedLimit || 80} KM/H`;
      sub = "Atraviesa la calle de boxes sin parar hasta la salida";
      border = "rgba(249,115,22,0.95)";
    } else if ((v.passThroughClearFlash || 0) > 0) {
      title = "PASS-THROUGH CUMPLIDO";
      sub = "Sanción saldada — incorpórate a pista con seguridad";
      border = "rgba(34,197,94,0.95)";
    } else if (v.passThroughPending) {
      const limLap = v.passThroughDeadlineLap || (v.laps || 0) + 3;
      const reasonTxt =
        v.passThroughReason === "forcing_off_track"
          ? "Empujaste a un rival fuera de pista"
          : v.passThroughReason === "commitment_abort"
            ? "Cruzaste la línea de compromiso y volviste a pista"
            : v.passThroughReason === "commitment_missed"
              ? "Entraste a boxes sin cruzar la línea de compromiso"
              : "Línea amarilla rebasada sin justificación";
      title = "PENALIZACIÓN: PASS-THROUGH";
      sub = `${reasonTxt} · Pasa por boxes sin parar (antes V.${limLap})`;
      border = "rgba(239,68,68,0.95)";
    } else if ((v.pitDoneFlash || 0) > 0) {
      title = "¡BOX COMPLETADO — SAL A PISTA!";
      sub = `Parada #${v.pitStops || 1} · Repostado y neumáticos frescos · Límite ${v.pitSpeedLimit || 80} km/h`;
      border = "rgba(34,197,94,0.95)";
    } else if (v.pitState === "BOX") {
      title = "EN TU CAJÓN DE BOX";
      sub = "Frena para iniciar la parada en boxes";
      border = "rgba(34,197,94,0.95)";
    } else {
      const lim = v.pitSpeedLimit || 80;
      const dist = Math.round(v.pitBoxDist || 0);
      title = `PIT LIMITER — ${lim} KM/H`;
      sub =
        v.pitState === "DONE"
          ? "Sal por la línea verde de salida de boxes"
          : dist > 4
            ? `Tu box a ${dist} m (señal verde a la derecha)`
            : dist < -4
              ? `Has pasado tu box (${Math.abs(dist)} m atrás)`
              : "Frena dentro del cajón amarillo";
    }

    const key = `${title}|${sub}|${Math.round(pct)}`;
    if (key !== _lastKey) {
      _lastKey = key;
      _hudEl.style.display = "block";
      _hudEl.style.borderColor = border;
      _hudTitle.textContent = title;
      _hudSub.textContent = sub;
      if (pct >= 0) {
        _hudEl._track.style.display = "block";
        _hudBar.style.width = `${pct.toFixed(1)}%`;
      } else {
        _hudEl._track.style.display = "none";
      }
    }
    if (_compoundOptions) {
      _compoundOptions.style.display =
        v.pitState === "SERVICING" ? "flex" : "none";
      updateCompoundOptions(v);
    }
  }

  if (typeof globalThis !== "undefined") {
    /** @type {any} */ (globalThis).PitHud = {
      updateHud,
    };
  }
})();
