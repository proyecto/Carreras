#!/usr/bin/env python3
"""
scripts/car-models/mclaren_720s_gt3/render_preview.py
Renderizador software 4 vistas con Z-buffer (sin dependencias externas) para inspeccionar
visualmente el modelo 3D del McLaren 720S GT3 EVO desde todos los ángulos antes de validarlo.
"""

from __future__ import annotations

import math
import os
import struct
import zlib
from typing import Any

from glb_writer import MeshPart, v_cross, v_norm, v_sub

HUBS = [
    (1.378, 0.345, -0.855),
    (1.378, 0.345, 0.855),
    (-1.318, 0.345, -0.845),
    (-1.318, 0.345, 0.845),
]


def _write_png(path: str, w: int, h: int, rgb: bytearray) -> None:
    def chunk(tag: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    raw = bytearray()
    stride = w * 3
    for y in range(h):
        raw.append(0)
        raw.extend(rgb[y * stride : (y + 1) * stride])
    png = b"\x89PNG\r\n\x1a\n"
    png += chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0))
    png += chunk(b"IDAT", zlib.compress(bytes(raw), 6))
    png += chunk(b"IEND", b"")
    with open(path, "wb") as f:
        f.write(png)


def _render_view(
    tris: list[tuple[tuple[float, float, float], tuple[float, float, float], tuple[float, float, float], tuple[int, int, int]]],
    cam: tuple[float, float, float],
    target: tuple[float, float, float],
    fov_deg: float,
    w: int,
    h: int,
) -> bytearray:
    fwd = v_norm(v_sub(target, cam))
    right = v_norm(v_cross(fwd, (0.0, 1.0, 0.0)))
    up = v_cross(right, fwd)
    f = (h * 0.5) / math.tan(math.radians(fov_deg * 0.5))
    cx, cy = w * 0.5, h * 0.5
    light = v_norm((0.55, 0.82, 0.40))

    buf = bytearray([22, 25, 32] * (w * h))
    zbuf = [1e9] * (w * h)

    for p0, p1, p2, base_col in tris:
        n = v_norm(v_cross(v_sub(p1, p0), v_sub(p2, p0)))
        pts_s = []
        ok = True
        for p in (p0, p1, p2):
            d = v_sub(p, cam)
            vz = d[0] * fwd[0] + d[1] * fwd[1] + d[2] * fwd[2]
            if vz < 0.15:
                ok = False
                break
            vx = d[0] * right[0] + d[1] * right[1] + d[2] * right[2]
            vy = d[0] * up[0] + d[1] * up[1] + d[2] * up[2]
            pts_s.append((cx + (vx / vz) * f, cy - (vy / vz) * f, vz))
        if not ok:
            continue
        x0, y0, z0 = pts_s[0]
        x1, y1, z1 = pts_s[1]
        x2, y2, z2 = pts_s[2]
        min_x = max(0, int(min(x0, x1, x2)))
        max_x = min(w - 1, int(math.ceil(max(x0, x1, x2))))
        min_y = max(0, int(min(y0, y1, y2)))
        max_y = min(h - 1, int(math.ceil(max(y0, y1, y2))))
        if min_x > max_x or min_y > max_y:
            continue
        area = (x1 - x0) * (y2 - y0) - (y1 - y0) * (x2 - x0)
        if abs(area) < 1e-4:
            continue
        inv_a = 1.0 / area
        ndotl = abs(n[0] * light[0] + n[1] * light[1] + n[2] * light[2])
        shade = 0.28 + 0.72 * ndotl
        cr = min(255, int(base_col[0] * shade))
        cg = min(255, int(base_col[1] * shade))
        cb = min(255, int(base_col[2] * shade))
        for py in range(min_y, max_y + 1):
            row = py * w
            fy = py + 0.5
            for px in range(min_x, max_x + 1):
                fx = px + 0.5
                w0 = ((x1 - fx) * (y2 - fy) - (y1 - fy) * (x2 - fx)) * inv_a
                w1 = ((x2 - fx) * (y0 - fy) - (y2 - fy) * (x0 - fx)) * inv_a
                w2 = 1.0 - w0 - w1
                if w0 >= -1e-4 and w1 >= -1e-4 and w2 >= -1e-4:
                    zz = w0 * z0 + w1 * z1 + w2 * z2
                    idx = row + px
                    if zz < zbuf[idx]:
                        zbuf[idx] = zz
                        o = idx * 3
                        buf[o] = cr
                        buf[o + 1] = cg
                        buf[o + 2] = cb
    return buf


def render_4view_preview(parts: list[MeshPart], materials: dict[str, dict[str, Any]], out_png: str) -> None:
    """Genera un mosaico 2x2 (Frontal 3/4, Trasera 3/4, Perfil Lateral y Cockpit) en out_png."""
    tris = []
    for part in parts:
        m = materials.get(part.mat_name, {})
        c = m.get("color", [0.8, 0.8, 0.8, 1.0])
        is_glass = part.node_name.startswith("glass_")
        col = (int(c[0] * 255), int(c[1] * 255), int(c[2] * 255))
        if is_glass:
            col = (48, 72, 92)
        if part.node_name.startswith("wheel_"):
            for hi, (hx, hy, hz) in enumerate(HUBS):
                left = (hi & 1) == 0
                for i in range(0, len(part.idx), 3):
                    pts = []
                    for k in (part.idx[i], part.idx[i + 1], part.idx[i + 2]):
                        px, py, pz = part.pos[k]
                        if left:
                            px, pz = -px, -pz
                        pts.append((px + hx, py + hy, pz + hz))
                    tris.append((pts[0], pts[1], pts[2], col))
        else:
            for i in range(0, len(part.idx), 3):
                tris.append((part.pos[part.idx[i]], part.pos[part.idx[i + 1]], part.pos[part.idx[i + 2]], col))

    vw, vh = 480, 320
    views = [
        ((3.9, 1.45, 2.85), (0.15, 0.52, 0.0), 38.0),        # Frontal 3/4
        ((-3.9, 1.50, 2.75), (-0.15, 0.58, 0.0), 38.0),      # Trasera 3/4
        ((-0.22, 0.945, -0.35), (0.55, 0.79, -0.30), 62.0),  # Cockpit POV Piloto (Volante + Bosch DDU + CAS-M3)
        ((-0.38, 0.92, 0.42), (0.28, 0.62, -0.18), 58.0),    # Interior 3/4 desde copiloto (Consola + Baquet + Volante)
    ]
    panels = [_render_view(tris, cam, tgt, fov, vw, vh) for cam, tgt, fov in views]
    W, H = vw * 2, vh * 2
    mosaic = bytearray(W * H * 3)
    for pi, pan in enumerate(panels):
        ox = (pi % 2) * vw
        oy = (pi // 2) * vh
        for y in range(vh):
            src_off = y * vw * 3
            dst_off = ((oy + y) * W + ox) * 3
            mosaic[dst_off : dst_off + vw * 3] = pan[src_off : src_off + vw * 3]
    os.makedirs(os.path.dirname(os.path.abspath(out_png)), exist_ok=True)
    _write_png(out_png, W, H, mosaic)
