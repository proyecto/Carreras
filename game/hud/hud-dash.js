"use strict";
// Display cockpit Porsche DDU (#hdash)
const HUD_DASH_CFG = (typeof window !== 'undefined' && window.__CFG_GAME_HUD_HUD_DASH)
  || (typeof require === 'function' ? (() => { try { return require('../../config/game/hud/hud-dash.json'); } catch { return {}; } })() : {});
const _hdC = HUD_DASH_CFG.hudDrawDash || {};
function _projectDashCorner(B, vp, lx, ly, lz, rect) {
  const wx = B[0] * lx + B[4] * ly + B[8] * lz + B[12];
  const wy = B[1] * lx + B[5] * ly + B[9] * lz + B[13];
  const wz = B[2] * lx + B[6] * ly + B[10] * lz + B[14];
  const cx = vp[0] * wx + vp[4] * wy + vp[8] * wz + vp[12];
  const cy = vp[1] * wx + vp[5] * wy + vp[9] * wz + vp[13];
  const cw = vp[3] * wx + vp[7] * wy + vp[11] * wz + vp[15];
  if (cw <= 0.05) return null;
  const nx = cx / cw;
  const ny = cy / cw;
  return [
    rect.left + (nx * 0.5 + 0.5) * rect.width,
    rect.top + (0.5 - ny * 0.5) * rect.height,
  ];
}

function _getCanvasContentRect(cvs) {
  const rect = cvs.getBoundingClientRect();
  const cw = cvs.width || rect.width;
  const ch = cvs.height || rect.height;
  if (!cw || !ch || !rect.width || !rect.height) return rect;
  const srcAsp = cw / ch;
  const dstAsp = rect.width / rect.height;
  if (dstAsp > srcAsp) {
    const rw = rect.height * srcAsp;
    return { left: rect.left + (rect.width - rw) * 0.5, top: rect.top, width: rw, height: rect.height };
  }
  const rh = rect.width / srcAsp;
  return { left: rect.left, top: rect.top + (rect.height - rh) * 0.5, width: rect.width, height: rh };
}

function _syncDashTo3DBezel(el) {
  if (
    !el ||
    typeof GS === "undefined" ||
    !GS ||
    !GS.body ||
    typeof R === "undefined" ||
    !R ||
    !R.cam ||
    !R.cam.vp ||
    typeof document === "undefined"
  ) {
    return false;
  }
  const activeCar = typeof CARS !== "undefined" && CARS.active ? CARS.active : null;
  let dr = activeCar && activeCar.cockpitDash ? activeCar.cockpitDash : null;
  if (!dr && activeCar && activeCar.dash3d) {
    const d3 = activeCar.dash3d;
    const hw = (d3.w || 0.112) * 0.5;
    const hh = (d3.h || 0.064) * 0.5;
    dr = { x: d3.x, y0: d3.y - hh, y1: d3.y + hh, z0: d3.z - hw, z1: d3.z + hw };
  }
  if (!dr) return false;
  const cvs = document.getElementById("c");
  if (!cvs) return false;
  const rect = _getCanvasContentRect(cvs);
  if (rect.width < 10 || rect.height < 10) return false;
  const hasWheelSteer = !!(activeCar && (activeCar.steerPivot || activeCar.slotSteer > 0));
  const steerRad = hasWheelSteer ? (GS.steer || 0) * 3.2 : 0;
  let cy = (dr.y0 + dr.y1) * 0.5;
  let cz = (dr.z0 + dr.z1) * 0.5;
  const hh = (dr.y1 - dr.y0) * 0.5;
  const hw = (dr.z1 - dr.z0) * 0.5;
  if (hasWheelSteer && Math.abs(steerRad) > 1e-4) {
    const pv = activeCar.steerPivot || activeCar.steeringWheelPos || [0.205, 0.761, -0.34];
    const ca = Math.cos(steerRad), sa = Math.sin(steerRad);
    const dy = cy - pv[1], dz = cz - pv[2];
    cy = pv[1] + ca * dy - sa * dz;
    cz = pv[2] + sa * dy + ca * dz;
  }
  const pTL = _projectDashCorner(GS.body, R.cam.vp, dr.x, cy + hh, cz - hw, rect);
  const pTR = _projectDashCorner(GS.body, R.cam.vp, dr.x, cy + hh, cz + hw, rect);
  const pBL = _projectDashCorner(GS.body, R.cam.vp, dr.x, cy - hh, cz - hw, rect);
  const pBR = _projectDashCorner(GS.body, R.cam.vp, dr.x, cy - hh, cz + hw, rect);
  if (!pTL || !pTR || !pBL || !pBR) return false;
  const minX = Math.min(pTL[0], pTR[0], pBL[0], pBR[0]);
  const maxX = Math.max(pTL[0], pTR[0], pBL[0], pBR[0]);
  const minY = Math.min(pTL[1], pTR[1], pBL[1], pBR[1]);
  const maxY = Math.max(pTL[1], pTR[1], pBL[1], pBR[1]);
  const w = maxX - minX;
  const h = maxY - minY;
  if (w < 20 || h < 12 || w > rect.width * 0.8) return false;
  el.style.left = `${minX.toFixed(1)}px`;
  el.style.top = `${minY.toFixed(1)}px`;
  el.style.bottom = "auto";
  el.style.width = `${w.toFixed(1)}px`;
  el.style.height = `${h.toFixed(1)}px`;
  const steerDeg = steerRad * (180 / Math.PI);
  el.style.transformOrigin = "50% 50%";
  el.style.transform = Math.abs(steerDeg) > 0.05 ? `rotate(${steerDeg.toFixed(1)}deg)` : "none";
  return true;
}

