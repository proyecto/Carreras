import fs from "fs";
import path from "path";
import { writeGlb } from "../../glb/glb-writer.mjs";
import { GT3PrimBuilder as PrimBuilder } from "../gt3-prim-builder.mjs";
import { exportCarGlb } from "../index.mjs";

export function stage04(ctx) {
  const { wheelArchCutout, makeBodyRing, bodyStations, denseBodyStations, bodyMain, makeRoofPanelRing, glassCab, bodyCarbon, bodyInterior, bodyHarnesses, bodyMetal, bodyCouplers, headlights, taillights, wheelAccentGreen, bodyMirrorGlass, swX, rotarySpecs, btnLayout, rcR } = ctx;
// Pedales de aluminio en el hueco de pies del piloto (embrague, freno, acelerador)
for (const pz of [-0.43, -0.32, -0.21]) {
  bodyMetal.addTube([0.76, 0.52, pz], [0.7, 0.34, pz], 0.009, 6);
  bodyMetal.addBox(0.68, 0.71, 0.3, 0.4, pz - 0.028, pz + 0.028);
}
// Reposapiés de aluminio en el hueco de pies del copiloto
bodyMetal.addBox(0.7, 0.76, 0.27, 0.44, 0.2, 0.46);
// Hebillas metálicas de los arneses
bodyMetal.addBox(-0.04, 0.01, 0.41, 0.46, -0.34, -0.28);
bodyMetal.addBox(-0.04, 0.01, 0.41, 0.46, 0.28, 0.34);

// ---- 2 grandes cañones de escape redondos centrales altos en titanio (estilo Ford GT / Huracán EVO / SVJ) ----
for (const ez of [-0.25, 0.25]) {
  // Tubo exterior grueso de titanio cepillado saliendo del centro de la zaga
  bodyMetal.addTube([-2.145, 0.525, ez], [-1.95, 0.525, ez], 0.068, 22);
  // Labio biselado trasero metálico del cañón de escape
  const lipPts = [];
  for (let i = 0; i <= 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    lipPts.push([-2.144, 0.525 + Math.sin(a) * 0.062, ez + Math.cos(a) * 0.062]);
  }
  bodyMetal.addCurvedPipe(lipPts, 0.009, 8, 0);
  // Aro interior azulado de titanio quemado por temperatura de escape
  const tintPts = [];
  for (let i = 0; i <= 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    tintPts.push([-2.138, 0.525 + Math.sin(a) * 0.056, ez + Math.cos(a) * 0.056]);
  }
  bodyCouplers.addCurvedPipe(tintPts, 0.005, 6, 0);
}

// ---- Motor V8 BITURBO longitudinal central-trasero visible bajo la luna trasera ----
// Bloque motor central en V, cárter y caja de cambios / transaxle aleteada trasera
bodyMetal.addBox(-1.48, -0.64, 0.46, 0.68, -0.31, 0.31);
// Carcasa de caja de cambios / transaxle longitudinal de aluminio con aletas de refrigeración (al fondo del vano)
bodyMetal.addBox(-1.82, -1.52, 0.52, 0.66, -0.145, 0.145);
for (const rz of [-0.1, -0.05, 0, 0.05, 0.1]) {
  bodyMetal.addBox(-1.8, -1.54, 0.655, 0.682, rz - 0.007, rz + 0.007);
}
for (const rx of [-1.74, -1.64]) {
  bodyMetal.addBox(rx - 0.007, rx + 0.007, 0.655, 0.68, -0.135, 0.135);
}

// Característico colector de admisión central longitudinal acanalado en aluminio + rayas rojas
bodyMetal.addBox(-1.34, -0.68, 0.69, 0.805, -0.092, 0.092);
for (const pz of [-0.072, -0.036, 0, 0.036, 0.072]) {
  bodyMetal.addBox(-1.32, -0.7, 0.802, 0.818, pz - 0.006, pz + 0.006);
}
// Rayas rojas longitudinales racing sobre el colector central acanalado
for (const rz of [-0.054, 0.0, 0.054]) {
  bodyHarnesses.addBox(-1.31, -0.71, 0.808, 0.822, rz - 0.005, rz + 0.005);
}

// Dos bancadas V8 en aluminio cepillado con doble raya roja longitudinal + 8 trompetas de admisión (4 por bancada)
for (const side of [-1, 1]) {
  const z0 = side > 0 ? 0.135 : -0.285;
  const z1 = side > 0 ? 0.285 : -0.135;
  const zMid = side * 0.21;
  bodyMetal.addBox(-1.34, -0.7, 0.67, 0.775, z0, z1);
  // Rayas rojas longitudinales sobre cada tapa de balancines V8
  bodyHarnesses.addBox(-1.32, -0.72, 0.773, 0.785, zMid - 0.022, zMid - 0.011);
  bodyHarnesses.addBox(-1.32, -0.72, 0.773, 0.785, zMid + 0.011, zMid + 0.022);
}
// 8 conductos de admisión (4 por bancada V8)
for (const rx of [-0.76, -0.94, -1.12, -1.28]) {
  bodyMetal.addTube([rx, 0.73, -0.21], [rx, 0.76, -0.09], 0.022, 8);
  bodyMetal.addTube([rx, 0.73, 0.21], [rx, 0.76, 0.09], 0.022, 8);
}

// DOS TURBOCOMPRESORES gemelos bien visibles tras la luna trasera (izq y der)
bodyMetal.addTurboSnail(-1.12, 0.79, -0.35, 1.0, -1);
bodyMetal.addTurboSnail(-1.12, 0.79, 0.35, 1.0, 1);

// Tuberías metálicas curvadas de carga (admisión/soplado desde los turbos hacia el colector central)
for (const side of [-1, 1]) {
  bodyMetal.addCurvedPipe(
    [
      [-1.08, 0.83, side * 0.39],
      [-0.92, 0.86, side * 0.36],
      [-0.76, 0.84, side * 0.2],
      [-0.72, 0.79, side * 0.09],
    ],
    0.026,
    10,
    2,
  );
}

// 8 Colectores de escape tubulares V8 (4 por bancada) hacia las turbinas y bajando a los 4 escapes
for (const side of [-1, 1]) {
  for (const hx of [-0.76, -0.94, -1.12, -1.28]) {
    bodyMetal.addCurvedPipe(
      [
        [hx, 0.56, side * 0.31],
        [hx - 0.06, 0.54, side * 0.42],
        [-1.16, 0.73, side * 0.33],
      ],
      0.018,
      8,
      2,
    );
  }
  // Downpipes gruesos desde cada turbina hacia las parejas de colas cuadradas traseras
  bodyMetal.addCurvedPipe(
    [
      [-1.24, 0.74, side * 0.32],
      [-1.56, 0.62, side * 0.38],
      [-1.82, 0.42, side * 0.4],
      [-1.96, 0.28, side * 0.39],
    ],
    0.03,
    10,
    2,
  );
  // Intercooler lateral de aluminio
  bodyMetal.addBox(-1.02, -0.68, 0.48, 0.68, side * 0.4, side * 0.48);
}

// Manguitos de silicona azul racing en la admisión/soplado de ambos turbos (como en la foto de referencia)
for (const side of [-1, 1]) {
  bodyCouplers.addTube(
    [-1.02, 0.85, side * 0.38],
    [-0.93, 0.86, side * 0.36],
    0.033,
    10,
  );
  bodyCouplers.addTube(
    [-0.84, 0.85, side * 0.28],
    [-0.76, 0.83, side * 0.2],
    0.031,
    10,
  );
  // Boca azul de admisión en cada compresor
  bodyCouplers.addTube(
    [-1.12, 0.79, side * 0.38],
    [-1.12, 0.79, side * 0.46],
    0.044,
    12,
  );
}

// ---- 6a) Subchasis tubular en X plata + conductos carbono mamparo + fontanería AN + depósito cárter seco + tapones ----
{
  // 1. Tomas y conductos de aire en FIBRA DE CARBONO VISTA pegados al mamparo superior (parte alta del vano motor)
  for (const side of [-1, 1]) {
    const z0 = side > 0 ? 0.05 : -0.45;
    const z1 = side > 0 ? 0.45 : -0.05;
    // Caja/conducto de carbono pegado al mamparo superior bajo las primeras ranuras de la luna
    const ductRings = [z0, z1].map((z) => [
      [-0.5, 0.82, z],
      [-0.5, 1.0, z],
      [-0.72, 0.96, z],
      [-0.76, 0.84, z],
    ]);
    bodyCarbon.addLoft(ductRings, true, true);
  }
  // Tabique / panel superior de carbono uniendo ambas tomas contra el mamparo
  bodyCarbon.addBox(-0.56, -0.48, 0.78, 0.99, -0.46, 0.46);

  // 2. Gran cruceta estructural tubular en X en aluminio gris plata muy marcada justo por encima del V8
  bodyMetal.addTube([-0.56, 1.03, -0.44], [-1.58, 0.84, 0.44], 0.019, 12);
  bodyMetal.addTube([-0.56, 1.03, 0.44], [-1.58, 0.84, -0.44], 0.019, 12);
  // Nudo central mecanizado donde cruza la X
  bodyMetal.addTube([-1.07, 0.915, 0], [-1.07, 0.96, 0], 0.036, 14);

  // 3. Largueros tubulares laterales del subchasis + cartelas/escuadras mecanizadas en las esquinas + travesaño trasero
  for (const side of [-1, 1]) {
    bodyMetal.addTube(
      [-0.56, 1.01, side * 0.45],
      [-1.58, 0.83, side * 0.46],
      0.017,
      10,
    );
    bodyMetal.addTube(
      [-0.58, 1.01, side * 0.44],
      [-0.58, 0.62, side * 0.44],
      0.015,
      8,
    );
    bodyMetal.addTube(
      [-1.58, 0.83, side * 0.45],
      [-1.58, 0.56, side * 0.44],
      0.016,
      8,
    );
    // Cartela/escuadra CNC en las esquinas traseras del subchasis
    bodyMetal.addBox(
      -1.63,
      -1.53,
      0.74,
      0.85,
      side > 0 ? 0.4 : -0.47,
      side > 0 ? 0.47 : -0.4,
    );
    // Tirantes traseros en V bajando hacia la caja de cambios aleteada
    bodyMetal.addTube(
      [-1.58, 0.83, side * 0.26],
      [-1.74, 0.64, side * 0.06],
      0.015,
      8,
    );
  }
  // Travesaño trasero estructural del subchasis
  bodyMetal.addTube([-1.58, 0.83, -0.46], [-1.58, 0.83, 0.46], 0.019, 10);

  // 4. Gran depósito cilíndrico de aluminio (cárter seco / refrigeración) en la esquina inferior izquierda + bote auxiliar
  bodyMetal.addTube([-1.42, 0.65, -0.27], [-1.42, 0.815, -0.27], 0.098, 20);
  // Tapón de presión superior mecanizado
  bodyMetal.addTube([-1.41, 0.815, -0.27], [-1.41, 0.868, -0.27], 0.028, 14);
  // Segundo bote cilíndrico auxiliar de aluminio (respiradero) delante a la izquierda
  bodyMetal.addTube([-1.14, 0.72, -0.37], [-1.14, 0.82, -0.37], 0.044, 14);
  bodyMetal.addTube([-1.14, 0.82, -0.37], [-1.14, 0.842, -0.37], 0.022, 10);

  // 5. Fontanería de carreras: latiguillos metálicos trenzados + manguito principal + racores AN azul y rojo
  // Manguito principal grueso desde el depósito cilíndrico hacia el centro del bloque
  bodyCarbon.addCurvedPipe(
    [
      [-1.33, 0.8, -0.21],
      [-1.18, 0.825, -0.11],
      [-1.02, 0.79, -0.02],
    ],
    0.016,
    8,
    2,
  );
  bodyCouplers.addTube([-1.36, 0.8, -0.23], [-1.31, 0.808, -0.18], 0.023, 8);
  bodyHarnesses.addTube([-1.31, 0.808, -0.18], [-1.27, 0.814, -0.15], 0.023, 8);

  // Pareja de latiguillos metálicos trenzados curvados desde el colector central a cada bancada V8 con racores AN
  for (const side of [-1, 1]) {
    bodyMetal.addCurvedPipe(
      [
        [-1.24, 0.79, side * 0.04],
        [-1.32, 0.785, side * 0.12],
        [-1.26, 0.76, side * 0.19],
      ],
      0.0085,
      8,
      2,
    );
    // Racores anodizados azul y rojo (tipo AN) en los terminales del colector central
    bodyCouplers.addTube(
      [-1.22, 0.795, side * 0.032],
      [-1.26, 0.795, side * 0.048],
      0.014,
      8,
    );
    bodyHarnesses.addTube(
      [-1.26, 0.795, side * 0.048],
      [-1.29, 0.792, side * 0.068],
      0.013,
      8,
    );
  }
  // Latiguillo trenzado transversal inferior conectando el depósito con el lado derecho
  bodyMetal.addCurvedPipe(
    [
      [-1.44, 0.72, -0.17],
      [-1.48, 0.71, 0.02],
      [-1.42, 0.72, 0.22],
    ],
    0.011,
    8,
    2,
  );
  bodyCouplers.addTube([-1.44, 0.72, -0.17], [-1.46, 0.715, -0.12], 0.019, 8);
  bodyHarnesses.addTube([-1.46, 0.715, -0.12], [-1.47, 0.712, -0.08], 0.018, 8);

  // 6. Bocas de llenado rápido de combustible CNC en aluminio empotradas a ras en el centro del hombro trasero (Z = ±0.755)
  for (const side of [-1, 1]) {
    // Anclajes superiores CNC en aluminio del alerón "cuello de cisne" sobre el plano de carbono
    const sz = side * 0.26;
    bodyMetal.addBox(-2.01, -1.91, 1.142, 1.168, sz - 0.016, sz + 0.016);
    const fx = -0.92,
      fy = 0.946,
      fz = side * 0.755;
    // Helper de disco cilíndrico vertical sólido (con tapa superior cerrada y ligera inclinación siguiendo el hombro)
    const addFlushCap = (prim, r, yBot, yTop, segs = 18) => {
      const slope = -0.055 * side;
      const topCenterIdx = prim.pos.length / 3;
      prim.pos.push(fx, yTop, fz);
      prim.nrm.push(0, 1, 0);
      prim.uv.push(0.5, 0.5);
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const dx = Math.cos(a) * r;
        const dz = Math.sin(a) * r;
        prim.pos.push(fx + dx, yTop + dz * slope, fz + dz);
        prim.nrm.push(0, 1, 0);
        prim.uv.push(0.5 + 0.5 * Math.cos(a), 0.5 + 0.5 * Math.sin(a));
      }
      for (let i = 0; i < segs; i++) {
        const nxt = (i + 1) % segs;
        prim.idx.push(topCenterIdx, topCenterIdx + 1 + nxt, topCenterIdx + 1 + i);
      }
      prim.addTube([fx, yBot, fz], [fx, yTop, fz], r, segs);
    };
    // Brida exterior de aluminio CNC (sólida, centrada en Z = ±0.755 sin asomar al vano motor)
    addFlushCap(bodyMetal, 0.04, fy - 0.012, fy + 0.004, 18);
    // Anillo oscuro empotrado interior
    addFlushCap(bodyCarbon, 0.029, fy - 0.002, fy + 0.006, 16);
    // Tapón central metálico de llenado rápido
    addFlushCap(bodyMetal, 0.017, fy + 0.002, fy + 0.009, 14);
  }
}

