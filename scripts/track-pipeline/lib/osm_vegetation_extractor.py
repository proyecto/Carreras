#!/usr/bin/env python3
"""
scripts/track-pipeline/lib/osm_vegetation_extractor.py

Responsabilidad Única (SRP):
- Extraer densidad real de árboles (foliageDensityL/R), densidad de arbustos/matorral
  (shrubDensityL/R) y tipo dominante de vegetación (foliageTypeL/R: 0=mixed, 1=conifer,
  2=broadleaf, 3=shrub-only) combinando etiquetas OSM (wood/forest/scrub/heath/hedge/
  tree_row/meadow + leaf_type) y teselas satélite Esri cacheadas cuando existan.
- Escribir <trackDir>/source/osm_vegetation.json alineado a 01_centerline.json.
"""

from __future__ import annotations

import argparse
import colorsys
import json
import math
import os
import sys
from typing import Any

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from osm_pit_extractor import _build_aligner
from osm_terrain_dem import _build_inverse_aligner
from sat_runoff_analyzer import SatelliteSampler


def _point_in_poly(x: float, z: float, poly: list[tuple[float, float]]) -> bool:
    """Test ray-casting 2D para comprobar si (x, z) cae dentro de un polígono."""
    inside = False
    j = len(poly) - 1
    for i in range(len(poly)):
        xi, zi = poly[i]
        xj, zj = poly[j]
        if ((zi > z) != (zj > z)) and (x < (xj - xi) * (z - zi) / ((zj - zi) or 1e-9) + xi):
            inside = not inside
        j = i
    return inside


def _leaf_code(tags: dict[str, Any]) -> int:
    """Convierte la etiqueta OSM leaf_type en código compacto: 1=conifer, 2=broadleaf, 0=mixed."""
    lt = str(tags.get("leaf_type") or "").lower()
    if lt in ("needleleaved", "conifer", "coniferous"):
        return 1
    if lt in ("broadleaved", "deciduous"):
        return 2
    return 0


def _bbox_of(poly: list[tuple[float, float]]) -> tuple[float, float, float, float]:
    """Calcula la caja envolvente 2D (minX, maxX, minZ, maxZ) de un polígono."""
    xs = [p[0] for p in poly]
    zs = [p[1] for p in poly]
    return min(xs), max(xs), min(zs), max(zs)


def _extract_tagged_polys(
    osm: dict[str, Any],
    nodes: dict[int, tuple[float, float]],
    to_xz: Any,
) -> tuple[list[tuple[list[tuple[float, float]], tuple[float, float, float, float], int]], list[tuple[list[tuple[float, float]], tuple[float, float, float, float]]], list[tuple[list[tuple[float, float]], tuple[float, float, float, float]]]]:
    """Extrae polígonos OSM de (bosques+leaf_type, arbustos/matorral, praderas abiertas)."""
    ways_by_id = {el["id"]: el.get("nodes") or [] for el in osm["elements"] if el["type"] == "way"}
    forests: list[tuple[list[tuple[float, float]], tuple[float, float, float, float], int]] = []
    shrubs: list[tuple[list[tuple[float, float]], tuple[float, float, float, float]]] = []
    open_meadows: list[tuple[list[tuple[float, float]], tuple[float, float, float, float]]] = []

    def _classify_tags(t: dict[str, Any]) -> str | None:
        nat, lu, bar = t.get("natural"), t.get("landuse"), t.get("barrier")
        if nat == "wood" or lu == "forest":
            return "forest"
        if nat in ("scrub", "heath", "shrubbery") or bar == "hedge":
            return "shrub"
        if lu in ("meadow", "grass", "farmland") or nat == "grassland":
            return "meadow"
        return None

    for el in osm["elements"]:
        tags = el.get("tags") or {}
        kind = _classify_tags(tags)
        if not kind:
            continue
        rings: list[list[int]] = []
        if el["type"] == "way":
            nds = el.get("nodes") or []
            if len(nds) >= 3:
                rings.append(nds)
        elif el["type"] == "relation":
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
                    rings.append(ring)
        for ring in rings:
            poly = [to_xz(*nodes[nid]) for nid in ring if nid in nodes]
            if len(poly) < 3:
                continue
            bb = _bbox_of(poly)
            if kind == "forest":
                forests.append((poly, bb, _leaf_code(tags)))
            elif kind == "shrub":
                shrubs.append((poly, bb))
            else:
                open_meadows.append((poly, bb))
    return forests, shrubs, open_meadows


