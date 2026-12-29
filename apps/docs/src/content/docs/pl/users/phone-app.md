---
title: Kept na telefonie
description: Instalacja Kept na ekranie głównym, co działa bez połączenia, jak wygląda synchronizacja i konflikty, aparat, blokada aplikacji i powiadomienia.
---

Kept nie ma aplikacji w sklepie z aplikacjami. To aplikacja internetowa instalowana z przeglądarki
(PWA): otwiera się z własnej ikony, na pełnym ekranie, trzyma kopię Twojego inwentarza na telefonie
i działa offline. Wszystko na tej stronie wymaga Kept przez **HTTPS**: przez zwykłe HTTP telefony
blokują aparat, instalację, powiadomienia push i położenie ([HTTPS](/pl/install/https/)).

## Instalacja

**Zainstaluj na telefonie** na liście kroków na ekranie **Start** oraz **Pomoc → Zainstaluj na
telefonie** pokazują kroki dla Twojego urządzenia:

| Urządzenie | Kroki |
|---|---|
| iPhone, iPad | W Safari stuknij **Udostępnij**, potem **Do ekranu początkowego**, potem **Dodaj**. Otwórz Kept z nowej ikony. |
| Android | Otwórz menu przeglądarki (trzy kropki), stuknij **Zainstaluj aplikację** lub **Dodaj do ekranu głównego** i otwórz Kept z nowej ikony. |
| Komputer | W Chrome lub Edge ikona instalacji na końcu paska adresu albo **Zainstaluj Kept** w menu. W Safari na Macu **Plik › Dodaj do Docka**. |

Ten krok na liście zaznacza się sam, gdy pierwszy raz otworzysz Kept z ikony. Gdy nowa wersja jest
gotowa, Kept pokazuje **Nowa wersja jest gotowa** z przyciskiem **Wczytaj ponownie**; nigdy nie
wczytuje się ponownie sam, gdy coś się wysyła albo dodawanie jest otwarte.

## Co działa offline

Telefon trzyma kopię każdej lokalizacji, do której należysz, odświeżaną przy każdej synchronizacji.
Odpowiedzi offline mówią, że to **stan z ostatniej synchronizacji**, i podają godzinę.

| Działa offline | Wymaga połączenia |
|---|---|
| Przeglądanie lokalizacji, pomieszczeń, pudełek i przedmiotów | Edycja szczegółów przedmiotu, ustawienia, administracja |
| Wyszukiwanie, oznaczone jako **Na tym telefonie** | Asystent i nadawanie nazw przez AI |
| Dodawanie, przenoszenie, oznaczanie jako widziane, „nie ma tu” | Importy, eksporty i raporty |
| Zapisanie odczytu, dodanie pomieszczenia lub miejsca | Zapisanie serwisu (zawiera kwoty) |
| Sprawdzenie pudełka, jeśli raz otwarto je online | Wszystko, co dotyczy pieniędzy lub wartości tajnych |
| Skanowanie etykiety, przypisanie pustej etykiety | |

Kopia nigdy nie zawiera wartości tajnych ani danych kontaktowych osób. Kwoty i dokumenty nie trafiają
na telefon, chyba że trzymasz lokalizację offline za blokadą aplikacji (niżej). Wylogowanie usuwa
kopię tej osoby z telefonu.

## Synchronizacja, tak jak ją widzisz

To, co robisz offline, trafia do kolejki i zostaje wysłane, gdy telefon znów jest online. Wiersz pod
nagłówkiem pojawia się tylko wtedy, gdy jest coś do powiedzenia:

- **Offline, 12 czeka na synchronizację** albo **Offline, stan z ostatniej synchronizacji: 14:02**.
- Nowe przedmioty pokazują **Czeka na ID**, dopóki serwer nie nada im krótkiego identyfikatora;
  etykiety dla nich można wydrukować, gdy już go dostaną (Etykiety proponują **Drukuj oczekujące
  etykiety**). Przedmiot, na który zamiast tego nakleisz wcześniej wydrukowaną etykietę, znika z tej
  listy po zsynchronizowaniu jej przypisania. **Ukryj** chowa przypomnienie, nie oznaczając niczego
  jako wydrukowane; następny dodany przedmiot przywraca je dla tego przedmiotu. Lokalizacje, w
  których Etykiety i kody QR są wyłączone, są pomijane.
