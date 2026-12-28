#!/usr/bin/env python3
"""
scripts/build_pit_crew_3d_meshes.py
Convierte los 4 modelos fotográficos 2D de models/crowd/pit_crew_atlas.jpg en mallas
3D volumétricas cerradas (relieve anatómico esculpido + normales 3D suaves + UVs exactas).

Responsabilidad Única (SRP):
- Aplicar el mismo chroma-key y empaquetado UV que engine/procedural-track/crowd-atlas.js.
- Calcular la transformada de distancia 2D (EDT) por silueta para inflar cada figura en 3D
  (casco, torso, brazos, piernas y herramientas) con frente y espalda cosidos sin huecos.
- Exportar models/crowd/pit_crew_3d.json listo para renderizar en 1 draw call WebGPU.
"""

from __future__ import annotations

import json
import math
import os
import struct
import subprocess
import tempfile
from typing import Any

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ATLAS_PATH = os.path.join(ROOT, "models", "crowd", "pit_crew_atlas.jpg")
OUT_PATH = os.path.join(ROOT, "models", "crowd", "pit_crew_3d.json")

COLS = 4
CELL_W = 256
CELL_H = 512
OUT_W = CELL_W * COLS
OUT_H = CELL_H
GW = 20
GH = 40
HEIGHT_M = 1.80

# Color de respaldo para la zona trasera de la cabeza (casco/pelo, evita ver la cara por detrás)
BACK_HEAD_TINT = [
    [0.14, 0.14, 0.16],  # Slot 0: mecánico burdeos (casco negro)
    [0.24, 0.20, 0.17],  # Slot 1: ingeniero azul (pelo castaño)
    [0.12, 0.12, 0.14],  # Slot 2: mecánico plata (casco integral negro)
    [0.16, 0.18, 0.22],  # Slot 3: comisario FIA (gorra oscura)
]


