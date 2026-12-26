"use strict";
/**
 * tools/track-editor/editor-actions.js
 * Operaciones de hit-testing 2D, colocación de modelos del catálogo y borrado de entidades.
 * Responsabilidad Única (SRP):
 * - Detectar qué elemento del circuito está bajo el cursor en el canvas.
 * - Instanciar cualquier modelo del catálogo dinámico en (wx, wz) proyectado al trazado.
 * - Aplicar desplazamientos durante el arrastre y eliminar entidades seleccionadas.
 */

import { trackPos, projectXZ, worldToScreen, screenToWorld, standRectWorld, pointInPoly } from "./track-math.js";

/**
 * Detecta qué objeto del circuito está bajo las coordenadas de pantalla (sx, sy).
 * @param {object} trk - Circuito JSON.
 * @param {object} view - Vista de cámara 2D.
 * @param {Record<string, boolean>} layers - Capas visibles.
 * @param {number} sx - X en pantalla.
 * @param {number} sy - Y en pantalla.
 * @returns {object | null} Descriptor de selección o null.
 */
export function hitTestTrack(trk, view, layers, sx, sy) {
  if (!trk) return null;
  const [wx, wz] = screenToWorld(view, sx, sy);
  const hitPx = 9;

  if (layers.pit && trk.pit) {
    for (const [arr, type] of [
      [trk.pit.entryWaypoints, "pitEntryWp"],
      [trk.pit.exitWaypoints, "pitExitWp"],
    ]) {
      if (!Array.isArray(arr)) continue;
      for (let i = 0; i < arr.length; i++) {
        const [px, py] = worldToScreen(view, arr[i][0], arr[i][1]);
        if (Math.hypot(px - sx, py - sy) <= hitPx) return { type, index: i };
      }
    }
    if (Array.isArray(trk.pit.bollardPos)) {
      const [bx, by] = worldToScreen(view, trk.pit.bollardPos[0], trk.pit.bollardPos[1]);
      if (Math.hypot(bx - sx, by - sy) <= hitPx) return { type: "bollard" };
    }
  }

  if (layers.customWalls && Array.isArray(trk.customWalls)) {
    for (let i = 0; i < trk.customWalls.length; i++) {
      const pts = trk.customWalls[i].points || [];
      for (let k = 0; k < pts.length; k++) {
        const [px, py] = worldToScreen(view, pts[k][0], pts[k][1]);
        if (Math.hypot(px - sx, py - sy) <= hitPx) return { type: "customWallWp", index: i, vertexIndex: k };
      }
    }
  }

  if (layers.buildings && Array.isArray(trk.osmBuildings)) {
    for (let i = 0; i < trk.osmBuildings.length; i++) {
      const fp = trk.osmBuildings[i].footprint || [];
      for (let k = 0; k < fp.length; k++) {
        const [px, py] = worldToScreen(view, fp[k][0], fp[k][1]);
        if (Math.hypot(px - sx, py - sy) <= 7) return { type: "osmBuildingVertex", index: i, vertexIndex: k };
      }
    }
  }

  if (layers.props && Array.isArray(trk.paddockProps)) {
    for (let i = 0; i < trk.paddockProps.length; i++) {
      const pr = trk.paddockProps[i];
      const p = trackPos(trk, pr.s, (pr.side < 0 ? -1 : 1) * Math.abs(pr.d || 30));
      const [px, py] = worldToScreen(view, p.x, p.z);
      if (Math.hypot(px - sx, py - sy) <= hitPx) return { type: "paddockProp", index: i };
    }
  }
  if (layers.signage) {
    for (const [arr, type, dDef] of [
      [trk.marshalPosts, "marshal", 14],
      [trk.billboards, "billboard", 15],
    ]) {
      for (let i = 0; i < (arr || []).length; i++) {
        const it = arr[i];
        const p = trackPos(trk, it.s, (it.side < 0 ? -1 : 1) * dDef);
        const [px, py] = worldToScreen(view, p.x, p.z);
        if (Math.hypot(px - sx, py - sy) <= hitPx) return { type: type, index: i };
      }
    }
    for (let i = 0; i < (trk.bridges || []).length; i++) {
      const p = trackPos(trk, trk.bridges[i].s, 0);
      const [px, py] = worldToScreen(view, p.x, p.z);
      if (Math.hypot(px - sx, py - sy) <= 14) return { type: "bridge", index: i };
    }
  }

  if (layers.buildings && Array.isArray(trk.osmBuildings)) {
    for (let i = 0; i < trk.osmBuildings.length; i++) {
      if (pointInPoly(wx, wz, trk.osmBuildings[i].footprint || [])) return { type: "osmBuilding", index: i };
    }
  }
  if (layers.stands && Array.isArray(trk.stands)) {
    for (let i = 0; i < trk.stands.length; i++) {
      const st = trk.stands[i];
      const rect = standRectWorld(trk, st.s0, st.s1, Math.abs(st.d0), Math.abs(st.d1 || st.d0 + 18), st.side < 0 ? -1 : 1, st.yawOffset || 0);
      if (pointInPoly(wx, wz, rect)) return { type: "stand", index: i };
    }
  }
  if (layers.pit && trk.pit && Number.isFinite(trk.pit.bldS0)) {
    const p = trk.pit;
    const rect = standRectWorld(trk, p.bldS0, p.bldS1, p.bldD0 || 28, p.bldD1 || 46, p.side < 0 ? -1 : 1);
    if (pointInPoly(wx, wz, rect)) return { type: "pitBuilding" };
  }
  const parks = Array.isArray(trk.caravanParks) && trk.caravanParks.length ? trk.caravanParks : trk.caravanPark ? [trk.caravanPark] : [];
  if (layers.caravans) {
    for (let i = 0; i < parks.length; i++) {
      const cp = parks[i];
      const depth = (cp.rows || 2) * (cp.rowSpacing || 11.5) + 4;
      const rect = standRectWorld(trk, cp.s0, cp.s1, Math.abs(cp.d0 || 16), Math.abs(cp.d0 || 16) + depth, cp.side < 0 ? -1 : 1);
      if (pointInPoly(wx, wz, rect)) return { type: "caravanPark", index: i };
    }
  }
  if (layers.embankments && Array.isArray(trk.embankments)) {
    for (let i = 0; i < trk.embankments.length; i++) {
      const emb = trk.embankments[i];
      const rect = standRectWorld(trk, emb.s0, emb.s1, emb.dStart || 16, emb.dEnd || 55, emb.side < 0 ? -1 : 1);
      if (pointInPoly(wx, wz, rect)) return { type: "embankment", index: i };
    }
  }
  return null;
}

