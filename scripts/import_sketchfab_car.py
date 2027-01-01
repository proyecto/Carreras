#!/usr/bin/env python3
"""
scripts/import_sketchfab_car.py

Responsabilidad Única (SRP):
- Convertir y optimizar cualquier vehículo 3D descargado de Sketchfab (.glb, .zip o .zip anidado)
  en un único archivo .glb autocontenido listo para Carreras WebGPU:
  1. Hornea la jerarquía completa de nodos (matrix/TRS) y auto-orienta a +X frente / +Y arriba / Y_min=0.
  2. Escala a longitud real (metros) y elimina planos de sombra/suelo de estudio.
  3. Extrae automáticamente la rueda canónica delantera derecha (wheel_tyre / wheel_rim / wheel_disc)
     y el volante animado (steer_wheel), fusionando primitivas por (rol, material) para mínimos draw calls.
  4. Comprime las texturas PBR embebidas (baseColor, normal, metallicRoughness) en WebP (cwebp).
  5. Conserva asset.extras (autor, URL y licencia CC-BY) y muestra la ficha de hubs/créditos.
"""

from __future__ import annotations

import argparse
import json
import os
import shutil
import struct
import subprocess
import sys
import tempfile
from typing import Any

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from lib.sketchfab_glb_utils import (  # noqa: E402
    auto_normalize_car,
    extract_glb_from_input,
    load_glb,
    walk_scene_primitives,
)


def _compress_image(img_bytes: bytes, needs_alpha: bool, max_dim: int, tmp_dir: str, idx: int) -> tuple[bytes, str]:
    src = os.path.join(tmp_dir, f"in_{idx}.bin")
    with open(src, "wb") as f:
        f.write(img_bytes)
    vf = f"scale='min({max_dim},iw)':'min({max_dim},ih)':force_original_aspect_ratio=decrease"
    cwebp_bin = shutil.which("cwebp")
    if cwebp_bin:
        scaled = os.path.join(tmp_dir, f"scaled_{idx}.png")
        dst_webp = os.path.join(tmp_dir, f"out_{idx}.webp")
        try:
            subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", src, "-vf", vf, scaled], check=True)
            q_val = "80" if needs_alpha else "74"
            subprocess.run([cwebp_bin, "-quiet", "-q", q_val, "-m", "4", scaled, "-o", dst_webp], check=True)
            with open(dst_webp, "rb") as f:
                out_b = f.read()
            if len(out_b) > 0:
                return out_b, "image/webp"
        except Exception:
            pass
    if needs_alpha:
        dst = os.path.join(tmp_dir, f"out_{idx}.png")
        cmd = ["ffmpeg", "-y", "-loglevel", "error", "-i", src, "-vf", vf, "-compression_level", "9", dst]
        mime = "image/png"
    else:
        dst = os.path.join(tmp_dir, f"out_{idx}.jpg")
        cmd = ["ffmpeg", "-y", "-loglevel", "error", "-i", src, "-vf", vf, "-q:v", "5", dst]
        mime = "image/jpeg"
    try:
        subprocess.run(cmd, check=True)
        with open(dst, "rb") as f:
            out_b = f.read()
        if len(out_b) > 0:
            return out_b, mime
    except Exception:
        pass
    return img_bytes, "image/png"


