# Origen

Un incremental sobre el origen de la vida. Empiezas siendo una simple cadena de ARN en el fondo del mar, hace 4.000 millones de años, y según lo que elijas acabas convertido en un animal, una planta… o te extingues por el camino.

```bash
npm install
npm run dev   # http://localhost:5173 (en esta máquina se lanza en el 5190)
```

---

## La idea

- **Incremental de un jugador**: haces clic en tu ser, los números suben, compras mejoras que automatizan y te hacen avanzar.
- **Casi un tamagotchi**: más que acción, observas cómo tu ser evoluciona y sobrevive gracias a las decisiones que tomaste.
- **Distintos destinos**: las decisiones llevan a seres distintos (planta, hongo, animal…) o a la **extinción**.
- **Retrasar la evolución todo lo posible**: cuanto más detallado y más cositas, mejor. Si hay que bajar al nivel de molécula, se baja.

## Principios de diseño (lo aprendido con los prototipos)

1. **No debe parecer una clase.** Si el jugador cree que el objetivo es aprender, deja de jugar. El primer prototipo de la célula parecía una actividad online del colegio: paneles, listas, botones. Error.
2. **El juego se centra en tu ser.** Cuando el jugador hace clic, está mirando a su ser, no a un HUD. El progreso tiene que verse ahí mismo: el ser crece, el número salta junto al clic, el contador está debajo del ser. Nada de paneles laterales, registros ni barras arriba.
3. **Progreso visible desde el primer segundo.** En el primer prototipo, los primeros 30 segundos no pasaba nada visible al clicar. Ahora el primer clic ya alarga tu cadena y salta un "+1".
4. **Nada aparece antes de tener sentido.** No hay "basura" hasta saber cómo entran y salen las cosas; no hay ojos hasta evolucionar ojos.
5. **Realista, pero mono.** "Cute" significa colores pastel, líneas suaves y brillo, no caras. Nada de ojos, boca ni "estado de ánimo": una célula no siente nada hasta tener sistema nervioso. Lo que se muestra es su **estado físico** (color, forma, movimiento).
6. **Explicaciones mínimas.** Cada mejora tiene una frase corta: aprendes sin agobiarte. Al jugador le gustó.
7. **Sin límites arbitrarios.** El clic manual siempre funciona (si no hay links cerca, sube uno de la fuente). Los recursos no se agotan.
8. **Precios honestos.** Si tienes lo que pone, puedes comprarlo. Si al pagar una cadena se quedara sin links, conserva 1 de regalo (el jugador no tiene que pensar en remanentes).
9. **Nunca comprar sin querer.** Hay que evitar que una mejora aparezca justo donde el jugador está clicando y se compre por accidente (ahora salen **arriba a la derecha, como una notificación**, para no tapar la fuente; solo se pueden pulsar si llevan 0,7 s a la vista y llevas 0,45 s sin clicar en tu ser).
10. **Guiarse por la naturaleza en los materiales.** Recoges lo que tu ser toma de fuera; lo que sabe fabricar, lo produce dentro. La sopa de ARN y la protocélula toman links y grasa del agua (las membranas de grasa sencillas dejan pasar nucleótidos poco a poco: experimentos de Szostak). Cuando aprende a fabricar sus links (especialización Cocinera / metabolismo), los links dejan de recogerse y pasan a producirse dentro. Un animal ya no recoge links: come y respira. Cada etapa añade un material nuevo como foco y los anteriores pasan a segundo plano, solo si tiene sentido biológico.
11. **El papel de cada material, explicado en el juego.** En la protocélula: 🧬 links = lo que usan tus cadenas para copiarse y para las mejoras (los parásitos te los roban); 🧈 grasa = tu cuerpo (crecer y dividirte). Debajo del contador, siempre, el objetivo del momento.
12. **Enemigos claros y poco a poco.** El primero aparece solo y el juego se para para presentarlo; luego alguno suelto; solo más tarde se multiplican y pueden matar (avisando antes). Aspecto inconfundible de enemigo.
13. **Todo camino que se ofrece tiene que funcionar.** Si el juego deja elegir algo (por ejemplo, no copiarse), no puede luego bloquear al jugador como si hubiera hecho trampas. Puede ser más lento o más arriesgado, o acabar en una extinción explicada, pero nunca en un callejón sin explicación.

## Lo que ya está hecho (etapa 0: el ARN)

- Fondo: el mar profundo de noche, con el brillo cálido de una **fuente hidrotermal** abajo, y **links** de colores flotando (A rosa, U amarillo, G azul, C verde).
- Tu ser: una **cadena de ARN** que nada como un gusanito. Al clicar atrapa un link, que vuela hacia ella y se engancha a la cola.
- Mejoras (burbujas que flotan junto a tu ser; se pagan con tus propios links, y la cadena se acorta):
  1. **Plegarse**: la cadena se dobla, sus links se emparejan (A–U, G–C) y se ve como **doble hélice**. Atrapa links sola.
  2. **Bucles pegajosos**: cada clic atrapa 2.
  3. **Copiarse**: al llegar a 30 links se parte en dos copias. A veces una copia sale con errores (más rápida o más lenta): selección natural sin explicarla.
  4. **Pliegue perfecto**: las copias atrapan el doble de rápido.
  5. **Acercarse a la fuente**: el calor lo acelera todo (×2).
  6. **Atrapa más fuerte**: cada clic atrapa 4.
  7. **Pegarse a la grasa**: las copias atrapan grasa solas.
