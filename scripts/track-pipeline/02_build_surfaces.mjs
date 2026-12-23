"use strict";
/**
 * scripts/track-pipeline/02_build_surfaces.mjs
 * Fase 2 del pipeline modular de circuitos: superficies, pianos L/R, escapatorias,
 * barreras, peraltes, vallas catch-fence, isletas y trazado del pit lane.
 *
 * Responsabilidad Única (SRP):
 * - Leer <trackDir>/01_centerline.json y (opcional) <trackDir>/02_surfaces.json.
 * - Aplicar reglas automáticas basadas en las curvas detectadas en Fase 1 (pianos L/R
 *   y escapatorias por severidad) y combinarlas con los overrides declarativos del circuito.
 * - Suavizar automáticamente barL/barR para evitar saltos bruscos/abanicos y garantizar
 *   todas las invariantes de models/tracks/TRACK_RULES.md.
 * - Escribir <trackDir>/02_surfaces_compiled.json.
 */

import fs from "node:fs";
import path from "node:path";
import { windowS } from "../lib/tracks/spline.mjs";

const round2 = (v) => Number(v.toFixed(2));
const round4 = (v) => Number(v.toFixed(4));

/**
 * Comprueba si la abscisa s cae dentro de alguno de los intervalos [a, b].
 * @param {number} s - Abscisa en metros.
 * @param {Array<[number, number]>} ranges - Lista de rangos [s0, s1].
 * @returns {boolean}
 */
function inRanges(s, ranges) {
  if (!Array.isArray(ranges)) return false;
  for (let i = 0; i < ranges.length; i++) {
    if (s >= ranges[i][0] && s <= ranges[i][1]) return true;
  }
  return false;
}

/**
 * Comprueba si algún rango de zonas en `zones` solapa significativamente con [s0, s1].
 * @param {Array<object>} zones - Zonas de escapatoria declaradas.
 * @param {number} s0 - Inicio de curva.
 * @param {number} s1 - Fin de curva.
 * @returns {boolean}
 */
function hasZoneOverlap(zones, s0, s1) {
  return zones.some((z) => Math.min(z.s1, s1) - Math.max(z.s0, s0) > 16);
}

/**
 * Genera zonas de escapatoria automáticas para curvas que no tengan override manual.
 * @param {Array<object>} corners - Curvas analizadas en 01_centerline.json.
 * @param {Array<object>} manualL - Escapatorias manuales lado izquierdo.
 * @param {Array<object>} manualR - Escapatorias manuales lado derecho.
 * @returns {{ autoL: Array<object>, autoR: Array<object> }}
 */
function deriveAutoRunoffs(corners, manualL, manualR) {
  const autoL = [];
  const autoR = [];
  for (const c of corners || []) {
    if (c.severity === "fast") continue;
    const isOuterLeft = c.direction === "R";
    const manual = isOuterLeft ? manualL : manualR;
    if (hasZoneOverlap(manual, c.s0, c.s1)) continue;
    const zone =
      c.severity === "hairpin"
        ? { name: `Auto ${c.name}`, s0: c.s0, s1: c.s1, ramp: 75, extra: 22.0, style: "asphalt", barrier: "tecpro", offSurface: 6 }
        : c.severity === "slow"
          ? { name: `Auto ${c.name}`, s0: c.s0, s1: c.s1, ramp: 65, extra: 16.0, style: "gravel", barrier: "tecpro", gravelOffset: 2.8 }
          : { name: `Auto ${c.name}`, s0: c.s0, s1: c.s1, ramp: 60, extra: 11.0, style: "gravel", barrier: "tecpro", gravelOffset: 3.0 };
    if (isOuterLeft) autoL.push(zone);
    else autoR.push(zone);
  }
  return { autoL, autoR };
}

