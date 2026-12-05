"use strict";
(globalThis.UrbanContainmentBuilders ||= {}).perimeter = function (state) {
  const { mb, md, S1, S2, nSegs, dS, getWallD, P, REG, colorFn, th } = state;
  if (md) {
    for (const side of [-1, 1]) {
      let i0MB = mb.ni,
        j0MD = md.ni,
        count = 0;
      const flushWall = () => {
        if (count > 0) {
          if (S1) S1.add(mb, i0MB, 3, 750);
          if (S2) S2.add(md, j0MD, 7, 950);
          i0MB = mb.ni;
          j0MD = md.ni;
          count = 0;
        }
      };

      for (let st = 0; st < nSegs; st++) {
        const s0 = st * dS,
          s1 = (st + 1) * dS;
        const d0 = getWallD(s0, side),
          d1 = getWallD(s1, side);
        const p0 = P(s0, d0),
          p1 = P(s1, d1);

        const dx = p1[0] - p0[0],
          dz = p1[2] - p0[2];
        const segLen = Math.hypot(dx, dz);
        if (segLen < 1e-3) continue;

        const tx = dx / segLen,
          tz = dz / segLen;
        const inX = tz * side,
          inZ = -tx * side;
        const outX = -inX,
          outZ = -inZ;

        const x0 = p0[0],
          y0 = p0[1],
          z0 = p0[2];
        const x1 = p1[0],
          y1 = p1[1],
          z1 = p1[2];
        const x0_t = p0[0],
          y0_t = p0[1] + 1.0,
          z0_t = p0[2];
        const x1_t = p1[0],
          y1_t = p1[1] + 1.0,
          z1_t = p1[2];

        const x0_tb = x0_t + outX * th,
          y0_tb = y0_t,
          z0_tb = z0_t + outZ * th;
        const x1_tb = x1_t + outX * th,
          y1_tb = y1_t,
          z1_tb = z1_t + outZ * th;
        const x0_bb = x0 + outX * th,
          y0_bb = y0 - 0.25,
          z0_bb = z0 + outZ * th;
        const x1_bb = x1 + outX * th,
          y1_bb = y1 - 0.25,
          z1_bb = z1 + outZ * th;

        // Cara frontal de hormigón del muro Jersey
        mb.mat(2, 90, 80);
        colorFn(mb, 0.74, 0.75, 0.77);
        if (side < 0) {
          mb.quad(
            x0,
            y0 - 0.25,
            z0,
            x1,
            y1 - 0.25,
            z1,
            x1_t,
            y1_t,
            z1_t,
            x0_t,
            y0_t,
            z0_t,
            0,
            0,
            segLen,
            1.25,
          );
        } else {
          mb.quad(
            x1,
            y1 - 0.25,
            z1,
            x0,
            y0 - 0.25,
            z0,
            x0_t,
            y0_t,
            z0_t,
            x1_t,
            y1_t,
            z1_t,
            0,
            0,
            segLen,
            1.25,
          );
        }

        // Paneles de publicidad oficial F1
        const sponsorIdx = Math.floor(st / 4 + (side > 0 ? 6 : 0)) % 12;
        const brandKey = "b" + sponsorIdx;
        const rBan =
          REG && REG[brandKey]
            ? REG[brandKey]
            : REG && REG["b0"]
              ? REG["b0"]
              : null;
        if (rBan) {
          md.mat(7, 0, 0);
          colorFn(md, 1, 1, 1);
          const offF = 0.015;
          const bx0 = x0 + inX * offF,
            bz0 = z0 + inZ * offF;
          const bx1 = x1 + inX * offF,
            bz1 = z1 + inZ * offF;
          if (side < 0) {
            md.quad(
              bx0,
              y0 + 0.12,
              bz0,
              bx1,
              y1 + 0.12,
              bz1,
              bx1,
              y1 + 0.88,
              bz1,
              bx0,
              y0 + 0.88,
              bz0,
              rBan[0],
              rBan[3],
              rBan[2],
              rBan[1],
            );
          } else {
            md.quad(
              bx1,
              y1 + 0.12,
              bz1,
              bx0,
              y0 + 0.12,
              bz0,
              bx0,
              y0 + 0.88,
              bz0,
              bx1,
              y1 + 0.88,
              bz1,
              rBan[2],
              rBan[3],
              rBan[0],
              rBan[1],
            );
          }
        }

        // Banda reflectora amarilla
        mb.mat(11, 0, 0);
        colorFn(mb, 0.96, 0.82, 0.12);
        const yMid0 = y0 + 0.62,
          yMid1 = y1 + 0.62;
        if (side < 0) {
          mb.quad(
            x0 + inX * 0.005,
            yMid0,
            z0 + inZ * 0.005,
            x1 + inX * 0.005,
            yMid1,
            z1 + inZ * 0.005,
            x1 + inX * 0.005,
            yMid1 + 0.12,
            z1 + inZ * 0.005,
            x0 + inX * 0.005,
            yMid0 + 0.12,
            z0 + inZ * 0.005,
            0,
            0,
            segLen,
            0.12,
          );
        } else {
          mb.quad(
            x1 + inX * 0.005,
            yMid1,
            z1 + inZ * 0.005,
            x0 + inX * 0.005,
            yMid0,
            z0 + inZ * 0.005,
            x0 + inX * 0.005,
            yMid0 + 0.12,
            z0 + inZ * 0.005,
            x1 + inX * 0.005,
            yMid1 + 0.12,
            z1 + inZ * 0.005,
            0,
            0,
            segLen,
            0.12,
          );
        }

        // Coronación superior biselada
        mb.mat(2, 90, 80);
        colorFn(mb, 0.68, 0.69, 0.71);
        mb.quad(
          x0_t,
          y0_t,
          z0_t,
          x1_t,
          y1_t,
          z1_t,
          x1_tb,
          y1_tb,
          z1_tb,
          x0_tb,
          y0_tb,
          z0_tb,
          0,
          0,
          segLen,
          th,
        );

        // Cara posterior exterior
        mb.mat(2, 80, 80);
        colorFn(mb, 0.58, 0.59, 0.62);
        mb.quad(
          x1_tb,
          y1_tb,
          z1_tb,
          x0_tb,
          y0_tb,
          z0_tb,
          x0_bb,
          y0_bb,
          z0_bb,
          x1_bb,
          y1_bb,
          z1_bb,
          0,
          0,
          segLen,
          1.25,
        );

        // Postes verticales de acero negro
        mb.mat(11, 0, 0, 110);
        colorFn(mb, 0.12, 0.13, 0.15);
        mb.cyl(
          p0[0],
          p0[1] + 1.0,
          p0[2],
          0.045,
          p0[1] + 4.5,
          0.045,
          6,
          false,
          true,
        );
        const armTipX = p0[0] + inX * 0.42,
          armTipY = p0[1] + 4.65,
          armTipZ = p0[2] + inZ * 0.42;
        mb.tube(
          [
            [p0[0], p0[1] + 4.45, p0[2]],
            [armTipX, armTipY, armTipZ],
          ],
          0.035,
          5,
        );

        // Valla metálica negra FIA Catch Fencing (3,5 m)
        md.mat(7, 0, 0);
        colorFn(md, 0.12, 0.13, 0.15, 0.68);
        if (side < 0) {
          md.quad(
            x0,
            y0 + 1.0,
            z0,
            x1,
            y1 + 1.0,
            z1,
            x1,
            y1 + 4.5,
            z1,
            x0,
            y0 + 4.5,
            z0,
            0,
            0,
            segLen,
            3.5,
          );
        } else {
          md.quad(
            x1,
            y1 + 1.0,
            z1,
            x0,
            y0 + 1.0,
            z0,
            x0,
            y0 + 4.5,
            z0,
            x1,
            y1 + 4.5,
            z1,
            0,
            0,
            segLen,
            3.5,
          );
        }

        // Cables tensores
        md.mat(11, 0, 0);
        colorFn(md, 0.42, 0.44, 0.46);
        for (const ch of [1.8, 2.7, 3.6, 4.4]) {
          if (side < 0) {
            md.quad(
              x0,
              y0 + ch,
              z0,
              x1,
              y1 + ch,
              z1,
              x1,
              y1 + ch + 0.03,
              z1,
              x0,
              y0 + ch + 0.03,
              z0,
              0,
              0,
              segLen,
              1,
            );
          } else {
            md.quad(
              x1,
              y1 + ch,
              z1,
              x0,
              y0 + ch,
              z0,
              x0,
              y0 + ch + 0.03,
              z0,
              x1,
              y1 + ch + 0.03,
              z1,
              0,
              0,
              segLen,
              1,
            );
          }
        }

        count++;
        if (count >= 24) flushWall();
      }
      flushWall();
    }
  }

};
if (typeof module !== "undefined" && module.exports) {
  module.exports = globalThis.UrbanContainmentBuilders.perimeter;
}
