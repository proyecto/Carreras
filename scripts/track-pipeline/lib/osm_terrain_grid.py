#!/usr/bin/env python3
"""
scripts/track-pipeline/lib/osm_terrain_grid.py

Responsabilidad Única (SRP):
- Hornear una rejilla 3D de terreno real (source/terrain_grid.json) a partir de las
  teselas DEM Terrarium cacheadas, alineada al datum Y exacto del circuito.
- Tallar y suavizar previamente bajo pista principal, entrada/salida de boxes
  (entryWaypoints/exitWaypoints), escapatorias (escapeIslands), gradas y edificios OSM
  para eliminar cuñas verdes y desniveles irreales en circuitos con mucho relieve.
"""

from __future__ import annotations

import json
import math
import os
import sys
from typing import Any

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from osm_terrain_dem import _build_inverse_aligner, _load_terrarium_tiles, _sample_terrarium


def _smoothstep(a: float, b: float, x: float) -> float:
    """Interpolación hermítica suave en [0, 1]."""
    if b <= a:
        return 1.0 if x >= b else 0.0
    t = max(0.0, min(1.0, (x - a) / (b - a)))
    return t * t * (3.0 - 2.0 * t)


def _dist_seg_2d(px: float, pz: float, ax: float, az: float, bx: float, bz: float) -> tuple[float, float]:
    """Devuelve (distancia_2d, t_en_[0,1]) del punto (px, pz) al segmento (a, b)."""
    abx, abz = bx - ax, bz - az
    ab2 = abx * abx + abz * abz
    t = 0.0 if ab2 < 1e-6 else max(0.0, min(1.0, ((px - ax) * abx + (pz - az) * abz) / ab2))
    return math.hypot(px - (ax + abx * t), pz - (az + abz * t)), t


