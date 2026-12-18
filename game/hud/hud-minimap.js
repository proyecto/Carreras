"use strict";
// Renderizado del minimapa, curva y radar
const HUD_MINIMAP_CFG = (typeof window !== 'undefined' && window.__CFG_GAME_HUD_HUD_MINIMAP)
  || (typeof require === 'function' ? (() => { try { return require('../../config/game/hud/hud-minimap.json'); } catch { return {}; } })() : {});
const _hmC = HUD_MINIMAP_CFG.hudDrawMinimap || {};
function hudDrawMinimap() {
  const H = HUD,
    m = H.m,
    trk = typeof TRK !== "undefined" ? TRK : null;
  if (!H.cm || !m || !H.bgMap || !trk || trk.N < 2) return;
  const W = H.cm.width,
    Hh = H.cm.height,
    r = H.L[3];
  const curM = typeof VEH !== "undefined" ? VEH.s : 0;
  const curTrackS = ((curM % trk.L) + trk.L) % trk.L;

  const yS1 = Math.round(r * 0.9);
  const yS2 = Math.round(r * 1.42);

  m.clearRect(0, 0, W, Hh);
  m.drawImage(H.bgMap, 0, 0);

  // Datos de tiempos de vuelta
  const curLapSec =
    typeof LAP !== "undefined" && LAP[3] === 1 && typeof VEH !== "undefined"
      ? Math.max(0, VEH.time - LAP[0])
      : 0;
  const lastLapSec = typeof LAP !== "undefined" && LAP[1] > 0 ? LAP[1] : -1;
  const bestLapSec = typeof LAP !== "undefined" && LAP[2] > 0 ? LAP[2] : -1;
  const lapCount =
    typeof VEH !== "undefined" && VEH.laps !== undefined ? VEH.laps : 0;

  // Lista de rivales para minimapa (exclusivamente modelos reales)
  const rivals = [];
  if (typeof GAME !== "undefined" && GAME.rivalEnabled === false) {
    // Modo práctica en solitario: sin rivales
  } else if (
    typeof gridManagerInstance !== "undefined" &&
    gridManagerInstance.rivals &&
    gridManagerInstance.rivals.length
  ) {
    for (const rCar of gridManagerInstance.rivals) {
      if (rCar.veh) rivals.push(rCar);
    }
  } else if (
    typeof VEH_RIVAL !== "undefined" &&
    typeof CARS !== "undefined" &&
    CARS.rival
  ) {
    rivals.push({
      veh: VEH_RIVAL,
      name: CARS.rival.name || "RIVAL",
      col: CARS.rival.accent || "#38bdf8",
    });
  }

  // Modo horizontal compacto (pegado debajo del retrovisor: 3 columnas)
  // Modo horizontal compacto (pegado debajo del retrovisor: 3 columnas)
  if (W > Hh * 2 && typeof hudDrawWideMinimap === "function") {
    const isPov = typeof GS !== "undefined" && GS.cam === 3;
    const barH = isPov ? Math.max(28, Math.round(Hh * 0.30)) : 0;
    if (isPov) {
      m.save();
      const topH = Hh - barH;
      m.clearRect(0, 0, W, Hh);
      m.fillStyle = "#080c14";
      m.fillRect(0, 0, W, Hh);
      m.beginPath();
      m.rect(0, 0, W, topH);
      m.clip();
      m.scale(1, topH / Hh);
      if (H.bgMap) m.drawImage(H.bgMap, 0, 0, W, Hh);
      hudDrawWideMinimap(m, W, Hh, trk, curM, curTrackS, rivals);
      m.restore();
    } else {
      hudDrawWideMinimap(m, W, Hh, trk, curM, curTrackS, rivals);
    }
    // En vista POV (pantalla central del salpicadero): franja inferior integrada de DELTA + Telemetría de carrera
    if (isPov) {
      const rowH = Math.round(barH * 0.5);
      const by = Hh - barH;
      m.save();
      m.fillStyle = "rgba(6, 10, 18, 0.94)";
      m.fillRect(0, by, W, barH);
      m.strokeStyle = "rgba(148, 163, 184, 0.28)";
      m.lineWidth = 1;
      m.beginPath();
      m.moveTo(0, by + 0.5);
      m.lineTo(W, by + 0.5);
      m.moveTo(0, by + rowH + 0.5);
      m.lineTo(W, by + rowH + 0.5);
      m.stroke();

      // Compensación de aspect ratio para que el texto de la pantalla 3D salga 100% proporcionado y nítido
      const cssW = H.cm.clientWidth || W;
      const cssH = H.cm.clientHeight || Hh;
      const stretchX = Math.max(1.0, Math.min(2.6, (W / Hh) / Math.max(0.5, cssW / cssH)));
      const drawTxt = (text, x, y, sizePx, color, align) => {
        m.save();
        m.translate(x, y);
        m.scale(stretchX, 1);
        m.font = `800 ${sizePx}px "Helvetica Neue", Arial, sans-serif`;
        m.textBaseline = "middle";
        m.textAlign = align;
        m.fillStyle = color;
        m.fillText(text, 0, 0);
        m.restore();
      };

      // Fila 1: DELTA
      const dVal = typeof HUD !== "undefined" ? HUD.liveDelta : null;
      const hasD = dVal !== null && Number.isFinite(dVal);
      const fontSz = Math.max(10, Math.round(rowH * 0.64));
      const cy1 = by + rowH * 0.52;
      drawTxt("DELTA", Math.round(W * 0.025), cy1, fontSz, "#cbd5e1", "left");
      const tx = Math.round(W * 0.22);
      const tw = Math.round(W * 0.52);
      const th = Math.max(5, Math.round(rowH * 0.42));
      const ty = Math.round(cy1 - th * 0.5);
      m.fillStyle = "rgba(30, 41, 59, 0.9)";
      m.fillRect(tx, ty, tw, th);
      m.fillStyle = "rgba(226, 232, 240, 0.55)";
      m.fillRect(tx + Math.round(tw * 0.5) - 1, ty - 1, 2, th + 2);
      if (hasD) {
        const ratio = Math.min(1, Math.abs(dVal) / 2.0);
        const fw = Math.round(ratio * tw * 0.5);
        m.fillStyle = dVal <= 0 ? "#22c55e" : "#ef4444";
        m.fillRect(dVal <= 0 ? tx + Math.round(tw * 0.5) - fw : tx + Math.round(tw * 0.5), ty, fw, th);
      }
      const dCol = !hasD ? "#94a3b8" : dVal <= 0 ? "#4ade80" : "#f87171";
      const dTxt = hasD ? `${dVal <= 0 ? "-" : "+"}${Math.abs(dVal).toFixed(3)}` : "+0.000";
      drawTxt(dTxt, Math.round(W * 0.975), cy1, fontSz, dCol, "right");

      // Fila 2: POS · FUEL · BEST · FRENOS
      const cy2 = by + rowH + rowH * 0.52;
      const v = typeof VEH !== "undefined" ? VEH : null;
      const posN = (typeof HUD !== "undefined" && HUD.playerPos) || 1;
      const totN = (typeof HUD !== "undefined" && HUD.totalCars) || 1;
      const fuel = v && Number.isFinite(v.fuel) ? v.fuel.toFixed(1) : "35.0";
      const bestS = typeof LAP !== "undefined" && LAP[2] > 0 ? LAP[2] : 0;
      const bestTxt = bestS > 0 ? `${Math.floor(bestS / 60)}:${(bestS % 60).toFixed(1).padStart(4, "0")}` : "--:--.-";
      const bf = v && v.brakeTemp ? Math.round((v.brakeTemp[0] + v.brakeTemp[1]) * 0.5) : 120;
      const br = v && v.brakeTemp ? Math.round((v.brakeTemp[2] + v.brakeTemp[3]) * 0.5) : 120;
      const f2 = Math.max(9, Math.round(rowH * 0.60));
      drawTxt(`P${posN}/${totN}`, Math.round(W * 0.025), cy2, f2, "#ffffff", "left");
      drawTxt(`FUEL ${fuel}L`, Math.round(W * 0.21), cy2, f2, "#38bdf8", "left");
      drawTxt(`BEST ${bestTxt}`, Math.round(W * 0.50), cy2, f2, "#c4b5fd", "left");
      drawTxt(`BRK ${bf}°/${br}°`, Math.round(W * 0.975), cy2, f2, bf > 650 || br > 650 ? "#f87171" : "#cbd5e1", "right");
      m.restore();
    }
    return;
  }

  // Delegación modular con HudComponents (Patrón Composite/Component)
  if (typeof HudComponents !== "undefined") {
    // SECCIÓN 1: Aviso de próxima curva oficial (0 a yS1)
    HudComponents.CornerAdvisory.draw(m, r, Hh, W, trk, curM);

    // SECCIÓN 2: Telemetría de cronometraje de vuelta (yS1 a yS2)
    HudComponents.LapTelemetry.draw(m, r, Hh, W, yS1, {
      curTime: curLapSec,
      lastTime: lastLapSec,
      bestTime: bestLapSec,
      lapCount: lapCount,
    });

    // SECCIÓN 3: Minimapa del circuito con radar de rivales (yS2 a Hh)
    const trackName =
      (trk.spec && (trk.spec.name || trk.spec.id)) || "CIRCUITO";
    const distText =
      ((curM * 0.001) % (trk.L * 0.001)).toFixed(1) +
      " / " +
      (trk.L * 0.001).toFixed(1) +
      " km";
    HudComponents.Minimap.draw(
      m,
      r,
      Hh,
      W,
      yS2,
      H.mapTrans,
      [GS.cx, GS.cy, GS.cz],
      rivals,
      typeof VEH !== "undefined" ? VEH.time : 0,
      trackName,
      distText,
    );
    // En vista POV (pantalla central del salpicadero): franja inferior integrada de DELTA + Telemetría de carrera
    if (typeof GS !== "undefined" && GS.cam === 3) {
      const barH = Math.max(30, Math.round(Hh * 0.34));
      const rowH = Math.round(barH * 0.5);
      const by = Hh - barH;
      m.save();
      m.fillStyle = "rgba(6, 10, 18, 0.94)";
      m.fillRect(0, by, W, barH);
      m.strokeStyle = "rgba(148, 163, 184, 0.28)";
      m.lineWidth = 1;
      m.beginPath();
      m.moveTo(0, by + 0.5);
      m.lineTo(W, by + 0.5);
      m.moveTo(0, by + rowH + 0.5);
      m.lineTo(W, by + rowH + 0.5);
      m.stroke();

      // Compensación de aspect ratio para que el texto de la pantalla 3D salga 100% proporcionado y nítido
      const cssW = H.cm.clientWidth || W;
      const cssH = H.cm.clientHeight || Hh;
      const stretchX = Math.max(1.0, Math.min(2.6, (W / Hh) / Math.max(0.5, cssW / cssH)));
      const drawTxt = (text, x, y, sizePx, color, align) => {
        m.save();
        m.translate(x, y);
        m.scale(stretchX, 1);
        m.font = `800 ${sizePx}px "Helvetica Neue", Arial, sans-serif`;
        m.textBaseline = "middle";
        m.textAlign = align;
        m.fillStyle = color;
        m.fillText(text, 0, 0);
        m.restore();
      };

      // Fila 1: DELTA
      const dVal = typeof HUD !== "undefined" ? HUD.liveDelta : null;
      const hasD = dVal !== null && Number.isFinite(dVal);
      const fontSz = Math.max(10, Math.round(rowH * 0.64));
      const cy1 = by + rowH * 0.52;
      drawTxt("DELTA", Math.round(W * 0.025), cy1, fontSz, "#cbd5e1", "left");
      const tx = Math.round(W * 0.22);
      const tw = Math.round(W * 0.52);
      const th = Math.max(5, Math.round(rowH * 0.42));
      const ty = Math.round(cy1 - th * 0.5);
      m.fillStyle = "rgba(30, 41, 59, 0.9)";
      m.fillRect(tx, ty, tw, th);
      m.fillStyle = "rgba(226, 232, 240, 0.55)";
      m.fillRect(tx + Math.round(tw * 0.5) - 1, ty - 1, 2, th + 2);
      if (hasD) {
        const ratio = Math.min(1, Math.abs(dVal) / 2.0);
        const fw = Math.round(ratio * tw * 0.5);
        m.fillStyle = dVal <= 0 ? "#22c55e" : "#ef4444";
        m.fillRect(dVal <= 0 ? tx + Math.round(tw * 0.5) - fw : tx + Math.round(tw * 0.5), ty, fw, th);
      }
      const dCol = !hasD ? "#94a3b8" : dVal <= 0 ? "#4ade80" : "#f87171";
      const dTxt = hasD ? `${dVal <= 0 ? "-" : "+"}${Math.abs(dVal).toFixed(3)}` : "+0.000";
      drawTxt(dTxt, Math.round(W * 0.975), cy1, fontSz, dCol, "right");

      // Fila 2: POS · FUEL · BEST · FRENOS
      const cy2 = by + rowH + rowH * 0.52;
      const v = typeof VEH !== "undefined" ? VEH : null;
      const posN = (typeof HUD !== "undefined" && HUD.playerPos) || 1;
      const totN = (typeof HUD !== "undefined" && HUD.totalCars) || 1;
      const fuel = v && Number.isFinite(v.fuel) ? v.fuel.toFixed(1) : "35.0";
      const bestS = typeof LAP !== "undefined" && LAP[2] > 0 ? LAP[2] : 0;
      const bestTxt = bestS > 0 ? `${Math.floor(bestS / 60)}:${(bestS % 60).toFixed(1).padStart(4, "0")}` : "--:--.-";
      const bf = v && v.brakeTemp ? Math.round((v.brakeTemp[0] + v.brakeTemp[1]) * 0.5) : 120;
      const br = v && v.brakeTemp ? Math.round((v.brakeTemp[2] + v.brakeTemp[3]) * 0.5) : 120;
      const f2 = Math.max(9, Math.round(rowH * 0.60));
      drawTxt(`P${posN}/${totN}`, Math.round(W * 0.025), cy2, f2, "#ffffff", "left");
      drawTxt(`FUEL ${fuel}L`, Math.round(W * 0.21), cy2, f2, "#38bdf8", "left");
      drawTxt(`BEST ${bestTxt}`, Math.round(W * 0.50), cy2, f2, "#c4b5fd", "left");
      drawTxt(`BRK ${bf}°/${br}°`, Math.round(W * 0.975), cy2, f2, bf > 650 || br > 650 ? "#f87171" : "#cbd5e1", "right");
      m.restore();
    }
    return;
  }

  // ---------------------------------------------------------------------------
  // RUTA DE FALLBACK (en caso de no disponer de HudComponents)
  // ---------------------------------------------------------------------------
  const lookAhead = 650;
  const curS = Math.floor(curM);
  let maxK = 0,
    apexDist = 0,
    apexK = 0;
  if (trk.k) {
    const stepDs = trk.ds || 1;
    for (let ds = 15; ds < lookAhead; ds += 5) {
      let sIdx = Math.floor((curS + ds) / stepDs) % trk.N;
      if (sIdx < 0) sIdx += trk.N;
      const k = trk.k[sIdx];
      const absK = Math.abs(k);
      if (absK > maxK) {
        maxK = absK;
        apexK = k;
        apexDist = ds;
      }
    }
  }

  const corners =
    trk.corners && trk.corners.length
      ? trk.corners
      : (trk.spec && trk.spec.corners) || [];
  let inCorner = null,
    nextCorner = null,
    minNextDist = 1e9;
  for (let ci = 0; ci < corners.length; ci++) {
    const c = corners[ci];
    const s0 = c.s0 !== undefined ? c.s0 : c.s;
    const s1 = c.s1 !== undefined ? c.s1 : s0 !== undefined ? s0 + 30 : 0;
    if (s0 !== undefined && s1 !== undefined) {
      if (s0 <= s1) {
        if (curTrackS >= s0 - 6 && curTrackS <= s1 + 6) {
          inCorner = c;
          break;
        }
      } else {
        if (curTrackS >= s0 - 6 || curTrackS <= s1 + 6) {
          inCorner = c;
          break;
        }
      }
    }
  }
  if (!inCorner) {
    for (let ci = 0; ci < corners.length; ci++) {
      const c = corners[ci];
      const cS = c.s0 !== undefined ? c.s0 : c.s;
      if (cS === undefined) continue;
      const distToS0 = (cS - curTrackS + trk.L) % trk.L;
      if (distToS0 > 0 && distToS0 < minNextDist && distToS0 < 650) {
        minNextDist = distToS0;
        nextCorner = c;
      }
    }
  }

  const padX = Math.round(r * 0.14);
  m.textAlign = "left";
  m.textBaseline = "top";

  // 1. Curva (Sección 1)
  m.font =
    "600 " +
    Math.round(r * 0.075) +
    'px "Helvetica Neue",Helvetica,Arial,sans-serif';
  m.fillStyle = "rgba(255, 255, 255, 0.45)";
  m.fillText(
    inCorner
      ? "EN CURVA"
      : nextCorner || maxK > 0.0035
        ? "PRÓXIMA CURVA"
        : "TRAMO ACTUAL",
    padX,
    Math.round(r * 0.075),
  );

  let cornerTitle = "RECTA";
  let titleColor = "#ffffff";
  if (inCorner) {
    cornerTitle = inCorner.name ? inCorner.name.toUpperCase() : "EN CURVA";
    titleColor = "#facc15";
  } else if (nextCorner) {
    cornerTitle = nextCorner.name
      ? nextCorner.name.toUpperCase()
      : "CURVA ADELANTE";
    titleColor = "#38bdf8";
  } else if (maxK > 0.0035) {
    cornerTitle = "CURVA ADELANTE";
    titleColor = "rgba(255, 255, 255, 0.90)";
  }

  let titleFontSz = Math.round(r * 0.125);
  m.font =
    "800 " + titleFontSz + 'px "Helvetica Neue",Helvetica,Arial,sans-serif';
  if (typeof m.measureText === "function") {
    const maxTitleW = W - padX * 2;
    while (titleFontSz > 7 && m.measureText(cornerTitle).width > maxTitleW) {
      titleFontSz -= 0.5;
      m.font =
        "800 " + titleFontSz + 'px "Helvetica Neue",Helvetica,Arial,sans-serif';
    }
  }
  m.fillStyle = titleColor;
  m.fillText(cornerTitle, padX, Math.round(r * 0.18));

  if (inCorner) {
    const k =
      inCorner.k !== undefined
        ? inCorner.k
        : inCorner.ang !== undefined
          ? inCorner.ang >= 0
            ? 1
            : -1
          : trk.k
            ? trk.k[curS % trk.N]
            : 0;
    const isRight = k >= 0;
    const radius = Math.round(inCorner.R || (maxK > 0 ? 1 / maxK : 60));
    const arrow = isRight
      ? radius < 55
        ? "⤹ R"
        : "↱ R"
      : radius < 55
        ? "⤸ L"
        : "↰ L";
    const badgeColor =
      radius < 55 ? "#ef4444" : radius < 95 ? "#facc15" : "#4ade80";
    m.fillStyle = badgeColor;
    m.font =
      "700 " +
      Math.round(r * 0.098) +
      'px "Helvetica Neue",Helvetica,Arial,sans-serif';
    m.fillText(
      arrow + " EN EL ÁPICE · R " + radius + "m",
      padX,
      Math.round(r * 0.32),
    );
  } else if (nextCorner) {
    const k =
      nextCorner.k !== undefined
        ? nextCorner.k
        : nextCorner.ang !== undefined
          ? nextCorner.ang >= 0
            ? 1
            : -1
          : apexK;
    const isRight = k >= 0;
    const radius = Math.round(nextCorner.R || (maxK > 0 ? 1 / maxK : 60));
    const distM = Math.round(minNextDist);
    const arrow = isRight
      ? radius < 55
        ? "⤹ R"
        : "↱ R"
      : radius < 55
        ? "⤸ L"
        : "↰ L";
    const badgeColor =
      radius < 55 ? "#ef4444" : radius < 95 ? "#facc15" : "#4ade80";
    m.fillStyle = badgeColor;
    m.font =
      "700 " +
      Math.round(r * 0.098) +
      'px "Helvetica Neue",Helvetica,Arial,sans-serif';
    m.fillText(
      arrow + " A " + distM + "m · R " + radius + "m",
      padX,
      Math.round(r * 0.32),
    );
  } else if (maxK > 0.0035) {
    const isRight = apexK >= 0;
    const radius = Math.round(1 / maxK);
    const arrow = isRight
      ? radius < 55
        ? "⤹ R"
        : "↱ R"
      : radius < 55
        ? "⤸ L"
        : "↰ L";
    const badgeColor =
      radius < 55 ? "#ef4444" : radius < 95 ? "#facc15" : "#4ade80";
    m.fillStyle = badgeColor;
    m.font =
      "700 " +
      Math.round(r * 0.098) +
      'px "Helvetica Neue",Helvetica,Arial,sans-serif';
    m.fillText(
      arrow + " A " + apexDist + "m · R " + radius + "m",
      padX,
      Math.round(r * 0.32),
    );
  } else {
    m.fillStyle = "#4ade80";
    m.font =
      "700 " +
      Math.round(r * 0.095) +
      'px "Helvetica Neue",Helvetica,Arial,sans-serif';
    m.fillText("GAS A FONDO", padX, Math.round(r * 0.32));
  }

  // 2. Telemetría de vueltas (Sección 2)
  m.font =
    "600 " +
    Math.round(r * 0.075) +
    'px "Helvetica Neue",Helvetica,Arial,sans-serif';
  m.fillStyle = "rgba(255, 255, 255, 0.45)";
  m.fillText("TIEMPOS DE VUELTA", padX, yS1 + Math.round(r * 0.075));
  m.textAlign = "right";
  m.font =
    "700 " +
    Math.round(r * 0.075) +
    'px "Helvetica Neue",Helvetica,Arial,sans-serif';
  const totalLaps =
    typeof GAME !== "undefined" && GAME.totalLaps ? GAME.totalLaps : null;
  const isFinished = totalLaps && lapCount >= totalLaps;
  const lapNum = isFinished ? totalLaps : lapCount + 1;
  const lapTxt = isFinished
    ? "META · " + totalLaps + "/" + totalLaps
    : "VUELTA " + lapNum + (totalLaps ? " / " + totalLaps : "");
  m.fillStyle = isFinished ? "#4ade80" : "#ff5a36";
  m.fillText(lapTxt, W - padX, yS1 + Math.round(r * 0.075));

  const fmtTime = (s) => {
    if (s === undefined || s === null || s < 0) return "-:--.--";
    const totalCs = Math.round(s > 10000 ? s : s * 100);
    if (totalCs <= 0) return "0:00.00";
    const min = Math.floor(totalCs / 6000),
      sec = Math.floor((totalCs % 6000) / 100),
      cs = Math.floor(totalCs % 100);
    return `${min}:${sec < 10 ? "0" : ""}${sec}.${cs < 10 ? "0" : ""}${cs}`;
  };
  const rowStep = Math.round(r * 0.105);
  const rowY0 = yS1 + Math.round(r * 0.175);
  const tRows = [
    { label: "VUELTA", time: curLapSec, col: "#ffffff" },
    { label: "ÚLTIMA", time: lastLapSec, col: "rgba(255, 255, 255, 0.85)" },
    { label: "MEJOR", time: bestLapSec, col: "#c084fc" },
  ];
  for (let i = 0; i < tRows.length; i++) {
    const ry = rowY0 + i * rowStep;
    m.textAlign = "left";
    m.font =
      "700 " +
      Math.round(r * 0.082) +
      'px "Helvetica Neue",Helvetica,Arial,sans-serif';
    m.fillStyle = "rgba(255, 255, 255, 0.50)";
    m.fillText(tRows[i].label, padX, ry);
    m.textAlign = "right";
    m.font =
      "800 " +
      Math.round(r * 0.092) +
      'px "Helvetica Neue",Helvetica,Arial,sans-serif';
    m.fillStyle = tRows[i].col;
    m.fillText(fmtTime(tRows[i].time), W - padX, ry);
  }

  // 3. Radar Minimapa (Sección 3 ampliada)
  const trackTitle = (trk.spec && (trk.spec.name || trk.spec.id)) || "CIRCUITO";
  m.textAlign = "left";
  m.font =
    "600 " +
    Math.round(r * 0.075) +
    'px "Helvetica Neue",Helvetica,Arial,sans-serif';
  m.fillStyle = "rgba(255, 255, 255, 0.45)";
  m.fillText("CIRCUITO", padX, yS2 + Math.round(r * 0.075));
  m.textAlign = "right";
  m.font =
    "700 " +
    Math.round(r * 0.075) +
    'px "Helvetica Neue",Helvetica,Arial,sans-serif';
  m.fillStyle = "rgba(255, 255, 255, 0.55)";
  m.fillText(trackTitle.toUpperCase(), W - padX, yS2 + Math.round(r * 0.075));

  const cX = H.mapTrans[0],
    cZ = H.mapTrans[1];
  const midTrackX = H.mapTrans[2],
    midTrackZ = H.mapTrans[3];
  const scale = H.mapTrans[4];
  const px = cX + (GS.cx - midTrackX) * scale;
  const py = cZ + (GS.cz - midTrackZ) * scale;

  m.beginPath();
  m.arc(px, py, Math.max(2, r * 0.038), 0, TAU);
  m.fillStyle = "#ff5a36";
  m.fill();
}

// Renderiza la tabla de clasificación en el panel derecho (#hp)
