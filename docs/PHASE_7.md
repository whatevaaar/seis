# SEIS — Fase 7: Cacería y extracción

## Motivación
El playtest del autor identifica dos problemas: El Traje no le obliga a
reaccionar, y el hotel termina antes de tener un loop de juego. Aumentar solo
el HP o el número de enemigos no resuelve ninguno. La presión debe venir de
perder una posición segura y tener que decidir cuándo exponerse/recargar.

## Combate
- Patrulla activa hacia recepción si no hay evidencia; búsqueda y persecución
  hacia la última observación si la hay. Candidatos alrededor de obstáculos,
  rutas A* con colisión y revisión de plan limitada por tiempo/posición.
- A media distancia detiene su ruta y prepara el disparo; en ráfagas cortas,
  con reposicionamiento a cobertura real y pausa de recarga tras seis tiros.
  La recarga/dry fire observados o escuchados provocan una aproximación más
  rápida y corta. No obtiene la posición oculta ni recarga por telepatía.
- Luz y distancia cambian probabilidad de acierto. La sombra ayuda, no convierte
  al jugador en invulnerable a corta distancia. LOS/contacto y gesto del arma
  siguen siendo requisitos ineludibles. Los fallos producen impactos contra
  geometría, sin daño ficticio a través de muros.
- Gira hacia la evidencia observada o su ruta; mesh, collider y sangre siguen
  la orientación. El cuerpo cae y queda en el escenario tras iniciar la segunda
  pelea (no hay ragdoll ni sombra SDF individual para el cadáver archivado).

## Misión: La última llamada
1. Entra y atraviesa recepción mientras el primer adversario se aproxima.
2. Registro opcional; seis cartuchos adicionales en el mueble de servicio.
3. Supera el duelo y recupera el expediente del mostrador de la derecha.
4. Una alarma de posición fija alerta a un segundo Traje, que viene de la
   zona trasera. Dos puertas y una separación longitudinal permiten cortar
   contacto, escapar por la izquierda o enfrentarse al perseguidor por la derecha.
5. Mantén E para abrir el cerrojo de la salida (1.25 s). Soltar, salir de alcance,
   recargar o recibir daño cancela el progreso; exige un nuevo input. No puedes
   disparar simultáneamente. La muerte reinicia toda la misión.
6. El final diferencia escapar con el perseguidor activo de eliminar a ambos.

Seis balas cargadas + seis de reserva inicialmente. La reserva se consume solo
al finalizar el asiento de cada bala; cerrar antes no pierde munición. El HUD
indica reserva y herida persistente. El stash es opcional y se recoge una vez.
Las dos interacciones físicas de luz siguen funcionando. Sin nuevas armas,
vida regenerativa ni sistemas de loot. Se amplía el capítulo existente; no
es una campaña ni dos duelos simultáneos. Audio conservado.

## Validación
- Pruebas de dominio: percepción, intención, selección de aproximación,
  reserva, cancelación de interacción, flags y recursos de un solo uso.
- Integración sobre el runtime real sin envío GPU: entrada con WASD, enemigo
  que se acerca/dispara y mata al jugador inactivo; LOS que cancela windup;
  aproximación durante recarga, disparos reales en poses de verificación,
  recogida de cartuchos, expediente bloqueado, alarma, cadáver archivado,
  huida con WASD por el otro flanco, apertura interrumpible, alternativa de
  vencer a ambos, reinicio.
- El caso inactivo reproducible murió en unos 17 s de simulación después de
  llegar a recepción; no es una métrica de dificultad universal. Un escape
  con un daño fue exitoso en un caso reproducible. Requiere playtest humano.
- Chromium permitió arrancar y observar frames de simulación, pero volvió a
  perder el dispositivo WebGPU de software. El gate visual/GPU física y audio
  permanecen pendientes.
