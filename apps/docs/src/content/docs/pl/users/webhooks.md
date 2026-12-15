---
title: Webhooki
description: "Podpisane żądania POST do Twojego serwera, gdy coś się zmienia: zdarzenia, treść, sprawdzanie podpisu, dostarczenia i ponowne próby oraz sekret."
---

**Webhook** to żądanie POST, które Kept wysyła na wybrany przez Ciebie adres, gdy coś dzieje się w
lokalizacji: przedmiot zostaje dodany, przeniesiony lub przeniesiony do kosza, zapisany zostaje
odczyt, mija termin przypomnienia. Każdy POST jest podpisany, więc Twój serwer wie, że przyszedł od
Kept. Zawiera identyfikatory i nazwy zmienionych pól, nigdy ich wartości: żeby zobaczyć sam
przedmiot, Twój serwer pobiera go z [API](/api/) własnym tokenem.

Właściciele i administratorzy zarządzają webhookami lokalizacji w sekcji **Ustawienia lokalizacji →
Webhooki**: **Dodaj webhook**, adres i zdarzenia, które ma przyjmować. W sekcji **Ustawienia →
Połączenia** są webhooki, którymi zarządzasz we wszystkich swoich lokalizacjach.

Lokalizacja może też mieć jeden **webhook etykiet**: adres, który dostaje dane etykiety, gdy ktoś naciśnie **Drukuj**. Konfiguruje się go na osobnej stronie i nie jest jednym z webhooków opisanych wyżej: zobacz [Webhook etykiet](/pl/users/label-webhook/).

## Zdarzenia

| Zdarzenie | Wysyłane, gdy |
|---|---|
| `thing.created` | Przedmiot zostaje dodany |
| `thing.updated` | Przedmiot zostaje zmieniony |
| `thing.moved` | Przedmiot zostaje przeniesiony |
| `thing.trashed` | Przedmiot trafia do kosza |
| `thing.restored` | Przedmiot wraca z kosza |
| `thing.lifecycle_changed` | Zmienia się stan przedmiotu, np. zgubiony lub sprzedany |
| `reading.logged` | Zostaje zapisany odczyt licznika |
| `reminder.due` | Mija termin przypomnienia |

Każda treść ma te same pola:

```json
{
  "id": "evt_…",
  "event": "thing.updated",
  "occurred_at": "2026-10-03T09:12:44.000Z",
  "location_id": "…",
  "entity": { "type": "thing", "id": "…" },
  "changed_fields": ["…"],
  "actor": { "type": "user", "id": "…" }
}
```

`entity.type` to `thing`, `reading` lub `reminder` (`webhook` przy teście); `changed_fields` podaje
pola zmienione przez zapis i jest puste dla przypomnienia; `actor.type` to `user`, `token` lub
`system`.

**Wyślij test** wysyła zdarzenie `ping`, jeden raz i bez ponawiania, i pokazuje kod, którym
odpowiedział Twój serwer: to najszybszy sposób na sprawdzenie nowego adresu.

## Sprawdzanie podpisu

Każde dostarczenie ma nagłówek `Kept-Signature`:

```
Kept-Signature: t=1792700000,v1=<64 hex characters>
```

`t` to chwila podpisania (sekundy Uniksa). `v1` to HMAC-SHA256 z `<t>.<body>`, liczony sekretem
webhooka: znacznik czasu, kropka, a potem dokładna treść żądania. Twój serwer liczy ten sam HMAC,
porównuje go z `v1` w stałym czasie i odrzuca stare `t` (np. starsze niż pięć minut). W oknie
sekretu jest gotowy fragment kodu **Weryfikacja dostarczenia (Node.js)**.

## Sekret

Sekret podpisu jest pokazywany raz, gdy tworzysz webhook: wtedy go skopiuj. Kept przechowuje go
zaszyfrowany, żeby nim podpisywać, i nigdy więcej go nie pokazuje. Zgubiony? **Nowy sekret** tworzy
kolejny; obecny od razu przestaje działać, więc weryfikacja dostarczeń kończy się niepowodzeniem,
dopóki Twój serwer nie dostanie nowego.

## Dostarczenia

Sekcja **Dostarczenia** każdego webhooka pokazuje ostatnie 30 dni, od najnowszych: jeden wiersz na
dostarczenie, z jego stanem, kodem odpowiedzi Twojego serwera (albo bez niego) i liczbą prób.

- **Oczekuje na wysłanie**: w kolejce.
- **Dostarczono**: Twój serwer odpowiedział kodem 2xx.
- **Niepowodzenie, ponowna próba**: każda inna odpowiedź, brak odpowiedzi w ciągu 10 sekund albo
  przekierowanie (Kept nie podąża za przekierowaniami). Kept próbuje ponownie.
- **Przerwano**: wszystkie 10 prób w ciągu około 24 godzin się nie udało.

Z jednej lokalizacji wychodzi najwyżej 10 dostarczeń na sekundę, więc seria zmian nie zaleje
Twojego serwera.

Gdy dostarczenie zostanie przerwane, webhook dostaje oznaczenie **Nie działa od** z tą datą, a
administratorzy serwera dostają alert. Webhook wysyła dalej; następne udane dostarczenie usuwa
oznaczenie.

Webhook ma stan **Wyłączone**, gdy wyłączy go właściciel lub administrator albo gdy osoba, która go
utworzyła, nie jest już administratorem lokalizacji. Usunięcie jest ostateczne: Kept przestaje na
niego wysyłać, a jego dostarczenia zostają zapomniane.

## Twój własny webhook do przypomnień

Niezależnie od webhooków lokalizacji w sekcji **Ustawienia → Ja → Powiadomienia** możesz dodać
webhook jako jeden ze swoich kanałów, obok e-maila, powiadomień push, ntfy, Telegrama, Apprise,
Discorda i Slacka ([przypomnienia](/pl/users/reminders/)).
Dostaje jeden POST na przypomnienie (`reminder.due`) z identyfikatorami, rodzajem przypomnienia,
typem jego źródła i terminem, przedmiotem, miejscem lub lokalizacją, których dotyczy, oraz linkiem
z powrotem do Kept: bez nazw i wartości. Jest podpisany w ten sam sposób, sekretem pokazanym raz.

Nieudane wysłanie jest ponawiane do 10 razy w ciągu około 24 godzin; jeśli żadne się nie uda, kanał
dostaje oznaczenie **Nie działa od**, a Kept wysyła Ci jeden e-mail. **Testuj** wysyła jedno teraz.
Możesz mieć do pięciu takich webhooków.

## Adresy w Twojej sieci

Kept odmawia wysyłania na adresy prywatne (takie jak `192.168.x.x`), więc webhooka nie da się
skierować na router ani inną usługę w sieci serwera. Administrator serwera może na nie zezwolić w
sekcji **Administracja → Rejestracja** (**Zezwól na adresy prywatne**) dla odbiorcy, którego
hostujesz samodzielnie, np. Home Assistant. Ten sam przełącznik pozwala dostawcy AI, importowi z Homebox i
logowaniu OIDC sięgać do tej sieci, więc włączaj go, wiedząc, kto może je dodawać. Zobacz
[model bezpieczeństwa](/pl/admin/security-model/#żądania-wychodzące-ssrf).
