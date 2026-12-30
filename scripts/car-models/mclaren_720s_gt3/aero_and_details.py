#!/usr/bin/env python3
"""
scripts/car-models/mclaren_720s_gt3/aero_and_details.py
Aerodinámica EVO esculpida, faros "eye-socket", pilotos traseros LED blade, escapes
superiores de titanio, vano motor M840T V8 y ruedas center-lock 10-Y del McLaren 720S GT3.

Responsabilidad Única (SRP):
- Construir todos los apéndices aerodinámicos con perfiles curvos reales (splitter en arco,
  canards EVO perfilados, branquias de aleta, alerón swan-neck con perfil NACA y endplates
  poligonales, difusor Venturi de 6 aletas y conjunto rueda/disco/pinza AP Racing).
"""

from __future__ import annotations

import math
from glb_writer import MeshPart


def _build_front_aero_and_eyesockets(
    carbon: MeshPart,
    trim: MeshPart,
    headlight: MeshPart,
    titanium: MeshPart,
    harness: MeshPart,
    lens: MeshPart,
) -> None:
    """Splitter frontal en arco, doble canard EVO, eye-sockets McLaren, branquias y conducto capó."""
    # 1. Splitter frontal de carbono siguiendo la curva real del morro (polígono en arco XZ)
    splitter_poly: list[tuple[float, float]] = []
    for k in range(15):
        u = -1.0 + (2.0 * k) / 14.0  # -1..+1
        z = u * 1.01
        x_front = 2.41 - 0.34 * (u * u) - 0.06 * (u ** 4)
        splitter_poly.append((x_front, z))
    splitter_poly.append((1.72, 1.01))
    splitter_poly.append((1.72, -1.01))
    carbon.add_extruded_poly_y(splitter_poly, 0.048, 0.076)

    # Boca central de radiador frontal CURVADA siguiendo el arco exacto del morro (sin cajas cuadradas sobresaliendo!)
    grille_rings = []
    for k in range(11):
        u = -1.0 + (2.0 * k) / 10.0
        z = u * 0.66
        xg = 2.26 - 0.28 * (u * u)
        grille_rings.append([
            (xg, 0.080, z),
            (xg + 0.012, 0.145, z),
            (xg - 0.015, 0.215, z),
        ])
    trim.add_loft(grille_rings, closed_u=False, closed_v=False)
    carbon.add_box(2.26, 0.148, 0.0, 0.05, 0.13, 0.026)  # Separador vertical central fino
    harness.add_box(2.35, 0.14, 0.22, 0.09, 0.018, 0.042)  # Cinta de remolque FIA roja

    # Conducto trapezoidal central de extracción en el capó siguiendo la curvatura exacta (cero cortes con el capó!)
    hood_pts = [
        (1.62, 0.684, 0.20),
        (1.50, 0.718, 0.23),
        (1.36, 0.746, 0.26),
        (1.22, 0.750, 0.29),
        (1.06, 0.752, 0.32),
    ]
    hood_vent = []
    for hx, hy, hw in hood_pts:
        row = []
        for k in range(7):
            u = -1.0 + (2.0 * k) / 6.0
            # Sigue la leve convexidad central del capó (+0.008 m arriba) para no cortarse jamás
            row.append((hx, hy + 0.009 + 0.006 * (1.0 - u * u), u * hw))
        hood_vent.append(row)
    trim.add_loft(hood_vent, closed_u=False, closed_v=False)
    for side in (-1.0, 1.0):
        carbon.add_tube([(hx, hy + 0.011, side * hw) for hx, hy, hw in hood_pts], 0.007, 5)

    for side in (-1.0, 1.0):
        # Placa lateral perfilada del splitter (endplate frontal)
        ep_f = [(1.76, 0.05), (2.06, 0.05), (2.10, 0.16), (1.88, 0.22), (1.74, 0.15)]
        carbon.add_extruded_poly_z(ep_f, side * 1.00, side * 1.022)

        # Doble diveplane / canard apilado curvo (loft aerodinámico EVO)
        for level, (y_base, x_f, x_r, span_w) in enumerate([(0.23, 2.18, 1.84, 0.145), (0.37, 2.04, 1.76, 0.125)]):
            c_rings = []
            for j in range(6):
                t = j / 5.0
                cx = x_f - t * (x_f - x_r)
                cy = y_base + t * 0.095
                z_in = side * (0.83 + t * 0.14)
                z_out = z_in + side * span_w * (0.45 + 0.55 * math.sin(t * math.pi * 0.85))
                c_rings.append([
                    (cx, cy, z_in),
                    (cx, cy + 0.012, z_out),
                    (cx, cy - 0.006, z_out),
                    (cx, cy - 0.010, z_in),
                ])
            carbon.add_loft(c_rings, closed_u=True, closed_v=False)

        # Tirantes de titanio del splitter
        titanium.add_cylinder((2.32, 0.07, side * 0.34), (2.22, 0.24, side * 0.32), 0.006, 0.006, 6)

        # 6 branquias aerodinámicas finas y al ras de la curvatura de la aleta delantera
        for k in range(6):
            lx = 1.18 + k * 0.062
            ly = 0.806 - 0.012 * ((lx - 1.36) / 0.20) ** 2
            carbon.add_box(lx, ly, side * 0.80, 0.030, 0.008, 0.20, rz=0.14)

        # Signature McLaren "Eye-Socket" curvo y plano al ras exacto de la cavidad de la aleta (cero picos!)
        eye_rows = []
        eye_stations = [
            (2.14, 0.365, 0.56, 0.69),
            (2.05, 0.415, 0.60, 0.76),
            (1.96, 0.460, 0.65, 0.81),
            (1.86, 0.505, 0.70, 0.83),
        ]
        for ex, ey, z_in, z_out in eye_stations:
            eye_rows.append([
                (ex, ey - 0.012, side * z_in),
                (ex, ey + 0.012, side * ((z_in + z_out) * 0.5)),
                (ex, ey - 0.018, side * z_out),
            ])
        carbon.add_loft(eye_rows, closed_u=False, closed_v=False, flip=(side < 0))
        # Barra DRL LED horizontal estilizada al ras dentro del hueco oscuro del eye-socket
        headlight.add_tube([
            (2.12, 0.376, side * 0.62),
            (2.02, 0.432, side * 0.71),
            (1.90, 0.486, side * 0.77),
        ], 0.0085, 8)
        headlight.add_cylinder((1.91, 0.488, side * 0.75), (1.96, 0.465, side * 0.76), 0.014, 0.013, 10)
        headlight.add_cylinder((1.88, 0.500, side * 0.78), (1.93, 0.478, side * 0.79), 0.012, 0.011, 10)
        # Bloque de luces LED Endurance empotrado dentro de la curva inferior de la rejilla frontal
        carbon.add_box(2.08, 0.165, side * 0.58, 0.05, 0.085, 0.085, ry=side * 0.32)
        for row in range(3):
            for col in range(2):
                headlight.add_cylinder(
                    (2.095, 0.138 + row * 0.025, side * (0.560 + col * 0.028)),
                    (2.115, 0.138 + row * 0.025, side * (0.560 + col * 0.028)),
                    0.008, 0.007, 6,
                )
        # Lente de policarbonato transparente al ras exacto cerrando el hueco del faro
        lens.add_quad(
            (2.14, 0.368, side * 0.57),
            (2.11, 0.362, side * 0.70),
            (1.86, 0.498, side * 0.83),
            (1.87, 0.515, side * 0.70),
        )


