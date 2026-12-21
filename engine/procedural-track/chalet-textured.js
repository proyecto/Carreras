"use strict";
/*
 * engine/procedural-track/chalet-textured.js
 * Chalet alpino de las Ardenas de bajo poligonaje (~26 triángulos/casa) con tejado real
 * inclinado a dos aguas y un atlas de textura procedural 512x512 (piedra, madera,
 * ventanas con contraventanas, balcón y pizarra belga) en 1 solo draw call.
 */

const _chaletGpuTexByVariant = {};

/**
 * Crea (o reutiliza) la textura procedural 512x512 del chalet alpino en variante marrón o blanca.
 * @param {string} [variant="brown"] Variante cromática ("brown" o "white").
 * @returns {GPUTexture|null} Textura GPU del atlas o null si no hay contexto WebGPU.
 */
function _createChaletAtlasTexture(variant = "brown") {
  const key = variant === "white" ? "white" : "brown";
  if (_chaletGpuTexByVariant[key]) return _chaletGpuTexByVariant[key];
  if (
    typeof document === "undefined" ||
    typeof G === "undefined" ||
    !G ||
    !G.dev ||
    typeof GPUTextureUsage === "undefined"
  ) {
    return null;
  }

  const isWhite = key === "white";
  const size = 512;
  const cvs = document.createElement("canvas");
  cvs.width = size;
  cvs.height = size;
  const g = cvs.getContext("2d");
  if (!g) return null;

  // --- CUADRANTE 1 (0..256, 0..256): FACHADA PRINCIPAL Y TRASERA ---
  // Mitad superior (y: 0..136): revoco blanco (white) o madera alpina (brown)
  g.fillStyle = isWhite ? "#eceee9" : "#5c3b24";
  g.fillRect(0, 0, 256, 138);
  for (let y = 0; y < 138; y += 9) {
    g.fillStyle = isWhite
      ? (y % 18 === 0 ? "rgba(0,0,0,0.03)" : "rgba(255,255,255,0.06)")
      : (y % 18 === 0 ? "rgba(255,220,180,0.06)" : "rgba(0,0,0,0.14)");
    g.fillRect(0, y, 256, 2);
  }
  // Vigas estructurales verticales y horizontales (entramado oscuro)
  g.fillStyle = isWhite ? "#2d3238" : "#2f1c10";
  g.fillRect(0, 0, 256, 10);
  g.fillRect(0, 126, 256, 12);
  for (const vx of [0, 82, 168, 246]) g.fillRect(vx, 0, 10, 138);

  // 3 ventanas detalladas con contraventanas verde bosque y cuarterones blancos
  for (const wx of [22, 106, 190]) {
    // Contraventanas
    g.fillStyle = "#1f472a";
    g.fillRect(wx - 12, 28, 11, 56);
    g.fillRect(wx + 41, 28, 11, 56);
    // Marco blanco
    g.fillStyle = "#e6e2d8";
    g.fillRect(wx - 2, 26, 44, 60);
    // Cristal con reflejo azulado y calidez interior
    const grad = g.createLinearGradient(wx, 28, wx + 40, 84);
    grad.addColorStop(0, "#23394d");
    grad.addColorStop(0.55, "#3a5060");
    grad.addColorStop(1, "#6b5a42");
    g.fillStyle = grad;
    g.fillRect(wx + 2, 30, 36, 52);
    // Cuarterones
    g.fillStyle = "#e6e2d8";
    g.fillRect(wx + 19, 30, 3, 52);
    g.fillRect(wx + 2, 54, 36, 3);
    // Jardinera con flores rojas/verdes
    g.fillStyle = "#3a2212";
    g.fillRect(wx - 3, 84, 46, 8);
    g.fillStyle = "#2b6b2f";
    g.fillRect(wx - 1, 80, 42, 5);
    g.fillStyle = "#c9302c";
    for (let fx = wx + 2; fx < wx + 38; fx += 8) g.fillRect(fx, 79, 4, 4);
  }

  // Barandilla de balcón de madera en la base del piso superior
  g.fillStyle = "#3b2314";
  g.fillRect(0, 104, 256, 5);
  g.fillRect(0, 122, 256, 5);
  for (let bx = 6; bx < 256; bx += 11) g.fillRect(bx, 104, 4, 22);

  // Mitad inferior (y: 138..256): mampostería de piedra belga
  g.fillStyle = "#a8a398";
  g.fillRect(0, 138, 256, 118);
  const stonePalette = ["#8d8980", "#9e998e", "#7f7b73", "#b2ada1", "#878278"];
  for (let row = 0; row < 9; row++) {
    const sy = 138 + row * 13;
    const shift = (row % 2) * 14;
    for (let col = -1; col < 10; col++) {
      const sx = col * 28 + shift;
      g.fillStyle = stonePalette[(row * 7 + col * 3 + 10) % stonePalette.length];
      g.fillRect(sx + 1, sy + 1, 26, 11);
    }
  }
  // Puerta arqueada de roble en el centro + dos ventanas bajas
  g.fillStyle = "#3b2416";
  g.fillRect(108, 174, 40, 82);
  g.fillStyle = "#4d311e";
  for (let px = 112; px < 146; px += 8) g.fillRect(px, 178, 5, 76);
  g.fillStyle = "#d8d4ca";
  g.strokeStyle = "#d8d4ca";
  g.lineWidth = 3;
  g.strokeRect(108, 174, 40, 82);
  for (const lx of [28, 188]) {
    g.fillStyle = "#e2ded5";
    g.fillRect(lx - 2, 168, 42, 46);
    g.fillStyle = "#263847";
    g.fillRect(lx + 2, 172, 34, 38);
    g.fillStyle = "#e2ded5";
    g.fillRect(lx + 18, 172, 3, 38);
    g.fillRect(lx + 2, 190, 34, 3);
  }

  // --- CUADRANTE 2 (256..512, 0..256): FACHADA LATERAL Y HASTIAL ---
  g.fillStyle = isWhite ? "#e4e6e1" : "#563722";
  g.fillRect(256, 0, 256, 138);
  for (let y = 0; y < 138; y += 9) {
    g.fillStyle = isWhite
      ? (y % 18 === 0 ? "rgba(0,0,0,0.03)" : "rgba(255,255,255,0.05)")
      : (y % 18 === 0 ? "rgba(255,220,180,0.06)" : "rgba(0,0,0,0.14)");
    g.fillRect(256, y, 256, 2);
  }
  g.fillStyle = isWhite ? "#2d3238" : "#2f1c10";
  g.fillRect(256, 126, 256, 12);
  // Ventana de buhardilla centrada
  g.fillStyle = "#e6e2d8";
  g.fillRect(360, 40, 48, 54);
  g.fillStyle = "#283d4f";
  g.fillRect(364, 44, 40, 46);
  g.fillStyle = "#e6e2d8";
  g.fillRect(383, 44, 3, 46);
  g.fillRect(364, 66, 40, 3);
  // Piedra base lateral
  g.fillStyle = "#a8a398";
  g.fillRect(256, 138, 256, 118);
  for (let row = 0; row < 9; row++) {
    const sy = 138 + row * 13;
    const shift = (row % 2) * 14;
    for (let col = 0; col < 10; col++) {
      const sx = 256 + col * 28 - shift;
      g.fillStyle = stonePalette[(row * 5 + col * 4 + 12) % stonePalette.length];
      g.fillRect(sx + 1, sy + 1, 26, 11);
    }
  }

  // --- MITAD INFERIOR (0..512, 256..512): TEJADO DE PIZARRA BELGA ---
  g.fillStyle = "#252930";
  g.fillRect(0, 256, 512, 256);
  const slatePalette = ["#2b3038", "#343a44", "#232830", "#3a414c", "#2d333c"];
  for (let row = 0; row < 16; row++) {
    const ry = 256 + row * 16;
    const shift = (row % 2) * 12;
    for (let col = -1; col < 22; col++) {
      const rx = col * 24 + shift;
      g.fillStyle = slatePalette[(row * 11 + col * 5 + 30) % slatePalette.length];
      g.fillRect(rx + 1, ry + 1, 22, 14);
    }
    // Sombra bajo cada hilada de tejas
    g.fillStyle = "rgba(0,0,0,0.28)";
    g.fillRect(0, ry + 14, 512, 2);
  }
  // Cumbrera superior más clara
  g.fillStyle = "#48505c";
  g.fillRect(0, 256, 512, 10);

  try {
    const tex = G.dev.createTexture({
      size: [size, size, 1],
      format: "rgba8unorm-srgb",
      usage:
        GPUTextureUsage.TEXTURE_BINDING |
        GPUTextureUsage.COPY_DST |
        GPUTextureUsage.RENDER_ATTACHMENT,
    });
    G.dev.queue.copyExternalImageToTexture({ source: cvs }, { texture: tex }, [size, size]);
    _chaletGpuTexByVariant[key] = tex;
    return tex;
  } catch (e) {
    globalThis.Logger?.warn("[chalet] Fallo al crear textura GPU del chalet:", e);
    return null;
  }
}

