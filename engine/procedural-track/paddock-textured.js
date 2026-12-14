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

// ============================================================================
// EDIFICIO PRINCIPAL DE BOXES GT3 / F1 EN 3D REAL (5 CARAS INTERIORES + EXTERIOR)
// Master Atlas 1024x1024:
// - (0..512,   0..256)   u 0.00..0.50, v 0.00..0.25 : Cara 5 (Pared de fondo: telemetría + alerón GT3)
// - (512..1024,0..256)   u 0.50..1.00, v 0.00..0.25 : Cara 3 (Pared lateral izq: bancos de herramientas)
// - (0..512,   256..512) u 0.00..0.50, v 0.25..0.50 : Cara 4 (Pared lateral der: racks de neumáticos slick)
// - (512..832, 256..512) u 0.50..0.81, v 0.25..0.50 : Cara 1 (Suelo epoxi con 2 cajones de trabajo GT3)
// - (832..1024,256..512) u 0.81..1.00, v 0.25..0.50 : Cara 2 (Techo industrial con cerchas y paneles LED)
// - (0..512,   512..768) u 0.00..0.50, v 0.50..0.75 : Fachada acristalada VIP Paddock Club
// - (512..840, 512..768) u 0.50..0.82, v 0.50..0.75 : Persiana metálica enrollable cerrada
// - (840..1024,512..768) u 0.82..1.00, v 0.50..0.75 : Hormigón arquitectónico cepillado / cornisa FIA
// - (0..1024, 768..1024) 2x4 celdas de 256x128      : 8 rótulos oficiales de escuderías GT3
// ============================================================================
let _pitMasterTex = null;
let _pitMasterPhotoLoaded = false;

