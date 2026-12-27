"use strict";
/**
 * tools/track-editor/editor-app.js
 * Controlador principal del Editor 2D de circuitos: estado, catálogo dinámico, interacción
 * de ratón/teclado (zoom, pan, selección, arrastre, colocación), undo/redo y guardado.
 * Responsabilidad Única (SRP):
 * - Coordinar el estado del circuito, la biblioteca dinámica de modelos y el canvas interactivo.
 */

import { trackPos, projectXZ, screenToWorld } from "./track-math.js";
import { renderTrack2D } from "./canvas-renderer.js";
import { renderSelectionInspector, renderTrackConfigInspector, renderSurfaceEditor } from "./inspector.js";
import { hitTestTrack, placeModelOnTrack, applyEntityDrag, removeSelectedEntity } from "./editor-actions.js";

const canvas = document.getElementById("mapCanvas");
const ctx = canvas.getContext("2d");
const trackSelect = document.getElementById("trackSelect");
const cornerSelect = document.getElementById("cornerSelect");
const modelSearch = document.getElementById("modelSearch");
const modelPalette = document.getElementById("modelPalette");
const catalogCount = document.getElementById("catalogCount");
const layerToggles = document.getElementById("layerToggles");
const inspectorTitle = document.getElementById("inspectorTitle");
const inspectorBody = document.getElementById("inspectorBody");
const btnDeleteSelected = document.getElementById("btnDeleteSelected");
const cursorCoords = document.getElementById("cursorCoords");
const zoomInfo = document.getElementById("zoomInfo");
const toastEl = document.getElementById("toast");

const view = { cx: 0, cz: 0, scale: 1, w: 800, h: 600 };
const layers = {
  road: true, runoffs: true, barriers: true, customWalls: true, pit: true,
  stands: true, buildings: true, caravans: true, props: true, signage: true,
  embankments: false, foliage: false, labels: true,
};
const LAYER_LABELS = [
  ["road", "Calzada"], ["runoffs", "Escapatorias"], ["barriers", "Barreras"], ["customWalls", "Muros Libres"],
  ["pit", "Boxes / Pit"], ["stands", "Gradas"], ["buildings", "Edificios OSM"], ["caravans", "Autocaravanas"],
  ["props", "Props Paddock"], ["signage", "Puentes / Señales"], ["embankments", "Taludes"], ["foliage", "Bosque"], ["labels", "Curvas T1.."],
];

let catData = { catalogs: {}, biomes: {}, branding: [] };
let trackId = "";
let trk = null;
let tool = "select";
let selected = null;
let activePlaceModel = null;
let undoStack = [];
let redoStack = [];
let dragState = null;
let spaceDown = false;
let toastTimer = null;
let draftWall = [];
let draftWallStyle = "painted_wall";
let surfaceSpan = { s0: 0, s1: 120, side: -1, pickingEnd: false };
let loadedMtime = "";

/**
 * Muestra una notificación temporal en pantalla.
 * @param {string} msg - Mensaje a mostrar.
 * @param {'info' | 'ok' | 'err'} [kind='info'] - Estilo visual.
 * @returns {void}
 */
function showToast(msg, kind = "info") {
  toastEl.textContent = msg;
  toastEl.className = `toast ${kind === "ok" ? "ok" : kind === "err" ? "err" : ""}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.add("hidden"), 4800);
}

/**
 * Guarda una instantánea del circuito actual en la pila de deshacer.
 * @returns {void}
 */
function pushUndo() {
  if (!trk) return;
  undoStack.push(JSON.stringify(trk));
  if (undoStack.length > 40) undoStack.shift();
  redoStack = [];
}

/**
 * Redimensiona el canvas adaptándolo a HiDPI y redibuja.
 * @returns {void}
 */
function resizeCanvas() {
  const rect = canvas.parentElement.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  view.w = rect.width;
  view.h = rect.height;
  canvas.width = Math.round(rect.width * dpr);
  canvas.height = Math.round(rect.height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  draw();
}

/**
 * Encuadra todo el circuito dentro de la vista 2D.
 * @returns {void}
 */
function fitToTrack() {
  if (!trk || !Array.isArray(trk.points) || !trk.points.length) return;
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of trk.points) {
    if (p[0] < minX) minX = p[0];
    if (p[0] > maxX) maxX = p[0];
    if (p[2] < minZ) minZ = p[2];
    if (p[2] > maxZ) maxZ = p[2];
  }
  view.cx = (minX + maxX) * 0.5;
  view.cz = (minZ + maxZ) * 0.5;
  const spanX = Math.max(50, maxX - minX + 140);
  const spanZ = Math.max(50, maxZ - minZ + 140);
  view.scale = Math.min(view.w / spanX, view.h / spanZ);
  zoomInfo.textContent = `Zoom: ${view.scale.toFixed(2)} px/m`;
  draw();
}

/**
 * Redibuja el canvas principal.
 * @returns {void}
 */
function draw() {
  renderTrack2D(ctx, view, trk, layers, selected, draftWall.length ? { draftWall } : null);
}

/**
 * Actualiza el panel derecho del inspector según la herramienta o selección activa.
 * @returns {void}
 */
function refreshInspector() {
  if (!trk) return;
  if (tool === "surface") {
    inspectorTitle.textContent = "Barreras / Escapatorias / Bosque";
    btnDeleteSelected.classList.add("hidden");
    renderSurfaceEditor(inspectorBody, trk, () => { draw(); showToast("Tramo actualizado", "ok"); }, surfaceSpan);
    return;
  }
  if (tool === "wall") {
    inspectorTitle.textContent = "Dibujar Muro Libre [W]";
    btnDeleteSelected.classList.add("hidden");
    inspectorBody.innerHTML = `<p class="muted">Clic punto a punto (${draftWall.length} nodos). <b>Enter</b> para terminar.</p>`;
    const selEl = document.createElement("select");
    for (const [val, lbl] of [["painted_wall", "Muro blanco FIA"], ["wall", "Muro hormigón gris"], ["armco", "Armco metálico"], ["tecpro", "TecPro rojo/amarillo"], ["catch_fence", "Muro + Valla FIA"]]) {
      const o = document.createElement("option");
      o.value = val; o.textContent = lbl;
      if (val === draftWallStyle) o.selected = true;
      selEl.appendChild(o);
    }
    selEl.addEventListener("change", () => { draftWallStyle = selEl.value; });
    const btnDone = document.createElement("button");
    btnDone.className = "btn-primary"; btnDone.textContent = "Terminar muro [Enter]";
    btnDone.addEventListener("click", finishDraftWall);
    const btnCancel = document.createElement("button");
    btnCancel.textContent = "Cancelar [Esc]";
    btnCancel.addEventListener("click", () => { draftWall = []; draw(); refreshInspector(); });
    inspectorBody.append(selEl, btnDone, btnCancel);
    return;
  }
  renderSelectionInspector(inspectorBody, inspectorTitle, btnDeleteSelected, trk, catData, selected, {
    onMutate: () => { draw(); },
    onInsertPitWp: (wpType, idx) => {
      pushUndo();
      const arr = wpType === "pitEntryWp" ? trk.pit.entryWaypoints : trk.pit.exitWaypoints;
      const a = arr[idx];
      const b = arr[Math.min(arr.length - 1, idx + 1)];
      const mid = [
        Number(((a[0] + b[0]) * 0.5).toFixed(2)),
        Number(((a[1] + b[1]) * 0.5).toFixed(2)),
        Number((((a[2] ?? 0) + (b[2] ?? 0)) * 0.5).toFixed(2)),
        a[3] ?? 4.5, a[4] ?? 4.5, a[5] ?? 0, a[6] ?? 1,
      ];
      arr.splice(idx + 1, 0, mid);
      selected = { type: wpType, index: idx + 1 };
      draw();
      refreshInspector();
    },
    onSelect: (s) => { selected = s; draw(); refreshInspector(); },
  });
}

/**
 * Construye la lista dinámica de TODOS los modelos disponibles en models/*\/manifest.json.
 * @returns {void}
 */
function renderModelPalette() {
  const q = (modelSearch.value || "").trim().toLowerCase();
  const cats = catData.catalogs || {};
  const groups = [
    { key: "stands", title: "Gradas", color: "#60a5fa", placeType: "stand" },
    { key: "paddock", title: "Props de Paddock y Edificios", color: "#a855f7", placeType: "paddockProp" },
    { key: "bridges", title: "Puentes y Pórticos", color: "#ec4899", placeType: "bridge" },
    { key: "signage", title: "Señalización y Comisarios", color: "#f59e0b", placeType: "signage" },
    { key: "fences", title: "Vallas de Seguridad", color: "#94a3b8", placeType: "fence" },
    { key: "pit-buildings", title: "Edificios de Boxes", color: "#818cf8", placeType: "pitBuilding" },
    { key: "lightning", title: "Iluminación", color: "#fde047", placeType: "lighting" },
    { key: "trees", title: "Árboles (Catálogo)", color: "#22c55e", placeType: "tree" },
    { key: "crowd", title: "Público / Mecánicos", color: "#38bdf8", placeType: "crowd" },
  ];
  const extras = [
    { id: "__caravan_park", name: "Parking de Autocaravanas", color: "#2dd4bf", placeType: "caravanPark" },
    { id: "__osm_building", name: "Edificio Arquitectónico (Caja 20x14m)", color: "#fb923c", placeType: "osmBuilding" },
  ];

  modelPalette.innerHTML = "";
  let total = 0;
  const addGroup = (title, items) => {
    const filtered = items.filter((it) => !q || `${it.name} ${it.id}`.toLowerCase().includes(q));
    if (!filtered.length) return;
    const h = document.createElement("div");
    h.className = "cat-title";
    h.textContent = title;
    modelPalette.appendChild(h);
    for (const it of filtered) {
      total++;
      const el = document.createElement("div");
      const isSel = activePlaceModel && activePlaceModel.id === it.id && activePlaceModel.placeType === it.placeType;
      el.className = `palette-item${isSel ? " selected" : ""}`;
      el.innerHTML = `<span class="swatch" style="background:${it.color}"></span><div class="item-meta"><div class="item-name">${it.name}</div><div class="item-id">${it.id}</div></div>`;
      el.addEventListener("click", () => {
        activePlaceModel = it;
        setTool("place");
        renderModelPalette();
        showToast(`Modelo activo: ${it.name}. Haz clic en el mapa para colocarlo.`);
      });
      modelPalette.appendChild(el);
    }
  };

  addGroup("Estructuras Especiales", extras);
  for (const g of groups) {
    const list = (cats[g.key] || []).map((m) => ({ id: m.id, name: m.name || m.id, color: g.color, placeType: g.placeType }));
    addGroup(g.title, list);
  }
  catalogCount.textContent = String(total);
}

/**
 * Cambia la herramienta activa ('select' | 'place' | 'surface').
 * @param {string} nextTool - Identificador de herramienta.
 * @returns {void}
 */
function setTool(nextTool) {
  tool = nextTool;
  document.querySelectorAll(".tool-btn").forEach((b) => b.classList.toggle("active", b.dataset.tool === tool));
  refreshInspector();
}

function placeActiveModelAt(wx, wz) {
  if (!trk || !activePlaceModel) {
    showToast("Selecciona primero un modelo en la Biblioteca de la izquierda.", "err");
    return;
  }
  pushUndo();
  const res = placeModelOnTrack(trk, activePlaceModel, wx, wz);
  if (res.selected) selected = res.selected;
  if (res.toast) showToast(res.toast, "ok");
  draw();
  refreshInspector();
}

/**
 * Elimina el objeto seleccionado actualmente del circuito.
 * @returns {void}
 */
function deleteSelected() {
  if (!trk || !selected) return;
  pushUndo();
  removeSelectedEntity(trk, selected);
  selected = null;
  draw();
  refreshInspector();
}

/**
 * Carga un circuito por su ID desde el servidor local.
 * @param {string} id - ID del circuito.
 * @returns {Promise<void>}
 */
async function loadTrack(id) {
  const res = await fetch(`/api/track?id=${encodeURIComponent(id)}`);
  if (!res.ok) { showToast(`Error cargando ${id}`, "err"); return; }
  loadedMtime = res.headers.get("X-Track-Mtime") || "";
  trk = await res.json();
  trackId = id; selected = null; undoStack = []; redoStack = [];
  cornerSelect.innerHTML = '<option value="">Ir a curva...</option>';
  for (const c of trk.corners || []) {
    const opt = document.createElement("option");
    opt.value = String(c.sApex ?? c.s0);
    opt.textContent = `${c.name} (s=${c.sApex ?? c.s0}m)`;
    cornerSelect.appendChild(opt);
  }
  fitToTrack();
  refreshInspector();
  showToast(`Cargado ${trk.name || id}`, "ok");
}

function finishDraftWall() {
  if (!trk || draftWall.length < 2) {
    draftWall = [];
    draw();
    return;
  }
  pushUndo();
  trk.customWalls = trk.customWalls || [];
  trk.customWalls.push({
    style: draftWallStyle,
    height: draftWallStyle === "armco" ? 0.88 : 1.12,
    halfThick: draftWallStyle === "tecpro" ? 0.42 : draftWallStyle === "armco" ? 0.06 : 0.22,
    points: draftWall.slice(),
  });
  draftWall = [];
  selected = { type: "customWallWp", index: trk.customWalls.length - 1, vertexIndex: 0 };
  setTool("select");
  draw();
  showToast("Muro libre añadido. Puedes arrastrar sus nodos o cambiar su tipo/altura.", "ok");
}

// Eventos de ratón sobre el canvas
canvas.addEventListener("mousedown", (e) => {
  const rect = canvas.getBoundingClientRect();
  const sx = e.clientX - rect.left;
  const sy = e.clientY - rect.top;
  if (e.button === 1 || e.button === 2 || spaceDown) {
    dragState = { mode: "pan", sx, sy, cx0: view.cx, cz0: view.cz };
    return;
  }
  const [wx, wz] = screenToWorld(view, sx, sy);
  if (tool === "wall" && trk) {
    const pr = projectXZ(trk, wx, wz);
    draftWall.push([Number(wx.toFixed(2)), Number(wz.toFixed(2)), Number(pr.y.toFixed(2))]);
    draw();
    refreshInspector();
    return;
  }
  if (tool === "surface" && trk) {
    const pr = projectXZ(trk, wx, wz);
    if (!surfaceSpan.pickingEnd) {
      surfaceSpan = { s0: Math.round(pr.s), s1: Math.round(pr.s + 60), side: pr.side, pickingEnd: true };
      showToast(`Inicio fijado en s=${surfaceSpan.s0} m (${pr.side < 0 ? "izq" : "der"}). Haz clic en el final del tramo.`);
    } else {
      surfaceSpan.s1 = Math.round(pr.s);
      surfaceSpan.pickingEnd = false;
      showToast(`Tramo seleccionado: s=${Math.min(surfaceSpan.s0, surfaceSpan.s1)}..${Math.max(surfaceSpan.s0, surfaceSpan.s1)} m`, "ok");
    }
    refreshInspector();
    return;
  }
  if (tool === "place") {
    placeActiveModelAt(wx, wz);
    return;
  }
  const hit = hitTestTrack(trk, view, layers, sx, sy);
  selected = hit;
  refreshInspector();
  draw();
  if (hit) {
    pushUndo();
    dragState = { mode: "move", hit, startWx: wx, startWz: wz };
  }
});

canvas.addEventListener("mousemove", (e) => {
  const rect = canvas.getBoundingClientRect();
  const sx = e.clientX - rect.left;
  const sy = e.clientY - rect.top;
  const [wx, wz] = screenToWorld(view, sx, sy);
  if (trk) {
    const pr = projectXZ(trk, wx, wz);
    cursorCoords.textContent = `X: ${wx.toFixed(1)} · Z: ${wz.toFixed(1)} · s: ${pr.s.toFixed(1)} m · d: ${pr.d.toFixed(1)} m`;
  }
  if (!dragState) return;
  if (dragState.mode === "pan") {
    view.cx = dragState.cx0 - (sx - dragState.sx) / view.scale;
    view.cz = dragState.cz0 - (sy - dragState.sy) / view.scale;
    draw();
    return;
  }
  if (dragState.mode === "move" && trk) {
    applyEntityDrag(trk, dragState, wx, wz);
    draw();
  }
});

window.addEventListener("mouseup", () => {
  if (dragState && dragState.mode === "move") refreshInspector();
  dragState = null;
});
canvas.addEventListener("contextmenu", (e) => e.preventDefault());
canvas.addEventListener("wheel", (e) => {
  e.preventDefault();
  const rect = canvas.getBoundingClientRect();
  const sx = e.clientX - rect.left;
  const sy = e.clientY - rect.top;
  const [wx0, wz0] = screenToWorld(view, sx, sy);
  const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
  view.scale = Math.max(0.08, Math.min(25, view.scale * factor));
  const [wx1, wz1] = screenToWorld(view, sx, sy);
  view.cx += wx0 - wx1;
  view.cz += wz0 - wz1;
  zoomInfo.textContent = `Zoom: ${view.scale.toFixed(2)} px/m`;
  draw();
}, { passive: false });

// Controles de barra superior y atajos
document.querySelectorAll(".tool-btn").forEach((b) => b.addEventListener("click", () => setTool(b.dataset.tool)));
btnDeleteSelected.addEventListener("click", deleteSelected);
document.getElementById("btnFit").addEventListener("click", fitToTrack);
document.getElementById("btnTrackCfg").addEventListener("click", () => {
  selected = null;
  inspectorTitle.textContent = "Configuración Global";
  btnDeleteSelected.classList.add("hidden");
  renderTrackConfigInspector(inspectorBody, trk, catData, draw);
});
document.getElementById("btnUndo").addEventListener("click", () => {
  if (!undoStack.length) return;
  redoStack.push(JSON.stringify(trk));
  trk = JSON.parse(undoStack.pop());
  draw(); refreshInspector();
});
document.getElementById("btnRedo").addEventListener("click", () => {
  if (!redoStack.length) return;
  undoStack.push(JSON.stringify(trk));
  trk = JSON.parse(redoStack.pop());
  draw(); refreshInspector();
});
async function saveTrack(force = false) {
  if (!trk || !trackId) return;
  const q = `id=${encodeURIComponent(trackId)}${force ? "&force=1" : ""}`;
  const res = await fetch(`/api/track?${q}`, { method: "POST", headers: { "X-Track-Base-Mtime": loadedMtime }, body: JSON.stringify(trk) });
  const data = await res.json();
  if (res.status === 409 && data.conflict) {
    if (confirm("El circuito cambió en disco desde que abriste el editor.\nAceptar = sobrescribir · Cancelar = recargar versión nueva.")) return saveTrack(true);
    return loadTrack(trackId);
  }
  if (data.ok) { loadedMtime = String(data.mtime || ""); showToast(`Guardado (${data.overrides || data.saved}, caché ${data.cacheVer || "OK"}).`, "ok"); }
  else showToast(`Error al guardar: ${data.error}`, "err");
}
document.getElementById("btnSave").addEventListener("click", () => saveTrack(false));
document.getElementById("btnValidate").addEventListener("click", async () => {
  await saveTrack();
  const res = await fetch(`/api/validate?id=${encodeURIComponent(trackId)}`, { method: "POST" });
  const data = await res.json();
  showToast(data.output || (data.ok ? "Validación OK" : "Error de validación"), data.ok ? "ok" : "err");
});
trackSelect.addEventListener("change", () => loadTrack(trackSelect.value));
cornerSelect.addEventListener("change", () => {
  if (!cornerSelect.value || !trk) return;
  const p = trackPos(trk, Number(cornerSelect.value), 0);
  view.cx = p.x; view.cz = p.z; view.scale = 3.2;
  zoomInfo.textContent = `Zoom: ${view.scale.toFixed(2)} px/m`;
  draw();
});
modelSearch.addEventListener("input", renderModelPalette);
window.addEventListener("keydown", (e) => {
  if (e.code === "Space") spaceDown = true;
  if (["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement?.tagName)) return;
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") { e.preventDefault(); saveTrack(); }
  else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") { e.preventDefault(); document.getElementById(e.shiftKey ? "btnRedo" : "btnUndo").click(); }
  else if (e.key.toLowerCase() === "v") setTool("select");
  else if (e.key.toLowerCase() === "p") setTool("place");
  else if (e.key.toLowerCase() === "w") setTool("wall");
  else if (e.key.toLowerCase() === "b") setTool("surface");
  else if (e.key === "Enter" && tool === "wall") finishDraftWall();
  else if (e.key === "Escape" && tool === "wall") { draftWall = []; draw(); refreshInspector(); }
  else if (e.key.toLowerCase() === "f") fitToTrack();
  else if (e.key === "Backspace" || e.key === "Delete") deleteSelected();
});
window.addEventListener("keyup", (e) => { if (e.code === "Space") spaceDown = false; });
window.addEventListener("resize", resizeCanvas);

// Inicialización
(async function init() {
  for (const [k, label] of LAYER_LABELS) {
    const row = document.createElement("label");
    row.className = "layer-row";
    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.checked = layers[k];
    cb.addEventListener("change", () => { layers[k] = cb.checked; draw(); });
    row.append(cb, document.createTextNode(label));
    layerToggles.appendChild(row);
  }
  const res = await fetch("/api/catalogs");
  catData = await res.json();
  renderModelPalette();
  const tracks = catData.catalogs?.tracks || [];
  trackSelect.innerHTML = "";
  for (const t of tracks) {
    const opt = document.createElement("option");
    opt.value = t.id; opt.textContent = t.name || t.id;
    trackSelect.appendChild(opt);
  }
  resizeCanvas();
  const preferred = tracks.find((t) => t.id === "spa_ardennes_basic") || tracks[0];
  if (preferred) { trackSelect.value = preferred.id; await loadTrack(preferred.id); }
})();
