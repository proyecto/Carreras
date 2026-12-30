#!/usr/bin/env python3
"""
scripts/car-models/mclaren_720s_gt3/steering_wheel_builder.py
Modelado 3D orgánico de alta fidelidad del volante mariposa McLaren 720S GT3 (fotos reales):
- Placa frontal de fibra de carbono con escote superior en U (para ver el Bosch DDU 10),
  orejas superiores redondeadas y mentón inferior curvado.
- Empuñaduras ergonómicas huecas en D (tubos suaves de 20 estaciones con radio variable
  y radio interior horizontal para los pulgares).
- 4 ruletas ergonómicas con aleta de agarre (MAP azul, TC1 blanco, ABS rojo, TC2 negro).
- 10 pulsadores con collarín protector siguiendo el arco real (FCY, RADIO, DRINK, PAGE,
  CLEAR, PIT, START, WIPER, BRIGHT) + levas magnéticas de carbono y quick-release.
"""

from __future__ import annotations

import math
from glb_writer import MeshPart


def _add_winged_rotary(
    metal: MeshPart,
    cap: MeshPart,
    grip: MeshPart,
    wp,
    ly: float,
    lz: float,
    tilt: float,
    angle_deg: float = 0.0,
    radius: float = 0.016,
) -> None:
    """Construye una ruleta rotativa real McLaren GT3 con base cilíndrica y aleta ergonómica elevada."""
    # Base metálica empotrada
    metal.add_cylinder(wp(-0.003, ly, lz), wp(-0.010, ly, lz), radius * 1.06, radius * 1.02, 16)
    # Cuerpo cónico redondeado de color (MAP azul / TC1 blanco / ABS rojo / TC2 negro)
    cap.add_cylinder(wp(-0.010, ly, lz), wp(-0.018, ly, lz), radius * 0.96, radius * 0.78, 16)
    # Aleta ergonómica central (forma de quilla para girar con guantes)
    rad = math.radians(angle_deg)
    dy, dz = math.cos(rad), math.sin(rad)
    py, pz = -dz, dy
    r_tip = radius * 0.92
    w_fin = radius * 0.24
    # Loft de 2 secciones para una aleta suavemente estrechada en punta
    fin_base = [
        wp(-0.017, ly + dy * r_tip + py * w_fin, lz + dz * r_tip + pz * w_fin),
        wp(-0.017, ly + dy * r_tip - py * w_fin, lz + dz * r_tip - pz * w_fin),
        wp(-0.017, ly - dy * r_tip - py * w_fin, lz - dz * r_tip - pz * w_fin),
        wp(-0.017, ly - dy * r_tip + py * w_fin, lz - dz * r_tip + pz * w_fin),
    ]
    fin_top = [
        wp(-0.026, ly + dy * (r_tip * 0.80) + py * (w_fin * 0.55), lz + dz * (r_tip * 0.80) + pz * (w_fin * 0.55)),
        wp(-0.026, ly + dy * (r_tip * 0.80) - py * (w_fin * 0.55), lz + dz * (r_tip * 0.80) - pz * (w_fin * 0.55)),
        wp(-0.026, ly - dy * (r_tip * 0.80) - py * (w_fin * 0.55), lz - dz * (r_tip * 0.80) - pz * (w_fin * 0.55)),
        wp(-0.026, ly - dy * (r_tip * 0.80) + py * (w_fin * 0.55), lz - dz * (r_tip * 0.80) + pz * (w_fin * 0.55)),
    ]
    cap.add_loft([fin_base, fin_top], closed_u=True, closed_v=False)
    cap.add_quad(fin_top[0], fin_top[1], fin_top[2], fin_top[3])
    # Indicador superior en la punta de la aleta
    grip.add_box(*wp(-0.0265, ly + dy * (r_tip * 0.55), lz + dz * (r_tip * 0.55)), 0.002, 0.004, 0.0025, rz=tilt)


