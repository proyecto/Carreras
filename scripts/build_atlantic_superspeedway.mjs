#!/usr/bin/env node
/**
 * Generador procedural de circuito oval Superspeedway:
 * "Atlantic Superspeedway" (atlantic_superspeedway)
 *
 * Lee la configuración desde:
 *  - scripts/lib/tracks/atlantic-superspeedway/config.json
 *  - scripts/lib/tracks/atlantic-superspeedway/materials.json
 *  - scripts/lib/tracks/atlantic-superspeedway/meta.json
 * Y delega primitivas, barreras New Jersey y activos de estadio en scripts/lib/.
 */
import fs from "node:fs";
import path from "node:path";
import { packGlb } from "./lib/glb/glb-writer.mjs";
import { PrimBuilder } from "./lib/glb/prim-builder.mjs";
import { addJerseyBlock, addJerseyLine } from "./lib/tracks/jersey-barriers.mjs";
import {
  addSafetyVehicle,
  addScoringJumbotronTower,
  addStadiumFloodlightTower,
} from "./lib/tracks/stadium-props.mjs";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const TRACK_DIR = path.join(ROOT, "scripts/lib/tracks/atlantic-superspeedway");
const OUT_GLB = path.join(ROOT, "models/tracks/models/atlantic_superspeedway_part01.glb");
const OUT_JSON = path.join(ROOT, "models/tracks/atlantic_superspeedway.json");

const CFG = JSON.parse(fs.readFileSync(path.join(TRACK_DIR, "config.json"), "utf8"));
const MAT_CFG = JSON.parse(fs.readFileSync(path.join(TRACK_DIR, "materials.json"), "utf8"));
const META = JSON.parse(fs.readFileSync(path.join(TRACK_DIR, "meta.json"), "utf8"));

// ---- 1) Parámetros geométricos del óvalo ----
const {
  straightLen: STRAIGHT_LEN,
  turnRadius: TURN_R,
  nSamples: N_SAMPLES,
  ringSegs: RING_SEGS,
  hw: HW,
  apronW: APRON_W,
  bankStraightDeg: BANK_STRAIGHT_DEG,
  bankTurnDeg: BANK_TURN_DEG,
  transLen: TRANS_LEN,
  saferWallOut: SAFER_OUT,
  saferWallH: SAFER_H,
} = CFG.oval;
const TURN_LEN = Math.PI * TURN_R;
const TOTAL_LEN = 2 * STRAIGHT_LEN + 2 * TURN_LEN;
const DS = TOTAL_LEN / N_SAMPLES;

