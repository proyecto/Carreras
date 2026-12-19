"use strict";
// Componente HUD: Torre de clasificación
const _fmtLap = (sec) => {
  if (!sec || sec <= 0) return "-:--.--";
  const cs = Math.min(59999, Math.round(sec * 100));
  const m = (cs / 6000) | 0,
    sc = ((cs / 100) | 0) % 60,
    cc = cs % 100;
  return m + ":" + (sc < 10 ? "0" : "") + sc + "." + (cc < 10 ? "0" : "") + cc;
};
const _fmtSec = (sec) => {
  if (!Number.isFinite(sec) || sec <= 0) return "--.--";
  if (sec >= 60) {
    const m = Math.floor(sec / 60);
    const rem = sec - m * 60;
    return `${m}:${rem < 10 ? "0" : ""}${rem.toFixed(1)}`;
  }
  return sec.toFixed(2);
};
const _sectorColor = (status, isActive) => {
  if (status === 3) return "#c084fc"; // Morado: récord de la sesión
  if (status === 2) return "#22c55e"; // Verde: mejor personal
  if (status === 1) return "#eab308"; // Amarillo: completado
  if (isActive) return "#38bdf8"; // Cian: sector en curso
  return "rgba(255, 255, 255, 0.14)";
};
const _HL_CFG =
  typeof ConfigLoader !== "undefined"
    ? ConfigLoader.get("__CFG_GAME_HUD_HUD_LEADERBOARD", "../../config/game/hud/hud-leaderboard.json")
    : (typeof window !== "undefined" && /** @type {any} */ (window).__CFG_GAME_HUD_HUD_LEADERBOARD) ||
      (typeof require === "function"
        ? (() => { try { return require("../../config/game/hud/hud-leaderboard.json"); } catch { return {}; } })()
        : {});
