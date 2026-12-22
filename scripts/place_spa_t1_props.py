#!/usr/bin/env python3
"""
Calcula el vértice (s_apex) de T1 La Source en models/tracks/spa_ardennes_basic.json
y posiciona las 3 edificaciones de La Source en scripts/lib/tracks/spa-ardennes/props.json
como offsets relativos (delta_s, d, side, yOffset) respecto a s_apex.

Responsabilidad Única (SRP):
- Detectar el índice y abscisa s_apex de máxima curvatura en T1 La Source.
- Actualizar las 3 edificaciones de La Source en props.json sin alterar el resto de props.
- Imprimir la tabla (nombre, s_antes, s_despues, d, side).
"""

from __future__ import annotations

import json
import math
import os
import sys
from typing import Any

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TRACK_JSON = os.path.join(ROOT, "models", "tracks", "spa_ardennes_basic.json")
PROPS_JSON = os.path.join(ROOT, "scripts", "lib", "tracks", "spa-ardennes", "props.json")

# Especificación relativa al vértice de T1 La Source (s = s_apex + delta_s)
T1_BUILDINGS: list[dict[str, Any]] = [
    {
        "name": "Chalet Ardenas La Source Talud",
        "model": "ardennes_chalet",
        "delta_s": -168.0,
        "d": 48.0,
        "side": -1,
        "yOffset": 1.5,
        "onEmbankment": True,
    },
    {
        "name": "Casa SPA Grand Prix La Source",
        "model": "ardennes_chalet",
        "variant": "white",
        "delta_s": -86.0,
        "d": 28.0,
        "side": -1,
        "yOffset": 0.0,
    },
    {
        "name": "Casa Fondo La Source",
        "model": "ardennes_chalet",
        "delta_s": -66.0,
        "d": 28.0,
        "side": -1,
        "yOffset": 0.0,
    },
]


def find_t1_apex(trk: dict[str, Any]) -> tuple[int, float, float]:
    """Devuelve (indice, s_apex, curvatura_deg_por_muestra) del vértice de T1 La Source."""
    pts = trk["points"]
    ds = float(trk.get("ds", 4.0))
    n = len(pts)

    s0, s1 = 780.0, 970.0
    for c in trk.get("corners") or []:
        if isinstance(c, dict) and "La Source" in str(c.get("name", "")):
            s0 = float(c.get("s0", s0))
            s1 = float(c.get("s1", s1))
            break

    i0 = max(0, int(round(s0 / ds)))
    i1 = min(n - 1, int(round(s1 / ds)))

    best_i = i0
    best_deg = -1.0
    for i in range(i0, i1 + 1):
        p0, p1, p2 = pts[(i - 1) % n], pts[i], pts[(i + 1) % n]
        a1 = math.atan2(p1[2] - p0[2], p1[0] - p0[0])
        a2 = math.atan2(p2[2] - p1[2], p2[0] - p1[0])
        da = (a2 - a1 + math.pi) % (2.0 * math.pi) - math.pi
        deg = abs(math.degrees(da))
        if deg > best_deg:
            best_deg = deg
            best_i = i

    return best_i, best_i * ds, best_deg


def place_t1_buildings(props_data: dict[str, Any], s_apex: float) -> list[tuple[str, float | None, float, float, int]]:
    """Actualiza o inserta las 3 edificaciones de La Source en paddockProps y devuelve el resumen."""
    paddock: list[dict[str, Any]] = props_data.setdefault("paddockProps", [])
    rows: list[tuple[str, float | None, float, float, int]] = []

    for spec in T1_BUILDINGS:
        name = spec["name"]
        new_s = round(s_apex + float(spec["delta_s"]), 1)
        if new_s.is_integer():
            new_s = int(new_s)

        entry: dict[str, Any] = {
            "name": name,
            "model": spec["model"],
        }
        if "variant" in spec:
            entry["variant"] = spec["variant"]
        entry["s"] = new_s
        entry["side"] = int(spec["side"])
        entry["d"] = float(spec["d"])
        if float(spec.get("yOffset", 0.0)) != 0.0:
            entry["yOffset"] = float(spec["yOffset"])
        if spec.get("onEmbankment"):
            entry["onEmbankment"] = True

        existing_idx = next((idx for idx, p in enumerate(paddock) if isinstance(p, dict) and p.get("name") == name), None)
        s_before = float(paddock[existing_idx]["s"]) if existing_idx is not None and "s" in paddock[existing_idx] else None
        if existing_idx is not None:
            paddock[existing_idx] = entry
        else:
            paddock.append(entry)

        rows.append((name, s_before, float(new_s), float(spec["d"]), int(spec["side"])))

    return rows


def main() -> int:
    """Punto de entrada CLI."""
    with open(TRACK_JSON, "r", encoding="utf-8") as f:
        trk = json.load(f)
    with open(PROPS_JSON, "r", encoding="utf-8") as f:
        props_data = json.load(f)

    idx_apex, s_apex, curv_deg = find_t1_apex(trk)
    rows = place_t1_buildings(props_data, s_apex)

    with open(PROPS_JSON, "w", encoding="utf-8") as f:
        json.dump(props_data, f, ensure_ascii=False, indent=2)
        f.write("\n")

    print(f"T1 La Source apex: i={idx_apex}, s_apex={s_apex:.1f} m (curvatura={curv_deg:.3f} deg/4m)\n")
    print(f"{'nombre':<34} {'s_antes':>8} {'s_despues':>10} {'d':>6} {'side':>5}")
    print("-" * 68)
    for name, s_before, s_after, d, side in rows:
        sb = f"{s_before:.1f}" if s_before is not None else "-"
        print(f"{name:<34} {sb:>8} {s_after:>10.1f} {d:>6.1f} {side:>5d}")

    return 0


if __name__ == "__main__":
    sys.exit(main())
