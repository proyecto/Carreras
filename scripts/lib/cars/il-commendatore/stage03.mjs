import fs from "fs";
import path from "path";
import { PrimBuilder } from "../../glb/prim-builder.mjs";
import { clamp, lerp, smoothstep, evalCurve } from "../../glb/math.mjs";
import { exportCarGlb } from "../index.mjs";
import { applyRideDrop } from "../materials.mjs";
import { buildCanonicalGt3Wheel, buildHubBrakeCalipers } from "../canonical-wheel.mjs";

export function stage03(ctx) {
  const { bodyRosso, bodyCarbon, glassCab, headlights, taillights, wheelTire, wheelRim, wheelBrakeDisc, bodyInterior, bodyMetal, bodyYellow, bodyMirrorGlass, wheelSidewallYellow, bodyRedAccent, X_REAR, X_FRONT, WHEEL_R, RIDE_DROP, HUBS, HW_CURVE, hwAt, beltYAt, SIDE_TOP_Z_OFFSET, topEdgeZ, hoodVentDepth, hoodSurfaceY, ROOF_X0, ROOF_X1, roofYCenter, roofYEdge, roofZEdge, wheelArchCutY } = ctx;

// ---- 6. RETROVISORES AERODINÁMICOS ROSSO CORSA SOBRE BRAZOS EN LA PUERTA ----
for (const side of [-1, 1]) {
  const sx = 0.56;
  const sy = 0.78;
  const sz = side * 0.86;
  const mx = 0.48;
  const my = 0.86;
  const mz = side * 1.045;
  // Brazo fino estilizado
  bodyRosso.addTube([sx, sy, sz], [mx + 0.02, my - 0.01, mz - side * 0.04], 0.016, 0.012, 10);
  // Carcasa lágrima en Rosso Corsa
  const pod = [];
  for (let i = 0; i <= 6; i++) {
    const t = i / 6;
    const x = lerp(mx + 0.08, mx - 0.07, t);
    const rY = 0.040 * Math.sin(clamp(t * 0.88 + 0.12, 0.05, 0.98) * Math.PI);
    const rZ = 0.075 * Math.sin(clamp(t * 0.88 + 0.12, 0.05, 0.98) * Math.PI);
    const ring = [];
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      ring.push([x, my + Math.sin(a) * rY, mz + Math.cos(a) * rZ]);
    }
    pod.push(ring);
  }
  bodyRosso.addLoft(pod, true, true);
  bodyMirrorGlass.addBox(mx - 0.072, mx - 0.064, my - 0.024, my + 0.024, mz - 0.055, mz + 0.055);
}

