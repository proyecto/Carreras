import fs from "fs";
import path from "path";
import { PrimBuilder } from "../../glb/prim-builder.mjs";
import { clamp, lerp, smoothstep, evalCurve } from "../../glb/math.mjs";
import { exportCarGlb } from "../index.mjs";

export function stage02(ctx) {
  const { bodyPearl, bodyBlue, bodyGold, bodyCarbon, glassCab, headlights, taillights, wheelTire, wheelRim, wheelBrakeDisc, bodyInterior, bodyHarnesses, bodyMetal, bodyCalipersGold, bodyMirrorGlass, wheelAccentGold, bodyIndicators, wheelAccentRed, wheelAccentBlue, wheelSidewallYellow, X_REAR, X_FRONT, WHEEL_R, HUBS, HW_CURVE, BELT_Y_CURVE, beltYAt, SIDE_TOP_Z_OFFSET, hoodEdgeZ, hoodSurfaceY, FLOOR_Y_CURVE, deckCenterY, ROOF_Y_CURVE, ROOF_HW_CURVE, wheelArchCutY } = ctx;

// ---- 4. TECHO FASTBACK SÓLIDO Y LISO + LARGUEROS + PILARES A/B/C + CRISTALES ----
{
  const NX = 22;
  const x0 = -0.92;
  const x1 = 0.44;

  // Curvas analíticas 100% lisas (parábola continua, CERO ondulaciones)
  const roofZEdge = (x) => 0.575 + 0.032 * (x + 0.22) * (x + 0.22);
  const roofYCenter = (x) => 1.262 - 0.14 * (x + 0.22) * (x + 0.22);
  const roofYEdge = (x) => roofYCenter(x) - 0.034;

  function buildRoofBand(fracA, fracB, targetPrim) {
    const NZB = 6;
    const grid = [];
    for (let i = 0; i <= NX; i++) {
      const x = lerp(x0, x1, i / NX);
      const ze = roofZEdge(x);
      const yC = roofYCenter(x);
      const yE = roofYEdge(x);
      const row = [];
      for (let j = 0; j <= NZB; j++) {
        const z = lerp(fracA(x, ze), fracB(x, ze), j / NZB);
        const zn = Math.min(1, Math.abs(z) / Math.max(0.05, ze));
        const y = lerp(yC, yE, zn * zn);
        row.push([x, y, z]);
      }
      grid.push(row);
    }
    targetPrim.addGrid(grid, false);
  }

  // Piel superior del techo completa en Blanco Perla limpio
  buildRoofBand(
    (x, ze) => -ze,
    (x, ze) => ze,
    bodyPearl,
  );

  // Tapizado interior del techo (da espesor sólido real de 3.8 cm visto desde fuera y desde cockpit)
  {
    const headliner = [];
    for (let i = 0; i <= NX; i++) {
      const x = lerp(x0 + 0.02, x1 - 0.02, i / NX);
      const ze = roofZEdge(x) - 0.025;
      const yC = roofYCenter(x) - 0.038;
      const yE = roofYEdge(x) - 0.038;
      const row = [];
      for (let j = 0; j <= 8; j++) {
        const s = lerp(-1, 1, j / 8);
        const z = s * ze;
        const y = lerp(yC, yE, s * s);
        row.push([x, y, z]);
      }
      headliner.push(row);
    }
    bodyInterior.addGrid(headliner, true);
  }

  // Largueros laterales sólidos del techo (cant rails) en Blanco Perla soldando el techo con los pilares A, B y C
  for (const side of [-1, 1]) {
    const railRings = [];
    const R_SEGS = 12;
    for (let i = 0; i <= NX; i++) {
      const x = lerp(x0, x1, i / NX);
      const yTop = roofYEdge(x);
      const zOut = side * roofZEdge(x);
      const yMid = yTop - 0.02;
      const zMid = zOut - side * 0.016;
      const ring = [];
      for (let k = 0; k < R_SEGS; k++) {
        const a = (k / R_SEGS) * Math.PI * 2;
        ring.push([x, yMid + Math.sin(a) * 0.022, zMid + Math.cos(a) * 0.024]);
      }
      railRings.push(ring);
    }
    bodyPearl.addLoft(railRings, true, true);
  }

  // Cabeceras delantera y trasera sólidas del techo (cierran el espesor sobre parabrisas y luna trasera)
  for (const xHdr of [x0, x1]) {
    const ze = roofZEdge(xHdr);
    const yC = roofYCenter(xHdr);
    const yE = roofYEdge(xHdr);
    const hdrGrid = [[], []];
    for (let j = 0; j <= 10; j++) {
      const s = lerp(-1, 1, j / 10);
      const z = s * ze;
      const yTop = lerp(yC, yE, s * s);
      hdrGrid[0].push([xHdr, yTop, z]);
      hdrGrid[1].push([xHdr, yTop - 0.038, z]);
    }
    bodyPearl.addGrid(hdrGrid, xHdr === x1);
  }

  // Toma de aire NACA de techo en carbono enrasada sobre el arco suave
  {
    const scoopRings = [];
    for (let i = 0; i <= 6; i++) {
      const x = lerp(-0.26, 0.14, i / 6);
      const yBase = roofYCenter(x) - 0.004;
      const h = lerp(0.016, 0.034, i / 6);
      scoopRings.push([
        [x, yBase, -0.095],
        [x, yBase + h, -0.075],
        [x, yBase + h, 0.075],
        [x, yBase, 0.095],
      ]);
    }
    bodyCarbon.addLoft(scoopRings, true, true);
  }

  // Pilares A, B y C suavizados y esculpidos en Blanco Perla (encajados directamente en los largueros del techo)
  function addSmoothPillar(prim, stations, segs = 16) {
    const rings = [];
    for (let k = 0; k < stations.length; k++) {
      const [cx, cy, cz, rx, rz] = stations[k];
      const ring = [];
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        ring.push([cx + ca * rx, cy, cz + sa * rz]);
      }
      rings.push(ring);
    }
    prim.addLoft(rings, true, false);
  }

  for (const side of [-1, 1]) {
    const yTopA = roofYEdge(x1) - 0.014;
    const zTopA = roofZEdge(x1) - 0.014;
    const yTopB = roofYEdge(-0.37) - 0.014;
    const zTopB = roofZEdge(-0.37) - 0.014;
    const yTopC = roofYEdge(x0) - 0.014;
    const zTopC = roofZEdge(x0) - 0.014;

    // Pilar A (parabrisas): nace en la aleta y se funde en el larguero del techo en x1
    const pillarA = [];
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      const x = lerp(0.9, x1 - 0.01, t);
      const y = lerp(0.775, yTopA, t) + Math.sin(t * Math.PI) * 0.018;
      const z = side * lerp(0.745, zTopA, t);
      const rx = lerp(0.036, 0.03, t);
      const rz = lerp(0.02, 0.018, t);
      pillarA.push([x, y, z, rx, rz]);
    }
    addSmoothPillar(bodyPearl, pillarA, 16);

    // Pilar B (central): encaja exacto bajo el larguero lateral del techo
    const pillarB = [];
    for (let i = 0; i <= 6; i++) {
      const t = i / 6;
      const x = lerp(-0.34, -0.37, t);
      const y = lerp(0.79, yTopB, t);
      const z = side * lerp(0.745, zTopB, t);
      const rx = lerp(0.035, 0.028, t);
      const rz = lerp(0.016, 0.015, t);
      pillarB.push([x, y, z, rx, rz]);
    }
    addSmoothPillar(bodyPearl, pillarB, 16);

    // Pilar C (fastback): se funde de forma continua desde la aleta trasera hasta el larguero del techo en x0
    const pillarC = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      const x = lerp(-1.66, x0 + 0.02, t);
      const y = lerp(0.86, yTopC, t) + Math.sin(t * Math.PI) * 0.016;
      const z = side * lerp(0.735, zTopC, t);
      const rx = lerp(0.1, 0.068, t);
      const rz = lerp(0.04, 0.028, t);
      pillarC.push([x, y, z, rx, rz]);
    }
    addSmoothPillar(bodyPearl, pillarC, 18);
  }

  // Parabrisas delantero transparente (alineado con la cabecera delantera del techo)
  {
    const grid = [];
    const yFrontHdr = roofYCenter(x1) - 0.012;
    const hwFrontHdr = roofZEdge(x1) - 0.012;
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      const x = lerp(x1, 0.89, t);
      const yC = lerp(yFrontHdr, 0.815, t) + Math.sin(t * Math.PI) * 0.018;
      const hw = lerp(hwFrontHdr, 0.725, t);
      const row = [];
      for (let j = 0; j <= 10; j++) {
        const s = lerp(-1, 1, j / 10);
        const z = s * hw;
        const y = yC - s * s * 0.03;
        row.push([x, y, z]);
      }
      grid.push(row);
    }
    glassCab.addGrid(grid, false);
  }

  // Luna trasera fastback transparente (alineada con la cabecera trasera del techo)
  {
    const grid = [];
    const yRearHdr = roofYCenter(x0) - 0.012;
    const hwRearHdr = roofZEdge(x0) - 0.025;
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      const x = lerp(-1.6, x0, t);
      const yC = lerp(0.915, yRearHdr, t);
      const hw = lerp(0.62, hwRearHdr, t);
      const row = [];
      for (let j = 0; j <= 8; j++) {
        const s = lerp(-1, 1, j / 8);
        const z = s * hw;
        const y = yC - s * s * 0.024;
        row.push([x, y, z]);
      }
      grid.push(row);
    }
    glassCab.addGrid(grid, false);
  }

  // Ventanillas laterales transparentes (ajustadas al larguero del techo)
  for (const side of [-1, 1]) {
    const grid = [];
    const xsW = [-0.88, -0.5, -0.1, 0.36, 0.78];
    for (const x of xsW) {
      const yBot = beltYAt(x) + 0.01;
      const yRoof =
        x <= x1
          ? roofYEdge(x) - 0.015
          : lerp(roofYEdge(x1) - 0.015, 0.84, (x - x1) / (0.86 - x1));
      const zBot = side * (evalCurve(HW_CURVE, x) - 0.14);
      const zTop =
        side *
        (x <= x1
          ? roofZEdge(x) - 0.015
          : lerp(roofZEdge(x1) - 0.015, 0.72, (x - x1) / (0.86 - x1)));
      grid.push([
        [x, yBot, zBot],
        [x, yRoof, zTop],
      ]);
    }
    glassCab.addGrid(grid, side === 1);
  }
}

