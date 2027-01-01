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
import {
  applyBarrierAngles,
  clampBarriersAgainstTrack,
  clampPitEntryBarriers,
  enforceSmoothBarriers,
} from "./lib/barrier-geometry.mjs";
import { computeOptimalAiLine } from "./lib/ai-line-builder.mjs";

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
 * Calcula waypoints [x, z] para una escapatoria recta de chicane de alta velocidad.
 * @param {Array<[number, number, number]>} points - Muestras 3D del centerline.
 * @param {number} ds - Paso en metros.
 * @param {number} sEntry - Inicio de bifurcación (m).
 * @param {number} sExit - Fin de reincorporación (m).
 * @param {number} side - Lado exterior de la primera curva (-1 izq, +1 der).
 * @param {number} hw - Semi-ancho base de la pista.
 * @returns {Array<[number, number]>}
 */
function buildChicaneEscapeWaypoints(points, ds, sEntry, sExit, side, hw) {
  const n = points.length;
  const sampleAt = (s) => {
    const idx = ((Math.round(s / ds) % n) + n) % n;
    const p0 = points[idx];
    const p1 = points[(idx + 1) % n];
    const dx = p1[0] - p0[0], dz = p1[2] - p0[2];
    const len = Math.hypot(dx, dz) || 1;
    const tx = dx / len, tz = dz / len;
    const nx = -tz * side, nz = tx * side;
    return { x: p0[0], z: p0[2], tx, tz, nx, nz };
  };
  const a = sampleAt(sEntry);
  const b = sampleAt(sExit);
  const d0 = hw + 2.6;
  const wp0 = [round2(a.x + a.nx * d0), round2(a.z + a.nz * d0)];
  const wp4 = [round2(b.x + b.nx * d0), round2(b.z + b.nz * d0)];
  const cdx = wp4[0] - wp0[0];
  const cdz = wp4[1] - wp0[1];
  const chord = Math.hypot(cdx, cdz) || 1;
  const ctx = cdx / chord;
  const ctz = cdz / chord;
  const cnx = -ctz * side;
  const cnz = ctx * side;
  // Continuación recta desde la frenada de entrada + arco exterior suave paralelo a la cuerda
  const wp1 = [
    round2(wp0[0] + a.tx * (chord * 0.24)),
    round2(wp0[1] + a.tz * (chord * 0.24)),
  ];
  const midStraightX = wp0[0] + a.tx * (chord * 0.50);
  const midStraightZ = wp0[1] + a.tz * (chord * 0.50);
  const midChordX = wp0[0] + cdx * 0.50 + cnx * Math.min(30.0, chord * 0.13);
  const midChordZ = wp0[1] + cdz * 0.50 + cnz * Math.min(30.0, chord * 0.13);
  const wp2 = [
    round2((midStraightX + midChordX) * 0.5),
    round2((midStraightZ + midChordZ) * 0.5),
  ];
  const wp3 = [
    round2(wp0[0] + cdx * 0.77 + cnx * Math.min(24.0, chord * 0.105)),
    round2(wp0[1] + cdz * 0.77 + cnz * Math.min(24.0, chord * 0.105)),
  ];
  return [wp0, wp1, wp2, wp3, wp4];
}

/**
 * Genera zonas de escapatoria automáticas (y vías de bypass en chicanes rápidas) para curvas sin override manual.
 * @param {Array<object>} corners - Curvas analizadas en 01_centerline.json.
 * @param {Array<object>} manualL - Escapatorias manuales lado izquierdo.
 * @param {Array<object>} manualR - Escapatorias manuales lado derecho.
 * @param {number} hw - Semi-ancho base de la pista.
 * @param {number} baseMargin - Margen base de barrera.
 * @param {Array<[number, number, number]>} points - Puntos del centerline.
 * @param {number} ds - Paso de muestreo.
 * @returns {{ autoL: Array<object>, autoR: Array<object>, autoAnglesL: Array<object>, autoAnglesR: Array<object>, autoEscapeIslands: Array<object> }}
 */
