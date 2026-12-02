"use strict";
// ---- engine/props/pit-box-3d.js
// Cajón 3D de parada en boxes y líneas de entrada/salida de pitlane para todos los circuitos AC.

(() => {
  function buildPitBox3D() {
    if (
      typeof TRK === "undefined" ||
      !TRK ||
      !TRK.pit ||
      typeof TRK.pit.boxS !== "number" ||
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

    const pit = TRK.pit;
    const side = pit.side < 0 ? -1 : 1;
    const wallD = pit.wallD || 8.0;
    const laneInnerD = pit.laneInnerD || wallD;
    const outerD = pit.outerD || wallD + 12.0;
    const boxD = pit.boxD || (laneInnerD + outerD) * 0.5;
    const mb = new MeshBuilder(1024);

    // Helper: MeshBuilder.box toma (cx, cy, cz, sx, sy, sz), no (x0, y0, z0, x1, y1, z1)
    function addBounds(x0, y0, z0, x1, y1, z1) {
      mb.box(
        (x0 + x1) * 0.5,
        (y0 + y1) * 0.5,
        (z0 + z1) * 0.5,
        Math.abs(x1 - x0),
        Math.abs(y1 - y0),
        Math.abs(z1 - z0),
      );
    }

    function frameAt(s, d) {
      const p = trackPos(s, d, new Float64Array(5));
      const x = p[0],
        z = p[2],
        tx = p[3],
        tz = p[4];
      const gy = typeof hfAt === "function" ? hfAt(x, z) : p[1];
      const len = Math.hypot(tx, tz) || 1;
      const ux = tx / len,
        uz = tz / len;
      const rx = -uz,
        rz = ux;
      const M = m4();
      M[0] = ux; M[1] = 0; M[2] = uz; M[3] = 0;
      M[4] = 0;  M[5] = 1; M[6] = 0;  M[7] = 0;
      M[8] = rx; M[9] = 0; M[10] = rz; M[11] = 0;
      M[12] = x; M[13] = gy; M[14] = z; M[15] = 1;
      return M;
    }

    const _pbCfg =
      typeof ConfigLoader !== "undefined"
        ? ConfigLoader.get("__CFG_ENGINE_PROPS_PIT_BOX_3D", "../../config/engine/props/pit-box-3d.json")
        : {};
    const pbV = (k, fb) =>
      typeof ConfigLoader !== "undefined" ? ConfigLoader.val(_pbCfg, "pitBox3d." + k, fb) : fb;

    // 1) Líneas pintadas en el asfalto de entrada (laneS0) y salida (laneS1) del limitador
    const entryIn = wallD;
    const entryOut = pit.entryOuterD || outerD;
    const exitIn = laneInnerD;
    const exitOut = outerD;
    /** @type {Array<[number, number[], number, number]>} */
    const lines = [
      [pit.laneS0, pbV("entryLineColor", [0.95, 0.72, 0.08]), entryIn, entryOut],
      [pit.laneS1, pbV("exitLineColor", [0.15, 0.88, 0.35]), exitIn, exitOut],
    ];
    for (const [sLine, col, dIn, dOut] of lines) {
      const lineMidD = side * ((dIn + dOut) * 0.5);
      const lineHalfW = Math.max(1.8, (dOut - dIn) * 0.44);
      mb.push(frameAt(sLine, lineMidD));
      // Línea plana pintada sobre el asfalto (sin bloquear el paso)
      mb.mat(4, 30, 0, 140);
      mb.color(col[0], col[1], col[2], 1);
      addBounds(-0.2, 0.02, -lineHalfW, 0.2, 0.05, lineHalfW);
      // Pequeña baliza lateral pegada al muro del pitwall (fuera del carril)
      const zPost = -side * (lineHalfW + 0.15);
      mb.mat(0, 140, 80, 0);
      mb.color(0.14, 0.15, 0.17, 1);
      addBounds(-0.07, 0.0, zPost - 0.07, 0.07, 2.0, zPost + 0.07);
      mb.mat(4, 20, 0, 220);
      mb.color(col[0], col[1], col[2], 1);
      addBounds(-0.14, 1.55, zPost - 0.18, 0.14, 2.05, zPost + 0.18);
      mb.pop();
    }

    // 2) Cajón de parada del jugador pintado en el asfalto en (boxS, side * boxD)
    mb.push(frameAt(pit.boxS, side * boxD));
    const halfL = pbV("boxHalfLengthM", 3.2);
    const halfW = pbV("boxHalfWidthM", 1.65);
    const t = pbV("lineThicknessM", 0.22);
    const frontT = pbV("frontLineThicknessM", 0.32);
    const boxCol = pbV("boxColor", [1.0, 0.78, 0.08]);
    // Marco amarillo brillante plano sobre el asfalto
    mb.mat(4, 40, 0, 130);
    mb.color(boxCol[0], boxCol[1], boxCol[2], 1);
    // Línea de parada delantera (más gruesa)
    addBounds(halfL - frontT, 0.025, -halfW, halfL, 0.055, halfW);
    // Línea trasera y laterales
    addBounds(-halfL, 0.025, -halfW, -halfL + t, 0.055, halfW);
    addBounds(-halfL, 0.025, -halfW, halfL, 0.055, -halfW + t);
    addBounds(-halfL, 0.025, halfW - t, halfL, 0.055, halfW);

    // Poste lateral y señal luminosa "BOX" elevada en el lado del garaje (fuera de la trayectoria)
    const zSign = side * (halfW + 1.15);
    mb.mat(0, 140, 90, 0);
    mb.color(0.12, 0.13, 0.16, 1);
    addBounds(halfL - 0.07, 0.0, zSign - 0.07, halfL + 0.07, 3.1, zSign + 0.07);
    addBounds(
      halfL - 0.06,
      2.95,
      Math.min(zSign, zSign - side * 1.15),
      halfL + 0.06,
      3.1,
      Math.max(zSign, zSign - side * 1.15),
    );
    // Placa luminosa verde elevada a 2.55–2.98 m (muy por encima del coche)
    mb.mat(4, 25, 0, 235);
    mb.color(0.18, 0.95, 0.45, 1);
    addBounds(
      halfL - 0.1,
      2.55,
      Math.min(zSign - side * 0.15, zSign - side * 1.1),
      halfL + 0.1,
      2.98,
      Math.max(zSign - side * 0.15, zSign - side * 1.1),
    );
    mb.pop();

    if (!mb.ni) return;
    const fam =
      R.families.props ||
      mkFamily("props", { src: "mat_props", cull: "none" });
    const ms = new MeshSet(fam);
    ms.add(mb.upload(), 0, 7, 1200);
    R.drawables.push(ms);
  }

  if (typeof BUILD !== "undefined") {
    BUILD.push(() => {
      buildPitBox3D();
    });
  }
})();
