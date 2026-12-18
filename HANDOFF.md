# SEIS — Handoff / Dev Brief (Vertical Slice)

> Documento histórico del prototipo. Ver [rediseño por fases](docs/REDESIGN_PHASES.md) para la nueva dirección.

> **Codename provisional: SEIS** (seis balas = el juego entero).
> Un FPS 100% web, estética Sin City, donde el tambor del revólver *es* la mecánica.
> Este documento es a la vez la biblia de diseño y el prompt de desarrollo del vertical slice.

---

## 0. Pitch en una línea

Un peso pesado en un duelo a muerte dentro de un callejón noir en blanco y negro absoluto, armado con un solo revólver de seis balas. La sangre es el único color que existe — y se queda. No eres un dios: 2-3 tiros te matan. Ganas leyendo la pelea, no spameando el gatillo.

---

## 1. El villano de diseño (qué estamos matando)

El FPS moderno realista: café-gris, regenerar-vida-tras-cubierta, cargadores infinitos, mil menús, spray-and-pray. **SEIS es lo opuesto.** Sucesor espiritual de DOOM en filosofía (combate crudo, de skill, sin grasa), pero con un giro propio: no power fantasy de dios imparable, sino **duelo de peso pesado donde el impacto duele.**

Regla de oro para cualquier decisión de diseño: **si huele a "grasa" de FPS moderno, fuera.** Sin regen de vida. Sin snap-to-cover. Sin HUD saturado. Sin stats que recargan por ti.

---

## 2. Núcleo de diseño (DECISIONES CERRADAS — no re-litigar)

| Pilar | Decisión |
|---|---|
| **Fantasía** | Peso pesado en un duelo a muerte. No imparable. El impacto duele. |
| **Arma** | UN revólver. Seis balas. Cada tiro es una decisión, un cañonazo. Sin spray. |
| **Mecánica central** | **La recarga.** Activa, manual, bala por bala, cancelable, con velocidad dependiente del skill del jugador (estilo input de stratagem de Helldivers 2). Es el filo del cuchillo. |
| **Enemigo** | **El Traje** — un solo enemigo, pulido al hueso. Espejo hitscan que juega el mismo juego: se expone para pegarte, usa geometría, y **castiga tu recarga.** |
| **Estructura** | **El pasillo noir.** Avanzas por un corredor/callejón, encuentros cortos y letales, ritmo de película. |
| **Cobertura** | **Posicional, no mecánica.** Geometría que rompe línea de visión. Destruible. SIN regen, SIN snap. Sirve para recargar seguro o apostar a la intemperie. |
| **Vida** | 2-3 impactos y mueres. No regenera. (Si hay pickups, se recogen del nivel — opcional, fuera del slice.) |
| **Arte** | Blanco y negro absoluto, alto contraste, luz dura, sombra dura. **La sangre es el ÚNICO color.** Se acumula y se queda: pintas el mundo de rojo con violencia. |

---

## 3. La mecánica central, a detalle: EL TAMBOR

El bucle completo del juego, sin grasa:

```
Disparas  →  cuentas tus balas  →  decides CUÁNDO comprometerte a recargar
   →  ese momento de recarga es el filo: estás vendido
   →  rompes línea de visión para recargar seguro... o apuestas a la intemperie
```

- **6 recámaras.** Cada bala tira a El Traje (daño alto, simétrico).
- **El revólver pesa:** patea fuerte, el cañón se levanta, lo bajas con esfuerzo. Cadencia lenta y deliberada. No hay forma de "spamear".
- **Recarga = acción de skill:** bala por bala, cada una es un input con timing. Clavas el ritmo → recarga fluida y rápida. Titubeas → se traba, pierdes tiempo, quedas expuesto. La velocidad **depende del jugador, no de una stat.**
- **Cancelable:** en cualquier momento abortas la recarga para disparar lo que ya cargaste. Dilema constante: "¿una bala más, o ya tiro?"
- (Forma del input a decidir en construcción: flick del mouse por bala / ritmo de clicks / tecla por bala. Principio invariable: **ejecución manual, recompensa al que practica.**)

---

## 4. El Traje (enemigo único, "kill or be killed")

Juega el MISMO juego que el jugador. Es un espejo, no un saco de vida.

- **Simétrico:** hitscan, pocos tiros te matan, pocos tiros lo matan.
- **Lee tu recarga:** detecta cuando estás recargando/vacío y **presiona justo ahí.** Es el que te mata en tu peor momento.
- **Usa geometría:** se asoma, dispara, se cubre. No corre a lo tonto a campo abierto.
- **Tiene el mismo dilema:** debe exponerse para pegarte → hay *huecos* que un jugador listo lee y explota.
- Ganar = leerlo mejor de lo que él te lee.

IA mínima viable para el slice: máquina de estados — `Acechar (tras cobertura) → Asomar/Disparar → Reposicionar → Castigar-recarga`. El "entiende la dinámica" se logra con: (a) peek-and-shoot con timing humano, (b) un trigger que lo hace agresivo cuando el jugador está en estado de recarga o con tambor vacío, (c) uso de la geometría para romper LOS.

---

## 5. Arte y la sangre como mecánica poética

- **B&N absoluto.** Render monocromático de alto contraste. Luz dura, sombra dura, siluetas. La **silueta lo es todo** — El Traje (figura con sombrero) debe leerse en una fracción de segundo.
- **La sangre es el único color que existe, y se queda.** Impactos, salpicaduras, escombros manchados → se acumulan sobre el callejón blanco/negro. Al final de un encuentro, el lugar *cuenta la historia* de lo que hiciste. El rojo **se gana**, nunca es gratis.
- **Destrucción = decoración** (no mecánica): impactos de bala, cobertura que se despedaza, salpicaduras. No necesita simulación física real — decals + chunks pre-fracturados + partículas estilizadas bastan.
- El acento de color (rojo) y la decoración destructiva son **la misma capa visual**: el nivel es un lienzo blanco que pintas de rojo.

---

## 6. Alcance del VERTICAL SLICE (la primera meta)

**Objetivo:** probar que el concepto vive, con alta calidad en lo esencial. NO es el juego completo.

Incluye:
1. **Un** pasillo/callejón noir jugable (corto, con geometría de cobertura posicional).
2. Controlador en primera persona con **peso** (inercia, sway de cámara, no flota).
3. **El revólver** sintiéndose perfecto: peso, retroceso, cadencia lenta, y la **recarga activa/manual/cancelable/skill-based** funcionando de verdad.
4. **Un** El Traje de verdad peligroso: hitscan simétrico + IA que castiga la recarga + uso de cobertura.
5. **Vida 2-3 impactos**, sin regen. Muerte y reinicio limpio.
6. **Sangre que pinta y se queda** + cobertura destruible (decoración).
7. Render **B&N alto contraste**, luz/sombra dura, silueta legible.

