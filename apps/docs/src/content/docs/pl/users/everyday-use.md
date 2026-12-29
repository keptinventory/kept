---
title: Codzienne użytkowanie
description: Start, miejsca i pudełka, widok tabeli, przedmioty i etykiety, dokumenty, wyszukiwanie, przenoszenie przedmiotów, pojazdy, przypomnienia, udostępnianie i raport dla ubezpieczyciela.
---

Kept odpowiada na trzy pytania o wszystko, co masz: gdzie to jest, jakie ma dokumenty i czego
potrzebuje dalej. Ta strona przeprowadza Cię przez ekrany, które to robią. To, które z nich widzisz,
zależy od Twojej roli i od tego, co śledzi dana lokalizacja
([warianty i role](/pl/users/first-run/#3-utwórz-swój-pierwszy-dom)). Żeby przeklikać je przed
instalacją, [wypróbuj Kept](/pl/try/kept/) z przykładowym domem w przeglądarce.

## Start

Pełny opis: [Start](/pl/users/home/).

Start pokazuje najpierw to, co wymaga Twojej uwagi, a potem, gdzie co jest. Na telefonie to jedna
kolumna w tej kolejności; na komputerze lokalizacje i ostatnia aktywność są po lewej, a skróty i
Statystyki po prawej.

## Lokalizacje, pomieszczenia i pudełka

Pełny opis: [lokalizacje, pomieszczenia i pudełka](/pl/users/locations/).

Wszystko jest ułożone w drzewo: **lokalizacja** (Dom, Garaż, boks magazynowy) zawiera
**pomieszczenia i miejsca** („pomieszczenie lub miejsce” to w Kept słowo na każde miejsce), a te
zawierają **przedmioty**. Przedmiot może być **pudełkiem lub pojemnikiem**, w którym są inne
przedmioty, tak głęboko, jak chcesz. Każda lokalizacja ma też **Bez miejsca** – na przedmioty,
które nie mają jeszcze swojego miejsca.

## Widok tabeli

Pełny opis: [widok tabeli](/pl/users/spreadsheet/).

Na komputerze (w oknie szerokim na co najmniej 1024 piksele) widok **Tabela** lokalizacji pokazuje
każdy jej przedmiot jako wiersz, żeby porządkować wiele przedmiotów naraz. Na telefonach zostają
listy.

## Przedmioty

Pełny opis: [przedmioty](/pl/users/things/).

Strona przedmiotu ma jego zdjęcia, nazwę i **ID**, pełną ścieżkę oraz sekcje na to, co śledzi:
**Szczegóły**, **Dokumenty i gwarancje**, **Wartość**, **Liczniki**, **Pożyczenia**,
**Reklamacje**, **Powiązania**, **Harmonogramy** i **Historia**. Sekcje, których moduł jest
wyłączony w lokalizacji, się nie pokazują.

## Dodawanie i Odebrane

**Dodawanie**, środkowa karta na telefonie, zapisuje przedmiot ze zdjęcia w miejscu, które pokazuje
plakietka u góry. Zapisany bez nazwy, zaczyna jako szkic i czeka w Odebranych; z dostawcą AI Kept
nadaje mu nazwę na podstawie zdjęcia. Przedmiot, któremu samodzielnie nadasz nazwę, zostaje zapisany tak,
jak jest, a wartości, które AI dla niego odczyta, czekają w Odebranych jako sugestie.

### Co oznacza Szkic

Przedmiot dodany bez nazwy ma oznaczenie **Szkic**: jest zapisany, leży w swoim miejscu, ma zdjęcie
i krótki identyfikator, ale nie został jeszcze zaakceptowany. Dopóki go nie zaakceptujesz, czeka w
sekcji **Odebrane**, sumy na ekranach **Start** i **Statystyki** go pomijają, a wyszukiwanie
pokazuje go pod filtrem **Szkic**. Edytowanie go na jego własnej stronie nie kończy dodawania;
kończysz je w Odebranych.

### Kończenie dodawania w Odebranych

1. **Otwórz Odebrane**: to karta za kartą **Dodawanie** na telefonie albo **Odebrane** na pasku
   bocznym. **Szkice** pokazuje tylko czekające tam przedmioty z Dodawania.
2. **Wybierz go.** Na komputerze wybierz go z listy, a otworzy się obok. Na telefonie każdy dodany
   przedmiot to karta na liście. Na komputerze zdjęcie szkicu jest duże; kliknij je, a na telefonie
   stuknij, żeby zobaczyć je na pełnym ekranie.
3. **Sprawdź jego pola.** Szkic bez nazwy widać jako **Przedmiot bez nazwy**: kliknij **Edytuj**,
   wpisz nazwę, a potem **Zapisz**. Wartości, które AI odczytało, ale nie wpisało, czekają jako
   sugestie: przy każdej wybierz **Potwierdź** albo **Odrzuć**. **Przenieś** i **Ustaw typ**
   poprawiają miejsce i typ; na telefonie te opcje oraz **Usuń** są w menu **Więcej**.
4. **Zaakceptuj** albo **Usuń**. **Zaakceptuj** kończy dodawanie, gdy przedmiot ma nazwę, a każda
   sugestia jest potwierdzona albo odrzucona; **Zapisz** po **Edytuj** też je kończy. **Usuń**
   przenosi przedmiot razem ze zdjęciami do kosza, skąd można go przywrócić przez 30 dni.

Żeby skończyć kilka naraz, zaznacz je, a potem wybierz **Zaakceptuj nazwy**. Szkice bez nazwy albo z
wartościami do potwierdzenia zostają do Twojego przejrzenia.

### Szkice z połączonej aplikacji

[Połączona aplikacja](/pl/users/mcp-clients/), np. asystent, który czyta Twoje e-maile z zakupami,
może dodawać przedmioty jako szkice przez `draft_thing`, zamiast dodawać je od razu. Każdy taki
szkic czeka w Odebranych jak przedmiot z Dodawania, z linijką o tym, które połączenie go dodało, oraz
ze sklepem, datą, ceną i notatkami, które aplikacja odczytała. Sprawdź je, a potem wybierz
**Zaakceptuj**, żeby dodać przedmiot razem z zakupem, albo **Usuń**. Dopóki go nie zaakceptujesz,
jego zakup nie jest liczony na ekranie **Statystyki**. Karta wymienia też inne ustawione pola, np.
ilość, rozmiar, datę ważności czy tagi, i prowadzi do strony przedmiotu, gdzie są pola właściwe dla
jego typu. Gwarancja, pożyczenie albo harmonogram dodane do szkicu nie pojawiają się jako należne i
nie wysyłają przypomnień, dopóki go nie zaakceptujesz. To, co napisała aplikacja, jest pokazane jako
zwykły tekst, dokładnie tak, jak to napisała.

## Krótkie identyfikatory i etykiety

Pełny opis: [krótkie identyfikatory i etykiety](/pl/users/short-ids/).

Gdy nowy przedmiot dotrze do serwera, dostaje krótki identyfikator: sześć liter i cyfr, np.
`7KQ-4MZ`, nigdy nieużywany ponownie. Do tego czasu widać przy nim **Czeka na ID**. Etykieta ma
identyfikator zapisany tekstem, a na każdym nośniku poza wąską taśmą drukarki etykiet także w kodzie
QR, który otwiera przedmiot. Etykieta zachowuje swój kod na zawsze, więc zgubioną drukujesz
ponownie taką samą.

## Zdjęcia, paragony, instrukcje i gwarancje

Pełny opis: [zdjęcia, paragony, instrukcje i gwarancje](/pl/users/photos-paperwork/).

Zdjęcia trafiają do przedmiotu, a wszystko inne do sekcji **Dokumenty**, zachowane jako oryginalny
plik: kliknij **Dodaj plik**, a potem wskaż, co to jest (Paragon, Faktura, Instrukcja, Gwarancja,
Dowód rejestracyjny, Dowód odczytu, Dokument). Plik, którego Kept nie umie jeszcze pokazać, i tak
zostaje zachowany i oznaczony jako **Podgląd niedostępny**.

## Wyszukiwanie

Pełny opis: [wyszukiwanie](/pl/users/search/).

**Szukaj** znajduje przedmioty po nazwie, marce, numerze seryjnym, ID, miejscu albo słowach, które
AI dodało jako aliasy, i grupuje wyniki na przedmioty, miejsca, osoby, sklepy i dokumenty (z
fragmentem tekstu paragonu). Filtry zawężają wyniki po lokalizacji, miejscu, typie, tagu i stanie;
**Zapisane wyszukiwania** zachowują zestaw filtrów dla Ciebie albo dla całej lokalizacji. Na
komputerze ⌘K lub Ctrl+K otwiera to samo wyszukiwanie z każdego miejsca.

## Przenoszenie przedmiotów

- **Przenieś** na przedmiocie wybiera nowe miejsce albo pudełko. Gdy przenosisz go do innej
  lokalizacji, do której należysz, Kept ostrzega, kto straci go z oczu.
- **Przenieś** dla jednego przedmiotu albo dla kilku, wybranych przez **Zaznacz**, pokazuje każde
  pudełko, także pudełko w innym pudełku. W lokalizacji, która ma ponad 2000 pudełek, widać
  **Nie wszystkie pudełka są na liście. Wyszukaj po nazwie, aby znaleźć pozostałe.** Lista to drzewo
  lokalizacji, a każde pudełko jest pod swoim miejscem; gdy zaczniesz pisać, przy każdym wyniku
  widać, gdzie jest.
- W oknie **Przenieś** × w polu **Lokalizacja** albo **Pomieszczenie, miejsce lub pudełko** czyści
  je i otwiera jego listę, więc kolejne wpisane litery szukają nowego; wyczyszczenie pola
  **Lokalizacja** czyści też miejsce. **Skanuj etykietę** obok miejsca wczytuje do niego etykietę
  miejsca albo pudełka i od razu można wybrać **Przenieś tutaj**: zeskanuj pudełko, **Przenieś**,
  zeskanuj półkę, **Przenieś tutaj**. Etykieta z innej lokalizacji zostanie odrzucona, dopóki nie
  wybierzesz tej lokalizacji albo najpierw nie wyczyścisz pola **Lokalizacja**.
- **Tacka**: **Weź** kilka przedmiotów (z ich menu albo skanując), potem otwórz miejsce docelowe i
  wybierz **Przenieś tutaj** albo **Skanuj miejsce docelowe**. Tacka zostaje z Tobą także offline.
- **Sprawdzanie pudełka** na pudełku: zaznacz, co w nim jest (z liczbą, np. „znaleziono 4 z 6”),
  użyj **Znaleziono coś innego**, a wszystko, czego nie zaznaczysz, zostanie oznaczone jako
  *nie ma tu*.
- **Oznacz jako widziane** i **Nie ma tu** pilnują, żeby „ostatnio widziane” mówiło prawdę, więc
  przedmiot, którego nikt dawno nie widział, pojawia się na ekranie Start.
- **Przeprowadzka**: spakuj rzeczy do numerowanych pudełek, śledź je w samochodzie i zeskanuj każde
  na miejscu, żeby rozpakować je do jego pomieszczenia ([przeprowadzka](/pl/users/moving/)).

## Pojazdy i maszyny

Każdy przedmiot, którego typ ma licznik (samochód, agregat, piec), ma sekcję **Liczniki**: zapisz
odczyt, zapisz serwis, ustaw harmonogramy według daty albo odczytu i zapisuj tankowania. **Pojazdy**
(w wariantach Domowy i Pełny) zbierają pojazdy w jednym miejscu, każdy z kartami: przegląd, odczyty,
serwisy, dokumenty, koszty i, w wariancie Pełny, paliwo.

Pełny opis: [pojazdy i maszyny](/pl/users/vehicles/).

## Przypomnienia i powiadomienia

Kept przypomina o należnych harmonogramach, kończących się gwarancjach, terminach rejestracji,
dokumentach i przedmiotach z datą ważności, zaległych pożyczeniach, licznikach dawno
nieodczytanych, niskim zapasie, członkach, którzy dołączają i odchodzą, oraz o limitach wydatków na
AI. Sekcja **Wymaga uwagi** na ekranie Start pokazuje, co jest należne albo po terminie; dzwonek
otwiera centrum powiadomień, gdzie **Wykonaj**, **Odłóż**, **Odnów** i **Oznacz jako zwrócone**
działają od razu na miejscu. W sekcji **Ustawienia → Ja → Powiadomienia** wybierasz, co do Ciebie
trafia i jak, w tym **Codzienne podsumowanie**, **Godziny ciszy** i prywatny link **Kanał
kalendarza**.

Pełny opis: [przypomnienia i powiadomienia](/pl/users/reminders/).

## Udostępnianie lokalizacji

Lokalizację udostępniasz, zapraszając do niej osoby, każdą z rolą i opcjonalną datą końcową
([zaproszenia i role](/pl/users/first-run/#5-zaproś-inne-osoby)). Właściciele i administratorzy
zarządzają stroną **Członkowie** w ustawieniach lokalizacji; każdy poza właścicielem może wybrać
**Opuść tę lokalizację**. Twoja lokalizacja Osobiste nigdy nie jest udostępniana. **Linki do
udostępniania** pokazują komuś bez konta, co jest w pudełku, miejscu albo wyszukiwaniu, tylko do
odczytu.

Pełny opis: [udostępnianie lokalizacji](/pl/users/sharing/).

## Raporty: spis, ubezpieczenie i roszczenia

Lokalizacja drukuje trzy dokumenty: spis w PDF, raport dla ubezpieczyciela z sumami i pakiet dla
ubezpieczyciela dotyczący konkretnego zdarzenia.

Pełny opis: [raporty, ubezpieczenie i roszczenia](/pl/users/reports/).

## Protokoły stanu (wynajem)

Pełny opis: [protokoły stanu](/pl/users/condition-reports/).

**Protokoły stanu** na stronie lokalizacji zapisują, w jakim stanie był wynajmowany dom w dniu
wprowadzenia się i w dniu wyprowadzki, na wypadek sporu o kaucję.

## Statystyki

Pełny opis: [statystyki](/pl/users/insights/).

**Statystyki** (na pasku bocznym, a na telefonie w menu Więcej) pokazują, dla Twoich lokalizacji z
włączonymi pieniędzmi albo dla jednej lokalizacji wybranej plakietką **Lokalizacja**:
