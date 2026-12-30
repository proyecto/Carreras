#!/usr/bin/env python3
"""
scripts/car-models/mclaren_720s_gt3/interior_builder.py
Modelado 3D realista de competición del habitáculo del McLaren 720S GT3 EVO:
- Monocasco MonoCage II en carbono expuesto con paneles interiores de puerta y tiradores.
- Salpicadero bajo en Alcántara curvado + columna de carbono + Bosch DDU 10 flotante con 16 LEDs.
- Consola central en cascada de carbono inclinada al piloto con 12 botones FIA retroiluminados,
  3 ruletas CNC, 2 interruptores con tapa roja, regulador mecánico de reparto de frenada y cámara.
- Jaula antivuelco FIA completa con cartelas triangulares soldadas y espuma protectora.
- Baquet envolvente halo esculpido, arnés Sabelt 6 puntos, pedalera Tilton, extintor y centralitas.
"""

from __future__ import annotations

import math
from glb_writer import MeshPart
from steering_wheel_builder import build_mclaren_steering_wheel


def _cage_arch_pt(t: float, side: float) -> tuple[float, float, float]:
    """Curva Bézier C2 suave del pilar A y arco superior de la jaula FIA (paralela al techo sin codos)."""
    p0 = (0.82, 0.700, 0.655)
    p1 = (0.44, 1.050, 0.540)
    p2 = (0.02, 1.108, 0.478)
    p3 = (-0.54, 1.058, 0.472)
    mt = 1.0 - t
    c0, c1, c2, c3 = mt * mt * mt, 3.0 * mt * mt * t, 3.0 * mt * t * t, t * t * t
    x = c0 * p0[0] + c1 * p1[0] + c2 * p2[0] + c3 * p3[0]
    y = c0 * p0[1] + c1 * p1[1] + c2 * p2[1] + c3 * p3[1]
    hw = c0 * p0[2] + c1 * p1[2] + c2 * p2[2] + c3 * p3[2]
    return x, y, side * hw


def _build_monocage_and_rollcage(
    carbon: MeshPart,
    cage: MeshPart,
    trim: MeshPart,
    harness: MeshPart,
) -> None:
    """Monocasco MonoCage II, paneles de puerta carbono con tiradores y jaula FIA con cartelas."""
    # Piso plano carbono, túnel central elevado y mamparo trasero del motor
    carbon.add_box(-0.08, 0.145, 0.0, 1.72, 0.038, 1.44)
    carbon.add_box(0.02, 0.31, 0.0, 1.46, 0.30, 0.22)
    carbon.add_box(-0.68, 0.56, 0.0, 0.05, 0.80, 1.40)

    # Umbrales altos MonoCage II + paneles interiores de puerta carbono + lazos tiradores FIA
    for side in (-1.0, 1.0):
        carbon.add_box(0.05, 0.31, side * 0.70, 1.42, 0.28, 0.10)
        carbon.add_box(0.08, 0.58, side * 0.72, 1.24, 0.34, 0.024)
        harness.add_tube([
            (0.26, 0.62, side * 0.70),
            (0.20, 0.55, side * 0.67),
            (0.14, 0.62, side * 0.70),
        ], 0.009, 6)  # Tirador textil rojo de puerta GT3

    # Arco principal FIA (Main Hoop) + diagonal + barra de arneses
    cage.add_tube([
        (-0.58, 0.20, -0.66), (-0.56, 0.72, -0.64), (-0.52, 1.06, -0.49),
        (-0.52, 1.08, 0.0), (-0.52, 1.06, 0.49), (-0.56, 0.72, 0.64), (-0.58, 0.20, 0.66),
    ], 0.022, 10)
    cage.add_tube([(-0.52, 1.05, -0.47), (-0.56, 0.24, 0.60)], 0.019, 8)
    cage.add_tube([(-0.56, 0.61, -0.62), (-0.56, 0.61, 0.62)], 0.019, 8)

    # Piernas delanteras curvadas (curva suave paralela al parabrisas/techo), barras en X y tirantes
    for side in (-1.0, 1.0):
        leg_pts = [(0.84, 0.22, side * 0.68)]
        for i in range(13):
            leg_pts.append(_cage_arch_pt(i / 12.0, side))
        cage.add_tube(leg_pts, 0.020, 8)
        cage.add_tube([(-0.52, 1.02, side * 0.47), (-1.18, 0.62, side * 0.52)], 0.019, 8)
        cage.add_tube([(0.72, 0.28, side * 0.66), (-0.54, 0.63, side * 0.64)], 0.019, 8)
        cage.add_tube([(0.72, 0.57, side * 0.66), (-0.54, 0.26, side * 0.64)], 0.019, 8)
        # Cartela triangular soldada en unión pilar A / techo
        cage.add_extruded_poly_z([(0.44, 0.96), (0.22, 1.05), (0.28, 0.95)], side * 0.51, side * 0.53)

    cage.add_tube([(0.17, 1.080, -0.488), (0.17, 1.080, 0.488)], 0.019, 8)
    cage.add_tube([(0.17, 1.080, -0.47), (-0.52, 1.058, 0.47)], 0.017, 8)
    # Espuma protectora FIA lado piloto siguiendo exactamente la curva del techo
    foam_pts = [_cage_arch_pt(0.32 + (i / 8.0) * 0.62, -1.0) for i in range(9)]
    trim.add_tube(foam_pts, 0.028, 8)


