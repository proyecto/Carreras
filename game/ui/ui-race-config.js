"use strict";
// Configuración de rival IA, número de rivales, vueltas y selección
const _RC_CFG =
  typeof ConfigLoader !== "undefined"
    ? ConfigLoader.get("__CFG_GAME_UI_UI_RACE_CONFIG", "../../config/game/ui/ui-race-config.json")
    : (typeof window !== "undefined" && /** @type {any} */ (window).__CFG_GAME_UI_UI_RACE_CONFIG) ||
      (typeof require === "function"
        ? (() => { try { return require("../../config/game/ui/ui-race-config.json"); } catch { return {}; } })()
        : {});
function _rcV(path, fb) {
  return typeof ConfigLoader !== "undefined" ? ConfigLoader.val(_RC_CFG, path, fb) : fb;
}

function uiToggleRival() {
  UI.selRival = !UI.selRival;
  if (UI.selRival && !UI.selRivalCar) {
    uiRerollRival(false);
  }
  uiUpdateRivalDOM();
  uiUpdatePrimaryBtn();
}

function uiToggleGhost() {
  UI.selGhost = !UI.selGhost;
  uiUpdateGhostDOM();
  uiUpdatePrimaryBtn();
}

function uiUpdateGhostDOM() {
  const show = !UI.selRival;
  const on = UI.selGhost !== false;
  const label =
    typeof I18N !== "undefined"
      ? I18N.t(on ? "ghost_btn_enabled" : "ghost_btn_disabled")
      : on
        ? "Fantasma: Activado"
        : "Fantasma: Desactivado";
  const btnMain = $("btn-toggle-ghost");
  const txtMain = $("ghost-toggle-text");
  if (btnMain) {
    btnMain.style.display = show ? "" : "none";
    btnMain.classList.toggle("is-active", on);
    btnMain.setAttribute("aria-pressed", on ? "true" : "false");
  }
  if (txtMain) txtMain.textContent = label;
  const btnOpt = $("b-opt-ghost");
  const txtOpt = $("opt-ghost-text");
  if (btnOpt) {
    btnOpt.style.display = show ? "" : "none";
    btnOpt.classList.toggle("is-active", on);
    btnOpt.setAttribute("aria-pressed", on ? "true" : "false");
  }
  if (txtOpt) txtOpt.textContent = label;
}

function uiChangeRivalCount(val) {
  const minR = _rcV("raceConfig.minRivals", 1);
  const maxR = _rcV("raceConfig.maxRivals", 29);
  const count = Math.max(minR, Math.min(maxR, parseInt(val, 10) || minR));
  UI.selRivalCount = count;
  uiUpdateRivalDOM();
  uiUpdatePrimaryBtn();
}

function uiChangeTotalLaps(val) {
  const minL = _rcV("raceConfig.minLaps", 1);
  const maxL = _rcV("raceConfig.maxLaps", 50);
  const defL = _rcV("raceConfig.defaultLaps", 3);
  const laps = Math.max(minL, Math.min(maxL, parseInt(val, 10) || defL));
  UI.selTotalLaps = laps;
  uiUpdateLapsDOM();
  uiUpdatePrimaryBtn();
}

function uiToggleNight() {
  UI.selNight = !UI.selNight;
  uiUpdateNightDOM();
  uiUpdatePrimaryBtn();
}

function uiUpdateNightDOM() {
  const isNight = !!UI.selNight;
  const pairs = [
    [$("btn-toggle-night"), $("night-toggle-icon"), $("night-toggle-text")],
    [$("b-opt-night"), $("opt-night-icon"), $("opt-night-text")],
  ];
  for (const [btn, icon, txt] of pairs) {
    if (btn) {
      btn.classList.toggle("is-night", isNight);
      btn.setAttribute("aria-pressed", isNight ? "true" : "false");
    }
    if (icon) icon.textContent = isNight ? "🌙" : "☀️";
    if (txt) txt.textContent = isNight ? "Noche" : "Día";
  }
}

function uiToggleWeather() {
  UI.selWeather =
    UI.selWeather === "dry"
      ? "wet"
      : UI.selWeather === "wet"
        ? "dynamic"
        : "dry";
  uiUpdateWeatherDOM();
  uiUpdatePrimaryBtn();
}

