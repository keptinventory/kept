---
title: Fotos, recibos, manuales y garantías
description: Fotos en el objeto y a pantalla completa, archivos bajo Documentación, modos de captura que rellenan un recibo o una etiqueta, Correo entrante, y cómo las reclamaciones muestran qué ahorró una garantía.
---

Las fotos van en el objeto; todo lo demás va bajo **Documentación**, guardado como el archivo original:
**Añadir un archivo**, luego indica qué es (Recibo, Factura, Manual, Garantía, Registro, Comprobante,
Documento).
Un archivo que Kept no puede previsualizar aún se guarda igualmente y se marca **Vista previa no disponible**.

Un recibo también puede ir en la **Compra** del objeto: allí pertenece a la compra, y cada
objeto comprado con el mismo recibo lo muestra ([Things](/es/users/things/)). Bajo Documentación es
del propio objeto.

**Nombrar el archivo** con el lápiz al lado: "Seguro 2026", "Tarjeta de registro".
Un documento o
recibo conserva su propio nombre de archivo cuando lo agregas ("Insurance 2026.pdf" es "Insurance 2026"); una
foto no lo hace.
La lista muestra el nombre, con su tipo debajo, y la biblioteca de Documentación lo encuentra
por su nombre; deja el nombre vacío para mostrar su tipo nuevamente.
Los miembros nombran los archivos que
agregaron, los propietarios y administradores cualquier archivo.
Los documentos de un coche, el contrato de
alquiler de una casa y los manuales de una habitación se nombran de la misma manera.

- **En el móvil o la tableta:** **Tomar una foto**, debajo de la foto en la página de un objeto, abre la cámara. **Añadir una foto** elige entre las fotos que ya tienes en el dispositivo.
- **Suelta para añadir:** arrastra fotos y archivos desde tu ordenador a la página de un objeto. Mientras arrastras, la página dice adónde van: las fotos a sus fotos, como **Añadir una foto**, y cualquier otro archivo a Documentación como Documento con su propio nombre, como **Añadir un archivo**. Se aplican los mismos límites y mensajes. Pueden hacerlo propietarios, administradores y miembros; la página de un lector no acepta archivos, y **Añadir una foto** y **Añadir un archivo** siguen ahí para el teclado.
- **Una foto a pantalla completa:** toca la foto en la parte superior de la página del objeto, o la de un borrador en la bandeja de entrada. Se abre ajustada a la pantalla, toda la foto sin importar cuán alta o ancha sea. Desliza, las flechas del teclado, o **Foto anterior** y **Siguiente foto** recorren sus fotos. **+** (Acercar) o un doble-clic muestra la foto a su tamaño completo, para desplazarse; **−** (Alejar) la ajusta a la pantalla nuevamente. En un teléfono, un pellizco usa el zoom propio del navegador. **×** (Cerrar), Escape o Atrás lo cierran, y la página permanece en la foto donde la dejaste. Una foto ya mostrada en la página también se abre sin conexión.
- **La portada y el orden:** **Editar fotos**, debajo de la foto, muestra las fotos del objeto en orden. La primera es la **Portada**, la que se ve en las listas y arriba en la página. **Hacer portada** pone una foto la primera; arrastra una foto sobre otra, o usa las flechas junto a cada foto (**Mover la foto 1 antes**, **Mover la foto 1 después** y así), para cambiar el orden. La papelera quita una foto, después de que Kept pregunte; el archivo sigue ahí hasta que se purga. Quien puede editar el objeto decide el orden; los miembros quitan las fotos que añadieron, los propietarios y administradores cualquiera. Consejo: fotografía primero la placa de características, para que la captura la lea, y luego haz portada una foto del objeto entero. Los tokens personales no cambian fotos; lo hace la app.
- **La portada de un lugar:** las habitaciones, rincones, muebles y compartimentos también llevan fotos, y la primera es la portada del lugar, en su página, su ficha, la búsqueda y el mapa. En la página del lugar, **Añadir una foto de portada** (o **Cambiar la portada**) ofrece **Tomar una foto**, **Elegir una foto** o una de las fotos del lugar; **Editar fotos** funciona como en un objeto. El `attach_link` de una app de IA para la foto de un lugar abre esa hoja; ninguna herramienta sube un archivo.
- **Modos de captura** (Objeto, Recibo, Etiqueta, Lectura): con IA conectada, un recibo completa la compra, una etiqueta completa la marca, modelo y número de serie, y los valores sugeridos esperan en el **Bandeja de entrada** para que los aceptes. Los precios, fechas y números de serie nunca se aceptan automáticamente. Un recibo en la **Bandeja de entrada** también se puede descartar: se eliminan sus fotos y lo que se leyó de ellas, y eso no se puede deshacer. Una compra ya confirmada se queda como está, con sus fotos.
- **Correo entrante** (Configuración de ubicación → Correo entrante, propietarios y administradores): Kept revisa una carpeta de un buzón que ya tienes, mediante IMAP, cada 10 minutos. Las fotos y PDFs de cada mensaje, o su texto cuando no tiene ninguno, se convierten en un borrador de recibo en el **Bandeja de entrada**. Sólo el correo que llega después de que te conectas se lee, y nada en el buzón se modifica: ningún mensaje se marca como leído, movido o eliminado. Filtrar los recibos en una carpeta como `Kept`; **Solo de estos remitentes** elimina el ruido, pero una dirección De puede estar falsificada, por lo que no es una verificación de seguridad. Una contraseña incorrecta, o la persona que lo configuró ya no administra la ubicación, lo desactivará hasta que lo guardes nuevamente.
- **Garantías** (Hogar y Completo) muestran una barra de cobertura desde la compra hasta la fecha de fin. Un **reclamo** registra una reparación o reemplazo, y un reclamo que no cuesta nada muestra "La garantía te ahorró". Un [token personal](/es/users/mcp-clients/#crea-un-token-personal) lee las garantías de un objeto (`GET /api/v1/things/{id}/warranties`), también las de por vida y las terminadas, con los datos de cada documento pero nunca un enlace a su archivo. Uno que puede cambiar cosas añade una garantía (`POST` a la misma dirección), y puede deshacerlo durante 7 días mientras nadie la haya editado ni le haya añadido un reclamo o un documento. Editar, eliminar y los reclamos se quedan en la app.
- **Documentación** en el menú son los propios documentos de la ubicación (el contrato de alquiler, el seguro del hogar), y **Expirando** enumera objetos, documentos y garantías por fecha. El texto en los PDFs es buscable.

## Relacionado
- [Fotos de habitación](/es/users/room-photos/) para fotografiar una habitación completa de modo que los objetos puedan encontrarse por vista.
- [Informes, seguros y reclamaciones](/es/users/everyday-use/#informes-el-inventario-seguro-y-reclamos) para el lado del asegurador de una reclamación.
- [Uso cotidiano](/es/users/everyday-use/) para la visión más amplia.