// ---- 7. INTERIOR HIPERDEPORTIVO ITALIANO: CARBONO, CUERO CON COSTURAS ROJAS, DOBLE AIREADOR CROMADO Y PUENTE CENTRAL ----
{
  // Suelo plano de carbono
  bodyCarbon.addBox(X_REAR + 0.08, X_FRONT - 0.1, 0.072, 0.095, -0.84, 0.84);
  // Pasos de rueda interiores sellados + paredes laterales de fibra de carbono del vano motor V12 (tapan 100% las ruedas traseras)
  for (const side of [-1, 1]) {
    // Paso de rueda delantero sellado
    bodyInterior.addBox(0.92, 1.48, 0.14, 0.64, side * 0.56, side * 0.82);
    // Paso de rueda trasero sellado en carbono por encima del neumático (y = 0.79 m > 0.70 m del neumático)
    bodyCarbon.addBox(-1.70, -0.84, 0.14, 0.79, side * 0.52, side * 0.88);
    // Pared longitudinal de carbono cerrando el vano motor V12 de lado a lado hasta los contrafuertes (0 vista de ruedas)
    bodyCarbon.addBox(-1.82, -0.66, 0.14, 0.845, side * 0.47, side * 0.53);
  }
  // Mamparo trasero de carbono + suelo interior acanalado
  bodyCarbon.addBox(-0.76, -0.62, 0.12, 0.98, -0.66, 0.66);

  // Paneles interiores de puerta en fibra de carbono con tirador vertical ergonómico y altavoz circular
  for (const side of [-1, 1]) {
    const zDoor = side * 0.69;
    bodyCarbon.addBox(-0.52, 0.68, 0.14, 0.66, zDoor - side * 0.02, zDoor + side * 0.02);
    // Tirador vertical de puerta en cuero oscuro
    bodyInterior.addTube([0.36, 0.44, zDoor - side * 0.04], [0.32, 0.58, zDoor - side * 0.04], 0.016, 0.016, 8);
    // Altavoz circular delantero en la puerta con aro metálico
    bodyMetal.addTube([0.46, 0.36, zDoor - side * 0.012], [0.46, 0.36, zDoor - side * 0.032], 0.068, 0.066, 18);
    bodyInterior.addTube([0.46, 0.36, zDoor - side * 0.026], [0.46, 0.36, zDoor - side * 0.035], 0.056, 0.054, 18);
  }

  // Salpicadero superior continuo en fibra de carbono vista (bajo y limpio)
  bodyCarbon.addBox(0.42, 0.84, 0.58, 0.655, -0.68, 0.68);
  // Almohadilla lateral del copiloto en cuero negro rebajada + línea fina de costura roja
  bodyInterior.addBox(0.35, 0.78, 0.49, 0.605, 0.14, 0.66);
  bodyRedAccent.addBox(0.342, 0.358, 0.542, 0.548, 0.15, 0.65); // Costura roja horizontal en salpicadero copiloto
  // Reposapiés inclinado de aluminio metálico en la zona baja del copiloto
  const footRest = [
    [
      [0.62, 0.15, 0.16],
      [0.62, 0.15, 0.58],
    ],
    [
      [0.78, 0.36, 0.16],
      [0.78, 0.36, 0.58],
    ],
  ];
  bodyMetal.addGrid(footRest, true);

  // CÚPULA OVALADA REDONDEADA DEL CUADRO DE INSTRUMENTOS (piloto, z = -0.37)
  {
    const cz = -0.37;
    const cy = 0.695;
    const hoodRings = [];
    for (const [hx, rZ, rY] of [
      [0.34, 0.165, 0.095],
      [0.44, 0.172, 0.102],
      [0.58, 0.155, 0.085],
    ]) {
      const ring = [];
      for (let k = 0; k <= 12; k++) {
        const a = (k / 12) * Math.PI; // Arco superior ovalado de 0 a PI
        ring.push([hx, cy - 0.025 + Math.sin(a) * rY, cz + Math.cos(a) * rZ]);
      }
      hoodRings.push(ring);
    }
    bodyInterior.addLoft(hoodRings, false, false);
    // Panel interior oscuro del cuadro
    bodyCarbon.addBox(0.42, 0.46, 0.63, 0.76, cz - 0.15, cz + 0.15);
    // Gran tacómetro central ROJO con aro metálico cromado + dos relojes laterales con aros cromados
    bodyMetal.addTube([0.425, 0.70, cz], [0.405, 0.70, cz], 0.056, 0.054, 20);
    bodyRedAccent.addTube([0.415, 0.70, cz], [0.400, 0.70, cz], 0.048, 0.048, 20);
    bodyYellow.addBox(0.396, 0.402, 0.696, 0.735, cz - 0.004, cz + 0.004); // Aguja amarilla del tacómetro
    for (const dz of [-0.095, 0.095]) {
      bodyMetal.addTube([0.425, 0.69, cz + dz], [0.408, 0.69, cz + dz], 0.038, 0.036, 16);
      bodyInterior.addTube([0.415, 0.69, cz + dz], [0.404, 0.69, cz + dz], 0.032, 0.032, 16);
    }
  }

  // TORRETA CENTRAL DE FIBRA DE CARBONO CON DOS GRANDES AIREADORES CIRCULARES CROMADOS + 3 DIALES CLIMA
  {
    // Carenado central de carbono envolviendo los dos aireadores
    bodyCarbon.addBox(0.37, 0.56, 0.49, 0.68, -0.145, 0.145);
    // Dos grandes toberas circulares de ventilación con aro cromado y cruceta interior metálica
    for (const vz of [-0.068, 0.068]) {
      const vy = 0.612;
      // Aro exterior cromado grueso sobresaliendo hacia cabina
      bodyMetal.addTube([0.41, vy, vz], [0.345, vy, vz], 0.050, 0.046, 20);
      // Interior oscuro hundido de la tobera
      bodyInterior.addTube([0.40, vy, vz], [0.342, vy, vz], 0.039, 0.039, 18);
      // Cruceta interna metálica + pomo central
      bodyMetal.addBox(0.340, 0.360, vy - 0.004, vy + 0.004, vz - 0.038, vz + 0.038);
      bodyMetal.addBox(0.340, 0.360, vy - 0.038, vy + 0.038, vz - 0.004, vz + 0.004);
      bodyMetal.addTube([0.355, vy, vz], [0.335, vy, vz], 0.011, 0.010, 10);
    }
    // 3 diales circulares de climatización debajo de los aireadores
    for (const kz of [-0.078, 0.0, 0.078]) {
      const ky = 0.522;
      bodyMetal.addTube([0.38, ky, kz], [0.348, ky, kz], 0.022, 0.020, 14);
      bodyInterior.addTube([0.36, ky, kz], [0.342, ky, kz], 0.017, 0.016, 14);
    }
  }

  // CONSOLA CENTRAL TIPO PUENTE FLOTANTE EN FIBRA DE CARBONO + BOTONERA VERTICAL CON BOTÓN START ROJO
  {
    // Puente inclinado en carbono desde debajo de los diales hasta el túnel central
    const bridgeRings = [
      [
        [0.36, 0.48, -0.062],
        [0.36, 0.48, 0.062],
        [0.44, 0.43, 0.088],
        [0.44, 0.43, -0.088],
      ],
      [
        [0.08, 0.25, -0.058],
        [0.08, 0.25, 0.058],
        [0.18, 0.20, 0.092],
        [0.18, 0.20, -0.092],
      ],
    ];
    bodyCarbon.addLoft(bridgeRings, true, true);

    // Botón rojo grande START arriba de la columna central (rasgo inconfundible)
    bodyMetal.addTube([0.325, 0.445, 0.0], [0.300, 0.460, 0.0], 0.024, 0.022, 16);
    bodyRedAccent.addTube([0.312, 0.452, 0.0], [0.294, 0.464, 0.0], 0.019, 0.018, 16);
    // 3 botones circulares verticales debajo del START (warning, R/launch, selector metálico)
    for (const [bx, by, mat] of [
      [0.265, 0.402, bodyInterior],
      [0.215, 0.360, bodyInterior],
      [0.145, 0.302, bodyMetal],
    ]) {
      bodyMetal.addTube([bx + 0.015, by - 0.010, 0.0], [bx - 0.006, by + 0.004, 0.0], 0.016, 0.015, 14);
      mat.addTube([bx + 0.005, by - 0.003, 0.0], [bx - 0.010, by + 0.007, 0.0], 0.012, 0.011, 14);
    }

    // Túnel central horizontal en carbono + placa metálica identificativa
    bodyCarbon.addBox(-0.56, 0.14, 0.12, 0.255, -0.095, 0.095);
    bodyMetal.addBox(-0.04, 0.04, 0.254, 0.262, -0.045, 0.045);
  }

  // DOS BAQUETS ESCULPIDOS EN CUERO ROJO INTEGRAL CON CARCASA DE CARBONO, HOMBROS ENVOLVENTES Y DOBLE OJAL DE ARNÉS
  for (const sz of [-0.36, 0.36]) {
    // 1) Banqueta anatómica roja curvada hacia arriba en la parte delantera + carcasa de carbono debajo
    const baseSlices = [
      // [x, yBot, yTop, halfW, bolsterH]
      [-0.45, 0.14, 0.215, 0.21, 0.085],
      [-0.30, 0.145, 0.220, 0.22, 0.095],
      [-0.14, 0.155, 0.232, 0.22, 0.090],
      [0.02, 0.175, 0.248, 0.205, 0.068],
      [0.10, 0.190, 0.235, 0.185, 0.035],
    ];
    const cushionRings = [];
    const shellBaseRings = [];
    for (const [bx, by0, by1, bhw, bh] of baseSlices) {
      // Perfil cóncavo en U del cojín rojo (centro hundido, orejeras laterales altas)
      cushionRings.push([
        [bx, by1 + bh, sz - bhw],
        [bx, by1 + bh * 0.92, sz - bhw * 0.80],
        [bx, by1 + 0.008, sz - bhw * 0.52],
        [bx, by1, sz],
        [bx, by1 + 0.008, sz + bhw * 0.52],
        [bx, by1 + bh * 0.92, sz + bhw * 0.80],
        [bx, by1 + bh, sz + bhw],
        [bx, by0 + 0.02, sz + bhw * 0.94],
        [bx, by0 + 0.02, sz - bhw * 0.94],
      ]);
      shellBaseRings.push([
        [bx, by0 + 0.015, sz - bhw * 0.96],
        [bx, by0 + 0.015, sz + bhw * 0.96],
        [bx, by0 - 0.012, sz + bhw * 0.88],
        [bx, by0 - 0.012, sz - bhw * 0.88],
      ]);
    }
    bodyRedAccent.addLoft(cushionRings, true, true);
    bodyCarbon.addLoft(shellBaseRings, true, true);
    // Remates oscuros de carbono en la punta delantera de las orejeras de los muslos (como en la foto)
    for (const sSide of [-1, 1]) {
      bodyCarbon.addTube(
        [-0.02, 0.295, sz + sSide * 0.195],
        [0.08, 0.268, sz + sSide * 0.182],
        0.022,
        0.018,
        8,
      );
    }

    // 2) Respaldo anatómico esculpido en cuero rojo: cintura estrecha -> hombros anchos -> reposacabezas en lágrima redondeada
    const backSlices = [
      // [y, xBack, halfW, bolsterForward]
      [0.22, -0.44, 0.210, 0.115], // Base lumbar
      [0.34, -0.47, 0.218, 0.125], // Orejeras lumbares anchas
      [0.48, -0.50, 0.192, 0.095], // Cintura estilizada
      [0.62, -0.53, 0.232, 0.110], // Hombros anchos envolventes
      [0.72, -0.55, 0.215, 0.075], // Zona de ojales de arnés
      [0.80, -0.565, 0.145, 0.032], // Estrechamiento hacia el reposacabezas
      [0.87, -0.575, 0.105, 0.014], // Corona redondeada del reposacabezas
      [0.91, -0.580, 0.055, 0.004], // Remate superior en lágrima suave
    ];
    const backRedRings = [];
    const backCarbonRings = [];
    for (const [by, bx, bhw, bFwd] of backSlices) {
      backRedRings.push([
        [bx + bFwd, by, sz - bhw],
        [bx + bFwd * 0.88, by, sz - bhw * 0.78],
        [bx + 0.042, by, sz - bhw * 0.45],
        [bx + 0.036, by, sz],
        [bx + 0.042, by, sz + bhw * 0.45],
        [bx + bFwd * 0.88, by, sz + bhw * 0.78],
        [bx + bFwd, by, sz + bhw],
        [bx, by, sz + bhw * 0.92],
        [bx - 0.012, by, sz],
        [bx, by, sz - bhw * 0.92],
      ]);
      // Carcasa trasera monocoque en fibra de carbono vista detrás del cuero rojo
      backCarbonRings.push([
        [bx - 0.002, by, sz - bhw * 0.90],
        [bx - 0.002, by, sz + bhw * 0.90],
        [bx - 0.024, by, sz + bhw * 0.78],
        [bx - 0.028, by, sz],
        [bx - 0.024, by, sz - bhw * 0.78],
      ]);
    }
    bodyRedAccent.addLoft(backRedRings, true, true);
    bodyCarbon.addLoft(backCarbonRings, true, true);

    // 3) Doble ojal de paso de arnés bajo el reposacabezas (hueco oscuro en carbono + bisel fino metálico)
    for (const hSide of [-1, 1]) {
      const hz = sz + hSide * 0.068;
      const hy = 0.742;
      const hx = -0.522;
      // Bisel metálico/oscuro ovalado-trapezoidal inclinado siguiendo el respaldo
      bodyMetal.addBox(hx - 0.012, hx + 0.028, hy - 0.032, hy + 0.032, hz - 0.038, hz + 0.038);
      bodyCarbon.addBox(hx - 0.018, hx + 0.032, hy - 0.024, hy + 0.024, hz - 0.030, hz + 0.030);
    }
  }

  // VOLANTE DEPORTIVO CARBONO + CUERO DE BASE PLANA, LEDS SUPERIORES, BOTÓN AMARILLO Y GRANDES LEVAS F1
  {
    const wx = 0.21,
      wy = 0.625,
      wz = -0.37;
    // Columna de dirección de carbono
    bodyCarbon.addTube([wx + 0.19, wy + 0.025, wz], [wx + 0.01, wy, wz], 0.026, 0.024, 12);
    // Centro del volante (airbag/núcleo en cuero oscuro + emblema amarillo central)
    bodyInterior.addBox(wx - 0.018, wx + 0.018, wy - 0.058, wy + 0.058, wz - 0.068, wz + 0.068);
    bodyCarbon.addBox(wx - 0.012, wx + 0.016, wy - 0.022, wy + 0.022, wz - 0.132, wz + 0.132);
    bodyYellow.addBox(wx - 0.022, wx - 0.014, wy - 0.022, wy + 0.022, wz - 0.017, wz + 0.017);

    // Aro ergonómico de base plana: parte superior en carbono visto + agarres laterales en cuero negro
    const N_RIM = 24;
    const rimPts = [];
    for (let i = 0; i < N_RIM; i++) {
      const a = (i / N_RIM) * Math.PI * 2;
      const py = wy + Math.sin(a) * 0.138;
      const pz = wz + Math.cos(a) * 0.146;
      const clampedY = Math.max(wy - 0.118, py);
      rimPts.push([wx, clampedY, pz, Math.sin(a)]);
    }
    for (let i = 0; i < N_RIM; i++) {
      const p0 = rimPts[i];
      const p1 = rimPts[(i + 1) % N_RIM];
      const isTopCarbon = p0[3] > 0.65 && p1[3] > 0.65;
      (isTopCarbon ? bodyCarbon : bodyInterior).addTube(
        [p0[0], p0[1], p0[2]],
        [p1[0], p1[1], p1[2]],
        0.016,
        0.016,
        8,
        false,
      );
    }
    // 5 LEDs de cambio en la corona superior de carbono
    for (let k = -2; k <= 2; k++) {
      const lz = wz + k * 0.016;
      taillights.addBox(wx - 0.018, wx - 0.008, wy + 0.130, wy + 0.142, lz - 0.004, lz + 0.004);
    }
    // Grandes levas de cambio F1 en carbono/titanio detrás del volante
    for (const pSide of [-1, 1]) {
      bodyCarbon.addBox(wx + 0.036, wx + 0.048, wy - 0.055, wy + 0.088, wz + pSide * 0.095, wz + pSide * 0.145);
      bodyMetal.addBox(wx + 0.034, wx + 0.038, wy + 0.045, wy + 0.082, wz + pSide * 0.105, wz + pSide * 0.135);
    }
  }

  // JAULA ANTIVUELCO FIA GT3 COMPLETA EN TITANIO CEPILLADO (arco principal + X trasera + pilares A + barras de puerta + tirantes V12)
  {
    const rMain = 0.020;
    const rSub = 0.016;
    const xHoop = -0.58;
    const yTopRear = roofYEdge(xHoop) - 0.045;
    const zTopRear = roofZEdge(xHoop) - 0.055;
    const xFrontTop = ROOF_X1 - 0.03;
    const yTopFront = roofYEdge(xFrontTop) - 0.042;
    const zTopFront = roofZEdge(xFrontTop) - 0.055;

    // Travesaño superior del arco principal + travesaño superior del parabrisas + barra horizontal de arneses
    bodyMetal.addTube([xHoop, yTopRear + 0.015, -zTopRear], [xHoop, yTopRear + 0.015, zTopRear], rMain, rMain, 10);
    bodyMetal.addTube([xFrontTop, yTopFront + 0.012, -zTopFront], [xFrontTop, yTopFront + 0.012, zTopFront], rSub, rSub, 10);
    bodyMetal.addTube([xHoop + 0.01, 0.72, -0.55], [xHoop + 0.01, 0.72, 0.55], rSub, rSub, 10);

    // Cruceta diagonal en X dentro del arco principal trasero
    bodyMetal.addTube([xHoop, 0.22, -0.55], [xHoop, yTopRear, zTopRear - 0.02], rSub, rSub, 10);
    bodyMetal.addTube([xHoop, 0.22, 0.55], [xHoop, yTopRear, -(zTopRear - 0.02)], rSub, rSub, 10);

    for (const side of [-1, 1]) {
      const zBot = side * 0.59;
      const zTopR = side * zTopRear;
      const zTopF = side * zTopFront;
      const zDoorBar = side * 0.635;

      // Montante vertical del arco principal
      bodyMetal.addTube([xHoop, 0.16, zBot], [xHoop, yTopRear, zTopR], rMain, rMain, 10);
      // Larguero superior lateral siguiendo el techo hasta el pilar A
      bodyMetal.addTube([xHoop, yTopRear, zTopR], [xFrontTop, yTopFront, zTopF], rMain, rMain, 10);
      // Barra delantera interior pegada al pilar A bajando hasta el suelo
      bodyMetal.addTube([xFrontTop, yTopFront, zTopF], [0.74, 0.73, side * 0.64], rSub, rSub, 10);
      bodyMetal.addTube([0.74, 0.73, side * 0.64], [0.74, 0.18, side * 0.65], rSub, rSub, 10);

      // Barras laterales en X de protección de puertas (FIA GT3 door bars)
      bodyMetal.addTube([xHoop + 0.04, 0.22, zDoorBar], [0.70, 0.52, zDoorBar], rSub, rSub, 10);
      bodyMetal.addTube([xHoop + 0.04, 0.54, zDoorBar], [0.70, 0.22, zDoorBar], rSub, rSub, 10);

      // Tirante trasero conectando el arco principal con las torretas del vano motor V12
      bodyMetal.addTube([xHoop, yTopRear - 0.02, zTopR], [-1.26, 0.78, side * 0.45], rSub, rSub, 10);
    }
  }
}
}
