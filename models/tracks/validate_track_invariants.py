#!/usr/bin/env python3
"""
models/tracks/validate_track_invariants.py

Responsabilidad Única (SRP):
- Verificar 4 invariantes geométricas globales sobre cualquier circuito compilado:
  1. Ningún talud (embankment) puede invadir otro tramo cercano de la pista (< 20 m).
  2. Ninguna barrera (barL/barR) puede plegarse hacia atrás respecto a la tangente de la pista.
  3. Si existe pit lane, su entrada debe ser navegable (fuera de giros R < 22 m, boca >= 45 m
     antes del muro divisorio y canal libre >= 6.0 m junto a wallStartS).
  4. Ninguna escapatoria/muro automático de horquilla puede solaparse con la entrada del pit lane.
"""

from __future__ import annotations

import math
from typing import Any


def _circ_span(a: float, b: float, length: float) -> float:
    return ((b - a) % length + length) % length


def _local_radius(points: list[list[float]], idx: int, ds: float) -> float:
    n = len(points)
    a, b, c = points[(idx - 2) % n], points[idx], points[(idx + 2) % n]
    v1x, v1z = b[0] - a[0], b[2] - a[2]
    v2x, v2z = c[0] - b[0], c[2] - b[2]
    l1 = math.hypot(v1x, v1z) or 1.0
    l2 = math.hypot(v2x, v2z) or 1.0
    sin_a = abs(v1x * v2z - v1z * v2x) / (l1 * l2)
    return 9999.0 if sin_a < 1e-4 else (2.0 * ds) / sin_a


