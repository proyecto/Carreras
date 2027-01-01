#!/usr/bin/env python3
"""
scripts/lib/sketchfab_glb_utils.py

Responsabilidad Única (SRP):
- Extraer archivos .glb desde .glb directos, .zip o .zip anidados de Sketchfab.
- Leer accessors binarios glTF y hornear la jerarquía completa de nodos (matrix/TRS) en espacio mundo.
- Auto-normalizar escala, orientación (+X = frente, +Y = arriba, +Z = derecha) y apoyo en suelo (Y_min = 0).
"""

from __future__ import annotations

import json
import math
import os
import struct
import zipfile
from typing import Any

COMP_FMT = {5120: "b", 5121: "B", 5122: "h", 5123: "H", 5125: "I", 5126: "f"}
TYPE_CNT = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}
IDENT4 = [1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0]
JUNK_KEYWORDS = ("worldgrid", "ground_ao", "ground_shadow", "shadowplane", "shadow_plane", "backdrop", "studio_floor")


def extract_glb_from_input(in_path: str, tmp_dir: str) -> str:
    """Extrae el primer .glb desde un .glb directo, un .zip o un .zip anidado."""
    if in_path.lower().endswith(".glb"):
        return in_path
    with zipfile.ZipFile(in_path, "r") as zf:
        names = zf.namelist()
        glbs = [n for n in names if n.lower().endswith(".glb") and not os.path.basename(n).startswith("._")]
        if glbs:
            target = glbs[0]
            out_p = os.path.join(tmp_dir, os.path.basename(target))
            with zf.open(target) as src, open(out_p, "wb") as dst:
                dst.write(src.read())
            return out_p
        zips = [n for n in names if n.lower().endswith(".zip") and not os.path.basename(n).startswith("._")]
        if zips:
            nested_p = os.path.join(tmp_dir, "nested.zip")
            with zf.open(zips[0]) as src, open(nested_p, "wb") as dst:
                dst.write(src.read())
            return extract_glb_from_input(nested_p, tmp_dir)
    raise ValueError(f"No se encontró ningún archivo .glb dentro de {in_path}")


def load_glb(glb_path: str) -> tuple[dict[str, Any], bytes]:
    """Lee un archivo GLB 2.0 y devuelve (json_dict, bin_bytes)."""
    with open(glb_path, "rb") as f:
        data = f.read()
    magic, version, _ = struct.unpack_from("<III", data, 0)
    if magic != 0x46546C67 or version != 2:
        raise ValueError(f"{glb_path} no es un GLB 2.0 válido")
    off = 12
    gltf: dict[str, Any] = {}
    bin_data = b""
    while off + 8 <= len(data):
        clen, ctype = struct.unpack_from("<II", data, off)
        start = off + 8
        if ctype == 0x4E4F534A:
            gltf = json.loads(data[start : start + clen].decode("utf-8"))
        elif ctype == 0x004E4942:
            bin_data = data[start : start + clen]
        off = start + clen
    return gltf, bin_data


def read_accessor(gltf: dict[str, Any], bin_data: bytes, acc_idx: int) -> tuple[list[Any], str]:
    """Desempaqueta un accessor glTF en una lista de escalares o tuplas."""
    acc = gltf["accessors"][acc_idx]
    bv = gltf["bufferViews"][acc["bufferView"]]
    ctype = acc["componentType"]
    atype = acc["type"]
    count = acc["count"]
    fmt = COMP_FMT[ctype]
    ncomp = TYPE_CNT[atype]
    elem_size = struct.calcsize(fmt) * ncomp
    stride = bv.get("byteStride") or elem_size
    offset = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
    s_struct = struct.Struct("<" + fmt * ncomp)
    out = []
    for i in range(count):
        vals = s_struct.unpack_from(bin_data, offset + i * stride)
        out.append(vals[0] if ncomp == 1 else vals)
    return out, atype


