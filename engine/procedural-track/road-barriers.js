"use strict";
/**
 * road-barriers.js - Barreras perimetrales (Armco/muros) y helper de bandas laterales de pista.
 * Responsabilidad Única (SRP):
 * - Emitir bandas laterales de escapatorias, grava y arcenes respetando peraltes y mapeo UV.
 * - Construir los guardarraíles Armco y muros perimetrales continuos del circuito procedural.
 */

/**
 * Emite una banda cuadrangular lateral (arcén, grava, escapatoria) con peralte y UVs opcionales.
 * @param {any} params Parámetros geométricos y de material de la banda.
 * @returns {void}
 */
function addProceduralRunoffBand(
  mb,
  bankDy,
  addTexturedQuad,
  xi, yi, zi, xj, yj, zj,
  nxi, nzi, nxj, nzj,
  side, innerI, outerI, innerJ, outerJ,
  color,
  liftInner = 0.03, liftOuter = 0.03,
  bankI = 0, bankJ = 0,
  targetMb = mb, matKind = 5, matRough = 0, uvScale = 0, sI = 0, sJ = 0,
  uOriginI = 0, uOriginJ = 0, vScale = 0,
) {
  const ax = xi + nxi * side * innerI;
  const az = zi + nzi * side * innerI;
  const bx = xj + nxj * side * innerJ;
  const bz = zj + nzj * side * innerJ;
  const cx = xj + nxj * side * outerJ;
  const cz = zj + nzj * side * outerJ;
  const dx = xi + nxi * side * outerI;
  const dz = zi + nzi * side * outerI;
  const ayIn = yi + bankDy(side * innerI, bankI) + liftInner;
  const ayOut = yi + bankDy(side * outerI, bankI) + liftOuter;
  const byIn = yj + bankDy(side * innerJ, bankJ) + liftInner;
  const byOut = yj + bankDy(side * outerJ, bankJ) + liftOuter;
  targetMb.mat(matKind, matRough, 0, 0).color(color[0], color[1], color[2]);
  if (uvScale > 0 && targetMb !== mb) {
    const uInI = (innerI - uOriginI) / uvScale, uOutI = (outerI - uOriginI) / uvScale;
    const uInJ = (innerJ - uOriginJ) / uvScale, uOutJ = (outerJ - uOriginJ) / uvScale;
    const vDiv = vScale > 0 ? vScale : uvScale;
    const vI = sI / vDiv, vJ = sJ / vDiv;
    if (side > 0) {
      addTexturedQuad(targetMb, ax, ayIn, az, dx, ayOut, dz, cx, byOut, cz, bx, byIn, bz, uInI, vI, uOutI, vI, uOutJ, vJ, uInJ, vJ);
    } else {
      addTexturedQuad(targetMb, ax, ayIn, az, bx, byIn, bz, cx, byOut, cz, dx, ayOut, dz, uInI, vI, uInJ, vJ, uOutJ, vJ, uOutI, vI);
    }
    return;
  }
  if (side > 0) {
    targetMb.quad(ax, ayIn, az, dx, ayOut, dz, cx, byOut, cz, bx, byIn, bz);
  } else {
    targetMb.quad(ax, ayIn, az, bx, byIn, bz, cx, byOut, cz, dx, ayOut, dz);
  }
}

/**
 * Emite un quad UV con normal calculada automáticamente para caras de barreras y muros.
 * @param {object} targetMb - MeshBuilder destino.
 * @param {number} ax - Coordenada X de A.
 * @param {number} ay - Coordenada Y de A.
 * @param {number} az - Coordenada Z de A.
 * @param {number} bx - Coordenada X de B.
 * @param {number} by - Coordenada Y de B.
 * @param {number} bz - Coordenada Z de B.
 * @param {number} cx - Coordenada X de C.
 * @param {number} cy - Coordenada Y de C.
 * @param {number} cz - Coordenada Z de C.
 * @param {number} dx - Coordenada X de D.
 * @param {number} dy - Coordenada Y de D.
 * @param {number} dz - Coordenada Z de D.
 * @param {number} ua - Coordenada U de A.
 * @param {number} va - Coordenada V de A.
 * @param {number} ub - Coordenada U de B.
 * @param {number} vb - Coordenada V de B.
 * @param {number} uc - Coordenada U de C.
 * @param {number} vc - Coordenada V de C.
 * @param {number} ud - Coordenada U de D.
 * @param {number} vd - Coordenada V de D.
 * @returns {void}
 */
