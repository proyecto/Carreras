import fs from "fs";
import path from "path";
import { PrimBuilder } from "../../glb/prim-builder.mjs";
import { clamp, lerp, smoothstep, evalCurve } from "../../glb/math.mjs";
import { exportCarGlb } from "../index.mjs";

export function stage02(ctx) {
  const { bodyBlue, bodyCarbon, bodyTrimDark, glassCabin, glassHeadlight, headlights, taillights, interiorPorcelain, interiorSlate, interiorPapaya, bodyMetal, cockpitLeds, bodyCalipers, bodyMirrorGlass, wheelTire, wheelRim, wheelBrakeDisc, X_REAR, X_FRONT, WHEEL_R, RIDE_DROP, XF_HUB, XR_HUB, HUBS, HW_CURVE, hwAt, beltYAt, SIDE_TOP_TUMBLE, topEdgeZ, flankZAbs, hoodSculptDepth, hoodSurfaceY, ROOF_X_FRONT, ROOF_X_REAR, roofYCenter, roofYEdge, roofZEdge, wheelArchCutY } = ctx;

// ============================================================================
// 3. FRONTAL SHARK-NOSE LIMPIO DEL 720S GT3 + BOCA INFERIOR BAJA + GRAN SPLITTER Y FLICKS/CANARDS
// ============================================================================
{
  bodyTrimDark.addBox(X_FRONT - 0.20, X_FRONT - 0.03, 0.090, 0.27, -0.64, 0.64);

  // Morro tiburón liso en Azul Curacao sin parrilla superior (toda la refrigeración entra bajo el labio y por las cuencas oculares!)
  const sharkNose = [];
  for (let iv = 0; iv <= 10; iv++) {
    const v = iv / 10;
    const row = [];
    for (let j = 0; j <= 34; j++) {
      const s = lerp(-1, 1, j / 34);
      const zeTop = topEdgeZ(X_FRONT);
      const zBot = flankZAbs(X_FRONT, 0);
      const z = s * lerp(zBot, zeTop, v);
      // En v > 0.52 sobresale el pico afilado de tiburón del 720S; debajo (v < 0.52) se hunde la toma inferior de carbono
      const sharkBeak = smoothstep(0.35, 0.78, v) * (1 - smoothstep(0.88, 1.0, v)) * 0.085 * (1 - 0.35 * s * s);
      const lowerRecess = (1 - smoothstep(0.15, 0.55, v)) * -0.048;
      const x = X_FRONT + (1 - s * s) * 0.065 * v + sharkBeak + lowerRecess;
      const yTop = hoodSurfaceY(X_FRONT, clamp(z, -zeTop, zeTop));
      row.push([x, lerp(0.096, yTop, v), z]);
    }
    sharkNose.push(row);
  }
  bodyBlue.addGrid(sharkNose, false);

  // Toma aerodinámica inferior ancha y baja en carbono bajo el pico de tiburón (y = 0.096 .. 0.205)
  const lowIntake = [];
  for (let iv = 0; iv <= 4; iv++) {
    const v = iv / 4;
    const hwM = lerp(0.54, 0.46, v);
    const row = [];
    for (let iz = 0; iz <= 22; iz++) {
      const s = lerp(-1, 1, iz / 22);
      row.push([X_FRONT + (1 - s * s) * 0.020 - 0.028, lerp(0.096, 0.205, v), s * hwM]);
    }
    lowIntake.push(row);
  }
  bodyTrimDark.addGrid(lowIntake, false);

  // Gran splitter delantero 720S GT3 extendido con aletas laterales integradas (dive flicks)
  const splitRings = [];
  for (let j = 0; j <= 36; j++) {
    const s = lerp(-1, 1, j / 36);
    const a = Math.abs(s);
    const z = s * 0.96;
    const xFront = X_FRONT + 0.145 - Math.pow(a, 1.85) * 0.31;
    const xBack = xFront - 0.30;
    splitRings.push([
      [xBack, 0.096, z],
      [xFront - 0.012, 0.094, z],
      [xFront, 0.086, z],
      [xFront - 0.010, 0.077, z],
      [xBack, 0.077, z],
    ]);
  }
  bodyCarbon.addLoft(splitRings, true, true);

  // Correa de remolque FIA delantera en Naranja Papaya
  interiorPapaya.addBox(X_FRONT + 0.05, X_FRONT + 0.11, 0.105, 0.115, -0.02, 0.02);

  // Doble canard / flick aerodinámico envolvente 720S GT3
  for (const side of [-1, 1]) {
    for (const [yOff, xShift] of [
      [0.0, 0.0],
      [0.076, -0.050],
    ]) {
      const xF = 2.20 + xShift,
        xB = 1.92 + xShift;
      const vF = 0.24 + yOff,
        vB = 0.34 + yOff;
      const zInF = side * (flankZAbs(xF, vF) - 0.015);
      const zInB = side * (flankZAbs(xB, vB) - 0.015);
      const zOutF = side * (flankZAbs(xF, vF) + 0.074);
      const zOutB = side * (flankZAbs(xB, vB) + 0.082);
      const cA = [
        [xF, 0.168 + yOff, zInF],
        [xB, 0.242 + yOff, zInB],
        [xB, 0.253 + yOff, zInB],
        [xF, 0.178 + yOff, zInF],
      ];
      const cB = [
        [xF - 0.03, 0.182 + yOff, zOutF],
        [xB + 0.01, 0.262 + yOff, zOutB],
        [xB + 0.01, 0.272 + yOff, zOutB],
        [xF - 0.03, 0.192 + yOff, zOutF],
      ];
      bodyCarbon.addLoft(side === 1 ? [cA, cB] : [cB, cA], true, true);
    }
  }
}

// ============================================================================
// 4. CÚPULA 360° EN LÁGRIMA MONOCAGE II TIPO CAZA + FLYING BUTTRESSES ACRISTALADOS
// ============================================================================
{
  function roofFrontX(zn) {
    return ROOF_X_FRONT + (1 - zn * zn) * 0.08;
  }

  // Panel central del techo Monocage II en fibra de carbono brillante (las puertas diedras suben hasta el techo!)
  {
    const grid = [];
    for (let i = 0; i <= 16; i++) {
      const u = i / 16;
      const row = [];
      for (let j = 0; j <= 12; j++) {
        const s = lerp(-1, 1, j / 12);
        const zn = Math.abs(s);
        const x = lerp(ROOF_X_REAR, roofFrontX(zn), u);
        const ze = roofZEdge(x);
        row.push([x, lerp(roofYCenter(x), roofYEdge(x), zn * zn), s * ze]);
      }
      grid.push(row);
    }
    bodyCarbon.addGrid(grid, true);
  }

  for (const side of [-1, 1]) {
    // Pilares A ultrafinos en fibra de carbono (visibilidad panorámica Monocage II)
    const pAPts = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      pAPts.push([
        lerp(0.96, ROOF_X_FRONT + 0.01, t),
        lerp(beltYAt(0.96) - 0.004, roofYEdge(ROOF_X_FRONT) - 0.004, t) + Math.sin(t * Math.PI) * 0.026,
        side * lerp(topEdgeZ(0.96) - 0.048, roofZEdge(ROOF_X_FRONT) - 0.008, t),
      ]);
    }
    bodyCarbon.addCurvedPipe(pAPts, 0.018, 0.015, 10, 1);

    // Pilar B fino retrasado dejando paso a los contrafuertes acristalados 360°
    bodyCarbon.addTube(
      [-0.32, beltYAt(-0.32), side * (topEdgeZ(-0.32) - 0.055)],
      [ROOF_X_REAR + 0.02, roofYEdge(ROOF_X_REAR) - 0.008, side * (roofZEdge(ROOF_X_REAR) - 0.010)],
      0.015,
      0.013,
      8,
    );

    // CONTRAFUEGOS FLOTANTES ("FLYING BUTTRESSES") DEL 720S EN AZUL CURACAO:
    // Perfiles alares en lágrima que nacen del techo Monocage II y se funden suavemente dentro del hombro trasero!
    const buttressRings = [];
    for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      const bx = lerp(ROOF_X_REAR, -1.58, t);
      const by =
        lerp(roofYEdge(ROOF_X_REAR) - 0.008, beltYAt(-1.58) - 0.006, Math.pow(t, 0.90)) +
        Math.sin(t * Math.PI) * 0.022;
      const bz = side * lerp(roofZEdge(ROOF_X_REAR) - 0.015, topEdgeZ(-1.58) - 0.12, Math.pow(t, 0.80));
      const wZ = lerp(0.038, 0.055, t) * (1 - Math.pow(t, 6) * 0.5);
      const hY = lerp(0.018, 0.008, t);
      const ring = [
        [bx, by + hY, bz - wZ],
        [bx, by + hY * 0.7, bz + wZ],
        [bx, by - hY, bz + wZ * 0.8],
        [bx, by - hY * 0.8, bz - wZ * 0.8],
      ];
      buttressRings.push(side > 0 ? ring : ring.slice().reverse());
    }
    bodyBlue.addLoft(buttressRings, true, true);

    // Hombro exterior trasero cerrando desde el flanco (topEdgeZ) hacia la cubierta baja del motor V8 (x = -0.34 .. -2.20)
    const deckShoulder = [];
    for (let i = 0; i <= 16; i++) {
      const t = i / 16;
      const x = lerp(-0.34, X_REAR, t);
      const yOut = beltYAt(x);
      const zOut = side * topEdgeZ(x);
      const yIn = lerp(0.82, 0.805, t);
      const zIn = side * lerp(0.56, 0.50, t);
      deckShoulder.push(
        side === 1
          ? [
              [x, yIn, zIn],
              [x, yOut, zOut],
            ]
          : [
              [x, yOut, zOut],
              [x, yIn, zIn],
            ],
      );
    }
    bodyBlue.addGrid(deckShoulder, true);
  }

  // Parabrisas en burbuja muy curvado tipo caza + limpiaparabrisas vertical
  {
    const wsGrid = [];
    for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      const hw = lerp(roofZEdge(ROOF_X_FRONT) - 0.008, topEdgeZ(0.96) - 0.050, t);
      const row = [];
      for (let j = 0; j <= 18; j++) {
        const s = lerp(-1, 1, j / 18);
        const s2 = s * s;
        const xTop = roofFrontX(Math.abs(s));
        const xBot = 0.96 + (1 - s2) * 0.16;
        const x = lerp(xTop, xBot, t);
        const yC =
          lerp(roofYCenter(xTop) - 0.005, beltYAt(0.96) + 0.008, t) +
          Math.sin(t * Math.PI) * 0.030;
        row.push([x, yC - s2 * 0.028, s * hw]);
      }
      wsGrid.push(row);
    }
    glassCabin.addGrid(wsGrid, true);
    bodyTrimDark.addTube([1.08, 0.818, 0.0], [0.58, 1.152, 0.01], 0.007, 0.006, 6);
  }

  // Ventanillas laterales continuas 360° en lágrima (desde x = +0.95 hasta x = -1.05 bajo el flying buttress!)
  for (const side of [-1, 1]) {
    const winXs = [-1.05, -0.80, -0.56, -0.34, -0.08, 0.22, 0.52, 0.74, 0.95];
    const winGrid = [];
    for (const x of winXs) {
      let yTop, zTopAbs;
      if (x >= ROOF_X_FRONT) {
        const u = (x - ROOF_X_FRONT) / (0.96 - ROOF_X_FRONT);
        yTop = lerp(roofYEdge(ROOF_X_FRONT) - 0.010, beltYAt(0.96) + 0.004, u) + Math.sin(u * Math.PI) * 0.022;
        zTopAbs = lerp(roofZEdge(ROOF_X_FRONT) - 0.010, topEdgeZ(0.96) - 0.050, u);
      } else if (x >= ROOF_X_REAR) {
        yTop = roofYEdge(x) - 0.010;
        zTopAbs = roofZEdge(x) - 0.010;
      } else {
        const u = (ROOF_X_REAR - x) / (ROOF_X_REAR - -1.06);
        yTop = lerp(roofYEdge(ROOF_X_REAR) - 0.010, beltYAt(-1.06) + 0.03, u);
        zTopAbs = lerp(roofZEdge(ROOF_X_REAR) - 0.012, topEdgeZ(-1.06) - 0.14, Math.pow(u, 0.8));
      }
      const uTail = x < -0.34 ? clamp((-0.34 - x) / 0.72, 0, 1) : 0;
      const yBot = beltYAt(x) + 0.004;
      const zBotAbs = lerp(topEdgeZ(x) - 0.048, topEdgeZ(-1.06) - 0.14, Math.pow(uTail, 1.4));
      winGrid.push([
        [x, yBot, side * zBotAbs],
        [x, lerp(yBot, yTop, 0.52), side * (lerp(zBotAbs, zTopAbs, 0.52) + 0.012)],
        [x, yTop, side * zTopAbs],
      ]);
    }
    glassCabin.addGrid(winGrid, side === -1);
  }

  // Luneta trasera en lágrima bajo el puente de los flying buttresses mostrando el V8 4.0L M840T
  {
    const rwGrid = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      const x = lerp(-1.58, ROOF_X_REAR, t);
      const y = lerp(0.822, roofYCenter(ROOF_X_REAR) - 0.008, Math.pow(t, 0.86));
      const hw = lerp(0.42, roofZEdge(ROOF_X_REAR) - 0.018, t);
      const row = [];
      for (let j = 0; j <= 10; j++) {
        const s = lerp(-1, 1, j / 10);
        row.push([x, y - s * s * 0.016, s * hw]);
      }
      rwGrid.push(row);
    }
    glassCabin.addGrid(rwGrid, true);

    // Cubierta trasera baja de rejilla/carbono (-2.20 .. -1.58) con labio aerodinámico curvado del 720S
    const tailDeck = [];
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      const x = lerp(X_REAR, -1.58, t);
      const row = [];
      for (let j = 0; j <= 10; j++) {
        const s = lerp(-1, 1, j / 10);
        const lip = (1 - t) * 0.018 * (1 - 0.4 * s * s);
        row.push([x, 0.808 + lip, s * 0.52]);
      }
      tailDeck.push(row);
    }
    bodyCarbon.addGrid(tailDeck, true);
  }
}

