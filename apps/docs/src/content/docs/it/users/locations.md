---
title: Luoghi, stanze e scatole
description: "L'albero in cui sta tutto: luoghi, stanze e punti, scatole e contenitori, Senza posto, i layout di un luogo (Elenco, Griglia, Grafo, Tabella, Mappa), e Seleziona per molte cose alla volta."
---

Tutto sta in un albero: un **luogo** (Home, Garage, un deposito) contiene **stanze e punti** ("stanza o punto" è la parola di Kept per qualsiasi posto), che contengono **oggetti**. Un oggetto può essere una **scatola o contenitore** che contiene altri oggetti, quanto in profondità vuoi. Ogni luogo ha anche **Senza posto**, per gli oggetti che non hanno ancora un posto.

- Su un luogo, una stanza o una scatola, **Aggiungi qui** aggiunge un **Oggetto**, una **Scatola / contenitore** o una **Stanza o punto**, oppure [mobili con vani](#mobili-con-vani).
- Gli elenchi hanno una casella di ricerca, **+ Filtro**, **Viste** salvate e un pulsante **Aspetto** per ordinamento e raggruppamento. I filtri stanno nell'indirizzo, quindi un elenco filtrato si può segnare o condividere.
- **Seleziona** (accanto alla casella di ricerca, per chi può modificare gli oggetti) segna gli oggetti nell'elenco di un luogo, posto o scatola, in Elenco o Griglia. Fai clic o tocca un punto qualsiasi di una riga per segnarla; **⌘/Ctrl-click** apre ancora l'oggetto in una nuova scheda. Fai **Shift-click** su una riga (o premi **Shift+Space** sulla sua casella) per segnare ogni riga a partire dall'ultima che hai segnato. Poi: **Sposta**, **Aggiungi tag…** o **Rimuovi tag…**, **Imposta un campo…**, **Preleva** (nel vassoio), **Stampa etichette**, **Aggiungi a un incidente** e **Pacchetto per il risarcimento** (proprietari e amministratori, se Ricevute e garanzie è attivo), oppure **Sposta nel Cestino**. La barra è quella della [Tabella](/it/users/spreadsheet/).
- **Imposta un campo…** dà a ogni oggetto segnato un valore: tipo, marca, modello, condizioni e il resto. Le modifiche aspettano, segnate **Non ancora salvato**, finché non premi **Salva N modifiche**; un solo **Annulla** ripristina l'intero salvataggio. Serve una connessione. Se nel frattempo qualcuno ne ha modificato uno, quello aspetta: **Mantieni la mia** o **Mantieni la loro**.
- **Sposta nel Cestino** ne sposta fino a 200 alla volta e serve una connessione. Chiede prima cosa succede a ciò che c'è dentro una scatola (spostarlo fuori, o cestinarlo anche quello) e di ciò che è stato prestato, poi un solo **Annulla** li riporta tutti indietro.
- **Ordine:** posti e oggetti si leggono Dalla A alla Z con i numeri in ordine (Scatola 2 prima di Scatola 10), uguale nell'app, offline, nelle esportazioni e per le app AI. I piani vengono prima, nel loro ordine. Su un posto, **Aspetto → Oggetti: ordina per** ordina i suoi oggetti; i suoi posti restano Dalla A alla Z.
- **Il tuo ordine:** su un posto, **Gestisci → Ordine dei posti qui → Ordine personalizzato** mette i posti al suo interno nell'ordine che scegli: trascinane uno dalla maniglia, oppure usa le frecce su e giù accanto a ciascuno (anche da tastiera e lettori di schermo). **Dalla A alla Z** torna in qualsiasi momento, e passando di nuovo a **Ordine personalizzato** ripristina il tuo ordine. L'albero, la mappa, le esportazioni e le app AI lo seguono.
- **Ordine dei piani:** sulla pagina di un luogo, **Ordine dei piani** imposta l'ordine dei piani al suo livello superiore allo stesso modo: trascinane uno, oppure usa le frecce su e giù accanto. La mappa li impila in quell'ordine, il primo è il piano terra. Gli altri posti al livello superiore di un luogo restano Dalla A alla Z. Compare quando ci sono due piani, per chi può modificare lì.
- **Trasforma posti in scatole…** nel **Gestisci** di un posto elenca i posti al suo interno: segnane alcuni, oppure **Seleziona tutto**, e diventano scatole in un solo passaggio, ciascuna che conserva il suo ID, etichetta e contenuto. Un posto che contiene posti non si può segnare: una scatola contiene solo oggetti. L'**Annulla** della notifica li riporta tutti posti, come erano; resta nella cronologia per 7 giorni.
- L'assistente e le app AI possono fare lo stesso: rinominare un posto, cambiarne il tipo o l'icona, spostarlo, impostare i suoi campi, l'ordine dei posti al suo interno o dei piani al livello superiore, e trasformare posti in scatole (`update_place` e `turn_into_boxes`, [client MCP](/it/users/mcp-clients/)). L'assistente mostra una scheda per confermare prima; Annulla funziona come nell'app.
- L'albero dei posti (accanto alla pagina su computer, **Tutti i posti** su un telefono) mostra le scatole sotto il loro posto con quanti oggetti ci sono in ciascuna, fino a 50 per posto, poi **+N scatole**. La freccia accanto a un posto comprime ciò che sta sotto; **Comprimi tutto** e **Espandi tutto** lo fanno per ogni posto in una volta. Kept ricorda le tue compressioni per il tuo account, su ogni dispositivo. I posti sopra la pagina in cui sei restano aperti, anche dopo **Comprimi tutto**.
- **Trascinaci gli oggetti:** trascina un oggetto da un elenco (quello di un luogo, di un posto o di una scatola) su un posto o una scatola dell'albero, o su un posto dell'elenco, e ci viene spostato. Con **Seleziona** attivo, trascina uno degli oggetti spuntati per spostarli tutti. Un posto che non può accoglierli non si illumina: dove sono già, una scatola su sé stessa, o un luogo che puoi solo vedere. Un solo oggetto lasciato su un armadio rack apre la sua posizione per dargli un'unità; fino ad allora l'armadio rack lo mostra come non posizionato. **Annulla** nell'avviso li rimette a posto. Senza trascinare (tastiera, lettore di schermo, telefono o tablet): **Seleziona**, spunta, poi **Sposta**.
- **Dove sta:** accanto alla pagina da 1280 px di larghezza, dentro la pagina (**Tutti i posti**) in una finestra più stretta. **Impostazioni → Profilo → Aspetto → Albero dei posti → Sempre accanto** lo tiene accanto alla pagina anche in una finestra più stretta: da 768 px con la barra laterale compressa, da 1024 px con la barra aperta. Un telefono lo mostra sempre dentro la pagina: accanto, la pagina sarebbe troppo stretta da leggere. Questo dispositivo ricorda la scelta.
- **La sua larghezza** (ovunque sia accanto alla pagina): trascina la linea lungo il bordo dell'albero, o focalizzala e usa i tasti freccia, Home e End. **Comprimi posti**, il pulsante in cima all'albero, lo comprime per lasciare tutto lo spazio alla pagina; **Espandi posti** lo riporta. Questo dispositivo ricorda entrambi.
- **Tiene il suo posto:** apri un posto o una scatola dall'albero, e nella pagina successiva l'albero è scorso dov'era, così passi le scatole di una stanza una dopo l'altra. Arrivando dalla ricerca, da un link o da un'etichetta scansionata, scorre fino a mostrare la riga della pagina stessa. Con la tastiera il focus resta su quella riga. **Torna su**, dopo l'ultima riga di un albero lungo, risale al luogo.
- Su un luogo, **Sistemali** passa in rassegna Senza posto un oggetto alla volta con un selettore di posto.
- Una scatola aperta dalla sua etichetta mostra una griglia di foto di ciò che contiene.
- **Layout:** la pagina di un luogo passa da **Elenco**, **Griglia**, **Grafo**, **Tabella** e **Mappa**, ciascuna con la sua icona. **Grafo** disegna il luogo come un grafo dei suoi piani, stanze, scatole e oggetti, in 2D o 3D ([Il grafo](/it/users/graph/)). **Tabella** mostra i suoi oggetti come un foglio di calcolo, su uno schermo largo almeno 1024 px ([La vista foglio di calcolo](/it/users/spreadsheet/)), quindi un telefono mostra Elenco, Griglia, Grafo, Mappa. **Mappa** mostra il luogo in 3D, piano per piano, con le sue stanze, scaffali e scatole ([La mappa del luogo](/it/users/location-map/)). Il menu **Aspetto** dell'elenco offre la stessa scelta. La pagina di un posto (non Senza posto) ha l'interruttore anche lei, senza Tabella. Kept ricorda il layout per ogni luogo e ogni posto su quel dispositivo.
- **Griglia** mostra i posti e gli oggetti di un luogo o stanza come riquadri, sotto le stesse intestazioni **Posti** e **Oggetti** di Elenco; ogni intestazione si comprime. **Aspetto → Dimensioni** sceglie riquadri **Piccolo**, **Medio** o **Grande** (3, 2 o 1 per fila su un telefono), e Kept ricorda la tua dimensione su quel dispositivo.
- Su computer o tablet, la barra laterale segna il luogo in cui ti trovi: nella sua pagina, e nelle sue stanze, oggetti, scatole e impostazioni.
- **Una foto di copertina:** una stanza, un angolo, un mobile o uno scomparto ha una foto di copertina, come un oggetto. Nella pagina del posto, **Aggiungi una foto di copertina** ne scatta una con **Scatta una foto** o **Scegli una foto**, o sceglie una delle foto del posto; **Cambia la copertina** lo rifà. La copertina appare in cima alla pagina del posto, sulla sua riga e sul suo riquadro in Elenco e Griglia, nella ricerca, sulla scheda della mappa e quando se ne scansiona l'etichetta; senza, appare la sua icona. **Modifica le foto** imposta l'ordine e la copertina ([Foto](/it/users/photos-paperwork/)). Possono farlo proprietari, amministratori e membri; i visualizzatori la vedono. Le [foto delle stanze](/it/users/room-photos/) possono tenere una foto come copertina della stanza.
- **Un'icona sua:** una stanza, un angolo, un mobile o uno scomparto mostra l'icona del suo tipo finché non ne scegli un'altra. Nella pagina del posto, **Rinomina → Cambia icona** apre il selettore di icone: prima stanze e mobili, e la sua ricerca trova qualsiasi altra icona. **Usa l’icona del tipo** ci torna. Compare nell'albero dei posti, negli elenchi, nella ricerca e quando scegli un posto in cui spostare qualcosa, e la cronologia mostra la vecchia e la nuova. Possono cambiarla proprietari, amministratori e membri, e **Annulla** rimette la vecchia.

![Un luogo in Griglia con riquadri Piccoli: l'intestazione Posti, 9 sopra le stanze, poi l'intestazione Oggetti, 20+ sopra gli oggetti, sei riquadri a fila, ciascuno con solo il nome](../../../../assets/screens/grid-desktop-light.webp)

![La stessa griglia nel tema scuro](../../../../assets/screens/grid-desktop-dark.webp)

I link usano gli ID, mai il percorso, quindi spostare un oggetto non rompe mai un link verso di esso.

## Mobili con vani

Uno scaffale a cubi, una libreria o una cassettiera è un posto, e ogni cubo, ripiano o cassetto è un posto al suo interno, con il suo nome, la sua etichetta e, se vuoi, il suo codice. Anche un armadio rack è un mobile, misurato in unità rack ([Armadi rack](#armadi-rack)).

- **Aggiungi qui → Stanza o punto → Mobile con vani…** crea il mobile e tutti i suoi vani in un solo passo. Scegli un modello: scaffale a cubi 1 × 4, 2 × 2, 2 × 4, 4 × 4 o 2 × 8, libreria (6 ripiani), cassettiera (9) o scaffalatura (4). Cambia il numero di ripiani o cassetti prima di aggiungerlo. Il tipo del mobile è **Mobili**; i suoi vani sono **Vano**, **Ripiano** o **Cassetto**.
- **Come sta:** uno scaffale a cubi non quadrato può stare **In piedi** o giacere **Sdraiato**. Un 2 × 4 in piedi è 4 file di 2; sdraiato, 2 file di 4. I vani sono costruiti come sta.
- **Conteggio:** dall'alto a sinistra, riga dopo riga, come lo vedi davanti a te. Un 4 × 4 è Vano 1 fino a Vano 16; un 2 × 4 sdraiato ha da 1 a 4 sulla prima riga e da 5 a 8 sotto. Il foglio mostra i numeri prima di aggiungerlo. **Nomi dei vani** usano `{n}` per il numero, `{row}` e `{col}` per dove si trova. `{parent}` è il codice proprio del mobile e `{parent_name}` il suo nome: `{parent}-F{row:02}{col:02}` chiama i vani `KX06-F0101` e così via.
- **Codici:** **Il suo codice** dà al mobile un codice (`KX01`), e **Codici dei vani** un modello per i vani, ad esempio `{parent}-F{col:02}{row:02}`: `{parent}` è il codice del mobile, `{col:02}` la colonna con due cifre. Un 4 × 4 ottiene quindi `KX01-F0101` fino a `KX01-F0404`. Ogni codice viene controllato rispetto alla regola di formato del luogo (**Impostazioni → il luogo → Generali → I tuoi codici personali**) e rispetto ai codici già presenti; se uno non va bene, non viene creato nulla e Kept segnala il codice. Scansionare o cercare un codice trova il suo vano.
- **Annulla:** l'**Annulla** della notifica mette il mobile e i suoi vani nel Cestino e libera i loro codici, a patto che non ci sia stato messo nulla dentro o modificato da allora. **Ripristina** dal Cestino riprende i codici, a meno che nel frattempo uno non sia su qualcos'altro.
- **Etichette:** sul nuovo mobile, **Etichetta tutto qui** stampa un'etichetta per esso e per ogni vano, in ordine di conteggio.
- **La sua pagina** mostra i vani come sta, numerati come le loro etichette. Tocca uno per aprirlo. **Stampa le loro etichette** li stampa tutti di nuovo, in ordine di conteggio, con i nomi che hanno ora.
- **Sposta nel cestino:** i suoi vani vanno nel Cestino con esso e tornano con esso con **Ripristina**. Se c'è qualcosa nel mobile o in un vano, Kept chiede solo di quello: **Spostali in** la stanza in cui si trova (oppure **Scegli un altro posto**), oppure **Cestina anche quelli**. Una scatola si sposta così com'è, con ciò che contiene. Un posto che hai aggiunto tu al mobile conta come qualcosa al suo interno. L'**Annulla** della notifica rimette ogni cosa nel suo vano. I suoi codici e quelli dei suoi vani sono subito liberi; **Ripristina** o **Annulla** riprende ciascuno, a meno che nel frattempo non sia su qualcos'altro.

### Aggiungere vani a un posto

Uno scaffale, un armadio o un baule creato come posto semplice può avere dei vani in seguito, senza crearlo di nuovo.

- **Aggiungi vani…** è sotto **Gestisci**, nella pagina di un posto che non ne ha. Compilalo come **Mobile con vani…**: un modello, come sta, il numero di ripiani o cassetti, i nomi e i codici dei vani. Non si chiedono un nome né un posto che lo contiene: è questo posto.
- Il posto mantiene il suo nome, il suo tipo, i suoi codici, la sua etichetta, la sua foto e ciò che contiene, e non si sposta nulla. I suoi vani vengono creati al suo interno.
- `{parent}` in un nome o in un modello di codice è il primo codice proprio del posto. Un posto senza codice non può usare `{parent}` in **Nomi dei vani** né in **Codici dei vani (facoltativo)**: Kept lo dice e non crea nulla. Usa un modello senza, e lascia vuoti i codici se non ne vuoi.
- In **Ordine personalizzato** i vani nuovi vanno dopo i posti che ci sono già. Dalla A alla Z, si ordinano insieme a loro.
- **Annulla** toglie di nuovo i vani, purché da allora non ci sia stato messo o cambiato nulla: nessun oggetto o posto in un vano, nessun cambio di nome, nessun codice, nessun nuovo ordine tra loro. Viene rifiutato se il mobile è stato ruotato, se i vani sono stati uniti o divisi o se la disposizione è cambiata, e dopo **Etichetta tutto qui**, perché dà ai vani degli ID brevi. Rinominare o spostare il posto stesso non lo impedisce. Dopo torna un posto semplice e offre di nuovo **Aggiungi vani…**; **Ripristina** dal Cestino li riporta come posti normali al suo interno, con i loro codici, a meno che nel frattempo uno non sia su qualcos'altro.
- **Dove non viene offerto:** l'app non mostra **Aggiungi vani…** su un mobile che ha già dei vani (cambiane invece la disposizione), un armadio rack, un vano, l'area **Senza posto**, un piano o un posto che contiene ancora vani di un altro mobile, lasciati lì da una versione precedente quando sono stati spostati o uniti (spostali fuori prima). Se lo si chiede direttamente, tramite l'API o un'app AI, Kept rifiuta ogni caso con una frase propria.
- **Un mobile salvato come stanza:** un posto aggiunto in cima a un luogo o su un piano è una **Stanza** se non hai scelto un altro tipo. Lì **Aggiungi vani…** è in grigio: cambia prima il suo tipo in **Rinomina**, scegliendo **Armadio** o **Punto**.
- Le app AI possono farlo con `update_place` e un `template` ([client MCP](/it/users/mcp-clients/#gli-strumenti)).

### Ruotare il mobile

**Ruotalo…** nella pagina del mobile, per uno scaffale a cubi non quadrato.

- **La parte alta ora è:** **A destra** o **A sinistra**, come lo guardi. Ogni vano si sposta con l'unità, con i suoi oggetti e la sua etichetta stampata.
- **I suoi vani** viene chiesto ogni volta, perché le etichette sono già applicate:
  - **Rinumera:** ogni vano ottiene il numero, nome e codice di dove si trova ora, contato di nuovo dall'alto a sinistra. Un vecchio codice funziona ancora: apre il vano ora nel posto che ha nominato. Stampa di nuovo le etichette per i nuovi nomi.
  - **Mantieni i codici:** cambia solo come sta. Ogni vano mantiene il suo numero, nome e codici.
- Il foglio mostra la nuova griglia prima di girarlo. Un nome o un codice che hai digitato tu resta con il suo vano in ogni caso.
- **Annulla** riporta indietro, numeri, nomi e codici inclusi, a patto che niente al suo interno sia cambiato da allora.

### Unire e dividere i vani

Un inserto a cubi o un ripiano rimosso rende un unico vano da due o più vani.

- **Unisci o dividi…**, poi tocca vani affiancati che formano un rettangolo e **Unisci**. Quello in alto a sinistra resta, con il suo numero, nome e codice. Gli altri vanno nel Cestino; i loro codici e le etichette stampate aprono il vano unito, e ciò che conteneva si sposta dentro.
- Per dividere un vano unito, toccalo e **Dividi**. Ogni cella torna con il suo codice e la sua etichetta; gli oggetti restano in quello in alto a sinistra.
- **Annulla** inverte entrambe le operazioni. I vani che **Annulla** toglie vanno nel Cestino, e **Ripristina** dal Cestino li riporta, con i loro codici, a meno che nel frattempo uno non sia su qualcos'altro.
- **I tuoi modelli:** **Impostazioni → Account → Modelli → Mobili** ha i modelli di posto dell'account: cubi in orizzontale e in verticale (in piedi), ripiani o cassetti, i tipi, i nomi e il modello di codice, condivisi con i luoghi che scegli. Proprietari e amministratori li creano; chiunque possa aggiungere posti li usa.
- **Immagine, link e misure di un modello:** un modello può avere un'immagine (una foto del prodotto o un disegno), un link al prodotto e le sue misure esterne in centimetri. I mobili creati dal modello mostrano l'immagine, segnata **Dal modello**, finché non hanno una foto propria. **Copia** su un modello apre il modulo con i suoi valori e la sua immagine, con il nome «… (copia)»; un modello nuovo può **Partire da** uno integrato o da uno dei tuoi.
- Le app AI possono fare lo stesso: `create_place` prende un `template`, e `update_place` un `template`, un `turn` o un `layout` ([client MCP](/it/users/mcp-clients/#gli-strumenti)); lì una modifica della disposizione aggiunge soltanto e non toglie nessun vano. Unire e dividere restano nell'app. `list_place_templates` elenca i modelli integrati e i tuoi, `create_place_template` ne crea uno o ne copia uno con `from`, e `update_place_template` ne cambia uno; `create_place` accetta anche un modello per nome.

### Cambiare la disposizione

**Cambia disposizione…** nella pagina del mobile, quando una scaffalatura a cubi guadagna una fila, una libreria perde un ripiano o i vani diventano cassetti.

- **I suoi vani sono**: **Vani**, **Scaffali** o **Cassetti**. Scaffali e cassetti sono una colonna, quindi passare dai vani ai cassetti ne tiene una colonna.
- **Dimensione:** vani **In larghezza** e **In altezza**, o quanti scaffali o cassetti, come sta ora.
- **Le nuove file vanno** **In basso** o **In alto**, e **Le nuove colonne vanno** **A destra** o **A sinistra**; per scaffali e cassetti dice **I nuovi vanno**. Quando diventa più piccolo, la stessa scelta è **File tolte** e **Colonne tolte**, o **Tolti** per scaffali e cassetti: escono da quel lato.
- **I suoi vani** viene chiesto ogni volta, come per ruotarlo. **Rinumera** li conta di nuovo dall'alto a sinistra, ognuno con numero, nome e codice della posizione in cui si trova ora; un codice il cui posto scompare viene liberato. **Mantieni i codici** tiene ogni numero, nome e codice e numera i vani nuovi dopo di loro e dopo quelli che hai messo da soli nel cestino. **Rinumera** non conta ciò che è nel cestino, quindi ripristinarne uno più tardi può ripetere un nome.
- Il foglio mostra la griglia dopo la modifica, i vani nuovi segnati **Nuovo**, e l'elenco **Tolti**, con ciò che contiene ciascuno. Un taglio attraverso un vano unito viene rifiutato: dividilo prima.
- **Quello che contengono va in** viene chiesto solo quando un vano tolto contiene qualcosa: il mobile stesso o un vano che resta. Nel cestino finiscono solo i vani vuoti, e i loro codici sono subito liberi.
- **Annulla** lo rimette com'era, vani, codici e contenuto compresi, purché nulla sia cambiato da allora. I vani che **Annulla** toglie vanno nel Cestino, e **Ripristina** dal Cestino li riporta, con i loro codici, a meno che nel frattempo uno non sia su qualcos'altro.
- **Ripristina** dal cestino riporta un vano tolto come un posto normale dentro il mobile, non nella sua griglia; **Annulla** lo rimette nella griglia, a meno che nel frattempo non abbia avuto dei vani propri: allora torna anche così come un posto normale.
- **Un vano messo da solo nel cestino** tiene il suo posto nella griglia: un cambio di disposizione o una rotazione lo sposta con la sua fila e la sua colonna, e **Ripristina** o **Annulla** lo rimette lì. Se la sua fila o colonna è stata tolta, o il suo posto è occupato, torna come un posto normale dentro il mobile.
- **Un vano che sposti in un altro posto** esce dalla griglia e lì è un posto normale. **Annulla** lo rimette dov'era, se è ancora libero.

### Armadi rack

Un armadio rack da 19 o da 10 pollici è un mobile misurato in unità rack (U). Un apparato è un oggetto al suo interno: quante unità occupa e da quale unità parte.

- **Aggiungi qui → Stanza o punto → Mobile con vani…**, poi un modello di armadio: **Armadio rack da 19 pollici, 42U**, **Armadio rack da 19 pollici, 24U**, **Armadio rack a muro, 12U**, **Armadio rack a muro, 6U** o **Armadio rack da 10 pollici, 8U**. Cambia le **Unità** (da 1 a 60) e se sono **Numerate da** **In basso** (U1 in basso, il solito) o **In alto**. Un armadio non ha vani; **Il suo codice (facoltativo)** resta possibile.
- **La sua pagina** mostra l'armadio (**Vista da** **Davanti** o **Dietro**) dall'alto in basso: ogni apparato alle sue unità (`U11`, `U5–U6`) e le unità libere in mezzo come **Vuoto**. Le unità si scrivono come le stampano i montanti, in ogni lingua.
- **Mettere un apparato:** sposta un oggetto nell'armadio come in qualsiasi luogo. Compare sotto **Non ancora posizionato**, e **Posizionalo** chiede **Inizia da** (la sua unità più bassa, o la più alta in un armadio numerato dall'alto), **Altezza** in unità rack (anche mezze, come 1,5), **Lato** (**Davanti** o **Dietro**) e **Profondità**. **Profondità piena** occupa l'unità su entrambi i lati, **Mezza profondità** solo sul suo, così uno switch davanti e un ripiano dietro possono condividere un'unità.
- **Rifiutato:** due apparati nella stessa unità sullo stesso lato, o un apparato oltre la cima dell'armadio. Kept nomina l'apparato che c'è già e non salva nulla.
- **Altezza 0** è un apparato accanto ai montanti, come una ciabatta: non occupa unità ed è elencato sotto **Accanto ai montanti (0U)**.
- **La pagina dell'oggetto** mostra **Nell'armadio rack**: l'armadio, le unità e la profondità, con **Cambia**. **Toglilo dalla sua unità** libera l'unità e lascia l'oggetto nell'armadio.
- **Togliere un apparato** dall'armadio libera la sua unità; se torna, è di nuovo **Non ancora posizionato**. **Annulla** rimette una posizione, a meno che qualcuno abbia preso quell'unità nel frattempo.
- **I tuoi modelli di armadio rack:** nei modelli di mobili delle impostazioni dell’account
  scegli **Armadio rack** in **Vani**, poi **Unità**, **Numerate da**, **Larghezza dell’armadio
  rack** (19 o 10 pollici) e **Montaggio**. Un armadio rack non ha vani, quindi niente nomi o
  codici per loro. Compare con gli armadi predefiniti quando aggiungi un mobile e crea
  quell’armadio; **Parti da** prende uno predefinito e **Copia** copia il tuo.
- **Sposta gli apparati** nella sua pagina: trascina un apparato su unità libere (col mouse),
  oppure premi **Sposta**, poi le frecce su e giù, ogni passo letto ad alta voce («U9, profondità
  piena»), e Invio per posarlo o Esc per rimetterlo (se il focus esce, torna anche così). Nulla si
  salva finché non è posato; **Annulla** lo rimette.
- **Metti qualcosa qui** su unità libere: cerca una cosa di questo luogo per nome o codice, oppure
  scrivi un nome in **Oppure aggiungi una cosa nuova**, poi di’ dove va nella finestra che si apre
  su quelle unità. Una cosa che sta altrove entra nell’armadio rack al salvataggio; se intanto la
  sua unità è stata presa, torna dov’era.
- **Modifica l’armadio rack** cambia **Unità** e **Numerate da**. Gli apparati restano dove sono;
  cambiano solo i numeri delle loro unità. Meno unità sono rifiutate finché un apparato sta sopra
  la nuova cima («Switch è sopra U10: abbassalo prima.»).
- **Imposta come armadio rack:** un luogo disegnato sulla mappa come armadio per server o a muro
  mostra **Imposta come armadio rack** nella sua pagina, con le unità della sua forma. Ciò che
  contiene resta, **Non ancora posizionato**. **Annulla** lo disfa finché non vi si posiziona un
  apparato.
- **Indirizzi delle unità:** un armadio rack con un codice suo ha un indirizzo per ogni unità, il
  codice e poi l’unità: `RACK1-U12`. Scansionalo o cercalo per aprire l’apparato in quell’unità, o
  l’armadio a quell’unità se è libera; lo stesso codice in due luoghi chiede quale. Un vero
  codice, numero di serie o codice a barre con quel testo vince sempre. Gli indirizzi richiedono
  una connessione.
- **Offline**, la pagina di un armadio rack si legge dalla copia del telefono; spostare gli
  apparati aspetta una connessione.
- Le **app AI** possono fare lo stesso: `create_place` prende un modello di armadio con `units` e
  `numbering`; `update_place` prende `rack` (`units`, `numbering`, `width` 19 o 10, `mount` floor
  o wall) per impostare un luogo come armadio rack o modificarne uno; `update_thing` prende
  `rack_units` e `rack_at`; e `search_things` trova l’apparato a un indirizzo ([Client MCP](/it/users/mcp-clients/#gli-strumenti)).

## La sua icona

Ogni luogo può avere una sua icona, così Casa, Garage e un box si distinguono.

- **Sceglierla:** **Impostazioni del luogo → Generali → Icona**, per proprietari e amministratori.
  **Cambia icona** apre il selettore di icone dei tipi: prima case, edifici e altri luoghi, e la sua
  ricerca trova qualsiasi altra icona. Sceglierne una la salva.
- **Dove compare:** il menu, la Home, Altro, i luoghi nelle impostazioni (anche quelli eliminati),
  la ricerca, la pagina del luogo e il centro del suo grafo.
- **Nessuna scelta:** compare l’icona del tipo, come prima. **Usa l’icona del tipo** ci torna.
- Chi può aprire il luogo ne vede l’icona. La cronologia dice chi l’ha cambiata e quando.
  Un’esportazione del luogo la porta con sé, e importarla la riporta.

## Misure: ci sta qui?

Un posto può avere delle misure, e anche un oggetto ([Oggetti](/it/users/things/#dimensioni)), così Kept ti
dice se una cosa ci sta prima di spostarla.

- **L’interno di un posto:** nella sua pagina, **Dimensioni → Aggiungi le misure**: larghezza,
  profondità e altezza interne, nelle tue unità (**Impostazioni → Profilo → Aspetto → Unità**).
  Un armadio, un cassetto, un ripiano. Tutte e tre, o nessuna.
- **Un mobile** prende anche le misure **Esterno**, e ogni scomparto ne ricava l’interno: la
  larghezza divisa tra le colonne e l’altezza tra le file, meno i pannelli come li disegna la mappa
  (cornice e divisori di uno scaffale a cubi; pannelli da 18 mm, zoccolo e schienale di una libreria
  o di una cassettiera; i montanti e i ripiani di uno scaffale aperto, al massimo 40 cm sopra quello in alto). La pagina di uno scomparto dice **Dalle misure di** il suo mobile. Dai a
  uno scomparto il suo interno se il suo ripiano è altrove; il suo vale di più. Uno scaffale a cubi
  senza misure prende i cubi da 33 cm che la mappa disegna per lui.
- **Spostando un oggetto** con misure in un posto con un interno, una scatola compresa, la
  finestra di spostamento dice **Ci sta**, **Ci sta girato** (un quarto di giro sul pavimento:
  larghezza e profondità scambiate), oppure cosa è troppo grande e di quanto, nel verso più vicino:
  **Troppo largo di 4 cm e troppo alto di 2 cm**. Kept non lo mette mai di lato e non blocca mai lo
  spostamento: una scatola morbida si schiaccia, un coperchio si toglie. Se manca una misura, non
  dice niente.
- **Le stanze** qui non hanno misure: la misura di una stanza è il suo rettangolo sulla
  [mappa](/it/users/location-map/#la-vera-misura-di-una-stanza).
- **Armadi rack:** un apparato con misure viene confrontato con larghezza e profondità del rack
  (l’altezza sono le sue unità). L’apertura di un rack da 19 pollici è 450 mm, a meno che tu non
  gli dia un interno; la profondità conta quando la indichi. La pagina del rack, **Posizionalo** e
  la pagina dell’oggetto dicono **Troppo profondo di 5 cm**; la posizione viene salvata comunque,
  perché un apparato profondo può sporgere dietro.
- **App di IA:** `add_thing` e `update_thing` accettano `size` (le misure esterne) e `inside`,
  e `update_place` accetta `inside` e `outside`, ciascuno `[larghezza, profondità, altezza]` in
  millimetri, null per cancellarne uno; `get_thing` li restituisce ([Client MCP](/it/users/mcp-clients/#gli-strumenti)).

## La sua posizione

La posizione di un luogo permette a **Suggerisci dove sono** di **Acquisisci** di sceglierlo quando
sei lì ([Kept sul tuo telefono](/it/users/phone-app/#fotocamera-galleria-e-scansione)).

- **Impostarla:** **Impostazioni del luogo → Generali → Posizione**, per proprietari e
  amministratori. **Usa dove sono ora** legge una volta la posizione del telefono (prima il browser
  chiede) e riempie **Latitudine** e **Longitudine**; oppure scrivile in gradi, per esempio 30.0444 e
  31.2357. Poi **Salva**. **Rimuovi posizione** la cancella. Personale non ne ha: ti segue ovunque.
- **Su HTTP semplice** i browser rifiutano di dare la posizione: scrivila a mano.
- **Apri nelle mappe** apre OpenStreetMap alla posizione salvata, in una nuova scheda. Solo allora la
  posizione esce da Kept.
- **Quanto vicino:** Acquisisci suggerisce un luogo quando il telefono è entro 150 m dalla sua
  posizione, il più vicino se sono due. 150 m coprono una casa con il giardino più il solito errore
  di un telefono al chiuso, e distinguono comunque due strade.
- **Chi la vede:** proprietari e amministratori, in questa pagina; e i telefoni di chi aggiunge cose
  lì, per il suggerimento. I visualizzatori e i link condivisi non la ricevono mai. La
  cronologia dice che la posizione è cambiata, chi l’ha cambiata e quando, mai dove. Un’esportazione
  del luogo la contiene, e importarla la riporta.

## Nascondi Personale

Ognuno ha un luogo **Personale**. Se non ti serve, attiva **Nascondi Personale** in **Impostazioni → Profilo → I tuoi luoghi**, e disattivalo per mostrarlo di nuovo in qualsiasi momento. È una tua preferenza: nessun altro vede un cambiamento.

- **Sparisce da:** i luoghi nel menu, Home, elenchi, ricerca e i loro filtri. Un modulo che solo Personale tiene traccia (Veicoli, per esempio) esce dal menu con esso.
- **Invariato:** tutto ciò che contiene. Un link a Personale o a un oggetto al suo interno lo apre ancora. Nascondere è fare ordine, non protezione: non blocca nulla.
- **I promemoria ti raggiungono comunque**, come notifiche, nel digesto e nel feed del calendario. Disattivali in **Impostazioni → Profilo → Notifiche**, dove Personale è ancora elencato.
- **Acquisisci** inizia nel tuo altro luogo, o in Personale se non puoi aggiungere oggetti da nessun'altra parte.
- **Importa** offre gli altri luoghi che possiedi o amministri, o Personale se non ce ne sono. Un'importazione passata si apre ancora da Attività, dovunque sia finita.
- **Tieni disponibile offline** in **Impostazioni → Questo dispositivo** mantiene la riga di Personale finché la sua copia è sul dispositivo, così puoi disattivarla.
- **Esporta i miei dati** porta il primo altro luogo che possiedi, e Personale resta su **Esporta un luogo**. Se non possiedi altri luoghi, porta Personale.
- **La tua chiave AI personale** paga anche per un luogo che possiedi e usi da solo, quando l'account di quel luogo non ha una chiave propria. Non paga mai per un luogo condiviso.
- L'assistente esclude Personale, a meno che non lo apra da Personale. **Connessioni** (token personali e app connesse) mantengono i luoghi che hai dato loro, nascosti o meno.

Non puoi nasconderlo mentre è il tuo unico luogo. Se diventa il tuo unico luogo più tardi (te ne vai, vieni rimosso, l'altro luogo viene cancellato), ricompare da solo, e si nasconde di nuovo quando ne hai un altro.

## Correlati

- [Uso quotidiano](/it/users/everyday-use/) per il quadro d'insieme.
- [Tag](/it/users/tags/) per ciò che un oggetto è oltre a dove si trova.
- [Condividere un luogo](/it/users/everyday-use/#condividere-un-luogo) per far entrare le persone in uno.
