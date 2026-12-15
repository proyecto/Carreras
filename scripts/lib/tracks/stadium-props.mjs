"use strict";
/*
 * scripts/lib/tracks/stadium-props.mjs
 * Activos 3D reutilizables para estadios y circuitos:
 *   - Torres de focos LED orientadas hacia pista (addStadiumFloodlightTower)
 *   - Torre central de clasificación LED + 4 pantallas Jumbotron (addScoringJumbotronTower)
 *   - Vehículos de seguridad / ambulancias de pista (addSafetyVehicle)
 */

export function addStadiumFloodlightTower(
  { lightPole, gantryStart, lightGlow },
  bx,
  by,
  bz,
  tX,
  tZ,
  inX,
  inZ,
) {
  lightPole.addWorldBox(bx - 0.35, bx + 0.35, by, by + 14.2, bz - 0.35, bz + 0.35);
  gantryStart.addOrientedBox(bx + inX * 0.4, by + 11.8, by + 14.3, bz + inZ * 0.4, tX, tZ, inX, inZ, 3.2, 0.24);
  for (const fy of [12.15, 12.95, 13.75]) {
    const l0 = [bx + tX * -2.85 + inX * 0.67, by + fy, bz + tZ * -2.85 + inZ * 0.67];
    const l1 = [bx + tX * 2.85 + inX * 0.67, by + fy, bz + tZ * 2.85 + inZ * 0.67];
    const l2 = [bx + tX * 2.85 + inX * 0.67, by + fy + 0.34, bz + tZ * 2.85 + inZ * 0.67];
    const l3 = [bx + tX * -2.85 + inX * 0.67, by + fy + 0.34, bz + tZ * -2.85 + inZ * 0.67];
    lightGlow.addQuad(l0, l1, l2, l3, [inX, 0, inZ]);
  }
}

export function addScoringJumbotronTower(
  { gstandConcrete, gantryStart, towerPylon, towerJumbotron, wallAccentRed, lightPole },
  tx = 0,
  tz = 0,
) {
  gstandConcrete.addWorldBox(tx - 4.8, tx + 4.8, 0, 3.2, tz - 4.8, tz + 4.8);
  gantryStart.addWorldBox(tx - 2.4, tx + 2.4, 3.2, 43.5, tz - 2.4, tz + 2.4);

  const pW = 2.65, py0 = 3.5, py1 = 29.2;
  const pu0 = 0.005, pu1 = 0.495, pv0 = 0.505, pv1 = 0.995;
  towerPylon.addQuad([tx - pW, py0, tz + pW], [tx + pW, py0, tz + pW], [tx + pW, py1, tz + pW], [tx - pW, py1, tz + pW], [0, 0, 1], [pu0, pv1], [pu1, pv1], [pu1, pv0], [pu0, pv0]);
  towerPylon.addQuad([tx + pW, py0, tz - pW], [tx - pW, py0, tz - pW], [tx - pW, py1, tz - pW], [tx + pW, py1, tz - pW], [0, 0, -1], [pu0, pv1], [pu1, pv1], [pu1, pv0], [pu0, pv0]);
  towerPylon.addQuad([tx + pW, py0, tz + pW], [tx + pW, py0, tz - pW], [tx + pW, py1, tz - pW], [tx + pW, py1, tz + pW], [1, 0, 0], [pu0, pv1], [pu1, pv1], [pu1, pv0], [pu0, pv0]);
  towerPylon.addQuad([tx - pW, py0, tz - pW], [tx - pW, py0, tz + pW], [tx - pW, py1, tz + pW], [tx - pW, py1, tz - pW], [-1, 0, 0], [pu0, pv1], [pu1, pv1], [pu1, pv0], [pu0, pv0]);

  gantryStart.addWorldBox(tx - 9.6, tx + 9.6, 29.5, 41.5, tz - 9.6, tz + 9.6);

  const jW = 8.9, jy0 = 30.5, jy1 = 40.3, jOff = 9.66;
  const ju0 = 0.005, ju1 = 0.995, jv0 = 0.005, jv1 = 0.495;
  towerJumbotron.addQuad([tx - jW, jy0, tz + jOff], [tx + jW, jy0, tz + jOff], [tx + jW, jy1, tz + jOff], [tx - jW, jy1, tz + jOff], [0, 0, 1], [ju0, jv1], [ju1, jv1], [ju1, jv0], [ju0, jv0]);
  towerJumbotron.addQuad([tx + jW, jy0, tz - jOff], [tx - jW, jy0, tz - jOff], [tx - jW, jy1, tz - jOff], [tx + jW, jy1, tz - jOff], [0, 0, -1], [ju0, jv1], [ju1, jv1], [ju1, jv0], [ju0, jv0]);
  towerJumbotron.addQuad([tx + jOff, jy0, tz + jW], [tx + jOff, jy0, tz - jW], [tx + jOff, jy1, tz - jW], [tx + jOff, jy1, tz + jW], [1, 0, 0], [ju0, jv1], [ju1, jv1], [ju1, jv0], [ju0, jv0]);
  towerJumbotron.addQuad([tx - jOff, jy0, tz - jW], [tx - jOff, jy0, tz + jW], [tx - jOff, jy1, tz + jW], [tx - jOff, jy1, tz - jW], [-1, 0, 0], [ju0, jv1], [ju1, jv1], [ju1, jv0], [ju0, jv0]);

  wallAccentRed.addWorldBox(tx - 9.85, tx + 9.85, 40.8, 41.7, tz - 9.85, tz + 9.85);
  lightPole.addWorldBox(tx - 0.22, tx + 0.22, 43.5, 51.0, tz - 0.22, tz + 0.22);
}

export function addSafetyVehicle(
  { truckTrailerWhite, wallAccentRed, truckCabDark, lightGlow },
  sx,
  sz,
) {
  truckTrailerWhite.addWorldBox(sx - 4.2, sx + 4.2, 0.55, 2.7, sz - 1.25, sz + 1.25);
  wallAccentRed.addWorldBox(sx - 4.25, sx + 4.25, 1.45, 1.85, sz - 1.28, sz + 1.28);
  truckCabDark.addWorldBox(sx - 3.9, sx + 3.9, 0.0, 0.65, sz - 1.2, sz + 1.2);
  lightGlow.addWorldBox(sx - 0.5, sx + 0.5, 2.7, 2.95, sz - 0.7, sz + 0.7);
}
