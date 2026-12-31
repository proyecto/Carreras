#!/usr/bin/env python3
"""
scripts/track-pipeline/lib/osm_features_extractor.py

Responsabilidad Única (SRP):
- Extraer automáticamente bosques (ways + multipolígonos), búnkers de grava reales,
  edificios/gradas, pit lane y escapatorias de chicane desde source/osm_raw.json.
- Alinear rígidamente todas las coordenadas OSM (rotación UTM + traslación) sobre
  el 01_centerline.json activo (funciona tanto con OSM geo como con CSV TUMFTM).
- Alinear automáticamente las cotas DEM (elevKnots) al origen s de un CSV TUMFTM.
"""

import json
import math
import os
from typing import Any

from osm_buildings_extractor import extract_osm_buildings_and_bridges
from osm_camping_extractor import extract_osm_caravan_parks
from osm_escape_extractor import extract_osm_and_sat_escapes
from osm_pit_extractor import _build_aligner, _project_point, extract_osm_pit_lane
from sat_building_analyzer import analyze_track_architecture

EARTH_R = 6371000.0


def _point_in_poly(x: float, z: float, poly: list[tuple[float, float]]) -> bool:
    """Test ray-casting 2D para comprobar si (x, z) está dentro de un polígono."""
    inside = False
    j = len(poly) - 1
    for i in range(len(poly)):
        xi, zi = poly[i]
        xj, zj = poly[j]
        if ((zi > z) != (zj > z)) and (x < (xj - xi) * (z - zi) / ((zj - zi) or 1e-9) + xi):
            inside = not inside
        j = i
    return inside


def _extract_relation_outer_polys(
    osm: dict[str, Any],
    nodes: dict[int, tuple[float, float]],
    to_xz: Any,
    predicate: Any,
) -> list[list[tuple[float, float]]]:
    """Ensambla los anillos exteriores de relaciones multipolígono OSM (ej. bosques grandes)."""
    ways_by_id = {el["id"]: el.get("nodes") or [] for el in osm["elements"] if el["type"] == "way"}
    polys: list[list[tuple[float, float]]] = []
    for el in osm["elements"]:
        if el["type"] != "relation" or not predicate(el.get("tags") or {}):
            continue
        segs = [
            list(ways_by_id[m["ref"]])
            for m in (el.get("members") or [])
            if m.get("type") == "way"
            and m.get("role", "outer") in ("outer", "")
            and m.get("ref") in ways_by_id
            and len(ways_by_id[m["ref"]]) >= 2
        ]
        while segs:
            ring = segs.pop(0)
            changed = True
            while changed and ring[0] != ring[-1]:
                changed = False
                for idx, s in enumerate(segs):
                    if s[0] == ring[-1]:
                        ring.extend(s[1:])
                        segs.pop(idx)
                        changed = True
                        break
                    if s[-1] == ring[-1]:
                        ring.extend(list(reversed(s))[1:])
                        segs.pop(idx)
                        changed = True
                        break
            if len(ring) >= 4:
                poly = [to_xz(*nodes[nid]) for nid in ring if nid in nodes]
                if len(poly) >= 3:
                    polys.append(poly)
    return polys


