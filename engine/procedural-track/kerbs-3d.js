"use strict";
/**
 * engine/procedural-track/kerbs-3d.js
 * Generador de geometría 3D de pianos escalonados FIA y sausage kerbs disuasorios.
 *
 * Responsabilidad Única (SRP):
 * - Construir el perfil transversal 3D de pianos escalonados (rampa interior, corona
 *   dentada alterna con relieve vertical y caída exterior) siguiendo el peralte de pista.
 * - Construir los sausage kerbs 3D (bordillos amarillos/naranjas elevados en vértices
 *   como Les Combes y Bus Stop) con biseles laterales y segmentación periódica.
 */

/**
 * Aplica modulación orgánica de desgaste (goma y desaturación) a un color de piano.
 * @param {number[]} baseCol - Color RGB base [r, g, b].
 * @param {number} wear - Factor de desgaste en [0..1].
 * @returns {number[]} Color RGB modulado.
 */
function _weatheredKerbColor(baseCol, wear) {
  const w = Math.max(0, Math.min(0.45, wear));
  const grey = baseCol[0] * 0.30 + baseCol[1] * 0.59 + baseCol[2] * 0.11;
  const rubber = 0.20;
  const desat = w * 0.55;
  const dark = w * 0.52;
  const mix = (c) => {
    const d = c * (1 - desat) + grey * desat;
    return d * (1 - dark) + rubber * dark;
  };
  return [mix(baseCol[0]), mix(baseCol[1]), mix(baseCol[2])];
}

/**
 * Añade un segmento de piano FIA 3D escalonado (y opcionalmente sausage kerb o apéndice turquesa).
 *
 * @param {object} p - Parámetros geométricos y de material del segmento.
 * @param {Function} addRunoffBand - Función auxiliar de bandas de carretera (road.js).
 * @returns {{ outerI: number, outerJ: number }} Bordes exteriores alcanzados tras el piano.
 */