function deriveAutoRunoffs(corners, manualL, manualR, hw, baseMargin, points, ds, pit = null) {
  const autoL = [];
  const autoR = [];
  const autoAnglesL = [];
  const autoAnglesR = [];
  const autoEscapeIslands = [];
  const baseWallD = Number((hw + baseMargin).toFixed(2));
  const totalL = Array.isArray(points) && points.length > 0 ? points.length * (ds || 4) : 7000;
  const overlapsPit = (side, s0, s1) => {
    if (!pit || pit.side !== side || !Number.isFinite(pit.entryS) || !Number.isFinite(pit.exitS)) return false;
    const pSpan = (((pit.exitS - pit.entryS) % totalL) + totalL) % totalL;
    for (const sTest of [s0, (s0 + s1) * 0.5, s1]) {
      const off = (((sTest - pit.entryS) % totalL) + totalL) % totalL;
      if (off <= pSpan + 30 || off >= totalL - 30) return true;
    }
    return false;
  };
  const list = corners || [];
  for (let idx = 0; idx < list.length; idx++) {
    const c = list[idx];
    if (c.severity === "fast") continue;
    const isOuterLeft = c.direction === "R";
    const outerSide = isOuterLeft ? -1 : 1;
    const manual = isOuterLeft ? manualL : manualR;
    if (hasZoneOverlap(manual, c.s0, c.s1) || overlapsPit(outerSide, c.s0, c.s1)) continue;
    const prev = idx > 0 ? list[idx - 1] : null;
    const next = idx + 1 < list.length ? list[idx + 1] : null;
    const approachStraight = prev ? c.s0 - prev.s1 : c.s0;
    const isFastChicaneEntry =
      c.severity === "slow" &&
      approachStraight >= 450 &&
      next &&
      next.direction !== c.direction &&
      next.s0 - c.s1 < 50;
    const inChicane =
      (prev && prev.direction !== c.direction && c.s0 - prev.s1 < 45) ||
      (next && next.direction !== c.direction && next.s0 - c.s1 < 45);
    const targetZones = isOuterLeft ? autoL : autoR;
    if (isFastChicaneEntry && Array.isArray(points) && points.length > 10) {
      const side = isOuterLeft ? -1 : 1;
      const sEntry = Math.max(0, c.s0 - 45);
      const sExit = next.s1 + 40;
      targetZones.push({
        name: `Auto Chicane Bypass ${c.name}`,
        s0: sEntry,
        s1: sExit,
        ramp: 20,
        extra: 4.0,
        style: "asphalt_bypass",
        barrier: "none",
        offSurface: 6,
      });
      autoEscapeIslands.push({
        name: `Auto Escape ${c.name}-${next.name}`,
        side,
        sEntry,
        sExit,
        roadWidth: 11.0,
        escapeWaypoints: buildChicaneEscapeWaypoints(points, ds, sEntry, sExit, side, hw),
      });
    } else if (inChicane) {
      targetZones.push({ name: `Auto Chicane ${c.name}`, s0: c.s0 - 15, s1: c.s1 + 20, ramp: 45, extra: 12.0, style: "asphalt_striped", barrier: "tecpro", offSurface: 6 });
    } else if (c.severity === "hairpin") {
      const sApex = c.sApex ?? Math.round((c.s0 + c.s1) * 0.5);
      targetZones.push(
        { name: `Auto ${c.name} Asfalto`, s0: Math.max(0, c.s0 - 16), s1: sApex + 12, ramp: 20, extra: 14.0, style: "asphalt", barrier: "tecpro", offSurface: 6 },
        { name: `Auto ${c.name} Grava`, s0: sApex + 16, s1: c.s1 + 140, ramp: 35, extra: 26.0, style: "gravel", barrier: "tecpro", gravelOffset: 1.4 },
      );
      const ang = {
        name: `Auto ${c.name} Ángulo`,
        sEntry: Math.max(0, c.s0 - 65),
        sExit: c.s1 + 95,
        entryWallD: baseWallD,
        exitWallD: Number((hw + baseMargin + 26.0).toFixed(2)),
        cornerRadius: 20,
        maxD: 54,
      };
      if (isOuterLeft) autoAnglesL.push(ang);
      else autoAnglesR.push(ang);
    } else if (c.severity === "slow") {
      const isTight = (c.minRadiusM ?? 60) < 55;
      targetZones.push(
        isTight
          ? { name: `Auto ${c.name}`, s0: c.s0, s1: c.s1, ramp: 55, extra: 14.0, style: "gravel", barrier: "tecpro", gravelOffset: 2.8 }
          : { name: `Auto ${c.name}`, s0: c.s0, s1: c.s1, ramp: 55, extra: 11.0, style: "asphalt", barrier: "tecpro", offSurface: 6 },
      );
    } else {
      targetZones.push({ name: `Auto ${c.name}`, s0: c.s0, s1: c.s1, ramp: 50, extra: 7.0, style: "asphalt", barrier: "armco", offSurface: 6 });
    }
  }
  return { autoL, autoR, autoAnglesL, autoAnglesR, autoEscapeIslands };
}

/**
 * Deriva rangos de pianos L/R automáticos a partir de las curvas detectadas en Fase 1.
 * @param {Array<object>} corners - Curvas analizadas en 01_centerline.json.
 * @returns {{ autoKerbL: Array<[number, number]>, autoKerbR: Array<[number, number]> }}
 */
