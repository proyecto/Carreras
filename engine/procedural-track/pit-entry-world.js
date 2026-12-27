"use strict";
/**
 * engine/procedural-track/pit-entry-world.js
 * Renderizador pasivo de los corredores 3D de entrada y salida de boxes calculados en Python.
 *
 * Responsabilidad Única (SRP):
 * - Dibujar las mallas de asfalto texturizado, líneas laterales y muros siguiendo literalmente
 *   los puntos 3D [x, z, y, inW, outW, innerWall, outerWall] generados por osm_pit_extractor.py.
 * - Dibujar el triángulo verde FIA (pit.greenTriangle) y el cono de separación (pit.bollardPos).
 */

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
 * Renderiza un corredor de entrada o salida de boxes siguiendo exactamente los datos de Python.
 * @param {Array<number[]>} wPts - Puntos [x, z, y, inW, outW, innerWall, outerWall].
 * @param {number} side - Lado del pit lane (+1 derecha, -1 izquierda).
 * @param {number} defaultHalfW - Semiancho de respaldo si un punto no incluye inW/outW.
 * @param {object} set - RenderSet destino.
 * @param {object} [ctx] - Contexto opcional con hfAt de respaldo.
 * @param {object} [bridge] - Empalme opcional { pit, joinS, atStart } para coser sin huecos al pit lane.
 * @returns {void}
 */