function addProceduralSteppedKerb(p, addRunoffBand) {
  const {
    i, side, kType, rI, rJ,
    xi, yi, zi, xj, yj, zj,
    nxi, nzi, nxj, nzj,
    bankI, bankJ, kerbColA, kerbColB, kerbColC, fiaVergeColor,
    kerbMb, asphaltMb, useSurfTex, segS, nextS,
  } = p;

  const kerbWidth = 1.28;
  const matId = useSurfTex ? 1 : 5;
  const uvScale = useSurfTex ? kerbWidth : 0;
  const vTile = 2.2;
  const blockIdx = Math.floor(i / 4);
  const isOdd = blockIdx % 2 === 0;
  const rawCol = kerbColC
    ? blockIdx % 3 === 0
      ? kerbColA
      : blockIdx % 3 === 1
        ? kerbColB
        : kerbColC
    : isOdd
      ? kerbColA
      : kerbColB;

  // Desgaste longitudinal orgánico por bloque (goma en vértices y variación entre bloques)
  const blockWave = 0.5 + 0.5 * Math.sin(i * 0.73 + side * 2.1);
  const fineNoise = 0.5 + 0.5 * Math.cos(i * 1.91 - side * 1.3);
  const baseWear = 0.08 + blockWave * 0.16 + fineNoise * 0.08;
  const colRamp = _weatheredKerbColor(rawCol, baseWear + 0.14);
  const colCrown = _weatheredKerbColor(rawCol, baseWear);
  const colDrop = _weatheredKerbColor(rawCol, baseWear + 0.06);

  // Relieve escalonado: dientes alternos (+1.8 cm en los segmentos altos)
  const hCrown = isOdd ? 0.072 : 0.054;
  const wRamp = 0.22;
  const wDrop = 0.18;

  // 1) Rampa interior ascendente (u=0 en borde pista: máxima goma acumulada)
  addRunoffBand(
    xi, yi, zi, xj, yj, zj, nxi, nzi, nxj, nzj, side,
    rI, rI + wRamp, rJ, rJ + wRamp,
    colRamp, 0.018, hCrown, bankI, bankJ,
    kerbMb, matId, 232, uvScale, segS, nextS, rI, rJ, vTile,
  );

  // 2) Corona superior escalonada
  addRunoffBand(
    xi, yi, zi, xj, yj, zj, nxi, nzi, nxj, nzj, side,
    rI + wRamp, rI + kerbWidth - wDrop, rJ + wRamp, rJ + kerbWidth - wDrop,
    colCrown, hCrown, hCrown + 0.008, bankI, bankJ,
    kerbMb, matId, 238, uvScale, segS, nextS, rI, rJ, vTile,
  );

  // 3) Bisel de bajada exterior (u=1 en borde exterior: polvo y suciedad)
  addRunoffBand(
    xi, yi, zi, xj, yj, zj, nxi, nzi, nxj, nzj, side,
    rI + kerbWidth - wDrop, rI + kerbWidth, rJ + kerbWidth - wDrop, rJ + kerbWidth,
    colDrop, hCrown + 0.008, 0.018, bankI, bankJ,
    kerbMb, matId, 226, uvScale, segS, nextS, rI, rJ, vTile,
  );

  let outerI = rI + kerbWidth;
  let outerJ = rJ + kerbWidth;

  // 4) Apéndice interior FIA pintado (turquesa en Spa o verde FIA en Monza/Imola)
  if (kType === 2) {
    outerI = rI + 2.6;
    outerJ = rJ + 2.6;
    const vergeCol = Array.isArray(fiaVergeColor) && fiaVergeColor.length >= 3
      ? fiaVergeColor
      : [0.11, 0.54, 0.60];
    addRunoffBand(
      xi, yi, zi, xj, yj, zj, nxi, nzi, nxj, nzj, side,
      rI + kerbWidth, outerI, rJ + kerbWidth, outerJ,
      _weatheredKerbColor(vergeCol, baseWear * 0.7), 0.030, 0.030, bankI, bankJ,
      asphaltMb, matId, 238, useSurfTex ? 3.8 : 0, segS, nextS,
    );
  }

  // 5) Sausage kerb 3D disuasorio texturizado con desgaste (kType === 3: Les Combes y Bus Stop)
  if (kType === 3) {
    const sStart = kerbWidth + 0.16;
    const sEnd = kerbWidth + 0.72;
    outerI = rI + sEnd + 0.15;
    outerJ = rJ + sEnd + 0.15;
    // Separación periódica entre bloques sausage (~8 m bloque, 4 m hueco)
    if (i % 3 !== 2) {
      const sCol = _weatheredKerbColor([0.92, 0.50, 0.06], baseWear + 0.08);
      const sTop = _weatheredKerbColor([0.96, 0.58, 0.10], baseWear + 0.14);
      const sMid = (sStart + sEnd) * 0.5;
      const hPeak = 0.135;
      const sUv = useSurfTex ? 1.4 : 0;
      // Flanco interior ascendente
      addRunoffBand(
        xi, yi, zi, xj, yj, zj, nxi, nzi, nxj, nzj, side,
        rI + sStart, rI + sMid - 0.10, rJ + sStart, rJ + sMid - 0.10,
        sCol, 0.022, hPeak, bankI, bankJ,
        kerbMb, matId, 232, sUv, segS, nextS,
      );
      // Lomo superior redondeado del sausage kerb
      addRunoffBand(
        xi, yi, zi, xj, yj, zj, nxi, nzi, nxj, nzj, side,
        rI + sMid - 0.10, rI + sMid + 0.10, rJ + sMid - 0.10, rJ + sMid + 0.10,
        sTop, hPeak, hPeak, bankI, bankJ,
        kerbMb, matId, 238, sUv, segS, nextS,
      );
      // Flanco exterior descendente
      addRunoffBand(
        xi, yi, zi, xj, yj, zj, nxi, nzi, nxj, nzj, side,
        rI + sMid + 0.10, rI + sEnd, rJ + sMid + 0.10, rJ + sEnd,
        sCol, hPeak, 0.022, bankI, bankJ,
        kerbMb, matId, 224, sUv, segS, nextS,
      );
    }
  }

  return { outerI, outerJ };
}
