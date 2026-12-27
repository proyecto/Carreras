#!/usr/bin/env node
"use strict";
/**
 * tools/track-editor-server.mjs
 * Servidor HTTP local sin dependencias externas para el Editor 2D de circuitos.
 * Responsabilidad Única (SRP):
 * - Servir la aplicación web de tools/track-editor/.
 * - Exponer /api/catalogs descubriendo dinámicamente todos los models/*\/manifest.json.
 * - Leer y guardar circuitos en models/tracks/<id>.json actualizando window.CACHE_VERSION.
 * - Ejecutar models/tracks/validate_track.py bajo demanda y devolver el informe al editor.
 */

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const EDITOR_DIR = path.join(__dirname, "track-editor");
const PORT = Number(process.env.PORT || process.env.EDITOR_PORT || 8000);

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".wasm": "application/wasm",
  ".glb": "model/gltf-binary",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".dds": "application/octet-stream",
  ".ico": "image/x-icon",
};

/**
 * Envía una respuesta JSON HTTP.
 * @param {http.ServerResponse} res - Respuesta HTTP.
 * @param {number} status - Código HTTP.
 * @param {unknown} payload - Objeto serializable a JSON.
 * @returns {void}
 */
function sendJson(res, status, payload) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(payload));
}

/**
 * Lee un archivo JSON si existe; si no, devuelve fallback.
 * @param {string} filePath - Ruta absoluta.
 * @param {unknown} fallback - Valor por defecto.
 * @returns {unknown}
 */
function readJsonSafe(filePath, fallback = null) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return fallback;
  }
}

/**
 * Descubre automáticamente todos los catálogos en models/*\/manifest.json y branding/biomas.
 * @returns {Record<string, unknown>} Mapa de catálogos disponibles.
 */
