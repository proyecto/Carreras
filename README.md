# 🏎️ Carreras WebGPU

Simulador de carreras y competición de alto rendimiento desarrollado en **JavaScript moderno y WebGPU**, sin librerías externas de runtime, optimizado para ejecutarse a 60–120 FPS estables con **cero asignaciones de memoria por frame** (*Zero-Allocation Simulation Loop*).

El simulador cuenta con físicas realistas de neumáticos (Pacejka Magic Formula), física independiente por vehículo para cada rival de la parrilla, aerodinámica activa, transferencias de masas, audio espacial 3D, iluminación diferida con sombras en cascada (CSM), espejo retrovisor con exposición y mapeo tonal AgX compartidos, TAA, motion blur cinematográfico, showroom 3D, soporte multilingüe y multijugador P2P.

---

## 📋 Características Principales

- **Física Numérica a 120 Hz**: Integrador de paso fijo de 120 Hz desacoplado del refresco visual con simulación de 4 ruedas independientes, modelo Pacejka de deriva lateral, elipse de adherencia, transferencia longitudinal y lateral de masas, compuestos de neumático, desgaste, paradas en boxes (`game/pit-system.js`) y control de tracción (TCS).
- **Parrilla IA Competitiva con Física Propia**: Múltiples rivales controlados por IA con trazada adaptativa, frenada proactiva, adelantamientos en recta y curva, defensa de posición y física individual (`veh.vp`) cargada desde la ficha real de cada modelo.
- **Audio Procedimental y Espacial 3D**:
  - Motor del jugador sintetizado en tiempo real mediante `AudioWorklet`.
  - Pool de 5 voces espaciales 3D para los coches rivales con paneo estéreo, atenuación por distancia y desplazamiento Doppler.
  - Síntesis de colisiones vehículo-vehículo y vehículo-barrera mediante ruido texturizado con saturación asimétrica (`WaveShaperNode`) y filtrado multibanda (chasis, chapa metálica y guardarraíl).
- **Pipeline WebGPU de Última Generación**:
  - Renderizado diferido (*Deferred Shading*) con G-Buffer de 4 objetivos de color y Reverse-Z infinito (`depth32float`).
  - Sombras ortográficas en cascada (CSM) con *texel snapping*.
  - Iluminación PBR (GGX Smith) y Armónicos Esféricos SH (L2).
  - Retrovisor virtual en tiempo real con pase dedicado sincronizado con la auto-exposición (`tExp`), balance de blancos y mapeo tonal AgX del frame actual.
  - Post-proceso completo: TAA bicúbico, desenfoque de movimiento McGuire, bloom y mapeo tonal AgX.
  - Carga optimizada de modelos GLB (compresión `meshopt`), texturas DDS y vegetación/foliage instanciado con GPU culling y Hi-Z.
- **Configuración Externalizada (`ConfigLoader`)**: 60 archivos JSON bajo `config/` declarados en `config/manifest.json` y precargados en vivo antes del arranque, cubriendo física, IA, audio, HUD, UI, shaders, cámara, parrilla, red y props.
- **Menú, Showroom 3D y Personalización**:
  - Showroom 3D interactivo para inspeccionar coches y configurar carrera, parrilla y reglajes (`game/garage-setup.js`).
  - Reasignación dinámica de controles de teclado con persistencia en `localStorage` y soporte para mandos (Gamepad API).
  - Selector multilingüe dinámico (Español / Inglés).
- **Arquitectura de Software Formal**: Patrones de diseño centralizados en `engine/patterns/` y librería modular de coches en `scripts/lib/cars/` (ver [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)).
- **Reglamento FIA Completo**: Director de Carrera (`game/race-director.js`) con *Track Limits* (3 avisos), Banderas Amarilla y Azul, sanción por colisión por alcance, adelantamiento bajo bandera amarilla, *Jump Start*, línea blanca de salida de boxes, *Working Lane* y retirada automática de coches `DNF` tras 1 vuelta.
- **Daños Localizados y Garaje Interactivo**: Diagrama SVG cenital de daños en 6 zonas + 4 neumáticos en el HUD inferior, reparación real en boxes (para jugador y bots), y catálogo de piezas GT3 intercambiables en vivo (`models/cars/parts/`: volantes, asientos, retrovisores, llantas, frenos, alerones y splitters).
- **Circuitos Propios Activos**: *Atlantic Superspeedway* (óvalo 28° con techo metálico, Jumbotron y público 24-sprites 6×4), *Spa-Ardennes* y *Autodromo di Brianza* (5,8 km con trazado real estilo Monza, pianos tricolores, boxes 3D y bosque de `models/trees/`).

---

## 📁 Estructura del Proyecto