def mat4_mul(a: list[float], b: list[float]) -> list[float]:
    """Multiplica dos matrices 4x4 en column-major."""
    out = [0.0] * 16
    for c in range(4):
        c4 = c * 4
        b0, b1, b2, b3 = b[c4], b[c4 + 1], b[c4 + 2], b[c4 + 3]
        out[c4] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3
        out[c4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3
        out[c4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3
        out[c4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3
    return out


def node_local_mat(nd: dict[str, Any]) -> list[float]:
    """Calcula la matriz local 4x4 (column-major) de un nodo glTF."""
    if "matrix" in nd and len(nd["matrix"]) == 16:
        return [float(x) for x in nd["matrix"]]
    t = nd.get("translation", (0.0, 0.0, 0.0))
    r = nd.get("rotation", (0.0, 0.0, 0.0, 1.0))
    s = nd.get("scale", (1.0, 1.0, 1.0))
    x, y, z, w = r
    return [
        (1.0 - 2.0 * (y * y + z * z)) * s[0], 2.0 * (x * y + w * z) * s[0], 2.0 * (x * z - w * y) * s[0], 0.0,
        2.0 * (x * y - w * z) * s[1], (1.0 - 2.0 * (x * x + z * z)) * s[1], 2.0 * (y * z + w * x) * s[1], 0.0,
        2.0 * (x * z + w * y) * s[2], 2.0 * (y * z - w * x) * s[2], (1.0 - 2.0 * (x * x + y * y)) * s[2], 0.0,
        float(t[0]), float(t[1]), float(t[2]), 1.0,
    ]


def _xform_pos(m: list[float], pts: list[tuple[float, float, float]]) -> list[tuple[float, float, float]]:
    m0, m1, m2, m4, m5, m6, m8, m9, m10, m12, m13, m14 = (
        m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10], m[12], m[13], m[14],
    )
    return [(m0 * x + m4 * y + m8 * z + m12, m1 * x + m5 * y + m9 * z + m13, m2 * x + m6 * y + m10 * z + m14) for x, y, z in pts]


def _xform_nrm(m: list[float], nrms: list[tuple[float, float, float]]) -> list[tuple[float, float, float]]:
    m0, m1, m2, m4, m5, m6, m8, m9, m10 = m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10]
    out = []
    for x, y, z in nrms:
        nx = m0 * x + m4 * y + m8 * z
        ny = m1 * x + m5 * y + m9 * z
        nz = m2 * x + m6 * y + m10 * z
        ln = math.sqrt(nx * nx + ny * ny + nz * nz) or 1.0
        out.append((nx / ln, ny / ln, nz / ln))
    return out


def walk_scene_primitives(gltf: dict[str, Any], bin_data: bytes) -> list[dict[str, Any]]:
    """Recorre la jerarquía de escena y hornea cada primitiva en espacio mundo."""
    nodes = gltf.get("nodes") or []
    meshes = gltf.get("meshes") or []
    mats = gltf.get("materials") or []
    scene = (gltf.get("scenes") or [{}])[gltf.get("scene", 0)]
    roots = scene.get("nodes") or list(range(len(nodes)))
    acc_cache: dict[int, list[Any]] = {}

    def get_acc(ai: int) -> list[Any]:
        if ai not in acc_cache:
            acc_cache[ai] = read_accessor(gltf, bin_data, ai)[0]
        return acc_cache[ai]

    out: list[dict[str, Any]] = []

    def walk(ni: int, pm: list[float], path_names: str) -> None:
        nd = nodes[ni]
        wm = mat4_mul(pm, node_local_mat(nd))
        nd_name = nd.get("name") or ""
        full_name = f"{path_names}/{nd_name}" if path_names else nd_name
        if "mesh" in nd:
            mesh = meshes[nd["mesh"]]
            for pr in mesh.get("primitives") or []:
                attrs = pr.get("attributes") or {}
                if "POSITION" not in attrs:
                    continue
                mi = pr.get("material")
                m_name = (mats[mi].get("name") or "") if mi is not None else ""
                check_l = f"{full_name} {m_name}".lower()
                if any(k in check_l for k in JUNK_KEYWORDS):
                    continue
                pos_raw = get_acc(attrs["POSITION"])
                pos = _xform_pos(wm, pos_raw)
                nrm = _xform_nrm(wm, get_acc(attrs["NORMAL"])) if "NORMAL" in attrs else None
                uv = get_acc(attrs["TEXCOORD_0"]) if "TEXCOORD_0" in attrs else None
                idx = get_acc(pr["indices"]) if "indices" in pr else list(range(len(pos)))
                # Si la matriz tiene determinante negativo (espejo), invertir winding
                det = (
                    wm[0] * (wm[5] * wm[10] - wm[6] * wm[9])
                    - wm[4] * (wm[1] * wm[10] - wm[2] * wm[9])
                    + wm[8] * (wm[1] * wm[6] - wm[2] * wm[5])
                )
                if det < 0:
                    idx = [idx[k + j] for k in range(0, len(idx) - 2, 3) for j in (0, 2, 1)]
                out.append({
                    "matIdx": mi,
                    "matName": m_name,
                    "nodeName": full_name,
                    "pos": pos,
                    "nrm": nrm,
                    "uv": uv,
                    "idx": idx,
                })
        for ch in nd.get("children") or []:
            walk(ch, wm, full_name)

    for rn in roots:
        walk(rn, IDENT4, "")
    return out


def auto_normalize_car(
    prims: list[dict[str, Any]],
    target_length: float = 0.0,
    flip_front: bool = False,
) -> dict[str, Any]:
    """Orienta el vehículo a +X frente / +Y arriba, escala a target_length y apoya en Y=0."""
    xs = [p[0] for pr in prims for p in pr["pos"]]
    ys = [p[1] for pr in prims for p in pr["pos"]]
    zs = [p[2] for pr in prims for p in pr["pos"]]
    if not xs:
        return {"rotatedY": 0, "scale": 1.0}
    dx, dy, dz = max(xs) - min(xs), max(ys) - min(ys), max(zs) - min(zs)
    # 1. Alinear el eje longitudinal del coche exactamente a X mediante PCA 2D en (x, z)
    #    (corrige tanto modelos Z-forward como modelos exportados en diagonal)
    n_pts = len(xs)
    mx = sum(xs) / n_pts
    mz = sum(zs) / n_pts
    cxx = sum((x - mx) * (x - mx) for x in xs)
    czz = sum((z - mz) * (z - mz) for z in zs)
    cxz = sum((x - mx) * (z - mz) for x, z in zip(xs, zs))
    theta = 0.5 * math.atan2(2.0 * cxz, cxx - czz)
    rot_y = round(math.degrees(theta), 2)
    if abs(theta) > 1e-4:
        ct, st = math.cos(theta), math.sin(theta)
        for pr in prims:
            pr["pos"] = [
                ((x - mx) * ct + (z - mz) * st, y, -(x - mx) * st + (z - mz) * ct)
                for x, y, z in pr["pos"]
            ]
            if pr["nrm"]:
                pr["nrm"] = [(nx * ct + nz * st, ny, -nx * st + nz * ct) for nx, ny, nz in pr["nrm"]]
        xs = [p[0] for pr in prims for p in pr["pos"]]
        zs = [p[2] for pr in prims for p in pr["pos"]]
        dx, dz = max(xs) - min(xs), max(zs) - min(zs)
    if dz > dx:
        rot_y = round((rot_y + 90.0) % 360.0, 2)
        for pr in prims:
            pr["pos"] = [(z, y, -x) for x, y, z in pr["pos"]]
            if pr["nrm"]:
                pr["nrm"] = [(nz, ny, -nx) for nx, ny, nz in pr["nrm"]]
        xs = [p[0] for pr in prims for p in pr["pos"]]
        dx = max(xs) - min(xs)

    # 2. Detectar morro vs zaga: en GT3 el alerón trasero hace el extremo trasero más alto que el morro
    min_x, max_x = min(xs), max(xs)
    hi_cut = min_x + dx * 0.78
    lo_cut = min_x + dx * 0.22
    pos_y_max = max((p[1] for pr in prims for p in pr["pos"] if p[0] >= hi_cut), default=0.0)
    neg_y_max = max((p[1] for pr in prims for p in pr["pos"] if p[0] <= lo_cut), default=0.0)
    need_flip = (pos_y_max > neg_y_max + 0.04 * dy) ^ bool(flip_front)
    if need_flip:
        rot_y = (rot_y + 180) % 360
        for pr in prims:
            pr["pos"] = [(-x, y, -z) for x, y, z in pr["pos"]]
            if pr["nrm"]:
                pr["nrm"] = [(-nx, ny, -nz) for nx, ny, nz in pr["nrm"]]

    # 3. Escalar a longitud real (si es muy pequeño/grande o se especificó target_length)
    xs = [p[0] for pr in prims for p in pr["pos"]]
    ys = [p[1] for pr in prims for p in pr["pos"]]
    zs = [p[2] for pr in prims for p in pr["pos"]]
    min_x, max_x = min(xs), max(xs)
    min_y, max_y = min(ys), max(ys)
    min_z, max_z = min(zs), max(zs)
    cur_len = max_x - min_x or 1.0
    scale = 1.0
    if target_length > 0.5:
        scale = target_length / cur_len
    elif cur_len < 2.5 or cur_len > 7.0:
        scale = 4.72 / cur_len

    cx = (min_x + max_x) * 0.5
    cz = (min_z + max_z) * 0.5
    for pr in prims:
        pr["pos"] = [((x - cx) * scale, (y - min_y) * scale, (z - cz) * scale) for x, y, z in pr["pos"]]
    return {
        "rotatedY": rot_y,
        "scale": round(scale, 5),
        "lengthM": round(cur_len * scale, 3),
        "widthM": round((max_z - min_z) * scale, 3),
        "heightM": round((max_y - min_y) * scale, 3),
    }