def _extract_fr_wheel_prim(
    pos: list[tuple[float, float, float]],
    nrm: list[tuple[float, float, float]] | None,
    uv: list[tuple[float, float]] | None,
    idx: list[int],
    hub: tuple[float, float, float],
) -> tuple[list[tuple[float, float, float]], list[tuple[float, float, float]], list[tuple[float, float]], list[int]]:
    """Extrae triángulos de la rueda delantera derecha (x>0.1, z>0.1) y los centra en (0,0,0)."""
    hx, hy, hz = hub
    remap: dict[int, int] = {}
    out_p: list[tuple[float, float, float]] = []
    out_n: list[tuple[float, float, float]] = []
    out_uv: list[tuple[float, float]] = []
    out_i: list[int] = []
    for k in range(0, len(idx) - 2, 3):
        a, b, c = idx[k], idx[k + 1], idx[k + 2]
        cx = (pos[a][0] + pos[b][0] + pos[c][0]) / 3.0
        cz = (pos[a][2] + pos[b][2] + pos[c][2]) / 3.0
        if cx <= 0.1 or cz <= 0.1:
            continue
        for vi in (a, b, c):
            ni = remap.get(vi)
            if ni is None:
                ni = len(out_p)
                remap[vi] = ni
                px, py, pz = pos[vi]
                out_p.append((px - hx, py - hy, pz - hz))
                out_n.append(nrm[vi] if nrm else (0.0, 1.0, 0.0))
                out_uv.append(uv[vi] if uv else (0.0, 0.0))
            out_i.append(ni)
    return out_p, out_n, out_uv, out_i


def _classify_prim_role(node_name: str, mat_name: str, pos: list[tuple[float, float, float]]) -> str:
    leaf = node_name.rsplit("/", 1)[-1] if node_name else ""
    nl = f"{leaf} {mat_name}".lower()
    if any(k in nl for k in ("steering_wheel", "steer_wheel", "int_steer", "steer_borracha", "volante")):
        return "steer"
    if any(k in nl for k in ("caliper", "pinza", "blur", "wheel_arch", "wheelarch", "wheelwell", "wheelhouse", "fender", "body", "chassis")):
        return "body"
    if any(k in nl for k in ("tyre", "tire", "wheel", "rim", "brake_disc", "ext_disc")):
        # Verificar que no sea un panel de carrocería mal nombrado (altura máx > 0.90 m)
        if pos and max(p[1] for p in pos) > 0.90:
            return "body"
        if "rim" in nl:
            return "wheel_rim"
        if "disc" in nl:
            return "wheel_disc"
        return "wheel_tyre"
    return "body"


