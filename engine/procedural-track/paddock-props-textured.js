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
    // Textura fiel a los boxes antiguos de resistencia de Spa:
    // Bloque de hormigón gris-crema abajo + puertas de garaje rojo vivo + retícula metálica negra con ventanales arriba
    g.fillStyle = "#c4c2ba";
    g.fillRect(0, 0, 512, 512);
    // Cornisa metálica negra superior (techo/azotea)
    g.fillStyle = "#1b1e23";
    g.fillRect(0, 0, 512, 24);
    // Planta superior: grandes ventanales oscuros con estructura metálica negra en retícula
    const gGrad = g.createLinearGradient(0, 24, 0, 188);
    gGrad.addColorStop(0, "#1a2838");
    gGrad.addColorStop(0.55, "#2f465e");
    gGrad.addColorStop(1, "#16212e");
    g.fillStyle = gGrad;
    g.fillRect(14, 24, 484, 164);
    g.fillStyle = "rgba(205,230,255,0.16)";
    g.fillRect(18, 32, 476, 26);
    // Montantes verticales y travesaños metálicos negros
    g.fillStyle = "#181b20";
    for (let x = 0; x <= 512; x += 85) g.fillRect(x, 24, 10, 164);
    g.fillRect(0, 102, 512, 7);
    // Antepecho / forjado de hormigón gris claro entre plantas
    g.fillStyle = "#b8b9b4";
    g.fillRect(0, 188, 512, 42);
    g.fillStyle = "#7d807d";
    g.fillRect(0, 188, 512, 4);
    g.fillRect(0, 226, 512, 5);
    // Planta baja: bloques de hormigón visto con textura sutil de juntas
    g.fillStyle = "#b5b2a8";
    g.fillRect(0, 231, 512, 281);
    g.fillStyle = "rgba(0,0,0,0.08)";
    for (let y = 252; y < 512; y += 22) g.fillRect(0, y, 512, 1.5);
    // Dos puertas de garaje rojo vivo (estilo boxes clásicos de Spa)
    for (const gx of [26, 274]) {
      g.fillStyle = "#181b20";
      g.fillRect(gx - 5, 248, 222, 264);
      const redGrad = g.createLinearGradient(0, 254, 0, 512);
      redGrad.addColorStop(0, "#9e1c17");
      redGrad.addColorStop(0.5, "#b3241d");
      redGrad.addColorStop(1, "#7d1410");
      g.fillStyle = redGrad;
      g.fillRect(gx, 254, 212, 258);
      // Lamas horizontales de puerta seccional + ventanillas superiores
      g.fillStyle = "rgba(0,0,0,0.18)";
      for (let ly = 290; ly < 512; ly += 32) g.fillRect(gx, ly, 212, 3);
      g.fillStyle = "#1a2533";
      for (let wx = gx + 16; wx < gx + 190; wx += 48) g.fillRect(wx, 264, 34, 20);
    }
    // Pilares de hormigón laterales y central entre puertas
    g.fillStyle = "#bab7ae";
    g.fillRect(0, 231, 21, 281);
    g.fillRect(243, 231, 26, 281);
    g.fillRect(491, 231, 21, 281);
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

/**
 * Añade un tronco de pirámide (frustum) 3D orientado entre [y0] (hl0, hw0) y [y1] (hl1, hw1).
 * @param {any} mb MeshBuilder destino.
 * @param {number} cx Centro X.
 * @param {number} cy Base Y.
 * @param {number} cz Centro Z.
 * @param {number} tx Tangente X.
 * @param {number} tz Tangente Z.
 * @param {number} hl0 Semilongitud inferior.
 * @param {number} hw0 Semiancho inferior.
 * @param {number} hl1 Semilongitud superior.
 * @param {number} hw1 Semiancho superior.
 * @param {number} y0 Altura inferior.
 * @param {number} y1 Altura superior.
 * @param {number[]} col Color RGB.
 * @returns {void}
 */
