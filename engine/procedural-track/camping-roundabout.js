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
  const mb = new MeshBuilder(1 << 12);
  const mbCaravans = new MeshBuilder(2048);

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

    // Explanada de grava/asfalto del parking
    const padSegs = 20;
    const dInner = side * (d0 - 5);
    const dOuter = side * (d0 + rows * 11 + 5);
    mb.mat(5, 238, 0, 0).color(0.32, 0.31, 0.29, 1);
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
        trackPos(sCar, dRow, pos);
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
  }

  // 2. Escapatoria asfaltada de Les Combes: islote en 2 zonas (norte verde FIA + sur césped natural),
  // piano rojo/amarillo, carril exterior asfaltado de reincorporación y bolardos FIA para distinguir pista vs escapatoria
  if (Array.isArray(trk.escapeIslands)) {
    for (const isl of trk.escapeIslands) {
      if (!isl || !Number.isFinite(isl.s0) || !Number.isFinite(isl.s1)) continue;
      const side = isl.side < 0 ? -1 : 1;
      const sMid = (isl.s0 + isl.s1) * 0.5;
      const halfL = isl.halfL || (isl.s1 - isl.s0) * 0.42;
      const dMid = Math.abs(isl.dCenter || 14.5);
      const halfW = isl.halfW || 4.8;
      const segs = 40;
      const curbW = 1.1;

      trackPos(sMid, side * dMid, pos);
      const cPos = [pos[0], pos[1] + 0.085, pos[2]];

      const inPts = [];
      const outPts = [];
      const isNorth = [];
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const ca = Math.cos(a),
          sa = Math.sin(a);
        // Forma de cuña/lágrima real de Les Combes (más ancha en la entrada norte, afilada hacia la reincorporación sur)
        const taper = ca < 0 ? 1.0 : Math.max(0.28, 1.0 - ca * 0.65);
        const sIn = sMid + ca * halfL;
        const dIn = side * (dMid + sa * halfW * taper);
        trackPos(sIn, dIn, pos);
        inPts.push([pos[0], pos[1] + 0.085, pos[2]]);
        isNorth.push(ca < -0.05);

        const sOut = sMid + ca * (halfL + curbW);
        const dOut = side * (dMid + sa * (halfW * taper + curbW));
        trackPos(sOut, dOut, pos);
        outPts.push([pos[0], pos[1] + 0.065, pos[2]]);
      }

      // Superficie interior: entrada norte verde menta FIA (#2db874), zona sur césped natural oscuro
      for (let i = 0; i < segs; i++) {
        if (isNorth[i]) mb.mat(5, 228, 0, 0).color(0.18, 0.72, 0.45, 1);
        else mb.mat(5, 236, 0, 0).color(0.14, 0.34, 0.12, 1);
        const cV = mb.v(cPos[0], cPos[1], cPos[2], 0, 1, 0, 0.5, 0.5);
        const v0 = mb.v(inPts[i][0], inPts[i][1], inPts[i][2], 0, 1, 0, 0, 0);
        const v1 = mb.v(inPts[i + 1][0], inPts[i + 1][1], inPts[i + 1][2], 0, 1, 0, 1, 0);
        mb.tri(cV, v0, v1);
      }

      // Piano perimetral rojo y amarillo belga alterno bordeando todo el islote
      for (let i = 0; i < segs; i++) {
        const isRed = i % 2 === 0;
        mb.mat(5, 220, 0, 0).color(
          isRed ? 0.84 : 0.94,
          isRed ? 0.14 : 0.78,
          isRed ? 0.12 : 0.12,
          1,
        );
        const p0 = inPts[i],
          p1 = outPts[i],
          p2 = outPts[i + 1],
          p3 = inPts[i + 1];
        const i0 = mb.v(p0[0], p0[1], p0[2], 0, 1, 0, 0, 0);
        const i1 = mb.v(p1[0], p1[1], p1[2], 0, 1, 0, 1, 0);
        const i2 = mb.v(p2[0], p2[1], p2[2], 0, 1, 0, 1, 1);
        const i3 = mb.v(p3[0], p3[1], p3[2], 0, 1, 0, 0, 1);
        mb.tri(i0, i1, i2);
        mb.tri(i0, i2, i3);
      }

      // Bolardos FIA naranja/blanco en la entrada y salida de la escapatoria (referencia visual clara desde Kemmel)
      for (const bIdx of [0, 1, 2]) {
        const sBol = isl.s0 - 6 + bIdx * 10;
        const dBol = side * (dMid - halfW - 1.2);
        trackPos(sBol, dBol, pos);
        const yawB = Math.atan2(pos[4], pos[3]);
        addSimpleBox(pos[0], pos[1] + 0.05, pos[2], yawB, 0.24, 0.75, 0.24, [0.95, 0.32, 0.06]);
        addSimpleBox(pos[0], pos[1] + 0.50, pos[2], yawB, 0.26, 0.18, 0.26, [0.96, 0.96, 0.96]);
      }
      // Paneles de poliestireno FIA con franjas de dirección en el vértice exterior de la escapatoria
      for (const sCh of [isl.s0 + 20, isl.s0 + 48]) {
        trackPos(sCh, side * (dMid + halfW + 9.5), pos);
        const yawC = Math.atan2(pos[4], pos[3]);
        addSimpleBox(pos[0], pos[1] + 0.05, pos[2], yawC, 0.25, 1.35, 2.2, [0.94, 0.95, 0.96]);
        addSimpleBox(pos[0], pos[1] + 0.45, pos[2], yawC, 0.28, 0.42, 1.8, [0.88, 0.14, 0.12]);
      }
    }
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
