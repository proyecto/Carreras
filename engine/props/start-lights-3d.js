"use strict";
// ---- engine/props/start-lights-3d.js
// Pórtico 3D oficial FIA de semáforos de salida para todos los circuitos importados.
// Se coloca automáticamente ~18 m delante de la pole position adaptándose a la anchura
// real de las barreras del circuito y se sincroniza en tiempo real con RaceDirector
// mediante el material id=18 de shaders/world-props.js (F.car2.x = luces 0..5, F.car2.y = cuenta atrás).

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

    // Posicionar el pórtico 18 m por delante del cajón de pole position (visible desde cabina, capó y chase)
    const sGantry =
      ((((TRK.startS || 0) + 18.0) % TRK.L) + TRK.L) % TRK.L;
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
    const leftSpan = Math.min(22, Math.max(5.2, rawL + 0.85));
    const rightSpan = Math.min(22, Math.max(5.2, rawR + 0.85));

    // Transformación local del pórtico:
    // +X local = dirección de marcha (ux, 0, uz), +Y local = arriba, +Z local = derecha (rx, 0, rz)
    const M = m4();
    M[0] = ux; M[1] = 0; M[2] = uz; M[3] = 0;
    M[4] = 0;  M[5] = 1; M[6] = 0;  M[7] = 0;
    M[8] = rx; M[9] = 0; M[10] = rz; M[11] = 0;
    M[12] = cx; M[13] = cy; M[14] = cz; M[15] = 1;

    const mb = new MeshBuilder(2048);
    mb.push(M);

    const bridgeY = 5.45;
    const bridgeH = 0.72;
    const towerH = bridgeY + bridgeH;
    const spanW = leftSpan + rightSpan;
    const spanMidZ = (rightSpan - leftSpan) * 0.5;

    // 1. Pilares laterales en acero galvanizado + zapatas de hormigón
    for (const sideZ of [-leftSpan, rightSpan]) {
      mb.mat(3, 0, 0, 0);
      mb.color(0.42, 0.42, 0.4, 1);
      mb.box(0, 0.35, sideZ, 1.1, 0.7, 0.9);

      mb.mat(1, 0, 0, 0);
      mb.color(0.55, 0.58, 0.62, 1);
      mb.box(-0.28, towerH * 0.5, sideZ, 0.18, towerH, 0.18);
      mb.box(0.28, towerH * 0.5, sideZ, 0.18, towerH, 0.18);
      // Travesaños horizontales de la torre
      for (let h = 1.2; h <= towerH - 0.4; h += 1.2) {
        mb.box(0, h, sideZ, 0.68, 0.1, 0.14);
      }
    }

    // 2. Viga puente superior de celosía metálica cruzando la pista
    mb.mat(1, 0, 0, 0);
    mb.color(0.56, 0.59, 0.64, 1);
    mb.box(-0.28, bridgeY, spanMidZ, 0.16, 0.16, spanW);
    mb.box(0.28, bridgeY, spanMidZ, 0.16, 0.16, spanW);
    mb.box(-0.28, bridgeY + bridgeH, spanMidZ, 0.16, 0.16, spanW);
    mb.box(0.28, bridgeY + bridgeH, spanMidZ, 0.16, 0.16, spanW);
    const nBays = Math.max(6, Math.round(spanW / 2.2));
    for (let i = 0; i <= nBays; i++) {
      const zBay = -leftSpan + (i / nBays) * spanW;
      mb.box(-0.28, bridgeY + bridgeH * 0.5, zBay, 0.1, bridgeH, 0.1);
      mb.box(0.28, bridgeY + bridgeH * 0.5, zBay, 0.1, bridgeH, 0.1);
      mb.box(0, bridgeY, zBay, 0.64, 0.1, 0.1);
      mb.box(0, bridgeY + bridgeH, zBay, 0.64, 0.1, 0.1);
    }

    // 3. Barra de soporte y 5 carcasas de semáforo FIA orientadas hacia la parrilla (-X)
    const podCenterZ = Math.max(
      -leftSpan + 2.8,
      Math.min(rightSpan - 2.8, TRK.startD ? TRK.startD * 0.35 : 0),
    );
    const podSpacing = 0.92;
    const podY = 4.45;
    const podW = 0.54;
    const podH = 1.12;
    const podD = 0.32;

    mb.mat(2, 115, 76, 0);
    mb.color(0.08, 0.085, 0.095, 1);
    mb.box(0, bridgeY - 0.28, podCenterZ, 0.18, 0.56, podSpacing * 4 + 0.9);

    for (let col = 1; col <= 5; col++) {
      const pz = podCenterZ + (col - 3) * podSpacing;

      // Carcasa negro mate + visera superior antireflejo
      mb.mat(2, 140, 45, 0);
      mb.color(0.055, 0.06, 0.068, 1);
      mb.box(0, podY, pz, podD, podH, podW);
      // Visera frontal superior (-X)
      mb.box(-podD * 0.5 - 0.14, podY + podH * 0.5 - 0.03, pz, 0.28, 0.05, podW + 0.04);
      // Viseras laterales de cada columna
      mb.box(-podD * 0.5 - 0.1, podY, pz - podW * 0.5 - 0.02, 0.2, podH, 0.04);
      mb.box(-podD * 0.5 - 0.1, podY, pz + podW * 0.5 + 0.02, 0.2, podH, 0.04);

      // 2 pares de ópticas LED rojas FIA (material id = 18, matB = col 1..5)
      // Colocadas en la cara frontal (-X) mirando hacia los coches en parrilla
      const lensX = -podD * 0.5 - 0.025;
      const lensOffsets = [
        [0.3, -0.11],
        [0.3, 0.11],
        [-0.08, -0.11],
        [-0.08, 0.11],
      ];
      mb.mat(18, 0, col, 0);
      mb.color(1.0, 0.06, 0.02, 1.0);
      for (const [dy, dz] of lensOffsets) {
        mb.box(lensX, podY + dy, pz + dz, 0.05, 0.19, 0.19);
      }
    }

    mb.pop();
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
  }

  if (typeof BUILD !== "undefined") {
    BUILD.push(() => {
      const trk = typeof TRACKS !== "undefined" ? TRACKS.active : null;
      if (trk && trk.models && trk.models.length) {
        buildStartLightsGantry3D();
      }
    });
  }
  if (typeof globalThis !== "undefined") {
    globalThis.buildStartLightsGantry3D = buildStartLightsGantry3D;
  }
})();