def _build_dash_bosch_and_console(
    carbon: MeshPart,
    trim: MeshPart,
    harness: MeshPart,
    titanium: MeshPart,
    papaya: MeshPart,
    blue: MeshPart,
    led_w: MeshPart,
    led_r: MeshPart,
    mirror: MeshPart,
) -> None:
    """Salpicadero curvado en Alcántara, Bosch DDU 10 flotante con 16 LEDs y consola carbono 12 botones."""
    dz = -0.35

    # 1. Salpicadero superior ancho en Alcántara antirreflejos + fascia inferior en carbono expuesto
    dash_rings = []
    for iz in range(13):
        z = -0.74 + (1.48 * iz) / 12.0
        arch = 0.022 * math.cos((z / 0.74) * math.pi * 0.5)
        dash_rings.append([
            (0.96, 0.735 + arch, z),
            (0.72, 0.768 + arch, z),
            (0.46, 0.758 + arch, z),
            (0.41, 0.715 + arch, z),
            (0.44, 0.615, z),
            (0.90, 0.615, z),
        ])
    trim.add_loft(dash_rings, closed_u=True, closed_v=False)
    # Fascia curva de fibra de carbono expuesta bajo las dos pantallas Bosch (como en la foto real)
    carbon.add_box(0.42, 0.695, -0.24, 0.16, 0.11, 0.56, rz=0.14)

    # Caja azul Racelogic VBOX a la izquierda + tobera redonda motorsport debajo (foto real 720S GT3)
    blue.add_box(0.41, 0.752, -0.595, 0.045, 0.048, 0.115, ry=-0.26)
    trim.add_box(0.386, 0.752, -0.595, 0.008, 0.028, 0.075, ry=-0.26)
    for vz in (-0.56, 0.58):
        titanium.add_cylinder((0.45, 0.69, vz), (0.39, 0.69, vz), 0.036, 0.036, 14)
        trim.add_cylinder((0.44, 0.69, vz), (0.385, 0.69, vz), 0.029, 0.029, 12)

    # 2. Columna de dirección en carbono + DOS PANTALLAS BOSCH lado a lado (por encima del aro del volante)
    carbon.add_box(0.40, 0.715, dz, 0.24, 0.082, 0.105, rz=0.22)
    # Visera curva de carbono envolviendo la pantalla izquierda (Bosch DDU 10)
    hood_rings = []
    for k in range(9):
        u = -1.0 + (2.0 * k) / 8.0
        hz = dz + u * 0.115
        hy = 0.892 - 0.042 * (u * u)
        hood_rings.append([(0.46, hy, hz), (0.335, hy + 0.006, hz), (0.335, hy - 0.014, hz), (0.46, hy - 0.014, hz)])
    carbon.add_loft(hood_rings, closed_u=True, closed_v=False)
    # Pantalla 1 (Izquierda): Bosch Motorsport DDU 10 (estado coche, RPM, marchas, neumáticos, banderas)
    carbon.add_box(0.368, 0.832, dz, 0.022, 0.108, 0.195, rz=0.12)
    trim.add_box(0.358, 0.830, dz, 0.008, 0.080, 0.148, rz=0.12)
    for k in range(10):
        lz = dz - 0.062 + (0.124 * k) / 9.0
        lp = led_r if (k < 3 or k >= 7) else led_w
        lp.add_box(0.354, 0.878, lz, 0.004, 0.0045, 0.0085, rz=0.12)
    for sgn in (-1.0, 1.0):
        for k in range(5):
            lp = papaya if k == 0 else led_w
            lp.add_box(0.355, 0.866 - k * 0.017, dz + sgn * 0.084, 0.004, 0.004, 0.0085, rz=0.12)

    # Pantalla 2 (Derecha, pegada al DDU 10): Bosch Motorsport CAS-M3 (circuito, curvas y rivales -> centerScreen3d)
    cas_z = -0.105
    carbon.add_box(0.368, 0.832, cas_z, 0.024, 0.110, 0.215, rz=0.12)
    trim.add_box(0.356, 0.832, cas_z, 0.008, 0.084, 0.190, rz=0.12)
    for k in range(8):
        lz = cas_z - 0.056 + (0.112 * k) / 7.0
        led_w.add_box(0.354, 0.878, lz, 0.004, 0.0038, 0.008, rz=0.12)

    # Conducto negro de aireación al piloto con boquilla naranja Papaya saliendo bajo el CAS-M3 (foto real!)
    trim.add_tube([(0.40, 0.695, -0.09), (0.31, 0.680, -0.04), (0.24, 0.665, 0.01)], 0.036, 12)
    papaya.add_cylinder((0.255, 0.668, -0.002), (0.232, 0.663, 0.016), 0.039, 0.039, 14)
    trim.add_cylinder((0.252, 0.667, 0.000), (0.230, 0.662, 0.017), 0.030, 0.030, 12)

    # 3. Consola central en cascada de fibra de carbono inclinada hacia el piloto (estilo 720S GT3)
    # Panel principal inclinado 22° hacia el piloto (ry=0.32) y recostado (rz=0.38)
    carbon.add_box(0.34, 0.56, 0.05, 0.34, 0.28, 0.24, ry=0.30, rz=0.36)
    # Matriz 4x3 de 12 botones retroiluminados FIA sobresaliendo limpiamente sobre la cara de la consola
    for r in range(4):
        for c in range(3):
            bx = 0.165 + r * 0.042 + c * 0.015
            by = 0.505 + r * 0.036
            bz = -0.025 + c * 0.048
            titanium.add_cylinder((bx + 0.012, by, bz), (bx, by + 0.004, bz), 0.010, 0.0095, 8)
            bp = harness if (r == 3 and c == 2) else (papaya if c == 0 else led_w)
            bp.add_cylinder((bx, by + 0.004, bz), (bx - 0.006, by + 0.006, bz), 0.0072, 0.0068, 8)

    # Cortacorrientes maestro rojo + tapa protectora de extinción + varilla de reparto de frenada
    harness.add_cylinder((0.38, 0.67, 0.11), (0.34, 0.70, 0.11), 0.016, 0.014, 10)
    papaya.add_cylinder((0.36, 0.65, -0.03), (0.32, 0.68, -0.03), 0.013, 0.012, 10)
    titanium.add_cylinder((0.20, 0.44, -0.04), (0.12, 0.48, -0.04), 0.014, 0.018, 12)  # Regulador Brake Bias

    # Retrovisor digital de cámara trasera suspendido de la jaula con doble soporte CNC
    # Retrovisor interior panorámico GT3 estilizado con carcasa redondeada en cápsula y soporte central
    titanium.add_tube([(0.34, 1.115, 0.0), (0.355, 1.088, 0.0), (0.352, 1.062, 0.0)], 0.007, 8)
    mir_shell = []
    for mi in range(7):
        mt = mi / 6.0  # 0 = borde espejo, 1 = trasera aerodinámica redondeada
        mx = 0.336 + mt * 0.024
        s = math.sin(max(0.08, 1.0 - mt) * math.pi * 0.5) ** 0.65
        ry_m = 0.024 * s
        rz_m = 0.092 * s
        ring = []
        for mk in range(16):
            ang = (2.0 * math.pi * mk) / 16.0
            # Superelipse suave (esquinas redondeadas, nada cuadrado)
            ca, sa = math.cos(ang), math.sin(ang)
            cz = math.copysign(abs(ca) ** 0.65, ca) * rz_m
            cy = math.copysign(abs(sa) ** 0.65, sa) * ry_m
            ring.append((mx, 1.058 + cy, cz))
        mir_shell.append(ring)
    carbon.add_loft(mir_shell, closed_u=True, closed_v=False)
    # Superficie reflectante fina con las mismas esquinas redondeadas
    mir_face = [
        [(0.335, 1.058 + math.copysign(abs(math.sin(a)) ** 0.65, math.sin(a)) * 0.019, math.copysign(abs(math.cos(a)) ** 0.65, math.cos(a)) * 0.084) for a in [(2.0 * math.pi * k) / 16.0 for k in range(16)]],
        [(0.335, 1.058, 0.0)] * 16,
    ]
    mirror.add_loft(mir_face, closed_u=True, closed_v=False)


