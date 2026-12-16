---
title: Webhook delle etichette
description: "Invia un'etichetta a un servizio di stampa tuo invece di stampare nel browser: come configurarlo, cosa invia Kept, come è firmato e la stampa tramite l'API."
---

Un **webhook delle etichette** fa sì che **Stampa** su un'etichetta invii quell'etichetta a un indirizzo che gestisci tu, come un ponte di stampa, un piccolo servizio davanti a una stampante o un'automazione in n8n. Kept non comunica con la stampante e non disegna l'etichetta: invia i dati dell'etichetta, e il tuo ricevitore decide layout e stampante.

Un luogo ne ha al massimo uno. Una volta impostato, **Stampa** su un'etichetta non apre più la finestra di stampa del browser: chiede il numero di copie e invia l'etichetta al webhook. **Stampa invece nel browser**, nella stessa finestra, offre ancora il modo di prima. Senza webhook delle etichette, non cambia nulla.

Facoltativo: solo se vuoi che le etichette siano stampate da qualcosa di diverso dal browser.

## Configurarlo

Un proprietario o amministratore del luogo: **Impostazioni del luogo → Webhook delle etichette**, poi **Configura un webhook**.

| Campo | Che cos'è |
|---|---|
| **Indirizzo del webhook** | Obbligatorio. Dove Kept invia l'etichetta, come `https://labels.example.com/print`. `http` o `https`, fino a 500 caratteri, senza `#frammento`. |
| **Nome dell'intestazione** | Facoltativo. L'intestazione in cui viaggia il segreto, come `Authorization`. Lettere, cifre e trattini, a partire da una lettera. Non un nome che HTTP o Kept usa per sé, come `Host`, `Cookie`, `Content-*`, `Proxy-*` o `Kept-*`. |
| **Segreto** | Facoltativo. Viene inviato nell'intestazione qui sopra e usato per firmare ogni richiesta. Caratteri stampabili, al massimo 512; spazi solo all'interno, nessuno all'inizio o alla fine. Per un'intestazione `Authorization` inserisci il valore completo, ad esempio `Bearer abc123`. |
| **Parametri** | Facoltativi. Fino a 20 coppie di nome e valore, inviate a ogni richiesta come `params`: il nome di una stampante, un formato di etichetta, qualsiasi cosa serva al tuo ricevitore. I nomi sono lettere, cifre e `_ . -`; un valore arriva a 200 caratteri. |

**Prova il webhook** invia un'etichetta di esempio all'indirizzo salvato e mostra lo stato con cui ha risposto il ricevitore. L'esempio è una vera richiesta `label.print` con dati inventati (un «Cordless drill» in «Home»). È contrassegnato come prova: `"test": true` nel corpo e un'intestazione `Kept-Test: true`, mentre una stampa reale ha `"test": false` e nessuna intestazione del genere. Un ricevitore che non guarda il contrassegno non può distinguerla da una stampa, quindi **potrebbe stampare davvero un'etichetta**. Al massimo sei prove al minuto.

## Firma e autenticazione sono facoltative

Solo l'indirizzo è obbligatorio. Ciò che Kept invia dipende da ciò che hai compilato:

| Nome dell'intestazione | Segreto | Kept invia |
|---|---|---|
| impostato | impostato | Il segreto in quell'intestazione e `Kept-Signature` |
| vuoto | impostato | Solo `Kept-Signature` |
| impostato | vuoto | Nient'altro: un'intestazione senza segreto non viene mai inviata |
| vuoto | vuoto | Nient'altro |

Senza segreto, la richiesta parte **senza firma e senza alcuna autenticazione**, e la pagina delle impostazioni lo segnala. Chiunque conosca l'indirizzo potrebbe allora inviargli dati; usa quindi un segreto, a meno che il ricevitore sia su una rete che raggiungi solo tu.

Se l'indirizzo inizia con `http://`, il segreto viaggia in chiaro e la pagina delle impostazioni ti avvisa. Usa un indirizzo `https://` quando il ricevitore lo offre.

