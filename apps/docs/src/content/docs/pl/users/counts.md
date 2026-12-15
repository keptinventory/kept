---
title: Inwentaryzacje i spisy z natury
description: Każda inwentaryzacja i każde sprawdzanie pudełka są zapisywane razem z tym, co znaleziono, czego brakowało i gdzie każdy przedmiot jest teraz. Policz miejsce razem z innymi, zaplanuj inwentaryzację co kilka miesięcy, porównaj z poprzednią i wyeksportuj CSV.
---

Inwentaryzacja zachowuje każdy wynik. **Inwentaryzacje** wypisują każdą inwentaryzację i każde
sprawdzanie pudełka w lokalizacji, od najnowszych, a strona inwentaryzacji pokazuje, co znalazła,
czego brakowało i gdzie każdy przedmiot jest teraz.

Otwórz ją przez **Więcej → Inwentaryzacje**, ze strony lokalizacji (**Inwentaryzacje**) albo ze
strony miejsca (**Poprzednie liczenia**). Po zapisaniu inwentaryzacji przycisk **Zobacz tę
inwentaryzację** ją otwiera.

## Lista inwentaryzacji

Wyszukuj po tym, co było liczone, i filtruj według rodzaju (inwentaryzacje, sprawdzanie pudełek),
miejsca, osoby liczącej, opcji **Były braki** i daty. Grupuj według miejsca, osoby albo miesiąca.
Lista jest podzielona na strony, a każdy filtr trafia do adresu, więc przefiltrowaną listę możesz
dodać do zakładek albo zapisać jako widok.

## Strona inwentaryzacji

- **Znaleziono: X z Y**, kiedy, ile to trwało, kto liczył (wszyscy, przy wspólnej inwentaryzacji)
  i kto ją zakończył.
- **Od poprzedniej inwentaryzacji** tego samego miejsca lub pudełka: „Nowe braki: 1, Znalezione
  ponownie: 0, 2 nowe przedmioty”, z linkiem do poprzedniej.
- Jej listy, w których każdy wiersz prowadzi do przedmiotu i pokazuje, gdzie jest teraz:

| Lista | Co oznacza |
|---|---|
| Znalezione | Odczytane podczas inwentaryzacji: oznaczone jako widziane |
| Brakuje | Na liście, nieodczytane i nieoznaczone jako „nie ma tu” |
| Znalezione gdzie indziej | Odczytane tutaj, ale według Kept było gdzie indziej, i tam zostało |
| Przeniesione tutaj | Znalezione gdzie indziej i przeniesione tutaj |
| Oznaczone jako „nie ma tu” | Wybrane w podsumowaniu |
| Pożyczone komuś, W naprawie, W koszu | Nigdy nie brakuje: są gdzie indziej z powodu, który Kept zna |
| Bez inwentaryzacji: Tylna półka | W obszarze, którego nikt nie policzył (patrz niżej) |

Przedmiot przeniesiony do kosza po inwentaryzacji nadal jest widoczny, z oznaczeniem **Data
przeniesienia do kosza**.

**Eksportuj CSV** zapisuje inwentaryzację jako arkusz: przedmiot, krótki identyfikator, gdzie
miał być, wynik, ile znaleziono z ilu i gdzie jest teraz.

Inwentaryzacje zapisane przed Kept 1.14 pokazują swoje sumy; nie zapisywały, czego brakowało ani
co było gdzie indziej.

## Nie „brakuje”, gdy jest powód

Przedmiot pożyczony komuś, w naprawie albo w koszu nigdy nie jest wypisywany jako brakujący.
Podsumowanie daje każdemu własną grupę, „U: Murdock (3)”, „W naprawie (1)”, i inwentaryzacja
tak je zachowuje.

## Niepoliczone i „Sprawdzone”

Inwentaryzacja miejsca, w którym są inne miejsca (albo całej lokalizacji), ma **obszary**: samo
miejsce i każde miejsce w środku. Obszar, w którym niczego nie odczytano, trafia do grupy **Niepoliczone**:
jego przedmioty są wypisane pod „Niepoliczone: Tylna półka”, a nie pod „Brakuje”. Jeśli
po sprawdzeniu tych przedmiotów naprawdę tam nie ma, stuknij **Sprawdzone**: trafią do „Brakuje”.

## Liczenie w sztukach

