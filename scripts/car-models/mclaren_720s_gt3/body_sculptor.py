#!/usr/bin/env python3
"""
scripts/car-models/mclaren_720s_gt3/body_sculptor.py
Esculpido 3D orgánico de alta resolución del McLaren 720S GT3 EVO:
- Capó delantero tenso y aerodinámico (solo 5-6 cm por debajo de las crestas de aleta).
- Secciones transversales redondeadas de 23 puntos (sin aristas cortantes ni planos verticales).
- Zaga ultraligera y recogida hacia arriba exponiendo el difusor Venturi y los neumáticos traseros.
- Pasos de rueda circulares huecos, puerta diédrica fluida y cúpula teardrop continua.
"""

from __future__ import annotations

import math
from glb_writer import MeshPart


def _smoothstep(edge0: float, edge1: float, x: float) -> float:
    t = max(0.0, min(1.0, (x - edge0) / max(1e-6, edge1 - edge0)))
    return t * t * (3.0 - 2.0 * t)


def _eval_interp(pts: list[tuple[float, float]], x: float) -> float:
    if x <= pts[0][0]:
        return pts[0][1]
    if x >= pts[-1][0]:
        return pts[-1][1]
    for i in range(len(pts) - 1):
        x0, y0 = pts[i]
        x1, y1 = pts[i + 1]
        if x0 <= x <= x1:
            t = (x - x0) / max(1e-6, x1 - x0)
            s = t * t * (3.0 - 2.0 * t)
            return y0 + (y1 - y0) * s
    return pts[-1][1]


# Curvas maestras afinadas: capó delantero suave y elevado (+12 cm respecto al pase anterior),
# y zaga trasera esbelta y recogida en gota de agua.
Y_CENTER = [
    (-2.20, 0.72), (-1.92, 0.78), (-1.45, 0.82), (-0.64, 0.85),
    (0.84, 0.74), (1.35, 0.735), (1.76, 0.62), (2.08, 0.45), (2.28, 0.29), (2.36, 0.20),
]
Y_FENDER = [
    (-2.20, 0.735), (-1.92, 0.805), (-1.48, 0.865), (-1.20, 0.875),
    (-0.78, 0.845), (-0.25, 0.80), (0.35, 0.79), (0.84, 0.80),
    (1.36, 0.80), (1.74, 0.695), (2.04, 0.525), (2.26, 0.34), (2.36, 0.21),
]
W_OUTER = [
    (-2.20, 0.78), (-2.04, 0.88), (-1.82, 0.96), (-1.56, 1.005), (-1.30, 1.015),
    (-0.90, 0.995), (-0.60, 0.91), (-0.15, 0.885), (0.45, 0.915),
    (0.84, 0.97), (1.36, 1.01), (1.76, 0.955), (2.06, 0.825), (2.26, 0.61), (2.36, 0.36),
]


def _arch_height(x: float, y_bot: float) -> tuple[float, bool]:
    """Devuelve (y_arch, in_arch) con recorte circular real sobre los ejes delantero y trasero."""
    y_a = y_bot
    in_a = False
    for hx in (1.378, -1.318):
        dx = abs(x - hx)
        if dx < 0.405:
            in_a = True
            yc = 0.345 + math.sqrt(max(0.0, 0.405 * 0.405 - dx * dx))
            if yc > y_a:
                y_a = yc
    return y_a, in_a


def _side_profile_pts(x: float, y_arch: float, yf: float, wo_eff: float, w_low: float, eye_env: float, y_eye_dip: float) -> list[tuple[float, float]]:
    """Curva lateral elíptica suave compartida entre clamshells y puerta para continuidad exacta C1."""
    span_y = max(0.05, yf - y_arch)
    pts: list[tuple[float, float]] = [(w_low, y_arch)]
    for k in range(1, 7):
        t = k / 6.0
        ang = t * math.pi * 0.5
        w_k = wo_eff * (0.96 + 0.04 * math.sin(t * math.pi)) - (wo_eff * 0.18) * (t ** 2.6)
        w_k -= 0.085 * eye_env * math.sin(t * math.pi)
        y_k = y_arch + span_y * math.sin(ang) - y_eye_dip * (t ** 1.15)
        pts.append((w_k, y_k))
    return pts


