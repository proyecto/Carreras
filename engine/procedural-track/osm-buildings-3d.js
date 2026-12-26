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
 * Genera y cachea la textura atlas 1024x1024 con 4 estilos de fachada y 2 cubiertas.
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

  // Banda 0 (y: 0..204): modern_glass (muro cortina acristalado de centro de prensa / VIP)
  const g0 = g.createLinearGradient(0, 0, 0, 204);
  g0.addColorStop(0, "#1d3247");
  g0.addColorStop(0.5, "#2b4d6d");
  g0.addColorStop(1, "#162433");
  g.fillStyle = g0;
  g.fillRect(0, 0, W, 204);
  g.fillStyle = "#cfd6df";
  for (let y = 0; y < 204; y += 51) g.fillRect(0, y, W, 7);
  g.fillStyle = "#94a3b8";
  for (let x = 0; x < W; x += 48) g.fillRect(x, 0, 4, 204);
  g.fillStyle = "rgba(255, 238, 196, 0.28)";
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 10; c++) {
      if ((r * 7 + c * 3) % 3 === 0) g.fillRect(c * 96 + 10, r * 51 + 14, 72, 26);
    }
  }

  // Banda 1 (y: 204..408): industrial_hall / paddock_garage (chapa grecada y portones)
  g.fillStyle = "#525a64";
  g.fillRect(0, 204, W, 204);
  g.fillStyle = "#464e57";
  for (let x = 0; x < W; x += 16) g.fillRect(x, 204, 6, 204);
  g.fillStyle = "#b91c1c";
  g.fillRect(0, 204, W, 14);
  g.fillStyle = "#9fb3c8";
  for (let x = 28; x < W; x += 128) g.fillRect(x, 232, 76, 26);
  g.fillStyle = "#262c34";
  for (let x = 24; x < W; x += 128) {
    g.fillRect(x, 292, 84, 116);
    g.fillStyle = "#374151";
    for (let ry = 304; ry < 404; ry += 14) g.fillRect(x + 4, ry, 76, 3);
    g.fillStyle = "#262c34";
  }

  // Banda 2 (y: 408..612): concrete_office (hormigón arquitectónico y ventanas corridas)
  g.fillStyle = "#c9ccd1";
  g.fillRect(0, 408, W, 204);
  g.fillStyle = "#aeb4bc";
  for (let x = 0; x < W; x += 64) g.fillRect(x, 408, 3, 204);
  for (let y = 408; y < 612; y += 68) {
    g.fillStyle = "#8f96a0";
    g.fillRect(0, y, W, 5);
    g.fillStyle = "#223447";
    for (let x = 14; x < W; x += 64) g.fillRect(x, y + 18, 40, 34);
  }
  g.fillStyle = "#4b525c";
  g.fillRect(0, 588, W, 24);

  // Banda 3 (y: 612..816): brick_villa (fachada europea cálida con zócalo de piedra)
  g.fillStyle = "#c8b398";
  g.fillRect(0, 612, W, 204);
  g.fillStyle = "#7d7468";
  g.fillRect(0, 774, W, 42);
  for (let row = 0; row < 2; row++) {
    const wy = 636 + row * 70;
    for (let x = 22; x < W; x += 88) {
      g.fillStyle = "#4d3627";
      g.fillRect(x - 6, wy - 4, 52, 46);
      g.fillStyle = "#1e2e3d";
      g.fillRect(x, wy, 40, 38);
      g.fillStyle = "#d9d2c7";
      g.fillRect(x + 18, wy, 4, 38);
    }
  }

  // Banda 4 (y: 816..1024): cubiertas (izquierda membrana plana gris, derecha pizarra oscura)
  g.fillStyle = "#6c727a";
  g.fillRect(0, 816, 512, 208);
  g.fillStyle = "#5c626a";
  for (let x = 0; x < 512; x += 32) g.fillRect(x, 816, 4, 208);
  g.fillStyle = "#30363f";
  g.fillRect(512, 816, 512, 208);
  g.fillStyle = "#242930";
  for (let y = 824; y < 1024; y += 16) g.fillRect(512, y, 512, 4);

  _osmBuildingTex = _uploadPaddockCanvas("osm_buildings_atlas_v1", cvs);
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
      const uSpan = Math.max(0.25, Math.min(4.0, edgeLen / 14.0));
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
    }

    // 2. Cubierta triangulada por ear-clipping (soporta huellas en L, U, T o cóncavas)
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
      const i0 = mb.v(pa[0], topY, pa[1], 0, 1, 0, ua, va);
      const i1 = mb.v(pc[0], topY, pc[1], 0, 1, 0, uc, vc);
      const i2 = mb.v(pb[0], topY, pb[1], 0, 1, 0, ub, vb);
      mb.tri(i0, i1, i2);
    }
  }

  const tex = _getOsmBuildingAtlasTex();
  if (typeof _uploadTexturedDrawable === "function") {
    _uploadTexturedDrawable(mb, tex, set, 1200, 7);
  } else if (set && mb.ni > 0) {
    set.add(mb.upload(), 0, 5, 1200);
  }
}
