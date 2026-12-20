---
title: Webhook etykiet
description: "Wysyłaj etykietę do własnej usługi drukowania zamiast drukować w przeglądarce: konfiguracja, co wysyła Kept, jak to jest podpisane i drukowanie przez API."
---

**Webhook etykiet** sprawia, że **Drukuj** na etykiecie wysyła ją pod adres, który samodzielnie prowadzisz,
np. do mostka drukowania, małej usługi przed drukarką albo automatyzacji w n8n. Kept nie rozmawia
sam z drukarką i nie rysuje etykiety: wysyła dane etykiety, a Twój odbiornik decyduje o układzie i
o drukarce.

Lokalizacja może mieć najwyżej jeden. Gdy go ma, **Drukuj** na etykiecie nie otwiera już okna
drukowania przeglądarki: pyta o liczbę kopii i wysyła etykietę do webhooka. **Drukuj w
przeglądarce** w tym samym oknie nadal pozwala drukować po staremu. Bez webhooka etykiet nic się
nie zmienia.

Opcjonalne: tylko jeśli chcesz, żeby etykiety drukowało coś innego niż przeglądarka.

## Konfiguracja

Właściciel albo administrator lokalizacji: **Ustawienia lokalizacji → Webhook etykiet**, a potem
**Skonfiguruj webhook**.

| Pole | Co to jest |
|---|---|
| **Adres webhooka** | Wymagane. Dokąd Kept wysyła etykietę, np. `https://labels.example.com/print`. `http` albo `https`, do 500 znaków, bez `#fragment`. |
| **Nazwa nagłówka** | Opcjonalne. Nagłówek, w którym jedzie sekret, np. `Authorization`. Litery, cyfry i łączniki, na początku litera. Nie może to być nazwa, której używa samo HTTP albo Kept, np. `Host`, `Cookie`, `Content-*`, `Proxy-*` albo `Kept-*`. |
| **Sekret** | Opcjonalne. Wysyłany w nagłówku powyżej i używany do podpisania każdego żądania. Znaki drukowalne, najwyżej 512; spacje tylko w środku, żadnej na początku ani na końcu. Dla nagłówka `Authorization` wpisz całą wartość, np. `Bearer abc123`. |
| **Parametry** | Opcjonalne. Do 20 par nazwa–wartość, wysyłanych w każdym żądaniu jako `params`: nazwa drukarki, rozmiar etykiety, cokolwiek potrzebuje Twój odbiornik. Nazwy to litery, cyfry i `_ . -`; wartość ma do 200 znaków. |

**Testuj webhook** wysyła przykładową etykietę na zapisany adres i pokazuje status, którym
odpowiedział odbiornik. Próbka to prawdziwe żądanie `label.print` z wymyślonymi danymi („Cordless
drill” w „Home”). Jest oznaczona jako test: `"test": true` w treści i nagłówek `Kept-Test: true`,
podczas gdy prawdziwy wydruk ma `"test": false` i nie ma takiego nagłówka. Odbiornik, który nie
sprawdza tego oznaczenia, nie odróżni jej od wydruku, więc **może naprawdę wydrukować etykietę**.
Najwyżej sześć testów na minutę.

## Podpis i uwierzytelnianie są opcjonalne

Wymagany jest tylko adres. To, co wysyła Kept, zależy od tego, co wypełnisz:

| Nazwa nagłówka | Sekret | Kept wysyła |
|---|---|---|
| ustawiona | ustawiony | Sekret w tym nagłówku oraz `Kept-Signature` |
| pusta | ustawiony | Tylko `Kept-Signature` |
| ustawiona | pusty | Nic dodatkowego: nagłówek bez sekretu nigdy nie jest wysyłany |
| pusta | pusty | Nic dodatkowego |

Bez sekretu żądanie wychodzi **bez podpisu i bez żadnego uwierzytelniania**, o czym mówi strona
ustawień. Każdy, kto pozna adres, może wtedy wysyłać na niego żądania, więc używaj sekretu, chyba że
odbiornik jest w sieci, do której dostęp masz tylko Ty.

Jeśli adres zaczyna się od `http://`, sekret jedzie otwartym tekstem, a strona ustawień Cię o tym
ostrzega. Użyj adresu `https://`, jeśli odbiornik go obsługuje.