function renderWorldPitCorridor(wPts, side, defaultHalfW, set, ctx = {}, bridge = null) {
  if (!Array.isArray(wPts) || wPts.length < 2) return;
  const { hfAt } = ctx;
  const n = wPts.length;
  const useSurfTex = typeof addTexturedProceduralBatch === "function" && !!set;

  const mbAsph = new MeshBuilder(1024);
  const mbDet = new MeshBuilder(1024);
  mbAsph.mat(useSurfTex ? 1 : 5, 242, 0, 0).color(
    useSurfTex ? 0.185 : 0.16,
    useSurfTex ? 0.192 : 0.168,
    useSurfTex ? 0.200 : 0.18,
    1,
  );

  const yOf = (p) => {
    if (Number.isFinite(p[2])) return p[2];
    return typeof hfAt === "function" ? hfAt(p[0], p[1]) : 0;
  };
  const inWOf = (p) => (Number.isFinite(p[3]) ? p[3] : defaultHalfW);
  const outWOf = (p) => (Number.isFinite(p[4]) ? p[4] : defaultHalfW);

  let firstIn = null, firstOut = null, lastIn = null, lastOut = null;

  // Segmentos contiguos de muros interiores y exteriores dictados por Python
  const wallRuns = [];
  let curInRun = [];
  let curOutRun = [];
  const flushRun = (run) => {
    if (run.length >= 2) wallRuns.push(run);
    return [];
  };

  let cumDist = 0;
  for (let i = 0; i < n; i++) {
    const pPrev = wPts[Math.max(0, i - 1)];
    const pNext = wPts[Math.min(n - 1, i + 1)];
    const dx = pNext[0] - pPrev[0];
    const dz = pNext[1] - pPrev[1];
    const len = Math.hypot(dx, dz) || 1;
    const nx = (-dz / len) * side;
    const nz = (dx / len) * side;
    const yi = yOf(wPts[i]);
    const inW = inWOf(wPts[i]);
    const outW = outWOf(wPts[i]);

    const hasInWall = wPts[i].length >= 6 ? !!wPts[i][5] : false;
    const hasOutWall = wPts[i].length >= 7 ? !!wPts[i][6] : true;
    if (hasInWall) {
      curInRun.push([wPts[i][0] - nx * (inW + 0.35), yi + 0.45, wPts[i][1] - nz * (inW + 0.35)]);
    } else {
      curInRun = flushRun(curInRun);
    }
    if (hasOutWall) {
      curOutRun.push([wPts[i][0] + nx * (outW + 0.45), yi + 0.45, wPts[i][1] + nz * (outW + 0.45)]);
    } else {
      curOutRun = flushRun(curOutRun);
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
      const y1 = yOf(wPts[i + 1]);
      const inW1 = inWOf(wPts[i + 1]);
      const outW1 = outWOf(wPts[i + 1]);

      const aIn = [wPts[i][0] - nx * inW, yi + 0.055, wPts[i][1] - nz * inW];
      const aOut = [wPts[i][0] + nx * outW, yi + 0.055, wPts[i][1] + nz * outW];
      const bIn = [wPts[i + 1][0] - nx1 * inW1, y1 + 0.055, wPts[i + 1][1] - nz1 * inW1];
      const bOut = [wPts[i + 1][0] + nx1 * outW1, y1 + 0.055, wPts[i + 1][1] + nz1 * outW1];
      if (i === 0) { firstIn = aIn; firstOut = aOut; }
      if (i === n - 2) { lastIn = bIn; lastOut = bOut; }
      const uW = (inW + outW) / 4.2;
      const uW1 = (inW1 + outW1) / 4.2;
      addUpTriWorld(mbAsph, aIn, bIn, bOut, [0, v0], [0, v1], [uW1, v1]);
      addUpTriWorld(mbAsph, aIn, bOut, aOut, [0, v0], [uW1, v1], [uW, v0]);

      // Líneas blancas laterales pegadas a ambos bordes del corredor
      mbDet.mat(5, 228, 0, 0).color(0.85, 0.85, 0.81, 1);
      for (const [s0, s1, s0b, s1b] of [
        [-inW + 0.10, -inW + 0.34, -inW1 + 0.10, -inW1 + 0.34],
        [outW - 0.34, outW - 0.10, outW1 - 0.34, outW1 - 0.10],
      ]) {
        const p00 = [wPts[i][0] + nx * s0, yi + 0.072, wPts[i][1] + nz * s0];
        const p01 = [wPts[i][0] + nx * s1, yi + 0.072, wPts[i][1] + nz * s1];
        const p10 = [wPts[i + 1][0] + nx1 * s0b, y1 + 0.072, wPts[i + 1][1] + nz1 * s0b];
        const p11 = [wPts[i + 1][0] + nx1 * s1b, y1 + 0.072, wPts[i + 1][1] + nz1 * s1b];
        addUpTriWorld(mbDet, p00, p10, p11);
        addUpTriWorld(mbDet, p00, p11, p01);
      }
    }
  }
  flushRun(curInRun);
  flushRun(curOutRun);

  // Puente de cosido continuo entre la sección transversal exacta del pit lane y el corredor 3D
  if (bridge && bridge.pit && Number.isFinite(bridge.joinS) && typeof trackPos === "function") {
    const cIn = bridge.atStart ? firstIn : lastIn;
    const cOut = bridge.atStart ? firstOut : lastOut;
    if (cIn && cOut) {
      const pIn = new Float64Array(5);
      const pOut = new Float64Array(5);
      const wallD = bridge.pit.wallD || 8.0;
      const outerD = bridge.pit.outerD || wallD + 12.0;
      trackPos(bridge.joinS, side * wallD, pIn);
      trackPos(bridge.joinS, side * outerD, pOut);
      const laneIn = [pIn[0], pIn[1] + 0.058, pIn[2]];
      const laneOut = [pOut[0], pOut[1] + 0.058, pOut[2]];
      const uW = Math.max(1, (outerD - wallD) / 4.2);
      addUpTriWorld(mbAsph, laneIn, cIn, cOut, [0, 0], [0, 1], [uW, 1]);
      addUpTriWorld(mbAsph, laneIn, cOut, laneOut, [0, 0], [uW, 1], [uW, 0]);
    }
  }

  for (const run of wallRuns) {
    mbDet.mat(5).color(0.78, 0.79, 0.80).sweep(
      run,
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

/**
 * Renderiza la entrada a boxes, el triángulo verde FIA y el bolardo de separación.
 * @param {object} pit - Bloque trk.pit generado por osm_pit_extractor.py.
 * @param {object} set - RenderSet destino.
 * @param {object} ctx - Contexto del circuito (hfAt).
 * @returns {void}
 */
function buildWorldPitEntry(pit, set, ctx) {
  if (!pit || !Array.isArray(pit.entryWaypoints) || pit.entryWaypoints.length < 2) return;
  const side = pit.side < 0 ? -1 : 1;
  renderWorldPitCorridor(
    pit.entryWaypoints,
    side,
    (pit.entryRoadWidth || 9.5) * 0.5,
    set,
    ctx,
    { pit, joinS: pit.laneS0, atStart: false },
  );

  const mbDet = new MeshBuilder(256);
  const yOf = (p) => (Number.isFinite(p[2]) ? p[2] : typeof ctx.hfAt === "function" ? ctx.hfAt(p[0], p[1]) : 0);

  if (Array.isArray(pit.greenTriangle) && pit.greenTriangle.length === 3) {
    const [g0, g1, g2] = pit.greenTriangle;
    mbDet.mat(5, 222, 0, 0).color(0.11, 0.56, 0.34, 1);
    addUpTriWorld(
      mbDet,
      [g0[0], yOf(g0) + 0.072, g0[1]],
      [g1[0], yOf(g1) + 0.072, g1[1]],
      [g2[0], yOf(g2) + 0.072, g2[1]],
    );
  }
  if (Array.isArray(pit.bollardPos) && pit.bollardPos.length >= 2) {
    const [bx, bz] = pit.bollardPos;
    const by = yOf(pit.bollardPos) + 0.07;
    mbDet.mat(5).color(0.15, 0.16, 0.18);
    mbDet.cyl(bx, by, bz, 0.14, by + 0.05, 0.12, 8, true, true);
    mbDet.mat(5).color(0.96, 0.30, 0.06);
    mbDet.cyl(bx, by + 0.05, bz, 0.072, by + 0.34, 0.068, 8, true, true);
    mbDet.mat(5).color(0.96, 0.96, 0.96);
    mbDet.cyl(bx, by + 0.34, bz, 0.068, by + 0.54, 0.064, 8, true, true);
    mbDet.mat(5).color(0.96, 0.30, 0.06);
    mbDet.cyl(bx, by + 0.54, bz, 0.064, by + 0.80, 0.058, 8, true, true);
  }
  if (mbDet.ni > 0) set.add(mbDet.upload(), 0, 5);
}

/**
 * Renderiza la salida de boxes siguiendo literalmente pit.exitWaypoints generado por Python.
 * @param {object} pit - Bloque trk.pit generado por osm_pit_extractor.py.
 * @param {object} set - RenderSet destino.
 * @param {object} ctx - Contexto del circuito (hfAt).
 * @returns {void}
 */
function buildWorldPitExit(pit, set, ctx) {
  if (!pit || !Array.isArray(pit.exitWaypoints) || pit.exitWaypoints.length < 2) return;
  const side = pit.side < 0 ? -1 : 1;
  renderWorldPitCorridor(
    pit.exitWaypoints,
    side,
    (pit.exitRoadWidth || 9.0) * 0.5,
    set,
    ctx,
    { pit, joinS: pit.laneS1, atStart: true },
  );
}
