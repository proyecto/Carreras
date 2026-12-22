"use strict";
/**
 * scripts/lib/tracks/coliseum-bowl.mjs
 * Constructor procedural de gradas tipo Coliseo abierto (inspirado en el LA Memorial Coliseum)
 * para circuitos ovales como Atlantic Superspeedway.
 *
 * Responsabilidad Única (SRP):
 * - Generar el bowl 360° descubierto en tonos carmesí/granate con pasillos radiales de hormigón.
 * - Construir el edificio escalonado de palcos VIP / Press Box sobre la recta principal.
 * - Construir el peristilo clásico de arcos con antorcha central en la cabecera de la curva 1-2
 *   y el marcador LED superior sobre el borde del coliseo.
 */

import { addStadiumFloodlightTower } from "./stadium-props.mjs";

/**
 * Añade un bloque rectangular orientado respecto a la tangente y normal de la pista.
 * @param {object} prim - PrimBuilder destino.
 * @param {function(number, number, number): Array} worldPt - Evaluador (s, d, y) -> [x, y, z, frame].
 * @param {number} s0 - Abscisa inicial.
 * @param {number} s1 - Abscisa final.
 * @param {number} d0 - Distancia lateral interior.
 * @param {number} d1 - Distancia lateral exterior.
 * @param {number} y0 - Altura base.
 * @param {number} y1 - Altura superior.
 * @param {number} [uvScale=0.18] - Escala UV longitudinal.
 * @returns {void}
 */
function addTrackBlock(prim, worldPt, s0, s1, d0, d1, y0, y1, uvScale = 0.18) {
  const su0 = s0 * uvScale;
  const su1 = s1 * uvScale;
  const i00 = worldPt(s0, d0, y0);
  const i10 = worldPt(s1, d0, y0);
  const i01 = worldPt(s0, d0, y1);
  const i11 = worldPt(s1, d0, y1);
  const o00 = worldPt(s0, d1, y0);
  const o10 = worldPt(s1, d1, y0);
  const o01 = worldPt(s0, d1, y1);
  const o11 = worldPt(s1, d1, y1);
  // Cara interior (hacia pista), exterior, techo y laterales
  prim.addQuad(i00, i01, i11, i10, null, [su0, 1], [su0, 0], [su1, 0], [su1, 1]);
  prim.addQuad(o10, o11, o01, o00, null, [su1, 1], [su1, 0], [su0, 0], [su0, 1]);
  prim.addQuad(i01, o01, o11, i11, null, [su0, 0], [su0, 1], [su1, 1], [su1, 0]);
  prim.addQuad(o00, o01, i01, i00, null, [0, 1], [0, 0], [1, 0], [1, 1]);
  prim.addQuad(i10, i11, o11, o10, null, [0, 1], [0, 0], [1, 0], [1, 1]);
}

/**
 * Construye el edificio escalonado de palcos VIP y Press Box sobre la recta principal.
 * @param {object} prims - Mapa de PrimBuilders por material.
 * @param {function(number, number, number): Array} worldPt - Evaluador (s, d, y).
 * @param {number} s0 - Inicio del tramo.
 * @param {number} s1 - Fin del tramo.
 * @param {number} dTop - Distancia lateral superior del bowl.
 * @param {number} yTop - Altura superior del bowl.
 * @returns {void}
 */
