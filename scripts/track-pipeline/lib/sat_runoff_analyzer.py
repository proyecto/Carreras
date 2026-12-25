#!/usr/bin/env python3
"""
scripts/track-pipeline/lib/sat_runoff_analyzer.py

Responsabilidad Única (SRP):
- Descargar y cachear teselas satélite georreferenciadas (Esri World Imagery, zoom 17, ~0.8 m/px)
  en <trackDir>/source/sat_tiles/ usando solo biblioteca estándar (+ sips en macOS para decodificar JPEG).
- Clasificar píxeles (asfalto/cemento, verde FIA, grava, césped/bosque) alrededor de chicanes
  y curvas lentas para medir automáticamente el borde real de escapatorias asfaltadas y generar
  escapeWaypoints georreferenciados cuando OSM no contiene la vía de escapatoria.
"""

import colorsys
import math
import os
import subprocess
import urllib.request
from typing import Any

from osm_terrain_dem import _decode_png_rgb

ESRI_SAT_URL = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
SAT_ZOOM = 17


def _latlon_to_tile_f(lat: float, lon: float, z: int = SAT_ZOOM) -> tuple[float, float]:
    """Convierte (lat, lon) a coordenadas fraccionarias (tx, ty) Web Mercator en zoom z."""
    n = 1 << z
    tx = (lon + 180.0) / 360.0 * n
    lat_r = math.radians(lat)
    ty = (1.0 - math.log(math.tan(lat_r) + 1.0 / math.cos(lat_r)) / math.pi) * 0.5 * n
    return tx, ty


