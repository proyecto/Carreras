#!/usr/bin/env python3
"""
scripts/track-pipeline/lib/osm_buildings_extractor.py

Responsabilidad Única (SRP):
- Extraer edificios reales (ways + multipolígonos), gradas, torres y puentes peatonales
  desde source/osm_raw.json alineados rígidamente sobre 01_centerline.json.
- Calcular huella real en metros (footprint), OBB (largo, ancho, orientación), altura,
  tipo de cubierta y clasificación semántica (pit_building, endurance_pit_building,
  grandstand, control_tower, chalet, tent, circuit_building).
- Escribir source/osm_buildings.json y source/osm_bridges.json listos para Fase 3.
"""

from __future__ import annotations

import json
import math
import os
from typing import Any

from osm_pit_extractor import _project_point

NAMED_COLORS: dict[str, list[float]] = {
    "white": [0.92, 0.92, 0.90],
    "grey": [0.56, 0.58, 0.60],
    "gray": [0.56, 0.58, 0.60],
    "lightgrey": [0.76, 0.78, 0.80],
    "darkgrey": [0.30, 0.32, 0.35],
    "black": [0.16, 0.17, 0.19],
    "red": [0.72, 0.22, 0.20],
    "brown": [0.52, 0.36, 0.24],
    "beige": [0.84, 0.78, 0.66],
    "yellow": [0.88, 0.76, 0.30],
    "blue": [0.22, 0.38, 0.58],
    "green": [0.24, 0.44, 0.28],
    "orange": [0.84, 0.44, 0.18],
}


def _parse_float(raw: Any) -> float | None:
    """Extrae el primer valor numérico de un tag OSM (ej. '12.5 m' -> 12.5)."""
    if raw is None:
        return None
    txt = str(raw).strip().lower().replace(",", ".")
    buf = []
    for ch in txt:
        if ch.isdigit() or ch in ".-":
            buf.append(ch)
        elif buf:
            break
    try:
        val = float("".join(buf))
        return val if math.isfinite(val) and val > 0 else None
    except ValueError:
        return None


def _parse_color(raw: Any) -> list[float] | None:
    """Convierte un color OSM (hex #RRGGBB o nombre CSS básico) a [r, g, b] en [0..1]."""
    if not raw:
        return None
    s = str(raw).strip().lower()
    if s in NAMED_COLORS:
        return list(NAMED_COLORS[s])
    if s.startswith("#") and len(s) == 7:
        try:
            r = int(s[1:3], 16) / 255.0
            g = int(s[3:5], 16) / 255.0
            b = int(s[5:7], 16) / 255.0
            return [round(r, 3), round(g, 3), round(b, 3)]
        except ValueError:
            return None
    return None


def _simplify_polygon(poly: list[tuple[float, float]], min_edge: float = 0.7) -> list[list[float]]:
    """Elimina vértices redundantes muy próximos y colineales de una huella 2D."""
    if len(poly) < 3:
        return [[round(p[0], 2), round(p[1], 2)] for p in poly]
    pts: list[tuple[float, float]] = [poly[0]]
    for p in poly[1:]:
        if math.hypot(p[0] - pts[-1][0], p[1] - pts[-1][1]) >= min_edge:
            pts.append(p)
    if len(pts) > 2 and math.hypot(pts[0][0] - pts[-1][0], pts[0][1] - pts[-1][1]) < min_edge:
        pts.pop()
    # Eliminar vértices casi colineales
    out: list[tuple[float, float]] = []
    m = len(pts)
    for i in range(m):
        a, b, c = pts[(i - 1) % m], pts[i], pts[(i + 1) % m]
        ux, uz = b[0] - a[0], b[1] - a[1]
        vx, vz = c[0] - b[0], c[1] - b[1]
        ul, vl = math.hypot(ux, uz), math.hypot(vx, vz)
        if ul > 1e-4 and vl > 1e-4:
            cross = abs(ux * vz - uz * vx) / (ul * vl)
            if cross < 0.03 and m - len(out) > 3:
                continue
        out.append(b)
    final_pts = out if len(out) >= 3 else pts
    return [[round(p[0], 2), round(p[1], 2)] for p in final_pts]


