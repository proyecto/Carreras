"use strict";
/**
 * engine/procedural-track/wear-textures.js
 * Generador procedural de texturas 512x512 desgastadas para muros, barreras y líneas de pista.
 * Responsabilidad Única (SRP):
 * - Sintetizar texturas repetibles con suciedad, juntas, rozaduras de neumático y desgaste de pintura
 *   para muros de hormigón (concrete_wall), guardarraíles Armco (armco), bloques Tecpro (tecpro)
 *   y líneas blancas de límite de pista (track_line).
 */

/**
 * Crea un generador pseudoaleatorio determinista en [0, 1) para texturas repetibles.
 * @param {number} seed - Semilla entera inicial.
 * @returns {function(): number} Función generadora.
 */
function _makeWearRand(seed) {
  let s = seed | 0;
  return () => {
    s = (s * 1664525 + 1013904223) | 0;
    return ((s >>> 0) & 0xffffff) / 0x1000000;
  };
}

/**
 * Genera textura de muro de hormigón envejecido: juntas verticales, escorrentías de lluvia,
 * salpicaduras en la base, rozaduras horizontales de goma y desconchones de pintura.
 * @param {number} size - Resolución cuadrada del canvas (ej. 512).
 * @returns {HTMLCanvasElement | null} Canvas generado o null si no hay contexto 2D.
 */
function _buildConcreteWallCanvas(size) {
  const cvs = document.createElement("canvas");
  cvs.width = size;
  cvs.height = size;
  const g = cvs.getContext("2d");
  if (!g) return null;

  const rnd = _makeWearRand(3101);
  // Base neutra clara (~0.88) para modular por el color del muro (blanco FIA o gris boxes)
  g.fillStyle = "#e0e1de";
  g.fillRect(0, 0, size, size);

  // Variación orgánica por paños de hormigón y manchas de humedad
  for (let i = 0; i < 160; i++) {
    const x = rnd() * size;
    const y = rnd() * size;
    const rx = 18 + rnd() * 54;
    const ry = 12 + rnd() * 34;
    const dark = rnd() > 0.42;
    g.fillStyle = dark ? "rgba(75,78,74,0.09)" : "rgba(250,250,246,0.08)";
    for (const ox of [-size, 0, size]) {
      g.beginPath();
      g.ellipse(x + ox, y, rx, ry, 0, 0, Math.PI * 2);
      g.fill();
    }
  }

  // Escorrentías verticales de lluvia/musgo desde el borde superior (v = 0 arriba)
  for (let i = 0; i < 65; i++) {
    const x = rnd() * size;
    const w = 2 + rnd() * 7;
    const len = size * (0.14 + rnd() * 0.48);
    const grad = g.createLinearGradient(0, 0, 0, len);
    grad.addColorStop(0.0, `rgba(42,46,38,${(0.24 + rnd() * 0.18).toFixed(3)})`);
    grad.addColorStop(0.55, `rgba(58,62,54,${(0.09 + rnd() * 0.08).toFixed(3)})`);
    grad.addColorStop(1.0, "rgba(60,62,58,0)");
    g.fillStyle = grad;
    g.fillRect(x, 0, w, len);
  }

  // Banda de suciedad y salpicaduras cerca del suelo (v = 1 abajo)
  const baseGrad = g.createLinearGradient(0, size * 0.68, 0, size);
  baseGrad.addColorStop(0.0, "rgba(52,50,44,0)");
  baseGrad.addColorStop(0.55, "rgba(48,46,40,0.22)");
  baseGrad.addColorStop(1.0, "rgba(32,30,26,0.52)");
  g.fillStyle = baseGrad;
  g.fillRect(0, size * 0.68, size, size * 0.32);

  // Juntas verticales entre bloques prefabricados de hormigón (cada 128 px)
  for (let x = 0; x < size; x += 128) {
    g.fillStyle = "rgba(28,30,32,0.44)";
    g.fillRect(x, 0, 3, size);
    g.fillStyle = "rgba(255,255,255,0.16)";
    g.fillRect(x + 3, 0, 2, size);
    // Desconchones junto a la junta
    for (let k = 0; k < 6; k++) {
      const cy = rnd() * size;
      g.fillStyle = "rgba(70,72,74,0.28)";
      g.fillRect(x - 3 + rnd() * 9, cy, 4 + rnd() * 6, 3 + rnd() * 8);
    }
  }

  // Rozaduras horizontales de neumáticos / impactos a altura de carrocería (30%..75% altura)
  for (let i = 0; i < 26; i++) {
    const x = rnd() * size;
    const y = size * (0.28 + rnd() * 0.46);
    const w = 36 + rnd() * 110;
    const h = 4 + rnd() * 11;
    const alpha = 0.14 + rnd() * 0.24;
    const grad = g.createLinearGradient(x, y, x + w, y);
    grad.addColorStop(0.0, "rgba(22,23,25,0)");
    grad.addColorStop(0.25, `rgba(22,23,25,${alpha.toFixed(3)})`);
    grad.addColorStop(0.75, `rgba(28,30,33,${(alpha * 0.85).toFixed(3)})`);
    grad.addColorStop(1.0, "rgba(22,23,25,0)");
    g.fillStyle = grad;
    for (const ox of [-size, 0, size]) {
      g.fillRect(x + ox, y, w, h);
    }
  }

  // Grano fino de hormigón y micro-poros
  const img = g.getImageData(0, 0, size, size);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (rnd() - 0.5) * 42 + (rnd() < 0.06 ? -36 : 0);
    d[i] = Math.max(40, Math.min(255, d[i] + n));
    d[i + 1] = Math.max(40, Math.min(255, d[i + 1] + n));
    d[i + 2] = Math.max(40, Math.min(255, d[i + 2] + n));
  }
  g.putImageData(img, 0, 0);
  return cvs;
}

