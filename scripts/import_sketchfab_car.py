#!/usr/bin/env python3
"""
scripts/import_sketchfab_car.py

Responsabilidad Única (SRP):
- Convertir y optimizar cualquier vehículo 3D descargado de Sketchfab (.glb o .zip) en un
  único archivo .glb autocontenido listo para Carreras WebGPU:
  1. Hornea la transformación Z-up -> Y-up de Sketchfab directamente en vértices y normales.
  2. Elimina planos de sombra del suelo (WorldGridMaterial).
  3. Extrae automáticamente una rueda canónica centrada en (0,0,0) (wheel_tyre / wheel_rim /
     wheel_disc) para que las 4 ruedas giren y direccionen en tiempo real, y renombra el volante
     (steer_wheel) para su animación en cockpit.
  4. Comprime las texturas baseColor embebidas (bufferView) con ffmpeg (<=1024 px, JPEG/PNG)
     y descarta mapas no muestreados para reducir modelos de ~50 MB a ~4-8 MB en un único .glb.
  5. Conserva asset.extras (autor, URL y licencia CC-BY) y muestra la ficha de hubs/créditos.
"""

from __future__ import annotations

import argparse
import shutil
import json
import math
import os
import struct
import subprocess
import tempfile
import zipfile
from typing import Any


def _pad4(b: bytes, ch: bytes = b"\x00") -> bytes:
    rem = len(b) & 3
    return b if rem == 0 else b + ch * (4 - rem)


def _load_glb(path: str) -> tuple[dict[str, Any], bytes]:
    with open(path, "rb") as f:
        raw = f.read()
    magic, ver, _ = struct.unpack_from("<III", raw, 0)
    if magic != 0x46546C67 or ver != 2:
        raise ValueError(f"Archivo GLB inválido: {path}")
    jlen, jtype = struct.unpack_from("<II", raw, 12)
    if jtype != 0x4E4F534A:
        raise ValueError("Falta chunk JSON en GLB")
    gltf = json.loads(raw[20 : 20 + jlen].decode("utf-8"))
    off = 20 + jlen
    blen, btype = struct.unpack_from("<II", raw, off)
    if btype != 0x004E4942:
        raise ValueError("Falta chunk BIN en GLB")
    return gltf, raw[off + 8 : off + 8 + blen]


def _extract_glb_from_input(in_path: str, tmp_dir: str) -> str:
    if in_path.lower().endswith(".glb"):
        return in_path
    if in_path.lower().endswith(".zip"):
        with zipfile.ZipFile(in_path, "r") as zf:
            glbs = [n for n in zf.namelist() if n.lower().endswith(".glb") and not n.startswith("__MACOSX")]
            if not glbs:
                raise ValueError("El .zip no contiene ningún archivo .glb")
            out = zf.extract(glbs[0], tmp_dir)
            return out
    raise ValueError("Entrada no soportada: usa .glb o .zip")


def _read_accessor(gltf: dict[str, Any], bin_data: bytes, acc_idx: int) -> tuple[list[Any], str]:
    acc = gltf["accessors"][acc_idx]
    bv = gltf["bufferViews"][acc["bufferView"]]
    offset = (bv.get("byteOffset") or 0) + (acc.get("byteOffset") or 0)
    count = acc["count"]
    ctype = acc["componentType"]
    atype = acc["type"]
    fmt_map = {5120: "b", 5121: "B", 5122: "h", 5123: "H", 5125: "I", 5126: "f"}
    ncomp_map = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}
    fmt_c = fmt_map[ctype]
    ncomp = ncomp_map[atype]
    stride = bv.get("byteStride") or (struct.calcsize(fmt_c) * ncomp)
    s_struct = struct.Struct("<" + fmt_c * ncomp)
    out = []
    for i in range(count):
        vals = s_struct.unpack_from(bin_data, offset + i * stride)
        out.append(vals[0] if ncomp == 1 else vals)
    return out, atype