function smoothstep(t) {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

function sampleOval(sRaw) {
  const s = ((sRaw % TOTAL_LEN) + TOTAL_LEN) % TOTAL_LEN;
  const S = STRAIGHT_LEN, T = TURN_LEN, halfS = S * 0.5;
  let x, z, tx, tz, bankBlend;

  if (s < S) {
    x = -halfS + s; z = TURN_R; tx = 1; tz = 0;
    const fStart = s < TRANS_LEN ? 1 - smoothstep(s / TRANS_LEN) : 0;
    const fEnd = S - s < TRANS_LEN ? 1 - smoothstep((S - s) / TRANS_LEN) : 0;
    bankBlend = Math.max(fStart, fEnd) * 0.5;
  } else if (s < S + T) {
    const u = s - S, ang = Math.PI * 0.5 - u / TURN_R;
    x = halfS + Math.cos(ang) * TURN_R; z = Math.sin(ang) * TURN_R;
    tx = Math.sin(ang); tz = -Math.cos(ang);
    const inT = u < TRANS_LEN ? 0.5 + 0.5 * smoothstep(u / TRANS_LEN) : 1.0;
    const outT = T - u < TRANS_LEN ? 0.5 + 0.5 * smoothstep((T - u) / TRANS_LEN) : 1.0;
    bankBlend = Math.min(inT, outT);
  } else if (s < 2 * S + T) {
    const u = s - (S + T);
    x = halfS - u; z = -TURN_R; tx = -1; tz = 0;
    const fStart = u < TRANS_LEN ? 1 - smoothstep(u / TRANS_LEN) : 0;
    const fEnd = S - u < TRANS_LEN ? 1 - smoothstep((S - u) / TRANS_LEN) : 0;
    bankBlend = Math.max(fStart, fEnd) * 0.5;
  } else {
    const u = s - (2 * S + T), ang = -Math.PI * 0.5 - u / TURN_R;
    x = -halfS + Math.cos(ang) * TURN_R; z = Math.sin(ang) * TURN_R;
    tx = Math.sin(ang); tz = -Math.cos(ang);
    const inT = u < TRANS_LEN ? 0.5 + 0.5 * smoothstep(u / TRANS_LEN) : 1.0;
    const outT = T - u < TRANS_LEN ? 0.5 + 0.5 * smoothstep((T - u) / TRANS_LEN) : 1.0;
    bankBlend = Math.min(inT, outT);
  }

  const bankDeg = BANK_STRAIGHT_DEG + (BANK_TURN_DEG - BANK_STRAIGHT_DEG) * bankBlend;
  const slope = Math.tan((bankDeg * Math.PI) / 180);
  return { s, x, y: HW * slope, z, tx, tz, bank: -slope, slope, bankDeg };
}

function worldPt(s, d, yOffset = 0, flatApron = false) {
  const p = sampleOval(s);
  const wx = p.x - p.tz * d;
  const wz = p.z + p.tx * d;
  const wy = flatApron && d < -HW ? yOffset : p.y - Math.max(-HW, Math.min(HW, d)) * p.bank + yOffset;
  return [wx, wy, wz, p];
}

// ---- 2) Mallas indexadas por nombre de material (mapeo 1 a 1 con materials.json) ----
const prims = {};
for (const m of MAT_CFG.materials) prims[m.name] = new PrimBuilder();

// ---- 3) Superficie de pista 4 carriles + arcén + líneas + muro SAFER + catch-fence ----
const STEP_S = TOTAL_LEN / RING_SEGS;
for (let i = 0; i < RING_SEGS; i++) {
  const s0 = i * STEP_S, s1 = (i + 1) * STEP_S;
  const v0 = s0 * 0.22, v1 = s1 * 0.22;

  for (let c = 0; c < 4; c++) {
    const dA = -HW + (c / 4) * (2 * HW), dB = -HW + ((c + 1) / 4) * (2 * HW);
    const p00 = worldPt(s0, dA), p10 = worldPt(s1, dA), p11 = worldPt(s1, dB), p01 = worldPt(s0, dB);
    const slope = p00[3].slope, ny = 1 / Math.hypot(1, slope), nd = -slope * ny;
    const lane = c < 2 ? prims.road_asphalt_groove : prims.road_asphalt;
    lane.addQuad(
      p00, p01, p11, p10,
      [-p00[3].tz * nd, ny, p00[3].tx * nd],
      [c * 3.2, v0], [(c + 1) * 3.2, v0], [(c + 1) * 3.2, v1], [c * 3.2, v1],
    );
  }

  prims.road_apron.addQuad(
    worldPt(s0, -HW - APRON_W, 0, true), worldPt(s0, -HW, 0, true),
    worldPt(s1, -HW, 0, true), worldPt(s1, -HW - APRON_W, 0, true),
    [0, 1, 0], [0, v0], [1.2, v0], [1.2, v1], [0, v1],
  );

  const addStripe = (prim, dMid, halfW, vPhase = 0, yLift = 0.025) => {
    const sv0 = s0 * 0.042 + vPhase, sv1 = s1 * 0.042 + vPhase;
    prim.addQuad(
      worldPt(s0, dMid - halfW, yLift), worldPt(s0, dMid + halfW, yLift),
      worldPt(s1, dMid + halfW, yLift), worldPt(s1, dMid - halfW, yLift),
      null, [0, sv0], [1, sv0], [1, sv1], [0, sv1],
    );
  };
  addStripe(prims.road_mark_yellow, -HW + 0.35, 0.12, 0.0);
  addStripe(prims.road_mark_yellow, -HW + 0.75, 0.12, 3.7);
  addStripe(prims.road_mark_white, HW - 0.35, 0.14, 1.3);
  if (i % 2 === 0) {
    addStripe(prims.road_mark_white, -5.5, 0.1, 2.1);
    addStripe(prims.road_mark_white, 0.0, 0.1, 5.4);
    addStripe(prims.road_mark_white, 5.5, 0.1, 8.9);
  }

  // Muro exterior SAFER + postes + malla metálica catch-fence
  const dIn = HW, dOut = HW + SAFER_OUT, wallH = SAFER_H;
  const b0 = worldPt(s0, dIn, -0.2), b1 = worldPt(s1, dIn, -0.2);
  const t0 = worldPt(s0, dIn, wallH), t1 = worldPt(s1, dIn, wallH);
  const t0o = worldPt(s0, dOut, wallH), t1o = worldPt(s1, dOut, wallH);
  const wu0 = s0 * 0.14, wu1 = s1 * 0.14;
  prims.wall_safer.addQuad(b0, t0, t1, b1, null, [wu0, 1], [wu0, 0], [wu1, 0], [wu1, 1]);
  prims.wall_safer.addQuad(t0, t0o, t1o, t1, null, [wu0, 0], [wu0, 0.35], [wu1, 0.35], [wu1, 0]);
  prims.wall_safer.addQuad(t0o, [t0o[0], -0.5, t0o[2]], [t1o[0], -0.5, t1o[2]], t1o, null, [wu0, 0], [wu0, 1], [wu1, 1], [wu1, 0]);

  if (i % 4 < 2) {
    prims.wall_accent_red.addQuad(
      worldPt(s0, dIn - 0.03, wallH - 0.34), worldPt(s0, dIn - 0.03, wallH - 0.06),
      worldPt(s1, dIn - 0.03, wallH - 0.06), worldPt(s1, dIn - 0.03, wallH - 0.34),
      null, [wu0, 1], [wu0, 0], [wu1, 0], [wu1, 1],
    );
  }
  if (i % 2 === 0) {
    const pB = worldPt(s0, dIn + 0.55, wallH), pT = worldPt(s0, dIn + 0.55, wallH + 3.2);
    prims.fence_catch.addWorldBox(pB[0] - 0.08, pB[0] + 0.08, pB[1], pT[1], pB[2] - 0.08, pB[2] + 0.08);
  }
  const f0b = worldPt(s0, dIn + 0.55, wallH + 2.95), f1b = worldPt(s1, dIn + 0.55, wallH + 2.95);
  const f0t = worldPt(s0, dIn + 0.55, wallH + 3.2), f1t = worldPt(s1, dIn + 0.55, wallH + 3.2);
  prims.fence_catch.addQuad(f0b, f1b, f1t, f0t);
  prims.fence_catch.addQuad(f1b, f0b, f0t, f1t);
  const fu0 = s0 * 0.45, fu1 = s1 * 0.45;
  prims.fence_catch_mesh.addQuad(
    worldPt(s0, dIn + 0.52, wallH), worldPt(s0, dIn + 0.52, wallH + 2.98),
    worldPt(s1, dIn + 0.52, wallH + 2.98), worldPt(s1, dIn + 0.52, wallH),
    null, [fu0, 1], [fu0, 0], [fu1, 0], [fu1, 1],
  );
}

// ---- 4) Césped natural texturizado con bandas de siega ----
{
  const G = CFG.grass, uvS = 1 / G.uvRepeatM;
  for (let x0 = G.x0, b = 0; x0 < G.x1; x0 += G.mowBandW, b++) {
    const x1 = Math.min(G.x1, x0 + G.mowBandW);
    (b % 2 === 0 ? prims.grass_infield : prims.grass_infield_mow).addQuad(
      [x0, G.y, G.z0], [x0, G.y, G.z1], [x1, G.y, G.z1], [x1, G.y, G.z0],
      [0, 1, 0], [x0 * uvS, G.z0 * uvS], [x0 * uvS, G.z1 * uvS], [x1 * uvS, G.z1 * uvS], [x1 * uvS, G.z0 * uvS],
    );
  }
}

// ---- 5) Perímetro interior New Jersey + Pit Lane + Línea de meta / Pórtico ----
{
  const { openS0, openS1, laneWidth, commitX, boxCount, boxStartX, boxSpacing } = CFG.pit;
  const innerSpan = TOTAL_LEN - (openS1 - openS0);
  const nBlocks = Math.round(innerSpan / 4.25);
  const stepBlock = innerSpan / nBlocks;
  const dWall = -HW - APRON_W;
  for (let b = 0; b < nBlocks; b++) {
    const sa = openS1 + b * stepBlock, sb = openS1 + (b + 1) * stepBlock;
    const pA = worldPt(sa, dWall, 0, true), pB = worldPt(sb, dWall, 0, true);
    const pm = sampleOval((sa + sb) * 0.5);
    addJerseyBlock(prims.wall_jersey_concrete, pA[0], pA[2], pB[0], pB[2], -pm.tz, pm.tx, b % 2 === 0 ? prims.wall_jersey_red : prims.wall_jersey_white, false);
  }

  const pitZTrack = TURN_R - HW - APRON_W, pitZIn = pitZTrack - laneWidth;
  prims.pit_asphalt.addQuad([-310, 0.005, pitZIn], [-310, 0.005, pitZTrack + 0.5], [310, 0.005, pitZTrack + 0.5], [310, 0.005, pitZIn], [0, 1, 0], [-31, pitZIn * 0.1], [-31, (pitZTrack + 0.5) * 0.1], [31, (pitZTrack + 0.5) * 0.1], [31, pitZIn * 0.1]);
  prims.pit_asphalt.addQuad([-430, 0.005, pitZTrack + 0.4], [-305, 0.005, pitZTrack + 0.4], [-305, 0.005, pitZIn], [-430, 0.005, pitZTrack - 0.5], [0, 1, 0], [-43, (pitZTrack + 0.4) * 0.1], [-30.5, (pitZTrack + 0.4) * 0.1], [-30.5, pitZIn * 0.1], [-43, (pitZTrack - 0.5) * 0.1]);
  prims.pit_asphalt.addQuad([305, 0.005, pitZTrack + 0.4], [430, 0.005, pitZTrack + 0.4], [430, 0.005, pitZTrack - 0.5], [305, 0.005, pitZIn], [0, 1, 0], [30.5, (pitZTrack + 0.4) * 0.1], [43, (pitZTrack + 0.4) * 0.1], [43, (pitZTrack - 0.5) * 0.1], [30.5, pitZIn * 0.1]);

  addJerseyLine(prims.wall_jersey_concrete, prims.wall_jersey_red, prims.wall_jersey_white, -305, pitZTrack, 305, pitZTrack, 0, 1, true, 0);
  const dxIn = 120, dzIn = pitZIn - pitZTrack, lIn = Math.hypot(dxIn, dzIn);
  addJerseyLine(prims.wall_jersey_concrete, prims.wall_jersey_red, prims.wall_jersey_white, -425, pitZTrack, -305, pitZIn, -dzIn / lIn, dxIn / lIn, false, 0);
  const dxOut = 120, dzOut = pitZTrack - pitZIn, lOut = Math.hypot(dxOut, dzOut);
  addJerseyLine(prims.wall_jersey_concrete, prims.wall_jersey_red, prims.wall_jersey_white, 305, pitZIn, 425, pitZTrack, -dzOut / lOut, dxOut / lOut, false, 1);

  prims.road_mark_yellow.addWorldBox(-307, -304, 0.01, 0.03, pitZIn, pitZTrack);
  prims.road_mark_yellow.addWorldBox(304, 307, 0.01, 0.03, pitZIn, pitZTrack);
  const zYel = TURN_R - HW + 0.8;
  prims.road_mark_orange.addWorldBox(commitX - 3.2, commitX + 3.2, 0.012, 0.038, pitZTrack + 0.2, zYel - 0.1);
  prims.road_mark_white.addWorldBox(commitX - 3.6, commitX - 3.2, 0.012, 0.036, pitZTrack + 0.2, zYel - 0.1);
  prims.road_mark_white.addWorldBox(commitX + 3.2, commitX + 3.6, 0.012, 0.036, pitZTrack + 0.2, zYel - 0.1);
  prims.road_mark_orange.addWorldBox(commitX - 0.45, commitX + 0.45, 0.02, 0.22, zYel - 0.45, zYel + 0.45);
  prims.road_mark_orange.addWorldBox(commitX - 0.28, commitX + 0.28, 0.22, 0.85, zYel - 0.28, zYel + 0.28);
  prims.road_mark_white.addWorldBox(commitX - 0.3, commitX + 0.3, 0.48, 0.64, zYel - 0.3, zYel + 0.3);
  prims.road_mark_white.addWorldBox(-325, 325, 0.01, 0.03, pitZIn + 6.5, pitZIn + 6.9);

  for (let b = 0; b < boxCount; b++) {
    const bx = boxStartX + b * boxSpacing;
    prims.road_mark_white.addWorldBox(bx - 6, bx + 6, 0.01, 0.03, pitZIn + 0.4, pitZIn + 0.7);
    prims.road_mark_white.addWorldBox(bx - 6.2, bx - 5.9, 0.01, 0.03, pitZIn + 0.4, pitZIn + 5.8);
    prims.road_mark_white.addWorldBox(bx + 5.9, bx + 6.2, 0.01, 0.03, pitZIn + 0.4, pitZIn + 5.8);
  }

  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 14; c++) {
      if ((r + c) % 2 !== 0) continue;
      const x0 = -1.6 + r * 1.6;
      const z0 = TURN_R - HW + (c / 14) * (2 * HW), z1 = TURN_R - HW + ((c + 1) / 14) * (2 * HW);
      const y0 = (z0 - (TURN_R - HW)) * Math.tan((BANK_STRAIGHT_DEG * Math.PI) / 180) + 0.03;
      const y1 = (z1 - (TURN_R - HW)) * Math.tan((BANK_STRAIGHT_DEG * Math.PI) / 180) + 0.03;
      prims.road_mark_white.addQuad([x0, y0, z0], [x0, y1, z1], [x0 + 1.6, y1, z1], [x0 + 1.6, y0, z0], [0, 1, 0]);
    }
  }
  const zInG = TURN_R - HW - APRON_W - 1.5, zOutG = TURN_R + HW + 2.2;
  prims.gantry_start.addWorldBox(-1.4, 1.4, 0, 10.5, zInG - 1.2, zInG + 0.4);
  prims.gantry_start.addWorldBox(-1.4, 1.4, 0, 10.5, zOutG - 0.4, zOutG + 1.2);
  prims.gantry_start.addWorldBox(-1.6, 1.6, 8.2, 10.8, zInG - 1.2, zOutG + 1.2);
  prims.wall_accent_red.addWorldBox(-1.75, -1.58, 8.6, 10.2, TURN_R - 8, TURN_R + 8);
}

