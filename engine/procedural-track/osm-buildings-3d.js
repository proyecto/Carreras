"use strict";
/**
 * engine/procedural-track/osm-buildings-3d.js
 * Renderizador WebGPU por huella poligonal real para edificios arquitectónicos extraídos de OSM.
 *
 * Responsabilidad Única (SRP):
 * - Generar un atlas procedural de fachadas arquitectónicas (modern_glass, industrial_hall,
 *   concrete_office, brick_villa) y cubiertas (membrana plana y pizarra).
 * - Extruir polígonos 2D arbitrarios (cóncavos o convexos) en coordenadas reales de mundo
 *   con zócalo de cimentación adaptado al relieve del terreno y triangulación ear-clipping.
 * - Subir todos los edificios OSM del circuito en 1 único draw call texturizado.
 */

let _osmBuildingTex = null;

/**
 * Genera y cachea la textura atlas 1024x1024 con 4 estilos arquitectónicos desgastados y 2 cubiertas.
 * @returns {GPUTexture | null} Textura WebGPU o null si no hay dispositivo activo.
 */
function _getOsmBuildingAtlasTex() {
  if (_osmBuildingTex) return _osmBuildingTex;
  if (typeof document === "undefined" || typeof _uploadPaddockCanvas !== "function") return null;
  const W = 1024;
  const H = 1024;
  const cvs = document.createElement("canvas");
  cvs.width = W;
  cvs.height = H;
  const g = cvs.getContext("2d");
  if (!g) return null;

  let seed = 7331;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) | 0;
    return ((seed >>> 0) & 0xffffff) / 0x1000000;
  };

  // Banda 0 (y: 0..204): modern_glass (muro cortina contemporáneo con reflejo de cielo, forjados y zócalo)
  const g0 = g.createLinearGradient(0, 0, 0, 204);
  g0.addColorStop(0.0, "#1b2e42");
  g0.addColorStop(0.45, "#2f506e");
  g0.addColorStop(0.85, "#1a2938");
  g0.addColorStop(1.0, "#121a22");
  g.fillStyle = g0;
  g.fillRect(0, 0, W, 204);
  // Bandas sutiles de reflejo de nubes y profundidad interior por oficina
  for (let row = 0; row < 3; row++) {
    const ry = 10 + row * 58;
    for (let col = 0; col < 16; col++) {
      const rx = col * 64;
      const paneGrad = g.createLinearGradient(rx, ry, rx, ry + 42);
      paneGrad.addColorStop(0, rnd() > 0.45 ? "rgba(175,205,230,0.26)" : "rgba(110,145,175,0.16)");
      paneGrad.addColorStop(0.55, "rgba(22,36,52,0.22)");
      paneGrad.addColorStop(1, rnd() > 0.65 ? "rgba(255,236,198,0.22)" : "rgba(15,24,35,0.35)");
      g.fillStyle = paneGrad;
      g.fillRect(rx + 4, ry + 4, 56, 40);
      // Persiana interior ocasional
      if (rnd() > 0.6) {
        g.fillStyle = "rgba(215,222,230,0.16)";
        g.fillRect(rx + 4, ry + 4, 56, 12 + rnd() * 14);
      }
    }
    // Forjado de aluminio cepillado
    g.fillStyle = "#b8c0c8";
    g.fillRect(0, ry - 4, W, 7);
    g.fillStyle = "#6a737d";
    g.fillRect(0, ry + 3, W, 3);
  }
  g.fillStyle = "#2b333d";
  for (let x = 0; x < W; x += 64) g.fillRect(x, 0, 4, 184);
  // Zócalo oscuro inferior de planta baja
  g.fillStyle = "#2e343b";
  g.fillRect(0, 182, W, 22);

  // Banda 1 (y: 204..408): industrial_hall / karting (chapa grecada antracita, lucernario y portones)
  g.fillStyle = "#3c424a";
  g.fillRect(0, 204, W, 204);
  for (let x = 0; x < W; x += 12) {
    g.fillStyle = "rgba(255,255,255,0.06)";
    g.fillRect(x, 204, 4, 204);
    g.fillStyle = "rgba(0,0,0,0.14)";
    g.fillRect(x + 6, 204, 4, 204);
  }
  // Banda superior corporativa antracita + franja roja discreta de circuito
  g.fillStyle = "#23272d";
  g.fillRect(0, 204, W, 16);
  g.fillStyle = "#a82424";
  g.fillRect(0, 220, W, 8);
  // Lucernario translúcido superior
  for (let x = 20; x < W; x += 128) {
    g.fillStyle = "#20252b";
    g.fillRect(x - 3, 240, 94, 28);
    g.fillStyle = "#8ea3b8";
    g.fillRect(x, 243, 88, 22);
    g.fillStyle = "rgba(255,255,255,0.22)";
    g.fillRect(x, 243, 88, 7);
  }
  // Portones seccionales de taller/boxes + zócalo de hormigón sucio
  g.fillStyle = "#5f646b";
  g.fillRect(0, 384, W, 24);
  for (let x = 22; x < W; x += 128) {
    g.fillStyle = "#1c2026";
    g.fillRect(x - 4, 294, 92, 114);
    g.fillStyle = "#2c323b";
    g.fillRect(x, 298, 84, 108);
    for (let ry = 310; ry < 404; ry += 14) {
      g.fillStyle = "#1d2229";
      g.fillRect(x, ry, 84, 2);
      g.fillStyle = "rgba(255,255,255,0.06)";
      g.fillRect(x, ry + 2, 84, 2);
    }
  }

  // Banda 2 (y: 408..612): concrete_office (paneles prefabricados con juntas, escorrentías y ventanas corridas)
  g.fillStyle = "#b8bcc0";
  g.fillRect(0, 408, W, 204);
  for (let x = 0; x < W; x += 64) {
    const v = 172 + Math.floor(rnd() * 24);
    g.fillStyle = `rgb(${v},${v + 2},${v + 4})`;
    g.fillRect(x + 2, 408, 62, 204);
    g.fillStyle = "rgba(45,50,56,0.38)";
    g.fillRect(x, 408, 2, 204);
  }
  for (let row = 0; row < 3; row++) {
    const wy = 422 + row * 62;
    g.fillStyle = "#7a818a";
    g.fillRect(0, wy - 5, W, 4);
    for (let x = 8; x < W; x += 64) {
      g.fillStyle = "#1b2836";
      g.fillRect(x, wy, 48, 34);
      g.fillStyle = "rgba(150,185,215,0.22)";
      g.fillRect(x + 2, wy + 2, 44, 12);
      g.fillStyle = "#525a64";
      g.fillRect(x + 23, wy, 2, 34);
    }
  }
  // Escorrentías de lluvia y zócalo oscuro
  for (let i = 0; i < 40; i++) {
    g.fillStyle = "rgba(48,52,50,0.12)";
    g.fillRect(rnd() * W, 408, 3 + rnd() * 6, 30 + rnd() * 90);
  }
  g.fillStyle = "#484e56";
  g.fillRect(0, 586, W, 26);

  // Banda 3 (y: 612..816): brick_villa (mampostería de piedra/ladrillo belga de las Ardenas)
  g.fillStyle = "#b89f82";
  g.fillRect(0, 612, W, 204);
  // Hiladas de ladrillo/piedra natural con variación cromática
  for (let y = 612; y < 774; y += 9) {
    const off = ((y / 9) | 0) % 2 ? 12 : 0;
    for (let x = -12; x < W; x += 24) {
      const tone = 0.84 + rnd() * 0.28;
      g.fillStyle = `rgb(${Math.round(166 * tone)},${Math.round(134 * tone)},${Math.round(104 * tone)})`;
      g.fillRect(x + off + 1, y + 1, 22, 7);
    }
  }
  // Zócalo inferior de piedra gris valona
  g.fillStyle = "#6c6860";
  g.fillRect(0, 774, W, 42);
  for (let y = 776; y < 814; y += 12) {
    for (let x = 0; x < W; x += 28) {
      const st = 86 + Math.floor(rnd() * 34);
      g.fillStyle = `rgb(${st},${st - 2},${st - 6})`;
      g.fillRect(x + 1, y + 1, 26, 10);
    }
  }
  // Ventanas tradicionales europeas con dintel de piedra, marco blanco y reflejo oscuro
  for (let row = 0; row < 2; row++) {
    const wy = 632 + row * 68;
    for (let x = 22; x < W; x += 88) {
      g.fillStyle = "#5c5852";
      g.fillRect(x - 6, wy - 7, 54, 7); // dintel piedra
      g.fillRect(x - 6, wy + 40, 54, 5); // alféizar piedra
      g.fillStyle = "#e2dfd7";
      g.fillRect(x - 3, wy, 48, 40); // marco blanco
      g.fillStyle = "#1b2836";
      g.fillRect(x + 1, wy + 3, 40, 34);
      g.fillStyle = "rgba(180,205,225,0.22)";
      g.fillRect(x + 2, wy + 4, 38, 12);
      g.fillStyle = "#dedbd2";
      g.fillRect(x + 20, wy + 3, 3, 34);
      g.fillRect(x + 1, wy + 18, 40, 3);
    }
  }

  // Banda 4 (y: 816..1024): cubiertas (izquierda grava/membrana plana con claraboyas; derecha pizarra belga)
  g.fillStyle = "#5c6168";
  g.fillRect(0, 816, 512, 208);
  for (let x = 0; x < 512; x += 32) {
    g.fillStyle = "rgba(30,34,38,0.24)";
    g.fillRect(x, 816, 2, 208);
  }
  // Claraboyas y unidades técnicas en cubierta plana
  for (let i = 0; i < 6; i++) {
    const ux = 36 + i * 78;
    const uy = 846 + (i % 2) * 76;
    g.fillStyle = "#41464d";
    g.fillRect(ux, uy, 44, 28);
    g.fillStyle = "#8a98a6";
    g.fillRect(ux + 4, uy + 4, 36, 20);
  }
  // Pizarra oscura de las Ardenas (hiladas escalonadas)
  g.fillStyle = "#292f38";
  g.fillRect(512, 816, 512, 208);
  for (let y = 816; y < 1024; y += 14) {
    const off = ((y / 14) | 0) % 2 ? 14 : 0;
    for (let x = 512; x < 1024; x += 28) {
      const sv = 38 + Math.floor(rnd() * 20);
      g.fillStyle = `rgb(${sv},${sv + 5},${sv + 12})`;
      g.fillRect(x + off + 1, y + 1, 26, 12);
    }
  }

  // Grano sutil arquitectónico global para eliminar el aspecto vectorial plano
  const img = g.getImageData(0, 0, W, H);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (rnd() - 0.5) * 20;
    d[i] = Math.max(12, Math.min(250, d[i] + n));
    d[i + 1] = Math.max(12, Math.min(250, d[i + 1] + n));
    d[i + 2] = Math.max(12, Math.min(250, d[i + 2] + n));
  }
  g.putImageData(img, 0, 0);

  _osmBuildingTex = _uploadPaddockCanvas("osm_buildings_atlas_v2", cvs);
  return _osmBuildingTex;
}

