#!/usr/bin/env python3
"""
models/tracks/validate_continuity.py

Responsabilidad Única (SRP):
- Validar la continuidad geométrica 3D (sin saltos verticales ni rasantes imposibles)
  y la conectividad física de todas las carreteras del circuito:
  calzada principal cerrada, entrada de boxes, salida de boxes y vías de escapatoria.
- Devolver errores, avisos y coordenadas [x, z] exactas de cada incidencia para
  mostrarla en consola y sobre el Editor 2D.
"""

from __future__ import annotations

import math
from typing import Any


def _pt_xyz(p: Any) -> tuple[float, float, float]:
    """Convierte una muestra de pista [x, y, z] o [x, z] a (x, y, z)."""
    if len(p) >= 3:
        return float(p[0]), float(p[1]), float(p[2])
    return float(p[0]), 0.0, float(p[1])


def _project_xz(x: float, z: float, points: list[Any], ds: float) -> tuple[float, float, float, int]:
    """Proyecta (x, z) a la línea central y devuelve (s, signed_d, track_y, idx)."""
    n = len(points)
    best_i = 0
    best_d2 = float("inf")
    for i, p in enumerate(points):
        px, _, pz = _pt_xyz(p)
        d2 = (x - px) ** 2 + (z - pz) ** 2
        if d2 < best_d2:
            best_d2 = d2
            best_i = i
    p0x, p0y, p0z = _pt_xyz(points[best_i])
    p1x, p1y, p1z = _pt_xyz(points[(best_i + 1) % n])
    tx, tz = p1x - p0x, p1z - p0z
    tl = math.hypot(tx, tz) or 1.0
    ux, uz = tx / tl, tz / tl
    nx, nz = -uz, ux
    along = max(0.0, min(tl, (x - p0x) * ux + (z - p0z) * uz))
    frac = along / tl
    sd = (x - p0x) * nx + (z - p0z) * nz
    ty = p0y + (p1y - p0y) * frac
    return (best_i * ds + frac * ds) % (n * ds), sd, ty, best_i


def _track_xzy(s_val: float, d_val: float, points: list[Any], ds: float) -> tuple[float, float, float]:
    """Calcula (x, y, z) en el trazado para (s_val, d_val)."""
    n = len(points)
    f_idx = (s_val / ds) % n
    i0 = int(math.floor(f_idx)) % n
    i1 = (i0 + 1) % n
    f = f_idx - math.floor(f_idx)
    x0, y0, z0 = _pt_xyz(points[i0])
    x1, y1, z1 = _pt_xyz(points[i1])
    tx, tz = x1 - x0, z1 - z0
    tl = math.hypot(tx, tz) or 1.0
    nx, nz = -tz / tl, tx / tl
    return x0 + (x1 - x0) * f + nx * d_val, y0 + (y1 - y0) * f, z0 + (z1 - z0) * f + nz * d_val


def _circ_span(a: float, b: float, length: float) -> float:
    """Distancia circular positiva de a hasta b sobre el circuito."""
    return ((b - a) % length + length) % length


def _circ_progress(s: float, a: float, b: float, length: float) -> float:
    """Progreso [0, 1] de s dentro del arco circular [a, b], o -1 si está fuera."""
    span = _circ_span(a, b, length)
    if span <= 1e-6:
        return -1.0
    d = _circ_span(a, s, length)
    return d / span if d <= span else -1.0


def _sample_outer_profile(prof: list[Any], base_s: float, s: float, length: float, fallback: float) -> float:
    """Evalúa entryOuterProfile / exitOuterProfile de forma idéntica a game/pit-system.js."""
    if not isinstance(prof, list) or len(prof) < 2:
        return fallback
    off_s = _circ_span(base_s, s, length)
    prev_s = _circ_span(base_s, float(prof[0][0]), length)
    prev_d = float(prof[0][1])
    val = prev_d
    for item in prof[1:]:
        cur_s = _circ_span(base_s, float(item[0]), length)
        cur_d = float(item[1])
        if off_s <= cur_s:
            span = max(1e-3, cur_s - prev_s)
            t = max(0.0, min(1.0, (off_s - prev_s) / span))
            return prev_d + (cur_d - prev_d) * t
        prev_s, prev_d, val = cur_s, cur_d, cur_d
    return val


