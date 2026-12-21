---
name: track-editing
description: >-
  Crear, modificar, recompilar y validar circuitos 3D en models/tracks/
  siguiendo models/tracks/TRACK_RULES.md y el validador geométrico 2D
  models/tracks/validate_track.py.
---

# Skill · Edición y Validación de Circuitos

Úsala siempre que se pida crear, editar, ajustar sectores o recompilar cualquier circuito en `models/tracks/`.

## Flujo obligatorio

1. **Lee las reglas del circuito**
   - Consulta y cumple estrictamente `models/tracks/TRACK_RULES.md` antes de tocar cualquier archivo.

2. **Edición incremental y determinista**
   - Modifica solo los archivos fuente del sector solicitado (`s0..s1`) o el bloque concreto en el spec; no reescribas arrays completos (`points`, `roadL/R`, `barL/R`, etc.) a mano.
   - No inventes elevaciones, edificios, árboles ni gradas que no estén respaldados por los datos de entrada.
   - Respeta márgenes de barrera (`barL`/`barR`), exclusión de vegetación y no solapamiento entre `paddockProps` y `embankments`.

3. **Recompila y valida antes de entregar**
   - Ejecuta `npm run test:tracks`.
   - Ejecuta el validador geométrico 2D en modo estricto:
     ```bash
     python3 models/tracks/validate_track.py models/tracks/<circuito>.json --strict
     ```
   - Si aparece cualquier error o aviso, corrígelo y vuelve a ejecutar ambos comandos hasta que pasen limpios.
   - Revisa o adjunta `models/tracks/track_check.png` para confirmar visualmente que no hay props ni vegetación invadiendo la zona roja interior al muro.