function _drawPitMasterAtlas(cvs, surfBmp) {
  const W = 1024, H = 1024;
  const g = cvs.getContext("2d");
  if (!g) return;

  // 1. Mitad superior (0..1024, 0..512): Las 5 caras ortográficas del cubo interior 3D del box
  g.fillStyle = "#1e232b";
  g.fillRect(0, 0, W, 512);
  if (surfBmp) {
    const hw = Math.floor(surfBmp.width * 0.5);
    const hh = Math.floor(surfBmp.height * 0.5);
    // TL -> Pared de fondo (0..512, 0..256)
    g.drawImage(surfBmp, 0, 0, hw, hh, 0, 0, 512, 256);
    // TR -> Pared lateral izquierda herramientas (512..1024, 0..256)
    g.drawImage(surfBmp, hw, 0, hw, hh, 512, 0, 512, 256);
    // BL -> Pared lateral derecha racks neumáticos (0..512, 256..512)
    g.drawImage(surfBmp, 0, hh, hw, hh, 0, 256, 512, 256);
    // BR -> Suelo epoxi cenital (512..832, 256..512)
    g.drawImage(surfBmp, hw, hh, hw, hh, 512, 256, 320, 256);
  } else {
    // Fallback procedural ortográfico para las 4 caras mientras carga pit_garage_surfaces.jpg
    // Fondo (0..512, 0..256): paneles antracita + 6 monitores telemetría + armarios rojos
    g.fillStyle = "#262b33";
    g.fillRect(0, 0, 512, 256);
    g.fillStyle = "#b91c1c";
    g.fillRect(18, 128, 108, 124);
    g.fillRect(386, 128, 108, 124);
    g.fillStyle = "#11161d";
    g.fillRect(142, 92, 228, 86);
    g.fillStyle = "#38bdf8";
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 3; c++) g.fillRect(152 + c * 72, 100 + r * 38, 64, 30);
    }
    // Lateral izq (512..1024, 0..256): banco continuo de cajoneras rojas/negras
    g.fillStyle = "#2a3038";
    g.fillRect(512, 0, 512, 256);
    g.fillStyle = "#c81e1e";
    g.fillRect(524, 138, 488, 114);
    g.fillStyle = "#1f242b";
    for (let x = 536; x < 996; x += 92) g.fillRect(x, 152, 76, 88);
    // Lateral der (0..512, 256..512): estantería de 3 alturas de neumáticos slick
    g.fillStyle = "#282d35";
    g.fillRect(0, 256, 512, 256);
    for (let row = 0; row < 3; row++) {
      g.fillStyle = "#94a3b8";
      g.fillRect(20, 356 + row * 48, 440, 5);
      g.fillStyle = "#14171c";
      for (let tx = 28; tx < 448; tx += 34) g.fillRect(tx, 316 + row * 48, 28, 40);
    }
    // Suelo epoxi (512..832, 256..512)
    g.fillStyle = "#b8bec7";
    g.fillRect(512, 256, 320, 256);
    g.fillStyle = "#343a42";
    g.fillRect(544, 292, 112, 184);
    g.fillRect(688, 292, 112, 184);
    g.strokeStyle = "#dc2626";
    g.lineWidth = 6;
    g.strokeRect(544, 292, 112, 184);
    g.strokeRect(688, 292, 112, 184);
  }

  // Cara 2 — Techo industrial del garaje (832..1024, 256..512) con cerchas metálicas y paneles LED blancos
  g.fillStyle = "#2b3038";
  g.fillRect(832, 256, 192, 256);
  g.fillStyle = "#47505c";
  for (let ty = 270; ty < 506; ty += 36) g.fillRect(832, ty, 192, 6);
  for (let tx = 848; tx < 1016; tx += 44) g.fillRect(tx, 256, 4, 256);
  g.fillStyle = "#f8fbff";
  for (let ly = 284; ly < 490; ly += 54) {
    g.fillRect(854, ly, 58, 24);
    g.fillRect(944, ly, 58, 24);
  }

  // 2. VIP Paddock Club / Media Curtain-Wall Glass (x: 0..512, y: 512..768)
  const vipGrad = g.createLinearGradient(0, 524, 0, 756);
  vipGrad.addColorStop(0, "#0f1e2e");
  vipGrad.addColorStop(0.35, "#23415e");
  vipGrad.addColorStop(0.55, "#325677");
  vipGrad.addColorStop(0.85, "#162638");
  vipGrad.addColorStop(1, "#0e1722");
  g.fillStyle = vipGrad;
  g.fillRect(0, 512, 512, 256);
  g.fillStyle = "#d8dce2";
  g.fillRect(0, 512, 512, 18);
  g.fillRect(0, 746, 512, 22);
  g.fillStyle = "rgba(255, 236, 190, 0.34)";
  for (let lx = 24; lx < 490; lx += 82) g.fillRect(lx, 548, 54, 10);
  g.fillStyle = "rgba(180, 225, 255, 0.16)";
  for (let wx = 32; wx < 480; wx += 116) g.fillRect(wx, 608, 72, 42);
  g.fillStyle = "rgba(255, 255, 255, 0.08)";
  g.beginPath();
  g.moveTo(40, 530);
  g.lineTo(150, 530);
  g.lineTo(70, 746);
  g.lineTo(0, 746);
  g.closePath();
  g.fill();
  g.fillStyle = "#1a1e24";
  for (let mx = 0; mx <= 512; mx += 64) g.fillRect(mx - 3, 530, 6, 216);
  g.fillRect(0, 668, 512, 5);

  // 3. Persiana metálica enrollable cerrada (x: 512..840, y: 512..768)
  g.fillStyle = "#b9bfc7";
  g.fillRect(512, 512, 328, 256);
  for (let sy = 516; sy < 748; sy += 8) {
    g.fillStyle = sy % 16 === 0 ? "#aeb5be" : "#cfd5dc";
    g.fillRect(524, sy, 304, 5);
    g.fillStyle = "rgba(20,24,30,0.22)";
    g.fillRect(524, sy + 5, 304, 3);
  }
  g.fillStyle = "#1c222b";
  g.fillRect(544, 596, 264, 22);
  g.fillStyle = "rgba(140,195,240,0.25)";
  for (let vx = 554; vx < 796; vx += 32) g.fillRect(vx, 600, 22, 14);
  g.fillStyle = "#20242b";
  g.fillRect(520, 748, 312, 20);
  g.fillStyle = "#eab308";
  for (let hx = 528; hx < 820; hx += 28) g.fillRect(hx, 752, 14, 12);

  // 4. Hormigón arquitectónico cepillado y cubierta (x: 840..1024, y: 512..768)
  g.fillStyle = "#d5d9df";
  g.fillRect(840, 512, 184, 256);
  g.fillStyle = "rgba(0,0,0,0.08)";
  for (let cy = 536; cy < 760; cy += 36) g.fillRect(840, cy, 184, 2);
  for (let cx = 864; cx < 1020; cx += 46) g.fillRect(cx, 512, 2, 256);
  g.fillStyle = "#232730";
  g.fillRect(840, 660, 184, 108);
  g.fillStyle = "#dc2626";
  g.fillRect(840, 666, 92, 14);
  g.fillStyle = "#eab308";
  g.fillRect(932, 666, 92, 14);

  // 5. 8 Rótulos oficiales de escuderías GT3 (2 filas × 4 columnas en y: 768..1024, cada uno 256x128)
  const teams = [
    { bg: "#9e1419", acc: "#facc15", stripe: "#16a34a", fg: "#ffffff", name: "SCUDERIA CORSE", sub: "GT3 FACTORY RACING", num: "01" },
    { bg: "#eceff3", acc: "#d91e26", stripe: "#181b20", fg: "#14171c", name: "STUTTGART SPORT", sub: "WEISSACH MOTORSPORT", num: "03" },
    { bg: "#141920", acc: "#00d2be", stripe: "#94a3b8", fg: "#f8fafc", name: "SILVER ARROWS", sub: "AMG CUSTOMER RACING", num: "05" },
    { bg: "#102042", acc: "#38bdf8", stripe: "#ef4444", fg: "#ffffff", name: "BAVARIA M TEAM", sub: "ENDURANCE MOTORSPORT", num: "07" },
    { bg: "#1c2028", acc: "#ff7a00", stripe: "#38bdf8", fg: "#ffffff", name: "WOKING RACING", sub: "GT3 INTERNATIONAL", num: "09" },
    { bg: "#142418", acc: "#4ade80", stripe: "#eab308", fg: "#f8fafc", name: "SQUADRA VERDE", sub: "SANT'AGATA CORSE", num: "11" },
    { bg: "#083b32", acc: "#d9f99d", stripe: "#facc15", fg: "#ffffff", name: "AMR PERFORMANCE", sub: "GAYDON GT3 RACING", num: "13" },
    { bg: "#23272f", acc: "#e11d48", stripe: "#cbd5e1", fg: "#ffffff", name: "SPORT CUSTOMER", sub: "INGOLSTADT GT3 EVO", num: "15" },
  ];
  for (let ti = 0; ti < 8; ti++) {
    const col = ti % 4;
    const row = (ti / 4) | 0;
    const x0 = col * 256;
    const y0 = 768 + row * 128;
    const t = teams[ti];

    g.fillStyle = t.bg;
    g.fillRect(x0, y0, 256, 128);
    g.fillStyle = "#12151a";
    g.fillRect(x0, y0, 256, 10);
    g.fillRect(x0, y0 + 116, 256, 12);
    g.fillStyle = t.acc;
    g.fillRect(x0, y0 + 10, 256, 8);
    g.fillRect(x0 + 8, y0 + 26, 54, 76);
    g.fillStyle = t.stripe;
    g.fillRect(x0, y0 + 108, 256, 8);

    g.fillStyle = "#111418";
    g.font = "900 32px system-ui, -apple-system, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(t.num, x0 + 35, y0 + 66);

    g.fillStyle = t.fg;
    g.textAlign = "left";
    g.font = "800 20px system-ui, -apple-system, sans-serif";
    g.fillText(t.name, x0 + 72, y0 + 53);
    g.globalAlpha = 0.82;
    g.font = "600 12px system-ui, -apple-system, sans-serif";
    g.fillText(t.sub, x0 + 72, y0 + 82);
    g.globalAlpha = 1.0;
  }
}

