---
name: track-creation
description: >-
  Pipeline determinista en 3 fases para crear circuitos procedurales nuevos o
  rehacer sectores completos en scripts/lib/tracks/<id>/ y models/tracks/ sin
  inventar coordenadas ni romper barreras, escapatorias o props. Úsalo al
  empezar un circuito desde cero o al rehacer un sector completo.
---

# Skill · Creación de Circuitos (`track-creation`)

Pipeline determinista en 3 fases para crear circuitos procedurales nuevos o rehacer sectores completos cumpliendo estrictamente `models/tracks/TRACK_RULES.md`.

## Reglas obligatorias

1. **Fuente única de verdad (sin editar JSON compilados a mano):**
   - Toda definición vive en `scripts/lib/tracks/<id>/` dividida en tres archivos:
     - `geometry.json` (`meta`, `controls`, `elevKnots`, `sectors`, `corners`, `brakingZones`)
     - `surfaces.json` (`baseMarginM`, `roadWidthZones`, `runoffZonesL/R`, `foliage`, `bankZones`, `kerbZones`)
     - `props.json` (`pit`, `stand`, `stands`, `paddockProps`, `embankments`, `escapeIslands`, `catchFences`, `bridges`, `billboards`, `marshalPosts`, `poses`)
   - El JSON final `models/tracks/<id>.json` se genera siempre con `node scripts/build_procedural_track.mjs scripts/lib/tracks/<id>` (o `npm run build:track:<id>`).
   - Consulta y cumple `models/tracks/TRACK_RULES.md` antes de cualquier cambio.
2. **Coordenadas deterministas (nunca a ojo ni por prompt):**
   - Calcula posiciones `(s, d)` con scripts Python deterministas (proyección sobre `points` desde referencias GPS/OSM o como offset `s_apex + delta_s` respecto al vértice de curvatura máxima).
   - Distingue siempre entre longitud longitudinal (`s0..s1`) y profundidad radial de escapatoria (`barL/R - roadL/R`).
3. **Separación 1D vs 2D en escapatorias:**
   - Usa `runoffZonesL/R` con rampas suaves (`ramp` suficiente para evitar saltos bruscos de `barL/R > 18 m` por muestra) para escapatorias continuas y abanicos en horquillas.
   - Usa `escapeIslands` (con `escapeWaypoints` en coordenadas de mundo y `style: "asphalt_bypass"`, `barrier: "none"`) para escapatorias con isleta y vía de reincorporación independiente (ej. chicanes).
4. **Respaldo y aislamiento por sector:**
   - Antes de rehacer un sector existente, respalda el estado previo en `models/tracks/<id>/backup_<paso>.json` (o verifica estado limpio en `git`).
   - No modifiques datos fuera del rango `[s0, s1]` solicitado ni elimines `paddockProps`, `stand`/`stands` o boxes existentes sin instrucción explícita.
5. **Validación obligatoria antes de entregar:**
   - Recompila, actualiza `window.CACHE_VERSION` en `index.html`, ejecuta `npm run test:tracks` y `python3 models/tracks/validate_track.py models/tracks/<id>.json --strict --out models/tracks/<id>/track_check.png`, y revisa visualmente el PNG.

---

## Fase 1 — Trazado base y elevación

1. Crea las carpetas `scripts/lib/tracks/<id>/` (fuentes JSON) y `models/tracks/<id>/` (referencias GPS, backups y mapas `track_check*.png`).
2. Define `geometry.json` desde datos fuente (OSM/GPX/DEM): `controls` del spline cerrado, `ds: 4`, `hw`, `elevKnots` y `corners`.
3. Crea un baseline limpio en `surfaces.json` y `props.json` con `barL/R` suaves (`baseMarginM >= 4.2`), `foliage` a `0` (`baseL: 0, baseR: 0`) y sin `paddockProps` ni `embankments`.
4. Si el circuito es nuevo, regístralo en `models/tracks/manifest.json`.
5. Compila y valida con `validate_track.py --strict`: verifica cierre del bucle, ausencia de auto-intersecciones, pendientes `<= 25%` y cero saltos bruscos en `barL/R`.

---

## Fase 2 — Superficies, escapatorias y barreras (sector a sector)