- **La grasa**: unos bichitos amarillos (cabeza y dos colas) que flotan. Al tocarlos se colocan en un **anillo alrededor de tus cadenas**; con 60 trozos el anillo se cierra y se forma la **burbuja** (protocélula).
- Herramientas de prueba en la consola del navegador: `__ff(segundos, true, 'grasa' | 'fuente')` juega en avance rápido (sirve para medir el ritmo) y `__resetBook()` borra el Libro de la vida.

## Etapa 1: la protocélula (hecha)

- Al cerrarse el anillo de grasa sale una ventana ("Una burbuja… la comida entra con dificultad") y **tu ser pasa a ser la burbuja**, con tus cadenas dentro (caben 5 por protocélula; lo que no cabe se guarda como links).
- **Los links entran despacio por la membrana.** Clicar una protocélula mete links de golpe. Mejoras: **Poros** (entran solos, se ven como agujeritos en la membrana), **Canales** (×2) y **Abrazo de membrana** (10 por clic).
- **Crecer y dividirse**: la grasa que atrapas va a la protocélula más cercana; con 30 se estrangula por la mitad (forma de cacahuete) y **se parte en dos**, repartiendo las cadenas.
- **Parásitos**: tras la primera división aparecen cadenas grises cortitas que se copian a tu costa y te roban links. Se rompen tocándolas. Con 5 en una protocélula, esa protocélula muere.
- **Primera decisión** (con 3 protocélulas):
  - 🔥 **Vivir pegada a la fuente**: todo ×3… pero la fuente avisa ("calienta menos que antes", "se está apagando"), se apaga y tus protocélulas mueren una a una. **Extinción**: "Dependías del calor de la fuente. Cuando se apagó, tus protocélulas no supieron vivir sin él." Es el callejón sin salida que llega pronto.
  - 🧈 **Fabricar tu propia grasa**: creces y te divides sola, sin parásitos nuevos. Llega a "Has sobrevivido… Próximamente: las primeras proteínas" (**continuará**).
- Ritmo con el jugador automático: burbuja a los ~2 min, decisión a los ~2,5-3 min, final a los ~3-3,5 min.

## Libro de la vida (hecho)

- Botón 📖 abajo a la derecha. Un histórico de partidas: fecha, duración, cada paso (🧬 cadena de ARN → 🌀 se pliega → 👯 se copia → 🫧 burbuja → 🕳️ poros → ➗ primera división → 🦠 parásitos → la decisión) y cómo acabó (✝ extinción con su causa, ⏳ continuará, en curso o abandonada).
- Se guarda en el navegador (`localStorage`), así que sobrevive a recargar la página. Las partidas en las que no llegaste a jugar no se muestran.
- La partida en curso **no** se guarda: al recargar se empieza de cero (pendiente).

## Hecho del feedback

- Introducción en una ventana que se cierra a mano: "Hace 4.000 millones de años… en el fondo del mar, junto a una fuente caliente. Eres una simple cadena de ARN."
- Compras sin querer: las mejoras salen **a los lados** de tu ser (nunca encima) y no se pueden pulsar el primer 0,7 s después de aparecer ni si acabas de clicar en el juego (0,35 s).
- Números abreviados: 1,1K · 15,4K · 2,3M · 4B.

## Hecho en la segunda ronda de feedback

- "Haz clic" sin la mano flotante.
- Al formarse la burbuja, la ventana explica el papel de cada material (🧬 links / 🧈 grasa) y bajo el contador siempre aparece **el objetivo del momento** ("🧈 Atrapa grasa para crecer y dividirte: 3/30 · protocélulas 1/3", "🦠 Toca los parásitos para romperlos", "🧈 Rodéate de grasa: 40/60").
- En la protocélula los links siguen entrando aunque no compres poros (0,9/s por protocélula; 3/s con poros) y los precios son alcanzables (Canales 600, Abrazo 1,2K).
- Copias distintas: la primera vez se explica ("las lilas atrapan más rápido; las grises, más despacio").
- **Parásitos con aspecto de enemigo**: rojos, oscuros y con pinchos. Llegan poco a poco: el primero, unos segundos después de la primera división, con una ventana que lo presenta ("Algo se ha colado… tócalo para romperlo"); luego uno suelto cada 40-65 s; solo a partir de la 3ª división se copian solos. Con 3 en una protocélula, su membrana se pone roja y avisa; con 5, muere.
- Al cerrarse la burbuja, las cadenas ya no asoman por fuera.
- Poros nuevos: un hueco en la membrana entre dos proteínas azuladas (antes, una bola negra).
- **Botón «?»** (abajo a la izquierda): una lección opcional y corta de la etapa actual (el mundo de ARN; las burbujas de Szostak). Pausa el juego.

## Hecho en la tercera ronda de feedback