def _is_z_up_root(gltf: dict[str, Any]) -> bool:
    nodes = gltf.get("nodes") or []
    if not nodes:
        return False
    m = nodes[0].get("matrix")
    if not m or len(m) != 16:
        return False
    return abs(m[6] + 1.0) < 1e-4 and abs(m[9] - 1.0) < 1e-4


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
            q_val = "82" if needs_alpha else "76"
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
    """Extrae los triángulos de la rueda delantera derecha (x>0, z>0) y los centra en (0,0,0)."""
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


def convert_sketchfab_car(in_path: str, out_glb: str, max_tex: int = 1024) -> dict[str, Any]:
    """Convierte y optimiza un coche de Sketchfab en un único GLB autocontenido para Carreras WebGPU."""
    with tempfile.TemporaryDirectory() as tmp_dir:
        src_glb = _extract_glb_from_input(in_path, tmp_dir)
        gltf, bin_data = _load_glb(src_glb)
        z_up = _is_z_up_root(gltf)

        def xform(v: tuple[float, float, float]) -> tuple[float, float, float]:
            return (v[0], v[2], -v[1]) if z_up else v

        # 1. Identificar imágenes usadas (baseColorTexture, normalTexture y metallicRoughnessTexture)
        mats = gltf.get("materials") or []
        texs = gltf.get("textures") or []
        imgs = gltf.get("images") or []
        bvs = gltf.get("bufferViews") or []

        used_img_spec: dict[int, tuple[bool, int]] = {}
        def _mark_tex(t_ref: dict[str, Any] | None, needs_alpha: bool, dim: int) -> None:
            if not t_ref or "index" not in t_ref:
                return
            t_obj = texs[t_ref["index"]]
            if "source" not in t_obj:
                return
            si = t_obj["source"]
            prev_a, prev_d = used_img_spec.get(si, (False, 0))
            used_img_spec[si] = (prev_a or needs_alpha, max(prev_d, dim))

        pbr_aux_dim = max(256, max_tex // 2)
        for m in mats:
            pbr = m.get("pbrMetallicRoughness") or {}
            is_alpha = (m.get("alphaMode") in ("BLEND", "MASK")) or ("window" in (m.get("name") or "").lower()) or ("sticker" in (m.get("name") or "").lower())
            _mark_tex(pbr.get("baseColorTexture"), is_alpha, max_tex)
            _mark_tex(m.get("normalTexture"), False, pbr_aux_dim)
            _mark_tex(pbr.get("metallicRoughnessTexture"), False, pbr_aux_dim)

        # 2. Leer primitivas, calcular hub exacto de la rueda delantera derecha (x>0, z>0)
        fr_xs: list[float] = []
        fr_ys: list[float] = []
        fr_zs: list[float] = []
        rr_xs: list[float] = []
        rr_zs: list[float] = []
        all_prims: list[dict[str, Any]] = []

        for nd in gltf.get("nodes") or []:
            if "mesh" not in nd:
                continue
            mesh = gltf["meshes"][nd["mesh"]]
            for pr in mesh.get("primitives") or []:
                attrs = pr.get("attributes") or {}
                if "POSITION" not in attrs or "indices" not in pr:
                    continue
                mi = pr.get("material")
                m_name = (mats[mi].get("name") or "") if mi is not None else ""
                ml = m_name.lower()
                if "worldgrid" in ml or "ground_ao" in ml or "shadow" in ml:
                    continue
                pos_raw, _ = _read_accessor(gltf, bin_data, attrs["POSITION"])
                pos = [xform(v) for v in pos_raw]
                nrm = [xform(v) for v in _read_accessor(gltf, bin_data, attrs["NORMAL"])[0]] if "NORMAL" in attrs else None
                uv = _read_accessor(gltf, bin_data, attrs["TEXCOORD_0"])[0] if "TEXCOORD_0" in attrs else None
                idx, _ = _read_accessor(gltf, bin_data, pr["indices"])

                if any(k in ml for k in ("tyre", "tire", "rim")):
                    for px, py, pz in pos:
                        if px > 0.2 and pz > 0.2:
                            fr_xs.append(px); fr_ys.append(py); fr_zs.append(pz)
                        elif px < -0.2 and pz > 0.2:
                            rr_xs.append(px); rr_zs.append(pz)
                all_prims.append({"matIdx": mi, "matName": m_name, "pos": pos, "nrm": nrm, "uv": uv, "idx": idx})

        if fr_xs:
            fr_hub = ((min(fr_xs) + max(fr_xs)) * 0.5, (min(fr_ys) + max(fr_ys)) * 0.5, (min(fr_zs) + max(fr_zs)) * 0.5)
            wheel_r = (max(fr_ys) - min(fr_ys)) * 0.5
        else:
            fr_hub = (1.38, 0.345, 0.86)
            wheel_r = 0.345
        rr_x = (min(rr_xs) + max(rr_xs)) * 0.5 if rr_xs else -1.25
        rr_z = (min(rr_zs) + max(rr_zs)) * 0.5 if rr_zs else fr_hub[2]

        # 3. Construir el nuevo GLB limpio y comprimido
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

        # Comprimir texturas PBR (baseColor, normal y metallicRoughness) en WebP/JPEG embebido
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
            if "baseColorFactor" in pbr_in:
                pbr_out["baseColorFactor"] = pbr_in["baseColorFactor"]
            if "metallicFactor" in pbr_in:
                pbr_out["metallicFactor"] = pbr_in["metallicFactor"]
            if "roughnessFactor" in pbr_in:
                pbr_out["roughnessFactor"] = pbr_in["roughnessFactor"]
            bt = pbr_in.get("baseColorTexture")
            if bt and "index" in bt:
                si = texs[bt["index"]].get("source")
                if si in img_remap:
                    pbr_out["baseColorTexture"] = {"index": img_remap[si]}
            mrt = pbr_in.get("metallicRoughnessTexture")
            if mrt and "index" in mrt:
                si = texs[mrt["index"]].get("source")
                if si in img_remap:
                    pbr_out["metallicRoughnessTexture"] = {"index": img_remap[si]}
            m_out: dict[str, Any] = {"name": m.get("name", "mat"), "pbrMetallicRoughness": pbr_out}
            nt = m.get("normalTexture")
            if nt and "index" in nt:
                si = texs[nt["index"]].get("source")
                if si in img_remap:
                    m_out["normalTexture"] = {"index": img_remap[si]}
            if "alphaMode" in m:
                m_out["alphaMode"] = m["alphaMode"]
            if "doubleSided" in m:
                m_out["doubleSided"] = m["doubleSided"]
            new_mats.append(m_out)

        steer_xs: list[float] = []
        steer_ys: list[float] = []
        steer_zs: list[float] = []

        for pi, pr in enumerate(all_prims):
            ml = pr["matName"].lower()
            is_wheel_part = any(k in ml for k in ("tyre", "tire", "rim", "brake_disc"))
            is_steer = "steering_wheel" in ml
            if is_wheel_part:
                pos, nrm, uv, idx = _extract_fr_wheel_prim(pr["pos"], pr["nrm"], pr["uv"], pr["idx"], fr_hub)
                if not idx:
                    continue
                node_name = "wheel_rim" if "rim" in ml else ("wheel_disc" if "brake_disc" in ml else "wheel_tyre")
            else:
                pos = pr["pos"]
                nrm = pr["nrm"] or [(0.0, 1.0, 0.0)] * len(pos)
                uv = pr["uv"] or [(0.0, 0.0)] * len(pos)
                idx = pr["idx"]
                if is_steer:
                    for px, py, pz in pos:
                        steer_xs.append(px); steer_ys.append(py); steer_zs.append(pz)
                    node_name = f"steer_wheel_{pi}"
                else:
                    node_name = f"body_{pr['matName']}_{pi}"

            p_bytes = b"".join(struct.pack("<fff", *v) for v in pos)
            n_bytes = b"".join(struct.pack("<fff", *v) for v in nrm)
            u_bytes = b"".join(struct.pack("<ff", *v) for v in uv)
            use_u32 = max(idx) > 65535
            i_bytes = b"".join(struct.pack("<I" if use_u32 else "<H", v) for v in idx)

            p_bv = add_bv(p_bytes, 34962)
            n_bv = add_bv(n_bytes, 34962)
            u_bv = add_bv(u_bytes, 34962)
            i_bv = add_bv(i_bytes, 34963)

            mins = [min(v[k] for v in pos) for k in range(3)]
            maxs = [max(v[k] for v in pos) for k in range(3)]
            p_acc = len(new_accs); new_accs.append({"bufferView": p_bv, "componentType": 5126, "count": len(pos), "type": "VEC3", "min": mins, "max": maxs})
            n_acc = len(new_accs); new_accs.append({"bufferView": n_bv, "componentType": 5126, "count": len(nrm), "type": "VEC3"})
            u_acc = len(new_accs); new_accs.append({"bufferView": u_bv, "componentType": 5126, "count": len(uv), "type": "VEC2"})
            i_acc = len(new_accs); new_accs.append({"bufferView": i_bv, "componentType": 5125 if use_u32 else 5123, "count": len(idx), "type": "SCALAR"})

            prim_obj: dict[str, Any] = {"attributes": {"POSITION": p_acc, "NORMAL": n_acc, "TEXCOORD_0": u_acc}, "indices": i_acc}
            if pr["matIdx"] is not None:
                prim_obj["material"] = pr["matIdx"]
            m_i = len(new_meshes)
            new_meshes.append({"name": node_name, "primitives": [prim_obj]})
            new_nodes.append({"name": node_name, "mesh": m_i})

        out_gltf: dict[str, Any] = {
            "asset": gltf.get("asset", {"version": "2.0"}),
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
        j_bytes = _pad4(json.dumps(out_gltf, separators=(",", ":")).encode("utf-8"), b" ")
        b_bytes = _pad4(bytes(new_bin), b"\x00")
        total_len = 12 + 8 + len(j_bytes) + 8 + len(b_bytes)
        os.makedirs(os.path.dirname(os.path.abspath(out_glb)), exist_ok=True)
        with open(out_glb, "wb") as f:
            f.write(struct.pack("<III", 0x46546C67, 2, total_len))
            f.write(struct.pack("<II", len(j_bytes), 0x4E4F534A))
            f.write(j_bytes)
            f.write(struct.pack("<II", len(b_bytes), 0x004E4942))
            f.write(b_bytes)

        steer_pivot = (
            [round((min(steer_xs) + max(steer_xs)) * 0.5, 3), round((min(steer_ys) + max(steer_ys)) * 0.5, 3), round((min(steer_zs) + max(steer_zs)) * 0.5, 3)]
            if steer_xs else [0.0, 0.72, -0.40]
        )
        hubs = [
            [round(fr_hub[0], 3), round(fr_hub[1], 3), round(-fr_hub[2], 3)],
            [round(fr_hub[0], 3), round(fr_hub[1], 3), round(fr_hub[2], 3)],
            [round(rr_x, 3), round(fr_hub[1], 3), round(-rr_z, 3)],
            [round(rr_x, 3), round(fr_hub[1], 3), round(rr_z, 3)],
        ]
        return {
            "outGlb": out_glb,
            "sizeMb": round(os.path.getsize(out_glb) / (1024 * 1024), 2),
            "nodes": len(new_nodes),
            "images": len(new_imgs),
            "wheelR": round(wheel_r, 3),
            "wheelbase": round(fr_hub[0] - rr_x, 3),
            "hubs": hubs,
            "steerPivot": steer_pivot,
            "extras": (gltf.get("asset") or {}).get("extras") or {},
        }


def main() -> int:
    ap = argparse.ArgumentParser(description="Convierte y optimiza un coche de Sketchfab (.glb/.zip) en un único GLB.")
    ap.add_argument("input", help="Ruta al archivo .glb o .zip de Sketchfab")
    ap.add_argument("output", help="Ruta de salida del .glb único optimizado")
    ap.add_argument("--max-tex", type=int, default=1024, help="Resolución máxima de texturas (default: 1024)")
    args = ap.parse_args()
    res = convert_sketchfab_car(args.input, args.output, max_tex=args.max_tex)
    print(json.dumps(res, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