def _build_clamshell(paint: MeshPart, xs: list[float], is_front: bool) -> None:
    """Construye capó delantero o zaga trasera con sección redondeada de 23 puntos (cero aristas duras)."""
    rings: list[list[tuple[float, float, float]]] = []
    for x in xs:
        yc = _eval_interp(Y_CENTER, x)
        yf = _eval_interp(Y_FENDER, x)
        wo = _eval_interp(W_OUTER, x)

        # Zaga trasera ultraligera: el borde inferior sube limpiamente desde y=0.09 hasta y=0.47 m
        # detrás de la rueda trasera, dejando ver el difusor Venturi y aligerando la trasera.
        rear_tuck = (1.0 - _smoothstep(-2.20, -1.62, x)) if not is_front else 0.0
        y_bot = 0.085
        if not is_front and x < -1.62:
            y_bot = 0.085 + 0.39 * rear_tuck
        elif is_front and x > 2.04:
            y_bot = 0.085 + 0.085 * _smoothstep(2.04, 2.36, x)

        y_arch, in_arch = _arch_height(x, y_bot)
        # En la zaga detrás de la rueda, el borde inferior también se recoge suavemente hacia dentro
        w_low = 0.56 if in_arch else wo * (0.93 - 0.14 * rear_tuck)
        eye_env = _smoothstep(1.72, 1.86, x) * (1.0 - _smoothstep(2.08, 2.22, x)) if is_front else 0.0
        y_eye_dip = 0.098 * eye_env

        ext_env = _smoothstep(0.84, 0.92, x) * (1.0 - _smoothstep(0.96, 1.04, x)) if is_front else 0.0
        wo_eff = wo - 0.05 * ext_env

        half_prof = _side_profile_pts(x, y_arch, yf, wo_eff, w_low, eye_env, y_eye_dip)

        # Transición suave de 5 puntos desde la cresta de aleta hasta el centro del capó/cubierta
        w_crest = half_prof[-1][0]
        y_crest = half_prof[-1][1]
        for k in range(1, 5):
            t = k / 4.0  # 0..1 hacia z=0
            s = t * t * (3.0 - 2.0 * t)
            w_k = w_crest * (1.0 - t)
            # Capó tenso ligeramente convexo en el centro (sin hundirse bruscamente)
            y_k = y_crest + (yc - y_crest) * s + 0.008 * math.sin(t * math.pi)
            half_prof.append((w_k, y_k))

        ring = [(x, py, pz) for pz, py in half_prof]
        ring += [(x, py, -pz) for pz, py in reversed(half_prof[:-1])]
        rings.append(ring)
    paint.add_loft(rings, closed_u=False, closed_v=False)


def _build_door_flanks(paint: MeshPart, carbon: MeshPart, trim: MeshPart) -> None:
    """Flancos laterales continuos C1 con las aletas + puertas diédricas 720S con líneas de corte y manilla."""
    # Mismos límites exactos que los clamshells (-0.62..+0.82) para sellar al 100% la unión sin huecos
    xs = [-0.62 + (1.44 * i) / 23.0 for i in range(24)]
    for side in (-1.0, 1.0):
        flank_rings = []
        # Puntos de superficie exterior de la puerta para trazar las líneas de corte (shut-lines) al ras
        seam_front: list[tuple[float, float, float]] = []
        seam_rear: list[tuple[float, float, float]] = []
        seam_bottom: list[tuple[float, float, float]] = []
        for x in xs:
            yf = _eval_interp(Y_FENDER, x)
            wo = _eval_interp(W_OUTER, x)
            # Esculpido suave de cintura en el centro de la puerta (0 exacto en x=-0.62 y x=+0.82)
            door_env = _smoothstep(-0.62, -0.24, x) * (1.0 - _smoothstep(0.38, 0.82, x))
            base_prof = _side_profile_pts(x, 0.085, yf, wo, wo * 0.93, 0.0, 0.0)
            ring: list[tuple[float, float, float]] = [(x, 0.085, side * 0.70)]
            for idx, (wk, yk) in enumerate(base_prof):
                # Hendidura aerodinámica sutil de la puerta diédrica en la zona media (índices 2..4)
                t_h = idx / 6.0
                scoop = 0.055 * door_env * math.sin(t_h * math.pi)
                ring.append((x, yk, side * (wk - scoop)))
            ring.append((x, yf - 0.025, side * 0.71))
            flank_rings.append(ring)

            # Línea de corte inferior de la puerta a lo largo del umbral
            if -0.50 <= x <= 0.74:
                w_b, y_b = base_prof[1]
                seam_bottom.append((x, y_b + 0.01, side * (w_b + 0.004)))

        paint.add_loft(flank_rings, closed_u=False, closed_v=False, flip=(side < 0))

        # Líneas de corte negras reales de la puerta diédrica (delantera, inferior y trasera curvada)
        for k in range(1, 7):
            t = k / 6.0
            # Corte delantero en x = 0.74 (desciende desde el pilar A hasta el umbral)
            xf = 0.74 - 0.03 * math.sin(t * math.pi)
            yf_f = _eval_interp(Y_FENDER, xf)
            wo_f = _eval_interp(W_OUTER, xf)
            wf, ypf = _side_profile_pts(xf, 0.085, yf_f, wo_f, wo_f * 0.93, 0.0, 0.0)[k]
            seam_front.append((xf, ypf, side * (wf + 0.004)))

            # Corte trasero de puerta diédrica (curva hacia delante desde x=-0.50 abajo hasta x=-0.56 arriba)
            xr = -0.50 - 0.07 * t + 0.04 * math.sin(t * math.pi)
            yf_r = _eval_interp(Y_FENDER, xr)
            wo_r = _eval_interp(W_OUTER, xr)
            wr, ypr = _side_profile_pts(xr, 0.085, yf_r, wo_r, wo_r * 0.93, 0.0, 0.0)[k]
            seam_rear.append((xr, ypr, side * (wr + 0.004)))

        trim.add_tube(seam_front, 0.0055, 5)
        trim.add_tube(seam_rear, 0.0055, 5)
        trim.add_tube(seam_bottom, 0.0055, 5)

        # Canal aerodinámico empotrado de la puerta 720S + tirador exterior empotrado en carbono
        carbon.add_tube([
            (0.56, 0.56, side * 0.875),
            (0.10, 0.53, side * 0.840),
            (-0.34, 0.55, side * 0.855),
            (-0.54, 0.62, side * 0.880),
        ], 0.011, 6)
        trim.add_box(-0.32, 0.64, side * 0.858, 0.14, 0.024, 0.016)  # Manilla oculta de puerta

        # Faldón inferior limpio de carbono a lo largo de la puerta
        carbon.add_box(0.06, 0.072, side * 0.955, 1.84, 0.032, 0.12)
        carbon.add_extruded_poly_z([(-0.88, 0.06), (-0.66, 0.06), (-0.70, 0.17), (-0.86, 0.20)], side * 0.96, side * 0.98)


