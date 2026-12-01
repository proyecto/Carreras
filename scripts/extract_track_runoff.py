#!/usr/bin/env python3
"""
Extract real outer barrier distances (barL/barR), asphalt road limits (roadL/roadR),
and runoff surface zones (offL/offR + gravL/gravR) from converted track GLBs.

This replaces tight fast_lane.ai track-limit walls with the actual physical
guardrails / tyre walls / concrete barriers from the 3D track geometry so cars
can ride kerbs, drop onto grass, and run into real gravel traps ("arenales").
"""

import glob
import json
import math
import os
import struct
import sys

# Surface zone IDs matching engine/constants.js ZONE
ZONE_GRASS = 2
ZONE_GRAVEL = 3
ZONE_CONCRETE = 6

WALL_INCLUDE = (
    "WALL", "BARRIER", "BARR_", "GUARD", "GRAIL", "RAIL",
    "TYRE", "TIRE", "ARMCO", "FENCE", "JERSEY", "PITWALL",
    "CONC_", "BLOCKCONCRETE", "SOFT_BARRIER",
    "GURDR", "TECPRO", "MURET", "PNEU", "SPONSOR",
)
WALL_EXCLUDE = (
    "BLDG", "BUILDING", "HOUSE", "WALL_STONE", "GRASS WALL", "MUSEO",
    "CUSTOMS", "TRAILER", "GLASS_RAILING", "HANDRAIL", "STAIR", "ROOF",
    "WINDOW", "SIGN", "BANNER", "BRIDGE", "OVERPASS", "TREE", "POLE",
    "LIGHT", "CABLE", "FENCE_PARK", "FENCE_DETAILS", "CONCRETE_SLAB",
    "PLAIN CONCRETE", "PADD_", "BOX_FENCE", "MARSHAL_SPONSOR", "SPONSOR_BACK",
)
GRAVEL_TOKENS = ("SAND", "GRAV", "GRVL", "ARENA", "SABBIA", "TRAP")
GRASS_TOKENS = ("GRASS", "ERBA", "CESPED", "GRAS")
RUNOFF_TOKENS = ("OUTDOOR_BLUE", "OUTDOOR_RED", "OUTDOOR_BLACK", "OUTDOOR_BETON", "RUNOFF")


def classify_material(name: str):
    up = (name or "").upper()
    if any(t in up for t in GRAVEL_TOKENS):
        return "gravel"
    if any(t in up for t in RUNOFF_TOKENS):
        return "runoff"
    if any(t in up for t in GRASS_TOKENS) and "WALL" not in up:
        return "grass"
    if any(t in up for t in WALL_INCLUDE) and not any(t in up for t in WALL_EXCLUDE):
        return "wall"
    return None


def iter_glb_classified_positions(glb_path: str):
    """Yield (category, positions_list_of_xyz) for classified primitives in a GLB."""
    with open(glb_path, "rb") as f:
        hdr = f.read(20)
        magic, _ver, _length, jlen, _jtype = struct.unpack("<4sIIII", hdr)
        if magic != b"glTF":
            return
        gltf = json.loads(f.read(jlen))
        bin_hdr = f.read(8)
        if len(bin_hdr) < 8:
            return
        blen, _btype = struct.unpack("<II", bin_hdr)
        bin_data = f.read(blen)

    materials = gltf.get("materials", [])
    meshes = gltf.get("meshes", [])
    accessors = gltf.get("accessors", [])
    buffer_views = gltf.get("bufferViews", [])

    mat_cats = [classify_material(m.get("name", "")) for m in materials]

    for mesh in meshes:
        mesh_cat = classify_material(mesh.get("name", ""))
        for prim in mesh.get("primitives", []):
            mid = prim.get("material", -1)
            cat = mat_cats[mid] if 0 <= mid < len(mat_cats) else None
            if cat is None:
                cat = mesh_cat
            if cat is None:
                continue

            pos_idx = prim.get("attributes", {}).get("POSITION")
            if pos_idx is None:
                continue
            acc = accessors[pos_idx]
            if acc.get("componentType") != 5126 or acc.get("type") != "VEC3":
                continue
            bv = buffer_views[acc["bufferView"]]
            byte_off = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
            stride = bv.get("byteStride", 12)
            count = acc["count"]
            if stride == 12:
                chunk = bin_data[byte_off : byte_off + count * 12]
                verts = list(struct.iter_unpack("<3f", chunk))
            else:
                verts = [
                    struct.unpack_from("<3f", bin_data, byte_off + k * stride)
                    for k in range(count)
                ]
            yield cat, verts


