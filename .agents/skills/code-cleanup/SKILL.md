---
name: code-cleanup
description: >-
  Auditoría y refactorización de código limpio para Carreras: detecta archivos
  de más de 500 líneas, código duplicado o inalcanzable, violaciones de SOLID y
  oportunidades para aplicar patrones de diseño alineados con engine/patterns.js.
---

# Code Cleanup & Refactoring Skill

Usa esta skill cuando el usuario pida revisar la calidad del código, refactorizar módulos, reducir deuda técnica o comprobar el límite de 500 líneas.

## 1. Diagnóstico inicial

1. **Comprobar límite de 500 líneas** en el alcance pedido (o en todo `engine/`, `game/`, `scripts/`):
   ```bash
   find engine game scripts -type f \( -name '*.js' -o -name '*.mjs' \) -exec wc -l {} + | awk '$1 > 500 && $2 != "total"' | sort -rn
   ```
2. **Revisar responsabilidades (SOLID)**:
   - **SRP**: ¿El archivo o clase mezcla lógica de dominio, estado, I/O o renderizado?
   - **OCP / DIP**: ¿Hay `switch`/`if-else` extensos que deberían ser una `Strategy`, `Factory` o tabla de despacho?
   - **ISP**: ¿Se pasan objetos gigantes cuando solo se necesitan 2 o 3 campos?
3. **Detectar código duplicado e inalcanzable**:
   - Funciones o bloques repetidos entre módulos que puedan extraerse a un helper compartido.
   - Imports, variables, funciones, ramas `if` o exports que ya no se usan en ningún sitio.
4. **Patrones de diseño**:
   - Revisa `engine/patterns.js` antes de introducir un patrón nuevo para reutilizar convenciones del proyecto.
   - Solo introduce un patrón si reduce complejidad real y hace el código más fácil de extender.
5. **Fugas de Zero-Allocation en hot paths**:
   - Busca `new`, literales `{}`/`[]`, `.map()`/`.filter()`/`.slice()`, spread (`...`) o closures creadas dentro de bucles por frame (`game/physics.js`, `engine/renderer.js` y cualquier `update()`/`render()`).
6. **Fugas de recursos WebGPU y listeners**:
   - Comprueba que buffers, texturas y `eventListener` creados dinámicamente (p. ej. al cambiar de circuito o coche) se liberen con `.destroy()` o `removeEventListener`.
7. **Fronteras de capas y dependencias circulares**:
   - Verifica que `engine/` no importe desde `game/` y que no existan ciclos de `import`.
8. **Complejidad, *magic numbers* y estabilidad de *shapes* (V8)**:
   - Señala funciones demasiado largas (> 60–80 líneas), anidación excesiva y constantes mágicas sin nombre ni unidad (`// m/s`, `// rad`).
   - Evita añadir propiedades dinámicamente a objetos después de su construcción en rutas críticas.
9. **Higiene general**:
   - Detecta archivos `.js`/`.mjs` o shaders `.wgsl` huérfanos que nadie referencia, así como `console.log` de depuración olvidados.
10. **Documentación de archivos y funciones (JSDoc)**:
   - Comprueba que cada archivo `.js`/`.mjs` incluya arriba un bloque `/** ... */` con su objetivo principal y su Responsabilidad Única (SRP) en viñetas, siguiendo el estilo de `game/driver-factory.js`:
     ```js
     /**
      * nombre-archivo.js - Objetivo principal del módulo.
      * Responsabilidad Única (SRP):
      * - Responsabilidad clave 1.
      * - Responsabilidad clave 2.
      */
     ```
   - Comprueba que cada función tenga un bloque JSDoc con descripción breve, parámetros de entrada (`@param`) y salida (`@returns`).

## 2. Reglas al refactorizar

- **Respetar Zero-Allocation**: Al extraer helpers o clases usadas en `game/physics.js` o `engine/renderer.js`, no introduzcas asignaciones por frame (usa parámetros de salida / buffers preasignados).
- **Cambios incrementales y seguros**:
  - Si la auditoría cubre varios archivos, presenta primero un plan breve ordenado por impacto (empezando por archivos > 500 líneas y código muerto) antes de tocar medio repo.
  - Mantén las APIs públicas intactas salvo que el usuario apruebe romperlas.
- **División de archivos > 500 líneas**:
  - Separa por cohesión funcional (p. ej. generación de geometría vs. materiales vs. utilidades matemáticas), no por cortes arbitrarios.
  - Añade la cabecera de archivo y los JSDoc (`@param` y `@returns`) en todos los módulos y funciones nuevos o modificados.

## 3. Verificación obligatoria

Después de aplicar cualquier refactorización, ejecuta siempre:

```bash
npm run typecheck
npm test
```

Si algún test falla, corrígelo antes de dar la tarea por terminada.
