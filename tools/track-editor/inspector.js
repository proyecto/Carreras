"use strict";
/**
 * tools/track-editor/inspector.js
 * Panel derecho de inspección y edición de propiedades para cada entidad del circuito.
 * Responsabilidad Única (SRP):
 * - Renderizar formularios interactivos para waypoints de entrada/salida de boxes, gradas,
 *   edificio de boxes, edificios OSM, props de paddock, parkings de autocaravanas, puentes,
 *   comisarios, vallas, tramos de barrera/escapatoria y modelos globales del circuito.
 */

import { buildElevationProfileWidget } from "./elevation-profile.js";

/**
 * Crea un campo numérico o de texto con enlace reactivo.
 * @param {string} label - Etiqueta visible.
 * @param {string | number} value - Valor inicial.
 * @param {string} type - Tipo HTML ('number' | 'text').
 * @param {function(string): void} onChange - Callback al cambiar.
 * @param {{ step?: string, full?: boolean }} [opts] - Opciones adicionales.
 * @returns {HTMLDivElement}
 */
function makeInputField(label, value, type, onChange, opts = {}) {
  const wrap = document.createElement("div");
  wrap.className = opts.full ? "field full" : "field";
  const lbl = document.createElement("label");
  lbl.textContent = label;
  const inp = document.createElement("input");
  inp.type = type;
  inp.value = value ?? "";
  if (opts.step) inp.step = opts.step;
  inp.addEventListener("change", () => onChange(inp.value));
  wrap.append(lbl, inp);
  return wrap;
}

/**
 * Crea un selector desplegable enlazado a una lista de opciones.
 * @param {string} label - Etiqueta visible.
 * @param {string} value - Valor seleccionado.
 * @param {Array<{ value: string, label: string }>} options - Opciones disponibles.
 * @param {function(string): void} onChange - Callback al cambiar.
 * @param {boolean} [full=true] - Ocupa todo el ancho de la rejilla.
 * @returns {HTMLDivElement}
 */
function makeSelectField(label, value, options, onChange, full = true) {
  const wrap = document.createElement("div");
  wrap.className = full ? "field full" : "field";
  const lbl = document.createElement("label");
  lbl.textContent = label;
  const sel = document.createElement("select");
  for (const o of options) {
    const opt = document.createElement("option");
    opt.value = o.value;
    opt.textContent = o.label;
    if (String(o.value) === String(value)) opt.selected = true;
    sel.appendChild(opt);
  }
  sel.addEventListener("change", () => onChange(sel.value));
  wrap.append(lbl, sel);
  return wrap;
}

/**
 * Crea una casilla de verificación reactiva.
 * @param {string} label - Etiqueta visible.
 * @param {boolean} checked - Estado inicial.
 * @param {function(boolean): void} onChange - Callback al cambiar.
 * @returns {HTMLLabelElement}
 */
function makeCheckbox(label, checked, onChange) {
  const row = document.createElement("label");
  row.className = "check-row";
  const cb = document.createElement("input");
  cb.type = "checkbox";
  cb.checked = !!checked;
  cb.addEventListener("change", () => onChange(cb.checked));
  row.append(cb, document.createTextNode(label));
  return row;
}

/**
 * Renderiza el editor de tramo de barreras, escapatorias y pianos (herramienta [B]).
 * @param {HTMLElement} body - Contenedor DOM.
 * @param {object} trk - Circuito JSON.
 * @param {function(): void} onMutate - Callback tras modificar.
 * @returns {void}
 */