`Kept-Signature` si controlla come quella di [ogni webhook](/it/users/webhooks/#verifica-della-firma): `t=<secondi Unix>,v1=<HMAC-SHA256 di "<t>.<body>">`. Ogni richiesta porta inoltre `Content-Type: application/json`, `Kept-Event: label.print` e un id `Kept-Delivery` uguale per una richiesta inviata con la stessa `Idempotency-Key` e nuovo per ogni altro invio, così un ricevitore che ha già accettato una consegna può scartarne la ripetizione.

Il segreto è conservato sigillato, non viene mai più mostrato e non è mai scritto in un log né nella cronologia delle attività. Lascia vuoto il campo per mantenere il segreto salvato, oppure **Rimuovi il segreto** per cancellarlo.

**Cambiare l'indirizzo o il nome dell'intestazione elimina il segreto salvato**, a meno che tu ne inserisca uno nuovo insieme alla modifica. Un segreto non viene mai inviato a un ricevitore diverso da quello per cui l'hai dato.

## Cosa invia Kept

Un POST per stampa, in JSON. Un oggetto e un contenitore hanno la stessa forma, il contenitore con `details.contents`; un posto ha i suoi `details`.

| Campo | Significato |
|---|---|
| `event` | Sempre `label.print` |
| `kind` | `thing`, `container` o `place` |
| `id` | L'id dell'oggetto o del posto |
| `short_code` | Il suo [ID breve](/it/users/short-ids/), come `K7D2QX` |
| `label_url` | Ciò che apre il codice QR dell'etichetta: `<il tuo indirizzo Kept>/l/<short_code>` |
| `url` | La pagina dell'oggetto o del posto in Kept |
| `own_codes` | I tuoi codici su di esso, in ordine alfabetico; vuoto se non ce ne sono |
| `name` | Il suo nome |
| `path` | Dove si trova: prima il nome del luogo, poi i posti e i contenitori sopra di esso. Inviato sempre, qualunque cosa dica **Stampa il posto**; il tuo modello decide se stamparlo |
| `location` | `id` e `name` del luogo |
| `copies` | Quante stamparne, da 1 a 99 |
| `params` | I parametri che hai impostato, così come sono; `{}` se non ce ne sono |
| `sent_at` | Quando Kept l'ha inviato, ISO 8601 in UTC |
| `test` | `true` nell'esempio inviato da **Prova il webhook**, `false` in ogni stampa reale |
| `quantity` | Solo oggetti e contenitori |
| `details` | Vedi sotto |

`details` di un **oggetto** o **contenitore**: `type`, `brand`, `model`, `serial` e `condition` (testo o `null`), `lifecycle` (come `in_use`), `container` (`true` per un contenitore), `tags` (nomi) e `purchase`, che è `null` o contiene solo `purchased_on` (una data o `null`). Un **contenitore** ha inoltre `contents`, il numero di oggetti direttamente al suo interno. `details` di un **posto**: `place_kind`, `children` (i suoi sotto-posti diretti) e `things` (oggetti che stanno direttamente lì).

**Cosa non viene mai inviato:** note, prezzi, ricevute e file, foto, né nulla di un oggetto che non sia elencato qui. Kept sceglie i campi da un elenco fisso; non inoltra il record.

Un oggetto:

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

Un contenitore (una scatola, una cassettiera) ha `"kind": "container"`, `"container": true` e un campo in più in `details`:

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

Un posto:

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

## Stampare

**Stampa** su un'etichetta (l'etichetta di un oggetto o contenitore, quella di un posto, una scatola del trasloco) apre **Stampa etichetta**. Scegli il numero di copie, da 1 a 99, e **Stampa**. Kept invia l'etichetta e la finestra si chiude con un messaggio; se qualcosa va storto, resta aperta, dice cosa e offre **Riprova**. Può usarlo chiunque possa stampare etichette nel luogo. Il modulo delle etichette deve essere attivo.

- **Il tuo ricevitore risponde 2xx.** L'etichetta conta come stampata, come con **Stampate bene?** per un foglio: la prima volta viene conservata.
- **Qualsiasi altra cosa.** Un rifiuto, un reindirizzamento (Kept non segue i reindirizzamenti), nessuna risposta entro 10 secondi o un indirizzo irraggiungibile appare come «La stampante non ha accettato l'etichetta», con lo stato con cui ha risposto il tuo ricevitore, se c'è stato. Kept non mostra mai ciò che il ricevitore ha scritto. L'etichetta resta non stampata.
- **Nessun nuovo tentativo.** Kept invia una volta per clic. Una stampa fallita non viene messa in coda; premi **Riprova**.
- **Limiti.** Al massimo 30 stampe al minuto per luogo.
- **Un'etichetta senza ID breve** (ancora in creazione) non si può inviare. Riprova tra un attimo.

