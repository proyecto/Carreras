#!/usr/bin/env python3
"""
scripts/track-pipeline/lib/osm_pit_extractor.py

Responsabilidad Única (SRP):
- Detectar automáticamente la polilínea del Pit Lane principal en source/osm_raw.json.
- Alinear rígidamente (traslación + rotación UTM) las coordenadas OSM con 01_centerline.json.
- Proyectar el Pit Lane a coordenadas de pista (s, d) y calcular automáticamente:
  side, entryS, commitS, wallStartS, laneS0, laneS1, wallEndS, exitS, wallD, outerD,
  entryOuterProfile y exitOuterProfile (con protección anti-pliegue en horquillas).
- Escribir source/osm_pit_lane.json para que 02_build_surfaces.mjs lo consuma sin edición manual.
"""

import json
import math
import os
import sys

from osm_pit_corridor import build_osm_corridor
from osm_pit_graph import stitch_pit_lane_chain

EARTH_R = 6371000.0
PIT_HALF_WIDTH_M = 7.0
WALL_CLEARANCE_M = 3.0


def _circ_span(s0, s1, length):
    """Distancia positiva modular de s0 a s1 en un circuito cerrado."""
    return ((s1 - s0) % length + length) % length


def _find_pit_way(elements):
    """Selecciona el way del pit lane principal (excluyendo karting y support pit)."""
    candidates = []
    for e in elements:
        if e.get("type") != "way":
            continue
        tags = e.get("tags", {})
        hw = tags.get("highway", "")
        if hw not in ("raceway", "service"):
            continue
        name = str(tags.get("name", "")).lower()
        service = str(tags.get("service", "")).lower()
        sport = str(tags.get("sport", "")).lower()
        if "kart" in name or "kart" in sport or "ligne droite" in name:
            continue
        if "pit" in name or "boxen" in name or "stands" in name or name == "stand" or service == "pit_lane":
            score = 100
            if "support" in name or "old" in name or "endurance" in name:
                score -= 50
            if name in ("pit lane", "pitlane", "boxengasse", "stand"):
                score += 20
            candidates.append((score, len(e.get("nodes", [])), e))
    if not candidates:
        return None
    candidates.sort(key=lambda x: (x[0], x[1]), reverse=True)
    return candidates[0][2]


def _build_aligner(osm_coords, cl_pts):
    """Calcula la transformación rígida 2D (rotación + traslación) OSM -> 01_centerline."""
    lat0 = sum(c[0] for c in osm_coords) / len(osm_coords)
    lon0 = sum(c[1] for c in osm_coords) / len(osm_coords)
    cos0 = math.cos(math.radians(lat0))

    def ll2xz(lat, lon):
        return (math.radians(lon - lon0) * EARTH_R * cos0, -math.radians(lat - lat0) * EARTH_R)

    osm_xz = [ll2xz(c[0], c[1]) for c in osm_coords]
    o_n = min(osm_xz, key=lambda p: p[1])
    o_s = max(osm_xz, key=lambda p: p[1])
    t_n = min(cl_pts, key=lambda p: p[2])
    t_s = max(cl_pts, key=lambda p: p[2])
    rot = math.atan2(t_s[2] - t_n[2], t_s[0] - t_n[0]) - math.atan2(o_s[1] - o_n[1], o_s[0] - o_n[0])
    cr, sr = math.cos(rot), math.sin(rot)

    def to_track_xz(lat, lon):
        x, z = ll2xz(lat, lon)
        rx = (x - o_n[0]) * cr - (z - o_n[1]) * sr + t_n[0]
        rz = (x - o_n[0]) * sr + (z - o_n[1]) * cr + t_n[2]
        return rx, rz

    return to_track_xz


def _project_point(px, pz, pts, ds):
    """Proyecta un punto 2D (x, z) sobre la polilínea cerrada y devuelve (s, d_signed, idx)."""
    n = len(pts)
    best_i, best_d2 = 0, 1e18
    for i, p in enumerate(pts):
        d2 = (p[0] - px) ** 2 + (p[2] - pz) ** 2
        if d2 < best_d2:
            best_d2, best_i = d2, i
    p0, p1 = pts[best_i], pts[(best_i + 1) % n]
    tx, tz = p1[0] - p0[0], p1[2] - p0[2]
    tl = math.hypot(tx, tz) or 1.0
    tx, tz = tx / tl, tz / tl
    nx, nz = -tz, tx
    signed_d = (px - p0[0]) * nx + (pz - p0[2]) * nz
    return best_i * ds, signed_d, best_i