function uiUpdateWeatherDOM() {
  const mode = UI.selWeather || "dry";
  const isWet = mode === "wet" || mode === "dynamic";
  const pairs = [
    [$("btn-toggle-weather"), $("weather-toggle-icon"), $("weather-toggle-text")],
    [$("b-opt-weather"), $("opt-weather-icon"), $("opt-weather-text")],
  ];
  for (const [btn, icon, txt] of pairs) {
    if (btn) {
      btn.classList.toggle("is-rain", isWet);
      btn.setAttribute("aria-pressed", isWet ? "true" : "false");
    }
    if (icon) icon.textContent = mode === "wet" ? "🌧️" : mode === "dynamic" ? "🌦️" : "☀️";
    if (txt) txt.textContent = mode === "wet" ? "Lluvia" : mode === "dynamic" ? "Dinámico" : "Sol";
  }
}

function uiChangeSessionMode(val) {
  UI.selSessionMode =
    val === "quali" || val === "practice" ? val : "race";
  uiUpdateSessionModeDOM();
  uiUpdatePrimaryBtn();
}

function uiUpdateSessionModeDOM() {
  const sel = $("session-mode-select");
  if (sel) sel.value = UI.selSessionMode || "race";
  uiUpdateLapsDOM();
}

function _populateLapSelect(sel) {
  if (!sel || sel.options.length > 0) return;
  const options = [1, 2, 3, 5, 7, 10, 15, 20];
  for (const n of options) {
    const opt = document.createElement("option");
    opt.value = String(n);
    opt.textContent = String(n);
    sel.appendChild(opt);
  }
}

function uiUpdateLapsDOM() {
  const laps = Math.max(1, Math.min(50, UI.selTotalLaps || 3));
  UI.selTotalLaps = laps;
  const isPractice = UI.selSessionMode === "practice";
  const selMain = $("lap-count-select");
  const selOpt = $("opt-lap-count-select");
  const wrapOpt = $("opt-lap-count-wrapper");
  if (selMain) {
    _populateLapSelect(selMain);
    selMain.value = String(laps);
    selMain.style.display = isPractice ? "none" : "";
    const lblMain =
      typeof document !== "undefined"
        ? document.querySelector('label[for="lap-count-select"]')
        : null;
    if (lblMain) lblMain.style.display = isPractice ? "none" : "";
  }
  if (selOpt) {
    _populateLapSelect(selOpt);
    selOpt.value = String(laps);
  }
  if (wrapOpt) {
    wrapOpt.style.display = isPractice ? "none" : "";
  }
}

function uiRerollRival(applyChanged = true) {
  const manifest = (typeof window !== "undefined" && window.CAR_MANIFEST) || [];
  const otherPool = manifest.filter((c) => c.id !== UI.selCar);
  const pool = otherPool.length > 0 ? otherPool : manifest;
  if (pool.length === 0) return;
  const candidates = pool.filter((c) => c.id !== UI.selRivalCar);
  const pickFrom = candidates.length > 0 ? candidates : pool;
  const picked = pickFrom[Math.floor(Math.random() * pickFrom.length)];
  UI.selRivalCar = picked.id;
  uiUpdateRivalDOM();
  if (applyChanged) uiUpdatePrimaryBtn();
}

function _populateRivalSelect(sel) {
  const maxR = _rcV("raceConfig.maxRivals", 29);
  if (!sel || sel.options.length === maxR) return;
  sel.innerHTML = "";
  for (let i = 1; i <= maxR; i++) {
    const opt = document.createElement("option");
    opt.value = String(i);
    opt.textContent = String(i);
    sel.appendChild(opt);
  }
}

