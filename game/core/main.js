"use strict";
// ---- 90_main.js
const MAIN_CFG =
  (typeof window !== "undefined" && window.__CFG_GAME_CORE_MAIN) ||
  (typeof require === "function"
    ? (() => {
        try {
          return require("../../config/game/core/main.json");
        } catch {
          return {};
        }
      })()
    : {});
const _mnC = MAIN_CFG.loading || {};
// Inicialización, bucle principal y API de captura.
const msgEl = document.getElementById("msg");
const loadingBarEl = document.getElementById("loading-bar");
const loadingProgressBarEl = document.getElementById("loading-progressbar");
const loadingStatusEl = document.getElementById("loading-status");
const loadingPercentEl = document.getElementById("loading-percent");
const loadingCarTrackEl = document.getElementById("loading-car-track");

let _currentLoadingPercent = 0;

function setLoadingProgress(percent, statusKey, fallbackText) {
  if (percent !== undefined && percent !== null) {
    _currentLoadingPercent = Math.min(100, Math.max(0, percent));
    if (loadingBarEl) loadingBarEl.style.width = _currentLoadingPercent + "%";
    if (loadingProgressBarEl)
      loadingProgressBarEl.setAttribute(
        "aria-valuenow",
        String(Math.round(_currentLoadingPercent)),
      );
    if (loadingPercentEl)
      loadingPercentEl.textContent = Math.round(_currentLoadingPercent) + "%";
  }
  let txt = fallbackText || statusKey || "";
  if (statusKey && typeof I18N !== "undefined") {
    txt = I18N.t(statusKey, null) || fallbackText || statusKey;
  }
  if (loadingStatusEl && txt) {
    loadingStatusEl.textContent = txt;
  }
}

async function setLoadingProgressAsync(percent, statusKey, fallbackText) {
  setLoadingProgress(percent, statusKey, fallbackText);
  await new Promise((r) => setTimeout(r, 16));
}

function updateLoadingHeader(carName, trackName) {
  if (!loadingCarTrackEl) return;
  if (carName && trackName) {
    loadingCarTrackEl.textContent = `${carName} · ${trackName}`;
  } else if (carName) {
    loadingCarTrackEl.textContent = carName;
  }
}