def _pit_outer_limit(pit: dict[str, Any], s: float, length: float) -> float:
    """Replica el cálculo exacto de outerLimit de game/pit-system.js para detectar muros invisibles."""
    entry_s = float(pit.get("entrySplitS") if pit.get("entrySplitS") is not None else (pit.get("entryS") or 0.0))
    lane_s0 = float(pit.get("laneS0") or 0.0)
    lane_s1 = float(pit.get("laneS1") or 0.0)
    exit_s = float(pit.get("exitS") or 0.0)
    wall_d = float(pit.get("wallD") or 10.0)
    outer_d = float(pit.get("outerD") or 24.0)
    exit_outer_d = float(pit.get("exitOuterD") or outer_d)
    if _circ_progress(s, entry_s, exit_s, length) < 0:
        return 0.0
    p_entry = _circ_progress(s, entry_s, lane_s0, length)
    p_exit = _circ_progress(s, lane_s1, exit_s, length)
    lim = exit_outer_d if p_exit >= 0 else outer_d
    entry_prof = pit.get("entryOuterProfile")
    exit_prof = pit.get("exitOuterProfile")
    if p_entry >= 0 and isinstance(entry_prof, list) and len(entry_prof) >= 2:
        lim = _sample_outer_profile(entry_prof, entry_s, s, length, outer_d)
    elif p_exit >= 0 and isinstance(exit_prof, list) and len(exit_prof) >= 2:
        lim = _sample_outer_profile(exit_prof, lane_s1, s, length, exit_outer_d)
    if p_exit >= 0:
        exit_span = max(1.0, _circ_span(lane_s1, exit_s, length))
        rem_m = (1.0 - p_exit) * exit_span
        taper_m = min(35.0, exit_span * 0.35)
        if rem_m < taper_m:
            lim = wall_d + (lim - wall_d) * (rem_m / max(1.0, taper_m))
    return lim


def _segs_intersect_2d(
    a: tuple[float, float],
    b: tuple[float, float],
    c: tuple[float, float],
    d: tuple[float, float],
) -> bool:
    """Devuelve True si los segmentos 2D abiertos (a,b) y (c,d) se cruzan estrictamente."""
    def _ccw(p: tuple[float, float], q: tuple[float, float], r: tuple[float, float]) -> float:
        return (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])

    o1 = _ccw(a, b, c)
    o2 = _ccw(a, b, d)
    o3 = _ccw(c, d, a)
    o4 = _ccw(c, d, b)
    return (o1 * o2 < -1e-6) and (o3 * o4 < -1e-6)