def bake_terrain_grid(track_dir: str, cell_m: float = 20.0, pad_m: float = 120.0) -> str | None:
    """Hornea source/terrain_grid.json combinando DEM real y tallado de carreteras/gradas."""
    src_dir = os.path.join(track_dir, "source")
    cl_path = os.path.join(track_dir, "01_centerline.json")
    osm_cl_path = os.path.join(src_dir, "centerline_osm.json")
    tile_dir = os.path.join(src_dir, "dem_tiles")
    if not (os.path.exists(cl_path) and os.path.exists(osm_cl_path) and os.path.isdir(tile_dir)):
        return None

    c1 = json.load(open(cl_path, encoding="utf-8"))
    osm_cl = json.load(open(osm_cl_path, encoding="utf-8"))
    c2_path = os.path.join(track_dir, "02_surfaces_compiled.json")
    c2 = json.load(open(c2_path, encoding="utf-8")) if os.path.exists(c2_path) else {}
    c4_path = os.path.join(track_dir, "04_furniture_compiled.json")
    c4 = json.load(open(c4_path, encoding="utf-8")) if os.path.exists(c4_path) else {}

    pts = c1["points"]
    ds = float(c1.get("sampleStepM") or c1.get("meta", {}).get("ds") or 4.0)
    n = len(pts)
    osm_pts = osm_cl.get("coordinates") or osm_cl.get("points") or []
    osm_coords = [(float(p[0]), float(p[1])) for p in osm_pts if len(p) >= 2]
    if n < 4 or len(osm_coords) < 4:
        return None

    xz_to_ll = _build_inverse_aligner(osm_coords, pts)
    tiles = _load_terrarium_tiles(osm_coords, tile_dir, force=False)

    # Calibrar el datum Y (diferencia mediana entre Y del circuito y DEM bruto)
    deltas = []
    for i in range(0, n, max(1, n // 120)):
        dem_y = _sample_terrarium(*xz_to_ll(pts[i][0], pts[i][2]), tiles)
        deltas.append(float(pts[i][1]) - dem_y)
    deltas.sort()
    y_datum_offset = deltas[len(deltas) // 2] if deltas else 0.0

    # Recolectar segmentos 3D tallados: (ax, az, ay, bx, bz, by, flat_r, blend_r)
    carve_segs: list[tuple[float, float, float, float, float, float, float, float]] = []
    bar_l = c2.get("barL") or [12.0] * n
    bar_r = c2.get("barR") or [12.0] * n
    road_l = c2.get("roadL") or [6.0] * n
    road_r = c2.get("roadR") or [6.0] * n
    bank_arr = c2.get("bank") or [0.0] * n

    # 1. Calzada principal + escapatorias hasta barL/barR (submuestreada cada ~12 m)
    stride = max(1, int(round(12.0 / max(1.0, ds))))
    for i in range(0, n, stride):
        j = (i + stride) % n
        b_max = max(float(bar_l[i]), float(bar_r[i]), float(bar_l[j]), float(bar_r[j]))
        bank_drop = max(abs(float(bank_arr[i])), abs(float(bank_arr[j]))) * b_max
        drop = 0.35 + bank_drop
        carve_segs.append(
            (pts[i][0], pts[i][2], pts[i][1] - drop, pts[j][0], pts[j][2], pts[j][1] - drop, b_max + 3.0, 26.0)
        )

    # 2. Entrada y salida de boxes 3D (entryWaypoints / exitWaypoints)
    pit = c2.get("pit") if isinstance(c2.get("pit"), dict) else None
    if pit:
        for key, def_w in (("entryWaypoints", 5.0), ("exitWaypoints", 5.0)):
            wps = pit.get(key)
            if not isinstance(wps, list) or len(wps) < 2:
                continue
            for k in range(len(wps) - 1):
                a, b = wps[k], wps[k + 1]
                hw_p = max(def_w, float(a[3] if len(a) >= 4 else def_w), float(a[4] if len(a) >= 5 else def_w)) + 2.5
                ay = float(a[2]) - 0.18 if len(a) >= 3 else 0.0
                by = float(b[2]) - 0.18 if len(b) >= 3 else ay
                carve_segs.append((float(a[0]), float(a[1]), ay, float(b[0]), float(b[1]), by, hw_p, 18.0))

    # 3. Escapatorias con isleta (escapeIslands)
    for isl in c2.get("escapeIslands") or []:
        wps = isl.get("escapeWaypoints") if isinstance(isl, dict) else None
        if not isinstance(wps, list) or len(wps) < 2:
            continue
        i_en = int(round(float(isl.get("sEntry", 0.0)) / ds)) % n
        i_ex = int(round(float(isl.get("sExit", 0.0)) / ds)) % n
        y_en, y_ex = float(pts[i_en][1]) - 0.16, float(pts[i_ex][1]) - 0.16
        hw_e = float(isl.get("roadWidth", 11.0)) * 0.5 + 3.5
        for k in range(len(wps) - 1):
            t0, t1 = k / (len(wps) - 1), (k + 1) / (len(wps) - 1)
            ay, by = y_en + (y_ex - y_en) * t0, y_en + (y_ex - y_en) * t1
            carve_segs.append((float(wps[k][0]), float(wps[k][1]), ay, float(wps[k + 1][0]), float(wps[k + 1][1]), by, hw_e, 18.0))

    # 3b. Viales secundarios decorativos (ej. Support Pit Lane)
    aux_path = os.path.join(src_dir, "osm_aux_roads.json")
    if os.path.exists(aux_path):
        for road in json.load(open(aux_path, encoding="utf-8")) or []:
            wps = road.get("waypoints") if isinstance(road, dict) else None
            if not isinstance(wps, list) or len(wps) < 2:
                continue
            hw_a = float(road.get("halfWidth", 4.2)) + 2.5
            for k in range(len(wps) - 1):
                a, b = wps[k], wps[k + 1]
                ay = float(a[2]) - 0.22 if len(a) >= 3 else 0.0
                by = float(b[2]) - 0.22 if len(b) >= 3 else ay
                carve_segs.append((float(a[0]), float(a[1]), ay, float(b[0]), float(b[1]), by, hw_a, 16.0))

    # 4. Gradas y edificios OSM (aplanados a su cota base para no enterrar ninguno)
    carve_discs: list[tuple[float, float, float, float, float]] = []
    all_stands = list(c4.get("stands") or [])
    if isinstance(c4.get("stand"), dict) and c4["stand"].get("s0") is not None:
        all_stands.append(c4["stand"])
    for st in all_stands:
        if not isinstance(st, dict) or st.get("s0") is None or st.get("s1") is None:
            continue
        s0, s1 = float(st["s0"]), float(st["s1"])
        st_side = -1 if float(st.get("side", -1)) < 0 else 1
        d0, d1 = abs(float(st.get("d0", 14.0))), abs(float(st.get("d1", 32.0)))
        d_mid = (d0 + d1) * 0.5
        r_st = max(12.0, abs(d1 - d0) * 0.6 + 6.0)
        steps = max(2, int(math.ceil(abs(s1 - s0) / 14.0)))
        for k in range(steps + 1):
            s_val = s0 + (s1 - s0) * k / steps
            idx = int(round(s_val / ds)) % n
            p0, p1 = pts[idx], pts[(idx + 1) % n]
            tx, tz = p1[0] - p0[0], p1[2] - p0[2]
            tl = math.hypot(tx, tz) or 1.0
            nx, nz = (-tz / tl) * st_side, (tx / tl) * st_side
            carve_discs.append((p0[0] + nx * d_mid, p0[2] + nz * d_mid, p0[1] - 0.25, r_st, 18.0))

    for b in c4.get("osmBuildings") or []:
        if not isinstance(b, dict) or b.get("cx") is None or b.get("cz") is None:
            continue
        cx_b, cz_b = float(b["cx"]), float(b["cz"])
        near_i = min(range(0, n, 4), key=lambda k: (pts[k][0] - cx_b) ** 2 + (pts[k][2] - cz_b) ** 2)
        r_b = max(10.0, math.hypot(float(b.get("length", 12.0)), float(b.get("width", 10.0))) * 0.55 + 4.0)
        carve_discs.append((cx_b, cz_b, float(pts[near_i][1]) - 0.25, r_b, 16.0))

    # 5. Parkings de autocaravanas (caravanParks / caravanPark): explanada nivelada para evitar enterramientos
    caravan_parks: list[dict[str, Any]] = []
    if isinstance(c4.get("caravanParks"), list) and c4["caravanParks"]:
        caravan_parks.extend(cp for cp in c4["caravanParks"] if isinstance(cp, dict))
    elif isinstance(c4.get("caravanPark"), dict):
        caravan_parks.append(c4["caravanPark"])
    for cp in caravan_parks:
        if cp.get("s0") is None or cp.get("s1") is None:
            continue
        cp_s0, cp_s1 = float(cp["s0"]), float(cp["s1"])
        cp_side = -1 if float(cp.get("side", -1)) < 0 else 1
        d0_cp = abs(float(cp.get("d0", 25.0)))
        rows_cp = max(1, int(cp.get("rows", 2)))
        row_sp = float(cp.get("rowSpacing", 10.5))
        pad_depth = rows_cp * row_sp + 10.0
        steps_cp = max(2, int(math.ceil(abs(cp_s1 - cp_s0) / 14.0)))
        for k in range(steps_cp + 1):
            s_val = cp_s0 + (cp_s1 - cp_s0) * k / steps_cp
            idx = int(round(s_val / ds)) % n
            p0, p1 = pts[idx], pts[(idx + 1) % n]
            tx, tz = p1[0] - p0[0], p1[2] - p0[2]
            tl = math.hypot(tx, tz) or 1.0
            nx, nz = (-tz / tl) * cp_side, (tx / tl) * cp_side
            bar_d = float(bar_l[idx] if cp_side < 0 else bar_r[idx])
            d_in = max(d0_cp - 2.0, bar_d + 3.0)
            d_mid = d_in + pad_depth * 0.5
            r_cp = max(14.0, pad_depth * 0.55 + 6.0)
            carve_discs.append((p0[0] + nx * d_mid, p0[2] + nz * d_mid, float(p0[1]) - 0.15, r_cp, 22.0))

    xs = [p[0] for p in pts]
    zs = [p[2] for p in pts]
    x0 = math.floor((min(xs) - pad_m) / cell_m) * cell_m
    z0 = math.floor((min(zs) - pad_m) / cell_m) * cell_m
    x1 = math.ceil((max(xs) + pad_m) / cell_m) * cell_m
    z1 = math.ceil((max(zs) + pad_m) / cell_m) * cell_m
    w = int(round((x1 - x0) / cell_m)) + 1
    h = int(round((z1 - z0) / cell_m)) + 1

    # Rejilla espacial auxiliar para acelerar consultas de carve_segs
    grid_y: list[float] = [0.0] * (w * h)
    for iz in range(h):
        wz = z0 + iz * cell_m
        for ix in range(w):
            wx = x0 + ix * cell_m
            dem_h = _sample_terrarium(*xz_to_ll(wx, wz), tiles) + y_datum_offset
            best_w = 0.0
            best_dist = float("inf")
            carve_y = dem_h
            for ax, az, ay, bx, bz, by, flat_r, blend_r in carve_segs:
                max_r = flat_r + blend_r
                if wx < min(ax, bx) - max_r or wx > max(ax, bx) + max_r or wz < min(az, bz) - max_r or wz > max(az, bz) + max_r:
                    continue
                dist, t = _dist_seg_2d(wx, wz, ax, az, bx, bz)
                if dist < max_r:
                    wt = 1.0 - _smoothstep(flat_r, max_r, dist)
                    seg_y = ay + (by - ay) * t
                    if wt > best_w + 1e-6 or (abs(wt - best_w) <= 1e-6 and dist < best_dist):
                        best_w = wt
                        best_dist = dist
                        carve_y = seg_y
            for dx_c, dz_c, dy_c, flat_r, blend_r in carve_discs:
                dist = math.hypot(wx - dx_c, wz - dz_c)
                if dist < flat_r + blend_r:
                    wt = 1.0 - _smoothstep(flat_r, flat_r + blend_r, dist)
                    if wt > best_w + 1e-6 or (abs(wt - best_w) <= 1e-6 and dist < best_dist):
                        best_w = wt
                        best_dist = dist
                        carve_y = dy_c
            final_y = dem_h * (1.0 - best_w) + carve_y * best_w
            grid_y[iz * w + ix] = final_y

    # Garantía estricta 3D: ninguna interpolación bilineal de la rejilla puede superar la calzada ni el pit
    def _enforce_below(px: float, pz: float, max_y: float) -> None:
        fx, fz = (px - x0) / cell_m, (pz - z0) / cell_m
        ix, iz = int(math.floor(fx)), int(math.floor(fz))
        if ix < 0 or iz < 0 or ix >= w - 1 or iz >= h - 1:
            return
        tx, tz = fx - ix, fz - iz
        o = iz * w + ix
        interp = (
            (grid_y[o] * (1.0 - tx) + grid_y[o + 1] * tx) * (1.0 - tz)
            + (grid_y[o + w] * (1.0 - tx) + grid_y[o + w + 1] * tx) * tz
        )
        excess = interp - max_y
        if excess > 0.0:
            for c_idx in (o, o + 1, o + w, o + w + 1):
                grid_y[c_idx] -= excess

    for _ in range(2):
        for i in range(n):
            p0, p1 = pts[i], pts[(i + 1) % n]
            tx, tz = p1[0] - p0[0], p1[2] - p0[2]
            tl = math.hypot(tx, tz) or 1.0
            nx, nz = -tz / tl, tx / tl
            bk = float(bank_arr[i])
            _enforce_below(p0[0], p0[2], float(p0[1]) - 0.25)
            for d_s in (-float(road_l[i]), float(road_r[i])):
                y_edge = float(p0[1]) - abs(bk * d_s) - 0.25
                _enforce_below(p0[0] + nx * d_s, p0[2] + nz * d_s, y_edge)
        if pit:
            for key in ("entryWaypoints", "exitWaypoints"):
                for wp in pit.get(key) or []:
                    if isinstance(wp, list) and len(wp) >= 3 and wp[2] is not None:
                        _enforce_below(float(wp[0]), float(wp[1]), float(wp[2]) - 0.25)
        for isl in c2.get("escapeIslands") or []:
            wps = isl.get("escapeWaypoints") if isinstance(isl, dict) else None
            if not isinstance(wps, list) or len(wps) < 2:
                continue
            i_en = int(round(float(isl.get("sEntry", 0.0)) / ds)) % n
            i_ex = int(round(float(isl.get("sExit", 0.0)) / ds)) % n
            y_en, y_ex = float(pts[i_en][1]), float(pts[i_ex][1])
            for k, wp in enumerate(wps):
                t_e = k / (len(wps) - 1)
                _enforce_below(float(wp[0]), float(wp[1]), y_en + (y_ex - y_en) * t_e - 0.25)

    grid_y = [round(v, 1) for v in grid_y]

    out_path = os.path.join(src_dir, "terrain_grid.json")
    payload = {"x0": round(x0, 1), "z0": round(z0, 1), "cell": round(cell_m, 1), "w": w, "h": h, "y": grid_y}
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(payload, f, separators=(",", ":"))
    print(f"[DEM Grid] Rejilla 3D tallada generada: {out_path} ({w}x{h} celdas @ {cell_m:.0f} m)")
    return out_path


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Uso: python3 osm_terrain_grid.py <trackDir>", file=sys.stderr)
        sys.exit(1)
    bake_terrain_grid(sys.argv[1])