// Añade un quad UV-mapeado con normal geométrica calculada automáticamente
function _addUvQuad(mb, p0, p1, p2, p3, uv0, uv1, uv2, uv3) {
  const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2];
  const vx = p3[0] - p0[0], vy = p3[1] - p0[1], vz = p3[2] - p0[2];
  let nx = uy * vz - uz * vy;
  let ny = uz * vx - ux * vz;
  let nz = ux * vy - uy * vx;
  const nl = Math.hypot(nx, ny, nz) || 1;
  nx /= nl; ny /= nl; nz /= nl;
  const i0 = mb.v(p0[0], p0[1], p0[2], nx, ny, nz, uv0[0], uv0[1]);
  const i1 = mb.v(p1[0], p1[1], p1[2], nx, ny, nz, uv1[0], uv1[1]);
  const i2 = mb.v(p2[0], p2[1], p2[2], nx, ny, nz, uv2[0], uv2[1]);
  const i3 = mb.v(p3[0], p3[1], p3[2], nx, ny, nz, uv3[0], uv3[1]);
  mb.tri(i0, i1, i2);
  mb.tri(i0, i2, i3);
}

function _addUvTri(mb, p0, p1, p2, uv0, uv1, uv2) {
  const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2];
  const vx = p2[0] - p0[0], vy = p2[1] - p0[1], vz = p2[2] - p0[2];
  let nx = uy * vz - uz * vy;
  let ny = uz * vx - ux * vz;
  let nz = ux * vy - uy * vx;
  const nl = Math.hypot(nx, ny, nz) || 1;
  nx /= nl; ny /= nl; nz /= nl;
  const i0 = mb.v(p0[0], p0[1], p0[2], nx, ny, nz, uv0[0], uv0[1]);
  const i1 = mb.v(p1[0], p1[1], p1[2], nx, ny, nz, uv1[0], uv1[1]);
  const i2 = mb.v(p2[0], p2[1], p2[2], nx, ny, nz, uv2[0], uv2[1]);
  mb.tri(i0, i1, i2);
}

