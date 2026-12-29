---
title: Pierwsze minuty
description: Przejmij nowy serwer Kept kodem konfiguracji, utwórz swój pierwszy dom, dodaj przedmioty, zaproś inne osoby oraz wybierz język i motyw.
---

Ta strona zaczyna się w chwili, gdy Kept już działa i możesz otworzyć jego adres. Instalację opisuje
strona [Instalacja z Docker Compose](/pl/install/compose/).

## 1. Przejmij serwer kodem konfiguracji

Przy pierwszym uruchomieniu bez administratora Kept wypisuje w logach jednorazowy kod konfiguracji,
w postaci `KEPT SETUP CODE: K7Q-2M9`. Gdy otworzysz adres Kept, trafisz na ekran
**Skonfiguruj ten serwer Kept**, który ma trzy kroki:

1. **Kod konfiguracji.** Wpisz sześć znaków. Myślnik jest opcjonalny, a wielkość liter nie ma
   znaczenia. Po użyciu kod przestaje działać. Nie masz już logów? `kept admin setup-code` wydaje nowy
   ([jak to zrobić w Compose](/pl/install/compose/#3-dokończ-konfigurację)).
2. **Pierwsze konto.** Imię, e-mail i hasło o długości co najmniej 8 znaków. To konto jest
   **administratorem serwera**: zarządza serwerem (użytkownicy, rejestracja, kopie zapasowe). Nie
   widzi, co jest w czyimś domu, dopóki ktoś go nie zaprosi.
3. **Opcje serwera.** Jeden przełącznik: **Pozwól każdemu, kto zna adres, utworzyć konto**. W
   przypadku domowników zostaw go wyłączonego: inne osoby dołączają przez zaproszenie albo Ty je
   dodajesz. Możesz to zmienić później w Ustawienia → Administracja.

Przycisk **Zakończ konfigurację** przenosi Cię na ekran Start.

:::caution[Dokończ od razu]
Dopóki konfiguracja nie jest zakończona, każdy, kto może otworzyć adres, może spróbować przejąć serwer.
:::

AI i wyszukiwanie kodów kreskowych nie są częścią konfiguracji. Kept działa bez nich, a AI możesz
podłączyć później ([Dostawcy AI](/pl/users/ai-providers/)).

## 2. Przeczytaj listę pierwszych kroków na ekranie Start

Ekran Start otwiera się sekcją **Pierwsze kroki**: to jeden wiersz z Twoimi postępami i następnym
krokiem, wyliczony z tego, co naprawdę zostało zrobione, więc kroki odhaczają się same. Strzałka rozwija
kroki:

| Krok | O co prosi |
|---|---|
| **Przełącz Kept na HTTPS** | Widzi go administrator serwera, dopóki Kept działa po zwykłym HTTP. Telefony blokują przez HTTP aparat, instalację Kept, powiadomienia push i położenie. Zobacz [HTTPS](/pl/install/https/). |
| **Utwórz swój pierwszy dom** | Lokalizacja, opisana niżej. |
| **Dodaj 3 przedmioty** | Kilka takich, które szkoda byłoby zgubić. |
| **Wydrukuj swoją pierwszą etykietę** | Gdy w lokalizacji włączone są Etykiety. |
| **Zaproś kogoś** | Link albo kod QR; nikt nie potrzebuje e-maila. |
| **Podłącz dostawcę AI** | Nie widzą go zaproszeni członkowie ani lokalizacje z wariantem Podstawowy. |
| **Zainstaluj na telefonie** | Odhacza się sam, gdy pierwszy raz otworzysz Kept z ikony na ekranie głównym. |

**×** ukrywa listę na stałe; **Pomoc → Lista pierwszych kroków → Przywróć** pokazuje ją znowu.
Znika sama, gdy wszystkie kroki są zrobione. Więcej o ekranie Start w
[codziennym użytkowaniu](/pl/users/everyday-use/#start).

## 3. Utwórz swój pierwszy dom

Każdy ma od początku lokalizację **Osobiste**: należy tylko do Ciebie (bez członków, zaproszeń i
linków do udostępniania) i to do niej trafia to, co dodasz bez lokalizacji. Zmień jej nazwę w
**Ustawienia lokalizacji → Ogólne**, a Kept pokaże nową nazwę wszędzie. Gdy masz już inną
lokalizację, możesz ją [ukryć](/pl/users/locations/#ukrywanie-lokalizacji-osobiste) w
**Ustawienia → Ja → Twoje lokalizacje**. Wspólne przedmioty powinny mieć własną lokalizację.
Wybierz **Utwórz swój pierwszy dom** (albo **Nowa lokalizacja** na ekranie Start):

1. **Jak nazywa się ta lokalizacja?** Nazwa, np. Dom albo Garaż, i jej rodzaj: Dom, Mieszkanie,
   Garaż, Boks magazynowy, Biuro, Dom letniskowy albo Inne.
2. **Pomieszczenia.** Szablon rodzaju wypełnia pomieszczenia i miejsca; zmień ich nazwy, usuń je
   albo wybierz **Dodaj pomieszczenie lub miejsce**. Każda lokalizacja ma też **Bez miejsca**, na
   przedmioty, które nie mają jeszcze miejsca. **Pomiń** zostawia tylko Bez miejsca.
3. **Co śledzić.** Trzy zestawy:
   - **Podstawowy**: szukanie rzeczy: pomieszczenia, pudełka, etykiety i wyszukiwanie.
   - **Domowy**: dochodzą paragony i gwarancje, przypomnienia, pożyczanie, dokumenty i pojazdy.
   - **Pełny**: dochodzi paliwo, rzeczy, które się kończą, hasła i kody, przeprowadzka oraz
     „Podłącz ChatGPT lub Claude”.

Strefa czasowa i waluta pochodzą z przeglądarki. Zmieniasz je, a także włączasz i wyłączasz
pojedyncze moduły, w sekcji **Ustawienia lokalizacji** (**Ogólne** i **Co śledzić**). Wyłączenie modułu
go ukrywa; nic nie zostaje usunięte.

## 4. Dodaj swój pierwszy przedmiot

Najszybciej przez **Dodawanie**, środkową kartę na telefonie: wyceluj aparat, naciśnij spust, a
przedmiot zapisze się tam, gdzie wskazuje chip miejsca u góry. Nazwa nie jest potrzebna w trakcie
dodawania: z podłączonym dostawcą AI Kept nada ją na podstawie zdjęcia; bez niego przedmioty bez
nazwy czekają na nią w sekcji **Odebrane**. Na komputerze **Dodaj tutaj** w pomieszczeniu albo
pudełku dodaje przedmiot przez formularz. [Codzienne użytkowanie](/pl/users/everyday-use/) opisuje
dodawanie, etykiety i resztę.

## 5. Zaproś inne osoby

Udostępnianie działa dla każdej lokalizacji osobno: osoba zaproszona do lokalizacji Dom widzi Dom i
nic więcej z Twoich rzeczy. Po utworzeniu lokalizacji ekran Start pokazuje kartę
**Zaproś osoby do lokalizacji „…”**; ta sama strona jest w
**Ustawienia lokalizacji → Członkowie → Zaproś**.

1. W polu **Rola** wybierz rolę, a w sekcji **Dostęp** opcję **Bez daty końcowej** albo
   **Do wybranej daty**. Tego
   dnia kończy się dostęp tej osoby i wszystkie tokeny, które utworzyła.
2. **Utwórz link z zaproszeniem.** Dostajesz link z przyciskiem **Kopiuj link** i kod QR z napisem
   **Zeskanuj telefonem tej osoby**. Link działa raz, przez 7 dni, i do chwili użycia widnieje w
   Członkach jako oczekujące zaproszenie, które możesz tam unieważnić.
3. **Wyślij e-mailem** działa tylko wtedy, gdy serwer ma skonfigurowany e-mail (`KEPT_SMTP_URL`).

Zaproszona osoba otwiera link, a potem dołącza swoim kontem albo zakłada nowe; gdy rejestracja jest
zamknięta, zaproszenie to jedyny sposób na utworzenie konta.

### Role

| Rola | Co może robić w tej lokalizacji |
|---|---|
| **Właściciel** | Wszystko, łącznie z zasadami uwierzytelniania dwuskładnikowego, przekazaniem i usunięciem. Właściciel jest jeden. |
| **Administrator** | Zaprasza i usuwa członków i przeglądających, zmienia ustawienia i moduły, importuje i eksportuje, tworzy linki do udostępniania i pakiety dla ubezpieczyciela, usuwa na stałe. Tylko właściciel nadaje i odbiera rolę administratora. |
| **Członek** | Dodaje, edytuje, przenosi, pożycza i wyrzuca do kosza przedmioty; zapisuje odczyty i serwisy; drukuje etykiety; korzysta z dodawania z AI. Widzi kwoty. |
| **Przeglądający** | Tylko ogląda i wyszukuje. Kwoty są ukryte, chyba że lokalizacja pozwala przeglądającym je widzieć; asystent odpowiada, ale niczego nie zmienia. |

Pełna macierz to `MATRIX` w
[`packages/shared/src/roles.ts`](https://github.com/keptinventory/kept/blob/main/packages/shared/src/roles.ts).

### Osoby bez e-maila

Dla dziecka albo rodzica bez e-maila właściciel lub administrator używa przycisku
**Dodaj osobę bez adresu e-mail** na stronie Członkowie. Kept tworzy **konto zarządzane** z nazwą
użytkownika i pokazuje jednorazowy kod (działa raz, przez 30 minut). Ta osoba loguje się przez
**Mam kod jednorazowy**, swoją nazwę użytkownika i kod, a potem sama wybiera hasło; Ty go nigdy nie
widzisz. Twórca konta (dopóki jest tam właścicielem lub administratorem) albo właściciel tej
lokalizacji może później wydać nowy kod, co wylogowuje konto wszędzie. Ta osoba może dodać e-mail i
przejąć konto. Konto zarządzane nie może być właścicielem lokalizacji, a jedna lokalizacja mieści
najwyżej 20 takich kont.

## 6. Język i motyw

**Ustawienia → Ja → Wyświetlanie** zawiera ustawienia wyświetlania na tym urządzeniu, stosowane,
zanim strona się narysuje:

- **Język**: العربية, Deutsch, English, Español, Français, Italiano, Polski, Українська, Tiếng Việt lub 简体中文.
  Otwórz listę albo zacznij pisać, żeby znaleźć język: po jego własnej nazwie, nazwie po angielsku
  albo w języku, którego używasz, a drobne literówki nie przeszkadzają (`german`, `deutsch` i
  `francais` – wszystkie działają). Arabski układa całą aplikację od prawej do lewej. Strony
  logowania mają taki sam wybór. Dopóki nie wybierzesz języka, Kept używa języka przeglądarki.
  E-maile i przypomnienia są w ostatnio wybranym języku.
- **Cyfry w języku arabskim**: zachodnie (0123) albo wschodnie (٠١٢٣), widoczne tylko wtedy, gdy
  językiem jest arabski. Krótkie identyfikatory i numery seryjne zawsze zostają przy cyfrach
  zachodnich.
- **Region**: określa, jak zapisywane są daty, liczby i kwoty, w każdym języku i niezależnie od
  niego: angielski z regionem Niemcy zapisuje `10.11.2026` i `1.234,50`, a każde słowo zostaje po
  angielsku. Otwórz listę albo zacznij pisać, żeby znaleźć region; przy każdym widać dzisiejszą
  datę i kwotę zapisane na jego sposób, a nazwy są w Twoim języku. **Automatycznie**, pierwsze na
  liście i domyślne, nie zapisuje Twojego regionu: aplikacja używa regionu przeglądarki, gdy
  przeglądarka jest w Twoim języku (angielski w Wielkiej Brytanii, hiszpański w Meksyku), a w
  przeciwnym razie zwykłego regionu Twojego języka (Stany Zjednoczone dla angielskiego, Egipt dla
  arabskiego); e-maile i pliki PDF używają zwykłego regionu Twojego języka. Wybrany region zapisuje
  się na Twoim koncie, więc każde urządzenie, e-maile, przypomnienia i pliki PDF zapisują daty i
  liczby tak samo; Kept nigdy nie zapisuje regionu sam. Wybór daty przyjmuje daty w kolejności
  Twojego języka dla danego regionu (angielski dla Niemiec: 10/11/2026). Arabski zachowuje swój
  wybór cyfr w każdym regionie.
- **Kwoty** są odczytywane tak, jak zapisuje je Twój region. Tam, gdzie przecinek oddziela część
  dziesiętną, jak w Niemczech, `1.234` to tysiąc dwieście trzydzieści cztery, a `12,50` to
  dwanaście i pół. Kwota, którą da się odczytać na dwa sposoby, jak `0.125`, zostaje odrzucona,
  zamiast być zgadywana. Tak samo odczytywane są ilości, pola liczbowe, odczyty liczników,
  harmonogramy, kursy walut oraz ceny i limity AI.
- **Format daty**: **Domyślny** (29 paź, z rokiem tylko dla innych lat), 29 paź 2026, 29/10/2026
  albo 2026-10-29 (tak jak zapisuje je Wielka Brytania). Każda opcja pokazuje dzisiejszą datę
  zapisaną w ten sposób, w Twoim regionie. Daty zakupu i gwarancji zawsze pokazują rok.
- **Motyw**: **Systemowy** (zgodny z jasnym lub ciemnym ustawieniem urządzenia), **Jasny** albo
  **Ciemny**.
- **Jednostki**: **Metryczne** albo **Imperialne**, zapisane na Twoim koncie, a nie na urządzeniu,
  więc stosuje je każde urządzenie. Imperialne pokazują w stopach i calach rozmiary pomieszczeń,
  rozmiary mebli, wysokość przedmiotu na ścianie i rozmiary nośników etykiet, zużycie paliwa w mpg
  lub mi/kWh, a pojazd, który dodasz, dostaje licznik w milach. To, co już zapisane, nigdy się nie
  zmienia: rozmiary zostają w centymetrach, a odczyty tak, jak je wpisano. Licznik ma własną
  jednostkę: zobacz [Pojazdy](/pl/users/vehicles/#jednostki).
- **Szerokość treści**: **Na środku** albo **Na całą szerokość**, na ekranach od 768 px wzwyż.
- **Drzewo miejsc**: **Na szerokich ekranach** (obok strony od 1280 px, poniżej wewnątrz niej) albo
  **Zawsze obok** (od 768 px przy zwiniętym pasku bocznym, od 1024 px przy rozwiniętym), na ekranach
  od 768 px wzwyż.

## 7. Przejdź samouczek

**Pomoc → Samouczek** oprowadza Cię po Kept na prawdziwych ekranach, w krótkich rozdziałach po trzy
do sześciu kroków:

| Rozdział | Co pokazuje |
|---|---|
| Podstawy | Start, Twoje lokalizacje, Skanuj, wyszukiwanie i gdzie jest cała reszta |
| Przedmioty i miejsca | dodawanie do lokalizacji, co w niej jest, strona przedmiotu i jej karty |
| Graf i mapa 3D | przełącznik Lista, Siatka, Graf, Tabela, Mapa (Tabela na komputerze), graf w 2D lub 3D, widok 3D lub plan, pinezki, piętra i Zmień układ, gdzie pomieszczenie przesuwa się razem ze swoją zawartością |
| Dodawanie i Odebrane | wybór, co dodajesz, spust i przeglądanie tego, co Kept odczytał |
| Skanowanie | sesja skanowania: liczenie, pakowanie lub przenoszenie, miejsce i co zmienia Zakończ |
| Wyszukiwanie i etykiety | pole wyszukiwania, zapisane widoki, Zaznacz (przenieś, drukuj etykiety, Przenieś do kosza), drukowanie etykiet i Skanuj, które potrafi przypisać pustą etykietę do istniejącego miejsca |
| Przeprowadzka | rozpoczęcie przeprowadzki, jej pudełka i gdzie się znajdują |
| Pożyczanie | co jest pożyczone, Oznacz jako zwrócone i Pożycz na stronie przedmiotu |
| Harmonogramy i przypomnienia | nowy harmonogram, co jest do zrobienia, Wykonaj i jak docierają do Ciebie przypomnienia |
| Dokumenty i gwarancje | biblioteka dokumentów, co wygasa, dodawanie pliku, reklamacje |
| Pojazdy i paliwo | lista pojazdów, zapisywanie odczytu lub serwisu, serwisy, które możesz otworzyć, i paliwo |
| Import i eksport | skąd pochodzi import, plik i eksport |
| Ustawienia i udostępnianie | powiadomienia, Twoje lokalizacje, zapraszanie osób, co śledzić |

Na liście są tylko rozdziały, które Cię dotyczą: rozdział modułu widać, gdy ten moduł jest włączony
w którejś z Twoich lokalizacji, a przeglądający nie dostaje kroków, które coś zmieniają.

- U góry: ile rozdziałów jest ukończonych, z cienkim paskiem, i **Rozpocznij samouczek**. Gdy część
  jest ukończona, przycisk brzmi **Kontynuuj samouczek** i zaczyna od pierwszego nieukończonego
  rozdziału.
- Pod spodem po jednym krótkim wierszu na rozdział: jego numer i kroki. Stuknij wiersz, żeby zacząć
  samouczek od tego rozdziału. Ukończone rozdziały chowają się pod **Ukończone (N)**; rozwiń je, żeby
  powtórzyć któryś.
- Samouczek uruchamia się z Pomocy. Górny pasek strony zawiera tylko narzędzia tej strony; przycisk
  **Rozpocznij sesję** w sesji skanowania ma małe **Pokaż mi** do swojego rozdziału.
- Okienko pokazuje, gdzie jesteś: „Rozdział 3 z 12, krok 2 z 5”.
- **Dalej** przechodzi dalej, **Wstecz** cofa w obrębie rozdziału, strzałki na klawiaturze robią
  jedno i drugie, a **Esc** lub **×** zamyka samouczek.
- Ostatni krok rozdziału podaje nazwę następnego: **Dalej** od razu do niego przechodzi,
  **Zakończ tutaj** kończy samouczek w tym miejscu. Ostatni rozdział kończy się przyciskiem
  **Gotowe**.
- W trakcie samouczka strona nadal działa: stuknij cokolwiek poza podświetleniem. Przejście w
  miejsce, którego samouczek nie otworzył, zamyka go.
- Ukończony rozdział ma w Pomocy oznaczenie **Gotowe**, na każdym urządzeniu. Rozdział zamknięty w
  połowie następnym razem zaczyna się od pierwszego kroku.
- Rozdział, który potrzebuje czegoś do pokazania i niczego nie znajduje, tworzy jeden wyraźnie
  nazwany przykład, np. „Przykład: Wiertarka akumulatorowa”. Na koniec samouczka decydujesz, czy go
  zachować, czy usunąć; samouczek nigdy nie rusza tego, co już masz.
- Samouczek nigdy nie uruchamia się sam.

Przy pierwszym użyciu Dodawania, Skanowania, wartości proponowanych w Odebranych albo Etykiet
pojawia się też kilka jednorazowych wskazówek.

Po aktualizacji Kept okno **Co nowego w Kept** pokazuje, co się zmieniło, raz na wydanie dla każdej
osoby, na każdym urządzeniu. Zaczyna się od **Zaktualizowano do wersji** i nowej wersji, a potem
**z wersji** i wersji używanej wcześniej, jeśli Kept ją zna. Nowości wydania to karty na
jednym ekranie, każda z obrazkiem albo ikoną swojej sekcji, tytułem i jednym zdaniem; stuknij kartę,
żeby otworzyć jej slajd, z krótkim klipem, jeśli jest. Między slajdami przechodzisz przyciskami
**Dalej** i **Wstecz**, kropkami, strzałkami na klawiaturze albo przesunięciem palcem, a
**Wszystkie nowości** wraca do kart. Wydanie z samymi poprawkami pokazuje tylko
**Poprawki i drobne ulepszenia**. Jeśli jakieś wydania zostały pominięte, **Także od wersji** wymienia je
pod nowym; rozwiń je, żeby zobaczyć nowości i informacje o każdym wydaniu. **Rozumiem** chowa kartę,
a **Pomoc → Co nowego** pokazuje ją znowu. Klipy odtwarzają się bez dźwięku i można je wstrzymać;
przy włączonym ograniczeniu ruchu stoją, dopóki nie naciśniesz **Odtwórz**. Offline nowość pokazuje
ikonę swojej sekcji zamiast obrazka. Okno nigdy nie pojawia się na nowym koncie ani nad
Dodawaniem czy Skanowaniem. Nowości są po angielsku w każdym języku, z linkiem do pełnych informacji
o wydaniu na GitHubie.

:::tip[Zachowaj klucze]
Przed pierwszym kluczem AI, wartością tajną albo kopią zapasową Kept czeka, aż administrator serwera
zapisze [zestaw odzyskiwania](/pl/admin/recovery-kit/) (prosi o to Administracja → Status). Bez
zestawu kopia zapasowa nie przywróci kluczy AI ani zapisanych haseł na nowym serwerze.
:::