def _poly_area(poly: list[tuple[float, float]]) -> float:
    """Área absoluta en m² de un polígono 2D mediante fórmula de Gauss (shoelace)."""
    n = len(poly)
    if n < 3:
        return 0.0
    acc = 0.0
    for i in range(n):
        x0, z0 = poly[i]
        x1, z1 = poly[(i + 1) % n]
        acc += x0 * z1 - x1 * z0
    return abs(acc) * 0.5


def _compute_obb(poly: list[tuple[float, float]]) -> dict[str, float]:
    """Calcula la caja orientada mínima (OBB) en 2D probando los ejes de las aristas del polígono."""
    best_area = float("inf")
    best: dict[str, float] = {"cx": 0.0, "cz": 0.0, "length": 10.0, "width": 8.0, "ux": 1.0, "uz": 0.0}
    n = len(poly)
    for i in range(n):
        x0, z0 = poly[i]
        x1, z1 = poly[(i + 1) % n]
        dx, dz = x1 - x0, z1 - z0
        el = math.hypot(dx, dz)
        if el < 0.25:
            continue
        ux, uz = dx / el, dz / el
        vx, vz = -uz, ux
        us = [p[0] * ux + p[1] * uz for p in poly]
        vs = [p[0] * vx + p[1] * vz for p in poly]
        u0, u1 = min(us), max(us)
        v0, v1 = min(vs), max(vs)
        lu, lv = u1 - u0, v1 - v0
        area = lu * lv
        if area < best_area:
            best_area = area
            um, vm = (u0 + u1) * 0.5, (v0 + v1) * 0.5
            cx = ux * um + vx * vm
            cz = uz * um + vz * vm
            if lu >= lv:
                best = {"cx": cx, "cz": cz, "length": lu, "width": lv, "ux": ux, "uz": uz}
            else:
                best = {"cx": cx, "cz": cz, "length": lv, "width": lu, "ux": vx, "uz": vz}
    return best


