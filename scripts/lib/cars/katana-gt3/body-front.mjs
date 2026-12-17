import { clamp, lerp, smoothstep, evalCurve } from "../../glb/math.mjs";
export function buildKatanaFront(ctx) {
  const { bodyGunmetal, bodyCarbon, glassCab, headlights, taillights, wheelTire, wheelRim, wheelBrakeDisc, bodyInterior, bodyMetal, bodyRedAccent, bodyMirrorGlass, wheelSidewallYellow, X_REAR, X_FRONT, WHEEL_R, RIDE_DROP, HUBS, ROOF_X0, ROOF_X1, hwAt, beltYAt, topEdgeZ, hoodVentDepth, hoodSurfaceY, roofYCenter, roofYEdge, roofZEdge, wheelArchCutY } = ctx;
// ---- 1. LATERALES MUSCULOSOS EN GRIS TITANIO STEALTH + EXTRACTOR TRAS ALETAS DELANTERAS + TALONERAS CARBONO ----
{
  const NV = 16;
  const xSet = new Set();
  for (let i = 0; i <= 62; i++)
    xSet.add(Number(lerp(X_REAR, X_FRONT, i / 62).toFixed(4)));
  for (const wx of [1.44, -1.34]) {
    for (let k = -10; k <= 10; k++) {
      const a = (k / 10) * (Math.PI * 0.5);
      xSet.add(Number(clamp(wx + Math.sin(a) * 0.37, X_REAR, X_FRONT).toFixed(4)));
    }
  }
  const xs = Array.from(xSet).sort((a, b) => a - b);
  const NX = xs.length - 1;

  for (const side of [-1, 1]) {
    const grid = [];
    for (let i = 0; i <= NX; i++) {
      const x = xs[i];
      const hw = hwAt(x);
      const yBelt = beltYAt(x);
      const yFloor = x < -1.92 ? lerp(0.088, 0.17, (-1.92 - x) / 0.43) : 0.085;
      const yBot = Math.max(yFloor, wheelArchCutY(x, hw));
      const row = [];
      for (let j = 0; j <= NV; j++) {
        const v = j / NV;
        const y = lerp(yBot, yBelt, v);
        // Nervio lateral afilado tipo katana + undercut sutil tras el paso de rueda delantero
        const fenderGill =
          -0.065 *
          smoothstep(0.62, 0.88, x) *
          (1 - smoothstep(1.00, 1.07, x)) *
          smoothstep(0.14, 0.30, v) *
          (1 - smoothstep(0.70, 0.86, v));
        const doorCrease =
          -0.028 *
          Math.sin(smoothstep(-0.95, 0.65, x) * Math.PI) *
          Math.sin(v * Math.PI);
        const tumble =
          Math.sin(v * Math.PI * 0.85) * 0.042 - (1 - v) * (1 - v) * 0.042;
        const topRoll =
          v > 0.68 ? -0.072 * Math.pow((v - 0.68) / 0.32, 1.85) : 0;
        row.push([x, y, side * (hw + tumble + doorCrease + fenderGill + topRoll)]);
      }
      grid.push(row);
    }
    bodyGunmetal.addGrid(grid, side === 1);

    // Revestimiento oscuro conformal dentro de la branquia de extracción tras la rueda delantera (0 clipping)
    const gillGrid = [];
    for (let ix = 0; ix <= 8; ix++) {
      const tx = ix / 8;
      const x = lerp(0.76, 1.04, tx);
      const hw = hwAt(x);
      const yBelt = beltYAt(x);
      const yBot = Math.max(0.085, wheelArchCutY(x, hw));
      const row = [];
      for (let jv = 0; jv <= 10; jv++) {
        const v = lerp(0.18, 0.80, jv / 10);
        const y = lerp(yBot, yBelt, v);
        const w =
          smoothstep(0.62, 0.88, x) *
          (1 - smoothstep(1.00, 1.07, x)) *
          smoothstep(0.14, 0.30, v) *
          (1 - smoothstep(0.70, 0.86, v));
        const fenderGill = -0.065 * w;
        const tumble =
          Math.sin(v * Math.PI * 0.85) * 0.042 - (1 - v) * (1 - v) * 0.042;
        const topRoll =
          v > 0.68 ? -0.072 * Math.pow((v - 0.68) / 0.32, 1.85) : 0;
        const edgeMask = smoothstep(0.0, 0.18, tx) * (1 - smoothstep(0.82, 1.0, tx));
        const offsetOut = lerp(-0.016, 0.008, smoothstep(0.25, 0.55, w) * edgeMask);
        row.push([x, y, side * (hw + tumble + fenderGill + topRoll + offsetOut)]);
      }
      gillGrid.push(row);
    }
    bodyCarbon.addGrid(gillGrid, side === 1);

    // Talonera aero de carbono + línea carmesí Ninja Motorsport recorriendo el lateral
    bodyCarbon.addBox(-0.96, 1.04, 0.072, 0.118, side * 0.84, side * 0.995);
    bodyRedAccent.addBox(-0.95, 1.03, 0.104, 0.118, side * 0.985, side * 1.002);
  }
}

// ---- 2. CAPÓ LARGO V6 BITURBO + DOBLE RESPIRADERO HUNDIDO + BRANQUIAS GT3 + FAROS BOOMERANG LED ----
{
  const NX = 44;
  const NZ = 38;
  const xStart = 0.62;
  const xEnd = X_FRONT;

  const hoodGrid = [];
  for (let i = 0; i <= NX; i++) {
    const x = lerp(xStart, xEnd, i / NX);
    const ze = topEdgeZ(x);
    const row = [];
    for (let j = 0; j <= NZ; j++) {
      const z = lerp(-ze, ze, j / NZ);
      row.push([x, hoodSurfaceY(x, z), z]);
    }
    hoodGrid.push(row);
  }
  bodyGunmetal.addGrid(hoodGrid, false);

  // Rejillas oscuras de carbono + marco fino dentro de los dos respiraderos del capó
  for (const side of [-1, 1]) {
    const zIn = side * 0.20;
    const zOut = side * 0.50;
    const zA = Math.min(zIn, zOut);
    const zB = Math.max(zIn, zOut);
    const vGrid = [];
    for (let ix = 0; ix <= 6; ix++) {
      const x = lerp(1.12, 1.54, ix / 6);
      const row = [];
      for (let iz = 0; iz <= 6; iz++) {
        const z = lerp(zA, zB, iz / 6);
        row.push([x, hoodSurfaceY(x, z) + 0.003, z]);
      }
      vGrid.push(row);
    }
    bodyCarbon.addGrid(vGrid, false);

    // 4 branquias GT3 de extracción sobre el paso de rueda delantero
    const lA = Math.min(side * 0.65, side * 0.85);
    const lB = Math.max(side * 0.65, side * 0.85);
    for (let k = 0; k < 4; k++) {
      const lx0 = lerp(1.22, 1.54, k / 3);
      const lx1 = lx0 + 0.036;
      bodyCarbon.addGrid(
        [
          [
            [lx0, hoodSurfaceY(lx0, lA) + 0.012, lA],
            [lx0, hoodSurfaceY(lx0, lB) + 0.012, lB],
          ],
          [
            [lx1, hoodSurfaceY(lx1, lA) + 0.004, lA],
            [lx1, hoodSurfaceY(lx1, lB) + 0.004, lB],
          ],
        ],
        false,
      );
    }

    // Faros delanteros afilados estilo japonés (mirada agresiva hacia atrás sobre la aleta con firma LED en rayo/Z)
    const hlGrid = [];
    const lensGrid = [];
    for (let ix = 0; ix <= 10; ix++) {
      const t = ix / 10; // 0 = cola afilada atrás (x=1.68), 1 = borde delantero (x=2.25)
      const x = lerp(1.68, 2.25, t);
      const zIn = side * lerp(0.79, 0.48, Math.pow(t, 0.78));
      const zOut = side * lerp(0.895, 0.73, Math.pow(t, 1.45));
      const zA2 = Math.min(zIn, zOut);
      const zB2 = Math.max(zIn, zOut);
      const rowB = [];
      const rowL = [];
      for (let iz = 0; iz <= 8; iz++) {
        const u = iz / 8;
        const z = lerp(zA2, zB2, u);
        const yS = hoodSurfaceY(x, z);
        const dish = Math.sin(t * Math.PI) * Math.sin(u * Math.PI) * 0.007;
        rowB.push([x, yS + 0.004 - dish, z]);
        rowL.push([x, yS + 0.015, z]);
      }
      hlGrid.push(rowB);
      lensGrid.push(rowL);
    }
    bodyCarbon.addGrid(hlGrid, false);
    glassCab.addGrid(lensGrid, false);

    // Firma LED DRL afilada en rayo recorriendo el borde exterior-delantero del faro
    const drlGrid = [];
    for (let ix = 0; ix <= 1; ix++) {
      const xOff = ix === 0 ? -0.022 : 0.0;
      const row = [];
      for (let iz = 0; iz <= 12; iz++) {
        const u = iz / 12;
        const z = side * lerp(0.49, 0.87, u);
        const x = lerp(2.22, 1.72, Math.pow(u, 1.1)) + xOff;
        row.push([x, hoodSurfaceY(x, z) + 0.013, z]);
      }
      drlGrid.push(side === 1 ? row : row.slice().reverse());
    }
    headlights.addGrid(drlGrid, false);

    // Proyector LED compacto interior
    const modGrid = [];
    for (let ix = 0; ix <= 2; ix++) {
      const x = lerp(1.98, 2.09, ix / 2);
      const zA3 = Math.min(side * 0.62, side * 0.75);
      const zB3 = Math.max(side * 0.62, side * 0.75);
      modGrid.push([
        [x, hoodSurfaceY(x, zA3) + 0.010, zA3],
        [x, hoodSurfaceY(x, zB3) + 0.010, zB3],
      ]);
    }
    headlights.addGrid(modGrid, false);
  }
}

// ---- 3. FRONTAL GT3 JAPONÉS: GRAN PARRILLA TRAPEZOIDAL EN CARBONO + SPLITTER CON FILO CARMESÍ + DOBLE CANARD ----
{
  // Gran boca central trapezoidal oscura (radiador + intercooler V6 Biturbo)
  const mouthGrid = [];
  for (let iv = 0; iv <= 6; iv++) {
    const v = iv / 6;
    const halfW = lerp(0.74, 0.60, v);
    const row = [];
    for (let j = 0; j <= 18; j++) {
      const s = lerp(-1, 1, j / 18);
      const z = s * halfW;
      const x = X_FRONT - z * z * 0.24 - 0.04 - (1 - v) * 0.02;
      const y = lerp(0.105, 0.43 - Math.abs(z) * 0.02, v);
      row.push([x, y, z]);
    }
    mouthGrid.push(row);
  }
  bodyCarbon.addGrid(mouthGrid, false);
  // Barra horizontal de impacto de carbono + emblema carmesí discreto Ninja en la parrilla
  bodyCarbon.addBox(2.26, 2.35, 0.26, 0.30, -0.64, 0.64);
  bodyRedAccent.addBox(2.33, 2.365, 0.265, 0.295, -0.055, 0.055);

  // Esquinas del paragolpes en Gris Titanio Stealth soldadas a las aletas delanteras
  for (const side of [-1, 1]) {
    const cornerGrid = [];
    for (let iv = 0; iv <= 6; iv++) {
      const v = iv / 6;
      const zIn = side * lerp(0.73, 0.59, v);
      const zOut = side * lerp(0.92, 0.85, v);
      const zA = Math.min(zIn, zOut);
      const zB = Math.max(zIn, zOut);
      const row = [];
      for (let j = 0; j <= 6; j++) {
        const z = lerp(zA, zB, j / 6);
        const x = X_FRONT - z * z * 0.26 - (1 - v) * 0.018;
        const y = lerp(0.102, 0.44 - Math.abs(z) * 0.03, v);
        row.push([x, y, z]);
      }
      cornerGrid.push(row);
    }
    bodyGunmetal.addGrid(cornerGrid, false);
  }

  // Splitter delantero plano de carbono (1.6 cm) con filo frontal en Carmesí Ninja Motorsport
  const splitRings = [];
  const stripeRings = [];
  for (let j = 0; j <= 28; j++) {
    const s = lerp(-1, 1, j / 28);
    const a = Math.abs(s);
    const z = s * 0.955;
    const xFront = X_FRONT + 0.088 - a * a * 0.29;
    const xBack = xFront - 0.26;
    splitRings.push([
      [xBack, 0.095, z],
      [xFront - 0.012, 0.093, z],
      [xFront, 0.085, z],
      [xFront - 0.008, 0.077, z],
      [xBack, 0.077, z],
    ]);
    stripeRings.push([
      [xFront - 0.015, 0.094, z],
      [xFront + 0.005, 0.088, z],
      [xFront + 0.005, 0.081, z],
      [xFront - 0.015, 0.078, z],
    ]);
  }
  bodyCarbon.addLoft(splitRings, true, true);
  bodyRedAccent.addLoft(stripeRings, true, true);

  // Doble canard (dive planes) de carbono en ambas esquinas del paragolpes
  for (const side of [-1, 1]) {
    const zIn = side * 0.87;
    const zOut = side * 0.975;
    for (const [yOff, xShift] of [
      [0.20, 0.0],
      [0.32, -0.05],
    ]) {
      const can = [
        [
          [2.24 + xShift, yOff, zIn],
          [1.95 + xShift, yOff + 0.07, zIn],
          [1.95 + xShift, yOff + 0.082, zIn],
          [2.24 + xShift, yOff + 0.011, zIn],
        ],
        [
          [2.20 + xShift, yOff + 0.01, zOut],
          [1.97 + xShift, yOff + 0.09, zOut],
          [1.97 + xShift, yOff + 0.10, zOut],
          [2.20 + xShift, yOff + 0.019, zOut],
        ],
      ];
      bodyCarbon.addLoft(side === 1 ? can : can.slice().reverse(), true, true);
    }
  }
}

}
