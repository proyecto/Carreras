"use strict";
/**
 * game/profile-store.js
 * Perfil de Piloto "Cloud-Ready" (Identidad, Licencia FIA, Safety Rating SR, iRating y Récords).
 *
 * Responsabilidad Única (SRP):
 * - Mantener y persistir el perfil del piloto mediante un adaptador intercambiable
 *   (LocalStorage hoy; sincronización REST/Nube mañana sin cambiar la UI ni la física).
 * - Contabilizar incidentes en carrera (1x salida, 2x trompo, 4x contacto) y recalcular SR / Licencia.
 * - Registrar récords personales por combinación (circuito, coche) y permitir exportar/importar JSON.
 */

const PilotProfile = (() => {
  const STORAGE_KEY = "carreras_pilot_profile_v1";
  const LICENSES = Object.freeze(["Rookie", "D", "C", "B", "A", "PRO"]);
  const LICENSE_COLORS = Object.freeze({
    Rookie: "#ef4444",
    D: "#f97316",
    C: "#eab308",
    B: "#22c55e",
    A: "#3b82f6",
    PRO: "#a855f7",
  });

  /**
   * Adaptador local por defecto (sustituible por un CloudProfileAdapter con load/save).
   */
  let _adapter = {
    mode: "local",
    load() {
      if (typeof localStorage === "undefined") return null;
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        return raw ? JSON.parse(raw) : null;
      } catch {
        return null;
      }
    },
    save(data) {
      if (typeof localStorage === "undefined") return;
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      } catch {
        /* cuota llena o entorno restringido */
      }
    },
  };

  /**
   * Crea un perfil inicial limpio con esquema v1 listo para sincronización futura en la nube.
   * @returns {object} Perfil inicial.
   */
  function _defaultProfile() {
    return {
      schemaVersion: 1,
      identity: {
        id: "local_" + Math.floor(100000 + Math.random() * 899999),
        callsign: "PILOTO",
        country: "ES",
        number: 27,
        teamName: "Scuderia Privada",
        avatarColor: "#ef4444",
      },
      ratings: {
        licenseClass: "Rookie",
        safetyRating: 2.5,
        skillRating: 1350,
        totalKm: 0,
        racesFinished: 0,
        wins: 0,
        podiums: 0,
        cleanLaps: 0,
        incidentsTotal: 0,
      },
      records: {},
      history: [],
      updatedAt: Date.now(),
    };
  }

  let _profile = _defaultProfile();
  let _sessionIncidents = 0;
  let _lastIncidentAt = 0;

  /**
   * Carga el perfil desde el adaptador activo fusionándolo con el esquema por defecto.
   * @returns {object} Perfil cargado.
   */
  function load() {
    const saved = _adapter && typeof _adapter.load === "function" ? _adapter.load() : null;
    const base = _defaultProfile();
    if (saved && typeof saved === "object") {
      _profile = {
        ...base,
        ...saved,
        identity: { ...base.identity, ...(saved.identity || {}) },
        ratings: { ...base.ratings, ...(saved.ratings || {}) },
        records: saved.records && typeof saved.records === "object" ? saved.records : {},
        history: Array.isArray(saved.history) ? saved.history.slice(0, 20) : [],
      };
    }
    return _profile;
  }
  load();

  /**
   * Persiste el perfil actual en el adaptador activo.
   * @returns {void}
   */
  function _save() {
    _profile.updatedAt = Date.now();
    if (_adapter && typeof _adapter.save === "function") _adapter.save(_profile);
  }

  /**
   * Permite inyectar un adaptador de nube (REST/WebSocket) sin cambiar ningún consumidor.
   * @param {{ mode?: string, load: function, save: function }} adapter - Adaptador compatible.
   * @returns {void}
   */
  function setAdapter(adapter) {
    if (adapter && typeof adapter.load === "function" && typeof adapter.save === "function") {
      _adapter = adapter;
      load();
    }
  }

  /**
   * Actualiza los datos de identidad del piloto (nombre, país, dorsal, escudería).
   * @param {object} patch - Campos a actualizar.
   * @returns {object} Identidad actualizada.
   */
  function updateIdentity(patch) {
    if (!patch || typeof patch !== "object") return _profile.identity;
    if (typeof patch.callsign === "string" && patch.callsign.trim()) {
      _profile.identity.callsign = patch.callsign.trim().slice(0, 18).toUpperCase();
    }
    if (typeof patch.country === "string" && patch.country.trim()) {
      _profile.identity.country = patch.country.trim().slice(0, 3).toUpperCase();
    }
    if (Number.isFinite(Number(patch.number))) {
      _profile.identity.number = Math.max(1, Math.min(999, Math.round(Number(patch.number))));
    }
    if (typeof patch.teamName === "string" && patch.teamName.trim()) {
      _profile.identity.teamName = patch.teamName.trim().slice(0, 28);
    }
    if (typeof patch.avatarColor === "string") {
      _profile.identity.avatarColor = patch.avatarColor;
    }
    _save();
    return _profile.identity;
  }

  /**
   * Ajusta el Safety Rating (SR) y promueve/desciende la Licencia FIA automáticamente.
   * @param {number} delta - Variación de SR.
   * @returns {void}
   */
  function _applySafetyDelta(delta) {
    const r = _profile.ratings;
    let sr = Math.max(0.5, Math.min(4.99, (r.safetyRating || 2.5) + delta));
    const idx = Math.max(0, LICENSES.indexOf(r.licenseClass));
    if (sr >= 4.0 && idx < LICENSES.length - 1) {
      r.licenseClass = LICENSES[idx + 1];
      sr = 3.4;
    } else if (sr < 1.0 && idx > 0) {
      r.licenseClass = LICENSES[idx - 1];
      sr = 1.6;
    }
    r.safetyRating = Number(sr.toFixed(2));
  }

  /**
   * Registra un incidente estilo iRacing (1x salida de pista, 2x trompo, 4x contacto) con anti-rebote.
   * @param {number} points - Puntos de incidente (1, 2 o 4).
   * @param {string} [reason="Incidente"] - Motivo legible para el HUD.
   * @returns {number} Total de incidentes de la sesión actual.
   */
  function recordIncident(points, reason = "Incidente") {
    const now = Date.now();
    if (now - _lastIncidentAt < 2200) return _sessionIncidents;
    _lastIncidentAt = now;
    const pts = Math.max(1, Math.min(4, Math.round(points || 1)));
    _sessionIncidents += pts;
    _profile.ratings.incidentsTotal = (_profile.ratings.incidentsTotal || 0) + pts;
    _applySafetyDelta(-pts * 0.035);
    _save();
    if (typeof VEH !== "undefined" && VEH) {
      VEH.trackLimitToast = `${reason.toUpperCase()} (+${pts}x · SESIÓN ${_sessionIncidents}x)`;
      VEH.trackLimitToastTimer = 2.4;
    }
    return _sessionIncidents;
  }

  /**
   * Registra una vuelta completada, actualiza récords personales y premia vueltas limpias en SR.
   * @param {string} trackId - ID del circuito.
   * @param {string} carId - ID del coche.
   * @param {number} lapMs - Tiempo de vuelta en milisegundos.
   * @param {number[]} [sectorsMs] - Tiempos de sectores S1/S2/S3 en ms.
   * @param {string} [weather="dry"] - Clima de la vuelta.
   * @param {boolean} [clean=true] - True si la vuelta fue válida/limpia.
   * @returns {boolean} True si se batió el récord personal para (trackId, carId).
   */
  function recordLap(trackId, carId, lapMs, sectorsMs = [], weather = "dry", clean = true) {
    if (!trackId || !carId || !(lapMs > 5000)) return false;
    if (clean) {
      _profile.ratings.cleanLaps = (_profile.ratings.cleanLaps || 0) + 1;
      _applySafetyDelta(0.06);
    }
    if (!_profile.records[trackId]) _profile.records[trackId] = {};
    const prev = _profile.records[trackId][carId];
    const isPb = clean && (!prev || lapMs < prev.bestLapMs);
    if (isPb) {
      _profile.records[trackId][carId] = {
        bestLapMs: Math.round(lapMs),
        sectorsMs: Array.isArray(sectorsMs) ? sectorsMs.map((v) => Math.round(v)) : [],
        weather: weather || "dry",
        date: new Date().toISOString().slice(0, 10),
      };
    }
    _save();
    return isPb;
  }

  /**
   * Registra el resultado de una carrera finalizada, actualizando iRating, victorias, podios y km.
   * @param {number} position - Posición final (1-indexed).
   * @param {number} totalCars - Total de coches en parrilla.
   * @param {number} [km=0] - Kilómetros recorridos en la sesión.
   * @returns {{ sr: number, skillRating: number, licenseClass: string }} Resumen actualizado.
   */
  function recordRaceFinish(position, totalCars, km = 0) {
    const r = _profile.ratings;
    const pos = Math.max(1, Math.round(position || 1));
    const grid = Math.max(1, Math.round(totalCars || 1));
    r.racesFinished = (r.racesFinished || 0) + 1;
    r.totalKm = Number(((r.totalKm || 0) + Math.max(0, km || 0)).toFixed(1));
    if (pos === 1) r.wins = (r.wins || 0) + 1;
    if (pos <= 3) r.podiums = (r.podiums || 0) + 1;
    if (grid > 1) {
      const expected = (grid + 1) * 0.5;
      const gain = Math.round(((expected - pos) / Math.max(1, grid * 0.5)) * 65);
      r.skillRating = Math.max(400, Math.min(9999, (r.skillRating || 1350) + gain));
    }
    if (_sessionIncidents === 0) _applySafetyDelta(0.18);
    _save();
    return { sr: r.safetyRating, skillRating: r.skillRating, licenseClass: r.licenseClass };
  }

  /**
   * Obtiene el récord personal para un circuito y coche (o el mejor absoluto del circuito si carId es null).
   * @param {string} trackId - ID del circuito.
   * @param {string|null} [carId=null] - ID del coche o null para buscar el mejor global del circuito.
   * @returns {object|null} Registro de récord o null.
   */
  function getBestRecord(trackId, carId = null) {
    const trkRec = _profile.records[trackId];
    if (!trkRec) return null;
    if (carId) return trkRec[carId] || null;
    let best = null;
    for (const [cid, rec] of Object.entries(trkRec)) {
      if (rec && rec.bestLapMs > 0 && (!best || rec.bestLapMs < best.bestLapMs)) {
        best = { ...rec, carId: cid };
      }
    }
    return best;
  }

  /** @returns {void} Reinicia el contador de incidentes al comenzar una nueva sesión. */
  function resetSessionIncidents() { _sessionIncidents = 0; _lastIncidentAt = 0; }
  /** @returns {number} Incidentes acumulados en la sesión actual. */
  function getSessionIncidents() { return _sessionIncidents; }
  /** @returns {object} Perfil completo en memoria. */
  function getProfile() { return _profile; }
  /** @returns {string} Color hex oficial de la licencia actual. */
  function getLicenseColor(cls) { return LICENSE_COLORS[cls || _profile.ratings.licenseClass] || "#ef4444"; }
  /** @returns {string} Modo del adaptador ("local" o "cloud"). */
  function getSyncMode() { return (_adapter && _adapter.mode) || "local"; }
  /** @returns {string} Perfil serializado en JSON para respaldo manual o migración. */
  function exportJson() { return JSON.stringify(_profile, null, 2); }

  /**
   * Importa un perfil exportado en formato JSON.
   * @param {string} rawJson - Texto JSON del perfil.
   * @returns {boolean} True si se importó con éxito.
   */
  function importJson(rawJson) {
    try {
      const parsed = JSON.parse(rawJson);
      if (!parsed || !parsed.identity || !parsed.ratings) return false;
      _profile = { ..._defaultProfile(), ...parsed };
      _save();
      return true;
    } catch {
      return false;
    }
  }

  return {
    LICENSES,
    load,
    setAdapter,
    updateIdentity,
    recordIncident,
    recordLap,
    recordRaceFinish,
    getBestRecord,
    resetSessionIncidents,
    getSessionIncidents,
    getProfile,
    getLicenseColor,
    getSyncMode,
    exportJson,
    importJson,
  };
})();

if (typeof globalThis !== "undefined") globalThis.PilotProfile = PilotProfile;
if (typeof module !== "undefined" && module.exports) module.exports = PilotProfile;
