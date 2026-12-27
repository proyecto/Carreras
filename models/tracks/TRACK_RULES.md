# Reglas de Generación de Circuitos (Inmutables)

1. **Fuente única de verdad:**
   - Prohibido inventar elevaciones, casas, árboles o gradas que no vengan de los datos de entrada (OSM/DEM/spec del circuito).
   - Prohibido reescribir arrays completos (`points`, `roadL/R`, `barL/R`, etc.) a mano en el chat. Todo cambio se hace en un script generador o en un bloque concreto de `spec` y se regenera el JSON final.

2. **Invariantes por muestra `i` (distancia `s = i * ds`):**
   - `barL[i] >= roadL[i] + offL[i] + gravL[i] + 0.5`
   - `barR[i] >= roadR[i] + offR[i] + gravR[i] + 0.5`
   - Si `foliageDensityL[i] > 0`, en el motor ningún tronco ni copa puede colocarse a una distancia menor que `barL[i] + crownRadius + 2.0`. Igual para el lado derecho con `barR[i]`.
   - Prohibido dejar `barrierStyleL/R == "none"` salvo donde el pit lane o una vía de servicio lo exija explícitamente.

3. **Edificios (`paddockProps`, `osmBuildings`) y taludes (`embankments`):**
   - Todo prop en `paddockProps` debe cumplir: `d > bar(side)[i] + halfDepth + 2.0`.
   - Ningún `embankment` puede solaparse en `(s, side, d)` con un `paddockProp` ni con un edificio/búnker en `osmBuildings`, salvo que el prop declare explícitamente `"onEmbankment": true` y herede la altura exacta del talud.
   - Ningún `embankment` puede invadir una carretera (calzada principal, pit lane o accesos de boxes) ni una escapatoria o puzolana de grava (`barL/R`, `gravL/R`, `escapeIslands`).
   - Prohibido eliminar o mover un `paddockProp` existente al editar otro sector `s`.

4. **Gradas (`stand` / `stands`):**
   - Siempre con dimensiones explícitas en metros (`s0`, `s1`, `d0`, `d1`, `rows`, `rowDepth`, `rowRise`, `baseY`), usando la misma convención que `atlantic_superspeedway.json`.
   - **Prohibido enterrar gradas en taludes**: ningún `embankment` puede solaparse en `(s, side, d)` (incluida su rampa) con una grada.

5. **Soporte físico 3D y terreno DEM (`terrainGrid`):**
   - El terreno horneado (`terrainGrid`) nunca puede sobresalir por encima de la calzada principal, las escapatorias ni los corredores de boxes (`validate_track_invariants.py`).
   - Ningún coche ni objeto sólido puede hundirse por debajo de una calzada en el suelo (pista principal, escapatorias interiores, recta de boxes ni corredores 3D de entrada/salida de boxes), validado automáticamente en `tests/test_track_surface_clearance.js`.

6. **Validación obligatoria antes de entregar:**
   - Ejecutar siempre `python validate_track.py <circuito>.json` y `npm run test:tracks`.
   - No se da por buena ninguna iteración si el validador reporta errores o si en `track_check.png` algún prop/árbol invade la zona roja interior al muro.