function _getPitBuildingMasterTexture() {
  if (_pitMasterTex) return _pitMasterTex;
  if (typeof document === "undefined" || typeof G === "undefined" || !G || !G.dev) return null;

  const W = 1024, H = 1024;
  const cvs = document.createElement("canvas");
  cvs.width = W;
  cvs.height = H;
  _drawPitMasterAtlas(cvs, null);

  const mips = typeof mipCount === "function" ? mipCount(W, H) : 1;
  const tex =
    typeof mkTex === "function"
      ? mkTex(W, H, "rgba8unorm-srgb", TU.RT | TU.TB | TU.CD, { mipLevelCount: mips })
      : G.dev.createTexture({
          size: [W, H, 1],
          format: "rgba8unorm-srgb",
          usage:
            GPUTextureUsage.TEXTURE_BINDING |
            GPUTextureUsage.COPY_DST |
            GPUTextureUsage.RENDER_ATTACHMENT,
        });
  G.dev.queue.copyExternalImageToTexture({ source: cvs }, { texture: tex }, [W, H]);
  if (mips > 1 && typeof genMips === "function") genMips(tex, "rgba8unorm-srgb");
  _pitMasterTex = tex;

  // Carga asíncrona del atlas 2x2 ortográfico de las caras interiores 3D del box
  if (!_pitMasterPhotoLoaded && typeof fetch === "function" && typeof createImageBitmap === "function") {
    _pitMasterPhotoLoaded = true;
    const ver =
      typeof window !== "undefined" && window.CACHE_VERSION
        ? "?v=" + encodeURIComponent(window.CACHE_VERSION)
        : "";
    fetch("models/pit-buildings/pit_garage_surfaces.jpg" + ver)
      .then((r) => (r.ok ? r.blob() : null))
      .then((blob) => (blob ? createImageBitmap(blob) : null))
      .then((bmp) => {
        if (!bmp || !_pitMasterTex) return;
        _drawPitMasterAtlas(cvs, bmp);
        if (bmp.close) bmp.close();
        G.dev.queue.copyExternalImageToTexture({ source: cvs }, { texture: _pitMasterTex }, [W, H]);
        if (mips > 1 && typeof genMips === "function") genMips(_pitMasterTex, "rgba8unorm-srgb");
      })
      .catch((e) => {
        globalThis.Logger?.warn("[paddock-textured] No se pudo cargar pit_garage_surfaces.jpg:", e);
      });
  }
  return _pitMasterTex;
}