/**
 * Genera textura de guardarraíl metálico galvanizado Armco (perfil ondulado W-beam,
 * tornillería, óxido en empalmes y arañazos horizontales de impacto).
 * @param {number} size - Resolución cuadrada del canvas.
 * @returns {HTMLCanvasElement | null} Canvas generado o null si no hay contexto 2D.
 */
function _buildArmcoCanvas(size) {
  const cvs = document.createElement("canvas");
  cvs.width = size;
  cvs.height = size;
  const g = cvs.getContext("2d");
  if (!g) return null;

  const rnd = _makeWearRand(5203);
  // Perfil ondulado horizontal W-beam (2 crestas luminosas + surco central profundo)
  const ribGrad = g.createLinearGradient(0, 0, 0, size);
  ribGrad.addColorStop(0.0, "#7c828a");
  ribGrad.addColorStop(0.14, "#d9dfe6");
  ribGrad.addColorStop(0.28, "#f0f4f8");
  ribGrad.addColorStop(0.42, "#9aa2ac");
  ribGrad.addColorStop(0.50, "#5e656e");
  ribGrad.addColorStop(0.58, "#9aa2ac");
  ribGrad.addColorStop(0.72, "#ebeff4");
  ribGrad.addColorStop(0.86, "#cfd6de");
  ribGrad.addColorStop(1.0, "#686e76");
  g.fillStyle = ribGrad;
  g.fillRect(0, 0, size, size);

  // Veteado longitudinal de acero galvanizado envejecido
  for (let i = 0; i < 140; i++) {
    const y = rnd() * size;
    const h = 1 + rnd() * 3;
    g.fillStyle = rnd() > 0.5 ? "rgba(255,255,255,0.08)" : "rgba(40,46,54,0.10)";
    g.fillRect(0, y, size, h);
  }

  // Empalmes verticales de tramos de valla + tornillos + aureolas de óxido
  for (let x = 0; x < size; x += 256) {
    g.fillStyle = "rgba(32,36,42,0.45)";
    g.fillRect(x, 0, 4, size);
    g.fillStyle = "rgba(255,255,255,0.20)";
    g.fillRect(x + 4, 0, 2, size);
    for (const by of [size * 0.22, size * 0.50, size * 0.78]) {
      // Mancha de óxido alrededor del tornillo
      const rust = g.createRadialGradient(x + 12, by, 2, x + 12, by, 18);
      rust.addColorStop(0, "rgba(128,72,34,0.42)");
      rust.addColorStop(1, "rgba(128,72,34,0)");
      g.fillStyle = rust;
      g.beginPath();
      g.arc(x + 12, by, 18, 0, Math.PI * 2);
      g.fill();
      // Cabeza del tornillo
      g.fillStyle = "#484e56";
      g.beginPath();
      g.arc(x + 12, by, 5, 0, Math.PI * 2);
      g.fill();
    }
  }

  // Rozaduras horizontales de goma y pintura por impactos laterales
  for (let i = 0; i < 20; i++) {
    const x = rnd() * size;
    const y = size * (0.15 + rnd() * 0.70);
    const w = 32 + rnd() * 120;
    const h = 3 + rnd() * 9;
    g.fillStyle = rnd() > 0.25 ? "rgba(24,26,30,0.26)" : "rgba(130,78,38,0.18)";
    for (const ox of [-size, 0, size]) {
      g.fillRect(x + ox, y, w, h);
    }
  }

  // Grano metálico galvanizado
  const img = g.getImageData(0, 0, size, size);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (rnd() - 0.5) * 28;
    d[i] = Math.max(35, Math.min(255, d[i] + n));
    d[i + 1] = Math.max(35, Math.min(255, d[i + 1] + n));
    d[i + 2] = Math.max(38, Math.min(255, d[i + 2] + n));
  }
  g.putImageData(img, 0, 0);
  return cvs;
}