function _hlV(path, fb) {
  return typeof ConfigLoader !== "undefined" ? ConfigLoader.val(_HL_CFG, path, fb) : fb;
}
const HudLeaderboardTower = {
  draw(p, r, Hh, W, allCars = [], totalLaps = null, sectorInfo = null) {
    if (!p || !allCars || !allCars.length) return;

    const getTextWidth = (ctx, txt, fallbackW) => {
      if (ctx && typeof ctx.measureText === "function") {
        const m = ctx.measureText(txt);
        if (m && typeof m.width === "number") return m.width;
      }
      return fallbackW || (txt || "").length * 8;
    };

    const padX = Math.round(r * _hlV("hudLeaderboard.padXRatio", 0.12));
    const hasSectorBar = !!(sectorInfo && sectorInfo.times);
    const sectorBarH = hasSectorBar ? Math.round(r * 0.34) : 0;
    const rowsStartY =
      Math.round(r * _hlV("hudLeaderboard.rowsStartYRatio", 0.2)) + sectorBarH;
    const rowStepY = Math.round(r * _hlV("hudLeaderboard.rowStepYRatio", 0.46));
    const cardH = Math.round(r * _hlV("hudLeaderboard.cardHRatio", 0.42));
    const cardW = W - padX * 2;
    const cardX = padX;

    const maxPossibleRows = Math.max(
      1,
      Math.floor((Hh - rowsStartY - Math.round(r * 0.04)) / rowStepY),
    );
    const numRows = Math.min(maxPossibleRows, allCars.length);
    const boxH = Math.min(
      Hh,
      rowsStartY + numRows * rowStepY + Math.round(r * 0.04),
    );

    p.clearRect(0, 0, W, Hh);

    // Fondo de cristal translúcido oscuro
    p.beginPath();
    if (typeof p.roundRect === "function") {
      p.roundRect(0, 0, W, boxH, Math.round(r * 0.14));
    } else {
      p.rect(0, 0, W, boxH);
    }
    p.fillStyle = "rgba(9, 11, 14, 0.78)";
    p.fill();
    p.lineWidth = Math.max(1, Math.round(r * 0.016));
    p.strokeStyle = "rgba(255, 255, 255, 0.16)";
    p.stroke();

    // 1. Título superior del panel
    p.textAlign = "left";
    p.textBaseline = "top";
    p.font =
      "700 " +
      Math.round(r * 0.082) +
      'px "Helvetica Neue",Helvetica,Arial,sans-serif';
    p.fillStyle = "rgba(255, 255, 255, 0.45)";
    p.fillText("CLASIFICACIÓN", padX, Math.round(r * 0.08));

    p.textAlign = "right";
    p.font =
      "700 " +
      Math.round(r * 0.075) +
      'px "Helvetica Neue",Helvetica,Arial,sans-serif';
    p.fillStyle = "rgba(255, 255, 255, 0.55)";
    const carsCountText =
      allCars.length + (allCars.length === 1 ? " COCHE" : " COCHES");
    p.fillText(carsCountText, W - padX, Math.round(r * 0.085));

    // Línea divisoria superior
    const divY = Math.round(r * 0.175);
    p.beginPath();
    p.moveTo(Math.round(r * 0.1), divY);
    p.lineTo(W - Math.round(r * 0.1), divY);
    p.strokeStyle = "rgba(255, 255, 255, 0.12)";
    p.lineWidth = Math.max(1, Math.round(r * 0.01));
    p.stroke();

    // 1b. Barra de sectores del jugador (S1 / S2 / S3)
    if (hasSectorBar) {
      const secGap = Math.max(4, Math.round(r * 0.04));
      const secW = (cardW - secGap * 2) / 3;
      const secY = divY + Math.round(r * 0.045);
      const secH = Math.round(r * 0.245);
      const fSecLbl = Math.round(r * 0.072);
      const fSecTime = Math.round(r * 0.095);
      const curSec = sectorInfo.curSector | 0;
      const started = !!sectorInfo.startedLine;

      for (let s = 0; s < 3; s++) {
        const sx = cardX + s * (secW + secGap);
        const st = sectorInfo.status ? sectorInfo.status[s] | 0 : 0;
        const isActive = started && curSec === s;
        const accent = _sectorColor(st, isActive);
        const completed = sectorInfo.times[s] > 0;
        const showLive = isActive && sectorInfo.liveTime >= 0 && !completed;
        const timeStr = showLive
          ? _fmtSec(sectorInfo.liveTime)
          : completed
            ? _fmtSec(sectorInfo.times[s])
            : "--.--";

        p.beginPath();
        if (typeof p.roundRect === "function") {
          p.roundRect(sx, secY, secW, secH, Math.round(r * 0.035));
        } else {
          p.rect(sx, secY, secW, secH);
        }
        p.fillStyle =
          st === 3
            ? "rgba(192, 132, 252, 0.16)"
            : st === 2
              ? "rgba(34, 197, 94, 0.16)"
              : st === 1
                ? "rgba(234, 179, 8, 0.16)"
                : isActive
                  ? "rgba(56, 189, 248, 0.12)"
                  : "rgba(255, 255, 255, 0.04)";
        p.fill();
        p.lineWidth = Math.max(1, Math.round(r * 0.012));
        p.strokeStyle =
          st > 0 || isActive ? accent : "rgba(255, 255, 255, 0.10)";
        p.stroke();

        // Etiqueta S1 / S2 / S3
        p.textAlign = "left";
        p.textBaseline = "top";
        p.font =
          "800 " + fSecLbl + 'px "Helvetica Neue",Helvetica,Arial,sans-serif';
        p.fillStyle = st > 0 || isActive ? accent : "rgba(255, 255, 255, 0.45)";
        p.fillText("S" + (s + 1), sx + Math.round(r * 0.04), secY + Math.round(r * 0.032));

        // Tiempo del sector
        p.textAlign = "right";
        p.font =
          "700 " + fSecTime + 'px "Helvetica Neue",Helvetica,Arial,sans-serif';
        p.fillStyle =
          st === 3
            ? "#e9d5ff"
            : st === 2
              ? "#bbf7d0"
              : st === 1
                ? "#fef08a"
                : showLive
                  ? "#e0f2fe"
                  : "rgba(255, 255, 255, 0.35)";
        p.fillText(timeStr, sx + secW - Math.round(r * 0.04), secY + Math.round(r * 0.11));
      }
    }

    // 2. Tarjetas de clasificación (3 líneas por participante, letra más grande)
    const fL1 = Math.round(r * 0.112);
    const fCar = Math.round(r * 0.098);
    const fLbl = Math.round(r * 0.084);
    const fTime = Math.round(r * 0.098);
    const cardH3 = cardH;
    const rowStep3 = rowStepY;

    for (let i = 0; i < numRows; i++) {
      const c = allCars[i];
      const ry = rowsStartY + i * rowStep3;
      if (ry + cardH3 > Hh) break;

      // Fondo y borde de tarjeta individual
      p.beginPath();
      if (typeof p.roundRect === "function") {
        p.roundRect(cardX, ry, cardW, cardH3, Math.round(r * 0.04));
      } else {
        p.rect(cardX, ry, cardW, cardH3);
      }

      if (c.isPlayer) {
        p.fillStyle = "rgba(255, 90, 54, 0.16)";
        p.fill();
        p.strokeStyle = "rgba(255, 90, 54, 0.45)";
        p.lineWidth = Math.max(1, Math.round(r * 0.012));
        p.stroke();

        // Barra de acento lateral del jugador
        p.fillStyle = "#ff5a36";
        if (typeof p.fillRect === "function") {
          p.fillRect(
            cardX,
            ry + Math.round(r * 0.04),
            Math.max(2, Math.round(r * 0.024)),
            cardH3 - Math.round(r * 0.08),
          );
        } else {
          p.beginPath();
          p.rect(
            cardX,
            ry + Math.round(r * 0.04),
            Math.max(2, Math.round(r * 0.024)),
            cardH3 - Math.round(r * 0.08),
          );
          p.fill();
        }
      } else {
        p.fillStyle =
          i % 2 === 0
            ? "rgba(255, 255, 255, 0.04)"
            : "rgba(255, 255, 255, 0.02)";
        p.fill();
        p.strokeStyle = "rgba(255, 255, 255, 0.07)";
        p.lineWidth = Math.max(1, Math.round(r * 0.01));
        p.stroke();
      }

      const xLeftStart = cardX + Math.round(r * (c.isPlayer ? 0.065 : 0.045));
      const xRightEnd = cardX + cardW - Math.round(r * 0.045);

      // --- FILA 1: Posición + Piloto ---
      const line1Y = ry + Math.round(r * 0.035);
      p.textAlign = "left";
      p.textBaseline = "top";

      const posStr = "P" + (i + 1);
      const posCol =
        i === 0
          ? "#facc15"
          : i === 1
            ? "#cbd5e1"
            : i === 2
              ? "#f59e0b"
              : "rgba(255, 255, 255, 0.60)";
      p.font = "800 " + fL1 + 'px "Helvetica Neue",Helvetica,Arial,sans-serif';
      p.fillStyle = posCol;
      p.fillText(posStr, xLeftStart, line1Y);
      const posW = getTextWidth(p, posStr + " ", fL1 * 0.65);

      const hasRowSectors = Array.isArray(c.sectorStatus);
      const pillW = Math.max(8, Math.round(r * 0.135));
      const pillH = Math.max(4, Math.round(r * 0.052));
      const pillGap = Math.max(2, Math.round(r * 0.024));
      const pillsTotalW = hasRowSectors ? pillW * 3 + pillGap * 2 + Math.round(r * 0.05) : 0;

      let driverName =
        c.driverName || (c.isPlayer ? "TÚ" : `Rival #${i + 1}`);
      p.font =
        (c.isPlayer ? "800 " : "700 ") +
        fL1 +
        'px "Helvetica Neue",Helvetica,Arial,sans-serif';
      const maxNameW = Math.max(
        Math.round(r * 0.3),
        xRightEnd - (xLeftStart + posW) - pillsTotalW,
      );
      if (getTextWidth(p, driverName, fL1 * 0.6) > maxNameW) {
        while (
          driverName.length > 3 &&
          getTextWidth(p, driverName + "…", fL1 * 0.6) > maxNameW
        ) {
          driverName = driverName.slice(0, -1);
        }
        driverName += "…";
      }
      p.fillStyle = c.dnf ? "#ef4444" : c.isPlayer ? "#ff5a36" : "#ffffff";
      p.fillText((c.dnf ? "[DNF] " : "") + driverName, xLeftStart + posW, line1Y);

      if (hasRowSectors) {
        const pillsStartX = xRightEnd - (pillW * 3 + pillGap * 2);
        const pillY = line1Y + Math.round((fL1 - pillH) * 0.5);
        for (let s = 0; s < 3; s++) {
          const st = c.sectorStatus[s] | 0;
          const isAct = !!c.startedLine && (c.curSector | 0) === s && st === 0;
          p.fillStyle = _sectorColor(st, isAct);
          const px = pillsStartX + s * (pillW + pillGap);
          if (typeof p.roundRect === "function") {
            p.beginPath();
            p.roundRect(px, pillY, pillW, pillH, Math.max(1, Math.round(pillH * 0.4)));
            p.fill();
          } else if (typeof p.fillRect === "function") {
            p.fillRect(px, pillY, pillW, pillH);
          }
        }
      }

      // --- FILA 2: Coche · Equipo ---
      const line2Y = ry + Math.round(r * 0.17);
      let carStr = c.teamName ? `${c.carName || "GT3"} · ${c.teamName}` : (c.carName || "GT3");
      p.font = "600 " + fCar + 'px "Helvetica Neue",Helvetica,Arial,sans-serif';
      p.fillStyle = c.isPlayer
        ? "rgba(255, 255, 255, 0.90)"
        : "rgba(255, 255, 255, 0.68)";
      const maxCarW = Math.max(Math.round(r * 0.3), xRightEnd - xLeftStart);
      if (getTextWidth(p, carStr, fCar * 0.6) > maxCarW) {
        while (
          carStr.length > 3 &&
          getTextWidth(p, carStr + "…", fCar * 0.6) > maxCarW
        ) {
          carStr = carStr.slice(0, -1);
        }
        carStr += "…";
      }
      p.fillText(carStr, xLeftStart, line2Y);

      // --- FILA 3: ACTUAL, MEJOR y ÚLTIMA ---
      const line3Y = ry + Math.round(r * 0.29);
      const fLbl3 = Math.round(r * 0.084);
      const fTime3 = Math.round(r * 0.098);

      // ACTUAL (izquierda)
      p.textAlign = "left";
      p.font =
        "700 " + fLbl3 + 'px "Helvetica Neue",Helvetica,Arial,sans-serif';
      p.fillStyle = "rgba(255, 255, 255, 0.45)";
      p.fillText("ACT ", xLeftStart, line3Y);
      const actLblW = getTextWidth(p, "ACT ", fLbl3 * 0.6);
      p.font =
        "700 " + fTime3 + 'px "Helvetica Neue",Helvetica,Arial,sans-serif';
      p.fillStyle = c.curLap >= 0 ? "#ffffff" : "rgba(255, 255, 255, 0.40)";
      p.fillText(
        _fmtLap(c.curLap !== undefined ? c.curLap : -1),
        xLeftStart + actLblW,
        line3Y,
      );

      // MEJOR (centro)
      const midX = xLeftStart + Math.round((xRightEnd - xLeftStart) * 0.44);
      p.textAlign = "left";
      p.font =
        "700 " + fLbl3 + 'px "Helvetica Neue",Helvetica,Arial,sans-serif';
      p.fillStyle = "rgba(255, 255, 255, 0.45)";
      p.fillText("MEJOR", midX, line3Y);
      const mejorLblW = getTextWidth(p, "MEJOR ", fLbl3 * 0.6);
      p.font =
        "700 " + fTime3 + 'px "Helvetica Neue",Helvetica,Arial,sans-serif';
      p.fillStyle = c.bestLap > 0 ? "#c084fc" : "rgba(255, 255, 255, 0.40)";
      p.fillText(_fmtLap(c.bestLap), midX + mejorLblW, line3Y);

      // ÚLTIMA (derecha)
      p.textAlign = "right";
      p.font =
        "700 " + fTime3 + 'px "Helvetica Neue",Helvetica,Arial,sans-serif';
      p.fillStyle =
        c.lastLap > 0
          ? "rgba(255, 255, 255, 0.90)"
          : "rgba(255, 255, 255, 0.40)";
      const lastTimeStr = _fmtLap(c.lastLap);
      p.fillText(lastTimeStr, xRightEnd, line3Y);
      const lastTimeW = getTextWidth(p, " " + lastTimeStr, fTime3 * 0.6);

      p.font =
        "700 " + fLbl3 + 'px "Helvetica Neue",Helvetica,Arial,sans-serif';
      p.fillStyle = "rgba(255, 255, 255, 0.45)";
      p.fillText("ÚLTIMA", xRightEnd - lastTimeW, line3Y);
    }
  },
};

if (typeof window !== "undefined")
  window.HudLeaderboardTower = HudLeaderboardTower;
if (typeof module !== "undefined" && module.exports)
  module.exports = HudLeaderboardTower;