def _build_seat_pedals_and_equipment(
    carbon: MeshPart,
    trim: MeshPart,
    harness: MeshPart,
    titanium: MeshPart,
    papaya: MeshPart,
) -> None:
    """Baquet halo esculpido, arnés 6 puntos, pedalera Tilton, extintor, ECU Cosworth/Bosch y red FIA."""
    dz = -0.35
    # 1. Baquet envolvente halo de carbono (esculpido en loft, no 2 bloques)
    seat_rings = []
    seat_spine = [
        (-0.02, 0.24), (-0.16, 0.22), (-0.34, 0.24), (-0.42, 0.34),
        (-0.46, 0.52), (-0.49, 0.72), (-0.47, 0.90), (-0.44, 0.96),
    ]
    for i, (sx, sy) in enumerate(seat_spine):
        t = i / (len(seat_spine) - 1)
        bolster = 0.08 + 0.06 * math.sin(t * math.pi)
        hw = 0.22 if t < 0.75 else 0.19
        seat_rings.append([
            (sx + bolster, sy + 0.02, dz - hw),
            (sx + bolster * 0.35, sy, dz - hw * 0.72),
            (sx, sy, dz),
            (sx + bolster * 0.35, sy, dz + hw * 0.72),
            (sx + bolster, sy + 0.02, dz + hw),
        ])
    carbon.add_loft(seat_rings, closed_u=False, closed_v=False)

    # Orejeras Halo FIA + cojines Alcántara + arnés Sabelt 6 puntos con tensores CNC
    for sgn in (-1.0, 1.0):
        carbon.add_extruded_poly_z([(-0.48, 0.80), (-0.28, 0.82), (-0.30, 0.95), (-0.47, 0.95)], dz + sgn * 0.19, dz + sgn * 0.22)
        harness.add_tube([
            (-0.56, 0.61, dz + sgn * 0.11), (-0.44, 0.72, dz + sgn * 0.11),
            (-0.34, 0.44, dz + sgn * 0.08), (-0.22, 0.29, dz + sgn * 0.02),
        ], 0.020, 6)
        titanium.add_box(-0.37, 0.56, dz + sgn * 0.095, 0.018, 0.036, 0.038)  # Tensor CNC arnés
    titanium.add_cylinder((-0.22, 0.29, dz), (-0.19, 0.30, dz), 0.034, 0.034, 12)  # Hebilla camlock

    # 2. Pedalera Tilton 600-Series de aluminio mecanizado (3 pedales + bombas de freno + reposapiés)
    carbon.add_box(0.84, 0.17, dz, 0.20, 0.03, 0.36)
    for k, pz in enumerate((dz - 0.11, dz, dz + 0.11)):
        titanium.add_box(0.81, 0.28, pz, 0.018, 0.155, 0.048, rz=-0.20)
        titanium.add_cylinder((0.84, 0.18, pz), (0.82, 0.26, pz), 0.011, 0.010, 6)
        titanium.add_cylinder((0.85, 0.22, pz), (0.94, 0.22, pz), 0.014, 0.014, 8)  # Bomba maestra

    # 3. Lado copiloto: extintor FIA rojo con bridas, centralitas Bosch MS6.4 / Cosworth PDM y cableado
    harness.add_cylinder((0.26, 0.25, 0.34), (-0.18, 0.25, 0.34), 0.078, 0.078, 14)
    titanium.add_cylinder((0.26, 0.25, 0.34), (0.34, 0.25, 0.34), 0.026, 0.020, 8)
    for bx in (-0.06, 0.14):
        titanium.add_cylinder((bx, 0.25, 0.34), (bx + 0.018, 0.25, 0.34), 0.082, 0.082, 14)
    titanium.add_box(-0.34, 0.23, 0.35, 0.24, 0.075, 0.26)  # ECU Bosch MS6.4 mecanizada
    carbon.add_box(-0.34, 0.18, 0.35, 0.28, 0.03, 0.30)
    # Mazo de cables motorsport con conectores anodizados + manguera de aire al piloto
    papaya.add_tube([(0.44, 0.56, 0.26), (0.12, 0.38, 0.34), (-0.22, 0.26, 0.34)], 0.012, 6)
    trim.add_tube([(0.68, 0.58, 0.46), (0.42, 0.45, 0.44), (0.10, 0.30, 0.48)], 0.032, 8)

    # 4. Red de seguridad FIA en ventanilla izquierda anclada exactamente a la curva Bézier de la jaula
    net_ts = [0.34, 0.45, 0.56, 0.68, 0.80, 0.92]
    top_pts = []
    bot_pts = []
    for nt in net_ts:
        rx, ry, rz = _cage_arch_pt(nt, -1.0)
        top_pts.append((rx, ry - 0.018, rz))
        bot_pts.append((rx, 0.765, -0.695))
    # Varillas metálicas superior e inferior de fijación FIA + enganche rápido al pilar A
    titanium.add_tube(top_pts, 0.008, 6)
    titanium.add_tube(bot_pts, 0.007, 6)
    harness.add_box(top_pts[0][0], top_pts[0][1], top_pts[0][2], 0.032, 0.020, 0.018)  # Cierre rápido rojo FIA
    # Correas verticales exactas de varilla inferior a varilla superior
    for bp, tp in zip(bot_pts, top_pts):
        trim.add_tube([bp, tp], 0.006, 5)
    # Correas horizontales siguiendo exactamente la curva e inclinación de la ventanilla
    for frac in (0.24, 0.48, 0.72, 0.92):
        h_pts = [
            (
                bp[0] + (tp[0] - bp[0]) * frac,
                bp[1] + (tp[1] - bp[1]) * frac,
                bp[2] + (tp[2] - bp[2]) * frac,
            )
            for bp, tp in zip(bot_pts, top_pts)
        ]
        trim.add_tube(h_pts, 0.006, 5)


