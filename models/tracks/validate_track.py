#!/usr/bin/env python3
"""
Validador geométrico 2D para circuitos procedurales de Carreras WebGPU.

Responsabilidad Única (SRP):
- Verificar integridad de arrays, trazado, barreras, grava, taludes, gradas,
  vegetación y props según models/tracks/TRACK_RULES.md.
- Generar un mapa cenital 2D (track_check.png) en Python puro (solo stdlib)
  destacando zona roja interior a muros, calzada, vegetación, taludes, gradas,
  edificios y conflictos.

Uso:
    python3 models/tracks/validate_track.py models/tracks/<circuito>.json
    python3 models/tracks/validate_track.py models/tracks/<circuito>.json --out track_check.png
    python3 models/tracks/validate_track.py models/tracks/<circuito>.json --strict --json
"""

from __future__ import annotations

import argparse
import json
import math
import os
import struct
import sys
import zlib
from typing import Any

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from validate_track_invariants import validate_global_invariants
from validate_continuity import validate_road_continuity
from validate_crops import generate_diagnostic_crops

PER_SAMPLE_KEYS = (
    "roadL", "roadR", "barL", "barR", "offL", "offR", "gravL", "gravR",
    "bank", "runoffStyleL", "runoffStyleR", "barrierStyleL", "barrierStyleR",
    "foliageDensityL", "foliageDensityR", "shrubDensityL", "shrubDensityR", "foliageTypeL", "foliageTypeR", "kerbL", "kerbR",
)


def _wrap_dist(a: float, b: float, length: float) -> float:
    """Distancia modular positiva de a hasta b en un circuito cerrado."""
    return ((b - a) % length + length) % length


def _in_span(s: float, s0: float, s1: float, length: float) -> bool:
    """Comprueba si s pertenece al arco [s0, s1] soportando cruce por meta."""
    if length <= 0:
        return s0 <= s <= s1
    return _wrap_dist(s0, s, length) <= _wrap_dist(s0, s1, length)


def _in_pit_span(s: float, side: int, pit: dict[str, Any] | None, length: float) -> bool:
    """Comprueba si la abscisa s en el lado indicado pertenece al carril de boxes."""
    if not pit or length <= 0:
        return False
    pit_side = -1 if pit.get("side", 1) < 0 else 1
    if side != pit_side:
        return False
    entry_s = pit.get("entrySplitS") if pit.get("entrySplitS") is not None else pit.get("entryS")
    exit_s = pit.get("exitS")
    if entry_s is None or exit_s is None:
        return False
    return _wrap_dist(entry_s - 8.0, s, length) <= _wrap_dist(entry_s - 8.0, exit_s, length) + 12.0


def _pt_xyz(p: list[float]) -> tuple[float, float, float]:
    """Extrae (x, y, z) de un punto 2D o 3D del trazado."""
    if len(p) >= 3:
        return float(p[0]), float(p[1]), float(p[2])
    return float(p[0]), 0.0, float(p[1])


def _track_pose(points: list[list[float]], ds: float, s: float, d: float) -> tuple[float, float, float, float, float]:
    """Devuelve (x, z, tx, tz, y) para una abscisa s y desplazamiento lateral d."""
    n = len(points)
    f = ((s / ds) % n + n) % n
    i0 = int(math.floor(f)) % n
    i1 = (i0 + 1) % n
    t = f - math.floor(f)
    x0, y0, z0 = _pt_xyz(points[i0])
    x1, y1, z1 = _pt_xyz(points[i1])
    x, y, z = x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, z0 + (z1 - z0) * t
    px0, _, pz0 = _pt_xyz(points[(i0 - 1) % n])
    px1, _, pz1 = _pt_xyz(points[(i0 + 1) % n])
    dx, dz = px1 - px0, pz1 - pz0
    norm = math.hypot(dx, dz) or 1.0
    tx, tz = dx / norm, dz / norm
    return x - tz * d, z + tx * d, tx, tz, y


def _prop_footprint(prop: dict[str, Any]) -> tuple[float, float]:
    """Estima (half_length_s, half_depth_d) en metros para un prop de paddock."""
    model = prop.get("model", "")
    if model == "endurance_pit_building":
        return int(prop.get("bayCount", 10)) * 7.0, 5.5
    if model == "ardennes_chalet":
        return 6.5, 4.5
    if model == "fia_control_tower":
        return 4.8, 4.8
    if model == "team_truck":
        return 7.5, 1.4
    if model == "paddock_tent":
        return 6.8, 4.5
    return 4.0, 3.0


