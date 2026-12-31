"use strict";
/**
 * road.js - Generador de calzada asfaltada, líneas de pista, pianos y escapatorias.
 * Responsabilidad Única (SRP):
 * - Construir la cinta de asfalto principal con peraltes, marcas de frenada y líneas blancas.
 * - Delegar las bandas de arcén/grava/escapatoria y las barreras en road-barriers.js.
 */

/**
 * Construye la calzada, pianos y escapatorias laterales del circuito procedural.
 * @param {any} ctx Contexto geométrico del circuito procedural.
 * @param {any} mb MeshBuilder principal para elementos sin textura dedicada.
 * @param {any} set MeshSet destino para registrar los lotes texturizados.
 * @returns {void}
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
  const lineMb = useSurfTex ? new MeshBuilder(n * 4) : mb;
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
  const addRunoffBand = (...args) => addProceduralRunoffBand(mb, bankDy, addTexturedQuad, ...args);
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
  const kerbColC =
    Array.isArray(trk.kerbColors) && trk.kerbColors[2]
      ? trk.kerbColors[2]
      : null;
  const fiaVergeColor =
    Array.isArray(trk.fiaVergeColor) && trk.fiaVergeColor.length >= 3
      ? trk.fiaVergeColor
      : null;
  const accentA =
    Array.isArray(trk.runoffAccentColors) && trk.runoffAccentColors[0]
      ? trk.runoffAccentColors[0]
      : [0.70, 0.14, 0.13];
  const accentB =
    Array.isArray(trk.runoffAccentColors) && trk.runoffAccentColors[1]
      ? trk.runoffAccentColors[1]
      : [0.80, 0.64, 0.12];
  const aiLineArr = Array.isArray(trk.aiLine) && trk.aiLine.length === n ? trk.aiLine : null;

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
    const grooveHalfI = Math.min(roadLi, roadRi) * 0.44;
    const grooveHalfJ = Math.min(roadLj, roadRj) * 0.44;
    const rawCi = aiLineArr ? aiLineArr[i] : 0;
    const rawCj = aiLineArr ? aiLineArr[j] : 0;
    const gLi = Math.max(-roadLi + 0.55, Math.min(roadRi - 1.5, rawCi - grooveHalfI));
    const gRi = Math.min(roadRi - 0.55, Math.max(gLi + 0.9, rawCi + grooveHalfI));
    const gLj = Math.max(-roadLj + 0.55, Math.min(roadRj - 1.5, rawCj - grooveHalfJ));
    const gRj = Math.min(roadRj - 0.55, Math.max(gLj + 0.9, rawCj + grooveHalfJ));

    const addRoadStrip = (d0i, d1i, d0j, d1j, tone) => {
      const a0x = xi + nxi * d0i, a0z = zi + nzi * d0i, a0y = yi + bankDy(d0i, bankI) + 0.025;
      const a1x = xi + nxi * d1i, a1z = zi + nzi * d1i, a1y = yi + bankDy(d1i, bankI) + 0.025;
      const b0x = xj + nxj * d0j, b0z = zj + nzj * d0j, b0y = yj + bankDy(d0j, bankJ) + 0.025;
      const b1x = xj + nxj * d1j, b1z = zj + nzj * d1j, b1y = yj + bankDy(d1j, bankJ) + 0.025;
      // kind=1 en mat_ac_track activa el micro-relieve bumpXZ del asfalto; en lluvia se reduce rugosidad para reflejos
      const isWetTrack = (typeof GAME !== "undefined" && GAME && GAME.weather === "wet") || (typeof window !== "undefined" && window.__weather === "wet");
      const asphRough = isWetTrack ? 96 : 244;
      const wetTint = isWetTrack ? 0.72 : 1.0;
      asphaltMb.mat(useSurfTex ? 1 : 5, asphRough, 0, 0).color(tone * wetTint, tone * 1.03 * wetTint, tone * 1.07 * wetTint);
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
    addRoadStrip(-roadLi, gLi, -roadLj, gLj, edgeBase);
    addRoadStrip(gLi, gRi, gLj, gRj, grooveBase);
    addRoadStrip(gRi, roadRi, gRj, roadRj, edgeBase);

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

    // Líneas blancas laterales de límite de pista con textura desgastada (u=0..1 en ancho)
    for (const side of [-1, 1]) {
      const rI = side < 0 ? roadLi : roadRi;
      const rJ = side < 0 ? roadLj : roadRj;
      const hasKerb = kerbAt(i, side) >= 1;
      const lineWave = 0.88 + 0.08 * Math.sin(i * 0.61 + side * 1.7) + 0.04 * Math.cos(i * 1.73);
      const wearDark = 1.0 - brkW * 0.14 - (hasKerb ? 0.12 : 0.0);
      const lTone = (useSurfTex ? 0.94 : 0.84) * lineWave * wearDark;
      const dInI = rI - 0.24, dOutI = rI - 0.05;
      const dInJ = rJ - 0.24, dOutJ = rJ - 0.05;
      if (useSurfTex) {
        const ax = xi + nxi * side * dInI, az = zi + nzi * side * dInI;
        const bx = xj + nxj * side * dInJ, bz = zj + nzj * side * dInJ;
        const cx = xj + nxj * side * dOutJ, cz = zj + nzj * side * dOutJ;
        const dx = xi + nxi * side * dOutI, dz = zi + nzi * side * dOutI;
        const ayIn = yi + bankDy(side * dInI, bankI) + 0.055;
        const ayOut = yi + bankDy(side * dOutI, bankI) + 0.055;
        const byIn = yj + bankDy(side * dInJ, bankJ) + 0.055;
        const byOut = yj + bankDy(side * dOutJ, bankJ) + 0.055;
        const vI = segS / 5.5, vJ = nextS / 5.5;
        lineMb.mat(1, 238, 0, 0).color(lTone, lTone, lTone * 0.95);
        if (side > 0) {
          addTexturedQuad(lineMb, ax, ayIn, az, dx, ayOut, dz, cx, byOut, cz, bx, byIn, bz, 0, vI, 1, vI, 1, vJ, 0, vJ);
        } else {
          addTexturedQuad(lineMb, ax, ayIn, az, bx, byIn, bz, cx, byOut, cz, dx, ayOut, dz, 0, vI, 0, vJ, 1, vJ, 1, vI);
        }
      } else {
        addRunoffBand(
          xi, yi, zi, xj, yj, zj, nxi, nzi, nxj, nzj, side,
          dInI, dOutI, dInJ, dOutJ,
          [lTone, lTone, lTone * 0.95],
          0.055, 0.055, bankI, bankJ,
          mb, 5, 232, 0, segS, nextS,
        );
      }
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
      if (kType >= 1 && typeof addProceduralSteppedKerb === "function") {
        const res = addProceduralSteppedKerb(
          {
            i, side, kType, rI, rJ,
            xi, yi, zi, xj, yj, zj,
            nxi, nzi, nxj, nzj,
            bankI, bankJ, kerbColA, kerbColB, kerbColC, fiaVergeColor,
            kerbMb, asphaltMb, useSurfTex, segS, nextS,
          },
          addRunoffBand,
        );
        outerI = res.outerI;
        outerJ = res.outerJ;
      } else if (kType === 1) {
        outerI = rI + kerbWidth;
        outerJ = rJ + kerbWidth;
        const colK = Math.floor(i / 6) % 2 === 0 ? kerbColA : kerbColB;
        addRunoffBand(
          xi, yi, zi, xj, yj, zj, nxi, nzi, nxj, nzj, side,
          rI, outerI, rJ, outerJ,
          colK, 0.035, 0.048, bankI, bankJ,
          kerbMb, useSurfTex ? 1 : 5, 228, useSurfTex ? 2.0 : 0, segS, nextS,
        );
      }

      const barI = Math.max(outerI + 0.5, barEdgeAt(i, side));
      const barJ = Math.max(outerJ + 0.5, barEdgeAt(j, side));
      const style = runoffStyleAt(i, side);

      if (style === "asphalt_striped") {
        // Escapatoria asfaltada estilo Eau Rouge / Raidillon / Bus Stop con textura de asfalto desgastado
        const spanI = barI - outerI;
        const spanJ = barJ - outerJ;
        const wTone = 0.90 + 0.08 * Math.sin(i * 0.51 + side);
        const stripes = [
          [0.0, 0.12, [0.19 * wTone, 0.20 * wTone, 0.21 * wTone]],
          [0.12, 0.34, [accentA[0] * wTone, accentA[1] * wTone, accentA[2] * wTone]],
          [0.34, 0.50, [0.19 * wTone, 0.20 * wTone, 0.21 * wTone]],
          [0.50, 0.72, [accentB[0] * wTone, accentB[1] * wTone, accentB[2] * wTone]],
          [0.72, 0.88, [accentA[0] * wTone, accentA[1] * wTone, accentA[2] * wTone]],
          [0.88, 1.0, [0.15 * wTone, 0.25 * wTone, 0.12 * wTone]],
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
            asphaltMb,
            useSurfTex ? 1 : 5,
            242,
            useSurfTex ? 4.2 : 0,
            segS,
            nextS,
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
    addTexturedProceduralBatch(lineMb, "track_line", 7, 1e9, set);
  }
}
