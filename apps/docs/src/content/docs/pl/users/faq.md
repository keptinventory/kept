---
title: Pytania i odpowiedzi
description: Krótkie odpowiedzi na pytania, które ludzie zadają przed instalacją Kept i po niej, każda z linkiem do strony ze szczegółami.
---

## Czy Kept wysyła gdzieś cokolwiek o mnie lub moim serwerze?

Nie. Nie ma żadnej telemetrii, nawet dobrowolnego licznika instalacji. Sprawdzanie aktualizacji jest
wyłączone, dopóki nie włączy go administrator, a wtedy wysyła tylko zapytanie o najnowsze wydanie.
Wyszukiwanie kodów kreskowych i AI też są wyłączone, dopóki ktoś ich nie połączy. Zobacz
[monitorowanie](/pl/admin/observability/) i [aktualizacje](/pl/admin/upgrades/).

## Gdzie są przechowywane moje dane?

Na Twoim serwerze: baza danych w Postgresie, a pliki (zdjęcia, paragony, dokumenty) na wolumenie
danych Kept albo w wybranym przez Ciebie zasobniku S3. Twój telefon trzyma kopię do pracy offline,
bez wartości tajnych. Zobacz [przechowywanie plików](/pl/admin/storage/) i
[aplikację na telefon](/pl/users/phone-app/).

## Jak usunąć konto?

