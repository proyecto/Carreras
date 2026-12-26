#!/usr/bin/env python3
"""
scripts/track-pipeline/lib/osm_camping_extractor.py

Responsabilidad Única (SRP):
- Detectar automáticamente zonas de camping y aparcamiento de autocaravanas junto al
  circuito a partir de OpenStreetMap (tourism=camp_site, tourism=caravan_site,
  amenity=parking o bucles de vía de servicio con aseos junto a pista).
- Calcular dimensiones reales (s0, s1, side, d0, rows, countPerRow, perpendicular)
  y escribir source/osm_caravan_parks.json para la Fase 3 del pipeline.
"""

from __future__ import annotations

import json
import math
import os
import re
from typing import Any

from osm_buildings_extractor import _project_point_local, _wrap_span
from osm_pit_extractor import _project_point


def _in_pit_zone(s: float, side: int, pit: dict[str, Any] | None, total_l: float) -> bool:
    """Comprueba si (s, side) solapa con la zona de pit lane para no mezclar boxes y camping."""
    if not pit or pit.get("entryS") is None or pit.get("exitS") is None:
        return False
    pit_side = -1 if int(pit.get("side", 1)) < 0 else 1
    if side != pit_side:
        return False
    start = (float(pit["entryS"]) - 40.0) % total_l
    span = ((float(pit["exitS"]) - float(pit["entryS"])) % total_l) + 80.0
    return ((s - start) % total_l) <= span


def _build_park_entry(
    name: str,
    src_id: str,
    s0: float,
    s1: float,
    side: int,
    d0: float,
    depth: float,
    total_l: float,
) -> dict[str, Any] | None:
    """Construye un objeto caravanPark normalizado con dimensiones realistas en batería."""
    span = (s1 - s0) % total_l
    if span < 45.0 or span > 420.0:
        return None
    if s0 > s1 and span < total_l * 0.5:
        s0 = s0 - total_l
    else:
        s1 = s0 + span
    safe_d0 = max(14.0, round(d0, 1))
    row_spacing = 11.5
    rows = max(1, min(3, int(round(max(12.0, min(36.0, depth)) / row_spacing))))
    count_per_row = max(6, min(48, int(round(span / 7.5))))
    return {
        "name": name,
        "source": src_id,
        "side": side,
        "s0": round(s0, 1),
        "s1": round(s1, 1),
        "d0": safe_d0,
        "rows": rows,
        "rowSpacing": row_spacing,
        "countPerRow": count_per_row,
        "perpendicular": True,
        "tents": 0,
    }