// ---- 6) Estadio Coliseo 360° + Torres de focos + Paddock / Torre central ----
{
  const B = CFG.bowl, step = TOTAL_LEN / B.segs, dBase = HW + B.dOffset;
  const seats = [prims.gstand_seats_red, prims.gstand_seats_white, prims.gstand_seats_blue, prims.gstand_seats_yellow];
  const dTop = dBase + B.nTiers * B.tierDepth, yTop = B.baseY + B.nTiers * B.tierRise;
  const dSkyBack = dTop + 5.0, ySkyTop = yTop + 4.4;

  for (let i = 0; i < B.segs; i++) {
    const s0 = i * step, s1 = (i + 1) * step, su0 = s0 * 0.18, su1 = s1 * 0.18;
    const isAisle = i % B.aisleEverySeg === 0;
    prims.gstand_concrete.addQuad(worldPt(s0, dBase, 0), worldPt(s0, dBase, B.baseY), worldPt(s1, dBase, B.baseY), worldPt(s1, dBase, 0), null, [su0, 1], [su0, 0], [su1, 0], [su1, 1]);

    for (let t = 0; t < B.nTiers; t++) {
      const dA = dBase + t * B.tierDepth, dB = dA + B.tierDepth;
      const yA = B.baseY + t * B.tierRise, yB = yA + B.tierRise;
      const p00 = worldPt(s0, dA, yA), p10 = worldPt(s1, dA, yA), p01 = worldPt(s0, dB, yA), p11 = worldPt(s1, dB, yA);
      const prim = isAisle ? prims.gstand_concrete : seats[(t * 3 + Math.floor(i / 4)) % seats.length];
      prim.addQuad(p00, p01, p11, p10, null, [su0, 0], [su0, 1], [su1, 1], [su1, 0]);
      prims.gstand_concrete.addQuad(p01, worldPt(s0, dB, yB), worldPt(s1, dB, yB), p11, null, [su0, 1], [su0, 0], [su1, 0], [su1, 1]);
    }

    prims.gstand_glass.addQuad(worldPt(s0, dTop, yTop), worldPt(s0, dTop, ySkyTop), worldPt(s1, dTop, ySkyTop), worldPt(s1, dTop, yTop));
    const rf0 = worldPt(s0, dTop - 8.0, ySkyTop), rf1 = worldPt(s1, dTop - 8.0, ySkyTop);
    const rb0 = worldPt(s0, dSkyBack + 1.5, ySkyTop + 0.8), rb1 = worldPt(s1, dSkyBack + 1.5, ySkyTop + 0.8);
    const rf0t = worldPt(s0, dTop - 8.0, ySkyTop + 1.1), rf1t = worldPt(s1, dTop - 8.0, ySkyTop + 1.1);
    prims.gstand_roof.addQuad(rf0t, rb0, rb1, rf1t, null, [su0 * 2.0, 0], [su0 * 2.0, 4.5], [su1 * 2.0, 4.5], [su1 * 2.0, 0]);
    prims.gstand_roof.addQuad(rf0, rf0t, rf1t, rf1, null, [su0 * 2.0, 1], [su0 * 2.0, 0], [su1 * 2.0, 0], [su1 * 2.0, 1]);
    prims.gstand_roof.addQuad(rf0, rf1, rb1, rb0, null, [su0 * 2.0, 0], [su1 * 2.0, 0], [su1 * 2.0, 4.0], [su0 * 2.0, 4.0]);
    if (i % 2 === 0) {
      const bmF0 = [rf0[0], rf0[1] - 0.42, rf0[2]], bmB0 = [rb0[0], rb0[1] - 0.42, rb0[2]];
      const bmF1 = worldPt(s0 + 0.55, dTop - 8.0, ySkyTop - 0.42), bmB1 = worldPt(s0 + 0.55, dSkyBack + 1.5, ySkyTop + 0.38);
      prims.gantry_start.addQuad(bmF0, bmF1, bmB1, bmB0, null, [0, 0], [0.2, 0], [0.2, 4], [0, 4]);
      prims.gantry_start.addQuad(rf0, bmF0, bmB0, rb0, null, [0, 0], [0, 0.3], [4, 0.3], [4, 0]);
    }
    const bk0 = worldPt(s0, dSkyBack, ySkyTop), bk1 = worldPt(s1, dSkyBack, ySkyTop);
    prims.gstand_concrete.addQuad(bk0, [bk0[0], -0.5, bk0[2]], [bk1[0], -0.5, bk1[2]], bk1);

    if (i % B.floodlightEverySeg === 0) {
      const pt = worldPt(s0, dSkyBack - 1.5, ySkyTop);
      addStadiumFloodlightTower(
        { lightPole: prims.light_tower_pole, gantryStart: prims.gantry_start, lightGlow: prims.light_lamp_glow },
        pt[0], pt[1], pt[2], pt[3].tx, pt[3].tz, pt[3].tz, -pt[3].tx,
      );
    }
  }

  prims.pit_asphalt.addQuad([-540, -0.02, -162], [-540, -0.02, 174], [540, -0.02, 174], [540, -0.02, -162], [0, 1, 0], [-54, -16.2], [-54, 17.4], [54, 17.4], [54, -16.2]);
  prims.road_mark_white.addWorldBox(-520, 520, -0.015, 0.005, -152, -151.4);
  prims.road_mark_white.addWorldBox(-520, 520, -0.015, 0.005, 162, 162.6);
  prims.road_mark_white.addWorldBox(-520, 520, -0.015, 0.005, 6, 6.6);

  addScoringJumbotronTower({
    gstandConcrete: prims.gstand_concrete,
    gantryStart: prims.gantry_start,
    towerPylon: prims.tower_pylon,
    towerJumbotron: prims.tower_jumbotron,
    wallAccentRed: prims.wall_accent_red,
    lightPole: prims.light_tower_pole,
  });
  for (const [sx, sz] of CFG.safetyVehicles) {
    addSafetyVehicle(
      { truckTrailerWhite: prims.truck_trailer_white, wallAccentRed: prims.wall_accent_red, truckCabDark: prims.truck_cab_dark, lightGlow: prims.light_lamp_glow },
      sx, sz,
    );
  }
}