NO incluye (fuera de alcance del slice): arsenal múltiple, varios tipos de enemigo, campaña/niveles, menús/progresión, audio final, pickups de vida.

**Criterio de éxito:** un pasillo donde matar a *un* Traje se siente tenso, pesado y satisfactorio; donde la recarga da miedo y recompensa el skill; y donde al terminar, el callejón quedó pintado de rojo. Si eso se siente increíble, el concepto está probado.

---

## 7. Enfoque técnico (100% web, alta calidad)

- **Plataforma:** navegador, **WebGPU**, un único `index.html` autocontenido, todo **procedural** (sin motores tipo Three.js/Babylon, sin archivos de texturas/modelos). B&N monocromático es un *cheat code* para render procedural: no necesitas artistas ni assets.
- **Por qué es factible con alta calidad:** la estética elegida (B&N, siluetas, luz dura) sale genial 100% procedural. El reto real es el *game feel* (peso, recarga, IA del Traje), que se afina por iteración.
- **Lo más caro / a vigilar:** destrucción → mantenerla como **decoración estilizada** (decals/chunks/partículas), NO simulación física real. Eso mantiene el presupuesto bajo control.
- **Posible pipeline interno:** el substrato de render procedural (callejón noir, luz/sombra dura, B&N) encaja con las skills `scene-spec` → `scene-build` → `scene-verify`. La **lógica de juego** (controlador FPS, recarga, hitscan, IA del Traje, vida, sangre persistente, cobertura destruible) se construye encima. Evaluar si se parte así o se hace todo en un build de juego dedicado.

---

## 8. Prompt de desarrollo (listo para arrancar el build)

> Construye el **vertical slice de SEIS**: un FPS 100% web en un único `index.html` autocontenido con WebGPU, todo procedural, sin motores ni assets.
>
> **Escena:** un callejón noir corto en **blanco y negro absoluto**, alto contraste, luz dura y sombra dura, con geometría de cobertura (columnas, marcos de puerta, mesas/cajas volteadas) que rompe línea de visión. Estética Sin City.
>
> **Jugador:** controlador en primera persona con **peso** — inercia en el movimiento, sway de cámara, nada de flotar. Aguanta **2-3 impactos** y muere (sin regeneración de vida). Muerte → reinicio limpio del encuentro.
>
> **Arma — un revólver de 6 balas:**
> - Disparo pesado: retroceso fuerte, el cañón se levanta y hay que bajarlo, cadencia lenta y deliberada, imposible de spamear. Hitscan, daño alto.
> - **Recarga activa, manual, bala por bala:** cada bala es un input con timing; ejecutarlo limpio = recarga rápida y fluida, titubear = se traba y pierdes tiempo. La velocidad depende del skill del jugador, no de una stat. **Cancelable** en cualquier momento para disparar lo ya cargado.
>
> **Enemigo — un solo "El Traje":** silueta noir con sombrero, legible al instante. Hitscan simétrico (pocos tiros matan a cualquiera). IA de máquina de estados: acecha tras cobertura, se asoma y dispara con timing, reposiciona, y **se vuelve agresivo cuando detecta que el jugador está recargando o con el tambor vacío** (castiga tu peor momento). Usa la geometría para romper línea de visión.
>
> **Cobertura:** posicional, no mecánica — sin snap, sin botón de cubrirse. Es geometría destruible (decoración): se despedaza a balazos.
>
> **Sangre y destrucción:** la **sangre es el único color** del juego (todo lo demás es B&N). Impactos, salpicaduras y escombros se **acumulan y se quedan** sobre el callejón: el jugador pinta el nivel de rojo con la violencia. Destrucción estilizada (decals + chunks + partículas), NO simulación física real.
>
> **Criterio de calidad:** que matar a *un* Traje se sienta tenso, pesado y satisfactorio; que la recarga dé miedo y premie el skill; que al final el callejón quede pintado de rojo. Cero grasa de FPS moderno: sin regen de vida, sin HUD saturado, sin cargadores infinitos.

---

## 9. Afinaciones pendientes (decidir durante construcción)

- **Forma exacta del input de recarga:** ~~abierto~~ → **DECIDIDO (default del slice, afinable):** ritmo/timing por bala. Al iniciar recarga (R), el tambor se abre; por cada recámara un marcador barre una zona y hay que dar input en el *sweet spot*. Perfecto → la bala se asienta al instante y encadena a la siguiente (flujo rápido para el experto). Dentro de tolerancia → se asienta con retraso. Fallo → se traba, penalización breve, reintentar esa recámara. **Cancelable:** disparar cierra el tambor de golpe y tira lo que haya cargado (p.ej. 3 de 6). Un maestro encadena seis perfectos en un movimiento fluido; un novato titubea. Params afinables: ancho del sweet spot, velocidad del barrido, penalización de traba. (Principio fijo: ejecución manual, recompensa al que practica.)
- **Vida exacta:** ¿2 o 3 impactos? Probar cuál da mejor tensión.
- **Forma del input de disparo y curva de retroceso** (cuánto sube el cañón, cuánto cuesta bajarlo).
- **Nombre final** (SEIS es provisional).
- **Audio** (fuera del slice, pero el peso del revólver pide un sonido brutal).

---

## 10. Proceso de desarrollo

- **Claude actúa como PM**, no escribe el código directamente. Despacha **agentes Opus** para el desarrollo y mantiene este handoff como fuente de verdad.
- **NO se usan las skills `scene-*`** (orientadas a escenas volables, no a un juego con lógica).
- Orden de ataque elegido: **game feel primero** (controlador con peso + revólver + recarga) porque es el corazón y el mayor riesgo. El Traje (IA) va después, encima de una base que ya se siente bien.

## 11. Estado

- [x] Núcleo de diseño cerrado (sección 2)
- [x] Prompt de desarrollo listo (sección 8)
- [x] Input de recarga decidido (sección 9)
- [x] **Build #1 — game-feel core** — ENTREGADO (`index.html`, 59 KB, WebGPU, autocontenido). Pendiente playtest humano.
- [x] **Build #2 — El Traje + cierre del loop de combate** — ENTREGADO y validado (sintaxis limpia, sin dañar código existente). Vertical slice ARMADO ENTERO.
- [x] **Playtest humano del slice completo** — hecho. Notas recabadas (ver sección 13).
- [ ] **Refinamiento post-playtest #1** (ver sección 13) — en marcha por agentes Opus en secuencia.
- [ ] **Pase de afinación FINAL** (constantes de recarga, retroceso, peso, timing de IA) — *después del refinamiento visual + de combate.*

