---
title: Moduły i warianty
description: "Co śledzi każda lokalizacja: warianty Podstawowy, Domowy i Pełny, moduły, z których się składają, i co się dzieje, gdy wyłączysz jeden z nich."
---

Każda lokalizacja działa w jakimś **wariancie**: to zestaw **modułów** włączanych razem. Wariant to
punkt wyjścia: właściciel albo administrator może potem włączać i wyłączać pojedyncze moduły, a
wyłączenie modułu tylko go ukrywa. Nic nie jest usuwane.

Wariant wybierasz, gdy tworzysz lokalizację ([Twoje pierwsze minuty](/pl/users/first-run/)).
Lokalizacja **Osobiste** nowego konta startuje w wariancie Podstawowy. Import z Homebox do nowej
lokalizacji też startuje w wariancie Podstawowy, a do tego ma zaznaczony każdy moduł, dla którego
kopia zapasowa ma dane ([import z Homebox](/pl/users/import-export/#eksport-z-homebox)).

## Trzy warianty

- **Podstawowy**: odnajdywanie przedmiotów: pomieszczenia, pudełka, etykiety i wyszukiwanie.
- **Domowy**: dodaje paragony i gwarancje, przypomnienia, pożyczanie, dokumenty i pojazdy.
- **Pełny**: dodaje paliwo, zapasy, hasła i kody, przeprowadzkę oraz
  „Podłącz ChatGPT lub Claude”.

Strefa czasowa i waluta nie należą do wariantu: są w sekcji **Ustawienia lokalizacji → Ogólne**.

## Co dodaje każdy moduł

Nazwy poniżej to przełączniki w sekcji **Co śledzić**.

| Moduł | Od wariantu | Co daje |
|---|---|---|
| **Etykiety i kody QR** | Podstawowy | Etykiety do druku dla przedmiotów i miejsc; zeskanowanie etykiety otwiera to, na czym jest naklejona. |
| **Inwentaryzacje** | Podstawowy | **Policz tutaj**, **Regularna inwentaryzacja** i **Poprzednie liczenia** w miejscu, **Policz to pudełko** oraz **Inwentaryzacje** w Narzędziach: każda inwentaryzacja i każde sprawdzenie pudełka, zachowane. |
| **Pieniądze i wydatki** | Domowy | Ceny, sumy i **Statystyki**. Każda waluta w osobnym wierszu, nigdy nie przeliczana. |
| **Paragony i gwarancje** | Domowy | Daty gwarancji; kończąca się gwarancja pojawia się jako przypomnienie. |
| **Przypomnienia** | Domowy | Harmonogramy: co jest należne, według daty albo odczytu. |
| **Pożyczanie** | Domowy | Pożyczanie przedmiotów innym i od innych. |
| **Dokumenty** | Domowy | Biblioteka dokumentów; daty dokumentów zasilają przypomnienia. |
| **Pojazdy** | Domowy | Pojazdy i maszyny. |
| **Paliwo** | Pełny | Tankowanie i ładowanie. Wymaga modułu **Pojazdy**. |
| **Zapasy** | Pełny | **Minimalny zapas** na przedmiocie; niski zapas pojawia się jako przypomnienie. |
| **Przeprowadzka** | Pełny | Tryb przeprowadzki. Wymaga modułu **Etykiety i kody QR**. |
| **Hasła i kody** | Pełny | Pola tajne: ukryte, dopóki nie odsłoni ich ktoś uprawniony, a każde odsłonięcie jest zapisywane. |
| **Podłącz ChatGPT lub Claude** | Pełny | Połączenie MCP, dzięki któremu aplikacja AI może pracować z lokalizacją. |

## AI w tej lokalizacji

Dodawanie z AI i asystent włączają się w każdym wariancie, gdy tylko dla lokalizacji zostanie
połączony dostawca AI. Mają jeden wspólny przełącznik, **Dodawanie z AI i asystent**, pod
**AI w tej lokalizacji** na tej samej stronie, więc lokalizacja może trzymać się z dala od AI, nawet
gdy dostawca jest połączony. Wybór wariantu go nie zmienia. Zobacz
[dostawcy AI](/pl/users/ai-providers/).

## Wyłączanie modułu

Wyłączony moduł jest ukryty wszędzie, gdzie by się pojawił (jego ekrany, pozycje w menu, filtry), a
jego przypomnienia są wstrzymane. Ponowne włączenie przywraca wszystko, bo nic nie zostało usunięte.

- **Przypomnienia czekają razem ze swoim modułem.** Harmonogramy i przedmioty z datą ważności czekają
  z modułem **Przypomnienia**, daty gwarancji i rejestracji z modułem **Paragony i gwarancje**, daty
  dokumentów z modułem **Dokumenty** (dokumenty pojazdu działają też, dopóki włączony jest moduł
  **Pojazdy**), pożyczenia z modułem **Pożyczanie**, a niski zapas z modułem **Zapasy**.
  Przypomnienia o dawno nieodczytanych licznikach działają zawsze.
- **Zależne moduły też się wyłączają.** Paliwo wymaga Pojazdów, a Przeprowadzka wymaga Etykiet i
  kodów QR: wyłączenie modułu, którego potrzebuje inny moduł, wyłącza także ten drugi. Jego
  przełącznik pokazuje wtedy *Wymaga: Pojazdy (wyłączone w tej lokalizacji)*.
- **Menu bierze pod uwagę wszystkie Twoje lokalizacje.** W grupie **Śledzenie** pozycja
  (Harmonogramy, Pożyczanie, Dokumenty, Zapasy, Pojazdy, Przeprowadzka, Statystyki) pojawia się, gdy
  jej moduł jest włączony w którejkolwiek z Twoich lokalizacji. W grupie **Narzędzia** pozycja
  **Etykiety** jest widoczna, dopóki Etykiety są gdzieś włączone, a **Inwentaryzacje**, dopóki
  włączone są Inwentaryzacje (**Sprawdzanie pudełek**, gdy Inwentaryzacje są wszędzie wyłączone).
  Aktywność, Kosz i Powiadomienia są zawsze.

## Późniejsze zmiany

Właściciel albo administrator otwiera **Ustawienia lokalizacji → Co śledzić**. Wybór wariantu
ustawia wszystkie moduły naraz; **Dostosuj szczegóły** pod nim ma po jednym przełączniku na moduł.
Zanim zapiszesz, **Przy zapisywaniu** pokazuje, co się włączy, a co wyłączy.

## Powiązane

- [Lokalizacje, pomieszczenia i pudełka](/pl/users/locations/) – o miejscach wewnątrz lokalizacji.
- [Udostępnianie lokalizacji](/pl/users/sharing/) – o rolach.
