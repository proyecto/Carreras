"use strict";
/**
 * escape-islands.js - Geometría 3D de escapatorias asfaltadas, isletas y protecciones FIA.
 * Responsabilidad Única (SRP):
 * - Generar el manto asfaltado continuo y suave entre la chicane y el carril de escapatoria.
 * - Construir el guardarraíl Armco exterior, valla FIA, isleta central y pianos belgas.
 * - Colocar paneles indicadores FIA a lo largo del trazado de escapatoria.
 */

/**
 * Construye todas las escapatorias con isleta central definidas en trk.escapeIslands.
 * @param {any} ctx Contexto geométrico del circuito procedural.
 * @param {any} mb MeshBuilder principal para elementos no texturizados.
 * @param {any} mbBypassAsphalt MeshBuilder destinado al asfalto texturizado de la escapatoria.
 * @param {boolean} useBypassTex Indica si el asfalto usa textura procedural dedicada.
 * @param {Float64Array} pos Buffer reutilizable de 5 floats para trackPos.
 * @param {Function} addSimpleBox Helper para emitir cajas orientadas en mb.
 * @returns {void}
 */
function buildProceduralEscapeIslands(ctx, mb, mbBypassAsphalt, useBypassTex, pos, addSimpleBox) {
  const { trk } = ctx;
  if (!Array.isArray(trk.escapeIslands)) return;

  const addUpTri = (targetMb, a, b, c, ua, va, ub, vb, uc, vc) => {
    const crossY = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
    if (crossY >= 0) {
      const i0 = targetMb.v(a[0], a[1], a[2], 0, 1, 0, ua, va);
      const i1 = targetMb.v(b[0], b[1], b[2], 0, 1, 0, ub, vb);
      const i2 = targetMb.v(c[0], c[1], c[2], 0, 1, 0, uc, vc);
      targetMb.tri(i0, i1, i2);
    } else {
      const i0 = targetMb.v(a[0], a[1], a[2], 0, 1, 0, ua, va);
      const i1 = targetMb.v(c[0], c[1], c[2], 0, 1, 0, uc, vc);
      const i2 = targetMb.v(b[0], b[1], b[2], 0, 1, 0, ub, vb);
      targetMb.tri(i0, i1, i2);
    }
  };

  const addUpQuad = (targetMb, a, b, c, d, uvScale = 0) => {
    const ua = uvScale ? a[0] / uvScale : 0, va = uvScale ? a[2] / uvScale : 0;
    const ub = uvScale ? b[0] / uvScale : 1, vb = uvScale ? b[2] / uvScale : 0;
    const uc = uvScale ? c[0] / uvScale : 1, vc = uvScale ? c[2] / uvScale : 1;
    const ud = uvScale ? d[0] / uvScale : 0, vd = uvScale ? d[2] / uvScale : 1;
    addUpTri(targetMb, a, b, c, ua, va, ub, vb, uc, vc);
    addUpTri(targetMb, a, c, d, ua, va, uc, vc, ud, vd);
  };

  const catmull = (pts, stepsPerSeg) => {
    const out = [];
    const nP = pts.length;
    for (let i = 0; i < nP - 1; i++) {
      const p0 = pts[Math.max(0, i - 1)];
      const p1 = pts[i];
      const p2 = pts[i + 1];
      const p3 = pts[Math.min(nP - 1, i + 2)];
      for (let k = 0; k < stepsPerSeg; k++) {
        const t = k / stepsPerSeg;
        const t2 = t * t, t3 = t2 * t;
        const x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
        const z = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
        out.push([x, z]);
      }
    }
    out.push([pts[nP - 1][0], pts[nP - 1][1]]);
    return out;
  };

  for (const isl of trk.escapeIslands) {
    if (!isl || !Array.isArray(isl.escapeWaypoints) || isl.escapeWaypoints.length < 3) continue;
    const side = isl.side < 0 ? -1 : 1;
    const sEntry = isl.sEntry ?? 3015;
    const sExit = isl.sExit ?? 3320;
    const roadW = isl.roadWidth ?? 11.0;
    const halfRW = roadW * 0.5;
    const hw = trk.hw || 6.0;

    trackPos(sEntry, 0, pos);
    const yEntry = pos[1];
    trackPos(sExit, 0, pos);
    const yExit = pos[1];
    const w0 = isl.escapeWaypoints[0];
    const wLast = isl.escapeWaypoints[isl.escapeWaypoints.length - 1];
    const chDx = wLast[0] - w0[0];
    const chDz = wLast[1] - w0[1];
    const chSq = chDx * chDx + chDz * chDz || 1;
    const yPlaneAt = (x, z) => {
      const t = Math.max(0, Math.min(1, ((x - w0[0]) * chDx + (z - w0[1]) * chDz) / chSq));
      return yEntry + (yExit - yEntry) * t;
    };
    const yAt = (x, z) => yPlaneAt(x, z);

    const ePts2D = catmull(isl.escapeWaypoints, 7);
    const eN = ePts2D.length;
    const eNorms = [];
    for (let i = 0; i < eN; i++) {
      const pPrev = ePts2D[Math.max(0, i - 1)];
      const pNext = ePts2D[Math.min(eN - 1, i + 1)];
      const dx = pNext[0] - pPrev[0];
      const dz = pNext[1] - pPrev[1];
      const len = Math.hypot(dx, dz) || 1;
      eNorms.push([dz / len, -dx / len]);
    }

    const addArmcoSpan = (xA, yA, zA, nxA, nzA, xB, yB, zB, nxB, nzB, withPost) => {
      const addBar = (y0, y1, ht, col) => {
        mb.mat(5).color(col[0], col[1], col[2]);
        const aInX = xA - nxA * ht, aInZ = zA - nzA * ht;
        const aOutX = xA + nxA * ht, aOutZ = zA + nzA * ht;
        const bInX = xB - nxB * ht, bInZ = zB - nzB * ht;
        const bOutX = xB + nxB * ht, bOutZ = zB + nzB * ht;
        mb.quad(aOutX, yA + y1, aOutZ, aInX, yA + y1, aInZ, bInX, yB + y1, bInZ, bOutX, yB + y1, bOutZ);
        mb.quad(aInX, yA + y0, aInZ, bInX, yB + y0, bInZ, bInX, yB + y1, bInZ, aInX, yA + y1, aInZ);
        mb.quad(aOutX, yA + y0, aOutZ, aOutX, yA + y1, aOutZ, bOutX, yB + y1, bOutZ, bOutX, yB + y0, bOutZ);
      };
      addBar(0.40, 0.58, 0.06, [0.72, 0.75, 0.79]);
      addBar(0.66, 0.84, 0.06, [0.76, 0.79, 0.83]);
      if (withPost) {
        mb.mat(5).color(0.30, 0.32, 0.35);
        mb.cyl(xA, yA, zA, 0.055, yA + 0.90, 0.055, 6, true, true);
      }
    };

    if (typeof ctx.railDistanceAt === "function") {
      const sIn = sEntry - 11;
      trackPos(sIn, side * ctx.railDistanceAt(sIn, side), pos);
      const kX = pos[0], kY = pos[1], kZ = pos[2];
      const knX = side < 0 ? pos[4] : -pos[4], knZ = side < 0 ? -pos[3] : pos[3];
      const e0X = ePts2D[0][0] + eNorms[0][0] * (halfRW + 2.2);
      const e0Z = ePts2D[0][1] + eNorms[0][1] * (halfRW + 2.2);
      // Curva suave de 3 tramos para abrir el Armco sin quiebro brusco de 90°
      let px = kX, py = kY, pz = kZ, pnx = knX, pnz = knZ;
      for (let st = 1; st <= 3; st++) {
        const u = st / 3;
        const sm = u * u * (3 - 2 * u);
        const nx = kX + (e0X - kX) * u + (eNorms[0][0] - knX) * (u * (1 - u) * 1.5);
        const nz = kZ + (e0Z - kZ) * u + (eNorms[0][1] - knZ) * (u * (1 - u) * 1.5);
        const ny = kY + (yAt(e0X, e0Z) - kY) * sm;
        const nnx = knX + (eNorms[0][0] - knX) * sm;
        const nnz = knZ + (eNorms[0][1] - knZ) * sm;
        addArmcoSpan(px, py, pz, pnx, pnz, nx, ny, nz, nnx, nnz, true);
        px = nx; py = ny; pz = nz; pnx = nnx; pnz = nnz;
      }

      const sOut = sExit + 11;
      trackPos(sOut, side * ctx.railDistanceAt(sOut, side), pos);
      const oX = pos[0], oY = pos[1], oZ = pos[2];
      const onX = side < 0 ? pos[4] : -pos[4], onZ = side < 0 ? -pos[3] : pos[3];
      const eLX = ePts2D[eN - 1][0] + eNorms[eN - 1][0] * (halfRW + 2.2);
      const eLZ = ePts2D[eN - 1][1] + eNorms[eN - 1][1] * (halfRW + 2.2);
      addArmcoSpan(eLX, yAt(eLX, eLZ), eLZ, eNorms[eN - 1][0], eNorms[eN - 1][1], oX, oY, oZ, onX, onZ, true);
    }

    const M = 44;
    const sampleEscape = (frac) => {
      const ef = Math.max(0, Math.min(eN - 1, frac * (eN - 1)));
      const i0 = Math.floor(ef);
      const i1 = Math.min(eN - 1, i0 + 1);
      const t = ef - i0;
      return {
        ex: ePts2D[i0][0] * (1 - t) + ePts2D[i1][0] * t,
        ez: ePts2D[i0][1] * (1 - t) + ePts2D[i1][1] * t,
        enx: eNorms[i0][0] * (1 - t) + eNorms[i1][0] * t,
        enz: eNorms[i0][1] * (1 - t) + eNorms[i1][1] * t,
      };
    };

    const ribRows = [];
    const transCols = 4;
    const sRib0 = sEntry - 10;
    const sRib1 = sExit + 6;
    for (let m = 0; m <= M; m++) {
      const f = m / M;
      const sCur = sRib0 + f * (sRib1 - sRib0);
      trackPos(sCur, side * (hw + 0.35), pos);
      const tx0 = pos[0], ty0 = pos[1], tz0 = pos[2];
      const es = sampleEscape(f);
      const ox = es.ex + es.enx * halfRW;
      const oz = es.ez + es.enz * halfRW;
      const oy = yPlaneAt(ox, oz);
      const row = [];
      for (let c = 0; c <= transCols; c++) {
        const u = c / transCols;
        row.push([tx0 + (ox - tx0) * u, ty0 + (oy - ty0) * u + 0.042, tz0 + (oz - tz0) * u]);
      }
      ribRows.push(row);
    }

    mbBypassAsphalt.mat(useBypassTex ? 1 : 5, 244, 0, 0).color(0.185, 0.192, 0.200, 1);
    for (let m = 0; m < M; m++) {
      for (let c = 0; c < transCols; c++) {
        addUpQuad(mbBypassAsphalt, ribRows[m][c], ribRows[m + 1][c], ribRows[m + 1][c + 1], ribRows[m][c + 1], 4.2);
      }
    }

    for (let i = 0; i < eN - 1; i++) {
      const [ax, az] = ePts2D[i], [bx, bz] = ePts2D[i + 1];
      const [anx, anz] = eNorms[i], [bnx, bnz] = eNorms[i + 1];
      const aOut = [ax + anx * halfRW, yAt(ax + anx * halfRW, az + anz * halfRW) + 0.032, az + anz * halfRW];
      const bOut = [bx + bnx * halfRW, yAt(bx + bnx * halfRW, bz + bnz * halfRW) + 0.032, bz + bnz * halfRW];

      mb.mat(5, 230, 0, 0).color(0.88, 0.88, 0.84, 1);
      const aW0 = [ax + anx * (halfRW - 0.26), aOut[1] + 0.024, az + anz * (halfRW - 0.26)];
      const bW0 = [bx + bnx * (halfRW - 0.26), bOut[1] + 0.024, bz + bnz * (halfRW - 0.26)];
      const aW1 = [ax + anx * halfRW, aOut[1] + 0.024, az + anz * halfRW];
      const bW1 = [bx + bnx * halfRW, bOut[1] + 0.024, bz + bnz * halfRW];
      addUpQuad(mb, aW0, bW0, bW1, aW1, 0);

      mb.mat(5, 235, 0, 0).color(0.14, 0.26, 0.08, 1);
      const aG1 = [ax + anx * (halfRW + 6.5), yAt(ax + anx * (halfRW + 6.5), az + anz * (halfRW + 6.5)) - 0.02, az + anz * (halfRW + 6.5)];
      const bG1 = [bx + bnx * (halfRW + 6.5), yAt(bx + bnx * (halfRW + 6.5), bz + bnz * (halfRW + 6.5)) - 0.02, bz + bnz * (halfRW + 6.5)];
      addUpQuad(mb, aOut, bOut, bG1, aG1, 0);
      const aG2 = [ax + anx * (halfRW + 14.0), yAt(ax + anx * (halfRW + 14.0), az + anz * (halfRW + 14.0)) - 1.25, az + anz * (halfRW + 14.0)];
      const bG2 = [bx + bnx * (halfRW + 14.0), yAt(bx + bnx * (halfRW + 14.0), bz + bnz * (halfRW + 14.0)) - 1.25, bz + bnz * (halfRW + 14.0)];
      addUpQuad(mb, aG1, bG1, bG2, aG2, 0);

      const rxA = ax + anx * (halfRW + 2.2), rzA = az + anz * (halfRW + 2.2), ryA = yAt(rxA, rzA);
      const rxB = bx + bnx * (halfRW + 2.2), rzB = bz + bnz * (halfRW + 2.2), ryB = yAt(rxB, rzB);
      addArmcoSpan(rxA, ryA, rzA, anx, anz, rxB, ryB, rzB, bnx, bnz, i % 2 === 0);
      const fxA = ax + anx * (halfRW + 3.4), fzA = az + anz * (halfRW + 3.4), fyA = yAt(fxA, fzA);
      const fxB = bx + bnx * (halfRW + 3.4), fzB = bz + bnz * (halfRW + 3.4), fyB = yAt(fxB, fzB);
      if (i % 2 === 0) {
        mb.mat(5).color(0.56, 0.59, 0.63, 1);
        mb.cyl(fxA, fyA, fzA, 0.055, fyA + 3.6, 0.055, 5, true, true);
      }
      for (const hWire of [1.4, 2.3, 3.2]) {
        mb.mat(5).color(0.58, 0.61, 0.65, 1);
        mb.quad(fxA, fyA + hWire, fzA, fxA, fyA + hWire + 0.04, fzA, fxB, fyB + hWire + 0.04, fzB, fxB, fyB + hWire, fzB);
      }
    }

    const K = 24;
    const rightApronW = 6.0;
    const spanS = Math.max(120, sExit - sEntry);
    const sChic0 = sEntry + spanS * 0.38;
    const sChic1 = sExit - spanS * 0.18;
    const eFrac0 = 0.36;
    const eFrac1 = 0.80;

    const rightEdge = [];
    const leftEdge = [];
    const rightIn = [];
    const leftIn = [];
    const curbW = 1.35;

    for (let k = 0; k <= K; k++) {
      const f = k / K;
      const sCur = sChic0 + f * (sChic1 - sChic0);
      trackPos(sCur, side * (hw + 3.6), pos);
      const rx = pos[0], ryTrk = pos[1], rz = pos[2];

      const es = sampleEscape(eFrac0 + f * (eFrac1 - eFrac0));
      const lx = es.ex - es.enx * (halfRW + rightApronW);
      const lz = es.ez - es.enz * (halfRW + rightApronW);
      const lyEsc = yPlaneAt(lx, lz);
      const ySurf = (px, pz) => {
        const dR = Math.hypot(px - rx, pz - rz);
        const dL = Math.hypot(px - lx, pz - lz);
        const u = dR / ((dR + dL) || 1);
        return ryTrk + (lyEsc - ryTrk) * u;
      };

      const endPinch = k === 0 || k === K ? 0.42 : k === 1 || k === K - 1 ? 0.16 : 0.0;
      const mx = (rx + lx) * 0.5, mz = (rz + lz) * 0.5;
      const rpx = rx + (mx - rx) * endPinch, rpz = rz + (mz - rz) * endPinch;
      const lpx = lx + (mx - lx) * endPinch, lpz = lz + (mz - lz) * endPinch;

      rightEdge.push([rpx, ySurf(rpx, rpz) + 0.080, rpz]);
      leftEdge.push([lpx, ySurf(lpx, lpz) + 0.080, lpz]);

      const spanX = lpx - rpx, spanZ = lpz - rpz;
      const spanD = Math.hypot(spanX, spanZ) || 1;
      const inset = Math.min(curbW, spanD * 0.28);
      const rix = rpx + (spanX / spanD) * inset, riz = rpz + (spanZ / spanD) * inset;
      const lix = lpx - (spanX / spanD) * inset, liz = lpz - (spanZ / spanD) * inset;
      rightIn.push([rix, ySurf(rix, riz) + 0.100, riz]);
      leftIn.push([lix, ySurf(lix, liz) + 0.100, liz]);
    }

    for (let k = 0; k < K; k++) {
      const fMid = (k + 0.5) / K;
      if (fMid < 0.15) {
        mb.mat(5, 226, 0, 0).color(0.16, 0.58, 0.34, 1);
      } else if (fMid < 0.62) {
        mb.mat(5, 240, 0, 0).color(0.21, 0.22, 0.24, 1);
      } else {
        mb.mat(5, 236, 0, 0).color(0.14, 0.30, 0.10, 1);
      }
      addUpQuad(mb, rightIn[k], rightIn[k + 1], leftIn[k + 1], leftIn[k], 0);
    }

    for (let k = 0; k < K; k++) {
      const isRed = k % 2 === 0;
      mb.mat(5, 220, 0, 0).color(
        isRed ? 0.84 : 0.94,
        isRed ? 0.14 : 0.78,
        isRed ? 0.12 : 0.12,
        1,
      );
      addUpQuad(mb, rightEdge[k], rightEdge[k + 1], rightIn[k + 1], rightIn[k], 0);
      addUpQuad(mb, leftIn[k], leftIn[k + 1], leftEdge[k + 1], leftEdge[k], 0);
    }
    mb.mat(5, 220, 0, 0).color(0.84, 0.14, 0.12, 1);
    addUpQuad(mb, rightEdge[0], leftEdge[0], leftIn[0], rightIn[0], 0);
    mb.mat(5, 220, 0, 0).color(0.94, 0.78, 0.12, 1);
    addUpQuad(mb, rightIn[K], leftIn[K], leftEdge[K], rightEdge[K], 0);

    for (const frac of [0.56, 0.68]) {
      const k = Math.min(eN - 2, Math.max(1, Math.round(eN * frac)));
      const [ex, ez] = ePts2D[k];
      const [enx, enz] = eNorms[k];
      const px = ex + enx * (halfRW + 1.2);
      const pz = ez + enz * (halfRW + 1.2);
      const py = yAt(px, pz);
      const yawP = Math.atan2(ePts2D[k + 1][1] - ePts2D[k - 1][1], ePts2D[k + 1][0] - ePts2D[k - 1][0]) + Math.PI * 0.5;
      addSimpleBox(px, py + 0.04, pz, yawP, 0.25, 1.35, 2.4, [0.94, 0.95, 0.96]);
      addSimpleBox(px, py + 0.48, pz, yawP, 0.28, 0.42, 2.0, [0.88, 0.14, 0.12]);
    }
  }
}
