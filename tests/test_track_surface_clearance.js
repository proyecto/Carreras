"use strict";
/**
 * tests/test_track_surface_clearance.js
 * Validador de soporte físico 3D para superficies transitables de circuitos.
 *
 * Responsabilidad Única (SRP):
 * - Verificar que ningún coche ni objeto sólido pueda hundirse por debajo de una
 *   calzada en el suelo (pista principal, escapatorias interiores, recta de boxes
 *   y corredores 3D de entrada/salida de boxes).
 * - Comprobar que los corredores 3D de boxes con muros generan colisionadores
 *   sólidos en TRK.pitWallSegs.
 */

const fs = require("fs");
const path = require("path");
const vm = require("vm");

/**
 * Carga el entorno mínimo de simulación espacial (trackBuild, trackPos, hfAt, PitSystem).
 * @param {string} root - Ruta raíz del repositorio.
 * @returns {object} Contexto VM inicializado.
 */
function createSpatialVm(root) {
  const ctx = {
    window: {},
    Float32Array,
    Uint32Array,
    Uint16Array,
    Int32Array,
    Float64Array,
    Uint8Array,
    Map,
    Set,
    Math,
    console,
  };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  const files = [
    "engine/math.js",
    "game/registry.js",
    "engine/track-factory.js",
    "engine/track-props-builder.js",
    "engine/ac-track-ground.js",
    "engine/ac-track-queries.js",
    "engine/ac-track-runtime.js",
    "game/pit/pit-geometry.js",
    "game/pit-system.js",
  ];
  for (const rel of files) {
    vm.runInContext(fs.readFileSync(path.join(root, rel), "utf8"), ctx);
  }
  return ctx;
}

/**
 * Ejecuta la suite de validación de soporte físico 3D sobre todos los circuitos del manifest.
 * @returns {{ passed: number, failed: number }} Conteo de aserciones superadas y fallidas.
 */
