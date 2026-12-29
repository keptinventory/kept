---
title: Połącz klienta AI (MCP)
description: Połącz Claude Desktop albo innego agenta AI z serwerem MCP (Model Context Protocol) w Kept, tokenem osobistym albo przez OAuth.
---

Kept uruchamia serwer [MCP](https://modelcontextprotocol.io/) pod adresem Twojego Kept z dopiskiem
`/mcp`, na przykład `https://kept.example.org/mcp`. Aplikacja AI, która obsługuje MCP, odpowie wtedy
na pytanie „gdzie jest wiertarka?” na podstawie Twojego inwentarza, a jeśli jej pozwolisz, będzie też
dodawać, przenosić i zmieniać przedmioty.

![Claude Code połączony z Kept: „Add my TV to the Living room: Samsung QE55Q80C, serial number 0B7H3CJT500123” i odpowiedź Claude, że telewizor jest w Kept w Home › Living room](../../../../assets/screens/claude-mcp-light.webp)

Ta strona dotyczy aplikacji spoza Kept. Wbudowany asystent Kept korzysta z tych samych narzędzi i jest
opisany w [Dostawcach AI](/pl/users/ai-providers/). Jak serwer działa od środka, opisuje strona
[Serwer MCP](/developers/mcp/).

Aplikację możesz połączyć na dwa sposoby:

- **Token osobisty**: każdy klient MCP, w którym da się ustawić adres serwera i nagłówek
  `Authorization`.
- **Konektor (OAuth)**: aplikacja przekierowuje Cię do Kept, gdzie się logujesz i wybierasz, co może
  robić. Wymaga to Kept pod adresem `https`, do którego aplikacja ma dostęp.

:::note[Jeszcze niesprawdzone w samych aplikacjach]
Testy Kept łączą klienta MCP na oba sposoby. Sprawdzenie w samych claude.ai, ChatGPT i Claude Desktop
wciąż czeka, więc nie wiadomo jeszcze na pewno, które z nich połączą się jako konektory.
:::

## Zanim zaczniesz

- **Włącz „Podłącz ChatGPT lub Claude” w każdej lokalizacji, do której aplikacja ma mieć dostęp.**
  Znajdziesz to w sekcji **Ustawienia lokalizacji → Co śledzić**; jest włączone tylko w wariancie **Pełny**.
  Zmieniają to właściciel i administratorzy. W lokalizacji, w której jest wyłączone, token ani konektor
  do niczego nie sięgną.
- **Kept tworzy tokeny tylko przez `https`.** Ustawienia → Połączenia nie utworzą tokenu, gdy
  `KEPT_PUBLIC_URL` to zwykłe `http`. Nie ma ustawienia, które by to wyłączało. Zobacz
  [HTTPS](/pl/install/https/). W sieci domowej przez `http` osoba, która prowadzi serwer, może utworzyć
  token na serwerze: [`kept admin token create`](/pl/admin/cli/#token-wydany-na-serwerze).

## Utwórz token osobisty

Otwórz **Ustawienia → Połączenia** i wybierz **Nowy token**.

| Pole | Co wpisać |
|---|---|
| **Nazwa** | Gdzie go użyjesz: „Claude Desktop, mój laptop”. |
| **Lokalizacje** | Jedna jest już zaznaczona. Dodaj kolejną tylko wtedy, gdy aplikacja potrzebuje obu. |
| **Co może robić** | **Tylko odczyt**: wyszukuje przedmioty i czyta to, co zapisane. **Odczyt i zmiany**: może też je dodawać, przenosić i zmieniać. Żaden nie może usuwać ani widzieć pól tajnych. |
| **Data ważności** | Data albo puste pole, jeśli token ma działać, dopóki go nie unieważnisz. Wygasa z końcem tego dnia. |

Potem kliknij **Utwórz token**. Token nigdy nie może więcej niż Ty: tam, gdzie jesteś
przeglądającym, może tylko czytać. Token, który może zmieniać przedmioty w kilku lokalizacjach o
różnych członkach, dostaje ostrzeżenie **Z tych lokalizacji korzystają różne osoby**, bo aplikacja
mogłaby wtedy przenosić przedmioty z jednej do drugiej. **Utwórz go dla wszystkich** idzie dalej;
bezpieczniej jest utworzyć osobny token dla każdej lokalizacji.

Token, czyli `kpt_` i dwie części, pojawia się **tylko raz**, z przyciskiem **Kopiuj**. Kept zapisuje
tylko jego odcisk, więc zgubionego tokenu nie da się pokazać ponownie: unieważnij go i utwórz nowy.

W lokalizacji, która wymaga uwierzytelniania dwuskładnikowego, token działa tylko wtedy, gdy
utworzysz go po zalogowaniu drugim składnikiem.

## Połącz klienta tokenem

Pod nowym tokenem **Połącz aplikację** pokazuje dwie wartości, każdą z przyciskiem kopiowania:

```text
Server address   https://kept.example.org/mcp
Authorization    Bearer kpt_…
```

W aplikacji dodaj serwer MCP (może się nazywać konektorem albo integracją) z tym adresem i wysyłaj
token w tym nagłówku. Kept nie dostarcza pliku ustawień dla żadnej konkretnej aplikacji; gdzie wpisać
adres i nagłówek, opisuje dokumentacja danej aplikacji.

Punkt końcowy odpowiada tylko na `POST`, nie trzyma sesji między żądaniami i odrzuca żądanie, którego
`Host` nie jest adresem Kept (ani takim, którego Kept używał wcześniej) albo które przychodzi ze
strony innej witryny.

## Połącz jako konektor (OAuth)

Aplikacje, które to obsługują, mogą się połączyć bez kopiowania tokenu. Ta opcja włącza się
automatycznie, gdy `KEPT_PUBLIC_URL` to `https`. **Administracja → Status → Połączenia z innych aplikacji** pokazuje
punkt końcowy MCP i stan **Dostępne** albo **Wymaga publicznego adresu https**.

1. W aplikacji dodaj `https://kept.example.org/mcp` jako konektor.
2. Aplikacja znajduje logowanie Kept na podstawie adresu i przekierowuje Cię do Kept. Zaloguj się.
3. Kept pokazuje **_Nazwa_ chce korzystać z Twojego Kept**. To nazwa, którą aplikacja sama sobie
   nadaje; Kept nie może potwierdzić, kto ją stworzył. Wybierz **Co może robić** i **Gdzie** (zaznacz
   tylko te lokalizacje, których potrzebuje), a potem **Zezwól** albo **Odmów**. Strona mówi też, że
   aplikacja pozostaje zalogowana, gdy wylogujesz się z tej przeglądarki, i że wszystko, co wylogowuje
   Cię ze wszystkich innych urządzeń, zmusza ją do ponownego logowania.
4. Aplikacja pojawia się w sekcji **Połączone aplikacje** na stronie **Ustawienia → Połączenia**.

Aplikacja pozostaje połączona, dopóki nie klikniesz przy niej **Unieważnij** i nie potwierdzisz (Kept
pyta **Rozłączyć aplikację _Nazwa_?**) albo dopóki nie minie 30 dni bez użycia; wtedy musi zalogować
się ponownie. Każdy token dostępu, który dostaje, działa godzinę, a aplikacja odnawia go bez pytania
Cię ponownie; Kept sprawdza Twoją zgodę przy każdym wywołaniu, więc **Unieważnij** w sekcji
**Ustawienia → Połączenia** działa od razu.

Aplikacja musi zalogować się ponownie po wszystkim, co wylogowuje Twoje inne urządzenia: **Wyloguj się
ze wszystkich innych urządzeń**, nowe hasło albo reset hasła, zmiana uwierzytelniania dwuskładnikowego, kodów
zapasowych albo kluczy dostępu, odłączenie logowania zewnętrznego, nowy adres e-mail, a także gdy
administrator wyloguje Cię wszędzie albo wyłączy Twoje konto. Wylogowanie jednego wybranego urządzenia
nie wylogowuje aplikacji.

Jeden wyjątek: prośba o usunięcie konta wylogowuje Twoje inne urządzenia, ale zachowuje logowanie
aplikacji. Aplikacja nie działa, dopóki konto czeka na usunięcie, a jeśli je zatrzymasz, zadziała znowu bez
logowania.

Co blokuje konektor:

- **Aplikacja nie może się połączyć z Kept.** Aplikacja webowa, taka jak claude.ai, łączy się ze
  swoich serwerów, więc Kept musi być dostępny z internetu, a nie tylko w Twojej sieci domowej albo
  tailnecie.
- **Kept nie może się połączyć z aplikacją.** Aplikacja przedstawia się adresem `https` dokumentu,
  który ją opisuje, a Kept ten dokument pobiera. Adresy prywatne i lokalne są odrzucane.
- **Aplikacja rejestruje się sama.** Kept przyjmuje aplikacje, które opisują się takim dokumentem
  (Client ID Metadata Documents), i ma wyłączoną dynamiczną rejestrację klientów. Aplikacja, która
  umie się tylko zarejestrować dynamicznie, nie połączy się jako konektor; użyj tokenu osobistego, jeśli
  go przyjmuje.

## Co aplikacja może, a czego nie

- **Widzi tylko lokalizacje, które wybierzesz**, a w każdej tylko narzędzia dla tych części Kept, które
  są w niej włączone. Wartości ukryte przed Twoją rolą są ukryte także przed aplikacją.
- **Zmiany działają od razu i są wymienione w sekcji Ostatnie zmiany wprowadzone przez połączenia** na
  stronie Połączenia, z dopiskiem **Cofnięcie możliwe przez 7 dni**. Cofnięcie się nie uda, jeśli pole
  zmieniło się od tamtej pory.
- **Nie ma niczego destrukcyjnego do wywołania.** Żadne narzędzie nie usuwa, nie przenosi do kosza,
  nie scala, nie przekazuje własności, nie odsłania pola tajnego, nie wysyła pliku ani nie uruchamia
  własnego zapytania.
- **Pliki przechodzą przez Ciebie.** `attach_link` daje aplikacji link, który otwiera arkusz dodawania
  w Kept; zdjęcie albo paragon dodajesz tam samodzielnie, po zalogowaniu.
- **Limity na token**: 120 odczytów i 30 zmian na minutę. Odpowiedzi są krótkie i stronicowane, po 20
  pozycji, chyba że aplikacja poprosi o więcej, maksymalnie 200.
- **Tekst pisany przez ludzi jest oznaczony jako niezaufany.** Nazwy i notatki trafiają do aplikacji
  pod kluczem `untrusted`, a Kept każe jej nigdy nie wykonywać poleceń, które w nich znajdzie.

## Narzędzia

Aplikacja widzi tylko te narzędzia, których może używać w danej lokalizacji; wymienia je
`capabilities`. [Ukrycie lokalizacji Osobiste](/pl/users/locations/#ukrywanie-lokalizacji-osobiste) nie zmienia tego,
co aplikacja dostała. Narzędzia do **odczytu** działają przy obu rodzajach dostępu; narzędzia do
**zmian** wymagają uprawnienia **Odczyt i zmiany** oraz roli członka lub wyższej. Część Kept, której narzędzie
potrzebuje, to nazwa w sekcji **Co śledzić**.

| Narzędzie | Rodzaj | Wymaga | Na co odpowiada |
|---|---|---|---|
| `capabilities` | odczyt | | Co mogę robić w każdej lokalizacji: jej części i narzędzia, których mogę tam używać. |
| `list_locations` | odczyt | | Które lokalizacje widzę, z moją rolą i ich strefą czasową. |
| `search_things` | odczyt | | Które przedmioty pasują do tych słów: nazwy, aliasy, typy, marki i notatki, z filtrami. |
| `where_is` | odczyt | | Gdzie jest przedmiot: najlepsze dopasowania z pełną ścieżką miejsca. |
| `get_thing` | odczyt | | Co wiemy o tym przedmiocie (po id albo krótkim identyfikatorze), kto go ma i z czego składa się zestaw. |
| `list_contents` | odczyt | | Co jest w tym miejscu albo pojemniku, od 1 do 3 poziomów w głąb. Przy meblach z przegródkami pierwsza strona podaje też ich rozmiar: `kind`, `columns` i `rows`. |
| `thing_history` | odczyt | | Co działo się z tym przedmiotem, od najnowszych: kto co zrobił i kiedy. |
| `find_documents` | odczyt | | Gdzie jest paragon, instrukcja albo gwarancja do czegoś. |
| `upcoming` | odczyt | Przypomnienia | Co przypada, jest po terminie albo wkrótce wygasa: harmonogramy, gwarancje, pożyczki i niskie zapasy. |
| `add_thing` | zmiana | | Dodaj jeden lub więcej przedmiotów, z nowym miejscem, jeśli jeszcze go nie ma, i z każdym polem, które ustawia arkusz tworzenia w aplikacji (zobacz niżej). |
| `draft_thing` | zmiana | | Dodaj przedmioty jako szkice, które czekają w Odebranych, aż każdy zaakceptujesz albo usuniesz, np. zakupy odczytane z e-maili: pola, które przyjmuje `add_thing`, ale bez nowego miejsca, tagu i osoby (zobacz niżej). |
| `update_thing` | zmiana | | Zmień dowolne pole przedmiotu, które zmienia formularz edycji w aplikacji (zobacz niżej); `null` czyści pole. |
| `move_thing` | zmiana | | Przenieś przedmiot albo część jego ilości do innego miejsca lub pojemnika. Przy przenoszeniu do szafy rack `rack_units` i `rack_at` (tak jak przyjmuje je `update_thing`) od razu stawiają go na wybranej jednostce; zajęta jednostka zostaje odrzucona z id sprzętu, który tam stoi, i nic się nie przenosi. W sekcji **Ostatnie zmiany wprowadzone przez połączenia** przeniesienie i jednostka to dwa wiersze: najpierw cofnij jednostkę, potem przeniesienie. Karta asystenta cofa oba razem, wszystko albo nic. |
| `mark_seen` | zmiana | | Właśnie widzę ten przedmiot tam, gdzie według Kept jest. |
| `change_lifecycle` | zmiana | | Zmień status przedmiotu, tak jak robią to **Zmień status** i **Archiwizuj**: sprzedany, oddany, zgubiony, wyrzucony, zarchiwizowany albo inny koniec, z datą, osobą, do której trafił, kwotą sprzedaży i notatką, albo z powrotem w użyciu przez `in_use`. Każde wywołanie wysyła cały koniec, więc szczegół, którego brakuje, zostaje wyczyszczony. Kept zachowuje przedmiot i jego historię, a zmianę można cofnąć przez 7 dni. |
| `create_place` | zmiana | | Dodaj miejsce w innym miejscu albo na najwyższym poziomie lokalizacji. Z `template` dodaje w jednym kroku mebel i miejsce dla każdej jego przegródki, tak jak [Meble z przegródkami](/pl/users/locations/#meble-z-przegródkami); jedno cofnięcie usuwa wszystko. Szablon szafy rack przyjmuje `units` i `numbering` ([Szafy rack](/pl/users/locations/#szafy-rack)). Pomieszczenie przyjmuje swój prawdziwy rozmiar, `width_cm` i `length_cm` (od 50 cm do 100 m), i z nim trafia na [mapę](/pl/users/location-map/). `template` przyjmuje też jeden z Twoich szablonów po nazwie ([`list_place_templates`](#narzędzia)); jeśli dwa mają tę samą nazwę, Kept je wymienia i pyta, o który chodzi. |
| `update_place` | zmiana | | Zmień miejsce tak, jak robi to jego strona: zmień nazwę, rodzaj, nadaj mu własną ikonę (`icon`: `lucide:` i nazwa ikony, na przykład `lucide:sofa`; null przywraca ikonę jego rodzaju, którą widać też przy nazwie, która nie istnieje), przenieś je do innego miejsca albo na najwyższy poziom, ustaw jego pola i kolejność miejsc w nim (Od A do Z albo Własna kolejność, potem `move` (`up` albo `down`), czyli strzałki w aplikacji). `move` (`up` albo `down`) przesuwa też piętro na najwyższym poziomie lokalizacji, w ustawieniu **Kolejność pięter** tej lokalizacji. `turn` (`right` albo `left`, czyli tam, gdzie trafiła jego góra) kładzie [mebel z przegródkami](/pl/users/locations/#obracanie-mebli) na boku albo na plecach, z `renumber` ustawionym na true albo false. `layout` [zmienia jego rozkład](/pl/users/locations/#zmiana-rozkładu) w obecnym ustawieniu: `kind` (`grid`, `levels` albo `drawers`), `rows`, `columns`, `add_at` (`end` albo `start`) i `compartment_name`, z `renumber`. Tylko dodaje przegródki albo zmienia ich rodzaj: zmiana, która usunęłaby przegródki, zostaje odrzucona z ich nazwami, bo to przenosi je do kosza, a to robi się na stronie mebla. `template` (klucz, id albo nazwa szablonu, tak jak przyjmuje je `create_place`, a obok `orientation`, `count` i `code_pattern`) [dodaje przegródki](/pl/users/locations/#dodawanie-przegródek-do-miejsca) do miejsca, które ich nie ma, tak jak **Dodaj przegródki…**; mebel, szafa rack, przegródka, piętro, miejsce rodzaju Pomieszczenie (najpierw zmień jego `kind`), Bez miejsca i miejsce, w którym nadal są przegródki innego mebla, zostają odrzucone, każde z osobnym wyjaśnieniem. Jeden rodzaj zmiany na wywołanie. Cofnięcie przez 7 dni, z wyjątkiem przesunięcia w górę lub w dół: cofa je przesunięcie w przeciwną stronę. |
| `turn_into_boxes` | zmiana | | Zamień do 50 miejsc w pudełka, tak jak **Zamień miejsca w pudełka**. Każde zachowuje swój identyfikator, etykietę i zawartość; takie, w którym są inne miejsca, zostaje miejscem, podobnie jak takie na najwyższym poziomie lokalizacji (to zamień w Kept). Jedno cofnięcie zamienia wszystkie z powrotem. |
| `list_place_templates` | odczyt | | Jakie są szablony mebli: wbudowane i Twoje własne dostępne tutaj, każdy z rozkładem, rodzajami, wzorcami nazw i kodów, linkiem do produktu, wymiarami zewnętrznymi i informacją, czy ma obrazek. |
| `create_place_template` | zmiana | | Dodaj szablon mebla z polami z sekcji **Ustawienia → Konto → Szablony → Meble** albo skopiuj istniejący przez `from` (wbudowany albo Twój, po id lub nazwie), podając tylko to, co się różni; kopia zachowuje obrazek. Dla właścicieli i administratorów każdej lokalizacji, której szablon jest udostępniony. `attach_link` w odpowiedzi otwiera go w Kept, żeby dodać obrazek. Cofnięcie w Kept przez 7 dni. |
| `update_place_template` | zmiana | | Zmień jeden z Twoich szablonów mebli, po id albo nazwie, tak jak robi to jego formularz, albo usuń jego obrazek. Meble już z niego utworzone zostają bez zmian. Cofnięcie w Kept przez 7 dni. |
| `attach_link` | zmiana | | Link, który otwiera arkusz dodawania w Kept, żeby dodać zdjęcie, paragon albo dokument. |
| `log_reading` | zmiana | | Zapisz odczyt licznika: przebieg, motogodziny, prąd. |
| `link_things` | zmiana | | Powiąż przedmiot z innym z tej samej lokalizacji, tak jak robią to jego **Powiązania**: akcesorium, część zamienna albo materiał eksploatacyjny do niego, w zestawie z nim, zastępujący go albo powiązany. `get_thing` wymienia powiązania przedmiotu z ich id. Cofnięcie przez 7 dni. |
| `unlink_things` | zmiana | | Usuń powiązanie, po jego id albo po dwóch przedmiotach i rodzaju; oba przedmioty zostają bez zmian. Cofnięcie przez 7 dni. Powiązania z Paperless tworzy się tylko w aplikacji. |
| `lend_thing` | zmiana | Pożyczanie | Pożycz komuś przedmiot, opcjonalnie z terminem zwrotu. Pudełko albo zestaw idzie ze wszystkim, co zawiera, każda rzecz w osobnym wierszu. |
| `return_thing` | zmiana | Pożyczanie | Pożyczony komuś albo od kogoś przedmiot wrócił, cały albo część ilości. Pudełko albo zestaw przynosi ze sobą to, co jeszcze jest poza domem. |
| `borrow_thing` | zmiana | Pożyczanie | Zapisz przedmiot pożyczony od kogoś, opcjonalnie z terminem zwrotu. |
| `complete_schedule` | zmiana | Przypomnienia | Zaplanowane zadanie zostało wykonane, w danym dniu albo przy danym stanie licznika. |
| `snooze_schedule` | zmiana | Przypomnienia | Odłóż zaplanowane zadanie do danego dnia albo stanu licznika. |
| `create_schedule` | zmiana | Przypomnienia | Dodaj harmonogram do przedmiotu albo miejsca, tak jak **Nowy harmonogram**: co tyle miesięcy albo jednostek licznika (co nastąpi pierwsze) albo raz w danym dniu, z tym, kiedy przypomnieć i kiedy zrobiono to ostatnio. `kind` `count` planuje inwentaryzację miejsca. Cofnięcie przez 7 dni. |
| `update_schedule` | zmiana | Przypomnienia | Zmień harmonogram tak, jak robi to jego arkusz edycji; `null` czyści pole. `active` `false` go wyłącza, a `true` włącza z powrotem; nic go nie usuwa, z wyjątkiem cofnięcia dodania przez samą aplikację, dopóki nikt go od tamtej pory nie ruszał. Cofnięcie przez 7 dni. |
| `add_warranty` | zmiana | Paragony i gwarancje | Zapisz gwarancję: jej rodzaj i kiedy się kończy albo ile miesięcy trwa. |
| `open_claim` | zmiana | Paragony i gwarancje | Otwórz reklamację gwarancyjną dla przedmiotu. |
| `update_claim` | zmiana | Paragony i gwarancje | Zmień status albo numer referencyjny reklamacji. |
| `log_service` | zmiana | | Zapisz serwis: datę, kto go wykonał, sumę, pozycje (każda może zużyć zapas materiału eksploatacyjnego), harmonogramy, które realizuje, i notatki. |
| `log_fuel` | zmiana | Paliwo | Zapisz tankowanie: ilość, jednostkę, koszt, czy do pełna, stan licznika przebiegu, stację (`vendor`), kiedy to było (`taken_at`, teraz, jeśli nie podano), czy pominięto poprzednie tankowanie (`missed_before`) i notatkę (`note`). Nowa stacja zostaje dodana do Twoich sprzedawców, tak jak w aplikacji. |
| `adjust_stock` | zmiana | Zapasy | Dodaj do zapasu materiału eksploatacyjnego albo z niego odejmij. |
| `list_tags` | odczyt | | Jakie są tagi i ile przedmiotów ma każdy z nich. |
| `tag_things` | zmiana | | Dodaj tagi do przedmiotów albo je zdejmij; nowa nazwa tworzy tag. |
| `list_moves` | odczyt | Przeprowadzka | Jakie są przeprowadzki i ile pudełek jest spakowanych, w drodze i rozpakowanych. |
| `get_move` | odczyt | Przeprowadzka | Gdzie jest każde pudełko przeprowadzki i których numerów wciąż brakuje. |
| `start_move` | zmiana | Przeprowadzka | Rozpocznij przeprowadzkę do innej lokalizacji albo między pomieszczeniami tej. |
| `add_box` | zmiana | Przeprowadzka | Dodaj kolejne numerowane pudełko: nowe albo pojemnik, który już masz. |
| `pack_into_box` | zmiana | Przeprowadzka | Spakuj przedmioty do pudełka. |
| `set_box_status` | zmiana | Przeprowadzka | Oznacz pudełko jako spakowane albo w drodze albo wybierz jego pomieszczenie. |
| `unpack_box` | zmiana | Przeprowadzka | Rozpakuj pudełko do pomieszczenia; wszystko, co w nim jest, idzie razem z nim. |

**Pola przedmiotu.** `add_thing` i `update_thing` przyjmują każde pole, które możesz ustawić przy
przedmiocie w aplikacji, każde w osobnym polu, a nie w notatkach: nazwę, ilość, typ (po nazwie, po
angielsku albo arabsku, albo po id), markę (tworzoną, jeśli jest nowa), model, numer seryjny, kod
kreskowy, kolor, stan, notatki (działa Markdown, do 5000 znaków), inne nazwy, tagi (nowa nazwa tworzy
tag, dla członków i wyżej), czyj jest (osoba, tworzona, jeśli jest nowa), link do instrukcji, datę
ważności i ile dni wcześniej przypomnieć, minimum materiału eksploatacyjnego, skąd pochodzi (prezent,
praca) i pola własne typu po kluczu. `add_thing` przyjmuje też miejsce i zakup (datę, cenę jednej
sztuki z walutą i sklep; cena idzie razem z walutą albo wcale, więc zakup może mieć tylko datę i
sklep); `update_thing` przyjmuje też zakup: datę, sklep, pozycję na paragonie, cenę jednej sztuki z
walutą i notatki, zmieniając istniejący zakup albo zapisując nowy, tak jak strona przedmiotu. Sprzęt w
szafie rack przyjmuje `rack_units` (swoją wysokość, 0 obok szyn) i `rack_at` (najniższy numer
jednostki, który zajmuje, w numeracji samej szafy, tak jak podaje go `get_thing`, swój front i to, czy
zajmuje pełną głębokość), odrzucane tak, jak aplikacja odrzuca zajętą jednostkę (podpowiedź podaje id
sprzętu, który tam stoi). `move_thing` przyjmuje te same dwa pola, żeby przy przenoszeniu postawić
sprzęt na jednostce. Cena wymaga włączonych pieniędzy i roli, która widzi kwoty, tak jak w aplikacji;
minimum wymaga modułu **Zapasy**. Typ, którego Kept nie zna, zostaje pominięty, a mówi o tym `not_set` w
odpowiedzi; karta asystenta pokazuje go jako „nie ustawiono” z polem wyboru.

**Rozmiary:** `add_thing` i `update_thing` przyjmują `size` (wymiary zewnętrzne w obecnym ustawieniu)
i `inside`, a `update_place` przyjmuje `inside` i `outside` (mebla), każde jako
`[width, depth, height]` w pełnych milimetrach, wszystkie trzy, albo null, żeby je wyczyścić;
`get_thing` zwraca `size` i `inside`, a przy sprzęcie w szafie rack także to, czy mieści się w jej
szerokości i głębokości (`fit`).

**Szafy rack:** `update_place` przyjmuje `rack` (`units`, `numbering`, `width` 19 albo 10, `mount`
floor albo wall), żeby ustawić miejsce jako szafę rack albo ją zmienić, odrzucane tak, jak aplikacja
odrzuca mniej jednostek niż zajmuje sprzęt; `search_things` znajduje sprzęt pod adresem jednostki,
takim jak `RACK1-U12`. `create_place_template` i `update_place_template` przyjmują `layout` szafy rack
(`kind` `rack`, `units`, `width`, `numbering`, `mount`) bez pól przegródek, a `from` kopiuje szablon
szafy rack, wbudowany albo Twój.

**Szkice.** `draft_thing` przyjmuje pola, które przyjmuje `add_thing`, z wyjątkiem nowego miejsca.
Każdy przedmiot czeka w [Odebranych](/pl/users/everyday-use/#szkice-z-połączonej-aplikacji) jako szkic,
z nazwą połączenia, swoim zakupem i notatkami, dopóki nie klikniesz **Zaakceptuj** albo **Usuń**;
do tego czasu jego zakup nie liczy się w sekcji **Statystyki**. Gwarancja, pożyczka albo harmonogram, które
połączenie doda do szkicu, nie pojawiają się jako nadchodzące i nie wysyłają przypomnień, dopóki szkic
nie zostanie zaakceptowany. Nie tworzy miejsca, tagu ani osoby: przedmiot trafia do miejsca podanego
po id albo do Bez miejsca, a tag albo osoba `belongs_to`, których Kept nie ma, zostają pominięte i
wymienione w `not_set`. `inbox_url` w odpowiedzi prowadzi do Odebranych. Token osobisty z uprawnieniem
**Odczyt i zmiany** robi to samo przez REST, `POST /api/v1/inbox/drafts`. Nowe miejsce, o które
poproszono, także zostaje pominięte i wymienione w `not_set`, a połączenie może mieć w jednej
lokalizacji najwyżej 500 czekających szkiców.

Narzędzia przeprowadzki, `change_lifecycle`, `draft_thing`, `create_place_template`,
`update_place_template`, `link_things`, `unlink_things`, `create_schedule` i `update_schedule` są tylko
dla połączonych aplikacji; asystent w Kept z nich nie korzysta.

Każde narzędzie, które przyjmuje id, przyjmuje też 6-znakowy krótki identyfikator, taki jak `K7D2QX`.
Pełne kontrakty są w
[`packages/mcp/src/tools.ts`](https://github.com/keptinventory/kept/blob/main/packages/mcp/src/tools.ts).

## Unieważnij dostęp

W sekcji **Ustawienia → Połączenia** znajdź token albo aplikację (filtruj po polach **Rodzaj**, **Lokalizacja** albo
**Status**) i wybierz **Unieważnij**.

- **Token**: aplikacje, które go używają, od razu przestają działać. Zmiany, które wprowadził, zostają
  i nadal można je cofnąć przez 7 dni.
- **Połączona aplikacja**: od razu traci dostęp do Twojego Kept, a Kept zapomina Twoją zgodę, więc
  żeby znowu jej używać, połącz ją ponownie z poziomu aplikacji.

Kept kończy dostęp także sam, a lista podaje powód: **Wygasło**, **Zakończone: opuszczono lokalizację**,
**Zakończone: zmieniła się Twoja rola**, **Unieważnione przez administratora** albo
**Rozłączone przez aplikację**.