/**
 * Genera textura de barrera modular FIA Tecpro (módulos verticales, nervaduras,
 * marcas de impacto de goma y suciedad en la base).
 * @param {number} size - Resolución cuadrada del canvas.
 * @returns {HTMLCanvasElement | null} Canvas generado o null si no hay contexto 2D.
 */
function _buildTecproCanvas(size) {
  const cvs = document.createElement("canvas");
  cvs.width = size;
  cvs.height = size;
  const g = cvs.getContext("2d");
  if (!g) return null;

  const rnd = _makeWearRand(6407);
  g.fillStyle = "#e6e6e4";
  g.fillRect(0, 0, size, size);

  // Nervaduras horizontales moldeadas en el polietileno
  for (const ry of [size * 0.28, size * 0.62]) {
    g.fillStyle = "rgba(30,32,36,0.22)";
    g.fillRect(0, ry, size, 10);
    g.fillStyle = "rgba(255,255,255,0.18)";
    g.fillRect(0, ry + 10, size, 5);
  }

  // Juntas verticales entre bloques Tecpro (cada 128 px)
  for (let x = 0; x < size; x += 128) {
    g.fillStyle = "rgba(20,22,26,0.55)";
    g.fillRect(x, 0, 6, size);
    g.fillStyle = "rgba(255,255,255,0.14)";
    g.fillRect(x + 6, 0, 3, size);
  }

  // Suciedad inferior
  const baseGrad = g.createLinearGradient(0, size * 0.72, 0, size);
  baseGrad.addColorStop(0, "rgba(35,34,30,0)");
  baseGrad.addColorStop(1, "rgba(28,27,24,0.48)");
  g.fillStyle = baseGrad;
  g.fillRect(0, size * 0.72, size, size * 0.28);

  // Marcas negras de goma de neumáticos impactando el Tecpro
  for (let i = 0; i < 30; i++) {
    const x = rnd() * size;
    const y = size * (0.22 + rnd() * 0.56);
    const w = 24 + rnd() * 76;
    const h = 6 + rnd() * 14;
    g.fillStyle = `rgba(20,22,25,${(0.16 + rnd() * 0.26).toFixed(3)})`;
    for (const ox of [-size, 0, size]) {
      g.fillRect(x + ox, y, w, h);
    }
  }

  const img = g.getImageData(0, 0, size, size);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (rnd() - 0.5) * 32;
    d[i] = Math.max(35, Math.min(255, d[i] + n));
    d[i + 1] = Math.max(35, Math.min(255, d[i + 1] + n));
    d[i + 2] = Math.max(35, Math.min(255, d[i + 2] + n));
  }
  g.putImageData(img, 0, 0);
  return cvs;
}

