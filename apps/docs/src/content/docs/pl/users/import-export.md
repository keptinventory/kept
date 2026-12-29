---
title: Import i eksport
description: Przenieś przedmioty z arkusza, z Homebox albo z innego Kept i wyeksportuj lokalizację w całości, razem z kopią, którą przeczytasz bez Kept.
---

Import i eksport znajdziesz w sekcjach **Ustawienia → Import** i **Ustawienia → Eksport**. Oba są dla
**właścicieli i administratorów** lokalizacji, działają w tle na serwerze i wymagają połączenia z
internetem. Jeśli przenosisz cały serwer albo gospodarstwo domowe między serwerami, zobacz też
[przeniesienie na nowy serwer](/pl/admin/move-server/).

## Importowanie

**Ustawienia → Import** pyta, skąd pochodzą dane:

| Źródło | Co to jest |
|---|---|
| **Arkusz kalkulacyjny (CSV)** | Jeden przedmiot w wierszu, z wierszem nagłówka, który nazywa kolumny; także eksport arkusza z samego Homebox |
| **Eksport z Homebox** | Plik ZIP z Homebox v0.26.1 lub nowszego, zalecany v0.27.0 (Collection → Tools → Backup & Restore → Create Backup → Download) |
| **Eksport z Kept** | Lokalizacja wyeksportowana z tego Kept albo z innego |

Każdy import jest sprawdzany, zanim cokolwiek zostanie zapisane: **Sprawdź import** pokazuje
**Co zrobi import**, wiersz po wierszu, z powodem przy wszystkim, co pomija. Potem import rusza z
paskiem postępu. Możesz opuścić stronę; import trwa dalej, a Ustawienia → Import pokazują, jak daleko
doszedł. Jeśli się zatrzyma, **Wznów** kontynuuje od ostatniego wiersza. **Anuluj import** zachowuje
to, co już zaimportowano.

Ponowne uruchomienie tego samego importu pomija to, co już przeniósł, więc kolejne uruchomienie nigdy
nie tworzy duplikatów. Archiwum (ZIP) może mieć do 5 GB. Zaimportowane przedmioty trafiają od razu jako
potwierdzone, a nie do Odebranych. Szkice z eksportu Kept zostają szkicami (niżej).

### Arkusz kalkulacyjny (CSV)

1. **Wybierz plik** i lokalizację, do której ma trafić: taką, której jesteś właścicielem albo
   administratorem. Plik może mieć najwyżej 10 000 wierszy (8 MB); większy podziel. Pod plikiem
   **Kolumny, które odczytuje Kept** wymienia każdą kolumnę, którą Kept rozumie, a
   **Pobierz przykładowy plik CSV** daje mały plik na start.
2. **Dopasuj kolumny.** Dla każdej kolumny wybierz pole, do którego trafia, w tym **Pole typu…** dla
   własnych pól Twoich typów. Jedna kolumna musi być nazwą: każdy przedmiot jej potrzebuje.
3. **Kilka decyzji:**
   - Kolumna miejsca, taka jak `Garage > Shelf A`, tworzy pomieszczenia i miejsca: wybierz separator i
     to, czy zaznaczyć **Utwórz miejsca wymienione w pliku, których jeszcze nie ma**.
   - Gdzie trafiają wiersze bez miejsca (domyślnie do Bez miejsca).
   - Jak zapisane są daty (Kept odczytuje to z pliku, gdy może) i waluta dla wierszy, które jej nie
     mają.
   - **Dopasuj kolumnę typu do Twoich typów po nazwie**, w każdym z języków Kept; gdy to wyłączone,
     typ trafia do notatek.
4. **Sprawdź import**, przeczytaj raport i zaimportuj.

Kolumny, które odczytuje Kept: nazwa, ilość, miejsce, typ, marka, model, numer seryjny, kod kreskowy,
kolor, stan, notatki, tagi, inne nazwy, data zakupu, cena, waluta, sklep, link do instrukcji, kod ze
starej etykiety, Twój własny kod, identyfikator wiersza (żeby ponowny import pominął ten wiersz) i
własne pola Twoich typów. Nagłówki w każdym z języków Kept są dopasowywane za Ciebie. Tagi i inne
nazwy oddzielasz przecinkami, cena to liczba bez symbolu waluty, a daty są zapisane w jeden sposób w
całym pliku. Data zakupu tworzy zakup, ze sklepem i ceną, jeśli wiersz je ma; cena albo sklep bez daty
trafiają do notatek. Tam, gdzie pieniądze są wyłączone, data i sklep nadal tworzą zakup, a cena i
waluta trafiają do notatek.

