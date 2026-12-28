"use strict";
/**
 * engine/procedural-track/pit-crew-3d.js - Mecánicos e ingenieros 3D procedurales en boxes.
 *
 * Responsabilidad Única (SRP):
 * - Construir mecánicos 3D articulados (casco con visera, mono ignífugo por equipo,
 *   brazos, piernas y herramientas: pistolas neumáticas, gato rápido y piruleta FIA)
 *   en un único lote MeshBuilder (1 draw call) compatible con pit lanes con wrap-around.
 */

const _PIT_TEAM_PALETTES = [
  { suit: [0.80, 0.12, 0.10], accent: [0.95, 0.85, 0.12], helmet: [0.92, 0.92, 0.94] }, // Scuderia rojo
  { suit: [0.10, 0.14, 0.24], accent: [0.95, 0.72, 0.08], helmet: [0.12, 0.16, 0.28] }, // Azul marino/amarillo
  { suit: [0.14, 0.16, 0.18], accent: [0.08, 0.78, 0.72], helmet: [0.85, 0.88, 0.90] }, // Plata/turquesa
  { suit: [0.92, 0.42, 0.06], accent: [0.10, 0.12, 0.15], helmet: [0.95, 0.48, 0.08] }, // Papaya
  { suit: [0.06, 0.34, 0.24], accent: [0.76, 0.92, 0.14], helmet: [0.08, 0.38, 0.26] }, // British Racing Green
  { suit: [0.10, 0.32, 0.76], accent: [0.92, 0.16, 0.46], helmet: [0.92, 0.94, 0.96] }, // Azul/magenta
  { suit: [0.88, 0.88, 0.90], accent: [0.82, 0.12, 0.14], helmet: [0.16, 0.16, 0.18] }, // Blanco/rojo
  { suit: [0.16, 0.18, 0.20], accent: [0.22, 0.82, 0.28], helmet: [0.20, 0.84, 0.28] }, // Negro/verde flúor
];

/**
 * Añade una caja 3D orientada en el plano XZ usando la base ortonormal (fx, fz) y (rx, rz).
 * @param {any} mb Instancia de MeshBuilder.
 * @param {number} cx Centro X.
 * @param {number} cy Centro Y.
 * @param {number} cz Centro Z.
 * @param {number} fx Componente X del vector frontal.
 * @param {number} fz Componente Z del vector frontal.
 * @param {number} rx Componente X del vector lateral derecho.
 * @param {number} rz Componente Z del vector lateral derecho.
 * @param {number} hx Semiancho lateral (eje R).
 * @param {number} hy Semialtura vertical (eje Y).
 * @param {number} hz Semiprofundidad frontal (eje F).
 * @returns {void}
 */
function _addOrientedBox(mb, cx, cy, cz, fx, fz, rx, rz, hx, hy, hz) {
  const x0 = cx - rx * hx - fx * hz, z0 = cz - rz * hx - fz * hz;
  const x1 = cx + rx * hx - fx * hz, z1 = cz + rz * hx - fz * hz;
  const x2 = cx + rx * hx + fx * hz, z2 = cz + rz * hx + fz * hz;
  const x3 = cx - rx * hx + fx * hz, z3 = cz - rz * hx + fz * hz;
  const yb = cy - hy, yt = cy + hy;
  // Tapa superior e inferior
  mb.quad(x0, yt, z0, x3, yt, z3, x2, yt, z2, x1, yt, z1);
  mb.quad(x0, yb, z0, x1, yb, z1, x2, yb, z2, x3, yb, z3);
  // 4 caras laterales
  mb.quad(x0, yb, z0, x0, yt, z0, x1, yt, z1, x1, yb, z1);
  mb.quad(x1, yb, z1, x1, yt, z1, x2, yt, z2, x2, yb, z2);
  mb.quad(x2, yb, z2, x2, yt, z2, x3, yt, z3, x3, yb, z3);
  mb.quad(x3, yb, z3, x3, yt, z3, x0, yt, z0, x0, yb, z0);
}

