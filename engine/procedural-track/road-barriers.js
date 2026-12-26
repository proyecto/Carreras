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
    const uInI = innerI / uvScale, uOutI = outerI / uvScale;
    const uInJ = innerJ / uvScale, uOutJ = outerJ / uvScale;
    const vI = sI / uvScale, vJ = sJ / uvScale;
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
 * Construye los guardarraíles y muros perimetrales continuos a ambos lados de la pista.
 * @param {any} ctx Contexto geométrico del circuito procedural.
 * @param {any} mb MeshBuilder donde se añaden las barreras.
 * @returns {void}
 */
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
    // Tapa superior (+Y): (+n) × (+u) = +Y
    mb.quad(aInX, ay1, aInZ, aOutX, ay1, aOutZ, bOutX, by1, bOutZ, bInX, by1, bInZ);
    // Tapa inferior (-Y): (+u) × (+n) = -Y
    mb.quad(aInX, ay0, aInZ, bInX, by0, bInZ, bOutX, by0, bOutZ, aOutX, ay0, aOutZ);
    // Cara -n (normal exterior -n): (+Y) × (+u) = -n
    mb.quad(aInX, ay0, aInZ, aInX, ay1, aInZ, bInX, by1, bInZ, bInX, by0, bInZ);
    // Cara +n (normal exterior +n): (+u) × (+Y) = +n
    mb.quad(aOutX, ay0, aOutZ, bOutX, by0, bOutZ, bOutX, by1, bOutZ, aOutX, ay1, aOutZ);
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
      // Delante del edificio de boxes la contención física sigue activa en physics-collision.js (outerLimit),
      // pero omitimos el murito visual entre pit lane y garajes para ver los boxes completos de suelo a techo
      if (inPit && trk.pit && Number.isFinite(trk.pit.bldS0) && Number.isFinite(trk.pit.bldS1)) {
        const b0 = Math.min(trk.pit.bldS0, trk.pit.bldS1) - 2;
        const b1 = Math.max(trk.pit.bldS0, trk.pit.bldS1) + 2;
        const sMid = (sA + sB) * 0.5;
        if (sMid >= b0 && sMid <= b1) continue;
      }
      const style = inPit ? "wall" : barrierStyleAt(idx, side);
      if (style === "none") continue;

      if (style === "painted_wall") {
        // Muro continuo de hormigón blanco FIA (recta principal y salidas de chicane)
        addBarSegment(ax, ay, az, anX, anZ, bx, by, bz, bnX, bnZ, 0.0, 0.24, 0.24, [0.72, 0.74, 0.75]);
        addBarSegment(ax, ay, az, anX, anZ, bx, by, bz, bnX, bnZ, 0.24, 1.12, 0.22, [0.89, 0.90, 0.91]);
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
