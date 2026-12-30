#!/usr/bin/env python3
"""
scripts/car-models/mclaren_720s_gt3/glb_writer.py
Exportador glTF 2.0 binario (.glb) y primitivas geométricas paramétricas (cero dependencias).

Responsabilidad Única (SRP):
- Construir geometría 3D limpia (lofts suaves, tubos barridos, perfiles alares, cajas rotadas,
  cilindros y normales suaves por área) agrupada por nodo y material PBR.
- Empaquetar y escribir archivos .glb válidos compatibles con engine/glb-parser.js y shaders/car.js.
"""

from __future__ import annotations

import json
import math
import os
import struct
from typing import Any


def v_sub(a: tuple[float, float, float], b: tuple[float, float, float]) -> tuple[float, float, float]:
    return (a[0] - b[0], a[1] - b[1], a[2] - b[2])


def v_add(a: tuple[float, float, float], b: tuple[float, float, float]) -> tuple[float, float, float]:
    return (a[0] + b[0], a[1] + b[1], a[2] + b[2])


def v_mul(a: tuple[float, float, float], s: float) -> tuple[float, float, float]:
    return (a[0] * s, a[1] * s, a[2] * s)


def v_cross(a: tuple[float, float, float], b: tuple[float, float, float]) -> tuple[float, float, float]:
    return (
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    )


def v_norm(a: tuple[float, float, float]) -> tuple[float, float, float]:
    l = math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2])
    if l < 1e-9:
        return (0.0, 1.0, 0.0)
    return (a[0] / l, a[1] / l, a[2] / l)


def rot_xyz(
    p: tuple[float, float, float], rx: float = 0.0, ry: float = 0.0, rz: float = 0.0
) -> tuple[float, float, float]:
    x, y, z = p
    if rx:
        c, s = math.cos(rx), math.sin(rx)
        y, z = y * c - z * s, y * s + z * c
    if ry:
        c, s = math.cos(ry), math.sin(ry)
        x, z = x * c + z * s, -x * s + z * c
    if rz:
        c, s = math.cos(rz), math.sin(rz)
        x, y = x * c - y * s, x * s + y * c
    return (x, y, z)


