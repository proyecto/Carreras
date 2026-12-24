"use strict";
/**
 * scripts/clean_track.mjs
 * Script CLI para eliminar por completo un circuito generado y todas sus referencias.
 *
 * Responsabilidad Única (SRP):
 * - Resolver un circuito a partir de su ID, slug o ruta de carpeta (tracks/<slug>).
 * - Eliminar los artefactos generados (carpeta tracks/<slug>, JSON compilado en models/tracks/,
 *   imágenes de validación y script wrapper de compilación si existe).
 * - Limpiar las referencias asociadas en models/tracks/manifest.json, locales/,
 *   config/engine/atlas-factory.json y package.json, e incrementar window.CACHE_VERSION.
 */

import fs from "node:fs";
import path from "node:path";
import { removeTrackFromManifest } from "./lib/tracks/manifest-utils.mjs";

const MODELS_TRACKS_DIR = "models/tracks";
const TRACKS_WORK_DIR = "tracks";

/**
 * Lee un JSON si existe en disco; devuelve null si no existe o no es válido.
 * @param {string} filePath - Ruta del archivo JSON.
 * @returns {object | Array | null}
 */
function readJsonSafe(filePath) {
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return null;
  }
}

/**
 * Normaliza un identificador o nombre a slug en minúsculas para comparación.
 * @param {string} value - Cadena de entrada.
 * @returns {string}
 */
function normalizeKey(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/\.json$/i, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * Busca en tracks/ las carpetas cuyo slug o meta.id coincida con el objetivo indicado.
 * @param {string} target - ID, slug o ruta proporcionada por el usuario.
 * @returns {{ trackIds: Set<string>, trackDirs: Set<string>, slugs: Set<string> }}
 */
function resolveTrackTargets(target) {
  const trackIds = new Set();
  const trackDirs = new Set();
  const slugs = new Set();

  const rawClean = target.replace(/\/+$/, "");
  const normTarget = normalizeKey(path.basename(rawClean));

  if (fs.existsSync(rawClean) && fs.statSync(rawClean).isDirectory()) {
    trackDirs.add(rawClean);
    slugs.add(path.basename(rawClean));
  } else {
    trackIds.add(path.basename(rawClean, ".json"));
    slugs.add(normTarget);
  }

  if (fs.existsSync(TRACKS_WORK_DIR) && fs.statSync(TRACKS_WORK_DIR).isDirectory()) {
    for (const entry of fs.readdirSync(TRACKS_WORK_DIR)) {
      const dirPath = path.join(TRACKS_WORK_DIR, entry);
      if (!fs.statSync(dirPath).isDirectory()) continue;
      const c1 =
        readJsonSafe(path.join(dirPath, "01_centerline.json")) ||
        readJsonSafe(path.join(dirPath, "source", "centerline.json")) ||
        readJsonSafe(path.join(dirPath, "source", "centerline_osm.json"));
      const metaId = c1?.meta?.id || null;
      const matchesDir =
        trackDirs.has(dirPath) ||
        normalizeKey(entry) === normTarget ||
        (metaId && (metaId === target || normalizeKey(metaId) === normTarget));
      if (matchesDir) {
        trackDirs.add(dirPath);
        slugs.add(entry);
        if (metaId) trackIds.add(metaId);
      }
    }
  }

  const manifest = readJsonSafe(path.join(MODELS_TRACKS_DIR, "manifest.json")) || [];
  for (const item of manifest) {
    if (!item || !item.id) continue;
    const matchesManifest =
      trackIds.has(item.id) ||
      normalizeKey(item.id) === normTarget ||
      normalizeKey(item.name) === normTarget;
    if (matchesManifest) {
      trackIds.add(item.id);
      slugs.add(normalizeKey(item.id));
    }
  }

  return { trackIds, trackDirs, slugs };
}

/**
 * Elimina claves de un objeto anidado dentro de un JSON si coinciden con alguno de los keys.
 * @param {string} filePath - Ruta al archivo JSON.
 * @param {string[]} sectionPaths - Claves de primer nivel donde buscar las entradas.
 * @param {Set<string>} keysToRemove - Conjunto de IDs/slugs a eliminar.
 * @param {boolean} dryRun - Si es true, no modifica el archivo.
 * @returns {boolean} True si se eliminó alguna clave.
 */
function pruneJsonSections(filePath, sectionPaths, keysToRemove, dryRun) {
  const data = readJsonSafe(filePath);
  if (!data || typeof data !== "object") return false;
  let changed = false;
  for (const section of sectionPaths) {
    const obj = data[section];
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) continue;
    for (const key of Object.keys(obj)) {
      if (keysToRemove.has(key) || keysToRemove.has(normalizeKey(key))) {
        delete obj[key];
        changed = true;
      }
    }
  }
  if (changed && !dryRun) {
    fs.writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`);
  }
  return changed;
}

/**
 * Elimina de package.json cualquier script que invoque un wrapper borrado del circuito.
 * @param {string[]} removedScripts - Rutas relativas de scripts eliminados.
 * @param {boolean} dryRun - Si es true, no modifica package.json.
 * @returns {boolean} True si se eliminó algún script en package.json.
 */
function prunePackageScripts(removedScripts, dryRun) {
  if (removedScripts.length === 0) return false;
  const pkgPath = "package.json";
  const pkg = readJsonSafe(pkgPath);
  if (!pkg || !pkg.scripts) return false;
  let changed = false;
  for (const [name, cmd] of Object.entries(pkg.scripts)) {
    if (removedScripts.some((scriptPath) => String(cmd).includes(scriptPath))) {
      delete pkg.scripts[name];
      changed = true;
    }
  }
  if (changed && !dryRun) {
    fs.writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`);
  }
  return changed;
}