def load_rgb_image(jpg_path: str) -> tuple[int, int, bytes]:
    """Decodifica una imagen JPEG a RGB24 usando macOS sips -> BMP (cero dependencias)."""
    with tempfile.NamedTemporaryFile(suffix=".bmp", delete=False) as tf:
        bmp_path = tf.name
    try:
        subprocess.run(
            ["sips", "-s", "format", "bmp", jpg_path, "--out", bmp_path],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        with open(bmp_path, "rb") as f:
            data = f.read()
    finally:
        if os.path.exists(bmp_path):
            os.remove(bmp_path)

    pixel_offset = struct.unpack_from("<I", data, 10)[0]
    w, h = struct.unpack_from("<ii", data, 18)
    bpp = struct.unpack_from("<H", data, 28)[0]
    top_down = h < 0
    h = abs(h)
    bytes_per_px = bpp // 8
    row_stride = ((w * bytes_per_px + 3) // 4) * 4
    rgb = bytearray(w * h * 3)
    for y in range(h):
        src_y = y if top_down else (h - 1 - y)
        row_off = pixel_offset + src_y * row_stride
        dst_off = y * w * 3
        for x in range(w):
            p = row_off + x * bytes_per_px
            rgb[dst_off + x * 3] = data[p + 2]
            rgb[dst_off + x * 3 + 1] = data[p + 1]
            rgb[dst_off + x * 3 + 2] = data[p]
    return w, h, bytes(rgb)


def chroma_alpha(r: int, g: int, b: int) -> int:
    """Replica el chroma-key verde exacto de engine/procedural-track/crowd-atlas.js."""
    rb = r if r > b else b
    gx = g - rb
    if gx > 42 and g > 105:
        return 0
    if gx > 12 and g > 85:
        return max(0, min(255, round(255 * (1.0 - (gx - 12) / 30.0))))
    return 255


def compute_edt_grid(mask: list[list[bool]]) -> list[list[float]]:
    """Calcula la distancia euclidiana en celdas de rejilla hasta el borde transparente."""
    gh = len(mask)
    gw = len(mask[0])
    bg = [(x, y) for y in range(gh) for x in range(gw) if not mask[y][x]]
    # Añadir borde exterior virtual
    for x in range(-1, gw + 1):
        bg.append((x, -1))
        bg.append((x, gh))
    for y in range(gh):
        bg.append((-1, y))
        bg.append((gw, y))

    dist = [[0.0] * gw for _ in range(gh)]
    for y in range(gh):
        for x in range(gw):
            if not mask[y][x]:
                continue
            best = 1e9
            for bx, by in bg:
                d2 = (x - bx) * (x - bx) + (y - by) * (y - by)
                if d2 < best:
                    best = d2
            dist[y][x] = math.sqrt(best)
    return dist


def build_slot_mesh(
    w: int, h: int, rgb: bytes, slot: int
) -> dict[str, Any]:
    """Esculpe una malla 3D volumétrica cerrada para un slot del atlas."""
    col_w = w // COLS
    x0 = slot * col_w

    # 1. Bounding box exacto idéntico a crowd-atlas.js
    min_x, max_x, min_y, max_y = col_w, 0, h, 0
    for y in range(h):
        row_off = y * w * 3
        for x in range(col_w):
            p = row_off + (x0 + x) * 3
            if chroma_alpha(rgb[p], rgb[p + 1], rgb[p + 2]) > 32:
                if x < min_x:
                    min_x = x
                if x > max_x:
                    max_x = x
                if y < min_y:
                    min_y = y
                if y > max_y:
                    max_y = y

    fw = max_x - min_x + 1
    fh = max_y - min_y + 1
    sc = min((CELL_W - 10) / fw, (CELL_H - 10) / fh)
    nw = max(1, round(fw * sc))
    nh = max(1, round(fh * sc))
    dx_cell = slot * CELL_W + (CELL_W - nw) // 2
    dy_cell = CELL_H - nh - 2

    phys_w = HEIGHT_M * (fw / fh)
    step_x = phys_w / GW
    step_y = HEIGHT_M / GH

    # 2. Muestreo de silueta sobre rejilla (GW+1) x (GH+1)
    mask = [[False] * (GW + 1) for _ in range(GH + 1)]
    for gy in range(GH + 1):
        sy = min(h - 1, max(0, int(min_y + (gy / GH) * (fh - 1))))
        row_off = sy * w * 3
        for gx in range(GW + 1):
            sx = min(col_w - 1, max(0, int(min_x + (gx / GW) * (fw - 1))))
            p = row_off + (x0 + sx) * 3
            mask[gy][gx] = chroma_alpha(rgb[p], rgb[p + 1], rgb[p + 2]) > 96

    # 3. Transformada de distancia 2D + perfil anatómico de grosor 3D
    dist = compute_edt_grid(mask)
    z_grid = [[0.0] * (GW + 1) for _ in range(GH + 1)]
    for gy in range(GH + 1):
        row_max = max(dist[gy]) if any(mask[gy]) else 1.0
        row_max = max(row_max, 1.0)
        y_frac = 1.0 - gy / GH  # 0 = pies, 1 = coronilla
        # Grosor anatómico realista: cabeza/casco más redondeado, torso lleno, piernas cilíndricas
        if y_frac > 0.80:
            depth_scale = 0.88
        elif y_frac > 0.48:
            depth_scale = 0.78
        else:
            depth_scale = 0.72
        for gx in range(GW + 1):
            d_px = dist[gy][gx]
            if d_px <= 0.0:
                continue
            d_norm = min(1.0, d_px / row_max)
            # Perfil elíptico suave (redondeado en bordes, sin bordes planos)
            profile = math.sqrt(max(0.0, 1.0 - (1.0 - d_norm) ** 2))
            z_val = min(0.155, row_max * step_x * depth_scale) * profile
            z_grid[gy][gx] = z_val

    # Suavizado ligero (1 pasada) de z_grid en interior para evitar escalones
    z_smooth = [row[:] for row in z_grid]
    for gy in range(1, GH):
        for gx in range(1, GW):
            if mask[gy][gx] and z_grid[gy][gx] > 0.0:
                z_smooth[gy][gx] = (
                    z_grid[gy][gx] * 0.5
                    + (
                        z_grid[gy - 1][gx]
                        + z_grid[gy + 1][gx]
                        + z_grid[gy][gx - 1]
                        + z_grid[gy][gx + 1]
                    )
                    * 0.125
                )
    z_grid = z_smooth

    # 4. Construir celdas activas (cuadrantes donde al menos 3 de 4 vértices están dentro)
    active_quads: list[tuple[int, int]] = []
    used_nodes: set[tuple[int, int]] = set()
    for gy in range(GH):
        for gx in range(GW):
            c = (
                int(mask[gy][gx])
                + int(mask[gy][gx + 1])
                + int(mask[gy + 1][gx])
                + int(mask[gy + 1][gx + 1])
            )
            if c >= 3:
                active_quads.append((gx, gy))
                used_nodes.add((gx, gy))
                used_nodes.add((gx + 1, gy))
                used_nodes.add((gx, gy + 1))
                used_nodes.add((gx + 1, gy + 1))

    # Detectar nodos de contorno (donde falta algún quad vecino) para coser frente y espalda en z=0
    quad_set = set(active_quads)
    boundary_nodes: set[tuple[int, int]] = set()
    for gx, gy in used_nodes:
        z_local = z_grid[gy][gx]
        neighbors = (
            (gx - 1, gy - 1) in quad_set,
            (gx, gy - 1) in quad_set,
            (gx - 1, gy) in quad_set,
            (gx, gy) in quad_set,
        )
        if not all(neighbors) or z_local < 0.008:
            boundary_nodes.add((gx, gy))
            z_grid[gy][gx] = 0.0

    # 5. Emitir vértices (frente + espalda compartiendo los nodos de contorno z=0)
    pos: list[float] = []
    nrm: list[float] = []
    uv: list[float] = []
    col: list[float] = []
    front_idx: dict[tuple[int, int], int] = {}
    back_idx: dict[tuple[int, int], int] = {}

    def node_xy_uv(gx: int, gy: int) -> tuple[float, float, float, float]:
        fx = gx / GW
        fy = gy / GH
        lx = (fx - 0.5) * phys_w
        ly = (1.0 - fy) * HEIGHT_M
        u = (dx_cell + fx * nw) / OUT_W
        v = (dy_cell + fy * nh) / OUT_H
        return lx, ly, u, v

    def node_grad(gx: int, gy: int) -> tuple[float, float]:
        xl = z_grid[gy][max(0, gx - 1)]
        xr = z_grid[gy][min(GW, gx + 1)]
        yt = z_grid[max(0, gy - 1)][gx]
        yb = z_grid[min(GH, gy + 1)][gx]
        dzdx = (xr - xl) / (2.0 * step_x)
        dzdy = (yt - yb) / (2.0 * step_y)
        return dzdx, dzdy

    def add_v(lx: float, ly: float, lz: float, nx: float, ny: float, nz: float, u: float, v: float, c: list[float]) -> int:
        idx = len(pos) // 3
        l_n = math.sqrt(nx * nx + ny * ny + nz * nz) or 1.0
        pos.extend([round(lx, 3), round(ly, 3), round(lz, 3)])
        nrm.extend([round(nx / l_n, 2), round(ny / l_n, 2), round(nz / l_n, 2)])
        uv.extend([round(u, 4), round(v, 4)])
        col.extend([round(c[0], 2), round(c[1], 2), round(c[2], 2)])
        return idx

    head_tint = BACK_HEAD_TINT[slot]
    for gx, gy in sorted(used_nodes):
        lx, ly, u, v = node_xy_uv(gx, gy)
        dzdx, dzdy = node_grad(gx, gy)
        lz = z_grid[gy][gx]
        if (gx, gy) in boundary_nodes:
            # Borde cosido: normal orientada hacia el contorno lateral
            vi = add_v(lx, ly, 0.0, -dzdx, -dzdy, 0.15, u, v, [0.92, 0.92, 0.92])
            front_idx[(gx, gy)] = vi
            back_idx[(gx, gy)] = vi
        else:
            front_idx[(gx, gy)] = add_v(lx, ly, lz, -dzdx, -dzdy, 1.0, u, v, [1.0, 1.0, 1.0])
            # Espalda: oscurecimiento sutil y casco/pelo sólido en la zona trasera de la cabeza
            y_frac = ly / HEIGHT_M
            if y_frac > 0.81 and abs(lx) < 0.13:
                bc = head_tint
            else:
                bc = [0.84, 0.84, 0.86]
            back_idx[(gx, gy)] = add_v(lx, ly, -lz, -dzdx, -dzdy, -1.0, u, v, bc)

    # 6. Emitir triángulos frente (+Z) y espalda (-Z) con winding consistente
    indices: list[int] = []
    for gx, gy in active_quads:
        a = front_idx[(gx, gy)]
        b = front_idx[(gx + 1, gy)]
        c = front_idx[(gx + 1, gy + 1)]
        d = front_idx[(gx, gy + 1)]
        indices.extend([a, d, c, a, c, b])

        ba = back_idx[(gx, gy)]
        bb = back_idx[(gx + 1, gy)]
        bc_i = back_idx[(gx + 1, gy + 1)]
        bd = back_idx[(gx, gy + 1)]
        indices.extend([ba, bc_i, bd, ba, bb, bc_i])

    return {
        "slot": slot,
        "heightM": HEIGHT_M,
        "widthM": round(phys_w, 3),
        "nVerts": len(pos) // 3,
        "nTris": len(indices) // 3,
        "pos": pos,
        "nrm": nrm,
        "uv": uv,
        "col": col,
        "idx": indices,
    }


def main() -> int:
    """Genera models/crowd/pit_crew_3d.json a partir del atlas fotográfico 2D."""
    w, h, rgb = load_rgb_image(ATLAS_PATH)
    slots = [build_slot_mesh(w, h, rgb, s) for s in range(COLS)]
    payload = {
        "schemaVersion": 1,
        "sourceAtlas": "models/crowd/pit_crew_atlas.jpg",
        "cols": COLS,
        "cellW": CELL_W,
        "cellH": CELL_H,
        "slots": slots,
    }
    with open(OUT_PATH, "w", encoding="utf-8") as f:
        json.dump(payload, f, separators=(",", ":"))
    kb = os.path.getsize(OUT_PATH) / 1024.0
    summary = ", ".join(f"slot{s['slot']}={s['nTris']}t" for s in slots)
    print(f"[PitCrew3D] Generado {OUT_PATH} ({kb:.1f} KB · {summary})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
