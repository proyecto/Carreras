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

    // 2) Cajones de parada pintados en el asfalto para CADA coche/box del pit lane
    const halfL = pbV("boxHalfLengthM", 3.2);
    const halfW = pbV("boxHalfWidthM", 1.65);
    const t = pbV("lineThicknessM", 0.22);
    const frontT = pbV("frontLineThicknessM", 0.32);
    const playerBoxCol = pbV("boxColor", [1.0, 0.78, 0.08]);
    const rivalBoxCol = pbV("rivalBoxColor", [0.88, 0.88, 0.84]);
    const trkLen = TRK.L || (TRK.N && TRK.ds ? TRK.N * TRK.ds : 4000);
    const normS = (sVal) => ((sVal % trkLen) + trkLen) % trkLen;
    const circDist = (a, b) => {
      let d = normS(b) - normS(a);
      if (d > trkLen * 0.5) d -= trkLen;
      if (d < -trkLen * 0.5) d += trkLen;
      return Math.abs(d);
    };

    const drawStallBox = (sStall, dStallSigned, isPlayer) => {
      mb.push(frameAt(sStall, dStallSigned));
      const col = isPlayer ? playerBoxCol : rivalBoxCol;
      mb.mat(4, isPlayer ? 40 : 120, 0, isPlayer ? 130 : 35);
      mb.color(col[0], col[1], col[2], 1);
      // Línea de parada delantera (más gruesa) + marcas laterales de rueda delantera
      addBounds(halfL - frontT, 0.035, -halfW, halfL, 0.065, halfW);
      addBounds(halfL - 1.35, 0.035, -halfW - 0.28, halfL - 1.05, 0.065, -halfW);
      addBounds(halfL - 1.35, 0.035, halfW, halfL - 1.05, 0.065, halfW + 0.28);
      // Línea trasera y laterales
      addBounds(-halfL, 0.035, -halfW, -halfL + t, 0.065, halfW);
      addBounds(-halfL, 0.035, -halfW, halfL, 0.065, -halfW + t);
      addBounds(-halfL, 0.035, halfW - t, halfL, 0.065, halfW);

      // Poste lateral en el lado del garaje (señal verde luminosa para el jugador; placa discreta para rivales)
      const zSign = side * (halfW + 1.15);
      mb.mat(0, 140, 90, 0);
      mb.color(0.12, 0.13, 0.16, 1);
      addBounds(halfL - 0.07, 0.0, zSign - 0.07, halfL + 0.07, isPlayer ? 3.1 : 2.65, zSign + 0.07);
      if (isPlayer) {
        addBounds(
          halfL - 0.06,
          2.95,
          Math.min(zSign, zSign - side * 1.15),
          halfL + 0.06,
          3.1,
          Math.max(zSign, zSign - side * 1.15),
        );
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
      } else {
        mb.mat(0, 160, 20, 0);
        mb.color(0.86, 0.86, 0.84, 1);
        addBounds(
          halfL - 0.06,
          2.25,
          Math.min(zSign - side * 0.1, zSign - side * 0.65),
          halfL + 0.06,
          2.62,
          Math.max(zSign - side * 0.1, zSign - side * 0.65),
        );
      }
      mb.pop();
    };

    // Dibujar primero la plaza del jugador y después todas las plazas de equipo/rivales
    drawStallBox(pit.boxS, side * boxD, true);
    const totalBoxes =
      typeof pit.boxCount === "number" && pit.boxCount > 0 ? Math.min(24, pit.boxCount) : 15;
    for (let b = 0; b < totalBoxes; b++) {
      let sStall;
      let dStall = side * boxD;
      if (typeof PitGeometry !== "undefined" && typeof PitGeometry.getTeamStall === "function") {
        const st = PitGeometry.getTeamStall(b, TRK);
        if (!st) continue;
        sStall = st.s;
        dStall = st.d;
      } else if (typeof pit.boxStartS === "number" && typeof pit.boxSpacing === "number") {
        sStall = normS(pit.boxStartS + b * pit.boxSpacing);
      } else {
        continue;
      }
      if (circDist(sStall, pit.boxS) < 4.5) continue;
      drawStallBox(sStall, dStall, false);
    }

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
