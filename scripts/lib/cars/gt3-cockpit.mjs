"use strict";
/*
 * scripts/lib/cars/gt3-cockpit.mjs
 * Componentes reutilizables de habitáculo GT3: jaula antivuelco FIA,
 * asiento baquet de competición con orejeras HANS y volante GT3 con pantalla DDU.
 */

export function buildGt3RollCage(
  cagePrim,
  { xFront = 0.55, xMid = -0.35, xRear = -0.95, yFloor = 0.22, yRoof = 1.06, zHalf = 0.56, r = 0.022 } = {},
) {
  if (!cagePrim) return;
  // Arco principal B
  cagePrim.addTube([xMid, yFloor, -zHalf], [xMid, yRoof, -zHalf * 0.84], r, r, 8);
  cagePrim.addTube([xMid, yFloor, zHalf], [xMid, yRoof, zHalf * 0.84], r, r, 8);
  cagePrim.addTube([xMid, yRoof, -zHalf * 0.84], [xMid, yRoof, zHalf * 0.84], r, r, 8);
  // Cruz diagonal trasera
  cagePrim.addTube([xMid, yRoof, -zHalf * 0.82], [xRear, yFloor + 0.28, zHalf * 0.72], r * 0.85, r * 0.85, 8);
  cagePrim.addTube([xMid, yRoof, zHalf * 0.82], [xRear, yFloor + 0.28, -zHalf * 0.72], r * 0.85, r * 0.85, 8);
  // Barras laterales hacia pilares A y puntales traseros
  for (const s of [-1, 1]) {
    cagePrim.addTube([xMid, yRoof, s * zHalf * 0.84], [xFront, yRoof - 0.16, s * zHalf * 0.82], r * 0.9, r * 0.9, 8);
    cagePrim.addTube([xFront, yRoof - 0.16, s * zHalf * 0.82], [xFront + 0.1, yFloor, s * zHalf], r * 0.9, r * 0.9, 8);
    cagePrim.addTube([xMid, yRoof, s * zHalf * 0.82], [xRear, yFloor + 0.26, s * zHalf * 0.74], r * 0.9, r * 0.9, 8);
    cagePrim.addTube([xMid, yFloor + 0.22, s * zHalf], [xFront, yFloor + 0.34, s * zHalf], r * 0.85, r * 0.85, 8);
  }
}

export function buildGt3BucketSeat(seatPrim, accentPrim, { x = -0.22, yFloor = 0.2, z = -0.32 } = {}) {
  if (!seatPrim) return;
  // Base y respaldo inclinado
  seatPrim.addBox(x - 0.24, x + 0.24, yFloor, yFloor + 0.08, z - 0.22, z + 0.22);
  seatPrim.addBox(x - 0.32, x - 0.16, yFloor + 0.06, yFloor + 0.76, z - 0.21, z + 0.21);
  // Orejeras laterales HANS y refuerzos lumbares
  for (const s of [-1, 1]) {
    seatPrim.addBox(x - 0.28, x - 0.02, yFloor + 0.56, yFloor + 0.78, z + s * 0.19, z + s * 0.24);
    seatPrim.addBox(x - 0.24, x + 0.16, yFloor + 0.06, yFloor + 0.26, z + s * 0.20, z + s * 0.24);
  }
  if (accentPrim) {
    accentPrim.addBox(x - 0.17, x - 0.14, yFloor + 0.22, yFloor + 0.68, z - 0.12, z + 0.12);
  }
}

export function buildGt3SteeringWheel(rimPrim, screenPrim, { x = 0.24, y = 0.68, z = -0.32 } = {}) {
  if (!rimPrim) return;
  // Columna de dirección
  rimPrim.addTube([x + 0.28, y + 0.06, z], [x, y, z], 0.024, 0.02, 10);
  // Aro mariposa GT3 (empuñaduras laterales + puente superior/inferior)
  rimPrim.addBox(x - 0.02, x + 0.02, y - 0.09, y + 0.09, z - 0.15, z - 0.11);
  rimPrim.addBox(x - 0.02, x + 0.02, y - 0.09, y + 0.09, z + 0.11, z + 0.15);
  rimPrim.addBox(x - 0.018, x + 0.018, y + 0.04, y + 0.08, z - 0.12, z + 0.12);
  rimPrim.addBox(x - 0.018, x + 0.018, y - 0.08, y - 0.04, z - 0.12, z + 0.12);
  if (screenPrim) {
    screenPrim.addBox(x - 0.024, x - 0.015, y - 0.035, y + 0.04, z - 0.075, z + 0.075);
  }
}