function _resetMirrorHudStyle(el) {
  if (!el || !el._in3D) return;
  el._in3D = false;
  el.style.left = "";
  el.style.top = "";
  el.style.width = "";
  el.style.height = "";
  el.style.transform = "";
  el.style.borderRadius = "";
  el.style.border = "";
  el.style.boxShadow = "";
}

function _syncMirrorTo3D(el, isCockpit) {
  if (!el) return false;
  const activeCar = typeof CARS !== "undefined" && CARS.active ? CARS.active : null;
  const mr = isCockpit && activeCar && activeCar.mirror3d ? activeCar.mirror3d : null;
  if (
    !mr ||
    typeof GS === "undefined" ||
    !GS ||
    !GS.body ||
    typeof R === "undefined" ||
    !R ||
    !R.cam ||
    !R.cam.vp ||
    typeof document === "undefined"
  ) {
    _resetMirrorHudStyle(el);
    return false;
  }
  const cvs = document.getElementById("c");
  if (!cvs) {
    _resetMirrorHudStyle(el);
    return false;
  }
  const rect = _getCanvasContentRect(cvs);
  if (rect.width < 10 || rect.height < 10) {
    _resetMirrorHudStyle(el);
    return false;
  }
  const pTL = _projectDashCorner(GS.body, R.cam.vp, mr.x, mr.y1, mr.z0, rect);
  const pTR = _projectDashCorner(GS.body, R.cam.vp, mr.x, mr.y1, mr.z1, rect);
  const pBL = _projectDashCorner(GS.body, R.cam.vp, mr.x, mr.y0, mr.z0, rect);
  const pBR = _projectDashCorner(GS.body, R.cam.vp, mr.x, mr.y0, mr.z1, rect);
  if (!pTL || !pTR || !pBL || !pBR) {
    el._in3D = true;
    el.style.display = "none";
    return true;
  }
  const minX = Math.min(pTL[0], pTR[0], pBL[0], pBR[0]);
  const maxX = Math.max(pTL[0], pTR[0], pBL[0], pBR[0]);
  const minY = Math.min(pTL[1], pTR[1], pBL[1], pBR[1]);
  const maxY = Math.max(pTL[1], pTR[1], pBL[1], pBR[1]);
  const w = maxX - minX;
  const h = maxY - minY;
  if (w < 18 || h < 8 || w > rect.width * 0.7) {
    el._in3D = true;
    el.style.display = "none";
    return true;
  }
  el._in3D = true;
  el.style.display = "block";
  el.style.left = `${minX.toFixed(1)}px`;
  el.style.top = `${minY.toFixed(1)}px`;
  el.style.width = `${w.toFixed(1)}px`;
  el.style.height = `${h.toFixed(1)}px`;
  el.style.transform = "none";
  el.style.borderRadius = "14px 14px 18px 18px / 12px 12px 16px 16px";
  el.style.border = "2px solid rgba(16,18,22,0.94)";
  el.style.boxShadow = "inset 0 0 0 1px rgba(255,255,255,0.08), 0 4px 12px rgba(0,0,0,0.45)";
  return true;
}

