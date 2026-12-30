---
title: Pojazdy i maszyny
description: "Zapisuj odczyty, serwisy i tankowania wszystkiego, co ma licznik: samochodów, agregatów, kotłów. Harmonogramy według daty lub odczytu, harmonogramy startowe, materiały z zapasu i raport historii."
---

Kept śledzi wszystko, co ma licznik: samochód, agregat, kocioł, kosiarkę. Przedmiot, którego typ ma
licznik, dostaje sekcję **Liczniki**: odczyty, serwisy i harmonogramy. **Pojazdy** (warianty Domowy
i Pełny) zbierają wszystkie pojazdy w jednym miejscu, każdy z kartami na podsumowanie, odczyty,
serwisy, dokumenty, koszty, a w wariancie Pełny także paliwo.

Ta strona opisuje zapisywanie odczytów i serwisów, harmonogramy, paliwo i raport historii. Kształty
na mapie, jakie może mieć pojazd, opisują [kształty na mapie](/pl/users/map-shapes/).

## Zapisywanie odczytu

Odczyt działa z ekranu **Start**, ze strony pojazdu i offline. Odczyt, który nie mieści się między
sąsiednimi, zostaje odrzucony, a Kept mówi dlaczego. Zdjęcie deski rozdzielczej dołącza do zdjęć
dowodowych pojazdu.

Błędny odczyt, także pierwszy, ma obok siebie **Edytuj** na karcie **Odczyty** pojazdu. Odczyt, który
pochodzi z tankowania albo serwisu, zmienia się właśnie tam.

## Zapisywanie serwisu

Zapis serwisu obejmuje wizytę w warsztacie:

- **Data** i **odczyt** w tym momencie.
- **Warsztat** i **faktura**. AI może wypełnić pozycje na podstawie faktury.
- **Pozycje** z kosztami.
- **Wykonane harmonogramy**: zapisanie zaczyna ich odliczanie od nowa.
- Pozycje **Z zapasu** (niżej).
- **Notatki**.

Na karcie **Serwisy** pojazdu stuknij serwis, żeby go otworzyć: wszystko, co zawiera, łącznie z
notatkami.

- **Edytuj** otwiera ten sam formularz, wypełniony. Zapisanie zmienia tylko zmienione pola.
- **Usuń** najpierw pyta, potem proponuje **Cofnij**. Jego pozycje i faktura znikają razem z nim;
  harmonogramy, które wykonał, liczą się od poprzedniego serwisu.
- Kto może: osoba, która go zapisała, oraz właściciel i administratorzy lokalizacji. Przeglądający
  może go otworzyć, ale nie zmienić.
- Faktura, która jest jeszcze odczytywana, to **szkic**: **Dokończ zapisywanie** albo **Usuń
  szkic**.

## Z zapasu

Gdy w lokalizacji włączone są Zapasy, pozycja serwisu może wskazać materiał z tej samej lokalizacji:
filtr oleju z półki.

- Zapisanie odejmuje ilość z pozycji (1, gdy ilość jest pusta) od stanu materiału.
- Kept nie pozwala zabrać więcej, niż zostało.
- Edycja pozycji, jej usunięcie, usunięcie serwisu albo cofnięcie którejkolwiek z tych rzeczy
  przywraca właściwy stan.
- Faktura, która jest jeszcze odczytywana, niczego nie zabiera, dopóki jej nie zapiszesz.

**Historia** materiału pokazuje zużycie z linkiem do serwisu.

Asystent i klienty MCP mogą zapisać serwis w ten sam sposób („zużyto 4,5 litra oleju silnikowego”).
Karta potwierdzenia asystenta pokazuje każdą pozycję **Z zapasu**, zanim cokolwiek się zmieni.

## Harmonogramy

Harmonogram to przypomnienie, żeby coś powtórzyć, według daty albo odczytu.

- **Dodaj harmonogramy startowe** dodaje typowe: wymianę oleju, rotację opon, płyn hamulcowy, filtr
  powietrza.
- **Jednorazowy** (data, bez powtarzania) jest wykonany, gdy go wykonasz. Znika z terminów i
  zaległości, a **Harmonogramy** pokazują go jako **Wykonane** z dniem. Cofnij wykonanie albo usuń
  ten serwis, a znów będzie miał termin.
- Harmonogramy z terminem i po terminie pojawiają się w sekcji **Wymaga uwagi** na ekranie
  **Start**, w kanale kalendarza i w centrum powiadomień. Zobacz przypomnienia i powiadomienia.
- **Dodanie harmonogramu można cofnąć** przez 7 dni, dopóki nie zostanie zmieniony ani wykonany.
  [Połączona aplikacja lub token osobisty](/pl/users/mcp-clients/) też dodaje i zmienia
  harmonogramy: narzędzia `create_schedule` i `update_schedule` albo `POST /api/v1/schedules` i
  `PATCH /api/v1/schedules/{id}` (z `If-Match` z `rowVersion` z listy). `active: false` wyłącza
  harmonogram; żadne z nich go nie usuwa, z tym wyjątkiem, że aplikacja lub token może cofnąć własne
  dodanie, dopóki nic go od tego czasu nie dotknęło.

## Paliwo (wariant Pełny)

