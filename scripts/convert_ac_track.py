#!/usr/bin/env python3
"""
convert_ac_track.py - Conversor completo de circuitos de Assetto Corsa (ac_raw_tracks/)
a formato compatible con el motor WebGPU, respetando el límite de 100 MB de GitHub:
  - Aplica jerarquía completa de matrices 4x4 de nodos .kn5 y corrige orientación de normales/triángulos.
  - Filtra colisionadores invisibles (isVisible=0, isRenderable=0), LODs secundarios y marcadores AC_*.
  - Extrae texturas originales sin pérdida a tracks/textures/<id>/ y exporta materiales glTF 2.0 reales.
  - Agrupa sub-mallas estáticas por material y sector espacial sin perder ni un solo vértice ni triángulo.
  - Divide automáticamente en bloques .glb < 90 MB en tracks/models/.
  - Calcula spline 3D uniforme, elevación exacta sobre la malla de asfalto, peralte, muros, curvas, boxes y cámaras TV.

Uso:
  python3 scripts/convert_ac_track.py <nombre_carpeta_en_ac_raw_tracks>
"""
import configparser
import json
import math
import re
import shutil
import struct
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW_DIR = ROOT / "ac_raw_tracks"
OUT_DIR = ROOT / "tracks"
MAX_GLB_BYTES = 90 * 1024 * 1024  # 90 MB (< 100 MB límite GitHub)

MARKER_PREFIXES = (
    "AC_START_",
    "AC_PIT_",
    "AC_HOTLAP_START_",
    "AC_TIME_",
    "AC_AB_",
    "AC_AUDIO_",
    "AC_POBJECT_",
)
COLLIDER_SUBSTRS = (
    "1WALL",
    "01WALL",
    "02WALL",
    "03WALL",
    "04WALL",
    "05WALL",
    "COLLIDER",
    "PHYS_",
)


class BinReader:
    def __init__(self, f):
        self.f = f

    def i32(self):
        return struct.unpack("<i", self.f.read(4))[0]

    def u8(self):
        return struct.unpack("<B", self.f.read(1))[0]

    def f32(self):
        return struct.unpack("<f", self.f.read(4))[0]

    def str(self):
        n = self.i32()
        return self.f.read(n).decode("utf-8", errors="replace") if n > 0 else ""

    def skip(self, n):
        self.f.seek(n, 1)


def m4_ident():
    return [
        1.0, 0.0, 0.0, 0.0,
        0.0, 1.0, 0.0, 0.0,
        0.0, 0.0, 1.0, 0.0,
        0.0, 0.0, 0.0, 1.0,
    ]