function deriveAutoKerbs(corners) {
  const autoKerbL = [], autoKerbR = [], autoSausageL = [], autoSausageR = [];
  const list = corners || [];
  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    const prev = i > 0 ? list[i - 1] : null;
    const next = i + 1 < list.length ? list[i + 1] : null;
    const isChicanePair = next && next.direction !== c.direction && next.s0 - c.s1 < 45;
    const inChicane = isChicanePair || (prev && prev.direction !== c.direction && c.s0 - prev.s1 < 45);
    const innerSpan = [Math.max(0, c.s0 - 12), c.s1 + 10];
    const exitSpan = isChicanePair ? null : [c.sApex ?? c.s0, c.s1 + 36];
    const isTightApex = inChicane && (c.minRadiusM ?? 60) < 48;
    if (c.direction === "R") {
      (isTightApex ? autoSausageR : autoKerbR).push(innerSpan);
      if (exitSpan) autoKerbL.push(exitSpan);
    } else {
      (isTightApex ? autoSausageL : autoKerbL).push(innerSpan);
      if (exitSpan) autoKerbR.push(exitSpan);
    }
  }
  return { autoKerbL, autoKerbR, autoSausageL, autoSausageR };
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
 * Ejecuta la Fase 2 sobre <trackDir> y escribe <trackDir>/02_surfaces_compiled.json.
 * @param {string} trackDir - Ruta a la carpeta del circuito (ej. tracks/<circuito>).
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

  // Combinar grava y escapatorias reales (OSM + Satélite Esri) + reglas automáticas + overrides declarativos
  const osmGravelPath = path.join(trackDir, "source", "osm_gravel_zones.json");
  const osmGravel = fs.existsSync(osmGravelPath) ? JSON.parse(fs.readFileSync(osmGravelPath, "utf8")) : { runoffZonesL: [], runoffZonesR: [] };
  const osmEscapesPath = path.join(trackDir, "source", "osm_escapes.json");
  const osmEscapes = fs.existsSync(osmEscapesPath) ? JSON.parse(fs.readFileSync(osmEscapesPath, "utf8")) : { escapeIslands: [], runoffZonesL: [], runoffZonesR: [] };
  const extractedEscapes = Array.isArray(osmEscapes.escapeIslands) ? osmEscapes.escapeIslands : [];
  const extractedBypassL = extractedEscapes
    .filter((e) => e && e.side < 0)
    .map((e) => ({ name: `Bypass ${e.name}`, s0: e.sEntry, s1: e.sExit, ramp: 20, extra: 4.0, style: "asphalt_bypass", barrier: "none", offSurface: 6 }));
  const extractedBypassR = extractedEscapes
    .filter((e) => e && e.side > 0)
    .map((e) => ({ name: `Bypass ${e.name}`, s0: e.sEntry, s1: e.sExit, ramp: 20, extra: 4.0, style: "asphalt_bypass", barrier: "none", offSurface: 6 }));
  const osmPitPath = path.join(trackDir, "source", "osm_pit_lane.json");
  const osmPit = fs.existsSync(osmPitPath) ? JSON.parse(fs.readFileSync(osmPitPath, "utf8")) : null;
  const pit = cfg.pit === false ? null : osmPit ? { ...osmPit, ...(cfg.pit || {}) } : cfg.pit || null;
  const useAutoRunoffs = cfg.autoRules?.runoffs !== false;
  const useAutoKerbs = cfg.autoRules?.kerbs !== false && !cfg.kerbZones && !cfg.kerbZonesL && !cfg.kerbZonesR;
  const { autoL, autoR, autoAnglesL, autoAnglesR, autoEscapeIslands } = useAutoRunoffs
    ? deriveAutoRunoffs(
        c1.corners,
        [...(osmGravel.runoffZonesL || []), ...extractedBypassL, ...manualL],
        [...(osmGravel.runoffZonesR || []), ...extractedBypassR, ...manualR],
        hw,
        baseMargin,
        c1.points,
        ds,
        pit,
      )
    : { autoL: [], autoR: [], autoAnglesL: [], autoAnglesR: [], autoEscapeIslands: [] };
  const runoffsL = [...autoL, ...(osmGravel.runoffZonesL || []), ...extractedBypassL, ...manualL];
  const runoffsR = [...autoR, ...(osmGravel.runoffZonesR || []), ...extractedBypassR, ...manualR];
  const anglesL = [...autoAnglesL, ...(cfg.barrierAnglesL || [])];
  const anglesR = [...autoAnglesR, ...(cfg.barrierAnglesR || [])];
  const escapeIslands = [...extractedEscapes, ...autoEscapeIslands, ...(cfg.escapeIslands || [])];

  const { autoKerbL, autoKerbR, autoSausageL, autoSausageR } = useAutoKerbs
    ? deriveAutoKerbs(c1.corners)
    : { autoKerbL: [], autoKerbR: [], autoSausageL: [], autoSausageR: [] };
  const kerbZonesL = [...autoKerbL, ...(cfg.kerbZones || []), ...(cfg.kerbZonesL || [])];
  const kerbZonesR = [...autoKerbR, ...(cfg.kerbZones || []), ...(cfg.kerbZonesR || [])];
  const tealZonesR = cfg.tealKerbZonesR || [];
  const sausageZonesL = [...autoSausageL, ...(cfg.sausageKerbZonesL || [])];
  const sausageZonesR = [...autoSausageR, ...(cfg.sausageKerbZonesR || [])];

  const roadL = new Array(n), roadR = new Array(n), barL = new Array(n), barR = new Array(n);
  const offL = new Array(n), offR = new Array(n), gravL = new Array(n), gravR = new Array(n);
  const runoffStyleL = new Array(n), runoffStyleR = new Array(n), barrierStyleL = new Array(n), barrierStyleR = new Array(n);
  const bank = new Array(n), kerbL = new Array(n), kerbR = new Array(n);

  for (let i = 0; i < n; i++) {
    const s = i * ds;

    // 1. Ancho variable de pista (prioriza anchos reales de TUMFTM CSV si existen en 01_centerline.json)
    let extraRoad = 0;
    for (let z = 0; z < widthZones.length; z++) {
      extraRoad += widthZones[z].extra * windowS(s, widthZones[z].s0, widthZones[z].s1, widthZones[z].ramp);
    }
    const baseRL = Array.isArray(c1.roadL) && c1.roadL.length === n ? c1.roadL[i] : hw;
    const baseRR = Array.isArray(c1.roadR) && c1.roadR.length === n ? c1.roadR[i] : hw;
    const rL = round2(baseRL + extraRoad);
    const rR = round2(baseRR + extraRoad * rightRatio);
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
    // Limpiar pianos sobre apertura de entrada/salida de boxes y abrir guardarraíl en bifurcación entrySplitS..entryS
    const splitS0 = pit && Number.isFinite(pit.entrySplitS) ? pit.entrySplitS : pit ? pit.entryS : -1;
    const splitS1 = pit && Number.isFinite(pit.wallStartS) ? pit.wallStartS : pit ? pit.entryS : -1;
    const inPitSplitR = pit && pit.side > 0 && splitS0 >= 0 && splitS0 < splitS1 && s >= splitS0 - 6 && s <= splitS1;
    const inPitSplitL = pit && pit.side < 0 && splitS0 >= 0 && splitS0 < splitS1 && s >= splitS0 - 6 && s <= splitS1;
    if (inPitSplitR) barrierStyleR[i] = "none";
    if (inPitSplitL) barrierStyleL[i] = "none";
    const inPitGapR = pit && pit.side > 0 && ((s >= splitS0 - 12 && s <= pit.commitS + 20) || (s >= pit.exitS - 20 && s <= pit.exitS + 12));
    const inPitGapL = pit && pit.side < 0 && ((s >= splitS0 - 12 && s <= pit.commitS + 20) || (s >= pit.exitS - 20 && s <= pit.exitS + 12));
    kerbL[i] = inPitGapL ? 0 : inRanges(s, sausageZonesL) ? 3 : inRanges(s, kerbZonesL) ? 1 : 0;
    kerbR[i] = inPitGapR ? 0 : inRanges(s, sausageZonesR) ? 3 : inRanges(s, tealZonesR) ? 2 : inRanges(s, kerbZonesR) ? 1 : 0;
  }

  enforceSmoothBarriers(barL, roadL, cfg.maxBarrierStepM ?? 4.0);
  enforceSmoothBarriers(barR, roadR, cfg.maxBarrierStepM ?? 4.0);
  applyBarrierAngles(c1.points, ds, barL, roadL, anglesL, -1);
  applyBarrierAngles(c1.points, ds, barR, roadR, anglesR, 1);
  // Evitar que ningún muro atraviese otro tramo de pista (ej. chicanes)
  clampBarriersAgainstTrack(c1.points, roadL, roadR, barL, -1);
  clampBarriersAgainstTrack(c1.points, roadL, roadR, barR, 1);
  // Tope de seguridad por debajo del umbral de validate_track.py (18 m) sin abombar muros rectos
  enforceSmoothBarriers(barL, roadL, 15.5);
  enforceSmoothBarriers(barR, roadR, 15.5);
  // Segunda pasada anti-pliegue por si el suavizado elevó un vértice en chicane cerrada
  clampBarriersAgainstTrack(c1.points, roadL, roadR, barL, -1);
  clampBarriersAgainstTrack(c1.points, roadL, roadR, barR, 1);
  if (pit) clampPitEntryBarriers(pit.side < 0 ? barL : barR, pit.side < 0 ? roadL : roadR, pit, ds);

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
    aiLine: computeOptimalAiLine(c1.points, ds, roadL, roadR),
    catchFences: cfg.catchFences || [],
    escapeIslands,
    pit,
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