/**
 * Construye y sube las mallas de chalets agrupadas por variante cromática.
 * @param {Array<object>} chalets Lista de chalets a renderizar.
 * @param {object} fallbackSet MeshSet de respaldo si no hay pipeline texturizado.
 * @returns {void}
 */
function buildProceduralTexturedChalets(chalets, fallbackSet) {
  if (!Array.isArray(chalets) || chalets.length === 0 || typeof MeshBuilder === "undefined") {
    return;
  }

  const byVariant = { brown: [], white: [] };
  for (const ch of chalets) {
    if (ch && ch.variant === "white") byVariant.white.push(ch);
    else if (ch) byVariant.brown.push(ch);
  }

  for (const variant of ["brown", "white"]) {
    const group = byVariant[variant];
    if (group.length === 0) continue;
    _buildChaletVariantBatch(group, variant, fallbackSet);
  }
}

/**
 * Construye un lote de chalets de una misma variante cromática en 1 draw call.
 * @param {Array<object>} chalets Chalets de la variante.
 * @param {string} variant Variante ("brown" o "white").
 * @param {object} fallbackSet MeshSet de respaldo.
 * @returns {void}
 */
function _buildChaletVariantBatch(chalets, variant, fallbackSet) {
  const mb = new MeshBuilder(2048);
  // mat(0, rough=215 (~0.84), metal=0): acabado mate arquitectónico en mat_ac_track
  mb.mat(0, 215, 0, 0).color(1, 1, 1, 1);

  for (const ch of chalets) {
    const { cx, cy, cz, tx, tz, halfL, halfW, wallH, roofH } = ch;
    const foundD = Number.isFinite(ch.foundationDepth) ? Math.max(0.8, ch.foundationDepth) : 1.5;
    const nx = -tz, nz = tx;
    const pt = (l, y, w) => [
      cx + tx * l + nx * w,
      cy + y,
      cz + tz * l + nz * w,
    ];

    // 8 esquinas del cuerpo principal
    const b0 = pt(-halfL, 0, -halfW);
    const b1 = pt(halfL, 0, -halfW);
    const b2 = pt(halfL, 0, halfW);
    const b3 = pt(-halfL, 0, halfW);
    const t0 = pt(-halfL, wallH, -halfW);
    const t1 = pt(halfL, wallH, -halfW);
    const t2 = pt(halfL, wallH, halfW);
    const t3 = pt(-halfL, wallH, halfW);

    // Zócalo / muro de cimentación de piedra hacia abajo para anclar la casa en pendientes pronunciadas
    const f0 = pt(-halfL, -foundD, -halfW);
    const f1 = pt(halfL, -foundD, -halfW);
    const f2 = pt(halfL, -foundD, halfW);
    const f3 = pt(-halfL, -foundD, halfW);
    _addUvQuad(mb, f0, b0, b1, f1, [0.5, 0.5], [0.5, 0.28], [1.0, 0.28], [1.0, 0.5]);
    _addUvQuad(mb, f2, b2, b3, f3, [0.5, 0.5], [0.5, 0.28], [1.0, 0.28], [1.0, 0.5]);
    _addUvQuad(mb, f1, b1, b2, f2, [0.5, 0.5], [0.5, 0.28], [1.0, 0.28], [1.0, 0.5]);
    _addUvQuad(mb, f3, b3, b0, f0, [0.5, 0.5], [0.5, 0.28], [1.0, 0.28], [1.0, 0.5]);

    // 4 paredes exteriores mapeadas al atlas (fachada 0..0.5, laterales 0.5..1.0)
    // Fachada -n (b0->b1)
    _addUvQuad(mb, b0, t0, t1, b1, [0, 0.5], [0, 0], [0.5, 0], [0.5, 0.5]);
    // Fachada +n (b3->b2)
    _addUvQuad(mb, b2, t2, t3, b3, [0, 0.5], [0, 0], [0.5, 0], [0.5, 0.5]);
    // Lateral +u (b1->b2)
    _addUvQuad(mb, b1, t1, t2, b2, [0.5, 0.5], [0.5, 0], [1.0, 0], [1.0, 0.5]);
    // Lateral -u (b3->b0)
    _addUvQuad(mb, b3, t3, t0, b0, [0.5, 0.5], [0.5, 0], [1.0, 0], [1.0, 0.5]);

    // Hastiales triangulares cerrando el tejado a dos aguas
    const peakFront = pt(halfL, wallH + roofH, 0);
    const peakBack = pt(-halfL, wallH + roofH, 0);
    _addUvTri(mb, t1, peakFront, t2, [0.5, 0.25], [0.75, 0], [1.0, 0.25]);
    _addUvTri(mb, t3, peakBack, t0, [0.5, 0.25], [0.75, 0], [1.0, 0.25]);

    // Tejado inclinado real a dos aguas con alero saliente (+0.9 m) mapeado a pizarra belga (v: 0.5..1.0)
    const eaveL = halfL + 0.9;
    const eaveW = halfW + 0.95;
    const eaveY = wallH - 0.35;
    const ridgeY = wallH + roofH + 0.08;
    const rF = pt(eaveL, ridgeY, 0);
    const rB = pt(-eaveL, ridgeY, 0);
    const eFN = pt(eaveL, eaveY, -eaveW);
    const eBN = pt(-eaveL, eaveY, -eaveW);
    const eFP = pt(eaveL, eaveY, eaveW);
    const eBP = pt(-eaveL, eaveY, eaveW);

    // Faldón -n
    _addUvQuad(mb, rB, rF, eFN, eBN, [0, 0.5], [1, 0.5], [1, 1], [0, 1]);
    // Faldón +n
    _addUvQuad(mb, rF, rB, eBP, eFP, [0, 0.5], [1, 0.5], [1, 1], [0, 1]);

    // Chimenea de piedra en el faldón trasero
    const chL = halfL * 0.45;
    const chW = halfW * 0.35;
    const chY0 = wallH + roofH * 0.45;
    const chY1 = wallH + roofH + 1.4;
    const c0 = pt(chL - 0.5, chY0, chW - 0.5);
    const c1 = pt(chL + 0.5, chY0, chW - 0.5);
    const c2 = pt(chL + 0.5, chY0, chW + 0.5);
    const c3 = pt(chL - 0.5, chY0, chW + 0.5);
    const u0 = pt(chL - 0.5, chY1, chW - 0.5);
    const u1 = pt(chL + 0.5, chY1, chW - 0.5);
    const u2 = pt(chL + 0.5, chY1, chW + 0.5);
    const u3 = pt(chL - 0.5, chY1, chW + 0.5);
    const stUv = [[0.1, 0.45], [0.1, 0.30], [0.25, 0.30], [0.25, 0.45]];
    _addUvQuad(mb, c0, u0, u1, c1, ...stUv);
    _addUvQuad(mb, c2, u2, u3, c3, ...stUv);
    _addUvQuad(mb, c1, u1, u2, c2, ...stUv);
    _addUvQuad(mb, c3, u3, u0, c0, ...stUv);
    _addUvQuad(mb, u0, u3, u2, u1, ...stUv);
  }

  if (mb.ni === 0) return;

  const tex = _createChaletAtlasTexture(variant);
  if (
    tex &&
    typeof R !== "undefined" &&
    R &&
    typeof mkFamily === "function" &&
    typeof WGSL !== "undefined" &&
    WGSL["mat_ac_track"]
  ) {
    const fam =
      R.families.ac_track_opaque ||
      mkFamily("ac_track_opaque", { src: "mat_ac_track", cull: "none" });
    const chaletSet = new MeshSet(fam);
    chaletSet.add(mb.upload(), 0, 7, 950);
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
        chaletSet.draw(pass, ctx);
      },
    });
  } else if (fallbackSet) {
    fallbackSet.add(mb.upload(), 0, 5);
  }
}
