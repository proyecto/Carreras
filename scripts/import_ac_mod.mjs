#!/usr/bin/env node
/**
 * scripts/import_ac_mod.mjs
 * Importador CLI "1-Click" de mods públicos de Assetto Corsa a Carreras WebGPU.
 *
 * Responsabilidad Única (SRP):
 * - Leer una carpeta de coche de Assetto Corsa (ui/ui_car.json + data/*.ini + data/power.lut).
 * - Generar y validar el descriptor models/cars/<id>.json y opcionalmente registrarlo en manifest.json.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildCarrerasCarSpec, slugifyCarId } from "./lib/ac-physics-parser.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

/**
 * Lee un archivo UTF-8 si existe, devolviendo cadena vacía en caso contrario.
 * @param {string} filePath - Ruta absoluta del archivo.
 * @returns {string} Contenido del archivo o "".
 */
function readOptional(filePath) {
  try {
    return fs.existsSync(filePath) ? fs.readFileSync(filePath, "utf8") : "";
  } catch {
    return "";
  }
}

/**
 * Parsea un JSON opcional tolerando BOM y comas finales habituales en mods de AC.
 * @param {string} filePath - Ruta absoluta al JSON.
 * @returns {object|null} Objeto parseado o null.
 */
function readOptionalJson(filePath) {
  const raw = readOptional(filePath);
  if (!raw) return null;
  try {
    const cleaned = raw.replace(/^\uFEFF/, "").replace(/,\s*([}\]])/g, "$1");
    return JSON.parse(cleaned);
  } catch {
    return null;
  }
}

/**
 * Valida la integridad numérica básica de una especificación generada.
 * @param {object} spec - Especificación generada por buildCarrerasCarSpec.
 * @returns {string[]} Lista de errores (vacía si es válida).
 */
export function validateGeneratedSpec(spec) {
  const errs = [];
  if (!spec || !spec.id) errs.push("Falta id de vehículo");
  if (!spec.physics || !Number.isFinite(spec.physics.m) || spec.physics.m < 500) {
    errs.push("Masa física inválida");
  }
  if (!Array.isArray(spec.hubs) || spec.hubs.length !== 4) {
    errs.push("Se requieren exactamente 4 hubs de rueda");
  }
  if (!Array.isArray(spec.physics?.gears) || spec.physics.gears.length < 4) {
    errs.push("Se requieren al menos 4 marchas");
  }
  for (const [k, v] of Object.entries(spec.physics || {})) {
    if (typeof v === "number" && !Number.isFinite(v)) {
      errs.push(`Valor no finito en physics.${k}`);
    }
  }
  return errs;
}

/**
 * Importa una sola carpeta de coche de Assetto Corsa.
 * @param {string} modDir - Ruta absoluta a la carpeta del coche.
 * @param {{ customId: string|null, customModel: string|null, doRegister: boolean, dryRun: boolean }} opts - Opciones CLI.
 * @returns {boolean} True si se importó correctamente.
 */