def _iter_stands(trk: dict[str, Any]) -> list[dict[str, Any]]:
    """Normaliza 'stands' (lista) y 'stand' (objeto singular, relativo a startS) en una sola lista."""
    result: list[dict[str, Any]] = []
    if isinstance(trk.get("stands"), list):
        result.extend(s for s in trk["stands"] if isinstance(s, dict))
    if isinstance(trk.get("stand"), dict) and trk["stand"]:
        st = dict(trk["stand"])
        if not st.get("absoluteS") and "s0" in st and "s1" in st:
            base_s = float(trk.get("startS") or 0.0)
            st["s0"] = float(st["s0"]) + base_s
            st["s1"] = float(st["s1"]) + base_s
        result.append(st)
    return result


def validate_track(trk: dict[str, Any]) -> tuple[list[str], list[str], set[int]]:
    """Valida invariantes geométricas y devuelve (errores, avisos, índices_props_con_conflicto)."""
    errors: list[str] = []
    warnings: list[str] = []
    bad_prop_idx: set[int] = set()

    points = trk.get("points") or []
    n = len(points)
    ds = float(trk.get("ds") or 4.0)
    if n < 10:
        return ["El circuito tiene menos de 10 puntos."], warnings, bad_prop_idx
    if not math.isfinite(ds) or ds <= 0:
        return [f"Valor ds inválido: {ds}"], warnings, bad_prop_idx

    # 1. Integridad de arrays y cierre de la vuelta
    for key in PER_SAMPLE_KEYS:
        arr = trk.get(key)
        if arr is not None and len(arr) != n:
            errors.append(f"Array '{key}' tiene longitud {len(arr)} != points ({n}).")

    nan_pts = sum(1 for p in points if not all(math.isfinite(v) for v in p))
    if nan_pts:
        errors.append(f"{nan_pts} puntos del trazado contienen NaN/Inf.")

    sx0, sy0, sz0 = _pt_xyz(points[0])
    sxn, syn, szn = _pt_xyz(points[-1])
    close_gap = math.sqrt((sxn - sx0) ** 2 + (syn - sy0) ** 2 + (szn - sz0) ** 2)
    if close_gap > max(ds * 3.0, 12.0):
        warnings.append(f"Salto de cierre entre último y primer punto: {close_gap:.2f} m (ds={ds:.2f}).")

    length = n * ds
    hw = float(trk.get("hw") or 6.0)
    road_l = trk.get("roadL") or [hw] * n
    road_r = trk.get("roadR") or [hw] * n
    bar_l = trk.get("barL") or [hw + 4.0] * n
    bar_r = trk.get("barR") or [hw + 4.0] * n
    grav_l = trk.get("gravL") or [0.0] * n
    grav_r = trk.get("gravR") or [0.0] * n
    style_l = trk.get("runoffStyleL") or ["grass"] * n
    style_r = trk.get("runoffStyleR") or ["grass"] * n
    bstyle_l = trk.get("barrierStyleL") or ["armco"] * n
    bstyle_r = trk.get("barrierStyleR") or ["armco"] * n
    fol_l = trk.get("foliageDensityL") or [0.0] * n
    fol_r = trk.get("foliageDensityR") or [0.0] * n
    pit = trk.get("pit")

    # 2. Invariantes por muestra (muros, grava, vegetación, pendientes y saltos)
    bad_bar_l = bad_bar_r = bad_grav = bad_none_bar = 0
    fol_no_bar = fol_tight = steep_segs = bar_spikes = 0
    for i in range(n):
        s = i * ds
        j = (i + 1) % n
        if bar_l[i] < road_l[i] + 0.5:
            bad_bar_l += 1
        if bar_r[i] < road_r[i] + 0.5:
            bad_bar_r += 1
        if grav_l[i] > 0 and (grav_l[i] < road_l[i] - 0.1 or bar_l[i] < grav_l[i] + 0.4):
            bad_grav += 1
        if grav_r[i] > 0 and (grav_r[i] < road_r[i] - 0.1 or bar_r[i] < grav_r[i] + 0.4):
            bad_grav += 1
        if bstyle_l[i] == "none" and style_l[i] != "asphalt_bypass" and not _in_pit_span(s, -1, pit, length):
            bad_none_bar += 1
        if bstyle_r[i] == "none" and style_r[i] != "asphalt_bypass" and not _in_pit_span(s, 1, pit, length):
            bad_none_bar += 1
        if (bstyle_l[i] == "none" and fol_l[i] > 0.1) or (bstyle_r[i] == "none" and fol_r[i] > 0.1):
            fol_no_bar += 1
        if (fol_l[i] > 0.5 and bar_l[i] < road_l[i] + 1.5) or (fol_r[i] > 0.5 and bar_r[i] < road_r[i] + 1.5):
            fol_tight += 1
        _, yi, _ = _pt_xyz(points[i])
        _, yj, _ = _pt_xyz(points[j])
        if abs(yj - yi) / ds > 0.25:
            steep_segs += 1
        if abs(bar_l[j] - bar_l[i]) > 18.0 or abs(bar_r[j] - bar_r[i]) > 18.0:
            bar_spikes += 1

    if bad_bar_l:
        errors.append(f"barL < roadL + 0.5 en {bad_bar_l} muestras.")
    if bad_bar_r:
        errors.append(f"barR < roadR + 0.5 en {bad_bar_r} muestras.")
    if bad_grav:
        errors.append(f"gravL/R fuera de [road, bar - 0.4] en {bad_grav} muestras.")
    if bad_none_bar:
        errors.append(f"barrierStyle == 'none' no justificado en {bad_none_bar} muestras.")
    if fol_no_bar:
        warnings.append(f"Vegetación (>0.1) en {fol_no_bar} muestras con barrierStyle == 'none'.")
    if fol_tight:
        warnings.append(f"Vegetación densa (>0.5) en {fol_tight} muestras con muro muy pegado a pista (<1.5 m).")
    if steep_segs:
        warnings.append(f"Pendiente longitudinal >25% en {steep_segs} segmentos (posible escalón o cuesta irreal).")
    if bar_spikes:
        warnings.append(f"Saltos bruscos en barL/barR (>18 m entre muestras) en {bar_spikes} tramos.")

    # 3. Taludes (embankments) vs muros
    embankments = [e for e in (trk.get("embankments") or []) if isinstance(e, dict)]
    for emb in embankments:
        name = emb.get("name", "talud")
        bar_margin = float(emb.get("barMargin", 1.2))
        if bar_margin < 0.5:
            errors.append(f"Talud '{name}' tiene barMargin={bar_margin:.2f} < 0.5 m.")
        s0, s1 = emb.get("s0"), emb.get("s1")
        d_start = emb.get("dStart")
        if s0 is not None and s1 is not None and d_start is not None:
            side = -1 if emb.get("side", -1) < 0 else 1
            span = _wrap_dist(float(s0), float(s1), length)
            step = max(ds, 8.0)
            steps = int(span // step) + 1
            min_bar_diff = min(
                abs(float(d_start)) - (
                    bar_l[int(round((float(s0) + k * step) / ds)) % n]
                    if side < 0 else bar_r[int(round((float(s0) + k * step) / ds)) % n]
                )
                for k in range(steps)
            )
            if min_bar_diff < -0.5:
                warnings.append(
                    f"Talud '{name}' arranca dentro del muro (dStart={float(d_start):.1f}, min margen={min_bar_diff:.1f} m)."
                )

    # 4. paddockProps vs barreras, otros props y taludes
    props = trk.get("paddockProps") or []
    placed: list[tuple[str, int, float, float, float, float]] = []
    for p_idx, prop in enumerate(props):
        if not isinstance(prop, dict) or "s" not in prop:
            continue
        name = prop.get("name") or prop.get("model") or "prop"
        s = float(prop["s"])
        side = -1 if prop.get("side", 1) < 0 else 1
        d = abs(float(prop.get("d", 40.0)))
        half_l, half_d = _prop_footprint(prop)
        idx = int(round(s / ds)) % n
        bar_d = bar_l[idx] if side < 0 else bar_r[idx]
        if d - half_d < bar_d:
            errors.append(
                f"Prop '{name}' (s={s:.0f}, d={d:.1f}) invade la barrera ({bar_d:.1f} m, borde={d - half_d:.1f} m)."
            )
            bad_prop_idx.add(p_idx)
        elif d - half_d < bar_d + 1.5 and not _in_pit_span(s, side, pit, length):
            warnings.append(
                f"Prop '{name}' (s={s:.0f}, d={d:.1f}) muy pegado a la barrera (margen={d - half_d - bar_d:.1f} m)."
            )
        s0_p, s1_p = s - half_l, s + half_l
        d0_p, d1_p = d - half_d, d + half_d
        for o_name, o_side, os0, os1, od0, od1 in placed:
            if o_side == side and min(s1_p, os1) - max(s0_p, os0) > 0.5 and min(d1_p, od1) - max(d0_p, od0) > 0.5:
                warnings.append(f"Solapamiento entre '{name}' y '{o_name}'.")
                bad_prop_idx.add(p_idx)
        if not prop.get("onEmbankment"):
            for emb in embankments:
                emb_side = -1 if emb.get("side", -1) < 0 else 1
                if emb_side != side:
                    continue
                if _in_span(s, float(emb.get("s0", 0.0)), float(emb.get("s1", 0.0)), length):
                    d_s, d_e = float(emb.get("dStart", 0.0)), float(emb.get("dEnd", 0.0))
                    if d1_p >= d_s and d0_p <= d_e:
                        warnings.append(
                            f"Prop '{name}' (s={s:.0f}, d={d:.1f}) solapa el talud '{emb.get('name', 'talud')}'."
                        )
                        bad_prop_idx.add(p_idx)
        placed.append((name, side, s0_p, s1_p, d0_p, d1_p))

    # 5. Gradas (stands / stand)
    for st in _iter_stands(trk):
        name = st.get("name", "grada")
        s0, s1, d0, d1 = st.get("s0"), st.get("s1"), st.get("d0"), st.get("d1")
        if s0 is None or s1 is None or d0 is None or d1 is None:
            errors.append(f"Grada '{name}' sin dimensiones explícitas (s0, s1, d0, d1).")
            continue
        side = -1 if st.get("side", -1) < 0 else 1
        d0_f = abs(float(d0))
        span = _wrap_dist(float(s0), float(s1), length)
        step_s = max(ds, 4.0)
        steps = int(span // step_s) + 1
        max_bar = max(
            bar_l[int(round((float(s0) + k * step_s) / ds)) % n]
            if side < 0 else bar_r[int(round((float(s0) + k * step_s) / ds)) % n]
            for k in range(steps)
        )
        if d0_f < max_bar - 0.2 and not _in_pit_span(float(s0), side, pit, length):
            errors.append(f"Grada '{name}' (s={s0}..{s1}, d0={d0_f:.1f}) invade la barrera (barMax={max_bar:.1f} m).")

    inv_errors, inv_warnings = validate_global_invariants(trk)
    cont_errors, cont_warnings = validate_road_continuity(trk)
    errors.extend(inv_errors + cont_errors)
    warnings.extend(inv_warnings + cont_warnings)
    return errors, warnings, bad_prop_idx


class _Canvas:
    """Lienzo RGB mínimo en memoria con exportación PNG estándar (solo stdlib)."""

    def __init__(self, width: int, height: int, bg: tuple[int, int, int] = (18, 22, 26)) -> None:
        self.w, self.h = width, height
        self.buf = bytearray(bg) * (width * height)

    def px(self, x: int, y: int, col: tuple[int, int, int]) -> None:
        if 0 <= x < self.w and 0 <= y < self.h:
            o = (y * self.w + x) * 3
            self.buf[o], self.buf[o + 1], self.buf[o + 2] = col

    def disc(self, cx: int, cy: int, r: int, col: tuple[int, int, int]) -> None:
        r2 = r * r
        for dy in range(-r, r + 1):
            yy = cy + dy
            if 0 <= yy < self.h:
                dx_max = int(math.isqrt(r2 - dy * dy))
                for xx in range(max(0, cx - dx_max), min(self.w - 1, cx + dx_max) + 1):
                    o = (yy * self.w + xx) * 3
                    self.buf[o], self.buf[o + 1], self.buf[o + 2] = col

    def line(self, x0: int, y0: int, x1: int, y1: int, col: tuple[int, int, int], radius: int = 0) -> None:
        dx, dy = abs(x1 - x0), abs(y1 - y0)
        sx, sy = (1 if x0 < x1 else -1), (1 if y0 < y1 else -1)
        err, x, y = dx - dy, x0, y0
        while True:
            self.disc(x, y, radius, col) if radius > 0 else self.px(x, y, col)
            if x == x1 and y == y1:
                break
            e2 = 2 * err
            if e2 > -dy:
                err -= dy
                x += sx
            if e2 < dx:
                err += dx
                y += sy

    def save_png(self, path: str) -> None:
        raw = bytearray()
        stride = self.w * 3
        for y in range(self.h):
            raw.append(0)
            raw.extend(self.buf[y * stride : (y + 1) * stride])

        def chunk(tag: bytes, data: bytes) -> bytes:
            crc = zlib.crc32(tag + data) & 0xFFFFFFFF
            return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", crc)

        ihdr = struct.pack(">IIBBBBB", self.w, self.h, 8, 2, 0, 0, 0)
        with open(path, "wb") as f:
            f.write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(bytes(raw), 6)) + chunk(b"IEND", b""))