def _signed_curvature_radius_at(pts, idx, ds):
    """Radio de curvatura con signo (+ derecha, - izquierda) en la muestra idx."""
    n = len(pts)
    a = pts[(idx - 2) % n]
    b = pts[idx]
    c = pts[(idx + 2) % n]
    v1x, v1z = b[0] - a[0], b[2] - a[2]
    v2x, v2z = c[0] - b[0], c[2] - b[2]
    l1 = math.hypot(v1x, v1z) or 1.0
    l2 = math.hypot(v2x, v2z) or 1.0
    # En (X=Este, Z=-Norte): v1x*v2z - v1z*v2x > 0 implica giro a la DERECHA (+1)
    signed_sin = (v1x * v2z - v1z * v2x) / (l1 * l2)
    if abs(signed_sin) < 1e-4:
        return 9999.0, 0
    return (2.0 * ds) / abs(signed_sin), (1 if signed_sin > 0 else -1)


def _sample_profile(proj, s_start, s_end, length, pts, ds, road_side, side, min_d_fn=None):
    """Construye un perfil [s, outerD] monotónico, sin huecos y seguro solo en curvas interiores."""
    span = _circ_span(s_start, s_end, length)
    if span < 5.0:
        return []
    raw_pts = []
    for s, ad in proj:
        off = _circ_span(s_start, s, length)
        if 0 <= off <= span:
            raw_pts.append((off, ad))
    if not raw_pts:
        return []
    raw_pts.sort(key=lambda x: x[0])

    def interp_ad(off):
        if off <= raw_pts[0][0]:
            return raw_pts[0][1]
        if off >= raw_pts[-1][0]:
            return raw_pts[-1][1]
        for k in range(len(raw_pts) - 1):
            o0, d0 = raw_pts[k]
            o1, d1 = raw_pts[k + 1]
            if o0 <= off <= o1:
                t = (off - o0) / max(1e-3, o1 - o0)
                return d0 + (d1 - d0) * t
        return raw_pts[-1][1]

    out = []
    n_steps = max(2, int(math.ceil(span / 20.0)))
    for i in range(n_steps + 1):
        off = span * i / n_steps
        s_val = (s_start + off) % length
        idx = int(round(s_val / ds)) % len(pts)
        r_loc, turn_side = _signed_curvature_radius_at(pts, idx, ds)
        d_raw = interp_ad(off) + PIT_HALF_WIDTH_M
        if min_d_fn is not None:
            d_raw = max(d_raw, min_d_fn(off / max(1.0, span), road_side[idx]))
        # Solo limitar por radio de curvatura cuando el pit está en el INTERIOR de la curva
        if turn_side == side and r_loc < 45.0:
            d_safe = min(d_raw, max(road_side[idx] + 2.2, r_loc - 1.2))
        else:
            d_safe = d_raw
        out.append([round(s_val, 1), round(min(32.0, max(road_side[idx] + 2.5, d_safe)), 1)])
    return out