/**
 * Calcula el área con signo de un polígono 2D en el plano XZ.
 * @param {Array<[number, number]>} poly - Lista de vértices [x, z].
 * @returns {number} Área con signo (> 0 indica sentido antihorario en XZ).
 */
function _signedAreaXZ(poly) {
  let acc = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    acc += a[0] * b[1] - b[0] * a[1];
  }
  return acc * 0.5;
}

/**
 * Comprueba si un punto 2D está dentro del triángulo (a, b, c).
 * @param {[number, number]} p - Punto a comprobar.
 * @param {[number, number]} a - Vértice A.
 * @param {[number, number]} b - Vértice B.
 * @param {[number, number]} c - Vértice C.
 * @returns {boolean} True si p está en el interior del triángulo.
 */
function _ptInTriXZ(p, a, b, c) {
  const c1 = (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
  const c2 = (c[0] - b[0]) * (p[1] - b[1]) - (c[1] - b[1]) * (p[0] - b[0]);
  const c3 = (a[0] - c[0]) * (p[1] - c[1]) - (a[1] - c[1]) * (p[0] - c[0]);
  return (c1 >= -1e-5 && c2 >= -1e-5 && c3 >= -1e-5) || (c1 <= 1e-5 && c2 <= 1e-5 && c3 <= 1e-5);
}

/**
 * Triangula un polígono 2D simple (convexo o cóncavo) mediante ear-clipping.
 * @param {Array<[number, number]>} poly - Vértices orientados con área positiva en XZ.
 * @returns {Array<[number, number, number]>} Lista de ternas de índices de vértices.
 */
function _earClipXZ(poly) {
  const idx = poly.map((_, i) => i);
  const tris = [];
  let guard = poly.length * poly.length + 16;
  while (idx.length > 3 && guard-- > 0) {
    let clipped = false;
    for (let i = 0; i < idx.length; i++) {
      const ia = idx[(i - 1 + idx.length) % idx.length];
      const ib = idx[i];
      const ic = idx[(i + 1) % idx.length];
      const a = poly[ia];
      const b = poly[ib];
      const c = poly[ic];
      const cross = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      if (cross <= 1e-4) continue;
      let hasInside = false;
      for (let j = 0; j < idx.length; j++) {
        const ip = idx[j];
        if (ip === ia || ip === ib || ip === ic) continue;
        if (_ptInTriXZ(poly[ip], a, b, c)) {
          hasInside = true;
          break;
        }
      }
      if (!hasInside) {
        tris.push([ia, ib, ic]);
        idx.splice(i, 1);
        clipped = true;
        break;
      }
    }
    if (!clipped) break;
  }
  if (idx.length === 3) tris.push([idx[0], idx[1], idx[2]]);
  return tris;
}

/**
 * Devuelve el rango vertical [v0, v1] del atlas para el estilo arquitectónico indicado.
 * @param {string} style - Estilo arquitectónico (modern_glass, industrial_hall, concrete_office, brick_villa).
 * @returns {[number, number]} Coordenadas V [top, bottom] en [0..1].
 */
function _facadeBandV(style) {
  if (style === "modern_glass") return [0.005, 0.195];
  if (style === "industrial_hall" || style === "paddock_garage") return [0.205, 0.395];
  if (style === "brick_villa") return [0.605, 0.795];
  return [0.405, 0.595];
}

/**
 * Construye y sube todos los edificios arquitectónicos OSM (trk.osmBuildings) en 1 draw call.
 * @param {object} ctx - Contexto de circuito procedural (trk, sampleTerrain).
 * @param {object} set - RenderSet fallback si la textura WebGPU no está disponible.
 * @returns {void}
 */
function buildProceduralOsmBuildings(ctx, set) {
  const trk = ctx && ctx.trk;
  const sampleTerrain = ctx && ctx.sampleTerrain;
  if (
    !trk ||
    !Array.isArray(trk.osmBuildings) ||
    trk.osmBuildings.length === 0 ||
    typeof MeshBuilder === "undefined" ||
    typeof _addPaddockQuadChecked !== "function"
  ) {
    return;
  }

  const mb = new MeshBuilder(Math.max(4096, trk.osmBuildings.length * 96));
  const roofV0 = 0.81;
  const roofV1 = 0.99;

  for (const b of trk.osmBuildings) {
    if (!b || !Array.isArray(b.footprint) || b.footprint.length < 3) continue;
    const rawPoly = b.footprint.filter((p) => Array.isArray(p) && p.length >= 2);
    if (rawPoly.length < 3) continue;
    const poly = _signedAreaXZ(rawPoly) < 0 ? rawPoly.slice().reverse() : rawPoly;

    let minY = Infinity;
    let maxY = -Infinity;
    let sumY = 0;
    for (const p of poly) {
      const y = typeof sampleTerrain === "function" ? sampleTerrain(p[0], p[1]).y : 0;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      sumY += y;
    }
    const baseY = Number.isFinite(minY) ? minY - 1.8 : -1.8;
    const avgY = sumY / poly.length;
    const height = Math.max(3.5, Math.min(30, Number(b.height) || 7.5));
    const topY = Math.max(avgY + height, (Number.isFinite(maxY) ? maxY : avgY) + 2.0);
    const [vTop, vBot] = _facadeBandV(b.style);
    const isDarkRoof = b.roofShape === "gabled" || b.style === "brick_villa";
    const roofU0 = isDarkRoof ? 0.52 : 0.02;
    const roofU1 = isDarkRoof ? 0.98 : 0.48;
    const wallRough = b.style === "modern_glass" ? 115 : 212;
    const wallMetal = b.style === "modern_glass" ? 28 : 6;
    mb.mat(0, wallRough, wallMetal, 0).color(1, 1, 1, 1);

    // 1. Muros exteriores con normal verificada hacia fuera del polígono (área > 0 en XZ -> normal = (dz, -dx))
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const c = poly[(i + 1) % poly.length];
      const dx = c[0] - a[0];
      const dz = c[1] - a[1];
      const edgeLen = Math.hypot(dx, dz);
      if (edgeLen < 0.25) continue;
      const outNx = dz / edgeLen;
      const outNz = -dx / edgeLen;
      const uSpan = Math.max(0.25, edgeLen / 12.0);
      _addPaddockQuadChecked(
        mb,
        [a[0], baseY, a[1]],
        [a[0], topY, a[1]],
        [c[0], topY, c[1]],
        [c[0], baseY, c[1]],
        [0, vBot],
        [0, vTop],
        [uSpan, vTop],
        [uSpan, vBot],
        outNx,
        0,
        outNz,
      );
      // Peto / cornisa metálica superior en cubiertas planas para romper el borde de caja
      if (!isDarkRoof) {
        _addPaddockQuadChecked(
          mb,
          [a[0], topY, a[1]],
          [a[0], topY + 0.42, a[1]],
          [c[0], topY + 0.42, c[1]],
          [c[0], topY, c[1]],
          [0.52, roofV0],
          [0.52, roofV0 + 0.04],
          [0.98, roofV0 + 0.04],
          [0.98, roofV0],
          outNx,
          0,
          outNz,
        );
      }
    }

    // 2. Cubierta: tejado de pizarra a dos aguas para edificios tradicionales (brick_villa / gabled)
    // o cubierta plana triangulada por ear-clipping para naves y centros modernos
    mb.mat(0, 224, 6, 0).color(1, 1, 1, 1);
    if (
      isDarkRoof &&
      Number.isFinite(b.cx) &&
      Number.isFinite(b.cz) &&
      Number.isFinite(b.ux) &&
      Number.isFinite(b.uz) &&
      Number.isFinite(b.length) &&
      Number.isFinite(b.width)
    ) {
      const ux = b.ux, uz = b.uz;
      const vx = -uz, vz = ux;
      const hl = b.length * 0.5 + 0.35;
      const hw = b.width * 0.5 + 0.35;
      const ridgeH = Math.max(2.0, Math.min(4.8, b.width * 0.24));
      const pt = (u, v, y) => [b.cx + ux * u + vx * v, y, b.cz + uz * u + vz * v];
      const eL0 = pt(-hl, -hw, topY), eL1 = pt(hl, -hw, topY);
      const eR0 = pt(-hl, hw, topY), eR1 = pt(hl, hw, topY);
      const r0 = pt(-hl, 0, topY + ridgeH), r1 = pt(hl, 0, topY + ridgeH);
      const slopeL = Math.hypot(hw, ridgeH) || 1;
      const nLy = hw / slopeL, nLv = -ridgeH / slopeL;
      _addPaddockQuadChecked(
        mb, eL0, r0, r1, eL1,
        [roofU0, roofV1], [roofU0, roofV0], [roofU1, roofV0], [roofU1, roofV1],
        vx * nLv, nLy, vz * nLv,
      );
      _addPaddockQuadChecked(
        mb, eR1, r1, r0, eR0,
        [roofU0, roofV1], [roofU0, roofV0], [roofU1, roofV0], [roofU1, roofV1],
        -vx * nLv, nLy, -vz * nLv,
      );
      // Hastiales triangulares delantero y trasero
      const g0 = mb.v(eL0[0], eL0[1], eL0[2], -ux, 0, -uz, 0, vBot);
      const g1 = mb.v(eR0[0], eR0[1], eR0[2], -ux, 0, -uz, 0.5, vBot);
      const g2 = mb.v(r0[0], r0[1], r0[2], -ux, 0, -uz, 0.25, vTop);
      mb.tri(g0, g1, g2);
      const g3 = mb.v(eR1[0], eR1[1], eR1[2], ux, 0, uz, 0, vBot);
      const g4 = mb.v(eL1[0], eL1[1], eL1[2], ux, 0, uz, 0.5, vBot);
      const g5 = mb.v(r1[0], r1[1], r1[2], ux, 0, uz, 0.25, vTop);
      mb.tri(g3, g4, g5);
    } else {
      const tris = _earClipXZ(poly);
      let minX = Infinity;
      let maxX = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;
      for (const p of poly) {
        if (p[0] < minX) minX = p[0];
        if (p[0] > maxX) maxX = p[0];
        if (p[1] < minZ) minZ = p[1];
        if (p[1] > maxZ) maxZ = p[1];
      }
      const spanX = Math.max(1, maxX - minX);
      const spanZ = Math.max(1, maxZ - minZ);
      for (const [ia, ib, ic] of tris) {
        const pa = poly[ia];
        const pb = poly[ib];
        const pc = poly[ic];
        const ua = roofU0 + ((pa[0] - minX) / spanX) * (roofU1 - roofU0);
        const va = roofV0 + ((pa[1] - minZ) / spanZ) * (roofV1 - roofV0);
        const ub = roofU0 + ((pb[0] - minX) / spanX) * (roofU1 - roofU0);
        const vb = roofV0 + ((pb[1] - minZ) / spanZ) * (roofV1 - roofV0);
        const uc = roofU0 + ((pc[0] - minX) / spanX) * (roofU1 - roofU0);
        const vc = roofV0 + ((pc[1] - minZ) / spanZ) * (roofV1 - roofV0);
        const i0 = mb.v(pa[0], topY + 0.12, pa[1], 0, 1, 0, ua, va);
        const i1 = mb.v(pc[0], topY + 0.12, pc[1], 0, 1, 0, uc, vc);
        const i2 = mb.v(pb[0], topY + 0.12, pb[1], 0, 1, 0, ub, vb);
        mb.tri(i0, i1, i2);
      }
    }
  }

  const tex = _getOsmBuildingAtlasTex();
  if (typeof _uploadTexturedDrawable === "function") {
    _uploadTexturedDrawable(mb, tex, set, 1200, 7);
  } else if (set && mb.ni > 0) {
    set.add(mb.upload(), 0, 5, 1200);
  }
}