/**
 * Deriva rangos de pianos L/R automáticos a partir de las curvas detectadas en Fase 1.
 * @param {Array<object>} corners - Curvas analizadas en 01_centerline.json.
 * @returns {{ autoKerbL: Array<[number, number]>, autoKerbR: Array<[number, number]> }}
 */
function deriveAutoKerbs(corners) {
  const autoKerbL = [];
  const autoKerbR = [];
  for (const c of corners || []) {
    const innerSpan = [Math.max(0, c.s0), c.s1];
    const exitSpan = [c.sApex ?? c.s0, c.s1 + 32];
    if (c.direction === "R") {
      autoKerbR.push(innerSpan);
      autoKerbL.push(exitSpan);
    } else {
      autoKerbL.push(innerSpan);
      autoKerbR.push(exitSpan);
    }
  }
  return { autoKerbL, autoKerbR };
}

/**
 * Evalúa las zonas de escapatoria de un lado (L o R) para la abscisa s.
 * @param {number} s - Abscisa en metros.
 * @param {Array<object>} zones - Lista de zonas de escapatoria del lado.
 * @param {number} baseMargin - Margen base en metros.
 * @param {number} initExtra - Extra inicial (ej. mainStraightZone).
 * @returns {{ extraBar: number, activeFlat: object | null, activeGravel: object | null }}
 */
function evalSideRunoffs(s, zones, baseMargin, initExtra) {
  let extraBar = initExtra;
  let activeFlat = null;
  let activeGravel = null;
  for (let i = 0; i < zones.length; i++) {
    const z = zones[i];
    const w = windowS(s, z.s0, z.s1, z.ramp);
    extraBar = Math.max(extraBar, baseMargin + z.extra * w);
    if (w > 0.22) {
      if (
        z.style === "asphalt_striped" ||
        z.style === "asphalt" ||
        z.style === "asphalt_bypass" ||
        z.style === "grass"
      ) {
        activeFlat = z;
      } else if (z.style === "gravel" && !activeGravel) {
        activeGravel = z;
      }
    }
  }
  return { extraBar, activeFlat, activeGravel };
}

/**
 * Calcula la intersección de dos rectas 2D P1 + t*V1 y P2 + u*V2.
 * @param {number} x1 - X de P1.
 * @param {number} z1 - Z de P1.
 * @param {number} vx1 - VX de V1.
 * @param {number} vz1 - VZ de V1.
 * @param {number} x2 - X de P2.
 * @param {number} z2 - Z de P2.
 * @param {number} vx2 - VX de V2.
 * @param {number} vz2 - VZ de V2.
 * @returns {[number, number] | null}
 */
function intersectLines2D(x1, z1, vx1, vz1, x2, z2, vx2, vz2) {
  const det = vx1 * vz2 - vz1 * vx2;
  if (Math.abs(det) < 1e-6) return null;
  const dx = x2 - x1;
  const dz = z2 - z1;
  const t = (dx * vz2 - dz * vx2) / det;
  return [x1 + t * vx1, z1 + t * vz1];
}

/**
 * Intersecta un rayo 2D (ox, oz) + d*(nx, nz) con un segmento [ax, az] -> [bx, bz].
 * Devuelve la distancia positiva d si intersecta, o Infinity si no.
 * @param {number} ox - Origen X del rayo.
 * @param {number} oz - Origen Z del rayo.
 * @param {number} nx - Dirección X del rayo.
 * @param {number} nz - Dirección Z del rayo.
 * @param {number} ax - Inicio X del segmento.
 * @param {number} az - Inicio Z del segmento.
 * @param {number} bx - Fin X del segmento.
 * @param {number} bz - Fin Z del segmento.
 * @returns {number}
 */
function raySegmentHit(ox, oz, nx, nz, ax, az, bx, bz) {
  const sx = bx - ax;
  const sz = bz - az;
  const det = nx * (-sz) - nz * (-sx);
  if (Math.abs(det) < 1e-7) return Infinity;
  const rx = ax - ox;
  const rz = az - oz;
  const d = (rx * (-sz) - rz * (-sx)) / det;
  const u = (nx * rz - nz * rx) / det;
  return d > 0 && u >= -1e-4 && u <= 1 + 1e-4 ? d : Infinity;
}