function importSingleCar(modDir, { customId, customModel, doRegister, dryRun }) {
  const uiCar = readOptionalJson(path.join(modDir, "ui", "ui_car.json"));
  const dataDir = path.join(modDir, "data");
  const hasUnpackedData = fs.existsSync(dataDir);
  if (!hasUnpackedData && fs.existsSync(path.join(modDir, "data.acd"))) {
    console.warn(
      `[import_ac_mod] Aviso (${path.basename(modDir)}): data.acd empaquetado sin carpeta data/. Se usarán los datos de ui_car.json como respaldo.`,
    );
  }

  const detectedGlb = fs
    .readdirSync(modDir)
    .find((f) => f.toLowerCase().endsWith(".glb"));
  const id = slugifyCarId(customId || (uiCar && uiCar.name) || path.basename(modDir));
  const targetModelRel = customModel || `models/cars/models/${id}.glb`;

  const spec = buildCarrerasCarSpec({
    id,
    uiCar,
    carIni: readOptional(path.join(dataDir, "car.ini")),
    engineIni: readOptional(path.join(dataDir, "engine.ini")),
    powerLut: readOptional(path.join(dataDir, "power.lut")),
    drivetrainIni: readOptional(path.join(dataDir, "drivetrain.ini")),
    tyresIni: readOptional(path.join(dataDir, "tyres.ini")),
    aeroIni: readOptional(path.join(dataDir, "aero.ini")),
    suspensionsIni: readOptional(path.join(dataDir, "suspensions.ini")),
    brakesIni: readOptional(path.join(dataDir, "brakes.ini")),
    modelPath: targetModelRel,
  });

  const errs = validateGeneratedSpec(spec);
  if (errs.length) {
    console.error(`[import_ac_mod] Errores de validación (${id}):\n - ` + errs.join("\n - "));
    return false;
  }

  const outJsonPath = path.join(ROOT, "models", "cars", `${spec.id}.json`);
  console.log(`[import_ac_mod] Coche parseado: ${spec.name} (${spec.id}) [${spec.sound.architecture}]`);
  console.log(`  Specs: ${spec.specs}`);
  console.log(`  Física: m=${spec.physics.m}kg, L=${spec.physics.L}m, mu=${spec.physics.mu}, brakeF=${spec.physics.brakeF}, clA=${spec.physics.clA}, gears=${spec.physics.gears.length}`);

  if (dryRun) {
    console.log(`[import_ac_mod] --dry-run activo. No se escribió ${outJsonPath}`);
    return true;
  }

  fs.writeFileSync(outJsonPath, JSON.stringify(spec, null, 2) + "\n", "utf8");
  console.log(`[import_ac_mod] Escrito: ${path.relative(ROOT, outJsonPath)}`);

  if (detectedGlb && !customModel) {
    const destGlb = path.join(ROOT, targetModelRel);
    fs.mkdirSync(path.dirname(destGlb), { recursive: true });
    fs.copyFileSync(path.join(modDir, detectedGlb), destGlb);
    console.log(`[import_ac_mod] Modelo GLB copiado a: ${targetModelRel}`);
  }

  if (doRegister) {
    const manifestPath = path.join(ROOT, "models", "cars", "manifest.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const entry = {
      id: spec.id,
      name: spec.name,
      brand: spec.brand,
      subtitle: spec.subtitle,
      specs: spec.specs,
      accent: spec.accent,
      json: `models/cars/${spec.id}.json`,
      active: true,
    };
    const existing = manifest.findIndex((c) => c.id === spec.id);
    if (existing >= 0) manifest[existing] = entry;
    else manifest.push(entry);
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n", "utf8");
    console.log(`[import_ac_mod] Registrado en models/cars/manifest.json`);
  }
  return true;
}

/**
 * Ejecuta la importación de una carpeta de mod de Assetto Corsa o en lote (--batch).
 * @param {string[]} argv - Argumentos CLI (sin node ni script).
 * @returns {void}
 */
function main(argv) {
  if (!argv.length || argv.includes("--help") || argv.includes("-h")) {
    console.log(
      "Uso: node scripts/import_ac_mod.mjs <carpeta_mod_ac> [--id <slug>] [--model <ruta_glb>] [--batch] [--register] [--dry-run]",
    );
    process.exit(0);
  }
  const modDir = path.resolve(argv[0]);
  if (!fs.existsSync(modDir) || !fs.statSync(modDir).isDirectory()) {
    console.error(`[import_ac_mod] Carpeta no encontrada: ${modDir}`);
    process.exit(1);
  }

  const getFlag = (name) => {
    const idx = argv.indexOf(name);
    return idx >= 0 && idx + 1 < argv.length ? argv[idx + 1] : null;
  };
  const customId = getFlag("--id");
  const customModel = getFlag("--model");
  const doRegister = argv.includes("--register");
  const dryRun = argv.includes("--dry-run");
  const isBatch = argv.includes("--batch");

  if (isBatch) {
    const subdirs = fs
      .readdirSync(modDir, { withFileTypes: true })
      .filter((d) => d.isDirectory() && fs.existsSync(path.join(modDir, d.name, "ui", "ui_car.json")))
      .map((d) => path.join(modDir, d.name));
    if (!subdirs.length) {
      console.error(`[import_ac_mod] No se encontraron mods con ui/ui_car.json dentro de ${modDir}`);
      process.exit(1);
    }
    let ok = 0;
    for (const dir of subdirs) {
      if (importSingleCar(dir, { customId: null, customModel: null, doRegister, dryRun })) ok++;
    }
    console.log(`[import_ac_mod] Lote finalizado: ${ok}/${subdirs.length} coches importados.`);
    return;
  }

  if (!importSingleCar(modDir, { customId, customModel, doRegister, dryRun })) {
    process.exit(1);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2));
}
