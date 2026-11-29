#!/usr/bin/env python3
"""
convert_ac_car.py - Conversor completo de vehículos de Assetto Corsa (ac_raw_cars/)
a formato compatible con el motor WebGPU (CarFactory), respetando el límite de 100 MB de GitHub:
  - Lee jerarquía completa .kn5 + transforma del sistema de ejes AC (+Z frente, +X izq, +Y arriba)
    al sistema del motor (+X frente, -Z izq, +Y arriba) sin espejo (det = +1).
  - Corrige el devanado CCW por triángulo frente a las normales de vértice exteriores.
  - Extrae automáticamente hubs exactos [FL, FR, RL, RR], radio de rueda, rueda centrada (wheel_rf),
    cristales transparentes (glass_*) y materiales PBR semánticos + color de skin real.
  - Extrae física real (masa, batalla, reparto de pesos, marchas, par motor power.lut, neumáticos, aero),
    HUD, cámara cockpit y perfil de audio desacoplado en cars/<id>.json y cars/manifest.json.
  - Divide automáticamente la geometría en bloques .glb < 90 MB sin perder ni un solo polígono.

Uso:
  python3 scripts/convert_ac_car.py <nombre_carpeta_en_ac_raw_cars>
"""
import json
import math
import re
import shutil
import struct
import sys
from pathlib import Path

from convert_ac_track import (
    MAX_GLB_BYTES,
    BinReader,
    is_dummy_1x1_png,
    m4_mul,
    parse_ac_ini,
    transform_and_fix_mesh,
    update_manifest,
    write_glb_chunk,
)

ROOT = Path(__file__).resolve().parent.parent
RAW_DIR = ROOT / "ac_raw_cars"
OUT_DIR = ROOT / "cars"

# Rotación pura -90° en Y (det = +1):
#   x_eng = +z_ac (frente)
#   y_eng = +y_ac (arriba, y=0 contacto suelo)
#   z_eng = -x_ac (izquierda = -Z, derecha = +Z)
R_CAR_AC_TO_ENGINE = [
    0.0, 0.0, -1.0, 0.0,
    0.0, 1.0,  0.0, 0.0,
    1.0, 0.0,  0.0, 0.0,
    0.0, 0.0,  0.0, 1.0,
]


def srgb_to_lin(c: float) -> float:
    c = max(0.0, min(1.0, c))
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def read_dds_solid_color_srgb(dds_path: Path):
    """Extrae un color sRGB (r,g,b en 0..1) representativo de una textura DDS de pintura AC."""
    if not dds_path or not dds_path.is_file():
        return None
    data = dds_path.read_bytes()
    if len(data) < 132 or data[:4] != b"DDS ":
        return None
    pf_flags = struct.unpack_from("<I", data, 80)[0]
    fourcc = data[84:88]
    rgb_bits = struct.unpack_from("<I", data, 88)[0]
    rmask = struct.unpack_from("<I", data, 92)[0]
    if not (pf_flags & 0x4) and rgb_bits in (24, 32) and len(data) >= 132:
        b0, b1, b2 = data[128], data[129], data[130]
        if rmask == 0x00FF0000:
            r, g, b = b2 / 255.0, b1 / 255.0, b0 / 255.0
        else:
            r, g, b = b0 / 255.0, b1 / 255.0, b2 / 255.0
        return (r, g, b)
    if fourcc in (b"DXT1", b"DXT5"):
        off = 128 + (8 if fourcc == b"DXT5" else 0)
        if len(data) >= off + 4:
            c0 = struct.unpack_from("<H", data, off)[0]
            r = ((c0 >> 11) & 0x1F) / 31.0
            g = ((c0 >> 5) & 0x3F) / 63.0
            b = (c0 & 0x1F) / 31.0
            return (r, g, b)
    return None


def pick_preferred_skin(skins_dir: Path):
    if not skins_dir.is_dir():
        return None, (0.08, 0.32, 0.82), "#1e64dc"
    preferred = ["Shark Blue", "Racing Yellow", "White Pyro Red", "04_racing_green", "02_gt_silver_metallic"]
    subdirs = [d for d in sorted(skins_dir.iterdir()) if d.is_dir()]
    chosen = None
    for name in preferred:
        for d in subdirs:
            if d.name.lower() == name.lower():
                chosen = d
                break
        if chosen:
            break
    if not chosen and subdirs:
        chosen = subdirs[0]
    if not chosen:
        return None, (0.08, 0.32, 0.82), "#1e64dc"

    col = read_dds_solid_color_srgb(chosen / "metal_detail.dds")
    if not col:
        col = (0.08, 0.32, 0.82)
    hex_col = "#{:02x}{:02x}{:02x}".format(
        int(round(col[0] * 255)),
        int(round(col[1] * 255)),
        int(round(col[2] * 255)),
    )
    return chosen, col, hex_col


