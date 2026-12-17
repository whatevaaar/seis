# SEIS

*(nombre provisional)*

**FPS web noir.** Estética Sin City de papel blanco y tinta negra, un revólver de seis balas, la recarga como mecánica central y la sangre como el único color que existe.

Un peso pesado en un duelo a muerte dentro de un callejón noir. Un solo revólver, seis recámaras. No eres un dios imparable: dos o tres tiros te matan. Ganas leyendo la pelea y dominando el ritmo de la recarga, no spameando el gatillo. La sangre es el único color del mundo, y se queda: pintas el callejón de rojo con la violencia.

## Estado

Vertical slice en desarrollo activo. El concepto y el registro visual base están probados; el proyecto está en transición de prototipo de un solo archivo a una estructura multi-archivo con build.

## Cómo jugar

| Acción | Control |
|---|---|
| Moverse | `W` `A` `S` `D` |
| Mirar | Ratón |
| Disparar | Clic izquierdo |
| Recargar (en el ritmo, bala por bala) | `R` |
| Abortar la recarga y disparar lo cargado | Clic derecho |
| Correr | `Shift` |
| Saltar | `Espacio` |
| Reiniciar el encuentro | `Enter` |

La recarga es el corazón del juego: es activa, manual y bala por bala. Clavas el ritmo y la recarga fluye rápida; titubeas y se traba, quedando vendido ante El Traje. Puedes abortarla en cualquier momento para disparar lo que ya hayas cargado.

## Cómo correr

Abre `index.html` en un navegador con soporte **WebGPU** (Chrome o Edge recientes). No requiere servidor ni build.

## Stack técnico

- **WebGPU** para todo el render.
- **100% procedural**: sin motores (nada de Three.js/Babylon) y sin assets (ni texturas ni modelos). El blanco y negro es el *cheat code* de un render totalmente procedural.
- Actualmente un único `index.html` autocontenido (en proceso de migración a estructura multi-archivo con build).

## Licencia

Distribuido bajo la licencia **GPL-3.0**. Consulta el archivo [`LICENSE`](LICENSE) para el texto completo.

Copyright (C) 2026 Emiliano Hidalgo &lt;emilianohidalgo314@gmail.com&gt;

## Autor

Emiliano Hidalgo &lt;emilianohidalgo314@gmail.com&gt;