def _build_wheel_wells(carbon: MeshPart, trim: MeshPart) -> None:
    """Pasos de rueda internos oscuros profundos + labios GT3 de carbono en los 4 arcos."""
    for hx in (1.378, -1.318):
        for side in (-1.0, 1.0):
            r_in = 0.388
            r_out = 0.420
            z_out = side * 1.012
            z_in = side * 0.58
            lip_rings = [[], []]
            well_rings = [[], []]
            for k in range(21):
                ang = math.radians(-10.0 + (200.0 * k) / 20.0)
                ca, sa = math.cos(ang), math.sin(ang)
                xi, yi = hx + r_in * ca, max(0.085, 0.345 + r_in * sa)
                xo, yo = hx + r_out * ca, max(0.085, 0.345 + r_out * sa)
                lip_rings[0].append((xi, yi, z_out))
                lip_rings[1].append((xo, yo, z_out - side * 0.014))
                well_rings[0].append((xi, yi, z_out - side * 0.010))
                well_rings[1].append((xi, yi, z_in))
            carbon.add_loft(lip_rings, closed_u=False, closed_v=False)
            trim.add_loft(well_rings, closed_u=False, closed_v=False)
            trim.add_box(hx, 0.36, z_in, 0.78, 0.56, 0.03)


def _canopy_arch_pt(t: float) -> tuple[float, float, float]:
    """Curva continua y suave (sin codos ni ángulos) del arco parabrisas + techo desde x=0.94 hasta x=-0.62."""
    # Curva Bézier cúbica C2 desde base del parabrisas (0.94, 0.735, 0.695) hasta trasera del techo (-0.62, 1.09, 0.44)
    p0 = (0.94, 0.735, 0.695)
    p1 = (0.50, 1.095, 0.560)
    p2 = (0.04, 1.155, 0.475)
    p3 = (-0.62, 1.090, 0.440)
    mt = 1.0 - t
    c0 = mt * mt * mt
    c1 = 3.0 * mt * mt * t
    c2 = 3.0 * mt * t * t
    c3 = t * t * t
    x = c0 * p0[0] + c1 * p1[0] + c2 * p2[0] + c3 * p3[0]
    y = c0 * p0[1] + c1 * p1[1] + c2 * p2[1] + c3 * p3[1]
    hw = c0 * p0[2] + c1 * p1[2] + c2 * p2[2] + c3 * p3[2]
    return x, y, hw


