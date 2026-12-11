"use strict";
/*
 * engine/procedural-track/camping-roundabout.js
 * Parking de autocaravanas texturizadas (1 caja texturizada por vehículo en 1 draw call)
 * y rotonda de acceso exterior (Rte de Spa) adaptados al relieve real del terreno.
 */

let _caravanAtlasTex = null;
let _caravanAtlasLoading = false;

function _loadCaravanAtlas() {
  if (_caravanAtlasTex || _caravanAtlasLoading) return;
  if (
    typeof fetch !== "function" ||
    typeof document === "undefined" ||
    typeof G === "undefined" ||
    !G ||
    !G.dev
  ) {
    return;
  }
  _caravanAtlasLoading = true;
  const ver =
    typeof window !== "undefined" && window.CACHE_VERSION
      ? "?v=" + encodeURIComponent(window.CACHE_VERSION)
      : "";
  fetch("models/paddock/caravan_side.jpg" + ver)
    .then((r) => (r.ok ? r.blob() : null))
    .then((blob) =>
      blob && typeof createImageBitmap === "function" ? createImageBitmap(blob) : null,
    )
    .then((bmp) => {
      if (!bmp) return;
      const sw = bmp.width,
        sh = bmp.height;
      const tmp = document.createElement("canvas");
      tmp.width = sw;
      tmp.height = sh;
      const tctx = tmp.getContext("2d");
      tctx.drawImage(bmp, 0, 0);
      if (bmp.close) bmp.close();

      // Recortar automáticamente el margen blanco puro alrededor de la autocaravana
      const img = tctx.getImageData(0, 0, sw, sh).data;
      let minX = sw,
        maxX = 0,
        minY = sh,
        maxY = 0;
      for (let y = 0; y < sh; y += 2) {
        const row = y * sw;
        for (let x = 0; x < sw; x += 2) {
          const i = (row + x) * 4;
          if (img[i] < 244 || img[i + 1] < 244 || img[i + 2] < 244) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }
      if (maxX <= minX || maxY <= minY) {
        minX = 0;
        minY = 0;
        maxX = sw - 1;
        maxY = sh - 1;
      }

      const W = 1024,
        H = 512;
      const cv = document.createElement("canvas");
      cv.width = W;
      cv.height = H;
      const g = cv.getContext("2d");

      // Fondo blanco limpio
      g.fillStyle = "#eef0f2";
      g.fillRect(0, 0, W, H);

      // 1. Mitad superior (v: 0..0.52): lateral fotorrealista recortado a sangre
      const sideH = 266;
      g.drawImage(tmp, minX, minY, maxX - minX + 1, maxY - minY + 1, 0, 0, W, sideH);

      // 2. Mitad inferior izquierda (u: 0..0.34, v: 0.52..1.0): Frontal de autocaravana
      const yB = sideH,
        hB = H - sideH;
      const wF = 348;
      g.fillStyle = "#f1f3f5";
      g.fillRect(0, yB, wF, hB);
      // Techo perfilado + parabrisas panorámico
      g.fillStyle = "#182230";
      g.fillRect(26, yB + 42, wF - 52, 84);
      g.fillStyle = "rgba(180,210,240,0.22)";
      g.fillRect(34, yB + 48, wF - 68, 22);
      // Parrilla y faros LED
      g.fillStyle = "#22262c";
      g.fillRect(88, yB + 150, wF - 176, 36);
      g.fillStyle = "#dce6f2";
      g.fillRect(24, yB + 148, 52, 26);
      g.fillRect(wF - 76, yB + 148, 52, 26);
      // Parachoques gris oscuro
      g.fillStyle = "#3a3f47";
      g.fillRect(0, yB + 196, wF, hB - 196);

      // 3. Mitad inferior centro (u: 0.34..0.68, v: 0.52..1.0): Trasera de autocaravana
      const xR = 348,
        wR = 348;
      g.fillStyle = "#eff1f3";
      g.fillRect(xR, yB, wR, hB);
      // Franja azul/gris deportiva
      g.fillStyle = "#2b3b54";
      g.fillRect(xR, yB + 74, wR, 18);
      g.fillStyle = "#4b525c";
      g.fillRect(xR, yB + 92, wR, 12);
      // Ventana trasera tintada
      g.fillStyle = "#1b2430";
      g.fillRect(xR + 74, yB + 32, wR - 148, 52);
      // Portabicis metálico + matrícula
      g.strokeStyle = "#8a929c";
      g.lineWidth = 4;
      g.strokeRect(xR + 76, yB + 114, wR - 152, 62);
      g.fillStyle = "#ffffff";
      g.fillRect(xR + 132, yB + 202, 84, 20);
      // Pilotos traseros rojos + parachoques
      g.fillStyle = "#3a3f47";
      g.fillRect(xR, yB + 192, wR, hB - 192);
      g.fillStyle = "#c81e1e";
      g.fillRect(xR + 16, yB + 168, 42, 42);
      g.fillRect(xR + wR - 58, yB + 168, 42, 42);

      // 4. Mitad inferior derecha (u: 0.68..1.0, v: 0.52..1.0): Techo con claraboyas y placa solar
      const xT = 696,
        wT = W - xT;
      g.fillStyle = "#eaedf0";
      g.fillRect(xT, yB, wT, hB);
      g.fillStyle = "#cfd5dc";
      g.fillRect(xT + 38, yB + 32, 92, 68); // Aire acondicionado
      g.fillStyle = "#1b2c4a";
      g.fillRect(xT + 158, yB + 36, 126, 84); // Placa solar
      g.strokeStyle = "#94a3b8";
      g.lineWidth = 2;
      g.strokeRect(xT + 158, yB + 36, 126, 84);
      g.fillStyle = "#d8dee6";
      g.fillRect(xT + 68, yB + 136, 78, 72); // Claraboya

      const data = g.getImageData(0, 0, W, H).data;
      const mips = typeof mipCount === "function" ? mipCount(W, H) : 1;
      const tex =
        typeof mkTex === "function"
          ? mkTex(W, H, "rgba8unorm-srgb", TU.RT | TU.TB | TU.CD, {
              mipLevelCount: mips,
            })
          : G.dev.createTexture({
              size: [W, H, 1],
              format: "rgba8unorm-srgb",
              usage:
                GPUTextureUsage.TEXTURE_BINDING |
                GPUTextureUsage.COPY_DST |
                GPUTextureUsage.RENDER_ATTACHMENT,
            });
      G.dev.queue.writeTexture(
        { texture: tex },
        data,
        { bytesPerRow: W * 4, rowsPerImage: H },
        [W, H, 1],
      );
      if (mips > 1 && typeof genMips === "function") genMips(tex, "rgba8unorm-srgb");
      _caravanAtlasTex = tex;
    })
    .catch((e) => {
      globalThis.Logger?.warn("[camping] Error cargando caravan_side.jpg:", e);
    });
}

function buildProceduralCampingAndRoundabout(ctx, set) {
  const { trk, sampleTerrain } = ctx;
  if (
    !trk ||
    typeof trackPos !== "function" ||
    typeof MeshBuilder === "undefined" ||
    !set
  ) {
    return;
  }

  _loadCaravanAtlas();

  const pos = new Float64Array(5);
  const mb = new MeshBuilder(1 << 13);
  const mbCaravans = new MeshBuilder(4096);

  const groundY = (x, z, fallbackY) => {
    const hit = typeof sampleTerrain === "function" ? sampleTerrain(x, z) : null;
    return hit && Number.isFinite(hit.y) ? hit.y : fallbackY;
  };

  const addSimpleBox = (cx, by, cz, yaw, len, h, wid, col) => {
    const c = Math.cos(yaw),
      s = Math.sin(yaw);
    const hl = len * 0.5,
      hw = wid * 0.5;
    const pts = [
      [-hl, 0, -hw],
      [hl, 0, -hw],
      [hl, 0, hw],
      [-hl, 0, hw],
      [-hl, h, -hw],
      [hl, h, -hw],
      [hl, h, hw],
      [-hl, h, hw],
    ].map(([lx, ly, lz]) => [cx + lx * c - lz * s, by + ly, cz + lx * s + lz * c]);

    mb.mat(5, 225, 0, 0).color(col[0], col[1], col[2], 1);
    const quad = (a, b, d, e, nx, ny, nz) => {
      const i0 = mb.v(pts[a][0], pts[a][1], pts[a][2], nx, ny, nz, 0, 0);
      const i1 = mb.v(pts[b][0], pts[b][1], pts[b][2], nx, ny, nz, 1, 0);
      const i2 = mb.v(pts[d][0], pts[d][1], pts[d][2], nx, ny, nz, 1, 1);
      const i3 = mb.v(pts[e][0], pts[e][1], pts[e][2], nx, ny, nz, 0, 1);
      mb.tri(i0, i1, i2);
      mb.tri(i0, i2, i3);
    };
    quad(4, 5, 6, 7, 0, 1, 0);
    quad(0, 1, 5, 4, -s, 0, -c);
    quad(2, 3, 7, 6, s, 0, c);
    quad(1, 2, 6, 5, c, 0, s);
    quad(3, 0, 4, 7, -c, 0, -s);
  };

  // Autocaravana 3D esculpida siguiendo el perfil real (caja habitable + parabrisas inclinado + capó + 4 ruedas)
  // Elimina por completo las esquinas blancas de "cubo con pegatina"
  const addTexturedCaravan = (cx, by, cz, yaw, len, h, wid, tint) => {
    const c = Math.cos(yaw),
      s = Math.sin(yaw);
    const hw = wid * 0.5;
    const vSide = 266 / 512;

    // Silueta lateral normalizada [u (0=trasera..1=morro), yFrac (0=suelo..1=techo)]
    const prof = [
      [0.0, 0.13], // 0: trasera baja
      [0.0, 0.94], // 1: techo trasero
      [0.68, 0.94], // 2: techo sobre cabina
      [0.84, 0.66], // 3: parte superior parabrisas
      [0.98, 0.44], // 4: nariz del capó
      [1.0, 0.13], // 5: parachoques delantero bajo
    ];
    const toW = (u, yf, sideSign) => {
      const lx = (u - 0.5) * len;
      const ly = yf * h;
      const lz = sideSign * hw;
      return [cx + lx * c - lz * s, by + ly, cz + lx * s + lz * c];
    };

    mbCaravans.mat(0, 185, 0, 0).color(tint[0], tint[1], tint[2], 1);

    // Laterales izquierdo (-1) y derecho (+1): ambos tienen morro en u=1 (uu = u) y winding verificado contra normal exterior
    for (const sideSign of [-1, 1]) {
      const nx = sideSign * -s,
        nz = sideSign * c;
      const pts3 = prof.map(([u, yf]) => toW(u, yf, sideSign));
      const vs = prof.map(([u, yf], idx) => {
        const p = pts3[idx];
        const vv = (1.0 - yf) * vSide;
        return mbCaravans.v(p[0], p[1], p[2], nx, 0.18, nz, u, vv);
      });
      // Comprobar orientación geométrica del primer triángulo frente a la normal exterior (nx, 0, nz)
      const e1x = pts3[1][0] - pts3[0][0],
        e1y = pts3[1][1] - pts3[0][1],
        e1z = pts3[1][2] - pts3[0][2];
      const e2x = pts3[2][0] - pts3[0][0],
        e2y = pts3[2][1] - pts3[0][1],
        e2z = pts3[2][2] - pts3[0][2];
      const cxN = e1y * e2z - e1z * e2y;
      const czN = e1x * e2y - e1y * e2x;
      const flipW = cxN * nx + czN * nz < 0;
      for (let k = 1; k < vs.length - 1; k++) {
        if (flipW) mbCaravans.tri(vs[0], vs[k + 1], vs[k]);
        else mbCaravans.tri(vs[0], vs[k], vs[k + 1]);
      }
    }

    // Helper para caras de conexión entre lado izquierdo y derecho con winding verificado
    const addSpan = (k0, k1, u0, v0, u1, v1) => {
      const p0L = toW(prof[k0][0], prof[k0][1], -1);
      const p0R = toW(prof[k0][0], prof[k0][1], 1);
      const p1R = toW(prof[k1][0], prof[k1][1], 1);
      const p1L = toW(prof[k1][0], prof[k1][1], -1);
      const du = prof[k1][0] - prof[k0][0];
      const dy = prof[k1][1] - prof[k0][1];
      const nl = Math.hypot(du, dy) || 1;
      const nlx = -dy / nl,
        nly = du / nl;
      const nx = nlx * c,
        ny = nly,
        nz = nlx * s;
      const e1x = p0R[0] - p0L[0], e1y = p0R[1] - p0L[1], e1z = p0R[2] - p0L[2];
      const e2x = p1R[0] - p0L[0], e2y = p1R[1] - p0L[1], e2z = p1R[2] - p0L[2];
      const dotN =
        (e1y * e2z - e1z * e2y) * nx +
        (e1z * e2x - e1x * e2z) * ny +
        (e1x * e2y - e1y * e2x) * nz;
      const i0 = mbCaravans.v(p0L[0], p0L[1], p0L[2], nx, ny, nz, u0, v1);
      const i1 = mbCaravans.v(p0R[0], p0R[1], p0R[2], nx, ny, nz, u1, v1);
      const i2 = mbCaravans.v(p1R[0], p1R[1], p1R[2], nx, ny, nz, u1, v0);
      const i3 = mbCaravans.v(p1L[0], p1L[1], p1L[2], nx, ny, nz, u0, v0);
      if (dotN >= 0) {
        mbCaravans.tri(i0, i1, i2);
        mbCaravans.tri(i0, i2, i3);
      } else {
        mbCaravans.tri(i0, i2, i1);
        mbCaravans.tri(i0, i3, i2);
      }
    };
    // Trasera (0 -> 1)
    addSpan(0, 1, 0.342, vSide, 0.678, 1.0);
    // Techo plano (1 -> 2)
    addSpan(1, 2, 0.682, vSide, 1.0, 1.0);
    // Parabrisas inclinado (2 -> 3)
    addSpan(2, 3, 0.04, vSide + 0.06, 0.30, vSide + 0.25);
    // Capó inclinado (3 -> 4)
    addSpan(3, 4, 0.70, vSide + 0.02, 0.78, vSide + 0.12);
    // Frente parrilla y faros (4 -> 5)
    addSpan(4, 5, 0.0, vSide + 0.26, 0.338, 1.0);

    // 4 ruedas 3D oscuras reales bajo los pasos de rueda (delante u=0.83, detrás u=0.31)
    for (const uW of [0.31, 0.83]) {
      const lx = (uW - 0.5) * len;
      for (const sideSign of [-1, 1]) {
        const lz = sideSign * (hw - 0.12);
        const wx = cx + lx * c - lz * s;
        const wz = cz + lx * s + lz * c;
        addSimpleBox(wx, by, wz, yaw, 0.68, 0.68, 0.26, [0.11, 0.12, 0.13]);
      }
    }
  };

  // 1. Parking de autocaravanas texturizadas
  const cp = trk.caravanPark;
  if (cp && Number.isFinite(cp.s0) && Number.isFinite(cp.s1)) {
    const side = cp.side < 0 ? -1 : 1;
    const d0 = Math.abs(cp.d0 || 25);
    const rows = Math.max(1, cp.rows || 2);
    const countPerRow = Math.max(2, cp.countPerRow || 8);
    const span = cp.s1 - cp.s0;
    const tints = [
      [1.0, 1.0, 1.0],
      [0.96, 0.95, 0.91],
      [0.93, 0.96, 1.0],
      [0.98, 0.94, 0.92],
    ];

    // Explanada de tierra/grava discreta del parking de autocaravanas
    const padSegs = 20;
    const dInner = side * (d0 - 3);
    const dOuter = side * (d0 + rows * 10.5 + 3);
    mb.mat(5, 240, 0, 0).color(0.28, 0.27, 0.24, 1);
    const pVerts = [];
    for (let i = 0; i <= padSegs; i++) {
      const sCur = cp.s0 - 12 + (i / padSegs) * (span + 24);
      trackPos(sCur, dInner, pos);
      const yA = groundY(pos[0], pos[2], pos[1]) + 0.08;
      const vA = mb.v(pos[0], yA, pos[2], 0, 1, 0, i, 0);
      trackPos(sCur, dOuter, pos);
      const yB = groundY(pos[0], pos[2], pos[1]) + 0.08;
      const vB = mb.v(pos[0], yB, pos[2], 0, 1, 0, i, 1);
      pVerts.push([vA, vB]);
    }
    for (let i = 0; i < padSegs; i++) {
      mb.tri(pVerts[i][0], pVerts[i][1], pVerts[i + 1][1]);
      mb.tri(pVerts[i][0], pVerts[i + 1][1], pVerts[i + 1][0]);
    }

    for (let r = 0; r < rows; r++) {
      const dRow = side * (d0 + 2 + r * 10.5);
      for (let c = 0; c < countPerRow; c++) {
        const sCar = cp.s0 + ((c + 0.5) / countPerRow) * span;
        const minSafeD = typeof ctx.railDistanceAt === "function" ? ctx.railDistanceAt(sCar, side) + 8.0 : 24;
        const dAbs = Math.max(Math.abs(dRow), minSafeD + r * 10.5);
        trackPos(sCar, side * dAbs, pos);
        const y0 = groundY(pos[0], pos[2], pos[1]) + 0.08;
        const trackYaw = Math.atan2(pos[4], pos[3]);
        const flipDir = (c + r) % 2 === 1 ? Math.PI : 0;
        const yaw = trackYaw + flipDir + ((c + r) % 3 === 0 ? 0.05 : -0.04);
        const len = 6.6 + ((c * 7 + r * 3) % 3) * 0.55;
        const wid = 2.38;
        const h = 2.85 + ((c + r) % 2) * 0.18;
        const tint = tints[(c + r * 2) % tints.length];
        addTexturedCaravan(pos[0], y0, pos[2], yaw, len, h, wid, tint);
      }
    }

    // Tiendas de campaña 3D de colores (Camping Les Combes / Green Parking)
    const tentCount = cp.tents || 0;
    if (tentCount > 0) {
      const tentCols = [
        [0.16, 0.46, 0.24], // verde bosque
        [0.14, 0.36, 0.68], // azul camping
        [0.84, 0.42, 0.12], // naranja
        [0.74, 0.16, 0.16], // rojo
        [0.86, 0.72, 0.14], // amarillo
        [0.78, 0.74, 0.62], // arena
      ];
      const addCampingTent = (cx, by, cz, yaw, len, h, wid, col) => {
        const ct = Math.cos(yaw),
          st = Math.sin(yaw);
        const hl = len * 0.5,
          hw = wid * 0.5;
        const toW = (lx, ly, lz) => [cx + lx * ct - lz * st, by + ly, cz + lx * st + lz * ct];
        const b0 = toW(-hl, 0, -hw);
        const b1 = toW(hl, 0, -hw);
        const b2 = toW(hl, 0, hw);
        const b3 = toW(-hl, 0, hw);
        const r0 = toW(-hl * 0.85, h, 0);
        const r1 = toW(hl * 0.85, h, 0);
        mb.mat(5, 228, 0, 0).color(col[0], col[1], col[2], 1);
        const q = (p0, p1, p2, p3, nx, ny, nz) => {
          const i0 = mb.v(p0[0], p0[1], p0[2], nx, ny, nz, 0, 0);
          const i1 = mb.v(p1[0], p1[1], p1[2], nx, ny, nz, 1, 0);
          const i2 = mb.v(p2[0], p2[1], p2[2], nx, ny, nz, 1, 1);
          const i3 = mb.v(p3[0], p3[1], p3[2], nx, ny, nz, 0, 1);
          mb.tri(i0, i1, i2);
          mb.tri(i0, i2, i3);
        };
        const t3 = (p0, p1, p2, nx, ny, nz) => {
          const i0 = mb.v(p0[0], p0[1], p0[2], nx, ny, nz, 0, 0);
          const i1 = mb.v(p1[0], p1[1], p1[2], nx, ny, nz, 1, 0);
          const i2 = mb.v(p2[0], p2[1], p2[2], nx, ny, nz, 0.5, 1);
          mb.tri(i0, i1, i2);
        };
        // Faldones laterales inclinados (A-frame) + hastiales delantero y trasero
        q(b0, b1, r1, r0, -st * 0.6, 0.8, -ct * 0.6);
        q(b2, b3, r0, r1, st * 0.6, 0.8, ct * 0.6);
        t3(b1, b2, r1, ct, 0.25, st);
        t3(b3, b0, r0, -ct, 0.25, -st);
      };
      const tRows = 3;
      const perRow = Math.max(1, Math.ceil(tentCount / tRows));
      for (let t = 0; t < tentCount; t++) {
        const tr = Math.floor(t / perRow);
        const tc = t % perRow;
        const jitterS = ((t * 37) % 11) - 5;
        const jitterD = ((t * 53) % 7) - 3;
        const sT = cp.s0 + 10 + ((tc + 0.5) / perRow) * (span - 20) + jitterS;
        const minSafeT = typeof ctx.railDistanceAt === "function" ? ctx.railDistanceAt(sT, side) + 12.0 : 30;
        const dT = side * Math.max(minSafeT + rows * 10.5 + tr * 8.5, d0 + rows * 10.5 + 6 + tr * 8.5 + jitterD * 0.6);
        trackPos(sT, dT, pos);
        const yT = groundY(pos[0], pos[2], pos[1]) + 0.06;
        const yawT = Math.atan2(pos[4], pos[3]) + ((t * 17) % 7) * 0.42;
        const tLen = 3.0 + (t % 3) * 0.45;
        const tWid = 2.2 + ((t + 1) % 3) * 0.35;
        const tH = 1.65 + (t % 2) * 0.35;
        addCampingTent(pos[0], yT, pos[2], yawT, tLen, tH, tWid, tentCols[t % tentCols.length]);
      }
    }
  }

  // 2. Escapatoria de Les Combes en coordenadas reales de mundo:
  // Trazado bueno = chicane a la derecha; trazado malo = recta + curva a la derecha asfaltada
  // con la isleta/rotonda central (norte verde menta FIA + sur césped natural + piano rojo/amarillo)
  // y guardarraíl Armco exterior cerrando el perímetro de la escapatoria.
  const useBypassTex = typeof addTexturedProceduralBatch === "function";
  const mbBypassAsphalt = useBypassTex ? new MeshBuilder(2048) : mb;
  if (Array.isArray(trk.escapeIslands)) {
    const addUpTri = (targetMb, a, b, c, ua, va, ub, vb, uc, vc) => {
      const crossY = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
      if (crossY >= 0) {
        const i0 = targetMb.v(a[0], a[1], a[2], 0, 1, 0, ua, va);
        const i1 = targetMb.v(b[0], b[1], b[2], 0, 1, 0, ub, vb);
        const i2 = targetMb.v(c[0], c[1], c[2], 0, 1, 0, uc, vc);
        targetMb.tri(i0, i1, i2);
      } else {
        const i0 = targetMb.v(a[0], a[1], a[2], 0, 1, 0, ua, va);
        const i1 = targetMb.v(c[0], c[1], c[2], 0, 1, 0, uc, vc);
        const i2 = targetMb.v(b[0], b[1], b[2], 0, 1, 0, ub, vb);
        targetMb.tri(i0, i1, i2);
      }
    };
    const addUpQuad = (targetMb, a, b, c, d, uvScale = 0) => {
      const ua = uvScale ? a[0] / uvScale : 0, va = uvScale ? a[2] / uvScale : 0;
      const ub = uvScale ? b[0] / uvScale : 1, vb = uvScale ? b[2] / uvScale : 0;
      const uc = uvScale ? c[0] / uvScale : 1, vc = uvScale ? c[2] / uvScale : 1;
      const ud = uvScale ? d[0] / uvScale : 0, vd = uvScale ? d[2] / uvScale : 1;
      addUpTri(targetMb, a, b, c, ua, va, ub, vb, uc, vc);
      addUpTri(targetMb, a, c, d, ua, va, uc, vc, ud, vd);
    };
    const catmull = (pts, stepsPerSeg) => {
      const out = [];
      const nP = pts.length;
      for (let i = 0; i < nP - 1; i++) {
        const p0 = pts[Math.max(0, i - 1)];
        const p1 = pts[i];
        const p2 = pts[i + 1];
        const p3 = pts[Math.min(nP - 1, i + 2)];
        const steps = i === nP - 2 ? stepsPerSeg : stepsPerSeg;
        for (let k = 0; k < steps; k++) {
          const t = k / steps;
          const t2 = t * t, t3 = t2 * t;
          const x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
          const z = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
          out.push([x, z]);
        }
      }
      out.push([pts[nP - 1][0], pts[nP - 1][1]]);
      return out;
    };

    for (const isl of trk.escapeIslands) {
      if (!isl || !Array.isArray(isl.escapeWaypoints) || isl.escapeWaypoints.length < 3) continue;
      const side = isl.side < 0 ? -1 : 1;
      const sEntry = isl.sEntry ?? 3015;
      const sExit = isl.sExit ?? 3320;
      const roadW = isl.roadWidth ?? 11.0;
      const halfRW = roadW * 0.5;
      const splitZ = isl.islandSplitZ ?? 822;
      const hw = trk.hw || 6.0;

      trackPos(sEntry, 0, pos);
      const yEntry = pos[1];
      trackPos(sExit, 0, pos);
      const yExit = pos[1];
      const yAt = (x, z) => {
        if (typeof hfAt === "function") {
          const hy = hfAt(x, z);
          if (Number.isFinite(hy)) return hy;
        }
        return (yEntry + yExit) * 0.5;
      };

      // 2a. Curva suave del carril de escapatoria (recta + curva a la derecha)
      const ePts2D = catmull(isl.escapeWaypoints, 7);
      const eN = ePts2D.length;
      const eNorms = [];
      for (let i = 0; i < eN; i++) {
        const pPrev = ePts2D[Math.max(0, i - 1)];
        const pNext = ePts2D[Math.min(eN - 1, i + 1)];
        const dx = pNext[0] - pPrev[0];
        const dz = pNext[1] - pPrev[1];
        const len = Math.hypot(dx, dz) || 1;
        // Normal hacia la izquierda (exterior del carril de escapatoria)
        eNorms.push([dz / len, -dx / len]);
      }

      // Helper de barra Armco galvanizada brillante (misma iluminación y normales exteriores que road.js)
      // Nota: (nxA, nzA) apunta hacia la IZQUIERDA (+exterior), así que la cara interior (hacia pista) tiene normal (-nx, -nz)
      const addArmcoSpan = (xA, yA, zA, nxA, nzA, xB, yB, zB, nxB, nzB, withPost) => {
        const addBar = (y0, y1, ht, col) => {
          mb.mat(5).color(col[0], col[1], col[2]);
          const aInX = xA - nxA * ht, aInZ = zA - nzA * ht;
          const aOutX = xA + nxA * ht, aOutZ = zA + nzA * ht;
          const bInX = xB - nxB * ht, bInZ = zB - nzB * ht;
          const bOutX = xB + nxB * ht, bOutZ = zB + nzB * ht;
          // Tapa superior (+Y)
          mb.quad(aOutX, yA + y1, aOutZ, aInX, yA + y1, aInZ, bInX, yB + y1, bInZ, bOutX, yB + y1, bOutZ);
          // Cara interior mirando hacia la pista (-nx, -nz)
          mb.quad(aInX, yA + y0, aInZ, bInX, yB + y0, bInZ, bInX, yB + y1, bInZ, aInX, yA + y1, aInZ);
          // Cara exterior mirando hacia el bosque (+nx, +nz)
          mb.quad(aOutX, yA + y0, aOutZ, aOutX, yA + y1, aOutZ, bOutX, yB + y1, bOutZ, bOutX, yB + y0, bOutZ);
        };
        addBar(0.40, 0.58, 0.06, [0.72, 0.75, 0.79]);
        addBar(0.66, 0.84, 0.06, [0.76, 0.79, 0.83]);
        if (withPost) {
          mb.mat(5).color(0.30, 0.32, 0.35);
          mb.cyl(xA, yA, zA, 0.055, yA + 0.90, 0.055, 6, true, true);
        }
      };

      // Conectores Armco solapados con el guardarraíl de road.js en entrada (sEntry - 18) y salida (sExit + 18)
      if (typeof ctx.railDistanceAt === "function") {
        const sIn = sEntry - 18;
        trackPos(sIn, side * ctx.railDistanceAt(sIn, side), pos);
        const kX = pos[0], kY = pos[1], kZ = pos[2];
        const knX = side < 0 ? pos[4] : -pos[4], knZ = side < 0 ? -pos[3] : pos[3];
        const e0X = ePts2D[0][0] + eNorms[0][0] * (halfRW + 2.2);
        const e0Z = ePts2D[0][1] + eNorms[0][1] * (halfRW + 2.2);
        addArmcoSpan(kX, kY, kZ, knX, knZ, e0X, yAt(e0X, e0Z), e0Z, eNorms[0][0], eNorms[0][1], true);

        const sOut = sExit + 18;
        trackPos(sOut, side * ctx.railDistanceAt(sOut, side), pos);
        const oX = pos[0], oY = pos[1], oZ = pos[2];
        const onX = side < 0 ? pos[4] : -pos[4], onZ = side < 0 ? -pos[3] : pos[3];
        const eLX = ePts2D[eN - 1][0] + eNorms[eN - 1][0] * (halfRW + 2.2);
        const eLZ = ePts2D[eN - 1][1] + eNorms[eN - 1][1] * (halfRW + 2.2);
        addArmcoSpan(eLX, yAt(eLX, eLZ), eLZ, eNorms[eN - 1][0], eNorms[eN - 1][1], oX, oY, oZ, onX, onZ, true);
      }

      // Cinta asfaltada del carril de escapatoria + línea blanca exterior + arcén verde + guardarraíl Armco
      mbBypassAsphalt.mat(useBypassTex ? 1 : 5, 244, 0, 0).color(0.185, 0.192, 0.200, 1);
      for (let i = 0; i < eN - 1; i++) {
        const [ax, az] = ePts2D[i], [bx, bz] = ePts2D[i + 1];
        const [anx, anz] = eNorms[i], [bnx, bnz] = eNorms[i + 1];
        const aIn = [ax - anx * (halfRW + 2.5), yAt(ax - anx * (halfRW + 2.5), az - anz * (halfRW + 2.5)) + 0.030, az - anz * (halfRW + 2.5)];
        const bIn = [bx - bnx * (halfRW + 2.5), yAt(bx - bnx * (halfRW + 2.5), bz - bnz * (halfRW + 2.5)) + 0.030, bz - bnz * (halfRW + 2.5)];
        const aOut = [ax + anx * halfRW, yAt(ax + anx * halfRW, az + anz * halfRW) + 0.030, az + anz * halfRW];
        const bOut = [bx + bnx * halfRW, yAt(bx + bnx * halfRW, bz + bnz * halfRW) + 0.030, bz + bnz * halfRW];
        addUpQuad(mbBypassAsphalt, aIn, bIn, bOut, aOut, 4.2);

        // Línea blanca exterior del carril de escapatoria
        mb.mat(5, 230, 0, 0).color(0.88, 0.88, 0.84, 1);
        const aW0 = [ax + anx * (halfRW - 0.28), aOut[1] + 0.015, az + anz * (halfRW - 0.28)];
        const bW0 = [bx + bnx * (halfRW - 0.28), bOut[1] + 0.015, bz + bnz * (halfRW - 0.28)];
        const aW1 = [ax + anx * halfRW, aOut[1] + 0.015, az + anz * halfRW];
        const bW1 = [bx + bnx * halfRW, bOut[1] + 0.015, bz + bnz * halfRW];
        addUpQuad(mb, aW0, bW0, bW1, aW1, 0);

        // Franja de césped exterior hasta el guardarraíl Armco (+4.5 m)
        mb.mat(5, 235, 0, 0).color(0.14, 0.25, 0.08, 1);
        const aG1 = [ax + anx * (halfRW + 5.0), yAt(ax + anx * (halfRW + 5.0), az + anz * (halfRW + 5.0)) - 0.02, az + anz * (halfRW + 5.0)];
        const bG1 = [bx + bnx * (halfRW + 5.0), yAt(bx + bnx * (halfRW + 5.0), bz + bnz * (halfRW + 5.0)) - 0.02, bz + bnz * (halfRW + 5.0)];
        addUpQuad(mb, aOut, bOut, bG1, aG1, 0);

        // Guardarraíl Armco exterior continuo (acero galvanizado brillante igual que road.js) + valla FIA detrás
        if (i >= 0 && i <= eN - 2) {
          const rxA = ax + anx * (halfRW + 2.2), rzA = az + anz * (halfRW + 2.2), ryA = yAt(rxA, rzA);
          const rxB = bx + bnx * (halfRW + 2.2), rzB = bz + bnz * (halfRW + 2.2), ryB = yAt(rxB, rzB);
          addArmcoSpan(rxA, ryA, rzA, anx, anz, rxB, ryB, rzB, bnx, bnz, i % 2 === 0);
          // Valla FIA (postes metálicos + cables tensores) justo detrás del guardarraíl exterior
          const fxA = ax + anx * (halfRW + 3.4), fzA = az + anz * (halfRW + 3.4), fyA = yAt(fxA, fzA);
          const fxB = bx + bnx * (halfRW + 3.4), fzB = bz + bnz * (halfRW + 3.4), fyB = yAt(fxB, fzB);
          if (i % 2 === 0) {
            mb.mat(5).color(0.56, 0.59, 0.63, 1);
            mb.cyl(fxA, fyA, fzA, 0.055, fyA + 3.6, 0.055, 5, true, true);
          }
          for (const hWire of [1.4, 2.3, 3.2]) {
            mb.mat(5).color(0.58, 0.61, 0.65, 1);
            mb.quad(fxA, fyA + hWire, fzA, fxA, fyA + hWire + 0.04, fzA, fxB, fyB + hWire + 0.04, fzB, fxB, fyB + hWire, fzB);
          }
        }
      }

      // 2b. Isleta / rotonda central construida por franjas transversales limpias entre la chicane (derecha)
      // y el carril de escapatoria (izquierda), empezando DESPUÉS de la bifurcación y acabando ANTES de la salida.
      // Cero auto-intersecciones y cortes limpios (verde menta FIA -> banda asfalto gris -> césped natural).
      const K = 24;
      const sChic0 = sEntry + 58; // s ≈ 3076 (ya separada de la escapatoria)
      const sChic1 = sExit - 30;  // s ≈ 3290 (antes de reincorporarse)
      const eIdxStart = Math.min(eN - 6, 10);
      const eIdxEnd = Math.max(eIdxStart + 4, eN - 10);

      const rightEdge = []; // lado chicane (exterior del piano)
      const leftEdge = [];  // lado escapatoria (exterior del piano)
      const rightIn = [];   // lado chicane (interior del piano)
      const leftIn = [];    // lado escapatoria (interior del piano)
      const curbW = 1.45;

      for (let k = 0; k <= K; k++) {
        const f = k / K;
        const sCur = sChic0 + f * (sChic1 - sChic0);
        trackPos(sCur, side * (hw + 3.2), pos);
        const rx = pos[0], rz = pos[2];

        const ef = eIdxStart + f * (eIdxEnd - eIdxStart);
        const ei0 = Math.floor(ef);
        const ei1 = Math.min(eN - 1, ei0 + 1);
        const et = ef - ei0;
        const ex = ePts2D[ei0][0] * (1 - et) + ePts2D[ei1][0] * et;
        const ez = ePts2D[ei0][1] * (1 - et) + ePts2D[ei1][1] * et;
        const enx = eNorms[ei0][0] * (1 - et) + eNorms[ei1][0] * et;
        const enz = eNorms[ei0][1] * (1 - et) + eNorms[ei1][1] * et;
        const lx = ex - enx * (halfRW + 1.2);
        const lz = ez - enz * (halfRW + 1.2);

        // Redondear ligeramente las puntas norte (f=0) y sur (f=1) para forma de lágrima/rotonda
        const endPinch = k === 0 || k === K ? 0.36 : k === 1 || k === K - 1 ? 0.12 : 0.0;
        const mx = (rx + lx) * 0.5, mz = (rz + lz) * 0.5;
        const rpx = rx + (mx - rx) * endPinch, rpz = rz + (mz - rz) * endPinch;
        const lpx = lx + (mx - lx) * endPinch, lpz = lz + (mz - lz) * endPinch;

        rightEdge.push([rpx, yAt(rpx, rpz) + 0.055, rpz]);
        leftEdge.push([lpx, yAt(lpx, lpz) + 0.055, lpz]);

        const spanX = lpx - rpx, spanZ = lpz - rpz;
        const spanD = Math.hypot(spanX, spanZ) || 1;
        const inset = Math.min(curbW, spanD * 0.35);
        const rix = rpx + (spanX / spanD) * inset, riz = rpz + (spanZ / spanD) * inset;
        const lix = lpx - (spanX / spanD) * inset, liz = lpz - (spanZ / spanD) * inset;
        rightIn.push([rix, yAt(rix, riz) + 0.072, riz]);
        leftIn.push([lix, yAt(lix, liz) + 0.072, liz]);
      }

      // Base asfaltada continua entre la chicane y el carril de escapatoria (sin huecos ni triángulos verdes)
      mbBypassAsphalt.mat(useBypassTex ? 1 : 5, 244, 0, 0).color(0.185, 0.192, 0.200, 1);
      for (let k = 0; k < K; k++) {
        const a0 = [rightEdge[k][0], rightEdge[k][1] - 0.025, rightEdge[k][2]];
        const b0 = [rightEdge[k + 1][0], rightEdge[k + 1][1] - 0.025, rightEdge[k + 1][2]];
        const b1 = [leftEdge[k + 1][0], leftEdge[k + 1][1] - 0.025, leftEdge[k + 1][2]];
        const a1 = [leftEdge[k][0], leftEdge[k][1] - 0.025, leftEdge[k][2]];
        addUpQuad(mbBypassAsphalt, a0, b0, b1, a1, 4.2);
      }
      // Relleno asfaltado limpio en la boca de entrada (bifurcación) y en la boca de salida (reincorporación)
      const addMouthFill = (sA, sB, eA, eB, steps) => {
        for (let m = 0; m < steps; m++) {
          const f0 = m / steps, f1 = (m + 1) / steps;
          trackPos(sA + f0 * (sB - sA), side * (hw + 0.6), pos);
          const t0 = [pos[0], yAt(pos[0], pos[2]) + 0.026, pos[2]];
          trackPos(sA + f1 * (sB - sA), side * (hw + 0.6), pos);
          const t1 = [pos[0], yAt(pos[0], pos[2]) + 0.026, pos[2]];
          const sampleE = (ef) => {
            const i0 = Math.min(eN - 1, Math.max(0, Math.floor(ef)));
            const i1 = Math.min(eN - 1, i0 + 1);
            const t = ef - i0;
            const ex = ePts2D[i0][0] * (1 - t) + ePts2D[i1][0] * t;
            const ez = ePts2D[i0][1] * (1 - t) + ePts2D[i1][1] * t;
            return [ex, yAt(ex, ez) + 0.026, ez];
          };
          const p0 = sampleE(eA + f0 * (eB - eA));
          const p1 = sampleE(eA + f1 * (eB - eA));
          addUpQuad(mbBypassAsphalt, t0, t1, p1, p0, 4.2);
        }
      };
      addMouthFill(sEntry, sChic0 + 8, 0, eIdxStart + 1, 6);
      addMouthFill(sChic1 - 8, sExit + 6, eIdxEnd - 1, eN - 1, 6);
      // Cierre exacto de las esquinas de asfalto entre las puntas retraídas de la rotonda y el carril de pista
      for (const kIdx of [0, 1, K - 1, K]) {
        const sNear = sChic0 + (kIdx / K) * (sChic1 - sChic0);
        const sNext = sChic0 + (Math.min(K, kIdx + 1) / K) * (sChic1 - sChic0);
        if (kIdx < K) {
          trackPos(sNear, side * (hw + 0.6), pos);
          const tr0 = [pos[0], yAt(pos[0], pos[2]) + 0.026, pos[2]];
          trackPos(sNext, side * (hw + 0.6), pos);
          const tr1 = [pos[0], yAt(pos[0], pos[2]) + 0.026, pos[2]];
          const re0 = [rightEdge[kIdx][0], rightEdge[kIdx][1] - 0.028, rightEdge[kIdx][2]];
          const re1 = [rightEdge[kIdx + 1][0], rightEdge[kIdx + 1][1] - 0.028, rightEdge[kIdx + 1][2]];
          addUpQuad(mbBypassAsphalt, tr0, tr1, re1, re0, 4.2);
        }
      }
      // Triángulo exacto de cierre tras la punta sur y norte del piano de la rotonda
      trackPos(sExit, side * (hw + 0.6), pos);
      const pExitTrk = [pos[0], yAt(pos[0], pos[2]) + 0.026, pos[2]];
      addUpQuad(
        mbBypassAsphalt,
        [rightEdge[K - 1][0], rightEdge[K - 1][1] - 0.028, rightEdge[K - 1][2]],
        [rightEdge[K][0], rightEdge[K][1] - 0.028, rightEdge[K][2]],
        [leftEdge[K][0], leftEdge[K][1] - 0.028, leftEdge[K][2]],
        pExitTrk,
        4.2,
      );
      trackPos(sEntry, side * (hw + 0.6), pos);
      const pEntTrk = [pos[0], yAt(pos[0], pos[2]) + 0.026, pos[2]];
      addUpQuad(
        mbBypassAsphalt,
        pEntTrk,
        [rightEdge[0][0], rightEdge[0][1] - 0.028, rightEdge[0][2]],
        [leftEdge[0][0], leftEdge[0][1] - 0.028, leftEdge[0][2]],
        [leftEdge[1][0], leftEdge[1][1] - 0.028, leftEdge[1][2]],
        4.2,
      );

      // Superficie interior de la rotonda en 3 franjas limpias (como en satélite y Street View):
      // Norte (0..42%): verde menta FIA | Centro (42..54%): banda gris de asfalto | Sur (54..100%): césped natural
      for (let k = 0; k < K; k++) {
        const fMid = (k + 0.5) / K;
        if (fMid < 0.42) {
          mb.mat(5, 226, 0, 0).color(0.20, 0.74, 0.46, 1);
        } else if (fMid < 0.54) {
          mb.mat(5, 238, 0, 0).color(0.26, 0.27, 0.28, 1);
        } else {
          mb.mat(5, 236, 0, 0).color(0.14, 0.34, 0.12, 1);
        }
        addUpQuad(mb, rightIn[k], rightIn[k + 1], leftIn[k + 1], leftIn[k], 0);
      }

      // Piano belga rojo/amarillo alterno bordeando ambos lados + puntas norte y sur (cero cruces)
      for (let k = 0; k < K; k++) {
        const isRed = k % 2 === 0;
        mb.mat(5, 220, 0, 0).color(
          isRed ? 0.84 : 0.94,
          isRed ? 0.14 : 0.78,
          isRed ? 0.12 : 0.12,
          1,
        );
        // Lado derecho (junto a la chicane)
        addUpQuad(mb, rightEdge[k], rightEdge[k + 1], rightIn[k + 1], rightIn[k], 0);
        // Lado izquierdo (junto al carril de escapatoria)
        addUpQuad(mb, leftIn[k], leftIn[k + 1], leftEdge[k + 1], leftEdge[k], 0);
      }
      // Puntas norte y sur del piano
      mb.mat(5, 220, 0, 0).color(0.84, 0.14, 0.12, 1);
      addUpQuad(mb, rightEdge[0], leftEdge[0], leftIn[0], rightIn[0], 0);
      mb.mat(5, 220, 0, 0).color(0.94, 0.78, 0.12, 1);
      addUpQuad(mb, rightIn[K], leftIn[K], leftEdge[K], rightEdge[K], 0);

      // Bolardos FIA naranja/blanco en la bifurcación de entrada (separando trazado bueno vs escapatoria)
      for (const bIdx of [0, 1, 2]) {
        const sBol = sEntry + 28 + bIdx * 10;
        trackPos(sBol, side * (hw + 2.6), pos);
        const yawB = Math.atan2(pos[4], pos[3]);
        addSimpleBox(pos[0], yAt(pos[0], pos[2]) + 0.04, pos[2], yawB, 0.24, 0.78, 0.24, [0.95, 0.32, 0.06]);
        addSimpleBox(pos[0], yAt(pos[0], pos[2]) + 0.52, pos[2], yawB, 0.26, 0.18, 0.26, [0.96, 0.96, 0.96]);
      }

      // Paneles FIA rojo/blanco en la curva a la derecha del carril de escapatoria
      for (const frac of [0.56, 0.68]) {
        const k = Math.min(eN - 2, Math.max(1, Math.round(eN * frac)));
        const [ex, ez] = ePts2D[k];
        const [enx, enz] = eNorms[k];
        const px = ex + enx * (halfRW + 1.2);
        const pz = ez + enz * (halfRW + 1.2);
        const py = yAt(px, pz);
        const yawP = Math.atan2(ePts2D[k + 1][1] - ePts2D[k - 1][1], ePts2D[k + 1][0] - ePts2D[k - 1][0]) + Math.PI * 0.5;
        addSimpleBox(px, py + 0.04, pz, yawP, 0.25, 1.35, 2.4, [0.94, 0.95, 0.96]);
        addSimpleBox(px, py + 0.48, pz, yawP, 0.28, 0.42, 2.0, [0.88, 0.14, 0.12]);
      }
    }
  }

  if (useBypassTex && mbBypassAsphalt.ni > 0) {
    addTexturedProceduralBatch(mbBypassAsphalt, "asphalt", 7, 1e9, set);
  }

  if (mb.ni > 0) set.add(mb.upload(), 0, 5);

  // Subir las 16 autocaravanas texturizadas en 1 solo draw call (mat_ac_track con bindGroup 3 en todos los pases)
  if (
    mbCaravans.ni > 0 &&
    typeof R !== "undefined" &&
    R &&
    typeof MeshSet !== "undefined" &&
    typeof mkFamily !== "undefined" &&
    typeof WGSL !== "undefined" &&
    WGSL["mat_ac_track"]
  ) {
    const fam =
      R.families.ac_track_opaque ||
      mkFamily("ac_track_opaque", { src: "mat_ac_track", cull: "none" });
    const carSet = new MeshSet(fam);
    carSet.add(mbCaravans.upload(), 0, 5, 900);
    let bg3 = null;
    R.drawables.push({
      draw(pass, ctxPass) {
        if (!fam.bgl3 || !_caravanAtlasTex) return;
        if (!bg3) {
          bg3 = G.dev.createBindGroup({
            layout: fam.bgl3,
            entries: [{ binding: 0, resource: _caravanAtlasTex.createView() }],
          });
        }
        pass.setBindGroup(3, bg3);
        carSet.draw(pass, ctxPass);
      },
    });
  }
}