function _addBarrierUvQuad(
  targetMb,
  ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz,
  ua, va, ub, vb, uc, vc, ud, vd,
) {
  const ux = bx - ax, uy = by - ay, uz = bz - az;
  const vx = dx - ax, vy = dy - ay, vz = dz - az;
  let nx = uy * vz - uz * vy;
  let ny = uz * vx - ux * vz;
  let nz = ux * vy - uy * vx;
  const nl = Math.hypot(nx, ny, nz) || 1;
  nx /= nl; ny /= nl; nz /= nl;
  const i0 = targetMb.v(ax, ay, az, nx, ny, nz, ua, va);
  const i1 = targetMb.v(bx, by, bz, nx, ny, nz, ub, vb);
  const i2 = targetMb.v(cx, cy, cz, nx, ny, nz, uc, vc);
  const i3 = targetMb.v(dx, dy, dz, nx, ny, nz, ud, vd);
  targetMb.tri(i0, i1, i2);
  targetMb.tri(i0, i2, i3);
}

/**
 * Construye los guardarraíles y muros perimetrales continuos con texturas de desgaste.
 * @param {any} ctx Contexto geométrico del circuito procedural.
 * @param {any} mb MeshBuilder de respaldo para postes y geometría sin textura dedicada.
 * @param {any} [set] MeshSet destino para los lotes texturizados de muros/Armco/Tecpro.
 * @returns {void}
 */