- **Director de novedades**: nunca una ventana encima de otra (se ponen en cola, con un respiro de 1,2 s entre una y otra). El primer parásito espera a que haya calma (15 s sin novedades) y la decisión espera 6 s de calma.
- **Mejoras arriba a la derecha**, como notificación.
- **Precio exacto** (ver principio 8).
- Al llegar al máximo de 20 copias, las cadenas dejan de crecer (los links van a la reserva): ya no hay cadenas larguísimas que se salgan de la pantalla.
- "¿Qué son esas cosas **amarillas** que flotan?"
- **Píldoras de información** en vez de lecciones largas: 2-3 líneas ligadas a lo que acaba de pasar (ARN, ribozimas, cómo se copia, copias con errores, fuentes hidrotermales, grasas, burbujas de Szostak, membranas, dividirse, parásitos moleculares). El «?» brilla cuando hay una nueva; se pueden repasar las anteriores (‹ ›). El juego se pausa mientras lees.
- **Chispas**: cada 45-75 s sube de la fuente algo brillante; si lo atrapas, te da unos 25 s de producción (y +6 de grasa a cada protocélula en la etapa 1). Para que jugar activamente rinda más que mirar.
- Clicar una protocélula también le da un poco de grasa (+0,35).
- **Extinción justa**:
  - Al elegir: "Todo va el triple de rápido… mientras dure la fuente".
  - Cuando la fuente empieza a fallar aparece una **última oportunidad**: "¡Aprender a fabricar grasa!" (1,5K links). Si la compras, sobrevives ("justo a tiempo").
  - La pantalla de extinción explica **qué pasó** y da una **pista**.

## El ciclo del juego (decidido y hecho)

**Mirar cómo crece tu ser → como mucho, clicar para acelerar → al llenarse la barra, el juego se para → leer y elegir → seguir mirando.** Es el ciclo de los roguelites tipo *survivors* (Megabonk, Vampire Survivors), no el de la tienda permanente de Cookie Clicker.

- **Barra de "Próxima evolución"** bajo el contador: se llena con los links que atrapas (no se gastan: funcionan como experiencia). Cada evolución pide más (10, 40, 110, 260, 550, 1K, 1,9K, 3,2K…).
- Al llenarse, **el juego se para** (no te pierdes nada mientras lees) y eliges. **Primero 1 opción** (para aprender la mecánica), luego 2, 2, 2… y más adelante 3.
- **Lo que no eliges vuelve a la bolsa** y puede salir en otra evolución. Las **decisiones de destino** (fuente o grasa propia) son aparte y para siempre.
- Las opciones **imprescindibles** (plegarse, copiarse, poros) salen siempre primero hasta que las coges; el resto son **aceleradores**.
- **Sin rarezas por ahora**: las rarezas se parecen demasiado a las mutaciones grandes ("te sale un cuerno"), que llegarán mucho más tarde.
- Ventajas: se acabaron las compras sin querer, el "tengo 155 y no puedo comprar la de 150" y las ventanas mientras clicas.
- Bolsa actual: Plegarse, Copiarse, Bucles pegajosos (×2), Brazos largos (×4), Pliegue perfecto, Acercarse a la fuente, Pegarse a la grasa, Atraer la grasa (etapa 0); Poros (sola, la primera de la etapa 1), Canales, Abrazo de membrana, Membrana elástica (etapa 1).
- **Última oportunidad**: cuando la fuente empieza a apagarse, la próxima evolución será "¡Aprender a fabricar grasa!" y la barra se acorta: si la llenas a tiempo (clicando), te salvas.

## Hecho en la cuarta ronda de feedback

- **Números totales al mismo nivel**, arriba en el centro: "6K links · 18 grasa · 5 protocélulas" (+ links/s, la barra de evolución y el objetivo). Sobre un fondo oscuro para que se lea.
- **Grasa como fondo común** en la protocélula: cada 30 (20 con Membrana elástica) se divide la protocélula que toca (por turnos; es la que se ve crecer). Clicar una protocélula da +0,35 de grasa; una chispa, +10.
- **La grasa sube más rápido** (y sale más) y aparece en cuanto tienes 6 copias.
- **Los links ya no se amontonan en el centro**: brotan repartidos a lo ancho del fondo.
- **La chimenea hidrotermal se ve**: roca, boca incandescente y humo. Con "Acercarse a la fuente" tu ser baja despacio y la chimenea se ve más grande y cercana. (Moverse no es una mecánica: solo con una evolución y con animación. Idea de futuro: salir a tierra igual.)
- **Sorpresas raras y que se notan** (~1 de cada 10 copias): ✨ copia **dorada** (atrapa ×4; sus copias también son doradas; aviso del narrador; se cuentan: "16 copias (2 doradas)"), 💔 copia **defectuosa** (gris; se deshace a los 6 s). En la protocélula, cada copia dorada hace entrar un 50 % más de links.
- Anillo de grasa: 80 trozos.

## Hecho después (quinta ronda)

- **La cadena siempre se ve**: a medida que crece, sus links se aprietan (la cadena cabe siempre en su zona sin estrujarse); la cabeza gira antes de llegar a un borde y vuelve más deprisa si el grueso de la cadena se ha alejado del centro; los bordes empujan suavemente hacia dentro en vez de dejarla clavada.
- **Se puede jugar sin copiarse nunca** (corregido: antes era una trampa: un tope de 70 links con un aviso, y la grasa solo aparecía con 6 copias). Ahora la grasa aparece con 6 copias **o** al llevar 600 links atrapados, así que una sola cadena también llega a la burbuja (más despacio). En pantalla la cadena no pasa de 200 links, pero todo lo que atrapas cuenta igual, sin avisos. Principio: **si el juego te deja elegir un camino, ese camino tiene que funcionar**.
- **Elegir una evolución son dos pasos**: primero marcas una opción y luego pulsas **Continuar**. Además, durante el primer medio segundo de la ventana los clics no cuentan. Así no se elige sin querer mientras clicas.

## Hecho en la sexta ronda de feedback (primera partida en 3D)

