"use strict";
/**
 * game/pit/pit-geometry.js
 * Utilidades geométricas circulares, consultas de pit lane y asignación de cajones (stalls)
 * con buffers reutilizables para evitar asignaciones por frame en el bucle de física a 120 Hz.
 */
(() => {
  function normS(s, L) {
    if (!L || L <= 0) return 0;
    const r = s % L;
    return r < 0 ? r + L : r;
  }

  function circSpan(s0, s1, L) {
    let d = normS(s1, L) - normS(s0, L);
    if (d < 0) d += L;
    return d;
  }

  function circProgress(s, s0, s1, L) {
    const span = circSpan(s0, s1, L);
    if (span <= 1e-3) return -1;
    let off = normS(s, L) - normS(s0, L);
    if (off < 0) off += L;
    return off <= span ? off / span : -1;
  }

  function circSignedDist(fromS, toS, L) {
    let d = normS(toS, L) - normS(fromS, L);
    if (d > L * 0.5) d -= L;
    if (d < -L * 0.5) d += L;
    return d;
  }

  const _SPEC_OUT = { trk: null, pit: null, L: 0 };
  function getPitSpec(trk) {
    const t = trk || (typeof TRK !== "undefined" ? TRK : null);
    if (!t || !t.pit || typeof t.pit.entryS !== "number") return null;
    _SPEC_OUT.trk = t;
    _SPEC_OUT.pit = t.pit;
    _SPEC_OUT.L = t.L || (t.N && t.ds ? t.N * t.ds : 0);
    return _SPEC_OUT;
  }

  function getTeamStall(teamBoxIndex, trk) {
    const info = getPitSpec(trk);
    if (!info || info.L <= 0) return null;
    const pit = info.pit;
    const L = info.L;
    const side = pit.side < 0 ? -1 : 1;
    const wallD = pit.wallD || 8.0;
    const outerD = pit.outerD || wallD + 12.0;
    const innerD = pit.laneInnerD || wallD;
    const dStall = side * (typeof pit.boxD === "number" ? pit.boxD : Math.max(innerD + 2.8, outerD - 3.0));
    const laneD = side * ((innerD + outerD) * 0.5);
    const boxIdx = Math.max(0, teamBoxIndex | 0);
    let sStall;
    if (
      typeof pit.boxCount === "number" &&
      pit.boxCount > 0 &&
      typeof pit.boxStartS === "number" &&
      typeof pit.boxSpacing === "number"
    ) {
      sStall = normS(pit.boxStartS + (boxIdx % pit.boxCount) * pit.boxSpacing, L);
    } else {
      const span = Math.max(24, circSpan(pit.laneS0, pit.laneS1, L) - 24);
      const step = span / 15;
      sStall = normS(pit.laneS0 + 12 + (boxIdx % 15) * step, L);
    }
    return { boxIndex: boxIdx, s: sStall, d: dStall, side, laneD };
  }

  function getRivalStall(slotIdx, trk, veh) {
    if (veh && typeof veh.teamBoxIndex === "number") {
      return getTeamStall(veh.teamBoxIndex, trk);
    }
    const dedicated = getTeamStall((Math.max(0, slotIdx | 0)) + 1, trk);
    if (dedicated) return dedicated;
    return null;
  }

  const PitGeometry = {
    normS,
    circSpan,
    circProgress,
    circSignedDist,
    getPitSpec,
    getTeamStall,
    getRivalStall,
  };
  if (typeof window !== "undefined") window.PitGeometry = PitGeometry;
  if (typeof globalThis !== "undefined") globalThis.PitGeometry = PitGeometry;
})();
