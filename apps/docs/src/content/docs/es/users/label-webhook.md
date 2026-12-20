---
title: Webhook de etiquetas
description: "Envía una etiqueta a un servicio de impresión propio en lugar de imprimir en el navegador: cómo configurarlo, qué envía Kept, cómo se firma y cómo imprimir por la API."
---

Un **webhook de etiquetas** hace que **Imprimir** en una etiqueta envíe esa etiqueta a una dirección que tú gestionas, como un puente de impresión, un pequeño servicio delante de una impresora o una automatización en n8n. Kept no habla con la impresora ni dibuja la etiqueta: envía los datos de la etiqueta, y tu receptor decide el diseño y la impresora.

Una ubicación tiene como máximo uno. Una vez que lo tiene, **Imprimir** en una etiqueta ya no abre el diálogo de impresión del navegador: pregunta el número de copias y envía la etiqueta al webhook. **Imprimir en el navegador en su lugar**, en el mismo diálogo, sigue ofreciendo el modo anterior. Sin webhook de etiquetas, nada cambia.

Opcional: solo si quieres que las etiquetas las imprima algo distinto del navegador.

## Configurarlo

Un propietario o administrador de la ubicación: **Configuración de ubicación → Webhook de etiquetas** y luego **Configurar un webhook**.

| Campo | Qué es |
|---|---|
| **Dirección del webhook** | Obligatoria. Adónde envía Kept la etiqueta, como `https://labels.example.com/print`. `http` o `https`, hasta 500 caracteres, sin `#fragmento`. |
| **Nombre del encabezado** | Opcional. El encabezado en el que viaja el secreto, como `Authorization`. Letras, dígitos y guiones, empezando por una letra. No puede ser un nombre que usen HTTP o Kept, como `Host`, `Cookie`, `Content-*`, `Proxy-*` o `Kept-*`. |
| **Secreto** | Opcional. Se envía en el encabezado de arriba y sirve para firmar cada solicitud. Caracteres imprimibles, como máximo 512; espacios solo en medio, ninguno al principio ni al final. Para una cabecera `Authorization`, escribe el valor completo, por ejemplo `Bearer abc123`. |
| **Parámetros** | Opcionales. Hasta 20 pares de nombre y valor, que se envían en cada solicitud como `params`: el nombre de una impresora, un tamaño de etiqueta, lo que tu receptor necesite. Los nombres son letras, dígitos y `_ . -`; un valor tiene hasta 200 caracteres. |

**Probar webhook** envía una etiqueta de muestra a la dirección guardada y muestra el estado con el que respondió el receptor. La muestra es una solicitud `label.print` real con datos inventados (un «Cordless drill» en «Home»). Está marcada como prueba: `"test": true` en el cuerpo y una cabecera `Kept-Test: true`, mientras que una impresión real lleva `"test": false` y ninguna cabecera así. Un receptor que no mira la marca no puede distinguirla de una impresión, así que **puede imprimir una etiqueta de verdad**. Hasta seis pruebas por minuto.

## La firma y la autenticación son opcionales

Solo la dirección es obligatoria. Lo que envía Kept depende de lo que hayas rellenado:

| Nombre del encabezado | Secreto | Kept envía |
|---|---|---|
| indicado | indicado | El secreto en ese encabezado y `Kept-Signature` |
| vacío | indicado | Solo `Kept-Signature` |
| indicado | vacío | Nada más: un encabezado sin secreto nunca se envía |
| vacío | vacío | Nada más |

Sin secreto, la solicitud sale **sin firma y sin ninguna autenticación**, y la página de ajustes lo avisa. Cualquiera que conozca la dirección podría enviarle datos, así que usa un secreto, salvo que el receptor esté en una red a la que solo tú llegas.

Si la dirección empieza por `http://`, el secreto viaja en texto plano y la página de ajustes te avisa. Usa una dirección `https://` cuando el receptor la ofrezca.

