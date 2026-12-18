# SEIS

*(nombre provisional)*

**FPS web noir.** Estética de novela negra: carbón, luces recortadas y contraste selectivo, un revólver de seis balas, la recarga como mecánica central y la sangre como el único color que existe.

Un peso pesado en un duelo a muerte dentro de un hotel noir. Un solo revólver, seis recámaras. No eres un dios imparable: dos o tres tiros te matan. Ganas leyendo la pelea y dominando la manipulación del tambor, no spameando el gatillo. La sangre es el único color del mundo, y se queda: pintas el escenario de rojo con la violencia.

## Estado

Vertical slice en desarrollo activo. La primera fase rediseña luz, espacio y arma; la segunda introduce la recarga manual, animada y sonora; la tercera convierte el duelo y la luz en sistemas de percepción, cobertura y sonido. La cuarta incorpora narrativa, la quinta añade ajustes e instrumentación, la sexta mejora el gesto de recarga y la séptima transforma el hotel en una misión de cacería y extracción. Ver [fases y criterios de revisión](docs/REDESIGN_PHASES.md).

## Cómo jugar

| Acción | Control |
|---|---|
| Moverse | `W` `A` `S` `D` |
| Mirar | Ratón |
| Disparar | Clic izquierdo |
| Abrir o cerrar el tambor | `R` |
| Manipular una bala | `→` → `↓` → `↑` (por defecto); `D` → `S` → `W` (modo quieto) |
| Cerrar antes de terminar | Clic derecho o `R` |
| Interactuar con interruptor, registro, munición y expediente | `E` |
| Abrir la salida | Mantener `E` |
| Correr | `Shift` |
| Saltar | `Espacio` |
| Reiniciar el encuentro | `Enter` |

La recarga exige tres comandos por bala. Por defecto las flechas dejan caminar con WASD a velocidad limitada; la variante plantada usa WASD. La mirada queda bloqueada durante la manipulación, hasta cerrar con R o clic derecho. Un error retrasa el paso, no pierde las balas asentadas. Hay seis balas cargadas y seis de reserva; busca seis adicionales en el mueble de servicio. La sombra reduce las pistas visuales, nunca cambia la secuencia; activa la ayuda en el menú si la necesitas.

El Traje patrulla, persigue lo que detecta y usa coberturas reales. Si oye tu recarga o te ve manipulando el tambor, se acerca. Tras el primer duelo, recupera el expediente del mostrador de servicio, a la derecha; la alarma atrae a otro hombre. Elige luchar o escapar por el lado opuesto; mantén E junto a la salida para abrirla. Las heridas no se regeneran y la reserva no se repone entre duelos. La luz y sus dos interruptores afectan exposición y detección. Enter reinicia toda la misión. El resultado, las preferencias y la última finalización se conservan localmente según corresponda.

## Cómo correr

Abre `index.html` en un navegador con soporte **WebGPU** (Chrome o Edge recientes). No requiere servidor ni build: el `index.html` que se versiona es el **artefacto construido y autocontenido** (JS + shaders WGSL en línea).

## Desarrollo (código fuente + build)

La fuente vive en módulos ES bajo `src/` y `shaders/`; `index.html` se **genera** a partir de ella con esbuild. El flujo:

```bash
npm install        # dev-deps: esbuild (+ Playwright ya está bajo .capture/)
npm run build      # empaqueta src/main.js + shaders -> index.html autocontenido
npm test           # tests unitarios (node:test): FSM de recarga, rayBox/hitscan, iluminación, percepción, navegación y escenas
npm run capture    # harness visual: renderiza en Edge+WebGPU y escribe PNGs a shots/
```

El `index.html` construido **se versiona** para que cualquiera (y el harness) lo corra sin build; `src/` es la fuente de verdad. Tras cambiar código, corre `npm run build` y vuelve a commitear el `index.html` resultante. Sonar analiza las fuentes únicas; el único archivo excluido es ese artefacto generado para no contar dos veces la plantilla y el bundle.

### Estructura

- `src/config/constants.js` — **todas** las constantes de tuning (`T` + `ART`), en un solo lugar.
- `src/renderer/` — matemáticas de matrices/vectores; el resto del boot de WebGPU, pipelines y pases (incluido el post de tinta a pantalla completa) vive en `src/main.js`.
- `src/game/` — núcleos puros y testeables: `reload.js` (FSM de recarga), `rayBox.js` (hitscan/LOS), `light.js` (iluminación compartida), `perception.js` (memoria sensorial) `navigation.js` (rutas libres de colisión) y `story.js` (eventos y triggers narrativos).
- `src/scene/chapter01.js` — contenido declarativo del capítulo I, con zonas, objetos, beats y objetivos.
- `shaders/` — los shaders WGSL como módulos `.js` de *template literals* que interpolan `ART`/`T` tal cual lo hacía el prototipo. El build los empaqueta; el WGSL final refleja los módulos fuente.
- `src/shell.html` — plantilla HTML (HUD, estilos) donde el build inyecta el bundle.
- `tests/` — pruebas con el runner nativo de Node.

### Métricas y playtest

Abre la consola y ejecuta `window.__metrics()` para obtener el intento actual
y hasta diez anteriores en esa sesión. Incluye aciertos, fallos, recargas
parciales/completas/abortadas, errores, segundos de simulación en sombra/luz,
contacto del enemigo, cambios de cobertura, disparos y daño recibidos, enemigos abatidos, resultado y tiempos de frame
reales. No hay telemetría externa. Consulta [decisiones técnicas](docs/ADR.md).

### Gate visual / regresión de WGSL

`npm run capture` es la red de seguridad: conduce el juego real en Edge+WebGPU y guarda capturas en `shots/`. Un cambio de render que haga divergir las capturas de la línea base (hotel oscuro, contraste focalizado, El Traje asomándose, el revólver visible, sin `PIPELINE_ERRORS`) indica una regresión.

## Stack técnico

- **WebGPU** para todo el render.
- **100% procedural**: sin motores (nada de Three.js/Babylon) y sin assets (ni texturas ni modelos). Materiales, geometría y luces se generan en código.
- **Sin dependencias en runtime**: esbuild y Playwright son solo de desarrollo. Los buffers de render y partículas se reutilizan.
- Fuente multi-archivo (ES modules) que se construye a un único `index.html` autocontenido.

## Licencia

Distribuido bajo la licencia **GPL-3.0**. Consulta el archivo [`LICENSE`](LICENSE) para el texto completo.

Copyright (C) 2026 Emiliano Hidalgo &lt;emilianohidalgo314@gmail.com&gt;

## Autor

Emiliano Hidalgo &lt;emilianohidalgo314@gmail.com&gt;
