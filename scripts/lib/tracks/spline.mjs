"use strict";
/*
 * scripts/lib/tracks/spline.mjs
 * Utilidades matemáticas reutilizables para generar trazados cerrados 3D:
 *   - Spline Catmull-Rom cerrada y remuestreo uniforme por longitud de arco
 *   - Perfil altimétrico periódico suavizado por filtro gaussiano
 *   - Ventanas suaves smoothstep / windowS para perfiles por tramo
 */

export function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 *
      (2 * p1[0] +
        (-p0[0] + p2[0]) * t +
        (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
        (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 *
      (2 * p1[1] +
        (-p0[1] + p2[1]) * t +
        (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
        (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

export function closedSpline(controlPoints, stepsPerSegment = 40) {
  const raw = [];
  const n = controlPoints.length;
  for (let i = 0; i < n; i++) {
    const p0 = controlPoints[(i - 1 + n) % n];
    const p1 = controlPoints[i];
    const p2 = controlPoints[(i + 1) % n];
    const p3 = controlPoints[(i + 2) % n];
    for (let j = 0; j < stepsPerSegment; j++) {
      raw.push(catmullRom(p0, p1, p2, p3, j / stepsPerSegment));
    }
  }
  return raw;
}

export function resampleClosed(points, sampleCount) {
  const cumulative = [0];
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    cumulative.push(cumulative[i] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const length = cumulative[cumulative.length - 1];
  const result = [];
  for (let i = 0; i < sampleCount; i++) {
    const target = (i / sampleCount) * length;
    let lo = 0;
    let hi = cumulative.length - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (cumulative[mid] <= target) lo = mid;
      else hi = mid;
    }
    const segment = lo;
    const span = cumulative[segment + 1] - cumulative[segment];
    const t = span > 0 ? (target - cumulative[segment]) / span : 0;
    const a = points[segment % points.length];
    const b = points[(segment + 1) % points.length];
    result.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  }
  return { result, length };
}

export function smoothstep(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

export function windowS(s, s0, s1, ramp = 75) {
  if (s0 <= s1) {
    return smoothstep(s0 - ramp, s0, s) * (1 - smoothstep(s1, s1 + ramp, s));
  }
  return Math.max(
    smoothstep(s0 - ramp, s0, s),
    1 - smoothstep(s1, s1 + ramp, s),
  );
}

export function buildSmoothElevation(
  elevKnots,
  N,
  ds,
  blurRadius = 18,
  blurSigma = 6.0,
) {
  const rawElev = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const s = i * ds;
    let k = 0;
    while (k < elevKnots.length - 2 && elevKnots[k + 1][0] < s) k++;
    const [s0, y0] = elevKnots[k];
    const [s1, y1] = elevKnots[k + 1];
    const t = Math.max(0, Math.min(1, (s - s0) / Math.max(1e-6, s1 - s0)));
    const mu = 0.5 - 0.5 * Math.cos(Math.PI * t);
    rawElev[i] = y0 + (y1 - y0) * mu;
  }
  const smoothElev = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    let sum = 0;
    let wSum = 0;
    for (let o = -blurRadius; o <= blurRadius; o++) {
      const w = Math.exp(-0.5 * (o / blurSigma) * (o / blurSigma));
      sum += rawElev[(i + o + N) % N] * w;
      wSum += w;
    }
    smoothElev[i] = sum / wSum;
  }
  return smoothElev;
}