def m4_mul(a, b):
    """Multiplicación 4x4 column-major (equivalente a fila-vector DirectX b_dx * a_dx)."""
    out = [0.0] * 16
    for col in range(4):
        b0, b1, b2, b3 = b[col * 4], b[col * 4 + 1], b[col * 4 + 2], b[col * 4 + 3]
        out[col * 4 + 0] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3
        out[col * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3
        out[col * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3
        out[col * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3
    return out


def mat3_cofactors_and_det(m):
    """Devuelve (det, (c00,c01,c02, c10,c11,c12, c20,c21,c22)) para transformar normales vía (M^-1)^T."""
    a00, a10, a20 = m[0], m[1], m[2]
    a01, a11, a21 = m[4], m[5], m[6]
    a02, a12, a22 = m[8], m[9], m[10]
    c00 = +(a11 * a22 - a12 * a21)
    c01 = -(a10 * a22 - a12 * a20)
    c02 = +(a10 * a21 - a11 * a20)
    c10 = -(a01 * a22 - a02 * a21)
    c11 = +(a00 * a22 - a02 * a20)
    c12 = -(a00 * a21 - a01 * a20)
    c20 = +(a01 * a12 - a02 * a11)
    c21 = -(a00 * a12 - a02 * a10)
    c22 = +(a00 * a11 - a01 * a10)
    det = a00 * c00 + a01 * c01 + a02 * c02
    return det, (c00, c01, c02, c10, c11, c12, c20, c21, c22)


def is_dummy_1x1_png(data: bytes) -> bool:
    if len(data) <= 90 and data[:8] == b"\x89PNG\r\n\x1a\n":
        w, h = struct.unpack(">II", data[16:24])
        return w <= 1 and h <= 1
    return False


def is_flat_near_white_dds(data: bytes) -> bool:
    """Detecta texturas DDS plano-blancas/crema (multiplicadores macro de ksMultilayer/NMDetail)."""
    if len(data) < 144 or data[:4] != b"DDS ":
        return False
    h, w = struct.unpack_from("<II", data, 12)
    pf_flags = struct.unpack_from("<I", data, 80)[0]
    if not (pf_flags & 4):
        return False
    fourcc = data[84:88]
    if fourcc == b"DXT1":
        block_bytes, color_off = 8, 0
    elif fourcc in (b"DXT3", b"DXT5"):
        block_bytes, color_off = 16, 8
    else:
        return False
    bw = max(1, (w + 3) >> 2)
    bh = max(1, (h + 3) >> 2)
    nblocks = bw * bh
    data_off = 128
    if data_off + nblocks * block_bytes > len(data):
        return False
    step = max(1, nblocks // 64)
    rs, gs, bs = [], [], []
    for bi in range(0, nblocks, step):
        off = data_off + bi * block_bytes + color_off
        c0, c1 = struct.unpack_from("<HH", data, off)
        for c in (c0, c1):
            rs.append((((c >> 11) & 31) * 255 + 15) // 31)
            gs.append((((c >> 5) & 63) * 255 + 31) // 63)
            bs.append(((c & 31) * 255 + 15) // 31)
    n = len(rs)
    if n == 0:
        return False
    mr = sum(rs) / n
    mg = sum(gs) / n
    mb = sum(bs) / n
    var_r = sum((x - mr) * (x - mr) for x in rs) / n
    return mr > 180.0 and mg > 180.0 and mb > 170.0 and math.sqrt(var_r) < 25.0


def is_identity_m4(m, eps=1e-6):
    ident = m4_ident()
    return all(abs(m[i] - ident[i]) <= eps for i in range(16))


def transform_and_fix_mesh(vraw: bytes, iraw: bytes, vcount: int, icount: int, xf, fix_per_tri=False, uv_scale=1.0):
    """Transforma vértices/normales por xf y garantiza devanado CCW coherente con normales exteriores."""
    pos_f = [0.0] * (vcount * 3)
    nrm_f = [0.0] * (vcount * 3)
    uv_b = bytearray(vcount * 8)

    is_id = is_identity_m4(xf)
    det, cof = mat3_cofactors_and_det(xf)
    inv_det_sign = -1.0 if det < 0.0 else 1.0
    c00, c01, c02, c10, c11, c12, c20, c21, c22 = (c * inv_det_sign for c in cof)
    m0, m1, m2 = xf[0], xf[1], xf[2]
    m4, m5, m6 = xf[4], xf[5], xf[6]
    m8, m9, m10 = xf[8], xf[9], xf[10]
    tx, ty, tz = xf[12], xf[13], xf[14]

    bmin_x = bmin_y = bmin_z = 1e9
    bmax_x = bmax_y = bmax_z = -1e9

    unpack_v = struct.Struct("<8f").unpack_from
    for i in range(vcount):
        px, py, pz, nx, ny, nz, u, v = unpack_v(vraw, i * 44)
        if not is_id:
            wx = m0 * px + m4 * py + m8 * pz + tx
            wy = m1 * px + m5 * py + m9 * pz + ty
            wz = m2 * px + m6 * py + m10 * pz + tz
            wnx = c00 * nx + c01 * ny + c02 * nz
            wny = c10 * nx + c11 * ny + c12 * nz
            wnz = c20 * nx + c21 * ny + c22 * nz
        else:
            wx, wy, wz = px, py, pz
            wnx, wny, wnz = nx, ny, nz
        nl = math.sqrt(wnx * wnx + wny * wny + wnz * wnz)
        if nl > 1e-8:
            inv_nl = 1.0 / nl
            wnx *= inv_nl
            wny *= inv_nl
            wnz *= inv_nl
        else:
            wnx, wny, wnz = 0.0, 1.0, 0.0

        i3 = i * 3
        pos_f[i3] = wx
        pos_f[i3 + 1] = wy
        pos_f[i3 + 2] = wz
        nrm_f[i3] = wnx
        nrm_f[i3 + 1] = wny
        nrm_f[i3 + 2] = wnz
        struct.pack_into("<2f", uv_b, i * 8, u * uv_scale, v * uv_scale)

        if wx < bmin_x:
            bmin_x = wx
        if wx > bmax_x:
            bmax_x = wx
        if wy < bmin_y:
            bmin_y = wy
        if wy > bmax_y:
            bmax_y = wy
        if wz < bmin_z:
            bmin_z = wz
        if wz > bmax_z:
            bmax_z = wz

    idxs = list(struct.unpack(f"<{icount}H", iraw))
    if fix_per_tri:
        for t in range(0, icount - 2, 3):
            i0, i1, i2 = idxs[t], idxs[t + 1], idxs[t + 2]
            a0, a1, a2 = i0 * 3, i1 * 3, i2 * 3
            e1x = pos_f[a1] - pos_f[a0]
            e1y = pos_f[a1 + 1] - pos_f[a0 + 1]
            e1z = pos_f[a1 + 2] - pos_f[a0 + 2]
            e2x = pos_f[a2] - pos_f[a0]
            e2y = pos_f[a2 + 1] - pos_f[a0 + 1]
            e2z = pos_f[a2 + 2] - pos_f[a0 + 2]
            cx = e1y * e2z - e1z * e2y
            cy = e1z * e2x - e1x * e2z
            cz = e1x * e2y - e1y * e2x
            snx = nrm_f[a0] + nrm_f[a1] + nrm_f[a2]
            sny = nrm_f[a0 + 1] + nrm_f[a1 + 1] + nrm_f[a2 + 1]
            snz = nrm_f[a0 + 2] + nrm_f[a1 + 2] + nrm_f[a2 + 2]
            if cx * snx + cy * sny + cz * snz < -1e-12:
                idxs[t + 1], idxs[t + 2] = i2, i1
    elif det < 0.0:
        for t in range(0, icount - 2, 3):
            idxs[t + 1], idxs[t + 2] = idxs[t + 2], idxs[t + 1]

    pos_b = struct.pack(f"<{vcount * 3}f", *pos_f)
    nrm_b = struct.pack(f"<{vcount * 3}f", *nrm_f)
    bounds = (bmin_x, bmin_y, bmin_z, bmax_x, bmax_y, bmax_z)
    return pos_b, nrm_b, bytes(uv_b), idxs, pos_f, bounds


def classify_track_material(mat_info):
    mname = (mat_info["name"] or "").lower()
    shader = (mat_info["shader"] or "").lower()
    alpha_tested = mat_info["alpha_tested"]
    blend_mode = mat_info["blend_mode"]

    alpha_mode = "OPAQUE"
    double_sided = False
    mat_kind = 0  # 0=standard, 1=road/asphalt, 2=foliage, 3=water, 4=emissive
    roughness = 0.72
    metallic = 0.04

    tex_low = (mat_info["tex"] or "").lower()
    is_water = (
        mname == "water"
        or "watersurface" in tex_low
        or ("water" in mname and "terrain" not in mname and "landscape" not in tex_low)
    ) and "oceanliner" not in mname and "boat" not in mname and "yacht" not in mname
    if is_water:
        mat_kind = 3
        roughness = 0.06
        metallic = 0.02
    elif "tree" in shader or "foliage" in mname or "palm" in mname or "grass" in shader or "bush" in mname:
        mat_kind = 2
        alpha_mode = "MASK"
        double_sided = True
        roughness = 0.82
    elif alpha_tested or "at" in shader or "transparent" in mname or "fence" in mname or "wire" in mname or "net" in mname or "commissar" in mname or "marshall" in mname:
        alpha_mode = "MASK"
        double_sided = True
        roughness = 0.78
    elif (
        any(k in mname for k in ("track", "road", "asph", "tarmac", "pitlane", "rumble", "rmbl", "kerb", "curb"))
        or ("multilayer" in shader and not any(k in mname for k in ("grass", "sand", "grav", "verge")))
    ):
        mat_kind = 1
        roughness = 0.80
        metallic = 0.02
    elif "refl" in shader or "glass" in mname or "vetri" in mname or "metal" in mname or "armco" in mname:
        roughness = 0.32
        metallic = 0.35

    emissive = 0.0
    ks_em = mat_info["props"].get("ksEmissive", [0.0, 0.0, 0.0])
    if max(ks_em[:3]) > 0.5:
        mat_kind = 4
        emissive = min(1.0, max(ks_em[:3]) / 10.0)

    # Color base modulador suave a partir de ksAmbient / ksDiffuse
    ks_d = mat_info["props"].get("ksDiffuse", [0.6])[0]
    ks_a = mat_info["props"].get("ksAmbient", [0.5])[0]
    gain = max(0.55, min(1.15, (ks_d + ks_a) * 0.85)) if (ks_d > 0 or ks_a > 0) else 1.0
    if any(k in mname for k in ("rmbl", "rumble", "kerb", "curb")):
        gain = max(0.90, gain)
    elif mat_info.get("used_detail"):
        gain = max(0.95, gain)
    if blend_mode > 0 and alpha_mode == "OPAQUE" and mat_kind != 3:
        alpha_mode = "MASK"
        double_sided = True

    return {
        "name": mat_info["name"],
        "tex": mat_info["tex"],
        "alphaMode": alpha_mode,
        "doubleSided": double_sided,
        "matKind": mat_kind,
        "roughness": round(roughness, 3),
        "metallic": round(metallic, 3),
        "emissive": round(emissive, 3),
        "baseColorFactor": [round(gain, 3), round(gain, 3), round(gain, 3), 1.0],
    }


def parse_kn5(
    kn5_path: Path,
    tex_out_dir: Path,
    tex_case_map: dict,
    extra_tex_Lookup: dict = None,
    root_xf=None,
    fix_per_tri=False,
    collect_road_tris=False,
):
    """
    Lee un archivo .kn5 aplicando transformaciones jerárquicas 4x4.
    Devuelve (tex_names, meshes, markers, road_tris).
    """
    meshes = []
    tex_names = []
    markers = {}
    road_tris = []
    extra_tex_Lookup = extra_tex_Lookup or {}

    with open(kn5_path, "rb") as f:
        r = BinReader(f)
        if f.read(6) != b"sc6969":
            raise ValueError(f"Archivo .kn5 inválido: {kn5_path}")
        ver = r.i32()
        if ver > 5:
            r.i32()

        tex_count = r.i32()
        tex_out_dir.mkdir(parents=True, exist_ok=True)
        for _ in range(tex_count):
            _active = r.i32()
            raw_tname = Path(r.str().replace("\\", "/")).name
            tlen = r.i32()
            tdata = f.read(tlen)
            if not raw_tname:
                continue
            key = raw_tname.lower()
            # Si es dummy 1x1 y existe textura real en skins/ o texture/, usar la real
            if is_dummy_1x1_png(tdata) and key in extra_tex_Lookup:
                src_override = extra_tex_Lookup[key]
                canon = tex_case_map.get(key, raw_tname)
                shutil.copyfile(src_override, tex_out_dir / canon)
                tex_case_map[key] = canon
                tex_names.append(canon)
            elif tlen > 0 and not is_dummy_1x1_png(tdata):
                canon = tex_case_map.get(key, raw_tname)
                (tex_out_dir / canon).write_bytes(tdata)
                tex_case_map[key] = canon
                tex_names.append(canon)

        mat_count = r.i32()
        materials = []
        for _ in range(mat_count):
            mname = r.str()
            shader = r.str()
            blend_mode = r.u8()
            alpha_tested = r.u8()
            depth_mode = r.i32()
            prop_count = r.i32()
            props = {}
            for _ in range(prop_count):
                pname = r.str()
                vals = struct.unpack("<10f", f.read(40))
                if pname == "ksEmissive":
                    props[pname] = list(vals[3:6])
                else:
                    props[pname] = [vals[0]]
            map_count = r.i32()
            tmaps = {}
            for _ in range(map_count):
                sname = r.str()
                r.i32()
                tname = Path(r.str().replace("\\", "/")).name
                tmaps[sname] = tname

            diff_raw = tmaps.get("txDiffuse") or tmaps.get("txDetail") or ""
            diff_key = diff_raw.lower()
            if diff_key and diff_key not in tex_case_map and diff_key in extra_tex_Lookup:
                src_override = extra_tex_Lookup[diff_key]
                (tex_out_dir / diff_raw).write_bytes(src_override.read_bytes())
                tex_case_map[diff_key] = diff_raw
                tex_names.append(diff_raw)

            resolved_tex = tex_case_map.get(diff_key, "")
            uv_scale = 1.0
            used_detail = False
            shader_low = shader.lower()
            diff_is_flat_white = False
            if resolved_tex:
                tp = tex_out_dir / resolved_tex
                if tp.is_file():
                    diff_is_flat_white = is_flat_near_white_dds(tp.read_bytes())

            # Si txDiffuse es NULL.dds, una máscara negra de multilayer o un multiplicador blanco/crema plano
            # (p.ej. grass-b.dds, 002grass.dds en Imola), usar txDetailR con su escala UV real (multR)
            if (
                (diff_key in ("", "null.dds", "asfalto_variante.dds") or ("multilayer" in shader_low and diff_is_flat_white))
                and "txDetailR" in tmaps
            ):
                alt_key = tmaps["txDetailR"].lower()
                if alt_key in tex_case_map:
                    resolved_tex = tex_case_map[alt_key]
                    mult_r = props.get("multR", [1.0])[0]
                    if mult_r > 0.0:
                        uv_scale = max(0.12, min(2.0, mult_r))
                    used_detail = True
            elif (
                diff_is_flat_white
                and ("detail" in shader_low or "multimap" in shader_low)
                and "txDetail" in tmaps
                and props.get("useDetail", [0.0])[0] >= 0.5
            ):
                alt_key = tmaps["txDetail"].lower()
                if alt_key in tex_case_map:
                    resolved_tex = tex_case_map[alt_key]
                    det_mult = props.get("detailUVMultiplier", [1.0])[0]
                    if det_mult > 0.0:
                        uv_scale = max(0.5, min(24.0, det_mult))
                    used_detail = True

            materials.append({
                "name": mname,
                "shader": shader,
                "blend_mode": blend_mode,
                "alpha_tested": alpha_tested,
                "depth_mode": depth_mode,
                "props": props,
                "tmaps": tmaps,
                "tex": resolved_tex,
                "uv_scale": uv_scale,
                "used_detail": used_detail,
            })

        start_xf = root_xf if root_xf is not None else m4_ident()

        def read_node(parent_xf, parent_active=True, path_names=()):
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
                up_name = nname.upper()
                if up_name.startswith(MARKER_PREFIXES):
                    markers[nname] = cur_xf
            elif nclass == 2:
                # Orden real de flags KN5 v5/v6: byte0 = castShadows, byte1 = isVisible, byte2 = isTransparent
                is_shadow, is_vis, is_transp = struct.unpack("<3B", f.read(3))
                vcount = r.i32()
                vraw = f.read(vcount * 44)
                icount = r.i32()
                iraw = f.read(icount * 2)
                mat_id = r.i32()
                _layer, lod_in, _lod_out = struct.unpack("<iff", f.read(12))
                f.seek(16, 1)  # bounding sphere
                is_rend = r.u8()

                mat_info = materials[mat_id] if 0 <= mat_id < len(materials) else {
                    "name": "default", "shader": "ksPerPixel", "blend_mode": 0,
                    "alpha_tested": 0, "depth_mode": 0, "props": {}, "tmaps": {}, "tex": ""
                }
                up_name = nname.upper()
                up_path = "/".join(cur_path).upper()
                mat_name_up = mat_info["name"].upper()

                # Recopilar triángulos físicos de carretera para muestreo exacto de altura 3D
                if collect_road_tris and vcount > 0 and icount >= 3:
                    is_road_surface = (
                        any(k in up_name for k in ("ROAD", "GRIP", "ASPH", "TARMAC", "PIT"))
                        or any(k in mat_name_up for k in ("TRACK", "ROAD", "ASPH", "PITLANE"))
                    ) and not any(k in up_name for k in COLLIDER_SUBSTRS)
                    if is_road_surface:
                        _, _, _, idxs_r, pos_f_r, _ = transform_and_fix_mesh(
                            vraw, iraw, vcount, icount, cur_xf, False
                        )
                        road_tris.append((pos_f_r, idxs_r))

                is_marker = any(p.upper().startswith(MARKER_PREFIXES) for p in cur_path)
                is_collider = any(k in up_path for k in COLLIDER_SUBSTRS)
                if (
                    eff_active
                    and is_vis != 0
                    and is_rend != 0
                    and lod_in <= 0.0
                    and not is_marker
                    and not is_collider
                    and vcount > 0
                    and icount >= 3
                ):
                    pos_b, nrm_b, uv_b, idxs, _, bounds = transform_and_fix_mesh(
                        vraw, iraw, vcount, icount, cur_xf, fix_per_tri, mat_info.get("uv_scale", 1.0)
                    )
                    meshes.append({
                        "name": nname,
                        "path": cur_path,
                        "pos_b": pos_b,
                        "nrm_b": nrm_b,
                        "uv_b": uv_b,
                        "idxs": idxs,
                        "vcount": vcount,
                        "icount": len(idxs),
                        "bounds": bounds,
                        "is_transparent": bool(is_transp),
                        "mat": mat_info,
                    })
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
                read_node(cur_xf, eff_active, cur_path)

        read_node(start_xf, True, ())

    return tex_names, meshes, markers, road_tris


def batch_track_meshes(raw_meshes, sector_size=220.0, max_verts_per_batch=180000):
    """
    Agrupa sub-mallas estáticas que comparten material/textura dentro de sectores espaciales de ~220 m.
    Preserva el 100 % de los vértices, normales, UVs e índices, reduciendo draw calls drásticamente
    y manteniendo esferas de culling ajustadas.
    """
    buckets = {}
    for m in raw_meshes:
        cls = classify_track_material(m["mat"])
        bx0, by0, bz0, bx1, by1, bz1 = m["bounds"]
        cx = 0.5 * (bx0 + bx1)
        cz = 0.5 * (bz0 + bz1)
        sx = int(math.floor(cx / sector_size))
        sz = int(math.floor(cz / sector_size))
        key = (cls["tex"], cls["alphaMode"], cls["matKind"], cls["doubleSided"], sx, sz)
        buckets.setdefault(key, []).append((m, cls))

    batched = []
    for key, items in buckets.items():
        cur_pos = bytearray()
        cur_nrm = bytearray()
        cur_uv = bytearray()
        cur_idxs = []
        cur_v = 0
        bmin = [1e9, 1e9, 1e9]
        bmax = [-1e9, -1e9, -1e9]
        rep_cls = items[0][1]
        part_n = 0

        def flush():
            nonlocal cur_pos, cur_nrm, cur_uv, cur_idxs, cur_v, bmin, bmax, part_n
            if cur_v == 0 or not cur_idxs:
                return
            use_u32 = cur_v > 65535
            idx_b = (
                struct.pack(f"<{len(cur_idxs)}I", *cur_idxs)
                if use_u32
                else struct.pack(f"<{len(cur_idxs)}H", *cur_idxs)
            )
            batched.append({
                "name": f"batch_{rep_cls['name']}_{key[4]}_{key[5]}_{part_n}",
                "pos_b": bytes(cur_pos),
                "nrm_b": bytes(cur_nrm),
                "uv_b": bytes(cur_uv),
                "idx_b": idx_b,
                "idx_type": 5125 if use_u32 else 5123,
                "vcount": cur_v,
                "icount": len(cur_idxs),
                "min": [round(x, 4) for x in bmin],
                "max": [round(x, 4) for x in bmax],
                "mat_cls": rep_cls,
            })
            part_n += 1
            cur_pos = bytearray()
            cur_nrm = bytearray()
            cur_uv = bytearray()
            cur_idxs = []
            cur_v = 0
            bmin = [1e9, 1e9, 1e9]
            bmax = [-1e9, -1e9, -1e9]

        for m, _ in items:
            if cur_v > 0 and cur_v + m["vcount"] > max_verts_per_batch:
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

    return batched


def write_glb_chunk(out_path: Path, chunk_meshes):
    """Escribe un archivo .glb glTF 2.0 estándar con materiales, texturas URI y mallas."""
    bin_buf = bytearray()
    buffer_views = []
    accessors = []
    gltf_meshes = []
    nodes = []
    images = []
    textures = []
    materials = []
    img_map = {}
    mat_map = {}

    def add_view(data: bytes, target: int):
        while len(bin_buf) % 4 != 0:
            bin_buf.append(0)
        off = len(bin_buf)
        bin_buf.extend(data)
        idx = len(buffer_views)
        buffer_views.append({
            "buffer": 0,
            "byteOffset": off,
            "byteLength": len(data),
            "target": target,
        })
        return idx

    def get_mat_idx(cls):
        mkey = (
            cls.get("name", ""),
            cls.get("tex", ""),
            cls.get("alphaMode", "OPAQUE"),
            cls.get("doubleSided", False),
            cls.get("matKind", 0),
            tuple(cls.get("baseColorFactor", [1, 1, 1, 1])),
            cls.get("roughness", 0.7),
            cls.get("metallic", 0.0),
            cls.get("matId", -1),
        )
        if mkey in mat_map:
            return mat_map[mkey]

        pbr = {
            "baseColorFactor": list(cls.get("baseColorFactor", [1.0, 1.0, 1.0, 1.0])),
            "roughnessFactor": float(cls.get("roughness", 0.7)),
            "metallicFactor": float(cls.get("metallic", 0.0)),
        }
        tex_file = cls.get("tex", "")
        if tex_file:
            if tex_file not in img_map:
                img_idx = len(images)
                images.append({"uri": tex_file})
                tex_idx = len(textures)
                textures.append({"source": img_idx})
                img_map[tex_file] = tex_idx
            pbr["baseColorTexture"] = {"index": img_map[tex_file]}

        gmat = {
            "name": cls.get("name", "mat"),
            "pbrMetallicRoughness": pbr,
            "doubleSided": bool(cls.get("doubleSided", False)),
            "extras": {
                "matKind": int(cls.get("matKind", 0)),
                "emissive": float(cls.get("emissive", 0.0)),
            },
        }
        if "matId" in cls:
            gmat["extras"]["matId"] = int(cls["matId"])
        if "coat" in cls:
            gmat["extras"]["coat"] = float(cls["coat"])

        amode = cls.get("alphaMode", "OPAQUE")
        if amode == "MASK":
            gmat["alphaMode"] = "MASK"
            gmat["alphaCutoff"] = 0.45
        elif amode == "BLEND":
            gmat["alphaMode"] = "BLEND"

        idx = len(materials)
        materials.append(gmat)
        mat_map[mkey] = idx
        return idx

    for m in chunk_meshes:
        bv_pos = add_view(m["pos_b"], 34962)
        bv_nrm = add_view(m["nrm_b"], 34962)
        bv_uv = add_view(m["uv_b"], 34962)
        bv_idx = add_view(m["idx_b"], 34963)

        acc_pos_obj = {
            "bufferView": bv_pos,
            "componentType": 5126,
            "count": m["vcount"],
            "type": "VEC3",
        }
        if "min" in m and "max" in m:
            acc_pos_obj["min"] = m["min"]
            acc_pos_obj["max"] = m["max"]
        acc_pos = len(accessors)
        accessors.append(acc_pos_obj)

        acc_nrm = len(accessors)
        accessors.append({"bufferView": bv_nrm, "componentType": 5126, "count": m["vcount"], "type": "VEC3"})
        acc_uv = len(accessors)
        accessors.append({"bufferView": bv_uv, "componentType": 5126, "count": m["vcount"], "type": "VEC2"})
        acc_idx = len(accessors)
        accessors.append({
            "bufferView": bv_idx,
            "componentType": m.get("idx_type", 5123),
            "count": m["icount"],
            "type": "SCALAR",
        })

        mat_idx = get_mat_idx(m["mat_cls"])
        m_idx = len(gltf_meshes)
        gltf_meshes.append({
            "name": m["name"],
            "primitives": [{
                "attributes": {"POSITION": acc_pos, "NORMAL": acc_nrm, "TEXCOORD_0": acc_uv},
                "indices": acc_idx,
                "material": mat_idx,
            }],
        })
        nodes.append({"name": m.get("node_name", m["name"]), "mesh": m_idx})

    while len(bin_buf) % 4 != 0:
        bin_buf.append(0)

    gltf = {
        "asset": {"version": "2.0", "generator": "Carreras AC WebGPU Converter"},
        "scene": 0,
        "scenes": [{"nodes": list(range(len(nodes)))}],
        "nodes": nodes,
        "meshes": gltf_meshes,
        "materials": materials,
        "buffers": [{"byteLength": len(bin_buf)}],
        "bufferViews": buffer_views,
        "accessors": accessors,
    }
    if images:
        gltf["images"] = images
        gltf["textures"] = textures

    json_bytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    while len(json_bytes) % 4 != 0:
        json_bytes += b" "

    total_len = 12 + 8 + len(json_bytes) + 8 + len(bin_buf)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with open(out_path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total_len))
        f.write(struct.pack("<II", len(json_bytes), 0x4E4F534A))
        f.write(json_bytes)
        f.write(struct.pack("<II", len(bin_buf), 0x004E4942))
        f.write(bin_buf)


def build_road_spatial_grid(road_tris, cell=4.0):
    grid = {}
    for pos_f, idxs in road_tris:
        for t in range(0, len(idxs) - 2, 3):
            a0, a1, a2 = idxs[t] * 3, idxs[t + 1] * 3, idxs[t + 2] * 3
            x0, y0, z0 = pos_f[a0], pos_f[a0 + 1], pos_f[a0 + 2]
            x1, y1, z1 = pos_f[a1], pos_f[a1 + 1], pos_f[a1 + 2]
            x2, y2, z2 = pos_f[a2], pos_f[a2 + 1], pos_f[a2 + 2]
            denom = (z1 - z2) * (x0 - x2) + (x2 - x1) * (z0 - z2)
            if abs(denom) < 1e-7:
                continue
            tri = (x0, y0, z0, x1, y1, z1, x2, y2, z2, 1.0 / denom)
            ix0 = int(math.floor(min(x0, x1, x2) / cell))
            ix1 = int(math.floor(max(x0, x1, x2) / cell))
            iz0 = int(math.floor(min(z0, z1, z2) / cell))
            iz1 = int(math.floor(max(z0, z1, z2) / cell))
            for ix in range(ix0, ix1 + 1):
                for iz in range(iz0, iz1 + 1):
                    grid.setdefault((ix, iz), []).append(tri)
    return grid, cell


def sample_road_height(grid, cell, x, z, expected_y, tol=2.8):
    best_y = None
    best_diff = tol
    ix = int(math.floor(x / cell))
    iz = int(math.floor(z / cell))
    tris = grid.get((ix, iz))
    if not tris:
        return None
    for x0, y0, z0, x1, y1, z1, x2, y2, z2, inv_d in tris:
        w0 = ((z1 - z2) * (x - x2) + (x2 - x1) * (z - z2)) * inv_d
        if w0 < -0.03 or w0 > 1.03:
            continue
        w1 = ((z2 - z0) * (x - x2) + (x0 - x2) * (z - z2)) * inv_d
        if w1 < -0.03 or w1 > 1.03:
            continue
        w2 = 1.0 - w0 - w1
        if w2 < -0.03 or w2 > 1.03:
            continue
        yh = w0 * y0 + w1 * y1 + w2 * y2
        diff = abs(yh - expected_y)
        if diff < best_diff:
            best_diff = diff
            best_y = yh
    return best_y


def build_uniform_track_spline(ai_path: Path, road_tris, markers, target_ds=3.0):
    """
    Lee ai/fast_lane.ai completo y remuestrea el circuito cerrado con paso uniforme ds = 3.0 m,
    ajustando la altura exacta sobre la malla de asfalto 3D y calculando barL, barR, bank y startS/D.
    """
    if not ai_path.is_file():
        return {
            "ds": 3.0, "hw": 6.0, "points": [[0, 0, 0], [0, 0, 100], [100, 0, 100]],
            "barL": [], "barR": [], "bank": [], "aiLine": [], "startS": 0.0, "startD": 0.0
        }

    raw = ai_path.read_bytes()
    _, count, _, _ = struct.unpack("<4i", raw[:16])
    pts = [struct.unpack_from("<4fi", raw, 16 + i * 20) for i in range(count)]

    det_off = 16 + count * 20
    wall_l = [5.5] * count
    wall_r = [5.5] * count
    if len(raw) >= det_off + 4 + count * 72:
        det_cnt = struct.unpack_from("<i", raw, det_off)[0]
        if det_cnt == count:
            for i in range(count):
                d = struct.unpack_from("<18f", raw, det_off + 4 + i * 72)
                wl = d[5] if 0.5 <= d[5] <= 25.0 else 5.5
                wr = d[6] if 0.5 <= d[6] <= 25.0 else 5.5
                wall_l[i] = wl
                wall_r[i] = wr

    # Construir arco acumulado real en XZ para cerrar el bucle limpiamente
    arc = [0.0] * (count + 1)
    for i in range(count):
        j = (i + 1) % count
        arc[i + 1] = arc[i] + math.hypot(pts[j][0] - pts[i][0], pts[j][2] - pts[i][2])
    total_len = arc[count]
    n_samples = max(32, int(round(total_len / target_ds)))
    ds = total_len / n_samples

    grid, cell = build_road_spatial_grid(road_tris, 4.0) if road_tris else ({}, 4.0)

    # Muestreo inicial sobre fast_lane
    fx = [0.0] * n_samples
    fy = [0.0] * n_samples
    fz = [0.0] * n_samples
    wl_s = [0.0] * n_samples
    wr_s = [0.0] * n_samples

    idx_src = 0
    for k in range(n_samples):
        s_target = k * ds
        while idx_src + 1 < count and arc[idx_src + 1] < s_target:
            idx_src += 1
        j = (idx_src + 1) % count
        seg = max(1e-6, arc[idx_src + 1] - arc[idx_src])
        t = max(0.0, min(1.0, (s_target - arc[idx_src]) / seg))
        fx[k] = pts[idx_src][0] + (pts[j][0] - pts[idx_src][0]) * t
        fy[k] = pts[idx_src][1] + (pts[j][1] - pts[idx_src][1]) * t
        fz[k] = pts[idx_src][2] + (pts[j][2] - pts[idx_src][2]) * t
        wl_s[k] = wall_l[idx_src] + (wall_l[j] - wall_l[idx_src]) * t
        wr_s[k] = wall_r[idx_src] + (wall_r[j] - wall_r[idx_src]) * t

    # Desplazar al eje geométrico de la pista (mitad entre borde izq y borde der)
    cx = [0.0] * n_samples
    cy = [0.0] * n_samples
    cz = [0.0] * n_samples
    bar_l = [0.0] * n_samples
    bar_r = [0.0] * n_samples
    bank = [0.0] * n_samples
    ai_line = [0.0] * n_samples
    half_widths = []

    for k in range(n_samples):
        kp = (k - 1) % n_samples
        kn = (k + 1) % n_samples
        tx = fx[kn] - fx[kp]
        tz = fz[kn] - fz[kp]
        tl = math.hypot(tx, tz) or 1.0
        tx /= tl
        tz /= tl
        # Vector derecha en mundo Y-up: (-tz, +tx)
        rx, rz = -tz, tx
        shift_to_center = 0.5 * (wr_s[k] - wl_s[k])
        hw_k = max(3.5, min(14.0, 0.5 * (wl_s[k] + wr_s[k])))
        half_widths.append(hw_k)

        x_mid = fx[k] + rx * shift_to_center
        z_mid = fz[k] + rz * shift_to_center
        exp_y = fy[k] - 0.375

        yh = sample_road_height(grid, cell, x_mid, z_mid, exp_y) if grid else None
        if yh is None:
            yh = exp_y

        # Muestrear peralte transversal entre -2.5m (izq) y +2.5m (der)
        if grid:
            yl = sample_road_height(grid, cell, x_mid - rx * 2.5, z_mid - rz * 2.5, yh, 1.2)
            yr = sample_road_height(grid, cell, x_mid + rx * 2.5, z_mid + rz * 2.5, yh, 1.2)
            if yl is not None and yr is not None:
                # En TrackFactory.trackSurfY: y = y_center - d * bank => bank = (yl - yr) / 5.0
                bank[k] = max(-0.22, min(0.22, (yl - yr) / 5.0))

        cx[k] = x_mid
        cy[k] = yh
        cz[k] = z_mid
        bar_l[k] = round(hw_k + 0.65, 2)
        bar_r[k] = round(hw_k + 0.65, 2)
        ai_line[k] = round(-shift_to_center, 3)

    # Suavizado ligero gaussiano sobre cy y bank para evitar escalones numéricos de triángulos
    cy_sm = [0.0] * n_samples
    bk_sm = [0.0] * n_samples
    for k in range(n_samples):
        sy = sb = sw = 0.0
        for q in range(-3, 4):
            w = math.exp(-0.5 * q * q / 2.25)
            idx = (k + q) % n_samples
            sy += cy[idx] * w
            sb += bank[idx] * w
            sw += w
        cy_sm[k] = sy / sw
        bk_sm[k] = round(sb / sw, 4)

    half_widths.sort()
    median_hw = round(max(4.2, min(12.0, half_widths[int(len(half_widths) * 0.65)])), 2)

    # Proyectar AC_START_0 sobre la spline para posición exacta de parrilla
    start_s = 0.0
    start_d = 0.0
    if "AC_START_0" in markers:
        sm = markers["AC_START_0"]
        sx0, sy0, sz0 = sm[12], sm[13], sm[14]
        best_i = 0
        best_d2 = 1e18
        for k in range(n_samples):
            if abs(cy_sm[k] - sy0) > 6.0:
                continue
            d2 = (cx[k] - sx0) ** 2 + (cz[k] - sz0) ** 2
            if d2 < best_d2:
                best_d2 = d2
                best_i = k
        kn = (best_i + 1) % n_samples
        tx = cx[kn] - cx[best_i]
        tz = cz[kn] - cz[best_i]
        tl = math.hypot(tx, tz) or 1.0
        tx /= tl
        tz /= tl
        dx = sx0 - cx[best_i]
        dz = sz0 - cz[best_i]
        along = dx * tx + dz * tz
        lat = dx * (-tz) + dz * tx
        start_s = round((best_i * ds + along) % (n_samples * ds), 2)
        # Si está cerca del final de la vuelta (p.ej. antes de meta), expresar como s negativo para gameRestart
        if start_s > n_samples * ds * 0.5:
            start_s = round(start_s - n_samples * ds, 2)
        start_d = round(max(-median_hw + 1.2, min(median_hw - 1.2, lat)), 2)

    points = [[round(cx[k], 3), round(cy_sm[k], 3), round(cz[k], 3)] for k in range(n_samples)]
    return {
        "ds": round(ds, 5),
        "L": round(n_samples * ds, 3),
        "hw": median_hw,
        "points": points,
        "barL": bar_l,
        "barR": bar_r,
        "bank": bk_sm,
        "aiLine": ai_line,
        "startS": start_s,
        "startD": start_d,
    }


def parse_ac_ini(ini_path: Path):
    cfg = configparser.ConfigParser(interpolation=None, strict=False, inline_comment_prefixes=(";", "#"))
    cfg.optionxform = str
    if ini_path.is_file():
        text = ini_path.read_text(encoding="utf-8-sig", errors="ignore")
        cfg.read_string(text)
    return cfg


def detect_corners_from_spline(points, ds: float):
    """Detecta automáticamente los ápices de curvas a partir de la curvatura 2D del spline."""
    n = len(points)
    if n < 12:
        return []
    tx = [0.0] * n
    tz = [0.0] * n
    for i in range(n):
        ip = (i - 1) % n
        inx = (i + 1) % n
        dx = points[inx][0] - points[ip][0]
        dz = points[inx][2] - points[ip][2]
        dl = math.hypot(dx, dz) or 1.0
        tx[i], tz[i] = dx / dl, dz / dl
    curv = [0.0] * n
    for i in range(n):
        ip = (i - 3) % n
        inx = (i + 3) % n
        cross = tx[ip] * tz[inx] - tz[ip] * tx[inx]
        curv[i] = abs(cross / max(1e-3, 6.0 * ds))
    # Suavizado simple y búsqueda de máximos locales (> 0.0045 rad/m)
    sm = [sum(curv[(i + o) % n] for o in range(-3, 4)) / 7.0 for i in range(n)]
    peaks = []
    min_gap = max(15, int(round(90.0 / max(1.0, ds))))
    for i in range(n):
        v = sm[i]
        if v < 0.0045:
            continue
        if v >= sm[(i - 1) % n] and v >= sm[(i + 1) % n]:
            if not peaks or (i - peaks[-1][0]) >= min_gap:
                peaks.append((i, v))
            elif v > peaks[-1][1]:
                peaks[-1] = (i, v)
    corners = []
    for idx_c, (si, _) in enumerate(peaks, start=1):
        corners.append({"s": round(si * ds, 1), "name": f"Turn {idx_c}"})
    return corners


def parse_sections_ini(ini_path: Path, track_len: float):
    cfg = parse_ac_ini(ini_path)
    corners = []
    for sec in cfg.sections():
        if not sec.upper().startswith("SECTION"):
            continue
        name = cfg.get(sec, "TEXT", fallback="").strip()
        try:
            in_f = float(cfg.get(sec, "IN", fallback="0").split()[0])
            out_f = float(cfg.get(sec, "OUT", fallback="0").split()[0])
        except ValueError:
            continue
        if name:
            corners.append({
                "name": name,
                "s0": round(in_f * track_len, 1),
                "s1": round(out_f * track_len, 1),
            })
    return corners


def parse_cameras_ini(ini_path: Path, track_len: float):
    cfg = parse_ac_ini(ini_path)
    cams = []
    for sec in cfg.sections():
        if not sec.upper().startswith("CAMERA_"):
            continue
        pos_str = cfg.get(sec, "POSITION", fallback="")
        parts = [p.strip() for p in pos_str.split(",") if p.strip()]
        if len(parts) < 3:
            continue
        try:
            px, py, pz = float(parts[0]), float(parts[1]), float(parts[2])
            in_pt = float(cfg.get(sec, "IN_POINT", fallback="0").split()[0])
        except ValueError:
            continue
        cams.append({
            "name": cfg.get(sec, "NAME", fallback=sec).strip(),
            "s": round(in_pt * track_len, 1),
            "x": round(px, 2),
            "y": round(py, 2),
            "z": round(pz, 2),
        })
    return cams


def resolve_track_src_and_layout(track_folder_name: str, layout_override: str = None):
    """Resuelve carpeta real del circuito (soporta paquetes anidados content/tracks/ y multi-layout)."""
    base = RAW_DIR / track_folder_name
    if not base.is_dir():
        raise FileNotFoundError(f"No existe la carpeta: {base}")

    src = base
    nested_candidates = sorted(base.rglob("content/tracks"))
    if nested_candidates:
        # Preferir variante 3D Trees si existe
        nested_candidates.sort(key=lambda p: (0 if "3d trees" in str(p).lower() else 1, str(p)))
        subs = sorted(p for p in nested_candidates[0].iterdir() if p.is_dir())
        if subs:
            src = subs[0]

    layout = layout_override
    if not layout:
        preferred_layouts = ["layout_f1", "nordschleife", "normal", "gp", "full", "24h"]
        for cand in preferred_layouts:
            if (src / f"models_{cand}.ini").is_file() and (src / cand / "ai" / "fast_lane.ai").is_file():
                layout = cand
                break
        if not layout and not (src / "models.ini").is_file():
            for mi in sorted(src.glob("models_*.ini")):
                cand = mi.stem[len("models_"):]
                if (src / cand / "ai" / "fast_lane.ai").is_file():
                    layout = cand
                    break

    if layout:
        models_ini = src / f"models_{layout}.ini"
        if not models_ini.is_file():
            models_ini = src / "models.ini"
        ui_json = src / "ui" / layout / "ui_track.json"
        if not ui_json.is_file():
            ui_json = src / "ui" / "ui_track.json"
        ai_path = src / layout / "ai" / "fast_lane.ai"
        if not ai_path.is_file():
            ai_path = src / "ai" / "fast_lane.ai"
        data_dir = src / layout / "data"
        if not data_dir.is_dir():
            data_dir = src / "data"
    else:
        models_ini = src / "models.ini"
        ui_json = src / "ui" / "ui_track.json"
        ai_path = src / "ai" / "fast_lane.ai"
        data_dir = src / "data"

    return src, layout, models_ini, ui_json, ai_path, data_dir


def read_models_list(src: Path, models_ini: Path = None):
    models_ini = models_ini or (src / "models.ini")
    if not models_ini.is_file():
        return [(p, m4_ident()) for p in sorted(src.glob("*.kn5"))]

    cfg = parse_ac_ini(models_ini)
    out = []
    for sec in cfg.sections():
        if not sec.upper().startswith("MODEL_"):
            continue
        fname = cfg.get(sec, "FILE", fallback="").strip()
        if not fname:
            continue
        fpath = src / fname
        if not fpath.is_file():
            continue
        xf = m4_ident()
        pos_s = cfg.get(sec, "POSITION", fallback="0,0,0")
        p_parts = [p.strip() for p in pos_s.split(",") if p.strip()]
        if len(p_parts) >= 3:
            try:
                xf[12], xf[13], xf[14] = float(p_parts[0]), float(p_parts[1]), float(p_parts[2])
            except ValueError:
                pass
        out.append((fpath, xf))
    return out if out else [(p, m4_ident()) for p in sorted(src.glob("*.kn5"))]


def update_manifest(manifest_path: Path, entry: dict):
    items = []
    if manifest_path.is_file():
        try:
            items = json.loads(manifest_path.read_text(encoding="utf-8"))
        except Exception:
            items = []
    updated = False
    for i, it in enumerate(items):
        if it.get("id") == entry["id"]:
            items[i] = entry
            updated = True
            break
    if not updated:
        items.append(entry)
    manifest_path.parent.mkdir(parents=True, exist_ok=True)
    manifest_path.write_text(json.dumps(items, indent=2, ensure_ascii=False), encoding="utf-8")


def convert_track(track_folder_name: str, layout_override: str = None):
    src, layout, models_ini, ui_json, ai_path, data_dir = resolve_track_src_and_layout(
        track_folder_name, layout_override
    )

    track_id = re.sub(r"[^a-z0-9_-]+", "_", src.name.lower()).strip("_")
    tex_dir = OUT_DIR / "textures" / track_id
    mod_dir = OUT_DIR / "models"
    if tex_dir.exists():
        shutil.rmtree(tex_dir)
    tex_dir.mkdir(parents=True, exist_ok=True)
    mod_dir.mkdir(parents=True, exist_ok=True)
    for old_part in mod_dir.glob(f"{track_id}_part*.glb"):
        old_part.unlink()

    meta = {}
    if ui_json.is_file():
        try:
            meta = json.loads(ui_json.read_text(encoding="utf-8-sig", errors="ignore"), strict=False)
        except Exception:
            meta = {}

    extra_tex_lookup = {}
    for sub in ("skins/default", "texture"):
        sd = src / sub
        if sd.is_dir():
            for tf in sd.iterdir():
                if tf.is_file() and tf.suffix.lower() in (".dds", ".png", ".jpg", ".jpeg"):
                    extra_tex_lookup[tf.name.lower()] = tf

    tex_case_map = {}
    all_textures = []
    raw_meshes = []
    all_markers = {}
    all_road_tris = []

    kn5_entries = read_models_list(src, models_ini)
    for kn5_path, root_xf in kn5_entries:
        tnames, meshes, markers, rtris = parse_kn5(
            kn5_path,
            tex_dir,
            tex_case_map,
            extra_tex_lookup,
            root_xf=root_xf,
            fix_per_tri=False,
            collect_road_tris=True,
        )
        all_textures.extend(tnames)
        raw_meshes.extend(meshes)
        all_markers.update(markers)
        all_road_tris.extend(rtris)

    batched_meshes = batch_track_meshes(raw_meshes)

    # Eliminar texturas extraídas no referenciadas por ningún lote visible para ahorrar espacio
    used_tex = {m["mat_cls"]["tex"].lower() for m in batched_meshes if m["mat_cls"].get("tex")}
    for tf in list(tex_dir.iterdir()):
        if tf.is_file() and tf.name.lower() not in used_tex:
            tf.unlink()

    parts = []
    cur_chunk = []
    cur_bytes = 0
    part_idx = 1
    for m in batched_meshes:
        m_bytes = len(m["pos_b"]) + len(m["nrm_b"]) + len(m["uv_b"]) + len(m["idx_b"])
        if cur_chunk and cur_bytes + m_bytes > MAX_GLB_BYTES:
            p_path = mod_dir / f"{track_id}_part{part_idx:02d}.glb"
            write_glb_chunk(p_path, cur_chunk)
            parts.append(f"tracks/models/{p_path.name}")
            part_idx += 1
            cur_chunk = []
            cur_bytes = 0
        cur_chunk.append(m)
        cur_bytes += m_bytes
    if cur_chunk:
        p_path = mod_dir / f"{track_id}_part{part_idx:02d}.glb"
        write_glb_chunk(p_path, cur_chunk)
        parts.append(f"tracks/models/{p_path.name}")

    spline = build_uniform_track_spline(ai_path, all_road_tris, all_markers, target_ds=3.0)
    track_len = spline["L"]
    corners = parse_sections_ini(data_dir / "sections.ini", track_len)
    if not corners and (src / "data" / "sections.ini").is_file():
        corners = parse_sections_ini(src / "data" / "sections.ini", track_len)
    if not corners:
        corners = detect_corners_from_spline(spline["points"], spline["ds"])
    tv_cams = parse_cameras_ini(data_dir / "cameras.ini", track_len)
    if not tv_cams and (src / "data" / "cameras.ini").is_file():
        tv_cams = parse_cameras_ini(src / "data" / "cameras.ini", track_len)

    # Extraer ángulos solares de data/lighting.ini (si existe) para evitar sol rasante oculto tras edificios
    sun_cfg = {"elDeg": 45.0, "azDeg": 135.0, "colorElDeg": 38.0}
    lighting_ini = data_dir / "lighting.ini"
    if lighting_ini.is_file():
        lcp = parse_ac_ini(lighting_ini)
        if lcp.has_section("LIGHTING"):
            try:
                pitch = float(lcp.get("LIGHTING", "SUN_PITCH_ANGLE", fallback="35").split(";")[0].strip())
                heading = float(lcp.get("LIGHTING", "SUN_HEADING_ANGLE", fallback="135").split(";")[0].strip())
                el_deg = round(max(30.0, min(65.0, 75.0 - pitch * 0.9)), 1)
                sun_cfg = {
                    "elDeg": el_deg,
                    "azDeg": round(heading, 1),
                    "colorElDeg": round(max(24.0, el_deg - 6.0), 1),
                }
            except ValueError:
                pass

    country = meta.get("country", "")
    city = meta.get("city", "")
    len_str = f"{track_len / 1000.0:.3f} km"
    specs_parts = [len_str]
    if corners:
        specs_parts.append(f"{len(corners)} curvas")
    if city or country:
        specs_parts.append(" · ".join(x for x in (city, country) if x))
    specs_str = " · ".join(specs_parts)

    out_json = OUT_DIR / f"{track_id}.json"
    spec = {
        "id": track_id,
        "name": meta.get("name", track_folder_name),
        "subtitle": meta.get("description") or city or meta.get("name", track_folder_name),
        "specs": specs_str,
        "country": country,
        "city": city,
        "length": meta.get("length", len_str),
        "width": meta.get("width", ""),
        "ds": spline["ds"],
        "hw": spline["hw"],
        "startS": spline["startS"],
        "startD": spline["startD"],
        "points": spline["points"],
        "barL": spline["barL"],
        "barR": spline["barR"],
        "bank": spline["bank"],
        "aiLine": spline["aiLine"],
        "corners": corners,
        "tvCams": tv_cams,
        "sun": sun_cfg,
        "poses": [
            {"nome": "Parrilla Delantera 3/4", "tipo": "coche", "s": spline["startS"], "d": spline["startD"], "yaw": 0, "ojo": [3.8, 1.35, -2.9], "blanco": [0.1, 0.65, 0.0], "fov": 0.52},
            {"nome": "Persecución Trasera", "tipo": "coche", "s": round(track_len * 0.25, 1), "d": 0.0, "yaw": 0, "ojo": [-5.2, 1.55, 0.0], "blanco": [2.2, 0.85, 0.0], "fov": 0.78},
            {"nome": "Perfil Lateral GT", "tipo": "coche", "s": round(track_len * 0.55, 1), "d": 0.0, "yaw": 0, "ojo": [0.2, 1.05, 4.4], "blanco": [0.0, 0.62, 0.0], "fov": 0.50},
            {"nome": "Ápice Curva Lenta", "tipo": "coche", "s": round(track_len * 0.39, 1), "d": -1.0, "yaw": 0.12, "ojo": [4.2, 1.85, 3.1], "blanco": [-0.3, 0.55, 0.0], "fov": 0.58},
        ],
        "pit": {"s0": -110.0, "s1": 160.0, "wallD": round(spline["hw"] + 0.8, 2)},
        "stand": {"s0": -80.0, "s1": 80.0, "d0": -16.0, "d1": -36.0},
        "terrain": {"type": "flat"},
        "models": parts,
        "textureDir": f"tracks/textures/{track_id}/",
        "textureCount": len(set(t.lower() for t in all_textures)),
        "meshCount": len(batched_meshes),
        "rawMeshCount": len(raw_meshes),
        "ambient": {"foliage": 0.6, "cicadas": 0.3, "birds": 0.5, "crowd": 1.0},
    }
    try:
        from extract_track_runoff import extract_runoff_for_spec
        extract_runoff_for_spec(spec, base_dir=str(ROOT))
    except Exception as exc:
        print(f"  [WARN] No se pudo extraer runoff/arenales del GLB: {exc}")
    out_json.write_text(json.dumps(spec, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")

    update_manifest(OUT_DIR / "manifest.json", {
        "id": track_id,
        "name": spec["name"],
        "subtitle": spec["subtitle"],
        "specs": spec["specs"],
        "json": f"tracks/{track_id}.json",
        "active": True,
    })

    total_tris = sum(m["icount"] // 3 for m in batched_meshes)
    print(
        f"[OK] Circuito '{track_id}' -> {len(parts)} partes .glb (<90MB), "
        f"{spec['textureCount']} texturas, {len(raw_meshes)}->{len(batched_meshes)} lotes ({total_tris:,} tris), "
        f"{len(spline['points'])} muestras 3D, {len(corners)} curvas, {len(tv_cams)} cámaras TV"
    )


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Uso: python3 scripts/convert_ac_track.py <carpeta_en_ac_raw_tracks> [layout] | --all")
        sys.exit(1)
    if sys.argv[1] == "--all":
        for folder in sorted(p.name for p in RAW_DIR.iterdir() if p.is_dir()):
            convert_track(folder)
    else:
        convert_track(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else None)
