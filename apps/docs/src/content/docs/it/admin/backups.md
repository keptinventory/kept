---
title: Backup
description: Istantanee restic notturne cifrate del database, dei file e di una copia leggibile, verso un altro disco, un bucket S3 o un server SFTP.
sidebar:
  order: 1
---

Ogni notte Kept scatta un'**istantanea restic**: cifrata con una password da te scelta,
deduplicata (una notte senza novità aggiunge quasi nulla), e inviata in un posto che non sia il
disco stesso del server.

## Cosa contiene un'istantanea

- **Il database**, esportato da un momento coerente, con un manifesto del conteggio righe di ogni
  tabella e un digest dei suoi dati, così un ripristino può dimostrare di aver riportato esattamente
  ciò che c'era.
- **I file** (foto, ricevute, documenti), quando sono memorizzati sul disco del server. Con
  archiviazione S3 dei file non lo sono: vedi [sotto](#quando-i-file-vivono-in-s3).
- **Una copia leggibile di ogni luogo**: pagine web, fogli di calcolo, miniature e ricevute che si
  aprono in un browser solo con restic. Vedi
  [leggere l'inventario solo con restic](/it/admin/read-with-restic/).

Le chiavi **non** sono nel backup. Conserva [il kit di ripristino](/it/admin/recovery-kit/) altrove.

## Dove può andare

| Destinazione | Cosa indichi | Il repository restic |
|---|---|---|
| Una directory: un altro disco, o una condivisione NAS montata sul server | il suo percorso, fuori da `KEPT_DATA_DIR` | `<directory>/restic` |
| Un bucket compatibile S3: AWS, o l'endpoint S3 di un altro provider | endpoint, regione, bucket, prefisso e chiavi | `restic/` sotto il prefisso |
| Un server SFTP | host, porta, utente, percorso, la sua chiave host e una chiave privata | il percorso che indichi |

Imposta una sola destinazione. Meglio un'altra macchina o un altro sito: una directory sullo stesso
disco dei dati di Kept viene rifiutata, e la pagina di stato avvisa quando la destinazione condivide
un disco con essi. L'endpoint S3 di Cloudflare R2 è già stato usato con Kept;
quello di Backblaze B2 dovrebbe funzionare ma non è stato testato. SFTP fissa la chiave host del server e si connette solo se
corrisponde.

## Come attivarlo

Tutto si imposta in **Admin → Backup**, da un amministratore dell'istanza, via HTTPS, dopo aver preso
atto del [kit di ripristino](/it/admin/recovery-kit/):

1. **Scegli dove vanno i backup** e compilane i campi.
2. **Imposta la password**, di almeno 12 caratteri. **Nessuna password, nessun backup:** Kept non
   scrive mai un backup non cifrato. Se perdi la password, il backup è illeggibile, ed è per questo
   che è nel kit di ripristino.
3. **Salva.** Il backup viene eseguito ogni notte all'orario mostrato (UTC).
4. **Prova**: Kept apre il repository con la password salvata, oppure propone di crearlo. Una
   destinazione che non risponde entro 45 secondi viene segnalata, con il motivo ("Non
   raggiungibile", "Password errata"). **Esegui ora** esegue subito un backup.

**Un bucket o SFTP non richiede altro quando Docker Compose usa il `compose.yaml` della 1.14.9; Helm non richiede nulla.** Una directory richiede
prima che quel disco sia montato sul container (sotto), perché Kept può scrivere solo dove il
container vede.

### Cosa conserva la pagina, e chi la vede

- Le impostazioni sono memorizzate nel database di Kept. La password, la chiave segreta del bucket e
  la chiave privata SFTP sono **cifrate con la chiave segreta di Kept** prima di essere memorizzate,
  e non vengono mai rimandate al browser: la pagina mostra "Salvato, mai più mostrato" e un pulsante
  Sostituisci.
- Non vengono mai scritte in un log, e il registro di audit annota che un segreto è cambiato, mai il
  suo valore. Come ogni segreto in Kept, il backup del database li contiene ancora cifrati.
- Solo gli amministratori dell'istanza possono aprire la pagina o modificarvi qualcosa. Prova è
  limitata a 10 tentativi in 10 minuti per amministratore.
- Una modifica rende superato un kit di ripristino già scaricato: scaricalo di nuovo.

### Impostato invece dal server

Una variabile d'ambiente ha precedenza sulla pagina e lì risulta come "Impostato dall'ambiente del
server", in sola lettura, così un operatore può fissare un campo nel deployment: `KEPT_BACKUP_DIR`,
`KEPT_BACKUP_S3_*` o `KEPT_BACKUP_SFTP*` fissano la destinazione, `KEPT_BACKUP_PASSWORD` la password,
`KEPT_BACKUP_TIME` e `KEPT_BACKUP_KEEP_*` i rispettivi campi. Un'installazione che le imposta
continua a funzionare come prima. Vedi il [riferimento della configurazione](/it/reference/configuration/).

### Il login del proprietario

Un backup esporta ogni tabella, quindi viene eseguito come proprietario del database: il processo che
esegue i job in background di Kept ha bisogno di `KEPT_OWNER_DATABASE_URL`.

- **Docker Compose:** dalla 1.14.9 `compose.yaml` dà al servizio `kept` il login del proprietario,
  con la password letta in sola lettura dal volume `kept-owner`. Con un `compose.yaml` più vecchio,
  scarica quello di questa versione ([aggiornamenti](/it/admin/upgrades/)); un `compose.override.yaml`
  che aggiungeva il login funziona ancora e si può togliere.
  Un'installazione precedente alla 1.13.0 che tiene `KEPT_DB_OWNER_PASSWORD` in `.env` ha invece quella password nell'URL, quindi nell'ambiente del container `kept` (`docker inspect` la mostra).
- **Helm:** `backup.enabled` (attivo per impostazione predefinita) lo dà al pod che esegue i job.
- **Proxmox VE:** l’installazione lo dà a Kept. **Unraid:** non è configurato, quindi fai il backup
  della cartella appdata ([installare su Unraid](/it/install/unraid/#backup)).
- Senza di esso, Admin → Backup dice "I backup non possono ancora essere eseguiti" e **Esegui ora**
  resta in attesa; un backup configurato comunque genera ogni notte un avviso per gli amministratori,
  non un vuoto silenzioso.

### Una destinazione directory

Monta il disco sia su `kept` sia su `migrate` (che fa l'istantanea prima di un aggiornamento), con un
`compose.override.yaml` accanto a `compose.yaml`:

```yaml
services:
  kept:
    volumes:
      - /mnt/backup/kept:/backups
  migrate:
    volumes:
      - /mnt/backup/kept:/backups
```

Poi scegli **Cartella** con il percorso `/backups`. La directory deve appartenere all'utente di Kept:

```sh
sudo mkdir -p /mnt/backup/kept
sudo chown 10001:10001 /mnt/backup/kept
sudo chmod 700 /mnt/backup/kept
```

Con Helm, `backup.persistence` le dà un volume in `/backups`.

### Home Assistant

L'[app di Home Assistant](/it/install/home-assistant/) non esegue i backup di Kept: sono i backup di
Home Assistant a contenere il database, i file e le chiavi di Kept. Admin → Backup lo dice lì, e non
offre impostazioni.

## Quando e per quanto tempo

- **Quando:** ogni notte all'orario impostato in Admin → Backup, `HH:MM` in UTC (predefinito `02:30`).
  Un nuovo orario si applica dalla notte successiva, senza riavvio; `KEPT_BACKUP_TIME` lo fissa invece.
- **Esegui ora** esegue uno subito; ripremendolo mentre quello è in attesa o in esecuzione viene
  rifiutato ("Un backup è già in corso") invece di metterlo due volte in coda. Un backup
  interrotto da un riavvio o dalla mancanza di memoria non lo blocca; l'esecuzione successiva lo
  segna come interrotto.
- **Su una macchina piccola** (meno di 4 GB, o un limite del container inferiore a 4 GB) restic gira
  su al più due core con un limite morbido di memoria; `GOMAXPROCS` e `GOMEMLIMIT` nell'ambiente di
  Kept (con Compose, un `compose.override.yaml`) sovrascrivono entrambi.
- **Per quanto tempo si conservano:** l'istantanea più recente di ciascuno degli ultimi **7 giorni,
  4 settimane e 6 mesi** (`KEPT_BACKUP_KEEP_DAILY`, `_WEEKLY`, `_MONTHLY`). Il `KEPT_BACKUP_KEEP`
  dell'alpha è letto come conteggio giornaliero per una release. Le istantanee prese prima di un
  aggiornamento conservano le ultime 3.
- **Un backup sospettosamente piccolo** (un dump inferiore alla metà delle dimensioni dell'ultimo
  buono, o con molti meno oggetti, posti o file) viene comunque eseguito, ma quella notte non si
  rimuove nulla di vecchio e gli amministratori vengono avvisati, così una brutta notte non può mai
  spingere fuori gli snapshot buoni.

## Monitorarlo

Admin → Stato mostra l'ultimo backup e la sua età, il numero di snapshot, la dimensione del
repository, l'ultima prova di ripristino e i dischi. Gli amministratori vengono avvisati per email e
push quando:

| Avviso | Quando |
|---|---|
| Backup non riuscito | fallisce un'esecuzione |
| Backup non aggiornato | nessun buon backup da 36 ore con destinazione impostata |
| Dimensione sospetta | un'esecuzione è stata molto più piccola dell'ultima buona |
| Spazio su disco basso | il disco dei dati o una destinazione directory è all'85 % |
| Versioning del bucket disattivato | i file sono in S3 e il bucket non conserva vecchie versioni |
| Prova di ripristino in scadenza | nessuna [prova di ripristino](/it/admin/restore/#la-prova-mensile) da 30 giorni |

`/metrics` (con `KEPT_METRICS_TOKEN`) aggiunge l'orario dell'ultimo buon backup e l'uso dei dischi.
Vedi [monitoraggio](/it/admin/observability/).

## Quando i file vivono in S3

restic fa il backup dei file su disco, non degli oggetti in un bucket. Con `KEPT_STORAGE=s3`,
l'istantanea contiene il database, il manifesto e la copia leggibile, e **è il bucket stesso a
tenere al sicuro i file**: attiva il **versioning del bucket** (e, se il tuo provider lo offre, la
replica in un'altra regione). Kept controlla il versioning a ogni esecuzione e avvisa finché è
disattivato. Il controllo settimanale e la prova di ripristino confrontano l'hash di ogni file nel
manifesto con il bucket.

## I backup dell'alpha

I backup fatti prima di restic, dall'alpha (`runs/` e `blobs/` accanto alla nuova directory
`restic/`), non vengono più scritti, e restano ripristinabili con
`kept admin restore --legacy <id>` per una release. Eliminali una volta che un'istantanea restic ha
superato una prova di ripristino.