def _build_rear_wing_diffuser_and_tail(
    carbon: MeshPart,
    trim: MeshPart,
    taillight: MeshPart,
    titanium: MeshPart,
    harness: MeshPart,
    mirror: MeshPart,
) -> None:
    """Alerón Swan-Neck EVO, difusor Venturi 6 aletas, pilotos LED blade, escapes superiores y retrovisores."""
    # 1. Alerón trasero Swan-Neck EVO (perfil NACA invertido de alta resolución + Gurney flap)
    wing_span = 1.92
    wing_rings = []
    for iz in range(17):
        z = -wing_span * 0.5 + wing_span * (iz / 16.0)
        u = z / (wing_span * 0.5)
        dip = 0.018 * (1.0 - u * u)  # Ligera caída central típica EVO
        airfoil = [
            (-1.98, 1.075 - dip, z),
            (-2.03, 1.048 - dip, z),
            (-2.12, 1.036 - dip, z),
            (-2.22, 1.050 - dip, z),
            (-2.33, 1.095 - dip, z),
            (-2.34, 1.124 - dip, z),  # Gurney flap trasero
            (-2.24, 1.096 - dip, z),
            (-2.11, 1.090 - dip, z),
            (-2.01, 1.092 - dip, z),
        ]
        wing_rings.append(airfoil)
    carbon.add_loft(wing_rings, closed_u=True, closed_v=False)

    # Pilones Swan-Neck finos de perfil alar + endplates EVO compactos y redondeados (como fotos 1-3)
    ep_rear = [
        (-1.97, 1.115), (-2.04, 1.135), (-2.33, 1.148), (-2.37, 1.115),
        (-2.36, 1.015), (-2.28, 0.985), (-2.03, 1.005), (-1.96, 1.055),
    ]
    for side in (-1.0, 1.0):
        pylon_pts = [
            (-1.95, 0.78), (-2.03, 0.96), (-2.00, 1.115), (-2.11, 1.125), (-2.13, 1.075),
        ]
        p_rings = []
        for px, py in pylon_pts:
            zc = side * 0.35
            p_rings.append([
                (px - 0.048, py, zc),
                (px, py, zc + side * 0.013),
                (px + 0.048, py, zc),
                (px, py, zc - side * 0.013),
            ])
        carbon.add_loft(p_rings, closed_u=True, closed_v=False)
        carbon.add_extruded_poly_z(ep_rear, side * (wing_span * 0.5), side * (wing_span * 0.5 + 0.016))

        # Pilotos traseros LED ultrafinos "blade" curvados en arco McLaren 720S (al exterior de los escapes)
        taillight.add_tube([
            (-2.205, 0.650, side * 0.37),
            (-2.195, 0.680, side * 0.56),
            (-2.150, 0.690, side * 0.70),
            (-2.060, 0.665, side * 0.80),
        ], 0.014, 8)
        # Escapes traseros dobles integrados en la rejilla trasera, justo al interior de los pilotos LED
        carbon.add_cylinder((-2.08, 0.630, side * 0.275), (-2.210, 0.635, side * 0.275), 0.072, 0.070, 20)
        titanium.add_cylinder((-2.02, 0.630, side * 0.275), (-2.240, 0.636, side * 0.275), 0.058, 0.056, 20, cap1=False)
        trim.add_cylinder((-2.03, 0.630, side * 0.275), (-2.234, 0.636, side * 0.275), 0.047, 0.047, 16)

        # Retrovisores laterales aerodinámicos esculpidos en gota de agua (loft suave, NO un cubo!)
        carbon.add_tube([
            (0.68, 0.78, side * 0.84),
            (0.73, 0.855, side * 0.97),
            (0.70, 0.895, side * 1.07),
        ], 0.012, 8)
        mir_rings = []
        for mi in range(7):
            mt = mi / 6.0  # 0 = borde trasero (espejo), 1 = punta delantera aerodinámica
            mx = 0.64 + mt * 0.145
            rad_y = 0.038 * math.sin(max(0.05, 1.0 - mt) * math.pi * 0.5) ** 0.7
            rad_z = 0.082 * math.sin(max(0.05, 1.0 - mt) * math.pi * 0.5) ** 0.7
            zc = side * (1.075 - 0.015 * mt)
            ring = []
            for mk in range(12):
                ang = (2.0 * math.pi * mk) / 12.0
                ring.append((mx, 0.905 + rad_y * math.sin(ang), zc + rad_z * math.cos(ang)))
            mir_rings.append(ring)
        carbon.add_loft(mir_rings, closed_u=True, closed_v=False)
        mirror.add_box(0.638, 0.905, side * 1.075, 0.008, 0.054, 0.132, ry=side * 0.12)

    # Panel trasero de malla negra curvado y ahusado (sin caja cuadrada!) + luz FIA + remolque
    rear_rings = []
    for iz in range(11):
        u = -1.0 + (2.0 * iz) / 10.0
        z_top = u * 0.76
        z_bot = u * 0.64
        x_curve = -2.18 + 0.07 * (u * u)  # Se curva siguiendo las caderas hacia los lados
        rear_rings.append([
            (x_curve, 0.44, z_bot),
            (x_curve - 0.015, 0.58, (z_bot + z_top) * 0.5),
            (x_curve + 0.01, 0.705, z_top),
        ])
    trim.add_loft(rear_rings, closed_u=False, closed_v=False)
    # Rejilla central superior y emblema entre los dos escapes traseros (firma 720S)
    carbon.add_box(-2.195, 0.635, 0.0, 0.045, 0.072, 0.44)
    titanium.add_box(-2.222, 0.635, 0.0, 0.010, 0.018, 0.17)
    taillight.add_box(-2.21, 0.49, 0.0, 0.024, 0.12, 0.044)
    harness.add_box(-2.24, 0.42, -0.20, 0.08, 0.018, 0.042)

    # 2. Difusor trasero Venturi de carbono inclinado HACIA ARRIBA (rz=-0.26, nunca toca el suelo!) con 4 aletas
    carbon.add_box(-1.96, 0.18, 0.0, 0.50, 0.022, 1.36, rz=-0.26)
    fin_poly = [(-1.72, 0.095), (-2.18, 0.24), (-2.20, 0.42), (-1.76, 0.26)]
    for z_fin in (-0.60, -0.20, 0.20, 0.60):
        carbon.add_extruded_poly_z(fin_poly, z_fin - 0.009, z_fin + 0.009)

    # 3. Motor M840T 4.0L V8 Biturbo visible bajo cubierta Lexan
    trim.add_box(-1.12, 0.58, 0.0, 0.76, 0.28, 0.58)
    for side in (-1.0, 1.0):
        carbon.add_box(-1.10, 0.75, side * 0.20, 0.68, 0.11, 0.19, rx=side * 0.25)
        harness.add_box(-1.10, 0.70, side * 0.31, 0.64, 0.052, 0.075, rx=side * 0.35)
        titanium.add_cylinder((-1.42, 0.57, side * 0.22), (-1.58, 0.60, side * 0.22), 0.060, 0.060, 12)
    carbon.add_tube([(-0.74, 0.84, -0.44), (-1.54, 0.82, 0.44)], 0.015, 6)
    carbon.add_tube([(-0.74, 0.84, 0.44), (-1.54, 0.82, -0.44)], 0.015, 6)