function _addOrientedFrustum(mb, cx, cy, cz, tx, tz, hl0, hw0, hl1, hw1, y0, y1, col) {
  const nx = -tz, nz = tx;
  const pt = (l, w, y) => [cx + tx * l + nx * w, cy + y, cz + tz * l + nz * w];
  const b = [pt(-hl0, -hw0, y0), pt(hl0, -hw0, y0), pt(hl0, hw0, y0), pt(-hl0, hw0, y0)];
  const t = [pt(-hl1, -hw1, y1), pt(hl1, -hw1, y1), pt(hl1, hw1, y1), pt(-hl1, hw1, y1)];
  mb.mat(5, 185, 22, 0).color(col[0], col[1], col[2], 1);
  const q = (p0, p1, p2, p3) => {
    const e1x = p1[0] - p0[0], e1y = p1[1] - p0[1], e1z = p1[2] - p0[2];
    const e2x = p2[0] - p0[0], e2y = p2[1] - p0[1], e2z = p2[2] - p0[2];
    let fnx = e1y * e2z - e1z * e2y, fny = e1z * e2x - e1x * e2z, fnz = e1x * e2y - e1y * e2x;
    const fl = Math.hypot(fnx, fny, fnz) || 1;
    fnx /= fl; fny /= fl; fnz /= fl;
    const i0 = mb.v(p0[0], p0[1], p0[2], fnx, fny, fnz, 0, 0);
    const i1 = mb.v(p1[0], p1[1], p1[2], fnx, fny, fnz, 1, 0);
    const i2 = mb.v(p2[0], p2[1], p2[2], fnx, fny, fnz, 1, 1);
    const i3 = mb.v(p3[0], p3[1], p3[2], fnx, fny, fnz, 0, 1);
    mb.tri(i0, i1, i2); mb.tri(i0, i2, i3);
  };
  for (let k = 0; k < 4; k++) q(b[k], b[(k + 1) % 4], t[(k + 1) % 4], t[k]);
  q(t[0], t[1], t[2], t[3]);
  q(b[3], b[2], b[1], b[0]);
}

/**
 * Añade una cubierta piramidal 3D orientada sobre la base [y0] hasta el vértice [yApex].
 * @param {any} mb MeshBuilder destino.
 * @param {number} cx Centro X.
 * @param {number} cy Base Y del edificio.
 * @param {number} cz Centro Z.
 * @param {number} tx Tangente X.
 * @param {number} tz Tangente Z.
 * @param {number} hl Semilongitud.
 * @param {number} hw Semiancho.
 * @param {number} y0 Altura de alero.
 * @param {number} yApex Altura de cúspide.
 * @param {number[]} col Color RGB.
 * @returns {void}
 */
function _addOrientedPyramidRoof(mb, cx, cy, cz, tx, tz, hl, hw, y0, yApex, col) {
  const nx = -tz, nz = tx;
  const pt = (l, w, y) => [cx + tx * l + nx * w, cy + y, cz + tz * l + nz * w];
  const c0 = pt(-hl, -hw, y0), c1 = pt(hl, -hw, y0), c2 = pt(hl, hw, y0), c3 = pt(-hl, hw, y0);
  const ap = pt(0, 0, yApex);
  mb.mat(5, 200, 18, 0).color(col[0], col[1], col[2], 1);
  const addTri = (a, b, c) => {
    const e1x = b[0] - a[0], e1y = b[1] - a[1], e1z = b[2] - a[2];
    const e2x = c[0] - a[0], e2y = c[1] - a[1], e2z = c[2] - a[2];
    let fnx = e1y * e2z - e1z * e2y, fny = e1z * e2x - e1x * e2z, fnz = e1x * e2y - e1y * e2x;
    const fl = Math.hypot(fnx, fny, fnz) || 1;
    fnx /= fl; fny /= fl; fnz /= fl;
    const i0 = mb.v(a[0], a[1], a[2], fnx, fny, fnz, 0, 0);
    const i1 = mb.v(b[0], b[1], b[2], fnx, fny, fnz, 1, 0);
    const i2 = mb.v(c[0], c[1], c[2], fnx, fny, fnz, 0.5, 1);
    mb.tri(i0, i1, i2);
  };
  addTri(c0, c1, ap);
  addTri(c1, c2, ap);
  addTri(c2, c3, ap);
  addTri(c3, c0, ap);
}

/**
 * Construye los boxes antiguos de resistencia con su arquitectura fiel de Spa:
 * módulos con puertas rojas y barandilla negra, galería superior, pabellones piramidales
 * con marcos rojos y la torre histórica central de control de carrera.
 * @param {any[]} bays Lista de módulos posicionados sobre el trazado.
 * @param {any} fallbackSet MeshSet donde registrar la geometría sólida complementaria.
 * @returns {void}
 */