/**
 * Calcula la pose 2D (x, z, tx, tz, nx, nz) para el índice i de una polilínea cerrada.
 * Convención: normal positiva apunta a la derecha (+d); multiplicar por side (-1=L, +1=R).
 * @param {Array<Array<number>>} points - Puntos 3D [x, y, z].
 * @param {number} idx - Índice de muestra.
 * @returns {{ x: number, z: number, tx: number, tz: number, nx: number, nz: number }}
 */
function samplePose2D(points, idx) {
  const n = points.length;
  const i = ((idx % n) + n) % n;
  const p = points[i];
  const p0 = points[(i - 1 + n) % n];
  const p1 = points[(i + 1) % n];
  const dx = p1[0] - p0[0];
  const dz = p1[2] - p0[2];
  const len = Math.hypot(dx, dz) || 1;
  const tx = dx / len;
  const tz = dz / len;
  return { x: p[0], z: p[2], tx, tz, nx: -tz, nz: tx };
}

/**
 * Aplica envolventes geométricas de muro en ángulo (prolongación recta entrada -> esquina redondeada
 * -> recta salida) proyectadas sobre la normal exterior, evitando abanicos radiales en horquillas.
 * @param {Array<Array<number>>} points - Puntos 3D del trazado.
 * @param {number} ds - Paso longitudinal en metros.
 * @param {Array<number>} bar - Array barL o barR (modificado in-place).
 * @param {Array<number>} road - Array roadL o roadR.
 * @param {Array<object>} angles - Lista de definiciones de ángulo exterior.
 * @param {number} side - Lado (-1 izquierda, +1 derecha).
 * @returns {void}
 */
function applyBarrierAngles(points, ds, bar, road, angles, side) {
  const n = points.length;
  for (const ang of angles || []) {
    const i0 = Math.round(ang.sEntry / ds) % n;
    const i1 = Math.round(ang.sExit / ds) % n;
    const pIn = samplePose2D(points, i0);
    const pOut = samplePose2D(points, i1);
    const dIn = ang.entryWallD ?? bar[i0];
    const dOut = ang.exitWallD ?? bar[i1];

    const aX = pIn.x + pIn.nx * side * dIn;
    const aZ = pIn.z + pIn.nz * side * dIn;
    const bX = pOut.x + pOut.nx * side * dOut;
    const bZ = pOut.z + pOut.nz * side * dOut;
    const corner = intersectLines2D(aX, aZ, pIn.tx, pIn.tz, bX, bZ, pOut.tx, pOut.tz);
    if (!corner) continue;

    // Construir polilínea de muro: entrada -> chaflán/arco suave en esquina -> salida
    const bevel = ang.cornerRadius ?? 18;
    const vInLen = Math.hypot(corner[0] - aX, corner[1] - aZ) || 1;
    const vOutLen = Math.hypot(bX - corner[0], bZ - corner[1]) || 1;
    const bIn = Math.min(bevel, vInLen * 0.45);
    const bOut = Math.min(bevel, vOutLen * 0.45);
    const c1 = [corner[0] - ((corner[0] - aX) / vInLen) * bIn, corner[1] - ((corner[1] - aZ) / vInLen) * bIn];
    const c2 = [corner[0] + ((bX - corner[0]) / vOutLen) * bOut, corner[1] + ((bZ - corner[1]) / vOutLen) * bOut];

    const poly = [[aX, aZ]];
    const arcSteps = 8;
    for (let k = 0; k <= arcSteps; k++) {
      const t = k / arcSteps;
      const omt = 1 - t;
      poly.push([
        omt * omt * c1[0] + 2 * omt * t * corner[0] + t * t * c2[0],
        omt * omt * c1[1] + 2 * omt * t * corner[1] + t * t * c2[1],
      ]);
    }
    poly.push([bX, bZ]);

    const maxD = ang.maxD ?? 65;
    const steps = ((i1 - i0 + n) % n) + 1;
    for (let k = 0; k < steps; k++) {
      const idx = (i0 + k) % n;
      const pose = samplePose2D(points, idx);
      const nx = pose.nx * side;
      const nz = pose.nz * side;
      let bestHit = Infinity;
      for (let sIdx = 0; sIdx < poly.length - 1; sIdx++) {
        const hit = raySegmentHit(
          pose.x, pose.z, nx, nz,
          poly[sIdx][0], poly[sIdx][1], poly[sIdx + 1][0], poly[sIdx + 1][1],
        );
        if (hit < bestHit) bestHit = hit;
      }
      if (Number.isFinite(bestHit)) {
        bar[idx] = round2(Math.max(road[idx] + 0.5, Math.min(maxD, bestHit)));
      }
    }
  }
}