#### Arkusz z Homebox

Każdy Homebox potrafi wyeksportować arkusz (do v0.25: **Tools → Import/Export → Export
Inventory**). Homebox v0.10.3 i v0.11.0 zapisują go z tabulatorami jako separatorem
(`homebox-items.tsv`); Kept czyta oba formaty. Gdy kolumny są kolumnami Homebox (`HB.name`,
`HB.location`, …), Kept to mówi, sam dopasowuje kolumny i odczytuje to, co zwykły import arkusza by
pominął:

| Kolumna Homebox | Kept |
|---|---|
| `HB.asset_id` i link do przedmiotu w `HB.url` (v0.13 i nowsze) | Stare etykiety: wydrukowana etykieta Homebox otwiera przedmiot |
| `HB.sold_*` | Z kupującym albo ceną: przedmiot kończy jako sprzedany, z datą, kupującym, notatkami i ceną. Sama data sprzedaży trafia do notatek |
| `HB.archived` | Do wyboru: **Zarchiwizowane** (domyślnie), **W użyciu** albo **Pomiń**. Taki ze sprzedażą kończy jako sprzedany |
| `HB.warranty_expires`, `HB.lifetime_warranty` | Gwarancja od daty zakupu, tam, gdzie gwarancje są włączone |
| `HB.warranty_details`, `HB.insured` | Wiersze w notatkach |
| `HB.description`, `HB.notes` | Notatki, oddzielone pustym wierszem, z zachowanym Markdownem; wiersze dodane przez Kept idą po kolejnym pustym wierszu |

Cena 0 jest odczytywana jako brak ceny (Homebox zapisuje 0, gdy nie ustawiono żadnej), więc przedmiot
z datą zakupu i bez ceny i tak przychodzi ze swoim zakupem: datą i sklepem. Tam, gdzie pieniądze są
wyłączone, cały zakup trafia do notatek, tak jak przy eksporcie ZIP. Wiersze lokalizacji, które
wymienia arkusz z v0.26 lub nowszego, są pomijane; miejsca powstają ze ścieżki lokalizacji każdego
przedmiotu. Arkusz nie przeniesie zdjęć, plików, konserwacji ani przedmiotów w przedmiotach, a pola
własne są importowane tylko wtedy, gdy dopasujesz je do pola typu. Do tego wszystkiego użyj eksportu
ZIP.

### Eksport z Homebox