export function renderSurfaceEditor(body, trk, onMutate, initSpan = null) {
  body.innerHTML = "";
  const state = {
    s0: initSpan?.s0 ?? 0,
    s1: initSpan?.s1 ?? 120,
    side: initSpan?.side ?? -1,
    barDist: "",
    barrierStyle: "",
    runoffStyle: "",
    kerb: "",
    foliage: "",
  };
  const hint = document.createElement("p");
  hint.className = "muted";
  hint.textContent = "Haz clic en el mapa para fijar s0, s1 y lado automáticamente, o escríbelos abajo.";
  const grid = document.createElement("div");
  grid.className = "field-grid";
  grid.append(
    makeInputField("s0 (m)", state.s0, "number", (v) => { state.s0 = Number(v); }),
    makeInputField("s1 (m)", state.s1, "number", (v) => { state.s1 = Number(v); }),
    makeSelectField("Lado", String(state.side), [{ value: "-1", label: "Izquierda (-1)" }, { value: "1", label: "Derecha (+1)" }], (v) => { state.side = Number(v); }),
    makeInputField("Distancia muro barL/R (m)", "", "number", (v) => { state.barDist = v; }, { step: "0.5", full: true }),
    makeSelectField("Estilo de barrera", "", [
      { value: "", label: "(Sin cambios)" },
      { value: "armco", label: "Guardarraíl Armco" },
      { value: "painted_wall", label: "Muro hormigón blanco" },
      { value: "wall", label: "Muro hormigón gris" },
      { value: "tecpro", label: "Barrera TecPro roja/amarilla" },
      { value: "none", label: "Sin barrera (abierto)" },
    ], (v) => { state.barrierStyle = v; }),
    makeSelectField("Estilo de escapatoria", "", [
      { value: "", label: "(Sin cambios)" },
      { value: "grass", label: "Césped" },
      { value: "gravel", label: "Grava FIA" },
      { value: "asphalt", label: "Asfalto limpio" },
      { value: "asphalt_striped", label: "Asfalto rayado rojo/amarillo" },
    ], (v) => { state.runoffStyle = v; }),
    makeSelectField("Piano (kerb)", "", [
      { value: "", label: "(Sin cambios)" },
      { value: "0", label: "Sin piano (0)" },
      { value: "1", label: "Piano FIA estándar (1)" },
      { value: "2", label: "Piano + apéndice turquesa (2)" },
      { value: "3", label: "Piano + sausage kerb 3D (3)" },
    ], (v) => { state.kerb = v; }),
    makeInputField("Densidad bosque (0.0 .. 1.0)", "", "number", (v) => { state.foliage = v; }, { step: "0.1", full: true }),
  );
  const btn = document.createElement("button");
  btn.className = "btn-primary";
  btn.textContent = "Aplicar al tramo [s0..s1]";
  btn.addEventListener("click", () => {
    const ds = trk.ds || 4;
    const n = trk.points.length;
    const i0 = Math.max(0, Math.round(Math.min(state.s0, state.s1) / ds));
    const i1 = Math.min(n - 1, Math.round(Math.max(state.s0, state.s1) / ds));
    const barArr = state.side < 0 ? trk.barL : trk.barR;
    const bStArr = state.side < 0 ? trk.barrierStyleL : trk.barrierStyleR;
    const rStArr = state.side < 0 ? trk.runoffStyleL : trk.runoffStyleR;
    const kArr = state.side < 0 ? trk.kerbL : trk.kerbR;
    const fArr = state.side < 0 ? trk.foliageDensityL : trk.foliageDensityR;
    for (let i = i0; i <= i1; i++) {
      if (state.barDist !== "" && Array.isArray(barArr)) barArr[i] = Number(state.barDist);
      if (state.barrierStyle && Array.isArray(bStArr)) bStArr[i] = state.barrierStyle;
      if (state.runoffStyle && Array.isArray(rStArr)) rStArr[i] = state.runoffStyle;
      if (state.kerb !== "" && Array.isArray(kArr)) kArr[i] = Number(state.kerb);
      if (state.foliage !== "" && Array.isArray(fArr)) fArr[i] = Math.max(0, Math.min(1, Number(state.foliage)));
    }
    onMutate();
  });
  body.append(hint, grid, btn);
}

/**
 * Renderiza los ajustes globales de modelos del circuito (árboles, farolas, público, boxes).
 * @param {HTMLElement} body - Contenedor DOM.
 * @param {object} trk - Circuito JSON.
 * @param {object} catData - Catálogos dinámicos desde /api/catalogs.
 * @param {function(): void} onMutate - Callback tras modificar.
 * @returns {void}
 */
