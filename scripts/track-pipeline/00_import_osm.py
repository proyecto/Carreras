#!/usr/bin/env python3
"""
scripts/track-pipeline/00_import_osm.py
Importador modular de circuitos reales desde OpenStreetMap (Overpass API) + Elevación DEM.

Responsabilidad Única (SRP):
- Descargar (y cachear en <trackDir>/source/) el trazado highway=raceway, bosques reales
  (natural=wood / landuse=forest) y edificios/gradas desde OpenStreetMap.
- Consultar la elevación real (Copernicus/SRTM DEM vía Open-Meteo Elevation API) para
  construir elevKnots reales metro a metro.
- Proyectar bosques y edificios/gradas a coordenadas de circuito (s, d, side).
- Generar <trackDir>/source/centerline.json, <trackDir>/source/osm_forest_profile.json
  y <trackDir>/source/osm_buildings.json listos para el pipeline de Fases 1-3.

Uso:
    python3 scripts/track-pipeline/00_import_osm.py \
        --id spa_ardennes_basic --name "Spa-Francorchamps" \
        --dir tracks/spa-francorchamps --bbox 50.425,5.955,50.452,5.980
"""

from __future__ import annotations

import argparse
import json
import math
import os
import sys
import urllib.parse
import urllib.request
from typing import Any

EARTH_R = 6371000.0
OVERPASS_URLS = (
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
)
ELEVATION_API = "https://api.open-meteo.com/v1/elevation"