Kept czyta własny eksport ZIP z Homebox, w którym jest wszystko, łącznie z plikami. W Homebox otwórz
**Collection → Tools → Backup & Restore**, wybierz **Create Backup** i kliknij **Download** przy kopii,
gdy pojawi się na liście. Ta funkcja jest dostępna od Homebox v0.26: użyj v0.26.1 lub nowszego (obraz
Docker v0.26.0 gubi załączniki), a jeśli możesz, v0.27.0. Homebox starszy niż v0.26 nie ma eksportu:
zobacz [przejście ze starszego Homebox](#przejście-ze-starszego-homebox). ZIP bez pliku
`manifest.json` z Homebox zostaje odrzucony z tą wskazówką.

:::tip[Jeśli Homebox pokazuje „Topic has been Shutdown”]
Homebox v0.26 robi jeden eksport po każdym uruchomieniu. Uruchom Homebox ponownie i wyeksportuj
jeszcze raz albo zaktualizuj go do v0.27.0, który nie ma tego ograniczenia.
:::

Po przesłaniu pliku Kept pokazuje kolekcję i datę jej eksportu. Wybierz
**Nowa lokalizacja** albo **Lokalizacja, którą zarządzasz**; w tej drugiej przedmioty, które już tam
są, zostają, a ponowne uruchomienie dodaje tylko to, co nowe. Nowa lokalizacja powstaje dopiero wtedy, gdy
klikniesz **Import**, nie wcześniej: import, który zostawisz na etapie sprawdzania, niczego po sobie nie
zostawia. **Połącz z Homebox (opcjonalnie)** odczytuje walutę kolekcji, której ZIP nie przenosi: podaj
adres Homebox i klucz API albo e-mail i hasło. Są użyte raz i nigdy nie są zapisywane.

Dla nowej lokalizacji następny krok to **Co śledzić**: **Podstawowy** (pomieszczenia, pudełka,
etykiety i wyszukiwanie), a do tego, już zaznaczone, to, czego używa kopia: **Ceny przy 10
przedmiotach** włącza pieniądze, **5 gwarancji** włącza gwarancje, **2 wpisy konserwacji** włącza
harmonogramy. Odznacz któreś, a te dane zostaną w notatkach przedmiotów jako tekst, z którego później
nie da się zrobić wpisów. Kopia bez żadnej z tych rzeczy zaczyna od samego zestawu Podstawowy.
**Także dla Osobiste** daje Twojej lokalizacji Osobiste to samo, więc menu pokazuje tylko to, co
śledzisz. Oba ustawienia zmienisz w dowolnej chwili w sekcji **Ustawienia lokalizacji → Co śledzić**;
wyłączenie czegoś nigdy niczego nie usuwa.

Potem wybierz:

- **Ceny są w**: waluta, o którą Kept pyta tylko wtedy, gdy kopia ma ceny. Wybór zmienia tylko opis
  kwot; nie przelicza ich.
- **Zarchiwizowane przedmioty**: **Zarchiwizowane** (domyślnie: zarchiwizowane także w Kept, nadal
  Twoje, odłożone), **W użyciu** albo **Pomiń**. Zarchiwizowany przedmiot z kupującym albo ceną kończy
  jako sprzedany.
- **Przedmioty z ilością 0**: **Zachowaj 0 lub zarchiwizuj** (domyślnie: typ, który się zużywa,
  zachowuje 0, a wszystko inne przychodzi zarchiwizowane), **Ustaw 1** albo **Pomiń**. Każdy, który
  przychodzi, ma w notatkach „Quantity in Homebox: 0”. Przedmiot, w którym są inne przedmioty, nigdy
  nie jest archiwizowany ani pomijany z powodu swojego 0, a lokalizacja, która staje się pudełkiem, nie
  ma ilości do sprawdzenia.
- **Dodaj pole tak/nie „Ubezpieczony”** i **Pomiń startowe miejsca i tagi Homebox** (osiem pomieszczeń
  i sześć tagów, od których zaczyna każda nowa kolekcja Homebox, jeśli są nieużywane).
- **Te wyglądają jak pudełka**: lokalizacje nazwane jak pudełko albo skrzynka (Box 01, Bin 2,
  Kiste 3…), w których nie ma innej lokalizacji. Zaznacz je albo kliknij **Zaznacz wszystkie**, a
  przyjdą jako pudełka: przedmioty, które mieszczą przedmioty, ze swoimi tagami i zawartością. Pozostałe
  przyjdą jako miejsca.
- **Własne pola**: dla każdego **Dodaj do typu** albo **Zachowaj w notatkach**.
- **Typy**: dla każdego typu Homebox typ Kept, **Nowy typ…** z nazwą, którą wpiszesz, albo
  **Bez typu**. Własne typy Homebox 0.27, `global.item` i `global.location`, są odczytywane jako
  **Przedmiot** i **Lokalizacja**, tak jak w Homebox; ogólny **Przedmiot** zaczyna jako **Bez typu**.

Sprawdzenie wymienia każdy wpis, któremu trzeba się przyjrzeć, każdy z opisem tego, co się z nim stało,
a strona importu zachowuje tę listę po imporcie: otwórz ją z sekcji **Aktywność** (Uruchomiono import).

Co zostaje przeniesione:

| Homebox | Kept |
|---|---|
| Kolekcja | Jedna lokalizacja |
| Lokalizacje (zagnieżdżone) | Pomieszczenia i miejsca, z zachowaniem drzewa |
| Przedmioty | Przedmioty; przedmiot, w którym są inne, staje się pudełkiem, ale nigdy cały jego typ |
| Opis i notatki | Notatki przedmiotu: opis, pusty wiersz, potem notatki, z zachowanym Markdownem |
| Producent, model, numer seryjny | Marka, model, numer seryjny |
| Data zakupu, sklep i cena | Zakup ze sklepem i ceną, jeśli ją ma (0 z Homebox to brak ceny). Sklep albo cena bez daty trafiają do notatek |
| Gwarancja, gwarancja dożywotnia | Gwarancja |
| Szczegóły sprzedaży | Z kupującym albo ceną (większą niż 0): przedmiot kończy jako sprzedany, z datą, ceną, kupującym i notatkami. Sama data sprzedaży to nie sprzedaż: przedmiot zostaje w użyciu, a data trafia do notatek |
| Tagi | Tagi z kolorami (zagnieżdżone tagi spłaszczone) |
| Zdjęcia, instrukcje, paragony, pliki gwarancji | Zdjęcia, instrukcje, paragon zakupu, dokument gwarancji |
| Linki | Linki. Link do dokumentu w [Paperless-ngx](/pl/users/paperless/), z którym połączona jest lokalizacja (ten sam adres), przychodzi jako powiązanie z Paperless, takie jak tworzy **Powiąż z Paperless**, z tytułem z Paperless (z Homebox, jeśli Paperless go nie poda; raport mówi, ile ich jest); połącz Paperless przed importem |
| Wykonana konserwacja | Wpisy serwisowe |
| Zaplanowana konserwacja | Jednorazowe harmonogramy |
| Szablony | Szablony konta, na ile da się je odwzorować |

Powiadomienia, członkowie i role nie są importowane. Tam, gdzie moduł jest w lokalizacji wyłączony,
tekst tego wpisu trafia do notatek przedmiotu. Opis lokalizacji nie jest zachowywany (miejsca nie mają
notatek); sprawdzenie wymienia każdy taki opis.

Homebox zapisuje daty, których nikt nie wpisał: niektóre aktualizacje wypełniają puste pola dat, a
kopia może zapisać pustą datę jako ostatni dzień roku 0. Kept odczytuje datę sprzed roku 1000 jako brak
daty, a sprzedaż wymaga kupującego albo ceny.

#### Naprawa wcześniejszego importu

Importy sprzed Kept 1.13.0 zamieniały ilość 0 na 1, robiły z całego typu typ pudełka, gdy jeden z
jego przedmiotów zawierał inny (więc każdy przedmiot tego typu otwierał się na pustej karcie
Zawartość), i mogły utworzyć typ o nazwie `global.item`. Importy sprzed 1.14.1 kończyły przedmiot jako
sprzedany, gdy Homebox miał tylko datę sprzedaży. Otwórz import z sekcji **Aktywność** (Uruchomiono
import): **Napraw ten import** wymienia z nazwy to, co może naprawić:

- **Zarchiwizuj przedmioty, które miały w Homebox ilość 0** (nadal w użyciu, z ilością 1);
- **Zmień typ z powrotem w zwykły typ** (przedmiot, w którym są inne, zostaje pudełkiem);
- **Zmień nazwę `global.item` na Przedmiot**;
- **Przywróć do użytku przedmioty oznaczone jako sprzedane tylko na podstawie daty**: sprzedane bez
  kupującego i bez ceny, i niezmienione od tamtej pory. Przedmiot zarchiwizowany w Homebox też wraca do
  użytku: zarchiwizuj go ponownie ręcznie.

Zaznacz, co chcesz, i kliknij **Napraw**. Jedno **Cofnij** odwraca wszystko.

**Stare etykiety nadal działają.** Każdy identyfikator zasobu Homebox (`000-001`) zostaje zapamiętany
i wymieniony przy przedmiocie w sekcji **Twoje kody**. Skaner Kept rozpoznaje etykietę Homebox i
otwiera zaimportowany przedmiot; jeśli skierujesz starą nazwę hosta Homebox na Kept, zadziała też
skanowanie zwykłym aparatem telefonu. Długie identyfikatory przedmiotów i lokalizacji z Homebox (te z
linków na etykietach) są zapamiętane do skanowania, ale nie są wymieniane. Zaimportowane przedmioty
dostają własne kody Kept, które nie pojawiają się na listach, dopóki nie wydrukujesz ich etykiet.

**Nie używasz starych etykiet?** Usuń identyfikatory zasobów: pojedynczo ikoną kosza obok kodu przy
przedmiocie albo wszystkie w lokalizacji naraz przyciskiem **Usuń kody Homebox** w sekcji
**Ustawienia → lokalizacja → Ogólne → Twoje własne kody**, dostępnym dla właścicieli i administratorów;
najpierw mówi, ile ich jest. Jedno **Cofnij** przywraca je. Kody dodane przez Ciebie zostają, podobnie
jak długie identyfikatory Homebox, więc etykieta z linkiem do jednego z nich nadal otwiera swój
przedmiot.

### Przejście ze starszego Homebox

Homebox starszy niż v0.26 nie potrafi utworzyć eksportu ZIP. Są dwie drogi:

- **Wszystko, łącznie ze zdjęciami i konserwacją:** zaktualizuj kopię Homebox do v0.27.0 i wyeksportuj
  ZIP z tej kopii. Przetestowane od Homebox v0.10.3 (ostatniego wydania oryginalnego
  `hay-kot/homebox`) prosto do v0.27.0.
- **Szybciej, ale mniej:** zaimportuj jego [arkusz](#arkusz-z-homebox).

Aktualizacji nie da się cofnąć (od v0.23 mówią to własne informacje o wydaniu Homebox), więc odbywa
się na kopii, a Twój Homebox zostaje bez zmian:

1. **Zatrzymaj Homebox i skopiuj jego folder danych**, ten zamontowany jako `/data` (`homebox.db` z
   plikami `-wal` i `-shm` oraz załączniki). Oryginał zachowaj jako kopię zapasową.
2. **Uruchom Homebox v0.27.0 na kopii.** Homebox jest teraz pod adresem
   `ghcr.io/sysadminsmedia/homebox`; v0.26 i nowsze wymagają `HBOX_AUTH_API_KEY_PEPPER`, czyli co
   najmniej 32 losowych znaków:

   ```sh
   docker run --rm -p 7745:7745      -e HBOX_AUTH_API_KEY_PEPPER="$(openssl rand -hex 24)"      -v /path/to/homebox-copy:/data      ghcr.io/sysadminsmedia/homebox:0.27.0
   ```

   Pierwsze uruchomienie aktualizuje bazę danych za jednym razem. Dodaje też osiem startowych
   pomieszczeń Homebox, które Kept domyślnie pomija, gdy są puste.
3. **Zaloguj się** swoim zwykłym kontem i otwórz **Collection → Tools → Backup & Restore**.
   Wybierz **Create Backup**, a potem kliknij **Download** przy kopii, gdy pojawi się na liście.
4. **Zaimportuj ją do Kept** jako [eksport z Homebox](#eksport-z-homebox).
5. Po zakończeniu importu zatrzymaj kopię i ją usuń.

Zdjęcia dodane, zanim Homebox zaczął zapisywać typy plików, też przechodzą: Kept sam sprawdza każdy
plik.

### Eksport z Kept

Eksport z Kept zawsze importuje się jako **Nowa lokalizacja**, z przedmiotami, miejscami, plikami,
protokołami stanu, przeprowadzkami i historią, a także z położeniem lokalizacji, jeśli je ma (dla
[Zaproponuj, gdzie jestem](/pl/users/phone-app/#aparat-galeria-i-skanowanie)). Jeśli zawiera wartości
tajne, kliknij **Odblokuj pola tajne** i podaj hasło wybrane przy eksporcie; bez niego importuje się
wszystko inne. Odblokowanie wymaga HTTPS: przez zwykłe HTTP ekran importu o tym mówi i importuje
resztę. **Osoby do zaproszenia** wymienia, kto współdzielił lokalizację; import nikogo nie zaprasza,
więc zaproś każdą osobę samodzielnie.

**Protokoły stanu** wracają z dniami, notatkami, pomieszczeniami i zdjęciami, a każde zdjęcie zachowuje
czas, w którym Kept je pierwszy raz otrzymał. Zakończony protokół wraca zakończony z tym samym czasem i
pozostaje zablokowany. Na nowym serwerze zdjęcia i zakończenie są zapisane na osobę, która je
zaimportowała; historia nadal pokazuje, kto co zrobił przed importem.

**Przeprowadzki** wracają ze swoimi pudełkami: numerem, stanem i pomieszczeniem, do którego trafia
każde pudełko, a zakończona przeprowadzka znowu jest zakończona. Przeprowadzka do innej lokalizacji
przychodzi jako przeprowadzka w obrębie nowej lokalizacji, a jej pomieszczenia trzeba wybrać ponownie.

**Szkice** zostają szkicami: przedmiot czekający w Odebranych, z dodawania albo z połączonej
aplikacji, czeka też w Odebranych nowej lokalizacji, ze swoim zakupem, podobnie jak paragon, który
wciąż czeka na przejrzenie.

Eksport utworzony przez nowszą wersję Kept niż serwer, do którego importujesz, może zostać odrzucony:
najpierw zaktualizuj ten serwer.

### Historia pojazdu z LubeLogger

Na karcie Podsumowanie pojazdu **Importuj z aplikacji LubeLogger** przyjmuje plik CSV, który
LubeLogger eksportuje dla jednego pojazdu: tankowania, wpisy serwisowe (także naprawy i ulepszenia)
albo odczyty licznika przebiegu, jeden plik naraz. Kept czyta plik, mówi, jakiego jest rodzaju, i
zgaduje, jak zapisane są daty i liczby dziesiętne (LubeLogger zapisuje je w języku swojego serwera);
zmień jedno albo drugie, jeśli Kept źle zgadł, i powiedz, czy paliwo jest w litrach, czy w galonach.
**Sprawdź** pokazuje, co zostałoby dodane i których wierszy nie da się dodać, i dlaczego; **Import**
dodaje je, od najstarszych, z odczytami licznika przebiegu. Ponowny import tego samego pliku niczego
nie dodaje. Importować mogą właściciele i administratorzy lokalizacji.

### Słowa do wyszukiwania po imporcie

Gdy podłączony jest dostawca AI, na końcu importu może się pojawić propozycja
**Dodać słowa do wyszukiwania za pomocą AI?**, z szacunkiem, ile tokenów to zajmie. Działa w tle i
dodaje aliasy w językach lokalizacji, tak jak dostają je dodawane przedmioty
([Dostawcy AI](/pl/users/ai-providers/)).

## Eksportowanie

**Ustawienia → Eksport** ma dwa rodzaje:

- **Eksportuj lokalizację**, której jesteś właścicielem albo administratorem: zawsze jest w nim każdy
  przedmiot, miejsce, zdjęcie, dokument, protokół stanu i przeprowadzka.
- **Eksportuj moje dane**: Twoja lokalizacja Osobiste z plikami, Twój profil i preferencje oraz Twoje
  własne wywołania AI. Gdy [Osobiste jest ukryte](/pl/users/locations/#ukrywanie-lokalizacji-osobiste), eksport obejmuje
  pierwszą inną lokalizację, której jesteś właścicielem, a Osobiste jest w **Eksportuj lokalizację**.

**Co zawiera** poza tym: przedmioty zarchiwizowane i zakończone (sprzedane, oddane, wyrzucone), kosz,
historię, wywołania AI i **Kopia, którą przeczytasz bez Kept**: strony internetowe, arkusze, miniatury
i paragony, które otworzysz w każdej przeglądarce, opcjonalnie z PDF-em inwentarza, w wybranym przez
Ciebie języku.

**Dołącz tajne wartości** jest dla właściciela lokalizacji. Wartości tajne są szyfrowane hasłem o
długości co najmniej 12 znaków, wpisanym dwa razy. Każdy, kto ma plik i hasło, odczyta wszystkie
tajne wartości w nim, a Kept nie odzyska zapomnianego hasła. Kopia do czytania nigdy nie zawiera
tajnych wartości.

Eksport bez tajnych wartości pomija każdą z nich i to zaznacza: każdy przedmiot albo miejsce, które
miało taką wartość, wymienia pole w `secretsWithheld`, manifest je zlicza, a kopia do czytania ma o tym
wiersz. Importuje się jak każdy inny eksport; te pola przychodzą puste. Przez zwykłe HTTP to jedyny
rodzaj (**Dołącz tajne wartości** wymaga HTTPS, [Kept w sieci domowej](/pl/install/home-network/)).

Eksport powstaje w tle; dostaniesz powiadomienie, gdy będzie gotowy. Każdy eksport zostaje na liście,
gotowy do pobrania przyciskiem **Pobierz**, przez siedem dni. Każdy plik w ZIP-ie ma datę utworzenia
eksportu.

### Eksporty i kopie zapasowe

Eksport to coś, co zabierasz ze sobą: jedna lokalizacja, czytelna wszędzie, do zaimportowania do
każdego Kept. Nocna kopia zapasowa serwera to coś innego i obejmuje cały serwer; zawiera też kopię do
czytania każdej lokalizacji ([kopie zapasowe](/pl/admin/backups/)). Usuwanie lokalizacji proponuje
**Najpierw wyeksportuj**.

## Przenoszenie między serwerami

Żeby przenieść jedno gospodarstwo domowe na inny serwer Kept: wyeksportuj lokalizację (z tajnymi
wartościami, jeśli ich potrzebujesz), a potem zaimportuj tam ZIP jako eksport z Kept. Wydrukowane
etykiety nadal działają: etykieta zachowuje swój kod, gdy ten kod jest wolny na nowym serwerze, a gdy
nie jest, stara etykieta i tak otwiera przedmiot. Żeby przenieść cały serwer ze wszystkimi kontami,
użyj zamiast tego kopii zapasowej. Obie drogi opisuje
[przeniesienie na nowy serwer](/pl/admin/move-server/).
