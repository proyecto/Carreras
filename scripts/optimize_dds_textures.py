#!/usr/bin/env python3
"""
optimize_dds_textures.py
Optimiza texturas DDS en paralelo (ImageMagick 7) para WebGPU:
  - Coches (cars/textures/): tope --car-max (por defecto 2048 px)
  - Circuitos (tracks/textures/): tope --track-max (por defecto 1024 px)
  - Comprime DDS RAW (32/24/16/8 bpp) a DXT1 (opacas) o DXT5 (con alpha real)
  - Convierte DXT5 100% opacas (min_alpha >= 0.99) a DXT1 (50% menos tamaño, misma calidad RGB)
  - Genera cadena completa de mipmaps y garantiza dimensiones múltiplos de 4 para WebGPU BCn
  - Valida cabecera DDS + tamaño antes de reemplazar de forma atómica
  - Opcionalmente elimina texturas huérfanas no referenciadas por ningún .glb (--clean-orphans)
"""
import argparse
import concurrent.futures
import glob
import json
import math
import os
import struct
import subprocess
import tempfile
import time


def parse_dds_header(path):
    with open(path, "rb") as f:
        hdr = f.read(148)
    if len(hdr) < 128 or hdr[:4] != b"DDS ":
        return None
    h, w, pitch, depth, mips = struct.unpack_from("<IIIII", hdr, 12)
    pf_flags = struct.unpack_from("<I", hdr, 80)[0]
    fourcc = hdr[84:88]
    if pf_flags & 0x4:
        fmt = fourcc.decode("ascii", "replace")
        if fmt == "DX10" and len(hdr) >= 148:
            dxgi = struct.unpack_from("<I", hdr, 128)[0]
            fmt = f"DX10({dxgi})"
    else:
        bpp = struct.unpack_from("<I", hdr, 88)[0]
        fmt = f"RAW_{bpp}bpp"
    return {"w": w, "h": h, "mips": mips, "fmt": fmt}


def collect_referenced_textures():
    refs = set()
    for gpath in glob.glob("cars/models/*.glb") + glob.glob("tracks/models/*.glb"):
        with open(gpath, "rb") as f:
            hdr = f.read(20)
            if len(hdr) < 20:
                continue
            jlen = struct.unpack("<I", hdr[12:16])[0]
            gltf = json.loads(f.read(jlen).decode("utf8"))
        for im in gltf.get("images", []):
            uri = im.get("uri")
            if uri:
                refs.add(os.path.basename(uri).lower())
    return refs


def calc_target_size(w, h, max_dim):
    if w <= 0 or h <= 0:
        return (w, h, False)
    scale = 1.0
    if max(w, h) > max_dim:
        scale = max_dim / float(max(w, h))
    tw = max(4, int(round((w * scale) / 4.0)) * 4)
    th = max(4, int(round((h * scale) / 4.0)) * 4)
    resized = (tw != w) or (th != h)
    return (tw, th, resized)


def has_real_alpha(path):
    try:
        out = subprocess.check_output(
            ["magick", path, "-format", "%[fx:minima.a]", "info:"],
            text=True,
            stderr=subprocess.DEVNULL,
        ).strip()
        return float(out) < 0.99
    except Exception:
        return True