function _resetCenterScreenHudStyle(el) {
  if (!el || !el._in3D) return;
  el._in3D = false;
  el.style.left = "50%";
  el.style.top = "calc(1.6vh + 104px)";
  el.style.width = "630px";
  el.style.height = "100px";
  el.style.transform = "translateX(-50%)";
  el.style.borderRadius = "";
  el.style.border = "";
  el.style.boxShadow = "";
}

function _syncCenterScreenTo3D(el, isCockpit) {
  if (!el) return false;
  const activeCar = typeof CARS !== "undefined" && CARS.active ? CARS.active : null;
  const cs = isCockpit && activeCar && activeCar.centerScreen3d ? activeCar.centerScreen3d : null;
  if (
    !cs ||
    typeof GS === "undefined" ||
    !GS ||
    !GS.body ||
    typeof R === "undefined" ||
    !R ||
    !R.cam ||
    !R.cam.vp ||
    typeof document === "undefined"
  ) {
    _resetCenterScreenHudStyle(el);
    return false;
  }
  const cvs = document.getElementById("c");
  if (!cvs) {
    _resetCenterScreenHudStyle(el);
    return false;
  }
  const rect = _getCanvasContentRect(cvs);
  if (rect.width < 10 || rect.height < 10) {
    _resetCenterScreenHudStyle(el);
    return false;
  }
  const pTL = _projectDashCorner(GS.body, R.cam.vp, cs.x, cs.y1, cs.z0, rect);
  const pTR = _projectDashCorner(GS.body, R.cam.vp, cs.x, cs.y1, cs.z1, rect);
  const pBL = _projectDashCorner(GS.body, R.cam.vp, cs.x, cs.y0, cs.z0, rect);
  const pBR = _projectDashCorner(GS.body, R.cam.vp, cs.x, cs.y0, cs.z1, rect);
  if (!pTL || !pTR || !pBL || !pBR) {
    el._in3D = true;
    el.style.display = "none";
    return true;
  }
  const minX = Math.min(pTL[0], pTR[0], pBL[0], pBR[0]);
  const maxX = Math.max(pTL[0], pTR[0], pBL[0], pBR[0]);
  const minY = Math.min(pTL[1], pTR[1], pBL[1], pBR[1]);
  const maxY = Math.max(pTL[1], pTR[1], pBL[1], pBR[1]);
  const w = maxX - minX;
  const h = maxY - minY;
  if (w < 40 || h < 20 || w > rect.width * 0.7) {
    el._in3D = true;
    el.style.display = "none";
    return true;
  }
  el._in3D = true;
  el.style.display = "block";
  el.style.left = `${minX.toFixed(1)}px`;
  el.style.top = `${minY.toFixed(1)}px`;
  el.style.width = `${w.toFixed(1)}px`;
  el.style.height = `${h.toFixed(1)}px`;
  el.style.transform = "none";
  el.style.borderRadius = "4px";
  el.style.border = "1px solid rgba(25,28,34,0.9)";
  el.style.boxShadow = "inset 0 0 8px rgba(0,0,0,0.6)";
  return true;
}