function runTrackSurfaceClearanceSuite() {
  console.log("\n--- [TEST SUITE] Soporte Físico 3D de Calzadas y Boxes ---");
  let passed = 0;
  let failed = 0;

  const assert = (cond, msg) => {
    if (cond) passed++;
    else {
      failed++;
      console.error(`  ❌ FALLO: ${msg}`);
    }
  };

  const root = path.resolve(__dirname, "..");
  const manifest = JSON.parse(
    fs.readFileSync(path.join(root, "models/tracks/manifest.json"), "utf8"),
  );
  const ctx = createSpatialVm(root);
  const pOut = new Float64Array(5);

  for (const entry of manifest) {
    const spec = JSON.parse(
      fs.readFileSync(path.join(root, entry.json), "utf8"),
    );
    const track = ctx.TrackFactory.createFromSpec(spec);
    const trk = ctx.trackBuild(track);
    ctx.TRK = trk;
    const n = trk.N;
    const ds = trk.ds || 4;
    const totalL = trk.L;

    // 1. Calzada principal y escapatorias interiores: hfAt nunca por debajo del asfalto/arcén
    let worstRoadSink = 0;
    let worstRoadS = 0;
    let worstRunoffSink = 0;
    let worstRunoffS = 0;
    const stride = Math.max(1, Math.floor(n / 180));
    for (let i = 0; i < n; i += stride) {
      const s = i * ds;
      const rL = trk.roadL ? trk.roadL[i] : trk.hw;
      const rR = trk.roadR ? trk.roadR[i] : trk.hw;
      const bL = trk.barL ? trk.barL[i] : rL + 4;
      const bR = trk.barR ? trk.barR[i] : rR + 4;
      const bk = trk.bank ? Math.abs(trk.bank[i]) : 0;

      for (const d of [0, -rL * 0.85, rR * 0.85]) {
        ctx.trackPos(s, d, pOut);
        const gy = ctx.hfAt(pOut[0], pOut[2], i);
        const expectedMin = pOut[1] - bk * Math.abs(d);
        const sink = expectedMin - gy;
        if (sink > worstRoadSink) {
          worstRoadSink = sink;
          worstRoadS = s;
        }
      }
      for (const [d, bStyleArr] of [
        [-(rL + (bL - rL) * 0.6), trk.barrierStyleL],
        [rR + (bR - rR) * 0.6, trk.barrierStyleR],
      ]) {
        if (bStyleArr && bStyleArr[i] === "none") continue;
        ctx.trackPos(s, d, pOut);
        if (ctx.isInsidePitCorridor(pOut[0], pOut[2])) continue;
        const locQ = new Float64Array(12);
        locQ[0] = pOut[0];
        locQ[1] = pOut[2];
        ctx.trackLocateQ(-1, locQ);
        const li0 = locQ[4] | 0;
        const li1 = (li0 + 1) % n;
        const lf = locQ[5];
        const projY = trk.y[li0] + (trk.y[li1] - trk.y[li0]) * lf;
        const gy = ctx.hfAt(pOut[0], pOut[2]);
        const expectedMin = Math.min(pOut[1], projY) - bk * Math.abs(d);
        const sink = expectedMin - gy;
        if (sink > worstRunoffSink) {
          worstRunoffSink = sink;
          worstRunoffS = s;
        }
      }
    }
    assert(
      worstRoadSink <= 0.15,
      `[${spec.id}] Ningún coche se hunde bajo la calzada principal (peor hundimiento: ${worstRoadSink.toFixed(2)} m en s=${worstRoadS.toFixed(0)} m)`,
    );
    assert(
      worstRunoffSink <= 0.25,
      `[${spec.id}] Ningún coche se hunde bajo las escapatorias interiores (peor hundimiento: ${worstRunoffSink.toFixed(2)} m en s=${worstRunoffS.toFixed(0)} m)`,
    );

    // 2. Recta de boxes (laneS0..laneS1): hfAt nunca por debajo del asfalto visual de boxes
    const pit = spec.pit;
    if (
      pit &&
      Number.isFinite(pit.laneS0) &&
      Number.isFinite(pit.laneS1) &&
      totalL > 0
    ) {
      const side = pit.side < 0 ? -1 : 1;
      const wallD = pit.wallD || 10;
      const outerD = pit.outerD || wallD + 14;
      const laneSpan = (((pit.laneS1 - pit.laneS0) % totalL) + totalL) % totalL;
      const steps = Math.max(8, Math.ceil(laneSpan / 12));
      let worstPitSink = 0;
      let worstPitS = 0;
      for (let k = 1; k < steps; k++) {
        const s = (pit.laneS0 + (laneSpan * k) / steps) % totalL;
        for (const dAbs of [(wallD + outerD) * 0.5, pit.boxD || outerD - 3.2]) {
          ctx.trackPos(s, side * dAbs, pOut);
          if (ctx.isInsidePitCorridor(pOut[0], pOut[2])) continue;
          const gy = ctx.hfAt(pOut[0], pOut[2]);
          const sink = pOut[1] - gy;
          if (sink > worstPitSink) {
            worstPitSink = sink;
            worstPitS = s;
          }
        }
      }
      assert(
        worstPitSink <= 0.15,
        `[${spec.id}] Ningún coche se hunde bajo el asfalto del pit lane (peor hundimiento: ${worstPitSink.toFixed(2)} m en s=${worstPitS.toFixed(0)} m)`,
      );

      // 3. Corredores 3D de entrada/salida de boxes: soporte físico y muros sólidos
      for (const [label, wps] of [
        ["entryWaypoints", pit.entryWaypoints],
        ["exitWaypoints", pit.exitWaypoints],
      ]) {
        if (!Array.isArray(wps) || wps.length < 2) continue;
        let worstWpSink = 0;
        let worstWpIdx = -1;
        let hasWallFlag = false;
        for (let k = 0; k < wps.length; k++) {
          const wp = wps[k];
          if (wp[5] || wp[6]) hasWallFlag = true;
          if (!Number.isFinite(wp[2])) continue;
          const gy = ctx.hfAt(wp[0], wp[1]);
          const sink = wp[2] - gy;
          if (sink > worstWpSink) {
            worstWpSink = sink;
            worstWpIdx = k;
          }
        }
        assert(
          worstWpSink <= 0.25,
          `[${spec.id}] Ningún coche se hunde en ${label} (peor hundimiento: ${worstWpSink.toFixed(2)} m en nodo #${worstWpIdx})`,
        );
        if (hasWallFlag) {
          assert(
            trk.pitWallSegs && trk.pitWallSegs.length >= 7,
            `[${spec.id}] ${label} tiene colisionadores sólidos de muro (TRK.pitWallSegs)`,
          );
        }
      }
    }
    console.log(`  ✓ ${spec.name.padEnd(28)} [soporte 3D OK]`);
  }

  console.log(
    `Resultado Soporte Físico 3D: ${passed} aserciones correctas, ${failed} fallos.`,
  );
  return { passed, failed };
}

if (require.main === module) {
  const res = runTrackSurfaceClearanceSuite();
  process.exit(res.failed > 0 ? 1 : 0);
}

module.exports = { runTrackSurfaceClearanceSuite };