## 13. Refinamiento post-playtest #1 (notas del usuario + decisiones)

Notas crudas del usuario tras jugar el slice completo:
1. **Muy oscuro, sin contraste Sin City** — gris lodo (culpa del piso de ambiente que metimos para salir del bug negro). El Traje casi no se ve (sin separación figura-fondo).
2. **El Traje aguanta demasiadas balas** + **sin indicador de que te dispararon** (feedback de daño invisible) + **la sangre pinta donde sea** (incluso impactos en pared).
3. **Todo muy blocky** — feel de mod de Roblox. No queremos alta fidelidad, pero sí intención.
4. **Nada de mezcla español-inglés** — todo texto legible en español.
5. **El personaje "rebota" al moverse** (head-bob fuerte) — feel Minecraft. Movimiento continuo, suave, pesado.

**Decisiones de dirección (usuario):**
- **Registro visual: PAPEL BLANCO / TINTA NEGRA.** Mundo dominante blanco (papel/sobreexpuesto), formas y sombras como tinta negra. La sangre roja revienta sobre blanco.
- **Post-proceso de novela gráfica: SÍ** — umbral casi binario + grano de película + halftone en medios tonos. Vende el look y disfraza lo blocky.
- **Captura para el director de arte: un agente intenta automatizar** (headless Chrome + WebGPU). **Fallback:** si falla/sale negro, el usuario toma las capturas.
- **La sangre SÓLO sale de carne** (El Traje, jugador). Impactos en ambiente = marcas monocromas (astillas/polvo/chispas). Protege el "el rojo se gana".

**Plan de delegación (secuencial — archivo monolítico, no editar en paralelo):**
- **Agente A — Overhaul visual:** registro blanco/tinta + post-proceso (umbral duro + grano + halftone, preservando el rojo) + de-block de geometría/set-dressing + mejor silueta de El Traje + separación figura-fondo.
- **Agente B — Combate + movimiento + texto:** HP El Traje 2-3, feedback de daño brutal (flash rojo fuerte + direccional), sangre sólo de carne; de-bob + movimiento pesado/suave; todo el texto a español.
- **Loop de verificación:** agente captura el build nuevo → director de arte Opus (experto novela gráfica/noir) lee las imágenes y escribe spec de corrección → agente dev aplica. Repetir si hace falta.
- **Luego:** pase de afinación final de constantes (recarga/retroceso/IA).

