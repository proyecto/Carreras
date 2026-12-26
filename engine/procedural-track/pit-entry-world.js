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
 * Construye una curva suave Catmull-Rom a partir de waypoints [x, z] o [x, z, y].
 * @param {Array<number[]>} pts - Waypoints en metros ([x, z] o [x, z, y]).
 * @param {number} [stepsPerSeg=6] - Subdivisiones por segmento.
 * @returns {Array<[number, number, number | null]>}
 */
function samplePitEntrySpline(pts, stepsPerSeg = 6) {
  const out = [];
  const n = pts.length;
  const hasY = pts.every((p) => Array.isArray(p) && Number.isFinite(p[2]));
  const cr = (v0, v1, v2, v3, t, t2, t3) =>
    0.5 * (2 * v1 + (-v0 + v2) * t + (2 * v0 - 5 * v1 + 4 * v2 - v3) * t2 + (-v0 + 3 * v1 - 3 * v2 + v3) * t3);
  for (let i = 0; i < n - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(n - 1, i + 2)];
    for (let k = 0; k < stepsPerSeg; k++) {
      const t = k / stepsPerSeg;
      const t2 = t * t;
      const t3 = t2 * t;
      const x = cr(p0[0], p1[0], p2[0], p3[0], t, t2, t3);
      const z = cr(p0[1], p1[1], p2[1], p3[1], t, t2, t3);
      const y = hasY ? cr(p0[2], p1[2], p2[2], p3[2], t, t2, t3) : null;
      out.push([x, z, y]);
    }
  }
  out.push([pts[n - 1][0], pts[n - 1][1], hasY ? pts[n - 1][2] : null]);
  return out;
}

/**
 * Añade un triángulo horizontal texturizado orientado hacia +Y al MeshBuilder.
 * @param {object} mb - MeshBuilder destino.
 * @param {[number, number, number]} a - Vértice A.
 * @param {[number, number, number]} b - Vértice B.
 * @param {[number, number, number]} c - Vértice C.
 * @param {[number, number]} [uva=[0,0]] - UV de A.
 * @param {[number, number]} [uvb=[1,0]] - UV de B.
 * @param {[number, number]} [uvc=[1,1]] - UV de C.
 * @returns {void}
 */
