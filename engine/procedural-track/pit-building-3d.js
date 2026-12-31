"use strict";
/**
 * pit-building-3d.js - Geometría 3D del edificio de boxes con garajes huecos y galería VIP.
 * Responsabilidad Única (SRP):
 * - Construir los módulos 3D de boxes (garajes de 5 caras, puertas, rótulos y planta superior VIP).
 * - Adaptar el edificio tanto a circuitos procedurales como híbridos/GLB en un solo lote texturizado.
 */

/**
 * Construye el edificio de boxes texturizado 3D a lo largo del pit lane del circuito.
 * @param {any} trk Especificación hidratada del circuito.
 * @param {any} fallbackSet MeshSet de respaldo si no hay pipeline texturizado disponible.
 * @param {any} [modelParams] Parámetros dimensionales opcionales del catálogo de edificios.
 * @returns {boolean} True si se construyó y registró el edificio; false en caso contrario.
 */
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

  const catalog =
    typeof window !== "undefined" && Array.isArray(window.PIT_BUILDING_MODELS)
      ? window.PIT_BUILDING_MODELS
      : [];
  const catModel = catalog.find((m) => m && m.id === (trk.pitBuildingModel || "standard_pit_building"));
  const p = {
    ...((catModel && catModel.params) || {}),
    ...(trk.pitBuildingParams && typeof trk.pitBuildingParams === "object" ? trk.pitBuildingParams : {}),
    ...(modelParams || {}),
  };
  const surfacesUrl = (catModel && catModel.surfacesTexture) || "models/pit-buildings/pit_garage_surfaces.jpg";

  const side = pit.side < 0 ? -1 : 1;
  const s0 = Math.min(pit.bldS0, pit.bldS1);
  const s1 = Math.max(pit.bldS0, pit.bldS1);
  const totalLen = s1 - s0;
  if (totalLen < 20) return false;

  const dFront = Math.abs(pit.bldD0);
  const dBack = Math.max(dFront + 11, Math.abs(pit.bldD1));
  const roomDepth = p.roomDepthM || 9.6;
  const dRoomBack = Math.min(dBack - 1.2, dFront + roomDepth);
  const apronD = Math.max(12, Math.abs(pit.outerD || dFront - 3));
  const nBays = Math.max(8, pit.nBays || p.nBays || 28);
  const bayLen = totalLen / nBays;
  const hGar = p.hGarage || 4.3;
  const hFasciaTop = p.hFirstFloor || 5.45;
  const hSlabTop = hFasciaTop + 0.36;
  const upperFloors = Math.max(1, p.upperFloors || 1);
  const hRoofTop = p.hTotal || (upperFloors >= 2 ? 14.2 : 9.9);
  const hFloor2Base = upperFloors >= 2 ? (p.hSecondFloor || (hSlabTop + (hRoofTop - hSlabTop) * 0.48)) : hRoofTop;
  const hVipTop = upperFloors >= 2 ? hFloor2Base - 0.95 : hRoofTop - 0.55;
  const hTopGalleryTop = hRoofTop - 0.45;
  const cladCol = p.claddingColor || [0.24, 0.25, 0.28];
  const roofCol = p.roofColor || [0.89, 0.91, 0.93];
  const upPilCol = p.upperPillarColor || [0.84, 0.86, 0.89];
  const accentCores = p.accentCores && p.accentCores.everyBays > 0 ? p.accentCores : null;
  const gableRoof = !!p.gableRoof;
  const gableRise = p.gableRiseM || 1.6;
  const slantedFacade = !!p.slantedFacade;
  const podiumOverhang = !!p.podiumOverhang;
  const pilHalf = 0.44;
  const dPillarBack = dFront + 0.90;
  const hasFlatY = Number.isFinite(pit.flatGroundY);
  const flatY = hasFlatY ? pit.flatGroundY : 0;
  const floorLift = hasFlatY ? 0.014 : 0.062;
  const apronLift = hasFlatY ? 0.010 : 0.060;

  const mb = new MeshBuilder(1 << 15);
  const mbLit = new MeshBuilder(4096);
  const posA = new Float64Array(5);
  const posB = new Float64Array(5);

  const ptAt = (sVal, dAbs, yOff, outPos) => {
    trackPos(sVal, side * dAbs, outPos);
    const baseY = hasFlatY ? flatY : outPos[1];
    return [outPos[0], baseY + yOff, outPos[2]];
  };

  const uvBackWall  = [[0.003, 0.247], [0.497, 0.247], [0.497, 0.003], [0.003, 0.003]];
  const uvLeftWall  = [[0.503, 0.247], [0.997, 0.247], [0.997, 0.003], [0.503, 0.003]];
  const uvRightWall = [[0.003, 0.497], [0.497, 0.497], [0.497, 0.253], [0.003, 0.253]];
  const uvFloor     = [[0.503, 0.497], [0.810, 0.497], [0.810, 0.253], [0.503, 0.253]];
  const uvCeiling   = [[0.815, 0.497], [0.997, 0.497], [0.997, 0.253], [0.815, 0.253]];
  const uvShutter   = [[0.510, 0.745], [0.810, 0.745], [0.810, 0.505], [0.510, 0.505]];
  const uvVipGlass  = [[0.002, 0.748], [0.498, 0.748], [0.498, 0.502], [0.002, 0.502]];
  const uvConcrete  = [[0.825, 0.640], [0.995, 0.640], [0.995, 0.505], [0.825, 0.505]];
  const uvDarkCorn  = [[0.825, 0.748], [0.995, 0.748], [0.995, 0.650], [0.825, 0.650]];

  // Pilares únicos entre garajes (sin caras interiores duplicadas)
  mb.mat(0, 185, 12, 0).color(1, 1, 1, 1);
  for (let pIdx = 0; pIdx <= nBays; pIdx++) {
    const sDiv = s0 + pIdx * bayLen;
    const ps0 = pIdx === 0 ? s0 : sDiv - pilHalf;
    const ps1 = pIdx === nBays ? s1 : sDiv + pilHalf;
    trackPos(sDiv, side * dFront, posA);
    const tx = posA[3], tz = posA[4];
    const toTrackNx = side * tz, toTrackNz = -side * tx;

    const f0 = ptAt(ps0, dFront, -1.5, posA), f1 = ptAt(ps1, dFront, -1.5, posB);
    const f2 = ptAt(ps1, dFront, hGar, posB), f3 = ptAt(ps0, dFront, hGar, posA);
    const r0 = ptAt(ps0, dPillarBack, -1.5, posA), r1 = ptAt(ps1, dPillarBack, -1.5, posB);
    const r2 = ptAt(ps1, dPillarBack, hGar, posB), r3 = ptAt(ps0, dPillarBack, hGar, posA);
    _addPaddockQuadChecked(mb, f0, f1, f2, f3, uvConcrete[0], uvConcrete[1], uvConcrete[2], uvConcrete[3], toTrackNx, 0, toTrackNz);
    _addPaddockQuadChecked(mb, r1, r0, r3, r2, uvConcrete[0], uvConcrete[1], uvConcrete[2], uvConcrete[3], -toTrackNx, 0, -toTrackNz);
    if (pIdx > 0) {
      _addPaddockQuadChecked(mb, r0, f0, f3, r3, uvConcrete[0], uvConcrete[1], uvConcrete[2], uvConcrete[3], -tx, 0, -tz);
    }
    if (pIdx < nBays) {
      _addPaddockQuadChecked(mb, f1, r1, r2, f2, uvConcrete[0], uvConcrete[1], uvConcrete[2], uvConcrete[3], tx, 0, tz);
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
    const sOpenL = side > 0 ? sOpen1 : sOpen0;
    const sOpenR = side > 0 ? sOpen0 : sOpen1;
    const sBayL = side > 0 ? sb1 : sb0;
    const sBayR = side > 0 ? sb0 : sb1;
    const inLeftNx = side > 0 ? -tx : tx;
    const inLeftNz = side > 0 ? -tz : tz;

    mb.mat(0, 185, 12, 0).color(1, 1, 1, 1);

    if (dFront > apronD + 0.05) {
      const ap0 = ptAt(sb0, apronD, apronLift, posA);
      const ap1 = ptAt(sb1, apronD, apronLift, posB);
      const ap2 = ptAt(sb1, dFront, apronLift, posB);
      const ap3 = ptAt(sb0, dFront, apronLift, posA);
      _addPaddockQuadChecked(mb, ap0, ap1, ap2, ap3, uvConcrete[0], uvConcrete[1], uvConcrete[2], uvConcrete[3], 0, 1, 0);
    }

    const isClosed = b === 0 || b === 7 || b === 15 || b === 22 || b === nBays - 1;
    if (isClosed) {
      const sh0 = ptAt(sOpenL, dPillarBack, apronLift, posA);
      const sh1 = ptAt(sOpenR, dPillarBack, apronLift, posB);
      const sh2 = ptAt(sOpenR, dPillarBack, hGar, posB);
      const sh3 = ptAt(sOpenL, dPillarBack, hGar, posA);
      _addPaddockQuadChecked(mb, sh0, sh1, sh2, sh3, uvShutter[0], uvShutter[1], uvShutter[2], uvShutter[3], toTrackNx, 0, toTrackNz);

      const th0 = ptAt(sOpen0, dFront, floorLift, posA), th1 = ptAt(sOpen1, dFront, floorLift, posB);
      const th2 = ptAt(sOpen1, dPillarBack, floorLift, posB), th3 = ptAt(sOpen0, dPillarBack, floorLift, posA);
      _addPaddockQuadChecked(mb, th0, th1, th2, th3, uvConcrete[0], uvConcrete[1], uvConcrete[2], uvConcrete[3], 0, 1, 0);

      const sf0 = ptAt(sOpen0, dFront, hGar, posA), sf1 = ptAt(sOpen1, dFront, hGar, posB);
      const sf2 = ptAt(sOpen1, dPillarBack, hGar, posB), sf3 = ptAt(sOpen0, dPillarBack, hGar, posA);
      _addPaddockQuadChecked(mb, sf0, sf1, sf2, sf3, uvConcrete[0], uvConcrete[1], uvConcrete[2], uvConcrete[3], 0, -1, 0);
    } else {
      // CUBO HUECO 3D REAL DE 5 CARAS
      mb.mat(0, 175, 16, 0).color(1.18, 1.18, 1.20, 1);

      // CARA 1: SUELO EPOXI
      const flFL = ptAt(sOpenL, dFront, floorLift, posA);
      const flFR = ptAt(sOpenR, dFront, floorLift, posB);
      const flBR = ptAt(sOpenR, dRoomBack, floorLift, posB);
      const flBL = ptAt(sOpenL, dRoomBack, floorLift, posA);
      _addPaddockQuadChecked(mb, flFL, flFR, flBR, flBL, uvFloor[0], uvFloor[1], uvFloor[2], uvFloor[3], 0, 1, 0);

      // CARA 2: TECHO INDUSTRIAL
      const ceFL = ptAt(sOpenL, dFront, hGar, posA);
      const ceFR = ptAt(sOpenR, dFront, hGar, posB);
      const ceBR = ptAt(sOpenR, dRoomBack, hGar, posB);
      const ceBL = ptAt(sOpenL, dRoomBack, hGar, posA);
      _addPaddockQuadChecked(mb, ceFL, ceFR, ceBR, ceBL, uvCeiling[0], uvCeiling[1], uvCeiling[2], uvCeiling[3], 0, -1, 0);

      // CARA 3: PARED LATERAL IZQUIERDA (herramientas)
      const lwFB = ptAt(sOpenL, dPillarBack, floorLift, posA);
      const lwBB = ptAt(sOpenL, dRoomBack, floorLift, posB);
      const lwBT = ptAt(sOpenL, dRoomBack, hGar, posB);
      const lwFT = ptAt(sOpenL, dPillarBack, hGar, posA);
      _addPaddockQuadChecked(mb, lwFB, lwBB, lwBT, lwFT, uvLeftWall[0], uvLeftWall[1], uvLeftWall[2], uvLeftWall[3], inLeftNx, 0, inLeftNz);

      // CARA 4: PARED LATERAL DERECHA (neumáticos slick)
      const rwBB = ptAt(sOpenR, dRoomBack, floorLift, posA);
      const rwFB = ptAt(sOpenR, dPillarBack, floorLift, posB);
      const rwFT = ptAt(sOpenR, dPillarBack, hGar, posB);
      const rwBT = ptAt(sOpenR, dRoomBack, hGar, posA);
      _addPaddockQuadChecked(mb, rwBB, rwFB, rwFT, rwBT, uvRightWall[0], uvRightWall[1], uvRightWall[2], uvRightWall[3], -inLeftNx, 0, -inLeftNz);

      // CARA 5: PARED DE FONDO (telemetría + alerón carbono)
      const bwBL = ptAt(sOpenL, dRoomBack, floorLift, posA);
      const bwBR = ptAt(sOpenR, dRoomBack, floorLift, posB);
      const bwTR = ptAt(sOpenR, dRoomBack, hGar, posB);
      const bwTL = ptAt(sOpenL, dRoomBack, hGar, posA);
      _addPaddockQuadChecked(mb, bwBL, bwBR, bwTR, bwTL, uvBackWall[0], uvBackWall[1], uvBackWall[2], uvBackWall[3], toTrackNx, 0, toTrackNz);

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

    // Rótulo oficial de escudería GT3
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
    _addPaddockQuadChecked(mb, fa0, fa1, fa2, fa3, [uA, vBot], [uB, vBot], [uB, vTop], [uA, vTop], toTrackNx, 0, toTrackNz);
    const fb0 = ptAt(sb0, dFront, hGar, posA), fb1 = ptAt(sb1, dFront, hGar, posB);
    const fBase0 = ptAt(sb0, dFascia, hGar, posA), fBase1 = ptAt(sb1, dFascia, hGar, posB);
    _addPaddockQuadChecked(mb, fBase0, fBase1, fb1, fb0, uvDarkCorn[0], uvDarkCorn[1], uvDarkCorn[2], uvDarkCorn[3], 0, -1, 0);

    // Terraza VIP Paddock Club + barandilla con espesor 3D real
    const dTerrace = dFront - 1.45;
    const ts0 = ptAt(sb0, dTerrace, hFasciaTop, posA), ts1 = ptAt(sb1, dTerrace, hFasciaTop, posB);
    const ts2 = ptAt(sb1, dTerrace, hSlabTop, posB), ts3 = ptAt(sb0, dTerrace, hSlabTop, posA);
    const tb0 = ptAt(sb0, dFascia, hFasciaTop, posA), tb1 = ptAt(sb1, dFascia, hFasciaTop, posB);
    const tt0 = ptAt(sb0, dFront + 0.35, hSlabTop, posA), tt1 = ptAt(sb1, dFront + 0.35, hSlabTop, posB);
    _addPaddockQuadChecked(mb, ts0, ts1, ts2, ts3, uvConcrete[0], uvConcrete[1], uvConcrete[2], uvConcrete[3], toTrackNx, 0, toTrackNz);
    _addPaddockQuadChecked(mb, ts0, ts1, tb1, tb0, uvConcrete[0], uvConcrete[1], uvConcrete[2], uvConcrete[3], 0, -1, 0);
    _addPaddockQuadChecked(mb, ts3, ts2, tt1, tt0, uvConcrete[0], uvConcrete[1], uvConcrete[2], uvConcrete[3], 0, 1, 0);

    const dBalF = dTerrace + 0.10;
    const dBalB = dTerrace + 0.24;
    const hBalTop = hSlabTop + 0.92;
    const bf0 = ptAt(sBayL, dBalF, hSlabTop, posA), bf1 = ptAt(sBayR, dBalF, hSlabTop, posB);
    const bf2 = ptAt(sBayR, dBalF, hBalTop, posB), bf3 = ptAt(sBayL, dBalF, hBalTop, posA);
    const bb0 = ptAt(sBayL, dBalB, hSlabTop, posA), bb1 = ptAt(sBayR, dBalB, hSlabTop, posB);
    const bb2 = ptAt(sBayR, dBalB, hBalTop, posB), bb3 = ptAt(sBayL, dBalB, hBalTop, posA);
    _addPaddockQuadChecked(mb, bf0, bf1, bf2, bf3, uvVipGlass[0], uvVipGlass[1], [0.498, 0.62], [0.002, 0.62], toTrackNx, 0, toTrackNz);
    _addPaddockQuadChecked(mb, bb1, bb0, bb3, bb2, uvVipGlass[0], uvVipGlass[1], [0.498, 0.62], [0.002, 0.62], -toTrackNx, 0, -toTrackNz);
    _addPaddockQuadChecked(mb, bf3, bf2, bb2, bb3, uvConcrete[0], uvConcrete[1], uvConcrete[2], uvConcrete[3], 0, 1, 0);

    // Fachada superior VIP Paddock Club (Planta 1 — recta o acristalada inclinada hacia pista estilo Monza)
    const dVip = dFront + 0.35;
    const dVipTop = slantedFacade ? dFront - 0.95 : dVip;
    const vp0 = ptAt(sBayL, dVip, hSlabTop, posA);
    const vp1 = ptAt(sBayR, dVip, hSlabTop, posB);
    const vp2 = ptAt(sBayR, dVipTop, hVipTop, posB);
    const vp3 = ptAt(sBayL, dVipTop, hVipTop, posA);
    _addPaddockQuadChecked(mb, vp0, vp1, vp2, vp3, uvVipGlass[0], uvVipGlass[1], uvVipGlass[2], uvVipGlass[3], toTrackNx, slantedFacade ? -0.25 : 0, toTrackNz);

    if (upperFloors >= 2) {
      // Banda metálica entre Planta 1 y Planta 2 + galería abierta superior con pilares claros
      const dBand = slantedFacade ? dFront - 1.15 : dFront - 0.45;
      mbLit.mat(5, 210, 20, 0).color(cladCol[0], cladCol[1], cladCol[2], 1);
      const b0 = ptAt(sb0, dBand, hVipTop, posA), b1 = ptAt(sb1, dBand, hVipTop, posB);
      const b2 = ptAt(sb1, dBand, hFloor2Base, posB), b3 = ptAt(sb0, dBand, hFloor2Base, posA);
      _addPaddockQuadChecked(mbLit, b0, b1, b2, b3, [0, 0], [1, 0], [1, 1], [0, 1], toTrackNx, 0, toTrackNz);
      const bIn0 = ptAt(sb0, dVip + 0.8, hFloor2Base, posA), bIn1 = ptAt(sb1, dVip + 0.8, hFloor2Base, posB);
      _addPaddockQuadChecked(mbLit, b3, b2, bIn1, bIn0, [0, 0], [1, 0], [1, 1], [0, 1], 0, 1, 0);

      // Barandilla de la terraza superior (Planta 2: aluminio claro en fachada inclinada, oscura en estándar)
      const hR2 = hFloor2Base + 1.05;
      const r20 = ptAt(sb0, dBand + 0.08, hFloor2Base, posA), r21 = ptAt(sb1, dBand + 0.08, hFloor2Base, posB);
      const r22 = ptAt(sb1, dBand + 0.08, hR2, posB), r23 = ptAt(sb0, dBand + 0.08, hR2, posA);
      mbLit.mat(5, 195, 30, 0).color(slantedFacade ? 0.78 : 0.16, slantedFacade ? 0.80 : 0.17, slantedFacade ? 0.84 : 0.19, 1);
      _addPaddockQuadChecked(mbLit, r20, r21, r22, r23, [0, 0], [1, 0], [1, 1], [0, 1], toTrackNx, 0, toTrackNz);

      // Fondo acristalado de la 3ª planta (inclinado en estilo Monza)
      const dVip2 = slantedFacade ? dFront + 0.45 : dFront + 1.65;
      const dVip2Top = slantedFacade ? dFront - 0.85 : dVip2;
      const v20 = ptAt(sBayL, dVip2, hFloor2Base, posA), v21 = ptAt(sBayR, dVip2, hFloor2Base, posB);
      const v22 = ptAt(sBayR, dVip2Top, hTopGalleryTop, posB), v23 = ptAt(sBayL, dVip2Top, hTopGalleryTop, posA);
      _addPaddockQuadChecked(mb, v20, v21, v22, v23, uvVipGlass[0], uvVipGlass[1], uvVipGlass[2], uvVipGlass[3], toTrackNx, slantedFacade ? -0.22 : 0, toTrackNz);

      // Pilares claros verticales en ritmo regular en la galería de 3ª planta
      mbLit.mat(5, 190, 20, 0).color(upPilCol[0], upPilCol[1], upPilCol[2], 1);
      for (const sPil of [sb0 + 0.25, sbMid]) {
        const pBot = ptAt(sPil, dBand + 0.12, hFloor2Base, posA);
        mbLit.cyl(pBot[0], pBot[1], pBot[2], 0.13, pBot[1] + (hTopGalleryTop - hFloor2Base), 0.13, 6, false, false);
      }

      // Núcleos verticales rojo ladrillo característicos cada N garajes (suben hasta 3ª planta)
      if (accentCores && (b === 0 || b % accentCores.everyBays === 0)) {
        const cw = Math.min(bayLen * 0.45, accentCores.widthM || 3.4);
        const cs0 = sb0 - cw * 0.15, cs1 = cs0 + cw;
        const cdF = dFront - (accentCores.protrudeM || 0.65);
        const cdB = dFront + 0.65;
        const cc = accentCores.color || [0.58, 0.14, 0.11];
        mbLit.mat(5, 225, 0, 0).color(cc[0], cc[1], cc[2], 1);
        const c0 = ptAt(cs0, cdF, 0, posA), c1 = ptAt(cs1, cdF, 0, posB);
        const c2 = ptAt(cs1, cdF, hFloor2Base + 0.1, posB), c3 = ptAt(cs0, cdF, hFloor2Base + 0.1, posA);
        const cb0 = ptAt(cs0, cdB, 0, posA), cb1 = ptAt(cs1, cdB, 0, posB);
        const cb2 = ptAt(cs1, cdB, hFloor2Base + 0.1, posB), cb3 = ptAt(cs0, cdB, hFloor2Base + 0.1, posA);
        _addPaddockQuadChecked(mbLit, c0, c1, c2, c3, [0, 0], [1, 0], [1, 1], [0, 1], toTrackNx, 0, toTrackNz);
        _addPaddockQuadChecked(mbLit, cb0, c0, c3, cb3, [0, 0], [1, 0], [1, 1], [0, 1], -tx, 0, -tz);
        _addPaddockQuadChecked(mbLit, c1, cb1, cb2, c2, [0, 0], [1, 0], [1, 1], [0, 1], tx, 0, tz);
      }
    }

    // Cornisa superior y cubierta (usa roofCol real en cubiertas claras/planas o a dos aguas)
    const dRoofFront = slantedFacade ? dFront - 2.15 : dFront - 1.55;
    const hCornBase = upperFloors >= 2 ? hTopGalleryTop : hVipTop;
    const rf0 = ptAt(sb0, dRoofFront, hCornBase, posA), rf1 = ptAt(sb1, dRoofFront, hCornBase, posB);
    const rf2 = ptAt(sb1, dRoofFront, hRoofTop, posB), rf3 = ptAt(sb0, dRoofFront, hRoofTop, posA);
    const rv0 = ptAt(sb0, dVip, hCornBase, posA), rv1 = ptAt(sb1, dVip, hCornBase, posB);
    const rb2 = ptAt(sb1, dBack, hRoofTop, posB), rb3 = ptAt(sb0, dBack, hRoofTop, posA);
    if (slantedFacade) {
      mbLit.mat(5, 200, 18, 0).color(roofCol[0], roofCol[1], roofCol[2], 1);
      _addPaddockQuadChecked(mbLit, rf0, rf1, rf2, rf3, [0, 0], [1, 0], [1, 1], [0, 1], toTrackNx, 0, toTrackNz);
      _addPaddockQuadChecked(mbLit, rf0, rf1, rv1, rv0, [0, 0], [1, 0], [1, 1], [0, 1], 0, -1, 0);
      _addPaddockQuadChecked(mbLit, rf3, rf2, rb2, rb3, [0, 0], [1, 0], [1, 1], [0, 1], 0, 1, 0);
    } else {
      _addPaddockQuadChecked(mb, rf0, rf1, rf2, rf3, uvDarkCorn[0], uvDarkCorn[1], uvDarkCorn[2], uvDarkCorn[3], toTrackNx, 0, toTrackNz);
      _addPaddockQuadChecked(mb, rf0, rf1, rv1, rv0, uvDarkCorn[0], uvDarkCorn[1], uvDarkCorn[2], uvDarkCorn[3], 0, -1, 0);
      if (gableRoof) {
        const dMidRoof = (dRoofFront + dBack) * 0.5;
        const hRidge = hRoofTop + gableRise;
        const rm0 = ptAt(sb0, dMidRoof, hRidge, posA), rm1 = ptAt(sb1, dMidRoof, hRidge, posB);
        mbLit.mat(5, 220, 0, 0).color(roofCol[0], roofCol[1], roofCol[2], 1);
        _addPaddockQuadChecked(mbLit, rf3, rf2, rm1, rm0, [0, 0], [1, 0], [1, 1], [0, 1], toTrackNx * 0.25, 0.96, toTrackNz * 0.25);
        _addPaddockQuadChecked(mbLit, rm0, rm1, rb2, rb3, [0, 0], [1, 0], [1, 1], [0, 1], -toTrackNx * 0.25, 0.96, -toTrackNz * 0.25);
      } else {
        _addPaddockQuadChecked(mb, rf3, rf2, rb2, rb3, uvDarkCorn[0], uvDarkCorn[1], uvDarkCorn[2], uvDarkCorn[3], 0, 1, 0);
      }
    }

    // Fachada trasera exterior hacia el paddock (con cimentación -6 m para asentarse siempre en ladera)
    const bk0 = ptAt(sb0, dBack, -6.0, posA), bk1 = ptAt(sb1, dBack, -6.0, posB);
    const bkMid1 = ptAt(sb1, dBack, hSlabTop, posB), bkMid0 = ptAt(sb0, dBack, hSlabTop, posA);
    const bkTop1 = ptAt(sb1, dBack, hRoofTop, posB), bkTop0 = ptAt(sb0, dBack, hRoofTop, posA);
    _addPaddockQuadChecked(mb, bk1, bk0, bkMid0, bkMid1, uvConcrete[0], uvConcrete[1], uvConcrete[2], uvConcrete[3], -toTrackNx, 0, -toTrackNz);
    _addPaddockQuadChecked(mb, bkMid1, bkMid0, bkTop0, bkTop1, uvVipGlass[0], uvVipGlass[1], uvVipGlass[2], uvVipGlass[3], -toTrackNx, 0, -toTrackNz);

    // Percha aérea de pistolas neumáticas (Pit Boom)
    if (!isClosed && b % 2 === 1 && typeof mbLit.tube === "function") {
      const boomBase = ptAt(sbMid, dFront - 0.05, hGar - 0.16, posA);
      const boomTip = ptAt(sbMid, dFront - 2.65, hGar - 0.16, posB);
      mbLit.mat(5, 160, 50, 0).color(0.20, 0.22, 0.27, 1);
      mbLit.tube([boomBase, boomTip], 0.07, 6, true);
    }
  }

  for (const [sEnd, dirSign] of [[s0, -1], [s1, 1]]) {
    trackPos(sEnd, side * dFront, posA);
    const etx = posA[3] * dirSign, etz = posA[4] * dirSign;
    const e0 = ptAt(sEnd, dFront - 0.14, -6.0, posA);
    const e1 = ptAt(sEnd, dBack, -6.0, posB);
    const e2 = ptAt(sEnd, dBack, hRoofTop, posB);
    const e3 = ptAt(sEnd, dFront - 0.14, hRoofTop, posA);
    _addPaddockQuadChecked(mb, e0, e1, e2, e3, uvConcrete[0], uvConcrete[1], uvConcrete[2], uvConcrete[3], etx, 0, etz);
  }

  // Podio colgante icónico estilo Monza: platillo circular blanco suspendido + barandilla blanca + paneles traseros
  if (podiumOverhang) {
    const sPod = Number.isFinite(p.podiumS) ? p.podiumS : s0 + totalLen * 0.44;
    const dWall = Math.max(8.0, Math.abs(pit.wallD || dFront - 14.0));
    const dPodTip = Math.max(dWall + 0.5, dFront - 15.0);
    const yPodFloor = hSlabTop + 0.55;
    const podHalfW = 2.8;
    const pStart = ptAt(sPod, dFront - 0.5, yPodFloor, posA);
    const pTip = ptAt(sPod, dPodTip, yPodFloor, posB);
    // Pasarela estructural suspendida blanca/plata sobre el pit lane
    mbLit.mat(5, 195, 22, 0).color(0.88, 0.89, 0.91, 1);
    const br0 = ptAt(sPod - podHalfW, dFront, yPodFloor, posA), br1 = ptAt(sPod + podHalfW, dFront, yPodFloor, posB);
    const br2 = ptAt(sPod + podHalfW, dPodTip, yPodFloor, posB), br3 = ptAt(sPod - podHalfW, dPodTip, yPodFloor, posA);
    const bt0 = ptAt(sPod - podHalfW, dFront, yPodFloor - 0.52, posA), bt1 = ptAt(sPod + podHalfW, dFront, yPodFloor - 0.52, posB);
    const bt2 = ptAt(sPod + podHalfW, dPodTip, yPodFloor - 0.52, posB), bt3 = ptAt(sPod - podHalfW, dPodTip, yPodFloor - 0.52, posA);
    _addPaddockQuadChecked(mbLit, br0, br1, br2, br3, [0, 0], [1, 0], [1, 1], [0, 1], 0, 1, 0);
    _addPaddockQuadChecked(mbLit, bt3, bt2, bt1, bt0, [0, 0], [1, 0], [1, 1], [0, 1], 0, -1, 0);
    // Platillo circular escalonado blanco + anillo de barandilla perimetral blanco
    mbLit.mat(5, 190, 20, 0).color(0.90, 0.91, 0.93, 1);
    mbLit.cyl(pTip[0], pTip[1] - 0.62, pTip[2], 5.2, pTip[1] + 0.16, 5.4, 22, true, true);
    mbLit.mat(5, 175, 25, 0).color(0.24, 0.26, 0.30, 1);
    mbLit.cyl(pTip[0], pTip[1] - 0.88, pTip[2], 3.8, pTip[1] - 0.60, 4.8, 18, true, false);
    mbLit.mat(5, 190, 20, 0).color(0.92, 0.93, 0.95, 1);
    for (let k = 0; k < 12; k++) {
      const ang = (k * Math.PI * 2) / 12;
      mbLit.cyl(pTip[0] + Math.cos(ang) * 5.15, pTip[1] + 0.12, pTip[2] + Math.sin(ang) * 5.15, 0.06, pTip[1] + 1.25, 0.06, 5, false, false);
    }
    mbLit.cyl(pTip[0], pTip[1] + 1.15, pTip[2], 5.22, pTip[1] + 1.28, 5.22, 22, false, false);
    // Dos paneles verticales blancos translúcidos característicos sobre el podio de Monza
    mbLit.mat(5, 185, 15, 0).color(0.93, 0.94, 0.96, 1);
    for (const sOff of [-1.7, 1.7]) {
      const pa0 = ptAt(sPod + sOff - 1.35, dPodTip + 1.2, yPodFloor + 0.15, posA);
      const pa1 = ptAt(sPod + sOff + 1.35, dPodTip + 1.2, yPodFloor + 0.15, posB);
      const pa2 = ptAt(sPod + sOff + 1.35, dPodTip + 1.2, yPodFloor + 4.35, posB);
      const pa3 = ptAt(sPod + sOff - 1.35, dPodTip + 1.2, yPodFloor + 4.35, posA);
      _addPaddockQuadChecked(mbLit, pa0, pa1, pa2, pa3, [0, 0], [1, 0], [1, 1], [0, 1], 0, 0, 1);
    }
    // Pabellón superior blanco de Dirección de Carrera en el extremo del edificio de boxes (estilo Monza)
    const pavS0 = s1 - Math.min(48, totalLen * 0.22), pavS1 = s1 - 4;
    const pv0 = ptAt(pavS0, dFront + 1.2, hRoofTop, posA), pv1 = ptAt(pavS1, dFront + 1.2, hRoofTop, posB);
    const pv2 = ptAt(pavS1, dFront + 1.2, hRoofTop + 4.2, posB), pv3 = ptAt(pavS0, dFront + 1.2, hRoofTop + 4.2, posA);
    const pb2 = ptAt(pavS1, dBack - 2.0, hRoofTop + 4.2, posB), pb3 = ptAt(pavS0, dBack - 2.0, hRoofTop + 4.2, posA);
    mbLit.mat(5, 195, 18, 0).color(0.88, 0.89, 0.91, 1);
    _addPaddockQuadChecked(mbLit, pv0, pv1, pv2, pv3, [0, 0], [1, 0], [1, 1], [0, 1], 0, 0, 1);
    _addPaddockQuadChecked(mbLit, pv3, pv2, pb2, pb3, [0, 0], [1, 0], [1, 1], [0, 1], 0, 1, 0);
  }

  // Torre cilíndrica acristalada de cronometraje (ej. icónica torre Fontana junto al puente de Monza)
  if (p.timingTower && Number.isFinite(p.timingTower.s)) {
    const tt = p.timingTower;
    const tSide = tt.side < 0 ? -1 : 1;
    trackPos(tt.s, tSide * Math.abs(tt.d || 20.5), posA);
    const tx = posA[0], ty = posA[1] - 1.0, tz = posA[2];
    const tH = tt.height || 22.0, tR = tt.radius || 3.4;
    mbLit.mat(5, 150, 45, 0).color(0.20, 0.25, 0.30, 1);
    mbLit.cyl(tx, ty, tz, tR, ty + tH, tR, 18, false, true);
    mbLit.mat(5, 200, 18, 0).color(0.86, 0.88, 0.90, 1);
    for (let fl = 1; fl <= 6; fl++) {
      const fy = ty + fl * (tH / 6.2);
      mbLit.cyl(tx, fy - 0.22, tz, tR + 0.16, fy + 0.22, tR + 0.16, 18, true, true);
    }
    mbLit.cyl(tx, ty + tH, tz, tR + 0.35, ty + tH + 0.65, tR + 0.35, 18, true, true);
  }

  // Si no se pasa fallbackSet (ej. circuitos GLB híbridos como Speedring), creamos un MeshSet ligero para mbLit
  if (mbLit.ni > 0) {
    if (fallbackSet) {
      fallbackSet.add(mbLit.upload(), 0, 5, 1100);
    } else if (typeof R !== "undefined" && R && typeof mkFamily === "function" && typeof MeshSet !== "undefined") {
      const litFam = R.families.proc_track || mkFamily("proc_track", { src: "mat_test", cull: "none" });
      const litSet = new MeshSet(litFam);
      litSet.add(mbLit.upload(), 0, 5, 1100);
      R.drawables.push(litSet);
    }
  }

  const tex = _getPitBuildingMasterTexture(surfacesUrl);
  return _uploadTexturedDrawable(mb, tex, fallbackSet, 1600, 7);
}