def _hit_poly(x: float, z: float, items: list[Any]) -> Any:
    """Devuelve el primer elemento cuyo polígono contiene (x, z), o None."""
    for it in items:
        poly, bb = it[0], it[1]
        if bb[0] <= x <= bb[1] and bb[2] <= z <= bb[3] and _point_in_poly(x, z, poly):
            return it
    return None


def _smooth_circular(arr: list[float], passes: int = 2) -> list[float]:
    """Suaviza suavemente un array circular por muestra para transiciones orgánicas."""
    n = len(arr)
    cur = list(arr)
    for _ in range(passes):
        cur = [0.25 * cur[(i - 1) % n] + 0.5 * cur[i] + 0.25 * cur[(i + 1) % n] for i in range(n)]
    return [round(max(0.0, min(1.0, v)), 2) for v in cur]


def _classify_sat_patch(sat: SatelliteSampler, xz_to_ll: Any, x: float, z: float) -> str | None:
    """Clasifica un parche satélite de 5 puntos (±2 m) en 'tree', 'shrub', 'grass' u 'other'."""
    samples: list[tuple[float, float, float, int, int, int]] = []
    for ox, oz in ((0.0, 0.0), (2.0, 0.0), (-2.0, 0.0), (0.0, 2.0), (0.0, -2.0)):
        rgb = sat.sample_rgb(*xz_to_ll(x + ox, z + oz))
        if rgb is not None:
            r, g, b = rgb
            h, s, v = colorsys.rgb_to_hsv(r / 255.0, g / 255.0, b / 255.0)
            samples.append((h, s, v, r, g, b))
    if not samples:
        return None
    green_tree = 0
    green_shrub = 0
    green_grass = 0
    vs = [it[2] for it in samples]
    v_span = max(vs) - min(vs)
    for h, s, v, r, g, b in samples:
        is_greenish = (0.14 <= h <= 0.48 and s >= 0.13) or (g >= r * 0.94 and g >= b * 1.02 and v < 0.28)
        if not is_greenish:
            continue
        if v < 0.38 or (v < 0.44 and v_span >= 0.06):
            green_tree += 1
        elif v < 0.54 and v_span >= 0.035:
            green_shrub += 1
        else:
            green_grass += 1
    if green_tree >= 2:
        return "tree"
    if green_tree + green_shrub >= 2:
        return "shrub"
    if green_grass >= 2:
        return "grass"
    return "other"