function _syncLeftMirrorTo3D(isCockpit) {
  if (typeof document === "undefined") return false;
  let el = HUD.cmirrorLeft;
  const activeCar = typeof CARS !== "undefined" && CARS.active ? CARS.active : null;
  const lm = isCockpit && HUD.vis && activeCar && activeCar.leftMirror3d ? activeCar.leftMirror3d : null;
  if (
    !lm ||
    !HUD.cmirror ||
    typeof GS === "undefined" ||
    !GS ||
    !GS.body ||
    typeof R === "undefined" ||
    !R ||
    !R.cam ||
    !R.cam.vp
  ) {
    if (el) el.style.display = "none";
    return false;
  }
  const cvs = document.getElementById("c");
  if (!cvs) {
    if (el) el.style.display = "none";
    return false;
  }
  const rect = _getCanvasContentRect(cvs);
  if (rect.width < 10 || rect.height < 10) {
    if (el) el.style.display = "none";
    return false;
  }
  const pTL = _projectDashCorner(GS.body, R.cam.vp, lm.x, lm.y1, lm.z0, rect);
  const pTR = _projectDashCorner(GS.body, R.cam.vp, lm.x, lm.y1, lm.z1, rect);
  const pBL = _projectDashCorner(GS.body, R.cam.vp, lm.x, lm.y0, lm.z0, rect);
  const pBR = _projectDashCorner(GS.body, R.cam.vp, lm.x, lm.y0, lm.z1, rect);
  if (!pTL || !pTR || !pBL || !pBR) {
    if (el) el.style.display = "none";
    return false;
  }
  const minX = Math.min(pTL[0], pTR[0], pBL[0], pBR[0]);
  const maxX = Math.max(pTL[0], pTR[0], pBL[0], pBR[0]);
  const minY = Math.min(pTL[1], pTR[1], pBL[1], pBR[1]);
  const maxY = Math.max(pTL[1], pTR[1], pBL[1], pBR[1]);
  const w = maxX - minX;
  const h = maxY - minY;
  if (w < 16 || h < 8 || w > rect.width * 0.4) {
    if (el) el.style.display = "none";
    return false;
  }
  if (!el) {
    el = document.createElement("canvas");
    el.id = "hmirror-left";
    el.width = 180;
    el.height = 90;
    el.style.cssText =
      "position:fixed;z-index:11;pointer-events:none;" +
      "border-radius:42% 30% 30% 42% / 48% 36% 36% 48%;" +
      "border:2px solid rgba(14,16,20,0.92);" +
      "box-shadow:inset 0 0 6px rgba(0,0,0,0.55);";
    document.body.appendChild(el);
    HUD.cmirrorLeft = el;
    HUD.cmirrorLeftCtx = el.getContext("2d");
  }
  el.style.display = "block";
  el.style.left = `${minX.toFixed(1)}px`;
  el.style.top = `${minY.toFixed(1)}px`;
  el.style.width = `${w.toFixed(1)}px`;
  el.style.height = `${h.toFixed(1)}px`;
  if (HUD.cmirrorLeftCtx && HUD.cmirror.width > 0 && HUD.cmirror.height > 0) {
    // Recorta el sector izquierdo de la cámara trasera panorámica (coste GPU = 0)
    const srcW = Math.round(HUD.cmirror.width * 0.42);
    HUD.cmirrorLeftCtx.drawImage(HUD.cmirror, 0, 0, srcW, HUD.cmirror.height, 0, 0, el.width, el.height);
  }
  return true;
}

