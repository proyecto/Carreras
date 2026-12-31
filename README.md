# 🏎️ Carreras WebGPU

Simulador de carreras GT3 de alto rendimiento desarrollado en **JavaScript moderno y WebGPU**, con **cero dependencias de runtime**, paso físico fijo a **120 Hz** y bucle **zero-allocation** por frame.

Combina físicas avanzadas de competición (Pacejka Magic Formula, aerodinámica sensible a *pitch/heave*, simulación biturbo, diferencial con precarga, transferencia de masas, desgaste térmico y daños), pipeline WebGPU diferido (*Deferred Shading* + CSM + PBR + TAA + AgX), un **pipeline automático de circuitos reales** (OSM + TUMFTM + DEM + Esri World Imagery), un **importador de coches Sketchfab en un único `.glb` autocontenido**, Showroom 3D con cámaras interiores libres, telemetría MoTeC, modo Replay y multijugador P2P por WebRTC.

---

## 📋 Características Principales

- **Física Numérica GT3 a 120 Hz** (`game/physics/`):
  - 4 ruedas independientes con modelo Pacejka, transferencia longitudinal/lateral de masas, compuestos de neumático, desgaste, paradas en boxes (`game/pit-system.js`) y física independiente por vehículo para cada rival IA.
  - Simulación **biturbo** (*spool/lag*), **aerodinámica sensible a cabeceo y altura (*pitch/heave*)**, **diferencial con precarga y discos de fricción**, **Downshift Protection**, **3 mapas de acelerador (`MAP 1/2/3`)**, **TC**, **ABS**, **Brake Bias** y respuesta diferenciada por tipo de piano (*stepped*, plano FIA y salchicha).
- **Cabinas 3D Reales y Telemetría Viva**:
  - Pantallas 3D integradas en el salpicadero con Z-buffer por hardware (`engine/car/car-screens-3d.js`) situadas físicamente detrás del volante animado.
  - Cuadro **Bosch Motorsport DDU 10** de 4 páginas en el McLaren 720S GT3 EVO (`RACE 1`, `RACE 2`, `QUALI`, `PIT SPEED LIMITER` automático + LEDs de revoluciones y bloqueo).
  - Récords personales por circuito/coche (`PersonalBest`), visor de telemetría (`📊 Telemetría`), modo `🎬 Replay` y simulación automática de clasificación final cuando el jugador queda **DNF**.
- **Concesionario 3D (Showroom), Garaje y Créditos**:
  - Selector flotante de **3 cámaras** (`🚗 Exterior 360°`, `🏎️ Interior · Piloto` y `👁️ Interior · Cabina`, ciclando también con `C`) con mirada libre y zoom por rueda dentro del habitáculo.
  - Panel de **Garaje / Setup** en vivo (presets de circuito, carga aerodinámica, presiones, reparto de frenada, etc.).
  - Panel **`📜 Créditos`** (`config/credits.json`) para acreditar automáticamente autores y licencias CC-BY de modelos 3D (Sketchfab) y fuentes cartográficas.
- **Pipeline WebGPU Moderno**:
  - Renderizado diferido (*Deferred Shading*) con G-Buffer de 4 objetivos, Reverse-Z infinito (`depth32float`), sombras ortográficas en cascada (CSM), PBR (GGX Smith) + SH (L2), retrovisor virtual con exposición/AgX compartidos, TAA bicúbico, motion blur, bloom y calidad gráfica configurable (`Alta / Media / Baja`).
  - Soporte nativo de **`.glb` autocontenidos con texturas embebidas (`bufferView`)**, vegetación instanciada con balanceo de viento (`F.wind`) y **Pit Crew 3D esculpido** (`engine/procedural-track/pit-crew-3d.js`).
- **Pipeline Automático de Circuitos Reales** (`scripts/track-pipeline/`):
  - Importación determinista desde **OpenStreetMap + TUMFTM + DEM + Esri World Imagery**: trazado, elevaciones, taludes, pit lane, escapatorias, vegetación, edificios, puentes, gradas y arquitectura satelital (`sat_building_analyzer.py`), validados geométricamente en modo estricto (`models/tracks/validate_track.py --strict`).
- **Audio Procedimental y Espacial 3D**:
  - Motor del jugador sintetizado en tiempo real (`AudioWorklet`) según arquitectura (`flat6`, `v8_tt`, `v8_cross`, etc.), pool espacial 3D con efecto Doppler para rivales, *backfires*, pianos y colisiones multibanda.