def _check_corridor_walls_geometry(
    label: str,
    wps: list[Any],
    side: int,
    errors: list[str],
) -> None:
    """Detecta giros bruscos (>45°), pliegues hacia atrás y autocruces en los bordes/muros del corredor."""
    n = len(wps)
    if n < 3:
        return
    # 1. Giros bruscos en la línea central del corredor
    for k in range(1, n - 1):
        ax, az = float(wps[k][0]) - float(wps[k - 1][0]), float(wps[k][1]) - float(wps[k - 1][1])
        bx, bz = float(wps[k + 1][0]) - float(wps[k][0]), float(wps[k + 1][1]) - float(wps[k][1])
        la, lb = math.hypot(ax, az), math.hypot(bx, bz)
        if la > 0.5 and lb > 0.5:
            cos_ang = max(-1.0, min(1.0, (ax * bx + az * bz) / (la * lb)))
            ang_deg = math.degrees(math.acos(cos_ang))
            if ang_deg > 45.0:
                errors.append(
                    f"{label}: GIRO BRUSCO de {ang_deg:.0f}° en nodo #{k} (X={float(wps[k][0]):.1f}, Z={float(wps[k][1]):.1f})."
                )
                break

    # 2. Reconstruir exactamente las polilíneas de borde/muro interior y exterior (como pit-entry-world.js)
    in_pts: list[tuple[float, float]] = []
    out_pts: list[tuple[float, float]] = []
    for i in range(n):
        p_prev = wps[max(0, i - 1)]
        p_next = wps[min(n - 1, i + 1)]
        dx = float(p_next[0]) - float(p_prev[0])
        dz = float(p_next[1]) - float(p_prev[1])
        ln = math.hypot(dx, dz) or 1.0
        nx = (-dz / ln) * side
        nz = (dx / ln) * side
        in_w = float(wps[i][3]) if len(wps[i]) >= 4 and wps[i][3] is not None else 4.5
        out_w = float(wps[i][4]) if len(wps[i]) >= 5 and wps[i][4] is not None else 4.5
        in_pts.append((float(wps[i][0]) - nx * (in_w + 0.35), float(wps[i][1]) - nz * (in_w + 0.35)))
        out_pts.append((float(wps[i][0]) + nx * (out_w + 0.45), float(wps[i][1]) + nz * (out_w + 0.45)))

    for edge_name, e_pts in (("muro interior", in_pts), ("muro exterior", out_pts)):
        # Pliegue hacia atrás (el borde retrocede respecto a la línea central porque R < ancho)
        folded_k = -1
        for k in range(n - 1):
            cx = float(wps[k + 1][0]) - float(wps[k][0])
            cz = float(wps[k + 1][1]) - float(wps[k][1])
            ex = e_pts[k + 1][0] - e_pts[k][0]
            ez = e_pts[k + 1][1] - e_pts[k][1]
            if cx * ex + cz * ez < -0.15:
                folded_k = k
                break
        if folded_k >= 0:
            errors.append(
                f"{label}: PLIEGUE / LAZO en {edge_name} en nodo #{folded_k} "
                f"(radio de giro menor que el ancho; muro invade la calzada en X={e_pts[folded_k][0]:.1f}, Z={e_pts[folded_k][1]:.1f})."
            )
            continue
        # Autocruce entre segmentos no adyacentes del mismo muro
        crossed = False
        for i in range(n - 1):
            for j in range(i + 2, n - 1):
                if _segs_intersect_2d(e_pts[i], e_pts[i + 1], e_pts[j], e_pts[j + 1]):
                    errors.append(
                        f"{label}: AUTOCRUCE en {edge_name} entre nodos #{i} y #{j} "
                        f"(X={e_pts[i][0]:.1f}, Z={e_pts[i][1]:.1f})."
                    )
                    crossed = True
                    break
            if crossed:
                break


