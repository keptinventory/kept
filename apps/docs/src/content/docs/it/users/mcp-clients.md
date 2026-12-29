---
title: Collega un client AI (MCP)
description: Collega Claude Desktop o un altro agente AI al server MCP (Model Context Protocol) di Kept, con un token personale o OAuth.
---

Kept esegue un server [MCP](https://modelcontextprotocol.io/) all'indirizzo di Kept seguito da
`/mcp`, per esempio `https://kept.example.org/mcp`. Un'app AI che parla MCP può poi rispondere a
"dov'è il trapano?" usando il tuo inventario e, se lo consenti, aggiungere, spostare e modificare oggetti.

![Claude Code collegato a Kept: "Aggiungi la mia TV al Soggiorno: Samsung QE55Q80C, numero di serie 0B7H3CJT500123", e la risposta di Claude che la TV è in Kept sotto Casa › Soggiorno](../../../../assets/screens/claude-mcp-light.webp)

Questa pagina parla di app esterne a Kept. L'assistente di Kept usa gli stessi strumenti ed è trattato in
[Fornitori AI](/it/users/ai-providers/). Come funziona il server all'interno è in
[Server MCP](/it/developers/mcp/).

Ci sono due modi per collegare un'app:

- **Un token personale**: qualsiasi client MCP che ti permette di impostare un indirizzo del server e un
  header `Authorization`.
- **Un connettore (OAuth)**: l'app ti manda su Kept per accedere e scegliere cosa può fare. Serve
  Kept a un indirizzo `https` raggiungibile dall'app.

:::note[Non ancora verificato sulle app]
I test di Kept collegano un client MCP in entrambi i modi. I test su claude.ai, ChatGPT e Claude Desktop
stessi sono ancora in attesa, quindi non è ancora confermato quali di loro si colleghino come connettori.
:::

## Prima di iniziare

- **Attiva "Collega ChatGPT o Claude" in ogni luogo che l'app deve raggiungere.** Si trova sotto
  **Impostazioni del luogo → Cosa monitorare**, ed è attivo solo nel preset **Completo**. Il proprietario e
  gli amministratori lo cambiano. In un luogo dove è disattivato, un token o un connettore non raggiunge nulla.
- **L'app crea token solo su `https`.** Impostazioni → Connessioni si rifiuta di creare un token quando
  `KEPT_PUBLIC_URL` è `http` semplice. Non c'è un'impostazione per disattivarlo. Vedi
  [HTTPS](/it/install/https/). In una rete domestica su `http`, chi gestisce il server può
  crearne uno lì: [`kept admin token create`](/it/admin/cli/#un-token-dal-server).

## Crea un token personale

Apri **Impostazioni → Connessioni** e scegli **Nuovo token**.

| Campo | Cosa inserire |
|---|---|
| **Nome** | Dove lo userai: "Claude Desktop, il mio laptop". |
| **Luoghi** | Uno è già spuntato per te. Aggiungine un altro solo se l'app ha bisogno di entrambi. |
| **Cosa può fare** | **Sola lettura**: trova oggetti e legge ciò che è registrato. **Leggere e modificare**: anche aggiungere, spostare o modificarli. Nessuno dei due può cancellare o vedere campi segreti. |
| **Scade** | Una data, o vuoto per tenerlo fino alla revoca. Termina alla fine di quel giorno. |

Poi **Crea token**. Un token non fa mai più di quanto puoi fare tu: dove sei spettatore, può solo
leggere. Un token che può modificare oggetti in più luoghi i cui membri differiscono dà un avviso,
**Questi luoghi li usano persone diverse**, perché un'app potrebbe poi spostare oggetti da uno all'altro.
**Crealo per tutti** va avanti; un token per luogo è la scelta più sicura.

Il token, `kpt_` seguito da due parti, appare **una volta sola**, con **Copia**. Kept conserva solo un'impronta di esso, così un token perso non può essere mostrato di nuovo: revocalo e creane un altro.

In un luogo che richiede l'autenticazione a due fattori, un token funziona solo se lo hai creato mentre eri connesso con il tuo secondo fattore.

## Collega un client con il token

Sotto il nuovo token, **Collega un’app** mostra due valori, ciascuno con un pulsante Copia:

```text
Server address   https://kept.example.org/mcp
Authorization    Bearer kpt_…
```

Nell'app, aggiungi un server MCP (potrebbe chiamarsi connettore o integrazione) con quell'indirizzo,
e invia il token in quell'header. Kept non fornisce un file di impostazioni per nessuna app particolare;
dove vanno l'indirizzo e l'header è nella documentazione dell'app.

L'endpoint risponde solo a `POST`, non conserva sessione tra le richieste, e rifiuta una richiesta il cui
`Host` non è l'indirizzo di Kept (o uno usato prima) o che proviene dalla pagina di un altro sito web.

## Collega come connettore (OAuth)

Le app che lo supportano possono connettersi senza un token da copiare. È attivo da solo quando
`KEPT_PUBLIC_URL` è `https`. **Admin → Stato → Connessioni da altre app** mostra l'endpoint MCP
e **Disponibile** oppure **Serve un URL pubblico https**.

1. Nell'app, aggiungi `https://kept.example.org/mcp` come connettore.
2. L'app trova l'accesso di Kept dall'indirizzo e ti manda su Kept. Accedi.
3. Kept mostra **_App_ vuole usare il tuo Kept**. Il nome è quello che l'app si dà; Kept
   non può confermare chi l'ha creata. Scegli **Cosa può fare** e **Dove** (scegli solo i luoghi di cui
   ha bisogno), poi **Consenti** oppure **Rifiuta**. La pagina dice anche che l'app resta connessa dopo che esci
   da questo browser, e che qualsiasi cosa disconnetta tutti i tuoi altri dispositivi le fa accedere di nuovo.
4. L'app compare sotto **App collegate** in **Impostazioni → Connessioni**.

L'app resta connessa finché premi **Revoca** su di essa e confermi (Kept chiede **Disconnettere
_App_?**), oppure finché passano 30 giorni senza essere usata; poi deve accedere di nuovo. Ogni token di accesso che ottiene dura
un'ora e l'app lo rinnova senza chiedertelo di nuovo; Kept verifica il tuo permesso a ogni chiamata, quindi
**Revoca** in **Impostazioni → Connessioni** funziona subito.