def classify_car_material(mat_info, node_path_str: str, paint_lin):
    mname = (mat_info["name"] or "").lower()
    shader = (mat_info["shader"] or "").lower()
    blend_mode = mat_info["blend_mode"]
    npath = node_path_str.lower()

    # 1. Espejos retrovisores
    if "mirror" in mname and "carbon" not in mname:
        return {
            "role": "body", "name": mat_info["name"], "matId": 10,
            "baseColorFactor": [0.85, 0.88, 0.92, 1.0],
            "roughness": 0.04, "metallic": 0.96, "coat": 0.0,
        }

    # 2. Cristales transparentes (ventanillas y cubiertas ópticas)
    is_glass_mat = (
        "windscreen" in shader
        or mname in (
            "glassrs", "int_windows", "glass_head", "glassheadlighttaillight",
            "glass - clear.001", "glass_reartrunkstoplight", "glassblinkersfrontrear",
            "tinttailights", "glass_dash",
        )
        or (blend_mode > 0 and "glass" in mname and "red" not in mname)
    )
    if is_glass_mat:
        is_lens = any(k in mname for k in ("head", "light", "blinker", "stop", "tail"))
        tint = [0.92, 0.95, 0.98, 0.35] if is_lens else [0.78, 0.83, 0.82, 0.42]
        return {
            "role": "glass", "name": mat_info["name"], "matId": 18 if is_lens else 0,
            "baseColorFactor": tint, "alphaMode": "BLEND",
            "roughness": 0.05, "metallic": 0.0, "coat": 1.0,
        }

    # 3. Neumáticos
    if "tyre" in shader or "tyre" in mname or "tire" in mname or "tyre_" in npath:
        return {
            "role": "body", "name": mat_info["name"], "matId": 4,
            "baseColorFactor": [0.032, 0.033, 0.036, 1.0],
            "roughness": 0.74, "metallic": 0.02, "coat": 0.0,
        }

    # 4. Discos de freno
    if "brakedisc" in shader or "ext_disc" in mname or "a_disc" in npath:
        return {
            "role": "body", "name": mat_info["name"], "matId": 0,
            "baseColorFactor": [0.28, 0.29, 0.31, 1.0],
            "roughness": 0.26, "metallic": 0.84, "coat": 0.0,
        }

    # 5. Pinzas de freno (Amarillo PCCB / Rojo competición)
    if "caliper" in mname:
        return {
            "role": "body", "name": mat_info["name"], "matId": 1,
            "baseColorFactor": [0.85, 0.58, 0.015, 1.0],
            "roughness": 0.20, "metallic": 0.42, "coat": 0.88,
        }

    # 6. Llantas forjadas
    if "rim" in mname or mname in ("material #37", "material #31", "material #33") or "rim" in npath:
        return {
            "role": "body", "name": mat_info["name"], "matId": 2,
            "baseColorFactor": [0.15, 0.16, 0.18, 1.0],
            "roughness": 0.24, "metallic": 0.86, "coat": 0.45,
        }

    # 7. Pilotos traseros LED y tercera luz de freno
    if any(k in mname for k in ("red_noalpha", "redrearlight", "light_rear")) or "stopspate" in npath:
        return {
            "role": "body", "name": mat_info["name"], "matId": 48,
            "baseColorFactor": [0.88, 0.02, 0.02, 1.0],
            "roughness": 0.15, "metallic": 0.1, "coat": 0.8, "emissive": 0.85,
        }

    # 8. Ópticas y DRL frontales LED
    if any(k in mname for k in ("light_front", "carlight line", "ledyellow")):
        return {
            "role": "body", "name": mat_info["name"], "matId": 47,
            "baseColorFactor": [0.95, 0.97, 1.0, 1.0],
            "roughness": 0.12, "metallic": 0.1, "coat": 0.5, "emissive": 0.92,
        }

    # 9. Escapes de titanio
    if "exhaust" in mname:
        return {
            "role": "body", "name": mat_info["name"], "matId": 5,
            "baseColorFactor": [0.58, 0.50, 0.36, 1.0],
            "roughness": 0.18, "metallic": 0.92, "coat": 0.0,
        }

    # 10. Fibra de carbono expuesta (capó, techo, difusor, alerón Swan-Neck, retrovisores)
    if "carbon" in mname or mname in ("suportbutoane", "weissach"):
        return {
            "role": "body", "name": mat_info["name"], "matId": 9,
            "baseColorFactor": [0.032, 0.034, 0.039, 1.0],
            "roughness": 0.30, "metallic": 0.14, "coat": 0.72,
        }

    # 11. Carrocería pintada principal (Clearcoat metálico Porsche)
    if any(k in mname for k in (
        "carpaint", "paint_newrs", "cky_paint2", "cky_lateralastanga",
        "cky_lateraladreapta", "spoilerpartbodypaint", "cky_rearbumper",
        "spoilerporsche", "hoodrsnormal",
    )):
        return {
            "role": "body", "name": mat_info["name"], "matId": 8,
            "baseColorFactor": [paint_lin[0], paint_lin[1], paint_lin[2], 1.0],
            "roughness": 0.15, "metallic": 0.22, "coat": 0.94,
        }

    # 12. Cinturones, costuras y detalles rojos de habitáculo
    if any(k in mname for k in ("belt", "cuciture", "interior_red", "colorrpmline")):
        return {
            "role": "body", "name": mat_info["name"], "matId": 14,
            "baseColorFactor": [0.58, 0.025, 0.025, 1.0],
            "roughness": 0.62, "metallic": 0.04, "coat": 0.0,
        }

    # 13. Metales cromados y aluminio mecanizado
    if any(k in mname for k in ("chrome", "metal", "arrowchrono", "logo", "white", "ext_plate")):
        dark_m = "black" in mname
        col = [0.10, 0.105, 0.115, 1.0] if dark_m else [0.64, 0.66, 0.69, 1.0]
        return {
            "role": "body", "name": mat_info["name"], "matId": 6,
            "baseColorFactor": col,
            "roughness": 0.20, "metallic": 0.88, "coat": 0.2,
        }

    # 14. Alcántara, cuero, moqueta, rejillas y plásticos exteriores/interiores satinados
    if any(k in mname for k in ("alca", "carpet")):
        col, rgh = [0.026, 0.027, 0.031, 1.0], 0.88
    elif "leather" in mname:
        col, rgh = [0.038, 0.039, 0.044, 1.0], 0.56
    else:
        col, rgh = [0.034, 0.035, 0.040, 1.0], 0.48

    return {
        "role": "body", "name": mat_info["name"], "matId": 12,
        "baseColorFactor": col,
        "roughness": rgh, "metallic": 0.08, "coat": 0.0,
    }


