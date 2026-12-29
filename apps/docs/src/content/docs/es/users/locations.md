---
title: Ubicaciones, salas y cajas
description: "El árbol en el que todo está: ubicaciones, salas y lugares, cajas y contenedores, Sin ubicar, los diseños de una ubicación (Lista, Cuadrícula, Grafo, Tabla, Mapa), y Seleccionar para muchas cosas a la vez."
---

Todo está en un árbol: una ubicación (Home, Garaje, una unidad de almacenamiento) contiene **salas y
lugares** ("sala o lugar" es la palabra de Kept para cualquier sitio), que contienen **objetos**. Un objeto puede ser una
**caja / contenedor** que contiene otros objetos, tan profundo como quieras. Cada ubicación también tiene
**Sin ubicar**, para objetos que aún no tienen un lugar.

- En una ubicación, sala o caja, **Añadir aquí** agrega un **Objeto**, una **Caja / contenedor** o una **Sala o
  lugar**, o [mueble con compartimentos](#muebles-con-compartimentos).
- Las listas tienen un cuadro de búsqueda, **+ Filter**, vistas guardadas **Vistas**, y un botón **Visualización** para el
  orden y el agrupamiento. Los filtros están en la dirección, así que una lista filtrada se puede marcar o compartir.
- **Seleccionar** (junto al cuadro de búsqueda, para quien pueda editar objetos) marca objetos en la lista de una
  ubicación, lugar o caja, en Lista o Cuadrícula. Haz clic o toca en cualquier parte de una fila para
  marcarla; **⌘/Ctrl-click** sigue abriendo el objeto en una pestaña nueva. **Shift-click** en una fila (o
  **Shift+Space** en su casilla) para marcar todas las filas desde la última que marcaste. Luego: **Mover**, **Agregar etiquetas…** o **Quitar
  etiquetas…**, **Establecer un campo…**, **Recoger** (en la bandeja), **Imprimir etiquetas**, **Añadir a incidente** y
  **Paquete de reclamación** (dueños y administradores, cuando recibos y garantías están activados), o **Mover a la
  papelera**. La barra es la [Tabla](/es/users/spreadsheet/).
- **Establecer un campo…** da a cada objeto marcado un valor: tipo, marca, modelo, estado y el
  resto. Los cambios esperan, marcados **Aún no guardado**, hasta **Guardar N cambios**; un **Deshacer** deshace
  todo lo guardado. Necesita una conexión. Si alguien cambió uno de ellos mientras tanto, ese
  espera: **Mantener el mío** o **Mantener el suyo**.
- **Mover a la papelera** acepta hasta 200 a la vez y necesita una conexión. Pregunta primero qué pasa
  con lo que hay dentro de una caja (sacarlo, o ponerlo también en la papelera) y sobre cualquier cosa prestada, luego un
  **Deshacer** los trae a todos de vuelta.
- **Orden:** los lugares y objetos se leen **De la A a la Z** con los números en orden (Caja 2 antes que Caja 10), igual
  en la app, sin conexión, en las exportaciones y para las apps de IA. Los pisos van primero, en su propio
  orden. En un lugar, **Visualización → Objetos: ordenar por** ordena sus
  objetos; sus lugares se quedan **De la A a la Z**.
- **Tu propio orden:** en un lugar, **Gestionar → Orden de los lugares aquí → Orden personalizado** pone los
  lugares de dentro en el orden que elijas: arrastra uno por su asa, o usa las flechas arriba y abajo que tiene al lado (también con el teclado y lectores de pantalla). **De la A a la Z**
  vuelve en cualquier momento, y cambiar a **Orden personalizado** otra vez trae tu orden de vuelta. El árbol, el mapa, las exportaciones y las apps de IA lo siguen.
- **Orden de los pisos:** en la página de una ubicación, **Orden de los pisos** fija el orden de los
  pisos de su nivel superior de la misma forma: arrastra uno, o usa las flechas arriba y abajo que tiene al lado. El mapa los
  apila en ese orden, el primero es la planta baja. Los demás lugares del nivel superior de una
  ubicación se quedan **De la A a la Z**. Aparece cuando hay dos pisos, para quien puede editar ahí.
- **Convierte lugares en cajas…** en el **Gestionar** de un lugar lista los lugares de dentro: marca algunos, o
  **Seleccionar todo**, y se convierten en cajas en un paso, cada uno conservando su ID, etiqueta y contenido. Un
  lugar con lugares dentro no se puede marcar: una caja solo contiene objetos. El **Deshacer** del aviso los convierte
  de nuevo en lugares, como estaban; se queda en el historial durante 7 días.
- **El asistente y las apps de IA** pueden hacer lo mismo: renombrar un lugar, cambiar su tipo o su icono, moverlo,
  establecer sus campos, el orden de los lugares en él o de los pisos del nivel superior, y convertir lugares en cajas (`update_place` y
  `turn_into_boxes`, [clientes MCP](/es/users/mcp-clients/)). El asistente muestra una tarjeta para confirmar
  primero; Deshacer funciona como en la app.
- **El árbol de lugares** (al lado de la página en una computadora, **Todos los lugares** en un teléfono) muestra las cajas bajo
  su lugar con cuántos objetos hay en cada una, hasta 50 por lugar, luego **+N cajas**. La flecha
  junto a un lugar pliega lo que está debajo; **Contraer todo** y **Abrir todo** hacen cada lugar a la vez.
  Kept recuerda tus pliegues para tu cuenta, en cada dispositivo. Los lugares por encima de la página en la que
  estás se quedan abiertos, incluso después de **Contraer todo**.
- **Arrastra objetos sobre él:** arrastra un objeto de una lista (la de una ubicación, un lugar o una caja) sobre un lugar o una caja del árbol, o sobre un lugar de la lista, y se mueve allí. Con **Seleccionar** activo, arrastra uno de los objetos marcados para moverlos todos. Un lugar que no puede recibirlos no se ilumina: donde ya están, una caja sobre sí misma o una ubicación que solo puedes ver. Un solo objeto soltado sobre un bastidor abre su posición para darle una unidad; hasta entonces el bastidor lo muestra sin colocar. **Deshacer** en el aviso los devuelve. Sin arrastrar (teclado, lector de pantalla, teléfono o tableta): **Seleccionar**, marca y luego **Mover**.
- **Dónde va:** al lado de la página desde 1280 px de ancho, dentro de ella (**Todos los lugares**)
  en una ventana más estrecha. **Configuración → Yo → Visualización → Árbol de lugares → Siempre al
  lado** lo mantiene al lado de la página también en una ventana más estrecha: desde 768 px con la
  barra lateral contraída, desde 1024 px con ella abierta. Un teléfono siempre lo muestra dentro de
  la página: a su lado, la página quedaría demasiado estrecha para leerla. Este dispositivo recuerda
  la elección.
- **Su ancho** (siempre que esté al lado de la página): arrastra la línea en el borde del árbol, o enfócala
  y usa las teclas de flecha, Inicio y Fin. **Contraer lugares**, el botón en la parte superior del árbol,
  lo pliega para dejar toda la página libre; **Expandir lugares** lo trae de vuelta. Este dispositivo recuerda
  ambos.
- **Conserva su sitio:** abre un lugar o una caja desde el árbol, y en la página siguiente el árbol sigue
  desplazado donde estaba, así recorres las cajas de una habitación una tras otra. Si llegas desde la búsqueda,
  un enlace o una etiqueta escaneada, se desplaza para mostrar la fila de la propia página. Con el teclado, el
  foco se queda en esa fila. **Volver arriba**, tras la última fila de un árbol largo, vuelve a la ubicación.
- En una ubicación, **Ordénalos** recorre Sin ubicar un objeto a la vez con un seleccionador de lugares.
- Una caja abierta desde su etiqueta muestra una cuadrícula de fotos de lo que hay dentro.
- **Diseños:** la página de una ubicación cambia entre **Lista**, **Cuadrícula**, **Grafo**, **Tabla** y
  **Mapa**, cada uno con su icono. **Grafo** dibuja la ubicación como un grafo de sus pisos, salas, cajas
  y objetos, en 2D o 3D ([El grafo](/es/users/graph/)). **Tabla** muestra sus objetos como una hoja de cálculo,
  en una pantalla de 1024 px de ancho o más ([La hoja de cálculo](/es/users/spreadsheet/)), así que un teléfono muestra
  Lista, Cuadrícula, Grafo, Mapa. **Mapa** muestra la ubicación en 3D, piso por piso, con sus salas,
  estantes y cajas ([El mapa de la ubicación](/es/users/location-map/)). El menú **Visualización** de la lista ofrece
  la misma opción. La página de un lugar (no Sin ubicar) también tiene el interruptor, sin Tabla. Kept
  recuerda el diseño para cada ubicación y cada lugar en ese dispositivo.
- **Cuadrícula** muestra los lugares y objetos de una ubicación o sala como fichas, bajo los mismos encabezados **Lugares** y
  **Objetos** que Lista; cada encabezado se pliega. **Visualización → Tamaño** elige **Pequeño**, **Medio** o **Grande** (3, 2 o 1 por fila en un teléfono), y Kept recuerda tu tamaño en ese
  dispositivo.
- En una computadora o tableta, la barra lateral marca la ubicación en la que estás: en su página, y en sus
  salas, objetos, cajas y configuración.
- **Una foto de portada:** una habitación, un rincón, un mueble o un compartimento tiene foto de portada, como un objeto. En la página del lugar, **Añadir una foto de portada** toma una con **Tomar una foto** o **Elegir una foto**, o elige una de las fotos del lugar; **Cambiar la portada** lo hace de nuevo. La portada se ve arriba en la página del lugar, en su fila y su ficha en Lista y Cuadrícula, en la búsqueda, en la tarjeta del mapa y al escanear su etiqueta; sin ella se ve su icono. **Editar fotos** fija el orden y la portada ([Fotos](/es/users/photos-paperwork/)). Pueden hacerlo propietarios, administradores y miembros; los espectadores la ven. Las [fotos de habitaciones](/es/users/room-photos/) pueden conservar una foto como portada de la habitación.
- **Un icono propio:** una habitación, un rincón, un mueble o un compartimento muestra el icono de su tipo hasta que elijas otro. En la página del lugar, **Renombrar → Cambiar icono** abre el selector de iconos: primero habitaciones y muebles, y su búsqueda encuentra cualquier otro icono. **Usar el icono del tipo** vuelve a él. Se ve en el árbol de lugares, en las listas, en la búsqueda y al elegir un lugar al que mover algo, y el historial muestra el anterior y el nuevo. Pueden cambiarlo propietarios, administradores y miembros, y **Deshacer** recupera el anterior.

![Una ubicación en Cuadrícula con fichas Pequeñas: el encabezado Lugares, 9 sobre las salas, luego el encabezado Objetos, 20+ sobre los objetos, seis fichas por fila, cada una solo con su nombre](../../../../assets/screens/grid-desktop-light.webp)

![La misma cuadrícula en el tema oscuro](../../../../assets/screens/grid-desktop-dark.webp)

Los enlaces usan IDs, nunca la ruta, así que mover un objeto nunca rompe un enlace a él.

## Muebles con compartimentos

Un estante de cubos, una estantería o una cómoda es un lugar, y cada cubo, estante o cajón es un
lugar dentro de él, con su propio nombre, etiqueta y, si quieres, su propio código. Un bastidor de servidores también es un mueble, medido en unidades
de rack ([Bastidores](#bastidores)).

- **Añadir aquí → Sala o lugar → Mueble con compartimentos…** crea el mueble y todos sus
  compartimentos en un solo paso. Elige una plantilla: un estante de cubos 1 × 4, 2 × 2, 2 × 4, 4 × 4 o 2 × 8,
  una estantería (6 estantes), una cómoda (9 cajones) o un estante modular (4). Cambia el número de
  estantes o cajones antes de agregarlo. El tipo del mueble es **Muebles**; sus compartimentos
  son **Cubo**, **Estante** o **Gaveta**.
- **Cómo se coloca:** un estante de cubos que no es cuadrado puede estar **De pie** o tumbado **De lado**.
  Un 2 × 4 de pie son 4 filas de 2; de lado, 2 filas de 4. Los compartimentos se construyen según cómo se coloca.
- **Conteo:** desde la esquina superior izquierda, fila por fila, como lo ves frente a ti. Un 4 × 4 es Cubo 1
  hasta Cubo 16; un 2 × 4 de lado tiene del 1 al 4 en la fila superior y del 5 al 8 debajo. La hoja muestra los
  números antes de que lo agregues. **Nombres de compartimento** usan `{n}` para el número, `{row}` y
  `{col}` para dónde está. `{parent}` es el código propio del mueble y `{parent_name}` su nombre: `{parent}-F{row:02}{col:02}` nombra los cubos `KX06-F0101` y así sucesivamente.
- **Códigos:** **Su propio código** le da al mueble un código (`KX01`), y **Códigos de compartimento** un
  patrón para los compartimentos, como `{parent}-F{col:02}{row:02}`: `{parent}` es el
  código del mueble, `{col:02}` la columna con dos dígitos. Un 4 × 4 obtiene entonces `KX01-F0101` hasta `KX01-F0404`. Cada código se verifica contra la regla de formato de la ubicación (**Configuración → la ubicación → General → Tus propios códigos**) y
  contra los códigos que ya están; si uno no encaja, no se crea nada y Kept nombra el código.
  Escanear o buscar un código encuentra su compartimento.
- **Deshacer:** el **Deshacer** del aviso pone el mueble y sus compartimentos en la papelera y libera
  sus códigos, siempre que no se haya agregado nada en ellos ni se haya cambiado nada desde entonces. **Restaurar** desde la papelera recupera los códigos, salvo que otra cosa tenga ya alguno.
- **Etiquetas:** en el mueble nuevo, **Etiqueta todo aquí** imprime una etiqueta para él y para cada
  compartimento, en orden de conteo.
- **Su página** muestra los compartimentos como se coloca, numerados como están sus etiquetas. Toca uno para abrirlo.
  **Imprimir sus etiquetas** imprime todos de nuevo, en orden de conteo, con los nombres que tienen ahora.
- **Mover a la papelera:** sus compartimentos van a la papelera con él y vuelven con él al
  **Restaurar**. Si hay algo en él o en algún compartimento, Kept pregunta solo por eso:
  **Moverlos a** la habitación donde está (o **Elige otro lugar**), o **Tíralos también**. Una caja
  se mueve tal cual, con lo que tiene dentro. Un lugar que agregaste tú al mueble cuenta como algo
  que hay en él. El **Deshacer** del aviso devuelve cada cosa a su compartimento. Sus códigos y los de sus compartimentos quedan libres de inmediato; **Restaurar** o **Deshacer** recupera cada uno salvo que otra cosa lo tenga ya.

### Añadir compartimentos a un lugar

Un estante, un armario o un baúl que creaste como un lugar normal puede tener compartimentos más
tarde, sin volver a crearlo.

- **Añadir compartimentos…** está en **Gestionar**, en la página de un lugar que no tiene ninguno.
  Rellénalo como **Mueble con compartimentos…**: una plantilla, cómo se coloca, el número de
  estantes o gavetas, y los nombres y códigos de los compartimentos. No se pide nombre ni lugar
  superior: es este lugar.
- El lugar conserva su nombre, su tipo, sus códigos, su etiqueta, su foto y lo que contiene, y nada
  se mueve. Sus compartimentos se crean dentro de él.
- `{parent}` en un nombre o en un patrón de código es el primer código propio del lugar. Un lugar sin
  código no puede usar `{parent}` en **Nombres de compartimento** ni en **Códigos de compartimento (opcional)**: Kept
  lo dice y no crea nada. Usa un patrón sin él, y deja los códigos vacíos si no quieres ninguno.
- En **Orden personalizado**, los compartimentos nuevos van después de los lugares que ya hay en él. De la
  A a la Z, se ordenan con ellos.
- **Deshacer** vuelve a quitar los compartimentos, siempre que desde entonces no se haya puesto nada en
  ellos ni haya cambiado nada: ningún objeto ni lugar en uno, ningún cambio de nombre, ningún código,
  ningún orden nuevo entre ellos. Se rechaza si el mueble se giró, se fusionó, se dividió o cambió de
  distribución, y después de **Etiqueta todo aquí**, porque eso da ID cortos a los compartimentos.
  Cambiar el nombre del propio lugar o moverlo no lo impide. Después vuelve a ser un lugar normal y
  ofrece otra vez **Añadir compartimentos…**; **Restaurar** desde la papelera los devuelve como lugares
  normales dentro de él, con sus códigos, salvo que otra cosa tenga ya alguno.
- **Dónde no se ofrece:** la app no muestra **Añadir compartimentos…** en un mueble que ya tiene
  compartimentos (cambia su distribución), un bastidor, un compartimento, la zona **Sin ubicar**, un
  piso, ni un lugar que todavía contiene compartimentos de otro mueble que
  una versión anterior dejó ahí al moverlos o fusionarlos (sácalos primero). Si se pide directamente,
  por la API o una app de IA, Kept rechaza cada caso con su propia frase.
- **Un mueble guardado como sala:** un lugar añadido en la cima de una ubicación o en un piso es una
  **Sala** si no elegiste otro tipo. Ahí **Añadir compartimentos…** sale atenuado: cambia primero su tipo en **Renombrar** a **Armario** o **Punto**.
- **Las apps de IA** pueden hacerlo con `update_place` y una `template` ([clientes MCP](/es/users/mcp-clients/#las-herramientas)).

### Girar el mueble

**Gíralo…** en la página del mueble, para un estante de cubos que no es cuadrado.

- **Su parte superior se fue:** **A la derecha** o **A la izquierda**, según lo mires de frente. Cada compartimento se mueve
  con la unidad, con sus objetos y su etiqueta impresa.
- Cada vez se pregunta sobre sus compartimentos, porque las etiquetas ya están puestas:
  - **Renumerar:** cada compartimento obtiene el número, nombre y código del lugar donde ahora está, contado
    de nuevo desde la esquina superior izquierda. Un código antiguo aún funciona: abre el compartimento que ahora está en el lugar que nombró. Vuelve a imprimir las etiquetas para los nuevos nombres.
  - **Mantener los códigos:** solo cambia cómo se coloca. Cada compartimento conserva su número, nombre y
    códigos.
- La hoja muestra la nueva cuadrícula antes de girarlo. Un nombre o un código que escribiste tú se queda con
  su compartimento en cualquier caso.
- **Deshacer** lo devuelve atrás, números, nombres y códigos incluidos, siempre que nada en él haya cambiado
  desde entonces.

### Combinar y dividir compartimentos

Un inserto de cubo o un estante retirado une dos o más compartimentos en uno.

- **Fusionar o dividir…**, luego toca compartimentos uno al lado del otro que formen un rectángulo, y **Combinar**.
  El de la esquina superior izquierda se queda, con su número, nombre y código. Los demás van a la papelera; sus códigos
  y etiquetas impresas abren el compartimento combinado, y lo que había en ellos se mueve a él.
- Para dividir un compartimento combinado, tócalo y **Dividir**. Cada celda regresa con su código y su
  etiqueta; los objetos se quedan en el de la esquina superior izquierda.
- **Deshacer** revierte cualquiera de las dos acciones. Los compartimentos que **Deshacer** quita
  van a la papelera, y **Restaurar** desde la papelera los devuelve, con sus códigos, salvo que otra
  cosa tenga ya alguno.
- **Tus propias plantillas:** **Configuración → Cuenta → Plantillas → Muebles** tiene las plantillas de lugar propias
  de la cuenta: cubos a lo ancho y hacia arriba (de pie), estantes o cajones, los tipos, los nombres y
  el patrón de código, compartidos con las ubicaciones que elijas. Los dueños y administradores las crean; cualquiera que
  pueda agregar lugares las usa.
- **Imagen, enlace y medidas de una plantilla:** una plantilla puede tener una imagen (una foto del producto o un dibujo), un enlace del producto y sus medidas exteriores en centímetros. Los muebles hechos con ella muestran la imagen, marcada **De la plantilla**, hasta que tengan una foto propia. **Copiar** en una plantilla abre el formulario con sus valores y su imagen, con el nombre «… (copia)»; una plantilla nueva puede **Empezar a partir de** una incluida o una tuya.
- **Las apps de IA** pueden hacer lo mismo: `create_place` toma una `template`, y `update_place` una `template`, un `turn` o un `layout`
  ([clientes MCP](/es/users/mcp-clients/#las-herramientas)); ahí un cambio de distribución solo añade y no quita ningún compartimento. Combinar y dividir se quedan en la app. `list_place_templates` lista las plantillas incluidas y las tuyas, `create_place_template` crea una o copia una con `from`, y `update_place_template` cambia una; `create_place` también acepta una plantilla por su nombre.

### Cambiar la distribución

**Cambiar distribución…** en la página del mueble, cuando una estantería de cubos gana una fila, una librería pierde un estante o los cubos pasan a ser gavetas.

- **Sus compartimentos son**: **Cubos**, **Estantes** o **Gavetas**. Los estantes y las gavetas son una columna, así que pasar de cubos a gavetas deja una columna.
- **Tamaño:** cubos de **Ancho** y **Alto**, o cuántos estantes o gavetas, tal como está ahora.
- **Las filas nuevas van** **Abajo** o **Arriba**, y **Las columnas nuevas van** **A la derecha** o **A la izquierda**; en estantes y gavetas dice **Los nuevos van**. Al hacerlo más pequeño, la misma elección es **Filas quitadas** y **Columnas quitadas**, o **Quitados** en estantes y gavetas: salen por ese extremo.
- **Sus compartimentos** se pregunta cada vez, como al girar. **Renumerar** los cuenta de nuevo desde arriba a la izquierda, cada uno con el número, el nombre y el código de donde queda ahora; se libera el código cuyo lugar desaparece. **Mantener los códigos** conserva cada número, nombre y código, y numera los compartimentos nuevos después de ellos y de los que mandaste solos a la papelera. **Renumerar** no cuenta lo que está en la papelera, así que al restaurar uno más tarde puede repetirse un nombre.
- La hoja muestra la cuadrícula tras el cambio, los compartimentos nuevos marcados como **Nuevo** y la lista **Quitados**, con lo que contiene cada uno. Se rechaza un corte que atraviese un compartimento fusionado: divídelo primero.
- **Lo que contienen va a** solo se pregunta cuando un compartimento quitado contiene algo: el propio mueble o un compartimento que se queda. Solo van a la papelera los compartimentos vacíos, y sus códigos quedan libres al instante.
- **Deshacer** lo deja como estaba, con compartimentos, códigos y contenido, siempre que nada haya
  cambiado en él desde entonces. Los compartimentos que **Deshacer** quita van a la papelera, y
  **Restaurar** desde la papelera los devuelve, con sus códigos, salvo que otra cosa tenga ya
  alguno.
- **Restaurar** desde la papelera devuelve un compartimento quitado como un lugar normal dentro del mueble, no a su cuadrícula; **Deshacer** lo devuelve a la cuadrícula, salvo que desde entonces tenga compartimentos propios: entonces también vuelve como un lugar normal.
- **Un compartimento que mandas solo a la papelera** conserva su lugar en la cuadrícula: un cambio de distribución o un giro lo mueve con su fila y su columna, y **Restaurar** o **Deshacer** lo devuelve ahí. Si se quitó su fila o su columna, o su lugar está ocupado, vuelve como un lugar normal dentro del mueble.
- **Un compartimento que mueves a otro lugar** sale de la cuadrícula y allí es un lugar normal. **Deshacer** lo devuelve a su sitio si sigue libre.

### Bastidores

Un bastidor de 19 o de 10 pulgadas es un mueble que se mide en unidades de rack (U). Un equipo es un
objeto dentro: cuántas unidades ocupa y en qué unidad empieza.

- **Añadir aquí → Sala o lugar → Mueble con compartimentos…** y luego una plantilla de bastidor:
  **Bastidor de 19 pulgadas, 42U**, **Bastidor de 19 pulgadas, 24U**, **Bastidor de pared, 12U**,
  **Bastidor de pared, 6U** o **Bastidor de 10 pulgadas, 8U**. Cambia sus **Unidades** (de 1 a 60)
  y si van **Numeradas desde** **Abajo** (U1 abajo, lo habitual) o **Arriba**. Un bastidor no tiene
  compartimentos; **Su propio código (opcional)** sigue disponible.
- **Su página** muestra el bastidor (**Vista desde** **Frontal** o **Trasera**) de arriba abajo: cada
  equipo en sus unidades (`U11`, `U5–U6`) y las unidades libres entre ellos como **Vacío**. Las
  unidades se escriben como las imprimen los rieles, en todos los idiomas.
- **Poner un equipo:** mueve un objeto al bastidor como a cualquier lugar. Aparece en **Aún sin
  colocar**, y **Colocarlo** pregunta **Empieza en** (su unidad más baja, o la más alta en un
  bastidor numerado desde arriba), **Altura** en unidades de rack (también medias, como 1,5),
  **Cara** (**Frontal** o **Trasera**) y **Profundidad**. **Fondo completo** ocupa la unidad por las
  dos caras; **Medio fondo**, solo por la suya, así un switch delante y una bandeja detrás pueden
  compartir unidad.
- **Rechazado:** dos equipos en la misma unidad y la misma cara, o un equipo que pasa del tope del
  bastidor. Kept nombra el equipo que ya está y no guarda nada.
- **Altura 0** es un equipo junto a los rieles, como una regleta: no ocupa unidad y aparece en
  **Junto a los rieles (0U)**.
- **La página del objeto** muestra **En el bastidor**: el bastidor, las unidades y la profundidad,
  con **Cambiar**. **Quitarlo de su unidad** libera la unidad y deja el objeto en el bastidor.
- **Sacar un equipo** del bastidor libera su unidad; si vuelve, queda otra vez **Aún sin colocar**.
  **Deshacer** devuelve una posición, salvo que alguien haya ocupado esa unidad desde entonces.
- **Tus propias plantillas de bastidor:** en las plantillas de muebles de los ajustes de la
  cuenta, elige **Bastidor** en **Compartimentos**, luego sus **Unidades**, **Numeradas desde**,
  **Ancho del bastidor** (19 o 10 pulgadas) y **Montado**. Un bastidor no tiene compartimentos,
  así que no hay nombres ni códigos para ellos. Aparece con los bastidores incluidos al añadir un
  mueble y crea ese bastidor; **Empezar a partir de** toma uno incluido y **Copiar** copia el tuyo.
- **Mover el equipo** en su página: arrastra una pieza a unidades libres (con el ratón), o pulsa
  **Mover**, luego las flechas arriba y abajo, cada paso leído en voz alta («U9, toda la
  profundidad»), y Enter para dejarla o Escape para devolverla (si el foco sale de ella, también
  vuelve). No se guarda nada hasta dejarla; **Deshacer** la devuelve.
- **Poner algo aquí** en unidades libres: busca una cosa de esta ubicación por nombre o código, o
  escribe un nombre en **O añade una cosa nueva**, y di dónde va en la ventana que se abre en esas
  unidades. Una cosa de otro sitio entra en el bastidor al guardar; si su unidad se ocupó
  mientras tanto, vuelve a donde estaba.
- **Cambiar el bastidor** cambia sus **Unidades** y **Numeradas desde**. El equipo se queda donde
  está; solo cambian los números de sus unidades. Menos unidades se rechazan mientras haya equipo
  por encima del nuevo tope («Switch está por encima de U10: bájalo primero.»).
- **Configurar como bastidor:** un lugar dibujado en el mapa como bastidor de servidores o de
  pared muestra **Configurar como bastidor** en su página, con las unidades de su forma. Lo que
  tiene dentro se queda, **Aún sin colocar**. **Deshacer** lo revierte mientras no se coloque
  equipo en él.
- **Direcciones de unidad:** un bastidor con código propio tiene una dirección por unidad, su
  código y la unidad: `RACK1-U12`. Escanéala o búscala para abrir el equipo de esa unidad, o el
  bastidor en esa unidad si está libre; el mismo código en dos ubicaciones pregunta cuál. Un
  código real, número de serie o código de barras con ese texto siempre gana. Las direcciones
  necesitan conexión.
- **Sin conexión**, la página de un bastidor se lee de la copia del teléfono; mover equipo espera
  a la conexión.
- **Las apps de IA** pueden hacer lo mismo: `create_place` acepta una plantilla de bastidor con
  `units` y `numbering`; `update_place` acepta `rack` (`units`, `numbering`, `width` 19 o 10,
  `mount` floor o wall) para configurar un lugar como bastidor o cambiarlo; `update_thing` acepta
  `rack_units` y `rack_at`; y `search_things` encuentra el equipo en una dirección ([Clientes MCP](/es/users/mcp-clients/#las-herramientas)).

## Su icono

Cada ubicación puede tener su propio icono, para que Casa, Garaje y un trastero se vean distintos.

- **Elegirlo:** **Configuración de ubicación → General → Icono**, para propietarios y
  administradores. **Cambiar icono** abre el selector de iconos de los tipos: primero casas,
  edificios y otros lugares, y su búsqueda encuentra cualquier otro icono. Elegir uno lo guarda.
- **Dónde aparece:** el menú, Inicio, Más, las ubicaciones en Configuración (también las
  eliminadas), la búsqueda, la página de la ubicación y el centro de su grafo.
- **Sin elegir:** aparece el icono del tipo, como antes. **Usar el icono del tipo** vuelve a él.
- Todos los que pueden abrir la ubicación ven su icono. El historial dice quién lo cambió y cuándo.
  Una exportación de la ubicación lo lleva, e importar esa exportación lo recupera.

## Medidas: ¿cabe aquí?

Un lugar puede tener medidas, y un objeto también ([Objetos](/es/users/things/#tamaño)), así Kept te dice
si algo cabe antes de moverlo.

- **El interior de un lugar:** en su página, **Tamaño → Añadir medidas**: su ancho, fondo y alto
  por dentro, en tus unidades (**Configuración → Yo → Visualización → Unidades**). Un armario, un cajón, un
  estante. Indica las tres o ninguna.
- **Un mueble** toma también sus medidas **Por fuera**, y cada compartimento saca su interior de
  ellas: el ancho repartido entre sus columnas y el alto entre sus filas, menos las tablas como las
  dibuja el mapa (el marco y los separadores de una estantería de cubos; las tablas de 18 mm, el
  zócalo y el fondo de una librería o una cómoda; los postes y baldas de una estantería abierta, con 40 cm como mucho sobre la de arriba). La página de un compartimento dice **Según las
  medidas de** su mueble. Dale a un compartimento su propio interior si su estante está en otro
  sitio; el suyo manda. Una estantería de cubos sin medidas toma los cubos de 33 cm que el mapa
  dibuja para ella.
- **Al mover un objeto** con medidas a un sitio con interior, una caja incluida, la ventana de
  mover dice **Cabe**, **Cabe girado** (un cuarto de vuelta en el suelo: ancho y fondo
  intercambiados), o qué sobra y cuánto, en la posición que más se acerca: **Sobran 4 cm de ancho y
  sobran 2 cm de alto**. Kept nunca lo tumba de lado ni impide el movimiento: una caja blanda cede
  y una tapa se quita. Si falta una medida, no dice nada.
- **Las habitaciones** no tienen medidas aquí: su tamaño es su rectángulo en el
  [mapa](/es/users/location-map/#el-tamaño-real-de-una-habitación).
- **Bastidores:** el equipo con medidas se compara con el ancho y el fondo del bastidor (su alto son
  sus unidades). La abertura de un bastidor de 19 pulgadas es de 450 mm salvo que le des un
  interior; su fondo cuenta cuando se lo das. La página del bastidor, **Colocarlo** y la del objeto
  dicen **Sobran 5 cm de fondo**; la posición se guarda igual, porque un equipo profundo puede
  sobresalir por detrás.
- **Apps de IA:** `add_thing` y `update_thing` aceptan `size` (sus medidas por fuera) e
  `inside`, y `update_place` acepta `inside` y `outside`, cada uno `[ancho, fondo, alto]` en
  milímetros, null para borrar uno; `get_thing` los devuelve ([Clientes MCP](/es/users/mcp-clients/#las-herramientas)).

## Su posición

La posición de una ubicación permite que **Sugerir dónde estoy** de Capturar la elija cuando estás
allí ([Kept en tu teléfono](/es/users/phone-app/#cámara-galería-y-escaneo)).

- **Configurarla:** **Configuración de ubicación → General → Posición**, para propietarios y
  administradores. **Usar dónde estoy ahora** lee la posición del teléfono una vez (el navegador
  pregunta antes) y rellena **Latitud** y **Longitud**; o escríbelas en grados, como 30.0444 y
  31.2357. Luego **Guardar**. **Quitar posición** la borra. Personal no tiene: va contigo a donde
  vayas.
- **Con HTTP simple** los navegadores se niegan a dar la posición: escríbela tú.
- **Abrir en mapas** abre OpenStreetMap en la posición guardada, en una pestaña nueva. Solo entonces
  la posición sale de Kept.
- **A qué distancia:** Capturar sugiere una ubicación cuando el teléfono está a 150 m o menos de su
  posición, la más cercana si hay dos. 150 m abarcan una casa y su jardín más el error habitual de
  un teléfono en interiores, y aun así distinguen dos calles.
- **Quién la ve:** propietarios y administradores, en esta página; y los teléfonos de quienes añaden
  cosas allí, para la sugerencia. Los espectadores y los enlaces compartidos nunca la reciben. El
  historial dice que la posición cambió, quién la cambió y cuándo, nunca dónde. Una exportación de
  la ubicación la incluye, e importar esa exportación la recupera.

## Ocultar Personal

Todos obtienen una ubicación **Personal**. Si no te sirve, activa **Ocultar Personal** en
**Configuración → Yo → Tus ubicaciones**, y desactívalo para volver a mostrarlo en cualquier momento. Es tu propia
preferencia: nadie más ve un cambio.

- **Desaparece de:** las ubicaciones del menú, Home, listas, búsqueda y sus filtros. Un módulo que solo
  rastrea Personal (Vehículos, por ejemplo) sale del menú con él.
- **Sin cambios:** todo lo que hay en ella. Un enlace a Personal o a un objeto en ella todavía lo abre. Ocultar
  es ordenar, no protección: no bloquea nada.
- **Los recordatorios aún te llegan**, como notificaciones, en el resumen y en la fuente del calendario. Désactívalos
  en **Configuración → Yo → Notificaciones**, donde Personal sigue apareciendo.
- **Capturar** comienza en tu otra ubicación, o en Personal si no puedes agregar objetos en ningún otro lado.
- **Importar** ofrece las otras ubicaciones que posees o administras, o Personal si no hay ninguna. Una
  importación pasada aún se abre desde Actividad, sin importar adónde fue.
- **Mantener disponible sin conexión** en **Configuración → Este dispositivo** conserva la fila de Personal mientras su copia está en el dispositivo, así que puedes desactivarlo.
- **Exportar mis datos** lleva la primera otra ubicación que posees, y Personal permanece en **Exportar una
  ubicación**. Si no posees ninguna otra ubicación, lleva Personal.
- **Tu clave personal de IA** también paga por una ubicación que posees y usas solo, cuando la cuenta de esa
  ubicación no tiene una clave propia. Nunca paga por una ubicación compartida.
- **El asistente** deja fuera Personal, a menos que lo abras desde Personal. **Conexiones** (tokens
  personales y apps conectadas) conservan las ubicaciones que les diste, ocultas o no.

No puedes ocultarla mientras sea tu única ubicación. Si se convierte en tu única ubicación después (te
vas, te eliminan, se elimina la otra ubicación), vuelve a mostrarse sola, y se oculta de nuevo cuando tengas otra.

## Relacionado

- [Uso diario](/es/users/everyday-use/) para ver el panorama general.
- [Etiquetas](/es/users/tags/) para qué es un objeto además de dónde está.
- [Compartir una ubicación](/es/users/everyday-use/#compartir-una-ubicación) para dejar entrar a la gente a una.
