#!/usr/bin/env python3
"""
scripts/track-pipeline/lib/osm_pit_graph.py

Responsabilidad Única (SRP):
- Construir un grafo 2D de nodos compartidos sobre los `ways` de OpenStreetMap
  etiquetados como pit lane (o auxiliares conectados a la pista principal).
- Encadenar automáticamente pit lanes divididos en múltiples tramos OSM (como
  Silverstone, Monza o Suzuka) en una única polilínea ordenada en el sentido de
  marcha del circuito, detectando los nodos exactos de entrada y salida.
"""

from __future__ import annotations

import math
from typing import Any, Callable


def _is_pit_candidate(way: dict[str, Any]) -> bool:
    """Devuelve True si el way OSM parece formar parte del pit lane activo."""
    if way.get("type") != "way" or len(way.get("nodes") or []) < 2:
        return False
    tags = way.get("tags") or {}
    hw = tags.get("highway", "")
    name = (tags.get("name") or "").lower()
    if any(bad in name for bad in ("old", "ancien", "ancienne", "endurance", "kart")):
        return False
    if tags.get("raceway") == "pit_lane" or tags.get("service") == "pit_lane":
        return True
    if "pit" in name and hw in ("raceway", "service", "unclassified", "track"):
        return True
    return False


def _chain_ways_by_shared_nodes(ways: list[dict[str, Any]]) -> list[tuple[list[int], dict[str, Any]]]:
    """Une ways que comparten nodo inicial/final en cadenas máximas continuas."""
    if not ways:
        return []
    unused = list(ways)
    chains: list[tuple[list[int], dict[str, Any]]] = []
    while unused:
        seed = unused.pop(0)
        chain = list(seed.get("nodes") or [])
        meta = seed
        extended = True
        while extended:
            extended = False
            for idx, w in enumerate(unused):
                wn = w.get("nodes") or []
                if len(wn) < 2:
                    continue
                if wn[0] == chain[-1]:
                    chain.extend(wn[1:])
                elif wn[-1] == chain[-1]:
                    chain.extend(reversed(wn[:-1]))
                elif wn[-1] == chain[0]:
                    chain = list(wn[:-1]) + chain
                elif wn[0] == chain[0]:
                    chain = list(reversed(wn[1:])) + chain
                else:
                    continue
                unused.pop(idx)
                extended = True
                break
        chains.append((chain, meta))
    return chains


def stitch_pit_lane_chain(
    elements: list[dict[str, Any]],
    nodes: dict[int, tuple[float, float]],
    pts: list[list[float]],
    ds: float,
    to_xz: Callable[[float, float], tuple[float, float]],
    project_fn: Callable[[float, float, list[list[float]], float], tuple[float, float, int]],
) -> tuple[list[int], dict[str, Any]] | None:
    """Devuelve (lista_ordenada_de_node_ids, way_representativo) del pit lane multipieza."""
    pit_ways = [e for e in elements if _is_pit_candidate(e)]
    if not pit_ways:
        return None
    chains = _chain_ways_by_shared_nodes(pit_ways)
    if not chains:
        return None

    # Elegir la cadena principal: priorizar la que rodea/está más cerca de meta (s=0),
    # evitando pit lanes secundarios/antiguos (ej. Endurance Pit en Spa tras T1).
    length = len(pts) * ds

    def chain_score(c: tuple[list[int], dict[str, Any]]) -> float:
        nids = [nid for nid in c[0] if nid in nodes]
        if len(nids) < 4:
            return -1e9
        total = 0.0
        min_start_dist = 1e9
        prev = None
        for nid in nids:
            p = to_xz(*nodes[nid])
            if prev is not None:
                total += math.hypot(p[0] - prev[0], p[1] - prev[1])
            prev = p
            s_p = project_fn(p[0], p[1], pts, ds)[0]
            d_meta = min(s_p, length - s_p)
            if d_meta < min_start_dist:
                min_start_dist = d_meta
        # Fuerte preferencia por el pit lane junto a la recta de meta (min_start_dist < 180 m)
        near_meta_bonus = 2000.0 if min_start_dist < 180.0 else max(0.0, 600.0 - min_start_dist)
        return near_meta_bonus + min(total, 1200.0)

    best_nids, best_meta = max(chains, key=chain_score)
    valid_nids = [nid for nid in best_nids if nid in nodes]
    if len(valid_nids) < 6:
        return None

    # Orientar la cadena en el sentido de avance del circuito (progreso circular positivo en s)
    s_vals = [project_fn(*to_xz(*nodes[nid]), pts, ds)[0] for nid in valid_nids]
    fwd_votes = 0
    for k in range(len(s_vals) - 1):
        delta = (s_vals[k + 1] - s_vals[k]) % length
        if delta > length * 0.5:
            delta -= length
        if delta > 0.2:
            fwd_votes += 1
        elif delta < -0.2:
            fwd_votes -= 1
    if fwd_votes < 0:
        valid_nids.reverse()

    return valid_nids, best_meta
