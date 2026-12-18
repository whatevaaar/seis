# SEIS — rediseño por fases

El objetivo es un western noir en interiores: seis balas, cada una importante.
El espacio y la luz crean decisiones de exposición, cobertura y recarga.
Priorizar una escena de prueba que funcione antes de multiplicar escenarios.

## Fase 1 — dirección visual (integrada)

- Pasillo de hotel cerrado, umbral con cobertura real y mobiliario procedural.
- Materiales en tonos de carbón, iluminación localizada con caída progresiva,
  contraste de forma y sangre como excepción cromática. Sin contorno blanco
  artificial permanente ni mapeo general a papel blanco.
- Misma lista de luces y proxies de sombra para la evaluación CPU de exposición
  y la iluminación GPU. Los proxies son aproximaciones: el detalle ornamental
  no tiene sombra individual y las luces no son todavía focos físicos.
- Arma y manos en primer plano con metal, madera, tela y luz local. El tambor
  abierto y la mano de apoyo tienen mayor lectura en la recarga.
- HUD discreto y sin recordatorio permanente de controles.
- No se cambia aún la FSM de recarga, el daño, la puntería ni la base del AI.

### Criterios para revisión en GPU real

1. Comparar spawn, combate y recarga con los mockups, sin depender del HUD.
2. Navegar por el umbral y rodear las coberturas sin quedar atrapado.
3. Comprobar que se distingue el arma y su estado en luz y sombra, y que
   El Traje no queda resaltado artificialmente en la oscuridad.
4. Medir FPS y probar el contraste en monitor normal. Ajustar luces y albedo
   si se pierde lectura; no resolverlo volviendo a iluminar todo.
5. Probar disparar, recargar, abortar, morir y reiniciar.

## Fase 2 — recarga manual y respuesta audiovisual

- R abre; D → S → W ejecuta una operación. El patrón es fijo y la munición se
  incrementa al terminar el asentamiento. R o clic derecho cierran de forma
  explícita, aunque el tambor esté lleno. No hay disparos durante la transición.
- Los comandos usan WASD con el cuerpo plantado. El menú ofrece una alternativa
  con flechas y movimiento lento. Los errores introducen una pausa breve, no
  restablecen el progreso. No hay auto-repeat ni timing aleatorio.
- La luz atenúa las pistas de operación; el modo de ayuda las conserva. La
  simulación no cambia con el contraste. Munición de reserva abstracta/infinita
  para el duelo de prueba, no una simulación de casquillos.
- El tambor gira al alinear; la mano manipula una bala visible. Sonidos distintos
  para pasos, error, apertura/cierre y disparos espaciales; mute en menú.
- El estado de recarga y la munición tienen tests de transición, interrupción,
  disparo bloqueado y secuencias reproducibles. Se probó el input real con
  pointer lock, error, recarga parcial, cierre y reinicio en Chromium.

**Pendiente de playtest:** legibilidad del modelo y del HUD en una GPU real,
sonido percibido, velocidad de recarga y ergonomía de ambos mappings. Se
mantiene una escena pequeña para calibrar antes de añadir armas.

## Fase 3 — duelo legible y percepción

- El Traje acumula confianza visual con distancia, LOS y exposición. El
  fogonazo facilita detección; perder LOS rompe contacto. Memoria limitada
  de la última posición y de sonidos cercanos. No puede consultar la posición
  oculta ni saber que recargas sin evidencia visual o auditiva.
- Ruta A* sobre el espacio transitable real, calculada al cambiar cobertura,
  suavizada con comprobación de segmentos. Intenta elegir cobertura aproximadamente
  a siete metros del último contacto, o patrulla hacia recepción si no lo tiene.
- Peeks de duración legible, reacción tras adquirir contacto, seis disparos
  antes de un periodo de recarga de 2.3 s. Los pasos y manipulación del enemigo
  son espaciales, reproducidos localmente y no dependen de los del jugador.