def _project_point_local(
    x: float,
    z: float,
    pts: list[list[float]],
    ds: float,
    center_s: float,
    window_m: float,
) -> tuple[float, float, float]:
    """Proyecta (x, z) sobre la línea central restringido a una ventana [center_s ± window_m]."""
    n = len(pts)
    total_l = n * ds
    c_idx = int(round(center_s / ds)) % n
    half_steps = min(n // 2, max(4, int(math.ceil(window_m / ds))))
    best_d2 = float("inf")
    best_i = c_idx
    for off in range(-half_steps, half_steps + 1):
        i = (c_idx + off) % n
        dx = x - pts[i][0]
        dz = z - pts[i][2]
        d2 = dx * dx + dz * dz
        if d2 < best_d2:
            best_d2 = d2
            best_i = i
    p_prev = pts[(best_i - 1) % n]
    p_next = pts[(best_i + 1) % n]
    tx, tz = p_next[0] - p_prev[0], p_next[2] - p_prev[2]
    tl = math.hypot(tx, tz) or 1.0
    tx, tz = tx / tl, tz / tl
    rx, rz = -tz, tx
    dx = x - pts[best_i][0]
    dz = z - pts[best_i][2]
    sd = dx * rx + dz * rz
    s_val = (best_i * ds) % total_l
    return s_val, sd, math.sqrt(best_d2)


def _wrap_span(s_vals: list[float], total_l: float) -> tuple[float, float, float]:
    """Calcula (s0, s1, s_mid) mínimo en circuito cerrado soportando cruce por meta."""
    if not s_vals:
        return 0.0, 0.0, 0.0
    ordered = sorted(s_vals)
    if len(ordered) == 1:
        return ordered[0], ordered[0], ordered[0]
    best_gap = -1.0
    gap_idx = len(ordered) - 1
    for i in range(len(ordered)):
        cur = ordered[i]
        nxt = ordered[(i + 1) % len(ordered)]
        gap = (nxt - cur) % total_l
        if gap > best_gap:
            best_gap = gap
            gap_idx = i
    s0 = ordered[(gap_idx + 1) % len(ordered)]
    s1 = ordered[gap_idx]
    span = (s1 - s0) % total_l
    s_mid = (s0 + span * 0.5) % total_l
    return s0, s1, s_mid


def _in_s_window(s: float, s0: float, s1: float, total_l: float, pad: float = 25.0) -> bool:
    """Comprueba si s pertenece al arco [s0 - pad, s1 + pad] con soporte de cruce por meta."""
    start = (s0 - pad) % total_l
    span = ((s1 - s0) % total_l) + 2.0 * pad
    return ((s - start) % total_l) <= span


def _classify_building(
    tags: dict[str, str],
    obb: dict[str, float],
    s_mid: float,
    side: int,
    d0: float,
    pit: dict[str, Any] | None,
    total_l: float,
) -> tuple[str, str, float, str]:
    """Clasifica un edificio OSM y devuelve (kind, style, height_m, roof_shape)."""
    btag = (tags.get("building") or "").lower()
    name_l = (tags.get("name") or "").lower()
    desc_l = (tags.get("description") or "").lower()
    leisure = (tags.get("leisure") or "").lower()
    man_made = (tags.get("man_made") or "").lower()
    text = f"{name_l} {desc_l}"

    levels = _parse_float(tags.get("building:levels"))
    tag_h = _parse_float(tags.get("height"))
    roof = (tags.get("roof:shape") or "").lower()
    length, width = obb["length"], obb["width"]

    # 1. Gradas (grandstands)
    if (
        btag == "grandstand"
        or leisure == "grandstand"
        or any(k in text for k in ("grandstand", "tribune", "grada", "tribuna"))
    ):
        covered = (
            tags.get("covered") == "yes"
            or roof in ("flat", "skillion", "gabled", "hipped", "arched")
            or width >= 10.0
            or "covered" in text
            or "gold" in text
        )
        style = "covered_grandstand" if covered else "open_grandstand"
        h = tag_h or (levels * 3.8 if levels else (11.0 if covered else 7.5))
        return "grandstand", style, round(h, 1), roof or "skillion"

    # 2. Torre de control / cronometraje
    if (
        man_made == "tower"
        or btag == "tower"
        or any(k in text for k in ("race control", "control tower", "timing", "scoring", "torre"))
    ):
        h = tag_h or (levels * 3.8 if levels else 18.0)
        return "control_tower", "modern_glass", round(h, 1), roof or "flat"

    # 3. Edificio de boxes principal (junto al pit lane detectado)
    if pit and pit.get("laneS0") is not None and pit.get("laneS1") is not None:
        pit_side = -1 if int(pit.get("side", 1)) < 0 else 1
        pit_outer = abs(float(pit.get("outerD", 25.0)))
        if (
            side == pit_side
            and _in_s_window(s_mid, float(pit["laneS0"]), float(pit["laneS1"]), total_l, pad=45.0)
            and d0 <= pit_outer + 34.0
            and length >= 40.0
        ):
            h = tag_h or (levels * 3.8 if levels else 10.5)
            return "pit_building", "modern_glass", round(h, 1), roof or "flat"

    pit_keys = ("pit building", "boxes", "pit garage", "f1 pit", "endurance pit", "stand endurance", "old pit", "support pit")
    if any(k in text for k in pit_keys) and length >= 35.0:
        if any(k in text for k in ("endurance", "old pit", "support pit", "24h")):
            return "endurance_pit_building", "paddock_garage", round(tag_h or 6.5, 1), "flat"
        return "pit_building", "modern_glass", round(tag_h or 10.5, 1), "flat"

    # 4. Carpas / pabellones hospitality
    if btag in ("tent", "pavilion", "canopy", "roof") or any(k in text for k in ("hospitality", "paddock club", "fan zone")):
        h = tag_h or 5.5
        return "tent", "modern_glass", round(h, 1), roof or "pyramidal"

    # 5. Casas / chalets residenciales pequeños (incluyendo casas con dirección postal real)
    has_address = bool(tags.get("addr:housenumber") and tags.get("addr:street"))
    if (
        btag in ("house", "detached", "residential", "cabin", "chalet", "bungalow", "farm")
        and length <= 24.0
        and width <= 18.0
    ):
        h = tag_h or (levels * 3.1 if levels else 6.2)
        return "chalet", "brick_villa", round(h, 1), roof or "gabled"
    if has_address and btag == "yes" and length <= 30.0 and width <= 24.0:
        h = tag_h or (levels * 3.2 if levels else 6.8)
        return "circuit_building", "brick_villa", round(h, 1), roof or "gabled"

    # 6. Edificio arquitectónico de circuito con huella real (media center, medical, hangares, oficinas...)
    if btag in ("industrial", "warehouse", "garages", "garage", "hangar", "service", "shed"):
        style = "industrial_hall"
        default_h = 7.2 if length >= 20.0 else 4.8
    elif btag in ("office", "commercial", "hotel", "public", "civic") or any(
        k in text for k in ("media", "medical", "press", "vip", "welcome", "hotel", "museum", "center", "centre")
    ):
        style = "modern_glass"
        default_h = 10.5 if length >= 25.0 else 7.5
    elif btag in ("apartments", "terrace"):
        style = "brick_villa"
        default_h = 9.0
    else:
        style = "concrete_office" if length >= 18.0 else "paddock_garage"
        default_h = 8.0 if length >= 25.0 else 5.5

    h = tag_h or (levels * 3.5 if levels else default_h)
    h = max(3.5, min(28.0, h))
    final_roof = roof if roof in ("flat", "gabled", "hipped", "skillion") else (
        "gabled" if style == "brick_villa" and length <= 26.0 else "flat"
    )
    return "circuit_building", style, round(h, 1), final_roof


def _extract_bridges(
    osm: dict[str, Any],
    nodes: dict[int, tuple[float, float]],
    to_xz: Any,
    pts: list[list[float]],
    ds: float,
) -> list[dict[str, Any]]:
    """Detecta puentes peatonales/pasarelas OSM que cruzan la línea central del circuito."""
    bridges: list[dict[str, Any]] = []
    for el in osm["elements"]:
        if el["type"] != "way":
            continue
        tags = el.get("tags") or {}
        if tags.get("highway") == "raceway":
            continue
        is_bridge = tags.get("bridge") in ("yes", "viaduct", "covered", "boardwalk") or tags.get("building") == "bridge"
        if not is_bridge:
            continue
        nds = el.get("nodes") or []
        if len(nds) < 2:
            continue
        proj = []
        for nid in nds:
            if nid in nodes:
                s_val, sd, _ = _project_point(*to_xz(*nodes[nid]), pts, ds)
                proj.append((s_val, sd))
        if len(proj) < 2:
            continue
        min_d = min(p[1] for p in proj)
        max_d = max(p[1] for p in proj)
        if min_d <= -3.0 and max_d >= 3.0:
            # Buscar el punto más cercano a d = 0
            best_s = min(proj, key=lambda p: abs(p[1]))[0]
            if not any(abs(b["s"] - best_s) < 35.0 for b in bridges):
                bridges.append({
                    "name": tags.get("name") or "OSM Footbridge",
                    "model": "fia_pedestrian_bridge",
                    "s": round(best_s, 1),
                    "source": f"osm_way_{el['id']}",
                })
    bridges.sort(key=lambda b: b["s"])
    return bridges


def extract_osm_buildings_and_bridges(
    track_dir: str,
    osm: dict[str, Any],
    nodes: dict[int, tuple[float, float]],
    to_xz: Any,
    pts: list[list[float]],
    ds: float,
    relation_polys_fn: Any,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Extrae todos los edificios y puentes OSM con geometría real y los guarda en source/."""
    src_dir = os.path.join(track_dir, "source")
    total_l = len(pts) * ds
    pit_path = os.path.join(src_dir, "osm_pit_lane.json")
    pit = json.load(open(pit_path, encoding="utf-8")) if os.path.exists(pit_path) else None

    raw_items: list[tuple[list[tuple[float, float]], dict[str, str], str]] = []
    for el in osm["elements"]:
        if el["type"] != "way":
            continue
        tags = el.get("tags") or {}
        if "building" not in tags and tags.get("leisure") != "grandstand" and tags.get("man_made") != "tower":
            continue
        nds = el.get("nodes") or []
        if len(nds) < 4 or nds[0] != nds[-1]:
            continue
        poly = [to_xz(*nodes[nid]) for nid in nds[:-1] if nid in nodes]
        if len(poly) >= 3:
            raw_items.append((poly, tags, f"osm_way_{el['id']}"))

    # Multipolígonos de edificios (frecuentes en grandes complejos de boxes y gradas)
    for el in osm["elements"]:
        if el["type"] != "relation":
            continue
        tags = el.get("tags") or {}
        if "building" not in tags and tags.get("leisure") != "grandstand":
            continue
        rel_polys = relation_polys_fn(
            {"elements": [e for e in osm["elements"] if e["type"] == "way"] + [el]},
            nodes,
            to_xz,
            lambda _t: True,
        )
        for poly in rel_polys:
            if len(poly) >= 3:
                raw_items.append((poly, tags, f"osm_rel_{el['id']}"))

    buildings: list[dict[str, Any]] = []
    for poly, tags, src_id in raw_items:
        area = _poly_area(poly)
        if area < 18.0:
            continue
        obb = _compute_obb(poly)
        if obb["length"] < 4.0 or obb["width"] < 3.0:
            continue

        s_c, sd_c, _ = _project_point(obb["cx"], obb["cz"], pts, ds)
        if abs(sd_c) > 135.0:
            continue

        # Proyectar vértices en una ventana local alrededor del centroide para evitar
        # saltos al tramo opuesto en horquillas cerradas (ej. Stand F1 junto a La Source).
        local_win = obb["length"] * 0.65 + 25.0
        v_proj = [_project_point_local(p[0], p[1], pts, ds, s_c, local_win) for p in poly]
        s0, s1, s_mid = _wrap_span([vp[0] for vp in v_proj], total_l)
        abs_ds = [abs(vp[1]) for vp in v_proj]
        d0 = min(abs_ds)
        d1 = max(abs_ds)
        side = -1 if sd_c < 0 else 1

        # Calcular orientación relativa a la tangente de pista en s_mid
        idx_m = int(round(s_mid / ds)) % len(pts)
        p_prev, p_next = pts[(idx_m - 1) % len(pts)], pts[(idx_m + 1) % len(pts)]
        tx, tz = p_next[0] - p_prev[0], p_next[2] - p_prev[2]
        tl = math.hypot(tx, tz) or 1.0
        tx, tz = tx / tl, tz / tl
        dot = obb["ux"] * tx + obb["uz"] * tz
        cross = tx * obb["uz"] - tz * obb["ux"]
        yaw_rel = math.atan2(cross, dot)
        if yaw_rel > math.pi * 0.5:
            yaw_rel -= math.pi
        elif yaw_rel < -math.pi * 0.5:
            yaw_rel += math.pi

        kind, style, height_m, roof_shape = _classify_building(tags, obb, s_mid, side, d0, pit, total_l)
        b_entry: dict[str, Any] = {
            "source": src_id,
            "name": tags.get("name") or tags.get("building") or "building",
            "building": tags.get("building") or tags.get("leisure") or tags.get("man_made") or "yes",
            "kind": kind,
            "style": style,
            "s": round(s_mid, 1),
            "s0": round(s0, 1),
            "s1": round(s1, 1),
            "side": side,
            "d": round(abs(sd_c), 1),
            "d0": round(d0, 1),
            "d1": round(d1, 1),
            "cx": round(obb["cx"], 2),
            "cz": round(obb["cz"], 2),
            "length": round(obb["length"], 2),
            "width": round(obb["width"], 2),
            "ux": round(obb["ux"], 4),
            "uz": round(obb["uz"], 4),
            "yawOffset": round(yaw_rel, 4),
            "height": height_m,
            "roofShape": roof_shape,
            "area": round(area, 1),
            "footprint": _simplify_polygon(poly),
        }
        wall_col = _parse_color(tags.get("building:colour"))
        roof_col = _parse_color(tags.get("roof:colour"))
        if wall_col:
            b_entry["wallColor"] = wall_col
        if roof_col:
            b_entry["roofColor"] = roof_col
        if tags.get("addr:housenumber") and tags.get("addr:street"):
            b_entry["hasAddress"] = True
        buildings.append(b_entry)

    buildings.sort(key=lambda b: b["s"])
    bridges = _extract_bridges(osm, nodes, to_xz, pts, ds)

    with open(os.path.join(src_dir, "osm_buildings.json"), "w", encoding="utf-8") as f:
        json.dump(buildings, f, ensure_ascii=False, indent=2)
    with open(os.path.join(src_dir, "osm_bridges.json"), "w", encoding="utf-8") as f:
        json.dump(bridges, f, ensure_ascii=False, indent=2)

    return buildings, bridges
