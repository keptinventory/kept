---
title: Zählungen und Bestandsaufnahmen
description: Jede Zählung und jeder Kistencheck bleibt erhalten, mit dem, was gefunden wurde, was fehlte und wo sich jetzt jeder Gegenstand befindet. Zähle einen Ort gemeinsam, plane eine Zählung alle paar Monate, vergleiche mit der letzten und exportiere eine CSV.
---

Eine Zählung behält jedes Ergebnis. **Zählungen** listet jede Zählung und jeden Kistencheck eines Standorts, neueste
zuerst, und die Seite einer Zählung zeigt, was sie gefunden hat, was fehlte und wo sich jetzt jeder Gegenstand befindet.

Öffne sie über **Mehr → Zählungen**, über die Seite eines Standorts (**Zählungen**), oder über die Seite eines Orts
(**Frühere Zählungen**). Nach dem Speichern einer Zählung öffnet **Diese Zählung ansehen** sie.

## Die Liste der Zählungen

Suche nach dem, was gezählt wurde, und filtere nach Art (Zählungen, Kistenchecks), Ort, wer gezählt hat, **Hat
Fehlendes** und Datum. Gruppiere nach Ort, Person oder Monat. Die Liste ist seitenweise, und jeder Filter steht in
der Adresse, sodass eine gefilterte Liste als Lesezeichen gespeichert oder als Ansicht gespeichert werden kann.

## Die Seite einer Zählung

- **Gefunden X von Y**, wann, wie lange es dauerte, wer gezählt hat (alle, bei einer gemeinsamen Zählung) und wer
  sie beendet hat.
- **Seit der letzten Zählung** desselben Orts oder derselben Kiste: "1 neu fehlend, 0 wieder gefunden, 2 neue
  Gegenstände", mit einem Link zur vorherigen.
- Seine Listen, jede Zeile verlinkt den Gegenstand mit dem, wo er sich jetzt befindet:

| Liste | Was es bedeutet |
|---|---|
| Gefunden | Beim Zählen gelesen: als gesehen markiert |
| Fehlend | Auf der Liste, nicht gelesen und nicht als nicht hier markiert |
| Anderorts gefunden | Hier gelesen, aber Kept hatte es woanders, und du hast es dort gelassen |
| Hierher verschoben | Anderorts gefunden und hierher verschoben |
| Als nicht hier markiert | In der Übersicht gewählt |
| Ausgeliehen, In Reparatur, Im Papierkorb | Nie fehlend: weg aus einem Grund, den Kept kennt |
| Nicht gezählt: Hintere Ablage | In einem Bereich, den niemand gezählt hat (siehe unten) |

Ein Gegenstand, der seit der Zählung in den Papierkorb gelegt wurde, bleibt sichtbar und ist **In den Papierkorb gelegt** markiert.

**Als CSV exportieren** speichert die Zählung als Tabelle: Gegenstand, Kurz-ID, wo er erwartet wurde, das
Ergebnis, wie viele von wie vielen gefunden wurden und wo er sich jetzt befindet.

Vor Kept 1.14 gespeicherte Zählungen zeigen ihr Gesamtergebnis; sie haben nicht aufgezeichnet, was fehlte oder
woanders war.

## Nie "fehlend" aus einem Grund

Ein Gegenstand, der ausgeliehen, in Reparatur oder im Papierkorb ist, wird nie als fehlend aufgeführt. Die Übersicht gibt
jedem seine eigene Gruppe, "Bei Murdock (3)", "In Reparatur (1)", und die Zählung behält sie so.

## Nicht gezählt und "Ich habe nachgesehen"

Eine Zählung eines Orts mit Orten darin (oder eines ganzen Standorts) hat **Bereiche**: den Ort und jeden Ort darin.
Ein Bereich, in dem nichts gelesen wurde, ist **Nicht gezählt**: seine Gegenstände stehen unter "Nicht gezählt: Hintere Ablage",
nicht unter Fehlend. Wenn du nachgesehen hast und der Bereich wirklich leer von diesen Gegenständen war, tippe auf **Ich habe
nachgesehen**: Sie werden als fehlend aufgeführt.