function buildProceduralTexturedEndurancePits(bays, fallbackSet) {
  if (!Array.isArray(bays) || bays.length === 0 || typeof MeshBuilder === "undefined") return;
  const mb = new MeshBuilder(4096);
  const mbArch = new MeshBuilder(4096);
  const uvFront = [[0, 1], [0, 0], [1, 0], [1, 1]];
  const uvEnd = [[0.0, 0.42], [0.0, 0.06], [0.08, 0.06], [0.08, 0.42]];
  const uvRoof = [[0.02, 0.05], [0.02, 0.0], [0.98, 0.0], [0.98, 0.05]];
  const nB = bays.length;
  const hasFullComplex = nB >= 12;
  const towerIdx = hasFullComplex ? Math.round(nB * 0.50) : -1;
  const pyrStart = hasFullComplex ? Math.max(2, towerIdx - 6) : -1;
  const pyrEnd = hasFullComplex ? towerIdx - 1 : -1;
  const endPyrIdx = hasFullComplex ? nB - 2 : -1;

  mb.mat(0, 210, 0, 0).color(1, 1, 1, 1);
  for (let i = 0; i < nB; i++) {
    const b = bays[i];
    const nx = -b.btz, nz = b.btx;
    const isPyramid = (i >= pyrStart && i <= pyrEnd) || i === endPyrIdx;
    const isTower = i === towerIdx;
    const isUpperGallery = hasFullComplex && i < pyrStart;
    const bayH = isPyramid ? b.bH + 2.2 : isUpperGallery ? b.bH + 1.8 : b.bH;

    _addUvBox(
      mb,
      b.bx, b.by, b.bz, b.btx, b.btz,
      b.halfL, b.halfW, 0, bayH,
      uvFront, uvEnd, uvRoof,
    );

    if (typeof _addOrientedPrism !== "function") continue;

    if (isTower) {
      // Torre histórica central de Control de Carrera (~18.5 m, franjas claras + banda oscura + cabina volada)
      const tL = Math.min(b.halfL * 0.92, 6.2), tW = b.halfW * 0.92;
      _addOrientedPrism(mbArch, b.bx, b.by, b.bz, b.btx, b.btz, tL, tW, bayH, bayH + 6.4, [0.16, 0.19, 0.24]);
      _addOrientedPrism(mbArch, b.bx, b.by, b.bz, b.btx, b.btz, tL + 0.35, tW + 0.35, bayH + 0.1, bayH + 0.9, [0.86, 0.88, 0.90]);
      _addOrientedPrism(mbArch, b.bx, b.by, b.bz, b.btx, b.btz, tL + 0.25, tW + 0.25, bayH + 3.2, bayH + 5.2, [0.34, 0.22, 0.44]);
      // Cabina superior de observación en voladizo + cubierta inclinada
      _addOrientedPrism(mbArch, b.bx, b.by, b.bz, b.btx, b.btz, tL + 0.85, tW + 0.85, bayH + 6.4, bayH + 9.6, [0.14, 0.21, 0.29]);
      _addOrientedPrism(mbArch, b.bx, b.by, b.bz, b.btx, b.btz, tL + 1.15, tW + 1.15, bayH + 9.6, bayH + 10.3, [0.22, 0.24, 0.27]);
      _addOrientedPyramidRoof(mbArch, b.bx, b.by, b.bz, b.btx, b.btz, tL + 1.0, tW + 1.0, bayH + 10.3, bayH + 12.1, [0.24, 0.26, 0.30]);
    } else if (isPyramid) {
      // Pabellón acristalado con pilares/marcos rojo ladrillo y cubierta piramidal de pizarra oscura
      for (const sgn of [-1, 1]) {
        const px = b.bx + b.btx * (sgn * (b.halfL - 0.25));
        const pz = b.bz + b.btz * (sgn * (b.halfL - 0.25));
        _addOrientedPrism(mbArch, px, b.by, pz, b.btx, b.btz, 0.28, b.halfW + 0.22, 0, bayH + 0.15, [0.68, 0.16, 0.13]);
      }
      _addOrientedPyramidRoof(mbArch, b.bx, b.by, b.bz, b.btx, b.btz, b.halfL + 0.25, b.halfW + 0.25, bayH, bayH + 2.55, [0.22, 0.24, 0.28]);
    } else if (isUpperGallery) {
      if (i === 0) {
        // Torre de Control icónica del arranque de los boxes antiguos (fuste antracita + cabina trapezoidal invertida + cubierta metálica + mástil de antenas)
        const fL = Math.min(b.halfL * 0.62, 4.2), fW = Math.min(b.halfW * 0.72, 3.8);
        const hStem = bayH + 2.4;
        _addOrientedPrism(mbArch, b.bx, b.by, b.bz, b.btx, b.btz, fL, fW, 0, hStem, [0.15, 0.16, 0.18]);
        // Anexo lateral gris acanalado + detalle de ménsula rojiza bajo la cabina
        _addOrientedPrism(mbArch, b.bx + b.btx * (fL + 1.1), b.by, b.bz + b.btz * (fL + 1.1), b.btx, b.btz, 1.4, fW * 0.92, 0, bayH + 0.2, [0.42, 0.44, 0.47]);
        _addOrientedPrism(mbArch, b.bx, b.by, b.bz, b.btx, b.btz, fL + 0.12, fW + 0.12, hStem - 0.55, hStem - 0.32, [0.68, 0.20, 0.12]);
        // Cabina panorámica trapezoidal invertida (más ancha arriba que abajo, estilo torre de aeropuerto)
        _addOrientedFrustum(mbArch, b.bx, b.by, b.bz, b.btx, b.btz, fL + 0.55, fW + 0.45, fL + 2.25, fW + 1.95, hStem, hStem + 2.55, [0.16, 0.24, 0.30]);
        // Borde/cornisa oscura de la cabina
        _addOrientedPrism(mbArch, b.bx, b.by, b.bz, b.btx, b.btz, fL + 2.35, fW + 2.05, hStem + 2.50, hStem + 2.72, [0.14, 0.16, 0.18]);
        // Cubierta trapezoidal metálica clara inclinada hacia dentro
        _addOrientedFrustum(mbArch, b.bx, b.by, b.bz, b.btx, b.btz, fL + 2.45, fW + 2.15, fL + 0.95, fW + 0.75, hStem + 2.72, hStem + 4.15, [0.72, 0.74, 0.76]);
        // Mástil de antenas 5G y telecomunicaciones en la cúspide
        mbArch.mat(5, 190, 20, 0).color(0.76, 0.78, 0.80, 1);
        mbArch.cyl(b.bx, b.by + hStem + 4.1, b.bz, 0.12, b.by + hStem + 8.6, 0.08, 6, true, true);
        _addOrientedPrism(mbArch, b.bx, b.by, b.bz, b.btx, b.btz, 0.55, 0.32, hStem + 5.8, hStem + 7.9, [0.84, 0.86, 0.88]);
      } else {
        // Galería panorámica superior con cubierta abovedada gris metálico oscuro
        _addOrientedPrism(mbArch, b.bx, b.by, b.bz, b.btx, b.btz, b.halfL + 0.1, b.halfW + 0.45, bayH, bayH + 0.55, [0.18, 0.20, 0.23]);
        _addOrientedFrustum(mbArch, b.bx, b.by, b.bz, b.btx, b.btz, b.halfL + 0.1, b.halfW + 0.35, b.halfL + 0.1, b.halfW * 0.55, bayH + 0.55, bayH + 1.75, [0.26, 0.28, 0.32]);
      }
    } else {
      // Tramo de boxes clásicos con barandilla metálica negra continua en la azotea
      for (const sgnW of [-1, 1]) {
        const rx = b.bx + nx * (sgnW * (b.halfW - 0.18));
        const rz = b.bz + nz * (sgnW * (b.halfW - 0.18));
        _addOrientedPrism(mbArch, rx, b.by, rz, b.btx, b.btz, b.halfL, 0.08, bayH + 0.95, bayH + 1.08, [0.12, 0.14, 0.17]);
        _addOrientedPrism(mbArch, rx, b.by, rz, b.btx, b.btz, b.halfL, 0.06, bayH + 0.48, bayH + 0.58, [0.14, 0.16, 0.19]);
        for (const frac of [-0.9, -0.3, 0.3, 0.9]) {
          _addOrientedPrism(
            mbArch,
            rx + b.btx * (b.halfL * frac),
            b.by,
            rz + b.btz * (b.halfL * frac),
            b.btx,
            b.btz,
            0.08,
            0.08,
            bayH,
            bayH + 1.08,
            [0.12, 0.14, 0.17],
          );
        }
      }
      // Bloque terminal con banda blanca superior ("CIRCUIT DE SPA-FRANCORCHAMPS")
      if (i === nB - 1) {
        _addOrientedPrism(mbArch, b.bx, b.by, b.bz, b.btx, b.btz, b.halfL + 0.12, b.halfW + 0.16, bayH - 0.7, bayH + 0.15, [0.88, 0.90, 0.92]);
      }
    }
  }

  if (mbArch.ni > 0 && fallbackSet) {
    fallbackSet.add(mbArch.upload(), 0, 5, 1100);
  }
  _uploadTexturedDrawable(mb, _getPaddockPropTexture("endurance_pits"), fallbackSet, 950);
}