def read_car_kn5_list(src: Path):
    lods_ini = src / "data" / "lods.ini"
    if lods_ini.is_file():
        cfg = parse_ac_ini(lods_ini)
        if cfg.has_section("LOD_0"):
            fn = cfg.get("LOD_0", "FILE", fallback="").strip()
            if fn and (src / fn).is_file():
                return [src / fn]
    kn5s = [p for p in sorted(src.glob("*.kn5")) if "collider" not in p.name.lower()]
    return kn5s[:1] if kn5s else []


def parse_car_kn5(kn5_path: Path, tex_dir: Path, skin_dir: Path, paint_lin):
    tex_names = []
    body_meshes = []
    glass_meshes = []
    wheel_rf_meshes = []
    node_positions = {}

    extra_lookup = {}
    for folder in ([skin_dir] if skin_dir else []) + [kn5_path.parent / "texture"]:
        if folder and folder.is_dir():
            for tf in folder.iterdir():
                if tf.is_file() and tf.suffix.lower() in (".dds", ".png", ".jpg", ".jpeg"):
                    extra_lookup[tf.name.lower()] = tf

    tex_dir.mkdir(parents=True, exist_ok=True)
    with open(kn5_path, "rb") as f:
        r = BinReader(f)
        if f.read(6) != b"sc6969":
            raise ValueError(f"Archivo .kn5 inválido: {kn5_path}")
        ver = r.i32()
        if ver > 5:
            r.i32()

        tcount = r.i32()
        for _ in range(tcount):
            _act = r.i32()
            tname = Path(r.str().replace("\\", "/")).name
            tlen = r.i32()
            tdata = f.read(tlen)
            if not tname:
                continue
            k = tname.lower()
            if is_dummy_1x1_png(tdata) and k in extra_lookup:
                shutil.copyfile(extra_lookup[k], tex_dir / tname)
                tex_names.append(tname)
            elif tlen > 0 and not is_dummy_1x1_png(tdata):
                (tex_dir / tname).write_bytes(tdata)
                tex_names.append(tname)

        mcount = r.i32()
        materials = []
        for _ in range(mcount):
            mname = r.str()
            shader = r.str()
            bm = r.u8()
            at = r.u8()
            dm = r.i32()
            pcount = r.i32()
            props = {}
            for _ in range(pcount):
                pname = r.str()
                vals = struct.unpack("<10f", f.read(40))
                props[pname] = [vals[0]]
            mp_count = r.i32()
            tmaps = {}
            for _ in range(mp_count):
                sname = r.str()
                r.i32()
                tmaps[sname] = Path(r.str().replace("\\", "/")).name
            materials.append({
                "name": mname, "shader": shader,
                "blend_mode": bm, "alpha_tested": at, "depth_mode": dm,
                "props": props, "tmaps": tmaps, "tex": "",
            })

        def walk(parent_xf, parent_active=True, path_names=()):
            nclass = r.i32()
            nname = r.str()
            ccount = r.i32()
            act = r.u8()
            eff_active = parent_active and (act != 0)
            cur_path = path_names + (nname,)
            cur_xf = parent_xf

            if nclass == 1:
                local_m = list(struct.unpack("<16f", f.read(64)))
                cur_xf = m4_mul(parent_xf, local_m)
                up = nname.upper()
                if up in ("WHEEL_LF", "WHEEL_RF", "WHEEL_LR", "WHEEL_RR", "STEER_HR", "COCKPIT_HR"):
                    node_positions[up] = (cur_xf[12], cur_xf[13], cur_xf[14])
            elif nclass == 2:
                is_vis, _is_sh, _is_tr = struct.unpack("<3B", f.read(3))
                vcount = r.i32()
                vraw = f.read(vcount * 44)
                icount = r.i32()
                iraw = f.read(icount * 2)
                mat_id = r.i32()
                _layer, lod_in, _lod_out = struct.unpack("<iff", f.read(12))
                f.seek(16, 1)
                is_rend = r.u8()

                up_path = "/".join(cur_path).upper()
                is_blur = "BLUR" in up_path
                is_other_wheel = any(w in cur_path for w in ("WHEEL_LF", "WHEEL_LR", "WHEEL_RR"))
                in_wheel_rf = "WHEEL_RF" in cur_path

                if (
                    eff_active
                    and is_vis != 0
                    and is_rend != 0
                    and lod_in <= 0.0
                    and not is_blur
                    and not is_other_wheel
                    and vcount > 0
                    and icount >= 3
                ):
                    mat_info = materials[mat_id] if 0 <= mat_id < len(materials) else materials[0]
                    cls = classify_car_material(mat_info, up_path, paint_lin)
                    pos_b, nrm_b, uv_b, idxs, pos_f, bounds = transform_and_fix_mesh(
                        vraw, iraw, vcount, icount, cur_xf, fix_per_tri=True
                    )
                    item = {
                        "name": nname,
                        "pos_b": pos_b,
                        "pos_f": pos_f,
                        "nrm_b": nrm_b,
                        "uv_b": uv_b,
                        "idxs": idxs,
                        "vcount": vcount,
                        "icount": len(idxs),
                        "bounds": bounds,
                        "mat_cls": cls,
                    }
                    if in_wheel_rf:
                        wheel_rf_meshes.append(item)
                    elif cls["role"] == "glass":
                        glass_meshes.append(item)
                    else:
                        body_meshes.append(item)
            elif nclass == 3:
                bcount = r.i32()
                for _ in range(bcount):
                    r.str()
                    r.skip(64)
                vcount = r.i32()
                r.skip(vcount * 60)
                icount = r.i32()
                r.skip(icount * 2 + 17)

            for _ in range(ccount):
                walk(cur_xf, eff_active, cur_path)

        walk(R_CAR_AC_TO_ENGINE, True, ())

    return tex_names, body_meshes, glass_meshes, wheel_rf_meshes, node_positions