function _syncChronoDeltaTo3D(isCockpit) {
  if (typeof document === "undefined") return false;
  let el = HUD.cchrono;
  const activeCar = typeof CARS !== "undefined" && CARS.active ? CARS.active : null;
  const cd = isCockpit && HUD.vis && activeCar && activeCar.chronoDelta3d ? activeCar.chronoDelta3d : null;
  if (
    !cd ||
    typeof GS === "undefined" ||
    !GS ||
    !GS.body ||
    typeof R === "undefined" ||
    !R ||
    !R.cam ||
    !R.cam.vp
  ) {
    if (el) el.style.display = "none";
    return false;
  }
  const cvs = document.getElementById("c");
  if (!cvs) {
    if (el) el.style.display = "none";
    return false;
  }
  const rect = _getCanvasContentRect(cvs);
  if (rect.width < 10 || rect.height < 10) {
    if (el) el.style.display = "none";
    return false;
  }
  const pTL = _projectDashCorner(GS.body, R.cam.vp, cd.x, cd.y1, cd.z0, rect);
  const pTR = _projectDashCorner(GS.body, R.cam.vp, cd.x, cd.y1, cd.z1, rect);
  const pBL = _projectDashCorner(GS.body, R.cam.vp, cd.x, cd.y0, cd.z0, rect);
  const pBR = _projectDashCorner(GS.body, R.cam.vp, cd.x, cd.y0, cd.z1, rect);
  if (!pTL || !pTR || !pBL || !pBR) {
    if (el) el.style.display = "none";
    return false;
  }
  const minX = Math.min(pTL[0], pTR[0], pBL[0], pBR[0]);
  const maxX = Math.max(pTL[0], pTR[0], pBL[0], pBR[0]);
  const minY = Math.min(pTL[1], pTR[1], pBL[1], pBR[1]);
  const maxY = Math.max(pTL[1], pTR[1], pBL[1], pBR[1]);
  const w = maxX - minX;
  const h = maxY - minY;
  if (w < 14 || h < 14 || w > rect.width * 0.25) {
    if (el) el.style.display = "none";
    return false;
  }
  if (!el) {
    el = document.createElement("canvas");
    el.id = "hchrono-delta";
    el.width = 140;
    el.height = 140;
    el.style.cssText =
      "position:fixed;z-index:12;pointer-events:none;border-radius:50%;" +
      "box-shadow:inset 0 0 8px rgba(0,0,0,0.85);";
    document.body.appendChild(el);
    HUD.cchrono = el;
    HUD.cchronoCtx = el.getContext("2d");
  }
  const sz = Math.max(w, h);
  const cxCss = (minX + maxX) * 0.5 - sz * 0.5;
  const cyCss = (minY + maxY) * 0.5 - sz * 0.5;
  el.style.display = "block";
  el.style.left = `${cxCss.toFixed(1)}px`;
  el.style.top = `${cyCss.toFixed(1)}px`;
  el.style.width = `${sz.toFixed(1)}px`;
  el.style.height = `${sz.toFixed(1)}px`;

  const g = HUD.cchronoCtx;
  if (!g) return true;
  const S = el.width, C = S * 0.5, rad = S * 0.46;
  g.clearRect(0, 0, S, S);
  // Esfera negra mate del Sport Chrono
  g.beginPath();
  g.arc(C, C, rad + 3, 0, Math.PI * 2);
  g.fillStyle = "#090d14";
  g.fill();
  g.lineWidth = 3;
  g.strokeStyle = "#475569";
  g.stroke();

  // Marcas radiales de cronógrafo (12 ticks)
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 - Math.PI * 0.5;
    const r0 = i % 3 === 0 ? rad - 11 : rad - 7;
    g.beginPath();
    g.moveTo(C + Math.cos(a) * r0, C + Math.sin(a) * r0);
    g.lineTo(C + Math.cos(a) * (rad - 2), C + Math.sin(a) * (rad - 2));
    g.strokeStyle = i === 0 ? "#f8fafc" : "rgba(148,163,184,0.55)";
    g.lineWidth = i % 3 === 0 ? 2.5 : 1.5;
    g.stroke();
  }

  const dVal = typeof HUD !== "undefined" ? HUD.liveDelta : null;
  const hasD = dVal !== null && Number.isFinite(dVal);
  const topA = -Math.PI * 0.5;
  if (hasD) {
    const ratio = Math.min(1, Math.abs(dVal) / 2.0);
    const sweep = ratio * Math.PI * 0.85;
    const endA = dVal <= 0 ? topA - sweep : topA + sweep;
    // Arco de progreso verde (izq) / rojo (der)
    g.beginPath();
    g.arc(C, C, rad - 14, topA, endA, dVal <= 0);
    g.strokeStyle = dVal <= 0 ? "#22c55e" : "#ef4444";
    g.lineWidth = 7;
    g.lineCap = "round";
    g.stroke();
    // Aguja del cronógrafo
    g.beginPath();
    g.moveTo(C, C);
    g.lineTo(C + Math.cos(endA) * (rad - 18), C + Math.sin(endA) * (rad - 18));
    g.strokeStyle = "#facc15";
    g.lineWidth = 2.5;
    g.stroke();
  }
  // Etiqueta DELTA y valor numérico en negrita
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = '800 13px "Helvetica Neue", Arial, sans-serif';
  g.fillStyle = "#94a3b8";
  g.fillText("DELTA", C, C - 16);
  g.font = '900 26px "Helvetica Neue", Arial, sans-serif';
  g.fillStyle = !hasD ? "#e2e8f0" : dVal <= 0 ? "#4ade80" : "#f87171";
  const txtD = hasD
    ? `${dVal <= 0 ? "-" : "+"}${Math.abs(dVal) < 10 ? Math.abs(dVal).toFixed(2) : Math.abs(dVal).toFixed(1)}`
    : "0.00";
  g.fillText(txtD, C, C + 10);
  return true;
}