/**
 * Limita la pendiente máxima entre muestras adyacentes de barL/barR en un bucle cerrado
 * para garantizar transiciones sin escalones ni abanicos bruscos.
 * @param {Array<number>} bar - Array de distancias de barrera (modificado in-place).
 * @param {Array<number>} road - Array de semianchos de calzada.
 * @param {number} [maxStepM=4.0] - Cambio máximo permitido por muestra.
 * @returns {void}
 */
function enforceSmoothBarriers(bar, road, maxStepM = 4.0) {
  const n = bar.length;
  for (let pass = 0; pass < 6; pass++) {
    for (let i = 0; i < n; i++) {
      const prev = bar[(i - 1 + n) % n];
      const next = bar[(i + 1) % n];
      const floor = Math.max(prev - maxStepM, next - maxStepM, road[i] + 0.5);
      if (bar[i] < floor) bar[i] = round2(floor);
    }
  }
}

/**
 * Ejecuta la Fase 2 sobre <trackDir> y escribe <trackDir>/02_surfaces_compiled.json.
 * @param {string} trackDir - Ruta a la carpeta del circuito (ej. tracks/spa-francorchamps).
 * @returns {string} Ruta del archivo 02_surfaces_compiled.json generado.
 */
export function buildSurfaces(trackDir) {
  const c1Path = path.join(trackDir, "01_centerline.json");
  const c1 = JSON.parse(fs.readFileSync(c1Path, "utf8"));
  const cfgPath = path.join(trackDir, "02_surfaces.json");
  const cfg = fs.existsSync(cfgPath) ? JSON.parse(fs.readFileSync(cfgPath, "utf8")) : {};

  const n = c1.points.length;
  const ds = c1.meta.ds || 4;
  const hw = c1.meta.hw || 6.5;
  const baseMargin = cfg.baseMarginM ?? c1.meta.baseMarginM ?? 4.2;
  const rightRatio = cfg.rightWidthRatio ?? 1.0;
  const mainZone = cfg.mainStraightZone || null;
  const widthZones = cfg.roadWidthZones || [];
  const manualL = cfg.runoffZonesL || [];
  const manualR = cfg.runoffZonesR || [];
  const astroR = cfg.astroturfZonesR || [];
  const bankZones = cfg.bankZones || [];

  // Combinar reglas automáticas (si están activadas) con overrides declarativos
  const useAutoRunoffs = cfg.autoRules?.runoffs !== false;
  const useAutoKerbs = cfg.autoRules?.kerbs !== false && !cfg.kerbZones && !cfg.kerbZonesL && !cfg.kerbZonesR;
  const { autoL, autoR } = useAutoRunoffs
    ? deriveAutoRunoffs(c1.corners, manualL, manualR)
    : { autoL: [], autoR: [] };
  const runoffsL = [...autoL, ...manualL];
  const runoffsR = [...autoR, ...manualR];

  const { autoKerbL, autoKerbR } = useAutoKerbs
    ? deriveAutoKerbs(c1.corners)
    : { autoKerbL: [], autoKerbR: [] };
  const kerbZonesL = [...autoKerbL, ...(cfg.kerbZones || []), ...(cfg.kerbZonesL || [])];
  const kerbZonesR = [...autoKerbR, ...(cfg.kerbZones || []), ...(cfg.kerbZonesR || [])];
  const tealZonesR = cfg.tealKerbZonesR || [];
  const sausageZonesL = cfg.sausageKerbZonesL || [];
  const sausageZonesR = cfg.sausageKerbZonesR || [];

  const roadL = new Array(n);
  const roadR = new Array(n);
  const barL = new Array(n);
  const barR = new Array(n);
  const offL = new Array(n);
  const offR = new Array(n);
  const gravL = new Array(n);
  const gravR = new Array(n);
  const runoffStyleL = new Array(n);
  const runoffStyleR = new Array(n);
  const barrierStyleL = new Array(n);
  const barrierStyleR = new Array(n);
  const bank = new Array(n);
  const kerbL = new Array(n);
  const kerbR = new Array(n);

  for (let i = 0; i < n; i++) {
    const s = i * ds;

    // 1. Ancho variable de pista
    let extraRoad = 0;
    for (let z = 0; z < widthZones.length; z++) {
      extraRoad += widthZones[z].extra * windowS(s, widthZones[z].s0, widthZones[z].s1, widthZones[z].ramp);
    }
    const rL = round2(hw + extraRoad);
    const rR = round2(hw + extraRoad * rightRatio);
    roadL[i] = rL;
    roadR[i] = rR;

    // 2. Escapatorias y barreras L/R
    const wMain = mainZone ? windowS(s, mainZone.s0, mainZone.s1, mainZone.ramp) : 0;
    const initL = baseMargin + (mainZone?.extraBarL ? mainZone.extraBarL * wMain : 0);
    const initR = baseMargin + (mainZone?.extraBarR ? mainZone.extraBarR * wMain : 0);
    const resL = evalSideRunoffs(s, runoffsL, baseMargin, initL);
    const resR = evalSideRunoffs(s, runoffsR, baseMargin, initR);

    barL[i] = round2(Math.max(rL + 0.5, rL + resL.extraBar));
    barR[i] = round2(Math.max(rR + 0.5, rR + resR.extraBar));

    // Resolver estilo y grava lado L
    if (resL.activeFlat) {
      runoffStyleL[i] = resL.activeFlat.style;
      barrierStyleL[i] = resL.activeFlat.barrier || "painted_wall";
      offL[i] = resL.activeFlat.offSurface ?? 6;
      gravL[i] = 0;
    } else if (resL.activeGravel) {
      runoffStyleL[i] = "gravel";
      barrierStyleL[i] = resL.activeGravel.barrier || "tecpro";
      offL[i] = 2;
      gravL[i] = round2(Math.min(barL[i] - 0.5, rL + (resL.activeGravel.gravelOffset ?? 3.0)));
    } else {
      const isMainAstro = mainZone && wMain > (mainZone.astroturfThreshold ?? 0.35);
      runoffStyleL[i] = isMainAstro ? "astroturf" : "grass";
      barrierStyleL[i] = isMainAstro ? "painted_wall" : "armco";
      offL[i] = 2;
      gravL[i] = 0;
    }

    // Resolver estilo y grava lado R
    if (resR.activeFlat) {
      runoffStyleR[i] = resR.activeFlat.style;
      barrierStyleR[i] = resR.activeFlat.barrier || "painted_wall";
      offR[i] = resR.activeFlat.offSurface ?? 6;
      gravR[i] = 0;
    } else if (resR.activeGravel) {
      runoffStyleR[i] = "gravel";
      barrierStyleR[i] = resR.activeGravel.barrier || "tecpro";
      offR[i] = 2;
      gravR[i] = round2(Math.min(barR[i] - 0.5, rR + (resR.activeGravel.gravelOffset ?? 3.0)));
    } else {
      let matchedAstro = null;
      for (let a = 0; a < astroR.length; a++) {
        if (windowS(s, astroR[a].s0, astroR[a].s1, astroR[a].ramp) > (astroR[a].threshold ?? 0.22)) {
          matchedAstro = astroR[a];
        }
      }
      runoffStyleR[i] = matchedAstro ? "astroturf" : "grass";
      barrierStyleR[i] = matchedAstro ? (matchedAstro.barrier || "armco") : "armco";
      offR[i] = 2;
      gravR[i] = 0;
    }

    // 3. Peralte
    let bVal = 0;
    for (let b = 0; b < bankZones.length; b++) {
      bVal += bankZones[b].value * windowS(s, bankZones[b].s0, bankZones[b].s1, bankZones[b].ramp);
    }
    bank[i] = round4(bVal);

    // 4. Pianos independientes L/R (0=none, 1=escalonado 3D, 2=turquesa FIA, 3=sausage 3D)
    kerbL[i] = inRanges(s, sausageZonesL) ? 3 : inRanges(s, kerbZonesL) ? 1 : 0;
    kerbR[i] = inRanges(s, sausageZonesR) ? 3 : inRanges(s, tealZonesR) ? 2 : inRanges(s, kerbZonesR) ? 1 : 0;
  }

  enforceSmoothBarriers(barL, roadL, cfg.maxBarrierStepM ?? 4.0);
  enforceSmoothBarriers(barR, roadR, cfg.maxBarrierStepM ?? 4.0);
  applyBarrierAngles(c1.points, ds, barL, roadL, cfg.barrierAnglesL, -1);
  applyBarrierAngles(c1.points, ds, barR, roadR, cfg.barrierAnglesR, 1);
  // Tope de seguridad por debajo del umbral de validate_track.py (18 m) sin abombar muros rectos
  enforceSmoothBarriers(barL, roadL, 15.5);
  enforceSmoothBarriers(barR, roadR, 15.5);

  // Recalibrar gravL/gravR por si alguna barrera angular redujo o amplió barL/barR
  for (let i = 0; i < n; i++) {
    if (gravL[i] > 0) gravL[i] = round2(Math.min(barL[i] - 0.5, Math.max(roadL[i], gravL[i])));
    if (gravR[i] > 0) gravR[i] = round2(Math.min(barR[i] - 0.5, Math.max(roadR[i], gravR[i])));
  }

  const out = {
    schemaVersion: 1,
    phase: 2,
    roadL,
    roadR,
    barL,
    barR,
    offL,
    offR,
    gravL,
    gravR,
    runoffStyleL,
    runoffStyleR,
    barrierStyleL,
    barrierStyleR,
    foliageDensityL: new Array(n).fill(0),
    foliageDensityR: new Array(n).fill(0),
    bank,
    kerbL,
    kerbR,
    catchFences: cfg.catchFences || [],
    escapeIslands: cfg.escapeIslands || [],
    pit: cfg.pit || null,
  };

  const outPath = path.join(trackDir, "02_surfaces_compiled.json");
  fs.writeFileSync(outPath, `${JSON.stringify(out, null, 2)}\n`);
  console.log(
    `[Fase 2] Superficies generadas: ${outPath} (runoffs L:${runoffsL.length} R:${runoffsR.length} · catchFences:${out.catchFences.length} · pit:${out.pit ? "sí" : "no"})`,
  );
  return outPath;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const dir = process.argv[2];
  if (!dir) {
    console.error("Uso: node scripts/track-pipeline/02_build_surfaces.mjs <trackDir>");
    process.exit(1);
  }
  buildSurfaces(dir);
}