def _build_wheel_assembly(tyre: MeshPart, rim: MeshPart, disc: MeshPart, caliper: MeshPart) -> None:
    """Rueda GT3 centrada en (0,0,0), cara exterior +Z: slick Pirelli, llanta 10-Y cóncava, disco 390mm y pinza 6-pistones."""
    R_out = 0.345
    R_rim = 0.238
    hw = 0.160
    segs = 32
    # 1. Neumático slick Pirelli P-Zero con perfil abombado suave
    profile = [
        (R_rim, -hw * 0.88),
        (R_rim + 0.038, -hw),
        (R_out - 0.024, -hw * 0.98),
        (R_out - 0.002, -hw * 0.82),
        (R_out + 0.004, 0.0),
        (R_out - 0.002, hw * 0.82),
        (R_out - 0.024, hw * 0.98),
        (R_rim + 0.038, hw),
        (R_rim, hw * 0.88),
    ]
    tyre_rings = []
    for k in range(segs):
        ang = (2.0 * math.pi * k) / segs
        ca, sa = math.cos(ang), math.sin(ang)
        tyre_rings.append([(r * ca, r * sa, z) for r, z in profile])
    tyre.add_loft(tyre_rings, closed_u=False, closed_v=True)

    # 2. Llanta forjada 10-Y cóncava + garganta escalonada + tuerca center-lock anodizada
    rim_profile = [
        (R_rim - 0.018, -hw * 0.86),
        (R_rim + 0.002, -hw * 0.86),
        (R_rim + 0.002, hw * 0.88),
        (R_rim - 0.012, hw * 0.88),
        (R_rim - 0.022, hw * 0.72),
    ]
    rim_rings = []
    for k in range(segs):
        ang = (2.0 * math.pi * k) / segs
        ca, sa = math.cos(ang), math.sin(ang)
        rim_rings.append([(r * ca, r * sa, z) for r, z in rim_profile])
    rim.add_loft(rim_rings, closed_u=True, closed_v=True)

    rim.add_cylinder((0.0, 0.0, -0.04), (0.0, 0.0, 0.088), 0.062, 0.054, 16)
    caliper.add_cylinder((0.0, 0.0, 0.088), (0.0, 0.0, 0.132), 0.035, 0.028, 8)  # Tuerca center-lock

    # 5 pares de brazos forjados en Y (10 radios con cóncavo profundo hacia el buje)
    for k in range(5):
        base_a = (2.0 * math.pi * k) / 5.0
        for sgn in (-1.0, 1.0):
            a0 = base_a + sgn * 0.06
            a1 = base_a + sgn * 0.14
            a2 = base_a + sgn * 0.25
            rim.add_tube([
                (0.050 * math.cos(a0), 0.050 * math.sin(a0), 0.068),
                (0.135 * math.cos(a1), 0.135 * math.sin(a1), 0.095),
                ((R_rim - 0.010) * math.cos(a2), (R_rim - 0.010) * math.sin(a2), 0.125),
            ], 0.0115, 6)

    # 3. Disco ventilado de 390 mm + campana central + pinza AP Racing 6-pistones curvada
    disc.add_cylinder((0.0, 0.0, -0.048), (0.0, 0.0, -0.010), 0.195, 0.195, 28)
    cal_poly = [(-0.18, -0.04), (-0.11, -0.06), (-0.09, 0.11), (-0.16, 0.14), (-0.21, 0.05)]
    caliper.add_extruded_poly_z(cal_poly, -0.072, 0.018)


def build_aero_and_wheel_parts(
    carbon: MeshPart,
    trim: MeshPart,
    headlight: MeshPart,
    taillight: MeshPart,
    titanium: MeshPart,
    harness: MeshPart,
    mirror: MeshPart,
    lens: MeshPart,
    w_tyre: MeshPart,
    w_rim: MeshPart,
    w_disc: MeshPart,
    w_caliper: MeshPart,
) -> None:
    """Construye aerodinámica EVO, ópticas, motor visible y conjunto rueda/freno."""
    _build_front_aero_and_eyesockets(carbon, trim, headlight, titanium, harness, lens)
    _build_rear_wing_diffuser_and_tail(carbon, trim, taillight, titanium, harness, mirror)
    _build_wheel_assembly(w_tyre, w_rim, w_disc, w_caliper)
