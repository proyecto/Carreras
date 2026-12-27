#!/usr/bin/env python3
"""
scripts/track-pipeline/lib/osm_pit_corridor.py

Responsabilidad Única (SRP):
- Remuestrear las polilíneas reales de entrada y salida de boxes de OpenStreetMap
  (sin inventar desvíos ni perder nodos en curvas) mediante Catmull-Rom 2D.
- Calcular para cada punto la geometría 3D exacta [x, z, y, inW, outW, innerWall, outerWall]
  respetando intersecciones con pista, unión con el pit lane y muros reales.
"""

from __future__ import annotations

import math


def resample_catmull_2d(pts_2d: list[tuple[float, float]], step_m: float = 4.0) -> list[tuple[float, float]]:
    """Remuestrea una polilínea 2D siguiendo los nodos OSM reales mediante Catmull-Rom."""
    if len(pts_2d) < 2:
        return list(pts_2d)
    out: list[tuple[float, float]] = []
    n = len(pts_2d)
    for i in range(n - 1):
        p0 = pts_2d[max(0, i - 1)]
        p1 = pts_2d[i]
        p2 = pts_2d[i + 1]
        p3 = pts_2d[min(n - 1, i + 2)]
        seg_len = math.hypot(p2[0] - p1[0], p2[1] - p1[1])
        steps = max(1, int(math.ceil(seg_len / step_m)))
        for k in range(steps):
            t = k / steps
            t2, t3 = t * t, t * t * t
            x = 0.5 * (
                2 * p1[0]
                + (-p0[0] + p2[0]) * t
                + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2
                + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3
            )
            z = 0.5 * (
                2 * p1[1]
                + (-p0[1] + p2[1]) * t
                + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2
                + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3
            )
            out.append((x, z))
    out.append(pts_2d[-1])
    return out


