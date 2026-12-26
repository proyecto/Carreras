"use strict";
/**
 * tools/track-editor/track-math.js
 * Utilidades geométricas 2D de trazado (s, d <-> X, Z), proyecciones y hit-testing.
 * Responsabilidad Única (SRP):
 * - Evaluar trackPos(trk, s, d) idéntico a engine/track-factory.js.
 * - Proyectar coordenadas de mundo (x, z) a (s, d, side, idx, y).
 * - Proveer conversiones mundo <-> pantalla y polígonos orientados para gradas/boxes/parkings.
 */

/**
 * Normaliza la coordenada longitudinal s al rango [0, L).
 * @param {number} s - Coordenada longitudinal.
 * @param {number} L - Longitud total del circuito.
 * @returns {number}
 */
export function normS(s, L) {
  if (!L || L <= 0) return 0;
  const r = s % L;
  return r < 0 ? r + L : r;
}

/**
 * Devuelve la longitud total del circuito en metros.
 * @param {object} trk - Circuito JSON.
 * @returns {number}
 */
export function trackLength(trk) {
  if (!trk || !Array.isArray(trk.points)) return 0;
  return trk.points.length * (trk.ds || 4);
}

/**
 * Calcula posición (x, y, z) y tangente unitaria (tx, tz) para (s, d) en el circuito.
 * @param {object} trk - Circuito JSON.
 * @param {number} s - Distancia longitudinal en metros.
 * @param {number} [d=0] - Desplazamiento lateral (+ derecha, - izquierda).
 * @returns {{ x: number, y: number, z: number, tx: number, tz: number, nx: number, nz: number }}
 */
export function trackPos(trk, s, d = 0) {
  const pts = trk.points;
  const n = pts.length;
  const ds = trk.ds || 4;
  const u = normS(s, n * ds) / ds;
  const i0 = Math.floor(u) % n;
  const i1 = (i0 + 1) % n;
  const f = u - Math.floor(u);
  const p0 = pts[i0];
  const p1 = pts[i1];
  const pPrev = pts[(i0 - 1 + n) % n];
  const pNext = pts[(i1 + 1) % n];
  const x0 = p0[0], y0 = p0[1], z0 = p0[2];
  const x1 = p1[0], y1 = p1[1], z1 = p1[2];
  const tx0 = p1[0] - pPrev[0], tz0 = p1[2] - pPrev[2];
  const tx1 = pNext[0] - p0[0], tz1 = pNext[2] - p0[2];
  const tx = tx0 + (tx1 - tx0) * f;
  const tz = tz0 + (tz1 - tz0) * f;
  const len = Math.hypot(tx, tz) || 1;
  const ux = tx / len;
  const uz = tz / len;
  const nx = -uz;
  const nz = ux;
  return {
    x: x0 + (x1 - x0) * f + nx * d,
    y: y0 + (y1 - y0) * f,
    z: z0 + (z1 - z0) * f + nz * d,
    tx: ux,
    tz: uz,
    nx,
    nz,
  };
}

/**
 * Proyecta un punto de mundo (wx, wz) sobre la línea central del circuito.
 * @param {object} trk - Circuito JSON.
 * @param {number} wx - Coordenada X en metros.
 * @param {number} wz - Coordenada Z en metros.
 * @returns {{ s: number, d: number, side: number, idx: number, y: number, dist: number }}
 */
export function projectXZ(trk, wx, wz) {
  const pts = trk.points;
  const n = pts.length;
  const ds = trk.ds || 4;
  let bestI = 0;
  let bestD2 = Infinity;
  for (let i = 0; i < n; i++) {
    const dx = wx - pts[i][0];
    const dz = wz - pts[i][2];
    const d2 = dx * dx + dz * dz;
    if (d2 < bestD2) {
      bestD2 = d2;
      bestI = i;
    }
  }
  const p0 = pts[bestI];
  const p1 = pts[(bestI + 1) % n];
  const tx = p1[0] - p0[0];
  const tz = p1[2] - p0[2];
  const l = Math.hypot(tx, tz) || 1;
  const ux = tx / l;
  const uz = tz / l;
  const nx = -uz;
  const nz = ux;
  const dx = wx - p0[0];
  const dz = wz - p0[2];
  const along = Math.max(0, Math.min(l, dx * ux + dz * uz));
  const sd = dx * nx + dz * nz;
  return {
    s: normS(bestI * ds + (along / l) * ds, n * ds),
    d: sd,
    side: sd < 0 ? -1 : 1,
    idx: bestI,
    y: p0[1] + (p1[1] - p0[1]) * (along / l),
    dist: Math.abs(sd),
  };
}

/**
 * Convierte coordenadas de mundo (wx, wz) a píxeles de canvas.
 * @param {{ cx: number, cz: number, scale: number, w: number, h: number }} view - Cámara 2D.
 * @param {number} wx - Coordenada X en mundo.
 * @param {number} wz - Coordenada Z en mundo.
 * @returns {[number, number]} Coordenadas [sx, sy] en pantalla.
 */
export function worldToScreen(view, wx, wz) {
  return [
    view.w * 0.5 + (wx - view.cx) * view.scale,
    view.h * 0.5 + (wz - view.cz) * view.scale,
  ];
}

/**
 * Convierte píxeles de canvas a coordenadas de mundo (wx, wz).
 * @param {{ cx: number, cz: number, scale: number, w: number, h: number }} view - Cámara 2D.
 * @param {number} sx - X en pantalla.
 * @param {number} sy - Y en pantalla.
 * @returns {[number, number]} Coordenadas [wx, wz] en metros.
 */
export function screenToWorld(view, sx, sy) {
  return [
    view.cx + (sx - view.w * 0.5) / view.scale,
    view.cz + (sy - view.h * 0.5) / view.scale,
  ];
}

/**
 * Calcula las 4 esquinas en mundo [x, z] de una grada recta o banda lateral [s0..s1, d0..d1].
 * @param {object} trk - Circuito JSON.
 * @param {number} s0 - Inicio longitudinal.
 * @param {number} s1 - Fin longitudinal.
 * @param {number} d0 - Distancia lateral interior (>0).
 * @param {number} d1 - Distancia lateral exterior (>d0).
 * @param {number} side - Lado (-1 izquierda, +1 derecha).
 * @param {number} [yawOffset=0] - Rotación adicional en radianes.
 * @returns {Array<[number, number]>}
 */
export function standRectWorld(trk, s0, s1, d0, d1, side, yawOffset = 0) {
  const midS = (s0 + s1) * 0.5;
  const halfL = Math.abs(s1 - s0) * 0.5;
  const o = trackPos(trk, midS, 0);
  const c = Math.cos(yawOffset);
  const s = Math.sin(yawOffset);
  const tx = o.tx * c - o.tz * s;
  const tz = o.tx * s + o.tz * c;
  const nx = -tz * side;
  const nz = tx * side;
  const pt = (l, d) => [o.x + tx * l + nx * d, o.z + tz * l + nz * d];
  return [pt(-halfL, d0), pt(halfL, d0), pt(halfL, d1), pt(-halfL, d1)];
}

/**
 * Comprueba si un punto 2D está dentro de un polígono cerrado (ray-casting).
 * @param {number} px - X del punto.
 * @param {number} pz - Z del punto.
 * @param {Array<[number, number]>} poly - Lista de vértices [x, z].
 * @returns {boolean}
 */
export function pointInPoly(px, pz, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], zi = poly[i][1];
    const xj = poly[j][0], zj = poly[j][1];
    const intersect =
      zi > pz !== zj > pz && px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}