- **Iconos de las formas neutros**: el 🌿 de la ramificada delataba "vas a ser planta". Ahora son tres dibujitos de la propia forma (muelle, dos cables trenzados, un nudo con brazos), sin pistas del destino. Principio: **las opciones describen lo que eres ahora, no en qué te convertirás**.
- **Animación de cambio de forma**: al elegir, tu ser se encoge girando, destello, y vuelve a crecer ya con la forma nueva (2,6 s). Mientras dura, el juego espera y los clics no cuentan.
- **Las tres formas se distinguen desde 30 links** (antes, hasta los 40 links las tres eran la misma horquilla y no se veía el cambio).
- **Grasa más rápida**: sale más grasa flotando y **tus copias también abrazan la grasa que pasa cerca** (cuantas más copias, más grasa). Antes la burbuja tardaba tanto que se llegaba a 10.000 links.
- **Links voladores más pequeños** que la grasa.
- **La grasa no se pierde**: al formar la protocélula, tus 80 de grasa son su pared; el contador empieza de cero porque cuenta la grasa nueva para dividirse. Ahora el juego lo dice.
- **La barra de evolución nunca tarda más de unos 20 s** a tu ritmo actual (en las protocélulas ganas menos links por segundo y la barra se hacía eterna).

## Replanteamiento visual (hecho: el juego ya es 3D)

Problema: el dibujo era una pequeña simulación física (cada link un punto que sigue al de delante, la cabeza nadando libre, la pantalla sin cámara). Nada estaba "diseñado": cada novedad (copias, cadena larga, burbuja, bordes) rompía la composición y había que poner parches (empujar desde los bordes, apretar los links), y por eso acababa viéndose pequeño y lejano.

Cómo lo resuelven los juegos de este tipo (Spore, Cell to Singularity, agar.io):
1. **Tu ser siempre ocupa buena parte de la pantalla**: al crecer, **la cámara se aleja**; tu ser no encoge.
2. **El número cuenta "cuánto"; el dibujo cuenta "qué eres"**: no se dibujan 1.400 links uno a uno, sino un personaje que cambia de forma al evolucionar.
3. **Las copias son compañeras** que nadan alrededor, más pequeñas.
4. **Composición diseñada por etapa**, y cada cambio de etapa es un movimiento de cámara.

**Maqueta en 3D** (`origen/mockup.html`, también en `/origen/mockup.html` del despliegue): Three.js con iluminación, brillo (bloom), niebla y fondo de agua profunda. Cuatro etapas con botones: 1 · cadena sencilla (con los links como dientes), 2 · doble hélice plegada (con su lazo), 3 · con 7 copias compañeras (2 doradas), 4 · dentro de la burbuja (esfera translúcida con 520 cabecitas de grasa). La fuente hidrotermal es una chimenea de roca con boca incandescente y humo. Clicar en tu ser hace volar un link hacia la punta.

Decisión: **nada de generar imágenes con IA durante la partida**: todo lo dibuja el juego con geometría 3D.

**Cómo se ve con muchos links** (deslizador de 10 a 2.000 en la maqueta, etapas 1 y 2): la cámara se ajusta siempre al tamaño real de tu ser, y la niebla y la fuente se adaptan a esa distancia.
- **Cadena sencilla**: corta, ondula; larga, **se enrolla como un muelle** (una espiral de colores compacta).
- **Plegada**: hasta ~40 links, una sola horquilla; con más, **varios brazos desde un nudo central** (como los ARN largos reales: ARNt, ribozimas), y con muchos más, **los brazos se ramifican como un coral**. Más links = una molécula más tupida, no patas más largas. Con 2.000 links es una bola ramificada densa en la que aún se distinguen los pares de colores.

## Idea: la forma del plegado es una decisión de destino

Tras "Plegarse", el jugador elige **cómo se pliega su cadena**. Las tres formas existen en la naturaleza; la pizca de fantasía es que la forma se hereda y condiciona el futuro (la idea de fondo sí es científica: la forma de una molécula decide qué puede hacer).

| Forma | Qué es (real) | Efecto ahora | Tendencia |
|---|---|---|---|
| 🌀 Muelle | Hélice larga y flexible que se enrolla | Se copia más rápido | Información → animales |
| 🪢 Trenzada | Superenrollamiento, como el ADN largo: compacta y resistente | El calor y los parásitos la dañan menos | Resistencia / unión → colonias, hongos, corales |
| 🌿 Ramificada | Varios brazos desde un nudo (ARNt, ribozimas): cada brazo, un trabajo | Más trabajos a la vez | Autosuficiencia → plantas |

- Tu ser crece **con su forma** (el muelle da más vueltas, la trenza engorda, la ramificada echa brazos).
- Queda en el Libro de la vida; las etapas siguientes ofrecen opciones distintas según la forma.

**Implementado en el juego** (con el mismo look de la maqueta):
- Tras comprar "Plegarse" **se deja crecer la cadena**: la pregunta sale cuando tu cadena mide 30 links (lo que mide justo antes de poder copiarse), para que veas una hélice larga antes de decidir cómo plegarla. Entonces, en cuanto hay calma, sale la ventana **"¿Cómo se pliega tu cadena?"** (dos pasos: elegir forma y "Continuar"). Es para siempre, queda en el Libro de la vida y en la cabecera ("Forma: …").
- Efectos ahora: 🌀 muelle → se copia antes (22 links en vez de 30; 11 en vez de 14 dentro de la protocélula). 🪢 trenzada → menos copias defectuosas y los parásitos llegan menos a menudo y tardan más en dañar. 🌿 ramificada → ×1,5 links automáticos y fabrica algo de grasa sola.
- Los tres caminos se han probado de principio a fin: todos pueden sobrevivir (y la fuente sin rescate sigue llevando a la extinción, con su explicación).

