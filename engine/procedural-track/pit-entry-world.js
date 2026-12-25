"use strict";
/**
 * engine/procedural-track/pit-entry-world.js
 * Renderizador en coordenadas de mundo de entradas a boxes con bifurcación desde chicane.
 *
 * Responsabilidad Única (SRP):
 * - Dibujar la cinta asfaltada de entrada a boxes siguiendo pit.entryWaypoints (extraídos de OSM)
 *   sin deformarse al bifurcar antes o dentro de una chicane.
 * - Dibujar el triángulo verde FIA pintado en la horquilla de separación (pit.greenTriangle).
 * - Dibujar el cono/bolardo naranja-blanco FIA (pit.bollardPos) que separa pista (izquierda) y boxes (derecha).
 */

/**
 * Construye una curva suave Catmull-Rom 2D a partir de waypoints [x, z].
 * @param {Array<[number, number]>} pts - Waypoints 2D en metros.
 * @param {number} [stepsPerSeg=6] - Subdivisiones por segmento.
 * @returns {Array<[number, number]>}
 */
function samplePitEntrySpline(pts, stepsPerSeg = 6) {
  const out = [];
  const n = pts.length;
  for (let i = 0; i < n - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(n - 1, i + 2)];
    for (let k = 0; k < stepsPerSeg; k++) {
      const t = k / stepsPerSeg;
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1[0] +
          (-p0[0] + p2[0]) * t +
          (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
          (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const z =
        0.5 *
        (2 * p1[1] +
          (-p0[1] + p2[1]) * t +
          (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
          (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      out.push([x, z]);
    }
  }
  out.push([pts[n - 1][0], pts[n - 1][1]]);
  return out;
}

/**
 * Añade un triángulo horizontal orientado hacia +Y al MeshBuilder.
 * @param {object} mb - MeshBuilder destino.
 * @param {[number, number, number]} a - Vértice A.
 * @param {[number, number, number]} b - Vértice B.
 * @param {[number, number, number]} c - Vértice C.
 * @returns {void}
 */
function addUpTriWorld(mb, a, b, c) {
  const crossY = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
  const i0 = mb.v(a[0], a[1], a[2], 0, 1, 0, 0, 0);
  const i1 = mb.v(b[0], b[1], b[2], 0, 1, 0, 1, 0);
  const i2 = mb.v(c[0], c[1], c[2], 0, 1, 0, 1, 1);
  if (crossY >= 0) mb.tri(i0, i1, i2);
  else mb.tri(i0, i2, i1);
}

/**
 * Renderiza la entrada a boxes en coordenadas reales de mundo, el triángulo verde y el cono FIA.
 * @param {object} pit - Bloque trk.pit con entryWaypoints, bollardPos y greenTriangle.
 * @param {object} set - RenderSet destino.
 * @param {object} ctx - Contexto del circuito (trackPos, hfAt).
 * @returns {void}
 */
function buildWorldPitEntry(pit, set, ctx) {
  if (!pit || !Array.isArray(pit.entryWaypoints) || pit.entryWaypoints.length < 2) return;
  const { trackPos, hfAt } = ctx;
  const pos = new Float64Array(5);
  trackPos(pit.entrySplitS ?? pit.entryS ?? 0, 0, pos);
  const yStart = pos[1];
  trackPos(pit.laneS0 ?? 0, 0, pos);
  const yEnd = pos[1];

  const yAt = (x, z, tHint = 0.5) => {
    const yLerp = yStart + (yEnd - yStart) * tHint;
    if (typeof hfAt === "function") {
      const hy = hfAt(x, z);
      if (Number.isFinite(hy) && Math.abs(hy - yLerp) < 0.75) return yLerp + (hy - yLerp) * 0.35;
    }
    return yLerp;
  };

  const wPts = samplePitEntrySpline(pit.entryWaypoints, 5);
  const n = wPts.length;
  const halfW = (pit.entryRoadWidth || 9.5) * 0.5;
  const side = pit.side < 0 ? -1 : 1;

  const mbAsph = new MeshBuilder(1024);
  const mbDet = new MeshBuilder(1024);
  mbAsph.mat(5, 240, 0, 0).color(0.16, 0.168, 0.18, 1);

  const outerWallPath = [];
  for (let i = 0; i < n; i++) {
    const pPrev = wPts[Math.max(0, i - 1)];
    const pNext = wPts[Math.min(n - 1, i + 1)];
    const dx = pNext[0] - pPrev[0];
    const dz = pNext[1] - pPrev[1];
    const len = Math.hypot(dx, dz) || 1;
    const nx = (-dz / len) * side;
    const nz = (dx / len) * side;
    const t = i / Math.max(1, n - 1);
    const ox = wPts[i][0] + nx * (halfW + 0.55);
    const oz = wPts[i][1] + nz * (halfW + 0.55);
    outerWallPath.push([ox, yAt(ox, oz, t) + 0.45, oz]);

    if (i < n - 1) {
      const pNext2 = wPts[Math.min(n - 1, i + 2)];
      const dx1 = pNext2[0] - wPts[i][0];
      const dz1 = pNext2[1] - wPts[i][1];
      const l1 = Math.hypot(dx1, dz1) || 1;
      const nx1 = (-dz1 / l1) * side;
      const nz1 = (dx1 / l1) * side;
      const t1 = (i + 1) / Math.max(1, n - 1);

      const aIn = [wPts[i][0] - nx * halfW, yAt(wPts[i][0], wPts[i][1], t) + 0.055, wPts[i][1] - nz * halfW];
      const aOut = [wPts[i][0] + nx * halfW, yAt(wPts[i][0], wPts[i][1], t) + 0.055, wPts[i][1] + nz * halfW];
      const bIn = [wPts[i + 1][0] - nx1 * halfW, yAt(wPts[i + 1][0], wPts[i + 1][1], t1) + 0.055, wPts[i + 1][1] - nz1 * halfW];
      const bOut = [wPts[i + 1][0] + nx1 * halfW, yAt(wPts[i + 1][0], wPts[i + 1][1], t1) + 0.055, wPts[i + 1][1] + nz1 * halfW];
      addUpTriWorld(mbAsph, aIn, bIn, bOut);
      addUpTriWorld(mbAsph, aIn, bOut, aOut);

      // Líneas blancas laterales del carril de entrada
      mbDet.mat(5, 225, 0, 0).color(0.92, 0.92, 0.90, 1);
      for (const sgn of [-1, 1]) {
        const w0 = halfW - 0.34;
        const w1 = halfW - 0.10;
        const p00 = [wPts[i][0] + nx * sgn * w0, aIn[1] + 0.018, wPts[i][1] + nz * sgn * w0];
        const p01 = [wPts[i][0] + nx * sgn * w1, aIn[1] + 0.018, wPts[i][1] + nz * sgn * w1];
        const p10 = [wPts[i + 1][0] + nx1 * sgn * w0, bIn[1] + 0.018, wPts[i + 1][1] + nz1 * sgn * w0];
        const p11 = [wPts[i + 1][0] + nx1 * sgn * w1, bIn[1] + 0.018, wPts[i + 1][1] + nz1 * sgn * w1];
        addUpTriWorld(mbDet, p00, p10, p11);
        addUpTriWorld(mbDet, p00, p11, p01);
      }
    }
  }

  // Muro blanco exterior de hormigón acompañando el carril de entrada
  if (outerWallPath.length >= 2) {
    mbDet.mat(5).color(0.84, 0.85, 0.86).sweep(
      outerWallPath,
      [
        [-0.24, -0.45],
        [0.24, -0.45],
        [0.24, 0.48],
        [-0.24, 0.48],
      ],
      { closedProfile: true },
    );
  }

  // Triángulo verde FIA pintado entre el cono y el morro del muro TecPro
  if (Array.isArray(pit.greenTriangle) && pit.greenTriangle.length === 3) {
    const [g0, g1, g2] = pit.greenTriangle;
    const v0 = [g0[0], yAt(g0[0], g0[1], 0.15) + 0.072, g0[1]];
    const v1 = [g1[0], yAt(g1[0], g1[1], 0.55) + 0.072, g1[1]];
    const v2 = [g2[0], yAt(g2[0], g2[1], 0.55) + 0.072, g2[1]];
    mbDet.mat(5, 222, 0, 0).color(0.11, 0.56, 0.34, 1);
    addUpTriWorld(mbDet, v0, v1, v2);
  }

  // Cono / bolardo naranja-blanco FIA en la punta de separación (izquierda=pista, derecha=boxes)
  if (Array.isArray(pit.bollardPos) && pit.bollardPos.length >= 2) {
    const [bx, bz] = pit.bollardPos;
    const by = yAt(bx, bz, 0.15) + 0.07;
    mbDet.mat(5).color(0.15, 0.16, 0.18);
    mbDet.cyl(bx, by, bz, 0.14, by + 0.05, 0.12, 8, true, true);
    mbDet.mat(5).color(0.96, 0.30, 0.06);
    mbDet.cyl(bx, by + 0.05, bz, 0.072, by + 0.34, 0.068, 8, true, true);
    mbDet.mat(5).color(0.96, 0.96, 0.96);
    mbDet.cyl(bx, by + 0.34, bz, 0.068, by + 0.54, 0.064, 8, true, true);
    mbDet.mat(5).color(0.96, 0.30, 0.06);
    mbDet.cyl(bx, by + 0.54, bz, 0.064, by + 0.80, 0.058, 8, true, true);
  }

  if (mbAsph.ni > 0) set.add(mbAsph.upload(), 0, 5);
  if (mbDet.ni > 0) set.add(mbDet.upload(), 0, 5);
}
