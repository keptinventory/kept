---
title: Tagi
description: Tagi mówią, czym jeszcze jest przedmiot, poza tym, gdzie leży. Dodawaj je wszędzie, filtruj po kilku naraz, otwieraj stronę tagu i taguj na telefonie bez zasięgu.
---

**Miejsca** mówią, gdzie przedmiot jest. **Tagi** mówią, czym jeszcze jest: *biwak*, *zima*,
*dzieci*, *delikatne*. Przedmiot może mieć do 50 tagów, a konto do 1000.

Tagi należą do konta, więc dzielą je wszystkie jego lokalizacje. Tagi mają tylko przedmioty
(pudełka to też przedmioty); miejsca, dokumenty i osoby ich nie mają.

## Dodawanie tagów

- **Strona przedmiotu:** **Tagi → Dodaj tag**. Wybierz tag albo wpisz nową nazwę i kliknij
  **Utwórz**. Nazwa podobna do istniejącego tagu pojawia się najpierw pod **Czy chodziło Ci o:**,
  więc *Biwk* nie stanie się drugim *Biwakiem*.
- **Dodawanie przedmiotu:** pole **Tagi** w oknie **Dodaj przedmiot**.
- **Dodawanie:** **Dodaj tagi** pod nazwą. Tagi zostają dla kolejnych zdjęć, tak jak miejsce.
- **Wiele naraz:** **Zaznacz** w zawartości miejsca, na stronie tagu albo w Odebranych, a potem
  **Dodaj tagi…** albo **Usuń tagi…**. Pozostałe tagi zostają bez zmian. W miejscu i na stronie
  tagu kliknięcie lub dotknięcie wiersza w dowolnym miejscu zaznacza go.
- **Widok tabeli:** kolumna **Tagi** i **Tagi…** dla zaznaczenia.

Każdą zmianę możesz cofnąć przyciskiem **Cofnij**.

## Kto co może

| | Właściciel | Administrator | Członek | Przeglądający |
|---|---|---|---|---|
| Widzieć tagi, filtrować po nich | ✓ | ✓ | ✓ | ✓ |
| Tagować przedmioty, tworzyć nowy tag | ✓ | ✓ | ✓ | |
| Zmieniać nazwę i kolor tagu, scalać go, usuwać | ✓ | ✓ | | |

## Kolory

Każdy tag ma kolor ze stałego zestawu dwunastu, dobranych tak, żeby były czytelne w jasnym i
ciemnym motywie. Nowy tag dostaje kolor używany najrzadziej. Zmienisz go w sekcji
**Ustawienia → Konto → Tagi → Edytuj**. Kolory z importu z Homebox zamieniają się w najbliższy z
tych dwunastu.

## Strona tagu

Kliknij tag na stronie przedmiotu albo wiersz w sekcji **Ustawienia → Konto → Tagi**. Strona
pokazuje wszystko, co ma ten tag, we wszystkich Twoich lokalizacjach, z liczbą w każdej z nich, i
ma zwykłe wyszukiwanie, filtry i grupowanie listy. Właściciele i administratorzy zmieniają tu jego
nazwę i kolor, scalają go i usuwają.

- **Wyświetlanie → Siatka** pokazuje przedmioty jako kafelki ze zdjęciami: **Mały**, **Średni**
  albo **Duży**; duży kafelek mówi, gdzie każdy z nich jest. **Zaznacz** wraca do listy.
- **Scal** łączy jeden tag z drugim: jego przedmioty dostają ten drugi tag.
- **Usuń** działa tylko dla tagu, którego nie ma żaden przedmiot, także w koszu. Zamiast tego
  scal go.
- Zmianę nazwy, koloru, scalenie i usunięcie można cofnąć przez 7 dni.

## Szukanie po tagu

- **Filtr → Tag:** **dowolne z**, **wszystkie z** (przedmioty z każdym wybranym tagiem) albo
  **żadne z**.
- **Wyświetlanie → Grupuj: Tag** pokazuje każdy przedmiot pod jego pierwszym tagiem, od A do Z;
  przedmioty bez tagów na końcu.
- Wyszukiwanie znajduje nazwy tagów, a wyszukiwanie po znaczeniu też je zna.

## Offline

Telefon pamięta Twoje tagi: plakietki są widoczne, a filtr tagów działa w wyszukiwaniu offline.
Tagi, które dodasz albo zdejmiesz, i tagi, które utworzysz, zapisują się na telefonie i
synchronizują, gdy znów będziesz online.

## AI i MCP

- **Dodawanie:** gdy AI jest włączone, zdjęcie podsuwa tagi z Twojej własnej listy, nigdy nowe.
  Potwierdź je albo odrzuć w Odebranych.
- **MCP i asystent:** `get_thing` zwraca tagi; `list_tags` je wymienia; `tag_things` je dodaje
  albo zdejmuje; `search_things` przyjmuje kilka tagów, dowolny albo wszystkie; `add_thing` i
  `update_thing` przyjmują nazwy tagów.

## Import

- **Homebox:** tagi przechodzą razem z kolorami; zagnieżdżone tagi są spłaszczane. Tagi na
  lokalizacjach w Homebox nie są zachowywane i raport z importu o tym mówi.
- **CSV:** kolumna `tags` tworzy tagi, które wymienia.