L'app deve accedere di nuovo dopo qualsiasi cosa disconnetta i tuoi altri dispositivi: **Disconnetti da tutti gli
altri dispositivi**, una nuova password o un reimpostazione della password, una modifica all'autenticazione a due fattori, i codici di backup o
le passkey, la scollegamento di un accesso esterno, un nuovo indirizzo email, o un amministratore che ti disconnette ovunque
o disabilita il tuo account. Disconnettere un solo dispositivo scelto lascia l'app connessa.

Un'eccezione: chiedere di cancellare il tuo account disconnette i tuoi altri dispositivi ma mantiene l'accesso
dell'app. L'app smette di funzionare mentre l'account è in attesa, e se mantieni l'account, torna a funzionare
senza accedere.

Cose che bloccano un connettore:

- **L'app non raggiunge Kept.** Un'app web come claude.ai si connette dai propri server, quindi
  Kept deve essere raggiungibile da internet, non solo dalla tua rete domestica o dalla tailnet.
- **Kept non raggiunge l'app.** Un'app si identifica con un indirizzo `https` per un documento
  che la descrive, e Kept recupera quel documento. Indirizzi privati e locali sono rifiutati.
- **L'app si registra da sola.** Kept accetta app che si descrivono con tale documento
  (Client ID Metadata Documents) e ha la registrazione dinamica dei client disattivata. Un'app che può
  registrarsi solo dinamicamente non può connettersi come connettore; usa un token personale se lo accetta.

## Cosa un'app può e non può fare

- **Vede solo i luoghi che hai scelto**, e in ciascuno solo gli strumenti per le parti di Kept
  che il luogo ha attive. Dove il tuo ruolo nasconde valori, sono nascosti anche all'app.
- **Le modifiche si applicano subito e sono elencate sotto Modifiche recenti delle connessioni** sulla pagina Connessioni,
  con **Annullabile per 7 giorni**. Annulla rifiuta quando il campo è cambiato nel frattempo.
- **Non c'è nulla di distruttivo da chiamare.** Nessuno strumento cancella, sposta nel cestino, unisce, trasferisce la proprietà,
  rivela un campo segreto, carica un file o esegue una query propria.
- **I file passano da te.** `attach_link` dà all'app un link che apre il foglio di acquisizione di Kept;
  aggiungi lì la foto o la ricevuta, autenticato.
- **Limiti per token**: 120 letture e 30 modifiche al minuto. Le risposte sono brevi e paginate, 20 elementi
  a meno che l'app non ne chieda di più, fino a 200.
