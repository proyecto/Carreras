import { buildCanonicalGt3Wheel, buildGt3SteeringWheel, buildGt3BucketSeat, buildGt3RollCage, buildHubBrakeCalipers } from "../index.mjs";
import { clamp, lerp, smoothstep, evalCurve } from "../../glb/math.mjs";
export function buildKatanaCockpitAndWheel(ctx) {
  const { bodyGunmetal, bodyCarbon, glassCab, headlights, taillights, wheelTire, wheelRim, wheelBrakeDisc, bodyInterior, bodyMetal, bodyRedAccent, bodyMirrorGlass, wheelSidewallYellow, X_REAR, X_FRONT, WHEEL_R, RIDE_DROP, HUBS, ROOF_X0, ROOF_X1, hwAt, beltYAt, topEdgeZ, hoodVentDepth, hoodSurfaceY, roofYCenter, roofYEdge, roofZEdge, wheelArchCutY } = ctx;
// ---- 6. RETROVISORES AERO DE CARBONO CON CARCASA CARMESÍ ANCLADOS EN LA PUERTA ----
for (const side of [-1, 1]) {
  const sx = 0.42,
    sy = 0.87,
    sz = side * 0.88;
  const mx = 0.36,
    my = 0.94,
    mz = side * 1.06;
  bodyCarbon.addTube([sx, sy, sz], [mx + 0.02, my - 0.01, mz - side * 0.04], 0.014, 0.011, 10);
  const pod = [];
  for (let i = 0; i <= 6; i++) {
    const t = i / 6;
    const x = lerp(mx + 0.075, mx - 0.065, t);
    const rY = 0.038 * Math.sin(clamp(t * 0.88 + 0.12, 0.05, 0.98) * Math.PI);
    const rZ = 0.072 * Math.sin(clamp(t * 0.88 + 0.12, 0.05, 0.98) * Math.PI);
    const ring = [];
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      ring.push([x, my + Math.sin(a) * rY, mz + Math.cos(a) * rZ]);
    }
    pod.push(ring);
  }
  bodyRedAccent.addLoft(pod, true, true);
  bodyMirrorGlass.addBox(mx - 0.068, mx - 0.060, my - 0.022, my + 0.022, mz - 0.052, mz + 0.052);
}