- **Reglamento FIA, Spotter y Multijugador P2P**:
  - Director de Carrera (`game/race-director.js`) con *Track Limits*, banderas, sanciones, salida lanzada/parada, *Working Lane* y spotter/copiloto por voz opcional.
  - Multijugador P2P directo por WebRTC (`node server.js`).

---

## 📁 Estructura del Proyecto

```text
├── index.html                  # Punto de entrada y CACHE_VERSION de assets
├── server.js                   # Servidor HTTP local + señalización WebRTC P2P
├── config/                     # JSONs de configuración (manifest.json, scripts.json, credits.json)
├── partials/                   # Parciales HTML modulares (options, credits, showroom, race-finish)
├── engine/                     # Motor WebGPU, carga de assets y mundo procedural
│   ├── renderer/               # Inicialización, frame loop y pases del renderer
│   ├── car/                    # Carga GLB (texturas embebidas/URI), mallas y pantallas 3D cockpit
│   ├── procedural-track/       # Calzada, pit lane, boxes 3D, puentes, gradas, follaje y pit crew 3D
│   ├── props/                  # Semáforo 3D, cajones de pit, gradas y mobiliario
│   ├── vegetation/             # Atlas de árboles e instanciado GPU
│   └── patterns/               # Implementación modular de patrones de diseño
├── game/                       # Lógica de juego, física 120 Hz, IA, audio, HUD y UI
│   ├── core/                   # Arranque (boot.js), bucle principal y reinicio
│   ├── physics/                # Dinámica vehicular, aero, suspensión y colisiones
│   ├── ai/                     # Conducción, trazada y adelantamientos de rivales IA
│   ├── audio/                  # Síntesis de motor, espacialización 3D y efectos
│   ├── hud/                    # Bosch DDU, radar, telemetría, daños y leaderboard
│   └── ui/                     # Showroom 3D, garaje, opciones, créditos y resultados
├── models/                     # Activos 3D y fichas JSON
│   ├── cars/                   # Catálogo GT3 (manifest.json + fichas JSON + models/*.glb)
│   ├── tracks/                 # Circuitos compilados, TRACK_RULES.md y validate_track.py
│   ├── crowd/                  # Pit Crew 3D y público
│   └── stands/ / pit-buildings/ / bridges/
├── tracks/                     # Fuentes y artefactos intermedios de circuitos procedurales (spa, monza...)
├── scripts/                    # Pipeline de circuitos, escultor CAD McLaren e importador Sketchfab
│   ├── track-pipeline/         # Fases 00..05 + extractores OSM/DEM/Satélite
│   ├── car-models/             # Generador CAD procedural (mclaren_720s_gt3/)
│   └── import_sketchfab_car.py # Conversor de .zip/.glb de Sketchfab a 1 único .glb optimizado
├── shaders/                    # Shaders WGSL (PBR, lighting, post, AgX, mirror, sky, cockpit 3D...)
├── tests/                      # Suite automatizada de pruebas (790 aserciones)
└── types/                      # Declaraciones TypeScript (globals.d.ts)
```

---

## 🚗 Catálogo de Vehículos Activos (3 Modelos GT3)

Definidos en [models/cars/manifest.json](models/cars/manifest.json):

| Vehículo | Marca | Motor | Potencia / Peso | Modelo 3D |
| :--- | :--- | :--- | :--- | :--- |
| **Nachtfalke GT3 R** | Munich Sports | Flat-6 4.2L NA (`flat6`) | 565 CV · 1250 kg | GLB nativo |
| **McLaren 720S GT3 EVO** | McLaren Automotive | V8 4.0L Biturbo (`v8_tt`) | 527 CV · 1300 kg | CAD procedural + Bosch DDU 10 3D |
| **Mercedes-AMG GT3 Evo (C190)** | Mercedes-AMG | V8 6.2L NA (`v8_cross`) | 550 CV · 1285 kg | Único `.glb` con 24 texturas embebidas (Sketchfab CC-BY-4.0) |

---

## 🏁 Circuitos Activos (3 Circuitos)

Definidos en [models/tracks/manifest.json](models/tracks/manifest.json):

