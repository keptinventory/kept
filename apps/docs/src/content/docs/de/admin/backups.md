---
title: Sicherungen
description: Nächtliche verschlüsselte restic-Snapshots der Datenbank, der Dateien und einer lesbaren Kopie, auf eine andere Festplatte, in einen S3-Bucket oder auf einen SFTP-Server.
sidebar:
  order: 1
---

Jede Nacht erstellt Kept einen **restic-Snapshot**: mit einem Passwort deiner Wahl verschlüsselt,
dedupliziert (eine Nacht, in der nichts Neues hinzukommt, fügt fast nichts hinzu) und an einen Ort gesendet, der nicht die eigene Festplatte des Servers ist.

## Was ein Snapshot enthält

- **Die Datenbank**, aus einem konsistenten Moment heraus gedumpt, mit einem Manifest der Zeilenanzahl jeder Tabelle
  und einem Digest ihrer Daten, damit eine Wiederherstellung beweisen kann, dass genau das zurückgeholt wurde, was da war.
- **Die Dateien** (Fotos, Belege, Dokumente), wenn sie auf der Festplatte des Servers gespeichert sind. Mit
  S3-Dateispeicher sind sie es nicht: siehe [unten](#wenn-dateien-in-s3-liegen).
- **Eine lesbare Kopie jedes Standorts**: Webseiten, Tabellen, Vorschaubilder und Belege, die
  sich in einem Browser öffnen lassen, mit nichts als restic. Siehe
  [dein Inventar mit restic allein lesen](/de/admin/read-with-restic/).

Die Schlüssel sind **nicht** im Backup. Bewahre [das Wiederherstellungskit](/de/admin/recovery-kit/) an anderer Stelle auf.

## Wohin es gehen kann

| Ziel | Was du angibst | Das restic-Repository |
|---|---|---|
| Ein Verzeichnis: eine andere Festplatte oder eine auf dem Server gemountete NAS-Freigabe | seinen Pfad, außerhalb von `KEPT_DATA_DIR` | `<directory>/restic` |
| Ein S3-kompatibler Bucket: AWS oder der S3-Endpoint eines anderen Anbieters | Endpoint, Region, Bucket, Präfix und Schlüssel | `restic/` unter dem Präfix |
| Ein SFTP-Server | Host, Port, Benutzer, Pfad, seinen Host-Key und einen privaten Schlüssel | der Pfad, den du angibst |

Setze genau ein Ziel. Bevorzuge einen anderen Rechner oder einen anderen Standort: Ein Verzeichnis auf derselben Festplatte wie Kepts
Daten wird abgelehnt, und die Statusseite warnt, wenn das Ziel sich eine Festplatte mit ihnen teilt. Der S3-Endpoint von Cloudflare R2
wurde mit Kept schon genutzt; der von Backblaze B2 sollte funktionieren, wurde aber nicht getestet. SFTP pinnt den Host-Key des Servers und verbindet sich nur, wenn er übereinstimmt.

## Aktivieren

Alles wird in **Admin → Sicherungen** eingestellt, von einem Instanz-Admin, über HTTPS, nach der
Bestätigung des [Wiederherstellungskits](/de/admin/recovery-kit/):

1. **Wähle, wohin die Sicherungen gehen**, und fülle die Felder dafür aus.
2. **Setze das Passwort**, mindestens 12 Zeichen. **Kein Passwort, kein Backup:** Kept schreibt niemals ein
   unverschlüsseltes Backup. Verlierst du das Passwort, ist das Backup unlesbar – darum steht das Passwort im
   Wiederherstellungskit.
3. **Speichern.** Das Backup läuft jede Nacht zur angezeigten Zeit (UTC).
4. **Testen**: Kept öffnet das Repository mit dem gespeicherten Passwort oder bietet an, es zu erstellen. Ein Ziel,
   das nicht innerhalb von 45 Sekunden antwortet, wird gemeldet, mit dem Grund ("Nicht erreichbar", "Falsches
   Passwort"). **Jetzt ausführen** startet sofort ein Backup.

**Ein Bucket oder SFTP braucht sonst nichts, sobald Docker Compose die `compose.yaml` von 1.14.9 nutzt; Helm braucht nichts.** Für ein Verzeichnis muss diese
Festplatte zuerst im Container gemountet sein (siehe unten), denn Kept kann nur dorthin schreiben, wo der Container
hinsieht.

### Was die Seite speichert, und wer es sieht

- Die Einstellungen liegen in Kepts Datenbank. Das Passwort, der geheime Schlüssel des Buckets und der private
  SFTP-Schlüssel werden vor dem Speichern **mit Kepts geheimem Schlüssel verschlüsselt** und nie an den Browser
  zurückgeschickt: Die Seite zeigt "Gespeichert, nie wieder angezeigt" und einen Button "Ersetzen".
- Sie werden nie in ein Log geschrieben, und das Audit-Log hält fest, dass sich ein Geheimnis geändert hat, nie
  seinen Wert. Wie jedes Geheimnis in Kept liegen sie auch im Datenbank-Backup weiterhin verschlüsselt.
- Nur Instanz-Admins können die Seite öffnen oder darauf etwas ändern. "Testen" ist auf 10 Versuche in 10 Minuten
  pro Admin begrenzt.
- Eine Änderung macht ein heruntergeladenes Wiederherstellungskit veraltet: Lade es erneut herunter.

### Stattdessen vom Server gesetzt

Eine Umgebungsvariable hat Vorrang vor der Seite und erscheint dort als "Durch die Serverumgebung gesetzt",
schreibgeschützt, damit ein Operator ein Feld im Deployment fest vorgeben kann: `KEPT_BACKUP_DIR`,
`KEPT_BACKUP_S3_*` oder `KEPT_BACKUP_SFTP*` legen das Ziel fest, `KEPT_BACKUP_PASSWORD` das Passwort,
`KEPT_BACKUP_TIME` und `KEPT_BACKUP_KEEP_*` ihre eigenen Felder. Eine Installation, die sie setzt, läuft weiter wie
bisher. Siehe die [Konfigurationsreferenz](/de/reference/configuration/).

### Der Besitzer-Login

Ein Backup dumpt jede Tabelle, deshalb läuft es als Datenbankbesitzer: Der Prozess, der Kepts
Hintergrundjobs ausführt, braucht `KEPT_OWNER_DATABASE_URL`.

- **Docker Compose:** `compose.yaml` gibt dem `kept`-Dienst ab 1.14.9 den Besitzer-Login, sein
  Passwort schreibgeschützt aus dem `kept-owner`-Volume. Mit einer älteren `compose.yaml` lade die
  dieser Version herunter ([Upgrades](/de/admin/upgrades/)); eine `compose.override.yaml`, die den Login
  ergänzt hat, funktioniert weiter und kann weg.
  Eine Installation von vor 1.13.0, die `KEPT_DB_OWNER_PASSWORD` in `.env` behält, hat dieses Passwort stattdessen in der URL, also in der Umgebung des `kept`-Containers (`docker inspect` zeigt es).
- **Helm:** `backup.enabled` (standardmäßig an) gibt ihn dem Pod, der die Jobs ausführt.
- **Proxmox VE:** Die Installation gibt ihn Kept. **Unraid:** Er ist nicht eingerichtet, also sichere
  den appdata-Ordner ([auf Unraid installieren](/de/install/unraid/#backups)).
- Ohne ihn zeigt Admin → Sicherungen "Sicherungen können noch nicht laufen", und **Jetzt ausführen** wartet;
  ein trotzdem eingerichtetes Backup löst jede Nacht eine Admin-Warnung aus, statt still auszufallen.

### Ein Verzeichnisziel

Mounte die Festplatte bei `kept` und bei `migrate` (das vor einem Upgrade den Snapshot macht), mit einer
`compose.override.yaml` neben `compose.yaml`:

```yaml
services:
  kept:
    volumes:
      - /mnt/backup/kept:/backups
  migrate:
    volumes:
      - /mnt/backup/kept:/backups
```

Dann wähle **Verzeichnis** mit dem Pfad `/backups`. Das Verzeichnis muss Kepts Benutzer gehören:

```sh
sudo mkdir -p /mnt/backup/kept
sudo chown 10001:10001 /mnt/backup/kept
sudo chmod 700 /mnt/backup/kept
```

Mit Helm gibt `backup.persistence` ihm ein Volume unter `/backups`.

### Home Assistant

Die [Home Assistant-App](/de/install/home-assistant/) führt Kepts eigene Backups nicht aus: Die Backups von
Home Assistant enthalten Kepts Datenbank, Dateien und Schlüssel. Admin → Sicherungen sagt das dort und bietet
keine Einstellungen an.

## Wann und wie lange

- **Wann:** jede Nacht zur in Admin → Sicherungen eingestellten Zeit, `HH:MM` in UTC (Standard `02:30`).
  Eine neue Zeit gilt ab der nächsten Nacht, ohne Neustart; `KEPT_BACKUP_TIME` fixiert sie stattdessen.
- **Jetzt ausführen** startet sofort eine Sicherung; ein erneuter Klick, während diese wartet oder läuft, wird abgelehnt
  ("Eine Sicherung läuft bereits"), statt sie zweimal in die Warteschlange zu stellen. Ein durch Neustart oder
  durch Speichermangel abgebrochenes Backup blockiert nicht; der nächste Lauf markiert dieses als unterbrochen.
- **Auf einer kleinen Maschine** (unter 4 GB oder einem Container-Limit unter 4 GB) läuft restic auf höchstens zwei
  Kernen mit einem weichen Speicherlimit; `GOMAXPROCS` und `GOMEMLIMIT` in Kepts Umgebung (bei Compose
  in einer `compose.override.yaml`) überschreiben beides.
- **Wie lange sie aufbewahrt werden:** der neueste Snapshot von jedem der letzten **7 Tage, 4 Wochen und 6
  Monate** (`KEPT_BACKUP_KEEP_DAILY`, `_WEEKLY`, `_MONTHLY`). `KEPT_BACKUP_KEEP` aus der Alpha wird
  für ein Release als Tagesanzahl gelesen. Von den vor einem Upgrade angelegten Snapshots bleiben die letzten 3 erhalten.
- **Ein verdächtig kleines Backup** (ein Dump unter der Hälfte der Größe des letzten guten, oder deutlich weniger
  Gegenstände, Orte oder Dateien) wird trotzdem erstellt, aber in dieser Nacht wird nichts Altes entfernt und Admins werden
  benachrichtigt, sodass eine schlechte Nacht die guten Snapshots nie verdrängen kann.

## Überwachung

Admin → Status zeigt das letzte Backup und sein Alter, die Anzahl der Snapshots, die Größe des Repositories,
die letzte Wiederherstellungsübung und die Festplatten. Admins werden per Mail und Push benachrichtigt, wenn:

| Hinweis | Wann |
|---|---|
| Sicherung fehlgeschlagen | ein Lauf fehlschlägt |
| Sicherung veraltet | 36 Stunden lang keine gute Sicherung bei gesetztem Ziel |
| Verdächtige Größe | ein Lauf war deutlich kleiner als der letzte gute |
| Wenig Speicherplatz | die Datenfestplatte oder ein Verzeichnisziel ist zu 85 % voll |
| Bucket-Versionierung aus | Dateien sind in S3 und der Bucket behält keine alten Versionen |
| Wiederherstellungsübung fällig | 30 Tage keine [Wiederherstellungsübung](/de/admin/restore/#die-monatliche-übung) |

`/metrics` (mit `KEPT_METRICS_TOKEN`) ergänzt die Zeit des letzten guten Backups und die Nutzung der Festplatten. Siehe
[Monitoring](/de/admin/observability/).

## Wenn Dateien in S3 liegen

restic sichert Dateien auf der Festplatte, nicht Objekte in einem Bucket. Mit `KEPT_STORAGE=s3` hält der Snapshot
die Datenbank, das Manifest und die lesbare Kopie, und **der Bucket sichert die Dateien selbst**:
aktiviere **Bucket-Versionierung** (und, falls dein Anbieter sie hat, Replikation in eine andere Region). Kept
prüft die Versionierung bei jedem Lauf und warnt, solange sie aus ist. Die wöchentliche Prüfung und die Wiederherstellungsübung
vergleichen den Hash jeder Datei im Manifest mit dem Bucket.

## Die Backups der Alpha

Backups, die vor restic von der Alpha gemacht wurden (`runs/` und `blobs/` neben dem neuen `restic/`-Verzeichnis), werden nie
wieder geschrieben und bleiben mit `kept admin restore --legacy <id>` für ein Release wiederherstellbar. Lösche
sie, sobald ein restic-Snapshot eine Wiederherstellungsübung bestanden hat.
