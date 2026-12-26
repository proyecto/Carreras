/**
 * stage04-seats-cage.mjs - Consola central, pedalera, baquets FIA y jaula antivuelco del Nachtfalke GT3 R.
 * Responsabilidad Única (SRP):
 * - Construir la consola central GT3 R, pedalera CNC y extintor FIA del habitáculo.
 * - Generar los dos asientos baquet FIA con arneses de 6 puntos y la jaula antivuelco completa.
 */
import { clamp, lerp, smoothstep, evalCurve } from "../../glb/math.mjs";

/**
 * Construye la consola central, pedalera, asientos baquet FIA y jaula antivuelco.
 * @param {any} ctx Contexto compartido de builders y curvas paramétricas del vehículo.
 * @returns {void}
 */
export function buildStage04SeatsAndCage(ctx) {
  const { bodyBlack, bodyCarbon, bodyTrimDark, glassCabin, glassHeadlight, headlights, taillights, interiorBeige, interiorCream, interiorMocha, bodyMetal, cockpitLeds, bodyGold, bodyMirrorGlass, wheelTire, wheelRim, wheelBrakeDisc, X_REAR, X_FRONT, WHEEL_R, RIDE_DROP, XF_HUB, XR_HUB, HUBS, HW_CURVE, hwAt, beltYAt, SIDE_TOP_TUMBLE, topEdgeZ, flankZAbs, hoodNostrilDepth, hoodSurfaceY, ROOF_X_FRONT, ROOF_X_REAR, roofYCenter, roofYEdge, roofZEdge, wheelArchCutY } = ctx;

  // 7.6) CONSOLA CENTRAL INCLINADA GT3 R EN CARBONO + FLANCOS EN CUERO BEIGE + CAMBIO SECUENCIAL + FRENO DE MANO
  {
    // Pantalla central panorámica 10.9" integrada en el salpicadero a la derecha del volante (ref. 992 GT3)
    bodyTrimDark.addBox(0.386, 0.416, 0.676, 0.778, -0.106, 0.156);
    bodyCarbon.addBox(0.384, 0.388, 0.680, 0.774, -0.102, 0.152);
    bodyMetal.addBox(0.383, 0.386, 0.674, 0.678, -0.104, 0.154);

    // Puente inclinado con flancos tapizados en Cuero Luxor Beige y frontal técnico en fibra de carbono
    const consoleLeather = [
      [
        [0.45, 0.56, -0.105],
        [0.45, 0.56, 0.105],
        [0.50, 0.44, 0.120],
        [0.50, 0.44, -0.120],
      ],
      [
        [0.06, 0.34, -0.098],
        [0.06, 0.34, 0.098],
        [0.12, 0.28, 0.115],
        [0.12, 0.28, -0.115],
      ],
    ];
    interiorBeige.addLoft(consoleLeather, true, true);

    const consoleCarbon = [
      [
        [0.442, 0.566, -0.088],
        [0.442, 0.566, 0.088],
        [0.46, 0.52, 0.088],
        [0.46, 0.52, -0.088],
      ],
      [
        [0.08, 0.348, -0.082],
        [0.08, 0.348, 0.082],
        [0.10, 0.31, 0.082],
        [0.10, 0.31, -0.082],
      ],
    ];
    bodyCarbon.addLoft(consoleCarbon, true, true);

    // Botón rojo maestro Engine Start + 8 interruptores/diales retroiluminados en la consola inclinada
    bodyMetal.addTube([0.39, 0.538, -0.045], [0.375, 0.556, -0.045], 0.018, 0.017, 14);
    taillights.addTube([0.382, 0.548, -0.045], [0.370, 0.562, -0.045], 0.013, 0.013, 14);

    for (let row = 0; row < 3; row++) {
      for (const colZ of [-0.052, 0.0, 0.052]) {
        if (row === 0 && colZ < -0.02) continue;
        const t = (row + 0.4) / 3.2;
        const bx = lerp(0.39, 0.17, t);
        const by = lerp(0.535, 0.402, t);
        bodyMetal.addTube([bx, by, colZ], [bx - 0.012, by + 0.016, colZ], 0.011, 0.009, 10);
        const ind = (row + (colZ > 0 ? 1 : 0)) % 2 === 0 ? cockpitLeds : bodyGold;
        ind.addSphere(bx - 0.012, by + 0.016, colZ, 0.0055, 6, 8);
      }
    }

    // Torreta de cambio secuencial CNC + palanca inclinada con pomo en Alcántara Beige y virola dorada
    bodyCarbon.addBox(0.12, 0.24, 0.34, 0.43, -0.075, -0.015);
    bodyMetal.addTube([0.18, 0.43, -0.045], [0.155, 0.615, -0.052], 0.009, 0.008, 10);
    bodyGold.addTube([0.157, 0.595, -0.051], [0.154, 0.615, -0.052], 0.013, 0.013, 12);
    interiorBeige.addTube([0.155, 0.612, -0.052], [0.148, 0.668, -0.054], 0.018, 0.017, 14);

    // Freno de mano hidráulico vertical junto a la torreta
    bodyMetal.addTube([0.08, 0.36, 0.042], [-0.02, 0.54, 0.042], 0.0085, 0.008, 10);
    interiorMocha.addTube([0.02, 0.47, 0.042], [-0.03, 0.558, 0.042], 0.0135, 0.013, 10);
  }

  // 7.7) PEDALERA FLOOR-MOUNTED EN ALUMINIO CNC + REPOSAPIÉS Y EXTINTOR FIA EN LADO COPILOTO
  {
    bodyTrimDark.addBox(0.68, 0.82, 0.168, 0.215, -0.50, -0.18);
    // Embrague, freno con doble cilindro maestro y acelerador largo Porsche
    for (const [pz, hPed] of [
      [-0.45, 0.31],
      [-0.34, 0.32],
      [-0.23, 0.35],
    ]) {
      bodyMetal.addTube([0.76, 0.20, pz], [0.71, hPed, pz], 0.008, 0.007, 8);
      bodyMetal.addBox(0.695, 0.715, hPed - 0.045, hPed + 0.035, pz - 0.026, pz + 0.026);
    }
    // Reposapiés inclinado de aluminio en el lado copiloto + extintor de competición cromado/dorado
    const footRest = [
      [
        [0.64, 0.17, 0.18],
        [0.64, 0.17, 0.58],
      ],
      [
        [0.80, 0.38, 0.18],
        [0.80, 0.38, 0.58],
      ],
    ];
    bodyMetal.addGrid(footRest, true);
    // Extintor FIA montado longitudinalmente delante del asiento del copiloto
    bodyMetal.addTube([0.22, 0.215, 0.34], [0.50, 0.215, 0.34], 0.046, 0.046, 16);
    bodyGold.addTube([0.50, 0.215, 0.34], [0.545, 0.215, 0.34], 0.020, 0.016, 12);
    bodyTrimDark.addTube([0.28, 0.215, 0.34], [0.30, 0.215, 0.34], 0.049, 0.049, 16);
    bodyTrimDark.addTube([0.42, 0.215, 0.34], [0.44, 0.215, 0.34], 0.049, 0.049, 16);
  }

  // 7.8) DOS ASIENTOS BAQUET FIA PORSCHE GT3 ESCULPIDOS EN CUERO BEIGE + CENTRO ALCÁNTARA CREAM + CARCASA CARBONO + ARNESES 6 PUNTOS
  // Nota: El reposacabezas del piloto queda en X = -0.36 .. -0.29, detrás de cockpitCam [-0.18, 0.955, -0.34] (0 obstrucción!)
  for (const sz of [-0.34, 0.34]) {
    // Raíles laterales de aluminio anodizado anclados al piso
    for (const rz of [-0.20, 0.20]) {
      bodyMetal.addBox(-0.34, 0.14, 0.165, 0.215, sz + rz - 0.014, sz + rz + 0.014);
    }

    // 1) Banqueta anatómica con orejeras altas en Cuero Luxor Beige y carcasa inferior en carbono
    const baseSlices = [
      // [x, yBot, yTop, halfW, bolsterH]
      [-0.32, 0.185, 0.235, 0.215, 0.095],
      [-0.18, 0.190, 0.242, 0.225, 0.105],
      [-0.04, 0.202, 0.255, 0.222, 0.095],
      [0.10, 0.220, 0.272, 0.205, 0.072],
      [0.18, 0.232, 0.262, 0.185, 0.038],
    ];
    const cushionRings = [];
    const shellBaseRings = [];
    for (const [bx, by0, by1, bhw, bh] of baseSlices) {
      cushionRings.push([
        [bx, by1 + bh, sz - bhw],
        [bx, by1 + bh * 0.92, sz - bhw * 0.78],
        [bx, by1 + 0.008, sz - bhw * 0.50],
        [bx, by1, sz],
        [bx, by1 + 0.008, sz + bhw * 0.50],
        [bx, by1 + bh * 0.92, sz + bhw * 0.78],
        [bx, by1 + bh, sz + bhw],
        [bx, by0 + 0.018, sz + bhw * 0.92],
        [bx, by0 + 0.018, sz - bhw * 0.92],
      ]);
      shellBaseRings.push([
        [bx, by1 + bh * 0.85, sz - bhw - 0.012],
        [bx, by0, sz - bhw * 0.92],
        [bx, by0 - 0.012, sz],
        [bx, by0, sz + bhw * 0.92],
        [bx, by1 + bh * 0.85, sz + bhw + 0.012],
      ]);
    }
    interiorBeige.addLoft(cushionRings, true, true);
    bodyCarbon.addLoft(shellBaseRings, false, false);

    // Cojín central acanalado en Alcántara Cream Beige sobre la banqueta
    for (let q = 0; q < 4; q++) {
      const qx0 = lerp(-0.24, 0.08, q / 4);
      const qx1 = qx0 + 0.068;
      const qy = lerp(0.242, 0.270, (q + 0.5) / 4);
      interiorCream.addBox(qx0, qx1, qy, qy + 0.018, sz - 0.115, sz + 0.115);
    }

    // 2) Respaldo envolvente FIA con hombros anchos, orejeras de protección lateral y carcasa trasera de fibra de carbono
    const backSlices = [
      // [y, xCenter, halfW, bolsterDepth]
      [0.24, -0.25, 0.210, 0.080],
      [0.38, -0.28, 0.218, 0.095],
      [0.54, -0.31, 0.228, 0.105],
      [0.70, -0.34, 0.250, 0.110], // Hombros envolventes GT3
      [0.82, -0.355, 0.185, 0.070], // Cuello / ojales de arnés
      [0.95, -0.37, 0.162, 0.095], // Orejeras laterales del reposacabezas FIA
      [1.04, -0.38, 0.135, 0.055], // Cima redondeada del baquet
    ];
    const backLeatherRings = [];
    const backCarbonRings = [];
    for (const [by, bxc, bhw, bd] of backSlices) {
      backLeatherRings.push([
        [bxc + bd, by, sz - bhw],
        [bxc + bd * 0.88, by, sz - bhw * 0.78],
        [bxc + 0.016, by, sz - bhw * 0.48],
        [bxc + 0.010, by, sz],
        [bxc + 0.016, by, sz + bhw * 0.48],
        [bxc + bd * 0.88, by, sz + bhw * 0.78],
        [bxc + bd, by, sz + bhw],
        [bxc - 0.022, by, sz + bhw * 0.94],
        [bxc - 0.028, by, sz],
        [bxc - 0.022, by, sz - bhw * 0.94],
      ]);
      backCarbonRings.push([
        [bxc + bd * 0.65, by, sz - bhw - 0.010],
        [bxc - 0.032, by, sz - bhw * 0.92],
        [bxc - 0.042, by, sz],
        [bxc - 0.032, by, sz + bhw * 0.92],
        [bxc + bd * 0.65, by, sz + bhw + 0.010],
      ]);
    }
    interiorBeige.addLoft(backLeatherRings, true, true);
    bodyCarbon.addLoft(backCarbonRings, false, false);

    // Inserciones acanaladas en Alcántara Cream Beige en respaldo dorsal y almohadilla de cabeza
    for (let r = 0; r < 5; r++) {
      const ry0 = lerp(0.32, 0.68, r / 5);
      const ry1 = ry0 + 0.058;
      const rx = lerp(-0.26, -0.325, (r + 0.5) / 5);
      interiorCream.addBox(rx, rx + 0.024, ry0, ry1, sz - 0.105, sz + 0.105);
    }
    // Almohadilla anatómica del reposacabezas en Alcántara Cream Beige
    interiorCream.addBox(-0.365, -0.335, 0.88, 1.00, sz - 0.088, sz + 0.088);

    // Dos pasacintas metálicos de aluminio cepillado en la zona de hombros para los arneses
    for (const hz of [-0.072, 0.072]) {
      bodyMetal.addBox(-0.385, -0.328, 0.785, 0.832, sz + hz - 0.032, sz + hz + 0.032);
      bodyTrimDark.addBox(-0.388, -0.325, 0.793, 0.824, sz + hz - 0.022, sz + hz + 0.022);
    }

    // Arneses FIA de 6 puntos en tono Saddle Mocha/Cognac con hebilla central rotativa en oro/aluminio
    for (const hz of [-0.072, 0.072]) {
      // Tirantes desde la barra trasera de la jaula atravesando el baquet y bajando al abdomen
      interiorMocha.addCurvedPipe(
        [
          [-0.50, 0.78, sz + hz],
          [-0.34, 0.81, sz + hz],
          [-0.27, 0.60, sz + hz * 0.92],
          [-0.18, 0.39, sz + hz * 0.68],
          [-0.08, 0.275, sz + hz * 0.32],
        ],
        0.015,
        0.015,
        6,
        1,
      );
      // Ajustadores metálicos de pecho
      bodyMetal.addBox(-0.26, -0.23, 0.54, 0.57, sz + hz * 0.9 - 0.022, sz + hz * 0.9 + 0.022);
    }
    // Cinturón pélvico y submarino + hebilla rotativa CNC
    interiorMocha.addTube([-0.10, 0.265, sz - 0.17], [-0.07, 0.275, sz + 0.17], 0.014, 0.014, 6);
    interiorMocha.addTube([0.06, 0.258, sz], [-0.07, 0.275, sz], 0.012, 0.012, 6);
    bodyGold.addTube([-0.085, 0.272, sz], [-0.068, 0.286, sz], 0.024, 0.024, 14);
  }

  // Espejo retrovisor interior tipo 992 GT3 RS (carcasa trapezoidal-ovalada redondeada + brazo articulado con rótula)
  {
    // Base pegada al parabrisas + brazo inclinado + rótula trasera
    bodyTrimDark.addBox(0.395, 0.422, 1.192, 1.210, -0.022, 0.022);
    bodyTrimDark.addTube([0.408, 1.196, 0.0], [0.402, 1.152, 0.0], 0.0085, 0.0075, 10);
    bodyTrimDark.addSphere(0.402, 1.148, 0.0, 0.014, 0.012, 0.014, 10, 12);

    // Perfil redondeado trapezoidal (más estrecho arriba, esquinas suaves tipo frameless 911 RS)
    const mirrorPts = (x, sY, sZ) => {
      const cy = 1.145;
      const pts = [];
      const N = 20;
      for (let i = 0; i < N; i++) {
        const a = (i / N) * Math.PI * 2;
        const ca = Math.cos(a), sa = Math.sin(a);
        // Superelipse suave (n=3.2) + ligero estrechamiento superior trapezoidal
        const sx = Math.sign(ca) * Math.pow(Math.abs(ca), 0.62);
        const sy = Math.sign(sa) * Math.pow(Math.abs(sa), 0.62);
        const taper = 1.0 - Math.max(0, sy) * 0.09;
        pts.push([x, cy + sy * sY, sx * sZ * taper]);
      }
      return pts;
    };
    const frontRim = mirrorPts(0.384, 0.024, 0.096);
    const midRim = mirrorPts(0.395, 0.022, 0.092);
    const backRim = mirrorPts(0.408, 0.015, 0.072);
    const N = frontRim.length;
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N;
      bodyTrimDark.addQuad(frontRim[i], frontRim[j], midRim[j], midRim[i]);
      bodyTrimDark.addQuad(midRim[i], midRim[j], backRim[j], backRim[i]);
      bodyTrimDark.addQuad([0.410, 1.145, 0.0], [0.410, 1.145, 0.0], backRim[i], backRim[j]);
    }
    // Cristal interior redondeado orientado hacia el piloto (-X)
    const glassRim = mirrorPts(0.383, 0.021, 0.091);
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N;
      bodyMirrorGlass.addQuad([0.383, 1.145, 0.0], [0.383, 1.145, 0.0], glassRim[j], glassRim[i], [-1, 0, 0]);
    }
  }

  // 7.9) JAULA ANTIVUELCO FIA GT3 COMPLETA EN ACERO CROMO-MOLIBDENO NEGRO SATINADO (pegada al pilar A, 0 obstrucción de vista)
  {
    const rcR = 0.0175;
    for (const side of [-1, 1]) {
      // Arco principal detrás de los baquets (x = -0.50)
      bodyTrimDark.addTube([-0.50, 0.18, side * 0.64], [-0.50, 1.175, side * 0.51], rcR, rcR, 10);
      // Larguero superior lateral pegado al techo
      bodyTrimDark.addTube([-0.50, 1.175, side * 0.51], [0.33, 1.192, side * 0.535], rcR * 0.9, rcR * 0.9, 10);
      // Bajante frontal curvado abrazando por dentro el pilar A real (vista panorámica limpia desde cockpit!)
      const cageAPts = [];
      for (let i = 0; i <= 8; i++) {
        const t = i / 8;
        const cx = lerp(0.33, 0.80, t);
        const cy =
          lerp(1.192, 0.80, t) +
          Math.sin(t * Math.PI) * 0.024;
        const cz = side * lerp(0.535, topEdgeZ(0.82) - 0.082, t);
        cageAPts.push([cx, cy, cz]);
      }
      bodyTrimDark.addCurvedPipe(cageAPts, rcR * 0.9, rcR * 0.9, 10, 1);
      // Barra lateral anti-intrusión en puerta
      bodyTrimDark.addTube([-0.50, 0.52, side * 0.65], [0.76, 0.36, side * 0.68], rcR * 0.88, rcR * 0.88, 8);
      // Tirantes traseros bajando hacia las torretas de suspensión trasera (visibles por la luneta fastback!)
      bodyTrimDark.addTube([-0.50, 1.15, side * 0.49], [-1.34, 0.78, side * 0.46], rcR * 0.92, rcR * 0.92, 10);
    }
    // Travesaño superior del arco principal, barra horizontal de arneses y cruceta diagonal en X
    bodyTrimDark.addTube([-0.50, 1.175, -0.51], [-0.50, 1.175, 0.51], rcR, rcR, 10);
    bodyTrimDark.addTube([-0.50, 0.78, -0.57], [-0.50, 0.78, 0.57], rcR * 0.95, rcR * 0.95, 10);
    bodyTrimDark.addTube([-0.50, 1.16, -0.49], [-0.50, 0.24, 0.60], rcR * 0.85, rcR * 0.85, 8);
    bodyTrimDark.addTube([-0.50, 1.16, 0.49], [-0.50, 0.24, -0.60], rcR * 0.85, rcR * 0.85, 8);
    // Travesaño superior delantero pegado al borde superior del parabrisas (fuera del campo visual)
    bodyTrimDark.addTube([0.33, 1.196, -0.535], [0.33, 1.196, 0.535], rcR * 0.8, rcR * 0.8, 8);
  }
}