/**
 * Genera textura de línea blanca de pista desgastada (u = ancho [0..1], v = longitud):
 * bordes desconchados mostrando asfalto, grietas en la pintura y trazas diagonales de goma.
 * @param {number} size - Resolución cuadrada del canvas.
 * @returns {HTMLCanvasElement | null} Canvas generado o null si no hay contexto 2D.
 */
function _buildTrackLineCanvas(size) {
  const cvs = document.createElement("canvas");
  cvs.width = size;
  cvs.height = size;
  const g = cvs.getContext("2d");
  if (!g) return null;

  const rnd = _makeWearRand(8123);
  // Fondo de asfalto oscuro en los bordes para romper el filo vectorial
  g.fillStyle = "#52565c";
  g.fillRect(0, 0, size, size);

  // Cuerpo central de pintura termoplástica envejecida (ligeramente crema/desgastada)
  const edgePad = size * 0.09;
  const bodyGrad = g.createLinearGradient(0, 0, size, 0);
  bodyGrad.addColorStop(0.0, "#5e6268");
  bodyGrad.addColorStop(0.11, "#d5d3c8");
  bodyGrad.addColorStop(0.50, "#e6e4da");
  bodyGrad.addColorStop(0.89, "#d2d0c5");
  bodyGrad.addColorStop(1.0, "#5e6268");
  g.fillStyle = bodyGrad;
  g.fillRect(0, 0, size, size);

  // Bordes irregulares desconchados (erosión de pintura en los laterales u=0 y u=1)
  for (let i = 0; i < 180; i++) {
    const y = rnd() * size;
    const isLeft = rnd() > 0.5;
    const w = 10 + rnd() * (edgePad * 1.45);
    const h = 4 + rnd() * 18;
    const x = isLeft ? 0 : size - w;
    g.fillStyle = `rgba(68,72,78,${(0.35 + rnd() * 0.42).toFixed(3)})`;
    g.fillRect(x, y, w, h);
  }

  // Parches de pintura desgastada / asfalto asomando por el centro
  for (let i = 0; i < 95; i++) {
    const x = rnd() * size;
    const y = rnd() * size;
    const rx = 6 + rnd() * 24;
    const ry = 8 + rnd() * 34;
    g.fillStyle = `rgba(74,78,84,${(0.14 + rnd() * 0.24).toFixed(3)})`;
    for (const oy of [-size, 0, size]) {
      g.beginPath();
      g.ellipse(x, y + oy, rx, ry, (rnd() - 0.5) * 0.4, 0, Math.PI * 2);
      g.fill();
    }
  }

  // Marcas diagonales de goma cruzando la línea blanca
  for (let i = 0; i < 24; i++) {
    const y = rnd() * size;
    const h = 10 + rnd() * 22;
    g.save();
    g.translate(size * 0.5, y);
    g.rotate((rnd() - 0.5) * 0.55);
    g.fillStyle = `rgba(38,40,44,${(0.16 + rnd() * 0.22).toFixed(3)})`;
    g.fillRect(-size * 0.7, -h * 0.5, size * 1.4, h);
    g.restore();
  }

  // Micro-poros de asfalto atravesando la pintura
  const img = g.getImageData(0, 0, size, size);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (rnd() - 0.5) * 56 + (rnd() < 0.12 ? -55 : 0);
    d[i] = Math.max(45, Math.min(248, d[i] + n));
    d[i + 1] = Math.max(45, Math.min(248, d[i + 1] + n));
    d[i + 2] = Math.max(45, Math.min(244, d[i + 2] + n));
  }
  g.putImageData(img, 0, 0);
  return cvs;
}

/**
 * Construye el canvas de textura desgastada correspondiente al tipo solicitado.
 * @param {string} kind - Identificador de textura ('concrete_wall', 'armco', 'tecpro', 'track_line').
 * @param {number} [size=512] - Resolución cuadrada en píxeles.
 * @returns {HTMLCanvasElement | null} Canvas generado o null si el tipo no corresponde.
 */
function buildProceduralWearCanvas(kind, size = 512) {
  if (kind === "concrete_wall") return _buildConcreteWallCanvas(size);
  if (kind === "armco") return _buildArmcoCanvas(size);
  if (kind === "tecpro") return _buildTecproCanvas(size);
  if (kind === "track_line") return _buildTrackLineCanvas(size);
  return null;
}