W wariancie Pełny karta **Paliwo** zapisuje każde tankowanie. Formularz pyta o **ilość** (w Twojej
jednostce: litry, galony albo ładowanie w kWh dla auta elektrycznego) i **koszt**; cena za jednostkę
jest z nich wyliczana, nie wpisywana. Są w nim też data i godzina, **Do pełna** albo **Częściowe**,
przebieg (opcjonalny, sprawdzany z odczytami przed nim i po nim), zdjęcie licznika przebiegu,
paragon z dystrybutora, notatka i stacja – nowa stacja trafia do Twoich sprzedawców przy zapisaniu.
**Pominięto poprzednie tankowanie** oznacza lukę, żeby zużycie się zgadzało: zużycie liczy się od
jednego tankowania do pełna do następnego i pokazuje się znowu po dwóch tankowaniach do pełna z
odczytami przebiegu.

Każde tankowanie na liście ma **Edytuj** i **Usuń** (na telefonie w menu **Więcej**), dla osoby,
która je zapisała, oraz dla właściciela i administratorów lokalizacji:

- **Edytuj** otwiera ten sam formularz, wypełniony. Zapisanie zmienia tylko zmienione pola i
  proponuje **Cofnij**. Przebieg można poprawić, ale nie wyczyścić; jego zdjęcie zostaje bez zmian.
- **Usuń** najpierw pyta, potem proponuje **Cofnij**. Odczyt przebiegu z tego tankowania znika razem
  z nim.

Asystent i klienty MCP mogą zapisać tankowanie w ten sam sposób (`log_fuel`): ze stacją, czasem,
pominiętym tankowaniem i notatką.

## Jednostki

- **Licznik przebiegu**: licznik przebiegu nowego pojazdu liczy w **km** albo w **mi**, gdy Twoje
  ustawienie **Jednostki** (Ustawienia → Ja → Wyświetlanie) to **Imperialne**. Licznik agregatu
  liczy godziny.
- **Zmień jednostkę**: właściciele i administratorzy znajdą to na karcie licznika przebiegu w
  podsumowaniu oraz przy liczniku na stronie przedmiotu. Licznik przebiegu przechodzi między km a mi
  na jeden z dwóch sposobów:
  - **Tylko zmień nazwę**: odczyty od zawsze były w nowej jednostce. Każda wartość zostaje bez zmian.
  - **Przelicz odczyty**: każdy odczyt (także te czekające na sprawdzenie), przesunięcie po wymianie
    licznika, dzienny limit i harmonogramy oparte na liczniku przebiegu (co ile km, wyprzedzenie
    przypomnienia, odczyt, od którego liczą, i odłożenie do odczytu) są przeliczane według
    1 mi = 1,609344 km, z dokładnością do tysięcznych.

  Przed zapisaniem Kept pokazuje, ile odczytów się zmieni, oraz ostatni odczyt przed zmianą i po
  niej. Zmiana trafia do historii pojazdu jako **Zmieniono jednostkę licznika**, a komunikat po niej
  proponuje **Cofnij**, które dokładnie przywraca każdą wartość. Cofnięcie jest odrzucane, z
  wyjaśnieniem, gdy na liczniku coś się od tego czasu zmieniło: odczyt zapisany, zachowany lub
  edytowany albo zmieniony harmonogram. Licznik godzin albo własny licznik można tylko przemianować.
- **Odczyty i ilości paliwa** są zapisywane tak, jak je wpisano. Tylko **Przelicz odczyty** zmienia
  odczyt i można to cofnąć. Ilości paliwa (litry, galony, kWh) nigdy nie są przeliczane.
- **Zużycie paliwa** idzie za Twoim ustawieniem **Jednostki**, niezależnie od tego, w czym liczy
  licznik przebiegu: **L/100 km** albo **kWh/100 km** dla ładowania w systemie metrycznym; **mpg**
  (galony amerykańskie) albo **mi/kWh** w imperialnym. Na liczniku godzin jest na godzinę, w
  jednostce, którą wpisano. PDF raportu historii idzie za ustawieniem osoby, która go tworzy.
- **Zdjęcie deski rozdzielczej w innej jednostce**: gdy zdjęcie pokazuje mile, a licznik przebiegu
  liczy km, albo odwrotnie, odczyt czeka w Odebranych, jak każdy odczyt ze zdjęcia. Jego karta mówi,
  co pokazało zdjęcie, i podaje wartość w jednostce licznika z przyciskiem, żeby jej użyć. Nic nie
  jest przeliczane, dopóki nie wybierzesz.

## Koszty

Karta **Koszty** pojazdu pokazuje jego koszty paliwa, serwisów i opłat. **Statystyki**
pokazują te same liczby dla wszystkich Twoich pojazdów w sekcji **Koszty pojazdów**.

## Odczyt dowodu rejestracyjnego

W trybie Etykieta przycisk **Odczytaj dowód** odczytuje dowód rejestracyjny: VIN, numer
rejestracyjny i datę ważności.

## Raport historii

**Raport historii** tworzy PDF za wybrany okres: historię przebiegu ze zdjęciami dowodowymi, serwisy
z fakturami, paliwo i dokumenty, a koszty tylko tam, gdzie widzisz kwoty.

## Powiązane

- [Codzienne użytkowanie](/pl/users/everyday-use/) – szerszy obraz.
- [Inwentaryzacje i spisy z natury](/pl/users/counts/) – materiały śledzone w zapasie.
- [Dostawcy AI](/pl/users/ai-providers/) – odczytywanie faktur i dowodów.
