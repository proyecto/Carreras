"use strict";
/**
 * game/ui/paddock-launcher.js
 * Interfaz Paddock / Launcher estilo iRacing y ACC sobre el fondo 3D vivo del simulador.
 *
 * Responsabilidad Única (SRP):
 * - Envolver el menú principal en una arquitectura de barra lateral + cabecera de Piloto cloud-ready
 *   preservando 100% de los IDs y handlers existentes (#pick-cars, #pick-tracks, #b0, etc.).
 * - Ofrecer chips rápidos de sesión (Salida Lanzada, Hora Solar, Estado Pista, Trazada 3D, Radio Voz),
 *   buscador de coches/circuitos y vista completa de Piloto & Récords con exportar/importar JSON.
 */

const PaddockLauncher = (() => {
  let _mounted = false;
  let _activeTab = "drive";
  let _driveWrap = null;
  let _profileWrap = null;
  let _topbarEl = null;

  /**
   * Formatea milisegundos como m:ss.mmm para tablas de récords.
   * @param {number} ms - Tiempo en milisegundos.
   * @returns {string} Tiempo formateado.
   */
  function fmtLap(ms) {
    if (!(ms > 0)) return "--:--.---";
    const totalS = ms / 1000;
    const m = Math.floor(totalS / 60);
    const s = Math.floor(totalS % 60);
    const rem = Math.round(ms % 1000);
    return `${m}:${String(s).padStart(2, "0")}.${String(rem).padStart(3, "0")}`;
  }

  /** Actualiza la cabecera persistente de Piloto (Licencia, SR, iRating y modo de sincronización). @returns {void} */
  function refreshTopbar() {
    if (!_topbarEl || typeof PilotProfile === "undefined") return;
    const p = PilotProfile.getProfile();
    const licCol = PilotProfile.getLicenseColor(p.ratings.licenseClass);
    const syncLbl =
      PilotProfile.getSyncMode() === "cloud" ? "☁️ Nube Sincronizada" : "💾 Perfil Local · Cloud-Ready";
    _topbarEl.innerHTML = `
      <div class="pdk-brand">
        <span class="pdk-logo">CARRERAS</span>
        <span class="pdk-badge-sim">GT3 SIM · WEBGPU</span>
      </div>
      <div class="pdk-pilot-card" id="pdk-open-profile" title="Abrir Perfil de Piloto y Récords">
        <div class="pdk-avatar" style="background:${p.identity.avatarColor || "#ef4444"}">#${p.identity.number}</div>
        <div>
          <div class="pdk-pilot-name">${p.identity.callsign} · ${p.identity.country}</div>
          <div class="pdk-pilot-sub">${p.identity.teamName}</div>
        </div>
        <span class="pdk-lic-pill" style="background:${licCol}">${p.ratings.licenseClass} · SR ${Number(p.ratings.safetyRating).toFixed(2)}</span>
        <span class="pdk-ir-pill">iR ${p.ratings.skillRating}</span>
        <span class="pdk-sync-pill">${syncLbl}</span>
      </div>`;
    const card = _topbarEl.querySelector("#pdk-open-profile");
    if (card) card.onclick = () => switchTab("profile");
  }

  /** Renderiza la pestaña de Piloto & Récords con edición de identidad y tabla de mejores vueltas. @returns {void} */
  function renderProfileView() {
    if (!_profileWrap || typeof PilotProfile === "undefined") return;
    const p = PilotProfile.getProfile();
    const r = p.ratings;
    const recRows = [];
    for (const [tid, carsMap] of Object.entries(p.records || {})) {
      for (const [cid, rec] of Object.entries(carsMap || {})) {
        recRows.push({ tid, cid, ...rec });
      }
    }
    recRows.sort((a, b) => a.tid.localeCompare(b.tid));

    _profileWrap.innerHTML = `
      <h2 style="margin:0 0 12px;color:#f8fafc;font-size:18px;">Perfil de Piloto y Récords</h2>
      <div class="pdk-profile-grid">
        <div class="pdk-stat-card"><div class="pdk-stat-lbl">Licencia / SR</div><div class="pdk-stat-val">${r.licenseClass} · ${Number(r.safetyRating).toFixed(2)}</div></div>
        <div class="pdk-stat-card"><div class="pdk-stat-lbl">Skill Rating (iR)</div><div class="pdk-stat-val" style="color:#38bdf8;">${r.skillRating}</div></div>
        <div class="pdk-stat-card"><div class="pdk-stat-lbl">Carreras / Podios</div><div class="pdk-stat-val">${r.racesFinished} / ${r.podiums}</div></div>
        <div class="pdk-stat-card"><div class="pdk-stat-lbl">Vueltas Limpias / Km</div><div class="pdk-stat-val">${r.cleanLaps} · ${r.totalKm} km</div></div>
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px;background:rgba(15,23,42,0.75);padding:12px;border-radius:12px;margin-bottom:16px;font-size:12px;">
        <label>Nombre / Callsign<input id="pdk-in-name" class="pdk-search-input" style="width:100%;margin-top:4px;box-sizing:border-box;" value="${p.identity.callsign}"></label>
        <label>País (ISO)<input id="pdk-in-ctry" class="pdk-search-input" style="width:100%;margin-top:4px;box-sizing:border-box;" value="${p.identity.country}"></label>
        <label>Dorsal<input id="pdk-in-num" type="number" min="1" max="999" class="pdk-search-input" style="width:100%;margin-top:4px;box-sizing:border-box;" value="${p.identity.number}"></label>
        <label>Escudería<input id="pdk-in-team" class="pdk-search-input" style="width:100%;margin-top:4px;box-sizing:border-box;" value="${p.identity.teamName}"></label>
      </div>
      <div style="display:flex;gap:8px;margin-bottom:16px;flex-wrap:wrap;">
        <button id="pdk-save-id" class="pdk-chip" style="background:#0ea5e9;border-color:#0ea5e9;color:#fff;">✓ Guardar Perfil</button>
        <button id="pdk-exp-json" class="pdk-chip">⬇ Exportar JSON</button>
        <button id="pdk-imp-json" class="pdk-chip">⬆ Importar JSON</button>
      </div>
      <h3 style="margin:0 0 8px;font-size:13px;color:#94a3b8;text-transform:uppercase;letter-spacing:0.08em;">Récords Personales por Circuito</h3>
      ${
        recRows.length
          ? `<table class="pdk-rec-table"><thead><tr><th>Circuito</th><th>Coche</th><th>Mejor Vuelta</th><th>Clima</th><th>Fecha</th></tr></thead><tbody>${recRows
              .map(
                (x) =>
                  `<tr><td>${x.tid}</td><td>${x.cid}</td><td style="color:#4ade80;font-weight:800;">${fmtLap(x.bestLapMs)}</td><td>${(x.weather || "dry").toUpperCase()}</td><td>${x.date || "-"}</td></tr>`,
              )
              .join("")}</tbody></table>`
          : `<div style="padding:16px;border-radius:10px;background:rgba(15,23,42,0.55);color:#94a3b8;font-size:12.5px;">Aún no tienes vueltas válidas registradas. Completa una vuelta limpia en cualquier circuito para guardar tu récord.</div>`
      }`;

    _profileWrap.querySelector("#pdk-save-id").onclick = () => {
      PilotProfile.updateIdentity({
        callsign: _profileWrap.querySelector("#pdk-in-name").value,
        country: _profileWrap.querySelector("#pdk-in-ctry").value,
        number: Number(_profileWrap.querySelector("#pdk-in-num").value),
        teamName: _profileWrap.querySelector("#pdk-in-team").value,
      });
      refreshTopbar();
      renderProfileView();
    };
    _profileWrap.querySelector("#pdk-exp-json").onclick = () => {
      const blob = new Blob([PilotProfile.exportJson()], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `carreras_profile_${PilotProfile.getProfile().identity.callsign.toLowerCase()}.json`;
      a.click();
    };
    _profileWrap.querySelector("#pdk-imp-json").onclick = () => {
      const inp = document.createElement("input");
      inp.type = "file";
      inp.accept = "application/json";
      inp.onchange = () => {
        const f = inp.files && inp.files[0];
        if (!f) return;
        f.text().then((txt) => {
          if (PilotProfile.importJson(txt)) {
            refreshTopbar();
            renderProfileView();
          }
        });
      };
      inp.click();
    };
  }

  /** Cambia entre pestañas del Paddock Launcher. @param {string} tab - "drive" | "profile". @returns {void} */
  function switchTab(tab) {
    _activeTab = tab;
    if (_driveWrap) _driveWrap.style.display = tab === "drive" ? "block" : "none";
    if (_profileWrap) {
      _profileWrap.style.display = tab === "profile" ? "block" : "none";
      if (tab === "profile") renderProfileView();
    }
    document.querySelectorAll(".pdk-nav-btn[data-tab]").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.tab === tab);
    });
  }

  /** Filtra visualmente las tarjetas de #pick-cars y #pick-tracks por texto. @param {string} q - Texto buscado. @returns {void} */
  function filterPickers(q) {
    const term = String(q || "").trim().toLowerCase();
    for (const sel of ["#pick-cars > *", "#pick-tracks > *"]) {
      document.querySelectorAll(sel).forEach((el) => {
        const txt = (el.textContent || "").toLowerCase();
        el.style.display = !term || txt.includes(term) ? "" : "none";
      });
    }
  }

  /** Monta la estructura Paddock Launcher alrededor de #panel-main preservando todos los IDs existentes. @returns {boolean} */
  function mount() {
    if (_mounted || typeof document === "undefined") return false;
    const panel = document.querySelector("#ui > .panel");
    const main = document.getElementById("panel-main");
    if (!panel || !main || typeof panel.insertBefore !== "function") return false;
    _mounted = true;
    panel.classList.add("paddock-mode");

    _topbarEl = document.createElement("div");
    _topbarEl.className = "pdk-topbar";
    panel.insertBefore(_topbarEl, main);

    const shell = document.createElement("div");
    shell.className = "pdk-shell";
    const nav = document.createElement("nav");
    nav.className = "pdk-nav";
    nav.innerHTML = `
      <button type="button" class="pdk-nav-btn is-active" data-tab="drive">🏎️ Conducir</button>
      <button type="button" class="pdk-nav-btn" data-tab="profile">📊 Piloto & Récords</button>
      <button type="button" class="pdk-nav-btn" id="pdk-nav-setup">🔧 Garaje & Setup</button>
      <button type="button" class="pdk-nav-btn" id="pdk-nav-champ">🏆 Campeonato</button>
      <button type="button" class="pdk-nav-btn" id="pdk-nav-cal">🎛️ Volante / Pedales</button>
      <button type="button" class="pdk-nav-btn" id="pdk-nav-mp">🌐 Multijugador</button>
      <button type="button" class="pdk-nav-btn" id="pdk-nav-opt">⚙️ Ajustes</button>`;

    const content = document.createElement("div");
    content.className = "pdk-main";
    _driveWrap = document.createElement("div");
    _profileWrap = document.createElement("div");
    _profileWrap.style.display = "none";

    // Buscador + Chips rápidos de simulación dentro de la pestaña Conducir
    const tools = document.createElement("div");
    tools.innerHTML = `
      <div class="pdk-search-row">
        <input id="pdk-search" class="pdk-search-input" type="search" placeholder="🔍 Filtrar coches o circuitos (ej. Porsche, Spa, GT3)..." aria-label="Filtrar coches o circuitos">
      </div>
      <div class="pdk-chips">
        <button type="button" class="pdk-chip" id="pdk-ch-start">🚦 Salida: Parada</button>
        <button type="button" class="pdk-chip" id="pdk-ch-solar">☀️ Hora: Circuito</button>
        <button type="button" class="pdk-chip" id="pdk-ch-track">🏁 Pista: FAST</button>
        <button type="button" class="pdk-chip" id="pdk-ch-line">🛣️ Trazada 3D: OFF</button>
        <button type="button" class="pdk-chip" id="pdk-ch-voice">🎧 Radio Voz: ON</button>
      </div>`;

    panel.insertBefore(shell, main);
    shell.appendChild(nav);
    shell.appendChild(content);
    _driveWrap.appendChild(tools);
    _driveWrap.appendChild(main);
    content.appendChild(_driveWrap);
    content.appendChild(_profileWrap);

    nav.querySelectorAll("[data-tab]").forEach((b) => {
      b.onclick = () => switchTab(b.dataset.tab);
    });
    nav.querySelector("#pdk-nav-setup").onclick = () => typeof SetupModal !== "undefined" && SetupModal.open();
    nav.querySelector("#pdk-nav-champ").onclick = () => typeof ChampionshipManager !== "undefined" && ChampionshipManager.openModal();
    nav.querySelector("#pdk-nav-cal").onclick = () => typeof PedalCalibration !== "undefined" && PedalCalibration.open();
    nav.querySelector("#pdk-nav-mp").onclick = () => typeof uiOpenMultiplayer === "function" && uiOpenMultiplayer();
    nav.querySelector("#pdk-nav-opt").onclick = () => typeof uiShowOptions === "function" && uiShowOptions(true);

    tools.querySelector("#pdk-search").oninput = (e) => filterPickers(e.target.value);

    const syncChips = () => {
      const chStart = tools.querySelector("#pdk-ch-start");
      const chSolar = tools.querySelector("#pdk-ch-solar");
      const chTrk = tools.querySelector("#pdk-ch-track");
      const chLine = tools.querySelector("#pdk-ch-line");
      const chVoice = tools.querySelector("#pdk-ch-voice");
      if (chStart) chStart.textContent = typeof GAME !== "undefined" && GAME.rollingStart ? "🚦 Salida: Lanzada GT3" : "🚦 Salida: Parada";
      if (chSolar && typeof SolarCycle !== "undefined") chSolar.textContent = `☀️ Hora: ${SolarCycle.getMode().toUpperCase()}`;
      if (chTrk && typeof TrackState !== "undefined") chTrk.textContent = `🏁 Pista: ${TrackState.getLabel()}`;
      if (chLine && typeof RacingLine3D !== "undefined") chLine.textContent = `🛣️ Trazada 3D: ${RacingLine3D.getMode().toUpperCase()}`;
      if (chVoice && typeof VoiceEngineer !== "undefined") chVoice.textContent = `🎧 Radio Voz: ${VoiceEngineer.isEnabled() ? "ON" : "OFF"}`;
    };
    const trackPresets = ["green", "fast", "optimum"];
    let trkPreIdx = 1;
    tools.querySelector("#pdk-ch-start").onclick = () => {
      if (typeof GAME !== "undefined") GAME.rollingStart = !GAME.rollingStart;
      syncChips();
    };
    tools.querySelector("#pdk-ch-solar").onclick = () => {
      if (typeof SolarCycle !== "undefined") SolarCycle.cycleMode();
      syncChips();
    };
    tools.querySelector("#pdk-ch-track").onclick = () => {
      trkPreIdx = (trkPreIdx + 1) % trackPresets.length;
      if (typeof TrackState !== "undefined") TrackState.reset(trackPresets[trkPreIdx]);
      syncChips();
    };
    tools.querySelector("#pdk-ch-line").onclick = () => {
      if (typeof RacingLine3D !== "undefined") RacingLine3D.cycleMode();
      syncChips();
    };
    tools.querySelector("#pdk-ch-voice").onclick = () => {
      if (typeof VoiceEngineer !== "undefined") VoiceEngineer.toggle();
      syncChips();
    };

    refreshTopbar();
    syncChips();
    return true;
  }

  if (typeof window !== "undefined" && typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", mount);
    } else {
      setTimeout(mount, 0);
    }
  }

  return { mount, switchTab, refreshTopbar, fmtLap };
})();

if (typeof globalThis !== "undefined") globalThis.PaddockLauncher = PaddockLauncher;
if (typeof module !== "undefined" && module.exports) module.exports = PaddockLauncher;