- **Na iPhonie kolejka przesuwa się tylko wtedy, gdy Kept jest otwarty**: wiersz mówi **Zostaw Kept
  otwarty do końca synchronizacji (12)**. Gdy znów jesteś online, zostaw Kept na chwilę otwarty na
  ekranie.
- **Zaktualizuj Kept, aby dokończyć synchronizację** znaczy, że serwer jest nowszy niż aplikacja:
  wczytaj ją ponownie. Kolejka zostaje zachowana.
- **Ta przeglądarka może usunąć kopię offline Kept po kilku tygodniach nieużywania**: telefon
  odmówił Kept stałego miejsca na dane. Otwieraj Kept od czasu do czasu, żeby się synchronizował.

**Gdy zmiany nie da się zastosować.** Jeśli ktoś inny przeniósł do kosza, przeniósł albo usunął
przedmiot, gdy Twoje urządzenie było offline, Twoja zmiana w nim przepada, a wiersz to mówi, np. „Nie udało się
zastosować zmiany. Przeniesiono do kosza: wiertarka (autor zmiany: Alfred)”, z przyciskiem
**Przywróć**, żeby spróbować jeszcze raz. Inne zmiany, które wymagają decyzji, trafiają do sekcji
**Odebrane** („2 zmiany wymagają sprawdzenia”).

**Gdy dwie osoby edytują ten sam przedmiot online**, Kept scala pola zmienione tylko przez jedną
osobę i pyta o resztę: **Zachowaj moją wersję**, **Zachowaj drugą wersję** czy **Edytuj**.

**Wylogowanie z niewysłanymi przedmiotami** najpierw Cię ostrzega: wylogowanie usuwa przedmioty
dodane, ale niezsynchronizowane. Jeśli Twoja sesja wygaśnie, telefon usuwa kopię Twojego inwentarza,
ale zachowuje niewysłane dodane przedmioty, zablokowane, dopóki znów się nie zalogujesz. Jeśli na tym
telefonie zaloguje się ktoś inny, Kept mówi, ile przedmiotów z innego konta czeka, i usuwa je tylko
wtedy, gdy ta osoba się zgodzi.

## Aparat, galeria i skanowanie

- **Dodawanie** trzyma aparat otwarty na kolejne zdjęcia. **Galeria** wybiera kilka zdjęć naraz;
  każde staje się szkicem. Jeśli aparat jest zablokowany, Kept mówi, jak na niego zezwolić, a przez
  zwykłe HTTP dodawanie przechodzi na wybieranie plików.
- Zdjęcia z iPhone'a w HEIC są zachowywane jako oryginały; jeśli któregoś nie da się wyświetlić,
  widać **Podgląd niedostępny**, ale zdjęcie nigdy nie jest odrzucane.
- **Udostępnianie do Kept**: na Androidzie i w Chrome na komputerze zainstalowana aplikacja pojawia
  się w menu udostępniania, więc paragon albo PDF z innej aplikacji trafia do sekcji **Dodawanie**.
  iPhone nie pokazuje aplikacji internetowych w menu udostępniania: zapisz plik, a potem użyj
  przycisku **Galeria** w sekcji **Dodawanie**.
- **Skróty**: przytrzymaj ikonę zainstalowanej aplikacji na Androidzie (albo kliknij ją prawym
  przyciskiem na komputerze), a zobaczysz **Scan** i **Scan session**, które od razu otwierają
  skaner. Na Androidzie skrót można przeciągnąć na ekran główny jako osobną ikonę. Po
  wylogowaniu najpierw się logujesz, a potem trafiasz do skanera. Ich nazwy zostają po angielsku,
  niezależnie od Twojego języka. iPhone nie oferuje skrótów dla aplikacji internetowych.
