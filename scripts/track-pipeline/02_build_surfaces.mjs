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
