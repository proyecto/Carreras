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
    bankI, bankJ, kerbColA, kerbColB,
    kerbMb, asphaltMb, useSurfTex, segS, nextS,
  } = p;

  const kerbWidth = 1.28;
  const matId = useSurfTex ? 1 : 5;
  const uvScale = useSurfTex ? 2.0 : 0;
  const isOdd = Math.floor(i / 4) % 2 === 0;
  const colK = isOdd ? kerbColA : kerbColB;

  // Relieve escalonado: dientes alternos (+1.8 cm en los segmentos altos)
  const hCrown = isOdd ? 0.072 : 0.054;
  const wRamp = 0.22;
  const wDrop = 0.18;

  // 1) Rampa interior ascendente (borde asfalto -> inicio corona)
  addRunoffBand(
    xi, yi, zi, xj, yj, zj, nxi, nzi, nxj, nzj, side,
    rI, rI + wRamp, rJ, rJ + wRamp,
    colK, 0.018, hCrown, bankI, bankJ,
    kerbMb, matId, 224, uvScale, segS, nextS,
  );

  // 2) Corona superior escalonada
  addRunoffBand(
    xi, yi, zi, xj, yj, zj, nxi, nzi, nxj, nzj, side,
    rI + wRamp, rI + kerbWidth - wDrop, rJ + wRamp, rJ + kerbWidth - wDrop,
    colK, hCrown, hCrown + 0.008, bankI, bankJ,
    kerbMb, matId, 232, uvScale, segS, nextS,
  );

  // 3) Bisel de bajada exterior (fin corona -> suelo/escapatoria)
  addRunoffBand(
    xi, yi, zi, xj, yj, zj, nxi, nzi, nxj, nzj, side,
    rI + kerbWidth - wDrop, rI + kerbWidth, rJ + kerbWidth - wDrop, rJ + kerbWidth,
    colK, hCrown + 0.008, 0.018, bankI, bankJ,
    kerbMb, matId, 218, uvScale, segS, nextS,
  );

  let outerI = rI + kerbWidth;
  let outerJ = rJ + kerbWidth;

  // 4) Apéndice interior azul turquesa FIA (kType === 2 o kType === 3 en Bus Stop)
  if (kType === 2) {
    outerI = rI + 2.6;
    outerJ = rJ + 2.6;
    addRunoffBand(
      xi, yi, zi, xj, yj, zj, nxi, nzi, nxj, nzj, side,
      rI + kerbWidth, outerI, rJ + kerbWidth, outerJ,
      [0.10, 0.56, 0.62], 0.030, 0.030, bankI, bankJ,
      asphaltMb, matId, 236, useSurfTex ? 3.8 : 0, segS, nextS,
    );
  }

  // 5) Sausage kerb 3D disuasorio (kType === 3: Les Combes y Bus Stop)
  if (kType === 3) {
    const sStart = kerbWidth + 0.16;
    const sEnd = kerbWidth + 0.72;
    outerI = rI + sEnd + 0.15;
    outerJ = rJ + sEnd + 0.15;
    // Separación periódica entre bloques sausage (~8 m bloque, 4 m hueco)
    if (i % 3 !== 2) {
      const sCol = [0.96, 0.52, 0.04];
      const sMid = (sStart + sEnd) * 0.5;
      const hPeak = 0.135;
      // Flanco interior ascendente
      addRunoffBand(
        xi, yi, zi, xj, yj, zj, nxi, nzi, nxj, nzj, side,
        rI + sStart, rI + sMid - 0.10, rJ + sStart, rJ + sMid - 0.10,
        sCol, 0.022, hPeak, bankI, bankJ,
        kerbMb, 5, 226, 0, segS, nextS,
      );
      // Lomo superior redondeado del sausage kerb
      addRunoffBand(
        xi, yi, zi, xj, yj, zj, nxi, nzi, nxj, nzj, side,
        rI + sMid - 0.10, rI + sMid + 0.10, rJ + sMid - 0.10, rJ + sMid + 0.10,
        [1.0, 0.62, 0.08], hPeak, hPeak, bankI, bankJ,
        kerbMb, 5, 236, 0, segS, nextS,
      );
      // Flanco exterior descendente
      addRunoffBand(
        xi, yi, zi, xj, yj, zj, nxi, nzi, nxj, nzj, side,
        rI + sMid + 0.10, rI + sEnd, rJ + sMid + 0.10, rJ + sEnd,
        sCol, hPeak, 0.022, bankI, bankJ,
        kerbMb, 5, 214, 0, segS, nextS,
      );
    }
  }

  return { outerI, outerJ };
}