function buildProceduralTexturedPitBuilding(trk, fallbackSet, modelParams = {}) {
  const pit = trk && trk.pit;
  if (
    !pit ||
    !Number.isFinite(pit.bldS0) ||
    !Number.isFinite(pit.bldS1) ||
    !Number.isFinite(pit.bldD0) ||
    !Number.isFinite(pit.bldD1) ||
    typeof trackPos !== "function" ||
    typeof MeshBuilder === "undefined"
  ) {
    return false;
  }

  const side = pit.side < 0 ? -1 : 1;
  const s0 = Math.min(pit.bldS0, pit.bldS1);
  const s1 = Math.max(pit.bldS0, pit.bldS1);
  const totalLen = s1 - s0;
  if (totalLen < 20) return false;

  const dFront = Math.abs(pit.bldD0);
  const dBack = Math.max(dFront + 11, Math.abs(pit.bldD1));
  const dRoomBack = Math.min(dBack - 1.2, dFront + 9.6); // Profundidad interior real 3D del box (~9.6 m)
  const apronD = Math.max(12, Math.abs(pit.outerD || dFront - 3)); // Junta exacta con outerD (cero solapamiento/Z-fighting)
  const nBays = Math.max(8, modelParams.nBays || 28);
  const bayLen = totalLen / nBays;
  const hGar = modelParams.hGarage || 4.3;
  const hFasciaTop = modelParams.hFirstFloor || 5.45;
  const hSlabTop = hFasciaTop + 0.36;
  const hVipTop = (modelParams.hTotal || 9.9) - 0.55;
  const hRoofTop = modelParams.hTotal || 9.9;
  const pilHalf = 0.44;
  const dPillarBack = dFront + 0.90;

  const mb = new MeshBuilder(1 << 15);
  const mbLit = new MeshBuilder(4096); // Volúmenes 3D sin caras coplanares (barandilla, pit booms, paneles LED)
  const posA = new Float64Array(5);
  const posB = new Float64Array(5);

  const ptAt = (sVal, dAbs, yOff, outPos) => {
    trackPos(sVal, side * dAbs, outPos);
    return [outPos[0], outPos[1] + yOff, outPos[2]];
  };

  // Quad UV con verificación automática de normal exterior hacia expectedN
  const addQuadChecked = (targetMb, p0, p1, p2, p3, uv0, uv1, uv2, uv3, expNx, expNy, expNz) => {
    const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2];
    const vx = p3[0] - p0[0], vy = p3[1] - p0[1], vz = p3[2] - p0[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;
    const dot = nx * expNx + ny * expNy + nz * expNz;
    if (dot >= 0) {
      const i0 = targetMb.v(p0[0], p0[1], p0[2], nx, ny, nz, uv0[0], uv0[1]);
      const i1 = targetMb.v(p1[0], p1[1], p1[2], nx, ny, nz, uv1[0], uv1[1]);
      const i2 = targetMb.v(p2[0], p2[1], p2[2], nx, ny, nz, uv2[0], uv2[1]);
      const i3 = targetMb.v(p3[0], p3[1], p3[2], nx, ny, nz, uv3[0], uv3[1]);
      targetMb.tri(i0, i1, i2);
      targetMb.tri(i0, i2, i3);
    } else {
      const i0 = targetMb.v(p0[0], p0[1], p0[2], -nx, -ny, -nz, uv0[0], uv0[1]);
      const i1 = targetMb.v(p1[0], p1[1], p1[2], -nx, -ny, -nz, uv1[0], uv1[1]);
      const i2 = targetMb.v(p2[0], p2[1], p2[2], -nx, -ny, -nz, uv2[0], uv2[1]);
      const i3 = targetMb.v(p3[0], p3[1], p3[2], -nx, -ny, -nz, uv3[0], uv3[1]);
      targetMb.tri(i0, i2, i1);
      targetMb.tri(i0, i3, i2);
    }
  };

  // Coordenadas UV del Master Atlas 1024x1024
  const uvBackWall  = [[0.003, 0.247], [0.497, 0.247], [0.497, 0.003], [0.003, 0.003]];
  const uvLeftWall  = [[0.503, 0.247], [0.997, 0.247], [0.997, 0.003], [0.503, 0.003]];
  const uvRightWall = [[0.003, 0.497], [0.497, 0.497], [0.497, 0.253], [0.003, 0.253]];
  const uvFloor     = [[0.503, 0.497], [0.810, 0.497], [0.810, 0.253], [0.503, 0.253]];
  const uvCeiling   = [[0.815, 0.497], [0.997, 0.497], [0.997, 0.253], [0.815, 0.253]];
  const uvShutter   = [[0.510, 0.745], [0.810, 0.745], [0.810, 0.505], [0.510, 0.505]];
  const uvVipGlass  = [[0.002, 0.748], [0.498, 0.748], [0.498, 0.502], [0.002, 0.502]];
  const uvConcrete  = [[0.825, 0.640], [0.995, 0.640], [0.995, 0.505], [0.825, 0.505]];
  const uvDarkCorn  = [[0.825, 0.748], [0.995, 0.748], [0.995, 0.650], [0.825, 0.650]];

  // Pilares únicos entre garajes (nBays + 1 divisores sin duplicar caras interiores => cero Z-fighting)
  mb.mat(0, 185, 12, 0).color(1, 1, 1, 1);
  for (let pIdx = 0; pIdx <= nBays; pIdx++) {
    const sDiv = s0 + pIdx * bayLen;
    const ps0 = pIdx === 0 ? s0 : sDiv - pilHalf;
    const ps1 = pIdx === nBays ? s1 : sDiv + pilHalf;
    trackPos(sDiv, side * dFront, posA);
    const tx = posA[3], tz = posA[4];
    const toTrackNx = side * tz, toTrackNz = -side * tx;

    const f0 = ptAt(ps0, dFront, 0, posA), f1 = ptAt(ps1, dFront, 0, posB);
    const f2 = ptAt(ps1, dFront, hGar, posB), f3 = ptAt(ps0, dFront, hGar, posA);
    const r0 = ptAt(ps0, dPillarBack, 0, posA), r1 = ptAt(ps1, dPillarBack, 0, posB);
    const r2 = ptAt(ps1, dPillarBack, hGar, posB), r3 = ptAt(ps0, dPillarBack, hGar, posA);
    addQuadChecked(mb, f0, f1, f2, f3, uvConcrete[0], uvConcrete[1], uvConcrete[2], uvConcrete[3], toTrackNx, 0, toTrackNz);
    addQuadChecked(mb, r1, r0, r3, r2, uvConcrete[0], uvConcrete[1], uvConcrete[2], uvConcrete[3], -toTrackNx, 0, -toTrackNz);
    if (pIdx > 0) {
      addQuadChecked(mb, r0, f0, f3, r3, uvConcrete[0], uvConcrete[1], uvConcrete[2], uvConcrete[3], -tx, 0, -tz);
    }
    if (pIdx < nBays) {
      addQuadChecked(mb, f1, r1, r2, f2, uvConcrete[0], uvConcrete[1], uvConcrete[2], uvConcrete[3], tx, 0, tz);
    }
  }

  for (let b = 0; b < nBays; b++) {
    const sb0 = s0 + b * bayLen;
    const sb1 = sb0 + bayLen;
    const sbMid = (sb0 + sb1) * 0.5;
    trackPos(sbMid, side * dFront, posA);
    const tx = posA[3], tz = posA[4];
    const toTrackNx = side * tz;
    const toTrackNz = -side * tx;

    const sOpen0 = b === 0 ? sb0 + pilHalf * 2 : sb0 + pilHalf;
    const sOpen1 = b === nBays - 1 ? sb1 - pilHalf * 2 : sb1 - pilHalf;
    // Izquierda y derecha vistas desde el pit lane mirando hacia el garaje
    const sOpenL = side > 0 ? sOpen1 : sOpen0;
    const sOpenR = side > 0 ? sOpen0 : sOpen1;
    const sBayL = side > 0 ? sb1 : sb0;
    const sBayR = side > 0 ? sb0 : sb1;
    // Normal interior de la pared izquierda (apunta hacia la derecha de la habitación)
    const inLeftNx = side > 0 ? -tx : tx;
    const inLeftNz = side > 0 ? -tz : tz;

    mb.mat(0, 185, 12, 0).color(1, 1, 1, 1);

    // 1. Explanada exterior de hormigón entre outerD y dFront (junta limpia sin solapar con pit lane)
    const ap0 = ptAt(sb0, apronD, 0.060, posA);
    const ap1 = ptAt(sb1, apronD, 0.060, posB);
    const ap2 = ptAt(sb1, dFront, 0.060, posB);
    const ap3 = ptAt(sb0, dFront, 0.060, posA);
    addQuadChecked(mb, ap0, ap1, ap2, ap3, uvConcrete[0], uvConcrete[1], uvConcrete[2], uvConcrete[3], 0, 1, 0);

    const isClosed = b === 0 || b === 7 || b === 15 || b === 22 || b === nBays - 1;
    if (isClosed) {
      // Garaje cerrado con persiana metálica retranqueada tras los pilares (dPillarBack) + dintel y umbral
      const sh0 = ptAt(sOpenL, dPillarBack, 0.06, posA);
      const sh1 = ptAt(sOpenR, dPillarBack, 0.06, posB);
      const sh2 = ptAt(sOpenR, dPillarBack, hGar, posB);
      const sh3 = ptAt(sOpenL, dPillarBack, hGar, posA);
      addQuadChecked(mb, sh0, sh1, sh2, sh3, uvShutter[0], uvShutter[1], uvShutter[2], uvShutter[3], toTrackNx, 0, toTrackNz);

      const th0 = ptAt(sOpen0, dFront, 0.062, posA), th1 = ptAt(sOpen1, dFront, 0.062, posB);
      const th2 = ptAt(sOpen1, dPillarBack, 0.062, posB), th3 = ptAt(sOpen0, dPillarBack, 0.062, posA);
      addQuadChecked(mb, th0, th1, th2, th3, uvConcrete[0], uvConcrete[1], uvConcrete[2], uvConcrete[3], 0, 1, 0);

      const sf0 = ptAt(sOpen0, dFront, hGar, posA), sf1 = ptAt(sOpen1, dFront, hGar, posB);
      const sf2 = ptAt(sOpen1, dPillarBack, hGar, posB), sf3 = ptAt(sOpen0, dPillarBack, hGar, posA);
      addQuadChecked(mb, sf0, sf1, sf2, sf3, uvConcrete[0], uvConcrete[1], uvConcrete[2], uvConcrete[3], 0, -1, 0);
    } else {
      // ======================================================================
      // CUBO HUECO 3D REAL DE 5 CARAS (9.6 m de profundidad hacia adentro)
      // Ligero realce lumínico interior (simula la potente iluminación LED del box)
      // ======================================================================
      mb.mat(0, 175, 16, 0).color(1.18, 1.18, 1.20, 1);

      // CARA 1: SUELO EPOXI 3D (dFront -> dRoomBack, y = 0.062)
      const flFL = ptAt(sOpenL, dFront, 0.062, posA);
      const flFR = ptAt(sOpenR, dFront, 0.062, posB);
      const flBR = ptAt(sOpenR, dRoomBack, 0.062, posB);
      const flBL = ptAt(sOpenL, dRoomBack, 0.062, posA);
      addQuadChecked(mb, flFL, flFR, flBR, flBL, uvFloor[0], uvFloor[1], uvFloor[2], uvFloor[3], 0, 1, 0);

      // CARA 2: TECHO INDUSTRIAL CON PANELES LED 3D (dFront -> dRoomBack, y = hGar)
      const ceFL = ptAt(sOpenL, dFront, hGar, posA);
      const ceFR = ptAt(sOpenR, dFront, hGar, posB);
      const ceBR = ptAt(sOpenR, dRoomBack, hGar, posB);
      const ceBL = ptAt(sOpenL, dRoomBack, hGar, posA);
      addQuadChecked(mb, ceFL, ceFR, ceBR, ceBL, uvCeiling[0], uvCeiling[1], uvCeiling[2], uvCeiling[3], 0, -1, 0);

      // CARA 3: PARED LATERAL IZQUIERDA 3D (bancos de herramientas rojas/negras y mangueras, dPillarBack -> dRoomBack)
      const lwFB = ptAt(sOpenL, dPillarBack, 0.062, posA);
      const lwBB = ptAt(sOpenL, dRoomBack, 0.062, posB);
      const lwBT = ptAt(sOpenL, dRoomBack, hGar, posB);
      const lwFT = ptAt(sOpenL, dPillarBack, hGar, posA);
      addQuadChecked(mb, lwFB, lwBB, lwBT, lwFT, uvLeftWall[0], uvLeftWall[1], uvLeftWall[2], uvLeftWall[3], inLeftNx, 0, inLeftNz);

      // CARA 4: PARED LATERAL DERECHA 3D (estanterías de neumáticos slick + extintor, dPillarBack -> dRoomBack)
      const rwBB = ptAt(sOpenR, dRoomBack, 0.062, posA);
      const rwFB = ptAt(sOpenR, dPillarBack, 0.062, posB);
      const rwFT = ptAt(sOpenR, dPillarBack, hGar, posB);
      const rwBT = ptAt(sOpenR, dRoomBack, hGar, posA);
      addQuadChecked(mb, rwBB, rwFB, rwFT, rwBT, uvRightWall[0], uvRightWall[1], uvRightWall[2], uvRightWall[3], -inLeftNx, 0, -inLeftNz);

      // CARA 5: PARED DE FONDO 3D a 9.6 m de profundidad (puesto de telemetría 6 pantallas + alerón GT3 carbono)
      const bwBL = ptAt(sOpenL, dRoomBack, 0.062, posA);
      const bwBR = ptAt(sOpenR, dRoomBack, 0.062, posB);
      const bwTR = ptAt(sOpenR, dRoomBack, hGar, posB);
      const bwTL = ptAt(sOpenL, dRoomBack, hGar, posA);
      addQuadChecked(mb, bwBL, bwBR, bwTR, bwTL, uvBackWall[0], uvBackWall[1], uvBackWall[2], uvBackWall[3], toTrackNx, 0, toTrackNz);

      // 2 paneles LED emisivos reales en el techo interior (separados 4 cm del techo => cero Z-fighting)
      mbLit.mat(6).color(1.0, 0.96, 0.88, 1);
      for (const dLed of [dFront + 2.8, dFront + 6.4]) {
        const l0 = ptAt(sOpen0 + 1.8, dLed - 0.32, hGar - 0.04, posA);
        const l1 = ptAt(sOpen1 - 1.8, dLed - 0.32, hGar - 0.04, posB);
        const l2 = ptAt(sOpen1 - 1.8, dLed + 0.32, hGar - 0.04, posB);
        const l3 = ptAt(sOpen0 + 1.8, dLed + 0.32, hGar - 0.04, posA);
        if (side > 0) {
          mbLit.quad(l0[0], l0[1], l0[2], l1[0], l1[1], l1[2], l2[0], l2[1], l2[2], l3[0], l3[1], l3[2]);
        } else {
          mbLit.quad(l0[0], l0[1], l0[2], l3[0], l3[1], l3[2], l2[0], l2[1], l2[2], l1[0], l1[1], l1[2]);
        }
      }

      mb.mat(0, 185, 12, 0).color(1, 1, 1, 1);
    }

    // 4. Rótulo oficial de escudería GT3 sobre el garaje (2 garajes por equipo)
    const teamIdx = Math.floor(b / 2) % 8;
    const tCol = teamIdx % 4;
    const tRow = (teamIdx / 4) | 0;
    const uA = tCol * 0.25 + 0.002, uB = (tCol + 1) * 0.25 - 0.002;
    const vTop = 0.75 + tRow * 0.125 + 0.002, vBot = 0.75 + (tRow + 1) * 0.125 - 0.002;
    const dFascia = dFront - 0.14;
    const fa0 = ptAt(sBayL, dFascia, hGar, posA);
    const fa1 = ptAt(sBayR, dFascia, hGar, posB);
    const fa2 = ptAt(sBayR, dFascia, hFasciaTop, posB);
    const fa3 = ptAt(sBayL, dFascia, hFasciaTop, posA);
    addQuadChecked(mb, fa0, fa1, fa2, fa3, [uA, vBot], [uB, vBot], [uB, vTop], [uA, vTop], toTrackNx, 0, toTrackNz);
    const fb0 = ptAt(sb0, dFront, hGar, posA), fb1 = ptAt(sb1, dFront, hGar, posB);
    const fBase0 = ptAt(sb0, dFascia, hGar, posA), fBase1 = ptAt(sb1, dFascia, hGar, posB);
    addQuadChecked(mb, fBase0, fBase1, fb1, fb0, uvDarkCorn[0], uvDarkCorn[1], uvDarkCorn[2], uvDarkCorn[3], 0, -1, 0);

    // 5. Forjado en voladizo de la terraza VIP Paddock Club (dFront - 1.45 m)
    const dTerrace = dFront - 1.45;
    const ts0 = ptAt(sb0, dTerrace, hFasciaTop, posA), ts1 = ptAt(sb1, dTerrace, hFasciaTop, posB);
    const ts2 = ptAt(sb1, dTerrace, hSlabTop, posB), ts3 = ptAt(sb0, dTerrace, hSlabTop, posA);
    const tb0 = ptAt(sb0, dFascia, hFasciaTop, posA), tb1 = ptAt(sb1, dFascia, hFasciaTop, posB);
    const tt0 = ptAt(sb0, dFront + 0.35, hSlabTop, posA), tt1 = ptAt(sb1, dFront + 0.35, hSlabTop, posB);
    addQuadChecked(mb, ts0, ts1, ts2, ts3, uvConcrete[0], uvConcrete[1], uvConcrete[2], uvConcrete[3], toTrackNx, 0, toTrackNz);
    addQuadChecked(mb, ts0, ts1, tb1, tb0, uvConcrete[0], uvConcrete[1], uvConcrete[2], uvConcrete[3], 0, -1, 0);
    addQuadChecked(mb, ts3, ts2, tt1, tt0, uvConcrete[0], uvConcrete[1], uvConcrete[2], uvConcrete[3], 0, 1, 0);

    // Barandilla VIP con GROSOR 3D REAL de 14 cm (dBalF vs dBalB separados 14 cm => CERO Z-fighting / flashes!)
    const dBalF = dTerrace + 0.10;
    const dBalB = dTerrace + 0.24;
    const hBalTop = hSlabTop + 0.92;
    const bf0 = ptAt(sBayL, dBalF, hSlabTop, posA), bf1 = ptAt(sBayR, dBalF, hSlabTop, posB);
    const bf2 = ptAt(sBayR, dBalF, hBalTop, posB), bf3 = ptAt(sBayL, dBalF, hBalTop, posA);
    const bb0 = ptAt(sBayL, dBalB, hSlabTop, posA), bb1 = ptAt(sBayR, dBalB, hSlabTop, posB);
    const bb2 = ptAt(sBayR, dBalB, hBalTop, posB), bb3 = ptAt(sBayL, dBalB, hBalTop, posA);
    addQuadChecked(mb, bf0, bf1, bf2, bf3, uvVipGlass[0], uvVipGlass[1], [0.498, 0.62], [0.002, 0.62], toTrackNx, 0, toTrackNz);
    addQuadChecked(mb, bb1, bb0, bb3, bb2, uvVipGlass[0], uvVipGlass[1], [0.498, 0.62], [0.002, 0.62], -toTrackNx, 0, -toTrackNz);
    addQuadChecked(mb, bf3, bf2, bb2, bb3, uvConcrete[0], uvConcrete[1], uvConcrete[2], uvConcrete[3], 0, 1, 0);

    // 6. Fachada superior acristalada VIP Paddock Club (hSlabTop .. hVipTop)
    const dVip = dFront + 0.35;
    const vp0 = ptAt(sBayL, dVip, hSlabTop, posA);
    const vp1 = ptAt(sBayR, dVip, hSlabTop, posB);
    const vp2 = ptAt(sBayR, dVip, hVipTop, posB);
    const vp3 = ptAt(sBayL, dVip, hVipTop, posA);
    addQuadChecked(mb, vp0, vp1, vp2, vp3, uvVipGlass[0], uvVipGlass[1], uvVipGlass[2], uvVipGlass[3], toTrackNx, 0, toTrackNz);

    // 7. Cornisa superior y alero de cubierta FIA (hVipTop .. hRoofTop)
    const dRoofFront = dFront - 1.55;
    const rf0 = ptAt(sb0, dRoofFront, hVipTop, posA), rf1 = ptAt(sb1, dRoofFront, hVipTop, posB);
    const rf2 = ptAt(sb1, dRoofFront, hRoofTop, posB), rf3 = ptAt(sb0, dRoofFront, hRoofTop, posA);
    const rv0 = ptAt(sb0, dVip, hVipTop, posA), rv1 = ptAt(sb1, dVip, hVipTop, posB);
    const rb2 = ptAt(sb1, dBack, hRoofTop, posB), rb3 = ptAt(sb0, dBack, hRoofTop, posA);
    addQuadChecked(mb, rf0, rf1, rf2, rf3, uvDarkCorn[0], uvDarkCorn[1], uvDarkCorn[2], uvDarkCorn[3], toTrackNx, 0, toTrackNz);
    addQuadChecked(mb, rf0, rf1, rv1, rv0, uvDarkCorn[0], uvDarkCorn[1], uvDarkCorn[2], uvDarkCorn[3], 0, -1, 0);
    addQuadChecked(mb, rf3, rf2, rb2, rb3, uvDarkCorn[0], uvDarkCorn[1], uvDarkCorn[2], uvDarkCorn[3], 0, 1, 0);

    // 8. Fachada trasera exterior hacia el paddock (dBack, completamente cerrada)
    const bk0 = ptAt(sb0, dBack, 0, posA), bk1 = ptAt(sb1, dBack, 0, posB);
    const bkMid1 = ptAt(sb1, dBack, hSlabTop, posB), bkMid0 = ptAt(sb0, dBack, hSlabTop, posA);
    const bkTop1 = ptAt(sb1, dBack, hRoofTop, posB), bkTop0 = ptAt(sb0, dBack, hRoofTop, posA);
    addQuadChecked(mb, bk1, bk0, bkMid0, bkMid1, uvConcrete[0], uvConcrete[1], uvConcrete[2], uvConcrete[3], -toTrackNx, 0, -toTrackNz);
    addQuadChecked(mb, bkMid1, bkMid0, bkTop0, bkTop1, uvVipGlass[0], uvVipGlass[1], uvVipGlass[2], uvVipGlass[3], -toTrackNx, 0, -toTrackNz);

    // 9. Percha aérea de pistolas neumáticas (Pit Boom) con tubo cilíndrico real 3D (cero caras coplanares)
    if (!isClosed && b % 2 === 1 && typeof mbLit.tube === "function") {
      const boomBase = ptAt(sbMid, dFront - 0.05, hGar - 0.16, posA);
      const boomTip = ptAt(sbMid, dFront - 2.65, hGar - 0.16, posB);
      mbLit.mat(5, 160, 50, 0).color(0.20, 0.22, 0.27, 1);
      mbLit.tube([boomBase, boomTip], 0.07, 6, true);
    }
  }

  // Cierres laterales exteriores en los dos extremos del edificio de boxes (s0 y s1)
  for (const [sEnd, dirSign] of [[s0, -1], [s1, 1]]) {
    trackPos(sEnd, side * dFront, posA);
    const etx = posA[3] * dirSign, etz = posA[4] * dirSign;
    const e0 = ptAt(sEnd, dFront - 0.14, 0, posA);
    const e1 = ptAt(sEnd, dBack, 0, posB);
    const e2 = ptAt(sEnd, dBack, hRoofTop, posB);
    const e3 = ptAt(sEnd, dFront - 0.14, hRoofTop, posA);
    addQuadChecked(mb, e0, e1, e2, e3, uvConcrete[0], uvConcrete[1], uvConcrete[2], uvConcrete[3], etx, 0, etz);
  }

  if (mbLit.ni > 0 && fallbackSet) {
    fallbackSet.add(mbLit.upload(), 0, 5, 1100);
  }

  const tex = _getPitBuildingMasterTexture();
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
    meshSet.add(mb.upload(), 0, 7, 1400);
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
    return true;
  }

  if (fallbackSet && mb.ni > 0) {
    fallbackSet.add(mb.upload(), 0, 5, 1400);
    return true;
  }
  return false;
}