function buildPressBoxSegment(prims, worldPt, s0, s1, dTop, yTop) {
  const levels = [
    { dIn: dTop - 4.5, dOut: dTop + 5.8, yBot: yTop - 3.0, h: 3.4 },
    { dIn: dTop - 2.6, dOut: dTop + 6.4, yBot: yTop + 0.4, h: 3.6 },
    { dIn: dTop - 0.8, dOut: dTop + 6.8, yBot: yTop + 4.0, h: 3.8 },
  ];
  for (const lv of levels) {
    // Forjado de hormigón claro inferior y antepecho
    addTrackBlock(prims.gstand_concrete, worldPt, s0, s1, lv.dIn - 0.5, lv.dOut, lv.yBot, lv.yBot + 0.95);
    // Franja continua de cristal oscuro ahumado (palcos / prensa)
    const g00 = worldPt(s0, lv.dIn, lv.yBot + 0.95);
    const g10 = worldPt(s1, lv.dIn, lv.yBot + 0.95);
    const g01 = worldPt(s0, lv.dIn, lv.yBot + lv.h - 0.35);
    const g11 = worldPt(s1, lv.dIn, lv.yBot + lv.h - 0.35);
    prims.gstand_glass.addQuad(g00, g01, g11, g10);
    // Remate metálico oscuro sobre el cristal
    addTrackBlock(prims.gantry_start, worldPt, s0, s1, lv.dIn - 0.25, lv.dOut, lv.yBot + lv.h - 0.35, lv.yBot + lv.h);
  }
  // Cubierta plana superior y faldón de cierre trasero
  const yRoof = yTop + 7.8;
  addTrackBlock(prims.gstand_roof, worldPt, s0, s1, dTop - 1.4, dTop + 7.2, yRoof, yRoof + 0.85);
  const bk0 = worldPt(s0, dTop + 6.8, yRoof);
  const bk1 = worldPt(s1, dTop + 6.8, yRoof);
  prims.gstand_concrete.addQuad(bk0, [bk0[0], -0.5, bk0[2]], [bk1[0], -0.5, bk1[2]], bk1);
}

/**
 * Construye el peristilo clásico de arcos con arco triunfal central y antorcha en la curva 1-2.
 * @param {object} prims - Mapa de PrimBuilders por material.
 * @param {function(number, number, number): Array} worldPt - Evaluador (s, d, y).
 * @param {number} sCenter - Abscisa central del peristilo.
 * @param {number} dTop - Distancia lateral del borde superior del bowl.
 * @param {number} yTop - Altura base del peristilo.
 * @returns {void}
 */
function buildPeristyle(prims, worldPt, sCenter, dTop, yTop) {
  const halfSpan = 104.0;
  const dIn = dTop - 0.8;
  const dOut = dTop + 5.2;
  const bayW = 13.0;
  const nBays = Math.round((halfSpan * 2) / bayW);

  // Zócalo y cornisa horizontal continua del peristilo
  addTrackBlock(prims.gstand_concrete, worldPt, sCenter - halfSpan, sCenter + halfSpan, dIn, dOut, yTop - 0.6, yTop + 1.1);
  addTrackBlock(prims.gstand_concrete, worldPt, sCenter - halfSpan, sCenter + halfSpan, dIn - 0.4, dOut + 0.4, yTop + 10.2, yTop + 12.6);

  // Pilares de la columnata y huecos oscuros de los arcos
  for (let b = 0; b <= nBays; b++) {
    const sb = sCenter - halfSpan + b * bayW;
    const isCenterBay = Math.abs(sb - sCenter) < bayW * 0.9;
    const pHalf = isCenterBay ? 2.4 : 1.5;
    addTrackBlock(prims.gstand_concrete, worldPt, sb - pHalf, sb + pHalf, dIn, dOut, yTop + 1.1, yTop + 10.2);
    if (b < nBays) {
      const a0 = sb + pHalf;
      const a1 = sb + bayW - pHalf;
      const g00 = worldPt(a0, dIn + 1.8, yTop + 1.1);
      const g10 = worldPt(a1, dIn + 1.8, yTop + 1.1);
      const g01 = worldPt(a0, dIn + 1.8, yTop + 10.2);
      const g11 = worldPt(a1, dIn + 1.8, yTop + 10.2);
      prims.gstand_glass.addQuad(g00, g01, g11, g10);
    }
  }

  // Arco triunfal central elevado y torre con pebetero/antorcha
  addTrackBlock(prims.gstand_concrete, worldPt, sCenter - 12.0, sCenter + 12.0, dIn - 0.6, dOut + 0.6, yTop + 12.6, yTop + 18.8);
  addTrackBlock(prims.gstand_concrete, worldPt, sCenter - 6.5, sCenter + 6.5, dIn - 0.3, dOut + 0.3, yTop + 18.8, yTop + 23.0);
  // Pantalla oscura central sobre el arco triunfal
  const sc0 = worldPt(sCenter - 5.5, dIn - 0.75, yTop + 13.8);
  const sc1 = worldPt(sCenter + 5.5, dIn - 0.75, yTop + 13.8);
  const sc2 = worldPt(sCenter + 5.5, dIn - 0.75, yTop + 18.0);
  const sc3 = worldPt(sCenter - 5.5, dIn - 0.75, yTop + 18.0);
  prims.gstand_glass.addQuad(sc0, sc3, sc2, sc1);
  // Columna de antorcha y llama luminosa
  addTrackBlock(prims.gstand_concrete, worldPt, sCenter - 1.5, sCenter + 1.5, dIn + 0.8, dIn + 3.8, yTop + 23.0, yTop + 31.0);
  addTrackBlock(prims.gantry_start, worldPt, sCenter - 2.3, sCenter + 2.3, dIn + 0.3, dIn + 4.3, yTop + 31.0, yTop + 32.4);
  addTrackBlock(prims.light_lamp_glow, worldPt, sCenter - 1.4, sCenter + 1.4, dIn + 1.0, dIn + 3.6, yTop + 32.4, yTop + 34.2);
}