def _decode_tile_rgb(jpg_path: str, png_path: str) -> tuple[int, int, bytearray] | None:
    """Convierte una tesela JPEG cacheada a PNG (vía sips/PIL) y devuelve (w, h, rgb)."""
    if not os.path.exists(png_path):
        try:
            subprocess.run(
                ["sips", "-s", "format", "png", jpg_path, "--out", png_path],
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
        except Exception:
            return None
    try:
        with open(png_path, "rb") as f:
            return _decode_png_rgb(f.read())
    except Exception:
        return None


class SatelliteSampler:
    """Muestreador RGB georreferenciado sobre teselas Esri World Imagery cacheadas."""

    def __init__(self, cache_dir: str, force: bool = False) -> None:
        self.cache_dir = cache_dir
        self.force = force
        self._tiles: dict[tuple[int, int], tuple[int, int, bytearray] | None] = {}
        os.makedirs(cache_dir, exist_ok=True)

    def _get_tile(self, tx: int, ty: int) -> tuple[int, int, bytearray] | None:
        key = (tx, ty)
        if key in self._tiles:
            return self._tiles[key]
        jpg_path = os.path.join(self.cache_dir, f"z{SAT_ZOOM}_{tx}_{ty}.jpg")
        png_path = os.path.join(self.cache_dir, f"z{SAT_ZOOM}_{tx}_{ty}.png")
        if self.force or not os.path.exists(jpg_path):
            url = ESRI_SAT_URL.format(z=SAT_ZOOM, x=tx, y=ty)
            try:
                req = urllib.request.Request(url, headers={"User-Agent": "CarrerasTrackPipeline/1.0"})
                with urllib.request.urlopen(req, timeout=15) as resp:
                    with open(jpg_path, "wb") as f:
                        f.write(resp.read())
            except Exception:
                self._tiles[key] = None
                return None
        decoded = _decode_tile_rgb(jpg_path, png_path)
        self._tiles[key] = decoded
        return decoded

    def sample_rgb(self, lat: float, lon: float) -> tuple[int, int, int] | None:
        """Devuelve (r, g, b) en 0..255 para la coordenada geográfica (lat, lon)."""
        fx, fy = _latlon_to_tile_f(lat, lon, SAT_ZOOM)
        tx, ty = int(math.floor(fx)), int(math.floor(fy))
        tile = self._get_tile(tx, ty)
        if not tile:
            return None
        w, h, rgb = tile
        px = max(0, min(w - 1, int((fx - tx) * w)))
        py = max(0, min(h - 1, int((fy - ty) * h)))
        idx = (py * w + px) * 3
        return rgb[idx], rgb[idx + 1], rgb[idx + 2]


def classify_sat_pixel(r: int, g: int, b: int) -> str:
    """Clasifica un píxel satélite RGB en 'asphalt', 'fia_green', 'gravel', 'grass' o 'forest'."""
    h, s, v = colorsys.rgb_to_hsv(r / 255.0, g / 255.0, b / 255.0)
    # Asfalto / cemento: baja saturación y luminosidad media/alta
    if s < 0.16 and 0.24 <= v <= 0.85:
        return "asphalt"
    # Grava: tono beige/amarillo-ocre con luminosidad alta y saturación moderada
    if 0.06 <= h <= 0.17 and 0.12 <= s <= 0.42 and v >= 0.50:
        return "gravel"
    # Pintura verde FIA: verde brillante / cian-verde más saturado
    if 0.26 <= h <= 0.46 and s >= 0.28 and v >= 0.44:
        return "fia_green"
    # Bosque oscuro / sombra de copa
    if v < 0.25:
        return "forest"
    return "grass"


def _sample_track_frame(pts: list[list[float]], ds: float, s: float, side: int) -> tuple[float, float, float, float, float, float]:
    """Devuelve (x, z, tx, tz, nx, nz) del centerline en la abscisa s con normal apuntando a side."""
    n = len(pts)
    idx = int(round(s / ds)) % n
    p0 = pts[idx]
    p1 = pts[(idx + 1) % n]
    dx = p1[0] - p0[0]
    dz = p1[2] - p0[2]
    ln = math.hypot(dx, dz) or 1.0
    tx, tz = dx / ln, dz / ln
    nx, nz = -tz * side, tx * side
    return p0[0], p0[2], tx, tz, nx, nz


def _build_inverse_geo(osm_coords: list[list[float]], pts: list[list[float]]) -> Any:
    """Construye la proyección inversa (x, z) -> (lat, lon) alineada con _build_aligner."""
    from osm_pit_extractor import _build_aligner

    to_xz = _build_aligner(osm_coords, pts)
    lat0 = sum(c[0] for c in osm_coords) / len(osm_coords)
    lon0 = sum(c[1] for c in osm_coords) / len(osm_coords)
    o_x, o_z = to_xz(lat0, lon0)
    dl = 0.001
    ax, az = to_xz(lat0 + dl, lon0)
    bx, bz = to_xz(lat0, lon0 + dl)
    a11, a12 = (ax - o_x) / dl, (bx - o_x) / dl
    a21, a22 = (az - o_z) / dl, (bz - o_z) / dl
    det = (a11 * a22 - a12 * a21) or 1e-12

    def to_latlon(x: float, z: float) -> tuple[float, float]:
        rx, rz = x - o_x, z - o_z
        dlat = (a22 * rx - a12 * rz) / det
        dlon = (-a21 * rx + a11 * rz) / det
        return lat0 + dlat, lon0 + dlon

    return to_latlon


def analyze_chicane_escape_from_satellite(
    track_dir: str,
    pts: list[list[float]],
    ds: float,
    hw: float,
    s_entry: float,
    s_exit: float,
    side: int,
    osm_coords: list[list[float]],
    force: bool = False,
) -> dict[str, Any] | None:
    """Escanea teselas satélite Esri sobre una chicane e infiere el borde real de la escapatoria."""
    sampler = SatelliteSampler(os.path.join(track_dir, "source", "sat_tiles"), force=force)
    to_latlon = _build_inverse_geo(osm_coords, pts)

    ax, az, atx, atz, anx, anz = _sample_track_frame(pts, ds, s_entry, side)
    bx, bz, _, _, bnx, bnz = _sample_track_frame(pts, ds, s_exit, side)
    d0 = hw + 2.6
    wp0 = (ax + anx * d0, az + anz * d0)
    wp4 = (bx + bnx * d0, bz + bnz * d0)
    cdx, cdz = wp4[0] - wp0[0], wp4[1] - wp0[1]
    chord = math.hypot(cdx, cdz)
    if chord < 60.0:
        return None
    ctx, ctz = cdx / chord, cdz / chord
    cnx, cnz = -ctz * side, ctx * side

    # Sondear perfiles transversales a lo largo de la cuerda buscando el borde exterior del asfalto
    outer_offsets: list[tuple[float, float]] = []
    valid_probes = 0
    for frac in (0.18, 0.30, 0.42, 0.54, 0.66, 0.78, 0.88):
        px = wp0[0] + cdx * frac
        pz = wp0[1] + cdz * frac
        last_paved = None
        consecutive_non_paved = 0
        saw_any = False
        for off in range(-6, 56, 2):
            qx = px + cnx * off
            qz = pz + cnz * off
            lat, lon = to_latlon(qx, qz)
            rgb = sampler.sample_rgb(lat, lon)
            if rgb is None:
                continue
            saw_any = True
            cls = classify_sat_pixel(*rgb)
            if cls in ("asphalt", "fia_green"):
                last_paved = float(off)
                consecutive_non_paved = 0
            elif last_paved is not None:
                consecutive_non_paved += 1
                if consecutive_non_paved >= 4:
                    break
        if saw_any:
            valid_probes += 1
        if last_paved is not None and 2.0 <= last_paved <= 48.0:
            outer_offsets.append((frac, last_paved))

    if valid_probes < 4 or len(outer_offsets) < 3:
        return None

    def interp_outer(target_f: float) -> float:
        best = min(outer_offsets, key=lambda it: abs(it[0] - target_f))[1]
        # El centro del carril de escapatoria está ~5.5 m hacia dentro del borde exterior del asfalto
        return max(4.0, min(36.0, best - 5.5))

    off1 = interp_outer(0.25)
    off2 = interp_outer(0.50)
    off3 = interp_outer(0.76)

    # Suavizar para evitar dientes de sierra por sombras de árboles en la ortofoto
    off2 = max(off2, (off1 + off3) * 0.5)
    wp1 = (round(wp0[0] + cdx * 0.25 + cnx * off1, 2), round(wp0[1] + cdz * 0.25 + cnz * off1, 2))
    wp2 = (round(wp0[0] + cdx * 0.50 + cnx * off2, 2), round(wp0[1] + cdz * 0.50 + cnz * off2, 2))
    wp3 = (round(wp0[0] + cdx * 0.76 + cnx * off3, 2), round(wp0[1] + cdz * 0.76 + cnz * off3, 2))

    return {
        "source": "satellite_esri",
        "side": side,
        "sEntry": round(s_entry, 1),
        "sExit": round(s_exit, 1),
        "roadWidth": 11.0,
        "escapeWaypoints": [
            [round(wp0[0], 2), round(wp0[1], 2)],
            [wp1[0], wp1[1]],
            [wp2[0], wp2[1]],
            [wp3[0], wp3[1]],
            [round(wp4[0], 2), round(wp4[1], 2)],
        ],
    }