def extract_osm_vegetation(track_dir: str, fetch_sat: bool = False) -> str | None:
    """Genera source/osm_vegetation.json con densidades de árboles/arbustos y tipo de hoja."""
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
    osm_pts = osm_cl.get("coordinates") or osm_cl.get("points") or []
    osm_coords = [(float(p[0]), float(p[1])) for p in osm_pts if len(p) >= 2]
    if n < 4 or len(osm_coords) < 4:
        return None

    nodes = {el["id"]: (el["lat"], el["lon"]) for el in osm["elements"] if el["type"] == "node"}
    to_xz = _build_aligner(osm_coords, pts)
    xz_to_ll = _build_inverse_aligner(osm_coords, pts)
    forests, shrubs, meadows = _extract_tagged_polys(osm, nodes, to_xz)

    sat_dir = os.path.join(src_dir, "sat_tiles")
    has_sat_cache = os.path.isdir(sat_dir) and any(f.endswith((".jpg", ".png")) for f in os.listdir(sat_dir))
    use_sat = fetch_sat or has_sat_cache
    sat = SatelliteSampler(sat_dir, force=False) if use_sat else None

    probes = (15.0, 25.0, 38.0, 56.0, 78.0)
    tree_l, tree_r = [0.0] * n, [0.0] * n
    shrub_l, shrub_r = [0.0] * n, [0.0] * n
    type_l, type_r = [0] * n, [0] * n
    sat_hits_total = 0

    for i in range(n):
        p_prev, p_cur, p_next = pts[(i - 1) % n], pts[i], pts[(i + 1) % n]
        tx, tz = p_next[0] - p_prev[0], p_next[2] - p_prev[2]
        tl = math.hypot(tx, tz) or 1.0
        for side, t_arr, s_arr, k_arr in ((-1, tree_l, shrub_l, type_l), (1, tree_r, shrub_r, type_r)):
            nx, nz = (-tz / tl) * side, (tx / tl) * side
            f_hits = 0
            sh_hits = 0
            md_hits = 0
            leaf_votes = [0, 0, 0]
            sat_tree = 0
            sat_shrub = 0
            sat_total = 0
            for d_p in probes:
                qx, qz = p_cur[0] + nx * d_p, p_cur[2] + nz * d_p
                fh = _hit_poly(qx, qz, forests)
                if fh is not None:
                    f_hits += 1
                    leaf_votes[fh[2]] += 1
                elif _hit_poly(qx, qz, shrubs) is not None:
                    sh_hits += 1
                elif _hit_poly(qx, qz, meadows) is not None:
                    md_hits += 1
                if sat is not None:
                    cls = _classify_sat_patch(sat, xz_to_ll, qx, qz)
                    if cls is not None:
                        sat_total += 1
                        sat_hits_total += 1
                        if cls == "tree":
                            sat_tree += 1
                        elif cls == "shrub":
                            sat_shrub += 1

            sat_t_ratio = (sat_tree / sat_total) if sat_total >= 2 else 0.0
            sat_s_ratio = (sat_shrub / sat_total) if sat_total >= 2 else 0.0
            if f_hits > 0:
                dens = 0.40 + 0.60 * (f_hits / len(probes))
                sh_d = 0.55 if f_hits >= 2 else 0.35
                if sat_total >= 2:
                    dens = max(0.30, min(1.0, max(dens * 0.80 + sat_t_ratio * 0.25, sat_t_ratio * 0.95)))
                    sh_d = max(sh_d, sat_s_ratio * 0.85)
                t_arr[i] = dens
                s_arr[i] = sh_d
                if leaf_votes[1] > leaf_votes[2]:
                    k_arr[i] = 1
                elif leaf_votes[2] > leaf_votes[1]:
                    k_arr[i] = 2
                else:
                    k_arr[i] = 0
            elif sh_hits > 0:
                t_arr[i] = sat_t_ratio * 0.65 if sat_t_ratio >= 0.4 else 0.0
                s_arr[i] = max(0.45 + 0.50 * (sh_hits / len(probes)), sat_s_ratio)
                k_arr[i] = 3 if t_arr[i] < 0.15 else 0
            elif sat_total >= 2 and (sat_tree >= 1 or sat_shrub >= 2):
                # Árboles o setos reales detectados en satélite aunque OSM no tenga polígono
                t_arr[i] = min(1.0, 0.28 + sat_t_ratio * 0.72) if sat_tree >= 1 else 0.0
                s_arr[i] = min(1.0, 0.22 + (sat_s_ratio + sat_t_ratio * 0.4) * 0.75)
                k_arr[i] = 3 if sat_tree == 0 else 0
            elif md_hits >= 2:
                t_arr[i] = 0.0
                s_arr[i] = 0.08
                k_arr[i] = 0
            else:
                t_arr[i] = 0.10
                s_arr[i] = 0.10
                k_arr[i] = 0

    payload = {
        "schemaVersion": 1,
        "foliageDensityL": _smooth_circular(tree_l, 2),
        "foliageDensityR": _smooth_circular(tree_r, 2),
        "shrubDensityL": _smooth_circular(shrub_l, 2),
        "shrubDensityR": _smooth_circular(shrub_r, 2),
        "foliageTypeL": type_l,
        "foliageTypeR": type_r,
        "stats": {
            "forestPolys": len(forests),
            "shrubPolys": len(shrubs),
            "meadowPolys": len(meadows),
            "usedSatCache": sat_hits_total > 0,
            "satSamples": sat_hits_total,
            "coniferSamples": sum(1 for v in type_l + type_r if v == 1),
            "broadleafSamples": sum(1 for v in type_l + type_r if v == 2),
            "shrubOnlySamples": sum(1 for v in type_l + type_r if v == 3),
        },
    }
    out_path = os.path.join(src_dir, "osm_vegetation.json")
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(payload, f, separators=(",", ":"))
    st = payload["stats"]
    print(
        f"[OSM Veg] Generado {out_path} (bosques={st['forestPolys']}, arbustos={st['shrubPolys']}, "
        f"conifer={st['coniferSamples']}, broadleaf={st['broadleafSamples']}, shrubOnly={st['shrubOnlySamples']}, "
        f"sat={st['usedSatCache']} [{st['satSamples']} muestras])"
    )
    return out_path


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Extractor OSM + Satélite de densidad y tipo de vegetación.")
    parser.add_argument("track_dir", help="Carpeta del circuito (ej. tracks/spa-francorchamps)")
    parser.add_argument("--fetch-sat", action="store_true", help="Descargar y cachear teselas Esri World Imagery si faltan")
    args = parser.parse_args()
    extract_osm_vegetation(args.track_dir, fetch_sat=args.fetch_sat)
