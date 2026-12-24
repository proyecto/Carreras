# AGENTS.md · Carreras WebGPU

Simulador de carreras WebGPU en JavaScript moderno, **cero dependencias de runtime**, paso físico fijo a 120 Hz y bucle **zero-allocation** por frame.

Para detalles profundos de arquitectura, pipeline WebGPU y patrones existentes, consulta `ARCHITECTURE.md`.

## Reglas obligatorias

1. **Límite de 500 líneas por archivo**: Ningún archivo de código debe superar las 500 líneas. Si un archivo pasa de 500 líneas, está haciendo más cosas de las que debería y debe dividirse en módulos con responsabilidades claras.
2. **SOLID y código limpio**:
   - Mantén responsabilidades únicas (SRP) y bajo acoplamiento.
   - Evita código duplicado y elimina código muerto o inalcanzable.
   - Aprovecha los patrones de diseño ya establecidos en `engine/patterns.js` cuando aporten claridad; evita abstracciones innecesarias.
3. **Zero-Allocation en hot paths**: No crees objetos, arrays ni closures temporales por frame en los bucles de física (`game/physics/physics.js`) ni de renderizado (`engine/renderer/renderer.js`). Reutiliza búferes tipados (`Float32Array`, `Int32Array`).
4. **Cero dependencias de runtime**: Todo el motor, física, audio y UI corre sobre APIs web nativas.
5. **Documentación de archivos y funciones (JSDoc)**:
   - Todo archivo `.js`/`.mjs` debe empezar con un bloque `/** ... */` indicando su objetivo principal y su Responsabilidad Única (SRP) en viñetas (ver `game/driver-factory.js` como referencia).
   - Cada función debe llevar un bloque JSDoc con una descripción breve, sus parámetros de entrada (`@param`) y su valor de salida (`@returns`).
6. **Diseño y modificación de circuitos**:
   - Al crear, editar o recompilar cualquier circuito en `models/tracks/`, lee y cumple estrictamente `models/tracks/TRACK_RULES.md`.
   - No inventes geometría ni decoración que contradiga los datos/referencias del circuito.
   - No des por válida una modificación de circuito sin ejecutar `npm run test:tracks` y el validador geométrico 2D (`models/tracks/validate_track.py`).
7. **Invalidación de caché en cliente**: Al modificar scripts o circuitos cargados por `engine/bootstrap-loader.js`, incrementa `window.CACHE_VERSION` en `index.html`.

## Comandos útiles

- `npm run dev` — servidor de desarrollo Vite.
- `npm run build` — build de producción.
- `npm run typecheck` — comprobación de tipos (`tsc --noEmit`).
- `npm test` — ejecuta toda la suite (`node tests/run_all.js`).
- `npm run test:cars` / `npm run test:tracks` / `npm run test:physics` — suites específicas.
- `npm run clean:track -- <trackId|tracks/slug>` — elimina un circuito generado, su entrada en `models/tracks/manifest.json` y sus referencias asociadas (admite `--dry-run`).
- `python3 models/tracks/validate_track.py models/tracks/<circuito>.json` — validación geométrica de muros, arcenes, props y taludes + mapa 2D cenital.

## Skills del proyecto

- `code-cleanup` (`.agents/skills/code-cleanup/SKILL.md`): Úsala cuando se pida revisar/limpiar código, auditar archivos de más de 500 líneas, aplicar SOLID/patrones de diseño o eliminar código duplicado/inalcanzable.
- `track-editing` (`.agents/skills/track-editing/SKILL.md`): Úsala siempre que se pida crear, modificar, ajustar sectores, recompilar o validar circuitos 3D en `models/tracks/` siguiendo `models/tracks/TRACK_RULES.md` y `models/tracks/validate_track.py`.
