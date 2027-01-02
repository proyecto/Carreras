"use strict";
/**
 * hud-dash-sync.js - Proyección 3D-a-2D y sincronización de pantallas del cockpit (DDU, espejos y crono).
 * Responsabilidad Única (SRP):
 * - Proyectar esquinas de paneles 3D del salpicadero al espacio de pantalla del canvas.
 * - Posicionar dinámicamente el DDU, retrovisores y pantalla central sobre el modelo 3D en cámara cockpit.
 */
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
  const isFixedDash = !!(activeCar && activeCar.dash3d && activeCar.dash3d.fixed);
  const hasWheelSteer = !isFixedDash && !!(activeCar && (activeCar.steerPivot || activeCar.slotSteer > 0));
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
  el.style.left = "calc(50% - 340px)";
  el.style.top = "calc(1.6vh + 104px)";
  el.style.width = "572px";
  el.style.height = "100px";
  el.style.transform = "none";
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