// ---- 5. FRONTAL AGRESIVO: PARRILLA GT3, SPLITTER, CANARDS, FAROS QUAD-LED ----
{
  // Paragolpes frontal (cierre delantero bajo el capó)
  const NZ = 18;
  const grid = [];
  for (let iv = 0; iv <= 6; iv++) {
    const v = iv / 6;
    const row = [];
    for (let j = 0; j <= NZ; j++) {
      const s = lerp(-1, 1, j / NZ);
      const z = s * lerp(0.84, 0.76, v);
      const x = X_FRONT - Math.abs(s) * Math.abs(s) * 0.24 - (1 - v) * 0.04;
      const y = lerp(0.11, 0.39 - Math.abs(s) * 0.04, v);
      row.push([x, y, z]);
    }
    grid.push(row);
  }
  bodyCarbon.addGrid(grid, false);

  // Marco dorado compacto de la parrilla delantera "My Lord" (más chica, flanqueada por los faros redondos)
  bodyGold.addBox(2.32, 2.365, 0.335, 0.355, -0.34, 0.34);
  bodyGold.addBox(2.32, 2.365, 0.185, 0.205, -0.34, 0.34);
  bodyGold.addBox(2.32, 2.365, 0.185, 0.355, -0.355, -0.33);
  bodyGold.addBox(2.32, 2.365, 0.185, 0.355, 0.33, 0.355);
  // Lamas horizontales internas de la parrilla
  for (const gy of [0.23, 0.27, 0.31]) {
    bodyCarbon.addBox(2.31, 2.352, gy - 0.008, gy + 0.008, -0.33, 0.33);
  }
  // Emblema corona/escudo central dorado en la parrilla
  bodyGold.addBox(2.33, 2.378, 0.235, 0.305, -0.04, 0.04);

  // Labio inferior delantero integrado y redondeado en Blanco Perla (parte continua de la carrocería, sin tirantes ni canards)
  {
    const chinRings = [];
    const N_CHIN = 24;
    for (let j = 0; j <= N_CHIN; j++) {
      const s = lerp(-1, 1, j / N_CHIN);
      const a = Math.abs(s);
      const z = s * 0.855;
      // Sigue la curva redondeada del paragolpes pero proyectado con carácter hacia delante (+14.5 cm)
      const xEdge = X_FRONT + 0.145 - a * a * 0.28;
      const xBack = xEdge - 0.28;
      const yTop = 0.132 - a * a * 0.014;
      const yBot = 0.076;
      chinRings.push([
        [xBack, yTop, z],
        [xEdge - 0.025, yTop - 0.012, z],
        [xEdge, lerp(yTop, yBot, 0.58), z],
        [xEdge - 0.016, yBot, z],
        [xBack, yBot, z],
      ]);
    }
    bodyPearl.addLoft(chinRings, true, true);
  }

  // Dos faros delanteros REDONDOS clásicos a los lados de la parrilla + intermitentes planos debajo
  for (const side of [-1, 1]) {
    const zc = side * 0.48;
    const yc = 0.27;
    const xBack = 2.215;
    const xFront = 2.305;

    // Alojamiento circular oscuro integrado junto a la parrilla
    bodyCarbon.addTube(
      [xBack, yc, zc],
      [xFront - 0.008, yc, zc],
      0.082,
      0.08,
      22,
      true,
    );
    // Bisel circular metálico cromado rodeando el faro
    bodyMetal.addTube(
      [xFront - 0.022, yc, zc],
      [xFront + 0.006, yc, zc],
      0.076,
      0.074,
      22,
      false,
    );
    // Óptica redonda luminosa LED/halógena
    headlights.addTube(
      [xFront - 0.018, yc, zc],
      [xFront + 0.004, yc, zc],
      0.066,
      0.064,
      22,
      true,
    );

    // Intermitente plano horizontal ámbar justo debajo de cada faro redondo
    const z0 = zc - 0.068;
    const z1 = zc + 0.068;
    bodyCarbon.addBox(2.22, 2.29, 0.132, 0.174, z0 - 0.008, z1 + 0.008);
    bodyIndicators.addBox(2.24, 2.302, 0.138, 0.168, z0, z1);
  }
}
}
