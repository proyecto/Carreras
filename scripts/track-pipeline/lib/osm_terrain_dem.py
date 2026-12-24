#!/usr/bin/env python3
"""
scripts/track-pipeline/lib/osm_terrain_dem.py

Responsabilidad Única (SRP):
- Descargar y cachear teselas DEM de alta resolución (AWS Mapzen Terrarium, zoom 13, ~12 m/px,
  gratuitas y sin API key) cubriendo el circuito en <trackDir>/source/dem_tiles/.
- Muestrear elevación bilateral con interpolación bilineal cada 20 m a ±32 m de 01_centerline.json.
- Detectar automáticamente taludes/montículos reales (deltaH >= 3.0 m), recortándolos antes
  de escapatorias anchas (bar > 20 m) y del pit lane, y escribir source/osm_embankments.json.
"""

import json
import math
import os
import struct
import urllib.request
import zlib
from typing import Any

EARTH_R = 6371000.0
TERRARIUM_URL = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"
TILE_ZOOM = 13
PROBE_DIST_M = 32.0
MIN_HILL_HEIGHT_M = 3.0
MIN_RUN_LENGTH_M = 65.0
MAX_BAR_FOR_EMBANKMENT_M = 20.0


def _decode_png_rgb(data: bytes) -> tuple[int, int, bytearray]:
    """Decodifica un PNG de 8 bits (RGB/RGBA) en Python puro sin dependencias externas."""
    pos = 8
    w = h = color_type = 0
    idat = bytearray()
    while pos < len(data):
        length = struct.unpack(">I", data[pos : pos + 4])[0]
        ctype = data[pos + 4 : pos + 8]
        chunk = data[pos + 8 : pos + 8 + length]
        pos += 12 + length
        if ctype == b"IHDR":
            w, h, _, color_type = struct.unpack(">IIBB", chunk[:10])
        elif ctype == b"IDAT":
            idat.extend(chunk)
        elif ctype == b"IEND":
            break
    bpp = 4 if color_type == 6 else 3
    raw = zlib.decompress(bytes(idat))
    stride = w * bpp
    recon = bytearray(h * stride)
    for y in range(h):
        ftype = raw[y * (stride + 1)]
        row_in = y * (stride + 1) + 1
        row_out = y * stride
        for x in range(stride):
            v = raw[row_in + x]
            a = recon[row_out + x - bpp] if x >= bpp else 0
            b = recon[row_out - stride + x] if y > 0 else 0
            c = recon[row_out - stride + x - bpp] if (x >= bpp and y > 0) else 0
            if ftype == 1:
                v = (v + a) & 255
            elif ftype == 2:
                v = (v + b) & 255
            elif ftype == 3:
                v = (v + ((a + b) >> 1)) & 255
            elif ftype == 4:
                p = a + b - c
                pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                pr = a if (pa <= pb and pa <= pc) else (b if pb <= pc else c)
                v = (v + pr) & 255
            recon[row_out + x] = v
    return w, bpp, recon


def _latlon_to_tile_xy(lat: float, lon: float, z: int) -> tuple[float, float]:
    """Convierte (lat, lon) a coordenadas continuas de tesela Web Mercator en zoom z."""
    n = 2.0 ** z
    lat_rad = math.radians(lat)
    tx = (lon + 180.0) / 360.0 * n
    ty = (1.0 - math.asinh(math.tan(lat_rad)) / math.pi) / 2.0 * n
    return tx, ty


def _load_terrarium_tiles(coords: list[tuple[float, float]], tile_dir: str, force: bool = False) -> dict[tuple[int, int], Any]:
    """Descarga/cachea las teselas Terrarium necesarias para cubrir coords."""
    os.makedirs(tile_dir, exist_ok=True)
    txs = [_latlon_to_tile_xy(lat, lon, TILE_ZOOM)[0] for lat, lon in coords]
    tys = [_latlon_to_tile_xy(lat, lon, TILE_ZOOM)[1] for lat, lon in coords]
    x0, x1 = int(math.floor(min(txs))), int(math.floor(max(txs)))
    y0, y1 = int(math.floor(min(tys))), int(math.floor(max(tys)))
    tiles: dict[tuple[int, int], Any] = {}
    for tx in range(x0, x1 + 1):
        for ty in range(y0, y1 + 1):
            path = os.path.join(tile_dir, f"z{TILE_ZOOM}_{tx}_{ty}.png")
            if not os.path.exists(path) or force:
                url = TERRARIUM_URL.format(z=TILE_ZOOM, x=tx, y=ty)
                req = urllib.request.Request(url, headers={"User-Agent": "CarrerasWebGPU-TrackPipeline/1.0"})
                with urllib.request.urlopen(req, timeout=20) as resp:
                    with open(path, "wb") as f:
                        f.write(resp.read())
            with open(path, "rb") as f:
                tiles[(tx, ty)] = _decode_png_rgb(f.read())
    return tiles


