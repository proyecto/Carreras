"use strict";
/**
 * engine/procedural-track/foliage-bushes.js
 * Generador de setos y arbustos orgánicos con tarjetas de follaje alpha-cutout.
 * Responsabilidad Única (SRP):
 * - Sintetizar un atlas 512x512 (2x2) con 4 siluetas botánicas de arbustos, zarzas y helechos
 *   (hojas individuales, ramitas interiores y sombreado de copa) con fondo transparente.
 * - Construir matas de sotobosque mediante tarjetas cruzadas/inclinadas en bloques espaciales
 *   y subirlas bajo el shader mat_ac_track_alpha (kind=2, SSS de follaje y recorte alfa).
 */

let _procBushAtlasTex = null;

/**
 * Crea un PRNG determinista en [0, 1) para el atlas de arbustos.
 * @param {number} seed - Semilla entera inicial.
 * @returns {function(): number} Generador en [0, 1).
 */
function _makeBushRand(seed) {
  let s = seed | 0;
  return () => {
    s = (s * 1664525 + 1013904223) | 0;
    return ((s >>> 0) & 0xffffff) / 0x1000000;
  };
}

/**
 * Dibuja una hoja orgánica puntiaguda en el canvas 2D del atlas.
 * @param {CanvasRenderingContext2D} g - Contexto 2D.
 * @param {number} x - Centro X de la hoja.
 * @param {number} y - Centro Y de la hoja.
 * @param {number} rx - Semieje largo en px.
 * @param {number} ry - Semieje corto en px.
 * @param {number} ang - Rotación en radianes.
 * @param {string} fill - Color CSS de relleno.
 * @returns {void}
 */
function _drawLeaf(g, x, y, rx, ry, ang, fill) {
  g.save();
  g.translate(x, y);
  g.rotate(ang);
  g.fillStyle = fill;
  g.beginPath();
  g.moveTo(-rx, 0);
  g.quadraticCurveTo(0, -ry, rx, 0);
  g.quadraticCurveTo(0, ry, -rx, 0);
  g.fill();
  g.restore();
}

/**
 * Pinta una celda de 256x256 con una silueta orgánica de arbusto/helecho con fondo transparente.
 * @param {CanvasRenderingContext2D} g - Contexto 2D del atlas.
 * @param {number} ox - Desplazamiento X de la celda.
 * @param {number} oy - Desplazamiento Y de la celda.
 * @param {number} cell - Tamaño de la celda en píxeles (256).
 * @param {number} variant - Variante botánica (0..3).
 * @param {function(): number} rnd - Generador pseudoaleatorio.
 * @returns {void}
 */
function _paintBushCell(g, ox, oy, cell, variant, rnd) {
  const cx = ox + cell * 0.5;
  const baseY = oy + cell * 0.96;

  // 1. Ramitas y tallos leñosos oscuros en la base interior
  const nTwigs = variant === 2 ? 12 : 9;
  for (let t = 0; t < nTwigs; t++) {
    const spread = ((t / (nTwigs - 1)) - 0.5) * 1.45 + (rnd() - 0.5) * 0.18;
    const len = cell * (0.45 + rnd() * 0.34);
    const ex = cx + Math.sin(spread) * len;
    const ey = baseY - Math.cos(spread) * len * (variant === 1 ? 0.78 : 0.92);
    g.strokeStyle = `rgb(${54 + Math.floor(rnd() * 18)},${46 + Math.floor(rnd() * 14)},${30 + Math.floor(rnd() * 10)})`;
    g.lineWidth = 2.2 + rnd() * 2.4;
    g.beginPath();
    g.moveTo(cx + (rnd() - 0.5) * cell * 0.24, baseY);
    g.quadraticCurveTo((cx + ex) * 0.5 + (rnd() - 0.5) * 16, (baseY + ey) * 0.5, ex, ey);
    g.stroke();
  }

  // 2. Capas de hojas individuales (sombra profunda -> cuerpo medio -> puntas soleadas)
  const leafCount = variant === 2 ? 260 : 340;
  const lobes = variant === 1 ? 5 : 4;
  const lobeCenters = [];
  for (let l = 0; l < lobes; l++) {
    const frac = l / Math.max(1, lobes - 1);
    const lx = ox + cell * (0.24 + frac * 0.52 + (rnd() - 0.5) * 0.08);
    const ly = oy + cell * (0.46 + Math.abs(frac - 0.5) * 0.36 + (rnd() - 0.5) * 0.08);
    const lr = cell * (0.24 + (1 - Math.abs(frac - 0.5)) * 0.13);
    lobeCenters.push([lx, ly, lr]);
  }

  for (let i = 0; i < leafCount; i++) {
    const layer = i / leafCount; // 0 = fondo oscuro, 1 = hojas exteriores iluminadas
    let x, y, ang, rx, ry;
    if (variant === 2) {
      // Helecho/frondas radiales típicas de las Ardenas
      const frondAng = (rnd() - 0.5) * 2.15;
      const dist = Math.pow(rnd(), 0.75) * cell * 0.78;
      x = cx + Math.sin(frondAng) * dist * 0.58 + (rnd() - 0.5) * 18;
      y = baseY - Math.cos(frondAng) * dist * 0.96 - rnd() * 10;
      ang = frondAng - Math.PI * 0.5 + (rnd() - 0.5) * 0.9;
      rx = 9 + rnd() * 14;
      ry = 3.2 + rnd() * 4.5;
    } else {
      const lobe = lobeCenters[Math.floor(rnd() * lobeCenters.length)];
      const a = rnd() * Math.PI * 2;
      const r = Math.pow(rnd(), 0.62) * lobe[2];
      x = lobe[0] + Math.cos(a) * r;
      y = lobe[1] + Math.sin(a) * r * (variant === 1 ? 0.82 : 0.94);
      ang = a + (rnd() - 0.5) * 1.1;
      rx = (variant === 1 ? 8 : 10) + rnd() * 11;
      ry = (variant === 1 ? 4.5 : 5.5) + rnd() * 6.5;
    }

    // Mantener la hoja dentro de la celda con margen limpio
    if (x < ox + 8 || x > ox + cell - 8 || y < oy + 8 || y > oy + cell - 4) continue;

    // Iluminación natural: más oscuro en base/interior, más cálido y luminoso en la corona
    const hNorm = Math.max(0, Math.min(1, (baseY - y) / (cell * 0.88)));
    const shade = 0.42 + layer * 0.34 + hNorm * 0.36 + (rnd() - 0.5) * 0.14;
    const rCol = Math.round(Math.max(24, Math.min(198, (variant === 3 ? 98 : 82) * shade)));
    const gCol = Math.round(Math.max(42, Math.min(222, (variant === 1 ? 128 : 146) * shade)));
    const bCol = Math.round(Math.max(18, Math.min(130, 52 * shade)));
    _drawLeaf(g, x, y, rx, ry, ang, `rgb(${rCol},${gCol},${bCol})`);
  }
}

