#!/usr/bin/env python3
"""
scripts/track-pipeline/lib/sat_building_analyzer.py

Responsabilidad Única (SRP):
- Analizar automáticamente desde ortofoto satélite (Esri World Imagery) + metadatos OSM
  la arquitectura real de cada grada y del edificio de boxes de cualquier circuito.
- Inferir por edificio: cubierta (sí/no), estilo de marquesina (cantilever / tent / open),
  color real del techo, paleta de asientos, hormigón, nº de plantas de boxes y núcleos de acento.
- Guardar source/sat_architecture.json y enriquecer source/osm_buildings.json con `satArch`.
"""

from __future__ import annotations

import colorsys
import json
import math
import os
import statistics
import sys
from typing import Any

from sat_runoff_analyzer import SatelliteSampler, _build_inverse_geo


def _clamp(v: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, v))


def _round_rgb(rgb: tuple[float, float, float]) -> list[float]:
    return [round(_clamp(rgb[0], 0.08, 0.96), 3), round(_clamp(rgb[1], 0.08, 0.96), 3), round(_clamp(rgb[2], 0.08, 0.96), 3)]


def _normalize_albedo(r: float, g: float, b: float, min_v: float = 0.24, max_v: float = 0.92, clean_roof: bool = False) -> list[float]:
    """Ajusta un color muestreado de satélite a albedo PBR limpio (sin tonos marrones sucios en tejados)."""
    h, s, v = colorsys.rgb_to_hsv(r, g, b)
    # Los tejados de hormigón/chapa vistos desde satélite suelen virar a marrón sucio por polvo/sombra:
    # los normalizamos a gris plata / hormigón arquitectónico limpio salvo que tengan color saturado real.
    if clean_roof and (s < 0.34) and (0.04 <= h <= 0.18):
        lum = _clamp(v * 1.45 + 0.16, 0.72, 0.88)
        return _round_rgb((lum, lum, min(0.92, lum + 0.02)))
    v_out = _clamp(v * 1.15, min_v, max_v)
    s_out = _clamp(s * 1.18 if s > 0.12 else s * 0.55, 0.0, 0.76)
    rr, gg, bb = colorsys.hsv_to_rgb(h, s_out, v_out)
    return _round_rgb((rr, gg, bb))


def _sample_obb_grid(
    b: dict[str, Any],
    sampler: SatelliteSampler,
    to_latlon: Any,
) -> list[list[tuple[int, int, int] | None]]:
    """Muestrea una rejilla orientada (filas a lo largo × columnas en profundidad) dentro de la OBB del edificio."""
    cx, cz = float(b.get("cx", 0.0)), float(b.get("cz", 0.0))
    ux, uz = float(b.get("ux", 1.0)), float(b.get("uz", 0.0))
    vx, vz = -uz, ux
    length = max(6.0, float(b.get("length", 20.0)))
    width = max(4.0, float(b.get("width", 10.0)))

    nu = max(5, min(28, int(round(length / 3.5))))
    nv = max(4, min(14, int(round(width / 1.8))))
    grid: list[list[tuple[int, int, int] | None]] = []
    for iu in range(nu):
        fu = -0.42 + 0.84 * (iu / max(1, nu - 1))
        row: list[tuple[int, int, int] | None] = []
        for iv in range(nv):
            fv = -0.40 + 0.80 * (iv / max(1, nv - 1))
            px = cx + ux * (fu * length) + vx * (fv * width)
            pz = cz + uz * (fu * length) + vz * (fv * width)
            lat, lon = to_latlon(px, pz)
            row.append(sampler.sample_rgb(lat, lon))
        grid.append(row)
    return grid


