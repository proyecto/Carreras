"use strict";
/**
 * engine/procedural-track/trackside-fia.js
 * Micro-mobiliario FIA a pie de pista: paneles LED de bandera y bolardos flexibles de vértice.
 *
 * Responsabilidad Única (SRP):
 * - Colocar paneles digitales LED de bandera FIA cada ~260 m detrás de la barrera de seguridad,
 *   conectados en vivo al material mat_test id=7 (verde / amarillo parpadeante / azul).
 * - Colocar bolardos flexibles naranjas de referencia en vértices de curvas cerradas respetando
 *   estrictamente los márgenes de pista y pianos.
 */

/**
 * Calcula la curvatura local aproximada en el índice idx de un circuito procedural.
 * @param {object} trk - Especificación del circuito.
 * @param {number} idx - Índice de muestra.
 * @returns {number} Curvatura con signo (rad/m).
 */
function _fiaLocalCurvature(trk, idx) {
  if (typeof AI !== "undefined" && AI && AI.kline && AI.kline.length > idx) {
    return AI.kline[idx] || 0;
  }
  const pts = trk && trk.points;
  if (!Array.isArray(pts) || pts.length < 5) return 0;
  const n = pts.length;
  const p0 = pts[(idx - 2 + n) % n];
  const p1 = pts[idx % n];
  const p2 = pts[(idx + 2) % n];
  const x0 = p0[0], z0 = p0.length >= 3 ? p0[2] : p0[1];
  const x1 = p1[0], z1 = p1.length >= 3 ? p1[2] : p1[1];
  const x2 = p2[0], z2 = p2.length >= 3 ? p2[2] : p2[1];
  const ax = x1 - x0, az = z1 - z0;
  const bx = x2 - x1, bz = z2 - z1;
  const la = Math.hypot(ax, az) || 1;
  const lb = Math.hypot(bx, bz) || 1;
  const cross = (ax * bz - az * bx) / (la * lb);
  return cross / Math.max(4, trk.ds || 4);
}

/**
 * Construye los paneles digitales LED FIA y bolardos de vértice del circuito procedural.
 * @param {object} ctx - Contexto geométrico creado por createProceduralTrackContext(trk).
 * @param {object} set - MeshSet destino con familia mat_test.
 * @returns {void}
 */