def _check_corridor(
    label: str,
    wps: list[Any],
    points: list[Any],
    ds: float,
    road_side: list[float],
    bar_side: list[float],
    pit: dict[str, Any],
    side: int,
    pit_join_s: float,
    wall_d: float,
    outer_d: float,
    join_at_end: bool,
    errors: list[str],
    warnings: list[str],
) -> None:
    """Valida conectividad de extremos, muros invisibles, continuidad gráfica y saltos de cota Y."""
    if not isinstance(wps, list) or len(wps) < 2:
        return
    length = len(points) * ds

    # 1. Extremo conectado a la calzada principal (inicio en entrada, final en salida)
    track_end = wps[0] if join_at_end else wps[-1]
    _, sd_tr, y_tr, idx_tr = _project_xz(float(track_end[0]), float(track_end[1]), points, ds)
    r_edge = float(road_side[idx_tr])
    lat_gap = abs(sd_tr) - r_edge
    if lat_gap > 4.0:
        errors.append(
            f"{label}: extremo de pista desconectado ({lat_gap:.1f} m fuera del borde de calzada en X={track_end[0]:.1f}, Z={track_end[1]:.1f})."
        )
    if len(track_end) >= 3 and track_end[2] is not None:
        dy_tr = abs(float(track_end[2]) - y_tr)
        if dy_tr > 0.50:
            errors.append(
                f"{label}: escalón vertical de {dy_tr:.2f} m en el empalme con la pista (carretera={float(track_end[2]):.2f} m vs pista={y_tr:.2f} m)."
            )

    # 2. Extremo conectado al pit lane (continuidad gráfica y física en laneS0 / laneS1)
    pit_end = wps[-1] if join_at_end else wps[0]
    mid_pit_d = side * (wall_d + outer_d) * 0.5
    px_join, py_join, pz_join = _track_xzy(pit_join_s, mid_pit_d, points, ds)
    half_pit_w = max(5.0, (outer_d - wall_d) * 0.5)
    dist_pit = math.hypot(float(pit_end[0]) - px_join, float(pit_end[1]) - pz_join)
    if dist_pit > half_pit_w + 4.0:
        errors.append(
            f"{label}: extremo de boxes desconectado del pit lane (separación {dist_pit:.1f} m en s={pit_join_s:.0f})."
        )
    if len(pit_end) >= 3 and pit_end[2] is not None:
        dy_pit = abs(float(pit_end[2]) - py_join)
        if dy_pit > 0.50:
            errors.append(
                f"{label}: salto vertical de {dy_pit:.2f} m en la unión con boxes (corredor={float(pit_end[2]):.2f} m vs boxes={py_join:.2f} m)."
            )

    # 3. Continuidad nodo a nodo + detección estricta de MUROS INVISIBLES (d_outer > outerLimit)
    max_step = 0.0
    max_step_k = -1
    max_float = 0.0
    max_float_k = -1
    worst_invis = 0.0
    worst_invis_info = ""
    for k in range(len(wps)):
        wp = wps[k]
        wx, wz = float(wp[0]), float(wp[1])
        wy = float(wp[2]) if len(wp) >= 3 and wp[2] is not None else None
        out_w = float(wp[4]) if len(wp) >= 5 and wp[4] is not None else 4.5
        s_wp, sd_wp, y_phys, idx_wp = _project_xz(wx, wz, points, ds)
        sd_side = sd_wp * side
        # Comprobar muro invisible: límite físico real = max(bar_side, PitSystem.query().outerLimit)
        phys_lim = max(float(bar_side[idx_wp]), _pit_outer_limit(pit, s_wp, length))
        car_d = sd_side + max(1.2, out_w * 0.5)
        if sd_side > float(road_side[idx_wp]) + 1.0 and car_d > phys_lim - 0.3:
            excess = car_d - phys_lim
            if excess > worst_invis:
                worst_invis = excess
                worst_invis_info = (
                    f"{label}: MURO INVISIBLE en nodo #{k} (s={s_wp:.0f} m, carril llega a d={car_d:.1f} m "
                    f"pero colisión física corta en {phys_lim:.1f} m)."
                )
        if wy is not None:
            diff_phys = abs(wy - y_phys)
            if diff_phys > max_float:
                max_float = diff_phys
                max_float_k = k
        if k < len(wps) - 1:
            nxt = wps[k + 1]
            dx = float(nxt[0]) - wx
            dz = float(nxt[1]) - wz
            dist_xz = math.hypot(dx, dz)
            if dist_xz > 22.0:
                warnings.append(f"{label}: separación larga ({dist_xz:.1f} m) entre nodos #{k} y #{k + 1}.")
            if wy is not None and len(nxt) >= 3 and nxt[2] is not None:
                dy = abs(float(nxt[2]) - wy)
                slope = dy / max(1.0, dist_xz)
                if dy > 0.65 or slope > 0.18:
                    if dy > max_step:
                        max_step = dy
                        max_step_k = k

    # 4. Detección estricta de pliegues, lazos, autocruces y giros bruscos en muros/bordes
    _check_corridor_walls_geometry(label, wps, side, errors)

    if worst_invis_info:
        errors.append(worst_invis_info)
    if max_step_k >= 0:
        errors.append(
            f"{label}: salto/cuesta brusca de {max_step:.2f} m en el nodo #{max_step_k} (riesgo de caída o golpe de suspensión)."
        )
    if max_float > 1.35:
        errors.append(
            f"{label}: carretera desfasada {max_float:.2f} m respecto al suelo físico en nodo #{max_float_k} (coche se hunde o flota)."
        )
    elif max_float > 0.80:
        warnings.append(
            f"{label}: ligera diferencia vertical ({max_float:.2f} m) respecto al suelo físico en nodo #{max_float_k}."
        )