def extract_osm_pit_lane(track_dir):
    """Extrae source/osm_pit_lane.json a partir de osm_raw.json y 01_centerline.json."""
    src_dir = os.path.join(track_dir, "source")
    raw_path = os.path.join(src_dir, "osm_raw.json")
    osm_cl_path = os.path.join(src_dir, "centerline_osm.json")
    cl_path = os.path.join(track_dir, "01_centerline.json")
    if not (os.path.exists(raw_path) and os.path.exists(osm_cl_path) and os.path.exists(cl_path)):
        return None

    raw = json.load(open(raw_path))
    osm_cl = json.load(open(osm_cl_path))
    cl = json.load(open(cl_path))
    nodes = {e["id"]: (e["lat"], e["lon"]) for e in raw["elements"] if e.get("type") == "node"}
    pts = cl["points"]
    ds = float(cl.get("sampleStepM", 4.0))
    n = len(pts)
    length = n * ds
    to_xz = _build_aligner(osm_cl["coordinates"], pts)

    stitched = stitch_pit_lane_chain(raw.get("elements", []), nodes, pts, ds, to_xz, _project_point)
    if stitched:
        pit_nids, way = stitched
    else:
        way = _find_pit_way(raw.get("elements", []))
        if not way:
            return None
        pit_nids = list(way.get("nodes", []))

    projected = []
    pit_world_pts = []
    for nid in pit_nids:
        if nid not in nodes:
            continue
        px, pz = to_xz(*nodes[nid])
        s, sd, idx = _project_point(px, pz, pts, ds)
        projected.append((s, sd, idx))
        pit_world_pts.append((px, pz))
    if len(projected) < 6:
        return None

    med_d = sorted(p[1] for p in projected)[len(projected) // 2]
    side = 1 if med_d >= 0 else -1
    road_side = cl.get("roadR" if side > 0 else "roadL") or [7.0] * n

    # Filtrar muestras válidas en el lado del pit
    proj_abs = [(s, d * side, idx) for (s, d, idx) in projected]
    entry_split_s = round(proj_abs[0][0], 1)
    entry_s = entry_split_s
    exit_s = round(proj_abs[-1][0], 1)

    # Si entryS cae antes o dentro de una chicane/curva cerrada (R < 25 m), mover entryS a su salida
    # para que el carril (s, d) de entrada a boxes no se envuelva alrededor de un giro de 90°.
    last_tight = -1
    for off_m in range(0, 64, 4):
        s_chk = (entry_s + off_m) % length
        idx_chk = int(round(s_chk / ds)) % n
        r_chk, _ = _signed_curvature_radius_at(pts, idx_chk, ds)
        if r_chk < 25.0:
            last_tight = off_m
    if last_tight >= 0:
        entry_s = round((entry_s + last_tight + 8.0) % length, 1)

    # Detectar dónde el borde interior del pit se despega de la pista -> wallStartS / wallEndS
    clear_pts = [p for p in proj_abs if p[1] >= road_side[p[2]] + WALL_CLEARANCE_M]
    if len(clear_pts) < 4:
        return None
    wall_start_s = round(clear_pts[0][0], 1)
    wall_end_s = round(clear_pts[-1][0], 1)

    # Boca de entrada FIA navegable: mínimo 65 m abiertos desde entryS antes de empezar el muro TecPro
    entry_to_wall = _circ_span(entry_s, wall_start_s, length)
    if entry_to_wall < 65.0 or entry_to_wall > length * 0.5:
        wall_start_s = round((entry_s + 65.0) % length, 1)

    # Tramo paralelo central (zona de garajes): nunca cruza una curva cerrada interior (R < 25 m)
    d_sorted = sorted(p[1] for p in clear_pts)
    mid_d = d_sorted[len(d_sorted) // 2]
    par_pts = [p for p in clear_pts if abs(p[1] - mid_d) <= 6.5]
    if len(par_pts) >= 2:
        lane_s0 = round(par_pts[0][0], 1)
        lane_s1 = round(par_pts[-1][0], 1)
    else:
        total_wall = _circ_span(wall_start_s, wall_end_s, length)
        lane_s0 = round((wall_start_s + total_wall * 0.2) % length, 1)
        lane_s1 = round((wall_start_s + total_wall * 0.75) % length, 1)

    # Asegurar al menos 65 m de barrera TecPro divisoria entre wallStartS y laneS0
    if _circ_span(wall_start_s, lane_s0, length) < 65.0 or _circ_span(wall_start_s, lane_s0, length) > length * 0.5:
        lane_s0 = round((wall_start_s + 70.0) % length, 1)

    # Si hay una horquilla cerrada hacia el mismo lado dentro de laneS0..laneS1, cerrar los garajes antes
    lane_span = _circ_span(lane_s0, lane_s1, length)
    for step_m in range(40, int(lane_span), 4):
        s_chk = (lane_s0 + step_m) % length
        idx_chk = int(round(s_chk / ds)) % n
        r_chk, t_side = _signed_curvature_radius_at(pts, idx_chk, ds)
        if t_side == side and r_chk < 25.0:
            lane_s1 = round((s_chk - 48.0) % length, 1)
            break

    # El muro divisorio termina justo tras la salida de los garajes (sin invadir horquillas)
    if _circ_span(lane_s0, wall_end_s, length) > _circ_span(lane_s0, lane_s1, length) + 55.0:
        wall_end_s = round((lane_s1 + 35.0) % length, 1)
    if _circ_span(lane_s0, wall_end_s, length) < _circ_span(lane_s0, lane_s1, length):
        wall_end_s = round((lane_s1 + 35.0) % length, 1)

    avg_road = sum(road_side[p[2]] for p in clear_pts) / len(clear_pts)
    wall_d = round(max(avg_road + 2.2, min(10.0, mid_d - PIT_HALF_WIDTH_M - 3.5)), 1)
    outer_d = round(max(wall_d + 15.0, min(27.0, mid_d + PIT_HALF_WIDTH_M)), 1)

    # Calcular plazas individuales de parada en boxes (1 por coche, hasta 20 plazas FIA)
    final_lane_span = _circ_span(lane_s0, lane_s1, length)
    margin_s = min(18.0, final_lane_span * 0.08)
    usable_span = max(24.0, final_lane_span - 2.0 * margin_s)
    box_count = max(6, min(20, int(usable_span // 15.0)))
    box_spacing = round(usable_span / box_count, 2)
    box_start_s = round((lane_s0 + margin_s + box_spacing * 0.5) % length, 1)
    box_s = box_start_s
    box_d = round(max(wall_d + 4.8, outer_d - 3.6), 1)

    proj_pairs = [(s, ad) for (s, ad, _) in proj_abs]
    # Perfil exterior real de entrada a boxes desde entrySplitS hasta laneS0 siguiendo la geometría OSM
    entry_prof = []
    entry_span = _circ_span(entry_split_s, lane_s0, length)
    n_en = max(4, int(math.ceil(entry_span / 18.0)))
    raw_en = []
    for (s_p, ad_p, _) in proj_abs:
        off_p = _circ_span(entry_split_s, s_p, length)
        if off_p <= entry_span + 15.0:
            raw_en.append((off_p, ad_p))
    raw_en.sort(key=lambda it: it[0])
    for i in range(n_en + 1):
        t = i / n_en
        off = entry_span * t
        s_val = (entry_split_s + off) % length
        idx = int(round(s_val / ds)) % n
        d_osm = outer_d
        if raw_en:
            if off <= raw_en[0][0]:
                d_osm = raw_en[0][1] + PIT_HALF_WIDTH_M
            elif off >= raw_en[-1][0]:
                d_osm = raw_en[-1][1] + PIT_HALF_WIDTH_M
            else:
                for k in range(len(raw_en) - 1):
                    o0, d0 = raw_en[k]
                    o1, d1 = raw_en[k + 1]
                    if o0 <= off <= o1:
                        ft = (off - o0) / max(1e-3, o1 - o0)
                        d_osm = d0 + (d1 - d0) * ft + PIT_HALF_WIDTH_M
                        break
        d_min = (road_side[idx] + 7.5) * (1.0 - t) + outer_d * t
        d_target = max(d_min, min(46.0, d_osm + 1.2))
        entry_prof.append([round(s_val, 1), round(d_target, 1)])
    exit_prof = _sample_profile(proj_pairs, lane_s1, exit_s, length, pts, ds, road_side, side)

    # Construir entrada en coordenadas 3D de mundo ([x, z, y] + cono FIA + triángulo verde)
    def _track_y_at(s_val):
        f_idx = (s_val / ds) % n
        i0 = int(math.floor(f_idx)) % n
        i1 = (i0 + 1) % n
        frac = f_idx - math.floor(f_idx)
        return pts[i0][1] + (pts[i1][1] - pts[i0][1]) * frac

    def _track_xzy_at(s_val, d_val):
        idx_p = int(round(s_val / ds)) % n
        p0, p1 = pts[idx_p], pts[(idx_p + 1) % n]
        tx, tz = p1[0] - p0[0], p1[2] - p0[2]
        tl = math.hypot(tx, tz) or 1.0
        nx, nz = (-tz / tl) * side, (tx / tl) * side
        return [round(p0[0] + nx * d_val, 2), round(p0[2] + nz * d_val, 2), round(_track_y_at(s_val), 2)]

    # Extraer nodos OSM reales de entrada (node[0]..laneS0) y salida (laneS1..node[-1]) sin inventar geometría
    entry_world_span = _circ_span(entry_split_s, lane_s0, length)
    exit_world_span = _circ_span(lane_s1, exit_s, length)

    entry_osm_pts = []
    for (s_p, _, _), (wx, wz) in zip(proj_abs, pit_world_pts):
        if _circ_span(entry_split_s, s_p, length) <= entry_world_span + 6.0:
            if not entry_osm_pts or math.hypot(wx - entry_osm_pts[-1][0], wz - entry_osm_pts[-1][1]) >= 2.5:
                entry_osm_pts.append((wx, wz))
    # Anclar entrada de forma simétrica y tangente al pit lane (2 puntos colineales en laneS0 y laneS0+6m)
    if len(entry_osm_pts) >= 2:
        _, last_en_sd, _ = _project_point(entry_osm_pts[-1][0], entry_osm_pts[-1][1], pts, ds)
        en_join_d = max(wall_d + 2.5, min(outer_d - 2.5, last_en_sd * side))
        en_a = _track_xzy_at(lane_s0 % length, en_join_d)
        en_b = _track_xzy_at((lane_s0 + 6.0) % length, en_join_d)
        while len(entry_osm_pts) > 2 and math.hypot(entry_osm_pts[-1][0] - en_a[0], entry_osm_pts[-1][1] - en_a[1]) < 4.5:
            entry_osm_pts.pop()
        entry_osm_pts = entry_osm_pts + [(en_a[0], en_a[1]), (en_b[0], en_b[1])]
    raw_entry_wp = build_osm_corridor(
        entry_osm_pts, pts, ds, road_side, side, wall_d, outer_d, 4.75, True, _project_point,
    )

    # Salida real siguiendo los nodos OSM desde el final de la recta de boxes hasta la intersección con pista
    exit_osm_pts = []
    started_exit = False
    for (s_p, _, _), (wx, wz) in zip(proj_abs, pit_world_pts):
        off_from_lane1 = _circ_span(lane_s1, s_p, length)
        if not started_exit:
            if off_from_lane1 <= exit_world_span and (off_from_lane1 <= 20.0 or off_from_lane1 >= length - 12.0):
                started_exit = True
        if started_exit and (off_from_lane1 <= exit_world_span + 8.0 or off_from_lane1 >= length - 12.0):
            if not exit_osm_pts or math.hypot(wx - exit_osm_pts[-1][0], wz - exit_osm_pts[-1][1]) >= 2.5:
                exit_osm_pts.append((wx, wz))
    # Incluir siempre el último nodo real OSM (intersección exacta con la pista)
    if pit_world_pts and (not exit_osm_pts or math.hypot(pit_world_pts[-1][0] - exit_osm_pts[-1][0], pit_world_pts[-1][1] - exit_osm_pts[-1][1]) >= 1.0):
        exit_osm_pts.append(pit_world_pts[-1])

    raw_exit_wp = []
    # Anclar salida tangente al pit lane usando la d lateral real del nodo OSM (evita eses bruscas y pliegues de muro)
    if len(exit_osm_pts) >= 3:
        wall_end_s = round(lane_s1, 1)
        # Usar la d lateral del primer nodo OSM de salida (acotada dentro del carril de boxes)
        _, first_sd, _ = _project_point(exit_osm_pts[0][0], exit_osm_pts[0][1], pts, ds)
        join_d = max(wall_d + 2.5, min(outer_d - 2.5, first_sd * side))
        join_a = _track_xzy_at((lane_s1 - 6.0) % length, join_d)
        join_b = _track_xzy_at(lane_s1 % length, join_d)
        # Descartar nodos OSM demasiado pegados al ancla para una transición suave
        while len(exit_osm_pts) > 2 and math.hypot(exit_osm_pts[0][0] - join_b[0], exit_osm_pts[0][1] - join_b[1]) < 4.5:
            exit_osm_pts.pop(0)
        exit_osm_pts = [(join_a[0], join_a[1]), (join_b[0], join_b[1])] + exit_osm_pts
        raw_exit_wp = build_osm_corridor(
            exit_osm_pts, pts, ds, road_side, side, wall_d, outer_d, 4.5, False, _project_point,
        )
        # Recalcular exitOuterProfile desde la envolvente real de raw_exit_wp (cero muros invisibles)
        exit_span_m = _circ_span(lane_s1, exit_s, length)
        wp_d_samples = []
        for wp in raw_exit_wp:
            s_w, sd_w, _ = _project_point(wp[0], wp[1], pts, ds)
            off_w = _circ_span(lane_s1, s_w, length)
            if off_w <= exit_span_m + 12.0:
                wp_d_samples.append((off_w, sd_w * side + float(wp[4]) + 1.5))
        if wp_d_samples:
            wp_d_samples.sort(key=lambda it: it[0])
            n_ex = max(6, int(math.ceil(exit_span_m / 18.0)))
            rebuilt_exit_prof = []
            for i_ex in range(n_ex + 1):
                off_ex = exit_span_m * i_ex / n_ex
                s_ex = (lane_s1 + off_ex) % length
                idx_ex = int(round(s_ex / ds)) % n
                # Tomar el máximo en una ventana de ±24 m para cubrir saltos de s en horquillas
                near = [d_v for (o_v, d_v) in wp_d_samples if abs(o_v - off_ex) <= 24.0]
                d_cov = max(near) if near else (road_side[idx_ex] + 4.0)
                rebuilt_exit_prof.append([round(s_ex, 1), round(max(road_side[idx_ex] + 3.0, min(46.0, d_cov)), 1)])
            exit_prof = rebuilt_exit_prof

    # Cono naranja/blanco FIA en la bifurcación y triángulo verde compacto justo delante del morro del muro TecPro
    bollard_s = (entry_split_s + 16.0) % length
    b_idx = int(round(bollard_s / ds)) % n
    bollard_pos = _track_xzy_at(bollard_s, road_side[b_idx] + 1.1)
    tri_nose_s = (wall_start_s - 20.0) % length
    tri_nose = _track_xzy_at(tri_nose_s, road_side[int(round(tri_nose_s / ds)) % n] + 0.8)
    tri_track = _track_xzy_at(wall_start_s, road_side[int(round(wall_start_s / ds)) % n] + 0.4)
    tri_wall = _track_xzy_at(wall_start_s, wall_d - 0.15)
    green_triangle = [tri_nose, tri_track, tri_wall]

    pit_obj = {
        "source": f"osm_way_{way['id']}",
        "name": way.get("tags", {}).get("name", "Pit Lane"),
        "side": side,
        "entrySplitS": entry_split_s,
        "entryS": entry_s,
        "commitS": wall_start_s,
        "commitD": round(avg_road + 1.5, 1),
        "wallStartS": wall_start_s,
        "laneS0": lane_s0,
        "laneS1": lane_s1,
        "wallEndS": wall_end_s,
        "exitS": exit_s,
        "wallD": wall_d,
        "outerD": outer_d,
        "boxS": box_s,
        "boxD": box_d,
        "boxStartS": box_start_s,
        "boxSpacing": box_spacing,
        "boxCount": box_count,
        "entryRoadWidth": 9.5,
        "entryWaypoints": raw_entry_wp,
        "exitRoadWidth": 9.0,
        "exitWaypoints": raw_exit_wp,
        "bollardPos": bollard_pos,
        "greenTriangle": green_triangle,
        "entryDividerStyle": "tecpro",
        "entryOuterProfile": entry_prof,
        "exitOuterProfile": exit_prof,
        "speedLimitKmh": 60,
        "speedLimitByClass": {"f1": 80, "gt3": 60},
    }

    out_path = os.path.join(src_dir, "osm_pit_lane.json")
    with open(out_path, "w") as f:
        json.dump(pit_obj, f, indent=2)
    print(
        f"[OSM Pit] Extraído {out_path}: side={side:+d} entry={entry_s} wallStart={wall_start_s} "
        f"lane={lane_s0}..{lane_s1} wallEnd={wall_end_s} exit={exit_s} wallD={wall_d} outerD={outer_d}"
    )
    return out_path


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Uso: python3 scripts/track-pipeline/lib/osm_pit_extractor.py <trackDir>")
        sys.exit(1)
    extract_osm_pit_lane(sys.argv[1])