`Kept-Signature` sprawdza się tak samo jak
[w każdym webhooku](/pl/users/webhooks/#sprawdzanie-podpisu):
`t=<unix seconds>,v1=<HMAC-SHA256 of "<t>.<body>">`. Każde żądanie ma też `Content-Type:
application/json`, `Kept-Event: label.print` i identyfikator `Kept-Delivery`, który jest taki sam
dla żądania wysłanego z tym samym `Idempotency-Key` i nowy przy każdym innym wysłaniu, więc
odbiornik, który już przyjął dostawę, może odrzucić jej powtórzenie.

Sekret jest przechowywany w zapieczętowanej postaci, nigdy więcej nie jest pokazywany i nigdy nie
trafia do logu ani do historii aktywności. Zostaw pole puste, żeby zachować zapisany sekret, albo
wybierz **Usuń sekret**, żeby go wyczyścić.

**Zmiana adresu albo nazwy nagłówka usuwa zapisany sekret**, chyba że razem ze zmianą wpiszesz
nowy. Sekret nigdy nie jest wysyłany do innego odbiornika niż ten, dla którego został podany.

## Co wysyła Kept

Jeden POST na wydruk, w formacie JSON. Przedmiot i pojemnik mają ten sam kształt, pojemnik z
`details.contents`; miejsce ma własne `details`.

| Pole | Znaczenie |
|---|---|
| `event` | Zawsze `label.print` |
| `kind` | `thing`, `container` albo `place` |
| `id` | Id przedmiotu albo miejsca |
| `short_code` | Jego [krótki identyfikator](/pl/users/short-ids/), np. `K7D2QX` |
| `label_url` | To, co otwiera kod QR etykiety: `<your Kept address>/l/<short_code>` |
| `url` | Strona przedmiotu albo miejsca w Kept |
| `own_codes` | Twoje własne kody na nim, alfabetycznie; puste, jeśli ich nie ma |
| `name` | Jego nazwa |
| `path` | Gdzie jest: najpierw nazwa lokalizacji, potem miejsca i pojemniki nad nim. Wysyłane zawsze, niezależnie od ustawienia **Drukuj miejsce na etykiecie**; to Twój szablon decyduje, czy to wydrukować |
| `location` | `id` i `name` lokalizacji |
| `copies` | Ile kopii wydrukować, od 1 do 99 |
| `params` | Ustawione przez Ciebie parametry, bez zmian; `{}`, jeśli ich nie ma |
| `sent_at` | Kiedy Kept to wysłał, ISO 8601 w UTC |
| `test` | `true` w próbce wysyłanej przez **Testuj webhook**, `false` przy każdym prawdziwym wydruku |
| `quantity` | Tylko przedmioty i pojemniki |
| `details` | Zobacz niżej |

`details` **przedmiotu** albo **pojemnika**: `type`, `brand`, `model`, `serial` i `condition`
(tekst albo `null`), `lifecycle` (np. `in_use`), `container` (`true` dla pojemnika), `tags` (nazwy)
i `purchase`, które jest `null` albo zawiera tylko `purchased_on` (datę albo `null`). **Pojemnik**
ma też `contents`, czyli liczbę przedmiotów bezpośrednio w nim. `details` **miejsca**: `place_kind`,
`children` (jego bezpośrednie podmiejsca) i `things` (przedmioty leżące bezpośrednio w nim).

**Czego nigdy się nie wysyła:** notatek, cen, paragonów i plików, zdjęć ani niczego z przedmiotu,
czego tu nie wymieniono. Kept wybiera pola ze stałej listy; nie przekazuje całego rekordu.

Przedmiot:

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

Pojemnik (pudełko, zestaw szuflad) ma `"kind": "container"`, `"container": true` i jedno pole więcej
w `details`:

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

Miejsce:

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

## Drukowanie

**Drukuj** na etykiecie (etykiecie przedmiotu albo pojemnika, etykiecie miejsca, pudełku z
przeprowadzki) otwiera okno **Drukuj etykietę**. Wybierz liczbę kopii, od 1 do 99, i kliknij
**Drukuj**. Kept wysyła etykietę, a okno zamyka się z komunikatem; jeśli coś poszło nie tak, zostaje
otwarte, mówi, co się stało, i proponuje **Spróbuj ponownie**. Może z tego korzystać każdy, kto
może drukować etykiety w lokalizacji. Wymaga włączonego modułu **Etykiety**.

- **Twój odbiornik odpowiedział 2xx.** Etykieta liczy się jako wydrukowana, tak samo jak przy
  **Wydrukowano poprawnie?** dla arkusza: zapisywany jest pierwszy raz.
- **Cokolwiek innego.** Odmowa, przekierowanie (Kept nie podąża za przekierowaniami), brak
  odpowiedzi w ciągu 10 sekund albo adres, do którego nie da się dotrzeć, kończy się komunikatem
  „Drukarka nie przyjęła etykiety”, ze statusem, którym odpowiedział odbiornik, jeśli odpowiedział.
  Kept nigdy nie pokazuje, co odbiornik odesłał. Etykieta zostaje niewydrukowana.
- **Bez ponawiania.** Kept wysyła raz na kliknięcie. Nieudany wydruk nie trafia do kolejki; kliknij
  **Spróbuj ponownie**.
- **Limity.** Najwyżej 30 wydruków na minutę w jednej lokalizacji.
- **Etykiety bez krótkiego identyfikatora** (takiej, która jeszcze powstaje) nie da się wysłać.
  Spróbuj ponownie za chwilę.

Każdy wydruk, a także skonfigurowanie, zmiana i usunięcie webhooka, trafia do historii aktywności:
co wydrukowano, ile kopii i czy się udało, ale nigdy adres, parametr ani sekret.

## Drukowanie przez API

Token osobisty z uprawnieniem do zapisu może drukować bez aplikacji. Utworzysz go w sekcji
**Ustawienia → Połączenia**; wywołanie potrzebuje id lokalizacji:

```
POST /api/v1/locations/<location id>/label-webhook/print
Authorization: Bearer kpt_…
Idempotency-Key: print-drill-1
Content-Type: application/json

{ "target": { "kind": "thing", "id": "<thing id>" }, "copies": 2 }
```

`kind` to `thing` (pojemnik to przedmiot) albo `place`; `copies` jest opcjonalne, od 1 do 99,
domyślnie 1. Odpowiedź to `{"ok": true, "status": 200}`, gdzie `status` to odpowiedź Twojego
odbiornika. Jeśli etykieta wyszła, ale Kept nie zdołał zapisać jej wiersza w historii, odpowiedź ma
też `"auditRecorded": false`; etykieta została wysłana, a powtórzenie z tym samym kluczem wyśle ją
znowu, z tym samym `Kept-Delivery`.

Wysyłaj `Idempotency-Key`: powtórzenie tego samego żądania z tym samym kluczem, gdy pierwsze już
dostało odpowiedź, dostaje odpowiedź z pierwszego, z `Idempotent-Replayed: true`, i nie wysyła
drugiej etykiety ani nie zapisuje drugiego wiersza historii
([idempotentność](/developers/api/#idempotency)). Powtórzenie, które dotrze, gdy pierwsze żądanie
wciąż czeka na Twój odbiornik, może wysłać drugą etykietę; oba wysłania mają ten sam
`Kept-Delivery`, więc odbiornik, który odrzuca już przyjęte dostawy, wydrukuje raz. Bez klucza każde
wywołanie drukuje, każde z własnym `Kept-Delivery`.

| Odpowiedź | Znaczenie |
|---|---|
| `403` | Użytkownik tokenu nie może drukować etykiet w tej lokalizacji (brak `labels.use`) |
| `404` | Lokalizacja nie ma webhooka etykiet albo przedmiot lub miejsce nie jest dla Ciebie widoczne |
| `409 conflict` | Zapisanego webhooka nie da się użyć: nie zgadza się już ze swoją zapieczętowaną kopią albo ten serwer nie może go otworzyć. Właściciel albo administrator zapisuje go ponownie w aplikacji albo go usuwa |
| `409 label_code_pending` | Etykieta nie ma jeszcze krótkiego identyfikatora |
| `429` | Więcej niż 30 wydruków na minutę w tej lokalizacji |
| `502 webhook_failed` | Odbiornik jej nie przyjął. `reason` to `timeout`, `network`, `private_address`, `redirect_refused` albo `http_<status>` |

Token nie może odczytać ani zmienić ustawień webhooka: robi to w aplikacji właściciel albo
administrator.

## Adresy w Twojej sieci

Kept odmawia wysyłania na adresy prywatne (np. `192.168.x.x`). Dla odbiornika w Twojej sieci
administrator serwera zezwala na nie w sekcji **Administracja → Rejestracja**
(**Zezwól na adresy prywatne**). Ten sam przełącznik pozwala dostawcy AI, importowi z Homebox,
logowaniu OIDC i każdemu innemu webhookowi docierać do tej sieci, więc włączaj go, wiedząc, kto może
je dodawać. Zobacz [model bezpieczeństwa](/pl/admin/security-model/#żądania-wychodzące-ssrf).

## Gdy coś nie działa

- **„Zapisane ustawienia trzeba zapisać ponownie”.** Zapisanego webhooka nie da się odczytać: jego
  wiersz zmieniono poza Kept albo ten serwer nie może go otworzyć, co zdarza się po przywróceniu
  bazy danych bez tajnego klucza (`KEPT_SECRET_KEY`) i gdy ten klucz zgubiono albo zmieniono.
  Wysyłanie się zatrzymuje, a **Drukuj** wraca do drukowania w przeglądarce, dopóki właściciel albo
  administrator nie otworzy **Ustawienia lokalizacji → Webhook etykiet** i nie wybierze
  **Zapisz webhook ponownie** albo **Usuń webhook**. Zapisany sekret i parametry nie są
  zachowywane: wpisz je jeszcze raz.
- **Kept odrzuca adres jako prywatny.** Zobacz wyżej.
- **Test działa, a wydruk nie.** Wydruk wysyła dane prawdziwego przedmiotu: poszukaj w logach
  odbiornika id z `Kept-Delivery`.
