#!/usr/bin/env python3
"""
scripts/car-models/mclaren_720s_gt3/build_mclaren_720s_gt3.py
Orquestador de compilación del modelo 3D glTF 2.0 (.glb) del McLaren 720S GT3 EVO
y renderizador de diagnóstico 4 vistas.

Responsabilidad Única (SRP):
- Definir la paleta de materiales PBR y matId compatibles con shaders/car.js.
- Ensamblar body_sculptor + aero_and_details + interior_builder en models/cars/models/mclaren_720s_gt3.glb.
"""

from __future__ import annotations

import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(HERE)))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

from aero_and_details import build_aero_and_wheel_parts
from body_sculptor import build_body_parts
from glb_writer import MeshPart, write_glb
from interior_builder import build_interior_parts
from render_preview import render_4view_preview

STEER_PIVOT = (0.185, 0.720, -0.35)
OUT_GLB = os.path.join(ROOT, "models", "cars", "models", "mclaren_720s_gt3.glb")
OUT_PREVIEW = os.path.join(HERE, "preview_4view.png")

MATERIALS = {
    "mclaren_papaya_paint": {"color": [0.95, 0.36, 0.02, 1.0], "metal": 0.32, "rough": 0.11, "matId": 8, "coat": 0.96},
    "mclaren_carbon_twill": {"color": [0.036, 0.038, 0.044, 1.0], "metal": 0.16, "rough": 0.24, "matId": 9, "coat": 0.78},
    "mclaren_matte_trim": {"color": [0.042, 0.044, 0.048, 1.0], "metal": 0.06, "rough": 0.72, "matId": 3, "coat": 0.0},
    "fia_rollcage_steel": {"color": [0.16, 0.17, 0.19, 1.0], "metal": 0.68, "rough": 0.34, "matId": 5, "coat": 0.15},
    "mclaren_led_front": {"color": [0.96, 0.98, 1.0, 1.0], "metal": 0.0, "rough": 0.10, "matId": 47, "coat": 0.85},
    "mclaren_led_rear": {"color": [0.88, 0.03, 0.02, 1.0], "metal": 0.0, "rough": 0.14, "matId": 48, "coat": 0.85},
    "mclaren_titanium": {"color": [0.64, 0.58, 0.48, 1.0], "metal": 0.92, "rough": 0.18, "matId": 5, "coat": 0.20},
    "mclaren_harness_red": {"color": [0.84, 0.10, 0.08, 1.0], "metal": 0.05, "rough": 0.55, "matId": 14, "coat": 0.0},
    "mclaren_mirror_glass": {"color": [0.86, 0.89, 0.92, 1.0], "metal": 0.98, "rough": 0.03, "matId": 10, "coat": 0.0},
    "mclaren_polycarbonate": {"color": [0.06, 0.08, 0.10, 0.42], "metal": 0.08, "rough": 0.06, "matId": 0, "coat": 0.95, "alphaMode": "BLEND"},
    "mclaren_headlight_lens": {"color": [0.92, 0.95, 1.0, 0.28], "metal": 0.05, "rough": 0.04, "matId": 18, "coat": 0.98, "alphaMode": "BLEND"},
    "pirelli_slick_tyre": {"color": [0.055, 0.056, 0.060, 1.0], "metal": 0.02, "rough": 0.78, "matId": 4, "coat": 0.0},
    "forged_centerlock_rim": {"color": [0.30, 0.32, 0.36, 1.0], "metal": 0.88, "rough": 0.22, "matId": 2, "coat": 0.45},
    "brake_disc_390mm": {"color": [0.30, 0.31, 0.33, 1.0], "metal": 0.86, "rough": 0.26, "matId": 0, "coat": 0.0},
    "ap_racing_caliper": {"color": [0.96, 0.52, 0.04, 1.0], "metal": 0.42, "rough": 0.18, "matId": 1, "coat": 0.88},
    "mclaren_blue_accent": {"color": [0.06, 0.48, 0.92, 1.0], "metal": 0.18, "rough": 0.28, "matId": 14, "coat": 0.45},
    "mclaren_green_accent": {"color": [0.06, 0.78, 0.34, 1.0], "metal": 0.12, "rough": 0.32, "matId": 14, "coat": 0.35},
}


def main() -> int:
    """Genera el archivo GLB 2.0 del McLaren 720S GT3 EVO y su mosaico 4 vistas."""
    paint = MeshPart("body_paint", "mclaren_papaya_paint")
    carbon = MeshPart("body_carbon", "mclaren_carbon_twill")
    trim = MeshPart("body_trim", "mclaren_matte_trim")
    headlight = MeshPart("body_headlights", "mclaren_led_front")
    taillight = MeshPart("body_taillights", "mclaren_led_rear")
    titanium = MeshPart("body_titanium", "mclaren_titanium")
    harness = MeshPart("body_accents", "mclaren_harness_red")
    mirror = MeshPart("body_mirrors", "mclaren_mirror_glass")
    glass = MeshPart("glass_canopy", "mclaren_polycarbonate")
    lens = MeshPart("glass_headlights", "mclaren_headlight_lens")

    w_tyre = MeshPart("wheel_tyre", "pirelli_slick_tyre")
    w_rim = MeshPart("wheel_rim", "forged_centerlock_rim")
    w_disc = MeshPart("wheel_disc", "brake_disc_390mm")
    w_caliper = MeshPart("wheel_caliper", "ap_racing_caliper")

    build_body_parts(paint, carbon, trim, glass)
    build_aero_and_wheel_parts(
        carbon, trim, headlight, taillight, titanium, harness, mirror, lens,
        w_tyre, w_rim, w_disc, w_caliper,
    )
    parts = [
        paint, carbon, trim, headlight, taillight, titanium, harness, mirror,
        glass, lens, w_tyre, w_rim, w_disc, w_caliper,
    ] + build_interior_parts(STEER_PIVOT)

    stats = write_glb(OUT_GLB, parts, MATERIALS)
    print(
        f"[McLaren 720S GT3] Generado {OUT_GLB} "
        f"({stats['bytes'] / 1024:.1f} KB · {stats['nodes']} nodos · {stats['verts']} vértices · {stats['tris']} triángulos)"
    )
    if "--preview" in sys.argv:
        render_4view_preview(parts, MATERIALS, OUT_PREVIEW)
        print(f"[McLaren 720S GT3] Vista previa 4 ángulos: {OUT_PREVIEW}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
