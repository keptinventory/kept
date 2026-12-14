---
title: Sesje skanowania
description: Policz pomieszczenie, spakuj pudełka albo przenieś przedmioty, przechodząc z otwartym aparatem obok ich etykiet. Każda etykieta w kadrze jest odczytywana raz, z internetem lub bez, a nic się nie zmienia, dopóki nie skończysz.
---

**Sesja skanowania** trzyma aparat otwarty, gdy chodzisz. Każda etykieta Kept w kadrze jest
odczytywana, kilka naraz, i liczona tylko raz. Do czego służy:

- **Inwentaryzacja** pomieszczenia, półki, pudełka albo całej lokalizacji: to, co zeskanujesz,
  zostaje oznaczone jako widziane, a podsumowanie pokazuje, czego brakuje i co znalazło się gdzie
  indziej.
- **Spakuj do** pudełek: wszystko, co zeskanujesz, trafia do bieżącego pudełka. Zeskanuj następne
  pudełko, żeby się przełączyć.
- **Przenieś do** miejsca albo pudełka: wszystko, co zeskanujesz, przenosi się tam.

Sesja mieści do 5000 etykiet i działa bez zasięgu, gdy telefon raz otworzy sesję z internetem:
ekran jest pobierany przy pierwszym użyciu, a potem zostaje w telefonie.

