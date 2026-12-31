"use strict";
/**
 * game/ui/ui-credits.js
 * Panel de Créditos y Atribuciones del menú principal (modelos Sketchfab CC-BY, props y datos).
 *
 * Responsabilidad Única (SRP):
 * - Cargar config/credits.json y combinar automáticamente cualquier bloque `credits`
 *   declarado en los coches/modelos cargados en `CARS` o `window.CAR_MANIFEST`.
 * - Renderizar tarjetas seguras de atribución (autor, enlace al modelo y licencia) y
 *   gestionar la apertura/cierre del panel `#panel-credits`.
 */

let _creditsCache = null;

/**
 * Crea un nodo de enlace externo seguro o un span si no hay URL.
 * @param {string} text - Texto visible.
 * @param {string} url - URL opcional de destino.
 * @param {string} className - Clase CSS a aplicar.
 * @returns {HTMLElement} Elemento DOM resultante.
 */
function _makeCreditLink(text, url, className) {
  if (url && typeof url === "string" && /^https?:\/\//i.test(url)) {
    const a = document.createElement("a");
    a.href = url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.className = className;
    a.textContent = text;
    return a;
  }
  const span = document.createElement("span");
  span.className = className;
  span.textContent = text;
  return span;
}

/**
 * Construye una tarjeta DOM para una entrada individual de crédito/atribución.
 * @param {object} item - Datos del activo acreditado (name, author, license, urls, notes).
 * @returns {HTMLElement} Tarjeta DOM lista para insertar.
 */
function _buildCreditCard(item) {
  const card = document.createElement("div");
  card.className = "credit-card";

  const head = document.createElement("div");
  head.className = "credit-card-head";
  head.appendChild(_makeCreditLink(item.name || "Recurso 3D", item.modelUrl, "credit-title"));

  const lic = _makeCreditLink(item.license || "CC BY 4.0", item.licenseUrl, "credit-license");
  head.appendChild(lic);
  card.appendChild(head);

  const meta = document.createElement("div");
  meta.className = "credit-meta";
  const byLbl = document.createElement("span");
  byLbl.textContent = "Por ";
  meta.appendChild(byLbl);
  meta.appendChild(_makeCreditLink(item.author || "Autor desconocido", item.authorUrl, "credit-author"));
  if (item.source) {
    const sep = document.createElement("span");
    sep.className = "credit-source";
    sep.textContent = ` · ${item.source}`;
    meta.appendChild(sep);
  }
  card.appendChild(meta);

  if (item.notes) {
    const notes = document.createElement("p");
    notes.className = "credit-notes";
    notes.textContent = item.notes;
    card.appendChild(notes);
  }
  return card;
}

/**
 * Extrae entradas de crédito adicionales declaradas directamente en los coches del manifiesto.
 * @returns {Array<object>} Lista de créditos encontrados en `window.CAR_MANIFEST` o `CARS`.
 */
function _collectDynamicCarCredits() {
  const out = [];
  const seen = new Set();
  const list =
    typeof window !== "undefined" && Array.isArray(window.CAR_MANIFEST)
      ? window.CAR_MANIFEST
      : [];
  for (let i = 0; i < list.length; i++) {
    const entry = list[i];
    if (!entry || !entry.credits || typeof entry.credits !== "object") continue;
    const key = String(entry.id || entry.name || i);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      name: entry.credits.name || entry.name || entry.id,
      author: entry.credits.author || "Autor desconocido",
      authorUrl: entry.credits.authorUrl || "",
      source: entry.credits.source || "Sketchfab",
      modelUrl: entry.credits.modelUrl || "",
      license: entry.credits.license || "CC BY 4.0",
      licenseUrl: entry.credits.licenseUrl || "https://creativecommons.org/licenses/by/4.0/",
      notes: entry.credits.notes || "",
    });
  }
  return out;
}

/**
 * Carga config/credits.json (con cacheo en memoria) y devuelve los datos estructurados.
 * @returns {Promise<object>} Objeto JSON de créditos.
 */
async function _loadCreditsData() {
  if (_creditsCache) return _creditsCache;
  const ver =
    typeof window !== "undefined" && window.CACHE_VERSION
      ? "?v=" + encodeURIComponent(window.CACHE_VERSION)
      : "";
  const res = await fetch("config/credits.json" + ver);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  _creditsCache = await res.json();
  return _creditsCache;
}

/**
 * Renderiza el contenido completo del panel `#panel-credits`.
 * @returns {Promise<void>}
 */
async function uiRenderCredits() {
  const introEl = document.getElementById("credits-intro");
  const wrap = document.getElementById("credits-content");
  if (!wrap) return;
  try {
    const data = await _loadCreditsData();
    if (introEl && data.intro) introEl.textContent = data.intro;
    wrap.textContent = "";

    const dynCars = _collectDynamicCarCredits();
    const cats = Array.isArray(data.categories) ? data.categories : [];
    for (let i = 0; i < cats.length; i++) {
      const cat = cats[i];
      const fs = document.createElement("fieldset");
      fs.className = "pick-group options-group";
      const leg = document.createElement("legend");
      leg.textContent = cat.title || "Créditos";
      fs.appendChild(leg);

      const grid = document.createElement("div");
      grid.className = "credits-list";
      const items = Array.isArray(cat.items) ? [...cat.items] : [];
      if (cat.id === "cars" && dynCars.length > 0) {
        const names = new Set(items.map((x) => String(x.name || "").toLowerCase()));
        for (const dc of dynCars) {
          if (!names.has(String(dc.name || "").toLowerCase())) items.unshift(dc);
        }
      }
      for (const item of items) grid.appendChild(_buildCreditCard(item));
      fs.appendChild(grid);
      wrap.appendChild(fs);
    }
  } catch (err) {
    if (introEl) introEl.textContent = "No se pudieron cargar los créditos en este momento.";
  }
}

/**
 * Muestra u oculta el panel de Créditos y Atribuciones desde el menú principal.
 * @param {boolean} show - True para abrir el panel, false para volver al menú principal.
 * @returns {void}
 */
function uiShowCredits(show) {
  const pMain = (typeof UI !== "undefined" && UI.pMain) || document.getElementById("panel-main");
  const pOpt = (typeof UI !== "undefined" && UI.pOpt) || document.getElementById("panel-options");
  const pCred = document.getElementById("panel-credits");
  if (show && pOpt) pOpt.style.display = "none";
  if (pMain) pMain.style.display = show ? "none" : "block";
  if (pCred) pCred.style.display = show ? "block" : "none";

  if (show) {
    uiRenderCredits();
    const bBack = document.getElementById("b-credits-back");
    if (bBack) bBack.focus();
  } else {
    const b0 = (typeof UI !== "undefined" && UI.b0) || document.getElementById("b0");
    if (b0) b0.focus();
  }
}

if (typeof window !== "undefined") {
  window.uiShowCredits = uiShowCredits;
  window.uiRenderCredits = uiRenderCredits;
}
