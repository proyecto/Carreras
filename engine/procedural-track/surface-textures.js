"use strict";
/*
 * engine/procedural-track/surface-textures.js
 * Texturas procedurales repetibles 512x512 para circuitos procedurales:
 *   - asphalt: grano mineral fino, trazas longitudinales y micro-grietas (usado con mat_ac_track kind=1 bump)
 *   - gravel:  puzolana FIA con piedrecillas multi-tono y surcos paralelos de rastrillo
 *   - grass:   césped orgánico de las Ardenas con briznas y variación de siega
 * Cada textura se genera 1 vez al cargar y se comparte en GPU mediante mat_ac_track.
 */

const _procSurfTextures = {};

function _makeSeamlessRand(seed) {
  let s = seed | 0;
  return () => {
    s = (s * 1664525 + 1013904223) | 0;
    return ((s >>> 0) & 0xffffff) / 0x1000000;
  };
}

function _buildAsphaltCanvas(size) {
  const cvs = document.createElement("canvas");
  cvs.width = size;
  cvs.height = size;
  const g = cvs.getContext("2d");
  if (!g) return null;

  // Base neutra luminosa (~0.88) para multiplicar limpiamente por el color de vértice (trazada engomada + frenadas)
  g.fillStyle = "#e0e2e5";
  g.fillRect(0, 0, size, size);

  const rnd = _makeSeamlessRand(1337);
  // Manchas suaves de variación de árido
  for (let i = 0; i < 240; i++) {
    const x = rnd() * size;
    const y = rnd() * size;
    const r = 10 + rnd() * 28;
    const v = Math.floor(195 + rnd() * 45);
    g.fillStyle = `rgba(${v},${v},${v + 2},0.14)`;
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        g.beginPath();
        g.arc(x + ox, y + oy, r, 0, Math.PI * 2);
        g.fill();
      }
    }
  }

  // Grano mineral grueso de asfalto de circuito (contraste nítido de áridos claros y poros oscuros)
  const img = g.getImageData(0, 0, size, size);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const baseN = (rnd() - 0.5) * 86;
    const fleck = rnd() > 0.88 ? 48 : rnd() < 0.14 ? -56 : 0;
    const n = baseN + fleck;
    d[i] = Math.max(55, Math.min(255, d[i] + n));
    d[i + 1] = Math.max(55, Math.min(255, d[i + 1] + n));
    d[i + 2] = Math.max(58, Math.min(255, d[i + 2] + n));
  }
  g.putImageData(img, 0, 0);

  // Micro-poros y áridos de 2-3 px para que la rugosidad se aprecie claramente a velocidad de carrera
  for (let i = 0; i < 4200; i++) {
    const x = rnd() * size;
    const y = rnd() * size;
    const sz = 1.5 + rnd() * 2.2;
    g.fillStyle = rnd() > 0.45 ? "rgba(45,48,52,0.38)" : "rgba(245,246,248,0.28)";
    g.fillRect(x, y, sz, sz);
  }

  // Sutiles estrías longitudinales de rodadura (a lo largo del eje V)
  for (let i = 0; i < 40; i++) {
    const x = rnd() * size;
    const w = 1 + rnd() * 3;
    const dark = rnd() > 0.45;
    g.fillStyle = dark ? "rgba(60,64,70,0.06)" : "rgba(255,255,255,0.05)";
    g.fillRect(x, 0, w, size);
  }
  return cvs;
}

function _buildGravelCanvas(size) {
  const cvs = document.createElement("canvas");
  cvs.width = size;
  cvs.height = size;
  const g = cvs.getContext("2d");
  if (!g) return null;

  g.fillStyle = "#d9d2c4";
  g.fillRect(0, 0, size, size);

  // Surcos paralelos de rastrillo FIA (a lo largo del eje V)
  for (let x = 0; x < size; x += 16) {
    const grad = g.createLinearGradient(x, 0, x + 16, 0);
    grad.addColorStop(0, "rgba(75,65,50,0.22)");
    grad.addColorStop(0.35, "rgba(255,250,240,0.16)");
    grad.addColorStop(0.75, "rgba(180,165,140,0.06)");
    grad.addColorStop(1, "rgba(75,65,50,0.22)");
    g.fillStyle = grad;
    g.fillRect(x, 0, 16, size);
  }

  // Piedrecillas de grava multi-tono
  const rnd = _makeSeamlessRand(4242);
  const pebbles = ["#b5a78e", "#cfc3ab", "#8f826b", "#e3d9c6", "#a3957c", "#786c57"];
  for (let i = 0; i < 3600; i++) {
    const x = rnd() * size;
    const y = rnd() * size;
    const rx = 1.4 + rnd() * 2.8;
    const ry = 1.2 + rnd() * 2.4;
    g.fillStyle = pebbles[Math.floor(rnd() * pebbles.length)];
    g.fillRect(x, y, rx, ry);
  }
  return cvs;
}