Ustawienia → Ja → Usuń moje konto, z hasłem. Najpierw przekaż każdą lokalizację, której jesteś
właścicielem (poza lokalizacją „Osobiste”), komuś innemu albo ją usuń; jedyny administrator serwera musi najpierw
mianować innego administratora. Konto czeka potem 30 dni: po zalogowaniu widzisz datę i sposób, żeby
je zachować, a nic innego się nie otwiera. Potem zostaje usunięte razem z Twoją lokalizacją „Osobiste”.
Przedmioty dodane przez Ciebie do lokalizacji innych osób tam zostają. Jeśli chcesz mieć kopię,
najpierw [wyeksportuj swoje dane](/pl/users/import-export/#eksportowanie).

## Czy mogę używać go bez AI?

Tak. Działa wszystko poza nadawaniem nazw przedmiotom ze zdjęć, odczytywaniem paragonów, asystentem
i wyszukiwaniem po znaczeniu. Bez dostawcy dodane przedmioty czekają na nazwę w Odebranych, a
wyszukiwanie działa po słowach kluczowych. Zobacz [Dostawcy AI](/pl/users/ai-providers/).

## Którzy dostawcy AI działają i kto płaci?

Groq (zalecany), OpenAI, Anthropic, Google, OpenRouter albo dowolny serwer zgodny z OpenAI, np.
Ollama. Używasz własnego klucza; pracę w lokalizacji opłaca klucz właściciela tej lokalizacji, a
wydatki możesz ograniczyć limitem. Zobacz [Dostawcy AI](/pl/users/ai-providers/).

## Czy działa offline?

Na telefonie z zainstalowanym Kept – tak, do szukania i dodawania: przeglądanie, wyszukiwanie,
dodawanie, przenoszenie przedmiotów, odczyty, sprawdzanie pudełek i skanowanie etykiet. Edycja
szczegółów, raporty, importy i eksporty wymagają połączenia. To, co zrobisz offline, synchronizuje
się, gdy wrócisz online. Zobacz [Kept na telefonie](/pl/users/phone-app/#co-działa-offline).

## Czy jest aplikacja w App Store lub Google Play?

Nie. Kept to aplikacja internetowa, którą dodajesz do ekranu głównego z przeglądarki. Wymaga, żeby
Kept działał przez HTTPS. Zobacz [Kept na telefonie](/pl/users/phone-app/#instalacja) i
[HTTPS](/pl/install/https/).

## Czy działa na arm64 albo na Raspberry Pi?

Obrazy są budowane dla amd64 i arm64, więc uruchomisz je na serwerach ARM i w Dockerze na Apple
Silicon. Raspberry Pi z 1 GB pamięci lub więcej może wystarczyć, ale będzie wolniej; żadne wydanie
nie jest na nim testowane. Kept jest testowany na 1 GB RAM i jednym lub dwóch rdzeniach CPU (arm64).
Zobacz [co przetestowano](/pl/install/hardware/).

## Ile osób może używać jednego Kept?

Kept skaluje się według liczby przedmiotów, a nie osób: jego cele to 10 000 przedmiotów w lokalizacji
i 50 000 na serwerze; test na 1 GB używał 3000 przedmiotów w jednej lokalizacji. Ludzie dołączają do
lokalizacji przez zaproszenie, a każda lokalizacja może też mieć do 20 kont zarządzanych dla osób bez
e-maila. Zobacz [czego potrzebuje](/pl/install/hardware/) i
[zapraszanie osób](/pl/users/first-run/#5-zaproś-inne-osoby).

## Czy mogę prowadzić więcej niż jedno gospodarstwo albo udostępnić tylko część przedmiotów?

Tak. Każda lokalizacja (dom, garaż, boks magazynowy, dom rodziców) jest udostępniana osobno, z
własnymi członkami i rolami; udostępnienie garażu nie udostępnia niczego innego. Jedna osoba może
należeć do wielu lokalizacji, a każdy ma prywatną lokalizację „Osobiste”. Zobacz
[pierwsze minuty](/pl/users/first-run/#5-zaproś-inne-osoby).

## Czym Kept różni się od Homebox?

Oba śledzą, co masz i gdzie to jest. Kept ma też:

- **Mapę 3D** pięter, pomieszczeń, półek i pudełek.
- **Pojazdy**: odczyty, serwisy, paliwo i ich koszty.
- **Przypomnienia** o gwarancjach, serwisach, pożyczeniach i niskich zapasach.
- **Pracę offline** na telefonie, z etykietami, które drukujesz i skanujesz.
- **AI, jeśli chcesz**: dodawanie ze zdjęcia i serwer MCP dla asystentów.

Importuje kopię zapasową Homebox, więc możesz go wypróbować na własnych przedmiotach.

## Czy mogę przejść z Homebox?

Tak. Z Homebox v0.26.1 lub nowszego (zalecany v0.27.0) zrób kopię zapasową w Homebox (**Collection →
Tools → Backup & Restore → Create Backup**, potem **Download**), zaimportuj ten plik ZIP do Kept,
sprawdź, co się stanie, a potem zaimportuj. Przenoszą się zdjęcia, paragony, gwarancje, konserwacja
i tagi, a stare etykiety Homebox nadal się skanują. Przedmiot trafia do Kept jako sprzedany tylko
wtedy, gdy Homebox ma dla niego kupującego lub cenę (sama data sprzedaży zostaje w notatkach), a
zarchiwizowane przedmioty trafiają jako **Zarchiwizowane**, chyba że wybierzesz **W użyciu** albo
**Pomiń**. Połącz najpierw [Paperless-ngx](/pl/users/paperless/), a linki Homebox do jego dokumentów
trafią do Kept jako powiązania z Paperless. Zobacz
[import i eksport](/pl/users/import-export/#eksport-z-homebox); import wykonany przed wersją 1.14.1
można [naprawić](/pl/users/import-export/#naprawa-wcześniejszego-importu). Starszy Homebox nie ma kopii
zapasowej, którą Kept potrafi odczytać: najpierw zaktualizuj jego kopię albo zaimportuj jego
arkusz. Zobacz [przejście ze starszego Homebox](/pl/users/import-export/#przejście-ze-starszego-homebox).

## Jak zrobić kopię zapasową?

Serwer co noc robi zaszyfrowaną migawkę restic bazy danych, plików i kopii do przeglądania każdej
lokalizacji – na inny dysk, do zasobnika S3 albo na serwer SFTP. Zestaw odzyskiwania trzymaj gdzie
indziej. Aby zabrać jedną lokalizację, wyeksportuj ją. Zobacz [kopie zapasowe](/pl/admin/backups/),
[zestaw odzyskiwania](/pl/admin/recovery-kit/) i [import i eksport](/pl/users/import-export/#eksportowanie).

## Co, jeśli serwer przepadnie razem z domem?

Kopia do przeglądania z kopii zapasowej otwiera się w dowolnej przeglądarce za pomocą restic, hasła kopii
zapasowej i laptopa, bez Kept. Aby przywrócić sam Kept na nowej maszynie, potrzebujesz też zestawu
odzyskiwania. Zobacz [odczyt inwentarza samym restic](/pl/admin/read-with-restic/) i
[przywracanie](/pl/admin/restore/).

## Jakimi językami mówi?

Angielski, arabski (układ od prawej do lewej), chiński uproszczony, francuski, hiszpański,
niemiecki, polski, ukraiński, wietnamski i włoski, wybierane na każdym urządzeniu osobno. Zobacz
[język i motyw](/pl/users/first-run/#6-język-i-motyw).

## Na jakiej licencji jest udostępniany?

GNU Affero General Public License w wersji 3 (AGPL-3.0). Możesz go uruchamiać, zmieniać i
udostępniać; jeśli udostępniasz innym przez sieć zmienioną wersję, musisz zaoferować im jej kod
źródłowy. Tekst jest w pliku
[LICENSE](https://github.com/keptinventory/kept/blob/main/LICENSE) w repozytorium.

## Czy Kept jest darmowy? Czy będzie płatny?

Kept na własnym serwerze jest darmowy i otwartoźródłowy. Aplikacje mobilne i na komputer oraz wersja w chmurze są w przygotowaniu.

## Czy jest wydanie?

Tak: `1.0.0` było pierwszym podpisanym wydaniem, w GHCR jako `ghcr.io/keptinventory/kept`, a każde
kolejne wydanie jest na [stronie wydań](https://github.com/keptinventory/kept/releases).
Aktualizacje uruchamiają swoje migracje raz, najpierw robią migawkę bazy danych i można się cofnąć
o jedną wersję. Zobacz [instalacja przez Docker Compose](/pl/install/compose/) i
[aktualizacje](/pl/admin/upgrades/).