def align_elev_knots_to_tum_csv(
    osm_coords: list[tuple[float, float]],
    elev_knots: list[list[float]],
    tum_csv_path: str,
) -> list[list[float]]:
    """Calcula el desfase de origen s entre OSM y un CSV TUMFTM y alinea elevKnots automáticamente."""
    tum_pts: list[tuple[float, float]] = []
    with open(tum_csv_path, encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#"):
                continue
            parts = line.split(",")
            if len(parts) >= 2:
                tum_pts.append((float(parts[0]), -float(parts[1])))
    if len(tum_pts) < 10:
        return elev_knots

    cum_t = [0.0]
    for i in range(len(tum_pts) - 1):
        cum_t.append(cum_t[-1] + math.hypot(tum_pts[i + 1][0] - tum_pts[i][0], tum_pts[i + 1][1] - tum_pts[i][1]))
    len_t = cum_t[-1] + math.hypot(tum_pts[0][0] - tum_pts[-1][0], tum_pts[0][1] - tum_pts[-1][1])

    lat0 = sum(c[0] for c in osm_coords) / len(osm_coords)
    lon0 = sum(c[1] for c in osm_coords) / len(osm_coords)
    cos0 = math.cos(math.radians(lat0))
    osm_xz = [(math.radians(lon - lon0) * EARTH_R * cos0, -math.radians(lat - lat0) * EARTH_R) for lat, lon in osm_coords]
    cum_o = [0.0]
    for i in range(len(osm_xz) - 1):
        cum_o.append(cum_o[-1] + math.hypot(osm_xz[i + 1][0] - osm_xz[i][0], osm_xz[i + 1][1] - osm_xz[i][1]))

    i_osm_n = min(range(len(osm_xz)), key=lambda i: osm_xz[i][1])
    i_tum_n = min(range(len(tum_pts)), key=lambda i: tum_pts[i][1])
    shift = (cum_t[i_tum_n] - cum_o[i_osm_n]) % len_t

    aligned = sorted([[round((k[0] + shift) % len_t, 1), k[1]] for k in elev_knots[:-1]], key=lambda x: x[0])
    if aligned:
        aligned.append([round(len_t, 1), aligned[0][1]])
    return aligned


def _sample_side_runs(
    pts: list[list[float]],
    ds: float,
    polys: list[list[tuple[float, float]]],
    step_s: float,
    probes: tuple[float, ...],
    min_len: float,
    builder: Any,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Muestrea polígonos OSM a ambos lados de 01_centerline.json y emite intervalos continuos."""
    n = len(pts)
    total_m = n * ds
    out_l: list[dict[str, Any]] = []
    out_r: list[dict[str, Any]] = []
    for side, target in ((-1, out_l), (1, out_r)):
        in_run = False
        s_start = 0.0
        max_depth = 0.0
        for k in range(int(total_m // step_s)):
            s_cur = k * step_s
            idx = int(round(s_cur / ds)) % n
            px, pz = pts[idx][0], pts[idx][2]
            p_prev, p_next = pts[(idx - 1) % n], pts[(idx + 1) % n]
            tx, tz = p_next[0] - p_prev[0], p_next[2] - p_prev[2]
            tl = math.hypot(tx, tz) or 1.0
            nx, nz = (-tz / tl) * side, (tx / tl) * side
            hit_d = 0.0
            for probe in probes:
                if any(_point_in_poly(px + nx * probe, pz + nz * probe, fp) for fp in polys):
                    hit_d = probe
            if hit_d > 0 and not in_run:
                in_run, s_start, max_depth = True, s_cur, hit_d
            elif hit_d > 0 and in_run:
                max_depth = max(max_depth, hit_d)
            elif hit_d == 0 and in_run:
                in_run = False
                if s_cur - s_start >= min_len:
                    target.append(builder(int(s_start), int(s_cur), max_depth))
        if in_run and total_m - s_start >= min_len:
            target.append(builder(int(s_start), int(total_m), max_depth))
    return out_l, out_r


def _extract_corner_names(
    osm: dict[str, Any],
    nodes: dict[int, tuple[float, float]],
    to_xz: Any,
    pts: list[list[float]],
    ds: float,
) -> list[dict[str, Any]]:
    """Extrae los nombres reales de curvas/tramos etiquetados en ways highway=raceway de OSM."""
    skip = ("pit", "kart", "moto", "support", "paddock")
    by_name: dict[str, list[float]] = {}
    for el in osm["elements"]:
        if el["type"] != "way":
            continue
        tags = el.get("tags") or {}
        if tags.get("highway") != "raceway":
            continue
        name = str(tags.get("name", "")).strip()
        if not name or any(tok in name.lower() for tok in skip):
            continue
        for nid in el.get("nodes") or []:
            if nid in nodes:
                s_val, sd, _ = _project_point(*to_xz(*nodes[nid]), pts, ds)
                if abs(sd) <= 22.0:
                    by_name.setdefault(name, []).append(s_val)
    out: list[dict[str, Any]] = []
    for name, s_vals in by_name.items():
        if not s_vals:
            continue
        s_vals.sort()
        out.append({"name": name, "s0": round(s_vals[0], 1), "s1": round(s_vals[-1], 1), "sMid": round(s_vals[len(s_vals) // 2], 1)})
    out.sort(key=lambda x: x["s0"])
    return out


def _extract_osm_fences(
    osm: dict[str, Any],
    nodes: dict[int, tuple[float, float]],
    to_xz: Any,
    pts: list[list[float]],
    ds: float,
) -> list[dict[str, Any]]:
    """Extrae vallas/muros reales (barrier=fence/wall) paralelos a la pista desde OSM."""
    out: list[dict[str, Any]] = []
    length = len(pts) * ds
    for el in osm.get("elements") or []:
        if el.get("type") != "way":
            continue
        tags = el.get("tags") or {}
        if tags.get("barrier") not in ("fence", "wall", "retaining_wall"):
            continue
        nds = [nid for nid in (el.get("nodes") or []) if nid in nodes]
        if len(nds) < 2:
            continue
        projs = [_project_point(*to_xz(*nodes[nid]), pts, ds) for nid in nds]
        near = [(s, sd) for (s, sd, _) in projs if 7.5 <= abs(sd) <= 24.0]
        if len(near) < 2:
            continue
        side = -1 if sum(1 for _, sd in near if sd < 0) >= len(near) / 2 else 1
        same = [s for (s, sd) in near if (sd < 0) == (side < 0)]
        if len(same) < 2:
            continue
        s0, s1 = min(same), max(same)
        if 24.0 <= (s1 - s0) <= min(450.0, length * 0.35):
            out.append({
                "model": "fia_catch_fence",
                "s0": round(s0, 1),
                "s1": round(s1, 1),
                "side": side,
                "withWall": tags.get("barrier") in ("wall", "retaining_wall"),
            })
    return out


def extract_all_osm_features(
    track_dir: str,
    osm: dict[str, Any],
    osm_coords: list[tuple[float, float]],
    force: bool = False,
) -> dict[str, Any]:
    """Extrae bosques, grava, edificios y pit lane alineados rígidamente a 01_centerline.json."""
    src_dir = os.path.join(track_dir, "source")
    cl_path = os.path.join(track_dir, "01_centerline.json")
    cl = json.load(open(cl_path, encoding="utf-8"))
    pts = cl["points"]
    ds = float(cl.get("sampleStepM", 4.0))

    nodes = {el["id"]: (float(el["lat"]), float(el["lon"])) for el in osm["elements"] if el["type"] == "node"}
    to_xz = _build_aligner(osm_coords, pts)

    forest_polys = _extract_relation_outer_polys(
        osm, nodes, to_xz,
        lambda t: t.get("natural") == "wood" or t.get("landuse") == "forest",
    )
    gravel_polys: list[list[tuple[float, float]]] = []

    for el in osm["elements"]:
        if el["type"] != "way":
            continue
        tags = el.get("tags") or {}
        nds = el.get("nodes") or []
        if len(nds) < 4 or nds[0] != nds[-1]:
            continue
        poly = [to_xz(*nodes[nid]) for nid in nds[:-1] if nid in nodes]
        if len(poly) < 3:
            continue
        if tags.get("natural") == "wood" or tags.get("landuse") == "forest":
            forest_polys.append(poly)
        elif tags.get("surface") == "gravel" or tags.get("natural") == "sand":
            gravel_polys.append(poly)

    add_l, add_r = _sample_side_runs(
        pts, ds, forest_polys, 35.0, (24.0, 48.0, 80.0), 55.0,
        lambda s0, s1, _: {"name": f"OSM Forest {s0}..{s1}", "s0": s0, "s1": s1, "ramp": 40, "weight": 0.90},
    )
    gravel_l, gravel_r = _sample_side_runs(
        pts, ds, gravel_polys, 20.0, (12.0, 18.0, 25.0, 32.0, 40.0), 20.0,
        lambda s0, s1, d: {
            "name": f"OSM Gravel {s0}..{s1}",
            "s0": s0,
            "s1": s1,
            "ramp": 40,
            "extra": round(max(10.0, min(30.0, d - 10.0)), 1),
            "style": "gravel",
            "barrier": "tecpro",
            "gravelOffset": 2.2,
        },
    )

    foliage = {"baseL": 0.14, "baseR": 0.14, "addL": add_l, "clearL": [], "addR": add_r, "clearR": []}
    gravel_zones = {"runoffZonesL": gravel_l, "runoffZonesR": gravel_r}

    with open(os.path.join(src_dir, "osm_forest_profile.json"), "w", encoding="utf-8") as f:
        json.dump(foliage, f, ensure_ascii=False, indent=2)
    with open(os.path.join(src_dir, "osm_gravel_zones.json"), "w", encoding="utf-8") as f:
        json.dump(gravel_zones, f, ensure_ascii=False, indent=2)

    corner_names = _extract_corner_names(osm, nodes, to_xz, pts, ds)
    with open(os.path.join(src_dir, "osm_corner_names.json"), "w", encoding="utf-8") as f:
        json.dump(corner_names, f, ensure_ascii=False, indent=2)
    osm_fences = _extract_osm_fences(osm, nodes, to_xz, pts, ds)
    with open(os.path.join(src_dir, "osm_catch_fences.json"), "w", encoding="utf-8") as f:
        json.dump(osm_fences, f, ensure_ascii=False, indent=2)

    pit_path = extract_osm_pit_lane(track_dir)
    escape_stats = extract_osm_and_sat_escapes(
        track_dir, osm, nodes, to_xz, pts, ds, osm_coords, force=force,
    )
    buildings, bridges = extract_osm_buildings_and_bridges(
        track_dir, osm, nodes, to_xz, pts, ds, _extract_relation_outer_polys,
    )
    sat_arch_stats = analyze_track_architecture(track_dir, osm_coords, force=force)
    caravan_parks = extract_osm_caravan_parks(
        track_dir, osm, nodes, to_xz, pts, ds, _extract_relation_outer_polys,
    )
    return {
        "forestsL": len(add_l),
        "forestsR": len(add_r),
        "gravelL": len(gravel_l),
        "gravelR": len(gravel_r),
        "buildings": len(buildings),
        "bridges": len(bridges),
        "caravanParks": len(caravan_parks),
        "cornerNames": len(corner_names),
        "pitExtracted": pit_path is not None,
        "satArchAnalyzed": sat_arch_stats.get("analyzed", 0),
        **escape_stats,
    }
