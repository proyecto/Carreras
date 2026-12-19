"use strict";
/*
 * engine/procedural-track/paddock-props-textured.js
 * Activos texturizados de bajo poligonaje para el paddock (1 draw call por tipo):
 *   - Camiones/trailers de escuderías (buildProceduralTexturedTrucks)
 *   - Torre de Control FIA (buildProceduralTexturedTowers)
 *   - Boxes antiguos de resistencia (buildProceduralTexturedEndurancePits)
 */

function _getPaddockPropTexture(key) {
  if (_paddockTexCache[key]) return _paddockTexCache[key];
  if (typeof document === "undefined") return null;

  const size = key === "truck" ? 1024 : 512;
  const cvs = document.createElement("canvas");
  cvs.width = size;
  cvs.height = size;
  const g = cvs.getContext("2d");
  if (!g) return null;

  if (key === "truck") {
    // Escala 2x (1024x1024) para nitidez fotorrealista en laterales, cabina y puertas traseras
    g.save();
    g.scale(2, 2);
    // Carrocería principal clara (modulada por color de escudería)
    const bodyGrad = g.createLinearGradient(0, 0, 0, 195);
    bodyGrad.addColorStop(0, "#f4f6f9");
    bodyGrad.addColorStop(0.55, "#e6eaef");
    bodyGrad.addColorStop(1, "#cfd5dd");
    g.fillStyle = bodyGrad;
    g.fillRect(0, 0, 512, 195);
    // Ventanas panorámicas oscuras de la oficina de ingeniería superior
    const winGrad = g.createLinearGradient(0, 26, 0, 74);
    winGrad.addColorStop(0, "#101b29");
    winGrad.addColorStop(0.45, "#233952");
    winGrad.addColorStop(1, "#0d1622");
    g.fillStyle = winGrad;
    g.fillRect(28, 28, 178, 44);
    g.fillStyle = "rgba(180,220,255,0.18)";
    g.fillRect(32, 32, 170, 10);
    g.fillStyle = "#1c222b";
    for (let mx = 72; mx < 200; mx += 44) g.fillRect(mx, 28, 4, 44);
    // Franja deportiva bicolor + línea blanca de acento
    g.fillStyle = "#1c2128";
    g.fillRect(0, 132, 512, 36);
    g.fillStyle = "#ffffff";
    g.fillRect(0, 126, 512, 6);
    g.fillStyle = "rgba(255,255,255,0.22)";
    g.fillRect(0, 168, 512, 3);
    // Gráfica geométrica GT3 limpia en el lateral
    g.fillStyle = "rgba(255,255,255,0.85)";
    g.beginPath();
    g.moveTo(240, 132); g.lineTo(270, 132); g.lineTo(252, 168); g.lineTo(222, 168);
    g.closePath(); g.fill();
    g.beginPath();
    g.moveTo(282, 132); g.lineTo(298, 132); g.lineTo(280, 168); g.lineTo(264, 168);
    g.closePath(); g.fill();
    // Juntas verticales de paneles compuestos y compuertas inferiores de carga
    g.fillStyle = "rgba(0,0,0,0.14)";
    for (let x = 32; x < 512; x += 48) g.fillRect(x, 0, 1.5, 195);
    g.fillStyle = "#262b33";
    g.fillRect(0, 172, 512, 24);
    g.strokeStyle = "rgba(255,255,255,0.18)";
    g.lineWidth = 1;
    for (let bx = 26; bx < 310; bx += 56) {
      g.strokeRect(bx, 175, 48, 18);
      g.fillStyle = "#9aa3ad";
      g.fillRect(bx + 20, 178, 8, 2.5);
    }
    // Faldón aerodinámico inferior y 3 ejes traseros con llantas metálicas
    g.fillStyle = "#15181d";
    g.fillRect(0, 195, 512, 61);
    for (const wx of [340, 396, 452]) {
      g.fillStyle = "#0a0c0f";
      g.beginPath();
      g.arc(wx, 230, 24, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = "#8a94a0";
      g.beginPath();
      g.arc(wx, 230, 13, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = "#2b3038";
      g.beginPath();
      g.arc(wx, 230, 5, 0, Math.PI * 2);
      g.fill();
    }
    // Cuadrante inferior izquierdo: cabina tractora moderna
    g.fillStyle = "#e6eaef";
    g.fillRect(0, 256, 256, 256);
    const cabWin = g.createLinearGradient(0, 280, 0, 358);
    cabWin.addColorStop(0, "#0f1926");
    cabWin.addColorStop(0.5, "#243b55");
    cabWin.addColorStop(1, "#111c2b");
    g.fillStyle = cabWin;
    g.fillRect(20, 280, 216, 78);
    g.fillStyle = "#181c22";
    g.fillRect(20, 272, 216, 12); // Visera solar
    g.fillStyle = "rgba(180,220,255,0.22)";
    g.fillRect(28, 288, 200, 16);
    g.fillStyle = "#181c22";
    g.fillRect(42, 374, 172, 62);
    g.fillStyle = "#6c7580";
    for (let gy = 382; gy < 432; gy += 10) g.fillRect(50, gy, 156, 4);
    g.fillStyle = "#fff6dc";
    g.fillRect(16, 444, 38, 16);
    g.fillRect(202, 444, 38, 16);
    g.fillStyle = "#15181d";
    g.fillRect(0, 470, 256, 42);
    // Cuadrante inferior derecho: puertas traseras y plataforma elevadora
    g.fillStyle = "#dce1e7";
    g.fillRect(256, 256, 256, 256);
    g.fillStyle = "rgba(0,0,0,0.22)";
    g.fillRect(383, 260, 2, 210);
    g.fillStyle = "#7d8691";
    for (const lx of [356, 368, 400, 412]) g.fillRect(lx, 268, 3, 196);
    g.fillStyle = "#22262d";
    g.fillRect(266, 468, 236, 40);
    g.fillStyle = "#e03c31";
    g.fillRect(276, 478, 38, 14);
    g.fillRect(454, 478, 38, 14);
    g.fillStyle = "#f59e0b";
    g.fillRect(318, 478, 16, 14);
    g.fillRect(434, 478, 16, 14);
    g.restore();
  } else if (key === "tower") {
    g.fillStyle = "#cfd4da";
    g.fillRect(0, 0, 512, 512);
    for (let f = 0; f < 4; f++) {
      const y0 = f * 128;
      g.fillStyle = "#d6dade";
      g.fillRect(0, y0, 512, 30);
      g.fillStyle = "#9da4ad";
      g.fillRect(0, y0 + 28, 512, 4);
      const grad = g.createLinearGradient(0, y0 + 32, 0, y0 + 124);
      grad.addColorStop(0, "#152538");
      grad.addColorStop(0.55, "#243d57");
      grad.addColorStop(1, "#101c2b");
      g.fillStyle = grad;
      g.fillRect(0, y0 + 32, 512, 92);
      g.fillStyle = "rgba(120,210,255,0.18)";
      for (let mx = 28; mx < 480; mx += 84) g.fillRect(mx, y0 + 62, 52, 28);
      g.fillStyle = "#2b3038";
      for (let vx = 0; vx < 512; vx += 64) g.fillRect(vx, y0 + 32, 5, 92);
    }
    g.fillStyle = "#c92020";
    g.fillRect(0, 0, 512, 14);
    g.fillStyle = "#ebbc10";
    g.fillRect(0, 14, 512, 8);
  } else {
    g.fillStyle = "#d5d7da";
    g.fillRect(0, 0, 512, 512);
    g.fillStyle = "#2b2f36";
    g.fillRect(0, 0, 512, 34);
    g.fillStyle = "#cc1f1f";
    g.fillRect(0, 34, 256, 20);
    g.fillStyle = "#ebb910";
    g.fillRect(256, 34, 256, 20);
    const gGrad = g.createLinearGradient(0, 66, 0, 178);
    gGrad.addColorStop(0, "#1a2a3c");
    gGrad.addColorStop(0.6, "#2c4259");
    gGrad.addColorStop(1, "#14202e");
    g.fillStyle = gGrad;
    g.fillRect(24, 66, 464, 112);
    g.fillStyle = "#2a2e35";
    for (let x = 24; x <= 488; x += 58) g.fillRect(x, 66, 6, 112);
    g.fillStyle = "#c9ccd0";
    g.fillRect(0, 178, 512, 38);
    g.fillStyle = "#252930";
    g.fillRect(46, 186, 420, 22);
    g.fillStyle = "#14171c";
    g.fillRect(36, 216, 440, 296);
    g.fillStyle = "#fff2d0";
    g.fillRect(88, 224, 336, 12);
    g.fillStyle = "#232830";
    g.fillRect(58, 390, 95, 118);
    g.fillStyle = "#7a1f1f";
    g.fillRect(350, 410, 102, 98);
    g.fillStyle = "#cfd2d6";
    g.fillRect(0, 216, 36, 296);
    g.fillRect(476, 216, 36, 296);
  }

  return _uploadPaddockCanvas(key, cvs);
}

function buildProceduralTexturedTrucks(trucks, fallbackSet) {
  if (!Array.isArray(trucks) || trucks.length === 0 || typeof MeshBuilder === "undefined") return;
  const mb = new MeshBuilder(2048);
  const uvTrailerSide = [[0, 0.5], [0, 0], [1, 0], [1, 0.5]];
  const uvTrailerEnd = [[0.52, 1.0], [0.52, 0.72], [0.98, 0.72], [0.98, 1.0]];
  const uvRoof = [[0.52, 0.68], [0.52, 0.52], [0.98, 0.52], [0.98, 0.68]];
  const uvCabSide = [[0.02, 1.0], [0.02, 0.52], [0.48, 0.52], [0.48, 1.0]];

  for (const tr of trucks) {
    const col = tr.color || [0.92, 0.92, 0.94];
    mb.mat(0, 145, 45, 0).color(col[0], col[1], col[2], 1);
    const tL = tr.trailerLength || 12.2;
    const cL = tr.cabLength || 2.8;
    const halfW = (tr.width || 2.6) * 0.5;
    const tH = tr.trailerHeight || 3.9;
    const cH = tr.cabHeight || 3.25;
    const trailerShift = -(cL * 0.5 + 0.25);
    const cabShift = tL * 0.5 + 0.25;
    _addUvBox(
      mb,
      tr.cx + tr.tx * trailerShift, tr.cy, tr.cz + tr.tz * trailerShift,
      tr.tx, tr.tz, tL * 0.5, halfW, 0.0, tH,
      uvTrailerSide, uvTrailerEnd, uvRoof,
    );
    _addUvBox(
      mb,
      tr.cx + tr.tx * cabShift, tr.cy, tr.cz + tr.tz * cabShift,
      tr.tx, tr.tz, cL * 0.5, halfW * 0.96, 0.0, cH,
      uvCabSide, uvCabSide, uvRoof,
    );
  }
  _uploadTexturedDrawable(mb, _getPaddockPropTexture("truck"), fallbackSet, 1200);
}

function buildProceduralTexturedTowers(towers, fallbackSet) {
  if (!Array.isArray(towers) || towers.length === 0 || typeof MeshBuilder === "undefined") return;
  const mb = new MeshBuilder(1024);
  const uvWall = [[0, 1], [0, 0], [1, 0], [1, 1]];
  const uvRoof = [[0.02, 0.05], [0.02, 0.01], [0.98, 0.01], [0.98, 0.05]];
  mb.mat(0, 110, 30, 0).color(1, 1, 1, 1);
  for (const tw of towers) {
    _addUvBox(
      mb,
      tw.cx, tw.cy, tw.cz, tw.tx, tw.tz,
      tw.halfL, tw.halfW, 0, tw.totalH,
      uvWall, uvWall, uvRoof,
    );
    _addUvBox(
      mb,
      tw.cx, tw.cy, tw.cz, tw.tx, tw.tz,
      tw.halfL + 0.65, tw.halfW + 0.65, tw.totalH - 3.8, tw.totalH + 0.3,
      [[0, 0.26], [0, 0], [1, 0], [1, 0.26]],
      [[0, 0.26], [0, 0], [1, 0], [1, 0.26]],
      uvRoof,
    );
  }
  _uploadTexturedDrawable(mb, _getPaddockPropTexture("tower"), fallbackSet, 1100);
}

function buildProceduralTexturedEndurancePits(bays, fallbackSet) {
  if (!Array.isArray(bays) || bays.length === 0 || typeof MeshBuilder === "undefined") return;
  const mb = new MeshBuilder(2048);
  const uvFront = [[0, 1], [0, 0], [1, 0], [1, 1]];
  const uvEnd = [[0.0, 0.42], [0.0, 0.06], [0.08, 0.06], [0.08, 0.42]];
  const uvRoof = [[0.02, 0.06], [0.02, 0.0], [0.98, 0.0], [0.98, 0.06]];
  mb.mat(0, 210, 0, 0).color(1, 1, 1, 1);
  for (const b of bays) {
    _addUvBox(
      mb,
      b.bx, b.by, b.bz, b.btx, b.btz,
      b.halfL, b.halfW, 0, b.bH,
      uvFront, uvEnd, uvRoof,
    );
  }
  _uploadTexturedDrawable(mb, _getPaddockPropTexture("endurance_pits"), fallbackSet, 950);
}
