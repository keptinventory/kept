---
title: Standorte, Räume und Kisten
description: "Der Baum, in dem alles sitzt: Standorte, Räume und Plätze, Kisten und Behälter, Ohne Ort, die Layouts eines Standorts (Liste, Raster, Graph, Tabelle, Karte) und Auswählen für viele Gegenstände auf einmal."
---

Alles sitzt in einem Baum: Ein Standort (Zuhause, Garage, ein Lager) hält **Räume und Plätze**
(„Raum oder Platz“ ist Kepts Wort für jeden Ort), die wiederum Gegenstände halten. Ein Gegenstand kann eine
**Kiste / ein Behälter** sein, der andere Gegenstände enthält, so tief du willst. Jeder Standort hat
auch **Ohne Ort** für Gegenstände, die noch keinen Platz haben.

- Auf einem Standort, einem Raum oder einer Kiste fügt **Hier hinzufügen** einen Gegenstand, eine
  **Kiste / einen Behälter** oder ein **Raum oder Platz** hinzu, oder [Möbel mit Fächern](#möbel-mit-fächern).
- Listen haben ein Suchfeld, **+ Filter**, gespeicherte **Ansichten** und eine Schaltfläche **Anzeige** für Sortierreihenfolge
  und Gruppierung. Filter stehen in der Adresse, daher lässt sich eine gefilterte Liste als Lesezeichen speichern oder teilen.
- **Auswählen** (neben dem Suchfeld, für alle, die Gegenstände bearbeiten können) hakt in der Liste eines
  Standorts, eines Ortes oder einer Kiste in der Listen- oder Rasteransicht Gegenstände ab. Ein Klick
  oder Tippen irgendwo auf eine Zeile hakt sie an; **⌘/Ctrl-Klick** öffnet den Gegenstand weiterhin in einem neuen Tab.
  Mit **Umschalt-Klick** auf eine Zeile (oder **Umschalt+Leertaste** auf ihrer Checkbox) hakst du alle Zeilen ab der zuletzt angehakten ab. Dann: **Verschieben**, **Schlagwörter hinzufügen…** oder **Schlagwörter entfernen…**,
  **Feld setzen…**, **Aufnehmen** (in die Ablage), **Etiketten drucken**, **Zum Vorfall hinzufügen** und
  **Schadenspaket** (für Besitzer und Admins, wenn Belege und Garantien eingeschaltet ist), oder **In den Papierkorb**.
  Die Leiste ist die der [Tabelle](/de/users/spreadsheet/).
- **Feld setzen…** gibt jedem abgehakten Gegenstand einen Wert: Typ, Marke, Modell, Zustand und
  der Rest. Änderungen warten, markiert als **Noch nicht gespeichert**, bis **N Änderungen speichern**; ein
  **Rückgängig** nimmt den ganzen Speichervorgang zurück. Das braucht eine Verbindung. Wenn
  jemand einen von ihnen inzwischen geändert hat, wartet der: **Meine Version behalten** oder
  **Andere Version behalten**.
- **In den Papierkorb** nimmt bis zu 200 auf einmal und braucht eine Verbindung. Zuerst wird
  gefragt, was mit dem Inhalt einer Kiste passiert (herausnehmen oder ebenfalls wegwerfen) und
  ob etwas ausgeliehen ist, dann bringt ein **Rückgängig** alle zurück.
- **Reihenfolge:** Orte und Gegenstände lesen sich A bis Z mit Zahlen in der Reihenfolge (Kiste 2 vor Kiste 10), gleich
  in der App, offline, in Exporten und für KI-Apps. Etagen kommen zuerst, in ihrer eigenen
  Reihenfolge. Auf einem Ort ordnet **Anzeige → Gegenstände: sortieren nach** dessen
  Gegenstände; seine Orte bleiben A bis Z.
- **Eigene Reihenfolge:** Auf einem Ort setzt **Verwalten → Reihenfolge der Orte hier → Eigene Reihenfolge** die
  Orte darin in die Reihenfolge, die du wählst: zieh einen am Griff, oder nimm die Pfeile nach oben
  und unten daneben (auch mit Tastatur und Screenreader). **A bis Z** kommt jederzeit zurück, und wenn du wieder auf **Eigene Reihenfolge**
  wechselst, kommt deine Reihenfolge zurück. Der Baum, die Karte, Exporte und KI-Apps folgen ihr.
- **Reihenfolge der Etagen:** Auf der Seite eines Standorts setzt **Reihenfolge der Etagen** die
  Reihenfolge der Etagen ganz oben, genauso: zieh eine, oder nimm die Pfeile nach oben und unten daneben.
  Die Karte stapelt sie in dieser Reihenfolge, die erste ist das Erdgeschoss. Die übrigen Orte ganz
  oben in einem Standort bleiben A bis Z. Der Knopf erscheint ab zwei Etagen, für alle, die dort
  bearbeiten dürfen.
- **Orte in Kisten umwandeln…** auf dem **Verwalten** eines Ortes listet die Orte darin auf: hake einige
  ab oder **Alle auswählen**, und sie werden in einem Schritt zu Kisten, jede behält ID, Etikett und Inhalt. Ein
  Ort mit Orten darin kann nicht abgehakt werden: eine Kiste enthält nur Gegenstände. Das
  **Rückgängig** des Toasts macht sie alle wieder zu Orten, wie sie waren; es bleibt 7 Tage in der
  Historie.
- **Der Assistent und KI-Apps** können dasselbe: einen Ort umbenennen, seine Art oder sein Symbol ändern, ihn verschieben, seine
  Felder, die Reihenfolge der Orte darin oder der Etagen ganz oben setzen, und Orte in Kisten umwandeln (`update_place` und
  `turn_into_boxes`, [MCP-Clients](/de/users/mcp-clients/)). Der Assistent zeigt zuerst eine Karte zur Bestätigung; Rückgängig funktioniert wie in der App.
- **Der Ortsbaum** (neben der Seite auf einem Computer, **Alle Orte** auf einem Telefon) zeigt Kisten unter
  ihrem Ort mit, wie viele Gegenstände in jedem sind, bis zu 50 pro Ort, dann **+N Kisten**. Der Pfeil
  neben einem Ort klappt ein, was darunter ist; **Alle einklappen** und **Alle ausklappen** machen jeden Ort auf
  einmal. Kept merkt sich deine Einklappungen für dein Konto, auf jedem Gerät. Die Orte über der Seite, auf der du bist,
  bleiben auf, auch nach **Alle einklappen**.
- **Gegenstände darauf ziehen:** Ziehe einen Gegenstand aus einer Liste (der eines Standorts, eines Orts oder einer Kiste) auf einen Ort oder eine Kiste im Baum oder auf einen Ort in der Liste, und er wird dorthin verschoben. Mit **Auswählen** ziehst du einen der angehakten Gegenstände, um alle zu verschieben. Ein Ort, der sie nicht aufnehmen kann, leuchtet nicht auf: wo sie schon sind, eine Kiste auf sich selbst oder ein Standort, den du nur ansehen kannst. Ein einzelner Gegenstand, auf einen Serverschrank gezogen, öffnet seine Position, um ihm eine Höheneinheit zu geben; bis dahin führt ihn der Serverschrank als nicht eingebaut. **Rückgängig** in der Meldung holt sie zurück. Ohne Ziehen (Tastatur, Screenreader, Telefon oder Tablet): **Auswählen**, anhaken, dann **Verschieben**.
- **Wo er steht:** neben der Seite ab 1280 px Breite, in schmaleren Fenstern in der Seite (**Alle
  Orte**). **Einstellungen → Profil → Anzeige → Ortsbaum → Immer daneben** hält ihn auch in
  schmaleren Fenstern neben der Seite: ab 768 px mit eingeklappter Seitenleiste, ab 1024 px mit
  offener. Ein Telefon zeigt ihn immer in der Seite: daneben wäre die Seite zu schmal zum Lesen.
  Dieses Gerät merkt sich die Wahl.
- **Seine Breite** (überall, wo er neben der Seite steht): ziehe die Linie am Rand des Baums, oder fokussiere sie
  und nutze die Pfeiltasten, Home und End. **Orte einklappen**, die Schaltfläche oben am Baum,
  klappt ihn ein, um der Seite den ganzen Platz zu lassen; **Orte ausklappen** holt ihn zurück. Dieses Gerät merkt
  sich beides.
- **Er behält seine Stelle:** öffne einen Ort oder eine Kiste aus dem Baum, und auf der nächsten Seite ist der
  Baum dort gescrollt, wo er war, so gehst du die Kisten eines Raums eine nach der anderen durch. Kommst du aus
  der Suche, über einen Link oder ein gescanntes Etikett, scrollt er zur Zeile der Seite selbst. Mit der Tastatur
  bleibt der Fokus auf dieser Zeile. **Nach oben**, nach der letzten Zeile eines langen Baums, führt zurück zum
  Standort.
- Auf einem Standort geht **Einsortieren** „Ohne Ort“ Gegenstand für Gegenstand durch mit einem Ortsauswähler.
- Eine Kiste, die über ihr Etikett geöffnet wird, zeigt ein Fotogitter von dem, was drin ist.
- **Layouts:** Die Seite eines Standorts wechselt zwischen **Liste**, **Raster**, **Graph**, **Tabelle** und
  **Karte**, jedes mit seinem Symbol. **Graph** zeichnet den Standort als Graph seiner Stockwerke, Räume, Kisten
  und Gegenstände in 2D oder 3D ([Der Graph](/de/users/graph/)). **Tabelle** zeigt seine Gegenstände in Tabellenform
  auf einem Bildschirm 1024 px breit oder mehr ([Die Tabellenansicht](/de/users/spreadsheet/)), sodass ein Telefon
  Liste, Raster, Graph, Karte zeigt. **Karte** zeigt den Standort in 3D, Stockwerk für Stockwerk, mit seinen Räumen,
  Regalböden und Kisten ([Die Standortkarte](/de/users/location-map/)). Das **Anzeige**-Menü der Liste bietet
  dieselbe Auswahl. Die eigene Seite eines Ortes (nicht Ohne Ort) hat den Schalter auch, ohne Tabelle. Kept
  merkt sich das Layout für jeden Standort und jeden Ort auf diesem Gerät.
- **Raster** zeigt die Orte und Gegenstände eines Standorts oder Raums als Kacheln, unter den gleichen Überschriften
  **Orte** und **Gegenstände** wie die Liste; jede Überschrift lässt sich einklappen. **Anzeige → Größe** wählt
  **Kleine**, **Mittlere** oder **Große** Kacheln (3, 2 oder 1 pro Zeile auf einem Telefon), und Kept merkt sich
  deine Größe auf diesem Gerät.
- Auf Computer oder Tablet markiert die Seitenleiste den Standort, in dem du bist: auf seiner Seite und auf
  seinen Räumen, Gegenständen, Kisten und Einstellungen.
- **Ein Titelbild:** ein Raum, ein Bereich, ein Möbelstück oder ein Fach hat ein Titelbild, wie ein
  Gegenstand. Auf der Seite des Orts nimmt **Titelbild hinzufügen** eines mit **Foto aufnehmen**
  oder **Foto auswählen** auf oder wählt eines der Fotos des Orts; **Titelbild ändern** macht es
  noch einmal. Das Titelbild erscheint oben auf der Seite des Orts, in seiner Zeile und Kachel in
  Liste und Raster, in der Suche, auf der Karte im Lageplan und wenn sein Etikett gescannt wird;
  ohne Titelbild erscheint sein Symbol. **Fotos bearbeiten** legt Reihenfolge und
  Titelbild fest ([Fotos](/de/users/photos-paperwork/)). Besitzer, Administratoren und Mitglieder
  können das; Betrachter sehen es. [Raumfotos](/de/users/room-photos/) können ein Foto als
  Titelbild des Raums behalten.
- **Ein eigenes Symbol:** ein Raum, ein Bereich, ein Möbelstück oder ein Fach zeigt das Symbol
  seiner Art, bis du ein anderes wählst. Auf der Seite des Orts öffnet **Umbenennen → Symbol
  ändern** die Symbolauswahl: zuerst Räume und Möbel, und ihre Suche findet jedes andere Symbol.
  **Symbol der Art verwenden** kehrt zurück. Es erscheint im Ortsbaum, in Listen, in der Suche und
  beim Wählen eines Orts zum Verschieben, und der Verlauf zeigt das alte und das neue. Besitzer,
  Administratoren und Mitglieder können es ändern, und **Rückgängig** holt das alte zurück.

![Ein Standort im Raster mit kleinen Kacheln: die Überschrift Orte, 9 über den Räumen, dann Gegenstände, 20+ über den Gegenständen, sechs Kacheln pro Zeile, jede nur mit ihrem Namen](../../../../assets/screens/grid-desktop-light.webp)

![Dasselbe Raster im dunklen Design](../../../../assets/screens/grid-desktop-dark.webp)

Links verwenden IDs, nie den Pfad, daher bricht das Verschieben eines Gegenstands einen Link zu ihm nie.

## Möbel mit Fächern

Ein Würfelregal, ein Bücherregal oder eine Kommode ist ein Ort, und jeder Würfel, jedes Regalboden oder jede
Schublade ist ein Ort darin, mit eigenem Namen, Etikett und, wenn du willst, eigenem Code. Ein Serverschrank ist auch ein Möbel, gemessen in Höheneinheiten
([Serverschränke](#serverschränke)).

- **Hier hinzufügen → Raum oder Platz → Möbel mit Fächern …** macht die Möbel und alle ihre Fächer in einem
  Schritt. Wähle eine Vorlage: ein Würfelregal 1 × 4, 2 × 2, 2 × 4, 4 × 4 oder 2 × 8, ein
  Bücherregal (6 Regalböden), eine Kommode (9) oder ein Regalsystem (4). Ändere die Anzahl der Regalböden
  oder Schubladen vor dem Hinzufügen. Die Art der Möbel ist **Möbel**; ihre Fächer sind **Fach**, **Regalboden** oder
  **Schublade**.
- **Wie es steht:** ein Würfelregal, das nicht quadratisch ist, kann **Aufrecht** stehen oder **Liegend**
  liegen. Ein 2 × 4 aufrecht sind 4 Reihen zu 2; liegend 2 Reihen zu 4. Die Fächer werden so gebaut,
  wie es steht.
- **Zählung:** von oben links, zeilenweise, wie du es vor dir siehst. Ein 4 × 4 ist Fach 1 bis
  Fach 16; ein 2 × 4 liegend hat 1 bis 4 in der oberen Reihe und 5 bis 8 darunter. Das Blatt zeigt
  die Zahlen, bevor du es hinzufügst. **Namen der Fächer** nehmen `{n}` für die Nummer, `{row}` und
  `{col}` für die Position. `{parent}` ist der eigene Code des Möbels und `{parent_name}` sein Name: `{parent}-F{row:02}{col:02}` benennt die Würfel `KX06-F0101` und so weiter.
- **Codes:** **Sein eigener Code** gibt den Möbeln einen Code (`KX01`), und **Fachcodes** ein
  Muster für die Fächer, wie `{parent}-F{col:02}{row:02}`: `{parent}` ist der
  Code der Möbel, `{col:02}` die Spalte mit zwei Ziffern. Ein 4 × 4 bekommt dann `KX01-F0101` bis `KX01-F0404`. Jeder Code wird gegen die
  Formatregel des Standorts geprüft (**Einstellungen → der Standort → Allgemein → Deine eigenen Codes**) und
  gegen die bereits vorhandenen Codes; wenn einer nicht passt, wird nichts gemacht und Kept nennt den Code.
  Ein Code scannen oder suchen findet sein Fach.
- **Rückgängig:** Das **Rückgängig** des Toasts legt die Möbel und ihre Fächer in den Papierkorb und gibt ihre
  Codes frei, solange nichts darin abgelegt oder seitdem geändert wurde. **Wiederherstellen** aus dem Papierkorb holt die Codes zurück, außer etwas anderes hat einen inzwischen.
- **Etiketten:** Auf den neuen Möbeln druckt **Alles hier etikettieren** ein Etikett für sie und für jedes
  Fach in Zählreihenfolge.
- **Seine Seite** zeigt die Fächer so, wie es steht, nummeriert wie ihre Etiketten. Tippe eines an,
  um es zu öffnen. **Ihre Etiketten drucken** druckt alle erneut in Zählreihenfolge mit den Namen,
  die sie jetzt haben.
- **In den Papierkorb:** Seine Fächer kommen mit in den Papierkorb und beim **Wiederherstellen**
  mit zurück. Liegt etwas darin oder in einem Fach, fragt Kept nur danach: **Verschieben in** den
  Raum, in dem es steht (oder **Anderen Ort wählen**), oder **Auch sie in den Papierkorb**. Eine
  Kiste wandert so, wie sie ist, mit allem darin. Ein Ort, den du selbst zu den Möbeln hinzugefügt
  hast, zählt als etwas darin. Das **Rückgängig** des Toasts legt alles zurück in sein Fach. Seine Codes und die seiner Fächer sind sofort wieder frei; **Wiederherstellen** oder **Rückgängig** holt jeden zurück, außer etwas anderes hat ihn inzwischen.

### Fächer zu einem Ort hinzufügen

Ein Regal, ein Schrank oder eine Truhe, die du als einfachen Ort angelegt hast, kann später Fächer bekommen,
ohne dass du den Ort neu anlegst.

- **Fächer hinzufügen…** steht unter **Verwalten** auf der Seite eines Ortes ohne Fächer. Fülle es aus wie
  **Möbel mit Fächern …**: eine Vorlage, wie es steht, die Anzahl der Regalböden oder Schubladen, die Namen und die
  Codes der Fächer. Einen Namen und einen übergeordneten Ort gibt es hier nicht: Es ist dieser Ort.
- Der Ort behält seinen Namen, seine Art, seine Codes, sein Etikett, sein Foto und was darin liegt; nichts wird
  verschoben. Seine Fächer entstehen in ihm.
- `{parent}` in einem Namen oder Codemuster ist der erste eigene Code des Ortes. Ein Ort ohne Code kann `{parent}`
  in den **Namen der Fächer** oder den **Codes der Fächer (optional)** nicht verwenden: Kept sagt es und macht
  nichts. Nimm ein Muster ohne `{parent}` und lass die Codes leer, wenn du keine willst.
- In der **Eigenen Reihenfolge** stehen die neuen Fächer hinter den Orten, die schon darin sind. A bis Z sortiert sie
  mit ein.
- **Rückgängig** nimmt die Fächer wieder heraus, solange nichts darin abgelegt oder seitdem geändert wurde: kein
  Gegenstand und kein Ort in einem, keine Umbenennung, kein Code, keine neue Reihenfolge. Es wird abgelehnt, sobald das
  Möbel gedreht, zusammengeführt, geteilt oder in seiner Aufteilung geändert wurde, und nach **Alles hier
  etikettieren**, weil das den Fächern Kurz-IDs gibt. Den Ort selbst umzubenennen oder zu verschieben hindert es nicht.
  Danach ist der Ort wieder ein einfacher Ort und bietet **Fächer hinzufügen…** erneut an; **Wiederherstellen** aus dem
  Papierkorb bringt sie als einfache Orte darin zurück, mit ihren Codes, außer etwas anderes hat einen inzwischen.
- **Wo es nicht angeboten wird:** Die App zeigt **Fächer hinzufügen…** nicht bei Möbeln, die schon Fächer haben
  (ändere stattdessen ihre Aufteilung), bei einem Serverschrank, einem Fach, dem Bereich **Ohne Ort**, einer Etage und
  einem Ort, der noch Fächer von anderen Möbeln enthält, die eine ältere Version beim Verschieben oder Zusammenführen dort
  zurückgelassen hat (verschiebe sie zuerst hinaus). Direkt gefragt, über die API oder eine KI-App, lehnt Kept jeden Fall mit einem eigenen Satz ab.
- **Möbel, die als Raum angelegt sind:** Ein Ort, den du ganz oben in einem Standort oder auf einer Etage hinzufügst,
  ist ein **Raum**, wenn du keine andere Art wählst. **Fächer hinzufügen…** ist dort ausgegraut: Ändere zuerst
  seine Art unter **Umbenennen**, zu **Schrank** oder **Platz**.
- **KI-Apps** schaffen das mit `update_place` und einem `template` ([MCP-Clients](/de/users/mcp-clients/#die-werkzeuge)).

### Möbel drehen

**Drehen…** auf der Seite der Möbel, für ein Würfelregal, das nicht quadratisch ist.

- **Die Oberseite zeigt jetzt:** **Nach rechts** oder **Nach links**, wie du davorstehst. Jedes Fach bewegt sich
  mit der Einheit, mit seinen Gegenständen und seinem gedruckten Etikett.
- **Seine Fächer** wird jedes Mal gefragt, weil die Etiketten schon drauf sind:
  - **Neu nummerieren:** jedes Fach bekommt die Nummer, den Namen und den Code des Ortes, an dem es jetzt steht,
    wieder von oben links gezählt. Ein alter Code funktioniert noch: er öffnet das Fach jetzt an dem Ort, den er
    benannt hat. Druck die Etiketten für die neuen Namen nochmal.
  - **Codes behalten:** nur wie es steht, ändert sich. Jedes Fach behält seine Nummer, seinen Namen und seine
    Codes.
- Das Blatt zeigt das neue Raster, bevor du drehst. Ein Name oder Code, den du selbst getippt hast, bleibt bei seinem
  Fach, egal wie.
- **Rückgängig** dreht es zurück, Nummern, Namen und Codes eingeschlossen, solange nichts darin seitdem geändert
  wurde.

### Fächer zusammenführen und aufteilen

Ein Würfeleinsatz oder ein entfernter Regalboden macht zwei oder mehr Fächer zu einem.

- **Zusammenführen oder aufteilen…**, dann tippe Fächer nebeneinander an, die ein Rechteck ergeben, und
  **Zusammenführen**. Das oben links bleibt, mit Nummer, Name und Code. Die anderen gehen in den Papierkorb; ihre Codes
  und gedruckten Etiketten öffnen das zusammengeführte Fach, und was darin war, zieht hinein.
- Um ein zusammengeführtes Fach aufzuteilen, tippe es an und **Aufteilen**. Jede Zelle kommt mit ihrem Code und
  ihrem Etikett zurück; Gegenstände bleiben im oben linken.
- **Rückgängig** kehrt beides um. Fächer, die **Rückgängig** herausnimmt, kommen in den Papierkorb;
  **Wiederherstellen** aus dem Papierkorb bringt sie zurück, mit ihren Codes, außer etwas anderes
  hat einen inzwischen.
- **Deine eigenen Vorlagen:** **Einstellungen → Konto → Vorlagen → Möbel** enthält die eigenen
  Ortsvorlagen des Kontos: Würfel quer und hoch (aufrecht), Regalböden oder Schubladen, die Arten, die Namen und
  das Codemuster, geteilt mit den Standorten, die du wählst. Besitzer und Admins machen sie; jeder, der Orte hinzufügen
  kann, nutzt sie.
- **Bild, Link und Maße einer Vorlage:** Eine Vorlage kann ein Bild (ein Produktfoto oder eine Zeichnung), einen Produktlink und ihre Außenmaße in Zentimetern haben. Möbel aus der Vorlage zeigen das Bild, markiert mit **Aus der Vorlage**, bis sie ein eigenes Foto haben. **Kopieren** bei einer Vorlage öffnet das Formular mit ihren Werten und ihrem Bild, benannt „… (Kopie)“; eine neue Vorlage kann **Ausgehend von** einer eingebauten oder einer eigenen beginnen.
- **KI-Apps** können dasselbe: `create_place` nimmt ein `template`, und `update_place` ein `template`, ein `turn` oder ein `layout`
  ([MCP-Clients](/de/users/mcp-clients/#die-werkzeuge)); eine Änderung der Aufteilung fügt dort nur hinzu und entfernt kein Fach. Zusammenführen und Aufteilen bleiben in der App. `list_place_templates` listet die eingebauten und eigenen Vorlagen, `create_place_template` legt eine an oder kopiert eine mit `from`, und `update_place_template` ändert eine; `create_place` nimmt eine Vorlage auch beim Namen.

### Aufteilung ändern

**Aufteilung ändern…** auf der Seite des Möbels, wenn ein Würfelregal eine Reihe dazubekommt, ein Bücherregal ein Brett verliert oder aus Fächern Schubladen werden.

- **Seine Fächer sind**: **Fächer**, **Regale** oder **Schubladen**. Regale und Schubladen sind eine Spalte; aus Fächern werden Schubladen in einer Spalte.
- **Größe:** Fächer **Breit** und **Hoch**, oder wie viele Regale oder Schubladen, so wie es jetzt steht.
- **Neue Reihen kommen** **Unten** oder **Oben**, und **Neue Spalten kommen** **Rechts** oder **Links**; bei Regalen und Schubladen heißt es **Neue kommen**. Wird es kleiner, lautet dieselbe Wahl **Entfernte Reihen** und **Entfernte Spalten**, oder **Entfernt** bei Regalen und Schubladen: Sie fallen an diesem Ende weg.
- **Seine Fächer** wird jedes Mal gefragt, wie beim Drehen. **Neu nummerieren** zählt sie wieder von oben links, jedes mit Nummer, Name und Code der Stelle, an der es jetzt steht; ein Code, dessen Stelle wegfällt, wird frei. **Codes behalten** behält jede Nummer, jeden Namen und Code und nummeriert neue Fächer danach und nach denen, die du allein in den Papierkorb gelegt hast. **Neu nummerieren** zählt nicht mit, was im Papierkorb liegt; stellst du später ein Fach wieder her, kann es also einen Namen doppelt geben.
- Das Blatt zeigt das Raster nach der Änderung, neue Fächer mit **Neu** markiert, und die Liste **Entfernt**, mit dem, was jedes enthält. Ein Schnitt durch ein zusammengeführtes Fach wird abgelehnt: teile es zuerst auf.
- **Was darin ist, kommt in** wird nur gefragt, wenn ein entferntes Fach etwas enthält: das Möbel selbst oder ein Fach, das bleibt. Nur die leeren Fächer kommen in den Papierkorb, und ihre Codes sind sofort wieder frei.
- **Rückgängig** stellt es wieder her, wie es war, mit Fächern, Codes und Inhalt, solange sich darin
  seitdem nichts geändert hat. Fächer, die **Rückgängig** herausnimmt, kommen in den Papierkorb;
  **Wiederherstellen** aus dem Papierkorb bringt sie zurück, mit ihren Codes, außer etwas anderes
  hat einen inzwischen.
- **Wiederherstellen** aus dem Papierkorb holt ein entferntes Fach als einfachen Ort im Möbel zurück, nicht in sein Raster; **Rückgängig** setzt es wieder ins Raster, außer es hat inzwischen eigene Fächer bekommen: Dann kommt es auch so als einfacher Ort zurück.
- **Ein Fach, das du allein in den Papierkorb legst**, behält seine Stelle im Raster: Eine Änderung der Aufteilung oder ein Drehen verschiebt es mit seiner Reihe und Spalte, und **Wiederherstellen** oder **Rückgängig** setzt es dorthin zurück. Wurde seine Reihe oder Spalte entfernt oder ist seine Stelle belegt, kommt es als einfacher Ort im Möbel zurück.
- **Ein Fach, das du an einen anderen Ort verschiebst**, verlässt das Raster und ist dort ein einfacher Ort. **Rückgängig** setzt es an seine Stelle zurück, wenn sie noch frei ist.

### Serverschränke

Ein 19-Zoll- oder 10-Zoll-Schrank ist ein Möbel, gemessen in Höheneinheiten (HE). Ein Gerät ist ein
Gegenstand darin: wie viele Einheiten es belegt und bei welcher Einheit es beginnt.

- **Hier hinzufügen → Raum oder Platz → Möbel mit Fächern …**, dann eine Schrankvorlage:
  **19-Zoll-Schrank, 42 HE**, **19-Zoll-Schrank, 24 HE**, **Wandschrank, 12 HE**, **Wandschrank,
  6 HE** oder **10-Zoll-Schrank, 8 HE**. Ändere die **Höheneinheiten** (1 bis 60) und ob er
  **Nummeriert von** **Unten** (U1 unten, wie üblich) oder **Oben** ist. Ein Schrank hat keine
  Fächer; **Eigener Code (optional)** geht trotzdem.
- **Seine Seite** zeigt den Schrank (**Ansicht von** **Vorne** oder **Hinten**) von oben nach unten:
  jedes Gerät bei seinen Einheiten (`U11`, `U5–U6`) und die freien Einheiten dazwischen als
  **Leer**. Einheiten stehen da, wie die Schienen sie drucken, in jeder Sprache.
- **Geräte einbauen:** Verschiebe einen Gegenstand in den Schrank wie an jeden Ort. Er steht unter
  **Noch nicht eingebaut**, und **Einbauen** fragt nach **Beginnt bei** (seine unterste Einheit, in
  einem von oben nummerierten Schrank seine oberste), **Höhe** in Höheneinheiten (auch halbe, etwa
  1,5), **Seite** (**Vorne** oder **Hinten**) und **Tiefe**. **Volle Tiefe** belegt die Einheit auf
  beiden Seiten, **Halbe Tiefe** nur auf seiner, sodass sich ein Switch vorne und ein Fachboden
  hinten eine Einheit teilen.
- **Abgelehnt:** zwei Geräte in derselben Einheit auf derselben Seite, oder ein Gerät über den oberen
  Rand hinaus. Kept nennt das Gerät, das dort ist, und speichert nichts.
- **Höhe 0** ist ein Gerät neben den Schienen, etwa eine Steckdosenleiste: Es belegt keine Einheit
  und steht unter **Neben den Schienen (0 HE)**.
- **Die Seite des Gegenstands** zeigt **Im Serverschrank**: den Schrank, die Einheiten und die
  Tiefe, mit **Ändern**. **Aus der Einheit nehmen** gibt die Einheit frei; der Gegenstand bleibt im
  Schrank.
- **Ein Gerät herausnehmen** gibt seine Einheit frei; zurück im Schrank ist es wieder **Noch nicht
  eingebaut**. **Rückgängig** setzt eine Position zurück, außer jemand hat die Einheit inzwischen
  belegt.
- **Eigene Serverschrank-Vorlagen:** in den Möbelvorlagen der Kontoeinstellungen wähl
  **Serverschrank** unter **Fächer**, dann **Höheneinheiten**, **Nummeriert von**, **Breite des
  Serverschranks** (19 oder 10 Zoll) und **Montiert**. Ein Serverschrank hat keine Fächer, also
  keine Namen oder Codes dafür. Er steht beim Hinzufügen von Möbeln bei den eingebauten Schränken
  und macht diesen Schrank; **Ausgehend von** nimmt einen eingebauten, **Kopieren** kopiert deinen.
- **Geräte verschieben** auf seiner Seite: zieh ein Gerät auf freie Einheiten (mit der Maus),
  oder drück **Verschieben**, dann die Pfeiltasten hoch und runter, jeder Schritt wird vorgelesen
  („U9, volle Tiefe“), und Enter zum Absetzen oder Escape zum Zurücksetzen (verlässt der Fokus
  es, kommt es auch zurück). Gespeichert wird erst beim Absetzen; **Rückgängig** setzt es zurück.
- **Hier etwas einbauen** auf freien Einheiten: such einen Gegenstand an diesem Standort nach Name oder
  Code, oder gib unter **Oder einen neuen Gegenstand hinzufügen** einen Namen ein, und sag im Fenster, das
  sich an diesen Einheiten öffnet, wo er sitzt. Ein Gegenstand von woanders kommt beim Speichern in den
  Serverschrank; war seine Einheit inzwischen belegt, kommt er dorthin zurück, wo er war.
- **Serverschrank ändern** ändert **Höheneinheiten** und **Nummeriert von**. Die Geräte bleiben,
  wo sie sind; nur die Nummern ihrer Einheiten ändern sich. Weniger Einheiten werden abgelehnt,
  solange ein Gerät über der neuen Oberkante sitzt („Switch sitzt über U10: Bau es erst tiefer
  ein.“).
- **Als Serverschrank einrichten:** ein Ort, der auf dem Plan als Serverschrank oder Wandschrank
  gezeichnet ist, bekommt auf seiner Seite **Als Serverschrank einrichten**, mit den Einheiten
  seiner Form. Was darin ist, bleibt, **Noch nicht eingebaut**. **Rückgängig** nimmt das zurück,
  bis ein Gerät darin eingebaut ist.
- **Adressen der Einheiten:** ein Serverschrank mit eigenem Code hat für jede Einheit eine
  Adresse, sein Code und die Einheit: `RACK1-U12`. Scanne oder suche sie, um das Gerät in dieser
  Einheit zu öffnen, oder den Schrank an dieser Einheit, wenn sie frei ist; derselbe Code an zwei
  Standorten fragt, welcher. Ein echter Code, eine Seriennummer oder ein Barcode mit diesem Text
  gewinnt immer. Adressen brauchen eine Verbindung.
- **Offline** liest die Seite eines Serverschranks die Kopie auf dem Telefon; Geräte verschieben
  wartet auf eine Verbindung.
- **KI-Apps** können dasselbe: `create_place` nimmt eine Schrankvorlage mit `units` und
  `numbering`; `update_place` nimmt `rack` (`units`, `numbering`, `width` 19 oder 10, `mount`
  floor oder wall), um einen Ort als Serverschrank einzurichten oder einen zu ändern;
  `update_thing` nimmt `rack_units` und `rack_at`; `search_things` findet das Gerät an einer
  Adresse ([MCP-Clients](/de/users/mcp-clients/#die-werkzeuge)).

## Sein Symbol

Jeder Standort kann ein eigenes Symbol haben, damit Zuhause, Garage und Lagerraum verschieden
aussehen.

- **Wählen:** **Standorteinstellungen → Allgemein → Symbol**, für Eigentümer und Admins. **Symbol
  ändern** öffnet die Symbolauswahl der Typen: zuerst Häuser, Gebäude und andere Orte, und ihre
  Suche findet jedes andere Symbol. Ein gewähltes Symbol wird sofort gespeichert.
- **Wo es erscheint:** im Menü, auf der Startseite, unter Mehr, bei den Standorten in den
  Einstellungen (auch den gelöschten), in der Suche, auf der Seite des Standorts und in der Mitte
  seines Graphen.
- **Keins gewählt:** Das Symbol der Art erscheint, wie bisher. **Symbol der Art verwenden** kehrt
  dorthin zurück.
- Alle, die den Standort öffnen können, sehen sein Symbol. Der Verlauf zeigt, wer es wann geändert
  hat. Ein Export des Standorts nimmt es mit, und der Import dieses Exports bringt es zurück.

## Maße: Passt es hier hinein?

Ein Ort kann Maße haben, ein Gegenstand auch ([Gegenstände](/de/users/things/#größe)), damit Kept sagen kann,
ob etwas passt, bevor du es verschiebst.

- **Innenmaße eines Orts:** auf seiner Seite **Größe → Maße angeben**: Breite, Tiefe und Höhe
  innen, in deinen Einheiten (**Einstellungen → Profil → Anzeige → Einheiten**). Ein Schrank, eine
  Schublade, ein Regalboden. Alle drei angeben oder keins.
- **Möbel** bekommen auch ihre **Außen**maße, und jedes Fach nimmt seine Innenmaße daraus: die
  Breite auf die Spalten verteilt, die Höhe auf die Reihen, abzüglich der Bretter, wie die Karte
  sie zeichnet (Rahmen und Trennwände eines Würfelregals; die 18-mm-Bretter, der Sockel und die
  Rückwand eines Bücherregals oder einer Kommode; die Pfosten und Böden eines offenen Regals, auf dem obersten Boden höchstens 40 cm). Die Seite eines Fachs sagt **Aus den Maßen von**
  seinem Möbel. Gib einem Fach eigene Innenmaße, wenn sein Boden woanders sitzt; die eigenen gelten.
  Ein Würfelregal ohne Maße bekommt die 33-cm-Würfel, die die Karte dafür zeichnet.
- **Beim Verschieben** eines Gegenstands mit Maßen an einen Ort mit Innenmaßen, auch in eine Kiste,
  sagt das Verschieben-Fenster **Passt**, **Passt gedreht** (eine Vierteldrehung auf dem Boden:
  Breite und Tiefe getauscht) oder was zu groß ist und um wie viel, für die Lage, die am nächsten
  kommt: **4 cm zu breit und 2 cm zu hoch**. Kept legt nichts auf die Seite und hält das
  Verschieben nie auf: Eine weiche Kiste gibt nach, ein Deckel geht ab. Fehlt ein Maß, sagt es
  nichts.
- **Räume** haben hier keine Maße: Die Größe eines Raums ist sein Rechteck auf der
  [Karte](/de/users/location-map/#die-echte-größe-eines-raums).
- **Serverschränke:** Geräte mit Maßen werden mit Breite und Tiefe des Schranks verglichen (die
  Höhe sind seine Höheneinheiten). Die Öffnung eines 19-Zoll-Schranks ist 450 mm, solange du dem
  Schrank keine Innenmaße gibst; seine Tiefe zählt, sobald du eine angibst. Die Seite des Schranks,
  **Einbauen** und die Seite des Geräts sagen **5 cm zu tief**; die Position wird trotzdem
  gespeichert, denn tiefe Geräte dürfen hinten herausstehen.
- **KI-Apps:** `add_thing` und `update_thing` nehmen `size` (die Außenmaße) und `inside`,
  `update_place` nimmt `inside` und `outside`, jeweils `[Breite, Tiefe, Höhe]` in Millimetern,
  null löscht eines; `get_thing` gibt sie zurück ([MCP-Clients](/de/users/mcp-clients/#die-werkzeuge)).

## Seine Position

Mit der Position eines Standorts wählt **Vorschlagen, wo ich bin** in Erfassen ihn, wenn du dort
bist ([Kept auf deinem Telefon](/de/users/phone-app/#kamera-galerie-und-scannen)).

- **Festlegen:** **Standorteinstellungen → Allgemein → Position**, für Eigentümer und Admins.
  **Meine aktuelle Position verwenden** liest die Position des Telefons einmal (der Browser fragt
  zuerst) und füllt **Breitengrad** und **Längengrad**; oder tippe sie in Grad ein, etwa 30.0444
  und 31.2357. Dann **Speichern**. **Position entfernen** löscht sie. Persönlich hat keine: es geht
  mit dir, wohin du gehst.
- **Über einfaches HTTP** geben Browser die Position nicht heraus: tippe sie stattdessen ein.
- **In Karten öffnen** öffnet OpenStreetMap an der gespeicherten Position in einem neuen Tab. Erst
  dann verlässt die Position Kept.
- **Wie nah:** Erfassen schlägt einen Standort vor, wenn das Telefon höchstens 150 m von seiner
  Position entfernt ist, bei zweien den näheren. 150 m decken ein Haus mit Garten und die übliche
  Ungenauigkeit eines Telefons im Haus ab und unterscheiden trotzdem zwei Straßen.
- **Wer sie sieht:** Eigentümer und Admins auf dieser Seite, und für den Vorschlag die Telefone
  derer, die dort Gegenstände hinzufügen. Betrachter und geteilte Links bekommen sie nie. Der Verlauf sagt,
  dass sich die Position geändert hat, wer sie geändert hat und wann, nie wo. Ein Export des
  Standorts enthält sie, und der Import dieses Exports bringt sie zurück.

## Persönlich ausblenden

Jeder bekommt einen **Persönlich**-Standort. Wenn du ihn nicht brauchst, schalte **Persönlich ausblenden** in
**Einstellungen → Profil → Deine Standorte** ein, und aus, um ihn jederzeit wieder zu zeigen. Es ist deine
eigene Einstellung: niemand sonst sieht eine Änderung.

- **Verschwunden aus:** den Standorten im Menü, Home, Listen, Suche und deren Filtern. Ein Modul, das nur
  Persönlich verfolgt (Fahrzeuge zum Beispiel), verschwindet mit ihm aus dem Menü.
- **Unverändert:** alles darin. Ein Link auf Persönlich oder auf einen Gegenstand darin öffnet es immer noch. Ausblenden
  ist aufräumen, nicht schützen: es sperrt nichts.
- **Erinnerungen erreichen dich weiter**, als Benachrichtigungen, im Digest und im Kalender-Feed. Schalte sie in
  **Einstellungen → Profil → Benachrichtigungen** aus, wo Persönlich weiter gelistet ist.
- **Erfassen** startet in deinem anderen Standort, oder in Persönlich, wenn du sonst nirgends Gegenstände hinzufügen
  kannst.
- **Import** bietet die anderen Standorte, die du besitzt oder verwaltest, oder Persönlich, wenn es keine gibt. Ein
  vergangener Import lässt sich aus Aktivität weiter öffnen, wohin er auch ging.
- **Offline verfügbar halten** in **Einstellungen → Dieses Gerät** behält die Zeile von Persönlich, solange ihre Kopie
  auf dem Gerät ist, damit du es ausschalten kannst.
- **Meine Daten exportieren** übernimmt den ersten anderen Standort, den du besitzt, und Persönlich bleibt auf **Einen
  Standort exportieren**. Wenn du keinen anderen Standort besitzt, übernimmt es Persönlich.
- **Dein persönlicher KI-Schlüssel** zahlt auch für einen Standort, den du besitzt und allein nutzt, wenn das Konto
  dieses Standorts keinen eigenen Schlüssel hat. Für einen gemeinsamen Standort zahlt er nie.
- **Der Assistent** lässt Persönlich weg, es sei denn, du öffnest es aus Persönlich. **Verbindungen** (persönliche
  Tokens und verbundene Apps) behalten die Standorte, die du ihnen gegeben hast, versteckt oder nicht.

Du kannst ihn nicht ausblenden, solange er dein einziger Standort ist. Wenn er später dein einziger Standort wird (du
gehst, wirst entfernt, der andere Standort wird gelöscht), zeigt er sich von allein wieder und blendet sich wieder aus,
wenn du einen anderen hast.

## Verwandt

- [Alltagsnutzung](/de/users/everyday-use/) für das größere Bild.
- [Schlagwörter](/de/users/tags/) für das, was ein Gegenstand außer seinem Ort noch ist.
- [Einen Standort teilen](/de/users/everyday-use/#einen-standort-teilen) für das Hineinlassen von Leuten.