```text
├── index.html                  # Punto de entrada y caché de versión de assets
├── server.js                   # Servidor HTTP local + señalización WebRTC P2P
├── config/                     # 60 JSONs de configuración (manifest.json)
│   ├── engine/                 # Configuración de renderer, shaders, mirror, DRS, props...
│   ├── game/                   # Física, IA, audio, HUD, UI, parrilla, red...
│   └── world/                  # Parámetros globales de entorno y pista
├── engine/                     # Motor WebGPU y carga de assets
│   ├── renderer/               # Inicialización, frame loop y pases del renderer
│   ├── car/                    # Construcción y ensamblaje 3D de coches (GLB / AC)
│   ├── vegetation/             # Bosques, árboles e instanciado de follaje
│   ├── landmark/               # Edificios y elementos singulares de circuito
│   ├── props/                  # Semáforo 3D, pit-box, pórticos y mobiliario
│   ├── patterns/               # Implementación modular de patrones de diseño
│   └── config-loader.js        # Precarga y resolución de JSONs de config/
├── game/                       # Lógica de juego, física, IA, audio, HUD y UI
│   ├── core/                   # Arranque (boot.js) y bucle de simulación
│   ├── hud/                    # Radar, leaderboard, telemetría y avisos
│   └── ui/                     # Showroom, configuración de carrera y resultados
├── models/                     # Activos 3D y fichas de vehículos y circuitos
│   ├── cars/                   # 39 coches (JSON + GLB + manifest.json)
│   └── tracks/                 # 6 circuitos (JSON + GLB/DDS + manifest.json)
├── shaders/                    # Shaders WGSL (PBR, lighting, post, AgX, mirror, sky...)
├── locales/                    # Traducciones (ES / EN)
├── scripts/                    # Utilidades de conversión AC, optimización DDS y meshopt
├── tests/                      # Suite de pruebas automatizadas y smoke test de arranque
└── types/                      # Declaraciones TypeScript (globals.d.ts) para typecheck
```

---

## 🚗 Catálogo de Vehículos (39 Modelos)

Todos los modelos y sus parámetros físicos están definidos en `models/cars/manifest.json`:

- **GT3 & Competición (RWD)**:
  - **Alfa Romeo**: Alfa Romeo 4C GT3 2024
  - **Aston Martin**: Aston Martin Vantage GT3 EVO
  - **Audi**: Audi R8 LMS · Audi R8 LMS EVO · Audi R8 LMS EVO II GT3
  - **Bentley**: Bentley Continental GT3
  - **BMW**: BMW M4 GT3 · 2011 BMW Z4 GT3 (Armgarage)
  - **Chevrolet**: Camaro GT3 · Corvette C6 Z06 R GT3 · Corvette C7 GT3-R Callaway · Corvette Z06 GT3.R
  - **Ferrari**: Ferrari 296 GT3 2025 · Ferrari 296XX (830 bhp) · Ferrari 488 GT3 2020
  - **Ford**: Ford Mustang GT3
  - **Lamborghini**: Gallardo '04 GT3 Reiter Extenso · Gallardo R-EX
  - **Lexus**: Lexus RC F GT3 2019
  - **Marcos**: Marcos MarcoRelly GTS
  - **McLaren**: 650S GT3 · 650S GT3 Nov'Angel · 720S GT3 · 720S GT3 (TRR) · WB39 720S GT3 EVO
  - **Mercedes-Benz**: Mercedes-AMG GT3 EVO · Mercedes 190E EVO R 2026
  - **Nissan**: Nissan GT-R GT3 · Nissan GT-R GT3 TR 2013
  - **Porsche**: 911 (997.2) GT3-R EVO 2013 · 911 GT3 R 2019 (991.2) · 992 GT3 R · 992 GT3 R EVO · Porsche RGT3
  - **Toyota**: Toyota GR GT3
- **Hypercars & Track Specials**:
  - **Lamborghini**: Lamborghini Revuelto Wind Tune (1.303 bhp · AWD)
  - **McLaren**: McLaren Senna GTR LM "Gulf" (832 bhp · RWD)
- **Turismos / Copa (FWD)**:
  - **MINI**: Mini Cooper JCW Challenge (F56) Evo (265 cv · FWD)
  - **Volkswagen**: VW Golf GTI WTCR 2019 (350 bhp · FWD)

---

## 🏁 Circuitos Disponibles (6 Circuitos)

Definidos en `models/tracks/manifest.json`:

1. **2022 Monaco F1 Grand Prix** (*Circuit de Monaco*) — `3.287 km` · 14 curvas · Monte Carlo, Mónaco.
2. **Barcelona City Circuit** — `5.038 km` · 18 curvas · Barcelona, España.
3. **Monza 2026 - F1** (*Autodromo di Monza*) — `5.753 km` · 15 curvas · Monza, Italia.
4. **Nordschleife** (*Nürburgring Nordschleife*) — `20.656 km` · 39 curvas · Nürburg, Alemania.
5. **Paul Ricard 2021** (*Circuit du Castellet*) — `5.774 km` · 11 curvas · Le Castellet, Francia.
6. **Imola 1995-2005** (*Autodromo Enzo e Dino Ferrari*) — `4.879 km` · 8 curvas · Imola, Italia.

---

## 🎮 Controles

### Teclado (Reconfigurable en el Menú de Opciones)

