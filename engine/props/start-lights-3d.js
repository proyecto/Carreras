"use strict";
// ---- engine/props/start-lights-3d.js
// Pórtico 3D oficial FIA de semáforos de salida para todos los circuitos importados.
// Se coloca automáticamente ~18 m delante de la pole position adaptándose a la anchura
// real de las barreras del circuito y se sincroniza en tiempo real con RaceDirector
// mediante el material id=18 de shaders/world-props.js (F.car2.x = luces 0..5, F.car2.y = cuenta atrás).

/**
 * Crea una textura procedural 2048x256 para la viga frontal del pórtico de salida
 * (extremos blancos ajedrezados + franja negra central con emblema y nombre del circuito).
 * @param {string} trackName Nombre del circuito activo.
 * @returns {any} Textura WebGPU lista para bindGroup o null si no hay canvas/GPU.
 */
function _createStartBannerTexture(trackName) {
  if (typeof document === "undefined" || typeof G === "undefined" || !G.dev) return null;
  const w = 2048, h = 256;
  const cvs = document.createElement("canvas");
  cvs.width = w; cvs.height = h;
  const g = cvs.getContext("2d");
  if (!g) return null;

  // Fondo negro carbón central + extremos blancos metálicos
  g.fillStyle = "#1b1d21";
  g.fillRect(0, 0, w, h);
  const endW = 210;
  g.fillStyle = "#f2f3f5";
  g.fillRect(0, 0, endW, h);
  g.fillRect(w - endW, 0, endW, h);

  // Patrón ajedrezado con acento rojo en ambos extremos blancos
  const drawEndCheckers = (ox) => {
    const s = 34;
    const cells = [[1, 0, "#1c1f24"], [0, 1, "#d92626"], [1, 2, "#1c1f24"], [2, 3, "#1c1f24"], [1, 4, "#1c1f24"], [0, 5, "#1c1f24"]];
    for (const [cx, cy, col] of cells) {
      g.fillStyle = col;
      g.fillRect(ox + 52 + cx * s, 26 + cy * s, s, s);
    }
  };
  drawEndCheckers(0);
  drawEndCheckers(w - endW);

  // Emblema + nombre del circuito en 2 líneas repetido a izquierda y derecha del semáforo
  const raw = String(trackName || "CIRCUIT").toUpperCase();
  const isSpa = raw.includes("SPA");
  const line1 = isSpa ? "CIRCUIT DE SPA" : raw.split(" ").slice(0, 2).join(" ");
  const line2 = isSpa ? "FRANCORCHAMPS" : (raw.split(" ").slice(2).join(" ") || "GRAND PRIX");

  for (const bx of [370, 1280]) {
    const sq = 22;
    const emblem = [[1, 0, "#9ea4ad"], [0, 1, "#d92626"], [1, 1, "#e8ebef"], [1, 2, "#d7dce2"], [2, 3, "#ffffff"], [1, 4, "#c5cbd3"], [0, 4, "#dfe3e8"]];
    for (const [cx, cy, col] of emblem) {
      g.fillStyle = col;
      g.fillRect(bx + cx * sq, 52 + cy * sq, sq - 1, sq - 1);
    }
    g.fillStyle = "#e6e9ee";
    g.font = "700 44px system-ui, -apple-system, sans-serif";
    g.textBaseline = "middle";
    g.fillText(line1, bx + 94, 108);
    g.fillStyle = "#9aa2ae";
    g.font = "600 34px system-ui, -apple-system, sans-serif";
    g.fillText(line2, bx + 94, 156);
  }

  // Sutil borde superior/inferior metálico
  g.fillStyle = "#2d3138";
  g.fillRect(endW, 0, w - endW * 2, 6);
  g.fillRect(endW, h - 6, w - endW * 2, 6);

  const tex = G.dev.createTexture({
    size: [w, h, 1],
    format: "rgba8unorm",
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
  });
  G.dev.queue.copyExternalImageToTexture({ source: cvs }, { texture: tex }, [w, h]);
  return tex;
}