// ---- 7) Empaquetado GLB 2.0 (mapeo garantizado 1 a 1) ----
const parts = MAT_CFG.materials.map((m, matIdx) => ({ name: m.name, prim: prims[m.name], matIdx }));
const textures = MAT_CFG.images.map((_, idx) => ({ source: idx }));
const { glb, meshCount } = packGlb({
  parts,
  materials: MAT_CFG.materials,
  images: MAT_CFG.images,
  textures,
  generator: "Carreras Atlantic Superspeedway Builder",
});
fs.mkdirSync(path.dirname(OUT_GLB), { recursive: true });
fs.writeFileSync(OUT_GLB, glb);

// ---- 8) Generar models/tracks/atlantic_superspeedway.json ----
const round3 = (v) => Math.round(v * 1000) / 1000;
const points = [], bank = [], barL = [], barR = [], roadL = [], roadR = [], offL = [], offR = [], gravL = [], gravR = [], aiLine = [];
const apex1 = STRAIGHT_LEN + TURN_LEN * 0.5, apex2 = 2 * STRAIGHT_LEN + TURN_LEN * 1.5;

for (let i = 0; i < N_SAMPLES; i++) {
  const s = i * DS, p = sampleOval(s);
  points.push([round3(p.x), round3(p.y), round3(p.z)]);
  bank.push(round3(p.bank));
  roadR.push(HW); barR.push(round3(HW - 0.05)); offR.push(6); gravR.push(0);
  roadL.push(round3(HW - 0.8)); barL.push(round3(HW + APRON_W - 0.15)); offL.push(6); gravL.push(0);
  const dApex = Math.min(Math.min(Math.abs(s - apex1), TOTAL_LEN - Math.abs(s - apex1)), Math.min(Math.abs(s - apex2), TOTAL_LEN - Math.abs(s - apex2)));
  aiLine.push(round3(-6.2 - 2.4 * 0.5 * (1 + Math.cos(Math.PI * Math.min(1, dApex / (TOTAL_LEN * 0.25))))));
}

