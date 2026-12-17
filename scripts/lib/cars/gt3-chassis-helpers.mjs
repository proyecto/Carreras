/**
 * scripts/lib/cars/gt3-chassis-helpers.mjs
 * Utilidades matemáticas y de curvas de perfil compartidas por los generadores de coches GT3.
 */

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function smoothstep(t) {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
}

/**
 * Evalúa una curva por tramos `[[x0, y0], [x1, y1], ...]` con interpolación lineal o suave.
 */
export function evalCurve(curve, x, smooth = false) {
  if (!curve || !curve.length) return 0;
  if (x <= curve[0][0]) return curve[0][1];
  const last = curve.length - 1;
  if (x >= curve[last][0]) return curve[last][1];
  for (let i = 0; i < last; i++) {
    const x0 = curve[i][0], x1 = curve[i + 1][0];
    if (x >= x0 && x <= x1) {
      const t = (x - x0) / Math.max(1e-6, x1 - x0);
      return lerp(curve[i][1], curve[i + 1][1], smooth ? smoothstep(t) : t);
    }
  }
  return curve[last][1];
}

/**
 * Crea un evaluador cacheado para una curva de perfil.
 */
export function makeCurveEvaluator(curve, smooth = false) {
  return (x) => evalCurve(curve, x, smooth);
}