// ============================================================================
// CARPAS / PABELLONES VIP HOSPITALITY DE PADDOCK (paddock_tent_atlas.jpg)
// - v 0.00..0.495: Fachada acristalada de carpa hospitality con faldón racing
// - v 0.505..1.00: Lona blanca PVC tensada a 4 aguas / pagoda (sin bloques Minecraft)
// ============================================================================
let _paddockTentTex = null;
let _paddockTentPhotoLoaded = false;

function _getPaddockTentTexture() {
  if (_paddockTentTex) return _paddockTentTex;
  if (typeof document === "undefined" || typeof G === "undefined" || !G || !G.dev) return null;

  const W = 512, H = 512;
  const cvs = document.createElement("canvas");
  cvs.width = W;
  cvs.height = H;
  const g = cvs.getContext("2d");
  // Fallback inmediato limpio mientras carga paddock_tent_atlas.jpg
  g.fillStyle = "#eef1f5";
  g.fillRect(0, 0, W, H);
  g.fillStyle = "#232730";
  g.fillRect(0, 0, W, 32);
  g.fillStyle = "#c81e24";
  g.fillRect(340, 0, W - 340, 32);
  g.fillStyle = "#2b3b4c";
  g.fillRect(18, 118, W - 36, 124);
  g.fillStyle = "#333840";
  g.fillRect(0, 242, W, 14);

  const mips = typeof mipCount === "function" ? mipCount(W, H) : 1;
  const tex =
    typeof mkTex === "function"
      ? mkTex(W, H, "rgba8unorm-srgb", TU.RT | TU.TB | TU.CD, { mipLevelCount: mips })
      : G.dev.createTexture({
          size: [W, H, 1],
          format: "rgba8unorm-srgb",
          usage:
            GPUTextureUsage.TEXTURE_BINDING |
            GPUTextureUsage.COPY_DST |
            GPUTextureUsage.RENDER_ATTACHMENT,
        });
  G.dev.queue.copyExternalImageToTexture({ source: cvs }, { texture: tex }, [W, H]);
  if (mips > 1 && typeof genMips === "function") genMips(tex, "rgba8unorm-srgb");
  _paddockTentTex = tex;

  if (!_paddockTentPhotoLoaded && typeof fetch === "function" && typeof createImageBitmap === "function") {
    _paddockTentPhotoLoaded = true;
    const ver =
      typeof window !== "undefined" && window.CACHE_VERSION
        ? "?v=" + encodeURIComponent(window.CACHE_VERSION)
        : "";
    fetch("models/paddock/paddock_tent_atlas.jpg" + ver)
      .then((r) => (r.ok ? r.blob() : null))
      .then((blob) => (blob ? createImageBitmap(blob) : null))
      .then((bmp) => {
        if (!bmp || !_paddockTentTex) return;
        g.drawImage(bmp, 0, 0, W, H);
        if (bmp.close) bmp.close();
        G.dev.queue.copyExternalImageToTexture({ source: cvs }, { texture: _paddockTentTex }, [W, H]);
        if (mips > 1 && typeof genMips === "function") genMips(_paddockTentTex, "rgba8unorm-srgb");
      })
      .catch((e) => {
        globalThis.Logger?.warn("[paddock-textured] No se pudo cargar paddock_tent_atlas.jpg:", e);
      });
  }
  return _paddockTentTex;
}

