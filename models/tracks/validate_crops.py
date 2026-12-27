#!/usr/bin/env python3
"""
models/tracks/validate_crops.py

Responsabilidad Única (SRP):
- Generar recortes cenitales PNG ampliados (pit_entry.png, pit_exit.png,
  start_finish.png) en Python puro para inspeccionar visualmente en 2 segundos
  los empalmes de boxes, muros, vallas con reja y parrilla sin abrir el juego 3D.
"""

from __future__ import annotations

import math
import os
from typing import Any, Callable


def _sample_corridor_edges(
    wps: list[Any], side: int
) -> tuple[list[tuple[float, float]], list[tuple[float, float]], list[tuple[float, float]]]:
    """Devuelve (centro, borde_interior, borde_exterior) de un corredor 3D de boxes."""
    center: list[tuple[float, float]] = []
    in_pts: list[tuple[float, float]] = []
    out_pts: list[tuple[float, float]] = []
    n = len(wps)
    for i in range(n):
        p_prev = wps[max(0, i - 1)]
        p_next = wps[min(n - 1, i + 1)]
        dx = float(p_next[0]) - float(p_prev[0])
        dz = float(p_next[1]) - float(p_prev[1])
        ln = math.hypot(dx, dz) or 1.0
        nx = (-dz / ln) * side
        nz = (dx / ln) * side
        wx, wz = float(wps[i][0]), float(wps[i][1])
        in_w = float(wps[i][3]) if len(wps[i]) >= 4 and wps[i][3] is not None else 4.5
        out_w = float(wps[i][4]) if len(wps[i]) >= 5 and wps[i][4] is not None else 4.5
        center.append((wx, wz))
        in_pts.append((wx - nx * (in_w + 0.35), wz - nz * (in_w + 0.35)))
        out_pts.append((wx + nx * (out_w + 0.45), wz + nz * (out_w + 0.45)))
    return center, in_pts, out_pts