- Primer interruptor físico: E cerca del de recepción cambia una luz real de
  la misma configuración de CPU y WGSL, incluyendo la fuente visible; reiniciar
  restaura el circuito. La recarga sigue respondiendo a la luz local.
- Pruebas de confianza, sonido ocluido, memoria que expira, colisiones en rutas
  y cambio reversible de luz. Los valores son provisionales para playtest.

**Pendiente de playtest:** comportamiento envolvente del enemigo, orientación
del modelo, efectividad de ventanas de asomo/recarga, balance de distancia y
acústica. Un solo circuito de luz en esta fase, no un sistema eléctrico global.

## Fase 4 — vertical slice y atmósfera (primera iteración)

- Capítulo I: La última llamada. Entrada, monólogo breve, registro opcional
  de recepción, duelo, consecuencia y puerta de salida desbloqueada al vencer.
- El runtime narrativo interpreta eventos y acciones permitidas en datos de
  escena, con triggers one-shot, requisitos por flag y cola de beats. No modifica
  munición, posiciones ni IA. El contenido vive en `src/scene/chapter01.js`.
- Estado y checkpoint separados de combate. Reinicio limpio en la entrada;
  se guarda un pequeño registro de la última escena completada en localStorage
  (sin auto-restaurar una pelea ni sincronizar fuera del navegador).
- Lluvia ambiental procedural discreta, que entra y sale con pointer lock,
  y se puede silenciar. Indicadores contextuales para interactuar, subtítulos
  separados de la recarga y final explícito.
- Test de integración con input real y posiciones preparadas con los hooks
  de captura: entrada, salida bloqueada, registro, hitscan, resolución,
  salida y reinicio. No sustituye un playtest de inicio a fin.

## Fase 5 — polish técnico e instrumentación

- Menú con sensibilidad, volumen, reducción de balanceo cosmético y destellos;
  preferencias locales validadas. Recoil y señales de la IA se mantienen.
- Movimiento provisional: menor aceleración y velocidad máxima, frenado más
  rápido para darle peso sin patinar. La carrera emite pasos más audibles.
- Métricas locales del intento actual y diez previos: disparos/aciertos,
  recargas, exposición, detección, transiciones, resultado y tiempos de frame.
- Desconexión de canales espaciales de audio al terminar cada efecto.
- Decisiones técnicas registradas en [ADR](ADR.md).

**Gate pendiente:** playtest repetido en GPU y audio reales, duración percibida,
estabilidad temporal, ergonomía, dificultad, orientación/animaciones de enemigo,
y fidelidad visual. No crear otro capítulo hasta validar el primero.

No introducir un motor nuevo sin medir primero el coste y los límites reales
del pipeline WebGPU actual. Cada fase debe conservar los tests, regenerar
index.html y probarse en el navegador.

## Fase 6 — game feel del duelo

Ver [plan y criterios de aceptación](PHASE_6.md). La recarga con flechas es
ahora la opción principal: WASD lento y vista bloqueada hasta cerrar. El Traje
anticipa el disparo, reacciona a los impactos con una pose compartida y mantiene
sus manchas adheridas. Perfiles de impacto monocromos por material, gabinete
de cobertura alta y dos circuitos de luz independientes.

**Pendiente de playtest:** duración del gesto enemigo, velocidad de recarga
en movimiento, lectura de materiales y masa del arma. El audio permanece en
la versión anterior hasta incorporar samples elegidos por el autor.

## Fase 7 — Cacería y extracción

Ver [fase 7](PHASE_7.md). La IA pasa de un ciclo de peek pasivo a patrulla,
búsqueda, presión, puntería, cobertura y recarga. El capítulo gana un objetivo
de recuperación, munición finita y una segunda amenaza que se puede superar
combatiendo o eludiendo por la ruta alternativa. El estado de heridas/munición
persiste entre ambos encuentros. Pendiente de playtest de balance y GPU real.