const paddockTrucks = [];
let tIdx = 0;
for (const row of CFG.truckRows) {
  for (let tx = row.x0; tx <= row.x1; tx += row.step) {
    if (row.excludeAbsX && Math.abs(tx) < row.excludeAbsX) continue;
    paddockTrucks.push({
      cx: tx, cy: -0.02, cz: row.z, tx: 0, tz: row.dirZ,
      trailerLength: 13.6, cabLength: 3.2, width: 2.65, trailerHeight: 4.05, cabHeight: 3.35,
      color: CFG.truckColors[tIdx++ % CFG.truckColors.length],
    });
  }
}
const paddockTents = CFG.paddockTents.map(([cx, cz, w, d]) => ({
  cx, cy: -0.02, cz, tx: 1, tz: 0, halfL: w * 0.5, halfW: d * 0.5, wallH: 3.4, roofH: 2.2,
}));

const trackJson = {
  ...META,
  textureCount: MAT_CFG.images.length,
  paddockTrucks,
  paddockTents,
  specs: `${(TOTAL_LEN / 1000).toFixed(3)} km · 2 curvas peraltadas (${BANK_TURN_DEG}°) · 4 carriles (${HW * 2}m) · Boxes`,
  length: `${Math.round(TOTAL_LEN)}m`,
  ds: round3(DS),
  hw: HW,
  startS: round3(STRAIGHT_LEN * 0.5),
  points, barL, barR, bank, aiLine,
  corners: [
    { name: `Turns 1 & 2 (${BANK_TURN_DEG}° Banking)`, s0: round3(STRAIGHT_LEN - 40), s1: round3(STRAIGHT_LEN + TURN_LEN + 40) },
    { name: `Turns 3 & 4 (${BANK_TURN_DEG}° Banking)`, s0: round3(2 * STRAIGHT_LEN + TURN_LEN - 40), s1: round3(TOTAL_LEN - 10) },
  ],
  tvCams: [
    { name: "start_finish", s: round3(STRAIGHT_LEN * 0.5), x: 0, y: 14, z: TURN_R + 26 },
    { name: "turn1_entry", s: round3(STRAIGHT_LEN), x: STRAIGHT_LEN * 0.5 + 30, y: 18, z: TURN_R + 28 },
    { name: "turn1_apex", s: round3(apex1), x: STRAIGHT_LEN * 0.5 + TURN_R + 30, y: 24, z: 0 },
    { name: "backstretch", s: round3(1.5 * STRAIGHT_LEN + TURN_LEN), x: 0, y: 16, z: -(TURN_R + 28) },
    { name: "turn3_apex", s: round3(apex2), x: -(STRAIGHT_LEN * 0.5 + TURN_R + 30), y: 24, z: 0 },
    { name: "pit_lane", s: round3(STRAIGHT_LEN * 0.5), x: -20, y: 8, z: TURN_R - 24 },
  ],
  poses: META.poses.map((p) => {
    const sVal = p.sTurn1Mid ? round3(apex1) : p.sBackstretch ? round3(1.5 * STRAIGHT_LEN + TURN_LEN) : round3(STRAIGHT_LEN * (p.sFactor || 0.5));
    const out = { ...p, s: sVal };
    delete out.sFactor; delete out.sTurn1Mid; delete out.sBackstretch;
    return out;
  }),
  pit: { ...META.pit, commitD: round3(HW - 0.8), wallD: round3(HW + APRON_W) },
  stand: { ...CFG.stand, s0: 0, s1: round3(TOTAL_LEN), d0: round3(HW + CFG.bowl.dOffset) },
  meshCount,
  rawMeshCount: meshCount,
  roadL, roadR, offL, offR, gravL, gravR,
};

fs.writeFileSync(OUT_JSON, JSON.stringify(trackJson));
console.log(
  `Circuito generado:\n  GLB : ${OUT_GLB} (${(glb.length / 1024).toFixed(1)} KB, ${meshCount} mallas)\n  JSON: ${OUT_JSON} (${N_SAMPLES} puntos, ${(TOTAL_LEN / 1000).toFixed(3)} km, peralte ${BANK_TURN_DEG}°, ancho ${HW * 2}m)`,
);