Sesja odczytuje kody QR i kody kreskowe. Etykietę bez kodu QR (wąską taśmę z drukarki etykiet)
otwierasz zamiast tego po jednej w **Skanuj**, po wydrukowanym krótkim identyfikatorze
([skanowanie etykiety bez kodu QR](/pl/users/short-ids/#skanowanie-etykiety-bez-kodu-qr)).

## Rozpocznij sesję

- **Skanuj → Rozpocznij sesję**, a potem wybierz, co zrobić i gdzie.
- Na stronie miejsca: **Policz tutaj**.
- W menu pudełka: **Policz to pudełko** albo **Pakuj do tego pudełka**.
- Na stronie przeprowadzki: **Pakuj pudełka**.
- Na karcie pomieszczenia na mapie: **Policz to pomieszczenie**.

Jeśli miejsce nie jest jeszcze wybrane, wybierz je z listy albo stuknij **Zeskanuj jego etykietę**.

Przy inwentaryzacji miejsca opcja **Uwzględnij miejsca w środku** jest domyślnie włączona. Włącz
**Zeskanowane pudełko liczy też swoją zawartość**, gdy liczysz pudełka bez ich otwierania.

## W trakcie skanowania

| Skanujesz | Inwentaryzacja | Spakuj do, Przenieś do |
|---|---|---|
| Przedmiot z listy | Znaleziony, zielony, licznik rośnie | Dodany, zielony |
| Tę samą etykietę jeszcze raz | Ciche potwierdzenie, bez liczenia | Tak samo |
| Przedmiot z innego miejsca w tej lokalizacji | Bursztynowy: **Znalezione gdzie indziej**, z miejscem, w którym powinien być | Dodany |
| Przedmiot z innej lokalizacji | Bursztynowy, z nazwą lokalizacji | Dodany, jeśli możesz edytować obie |
| Przedmiot z lokalizacji, którą tylko przeglądasz | Szary: **Tutaj tylko do odczytu** | Szary, niedodany |
| Etykietę miejsca | Kept proponuje policzyć je z jego własnej strony | Odrzucona: pomieszczenia nie można przenieść |
| Pustą etykietę albo kod na kilku przedmiotach | Zachowana do podsumowania | Tak samo |
| Kod kreskowy produktu | Dopasowany do przedmiotu, który go ma | Tak samo |
| Numer seryjny albo numer inwentarzowy (Data Matrix, Code 39…) | Dopasowany do przedmiotu, który go ma, z internetem | Tak samo |
| Kod, którego ten telefon nie zna, bez internetu | **Do sprawdzenia później** | Tak samo |

Przy inwentaryzacji licznik pokazuje „312 z 340”. Każdy odczyt odtwarza krótki dźwięk i rysuje
ramkę na etykiecie: zieloną dla nowego znaleziska, bursztynową dla przedmiotu z innego miejsca,
szarą dla wszystkiego innego.

- **Cofnij ostatni odczyt** wycofuje ostatni odczyt.
- **Wstrzymaj** wyłącza aparat. Minuta bez odczytów też go wstrzymuje.
- **Miejsce docelowe** (Spakuj do, Przenieś do): stuknij je, a potem zeskanuj następne pudełko
  albo miejsce.
- **Skanery kodów kreskowych na USB lub Bluetooth** działają na tym samym ekranie: to, co wpiszą,
  jest odczytywane jak etykieta.
- **Latarka** pojawia się w telefonach, które ją mają (Android).

Zamknij aplikację, odśwież ją albo pozwól, żeby padła bateria: sesja zostaje w telefonie.
**Skanuj → Wznów sesję** podejmuje ją od miejsca, w którym została przerwana.

## Zakończ i zapisz

**Zakończ** pokazuje podsumowanie. Na razie nic się nie zmieniło.

- **Znalezione**: oznaczone jako widziane, z godziną odczytu każdej etykiety.
- **Brakuje**: domyślnie zostają bez zmian. Wybierz **Oznacz jako „Nie ma tu”** przy każdym albo
  **Oznacz wszystkie jako „Nie ma tu”**.
- **Bez etykiety**: przedmioty z listy, które nie mają etykiety. Zaznacz te, które są na miejscu.
- **Znalezione gdzie indziej** i **W innej lokalizacji**: zostają bez zmian albo **Przenieś tutaj**.
- **Niedopasowane**: puste etykiety i kody, które pasują do kilku przedmiotów. Każda pusta etykieta
  ma przycisk **Przypisz**: nowe pudełko, istniejący przedmiot albo istniejące miejsce. Naklej puste
  etykiety na półki i drzwi, zeskanuj je wszystkie w jednym obchodzie, a potem przypisz je tutaj.

Inwentaryzacja wypisuje też to, co jest pożyczone komuś albo w naprawie (nigdy jako brak), oraz
to, co jest w miejscu w środku, którego nikt nie policzył (**Niepoliczone**, dopóki nie stukniesz
**Sprawdzone**). Przedmiot liczony w sztukach ma w swoim wierszu **−** i **+**. Każdy wynik jest
zachowywany: zobacz [Inwentaryzacje](/pl/users/counts/).

**Zapisz** wysyła sesję. Bez internetu czeka w telefonie i zapisuje się, gdy połączenie wróci.
Sesja to jeden wpis w sekcji **Aktywność**, „Policzono: Garaż (312 z 340)”, z przyciskiem **Cofnij**
dostępnym przez 7 dni. Cofnięcie przywraca każdą datę widzenia, każde „nie ma tu” i każde przeniesienie, chyba że
od tego czasu coś się zmieniło.

Przedmiot przeniesiony do kosza w trakcie obchodu jest pomijany przy zapisie, a podsumowanie po
zapisaniu mówi, ilu takich było.

## Kto co może

| | Właściciel, administrator, członek | Przeglądający |
|---|---|---|
| Inwentaryzacja | Zapisywana | Sprawdzenie: ten sam ekran i sumy, nic nie jest zapisywane |
| Spakuj do, Przenieś do | Tam, gdzie możesz edytować i przedmiot, i miejsce docelowe | Niedostępne |

Jeśli Twoja rola zmieni się w trakcie obchodu i nie możesz już tam edytować, zapis zostanie
odrzucony, a sesja zostanie w telefonie razem z podsumowaniem.

## Ograniczenia na iPhonie

- Bez wibracji: aplikacje webowe nie mogą wibrować na iPhonie. Każdy odczyt sygnalizują dźwięk i
  kolorowa ramka.
- Ekran może się przyciemniać w zainstalowanej aplikacji: przy dużej inwentaryzacji nie pozwól mu
  się wygasić w **Ustawienia → Ekran i jasność → Autoblokada**.
- Na starszych iPhone'ach odczyt może być wolniejszy. Trzymaj telefon trochę dalej od ciasno
  ułożonych etykiet, żeby kilka zmieściło się w kadrze.
- Brak sterowania latarką z poziomu przeglądarki.