def _check_embankment_track_overlaps(
    trk: dict[str, Any], errors: list[str]
) -> None:
    points = trk.get("points") or []
    n = len(points)
    ds = float(trk.get("ds") or 4.0)
    if n < 30:
        return
    for emb in trk.get("embankments") or []:
        name = emb.get("name", "talud")
        s0, s1 = float(emb.get("s0", 0)), float(emb.get("s1", 0))
        side = -1 if float(emb.get("side", -1)) < 0 else 1
        d_probes = (float(emb.get("dStart", 15)), float(emb.get("dPeak", 34)), float(emb.get("dEnd", 68)))
        i0, i1 = int(s0 // ds), int(s1 // ds)
        worst: tuple[float, float, float] | None = None
        for i in range(i0, i1 + 1, 2):
            idx = i % n
            p0, p1 = points[idx], points[(idx + 1) % n]
            tx, tz = p1[0] - p0[0], p1[2] - p0[2]
            tl = math.hypot(tx, tz) or 1.0
            nx, nz = (-tz / tl) * side, (tx / tl) * side
            for d in d_probes:
                ex, ez = p0[0] + nx * d, p0[2] + nz * d
                for j in range(0, n, 2):
                    if min(abs(j - idx), n - abs(j - idx)) < 25:
                        continue
                    dist = math.hypot(points[j][0] - ex, points[j][2] - ez)
                    if dist < 20.0 and (worst is None or dist < worst[0]):
                        worst = (dist, idx * ds, j * ds)
        if worst is not None:
            errors.append(
                f"Talud '{name}' invade otro tramo de pista (dist={worst[0]:.1f} m entre s={worst[1]:.0f} y s={worst[2]:.0f})."
            )


def _check_barrier_foldbacks(trk: dict[str, Any], errors: list[str]) -> None:
    points = trk.get("points") or []
    n = len(points)
    ds = float(trk.get("ds") or 4.0)
    if n < 10:
        return
    length = n * ds
    pit = trk.get("pit") if isinstance(trk.get("pit"), dict) else None
    pit_side = -1 if (pit and float(pit.get("side", 1)) < 0) else 1
    has_pit = bool(pit and isinstance(pit.get("entryS"), (int, float)) and isinstance(pit.get("exitS"), (int, float)))
    pit_span = _circ_span(float(pit["entryS"]), float(pit["exitS"]), length) if has_pit else 0.0

    for label, key, style_key, side in (("barL", "barL", "barrierStyleL", -1), ("barR", "barR", "barrierStyleR", 1)):
        bar = trk.get(key) or []
        styles = trk.get(style_key) or []
        if len(bar) != n:
            continue
        bpts: list[tuple[float, float]] = []
        tangents: list[tuple[float, float]] = []
        for i in range(n):
            p0, p1 = points[i], points[(i + 1) % n]
            tx, tz = p1[0] - p0[0], p1[2] - p0[2]
            tl = math.hypot(tx, tz) or 1.0
            tx, tz = tx / tl, tz / tl
            nx, nz = -tz * side, tx * side
            bpts.append((p0[0] + nx * float(bar[i]), p0[2] + nz * float(bar[i])))
            tangents.append((tx, tz))
        fold_s: list[float] = []
        for i in range(n):
            if i < len(styles) and styles[i] == "none":
                continue
            if has_pit and side == pit_side and _circ_span(float(pit["entryS"]), i * ds, length) <= pit_span:
                continue
            bx = bpts[(i + 1) % n][0] - bpts[i][0]
            bz = bpts[(i + 1) % n][1] - bpts[i][1]
            if bx * tangents[i][0] + bz * tangents[i][1] < -0.5:
                fold_s.append(round(i * ds, 1))
        if fold_s:
            errors.append(
                f"Barrera {label} presenta {len(fold_s)} pliegue(s) invertidos (primeros s={fold_s[:5]})."
            )


def _check_pit_navigability(trk: dict[str, Any], errors: list[str], warnings: list[str]) -> None:
    pit = trk.get("pit")
    points = trk.get("points") or []
    n = len(points)
    ds = float(trk.get("ds") or 4.0)
    if not isinstance(pit, dict) or not isinstance(pit.get("entryS"), (int, float)) or n < 20:
        return
    length = n * ds
    entry_s = float(pit["entryS"])
    lane_s0 = float(pit.get("laneS0", entry_s + 60))
    wall_start_s = float(pit.get("wallStartS", pit.get("commitS", lane_s0)))
    wall_d = float(pit.get("wallD", 10.0))
    outer_d = float(pit.get("outerD", wall_d + 14.0))
    side = -1 if float(pit.get("side", 1)) < 0 else 1

    # 3a. entryS no debe caer dentro de una curva cerrada R < 22 m
    idx_e = int(round(entry_s / ds)) % n
    r_entry = _local_radius(points, idx_e, ds)
    if r_entry < 22.0:
        warnings.append(f"Pit entryS={entry_s:.0f} cae en curva cerrada (R={r_entry:.1f} m < 22 m).")

    # 3b. Boca abierta mínima antes del muro divisorio
    mouth = _circ_span(entry_s, wall_start_s, length)
    if mouth < 40.0 or mouth > length * 0.5:
        errors.append(f"Pit: boca de entrada insuficiente antes de wallStartS ({mouth:.1f} m < 40 m).")

    # 3c. Ancho libre en entryOuterProfile a la altura de wallStartS
    prof = pit.get("entryOuterProfile") or []
    if len(prof) >= 2:
        ws_off = _circ_span(entry_s, wall_start_s, length)
        outer_at_ws = outer_d
        for k in range(len(prof) - 1):
            o0 = _circ_span(entry_s, float(prof[k][0]), length)
            o1 = _circ_span(entry_s, float(prof[k + 1][0]), length)
            if o0 <= ws_off <= o1 and o1 > o0:
                t = (ws_off - o0) / (o1 - o0)
                outer_at_ws = float(prof[k][1]) + (float(prof[k + 1][1]) - float(prof[k][1])) * t
                break
        if outer_at_ws - wall_d < 6.0:
            errors.append(
                f"Pit: canal de entrada demasiado estrecho en wallStartS ({outer_at_ws - wall_d:.1f} m < 6.0 m)."
            )

    # 4. Evitar escapatorias gigantes de horquilla colisionando sobre la entrada de boxes
    bar = trk.get("barL" if side < 0 else "barR") or []
    if len(bar) == n:
        entry_span = _circ_span(entry_s, lane_s0, length)
        max_bar = 0.0
        for step_m in range(0, int(entry_span) + 1, 4):
            idx = int(round(((entry_s + step_m) % length) / ds)) % n
            max_bar = max(max_bar, float(bar[idx]))
        if max_bar > max(outer_d + 6.0, 34.0):
            errors.append(
                f"Pit: barrera de pista invade la entrada a boxes (barMax={max_bar:.1f} m > {max(outer_d + 6.0, 34.0):.1f} m)."
            )


def _check_escape_islands(
    trk: dict[str, Any], errors: list[str], warnings: list[str]
) -> None:
    """Valida geometría, ausencia de taludes invasores y apertura de barrera en escapeIslands."""
    islands = trk.get("escapeIslands") or []
    if not islands:
        return
    points = trk.get("points") or []
    n = len(points)
    ds = float(trk.get("ds", 4.0))
    embankments = trk.get("embankments") or []
    bstyle_l = trk.get("barrierStyleL") or []
    bstyle_r = trk.get("barrierStyleR") or []

    for isl in islands:
        if not isinstance(isl, dict):
            continue
        name = isl.get("name") or "escapeIsland"
        wps = isl.get("escapeWaypoints") or []
        if len(wps) < 3:
            errors.append(f"Escapatoria '{name}' tiene menos de 3 waypoints.")
            continue
        side = -1 if isl.get("side", -1) < 0 else 1
        s_en = float(isl.get("sEntry", 0.0))
        s_ex = float(isl.get("sExit", 0.0))

        # 1. Sin quiebros bruscos (> 70°) en los waypoints de la escapatoria
        for k in range(1, len(wps) - 1):
            v0x, v0z = wps[k][0] - wps[k - 1][0], wps[k][1] - wps[k - 1][1]
            v1x, v1z = wps[k + 1][0] - wps[k][0], wps[k + 1][1] - wps[k][1]
            l0, l1 = math.hypot(v0x, v0z), math.hypot(v1x, v1z)
            if l0 > 1e-3 and l1 > 1e-3:
                cos_a = max(-1.0, min(1.0, (v0x * v1x + v0z * v1z) / (l0 * l1)))
                deg = math.degrees(math.acos(cos_a))
                if deg > 70.0:
                    warnings.append(f"Escapatoria '{name}' tiene un quiebro brusco de {deg:.1f}° en wp{k}.")

        # 2. Ningún talud en el mismo lado puede invadir [sEntry, sExit]
        for emb in embankments:
            if not isinstance(emb, dict):
                continue
            if (-1 if emb.get("side", -1) < 0 else 1) != side:
                continue
            e0 = float(emb.get("s0", 0.0))
            e1 = float(emb.get("s1", 0.0))
            if min(e1, s_ex) - max(e0, s_en) > 4.0:
                errors.append(
                    f"Talud '{emb.get('name', 'talud')}' ({e0:.0f}..{e1:.0f}) invade la escapatoria '{name}' ({s_en:.0f}..{s_ex:.0f})."
                )

        # 3. Barrera abierta ('none') en el tramo central de la escapatoria
        b_arr = bstyle_l if side < 0 else bstyle_r
        if len(b_arr) == n and s_ex > s_en + 30.0:
            i_mid = int(round(((s_en + s_ex) * 0.5) / ds)) % n
            if b_arr[i_mid] != "none":
                warnings.append(f"Escapatoria '{name}' no tiene barrierStyle='none' en su centro (s={(s_en + s_ex) * 0.5:.0f}).")


def validate_global_invariants(trk: dict[str, Any]) -> tuple[list[str], list[str]]:
    """Ejecuta las invariantes globales sobre un circuito compilado."""
    errors: list[str] = []
    warnings: list[str] = []
    _check_embankment_track_overlaps(trk, errors)
    _check_barrier_foldbacks(trk, errors)
    _check_pit_navigability(trk, errors, warnings)
    _check_escape_islands(trk, errors, warnings)
    return errors, warnings