**Cómo se ve el juego en 3D**:
- Tu cadena en el centro; **las copias nadan en órbita** a su alrededor (más pequeñas, las doradas brillan); la grasa forma **un anillo en el ecuador que se va cerrando en burbuja**.
- En la etapa de protocélulas: burbujas translúcidas en racimo con sus cadenas dentro; la que va a dividirse crece; los parásitos son bolitas rojas con pinchos.
- La cámara encuadra siempre a tu ser (de cerca al principio, se aleja al crecer) y **la fuente queda siempre por debajo**, nunca encima.
- Lípidos (cabeza y dos colas), chispas y links flotan en el agua; se clica sobre ellos igual que antes.

## Feedback de la séptima ronda: hay que repensar el juego

- Salió "¿Qué son esas cosas que…?" y justo encima la ventana de elegir evolución: el mensaje se perdió (dos ventanas a la vez).
- Elegir muelle, trenzada o ramificada no sirve de nada: el juego es igual y acabas en el mismo sitio.
- **Todas las partidas son iguales**, elijas lo que elijas.
- La idea gusta, pero **los primeros 5 minutos no divierten y la confusión es enorme**.

## Investigación: qué hacen bien otros incrementales

Código leído: **Evolve** (pmotschmann/Evolve, open source, empieza justo con ARN y ADN en la sopa primordial), **A Dark Room** (doublespeakgames/adarkroom) y **Antimatter Dimensions** (descargado). Artículos: *The Math of Idle Games* (Pecorella), *Periodic Dilemma Generators*, la historia de A Dark Room.

**1. Un botón, un problema.** A Dark Room empieza con un solo botón ("encender el fuego"). Cada cosa nueva llega como **respuesta a un problema que ya sientes**: el fuego se apaga → necesitas leña → llega alguien que construye → la leña no da abasto → carro. Nunca enseña algo antes de que lo necesites.
**2. Nunca una ventana encima de otra.** A Dark Room cuenta todo en un registro de mensajes que no tapa nada; el juego no se para. Paperclips igual: lo nuevo aparece como un botón o un panel más.
**3. Las elecciones cambian las reglas, no los números.** En Evolve, elegir animal, planta u hongo decide tu especie, y su rasgo **quita o cambia partes enteras del juego** (los carnívoros no tienen agricultura: sus parados cazan). En Plague Inc cada enfermedad tiene una regla propia (el virus muta solo, el hongo casi no se extiende, la bacteria aguanta): hay que jugarlas distinto. Un +25 % no se nota; una regla distinta, sí.
**4. Dilemas periódicos.** Lo que engancha es tener una y otra vez una decisión con coste y beneficio visibles, que choca con otra y **sin ganadora clara** (seguro y poco contra arriesgado y mucho). Si hay una opción obviamente mejor, no hay decisión.
**5. El cuello de botella va cambiando.** En los idle bien hechos lo que te frena cambia cada pocos minutos (en Paperclips: alambre → demanda → máquinas → ordenador). Cambia lo que haces con las manos, y eso es la sensación de avanzar.
**6. Coste exponencial, producción lineal** (coste = base × 1,07^n): obliga a elegir en qué gastar. En Origen las evoluciones son gratis (se eligen de una lista): no hay economía, solo esperar a la barra.
**7. Las partidas distintas vienen de rejugar.** Evolve, Cell to Singularity y Antimatter Dimensions se basan en reiniciar con algo ganado (genes, puntos, ramas nuevas desbloqueadas). A Dark Room esconde un final que solo se insinúa después de ganar una vez. Plague Inc desbloquea el siguiente tipo de enfermedad al ganar con el anterior.
**8. Pierdes a gente en la puerta.** En A Dark Room hay quien se va antes de que el fuego ilumine la sala. Lo compensan con "zanahorias" constantes y una sorpresa justo cuando crees que lo entiendes todo.

**Diagnóstico de Origen** (a la luz de lo anterior):
- **Demasiadas cosas en 5 minutos**: links, plegar, copiar, grasa, chispas, parásitos, forma, protocélulas, división, fuente… sin que ningún problema te las pida. Por eso la confusión.
- **Las elecciones son números** (más rápido, más copias): no cambian lo que haces con las manos. La forma del plegado solo cambia el dibujo y un porcentaje.
- **Siempre clicas lo mismo** (bolitas que flotan); no hay dilemas ni algo en lo que gastar.
- **Las ventanas se pisan** y paran el juego.

**Direcciones posibles** (para decidir juntos, nada hecho):
- **Un problema a la vez**, al estilo de A Dark Room: cada etapa arranca con un problema visible (te rompes, te comen, se acaba la comida) y la mecánica nueva es la solución.
- **Formas con reglas propias** (estilo Plague Inc/Evolve): p. ej. muelle = se copia rápido pero se rompe; trenzada = no se rompe pero crece lenta y hay que alimentarla a mano; ramificada = atrapa sola pero los parásitos se le pegan. Cada una se juega distinto desde ese momento.
- **Gastar en vez de elegir gratis**: las evoluciones cuestan lo que has recogido, con precio que sube, y compiten entre sí.
- **Rejugar con sentido**: cada final desbloquea algo para la siguiente partida (una forma nueva, una ventaja, un camino), y el Libro de la vida enseña lo que te falta por descubrir.
- **Mensajes sin ventanas**: un registro o globos que no paran el juego; las ventanas, solo para las decisiones de destino y nunca dos a la vez.