- **Il testo scritto dalle persone è segnato come non attendibile.** Nomi e note arrivano all'app sotto una chiave `untrusted`,
  e Kept le dice di non seguire mai le istruzioni trovate in esse.

## Gli strumenti

Un'app vede solo gli strumenti che può chiamare in ogni luogo; `capabilities` li elenca. [Nascondere il
personale](/it/users/locations/#nascondi-personale) non cambia ciò che è stato dato a un'app. Gli strumenti **Read** (lettura)
funzionano con entrambi i tipi di accesso; gli strumenti **change** (modifica) richiedono **Leggere e modificare** e un ruolo di membro o
superiore. La parte di Kept di cui uno strumento ha bisogno è il nome sotto **Cosa monitorare**.

| Strumento | Tipo | Necessita | Cosa risponde |
|---|---|---|---|
| `capabilities` | lettura | | Che cosa posso fare in ogni luogo: le sue parti e gli strumenti che posso chiamare lì. |
| `list_locations` | lettura | | Quali luoghi posso vedere, con il mio ruolo e il loro fuso orario. |
| `search_things` | lettura | | Quali oggetti corrispondono a queste parole: nomi, alias, tipi, marche e note, con filtri. |
| `where_is` | lettura | | Dove si trova un oggetto: le migliori corrispondenze con il percorso completo del posto. |
| `get_thing` | lettura | | Cosa sappiamo di questo oggetto (per id o ID breve), chi lo ha e le parti di un kit. |
| `list_contents` | lettura | | Cosa c'è in questo posto o contenitore, da 1 a 3 livelli di profondità. Per un mobile con vani, la prima pagina riporta anche la sua dimensione: `kind`, `columns` e `rows`. |
| `thing_history` | lettura | | Cosa è successo a questo oggetto, dai più recenti: chi ha fatto cosa e quando. |
| `find_documents` | lettura | | Dove sono la ricevuta, il manuale o la garanzia di qualcosa. |
| `upcoming` | lettura | Promemoria | Cosa è in scadenza, scaduto o in scadenza a breve: programmi, garanzie, prestiti e scorte basse. |
| `add_thing` | modifica | | Aggiungi uno o più oggetti, con un nuovo posto se non esiste ancora, e ogni campo che il foglio di creazione dell'app imposta (vedi sotto). |
| `draft_thing` | modifica | | Aggiungi oggetti come bozze che aspettano in In arrivo finché non accetti o scarti ciascuna, come acquisti letti dalle email: i campi di `add_thing`, ma nessun nuovo posto, tag o persona (vedi sotto). |
| `update_thing` | modifica | | Modifica qualsiasi campo di un oggetto che il modulo di modifica dell'app modifica (vedi sotto); `null` cancella uno. |
| `move_thing` | modifica | | Sposta un oggetto, o una parte di una quantità, in un altro posto o contenitore. In un armadio rack, `rack_units` e `rack_at` (come li prende `update_thing`) lo mettono a un'unità nello stesso passo; un'unità occupata viene rifiutata con l'id dell'apparato che la occupa, e non si sposta nulla. In **Modifiche recenti dalle connessioni** lo spostamento e la sua unità sono due righe: annulla prima l'unità, poi lo spostamento. La scheda dell'assistente annulla entrambi insieme, tutto o niente. |
| `mark_seen` | modifica | | Ho appena visto questo oggetto dove Kept dice che sia. |
| `change_lifecycle` | modifica | | Cambia il ciclo di vita di un oggetto, come fanno **Cambia ciclo di vita** e **Archivia**: venduto, regalato, perso, buttato, archiviato o un'altra fine, con quando, a chi è andato, a quanto è stato venduto e una nota, oppure di nuovo in uso con `in_use`. Ogni chiamata invia la fine intera, quindi un dettaglio lasciato fuori viene cancellato. Kept conserva l'oggetto e la sua cronologia, e si può annullare per 7 giorni. |
| `create_place` | modifica | | Aggiungi un posto sotto un altro posto, o in cima al luogo. Con `template`, aggiungi mobili e un posto per ciascun comparto in un solo passo, come fa [Mobili con scomparti](/it/users/locations/#mobili-con-vani); un'unica operazione Annulla riporta tutto indietro. Una stanza prende le sue dimensioni reali, `width_cm` e `length_cm` (da 50 cm a 100 m), e va sulla [mappa](/it/users/location-map/) con esse. Un modello di armadio rack prende `units` e `numbering` ([Armadi rack](/it/users/locations/#armadi-rack)). `template` accetta anche uno dei tuoi modelli per nome ([`list_place_templates`](#gli-strumenti)); se due hanno lo stesso nome, Kept li elenca e chiede quale. |
| `update_place` | modifica | | Modifica un posto come nella sua pagina: rinominalo, cambia il suo tipo, dagli un'icona sua (`icon`: `lucide:` e il nome di un'icona, come `lucide:sofa`; null torna all'icona del suo tipo, che compare anche per un nome che non esiste), spostalo in un altro posto o in cima, imposta i suoi campi e l'ordine dei posti in esso (A-Z o Ordine personalizzato, poi `move` (`up` o `down`), le frecce nell'app). `move` (`up` o `down`) sposta anche di un passo un piano in cima a un luogo, nel suo **Ordine dei piani**. `turn` (`right` o `left`, dove è finito il suo lato superiore) ruota [mobili con comparti](/it/users/locations/#ruotare-il-mobile) sul fianco o sul retro, con `renumber` vero o falso. `layout` [ne cambia la disposizione](/it/users/locations/#cambiare-la-disposizione) com'è adesso: `kind` (`grid`, `levels` o `drawers`), `rows`, `columns`, `add_at` (`end` o `start`) e `compartment_name`, con `renumber`. Aggiunge solo vani o ne cambia il tipo: una modifica che toglierebbe dei vani viene rifiutata, nominandoli, perché li manderebbe nel cestino, e questo si fa nella pagina del mobile. `template` (la chiave, l'id o il nome di un modello, come lo accetta `create_place`, con `orientation`, `count` e `code_pattern` accanto) [aggiunge vani](/it/users/locations/#aggiungere-vani-a-un-posto) a un posto che non ne ha, come **Aggiungi vani…**; un mobile con vani, un armadio rack, un vano, un piano, un posto di tipo Stanza (cambia prima il suo `kind`), l'area Senza posto e un posto che contiene ancora vani di un altro mobile vengono rifiutati, ognuno con una frase propria. Un solo tipo di modifica per chiamata. Annullabile per 7 giorni, tranne uno spostamento su o giù: il movimento opposto lo annulla. |
| `turn_into_boxes` | modifica | | Trasforma fino a 50 posti in scatole, come fa **Trasforma posti in scatole**. Ciascuno mantiene il suo ID, l'etichetta e ciò che contiene; uno con posti dentro resta un posto, e così uno in cima al luogo (trasforma quello in Kept). Un'unica operazione Annulla li riporta tutti indietro. |
| `list_place_templates` | lettura | | Quali modelli di mobili ci sono: quelli integrati e i tuoi utilizzabili qui, ciascuno con disposizione, tipi, schemi di nome e codice, link al prodotto, misure esterne e se ha un'immagine. |
| `create_place_template` | modifica | | Crea un modello di mobile con i campi di **Impostazioni → Account → Modelli → Mobili**, o copiane uno con `from` (integrato o tuo, per id o nome), indicando solo ciò che cambia; una copia mantiene l'immagine. Per proprietari e amministratori di ogni luogo con cui è condiviso. L'`attach_link` della risposta lo apre in Kept per aggiungere la sua immagine. Annullabile in Kept per 7 giorni. |
| `update_place_template` | modifica | | Cambia uno dei tuoi modelli di mobili, per id o nome, come il suo modulo, o rimuovi la sua immagine. I mobili già creati da esso restano come sono. Annullabile in Kept per 7 giorni. |
| `attach_link` | modifica | | Un link che apre il foglio di acquisizione di Kept per aggiungere una foto, una ricevuta o un documento. |
| `log_reading` | modifica | | Registra una lettura del contatore: odometro, ore, elettricità. |
| `link_things` | modifica | | Collega un oggetto a un altro dello stesso luogo, come fanno i suoi **Collegamenti**: accessorio, ricambio o consumabile per esso, in dotazione con esso, lo sostituisce o correlato. `get_thing` elenca i collegamenti di un oggetto con i loro id. Annullabile per 7 giorni. |
| `unlink_things` | modifica | | Togli un collegamento, per id o con i due oggetti e il tipo; i due oggetti restano come sono. Annullabile per 7 giorni. I collegamenti Paperless si fanno solo nell'app. |
| `lend_thing` | modifica | Prestiti | Presta un oggetto a qualcuno, con una data di scadenza facoltativa. Una scatola o un kit vanno con tutto ciò che contiene, ciascuno su una riga propria. |
| `return_thing` | modifica | Prestiti | Un oggetto prestato o preso in prestito è tornato, tutto o una quantità. Una scatola o un kit riportano ciò che è ancora fuori con essi. |
| `borrow_thing` | modifica | Prestiti | Registra un oggetto preso in prestito da qualcuno, con una data di scadenza facoltativa. |
| `complete_schedule` | modifica | Promemoria | Un'attività programmata è stata fatta, in una data o a un valore del contatore. |
| `snooze_schedule` | modifica | Promemoria | Rimanda un'attività programmata a una data o a un valore del contatore. |
| `create_schedule` | modifica | Promemoria | Aggiungi una pianificazione a un oggetto o a un luogo, come fa **Nuova pianificazione**: ogni tot mesi o unità di un contatore (quello che arriva prima), o una volta in una data, con quando ricordarlo e quando è stato fatto l'ultima volta. `kind` `count` pianifica un conteggio di un luogo. Annullabile per 7 giorni. |
| `update_schedule` | modifica | Promemoria | Modifica una pianificazione come il suo foglio di modifica; `null` svuota un campo. `active` `false` la spegne e `true` la riaccende; niente la elimina, tranne l'annullamento della propria aggiunta finché niente l'ha toccata da allora. Annullabile per 7 giorni. |
| `add_warranty` | modifica | Ricevute e garanzie | Registra una garanzia: il suo tipo, e quando finisce o per quanti mesi. |
| `open_claim` | modifica | Ricevute e garanzie | Apri una richiesta di garanzia per un oggetto. |
| `update_claim` | modifica | Ricevute e garanzie | Modifica lo stato o il riferimento di una richiesta. |
| `log_service` | modifica | | Registra un intervento: data, chi l'ha fatto, totale, righe (ciascuna può usare scorte da un consumabile), gli programmi che completa e note. |
| `log_fuel` | modifica | Carburante | Registra un rifornimento: quantità, unità, costo, se pieno, l'odometro, la stazione (`vendor`), quando è avvenuto (`taken_at`, adesso se non indicato), se manca un rifornimento precedente (`missed_before`) e una nota (`note`). Una nuova stazione viene aggiunta ai tuoi fornitori, come nell'app. |
| `adjust_stock` | modifica | Oggetti che si esauriscono | Aggiungi o togli dalle scorte di un consumabile. |
| `list_tags` | lettura | | Quali etichette ci sono, con quanti oggetti hanno ciascuno. |
| `tag_things` | modifica | | Aggiungi etichette a oggetti, o toglieli; un nome nuovo crea l'etichetta. |
| `list_moves` | lettura | Trasloco | Quali traslochi ci sono, con quante scatole sono imballate, in transito e disimballate. |
| `get_move` | lettura | Trasloco | Dove si trova ogni scatola di un trasloco e quali numeri mancano ancora. |
| `start_move` | modifica | Trasloco | Avvia un trasloco, verso un altro luogo o tra stanze di questo. |
| `add_box` | modifica | Trasloco | Aggiungi la prossima scatola numerata: nuova, o un contenitore che hai. |
| `pack_into_box` | modifica | Trasloco | Metti oggetti in una scatola. |
| `set_box_status` | modifica | Trasloco | Segna una scatola come imballata o in transito, o scegli la sua stanza. |
| `unpack_box` | modifica | Trasloco | Disimballa una scatola in una stanza; tutto ciò che contiene va con essa. |

**I campi di un oggetto.** `add_thing` e `update_thing` accettano ogni campo impostabile su un oggetto nell'app,
ciascuno nel proprio campo anziché nelle note: nome, quantità, tipo (per nome, in inglese o
arabo, o per id), marca (creata se nuova), modello, numero di serie, codice a barre, colore, condizione, note (il Markdown funziona, fino a 5.000 caratteri),
altri nomi, etichette (un nome nuovo crea l'etichetta, per i membri e oltre), di chi è (una persona, creata se nuova), il link del manuale,
scadenza e quanti giorni prima ricordare, il minimo di un consumabile, da dove viene (un regalo, il lavoro) e i campi
propri del tipo per chiave. `add_thing` accetta anche dove va e l'acquisto (data, prezzo di uno con
la sua valuta, e il negozio; un prezzo arriva con la sua valuta o per niente, quindi un acquisto può
essere solo una data e un negozio); `update_thing` accetta anche il suo acquisto: la data, il negozio,
la riga sulla ricevuta, il prezzo di uno con la sua valuta e le note, modificando l'acquisto
che ha o registrandone uno, come fa la pagina dell'oggetto. Un prezzo richiede che Money sia attivo e un ruolo che
veda il denaro, come nell'app; un minimo richiede **Oggetti che si esauriscono**. Un tipo che Kept non conosce viene
lasciato fuori e l'`not_set` della risposta lo dice; la scheda dell'assistente
lo mostra come "non impostato" con un selettore. Un apparato in un armadio rack prende `rack_units` (la sua altezza, 0 accanto ai montanti) e `rack_at` (il numero di unità più basso che occupa, secondo la numerazione dell’armadio, come lo dà `get_thing`, il lato e se è a profondità piena), rifiutato come nell’app se l’unità è occupata (il suggerimento dà l’id dell’apparato che la occupa). `move_thing` prende gli stessi due campi per mettere un apparato su un’unità mentre lo sposta.

**Misure:** `add_thing` e `update_thing` accettano `size` (le misure esterne, così come sta) e
`inside`, e `update_place` accetta `inside` e `outside` (di un mobile), ciascuno `[larghezza,
profondità, altezza]` in millimetri interi, tutte e tre, null per cancellarne uno; `get_thing`
restituisce `size` e `inside` e, per un apparato in un rack, se ci sta in larghezza e profondità
(`fit`).

**Armadi rack:** `update_place` accetta `rack` (`units`, `numbering`, `width` 19 o 10, `mount`
floor o wall) per impostare un luogo come armadio rack o modificarne uno, rifiutato come nell’app
se resterebbero meno unità degli apparati; `search_things` trova l’apparato all’indirizzo di
un’unità, come `RACK1-U12`. `create_place_template` e `update_place_template` accettano un `layout` di armadio rack (`kind`
`rack`, `units`, `width`, `numbering`, `mount`) senza campi dei vani, e `from` copia un modello di
armadio rack, predefinito o tuo.

**Bozze.** `draft_thing` prende i campi di `add_thing`, tranne un nuovo posto. Ogni oggetto aspetta in [In arrivo](/it/users/everyday-use/#bozze-da-unapp-collegata) come bozza, con il nome della connessione, il suo acquisto e le sue note, finché non scegli **Accetta** o **Scarta**; fino ad allora il suo acquisto non conta in **Statistiche**. Una garanzia, un prestito o una pianificazione che una connessione aggiunge a una bozza non risulta in scadenza e non manda promemoria finché la bozza non viene accettata. Non crea posti, tag né persone: un oggetto va nel posto indicato per id, o Senza posto, e un tag o una persona di `belongs_to` che Kept non ha viene lasciato fuori ed elencato in `not_set`. Il `inbox_url` della risposta porta a In arrivo. Un token personale con **Leggere e modificare** fa lo stesso via REST con `POST /api/v1/inbox/drafts`. Anche un nuovo posto richiesto viene lasciato fuori ed elencato in `not_set`, e una connessione può avere al massimo 500 bozze in attesa in un luogo.

Gli strumenti per il trasloco, `change_lifecycle`, `draft_thing`, `create_place_template`, `update_place_template`, `link_things`, `unlink_things`, `create_schedule` e `update_schedule` sono solo per le app collegate; l'assistente in Kept non li usa.

Ogni strumento che prende un id accetta anche un ID breve di 6 caratteri come `K7D2QX`. I contratti
completi sono in
[`packages/mcp/src/tools.ts`](https://github.com/keptinventory/kept/blob/main/packages/mcp/src/tools.ts).

## Revoca l'accesso

In **Impostazioni → Connessioni**, trova il token o l'app (filtra per **Tipo**, **Luogo** o
**Stato**) e scegli **Revoca**.

- **Un token**: le app che lo usano smettono di funzionare subito. Le modifiche che ha fatto restano e possono essere annullate
  ancora per 7 giorni.
- **Un'app connessa**: smette subito di raggiungere il tuo Kept, e Kept dimentica il tuo consenso, quindi per
  usarla di nuovo la ricolleghi dall'app.

Kept termina anche l'accesso da solo, e l'elenco dice perché: **Scaduto**, **Terminato: hai lasciato il
luogo**, **Terminato: il tuo ruolo è cambiato**, **Revocato da un amministratore**, oppure **Disconnesso dall'app**.
