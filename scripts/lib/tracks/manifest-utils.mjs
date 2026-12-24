"use strict";
/**
 * scripts/lib/tracks/manifest-utils.mjs
 * Utilidad compartida para registrar circuitos compilados en models/tracks/manifest.json.
 *
 * Responsabilidad Única (SRP):
 * - Leer, actualizar o insertar la entrada de un circuito en <outDir>/manifest.json
 *   sin duplicar entradas ni sobrescribir el flag `active` si ya estaba definido.
 */

import fs from "node:fs";
import path from "node:path";

/**
 * Registra o actualiza la entrada del circuito compilado en <outDir>/manifest.json.
 * @param {string} outDir - Directorio de salida donde vive manifest.json (ej. models/tracks).
 * @param {object} track - Objeto del circuito compilado (id, name, subtitle, specs, length, corners).
 * @param {string} outPath - Ruta del JSON compilado del circuito.
 * @returns {string} Ruta del manifest.json actualizado.
 */
export function upsertTrackManifest(outDir, track, outPath) {
  const manifestPath = path.join(outDir, "manifest.json");
  const manifest = fs.existsSync(manifestPath)
    ? JSON.parse(fs.readFileSync(manifestPath, "utf8"))
    : [];
  const relJson = path.isAbsolute(outPath)
    ? path.relative(process.cwd(), outPath).replace(/\\/g, "/")
    : outPath.replace(/\\/g, "/");
  const idx = manifest.findIndex((item) => item && item.id === track.id);
  const existing = idx >= 0 ? manifest[idx] : null;
  const entry = {
    id: track.id,
    name: track.name || track.id,
    subtitle: track.subtitle || "",
    specs:
      track.specs ||
      `${track.length || ""} · ${Array.isArray(track.corners) ? track.corners.length : 0} curvas`,
    json: relJson,
    active: existing && typeof existing.active === "boolean" ? existing.active : true,
  };
  if (idx >= 0) {
    manifest[idx] = { ...existing, ...entry };
  } else {
    manifest.push(entry);
  }
  fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  return manifestPath;
}

/**
 * Elimina la entrada de un circuito en <outDir>/manifest.json si existe.
 * @param {string} outDir - Directorio donde vive manifest.json (ej. models/tracks).
 * @param {string} trackId - ID del circuito a eliminar.
 * @returns {boolean} True si se eliminó al menos una entrada del manifest.
 */
export function removeTrackFromManifest(outDir, trackId) {
  const manifestPath = path.join(outDir, "manifest.json");
  if (!fs.existsSync(manifestPath)) return false;
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  const filtered = manifest.filter((item) => item && item.id !== trackId);
  if (filtered.length === manifest.length) return false;
  fs.writeFileSync(manifestPath, `${JSON.stringify(filtered, null, 2)}\n`);
  return true;
}
