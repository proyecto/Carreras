/**
 * scripts/lib/ac-physics-parser.mjs
 * Parser determinista de archivos de física y metadatos de mods públicos de Assetto Corsa.
 *
 * Responsabilidad Única (SRP):
 * - Parsear ficheros estándar de AC (.ini, .lut, ui_car.json) sin dependencias externas.
 * - Traducir masas, suspensión, neumáticos, transmisión, curva power.lut, turbo y aerodinámica
 *   al esquema nativo de vehículos de Carreras (models/cars/<id>.json).
 */

/**
 * Parsea un fichero .ini de Assetto Corsa en un diccionario { SECTION: { KEY: value } }.
 * @param {string} text - Contenido en texto plano del fichero .ini.
 * @returns {Record<string, Record<string, string>>} Mapa de secciones y pares clave-valor.
 */
export function parseIni(text) {
  /** @type {Record<string, Record<string, string>>} */
  const out = {};
  if (!text || typeof text !== "string") return out;
  let section = "DEFAULT";
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i].trim();
    if (!line || line.startsWith(";") || line.startsWith("//") || line.startsWith("#")) continue;
    const semi = line.indexOf(";");
    if (semi >= 0) line = line.slice(0, semi).trim();
    const slashes = line.indexOf("//");
    if (slashes >= 0) line = line.slice(0, slashes).trim();
    if (!line) continue;
    if (line.startsWith("[") && line.endsWith("]")) {
      section = line.slice(1, -1).trim().toUpperCase();
      if (!out[section]) out[section] = {};
      continue;
    }
    const eq = line.indexOf("=");
    if (eq > 0) {
      const key = line.slice(0, eq).trim().toUpperCase();
      const val = line.slice(eq + 1).trim();
      if (!out[section]) out[section] = {};
      out[section][key] = val;
    }
  }
  return out;
}

/**
 * Parsea una tabla .lut de Assetto Corsa (pares "x|y" por línea).
 * @param {string} text - Contenido del fichero .lut (p. ej. power.lut).
 * @returns {Array<[number, number]>} Lista ordenada de pares [rpm, valor].
 */
export function parseLut(text) {
  /** @type {Array<[number, number]>} */
  const rows = [];
  if (!text || typeof text !== "string") return rows;
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const clean = lines[i].split(";")[0].trim();
    if (!clean || !clean.includes("|")) continue;
    const parts = clean.split("|");
    const x = Number(parts[0]);
    const y = Number(parts[1]);
    if (Number.isFinite(x) && Number.isFinite(y)) rows.push([x, y]);
  }
  return rows.sort((a, b) => a[0] - b[0]);
}

/**
 * Lee un número flotante desde una sección INI con valor por defecto seguro.
 * @param {Record<string, Record<string, string>>} ini - Objeto INI parseado.
 * @param {string} section - Nombre de la sección en mayúsculas.
 * @param {string} key - Clave en mayúsculas.
 * @param {number} fallback - Valor por defecto si falta o es inválido.
 * @returns {number} Número finito extraído o fallback.
 */
function iniNum(ini, section, key, fallback) {
  const raw = ini && ini[section] ? ini[section][key] : undefined;
  if (raw === undefined) return fallback;
  const n = Number(String(raw).split(",")[0]);
  return Number.isFinite(n) ? n : fallback;
}

/**
 * Extrae el primer número de una cadena descriptiva de ui_car.json (p. ej. "550 bhp" -> 550).
 * @param {string|number|undefined} val - Valor textual o numérico.
 * @param {number} fallback - Valor por defecto.
 * @returns {number} Número extraído.
 */
function parseUiNum(val, fallback) {
  if (typeof val === "number" && Number.isFinite(val)) return val;
  if (typeof val !== "string") return fallback;
  const m = val.match(/[\d]+(?:[.,]\d+)?/);
  if (!m) return fallback;
  const n = Number(m[0].replace(",", "."));
  return Number.isFinite(n) ? n : fallback;
}

/**
 * Normaliza un identificador slug seguro para Carreras.
 * @param {string} raw - Texto origen (carpeta o nombre del coche).
 * @returns {string} Slug alfanumérico con guiones bajos.
 */