- **Skanuj** czyta etykiety Kept i kody kreskowe produktów, także offline, z kopii na telefonie,
  oraz kody Data Matrix, Code 39, Code 93, ITF, Codabar, PDF417 i Aztec; numer seryjny albo numer
  inwentarzowy otwiera swój przedmiot, gdy jesteś online. Pełna lista:
  [Krótkie identyfikatory i etykiety](/pl/users/everyday-use/#krótkie-identyfikatory-i-etykiety).
- **Zaproponuj, gdzie jestem**, przełącznik w wyborze miejsca w sekcji **Dodawanie**, porównuje
  Twoje położenie z położeniami Twoich lokalizacji na samym telefonie i proponuje tę, w której
  jesteś: w promieniu 150 m od jej położenia, a gdy pasują dwie, bliższą. Twoje położenie nigdy nie
  jest wysyłane ani zapisywane. Właściciel lub administrator ustawia położenie lokalizacji w sekcji
  **Ustawienia lokalizacji → Ogólne → Położenie**
  ([Jej położenie](/pl/users/locations/#położenie-lokalizacji)); lokalizacja bez położenia nigdy nie jest
  proponowana.
- **Dyktuj** wypełnia nazwę głosem tam, gdzie przeglądarka to obsługuje.

**Ustawienia → Diagnostyka** sprawdza aparat, obsługę offline i miejsce na dane oraz kopiuje raport
z tym, co znalazła.

## Blokada aplikacji

**Ustawienia → To urządzenie → Blokada aplikacji** blokuje Kept na tym telefonie kodem PIN o długości
od 6 do 12 cyfr, a tam, gdzie telefon potrafi Cię zweryfikować, także opcją **Odblokowuj przez Face ID
lub odcisk palca**. Z włączoną blokadą Kept pyta przy uruchomieniu od zera i po 5 minutach w tle lub
bezczynności, online i offline.

Face ID lub odcisk palca odblokowuje tu Kept tylko na tym urządzeniu; nigdy Cię nie loguje. Aby
logować się przez Face ID lub odcisk palca, dodaj klucz dostępu w sekcji
[Logowanie i bezpieczeństwo](/pl/users/sign-in-security/).

- Dziesięć błędnych kodów PIN z rzędu usuwa kopię Kept z tego telefonu i wylogowuje Cię, ale
  zachowuje Twoje niewysłane dodane przedmioty. **Nie pamiętasz? Wyloguj się i zaloguj ponownie**
  robi to samo.
- Blokada chroni przed kimś, kto trzyma telefon. Nie powstrzyma kogoś, kto skopiował dane
  przeglądarki, przed zgadywaniem kodu PIN; strona ustawień to mówi.

**Zachowaj dostęp offline** na tej samej stronie dodaje do kopii na telefonie kwoty i dokumenty
jednej lokalizacji, zaszyfrowane za blokadą. Wymaga włączonej blokady aplikacji, najpierw pokazuje
rozmiar do pobrania i ostrzega, że zobaczy je każdy, kto odblokuje Kept na telefonie. Urządzenie
trzyma w ten sposób najwyżej 250 MB, z plikami do 25 MB każdy.

## Powiadomienia

W sekcji **Ustawienia → Ja → Powiadomienia**, w części **To urządzenie**, przycisk **Włącz** włącza
powiadomienia push: przypomnienia wyskakują nawet wtedy, gdy Kept jest zamknięty. **Testuj** wysyła
jedno na próbę.

- **iPhone i iPad** dostarczają powiadomienia push tylko do zainstalowanej aplikacji: dodaj Kept do
  ekranu początkowego, otwórz go stamtąd i włącz powiadomienia. Do tego czasu przypomnienia mogą
  przychodzić e-mailem.
- Powiadomienia push wymagają HTTPS. Jeśli serwer nie ma jak wysyłać powiadomień push albo
  przeglądarka nie może ich odbierać, strona to mówi; e-maile i centrum powiadomień nadal działają.
- Godziny ciszy wstrzymują powiadomienia push i e-maile do swojego końca. Co i jak wysyła każda
  lokalizacja, opisuje [codzienne użycie](/pl/users/everyday-use/#przypomnienia-i-powiadomienia).
