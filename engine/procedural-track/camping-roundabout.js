"use strict";
/**
 * camping-roundabout.js - Parking de autocaravanas, camping y coordinación de escapatorias.
 * Responsabilidad Única (SRP):
 * - Construir el parking de autocaravanas texturizadas y tiendas de campaña del recinto.
 * - Delegar la generación de escapatorias con isleta en escape-islands.js.
 * - Registrar el lote texturizado de autocaravanas en el pipeline de renderizado.
 */

/**
 * Construye el camping de autocaravanas, tiendas y escapatorias del circuito procedural.
 * @param {any} ctx Contexto geométrico del circuito procedural.
 * @param {any} set MeshSet principal donde se añaden las mallas del escenario.
 * @returns {void}
 */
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

  if (typeof loadCaravanAtlas === "function") loadCaravanAtlas();

  const pos = new Float64Array(5);
  const mb = new MeshBuilder(1 << 13);
  const mbCaravans = new MeshBuilder(4096);
  const useSurfTex = typeof addTexturedProceduralBatch === "function";
  const mbPad = useSurfTex ? new MeshBuilder(512) : mb;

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

  // 1. Parkings de autocaravanas texturizadas (soporta múltiples zonas en trk.caravanParks)
  const caravanList =
    Array.isArray(trk.caravanParks) && trk.caravanParks.length > 0
      ? trk.caravanParks
      : trk.caravanPark
        ? [trk.caravanPark]
        : [];
  for (const cp of caravanList) {
    if (!cp || !Number.isFinite(cp.s0) || !Number.isFinite(cp.s1)) continue;
    const side = cp.side < 0 ? -1 : 1;
    const d0 = Math.abs(cp.d0 || 25);
    const rows = Math.max(1, cp.rows || 2);
    const rowSpacing = Number.isFinite(cp.rowSpacing) ? cp.rowSpacing : 10.5;
    const countPerRow = Math.max(2, cp.countPerRow || 8);
    const isPerp = cp.perpendicular === true;
    const span = cp.s1 - cp.s0;
    const hash01 = (a, b, c) => {
      const h = Math.sin(a * 12.9898 + b * 78.233 + c * 37.719) * 43758.5453;
      return h - Math.floor(h);
    };
    const tints = [
      [1.0, 1.0, 1.0],
      [0.96, 0.95, 0.91],
      [0.93, 0.96, 1.0],
      [0.98, 0.94, 0.92],
      [0.92, 0.93, 0.95],
    ];
    const osmBlds = Array.isArray(trk.osmBuildings) ? trk.osmBuildings : [];
    const hitsBuilding = (x, z) => {
      for (let i = 0; i < osmBlds.length; i++) {
        const b = osmBlds[i];
        if (!b || !Number.isFinite(b.cx) || !Number.isFinite(b.cz)) continue;
        const r = Math.max(6, Math.hypot(b.length || 10, b.width || 8) * 0.55 + 4);
        const dx = x - b.cx;
        const dz = z - b.cz;
        if (dx * dx + dz * dz < r * r) return true;
      }
      return false;
    };

    // Explanada de grava compactada adaptada al perfil real de la barrera (forma trapezoidal en Malmedy)
    const padSegs = 36;
    const padLen = span + 16;
    const padDepth = rows * rowSpacing + 6;
    mbPad.mat(useSurfTex ? 0 : 5, 240, 0, 0).color(
      useSurfTex ? 0.56 : 0.28,
      useSurfTex ? 0.53 : 0.27,
      useSurfTex ? 0.48 : 0.24,
      1,
    );
    const pVerts = [];
    for (let i = 0; i <= padSegs; i++) {
      const frac = i / padSegs;
      const sCur = cp.s0 - 8 + frac * padLen;
      const vCoord = (frac * padLen) / 5.5;
      const railD = typeof ctx.railDistanceAt === "function" ? ctx.railDistanceAt(sCur, side) : d0 - 4;
      const dInAbs = Math.max(d0 - 2, railD + 3.0);
      const dOutAbs = dInAbs + padDepth;
      trackPos(sCur, side * dInAbs, pos);
      const yA = groundY(pos[0], pos[2], pos[1]) + 0.14;
      const vA = mbPad.v(pos[0], yA, pos[2], 0, 1, 0, 0, vCoord);
      trackPos(sCur, side * dOutAbs, pos);
      const yB = groundY(pos[0], pos[2], pos[1]) + 0.14;
      const vB = mbPad.v(pos[0], yB, pos[2], 0, 1, 0, padDepth / 5.5, vCoord);
      pVerts.push([vA, vB]);
    }
    for (let i = 0; i < padSegs; i++) {
      mbPad.tri(pVerts[i][0], pVerts[i][1], pVerts[i + 1][1]);
      mbPad.tri(pVerts[i][0], pVerts[i + 1][1], pVerts[i + 1][0]);
    }

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < countPerRow; c++) {
        // Huecos orgánicos (~14% de plazas libres) para evitar aspecto de rejilla rígida
        if (hash01(r + 1, c + 1, 7) < 0.14) continue;
        const jitterS = (hash01(c, r, 13) - 0.5) * (span / countPerRow) * 0.24;
        const sCar = cp.s0 + ((c + 0.5) / countPerRow) * span + jitterS;
        const railD = typeof ctx.railDistanceAt === "function" ? ctx.railDistanceAt(sCar, side) : 16;
        const baseD = Math.max(d0, railD + (isPerp ? 7.2 : 6.0));
        const jitterD = (hash01(c, r, 19) - 0.5) * 1.4;
        const dAbs = baseD + r * rowSpacing + jitterD;
        trackPos(sCar, side * dAbs, pos);
        if (hitsBuilding(pos[0], pos[2])) continue;

        const trackYaw = Math.atan2(pos[4], pos[3]);
        const flipDir = hash01(c, r, 23) > 0.72 ? Math.PI : 0;
        const yawJitter = (hash01(c, r, 29) - 0.5) * 0.18;
        const yaw = isPerp
          ? trackYaw - side * Math.PI * 0.5 + flipDir + yawJitter
          : trackYaw + flipDir + yawJitter * 0.5;
        const len = 6.2 + hash01(c, r, 31) * 1.6;
        const wid = 2.34;
        const h = 2.78 + hash01(c, r, 37) * 0.26;
        // Asentar las 4 ruedas sobre la cota mínima del terreno bajo eje delantero/trasero
        const cy = Math.cos(yaw), sy = Math.sin(yaw);
        const halfL = len * 0.42;
        const yMid = groundY(pos[0], pos[2], pos[1]);
        const yFront = groundY(pos[0] + cy * halfL, pos[2] + sy * halfL, yMid);
        const yBack = groundY(pos[0] - cy * halfL, pos[2] - sy * halfL, yMid);
        const y0 = Math.min(yMid, yFront, yBack) + 0.04;
        const tint = tints[Math.floor(hash01(c, r, 41) * tints.length) % tints.length];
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

  // 2. Escapatorias con isleta central (delegado en escape-islands.js)
  const useBypassTex = typeof addTexturedProceduralBatch === "function";
  const mbBypassAsphalt = useBypassTex ? new MeshBuilder(2048) : mb;
  if (typeof buildProceduralEscapeIslands === "function") {
    buildProceduralEscapeIslands(ctx, mb, mbBypassAsphalt, useBypassTex, pos, addSimpleBox);
  }

  if (useBypassTex && mbBypassAsphalt.ni > 0) {
    addTexturedProceduralBatch(mbBypassAsphalt, "asphalt", 7, 1e9, set);
  }
  if (useSurfTex && mbPad.ni > 0) {
    addTexturedProceduralBatch(mbPad, "gravel", 7, 900, set);
  }

  if (mb.ni > 0) set.add(mb.upload(), 0, 5);

  // Subir las autocaravanas texturizadas en 1 solo draw call (mat_ac_track con bindGroup 3 en todos los pases)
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
        const tex = typeof getCaravanAtlasTex === "function" ? getCaravanAtlasTex() : null;
        if (!fam.bgl3 || !tex) return;
        if (!bg3) {
          bg3 = G.dev.createBindGroup({
            layout: fam.bgl3,
            entries: [{ binding: 0, resource: tex.createView() }],
          });
        }
        pass.setBindGroup(3, bg3);
        carSet.draw(pass, ctxPass);
      },
    });
  }
}