/**
 * Construye un mecánico 3D completo (botas, piernas, mono, casco con visera y herramienta opcional).
 * @param {any} mb Instancia de MeshBuilder.
 * @param {number} x Posición X en mundo.
 * @param {number} y Altura Y del suelo.
 * @param {number} z Posición Z en mundo.
 * @param {number} fx Dirección frontal X (hacia donde mira).
 * @param {number} fz Dirección frontal Z (hacia donde mira).
 * @param {{ suit: number[], accent: number[], helmet: number[] }} pal Paleta de equipo.
 * @param {string} role Rol: "gun" | "jack" | "lollipop" | "engineer" | "stand".
 * @returns {void}
 */
function _addMechanic3D(mb, x, y, z, fx, fz, pal, role) {
  const len = Math.hypot(fx, fz) || 1;
  fx /= len;
  fz /= len;
  const rx = -fz;
  const rz = fx;
  const crouch = role === "gun" || role === "jack";
  const legH = crouch ? 0.56 : 0.82;
  const torsoH = 0.54;
  const torsoY = y + legH + torsoH * 0.5;
  const headY = y + legH + torsoH + 0.16;

  // Botas negras ignífugas
  mb.mat(5).color(0.08, 0.08, 0.09);
  _addOrientedBox(mb, x - rx * 0.11 + fx * 0.04, y + 0.06, z - rz * 0.11 + fz * 0.04, fx, fz, rx, rz, 0.065, 0.06, 0.13);
  _addOrientedBox(mb, x + rx * 0.11 + fx * 0.04, y + 0.06, z + rz * 0.11 + fz * 0.04, fx, fz, rx, rz, 0.065, 0.06, 0.13);

  // Piernas con mono de equipo
  mb.mat(5).color(pal.suit[0] * 0.88, pal.suit[1] * 0.88, pal.suit[2] * 0.88);
  mb.cyl(x - rx * 0.11, y + 0.10, z - rz * 0.11, 0.075, y + legH + 0.04, 0.085, 6, true, true);
  mb.cyl(x + rx * 0.11, y + 0.10, z + rz * 0.11, 0.075, y + legH + 0.04, 0.085, 6, true, true);

  // Torso + franja de equipo en pecho/hombros
  mb.mat(5).color(pal.suit[0], pal.suit[1], pal.suit[2]);
  _addOrientedBox(mb, x, torsoY, z, fx, fz, rx, rz, 0.21, torsoH * 0.5, 0.125);
  mb.mat(5).color(pal.accent[0], pal.accent[1], pal.accent[2]);
  _addOrientedBox(mb, x, torsoY + 0.12, z, fx, fz, rx, rz, 0.22, 0.055, 0.132);

  // Brazos extendidos hacia delante según el rol + guantes
  const armFwd = crouch || role === "lollipop" ? 0.24 : 0.12;
  const armY = torsoY + (role === "lollipop" ? 0.08 : -0.02);
  mb.mat(5).color(pal.suit[0] * 0.94, pal.suit[1] * 0.94, pal.suit[2] * 0.94);
  _addOrientedBox(mb, x - rx * 0.25 + fx * armFwd * 0.5, armY, z - rz * 0.25 + fz * armFwd * 0.5, fx, fz, rx, rz, 0.055, 0.065, 0.14 + armFwd * 0.5);
  _addOrientedBox(mb, x + rx * 0.25 + fx * armFwd * 0.5, armY, z + rz * 0.25 + fz * armFwd * 0.5, fx, fz, rx, rz, 0.055, 0.065, 0.14 + armFwd * 0.5);
  mb.mat(5).color(0.10, 0.10, 0.11);
  _addOrientedBox(mb, x - rx * 0.22 + fx * (armFwd + 0.12), armY, z - rz * 0.22 + fz * (armFwd + 0.12), fx, fz, rx, rz, 0.05, 0.05, 0.06);
  _addOrientedBox(mb, x + rx * 0.22 + fx * (armFwd + 0.12), armY, z + rz * 0.22 + fz * (armFwd + 0.12), fx, fz, rx, rz, 0.05, 0.05, 0.06);

  // Casco FIA integral + visera oscura (o auriculares de radio si es ingeniero)
  if (role === "engineer") {
    mb.mat(5).color(0.82, 0.66, 0.54);
    mb.cyl(x, headY - 0.11, z, 0.11, headY + 0.11, 0.105, 7, true, true);
    mb.mat(5).color(0.10, 0.11, 0.13);
    _addOrientedBox(mb, x, headY + 0.08, z, fx, fz, rx, rz, 0.135, 0.035, 0.05);
    _addOrientedBox(mb, x - rx * 0.13, headY, z - rz * 0.13, fx, fz, rx, rz, 0.03, 0.065, 0.055);
    _addOrientedBox(mb, x + rx * 0.13, headY, z + rz * 0.13, fx, fz, rx, rz, 0.03, 0.065, 0.055);
  } else {
    mb.mat(5).color(pal.helmet[0], pal.helmet[1], pal.helmet[2]);
    mb.cyl(x, headY - 0.12, z, 0.135, headY + 0.13, 0.125, 8, true, true);
    mb.mat(5).color(0.05, 0.06, 0.09);
    _addOrientedBox(mb, x + fx * 0.095, headY + 0.01, z + fz * 0.095, fx, fz, rx, rz, 0.11, 0.055, 0.055);
  }

  // Herramientas 3D específicas del rol
  if (role === "gun") {
    mb.mat(5).color(0.18, 0.20, 0.24);
    _addOrientedBox(mb, x + fx * 0.44, armY, z + fz * 0.44, fx, fz, rx, rz, 0.05, 0.065, 0.16);
    mb.mat(5).color(0.95, 0.74, 0.08);
    _addOrientedBox(mb, x + fx * 0.60, armY + 0.02, z + fz * 0.60, fx, fz, rx, rz, 0.03, 0.03, 0.06);
  } else if (role === "jack") {
    mb.mat(5).color(0.76, 0.14, 0.12);
    _addOrientedBox(mb, x + fx * 0.56, y + 0.10, z + fz * 0.56, fx, fz, rx, rz, 0.22, 0.04, 0.14);
    mb.mat(5).color(0.70, 0.72, 0.76);
    mb.cyl(x + fx * 0.42, y + 0.12, z + fz * 0.42, 0.022, armY + 0.08, 0.022, 5, true, true);
  } else if (role === "lollipop") {
    const px = x + fx * 0.46;
    const pz = z + fz * 0.46;
    mb.mat(5).color(0.75, 0.78, 0.82);
    mb.cyl(px, y + 0.85, pz, 0.022, y + 2.15, 0.022, 6, true, true);
    mb.mat(6).color(0.95, 0.16, 0.12);
    _addOrientedBox(mb, px, y + 2.15, pz, fx, fz, rx, rz, 0.26, 0.26, 0.035);
    mb.mat(6).color(0.98, 0.98, 0.98);
    _addOrientedBox(mb, px + fx * 0.025, y + 2.15, pz + fz * 0.025, fx, fz, rx, rz, 0.17, 0.06, 0.02);
  }
}