def build_interior_parts(steer_pivot: tuple[float, float, float]) -> list[MeshPart]:
    """Construye el habitáculo realista completo y el volante mariposa McLaren 720S GT3."""
    carbon = MeshPart("body_int_carbon", "mclaren_carbon_twill")
    cage = MeshPart("body_rollcage", "fia_rollcage_steel")
    trim = MeshPart("body_int_trim", "mclaren_matte_trim")
    harness = MeshPart("body_int_harness", "mclaren_harness_red")
    titanium = MeshPart("body_int_metal", "mclaren_titanium")
    papaya = MeshPart("body_int_papaya", "ap_racing_caliper")
    blue = MeshPart("body_int_blue", "mclaren_blue_accent")
    led_w = MeshPart("body_int_led_w", "mclaren_led_front")
    led_r = MeshPart("body_int_led_r", "mclaren_led_rear")
    mirror = MeshPart("body_int_mirror", "mclaren_mirror_glass")

    _build_monocage_and_rollcage(carbon, cage, trim, harness)
    _build_dash_bosch_and_console(carbon, trim, harness, titanium, papaya, blue, led_w, led_r, mirror)
    _build_seat_pedals_and_equipment(carbon, trim, harness, titanium, papaya)

    return [
        carbon, cage, trim, harness, titanium, papaya, blue, led_w, led_r, mirror,
    ] + build_mclaren_steering_wheel(steer_pivot)