export function slugifyCarId(raw) {
  return String(raw || "ac_imported_car")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "") || "ac_imported_car";
}

/**
 * Ajusta los parámetros de curva de par de Carreras a partir de power.lut o de los specs de UI.
 * @param {Array<[number, number]>} lut - Tabla [rpm, torqueNm] de power.lut.
 * @param {number} redline - RPM máximas del limitador.
 * @param {number} fallbackTorque - Par máximo de respaldo (Nm).
 * @returns {{torqueBase: number, torquePeak: number, torqueDrop: number, torquePeakStart: number, torquePeakSpan: number, torqueDropRpm: number, peakTorqueNm: number, peakPowerCv: number}}
 */
function fitTorqueCurve(lut, redline, fallbackTorque) {
  if (!lut.length) {
    const pk = Math.max(180, fallbackTorque);
    const cv = Math.round((pk * redline * 0.85) / 7023);
    return {
      torqueBase: Math.round(pk * 0.48),
      torquePeak: Math.round(pk * 0.52),
      torqueDrop: Math.round(pk * 0.14),
      torquePeakStart: 1.4,
      torquePeakSpan: 8.2,
      torqueDropRpm: Math.max(4.5, (redline / 1000) * 0.78),
      peakTorqueNm: Math.round(pk),
      peakPowerCv: cv,
    };
  }
  let maxT = 0, maxTRpm = 5000, maxCv = 0;
  for (let i = 0; i < lut.length; i++) {
    const [rpm, tq] = lut[i];
    if (tq > maxT) { maxT = tq; maxTRpm = rpm; }
    const cv = (tq * rpm) / 7023.5;
    if (cv > maxCv) maxCv = cv;
  }
  const lowT = lut[Math.min(2, lut.length - 1)][1] || maxT * 0.5;
  const hiT = lut[lut.length - 1][1] || maxT * 0.82;
  const base = Math.max(100, Math.round(Math.min(lowT, maxT * 0.6)));
  const peak = Math.max(50, Math.round(maxT - base));
  const drop = Math.max(20, Math.round(Math.max(0, maxT - hiT)));
  return {
    torqueBase: base,
    torquePeak: peak,
    torqueDrop: drop,
    torquePeakStart: 1.3,
    torquePeakSpan: Number(Math.max(5.5, (redline / 1000) * 1.05).toFixed(2)),
    torqueDropRpm: Number(Math.max(4.0, (maxTRpm / 1000) * 1.08).toFixed(2)),
    peakTorqueNm: Math.round(maxT),
    peakPowerCv: Math.round(maxCv),
  };
}

/**
 * Parsea un vector 3D de AC ("x, y, z") y devuelve null si falta o es inválido.
 * @param {Record<string, Record<string, string>>} ini - INI parseado.
 * @param {string} section - Sección en mayúsculas.
 * @param {string} key - Clave en mayúsculas.
 * @returns {[number, number, number]|null} Vector [x, y, z] o null.
 */
function iniVec3(ini, section, key) {
  const raw = ini && ini[section] ? ini[section][key] : undefined;
  if (!raw) return null;
  const parts = String(raw).split(",").map((s) => Number(s.trim()));
  if (parts.length < 3 || !parts.slice(0, 3).every(Number.isFinite)) return null;
  return [parts[0], parts[1], parts[2]];
}

/**
 * Infiere arquitectura sonora y cilindros desde ui_car.json y presencia de turbo en engine.ini.
 * @param {object} ui - Objeto ui_car.json.
 * @param {boolean} hasTurbo - True si engine.ini declara TURBO_0.
 * @returns {{ cylinders: number, architecture: string }} Arquitectura de audio compatible.
 */
function inferSoundArchitecture(ui, hasTurbo) {
  const blob = `${ui.name || ""} ${ui.description || ""} ${(ui.tags || []).join(" ")}`.toLowerCase();
  if (/\bv12\b/.test(blob)) return { cylinders: 12, architecture: "v12_na" };
  if (/\bv10\b/.test(blob)) return { cylinders: 10, architecture: "v10_na" };
  if (/flat[- ]?6|boxer[- ]?6|\b911\b|\bgt3 rs\b/.test(blob)) return { cylinders: 6, architecture: "flat6_na" };
  if (/\bi6\b|inline[- ]?6|\bm4\b|\bsupra\b/.test(blob)) return { cylinders: 6, architecture: hasTurbo ? "i6_tt" : "i6_na" };
  if (/\bv6\b|\bgt-?r\b|\b296\b/.test(blob)) return { cylinders: 6, architecture: hasTurbo ? "v6_tt" : "v6_na" };
  return { cylinders: 8, architecture: hasTurbo ? "v8_tt" : "v8_na" };
}

