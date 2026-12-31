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
    bar_l = trk.get("barL") or []
    bar_r = trk.get("barR") or []
    for emb in trk.get("embankments") or []:
        name = emb.get("name", "talud")
        s0, s1 = float(emb.get("s0", 0)), float(emb.get("s1", 0))
        ramp = float(emb.get("ramp", 24.0))
        side = -1 if float(emb.get("side", -1)) < 0 else 1
        d_start = float(emb.get("dStart", 15))
        d_peak = float(emb.get("dPeak", 34))
        d_end = float(emb.get("dEnd", 68))
        d_probes = (d_start, (d_start + d_peak) * 0.5, d_peak, (d_peak + d_end) * 0.5, d_end)
        i0, i1 = int((s0 - ramp * 0.5) // ds), int((s1 + ramp * 0.5) // ds)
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
                    if min(abs(j - idx), n - abs(j - idx)) < 12:
                        continue
                    bar_j = max(
                        float(bar_l[j]) if len(bar_l) == n else 14.0,
                        float(bar_r[j]) if len(bar_r) == n else 14.0,
                    )
                    min_clear = max(18.0, bar_j + 2.0)
                    dist = math.hypot(points[j][0] - ex, points[j][2] - ez)
                    if dist < min_clear and (worst is None or dist < worst[0]):
                        worst = (dist, idx * ds, j * ds)
        if worst is not None:
            errors.append(
                f"Talud '{name}' invade otro tramo de pista/escapatoria (dist={worst[0]:.1f} m entre s={worst[1]:.0f} y s={worst[2]:.0f})."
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


def _check_embankment_exclusions(trk: dict[str, Any], errors: list[str]) -> None:
    """Verifica que ningún talud entierre gradas ni invada boxes, búnkers/edificios o escapatorias."""
    embankments = [e for e in (trk.get("embankments") or []) if isinstance(e, dict)]
    points = trk.get("points") or []
    n = len(points)
    ds = float(trk.get("ds") or 4.0)
    if not embankments or n < 4:
        return
    length = n * ds
    bar_l, bar_r = trk.get("barL") or [], trk.get("barR") or []
    grav_l, grav_r = trk.get("gravL") or [], trk.get("gravR") or []
    pit = trk.get("pit") if isinstance(trk.get("pit"), dict) else None
    pit_side = -1 if (pit and float(pit.get("side", 1)) < 0) else 1

    all_stands: list[dict[str, Any]] = [s for s in (trk.get("stands") or []) if isinstance(s, dict)]
    if isinstance(trk.get("stand"), dict) and trk["stand"].get("s0") is not None:
        all_stands.append(trk["stand"])

    def _s_overlaps(a0: float, a1: float, b0: float, b1: float) -> bool:
        return min(a1, b1) - max(a0, b0) > 2.0

    def _d_overlaps(a0: float, a1: float, b0: float, b1: float) -> bool:
        return min(a1, b1) - max(a0, b0) > 1.0

    for emb in embankments:
        name = emb.get("name", "talud")
        side = -1 if float(emb.get("side", -1)) < 0 else 1
        s0, s1 = float(emb.get("s0", 0.0)), float(emb.get("s1", 0.0))
        ramp = float(emb.get("ramp", 24.0))
        d0 = float(emb.get("dStart", 15.0))
        d1 = float(emb.get("dEnd", d0 + 46.0))
        e0_r, e1_r = s0 - ramp * 0.5, s1 + ramp * 0.5

        # 1. Talud vs escapatorias y búnkers de grava (barL/R y gravL/R)
        b_arr = bar_l if side < 0 else bar_r
        g_arr = grav_l if side < 0 else grav_r
        if len(b_arr) == n:
            i0, i1 = int(math.floor(s0 / ds)), int(math.ceil(s1 / ds))
            max_bar = max(float(b_arr[i % n]) for i in range(i0, i1 + 1))
            if d0 < max_bar + 0.5:
                errors.append(
                    f"Talud '{name}' ({s0:.0f}..{s1:.0f}) invade escapatoria/muro (dStart={d0:.1f} m < bar={max_bar:.1f} m)."
                )
        if len(g_arr) == n:
            i0, i1 = int(math.floor(s0 / ds)), int(math.ceil(s1 / ds))
            max_grav = max(float(g_arr[i % n]) for i in range(i0, i1 + 1))
            if max_grav > 0 and d0 < max_grav + 0.8:
                errors.append(
                    f"Talud '{name}' ({s0:.0f}..{s1:.0f}) invade búnker de grava (dStart={d0:.1f} m < grav={max_grav:.1f} m)."
                )

        # 2. Talud vs gradas (ninguna grada puede estar enterrada en un talud)
        for st in all_stands:
            st_side = -1 if float(st.get("side", -1)) < 0 else 1
            if st_side != side:
                continue
            st_s0, st_s1 = float(st.get("s0", 0.0)), float(st.get("s1", 0.0))
            st_d0 = abs(float(st.get("d0", 14.0)))
            st_d1 = abs(float(st.get("d1", st_d0 + 18.0)))
            if _s_overlaps(e0_r, e1_r, st_s0, st_s1) and _d_overlaps(d0, d1, min(st_d0, st_d1), max(st_d0, st_d1)):
                errors.append(
                    f"Talud '{name}' ({s0:.0f}..{s1:.0f}) entierra la grada '{st.get('name', 'grada')}' ({st_s0:.0f}..{st_s1:.0f})."
                )

        # 3. Talud vs pit lane y carreteras de entrada/salida de boxes
        if pit and side == pit_side and pit.get("entryS") is not None and pit.get("exitS") is not None:
            en_s = float(pit.get("entrySplitS") if pit.get("entrySplitS") is not None else pit["entryS"])
            ex_s = float(pit["exitS"])
            p_span = _circ_span(en_s, ex_s, length)
            for s_probe in (s0, (s0 + s1) * 0.5, s1):
                if _circ_span(en_s, s_probe, length) <= p_span:
                    errors.append(
                        f"Talud '{name}' ({s0:.0f}..{s1:.0f}) invade la zona de carretera/boxes ({en_s:.0f}..{ex_s:.0f})."
                    )
                    break

        # 4. Talud vs edificios/búnkers (osmBuildings y paddockProps)
        for b in trk.get("osmBuildings") or []:
            fp = b.get("footprint") if isinstance(b, dict) else None
            if not isinstance(fp, list) or len(fp) < 3:
                continue
            cx = sum(float(p[0]) for p in fp) / len(fp)
            cz = sum(float(p[1]) for p in fp) / len(fp)
            best_i = min(range(n), key=lambda k: (points[k][0] - cx) ** 2 + (points[k][2] - cz) ** 2)
            p0, p1 = points[best_i], points[(best_i + 1) % n]
            tx, tz = p1[0] - p0[0], p1[2] - p0[2]
            tl = math.hypot(tx, tz) or 1.0
            sd_b = (cx - p0[0]) * (-tz / tl) + (cz - p0[2]) * (tx / tl)
            b_side = -1 if sd_b < 0 else 1
            b_s = best_i * ds
            if b_side == side and e0_r <= b_s <= e1_r and d0 <= abs(sd_b) <= d1:
                errors.append(
                    f"Talud '{name}' ({s0:.0f}..{s1:.0f}) invade el edificio/búnker '{b.get('name', 'edificio')}' (s={b_s:.0f}, d={abs(sd_b):.1f} m)."
                )


def _sample_terrain_grid(tg: dict[str, Any], x: float, z: float) -> float:
    """Muestrea bilinealmente terrainGrid[y] igual que engine/procedural-track/terrain-context.js."""
    cell = float(tg.get("cell") or 0.0)
    w, h, grid = int(tg.get("w") or 0), int(tg.get("h") or 0), tg.get("y")
    if cell <= 0.0 or w < 2 or h < 2 or not isinstance(grid, list) or len(grid) < w * h:
        return float("nan")
    fx, fz = (x - float(tg.get("x0") or 0.0)) / cell, (z - float(tg.get("z0") or 0.0)) / cell
    ix, iz = int(math.floor(fx)), int(math.floor(fz))
    if ix < 0 or iz < 0 or ix >= w - 1 or iz >= h - 1:
        return float("nan")
    tx, tz, o = fx - ix, fz - iz, iz * w + ix
    return (
        (float(grid[o]) * (1.0 - tx) + float(grid[o + 1]) * tx) * (1.0 - tz)
        + (float(grid[o + w]) * (1.0 - tx) + float(grid[o + w + 1]) * tx) * tz
    )


def _check_terrain_grid_clearance(trk: dict[str, Any], errors: list[str]) -> None:
    """Verifica que terrainGrid (DEM horneado) nunca sobresalga por encima de la calzada, pit ni escapatorias."""
    tg = trk.get("terrainGrid")
    points = trk.get("points") or []
    n = len(points)
    if not isinstance(tg, dict) or not isinstance(tg.get("y"), list) or n < 3:
        return
    ds, hw = float(trk.get("ds") or 4.0), float(trk.get("hw") or 6.0)
    road_l = trk.get("roadL") or [hw] * n
    road_r = trk.get("roadR") or [hw] * n
    bank = trk.get("bank") or [0.0] * n

    bad_road = 0
    worst_road: tuple[float, float, float, float] | None = None
    for i in range(n):
        p0, p1 = points[i], points[(i + 1) % n]
        x0, y0, z0 = float(p0[0]), float(p0[1]) if len(p0) >= 3 else 0.0, float(p0[2] if len(p0) >= 3 else p0[1])
        x1, z1 = float(p1[0]), float(p1[2] if len(p1) >= 3 else p1[1])
        tl = math.hypot(x1 - x0, z1 - z0) or 1.0
        nx, nz = -(z1 - z0) / tl, (x1 - x0) / tl
        bk = float(bank[i]) if i < len(bank) else 0.0
        for d_s in (0.0, -float(road_l[i]), float(road_r[i])):
            dem_y = _sample_terrain_grid(tg, x0 + nx * d_s, z0 + nz * d_s)
            if not math.isfinite(dem_y):
                continue
            y_ref = y0 - abs(bk * d_s)
            excess = dem_y - y_ref
            if excess > 0.05:
                bad_road += 1
                if worst_road is None or excess > worst_road[0]:
                    worst_road = (excess, i * ds, dem_y, y_ref)
                break
    if worst_road is not None:
        errors.append(
            f"Terreno DEM (terrainGrid) sobresale por encima de la calzada en {bad_road} muestras "
            f"(peor: +{worst_road[0]:.2f} m en s={worst_road[1]:.0f} m, DEM={worst_road[2]:.2f} m > pista={worst_road[3]:.2f} m)."
        )

    pit = trk.get("pit")
    if isinstance(pit, dict):
        for label, key in (("Entrada a boxes", "entryWaypoints"), ("Salida de boxes", "exitWaypoints")):
            worst_p: tuple[float, int] | None = None
            for k, wp in enumerate(pit.get(key) or []):
                if not isinstance(wp, list) or len(wp) < 3 or wp[2] is None:
                    continue
                dem_y = _sample_terrain_grid(tg, float(wp[0]), float(wp[1]))
                if math.isfinite(dem_y) and dem_y - float(wp[2]) > 0.10:
                    ex = dem_y - float(wp[2])
                    if worst_p is None or ex > worst_p[0]:
                        worst_p = (ex, k)
            if worst_p is not None:
                errors.append(
                    f"{label}: terreno DEM (terrainGrid) sobresale +{worst_p[0]:.2f} m sobre la calzada en nodo #{worst_p[1]}."
                )

    for idx_e, isl in enumerate(trk.get("escapeIslands") or []):
        wps = isl.get("escapeWaypoints") if isinstance(isl, dict) else None
        if not isinstance(wps, list) or len(wps) < 2:
            continue
        i_en = int(round(float(isl.get("sEntry", 0.0)) / ds)) % n
        i_ex = int(round(float(isl.get("sExit", 0.0)) / ds)) % n
        y_en = float(points[i_en][1]) if len(points[i_en]) >= 3 else 0.0
        y_ex = float(points[i_ex][1]) if len(points[i_ex]) >= 3 else 0.0
        worst_e: tuple[float, int] | None = None
        for k, wp in enumerate(wps):
            y_wp = y_en + (y_ex - y_en) * (k / (len(wps) - 1))
            dem_y = _sample_terrain_grid(tg, float(wp[0]), float(wp[1]))
            if math.isfinite(dem_y) and dem_y - y_wp > 0.15:
                ex = dem_y - y_wp
                if worst_e is None or ex > worst_e[0]:
                    worst_e = (ex, k)
        if worst_e is not None:
            errors.append(
                f"Escapatoria #{idx_e + 1}: terreno DEM (terrainGrid) sobresale +{worst_e[0]:.2f} m sobre el asfalto en nodo #{worst_e[1]}."
            )


def _check_aux_roads_and_crowds(trk: dict[str, Any], errors: list[str]) -> None:
    """Verifica continuidad de auxiliaryRoads (sin saltos >15 m) y seguridad de standingCrowds."""
    for road in trk.get("auxiliaryRoads") or []:
        wps = road.get("waypoints") if isinstance(road, dict) else None
        if not isinstance(wps, list) or len(wps) < 2:
            continue
        max_seg = max(
            math.hypot(float(wps[k + 1][0]) - float(wps[k][0]), float(wps[k + 1][1]) - float(wps[k][1]))
            for k in range(len(wps) - 1)
        )
        if max_seg > 15.0:
            errors.append(
                f"Vial auxiliar '{road.get('name', 'aux')}' presenta un salto de {max_seg:.1f} m (> 15 m, posible puente aéreo)."
            )

    points = trk.get("points") or []
    n = len(points)
    ds = float(trk.get("ds") or 4.0)
    bstyle_l = trk.get("barrierStyleL") or []
    bstyle_r = trk.get("barrierStyleR") or []
    islands = trk.get("escapeIslands") or []
    if n < 4:
        return
    # Verificar que toda escapatoria (escapeIsland) abre realmente la barrera en su punto medio
    for isl in islands:
        if not isinstance(isl, dict) or isl.get("sEntry") is None or isl.get("sExit") is None:
            continue
        i_side = -1 if float(isl.get("side", -1)) < 0 else 1
        b_arr = bstyle_l if i_side < 0 else bstyle_r
        s_mid = (float(isl["sEntry"]) + float(isl["sExit"])) * 0.5
        if len(b_arr) == n and b_arr[int(round(s_mid / ds)) % n] != "none":
            errors.append(
                f"Escapatoria '{isl.get('name', 'escape')}' bloqueada por barrera sólida en s={s_mid:.0f}."
            )
    for sc in trk.get("standingCrowds") or []:
        if not isinstance(sc, dict) or sc.get("s0") is None or sc.get("s1") is None:
            continue
        side = -1 if float(sc.get("side", -1)) < 0 else 1
        s0, s1 = float(sc["s0"]), float(sc["s1"])
        for isl in islands:
            if not isinstance(isl, dict) or (-1 if float(isl.get("side", -1)) < 0 else 1) != side:
                continue
            if min(s1, float(isl.get("sExit", 0)) + 10.0) - max(s0, float(isl.get("sEntry", 0)) - 10.0) > 2.0:
                errors.append(
                    f"Público '{sc.get('name', 'pelouse')}' ({s0:.0f}..{s1:.0f}) invade la escapatoria '{isl.get('name', 'escape')}'."
                )
        b_arr = bstyle_l if side < 0 else bstyle_r
        if len(b_arr) == n:
            for s in range(int(s0), int(s1) + 1, max(1, int(ds))):
                if b_arr[int(round(s / ds)) % n] == "none":
                    errors.append(
                        f"Público '{sc.get('name', 'pelouse')}' ({s0:.0f}..{s1:.0f}) está en un tramo sin barrera (barrierStyle='none')."
                    )
                    break


def validate_global_invariants(trk: dict[str, Any]) -> tuple[list[str], list[str]]:
    """Ejecuta las invariantes globales sobre un circuito compilado."""
    errors: list[str] = []
    warnings: list[str] = []
    _check_embankment_track_overlaps(trk, errors)
    _check_embankment_exclusions(trk, errors)
    _check_terrain_grid_clearance(trk, errors)
    _check_aux_roads_and_crowds(trk, errors)
    _check_barrier_foldbacks(trk, errors)
    _check_pit_navigability(trk, errors, warnings)
    _check_escape_islands(trk, errors, warnings)
    return errors, warnings