/**
 * Construye todo el equipo de mecánicos e ingenieros 3D en boxes (1 draw call).
 * Soporta pit lanes que cruzan s = 0 (wrap-around, p. ej. Spa-Francorchamps).
 * @param {any} trk Definición del circuito activo.
 * @param {any} set MeshSet principal del circuito procedural.
 * @returns {void}
 */
function buildProceduralPitCrew3D(trk, set) {
  const pit = trk && trk.pit;
  if (
    !pit ||
    !Number.isFinite(pit.laneS0) ||
    !Number.isFinite(pit.laneS1) ||
    typeof trackPos !== "function" ||
    typeof MeshBuilder === "undefined"
  ) {
    return;
  }

  const pitTrk = typeof TRK !== "undefined" && TRK && TRK.L > 0 ? TRK : trk;
  const L =
    (pitTrk && pitTrk.L > 0 ? pitTrk.L : 0) ||
    (trk.N && trk.ds ? trk.N * trk.ds : 0) ||
    (Array.isArray(trk.points) && trk.ds ? trk.points.length * trk.ds : 0);
  if (L <= 0) return;

  const span = (a, b) => (((b - a) % L) + L) % L;
  const laneSpan = span(pit.laneS0, pit.laneS1);
  if (laneSpan < 20) return;

  const side = pit.side < 0 ? -1 : 1;
  const wallD = Math.abs(pit.wallD || 10);
  const outerD = Math.abs(pit.outerD || wallD + 14);
  const hasFlatY = Number.isFinite(pit.flatGroundY);
  const mb = new MeshBuilder(16384);
  const p = new Float64Array(5);

  const placeAt = (s, d, yawMode, pal, role) => {
    trackPos(s, side * d, p);
    const py = hasFlatY ? pit.flatGroundY + 0.02 : p[1] + 0.02;
    const tx = p[3], tz = p[4];
    const nx = -tz * side, nz = tx * side; // Hacia el exterior (edificios de boxes)
    let fx = tx, fz = tz;
    if (yawMode === "back") { fx = -tx; fz = -tz; }
    else if (yawMode === "inward") { fx = -nx; fz = -nz; }
    else if (yawMode === "outward") { fx = nx; fz = nz; }
    _addMechanic3D(mb, p[0], py, p[2], fx, fz, pal, role);
  };

  // 1. Equipo completo de pit stop en el box del jugador (piruleta + gatos + 4 pistolas)
  if (Number.isFinite(pit.boxS)) {
    const bS = pit.boxS;
    const bD = Number.isFinite(pit.boxD) ? Math.abs(pit.boxD) : (wallD + outerD) * 0.5 + 2.2;
    const playerPal = _PIT_TEAM_PALETTES[0];
    // Hombre de la piruleta + gato delantero mirando hacia el coche que llega
    placeAt(bS + 3.6, bD + 0.25, "back", playerPal, "lollipop");
    placeAt(bS + 2.9, bD - 0.35, "back", playerPal, "jack");
    // Gato trasero esperando detrás
    placeAt(bS - 3.3, bD + 0.20, "fwd", playerPal, "jack");
    // 4 mecánicos de pistolas neumáticas (2 lado garaje, 2 lado fast lane bien apartados)
    placeAt(bS + 1.35, bD + 2.15, "inward", playerPal, "gun");
    placeAt(bS - 1.45, bD + 2.15, "inward", playerPal, "gun");
    placeAt(bS + 1.35, bD - 2.35, "outward", playerPal, "gun");
    placeAt(bS - 1.45, bD - 2.35, "outward", playerPal, "gun");
  }

  // 2. Mecánicos de otros equipos delante de los garajes + ingenieros en el pit wall
  const boxStart = Number.isFinite(pit.boxStartS) ? pit.boxStartS : pit.laneS0 + 24;
  const boxSpacing = Math.max(10, pit.boxSpacing || 18);
  const boxCount = Math.min(24, pit.boxCount || 16);
  for (let bi = 0; bi < boxCount; bi++) {
    const sBox = (boxStart + bi * boxSpacing) % L;
    const prog = span(pit.laneS0, sBox);
    if (prog > laneSpan - 8) continue;
    const pal = _PIT_TEAM_PALETTES[bi % _PIT_TEAM_PALETTES.length];

    // Saltar los mecánicos genéricos justo sobre el box del jugador (ya tiene crew completo)
    const distToPlayer = Number.isFinite(pit.boxS)
      ? Math.min(span(sBox, pit.boxS), span(pit.boxS, sBox))
      : 999;
    if (distToPlayer > 7.5) {
      placeAt(sBox - 2.2, outerD - 1.35, "inward", pal, "stand");
      placeAt(sBox + 0.4, outerD - 1.65, "inward", pal, bi % 2 === 0 ? "gun" : "stand");
      placeAt(sBox + 2.6, outerD - 1.25, "inward", pal, "stand");
    }

    // Ingeniero de telemetría con cascos junto a cada puesto del muro de boxes
    if (bi % 2 === 0) {
      placeAt(sBox + 0.6, wallD + 0.85, "outward", pal, "engineer");
    }
  }

  if (mb.ni > 0) {
    set.add(mb.upload(), 0, 5, 360);
  }
}