def smooth_barriers(vals, road, default_pad, max_gap=16, max_val=42.0):
    """Fill gaps in measured barrier distances and smooth gently without pulling inward."""
    n = len(vals)
    out = list(vals)

    # Fill missing samples by interpolating across gaps <= max_gap, else road + default_pad
    known = [i for i, v in enumerate(out) if v is not None]
    if not known:
        return [round(min(max_val, road[i] + default_pad), 2) for i in range(n)]

    for k in range(len(known)):
        i0 = known[k]
        i1 = known[(k + 1) % len(known)]
        gap = (i1 - i0) % n
        if gap <= 1:
            continue
        v0 = out[i0]
        v1 = out[i1]
        if gap <= max_gap:
            for step in range(1, gap):
                idx = (i0 + step) % n
                t = step / gap
                out[idx] = max(road[idx] + 0.45, v0 + (v1 - v0) * t)
        else:
            for step in range(1, gap):
                idx = (i0 + step) % n
                # Blend smoothly from edge into default_pad
                edge_d = min(step, gap - step)
                t = min(1.0, edge_d / 6.0)
                edge_v = v0 if step <= gap - step else v1
                target = max(road[idx] + default_pad, min(edge_v, road[idx] + default_pad))
                out[idx] = max(road[idx] + 0.45, edge_v * (1.0 - t) + target * t)

    # Light 5-point smoothing to remove single-post spikes
    smoothed = [0.0] * n
    for i in range(n):
        w = [out[(i + o) % n] for o in (-2, -1, 0, 1, 2)]
        w.sort()
        # Median of 5 removes isolated outlier posts/signs cleanly
        med = w[2]
        smoothed[i] = round(max(road[i] + 0.45, min(max_val, med)), 2)
    return smoothed


def fill_surface_gaps(arr, max_gap=4):
    """Fill tiny 1-4 sample holes in gravel/grass detection along the track."""
    n = len(arr)
    out = list(arr)
    for i in range(n):
        if out[i] == 0:
            # Look left and right up to max_gap
            lv = rv = 0
            for d in range(1, max_gap + 1):
                if arr[(i - d) % n] > 0:
                    lv = arr[(i - d) % n]
                    break
            for d in range(1, max_gap + 1):
                if arr[(i + d) % n] > 0:
                    rv = arr[(i + d) % n]
                    break
            if lv > 0 and rv > 0:
                out[i] = round((lv + rv) * 0.5, 2)
    return out