function _buildGrassCanvas(size) {
  const cvs = document.createElement("canvas");
  cvs.width = size;
  cvs.height = size;
  const g = cvs.getContext("2d");
  if (!g) return null;

  // Base verde-claro neutra para modular limpiamente con el vertex color de terreno/arcén
  g.fillStyle = "#c8d6bd";
  g.fillRect(0, 0, size, size);

  const rnd = _makeSeamlessRand(7777);
  // Parches orgánicos de pradera y musgo
  for (let i = 0; i < 180; i++) {
    const x = rnd() * size;
    const y = rnd() * size;
    const r = 14 + rnd() * 38;
    const warm = rnd() > 0.5;
    g.fillStyle = warm ? "rgba(185,205,140,0.16)" : "rgba(90,130,75,0.15)";
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        g.beginPath();
        g.arc(x + ox, y + oy, r, 0, Math.PI * 2);
        g.fill();
      }
    }
  }

  // Briznas finas de hierba en múltiples direcciones
  for (let i = 0; i < 4200; i++) {
    const x = rnd() * size;
    const y = rnd() * size;
    const len = 3 + rnd() * 6;
    const ang = (rnd() - 0.5) * 1.4;
    g.strokeStyle = rnd() > 0.5 ? "rgba(75,115,58,0.28)" : "rgba(215,235,175,0.24)";
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.sin(ang) * len, y + Math.cos(ang) * len);
    g.stroke();
  }
  return cvs;
}