const setMsg = (t) => {
  if (!msgEl) return;
  if (!t) {
    setLoadingProgress(100, "loading_ready", "¡Listo!");
    msgEl.classList.add("hidden");
    setTimeout(() => {
      if (msgEl.classList.contains("hidden")) {
        msgEl.style.display = "none";
      }
    }, 350);
  } else {
    msgEl.style.display = "flex";
    msgEl.style.opacity = "1";
    msgEl.style.visibility = "visible";
    msgEl.classList.remove("hidden");
    if (typeof t === "string" && t.startsWith("Error:")) {
      if (loadingStatusEl) loadingStatusEl.textContent = t;
      if (loadingBarEl) loadingBarEl.style.background = "#e62020";
      const box = msgEl.querySelector(".loading-box");
      if (box) {
        let errEl = box.querySelector(".loading-error");
        if (!errEl) {
          errEl = document.createElement("div");
          errEl.className = "loading-error";
          box.appendChild(errEl);
        }
        errEl.textContent = t;
      }
    } else {
      setLoadingProgress(_currentLoadingPercent, null, t);
    }
  }
};
// Superficie procedural básica para circuitos que todavía no tienen una escena .glb.
function buildProceduralTrackWorld(trk) {
  if (
    !trk ||
    !Array.isArray(trk.points) ||
    trk.points.length < 3 ||
    typeof R === "undefined" ||
    typeof MeshBuilder === "undefined" ||
    typeof MeshSet === "undefined"
  ) {
    return;
  }

  const fam = R.families.test || mkFamily("test", { src: "mat_test" });
  const set = new MeshSet(fam);
  R.drawables.push(set);
  const mb = new MeshBuilder(trk.points.length * 8 + 4);

  let minX = Infinity,
    maxX = -Infinity,
    minY = Infinity,
    minZ = Infinity,
    maxZ = -Infinity;
  for (const p of trk.points) {
    minX = Math.min(minX, p[0]);
    maxX = Math.max(maxX, p[0]);
    minY = Math.min(minY, p.length >= 3 ? p[1] : 0);
    minZ = Math.min(minZ, p.length >= 3 ? p[2] : p[1]);
    maxZ = Math.max(maxZ, p.length >= 3 ? p[2] : p[1]);
  }

  const pad = 160;
  const x0 = minX - pad,
    x1 = maxX + pad,
    z0 = minZ - pad,
    z1 = maxZ + pad;
  const groundY = minY - 1;
  mb
    .mat(5)
    .color(0.105, 0.165, 0.042)
    .quad(
      x0, groundY, z1,
      x1, groundY, z1,
      x1, groundY, z0,
      x0, groundY, z0,
    );

  const n = trk.points.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const pi = trk.points[i];
    const pj = trk.points[j];
    const xi = pi[0];
    const zi = pi.length >= 3 ? pi[2] : pi[1];
    const yi = pi.length >= 3 ? pi[1] : 55;
    const xj = pj[0];
    const zj = pj.length >= 3 ? pj[2] : pj[1];
    const yj = pj.length >= 3 ? pj[1] : 55;

    const dx = xj - xi;
    const dz = zj - zi;
    const len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len;
    const nz = dx / len;
    const halfRoad = Math.max(5.5, trk.hw || 6);

    const iLeft = [xi + nx * halfRoad, yi + 0.025, zi + nz * halfRoad];
    const iRight = [xi - nx * halfRoad, yi + 0.025, zi - nz * halfRoad];
    const jLeft = [xj + nx * halfRoad, yj + 0.025, zj + nz * halfRoad];
    const jRight = [xj - nx * halfRoad, yj + 0.025, zj - nz * halfRoad];

    mb.mat(5).color(0.16, 0.17, 0.18).quad(
      iLeft[0], iLeft[1], iLeft[2],
      jLeft[0], jLeft[1], jLeft[2],
      jRight[0], jRight[1], jRight[2],
      iRight[0], iRight[1], iRight[2],
    );

    for (const side of [-1, 1]) {
      const lineInner = halfRoad - 0.2;
      const lineOuter = halfRoad - 0.06;
      const lineA = [xi + nx * side * lineInner, yi + 0.06, zi + nz * side * lineInner];
      const lineB = [xi + nx * side * lineOuter, yi + 0.06, zi + nz * side * lineOuter];
      const lineC = [xj + nx * side * lineOuter, yj + 0.06, zj + nz * side * lineOuter];
      const lineD = [xj + nx * side * lineInner, yj + 0.06, zj + nz * side * lineInner];
      mb.mat(5).color(0.88, 0.88, 0.82).quad(
        lineA[0], lineA[1], lineA[2],
        lineD[0], lineD[1], lineD[2],
        lineC[0], lineC[1], lineC[2],
        lineB[0], lineB[1], lineB[2],
      );
    }

    const kerbWidth = 1.2;
    for (const side of [-1, 1]) {
      const inner = halfRoad;
      const outer = halfRoad + kerbWidth;
      const ai = xi + nx * (side * inner);
      const aj = zi + nz * (side * inner);
      const bi = xi + nx * (side * outer);
      const bj = zi + nz * (side * outer);
      const ci = xj + nx * (side * outer);
      const cj = zj + nz * (side * outer);
      const di = xj + nx * (side * inner);
      const dj = zj + nz * (side * inner);
      const red = Math.floor(i / 8) % 2 === 0;
      mb.mat(5)
        .color(red ? 0.75 : 0.9, red ? 0.08 : 0.9, red ? 0.08 : 0.9)
        .quad(ai, yi + 0.035, aj, di, yj + 0.035, dj, ci, yj + 0.045, cj, bi, yi + 0.045, bj);

      const runoffInner = outer;
      const runoffOuter = outer + 3.5;
      const ri = [xi + nx * side * runoffInner, yi + 0.03, zi + nz * side * runoffInner];
      const ro = [xi + nx * side * runoffOuter, yi + 0.03, zi + nz * side * runoffOuter];
      const so = [xj + nx * side * runoffOuter, yj + 0.03, zj + nz * side * runoffOuter];
      const si = [xj + nx * side * runoffInner, yj + 0.03, zj + nz * side * runoffInner];
      mb.mat(5).color(0.23, 0.24, 0.24).quad(
        ri[0], ri[1], ri[2],
        si[0], si[1], si[2],
        so[0], so[1], so[2],
        ro[0], ro[1], ro[2],
      );
    }
  }

  const railOffset = Math.max(20, (trk.hw || 6) + 14);
  const railProfile = [
    [-0.16, -0.55],
    [0.16, -0.55],
    [0.16, 0.55],
    [-0.16, 0.55],
  ];
  for (const side of [-1, 1]) {
    const railPath = [];
    for (let i = 0; i < n; i++) {
      const prev = trk.points[(i - 1 + n) % n];
      const point = trk.points[i];
      const next = trk.points[(i + 1) % n];
      const dx = next[0] - prev[0];
      const dz = (next.length >= 3 ? next[2] : next[1]) -
        (prev.length >= 3 ? prev[2] : prev[1]);
      const length = Math.hypot(dx, dz) || 1;
      const nx = -dz / length;
      const nz = dx / length;
      const y = point.length >= 3 ? point[1] : 55;
      railPath.push([
        point[0] + nx * side * railOffset,
        y + 0.55,
        (point.length >= 3 ? point[2] : point[1]) + nz * side * railOffset,
      ]);
    }
    mb.mat(5).color(0.62, 0.66, 0.68);
    mb.sweep(railPath, railProfile, { closed: true, closedProfile: true });

    mb.mat(5).color(0.32, 0.34, 0.35);
    for (let i = 0; i < n; i += 40) {
      const point = trk.points[i];
      const prev = trk.points[(i - 1 + n) % n];
      const next = trk.points[(i + 1) % n];
      const dx = next[0] - prev[0];
      const dz = (next.length >= 3 ? next[2] : next[1]) -
        (prev.length >= 3 ? prev[2] : prev[1]);
      const length = Math.hypot(dx, dz) || 1;
      const x = point[0] - (dz / length) * side * railOffset;
      const z = (point.length >= 3 ? point[2] : point[1]) +
        (dx / length) * side * railOffset;
      const y = point.length >= 3 ? point[1] : 55;
      mb.cyl(x, y, z, 0.09, y + 1.1, 0.09, 6, true, true);
    }
  }

  for (let i = 12; i < n; i += 22) {
    const point = trk.points[i];
    const y = (point.length >= 3 ? point[1] : 55) - 0.1;
    for (const side of [-1, 1]) {
      const prev = trk.points[(i - 1 + n) % n];
      const next = trk.points[(i + 1) % n];
      const dx = next[0] - prev[0];
      const dz = (next.length >= 3 ? next[2] : next[1]) -
        (prev.length >= 3 ? prev[2] : prev[1]);
      const length = Math.hypot(dx, dz) || 1;
      const nx = -dz / length;
      const nz = dx / length;
      const offset = 52 + ((i * 13 + side * 7) % 18);
      const x = point[0] + nx * side * offset;
      const z = (point.length >= 3 ? point[2] : point[1]) + nz * side * offset;
      const height = 13 + ((i * 7 + side * 3) % 5);

      mb.mat(5).color(0.3, 0.19, 0.1);
      mb.cyl(x, y, z, 0.28, y + height * 0.42, 0.16, 7, true, true);
      mb.mat(5).color(0.08, 0.22, 0.1);
      mb.cyl(x, y + height * 0.2, z, 3.2, y + height * 0.72, 0, 8, true, true);
      mb.color(0.1, 0.29, 0.12);
      mb.cyl(x, y + height * 0.42, z, 2.6, y + height * 0.88, 0, 8, true, true);
      mb.color(0.13, 0.34, 0.14);
      mb.cyl(x, y + height * 0.64, z, 1.9, y + height, 0, 8, true, true);
    }
  }

  const start = trk.points[0];
  const startNext = trk.points[1];
  const startDx = startNext[0] - start[0];
  const startDz =
    (startNext.length >= 3 ? startNext[2] : startNext[1]) -
    (start.length >= 3 ? start[2] : start[1]);
  const startLength = Math.hypot(startDx, startDz) || 1;
  const startNx = -startDz / startLength;
  const startNz = startDx / startLength;
  const startY = start.length >= 3 ? start[1] : 55;
  const startX = start[0];
  const startZ = start.length >= 3 ? start[2] : start[1];
  const gantryHalfWidth = Math.max(7, trk.hw || 6) + 1.5;
  const gantryLeft = [
    startX + startNx * gantryHalfWidth,
    startY,
    startZ + startNz * gantryHalfWidth,
  ];
  const gantryRight = [
    startX - startNx * gantryHalfWidth,
    startY,
    startZ - startNz * gantryHalfWidth,
  ];
  mb.mat(5).color(0.2, 0.22, 0.24);
  for (const post of [gantryLeft, gantryRight]) {
    mb.cyl(post[0], post[1], post[2], 0.28, post[1] + 7, 0.22, 8, true, true);
  }
  mb.color(0.2, 0.22, 0.24);
  mb.sweep(
    [
      [gantryLeft[0], startY + 7, gantryLeft[2]],
      [gantryRight[0], startY + 7, gantryRight[2]],
    ],
    [
      [-0.35, -0.35],
      [0.35, -0.35],
      [0.35, 0.35],
      [-0.35, 0.35],
    ],
    { closedProfile: true },
  );
  mb.mat(5).color(0.82, 0.12, 0.08);
  for (let i = 0; i < 5; i++) {
    const t = (i + 0.5) / 5 - 0.5;
    const x = startX + startNx * t * gantryHalfWidth * 1.6;
    const z = startZ + startNz * t * gantryHalfWidth * 1.6;
    mb.box(x, startY + 6.35, z, 0.6, 0.35, 0.45);
  }

  set.add(mb.upload(), 0, 7);
}