## Zählen nach Menge

Ein Gegenstand mit einer Menge (6 Dosen) zählt als alle, wenn sein Etikett gelesen wird. Nutze **−** und
**+** in seiner Zeile, um zu sagen, wie viele du gefunden hast. Wenn du zu wenige gefunden hast, wähle **Rest als nicht
hier markieren** dafür: der Rest wird als eigene Zeile abgetrennt und als nicht hier markiert, wie es ein
Kistencheck tut. Rückgängig machen fügt alles wieder zusammen.

## Gemeinsam zählen

Eine online begonnene Zählung wird geteilt. Jeder andere, der eine Zählung desselben Orts öffnet, sieht **Zählung
läuft bei Sam: Beitreten**. Beitreten fügt hinzu, was du gelesen hast, zur selben Zählung, jede Lesung mit der Person,
die sie gelesen hat; die Übersicht zeigt, was die anderen gefunden haben, und ihre Bereiche zählen als gezählt. Jeder,
der dort zählt, kann sie beenden, und zum Beenden braucht man eine Verbindung. Eine Zählung, der über mehrere Tage
beigetreten wird, bleibt offen, bis jemand sie beendet.

## Etikettenabdeckung

Das Setup der Zählung sagt, wie viele der Gegenstände dort Etiketten haben ("62% der Gegenstände hier haben
Etiketten"), mit **Etiketten für den Rest drucken**. Ein Gegenstand ohne Etikett ist nie fehlend: Hake ihn in der Übersicht
ab, wenn du ihn gesehen hast.

## Geplante Zählungen

Auf der Seite eines Orts plant **Regelmäßig zählen** eine Zählung alle 1 bis 24 Monate. Es ist ein Zeitplan des Orts,
mit der üblichen Erinnerung (eine Woche vorher), fällig und überfällig, und der Needs-you-Kachel. Wer diesen Ort zählt
(mit oder ohne die Orte darin) markiert ihn als erledigt; das Zählen rückgängig machen macht auch das rückgängig. Um
einen ganzen Standort regelmäßig zu zählen, plane es auf seinem obersten Ort.

## Wer was tun darf

| | Eigentümer, Admin, Mitglied | Betrachter |
|---|---|---|
| Zählungen sehen, eine Zählungsseite, vergleichen, Als CSV exportieren | ✓ | ✓ |
| Zählen, einer Zählung beitreten | ✓ | Eine Prüfung: nichts gespeichert, nicht gelistet |
| Eine Zählung planen | ✓, mit Zeitplänen an | — |

## Zählungen ausschalten

Zählungen sind ein Modul, in jeder Voreinstellung eingeschaltet. Ein Eigentümer oder Admin schaltet sie
unter **Standorteinstellungen → Was erfasst wird** (**Zählungen**) aus. Sind sie an einem Standort
aus, haben seine Orte kein **Hier zählen**, **Regelmäßig zählen** oder **Frühere Zählungen**, seine
Kisten kein **Diese Kiste zählen**, seine Räume auf der Karte kein **Diesen Raum zählen**, und
**Sitzung starten** bietet dort kein Zählen an: das Etikett eines Orts oder einer Kiste, das dort
zum Zählen gescannt wird, sagt "Zählungen sind dort aus". Die Seite des Standorts hat
**Kistenchecks**, wo sie **Zählungen** hatte, und **Zählungen** unter Werkzeuge wird zu
**Kistenchecks**, sobald sie an allen deinen Standorten aus sind; beide öffnen die Liste der
Kistenchecks. Sets haben kein **Dieses Set prüfen**. Geplante
Zählungen erinnern nicht mehr: sie lassen sich pausieren, fortsetzen oder löschen, aber nicht
erledigen, zurückstellen oder überspringen. Der **Kistencheck** bleibt, und die Zählungsliste des
Standorts zeigt nur seine Kistenchecks. Nichts wird gelöscht: wieder eingeschaltet, ist jede Zählung wieder da.