function addUpTriWorld(mb, a, b, c, uva = [0, 0], uvb = [1, 0], uvc = [1, 1]) {
  const crossY = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
  const i0 = mb.v(a[0], a[1], a[2], 0, 1, 0, uva[0], uva[1]);
  const i1 = mb.v(b[0], b[1], b[2], 0, 1, 0, uvb[0], uvb[1]);
  const i2 = mb.v(c[0], c[1], c[2], 0, 1, 0, uvc[0], uvc[1]);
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

  // Priorizar la elevación 3D precalculada por osm_pit_extractor.py; respaldo con hfAt para circuitos antiguos.
  const yAt = (x, z, tHint = 0.5, wpY = null) => {
    if (Number.isFinite(wpY)) return wpY;
    if (typeof hfAt === "function") {
      const hy = hfAt(x, z);
      if (Number.isFinite(hy)) return hy;
    }
    return yStart + (yEnd - yStart) * tHint;
  };

  const wPts = samplePitEntrySpline(pit.entryWaypoints, 5);
  const n = wPts.length;
  const halfW = (pit.entryRoadWidth || 9.5) * 0.5;
  const side = pit.side < 0 ? -1 : 1;
  const useSurfTex = typeof addTexturedProceduralBatch === "function" && !!set;

  const mbAsph = new MeshBuilder(1024);
  const mbDet = new MeshBuilder(1024);
  mbAsph.mat(useSurfTex ? 1 : 5, 242, 0, 0).color(
    useSurfTex ? 0.185 : 0.16,
    useSurfTex ? 0.192 : 0.168,
    useSurfTex ? 0.200 : 0.18,
    1,
  );

  const outerWallPath = [];
  let cumDist = 0;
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
    outerWallPath.push([ox, yAt(ox, oz, t, wPts[i][2]) + 0.45, oz]);

    if (i < n - 1) {
      const segLen = Math.hypot(wPts[i + 1][0] - wPts[i][0], wPts[i + 1][1] - wPts[i][1]);
      const v0 = cumDist / 4.2;
      const v1 = (cumDist + segLen) / 4.2;
      cumDist += segLen;

      const pNext2 = wPts[Math.min(n - 1, i + 2)];
      const dx1 = pNext2[0] - wPts[i][0];
      const dz1 = pNext2[1] - wPts[i][1];
      const l1 = Math.hypot(dx1, dz1) || 1;
      const nx1 = (-dz1 / l1) * side;
      const nz1 = (dx1 / l1) * side;
      const t1 = (i + 1) / Math.max(1, n - 1);

      const axIn = wPts[i][0] - nx * halfW, azIn = wPts[i][1] - nz * halfW;
      const axOut = wPts[i][0] + nx * halfW, azOut = wPts[i][1] + nz * halfW;
      const bxIn = wPts[i + 1][0] - nx1 * halfW, bzIn = wPts[i + 1][1] - nz1 * halfW;
      const bxOut = wPts[i + 1][0] + nx1 * halfW, bzOut = wPts[i + 1][1] + nz1 * halfW;

      const aIn = [axIn, yAt(axIn, azIn, t, wPts[i][2]) + 0.055, azIn];
      const aOut = [axOut, yAt(axOut, azOut, t, wPts[i][2]) + 0.055, azOut];
      const bIn = [bxIn, yAt(bxIn, bzIn, t1, wPts[i + 1][2]) + 0.055, bzIn];
      const bOut = [bxOut, yAt(bxOut, bzOut, t1, wPts[i + 1][2]) + 0.055, bzOut];
      const uW = (halfW * 2) / 4.2;
      addUpTriWorld(mbAsph, aIn, bIn, bOut, [0, v0], [0, v1], [uW, v1]);
      addUpTriWorld(mbAsph, aIn, bOut, aOut, [0, v0], [uW, v1], [uW, v0]);

      // Líneas blancas laterales del carril de entrada
      mbDet.mat(5, 228, 0, 0).color(0.84, 0.84, 0.80, 1);
      for (const sgn of [-1, 1]) {
        const w0 = halfW - 0.34;
        const w1 = halfW - 0.10;
        const lx00 = wPts[i][0] + nx * sgn * w0, lz00 = wPts[i][1] + nz * sgn * w0;
        const lx01 = wPts[i][0] + nx * sgn * w1, lz01 = wPts[i][1] + nz * sgn * w1;
        const lx10 = wPts[i + 1][0] + nx1 * sgn * w0, lz10 = wPts[i + 1][1] + nz1 * sgn * w0;
        const lx11 = wPts[i + 1][0] + nx1 * sgn * w1, lz11 = wPts[i + 1][1] + nz1 * sgn * w1;
        const p00 = [lx00, yAt(lx00, lz00, t, wPts[i][2]) + 0.072, lz00];
        const p01 = [lx01, yAt(lx01, lz01, t, wPts[i][2]) + 0.072, lz01];
        const p10 = [lx10, yAt(lx10, lz10, t1, wPts[i + 1][2]) + 0.072, lz10];
        const p11 = [lx11, yAt(lx11, lz11, t1, wPts[i + 1][2]) + 0.072, lz11];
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
    const v0 = [g0[0], yAt(g0[0], g0[1], 0.15, g0[2]) + 0.072, g0[1]];
    const v1 = [g1[0], yAt(g1[0], g1[1], 0.55, g1[2]) + 0.072, g1[1]];
    const v2 = [g2[0], yAt(g2[0], g2[1], 0.55, g2[2]) + 0.072, g2[1]];
    mbDet.mat(5, 222, 0, 0).color(0.11, 0.56, 0.34, 1);
    addUpTriWorld(mbDet, v0, v1, v2);
  }

  // Cono / bolardo naranja-blanco FIA en la punta de separación (izquierda=pista, derecha=boxes)
  if (Array.isArray(pit.bollardPos) && pit.bollardPos.length >= 2) {
    const [bx, bz, byWp] = pit.bollardPos;
    const by = yAt(bx, bz, 0.15, byWp) + 0.07;
    mbDet.mat(5).color(0.15, 0.16, 0.18);
    mbDet.cyl(bx, by, bz, 0.14, by + 0.05, 0.12, 8, true, true);
    mbDet.mat(5).color(0.96, 0.30, 0.06);
    mbDet.cyl(bx, by + 0.05, bz, 0.072, by + 0.34, 0.068, 8, true, true);
    mbDet.mat(5).color(0.96, 0.96, 0.96);
    mbDet.cyl(bx, by + 0.34, bz, 0.068, by + 0.54, 0.064, 8, true, true);
    mbDet.mat(5).color(0.96, 0.30, 0.06);
    mbDet.cyl(bx, by + 0.54, bz, 0.064, by + 0.80, 0.058, 8, true, true);
  }

  if (useSurfTex && mbAsph.ni > 0) {
    addTexturedProceduralBatch(mbAsph, "asphalt", 7, 1e9, set);
  } else if (mbAsph.ni > 0) {
    set.add(mbAsph.upload(), 0, 5);
  }
  if (mbDet.ni > 0) set.add(mbDet.upload(), 0, 5);
}

/**
 * Renderiza la salida de boxes en coordenadas reales de mundo (pit.exitWaypoints) sin pliegues
 * cuando la salida rodea por el interior una horquilla cerrada (ej. La Source en Spa).
 * @param {object} pit - Bloque trk.pit con exitWaypoints y exitRoadWidth.
 * @param {object} set - RenderSet destino.
 * @param {object} ctx - Contexto del circuito (trackPos, hfAt).
 * @returns {void}
 */
function buildWorldPitExit(pit, set, ctx) {
  if (!pit || !Array.isArray(pit.exitWaypoints) || pit.exitWaypoints.length < 2) return;
  const { trackPos, hfAt } = ctx;
  const pos = new Float64Array(5);
  trackPos(pit.laneS1 ?? 0, 0, pos);
  const yStart = pos[1];
  trackPos(pit.exitS ?? 0, 0, pos);
  const yEnd = pos[1];

  const yAt = (x, z, tHint = 0.5, wpY = null) => {
    if (Number.isFinite(wpY)) return wpY;
    if (typeof hfAt === "function") {
      const hy = hfAt(x, z);
      if (Number.isFinite(hy)) return hy;
    }
    return yStart + (yEnd - yStart) * tHint;
  };

  const wPts = samplePitEntrySpline(pit.exitWaypoints, 5);
  const n = wPts.length;
  const halfW = (pit.exitRoadWidth || 8.5) * 0.5;
  const side = pit.side < 0 ? -1 : 1;
  const useSurfTex = typeof addTexturedProceduralBatch === "function" && !!set;

  const mbAsph = new MeshBuilder(1024);
  const mbDet = new MeshBuilder(1024);
  mbAsph.mat(useSurfTex ? 1 : 5, 242, 0, 0).color(
    useSurfTex ? 0.185 : 0.16,
    useSurfTex ? 0.192 : 0.168,
    useSurfTex ? 0.200 : 0.18,
    1,
  );

  const outerWallPath = [];
  let cumDist = 0;
  for (let i = 0; i < n; i++) {
    const pPrev = wPts[Math.max(0, i - 1)];
    const pNext = wPts[Math.min(n - 1, i + 1)];
    const dx = pNext[0] - pPrev[0];
    const dz = pNext[1] - pPrev[1];
    const len = Math.hypot(dx, dz) || 1;
    const nx = (-dz / len) * side;
    const nz = (dx / len) * side;
    const t = i / Math.max(1, n - 1);

    // Muro exterior limpio acompañando la salida hasta antes de la incorporación (t <= 0.86)
    if (t <= 0.86) {
      const ox = wPts[i][0] + nx * (halfW + 0.55);
      const oz = wPts[i][1] + nz * (halfW + 0.55);
      outerWallPath.push([ox, yAt(ox, oz, t, wPts[i][2]) + 0.45, oz]);
    }

    if (i < n - 1) {
      const segLen = Math.hypot(wPts[i + 1][0] - wPts[i][0], wPts[i + 1][1] - wPts[i][1]);
      const v0 = cumDist / 4.2;
      const v1 = (cumDist + segLen) / 4.2;
      cumDist += segLen;

      const pNext2 = wPts[Math.min(n - 1, i + 2)];
      const dx1 = pNext2[0] - wPts[i][0];
      const dz1 = pNext2[1] - wPts[i][1];
      const l1 = Math.hypot(dx1, dz1) || 1;
      const nx1 = (-dz1 / l1) * side;
      const nz1 = (dx1 / l1) * side;
      const t1 = (i + 1) / Math.max(1, n - 1);

      const axIn = wPts[i][0] - nx * halfW, azIn = wPts[i][1] - nz * halfW;
      const axOut = wPts[i][0] + nx * halfW, azOut = wPts[i][1] + nz * halfW;
      const bxIn = wPts[i + 1][0] - nx1 * halfW, bzIn = wPts[i + 1][1] - nz1 * halfW;
      const bxOut = wPts[i + 1][0] + nx1 * halfW, bzOut = wPts[i + 1][1] + nz1 * halfW;

      const aIn = [axIn, yAt(axIn, azIn, t, wPts[i][2]) + 0.055, azIn];
      const aOut = [axOut, yAt(axOut, azOut, t, wPts[i][2]) + 0.055, azOut];
      const bIn = [bxIn, yAt(bxIn, bzIn, t1, wPts[i + 1][2]) + 0.055, bzIn];
      const bOut = [bxOut, yAt(bxOut, bzOut, t1, wPts[i + 1][2]) + 0.055, bzOut];
      const uW = (halfW * 2) / 4.2;
      addUpTriWorld(mbAsph, aIn, bIn, bOut, [0, v0], [0, v1], [uW, v1]);
      addUpTriWorld(mbAsph, aIn, bOut, aOut, [0, v0], [uW, v1], [uW, v0]);

      // Líneas laterales de salida (blanca exterior + línea continua de incorporación interior)
      mbDet.mat(5, 228, 0, 0).color(0.86, 0.86, 0.82, 1);
      for (const sgn of [-1, 1]) {
        const w0 = halfW - 0.34;
        const w1 = halfW - 0.10;
        const lx00 = wPts[i][0] + nx * sgn * w0, lz00 = wPts[i][1] + nz * sgn * w0;
        const lx01 = wPts[i][0] + nx * sgn * w1, lz01 = wPts[i][1] + nz * sgn * w1;
        const lx10 = wPts[i + 1][0] + nx1 * sgn * w0, lz10 = wPts[i + 1][1] + nz1 * sgn * w0;
        const lx11 = wPts[i + 1][0] + nx1 * sgn * w1, lz11 = wPts[i + 1][1] + nz1 * sgn * w1;
        const p00 = [lx00, yAt(lx00, lz00, t, wPts[i][2]) + 0.072, lz00];
        const p01 = [lx01, yAt(lx01, lz01, t, wPts[i][2]) + 0.072, lz01];
        const p10 = [lx10, yAt(lx10, lz10, t1, wPts[i + 1][2]) + 0.072, lz10];
        const p11 = [lx11, yAt(lx11, lz11, t1, wPts[i + 1][2]) + 0.072, lz11];
        addUpTriWorld(mbDet, p00, p10, p11);
        addUpTriWorld(mbDet, p00, p11, p01);
      }
    }
  }

  if (outerWallPath.length >= 2) {
    mbDet.mat(5).color(0.76, 0.77, 0.78).sweep(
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

  if (useSurfTex && mbAsph.ni > 0) {
    addTexturedProceduralBatch(mbAsph, "asphalt", 7, 1e9, set);
  } else if (mbAsph.ni > 0) {
    set.add(mbAsph.upload(), 0, 5);
  }
  if (mbDet.ni > 0) set.add(mbDet.upload(), 0, 5);
}
