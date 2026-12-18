# SEIS — rediseño por fases

El objetivo es un western noir en interiores: seis balas, cada una importante.
El espacio y la luz crean decisiones de exposición, cobertura y recarga.
Priorizar una escena de prueba que funcione antes de multiplicar escenarios.

## Fase 1 — dirección visual (este PR)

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

## Fases siguientes — pendientes

- **2 / Recarga:** sustituir la barra rítmica por interacción manual,
  entrenable e interrumpible; feedback sonoro y gestual en cada operación,
  recarga parcial coherente, dificultad dependiente de la iluminación sin
  aleatoriedad punitiva.
- **3 / Duelo:** movimiento pesado con intención, cañonazos con contraste
  acústico y visual, cobertura que marca el ritmo, enemigo que telegrafía y
  toma decisiones por percepción en lugar de conocer el estado interno.
- **4 / Light gameplay:** medir y afinar visibilidad recíproca, coste de
  manipular el arma en la penumbra, opciones de diseño de escena.
- **5 / Vertical slice narrativo:** extraer configuración de encuentros,
  objetivos, disparadores, diálogo/monólogo, persistencia mínima y ritmo
  de revelaciones. Probar una historia breve jugable antes de construir campaña.

No introducir un motor nuevo sin medir primero el coste y los límites reales
del pipeline WebGPU actual. Cada fase debe conservar los tests, regenerar
index.html y probarse en el navegador.
