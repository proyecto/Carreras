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
        --id <track_id> --name "<Track Name>" \
        --dir tracks/<track_slug> --bbox <lat_min>,<lon_min>,<lat_max>,<lon_max>
"""

from __future__ import annotations

import argparse
import json
import math
import os
import subprocess
import sys
import urllib.parse
import urllib.request
from typing import Any

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "lib"))
from osm_features_extractor import align_elev_knots_to_tum_csv, extract_all_osm_features
from osm_terrain_dem import extract_lateral_embankments

EARTH_R = 6371000.0
OVERPASS_URLS = (
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
)
ELEVATION_API = "https://api.open-meteo.com/v1/elevation"
TUM_CSV_BASE_URL = "https://raw.githubusercontent.com/TUMFTM/racetrack-database/master/tracks"


def fetch_tum_csv(name_hint: str, cache_path: str, force: bool = False) -> bool:
    """Descarga y cachea el CSV de TUMFTM racetrack-database si existe para el circuito."""
    if os.path.exists(cache_path) and not force:
        return True
    candidates = []
    clean = name_hint.strip()
    if clean:
        candidates.append(clean)
        first_word = clean.replace("-", " ").split()[0]
        if first_word not in candidates:
            candidates.append(first_word)
    for cand in candidates:
        slug = cand[:-4] if cand.lower().endswith(".csv") else cand
        url = f"{TUM_CSV_BASE_URL}/{urllib.parse.quote(slug)}.csv"
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "CarrerasWebGPU-TrackPipeline/1.0"})
            with urllib.request.urlopen(req, timeout=15) as resp:
                text = resp.read().decode("utf-8")
            if "# x_m" in text or len(text.splitlines()) > 50:
                with open(cache_path, "w", encoding="utf-8") as f:
                    f.write(text)
                print(f"[TUMFTM] Descargado {slug}.csv ({len(text.splitlines()) - 1} muestras) -> {cache_path}")
                return True
        except Exception:
            continue
    return False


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
  way["highway"="service"]({bbox});
  way["surface"="asphalt"]({bbox});
  way["surface"="concrete"]({bbox});
  way["barrier"="guard_rail"]({bbox});
  way["barrier"="fence"]({bbox});
  way["barrier"="wall"]({bbox});
  way["barrier"="retaining_wall"]({bbox});
  way["layer"="1"]({bbox});
  way["tunnel"="yes"]({bbox});
  way["natural"="wood"]({bbox});
  way["landuse"="forest"]({bbox});
  way["natural"="scrub"]({bbox});
  way["natural"="heath"]({bbox});
  way["natural"="tree_row"]({bbox});
  way["barrier"="hedge"]({bbox});
  way["landuse"="meadow"]({bbox});
  way["landuse"="grass"]({bbox});
  relation["natural"="wood"]({bbox});
  relation["landuse"="forest"]({bbox});
  relation["natural"="scrub"]({bbox});
  way["building"]({bbox});
  relation["building"]({bbox});
  way["leisure"="grandstand"]({bbox});
  way["man_made"="tower"]({bbox});
  way["bridge"="yes"]({bbox});
  way["surface"="gravel"]({bbox});
  way["natural"="sand"]({bbox});
  way["tourism"="camp_site"]({bbox});
  relation["tourism"="camp_site"]({bbox});
  way["tourism"="caravan_site"]({bbox});
  way["amenity"="parking"]({bbox});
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


def _run_cmd(cmd: list[str]) -> None:
    """Ejecuta un paso del pipeline y detiene si devuelve código de error."""
    res = subprocess.run(cmd, check=False)
    if res.returncode != 0:
        raise RuntimeError(f"Comando falló ({res.returncode}): {' '.join(cmd)}")


def _ensure_starter_configs(track_dir: str, foliage_path: str, biome: str = "ardennes") -> None:
    """Crea 02_surfaces.json y 03_terrain.json mínimos si no existen todavía en el circuito."""
    surf_path = os.path.join(track_dir, "02_surfaces.json")
    if not os.path.exists(surf_path):
        starter_surf = {
            "baseMarginM": 4.2,
            "maxBarrierStepM": 3.5,
            "autoRules": {"runoffs": True, "kerbs": True},
            "runoffZonesL": [],
            "runoffZonesR": [],
            "catchFences": [],
        }
        with open(surf_path, "w", encoding="utf-8") as f:
            json.dump(starter_surf, f, ensure_ascii=False, indent=2)

    terr_path = os.path.join(track_dir, "03_terrain.json")
    if not os.path.exists(terr_path) and os.path.exists(foliage_path):
        foliage = json.load(open(foliage_path, encoding="utf-8"))
        starter_terr = {
            "biome": biome,
            "terrain": {"type": biome},
            "ambient": {"sunYaw": 0.82, "sunElev": 0.58},
            "foliage": foliage,
            "embankments": [],
        }
        with open(terr_path, "w", encoding="utf-8") as f:
            json.dump(starter_terr, f, ensure_ascii=False, indent=2)


def main() -> int:
    """Punto de entrada CLI único: importa OSM+DEM(+TUMFTM CSV), detecta todo y compila/valida."""
    parser = argparse.ArgumentParser(description="Orquestador único OSM + DEM + TUMFTM para Carreras WebGPU.")
    parser.add_argument("--id", required=True, help="ID del circuito (ej. monza_gp)")
    parser.add_argument("--name", required=True, help="Nombre visible del circuito")
    parser.add_argument("--dir", required=True, help="Carpeta de salida (ej. tracks/monza)")
    parser.add_argument("--bbox", required=True, help="Bounding box south,west,north,east")
    parser.add_argument("--hw", type=float, default=7.25, help="Semiancho base en metros (default 7.25)")
    parser.add_argument("--start-lat", type=float, default=None, help="Latitud de línea de salida")
    parser.add_argument("--start-lon", type=float, default=None, help="Longitud de línea de salida")
    parser.add_argument("--reverse", action="store_true", help="Invertir sentido de giro")
    parser.add_argument("--tum", default=None, help="Nombre en TUMFTM racetrack-database (ej. Monza, Silverstone); por defecto auto-detecta")
    parser.add_argument("--biome", default="ardennes", choices=("ardennes", "parkland", "sparse"), help="Bioma de vegetación (default ardennes)")
    parser.add_argument("--no-tum", action="store_true", help="No descargar CSV de TUMFTM (usar solo trazado OSM)")
    parser.add_argument("--force", action="store_true", help="Ignorar caché local y re-descargar")
    parser.add_argument("--build", action="store_true", help="Compilar y validar automáticamente al terminar")
    args = parser.parse_args()

    src_dir = os.path.join(args.dir, "source")
    os.makedirs(src_dir, exist_ok=True)
    pipe_dir = os.path.dirname(os.path.abspath(__file__))
    repo_root = os.path.dirname(os.path.dirname(pipe_dir))

    osm = fetch_osm_data(args.bbox, os.path.join(src_dir, "osm_raw.json"), force=args.force)
    start_ref = (args.start_lat, args.start_lon) if args.start_lat is not None and args.start_lon is not None else None
    coords, total_m = build_closed_centerline(osm, start_ref=start_ref, reverse=args.reverse)

    n_dem = min(70, len(coords))
    step = max(1, len(coords) // n_dem)
    dem_indices = list(range(0, len(coords), step))
    dem_coords = [coords[i] for i in dem_indices]
    dem_elevs = fetch_dem_elevations(dem_coords, os.path.join(src_dir, "dem_elev.json"), force=args.force)

    cum_s = [0.0]
    for i in range(len(coords) - 1):
        cum_s.append(cum_s[-1] + _haversine(coords[i], coords[i + 1]))
    min_e = min(dem_elevs)
    elev_knots = [[round(cum_s[idx], 1), round(e - min_e + 20.0, 2)] for idx, e in zip(dem_indices, dem_elevs)]
    elev_knots.append([round(total_m, 1), elev_knots[0][1]])

    meta = {
        "id": args.id,
        "name": args.name,
        "subtitle": f"{args.name} · OSM + DEM",
        "specs": f"{total_m / 1000:.3f} km · Importado automáticamente",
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
    }
    osm_centerline_src = {
        "format": "geo",
        "meta": meta,
        "coordinates": [[round(lat, 7), round(lon, 7)] for lat, lon in coords],
        "elevKnots": elev_knots,
        "sectors": [0.33, 0.67],
    }
    with open(os.path.join(src_dir, "centerline_osm.json"), "w", encoding="utf-8") as f:
        json.dump(osm_centerline_src, f, ensure_ascii=False, indent=2)

    # Descarga y detección automática de CSV TUMFTM (source/track.csv): si existe, lo usa y alinea elevKnots
    tum_csv = os.path.join(src_dir, "track.csv")
    has_tum = (not args.no_tum) and fetch_tum_csv(args.tum or args.name, tum_csv, force=args.force)
    if has_tum and os.path.exists(tum_csv):
        aligned_knots = align_elev_knots_to_tum_csv(coords, elev_knots, tum_csv)
        active_src = {
            "format": "tum_csv",
            "csvFile": "track.csv",
            "widthPadM": 0.8,
            "minHalfWidth": 6.0,
            "meta": {**meta, "subtitle": f"{args.name} · TUMFTM + DEM + OSM"},
            "elevKnots": aligned_knots,
            "sectors": [0.33, 0.67],
        }
    else:
        active_src = osm_centerline_src

    with open(os.path.join(src_dir, "centerline.json"), "w", encoding="utf-8") as f:
        json.dump(active_src, f, ensure_ascii=False, indent=2)

    # Fase 1: generar 01_centerline.json para alinear todas las detecciones OSM al trazado real
    _run_cmd(["node", os.path.join(pipe_dir, "01_ingest_centerline.mjs"), args.dir])

    # Detección automática en Python: bosques, grava, edificios, nombres de curva, pit lane y escapatorias (OSM + Satélite)
    stats = extract_all_osm_features(args.dir, osm, coords, force=args.force)
    _ensure_starter_configs(args.dir, os.path.join(src_dir, "osm_forest_profile.json"), biome=args.biome)

    # Fase 2 antes del escaneo DEM lateral para que osm_terrain_dem conozca barL/barR reales desde la 1ª ejecución
    if args.build:
        _run_cmd(["node", os.path.join(pipe_dir, "02_build_surfaces.mjs"), args.dir])

    embankments = extract_lateral_embankments(args.dir, coords, force=args.force)

    print(
        f"[Python Auto-Detect] {args.name} ({active_src['format']}): "
        f"desnivel {max(dem_elevs) - min(dem_elevs):.1f} m · "
        f"bosques L:{stats['forestsL']} R:{stats['forestsR']} · "
        f"grava L:{stats['gravelL']} R:{stats['gravelR']} · "
        f"taludes DEM:{len(embankments)} · "
        f"escapatorias:{stats.get('escapesTotal', 0)}(OSM:{stats.get('escapesOsm', 0)}/Sat:{stats.get('escapesSat', 0)}) · "
        f"pit:{'sí' if stats['pitExtracted'] else 'no'} · edificios:{stats['buildings']} · puentes:{stats.get('bridges', 0)}",
    )

    if args.build:
        out_dir = os.path.join(repo_root, "models", "tracks")
        out_json = os.path.join(out_dir, f"{args.id}.json")
        _run_cmd(["node", os.path.join(pipe_dir, "03_populate_furniture.mjs"), args.dir])
        _run_cmd([
            "node", os.path.join(pipe_dir, "05_compile_track.mjs"),
            args.dir, out_dir, "--part", "2",
        ])
        _run_cmd([
            "python3", os.path.join(repo_root, "models", "tracks", "validate_track.py"),
            out_json, "--strict", "--out", os.path.join(args.dir, "track_check.png"),
        ])
    return 0


if __name__ == "__main__":
    sys.exit(main())