def _http_post_json(url: str, data: bytes, timeout: int = 45) -> dict[str, Any]:
    """Envía una petición POST y parsea la respuesta JSON."""
    req = urllib.request.Request(
        url,
        data=data,
        headers={"User-Agent": "CarrerasTrackPipeline/1.0", "Content-Type": "application/x-www-form-urlencoded"},
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _http_get_json(url: str, timeout: int = 30) -> dict[str, Any]:
    """Envía una petición GET y parsea la respuesta JSON."""
    req = urllib.request.Request(url, headers={"User-Agent": "CarrerasTrackPipeline/1.0"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def fetch_osm_data(bbox: str, cache_path: str, force: bool = False) -> dict[str, Any]:
    """Descarga vías de circuito, bosques y edificios desde Overpass API (con caché local)."""
    if not force and os.path.exists(cache_path):
        with open(cache_path, "r", encoding="utf-8") as f:
            return json.load(f)

    query = f"""
[out:json][timeout:45];
(
  way["highway"="raceway"]({bbox});
  way["natural"="wood"]({bbox});
  way["landuse"="forest"]({bbox});
  relation["natural"="wood"]({bbox});
  relation["landuse"="forest"]({bbox});
  way["building"]({bbox});
  way["surface"="gravel"]({bbox});
  way["natural"="sand"]({bbox});
);
out body;
>;
out skel qt;
""".strip()
    payload = urllib.parse.urlencode({"data": query}).encode("utf-8")
    last_err: Exception | None = None
    for url in OVERPASS_URLS:
        try:
            data = _http_post_json(url, payload)
            os.makedirs(os.path.dirname(cache_path), exist_ok=True)
            with open(cache_path, "w", encoding="utf-8") as f:
                json.dump(data, f, ensure_ascii=False)
            return data
        except Exception as exc:  # noqa: BLE001
            last_err = exc
    raise RuntimeError(f"Error consultando Overpass API: {last_err}")


def fetch_dem_elevations(coords: list[tuple[float, float]], cache_path: str, force: bool = False) -> list[float]:
    """Consulta elevaciones DEM reales en lotes de 80 puntos vía Open-Meteo Elevation API."""
    if not force and os.path.exists(cache_path):
        with open(cache_path, "r", encoding="utf-8") as f:
            cached = json.load(f)
            if isinstance(cached, list) and len(cached) == len(coords):
                return [float(v) for v in cached]

    elevs: list[float] = []
    batch = 80
    for i in range(0, len(coords), batch):
        chunk = coords[i : i + batch]
        lats = ",".join(f"{c[0]:.6f}" for c in chunk)
        lons = ",".join(f"{c[1]:.6f}" for c in chunk)
        url = f"{ELEVATION_API}?latitude={lats}&longitude={lons}"
        res = _http_get_json(url)
        elevs.extend(float(v) for v in res["elevation"])

    os.makedirs(os.path.dirname(cache_path), exist_ok=True)
    with open(cache_path, "w", encoding="utf-8") as f:
        json.dump(elevs, f)
    return elevs


def _haversine(a: tuple[float, float], b: tuple[float, float]) -> float:
    """Distancia geodésica en metros entre dos coordenadas (lat, lon)."""
    lat1, lon1 = math.radians(a[0]), math.radians(a[1])
    lat2, lon2 = math.radians(b[0]), math.radians(b[1])
    dlat, dlon = lat2 - lat1, lon2 - lon1
    h = math.sin(dlat * 0.5) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlon * 0.5) ** 2
    return 2.0 * EARTH_R * math.asin(min(1.0, math.sqrt(h)))


def _is_main_raceway_way(tags: dict[str, str]) -> bool:
    """Filtra únicamente los tramos de pista principal (excluyendo pit lane, accesos y karting)."""
    if tags.get("highway") != "raceway":
        return False
    if tags.get("service") in ("pit_lane", "driveway", "emergency_access"):
        return False
    if "pit" in (tags.get("name") or "").lower() or "kart" in (tags.get("name") or "").lower():
        return False
    if tags.get("sport") == "karting":
        return False
    return True


def _bearing(a: tuple[float, float], b: tuple[float, float]) -> float:
    """Ángulo de rumbo aproximado (rad) entre dos coordenadas (lat, lon)."""
    cos_lat = math.cos(math.radians(a[0]))
    return math.atan2((b[1] - a[1]) * cos_lat, b[0] - a[0])


def _turn_angle_deg(a: tuple[float, float], b: tuple[float, float], c: tuple[float, float]) -> float:
    """Ángulo de giro en grados [0..180] al pasar de a->b hacia b->c."""
    ang = abs(_bearing(b, c) - _bearing(a, b))
    if ang > math.pi:
        ang = 2.0 * math.pi - ang
    return math.degrees(ang)


def build_closed_centerline(
    osm: dict[str, Any],
    start_ref: tuple[float, float] | None = None,
    reverse: bool = False,
) -> tuple[list[tuple[float, float]], float]:
    """Encadena los ways de highway=raceway en el bucle cerrado principal sin giros >65°."""
    nodes = {el["id"]: (float(el["lat"]), float(el["lon"])) for el in osm["elements"] if el["type"] == "node"}
    ways = [el for el in osm["elements"] if el["type"] == "way" and _is_main_raceway_way(el.get("tags", {}))]
    if not ways:
        raise RuntimeError("No se encontraron vías highway=raceway en los datos OSM.")

    adj: dict[int, list[tuple[int, list[int]]]] = {}
    for w in ways:
        nds = w.get("nodes") or []
        if len(nds) < 2:
            continue
        adj.setdefault(nds[0], []).append((w["id"], nds))
        adj.setdefault(nds[-1], []).append((w["id"], list(reversed(nds))))

    best_loop: list[int] = []
    best_len = 0.0

    def loop_length(nids: list[int]) -> float:
        return sum(_haversine(nodes[nids[i]], nodes[nids[(i + 1) % len(nids)]]) for i in range(len(nids)))

    for w in ways:
        nds = w.get("nodes") or []
        if len(nds) < 2:
            continue
        if nds[0] == nds[-1]:
            ln = loop_length(nds[:-1])
            if ln > best_len:
                best_len, best_loop = ln, nds[:-1]
            continue

        stack: list[tuple[list[int], set[int]]] = [(list(nds), {w["id"]})]
        while stack:
            path_n, used_w = stack.pop()
            head, tail = path_n[0], path_n[-1]
            if len(used_w) > 35:
                continue
            prev_pt = nodes[path_n[-2]]
            tail_pt = nodes[tail]
            for wid, seg in adj.get(tail, []):
                if wid in used_w or len(seg) < 2:
                    continue
                # Prohibir uniones en pincho (>65°) que corresponden a variantes o ida y vuelta
                if _turn_angle_deg(prev_pt, tail_pt, nodes[seg[1]]) > 65.0:
                    continue
                nxt = seg[-1]
                if nxt == head:
                    if _turn_angle_deg(nodes[seg[-2]], nodes[head], nodes[path_n[1]]) > 65.0:
                        continue
                    cand = path_n + seg[1:-1]
                    ln = loop_length(cand)
                    if ln > best_len:
                        best_len, best_loop = ln, cand
                elif nxt not in path_n:
                    stack.append((path_n + seg[1:], used_w | {wid}))

    if not best_loop:
        raise RuntimeError("No se pudo cerrar un bucle continuo sin giros bruscos con highway=raceway.")

    coords = [nodes[nid] for nid in best_loop]
    if reverse:
        coords.reverse()

    if start_ref is not None:
        idx0 = min(range(len(coords)), key=lambda i: _haversine(coords[i], start_ref))
        coords = coords[idx0:] + coords[:idx0]

    # Eliminar duplicados muy cercanos (< 2.5 m) y micro-picos de retorno (>100°)
    clean: list[tuple[float, float]] = [coords[0]]
    for c in coords[1:]:
        if _haversine(clean[-1], c) >= 2.5:
            clean.append(c)
    for _ in range(3):
        filtered: list[tuple[float, float]] = []
        m = len(clean)
        for i in range(m):
            if _turn_angle_deg(clean[(i - 1) % m], clean[i], clean[(i + 1) % m]) <= 105.0:
                filtered.append(clean[i])
        if len(filtered) == len(clean):
            break
        clean = filtered
    total_m = sum(_haversine(clean[i], clean[(i + 1) % len(clean)]) for i in range(len(clean)))
    return clean, total_m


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
            if m.get("type") == "way" and m.get("role", "outer") in ("outer", "") and m.get("ref") in ways_by_id and len(ways_by_id[m["ref"]]) >= 2
        ]
        while segs:
            ring = segs.pop(0)
            changed = True
            while changed and ring[0] != ring[-1]:
                changed = False
                for idx, s in enumerate(segs):
                    if s[0] == ring[-1]:
                        ring.extend(s[1:]); segs.pop(idx); changed = True; break
                    if s[-1] == ring[-1]:
                        ring.extend(list(reversed(s))[1:]); segs.pop(idx); changed = True; break
            if len(ring) >= 4:
                poly = [to_xz(*nodes[nid]) for nid in ring if nid in nodes]
                if len(poly) >= 3:
                    polys.append(poly)
    return polys


def extract_forest_and_buildings(
    osm: dict[str, Any],
    centerline: list[tuple[float, float]],
    total_m: float,
) -> tuple[dict[str, Any], list[dict[str, Any]], dict[str, list[dict[str, Any]]]]:
    """Proyecta bosques (way + multipolygon), grava real y edificios/gradas OSM sobre (s, d, side)."""
    nodes = {el["id"]: (float(el["lat"]), float(el["lon"])) for el in osm["elements"] if el["type"] == "node"}
    lat0 = sum(c[0] for c in centerline) / len(centerline)
    lon0 = sum(c[1] for c in centerline) / len(centerline)
    cos_lat = math.cos(math.radians(lat0))

    def to_xz(lat: float, lon: float) -> tuple[float, float]:
        return (
            math.radians(lon - lon0) * EARTH_R * cos_lat,
            -math.radians(lat - lat0) * EARTH_R,
        )

    pts_xz = [to_xz(lat, lon) for lat, lon in centerline]
    cum_s = [0.0]
    for i in range(len(pts_xz) - 1):
        cum_s.append(cum_s[-1] + math.hypot(pts_xz[i + 1][0] - pts_xz[i][0], pts_xz[i + 1][1] - pts_xz[i][1]))

    forest_polys = _extract_relation_outer_polys(
        osm, nodes, to_xz,
        lambda t: t.get("natural") == "wood" or t.get("landuse") == "forest",
    )
    gravel_polys: list[list[tuple[float, float]]] = []
    buildings: list[dict[str, Any]] = []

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
        elif "building" in tags:
            cx = sum(p[0] for p in poly) / len(poly)
            cz = sum(p[1] for p in poly) / len(poly)
            best_i = min(range(len(pts_xz)), key=lambda k: (pts_xz[k][0] - cx) ** 2 + (pts_xz[k][1] - cz) ** 2)
            px, pz = pts_xz[best_i]
            p_prev = pts_xz[(best_i - 1) % len(pts_xz)]
            p_next = pts_xz[(best_i + 1) % len(pts_xz)]
            tx, tz = p_next[0] - p_prev[0], p_next[1] - p_prev[1]
            tl = math.hypot(tx, tz) or 1.0
            tx, tz = tx / tl, tz / tl
            nx, nz = -tz, tx
            d_val = (cx - px) * nx + (cz - pz) * nz
            if abs(d_val) <= 95.0:
                buildings.append({
                    "name": tags.get("name") or tags.get("building") or "building",
                    "building": tags.get("building"),
                    "s": round(cum_s[best_i], 1),
                    "side": -1 if d_val < 0 else 1,
                    "d": round(abs(d_val), 1),
                })

    # Muestrear densidad de bosque (ways + multipolígonos) cada 35 m
    step_s = 35.0
    add_l: list[dict[str, Any]] = []
    add_r: list[dict[str, Any]] = []
    for side, target in ((-1, add_l), (1, add_r)):
        in_run = False
        s_start = 0.0
        for k in range(int(total_m // step_s)):
            s_cur = k * step_s
            idx = min(range(len(cum_s)), key=lambda i: abs(cum_s[i] - s_cur))
            px, pz = pts_xz[idx]
            p_prev = pts_xz[(idx - 1) % len(pts_xz)]
            p_next = pts_xz[(idx + 1) % len(pts_xz)]
            tx, tz = p_next[0] - p_prev[0], p_next[1] - p_prev[1]
            tl = math.hypot(tx, tz) or 1.0
            nx, nz = (-tz / tl) * side, (tx / tl) * side
            hits = any(_point_in_poly(px + nx * probe, pz + nz * probe, fp) for probe in (24.0, 48.0, 80.0) for fp in forest_polys)
            if hits and not in_run:
                in_run, s_start = True, s_cur
            elif not hits and in_run:
                in_run = False
                if s_cur - s_start >= 55.0:
                    target.append({"name": f"OSM Forest {int(s_start)}..{int(s_cur)}", "s0": int(s_start), "s1": int(s_cur), "ramp": 40, "weight": 0.90})
        if in_run and total_m - s_start >= 55.0:
            target.append({"name": f"OSM Forest {int(s_start)}..{int(total_m)}", "s0": int(s_start), "s1": int(total_m), "ramp": 40, "weight": 0.90})

    # Proyectar búnkers de grava reales de OSM (surface=gravel / natural=sand)
    gravel_l: list[dict[str, Any]] = []
    gravel_r: list[dict[str, Any]] = []
    for side, target in ((-1, gravel_l), (1, gravel_r)):
        in_run = False
        s_start = 0.0
        max_depth = 12.0
        for k in range(int(total_m // 20.0)):
            s_cur = k * 20.0
            idx = min(range(len(cum_s)), key=lambda i: abs(cum_s[i] - s_cur))
            px, pz = pts_xz[idx]
            p_prev = pts_xz[(idx - 1) % len(pts_xz)]
            p_next = pts_xz[(idx + 1) % len(pts_xz)]
            tx, tz = p_next[0] - p_prev[0], p_next[1] - p_prev[1]
            tl = math.hypot(tx, tz) or 1.0
            nx, nz = (-tz / tl) * side, (tx / tl) * side
            hit_d = 0.0
            for probe in (12.0, 18.0, 25.0, 32.0, 40.0):
                if any(_point_in_poly(px + nx * probe, pz + nz * probe, gp) for gp in gravel_polys):
                    hit_d = probe
            if hit_d > 0 and not in_run:
                in_run, s_start, max_depth = True, s_cur, hit_d
            elif hit_d > 0 and in_run:
                max_depth = max(max_depth, hit_d)
            elif hit_d == 0 and in_run:
                in_run = False
                if s_cur - s_start >= 20.0:
                    target.append({
                        "name": f"OSM Gravel {int(s_start)}..{int(s_cur)}",
                        "s0": int(s_start),
                        "s1": int(s_cur),
                        "ramp": 40,
                        "extra": round(max(10.0, min(30.0, max_depth - 10.0)), 1),
                        "style": "gravel",
                        "barrier": "tecpro",
                        "gravelOffset": 2.2,
                    })

    buildings.sort(key=lambda b: b["s"])
    return (
        {"baseL": 0.14, "baseR": 0.14, "addL": add_l, "clearL": [], "addR": add_r, "clearR": []},
        buildings,
        {"runoffZonesL": gravel_l, "runoffZonesR": gravel_r},
    )


def main() -> int:
    """Punto de entrada CLI del importador OSM + DEM."""
    parser = argparse.ArgumentParser(description="Importador OSM + DEM para Carreras WebGPU.")
    parser.add_argument("--id", required=True, help="ID del circuito (ej. spa_ardennes_basic)")
    parser.add_argument("--name", required=True, help="Nombre visible del circuito")
    parser.add_argument("--dir", required=True, help="Carpeta de salida (ej. tracks/spa-francorchamps)")
    parser.add_argument("--bbox", required=True, help="Bounding box south,west,north,east")
    parser.add_argument("--hw", type=float, default=7.25, help="Semiancho base en metros (default 7.25)")
    parser.add_argument("--start-lat", type=float, default=None, help="Latitud de línea de salida")
    parser.add_argument("--start-lon", type=float, default=None, help="Longitud de línea de salida")
    parser.add_argument("--reverse", action="store_true", help="Invertir sentido de giro")
    parser.add_argument("--force", action="store_true", help="Ignorar caché local y re-descargar")
    args = parser.parse_args()

    src_dir = os.path.join(args.dir, "source")
    os.makedirs(src_dir, exist_ok=True)

    osm = fetch_osm_data(args.bbox, os.path.join(src_dir, "osm_raw.json"), force=args.force)
    start_ref = (args.start_lat, args.start_lon) if args.start_lat is not None and args.start_lon is not None else None
    coords, total_m = build_closed_centerline(osm, start_ref=start_ref, reverse=args.reverse)

    # Muestrear ~60 puntos de elevación DEM a lo largo de la vuelta
    n_dem = min(70, len(coords))
    step = max(1, len(coords) // n_dem)
    dem_indices = list(range(0, len(coords), step))
    dem_coords = [coords[i] for i in dem_indices]
    dem_elevs = fetch_dem_elevations(dem_coords, os.path.join(src_dir, "dem_elev.json"), force=args.force)

    # Construir elevKnots periódicos [s, y]
    cum_s = [0.0]
    for i in range(len(coords) - 1):
        cum_s.append(cum_s[-1] + _haversine(coords[i], coords[i + 1]))
    min_e = min(dem_elevs)
    elev_knots = [[round(cum_s[idx], 1), round(e - min_e + 20.0, 2)] for idx, e in zip(dem_indices, dem_elevs)]
    elev_knots.append([round(total_m, 1), elev_knots[0][1]])

    foliage, buildings, gravel_zones = extract_forest_and_buildings(osm, coords, total_m)

    centerline_src = {
        "format": "geo",
        "meta": {
            "id": args.id,
            "name": args.name,
            "subtitle": f"{args.name} · OSM + DEM",
            "specs": f"{total_m / 1000:.3f} km · Importado desde OpenStreetMap",
            "country": "International",
            "city": args.name,
            "targetLength": int(round(total_m)),
            "ds": 4,
            "hw": args.hw,
            "baseMarginM": 4.2,
            "startS": 0,
            "startD": 0,
            "elevBlurRadius": 30,
            "elevBlurSigma": 12.0,
        },
        "coordinates": [[round(lat, 7), round(lon, 7)] for lat, lon in coords],
        "elevKnots": elev_knots,
        "sectors": [0.33, 0.67],
    }

    with open(os.path.join(src_dir, "centerline_osm.json"), "w", encoding="utf-8") as f:
        json.dump(centerline_src, f, ensure_ascii=False, indent=2)
    with open(os.path.join(src_dir, "osm_forest_profile.json"), "w", encoding="utf-8") as f:
        json.dump(foliage, f, ensure_ascii=False, indent=2)
    with open(os.path.join(src_dir, "osm_buildings.json"), "w", encoding="utf-8") as f:
        json.dump(buildings, f, ensure_ascii=False, indent=2)
    with open(os.path.join(src_dir, "osm_gravel_zones.json"), "w", encoding="utf-8") as f:
        json.dump(gravel_zones, f, ensure_ascii=False, indent=2)

    print(
        f"[OSM+DEM] {args.name}: {len(coords)} nodos · {total_m / 1000:.3f} km · "
        f"desnivel {max(dem_elevs) - min(dem_elevs):.1f} m · "
        f"bosques L:{len(foliage['addL'])} R:{len(foliage['addR'])} · "
        f"grava OSM L:{len(gravel_zones['runoffZonesL'])} R:{len(gravel_zones['runoffZonesR'])} · "
        f"edificios/gradas: {len(buildings)}",
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
