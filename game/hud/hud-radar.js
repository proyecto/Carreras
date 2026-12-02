"use strict";
// Panel horizontal compacto del HUD (próxima curva, radar de trazada y minimapa)
const _HR_CFG =
  typeof ConfigLoader !== "undefined"
    ? ConfigLoader.get("__CFG_GAME_HUD_HUD_RADAR", "../../config/game/hud/hud-radar.json")
    : (typeof window !== "undefined" && /** @type {any} */ (window).__CFG_GAME_HUD_HUD_RADAR) ||
      (typeof require === "function"
        ? (() => { try { return require("../../config/game/hud/hud-radar.json"); } catch { return {}; } })()
        : {});
function _hrV(path, fb) {
  return typeof ConfigLoader !== "undefined" ? ConfigLoader.val(_HR_CFG, path, fb) : fb;
}
function hudDrawWideMinimap(m, W, Hh, trk, curM, curTrackS, rivals) {
    const H = HUD;
    const xS1 = Math.round(W * _hrV("hudRadar.col1Ratio", 0.36));
    const xS2 = Math.round(W * _hrV("hudRadar.col2Ratio", 0.68));
    const padX = Math.round(Hh * 0.14);
    const fSm = Math.max(9, Math.round(Hh * 0.14));
    const fMd = Math.max(11, Math.round(Hh * 0.18));
    const fLg = Math.max(13, Math.round(Hh * 0.22));
    const fmtT = (sec) => {
      if (sec < 0) return "-:--.--";
      const cs = Math.min(59999, Math.round(sec * 100));
      const mn = (cs / 6000) | 0,
        sc = ((cs / 100) | 0) % 60,
        cc = cs % 100;
      return `${mn}:${sc < 10 ? "0" : ""}${sc}.${cc < 10 ? "0" : ""}${cc}`;
    };

    // Columna 1: Siguiente curva y nombre
    const corners =
      trk.corners && trk.corners.length
        ? trk.corners
        : (trk.spec && trk.spec.corners) || [];
    let cInfo = null,
      cDist = 0,
      inC = false;
    for (let ci = 0; ci < corners.length; ci++) {
      const c = corners[ci],
        s0 = c.s0 !== undefined ? c.s0 : c.s,
        s1 = c.s1 !== undefined ? c.s1 : s0 + 30;
      if (
        s0 !== undefined &&
        (s0 <= s1
          ? curTrackS >= s0 - 6 && curTrackS <= s1 + 6
          : curTrackS >= s0 - 6 || curTrackS <= s1 + 6)
      ) {
        cInfo = c;
        inC = true;
        break;
      }
    }
    if (!cInfo) {
      let minD = 1e9;
      for (let ci = 0; ci < corners.length; ci++) {
        const c = corners[ci],
          s0 = c.s0 !== undefined ? c.s0 : c.s;
        if (s0 === undefined) continue;
        const d = (s0 - curTrackS + trk.L) % trk.L;
        if (d < minD) {
          minD = d;
          cInfo = c;
          cDist = d;
        }
      }
    }
    m.textBaseline = "top";
    m.font = `700 ${fSm}px "Helvetica Neue",Helvetica,Arial,sans-serif`;
    m.fillStyle = inC ? "#ff5a36" : "rgba(255,255,255,0.6)";
    m.fillText(inC ? "EN CURVA" : "PRÓXIMA CURVA", padX, Math.round(Hh * 0.1));

    const cName = cInfo ? cInfo.name || cInfo.id || "Curva" : "Recta";
    let cDir = cInfo && cInfo.dir ? cInfo.dir : 0;
    if (!cDir && cInfo && trk.k) {
      const stepDs = trk.ds || 1;
      const sMid = Math.floor(
        (((cInfo.s0 !== undefined ? cInfo.s0 : cInfo.s) || 0) / stepDs) % trk.N,
      );
      const kVal = trk.k[sMid < 0 ? sMid + trk.N : sMid] || 0;
      if (Math.abs(kVal) > 0.001) cDir = kVal > 0 ? 1 : -1;
    }
    const dirTxt = cDir ? (cDir < 0 ? "↰ IZQ" : "↱ DER") : "";
    m.font = `700 ${fLg}px "Helvetica Neue",Helvetica,Arial,sans-serif`;
    m.fillStyle = "#ffffff";
    m.fillText(cName, padX, Math.round(Hh * 0.3), xS1 - padX * 2);

    m.font = `600 ${fMd}px "Helvetica Neue",Helvetica,Arial,sans-serif`;
    m.fillStyle = "#facc15";
    const subC = inC
      ? dirTxt || "EN CURVA"
      : `${dirTxt ? dirTxt + " · " : ""}a ${Math.round(cDist)} m`;
    m.fillText(subC.trim(), padX, Math.round(Hh * 0.62), xS1 - padX * 2);

    // Columna 2: Gráfica radar de la próxima curva (heading-up)
    const radPad = Math.round(Hh * 0.1);
    const radarX = xS1 + radPad;
    const radarY = radPad;
    const radarW = xS2 - xS1 - radPad * 2;
    const radarH = Hh - radPad * 2;
    m.save();
    m.beginPath();
    m.roundRect(radarX, radarY, radarW, radarH, Math.round(Hh * 0.08));
    m.fillStyle = "rgba(7, 11, 17, 0.88)";
    m.fill();
    m.lineWidth = 1;
    m.strokeStyle = "rgba(255, 255, 255, 0.14)";
    m.stroke();
    m.clip();

    const rcx = radarX + radarW * 0.5;
    const rcy = radarY + radarH * 0.82;
    const rScale = (radarH * 0.72) / _hrV("hudRadar.radarRangeM", 160.0);

    // Arcos guía de distancia
    m.strokeStyle = "rgba(255, 255, 255, 0.08)";
    m.lineWidth = 1;
    for (const distM of _hrV("hudRadar.radarGuideArcsM", [50, 100, 150])) {
      m.beginPath();
      m.arc(rcx, rcy, distM * rScale, Math.PI, 0, false);
      m.stroke();
    }

    // Proyección de la carretera delante del coche
    if (trk.N > 2 && trk.x && trk.z) {
      const stepDs = trk.ds || 1;
      const i0 = ((Math.floor(curM / stepDs) % trk.N) + trk.N) % trk.N;
      const i1 = (i0 + Math.max(1, Math.round(_hrV("hudRadar.headingLookM", 12.0) / stepDs))) % trk.N;
      const fx = trk.x[i1] - trk.x[i0],
        fz = trk.z[i1] - trk.z[i0];
      const fLen = Math.hypot(fx, fz) || 1;
      const ux = fx / fLen,
        uz = fz / fLen;
      const rx = -uz,
        rz = ux;
      const x0 = trk.x[i0],
        z0 = trk.z[i0];

      m.beginPath();
      const projMax = _hrV("hudRadar.projectionMaxM", 180.0);
      const projStep = _hrV("hudRadar.projectionStepM", 6.0);
      for (let distM = 0; distM <= projMax; distM += projStep) {
        const idx = (i0 + Math.round(distM / stepDs)) % trk.N;
        const dx = trk.x[idx] - x0,
          dz = trk.z[idx] - z0;
        const px = rcx + (dx * rx + dz * rz) * rScale;
        const py = rcy - (dx * ux + dz * uz) * rScale;
        if (distM === 0) m.moveTo(px, py);
        else m.lineTo(px, py);
      }
      m.lineCap = "round";
      m.lineJoin = "round";
      m.lineWidth = Math.max(4, Math.round(Hh * 0.07));
      m.strokeStyle = "rgba(255, 255, 255, 0.22)";
      m.stroke();
      m.lineWidth = Math.max(1.5, Math.round(Hh * 0.025));
      m.strokeStyle = "#facc15";
      m.stroke();
    }

    // Triángulo del coche
    m.beginPath();
    m.moveTo(rcx, rcy - 4);
    m.lineTo(rcx - 3.5, rcy + 3);
    m.lineTo(rcx + 3.5, rcy + 3);
    m.closePath();
    m.fillStyle = "#ff5a36";
    m.fill();
    m.restore();

    // Columna 3: Posición en el minimapa (jugador + rivales)
    const [cX, cZ, midX, midZ, sc] = H.mapTrans;
    if (sc > 0) {
      for (const rv of rivals) {
        if (!rv.veh) continue;
        m.beginPath();
        m.arc(
          cX + (rv.veh.x - midX) * sc,
          cZ + (rv.veh.z - midZ) * sc,
          Math.max(2.5, Hh * 0.035),
          0,
          TAU,
        );
        m.fillStyle = rv.col || "#38bdf8";
        m.fill();
      }
      if (typeof GS !== "undefined") {
        m.beginPath();
        m.arc(
          cX + (GS.cx - midX) * sc,
          cZ + (GS.cz - midZ) * sc,
          Math.max(3.5, Hh * 0.048),
          0,
          TAU,
        );
        m.fillStyle = "#ff5a36";
        m.fill();
        m.lineWidth = 1.5;
        m.strokeStyle = "#ffffff";
        m.stroke();
      }
    }
    return;
}