class MeshPart:
    """Acumulador de geometría 3D para un nodo GLB + material."""

    def __init__(self, node_name: str, mat_name: str) -> None:
        self.node_name = node_name
        self.mat_name = mat_name
        self.pos: list[tuple[float, float, float]] = []
        self.uv: list[tuple[float, float]] = []
        self.idx: list[int] = []

    def add_v(self, p: tuple[float, float, float], uv: tuple[float, float] = (0.0, 0.0)) -> int:
        i = len(self.pos)
        self.pos.append(p)
        self.uv.append(uv)
        return i

    def add_tri(self, i0: int, i1: int, i2: int) -> None:
        self.idx.extend((i0, i1, i2))

    def add_quad(
        self,
        p0: tuple[float, float, float],
        p1: tuple[float, float, float],
        p2: tuple[float, float, float],
        p3: tuple[float, float, float],
    ) -> None:
        b = len(self.pos)
        self.pos.extend((p0, p1, p2, p3))
        self.uv.extend(((0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)))
        self.idx.extend((b, b + 1, b + 2, b, b + 2, b + 3))

    def add_box(
        self,
        cx: float,
        cy: float,
        cz: float,
        sx: float,
        sy: float,
        sz: float,
        rx: float = 0.0,
        ry: float = 0.0,
        rz: float = 0.0,
    ) -> None:
        hx, hy, hz = sx * 0.5, sy * 0.5, sz * 0.5
        corners = [
            (-hx, -hy, -hz),
            (hx, -hy, -hz),
            (hx, hy, -hz),
            (-hx, hy, -hz),
            (-hx, -hy, hz),
            (hx, -hy, hz),
            (hx, hy, hz),
            (-hx, hy, hz),
        ]
        pts = [v_add((cx, cy, cz), rot_xyz(c, rx, ry, rz)) for c in corners]
        faces = [
            (0, 3, 2, 1),
            (4, 5, 6, 7),
            (0, 1, 5, 4),
            (2, 3, 7, 6),
            (0, 4, 7, 3),
            (1, 2, 6, 5),
        ]
        for a, b, c, d in faces:
            self.add_quad(pts[a], pts[b], pts[c], pts[d])

    def add_extruded_poly_z(
        self,
        poly_xy: list[tuple[float, float]],
        z0: float,
        z1: float,
    ) -> None:
        """Extruye un polígono 2D convexo/en estrella en XY a lo largo de Z [z0..z1] (ideal para endplates EVO, levas)."""
        n = len(poly_xy)
        if n < 3:
            return
        cx = sum(p[0] for p in poly_xy) / n
        cy = sum(p[1] for p in poly_xy) / n
        c0 = self.add_v((cx, cy, z0), (0.5, 0.5))
        c1 = self.add_v((cx, cy, z1), (0.5, 0.5))
        r0 = [self.add_v((x, y, z0), (0.5, 0.5)) for x, y in poly_xy]
        r1 = [self.add_v((x, y, z1), (0.5, 0.5)) for x, y in poly_xy]
        for i in range(n):
            j = (i + 1) % n
            self.add_tri(c0, r0[j], r0[i])
            self.add_tri(c1, r1[i], r1[j])
            self.add_quad(
                (poly_xy[i][0], poly_xy[i][1], z0),
                (poly_xy[j][0], poly_xy[j][1], z0),
                (poly_xy[j][0], poly_xy[j][1], z1),
                (poly_xy[i][0], poly_xy[i][1], z1),
            )

    def add_extruded_poly_y(
        self,
        poly_xz: list[tuple[float, float]],
        y0: float,
        y1: float,
    ) -> None:
        """Extruye un polígono 2D en XZ a lo largo de Y [y0..y1] (ideal para splitter frontal y difusor curvo)."""
        n = len(poly_xz)
        if n < 3:
            return
        cx = sum(p[0] for p in poly_xz) / n
        cz = sum(p[1] for p in poly_xz) / n
        c0 = self.add_v((cx, y0, cz), (0.5, 0.5))
        c1 = self.add_v((cx, y1, cz), (0.5, 0.5))
        r0 = [self.add_v((x, y0, z), (0.5, 0.5)) for x, z in poly_xz]
        r1 = [self.add_v((x, y1, z), (0.5, 0.5)) for x, z in poly_xz]
        for i in range(n):
            j = (i + 1) % n
            self.add_tri(c0, r0[i], r0[j])
            self.add_tri(c1, r1[j], r1[i])
            self.add_quad(
                (poly_xz[i][0], y0, poly_xz[i][1]),
                (poly_xz[j][0], y0, poly_xz[j][1]),
                (poly_xz[j][0], y1, poly_xz[j][1]),
                (poly_xz[i][0], y1, poly_xz[i][1]),
            )

    def add_loft(
        self,
        rings: list[list[tuple[float, float, float]]],
        closed_u: bool = False,
        closed_v: bool = False,
        flip: bool = False,
    ) -> None:
        nr = len(rings)
        if nr < 2:
            return
        nv = len(rings[0])
        base = len(self.pos)
        for r_i, ring in enumerate(rings):
            v_coord = r_i / max(1, nr - 1)
            for c_i, pt in enumerate(ring):
                u_coord = c_i / max(1, nv - 1)
                self.pos.append(pt)
                self.uv.append((u_coord, v_coord))
        r_end = nr if closed_v else nr - 1
        c_end = nv if closed_u else nv - 1
        for r in range(r_end):
            rn = (r + 1) % nr
            for c in range(c_end):
                cn = (c + 1) % nv
                i0 = base + r * nv + c
                i1 = base + r * nv + cn
                i2 = base + rn * nv + cn
                i3 = base + rn * nv + c
                if flip:
                    self.idx.extend((i0, i2, i1, i0, i3, i2))
                else:
                    self.idx.extend((i0, i1, i2, i0, i2, i3))

    def add_cylinder(
        self,
        p0: tuple[float, float, float],
        p1: tuple[float, float, float],
        r0: float,
        r1: float | None = None,
        segs: int = 16,
        cap0: bool = True,
        cap1: bool = True,
    ) -> None:
        if r1 is None:
            r1 = r0
        axis = v_sub(p1, p0)
        t = v_norm(axis)
        ref = (0.0, 1.0, 0.0) if abs(t[1]) < 0.92 else (1.0, 0.0, 0.0)
        u = v_norm(v_cross(t, ref))
        v = v_cross(t, u)
        ring0, ring1 = [], []
        for k in range(segs):
            ang = (2.0 * math.pi * k) / segs
            ca, sa = math.cos(ang), math.sin(ang)
            d = v_add(v_mul(u, ca), v_mul(v, sa))
            ring0.append(v_add(p0, v_mul(d, r0)))
            ring1.append(v_add(p1, v_mul(d, r1)))
        self.add_loft([ring0, ring1], closed_u=True, closed_v=False)
        if cap0:
            c0 = self.add_v(p0, (0.5, 0.5))
            b0 = len(self.pos)
            for pt in ring0:
                self.add_v(pt, (0.5, 0.5))
            for k in range(segs):
                self.add_tri(c0, b0 + ((k + 1) % segs), b0 + k)
        if cap1:
            c1 = self.add_v(p1, (0.5, 0.5))
            b1 = len(self.pos)
            for pt in ring1:
                self.add_v(pt, (0.5, 0.5))
            for k in range(segs):
                self.add_tri(c1, b1 + k, b1 + ((k + 1) % segs))

    def add_tube(
        self,
        pts: list[tuple[float, float, float]],
        r: float,
        segs: int = 10,
        closed: bool = False,
        radii: list[float] | None = None,
    ) -> None:
        n = len(pts)
        if n < 2:
            return
        rings: list[list[tuple[float, float, float]]] = []
        prev_u: tuple[float, float, float] | None = None
        for i in range(n):
            p_prev = pts[(i - 1) % n] if closed else pts[max(0, i - 1)]
            p_next = pts[(i + 1) % n] if closed else pts[min(n - 1, i + 1)]
            t = v_norm(v_sub(p_next, p_prev))
            if prev_u is None:
                ref = (0.0, 1.0, 0.0) if abs(t[1]) < 0.92 else (1.0, 0.0, 0.0)
                u = v_norm(v_cross(t, ref))
            else:
                dot = prev_u[0] * t[0] + prev_u[1] * t[1] + prev_u[2] * t[2]
                u = v_norm(v_sub(prev_u, v_mul(t, dot)))
            prev_u = u
            v = v_cross(t, u)
            ri = radii[i] if radii else r
            ring = []
            for k in range(segs):
                ang = (2.0 * math.pi * k) / segs
                d = v_add(v_mul(u, math.cos(ang)), v_mul(v, math.sin(ang)))
                ring.append(v_add(pts[i], v_mul(d, ri)))
            rings.append(ring)
        self.add_loft(rings, closed_u=True, closed_v=closed)

    def compute_normals(self) -> list[tuple[float, float, float]]:
        nv = len(self.pos)
        acc = [[0.0, 0.0, 0.0] for _ in range(nv)]
        for i in range(0, len(self.idx), 3):
            a, b, c = self.idx[i], self.idx[i + 1], self.idx[i + 2]
            e1 = v_sub(self.pos[b], self.pos[a])
            e2 = v_sub(self.pos[c], self.pos[a])
            fn = v_cross(e1, e2)
            for k in (a, b, c):
                acc[k][0] += fn[0]
                acc[k][1] += fn[1]
                acc[k][2] += fn[2]
        return [v_norm((n[0], n[1], n[2])) for n in acc]


