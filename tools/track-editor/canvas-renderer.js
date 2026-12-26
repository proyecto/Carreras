"use strict";
/**
 * tools/track-editor/canvas-renderer.js
 * Renderizador CAD 2D cenital de alta precisión para todas las capas del circuito.
 * Responsabilidad Única (SRP):
 * - Dibujar cuadrícula métrica, follaje, taludes, escapatorias, calzada, pianos, barreras,
 *   pit lane, corredores 3D de entrada/salida de boxes, gradas, edificios OSM, props de paddock,
 *   parkings de autocaravanas, puentes, comisarios, vallas y gizmos de selección.
 */

import { trackPos, worldToScreen, standRectWorld } from "./track-math.js";

const BARRIER_COLORS = {
  armco: "#94a3b8",
  painted_wall: "#f8fafc",
  wall: "#cbd5e1",
  tecpro: "#ef4444",
  catch_fence: "#38bdf8",
  none: "#475569",
};

/**
 * Traza un polígono en coordenadas de mundo sobre el contexto Canvas 2D.
 * @param {CanvasRenderingContext2D} ctx - Contexto 2D.
 * @param {object} view - Vista de cámara 2D.
 * @param {Array<[number, number]>} pts - Vértices [x, z].
 * @param {boolean} [close=true] - Cerrar contorno.
 * @returns {void}
 */
function traceWorldPoly(ctx, view, pts, close = true) {
  if (!pts || pts.length < 2) return;
  ctx.beginPath();
  for (let i = 0; i < pts.length; i++) {
    const [sx, sy] = worldToScreen(view, pts[i][0], pts[i][1]);
    if (i === 0) ctx.moveTo(sx, sy);
    else ctx.lineTo(sx, sy);
  }
  if (close) ctx.closePath();
}

/**
 * Dibuja la cuadrícula métrica adaptativa al zoom actual.
 * @param {CanvasRenderingContext2D} ctx - Contexto 2D.
 * @param {object} view - Vista de cámara 2D.
 * @returns {void}
 */
function drawGrid(ctx, view) {
  const targetPx = 70;
  const rawStep = targetPx / view.scale;
  const mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const norm = rawStep / mag;
  const step = (norm < 2 ? 1 : norm < 5 ? 2 : 5) * mag;
  const x0 = Math.floor((view.cx - view.w / (2 * view.scale)) / step) * step;
  const x1 = view.cx + view.w / (2 * view.scale);
  const z0 = Math.floor((view.cz - view.h / (2 * view.scale)) / step) * step;
  const z1 = view.cz + view.h / (2 * view.scale);

  ctx.strokeStyle = "rgba(148, 163, 184, 0.08)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = x0; x <= x1; x += step) {
    const [sx] = worldToScreen(view, x, 0);
    ctx.moveTo(sx, 0);
    ctx.lineTo(sx, view.h);
  }
  for (let z = z0; z <= z1; z += step) {
    const [, sy] = worldToScreen(view, 0, z);
    ctx.moveTo(0, sy);
    ctx.lineTo(view.w, sy);
  }
  ctx.stroke();
}

/**
 * Dibuja un corredor de entrada/salida de boxes [x, z, y, inW, outW, innerWall, outerWall].
 * @param {CanvasRenderingContext2D} ctx - Contexto 2D.
 * @param {object} view - Vista de cámara 2D.
 * @param {Array<number[]>} wps - Waypoints del corredor.
 * @param {number} side - Lado del pit (+1/-1).
 * @param {string} kind - 'pitEntryWp' | 'pitExitWp'.
 * @param {object | null} sel - Selección activa.
 * @returns {void}
 */
