# Decisiones de arquitectura — SEIS

## ADR-01 · Mantener WebGPU procedural
**Decisión:** el renderer actual, módulos ES y shaders WGSL se empaquetan en un
HTML autónomo. No migrar a un motor hasta medir un cuello de botella real.
**Tradeoff:** control visual y distribución simple; sombras, estabilidad,
animación y rendimiento requieren trabajo específico. El build se versiona
pero no se analiza dos veces con Sonar. Validar en GPU física.

## ADR-02 · Luz compartida con gameplay
**Decisión:** datos de luces y proxies en una fuente de verdad, evaluados en
CPU y WGSL. Interruptores cambian la contribución real, no un filtro de pantalla. La fase 6 usa una máscara de bits compartida con WGSL para dos circuitos independientes.
**Tradeoff:** el espejo CPU es aproximado (proxies y marcha acotada); no modela
todas las superficies, reflejos ni rebotes. La exposición no es invisibilidad.
El fogonazo importa para percepción incluso con reducción visual de flashes.

## ADR-03 · Recarga determinista, parcial y manual
**Decisión:** máquina de estados pura; patrón fijo → ↓ ↑ por defecto, asentamiento temporal,
cierre explícito y error recuperable. WASD sigue locomoción lenta; input del
ratón bloqueado en todas las fases. La alternativa WASD plantado sigue accesible.
**Tradeoff:** reserva abstracta infinita y sin simulación de casquillos; foco
en decisión y dominio motriz, no fidelidad mecánica literal. Balancear por
playtest. Animación y audio observan estados y eventos, no cambian munición.

## ADR-04 · Percepción y escenas declarativas
**Decisión:** separar memoria/LOS/sonido, navegación y runtime narrativo.
Contenido con IDs estables, eventos y acciones permitidas, flags y beats.
**Tradeoff:** audio usa radios simplificados y rutas A* discretas; una sola IA
y una escena. La orientación de animación, oclusión acústica y edición de
contenido pueden crecer después. Se persiste solo la última finalización y
preferencias; los checkpoints todavía reinician en la entrada.

## ADR-05 · Instrumentación local
**Decisión:** métricas agregadas por intento, hasta diez previos en memoria,
consultables en consola, sin puntuación arcade ni servidor. Tiempos de frame
sin clamp, tiempos de gameplay con el dt efectivo de la simulación.
**Tradeoff:** no se guarda una sesión completa al cerrar la página ni se
atribuyen causalidades automáticamente. Exportar manualmente si se necesita.


## ADR-07 · Presión y misión de dos encuentros
**Decisión:** intención basada en percepción, selección de candidatos por LOS y
rutas navegables, con ráfaga/recuperación/recarga. Dos actores del mismo arquetipo
secuenciales, no simultáneos; el primer cuerpo pasa a un buffer estático.
La reserva ahora es finita y solo cambia por asiento completo/pickup.
**Tradeoff:** suficiente variedad y decisiones para probar el loop; todavía
no hay combate grupal, físicas de cadáveres ni campaña. Las pruebas de dominio
y de simulación sin GPU permiten detectar regresiones del combate de forma
determinista; no sustituyen render ni balance humano.