## Nuevo rumbo: del ARN a la célula completa (decidido)

- **Arco del juego**: empiezas como cadena de ARN y acabas como una célula completa, con sus orgánulos funcionando a la vista (ribosoma, mitocondria, Golgi, lisosomas, kinesinas que caminan por las carreteras del citoesqueleto). Lo de formar animales queda para más adelante.
- **Mecánicas**: fuera te **mueves** para comer y esquivar (skill); dentro **construyes** orgánulos que convierten una cosa en otra (incremental); en la membrana **defiendes** (tower defense); las kinesinas llevan cargas por las carreteras que trazas (logística).
- **Mutaciones al copiarte**: eliges 1 de 3 al azar, con rarezas; cambian tu forma y tus reglas desde el principio (cilios, flagelo, pseudópodos…).
- **Seis finales**, según tus decisiones por el camino:

| Decisión | Opción | Lleva a |
|---|---|---|
| 1. ¿Núcleo? | No | rama sin núcleo ↓ |
| 2a. ¿De qué vives? | Calor y minerales de la fuente | **Arquea** |
| | Comida del agua, rápida y pequeña | **Bacteria** |
| 1. ¿Núcleo? | Sí: te tragas una bacteria (mitocondria) | rama con núcleo ↓ |
| 2b. ¿Pared o membrana blanda? | Pared | 3a ↓ |
| | Blanda (puedes tragar) | 3b ↓ |
| 3a. ¿Te tragas un alga? | Sí (cloroplasto) | **Célula vegetal** |
| | No: digieres por fuera | **Hongo** |
| 3b. ¿Sola o con tus copias? | Sola, cazando | **Protista** (ameba) |
| | Pegada a tus copias (colonia) | **Célula animal** |

- Idea guardada: una **célula inventada** (de la fuente, come minerales y vive del calor) como final secreto.
- Cada final se ve distinto y entra en el Libro de la vida; los que faltan se ven como huecos por descubrir.

## Etapa 2 rehecha: aminoácidos → proteínas → trabajadoras que ves trabajar

Feedback de la primera versión (commit `7c25fc0`, el punto de vuelta atrás): la barra seguía contando links (¿para qué cazar aminoácidos?), no se entendía para qué servían aminoácidos ni proteínas, los errores no influían en nada visible, el linaje no se entendía, nadie elegiría "solo ARN" tal como estaba escrito, el ADN no cambiaba nada que se viera, la barra "hacia LUCA" se llenaba y volvía a empezar (se sentía como un engaño) y el final era aburrido.

Principio nuevo: **lo que importa se entiende por la mecánica, no por un texto**. Y: **nunca dos metas a la vez; una barra que se llena, cumple lo que promete**.

- **La barra cuenta aminoácidos** (los links entran solos y pasan a segundo plano). Evoluciones espaciadas con cantidades fijas.
- **El ribosoma se ve trabajar**: coge dos aminoácidos de los que tienes dentro y suelta una proteína, que nada hasta su puesto. Antes del ribosoma, los aminoácidos se amontonan dentro sin hacer nada.
- **Cada evolución es un tipo de proteína con un trabajo visible**: 🫴 pescadoras (en la pared, atrapan aminoácidos que pasan) · 🛡️ defensoras (persiguen parásitos y los rompen) · ⚗️ enzimas (fabrican aminoácidos dentro) · 🧱 pared (los parásitos rebotan). Más proteínas de un tipo = más trabajo de ese tipo.
- **Errores visibles**: algunas proteínas salen grises y se quedan quietas. Cada tipo nuevo alarga la receta y sube los errores.
- **ADN o ARN como estrategias**: 🧬 ADN = unas proteínas se convierten en una biblioteca dorada en el centro, se acaban las grises (las que había se reciclan en aminoácidos) → construir LUCA. ⚡ ARN = "vivir ligera": sueltas lo que te sobra, te vuelves una cápsula pequeña y **juegas un final corto de virus**: clicas células para colarte en ellas y copiarte; cuantas más, mejor acaba.
- **Sin linaje** (no se entendía): las células del fondo son paisaje.
- **Construir LUCA en tres partes** que ves crecer y a las que decides mandar tus proteínas: pared doble (los parásitos ya no entran) · biblioteca (las enzimas fabrican el doble) · segundo ribosoma (fábrica doble). Mientras, llegan oleadas de parásitos que se comen las partes a medio hacer: una carrera con decisiones.

**Cómo quedó implementada** (probada con las tres formas, los dos destinos, fuente con y sin rescate, y cargando una partida a medias):
- Evoluciones de la etapa 2: ribosoma (obligatoria) → defensoras · enzimas · pared · ribosoma rápido. Cuestan 8, 60, 80, 95… aminoácidos: con el jugador automático salen cada ~25-35 s.
- Las proteínas se ven por su trabajo: pescadoras = palitos amarillos en la pared; pared = placas naranjas; enzimas = rosquillas rosas; defensoras = octaedros azules que persiguen parásitos; rotas = bolas grises que caen al fondo.
- Errores: 4 % con una sola tarea, +8 % por cada tarea nueva, +5 % con el ribosoma rápido y más cuantas más proteínas tienes (con la trenzada, un 25 % menos). Con 3 tareas y un 20 % de errores llega "¿Cómo vas a vivir?".
- Partes de LUCA: pared doble 20, biblioteca 20, 2.º ribosoma 15 proteínas. Oleadas de 3 parásitos cada 20 s, que se comen proteínas de la parte que están mordiendo. Con el jugador automático, LUCA llega a los ~5,5 min de partida.
- Final del virus: 60 s; empiezas con 3 cápsulas; cada célula infectada se llena en 3,5 s y devuelve 4 cápsulas.

