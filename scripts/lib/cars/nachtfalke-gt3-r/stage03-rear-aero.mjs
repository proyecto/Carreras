/**
 * stage03-rear-aero.mjs - Zaga, barra LED trasera, escape, difusor Venturi y alerón swan-neck del Nachtfalke GT3 R.
 * Responsabilidad Única (SRP):
 * - Generar la fascia trasera, óptica LED continua, luz de lluvia FIA y salidas de escape en titanio.
 * - Construir el difusor Venturi de 6 aletas y el alerón trasero cuello de cisne en carbono.
 */
import { clamp, lerp, smoothstep, evalCurve } from "../../glb/math.mjs";

/**
 * Construye la sección trasera y aerodinámica posterior del Nachtfalke GT3 R.
 * @param {any} ctx Contexto compartido de builders y curvas paramétricas del vehículo.
 * @returns {void}
 */
export function buildStage03RearAero(ctx) {
  const { bodyBlack, bodyCarbon, bodyTrimDark, glassCabin, glassHeadlight, headlights, taillights, interiorBeige, interiorCream, interiorMocha, bodyMetal, cockpitLeds, bodyGold, bodyMirrorGlass, wheelTire, wheelRim, wheelBrakeDisc, X_REAR, X_FRONT, WHEEL_R, RIDE_DROP, XF_HUB, XR_HUB, HUBS, HW_CURVE, hwAt, beltYAt, SIDE_TOP_TUMBLE, topEdgeZ, flankZAbs, hoodNostrilDepth, hoodSurfaceY, ROOF_X_FRONT, ROOF_X_REAR, roofYCenter, roofYEdge, roofZEdge, wheelArchCutY } = ctx;

// ============================================================================
// 5. ZAGA PORSCHE 992 GT3 R: BARRA LED CONTINUA DE LADO A LADO, BRANQUIAS TRASERAS, DOBLE ESCAPE TITANIO, DIFUSOR 6 ALETAS Y ALERÓN SWAN-NECK
// ============================================================================
{
  // Fascia trasera redondeada Porsche 992 en Negro Jet Black soldada suavemente a las caderas traseras
  const rearFascia = [];
  for (let iv = 0; iv <= 12; iv++) {
    const v = iv / 12;
    const y = lerp(0.23, 0.775, v);
    const row = [];
    for (let iz = 0; iz <= 28; iz++) {
      const s = lerp(-1, 1, iz / 28);
      const zMax = flankZAbs(X_REAR, clamp((y - 0.23) / (0.765 - 0.23), 0, 1));
      const z = s * zMax;
      // Nicho horizontal 992 de la barra LED + curvatura envolvente suave en planta
      const ledRecess =
        -0.028 * smoothstep(0.65, 0.70, y) * (1 - smoothstep(0.74, 0.775, y));
      const bumperBelly = Math.sin(v * Math.PI * 0.82) * 0.045;
      const curveX = X_REAR - (1 - s * s) * 0.085 - bumperBelly * (1 - 0.5 * s * s) - ledRecess;
      row.push([curveX, y, z]);
    }
    rearFascia.push(row);
  }
  bodyBlack.addGrid(rearFascia, true);

  // Nicho oscuro transversal continuo alojando la barra óptica trasera del 992
  const ledBackGrid = [];
  for (let iv = 0; iv <= 2; iv++) {
    const y = lerp(0.688, 0.746, iv / 2);
    const row = [];
    for (let iz = 0; iz <= 24; iz++) {
      const s = lerp(-1, 1, iz / 24);
      const z = s * 0.715;
      const x = X_REAR - (1 - s * s) * 0.085 - 0.012;
      row.push([x, y, z]);
    }
    ledBackGrid.push(row);
  }
  bodyTrimDark.addGrid(ledBackGrid, true);

  // BARRA DE LUZ LED TRASERA CONTINUA ENVOLVENTE INCONFUNDIBLE DEL PORSCHE 911 (992)
  {
    const barPts = [];
    for (let iz = 0; iz <= 32; iz++) {
      const s = lerp(-1, 1, iz / 32);
      const z = s * 0.78;
      // En los extremos exteriores (|s| > 0.85) envuelve suavemente hacia delante por la aleta trasera 992
      const wrapFwd = Math.pow(Math.max(0, Math.abs(s) - 0.78) / 0.22, 1.8) * 0.14;
      const x = X_REAR - (1 - s * s) * 0.088 - 0.032 + wrapFwd;
      barPts.push([x, 0.720, z]);
    }
    taillights.addCurvedPipe(barPts, 0.009, 0.009, 10, 1);

    // Engrosamiento tridimensional exterior en C en ambos extremos de la barra LED 992
    for (const side of [-1, 1]) {
      const lowerWing = [];
      for (let k = 0; k <= 10; k++) {
        const u = k / 10;
        const sAbs = lerp(0.58, 1.0, u);
        const z = side * (sAbs * 0.78);
        const wrapFwd = Math.pow(Math.max(0, sAbs - 0.78) / 0.22, 1.8) * 0.14;
        const x = X_REAR - (1 - sAbs * sAbs) * 0.088 - 0.033 + wrapFwd;
        const y = lerp(0.704, 0.695, Math.sin(u * Math.PI * 0.75));
        lowerWing.push([x, y, z]);
      }
      taillights.addCurvedPipe(lowerWing, 0.008, 0.0105, 8, 1);

      // Fina luz blanca de marcha atrás / indicador integrado bajo el extremo exterior
      headlights.addTube(
        [X_REAR - 0.068, 0.696, side * 0.48],
        [X_REAR - 0.042, 0.696, side * 0.64],
        0.0042,
        0.0042,
        6,
      );

      // Aberturas laterales de extracción del paso de rueda trasero en el paragolpes 992 GT3 R
      const zOut = side * 0.71;
      const zIn = side * 0.57;
      bodyTrimDark.addBox(
        X_REAR - 0.055,
        X_REAR + 0.02,
        0.34,
        0.58,
        Math.min(zIn, zOut),
        Math.max(zIn, zOut),
      );
      for (const ly of [0.39, 0.46, 0.53]) {
        bodyCarbon.addBox(
          X_REAR - 0.065,
          X_REAR - 0.02,
          ly - 0.005,
          ly + 0.005,
          Math.min(zIn, zOut),
          Math.max(zIn, zOut),
        );
      }
    }
  }

  // Luz central de lluvia FIA GT3 (matriz rectangular roja sobre el centro del difusor)
  bodyCarbon.addBox(X_REAR - 0.115, X_REAR - 0.05, 0.355, 0.435, -0.038, 0.038);
  taillights.addBox(X_REAR - 0.120, X_REAR - 0.105, 0.366, 0.424, -0.028, 0.028);

  // DOBLE SALIDA CENTRAL DE ESCAPE GT3 R EN TITANIO CEPILLADO
  bodyCarbon.addBox(X_REAR - 0.108, X_REAR - 0.03, 0.34, 0.455, -0.24, 0.24);
  for (const side of [-1, 1]) {
    const ez = side * 0.145;
    const ey = 0.398;
    bodyMetal.addTube(
      [X_REAR + 0.04, ey, ez],
      [X_REAR - 0.132, ey, ez],
      0.050,
      0.048,
      20,
      false,
    );
    bodyTrimDark.addTube(
      [X_REAR + 0.02, ey, ez],
      [X_REAR - 0.128, ey, ez],
      0.042,
      0.041,
      18,
      false,
    );
  }

  // DIFUSOR TRASERO VENTURI EN FIBRA DE CARBONO DE 6 ALETAS + SUELO PLANO CONTINUO
  {
    // Suelo plano aerodinámico bajo todo el chasis
    bodyCarbon.addBox(-1.68, X_FRONT - 0.16, 0.082, 0.102, -0.72, 0.72);

    // Rampa ascendente Venturi desde x = -1.68 hasta X_REAR - 0.09
    const diffRamp = [];
    for (let ix = 0; ix <= 10; ix++) {
      const t = ix / 10;
      const x = lerp(-1.68, X_REAR - 0.095, t);
      const y = lerp(0.084, 0.338, t * t * 0.65 + t * 0.35);
      diffRamp.push([
        [x, y, -0.68],
        [x, y, 0.68],
      ]);
    }
    bodyCarbon.addGrid(diffRamp, true);

    // Marco superior del difusor y paredes laterales
    bodyCarbon.addBox(X_REAR - 0.105, X_REAR - 0.03, 0.328, 0.350, -0.69, 0.69);
    for (const side of [-1, 1]) {
      const wall = [
        [
          [-1.68, 0.084, side * 0.68],
          [-1.68, 0.22, side * 0.68],
        ],
        [
          [X_REAR - 0.095, 0.135, side * 0.68],
          [X_REAR - 0.095, 0.342, side * 0.68],
        ],
      ];
      bodyCarbon.addGrid(wall, side === -1);
    }

    // 6 aletas verticales afiladas Venturi
    for (const fz of [-0.58, -0.39, -0.21, 0.21, 0.39, 0.58]) {
      const finRings = [];
      for (let ix = 0; ix <= 6; ix++) {
        const t = ix / 6;
        const x = lerp(-1.62, X_REAR - 0.108, t);
        const yTop = lerp(0.090, 0.335, t * t * 0.65 + t * 0.35);
        const yBot = lerp(0.082, 0.128, t * t);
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

  // ALERÓN TRASERO CUELLO DE CISNE (SWAN-NECK) 992 GT3 R EN FIBRA DE CARBONO
  {
    const wingY = 1.215;
    const wingHalfZ = 0.965; // 1.93 m de envergadura GT3 R
    const chord = 0.305;
    const wingRings = [];
    const N_SPAN = 28;
    const N_AIRFOIL = 14;
    for (let j = 0; j <= N_SPAN; j++) {
      const s = lerp(-1, 1, j / N_SPAN);
      const z = s * wingHalfZ;
      // Perfil central rebajado ligeramente estilo 992 GT3 R (3D contoured mainplane)
      const camber = (1 - s * s) * -0.014;
      const sweep = s * s * 0.032;
      const ring = [];
      for (let k = 0; k < N_AIRFOIL; k++) {
        const a = (k / N_AIRFOIL) * Math.PI * 2;
        const u = 0.5 * (1 - Math.cos(a)); // 0 = borde de ataque (+X), 1 = borde de salida (-X)
        const thick = 0.017 * Math.sin(u * Math.PI) * (1 - 0.32 * u);
        const yOff = (a <= Math.PI ? thick : -thick * 0.72) + u * 0.042;
        const x = -2.02 - u * chord - sweep;
        const y = wingY + yOff + camber;
        ring.push([x, y, z]);
      }
      wingRings.push(ring);
    }
    bodyCarbon.addLoft(wingRings, true, true);

    // Labio Gurney Flap en el borde de salida del alerón
    const gurneyPts = [];
    for (let j = 0; j <= 20; j++) {
      const s = lerp(-1, 1, j / 20);
      const z = s * (wingHalfZ - 0.01);
      const camber = (1 - s * s) * -0.014;
      const sweep = s * s * 0.032;
      gurneyPts.push([-2.02 - chord - sweep, wingY + 0.048 + camber, z]);
    }
    bodyCarbon.addCurvedPipe(gurneyPts, 0.0055, 0.0055, 6, 0);

    // Dos pilones cuello de cisne (Swan-Neck) anclados por encima del plano principal + herrajes CNC
    for (const side of [-1, 1]) {
      const sz = side * 0.36;
      const swanSections = [
        // [xCenter, yCenter, halfChord, halfThick]
        [-1.88, 0.865, 0.068, 0.009],
        [-1.93, 1.00, 0.056, 0.0085],
        [-1.99, 1.14, 0.050, 0.008],
        [-2.05, 1.258, 0.046, 0.008],
        [-2.13, 1.268, 0.042, 0.0075],
        [-2.17, 1.228, 0.036, 0.0075],
      ];
      const pylonRings = swanSections.map(([xc, yc, hc, ht]) => [
        [xc + hc, yc, sz - ht],
        [xc + hc, yc, sz + ht],
        [xc - hc, yc, sz + ht],
        [xc - hc, yc, sz - ht],
      ]);
      bodyCarbon.addLoft(pylonRings, true, true);

      // Herraje superior e inferior en aluminio mecanizado CNC
      bodyMetal.addBox(-1.96, -1.81, 0.858, 0.880, sz - 0.016, sz + 0.016);
      bodyMetal.addBox(-2.20, -2.11, 1.218, 1.242, sz - 0.013, sz + 0.013);

      // Endplates esculpidos 992 GT3 R (con recorte escalonado inferior e inclinación racing)
      const ez = side * wingHalfZ;
      const epPoly = [
        [-1.96, 1.13],
        [-2.02, 1.285],
        [-2.41, 1.305],
        [-2.44, 1.145],
        [-2.33, 1.115],
        [-2.27, 1.025],
        [-2.04, 1.035],
      ];
      const epIn = epPoly.map(([x, y]) => [x, y, ez - 0.0065]);
      const epOut = epPoly.map(([x, y]) => [x, y, ez + 0.0065]);
      bodyCarbon.addLoft([epIn, epOut], true, true);
    }
  }
}
}