1. **Atlantic Superspeedway** (`atlantic_superspeedway`) — `4.077 km` · Óvalo peraltado a 28° de 4 carriles con boxes.
2. **Spa-Francorchamps** (`spa_ardennes_basic`) — `6.995 km` · 18 curvas · Trazado real TUMFTM + DEM + OSM, boxes F1 de 3 plantas, boxes antiguos de resistencia, bosque de las Ardenas y pit crew 3D.
3. **Autodromo Nazionale Monza** (`monza_gp`) — `5.794 km` · 10 curvas · Trazado real TUMFTM + DEM + OSM, *Palazzina Box* con podio circular colgante, muro verde de boxes, torre cilíndrica acristalada, puentes históricos del antiguo Óvalo, escapatoria asfaltada en Prima Variante y 38 gradas mapeadas desde OSM + satélite.

---

## 🎮 Controles

### Teclado (Reconfigurable en `⚙️ Opciones`)

| Acción | Tecla Primaria | Alternativa |
| :--- | :--- | :--- |
| **Acelerar** | `W` | `Flecha Arriba` |
| **Frenar / Marcha Atrás** | `S` | `Flecha Abajo` |
| **Girar Izquierda / Derecha** | `A` / `D` | `Flecha Izq.` / `Der.` |
| **Subir / Bajar Marcha** | `E` / `Q` | - |
| **Freno de Mano** | `Espacio` | - |
| **Cambiar Cámara (en pista y concesionario)** | `C` | - |
| **Mirar Hacia Atrás** | `V` | - |
| **Restablecer Coche** | `R` | - |
| **Silenciar Audio** | `M` | - |
| **Pausa / Menú** | `Escape` | `P` |

### Mando / Gamepad

- **Dirección**: Stick Analógico Izquierdo
- **Acelerador / Freno**: Gatillo Derecho (RT / R2) / Gatillo Izquierdo (LT / L2)
- **Freno de mano**: Botón A / Cruz
- **Cambiar cámara**: Botón Y / Triángulo
- **Pausa**: Botón Start / Options

---

## 🚀 Cómo Ejecutar el Proyecto

WebGPU requiere servirse por HTTP local (no abrir directamente como `file://`):

```bash
# Opción 1: Servidor Node.js nativo con Señalización Multijugador P2P (Recomendado)
node server.js

# Opción 2: Servidor de desarrollo Vite
npm run dev

# Opción 3: Editor 2D de circuitos + servidor local
npm run editor
```

Abre en Google Chrome o Microsoft Edge con WebGPU habilitado:

```text
http://localhost:8000
```

### Parámetros de URL

- `?room=<codigo-sala>`: Conexión automática a una sala multijugador P2P.
- `?car=<id-coche>`: Carga directa de un coche (ej. `?car=mclaren_720s_gt3`, `?car=mercedes_amg_gt3_evo`).
- `?track=<id-circuito>`: Carga directa de un circuito (ej. `?track=spa_ardennes_basic`, `?track=monza_gp`).
- `?rival=1` / `?rival=0` y `?rivalCar=<id-coche>`: Activa/desactiva rivales IA y elige su modelo.

---

## 🛠️ Pipelines y Pruebas Automatizadas

```bash
# Suite completa de tests (790 aserciones: shaders WGSL, coches, circuitos, física 120 Hz, IA, E2E y audio)
npm test

# Suites específicas
npm run test:cars
npm run test:tracks
npm run test:physics

# Comprobación estática de tipos
npm run typecheck

# Validación geométrica 2D estricta de un circuito + mapa cenital
python3 models/tracks/validate_track.py models/tracks/monza_gp.json --strict

# Analizador satelital de arquitectura de gradas y boxes para un circuito
python3 scripts/track-pipeline/lib/sat_building_analyzer.py tracks/monza

# Importar un coche de Sketchfab (.zip o .glb) a un único .glb optimizado con texturas embebidas
python3 scripts/import_sketchfab_car.py /ruta/al/coche.zip models/cars/models/<id>.glb --max-tex 1024

# Eliminar un circuito generado y limpiar sus referencias
npm run clean:track -- <trackId> --dry-run
```

---

## 📜 Créditos y Licencias

Todas las atribuciones de modelos 3D de terceros (como *Design Studio Poland* en Sketchfab bajo `CC-BY-4.0`) y fuentes cartográficas (`OpenStreetMap ODbL`, `TUMFTM`, `Esri World Imagery`) se mantienen en [config/credits.json](config/credits.json) y son accesibles desde el botón **`📜 Créditos`** del menú principal.
