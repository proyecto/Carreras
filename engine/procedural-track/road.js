"use strict";
/*
 * engine/procedural-track/road.js
 * Calzada de ancho variable, líneas blancas, pianos personalizables,
 * escapatorias asimétricas (grava, asfalto rayado, astroturf, césped)
 * y barreras continuas (guardarraíl + bloques Tecpro rojos/amarillos).
 */

function buildProceduralRoadAndRunoffs(ctx, mb, set) {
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
    bankAt,
    kerbAt,
  } = ctx;
  const useSurfTex = typeof addTexturedProceduralBatch === "function" && !!set;
  const asphaltMb = useSurfTex ? new MeshBuilder(n * 16) : mb;
  const gravelMb = useSurfTex ? new MeshBuilder(n * 6) : mb;
  const grassMb = useSurfTex ? new MeshBuilder(n * 10) : mb;
  const kerbMb = useSurfTex ? new MeshBuilder(n * 4) : mb;
  const bankLim = trk.hw || 6.0;
  const bankDy = (d, b) => {
    const cd = d < -bankLim ? -bankLim : d > bankLim ? bankLim : d;
    return -cd * b;
  };

  // Quad con coordenadas UV explícitas para texturas repetibles (asfalto, grava, césped)
  const addTexturedQuad = (targetMb, ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz, ua, va, ub, vb, uc, vc, ud, vd) => {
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
  };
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
    bankI = 0,
    bankJ = 0,
    targetMb = mb,
    matKind = 5,
    matRough = 0,
    uvScale = 0,
    sI = 0,
    sJ = 0,
  ) => {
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
        addTexturedQuad(
          targetMb,
          ax, ayIn, az, dx, ayOut, dz, cx, byOut, cz, bx, byIn, bz,
          uInI, vI, uOutI, vI, uOutJ, vJ, uInJ, vJ,
        );
      } else {
        addTexturedQuad(
          targetMb,
          ax, ayIn, az, bx, byIn, bz, cx, byOut, cz, dx, ayOut, dz,
          uInI, vI, uInJ, vJ, uOutJ, vJ, uOutI, vI,
        );
      }
      return;
    }
    if (side > 0) {
      targetMb.quad(
        ax, ayIn, az,
        dx, ayOut, dz,
        cx, byOut, cz,
        bx, byIn, bz,
      );
    } else {
      targetMb.quad(
        ax, ayIn, az,
        bx, byIn, bz,
        cx, byOut, cz,
        dx, ayOut, dz,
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

  const brakingZones = Array.isArray(trk.brakingZones) ? trk.brakingZones : [];
  const dsVal = trk.ds || 4;
  const trkLen = n * dsVal;
  const brakingIntensityAt = (sVal) => {
    let best = 0;
    for (let z = 0; z < brakingZones.length; z++) {
      const bz = brakingZones[z];
      if (!bz || !Number.isFinite(bz.s)) continue;
      let delta = bz.s - sVal;
      if (delta < -trkLen * 0.5) delta += trkLen;
      if (delta > trkLen * 0.5) delta -= trkLen;
      // Zona de frenada fuerte: 155 m antes del vértice hasta 15 m después
      if (delta > -15 && delta < 155) {
        const w =
          delta < 55
            ? Math.max(0, Math.min(1, (delta + 15) / 70))
            : Math.max(0, Math.min(1, (155 - delta) / 100));
        const sm = w * w * (3 - 2 * w);
        if (sm > best) best = sm;
      }
    }
    return best;
  };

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
    const bankI = bankAt(i);
    const bankJ = bankAt(j);

    // Calzada en 3 bandas longitudinales (bordes + carril central engomado) con variación orgánica
    // y oscurecimiento progresivo en las zonas de frenada fuerte (La Source, Les Combes, Bruxelles, Bus Stop)
    const segS = i * dsVal;
    const nextS = (i + 1) * dsVal;
    const brkW = brakingIntensityAt(segS);
    const grain = 0.006 * Math.sin(i * 0.43) + 0.004 * Math.cos(i * 1.17);
    const asphLift = useSurfTex ? 1.16 : 1.0;
    const edgeBase = (0.168 + grain - 0.022 * brkW) * asphLift;
    const grooveBase = (0.132 + grain * 0.8 - 0.036 * brkW) * asphLift;
    const grooveHalfI = Math.min(roadLi, roadRi) * 0.56;
    const grooveHalfJ = Math.min(roadLj, roadRj) * 0.56;

    const addRoadStrip = (d0i, d1i, d0j, d1j, tone) => {
      const a0x = xi + nxi * d0i, a0z = zi + nzi * d0i, a0y = yi + bankDy(d0i, bankI) + 0.025;
      const a1x = xi + nxi * d1i, a1z = zi + nzi * d1i, a1y = yi + bankDy(d1i, bankI) + 0.025;
      const b0x = xj + nxj * d0j, b0z = zj + nzj * d0j, b0y = yj + bankDy(d0j, bankJ) + 0.025;
      const b1x = xj + nxj * d1j, b1z = zj + nzj * d1j, b1y = yj + bankDy(d1j, bankJ) + 0.025;
      // kind=1 en mat_ac_track activa el micro-relieve bumpXZ del asfalto; rough=244 (~0.96) = asfalto seco mate
      asphaltMb.mat(useSurfTex ? 1 : 5, 244, 0, 0).color(tone, tone * 1.03, tone * 1.07);
      if (useSurfTex) {
        addTexturedQuad(
          asphaltMb,
          a1x, a1y, a1z, b1x, b1y, b1z, b0x, b0y, b0z, a0x, a0y, a0z,
          d1i / 4.2, segS / 4.2,
          d1j / 4.2, nextS / 4.2,
          d0j / 4.2, nextS / 4.2,
          d0i / 4.2, segS / 4.2,
        );
      } else {
        asphaltMb.quad(a1x, a1y, a1z, b1x, b1y, b1z, b0x, b0y, b0z, a0x, a0y, a0z);
      }
    };
    addRoadStrip(-roadLi, -grooveHalfI, -roadLj, -grooveHalfJ, edgeBase);
    addRoadStrip(-grooveHalfI, grooveHalfI, -grooveHalfJ, grooveHalfJ, grooveBase);
    addRoadStrip(grooveHalfI, roadRi, grooveHalfJ, roadRj, edgeBase);

    // Doble huella de goma oscura en frenadas fuertes (> 0.25)
    if (brkW > 0.25) {
      const rubberCol = [0.088 * asphLift, 0.092 * asphLift, 0.098 * asphLift];
      asphaltMb.mat(useSurfTex ? 1 : 5, 236, 0, 0).color(rubberCol[0], rubberCol[1], rubberCol[2]);
      for (const trackSide of [-1, 1]) {
        const cIn = trackSide * 0.65;
        const cOut = trackSide * 1.35;
        const dLo = Math.min(cIn, cOut);
        const dHi = Math.max(cIn, cOut);
        const a0x = xi + nxi * dLo, a0z = zi + nzi * dLo, a0y = yi + bankDy(dLo, bankI) + 0.036;
        const a1x = xi + nxi * dHi, a1z = zi + nzi * dHi, a1y = yi + bankDy(dHi, bankI) + 0.036;
        const b0x = xj + nxj * dLo, b0z = zj + nzj * dLo, b0y = yj + bankDy(dLo, bankJ) + 0.036;
        const b1x = xj + nxj * dHi, b1z = zj + nzj * dHi, b1y = yj + bankDy(dHi, bankJ) + 0.036;
        if (useSurfTex) {
          addTexturedQuad(
            asphaltMb,
            a1x, a1y, a1z, b1x, b1y, b1z, b0x, b0y, b0z, a0x, a0y, a0z,
            dHi / 4.2, segS / 4.2,
            dHi / 4.2, nextS / 4.2,
            dLo / 4.2, nextS / 4.2,
            dLo / 4.2, segS / 4.2,
          );
        } else {
          asphaltMb.quad(a1x, a1y, a1z, b1x, b1y, b1z, b0x, b0y, b0z, a0x, a0y, a0z);
        }
      }
    }

    const lineCol = useSurfTex ? [0.97, 0.97, 0.92] : [0.88, 0.88, 0.82];
    for (const side of [-1, 1]) {
      const rI = side < 0 ? roadLi : roadRi;
      const rJ = side < 0 ? roadLj : roadRj;
      addRunoffBand(
        xi, yi, zi, xj, yj, zj, nxi, nzi, nxj, nzj, side,
        rI - 0.22, rI - 0.06, rJ - 0.22, rJ - 0.06,
        lineCol,
        0.055,
        0.055,
        bankI,
        bankJ,
        asphaltMb,
        useSurfTex ? 1 : 5,
        232,
        useSurfTex ? 3.2 : 0,
        segS,
        nextS,
      );
    }

    const kerbWidth = 1.25;
    for (const side of [-1, 1]) {
      // En el tramo de boxes no dibujamos piano/grava/faldón sobre el acceso al pit lane
      if (hasPitLane && side === pitSide && isInPitSpan(segS)) continue;
      const rI = side < 0 ? roadLi : roadRi;
      const rJ = side < 0 ? roadLj : roadRj;
      const kType = kerbAt(i, side);
      let outerI = rI;
      let outerJ = rJ;
      if (kType === 1) {
        outerI = rI + kerbWidth;
        outerJ = rJ + kerbWidth;
        const colK = Math.floor(i / 6) % 2 === 0 ? kerbColA : kerbColB;
        addRunoffBand(
          xi, yi, zi, xj, yj, zj, nxi, nzi, nxj, nzj, side,
          rI, outerI, rJ, outerJ,
          colK,
          0.035,
          0.048,
          bankI,
          bankJ,
          kerbMb,
          useSurfTex ? 1 : 5,
          228,
          useSurfTex ? 2.0 : 0,
          segS,
          nextS,
        );
      } else if (kType === 2) {
        // Vértice interior pintado en azul turquesa FIA + piano interior (estilo Bus Stop)
        outerI = rI + 2.6;
        outerJ = rJ + 2.6;
        addRunoffBand(
          xi, yi, zi, xj, yj, zj, nxi, nzi, nxj, nzj, side,
          rI, rI + kerbWidth, rJ, rJ + kerbWidth,
          Math.floor(i / 6) % 2 === 0 ? kerbColA : kerbColB,
          0.035,
          0.048,
          bankI,
          bankJ,
          kerbMb,
          useSurfTex ? 1 : 5,
          228,
          useSurfTex ? 2.0 : 0,
          segS,
          nextS,
        );
        addRunoffBand(
          xi, yi, zi, xj, yj, zj, nxi, nzi, nxj, nzj, side,
          rI + kerbWidth, outerI, rJ + kerbWidth, outerJ,
          [0.10, 0.56, 0.62],
          0.032,
          0.032,
          bankI,
          bankJ,
          asphaltMb,
          useSurfTex ? 1 : 5,
          236,
          useSurfTex ? 3.8 : 0,
          segS,
          nextS,
        );
      }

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
            bankI,
            bankJ,
          );
        }
      } else if (style === "asphalt_bypass") {
        // Borde asfaltado limpio de la chicane; la vía recta de escapatoria + isleta central + guardarraíl
        // exterior los construye camping-roundabout.js en coordenadas reales de mundo (sin solapamientos)
        addRunoffBand(
          xi, yi, zi, xj, yj, zj, nxi, nzi, nxj, nzj, side,
          outerI, outerI + 2.4,
          outerJ, outerJ + 2.4,
          useSurfTex ? [0.185, 0.192, 0.200] : [0.16, 0.165, 0.172],
          0.024,
          0.024,
          bankI,
          bankJ,
          asphaltMb,
          useSurfTex ? 1 : 5,
          244,
          4.2,
          segS,
          nextS,
        );
      } else if (style === "asphalt") {
        // Escapatoria asfaltada limpia texturizada (ej. Les Combes con islote verde FIA y carril de reincorporación)
        const spanI = barI - outerI;
        const spanJ = barJ - outerJ;
        const asphEndI = outerI + spanI * 0.90;
        const asphEndJ = outerJ + spanJ * 0.90;
        addRunoffBand(
          xi, yi, zi, xj, yj, zj, nxi, nzi, nxj, nzj, side,
          outerI, asphEndI,
          outerJ, asphEndJ,
          useSurfTex ? [0.185, 0.192, 0.200] : [0.16, 0.165, 0.172],
          0.024,
          0.024,
          bankI,
          bankJ,
          asphaltMb,
          useSurfTex ? 1 : 5,
          244,
          4.2,
          segS,
          nextS,
        );
        // Línea blanca exterior de la escapatoria
        addRunoffBand(
          xi, yi, zi, xj, yj, zj, nxi, nzi, nxj, nzj, side,
          asphEndI - 0.22, asphEndI,
          asphEndJ - 0.22, asphEndJ,
          [0.86, 0.86, 0.82],
          0.036,
          0.036,
          bankI,
          bankJ,
        );
        // Franja verde estrecha hasta el guardarraíl exterior
        addRunoffBand(
          xi, yi, zi, xj, yj, zj, nxi, nzi, nxj, nzj, side,
          asphEndI, barI,
          asphEndJ, barJ,
          useSurfTex ? [0.15, 0.26, 0.08] : [0.13, 0.24, 0.09],
          0.025,
          0.025,
          bankI,
          bankJ,
          grassMb,
          useSurfTex ? 0 : 5,
          235,
          10.0,
          segS,
          nextS,
        );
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
          bankI,
          bankJ,
        );
        if (barI > gStartI + 0.1 || barJ > gStartJ + 0.1) {
          addRunoffBand(
            xi, yi, zi, xj, yj, zj, nxi, nzi, nxj, nzj, side,
            gStartI, barI, gStartJ, barJ,
            useSurfTex ? [0.76, 0.70, 0.58] : [0.54, 0.48, 0.37],
            0.025,
            0.025,
            bankI,
            bankJ,
            gravelMb,
            useSurfTex ? 0 : 5,
            240,
            5.0,
            segS,
            nextS,
          );
        }
      } else if (style === "astroturf") {
        addRunoffBand(
          xi, yi, zi, xj, yj, zj, nxi, nzi, nxj, nzj, side,
          outerI, barI, outerJ, barJ,
          [0.10, 0.33, 0.13],
          0.03,
          0.03,
          bankI,
          bankJ,
        );
      } else {
        // Césped verde estrecho texturizado (rectas rápidas e interiores de curva)
        addRunoffBand(
          xi, yi, zi, xj, yj, zj, nxi, nzi, nxj, nzj, side,
          outerI, barI, outerJ, barJ,
          useSurfTex ? [0.16, 0.27, 0.08] : [0.125, 0.215, 0.06],
          0.025,
          0.025,
          bankI,
          bankJ,
          grassMb,
          useSurfTex ? 0 : 5,
          235,
          10.0,
          segS,
          nextS,
        );
      }

      // Faldón verde exterior texturizado para enlazar suavemente con el terreno 3D esculpido
      if (style !== "asphalt_bypass") {
        addRunoffBand(
          xi, yi, zi, xj, yj, zj, nxi, nzi, nxj, nzj, side,
          barI, barI + 16.0, barJ, barJ + 16.0,
          useSurfTex ? [0.145, 0.23, 0.062] : [0.115, 0.185, 0.048],
          0.01,
          -0.55,
          bankI,
          bankJ,
          grassMb,
          useSurfTex ? 0 : 5,
          235,
          10.0,
          segS,
          nextS,
        );
      }
    }
  }

  if (useSurfTex) {
    addTexturedProceduralBatch(asphaltMb, "asphalt", 7, 1e9, set);
    addTexturedProceduralBatch(gravelMb, "gravel", 7, 1e9, set);
    addTexturedProceduralBatch(grassMb, "grass", 7, 1e9, set);
    addTexturedProceduralBatch(kerbMb, "kerb", 7, 1e9, set);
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