function hudDrawDash() {
  const H = HUD,
    d = H.dash;
  if (!H.cdash || !d) return;
  const fitted3D = _syncDashTo3DBezel(H.cdash);
  if (fitted3D && H.cdash.width < 680) {
    H.cdash.width = 680;
    H.cdash.height = 334;
  }
  const W = H.cdash.width,
    Hh = H.cdash.height;
  d.clearRect(0, 0, W, Hh);

  const baseW = _hdC.baseW ? _hdC.baseW.value : 340;
  const dduH = _hdC.dduH ? _hdC.dduH.value : 155;
  const dduY = fitted3D ? 12 : (_hdC.dduY ? _hdC.dduY.value : 48);
  const totalH = fitted3D ? dduH + 12 : (_hdC.baseH ? _hdC.baseH.value : 203);
  const sx = W / baseW,
    sy = Hh / totalH;
  d.save();
  d.scale(sx, sy);
  if (fitted3D) {
    d.fillStyle = _hdC.dduBg ? _hdC.dduBg.value : "#05080f";
    d.fillRect(0, 0, baseW, totalH);
  }

  // Franja superior transparente (0..48): 16 LEDs de RPM encima de PORSCHE
  const rpm = typeof VEH !== "undefined" && VEH.rpm ? VEH.rpm : 0;
  const maxRpm =
    typeof CARS !== "undefined" &&
    CARS.active &&
    CARS.active.hud &&
    CARS.active.hud.maxRpm
      ? CARS.active.hud.maxRpm * 1000
      : 9000;
  const rpmRatio = Math.max(
    0,
    Math.min(1, (rpm - 2000) / Math.max(1000, maxRpm - 2000)),
  );
  const nLeds = 16;
  const litLeds = Math.round(rpmRatio * nLeds);
  for (let li = 0; li < nLeds; li++) {
    const lx = 74 + li * 14.2;
    const on = li < litLeds;
    const col = li < 5 ? "#38bdf8" : li < 11 ? "#22c55e" : "#ef4444";
    d.beginPath();
    d.arc(lx, 5, 3.2, 0, Math.PI * 2);
    d.fillStyle = on ? col : "rgba(255,255,255,0.06)";
    d.fill();
  }

  // Desplazar el DDU negro debajo de los LEDs de RPM
  d.translate(0, dduY);
  d.fillStyle = _hdC.dduBg ? _hdC.dduBg.value : "#05080f";
  d.fillRect(0, 0, baseW, dduH);

  const box = (x, y, w, h, stroke, fill) => {
    if (fill) {
      d.fillStyle = fill;
      d.fillRect(x, y, w, h);
    }
    d.strokeStyle = stroke;
    d.lineWidth = 1.2;
    d.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  };
  const txt = (str, x, y, font, col, align = "left") => {
    d.font = font.replace(/monospace/g, '"Helvetica Neue", Arial, sans-serif');
    d.fillStyle = col;
    d.textAlign = align;
    d.textBaseline = "middle";
    d.fillText(str, x, y);
  };

  // Cabecera: RACE 1 + Velocidad + Lap + DRY (tipografía bold sans-serif de alta legibilidad)
  txt("RACE 1", 12, 13, '800 10px "Helvetica Neue", Arial, sans-serif', "#ef4444", "left");
  box(134, 4, 72, 20, "#38bdf8", "#0a1220");
  const kmh = typeof GS !== "undefined" ? Math.round(GS.speed * 3.6) : 0;
  txt(String(kmh), 170, 14, '900 16px "Helvetica Neue", Arial, sans-serif', "#ffffff", "center");

  box(210, 5, 66, 16, "#38bdf8", "#0a1220");
  const lapN =
    typeof VEH !== "undefined" && VEH.laps !== undefined ? VEH.laps + 1 : 1;
  const totalLaps =
    typeof GAME !== "undefined" && GAME.sessionMode === "race" && GAME.totalLaps > 0
      ? GAME.totalLaps
      : 0;
  const lapTxt = totalLaps > 0 ? `Lap ${Math.min(lapN, totalLaps)}/${totalLaps}` : `Lap ${lapN}`;
  txt(lapTxt, 243, 13, '800 11px "Helvetica Neue", Arial, sans-serif', "#ffffff", "center");
  box(286, 5, 42, 16, "#64748b", "#0a1220");
  txt("DRY", 307, 13, '800 10px "Helvetica Neue", Arial, sans-serif', "#e2e8f0", "center");

  // Columna izquierda: MAP / AC / THR / FC1
  const leftItems = [
    ["MAP", "4", "#22c55e"],
    ["AC", "0", "#38bdf8"],
    ["THR", "2", "#eab308"],
    ["FC1", "1", "#38bdf8"],
  ];
  leftItems.forEach(([lbl, val, col], idx) => {
    const y = 28 + idx * 22;
    box(8, y, 48, 19, col, "#08101c");
    txt(lbl, 13, y + 9.5, "700 9.5px monospace", "#cbd5e1", "left");
    txt(val, 51, y + 9.5, "700 10px monospace", "#ffffff", "right");
  });

  // Temperaturas y presiones reales de motor (agua y aceite)
  const vEng = typeof VEH !== "undefined" ? VEH : null;
  const oilT = vEng && Number.isFinite(vEng.oilTemp) ? vEng.oilTemp : 82.0;
  const oilP = vEng && Number.isFinite(vEng.oilPress) ? vEng.oilPress : 4.2;
  const watT = vEng && Number.isFinite(vEng.waterTemp) ? vEng.waterTemp : 78.0;
  const watP = vEng && Number.isFinite(vEng.waterPress) ? vEng.waterPress : 1.1;
  const temps = [
    ["Oil temp", oilT.toFixed(1), oilT > 128 ? "#ef4444" : oilT > 115 ? "#fbbf24" : "#ffffff"],
    ["Oil press", oilP.toFixed(2), oilP < 1.2 ? "#ef4444" : "#ffffff"],
    ["Water temp", watT.toFixed(1), watT > 118 ? "#ef4444" : watT > 106 ? "#fbbf24" : "#ffffff"],
    ["Water press", watP.toFixed(1), watP > 2.0 ? "#fbbf24" : "#ffffff"],
  ];
  box(58, 28, 74, 86, "#38bdf8", "#0c192c");
  for (let idx = 0; idx < 4; idx++) {
    const [lbl, val, col] = temps[idx];
    const y = 38 + idx * 21;
    txt(lbl, 60, y, "700 7px sans-serif", "#bae6fd", "left");
    txt(val, 130, y, "800 9.5px monospace", col, "right");
  }

  // Centro: Marcha gigante
  box(134, 28, 72, 80, "#38bdf8", "#060c16");
  const gVal = typeof VEH !== "undefined" ? VEH.gear : 0;
  const gStr = gVal < 0 ? "R" : gVal === 0 ? "N" : String(gVal);
  txt(gStr, 170, 70, "700 54px sans-serif", "#ffffff", "center");

  // Derecha: Laptime + Outlap + Brake Bias
  box(210, 28, 102, 42, "#38bdf8", "#0c192c");
  txt("Laptime", 261, 35, "600 8px sans-serif", "#bae6fd", "center");
  const curLap =
    typeof LAP !== "undefined" && LAP[3] === 1 && typeof VEH !== "undefined"
      ? Math.max(0, VEH.time - LAP[0])
      : 0;
  const cs = Math.min(59999, Math.round(curLap * 100));
  const mn = (cs / 6000) | 0,
    sc = ((cs / 100) | 0) % 60,
    cc = cs % 100;
  const tStr = `${mn}:${sc < 10 ? "0" : ""}${sc}.${cc < 10 ? "0" : ""}${cc}`;
  txt(tStr, 261, 54, "700 17px monospace", "#ffffff", "center");

  box(210, 72, 102, 34, "#38bdf8", "#08101c");
  txt(
    "Time Diff   Pred. Time",
    261,
    79,
    "600 7.5px sans-serif",
    "#94a3b8",
    "center",
  );
  txt("Outlap", 261, 94, "700 11px sans-serif", "#ffffff", "center");

  box(210, 114, 102, 20, "#38bdf8", "#0c192c");
  txt("Brake Bias", 216, 124, "600 8.5px sans-serif", "#bae6fd", "left");
  const bbPct =
    typeof VEH !== "undefined" && VEH.brakeBias !== undefined
      ? `${Math.round(VEH.brakeBias * 100)}%`
      : "62%";
  txt(bbPct, 306, 124, "700 11px monospace", "#ffffff", "right");

  // Inferior izquierda: TC-LA, TC-LO, ABS
  const tcLvl =
    typeof VEH !== "undefined" && VEH.tcLevel !== undefined ? VEH.tcLevel : 3;
  const absLvl =
    typeof VEH !== "undefined" && VEH.absLevel !== undefined ? VEH.absLevel : 3;
  const absLit = typeof VEH !== "undefined" && (VEH.absActive || 0) > 0.25;
  box(58, 117, 46, 17, "#ef4444", "#08101c");
  txt(`TC-LA ${tcLvl}`, 81, 125.5, "700 8.5px monospace", "#ffffff", "center");
  box(106, 117, 46, 17, "#22c55e", "#08101c");
  txt("TC-LO 0", 129, 125.5, "700 8.5px monospace", "#ffffff", "center");
  box(82, 136, 46, 15, absLit ? "#f59e0b" : "#3b82f6", absLit ? "#451a03" : "#08101c");
  txt(`ABS ${absLvl}`, 105, 143.5, "700 8.5px monospace", absLit ? "#fde68a" : "#ffffff", "center");

  // Inferior centro: TYRE 6.30
  box(154, 111, 52, 39, "#eab308", "#08101c");
  txt("TYRE", 180, 117, "700 8px sans-serif", "#facc15", "center");
  txt("6.30  6.30", 180, 129, "700 8.5px monospace", "#ffffff", "center");
  txt("6.30  6.30", 180, 141, "700 8.5px monospace", "#ffffff", "center");

  d.restore();
}
