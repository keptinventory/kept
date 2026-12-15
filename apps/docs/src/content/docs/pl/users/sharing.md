---
title: Udostępnianie lokalizacji
description: "Zapraszaj osoby z rolą i datą końcową, udostępniaj linki tylko do odczytu i drukuj listę na papierze."
---

Lokalizację udostępniasz, zapraszając do niej osoby, każdą z rolą i opcjonalną datą końcową.
Twoja lokalizacja Osobiste nigdy nie jest udostępniana: nie ma członków, zaproszeń ani linków do
udostępniania.

Ta strona opisuje zaproszenia, role, linki do udostępniania i drukowanie.

## Zapraszanie osób

Karta **Zaproś osoby do lokalizacji „…”** pojawia się na ekranie Start po utworzeniu lokalizacji.
Ta sama strona jest w sekcji **Ustawienia lokalizacji → Członkowie → Zaproś**.

1. W polu **Rola** wybierz rolę, a w sekcji **Dostęp** wybierz **Bez daty końcowej** albo **Do wybranej daty**.
   Dostęp tej osoby kończy się tego dnia, a razem z nim wszystkie tokeny API, które utworzyła.
2. **Utwórz link z zaproszeniem.** Link działa raz, przez 7 dni. Pokaż kod QR do zeskanowania
   telefonem albo skopiuj link. Oczekujące zaproszenie widać w sekcji **Członkowie**, dopóki nie
   zostanie użyte, i tam możesz je unieważnić.
3. **Wyślij e-mailem** działa tylko wtedy, gdy serwer ma skonfigurowaną pocztę.

Osoba bez adresu e-mail też może dostać konto: właściciele i administratorzy dodają je w sekcji
**Ustawienia lokalizacji → Członkowie → Dodaj osobę bez adresu e-mail**. Powstaje konto zarządzane –
Kept tworzy dla niego adres, który nie odbiera poczty, ustawia hasło kodem resetu, a właściciel
dostaje informację o każdym nowym takim koncie.

Każdy oprócz właściciela może wybrać **Opuść tę lokalizację**. Administrator serwera nie widzi, co
jest w domu, dopóki nie zostanie do niego zaproszony.

## Role

| Rola | Co może w tej lokalizacji |
|---|---|
| **Właściciel** | Wszystko, łącznie z zasadami uwierzytelniania dwuskładnikowego, przekazaniem własności i usunięciem. Właściciel jest jeden. |
| **Administrator** | Zapraszać i usuwać członków i przeglądających, zmieniać ustawienia i moduły, importować i eksportować, tworzyć linki do udostępniania i pakiety dla ubezpieczyciela, usuwać na stałe. Tylko właściciel nadaje i odbiera rolę administratora. |
| **Członek** | Dodawać, edytować, przenosić, pożyczać i przenosić do kosza przedmioty; zapisywać odczyty i serwisy; drukować etykiety; dodawać z AI. Widzi kwoty. |
| **Przeglądający** | Tylko oglądać i wyszukiwać. Kwoty są ukryte, chyba że lokalizacja pozwala przeglądającym je widzieć. Asystent odpowiada, ale niczego nie może zmienić. |

## Linki do udostępniania

Linki do udostępniania pokazują komuś bez konta, co jest w pudełku, miejscu lub wyszukiwaniu – tylko
do odczytu. Właściciele i administratorzy tworzą je tutaj:

- **Akcje → Udostępnij link tylko do odczytu** przy pudełku.
- Sekcja **Zarządzaj** miejsca.
- **Udostępnij tę listę** w wyszukiwaniu: wyszukiwanie zawężone do jednej lokalizacji, bez filtrów
  stanu i ceny.

Wybierz, jak długo link ma działać: dzień, tydzień, 30 dni (domyślnie), 90 dni lub rok. Link jest
pokazywany raz, więc wtedy go skopiuj.

### Co widzi odbiorca

Nazwę każdego przedmiotu, zdjęcie, typ, miejsce, ilość, stan i notatki, od A do Z. Nigdy cen,
numerów seryjnych, pól tajnych, osób, pożyczeń ani dokumentów. Przedmioty w koszu, szkice i
przedmioty sprzedane lub zgubione się nie pokazują.

### Zawsze aktualne

Strona pokazuje pudełko, miejsce lub wyszukiwanie takie, jakie są w chwili otwarcia. Link do
wyszukiwania odpowiada jego słowom oraz filtrom miejsca, typu i tagów.

### Zarządzanie linkami

**Ustawienia lokalizacji → Linki do udostępniania** pokazuje każdy link z jego stanem i liczbą
otwarć.

- **Zobacz jako odbiorca** pokazuje stronę tak, jak widzi ją odbiorca.
- **Unieważnij** od razu kończy link.
- Link przestaje działać także wtedy, gdy wygaśnie albo gdy osoba, która go utworzyła, nie zarządza
  już lokalizacją.

## Drukowanie listy

Żeby dać komuś listę na papierze, wydrukuj ją. **Drukuj inwentarz** przy lokalizacji tworzy PDF z
jej przedmiotami, pogrupowanymi według miejsc, ze zdjęciami i krótkimi identyfikatorami. Ceny widzą
tylko osoby, które mogą widzieć kwoty. Utworzyć go może każdy, kto widzi lokalizację.

**Wyślij mi e-mailem** dodatkowo wysyła PDF, gdy jest gotowy, a **Wyślij ponownie** wysyła całą
lokalizację w każdy poniedziałek albo 1. dnia miesiąca. W sekcji Ustawienia → Ja → Powiadomienia
możesz je zobaczyć i zatrzymać. Raport większy niż 10 MB nie jest załączany: wydrukuj go wtedy z
Kept.

## Powiązane

- [Pierwsze minuty](/pl/users/first-run/#5-zaproś-inne-osoby) – zapraszanie osób podczas konfiguracji.
- [Codzienne użytkowanie](/pl/users/everyday-use/) – szerszy obraz.
- [Zestawy i przekazania](/pl/users/kits/) – pożyczanie przedmiotów.
