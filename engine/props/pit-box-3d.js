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
    const outerD = pit.outerD || wallD + 12.0;
    const boxD = pit.boxD || (wallD + outerD) * 0.5;
    const mb = new MeshBuilder(1024);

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

    // 1) Líneas de entrada (laneS0) y salida (laneS1) del limitador de velocidad
    const laneMidD = side * ((wallD + outerD) * 0.5);
    const laneHalfW = Math.max(2.5, (outerD - wallD) * 0.45);
    for (const [sLine, col] of [
      [pit.laneS0, [0.95, 0.72, 0.08]],
      [pit.laneS1, [0.15, 0.88, 0.35]],
    ]) {
      mb.push(frameAt(sLine, laneMidD));
      mb.mat(4, 30, 0, 140);
      mb.color(col[0], col[1], col[2], 1);
      mb.box(-0.22, 0.02, -laneHalfW, 0.22, 0.055, laneHalfW);
      // Baliza luminosa vertical en el lado del pitwall
      const zPost = -side * (laneHalfW - 0.3);
      mb.mat(0, 140, 80, 0);
      mb.color(0.14, 0.15, 0.17, 1);
      mb.box(-0.08, 0.0, zPost - 0.08, 0.08, 2.2, zPost + 0.08);
      mb.mat(4, 20, 0, 220);
      mb.color(col[0], col[1], col[2], 1);
      mb.box(-0.18, 1.65, zPost - 0.22, 0.18, 2.25, zPost + 0.22);
      mb.pop();
    }

    // 2) Cajón de parada del jugador en (boxS, side * boxD)
    mb.push(frameAt(pit.boxS, side * boxD));
    const halfL = 3.2;
    const halfW = 1.65;
    const t = 0.22;
    // Marco amarillo brillante del cajón sobre el asfalto
    mb.mat(4, 40, 0, 130);
    mb.color(1.0, 0.78, 0.08, 1);
    // Línea de parada delantera (más gruesa)
    mb.box(halfL - 0.32, 0.025, -halfW, halfL, 0.06, halfW);
    // Línea trasera y laterales
    mb.box(-halfL, 0.025, -halfW, -halfL + t, 0.06, halfW);
    mb.box(-halfL, 0.025, -halfW, halfL, 0.06, -halfW + t);
    mb.box(-halfL, 0.025, halfW - t, halfL, 0.06, halfW);

    // Pórtico / señal luminosa "BOX" en el lado del garaje para localizarlo de lejos
    const zSign = side * (halfW + 0.95);
    mb.mat(0, 140, 90, 0);
    mb.color(0.12, 0.13, 0.16, 1);
    mb.box(halfL - 0.12, 0.0, zSign - 0.07, halfL + 0.04, 2.9, zSign + 0.07);
    mb.box(halfL - 0.12, 2.75, zSign - side * 1.1, halfL + 0.04, 2.92, zSign + 0.07);
    // Placa luminosa ámbar/verde suspendida sobre el cajón
    mb.mat(4, 25, 0, 235);
    mb.color(0.18, 0.95, 0.45, 1);
    mb.box(halfL - 0.22, 2.35, zSign - side * 1.15, halfL + 0.14, 2.82, zSign - side * 0.15);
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
