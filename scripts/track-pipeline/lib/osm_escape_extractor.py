#!/usr/bin/env python3
"""
scripts/track-pipeline/lib/osm_escape_extractor.py

Responsabilidad Única (SRP):
- Extraer automáticamente carriles de escapatoria de chicane y zonas asfaltadas/cemento
  combinando:
    1) Vectores reales de OpenStreetMap (highway=service / raceway alternativos + polígonos asphalt/concrete).
    2) Análisis sobre teselas satélite georreferenciadas (Esri World Imagery) cuando OSM no
       contiene la vía de escapatoria.
- Escribir <trackDir>/source/osm_escapes.json para que Fase 2 (02_build_surfaces.mjs)
  use datos reales en lugar de heurística pura.
"""

import json
import math
import os
from typing import Any

from osm_pit_extractor import _project_point
from sat_runoff_analyzer import analyze_chicane_escape_from_satellite


def _resample_polyline(pts: list[tuple[float, float]], count: int = 5) -> list[list[float]]:
    """Remuestrea una polilínea 2D en `count` waypoints equiespaciados por longitud de arco."""
    if len(pts) <= 1:
        return [[round(p[0], 2), round(p[1], 2)] for p in pts]
    cum = [0.0]
    for i in range(1, len(pts)):
        cum.append(cum[-1] + math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]))
    total = cum[-1] or 1.0
    out: list[list[float]] = []
    for k in range(count):
        target = total * (k / max(1, count - 1))
        j = 0
        while j < len(cum) - 2 and cum[j + 1] < target:
            j += 1
        span = (cum[j + 1] - cum[j]) or 1.0
        t = max(0.0, min(1.0, (target - cum[j]) / span))
        x = pts[j][0] + (pts[j + 1][0] - pts[j][0]) * t
        z = pts[j][1] + (pts[j + 1][1] - pts[j][1]) * t
        out.append([round(x, 2), round(z, 2)])
    return out


def _detect_fast_chicanes(corners: list[dict[str, Any]], total_l: float, pit: dict[str, Any] | None) -> list[dict[str, Any]]:
    """Identifica pares de chicane rápida tras recta larga (>=450 m) fuera del tramo de boxes."""
    def overlaps_pit(side: int, s0: float, s1: float) -> bool:
        if not pit or pit.get("side") != side:
            return False
        en, ex = pit.get("entryS"), pit.get("exitS")
        if en is None or ex is None:
            return False
        span = ((ex - en) % total_l + total_l) % total_l
        for st in (s0, (s0 + s1) * 0.5, s1):
            off = ((st - en) % total_l + total_l) % total_l
            if off <= span + 30.0 or off >= total_l - 30.0:
                return True
        return False

    chicanes: list[dict[str, Any]] = []
    for idx, c in enumerate(corners):
        if c.get("severity") != "slow":
            continue
        prev = corners[idx - 1] if idx > 0 else None
        nxt = corners[idx + 1] if idx + 1 < len(corners) else None
        approach = (c["s0"] - prev["s1"]) if prev else c["s0"]
        if approach < 450 or not nxt or nxt.get("direction") == c.get("direction"):
            continue
        if nxt["s0"] - c["s1"] >= 50:
            continue
        side = -1 if c.get("direction") == "R" else 1
        if overlaps_pit(side, c["s0"], nxt["s1"]):
            continue
        chicanes.append({
            "name": f"{c['name']}-{nxt['name']}",
            "side": side,
            "sEntry": max(0.0, c["s0"] - 45.0),
            "sExit": nxt["s1"] + 40.0,
            "c0": c,
            "c1": nxt,
        })
    return chicanes


