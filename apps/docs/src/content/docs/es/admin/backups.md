---
title: Copias de seguridad
description: Instantáneas restic cifradas que se toman cada noche de la base de datos, los archivos y una copia legible, hacia otro disco, un bucket de S3 o un servidor SFTP.
sidebar:
  order: 1
---

Cada noche Kept hace una **instantánea restic**: cifrada con una contraseña que tú eliges,
con deduplicación (una noche sin novedades añade casi nada) y enviada a un lugar que no es el
disco propio del servidor.

## Qué guarda una instantánea

- **La base de datos**, extraída en un momento coherente, con un manifiesto del número de filas de cada tabla y un resumen de sus datos, para que una restauración pueda probar que trajo de vuelta exactamente lo que había.
- **Los archivos** (fotos, recibos, documentos), cuando están guardados en el disco del servidor. Con almacenamiento de archivos en S3 no lo están: mira [abajo](#cuando-los-archivos-están-en-s3).
- **Una copia legible de cada ubicación**: páginas web, hojas de cálculo, miniaturas y recibos que se abren en un navegador con solo restic. Mira [leer tu inventario solo con restic](/es/admin/read-with-restic/).

Las claves **no** están en la copia de seguridad. Guarda [el kit de recuperación](/es/admin/recovery-kit/) en otro lugar.

## Dónde puede ir

| Destino | Lo que das | El repositorio restic |
|---|---|---|
| Un directorio: otro disco, o un recurso compartido NAS montado en el servidor | su ruta, fuera de `KEPT_DATA_DIR` | `<directory>/restic` |
| Un bucket compatible con S3: AWS, o el endpoint S3 de otro proveedor | el endpoint, la región, el bucket, el prefijo y las claves | `restic/` bajo el prefijo |
| Un servidor SFTP | host, puerto, usuario, ruta, su clave de host y una clave privada | la ruta que das |

Elige un solo destino. Mejor otra máquina u otro sitio: un directorio en el mismo disco que los datos de Kept se rechaza, y la página de estado avisa si el destino comparte disco con ellos. El endpoint S3 de Cloudflare R2 ya se ha usado con Kept; se espera que el de Backblaze B2 funcione, pero no se ha probado. SFTP fija la clave del host del servidor y solo se conecta si coincide.

## Activarlo

Todo se configura en **Administrador → Copias de seguridad**, por un administrador de la instancia, por HTTPS,
después de confirmar el [kit de recuperación](/es/admin/recovery-kit/):

1. **Elige adónde van las copias** y rellena sus campos.
2. **Pon la contraseña**, de al menos 12 caracteres. **Sin contraseña, no hay copia:** Kept nunca escribe una
   copia sin cifrar. Si pierdes la contraseña, la copia será ilegible, por eso está en el kit de recuperación.
3. **Guardar.** La copia se ejecuta cada noche a la hora indicada (UTC).
4. **Prueba**: Kept abre el repositorio con la contraseña guardada, u ofrece crearlo. Un destino que no
   responde en 45 segundos se notifica, con el motivo ("No se pudo alcanzar", "Contraseña incorrecta").
   **Ejecutar ahora** ejecuta una copia de inmediato.

**Un bucket o SFTP no necesita nada más una vez que Docker Compose usa el `compose.yaml` de 1.14.9; Helm no necesita nada.** Un directorio necesita primero ese
disco montado en el contenedor (abajo), ya que Kept solo puede escribir donde el contenedor ve.

### Qué guarda la página y quién lo ve

- La configuración se guarda en la base de datos de Kept. La contraseña, la clave secreta del bucket y la clave
  privada SFTP se **cifran con la clave secreta de Kept** antes de guardarse, y nunca se devuelven al navegador:
  la página muestra "Guardado, nunca se mostrará nuevamente" y un botón "Reemplazar".
- Nunca se escriben en un registro, y el registro de auditoría anota que un secreto cambió, nunca su valor. Como
  todo secreto en Kept, la copia de la base de datos los guarda aún cifrados.
- Solo los administradores de la instancia pueden abrir la página o cambiar algo en ella. "Prueba" está limitada
  a 10 intentos en 10 minutos por administrador.
- Un cambio deja obsoleto un kit de recuperación descargado: descárgalo de nuevo.

### Configurado por el servidor en su lugar

Una variable de entorno supera a la página y aparece ahí como "Establecido por el entorno del servidor", de solo
lectura, para que un operador pueda fijar un campo en el despliegue: `KEPT_BACKUP_DIR`,
`KEPT_BACKUP_S3_*` o `KEPT_BACKUP_SFTP*` fijan el destino, `KEPT_BACKUP_PASSWORD` la contraseña,
`KEPT_BACKUP_TIME` y `KEPT_BACKUP_KEEP_*` sus propios campos. Una instalación que las configura sigue
funcionando como antes. Mira la [referencia de configuración](/es/reference/configuration/).

### El inicio de sesión del propietario

Una copia vuelca todas las tablas, así que se ejecuta como propietario de la base de datos: el proceso que
ejecuta los trabajos en segundo plano de Kept necesita `KEPT_OWNER_DATABASE_URL`.

- **Docker Compose:** `compose.yaml` da al servicio `kept` el inicio de sesión del propietario desde 1.14.9,
  con su contraseña de solo lectura desde el volumen `kept-owner`. Con un `compose.yaml` más antiguo, descarga
  el de esta versión ([actualizaciones](/es/admin/upgrades/)); un `compose.override.yaml` que añadía el inicio
  de sesión sigue funcionando y se puede quitar.
  Una instalación anterior a 1.13.0 que mantiene `KEPT_DB_OWNER_PASSWORD` en `.env` tiene esa contraseña en la URL, así que está en el entorno del contenedor `kept` (`docker inspect` la muestra).
- **Helm:** `backup.enabled` (activado por defecto) se lo da al pod que ejecuta los trabajos.
- **Proxmox VE:** la instalación se lo da a Kept. **Unraid:** no está configurado, así que copia la
  carpeta appdata ([instalar en Unraid](/es/install/unraid/#copias-de-seguridad)).
- Sin él, Administrador → Copias de seguridad dice "Las copias de seguridad aún no pueden ejecutarse" y
  **Ejecutar ahora** espera; una copia configurada de todos modos genera una alerta a los administradores cada
  noche, no un hueco silencioso.

### Un destino de directorio

Monta el disco en `kept` y en `migrate` (que toma la instantánea antes de una actualización), con un
`compose.override.yaml` junto a `compose.yaml`:

```yaml
services:
  kept:
    volumes:
      - /mnt/backup/kept:/backups
  migrate:
    volumes:
      - /mnt/backup/kept:/backups
```

Luego elige **Directorio** con la ruta `/backups`. El directorio debe pertenecer al usuario de Kept:

```sh
sudo mkdir -p /mnt/backup/kept
sudo chown 10001:10001 /mnt/backup/kept
sudo chmod 700 /mnt/backup/kept
```

Con Helm, `backup.persistence` le da un volumen en `/backups`.

### Home Assistant

La [app de Home Assistant](/es/install/home-assistant/) no ejecuta las copias de seguridad propias de Kept: las
copias de seguridad de Home Assistant guardan la base de datos, los archivos y las claves de Kept.
Administrador → Copias de seguridad lo indica ahí, y no ofrece ninguna configuración.

## Cuándo y cuánto tiempo

- **Cuándo:** cada noche a la hora configurada en Administrador → Copias de seguridad, `HH:MM` en UTC (por defecto `02:30`).
  Un nuevo horario se aplica a partir de la noche siguiente, sin reinicio; `KEPT_BACKUP_TIME` lo fija en su lugar.
- **Ejecutar ahora** ejecuta una de inmediato; pulsarlo otra vez mientras esa espera o se ejecuta se rechaza
  ("Ya se está ejecutando una copia de seguridad") en lugar de ponerla dos veces en cola. Una copia cortada por un reinicio o por
  quedarse sin memoria no lo bloquea; la siguiente ejecución la marca como interrumpida.
- **En una máquina pequeña** (menos de 4 GB, o un límite del contenedor inferior a 4 GB) restic se ejecuta con como máximo dos
  núcleos con un límite suave de memoria; `GOMAXPROCS` y `GOMEMLIMIT` en el entorno de Kept (con Compose,
  un `compose.override.yaml`) anulan ambos.
- **Cuánto tiempo se guardan:** la instantánea más reciente de cada uno de los últimos **7 días, 4 semanas y 6
  meses** (`KEPT_BACKUP_KEEP_DAILY`, `_WEEKLY`, `_MONTHLY`). `KEPT_BACKUP_KEEP` de la alpha se
  lee como el conteo diario durante un lanzamiento. Las instantáneas tomadas antes de una actualización conservan sus últimas 3.
- **Una copia sospechosamente pequeña** (un volcado menor de la mitad del tamaño de la última buena, o con muchos menos
  objetos, lugares o archivos) se toma igualmente, pero esa noche no se borra nada antiguo y se avisa
  a los administradores, para que una mala noche nunca pueda desplazar las instantáneas buenas.

## Supervisarlo

Administrador → Estado muestra la última copia y su antigüedad, el número de instantáneas, el tamaño del repositorio,
el último simulacro de restauración y los discos. Los administradores reciben avisos por correo y push cuando:

| Alerta | Cuándo |
|---|---|
| Copia fallida | una ejecución falla |
| Copia caducada | no hay una copia buena en 36 horas con un destino configurado |
| Tamaño sospechoso | una ejecución fue mucho menor que la última buena |
| Poco espacio en disco | el disco de datos o un destino de directorio está al 85 % de su capacidad |
| Versionado del bucket desactivado | los archivos están en S3 y el bucket no guarda versiones antiguas |
| Simulacro de restauración pendiente | no hay [simulacro de restauración](/es/admin/restore/#el-simulacro-mensual) en 30 días |

`/metrics` (con `KEPT_METRICS_TOKEN`) añade el momento de la última copia buena y el uso de los discos. Mira
[monitorización](/es/admin/observability/).

## Cuando los archivos están en S3

restic hace copias de seguridad de los archivos del disco, no de los objetos de un bucket. Con `KEPT_STORAGE=s3`, la instantánea guarda
la base de datos, el manifiesto y la copia legible, y **el bucket mantiene los archivos a salvo por sí mismo**:
activa el **versionado del bucket** (y, si tu proveedor lo tiene, la replicación a otra región). Kept
comprueba el versionado en cada ejecución y avisa mientras esté desactivado. La comprobación semanal y el simulacro de restauración
comparan el hash de cada archivo del manifiesto con el bucket.

## Las copias de seguridad de la alpha

Las copias de seguridad hechas antes de restic, por la alpha (`runs/` y `blobs/` junto al nuevo directorio `restic/`), no se
vuelven a escribir nunca y siguen siendo restaurables con `kept admin restore --legacy <id>` durante un lanzamiento. Bórralas
cuando una instantánea restic haya superado un simulacro de restauración.