## Etapa 2: primera versión (sustituida)

**Cómo quedó implementada** (probada de principio a fin con las tres formas y los dos caminos):
- Tras elegir "fabricar tu propia grasa" (o rescatarte a tiempo), a los 30 s o con 6 protocélulas aparece *"Una de tus protocélulas está cambiando: llena la barra"*. Al llenarse, la cámara viaja a la que tiene más copias doradas, que brilla; las demás se apagan.
- Dentro: aminoácidos verdes (piezas facetadas) que clicas; la primera evolución es el **protorribosoma** (dos bolas moradas: las dos subunidades), que une 2 aminoácidos en 1 proteína (bolitas de colores que flotan dentro). Tu linaje (las demás protocélulas) se ve al fondo, pequeño, y crece solo (+1 cada 9 s).
- Evoluciones nuevas: 🫴 pescar aminoácidos · ⚡ ribosoma rápido · 🧱 pared de proteínas · 🛡️ proteínas defensoras · ⚗️ enzimas (×4 links, sin clicar) · 🧪 fabricar aminoácidos.
- Los parásitos ya no matan a tu protocélula (es más fuerte), pero roban links y frenan el ribosoma.
- **Errores**: suben con las proteínas (con la trenzada, menos). Las copias defectuosas (grises) no trabajan y frenan el ribosoma. Al 45 % llega la decisión (dos pasos, como las demás).
- 🧬 **ADN**: cuesta 40 proteínas, 25 s a medio gas, y los errores bajan al 2 %. Con 160 proteínas → **LUCA**: aparece una segunda pared verde, las proteínas se ordenan y las cadenas forman un anillo; final "¡Eres LUCA!".
- ⚡ **Solo ARN**: ×1,5 al momento; los errores suben solos, deja de conseguir copias que funcionen, pierde cadenas una a una y le entra cada vez menos, hasta quedar una sola cadena dentro de una cápsula de virus (icosaedro con pinchos); final "Te has convertido en un virus" (en el Libro de la vida, en naranja: ni extinción ni victoria).
- Duración con el jugador automático: la etapa 2 dura unos 3,5-4 min (toda la partida, unos 5-6 min).
- **Partida guardada**: se guarda sola cada 5 s; al volver sale "Tu partida te espera" (Continuar / Empezar de nuevo), y sigue en la misma entrada del Libro de la vida. Al terminar, se borra.
- Píldoras nuevas: aminoácidos, ribosoma, catástrofe de errores, enzimas, ADN, LUCA, virus.

**El plan acordado**:

**Cómo empieza**: en las protocélulas, cuando ya tienes tu racimo y se llena la barra de la próxima evolución, **la cámara se acerca a tu mejor protocélula** (la que tiene más copias doradas), que brilla, y aparece: *"Esta protocélula ha evolucionado: ahora fabrica proteínas"*. Las demás no desaparecen: se quedan al fondo, pequeñas, como **tu linaje** (con su contador), y siguen multiplicándose solas.

**Qué haces dentro** (tu protocélula ocupa la pantalla, más grande y detallada):
- **Material nuevo: aminoácidos** (bolitas nuevas que flotan; se forman solos en el agua: experimento de Miller-Urey, 1953). Primero los recoges de fuera (clic); más adelante aprendes a fabricarlos dentro.
- **Protorribosoma**: una de tus cadenas aprende a unir aminoácidos y fabrica **proteínas** (se ven como bolitas plegadas dentro de la protocélula).
- **Proteínas como herramientas**, en las evoluciones de siempre: 🧱 pared más fuerte · 🛡️ defensas contra los parásitos · ⚗️ enzimas que fabrican links dentro de ti (**dejas de tener que recogerlos**: el gran momento de "ya me valgo sola").

**La amenaza nueva: los errores**. El ARN guarda las instrucciones y además trabaja, pero es frágil: cada copia trae algún error, y cuanto más largas son las instrucciones, más errores. Al crecer, cada vez más copias salen grises (defectuosas). Se ve con una barra de errores.

**Decisión de destino: ¿dónde guardas tus instrucciones?**
- 🧬 **Inventar el ADN**: cuesta mucho y al principio vas más lento, pero los errores casi desaparecen. Reparto del trabajo: ADN = biblioteca (guarda las instrucciones a salvo), ARN = mensajero, proteínas = obreros. → **LUCA**.
- 🦠 **Seguir solo con ARN**: barato y rápido, pero los errores no paran. Tu ser se va haciendo más pequeño y simple hasta que ya no puede vivir solo… y aprende a vivir dentro de otras células: **final del virus** (hipótesis real: los virus de ARN podrían ser restos de aquel mundo). No es una muerte: es otro destino, y queda en el Libro de la vida. (Principio: **todo camino que ofrece el juego tiene que servir**.)

**LUCA** (el antepasado común de todos los seres vivos), unos minutos después de inventar el ADN: la burbuja se convierte en una célula de verdad (pared más gruesa, interior ordenado), gran animación y entrada en el Libro de la vida. Es el final de esta versión.