def optimize_one(task):
    path, max_dim, dry_run = task
    orig_sz = os.path.getsize(path)
    info = parse_dds_header(path)
    if not info:
        return ("skip", path, orig_sz, orig_sz, "invalid_dds")

    w, h, fmt = info["w"], info["h"], info["fmt"]
    tw, th, needs_resize = calc_target_size(w, h, max_dim)
    is_raw = fmt.startswith("RAW_")
    is_dxt5 = fmt == "DXT5"
    is_dxt3 = fmt == "DXT3"
    is_bc7 = fmt in ("DX10(98)", "DX10(99)")

    # Decidir si hace falta procesar
    if not needs_resize and not is_raw and not is_dxt5 and not is_dxt3 and not is_bc7:
        # Ya es DXT1 y está dentro del tope de resolución
        return ("keep", path, orig_sz, orig_sz, fmt)

    # Si es DXT5/DXT3/BC7 y NO hay que redimensionar, comprobar si es 100% opaca
    alpha = has_real_alpha(path)
    target_comp = "dxt5" if alpha else "dxt1"

    if not needs_resize and not is_raw:
        if target_comp == "dxt5" and (is_dxt5 or is_bc7):
            # Ya comprimida con alpha real y dentro del tope
            return ("keep", path, orig_sz, orig_sz, fmt)

    if dry_run:
        # Estimación rápida sin escribir
        bpp_new = 1.0 if target_comp == "dxt5" else 0.5
        est_sz = int(tw * th * bpp_new * 1.333) + 128
        if est_sz >= orig_sz * 0.96:
            return ("keep", path, orig_sz, orig_sz, fmt)
        return ("opt", path, orig_sz, est_sz, f"{fmt}->{target_comp.upper()} {w}x{h}->{tw}x{th}")

    fd, tmp_path = tempfile.mkstemp(suffix=".dds", dir=os.path.dirname(path))
    os.close(fd)
    try:
        mips = max(0, int(math.floor(math.log2(max(tw, th)))))
        cmd = ["magick", path]
        if needs_resize:
            cmd += ["-filter", "Lanczos", "-resize", f"{tw}x{th}!"]
        cmd += [
            "-define", f"dds:compression={target_comp}",
            "-define", f"dds:mipmaps={mips}",
            "-define", "dds:fast-mipmaps=true",
            tmp_path,
        ]
        subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

        new_sz = os.path.getsize(tmp_path)
        new_info = parse_dds_header(tmp_path)
        if not new_info or new_info["w"] != tw or new_info["h"] != th:
            os.remove(tmp_path)
            return ("err", path, orig_sz, orig_sz, "header_mismatch")

        if new_sz >= orig_sz * 0.98:
            os.remove(tmp_path)
            return ("keep", path, orig_sz, orig_sz, "not_smaller")

        os.replace(tmp_path, path)
        return ("opt", path, orig_sz, new_sz, f"{fmt}->{target_comp.upper()} {w}x{h}->{tw}x{th}")
    except Exception as e:
        if os.path.exists(tmp_path):
            os.remove(tmp_path)
        return ("err", path, orig_sz, orig_sz, str(e))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--car-max", type=int, default=2048)
    ap.add_argument("--track-max", type=int, default=1024)
    ap.add_argument("--clean-orphans", action="store_true")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--workers", type=int, default=min(10, os.cpu_count() or 4))
    args = ap.parse_args()

    t0 = time.time()
    refs = collect_referenced_textures()

    orphans_removed = 0
    orphans_bytes = 0
    tasks = []

    for root, max_dim in (("cars/textures", args.car_max), ("tracks/textures", args.track_max)):
        if not os.path.isdir(root):
            continue
        for dp, _, fns in os.walk(root):
            for fn in sorted(fns):
                if fn.startswith("."):
                    continue
                p = os.path.join(dp, fn)
                if args.clean_orphans and fn.lower() not in refs:
                    sz = os.path.getsize(p)
                    orphans_removed += 1
                    orphans_bytes += sz
                    if not args.dry_run:
                        os.remove(p)
                    continue
                if fn.lower().endswith(".dds"):
                    tasks.append((p, max_dim, args.dry_run))

    tot_orig = 0
    tot_new = 0
    n_opt = 0
    n_keep = 0
    n_err = 0

    with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as ex:
        for status, path, osz, nsz, note in ex.map(optimize_one, tasks):
            tot_orig += osz
            tot_new += nsz
            if status == "opt":
                n_opt += 1
            elif status == "err":
                n_err += 1
                print(f"[ERR] {path}: {note}")
            else:
                n_keep += 1

    dt = time.time() - t0
    saved = (tot_orig - tot_new) + orphans_bytes
    pct = (saved / (tot_orig + orphans_bytes) * 100.0) if (tot_orig + orphans_bytes) else 0.0
    print(f"=== Optimización DDS completada en {dt:.1f}s ({'DRY-RUN' if args.dry_run else 'REAL'}) ===")
    print(f"  Procesadas: {len(tasks)} DDS | Optimizadas: {n_opt} | Sin cambios: {n_keep} | Errores: {n_err}")
    print(f"  Huérfanas eliminadas: {orphans_removed} ({orphans_bytes/1e6:.1f} MB)")
    print(f"  DDS antes:  {tot_orig/1e9:.2f} GB")
    print(f"  DDS después:{tot_new/1e9:.2f} GB")
    print(f"  Ahorro total: {saved/1e9:.2f} GB (-{pct:.1f}%)")


if __name__ == "__main__":
    main()
