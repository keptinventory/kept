---
title: Lokalizacje, pomieszczenia i pudełka
description: "Drzewo, w którym wszystko się mieści: lokalizacje, pomieszczenia i miejsca, pudełka i pojemniki, Bez miejsca, układy lokalizacji (Lista, Siatka, Graf, Tabela, Mapa) oraz Zaznacz dla wielu przedmiotów naraz."
---

Wszystko mieści się w drzewie: **lokalizacja** (Dom, Garaż, magazynek) zawiera **pomieszczenia i
miejsca** („pomieszczenie lub miejsce” to w Kept słowo na każde miejsce), a w nich są
**przedmioty**. Przedmiot może być **pudełkiem lub pojemnikiem**, w którym są inne przedmioty,
dowolnie głęboko. Każda lokalizacja ma też obszar **Bez miejsca** na przedmioty, które nie mają
jeszcze miejsca.

- W lokalizacji, pomieszczeniu lub pudełku **Dodaj tutaj** dodaje **Przedmiot**, **Pudełko /
  pojemnik** albo **Pomieszczenie lub miejsce**, albo [mebel z przegródkami](#meble-z-przegródkami).
- Listy mają pole wyszukiwania, **+ Filtr**, zapisane **Widoki** i przycisk **Wyświetlanie** do
  kolejności sortowania i grupowania. Filtry są zapisane w adresie, więc przefiltrowaną listę można
  dodać do zakładek lub udostępnić.
- **Zaznacz** (obok pola wyszukiwania, dla każdego, kto może edytować przedmioty) pozwala zaznaczać
  przedmioty na liście lokalizacji, miejsca lub pudełka, w układzie Lista lub Siatka. Kliknij lub
  dotknij wiersza w dowolnym miejscu, aby go zaznaczyć; **⌘/Ctrl+kliknięcie** nadal otwiera przedmiot
  w nowej karcie. Kliknij wiersz z **Shift** (albo naciśnij **Shift+Space** na jego polu wyboru), aby zaznaczyć wszystkie wiersze
  od ostatnio zaznaczonego. Potem: **Przenieś**, **Dodaj tagi…** lub **Usuń tagi…**, **Ustaw
  pole…**, **Weź** (na tackę), **Drukuj etykiety**, **Dodaj do zdarzenia** i **Pakiet dla
  ubezpieczyciela** (właściciele i administratorzy, tam gdzie włączone są Paragony i gwarancje)
  albo **Przenieś do kosza**. To ten sam pasek co w [Tabeli](/pl/users/spreadsheet/).
- **Ustaw pole…** nadaje każdemu zaznaczonemu przedmiotowi jedną wartość: typ, markę, model, stan i
  pozostałe. Zmiany czekają, oznaczone **Jeszcze nie zapisano**, aż użyjesz **Zapisz N zmian**;
  jedno **Cofnij** wycofuje cały zapis. Potrzebne jest połączenie. Jeśli ktoś w międzyczasie
  zmienił któryś z przedmiotów, ten jeden czeka: **Zachowaj moją wersję** albo **Zachowaj drugą
  wersję**.
- **Przenieś do kosza** obsługuje do 200 przedmiotów naraz i wymaga połączenia. Najpierw pyta, co
  zrobić z zawartością pudełka (wyjąć ją czy też przenieść do kosza) i z tym, co jest pożyczone, a
  potem jedno **Cofnij** przywraca wszystko.
- **Kolejność:** miejsca i przedmioty są ułożone od A do Z, z liczbami po kolei (Pudełko 2 przed
  Pudełkiem 10), tak samo w aplikacji, offline, w eksportach i dla aplikacji AI. Piętra są
  pierwsze, we własnej kolejności. W miejscu **Wyświetlanie → Przedmioty: sortuj według** ustala
  kolejność jego przedmiotów; jego miejsca zostają od A do Z.
- **Własna kolejność:** w miejscu **Zarządzaj → Kolejność miejsc tutaj → Własna kolejność** ustawia
  miejsca w nim w wybranej przez Ciebie kolejności: przeciągnij miejsce za uchwyt albo użyj strzałek w
  górę i w dół obok niego (także z klawiatury i czytnika ekranu). **Od A do Z**
  możesz przywrócić w każdej chwili, a ponowne przełączenie na **Własna kolejność** przywraca Twoją
  kolejność. Drzewo, mapa, eksporty i aplikacje AI się do niej stosują.
- **Kolejność pięter:** na stronie lokalizacji **Kolejność pięter** ustala w ten sam sposób
  kolejność pięter na jej najwyższym poziomie: przeciągnij piętro albo użyj strzałek w górę i w
  dół obok niego. Mapa układa piętra w tej kolejności, pierwsze to parter. Inne miejsca na
  najwyższym poziomie lokalizacji zostają od A do Z. Opcja pojawia się, gdy są co najmniej dwa
  piętra, dla każdego, kto może tam edytować.
- **Zamień miejsca w pudełka…** w menu **Zarządzaj** miejsca wymienia miejsca w nim: zaznacz
  niektóre albo **Zaznacz wszystko**, a w jednym kroku staną się pudełkami, każde z zachowanym
  identyfikatorem, etykietą i zawartością. Miejsca, w którym są inne miejsca, nie można zaznaczyć:
  pudełko mieści tylko przedmioty. **Cofnij** w komunikacie zamienia je wszystkie z powrotem w
  miejsca, takie jak były; zostaje w historii przez 7 dni.
- **Asystent i aplikacje AI** potrafią to samo: zmienić nazwę miejsca, jego rodzaj lub ikonę, przenieść je,
  ustawić jego pola, kolejność miejsc w nim lub pięter na najwyższym poziomie i zamienić miejsca w
  pudełka (`update_place` i `turn_into_boxes`, [klienci MCP](/pl/users/mcp-clients/)). Asystent
  najpierw pokazuje kartę do potwierdzenia; Cofnij działa jak w aplikacji.
- **Drzewo miejsc** (obok strony na komputerze, **Wszystkie miejsca** na telefonie) pokazuje pudełka
  pod ich miejscem z liczbą przedmiotów w każdym, do 50 na miejsce, a potem **+N pudełek**. Strzałka
  obok miejsca zwija to, co jest pod nim; **Zwiń wszystko** i **Rozwiń wszystko** działają na
  wszystkie miejsca naraz. Kept zapamiętuje zwinięcia na Twoim koncie, na każdym urządzeniu.
  Miejsca nad stroną, na której jesteś, zostają rozwinięte, nawet po **Zwiń wszystko**.
- **Przeciąganie na drzewo:** przeciągnij przedmiot z listy (lokalizacji, miejsca lub pudełka) na
  miejsce lub pudełko w drzewie albo na miejsce na liście, a przeniesie się tam. Przy włączonym
  **Zaznacz** przeciągnij jeden z zaznaczonych przedmiotów, aby przenieść je wszystkie. Miejsce,
  które nie może ich przyjąć, się nie podświetla: tam, gdzie już są, pudełko na samo siebie albo
  lokalizacja, którą możesz tylko przeglądać. Jeden przedmiot upuszczony na szafę rack otwiera jego
  pozycję, aby przydzielić mu jednostkę; do tego czasu szafa pokazuje go jako nieumieszczony.
  **Cofnij** w komunikacie przenosi je z powrotem. Bez przeciągania (z klawiatury, czytnikiem
  ekranu, na telefonie lub tablecie): **Zaznacz**, zaznacz przedmioty, potem **Przenieś**.
- **Gdzie się wyświetla:** obok strony od 1280 px szerokości, w węższym oknie – wewnątrz strony
  (**Wszystkie miejsca**). **Ustawienia → Ja → Wyświetlanie → Drzewo miejsc → Zawsze obok** trzyma
  je obok strony także w węższym oknie: od 768 px przy zwiniętym pasku bocznym, od 1024 px przy
  rozwiniętym. Telefon zawsze pokazuje je wewnątrz strony: obok niej strona byłaby zbyt wąska, by
  ją czytać. To urządzenie zapamiętuje wybór.
- **Jego szerokość** (gdy jest obok strony): przeciągnij linię wzdłuż krawędzi drzewa albo ustaw na
  niej fokus i użyj strzałek oraz klawiszy Home i End. **Zwiń miejsca**, przycisk u góry drzewa,
  zwija je i oddaje stronie całe miejsce; **Rozwiń miejsca** przywraca je. To urządzenie zapamiętuje
  jedno i drugie.
- **Pamięta położenie:** otwórz miejsce lub pudełko z drzewa, a na następnej stronie drzewo jest
  przewinięte tam, gdzie było, więc możesz przechodzić po pudełkach pomieszczenia jedno po drugim.
  Po przejściu z wyszukiwania, linku lub zeskanowanej etykiety drzewo przewija się do wiersza
  bieżącej strony. Przy pracy z klawiaturą fokus zostaje na tym wierszu. **Na górę**, za ostatnim
  wierszem wysokiego drzewa, wraca na górę, do lokalizacji.
- W lokalizacji **Rozmieść je** przechodzi przez Bez miejsca po jednym przedmiocie z wyborem miejsca.
- Pudełko otwarte z etykiety pokazuje siatkę zdjęć swojej zawartości.
- **Układy:** strona lokalizacji przełącza się między układami **Lista**, **Siatka**, **Graf**,
  **Tabela** i **Mapa**, każdy z własną ikoną. **Graf** rysuje lokalizację jako graf jej pięter,
  pomieszczeń, pudełek i przedmiotów, w 2D lub 3D ([Graf](/pl/users/graph/)). **Tabela** pokazuje
  jej przedmioty jako arkusz, na ekranie o szerokości co najmniej 1024 px
  ([Widok arkusza](/pl/users/spreadsheet/)), więc telefon pokazuje Lista, Siatka, Graf, Mapa.
  **Mapa** pokazuje lokalizację w 3D, piętro po piętrze, z pomieszczeniami, półkami i pudełkami
  ([Mapa lokalizacji](/pl/users/location-map/)). Menu **Wyświetlanie** na liście daje ten sam wybór.
  Strona samego miejsca (poza Bez miejsca) też ma ten przełącznik, bez Tabeli. Kept zapamiętuje
  układ dla każdej lokalizacji i każdego miejsca na danym urządzeniu.
- **Siatka** pokazuje miejsca i przedmioty lokalizacji lub pomieszczenia jako kafelki, pod tymi
  samymi nagłówkami **Miejsca** i **Przedmioty** co Lista; każdy nagłówek można zwinąć.
  **Wyświetlanie → Rozmiar** pozwala wybrać kafelki **Mały**, **Średni** lub **Duży** (3, 2 lub 1 w
  rzędzie na telefonie), a Kept zapamiętuje rozmiar na tym urządzeniu.
- Na komputerze lub tablecie pasek boczny zaznacza lokalizację, w której jesteś: na jej stronie oraz
  na stronach jej pomieszczeń, przedmiotów, pudełek i ustawień.
- **Zdjęcie główne:** pomieszczenie, miejsce, mebel lub przegródka mają zdjęcie główne, tak jak
  przedmiot. Na stronie miejsca **Dodaj zdjęcie główne** dodaje je przez **Zrób zdjęcie** lub
  **Wybierz zdjęcie** albo wybiera jedno ze zdjęć tego miejsca; **Zmień zdjęcie główne** robi to
  ponownie. Zdjęcie główne widać u góry strony miejsca, w jego wierszu i kafelku w układach Lista i
  Siatka, w wyszukiwaniu, na karcie na mapie i po zeskanowaniu etykiety; bez niego widać jego
  ikonę. **Edytuj zdjęcia** ustawia kolejność i zdjęcie główne ([Zdjęcia](/pl/users/photos-paperwork/)).
  Mogą to robić właściciele, administratorzy i członkowie; przeglądający je widzą.
  [Zdjęcia pomieszczeń](/pl/users/room-photos/) mogą zachować jedno zdjęcie jako zdjęcie główne
  pomieszczenia.
- **Własna ikona:** pomieszczenie, miejsce, mebel lub przegródka pokazuje ikonę swojego rodzaju,
  dopóki nie wybierzesz innej. Na stronie miejsca **Zmień nazwę → Zmień ikonę** otwiera wybór ikon:
  najpierw pomieszczenia i meble, a wyszukiwarka znajduje każdą inną ikonę. **Użyj ikony rodzaju**
  wraca do niej. Widać ją w drzewie miejsc, na listach, w wyszukiwaniu i przy wyborze miejsca, do
  którego coś przenosisz, a Historia pokazuje starą i nową. Mogą ją zmieniać właściciele,
  administratorzy i członkowie, a **Cofnij** przywraca starą.

![Lokalizacja w układzie Siatka z małymi kafelkami: nagłówek Miejsca, 9 nad pomieszczeniami, potem nagłówek Przedmioty, 20+ nad przedmiotami, sześć kafelków w rzędzie, każdy tylko z nazwą](../../../../assets/screens/grid-desktop-light.webp)

![Ta sama siatka w ciemnym motywie](../../../../assets/screens/grid-desktop-dark.webp)

Linki używają identyfikatorów, nigdy ścieżki, więc przeniesienie przedmiotu nigdy nie psuje linku do
niego.

## Meble z przegródkami

Regał z przegródkami, regał na książki czy komoda to jedno miejsce, a każda przegródka, półka lub
szuflada to miejsce w nim, z własną nazwą, etykietą i, jeśli chcesz, własnym kodem. Szafa
serwerowa też jest meblem, mierzonym w jednostkach rack ([Szafy rack](#szafy-rack)).

- **Dodaj tutaj → Pomieszczenie lub miejsce → Mebel z przegródkami…** tworzy mebel i wszystkie jego
  przegródki w jednym kroku. Wybierz szablon: regał z przegródkami 1 × 4, 2 × 2, 2 × 4, 4 × 4 lub
  2 × 8, regał na książki (6 półek), komodę (9 szuflad) albo regał (4 półki). Przed dodaniem możesz
  zmienić liczbę półek lub szuflad. Rodzaj mebla to **Meble**; jego przegródki to **Przegródka**,
  **Półka** lub **Szuflada**.
- **Jak stoi:** regał z przegródkami, który nie jest kwadratowy, może stać **Pionowo** albo leżeć
  **Na boku**. Regał 2 × 4 stojący pionowo to 4 rzędy po 2; na boku – 2 rzędy po 4. Przegródki są
  tworzone tak, jak mebel stoi.
- **Numeracja:** od lewego górnego rogu, rząd po rzędzie, tak jak widzisz mebel przed sobą. Regał
  4 × 4 to Przegródka 1 do Przegródka 16; regał 2 × 4 na boku ma 1 do 4 w górnym rzędzie i 5 do 8
  niżej. Arkusz pokazuje numery przed dodaniem. **Nazwy przegródek** przyjmują `{n}` jako numer
  oraz `{row}` i `{col}` jako położenie. `{parent}` to kod mebla, a `{parent_name}` jego nazwa, więc `{parent}-F{row:02}{col:02}` nadaje przegródkom nazwy `KX06-F0101` i kolejne.
- **Kody:** **Własny kod** nadaje meblowi kod (`KX01`), a **Kody przegródek** – wzorzec dla
  przegródek, np. `{parent}-F{col:02}{row:02}`: `{parent}` to kod mebla, `{col:02}` – kolumna
  zapisana dwiema cyframi. Regał 4 × 4 dostaje wtedy kody od `KX01-F0101` do `KX01-F0404`. Każdy kod jest sprawdzany
  z regułą formatu lokalizacji (**Ustawienia → lokalizacja → Ogólne → Twoje własne kody**) i z
  kodami, które już tam są; jeśli któryś nie pasuje, nic nie zostaje utworzone, a Kept podaje ten
  kod. Zeskanowanie lub wyszukanie kodu znajduje jego przegródkę.
- **Cofanie:** **Cofnij** w komunikacie przenosi mebel i jego przegródki do kosza i zwalnia ich
  kody, o ile nic do nich nie włożono ani nic się nie zmieniło. **Przywróć** w koszu odzyskuje kody, chyba że coś innego już któryś ma.
- **Etykiety:** w nowym meblu **Wydrukuj etykiety dla wszystkiego tutaj** drukuje etykietę dla niego
  i dla każdej przegródki, w kolejności numeracji.
- **Jego strona** pokazuje przegródki tak, jak mebel stoi, z numerami takimi jak na etykietach.
  Stuknij jedną, aby ją otworzyć. **Wydrukuj ich etykiety** drukuje je wszystkie ponownie, w
  kolejności numeracji, z obecnymi nazwami.
- **Przeniesienie do kosza:** przegródki trafiają do kosza razem z meblem i wracają z nim po
  **Przywróć**. Jeśli coś jest w meblu albo w którejś przegródce, Kept pyta tylko o to: **Przenieś
  je do** pomieszczenia, w którym mebel stoi (lub **Wybierz inne miejsce**), albo **Przenieś je też
  do kosza**. Pudełko przenosi się w całości, z zawartością. Miejsce dodane do mebla ręcznie
  liczy się jako coś w nim. **Cofnij** w komunikacie odkłada każdy przedmiot do jego przegródki. Kodów mebla i przegródek można od razu użyć ponownie; **Przywróć** lub **Cofnij** odzyskuje każdy z nich, chyba że coś innego już go ma.

### Dodawanie przegródek do miejsca

Półka, szafka lub komoda dodana jako zwykłe miejsce może dostać przegródki później, bez tworzenia
jej od nowa.

- **Dodaj przegródki…** jest w menu **Zarządzaj** na stronie miejsca, które nie ma przegródek.
  Wypełnij formularz tak jak przy **Mebel z przegródkami…**: szablon, jak mebel stoi, liczba półek
  lub szuflad, nazwy i kody przegródek. Nie ma pytania o nazwę ani o miejsce nadrzędne: chodzi o to
  miejsce.
- Miejsce zachowuje nazwę, rodzaj, kody, etykietę, zdjęcie i zawartość, i nic się nie przenosi.
  Przegródki powstają w nim.
- `{parent}` w nazwie lub wzorcu kodów to pierwszy własny kod miejsca. Miejsce bez kodu nie może
  użyć `{parent}` w polach **Nazwy przegródek** ani **Kody przegródek (opcjonalnie)**: Kept o tym
  mówi i niczego nie tworzy. Użyj wzorca bez `{parent}`, a jeśli nie chcesz kodów, zostaw je puste.
- Przy **Własna kolejność** nowe przegródki trafiają za miejsca, które już w nim są. Przy **Od A do
  Z** są sortowane razem z nimi.
- **Cofnij** usuwa przegródki z powrotem, o ile od tego czasu nic do nich nie włożono ani nic w nich
  nie zmieniono: żadnego przedmiotu ani miejsca w środku, nowej nazwy, kodu ani innej kolejności.
  Cofnięcie jest odrzucane, gdy mebel obrócono, jego przegródki scalono lub podzielono albo
  zmieniono jego rozkład, a także po **Wydrukuj etykiety dla wszystkiego tutaj**, bo to nadaje przegródkom krótkie
  identyfikatory. Zmiana nazwy lub przeniesienie samego miejsca w tym nie przeszkadza. Potem miejsce
  jest znowu zwykłym miejscem i ponownie proponuje **Dodaj przegródki…**; **Przywróć** w koszu
  przywraca przegródki jako zwykłe miejsca w nim, z ich kodami, chyba że coś innego już któryś ma.
- **Gdzie tej opcji nie ma:** aplikacja nie pokazuje **Dodaj przegródki…** przy meblu, który ma już
  przegródki (zmień zamiast tego jego rozkład), szafie rack, przegródce, Bez miejsca, piętrze ani
  miejscu, w którym nadal są przegródki innego mebla, zostawione tam przez starszą wersję przy
  przenoszeniu lub scalaniu (najpierw je stamtąd przenieś). Na bezpośrednie żądanie, przez API lub
  aplikację AI, Kept odrzuca każdy z tych przypadków z osobnym wyjaśnieniem.
- **Mebel zapisany jako pomieszczenie:** miejsce dodane na najwyższym poziomie lokalizacji albo na
  piętrze ma rodzaj **Pomieszczenie**, jeśli nie wybrano innego. **Dodaj przegródki…** jest tam
  wyszarzone: najpierw w **Zmień nazwę** zmień rodzaj na **Szafa wnękowa** albo **Miejsce**.
- **Aplikacje AI** robią to przez `update_place` z `template`
  ([klienci MCP](/pl/users/mcp-clients/#narzędzia)).

### Obracanie mebli

**Obróć…** na stronie mebla, dla regału z przegródkami, który nie jest kwadratowy.

- **Góra obróciła się:** **W prawo** lub **W lewo**, patrząc od frontu. Każda przegródka obraca się
  razem z meblem, ze swoimi przedmiotami i wydrukowaną etykietą.
- Pytanie **Przegródki mebla** pada za każdym razem, bo etykiety już są naklejone:
  - **Zmień numerację:** każda przegródka dostaje numer, nazwę i kod miejsca, w którym teraz stoi,
    liczone znowu od lewego górnego rogu. Stary kod nadal działa: otwiera przegródkę, która teraz
    stoi w miejscu przez niego wskazanym. Wydrukuj etykiety ponownie, aby miały nowe nazwy.
  - **Zachowaj kody:** zmienia się tylko ustawienie. Każda przegródka zachowuje numer, nazwę i
    kody.
- Arkusz pokazuje nową siatkę przed obróceniem. Nazwa lub kod wpisane ręcznie zostają przy swojej
  przegródce w obu przypadkach.
- **Cofnij** obraca mebel z powrotem, łącznie z numerami, nazwami i kodami, o ile nic się w nim od
  tego czasu nie zmieniło.

### Scalanie i dzielenie przegródek

Wkładka do regału albo wyjęta półka zamienia dwie lub więcej przegródek w jedną.

- **Scal lub podziel…**, potem stuknij sąsiadujące przegródki, które tworzą prostokąt, i **Scal**.
  Lewa górna zostaje, ze swoim numerem, nazwą i kodem. Pozostałe trafiają do kosza; ich kody i
  wydrukowane etykiety otwierają scaloną przegródkę, a to, co w nich było, przenosi się do niej.
- Aby podzielić scaloną przegródkę, stuknij ją i **Podziel**. Każda komórka wraca ze swoim kodem i
  etykietą; przedmioty zostają w lewej górnej.
- **Cofnij** odwraca jedno i drugie. Przegródki, które **Cofnij** usuwa, trafiają do kosza, a
  **Przywróć** w koszu przywraca je z ich kodami, chyba że coś innego już któryś ma.
- **Twoje szablony:** **Ustawienia → Konto → Szablony → Meble** zawiera szablony miejsc konta:
  przegródki w poziomie i w pionie (przy ustawieniu pionowym), półki lub szuflady, rodzaje, nazwy i
  wzorzec kodów, udostępnione wybranym lokalizacjom. Tworzą je właściciele i administratorzy;
  używać ich może każdy, kto może dodawać miejsca.
- **Obrazek, link i wymiary szablonu:** szablon może mieć obrazek (zdjęcie produktu lub rysunek), link do produktu i wymiary zewnętrzne w centymetrach. Meble z niego utworzone pokazują ten obrazek z oznaczeniem **Z szablonu**, dopóki nie dostaną własnego zdjęcia. **Kopiuj** przy szablonie otwiera formularz wypełniony jego wartościami i obrazkiem, z nazwą „… (kopia)”; przy nowym szablonie **Zacznij od** pozwala wyjść od wbudowanego szablonu lub jednego z Twoich.
- **Aplikacje AI** potrafią to samo: `create_place` przyjmuje `template`, a `update_place` –
  `template`, `turn` lub `layout` ([klienci MCP](/pl/users/mcp-clients/#narzędzia)); tam zmiana rozkładu tylko dodaje i nie usuwa żadnej przegródki. Scalanie i dzielenie są dostępne tylko w aplikacji. `list_place_templates` wymienia szablony wbudowane i Twoje, `create_place_template` tworzy szablon albo kopiuje go przez `from`, a `update_place_template` go zmienia; `create_place` przyjmuje też szablon po nazwie.

### Zmiana rozkładu

**Zmień rozkład…** na stronie mebla, gdy regał z przegródkami dostaje kolejny rząd, regał na książki
traci półkę albo kostki zamieniają się w szuflady.

- **Rodzaj przegródek**: **Kostki**, **Półki** lub **Szuflady**. Półki i szuflady to jedna kolumna,
  więc przejście z kostek na szuflady zostawia jedną ich kolumnę.
- **Rozmiar:** kostki **W poziomie** i **W pionie** albo liczba półek lub szuflad, tak jak mebel
  teraz stoi.
- **Nowe rzędy**: **Na dole** lub **Na górze**, a **Nowe kolumny**: **Po prawej** lub **Po lewej**;
  przy półkach i szufladach ta opcja nazywa się **Nowe**. Gdy mebel się zmniejsza, ten sam wybór to
  **Usunięte rzędy** i **Usunięte kolumny** albo **Usunięte** przy półkach i szufladach: znikają z
  wybranej strony.
- Pytanie **Przegródki mebla** pada za każdym razem, jak przy obracaniu. **Zmień numerację** liczy
  przegródki znowu od lewego górnego rogu, każdą z numerem, nazwą i kodem miejsca, w którym teraz
  stoi; kod, którego miejsce zniknęło, zostaje zwolniony. **Zachowaj kody** zachowuje każdy numer,
  nazwę i kod, a nowe przegródki numeruje po nich i po tych, które trafiły do kosza osobno.
  **Zmień numerację** nie liczy tego, co jest w koszu, więc przywrócenie takiej przegródki później
  może powtórzyć nazwę.
- Arkusz pokazuje siatkę po zmianie, nowe przegródki oznaczone jako **Nowa** oraz to, co zostanie
  **Usunięte**, z zawartością każdej przegródki. Cięcie przez scaloną przegródkę jest odrzucane:
  najpierw ją podziel.
- Pytanie **Ich zawartość trafi do** pada tylko wtedy, gdy usuwana przegródka coś zawiera: do
  samego mebla albo do przegródki, która zostaje. Do kosza trafiają tylko puste przegródki, a ich
  kodów można od razu użyć ponownie.
- **Cofnij** przywraca wszystko tak, jak było, łącznie z przegródkami, kodami i zawartością, o ile
  nic się w meblu od tego czasu nie zmieniło. Przegródki, które **Cofnij** usuwa, trafiają do kosza,
  a **Przywróć** w koszu przywraca je z ich kodami, chyba że coś innego już któryś ma.
- **Przywróć** w koszu przywraca usuniętą przegródkę jako zwykłe miejsce w meblu, a nie do jego
  siatki; **Cofnij** wstawia ją z powrotem do siatki, chyba że od tego czasu dostała własne
  przegródki: wtedy też wraca jako zwykłe miejsce.
- **Przegródka przeniesiona do kosza osobno** zachowuje swoje miejsce w siatce: zmiana rozkładu albo
  obrót przesuwa ją razem z jej rzędem i kolumną, a **Przywróć** lub **Cofnij** wstawia ją tam z
  powrotem. Jeśli jej rząd lub kolumna zniknęły albo jej miejsce jest zajęte, wraca jako zwykłe
  miejsce w meblu.
- **Przegródka przeniesiona do innego miejsca** opuszcza siatkę i jest tam zwykłym miejscem.
  **Cofnij** wstawia ją tam, gdzie była, jeśli to miejsce jest nadal wolne.

### Szafy rack

Szafa rack 19″ lub 10″ to mebel mierzony w jednostkach rack (U). Sprzęt to przedmiot w niej: ile
jednostek zajmuje i od której się zaczyna.

- **Dodaj tutaj → Pomieszczenie lub miejsce → Mebel z przegródkami…**, potem szablon szafy: **Szafa
  rack 19″, 42U**, **Szafa rack 19″, 24U**, **Szafa wisząca 12U**, **Szafa wisząca 6U** lub **Szafa
  rack 10″, 8U**. Zmień jej **Wysokość (U)** (od 1 do 60) i **Numeracja**: **Od dołu** (U1 na dole,
  jak zwykle) albo **Od góry**. Szafa nie ma miejsc-przegródek; **Własny kod** jest opcjonalny.
- **Jej strona** pokazuje szafę w trybie **Widok od strony**: **Przód** lub **Tył**, od góry do
  dołu: każde urządzenie na swoich jednostkach (`U11`, `U5–U6`), a wolne jednostki między nimi jako
  **Puste**. Jednostki są zapisane tak, jak są wydrukowane na szynach, w każdym języku.
- **Wkładanie sprzętu:** przenieś przedmiot do szafy jak do każdego miejsca. Pojawi się w sekcji
  **Jeszcze nie umieszczone**, a **Umieść** zapyta, gdzie: **Zaczyna się od** (najniższa jednostka
  albo najwyższa w szafie numerowanej od góry), **Wysokość** w jednostkach rack (także połówki, np.
  1,5), **Strona** (**Przód** lub **Tył**) i **Głębokość**. **Pełna głębokość** zajmuje jednostkę po
  obu stronach; **Połowa głębokości** – tylko po swojej, więc przełącznik o połowie głębokości z
  przodu i półka z tyłu mogą dzielić jednostkę.
- **Odmowa:** dwa urządzenia w tej samej jednostce po tej samej stronie albo urządzenie wystające
  ponad szczyt szafy. Kept podaje, co tam jest („Z przodu jednostkę U11 zajmuje Switch.”), i nic
  nie zapisuje.
- **Wysokość 0** to sprzęt obok szyn, np. listwa zasilająca lub organizer kabli: nie zajmuje żadnej
  jednostki i jest wymieniony w sekcji **Obok szyn (0U)**.
- **Strona przedmiotu** pokazuje **W szafie rack**: szafę, jednostki i głębokość, ze **Zmień**.
  **Zdejmij z jednostki** zwalnia jednostkę i zostawia przedmiot w szafie.
- **Wyjęcie sprzętu** z szafy zwalnia jego jednostkę; po włożeniu z powrotem jest znowu **Jeszcze
  nie umieszczone**.
- **Cofnij** przywraca pozycję, chyba że ktoś w międzyczasie zajął tę jednostkę.
- **Własne szablony szaf rack:** w **Ustawienia → Konto → Szablony → Meble** wybierz **Szafa rack**
  w sekcji **Przegródki**, potem **Wysokość (U)**, **Numeracja**, **Szerokość szafy rack** (19″ lub
  10″) i **Montaż**. Szafa rack nie ma przegródek, więc nie ma dla nich nazw ani kodów. Szablon
  pojawia się obok wbudowanych szaf przy dodawaniu mebla i tworzy taką szafę; **Zacznij od** bierze
  wbudowaną szafę, a **Kopiuj** kopiuje Twoją.
- **Przenoszenie sprzętu** na stronie szafy: przeciągnij urządzenie na wolne jednostki (myszą) albo
  naciśnij **Przenieś**, potem strzałki w górę i w dół, przy czym każdy krok jest odczytywany
  („U9, pełna głębokość”), i Enter, aby odłożyć, lub Escape, aby wrócić (przeniesienie fokusu
  gdzie indziej też przywraca poprzednią pozycję). Nic nie jest zapisywane, dopóki urządzenie nie
  zostanie odłożone; **Cofnij** przywraca je na miejsce.
- **Umieść tu coś** na wolnych jednostkach: znajdź przedmiot w tej lokalizacji po nazwie lub kodzie
  albo wpisz nazwę w polu **Albo dodaj nowy przedmiot**, a potem podaj, gdzie stoi, w arkuszu, który
  otworzy się przy tych jednostkach. Przedmiot z innego miejsca przenosi się do szafy po zapisaniu;
  jeśli jego jednostka została w międzyczasie zajęta, wraca tam, gdzie był.
- **Zmień szafę rack** zmienia jej **Wysokość (U)** i **Numeracja**. Sprzęt zostaje na miejscu;
  zmieniają się tylko numery jego jednostek. Mniejsza liczba jednostek jest odrzucana, dopóki
  sprzęt stoi ponad nowym szczytem („Switch jest nad U10: najpierw przenieś ten sprzęt niżej.”).
- **Skonfiguruj jako szafę rack:** miejsce narysowane na mapie jako szafa serwerowa lub wisząca ma na
  swojej stronie **Skonfiguruj jako szafę rack**, z liczbą jednostek jego kształtu. To, co w nim
  jest, zostaje, jako **Jeszcze nie umieszczone**. **Cofnij** wycofuje konfigurację, dopóki nie
  umieścisz w szafie sprzętu.
- **Adresy jednostek:** szafa z własnym kodem ma adres każdej jednostki – swój kod, a po nim
  jednostkę: `RACK1-U12`. Zeskanuj go lub wyszukaj, aby otworzyć sprzęt w tej jednostce albo szafę
  przy tej jednostce, gdy jest wolna; ten sam kod na szafach w dwóch lokalizacjach pyta, o którą
  chodzi. Prawdziwy kod, numer seryjny lub kod kreskowy o tej treści zawsze ma pierwszeństwo.
  Adresy wymagają połączenia.
- **Offline** strona szafy czyta dane z kopii na telefonie; przenoszenie sprzętu czeka na
  połączenie.
- **Aplikacje AI** potrafią to samo: `create_place` przyjmuje szablon szafy z `units` i
  `numbering`; `update_place` przyjmuje `rack` (`units`, `numbering`, `width` 19 lub 10, `mount`
  floor lub wall), aby skonfigurować miejsce jako szafę rack albo zmienić szafę; `update_thing`
  przyjmuje `rack_units` i `rack_at`; a `search_things` znajduje sprzęt pod adresem
  ([klienci MCP](/pl/users/mcp-clients/#narzędzia)).

## Ikona lokalizacji

Każda lokalizacja może mieć własną ikonę, żeby Dom, Garaż i magazynek wyglądały inaczej.

- **Wybór:** **Ustawienia lokalizacji → Ogólne → Ikona**, dla właścicieli i administratorów.
  **Zmień ikonę** otwiera ten sam wybór ikon co przy typach: najpierw domy, budynki i inne miejsca,
  a wyszukiwarka znajduje każdą inną ikonę. Wybranie ikony od razu ją zapisuje.
- **Gdzie ją widać:** w menu, na ekranie Start i Więcej, na liście lokalizacji w Ustawieniach (także
  usuniętych), w wyszukiwaniu, na stronie lokalizacji i w środku jej grafu.
- **Bez wybranej ikony:** widać ikonę rodzaju, jak wcześniej. **Użyj ikony rodzaju** wraca do niej.
- Każdy, kto może otworzyć lokalizację, widzi jej ikonę. Historia pokazuje, kto ją zmienił i kiedy.
  Eksport lokalizacji ją zawiera, a import tego eksportu ją przywraca.

## Wymiary: czy się zmieści?

Miejsce może mieć wymiary, przedmiot też ([Przedmioty](/pl/users/things/#rozmiar)), więc Kept może
powiedzieć, czy przedmiot się zmieści, zanim go przeniesiesz.

- **Wnętrze miejsca:** na jego stronie **Rozmiar → Dodaj wymiary**: szerokość, głębokość i wysokość
  wewnątrz, w Twoich jednostkach (**Ustawienia → Ja → Wyświetlanie → Jednostki**). Szafka,
  szuflada, półka. Podaj wszystkie trzy albo żadnego.
- **Meble** przyjmują też wymiary **Na zewnątrz**, a każda przegródka bierze z nich swoje wnętrze:
  szerokość dzieloną między kolumny i wysokość między rzędy, minus płyty tak, jak rysuje je mapa
  (rama i przegrody regału z przegródkami; płyty 18 mm, cokół i plecy regału na książki lub komody;
  słupki i półki regału, otwartego ze wszystkich stron, z górną półką liczoną najwyżej na 40 cm).
  Strona przegródki pokazuje **Z wymiarów mebla** z nazwą mebla. Nadaj przegródce własne wnętrze,
  gdy jej półka jest gdzie indziej; jej własne ma pierwszeństwo. Regał z przegródkami bez wymiarów
  przyjmuje przegródki 33 cm, takie, jakie rysuje dla niego mapa.
- **Przy przenoszeniu przedmiotu** z wymiarami w miejsce z określonym wnętrzem, także do pudełka,
  arkusz przeniesienia pokazuje **Mieści się**, **Mieści się po obróceniu** (o ćwierć obrotu na
  podłodze: szerokość i głębokość zamienione) albo co jest za duże i o ile, w ustawieniu, które
  wypada najbliżej: **Za szerokie o 4 cm i za wysokie o 2 cm**. Kept nigdy nie kładzie przedmiotu na
  boku i nigdy nie blokuje przeniesienia: miękkie pudełko się ściśnie, a pokrywkę można zdjąć. Gdy
  wymiary po którejś stronie są nieznane, nic nie mówi.
- **Pomieszczenia** nie mają tu wymiarów: wymiary pomieszczenia to jego prostokąt na
  [mapie](/pl/users/location-map/#rzeczywiste-wymiary-pomieszczenia).
- **Szafy rack:** sprzęt z wymiarami jest sprawdzany z szerokością i głębokością szafy (jego
  wysokość to jego jednostki). Otwór szafy 19″ ma 450 mm, chyba że podasz szafie wnętrze; jej
  głębokość liczy się, gdy ją podasz. Strona szafy, **Umieść** i strona przedmiotu pokazują **Za
  głębokie o 5 cm**; pozycja i tak zostaje zapisana, bo głęboki sprzęt może wystawać z tyłu.
- **Aplikacje AI:** `add_thing` i `update_thing` przyjmują `size` (wymiary zewnętrzne) i `inside`,
  a `update_place` – `inside` i `outside`, każde jako `[width, depth, height]` w milimetrach, null,
  aby je wyczyścić; `get_thing` je zwraca ([klienci MCP](/pl/users/mcp-clients/#narzędzia)).

## Położenie lokalizacji

Położenie lokalizacji pozwala funkcji **Zaproponuj, gdzie jestem** w Dodawaniu wybrać ją, gdy w
niej jesteś ([Kept na telefonie](/pl/users/phone-app/#aparat-galeria-i-skanowanie)).

- **Ustawianie:** **Ustawienia lokalizacji → Ogólne → Położenie**, dla właścicieli i
  administratorów. **Użyj mojego obecnego położenia** odczytuje raz położenie telefonu (przeglądarka
  najpierw pyta) i wypełnia **Szerokość geograficzna** i **Długość geograficzna**; możesz też
  wpisać je w stopniach, np. 30.0444 i 31.2357. Potem **Zapisz**. **Usuń położenie** je czyści.
  Osobiste nie ma położenia: jest tam, gdzie Ty.
- **Przez zwykłe HTTP** przeglądarki odmawiają podania położenia: wpisz je ręcznie.
- **Otwórz na mapie** otwiera OpenStreetMap z zapisanym położeniem w nowej karcie. Dopiero wtedy
  położenie opuszcza Kept.
- **Jak blisko:** Dodawanie proponuje lokalizację, gdy telefon jest w promieniu 150 m od jej
  położenia, a jeśli pasują dwie – bliższą. 150 m obejmuje dom z ogrodem plus zwykły błąd telefonu
  w budynku, a nadal odróżnia dwie ulice.
- **Kto je widzi:** właściciele i administratorzy, na tej stronie; oraz telefony osób, które dodają
  tam przedmioty, na potrzeby podpowiedzi. Przeglądający i linki do udostępniania nigdy go nie
  dostają. Historia mówi, że położenie się zmieniło, kto je zmienił i kiedy, nigdy gdzie. Eksport
  lokalizacji je zawiera, a import tego eksportu je przywraca.

## Ukrywanie lokalizacji Osobiste

Każdy dostaje lokalizację **Osobiste**. Jeśli jej nie potrzebujesz, włącz **Ukryj lokalizację
„Osobiste”** w **Ustawienia → Ja → Twoje lokalizacje**, a wyłącz, aby w każdej chwili znowu ją
pokazać. To Twoje własne ustawienie: nikt inny nie widzi zmiany.

- **Znika z:** listy lokalizacji w menu, ekranu Start, list, wyszukiwania i ich filtrów. Moduł,
  którego używa tylko Osobiste (np. Pojazdy), znika z menu razem z nią.
- **Bez zmian:** wszystko, co w niej jest. Link do Osobiste lub do przedmiotu w niej nadal się
  otwiera. Ukrycie to porządek, a nie ochrona: niczego nie blokuje.
- **Przypomnienia nadal docierają**, jako powiadomienia, w podsumowaniu i w kalendarzu. Wyłączysz
  je w **Ustawienia → Ja → Powiadomienia**, gdzie Osobiste nadal jest na liście.
- **Dodawanie** zaczyna w Twojej innej lokalizacji albo w Osobiste, jeśli nigdzie indziej nie możesz
  dodawać przedmiotów.
- **Import** proponuje inne lokalizacje, których jesteś właścicielem lub administratorem, albo
  Osobiste, jeśli takich nie ma. Wcześniejszy import nadal otwiera się z Aktywności, dokądkolwiek
  trafił.
- **Zachowaj dostęp offline** w **Ustawienia → To urządzenie** zachowuje wiersz Osobiste, dopóki jej
  kopia jest na urządzeniu, więc możesz ją wyłączyć.
- **Eksportuj moje dane** obejmuje pierwszą inną lokalizację, której jesteś właścicielem, a
  Osobiste zostaje w **Eksportuj lokalizację**. Jeśli nie masz innej własnej lokalizacji, obejmuje
  Osobiste.
- **Twój osobisty klucz AI** płaci też za lokalizację, której jesteś właścicielem i z której korzystasz
  tylko Ty, gdy konto tej lokalizacji nie ma własnego klucza. Nigdy nie płaci za lokalizację
  udostępnioną.
- **Asystent** pomija Osobiste, chyba że otworzysz go z Osobiste. **Połączenia** (tokeny osobiste i
  połączone aplikacje) zachowują przyznane im lokalizacje, ukryte czy nie.

Nie możesz jej ukryć, dopóki to Twoja jedyna lokalizacja. Jeśli później stanie się Twoją jedyną
lokalizacją (odejdziesz, ktoś Cię usunie, inna lokalizacja zostanie usunięta), sama znowu się
pokaże i ukryje się ponownie, gdy będziesz mieć inną.

## Powiązane

- [Codzienne użytkowanie](/pl/users/everyday-use/), aby zobaczyć szerszy obraz.
- [Tagi](/pl/users/tags/) – czym przedmiot jest, oprócz tego, gdzie jest.
- [Udostępnianie lokalizacji](/pl/users/everyday-use/#udostępnianie-lokalizacji), aby wpuścić do niej
  innych.