Ogni stampa, e anche impostare, modificare e rimuovere il webhook, compare nella cronologia delle attività: cosa è stato stampato, quante copie e se è andata, mai l'indirizzo, un parametro o il segreto.

## Stampare tramite l'API

Un token personale con accesso in scrittura può stampare senza l'app. Creane uno in **Impostazioni → Connessioni**; la chiamata richiede l'id del luogo:

```
POST /api/v1/locations/<location id>/label-webhook/print
Authorization: Bearer kpt_…
Idempotency-Key: print-drill-1
Content-Type: application/json

{ "target": { "kind": "thing", "id": "<thing id>" }, "copies": 2 }
```

`kind` è `thing` (un contenitore è un oggetto) o `place`; `copies` è facoltativo, da 1 a 99, e vale 1 per impostazione predefinita. La risposta è `{"ok": true, "status": 200}`, dove `status` è ciò che ha risposto il tuo ricevitore. Se l'etichetta è partita ma Kept non è riuscito a scrivere la sua riga di cronologia, la risposta contiene anche `"auditRecorded": false`; l'etichetta è stata inviata, e una ripetizione con la stessa chiave invia di nuovo, con lo stesso `Kept-Delivery`.

Invia una `Idempotency-Key`: una ripetizione della stessa richiesta con la stessa chiave, una volta data risposta alla prima, riceve la risposta della prima, con `Idempotent-Replayed: true`, e non invia una seconda etichetta né scrive una seconda riga di cronologia ([idempotenza](/developers/api/#idempotency)). Una ripetizione che arriva mentre la prima aspetta ancora il tuo ricevitore può inviare una seconda etichetta; entrambi gli invii portano lo stesso `Kept-Delivery`, quindi un ricevitore che scarta una consegna già accettata stampa una volta sola. Senza chiave, ogni chiamata stampa, ciascuna con il proprio `Kept-Delivery`.

| Risposta | Significato |
|---|---|
| `403` | L'utente del token non può stampare etichette in questo luogo (senza `labels.use`) |
| `404` | Il luogo non ha un webhook delle etichette, oppure l'oggetto o il posto non è uno che puoi vedere |
| `409 conflict` | Il webhook salvato non è utilizzabile: non corrisponde più alla sua copia sigillata, oppure questo server non riesce ad aprirlo. Un proprietario o un amministratore lo salva di nuovo nell'app, oppure lo rimuove |
| `409 label_code_pending` | L'etichetta non ha ancora un ID breve |
| `429` | Più di 30 stampe al minuto in questo luogo |
| `502 webhook_failed` | Il ricevitore non l'ha accettato. `reason` è `timeout`, `network`, `private_address`, `redirect_refused` o `http_<status>` |

Un token non può leggere né modificare le impostazioni del webhook: lo fa, nell'app, un proprietario o amministratore.

## Indirizzi sulla tua rete

Kept rifiuta di inviare a indirizzi privati (come `192.168.x.x`). Per un ricevitore sulla tua rete, un amministratore dell'istanza li consente in **Amministrazione → Registrazione** (**Consenti gli indirizzi privati**). Lo stesso interruttore permette a un provider di IA, a un'importazione da Homebox, a un accesso OIDC e a ogni altro webhook di raggiungere quella rete, quindi attivalo sapendo chi può aggiungerli. Vedi il [modello di sicurezza](/it/admin/security-model/#richieste-in-uscita-ssrf).

## Se qualcosa non va

- **«Le impostazioni salvate vanno salvate di nuovo».** Il webhook salvato non si può leggere: la sua riga è stata modificata fuori da Kept, oppure questo server non riesce ad aprirlo, cosa che accade dopo un ripristino del database senza la chiave segreta (`KEPT_SECRET_KEY`) e quando quella chiave è andata persa o è cambiata. L'invio si ferma e **Stampa** torna a quella del browser, finché un proprietario o un amministratore non apre **Impostazioni del luogo → Webhook delle etichette** e sceglie **Salva di nuovo il webhook** oppure **Rimuovi webhook**. Il segreto salvato e i parametri non vengono conservati: inseriscili di nuovo.
- **Kept rifiuta l'indirizzo perché privato.** Vedi sopra.
- **La prova funziona, una stampa no.** Una stampa invia i dati di un oggetto reale: cerca nei log del ricevitore l'id in `Kept-Delivery`.