def _sample_terrarium(lat: float, lon: float, tiles: dict[tuple[int, int], Any]) -> float:
    """Interpolación bilineal de elevación (metros) desde teselas Terrarium RGB."""
    fx, fy = _latlon_to_tile_xy(lat, lon, TILE_ZOOM)
    gx, gy = fx * 256.0 - 0.5, fy * 256.0 - 0.5
    ix0, iy0 = int(math.floor(gx)), int(math.floor(gy))
    ux, uy = gx - ix0, gy - iy0

    def px_elev(px: int, py: int) -> float:
        tx, ty = px // 256, py // 256
        lx, ly = px % 256, py % 256
        tile = tiles.get((tx, ty))
        if tile is None:
            return 0.0
        w, bpp, buf = tile
        off = (ly * w + lx) * bpp
        r, g, b = buf[off], buf[off + 1], buf[off + 2]
        return (r * 256.0 + g + b / 256.0) - 32768.0

    e00 = px_elev(ix0, iy0)
    e10 = px_elev(ix0 + 1, iy0)
    e01 = px_elev(ix0, iy0 + 1)
    e11 = px_elev(ix0 + 1, iy0 + 1)
    return (e00 * (1 - ux) + e10 * ux) * (1 - uy) + (e01 * (1 - ux) + e11 * ux) * uy


def _build_inverse_aligner(osm_coords: list[tuple[float, float]], cl_pts: list[list[float]]):
    """Devuelve track_xz -> (lat, lon) invirtiendo la transformación rígida OSM -> 01_centerline."""
    lat0 = sum(c[0] for c in osm_coords) / len(osm_coords)
    lon0 = sum(c[1] for c in osm_coords) / len(osm_coords)
    cos0 = math.cos(math.radians(lat0))

    def ll2xz(lat: float, lon: float) -> tuple[float, float]:
        return (math.radians(lon - lon0) * EARTH_R * cos0, -math.radians(lat - lat0) * EARTH_R)

    osm_xz = [ll2xz(c[0], c[1]) for c in osm_coords]
    o_n = min(osm_xz, key=lambda p: p[1])
    o_s = max(osm_xz, key=lambda p: p[1])
    t_n = min(cl_pts, key=lambda p: p[2])
    t_s = max(cl_pts, key=lambda p: p[2])
    rot = math.atan2(t_s[2] - t_n[2], t_s[0] - t_n[0]) - math.atan2(o_s[1] - o_n[1], o_s[0] - o_n[0])
    cr, sr = math.cos(-rot), math.sin(-rot)

    def xz_to_ll(x: float, z: float) -> tuple[float, float]:
        dx, dz = x - t_n[0], z - t_n[2]
        ox = dx * cr - dz * sr + o_n[0]
        oz = dx * sr + dz * cr + o_n[1]
        return lat0 - math.degrees(oz / EARTH_R), lon0 + math.degrees(ox / (EARTH_R * cos0))

    return xz_to_ll


def _in_pit_span(s: float, side: int, pit: dict[str, Any] | None, length: float) -> bool:
    """Comprueba si (s, side) cae dentro del corredor del pit lane."""
    if not pit or pit.get("side") != side:
        return False
    s0, s1 = float(pit.get("entryS", -1)), float(pit.get("exitS", -1))
    if s0 < 0 or s1 < 0:
        return False
    span = ((s1 - s0) % length + length) % length
    off = ((s - s0) % length + length) % length
    return off <= span


def _overlaps_other_track(pts: list[list[float]], idx: int, side: int) -> bool:
    """Comprueba si un talud (d = 20..65 m) en (idx, side) invadiría otro tramo cercano de la pista."""
    n = len(pts)
    p0, p1 = pts[idx], pts[(idx + 1) % n]
    tx, tz = p1[0] - p0[0], p1[2] - p0[2]
    tl = math.hypot(tx, tz) or 1.0
    nx, nz = (-tz / tl) * side, (tx / tl) * side
    for d in (22.0, 45.0, 68.0, 82.0):
        ex, ez = p0[0] + nx * d, p0[2] + nz * d
        for j in range(0, n, 2):
            if min(abs(j - idx), n - abs(j - idx)) < 22:
                continue
            if (pts[j][0] - ex) ** 2 + (pts[j][2] - ez) ** 2 < 32.0 * 32.0:
                return True
    return False


def _smooth_periodic(vals: list[float], radius: int = 2) -> list[float]:
    """Suavizado circular de ventana móvil para eliminar micro-ruido del DEM."""
    n = len(vals)
    w = 2 * radius + 1
    return [sum(vals[(i + k) % n] for k in range(-radius, radius + 1)) / w for i in range(n)]


