"use strict";
/**
 * Paquete aerodinámico GT3 en fibra de carbono (diferenciado entre GT3 2016 y GT3 Evo 2020+):
 *  - Splitter delantero con tirantes metálicos y placas terminales laterales
 *  - Canards / dive planes (simple en GT3, doble plano con aleta externa en Evo)
 *  - Faldones laterales con aletas generadoras de vórtices delante de las ruedas traseras
 *  - Gran alerón trasero cuello de cisne (swan-neck) con perfil NACA, Gurney flap y placas laterales
 *  - Difusor trasero Venturi de 6 aletas
 */
import { lerp } from "./core.mjs";

export function buildAero({ S, V, B }) {
  const { carbon, metal } = B;

  // =========================================================================
  // 1. SPLITTER DELANTERO DE CARBONO + TIRANTES METÁLICOS
  // =========================================================================
  {
    const xTip = V.splitterX; // 2.355 GT3, 2.385 Evo
    const y0 = 0.095,
      y1 = 0.122;
    const spRings = [];
    const N = 16;
    for (let i = 0; i <= N; i++) {
      const u = lerp(-1, 1, i / N);
      const au = Math.abs(u);
      const z = u * (S.hw(1.90) + (V.evo ? 0.028 : 0.016));
      const xF = xTip - 0.44 * au * au * au;
      const xB = 1.62;
      spRings.push([
        [xB, y0, z],
        [xF, y0, z],
        [xF, y1, z],
        [xB, y1 + 0.01, z],
      ]);
    }
    carbon.addLoft(spRings, true, true);

    // Placas terminales verticales en las esquinas del splitter + tirantes de acero
    for (const side of [-1, 1]) {
      const zEnd = side * (S.hw(1.90) + (V.evo ? 0.026 : 0.014));
      carbon.addExtrudeZ(
        [
          [1.68, 0.095],
          [xTip - 0.34, 0.095],
          [xTip - 0.40, 0.245],
          [1.72, 0.220],
        ],
        zEnd - 0.006,
        zEnd + 0.006,
      );
      // Tirantes regulables de soporte del splitter
      metal.addTube([xTip - 0.08, 0.120, side * 0.34], [2.22, 0.285, side * 0.30], 0.0055, 0.0055, 8);
      if (V.evo) {
        // Soportes de ajuste rápido adicionales del Evo
        metal.addTube([xTip - 0.12, 0.120, side * 0.54], [2.16, 0.275, side * 0.50], 0.005, 0.005, 8);
      }
    }
  }

  // =========================================================================
  // 2. CANARDS / DIVE PLANES (simple en GT3, doble escalonado en Evo)
  // =========================================================================
  for (const side of [-1, 1]) {
    const tiers = V.evo
      ? [
          { y0: 0.29, y1: 0.38, x0: 1.88, x1: 2.18, w: 0.090 },
          { y0: 0.44, y1: 0.52, x0: 1.84, x1: 2.13, w: 0.078 },
        ]
      : [{ y0: 0.33, y1: 0.44, x0: 1.86, x1: 2.16, w: 0.086 }];

    for (const t of tiers) {
      const rings = [];
      for (let k = 0; k <= 6; k++) {
        const f = k / 6;
        const x = lerp(t.x0, t.x1, f);
        const y = lerp(t.y1, t.y0, f);
        const zIn = side * (S.flankZ(Math.min(x, S.FRONT_EDGE_X), 0.35, 1) - 0.025);
        const zOut = zIn + side * t.w * Math.sin(lerp(0.15, 0.95, f) * Math.PI);
        const r = [
          [x, y - 0.005, zIn],
          [x, y - 0.005, zOut],
          [x, y + 0.006, zOut],
          [x, y + 0.006, zIn],
        ];
        rings.push(side > 0 ? r : r.slice().reverse());
      }
      carbon.addLoft(rings, true, true);
    }
  }

  // =========================================================================
  // 3. FALDONES LATERALES DE CARBONO + ALETAS DELANTE DE LAS RUEDAS TRASERAS
  // =========================================================================
  for (const side of [-1, 1]) {
    const skRings = [];
    for (let i = 0; i <= 12; i++) {
      const x = lerp(-0.84, 0.98, i / 12);
      const zIn = side * 0.80;
      const zOut = side * (S.hw(x) + 0.016);
      const r = [
        [x, 0.095, zIn],
        [x, 0.095, zOut],
        [x, 0.118, zOut],
        [x, 0.132, side * (S.hw(x) - 0.012)],
        [x, 0.132, zIn],
      ];
      skRings.push(side > 0 ? r : r.slice().reverse());
    }
    carbon.addLoft(skRings, true, true);

    // Aleta vertical generadora de vórtices delante del arco trasero
    const zF = side * (S.hw(-0.82) + 0.010);
    carbon.addExtrudeZ(
      [
        [-0.86, 0.098],
        [-0.70, 0.098],
        [-0.78, 0.250],
        [-0.87, 0.275],
      ],
      zF - 0.006,
      zF + 0.006,
    );
  }

  // =========================================================================
  // 4. ALERÓN TRASERO SWAN-NECK EN CARBONO (perfil alar, soportes y endplates)
  // =========================================================================
  {
    const halfSpan = V.wingSpan * 0.5;
    const chord = V.wingChord;
    const wx = V.wingX;
    const wy = V.wingY;
    const aoa = V.evo ? 0.17 : 0.14; // ángulo de ataque en rad
    const ca = Math.cos(aoa),
      sa = Math.sin(aoa);

    // Perfil aerodinámico invertido (genera carga aerodinámica)
    const airfoil = [
      [0.50, 0.000],
      [0.36, 0.022],
      [0.12, 0.026],
      [-0.18, 0.015],
      [-0.50, -0.004],
      [-0.18, -0.024],
      [0.12, -0.036],
      [0.36, -0.026],
    ];
    const wingRings = [];
    for (let iz = 0; iz <= 16; iz++) {
      const u = lerp(-1, 1, iz / 16);
      const z = u * halfSpan;
      // Sutil arco ascendente en los extremos (perfil 3D GT3)
      const archY = 0.018 * (1 - u * u);
      const ring = airfoil.map(([px, py]) => {
        const lx = px * chord;
        const ly = py * chord;
        return [wx + lx * ca - ly * sa, wy + archY + lx * sa + ly * ca, z];
      });
      wingRings.push(ring);
    }
    carbon.addLoft(wingRings, true, true);

    // Gurney flap en el borde de fuga (más pronunciado en Evo)
    const gH = V.evo ? 0.022 : 0.014;
    const tx = wx - 0.5 * chord * ca;
    const ty = wy - 0.5 * chord * sa;
    carbon.addBox(tx - 0.008, tx + 0.004, ty, ty + gH, -halfSpan + 0.02, halfSpan - 0.02);

    // Soportes cuello de cisne (swan-neck) desde el maletero hasta la cara superior del ala
    for (const side of [-1, 1]) {
      const sz = side * 0.34;
      const pylonPoly = [
        [-1.88, S.deckY(-1.88, sz) - 0.01],
        [-2.06, S.deckY(-2.06, sz) - 0.01],
        [-2.08, wy + 0.055],
        [-1.84, wy + 0.055],
        [-1.80, wy + 0.010],
        [-1.92, wy + 0.010],
        [-1.94, wy + 0.032],
        [-1.98, wy + 0.032],
      ];
      carbon.addExtrudeZ(pylonPoly, sz - 0.011, sz + 0.011);

      // Herrajes metálicos de regulación rápida del ángulo del alerón (Evo: más visibles)
      metal.addBox(-2.05, -1.87, wy + 0.015, wy + 0.050, sz - 0.016, sz + 0.016);

      // Placas terminales (endplates) de carbono
      const epPoly = V.evo
        ? [
            [wx - chord * 0.62, wy - 0.145],
            [wx + chord * 0.54, wy - 0.110],
            [wx + chord * 0.60, wy + 0.085],
            [wx - chord * 0.58, wy + 0.125],
          ]
        : [
            [wx - chord * 0.58, wy - 0.125],
            [wx + chord * 0.52, wy - 0.095],
            [wx + chord * 0.56, wy + 0.075],
            [wx - chord * 0.54, wy + 0.105],
          ];
      carbon.addExtrudeZ(epPoly, side * halfSpan - 0.008, side * halfSpan + 0.008);
    }
  }

  // =========================================================================
  // 5. DIFUSOR TRASERO VENTURI DE 6 ALETAS EN CARBONO
  // =========================================================================
  {
    const dGrid = [];
    for (let ix = 0; ix <= 8; ix++) {
      const t = ix / 8;
      const x = lerp(-1.74, -2.29, t);
      const y = lerp(0.105, 0.305, Math.pow(t, 1.35));
      dGrid.push([
        [x, y, -0.68],
        [x, y + 0.012, 0],
        [x, y, 0.68],
      ]);
    }
    carbon.addGridDir(dGrid, [0, -1, 0]);

    // 6 aletas verticales Venturi afiladas
    for (const fz of [-0.62, -0.40, -0.18, 0.18, 0.40, 0.62]) {
      const finPoly = [
        [-1.78, 0.102],
        [-2.28, 0.118],
        [-2.31, 0.295],
        [-1.80, 0.200],
      ];
      carbon.addExtrudeZ(finPoly, fz - 0.006, fz + 0.006);
    }
  }
}