/**
 * Incrementa window.CACHE_VERSION en index.html para invalidar la caché del cliente.
 * @param {boolean} dryRun - Si es true, no modifica index.html.
 * @returns {string | null} Nueva versión o null si no se encontró el patrón.
 */
function bumpCacheVersion(dryRun) {
  const indexPath = "index.html";
  if (!fs.existsSync(indexPath)) return null;
  const html = fs.readFileSync(indexPath, "utf8");
  const match = html.match(/(window\.CACHE_VERSION\s*=\s*['"][^'"]*_v)(\d+)(['"])/);
  if (!match) return null;
  const nextNum = Number(match[2]) + 1;
  const nextVersion = `${match[1]}${nextNum}${match[3]}`;
  if (!dryRun) {
    fs.writeFileSync(indexPath, html.replace(match[0], nextVersion));
  }
  return `v${nextNum}`;
}

/**
 * Elimina todos los artefactos y referencias de un circuito.
 * @param {string} target - ID del circuito, slug o ruta de carpeta en tracks/.
 * @param {{ dryRun?: boolean }} [options] - Opciones de ejecución.
 * @returns {{ removed: string[], updated: string[] }} Resumen de cambios realizados.
 */
export function cleanTrack(target, options = {}) {
  const dryRun = Boolean(options.dryRun);
  const { trackIds, trackDirs, slugs } = resolveTrackTargets(target);
  const allKeys = new Set([...trackIds, ...slugs]);
  const removed = [];
  const updated = [];
  const removedBuildScripts = [];

  for (const dir of trackDirs) {
    if (fs.existsSync(dir)) {
      if (!dryRun) fs.rmSync(dir, { recursive: true, force: true });
      removed.push(dir);
    }
  }

  if (
    !dryRun &&
    fs.existsSync(TRACKS_WORK_DIR) &&
    fs.readdirSync(TRACKS_WORK_DIR).length === 0
  ) {
    fs.rmdirSync(TRACKS_WORK_DIR);
    removed.push(TRACKS_WORK_DIR);
  }

  for (const id of trackIds) {
    const candidates = [
      path.join(MODELS_TRACKS_DIR, `${id}.json`),
      path.join(MODELS_TRACKS_DIR, `${id}_check.png`),
      path.join("scripts", `build_${id}_track.mjs`),
    ];
    for (const filePath of candidates) {
      if (fs.existsSync(filePath)) {
        if (!dryRun) fs.rmSync(filePath, { force: true });
        removed.push(filePath);
        if (filePath.startsWith(`scripts${path.sep}`)) {
          removedBuildScripts.push(filePath.replace(/\\/g, "/"));
        }
      }
    }

    const manifestChanged = dryRun
      ? Boolean(
          (readJsonSafe(path.join(MODELS_TRACKS_DIR, "manifest.json")) || []).some(
            (item) => item && item.id === id,
          ),
        )
      : removeTrackFromManifest(MODELS_TRACKS_DIR, id);
    if (manifestChanged && !updated.includes("models/tracks/manifest.json")) {
      updated.push("models/tracks/manifest.json");
    }
  }

  for (const localeFile of ["locales/es.json", "locales/en.json"]) {
    if (pruneJsonSections(localeFile, ["tracks"], allKeys, dryRun)) {
      updated.push(localeFile);
    }
  }

  if (
    pruneJsonSections(
      "config/engine/atlas-factory.json",
      ["circuitBanners", "brands"],
      allKeys,
      dryRun,
    )
  ) {
    updated.push("config/engine/atlas-factory.json");
  }

  if (prunePackageScripts(removedBuildScripts, dryRun)) {
    updated.push("package.json");
  }

  if (removed.length > 0 || updated.length > 0) {
    const ver = bumpCacheVersion(dryRun);
    if (ver) updated.push(`index.html (${ver})`);
  }

  return { removed, updated };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const target = args.find((arg) => !arg.startsWith("--"));
  if (!target) {
    console.error("Uso: node scripts/clean_track.mjs <trackId|tracks/slug> [--dry-run]");
    process.exit(1);
  }
  const { removed, updated } = cleanTrack(target, { dryRun });
  const prefix = dryRun ? "[clean:track --dry-run]" : "[clean:track]";
  if (removed.length === 0 && updated.length === 0) {
    console.log(`${prefix} No se encontraron artefactos ni referencias para "${target}".`);
    process.exit(0);
  }
  if (removed.length > 0) console.log(`${prefix} Eliminados: ${removed.join(", ")}`);
  if (updated.length > 0) console.log(`${prefix} Actualizados: ${updated.join(", ")}`);
}