/**
 * Coloca un modelo del catálogo en (wx, wz) y devuelve la nueva selección + mensaje opcional.
 * @param {object} trk - Circuito JSON.
 * @param {object} m - Entrada seleccionada de la biblioteca de modelos.
 * @param {number} wx - X en mundo.
 * @param {number} wz - Z en mundo.
 * @returns {{ selected: object | null, toast: string | null }}
 */
export function placeModelOnTrack(trk, m, wx, wz) {
  const proj = projectXZ(trk, wx, wz);
  const s = Number(proj.s.toFixed(1));
  const d = Number(Math.max(12, proj.dist).toFixed(1));
  const side = proj.side;
  let nextSel = null;
  let toast = null;

  if (m.placeType === "stand") {
    trk.stands = trk.stands || [];
    trk.stands.push({ name: m.name, model: m.id, s0: s - 40, s1: s + 40, d0: d, d1: d + 18, side, straight: true, yawOffset: 0, rows: 16, rowDepth: 0.95, rowRise: 0.42, baseY: 1.2 });
    nextSel = { type: "stand", index: trk.stands.length - 1 };
  } else if (m.placeType === "paddockProp") {
    trk.paddockProps = trk.paddockProps || [];
    trk.paddockProps.push({ name: m.name, model: m.id, s, side, d, followTerrain: true });
    nextSel = { type: "paddockProp", index: trk.paddockProps.length - 1 };
  } else if (m.placeType === "bridge") {
    trk.bridges = trk.bridges || [];
    trk.bridges.push({ name: m.name, model: m.id, s, bannerSlot: trk.bridges.length });
    nextSel = { type: "bridge", index: trk.bridges.length - 1 };
  } else if (m.placeType === "signage") {
    if (m.id === "fia_marshal_post") {
      trk.marshalPosts = trk.marshalPosts || [];
      trk.marshalPosts.push({ name: "Puesto FIA", model: m.id, s, side, led: "green" });
      nextSel = { type: "marshal", index: trk.marshalPosts.length - 1 };
    } else {
      trk.billboards = trk.billboards || [];
      trk.billboards.push({ model: m.id, s, side, length: 14, bannerSlot: trk.billboards.length });
      nextSel = { type: "billboard", index: trk.billboards.length - 1 };
    }
  } else if (m.placeType === "caravanPark") {
    trk.caravanParks = Array.isArray(trk.caravanParks) ? trk.caravanParks : trk.caravanPark ? [trk.caravanPark] : [];
    trk.caravanParks.push({ name: "Parking Autocaravanas", side, s0: s - 60, s1: s + 60, d0: d, rows: 2, rowSpacing: 11.5, countPerRow: 18, perpendicular: true, tents: 0 });
    trk.caravanPark = trk.caravanParks[0];
    nextSel = { type: "caravanPark", index: trk.caravanParks.length - 1 };
  } else if (m.placeType === "osmBuilding") {
    trk.osmBuildings = trk.osmBuildings || [];
    const o = trackPos(trk, s, 0);
    const hl = 10, hw = 7;
    const pt = (l, w) => [Number((wx + o.tx * l + o.nx * w).toFixed(2)), Number((wz + o.tz * l + o.nz * w).toFixed(2))];
    trk.osmBuildings.push({ name: "Nuevo Edificio", style: "concrete_office", height: 8, roofShape: "flat", cx: wx, cz: wz, length: 20, width: 14, ux: o.tx, uz: o.tz, s, side, d0: d, footprint: [pt(-hl, -hw), pt(hl, -hw), pt(hl, hw), pt(-hl, hw)] });
    nextSel = { type: "osmBuilding", index: trk.osmBuildings.length - 1 };
  } else if (m.placeType === "pitBuilding") {
    trk.pitBuildingModel = m.id;
    toast = `Modelo de edificio de boxes asignado: ${m.name}`;
  } else if (m.placeType === "lighting") {
    trk.streetLightModel = m.id;
    toast = `Farolas nocturnas activadas: ${m.name}`;
  } else if (m.placeType === "tree") {
    trk.treeModels = trk.treeModels || [];
    if (!trk.treeModels.includes(m.id)) trk.treeModels.push(m.id);
    toast = `Especie añadida al bioma del circuito: ${m.name}`;
  } else if (m.placeType === "crowd") {
    trk.crowdModels = trk.crowdModels || [];
    if (!trk.crowdModels.includes(m.id)) trk.crowdModels.push(m.id);
    toast = `Modelo de público activado: ${m.name}`;
  } else if (m.placeType === "fence") {
    trk.catchFences = trk.catchFences || [];
    trk.catchFences.push({ model: m.id, s0: s - 40, s1: s + 40, side });
    toast = `Valla FIA añadida en s=${s - 40}..${s + 40}`;
  }
  return { selected: nextSel, toast };
}