// ============================================================================
// 5. ZAGA CURVADA 720S GT3: FINOS ARCOS LED CURVOS, ESCAPES ALTOS DE TITANIO Y ALERÓN SWAN-NECK CONTORNEADO
// ============================================================================
{
  // Marco trasero y esquinas curvadas en Azul Curacao soldadas a 0.000 mm con los flancos en X_REAR
  for (const side of [-1, 1]) {
    const cheek = [];
    for (let iv = 0; iv <= 10; iv++) {
      const v = iv / 10;
      const y = lerp(0.22, 0.805, v);
      const zOut = side * flankZAbs(X_REAR, v);
      const zIn = side * Math.min(0.72, Math.abs(zOut) - 0.02);
      cheek.push(
        side > 0
          ? [
              [X_REAR - 0.02, y, zIn],
              [X_REAR, y, zOut],
            ]
          : [
              [X_REAR, y, zOut],
              [X_REAR - 0.02, y, zIn],
            ],
      );
    }
    bodyBlue.addGrid(cheek, true);
  }

  // Rejilla trasera completa oscura entre el difusor y el labio superior curvado del 720S
  bodyTrimDark.addBox(X_REAR - 0.02, X_REAR + 0.05, 0.35, 0.80, -0.74, 0.74);

  // FINOS ARCOS ÓPTICOS LED CURVADOS DEL 720S SIGUIENDO EL PERFIL ONDULADO DE LA COLA!
  for (const side of [-1, 1]) {
    const arcPts = [];
    for (let k = 0; k <= 12; k++) {
      const u = k / 12; // 0 = interior (z=±0.28) -> 1 = esquina exterior (z=±0.75)
      const z = side * lerp(0.28, 0.755, u);
      // Arco convexo elegante que sube y cae ligeramente hacia la esquina exterior (firma 100% McLaren 720S)
      const y = 0.745 + Math.sin(u * Math.PI * 0.82) * 0.048 - u * 0.018;
      const x = X_REAR - (1 - u * u) * 0.035 - 0.012 + Math.pow(Math.max(0, u - 0.75) / 0.25, 1.8) * 0.09;
      arcPts.push([x, y, z]);
    }
    taillights.addCurvedPipe(arcPts, 0.0085, 0.0075, 10, 1);
  }

  // DOS ESCAPES ALTOS EN TITANIO CEPILLADO EN LA PARTE SUPERIOR DE LA ZAGA (Y = 0.665, Z = ±0.20, rasgo puro 720S!)
  for (const side of [-1, 1]) {
    const ez = side * 0.195;
    const ey = 0.665;
    bodyCarbon.addTube([X_REAR + 0.04, ey, ez], [X_REAR - 0.035, ey, ez], 0.060, 0.058, 20, false);
    bodyMetal.addTube([X_REAR + 0.08, ey, ez], [X_REAR - 0.058, ey, ez], 0.048, 0.046, 20, false);
    bodyTrimDark.addTube([X_REAR + 0.06, ey, ez], [X_REAR - 0.054, ey, ez], 0.040, 0.039, 18, false);
  }
  // Luz central de lluvia FIA
  taillights.addBox(X_REAR - 0.045, X_REAR - 0.020, 0.39, 0.455, -0.028, 0.028);

  // Difusor trasero Venturi agresivo 720S GT3 + suelo plano
  {
    bodyCarbon.addBox(-1.62, X_FRONT - 0.18, 0.078, 0.098, -0.74, 0.74);
    const diffRamp = [];
    for (let ix = 0; ix <= 10; ix++) {
      const t = ix / 10;
      const x = lerp(-1.62, X_REAR - 0.055, t);
      const y = lerp(0.080, 0.348, t * t * 0.64 + t * 0.36);
      diffRamp.push([
        [x, y, -0.74],
        [x, y, 0.74],
      ]);
    }
    bodyCarbon.addGrid(diffRamp, true);
    bodyCarbon.addBox(X_REAR - 0.062, X_REAR, 0.338, 0.360, -0.75, 0.75);

    for (const fz of [-0.63, -0.42, -0.20, 0.20, 0.42, 0.63]) {
      const finRings = [];
      for (let ix = 0; ix <= 6; ix++) {
        const t = ix / 6;
        const x = lerp(-1.56, X_REAR - 0.068, t);
        const yTop = lerp(0.086, 0.345, t * t * 0.64 + t * 0.36);
        const yBot = lerp(0.078, 0.122, t * t);
        finRings.push([
          [x, yBot, fz - 0.0055],
          [x, yTop, fz - 0.0055],
          [x, yTop, fz + 0.0055],
          [x, yBot, fz + 0.0055],
        ]);
      }
      bodyCarbon.addLoft(finRings, true, true);
    }
  }

  // ALERÓN SWAN-NECK CONTORNEADO 720S GT3 CON PILONES CENTRALES ESTRECHOS Y ENDPLATES ESCALONADOS
  {
    const wingY = 1.175;
    const wingHalfZ = 0.975;
    const chord = 0.305;
    const wingRings = [];
    for (let j = 0; j <= 28; j++) {
      const s = lerp(-1, 1, j / 28);
      const z = s * wingHalfZ;
      // Onda central 3D característica del plano principal del 720S GT3
      const wave = Math.cos(s * Math.PI) * -0.018;
      const sweep = s * s * 0.038;
      const ring = [];
      for (let k = 0; k < 14; k++) {
        const a = (k / 14) * Math.PI * 2;
        const u = 0.5 * (1 - Math.cos(a));
        const thick = 0.016 * Math.sin(u * Math.PI) * (1 - 0.32 * u);
        const yOff = (a <= Math.PI ? thick : -thick * 0.7) + u * 0.040;
        ring.push([-1.92 - u * chord - sweep, wingY + yOff + wave, z]);
      }
      wingRings.push(ring);
    }
    bodyCarbon.addLoft(wingRings, true, true);

    for (const side of [-1, 1]) {
      // Pilones cuello de cisne muy juntos en el centro (z = ±0.11, entre los dos escapes altos!) como en el 720S GT3 real
      const sz = side * 0.115;
      const swanSecs = [
        [-1.80, 0.815, 0.062, 0.008],
        [-1.85, 0.96, 0.052, 0.008],
        [-1.91, 1.11, 0.046, 0.0075],
        [-1.97, 1.215, 0.042, 0.0075],
        [-2.05, 1.222, 0.038, 0.007],
        [-2.09, 1.182, 0.032, 0.007],
      ];
      bodyCarbon.addLoft(
        swanSecs.map(([xc, yc, hc, ht]) => [
          [xc + hc, yc, sz - ht],
          [xc + hc, yc, sz + ht],
          [xc - hc, yc, sz + ht],
          [xc - hc, yc, sz - ht],
        ]),
        true,
        true,
      );
      bodyMetal.addBox(-2.12, -2.03, 1.172, 1.196, sz - 0.012, sz + 0.012);

      // Endplates esculpidos 720S GT3 con borde delantero redondeado y persianas inferiores
      const ez = side * wingHalfZ;
      const epPoly = [
        [-1.86, 1.10],
        [-1.92, 1.245],
        [-2.31, 1.265],
        [-2.35, 1.095],
        [-2.22, 1.065],
        [-2.16, 0.985],
        [-1.96, 0.995],
      ];
      bodyCarbon.addLoft(
        [
          epPoly.map(([x, y]) => [x, y, ez - 0.0065]),
          epPoly.map(([x, y]) => [x, y, ez + 0.0065]),
        ],
        true,
        true,
      );
    }
  }
}
}