/**
 * Genera y cachea la textura WebGPU 512x512 (2x2) del atlas de arbustos con canal alfa.
 * @returns {GPUTexture | null} Textura WebGPU o null si no hay dispositivo activo.
 */
function _getProceduralBushAtlasTex() {
  if (_procBushAtlasTex) return _procBushAtlasTex;
  if (
    typeof document === "undefined" ||
    typeof G === "undefined" ||
    !G ||
    !G.dev ||
    typeof GPUTextureUsage === "undefined"
  ) {
    return null;
  }

  const size = 512;
  const cell = size / 2;
  const cvs = document.createElement("canvas");
  cvs.width = size;
  cvs.height = size;
  const g = cvs.getContext("2d");
  if (!g) return null;

  g.clearRect(0, 0, size, size);
  const rnd = _makeBushRand(4481);
  _paintBushCell(g, 0, 0, cell, 0, rnd);
  _paintBushCell(g, cell, 0, cell, 1, rnd);
  _paintBushCell(g, 0, cell, cell, 2, rnd);
  _paintBushCell(g, cell, cell, cell, 3, rnd);

  try {
    const mips = typeof mipCount === "function" ? mipCount(size, size) : 1;
    const tex =
      typeof mkTex === "function"
        ? mkTex(size, size, "rgba8unorm-srgb", TU.RT | TU.TB | TU.CD, {
            mipLevelCount: mips,
          })
        : G.dev.createTexture({
            size: [size, size, 1],
            format: "rgba8unorm-srgb",
            usage:
              GPUTextureUsage.TEXTURE_BINDING |
              GPUTextureUsage.COPY_DST |
              GPUTextureUsage.RENDER_ATTACHMENT,
          });
    G.dev.queue.copyExternalImageToTexture({ source: cvs }, { texture: tex }, [size, size]);
    if (mips > 1 && typeof genMips === "function") genMips(tex, "rgba8unorm-srgb");
    _procBushAtlasTex = tex;
    return tex;
  } catch (e) {
    globalThis.Logger?.warn("[foliage-bushes] Error creando textura de arbustos:", e);
    return null;
  }
}

/**
 * Crea un constructor de arbustos orgánicos por bloques espaciales (tarjetas cruzadas alpha-cutout).
 * @param {number} chunkCount - Número de bloques espaciales del circuito.
 * @returns {{ addCluster: Function, upload: Function }} API de acumulación y subida GPU.
 */