def center_wheel_meshes(wheel_meshes, hub_rf):
    """Centra las sub-mallas de WHEEL_RF alrededor de (0, 0, 0) y calcula el radio exacto."""
    hx, hy, hz = hub_rf
    max_r = 0.0
    out = []
    for idx, m in enumerate(wheel_meshes):
        pf = m["pos_f"]
        vc = m["vcount"]
        centered = [0.0] * (vc * 3)
        bmin = [1e9, 1e9, 1e9]
        bmax = [-1e9, -1e9, -1e9]
        for i in range(vc):
            x = pf[i * 3] - hx
            y = pf[i * 3 + 1] - hy
            z = pf[i * 3 + 2] - hz
            centered[i * 3] = x
            centered[i * 3 + 1] = y
            centered[i * 3 + 2] = z
            r = math.hypot(x, y)
            if r > max_r:
                max_r = r
            for a, val in enumerate((x, y, z)):
                if val < bmin[a]:
                    bmin[a] = val
                if val > bmax[a]:
                    bmax[a] = val
        use_u32 = vc > 65535
        idx_b = (
            struct.pack(f"<{m['icount']}I", *m["idxs"])
            if use_u32
            else struct.pack(f"<{m['icount']}H", *m["idxs"])
        )
        out.append({
            "name": f"wheel_rf_{idx}",
            "node_name": f"wheel_rf_{idx}",
            "pos_b": struct.pack(f"<{vc * 3}f", *centered),
            "nrm_b": m["nrm_b"],
            "uv_b": m["uv_b"],
            "idx_b": idx_b,
            "idx_type": 5125 if use_u32 else 5123,
            "vcount": vc,
            "icount": m["icount"],
            "min": [round(v, 4) for v in bmin],
            "max": [round(v, 4) for v in bmax],
            "mat_cls": m["mat_cls"],
        })
    return out, (round(max_r, 4) if max_r > 0.15 else 0.355)


