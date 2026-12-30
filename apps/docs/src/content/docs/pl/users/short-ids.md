---
title: Krótkie identyfikatory i etykiety
description: "Sześcioznakowe identyfikatory, drukowanie etykiet na arkuszach, rolkach i taśmie do drukarek etykiet, co skaner robi z każdym odczytanym kodem, skanowanie kodu bez kodu QR i który kod Kept przechowuje gdzie."
---

Gdy nowy przedmiot trafia na serwer, dostaje krótki identyfikator: sześć liter i cyfr, np. `7KQ-4MZ`,
nigdy nie używany ponownie. Do tego czasu widać przy nim **Czeka na ID**. Etykieta ma identyfikator
zapisany tekstem, a na każdym nośniku oprócz wąskiej taśmy do drukarek etykiet także w kodzie QR,
który otwiera przedmiot. Etykieta zachowuje swój kod na zawsze, więc zgubioną drukuje się ponownie
z tym samym kodem.

Listy, wyniki wyszukiwania i paleta ⌘K pokazują przedmiot po nazwie. Jego kod pojawia się tam jako
bursztynowa taśma dopiero wtedy, gdy przedmiot ma wydrukowaną etykietę: etykietę potwierdzoną
pytaniem **Wydrukowano poprawnie?** albo przypisaną do niego pustą etykietę. Liczy się też arkusz
zawartości pudełka przeprowadzkowego, gdy zostanie potwierdzony w ten sam sposób
([Przeprowadzka](/pl/users/moving/)). Bursztynowy kolor znaczy „ten ma etykietę”. Na swojej stronie
przedmiot lub miejsce bez wydrukowanej etykiety pokazuje kod małym, szarym drukiem, za resztą;
z etykietą pokazuje taśmę. Przedmiot z kilkoma etykietami (np. z przypisaną pustą etykietą)
pokazuje kod tej, która została wydrukowana ostatnio. Wyszukiwanie i skaner znajdują przedmiot po
każdym z jego kodów.

## Drukowanie

**Drukowanie** (Etykiety w menu albo **Etykieta** na stronie przedmiotu): wybierz, co drukujesz
(zaznaczenie, **Utwórz etykiety dla wszystkiego bez wydruku** w lokalizacji lub miejscu albo
**Pusty arkusz**), wybierz **Nośnik etykiet**, wskaż, od którego pola zacząć na częściowo zużytym
arkuszu, i drukuj z przeglądarki. **Podgląd arkusza** to sam wydruk, tylko mniejszy: te same kody
QR, nazwy i miejsca, podzielone na te same wiersze. Nazwa nigdy nie jest ucinana: długa zawija się
i jej czcionka maleje, a taka, która nadal się nie mieści, trafia na listę przed drukowaniem, z
linkiem do zmiany nazwy. Strona ma rozmiar papieru arkusza i nie ma marginesów, więc domyślne
ustawienia okna drukowania (skala 100%) umieszczają każdą etykietę w jej polu.

Nośniki etykiet (gdy w Ustawienia → Ja → Wyświetlanie opcja **Jednostki** ma wartość
**Imperialne**, lista pokazuje te rozmiary w calach, z dokładnością do dwóch miejsc po przecinku:
etykiety arkusza Letter mają 2,63 × 1 in; wydruk jest w obu przypadkach taki sam):

| Nośnik | Rozmiar | Każda etykieta |
|---|---|---|
| Arkusz A4, 24 etykiety | 70 × 37 mm, 3 × 8 | Kod QR, krótki identyfikator, nazwa i miejsce |
| Arkusz A4, 65 etykiet | 38 × 21 mm, 5 × 13 | Kod QR i krótki identyfikator |
| Arkusz Letter, 30 etykiet (układ Avery 5160) | 67 × 25 mm, 3 × 10 | Kod QR, krótki identyfikator, nazwa i miejsce |
| Rolki do drukarek etykiet | 50 × 30, 40 × 30 i 62 × 29 mm | Kod QR, krótki identyfikator, nazwa i miejsce |
| Taśma do drukarek etykiet, 9 i 12 mm (Brother TZe i podobne) | długość 40 i 50 mm | Krótki identyfikator dużą czcionką i nazwa. Bez kodu QR |
| Taśma do drukarek etykiet, 18 i 24 mm | długość 50 i 60 mm | Kod QR, krótki identyfikator dużą czcionką i nazwa |

