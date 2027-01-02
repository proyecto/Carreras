"use strict";
/**
 * game/ui/setup-modal.js
 * Garaje visual de reglajes (Car Setup) estilo ACC con presets y guardado por (circuito, coche).
 *
 * Responsabilidad Única (SRP):
 * - Permitir ajustar presiones PSI, carga aerodinámica, reparto de frenada, altura, combustible y compuesto.
 * - Ofrecer 4 presets en 1 clic (Seguro, Agresivo, Clasificación, Lluvia) y vista en directo de Vmax/Downforce.
 * - Persistir configuraciones por par (trackId, carId) y aplicarlas a VP y VEH sin dependencias externas.
 */

const SetupModal = (() => {
  const STORAGE_KEY = "carreras_track_setups_v1";
  const PRESETS = Object.freeze({
    safe: { label: "Seguro", psi: 26.8, wing: 6, brakeBias: 0.63, rideMm: 4, fuel: 55, compound: "medium" },
    aggressive: { label: "Agresivo", psi: 27.1, wing: 5, brakeBias: 0.59, rideMm: -4, fuel: 45, compound: "soft" },
    quali: { label: "Clasificación", psi: 27.3, wing: 4, brakeBias: 0.58, rideMm: -8, fuel: 16, compound: "soft" },
    wet: { label: "Lluvia", psi: 28.4, wing: 9, brakeBias: 0.64, rideMm: 10, fuel: 60, compound: "wet" },
  });

  let _store = {};
  let _overlay = null;

  function _load() {
    if (typeof localStorage === "undefined") return;
    try {
      _store = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}") || {};
    } catch {
      _store = {};
    }
  }
  _load();

  function _save() {
    if (typeof localStorage === "undefined") return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(_store));
    } catch {}
  }

  function _key(trackId, carId) {
    const t = trackId || (typeof TRACKS !== "undefined" && TRACKS.active && TRACKS.active.id) || "default_track";
    const c = carId || (typeof CARS !== "undefined" && CARS.active && CARS.active.id) || "default_car";
    return `${t}__${c}`;
  }

  /**
   * Devuelve el reglaje guardado para (trackId, carId) o el preset Seguro por defecto.
   * @param {string} [trackId] - ID del circuito.
   * @param {string} [carId] - ID del coche.
   * @returns {object} Objeto de reglaje.
   */
  function getSetup(trackId, carId) {
    const k = _key(trackId, carId);
    return { ...PRESETS.safe, ...(_store[k] || {}) };
  }

  /**
   * Aplica un reglaje directamente a VP y VEH y lo guarda para la combinación actual.
   * @param {object} setup - Parámetros de reglaje.
   * @param {string} [trackId] - ID del circuito.
   * @param {string} [carId] - ID del coche.
   * @returns {object} Reglaje guardado.
   */
  function applySetup(setup, trackId, carId) {
    const clean = {
      psi: Math.max(24.0, Math.min(30.0, Number(setup.psi) || 26.8)),
      wing: Math.max(0, Math.min(10, Math.round(Number(setup.wing) ?? 6))),
      brakeBias: Math.max(0.5, Math.min(0.74, Number(setup.brakeBias) || 0.62)),
      rideMm: Math.max(-15, Math.min(15, Math.round(Number(setup.rideMm) || 0))),
      fuel: Math.max(10, Math.min(100, Math.round(Number(setup.fuel) || 50))),
      compound: ["soft", "medium", "hard", "wet"].includes(setup.compound) ? setup.compound : "medium",
    };
    _store[_key(trackId, carId)] = clean;
    _save();

    if (typeof VP !== "undefined" && VP) {
      const baseCl = (typeof CARS !== "undefined" && CARS.active && CARS.active.physics && CARS.active.physics.clA) || 2.6;
      const baseCd = (typeof CARS !== "undefined" && CARS.active && CARS.active.physics && CARS.active.physics.cdA) || 0.76;
      const wingDelta = clean.wing - 5;
      VP.clA = Number((baseCl + wingDelta * 0.14).toFixed(2));
      VP.cdA = Number((baseCd + wingDelta * 0.022).toFixed(3));
      VP.brakeF = clean.brakeBias;
      VP.rideHeightM = clean.rideMm * 0.001;
    }
    if (typeof VEH !== "undefined" && VEH) {
      VEH.brakeBias = clean.brakeBias;
      VEH.fuel = Math.min(VEH.fuelMax || 100, clean.fuel);
      VEH.tyreCompound = clean.compound;
      VEH.pitTargetCompound = clean.compound;
      if (VEH.tyrePressure) {
        const bar = clean.psi / 14.5038;
        VEH.tyrePressure.fill(bar);
      }
    }
    return clean;
  }

  /**
   * Aplica uno de los 4 presets oficiales ("safe" | "aggressive" | "quali" | "wet").
   * @param {string} presetId - Clave del preset.
   * @param {string} [trackId] - ID del circuito.
   * @param {string} [carId] - ID del coche.
   * @returns {object} Reglaje aplicado.
   */
  function applyPreset(presetId, trackId, carId) {
    const p = PRESETS[presetId] || PRESETS.safe;
    return applySetup(p, trackId, carId);
  }

  /**
   * Estima Vmax (km/h), Downforce a 250 km/h (kg) y equilibrio aero para previsualización en garaje.
   * @param {object} setup - Reglaje actual.
   * @returns {{ vmaxKmh: number, df250Kg: number, aeroFrontPct: number }} Métricas estimadas.
   */
  function estimateMetrics(setup) {
    const wing = Number(setup.wing ?? 5);
    const fuel = Number(setup.fuel ?? 50);
    const vmaxKmh = Math.round(304 - wing * 2.4 - (fuel - 40) * 0.06);
    const df250Kg = Math.round(620 + wing * 42);
    const aeroFrontPct = Number((44.5 - (wing - 5) * 0.65 - (setup.rideMm || 0) * 0.12).toFixed(1));
    return { vmaxKmh, df250Kg, aeroFrontPct };
  }

  /** Abre el modal interactivo de reglajes en el navegador. @returns {void} */
  function open() {
    if (typeof document === "undefined" || !document.body) return;
    if (!_overlay) {
      _overlay = document.createElement("div");
      _overlay.id = "setup-modal-overlay";
      _overlay.style.cssText =
        "position:fixed;inset:0;z-index:45;display:none;align-items:center;justify-content:center;" +
        "background:rgba(4,7,14,0.82);backdrop-filter:blur(8px);font-family:system-ui,sans-serif;color:#f8fafc;";
      document.body.appendChild(_overlay);
    }
    let cur = getSetup();
    const render = () => {
      const m = estimateMetrics(cur);
      const carName = (typeof CARS !== "undefined" && CARS.active && CARS.active.name) || "GT3";
      const trkName = (typeof TRACKS !== "undefined" && TRACKS.active && TRACKS.active.name) || "Circuito";
      _overlay.innerHTML = `
        <div style="width:min(680px,94vw);background:#0b111e;border:1px solid rgba(148,163,184,0.28);border-radius:16px;padding:20px 22px;box-shadow:0 24px 60px rgba(0,0,0,0.7);">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
            <div>
              <div style="font-size:11px;letter-spacing:0.12em;color:#38bdf8;font-weight:700;text-transform:uppercase;">Garaje de Ingeniería · Setup</div>
              <div style="font-size:18px;font-weight:800;">${carName} · ${trkName}</div>
            </div>
            <button id="stp-close" style="background:rgba(255,255,255,0.08);border:1px solid rgba(255,255,255,0.18);color:#fff;border-radius:8px;padding:6px 12px;cursor:pointer;font-weight:700;">✕ Cerrar</button>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px;">
            ${Object.entries(PRESETS).map(([k, p]) => `<button data-preset="${k}" style="flex:1;min-width:110px;padding:8px 10px;border-radius:8px;border:1px solid rgba(56,189,248,0.35);background:rgba(15,23,42,0.9);color:#e2e8f0;font-weight:700;cursor:pointer;">${p.label}</button>`).join("")}
          </div>
          <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-bottom:16px;background:rgba(15,23,42,0.75);padding:10px;border-radius:10px;border:1px solid rgba(148,163,184,0.18);text-align:center;">
            <div><div style="font-size:10px;color:#94a3b8;">VMAX EST.</div><div style="font-size:18px;font-weight:800;color:#facc15;">${m.vmaxKmh} km/h</div></div>
            <div><div style="font-size:10px;color:#94a3b8;">CARGA @250</div><div style="font-size:18px;font-weight:800;color:#38bdf8;">${m.df250Kg} kg</div></div>
            <div><div style="font-size:10px;color:#94a3b8;">BALANCE AERO</div><div style="font-size:18px;font-weight:800;color:#4ade80;">${m.aeroFrontPct}% F</div></div>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:16px;font-size:12.5px;">
            <label>Presión frío (ópt. 26.5–27.5): <b>${cur.psi.toFixed(1)} PSI</b><input id="stp-psi" type="range" min="24" max="30" step="0.1" value="${cur.psi}" style="width:100%"></label>
            <label>Alerón trasero: <b>${cur.wing} / 10</b><input id="stp-wing" type="range" min="0" max="10" step="1" value="${cur.wing}" style="width:100%"></label>
            <label>Reparto frenada: <b>${(cur.brakeBias * 100).toFixed(1)}%</b><input id="stp-bb" type="range" min="0.50" max="0.74" step="0.005" value="${cur.brakeBias}" style="width:100%"></label>
            <label>Altura chasis: <b>${cur.rideMm >= 0 ? "+" : ""}${cur.rideMm} mm</b><input id="stp-ride" type="range" min="-15" max="15" step="1" value="${cur.rideMm}" style="width:100%"></label>
            <label>Combustible: <b>${cur.fuel} L</b><input id="stp-fuel" type="range" min="10" max="100" step="2" value="${cur.fuel}" style="width:100%"></label>
            <label>Compuesto:
              <select id="stp-comp" style="width:100%;margin-top:4px;padding:6px;border-radius:6px;background:#1e293b;color:#fff;border:1px solid rgba(148,163,184,0.3);">
                ${["soft", "medium", "hard", "wet"].map((c) => `<option value="${c}" ${cur.compound === c ? "selected" : ""}>${c.toUpperCase()}</option>`).join("")}
              </select>
            </label>
          </div>
          <div style="display:flex;justify-content:flex-end;gap:10px;">
            <button id="stp-save" style="padding:10px 20px;border-radius:10px;border:none;background:linear-gradient(135deg,#0ea5e9,#2563eb);color:#fff;font-weight:800;cursor:pointer;">✓ Guardar y Aplicar</button>
          </div>
        </div>`;
      _overlay.querySelector("#stp-close").onclick = () => { _overlay.style.display = "none"; };
      _overlay.querySelectorAll("[data-preset]").forEach((btn) => {
        btn.onclick = () => { cur = { ...PRESETS[btn.dataset.preset] }; render(); };
      });
      const bind = (id, key, fn) => {
        const el = _overlay.querySelector(id);
        if (el) el.oninput = () => { cur[key] = fn(el.value); render(); };
      };
      bind("#stp-psi", "psi", Number);
      bind("#stp-wing", "wing", Number);
      bind("#stp-bb", "brakeBias", Number);
      bind("#stp-ride", "rideMm", Number);
      bind("#stp-fuel", "fuel", Number);
      bind("#stp-comp", "compound", String);
      _overlay.querySelector("#stp-save").onclick = () => {
        applySetup(cur);
        _overlay.style.display = "none";
      };
    };
    render();
    _overlay.style.display = "flex";
  }

  return { PRESETS, getSetup, applySetup, applyPreset, estimateMetrics, open };
})();

if (typeof globalThis !== "undefined") globalThis.SetupModal = SetupModal;
if (typeof module !== "undefined" && module.exports) module.exports = SetupModal;