export function renderTrackConfigInspector(body, trk, catData, onMutate) {
  body.innerHTML = "";
  const cats = catData.catalogs || {};
  const toOpts = (arr, allowNone = true) => [
    ...(allowNone ? [{ value: "", label: "(Ninguno)" }] : []),
    ...(arr || []).map((m) => ({ value: m.id, label: m.name || m.id })),
  ];
  const grid = document.createElement("div");
  grid.className = "field-grid";
  grid.append(
    makeInputField("Nombre", trk.name || "", "text", (v) => { trk.name = v; onMutate(); }, { full: true }),
    makeSelectField("Modelo de Boxes", trk.pitBuildingModel || "", toOpts(cats["pit-buildings"]), (v) => { trk.pitBuildingModel = v || null; onMutate(); }),
    makeSelectField("Modelo Grada Default", trk.standModel || "", toOpts(cats.stands), (v) => { trk.standModel = v || null; onMutate(); }),
    makeSelectField("Farolas Nocturnas", trk.streetLightModel || "", toOpts(cats.lightning), (v) => { trk.streetLightModel = v || null; onMutate(); }),
  );
  body.append(grid);

  const treeTitle = document.createElement("div");
  treeTitle.className = "cat-title";
  treeTitle.textContent = "Especies de Árboles Activas";
  body.append(treeTitle);
  trk.treeModels = Array.isArray(trk.treeModels) ? trk.treeModels : [];
  for (const m of cats.trees || []) {
    body.append(makeCheckbox(m.name || m.id, trk.treeModels.includes(m.id), (on) => {
      if (on && !trk.treeModels.includes(m.id)) trk.treeModels.push(m.id);
      if (!on) trk.treeModels = trk.treeModels.filter((x) => x !== m.id);
      onMutate();
    }));
  }
}

/**
 * Renderiza el inspector de propiedades para la entidad actualmente seleccionada.
 * @param {HTMLElement} body - Contenedor DOM del inspector.
 * @param {HTMLElement} titleEl - Elemento de título.
 * @param {HTMLElement} delBtn - Botón eliminar.
 * @param {object} trk - Circuito JSON.
 * @param {object} catData - Catálogos dinámicos.
 * @param {object | null} sel - Selección actual.
 * @param {{ onMutate: Function, onInsertPitWp: Function, onSelect: Function }} actions - Callbacks.
 * @returns {void}
 */
