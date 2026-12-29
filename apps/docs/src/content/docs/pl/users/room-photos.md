---
title: Zdjęcia pomieszczeń
description: Sfotografuj pomieszczenie, szafkę albo półkę, a Kept wypisze, co w nich jest, jako szkice w Odebranych, każdy z własnym zdjęciem, i pominie to, co już ma.
---

**Pomieszczenie** to tryb dodawania, który pozwala szybko zapełnić Kept: zrób do pięciu zdjęć
pomieszczenia, szafki albo półki, a AI wypisze każdy przedmiot, który na nich widzi. Kept łączy ten
sam przedmiot widoczny na dwóch zdjęciach, pomija to, co już jest w Kept, a resztę wkłada do
Odebranych jako szkice, od razu przypisane do tego pomieszczenia, każdy z własnym zdjęciem wyciętym
z fotografii.

## Zanim zaczniesz

Tryb Pomieszczenie odczytuje zdjęcia przez AI, więc potrzebuje tego samego co inne dodawanie z AI:

- **Dodawanie z AI** włączone w lokalizacji (włącza je właściciel lub administrator w **Ustawienia
  lokalizacji → Co śledzić**) i dostawca AI, który odczytuje zdjęcia ([Dostawcy AI](/pl/users/ai-providers/)).
- Możesz edytować przedmioty w lokalizacji: członkowie, administratorzy i właściciele. Przeglądający
  nie widzą tego trybu.

Gdy tryb Pomieszczenie nie może działać, nie znika, tylko mówi dlaczego: dodawanie z AI jest
wyłączone w lokalizacji, nie skonfigurowano dostawcy, który odczytuje zdjęcia, albo limit wydatków
na AI jest na razie wyczerpany.

## Zrób zdjęcia

1. Otwórz **Dodawanie**, a potem na pasku trybów wybierz **Pomieszczenie**. Na stronie miejsca
   przycisk **Uzupełnij ze zdjęć** otwiera ten tryb od razu dla tego miejsca; na
   [mapie lokalizacji](/pl/users/location-map/) karta pomieszczenia ma przycisk **Sfotografuj to pomieszczenie**.
2. Sprawdź, dokąd trafią zdjęcia: pokazuje to etykietka miejsca na górze. Zdjęcia pomieszczenia
   trafiają do pomieszczenia, miejsca albo pudełka, nigdy do „Bez miejsca”.
3. Zrób od 1 do 5 zdjęć albo wybierz je przyciskiem **Galeria**. Stań w drzwiach i zrób jedno
   zdjęcie każdej ściany. Każde zdjęcie czeka na tacce, skąd możesz je usunąć.
4. Kliknij **Wyślij**. Bez internetu zdjęcia czekają w telefonie i wysyłają się, gdy połączenie
   wróci, jak przy każdym dodawaniu.

Etykiety Kept widoczne na zdjęciach są odczytywane w telefonie, zanim zdjęcia zostaną wysłane.
Przedmiot, którego etykieta jest widoczna, zostaje rozpoznany na pewno, gdziekolwiek jest w lokalizacji.

## Przejrzyj pomieszczenie

W Odebranych na początku partii z tego dodawania pojawia się jedna karta **Pomieszczenie**, a pod
nią szkice, które powstały:

- **Nowe przedmioty**: każdy to szkic w tym pomieszczeniu, z własnym zdjęciem, nazwą, marką,
  modelem, kolorem i typem uzupełnionymi tam, gdzie zdjęcie je pokazało. Akceptuj, edytuj albo
  usuwaj je jak każdy szkic albo kliknij **Zaakceptuj nazwy** dla całej partii. Szkic, który
  wygląda jak przedmiot, który już masz, jest oznaczony jako prawdopodobny duplikat.
- **Meble do przechowywania** (półki, regały, szafki, szafy, komody): przycisk **Dodaj jako
  miejsce** zamienia każdy z nich w miejsce w tym pomieszczeniu, żeby dało się w nim coś trzymać.
  Inne meble (sofa, łóżko, stół) są szkicami jak każdy przedmiot.
- **Już w Kept**: przedmioty ze zdjęć, które pomieszczenie już ma – po tej samej etykiecie, tej
  samej marce i modelu albo tej samej nazwie. Zaznacz je i kliknij **Oznacz jako widziane**.
  Przedmiot, którego etykietę odczytano, jest zaznaczony od początku.
- Każde zdjęcie mówi, co dało. „Nie udało się odczytać zdjęcia 3” znaczy, że to zdjęcie się nie
  udało, a pozostałe nadal się liczą; „Na tym zdjęciu było więcej; zrób zdjęcie z bliska” znaczy,
  że pokazało więcej, niż da się wypisać z jednego zdjęcia (60 przedmiotów).