`Kept-Signature` se comprueba como el de [cualquier webhook](/es/users/webhooks/#verificación-de-la-firma): `t=<segundos Unix>,v1=<HMAC-SHA256 de "<t>.<body>">`. Cada solicitud lleva además `Content-Type: application/json`, `Kept-Event: label.print` y un id `Kept-Delivery` que es el mismo para una solicitud enviada con el mismo `Idempotency-Key` y nuevo en cualquier otro envío, de modo que un receptor que ya aceptó una entrega puede descartar su repetición.

El secreto se guarda sellado, no se vuelve a mostrar y nunca se escribe en un registro ni en el historial de actividad. Deja el campo vacío para conservar el secreto guardado, o usa **Eliminar el secreto** para borrarlo.

**Cambiar la dirección o el nombre del encabezado elimina el secreto guardado**, salvo que escribas uno nuevo con el cambio. Un secreto nunca se envía a un receptor distinto de aquel para el que lo diste.

## Qué envía Kept

Un POST por impresión, en JSON. Un objeto y un contenedor tienen la misma forma, el contenedor con `details.contents`; un lugar tiene sus propios `details`.

| Campo | Significado |
|---|---|
| `event` | Siempre `label.print` |
| `kind` | `thing`, `container` o `place` |
| `id` | El id del objeto o del lugar |
| `short_code` | Su [ID corto](/es/users/short-ids/), como `K7D2QX` |
| `label_url` | Lo que abre el código QR de la etiqueta: `<tu dirección de Kept>/l/<short_code>` |
| `url` | La página del objeto o del lugar en Kept |
| `own_codes` | Tus propios códigos en él, en orden alfabético; vacío si no hay |
| `name` | Su nombre |
| `path` | Dónde está: primero el nombre de la ubicación, luego los lugares y contenedores por encima. Se envía siempre, diga lo que diga **Imprimir el lugar**; tu plantilla decide si se imprime |
| `location` | `id` y `name` de la ubicación |
| `copies` | Cuántas imprimir, de 1 a 99 |
| `params` | Los parámetros que definiste, tal cual; `{}` si no hay |
| `sent_at` | Cuándo lo envió Kept, ISO 8601 en UTC |
| `test` | `true` en la muestra que envía **Probar webhook**, `false` en cada impresión real |
| `quantity` | Solo objetos y contenedores |
| `details` | Véase abajo |

`details` de un **objeto** o **contenedor**: `type`, `brand`, `model`, `serial` y `condition` (texto o `null`), `lifecycle` (como `in_use`), `container` (`true` en un contenedor), `tags` (nombres) y `purchase`, que es `null` o contiene solo `purchased_on` (una fecha o `null`). Un **contenedor** tiene además `contents`, el número de objetos directamente dentro. `details` de un **lugar**: `place_kind`, `children` (sus sublugares directos) y `things` (objetos que están directamente en él).

**Lo que nunca se envía:** notas, precios, recibos y archivos, fotos, ni nada de un objeto que no figure aquí. Kept elige campos de una lista fija; no reenvía el registro.

Un objeto:

```json
{
  "event": "label.print",
  "kind": "thing",
  "id": "0190f3a2-5b7c-7d10-9e21-3c4d5e6f7a8b",
  "short_code": "K7D2QX",
  "label_url": "https://kept.example.invalid/l/K7D2QX",
  "url": "https://kept.example.invalid/t/K7D2QX",
  "own_codes": ["G-03"],
  "name": "Cordless drill",
  "path": ["Home", "Garage", "Shelf 2"],
  "location": { "id": "0190f3a2-0000-7000-8000-000000000001", "name": "Home" },
  "quantity": 1,
  "copies": 1,
  "details": {
    "type": "Power tool",
    "brand": "ExampleBrand",
    "model": "X200",
    "serial": "SN-0000-EXAMPLE",
    "lifecycle": "in_use",
    "condition": "good",
    "container": false,
    "tags": ["tools"],
    "purchase": { "purchased_on": "2026-01-15" }
  },
  "params": { "printer": "garage" },
  "sent_at": "2026-12-02T09:30:00.000Z",
  "test": false
}
```

Un contenedor (una caja, un cajonero) lleva `"kind": "container"`, `"container": true` y un campo más en `details`:

```json
{
  "event": "label.print",
  "kind": "container",
  "id": "0190f3a2-6c1d-7e22-8a33-4d5e6f7a8b9c",
  "short_code": "M4PH8N",
  "label_url": "https://kept.example.invalid/l/M4PH8N",
  "url": "https://kept.example.invalid/t/M4PH8N",
  "own_codes": [],
  "name": "Winter clothes",
  "path": ["Home", "Attic"],
  "location": { "id": "0190f3a2-0000-7000-8000-000000000001", "name": "Home" },
  "quantity": 1,
  "copies": 2,
  "details": {
    "type": "Box",
    "brand": null,
    "model": null,
    "serial": null,
    "lifecycle": "in_use",
    "condition": null,
    "container": true,
    "tags": [],
    "purchase": null,
    "contents": 12
  },
  "params": {},
  "sent_at": "2026-12-02T09:31:10.000Z",
  "test": false
}
```

Un lugar:

```json
{
  "event": "label.print",
  "kind": "place",
  "id": "0190f3a2-7d2e-7f33-9b44-5e6f7a8b9c0d",
  "short_code": "R9WT3C",
  "label_url": "https://kept.example.invalid/l/R9WT3C",
  "url": "https://kept.example.invalid/p/R9WT3C",
  "own_codes": [],
  "name": "Shelf 2",
  "path": ["Home", "Garage"],
  "location": { "id": "0190f3a2-0000-7000-8000-000000000001", "name": "Home" },
  "copies": 1,
  "details": { "place_kind": "shelf", "children": 0, "things": 14 },
  "params": {},
  "sent_at": "2026-12-02T09:32:05.000Z",
  "test": false
}
```

## Imprimir

**Imprimir** en una etiqueta (la etiqueta de un objeto o contenedor, la de un lugar, una caja de mudanza) abre **Imprimir etiqueta**. Elige el número de copias, de 1 a 99, y **Imprimir**. Kept envía la etiqueta y el diálogo se cierra con un mensaje; si algo falla, permanece abierto, dice qué y ofrece **Intentar de nuevo**. Pueden usarlo todos los que pueden imprimir etiquetas en la ubicación. El módulo de etiquetas debe estar activado.

- **Tu receptor responde 2xx.** La etiqueta cuenta como impresa, igual que con **¿Impreso OK?** para una hoja: se conserva la primera vez.
- **Cualquier otra cosa.** Un rechazo, una redirección (Kept no sigue redirecciones), ninguna respuesta en 10 segundos o una dirección inalcanzable aparece como «La impresora no aceptó la etiqueta», con el estado con el que respondió tu receptor si lo hubo. Kept nunca muestra lo que escribió el receptor. La etiqueta queda sin imprimir.
- **Sin reintentos.** Kept envía una vez por clic. Una impresión fallida no se pone en cola; pulsa **Intentar de nuevo**.
- **Límites.** Como máximo 30 impresiones por minuto y ubicación.
- **Una etiqueta sin ID corto aún** (una que todavía se está creando) no se puede enviar. Inténtalo de nuevo en un momento.

Cada impresión, y configurar, cambiar y eliminar el webhook, figura en el historial de actividad: qué se imprimió, cuántas copias y si salió, nunca la dirección, un parámetro ni el secreto.

## Imprimir por la API

Un token personal con acceso de escritura puede imprimir sin la app. Crea uno en **Configuración → Conexiones**; la llamada necesita el id de la ubicación:

```
POST /api/v1/locations/<location id>/label-webhook/print
Authorization: Bearer kpt_…
Idempotency-Key: print-drill-1
Content-Type: application/json

{ "target": { "kind": "thing", "id": "<thing id>" }, "copies": 2 }
```

`kind` es `thing` (un contenedor es un objeto) o `place`; `copies` es opcional, de 1 a 99, y por defecto 1. La respuesta es `{"ok": true, "status": 200}`, donde `status` es lo que respondió tu receptor. Si la etiqueta salió pero Kept no pudo escribir su fila de historial, la respuesta incluye además `"auditRecorded": false`; la etiqueta se envió, y una repetición con la misma clave vuelve a enviar, con el mismo `Kept-Delivery`.

Envía un `Idempotency-Key`: una repetición de la misma solicitud con la misma clave, una vez respondida la primera, se responde a partir de la primera, con `Idempotent-Replayed: true`, y no envía una segunda etiqueta ni escribe una segunda fila de historial ([idempotencia](/developers/api/#idempotency)). Una repetición que llega mientras la primera aún espera a tu receptor puede enviar una segunda etiqueta; ambos envíos llevan el mismo `Kept-Delivery`, así que un receptor que descarta una entrega que ya aceptó imprime una sola vez. Sin clave, cada llamada imprime, cada una con su propio `Kept-Delivery`.

| Respuesta | Significa |
|---|---|
| `403` | El usuario del token no puede imprimir etiquetas en esta ubicación (sin `labels.use`) |
| `404` | La ubicación no tiene webhook de etiquetas, o el objeto o lugar no es uno que puedas ver |
| `409 conflict` | El webhook guardado no se puede usar: ya no coincide con su copia sellada, o este servidor no puede abrirlo. Un propietario o administrador lo guarda de nuevo en la app, o lo elimina |
| `409 label_code_pending` | La etiqueta aún no tiene ID corto |
| `429` | Más de 30 impresiones por minuto en esta ubicación |
| `502 webhook_failed` | El receptor no lo aceptó. `reason` es `timeout`, `network`, `private_address`, `redirect_refused` o `http_<status>` |

Un token no puede leer ni cambiar los ajustes del webhook: eso se hace en la app, por un propietario o administrador.

## Direcciones en tu propia red

Kept se niega a enviar a direcciones privadas (como `192.168.x.x`). Para un receptor en tu propia red, un administrador de instancia las permite en **Administrador → Configuración → Permitir direcciones privadas**. El mismo interruptor permite que un proveedor de IA, una importación de Homebox, un inicio de sesión de OIDC y cualquier otro webhook alcancen esa red, así que actívalo sabiendo quién puede agregarlos. Consulta el [modelo de seguridad](/es/admin/security-model/#solicitudes-salientes-ssrf).

## Si algo falla

- **«Hay que volver a guardar los ajustes guardados».** El webhook guardado no se puede leer: su fila se cambió fuera de Kept, o este servidor no puede abrirlo, lo que ocurre tras restaurar la base de datos sin la clave secreta (`KEPT_SECRET_KEY`) y cuando esa clave se perdió o cambió. El envío se detiene y **Imprimir** vuelve a la impresión del navegador hasta que un propietario o administrador abra **Configuración de ubicación → Webhook de etiquetas** y elija **Guardar el webhook de nuevo** o **Eliminar webhook**. El secreto guardado y los parámetros no se conservan: introdúcelos otra vez.
- **Kept rechaza la dirección por ser privada.** Véase arriba.
- **La prueba funciona, una impresión no.** Una impresión envía los datos de un objeto real: busca en los registros del receptor el id de `Kept-Delivery`.
