/**
 * scripts/lib/cars/gt3-aero.mjs
 * Estrategias reutilizables de aerodinámica, espejos, escapes y jaula FIA para coches GT3.
 */

export function addSwanNeckWing(pbCarbon, pbMetal, opts = {}) {
  const x = opts.x ?? -2.14;
  const y = opts.y ?? 1.14;
  const halfSpan = opts.halfSpan ?? 0.96;
  const chord = opts.chord ?? 0.3;
  const thick = opts.thick ?? 0.032;
  const pylonZ = opts.pylonZ ?? 0.34;
  const pylonBaseY = opts.pylonBaseY ?? 0.78;
  const endplateH = opts.endplateH ?? 0.28;
  const endplateL = opts.endplateL ?? 0.44;

  // Plano principal del alerón
  pbCarbon.addBox(x - chord * 0.5, x + chord * 0.5, y - thick * 0.5, y + thick * 0.5, -halfSpan, halfSpan);
  // Endplates laterales
  for (const s of [-1, 1]) {
    const zc = s * halfSpan;
    pbCarbon.addBox(x - endplateL * 0.55, x + endplateL * 0.45, y - endplateH * 0.45, y + endplateH * 0.55, zc - 0.012, zc + 0.012);
    // Soportes swan-neck
    const zp = s * pylonZ;
    pbMetal.addBox(x - 0.04, x + 0.12, pylonBaseY, y + 0.03, zp - 0.014, zp + 0.014);
  }
}

export function addRearDiffuser(pbCarbon, opts = {}) {
  const x0 = opts.x0 ?? -2.32;
  const x1 = opts.x1 ?? -1.78;
  const y0 = opts.y0 ?? 0.08;
  const y1 = opts.y1 ?? 0.3;
  const halfW = opts.halfW ?? 0.86;
  const fins = opts.fins ?? 6;

  pbCarbon.addBox(x0, x1, y0, y0 + 0.03, -halfW, halfW);
  for (let i = 0; i < fins; i++) {
    const f = fins > 1 ? -1 + (2 * i) / (fins - 1) : 0;
    const z = f * (halfW - 0.08);
    pbCarbon.addBox(x0, x1, y0, y1, z - 0.012, z + 0.012);
  }
}

export function addSideMirrors(pbHousing, pbStalk, pbGlass, opts = {}) {
  const x = opts.x ?? 0.48;
  const y = opts.y ?? 0.88;
  const zInner = opts.zInner ?? 0.88;
  const zOuter = opts.zOuter ?? 1.08;

  for (const s of [-1, 1]) {
    const z0 = Math.min(s * zInner, s * zOuter);
    const z1 = Math.max(s * zInner, s * zOuter);
    pbStalk.addBox(x - 0.03, x + 0.05, y - 0.04, y, z0, z1);
    const zPod = s * (zOuter + 0.04);
    pbHousing.addBox(x - 0.06, x + 0.1, y - 0.03, y + 0.08, zPod - 0.075, zPod + 0.075);
    if (pbGlass) {
      pbGlass.addBox(x - 0.065, x - 0.055, y - 0.02, y + 0.07, zPod - 0.065, zPod + 0.065);
    }
  }
}

export function addExhaustTips(pbMetal, opts = {}) {
  const x0 = opts.x0 ?? -2.34;
  const x1 = opts.x1 ?? -2.18;
  const y = opts.y ?? 0.26;
  const zOffsets = opts.zOffsets ?? [-0.14, 0.14];
  const r = opts.radius ?? 0.048;

  for (const z of zOffsets) {
    pbMetal.addBox(x0, x1, y - r, y + r, z - r, z + r);
  }
}

export function addRollCage(pbMetal, opts = {}) {
  const xRear = opts.xRear ?? -0.58;
  const xFront = opts.xFront ?? 0.46;
  const yFloor = opts.yFloor ?? 0.24;
  const yRoof = opts.yRoof ?? 1.06;
  const halfW = opts.halfW ?? 0.56;
  const r = opts.tubeR ?? 0.022;

  for (const s of [-1, 1]) {
    const z = s * halfW;
    pbMetal.addBox(xRear - r, xRear + r, yFloor, yRoof, z - r, z + r);
    pbMetal.addBox(xRear, xFront, yRoof - r, yRoof + r, z - r, z + r);
  }
  pbMetal.addBox(xRear - r, xRear + r, yRoof - r, yRoof + r, -halfW, halfW);
  pbMetal.addBox(xFront - r, xFront + r, yRoof - r, yRoof + r, -halfW, halfW);
}
