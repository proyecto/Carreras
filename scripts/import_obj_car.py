#!/usr/bin/env python3
"""
scripts/import_obj_car.py

Responsabilidad Única (SRP):
- Convertir vehículos en formato Wavefront .obj (directo o dentro de .zip anidado) sin texturas
  en un único archivo .glb con materiales PBR procedurales calibrados por nombre de material
  (pintura, carbono, neumáticos, llantas, discos, pinzas, cristales, ópticas y volante animado).
"""

from __future__ import annotations

import argparse
import json
import os
import struct
import sys
import tempfile
import zipfile
from typing import Any

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from lib.sketchfab_glb_utils import auto_normalize_car  # noqa: E402


def _extract_obj_text(in_path: str, tmp_dir: str) -> str:
    if in_path.lower().endswith(".obj"):
        return open(in_path, "r", encoding="utf-8", errors="ignore").read()
    with zipfile.ZipFile(in_path, "r") as zf:
        objs = [n for n in zf.namelist() if n.lower().endswith(".obj") and not os.path.basename(n).startswith("._")]
        if objs:
            return zf.read(objs[0]).decode("utf-8", errors="ignore")
        zips = [n for n in zf.namelist() if n.lower().endswith(".zip") and not os.path.basename(n).startswith("._")]
        if zips:
            np = os.path.join(tmp_dir, "nested_obj.zip")
            with open(np, "wb") as f:
                f.write(zf.read(zips[0]))
            return _extract_obj_text(np, tmp_dir)
    raise ValueError(f"No se encontró ningún .obj en {in_path}")


def _pbr_for_material(name: str, paint_rgb: list[float]) -> dict[str, Any]:
    ml = name.lower()
    if "paint" in ml:
        return {"name": name, "pbrMetallicRoughness": {"baseColorFactor": [*paint_rgb, 1.0], "metallicFactor": 0.35, "roughnessFactor": 0.14}}
    if "carbon" in ml:
        return {"name": name, "pbrMetallicRoughness": {"baseColorFactor": [0.05, 0.055, 0.06, 1.0], "metallicFactor": 0.15, "roughnessFactor": 0.28}}
    if "tyre" in ml or "tire" in ml or "rubber" in ml:
        return {"name": name, "pbrMetallicRoughness": {"baseColorFactor": [0.06, 0.06, 0.065, 1.0], "metallicFactor": 0.02, "roughnessFactor": 0.78}}
    if "rim" in ml:
        return {"name": name, "pbrMetallicRoughness": {"baseColorFactor": [0.16, 0.17, 0.19, 1.0], "metallicFactor": 0.88, "roughnessFactor": 0.20}}
    if "disc" in ml:
        return {"name": name, "pbrMetallicRoughness": {"baseColorFactor": [0.36, 0.37, 0.39, 1.0], "metallicFactor": 0.85, "roughnessFactor": 0.28}}
    if "caliper" in ml:
        return {"name": name, "pbrMetallicRoughness": {"baseColorFactor": [0.85, 0.62, 0.04, 1.0], "metallicFactor": 0.40, "roughnessFactor": 0.22}}
    if "glass" in ml or "windscreen" in ml:
        return {"name": name, "alphaMode": "BLEND", "pbrMetallicRoughness": {"baseColorFactor": [0.75, 0.82, 0.85, 0.25], "metallicFactor": 0.1, "roughnessFactor": 0.08}}
    if "mirror" in ml:
        return {"name": name, "pbrMetallicRoughness": {"baseColorFactor": [0.85, 0.88, 0.90, 1.0], "metallicFactor": 0.96, "roughnessFactor": 0.04}}
    if "light" in ml or "led" in ml or "glow" in ml:
        col = [0.95, 0.08, 0.04, 1.0] if ("red" in ml or "rear" in ml) else [0.96, 0.98, 1.0, 1.0]
        return {"name": name, "pbrMetallicRoughness": {"baseColorFactor": col, "metallicFactor": 0.1, "roughnessFactor": 0.15}}
    if "titanium" in ml or "chrome" in ml or "aluminium" in ml or "metal" in ml:
        return {"name": name, "pbrMetallicRoughness": {"baseColorFactor": [0.55, 0.56, 0.58, 1.0], "metallicFactor": 0.88, "roughnessFactor": 0.22}}
    if "seatbelt" in ml or "red" in ml:
        return {"name": name, "pbrMetallicRoughness": {"baseColorFactor": [0.78, 0.08, 0.06, 1.0], "metallicFactor": 0.05, "roughnessFactor": 0.62}}
    if "yellow" in ml or "orange" in ml:
        return {"name": name, "pbrMetallicRoughness": {"baseColorFactor": [0.92, 0.68, 0.05, 1.0], "metallicFactor": 0.15, "roughnessFactor": 0.35}}
    return {"name": name, "pbrMetallicRoughness": {"baseColorFactor": [0.09, 0.095, 0.105, 1.0], "metallicFactor": 0.12, "roughnessFactor": 0.55}}