**Biología para explicar al jugador (muy corto)**: las 8 protocélulas no se juntan en una: eran una población que competía, y LUCA es la descendiente de una de ellas que aprendió a fabricar proteínas y a guardar sus instrucciones en ADN. Las fusiones de verdad llegan mucho después (una célula se traga a otra → mitocondrias; muchas células juntas → seres pluricelulares): fases futuras.

**Guardar la partida en curso**, porque la etapa es más larga.

## Pendiente

- Más adelante: pasar a 3D (modelos) cuando la jugabilidad esté clara.
- Alargar las etapas (ahora todo dura unos 3-4 minutos con el jugador automático).
- Después de LUCA: bacterias, la célula que se traga a otra (mitocondrias), seres pluricelulares.

## El árbol de la evolución

- **El número de opciones varía**: tras la burbuja puede haber solo 1 camino, luego 2, luego otra vez 2, luego 3… El árbol se va abriendo.
- **Hay caminos que acaban en extinción** ("no pasaste la selección natural"). Es lo realista: casi todos los linajes se extinguieron. Unos caminos son mucho más largos que otros. Hasta encontrar los caminos "buenos", el jugador se queda por el camino y vuelve a empezar (aire de roguelike).
- Para que extinguirse no frustre:
  - **Saber por qué** en una frase ("tus protocélulas no fabricaban su comida y la fuente se apagó").
  - **Un árbol de la vida permanente** entre partidas: caminos descubiertos, extinciones y huecos por explorar. Es la colección que invita a rejugar.
  - **Los callejones sin salida, pronto**: si te extingues, que no sea tras una hora.
- **Tendencias en vez de ramas infinitas**: un árbol 3 × 3 × 3… crece demasiado (5 decisiones = 243 caminos). Propuesta: las opciones pertenecen a unas pocas familias, cada elección suma a una tendencia, y el destino depende de la tendencia dominante y de unas pocas bifurcaciones reales.
- Primeras especializaciones propuestas (no decidido cuántas aparecen tras la burbuja):
  - 🍳 **Cocinera** — montar tus propios links con azúcar, fosfato y base. Tendencia **autosuficiencia** → plantas, algas.
  - 🧱 **Constructora** — fabricar tu propia grasa; crecer, dividirse, quedarse pegadas. Tendencia **unión** → colonias, hongos, esponjas, corales.
  - 📜 **Copista** — copias fieles, romper parásitos, luego "notar" el exterior. Tendencia **información** → animales, inteligencia.
- Bifurcaciones reales que llegarán más tarde: bacterias o arqueas · tragarse una mitocondria · tragarse un cloroplasto (plantas) · vivir sola o en grupo (pluricelulares).

## Biología de referencia (simplificada)

- **La forma de vida más simple**: los virus y los viroides (un anillo de ARN de ~300 letras) no se consideran vivos. La célula más simple que vive sola es una bacteria tipo *Mycoplasma* (~500 genes). La célula mínima artificial, **JCVI-syn3.0** (2016), tiene 473 genes.
- **Mundo de ARN**: la hipótesis más aceptada. Primero apareció una molécula de ARN capaz de copiarse; luego quedó encerrada en una burbuja de grasa (**protocélula**), antepasada de todas las células.
- **Links = nucleótidos** (también llamados bases): A (adenina), U (uracilo), G (guanina), C (citosina). Cada nucleótido tiene **azúcar** (ribosa), **fosfato** (el "gancho" que une un link con el siguiente) y **base** (la "letra"). Cómo se formaron los primeros nucleótidos es uno de los grandes misterios del origen de la vida.
- **ARN plegado**: el ARN es una sola hebra, pero se dobla sobre sí mismo y sus bases se emparejan (A con U, G con C), formando tramos de doble hélice. Algunos ARN plegados aceleran reacciones (**ribozimas**).
- **Después del mundo de ARN**: competencia y **parásitos** → la burbuja protege a las cadenas que cooperan → la burbuja crece y se **divide** → **especialización** (metabolismo) → el ARN fabrica **proteínas** (el núcleo del ribosoma sigue siendo ARN, un fósil de esa época) → aparece el **ADN** como almacén estable → **LUCA**, el último antepasado común de todos los seres vivos.
- **ATP**: la "pila" de la célula. Tres fosfatos en fila; al romper el último se libera energía. Se recarga rompiendo glucosa. Sin mitocondria, 2 ATP por glucosa; con mitocondria, unos 30.
- **Mitocondria**: era una bacteria que una célula se tragó y no digirió. **Cloroplasto**: igual, pero con un alga (inicio del camino planta).
- **Eslabón** en inglés es *link* (*rung* es el peldaño de una escalera).

## Historia de prototipos

- `pinpals` — pinball 2.5D PVP. Bonito, pero como juego no tenía sentido: acababas machacando las teclas, y el rival no importaba.
- `atraco-temporal` — puzle de bucles temporales (esquivar a tus versiones del pasado). Buena mecánica, pero exige diseñar niveles muy bien pensados.
- `celula` v1 (en el historial de git) — incremental de una bacteria con paneles. Parecía una clase y no se veía progreso al clicar.
- `celula` v2 (**Origen**, actual) — una cadena de ARN en el centro de la pantalla, sin paneles.
- Lección del PVP (por si se retoma): el rival tiene que importar, como en Clash Royale.