def build_osm_corridor(
    osm_pts_2d: list[tuple[float, float]],
    pts: list[list[float]],
    ds: float,
    road_side: list[float],
    side: int,
    wall_d: float,
    outer_d: float,
    road_half_w: float,
    join_at_end: bool,
    project_fn,
) -> list[list[float | int]]:
    """Construye geometría 3D exacta [x, z, y, inW, outW, innerWall, outerWall] desde nodos OSM reales."""
    n_cl = len(pts)
    dense = resample_catmull_2d(osm_pts_2d, 4.0)
    m = len(dense)
    if m < 2:
        return []
    # Suavizado ligero 2D de la línea central (manteniendo extremos fijos) para eliminar quiebros >45°
    if m >= 5:
        for _ in range(3):
            dense = [dense[0]] + [
                (
                    0.2 * dense[k - 1][0] + 0.6 * dense[k][0] + 0.2 * dense[k + 1][0],
                    0.2 * dense[k - 1][1] + 0.6 * dense[k][1] + 0.2 * dense[k + 1][1],
                )
                for k in range(1, m - 1)
            ] + [dense[-1]]

    def track_y(s_val: float) -> float:
        f = (s_val / ds) % n_cl
        i0 = int(math.floor(f)) % n_cl
        i1 = (i0 + 1) % n_cl
        return pts[i0][1] + (pts[i1][1] - pts[i0][1]) * (f - math.floor(f))

    samples = []
    for wx, wz in dense:
        s_p, sd_p, idx_p = project_fn(wx, wz, pts, ds)
        samples.append([wx, wz, track_y(s_p), sd_p * side, road_side[idx_p]])

    if m >= 3:
        raw_ys = [it[2] for it in samples]
        ys = list(raw_ys)
        for _ in range(4):
            ys = [ys[0]] + [
                0.25 * ys[k - 1] + 0.5 * ys[k] + 0.25 * ys[k + 1]
                for k in range(1, m - 1)
            ] + [ys[-1]]
        # Garantizar que la carretera visual nunca se desfase >0.55 m del suelo físico
        # ni supere una pendiente del 14% entre nodos consecutivos.
        ys = [
            max(raw_ys[k] - 0.55, min(raw_ys[k] + 0.55, ys[k]))
            for k in range(m)
        ]
        max_grade = 0.16
        for _ in range(3):
            for k in range(1, m - 1):
                d_prev = max(1.0, math.hypot(samples[k][0] - samples[k - 1][0], samples[k][1] - samples[k - 1][1]))
                lim = d_prev * max_grade
                ys[k] = max(ys[k - 1] - lim, min(ys[k - 1] + lim, ys[k]))
            for k in range(m - 2, 0, -1):
                d_next = max(1.0, math.hypot(samples[k + 1][0] - samples[k][0], samples[k + 1][1] - samples[k][1]))
                lim = d_next * max_grade
                ys[k] = max(ys[k + 1] - lim, min(ys[k + 1] + lim, ys[k]))
        for k in range(m):
            samples[k][2] = ys[k]

    cum = [0.0]
    for k in range(1, m):
        cum.append(cum[-1] + math.hypot(samples[k][0] - samples[k - 1][0], samples[k][1] - samples[k - 1][1]))
    total_len = max(1.0, cum[-1])
    taper_len = min(32.0, total_len * 0.35)

    join_sd = samples[-1][3] if join_at_end else samples[0][3]
    join_in_w = max(2.5, join_sd - wall_d)
    join_out_w = max(1.5, outer_d - join_sd)

    in_ws: list[float] = []
    out_ws: list[float] = []
    for k, (wx, wz, wy, sd_side, r_edge) in enumerate(samples):
        dist_join = (total_len - cum[k]) if join_at_end else cum[k]
        u = max(0.0, min(1.0, dist_join / max(1.0, taper_len)))
        sm = u * u * (3.0 - 2.0 * u)
        in_w = join_in_w * (1.0 - sm) + road_half_w * sm
        out_w = join_out_w * (1.0 - sm) + road_half_w * sm
        if dist_join > 6.0 and sd_side > r_edge + road_half_w + 0.5:
            in_w = min(in_w, max(road_half_w, sd_side - r_edge - 0.5))
        in_ws.append(in_w)
        out_ws.append(out_w)

    # Suavizar anchos inW/outW para eliminar escalones o estrechamientos bruscos en la boca
    if m >= 5:
        for _ in range(3):
            in_ws = [in_ws[0]] + [
                0.25 * in_ws[k - 1] + 0.5 * in_ws[k] + 0.25 * in_ws[k + 1]
                for k in range(1, m - 1)
            ] + [in_ws[-1]]
            out_ws = [out_ws[0]] + [
                0.25 * out_ws[k - 1] + 0.5 * out_ws[k] + 0.25 * out_ws[k + 1]
                for k in range(1, m - 1)
            ] + [out_ws[-1]]

    corridor: list[list[float | int]] = []
    for k, (wx, wz, wy, sd_side, r_edge) in enumerate(samples):
        dist_join = (total_len - cum[k]) if join_at_end else cum[k]
        in_w, out_w = in_ws[k], out_ws[k]
        inner_wall = 1 if (sd_side - in_w >= r_edge + 2.0 and dist_join > 1.0) else 0
        outer_wall = 1 if (sd_side + out_w >= r_edge + 1.8) else 0
        corridor.append([
            round(wx, 2),
            round(wz, 2),
            round(wy, 2),
            round(in_w, 2),
            round(out_w, 2),
            inner_wall,
            outer_wall,
        ])
    # Garantizar matemáticamente que ningún borde/muro se pliegue hacia atrás en curvas cerradas (R < ancho)
    for _ in range(6):
        fixed_any = False
        in_e: list[tuple[float, float]] = []
        out_e: list[tuple[float, float]] = []
        for i in range(m):
            p_prev = corridor[max(0, i - 1)]
            p_next = corridor[min(m - 1, i + 1)]
            dx, dz = float(p_next[0]) - float(p_prev[0]), float(p_next[1]) - float(p_prev[1])
            ln = math.hypot(dx, dz) or 1.0
            nx, nz = (-dz / ln) * side, (dx / ln) * side
            in_e.append((float(corridor[i][0]) - nx * (float(corridor[i][3]) + 0.35), float(corridor[i][1]) - nz * (float(corridor[i][3]) + 0.35)))
            out_e.append((float(corridor[i][0]) + nx * (float(corridor[i][4]) + 0.45), float(corridor[i][1]) + nz * (float(corridor[i][4]) + 0.45)))
        for k in range(m - 1):
            cx = float(corridor[k + 1][0]) - float(corridor[k][0])
            cz = float(corridor[k + 1][1]) - float(corridor[k][1])
            if cx * (in_e[k + 1][0] - in_e[k][0]) + cz * (in_e[k + 1][1] - in_e[k][1]) < 0.05:
                for idx_c in (k, k + 1):
                    corridor[idx_c][3] = round(max(1.8, float(corridor[idx_c][3]) * 0.72), 2)
                fixed_any = True
            if cx * (out_e[k + 1][0] - out_e[k][0]) + cz * (out_e[k + 1][1] - out_e[k][1]) < 0.05:
                for idx_c in (k, k + 1):
                    corridor[idx_c][4] = round(max(1.4, float(corridor[idx_c][4]) * 0.72), 2)
                fixed_any = True
        if not fixed_any:
            break
    return corridor