def _render_crop(
    trk: dict[str, Any],
    out_path: str,
    bbox: tuple[float, float, float, float],
    canvas_cls: Any,
    pose_fn: Callable[..., tuple[float, float, float, float]],
    flip_z: bool = False,
) -> None:
    """Renderiza una ventana ampliada 900x900 de un sector crítico del circuito."""
    min_x, max_x, min_z, max_z = bbox
    size = 900
    margin = 40
    span = max(max_x - min_x, max_z - min_z, 40.0)
    scale = (size - 2 * margin) / span
    cx = (min_x + max_x) * 0.5
    cz = (min_z + max_z) * 0.5

    def to_px(wx: float, wz: float) -> tuple[int, int]:
        px = int(round(size * 0.5 + (wx - cx) * scale))
        py = int(round(size * 0.5 + (-(wz - cz) if flip_z else (wz - cz)) * scale))
        return px, py

    def in_view(wx: float, wz: float) -> bool:
        pad = span * 0.25
        return (min_x - pad) <= wx <= (max_x + pad) and (min_z - pad) <= wz <= (max_z + pad)

    canvas = canvas_cls(size, size, (18, 22, 28))
    points = trk["points"]
    n = len(points)
    ds = float(trk.get("ds") or 4.0)
    length = n * ds
    hw = float(trk.get("hw") or 7.0)
    road_l = trk.get("roadL") or [hw] * n
    road_r = trk.get("roadR") or [hw] * n
    bar_l = trk.get("barL") or [hw + 4.0] * n
    bar_r = trk.get("barR") or [hw + 4.0] * n

    # 1. Calzada principal y muros barL/barR
    road_px_r = max(2, int(round(hw * scale * 0.85)))
    for i in range(n):
        j = (i + 1) % n
        x0, z0 = float(points[i][0]), float(points[i][2] if len(points[i]) >= 3 else points[i][1])
        x1, z1 = float(points[j][0]), float(points[j][2] if len(points[j]) >= 3 else points[j][1])
        if not (in_view(x0, z0) or in_view(x1, z1)):
            continue
        canvas.line(*to_px(x0, z0), *to_px(x1, z1), (62, 68, 78), radius=road_px_r)
        for side, r_arr, b_arr in ((-1, road_l, bar_l), (1, road_r, bar_r)):
            ra = pose_fn(points, ds, i * ds, side * float(r_arr[i]))
            rb = pose_fn(points, ds, j * ds, side * float(r_arr[j]))
            canvas.line(*to_px(ra[0], ra[1]), *to_px(rb[0], rb[1]), (210, 214, 220), radius=1)
            ba = pose_fn(points, ds, i * ds, side * float(b_arr[i]))
            bb = pose_fn(points, ds, j * ds, side * float(b_arr[j]))
            canvas.line(*to_px(ba[0], ba[1]), *to_px(bb[0], bb[1]), (210, 75, 75), radius=1)

    # 2. Pit lane principal (wallD..outerD) y corredores 3D (entry/exit)
    pit = trk.get("pit")
    if isinstance(pit, dict):
        side = -1 if int(pit.get("side", 1)) < 0 else 1
        wall_d = float(pit.get("wallD") or 10.0)
        outer_d = float(pit.get("outerD") or 24.0)
        lane_s0 = pit.get("laneS0")
        lane_s1 = pit.get("laneS1")
        if lane_s0 is not None and lane_s1 is not None:
            span_m = ((float(lane_s1) - float(lane_s0)) % length + length) % length
            steps = max(2, int(math.ceil(span_m / 4.0)))
            mid_d = side * (wall_d + outer_d) * 0.5
            pit_px_r = max(2, int(round((outer_d - wall_d) * 0.5 * scale * 0.9)))
            for k in range(steps):
                sa = float(lane_s0) + span_m * k / steps
                sb = float(lane_s0) + span_m * (k + 1) / steps
                pa = pose_fn(points, ds, sa, mid_d)
                pb = pose_fn(points, ds, sb, mid_d)
                if in_view(pa[0], pa[1]) or in_view(pb[0], pb[1]):
                    canvas.line(*to_px(pa[0], pa[1]), *to_px(pb[0], pb[1]), (42, 92, 68), radius=pit_px_r)
                wa = pose_fn(points, ds, sa, side * wall_d)
                wb = pose_fn(points, ds, sb, side * wall_d)
                if in_view(wa[0], wa[1]) or in_view(wb[0], wb[1]):
                    canvas.line(*to_px(wa[0], wa[1]), *to_px(wb[0], wb[1]), (250, 210, 70), radius=2)

        for key, col_c in (("entryWaypoints", (70, 215, 130)), ("exitWaypoints", (75, 225, 155))):
            wps = pit.get(key)
            if not isinstance(wps, list) or len(wps) < 2:
                continue
            center, in_pts, out_pts = _sample_corridor_edges(wps, side)
            for k in range(len(wps) - 1):
                if not (in_view(*center[k]) or in_view(*center[k + 1])):
                    continue
                canvas.line(*to_px(*center[k]), *to_px(*center[k + 1]), col_c, radius=2)
                canvas.line(*to_px(*in_pts[k]), *to_px(*in_pts[k + 1]), (255, 145, 50), radius=2)
                canvas.line(*to_px(*out_pts[k]), *to_px(*out_pts[k + 1]), (240, 244, 248), radius=2)
            for k, pt in enumerate(center):
                if in_view(*pt):
                    canvas.disc(*to_px(*pt), 4 if k in (0, len(center) - 1) else 2, (255, 255, 255))

    # 3. Vallas con reja FIA (catchFences) en cian brillante
    for cf in trk.get("catchFences") or []:
        if not isinstance(cf, dict) or cf.get("s0") is None or cf.get("s1") is None:
            continue
        f_side = -1 if int(cf.get("side", 1)) < 0 else 1
        s0, s1 = float(cf["s0"]), float(cf["s1"])
        steps = max(2, int(math.ceil(abs(s1 - s0) / 4.0)))
        for k in range(steps):
            sa = s0 + (s1 - s0) * k / steps
            sb = s0 + (s1 - s0) * (k + 1) / steps
            ia = int(round(sa / ds)) % n
            ib = int(round(sb / ds)) % n
            r_arr = road_l if f_side < 0 else road_r
            b_arr = bar_l if f_side < 0 else bar_r
            if cf.get("useRoadMargin") is not None:
                da = min(float(b_arr[ia]), float(r_arr[ia]) + float(cf["useRoadMargin"]))
                db = min(float(b_arr[ib]), float(r_arr[ib]) + float(cf["useRoadMargin"]))
            else:
                da, db = float(b_arr[ia]), float(b_arr[ib])
            pa = pose_fn(points, ds, sa, f_side * da)
            pb = pose_fn(points, ds, sb, f_side * db)
            if in_view(pa[0], pa[1]) or in_view(pb[0], pb[1]):
                canvas.line(*to_px(pa[0], pa[1]), *to_px(pb[0], pb[1]), (56, 220, 255), radius=2)

    # 4. Edificios OSM (azul claro)
    for b in trk.get("osmBuildings") or []:
        fp = b.get("footprint") if isinstance(b, dict) else None
        if not isinstance(fp, list) or len(fp) < 3:
            continue
        for k in range(len(fp)):
            a, c = fp[k], fp[(k + 1) % len(fp)]
            if in_view(float(a[0]), float(a[1])) or in_view(float(c[0]), float(c[1])):
                canvas.line(*to_px(float(a[0]), float(a[1])), *to_px(float(c[0]), float(c[1])), (120, 175, 245), radius=1)

    canvas.save_png(out_path)