function _buildKerbCanvas(size) {
  const cvs = document.createElement("canvas");
  cvs.width = size;
  cvs.height = size;
  const g = cvs.getContext("2d");
  if (!g) return null;

  // Base hormigón pintado envejecido (~0.86) para multiplicar por los colores rojo/amarillo/blanco
  g.fillStyle = "#dcdbd6";
  g.fillRect(0, 0, size, size);

  const rnd = _makeSeamlessRand(9091);

  // Gradiente transversal u=[0..1]: goma acumulada en el borde interior (u~0) y polvo/tierra en el exterior (u~1)
  const wearGrad = g.createLinearGradient(0, 0, size, 0);
  wearGrad.addColorStop(0.0, "rgba(32,34,38,0.42)");
  wearGrad.addColorStop(0.22, "rgba(42,44,48,0.18)");
  wearGrad.addColorStop(0.68, "rgba(255,255,255,0.03)");
  wearGrad.addColorStop(0.88, "rgba(72,66,54,0.16)");
  wearGrad.addColorStop(1.0, "rgba(58,52,42,0.34)");
  g.fillStyle = wearGrad;
  g.fillRect(0, 0, size, size);

  // Acanalado transversal tipo piano FIA (ondas de relieve marcadas en V)
  const ribPitch = 32;
  for (let y = 0; y < size; y += ribPitch) {
    const grad = g.createLinearGradient(0, y, 0, y + ribPitch);
    grad.addColorStop(0.0, "rgba(26,28,32,0.34)");
    grad.addColorStop(0.18, "rgba(255,255,255,0.18)");
    grad.addColorStop(0.55, "rgba(210,210,206,0.04)");
    grad.addColorStop(0.86, "rgba(28,30,34,0.26)");
    grad.addColorStop(1.0, "rgba(26,28,32,0.34)");
    g.fillStyle = grad;
    g.fillRect(0, y, size, ribPitch);
  }

  // Juntas de dilatación sucias entre bloques de hormigón (cada 128 px en V)
  for (let y = 0; y < size; y += 128) {
    g.fillStyle = "rgba(22,24,26,0.52)";
    g.fillRect(0, y, size, 4);
    g.fillStyle = "rgba(255,255,255,0.14)";
    g.fillRect(0, y + 4, size, 2);
    // Desconchones de pintura exponiendo hormigón gris en los bordes de la junta
    for (let k = 0; k < 10; k++) {
      const cx = rnd() * size;
      g.fillStyle = `rgba(115,114,110,${(0.28 + rnd() * 0.30).toFixed(3)})`;
      g.fillRect(cx, y - 4 + rnd() * 10, 6 + rnd() * 18, 3 + rnd() * 7);
    }
  }

  // Pintura saltada / desconchada en el borde interior y cresta del piano
  for (let i = 0; i < 85; i++) {
    const x = Math.pow(rnd(), 1.4) * size;
    const y = rnd() * size;
    const w = 6 + rnd() * 26;
    const h = 4 + rnd() * 16;
    g.fillStyle = `rgba(118,116,112,${(0.22 + rnd() * 0.28).toFixed(3)})`;
    g.fillRect(x, y, w, h);
  }

  // Bandas diagonales intensas de goma de neumáticos pisando el piano desde el borde interior
  for (let i = 0; i < 110; i++) {
    const x = Math.pow(rnd(), 1.25) * size * 0.85;
    const y = rnd() * size;
    const w = 26 + rnd() * 72;
    const h = 5 + rnd() * 14;
    const alpha = 0.14 + rnd() * 0.26;
    g.fillStyle = `rgba(26,28,32,${alpha.toFixed(3)})`;
    g.save();
    g.translate(x, y);
    g.rotate((rnd() - 0.5) * 0.55);
    g.fillRect(-w * 0.5, -h * 0.5, w, h);
    g.restore();
  }

  // Grano de hormigón, poros y micro-fisuras
  const img = g.getImageData(0, 0, size, size);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (rnd() - 0.5) * 62 + (rnd() > 0.91 ? 26 : rnd() < 0.10 ? -44 : 0);
    d[i] = Math.max(48, Math.min(248, d[i] + n));
    d[i + 1] = Math.max(48, Math.min(248, d[i + 1] + n));
    d[i + 2] = Math.max(48, Math.min(246, d[i + 2] + n));
  }
  g.putImageData(img, 0, 0);

  return cvs;
}

function getProceduralSurfaceTexture(kind) {
  if (_procSurfTextures[kind]) return _procSurfTextures[kind];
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
  const cvs =
    kind === "asphalt"
      ? _buildAsphaltCanvas(size)
      : kind === "gravel"
        ? _buildGravelCanvas(size)
        : kind === "kerb"
          ? _buildKerbCanvas(size)
          : kind === "grass"
            ? _buildGrassCanvas(size)
            : typeof buildProceduralWearCanvas === "function"
              ? buildProceduralWearCanvas(kind, size)
              : null;
  if (!cvs) return null;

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
    _procSurfTextures[kind] = tex;
    return tex;
  } catch (e) {
    globalThis.Logger?.warn(`[surface-textures] Error creando textura ${kind}:`, e);
    return null;
  }
}

// Sube un MeshBuilder como lote texturizado en mat_ac_track (con bindGroup 3 en todos los pases)
function addTexturedProceduralBatch(mb, texKind, flags, maxDist, fallbackSet) {
  if (!mb || mb.ni <= 0) return;
  const tex = getProceduralSurfaceTexture(texKind);
  if (
    tex &&
    typeof R !== "undefined" &&
    R &&
    typeof mkFamily === "function" &&
    typeof MeshSet !== "undefined" &&
    typeof WGSL !== "undefined" &&
    WGSL["mat_ac_track"]
  ) {
    const fam =
      R.families.ac_track_opaque ||
      mkFamily("ac_track_opaque", { src: "mat_ac_track", cull: "none" });
    const meshSet = new MeshSet(fam);
    meshSet.add(mb.upload(), 0, flags === undefined ? 7 : flags, maxDist || 1e9);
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
        meshSet.draw(pass, ctx);
      },
    });
  } else if (fallbackSet) {
    fallbackSet.add(mb.upload(), 0, flags === undefined ? 7 : flags, maxDist);
  }
}