def write_glb(out_path: str, parts: list[MeshPart], materials: dict[str, dict[str, Any]]) -> dict[str, int]:
    """Serializa una lista de MeshPart + materiales PBR a un archivo glTF 2.0 binario (.glb)."""
    valid_parts = [p for p in parts if p.pos and p.idx]
    mat_names = list(materials.keys())
    mat_index = {name: i for i, name in enumerate(mat_names)}
    gltf_mats = []
    for name in mat_names:
        m = materials[name]
        entry: dict[str, Any] = {
            "name": name,
            "pbrMetallicRoughness": {
                "baseColorFactor": m.get("color", [0.8, 0.8, 0.8, 1.0]),
                "metallicFactor": m.get("metal", 0.2),
                "roughnessFactor": m.get("rough", 0.35),
            },
            "extras": {
                "matId": m.get("matId", 8),
                "coat": m.get("coat", 0.0),
            },
        }
        if m.get("alphaMode"):
            entry["alphaMode"] = m["alphaMode"]
        gltf_mats.append(entry)

    bin_buf = bytearray()
    buffer_views: list[dict[str, Any]] = []
    accessors: list[dict[str, Any]] = []
    meshes: list[dict[str, Any]] = []
    nodes: list[dict[str, Any]] = []
    total_verts = 0
    total_tris = 0

    def append_bytes(raw: bytes, target: int) -> int:
        while len(bin_buf) % 4 != 0:
            bin_buf.append(0)
        off = len(bin_buf)
        bin_buf.extend(raw)
        bv_idx = len(buffer_views)
        buffer_views.append({"buffer": 0, "byteOffset": off, "byteLength": len(raw), "target": target})
        return bv_idx

    for part in valid_parts:
        nv = len(part.pos)
        ni = len(part.idx)
        total_verts += nv
        total_tris += ni // 3
        nrms = part.compute_normals()

        pos_raw = bytearray()
        nrm_raw = bytearray()
        uv_raw = bytearray()
        mn = [1e9, 1e9, 1e9]
        mx = [-1e9, -1e9, -1e9]
        for i in range(nv):
            px, py, pz = part.pos[i]
            nx, ny, nz = nrms[i]
            u, v = part.uv[i]
            pos_raw.extend(struct.pack("<fff", px, py, pz))
            nrm_raw.extend(struct.pack("<fff", nx, ny, nz))
            uv_raw.extend(struct.pack("<ff", u, v))
            if px < mn[0]: mn[0] = px
            if py < mn[1]: mn[1] = py
            if pz < mn[2]: mn[2] = pz
            if px > mx[0]: mx[0] = px
            if py > mx[1]: mx[1] = py
            if pz > mx[2]: mx[2] = pz

        idx_raw = struct.pack(f"<{ni}I", *part.idx)
        bv_pos = append_bytes(bytes(pos_raw), 34962)
        bv_nrm = append_bytes(bytes(nrm_raw), 34962)
        bv_uv = append_bytes(bytes(uv_raw), 34962)
        bv_idx = append_bytes(idx_raw, 34963)

        acc_pos = len(accessors)
        accessors.append({"bufferView": bv_pos, "componentType": 5126, "count": nv, "type": "VEC3", "min": mn, "max": mx})
        acc_nrm = len(accessors)
        accessors.append({"bufferView": bv_nrm, "componentType": 5126, "count": nv, "type": "VEC3"})
        acc_uv = len(accessors)
        accessors.append({"bufferView": bv_uv, "componentType": 5126, "count": nv, "type": "VEC2"})
        acc_idx = len(accessors)
        accessors.append({"bufferView": bv_idx, "componentType": 5125, "count": ni, "type": "SCALAR"})

        mesh_i = len(meshes)
        meshes.append({
            "name": part.node_name,
            "primitives": [{
                "attributes": {"POSITION": acc_pos, "NORMAL": acc_nrm, "TEXCOORD_0": acc_uv},
                "indices": acc_idx,
                "material": mat_index[part.mat_name],
            }],
        })
        nodes.append({"name": part.node_name, "mesh": mesh_i})

    while len(bin_buf) % 4 != 0:
        bin_buf.append(0)

    gltf = {
        "asset": {"version": "2.0", "generator": "Carreras-McLaren720S-GT3-CAD"},
        "scene": 0,
        "scenes": [{"nodes": list(range(len(nodes)))}],
        "nodes": nodes,
        "meshes": meshes,
        "materials": gltf_mats,
        "buffers": [{"byteLength": len(bin_buf)}],
        "bufferViews": buffer_views,
        "accessors": accessors,
    }
    json_bytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    while len(json_bytes) % 4 != 0:
        json_bytes += b" "

    total_len = 12 + 8 + len(json_bytes) + 8 + len(bin_buf)
    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    with open(out_path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total_len))
        f.write(struct.pack("<II", len(json_bytes), 0x4E4F534A))
        f.write(json_bytes)
        f.write(struct.pack("<II", len(bin_buf), 0x004E4942))
        f.write(bin_buf)

    return {"verts": total_verts, "tris": total_tris, "bytes": total_len, "nodes": len(nodes)}