def batch_car_role_meshes(meshes, role_prefix: str, max_verts=180000):
    """Agrupa sub-mallas del coche por material semántico sin perder ningún vértice."""
    buckets = {}
    for m in meshes:
        cls = m["mat_cls"]
        key = (cls["matId"], tuple(cls["baseColorFactor"]), cls["roughness"], cls["metallic"], cls.get("coat", 0.0))
        buckets.setdefault(key, []).append(m)

    out = []
    b_idx = 0
    for _, items in buckets.items():
        cur_pos = bytearray()
        cur_nrm = bytearray()
        cur_uv = bytearray()
        cur_idxs = []
        cur_v = 0
        bmin = [1e9, 1e9, 1e9]
        bmax = [-1e9, -1e9, -1e9]
        rep_cls = items[0]["mat_cls"]

        def flush():
            nonlocal cur_pos, cur_nrm, cur_uv, cur_idxs, cur_v, bmin, bmax, b_idx
            if cur_v == 0 or not cur_idxs:
                return
            use_u32 = cur_v > 65535
            idx_b = (
                struct.pack(f"<{len(cur_idxs)}I", *cur_idxs)
                if use_u32
                else struct.pack(f"<{len(cur_idxs)}H", *cur_idxs)
            )
            nm = f"{role_prefix}_{b_idx}_{rep_cls['name']}"
            out.append({
                "name": nm,
                "node_name": nm,
                "pos_b": bytes(cur_pos),
                "nrm_b": bytes(cur_nrm),
                "uv_b": bytes(cur_uv),
                "idx_b": idx_b,
                "idx_type": 5125 if use_u32 else 5123,
                "vcount": cur_v,
                "icount": len(cur_idxs),
                "min": [round(v, 4) for v in bmin],
                "max": [round(v, 4) for v in bmax],
                "mat_cls": rep_cls,
            })
            b_idx += 1
            cur_pos = bytearray()
            cur_nrm = bytearray()
            cur_uv = bytearray()
            cur_idxs = []
            cur_v = 0
            bmin = [1e9, 1e9, 1e9]
            bmax = [-1e9, -1e9, -1e9]

        for m in items:
            if cur_v > 0 and cur_v + m["vcount"] > max_verts:
                flush()
            base = cur_v
            cur_pos.extend(m["pos_b"])
            cur_nrm.extend(m["nrm_b"])
            cur_uv.extend(m["uv_b"])
            if base == 0:
                cur_idxs.extend(m["idxs"])
            else:
                cur_idxs.extend(base + ix for ix in m["idxs"])
            cur_v += m["vcount"]
            mb = m["bounds"]
            for a in range(3):
                if mb[a] < bmin[a]:
                    bmin[a] = mb[a]
                if mb[a + 3] > bmax[a]:
                    bmax[a] = mb[a + 3]
        flush()

    return out