(() => {
  function buildStartLightsGantry3D() {
    if (
      typeof TRK === "undefined" ||
      !TRK ||
      !TRK.N ||
      !TRK.L ||
      typeof trackPos !== "function" ||
      typeof MeshBuilder === "undefined" ||
      typeof MeshSet === "undefined" ||
      typeof mkFamily !== "function" ||
      typeof R === "undefined" ||
      typeof G === "undefined" ||
      !G.dev
    ) {
      return;
    }

    const _slCfg =
      typeof ConfigLoader !== "undefined"
        ? ConfigLoader.get("__CFG_ENGINE_PROPS_START_LIGHTS_3D", "../../config/engine/props/start-lights-3d.json")
        : {};
    const slV = (k, fb) =>
      typeof ConfigLoader !== "undefined" ? ConfigLoader.val(_slCfg, "startLights3d." + k, fb) : fb;

    // Posicionar el pórtico en startLightsS si el circuito define su abscisa GPS exacta
    const sGantry = Number.isFinite(TRK.startLightsS)
      ? ((TRK.startLightsS % TRK.L) + TRK.L) % TRK.L
      : ((((TRK.startS || 0) + slV("aheadOfPoleM", 18.0)) % TRK.L) + TRK.L) % TRK.L;
    const p = trackPos(sGantry, 0, new Float64Array(5));
    const cx = p[0],
      cy = p[1],
      cz = p[2],
      tx = p[3],
      tz = p[4];
    const tLen = Math.hypot(tx, tz) || 1;
    const ux = tx / tLen,
      uz = tz / tLen;
    // Normal lateral derecha (+d): (-uz, ux)
    const rx = -uz,
      rz = ux;

    // Anchura real de la recta en el punto del pórtico para apoyar pilares fuera de las barreras
    const idx = Math.floor(sGantry / (TRK.ds || 3.0)) % TRK.N;
    const rawL =
      TRK.barL && TRK.barL[idx] > 2.5 ? TRK.barL[idx] : TRK.hw || 6.5;
    const rawR =
      TRK.barR && TRK.barR[idx] > 2.5 ? TRK.barR[idx] : TRK.hw || 6.5;
    const leftSpan = Math.min(slV("maxSpanM", 22), Math.max(slV("minSpanM", 5.2), rawL + slV("barrierClearanceM", 0.85)));
    const rightSpan = Math.min(slV("maxSpanM", 22), Math.max(slV("minSpanM", 5.2), rawR + slV("barrierClearanceM", 0.85)));

    // Transformación local del pórtico:
    // +X local = dirección de marcha (ux, 0, uz), +Y local = arriba, +Z local = derecha (rx, 0, rz)
    const M = m4();
    M[0] = ux; M[1] = 0; M[2] = uz; M[3] = 0;
    M[4] = 0;  M[5] = 1; M[6] = 0;  M[7] = 0;
    M[8] = rx; M[9] = 0; M[10] = rz; M[11] = 0;
    M[12] = cx; M[13] = cy; M[14] = cz; M[15] = 1;

    const mb = new MeshBuilder(2048);
    mb.push(M);

    const bridgeY = 5.35;
    const bridgeH = 1.95;
    const towerH = bridgeY + bridgeH + 0.15;
    const spanW = leftSpan + rightSpan;
    const spanMidZ = (rightSpan - leftSpan) * 0.5;

    // 1. Pilares laterales en acero galvanizado blanco/gris + zapatas de hormigón
    for (const sideZ of [-leftSpan, rightSpan]) {
      mb.mat(3, 0, 0, 0);
      mb.color(0.76, 0.77, 0.78, 1);
      mb.box(0, 0.45, sideZ, 1.1, 0.9, 0.9);

      mb.mat(1, 0, 0, 0);
      mb.color(0.84, 0.86, 0.88, 1);
      mb.box(-0.28, towerH * 0.5, sideZ, 0.18, towerH, 0.18);
      mb.box(0.28, towerH * 0.5, sideZ, 0.18, towerH, 0.18);
      for (let h = 1.2; h <= towerH - 0.4; h += 1.2) {
        mb.box(0, h, sideZ, 0.68, 0.1, 0.14);
      }
    }

    // 2. Viga puente superior: carcasa trasera oscura + marcos metálicos blancos + cámara domo + reloj digital derecho
    mb.mat(2, 140, 45, 0);
    mb.color(0.11, 0.12, 0.14, 1);
    mb.box(0.12, bridgeY + bridgeH * 0.5, spanMidZ, 0.52, bridgeH, spanW + 0.4);
    mb.mat(1, 0, 0, 0);
    mb.color(0.86, 0.88, 0.90, 1);
    mb.box(0, bridgeY - 0.08, spanMidZ, 0.72, 0.14, spanW + 0.5);
    mb.box(0, bridgeY + bridgeH + 0.07, spanMidZ, 0.72, 0.14, spanW + 0.5);
    // Cámara domo en poste superior izquierdo
    mb.cyl(-leftSpan * 0.96, towerH, 0, 0.04, towerH + 0.75, 0.04, 6, true, true);
    // Reloj digital oscuro colgando bajo el extremo derecho (sobre el pit wall)
    mb.mat(2, 140, 45, 0);
    mb.color(0.12, 0.13, 0.15, 1);
    mb.box(-0.18, bridgeY - 0.48, rightSpan - 1.9, 0.24, 0.62, 2.55);

    // 3. Semáforo FIA central colgando bajo la viga negra (5 columnas de luces LED sincronizadas con RaceDirector)
    const podCenterZ = Math.max(
      -leftSpan + 2.8,
      Math.min(rightSpan - 2.8, TRK.startD ? TRK.startD * 0.35 : 0),
    );
    const podSpacing = 0.48;
    const podY = bridgeY - 0.22;
    const podW = 0.44;
    const podH = 1.28;
    const podD = 0.36;

    mb.mat(2, 115, 76, 0);
    mb.color(0.08, 0.085, 0.095, 1);
    mb.box(-0.22, podY, podCenterZ, podD, podH + 0.1, podSpacing * 5 + 0.24);

    for (let col = 1; col <= 5; col++) {
      const pz = podCenterZ + (col - 3) * podSpacing;
      mb.mat(2, 140, 45, 0);
      mb.color(0.055, 0.06, 0.068, 1);
      mb.box(-0.24, podY, pz, podD, podH, podW);
      mb.box(-0.24 - podD * 0.5 - 0.10, podY + podH * 0.5 - 0.03, pz, 0.20, 0.05, podW + 0.02);

      // 2 pares de ópticas LED rojas FIA (material id = 18, matB = col 1..5)
      const lensX = -0.24 - podD * 0.5 - 0.025;
      const lensOffsets = [
        [0.34, -0.09],
        [0.34, 0.09],
        [-0.08, -0.09],
        [-0.08, 0.09],
      ];
      mb.mat(18, 0, col, 0);
      mb.color(1.0, 0.06, 0.02, 1.0);
      for (const [dy, dz] of lensOffsets) {
        mb.box(lensX, podY + dy, pz + dz, 0.05, 0.16, 0.16);
      }
    }

    mb.pop();

    // 3b. Panel frontal texturizado del pórtico (extremos blancos ajedrezados + franja negra con nombre del circuito)
    const mbBan = new MeshBuilder(64);
    mbBan.push(M);
    mbBan.mat(0, 190, 0, 0).color(1, 1, 1, 1);
    const xF = -0.16, yB0 = bridgeY, yB1 = bridgeY + bridgeH;
    const zL = -leftSpan - 0.2, zR = rightSpan + 0.2;
    const i0 = mbBan.v(xF, yB0, zL, -1, 0, 0, 0, 1);
    const i1 = mbBan.v(xF, yB0, zR, -1, 0, 0, 1, 1);
    const i2 = mbBan.v(xF, yB1, zR, -1, 0, 0, 1, 0);
    const i3 = mbBan.v(xF, yB1, zL, -1, 0, 0, 0, 0);
    mbBan.tri(i0, i1, i2);
    mbBan.tri(i0, i2, i3);
    mbBan.pop();

    // 4. En carreras nocturnas, añadir torres de focos LED a lo largo de todo el circuito
    const isNight = !!(
      (typeof GAME !== "undefined" && GAME.night) ||
      (typeof window !== "undefined" && window.__nightMode)
    );
    if (isNight) {
      const lampStep = Math.max(95, Math.min(180, TRK.L / 26));
      const lp = new Float64Array(5);
      const Lm = m4();
      let sideToggle = 1;
      for (let sL = 35; sL < TRK.L - 30; sL += lampStep) {
        trackPos(sL, 0, lp);
        const lLen = Math.hypot(lp[3], lp[4]) || 1;
        const lux = lp[3] / lLen,
          luz = lp[4] / lLen;
        const lrx = -luz,
          lrz = lux;
        const lIdx = Math.floor(sL / (TRK.ds || 3.0)) % TRK.N;
        const edge =
          sideToggle > 0
            ? (TRK.barR && TRK.barR[lIdx] > 2.5 ? TRK.barR[lIdx] : TRK.hw || 6.5) + 1.4
            : -((TRK.barL && TRK.barL[lIdx] > 2.5 ? TRK.barL[lIdx] : TRK.hw || 6.5) + 1.4);
        Lm[0] = lux; Lm[1] = 0; Lm[2] = luz; Lm[3] = 0;
        Lm[4] = 0;   Lm[5] = 1; Lm[6] = 0;   Lm[7] = 0;
        Lm[8] = lrx; Lm[9] = 0; Lm[10] = lrz; Lm[11] = 0;
        Lm[12] = lp[0] + lrx * edge;
        Lm[13] = lp[1];
        Lm[14] = lp[2] + lrz * edge;
        Lm[15] = 1;

        const armDir = -sideToggle;
        mb.push(Lm);
        // Mástil metálico alto (10.5 m) y brazo volado hacia la pista
        mb.mat(1, 0, 0, 0);
        mb.color(0.45, 0.48, 0.52, 1);
        mb.box(0, 5.25, 0, 0.22, 10.5, 0.22);
        mb.box(0, 10.35, armDir * 1.3, 0.16, 0.16, 2.6);
        // Carcasa del proyector LED
        mb.mat(2, 140, 60, 0);
        mb.color(0.08, 0.09, 0.11, 1);
        mb.box(0, 10.55, armDir * 2.4, 1.35, 0.22, 0.55);
        // Panel emisivo LED HDR orientado hacia el asfalto
        mb.mat(6, 255, 0, 0);
        mb.color(1.0, 0.96, 0.88, 1);
        mb.box(0, 10.4, armDir * 2.4, 1.25, 0.12, 0.48);
        mb.pop();
        sideToggle = -sideToggle;
      }
    }

    const mesh = mb.upload();
    if (!mesh || !mesh.count) return;

    const fam =
      R.families.ac_start_gantry ||
      mkFamily("ac_start_gantry", { src: "mat_props", cull: "none" });
    const set = new MeshSet(fam);
    set.add(mesh, 0, 7, 650);

    let bg3 = null;
    R.drawables.push({
      draw(pass, ctx) {
        if (!fam.bgl3) return;
        if (!bg3) {
          const wt =
            typeof ACGlbRuntime !== "undefined" && ACGlbRuntime.getWhiteTexture
              ? ACGlbRuntime.getWhiteTexture()
              : null;
          if (!wt) return;
          bg3 = G.dev.createBindGroup({
            layout: fam.bgl3,
            entries: [{ binding: 0, resource: wt.createView() }],
          });
        }
        pass.setBindGroup(3, bg3);
        set.draw(pass, ctx);
      },
    });

    // Registrar el panel frontal texturizado del pórtico (1 draw call)
    if (mbBan.ni > 0 && typeof WGSL !== "undefined" && WGSL["mat_ac_track"]) {
      const banTex = _createStartBannerTexture(TRK.name);
      if (banTex) {
        const banFam = R.families.ac_track_opaque || mkFamily("ac_track_opaque", { src: "mat_ac_track", cull: "none" });
        const banSet = new MeshSet(banFam);
        banSet.add(mbBan.upload(), 0, 5, 700);
        let banBg3 = null;
        R.drawables.push({
          draw(pass, ctxPass) {
            if (!banFam.bgl3) return;
            if (!banBg3) {
              banBg3 = G.dev.createBindGroup({
                layout: banFam.bgl3,
                entries: [{ binding: 0, resource: banTex.createView() }],
              });
            }
            pass.setBindGroup(3, banBg3);
            banSet.draw(pass, ctxPass);
          },
        });
      }
    }
  }

  if (typeof BUILD !== "undefined") {
    BUILD.push(() => {
      const trk = typeof TRACKS !== "undefined" ? TRACKS.active : null;
      if (
        trk &&
        ((trk.models && trk.models.length) ||
          (Array.isArray(trk.points) && trk.points.length >= 3))
      ) {
        buildStartLightsGantry3D();
      }
    });
  }
  if (typeof globalThis !== "undefined") {
    globalThis.buildStartLightsGantry3D = buildStartLightsGantry3D;
  }
})();