def extract_osm_caravan_parks(
    track_dir: str,
    osm: dict[str, Any],
    nodes: dict[int, tuple[float, float]],
    to_xz: Any,
    pts: list[list[float]],
    ds: float,
    relation_polys_fn: Any,
) -> list[dict[str, Any]]:
    """Detecta parkings de autocaravanas y campings OSM junto al circuito y los guarda en source/."""
    src_dir = os.path.join(track_dir, "source")
    total_l = len(pts) * ds
    pit_path = os.path.join(src_dir, "osm_pit_lane.json")
    pit = json.load(open(pit_path, encoding="utf-8")) if os.path.exists(pit_path) else None

    candidates: list[tuple[int, dict[str, Any]]] = []

    # 1. Polígonos explícitos tourism=camp_site / caravan_site / amenity=parking (ways + relations)
    raw_polys: list[tuple[list[tuple[float, float]], dict[str, str], str]] = []
    for el in osm.get("elements", []):
        tags = el.get("tags") or {}
        if "building" in tags or tags.get("highway") == "raceway":
            continue
        name_l = (tags.get("name") or "").lower()
        is_camp = tags.get("tourism") in ("camp_site", "caravan_site") or bool(
            re.search(r"\b(camp|camping|caravan|caravaning|motorhome)\b", name_l)
        )
        is_park = tags.get("amenity") == "parking"
        if not (is_camp or is_park):
            continue
        if el["type"] == "way":
            nds = el.get("nodes") or []
            if len(nds) >= 4:
                poly = [to_xz(*nodes[nid]) for nid in nds[:-1] if nid in nodes]
                if len(poly) >= 3:
                    raw_polys.append((poly, tags, f"osm_way_{el['id']}"))
        elif el["type"] == "relation":
            rel_polys = relation_polys_fn(
                {"elements": [e for e in osm["elements"] if e["type"] == "way"] + [el]},
                nodes,
                to_xz,
                lambda _t: True,
            )
            for poly in rel_polys:
                if len(poly) >= 3:
                    raw_polys.append((poly, tags, f"osm_rel_{el['id']}"))

    for poly, tags, src_id in raw_polys:
        cx = sum(p[0] for p in poly) / len(poly)
        cz = sum(p[1] for p in poly) / len(poly)
        s_c, sd_c, _ = _project_point(cx, cz, pts, ds)
        side = -1 if sd_c < 0 else 1
        if abs(sd_c) > 95.0 or _in_pit_zone(s_c, side, pit, total_l):
            continue
        proj = [_project_point_local(p[0], p[1], pts, ds, s_c, 220.0) for p in poly]
        s0, s1, _ = _wrap_span([vp[0] for vp in proj], total_l)
        abs_ds = [abs(vp[1]) for vp in proj]
        d0, d1 = min(abs_ds), max(abs_ds)
        if d0 > 55.0:
            continue
        prio = 2 if tags.get("tourism") in ("camp_site", "caravan_site") else 1
        entry = _build_park_entry(
            tags.get("name") or ("Camping" if prio == 2 else "Trackside Parking"),
            src_id, s0, s1, side, max(15.0, d0), max(14.0, d1 - d0), total_l,
        )
        if entry:
            candidates.append((prio, entry))

    # 2. Heurística de respaldo: bucle amplio de vía de servicio con edificio de aseos junto a pista
    if not candidates:
        toilets: list[tuple[float, int, float]] = []
        for el in osm.get("elements", []):
            if el["type"] != "way":
                continue
            tags = el.get("tags") or {}
            if tags.get("building") != "toilets":
                continue
            nds = el.get("nodes") or []
            poly = [to_xz(*nodes[nid]) for nid in nds[:-1] if nid in nodes]
            if len(poly) < 3:
                continue
            cx = sum(p[0] for p in poly) / len(poly)
            cz = sum(p[1] for p in poly) / len(poly)
            s_t, sd_t, _ = _project_point(cx, cz, pts, ds)
            if abs(sd_t) <= 75.0:
                toilets.append((s_t, -1 if sd_t < 0 else 1, abs(sd_t)))

        for el in osm.get("elements", []):
            if el["type"] != "way":
                continue
            tags = el.get("tags") or {}
            if tags.get("highway") != "service" or tags.get("access") == "private":
                continue
            nds = el.get("nodes") or []
            if len(nds) < 12:
                continue
            poly = [to_xz(*nodes[nid]) for nid in nds if nid in nodes]
            if len(poly) < 12:
                continue
            cx = sum(p[0] for p in poly) / len(poly)
            cz = sum(p[1] for p in poly) / len(poly)
            s_c, sd_c, _ = _project_point(cx, cz, pts, ds)
            side = -1 if sd_c < 0 else 1
            if abs(sd_c) > 75.0 or _in_pit_zone(s_c, side, pit, total_l):
                continue
            proj = [_project_point_local(p[0], p[1], pts, ds, s_c, 260.0) for p in poly]
            s0, s1, _ = _wrap_span([vp[0] for vp in proj], total_l)
            span = (s1 - s0) % total_l
            if span < 140.0 or span > 460.0:
                continue
            has_nearby_toilet = any(
                t_side == side
                and (
                    ((t_s - s0) % total_l) <= span + 260.0
                    or ((s0 - t_s) % total_l) <= 260.0
                )
                for t_s, t_side, _ in toilets
            )
            if not has_nearby_toilet:
                continue
            # Recortar extremos de acceso del bucle para ceñirse a la terraza útil de aparcamiento
            trim_s = min(40.0, span * 0.12)
            entry = _build_park_entry(
                "Trackside Caravan Park",
                f"osm_way_{el['id']}",
                (s0 + trim_s) % total_l,
                (s1 - trim_s) % total_l,
                side,
                16.0,
                24.0,
                total_l,
            )
            if entry:
                candidates.append((1, entry))

    # Deduplicar candidatos solapados en el mismo lado y emitir hasta 4 zonas detectadas
    candidates.sort(key=lambda item: (item[0], item[1]["s1"] - item[1]["s0"]), reverse=True)
    parks: list[dict[str, Any]] = []
    for _, cand in candidates:
        overlaps = any(
            p["side"] == cand["side"] and not (cand["s1"] < p["s0"] - 10 or cand["s0"] > p["s1"] + 10)
            for p in parks
        )
        if not overlaps:
            parks.append(cand)
        if len(parks) >= 4:
            break
    parks.sort(key=lambda p: p["s0"])
    out_path = os.path.join(src_dir, "osm_caravan_parks.json")
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(parks, f, ensure_ascii=False, indent=2)
    return parks
