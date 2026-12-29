---
title: Uso diario
description: Hogar, lugares y cajas, la vista de hoja de cálculo, objetos y etiquetas, documentación, búsqueda, movimiento de objetos, vehículos, recordatorios, compartir y el informe de seguro.
---

Kept responde tres preguntas sobre todo lo que tienes: dónde está, qué documentación tiene y
qué necesita después. Esta página recorre las pantallas que hacen eso. Qué de ellas ves
depende de tu rol y de lo que rastrea cada ubicación
([ajustes preestablecidos y roles](/es/users/first-run/#3-crea-tu-primer-hogar)). Para probarlas antes de instalar,
[prueba Kept](/es/try/kept/) con un hogar de ejemplo en tu navegador.

## Hogar

Detalle completo: [inicio](/es/users/home/).

Hogar es lo que te necesita, luego dónde están los objetos. En un teléfono es una columna en este
orden; en una computadora, las ubicaciones y la actividad reciente están a la izquierda, los
accesos directos y Perspectivas a la derecha.

## Ubicaciones, habitaciones y cajas

Detalle completo: [ubicaciones, habitaciones y cajas](/es/users/locations/).

Todo se organiza en un árbol: una **ubicación** (Hogar, Garaje, una unidad de almacenamiento)
contiene **habitaciones y lugares** ("habitación o lugar" es la palabra de Kept para cualquier
lugar), que contienen **objetos**. Un objeto puede ser una **caja o contenedor** que contiene otros
objetos, tanto profundo como desees. Cada ubicación también tiene **Sin ubicar**, para objetos que
todavía no tienen un lugar.

## La vista de hoja de cálculo

Detalle completo: [la vista de hoja de cálculo](/es/users/spreadsheet/).

En una computadora (una ventana de 1024 píxeles de ancho o más), la tabla de una ubicación muestra
cada objeto en ella como una fila, para ordenar muchos objetos a la vez. Los teléfonos mantienen las
listas.

## Objetos

Detalle completo: [cosas](/es/users/things/).

La página de un objeto tiene sus fotos, su nombre y **ID**, su ruta completa, y secciones para lo
que rastrea: **Detalles**, **Documentos y garantías**, **Valor**, **Medidores**, **Préstamos**,
**Reclamos**, **Enlaces**, **Horarios** y **Historial**. Las secciones cuyo módulo está desactivado
en la ubicación no se muestran.

## Capturar y la bandeja de entrada

**Capturar**, la pestaña central en el teléfono, guarda un objeto a partir de su foto en el lugar
que indica la etiqueta de arriba. Guardado sin nombre, empieza como borrador y espera en la
bandeja de entrada; con un proveedor de IA, Kept lo nombra a partir de la foto. Una captura a la que
diste nombre se guarda tal cual, y los valores que la IA lea para ella esperan en la bandeja de
entrada como sugerencias.

### Qué significa Borrador

Un objeto capturado sin nombre se marca como **Borrador**: guardado, en su lugar, con su foto y
su ID corto, pero sin aceptar todavía. Hasta que se acepta, espera en la **Bandeja de entrada**, los totales
de **Inicio** y de **Perspectivas** lo dejan fuera, y la búsqueda lo muestra con el filtro
**Borrador**. Editarlo en su propia página no lo termina; eso lo hace la bandeja de entrada.

### Terminar una captura en la bandeja de entrada

1. **Abre la bandeja de entrada**: la pestaña después de **Capturar** en el teléfono, o **Bandeja
   de entrada** en la barra lateral. **Borradores** muestra solo las capturas que esperan ahí.
2. **Elígelo.** En una computadora, elígelo en la lista y se abre al lado. En el teléfono, cada
   captura es una tarjeta de la lista. En una computadora, la foto de un borrador se ve grande;
   tócala, ahí o en el teléfono, para verla a pantalla completa.
3. **Revisa sus campos.** Un borrador sin nombre aparece como **Objeto sin nombre**: **Editar**,
   escribe el nombre y luego **Guardar**. Los valores que la IA leyó pero no completó esperan como
   sugerencias: **Confirmar** o **Rechazar** cada uno. **Mover** y **Definir tipo** corrigen su
   lugar y su tipo; en el teléfono, estos y **Descartar** están en **Más**.
4. **Aceptar** o **Descartar**. **Aceptar** lo termina, cuando tiene nombre y cada sugerencia está
   confirmada o rechazada; **Guardar** después de **Editar** también lo termina. **Descartar** lo
   manda a la papelera con sus fotos, donde se puede restaurar durante 30 días.

Para terminar varios a la vez, márcalos y luego **Aceptar nombres**. Los borradores sin nombre, o
con valores por confirmar, quedan para que los revises.

### Borradores de una aplicación conectada

Una [aplicación conectada](/es/users/mcp-clients/), como un asistente que lee tus correos de compras, puede añadir
objetos como borradores con `draft_thing` en vez de añadirlos al momento. Cada uno espera en la
bandeja de entrada como una captura, con una línea que dice qué conexión lo añadió, y la tienda,
la fecha, el precio y las notas que leyó. Revísalos y luego **Aceptar** para añadir el objeto con
su compra, o **Descartar**. Hasta que lo aceptes, su compra no cuenta en **Perspectivas**. La tarjeta también muestra los demás campos que puso, como cantidad, tamaño, vencimiento o etiquetas, y enlaza a la página del objeto para los campos propios de su tipo. Una garantía, un préstamo o un horario añadidos a un borrador no aparecen como pendientes ni envían recordatorios hasta que lo aceptes. Lo que
escribió una aplicación se muestra como texto, tal cual lo escribió.

## IDs cortos y etiquetas

Detalle completo: [IDs cortos y etiquetas](/es/users/short-ids/).

Cuando un objeto nuevo llega al servidor obtiene un ID corto: seis letras y dígitos, como `7KQ-4MZ`,
nunca reutilizado. Hasta entonces muestra **ID pendiente**. Una etiqueta lleva el ID como texto y,
en cada rollo pero cinta estrecha de impresora de etiquetas, en un código QR que abre el objeto.
Una etiqueta guarda su código permanentemente, así que una perdida se vuelve a imprimir igual.

## Fotos, recibos, manuales y garantías

Detalle completo: [fotos, recibos, manuales y garantías](/es/users/photos-paperwork/).

Las fotos van en el objeto; todo lo demás va bajo **Documentación**, guardado como el archivo
original:
**Añadir un archivo**, luego indica qué es (Recibo, Factura, Manual, Garantía, Registro,
Comprobante, Documento). Un archivo que Kept aún no puede previsualizarse se mantiene igual y
marcado como **Vista previa no disponible**.

## Buscar

Detalle completo: [búsqueda](/es/users/search/).

**Buscar** encuentra objetos por nombre, marca, serie, ID, lugar o las palabras que la IA agregó como
alias, y agrupa los resultados en objetos, lugares, personas, tiendas y documentos (con un fragmento
del texto del recibo). Los filtros limitan por ubicación, lugar, tipo, etiqueta y estado;
**Búsquedas guardadas** conservan un conjunto de filtro para ti o una ubicación completa. En una
computadora, ⌘K o Ctrl+K abre el mismo buscar desde cualquier lugar.

## Mover objetos

- **Mover** en un objeto selecciona el nuevo lugar o caja. Al moverlo a otra ubicación a la que
  perteneces, avisa quién perderá de vista eso.
- **Mover** en un objeto, o en varios con **Seleccionar**, ofrece todas las cajas, también una caja dentro de otra. En una ubicación con más de 2.000 cajas dice **No aparecen todas las cajas. Busca por nombre para encontrar las demás.** La lista es el árbol de la ubicación, cada caja debajo de su lugar; en cuanto escribes, cada resultado dice dónde está.
- En **Mover**, la × de **Ubicación** o de **Sala, lugar o caja** vacía el campo y abre su lista, así que las siguientes letras que escribas buscan el nuevo; vaciar **Ubicación** vacía también el lugar. **Escanear una etiqueta** junto al lugar lee la etiqueta de un lugar o una caja y la pone ahí, y **Mover aquí** queda listo: escanea la caja, **Mover**, escanea el estante, **Mover aquí**. Una etiqueta de otra ubicación se rechaza hasta que eliges esa ubicación o vacías antes **Ubicación**.
- **La bandeja**: **Recoger** varios objetos (desde su menú o al escanear), luego abre el destino
  y **Mover aquí**, o **Escanear destino**. La bandeja permanece contigo sin conexión.
- **Revisión de caja** en una caja: marca qué hay allí (con un conteo de "encontrados 4 de 6"),
  añadir **Encontrado algo más**, y lo que queda sin marcar se convierte en *ausente*.
- **Marcar como visto** y Ausente mantienen honesto el "último visto", así que un objeto que
  nadie ha visto durante un tiempo aparece en Hogar.
- **Mudanza**: empaqueta en cajas numeradas, síguelas en la furgoneta y escanea cada una al otro
  extremo para desempaquetarla en su habitación ([mudanza](/es/users/moving/)).

## Vehículos y máquinas

Detalle completo: [vehículos y máquinas](/es/users/vehicles/).

Cualquier cosa cuyo tipo sea medido (un coche, un generador, una caldera) tiene **Medidores**:
registra una lectura, registra un servicio, establece horarios por fecha o por lectura, y registra
combustible. **Vehículos** (Hogar y Completo) reúne los vehículos en un solo lugar, cada uno con
pestañas para su resumen, lecturas, servicios, documentos, costos y, en Completo, combustible.

## Recordatorios y notificaciones

Detalle completo: [recordatorios y notificaciones](/es/users/reminders/).

Kept te recuerda sobre horarios vencidos, garantías que están por vencer, plazos de registro,
documentos y objetos que expiran, préstamos vencidos, medidores no leídos recientemente, bajo stock,
miembros que se unen y se van, y límites de gasto de IA. El **Te necesita** del Hogar muestra lo
que vence o está atrasado; la campanita abre el centro de notificaciones, donde **Completar**,
**Posponer**, **Renovar** y **Marcar como devuelto** actúan en el lugar. **Configuración → Yo →
Notificaciones** elige qué te llega y cómo, incluyendo un **Resumen diario**, **Horas silenciosas**
y un enlace privado de fuente de calendario.

## Compartir una ubicación

Detalle completo: [compartir una ubicación](/es/users/sharing/).

Una ubicación se comparte invitando a personas a ella, cada una con un rol y una fecha de fin
opcional ([invitaciones y roles](/es/users/first-run/#5-invita-a-personas)). Los propietarios y
administradores gestionan la página **Miembros** en los ajustes de ubicación; cualquiera excepto
el propietario puede **Salir de esta ubicación**. Tu ubicación personal nunca se comparte.
**Enlaces compartidos** muestran a alguien sin cuenta qué hay en una caja, un lugar o una búsqueda,
solo lectura.

## Informes: el inventario, seguro y reclamos

Detalle completo: [informes, seguros y reclamaciones](/es/users/reports/).

Una ubicación imprime tres documentos: el PDF del inventario, un informe de seguro con totales y
un paquete de reclamación para un incidente.

## Informes de condición (alquiler)

Detalle completo: [informes de estado](/es/users/condition-reports/).

**Informes de condición** en la página de una ubicación registran cómo estaba un hogar alquilado
cuando te mudaste adentro y cuando te mudaste afuera, para una disputa de depósito.

## Perspectivas

Detalle completo: [información](/es/users/insights/).

**Perspectivas** (en la barra lateral, y bajo Más en un teléfono) muestra, en todas tus
ubicaciones con Dinero activado, o una ubicación seleccionada con la ficha **Ubicación**:
