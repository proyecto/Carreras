"use strict";
/**
 * scripts/track-pipeline/lib/ai-line-builder.mjs
 * Generador genérico de línea ideal de carrera (aiLine) para la IA en Fase 2.
 *
 * Responsabilidad Única (SRP):
 * - Calcular una trazada óptima exterior-ápice-exterior suavizada y periódica
 *   a partir de la curvatura 2D del centerline y los anchos reales roadL/roadR.
 * - Garantizar márgenes de seguridad respecto a los bordes de la calzada para
 *   evitar cortes o salidas de pista de los rivales.
 */

/**
 * Calcula una línea ideal de carrera (desplazamiento lateral d en metros por muestra).
 * @param {Array<[number, number, number]>} points - Puntos 3D del centerline.
 * @param {number} ds - Paso longitudinal en metros.
 * @param {number[]} roadL - Semiancho izquierdo por muestra.
 * @param {number[]} roadR - Semiancho derecho por muestra.
 * @returns {number[]} Array de longitud N con el desplazamiento lateral óptimo d (m).
 */
export function computeOptimalAiLine(points, ds, roadL, roadR) {
  const n = Array.isArray(points) ? points.length : 0;
  if (n < 12) return new Array(n).fill(0);

  // 1. Curvatura con signo por muestra (positivo = giro a derecha -> ápice en +d)
  const kappa = new Float64Array(n);
  const step = Math.max(1, Math.round(12 / Math.max(1, ds)));
  for (let i = 0; i < n; i++) {
    const a = points[(i - step + n) % n];
    const b = points[i];
    const c = points[(i + step) % n];
    const v1x = b[0] - a[0], v1z = b[2] - a[2];
    const v2x = c[0] - b[0], v2z = c[2] - b[2];
    const l1 = Math.hypot(v1x, v1z) || 1;
    const l2 = Math.hypot(v2x, v2z) || 1;
    const cross = (v1x * v2z - v1z * v2x) / (l1 * l2);
    kappa[i] = cross / Math.max(2, step * ds);
  }

  // 2. Desplazamiento objetivo: en curva ir al ápice interior; en aproximación/salida abrir al exterior
  const target = new Float64Array(n);
  const lookAhead = Math.max(4, Math.round(44 / Math.max(1, ds)));
  const lookBack = Math.max(3, Math.round(32 / Math.max(1, ds)));
  for (let i = 0; i < n; i++) {
    const kNow = kappa[i];
    const kNext = kappa[(i + lookAhead) % n];
    const kPrev = kappa[(i - lookBack + n) % n];
    const maxL = Math.max(1.2, (roadL[i] || 6) - 1.65);
    const maxR = Math.max(1.2, (roadR[i] || 6) - 1.65);

    // En curva activa (|kNow| alto) ceñirse al ápice interior; si viene curva fuerte, abrirse antes
    let desired = 0;
    if (Math.abs(kNow) > 0.0028) {
      const w = Math.min(1, (Math.abs(kNow) - 0.0028) / 0.012);
      desired = (kNow > 0 ? maxR : -maxL) * (0.45 + 0.50 * w);
    } else if (Math.abs(kNext) > 0.0045) {
      const w = Math.min(1, (Math.abs(kNext) - 0.0045) / 0.014);
      desired = (kNext > 0 ? -maxL : maxR) * (0.35 + 0.45 * w);
    } else if (Math.abs(kPrev) > 0.0045) {
      const w = Math.min(1, (Math.abs(kPrev) - 0.0045) / 0.014);
      desired = (kPrev > 0 ? -maxL : maxR) * (0.25 + 0.35 * w);
    }
    target[i] = Math.max(-maxL, Math.min(maxR, desired));
  }

  // 3. Suavizado circular multi-pasada para transiciones fluidas sin bandazos
  let cur = Float64Array.from(target);
  let nxt = new Float64Array(n);
  for (let pass = 0; pass < 14; pass++) {
    for (let i = 0; i < n; i++) {
      const v = 0.25 * cur[(i - 1 + n) % n] + 0.5 * cur[i] + 0.25 * cur[(i + 1) % n];
      const maxL = Math.max(1.0, (roadL[i] || 6) - 1.55);
      const maxR = Math.max(1.0, (roadR[i] || 6) - 1.55);
      nxt[i] = Math.max(-maxL, Math.min(maxR, v));
    }
    const tmp = cur;
    cur = nxt;
    nxt = tmp;
  }

  const out = new Array(n);
  for (let i = 0; i < n; i++) out[i] = Number(cur[i].toFixed(2));
  return out;
}
