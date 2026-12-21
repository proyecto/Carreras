#!/usr/bin/env python3
"""
Proyecta los 14 puntos GPS (lat, lon) de models/tracks/Spa/gps_refs.json al sistema
local (s, d) de models/tracks/spa_ardennes_basic.json mediante ENU + transformación
rígida 2D (rotación + traslación) calibrada sobre centro_linea_salida, arco_semaforos,
eje_interior_t1 y eje_exterior_t1.

Responsabilidad Única (SRP):
- Convertir (lat, lon) a coordenadas métricas locales ENU respecto al ancla.
- Optimizar una transformación rígida 2D (rotación + traslación) contra la polilínea
  de pista usando los 4 puntos de calibración.
- Proyectar todos los puntos sobre `points` e imprimir (id, s, d, residual_m).
"""

from __future__ import annotations

import json
import math
import os
import sys
from typing import Any

EARTH_R = 6378137.0


def latlon_to_enu(lat: float, lon: float, lat0: float, lon0: float) -> tuple[float, float]:
    """Convierte (lat, lon) en grados a (east_m, north_m) respecto a (lat0, lon0)."""
    dlat = math.radians(lat - lat0)
    dlon = math.radians(lon - lon0)
    east = dlon * EARTH_R * math.cos(math.radians(lat0))
    north = dlat * EARTH_R
    return east, north


def track_pose(points: list[list[float]], ds: float, s: float) -> tuple[float, float, float, float]:
    """Devuelve (x, z, tx, tz) en la abscisa s sobre la polilínea cerrada."""
    n = len(points)
    f = ((s / ds) % n + n) % n
    i0 = int(math.floor(f)) % n
    i1 = (i0 + 1) % n
    t = f - math.floor(f)
    p0, p1 = points[i0], points[i1]
    x0, z0 = p0[0], (p0[2] if len(p0) >= 3 else p0[1])
    x1, z1 = p1[0], (p1[2] if len(p1) >= 3 else p1[1])
    x = x0 + (x1 - x0) * t
    z = z0 + (z1 - z0) * t
    dx, dz = x1 - x0, z1 - z0
    l = math.hypot(dx, dz) or 1.0
    return x, z, dx / l, dz / l


def project_to_track(points: list[list[float]], ds: float, wx: float, wz: float) -> tuple[float, float, float, float, float]:
    """Proyecta (wx, wz) sobre la polilínea cerrada y devuelve (s, d_signed, dist, px, pz)."""
    n = len(points)
    best_d2 = float("inf")
    best_s = 0.0
    best_d = 0.0
    best_px = 0.0
    best_pz = 0.0
    for i in range(n):
        j = (i + 1) % n
        p0, p1 = points[i], points[j]
        ax, az = p0[0], (p0[2] if len(p0) >= 3 else p0[1])
        bx, bz = p1[0], (p1[2] if len(p1) >= 3 else p1[1])
        abx, abz = bx - ax, bz - az
        ab2 = abx * abx + abz * abz
        if ab2 <= 1e-12:
            continue
        t = max(0.0, min(1.0, ((wx - ax) * abx + (wz - az) * abz) / ab2))
        px, pz = ax + abx * t, az + abz * t
        rx, rz = wx - px, wz - pz
        d2 = rx * rx + rz * rz
        if d2 < best_d2:
            best_d2 = d2
            seg_len = math.sqrt(ab2)
            tx, tz = abx / seg_len, abz / seg_len
            nx, nz = -tz, tx
            best_d = rx * nx + rz * nz
            best_s = (i + t) * ds
            best_px, best_pz = px, pz
    return best_s, best_d, math.sqrt(best_d2), best_px, best_pz


def fit_rigid_2d(src: list[tuple[float, float]], dst: list[tuple[float, float]]) -> tuple[float, float, float]:
    """Ajuste rígido 2D óptimo (rotación theta + traslación tx, tz) por Kabsch 2D."""
    m = len(src)
    sx = sum(p[0] for p in src) / m
    sy = sum(p[1] for p in src) / m
    dx = sum(p[0] for p in dst) / m
    dy = sum(p[1] for p in dst) / m
    c_num = 0.0
    s_num = 0.0
    for (x, y), (u, v) in zip(src, dst):
        xc, yc = x - sx, y - sy
        uc, vc = u - dx, v - dy
        c_num += xc * uc + yc * vc
        s_num += xc * vc - yc * uc
    theta = math.atan2(s_num, c_num)
    ct, st = math.cos(theta), math.sin(theta)
    tx = dx - (ct * sx - st * sy)
    tz = dy - (st * sx + ct * sy)
    return theta, tx, tz