def extract_lateral_embankments(
    track_dir: str,
    osm_coords: list[tuple[float, float]],
    force: bool = False,
) -> list[dict[str, Any]]:
    """Escanea DEM Terrarium (~12 m/px) a ±32 m y genera source/osm_embankments.json."""
    src_dir = os.path.join(track_dir, "source")
    cl_path = os.path.join(track_dir, "01_centerline.json")
    if not os.path.exists(cl_path):
        return []

    cl = json.load(open(cl_path, encoding="utf-8"))
    pts = cl["points"]
    ds = float(cl.get("sampleStepM", 4.0))
    n = len(pts)
    length = n * ds
    xz_to_ll = _build_inverse_aligner(osm_coords, pts)
    tiles = _load_terrarium_tiles(osm_coords, os.path.join(src_dir, "dem_tiles"), force=force)

    step_m = 20.0
    n_samples = max(60, int(round(length / step_m)))
    sample_s = [i * (length / n_samples) for i in range(n_samples)]
    dh_l: list[float] = []
    dh_r: list[float] = []

    for s_val in sample_s:
        idx = int(round(s_val / ds)) % n
        p0, p1 = pts[idx], pts[(idx + 1) % n]
        tx, tz = p1[0] - p0[0], p1[2] - p0[2]
        tl = math.hypot(tx, tz) or 1.0
        nx, nz = -tz / tl, tx / tl
        ec = _sample_terrarium(*xz_to_ll(p0[0], p0[2]), tiles)
        el = _sample_terrarium(*xz_to_ll(p0[0] - nx * PROBE_DIST_M, p0[2] - nz * PROBE_DIST_M), tiles)
        er = _sample_terrarium(*xz_to_ll(p0[0] + nx * PROBE_DIST_M, p0[2] + nz * PROBE_DIST_M), tiles)
        dh_l.append(el - ec)
        dh_r.append(er - ec)

    sm_l = _smooth_periodic(dh_l, 2)
    sm_r = _smooth_periodic(dh_r, 2)

    pit_path = os.path.join(src_dir, "osm_pit_lane.json")
    pit = json.load(open(pit_path, encoding="utf-8")) if os.path.exists(pit_path) else None
    c2_path = os.path.join(track_dir, "02_surfaces_compiled.json")
    c2 = json.load(open(c2_path, encoding="utf-8")) if os.path.exists(c2_path) else None

    embankments: list[dict[str, Any]] = []
    for side, sm_vals, label in ((-1, sm_l, "Izq"), (1, sm_r, "Der")):
        bar_arr = c2.get("barL" if side < 0 else "barR") if c2 else None
        in_run = False
        s_start = 0.0
        deltas: list[float] = []
        for k, s_val in enumerate(sample_s):
            idx = int(round(s_val / ds)) % n
            wide_runoff = bar_arr is not None and idx < len(bar_arr) and bar_arr[idx] > MAX_BAR_FOR_EMBANKMENT_M
            near_other_track = _overlaps_other_track(pts, idx, side)
            blocked = _in_pit_span(s_val, side, pit, length) or wide_runoff or near_other_track
            if sm_vals[k] >= MIN_HILL_HEIGHT_M and not blocked:
                if not in_run:
                    in_run, s_start, deltas = True, s_val, [sm_vals[k]]
                else:
                    deltas.append(sm_vals[k])
            elif in_run:
                in_run = False
                if s_val - s_start >= MIN_RUN_LENGTH_M:
                    h_val = round(min(13.0, max(3.5, sum(deltas) / len(deltas) * 1.1)), 1)
                    embankments.append({
                        "name": f"DEM Talud {label} {int(s_start)}..{int(s_val)}",
                        "s0": int(round(s_start)),
                        "s1": int(round(s_val)),
                        "side": side,
                        "dStart": 15.0,
                        "dPeak": 34.0,
                        "dEnd": 68.0,
                        "height": h_val,
                        "ramp": 24,
                        "barMargin": 1.5,
                    })
        if in_run and (length - s_start) >= MIN_RUN_LENGTH_M:
            h_val = round(min(13.0, max(3.5, sum(deltas) / len(deltas) * 1.1)), 1)
            embankments.append({
                "name": f"DEM Talud {label} {int(s_start)}..{int(length)}",
                "s0": int(round(s_start)),
                "s1": int(round(length)),
                "side": side,
                "dStart": 15.0,
                "dPeak": 34.0,
                "dEnd": 68.0,
                "height": h_val,
                "ramp": 24,
                "barMargin": 1.5,
            })

    out_path = os.path.join(src_dir, "osm_embankments.json")
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(embankments, f, ensure_ascii=False, indent=2)
    return embankments