function buildProceduralTexturedTents(tents, fallbackSet) {
  if (!Array.isArray(tents) || tents.length === 0 || typeof MeshBuilder === "undefined") return;
  const mb = new MeshBuilder(2048);
  mb.mat(0, 195, 8, 0).color(1, 1, 1, 1);

  const addTriUp = (p0, p1, p2, uv0, uv1, uv2, expNx, expNy, expNz) => {
    const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2];
    const vx = p2[0] - p0[0], vy = p2[1] - p0[1], vz = p2[2] - p0[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;
    if (nx * expNx + ny * expNy + nz * expNz >= 0) {
      const i0 = mb.v(p0[0], p0[1], p0[2], nx, ny, nz, uv0[0], uv0[1]);
      const i1 = mb.v(p1[0], p1[1], p1[2], nx, ny, nz, uv1[0], uv1[1]);
      const i2 = mb.v(p2[0], p2[1], p2[2], nx, ny, nz, uv2[0], uv2[1]);
      mb.tri(i0, i1, i2);
    } else {
      const i0 = mb.v(p0[0], p0[1], p0[2], -nx, -ny, -nz, uv0[0], uv0[1]);
      const i1 = mb.v(p1[0], p1[1], p1[2], -nx, -ny, -nz, uv1[0], uv1[1]);
      const i2 = mb.v(p2[0], p2[1], p2[2], -nx, -ny, -nz, uv2[0], uv2[1]);
      mb.tri(i0, i2, i1);
    }
  };
  const addQuadUp = (p0, p1, p2, p3, uv0, uv1, uv2, uv3, expNx, expNy, expNz) => {
    addTriUp(p0, p1, p2, uv0, uv1, uv2, expNx, expNy, expNz);
    addTriUp(p0, p2, p3, uv0, uv2, uv3, expNx, expNy, expNz);
  };

  const uvWall = [[0.004, 0.494], [0.996, 0.494], [0.996, 0.004], [0.004, 0.004]];
  const uvPlinth = [[0.02, 0.495], [0.98, 0.495], [0.98, 0.472], [0.02, 0.472]];
  const uvRoofQ = [[0.01, 0.992], [0.99, 0.992], [0.78, 0.515], [0.22, 0.515]];

  for (const t of tents) {
    const nx = -t.tz, nz = t.tx;
    const pt = (l, y, w) => [t.cx + t.tx * l + nx * w, t.cy + y, t.cz + t.tz * l + nz * w];
    const hL = t.halfL, hW = t.halfW, wH = t.wallH, rH = t.roofH;

    // 1. Zócalo / tarima oscura empotrada hasta -0.9 m (evita que flote en laderas)
    const pB0 = pt(-hL - 0.15, -0.9, -hW - 0.15), pB1 = pt(hL + 0.15, -0.9, -hW - 0.15);
    const pB2 = pt(hL + 0.15, -0.9, hW + 0.15), pB3 = pt(-hL - 0.15, -0.9, hW + 0.15);
    const pT0 = pt(-hL - 0.15, 0.05, -hW - 0.15), pT1 = pt(hL + 0.15, 0.05, -hW - 0.15);
    const pT2 = pt(hL + 0.15, 0.05, hW + 0.15), pT3 = pt(-hL - 0.15, 0.05, hW + 0.15);
    addQuadUp(pB0, pB1, pT1, pT0, uvPlinth[0], uvPlinth[1], uvPlinth[2], uvPlinth[3], -nx, 0, -nz);
    addQuadUp(pB2, pB3, pT3, pT2, uvPlinth[0], uvPlinth[1], uvPlinth[2], uvPlinth[3], nx, 0, nz);
    addQuadUp(pB1, pB2, pT2, pT1, uvPlinth[0], uvPlinth[1], uvPlinth[2], uvPlinth[3], t.tx, 0, t.tz);
    addQuadUp(pB3, pB0, pT0, pT3, uvPlinth[0], uvPlinth[1], uvPlinth[2], uvPlinth[3], -t.tx, 0, -t.tz);

    // 2. 4 fachadas acristaladas de pabellón VIP Hospitality
    const b0 = pt(-hL, 0.0, -hW), b1 = pt(hL, 0.0, -hW), b2 = pt(hL, 0.0, hW), b3 = pt(-hL, 0.0, hW);
    const e0 = pt(-hL, wH, -hW), e1 = pt(hL, wH, -hW), e2 = pt(hL, wH, hW), e3 = pt(-hL, wH, hW);
    addQuadUp(b1, b0, e0, e1, uvWall[0], uvWall[1], uvWall[2], uvWall[3], -nx, 0, -nz);
    addQuadUp(b3, b2, e2, e3, uvWall[0], uvWall[1], uvWall[2], uvWall[3], nx, 0, nz);
    addQuadUp(b2, b1, e1, e2, uvWall[0], uvWall[1], uvWall[2], uvWall[3], t.tx, 0, t.tz);
    addQuadUp(b0, b3, e3, e0, uvWall[0], uvWall[1], uvWall[2], uvWall[3], -t.tx, 0, -t.tz);

    // 3. Cubierta tensada de lona PVC blanca a 4 aguas con cumbrera (cero bloques escalonados)
    const ov = 0.28;
    const r0 = pt(-hL - ov, wH - 0.06, -hW - ov);
    const r1 = pt(hL + ov, wH - 0.06, -hW - ov);
    const r2 = pt(hL + ov, wH - 0.06, hW + ov);
    const r3 = pt(-hL - ov, wH - 0.06, hW + ov);
    const ridgeL = Math.max(0.8, hL - hW * 0.72);
    const pk0 = pt(-ridgeL, wH + rH, 0);
    const pk1 = pt(ridgeL, wH + rH, 0);

    // Dos faldones largos inclinados + dos faldones triangulares en los testeros
    addQuadUp(r1, r0, pk0, pk1, uvRoofQ[0], uvRoofQ[1], uvRoofQ[2], uvRoofQ[3], -nx * 0.5, 0.85, -nz * 0.5);
    addQuadUp(r3, r2, pk1, pk0, uvRoofQ[0], uvRoofQ[1], uvRoofQ[2], uvRoofQ[3], nx * 0.5, 0.85, nz * 0.5);
    addTriUp(r2, r1, pk1, [0.02, 0.99], [0.98, 0.99], [0.50, 0.52], t.tx * 0.5, 0.85, t.tz * 0.5);
    addTriUp(r0, r3, pk0, [0.02, 0.99], [0.98, 0.99], [0.50, 0.52], -t.tx * 0.5, 0.85, -t.tz * 0.5);
  }

  const tex = _getPaddockTentTexture();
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
    meshSet.add(mb.upload(), 0, 7, 1000);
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
  } else if (fallbackSet && mb.ni > 0) {
    fallbackSet.add(mb.upload(), 0, 5, 1000);
  }
}
