#!/usr/bin/env python3
"""
convert_ac_car.py - Conversor universal de vehículos de Assetto Corsa (ac_raw_cars/)
a formato compatible con el motor WebGPU (CarFactory), respetando el límite de 100 MB de GitHub:
  - Soporta carpetas estándar y paquetes anidados (content/cars/<coche>/).
  - Lee físicas directamente desde data/ o desempaquetando data.acd en memoria.
  - Aplica jerarquía completa .kn5 + rotación pura -90° Y (AC +Z frente -> Motor +X frente, det = +1).
  - Corrige el devanado CCW por triángulo frente a normales exteriores.
  - Extrae hubs [FL, FR, RL, RR], radio de rueda, rueda centrada (wheel_rf), cristales (glass_*)
    y materiales PBR semánticos + color de skin/marca.
  - Divide automáticamente la geometría en bloques .glb < 90 MB sin perder ni un solo polígono.

Uso:
  python3 scripts/convert_ac_car.py <carpeta_en_ac_raw_cars>
  python3 scripts/convert_ac_car.py --all
"""
import configparser
import json
import math
import os
import re
import shutil
import struct
import sys
from concurrent.futures import ProcessPoolExecutor, as_completed
from pathlib import Path

from convert_ac_track import (
    MAX_GLB_BYTES,
    BinReader,
    is_dummy_1x1_png,
    m4_mul,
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

BRAND_FALLBACK_COLORS = {
    "ferrari": (0.83, 0.06, 0.08),
    "lamborghini": (0.92, 0.72, 0.04),
    "porsche": (0.08, 0.34, 0.82),
    "aston": (0.04, 0.34, 0.22),
    "bmw": (0.06, 0.28, 0.68),
    "mercedes": (0.72, 0.74, 0.77),
    "amg": (0.72, 0.74, 0.77),
    "hwa": (0.14, 0.15, 0.17),
    "audi": (0.78, 0.10, 0.12),
    "ford": (0.05, 0.26, 0.66),
    "mustang": (0.05, 0.26, 0.66),
    "corvette": (0.94, 0.76, 0.05),
    "chevrolet": (0.92, 0.74, 0.06),
    "camaro": (0.92, 0.70, 0.06),
    "bentley": (0.05, 0.30, 0.16),
    "lexus": (0.08, 0.26, 0.66),
    "nissan": (0.78, 0.08, 0.10),
    "alfa": (0.76, 0.05, 0.09),
    "toyota": (0.86, 0.08, 0.10),
    "marcos": (0.08, 0.30, 0.60),
    "mclaren": (0.95, 0.42, 0.04),
}


def _i32(x: int) -> int:
    x &= 0xFFFFFFFF
    return x - 0x100000000 if x & 0x80000000 else x


def srgb_to_lin(c: float) -> float:
    c = max(0.0, min(1.0, c))
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def sanitize_id(name: str) -> str:
    return re.sub(r"[^a-z0-9_-]+", "_", name.lower()).strip("_")


def resolve_car_src(folder_name: str) -> Path:
    base = RAW_DIR / folder_name
    if not base.is_dir():
        raise FileNotFoundError(f"No existe la carpeta: {base}")
    nested = base / "content" / "cars"
    if nested.is_dir():
        subs = sorted(p for p in nested.iterdir() if p.is_dir())
        if subs:
            return subs[0]
    return base


def read_acd_archive(acd_path: Path, car_name: str) -> dict:
    """Desempaqueta data.acd de Assetto Corsa en memoria usando la clave estándar basada en el nombre."""
    raw = acd_path.read_bytes()
    if len(raw) < 16:
        return {}
    n = car_name
    if not n:
        return {}
    s1 = sum(ord(c) for c in n) & 0xFF
    s2 = 0
    for i in range(0, len(n) - 1, 2):
        s2 = _i32(s2 * ord(n[i]) - ord(n[i + 1]))
    s2 &= 0xFF
    s3 = 0
    for i in range(1, len(n) - 3, 3):
        s3 = _i32(int(_i32(s3 * ord(n[i])) / (ord(n[i + 1]) + 27)) - 27 - ord(n[i - 1]))
    s3 &= 0xFF
    s4 = 5763
    for i in range(1, len(n)):
        s4 = _i32(s4 - ord(n[i]))
    s4 &= 0xFF
    s5 = 66
    for i in range(1, len(n) - 4, 4):
        s5 = _i32((ord(n[i]) + 15) * s5 * (ord(n[i - 1]) + 15) + 22)
    s5 &= 0xFF
    s6 = 101
    for i in range(0, len(n) - 2, 2):
        s6 = _i32(s6 - ord(n[i]))
    s6 &= 0xFF
    s7 = 171
    for i in range(0, len(n) - 2, 2):
        if ord(n[i]):
            s7 = _i32(s7 % ord(n[i]))
    s7 &= 0xFF
    s8 = 171
    for i in range(0, len(n) - 1):
        if ord(n[i]):
            s8 = _i32(int(s8 / ord(n[i])) + ord(n[i + 1]))
    s8 &= 0xFF

    kb = "-".join(str(x) for x in (s1, s2, s3, s4, s5, s6, s7, s8)).encode("ascii")
    pos = 8 if struct.unpack_from("<i", raw, 0)[0] == -1111 else 0
    files = {}
    while pos + 4 <= len(raw):
        nlen = struct.unpack_from("<i", raw, pos)[0]
        pos += 4
        if nlen <= 0 or nlen > 256 or pos + nlen + 4 > len(raw):
            break
        fname = raw[pos:pos + nlen].decode("utf-8", errors="ignore")
        pos += nlen
        flen = struct.unpack_from("<i", raw, pos)[0]
        pos += 4
        if flen < 0 or pos + flen * 4 > len(raw):
            break
        out = bytearray(flen)
        klen = len(kb)
        for i in range(flen):
            out[i] = (raw[pos + i * 4] - kb[i % klen]) & 0xFF
        pos += flen * 4
        files[fname.lower()] = out.decode("utf-8", errors="ignore")
    return files


def load_car_data_files(src: Path) -> dict:
    """Devuelve un dict filename_lower -> texto desde data/ o data.acd."""
    files = {}
    data_dir = src / "data"
    if data_dir.is_dir():
        for p in data_dir.iterdir():
            if p.is_file() and p.suffix.lower() in (".ini", ".lut"):
                files[p.name.lower()] = p.read_text(encoding="utf-8", errors="ignore")
        if files:
            return files
    acd_path = src / "data.acd"
    if acd_path.is_file():
        for candidate in (src.name, src.name.lower()):
            unpacked = read_acd_archive(acd_path, candidate)
            if unpacked and ("[HEADER]" in unpacked.get("car.ini", "") or "[LOD_0]" in unpacked.get("lods.ini", "")):
                return unpacked
        return unpacked if "unpacked" in locals() else {}
    return files


def parse_ini_text(text: str):
    cfg = configparser.ConfigParser(interpolation=None, strict=False, inline_comment_prefixes=(";", "#"))
    cfg.optionxform = str
    if text:
        try:
            cfg.read_string(text)
        except Exception:
            pass
    return cfg


def read_dds_solid_color_srgb(dds_path: Path):
    """Extrae un color sRGB (r,g,b en 0..1) representativo de una textura DDS de pintura AC."""
    if not dds_path or not dds_path.is_file():
        return None
    try:
        data = dds_path.read_bytes()
    except OSError:
        return None
    if len(data) < 132 or data[:4] != b"DDS ":
        return None
    pf_flags = struct.unpack_from("<I", data, 80)[0]
    fourcc = data[84:88]
    rgb_bits = struct.unpack_from("<I", data, 88)[0]
    rmask = struct.unpack_from("<I", data, 92)[0]
    if not (pf_flags & 0x4) and rgb_bits in (24, 32) and len(data) >= 132:
        b0, b1, b2 = data[128], data[129], data[130]
        if rmask == 0x00FF0000:
            return (b2 / 255.0, b1 / 255.0, b0 / 255.0)
        return (b0 / 255.0, b1 / 255.0, b2 / 255.0)
    if fourcc in (b"DXT1", b"DXT5"):
        block_sz = 16 if fourcc == b"DXT5" else 8
        c_off = 8 if fourcc == b"DXT5" else 0
        # Muestrear varios bloques del archivo para evitar esquinas negras/transparentes del UV
        n_blocks = min(64, max(1, (len(data) - 128) // block_sz))
        step = max(1, ((len(data) - 128) // block_sz) // n_blocks)
        rs, gs, bs = [], [], []
        for bi in range(0, n_blocks):
            off = 128 + bi * step * block_sz + c_off
            if off + 4 > len(data):
                break
            c0 = struct.unpack_from("<H", data, off)[0]
            r = ((c0 >> 11) & 0x1F) / 31.0
            g = ((c0 >> 5) & 0x3F) / 63.0
            b = (c0 & 0x1F) / 31.0
            if r + g + b > 0.12 and r + g + b < 2.92:
                rs.append(r)
                gs.append(g)
                bs.append(b)
        if rs:
            rs.sort()
            gs.sort()
            bs.sort()
            mid = len(rs) // 2
            return (rs[mid], gs[mid], bs[mid])
    return None


def brand_fallback_color(meta: dict, folder_name: str):
    hay = f"{meta.get('brand', '')} {meta.get('name', '')} {folder_name}".lower()
    for key, rgb in BRAND_FALLBACK_COLORS.items():
        if key in hay:
            return rgb
    return (0.12, 0.34, 0.78)


def pick_preferred_skin(skins_dir: Path, meta: dict, folder_name: str):
    fallback = brand_fallback_color(meta, folder_name)
    if not skins_dir.is_dir():
        hex_col = "#{:02x}{:02x}{:02x}".format(*(int(round(c * 255)) for c in fallback))
        return None, fallback, hex_col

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
        hex_col = "#{:02x}{:02x}{:02x}".format(*(int(round(c * 255)) for c in fallback))
        return None, fallback, hex_col

    col = None
    candidates = [
        chosen / "metal_detail.dds",
        chosen / "carpaint.dds",
        chosen / "body.dds",
        chosen / "skin.dds",
        chosen / "ext_skin.dds",
        chosen / "livery.dds",
    ]
    for tf in sorted(chosen.glob("*.dds")):
        ln = tf.name.lower()
        if any(k in ln for k in ("skin", "body", "paint", "livery", "chassis", "metal_detail")) and "nm" not in ln and "map" not in ln:
            if tf not in candidates:
                candidates.append(tf)
    for cpath in candidates:
        c = read_dds_solid_color_srgb(cpath)
        if c and (c[0] + c[1] + c[2]) > 0.14:
            col = c
            break
    if not col:
        col = fallback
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
    if "mirror" in mname and "carbon" not in mname and "body" not in mname:
        return {
            "role": "body", "name": mat_info["name"], "matId": 10,
            "baseColorFactor": [0.85, 0.88, 0.92, 1.0],
            "roughness": 0.04, "metallic": 0.96, "coat": 0.0,
        }

    # 2. Cristales transparentes (ventanillas y cubiertas ópticas)
    is_glass_mat = (
        "windscreen" in shader
        or "glass" in mname
        or "windshield" in mname
        or "windscreen" in mname
        or "window" in mname
        or (blend_mode > 0 and any(k in mname for k in ("lens", "clear", "plex", "visor", "glass")))
    ) and not any(k in mname for k in ("red_noalpha", "light_emissive", "frame", "trim", "rubber", "seal", "wiper"))
    if is_glass_mat:
        is_lens = any(k in mname for k in ("head", "light", "blinker", "stop", "tail", "lens", "lamp"))
        tint = [0.92, 0.95, 0.98, 0.35] if is_lens else [0.78, 0.83, 0.82, 0.40]
        return {
            "role": "glass", "name": mat_info["name"], "matId": 18 if is_lens else 0,
            "baseColorFactor": tint, "alphaMode": "BLEND",
            "roughness": 0.05, "metallic": 0.0, "coat": 1.0,
        }

    # 3. Neumáticos
    if "tyre" in shader or "tyre" in mname or "tire" in mname or "rubber" in mname or "tyre" in npath or "tire" in npath:
        return {
            "role": "body", "name": mat_info["name"], "matId": 4,
            "baseColorFactor": [0.032, 0.033, 0.036, 1.0],
            "roughness": 0.74, "metallic": 0.02, "coat": 0.0,
        }

    # 4. Discos de freno
    if "brakedisc" in shader or "disc" in mname or "rotor" in mname or "disc" in npath:
        return {
            "role": "body", "name": mat_info["name"], "matId": 0,
            "baseColorFactor": [0.28, 0.29, 0.31, 1.0],
            "roughness": 0.26, "metallic": 0.84, "coat": 0.0,
        }

    # 5. Pinzas de freno
    if "caliper" in mname or "caliper" in npath or "brembo" in mname:
        return {
            "role": "body", "name": mat_info["name"], "matId": 1,
            "baseColorFactor": [0.82, 0.14, 0.06, 1.0],
            "roughness": 0.20, "metallic": 0.42, "coat": 0.88,
        }

    # 6. Llantas forjadas
    if "rim" in mname or "wheel" in mname or "rim" in npath:
        return {
            "role": "body", "name": mat_info["name"], "matId": 2,
            "baseColorFactor": [0.16, 0.17, 0.19, 1.0],
            "roughness": 0.24, "metallic": 0.86, "coat": 0.45,
        }

    # 7. Pilotos traseros LED y tercera luz de freno
    if any(k in mname for k in ("red_noalpha", "redrearlight", "light_rear", "taillight", "tail_light", "brakelight", "brake_light", "rearlight", "rear_light", "stop_light", "rain_light")) or "stopspate" in npath:
        return {
            "role": "body", "name": mat_info["name"], "matId": 48,
            "baseColorFactor": [0.88, 0.02, 0.02, 1.0],
            "roughness": 0.15, "metallic": 0.1, "coat": 0.8, "emissive": 0.85,
        }

    # 8. Ópticas y DRL frontales LED
    if any(k in mname for k in ("light_front", "headlight", "head_light", "drl", "carlight", "led_front", "front_light", "ledyellow")):
        return {
            "role": "body", "name": mat_info["name"], "matId": 47,
            "baseColorFactor": [0.95, 0.97, 1.0, 1.0],
            "roughness": 0.12, "metallic": 0.1, "coat": 0.5, "emissive": 0.92,
        }

    # 9. Escapes de titanio
    if "exhaust" in mname or "muffler" in mname or "tailpipe" in mname:
        return {
            "role": "body", "name": mat_info["name"], "matId": 5,
            "baseColorFactor": [0.58, 0.50, 0.36, 1.0],
            "roughness": 0.18, "metallic": 0.92, "coat": 0.0,
        }

    # 10. Fibra de carbono expuesta
    if "carbon" in mname or "kevlar" in mname or "diffuser" in mname or "splitter" in mname or mname in ("suportbutoane", "weissach"):
        return {
            "role": "body", "name": mat_info["name"], "matId": 9,
            "baseColorFactor": [0.032, 0.034, 0.039, 1.0],
            "roughness": 0.30, "metallic": 0.14, "coat": 0.72,
        }

    # 11. Carrocería pintada principal (Clearcoat metálico)
    if (
        "damage_dirt" in shader
        or any(k in mname for k in (
            "carpaint", "paint", "skin", "livery", "ext_body", "body_ext", "bodywork",
            "chassis_ext", "hood", "bonnet", "bumper", "fender", "door_ext", "wing",
            "spoiler", "roof", "side_skirt", "cky_lateral", "cky_rearbumper",
        ))
        or (mname in ("body", "ext_chassis", "chassis", "car_body"))
    ) and not any(k in mname for k in ("int_", "interior", "cockpit", "plastic", "grill", "grille", "mesh", "black_matte", "underbody", "floor")):
        return {
            "role": "body", "name": mat_info["name"], "matId": 8,
            "baseColorFactor": [paint_lin[0], paint_lin[1], paint_lin[2], 1.0],
            "roughness": 0.15, "metallic": 0.22, "coat": 0.94,
        }

    # 12. Cinturones, costuras y detalles rojos de habitáculo
    if any(k in mname for k in ("belt", "harness", "cuciture", "stitch", "interior_red")):
        return {
            "role": "body", "name": mat_info["name"], "matId": 14,
            "baseColorFactor": [0.58, 0.025, 0.025, 1.0],
            "roughness": 0.62, "metallic": 0.04, "coat": 0.0,
        }

    # 13. Metales cromados y aluminio mecanizado
    if any(k in mname for k in ("chrome", "metal", "alum", "steel", "silver", "badge", "logo", "emblem", "plate", "screw", "bolt")):
        dark_m = "black" in mname or "dark" in mname
        col = [0.10, 0.105, 0.115, 1.0] if dark_m else [0.64, 0.66, 0.69, 1.0]
        return {
            "role": "body", "name": mat_info["name"], "matId": 6,
            "baseColorFactor": col,
            "roughness": 0.20, "metallic": 0.88, "coat": 0.2,
        }

    # 14. Alcántara, cuero, moqueta, rejillas y plásticos exteriores/interiores satinados
    if any(k in mname for k in ("alca", "carpet", "fabric", "cloth", "suede")):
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


def read_car_kn5_list(src: Path, data_files: dict):
    if "lods.ini" in data_files:
        cfg = parse_ini_text(data_files["lods.ini"])
        if cfg.has_section("LOD_0"):
            fn = cfg.get("LOD_0", "FILE", fallback="").split(";")[0].strip()
            if fn:
                cand = src / fn
                if cand.is_file():
                    return [cand]
                # Búsqueda insensible a mayúsculas
                fl = fn.lower()
                for p in src.glob("*.kn5"):
                    if p.name.lower() == fl:
                        return [p]

    kn5s = []
    for p in src.glob("*.kn5"):
        ln = p.name.lower()
        if "collider" in ln:
            continue
        if re.search(r"([_-]lod[_-]?[bcd]|[_-][bcd])\.kn5$", ln):
            continue
        kn5s.append(p)
    if not kn5s:
        kn5s = [p for p in src.glob("*.kn5") if "collider" not in p.name.lower()]
    if not kn5s:
        return []
    # LOD 0 siempre es el archivo .kn5 de mayor tamaño y detalle
    kn5s.sort(key=lambda p: p.stat().st_size, reverse=True)
    return [kn5s[0]]


def parse_car_kn5(kn5_path: Path, tex_dir: Path, skin_dir: Path, paint_lin):
    body_meshes = []
    glass_meshes = []
    wheel_rf_meshes = []
    wheel_lf_meshes = []
    node_positions = {}

    # Prioridad de texturas: 1) skin seleccionada (liveries), 2) carpeta texture/, 3) embebidas en .kn5
    override_lookup = {}
    tex_folder = kn5_path.parent / "texture"
    if tex_folder.is_dir():
        for tf in tex_folder.iterdir():
            if tf.is_file() and tf.suffix.lower() in (".dds", ".png", ".jpg", ".jpeg"):
                override_lookup[tf.name.lower()] = tf
    if skin_dir and skin_dir.is_dir():
        for tf in skin_dir.iterdir():
            if tf.is_file() and tf.suffix.lower() in (".dds", ".png", ".jpg", ".jpeg"):
                override_lookup[tf.name.lower()] = tf

    kn5_tex_blobs = {}
    exported_tex = {}  # lower_name -> exported filename

    def ensure_tex_exported(tex_name: str) -> str:
        if not tex_name:
            return ""
        k = tex_name.lower()
        if k in ("null.dds", "null.png", "blank.dds"):
            return ""
        if k in exported_tex:
            return exported_tex[k]
        # 1. Override de skin o texture/
        if k in override_lookup:
            src_f = override_lookup[k]
            if src_f.stat().st_size < MAX_GLB_BYTES:
                data = src_f.read_bytes()
                if len(data) > 0 and not is_dummy_1x1_png(data):
                    tex_dir.mkdir(parents=True, exist_ok=True)
                    out_name = src_f.name
                    (tex_dir / out_name).write_bytes(data)
                    exported_tex[k] = out_name
                    return out_name
        # 2. Textura embebida en .kn5
        if k in kn5_tex_blobs:
            orig_name, tdata = kn5_tex_blobs[k]
            if 0 < len(tdata) < MAX_GLB_BYTES and not is_dummy_1x1_png(tdata):
                tex_dir.mkdir(parents=True, exist_ok=True)
                (tex_dir / orig_name).write_bytes(tdata)
                exported_tex[k] = orig_name
                return orig_name
        exported_tex[k] = ""
        return ""

    with open(kn5_path, "rb") as f:
        r = BinReader(f)
        if f.read(6) != b"sc6969":
            raise ValueError(f"Archivo .kn5 inválido: {kn5_path}")
        ver = r.i32()
        if ver > 5:
            r.i32()

        tcount = r.i32()
        for _ in range(tcount):
            r.i32()
            tname = Path(r.str().replace("\\", "/")).name
            tlen = r.i32()
            tdata = f.read(tlen)
            if tname and tlen > 0:
                kn5_tex_blobs[tname.lower()] = (tname, tdata)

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
                # Orden real de flags KN5 v5/v6: byte0 = castShadows, byte1 = isVisible, byte2 = isTransparent
                _is_sh, is_vis, _is_tr = struct.unpack("<3B", f.read(3))
                vcount = r.i32()
                vraw = f.read(vcount * 44)
                icount = r.i32()
                iraw = f.read(icount * 2)
                mat_id = r.i32()
                _layer, lod_in, _lod_out = struct.unpack("<iff", f.read(12))
                f.seek(16, 1)
                is_rend = r.u8()

                up_parts = [p.upper() for p in cur_path]
                up_path = "/".join(up_parts)
                is_blur = "BLUR" in up_path
                in_wheel_rf = "WHEEL_RF" in up_parts
                in_wheel_lf = "WHEEL_LF" in up_parts
                is_other_wheel = any(w in up_parts for w in ("WHEEL_LF", "WHEEL_LR", "WHEEL_RR"))

                if (
                    eff_active
                    and is_vis != 0
                    and is_rend != 0
                    and lod_in <= 0.0
                    and not is_blur
                    and vcount > 0
                    and icount >= 3
                ):
                    if is_other_wheel and not in_wheel_lf:
                        pass
                    else:
                        mat_info = materials[mat_id] if 0 <= mat_id < len(materials) else materials[0]
                        cls = dict(classify_car_material(mat_info, up_path, paint_lin))
                        if cls["role"] != "glass":
                            diff_name = mat_info["tmaps"].get("txDiffuse", "")
                            exp_tex = ensure_tex_exported(diff_name)
                            if exp_tex:
                                cls["tex"] = exp_tex
                                cls["baseColorFactor"] = [1.0, 1.0, 1.0, 1.0]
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
                        elif in_wheel_lf:
                            wheel_lf_meshes.append(item)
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

    if not wheel_rf_meshes and wheel_lf_meshes:
        wheel_rf_meshes = wheel_lf_meshes
    exported_count = sum(1 for v in exported_tex.values() if v)
    return exported_count, body_meshes, glass_meshes, wheel_rf_meshes, node_positions


def center_wheel_meshes(wheel_meshes, hub_ref):
    """Centra las sub-mallas de la rueda alrededor de (0, 0, 0) y calcula el radio exacto."""
    hx, hy, hz = hub_ref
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
    return out, (round(max_r, 4) if 0.18 <= max_r <= 0.55 else 0.345)


def batch_car_role_meshes(meshes, role_prefix: str, max_verts=180000):
    """Agrupa sub-mallas del coche por material semántico sin perder ningún vértice."""
    buckets = {}
    for m in meshes:
        cls = m["mat_cls"]
        key = (
            cls.get("tex", ""),
            cls["matId"],
            tuple(cls["baseColorFactor"]),
            cls["roughness"],
            cls["metallic"],
            cls.get("coat", 0.0),
        )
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


def parse_power_lut_text(text: str):
    pts = []
    if not text:
        return pts
    for line in text.splitlines():
        line = line.split(";")[0].strip()
        if "|" in line:
            a, b = line.split("|", 1)
            try:
                pts.append((float(a.strip()), float(b.strip())))
            except ValueError:
                pass
    return pts


def guess_cylinders(meta: dict, folder_name: str) -> int:
    hay = f"{meta.get('name', '')} {meta.get('brand', '')} {folder_name}".lower()
    if "porsche" in hay or "911" in hay or "992" in hay or "997" in hay or "prgt3" in hay:
        return 6
    if "v12" in hay or "revuelto" in hay:
        return 12
    if "v10" in hay or "r8" in hay or "gallardo" in hay or "huracan" in hay:
        return 10
    if "v8" in hay or any(k in hay for k in ("amg", "mustang", "corvette", "camaro", "bentley", "vantage", "aston", "rcf", "rfc", "488", "marcos", "z4")):
        return 8
    if "4c" in hay or "190e" in hay:
        return 4
    return 6


def extract_car_physics_and_meta(data_files: dict, meta: dict, hubs, wheel_r: float, node_positions: dict, folder_name: str):
    car_ini = parse_ini_text(data_files.get("car.ini", ""))
    eng_ini = parse_ini_text(data_files.get("engine.ini", ""))
    drv_ini = parse_ini_text(data_files.get("drivetrain.ini", ""))
    sus_ini = parse_ini_text(data_files.get("suspensions.ini", ""))
    tyr_ini = parse_ini_text(data_files.get("tyres.ini", ""))

    def fval(cfg, sec, key, default):
        if not cfg.has_section(sec):
            return default
        raw = cfg.get(sec, key, fallback=str(default)).split(";")[0].split(",")[0].strip()
        try:
            v = float(raw)
            return v if math.isfinite(v) else default
        except ValueError:
            return default

    raw_specs = meta.get("specs") if isinstance(meta.get("specs"), dict) else {}
    ui_mass = 1350.0
    m_match = re.search(r"(\d+(?:\.\d+)?)", str(raw_specs.get("weight", "")))
    if m_match:
        ui_mass = max(700.0, min(2500.0, float(m_match.group(1))))

    mass = fval(car_ini, "BASIC", "TOTALMASS", ui_mass)
    mass = max(650.0, min(2600.0, mass))

    wb_hubs = abs(hubs[0][0] - hubs[2][0])
    wheelbase = fval(sus_ini, "BASIC", "WHEELBASE", wb_hubs if 1.8 <= wb_hubs <= 3.6 else 2.65)
    wheelbase = max(1.8, min(3.6, wheelbase))
    cg_front = max(0.32, min(0.62, fval(sus_ini, "BASIC", "CG_LOCATION", 0.46)))
    b_len = round(wheelbase * cg_front, 3)
    a_len = round(wheelbase - b_len, 3)

    tw_hubs = abs(hubs[1][2] - hubs[0][2])
    tw = fval(sus_ini, "FRONT", "TRACK", tw_hubs if 1.2 <= tw_hubs <= 2.2 else 1.70)
    tw = max(1.2, min(2.2, tw))

    r_front = fval(tyr_ini, "FRONT", "RADIUS", wheel_r)
    r_rear = fval(tyr_ini, "REAR", "RADIUS", wheel_r)
    eff_r = round(max(0.24, min(0.46, 0.5 * (r_front + r_rear))), 4)
    dy0 = fval(tyr_ini, "REAR", "DY0", 1.44)
    mu = round(max(1.38, min(1.85, dy0 * 1.12)), 3)

    traction = drv_ini.get("TRACTION", "TYPE", fallback="RWD").split(";")[0].strip().upper() if drv_ini.has_section("TRACTION") else "RWD"
    drive_f = 1.0 if traction == "FWD" else (0.35 if traction in ("AWD", "4WD") else 0.0)

    gear_cnt = max(4, min(8, int(fval(drv_ini, "GEARS", "COUNT", 6))))
    gears = []
    for gi in range(1, gear_cnt + 1):
        g_val = fval(drv_ini, "GEARS", f"GEAR_{gi}", max(0.75, 3.6 / (1.34 ** (gi - 1))))
        gears.append(round(max(0.5, min(6.0, g_val)), 3))
    final_r = round(max(2.0, min(6.5, fval(drv_ini, "GEARS", "FINAL", 3.9))), 3)
    rev_r = round(max(1.5, min(6.0, abs(fval(drv_ini, "GEARS", "GEAR_R", 3.3)))), 3)

    limiter = int(max(5500, min(11500, fval(eng_ini, "ENGINE_DATA", "LIMITER", 8000))))
    idle_rpm = int(max(650, min(2200, fval(eng_ini, "ENGINE_DATA", "MINIMUM", 1000))))
    max_rpm = limiter + 250

    # Multiplicador de sobrealimentación turbo de Assetto Corsa ([TURBO_0], [TURBO_1], ...)
    turbo_boost = 0.0
    for sec in eng_ini.sections():
        if sec.upper().startswith("TURBO_"):
            mb = fval(eng_ini, sec, "MAX_BOOST", 0.0)
            wg = fval(eng_ini, sec, "WASTEGATE", 0.0)
            eff_b = min(mb, wg) if wg > 0.0 else mb
            if eff_b > 0.0:
                turbo_boost += eff_b
    boost_mult = 1.0 + min(2.5, turbo_boost)

    lut = parse_power_lut_text(data_files.get("power.lut", ""))
    from_ui_curve = False
    if not lut and isinstance(meta.get("torqueCurve"), list):
        from_ui_curve = True
        for pair in meta["torqueCurve"]:
            if isinstance(pair, (list, tuple)) and len(pair) >= 2:
                try:
                    lut.append((float(pair[0]), float(pair[1])))
                except (ValueError, TypeError):
                    pass

    if lut:
        mult = 1.0 if from_ui_curve else (boost_mult / 0.88)
        torques = [t * mult for _, t in lut if t > 0]
        peak_nm = max(torques) if torques else 580.0
        peak_nm = max(280.0, min(1250.0, peak_nm))
        base_nm = min(peak_nm * 0.68, max(220.0, (lut[0][1] * mult) if lut[0][1] > 50 else peak_nm * 0.62))
        peak_rpm = max(lut, key=lambda kv: kv[1])[0]
        # torqueDropRpm debe quedar junto al corte de inyección para no ahogar el motor antes del cambio de marcha
        drop_k = max(limiter / 1000.0 - 0.25, peak_rpm / 1000.0 + 0.6)
        torque_base = round(base_nm, 1)
        torque_peak = round(max(60.0, peak_nm - base_nm), 1)
        torque_start = 1.0
        torque_span = round(max(4.0, (limiter / 1000.0 - torque_start) * 1.15), 2)
    else:
        torque_base, torque_peak, torque_start, torque_span, drop_k = 360.0, 220.0, 1.0, 7.2, limiter / 1000.0 - 0.25

    ts_match = re.search(r"(\d+)", str(raw_specs.get("topspeed", "")))
    max_kmh = max(280, min(420, int(math.ceil((int(ts_match.group(1)) + 30) / 20.0) * 20))) if ts_match else 320

    physics = {
        "m": round(mass, 1),
        "Izz": round(mass * (wheelbase * 0.49) ** 2 * 1.12, 1),
        "L": round(wheelbase, 3),
        "a": a_len,
        "b": b_len,
        "tw": round(tw, 3),
        "h": 0.43,
        "R": eff_r,
        "mu": mu,
        "B": 11.4,
        "C": 1.48,
        "driveF": drive_f,
        "gears": gears,
        "final": final_r,
        "rev": rev_r,
        "eff": 0.91,
        "cdA": 0.72,
        "clA": 2.65,
        "aeroSplitF": 0.43,
        "crr": 0.013,
        "brakeF": 0.62,
        "halfW": 0.99,
        "front": 2.28,
        "rear": 2.30,
        "torqueBase": torque_base,
        "torquePeak": torque_peak,
        "torqueDrop": 150.0,
        "torquePeakStart": torque_start,
        "torquePeakSpan": torque_span,
        "torqueDropRpm": round(drop_k, 2),
        "shiftUpRpm": max(idle_rpm + 2000, int(limiter * 0.94)),
        "shiftDownRpm": max(idle_rpm + 1200, int(limiter * 0.62)),
        "revLimitRpm": limiter,
        "maxRpm": max_rpm,
        "idleRpm": idle_rpm,
    }

    hud = {
        "maxKmh": max_kmh,
        "maxRpm": round(math.ceil(max_rpm / 500.0) * 0.5, 1),
        "redlineRpm": round(limiter / 1000.0, 2),
    }

    steer_pos = node_positions.get("STEER_HR")
    if steer_pos:
        cockpit_cam = [round(steer_pos[0] - 0.42, 3), round(steer_pos[1] + 0.24, 3), round(steer_pos[2], 3)]
    else:
        cockpit_cam = [-0.18, 1.00, -0.34]

    spec_tokens = []
    for k in ("weight", "bhp", "torque", "topspeed"):
        val = str(raw_specs.get(k) or "").strip()
        if val:
            spec_tokens.append(val)
    spec_tokens.append(traction)
    specs_str = " · ".join(spec_tokens) if spec_tokens else f"{int(mass)} kg · {traction}"
    brand = str(meta.get("brand", "") or "").strip()
    cls_str = str(meta.get("class", "GT3") or "GT3").strip().title()
    subtitle = " · ".join(x for x in (brand, cls_str, traction) if x)

    cyl = guess_cylinders(meta, folder_name)
    sound = {
        "cylinders": cyl,
        "redline": limiter,
        "idleRpm": idle_rpm,
        "intakeGain": 1.18,
        "exhaustTone": 1.15 if cyl >= 8 else 1.08,
        "gearWhine": 0.45,
    }

    return physics, hud, cockpit_cam, specs_str, subtitle, raw_specs, sound


def shift_meshes_y(meshes, dy: float):
    """Desplaza verticalmente un conjunto de mallas para que los neumáticos apoyen en y = 0."""
    if abs(dy) < 1e-4:
        return
    for m in meshes:
        pf = m["pos_f"]
        for i in range(1, len(pf), 3):
            pf[i] += dy
        m["pos_b"] = struct.pack(f"<{len(pf)}f", *pf)
        b = m["bounds"]
        m["bounds"] = (b[0], b[1] + dy, b[2], b[3], b[4] + dy, b[5])


def convert_car(car_folder_name: str, write_manifest: bool = True):
    src = resolve_car_src(car_folder_name)
    car_id = sanitize_id(src.name)
    mod_dir = OUT_DIR / "models"
    tex_dir = OUT_DIR / "textures" / car_id
    mod_dir.mkdir(parents=True, exist_ok=True)
    if tex_dir.exists():
        shutil.rmtree(tex_dir)
    for old_part in mod_dir.glob(f"{car_id}_part*.glb"):
        old_part.unlink()

    ui_json = src / "ui" / "ui_car.json"
    meta = {}
    if ui_json.is_file():
        try:
            meta = json.loads(ui_json.read_text(encoding="utf-8", errors="ignore"), strict=False)
        except Exception:
            meta = {}

    data_files = load_car_data_files(src)
    skin_dir, paint_srgb, paint_hex = pick_preferred_skin(src / "skins", meta, src.name)
    paint_lin = tuple(round(srgb_to_lin(c), 4) for c in paint_srgb)

    kn5_files = read_car_kn5_list(src, data_files)
    if not kn5_files:
        raise FileNotFoundError(f"No se encontró modelo .kn5 en: {src}")

    total_tex_count = 0
    body_raw = []
    glass_raw = []
    wheel_rf_raw = []
    node_positions = {}

    for kp in kn5_files:
        tcnt, bm, gm, wm, npos = parse_car_kn5(kp, tex_dir, skin_dir, paint_lin)
        total_tex_count += tcnt
        body_raw.extend(bm)
        glass_raw.extend(gm)
        wheel_rf_raw.extend(wm)
        node_positions.update(npos)

    # Normalizar apoyo en suelo (y = 0) a partir del mínimo Y real del neumático
    if wheel_rf_raw:
        min_tire_y = min(m["bounds"][1] for m in wheel_rf_raw)
        if 0.004 < abs(min_tire_y) < 0.35:
            dy = -min_tire_y
            shift_meshes_y(body_raw, dy)
            shift_meshes_y(glass_raw, dy)
            shift_meshes_y(wheel_rf_raw, dy)
            for k, (nx, ny, nz) in list(node_positions.items()):
                node_positions[k] = (nx, ny + dy, nz)

    hub_fl = list(node_positions.get("WHEEL_LF", (1.30, 0.345, -0.85)))
    hub_fr = list(node_positions.get("WHEEL_RF", (1.30, 0.345,  0.85)))
    hub_rl = list(node_positions.get("WHEEL_LR", (-1.30, 0.345, -0.85)))
    hub_rr = list(node_positions.get("WHEEL_RR", (-1.30, 0.345,  0.85)))
    hubs = [[round(v, 4) for v in h] for h in (hub_fl, hub_fr, hub_rl, hub_rr)]

    wheel_hub_ref = hub_fr if "WHEEL_RF" in node_positions else hub_fl
    wheel_centered, wheel_r = center_wheel_meshes(wheel_rf_raw, wheel_hub_ref)
    body_batched = batch_car_role_meshes(body_raw, "body")
    glass_batched = batch_car_role_meshes(glass_raw, "glass")

    all_out_meshes = body_batched + glass_batched + wheel_centered
    if not all_out_meshes:
        raise ValueError(f"Sin geometría exportable en {src}")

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
        data_files, meta, hubs, wheel_r, node_positions, src.name
    )

    car_name = str(meta.get("name") or src.name).strip()
    out_json = OUT_DIR / f"{car_id}.json"
    spec = {
        "id": car_id,
        "name": car_name,
        "brand": str(meta.get("brand", "") or "").strip(),
        "class": str(meta.get("class", "") or "").strip(),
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
        "textureCount": total_tex_count,
        "meshCount": len(all_out_meshes),
    }
    out_json.write_text(json.dumps(spec, indent=2, ensure_ascii=False), encoding="utf-8")

    manifest_entry = {
        "id": car_id,
        "name": spec["name"],
        "brand": spec["brand"],
        "subtitle": spec["subtitle"],
        "specs": spec["specs"],
        "accent": spec["accent"],
        "json": f"cars/{car_id}.json",
        "active": True,
    }
    if write_manifest:
        update_manifest(OUT_DIR / "manifest.json", manifest_entry)

    total_tris = sum(m["icount"] // 3 for m in all_out_meshes)
    max_mb = max((ROOT / p).stat().st_size for p in parts) / (1024 * 1024)
    summary = (
        f"[OK] {car_id:38s} | {car_name[:32]:32s} | {len(parts)}p ({max_mb:5.1f} MB) | "
        f"{total_tris:9,d} tris | {sound['cylinders']:2d}cyl {physics['revLimitRpm']}rpm | {paint_hex}"
    )
    print(summary, flush=True)
    return manifest_entry


def _worker(folder_name: str):
    return folder_name, convert_car(folder_name, write_manifest=False)


def convert_all_cars():
    folders = sorted(p.name for p in RAW_DIR.iterdir() if p.is_dir())
    if not folders:
        print("No se encontraron carpetas en ac_raw_cars/")
        return
    workers = min(len(folders), max(1, (os.cpu_count() or 4) - 1), 6)
    print(f"Procesando {len(folders)} coches de ac_raw_cars/ con {workers} procesos...", flush=True)
    entries = []
    errors = []
    with ProcessPoolExecutor(max_workers=workers) as ex:
        futs = {ex.submit(_worker, fn): fn for fn in folders}
        for fut in as_completed(futs):
            fn = futs[fut]
            try:
                _, entry = fut.result()
                entries.append(entry)
            except Exception as e:
                errors.append((fn, str(e)))
                print(f"[ERROR] {fn}: {e}", file=sys.stderr, flush=True)

    entries.sort(key=lambda e: e["name"].lower())
    for entry in entries:
        update_manifest(OUT_DIR / "manifest.json", entry)

    print(f"\nResumen: {len(entries)}/{len(folders)} coches convertidos correctamente, {len(errors)} errores.")
    if errors:
        for fn, msg in errors:
            print(f"  - {fn}: {msg}", file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Uso: python3 scripts/convert_ac_car.py <carpeta_en_ac_raw_cars> | --all")
        sys.exit(1)
    if sys.argv[1] == "--all":
        convert_all_cars()
    else:
        convert_car(sys.argv[1])