**Avance:**
- **2026-12-17 — Agente A (overhaul visual) ENTREGADO.** Nuevo pipeline: escena → offscreen `rgba16float` (`sceneTex`) → pase fullscreen de tinta. Mundo papel blanco (albedos 0.70–0.95), El Traje tinta negra. Post: umbral `INK_THRESHOLD`+banda halftone `HALFTONE_SCALE`+grano `GRAIN_AMOUNT` determinista (sin Math.random). **Sangre preservada** vía croma (`CHROMA_GATE`/`BLOOD_FLOOR`). El Traje rehecho (figura noir cónica, ala de sombrero) + rim blanco figura-fondo. Set-dressing noir (todo `collide=false`). 13 constantes en bloque `ART` arriba: `WHITE_POINT .58`, `BLACK_POINT .20`, `AMBIENT .46`, `RIM_STRENGTH .85`, `INK_THRESHOLD .52`, `INK_BAND_WIDTH .14`, `HALFTONE_SCALE 150`, `GRAIN_AMOUNT .045`, `CHROMA_GATE .085`, `BLOOD_FLOOR .03`, etc. Guardas contra todo-blanco/todo-negro. Parsea limpio, feel/lógica sin tocar. **No corrido en GPU** — por confirmar: nivel de umbral, escala halftone, extremidad B/N, supervivencia sangre, legibilidad Traje.
- **2026-12-17 — Agente B (combate + movimiento + texto) ENTREGADO.** `TRAJE_HP` 3 (tunable), impactos registran + feedback al pegarle (`traje.flinch` 0.26s stagger + `spawnFleshImpact` rojo). Daño al jugador: viñeta roja más fuerte + **indicador direccional** `#dmgdir` (cuña roja apunta al tirador vía `dmgDirAngle`) + hit-react. **Sangre sólo de carne:** `spawnFleshImpact` (rojo, seed≥0) vs `spawnEnvImpact` (gris, seed<0); el shader de decal lee `seed<0` → gris croma 0 → el post de tinta no lo colorea. Movimiento: `BOB_FREQ` 2.05→1.15, `BOB_AMP_V` .055→.008 (mató el pogo), `BOB_AMP_H` .045→.028 (sway de peso), quitado el doblado de frecuencia vertical, landing impact conservado. Texto a español (menú, botón ENTRAR AL CALLEJÓN, controles, flashMsg: SE TRABÓ/CARGADO/ESTÁS MUERTO/EL TRAJE CAYÓ/RECARGA EL CALLEJÓN; overlay debug en inglés). Parsea limpio, sistema visual sin daño. **No corrido en GPU.** Candidatos de afinación final: `TRAJE_HP`, intensidad del flash, magnitud del flinch, tamaño del arco direccional, amplitudes de bob.
- **Despachado agente de captura** (intento automatizado WebGPU headful → PNGs en `shots/` para el director de arte). Fallback: si falla, capturas del usuario.
- **2026-12-17 — CAPTURA ENCONTRÓ BUG CRÍTICO (no fue fallo de tooling).** El pipeline del mundo **no compila en Dawn (Chrome/Edge)**: `textureSampleCompare must only be called from uniform control flow` en `shadow()` de `worldWGSL` — hay un `return` temprano no-uniforme antes del sample. Invalida todo el render del mundo → **pantalla negra salvo HUD.** Introducido por el overhaul visual (Agente A). El tooling funcionó: node v24, Playwright ok, `navigator.gpu=true`, adapter válido, pointer lock, inputs — confirmado en Edge y Chromium bundled (mismo error). Las 6 PNG en `shots/` salieron negras (media RGB ≈ 0.6/255). **Arnés de captura listo y probado en `C:\Users\emili\Código\seis\.capture\capture.mjs`** — maneja el juego bien; tras el fix funciona tal cual.
- **GANANCIA DE PROCESO:** ahora tenemos **verificación en GPU real** vía el arnés de captura. Los agentes ya no dependen sólo de chequeo estático de sintaxis (que no detecta errores de compilación WGSL ni resultado negro). **Todo pase visual futuro debe correr el arnés y mirar los PNG antes de darse por bueno.**
- **Despachado agente de fix WGSL + verificación por captura** (arreglar `shadow()` → `textureSampleCompareLevel`; correr arnés; confirmar mundo no-negro; producir shots).
- **2026-12-17 — FIX WGSL ENTREGADO Y VERIFICADO EN GPU.** `shadow()` → `textureSampleCompareLevel` (no exige control uniforme). Sin otras violaciones WGSL. Arnés corrido en Edge real: `PIPELINE_ERRORS: []`, PNG de 17KB (negro) → 250-312KB (contenido). **Mundo renderiza.** Primera mirada real en GPU (agente + PM vieron las capturas).
- **2026-12-17 — VEREDICTO VISUAL (PM vio shots):** el registro papel/tinta llegó (80-88% blanco) PERO **se ve como estática/ruido, no como Sin City.** Halftone + umbral duro aplicado a TODA superficie + geometría fina + ruido de luz → dither de alta frecuencia (rayas verticales, zebra), cero planos limpios, cero profundidad legible, sin arquitectura. El Traje de cerca = blob negro sin forma. Sangre roja no confirmada (no registró rojo en captura). **Dirección correcta, ejecución del post mal.** Target real Sin City: grandes áreas PLANAS de blanco/negro puro, contornos limpios, formas audaces; halftone como ACENTO ocasional, no textura global. Probable arreglo: estrechar/gatear el halftone a zonas de gradiente, suavizar/antialias antes del umbral, reducir densidad de set-dressing que aliasa, y un pase de CONTORNO (línea de tinta en bordes) para legibilidad de novela gráfica. El Traje necesita forma interna + rim limpio.
- **Despachado agente director de arte en LOOP con el arnés** (mira shots → ajusta post/ART/geometría → re-captura → repite hasta callejón noir legible; confirmar sangre roja; no tocar feel/gameplay).
- **2026-12-17 — DIRECTOR DE ARTE: 5 ciclos, callejón noir LEGIBLE (verificado en GPU, PM vio shots).** Diagnóstico original: luminancia saturada de ruido de alta frecuencia + umbral duro → estática global. Arreglos: `INK_BAND_WIDTH` .14→.030, `HALFTONE_SCALE` 150→90, quitado grain per-pixel del world shader, reducido `vnoise` de superficies (albedos casi planos), **pre-blur 9-tap de luminancia antes del umbral** + **pase de contorno de tinta Sobel** (`EDGE_STRENGTH/THRESH/SOFT`), modelo de luz bimodal (`AMBIENT` .50→.28, `lit=amb+ndl*hardShadow*1.25`), rim de figura reforzado (`RIM_STRENGTH .95`, `RIM_POWER 3.0`). Sangre roja CONFIRMADA sobreviviendo al post (`CHROMA_GATE .085`/`BLOOD_FLOOR .03`). Constantes ART finales en el bloque arriba. Hook de verificación `window.__noir_dbg` (sólo captura, no toca gameplay, puede quedarse). **Verdicto PM:** gran salto de estática→noir legible; débil: figura apretada en close-up, medio plano algo mecánico/busy, `04-wall` muy vacío. Refinamientos, no fallas.
- **GATE ACTUAL: PLAYTEST DEL USUARIO del build arreglado+repintado.** Es la primera vez que el juego RENDERIZA para el usuario (antes negro en Dawn). Sólo el humano puede juzgar: el look EN MOVIMIENTO, El Traje EN COMBATE real (agachado tras cobertura, no la pose montada — su rim/silueta sin verificar en pelea), y TODO el feel (recarga, retroceso, peso, daño). Sus notas alimentan el **pase de afinación final** (constantes de recarga/retroceso/IA + `TRAJE_HP` 2vs3 + intensidad de flash + amplitud de bob + nudges de arte).
- **ACTIVOS DE PROCESO:** arnés de captura GPU en `.capture\capture.mjs` (verificación visual real, reusar en cada pase visual). Carpeta `shots\` con capturas de referencia.
- **2026-12-17 — PLAYTEST #2 (usuario):** "se ve más llamativo pero sigue difícil de leer; **no se ve el arma ni el Traje.**" → (1) BUG: el revólver first-person no renderiza (regresión del offscreen/post — el pase del arma dejó de componerse en el target). (2) El Traje no se lee EN COMBATE (agachado tras cobertura + compite con masas negras; el rim no lo rescata en pelea real). (3) Legibilidad en movimiento aún mala (llamativo en foto fija ≠ jugable). **ERROR DE PROCESO detectado:** el loop del director de arte verificó con poses MONTADAS (`__noir_dbg`: Traje iluminado, sin cobertura) → halagó el resultado. **Corrección: verificar SIEMPRE desde framing de juego real** (spawn + avance + engagement real), nunca poses montadas.
- **Despachado agente de legibilidad + fix de arma** (loop con arnés desde poses de juego real): arreglar render del revólver (ancla del jugador, siempre visible); garantizar que El Traje y el arma sean SIEMPRE legibles (contorno/rim limpio sobre cualquier fondo); bajar el ruido/busy del ambiente para legibilidad en movimiento; NO tocar feel/timing. Priorizar jugabilidad sobre foto fija.
- **2026-12-17 — ENTREGADO (5 ciclos, framing de juego real).** **ARMA ARREGLADA:** causa = gunmetal oscuro aplastado a negro por el post, sobre pilar negro → invisible. Fix: pase dedicado del arma DESPUÉS del post + **contorno blanco de hull invertido** (shell front-culled empujado por normales). Misma técnica de outline para El Traje (`sceneData[42]=0.045`). Simplificado set-dressing (quitó marcos de ventana, bajantes, barandal de escalera, letreros, moldura media; vigas cada 12u; recesos de puerta en vez de mullions). Arnés reescrito a framing de juego real (A-spawn, B-walk, C/D-combat con peek genuino `trajeLean>0.5 && trajeCanSee`, E-gun). Sin `PIPELINE_ERRORS`. Feel/timing sin tocar.
- **VERDICTO PM (vio A-spawn, C-combat, E-gun):** arma AHORA VISIBLE ✓, espacio más limpio ✓. PERO **El Traje SIGUE sin leerse en combate** — en la pose de peek genuino es un amasijo de masas negras, no una figura. **El agente se sobrevendió.** **Diagnóstico estratégico (raíz):** el ambiente tiene demasiados RELLENOS NEGROS MACIZOS (techos/cobertura/pilares) y El Traje también es negro macizo → **negro-sobre-negro se funde**; el contorno blanco sólo salva donde bordea blanco. Sin City registro blanco real = **mayormente BLANCO con línea de tinta delgada**; el negro macizo grande se reserva para la FIGURA (y sombra focal). **Fix propuesto:** voltear el ambiente a blanco-dominante con contornos de tinta (Sobel ya existe), eliminar los rellenos negros grandes del set, y dejar a El Traje + arma como los ÚNICOS negros macizos → el enemigo revienta en cualquier encuadre. No cambia la dirección (sigue papel/tinta/halftone), corrige DÓNDE vive el negro. **Pendiente: confirmar con el usuario antes del pase.**
- **2026-12-17 — Usuario APROBÓ el pase estratégico.** Despachado: ambiente blanco-dominante con sólo línea de tinta (sin rellenos negros macizos); El Traje + arma = únicos negros macizos grandes → enemigo pop en cualquier encuadre. Criterio de éxito binario: ubicar a El Traje al instante en la captura de combate real. No toca feel/timing. Sigue papel/tinta/halftone.
- **2026-12-17 — PASE ESTRATÉGICO ENTREGADO Y VERIFICADO (PM vio F-combat-front + A-spawn). ✓ EL LOOK LLEGÓ.** Implementación: **máscara de negro privilegiado vía canal alpha** del target offscreen (world shader escribe `alpha=isFigure`: 1.0 para mats de El Traje 4/5, 0.0 para ambiente 0-3). Dos modelos de luz: ambiente remapeado a banda clara `[ENV_FLOOR=0.62..1.0]` (nunca llega a negro macizo, forma por contorno Sobel + perspectiva), figura queda negro ink con rim. Post: `bw=mix(bwEnv,bwFig,figMask)` con figMask dilatada 1px; sin halftone en la figura (leía speckle). `EDGE_THRESH` 0.22→0.16. Fix WGSL: `priv` es reservada en Dawn → `figMask`. Sin `PIPELINE_ERRORS`. **Resultado real:** ambiente = cuarto noir en line-art de tinta sobre papel blanco; El Traje = figura negra maciza que POP al instante (único negro grande); arma legible; sangre roja preservada; profundidad conservada. Hero shot: `shots\F-combat-front.png`. 2 ciclos. Feel/timing sin tocar.
- **PULIDOS MENORES PENDIENTES (no bloqueantes):** (a) sombrero de El Traje = disco plano ancho, "OVNI" — rehacer geometría a fedora real; (b) contorno del arma aliased/blocky + mesh del revólver es caja procedural — suavizar/detallar; (c) harness: el driver avanza de más y a veces deja a El Traje detrás de cámara en C/D — confiar en F-combat-front; afinar para parar al ver peek frontal.
- **GATE ACTUAL: PLAYTEST HOLÍSTICO DEL USUARIO.** El visual ya no estorba → por fin se puede juzgar el JUEGO en movimiento. Sus notas + los pulidos menores alimentan el **PASE DE AFINACIÓN FINAL consolidado** (feel: recarga/retroceso/peso/IA/HP + pulido visual: sombrero, arma).

## 14. INFLEXIÓN — de prototipo a proyecto (playtest #3)

El concepto y el look base están probados. Pasamos a proyecto real: repo, multi-archivo + build + tests, y un motor de luz. Decisión del usuario.

**Notas del playtest #3 (backlog):**
- a) Revólver y Traje no tienen el look/feel correcto → arte dedicado (fedora real, revólver real).
- b) Mucha UI difícil de leer por el fondo blanco → rework de UI (texto oscuro/contraste/posición).
- c) Geometría a la que le faltan bordes de tinta → asegurar contorno Sobel en TODA la geo.
- d) Ya no hay sombra, todo es luz → lo resuelve el **motor de luz** (el pase blanco-dominante mató la sombra).
- e) El Traje es un maniquí con movimiento: no se le ve agacharse ni disparar → pose de cobertura visible, arma + fogonazo al disparar, lean legible (visual + legibilidad, NO tocar timing de IA).
- f) Las manchas de sangre flotan en el aire (no se pegan a la figura) y delatan que el **hitbox no es preciso** → sangre pegada a la figura + fix de precisión del collider vs malla visible.

**Plan de fases (decidido con el usuario):**
- **Fase 1 — Fundación del repo (NOW, bajo riesgo):** git init, LICENSE GPL-3.0 (Emiliano Hidalgo <emilianohidalgo314@gmail.com>, 2026), README en español, .gitignore, **commit baseline del estado actual que funciona** antes de migrar.
- **Fase 2 — Migración multi-archivo (medio riesgo):** `src/` modular + shaders `.wgsl`, bundler esbuild (puede emitir single-file distribuible), capa de tests: arnés de captura = gate de regresión visual + smoke de compilación WGSL + unit tests (recarga, hitscan). Comportamiento idéntico, verificado por arnés.
- **Fase 3 — Motor de luz (la gran apuesta):** sombras ray-marched contra SDF de la escena (penumbra suave, sombras largas, figura proyecta sombra) + key direccional + reintroducir oscuridad focal dramática. "Luz = lo más importante después del gameplay."
- **Fase 4 — Pulido visual + legibilidad (post-migración):** backlog a/b/c/e/f + sombrero fedora + revólver real + UI.
- **Fase 5 — Consulta de diseño de cómic (NOW, en paralelo, research):** cómo acercarnos al look Sin City/novela gráfica (grano, texturas, cross-hatching, tinta variable) → `ART_DIRECTION.md` que alimenta fases 3-4.

**Despachado NOW (paralelo, sin conflicto):** Fase 1 (fundación repo) + Fase 5 (consulta de diseño). Fase 2/3/4 en secuencia después. **Pendiente del usuario:** ambición del motor de luz.

**Avance:**
- **2026-12-17 — Fase 1 COMPLETA.** `git init` (branch `master`), LICENSE GPL-3.0 verbatim, README español, `.gitignore`. Commit baseline `492f7c0` "Initial commit: SEIS vertical slice (single-file WebGPU prototype)" (6 archivos: HANDOFF, index.html, LICENSE, README, .gitignore, .capture/capture.mjs). Sin remote/push. Nota: 3 scripts-sonda viejos (`.capture/probe*.mjs`, `sample.mjs`) sin trackear → mandar a .gitignore en la migración.
- **2026-12-17 — Motor de luz: usuario eligió SDF COMPLETO (ray-march).** Fase 3 = módulo de luz dedicado: sombras suaves marchadas contra SDF de la escena, penumbra real, figura/columnas proyectan sombra larga, key direccional + oscuridad focal dramática.
- **2026-12-17 — Despachada Fase 2 (migración multi-archivo).** Reestructurar single-file → `src/` modular + shaders `.wgsl` + build esbuild (emite single-file distribuible) + capa de tests (arnés = gate de regresión visual + smoke WGSL + unit tests recarga/hitscan). **Comportamiento IDÉNTICO** verificado contra el baseline con el arnés. Nuevo commit.
- **2026-12-17 — Fase 5 (consulta de diseño) ENTREGADA: `ART_DIRECTION.md` (32KB, completo).** Diagnóstico: lee como CAD, no como página entintada (línea uniforme, sin masa negra/sombra, sin textura tonal). Principio: mundo blanco, negro macizo SÓLO para figura + sombras autorizadas; regla de oro: **negro-figura y negro-sombra nunca se tocan sin línea blanca entre medio.** Prioridades: P0 chiaroscuro (motor SDF: key rasante, sombras largas, figura proyecta sombra, pozos focales, haz blanco) + tinta de ancho variable (profundidad+normales, arregla bordes faltantes §14c). P1 rediseño El Traje (fedora real + marcas blancas de espacio negativo + destellos de ojos) y revólver (silueta real + tinta + fogonazo blanco). P2 cross-hatching sólo en banda de caída de sombra. P3 grano como barniz final sutil (fibra papel + grano película ≤4% + sangrado 1px — NO ruido global). P3 disciplina del rojo. El doc alimenta Fases 3 y 4.
- **2026-12-17 — Subagentes toparon LÍMITE DE SESIÓN (~2:40pm CDMX).** Migración #1 NO empezó (sólo leyó/corrió baseline antes de morir) → `index.html` intacto, sin `src/`, nada roto; baseline `492f7c0` a salvo. Consulta de diseño SÍ terminó (ART_DIRECTION.md escrito antes de morir). A las 14:47 (>reset) **re-despachada la migración.** Pendiente de commit/housekeeping: `.capture/probe*.mjs`+`sample.mjs` (gitignore) y `ART_DIRECTION.md` (trackear) — se hace en la migración o cuando el usuario pida commit.
- **2026-12-17 — Fase 2 (migración) COMPLETA Y VERIFICADA. Commit `993a93d`.** Estructura: `src/main.js` (composition root), `src/config/constants.js` (T + ART), `src/renderer/math.js`, `src/game/reload.js` + `src/game/rayBox.js` (PUROS, testeables), `src/shaders/*` (módulos template `.js` que interpolan ART), `src/shell.html`, `scripts/build.mjs` (esbuild → `index.html` autocontenido 57.5KB), `tests/*` (node:test, **19 pasan**). `src/` = fuente de verdad; `index.html` = artefacto build commiteado (minificado). Scripts: `npm run build` / `npm test` / `npm run capture`. Arnés confirmó render idéntico al baseline (sin PIPELINE_ERRORS, enemigo pop, arma visible). Cero cambios de gameplay/feel. **WORKFLOW NUEVO: los agentes editan `src/` y corren `npm run build`, NO editan `index.html` a mano.** `ART_DIRECTION.md` + HANDOFF commiteados; scaffolding `.capture` y `node_modules/` gitignored.
- **2026-12-17 — Despachada Fase 3 (motor de luz SDF).** Implementa ART_DIRECTION §2: SDF de la escena (planos+cajas, El Traje como primitiva dinámica), ray-march de sombra desde key duro rasante → sombras largas nítidas, figura proyecta sombra real, pozos de negro focal al fondo/tras cobertura (banda bwEnv autorizada), haz de luz blanco, highlights reventados. **Regla de oro:** negro-figura y negro-sombra nunca se tocan sin línea blanca (el rim de la figura siempre separa → nunca perder al enemigo). Loop con arnés. Edita `src/`, rebuild, verifica, commit. No toca feel.
- [ ] Verificación visual + perf

## 12. Build log (decisiones de PM + entregas de agentes)

- **2026-12-17** — Decidido input de recarga (ritmo/timing por bala, cancelable). Despachado agente Opus para Build #1 (game-feel core). Entregable: `index.html` autocontenido WebGPU. Sin IA todavía — target dummy estático como placeholder de El Traje para sentir disparo + sangre.
- **2026-12-17** — **Build #1 entregado.** `index.html` 59 KB, WebGPU, procedural, cero allocs por frame. Controles: WASD mover · mouse ver · Shift sprint · Space saltar · Click izq disparar · R recargar (click izq / F en el beat por bala) · Click der cancelar y tirar lo cargado · Enter reiniciar (limpia sangre). Constantes de afinación agrupadas arriba (bloque `T`): recarga (`RL_SWEEP_TIME`, `RL_SWEET_WIDTH`, `RL_SWEET_CENTER`, `RL_TOLERANCE`, `RL_PERFECT_CHAIN`, `RL_SEAT_DELAY`, `RL_JAM_PENALTY`), peso (`MOVE_ACCEL`, `GROUND_FRICTION`, `GRAVITY`), retroceso (`RECOIL_PITCH`, `RECOIL_RECOVER`, `WEAPON_RISE`, `FIRE_COOLDOWN`). Render: shadow pass 2048² PCF casi-binaria (contraste Sin City) + pass de arma con depth propio. Sangre = ring buffer 512 slots, persistente. Banda verde visible = ventana perfecta; tolerancia oculta a propósito (se aprende el beat). **No corrido en GPU por el agente** — syntax/buffers/WGSL verificados estáticamente; el *feel* necesita playtest humano. HP del jugador stubbed (nada dispara de vuelta aún).
- **PENDIENTE playtest del usuario** antes de decidir: pase de afinación de constantes vs. arrancar Build #2 (El Traje). La IA del Traje castiga la recarga, así que conviene que la recarga ya se sienta bien antes de construir al enemigo encima.
- **2026-12-17** — **BUG reportado en playtest:** mundo 3D 100% negro. Menú + HUD (mira/instrucciones, overlays DOM) sí dibujan; consola sin errores; WebGPU inicializó (sin pantalla de fallback). → síntoma de matemática de sombreado/cámara, no de arranque. Sospechoso #1: shadow pass invertida + ambiente 0 (todo se lee como sombra). Despachado agente Opus de debug: arreglar causa raíz + **piso de ambiente** (negro-puro imposible) + **overlay de debug** (tecla `` ` ``: pos cámara, dir luz, draw calls, factor de sombra) para diagnóstico legible si persiste. **Aprendizaje de proceso:** los agentes no pueden ver la GPU → todo build visual necesita o bien instrumentación de debug legible por humano, o un playtest antes de dar por bueno el feel. SendMessage no disponible en el entorno del PM → no se puede reabrir un agente; cada pase es un agente nuevo que relee el archivo.
- **2026-12-17** — **BUG RESUELTO (alta confianza).** Causa raíz: `m4mul` hacía producto row-major sobre datos column-major (WGSL) → calculaba `b·a` en vez de `a·b`; `viewProj`/`lightVP`/`gunMVP` quedaban transpuestas → nada caía en el frustum → sólo el clear color (gris 0.02) → negro tras la curva de contraste. Reproducido numéricamente. Fix: reescribir `m4mul` column-major (una función, corrige los 3 call sites). Añadido: piso de ambiente (amb 0.17 + black-guard `max(c,0.015)`, sin matar el contraste noir) y overlay de debug DOM en `` ` `` (cam pos/yaw/pitch, fwd, sun dir, draws, mainPass, world v/tris, blood/spk, canvas, constantes de luz). Gameplay/feel sin tocar. **Pendiente re-playtest del usuario.**
- **TODO de feel detectado por el agente:** el spawn mira a la pared trasera (z=-4); el callejón queda a espaldas del jugador → hay que girar 180° para verlo. Arreglar orientación de spawn en un pase futuro (debe mirar hacia el callejón).
- **2026-12-17 — Decisión de proceso (usuario):** dejar de retrabajar detalles por pase; **avanzar la columna vertebral completa y consolidar TODO el pulido en un pase de afinación final.** Despachado agente Opus para Build #2: El Traje (IA espejo con FSM que castiga la recarga) + cerrar el loop (HP jugador 2-3, daño, muerte/reset limpio) + fix barato de orientación de spawn. La afinación de constantes/feel NO se toca aquí — va al pase final.
- **2026-12-17 — Build #2 agente #1 SE CAYÓ** (API connection dropped mid-build, ~100s, 9 tool-uses). Archivo creció 59→69 KB con código de IA parcial (23 refs). Ediciones atómicas → archivo válido pero probablemente **incompleto/inconsistente**. Despachado agente Opus #2 con instrucción de **auditar primero** (qué quedó hecho/parcial/faltante, si dañó código existente, validar sintaxis) y luego completar/reparar Build #2 a spec. **Aprendizaje de proceso:** un agente puede morir a media edición → el siguiente pase siempre audita integridad antes de construir encima.
- **2026-12-17 — Build #2 COMPLETO (agente #2).** Auditoría: el agente caído sólo dejó andamiaje (tuning block `T.*`, mesh/baker de El Traje, estado `traje`, collider, buffer GPU, campos `hp/dead/hitReact`), cero comportamiento, sin dañar nada. Completado: **FSM** `stalk → peek(lean tell, ventana vulnerable `AI_PEEK_TIME` 0.34s) → reposition/stalk` con LOS vía `rayBox`. **Trigger de castigo:** `traje.aggressive = gun.reloading || gun.loaded===0` → acorta cooldown (×0.35), acelera reacción (×0.5), +0.18 accuracy, expone más (×1.5), sesga a re-peek rápido. **HP jugador 3** (`PLAYER_HP`); hit → −1 + viñeta roja + hit-react de cámara; 0 HP → "YOU'RE DEAD — ENTER". 3 hits a El Traje → muerte con sangre + "EL TRAJE DOWN — ENTER". ENTER = `resetEncounter` limpio por ambos lados. **Spawn mira al callejón** (`yaw=π`). **Overlay** +6 líneas de IA (HP, estado FSM, `canSee`, `*** AGGRESSIVE ***`, peek/lean, cooldown). Constantes de IA afinables arriba: `AI_PEEK_TIME`, `AI_PEEK_LEAN`, `AI_PEEK_COOLDOWN`, `AI_REACTION`, `AI_FIRE_COOLDOWN`, `AI_ACCURACY`, `AI_MOVE_SPEED`, `AI_AGGRO_*` (4 mults). Validado: parsea limpio, llaves balanceadas, sin refs indefinidas. **No corrido en GPU.**
- **Candidatos de afinación final (del agente):** largo de la ventana de peek (`AI_PEEK_TIME`), reacción (`AI_REACTION`), accuracy (`AI_ACCURACY` + bono aggro), intensidad del aggro (4 `AI_AGGRO_*`) — balancear "qué tan castigante se siente presionar R" vs. baitable. Vigilar: anclas `trajeCover` vs. posiciones reales de cobertura (si la LOS lee mal, El Traje podría asomar al descubierto o nunca encontrar línea), y si El Traje avanza lo suficiente por el callejón para engancharse. Todo visible en el overlay.

---

## 13. ESTADO ACTUAL (reconstruido 2026-12-17 — la bitácora visual previa se perdió por un `git checkout` de un agente; esto reconstruye lo esencial)

**ARQUITECTURA (commit `993a93d`):** multi-archivo. `src/` = fuente de verdad: `main.js` (composition root), `config/constants.js` (bloques `T` feel + `ART` visual), `renderer/math.js`, `game/reload.js` + `game/rayBox.js` (PUROS, testeados), `shaders/*.js` (template modules que interpolan `ART`), `shell.html`. Build esbuild → `index.html` autocontenido. `npm run build` / `npm test` (19 pasan) / `npm run capture`. Arneses: `.capture/capture.mjs` (quirk: cámara deriva al techo) + `.capture/lightprobe.mjs` (poses limpias) → `shots/`.
**WORKFLOW AGENTES:** editar `src/` + `npm run build`; NO editar `index.html`. NO editar/commitear/`checkout` HANDOFF.md; `git add` sólo archivos propios.

**DIRECCIÓN VISUAL (lograda tras varios pases):** papel BLANCO dominante (= default/lienzo) + tinta NEGRA (contornos Sobel). El Traje + arma = únicos negros macizos (máscara `figMask` en alpha del target offscreen). Sangre roja = único color, sólo de carne, sobrevive al post (chroma gate). Regla de oro: negro-figura y negro-sombra nunca se tocan sin línea blanca (rim de la figura). `ART_DIRECTION.md` (32KB) = spec de cómic (P0 chiaroscuro + tinta variable; P1 rediseño figura/arma; P2 cross-hatch en banda de sombra; P3 grano/papel sutil).

**LUZ (commits `93905d6` Fase 3, `53f9bd8` Fase 3b):** motor SDF ray-march en `shaders/world.js` (`mapScene()` = sdBox de cobertura + El Traje dinámico; `keyShadow()` marcha hacia `ART.KEY_POS=(0,2.4,57.5)`, fuente visible `matId 6`). Un key posicionado, sombras coherentes.

**GATEADO — REDISEÑO DE LUZ (playtest usuario, aprobado):**
- El manto negro del piso NO se arregla con perilla: es **diseño de nivel** → **varias luces de menor alcance** para visibilidad local; sombra = forma autorizada donde se ocluyen TODAS las luces cercanas. Mantener BLANCO dominante.
- **Mantener sharpness:** cada luz sombra DURA (~1px); colocarlas para formas nítidas, no mud; conservar las sombras largas que gustaron.
- **SOMBRA = SIGILO (mecánica completa, SIMÉTRICA, aprobada):** en sombra eres más difícil de ver/pegar; en luz expuesto; recargar en sombra = seguro. El Traje también se oculta en sombra (pero nunca perderlo: rim no desaparece). Toca detección/accuracy de El Traje. Dar feedback de exposición al jugador.
- **Plan:** Pase A = multi-luz + sharpness (visual). Pase B = sigilo encima (gameplay). Exponer `litLevel(pos)` CPU para que B consulte exposición.

**BACKLOG FASE 4 (post-luz, guía ART_DIRECTION):** tinta de ancho variable (depth+normal, arregla bordes faltantes), fedora real + marcas blancas + ojos (El Traje), revólver real + fogonazo blanco, cross-hatch en banda de sombra, grano/papel sutil, UI legible sobre blanco, El Traje que se agache/dispare visiblemente, sangre pegada a figura + fix hitbox, arreglar quirk de cámara del arnés.

**FEEL PENDIENTE (pase final):** constantes recarga (sweet-spot/sweep), retroceso, peso, timing IA (`AI_PEEK_TIME`/`AI_REACTION`/`AI_ACCURACY`/`AI_AGGRO_*`), `TRAJE_HP` 2vs3, intensidad flash, amplitud bob.

- **2026-12-17 — Pase A (multi-luz diseño de nivel) ENTREGADO. Commit `5a5a2d4`, 19/19 tests.** 5 luces (`ART.LIGHTS` [x,y,z,range]): L0 near-fill (blanket-killer), L1-L3 corridor fills, L4 HERO far-doorway (bajo, range 50, raking). `litLevel(wx,wy,wz)` CPU en `main.js` (0=sombra,1=luz; mirror del shader; `window.litLevel`) → gancho para Pase B sigilo: llamar `litLevel(player.x,chestY,player.z)`. **Veredicto PM (vio P1/P3):** manto GONE (piso blanco navegable ✓), sombras nítidas donde aparecen (P3 pozos crisp ✓), pero **tipeó muy blanco/parejo — perdimos algo de drama**; sombra héroe menos dominante por los rellenos. Balance luz/sombra ahora = decisión del usuario (y afecta el sigilo: necesita pozos reales para esconderse). → Checkpoint usuario antes de Pase B.

- **2026-12-17 — Usuario eligió MÁS DRAMA.** Despachado Pase B combinado: Etapa 1 = tune de luz hacia claroscuro (rellenos más tenues/cortos, héroe fuerte, pozos profundos, piso navegable, pozos reales para esconderse) → commit tras etapa 1. Etapa 2 = **sombra=sigilo mecánica completa simétrica** usando `litLevel()`: jugador en sombra → El Traje detecta/acierta menos; en luz expuesto; recargar en sombra = seguro. El Traje en sombra más difícil de rastrear (rim nunca desaparece; al asomar a la luz se expone = preserva el duelo). Feedback de exposición al jugador. Overlay debug + exposición/detección. NO retunear timing base recarga/recoil/movimiento/peek-aggro.

- **2026-12-17 — Pase B (drama+sigilo) ENTREGADO. Commits `8c36626` (drama) + `5d8d86c` (sigilo), 19/19 tests.** Drama: fills acortados a 10.5-11.5u, héroe dominante → spine blanco navegable + pozos negros profundos (PM verificó P1/P3: dramático-navegable ✓, badge EXPUESTO visible). Sigilo: `exposureAt()` via litLevel; jugador en sombra → El Traje acquire/accuracy bajan (floors `STEALTH_DETECT_MIN` .30 / `STEALTH_ACCURACY_MIN` .22); El Traje en sombra dim rim (floor .80, nunca se pierde); feedback viñeta + badge OCULTO/EN SOMBRA/EXPUESTO; overlay debug +3 líneas. Tunables: `STEALTH_ACCURACY_MIN/DETECT_MIN/EXPOSE_GAMMA/CHEST_Y`, `STEALTH_ENEMY_RIM_MIN`.
- **2026-12-17 — DIRECTIVA USUARIO: "la luz está OK, deja de atorarte ahí; avanza todo lo demás, ponte pilas PM."** → Luz APARCADA en OK. PM maneja TODA la Fase 4 de corrido (sin checkpoints por paso; verificar via arnés; playtest consolidado al final). Secuencia (serial, un working tree): (1) objetos héroe + El Traje actúa + revólver + sangre/hitbox; (2) look de cómic (tinta variable, cross-hatch, grano/papel); (3) UI legible. Afinación de sigilo/luz = al pase de feel final.

- **2026-12-17 — Fase 4 Pase 1 (objetos héroe) ENTREGADO. Commit `f1d6145`, 19/19 tests.** El Traje: fedora real (corona pellizcada + ala asimétrica), hombros→cintura, abrigo; marcas blancas (solapa, ojos, under-brim, rim); se agacha (crouch -0.42u) y dispara (arma + muzzle-flash blanco mat 7). Revólver real: cañón+highlight, tambor facetado 6 recámaras (readout loaded/empty al swing-out), cacha, martillo; muzzle-flash blanco; fix de rim que lavaba caras a blanco. Sangre pegada a figura (local→world por frame). Hitbox apretado a la silueta. `.capture/hero.mjs` nuevo. **No verificado a fondo por PM (modo velocidad) — se revisa en el consolidado final.** → Encadenado Pase 2 (look cómic).