def _find_osm_bypass_for_chicane(
    osm: dict[str, Any],
    nodes: dict[int, tuple[float, float]],
    to_xz: Any,
    pts: list[list[float]],
    ds: float,
    hw: float,
    ch: dict[str, Any],
) -> dict[str, Any] | None:
    """Busca en OSM un way `highway=service` o `raceway` que conecte entrada y salida de la chicane."""
    s_en, s_ex, side = ch["sEntry"], ch["sExit"], ch["side"]
    best_poly: list[tuple[float, float]] | None = None
    best_score = -1.0

    for el in osm.get("elements", []):
        if el.get("type") != "way":
            continue
        tags = el.get("tags") or {}
        hwy = tags.get("highway")
        if hwy not in ("service", "raceway", "track"):
            continue
        nds = el.get("nodes") or []
        if len(nds) < 3 or nds[0] == nds[-1]:
            continue
        wpts = [to_xz(*nodes[nid]) for nid in nds if nid in nodes]
        if len(wpts) < 3:
            continue
        proj = [_project_point(x, z, pts, ds) for x, z in wpts]
        # Comprobar si la vía entra cerca de s_en, sale cerca de s_ex y discurre por el exterior `side`
        in_span = [p for p in proj if (s_en - 50.0) <= p[0] <= (s_ex + 50.0)]
        if len(in_span) < 3:
            continue
        outer_pts = [p for p in in_span if p[1] * side >= hw + 4.0 and abs(p[1]) <= 75.0]
        if len(outer_pts) < 2:
            continue
        s_vals = [p[0] for p in in_span]
        coverage = (max(s_vals) - min(s_vals)) / max(1.0, s_ex - s_en)
        if coverage < 0.55:
            continue
        # Ordenar de entrada a salida según s creciente
        if proj[0][0] > proj[-1][0]:
            wpts = list(reversed(wpts))
            proj = list(reversed(proj))
        # Descartar la propia pista principal (todos los puntos pegados a d≈0)
        max_outer = max(p[1] * side for p in in_span)
        if max_outer < hw + 8.0:
            continue
        score = coverage * 100.0 + min(30.0, max_outer)
        if score > best_score:
            best_score = score
            best_poly = wpts

    if not best_poly:
        return None
    # Recortar la polilínea OSM al tramo [sEntry + 25, sExit - 20] y anclar suavemente entrada/salida al trazado
    clipped = [
        pt for pt in best_poly
        if (s_en + 20.0) <= _project_point(pt[0], pt[1], pts, ds)[0] <= (s_ex - 15.0)
    ]
    if len(clipped) < 2:
        return None

    def anchor_at(s_val: float) -> tuple[float, float]:
        n = len(pts)
        idx = int(round(s_val / ds)) % n
        p0, p1 = pts[idx], pts[(idx + 1) % n]
        dx, dz = p1[0] - p0[0], p1[2] - p0[2]
        ln = math.hypot(dx, dz) or 1.0
        nx, nz = -(dz / ln) * side, (dx / ln) * side
        d0 = hw + 2.6
        return (p0[0] + nx * d0, p0[2] + nz * d0)

    anchored = [anchor_at(s_en)] + clipped + [anchor_at(s_ex)]
    return {
        "name": f"OSM Escape {ch['name']}",
        "source": "osm_vector",
        "side": side,
        "sEntry": round(s_en, 1),
        "sExit": round(s_ex, 1),
        "roadWidth": 11.0,
        "escapeWaypoints": _resample_polyline(anchored, 5),
    }


def extract_osm_and_sat_escapes(
    track_dir: str,
    osm: dict[str, Any],
    nodes: dict[int, tuple[float, float]],
    to_xz: Any,
    pts: list[list[float]],
    ds: float,
    osm_coords: list[list[float]],
    force: bool = False,
) -> dict[str, Any]:
    """Extrae escapatorias reales (OSM vectorial -> Satélite Esri) y escribe source/osm_escapes.json."""
    c1_path = os.path.join(track_dir, "01_centerline.json")
    c1 = json.load(open(c1_path, encoding="utf-8"))
    corners = c1.get("corners") or []
    hw = float(c1.get("meta", {}).get("hw", 6.5))
    total_l = len(pts) * ds
    pit_path = os.path.join(track_dir, "source", "osm_pit_lane.json")
    pit = json.load(open(pit_path, encoding="utf-8")) if os.path.exists(pit_path) else None

    chicanes = _detect_fast_chicanes(corners, total_l, pit)
    escape_islands: list[dict[str, Any]] = []
    osm_hits = 0
    sat_hits = 0

    for ch in chicanes:
        found = _find_osm_bypass_for_chicane(osm, nodes, to_xz, pts, ds, hw, ch)
        if found:
            escape_islands.append(found)
            osm_hits += 1
            continue
        sat = analyze_chicane_escape_from_satellite(
            track_dir, pts, ds, hw, ch["sEntry"], ch["sExit"], ch["side"], osm_coords, force=force,
        )
        if sat:
            sat["name"] = f"Sat Escape {ch['name']}"
            escape_islands.append(sat)
            sat_hits += 1

    out = {"escapeIslands": escape_islands, "runoffZonesL": [], "runoffZonesR": []}
    out_path = os.path.join(track_dir, "source", "osm_escapes.json")
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=2)
    return {"escapesTotal": len(escape_islands), "escapesOsm": osm_hits, "escapesSat": sat_hits}