Przedmiot z ilością (6 puszek) liczy się w całości, gdy odczytana zostanie jego etykieta. Użyj
**−** i **+** w jego wierszu, żeby podać, ile sztuk znaleziono. Jeśli znaleziono mniej, wybierz dla niego
**Oznacz resztę jako „Nie ma tu”**: reszta zostaje wydzielona jako osobny wiersz, oznaczony jako
„nie ma tu”, tak jak przy sprawdzaniu pudełka. Cofnięcie łączy je z powrotem.

## Wspólna inwentaryzacja

Inwentaryzacja rozpoczęta z internetem jest wspólna. Każdy, kto otworzy inwentaryzację tego
samego miejsca, zobaczy **Inwentaryzacja w toku (prowadzi: Sam)** i przycisk **Dołącz**.
Dołączenie dodaje to, co odczytasz, do tej samej inwentaryzacji, a przy każdym odczycie widać, kto
go zrobił; podsumowanie pokazuje, co znaleźli inni, a ich obszary liczą się jako policzone. Każdy,
kto tam liczy, może ją zakończyć, a zakończenie wymaga połączenia. Inwentaryzacja, do której
dołączano przez kilka dni, zostaje otwarta, dopóki ktoś jej nie zakończy.

## Pokrycie etykietami

Ekran rozpoczęcia inwentaryzacji mówi, ile przedmiotów w danym miejscu ma etykiety („Etykiety ma
62% przedmiotów w tym miejscu”), z przyciskiem **Drukuj etykiety dla pozostałych**. Przedmiotu bez
etykiety nigdy nie brakuje: zaznacz go w podsumowaniu, jeśli był na miejscu.

## Planowane inwentaryzacje

Na stronie miejsca **Regularna inwentaryzacja** planuje inwentaryzację co 1 do 24 miesięcy. To
harmonogram miejsca, ze zwykłym przypomnieniem (tydzień wcześniej), terminem, stanem „po terminie”
i kafelkiem „Wymaga uwagi”. Inwentaryzacja tego miejsca (z miejscami w środku lub bez nich)
oznacza go jako wykonany; cofnięcie inwentaryzacji cofa też to. Żeby regularnie liczyć całą
lokalizację, zaplanuj to na jej najwyższym miejscu.

## Kto co może

| | Właściciel, administrator, członek | Przeglądający |
|---|---|---|
| Widzieć Inwentaryzacje, stronę inwentaryzacji, porównywać, eksportować CSV | ✓ | ✓ |
| Liczyć, dołączać do inwentaryzacji | ✓ | Sprawdzenie: nic nie jest zapisywane ani wypisywane |
| Planować inwentaryzację | ✓, gdy Harmonogramy są włączone | — |

## Wyłączanie inwentaryzacji

Inwentaryzacje to moduł, włączony w każdym wariancie. Właściciel lub administrator wyłącza go w
**Ustawienia lokalizacji → Co śledzić** (**Inwentaryzacje**). Gdy jest wyłączony w lokalizacji,
jej miejsca nie mają **Policz tutaj**, **Regularna inwentaryzacja** ani **Poprzednie liczenia**,
jej pudełka nie mają **Policz to pudełko**, jej pomieszczenia na mapie nie mają **Policz to
pomieszczenie**, a **Rozpocznij sesję** nie proponuje tam inwentaryzacji: zeskanowana tam do
liczenia etykieta miejsca albo pudełka mówi „Inwentaryzacje są tam wyłączone”. Strona lokalizacji
ma **Sprawdzanie pudełek** tam, gdzie miała **Inwentaryzacje**, a **Inwentaryzacje** w sekcji
Narzędzia zmieniają się w **Sprawdzanie pudełek**, gdy moduł jest wyłączony we wszystkich Twoich
lokalizacjach; obie pozycje otwierają listę sprawdzania pudełek. Zestawy nie mają **Sprawdź ten
zestaw**. Planowane inwentaryzacje przestają przypominać: można je wstrzymać, wznowić albo usunąć,
ale nie wykonać, odłożyć ani pominąć. **Sprawdzanie pudełka** zostaje, a lista Inwentaryzacje w
lokalizacji pokazuje tylko sprawdzania pudełek. Nic nie jest usuwane: po ponownym włączeniu każda
inwentaryzacja znowu tam jest.
