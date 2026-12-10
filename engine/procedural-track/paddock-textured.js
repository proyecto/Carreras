"use strict";
/*
 * engine/procedural-track/paddock-textured.js
 * Activos texturizados de bajo poligonaje para el paddock (1 draw call por tipo):
 *   - Camiones/trailers de escuderías (cabina + remolque con libreas de equipo)
 *   - Torre de Control FIA (muro cortina acristalado + forjados de hormigón)
 *   - Boxes antiguos de resistencia (garajes abiertos, galería superior y cornisa belga)
 */

const _paddockTexCache = {};

function _uploadPaddockCanvas(key, cvs) {
  if (!cvs || typeof G === "undefined" || !G || !G.dev) return null;
  try {
    const size = cvs.width;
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
    _paddockTexCache[key] = tex;
    return tex;
  } catch (e) {
    globalThis.Logger?.warn(`[paddock-textured] Error creando textura ${key}:`, e);
    return null;
  }
}

function _getPaddockTexture(key) {
  if (_paddockTexCache[key]) return _paddockTexCache[key];
  if (typeof document === "undefined") return null;

  const size = 512;
  const cvs = document.createElement("canvas");
  cvs.width = size;
  cvs.height = size;
  const g = cvs.getContext("2d");
  if (!g) return null;

  if (key === "truck") {
    // --- ATLAS 512x512 CAMIÓN/TRAILER DE ESCUDERÍA (base blanca/neutra para multiplicar por color de equipo) ---
    // Mitad superior (0..512, 0..256): lateral del remolque
    g.fillStyle = "#eef0f3";
    g.fillRect(0, 0, 512, 256);
    // Franja deportiva longitudinal + ribete metálico
    g.fillStyle = "#22262c";
    g.fillRect(0, 152, 512, 34);
    g.fillStyle = "#ffffff";
    g.fillRect(0, 146, 512, 6);
    // Juntas de paneles del remolque
    g.fillStyle = "rgba(0,0,0,0.12)";
    for (let x = 32; x < 512; x += 48) g.fillRect(x, 0, 2, 195);
    // Faldón inferior oscuro + 3 ruedas traseras (eje tándem)
    g.fillStyle = "#1b1e23";
    g.fillRect(0, 195, 512, 61);
    for (const wx of [340, 396, 452]) {
      g.fillStyle = "#0e1013";
      g.beginPath();
      g.arc(wx, 232, 24, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = "#9aa3ad";
      g.beginPath();
      g.arc(wx, 232, 11, 0, Math.PI * 2);
      g.fill();
    }
    // Cuadrante inferior izq (0..256, 256..512): lateral y frontal de cabina
    g.fillStyle = "#e8ebef";
    g.fillRect(0, 256, 256, 256);
    // Parabrisas / ventanilla oscura
    g.fillStyle = "#1a2836";
    g.fillRect(22, 282, 212, 76);
    g.fillStyle = "rgba(180,215,245,0.22)";
    g.fillRect(30, 288, 196, 18);
    // Parrilla frontal + faros
    g.fillStyle = "#1c2026";
    g.fillRect(46, 378, 164, 58);
    g.fillStyle = "#626a73";
    for (let gy = 386; gy < 432; gy += 11) g.fillRect(54, gy, 148, 4);
    g.fillStyle = "#fff4d6";
    g.fillRect(18, 444, 34, 18);
    g.fillRect(204, 444, 34, 18);
    // Paragolpes + rueda delantera
    g.fillStyle = "#181b20";
    g.fillRect(0, 470, 256, 42);
    // Cuadrante inferior der (256..512, 256..512): techo + compuerta trasera
    g.fillStyle = "#d9dde2";
    g.fillRect(256, 256, 256, 256);
    g.fillStyle = "#484e57";
    g.fillRect(290, 286, 188, 46); // Unidad de aire acondicionado en techo
    g.fillStyle = "#262a30";
    g.fillRect(272, 370, 224, 128); // Portón hidráulico trasero
    g.fillStyle = "#e03c31";
    g.fillRect(280, 476, 36, 14);
    g.fillRect(452, 476, 36, 14);
  } else if (key === "tower") {
    // --- ATLAS 512x512 TORRE DE CONTROL FIA ---
    g.fillStyle = "#cfd4da";
    g.fillRect(0, 0, 512, 512);
    // 4 plantas de muro cortina acristalado azul oscuro + forjados de hormigón cepillado
    for (let f = 0; f < 4; f++) {
      const y0 = f * 128;
      // Forjado hormigón
      g.fillStyle = "#d6dade";
      g.fillRect(0, y0, 512, 30);
      g.fillStyle = "#9da4ad";
      g.fillRect(0, y0 + 28, 512, 4);
      // Cristales de planta
      const grad = g.createLinearGradient(0, y0 + 32, 0, y0 + 124);
      grad.addColorStop(0, "#152538");
      grad.addColorStop(0.55, "#243d57");
      grad.addColorStop(1, "#101c2b");
      g.fillStyle = grad;
      g.fillRect(0, y0 + 32, 512, 92);
      // Pantallas interiores tenues en Dirección de Carrera
      g.fillStyle = "rgba(120,210,255,0.18)";
      for (let mx = 28; mx < 480; mx += 84) g.fillRect(mx, y0 + 62, 52, 28);
      // Montantes verticales de aluminio
      g.fillStyle = "#2b3038";
      for (let vx = 0; vx < 512; vx += 64) g.fillRect(vx, y0 + 32, 5, 92);
    }
    // Franja FIA roja/amarilla en la cornisa superior
    g.fillStyle = "#c92020";
    g.fillRect(0, 0, 512, 14);
    g.fillStyle = "#ebbc10";
    g.fillRect(0, 14, 512, 8);
  } else {
    // --- ATLAS 512x512 BOXES ANTIGUOS DE RESISTENCIA (ENDURANCE PITS) ---
    g.fillStyle = "#d5d7da";
    g.fillRect(0, 0, 512, 512);
    // Cornisa superior belga (rojo + amarillo) y techo
    g.fillStyle = "#2b2f36";
    g.fillRect(0, 0, 512, 34);
    g.fillStyle = "#cc1f1f";
    g.fillRect(0, 34, 256, 20);
    g.fillStyle = "#ebb910";
    g.fillRect(256, 34, 256, 20);
    // Galería acristalada superior (prensa / VIP)
    const gGrad = g.createLinearGradient(0, 66, 0, 178);
    gGrad.addColorStop(0, "#1a2a3c");
    gGrad.addColorStop(0.6, "#2c4259");
    gGrad.addColorStop(1, "#14202e");
    g.fillStyle = gGrad;
    g.fillRect(24, 66, 464, 112);
    g.fillStyle = "#2a2e35";
    for (let x = 24; x <= 488; x += 58) g.fillRect(x, 66, 6, 112);
    // Viga de hormigón entre plantas
    g.fillStyle = "#c9ccd0";
    g.fillRect(0, 178, 512, 38);
    g.fillStyle = "#252930";
    g.fillRect(46, 186, 420, 22);
    // Boca de garaje abierta (oscuro interior + neones + siluetas de cajas/herramientas)
    g.fillStyle = "#14171c";
    g.fillRect(36, 216, 440, 296);
    g.fillStyle = "#fff2d0";
    g.fillRect(88, 224, 336, 12); // Fluorescente interior
    g.fillStyle = "#232830";
    g.fillRect(58, 390, 95, 118); // Carro herramientas
    g.fillStyle = "#7a1f1f";
    g.fillRect(350, 410, 102, 98); // Racks neumáticos
    // Pilares laterales de hormigón
    g.fillStyle = "#cfd2d6";
    g.fillRect(0, 216, 36, 296);
    g.fillRect(476, 216, 36, 296);
  }

  return _uploadPaddockCanvas(key, cvs);
}

function _addPaddockUvQuad(mb, p0, p1, p2, p3, uv0, uv1, uv2, uv3) {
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

// Prisma UV-mapeado genérico orientado a (tx, tz) con UVs por cara
function _addUvBox(mb, cx, cy, cz, tx, tz, halfL, halfW, y0, y1, uvSide, uvEnd, uvTop) {
  const nx = -tz, nz = tx;
  const pt = (l, y, w) => [cx + tx * l + nx * w, cy + y, cz + tz * l + nz * w];
  const b0 = pt(-halfL, y0, -halfW), b1 = pt(halfL, y0, -halfW), b2 = pt(halfL, y0, halfW), b3 = pt(-halfL, y0, halfW);
  const t0 = pt(-halfL, y1, -halfW), t1 = pt(halfL, y1, -halfW), t2 = pt(halfL, y1, halfW), t3 = pt(-halfL, y1, halfW);
  // Caras -n y +n (laterales largos)
  _addPaddockUvQuad(mb, b0, t0, t1, b1, uvSide[0], uvSide[1], uvSide[2], uvSide[3]);
  _addPaddockUvQuad(mb, b2, t2, t3, b3, uvSide[0], uvSide[1], uvSide[2], uvSide[3]);
  // Caras +u y -u (frontal y trasera)
  _addPaddockUvQuad(mb, b1, t1, t2, b2, uvEnd[0], uvEnd[1], uvEnd[2], uvEnd[3]);
  _addPaddockUvQuad(mb, b3, t3, t0, b0, uvEnd[0], uvEnd[1], uvEnd[2], uvEnd[3]);
  // Techo (+Y)
  _addPaddockUvQuad(mb, t0, t3, t2, t1, uvTop[0], uvTop[1], uvTop[2], uvTop[3]);
}

function _uploadTexturedPaddockSet(mb, texKey, fallbackSet, maxDist = 950) {
  if (!mb || mb.ni <= 0) return;
  const tex = _getPaddockTexture(texKey);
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
    meshSet.add(mb.upload(), 0, 7, maxDist);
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
    fallbackSet.add(mb.upload(), 0, 5, maxDist);
  }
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
    // Remolque principal (atrás) + cabeza tractora (delante)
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
  _uploadTexturedPaddockSet(mb, "truck", fallbackSet, 850);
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
    // Planta superior ligeramente en voladizo (Dirección de Carrera)
    _addUvBox(
      mb,
      tw.cx, tw.cy, tw.cz, tw.tx, tw.tz,
      tw.halfL + 0.65, tw.halfW + 0.65, tw.totalH - 3.8, tw.totalH + 0.3,
      [[0, 0.26], [0, 0], [1, 0], [1, 0.26]],
      [[0, 0.26], [0, 0], [1, 0], [1, 0.26]],
      uvRoof,
    );
  }
  _uploadTexturedPaddockSet(mb, "tower", fallbackSet, 1100);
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
  _uploadTexturedPaddockSet(mb, "endurance_pits", fallbackSet, 950);
}