/**
 * Construye el estadio Coliseo 360° abierto con asientos carmesí, Press Box, peristilo y focos.
 * @param {object} opts - Parámetros del estadio y constructores de geometría.
 * @param {object} opts.prims - Mapa de PrimBuilders por material.
 * @param {object} opts.bowl - Configuración CFG.bowl.
 * @param {number} opts.hw - Semiancho de pista.
 * @param {number} opts.straightLen - Longitud de recta.
 * @param {number} opts.turnLen - Longitud de cada curva.
 * @param {number} opts.totalLen - Perímetro total del óvalo.
 * @param {function(number, number, number): Array} opts.worldPt - Evaluador (s, d, y).
 * @returns {void}
 */
export function buildColiseumBowl({ prims, bowl, hw, straightLen, turnLen, totalLen, worldPt }) {
  const step = totalLen / bowl.segs;
  const dBase = hw + bowl.dOffset;
  const crimsonSeats = [prims.gstand_seats_red, prims.gstand_seats_blue, prims.gstand_seats_yellow];
  const dTop = dBase + bowl.nTiers * bowl.tierDepth;
  const yTop = bowl.baseY + bowl.nTiers * bowl.tierRise;
  const dBack = dTop + 5.2;

  const pressS0 = straightLen * 0.14;
  const pressS1 = straightLen * 0.86;
  const peristyleCenter = straightLen + turnLen * 0.5;
  const peristyleHalf = 112.0;

  for (let i = 0; i < bowl.segs; i++) {
    const s0 = i * step;
    const s1 = (i + 1) * step;
    const sMid = (s0 + s1) * 0.5;
    const su0 = s0 * 0.18;
    const su1 = s1 * 0.18;
    const isAisle = i % bowl.aisleEverySeg === 0;
    const inPressBox = sMid >= pressS0 && sMid <= pressS1;
    const inPeristyle = Math.abs(sMid - peristyleCenter) <= peristyleHalf;

    // Muro perimetral inferior de hormigón claro
    prims.gstand_concrete.addQuad(
      worldPt(s0, dBase, 0), worldPt(s0, dBase, bowl.baseY),
      worldPt(s1, dBase, bowl.baseY), worldPt(s1, dBase, 0),
      null, [su0, 1], [su0, 0], [su1, 0], [su1, 1],
    );

    // 12 gradas escalonadas descubiertas en carmesí (y hormigón claro en zona baja del peristilo)
    for (let t = 0; t < bowl.nTiers; t++) {
      const dA = dBase + t * bowl.tierDepth;
      const dB = dA + bowl.tierDepth;
      const yA = bowl.baseY + t * bowl.tierRise;
      const yB = yA + bowl.tierRise;
      const p00 = worldPt(s0, dA, yA);
      const p10 = worldPt(s1, dA, yA);
      const p01 = worldPt(s0, dB, yA);
      const p11 = worldPt(s1, dB, yA);

      let prim = crimsonSeats[(t + Math.floor(i / 6)) % crimsonSeats.length];
      if (isAisle) prim = prims.gstand_concrete;
      else if (inPeristyle && t < 5) prim = prims.gstand_seats_white;

      prim.addQuad(p00, p01, p11, p10, null, [su0, 0], [su0, 1], [su1, 1], [su1, 0]);
      // Respaldo/contrahuella en carmesí (visible desde pista); pasillo intermedio en t === 5 en hormigón claro
      const riserPrim = isAisle || t === 5 ? prims.gstand_concrete : prim;
      riserPrim.addQuad(
        p01, worldPt(s0, dB, yB), worldPt(s1, dB, yB), p11,
        null, [su0, 1], [su0, 0], [su1, 0], [su1, 1],
      );
    }

    // Remate superior: Press Box en recta principal, o parapeto abierto tipo coliseo en el resto
    if (inPressBox) {
      buildPressBoxSegment(prims, worldPt, s0, s1, dTop, yTop);
    } else {
      addTrackBlock(prims.gstand_concrete, worldPt, s0, s1, dTop, dBack, yTop, yTop + 1.8);
      const bk0 = worldPt(s0, dBack, yTop + 1.8);
      const bk1 = worldPt(s1, dBack, yTop + 1.8);
      prims.gstand_concrete.addQuad(bk0, [bk0[0], -0.5, bk0[2]], [bk1[0], -0.5, bk1[2]], bk1);
    }

    // Torres de focos en el borde superior (respetando el hueco visual del peristilo)
    if (i % bowl.floodlightEverySeg === 0 && !inPeristyle) {
      const yLight = inPressBox ? yTop + 8.65 : yTop + 1.8;
      const pt = worldPt(s0, dBack - 1.2, yLight);
      addStadiumFloodlightTower(
        { lightPole: prims.light_tower_pole, gantryStart: prims.gantry_start, lightGlow: prims.light_lamp_glow },
        pt[0], pt[1], pt[2], pt[3].tx, pt[3].tz, pt[3].tz, -pt[3].tx,
      );
    }
  }

  // Peristilo monumental de arcos en el ápice de la curva 1-2
  buildPeristyle(prims, worldPt, peristyleCenter, dTop, yTop);

  // Pantalla LED gigante superior junto a la curva 1-2 (estilo marcador "Race Hub")
  const sb0 = peristyleCenter + peristyleHalf + 22.0;
  const sb1 = sb0 + 58.0;
  addTrackBlock(prims.gantry_start, worldPt, sb0, sb1, dTop + 0.5, dTop + 3.2, yTop + 1.8, yTop + 14.5);
  const j00 = worldPt(sb0 + 2.0, dTop + 0.35, yTop + 3.0);
  const j10 = worldPt(sb1 - 2.0, dTop + 0.35, yTop + 3.0);
  const j01 = worldPt(sb0 + 2.0, dTop + 0.35, yTop + 13.4);
  const j11 = worldPt(sb1 - 2.0, dTop + 0.35, yTop + 13.4);
  prims.tower_jumbotron.addQuad(j00, j01, j11, j10, null, [0, 0.5], [0, 0], [1, 0], [1, 0.5]);
}