def _build_teardrop_canopy(paint: MeshPart, carbon: MeshPart, trim: MeshPart, glass: MeshPart) -> None:
    """Cabina panorámica continua "teardrop" 720S con curva única parabrisas-techo-cúpula (cero ángulos)."""
    # Parabrisas (t: 0.00 -> 0.46) y techo carbono (t: 0.45 -> 1.00) comparten exactamente la misma Bézier C2
    ws_rings = []
    for i in range(13):
        t = (i / 12.0) * 0.46
        x, y_edge, hw = _canopy_arch_pt(t)
        y_mid = y_edge + 0.044 + 0.010 * math.sin((t / 0.46) * math.pi)
        ring = []
        for k in range(9):
            u = (k / 4.0) - 1.0
            z = u * hw
            arch = math.cos(u * math.pi * 0.5)
            y = y_edge + (y_mid - y_edge) * (arch ** 0.78)
            x_curve = x + 0.075 * arch * (1.0 - t / 0.46)
            ring.append((x_curve, y, z))
        ws_rings.append(ring)
    glass.add_loft(ws_rings, closed_u=False, closed_v=False)

    # Visera superior de parabrisas (sunstrip banner McLaren GT3 EVO)
    visor_rings = []
    for i in range(5):
        t = 0.37 + (i / 4.0) * 0.095
        x, y_edge, hw = _canopy_arch_pt(t)
        y_mid = y_edge + 0.044 + 0.010 * math.sin((t / 0.46) * math.pi)
        ring = []
        for k in range(9):
            u = (k / 4.0) - 1.0
            z = u * (hw - 0.004)
            arch = math.cos(u * math.pi * 0.5)
            y = y_edge + (y_mid - y_edge) * (arch ** 0.78) + 0.003
            x_curve = x + 0.075 * arch * (1.0 - t / 0.46) + 0.003
            ring.append((x_curve, y, z))
        visor_rings.append(ring)
    carbon.add_loft(visor_rings, closed_u=False, closed_v=False)

    roof_rings = []
    for i in range(13):
        t = 0.45 + (i / 12.0) * 0.55
        x, y_edge, hw = _canopy_arch_pt(t)
        y_mid = y_edge + 0.042 - 0.010 * ((t - 0.45) / 0.55)
        ring = []
        for k in range(9):
            u = (k / 4.0) - 1.0
            z = u * hw
            arch = math.cos(u * math.pi * 0.5)
            y = y_edge + (y_mid - y_edge) * (arch ** 0.80)
            ring.append((x, y, z))
        roof_rings.append(ring)
    carbon.add_loft(roof_rings, closed_u=False, closed_v=False)

    for side in (-1.0, 1.0):
        # Arco exterior continuo de 18 puntos (pilar A + larguero techo + transición suave a la cúpula)
        arch_pts = []
        for i in range(17):
            x, y, hw = _canopy_arch_pt(i / 16.0)
            arch_pts.append((x, y, side * hw))
        # Continúa suavemente 14 cm hacia la cúpula trasera para eliminar cualquier corte brusco atrás
        arch_pts.append((-0.74, 1.055, side * 0.422))
        carbon.add_tube(arch_pts, 0.020, 8)

        sg_rings = []
        for i in range(13):
            t = i / 12.0
            sx, y_hi, hw_hi = _canopy_arch_pt(0.05 + t * 0.94)
            y_lo = 0.770 + 0.045 * t
            z_lo = side * (0.74 - 0.03 * math.sin(t * math.pi))
            z_hi = side * hw_hi
            sg_rings.append([
                (sx, y_lo, z_lo),
                (sx, (y_lo + y_hi) * 0.5, (z_lo + z_hi) * 0.5 + side * 0.018),
                (sx, y_hi, z_hi),
            ])
        glass.add_loft(sg_rings, closed_u=False, closed_v=False)

    # Cúpula fastback trasera continua "Teardrop" del McLaren 720S GT3 (sin barrotes sueltos!)
    # Nace al ras del borde trasero del techo (x=-0.60) y se funde en gota de agua sobre el capó motor (x=-1.80)
    canopy_top_rings = []
    canopy_side_l = []
    canopy_side_r = []
    for i in range(15):
        t = i / 14.0
        s = t * t * (3.0 - 2.0 * t)
        cx = -0.60 - t * 1.20
        # Perfil longitudinal suave en gota de agua descendiendo hasta fundirse con Y_CENTER (-1.80 -> 0.79)
        y_edge = 1.090 - 0.315 * (t ** 1.15)
        y_mid = y_edge + 0.034 * (1.0 - 0.75 * t)
        # Anchura superior que se estrecha en gota de agua hacia la cola entre los pilones del alerón
        hw_top = 0.440 - 0.215 * (t ** 1.10)
        # Base lateral que apoya limpiamente en el canal interior de las aletas traseras
        hw_base = 0.675 - 0.340 * (t ** 1.05)
        y_base = _eval_interp(Y_CENTER, cx) - 0.015

        ring_top = []
        for k in range(9):
            u = (k / 4.0) - 1.0
            z = u * hw_top
            arch = math.cos(u * math.pi * 0.5)
            y = y_edge + (y_mid - y_edge) * (arch ** 0.8)
            ring_top.append((cx, y, z))
        canopy_top_rings.append(ring_top)

        # Paredes laterales curvas de la cúpula teardrop (izq y der) descendiendo hasta la carrocería
        for side, dest in ((-1.0, canopy_side_l), (1.0, canopy_side_r)):
            dest.append([
                (cx, y_edge, side * hw_top),
                (cx, y_edge - (y_edge - y_base) * 0.35, side * (hw_top + (hw_base - hw_top) * 0.45)),
                (cx, y_edge - (y_edge - y_base) * 0.72, side * (hw_top + (hw_base - hw_top) * 0.84)),
                (cx, y_base, side * hw_base),
            ])
    # Espina central fastback de carbono + hombros laterales de la cúpula en pintura/carbono
    carbon.add_loft(canopy_top_rings, closed_u=False, closed_v=False)
    trim.add_loft(canopy_side_l, closed_u=False, closed_v=False, flip=True)
    trim.add_loft(canopy_side_r, closed_u=False, closed_v=False, flip=False)

    # Marcos laterales pintados (pilares C envolventes) + divisor fino de ventanilla trasera
    for side in (-1.0, 1.0):
        # Pilar B fino inclinado que separa la ventanilla principal del triángulo trasero (foto 2 y 3)
        carbon.add_tube([
            (-0.34, 0.80, side * 0.73),
            (-0.42, 0.96, side * 0.58),
            (-0.48, 1.095, side * 0.455),
        ], 0.014, 6)
        c_pillar = []
        for i in range(11):
            t = i / 10.0
            cx = -0.58 - t * 0.94
            y_edge = 1.090 - 0.275 * (t ** 1.15)
            hw_top = 0.440 - 0.170 * (t ** 1.10)
            w_strip = 0.062 * (1.0 - 0.50 * t)
            c_pillar.append([
                (cx, y_edge + 0.008, side * (hw_top - w_strip)),
                (cx, y_edge + 0.003, side * (hw_top + 0.010)),
                (cx, y_edge - 0.032 * (1.0 - 0.45 * t), side * (hw_top + 0.032 * (1.0 - 0.35 * t))),
            ])
        paint.add_loft(c_pillar, closed_u=False, closed_v=False, flip=(side < 0))

    # Branquias transversales de refrigeración en la cola de la cúpula (como el 720S GT3 real)
    for k in range(5):
        lx = -1.28 - k * 0.10
        lt = (-0.60 - lx) / 1.20
        ly = 1.090 - 0.315 * (lt ** 1.15) + 0.028 * (1.0 - 0.75 * lt)
        lw = (0.440 - 0.215 * (lt ** 1.10)) * 1.45
        carbon.add_box(lx, ly + 0.005, 0.0, 0.036, 0.012, lw, rz=0.22)

    # Techo limpio 720S GT3 EVO: cápsula transpondedor FIA + doble antena látigo trasera
    carbon.add_box(0.02, 1.156, 0.0, 0.12, 0.024, 0.09)
    carbon.add_cylinder((-0.18, 1.148, 0.0), (-0.21, 1.42, 0.0), 0.004, 0.002, 6)
    carbon.add_cylinder((-0.36, 1.132, 0.05), (-0.38, 1.32, 0.05), 0.0035, 0.0018, 6)


def build_body_parts(paint: MeshPart, carbon: MeshPart, trim: MeshPart, glass: MeshPart) -> None:
    """Construye el capó delantero suave, puertas fluidas, zaga ultraligera, pasos huecos y cabina teardrop."""
    xs_front = [0.82 + (1.54 * i) / 29.0 for i in range(30)]
    xs_rear = [-2.20 + (1.58 * i) / 29.0 for i in range(30)]
    _build_clamshell(paint, xs_front, is_front=True)
    _build_clamshell(paint, xs_rear, is_front=False)
    _build_door_flanks(paint, carbon, trim)
    _build_wheel_wells(carbon, trim)
    _build_teardrop_canopy(paint, carbon, trim, glass)