/**
 * Actualiza la posición del objeto arrastrado al punto de mundo (wx, wz).
 * @param {object} trk - Circuito JSON.
 * @param {object} dragState - Estado activo de arrastre.
 * @param {number} wx - Nueva X en metros.
 * @param {number} wz - Nueva Z en metros.
 * @returns {void}
 */
export function applyEntityDrag(trk, dragState, wx, wz) {
  const { type, index } = dragState.hit;
  const pr = projectXZ(trk, wx, wz);
  if (type === "pitEntryWp" || type === "pitExitWp") {
    const wp = (type === "pitEntryWp" ? trk.pit.entryWaypoints : trk.pit.exitWaypoints)[index];
    wp[0] = Number(wx.toFixed(2));
    wp[1] = Number(wz.toFixed(2));
  } else if (type === "bollard") {
    trk.pit.bollardPos[0] = Number(wx.toFixed(2));
    trk.pit.bollardPos[1] = Number(wz.toFixed(2));
  } else if (type === "paddockProp") {
    const item = trk.paddockProps[index];
    item.s = Number(pr.s.toFixed(1));
    item.d = Number(Math.max(10, pr.dist).toFixed(1));
    item.side = pr.side;
  } else if (type === "marshal" || type === "billboard" || type === "bridge") {
    const arr = type === "marshal" ? trk.marshalPosts : type === "billboard" ? trk.billboards : trk.bridges;
    arr[index].s = Number(pr.s.toFixed(1));
    if (type !== "bridge") arr[index].side = pr.side;
  } else if (type === "stand") {
    const st = trk.stands[index];
    const halfL = (st.s1 - st.s0) * 0.5;
    const dep = (st.d1 || st.d0 + 18) - st.d0;
    st.s0 = Number((pr.s - halfL).toFixed(1));
    st.s1 = Number((pr.s + halfL).toFixed(1));
    st.d0 = Number(Math.max(12, pr.dist - dep * 0.5).toFixed(1));
    st.d1 = Number((st.d0 + dep).toFixed(1));
    st.side = pr.side;
  } else if (type === "customWallWp") {
    const wp = trk.customWalls[index].points[dragState.hit.vertexIndex];
    wp[0] = Number(wx.toFixed(2));
    wp[1] = Number(wz.toFixed(2));
  } else if (type === "osmBuildingVertex") {
    const b = trk.osmBuildings[index];
    b.footprint[dragState.hit.vertexIndex] = [Number(wx.toFixed(2)), Number(wz.toFixed(2))];
    b.cx = Number((b.footprint.reduce((a, p) => a + p[0], 0) / b.footprint.length).toFixed(2));
    b.cz = Number((b.footprint.reduce((a, p) => a + p[1], 0) / b.footprint.length).toFixed(2));
  } else if (type === "osmBuilding") {
    const b = trk.osmBuildings[index];
    const dx = wx - dragState.startWx;
    const dz = wz - dragState.startWz;
    dragState.startWx = wx;
    dragState.startWz = wz;
    b.cx = Number((b.cx + dx).toFixed(2));
    b.cz = Number((b.cz + dz).toFixed(2));
    b.footprint = b.footprint.map(([fx, fz]) => [Number((fx + dx).toFixed(2)), Number((fz + dz).toFixed(2))]);
  }
}