| Acción | Tecla Primaria | Tecla Alternativa |
| :--- | :--- | :--- |
| **Acelerar** | `W` | `Flecha Arriba` |
| **Frenar / Marcha Atrás** | `S` | `Flecha Abajo` |
| **Girar a la Izquierda** | `A` | `Flecha Izquierda` |
| **Girar a la Derecha** | `D` | `Flecha Derecha` |
| **Freno de Mano** | `Espacio` | - |
| **Cambiar Cámara** | `C` | - |
| **Mirar Hacia Atrás** | `V` | - |
| **Restablecer Coche** | `R` | - |
| **Silenciar Audio** | `M` | - |
| **Pausa / Menú** | `Escape` | `P` |

### Mando / Gamepad

- **Dirección**: Stick Analógico Izquierdo
- **Acelerador**: Gatillo Derecho (RT / R2)
- **Freno**: Gatillo Izquierdo (LT / L2)
- **Freno de mano**: Botón A / Cruz
- **Cambiar cámara**: Botón Y / Triángulo
- **Pausa**: Botón Start / Options

---

## 🚀 Cómo Ejecutar el Proyecto

Dado que el juego utiliza WebGPU, debe servirse a través de un servidor HTTP local (no abrir mediante `file://`):

```bash
# Opción 1: Servidor Node.js nativo con Señalización Multijugador P2P (Recomendado)
node server.js

# Opción 2: Servidor de desarrollo Vite
npm run dev

# Opción 3: Python 3
python3 -m http.server 8000
```

A continuación, abre en un navegador compatible con WebGPU (Google Chrome, Microsoft Edge):

```text
http://localhost:8000
```

---

## 🌐 Multijugador P2P en Tiempo Real (2 Jugadores)

El simulador cuenta con juego en red de baja latencia (**15–35 ms**) mediante **WebRTC DataChannels** (Peer-to-Peer directo):

- **Sin Servidor de Partida**: La física de ambos vehículos y las colisiones se calculan localmente a 120 Hz, intercambiando paquetes binarios compactos (`Float32Array` de 48 bytes a 60 Hz).
- **Cómo Jugar con un Amigo**:
  1. Inicia el servidor con `node server.js`.
  2. Abre **🌐 Multijugador** en el menú principal u Opciones.
  3. Pulsa **"Crear Sala (Host)"** y comparte el enlace generado (ej. `http://localhost:8000/?room=RACE-742`).
  4. Al abrir el enlace, ambos navegadores se conectan automáticamente con colisiones reales, rebufo y medidor de ping en el HUD.

### Parámetros de URL Disponibles

- `?room=<codigo-sala>`: Se une automáticamente a la sala multijugador P2P indicada.
- `?car=<id-coche>`: Carga directamente el coche indicado (ej. `?car=trr_gt3_ford_mustang_gt3`).
- `?track=<id-circuito>`: Carga el circuito indicado (ej. `?track=acu_barcelona-city`).
- `?rival=1` o `?rival=0`: Activa o desactiva rivales IA en carrera.
- `?rivalCar=<id-coche>`: Especifica qué modelo conduce el rival.

---

## 🧪 Pruebas Automatizadas y Scripts

El proyecto cuenta con comprobación estática de tipos, una batería de **1.864 aserciones automáticas** en Node.js (shaders, coches, circuitos, físicas a 120 Hz, controles, IA rival, módulos SOLID, patrones de diseño, red y pipeline AC) y un *smoke test* completo de arranque en VM:

```bash
# Comprobación de tipos (TypeScript --noEmit)
npm run typecheck

# Suite completa de tests (1.864 aserciones)
npm test

# Smoke test de arranque del simulador
node tests/test_boot_smoke.js

# Suites individuales
npm run test:cars
npm run test:tracks
npm run test:physics

# Compresión meshopt de modelos GLB
npm run compress:glb
```

---

## 🏛️ Patrones de Diseño (`engine/patterns.js`)

1. **Singleton**: `GameEngineContext`, `VehicleCatalog`, `TrackCatalog`, `EventBusSingleton`.
2. **Factory**: `VehicleFactory`, `DrawableFactory`, `RivalCarFactory`.
3. **Interface**: `InterfaceValidator` para validar contratos `IVehicle`, `ITrack`, `IState` e `IInputSource`.
4. **Adapter**: `KeyboardInputAdapter`, `GamepadInputAdapter`, `StorageAdapter`.
5. **Proxy**: `CarAssetProxy` (memoización *lazy* de buffers 3D) e `I18nProxy` (fallback de localización).
6. **Bridge**: `VehicleRenderBridge` (desacopla simulación matemática de la visualización WebGPU).
7. **Observer**: `EventBus` (Pub/Sub desacoplado para vueltas, colisiones `collision:vehicle` / `collision:wall` y estado).
8. **Iterator**: `TrackWaypointIterator` (recorrido de línea de carrera) y `CatalogIterator` (filtrado de coches).
9. **State**: `GameStateManager` con `StateInicio`, `StateJuego`, `StatePausa`, `StateBench`, `StateReplay`, `StateResult` y `StatePose`.
10. **Template Method**: `SimulationLoopTemplate` y `RaceSimulationLoop`.
11. **Strategy**: `AIDrivingStrategies` (RacingLine, Overtake, Defensive) y `CameraStrategies` (Chase, Bonnet, TV).