def extract_runoff_for_spec(spec: dict, base_dir: str = "."):
    """Compute roadL/roadR, barL/barR, offL/offR, gravL/gravR for a track JSON spec."""
    pts = spec["points"]
    n = len(pts)
    ds = float(spec.get("ds", 3.0))

    # Preserve original asphalt limits as roadL/roadR (idempotent)
    if "roadL" in spec and len(spec["roadL"]) == n:
        roadL = [float(v) for v in spec["roadL"]]
        roadR = [float(v) for v in spec["roadR"]]
    else:
        roadL = [float(v) for v in spec["barL"]]
        roadR = [float(v) for v in spec["barR"]]

    xs = [p[0] for p in pts]
    ys = [p[1] for p in pts]
    zs = [p[2] for p in pts]

    # Compute unit tangents (ux, uz) matching engine/scene-glb.js
    ux = [0.0] * n
    uz = [0.0] * n
    for i in range(n):
        i_prev = (i - 1) % n
        i_next = (i + 1) % n
        tx = xs[i_next] - xs[i_prev]
        tz = zs[i_next] - zs[i_prev]
        tl = math.hypot(tx, tz) or 1.0
        ux[i] = tx / tl
        uz[i] = tz / tl

    # Build 2D spatial hash of spline points (cell size 15m)
    cell = 15.0
    grid = {}
    for i in range(n):
        cx = int(math.floor(xs[i] / cell))
        cz = int(math.floor(zs[i] / cell))
        grid.setdefault((cx, cz), []).append(i)

    # Track per-sample measurements
    min_wall_L = [None] * n
    min_wall_R = [None] * n
    min_grav_L = [None] * n
    min_grav_R = [None] * n
    max_grav_L = [0.0] * n
    max_grav_R = [0.0] * n
    has_grass_L = [False] * n
    has_grass_R = [False] * n
    max_runoff_L = [0.0] * n
    max_runoff_R = [0.0] * n

    glbs = spec.get("models") or spec.get("glbParts") or ([spec["model"]] if "model" in spec else [])
    wall_hits = grav_hits = grass_hits = runoff_hits = 0
    track_id = (spec.get("id") or "").lower()
    is_street = any(k in track_id for k in ("barcelona-city", "monaco", "street", "city"))
    wall_min_off = -2.8 if is_street else 0.55

    # Search radius in cells: 3 cells * 15m = 45m
    max_lat = 42.0
    max_lat2 = max_lat * max_lat

    for g in glbs:
        p = g if os.path.exists(g) else os.path.join(base_dir, g)
        if not os.path.exists(p):
            p = os.path.join(base_dir, "tracks", g)
        if not os.path.exists(p):
            continue

        for cat, verts in iter_glb_classified_positions(p):
            # Subsample huge meshes gently (every vertex for walls, every 2nd for dense grass)
            step = 1 if cat != "grass" or len(verts) < 20000 else 2
            for k in range(0, len(verts), step):
                vx, vy, vz = verts[k]
                cx = int(math.floor(vx / cell))
                cz = int(math.floor(vz / cell))

                best_i = -1
                best_d2 = max_lat2
                # Search 5x5 cells (±30..45m)
                for dz_c in (-2, -1, 0, 1, 2):
                    for dx_c in (-2, -1, 0, 1, 2):
                        bucket = grid.get((cx + dx_c, cz + dz_c))
                        if not bucket:
                            continue
                        for idx in bucket:
                            dx = vx - xs[idx]
                            dz = vz - zs[idx]
                            d2 = dx * dx + dz * dz
                            if d2 < best_d2:
                                dy = vy - ys[idx]
                                if -1.2 <= dy <= 3.0:
                                    best_d2 = d2
                                    best_i = idx

                if best_i < 0:
                    continue

                # Project onto spline tangent/normal (matching engine/scene-glb.js line 246)
                dx = vx - xs[best_i]
                dz = vz - zs[best_i]
                along = dx * ux[best_i] + dz * uz[best_i]
                if abs(along) > ds * 1.35:
                    continue
                d_lat = dx * (-uz[best_i]) + dz * ux[best_i]
                ad = abs(d_lat)

                if d_lat < 0:
                    r_lim = roadL[best_i]
                    if cat == "wall":
                        # Must be outside the driving lane (on street circuits, guardrails sit right on the curb/avenue edge)
                        if ad >= max(2.8, r_lim + wall_min_off) and ad <= max_lat:
                            dy = vy - ys[best_i]
                            if -0.5 <= dy <= 2.4:
                                cur = min_wall_L[best_i]
                                if cur is None or ad < cur:
                                    min_wall_L[best_i] = ad
                                wall_hits += 1
                    elif cat == "gravel" and not is_street:
                        if ad >= r_lim + 0.4 and ad <= max_lat:
                            cur = min_grav_L[best_i]
                            if cur is None or ad < cur:
                                min_grav_L[best_i] = ad
                            if ad > max_grav_L[best_i]:
                                max_grav_L[best_i] = ad
                            grav_hits += 1
                    elif cat == "grass":
                        if ad >= r_lim + 0.4 and ad <= max_lat:
                            has_grass_L[best_i] = True
                            grass_hits += 1
                    elif cat == "runoff" and not is_street:
                        if ad >= r_lim + 0.4 and ad <= max_lat:
                            if ad > max_runoff_L[best_i]:
                                max_runoff_L[best_i] = ad
                            runoff_hits += 1
                else:
                    r_lim = roadR[best_i]
                    if cat == "wall":
                        if ad >= max(2.8, r_lim + wall_min_off) and ad <= max_lat:
                            dy = vy - ys[best_i]
                            if -0.5 <= dy <= 2.4:
                                cur = min_wall_R[best_i]
                                if cur is None or ad < cur:
                                    min_wall_R[best_i] = ad
                                wall_hits += 1
                    elif cat == "gravel" and not is_street:
                        if ad >= r_lim + 0.4 and ad <= max_lat:
                            cur = min_grav_R[best_i]
                            if cur is None or ad < cur:
                                min_grav_R[best_i] = ad
                            if ad > max_grav_R[best_i]:
                                max_grav_R[best_i] = ad
                            grav_hits += 1
                    elif cat == "grass":
                        if ad >= r_lim + 0.4 and ad <= max_lat:
                            has_grass_R[best_i] = True
                            grass_hits += 1
                    elif cat == "runoff" and not is_street:
                        if ad >= r_lim + 0.4 and ad <= max_lat:
                            if ad > max_runoff_R[best_i]:
                                max_runoff_R[best_i] = ad
                            runoff_hits += 1

    # Determine if this is an open circuit (has gravel traps or wide tarmac runoff like Paul Ricard)
    is_open = (not is_street) and ((grav_hits > 50) or (runoff_hits > 200))
    default_pad = 8.5 if is_open else (0.55 if is_street else 1.05)
    eff_max_val = max_lat if is_open else 12.0

    # Ensure barriers are at least outside any detected gravel trap or paved runoff!
    for i in range(n):
        ext_L = max(max_grav_L[i], max_runoff_L[i])
        ext_R = max(max_grav_R[i], max_runoff_R[i])
        if ext_L > 0:
            if min_wall_L[i] is None or min_wall_L[i] < ext_L - 1.5:
                if min_wall_L[i] is None or min_wall_L[i] < roadL[i] + 2.5:
                    min_wall_L[i] = min(eff_max_val, ext_L + 0.8)
        if ext_R > 0:
            if min_wall_R[i] is None or min_wall_R[i] < ext_R - 1.5:
                if min_wall_R[i] is None or min_wall_R[i] < roadR[i] + 2.5:
                    min_wall_R[i] = min(eff_max_val, ext_R + 0.8)

    barL = smooth_barriers(min_wall_L, roadL, default_pad, max_gap=18, max_val=eff_max_val)
    barR = smooth_barriers(min_wall_R, roadR, default_pad, max_gap=18, max_val=eff_max_val)

    # Build gravL/gravR (0 if no gravel on that side, else distance where gravel starts)
    gravL_raw = [
        round(max(roadL[i] + 0.8, min_grav_L[i]), 2)
        if (min_grav_L[i] is not None and min_grav_L[i] < barL[i] - 0.5)
        else 0
        for i in range(n)
    ]
    gravR_raw = [
        round(max(roadR[i] + 0.8, min_grav_R[i]), 2)
        if (min_grav_R[i] is not None and min_grav_R[i] < barR[i] - 0.5)
        else 0
        for i in range(n)
    ]
    gravL = fill_surface_gaps(gravL_raw, max_gap=4)
    gravR = fill_surface_gaps(gravR_raw, max_gap=4)

    # Build offL/offR default off-track surface (GRASS=2 vs CONCRETE=6)
    offL = [
        ZONE_CONCRETE if max_runoff_L[i] > 0 else (ZONE_GRASS if has_grass_L[i] else (ZONE_GRASS if is_open and barL[i] > roadL[i] + 3.0 else ZONE_CONCRETE))
        for i in range(n)
    ]
    offR = [
        ZONE_CONCRETE if max_runoff_R[i] > 0 else (ZONE_GRASS if has_grass_R[i] else (ZONE_GRASS if is_open and barR[i] > roadR[i] + 3.0 else ZONE_CONCRETE))
        for i in range(n)
    ]

    spec["roadL"] = [round(v, 2) for v in roadL]
    spec["roadR"] = [round(v, 2) for v in roadR]
    spec["barL"] = barL
    spec["barR"] = barR
    spec["offL"] = offL
    spec["offR"] = offR
    spec["gravL"] = gravL
    spec["gravR"] = gravR

    grav_samples_L = sum(1 for v in gravL if v > 0)
    grav_samples_R = sum(1 for v in gravR if v > 0)
    print(
        f"[{spec['id']}] N={n} open={is_open} | "
        f"roadL med={sorted(roadL)[n//2]:.2f} -> barL med={sorted(barL)[n//2]:.2f} max={max(barL):.1f} | "
        f"roadR med={sorted(roadR)[n//2]:.2f} -> barR med={sorted(barR)[n//2]:.2f} max={max(barR):.1f} | "
        f"gravel samples L={grav_samples_L} R={grav_samples_R} (hits: wall={wall_hits}, grav={grav_hits}, grass={grass_hits})"
    )
    return spec


def main():
    targets = sys.argv[1:] if len(sys.argv) > 1 else sorted(glob.glob("tracks/*.json"))
    for tf in targets:
        if os.path.basename(tf) == "manifest.json":
            continue
        with open(tf, "r", encoding="utf-8") as f:
            spec = json.load(f)
        extract_runoff_for_spec(spec, base_dir=".")
        with open(tf, "w", encoding="utf-8") as f:
            json.dump(spec, f, separators=(",", ":"))


if __name__ == "__main__":
    main()