function drawPitCorridor(ctx, view, wps, side, kind, sel) {
  if (!Array.isArray(wps) || wps.length < 2) return;
  const n = wps.length;
  const inEdge = [];
  const outEdge = [];
  const inWalls = [];
  const outWalls = [];
  let curIn = [];
  let curOut = [];

  for (let i = 0; i < n; i++) {
    const pPrev = wps[Math.max(0, i - 1)];
    const pNext = wps[Math.min(n - 1, i + 1)];
    const dx = pNext[0] - pPrev[0];
    const dz = pNext[1] - pPrev[1];
    const l = Math.hypot(dx, dz) || 1;
    const nx = (-dz / l) * side;
    const nz = (dx / l) * side;
    const inW = Number.isFinite(wps[i][3]) ? wps[i][3] : 4.5;
    const outW = Number.isFinite(wps[i][4]) ? wps[i][4] : 4.5;
    const ix = wps[i][0] - nx * inW;
    const iz = wps[i][1] - nz * inW;
    const ox = wps[i][0] + nx * outW;
    const oz = wps[i][1] + nz * outW;
    inEdge.push([ix, iz]);
    outEdge.push([ox, oz]);

    if (wps[i][5]) curIn.push([ix, iz]);
    else { if (curIn.length >= 2) inWalls.push(curIn); curIn = []; }
    if (wps[i][6] !== 0) curOut.push([ox, oz]);
    else { if (curOut.length >= 2) outWalls.push(curOut); curOut = []; }
  }
  if (curIn.length >= 2) inWalls.push(curIn);
  if (curOut.length >= 2) outWalls.push(curOut);

  // Cinta asfaltada del corredor
  const poly = [...inEdge, ...outEdge.slice().reverse()];
  traceWorldPoly(ctx, view, poly, true);
  ctx.fillStyle = kind === "pitEntryWp" ? "rgba(56, 189, 248, 0.30)" : "rgba(34, 197, 94, 0.30)";
  ctx.fill();
  ctx.strokeStyle = kind === "pitEntryWp" ? "#38bdf8" : "#4ade80";
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Muros interiores (naranja) y exteriores (blanco)
  ctx.lineWidth = Math.max(2, view.scale * 0.45);
  ctx.strokeStyle = "#f97316";
  for (const run of inWalls) { traceWorldPoly(ctx, view, run, false); ctx.stroke(); }
  ctx.strokeStyle = "#f8fafc";
  for (const run of outWalls) { traceWorldPoly(ctx, view, run, false); ctx.stroke(); }

  // Nodos arrastrables (solo si el zoom permite verlos o si está seleccionado)
  if (view.scale >= 0.45 || (sel && sel.type === kind)) {
    for (let i = 0; i < n; i++) {
      const [sx, sy] = worldToScreen(view, wps[i][0], wps[i][1]);
      const isSel = sel && sel.type === kind && sel.index === i;
      ctx.beginPath();
      ctx.arc(sx, sy, isSel ? 6 : 3.5, 0, Math.PI * 2);
      ctx.fillStyle = isSel ? "#facc15" : kind === "pitEntryWp" ? "#38bdf8" : "#22c55e";
      ctx.fill();
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
  }
}

/**
 * Renderiza el circuito completo en el canvas 2D según las capas activas y selección.
 * @param {CanvasRenderingContext2D} ctx - Contexto 2D.
 * @param {object} view - Vista de cámara 2D.
 * @param {object} trk - Circuito JSON cargado.
 * @param {Record<string, boolean>} layers - Visibilidad por capa.
 * @param {object | null} sel - Objeto seleccionado actualmente.
 * @param {object | null} [overlay] - Superposición opcional (muro en dibujo, tramo activo).
 * @returns {void}
 */
export function renderTrack2D(ctx, view, trk, layers, sel, overlay = null) {
  ctx.clearRect(0, 0, view.w, view.h);
  drawGrid(ctx, view);
  if (!trk || !Array.isArray(trk.points) || trk.points.length < 3) return;

  const pts = trk.points;
  const n = pts.length;
  const ds = trk.ds || 4;

  // 0a. Mapa de densidad forestal (foliageDensityL / R)
  if (layers.foliage) {
    for (const side of [-1, 1]) {
      const fArr = side < 0 ? trk.foliageDensityL : trk.foliageDensityR;
      const bArr = side < 0 ? trk.barL : trk.barR;
      if (!Array.isArray(fArr)) continue;
      for (let i = 0; i < n; i += 3) {
        const dens = fArr[i] || 0;
        if (dens < 0.12) continue;
        const j = (i + 3) % n;
        const b0 = (bArr ? bArr[i] : 14) + 3;
        const b1 = (bArr ? bArr[j] : 14) + 3;
        const p0In = trackPos(trk, i * ds, side * b0);
        const p0Out = trackPos(trk, i * ds, side * (b0 + 18 + dens * 24));
        const p1Out = trackPos(trk, j * ds, side * (b1 + 18 + dens * 24));
        const p1In = trackPos(trk, j * ds, side * b1);
        traceWorldPoly(ctx, view, [[p0In.x, p0In.z], [p0Out.x, p0Out.z], [p1Out.x, p1Out.z], [p1In.x, p1In.z]]);
        ctx.fillStyle = `rgba(34, 197, 94, ${(0.08 + dens * 0.22).toFixed(2)})`;
        ctx.fill();
      }
    }
  }

  // 0b. Taludes / Embankments
  if (layers.embankments && Array.isArray(trk.embankments)) {
    trk.embankments.forEach((emb, idx) => {
      const rect = standRectWorld(trk, emb.s0, emb.s1, emb.dStart || 16, emb.dEnd || 55, emb.side < 0 ? -1 : 1);
      traceWorldPoly(ctx, view, rect, true);
      const isSel = sel && sel.type === "embankment" && sel.index === idx;
      ctx.fillStyle = isSel ? "rgba(250, 204, 21, 0.25)" : "rgba(132, 204, 22, 0.14)";
      ctx.fill();
      ctx.strokeStyle = isSel ? "#facc15" : "rgba(163, 230, 53, 0.45)";
      ctx.lineWidth = isSel ? 2 : 1;
      ctx.stroke();
    });
  }

  // 1. Escapatorias y grava (runoffs)
  if (layers.runoffs) {
    for (const side of [-1, 1]) {
      const rArr = side < 0 ? trk.roadL : trk.roadR;
      const bArr = side < 0 ? trk.barL : trk.barR;
      const stArr = side < 0 ? trk.runoffStyleL : trk.runoffStyleR;
      for (let i = 0; i < n; i += 2) {
        const j = (i + 2) % n;
        const r0 = rArr ? rArr[i] : 7;
        const b0 = bArr ? bArr[i] : 12;
        const r1 = rArr ? rArr[j] : 7;
        const b1 = bArr ? bArr[j] : 12;
        const style = stArr ? stArr[i] : "grass";
        if (style === "grass") continue;
        const p0In = trackPos(trk, i * ds, side * r0);
        const p0Out = trackPos(trk, i * ds, side * b0);
        const p1Out = trackPos(trk, j * ds, side * b1);
        const p1In = trackPos(trk, j * ds, side * r1);
        traceWorldPoly(ctx, view, [[p0In.x, p0In.z], [p0Out.x, p0Out.z], [p1Out.x, p1Out.z], [p1In.x, p1In.z]]);
        ctx.fillStyle =
          style === "gravel" ? "rgba(217, 195, 145, 0.36)"
          : style === "asphalt_striped" ? "rgba(239, 68, 68, 0.28)"
          : "rgba(100, 116, 139, 0.30)";
        ctx.fill();
      }
    }
  }

  // 2. Calzada principal
  if (layers.road) {
    const leftPts = [];
    const rightPts = [];
    for (let i = 0; i < n; i++) {
      const rl = trk.roadL ? trk.roadL[i] : trk.hw || 7;
      const rr = trk.roadR ? trk.roadR[i] : trk.hw || 7;
      const pL = trackPos(trk, i * ds, -rl);
      const pR = trackPos(trk, i * ds, rr);
      leftPts.push([pL.x, pL.z]);
      rightPts.push([pR.x, pR.z]);
    }
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const [sx, sy] = worldToScreen(view, leftPts[i][0], leftPts[i][1]);
      if (i === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    }
    ctx.closePath();
    for (let i = n - 1; i >= 0; i--) {
      const [sx, sy] = worldToScreen(view, rightPts[i][0], rightPts[i][1]);
      if (i === n - 1) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    }
    ctx.closePath();
    ctx.fillStyle = "#2b323d";
    ctx.fill("evenodd");
    ctx.strokeStyle = "rgba(241, 245, 249, 0.65)";
    ctx.lineWidth = Math.max(1, view.scale * 0.25);
    traceWorldPoly(ctx, view, leftPts, true); ctx.stroke();
    traceWorldPoly(ctx, view, rightPts, true); ctx.stroke();
  }

  // 3. Barreras perimetrales (Armco, muro, TecPro)
  if (layers.barriers) {
    ctx.lineWidth = Math.max(1.5, view.scale * 0.35);
    for (const side of [-1, 1]) {
      const bArr = side < 0 ? trk.barL : trk.barR;
      const stArr = side < 0 ? trk.barrierStyleL : trk.barrierStyleR;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const st = stArr ? stArr[i] : "armco";
        if (st === "none") continue;
        const p0 = trackPos(trk, i * ds, side * (bArr ? bArr[i] : 12));
        const p1 = trackPos(trk, j * ds, side * (bArr ? bArr[j] : 12));
        const [x0, y0] = worldToScreen(view, p0.x, p0.z);
        const [x1, y1] = worldToScreen(view, p1.x, p1.z);
        ctx.strokeStyle = BARRIER_COLORS[st] || "#94a3b8";
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();
      }
    }
  }

  // 4. Pit Lane, Cajones y Corredores 3D de entrada/salida
  if (layers.pit && trk.pit) {
    const pit = trk.pit;
    const pSide = pit.side < 0 ? -1 : 1;
    drawPitCorridor(ctx, view, pit.entryWaypoints, pSide, "pitEntryWp", sel);
    drawPitCorridor(ctx, view, pit.exitWaypoints, pSide, "pitExitWp", sel);

    // Edificio de boxes
    if (Number.isFinite(pit.bldS0) && Number.isFinite(pit.bldS1)) {
      const rect = standRectWorld(trk, pit.bldS0, pit.bldS1, pit.bldD0 || 28, pit.bldD1 || 46, pSide);
      traceWorldPoly(ctx, view, rect, true);
      const isSel = sel && sel.type === "pitBuilding";
      ctx.fillStyle = isSel ? "rgba(250, 204, 21, 0.38)" : "rgba(99, 102, 241, 0.38)";
      ctx.fill();
      ctx.strokeStyle = isSel ? "#facc15" : "#818cf8";
      ctx.lineWidth = isSel ? 2.5 : 1.5;
      ctx.stroke();
    }

    // Cajones de parada por coche
    if (Number.isFinite(pit.boxStartS) && Number.isFinite(pit.boxCount)) {
      const L = n * ds;
      for (let b = 0; b < pit.boxCount; b++) {
        const sBox = (pit.boxStartS + b * (pit.boxSpacing || 16)) % L;
        const p = trackPos(trk, sBox, pSide * (pit.boxD || 22));
        const [sx, sy] = worldToScreen(view, p.x, p.z);
        ctx.fillStyle = b === 0 ? "#facc15" : "rgba(226, 232, 240, 0.75)";
        ctx.fillRect(sx - 3, sy - 3, 6, 6);
      }
    }

    // Triángulo verde y cono FIA
    if (Array.isArray(pit.greenTriangle) && pit.greenTriangle.length === 3) {
      traceWorldPoly(ctx, view, pit.greenTriangle, true);
      ctx.fillStyle = "rgba(34, 197, 94, 0.55)";
      ctx.fill();
    }
    if (Array.isArray(pit.bollardPos)) {
      const [bx, by] = worldToScreen(view, pit.bollardPos[0], pit.bollardPos[1]);
      const isSel = sel && sel.type === "bollard";
      ctx.beginPath();
      ctx.arc(bx, by, isSel ? 7 : 4.5, 0, Math.PI * 2);
      ctx.fillStyle = "#f97316";
      ctx.fill();
      ctx.strokeStyle = isSel ? "#facc15" : "#fff";
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }

  // 5. Gradas (stands)
  if (layers.stands && Array.isArray(trk.stands)) {
    trk.stands.forEach((st, idx) => {
      const rect = standRectWorld(trk, st.s0, st.s1, Math.abs(st.d0), Math.abs(st.d1 || st.d0 + 18), st.side < 0 ? -1 : 1, st.yawOffset || 0);
      traceWorldPoly(ctx, view, rect, true);
      const isSel = sel && sel.type === "stand" && sel.index === idx;
      ctx.fillStyle = isSel ? "rgba(250, 204, 21, 0.36)" : "rgba(59, 130, 246, 0.36)";
      ctx.fill();
      ctx.strokeStyle = isSel ? "#facc15" : "#60a5fa";
      ctx.lineWidth = isSel ? 2.5 : 1.5;
      ctx.stroke();
    });
  }

  // 6. Edificios OSM poligonales (con vértices arrastrables al seleccionar)
  if (layers.buildings && Array.isArray(trk.osmBuildings)) {
    trk.osmBuildings.forEach((b, idx) => {
      if (!Array.isArray(b.footprint) || b.footprint.length < 3) return;
      traceWorldPoly(ctx, view, b.footprint, true);
      const isSel = sel && (sel.type === "osmBuilding" || sel.type === "osmBuildingVertex") && sel.index === idx;
      ctx.fillStyle = isSel ? "rgba(250, 204, 21, 0.42)" : "rgba(249, 115, 22, 0.34)";
      ctx.fill();
      ctx.strokeStyle = isSel ? "#facc15" : "#fb923c";
      ctx.lineWidth = isSel ? 2.5 : 1.3;
      ctx.stroke();
      if (isSel) {
        b.footprint.forEach((vp, vi) => {
          const [vx, vy] = worldToScreen(view, vp[0], vp[1]);
          const isV = sel.type === "osmBuildingVertex" && sel.vertexIndex === vi;
          ctx.beginPath();
          ctx.arc(vx, vy, isV ? 6 : 4, 0, Math.PI * 2);
          ctx.fillStyle = isV ? "#facc15" : "#fb923c";
          ctx.fill();
          ctx.strokeStyle = "#0f172a";
          ctx.lineWidth = 1.2;
          ctx.stroke();
        });
      }
    });
  }

  // 6b. Muros libres personalizados (trk.customWalls) y vallas FIA (catchFences)
  if (layers.customWalls && Array.isArray(trk.customWalls)) {
    trk.customWalls.forEach((cw, idx) => {
      if (!cw || !Array.isArray(cw.points) || cw.points.length < 2) return;
      const isSel = sel && (sel.type === "customWall" || sel.type === "customWallWp") && sel.index === idx;
      traceWorldPoly(ctx, view, cw.points, false);
      ctx.strokeStyle = isSel ? "#facc15" : BARRIER_COLORS[cw.style] || "#f8fafc";
      ctx.lineWidth = Math.max(2.5, view.scale * (cw.style === "tecpro" ? 0.85 : 0.45));
      ctx.stroke();
      if (isSel || view.scale >= 0.7) {
        cw.points.forEach((wp, wi) => {
          const [wx, wy] = worldToScreen(view, wp[0], wp[1]);
          const isNode = sel && sel.type === "customWallWp" && sel.index === idx && sel.vertexIndex === wi;
          ctx.beginPath();
          ctx.arc(wx, wy, isNode ? 6 : 3.8, 0, Math.PI * 2);
          ctx.fillStyle = isNode ? "#facc15" : BARRIER_COLORS[cw.style] || "#fff";
          ctx.fill();
          ctx.strokeStyle = "#0f172a";
          ctx.lineWidth = 1.2;
          ctx.stroke();
        });
      }
    });
  }
  if (layers.barriers && Array.isArray(trk.catchFences)) {
    ctx.setLineDash([5, 4]);
    trk.catchFences.forEach((cf, idx) => {
      const p0 = trackPos(trk, cf.s0, (cf.side < 0 ? -1 : 1) * 14);
      const p1 = trackPos(trk, cf.s1, (cf.side < 0 ? -1 : 1) * 14);
      const isSel = sel && sel.type === "catchFence" && sel.index === idx;
      traceWorldPoly(ctx, view, [[p0.x, p0.z], [p1.x, p1.z]], false);
      ctx.strokeStyle = isSel ? "#facc15" : "#38bdf8";
      ctx.lineWidth = isSel ? 3 : 2;
      ctx.stroke();
    });
    ctx.setLineDash([]);
  }

  // 7. Parkings de autocaravanas
  const parks = Array.isArray(trk.caravanParks) && trk.caravanParks.length ? trk.caravanParks : trk.caravanPark ? [trk.caravanPark] : [];
  if (layers.caravans) {
    parks.forEach((cp, idx) => {
      const depth = (cp.rows || 2) * (cp.rowSpacing || 11.5) + 4;
      const rect = standRectWorld(trk, cp.s0, cp.s1, Math.abs(cp.d0 || 16), Math.abs(cp.d0 || 16) + depth, cp.side < 0 ? -1 : 1);
      traceWorldPoly(ctx, view, rect, true);
      const isSel = sel && sel.type === "caravanPark" && sel.index === idx;
      ctx.fillStyle = isSel ? "rgba(250, 204, 21, 0.34)" : "rgba(20, 184, 166, 0.28)";
      ctx.fill();
      ctx.strokeStyle = isSel ? "#facc15" : "#2dd4bf";
      ctx.lineWidth = isSel ? 2.5 : 1.4;
      ctx.stroke();
    });
  }

  // 8. Props de paddock (chalets, endurance pits, torres, carpas, camiones)
  if (layers.props && Array.isArray(trk.paddockProps)) {
    trk.paddockProps.forEach((pr, idx) => {
      const p = trackPos(trk, pr.s, (pr.side < 0 ? -1 : 1) * Math.abs(pr.d || 30));
      const [sx, sy] = worldToScreen(view, p.x, p.z);
      const isSel = sel && sel.type === "paddockProp" && sel.index === idx;
      ctx.beginPath();
      ctx.arc(sx, sy, isSel ? 8 : 5.5, 0, Math.PI * 2);
      ctx.fillStyle = isSel ? "#facc15" : "#a855f7";
      ctx.fill();
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 1.4;
      ctx.stroke();
    });
  }

  // 9. Puentes, comisarios y vallas
  if (layers.signage) {
    (trk.bridges || []).forEach((br, idx) => {
      const pL = trackPos(trk, br.s, -12);
      const pR = trackPos(trk, br.s, 12);
      const isSel = sel && sel.type === "bridge" && sel.index === idx;
      traceWorldPoly(ctx, view, [[pL.x, pL.z], [pR.x, pR.z]], false);
      ctx.strokeStyle = isSel ? "#facc15" : "#ec4899";
      ctx.lineWidth = isSel ? 5 : 3.5;
      ctx.stroke();
    });
    (trk.marshalPosts || []).forEach((mp, idx) => {
      const p = trackPos(trk, mp.s, (mp.side < 0 ? -1 : 1) * 14);
      const [sx, sy] = worldToScreen(view, p.x, p.z);
      const isSel = sel && sel.type === "marshal" && sel.index === idx;
      ctx.fillStyle = isSel ? "#facc15" : mp.led === "amber" ? "#f59e0b" : "#22c55e";
      ctx.fillRect(sx - 4, sy - 4, 8, 8);
    });
    (trk.billboards || []).forEach((bb, idx) => {
      const p = trackPos(trk, bb.s, (bb.side < 0 ? -1 : 1) * 15);
      const [sx, sy] = worldToScreen(view, p.x, p.z);
      const isSel = sel && sel.type === "billboard" && sel.index === idx;
      ctx.fillStyle = isSel ? "#facc15" : "#38bdf8";
      ctx.fillRect(sx - 3.5, sy - 3.5, 7, 7);
    });
  }

  // 10. Etiquetas de curvas (T1..T18) y superposición de herramienta activa
  if (layers.labels && Array.isArray(trk.corners)) {
    ctx.font = "600 11px -apple-system, sans-serif";
    ctx.textAlign = "center";
    for (const c of trk.corners) {
      const p = trackPos(trk, c.sApex ?? c.s0, 0);
      const [sx, sy] = worldToScreen(view, p.x, p.z);
      ctx.fillStyle = "rgba(15, 23, 42, 0.78)";
      ctx.fillRect(sx - 28, sy - 10, 56, 16);
      ctx.fillStyle = "#e2e8f0";
      ctx.fillText(c.name || "T", sx, sy + 2);
    }
  }
  if (overlay && Array.isArray(overlay.draftWall) && overlay.draftWall.length >= 1) {
    traceWorldPoly(ctx, view, overlay.draftWall, false);
    ctx.strokeStyle = "#facc15";
    ctx.lineWidth = 2.5;
    ctx.setLineDash([6, 4]);
    ctx.stroke();
    ctx.setLineDash([]);
  }
}