def generate_diagnostic_crops(
    trk: dict[str, Any],
    crops_dir: str,
    canvas_cls: Any,
    pose_fn: Callable[..., tuple[float, float, float, float]],
    flip_z: bool = False,
) -> list[str]:
    """Genera los recortes ampliados pit_entry.png, pit_exit.png y start_finish.png."""
    os.makedirs(crops_dir, exist_ok=True)
    points = trk.get("points") or []
    ds = float(trk.get("ds") or 4.0)
    if len(points) < 4:
        return []
    generated: list[str] = []
    pit = trk.get("pit") if isinstance(trk.get("pit"), dict) else None

    def _bbox_from_wps(wps: list[Any], pad_m: float = 38.0) -> tuple[float, float, float, float]:
        xs = [float(p[0]) for p in wps]
        zs = [float(p[1]) for p in wps]
        return min(xs) - pad_m, max(xs) + pad_m, min(zs) - pad_m, max(zs) + pad_m

    if pit and isinstance(pit.get("entryWaypoints"), list) and len(pit["entryWaypoints"]) >= 2:
        out_p = os.path.join(crops_dir, "pit_entry.png")
        _render_crop(trk, out_p, _bbox_from_wps(pit["entryWaypoints"]), canvas_cls, pose_fn, flip_z)
        generated.append(out_p)

    if pit and isinstance(pit.get("exitWaypoints"), list) and len(pit["exitWaypoints"]) >= 2:
        out_p = os.path.join(crops_dir, "pit_exit.png")
        _render_crop(trk, out_p, _bbox_from_wps(pit["exitWaypoints"]), canvas_cls, pose_fn, flip_z)
        generated.append(out_p)

    start_s = float(trk.get("startS") or 0.0)
    sx, sz = pose_fn(points, ds, start_s, 0.0)[:2]
    out_sf = os.path.join(crops_dir, "start_finish.png")
    _render_crop(trk, out_sf, (sx - 110.0, sx + 110.0, sz - 110.0, sz + 110.0), canvas_cls, pose_fn, flip_z)
    generated.append(out_sf)
    return generated