def convert_obj_car(in_path: str, out_glb: str, target_length: float = 4.55, paint_rgb: list[float] | None = None) -> dict[str, Any]:
    paint = paint_rgb or [0.22, 0.72, 0.10]  # Verde Mantis Lamborghini GT3
    with tempfile.TemporaryDirectory() as tmp_dir:
        raw = _extract_obj_text(in_path, tmp_dir)
    verts: list[tuple[float, float, float]] = []
    nrms: list[tuple[float, float, float]] = []
    uvs: list[tuple[float, float]] = []
    buckets: dict[tuple[str, str], dict[str, Any]] = {}
    cur_g, cur_m = "body", "EXT_Paint"

    for line in raw.splitlines():
        if not line or line[0] == "#":
            continue
        if line.startswith("v "):
            p = line.split()
            verts.append((float(p[1]), float(p[2]), float(p[3])))
        elif line.startswith("vn "):
            p = line.split()
            nrms.append((float(p[1]), float(p[2]), float(p[3])))
        elif line.startswith("vt "):
            p = line.split()
            uvs.append((float(p[1]), float(p[2])))
        elif line.startswith("g ") or line.startswith("o "):
            cur_g = line.split(None, 1)[1].strip()
        elif line.startswith("usemtl "):
            cur_m = line.split(None, 1)[1].strip()
        elif line.startswith("f "):
            cl = f"{cur_g} {cur_m}".lower()
            if "driver" in cl or "blur" in cl or "lod_b" in cl or "lodb" in cl or "lodc" in cl or "lodd" in cl:
                continue
            role = (
                "steer" if "steering_wheel" in cl
                else "wheel_rim" if "ext_rim" in cl
                else "wheel_tyre" if "ext_tyre" in cl
                else "wheel_disc" if "ext_disc" in cl
                else "body"
            )
            key = (role, cur_m)
            b = buckets.get(key)
            if b is None:
                b = {"role": role, "matName": cur_m, "vmap": {}, "pos": [], "nrm": [], "uv": [], "idx": []}
                buckets[key] = b
            toks = line.split()[1:]
            face_i = []
            for tk in toks:
                parts = tk.split("/")
                vi = int(parts[0]) - 1
                ti = int(parts[1]) - 1 if len(parts) > 1 and parts[1] else -1
                ni = int(parts[2]) - 1 if len(parts) > 2 and parts[2] else -1
                vk = (vi, ti, ni)
                oi = b["vmap"].get(vk)
                if oi is None:
                    oi = len(b["pos"])
                    b["vmap"][vk] = oi
                    b["pos"].append(verts[vi])
                    b["nrm"].append(nrms[ni] if 0 <= ni < len(nrms) else (0.0, 1.0, 0.0))
                    b["uv"].append(uvs[ti] if 0 <= ti < len(uvs) else (0.0, 0.0))
                face_i.append(oi)
            for k in range(1, len(face_i) - 1):
                b["idx"].extend((face_i[0], face_i[k], face_i[k + 1]))

    prims = list(buckets.values())
    norm_info = auto_normalize_car(prims, target_length=target_length)

    fr_xs, fr_ys, fr_zs, rr_xs, rr_zs = [], [], [], [], []
    for pr in prims:
        if pr["role"] in ("wheel_tyre", "wheel_rim"):
            for px, py, pz in pr["pos"]:
                if px > 0.2 and pz > 0.2 and py < 0.85:
                    fr_xs.append(px); fr_ys.append(py); fr_zs.append(pz)
                elif px < -0.2 and pz > 0.2 and py < 0.85:
                    rr_xs.append(px); rr_zs.append(pz)
    fr_hub = (
        ((min(fr_xs) + max(fr_xs)) * 0.5, (min(fr_ys) + max(fr_ys)) * 0.5, (min(fr_zs) + max(fr_zs)) * 0.5)
        if fr_xs else (1.35, 0.34, 0.86)
    )
    wheel_r = max(0.28, min(0.42, (max(fr_ys) - min(fr_ys)) * 0.5)) if fr_ys else 0.34
    rr_x = (min(rr_xs) + max(rr_xs)) * 0.5 if rr_xs else -1.30
    rr_z = (min(rr_zs) + max(rr_zs)) * 0.5 if rr_zs else fr_hub[2]

    new_bin = bytearray()
    new_bvs, new_accs, new_mats, new_meshes, new_nodes = [], [], [], [], []
    mat_idx_map: dict[str, int] = {}

    def add_bv(raw_b: bytes, target: int) -> int:
        while len(new_bin) & 3:
            new_bin.append(0)
        off = len(new_bin)
        new_bin.extend(raw_b)
        new_bvs.append({"buffer": 0, "byteOffset": off, "byteLength": len(raw_b), "target": target})
        return len(new_bvs) - 1

    steer_xs, steer_ys, steer_zs = [], [], []
    for mi_i, pr in enumerate(prims):
        role = pr["role"]
        pos, nrm, uv, idx = pr["pos"], pr["nrm"], pr["uv"], pr["idx"]
        if role.startswith("wheel_"):
            hx, hy, hz = fr_hub
            remap: dict[int, int] = {}
            op, on, ou, oi = [], [], [], []
            for k in range(0, len(idx) - 2, 3):
                a, b, c = idx[k], idx[k + 1], idx[k + 2]
                if (pos[a][0] + pos[b][0] + pos[c][0]) / 3.0 <= 0.1 or (pos[a][2] + pos[b][2] + pos[c][2]) / 3.0 <= 0.1:
                    continue
                for vi in (a, b, c):
                    ni = remap.get(vi)
                    if ni is None:
                        ni = len(op); remap[vi] = ni
                        op.append((pos[vi][0] - hx, pos[vi][1] - hy, pos[vi][2] - hz))
                        on.append(nrm[vi]); ou.append(uv[vi])
                    oi.append(ni)
            pos, nrm, uv, idx = op, on, ou, oi
        elif role == "steer":
            for px, py, pz in pos:
                steer_xs.append(px); steer_ys.append(py); steer_zs.append(pz)
        if not idx:
            continue
        mn = pr["matName"]
        if mn not in mat_idx_map:
            mat_idx_map[mn] = len(new_mats)
            new_mats.append(_pbr_for_material(mn, paint))
        p_bv = add_bv(b"".join(struct.pack("<fff", *v) for v in pos), 34962)
        n_bv = add_bv(b"".join(struct.pack("<fff", *v) for v in nrm), 34962)
        u_bv = add_bv(b"".join(struct.pack("<ff", *v) for v in uv), 34962)
        use_u32 = max(idx) > 65535
        i_bv = add_bv(b"".join(struct.pack("<I" if use_u32 else "<H", v) for v in idx), 34963)
        p_min = [min(v[c] for v in pos) for c in range(3)]
        p_max = [max(v[c] for v in pos) for c in range(3)]
        pa = len(new_accs); new_accs.append({"bufferView": p_bv, "componentType": 5126, "count": len(pos), "type": "VEC3", "min": p_min, "max": p_max})
        na = len(new_accs); new_accs.append({"bufferView": n_bv, "componentType": 5126, "count": len(nrm), "type": "VEC3"})
        ua = len(new_accs); new_accs.append({"bufferView": u_bv, "componentType": 5126, "count": len(uv), "type": "VEC2"})
        ia = len(new_accs); new_accs.append({"bufferView": i_bv, "componentType": 5125 if use_u32 else 5123, "count": len(idx), "type": "SCALAR"})
        node_name = role if role.startswith("wheel_") else (f"steer_wheel_{mi_i}" if role == "steer" else f"body_{mn}_{mi_i}")
        new_meshes.append({"name": node_name, "primitives": [{"attributes": {"POSITION": pa, "NORMAL": na, "TEXCOORD_0": ua}, "indices": ia, "material": mat_idx_map[mn]}]})
        new_nodes.append({"name": node_name, "mesh": len(new_meshes) - 1})

    while len(new_bin) & 3:
        new_bin.append(0)
    out_gltf = {
        "asset": {"version": "2.0", "generator": "Carreras WebGPU OBJ Car Importer"},
        "scene": 0, "scenes": [{"nodes": list(range(len(new_nodes)))}],
        "nodes": new_nodes, "meshes": new_meshes, "materials": new_mats,
        "accessors": new_accs, "bufferViews": new_bvs, "buffers": [{"byteLength": len(new_bin)}],
    }
    jb = json.dumps(out_gltf, separators=(",", ":")).encode("utf-8")
    while len(jb) & 3:
        jb += b" "
    os.makedirs(os.path.dirname(os.path.abspath(out_glb)), exist_ok=True)
    tot = 12 + 8 + len(jb) + 8 + len(new_bin)
    with open(out_glb, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, tot))
        f.write(struct.pack("<II", len(jb), 0x4E4F534A)); f.write(jb)
        f.write(struct.pack("<II", len(new_bin), 0x004E4942)); f.write(new_bin)
    return {
        "outGlb": out_glb, "sizeMb": round(tot / 1048576, 2), "nodes": len(new_nodes), "norm": norm_info,
        "wheelR": round(wheel_r, 3), "wheelbase": round(fr_hub[0] - rr_x, 3),
        "hubs": [
            [round(fr_hub[0], 3), round(fr_hub[1], 3), round(-fr_hub[2], 3)],
            [round(fr_hub[0], 3), round(fr_hub[1], 3), round(fr_hub[2], 3)],
            [round(rr_x, 3), round(fr_hub[1], 3), round(-rr_z, 3)],
            [round(rr_x, 3), round(fr_hub[1], 3), round(rr_z, 3)],
        ],
        "steerPivot": [round((min(steer_xs)+max(steer_xs))*0.5, 3), round((min(steer_ys)+max(steer_ys))*0.5, 3), round((min(steer_zs)+max(steer_zs))*0.5, 3)] if steer_xs else None,
    }


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("input"); ap.add_argument("output"); ap.add_argument("--target-length", type=float, default=4.55)
    args = ap.parse_args()
    print(json.dumps(convert_obj_car(args.input, args.output, target_length=args.target_length), indent=2))