function loadAllCatalogs() {
  const modelsDir = path.join(REPO_ROOT, "models");
  const catalogs = {};
  if (fs.existsSync(modelsDir)) {
    for (const entry of fs.readdirSync(modelsDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const manPath = path.join(modelsDir, entry.name, "manifest.json");
      if (fs.existsSync(manPath)) {
        const items = readJsonSafe(manPath, []);
        if (Array.isArray(items)) {
          catalogs[entry.name] = items.map((item) => {
            const detail = item.json
              ? readJsonSafe(path.join(REPO_ROOT, item.json), null)
              : null;
            return { ...item, params: detail?.params || null, type: detail?.type || null };
          });
        }
      }
    }
  }
  const biomes = readJsonSafe(path.join(modelsDir, "trees", "biomes.json"), {});
  const brandingDir = path.join(modelsDir, "branding");
  const branding = [];
  if (fs.existsSync(brandingDir)) {
    for (const f of fs.readdirSync(brandingDir)) {
      if (f.endsWith(".json")) branding.push(f.replace(/\.json$/, ""));
    }
  }
  return { catalogs, biomes, branding };
}

/**
 * Incrementa window.CACHE_VERSION en index.html tras guardar un circuito.
 * @returns {string | null} Nueva versión o null si no se encontró.
 */
function bumpCacheVersion() {
  const idxPath = path.join(REPO_ROOT, "index.html");
  if (!fs.existsSync(idxPath)) return null;
  const src = fs.readFileSync(idxPath, "utf8");
  const match = src.match(/(window\.CACHE_VERSION\s*=\s*['"][^'"]*_v)(\d+)(['"])/);
  if (!match) return null;
  const nextNum = Number(match[2]) + 1;
  const updated = src.replace(match[0], `${match[1]}${nextNum}${match[3]}`);
  fs.writeFileSync(idxPath, updated, "utf8");
  return `v${nextNum}`;
}

/**
 * Resuelve la ruta absoluta de un circuito válido en models/tracks/manifest.json.
 * @param {string} trackId - Identificador del circuito.
 * @returns {string | null} Ruta absoluta del archivo JSON o null.
 */
function resolveTrackPath(trackId) {
  const manifest = readJsonSafe(path.join(REPO_ROOT, "models", "tracks", "manifest.json"), []);
  if (!Array.isArray(manifest)) return null;
  const found = manifest.find((t) => t && t.id === trackId);
  if (!found || !found.json) return null;
  const abs = path.resolve(REPO_ROOT, found.json);
  if (!abs.startsWith(path.join(REPO_ROOT, "models", "tracks"))) return null;
  return abs;
}

/**
 * Localiza la carpeta fuente tracks/<slug> cuyo 01_centerline.json coincide con trackId.
 * @param {string} trackId - Identificador del circuito.
 * @returns {string | null} Ruta absoluta a tracks/<slug> o null.
 */
function resolveTrackSourceDir(trackId) {
  const tracksRoot = path.join(REPO_ROOT, "tracks");
  if (!fs.existsSync(tracksRoot)) return null;
  for (const ent of fs.readdirSync(tracksRoot, { withFileTypes: true })) {
    if (!ent.isDirectory()) continue;
    const c1Path = path.join(tracksRoot, ent.name, "01_centerline.json");
    const c1 = readJsonSafe(c1Path, null);
    if (c1 && ((c1.meta && c1.meta.id === trackId) || c1.id === trackId)) {
      return path.join(tracksRoot, ent.name);
    }
  }
  return null;
}

const OVERRIDE_KEYS = [
  "pit", "customWalls", "catchFences", "stands", "stand", "osmBuildings",
  "paddockProps", "embankments", "caravanParks", "bridges", "billboards",
  "marshalPosts", "escapeIslands", "barL", "barR", "barrierStyleL",
  "barrierStyleR", "runoffStyleL", "runoffStyleR", "kerbL", "kerbR",
  "foliageDensityL", "foliageDensityR",
];

/**
 * Calcula y persiste los campos modificados en tracks/<slug>/06_editor_overrides.json.
 * @param {string} trackId - Identificador del circuito.
 * @param {object} prevTrack - Estado anterior en disco.
 * @param {object} nextTrack - Estado nuevo enviado por el Editor 2D.
 * @returns {string | null} Ruta relativa al archivo de overrides o null.
 */
function persistEditorOverrides(trackId, prevTrack, nextTrack) {
  const srcDir = resolveTrackSourceDir(trackId);
  if (!srcDir) return null;
  const ovPath = path.join(srcDir, "06_editor_overrides.json");
  const existing = readJsonSafe(ovPath, {}) || {};
  let changed = false;
  for (const key of OVERRIDE_KEYS) {
    const prevStr = JSON.stringify(prevTrack?.[key] ?? null);
    const nextStr = JSON.stringify(nextTrack?.[key] ?? null);
    if (prevStr !== nextStr) {
      if (nextTrack[key] === undefined) delete existing[key];
      else existing[key] = nextTrack[key];
      changed = true;
    }
  }
  if (!changed && !fs.existsSync(ovPath)) return null;
  fs.writeFileSync(ovPath, `${JSON.stringify(existing, null, 2)}\n`, "utf8");
  return path.relative(REPO_ROOT, ovPath);
}

/**
 * Lee el cuerpo completo de una petición HTTP como texto UTF-8.
 * @param {http.IncomingMessage} req - Petición entrante.
 * @returns {Promise<string>} Cuerpo recibido.
 */
function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

/**
 * Ejecuta models/tracks/validate_track.py sobre el circuito indicado.
 * @param {string} trackPath - Ruta absoluta del JSON del circuito.
 * @returns {Promise<{ ok: boolean, output: string }>} Resultado de validación.
 */
function runTrackValidator(trackPath) {
  return new Promise((resolve) => {
    const pyBin = fs.existsSync("/opt/homebrew/bin/python3") ? "/opt/homebrew/bin/python3" : "python3";
    const script = path.join(REPO_ROOT, "models", "tracks", "validate_track.py");
    execFile(pyBin, [script, trackPath, "--out", "/tmp/carreras_editor_validate.png"], { cwd: REPO_ROOT, timeout: 20000 }, (err, stdout, stderr) => {
      resolve({ ok: !err, output: `${stdout || ""}${stderr || ""}`.trim() });
    });
  });
}

const server = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url || "/", `http://localhost:${PORT}`);
  const pathname = urlObj.pathname;

  if (pathname === "/api/catalogs" && req.method === "GET") {
    return sendJson(res, 200, loadAllCatalogs());
  }

  if (pathname === "/api/track" && req.method === "GET") {
    const id = urlObj.searchParams.get("id") || "";
    const trackPath = resolveTrackPath(id);
    if (!trackPath || !fs.existsSync(trackPath)) {
      return sendJson(res, 404, { error: `Circuito no encontrado: ${id}` });
    }
    const stat = fs.statSync(trackPath);
    res.setHeader("X-Track-Mtime", String(Math.round(stat.mtimeMs)));
    return sendJson(res, 200, readJsonSafe(trackPath, {}));
  }

  if (pathname === "/api/track" && req.method === "POST") {
    const id = urlObj.searchParams.get("id") || "";
    const force = urlObj.searchParams.get("force") === "1";
    const trackPath = resolveTrackPath(id);
    if (!trackPath) return sendJson(res, 404, { error: `Circuito no encontrado: ${id}` });
    try {
      const diskMtime = fs.existsSync(trackPath) ? Math.round(fs.statSync(trackPath).mtimeMs) : 0;
      const baseMtime = Number(req.headers["x-track-base-mtime"] || 0);
      if (!force && baseMtime > 0 && Math.abs(diskMtime - baseMtime) > 500) {
        return sendJson(res, 409, {
          error: "El circuito cambió en disco desde que abriste el editor.",
          conflict: true,
          diskMtime,
        });
      }
      const body = await readBody(req);
      const parsed = JSON.parse(body);
      if (!parsed || !Array.isArray(parsed.points)) {
        return sendJson(res, 400, { error: "JSON de circuito inválido (falta points)" });
      }
      const prevTrack = readJsonSafe(trackPath, {});
      const overrides = persistEditorOverrides(id, prevTrack, parsed);
      fs.writeFileSync(trackPath, `${JSON.stringify(parsed, null, 2)}\n`, "utf8");
      const nextMtime = Math.round(fs.statSync(trackPath).mtimeMs);
      const cacheVer = bumpCacheVersion();
      return sendJson(res, 200, { ok: true, saved: path.relative(REPO_ROOT, trackPath), overrides, mtime: nextMtime, cacheVer });
    } catch (e) {
      return sendJson(res, 400, { error: String(e.message || e) });
    }
  }

  if (pathname === "/api/validate" && req.method === "POST") {
    const id = urlObj.searchParams.get("id") || "";
    const trackPath = resolveTrackPath(id);
    if (!trackPath) return sendJson(res, 404, { error: `Circuito no encontrado: ${id}` });
    const result = await runTrackValidator(trackPath);
    return sendJson(res, 200, result);
  }

  // Redirigir /editor -> /editor/ para resolver rutas relativas (styles.css, editor-app.js)
  if (pathname === "/editor") {
    res.writeHead(302, { Location: "/editor/" });
    res.end();
    return;
  }

  // Archivos estáticos del Editor 2D (/editor/*) o del Simulador 3D (/*)
  let baseDir = REPO_ROOT;
  let rel = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
  if (pathname.startsWith("/editor/")) {
    baseDir = EDITOR_DIR;
    const sub = pathname.slice("/editor/".length);
    rel = sub === "" ? "index.html" : sub;
  }
  const filePath = path.resolve(baseDir, decodeURIComponent(rel));
  if (!filePath.startsWith(baseDir) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    res.writeHead(404);
    res.end("Not found");
    return;
  }
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, {
    "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
    "Cache-Control": "no-cache",
  });
  fs.createReadStream(filePath).pipe(res);
});

server.listen(PORT, () => {
  console.log(`[Carreras] Simulador 3D : http://localhost:${PORT}/`);
  console.log(`[Carreras] Editor 2D    : http://localhost:${PORT}/editor`);
});