def apply_rigid(theta: float, tx: float, tz: float, x: float, y: float) -> tuple[float, float]:
    """Aplica la transformación rígida 2D (theta, tx, tz) a un punto (x, y)."""
    ct, st = math.cos(theta), math.sin(theta)
    return ct * x - st * y + tx, st * x + ct * y + tz


def main() -> int:
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    gps_path = os.path.join(root, "models/tracks/Spa/gps_refs.json")
    trk_path = os.path.join(root, "models/tracks/spa_ardennes_basic.json")

    gps: dict[str, Any] = json.load(open(gps_path, encoding="utf-8"))
    trk: dict[str, Any] = json.load(open(trk_path, encoding="utf-8"))

    anchor = gps["anchor"]
    lat0, lon0 = float(anchor["lat"]), float(anchor["lon"])
    exp_s = float(anchor.get("expectedS", trk.get("startS", 340)))
    points = trk["points"]
    ds = float(trk.get("ds", 4.0))
    n = len(points)
    road_l = trk.get("roadL") or [7.0] * n
    road_r = trk.get("roadR") or [7.0] * n

    enu: dict[str, tuple[float, float]] = {}
    for p in gps["points"]:
        e, nn = latlon_to_enu(p["lat"], p["lon"], lat0, lon0)
        # Convertimos ENU a marco derecho compatible con (x, z) del motor: (e, -n) tiene misma quiralidad
        enu[p["id"]] = (e, -nn)

    # Inicialización con centro_linea_salida -> arco_semaforos
    ax, az, tx0, tz0 = track_pose(points, ds, exp_s)
    e_ar, z_ar = enu["arco_semaforos"]
    ang_src = math.atan2(z_ar, e_ar)
    ang_dst = math.atan2(tz0, tx0)
    theta = ang_dst - ang_src
    tx, tz = ax, az

    # Refinamiento rígido 2D iterativo usando los 4 puntos de calibración:
    # centro_linea_salida (d=0), arco_semaforos (d=0), eje_interior_t1 (d=+roadR), eje_exterior_t1 (d=-roadL)
    calib_specs = [
        ("centro_linea_salida", 0.0),
        ("arco_semaforos", 0.0),
        ("eje_interior_t1", +1.0),
        ("eje_exterior_t1", -1.0),
    ]
    for _ in range(12):
        src_pts: list[tuple[float, float]] = []
        dst_pts: list[tuple[float, float]] = []
        for cid, edge_sign in calib_specs:
            sx, sy = enu[cid]
            wx, wz = apply_rigid(theta, tx, tz, sx, sy)
            s_p, _, _, px, pz = project_to_track(points, ds, wx, wz)
            if cid == "centro_linea_salida":
                px, pz, tpx, tpz = track_pose(points, ds, exp_s)
            else:
                px, pz, tpx, tpz = track_pose(points, ds, s_p)
            idx = int(round(s_p / ds)) % n
            nx_p, nz_p = -tpz, tpx
            target_d = road_r[idx] if edge_sign > 0 else (-road_l[idx] if edge_sign < 0 else 0.0)
            src_pts.append((sx, sy))
            dst_pts.append((px + nx_p * target_d, pz + nz_p * target_d))
        theta, tx, tz = fit_rigid_2d(src_pts, dst_pts)

    print(f"Transformación rígida 2D: theta={math.degrees(theta):.3f}°, tx={tx:.2f} m, tz={tz:.2f} m\n")
    print(f"{'id':<28} {'s (m)':>8} {'d (m)':>9} {'residual_m':>11} {'side':>6}")
    print("-" * 66)

    for p in gps["points"]:
        pid = p["id"]
        sx, sy = enu[pid]
        wx, wz = apply_rigid(theta, tx, tz, sx, sy)
        s_val, d_val, dist, _, _ = project_to_track(points, ds, wx, wz)
        idx = int(round(s_val / ds)) % n
        if pid in ("centro_linea_salida", "arco_semaforos"):
            res = abs(d_val)
        elif pid == "eje_interior_t1":
            res = abs(d_val - road_r[idx])
        elif pid == "eje_exterior_t1":
            res = abs(d_val + road_l[idx])
        else:
            res = dist
        side = -1 if d_val < 0 else 1
        print(f"{pid:<28} {s_val:8.2f} {d_val:+9.2f} {res:11.2f} {side:>6d}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
