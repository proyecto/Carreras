# Arquitectura de Carreras WebGPU

Guía técnica por módulos para incorporación de nuevos desarrolladores y mantenimiento del simulador.

## 1. Visión General del Pipeline

El proyecto sigue una arquitectura **Zero-Allocation a 120 Hz** para la simulación física y un renderer **Deferred PBR WebGPU** desacoplado del refresco visual (`requestAnimationFrame`):

```text
index.html
 └─ engine/bootstrap-loader.js (lee config/scripts.json + config/manifest.json)
     ├─ engine/       → Motor WebGPU, math, GLB/DDS loader, pista procedural, vegetación, patrones
     ├─ shaders/      → Módulos WGSL (G-Buffer, lighting PBR, CSM, sky, mirror, AgX post)
     ├─ game/         → Física 120 Hz, IA, PitSystem, Director de Carrera FIA, Audio 3D, HUD y UI
     ├─ models/       → Activos 3D (.glb, .dds, .jpg) y catálogos JSON (cars, tracks, parts, crowd)
     └─ scripts/      → Generadores offline modulares de coches GT3 y circuitos procedurales
```

## 2. Patrones de Diseño Aplicados

| Patrón | Ubicación | Propósito |
|---|---|---|
| **Builder + Template Method** | `scripts/lib/cars/gt3-car-builder.mjs`, `gt3-glb-exporter.mjs` | Construcción modular de los 8 coches GT3 propios y exportación GLB 2.0 estandarizada |
| **Strategy** | `scripts/lib/cars/gt3-aero.mjs`, `game/ai/ai-racecraft.js` | Piezas intercambiables y estrategias de adelantamiento / defensa / reparación de la IA |
| **Facade** | `scripts/lib/cars/index.mjs`, `game/pit-system.js` | Puntos de entrada únicos que ocultan subsistemas internos (`pit-geometry.js`, etc.) |
| **Data-Driven (JSON)** | `config/`, `models/cars/parts/`, `scripts/lib/cars/*/materials.json`, `scripts/lib/tracks/*/config.json` | Separación estricta entre datos configurables y lógica JS |
| **Observer / EventBus** | `engine/patterns/event-bus.js` | Comunicación desacoplada entre colisiones, audio, pit lane y HUD |
| **Object Pool / Zero-Alloc** | `game/audio/audio-spatial.js`, `game/pit/pit-geometry.js` | Reutilización de voces de audio y buffers de consulta en bucles calientes |
| **State Machine** | `game/race-director.js` (`RaceState`) | Ciclo de salida, banderas FIA (Verde, Amarilla, Azul) y sanciones |

## 3. Documentación por Módulos

### `engine/` — Motor 3D y Carga de Activos
- `engine/renderer/`: inicialización WebGPU, pases diferidos, sombras CSM y retrovisor virtual.
- `engine/car/`: `car-builder-mesh.js` (separa neumático, llanta `isRim` y freno `isBrake` para personalización en vivo) y `car-builder-ac.js` (coches texturizados + detección de volante `isSteeringWheel`).
- `engine/procedural-track/`: módulos de pista (`road.js`, `crowd.js` con atlas 6×4 de 24 espectadores, `pit-building-3d.js` con rótulos 2K, `signage-textured.js`, `structures.js`, `foliage.js`).

### `game/` — Simulación, IA, Reglas FIA y HUD
- `game/physics/`: integrador a 120 Hz (`physics.js`, `physics-state.js`, `physics-suspension.js`, `physics-brakes.js`, `physics-collision.js` con daño localizado en 6 zonas + DNF para jugador y bots).
- `game/ai/`: trazada (`ai-path.js`), perfil de velocidad (`ai-speed.js`), *racecraft* con autoconservación (`ai-racecraft.js`) y paradas en boxes con reparación real (`ai-pit.js`).
- `game/pit/` + `game/pit-system.js`: geometría de boxes (`pit-geometry.js`), cajones dedicados por coche, regla *Working Lane* y reparación completa.
- `game/race-director.js`: reglamento FIA completo (Track Limits 3 avisos, Bandera Amarilla/Azul, adelantamiento bajo amarilla, *Jump Start*, línea blanca de salida de boxes y colisión por alcance).
- `game/hud/`: cluster digital con diagrama SVG cenital de daños por zona + 4 neumáticos (`hud-digital.js`, `hud-telemetry.js`), clasificación con equipos y `DNF` (`hud-standings.js`, `hud-leaderboard.js`) y *spotter* de voz (`hud-spotter.js`).
- `game/ui/`: showroom 3D con cámara Exterior/Interior, garaje interactivo (`ui-garage.js`) conectado a `models/cars/parts/` (volantes, asientos, retrovisores, llantas, frenos, alerones y splitters — marcas 100% ficticias).

### `scripts/` — Generadores Offline
- `scripts/lib/cars/`: librería compartida (`GT3PrimBuilder`, `GT3CarBuilder`, `exportCarGlb`, `gt3-aero.mjs`, `canonical-wheel.mjs`, `gt3-cockpit.mjs`) y 8 carpetas de coche con `stage*.mjs` (< 400 líneas) + `materials.json`.
- `scripts/lib/tracks/`: módulos compartidos (`jersey-barriers.mjs`, `stadium-props.mjs`) y configuraciones JSON para `atlantic-superspeedway` y `autodromo-di-brianza`.

## 4. Verificación y Tests

```bash
node tests/test_cars.js       # Valida todos los vehículos y GLBs (1324 aserciones)
node tests/test_tracks.js     # Valida todos los circuitos y metadatos (228 aserciones)
node tests/test_physics.js    # Simulación multi-paso sin NaNs (359 aserciones)
node tests/test_boot_smoke.js # Smoke test de arranque completo
```

## 5. Librerías Recomendadas (Opcionales)

El runtime funciona **sin dependencias externas**, lo cual es ideal para carga instantánea y 0 overhead. Si el equipo crece, las únicas librerías de **desarrollo/build** recomendables serían:
- **Biome** (o ESLint + Prettier): formateo y linting ultrarrápido en CI para evitar errores de sintaxis o variables sin declarar.
- **esbuild**: empaquetado/minificación opcional para despliegues de producción (`dist/`).
- **Vitest**: runner moderno si se quiere paralelizar la suite de `tests/` con cobertura de código.
- **gl-matrix** *(solo si se amplía la matemática 3D)*: operaciones matriciales/cuaterniones altamente optimizadas (aunque `engine/math.js` ya cubre bien el caso actual con 0 dependencias).