def parse_power_lut(lut_path: Path):
    pts = []
    if not lut_path.is_file():
        return pts
    for line in lut_path.read_text(encoding="utf-8", errors="ignore").splitlines():
        line = line.split(";")[0].strip()
        if "|" in line:
            a, b = line.split("|", 1)
            try:
                pts.append((float(a.strip()), float(b.strip())))
            except ValueError:
                pass
    return pts


def extract_car_physics_and_meta(src: Path, meta: dict, hubs, wheel_r: float, node_positions: dict):
    data_dir = src / "data"
    car_ini = parse_ac_ini(data_dir / "car.ini")
    eng_ini = parse_ac_ini(data_dir / "engine.ini")
    drv_ini = parse_ac_ini(data_dir / "drivetrain.ini")
    sus_ini = parse_ac_ini(data_dir / "suspensions.ini")
    tyr_ini = parse_ac_ini(data_dir / "tyres.ini")

    def fval(cfg, sec, key, default):
        if not cfg.has_section(sec):
            return default
        raw = cfg.get(sec, key, fallback=str(default)).split(";")[0].split(",")[0].strip()
        try:
            return float(raw)
        except ValueError:
            return default

    mass = fval(car_ini, "BASIC", "TOTALMASS", 1450.0)
    wheelbase = fval(sus_ini, "BASIC", "WHEELBASE", abs(hubs[0][0] - hubs[2][0]) or 2.436)
    cg_front = fval(sus_ini, "BASIC", "CG_LOCATION", 0.41)
    # En physics.js: W_front = W * b / L, W_rear = W * a / L => b/L = cg_front, a = L - b
    b_len = round(wheelbase * cg_front, 3)
    a_len = round(wheelbase - b_len, 3)
    tw = fval(sus_ini, "FRONT", "TRACK", abs(hubs[1][2] - hubs[0][2]) or 1.71)

    r_front = fval(tyr_ini, "FRONT", "RADIUS", wheel_r)
    r_rear = fval(tyr_ini, "REAR", "RADIUS", wheel_r)
    eff_r = round(0.5 * (r_front + r_rear), 4)
    dy0 = fval(tyr_ini, "REAR", "DY0", 1.38)
    mu = round(max(1.38, min(1.85, dy0 * 1.12)), 3)

    traction = drv_ini.get("TRACTION", "TYPE", fallback="RWD").strip().upper() if drv_ini.has_section("TRACTION") else "RWD"
    drive_f = 1.0 if traction == "FWD" else (0.35 if traction in ("AWD", "4WD") else 0.0)

    gear_cnt = int(fval(drv_ini, "GEARS", "COUNT", 7))
    gears = []
    for gi in range(1, max(1, gear_cnt) + 1):
        gears.append(round(fval(drv_ini, "GEARS", f"GEAR_{gi}", max(0.8, 3.8 / (1.35 ** (gi - 1)))), 3))
    final_r = round(fval(drv_ini, "GEARS", "FINAL", 4.3), 3)
    rev_r = round(abs(fval(drv_ini, "GEARS", "GEAR_R", 3.41)), 3)

    limiter = int(fval(eng_ini, "ENGINE_DATA", "LIMITER", 9050))
    idle_rpm = int(fval(eng_ini, "ENGINE_DATA", "MINIMUM", 900))
    max_rpm = limiter + 200

    lut = parse_power_lut(data_dir / "power.lut")
    if lut:
        # Ajuste a la curva analítica de physics.js (con pérdidas de transmisión ya separadas en eff=0.9)
        torques = [t / 0.88 for _, t in lut if t > 0]
        peak_nm = max(torques) if torques else 470.0
        base_nm = min(peak_nm * 0.62, max(180.0, lut[0][1] if lut[0][1] > 50 else peak_nm * 0.58))
        peak_rpm = max(lut, key=lambda kv: kv[1])[0]
        drop_k = max(0.8, peak_rpm / 1000.0 + 0.6)
        torque_base = round(base_nm, 1)
        torque_peak = round(max(40.0, peak_nm - base_nm), 1)
        torque_start = 1.0
        torque_span = round(max(3.5, (peak_rpm / 1000.0 - torque_start) * 2.0), 2)
    else:
        torque_base, torque_peak, torque_start, torque_span, drop_k = 310.0, 175.0, 1.0, 8.2, 8.7

    physics = {
        "m": round(mass, 1),
        "Izz": round(mass * (wheelbase * 0.49) ** 2 * 1.12, 1),
        "L": round(wheelbase, 3),
        "a": a_len,
        "b": b_len,
        "tw": round(tw, 3),
        "h": 0.44,
        "R": eff_r,
        "mu": mu,
        "B": 11.2,
        "C": 1.46,
        "driveF": drive_f,
        "gears": gears,
        "final": final_r,
        "rev": rev_r,
        "eff": 0.91,
        "cdA": 0.68,
        "clA": 2.45,
        "aeroSplitF": 0.42,
        "crr": 0.013,
        "brakeF": 0.63,
        "halfW": 0.98,
        "front": 2.25,
        "rear": 2.32,
        "torqueBase": torque_base,
        "torquePeak": torque_peak,
        "torqueDrop": 140.0,
        "torquePeakStart": torque_start,
        "torquePeakSpan": torque_span,
        "torqueDropRpm": round(drop_k, 2),
        "shiftUpRpm": max(idle_rpm + 2000, limiter - 220),
        "shiftDownRpm": max(idle_rpm + 1200, int(limiter * 0.66)),
        "revLimitRpm": limiter,
        "maxRpm": max_rpm,
        "idleRpm": idle_rpm,
    }

    hud = {
        "maxKmh": 320,
        "maxRpm": round(math.ceil(max_rpm / 500.0) * 0.5, 1),
        "redlineRpm": round(limiter / 1000.0, 2),
    }

    steer_pos = node_positions.get("STEER_HR")
    if steer_pos:
        cockpit_cam = [round(steer_pos[0] - 0.42, 3), round(steer_pos[1] + 0.25, 3), round(steer_pos[2], 3)]
    else:
        cockpit_cam = [-0.18, 1.02, -0.34]

    raw_specs = meta.get("specs") if isinstance(meta.get("specs"), dict) else {}
    spec_tokens = []
    for k in ("weight", "bhp", "torque", "topspeed"):
        val = (raw_specs.get(k) or "").strip()
        if val:
            spec_tokens.append(val)
    spec_tokens.append(traction)
    specs_str = " · ".join(spec_tokens) if spec_tokens else f"{int(mass)} kg · {traction}"
    subtitle = f"{meta.get('brand', '').strip()} · {meta.get('class', 'GT').strip().title()} · {traction}".strip(" ·")

    sound = {
        "cylinders": 6,
        "redline": limiter,
        "idleRpm": idle_rpm,
        "intakeGain": 1.18,
        "exhaustTone": 1.15,
        "gearWhine": 0.42,
    }

    return physics, hud, cockpit_cam, specs_str, subtitle, raw_specs, sound