1. Divide el circuito en sectores naturales (recta de meta + T1, sector enlazado, etc.) y trabaja uno cada vez.
2. **Checklist obligatorio del sector (`surfaces.json`, `geometry.json` y `props.json`):**
   - **Asfalto y líneas laterales**: verifica anchos en `roadWidthZones` (`s0`, `s1`, `ramp`, `extra`) y documenta el estilo/textura de asfalto y líneas blancas laterales de referencia *(nota: `asphaltTexture`/`edgeLines` por tramo aún no existen en `compile-track.mjs`; hoy el motor aplica el asfalto y líneas blancas base)*.
   - **Pianos (`kerbZones`)**: define rangos y lados usando `kerbZones` (escalonado 3D en ambos lados), `tealKerbZonesR` (turquesa FIA en `R`), `sausageKerbZonesL/R` (disuasorio 3D) y `meta.kerbColors` en `geometry.json`. Deja sin rango (`0` / `none`) las rectas donde no aplica piano *(nota: `kerbZonesL/R` separados, `kerbHeight` y `kerbTexture` por tramo aún no existen en el compilador)*.
   - **Escapatorias y búnkers de arena (`runoffZonesL/R`)**: configura `s0`, `s1`, `ramp`, `extra`, `style` (`grass`, `asphalt`, `asphalt_striped`, `asphalt_bypass`, `gravel`), `offSurface` y `gravelOffset` (para grava). En `surfaces.json` también existen `mainStraightZone` y `astroturfZonesR`. Cumple siempre los invariantes: `barL/R >= roadL/R + 0.5` y, cuando hay grava, `roadL/R <= gravL/R <= barL/R - 0.5` *(nota: `style: "grass"` solo se procesa hoy en `runoffZonesL`, no en `runoffZonesR`; tampoco existe campo `texture`/`gravelTexture` por zona)*.
   - **Muros, barreras y vallas (`barrier` y `catchFences`)**: asigna `barrier` en `runoffZonesL/R` y `astroturfZonesR` (`painted_wall`, `armco`, `tecpro`; `none` solo en pit lane o `asphalt_bypass`, compilado a `barrierStyleL/R`), y añade `catchFences` en `props.json` (`name`, `model: "fia_catch_fence"`, `s0`, `s1`, `side`) en todos los tramos con valla metálica superior.
   - **Peraltes e isletas**: configura `bankZones` en `surfaces.json` y, si aplica, `escapeIslands` en `props.json`.
3. Compila, ejecuta `validate_track.py --strict` y revisa el PNG antes de pasar al siguiente sector.

---

## Fase 3 — Entorno, taludes, gradas y landmarks

1. **Checklist obligatorio de entorno por sector (`props.json` y `surfaces.json`):**
   - **Boxes (`props.json` → `pit` y `pitBuildingModel`)**: define el rango longitudinal (`entryS`, `commitS`, `laneS0`, `laneS1`, `wallEndS`, `exitS`, `bldS0`, `bldS1`), lado (`side`), distancias (`wallD`, `outerD`, `bldD0`, `bldD1`) y el modelo en `pitBuildingModel` (ID del catálogo `PIT_BUILDING_MODELS`, preparado para múltiples modelos) *(nota: `variant` y `texture` por circuito en `pit` aún no existen en el compilador)*.
   - **Gradas (`props.json` → `standModel`, `stand`, `stands`, `crowdModels`, `standingCrowds`)**: siempre con dimensiones explícitas (`s0`, `s1`, `d0`, `d1`, `side`, `rows`, `rowDepth`, `rowRise`, `baseY`) y `d0 > max(bar)`. En `stands[]` especifica además `model` (si difiere de `standModel`) y `params` (`withRoof`, `tentRoof`, `seatColors`, `nRows`, `run`, `rise`, `yF`, `nSec`, `aisle`). Configura público mediante `crowdModels` y zonas a pie en `standingCrowds` (`s0`, `s1`, `side`, `extraD`, `rows`) *(nota: `roofColor` y `crowdDensity` por grada aún no existen en el compilador/motor)*.
   - **Vegetación (`surfaces.json` → `foliage` + `props.json` → `treeModels`)**: define la mezcla/bioma de especies del circuito en `treeModels` (lista ponderada de modelos de árbol) y ajusta `baseL/R`, `addL/R` y `clearL/R` en `foliage`. El motor excluye árboles dentro de `bar + crownRadius + 2.0`, y no debe haber vegetación densa donde `barrierStyle == "none"` *(nota: `biome` o `treeModels` por tramo aún no existen; `treeModels` es global al circuito)*.
   - **Taludes (`props.json` → `embankments`)**: define `name`, `s0`, `s1`, `side`, `dStart`, `dPeak`, `dEnd`, `height`, `ramp` y `barMargin >= 0.5`, asegurando `dStart >= max(bar)` en todo el tramo y sin solapar con `paddockProps` (salvo `"onEmbankment": true`). Documenta el material/textura de ladera esperado *(nota: `material`/`texture` por talud aún no existe en `compile-track.mjs`/`terrain.js`)*.
2. **Landmarks clave en `paddockProps` (3–5 por circuito):**
   - Edificio de boxes (`pit`), torre de control, puentes (`bridges`) y edificios icónicos (`ardennes_chalet`, etc.).
   - Todo `paddockProp` debe cumplir `d > bar(side)[i] + halfDepth + 2.0`.
   - Posiciónalos mediante un script determinista `scripts/place_<id>_props.py` (usando `s_apex + delta_s`, `d`, `side`, `yOffset`) que imprima la tabla `(nombre, s_antes, s_despues, d, side)`.
3. **Verificación final:**
   - Recompila con `node scripts/build_procedural_track.mjs scripts/lib/tracks/<id>` (o `npm run build:track:<id>`).
   - Incrementa `window.CACHE_VERSION` en `index.html`.
   - Ejecuta `npm run test:tracks` y `python3 models/tracks/validate_track.py models/tracks/<id>.json --strict --out models/tracks/<id>/track_check.png`.
   - Confirma visualmente en el PNG que ningún prop, grada, talud ni árbol invade la zona roja interior al muro.
