#!/usr/bin/env python3
"""
scripts/track-pipeline/lib/osm_aux_roads_extractor.py

Responsabilidad Única (SRP):
- Extraer automáticamente viales secundarios decorativos no transitables desde OSM
  (como pit lanes antiguos de resistencia / Support Pit Lane) distintos del pit lane principal.
- Remuestrear su polilínea 3D en formato compatible con renderWorldPitCorridor
  ([x, z, y, inW, outW, innerWall, outerWall]) sin invadir la calzada principal.
- Escribir <trackDir>/source/osm_aux_roads.json.
"""

from __future__ import annotations

import json
import math
import os
import sys
from typing import Any

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from osm_pit_corridor import resample_catmull_2d
from osm_pit_extractor import _build_aligner, _project_point


def _smooth_1d(vals: list[float], passes: int = 4) -> list[float]:
    """Suaviza una serie 1D manteniendo fijos los extremos."""
    cur = list(vals)
    m = len(cur)
    if m < 3:
        return cur
    for _ in range(passes):
        cur = [cur[0]] + [0.25 * cur[k - 1] + 0.5 * cur[k] + 0.25 * cur[k + 1] for k in range(1, m - 1)] + [cur[-1]]
    return cur


def extract_osm_aux_roads(track_dir: str) -> str | None:
    """Extrae pit lanes secundarios (ej. Support Pit Lane) a source/osm_aux_roads.json."""
    src_dir = os.path.join(track_dir, "source")
    osm_path = os.path.join(src_dir, "osm_raw.json")
    cl_path = os.path.join(track_dir, "01_centerline.json")
    osm_cl_path = os.path.join(src_dir, "centerline_osm.json")
    if not (os.path.exists(osm_path) and os.path.exists(cl_path) and os.path.exists(osm_cl_path)):
        return None

    osm = json.load(open(osm_path, encoding="utf-8"))
    cl = json.load(open(cl_path, encoding="utf-8"))
    osm_cl = json.load(open(osm_cl_path, encoding="utf-8"))
    pts = cl["points"]
    n = len(pts)
    ds = float(cl.get("meta", {}).get("ds") or cl.get("sampleStepM") or 4.0)
    hw = float(cl.get("meta", {}).get("hw") or 7.0)
    c2_path = os.path.join(track_dir, "02_surfaces_compiled.json")
    c2 = json.load(open(c2_path, encoding="utf-8")) if os.path.exists(c2_path) else {}
    road_l = c2.get("roadL") or [hw] * n
    road_r = c2.get("roadR") or [hw] * n
    bar_l = c2.get("barL") or [hw + 4.2] * n
    bar_r = c2.get("barR") or [hw + 4.2] * n

    pit_path = os.path.join(src_dir, "osm_pit_lane.json")
    pit_src = ""
    if os.path.exists(pit_path):
        pit_src = str(json.load(open(pit_path, encoding="utf-8")).get("source") or "")

    osm_pts = osm_cl.get("coordinates") or osm_cl.get("points") or []
    osm_coords = [(float(p[0]), float(p[1])) for p in osm_pts if len(p) >= 2]
    if n < 4 or len(osm_coords) < 4:
        return None

    nodes = {el["id"]: (el["lat"], el["lon"]) for el in osm["elements"] if el["type"] == "node"}
    to_xz = _build_aligner(osm_coords, pts)
    total_track_l = n * ds

    def track_pose(s_val: float, d_signed: float) -> tuple[float, float, float]:
        f = (s_val / ds) % n
        i0 = int(math.floor(f)) % n
        i1 = (i0 + 1) % n
        frac = f - math.floor(f)
        x0, y0, z0 = float(pts[i0][0]), float(pts[i0][1]), float(pts[i0][2])
        x1, y1, z1 = float(pts[i1][0]), float(pts[i1][1]), float(pts[i1][2])
        tx, tz = x1 - x0, z1 - z0
        tl = math.hypot(tx, tz) or 1.0
        nx, nz = -tz / tl, tx / tl
        return (
            x0 + (x1 - x0) * frac + nx * d_signed,
            y0 + (y1 - y0) * frac,
            z0 + (z1 - z0) * frac + nz * d_signed,
        )

    aux_roads: list[dict[str, Any]] = []
    for el in osm["elements"]:
        if el["type"] != "way":
            continue
        wid = f"osm_way_{el['id']}"
        if wid == pit_src:
            continue
        tags = el.get("tags") or {}
        name = str(tags.get("name") or "").strip()
        if "pit" not in name.lower():
            continue
        nds = [nid for nid in (el.get("nodes") or []) if nid in nodes]
        if len(nds) < 5:
            continue
        raw_2d = [to_xz(*nodes[nid]) for nid in nds]
        projs = [_project_point(x, z, pts, ds) for x, z in raw_2d]
        near_d = [abs(p[1]) for p in projs]
        if min(near_d) > 28.0:
            continue
        total_len = sum(math.hypot(raw_2d[k + 1][0] - raw_2d[k][0], raw_2d[k + 1][1] - raw_2d[k][1]) for k in range(len(raw_2d) - 1))
        if total_len < 80.0:
            continue

        # Determinar lado predominante y asegurar sentido creciente en s
        side = -1 if sum(1 for p in projs if p[1] < 0) > len(projs) * 0.5 else 1
        s0_raw, s1_raw = projs[0][0], projs[-1][0]
        if s1_raw < s0_raw and (s0_raw - s1_raw) < total_track_l * 0.5:
            raw_2d.reverse()
            projs.reverse()

        # Recortar únicamente los extremos donde el vial OSM cruza al otro lado de la pista
        valid_idx = [k for k, p in enumerate(projs) if p[1] * side >= 1.5]
        if len(valid_idx) < 4:
            continue
        k_first, k_last = valid_idx[0], valid_idx[-1]
        s_start = projs[k_first][0]
        s_end = projs[k_last][0]
        span_s = ((s_end - s_start) % total_track_l + total_track_l) % total_track_l
        if span_s < 60.0 or span_s > total_track_l * 0.45:
            continue

        # Muestrear continuamente en s cada 6 m (sin huecos ni puentes) siempre fuera de la barrera principal
        half_w = 3.4
        n_steps = max(8, int(math.ceil(span_s / 6.0)))
        s_list: list[float] = []
        d_list: list[float] = []
        bar_arr = bar_l if side < 0 else bar_r
        for k in range(n_steps + 1):
            s_cur = (s_start + span_s * k / n_steps) % total_track_l
            idx = int(round(s_cur / ds)) % n
            # Interpolar sd OSM más cercano en s
            osm_d = max(
                (p[1] * side for p in projs[k_first : k_last + 1] if abs(p[0] - s_cur) <= 18.0),
                default=float(bar_arr[idx]) + half_w + 0.6,
            )
            min_d = float(bar_arr[idx]) + half_w + 0.55
            d_target = max(min_d, min(min_d + 8.0, osm_d))
            s_list.append(s_cur)
            d_list.append(d_target)

        d_smooth = _smooth_1d(d_list, passes=6)
        raw_ys = [track_pose(s_list[k], side * d_smooth[k])[1] for k in range(len(s_list))]
        ys = _smooth_1d(raw_ys, passes=3)

        waypoints: list[list[float | int]] = []
        for k in range(len(s_list)):
            wx, _, wz = track_pose(s_list[k], side * d_smooth[k])
            waypoints.append([round(wx, 2), round(wz, 2), round(ys[k], 2), half_w, half_w, 0, 1])

        aux_roads.append({
            "name": name or "Support Pit Lane",
            "source": wid,
            "kind": "support_pit_lane",
            "side": side,
            "halfWidth": half_w,
            "waypoints": waypoints,
        })

    out_path = os.path.join(src_dir, "osm_aux_roads.json")
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(aux_roads, f, separators=(",", ":"))
    print(f"[OSM Aux] Extraídos {len(aux_roads)} viales secundarios decorativos -> {out_path}")
    return out_path


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Uso: python3 osm_aux_roads_extractor.py <trackDir>", file=sys.stderr)
        sys.exit(1)
    extract_osm_aux_roads(sys.argv[1])