// ---- 6b) Doble toma aerodinámica compacta tipo NACA / nostril en el capó (enrasada, pintada y discreta) ----
{
  // Altura exacta del capó cerrado entre X = 1.94 y X = 1.20
  const hoodY = (x) => {
    if (x >= 1.66) return 0.8 - ((x - 1.66) / 0.28) * 0.13;
    if (x >= 1.46) return 0.84 - ((x - 1.46) / 0.2) * 0.04;
    return 0.86 - ((x - 1.2) / 0.26) * 0.02;
  };

  for (const side of [-1, 1]) {
    const zCenter = side * 0.245;

    // 1. Carena/nervio lateral esculpido en el COLOR DE LA CARROCERÍA que enmarca cada conducto NACA
    //    (dos finas crestas aerodinámicas suaves que nacen en la boca y se funden suavemente hacia atrás en el capó)
    const wallXs = [1.73, 1.69, 1.64, 1.56, 1.46, 1.36, 1.26];
    for (const edge of [-1, 1]) {
      const zBase = zCenter + edge * 0.105;
      const ridgeRings = wallXs.map((x, idx) => {
        const t = idx / (wallXs.length - 1); // 0 en morro -> 1 atrás fundido en el capó
        const fade =
          idx === 0 ? 0.0 : idx === 1 ? 0.85 : Math.pow(1 - t, 1.35);
        const h = 0.016 * fade;
        const ySurf = hoodY(x);
        const wOut = 0.028 * (0.5 + 0.5 * fade);
        const zIn = zBase - edge * 0.008;
        const zOut = zBase + edge * wOut;
        const z0 = Math.min(zIn, zOut);
        const z1 = Math.max(zIn, zOut);
        return [
          [x, ySurf - 0.006, z0],
          [x, ySurf + h, zBase],
          [x, ySurf + h * 0.65, zBase + edge * wOut * 0.55],
          [x, ySurf - 0.004, z1],
        ];
      });
      bodyMain.addLoft(ridgeRings, true, true);
    }

    // 2. Boca estrecha y estilizada en carbono/rejilla oscura en la entrada del conducto (solo ~18 cm × 1.7 cm)
    const xSlotFront = 1.705;
    const xSlotBack = 1.625;
    const yFront = hoodY(xSlotFront);
    const yBack = hoodY(xSlotBack);
    const zMin = zCenter - 0.095;
    const zMax = zCenter + 0.095;

    // Fondo oscuro del conducto NACA inclinado suavemente siguiendo el capó
    const slotRings = [zMin, zMin + 0.012, zMax - 0.012, zMax].map((z, i) => {
      const isEdge = i === 0 || i === 3;
      const hFront = isEdge ? 0.002 : 0.013;
      const hBack = isEdge ? 0.001 : 0.006;
      return [
        [xSlotFront, yFront - 0.003, z],
        [xSlotFront - 0.012, yFront + hFront, z],
        [xSlotBack, yBack + hBack, z],
        [xSlotBack, yBack - 0.003, z],
      ];
    });
    bodyCarbon.addLoft(slotRings, true, true);

    // Fino bisel redondeado de borde en carbono alrededor de la ranura estrecha
    bodyCarbon.addCurvedPipe(
      [
        [xSlotFront - 0.004, yFront + 0.008, zMin + 0.004],
        [xSlotFront - 0.008, yFront + 0.013, zCenter],
        [xSlotFront - 0.004, yFront + 0.008, zMax - 0.004],
      ],
      0.0055,
      8,
      2,
    );
    // Fina lama central horizontal metálica oscura dentro de la ranura
    bodyMetal.addBox(
      xSlotFront - 0.022,
      xSlotFront - 0.01,
      yFront + 0.004,
      yFront + 0.007,
      zMin + 0.014,
      zMax - 0.014,
    );
  }
}
}