// ---- 7. COCKPIT GT3 DE CARBONO + PANTALLA TELEMETRÍA + BAQUET COMPETICIÓN + JAULA ANTIVUELCO FIA TITANIO ----
{
  // Suelo plano de carbono + pasos de rueda sellados + mamparo trasero
  bodyCarbon.addBox(X_REAR + 0.08, X_FRONT - 0.1, 0.072, 0.095, -0.84, 0.84);
  for (const side of [-1, 1]) {
    bodyInterior.addBox(0.95, 1.54, 0.14, 0.72, side * 0.56, side * 0.82);
    bodyCarbon.addBox(-1.74, -0.90, 0.14, 0.80, side * 0.52, side * 0.88);
    bodyCarbon.addBox(-0.62, 0.66, 0.14, 0.76, side * 0.71, side * 0.74);
  }
  bodyCarbon.addBox(-0.98, -0.84, 0.12, 1.06, -0.68, 0.68);
  bodyCarbon.addBox(-0.78, 0.68, 0.12, 0.34, -0.10, 0.10);

  // Salpicadero GT3 en carbono con pantalla digital de telemetría y botonera central inclinada
  bodyCarbon.addBox(0.32, 0.78, 0.64, 0.78, -0.70, 0.70);
  bodyInterior.addBox(0.28, 0.54, 0.72, 0.86, -0.54, -0.22); // Visera telemetría
  headlights.addBox(0.272, 0.282, 0.755, 0.825, -0.47, -0.29); // Pantalla digital luminosa
  bodyCarbon.addBox(0.18, 0.44, 0.34, 0.68, -0.09, 0.09); // Consola switchboard central
  bodyRedAccent.addBox(0.172, 0.184, 0.56, 0.61, -0.04, 0.04); // Botón START / FIRE rojo

  // Baquets de competición en carbono con tapizado oscuro y ribete carmesí
  for (const sz of [-0.37, 0.37]) {
    bodyCarbon.addBox(-0.56, 0.04, 0.15, 0.25, sz - 0.21, sz + 0.21);
    bodyInterior.addBox(-0.52, 0.00, 0.24, 0.28, sz - 0.17, sz + 0.17);
    bodyCarbon.addBox(-0.66, -0.54, 0.22, 0.98, sz - 0.21, sz + 0.21);
    bodyInterior.addBox(-0.55, -0.51, 0.28, 0.92, sz - 0.16, sz + 0.16);
    bodyRedAccent.addBox(-0.514, -0.506, 0.76, 0.84, sz - 0.11, sz + 0.11);
  }

  // Volante mariposa GT3 en carbono con barra LED superior y levas metálicas
  const wx = 0.16,
    wy = 0.73,
    wz = -0.38;
  bodyCarbon.addTube([wx + 0.18, wy + 0.02, wz], [wx, wy, wz], 0.024, 0.022, 10);
  bodyCarbon.addBox(wx - 0.015, wx + 0.015, wy - 0.08, wy + 0.08, wz - 0.145, wz + 0.145);
  bodyInterior.addBox(wx - 0.02, wx + 0.02, wy - 0.095, wy + 0.095, wz - 0.155, wz - 0.115);
  bodyInterior.addBox(wx - 0.02, wx + 0.02, wy - 0.095, wy + 0.095, wz + 0.115, wz + 0.155);
  taillights.addBox(wx - 0.018, wx - 0.008, wy + 0.068, wy + 0.082, wz - 0.055, wz + 0.055);
  bodyMetal.addBox(wx + 0.032, wx + 0.042, wy - 0.05, wy + 0.06, wz - 0.15, wz - 0.09);
  bodyMetal.addBox(wx + 0.032, wx + 0.042, wy - 0.05, wy + 0.06, wz + 0.09, wz + 0.15);

  // JAULA ANTIVUELCO FIA GT3 COMPLETA EN TITANIO
  {
    const rM = 0.020,
      rS = 0.016;
    const xH = -0.78;
    const yTR = roofYEdge(xH) - 0.045;
    const zTR = roofZEdge(xH) - 0.055;
    const xFT = ROOF_X1 - 0.03;
    const yTF = roofYEdge(xFT) - 0.042;
    const zTF = roofZEdge(xFT) - 0.055;

    bodyMetal.addTube([xH, yTR + 0.015, -zTR], [xH, yTR + 0.015, zTR], rM, rM, 10);
    bodyMetal.addTube([xFT, yTF + 0.012, -zTF], [xFT, yTF + 0.012, zTF], rS, rS, 10);
    bodyMetal.addTube([xH + 0.01, 0.78, -0.58], [xH + 0.01, 0.78, 0.58], rS, rS, 10);
    bodyMetal.addTube([xH, 0.22, -0.58], [xH, yTR, zTR - 0.02], rS, rS, 10);
    bodyMetal.addTube([xH, 0.22, 0.58], [xH, yTR, -(zTR - 0.02)], rS, rS, 10);

    for (const side of [-1, 1]) {
      const zB = side * 0.62;
      const zDB = side * 0.66;
      bodyMetal.addTube([xH, 0.16, zB], [xH, yTR, side * zTR], rM, rM, 10);
      bodyMetal.addTube([xH, yTR, side * zTR], [xFT, yTF, side * zTF], rM, rM, 10);
      bodyMetal.addTube([xFT, yTF, side * zTF], [0.68, 0.84, side * 0.68], rS, rS, 10);
      bodyMetal.addTube([0.68, 0.84, side * 0.68], [0.68, 0.18, side * 0.68], rS, rS, 10);
      bodyMetal.addTube([xH + 0.04, 0.24, zDB], [0.64, 0.58, zDB], rS, rS, 10);
      bodyMetal.addTube([xH + 0.04, 0.58, zDB], [0.64, 0.24, zDB], rS, rS, 10);
      bodyMetal.addTube([xH, yTR - 0.02, side * zTR], [-1.42, 0.86, side * 0.52], rS, rS, 10);
    }
  }
}