/**
 * Construye una especificación completa de coche de Carreras a partir de los archivos de un mod de AC.
 * @param {object} input - Contenido textual/JSON de los archivos del mod.
 * @param {string} [input.id] - Identificador deseado.
 * @param {object} [input.uiCar] - Objeto parseado de ui/ui_car.json.
 * @param {string} [input.carIni] - Texto de data/car.ini.
 * @param {string} [input.engineIni] - Texto de data/engine.ini.
 * @param {string} [input.powerLut] - Texto de data/power.lut.
 * @param {string} [input.drivetrainIni] - Texto de data/drivetrain.ini.
 * @param {string} [input.tyresIni] - Texto de data/tyres.ini.
 * @param {string} [input.aeroIni] - Texto de data/aero.ini.
 * @param {string} [input.suspensionsIni] - Texto de data/suspensions.ini.
 * @param {string} [input.brakesIni] - Texto de data/brakes.ini.
 * @param {string} [input.modelPath] - Ruta relativa del modelo .glb.
 * @returns {object} Especificación JSON lista para models/cars/<id>.json.
 */
export function buildCarrerasCarSpec(input) {
  const ui = input.uiCar || {};
  const carI = parseIni(input.carIni || "");
  const engI = parseIni(input.engineIni || "");
  const drvI = parseIni(input.drivetrainIni || "");
  const tyrI = parseIni(input.tyresIni || "");
  const aerI = parseIni(input.aeroIni || "");
  const susI = parseIni(input.suspensionsIni || "");
  const brkI = parseIni(input.brakesIni || "");
  const lut = parseLut(input.powerLut || "");

  const name = ui.name || input.id || "AC Imported Car";
  const brand = ui.brand || "Assetto Corsa Mod";
  const carClass = String(ui.class || "GT3").toUpperCase();
  const id = slugifyCarId(input.id || name);

  const uiSpecs = ui.specs || {};
  const mass = Math.max(650, Math.min(2600, iniNum(carI, "BASIC", "TOTALMASS", parseUiNum(uiSpecs.weight, 1320))));
  const wheelbase = Math.max(2.1, Math.min(3.5, iniNum(susI, "BASIC", "WHEELBASE", 2.7)));
  const cgLoc = Math.max(0.35, Math.min(0.62, iniNum(susI, "BASIC", "CG_LOCATION", 0.48)));
  const a = Number((wheelbase * (1 - cgLoc)).toFixed(3));
  const b = Number((wheelbase - a).toFixed(3));
  const trackF = Math.max(1.3, Math.min(2.1, iniNum(susI, "FRONT", "TRACK", 1.68)));
  const trackR = Math.max(1.3, Math.min(2.1, iniNum(susI, "REAR", "TRACK", 1.68)));
  const wheelR = Math.max(0.26, Math.min(0.45, iniNum(tyrI, "FRONT", "RADIUS", 0.345)));
  const dxRef = iniNum(tyrI, "FRONT", "DX_REF", 1.68);
  const dyRef = iniNum(tyrI, "FRONT", "DY_REF", 1.68);
  const mu = Number(Math.max(1.05, Math.min(2.2, (dxRef + dyRef) * 0.52)).toFixed(2));

  // Transmisión y relaciones de cambio
  const traction = String((drvI.TRACTION && drvI.TRACTION.TYPE) || "RWD").toUpperCase();
  const driveF = traction === "FWD" ? 1 : traction === "AWD" || traction === "AWD2" ? 0.38 : 0;
  const gearCount = Math.max(4, Math.min(8, Math.round(iniNum(drvI, "GEARS", "COUNT", 6))));
  const gears = [];
  for (let g = 1; g <= gearCount; g++) {
    const r = iniNum(drvI, "GEARS", "GEAR_" + g, 0);
    if (r > 0.4 && r < 6.0) gears.push(Number(r.toFixed(3)));
  }
  if (gears.length < 4) gears.push(3.1, 2.3, 1.82, 1.46, 1.2, 0.98);
  const finalDrive = Math.max(2.2, Math.min(5.5, iniNum(drvI, "GEARS", "FINAL", 3.55)));
  const revGear = Math.abs(iniNum(drvI, "GEARS", "GEAR_R", -3.1));

  // Motor, curva de par y turbo
  const revLimit = Math.max(5500, Math.min(18000, Math.round(iniNum(engI, "ENGINE_DATA", "LIMITER", 8000))));
  const idleRpm = Math.max(700, Math.min(3500, Math.round(iniNum(engI, "ENGINE_DATA", "MINIMUM", 1200))));
  const turboBoost = Math.max(iniNum(engI, "TURBO_0", "MAX_BOOST", 0), iniNum(engI, "TURBO_1", "MAX_BOOST", 0));
  const hasTurbo = turboBoost > 0.05;
  const tqFit = fitTorqueCurve(lut, revLimit, parseUiNum(uiSpecs.torque, 580));
  const brakeF = Number(Math.max(0.5, Math.min(0.74, iniNum(brkI, "DATA", "FRONT_SHARE", 0.58))).toFixed(3));
  const soundArch = inferSoundArchitecture(ui, hasTurbo);
  // Mapeo de coordenadas AC DRIVEREYES (X lateral, Y vertical, Z longitudinal) -> Carreras (X longitudinal, Y vertical, Z lateral)
  const acEyes = iniVec3(carI, "GRAPHICS", "DRIVEREYES");
  const cockpitCam = acEyes
    ? [
        Number(Math.max(-0.7, Math.min(0.4, acEyes[2])).toFixed(3)),
        Number(Math.max(0.72, Math.min(1.25, acEyes[1])).toFixed(3)),
        Number(Math.max(-0.55, Math.min(0.55, -acEyes[0])).toFixed(3)),
      ]
    : [-0.2, 0.96, -0.34];

  // Aerodinámica (suma de alas WING_0..WING_4)
  let cdA = 0, clA = 0;
  for (let w = 0; w < 6; w++) {
    const sec = "WING_" + w;
    if (!aerI[sec]) continue;
    const area = iniNum(aerI, sec, "CHORD", 0) * iniNum(aerI, sec, "SPAN", 0);
    if (area <= 0) continue;
    cdA += area * Math.max(0.02, iniNum(aerI, sec, "CD_GAIN", 1.0) * 0.16);
    clA += area * Math.max(0.0, iniNum(aerI, sec, "CL_GAIN", 1.0) * 0.48);
  }
  cdA = Number(Math.max(0.55, Math.min(1.4, cdA || 0.76)).toFixed(3));
  clA = Number(Math.max(0.2, Math.min(4.2, clA || 2.45)).toFixed(2));

  const halfF = Number((trackF * 0.5).toFixed(3));
  const halfR = Number((trackR * 0.5).toFixed(3));
  const hubs = [
    [a, wheelR, -halfF],
    [a, wheelR, halfF],
    [-b, wheelR, -halfR],
    [-b, wheelR, halfR],
  ];
  const maxKmh = Math.max(240, Math.min(400, Math.round(parseUiNum(uiSpecs.topspeed, 295) / 10) * 10 + 20));
  const modelPath = input.modelPath || `models/cars/models/${id}.glb`;

  return {
    id,
    name,
    brand,
    class: carClass,
    subtitle: `${brand} · ${carClass} · ${tqFit.peakPowerCv} CV · ${traction}`,
    specs: `${Math.round(mass)}kg · ${tqFit.peakPowerCv} CV · ${tqFit.peakTorqueNm} Nm · ${revLimit} RPM · ${traction}`,
    rawSpecs: {
      engine: ui.description ? String(ui.description).slice(0, 96) : `${brand} ${carClass} Powertrain`,
      bhp: uiSpecs.bhp || `${tqFit.peakPowerCv} CV`,
      weight: uiSpecs.weight || `${Math.round(mass)} kg`,
      torque: uiSpecs.torque || `${tqFit.peakTorqueNm} Nm`,
      topspeed: uiSpecs.topspeed || `${maxKmh - 20} km/h`,
      acceleration: uiSpecs.acceleration || "2.9s 0-100",
      pwratio: uiSpecs.pwratio || `${(mass / Math.max(1, tqFit.peakPowerCv)).toFixed(2)} kg/CV`,
    },
    accent: "#e11d48",
    skin: "AC Imported Livery",
    hubs,
    wheelR,
    wheelbase: Number(wheelbase.toFixed(3)),
    trackF: Number(trackF.toFixed(3)),
    trackR: Number(trackR.toFixed(3)),
    cockpitCam,
    physics: {
      m: Math.round(mass),
      Izz: Math.round(mass * wheelbase * 0.56),
      L: Number(wheelbase.toFixed(3)),
      a,
      b,
      tw: Number(((trackF + trackR) * 0.5).toFixed(3)),
      h: 0.4,
      R: wheelR,
      mu,
      B: 11.4,
      C: 1.48,
      driveF,
      gears,
      final: Number(finalDrive.toFixed(3)),
      rev: Number(revGear.toFixed(3)),
      eff: 0.92,
      cdA,
      clA,
      aeroSplitF: 0.44,
      aeroPitchSens: 1.5,
      aeroHeaveSens: 1.8,
      diffLock: Number(Math.max(0.25, Math.min(0.95, iniNum(drvI, "DIFFERENTIAL", "POWER", 0.65))).toFixed(2)),
      rollSplitF: 0.54,
      damperStiff: 1.05,
      damperDamp: 1.02,
      throttleMap: 1,
      turboBoostBar: hasTurbo ? Number(turboBoost.toFixed(2)) : 0,
      turboSpoolRate: hasTurbo ? 5.0 : 0,
      turboDecayRate: hasTurbo ? 6.5 : 0,
      turboTorqueShare: hasTurbo ? 0.32 : 0,
      crr: 0.0125,
      brakeF,
      halfW: Number((Math.max(trackF, trackR) * 0.58).toFixed(2)),
      front: Number((a + 0.95).toFixed(2)),
      rear: Number((b + 0.92).toFixed(2)),
      torqueBase: tqFit.torqueBase,
      torquePeak: tqFit.torquePeak,
      torqueDrop: tqFit.torqueDrop,
      torquePeakStart: tqFit.torquePeakStart,
      torquePeakSpan: tqFit.torquePeakSpan,
      torqueDropRpm: tqFit.torqueDropRpm,
      shiftUpRpm: Math.round(revLimit * 0.96),
      shiftDownRpm: Math.round(revLimit * 0.62),
      revLimitRpm: revLimit,
      maxRpm: Math.round(revLimit * 1.03),
      idleRpm,
    },
    hud: {
      maxKmh,
      maxRpm: Number((Math.ceil(revLimit / 500) * 0.5 + 0.5).toFixed(1)),
      redlineRpm: Number((revLimit / 1000).toFixed(1)),
    },
    sound: {
      cylinders: soundArch.cylinders,
      redline: revLimit,
      idleRpm,
      intakeGain: 1.12,
      exhaustTone: 1.1,
      gearWhine: 0.42,
      architecture: soundArch.architecture,
      cDiv: 15,
      ...(hasTurbo
        ? { turbo: { baseHz: 2800, rpmSpan: 2200, maxRpm: revLimit, gain: 0.06, flutter: 0.7 } }
        : {}),
    },
    model: modelPath,
    models: [modelPath],
    textureDir: "",
    textureCount: 0,
    meshCount: 24,
    active: true,
    dash3d: {
      x: Number((cockpitCam[0] + 0.54).toFixed(3)),
      y: Number((cockpitCam[1] - 0.12).toFixed(3)),
      z: cockpitCam[2],
      w: 0.145,
      h: 0.078,
      fixed: true,
      render3d: true,
      theme: "bosch_ddu10",
    },
    mirror3d: {
      x: 0.32,
      y0: 1.04,
      y1: 1.09,
      z0: -0.09,
      z1: 0.09,
    },
  };
}
