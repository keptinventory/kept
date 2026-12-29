---
title: Foto, ricevute, manuali e garanzie
description: Foto dell'oggetto e a tutto schermo, file in Documenti, modalità di acquisizione che compilano una ricevuta o un'etichetta, Email in arrivo e come le richieste mostrano quanto ha fatto risparmiare una garanzia.
---

Le foto vanno sull'oggetto; tutto il resto va in **Documenti**, conservato come file originale:
**Aggiungi un file**, poi indica di che si tratta (Ricevuta, Fattura, Manuale, Garanzia, Registrazione,
Prova, Documento). Un file che Kept non può ancora visualizzare viene comunque conservato e
contrassegnato **Anteprima non disponibile**.

Una ricevuta può anche andare sull'**Acquisto** dell'oggetto: lì appartiene all'acquisto e ogni oggetto
comprato con la stessa ricevuta la mostra ([Cose](/it/users/things/)). In Documenti è propria dell'oggetto.

**Dai un nome a un file** con la matita accanto: "Assicurazione 2026", "Tessera di registrazione". Un
documento o una ricevuta mantiene il proprio nome file quando lo aggiungi ("Assicurazione 2026.pdf"
è "Assicurazione 2026"); una foto no. L'elenco mostra il nome, con il tipo sotto, e la libreria
Documenti lo trova per nome; lascia il nome vuoto per mostrare di nuovo il tipo. I membri danno il
nome ai file che hanno aggiunto, i proprietari e gli amministratori a qualsiasi file. I documenti
di un'auto, il contratto d'affitto di una casa e i manuali di una stanza sono nominati allo stesso
modo.

- **Sul telefono o sul tablet:** **Scatta una foto**, sotto la foto nella pagina di un oggetto,
  apre la fotocamera. **Aggiungi una foto** sceglie tra quelle già sul dispositivo.
- **Rilascia per aggiungere:** trascina foto e file dal computer sulla pagina di un oggetto. Mentre
  trascini, la pagina dice dove vanno: le foto tra le sue foto, come **Aggiungi una foto**, e ogni
  altro file in Documenti come Documento con il suo nome, come **Aggiungi un file**. Valgono gli
  stessi limiti e messaggi. Possono farlo proprietari, amministratori e membri; la pagina di chi
  visualizza non accetta nulla, e **Aggiungi una foto** e **Aggiungi un file** restano per la
  tastiera.
- **Una foto a tutto schermo:** tocca la foto in alto nella pagina di un oggetto, o quella di una
  bozza in In arrivo. Si apre adattata allo schermo, tutta la foto, per quanto alta o larga. Scorri,
  usa i tasti freccia oppure **Foto precedente** e **Foto successiva** per passare tra le foto.
  **+** (Ingrandisci) oppure un doppio clic mostra la foto nella dimensione originale, per
  spostarsi; **−** (Riduci) la riadatta allo schermo. Su un telefono un pizzico usa lo zoom del
  browser. **×** (Chiudi), Escape o Indietro la chiudono e la pagina resta sulla foto lasciata. Una
  foto già sulla pagina si apre anche offline.
- **La copertina e l'ordine:** **Modifica le foto**, sotto la foto, elenca le foto dell'oggetto in
  ordine. La prima è la **Copertina**, mostrata negli elenchi e in cima alla pagina. **Rendi
  copertina** mette una foto per prima; trascina una foto su un'altra, o usa le frecce accanto a
  ogni foto (**Sposta la foto 1 prima**, **Sposta la foto 1 dopo** e così via), per cambiare l'ordine. Il cestino rimuove una foto, dopo che Kept chiede
  conferma; il file resta finché non viene eliminato. Chi può modificare l'oggetto ne sceglie
  l'ordine; i membri rimuovono le foto che hanno aggiunto, proprietari e amministratori qualsiasi.
  Consiglio: fotografa prima la targhetta dati, perché l'acquisizione la legga, poi rendi copertina
  una foto dell'oggetto intero. I token personali non cambiano le foto; lo fa l'app.
- **La copertina di un posto:** anche stanze, angoli, mobili e scomparti prendono foto, e la prima
  è la copertina del posto, sulla sua pagina, sul suo riquadro, nella ricerca e sulla mappa. Nella
  pagina del posto, **Aggiungi una foto di copertina** (o **Cambia la copertina**) offre **Scatta
  una foto**, **Scegli una foto** o una delle foto del posto; **Modifica le foto** funziona come
  per un oggetto. L'`attach_link` di un'app di AI per la foto di un posto apre quel pannello;
  nessuno strumento carica un file.
- **Modalità di acquisizione** (Cosa, Ricevuta, Etichetta, Lettura): con l'AI collegata, una
  ricevuta compila l'acquisto, un'etichetta compila marca, modello e seriale, e i valori suggeriti
  aspettano nell'**In arrivo** da accettare. Prezzi, date e seriali non vengono mai accettati al
  posto tuo. Una ricevuta nell'**In arrivo** può invece essere scartata: le sue foto e ciò che ne è
  stato letto vengono eliminati, e non si può annullare. Un acquisto già confermato resta com'è, con
  le sue foto.
- **Email in arrivo** (Impostazioni del luogo → Email in arrivo, proprietari e
  amministratori): Kept controlla una cartella di una casella di posta che hai già, via IMAP, ogni
  10 minuti. Le foto e i PDF di ogni messaggio, oppure il suo testo se non ne ha, diventano una
  ricevuta bozza nell'**In arrivo**. Viene letta solo la posta arrivata dopo la connessione e nulla
  nella casella viene modificato: nessun messaggio viene segnato come letto, spostato o cancellato.
  Filtra le ricevute in una cartella come `Kept`; **Solo da questi mittenti** tiene fuori il rumore,
  ma un indirizzo mittente può essere falsificato, quindi non è un controllo di sicurezza. Una
  password errata, oppure il fatto che la persona che l'ha collegata non amministri più il luogo,
  lo disattiva finché non viene salvato di nuovo.
- **Garanzie** (Famiglia e Completo) mostrano una barra di copertura dall'acquisto alla data di
  fine. Una **richiesta** registra una riparazione o una sostituzione, e una richiesta che non è
  costata nulla mostra "La garanzia ti ha fatto risparmiare". Un [token personale](/it/users/mcp-clients/#crea-un-token-personale)
  legge le garanzie di un oggetto (`GET /api/v1/things/{id}/warranties`), comprese quelle a vita e quelle scadute, con i
  dati di ogni documento ma mai un link al suo file. Uno che può modificare gli oggetti aggiunge una
  garanzia (`POST` allo stesso indirizzo) e può annullarla per 7 giorni finché nessuno l'ha modificata
  o le ha aggiunto una richiesta o un documento. Modifica, eliminazione e richieste restano nell'app.
- **Documenti** nel menu sono i documenti propri del luogo (il contratto d'affitto,
  l'assicurazione della casa) e **In scadenza** elenca oggetti, documenti e garanzie per data. Il
  testo dei PDF è ricercabile.

## Correlati

- [Foto delle stanze](/it/users/room-photos/) per fotografare una stanza intera così da trovare gli oggetti
  a vista.
- [Report, assicurazione e richieste](/it/users/everyday-use/#report-linventario-lassicurazione-e-i-sinistri)
  per il lato assicurativo di una richiesta.
- [Uso quotidiano](/it/users/everyday-use/) per la panoramica più ampia.
