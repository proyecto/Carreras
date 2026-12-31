---
name: code-cleanup
description: >-
  Auditoría y refactorización de código limpio para Carreras: detecta archivos
  de más de 500 líneas, código duplicado o inalcanzable, violaciones de SOLID,
  problemas de rendimiento en hot paths (Zero-Allocation / V8), riesgos
  numéricos y fugas de recursos WebGPU, alineado con engine/patterns.js.
---

# Code Cleanup & Refactoring Skill

Usa esta skill cuando el usuario pida revisar la calidad del código, refactorizar módulos, reducir deuda técnica o comprobar el límite de 500 líneas.

## 1. Diagnóstico inicial

1. **Comprobar límite de 500 líneas** en el alcance pedido (o en todo `engine/`, `game/`, `scripts/`):
   ```bash
   find engine game scripts -type f \( -name '*.js' -o -name '*.mjs' \) -exec wc -l {} + | awk '$1 > 500 && $2 != "total"' | sort -rn
   ```
   - Los archivos `.wgsl` quedan excluidos de este límite salvo que el usuario pida auditar shaders específicamente.

2. **Revisar responsabilidades (SOLID) y patrones de diseño**:
   - **SRP**: ¿El archivo o clase mezcla lógica de dominio, estado, I/O o renderizado?
   - **OCP / DIP**: ¿Hay `switch`/`if-else` extensos que deberían ser una `Strategy`, `Factory` o tabla de despacho?
   - **ISP**: ¿Se pasan objetos gigantes cuando solo se necesitan 2 o 3 campos?
   - Revisa `engine/patterns.js` antes de introducir un patrón nuevo para reutilizar convenciones del proyecto.
   - **KISS / YAGNI**: solo introduce un patrón si resuelve un problema real de extensibilidad o complejidad actual.
   - **Rendimiento V8 en hot paths**: fuera de bucles por frame aplica patrones OOP si ayudan; dentro de hot paths (`update()`, `render()`, `game/physics.js`, `engine/renderer.js`) prioriza funciones monomórficas y despacho simple para evitar llamadas *megamorphic* que impidan el *inlining*.

3. **Detectar código duplicado e inalcanzable**:
   - **Regla de tres (anti-DRY prematuro)**: no abstraigas bloques parecidos hasta que el patrón se repita al menos 3 veces o pertenezca exactamente a la misma regla de negocio.
   - Detecta imports, variables, funciones, ramas `if` o exports que ya no se usan en ningún sitio.

4. **Fugas de Zero-Allocation en hot paths**:
   - Busca `new`, literales `{}`/`[]`, `.map()`/`.filter()`/`.slice()`, spread (`...`) o closures creadas dentro de bucles por frame (`game/physics.js`, `engine/renderer.js` y cualquier `update()`/`render()`).

5. **Seguridad numérica y determinismo de simulación**:
   - Busca divisiones por cero sin *guard*, normalizaciones de vectores de longitud `0` y posibles propagaciones de `NaN`/`Infinity` hacia la física o los buffers de GPU.
   - Verifica que no haya fuentes no deterministas (`Date.now()`, `Math.random()`) dentro de la simulación ni alteraciones al paso fijo (*fixed timestep*).

6. **Fugas de recursos WebGPU y listeners**:
   - Comprueba que buffers, texturas y `eventListener` creados dinámicamente (p. ej. al cambiar de circuito o coche) se liberen con `.destroy()` o `removeEventListener`.

7. **Errores silenciosos y promesas sin manejar**:
   - Señala bloques `catch {}` vacíos, *fallbacks* silenciosos que oculten bugs y promesas sin `.catch()` o `try/catch` (especialmente al cargar assets o crear pipelines WebGPU).

8. **Fronteras de capas y dependencias circulares**:
   - Verifica que `engine/` no importe desde `game/` y que no existan ciclos de `import`.

9. **Complejidad, *magic numbers* y estabilidad de *shapes* (V8)**:
   - Señala funciones largas (> 60–80 líneas), anidamiento excesivo (> 3 niveles; prefiere *early returns*) y constantes mágicas sin nombre ni unidad (`// m/s`, `// rad`).
   - Evita añadir propiedades dinámicamente a objetos después de su construcción en rutas críticas.

10. **Higiene general**:
    - Detecta archivos `.js`/`.mjs` o shaders `.wgsl` huérfanos que nadie referencia, así como `console.log` de depuración olvidados.

11. **Documentación de archivos y funciones (JSDoc estricto)**:
    - Comprueba que cada archivo `.js`/`.mjs` incluya arriba un bloque `/** ... */` con su objetivo principal y su Responsabilidad Única (SRP) en viñetas, siguiendo el estilo de `game/driver-factory.js`:
      ```js
      /**
       * nombre-archivo.js - Objetivo principal del módulo.
       * Responsabilidad Única (SRP):
       * - Responsabilidad clave 1.
       * - Responsabilidad clave 2.
       */
      ```
    - Comprueba que cada función tenga un bloque JSDoc con descripción breve, `@param` y `@returns` con **tipos precisos** (evita `@type {any}` o `{Object}` genéricos).
    - Dentro del cuerpo de las funciones, comenta solo el *porqué* (restricciones físicas, decisiones de diseño o hacks inevitables), nunca lo obvio.

## 2. Reglas al refactorizar

- **No mezclar refactors con cambios funcionales**:
  - Conserva las APIs públicas, las firmas de funciones y el orden del *game loop* (input → física → cámara → render) salvo aprobación expresa del usuario.
  - Si detectas un bug lógico durante la auditoría, **no lo corrijas en silencio**: mantén el comportamiento actual y repórtalo en una sección aparte para que el usuario decida.
- **Respetar Zero-Allocation y V8**:
  - Al extraer helpers o clases usadas en `game/physics.js` o `engine/renderer.js`, no introduzcas asignaciones por frame (usa parámetros de salida / buffers preasignados) ni polimorfismo innecesario.
- **Cambios incrementales y acotados**:
  - Si la auditoría cubre varios archivos, presenta primero un plan breve ordenado por impacto (empezando por archivos > 500 líneas, fugas y código muerto) antes de modificar el repositorio.
  - No toques archivos fuera del alcance solicitado.
- **División de archivos > 500 líneas**:
  - Trata el límite como un umbral de cohesión: separa por sub-responsabilidad real (p. ej. generación de geometría vs. materiales vs. utilidades matemáticas), no por cortes artificiales.
  - Si un archivo supera las 500 líneas por contener tablas de datos cohesionadas o configuración pura, justifícalo en lugar de fragmentarlo sin motivo.
  - Añade la cabecera de archivo y los JSDoc (`@param` y `@returns` tipados) en todos los módulos y funciones nuevos o modificados.

## 3. Verificación obligatoria

Después de aplicar cualquier refactorización, ejecuta siempre:

```bash
npm run typecheck
npm test
```

- Si algún error de tipos o test falla, **corrige el código refactorizado o revierte el cambio**.
- **Nunca** borres, debilites ni modifiques un test existente para forzar que pase sin aprobación explícita del usuario.

## 4. Formato de salida al finalizar

Presenta un resumen breve y accionable con:
1. **Cambios aplicados** (archivos divididos, eliminados o refactorizados).
2. **Bugs lógicos o riesgos detectados sin modificar** (si los hubo).
3. **Resultado de verificación** (`npm run typecheck` y `npm test`).