// ---- 8. RUEDA CANÓNICA ÚNICA EN (0,0,0): LLANTA JDM 6 RADIOS FORJADA NEGRO SATINADO (estilo TE37/GT3) ----
{
  const rOut = WHEEL_R;
  const rRim = 0.242;
  const halfW = 0.148;
  const SEGS = 36;

  // Neumático slick GT3
  const tireRings = [];
  for (const [rp, dz] of [
    [rRim, -halfW * 0.92],
    [rOut * 0.975, -halfW],
    [rOut, -halfW * 0.72],
    [rOut, halfW * 0.72],
    [rOut * 0.975, halfW],
    [rRim, halfW * 0.92],
  ]) {
    const ring = [];
    for (let i = 0; i < SEGS; i++) {
      const a = (i / SEGS) * Math.PI * 2;
      ring.push([Math.cos(a) * rp, Math.sin(a) * rp, dz]);
    }
    tireRings.push(ring);
  }
  wheelTire.addLoft(tireRings, true, false);

  // Barril de llanta negro satinado forjado
  const rimRings = [];
  for (const [rp, dz] of [
    [rRim, -halfW * 0.9],
    [rRim * 0.91, -halfW * 0.9],
    [rRim * 0.91, halfW * 0.9],
    [rRim, halfW * 0.9],
  ]) {
    const ring = [];
    for (let i = 0; i < SEGS; i++) {
      const a = (i / SEGS) * Math.PI * 2;
      ring.push([Math.cos(a) * rp, Math.sin(a) * rp, dz]);
    }
    rimRings.push(ring);
  }
  wheelRim.addLoft(rimRings, true, false);
  wheelRim.addTube([0, 0, -0.072], [0, 0, 0.072], 0.068, 0.068, 18);
  wheelRim.addTube([0, 0, -0.102], [0, 0, 0.102], 0.034, 0.034, 6);

  // 6 RADIOS FORJADOS CÓNCAVOS JDM (estilo TE37 / GT3 japonés, simétrico en ±Z)
  for (const faceSign of [-1, 1]) {
    const zHub = faceSign * 0.056;
    const zFace = faceSign * (halfW * 0.82);
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      const ca = Math.cos(a),
        sa = Math.sin(a);
      const px = -sa,
        py = ca;
      for (const off of [-0.013, 0.013]) {
        wheelRim.addTube(
          [ca * 0.055 + px * off * 0.7, sa * 0.055 + py * off * 0.7, zHub],
          [ca * (rRim * 0.92) + px * off, sa * (rRim * 0.92) + py * off, zFace],
          0.015,
          0.012,
          8,
        );
      }
    }

    // Letras amarillas en el flanco: "NINJA MOTORS" / "KATANA GT3"
    const GLYPHS = {
      3: [[0.1, 0.9, 0.9, 0.9], [0.9, 0.9, 0.45, 0.5], [0.45, 0.5, 0.9, 0.25], [0.9, 0.25, 0.5, 0], [0.5, 0, 0.1, 0.12]],
      A: [[0, 0, 0.5, 1], [0.5, 1, 1, 0], [0.22, 0.4, 0.78, 0.4]],
      G: [[0.9, 0.85, 0.3, 1], [0.3, 1, 0, 0.5], [0, 0.5, 0.3, 0], [0.3, 0, 0.95, 0.15], [0.95, 0.15, 0.95, 0.5], [0.95, 0.5, 0.55, 0.5]],
      I: [[0.5, 0, 0.5, 1]],
      J: [[0.8, 1, 0.8, 0.2], [0.8, 0.2, 0.4, 0], [0.4, 0, 0.1, 0.25]],
      K: [[0, 0, 0, 1], [0.9, 1, 0, 0.45], [0, 0.45, 0.95, 0]],
      M: [[0, 0, 0, 1], [0, 1, 0.5, 0.35], [0.5, 0.35, 1, 1], [1, 1, 1, 0]],
      N: [[0, 0, 0, 1], [0, 1, 1, 0], [1, 0, 1, 1]],
      O: [[0.5, 1, 1, 0.5], [1, 0.5, 0.5, 0], [0.5, 0, 0, 0.5], [0, 0.5, 0.5, 1]],
      R: [[0, 0, 0, 1], [0, 1, 0.8, 1], [0.8, 1, 0.8, 0.55], [0.8, 0.55, 0, 0.55], [0.45, 0.55, 1, 0]],
      S: [[0.9, 0.88, 0.25, 1], [0.25, 1, 0, 0.72], [0, 0.72, 0.9, 0.28], [0.9, 0.28, 0.65, 0], [0.65, 0, 0, 0.12]],
      T: [[0, 1, 1, 1], [0.5, 1, 0.5, 0]],
    };
    function drawTireText(text, centerAngle, spanAngle, flipRadial) {
      const rBot = 0.274,
        rTop = 0.304;
      const zText = faceSign * (halfW * 0.985);
      const n = text.length;
      const charAng = spanAngle / Math.max(1, n);
      for (let ci = 0; ci < n; ci++) {
        const strokes = GLYPHS[text[ci]];
        if (!strokes) continue;
        const idx = faceSign === 1 ? ci : n - 1 - ci;
        const a0 =
          centerAngle +
          (flipRadial ? 1 : -1) * ((idx - (n - 1) * 0.5) * charAng);
        const wAng = charAng * 0.68;
        for (const [u0, v0, u1, v1] of strokes) {
          const angA = a0 + (flipRadial ? 1 : -1) * (u0 - 0.5) * wAng;
          const angB = a0 + (flipRadial ? 1 : -1) * (u1 - 0.5) * wAng;
          const rA = flipRadial ? lerp(rTop, rBot, v0) : lerp(rBot, rTop, v0);
          const rB = flipRadial ? lerp(rTop, rBot, v1) : lerp(rBot, rTop, v1);
          wheelSidewallYellow.addTube(
            [Math.cos(angA) * rA, Math.sin(angA) * rA, zText],
            [Math.cos(angB) * rB, Math.sin(angB) * rB, zText],
            0.0034,
            0.0034,
            6,
          );
        }
      }
    }
    drawTireText("NINJA MOTORS", Math.PI * 0.5, 1.55, false);
    drawTireText("KATANA GT3", -Math.PI * 0.5, 1.45, true);
  }

  // Disco carbocerámico
  const discRings = [];
  for (const dz of [-0.016, 0.016]) {
    const ring = [];
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      ring.push([Math.cos(a) * 0.205, Math.sin(a) * 0.205, dz]);
    }
    discRings.push(ring);
  }
  wheelBrakeDisc.addLoft(discRings, true, true);
}

// 4 Pinzas de freno CARMESÍ competición fijas en los 4 bujes
for (const h of HUBS) {
  const calRings = [];
  const a0 = h.front ? Math.PI * 0.5 - 0.45 : -0.45;
  const a1 = h.front ? Math.PI * 0.5 + 0.45 : 0.45;
  for (let i = 0; i <= 6; i++) {
    const a = lerp(a0, a1, i / 6);
    const ca = Math.cos(a),
      sa = Math.sin(a);
    const cy = h.y + RIDE_DROP;
    calRings.push([
      [h.x + ca * 0.165, cy + sa * 0.165, h.z - 0.038],
      [h.x + ca * 0.165, cy + sa * 0.165, h.z + 0.038],
      [h.x + ca * 0.23, cy + sa * 0.23, h.z + 0.032],
      [h.x + ca * 0.23, cy + sa * 0.23, h.z - 0.032],
    ]);
  }
  bodyRedAccent.addLoft(calRings, true, true);
}

}