function buildProceduralBarriers(ctx, mb, set = null) {
  const {
    trk,
    n,
    trackLength,
    hasPitLane,
    pitSide,
    isInPitSpan,
    barrierStyleAt,
    railDistanceAt,
  } = ctx;

  const useTex = typeof addTexturedProceduralBatch === "function" && !!set;
  const wallMb = useTex ? new MeshBuilder(4096) : mb;
  const armcoMb = useTex ? new MeshBuilder(4096) : mb;
  const tecproMb = useTex ? new MeshBuilder(4096) : mb;

  // Construye un prisma continuo entre dos puntos consecutivos de la barrera (con UVs de desgaste)
  const addBarSegment = (
    targetMb, ax, ay, az, anX, anZ, bx, by, bz, bnX, bnZ,
    y0, y1, halfThick, col, matRough, matMetal, u0, u1, vTop, vBot,
  ) => {
    const aInX = ax - anX * halfThick, aInZ = az - anZ * halfThick;
    const aOutX = ax + anX * halfThick, aOutZ = az + anZ * halfThick;
    const bInX = bx - bnX * halfThick, bInZ = bz - bnZ * halfThick;
    const bOutX = bx + bnX * halfThick, bOutZ = bz + bnZ * halfThick;
    const ay0 = ay + y0, ay1 = ay + y1;
    const by0 = by + y0, by1 = by + y1;
    targetMb.mat(useTex ? 0 : 5, matRough, matMetal, 0).color(col[0], col[1], col[2]);
    if (useTex && targetMb !== mb) {
      // Tapa superior (+Y)
      _addBarrierUvQuad(
        targetMb,
        aInX, ay1, aInZ, aOutX, ay1, aOutZ, bOutX, by1, bOutZ, bInX, by1, bInZ,
        u0, 0.04, u0, 0.14, u1, 0.14, u1, 0.04,
      );
      // Cara -n (normal exterior -n): vTop arriba (lluvia), vBot abajo (suciedad)
      _addBarrierUvQuad(
        targetMb,
        aInX, ay0, aInZ, aInX, ay1, aInZ, bInX, by1, bInZ, bInX, by0, bInZ,
        u0, vBot, u0, vTop, u1, vTop, u1, vBot,
      );
      // Cara +n (normal exterior +n)
      _addBarrierUvQuad(
        targetMb,
        aOutX, ay0, aOutZ, bOutX, by0, bOutZ, bOutX, by1, bOutZ, aOutX, ay1, aOutZ,
        u0, vBot, u1, vBot, u1, vTop, u0, vTop,
      );
      return;
    }
    targetMb.quad(aInX, ay1, aInZ, aOutX, ay1, aOutZ, bOutX, by1, bOutZ, bInX, by1, bInZ);
    targetMb.quad(aInX, ay0, aInZ, bInX, by0, bInZ, bOutX, by0, bOutZ, aOutX, ay0, aOutZ);
    targetMb.quad(aInX, ay0, aInZ, aInX, ay1, aInZ, bInX, by1, bInZ, bInX, by0, bInZ);
    targetMb.quad(aOutX, ay0, aOutZ, bOutX, by0, bOutZ, bOutX, by1, bOutZ, aOutX, ay1, aOutZ);
  };

  const posA = new Float64Array(5);
  const posB = new Float64Array(5);
  const dsVal = trk.ds || 4;
  const segStep = 8;
  const segCount = Math.max(32, Math.ceil(trackLength / segStep));

  for (const side of [-1, 1]) {
    for (let i = 0; i < segCount; i++) {
      const sA = (i / segCount) * trackLength;
      const sB = ((i + 1) / segCount) * trackLength;
      const offA = railDistanceAt(sA, side);
      const offB = railDistanceAt(sB, side);
      trackPos(sA, side * offA, posA);
      trackPos(sB, side * offB, posB);

      const ax = posA[0], ay = posA[1], az = posA[2];
      const bx = posB[0], by = posB[1], bz = posB[2];
      const anX = -posA[4], anZ = posA[3];
      const bnX = -posB[4], bnZ = posB[3];

      const idx = ((Math.floor(sA / dsVal) % n) + n) % n;
      const inPit = hasPitLane && side === pitSide && isInPitSpan(sA);
      if (inPit && trk.pit) {
        const sMid = (sA + sB) * 0.5;
        if (Number.isFinite(trk.pit.bldS0) && Number.isFinite(trk.pit.bldS1)) {
          const b0 = Math.min(trk.pit.bldS0, trk.pit.bldS1) - 2;
          const b1 = Math.max(trk.pit.bldS0, trk.pit.bldS1) + 2;
          if (sMid >= b0 && sMid <= b1) continue;
        }
        // Si la entrada de boxes usa entryWaypoints en coordenadas de mundo, omitir el muro gris
        // envejecido redundante (buildWorldPitEntry ya construye el muro exterior blanco real).
        if (
          Array.isArray(trk.pit.entryWaypoints) &&
          trk.pit.entryWaypoints.length >= 2 &&
          Number.isFinite(trk.pit.entryS) &&
          Number.isFinite(trk.pit.laneS0)
        ) {
          const enStart = Number.isFinite(trk.pit.entrySplitS) ? trk.pit.entrySplitS : trk.pit.entryS;
          const enSpan = (((trk.pit.laneS0 - enStart) % trackLength) + trackLength) % trackLength;
          const enOff = (((sMid - enStart) % trackLength) + trackLength) % trackLength;
          if (enOff <= enSpan + 4) continue;
        }
        // Si la salida de boxes usa exitWaypoints en coordenadas de mundo, omitir el muro (s, d)
        // en la horquilla para evitar pliegues (buildWorldPitExit construye el muro exterior real).
        if (
          Array.isArray(trk.pit.exitWaypoints) &&
          trk.pit.exitWaypoints.length >= 2 &&
          Number.isFinite(trk.pit.laneS1) &&
          Number.isFinite(trk.pit.exitS)
        ) {
          const exSpan = (((trk.pit.exitS - trk.pit.laneS1) % trackLength) + trackLength) % trackLength;
          const exOff = (((sMid - trk.pit.laneS1) % trackLength) + trackLength) % trackLength;
          if (exOff <= exSpan + 2) continue;
        }
      }
      const style = inPit ? "wall" : barrierStyleAt(idx, side);
      if (style === "none") continue;

      // Modulación orgánica de suciedad/envejecimiento por tramo de 8 m
      const dirtWave = 0.90 + 0.08 * Math.sin(i * 0.57 + side * 1.9) + 0.04 * Math.cos(i * 1.43);

      if (style === "painted_wall") {
        // Muro continuo de hormigón blanco FIA con zócalo sucio y rozaduras
        const u0 = sA / 10.0, u1 = sB / 10.0;
        addBarSegment(
          wallMb, ax, ay, az, anX, anZ, bx, by, bz, bnX, bnZ,
          0.0, 0.24, 0.24, [0.68 * dirtWave, 0.69 * dirtWave, 0.68 * dirtWave],
          236, 0, u0, u1, 0.72, 1.0,
        );
        addBarSegment(
          wallMb, ax, ay, az, anX, anZ, bx, by, bz, bnX, bnZ,
          0.24, 1.12, 0.22, [0.88 * dirtWave, 0.88 * dirtWave, 0.86 * dirtWave],
          228, 0, u0, u1, 0.0, 0.82,
        );
      } else if (style === "tecpro") {
        // Respaldo metálico Armco + bloques Tecpro rojos/amarillos texturizados con rozaduras
        const uArm0 = sA / 6.0, uArm1 = sB / 6.0;
        addBarSegment(
          armcoMb, ax, ay, az, anX, anZ, bx, by, bz, bnX, bnZ,
          0.40, 0.96, 0.12, [0.64 * dirtWave, 0.67 * dirtWave, 0.70 * dirtWave],
          140, 150, uArm0, uArm1, 0.0, 1.0,
        );
        const shift = -side * 0.55;
        const isRed = i % 2 === 0;
        const tecCol = isRed
          ? [0.76 * dirtWave, 0.12 * dirtWave, 0.11 * dirtWave]
          : [0.88 * dirtWave, 0.69 * dirtWave, 0.08 * dirtWave];
        addBarSegment(
          tecproMb,
          ax + anX * shift, ay, az + anZ * shift, anX, anZ,
          bx + bnX * shift, by, bz + bnZ * shift, bnX, bnZ,
          0.0, 1.14, 0.45, tecCol,
          205, 8, sA / 5.0, sB / 5.0, 0.0, 1.0,
        );
      } else if (style === "wall") {
        // Muro de hormigón gris envejecido (perímetro exterior de boxes)
        const u0 = sA / 10.0, u1 = sB / 10.0;
        addBarSegment(
          wallMb, ax, ay, az, anX, anZ, bx, by, bz, bnX, bnZ,
          0.0, 1.08, 0.22, [0.64 * dirtWave, 0.65 * dirtWave, 0.65 * dirtWave],
          234, 0, u0, u1, 0.0, 1.0,
        );
      } else {
        // Guardarraíl metálico galvanizado Armco (doble viga W-beam ondulada + postes cada 8 m)
        const u0 = sA / 5.5, u1 = sB / 5.5;
        addBarSegment(
          armcoMb, ax, ay, az, anX, anZ, bx, by, bz, bnX, bnZ,
          0.38, 0.60, 0.06, [0.78 * dirtWave, 0.80 * dirtWave, 0.83 * dirtWave],
          132, 165, u0, u1, 0.0, 1.0,
        );
        addBarSegment(
          armcoMb, ax, ay, az, anX, anZ, bx, by, bz, bnX, bnZ,
          0.66, 0.88, 0.06, [0.82 * dirtWave, 0.84 * dirtWave, 0.87 * dirtWave],
          126, 170, u0, u1, 0.0, 1.0,
        );
        mb.mat(5).color(0.28 * dirtWave, 0.30 * dirtWave, 0.32 * dirtWave);
        mb.cyl(ax, ay, az, 0.055, ay + 0.90, 0.055, 6, true, true);
      }
    }
  }

  // Muros libres personalizados colocados desde el Editor 2D (trk.customWalls)
  if (Array.isArray(trk.customWalls)) {
    const sampleY = typeof ctx.sampleTerrain === "function" ? ctx.sampleTerrain : null;
    for (const cw of trk.customWalls) {
      const pts = cw && Array.isArray(cw.points) ? cw.points : null;
      if (!pts || pts.length < 2) continue;
      const st = cw.style || "painted_wall";
      const h = Number.isFinite(cw.height) ? cw.height : st === "armco" ? 0.88 : 1.12;
      const ht = Number.isFinite(cw.halfThick) ? cw.halfThick : st === "tecpro" ? 0.42 : st === "armco" ? 0.06 : 0.22;
      let cumU = 0;
      for (let k = 0; k < pts.length - 1; k++) {
        const a = pts[k], b = pts[k + 1];
        const segL = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (segL < 0.2) continue;
        const anX = -(b[1] - a[1]) / segL;
        const anZ = (b[0] - a[0]) / segL;
        const ay = Number.isFinite(a[2]) ? a[2] : (typeof hfAt === "function" ? hfAt(a[0], a[1]) : sampleY ? sampleY(a[0], a[1]).y : 0);
        const by = Number.isFinite(b[2]) ? b[2] : (typeof hfAt === "function" ? hfAt(b[0], b[1]) : sampleY ? sampleY(b[0], b[1]).y : 0);
        const u0 = cumU / 8.0, u1 = (cumU + segL) / 8.0;
        cumU += segL;
        if (st === "armco") {
          addBarSegment(armcoMb, a[0], ay, a[1], anX, anZ, b[0], by, b[1], anX, anZ, 0.38, 0.60, 0.06, [0.78, 0.80, 0.83], 132, 165, u0, u1, 0, 1);
          addBarSegment(armcoMb, a[0], ay, a[1], anX, anZ, b[0], by, b[1], anX, anZ, 0.66, h, 0.06, [0.82, 0.84, 0.87], 126, 170, u0, u1, 0, 1);
          mb.mat(5).color(0.28, 0.30, 0.32);
          mb.cyl(a[0], ay, a[1], 0.055, ay + h + 0.04, 0.055, 6, true, true);
        } else if (st === "tecpro") {
          const isRed = k % 2 === 0;
          const col = isRed ? [0.78, 0.12, 0.11] : [0.88, 0.70, 0.08];
          addBarSegment(tecproMb, a[0], ay, a[1], anX, anZ, b[0], by, b[1], anX, anZ, 0.0, h, ht, col, 205, 8, u0 * 1.6, u1 * 1.6, 0, 1);
        } else {
          const col = st === "wall" ? [0.64, 0.65, 0.66] : [0.88, 0.88, 0.86];
          addBarSegment(wallMb, a[0], ay, a[1], anX, anZ, b[0], by, b[1], anX, anZ, 0.0, h, ht, col, 230, 0, u0, u1, 0, 1);
          if (st === "catch_fence") {
            mb.mat(5).color(0.56, 0.59, 0.64);
            mb.cyl(a[0], ay + h, a[1], 0.045, ay + h + 1.8, 0.040, 6, true, true);
          }
        }
      }
    }
  }

  if (useTex) {
    addTexturedProceduralBatch(wallMb, "concrete_wall", 7, 1e9, set);
    addTexturedProceduralBatch(armcoMb, "armco", 7, 1e9, set);
    addTexturedProceduralBatch(tecproMb, "tecpro", 7, 1e9, set);
  }
}
