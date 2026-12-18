# SEIS — Fase 6: Game Feel y el duelo del hotel

## Objetivo
Antes de expandir la campaña, hacer que una pelea contra El Traje merezca jugarse
varias veces. La recarga debe costar atención y postura, no exigir suerte.
La arquitectura debe permitir elegir entre luz, distancia y cobertura.
Audio fuera de alcance: conservar la implementación y las llamadas actuales,
hasta recibir muestras seleccionadas por Emiliano.

## 6A — Recarga a dos manos (prioridad P0)
- Flechas (→ ↓ ↑ por bala) como modo predeterminado; WASD sigue desplazando.
- R abre y cierra, también tras llenar el tambor; cada bala asentada se conserva.
- Bloquear input del ratón desde el inicio de apertura hasta completar cierre.
  No acumular deltas ni aplicar un salto de vista al devolver el control.
- Caminar durante toda la manipulación, a velocidad limitada; sin correr,
  saltar, disparar ni interactuar. Conservar las teclas de movimiento mantenidas.
  Recoil residual, daño y balanceo físico pueden seguir siendo visibles.
- El modo previo WASD plantado queda disponible como alternativa de acceso;
  también bloquea la mirada. Menú, ayuda contextual y documentación coherentes.
- Verificar si la mano debe volver al ratón al cerrar; no requiere clic adicional.

## 6B — Legibilidad audiovisual sin tocar audio (P1)
- Un gesto claro de preparación del arma de El Traje antes de cada disparo.
  El gesto se cancela al perder contacto/LOS, quedar cubierto o finalizar el peek.
  No cambiar la letalidad ni otorgar información omnisciente al adversario.
- Diferenciar reacciones de cabeza, torso y zona baja solo en presentación;
  mantener la misma regla de daño. Unificar la pose visual, collider, sombra y
  sangre adherida de modo que una reacción no deje sangre flotando.
- Disparo y retorno del viewmodel con masa: impulso breve y recuperación
  secundaria, transición desde paso/carrera a postura lista y recarga. La
  puntería y recoil siguen siendo responsabilidad del sistema de combate.
- Impactos de mampostería, madera y metal con perfiles propios de partículas
  limitadas, polvo/fragmentos/sparks monocromos y marcas persistentes neutras.
  Rojo reservado a la sangre, respetando la reducción de destellos.

## 6C — Un encuentro memorable (P1)
- Mantener el primer capítulo y un enemigo. Crear un punto de cobertura alta
  en el corredor de servicio que rompa la línea larga y ofrezca ambos flancos.
- Segundo interruptor físico en el corredor; estados realmente independientes
  en CPU, shader, exposición y arma. El jugador puede apagar una zona cerca
  de combate sin apagar toda la escena.
- Revisar rutas, caminos del jugador y cono de lectura de los tells, sin
  revelar el conocimiento exacto enemigo mediante HUD.

## Criterios de aceptación
1. Abrir con R mientras se mantiene W/A/S/D: desplazamiento limitado inmediato.
   Mover el ratón no cambia yaw/pitch; cerrar restaura input sin acumulación.
   Intentos de disparo/carrera/salto durante todas las fases son inválidos.
2. Secuencia manual correcta, equivocación, parcial, lleno, cierre, pausa,
   reinicio y alternativa plantada: conservar invariantes y 47 tests previos.
3. No hay disparo enemigo sin windup visible y LOS/contacto actuales.
   Contacto perdido cancela el disparo; munición enemiga sigue coherente.
4. Perfil de impacto y reacción visual preferiblemente testeables como funciones
   puras. Pools acotados, alfa neutro, collider y decals siguiendo pose.
5. Los dos interruptores actúan de manera independiente y se restauran al
   reinicio; navegación y luz compartida corresponden a la nueva geometría.
6. `npm test`, `npm run build`, diff check y prueba real de input en Chromium.
   Verificar Quality Gate del PR. No declarar aprobado el gate visual, la
   sensación de peso o el balance sin jugar en GPU y audio reales.

## No hacer en esta fase
No ampliar arsenal, historia, número de enemigos, campaña o motor; no incorporar
samples ajenos, procesar audio ni retocar mezcla. No introducir un sistema de
destrucción completa. Todos los números de tuning son hipótesis de playtest.

## Verificación de la implementación
- 56 pruebas unitarias, build reproducible, diff check.
- Chromium: pointer lock, W mantenida al iniciar recarga, flechas, error
  recuperable, cierre, bloqueo de disparo y salto, restauración de vista;
  interruptores independientes y reinicio; impactos, hitbox y sangre adherida.
- Regresión del capítulo: entrada, salida bloqueada, libro, tres impactos
  con disparos del jugador, salida desbloqueada y reinicio.
- La prueba de orientación combina movimiento del ratón en Chromium y eventos
  DOM de movimiento relativo debido a las limitaciones de pointer lock headless.
  El renderer por software ha presentado pérdidas intermitentes del dispositivo
  también en la versión previa; queda pendiente validar presentación y tuning
  en hardware real.