def build_mclaren_steering_wheel(pivot: tuple[float, float, float]) -> list[MeshPart]:
    """Construye el volante mariposa McLaren 720S GT3 fiel a las fotos reales en nodos steer_*."""
    s_carbon = MeshPart("steer_carbon", "mclaren_carbon_twill")
    s_grip = MeshPart("steer_grip", "mclaren_matte_trim")
    s_metal = MeshPart("steer_metal", "mclaren_titanium")
    s_red = MeshPart("steer_btn_red", "mclaren_harness_red")
    s_papaya = MeshPart("steer_btn_papaya", "ap_racing_caliper")
    s_blue = MeshPart("steer_btn_blue", "mclaren_blue_accent")
    s_green = MeshPart("steer_btn_green", "mclaren_green_accent")
    s_led = MeshPart("steer_led", "mclaren_led_front")

    px, py, pz = pivot
    tilt = 0.24
    ct, st = math.cos(tilt), math.sin(tilt)

    def wp(lx: float, ly: float, lz: float) -> tuple[float, float, float]:
        return (px + lx * ct - ly * st, py + lx * st + ly * ct, pz + lz)

    def add_plate(part: MeshPart, poly_yz: list[tuple[float, float]], x0: float, x1: float) -> None:
        n = len(poly_yz)
        cy = sum(p[0] for p in poly_yz) / n
        cz = sum(p[1] for p in poly_yz) / n
        c0 = part.add_v(wp(x0, cy, cz), (0.5, 0.5))
        c1 = part.add_v(wp(x1, cy, cz), (0.5, 0.5))
        r0 = [part.add_v(wp(x0, y, z), (0.5, 0.5)) for y, z in poly_yz]
        r1 = [part.add_v(wp(x1, y, z), (0.5, 0.5)) for y, z in poly_yz]
        for i in range(n):
            j = (i + 1) % n
            part.add_tri(c0, r0[j], r0[i])
            part.add_tri(c1, r1[i], r1[j])
            part.add_quad(
                wp(x0, poly_yz[i][0], poly_yz[i][1]),
                wp(x0, poly_yz[j][0], poly_yz[j][1]),
                wp(x1, poly_yz[j][0], poly_yz[j][1]),
                wp(x1, poly_yz[i][0], poly_yz[i][1]),
            )

    # 1. Placa central mariposa de fibra de carbono (escote superior en U profundo + orejas altas)
    # Contorno simétrico de 32 puntos fiel a la foto frontal real del volante 720S GT3
    right_half = [
        (0.044, 0.000),   # Valle central superior (escote en U)
        (0.046, 0.022),
        (0.052, 0.044),
        (0.066, 0.066),
        (0.080, 0.088),   # Oreja superior derecha (zona PIT)
        (0.082, 0.106),
        (0.072, 0.118),
        (0.046, 0.104),   # Escote interior de agarre superior
        (0.018, 0.098),
        (-0.008, 0.098),  # Puente central hacia empuñadura
        (-0.036, 0.102),
        (-0.062, 0.114),
        (-0.078, 0.106),  # Talón inferior derecho
        (-0.074, 0.076),
        (-0.068, 0.042),
        (-0.066, 0.000),  # Mentón inferior central (zona logo 720S GT3)
    ]
    butterfly_yz = right_half + [(y, -z) for y, z in reversed(right_half[1:-1])]
    add_plate(s_carbon, butterfly_yz, -0.003, 0.004)
    # Carcasa trasera CNC ligeramente biselada
    back_yz = [(y * 0.90, z * 0.90) for y, z in butterfly_yz]
    add_plate(s_grip, back_yz, 0.004, 0.028)

    # 2. Empuñaduras ergonómicas huecas en D (curva orgánica de 15 estaciones + radio horizontal pulgar)
    for side in (-1.0, 1.0):
        outer_grip = [
            wp(-0.001, 0.076, side * 0.106),
            wp(-0.002, 0.078, side * 0.124),
            wp(-0.004, 0.068, side * 0.140),
            wp(-0.006, 0.050, side * 0.150),
            wp(-0.008, 0.028, side * 0.154),
            wp(-0.009, 0.004, side * 0.155),
            wp(-0.008, -0.020, side * 0.153),
            wp(-0.006, -0.044, side * 0.148),
            wp(-0.004, -0.066, side * 0.138),
            wp(-0.002, -0.078, side * 0.122),
            wp(-0.001, -0.076, side * 0.104),
        ]
        outer_r = [0.013, 0.015, 0.0175, 0.0195, 0.021, 0.0215, 0.0205, 0.0195, 0.018, 0.016, 0.0135]
        s_grip.add_tube(outer_grip, 0.018, 16, radii=outer_r)

        # Radio ergonómico horizontal del pulgar (puente entre la empuñadura exterior y la placa central)
        s_grip.add_tube([
            wp(-0.005, 0.004, side * 0.150),
            wp(-0.004, 0.004, side * 0.124),
            wp(-0.002, 0.004, side * 0.096),
        ], 0.0125, 12, radii=[0.014, 0.012, 0.013])

        # Levas magnéticas esculpidas de carbono detrás de las empuñaduras
        s_metal.add_box(*wp(0.024, 0.014, side * 0.062), 0.016, 0.024, 0.024, rz=tilt)
        s_carbon.add_box(*wp(0.036, 0.016, side * 0.112), 0.005, 0.046, 0.068, ry=side * -0.22, rz=tilt)

    # 3. 10 pulsadores FIA con collarines protectores en la curva exacta de la foto real (Photo 2)
    btn_specs = [
        # Izquierda: FCY (amarillo esquina sup), RADIO (blanco), DRINK (naranja), PAGE (blanco), CLEAR (azul)
        (0.068, -0.096, s_papaya, 0.0125),
        (0.056, -0.072, s_led, 0.0095),
        (0.032, -0.078, s_papaya, 0.0105),
        (0.002, -0.084, s_led, 0.0100),
        (-0.028, -0.086, s_blue, 0.0100),
        # Derecha: PIT (rojo esquina sup), START (verde), WIPER (blanco), BRIGHT (azul) + encóder sup
        (0.068, 0.096, s_red, 0.0125),
        (0.044, 0.078, s_green, 0.0105),
        (0.016, 0.084, s_led, 0.0100),
        (-0.014, 0.086, s_blue, 0.0100),
        (-0.046, 0.082, s_grip, 0.0095),
    ]
    for by, bz, bpart, rad in btn_specs:
        s_grip.add_cylinder(wp(-0.003, by, bz), wp(-0.010, by, bz), rad * 1.18, rad * 1.12, 14)
        bpart.add_cylinder(wp(-0.008, by, bz), wp(-0.015, by, bz), rad * 0.78, rad * 0.72, 14)
    # Botón inferior izquierdo empotrado (simétrico al derecho)
    s_grip.add_cylinder(wp(-0.003, -0.054, -0.078), wp(-0.011, -0.054, -0.078), 0.010, 0.0095, 12)

    # 4. 4 ruletas ergonómicas con aleta de agarre (MAP azul, TC1 blanco, ABS rojo, TC2 negro)
    _add_winged_rotary(s_metal, s_blue, s_grip, wp, 0.016, -0.044, tilt, angle_deg=-25.0, radius=0.0165)
    _add_winged_rotary(s_metal, s_led, s_grip, wp, 0.026, 0.000, tilt, angle_deg=15.0, radius=0.0165)
    _add_winged_rotary(s_metal, s_red, s_grip, wp, 0.016, 0.044, tilt, angle_deg=35.0, radius=0.0165)
    _add_winged_rotary(s_metal, s_grip, s_led, wp, -0.018, 0.000, tilt, angle_deg=0.0, radius=0.0145)

    # Franja inferior discreta "720S GT3" (acento gris + papaya en el mentón de carbono)
    s_led.add_box(*wp(-0.0045, -0.054, -0.020), 0.0015, 0.008, 0.036, rz=tilt)
    s_papaya.add_box(*wp(-0.0045, -0.054, 0.022), 0.0015, 0.008, 0.034, rz=tilt)

    # 5. Cubo Quick-Release CNC hacia la columna de dirección
    s_metal.add_cylinder(wp(0.026, 0.0, 0.0), wp(0.074, 0.0, 0.0), 0.033, 0.030, 16)
    s_papaya.add_cylinder(wp(0.044, 0.0, 0.0), wp(0.058, 0.0, 0.0), 0.037, 0.037, 16)
    s_grip.add_cylinder(wp(0.074, 0.0, 0.0), wp(0.175, 0.0, 0.0), 0.023, 0.021, 12)

    return [s_carbon, s_grip, s_metal, s_red, s_papaya, s_blue, s_green, s_led]