Ludzie, zwierzęta i samo pomieszczenie (ściany, podłogi, okna, drzwi, elementy wyposażenia) nigdy
nie są wypisywane, a z żadnego zdjęcia nie jest wycinana osoba.

**Gotowe** zamyka kartę. **Usuń** usuwa zdjęcia. Gdy żadnego zdjęcia nie udało się odczytać,
**Spróbuj ponownie** odczytuje je jeszcze raz. Przed kliknięciem **Gotowe** możesz wybrać
**Zachowaj jako główne** przy jednym zdjęciu: zostanie ono przy pomieszczeniu (albo pudełku) jako
zdjęcie główne, nawet tam, gdzie pełne zdjęcia są usuwane. Gdy lokalizacja usuwa zdjęcia
pomieszczeń, zachować jedno mogą tylko właściciele i administratorzy.

### Na mapie

Gdy pomieszczenie jest narysowane na [mapie lokalizacji](/pl/users/location-map/), każdy
zaakceptowany przedmiot trafia na wolne miejsce na podłodze pomieszczenia, z kształtem odgadniętym
z typu i nazwy. Gdy następnym razem klikniesz **Zmień układ**, mapa wypisze to, co rozmieścił
Kept, więc przesuniesz każdy przedmiot tam, gdzie naprawdę stoi. Kept, rozmieszczając przedmioty,
nigdy nie przeszkadza komuś, kto w tym samym czasie układa mapę.

## Ile to kosztuje

Każde zdjęcie to jeden odczyt AI, a dodawanie z więcej niż jednym zdjęciem dokłada jedno krótkie
wywołanie, tylko tekstowe, które łączy to, co zdjęcia mają wspólnego. Przed wysłaniem tacka pokazuje
górną granicę, np. „Około 3 zdjęć, tokeny: do ~38 000, Groq”: zdjęcie, instrukcje i najdłuższa
odpowiedź, na jaką Kept pozwala, dla każdego zdjęcia; krótsza odpowiedź kosztuje mniej. Model,
który myśli przed odpowiedzią, nalicza jeszcze swoje myślenie.

Odczytywanie pomieszczeń liczy się do tych samych budżetów i limitów co inne odczytywanie zdjęć.
Gdy limit zostanie osiągnięty, karta mówi „Czeka do …: wyczerpano limit wydatków na AI”, a zdjęcia
zostaną odczytane, gdy AI znów zacznie działać. Każde wywołanie widać w **Zużycie AI** jako
**Zdjęcie pomieszczenia** albo **Połączone zdjęcia pomieszczenia**.

## Prywatność

- Dostawca dostaje to samo co przy każdym dodawaniu: kopię każdego zdjęcia bez danych o
  położeniu i aparacie, stałe instrukcje, języki lokalizacji i nazwy twoich typów.
- **Pełne zdjęcia pomieszczenia są usuwane, gdy zamkniesz kartę pomieszczenia** („Gotowe” lub
  „Usuń”), oprócz jednego, które zachowasz jako zdjęcie główne. Każdy szkic zachowuje tylko
  swoje wycięte zdjęcie.
- **Dopóki karta pomieszczenia jest otwarta, jej zdjęcia widzą tylko osoby, które ją
  przeglądają**: właściciele, administratorzy i członkowie lokalizacji. Przeglądający nie widzą ich
  na stronie pomieszczenia ani pudełka, w wyszukiwaniu ani w telefonie; nie widzi ich też token API
  tylko do odczytu, połączenie MCP tylko do odczytu ani link do udostępniania. Dopóki zdjęcie
  pomieszczenia czeka na przejrzenie, nigdy nie jest zdjęciem głównym pudełka.
- Żeby zamiast tego zachować pełne zdjęcia, właściciel lub administrator włącza **Zachowuj zdjęcia
  pomieszczeń po przejrzeniu** w **Ustawienia lokalizacji → Ogólne**. Po kliknięciu **Gotowe**
  zostają na stronie pomieszczenia jako zwykłe zdjęcia, widoczne dla każdego, kto widzi lokalizację.

## W Try Kept

[Try Kept](/pl/try/kept/) nie ma aparatu i nie uruchamia AI: tryb Pomieszczenie oferuje **Użyj
przykładowego zdjęcia**, czyli ilustrację pomieszczenia, a każde zdjęcie pomieszczenia daje te same
przykładowe wyniki, więc zobaczysz kartę Pomieszczenie, szkice i meble bez dostawcy. Tam, gdzie
prawdziwa instalacja pokazuje koszt, tacka mówi „w wersji demonstracyjnej AI nie działa”.