function uiUpdateRivalDOM() {
  const enabled = !!UI.selRival;
  const maxR = _rcV("raceConfig.maxRivals", 29);
  const count = Math.max(1, Math.min(maxR, UI.selRivalCount || 1));
  UI.selRivalCount = count;
  const manifest = (typeof window !== "undefined" && window.CAR_MANIFEST) || [];
  let rivalCar = manifest.find((c) => c.id === UI.selRivalCar);
  if (!rivalCar && CARS.rival) rivalCar = CARS.rival;
  if (!rivalCar && manifest.length > 0) {
    const pool = manifest.filter((c) => c.id !== UI.selCar);
    rivalCar = pool[0] || manifest[0];
    if (rivalCar) UI.selRivalCar = rivalCar.id;
  }

  const rivalName = rivalCar
    ? typeof I18N !== "undefined"
      ? I18N.carName(rivalCar)
      : rivalCar.name
    : "";
  const rivalSpecs = rivalCar
    ? typeof I18N !== "undefined"
      ? I18N.carSpecs(rivalCar)
      : rivalCar.specs || rivalCar.subtitle || ""
    : "";

  // 1. Selector de cantidad y botón del panel principal
  const btnMain = $("btn-toggle-rival");
  const txtMain = $("rival-toggle-text");
  const subMain = $("rival-panel-model");
  const wrapMain = $("rival-count-wrapper");
  const selMain = $("rival-count-select");

  if (selMain) {
    _populateRivalSelect(selMain);
    selMain.value = String(count);
  }
  if (wrapMain) {
    wrapMain.classList.toggle("is-hidden", !enabled);
  }

  if (btnMain) {
    btnMain.classList.toggle("is-active", enabled);
    btnMain.setAttribute("aria-pressed", enabled ? "true" : "false");
    const icon = btnMain.querySelector(".rival-icon");
    if (icon) icon.textContent = enabled ? "🏁" : "⏱️";
  }
  if (txtMain) {
    txtMain.textContent =
      typeof I18N !== "undefined"
        ? I18N.t(enabled ? "rival_btn_enabled" : "rival_btn_disabled")
        : enabled
          ? "Rival: Activado"
          : "Rival: Desactivado";
  }
  if (subMain) {
    if (!enabled) {
      subMain.textContent =
        typeof I18N !== "undefined"
          ? I18N.t("rival_status_off")
          : "Práctica en solitario · Pista libre";
    } else if (count > 1) {
      subMain.textContent =
        typeof I18N !== "undefined"
          ? I18N.t("rival_count_multiple", { count: count })
          : `${count} rivales en pista · Modelos reales (${rivalName} y +${count - 1})`;
    } else {
      subMain.textContent =
        typeof I18N !== "undefined"
          ? I18N.t("rival_model_label", { name: rivalName })
          : `Rival actual: ${rivalName}`;
    }
  }

  // 2. Selector de cantidad y botón de la pantalla de Opciones
  const btnOpt = $("b-opt-rival");
  const txtOpt = $("opt-rival-text");
  const optName = $("opt-rival-car-name");
  const optSpecs = $("opt-rival-car-specs");
  const btnReroll = $("b-opt-reroll-rival");
  const wrapOpt = $("opt-rival-count-wrapper");
  const selOpt = $("opt-rival-count-select");

  if (selOpt) {
    _populateRivalSelect(selOpt);
    selOpt.value = String(count);
  }
  if (wrapOpt) {
    wrapOpt.classList.toggle("is-hidden", !enabled);
  }

  if (btnOpt) {
    btnOpt.classList.toggle("is-active", enabled);
    btnOpt.setAttribute("aria-pressed", enabled ? "true" : "false");
    const icon = btnOpt.querySelector(".rival-icon");
    if (icon) icon.textContent = enabled ? "🏁" : "⏱️";
  }
  if (txtOpt) {
    txtOpt.textContent =
      typeof I18N !== "undefined"
        ? I18N.t(enabled ? "rival_btn_enabled" : "rival_btn_disabled")
        : enabled
          ? "Rival: Activado"
          : "Rival: Desactivado";
  }
  if (optName) {
    if (!enabled) {
      optName.textContent =
        typeof I18N !== "undefined"
          ? I18N.t("rival_status_off")
          : "Práctica en solitario · Pista libre";
    } else if (count > 1) {
      optName.textContent =
        typeof I18N !== "undefined"
          ? I18N.t("rival_count_multiple", { count: count })
          : `${count} rivales en pista · Modelos reales`;
    } else {
      optName.textContent = rivalName;
    }
  }
  if (optSpecs) {
    if (!enabled) {
      optSpecs.textContent = "";
    } else if (count > 1) {
      optSpecs.textContent = rivalName
        ? `${rivalName} (${rivalSpecs}) y ${count - 1} más`
        : "";
    } else {
      optSpecs.textContent = rivalSpecs;
    }
  }
  if (btnReroll) {
    btnReroll.style.display = enabled ? "inline-block" : "none";
  }
  uiUpdateGhostDOM();
}
function uiSyncFallbackClass(container) {
  if (
    typeof CSS !== "undefined" &&
    CSS.supports &&
    CSS.supports("selector(:has(*))")
  )
    return;
  const cards = container.querySelectorAll(".pick-card");
  for (let i = 0; i < cards.length; i++) {
    const inp = cards[i].querySelector("input");
    cards[i].classList.toggle("is-selected", !!(inp && inp.checked));
  }
}
