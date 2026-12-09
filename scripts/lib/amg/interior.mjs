"use strict";
/**
 * Habitáculo GT3 de competición con máximo lujo de detalle:
 *  - Baquet FIA fijo de fibra de carbono con orejeras HANS, acolchado en Alcántara con ribetes
 *    en color de la variante, emblema Flecha Plateada en el reposacabezas y arnés de 6 puntos.
 *  - Volante mariposa GT3 en carbono y Alcántara, levas magnéticas, encoders rotativos, botones
 *    de colores, cierre rápido anodizado y display digital Bosch/Cosworth DDU con barra LED de RPM.
 *  - Salpicadero completo en carbono antirreflejos, consola central inclinada hacia el piloto con
 *    botonera de carrera, pedalera CNC de aluminio, extintor FIA, rack electrónico, paneles de
 *    puerta en carbono con tiradores de tela, red de seguridad lateral y espejo interior.
 */
import { lerp } from "./core.mjs";

export function buildInterior({ S, V, B }) {
  const { carbon, trim, intBlack, intAccent, intDash, metal, leds, caliper, harness, chrome, amber, mirror, rubber } = B;

  const DZ = -0.36; // eje lateral del piloto (volante a la izquierda, LHD)

  // =========================================================================
  // 1. BAÑERA INTERIOR, TÚNEL CENTRAL Y PANELES DE PUERTA EN CARBONO
  // =========================================================================
  // Suelo del habitáculo + túnel central alto (alberga el árbol de transmisión hacia el transaxle)
  carbon.addBox(-1.08, 0.58, 0.12, 0.16, -0.78, 0.78);
  carbon.addBevelBox(-1.08, 0.56, 0.16, 0.40, -0.14, 0.14, 0.025);

  // Paneles interiores de puerta en carbono + protecciones laterales de espuma FIA + tiradores
  for (const side of [-1, 1]) {
    const zDoor = side * 0.76;
    carbon.addBox(-0.76, 0.50, 0.16, 0.84, zDoor - side * 0.04, zDoor);
    // Bloque de espuma absorbente FIA en la parte baja de la puerta
    trim.addBevelBox(-0.62, 0.24, 0.22, 0.44, zDoor - side * 0.095, zDoor - side * 0.035, 0.015);
    // Tirador de tela para cerrar la puerta
    harness.addBox(-0.18, 0.02, 0.56, 0.59, zDoor - side * 0.075, zDoor - side * 0.040);
    // Revestimiento interior del umbral (estribo de carbono)
    carbon.addBox(-0.88, 0.55, 0.14, 0.25, side * 0.66, side * 0.78);
  }

  // =========================================================================
  // 2. SALPICADERO DE CARBONO + DISPLAY DIGITAL DDU + CONSOLA CENTRAL INCLINADA
  // =========================================================================
  // Cuerpo principal del salpicadero (x = 0.10 .. 0.58)
  intDash.addBevelBox(0.14, 0.58, 0.64, 0.87, -0.74, 0.74, 0.025);
  // Visera antirreflejos sobre el cuadro del piloto
  intDash.addBevelBox(0.06, 0.36, 0.85, 0.90, DZ - 0.20, DZ + 0.20, 0.016);
  // Rodillera inferior de carbono
  carbon.addBox(0.20, 0.56, 0.48, 0.65, -0.72, 0.72);

  // 3 aireadores circulares metálicos/carbono en el salpicadero
  for (const vz of [-0.62, 0.18, 0.56]) {
    trim.addTube([0.12, 0.76, vz], [0.17, 0.76, vz], 0.034, 0.034, 14);
    metal.addTube([0.116, 0.76, vz], [0.126, 0.76, vz], 0.036, 0.036, 14);
  }

  // Display digital Bosch/Cosworth DDU delante del piloto (detrás del volante)
  carbon.addBevelBox(0.11, 0.16, 0.72, 0.84, DZ - 0.115, DZ + 0.115, 0.008);
  leds.addBox(0.105, 0.113, 0.735, 0.820, DZ - 0.098, DZ + 0.098);
  // Barra superior de 10 LEDs de cambio de marcha (RPM shift lights)
  for (let i = 0; i < 10; i++) {
    const lz = lerp(DZ - 0.088, DZ + 0.088, i / 9);
    const ledMat = i < 4 ? leds : i < 7 ? amber : caliper;
    ledMat.addSphere(0.106, 0.831, lz, 0.0055, 5, 8);
  }

  // Consola central inclinada hacia el piloto (rasgo característico AMG GT3)
  carbon.addBevelBox(-0.18, 0.28, 0.38, 0.68, -0.09, 0.13, 0.014);
  // Botonera retroiluminada de 3 filas × 4 columnas (encendido, bombas, lluvia, ventilador, ABS/TC)
  for (let row = 0; row < 4; row++) {
    const bx = lerp(-0.10, 0.16, row / 3);
    const by = lerp(0.45, 0.62, row / 3);
    for (let col = 0; col < 3; col++) {
      const bz = lerp(-0.05, 0.07, col / 2);
      const bMat = (row + col) % 3 === 0 ? leds : (row + col) % 3 === 1 ? amber : caliper;
      trim.addBox(bx - 0.015, bx + 0.015, by - 0.008, by + 0.012, bz - 0.014, bz + 0.014);
      bMat.addBox(bx - 0.010, bx + 0.010, by + 0.008, by + 0.017, bz - 0.009, bz + 0.009);
    }
  }
  // Interruptor maestro cortacorriente (rojo) + regulador rotativo de reparto de frenada
  caliper.addTube([-0.14, 0.42, -0.04], [-0.14, 0.48, -0.04], 0.014, 0.010, 10);
  metal.addTube([-0.24, 0.40, -0.06], [-0.24, 0.46, -0.06], 0.018, 0.018, 12);
  caliper.addTube([-0.24, 0.46, -0.06], [-0.24, 0.472, -0.06], 0.016, 0.016, 12);

  // =========================================================================
  // 3. VOLANTE MARIPOSA GT3 EN CARBONO Y ALCÁNTARA + LEVAS MAGNÉTICAS + ENCODERS
  // =========================================================================
  {
    const wx = -0.01; // posición longitudinal del aro del volante
    const wy = 0.725; // altura del centro del volante
    const wz = DZ;
    const tilt = 0.24; // inclinación hacia el piloto
    const ct = Math.cos(tilt),
      st = Math.sin(tilt);
    // Convierte coordenadas locales del volante (u = horizontal, v = vertical, d = profundidad hacia atrás)
    const wPt = (u, v, d = 0) => [
      wx - v * st - d * ct,
      wy + v * ct - d * st,
      wz + u,
    ];

    // Columna de dirección + cierre rápido anodizado
    metal.addTube([0.22, 0.67, wz], wPt(0, 0, -0.04), 0.022, 0.022, 12);
    caliper.addTube(wPt(0, 0, -0.045), wPt(0, 0, -0.012), 0.032, 0.032, 14);

    // Placa central de fibra de carbono en forma de mariposa GT3
    const plate = [
      [-0.125, 0.048],
      [-0.052, 0.062],
      [0.052, 0.062],
      [0.125, 0.048],
      [0.138, -0.018],
      [0.115, -0.072],
      [0.045, -0.062],
      [-0.045, -0.062],
      [-0.115, -0.072],
      [-0.138, -0.018],
    ];
    const plateF = plate.map(([u, v]) => wPt(u, v, -0.008));
    const plateB = plate.map(([u, v]) => wPt(u, v, 0.008));
    carbon.addLoft([plateF, plateB], true, true);

    // Empuñaduras ergonómicas laterales forradas en Alcántara (abiertas arriba, forma GT3 mariposa)
    for (const side of [-1, 1]) {
      const grip = [
        [side * 0.118, -0.088],
        [side * 0.146, -0.058],
        [side * 0.154, 0.000],
        [side * 0.144, 0.056],
        [side * 0.116, 0.082],
      ].map(([u, v]) => wPt(u, v, 0.004));
      intBlack.addCurvedPipe(grip, 0.0185, 0.0185, 10, 1);

      // Costura / banda de color en el extremo superior de cada empuñadura
      intAccent.addTube(wPt(side * 0.118, 0.076, 0.004), wPt(side * 0.132, 0.064, 0.004), 0.0195, 0.0195, 8);

      // Levas magnéticas de cambio de carbono detrás del volante (subir derecha, bajar izquierda)
      const padF = [
        [side * 0.068, 0.030],
        [side * 0.122, 0.042],
        [side * 0.124, -0.022],
        [side * 0.068, -0.015],
      ];
      carbon.addLoft(
        [padF.map(([u, v]) => wPt(u, v, -0.032)), padF.map(([u, v]) => wPt(u, v, -0.025))],
        true,
        true,
      );
      metal.addTube(wPt(side * 0.042, 0.008, -0.022), wPt(side * 0.072, 0.008, -0.028), 0.007, 0.007, 8);
    }

    // Puente inferior uniendo las dos empuñaduras
    const botBar = [
      wPt(-0.115, -0.084, 0.002),
      wPt(-0.048, -0.095, 0.002),
      wPt(0.048, -0.095, 0.002),
      wPt(0.115, -0.084, 0.002),
    ];
    carbon.addCurvedPipe(botBar, 0.013, 0.013, 8, 1);

    // Emblema central "Affalterbach Silver Arrow" en el núcleo del volante
    trim.addTube(wPt(0, 0.006, 0.006), wPt(0, 0.006, 0.014), 0.024, 0.024, 16);
    chrome.addTube(wPt(0, -0.010, 0.015), wPt(0, 0.022, 0.015), 0.0028, 0.0022, 6);
    chrome.addTube(wPt(0, 0.022, 0.015), wPt(-0.014, 0.004, 0.015), 0.0028, 0.0024, 6);
    chrome.addTube(wPt(0, 0.022, 0.015), wPt(0.014, 0.004, 0.015), 0.0028, 0.0024, 6);

    // 3 encoders rotativos centrales (TC, ABS, Mapa) + 6 pulsadores de colores (Radio, Pit, Flash, Drink...)
    const encoders = [
      [-0.048, -0.036, caliper],
      [0.0, -0.044, amber],
      [0.048, -0.036, leds],
    ];
    for (const [eu, ev, mat] of encoders) {
      mat.addTube(wPt(eu, ev, 0.006), wPt(eu, ev, 0.018), 0.012, 0.011, 10);
    }
    const buttons = [
      [-0.095, 0.030, caliper],
      [-0.095, -0.002, leds],
      [-0.092, -0.034, amber],
      [0.095, 0.030, amber],
      [0.095, -0.002, leds],
      [0.092, -0.034, chrome],
    ];
    for (const [bu, bv, mat] of buttons) {
      mat.addTube(wPt(bu, bv, 0.006), wPt(bu, bv, 0.016), 0.0075, 0.0075, 8);
    }
  }

  // =========================================================================
  // 4. BAQUET FIA DE FIBRA DE CARBONO CON OREJERAS HANS, ALCÁNTARA Y ARNÉS 6 PUNTOS
  // =========================================================================
  {
    const sx = -0.58; // posición longitudinal del respaldo del asiento del piloto
    const sz = DZ;

    // Raíles metálicos de anclaje al suelo
    for (const offZ of [-0.19, 0.19]) {
      metal.addBox(sx - 0.12, sx + 0.42, 0.155, 0.215, sz + offZ - 0.018, sz + offZ + 0.018);
    }

    // Carcasa exterior de fibra de carbono (base + respaldo inclinado + aletas laterales)
    // Base del asiento
    carbon.addBevelBox(sx - 0.04, sx + 0.42, 0.20, 0.265, sz - 0.24, sz + 0.24, 0.018);
    // Respaldo esculpido inclinado hacia atrás (~18º)
    const backRings = [];
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      const y = lerp(0.24, 1.02, t);
      const xB = lerp(sx - 0.02, sx - 0.25, t);
      const hw = t < 0.72 ? lerp(0.24, 0.255, t / 0.72) : lerp(0.255, 0.155, (t - 0.72) / 0.28);
      const sideDepth = t < 0.65 ? 0.17 : t > 0.76 ? 0.19 : 0.11; // orejeras HANS arriba!
      backRings.push([
        [xB + sideDepth, y, sz - hw],
        [xB + 0.02, y, sz - hw * 0.72],
        [xB, y, sz],
        [xB + 0.02, y, sz + hw * 0.72],
        [xB + sideDepth, y, sz + hw],
        [xB + sideDepth - 0.025, y, sz + hw + 0.016],
        [xB - 0.028, y, sz + hw * 0.72],
        [xB - 0.032, y, sz],
        [xB - 0.028, y, sz - hw * 0.72],
        [xB + sideDepth - 0.025, y, sz - hw - 0.016],
      ]);
    }
    carbon.addLoft(backRings, true, true);

    // Pétalos laterales de soporte de muslos (bolsters) en carbono + Alcántara
    for (const s of [-1, 1]) {
      carbon.addBevelBox(sx - 0.02, sx + 0.42, 0.22, 0.37, sz + s * 0.20, sz + s * 0.255, 0.014);
      intBlack.addBevelBox(sx + 0.01, sx + 0.40, 0.25, 0.36, sz + s * 0.17, sz + s * 0.215, 0.012);
    }

    // Cojines ergonómicos en Alcántara (banqueta dividida para muslos + lumbar + respaldo + reposacabezas)
    intBlack.addBevelBox(sx + 0.00, sx + 0.38, 0.255, 0.305, sz - 0.17, sz + 0.17, 0.014);
    for (let k = 0; k < 4; k++) {
      const t = k / 3;
      const py = lerp(0.34, 0.78, t);
      const px = lerp(sx + 0.01, sx - 0.14, t);
      intBlack.addBevelBox(px - 0.018, px + 0.032, py - 0.05, py + 0.05, sz - 0.16, sz + 0.16, 0.012);
    }
    // Almohadilla de reposacabezas con emblema Flecha Plateada
    intBlack.addBevelBox(sx - 0.24, sx - 0.17, 0.85, 0.99, sz - 0.115, sz + 0.115, 0.014);
    chrome.addTube([sx - 0.166, 0.895, sz], [sx - 0.166, 0.945, sz], 0.004, 0.003, 6);
    chrome.addTube([sx - 0.166, 0.945, sz], [sx - 0.166, 0.918, sz - 0.024], 0.004, 0.0035, 6);
    chrome.addTube([sx - 0.166, 0.945, sz], [sx - 0.166, 0.918, sz + 0.024], 0.004, 0.0035, 6);

    // Ribetes / franjas de contraste en el color de la variante (Plata en GT3, Petróleo en Evo)
    for (const s of [-1, 1]) {
      const pipePts = [];
      for (let i = 0; i <= 6; i++) {
        const t = i / 6;
        pipePts.push([lerp(sx + 0.04, sx - 0.19, t), lerp(0.30, 0.96, t), sz + s * lerp(0.175, 0.13, t)]);
      }
      intAccent.addCurvedPipe(pipePts, 0.0085, 0.0085, 6, 1);
    }

    // Arnés FIA de 6 puntos (hombros, cintura, entrepierna + hebilla central de aluminio)
    const buckle = [sx + 0.14, 0.42, sz];
    metal.addTube([buckle[0] - 0.015, buckle[1], buckle[2]], [buckle[0] + 0.018, buckle[1], buckle[2]], 0.036, 0.036, 14);
    caliper.addTube([buckle[0] + 0.015, buckle[1], buckle[2]], [buckle[0] + 0.025, buckle[1], buckle[2]], 0.016, 0.016, 10);

    for (const s of [-1, 1]) {
      // Cintas de hombro desde la hebilla hasta la barra de arneses de la jaula (x = -0.84)
      const shPts = [
        [buckle[0], buckle[1] + 0.02, sz + s * 0.025],
        [sx + 0.02, 0.62, sz + s * 0.095],
        [sx - 0.12, 0.80, sz + s * 0.105],
        [-0.84, 0.68, sz + s * 0.115],
      ];
      harness.addCurvedPipe(shPts, 0.016, 0.015, 6, 1);
      // Cintas lumbares/cintura
      harness.addTube(
        [buckle[0], buckle[1], sz + s * 0.03],
        [sx + 0.06, 0.28, sz + s * 0.22],
        0.015,
        0.015,
        6,
      );
    }
    // Cinta anti-submarining central
    harness.addTube([buckle[0], buckle[1] - 0.02, sz], [sx + 0.20, 0.27, sz], 0.014, 0.014, 6);

    // Red de seguridad FIA a la derecha del piloto (protección contra impacto lateral)
    for (let k = 0; k < 4; k++) {
      const ny = lerp(0.54, 0.88, k / 3);
      rubber.addTube([sx - 0.16, ny, sz + 0.26], [sx + 0.28, ny - 0.06, sz + 0.22], 0.0045, 0.0045, 6);
    }
    for (let k = 0; k < 4; k++) {
      const nx = lerp(sx - 0.10, sx + 0.22, k / 3);
      rubber.addTube([nx, 0.50, sz + 0.25], [nx - 0.04, 0.88, sz + 0.25], 0.0045, 0.0045, 6);
    }
  }

  // =========================================================================
  // 5. LADO COPILOTO: EXTINTOR FIA + CAJA ELECTRÓNICA ECU + BATERÍA DE CARBONO
  // =========================================================================
  {
    const pz = 0.38;
    // Botella cilíndrica de extintor FIA con abrazaderas metálicas y manómetro
    caliper.addTube([-0.46, 0.24, pz], [-0.02, 0.24, pz], 0.068, 0.068, 16);
    metal.addTube([-0.02, 0.24, pz], [0.05, 0.24, pz], 0.026, 0.018, 12);
    for (const bx of [-0.36, -0.14]) {
      metal.addTube([bx - 0.01, 0.24, pz], [bx + 0.01, 0.24, pz], 0.072, 0.072, 16);
    }
    // Caja electrónica ECU + distribución eléctrica de carbono en el piso derecho
    carbon.addBevelBox(-0.92, -0.54, 0.17, 0.34, pz - 0.16, pz + 0.18, 0.012);
    leds.addBox(-0.78, -0.74, 0.34, 0.348, pz - 0.08, pz + 0.08);
  }

  // =========================================================================
  // 6. PEDALERA CNC DE ALUMINIO + ESPEJO RETROVISOR INTERIOR
  // =========================================================================
  {
    const px = 0.44;
    // Base y reposapiés antideslizante
    metal.addBox(px - 0.08, px + 0.08, 0.155, 0.18, DZ - 0.18, DZ + 0.18);
    // 3 pedales mecanizados: embrague (izq), freno ancho (centro), acelerador largo (der)
    const pedals = [
      [DZ - 0.11, 0.032, 0.14],
      [DZ - 0.01, 0.048, 0.15],
      [DZ + 0.10, 0.030, 0.19],
    ];
    for (const [pz, pw, ph] of pedals) {
      metal.addTube([px + 0.04, 0.18, pz], [px - 0.02, 0.18 + ph, pz], 0.008, 0.008, 8);
      metal.addBox(px - 0.032, px - 0.018, 0.22, 0.19 + ph, pz - pw, pz + pw);
    }
  }

  // Espejo retrovisor interior / monitor de cámara trasera colgado del techo
  trim.addTube([0.00, 1.24, 0], [0.04, 1.175, 0], 0.008, 0.008, 8);
  trim.addBevelBox(0.02, 0.055, 1.135, 1.185, -0.095, 0.095, 0.006);
  mirror.addBox(0.016, 0.023, 1.142, 1.178, -0.086, 0.086);
}
