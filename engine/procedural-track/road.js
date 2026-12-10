"use strict";
/*
 * engine/procedural-track/road.js
 * Calzada de ancho variable, líneas blancas, pianos personalizables,
 * escapatorias asimétricas (grava, asfalto rayado, astroturf, césped)
 * y barreras continuas (guardarraíl + bloques Tecpro rojos/amarillos).
 */

function buildProceduralRoadAndRunoffs(ctx, mb) {
  const {
    trk,
    n,
    hasPitLane,
    pitSide,
    isInPitSpan,
    roadEdgeAt,
    barEdgeAt,
    gravEdgeAt,
    runoffStyleAt,
  } = ctx;
  const addRunoffBand = (
    xi,
    yi,
    zi,
    xj,
    yj,
    zj,
    nxi,
    nzi,
    nxj,
    nzj,
    side,
    innerI,
    outerI,
    innerJ,
    outerJ,
    color,
    liftInner = 0.03,
    liftOuter = 0.03,
  ) => {
    const ax = xi + nxi * side * innerI;
    const az = zi + nzi * side * innerI;
    const bx = xj + nxj * side * innerJ;
    const bz = zj + nzj * side * innerJ;
    const cx = xj + nxj * side * outerJ;
    const cz = zj + nzj * side * outerJ;
    const dx = xi + nxi * side * outerI;
    const dz = zi + nzi * side * outerI;
    mb.mat(5).color(color[0], color[1], color[2]);
    if (side > 0) {
      mb.quad(
        ax, yi + liftInner, az,
        dx, yi + liftOuter, dz,
        cx, yj + liftOuter, cz,
        bx, yj + liftInner, bz,
      );
    } else {
      mb.quad(
        ax, yi + liftInner, az,
        bx, yj + liftInner, bz,
        cx, yj + liftOuter, cz,
        dx, yi + liftOuter, dz,
      );
    }
  };
  // Precalcular normales suaves por vértice para que los anchos y escapatorias variables no tengan escalones
  const vertNx = new Float64Array(n);
  const vertNz = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const prev = trk.points[(i - 1 + n) % n];
    const next = trk.points[(i + 1) % n];
    const dx = next[0] - prev[0];
    const dz = (next.length >= 3 ? next[2] : next[1]) - (prev.length >= 3 ? prev[2] : prev[1]);
    const len = Math.hypot(dx, dz) || 1;
    vertNx[i] = -dz / len;
    vertNz[i] = dx / len;
  }
  const kerbColA =
    Array.isArray(trk.kerbColors) && trk.kerbColors[0]
      ? trk.kerbColors[0]
      : [0.75, 0.08, 0.08];
  const kerbColB =
    Array.isArray(trk.kerbColors) && trk.kerbColors[1]
      ? trk.kerbColors[1]
      : [0.9, 0.9, 0.9];

  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const pi = trk.points[i];
    const pj = trk.points[j];
    const xi = pi[0];
    const zi = pi.length >= 3 ? pi[2] : pi[1];
    const yi = pi.length >= 3 ? pi[1] : 55;
    const xj = pj[0];
    const zj = pj.length >= 3 ? pj[2] : pj[1];
    const yj = pj.length >= 3 ? pj[1] : 55;

    const nxi = vertNx[i];
    const nzi = vertNz[i];
    const nxj = vertNx[j];
    const nzj = vertNz[j];
    const roadLi = roadEdgeAt(i, -1);
    const roadRi = roadEdgeAt(i, 1);
    const roadLj = roadEdgeAt(j, -1);
    const roadRj = roadEdgeAt(j, 1);

    const iPos = [xi + nxi * roadRi, yi + 0.025, zi + nzi * roadRi];
    const iNeg = [xi - nxi * roadLi, yi + 0.025, zi - nzi * roadLi];
    const jPos = [xj + nxj * roadRj, yj + 0.025, zj + nzj * roadRj];
    const jNeg = [xj - nxj * roadLj, yj + 0.025, zj - nzj * roadLj];

    mb.mat(5).color(0.16, 0.17, 0.18).quad(
      iPos[0], iPos[1], iPos[2],
      jPos[0], jPos[1], jPos[2],
      jNeg[0], jNeg[1], jNeg[2],
      iNeg[0], iNeg[1], iNeg[2],
    );

    for (const side of [-1, 1]) {
      const rI = side < 0 ? roadLi : roadRi;
      const rJ = side < 0 ? roadLj : roadRj;
      addRunoffBand(
        xi, yi, zi, xj, yj, zj, nxi, nzi, nxj, nzj, side,
        rI - 0.22, rI - 0.06, rJ - 0.22, rJ - 0.06,
        [0.88, 0.88, 0.82],
        0.055,
        0.055,
      );
    }

    const segS = i * (trk.ds || 4);
    const kerbWidth = 1.25;
    for (const side of [-1, 1]) {
      // En el tramo de boxes no dibujamos piano/grava/faldón sobre el acceso al pit lane
      if (hasPitLane && side === pitSide && isInPitSpan(segS)) continue;
      const rI = side < 0 ? roadLi : roadRi;
      const rJ = side < 0 ? roadLj : roadRj;
      const outerI = rI + kerbWidth;
      const outerJ = rJ + kerbWidth;
      const colK = Math.floor(i / 6) % 2 === 0 ? kerbColA : kerbColB;
      addRunoffBand(
        xi, yi, zi, xj, yj, zj, nxi, nzi, nxj, nzj, side,
        rI, outerI, rJ, outerJ,
        colK,
        0.035,
        0.048,
      );

      const barI = Math.max(outerI + 0.5, barEdgeAt(i, side));
      const barJ = Math.max(outerJ + 0.5, barEdgeAt(j, side));
      const style = runoffStyleAt(i, side);

      if (style === "asphalt_striped") {
        // Escapatoria asfaltada estilo Eau Rouge / Raidillon / Bus Stop con franjas rojas y amarillas
        const spanI = barI - outerI;
        const spanJ = barJ - outerJ;
        const stripes = [
          [0.0, 0.12, [0.18, 0.19, 0.20]],
          [0.12, 0.34, [0.76, 0.11, 0.11]],
          [0.34, 0.50, [0.18, 0.19, 0.20]],
          [0.50, 0.72, [0.88, 0.70, 0.08]],
          [0.72, 0.88, [0.76, 0.11, 0.11]],
          [0.88, 1.0, [0.14, 0.26, 0.11]],
        ];
        for (const [f0, f1, col] of stripes) {
          addRunoffBand(
            xi, yi, zi, xj, yj, zj, nxi, nzi, nxj, nzj, side,
            outerI + spanI * f0, outerI + spanI * f1,
            outerJ + spanJ * f0, outerJ + spanJ * f1,
            col,
            0.03,
            0.03,
          );
        }
      } else if (style === "gravel") {
        // Banda verde/asfaltada estrecha tras el piano + profunda puzolana de grava hasta la barrera
        const gStartI = Math.min(barI, Math.max(outerI + 1.4, gravEdgeAt(i, side) || outerI + 1.6));
        const gStartJ = Math.min(barJ, Math.max(outerJ + 1.4, gravEdgeAt(j, side) || outerJ + 1.6));
        addRunoffBand(
          xi, yi, zi, xj, yj, zj, nxi, nzi, nxj, nzj, side,
          outerI, gStartI, outerJ, gStartJ,
          [0.11, 0.28, 0.11],
          0.03,
          0.03,
        );
        if (barI > gStartI + 0.1 || barJ > gStartJ + 0.1) {
          addRunoffBand(
            xi, yi, zi, xj, yj, zj, nxi, nzi, nxj, nzj, side,
            gStartI, barI, gStartJ, barJ,
            [0.54, 0.48, 0.37],
            0.025,
            0.025,
          );
        }
      } else if (style === "astroturf") {
        addRunoffBand(
          xi, yi, zi, xj, yj, zj, nxi, nzi, nxj, nzj, side,
          outerI, barI, outerJ, barJ,
          [0.10, 0.33, 0.13],
          0.03,
          0.03,
        );
      } else {
        // Césped verde estrecho (rectas rápidas e interiores de curva)
        addRunoffBand(
          xi, yi, zi, xj, yj, zj, nxi, nzi, nxj, nzj, side,
          outerI, barI, outerJ, barJ,
          [0.125, 0.215, 0.06],
          0.025,
          0.025,
        );
      }

      // Faldón verde exterior para enlazar suavemente con el terreno 3D esculpido
      addRunoffBand(
        xi, yi, zi, xj, yj, zj, nxi, nzi, nxj, nzj, side,
        barI, barI + 16.0, barJ, barJ + 16.0,
        [0.115, 0.185, 0.048],
        0.01,
        -0.55,
      );
    }
  }
}