def render_track_map(
    trk: dict[str, Any], out_path: str, bad_prop_idx: set[int], size: int = 1400, flip_z: bool = False
) -> None:
    """Genera un mapa 2D cenital con muros, calzada, vegetación, taludes, gradas y props."""
    points = trk.get("points") or []
    n = len(points)
    ds = float(trk.get("ds") or 4.0)
    hw = float(trk.get("hw") or 6.0)
    length = n * ds
    road_l, road_r = trk.get("roadL") or [hw] * n, trk.get("roadR") or [hw] * n
    bar_l, bar_r = trk.get("barL") or [hw + 4.0] * n, trk.get("barR") or [hw + 4.0] * n
    fol_l, fol_r = trk.get("foliageDensityL") or [0.0] * n, trk.get("foliageDensityR") or [0.0] * n

    xs = [_pt_xyz(p)[0] for p in points]
    zs = [_pt_xyz(p)[2] for p in points]
    pad = 95.0
    min_x, max_x = min(xs) - pad, max(xs) + pad
    min_z, max_z = min(zs) - pad, max(zs) + pad
    scale = (size - 40) / max(max_x - min_x, max_z - min_z, 1.0)
    off_x = (size - (max_x - min_x) * scale) * 0.5
    off_y = (size - (max_z - min_z) * scale) * 0.5

    def to_px(wx: float, wz: float) -> tuple[int, int]:
        py = int(off_y + ((max_z - wz) if flip_z else (wz - min_z)) * scale)
        return int(off_x + (wx - min_x) * scale), py

    canvas = _Canvas(size, size)

    for i in range(n):
        j = (i + 1) % n
        lx0, lz0, *_ = _track_pose(points, ds, i * ds, -bar_l[i])
        rx0, rz0, *_ = _track_pose(points, ds, i * ds, bar_r[i])
        canvas.line(*to_px(lx0, lz0), *to_px(rx0, rz0), (115, 34, 34), radius=1)
        lx1, lz1, *_ = _track_pose(points, ds, j * ds, -bar_l[j])
        rx1, rz1, *_ = _track_pose(points, ds, j * ds, bar_r[j])
        canvas.line(*to_px(lx0, lz0), *to_px(lx1, lz1), (235, 190, 40))
        canvas.line(*to_px(rx0, rz0), *to_px(rx1, rz1), (235, 190, 40))
        if i % 3 == 0:
            if fol_l[i] > 0.3:
                fx, fz, *_ = _track_pose(points, ds, i * ds, -(bar_l[i] + 5.0))
                canvas.disc(*to_px(fx, fz), 2, (42, 130, 58))
            if fol_r[i] > 0.3:
                fx, fz, *_ = _track_pose(points, ds, i * ds, bar_r[i] + 5.0)
                canvas.disc(*to_px(fx, fz), 2, (42, 130, 58))

    for i in range(n):
        j = (i + 1) % n
        ax, az, *_ = _track_pose(points, ds, i * ds, -road_l[i])
        bx, bz, *_ = _track_pose(points, ds, i * ds, road_r[i])
        canvas.line(*to_px(ax, az), *to_px(bx, bz), (82, 86, 92), radius=1)
        cx0, cz0, *_ = _track_pose(points, ds, i * ds, 0.0)
        cx1, cz1, *_ = _track_pose(points, ds, j * ds, 0.0)
        canvas.line(*to_px(cx0, cz0), *to_px(cx1, cz1), (210, 214, 220))

    for emb in trk.get("embankments") or []:
        if not isinstance(emb, dict):
            continue
        side = -1 if emb.get("side", -1) < 0 else 1
        d_peak = float(emb.get("dPeak", 28.0))
        s0, s1 = float(emb.get("s0", 0.0)), float(emb.get("s1", 0.0))
        for k in range(int(_wrap_dist(s0, s1, length) // 12.0) + 1):
            ex, ez, *_ = _track_pose(points, ds, s0 + k * 12.0, side * d_peak)
            canvas.disc(*to_px(ex, ez), 4, (56, 168, 72))

    for st in _iter_stands(trk):
        if "s0" not in st or "s1" not in st or "d0" not in st:
            continue
        side = -1 if st.get("side", -1) < 0 else 1
        d0_f = abs(float(st["d0"]))
        d_mid = (d0_f + abs(float(st.get("d1", d0_f + 12.0)))) * 0.5
        s0, s1 = float(st["s0"]), float(st["s1"])
        prev_pt = None
        for k in range(int(_wrap_dist(s0, s1, length) // 6.0) + 1):
            pt = to_px(*_track_pose(points, ds, s0 + k * 6.0, side * d_mid)[:2])
            if prev_pt is not None:
                canvas.line(prev_pt[0], prev_pt[1], pt[0], pt[1], (48, 200, 235), radius=2)
            prev_pt = pt

    for p_idx, prop in enumerate(trk.get("paddockProps") or []):
        if not isinstance(prop, dict) or "s" not in prop:
            continue
        side = -1 if prop.get("side", 1) < 0 else 1
        pt = to_px(*_track_pose(points, ds, float(prop["s"]), side * abs(float(prop.get("d", 40.0))))[:2])
        if p_idx in bad_prop_idx:
            canvas.disc(*pt, 8, (255, 45, 45))
        canvas.disc(*pt, 4, (235, 72, 220))

    for isl in trk.get("escapeIslands") or []:
        wps = isl.get("escapeWaypoints") if isinstance(isl, dict) else None
        if wps and len(wps) >= 2:
            for k in range(len(wps) - 1):
                canvas.line(*to_px(float(wps[k][0]), float(wps[k][1])), *to_px(float(wps[k + 1][0]), float(wps[k + 1][1])), (255, 165, 40), radius=2)
    for b in trk.get("osmBuildings") or []:
        fp = b.get("footprint") if isinstance(b, dict) else None
        if fp and len(fp) >= 3:
            for k in range(len(fp)):
                a, c = fp[k], fp[(k + 1) % len(fp)]
                canvas.line(*to_px(float(a[0]), float(a[1])), *to_px(float(c[0]), float(c[1])), (120, 175, 245), radius=1)

    canvas.save_png(out_path)


def main() -> int:
    """Punto de entrada CLI del validador geométrico de circuitos."""
    parser = argparse.ArgumentParser(description="Validador geométrico 2D de circuitos Carreras.")
    parser.add_argument("track_json", help="Ruta al archivo JSON del circuito")
    parser.add_argument("--out", default=None, help="Ruta de salida para el mapa 2D PNG")
    parser.add_argument("--crops", default=None, help="Carpeta para recortes ampliados (pit_entry, pit_exit, start_finish)")
    parser.add_argument("--strict", action="store_true", help="Devolver código de salida 1 también ante avisos")
    parser.add_argument("--json", action="store_true", help="Imprimir el informe en formato JSON")
    parser.add_argument("--flip-z", action="store_true", help="Invertir el eje Z vertical en el mapa PNG")
    args = parser.parse_args()

    with open(args.track_json, "r", encoding="utf-8") as f:
        trk = json.load(f)

    errors, warnings, bad_prop_idx = validate_track(trk)
    out_png = args.out or os.path.join(os.path.dirname(os.path.abspath(args.track_json)), "track_check.png")
    render_track_map(trk, out_png, bad_prop_idx, flip_z=args.flip_z)
    crop_files = generate_diagnostic_crops(trk, args.crops, _Canvas, _track_pose, flip_z=args.flip_z) if args.crops else []

    if args.json:
        print(json.dumps({"track": trk.get("name"), "map": out_png, "crops": crop_files, "errors": errors, "warnings": warnings}, ensure_ascii=False, indent=2))
    else:
        print(f"=== Validación Geométrica 2D: {trk.get('name') or os.path.basename(args.track_json)} ===")
        print(f"Mapa cenital generado: {out_png}")
        if crop_files:
            print(f"Recortes ampliados: {', '.join(crop_files)}")
        if warnings:
            print(f"\nAvisos ({len(warnings)}):\n" + "\n".join(f"  [AVISO] {w}" for w in warnings))
        if errors:
            print(f"\nErrores ({len(errors)}):\n" + "\n".join(f"  [ERROR] {e}" for e in errors))
        if not errors and not warnings:
            print("\nOK: 0 errores y 0 avisos geométricos detectados.")
    return 1 if (errors or (args.strict and warnings)) else 0
if __name__ == "__main__":
    sys.exit(main())