def _grid_stats(grid: list[list[tuple[int, int, int] | None]]) -> dict[str, Any] | None:
    """Calcula color mediano, acento cromático, varianza de luminancia y gradiente transversal (asientos vs techo)."""
    pixels: list[tuple[float, float, float]] = []
    hsvs: list[tuple[float, float, float]] = []
    for row in grid:
        for px in row:
            if px is None:
                continue
            r, g, b = px[0] / 255.0, px[1] / 255.0, px[2] / 255.0
            pixels.append((r, g, b))
            hsvs.append(colorsys.rgb_to_hsv(r, g, b))
    if len(pixels) < 8:
        return None

    # Filtrar sombras profundas de árboles cercanos (<12% brillo) si hay suficientes píxeles iluminados
    lit = [p for p, (_, _, v) in zip(pixels, hsvs) if v >= 0.14]
    use_px = lit if len(lit) >= max(6, len(pixels) // 3) else pixels
    mr = statistics.median(p[0] for p in use_px)
    mg = statistics.median(p[1] for p in use_px)
    mb = statistics.median(p[2] for p in use_px)
    mh, ms, mv = colorsys.rgb_to_hsv(mr, mg, mb)

    lums = [0.299 * p[0] + 0.587 * p[1] + 0.114 * p[2] for p in use_px]
    lum_std = statistics.pstdev(lums) if len(lums) > 1 else 0.0

    # Contraste transversal (dirección profundidad v) vs longitudinal (u):
    # las gradas abiertas muestran filas paralelas con alto gradiente en v y bajo en u.
    dv_diffs: list[float] = []
    du_diffs: list[float] = []
    nu, nv = len(grid), len(grid[0]) if grid else 0
    for iu in range(nu):
        for iv in range(nv):
            p0 = grid[iu][iv]
            if p0 is None:
                continue
            l0 = (0.299 * p0[0] + 0.587 * p0[1] + 0.114 * p0[2]) / 255.0
            if iv + 1 < nv and grid[iu][iv + 1] is not None:
                p1 = grid[iu][iv + 1]
                l1 = (0.299 * p1[0] + 0.587 * p1[1] + 0.114 * p1[2]) / 255.0
                dv_diffs.append(abs(l1 - l0))
            if iu + 1 < nu and grid[iu + 1][iv] is not None:
                p2 = grid[iu + 1][iv]
                l2 = (0.299 * p2[0] + 0.587 * p2[1] + 0.114 * p2[2]) / 255.0
                du_diffs.append(abs(l2 - l0))

    dv_mean = statistics.mean(dv_diffs) if dv_diffs else 0.0
    du_mean = statistics.mean(du_diffs) if du_diffs else 0.0

    # Detectar color de acento saturado (asientos de color, lonas o franjas de patrocinio)
    sat_px = [p for p in use_px if colorsys.rgb_to_hsv(*p)[1] >= 0.22 and colorsys.rgb_to_hsv(*p)[2] >= 0.22]
    accent_rgb: list[float] | None = None
    if len(sat_px) >= max(4, len(use_px) // 8):
        ar = statistics.median(p[0] for p in sat_px)
        ag = statistics.median(p[1] for p in sat_px)
        ab = statistics.median(p[2] for p in sat_px)
        accent_rgb = _normalize_albedo(ar, ag, ab, min_v=0.32, max_v=0.86)

    return {
        "medianRgb": (mr, mg, mb),
        "medianHsv": (mh, ms, mv),
        "lumStd": round(lum_std, 4),
        "dvMean": round(dv_mean, 4),
        "duMean": round(du_mean, 4),
        "accentRgb": accent_rgb,
        "samples": len(pixels),
    }


def _derive_seat_palette(
    b: dict[str, Any],
    stats: dict[str, Any] | None,
    covered: bool,
    roof_col: list[float],
) -> list[list[float]]:
    """Deriva una paleta realista de 2 tonos para los asientos a partir de satélite + OSM."""
    if b.get("wallColor") and isinstance(b["wallColor"], list) and len(b["wallColor"]) == 3:
        c = [round(float(x), 3) for x in b["wallColor"]]
        return [c, [round(min(0.95, c[0] * 0.35 + 0.62), 3), round(min(0.95, c[1] * 0.35 + 0.62), 3), round(min(0.95, c[2] * 0.35 + 0.62), 3)]]

    if stats and stats.get("accentRgb"):
        ac = stats["accentRgb"]
        # Evitar confundir hierba/árboles o polvo marrón de tejados con asientos
        ah, asat, aval = colorsys.rgb_to_hsv(ac[0], ac[1], ac[2])
        is_foliage = (0.18 <= ah <= 0.44) and aval < 0.50
        is_dusty_brown = (0.04 <= ah <= 0.16) and asat < 0.55
        if not is_foliage and not is_dusty_brown:
            alt = _round_rgb((min(0.95, ac[0] * 0.25 + 0.72), min(0.95, ac[1] * 0.25 + 0.72), min(0.95, ac[2] * 0.25 + 0.72)))
            return [ac, alt]

    # Grada descubierta tubular: paleta limpia de gradas metálicas (azul/gris motorsport o hormigón claro)
    # Distinguir tribuna permanente en voladizo (cantilever) vs carpa tensada blanca (tent) vs abierta (open)
    if not covered:
        return [[0.22, 0.38, 0.62], [0.76, 0.78, 0.81]]

    # Grada cubierta permanente: azul motorsport + blanco en centrales/laterales y verde/blanco en zonas técnicas
    name_l = str(b.get("name", "")).lower()
    if any(k in name_l for k in ("centrale", "laterale", "main", "parabolica", "piscina")):
        return [[0.14, 0.34, 0.64], [0.90, 0.91, 0.93]]
    if any(k in name_l for k in ("alta velocit", "vedano")):
        return [[0.14, 0.48, 0.28], [0.90, 0.91, 0.93]]
    return [[0.20, 0.40, 0.66], [0.88, 0.89, 0.91]]


def _analyze_grandstand(b: dict[str, Any], stats: dict[str, Any] | None) -> dict[str, Any]:
    """Infere tipo de cubierta, colores y proporciones de una grada individual."""
    width = float(b.get("width", 12.0))
    length = float(b.get("length", 40.0))
    osm_covered = b.get("style") == "covered_grandstand"

    covered = osm_covered
    roof_col = b.get("roofColor") or [0.86, 0.87, 0.89]
    if stats:
        mr, mg, mb = stats["medianRgb"]
        _, ms, mv = stats["medianHsv"]
        # Si satélite muestra superficie muy uniforme y luminosa sobre grada media/profunda -> cubierta
        sat_uniform_roof = stats["lumStd"] < 0.095 and mv > 0.42 and width >= 9.5
        sat_terraced_open = stats["lumStd"] > 0.135 and stats["dvMean"] > stats["duMean"] * 1.25 and width < 14.0
        if not osm_covered and sat_uniform_roof and width >= 11.5:
            covered = True
        elif osm_covered and sat_terraced_open and width < 10.5:
            covered = False
        if not b.get("roofColor"):
            roof_col = _normalize_albedo(mr, mg, mb, min_v=0.58, max_v=0.92, clean_roof=True)

    # Gradas conocidas de estructura tubular descubierta (ej. chicanes / curvas técnicas sin marquesina)
    name_l = str(b.get("name", "")).lower()
    is_open_bleacher_zone = any(
        tok in name_l for tok in ("prima variante", "seconda variante", "roggia", "ascari", "laterale parabolica")
    )
    if is_open_bleacher_zone:
        covered = False
    # Distinguir tribuna permanente en voladizo (cantilever) vs carpa tensada blanca (tent) vs abierta (open)
    if not covered:
        roof_style = "open"
        model = "modular_open_grandstand"
        open_back = True
        tent_roof = False
    else:
        _, rs, rv = colorsys.rgb_to_hsv(roof_col[0], roof_col[1], roof_col[2])
        is_permanent_major = width >= 17.0 or length >= 110.0
        is_white_tent = (not is_permanent_major) and rv >= 0.72 and rs <= 0.16
        if is_white_tent:
            roof_style = "tent"
            model = "modular_tent_grandstand"
            open_back = True
            tent_roof = True
        else:
            roof_style = "cantilever"
            model = "standard_grandstand"
            # Trasera abierta sobre pilares metálicos finos (deja ver la arboleda del parque detrás como en iRacing)
            open_back = True
            tent_roof = False

    seat_colors = _derive_seat_palette(b, stats, covered, roof_col)
    concrete_col = [0.68, 0.70, 0.72] if not covered else [0.64, 0.66, 0.68]
    fascia_col = seat_colors[0] if covered else concrete_col
    # En tribunas cubiertas en voladizo (estilo Monza iRacing), cubierta oscura estilizada y pilares oscuros finos
    if roof_style == "cantilever":
        roof_col = [0.22, 0.24, 0.27]
        struct_col = [0.18, 0.20, 0.23]
    else:
        struct_col = [0.76, 0.78, 0.82] if roof_style == "tent" else [0.58, 0.60, 0.64]

    return {
        "covered": covered,
        "roofStyle": roof_style,
        "model": model,
        "withRoof": covered,
        "tentRoof": tent_roof,
        "openBack": open_back,
        "roofColor": roof_col,
        "fasciaColor": fascia_col,
        "seatColors": seat_colors,
        "concreteColor": concrete_col,
        "structureColor": struct_col,
        "satConfidence": "high" if (stats and stats["samples"] >= 20) else ("medium" if stats else "osm_only"),
    }


def _analyze_pit_building(
    b: dict[str, Any],
    stats: dict[str, Any] | None,
    podium_s: float | None = None,
) -> dict[str, Any]:
    """Infere plantas, altura, color real de cubierta/fachada y módulos de boxes del edificio principal."""
    length = float(b.get("length", 180.0))
    width = float(b.get("width", 18.0))
    height = float(b.get("height", 10.5))

    # Complejos F1 modernos (profundidad >= 20 m o altura OSM >= 12 m o longitud >= 200 m) -> 2 plantas VIP sobre boxes
    upper_floors = 2 if (width >= 20.0 or height >= 12.0 or length >= 200.0) else 1
    h_total = round(max(height, 14.2 if upper_floors >= 2 else 9.9), 2)
    n_bays = max(12, min(36, int(round(length / 8.5))))

    roof_col = b.get("roofColor") or [0.84, 0.86, 0.88]
    if stats and not b.get("roofColor"):
        mr, mg, mb = stats["medianRgb"]
        roof_col = _normalize_albedo(mr, mg, mb, min_v=0.65, max_v=0.92, clean_roof=True)

    clad_col = b.get("wallColor") or [0.74, 0.76, 0.79]
    if not b.get("wallColor") and stats:
        _, rs, rv = colorsys.rgb_to_hsv(roof_col[0], roof_col[1], roof_col[2])
        clad_col = [0.76, 0.78, 0.81] if (rv >= 0.62 and rs < 0.18) else [0.28, 0.30, 0.34]

    is_slanted = podium_s is not None or (upper_floors >= 2 and width >= 22.0)
    # Los núcleos verticales de ladrillo rojo son típicos de Spa; en complejos acristalados inclinados (Monza) no se añaden
    accent_cores = None
    if length >= 150.0 and not is_slanted:
        accent_col = (stats.get("accentRgb") if stats else None) or [0.78, 0.20, 0.18]
        accent_cores = {"everyBays": 8, "color": accent_col}

    return {
        "upperFloors": upper_floors,
        "hTotal": h_total,
        "nBays": n_bays,
        "roofColor": [0.88, 0.89, 0.91] if is_slanted else roof_col,
        "claddingColor": [0.86, 0.87, 0.89] if is_slanted else clad_col,
        "upperPillarColor": [0.90, 0.91, 0.93],
        "gableRoof": b.get("roofShape") == "gabled",
        "slantedFacade": is_slanted,
        "podiumOverhang": podium_s is not None,
        **({"podiumS": round(float(podium_s), 1)} if podium_s is not None else {}),
        **({"pitWallColor": [0.14, 0.56, 0.22]} if podium_s is not None else {}),
        **(
            {
                "timingTower": {
                    "s": round(float(b.get("s0", 0.0)) - 42.0, 1),
                    "side": -1,
                    "d": 20.5,
                    "height": 22.0,
                    "radius": 3.4,
                }
            }
            if podium_s is not None
            else {}
        ),
        "accentCores": accent_cores,
        "satConfidence": "high" if (stats and stats["samples"] >= 20) else ("medium" if stats else "osm_only"),
    }


def analyze_track_architecture(
    track_dir: str,
    osm_coords: list[list[float]] | list[tuple[float, float]],
    force: bool = False,
) -> dict[str, Any]:
    """Enriquece source/osm_buildings.json con perfiles arquitectónicos reales inferidos de satélite + OSM."""
    src_dir = os.path.join(track_dir, "source")
    bld_path = os.path.join(src_dir, "osm_buildings.json")
    cl_path = os.path.join(track_dir, "01_centerline.json")
    if not os.path.exists(bld_path) or not os.path.exists(cl_path):
        return {"analyzed": 0, "grandstands": 0, "pitBuildings": 0}

    buildings: list[dict[str, Any]] = json.load(open(bld_path, encoding="utf-8"))
    cl = json.load(open(cl_path, encoding="utf-8"))
    pts = cl["points"]

    sampler = SatelliteSampler(os.path.join(src_dir, "sat_tiles"), force=force)
    to_latlon = _build_inverse_geo(osm_coords, pts)

    summary_stands: list[dict[str, Any]] = []
    summary_pits: list[dict[str, Any]] = []

    # Detectar si OSM tiene un podio colgante explícito junto a los boxes (ej. Podio de Monza)
    podium_s: float | None = None
    for b in buildings:
        nm = str(b.get("name", "")).lower()
        if ("podio" in nm or "podium" in nm) and isinstance(b.get("s"), (int, float)):
            podium_s = float(b["s"])
            break

    for b in buildings:
        kind = b.get("kind")
        if kind not in ("grandstand", "pit_building"):
            continue
        grid = _sample_obb_grid(b, sampler, to_latlon)
        stats = _grid_stats(grid)
        if kind == "grandstand":
            arch = _analyze_grandstand(b, stats)
            b["satArch"] = arch
            summary_stands.append({"name": b.get("name", "Grandstand"), "length": b.get("length"), "width": b.get("width"), **arch})
        elif kind == "pit_building":
            arch = _analyze_pit_building(b, stats, podium_s=podium_s)
            b["satArch"] = arch
            summary_pits.append({"name": b.get("name", "Pit Building"), "length": b.get("length"), "width": b.get("width"), **arch})

    with open(bld_path, "w", encoding="utf-8") as f:
        json.dump(buildings, f, ensure_ascii=False, indent=2)

    report = {
        "source": "OSM + Esri World Imagery",
        "grandstandsCount": len(summary_stands),
        "pitBuildingsCount": len(summary_pits),
        "pitBuildings": summary_pits,
        "grandstands": summary_stands,
    }
    out_path = os.path.join(src_dir, "sat_architecture.json")
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=2)

    return {
        "analyzed": len(summary_stands) + len(summary_pits),
        "grandstands": len(summary_stands),
        "pitBuildings": len(summary_pits),
        "reportPath": out_path,
    }


def main() -> int:
    if len(sys.argv) < 2:
        print("Uso: python3 sat_building_analyzer.py <trackDir> [--force]")
        return 1
    track_dir = os.path.abspath(sys.argv[1])
    force = "--force" in sys.argv[2:]
    cl_osm = os.path.join(track_dir, "source", "centerline_osm.json")
    if not os.path.exists(cl_osm):
        print(f"[sat_building_analyzer] Falta {cl_osm}")
        return 1
    coords = json.load(open(cl_osm, encoding="utf-8")).get("coordinates") or []
    res = analyze_track_architecture(track_dir, coords, force=force)
    print(
        f"[SatArch] {os.path.basename(track_dir)}: "
        f"{res['grandstands']} gradas + {res['pitBuildings']} boxes analizados -> {res.get('reportPath', '')}",
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