export function renderSelectionInspector(body, titleEl, delBtn, trk, catData, sel, actions) {
  body.innerHTML = "";
  const cats = catData.catalogs || {};
  const { onMutate, onInsertPitWp } = actions;

  if (!sel) {
    titleEl.textContent = "Inspector";
    delBtn.classList.add("hidden");
    body.innerHTML = '<p class="muted">Selecciona cualquier nodo de entrada/salida de boxes, grada, edificio OSM, prop, parking, puente o comisario para editarlo.</p>';
    return;
  }

  const canDelete = !["pitBuilding", "bollard"].includes(sel.type);
  delBtn.classList.toggle("hidden", !canDelete);
  const grid = document.createElement("div");
  grid.className = "field-grid";

  if (sel.type === "pitEntryWp" || sel.type === "pitExitWp") {
    const arr = sel.type === "pitEntryWp" ? trk.pit.entryWaypoints : trk.pit.exitWaypoints;
    const wp = arr[sel.index];
    titleEl.textContent = `${sel.type === "pitEntryWp" ? "Entrada Boxes" : "Salida Boxes"} #${sel.index}`;
    grid.append(
      makeInputField("X (m)", wp[0], "number", (v) => { wp[0] = Number(v); onMutate(); }, { step: "0.2" }),
      makeInputField("Z (m)", wp[1], "number", (v) => { wp[1] = Number(v); onMutate(); }, { step: "0.2" }),
      makeInputField("Elevación Y (m)", wp[2] ?? 0, "number", (v) => { wp[2] = Number(v); onMutate(); }, { step: "0.1" }),
      makeInputField("Ancho interior (m)", wp[3] ?? 4.5, "number", (v) => { wp[3] = Number(v); onMutate(); }, { step: "0.2" }),
      makeInputField("Ancho exterior (m)", wp[4] ?? 4.5, "number", (v) => { wp[4] = Number(v); onMutate(); }, { step: "0.2" }),
    );
    const elevWidget = buildElevationProfileWidget(
      trk, arr, sel.index,
      (nextIdx) => actions.onSelect({ type: sel.type, index: nextIdx }),
      () => { onMutate(); actions.onSelect(sel); },
      { isPitCorridor: true },
    );
    const btnRow = document.createElement("div");
    btnRow.className = "btn-row";
    const addAfter = document.createElement("button");
    addAfter.textContent = "+ Insertar nodo después";
    addAfter.addEventListener("click", () => onInsertPitWp(sel.type, sel.index));
    btnRow.append(addAfter);
    body.append(
      grid,
      makeCheckbox("Muro interior (lado pista)", !!wp[5], (c) => { wp[5] = c ? 1 : 0; onMutate(); }),
      makeCheckbox("Muro exterior (lado paddock)", wp[6] !== 0, (c) => { wp[6] = c ? 1 : 0; onMutate(); }),
      btnRow,
      elevWidget,
    );
    return;
  }

  if (sel.type === "customWallWp" || sel.type === "customWall") {
    const cw = trk.customWalls[sel.index];
    const vi = sel.vertexIndex ?? 0;
    const wp = cw.points[vi];
    titleEl.textContent = `Muro Libre #${sel.index + 1} (nodo ${vi})`;
    grid.append(
      makeSelectField("Tipo de muro", cw.style || "painted_wall", [
        { value: "painted_wall", label: "Muro hormigón blanco FIA" },
        { value: "wall", label: "Muro hormigón gris" },
        { value: "armco", label: "Guardarraíl Armco metálico" },
        { value: "tecpro", label: "Barrera TecPro roja/amarilla" },
        { value: "catch_fence", label: "Muro + Valla FIA metálica" },
      ], (v) => { cw.style = v; onMutate(); }),
      makeInputField("Altura (m)", cw.height ?? 1.12, "number", (v) => { cw.height = Number(v); onMutate(); }, { step: "0.1" }),
      makeInputField("Semigrosor (m)", cw.halfThick ?? 0.22, "number", (v) => { cw.halfThick = Number(v); onMutate(); }, { step: "0.05" }),
      makeInputField("Nodo X (m)", wp[0], "number", (v) => { wp[0] = Number(v); onMutate(); }, { step: "0.2" }),
      makeInputField("Nodo Z (m)", wp[1], "number", (v) => { wp[1] = Number(v); onMutate(); }, { step: "0.2" }),
      makeInputField("Nodo Y (m)", wp[2] ?? 0, "number", (v) => { wp[2] = Number(v); onMutate(); }, { step: "0.1" }),
    );
    const addBtn = document.createElement("button");
    addBtn.textContent = "+ Insertar vértice";
    addBtn.addEventListener("click", () => {
      const a = cw.points[vi];
      const b = cw.points[Math.min(cw.points.length - 1, vi + 1)];
      cw.points.splice(vi + 1, 0, [Number(((a[0] + b[0]) * 0.5).toFixed(2)), Number(((a[1] + b[1]) * 0.5).toFixed(2)), a[2] ?? b[2] ?? 0]);
      onMutate();
      actions.onSelect({ type: "customWallWp", index: sel.index, vertexIndex: vi + 1 });
    });
    const elevWidget = buildElevationProfileWidget(
      trk, cw.points, vi,
      (nextIdx) => actions.onSelect({ type: "customWallWp", index: sel.index, vertexIndex: nextIdx }),
      () => { onMutate(); actions.onSelect(sel); },
    );
    body.append(grid, addBtn, elevWidget);
    return;
  }

  if (sel.type === "embankment") {
    const emb = trk.embankments[sel.index];
    titleEl.textContent = `Talud / Ladera #${sel.index + 1}`;
    grid.append(
      makeInputField("s0 (m)", emb.s0, "number", (v) => { emb.s0 = Number(v); onMutate(); }),
      makeInputField("s1 (m)", emb.s1, "number", (v) => { emb.s1 = Number(v); onMutate(); }),
      makeInputField("Altura (m)", emb.height ?? 4.5, "number", (v) => { emb.height = Number(v); onMutate(); }, { step: "0.5" }),
      makeInputField("dStart (m)", emb.dStart ?? 16, "number", (v) => { emb.dStart = Number(v); onMutate(); }),
      makeInputField("dPeak (m)", emb.dPeak ?? 34, "number", (v) => { emb.dPeak = Number(v); onMutate(); }),
      makeInputField("dEnd (m)", emb.dEnd ?? 68, "number", (v) => { emb.dEnd = Number(v); onMutate(); }),
      makeSelectField("Lado", String(emb.side ?? -1), [{ value: "-1", label: "Izquierda (-1)" }, { value: "1", label: "Derecha (+1)" }], (v) => { emb.side = Number(v); onMutate(); }),
    );
    body.append(grid);
    return;
  }

  if (sel.type === "stand") {
    const st = trk.stands[sel.index];
    titleEl.textContent = `Grada: ${st.name || "#" + sel.index}`;
    const opts = (cats.stands || []).map((m) => ({ value: m.id, label: m.name || m.id }));
    grid.append(
      makeInputField("Nombre", st.name || "", "text", (v) => { st.name = v; onMutate(); }, { full: true }),
      makeSelectField("Modelo", st.model || trk.standModel || "", opts, (v) => { st.model = v; onMutate(); }),
      makeInputField("s0 (m)", st.s0, "number", (v) => { st.s0 = Number(v); onMutate(); }),
      makeInputField("s1 (m)", st.s1, "number", (v) => { st.s1 = Number(v); onMutate(); }),
      makeInputField("d0 (m)", st.d0, "number", (v) => { st.d0 = Number(v); onMutate(); }, { step: "0.5" }),
      makeInputField("d1 (m)", st.d1 ?? st.d0 + 18, "number", (v) => { st.d1 = Number(v); onMutate(); }, { step: "0.5" }),
      makeInputField("Filas", st.rows ?? 16, "number", (v) => { st.rows = Number(v); onMutate(); }),
      makeInputField("Yaw (rad)", st.yawOffset ?? 0, "number", (v) => { st.yawOffset = Number(v); onMutate(); }, { step: "0.02" }),
      makeSelectField("Lado", String(st.side ?? -1), [{ value: "-1", label: "Izquierda (-1)" }, { value: "1", label: "Derecha (+1)" }], (v) => { st.side = Number(v); onMutate(); }),
    );
    body.append(grid);
    return;
  }

  if (sel.type === "osmBuilding" || sel.type === "osmBuildingVertex") {
    const b = trk.osmBuildings[sel.index];
    titleEl.textContent = `Edificio OSM: ${b.name || "#" + sel.index}`;
    grid.append(
      makeInputField("Nombre", b.name || "", "text", (v) => { b.name = v; onMutate(); }, { full: true }),
      makeSelectField("Estilo fachada", b.style || "concrete_office", [
        { value: "modern_glass", label: "Muro cortina acristalado" },
        { value: "industrial_hall", label: "Nave industrial / Karting" },
        { value: "concrete_office", label: "Hormigón arquitectónico" },
        { value: "brick_villa", label: "Piedra/ladrillo belga (Ardenas)" },
      ], (v) => { b.style = v; onMutate(); }),
      makeSelectField("Cubierta", b.roofShape || "flat", [
        { value: "flat", label: "Plana con peto" },
        { value: "gabled", label: "A dos aguas (pizarra)" },
      ], (v) => { b.roofShape = v; onMutate(); }),
      makeInputField("Altura (m)", b.height ?? 7.5, "number", (v) => { b.height = Number(v); onMutate(); }, { step: "0.5", full: true }),
    );
    body.append(grid);
    return;
  }

  if (sel.type === "paddockProp") {
    const pr = trk.paddockProps[sel.index];
    titleEl.textContent = `Prop: ${pr.name || pr.model}`;
    const opts = (cats.paddock || []).map((m) => ({ value: m.id, label: m.name || m.id }));
    grid.append(
      makeInputField("Nombre", pr.name || "", "text", (v) => { pr.name = v; onMutate(); }, { full: true }),
      makeSelectField("Modelo", pr.model || "", opts, (v) => { pr.model = v; onMutate(); }),
      makeInputField("s (m)", pr.s, "number", (v) => { pr.s = Number(v); onMutate(); }),
      makeInputField("d (m)", pr.d ?? 30, "number", (v) => { pr.d = Number(v); onMutate(); }, { step: "0.5" }),
      makeSelectField("Lado", String(pr.side ?? 1), [{ value: "-1", label: "Izquierda (-1)" }, { value: "1", label: "Derecha (+1)" }], (v) => { pr.side = Number(v); onMutate(); }),
      makeInputField("Garajes (bayCount)", pr.bayCount ?? "", "number", (v) => { if (v) pr.bayCount = Number(v); else delete pr.bayCount; onMutate(); }),
    );
    body.append(grid);
    return;
  }

  if (sel.type === "caravanPark") {
    const parks = Array.isArray(trk.caravanParks) && trk.caravanParks.length ? trk.caravanParks : [trk.caravanPark];
    const cp = parks[sel.index];
    titleEl.textContent = `Parking Autocaravanas #${sel.index + 1}`;
    grid.append(
      makeInputField("s0 (m)", cp.s0, "number", (v) => { cp.s0 = Number(v); onMutate(); }),
      makeInputField("s1 (m)", cp.s1, "number", (v) => { cp.s1 = Number(v); onMutate(); }),
      makeInputField("d0 (m)", cp.d0 ?? 16, "number", (v) => { cp.d0 = Number(v); onMutate(); }),
      makeInputField("Filas", cp.rows ?? 2, "number", (v) => { cp.rows = Number(v); onMutate(); }),
      makeInputField("Plazas/fila", cp.countPerRow ?? 20, "number", (v) => { cp.countPerRow = Number(v); onMutate(); }),
      makeInputField("Tiendas", cp.tents ?? 0, "number", (v) => { cp.tents = Number(v); onMutate(); }),
      makeSelectField("Lado", String(cp.side ?? -1), [{ value: "-1", label: "Izquierda (-1)" }, { value: "1", label: "Derecha (+1)" }], (v) => { cp.side = Number(v); onMutate(); }),
    );
    body.append(grid, makeCheckbox("Aparcar en batería (perpendicular)", !!cp.perpendicular, (c) => { cp.perpendicular = c; onMutate(); }));
    return;
  }

  if (sel.type === "pitBuilding") {
    const p = trk.pit;
    titleEl.textContent = "Edificio de Boxes Principal";
    grid.append(
      makeInputField("bldS0 (m)", p.bldS0, "number", (v) => { p.bldS0 = Number(v); onMutate(); }),
      makeInputField("bldS1 (m)", p.bldS1, "number", (v) => { p.bldS1 = Number(v); onMutate(); }),
      makeInputField("bldD0 (m)", p.bldD0, "number", (v) => { p.bldD0 = Number(v); onMutate(); }),
      makeInputField("bldD1 (m)", p.bldD1, "number", (v) => { p.bldD1 = Number(v); onMutate(); }),
      makeInputField("Garajes (nBays)", p.nBays ?? 26, "number", (v) => { p.nBays = Number(v); onMutate(); }),
      makeInputField("Cajones (boxCount)", p.boxCount ?? 20, "number", (v) => { p.boxCount = Number(v); onMutate(); }),
    );
    body.append(grid);
    return;
  }

  if (sel.type === "bridge" || sel.type === "marshal" || sel.type === "billboard") {
    const map = { bridge: trk.bridges, marshal: trk.marshalPosts, billboard: trk.billboards };
    const item = map[sel.type][sel.index];
    titleEl.textContent = `${sel.type} #${sel.index + 1}`;
    grid.append(
      makeInputField("s (m)", item.s, "number", (v) => { item.s = Number(v); onMutate(); }),
      ...(sel.type !== "bridge"
        ? [makeSelectField("Lado", String(item.side ?? -1), [{ value: "-1", label: "Izquierda (-1)" }, { value: "1", label: "Derecha (+1)" }], (v) => { item.side = Number(v); onMutate(); }, false)]
        : []),
    );
    body.append(grid);
  }
}