// Suelo de pruebas (asfalto) para modos de visualización aislada: ?scene=test, ?scene=car
function buildTestGround() {
  const fam = R.families.test || mkFamily("test", { src: "mat_test" });
  const set = new MeshSet(fam);
  R.drawables.push(set);
  const mb = new MeshBuilder();
  const tfCfg = MAIN_CFG.testSceneFloor || {};
  const tfCol = tfCfg.color ? tfCfg.color.value : [0.2, 0.2, 0.2];
  const tfHS = tfCfg.halfSize ? tfCfg.halfSize.value : 300;
  mb.mat(tfCfg.mat ? tfCfg.mat.value : 4).color(tfCol[0], tfCol[1], tfCol[2]);
  mb.quad(-tfHS, 0, tfHS, tfHS, 0, tfHS, tfHS, 0, -tfHS, -tfHS, 0, -tfHS);
  set.add(mb.upload(), 0, 7);
  return set;
}
// Mundo provisional para pruebas aisladas
function buildPlaceholderWorld() {
  const fam = R.families.test || mkFamily("test", { src: "mat_test" });
  const set = new MeshSet(fam);
  R.drawables.push(set);
  const pwCfg = MAIN_CFG.placeholderWorld || {};
  const st = pwCfg.step ? pwCfg.step.value : 2,
    w = Math.floor((HF.w - 1) / st),
    h = Math.floor((HF.h - 1) / st),
    loc = new Float64Array(4);
  const cols = pwCfg.zoneColors ? pwCfg.zoneColors.value : [
    [0.05, 0.05, 0.055],
    [0.5, 0.1, 0.1],
    [0.105, 0.165, 0.042],
    [0.34, 0.3, 0.24],
    [0.08, 0.12, 0.035],
    [0.07, 0.07, 0.075],
    [0.3, 0.3, 0.3],
  ];
  const mb = new MeshBuilder(1 << 18);
  mb.mat(5);
  for (let j = 0; j <= h; j++)
    for (let i = 0; i <= w; i++) {
      const x = HF.x0 + i * st,
        z = HF.z0 + j * st,
        y = hfAt(x, z);
      const nx = hfAt(x - 1, z) - hfAt(x + 1, z),
        nz = hfAt(x, z - 1) - hfAt(x, z + 1);
      let c = cols[4];
      if (trackFarDist(x, z) < 70) {
        trackLocate(x, z, -1, loc);
        c = cols[zoneAt(loc[2], loc[3], loc[1])];
      }
      mb.color(c[0], c[1], c[2]);
      mb.v(x, y + (c === cols[0] ? 0.3 : 0), z, nx, 2, nz, x, z);
    }
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const a = j * (w + 1) + i;
      mb.quadI(a, a + w + 1, a + w + 2, a + 1);
    }
  set.add(mb.upload(), 0, 7);
}
function buildTestScene() {
  const set = buildTestGround();
  const mb = new MeshBuilder();
  const gl = new GlassSet();
  R.transparents.push(gl);
  const g = new MeshBuilder();
  g.mat(0).color(0.75, 0.9, 0.85);
  g.quad(-1, 0, 4, 1, 0, 4, 1, 1.5, 4, -1, 1.5, 4);
  gl.add_(g.upload(), 0);
  mb.mat(0).color(0.7, 0.2, 0.15);
  mb.box(0, 0.5, 0, 1, 1, 1);
  mb.mat(2).color(0.35, 0.55, 0.75);
  mb.rbox(2.5, 0.6, 0, 1.6, 1.2, 1.2, 0.3, 6);
  mb.mat(1).color(0.9, 0.9, 0.92);
  mb.cyl(-2.5, 0, 0, 0.5, 1.6, 0.3, 32, true, true);
  mb.mat(0).color(0.8, 0.8, 0.8);
  mb.tube(
    [
      [-4, 0.2, 2],
      [-2, 1.2, 2.5],
      [0, 0.4, 3],
      [2, 1.5, 2.5],
      [4, 0.3, 2],
    ],
    0.06,
    12,
  );
  mb.mat(0).color(0.3, 0.6, 0.2);
  for (let i = 0; i < 40; i++) {
    const a = i * 2.4,
      r = 8 + i * 1.5;
    mb.cyl(
      Math.cos(a) * r,
      0,
      Math.sin(a) * r,
      0.3,
      6 + (i % 5),
      0.2,
      10,
      false,
      true,
    );
  }
  mb.mat(3).color(1, 0.2, 0.1);
  mb.box(0, 1.2, 0, 0.3, 0.3, 0.3);
  set.add(mb.upload(), 0, 7);
}
async function main() {
  try {
    await loadManifests();

    const directPlay =
      (typeof Q !== "undefined" && Q.get("play") === "1") ||
      GAME.capture ||
      (typeof Q !== "undefined" && Q.get("scene"));

    // Fase 1: Si hay UI y no es arranque directo (?play=1 / captura / ?scene=),
    // mostrar el menú al instante sin descargar ningún coche ni circuito.
    if (GAME.ui && !directPlay) {
      setMsg("");
      uiInit();
      return;
    }

    // Fase 2: Arranque directo (o sin UI)
    await bootSimulation(false);
  } catch (e) {
    setMsg("Error: " + e.message);
    globalThis.Logger?.error(e);
    GAME.error = e.message;
  }
}
let _lastT = 0;
function rafLoop(t) {
  if (GAME.minFrameMs > 0 && _lastT && t - _lastT < GAME.minFrameMs) {
    requestAnimationFrame(rafLoop);
    return;
  } // Bloqueo a 60 Hz en monitores de alta frecuencia
  if (GAME.ui && uiFrame()) {
    if (
      typeof SHOWROOM !== "undefined" &&
      SHOWROOM.active &&
      GAME.ready &&
      typeof showroomTickAndRender === "function"
    ) {
      const sDt = _lastT ? Math.min(0.05, Math.max(0.001, (t - _lastT) / 1000)) : 1 / 60;
      _lastT = t;
      showroomTickAndRender(sDt);
    } else {
      _lastT = 0;
    }
    requestAnimationFrame(rafLoop);
    return;
  } // Menú abierto: la simulación y sonido pausan
  let dt = _lastT ? (t - _lastT) / 1000 : 1 / 60;
  RT[3] = dt * 1000;
  if (dt > 0.05) dt = 0.05;
  _lastT = t;
  if (PERF.rec) perfFrameTimes(t);
  RT[2] = dt;
  if (GAME.tick) GAME.tick(false);
  else {
    RT[1] = dt;
    RT[0] += dt;
  }
  renderFrame();
  if (GAME.ui) uiAfter();
  if (PERF.rec) perfJsTime();
  requestAnimationFrame(rafLoop);
}
// --- API de captura y verificación ---
let _cap2d = null;
window.__cap = {
  ready: () => GAME.ready,
  error: () => GAME.error || G.lastErr || null,
  cam(ex, ey, ez, tx, ty, tz, fov) {
    if (typeof GS !== "undefined") {
      GS.freeCam = true;
      GS.cut = true;
    }
    setCamera(ex, ey, ez, tx, ty, tz, fov);
  },
  // Avanza n frames con dt fijo y renderiza cada uno
  frames(n, dt) {
    dt = dt || 1 / 60;
    RT[2] = dt;
    for (let i = 0; i < n; i++) {
      if (GAME.ui && uiFrame()) continue; // Bucle de pruebas con paso fijo
      RT[3] = dt * 1000;
      if (GAME.tick) GAME.tick(true);
      else {
        RT[1] = dt;
        RT[0] += dt;
      }
      if (!this.noRender) renderFrame();
      if (GAME.ui) uiAfter();
    }
    if (this.noRender) return;
    // Copia el frame a canvas 2D para captura
    if (!_cap2d) {
      _cap2d = document.createElement("canvas");
      _cap2d.width = G.W;
      _cap2d.height = G.H;
    }
    _cap2d.getContext("2d").drawImage(G.canvas, 0, 0);
  },
  shot(type, q) {
    return _cap2d.toDataURL(type || "image/png", q);
  },
  // Aplica la pose i y prepara el frame
  pose(i) {
    poseApply(i);
    if (!_cap2d) {
      _cap2d = document.createElement("canvas");
      _cap2d.width = G.W;
      _cap2d.height = G.H;
    }
    _cap2d.getContext("2d").drawImage(G.canvas, 0, 0);
    return POSES[i].nome;
  },
  poses() {
    return POSES.map((p) => p.nome);
  },
  // Medición de intervalos entre frames
  rafLog(n) {
    const a = new Float32Array(n);
    let i = 0,
      last = 0;
    const f = (t) => {
      if (last) a[i++] = t - last;
      last = t;
      if (i < n) requestAnimationFrame(f);
      else window.__rafLog = Array.from(a);
    };
    requestAnimationFrame(f);
  },
  perfStart() {
    perfStart();
  },
  perfReport() {
    return perfReport();
  },
  restart() {
    gameRestart();
  },
  // Vista de cámaras de TV hacia la pista
  tvView(i) {
    const o = i * 4,
      p = trackPos(GS.tvData[o] - 30, 0, new Float64Array(5));
    GS.freeCam = true;
    GS.frozen = true;
    GS.cut = true;
    setCamera(
      GS.tvData[o + 1],
      GS.tvData[o + 2],
      GS.tvData[o + 3],
      p[0],
      p[1] + 0.8,
      p[2],
      0.5,
    );
    return GS.tvN;
  },
  cadencia() {
    return {
      piorVistaMs: GAME.gpuWorstMs,
      minFrameMs: GAME.minFrameMs,
      hz: GAME.minFrameMs > 0 ? 60 : "monitor",
    };
  },
  // Estado del juego para pruebas
  // Audio: procesa controles de simulación a 60 Hz
  somGravar(n) {
    SND.rec = new Int32Array(n * 16);
    SND.recN = 0;
  },
  somVolta(n) {
    this.somGravar(n);
    GS.frozen = false;
    GS.freeCam = false;
    GS.replayOn = true;
    gameRestart();
    RT[2] = 1 / 60;
    for (let i = 0; i < n; i++) GAME.tick(true);
    return SND.recN;
  },
  somRender(mix, mudoDe, pausaDe) {
    return sndOffline(
      mix === undefined ? 63 : mix,
      mudoDe === undefined ? -1 : mudoDe,
      pausaDe === undefined ? -1 : pausaDe,
    );
  },
  somPcm(i0, n) {
    const u = new Uint8Array(
      SND.pcm.buffer,
      i0 * 2,
      Math.min(n, SND.pcm.length - i0) * 2,
    );
    let s = "";
    for (let i = 0; i < u.length; i += 32768)
      s += String.fromCharCode.apply(null, u.subarray(i, i + 32768));
    return btoa(s);
  },
  somCtl() {
    return Array.from(SND.rec.subarray(0, SND.recN * 16));
  },
  // Nivel pico de audio en tiempo real
  somNivel() {
    if (!SND.node) return null;
    if (!SND.an) {
      SND.an = SND.ctx.createAnalyser();
      SND.an.fftSize = 2048;
      SND.node.connect(SND.an);
      SND.anBuf = new Float32Array(2048);
    }
    SND.an.getFloatTimeDomainData(SND.anBuf);
    let p = 0;
    for (const v of SND.anBuf) p = Math.max(p, Math.abs(v));
    return p;
  },
  // Estado de la interfaz para pruebas
  ui() {
    return {
      ligada: GAME.ui,
      estado: GAME.ui ? Object.keys(ST)[UI.st] : null,
      menu: GAME.ui && UI.el.style.display !== "none",
      painel: HUD.vis,
      stats: HUD.stats,
      mudo: SND.mute,
      som: SND.ctx ? SND.ctx.state : "nenhum",
      somOk: SND.ok,
      somVia: SND.P ? "AudioWorklet" : SND.node ? "ScriptProcessor" : null,
      tempoAudio: SND.ctx ? SND.ctx.currentTime : 0,
      pose: UI.pose,
      bench: UI.bench,
      pad: UI.padN,
      replay: GS.replayOn,
      gpuTempo: G.hasTS,
      perfOn: PERF.on,
      gpuVivo: PERF.live[0],
    };
  },
  state() {
    const V = VEH;
    return {
      rpm: V.rpm,
      thr: V.ctl[0],
      brk: V.ctl[1],
      keys: GS.keys,
      volta: LAP[3] === 1 ? V.time - LAP[0] : 0,
      ultima: LAP[1],
      melhor: LAP[2],
      voltas: V.laps,
      tempo: V.time,
      camPos: Array.from(R.cam.pos),
      camFwd: Array.from(R.cam.fwd),
      x: V.x,
      z: V.z,
      y: V.y,
      yaw: V.yaw,
      speed: Math.hypot(V.vx, V.vy),
      vx: V.vx,
      steer: V.steer,
      s: V.s,
      d: V.d,
      gear: V.gear,
      cam: GS.cam,
      lapS: V.lapS,
      off: V.offCount,
      hits: V.hits,
      tick: GS.tick60,
      zone: V.zone,
      brake: objParams(carObj().slotBody)[0],
      slip: Array.from(V.slip),
      particles: FX.pAlive,
      roll: V.roll,
      pitch: V.pitch,
      spin: V.spin[0],
    };
  },
  dbg(name, scale, alpha) {
    setDebugView(name, scale, alpha);
  },
  R,
  G,
  GAME,
  TRK: typeof TRK !== "undefined" ? TRK : null,
  GS,
  VEH,
  FX,
  RT,
  renderFrame,
  SND,
  HUD,
  UI,
  PERF,
  LAP,
  CARS,
  TRACKS,
};
main();