function createProceduralBushBuilder(chunkCount) {
  const chunks = Array.from({ length: chunkCount }, () => null);
  const getChunk = (ci) => {
    const idx = Math.max(0, Math.min(chunkCount - 1, ci | 0));
    if (!chunks[idx]) chunks[idx] = new MeshBuilder(4096);
    return chunks[idx];
  };

  const hash01 = (a, b, c) => {
    const h = Math.sin(a * 12.9898 + b * 78.233 + c * 37.719) * 43758.5453;
    return h - Math.floor(h);
  };

  /**
   * Añade una mata de arbusto orgánico con 4 tarjetas de follaje cruzadas e inclinadas.
   * @param {number} chunkIdx - Índice de bloque espacial.
   * @param {number} x - Coordenada X en mundo.
   * @param {number} y - Elevación Y del suelo.
   * @param {number} z - Coordenada Z en mundo.
   * @param {number} radius - Radio aproximado del arbusto en metros.
   * @param {number} height - Altura del arbusto en metros.
   * @param {number} seedVal - Semilla determinista [0..1].
   * @param {number[]} tint - Tinte RGB del bosque.
   * @returns {void}
   */
  const addCluster = (chunkIdx, x, y, z, radius, height, seedVal, tint) => {
    const mb = getChunk(chunkIdx);
    const nCards = 4;
    const baseAng = seedVal * Math.PI * 2;

    for (let c = 0; c < nCards; c++) {
      const ang = baseAng + (c * Math.PI) / nCards + (hash01(seedVal * 47, c, 3) - 0.5) * 0.35;
      const offR = c === 0 ? 0 : radius * (0.14 + 0.24 * hash01(seedVal * 31, c, 7));
      const offAng = baseAng + c * 2.1;
      const cx = x + Math.cos(offAng) * offR;
      const cz = z + Math.sin(offAng) * offR;

      const cardW = radius * (1.75 + 0.45 * hash01(seedVal * 19, c, 11));
      const cardH = height * (0.82 + 0.32 * hash01(seedVal * 23, c, 13));
      const halfW = cardW * 0.5;
      const dx = Math.cos(ang) * halfW;
      const dz = Math.sin(ang) * halfW;

      // Ligera inclinación hacia fuera para dar volumen 3D desde cámara alta y baja
      const tilt = (hash01(seedVal * 53, c, 17) - 0.5) * cardH * 0.24;
      const tx = -Math.sin(ang) * tilt;
      const tz = Math.cos(ang) * tilt;

      // Seleccionar 1 de las 4 variantes del atlas 2x2 y voltear U aleatoriamente
      const cellIdx = Math.floor(hash01(seedVal * 71, c, 29) * 4) % 4;
      const col = cellIdx % 2;
      const row = (cellIdx / 2) | 0;
      const pad = 0.01;
      let u0 = col * 0.5 + pad;
      let u1 = (col + 1) * 0.5 - pad;
      const vTop = row * 0.5 + pad;
      const vBot = (row + 1) * 0.5 - pad;
      if (hash01(seedVal * 89, c, 31) > 0.5) {
        const tmp = u0;
        u0 = u1;
        u1 = tmp;
      }

      const shade = 0.82 + 0.28 * hash01(seedVal * 61, c, 23);
      const rCol = Math.min(1.0, tint[0] * shade);
      const gCol = Math.min(1.0, tint[1] * shade);
      const bCol = Math.min(1.0, tint[2] * shade);
      const y0 = y - 0.14;
      const y1 = y0 + cardH;

      // kind=2 en mat_ac_track_alpha: acabado mate de follaje + SSS + normal suavizada hacia +Y
      mb.mat(2, 238, 0, 0).color(rCol, gCol, bCol, 1);
      const nx = -Math.sin(ang) * 0.45;
      const nz = Math.cos(ang) * 0.45;
      const i0 = mb.v(cx - dx, y0, cz - dz, nx, 0.88, nz, u0, vBot);
      const i1 = mb.v(cx + dx, y0, cz + dz, nx, 0.88, nz, u1, vBot);
      const i2 = mb.v(cx + dx + tx, y1, cz + dz + tz, nx, 0.92, nz, u1, vTop);
      const i3 = mb.v(cx - dx + tx, y1, cz - dz + tz, nx, 0.92, nz, u0, vTop);
      mb.tri(i0, i1, i2);
      mb.tri(i0, i2, i3);
    }
  };

  /**
   * Sube todos los bloques de arbustos al pipeline WebGPU con recorte alfa (mat_ac_track_alpha).
   * @returns {void}
   */
  const upload = () => {
    const tex = _getProceduralBushAtlasTex();
    if (
      !tex ||
      typeof R === "undefined" ||
      !R ||
      typeof mkFamily !== "function" ||
      typeof MeshSet === "undefined" ||
      typeof WGSL === "undefined" ||
      !WGSL["mat_ac_track_alpha"]
    ) {
      return;
    }

    const fam =
      R.families.ac_track_alpha ||
      mkFamily("ac_track_alpha", {
        src: "mat_ac_track_alpha",
        alpha: true,
        cull: "none",
      });
    const bushSet = new MeshSet(fam);
    let hasGeo = false;
    for (let c = 0; c < chunkCount; c++) {
      if (chunks[c] && chunks[c].ni > 0) {
        bushSet.add(chunks[c].upload(), 0, 1, 750);
        hasGeo = true;
      }
    }
    if (!hasGeo) return;

    let bg3 = null;
    R.drawables.push({
      draw(pass, ctx) {
        if (!fam.bgl3) return;
        if (!bg3) {
          bg3 = G.dev.createBindGroup({
            layout: fam.bgl3,
            entries: [{ binding: 0, resource: tex.createView() }],
          });
        }
        pass.setBindGroup(3, bg3);
        bushSet.draw(pass, ctx);
      },
    });
  };

  return { addCluster, upload };
}