function buildProceduralBarriers(ctx, mb) {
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

  // Construye un prisma continuo entre dos puntos consecutivos de la barrera (con caras exteriores limpias)
  const addBarSegment = (ax, ay, az, anX, anZ, bx, by, bz, bnX, bnZ, y0, y1, halfThick, col) => {
    const aInX = ax - anX * halfThick, aInZ = az - anZ * halfThick;
    const aOutX = ax + anX * halfThick, aOutZ = az + anZ * halfThick;
    const bInX = bx - bnX * halfThick, bInZ = bz - bnZ * halfThick;
    const bOutX = bx + bnX * halfThick, bOutZ = bz + bnZ * halfThick;
    const ay0 = ay + y0, ay1 = ay + y1;
    const by0 = by + y0, by1 = by + y1;
    mb.mat(5).color(col[0], col[1], col[2]);
    // Tapa superior (+Y)
    mb.quad(aInX, ay1, aInZ, bInX, by1, bInZ, bOutX, by1, bOutZ, aOutX, ay1, aOutZ);
    // Tapa inferior (-Y, útil para vigas flotantes de guardarraíl Armco)
    mb.quad(aInX, ay0, aInZ, aOutX, ay0, aOutZ, bOutX, by0, bOutZ, bInX, by0, bInZ);
    // Cara interior (-n)
    mb.quad(aInX, ay0, aInZ, bInX, by0, bInZ, bInX, by1, bInZ, aInX, ay1, aInZ);
    // Cara exterior (+n)
    mb.quad(aOutX, ay0, aOutZ, aOutX, ay1, aOutZ, bOutX, by1, bOutZ, bOutX, by0, bOutZ);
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
      const style = inPit ? "wall" : barrierStyleAt(idx, side);

      if (style === "painted_wall") {
        // Muro FIA pintado (base verde oscuro + franja superior amarilla y roja estilo Raidillon / Bus Stop)
        addBarSegment(ax, ay, az, anX, anZ, bx, by, bz, bnX, bnZ, 0.0, 0.80, 0.22, [0.06, 0.34, 0.16]);
        const isRed = i % 2 === 0;
        const crownCol = isRed ? [0.78, 0.10, 0.10] : [0.90, 0.72, 0.06];
        addBarSegment(ax, ay, az, anX, anZ, bx, by, bz, bnX, bnZ, 0.80, 1.15, 0.23, crownCol);
      } else if (style === "tecpro") {
        // Respaldo metálico + bloques Tecpro / neumáticos rojos y amarillos delante
        addBarSegment(ax, ay, az, anX, anZ, bx, by, bz, bnX, bnZ, 0.40, 0.96, 0.12, [0.60, 0.64, 0.67]);
        const shift = -side * 0.55;
        const isRed = i % 2 === 0;
        const tecCol = isRed ? [0.78, 0.10, 0.10] : [0.90, 0.72, 0.06];
        addBarSegment(
          ax + anX * shift, ay, az + anZ * shift, anX, anZ,
          bx + bnX * shift, by, bz + bnZ * shift, bnX, bnZ,
          0.0, 1.14, 0.45, tecCol,
        );
      } else if (style === "wall") {
        // Muro liso de hormigón gris (perímetro exterior de boxes)
        addBarSegment(ax, ay, az, anX, anZ, bx, by, bz, bnX, bnZ, 0.0, 1.08, 0.22, [0.62, 0.64, 0.66]);
      } else {
        // Guardarraíl metálico clásico de carretera (Armco: doble viga de acero galvanizado + postes cada 8 m)
        addBarSegment(ax, ay, az, anX, anZ, bx, by, bz, bnX, bnZ, 0.40, 0.58, 0.06, [0.72, 0.75, 0.79]);
        addBarSegment(ax, ay, az, anX, anZ, bx, by, bz, bnX, bnZ, 0.66, 0.84, 0.06, [0.76, 0.79, 0.83]);
        mb.mat(5).color(0.30, 0.32, 0.35);
        mb.cyl(ax, ay, az, 0.055, ay + 0.90, 0.055, 6, true, true);
      }
    }
  }
}