Rolki i taśma drukują jedną etykietę na stronę, w rozmiarze etykiety: w oknie drukowania wybierz
swoją drukarkę etykiet i ten rozmiar. Dla aplikacji drukarki etykiet, która przyjmuje obrazy,
**Udostępnij jako obrazy** tworzy jeden plik PNG na etykietę. Na wąskiej taśmie nie ma miejsca na
kod QR, który dałoby się zeskanować, więc zamiast niego jest duży krótki identyfikator: skaner
odczytuje go z tekstu ([Skanowanie etykiety bez kodu
QR](#skanowanie-etykiety-bez-kodu-qr)).

Lokalizacja może wysyłać każdą etykietę do własnej usługi zamiast do okna drukowania przeglądarki: zobacz [Webhook etykiet](/pl/users/label-webhook/).

**Kod QR zawiera**, pod nośnikiem w przypadku nośników z kodem QR: **Link** (domyślnie), który
otworzy aparat każdego telefonu, albo **Tylko kod**: sam krótki identyfikator, czyli dużo mniejszy
kod QR, który łatwiej się drukuje i skanuje na małych etykietach. Etykietę z samym kodem odczytuje
tylko skaner Kept; aparat telefonu pokaże sam tekst. Etykiety obu rodzajów nadal działają, a wybór
jest zapamiętywany w tej przeglądarce, tak jak nośnik.

**Drukuj miejsce na etykiecie**, domyślnie włączone: miejsce pod nazwą na każdej etykiecie, np. „Garaż › Półka
2”. Odznacz je dla przedmiotów, które się przemieszczają, żeby żadna etykieta nie pokazywała
starego miejsca: nazwa dostaje wtedy więcej miejsca, a zeskanowanie etykiety pokaże, gdzie
przedmiot jest teraz. Wybór jest zapamiętywany w tej przeglądarce, tak jak nośnik, a widok wydruku
ma to samo pole wyboru, więc możesz go zmienić, gdy drukujesz serię ponownie albo otwierasz ją w
innej przeglądarce. Już wydrukowane etykiety się nie zmieniają. [Webhook
etykiet](/pl/users/label-webhook/) zawsze wysyła miejsce, niezależnie od ustawienia
**Drukuj miejsce na etykiecie**; to szablon odbiorcy decyduje, czy je wydrukować.

### Własne arkusze

Arkusz, którego nie ma na liście, dostaje własny szablon: Ustawienia → Konto → **Etykiety** →
**Nowy szablon arkusza** (albo **Twoje własne arkusze i drukarki** pod nośnikami). Wpisz rozmiar
strony, liczbę kolumn i wierszy, szerokość i wysokość etykiety, odstęp w poziomie i w pionie oraz
cztery marginesy, z opakowania albo z szablonu producenta; **Zacznij od** wypełnia je danymi
wbudowanego arkusza do dopasowania. Lewa i prawa strona to strony samego papieru w każdym języku.
Rozmiary są zgodne z ustawieniem **Jednostki**: mm albo cale.

Te liczby mówią więcej, niż potrzeba do układu (lewy margines + etykiety + odstępy + prawy margines
to szerokość strony), więc Kept sprawdza w trakcie wpisywania, czy się sumują, i podaje, o ile się
nie zgadzają w poziomie lub w pionie. Nigdy nie zmienia żadnej liczby, żeby wszystko pasowało.
Producenci zaokrąglają swoje wymiary, więc pół milimetra na oś przechodzi. **Podgląd** obok
formularza rysuje stronę i etykiety z tych samych liczb. Arkusz mieści najwyżej 200 etykiet.

Zapisane szablony pojawiają się na liście **Nośnik etykiet** obok wbudowanych nośników, w każdej
lokalizacji konta. **Kopiuj** zaczyna nowy szablon na podstawie istniejącego. Zawartość etykiety
zależy od jej rozmiaru: etykieta mniejsza niż 15 mm z którejś strony drukuje
**tylko krótki identyfikator**, jak wąska taśma, bo tak mały kod QR nie dałby się zeskanować;
poniżej 25 mm wysokości lub 45 mm szerokości – kod QR i krótki identyfikator; większa – także nazwę
i miejsce. Właściciele, administratorzy i członkowie tworzą i zmieniają szablony; właściciele i
administratorzy je usuwają. Seria utworzona na szablonie, który został potem usunięty, drukuje się
ponownie na domyślnym arkuszu, a strona wydruku o tym informuje.

### Kalibracja drukarki

Niektóre drukarki podają papier lekko krzywo, więc każda etykieta ląduje milimetr lub dwa obok
swojego pola. **Drukarka** (Ustawienia → Konto → **Etykiety** → **Nowa drukarka**) przechowuje
poprawkę: **Przesunięcie w poziomie** i **Przesunięcie w pionie** w mm (większa wartość przesuwa
wydruk w prawo lub w dół) oraz, tylko w razie potrzeby, **Skala w poziomie** i **Skala w pionie**
w procentach. Poprawka należy do drukarki, a nie do arkusza: wybierz ją w polu **Drukarka** na
stronie wydruku, a przesunie każdy arkusz na niej drukowany. Wybór jest zapamiętywany w tej
przeglądarce.

Żeby znaleźć wartości, użyj **Drukuj stronę testową** na zwykłym papierze w skali 100%: strona
rysuje obrys każdego pola i krzyżyk w jego środku, z linijką 100 mm w poziomie i drugą w pionie.
Przyłóż ją do arkusza etykiet pod światło i sprawdź, jak daleko krzyżyki są od środka etykiet:
jeśli drukują się 1 mm za bardzo w prawo, wpisz −1 mm w poziomie. Jeśli linijka 100 mm ma 99 mm,
wpisz 101%. Wydrukuj stronę testową jeszcze raz, żeby sprawdzić.

### Po wydrukowaniu

Potem pytanie **Wydrukowano poprawnie?** dotyczy właśnie wydrukowanej serii i zapisuje
odpowiedź; od tej chwili te przedmioty i miejsca pokazują bursztynową taśmę. **Ostatnie serie**
pokazują, co zawiera każda seria, kiedy i gdzie powstała i czy się wydrukowała; serię jeszcze
niepotwierdzoną można tam oznaczyć jako **Wydrukowano poprawnie** albo **Niewydrukowane**, a
drukuje się ponownie z tymi samymi kodami. Gdy drukujesz te same rzeczy jeszcze raz, a ich arkusz
nie jest potwierdzony, Kept proponuje ten arkusz zamiast nowego. Przedmiotów, które wciąż czekają
na ID, nie da się jeszcze wydrukować.

## Skanowanie

**Skanuj** na ekranie Start i w wyszukiwaniu otwiera aparat. Na telefonie z więcej niż jednym
tylnym aparatem **Przełącz aparat** (przycisk z aparatem z boku podglądu) przełącza na następny:
jeśli mała etykieta nie chce się wyostrzyć, spróbuj innego. Telefon zapamiętuje wybrany aparat, a
[sesje skanowania](/pl/users/scanning-sessions/) też go używają. Jeśli następny aparat się nie
otworzy (zniknął albo okazuje się przednim), wraca zwykły tylny aparat i nic nie zostaje
zapamiętane.

| Skanujesz | Kept |
|---|---|
| Etykietę Kept czegoś, co widzisz | Otwiera to i oznacza jako widziane przed chwilą |
| Kod Kept wydrukowany bez kodu QR (wąska taśma) | Otwiera to, odczytując kod z tekstu, albo najpierw pyta **Czy to ten kod?**, gdy odczyt nie jest wyraźny ([niżej](#skanowanie-etykiety-bez-kodu-qr)) |
| Pustą etykietę | Proponuje **Nowe pudełko tutaj**, **Przypisz do istniejącego przedmiotu** albo **Przypisz do istniejącego miejsca** (pomieszczenia, półki lub miejsca) |
| Kod kreskowy produktu | Proponuje dodanie go jako nowego przedmiotu; gdy administrator włączy wyszukiwanie kodów kreskowych, nazwa pochodzi z Open Food Facts, Open Products Facts albo Open Beauty Facts |
| Numer seryjny lub numer inwentarzowy, który ma przedmiot | Otwiera ten przedmiot |
| Kod kreskowy, który ma przedmiot | Otwiera ten przedmiot; gdy ma go kilka przedmiotów, pyta, który |
| Kod, którego nic jeszcze nie ma | Podaje jego typ i proponuje dodanie go jako nowego przedmiotu, z kodem zapisanym jako kod kreskowy albo numer seryjny |
| Etykietę Homebox po [imporcie z Homebox](/pl/users/import-export/) | Otwiera zaimportowany przedmiot |
| Cokolwiek innego | Informuje, że to nie jest etykieta Kept |

Etykieta przypisana do miejsca pokazuje się na nim jako bursztynowa taśma, tak jak wydrukowana dla
niego. Przypisywanie działa offline: czeka na telefonie do synchronizacji, a jeśli inny telefon
przypisał tę samą etykietę wcześniej, dowiesz się, do czego. Przypisywać mogą członkowie,
administratorzy i właściciele; przeglądający nie mogą.

Pusta etykieta nie jest związana z lokalizacją, dla której wydrukowano jej arkusz: może trafić na
przedmiot lub miejsce w każdej lokalizacji, w której możesz przypisywać, więc jeden arkusz wystarcza
dla wszystkich. Od tej chwili należy do lokalizacji tego, na czym jest.

Żeby oznaczyć miejsce, na którym już jest naklejona pusta etykieta, otwórz to miejsce i wybierz
**Dodaj kod etykiety** (w sekcji **Zarządzaj**): otworzy się skaner, a zeskanowana pusta etykieta
zaproponuje najpierw to miejsce.

Etykieta zostaje z tym, na czym jest naklejona. Gdy [przegródki zostaną
scalone](/pl/users/locations/#scalanie-i-dzielenie-przegródek), etykiety scalonych przegródek
otwierają przegródkę powstałą ze scalenia; podział oddaje każdej jej etykietę. Gdy mebel zostanie
[obrócony](/pl/users/locations/#obracanie-mebli), każda przegródka zachowuje swoją etykietę,
niezależnie od tego, czy dostanie nowy numer.

Kody, które Kept odczytuje, i gdzie zapisuje je nowy przedmiot:

| Kod | Zwykle na | Kept zapisuje go jako |
|---|---|---|
| Kod QR | Etykiety Kept, etykiety Homebox | Etykietę |
| EAN-13, EAN-8, UPC-A, UPC-E | Produkty | Kod kreskowy |
| Code 128, Codabar | Etykiety sklepowe, inwentarzowe i biblioteczne | Kod kreskowy |
| ITF-14 | Kartony | Kod kreskowy, gdy jego cyfra kontrolna się zgadza; w przeciwnym razie wybierasz Ty |
| Code 39, Code 93 | Numery inwentarzowe, naklejki IT | Numer seryjny albo Kod kreskowy, jeśli go wybierzesz |
| Data Matrix | Elektronika, ładowarki, części | Kod GS1: jego GTIN jako kod kreskowy, a numer seryjny jako numer seryjny. Zwykły tekst: wybierasz Ty |
| PDF417, Aztec | Etykiety przesyłek, karty gwarancyjne, bilety | Wybierasz Ty; tekst za długi dla obu pól (64 znaki dla kodu kreskowego, 100 dla numeru seryjnego) nie jest zapisywany |

We wszystkich tych przypadkach wygrywa etykieta Kept. Numer seryjny jest dopasowywany dokładnie
tak, jak został zapisany, i tylko online: kopia offline na telefonie nie zawiera numerów
seryjnych. Kody GS1 wpisane z nawiasami, np. `(01)04006381333931(21)K7Q2X9`, są odczytywane tak
samo.

Zniszczona etykieta albo brak aparatu: **Wpisz kod**. Aparat w Dodawaniu też rozpoznaje etykiety
Kept i proponuje otwarcie tego pudełka albo dodawanie do niego.

### Skanowanie etykiety bez kodu QR

Etykieta bez kodu QR (wąska taśma) skanuje się po wydrukowanym krótkim identyfikatorze. Skieruj
**Skanuj** na kod tak, żeby zajmował mniej więcej jedną trzecią szerokości obrazu z aparatu, i
przytrzymaj chwilę nieruchomo: Kept odczyta sześć znaków z tekstu i otworzy przedmiot, tak jak z
kodu QR, a komunikat powie, jaki kod odczytał.

- **Na telefonie, także offline.** Odczyt odbywa się na telefonie; zdjęcie nigdzie nie jest
  wysyłane. Działa bez połączenia dla wszystkiego, co jest w kopii na telefonie.
- **Nigdy niewłaściwy przedmiot.** Kept otwiera kod tylko wtedy, gdy wyraźnie odczytał każdy znak, dwa
  razy z rzędu, a kod należy do Ciebie. Gdy nie ma pewności, pokazuje odczytany kod i to, co on
  otwiera, i pyta **Czy to ten kod?**, zanim go otworzy. Kod, który nie pasuje do żadnej z Twoich
  etykiet, niczego nie otwiera: **Skanuj ponownie** albo **Wpisz kod**.
- **Tylko wydruk z Kept.** Kept odczytuje krótki identyfikator w takiej postaci, w jakiej sam go
  drukuje, własnym krojem pisma. Kod wpisany ręcznie w drukarce etykiet, jej czcionką, może się nie
  odczytać: wpisz go wtedy.

Wydrukowane kody odczytuje tylko **Skanuj**. Sesje skanowania, sprawdzanie pudełek i aparat w
Dodawaniu odczytują tylko kody QR i kody kreskowe.

## Powiązane

- [Sesje skanowania](/pl/users/scanning-sessions/) – skanowanie całego pudełka naraz.
- [Tagi](/pl/users/tags/) – czym jeszcze jest przedmiot.
- [Codzienne użytkowanie](/pl/users/everyday-use/) – szerszy obraz.