def convert_sketchfab_car(
    in_path: str,
    out_glb: str,
    max_tex: int = 1024,
    target_length: float = 0.0,
    flip_front: bool = False,
    skip_mats: set[str] | None = None,
) -> dict[str, Any]:
    """Convierte y optimiza un coche de Sketchfab en un único GLB autocontenido para Carreras WebGPU."""
    with tempfile.TemporaryDirectory() as tmp_dir:
        src_glb = extract_glb_from_input(in_path, tmp_dir)
        gltf, bin_data = load_glb(src_glb)
        mats = gltf.get("materials") or []
        texs = gltf.get("textures") or []
        imgs = gltf.get("images") or []
        bvs = gltf.get("bufferViews") or []

        # 1. Hornear jerarquía y normalizar orientación (+X frente, +Y arriba, Y_min=0) y escala
        all_prims = walk_scene_primitives(gltf, bin_data)
        if skip_mats:
            skip_l = {s.lower() for s in skip_mats}
            all_prims = [pr for pr in all_prims if pr["matName"].lower() not in skip_l]
        norm_info = auto_normalize_car(all_prims, target_length=target_length, flip_front=flip_front)
        # Descartar carcasas clearcoat transparentes que envuelven toda la carrocería ("efecto al vacío": >3.2m en X)
        filtered_prims = []
        for pr in all_prims:
            mi = pr["matIdx"]
            m_obj = mats[mi] if mi is not None and mi < len(mats) else {}
            ml = pr["matName"].lower()
            is_glass_shell = (m_obj.get("alphaMode") == "BLEND") or ("window" in ml) or ("glass" in ml)
            if is_glass_shell and pr["pos"]:
                xs = [p[0] for p in pr["pos"]]
                if (max(xs) - min(xs)) > 3.2:
                    continue
            filtered_prims.append(pr)
        all_prims = filtered_prims

        # 2. Detectar hubs de rueda (x>0.2, z>0.2) desde ruedas clasificadas
        fr_xs, fr_ys, fr_zs, rr_xs, rr_zs = [], [], [], [], []
        for pr in all_prims:
            role = _classify_prim_role(pr["nodeName"], pr["matName"], pr["pos"])
            pr["role"] = role
            if role in ("wheel_tyre", "wheel_rim"):
                for px, py, pz in pr["pos"]:
                    if px > 0.2 and pz > 0.2 and py < 0.85:
                        fr_xs.append(px); fr_ys.append(py); fr_zs.append(pz)
                    elif px < -0.2 and pz > 0.2 and py < 0.85:
                        rr_xs.append(px); rr_zs.append(pz)

        if fr_xs:
            fr_hub = ((min(fr_xs) + max(fr_xs)) * 0.5, (min(fr_ys) + max(fr_ys)) * 0.5, (min(fr_zs) + max(fr_zs)) * 0.5)
            wheel_r = max(0.28, min(0.42, (max(fr_ys) - min(fr_ys)) * 0.5))
        else:
            fr_hub = (1.35, 0.34, 0.86)
            wheel_r = 0.34
        rr_x = (min(rr_xs) + max(rr_xs)) * 0.5 if rr_xs else -1.30
        rr_z = (min(rr_zs) + max(rr_zs)) * 0.5 if rr_zs else fr_hub[2]

        # 3. Identificar texturas PBR usadas (baseColor, normal, metallicRoughness)
        used_img_spec: dict[int, tuple[bool, int]] = {}
        pbr_aux_dim = max(256, max_tex // 2)

        def _mark_tex(t_ref: dict[str, Any] | None, needs_alpha: bool, dim: int) -> None:
            if not t_ref or "index" not in t_ref:
                return
            t_obj = texs[t_ref["index"]]
            if "source" not in t_obj:
                return
            si = t_obj["source"]
            prev_a, prev_d = used_img_spec.get(si, (False, 0))
            used_img_spec[si] = (prev_a or needs_alpha, max(prev_d, dim))

        for m in mats:
            pbr = m.get("pbrMetallicRoughness") or {}
            ml = (m.get("name") or "").lower()
            is_alpha = (m.get("alphaMode") in ("BLEND", "MASK")) or ("window" in ml) or ("sticker" in ml) or ("glass" in ml)
            _mark_tex(pbr.get("baseColorTexture"), is_alpha, max_tex)
            _mark_tex(m.get("normalTexture"), False, pbr_aux_dim)
            _mark_tex(pbr.get("metallicRoughnessTexture"), False, pbr_aux_dim)

        # 4. Construir nuevo GLB limpio fusionando primitivas por (role, matIdx)
        new_bin = bytearray()
        new_bvs: list[dict[str, Any]] = []
        new_accs: list[dict[str, Any]] = []
        new_imgs: list[dict[str, Any]] = []
        new_texs: list[dict[str, Any]] = []
        new_mats: list[dict[str, Any]] = []
        new_meshes: list[dict[str, Any]] = []
        new_nodes: list[dict[str, Any]] = []

        def add_bv(raw: bytes, target: int | None = None) -> int:
            while len(new_bin) & 3:
                new_bin.append(0)
            off = len(new_bin)
            new_bin.extend(raw)
            bv_obj: dict[str, Any] = {"buffer": 0, "byteOffset": off, "byteLength": len(raw)}
            if target is not None:
                bv_obj["target"] = target
            new_bvs.append(bv_obj)
            return len(new_bvs) - 1

        img_remap: dict[int, int] = {}
        for old_i, (needs_alpha, dim) in sorted(used_img_spec.items()):
            im = imgs[old_i]
            if "bufferView" not in im:
                continue
            bv = bvs[im["bufferView"]]
            raw_img = bin_data[bv.get("byteOffset", 0) : bv.get("byteOffset", 0) + bv["byteLength"]]
            comp_bytes, mime = _compress_image(raw_img, needs_alpha, dim, tmp_dir, old_i)
            bv_i = add_bv(comp_bytes)
            img_remap[old_i] = len(new_imgs)
            new_imgs.append({"bufferView": bv_i, "mimeType": mime})
            new_texs.append({"source": img_remap[old_i]})

        for m in mats:
            pbr_in = m.get("pbrMetallicRoughness") or {}
            pbr_out: dict[str, Any] = {}
            for k in ("baseColorFactor", "metallicFactor", "roughnessFactor"):
                if k in pbr_in:
                    pbr_out[k] = pbr_in[k]
            for tk in ("baseColorTexture", "metallicRoughnessTexture"):
                tr = pbr_in.get(tk)
                if tr and "index" in tr:
                    si = texs[tr["index"]].get("source")
                    if si in img_remap:
                        pbr_out[tk] = {"index": img_remap[si]}
            m_out: dict[str, Any] = {"name": m.get("name", "mat"), "pbrMetallicRoughness": pbr_out}
            nt = m.get("normalTexture")
            if nt and "index" in nt:
                si = texs[nt["index"]].get("source")
                if si in img_remap:
                    m_out["normalTexture"] = {"index": img_remap[si]}
            for k in ("alphaMode", "doubleSided"):
                if k in m:
                    m_out[k] = m[k]
            new_mats.append(m_out)

        # Fusionar primitivas por (role, matIdx) para reducir miles de nodos a ~25-40 mallas óptimas
        merged: dict[tuple[str, int | None], dict[str, Any]] = {}
        steer_xs, steer_ys, steer_zs = [], [], []
        for pr in all_prims:
            role = pr["role"]
            if role.startswith("wheel_"):
                pos, nrm, uv, idx = _extract_fr_wheel_prim(pr["pos"], pr["nrm"], pr["uv"], pr["idx"], fr_hub)
                if not idx:
                    continue
            else:
                pos = pr["pos"]
                nrm = pr["nrm"] or [(0.0, 1.0, 0.0)] * len(pos)
                uv = pr["uv"] or [(0.0, 0.0)] * len(pos)
                idx = pr["idx"]
                if role == "steer":
                    for px, py, pz in pos:
                        steer_xs.append(px); steer_ys.append(py); steer_zs.append(pz)
            key = (role, pr["matIdx"])
            b = merged.get(key)
            if b is None:
                b = {"role": role, "matIdx": pr["matIdx"], "matName": pr["matName"], "pos": [], "nrm": [], "uv": [], "idx": []}
                merged[key] = b
            base_v = len(b["pos"])
            b["pos"].extend(pos)
            b["nrm"].extend(nrm)
            b["uv"].extend(uv)
            b["idx"].extend(v + base_v for v in idx)

        for mi_idx, b in enumerate(merged.values()):
            pos, nrm, uv, idx = b["pos"], b["nrm"], b["uv"], b["idx"]
            if not idx:
                continue
            p_bv = add_bv(b"".join(struct.pack("<fff", *v) for v in pos), 34962)
            n_bv = add_bv(b"".join(struct.pack("<fff", *v) for v in nrm), 34962)
            u_bv = add_bv(b"".join(struct.pack("<ff", *v) for v in uv), 34962)
            use_u32 = max(idx) > 65535
            i_bv = add_bv(b"".join(struct.pack("<I" if use_u32 else "<H", v) for v in idx), 34963)
            p_min = [min(v[c] for v in pos) for c in range(3)]
            p_max = [max(v[c] for v in pos) for c in range(3)]

            p_acc = len(new_accs); new_accs.append({"bufferView": p_bv, "componentType": 5126, "count": len(pos), "type": "VEC3", "min": p_min, "max": p_max})
            n_acc = len(new_accs); new_accs.append({"bufferView": n_bv, "componentType": 5126, "count": len(nrm), "type": "VEC3"})
            u_acc = len(new_accs); new_accs.append({"bufferView": u_bv, "componentType": 5126, "count": len(uv), "type": "VEC2"})
            i_acc = len(new_accs); new_accs.append({"bufferView": i_bv, "componentType": 5125 if use_u32 else 5123, "count": len(idx), "type": "SCALAR"})

            prim_out: dict[str, Any] = {"attributes": {"POSITION": p_acc, "NORMAL": n_acc, "TEXCOORD_0": u_acc}, "indices": i_acc}
            if b["matIdx"] is not None:
                prim_out["material"] = b["matIdx"]
            role = b["role"]
            node_name = role if role.startswith("wheel_") else (f"steer_wheel_{mi_idx}" if role == "steer" else f"body_{b['matName']}_{mi_idx}")
            mesh_i = len(new_meshes)
            new_meshes.append({"name": node_name, "primitives": [prim_out]})
            new_nodes.append({"name": node_name, "mesh": mesh_i})

        while len(new_bin) & 3:
            new_bin.append(0)
        asset_out = {"version": "2.0", "generator": "Carreras WebGPU Sketchfab Car Importer"}
        if isinstance(gltf.get("asset", {}).get("extras"), dict):
            asset_out["extras"] = gltf["asset"]["extras"]

        out_gltf = {
            "asset": asset_out,
            "scene": 0,
            "scenes": [{"nodes": list(range(len(new_nodes)))}],
            "nodes": new_nodes,
            "meshes": new_meshes,
            "materials": new_mats,
            "textures": new_texs,
            "images": new_imgs,
            "accessors": new_accs,
            "bufferViews": new_bvs,
            "buffers": [{"byteLength": len(new_bin)}],
        }
        j_bytes = json.dumps(out_gltf, separators=(",", ":")).encode("utf-8")
        while len(j_bytes) & 3:
            j_bytes += b" "

        os.makedirs(os.path.dirname(os.path.abspath(out_glb)), exist_ok=True)
        total_len = 12 + 8 + len(j_bytes) + 8 + len(new_bin)
        with open(out_glb, "wb") as f:
            f.write(struct.pack("<III", 0x46546C67, 2, total_len))
            f.write(struct.pack("<II", len(j_bytes), 0x4E4F534A))
            f.write(j_bytes)
            f.write(struct.pack("<II", len(new_bin), 0x004E4942))
            f.write(new_bin)

        steer_pivot = (
            [round((min(steer_xs) + max(steer_xs)) * 0.5, 3), round((min(steer_ys) + max(steer_ys)) * 0.5, 3), round((min(steer_zs) + max(steer_zs)) * 0.5, 3)]
            if steer_xs else None
        )
        return {
            "outGlb": out_glb,
            "sizeMb": round(total_len / (1024 * 1024), 2),
            "nodes": len(new_nodes),
            "images": len(new_imgs),
            "norm": norm_info,
            "wheelR": round(wheel_r, 3),
            "wheelbase": round(fr_hub[0] - rr_x, 3),
            "hubs": [
                [round(fr_hub[0], 3), round(fr_hub[1], 3), round(-fr_hub[2], 3)],
                [round(fr_hub[0], 3), round(fr_hub[1], 3), round(fr_hub[2], 3)],
                [round(rr_x, 3), round(fr_hub[1], 3), round(-rr_z, 3)],
                [round(rr_x, 3), round(fr_hub[1], 3), round(rr_z, 3)],
            ],
            "steerPivot": steer_pivot,
            "extras": asset_out.get("extras", {}),
        }


def main() -> int:
    ap = argparse.ArgumentParser(description="Convierte un coche de Sketchfab (.zip/.glb) en un único GLB WebGPU.")
    ap.add_argument("input", help="Ruta al .zip o .glb descargado de Sketchfab")
    ap.add_argument("output", help="Ruta de salida .glb (ej. models/cars/models/mi_coche.glb)")
    ap.add_argument("--max-tex", type=int, default=1024, help="Resolución máxima de textura (defecto: 1024)")
    ap.add_argument("--target-length", type=float, default=0.0, help="Longitud objetivo en metros (0 = auto)")
    ap.add_argument("--flip-front", action="store_true", help="Invierte morro/zaga 180° si auto-detección falla")
    ap.add_argument("--skip-mats", default="", help="Lista separada por comas de materiales a descartar (ej. blur wheels)")
    args = ap.parse_args()
    skip_set = {s.strip() for s in args.skip_mats.split(",") if s.strip()}
    res = convert_sketchfab_car(
        args.input, args.output, max_tex=args.max_tex, target_length=args.target_length, flip_front=args.flip_front, skip_mats=skip_set
    )
    print(json.dumps(res, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