/**
 * Elimina la entidad seleccionada del circuito JSON.
 * @param {object} trk - Circuito JSON.
 * @param {object} sel - Selección actual.
 * @returns {void}
 */
export function removeSelectedEntity(trk, sel) {
  const { type, index } = sel;
  if (type === "pitEntryWp") trk.pit.entryWaypoints.splice(index, 1);
  else if (type === "pitExitWp") trk.pit.exitWaypoints.splice(index, 1);
  else if (type === "stand") trk.stands.splice(index, 1);
  else if (type === "osmBuilding") trk.osmBuildings.splice(index, 1);
  else if (type === "paddockProp") trk.paddockProps.splice(index, 1);
  else if (type === "bridge") trk.bridges.splice(index, 1);
  else if (type === "marshal") trk.marshalPosts.splice(index, 1);
  else if (type === "billboard") trk.billboards.splice(index, 1);
  else if (type === "customWallWp") {
    const pts = trk.customWalls[index].points;
    if (pts.length <= 2) trk.customWalls.splice(index, 1);
    else pts.splice(sel.vertexIndex, 1);
  } else if (type === "customWall") trk.customWalls.splice(index, 1);
  else if (type === "embankment") trk.embankments.splice(index, 1);
  else if (type === "osmBuildingVertex") {
    const fp = trk.osmBuildings[index].footprint;
    if (fp.length > 3) fp.splice(sel.vertexIndex, 1);
  } else if (type === "caravanPark") {
    if (Array.isArray(trk.caravanParks)) {
      trk.caravanParks.splice(index, 1);
      trk.caravanPark = trk.caravanParks[0] || null;
    } else trk.caravanPark = null;
  }
}