def validate_road_continuity(trk: dict[str, Any]) -> tuple[list[str], list[str]]:
    """Verifica continuidad 3D y conectividad de pista, entrada/salida de boxes y escapatorias."""
    errors: list[str] = []
    warnings: list[str] = []
    points = trk.get("points") or []
    n = len(points)
    ds = float(trk.get("ds") or 4.0)
    if n < 3:
        return errors, warnings

    hw = float(trk.get("hw") or 6.0)
    road_l = trk.get("roadL") or [hw] * n
    road_r = trk.get("roadR") or [hw] * n

    # 1. Cierre 3D de la calzada principal (sin salto en meta ni escalones internos)
    x0, y0, z0 = _pt_xyz(points[0])
    xn, yn, zn = _pt_xyz(points[-1])
    gap_xz = math.hypot(x0 - xn, z0 - zn)
    if gap_xz > ds * 2.5:
        errors.append(f"Pista principal abierta en línea de meta: hueco horizontal de {gap_xz:.1f} m.")
    if abs(y0 - yn) > 0.60:
        errors.append(f"Escalón vertical en línea de meta: {abs(y0 - yn):.2f} m entre última y primera muestra.")

    bad_y_steps = 0
    for i in range(n):
        _, yi, _ = _pt_xyz(points[i])
        _, yj, _ = _pt_xyz(points[(i + 1) % n])
        if abs(yj - yi) > 1.25 or (abs(yj - yi) / max(0.5, ds)) > 0.28:
            bad_y_steps += 1
    if bad_y_steps:
        errors.append(f"Pista principal con escalones verticales (>1.25 m o pendiente >28%) en {bad_y_steps} segmentos.")

    # 2. Entrada y salida de boxes (continuidad 3D, muros invisibles y empalmes exactos)
    bar_l = trk.get("barL") or [hw + 4.0] * n
    bar_r = trk.get("barR") or [hw + 4.0] * n
    pit = trk.get("pit")
    if isinstance(pit, dict):
        side = -1 if int(pit.get("side", 1)) < 0 else 1
        road_side = road_l if side < 0 else road_r
        bar_side = bar_l if side < 0 else bar_r
        wall_d = float(pit.get("wallD") or 10.0)
        outer_d = float(pit.get("outerD") or 24.0)
        if isinstance(pit.get("entryWaypoints"), list) and len(pit["entryWaypoints"]) >= 2 and pit.get("laneS0") is not None:
            _check_corridor(
                "Entrada a boxes", pit["entryWaypoints"], points, ds, road_side, bar_side, pit, side,
                float(pit["laneS0"]), wall_d, outer_d, True, errors, warnings,
            )
        if isinstance(pit.get("exitWaypoints"), list) and len(pit["exitWaypoints"]) >= 2 and pit.get("laneS1") is not None:
            _check_corridor(
                "Salida de boxes", pit["exitWaypoints"], points, ds, road_side, bar_side, pit, side,
                float(pit["laneS1"]), wall_d, outer_d, False, errors, warnings,
            )

    # 3. Escapatorias con isleta (escapeIslands): extremos conectados a pista
    for idx_e, isl in enumerate(trk.get("escapeIslands") or []):
        wps = isl.get("escapeWaypoints") if isinstance(isl, dict) else None
        if not isinstance(wps, list) or len(wps) < 2:
            continue
        side_e = -1 if int(isl.get("side", -1)) < 0 else 1
        r_arr = road_l if side_e < 0 else road_r
        for end_name, pt in (("inicio", wps[0]), ("final", wps[-1])):
            _, sd_e, _, i_e = _project_xz(float(pt[0]), float(pt[1]), points, ds)
            if abs(sd_e) - float(r_arr[i_e]) > 8.0:
                warnings.append(f"Escapatoria #{idx_e + 1}: {end_name} desconectado de la calzada ({abs(sd_e):.1f} m).")

    return errors, warnings