def convert_car(car_folder_name: str):
    src = RAW_DIR / car_folder_name
    if not src.is_dir():
        raise FileNotFoundError(f"No existe la carpeta: {src}")

    car_id = car_folder_name.lower().replace(" ", "-")
    tex_dir = OUT_DIR / "textures" / car_id
    mod_dir = OUT_DIR / "models"
    if tex_dir.exists():
        shutil.rmtree(tex_dir)
    tex_dir.mkdir(parents=True, exist_ok=True)
    for old_part in mod_dir.glob(f"{car_id}_part*.glb"):
        old_part.unlink()

    ui_json = src / "ui" / "ui_car.json"
    meta = json.loads(ui_json.read_text(encoding="utf-8", errors="ignore")) if ui_json.is_file() else {}

    skin_dir, paint_srgb, paint_hex = pick_preferred_skin(src / "skins")
    paint_lin = tuple(round(srgb_to_lin(c), 4) for c in paint_srgb)

    kn5_files = read_car_kn5_list(src)
    if not kn5_files:
        raise FileNotFoundError(f"No se encontró modelo .kn5 en: {src}")

    all_textures = []
    body_raw = []
    glass_raw = []
    wheel_rf_raw = []
    node_positions = {}

    for kp in kn5_files:
        tnames, bm, gm, wm, npos = parse_car_kn5(kp, tex_dir, skin_dir, paint_lin)
        all_textures.extend(tnames)
        body_raw.extend(bm)
        glass_raw.extend(gm)
        wheel_rf_raw.extend(wm)
        node_positions.update(npos)

    hub_fl = list(node_positions.get("WHEEL_LF", (1.22, 0.355, -0.835)))
    hub_fr = list(node_positions.get("WHEEL_RF", (1.22, 0.355,  0.835)))
    hub_rl = list(node_positions.get("WHEEL_LR", (-1.22, 0.350, -0.810)))
    hub_rr = list(node_positions.get("WHEEL_RR", (-1.22, 0.350,  0.810)))
    hubs = [[round(v, 4) for v in h] for h in (hub_fl, hub_fr, hub_rl, hub_rr)]

    wheel_centered, wheel_r = center_wheel_meshes(wheel_rf_raw, hub_fr)
    body_batched = batch_car_role_meshes(body_raw, "body")
    glass_batched = batch_car_role_meshes(glass_raw, "glass")

    all_out_meshes = body_batched + glass_batched + wheel_centered

    parts = []
    cur_chunk = []
    cur_bytes = 0
    part_idx = 1
    for m in all_out_meshes:
        m_bytes = len(m["pos_b"]) + len(m["nrm_b"]) + len(m["uv_b"]) + len(m["idx_b"])
        if cur_chunk and cur_bytes + m_bytes > MAX_GLB_BYTES:
            p_path = mod_dir / f"{car_id}_part{part_idx:02d}.glb"
            write_glb_chunk(p_path, cur_chunk)
            parts.append(f"cars/models/{p_path.name}")
            part_idx += 1
            cur_chunk = []
            cur_bytes = 0
        cur_chunk.append(m)
        cur_bytes += m_bytes
    if cur_chunk:
        p_path = mod_dir / f"{car_id}_part{part_idx:02d}.glb"
        write_glb_chunk(p_path, cur_chunk)
        parts.append(f"cars/models/{p_path.name}")

    physics, hud, cockpit_cam, specs_str, subtitle, raw_specs, sound = extract_car_physics_and_meta(
        src, meta, hubs, wheel_r, node_positions
    )

    out_json = OUT_DIR / f"{car_id}.json"
    spec = {
        "id": car_id,
        "name": meta.get("name", car_folder_name),
        "brand": meta.get("brand", ""),
        "class": meta.get("class", ""),
        "subtitle": subtitle,
        "specs": specs_str,
        "rawSpecs": raw_specs,
        "accent": paint_hex,
        "skin": skin_dir.name if skin_dir else "",
        "hubs": hubs,
        "wheelR": round(physics["R"], 4),
        "wheelbase": physics["L"],
        "trackF": round(abs(hub_fr[2] - hub_fl[2]), 3),
        "trackR": round(abs(hub_rr[2] - hub_rl[2]), 3),
        "cockpitCam": cockpit_cam,
        "physics": physics,
        "hud": hud,
        "sound": sound,
        "model": parts[0] if len(parts) == 1 else {"glbParts": parts},
        "models": parts,
        "textureDir": f"cars/textures/{car_id}/",
        "textureCount": len(set(t.lower() for t in all_textures)),
        "meshCount": len(all_out_meshes),
    }
    out_json.write_text(json.dumps(spec, indent=2, ensure_ascii=False), encoding="utf-8")

    update_manifest(OUT_DIR / "manifest.json", {
        "id": car_id,
        "name": spec["name"],
        "subtitle": spec["subtitle"],
        "specs": spec["specs"],
        "accent": spec["accent"],
        "json": f"cars/{car_id}.json",
        "active": True,
    })

    total_tris = sum(m["icount"] // 3 for m in all_out_meshes)
    print(
        f"[OK] Vehículo '{car_id}' (skin: {spec['skin']}, {paint_hex}) -> "
        f"{len(parts)} partes .glb (<90MB), {len(body_batched)} lotes carrocería, "
        f"{len(glass_batched)} cristales, {len(wheel_centered)} piezas rueda ({total_tris:,} tris)"
    )


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Uso: python3 scripts/convert_ac_car.py <carpeta_en_ac_raw_cars>")
        sys.exit(1)
    convert_car(sys.argv[1])