function buildProceduralFiaTrackside(ctx, set) {
  const { trk, n, roadEdgeAt, railDistanceAt, sampleTerrain } = ctx || {};
  if (
    !trk ||
    !set ||
    !n ||
    typeof trackPos !== "function" ||
    typeof MeshBuilder === "undefined"
  ) {
    return;
  }
  const ds = trk.ds || 4;
  const L = trk.L || n * ds;
  const mb = new MeshBuilder(4096);
  const pos = new Float64Array(5);

  // 1. Paneles LED digitales de bandera FIA cada ~260 m (siempre tras la barrera de seguridad)
  const panelStepM = 260;
  const panelCount = Math.max(4, Math.floor(L / panelStepM));
  const { hasPitLane, pitSide, isInPitSpan } = ctx || {};
  for (let p = 0; p < panelCount; p++) {
    const s = (p + 0.35) * (L / panelCount);
    let side = p % 2 === 0 ? -1 : 1;
    // Nunca colocar un panel LED en el lado de boxes dentro de la zona de entrada/pit/salida
    if (hasPitLane && typeof isInPitSpan === "function" && side === pitSide && isInPitSpan(s)) {
      side = -pitSide;
    }
    const barD =
      typeof railDistanceAt === "function"
        ? railDistanceAt(s, side)
        : (trk.hw || 6.5) + 3.5;
    const dPanel = side * (barD + 1.15);
    trackPos(s, dPanel, pos);
    const px = pos[0], pz = pos[2];
    const tx = pos[3], tz = pos[4];
    const nx = -tz, nz = tx;
    const terr = typeof sampleTerrain === "function" ? sampleTerrain(px, pz) : null;
    const baseY = terr && Number.isFinite(terr.y) ? Math.max(pos[1] - 0.5, terr.y) : pos[1];

    // Poste metálico de soporte (mat 1 = acero)
    mb.mat(1).color(0.14, 0.15, 0.17);
    mb.cyl(px, baseY - 0.2, pz, 0.09, baseY + 3.35, 0.08, 6, true, true);

    // Carcasa rectangular orientada hacia los coches que se aproximan (-tx, -tz)
    const fx = -tx, fz = -tz;
    const rx = nx * side, rz = nz * side;
    const cx = px - rx * 0.18;
    const cz = pz - rz * 0.18;
    const y0 = baseY + 2.35;
    const y1 = baseY + 3.45;
    const hw = 0.62;
    const th = 0.14;
    // Cara trasera y marco
    mb.mat(5).color(0.08, 0.09, 0.11);
    const bx0 = cx - rx * hw - fx * th, bz0 = cz - rz * hw - fz * th;
    const bx1 = cx + rx * hw - fx * th, bz1 = cz + rz * hw - fz * th;
    const fx0 = cx - rx * hw + fx * 0.02, fz0 = cz - rz * hw + fz * 0.02;
    const fx1 = cx + rx * hw + fx * 0.02, fz1 = cz + rz * hw + fz * 0.02;
    mb.quad(bx1, y0, bz1, bx0, y0, bz0, bx0, y1, bz0, bx1, y1, bz1);
    mb.quad(bx0, y1, bz0, fx0, y1, fz0, fx1, y1, fz1, bx1, y1, bz1);
    mb.quad(bx0, y0, bz0, bx0, y1, bz0, fx0, y1, fz0, fx0, y0, fz0);
    mb.quad(fx1, y0, fz1, fx1, y1, fz1, bx1, y1, bz1, bx1, y0, bz1);

    // Pantalla LED emisiva conectada a bandera FIA (mat 7 en mat_test: verde / amarillo / azul)
    mb.mat(7).color(0.06, 0.88, 0.24);
    const lw = hw - 0.07;
    const lx0 = cx - rx * lw + fx * 0.035, lz0 = cz - rz * lw + fz * 0.035;
    const lx1 = cx + rx * lw + fx * 0.035, lz1 = cz + rz * lw + fz * 0.035;
    mb.quad(lx0, y0 + 0.07, lz0, lx1, y0 + 0.07, lz1, lx1, y1 - 0.07, lz1, lx0, y1 - 0.07, lz0);
  }

  // 2. Bolardos flexibles naranjas de vértice en curvas cerradas (detrás del piano)
  let lastApexS = -100;
  for (let i = 0; i < n; i += 3) {
    const k = _fiaLocalCurvature(trk, i);
    if (Math.abs(k) < 0.024) continue;
    const s = i * ds;
    if (s - lastApexS < 55) continue;
    lastApexS = s;
    const insideSide = k > 0 ? 1 : -1;
    const edge = typeof roadEdgeAt === "function" ? roadEdgeAt(i, insideSide) : trk.hw || 6.5;
    const barD = typeof railDistanceAt === "function" ? railDistanceAt(s, insideSide) : edge + 3.0;
    const dBol = insideSide * Math.min(barD - 0.6, edge + 1.55);
    if (Math.abs(dBol) <= edge + 1.1) continue;
    trackPos(s, dBol, pos);
    // Base negra + fuste naranja fluorescente con banda blanca reflectante
    mb.mat(5).color(0.06, 0.06, 0.07);
    mb.cyl(pos[0], pos[1], pos[2], 0.14, pos[1] + 0.06, 0.12, 8, true, true);
    mb.mat(5).color(0.95, 0.34, 0.03);
    mb.cyl(pos[0], pos[1] + 0.06, pos[2], 0.055, pos[1] + 0.56, 0.05, 8, true, true);
    mb.mat(6).color(0.95, 0.96, 0.98);
    mb.cyl(pos[0], pos[1] + 0.56, pos[2], 0.052, pos[1] + 0.72, 0.05, 8, true, true);
    mb.mat(5).color(0.95, 0.34, 0.03);
    mb.cyl(pos[0], pos[1] + 0.72, pos[2], 0.05, pos[1] + 0.86, 0.045, 8, true, true);
  }

  if (mb.ni > 0) {
    set.add(mb.upload(), 0, 7, 420);
  }
}

if (typeof globalThis !== "undefined") {
  globalThis.buildProceduralFiaTrackside = buildProceduralFiaTrackside;
}
