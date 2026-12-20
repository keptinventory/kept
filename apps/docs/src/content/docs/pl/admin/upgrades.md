---
title: Aktualizacje i wycofywanie
description: Aktualizacja Kept, migawka, którą robi najpierw, powrót do poprzedniej wersji i aktualizacje głównej wersji Postgresa.
sidebar:
  order: 5
---

## Aktualizacja

W Compose ustaw `KEPT_IMAGE` w `.env` na nowe wydanie i uruchom:

```sh
docker compose pull
docker compose up -d
```

Jeśli zamiast tego budujesz samodzielnie z checkoutu: `git pull`, `docker build -t kept:local .`, a potem
`docker compose up -d` z `KEPT_IMAGE=kept:local`.

Odpowiedź asystenta, odczytywane zdjęcie albo partia aliasów, które czekają na AI, gdy Kept się
zatrzymuje, są oddawane, a nie porzucane: nowa wersja podejmuje je, gdy tylko wystartuje, a odpowiedź
jest kontynuowana od ostatniego kroku. Tylko awaria (zabity kontener, host bez zasilania) zostawia
tę pracę do wygaśnięcia jej zadania, w przypadku odpowiedzi do około 15 minut. Usługa `kept`
w `compose.yaml` daje Kept 40 sekund na zatrzymanie (`stop_grace_period`), a nie zwykłe 10 Dockera:
inna praca, na przykład kopia zapasowa, może potrzebować do 30 sekund na dokończenie. Jeśli używasz
własnego pliku compose, dodaj tę samą linię.

Wydanie może też zmienić `compose.yaml`; mówią o tym informacje o wydaniu. Pobierz plik z wydania
w miejsce swojego
(`curl -fsSLO https://raw.githubusercontent.com/keptinventory/kept/v<version>/compose.yaml` albo
`compose.full.yaml`, jeśli tego używasz); `.env` zostaje bez zmian.

### Ustawienia, które wymagają nowego compose.yaml

`compose.yaml` przekazuje Kept ustawienia, które wymienia, i żadnych innych. Aktualizacja do 1.14.5,
która zmienia tylko `KEPT_IMAGE`, zostawia plik z 1.14.4, który nie przekazuje
`KEPT_HTTP_SIGN_IN_DAYS` ani `KEPT_EXTRA_ADDRESSES` i sam ustawia `KEPT_TRUSTED_PROXIES`. Te linie
w `.env` nic nie robią, dopóki nie pobierzesz `compose.yaml` z 1.14.5 (albo `compose.full.yaml`)
i nie uruchomisz `docker compose up -d`.

### Kopie zapasowe konfigurowane w Administracja → Kopie zapasowe (1.14.9)

Od 1.14.9 `compose.yaml` daje usłudze `kept` login właściciela bazy danych, którego potrzebuje nocna
kopia zapasowa, więc zasobnik albo miejsce docelowe SFTP konfiguruje się w Administracja → Kopie
zapasowe bez żadnych innych zmian. Pobierz `compose.yaml` z 1.14.9 (albo `compose.full.yaml`), żeby
to dostać ([powyżej](#ustawienia-które-wymagają-nowego-composeyaml)); do tego czasu Administracja →
Kopie zapasowe mówi „Kopie zapasowe nie mogą jeszcze działać”. `compose.override.yaml`, który dodawał
login właściciela dla kopii zapasowych, można usunąć (nie szkodzi, jeśli zostanie); jego montowania
katalogów zostają.

### Caddy i Ollama przeniesione do compose.full.yaml

Od 1.14.5 `compose.yaml` uruchamia tylko Kept i jego bazę danych. Caddy (profil `https`), Ollama
(profil `ollama`) i zakomentowane wdrożenie rozdzielone są w `compose.full.yaml`: to ten sam plik plus
one. **Jeśli używasz Caddy albo Ollamy**, pobierz zamiast tego `compose.full.yaml` i ustaw
`COMPOSE_FILE=compose.full.yaml` w `.env`:

```sh
curl -fsSLO https://raw.githubusercontent.com/keptinventory/kept/v<version>/compose.full.yaml
echo COMPOSE_FILE=compose.full.yaml >> .env
docker compose --profile https up -d   # the profiles you use: https, ollama or both
```

W przeciwnym razie następne pobranie `compose.yaml` usunie Caddy: Compose nazwie jego kontener
osieroconym, a gdy ten zniknie, Kept zostanie na zwykłym http. Usługi Kept, sieć i wolumeny
(certyfikaty Caddy w `caddy-data`, modele w `ollama`) są takie same w obu plikach, więc nic nie
ginie. Bez Caddy i Ollamy nic się nie zmienia.

**Za własnym proxy** `KEPT_TRUSTED_PROXIES` w `.env` dociera do Kept od 1.14.5. Wcześniej
`compose.yaml` ustawiał własną wartość, więc linia w `.env` była ignorowana, a wszyscy odwiedzający
dzielili limity logowania proxy. Wartość, która już jest w `.env`, zaczyna działać po pobraniu
`compose.yaml` z 1.14.5 ([powyżej](#ustawienia-które-wymagają-nowego-composeyaml)); wartość
w `compose.override.yaml` można przenieść do `.env`. Z Caddy z `compose.full.yaml` zostaw ją pustą
albo zachowaj na liście `172.29.72.200`
([reverse proxy](/pl/install/reverse-proxy/#ufaj-proxy-i-tylko-proxy)).

### Linki do logowania (1.14.0)

1.14.0 przenosi Kept na better-auth 1.7.13, co naprawia lukę, przez którą stan logowania OAuth
można było użyć jako magicznego linku, żeby zalogować się jako ktoś inny (GHSA-965c-763c-88jm).
Magiczny link wysłany e-mailem albo logowanie przez Google lub OIDC rozpoczęte przed aktualizacją
przestaje działać: poproś o nowy link albo zaloguj się ponownie.

### Instalacja bez klonowania repozytorium (1.13.0)

Od 1.13.0 `compose.yaml` nie potrzebuje kopii repozytorium ani haseł do bazy danych: jednorazowa
usługa `bootstrap` tworzy loginy przy każdym starcie. Instalacja zrobiona wcześniej działa dalej bez
zmian: jej pięć linii `KEPT_DB_*_PASSWORD` w `.env` jest używanych tak, jak są
([instalacja sprzed 1.13.0](/pl/install/compose/#instalacja-sprzed-1130)). Dwie rzeczy, o których
warto wiedzieć: puste `KEPT_IMAGE` nie buduje już checkoutu (uruchamia wydanie wskazane
w `compose.yaml`), a hasło właściciela jest czytane z wolumenu `kept-owner`, gdy `.env` już go nie
zawiera ([login właściciela](/pl/admin/backups/#dane-logowania-właściciela)).

Jednorazowa usługa `migrate` najpierw uruchamia `kept migrate`: migracje są stosowane **raz, pod
blokadą bazy danych**, zanim nowa wersja obsłuży jakiekolwiek żądanie. Migracje Kept tylko dodają
(usunięcie albo zmiana nazwy kolumny lub tabeli jest zawsze rozłożone na dwa wydania), więc poprzednia
wersja nadal działa na nowym schemacie i dzięki temu da się wrócić.

Przed nową wersją główną (`1.x` do `2.0`) przeczytaj informacje o wydaniu.

### Obraz zmienił adres (1.8.0)

Od 1.8.0 obraz to `ghcr.io/keptinventory/kept`, a chart to
`oci://ghcr.io/keptinventory/charts/kept`. Wydania do 1.7.1 zostają pod
`ghcr.io/ibrahimroshdy/kept`, gdzie nie pojawiają się już nowe wersje. Aby zaktualizować, zmień nazwę
obrazu jeden raz:

- Compose: `KEPT_IMAGE=ghcr.io/keptinventory/kept:1.8.0`.
- Helm: `image.repository: ghcr.io/keptinventory/kept` albo zainstaluj chart z jego nowego adresu.

Klucz podpisu jest ten sam, więc `cosign verify --key cosign.pub ghcr.io/keptinventory/kept:<version>`
działa jak wcześniej ([Weryfikacja wydania](/pl/admin/verify-release/)).

### Skąd wiedzieć, że jest nowa wersja

Kept może sprawdzać nowe wersje i jest to **domyślnie wyłączone**. Po włączeniu pyta GitHub raz
dziennie, i raz po każdej aktualizacji, o najnowsze wydanie repozytorium, z którego zbudowano jego
obraz, nie wysyłając nic poza samym żądaniem (bez wersji, bez identyfikatora serwera). Nic nie jest
pobierane ani instalowane. `KEPT_UPDATE_CHECK=true` włącza to i blokuje ustawienie; `false` blokuje
je jako wyłączone.

Przełącznik jest w Administracja → Ustawienia, w sekcji „Nowe wersje”. Administracja → Status mówi
„Dostępna jest wersja Kept X”, gdy istnieje nowsze wydanie, a jej przycisk **Sprawdź teraz** pyta od
razu. Po aktualizacji komunikat znika od razu, a Kept pyta ponownie w ciągu godziny.

## Migawka przed każdą aktualizacją

Gdy `kept migrate` znajdzie oczekujące migracje w bazie danych, która ma już dane, a miejsce docelowe
kopii zapasowych jest skonfigurowane, najpierw robi migawkę restic samej bazy danych z tagiem
`pre_upgrade`. **Jeśli migawka się nie uda, nic nie zostanie zmigrowane**, a polecenie zatrzymuje się
z podaniem przyczyny. Zachowywane są 3 ostatnie migawki sprzed aktualizacji.

- Brak miejsca docelowego kopii zapasowych: Kept i tak migruje, wyraźnie zapisuje to w logu,
  a Administracja → Status mówi, że zaktualizowano „bez kopii zapasowej”, aż do następnej udanej
  kopii zapasowej.
- `KEPT_UPGRADE_SNAPSHOT=off` (albo `kept migrate --skip-snapshot`) celowo ją pomija.
- [Aplikacja Home Assistant](/pl/install/home-assistant/) nigdy jej nie robi: drogą powrotu jest kopia
  zapasowa Home Assistant sprzed aktualizacji.
- Zupełnie nowa baza danych nigdy jej nie robi.

Żeby to działało, usługa `migrate` potrzebuje kluczy i ustawień kopii zapasowych, a także loginu
właściciela. Plik Compose daje jej wszystkie trzy; katalog docelowy wymaga też montowania w `migrate`
([kopie zapasowe](/pl/admin/backups/#włączanie)).

## Powrót do poprzedniej wersji

Aby się wycofać, uruchom ponownie obraz poprzedniego wydania: `KEPT_IMAGE` z powrotem na stary tag,
potem `docker compose up -d`. Nie ma migracji w dół; poprzednia wersja działa na nowszym schemacie.

Kept zapisuje w bazie danych migracje każdego wydania i sprawdza przy starcie:

- baza danych jest **o jedno wydanie nowsza** niż obraz: Kept startuje, a Administracja → Status
  mówi, że wycofano go z wersji X;
- jest nowsza **o więcej niż jedno** wydanie albo zawiera migracje, których nie zrobiło żadne zapisane
  wydanie: Kept odmawia startu (`downgrade_refused`) i podaje obie wersje. To moment, żeby
  zamiast tego [przywrócić](/pl/admin/restore/) migawkę sprzed aktualizacji. `KEPT_ALLOW_DOWNGRADE=1`
  wymusza start, a wymuszenie trafia do dziennika audytu.

Z 1.14.4 z powrotem do 1.14.3: mapa w 1.14.3 ma minimum 1 m. Pomieszczenie o boku mniejszym niż 1 m
zachowuje swój rozmiar, dopóki ktoś nie stuknie **Gotowe** w trybie **Zmień układ**, co zapisze je
jako 1 m (albo odmówi, jeśli wtedy zachodziłoby na sąsiednie pomieszczenie). Aby zachować te
rozmiary, nie zmieniaj układu mapy, dopóki nie wrócisz do 1.14.4.

Z 1.14.15 z powrotem do 1.14.14: 1.14.14 zna sześć rodzajów kanałów, bez Discorda i Slacka. Jego
**Ustawienia → Ja → Powiadomienia** nie potrafią pokazać kanału Discord ani Slack, więc u każdego, kto
taki ma, strona się nie wczytuje, a te kanały nic nie wysyłają. Przed wycofaniem poproś każdą osobę,
żeby usunęła tam swoje kanały Discord i Slack; mogą dodać je ponownie w 1.14.15.

## Aktualizacje głównej wersji Postgresa

Plik Compose Kept przypina Postgresa 18 przez digest, a jego aktualizacje zależności nigdy nie
proponują podniesienia wersji głównej. Nowa wersja główna to **zrzut i przywrócenie**, nigdy zmiana
tagu na istniejącym wolumenie (pliki danych jednej wersji głównej nie otwierają się w innej):

1. Zrób kopię zapasową i poczekaj, aż się skończy: `docker compose run --rm --no-deps --entrypoint kept kept admin backup`.
2. Zatrzymaj Kept: `docker compose stop kept`.
3. Zmień obraz `db` na nową wersję główną, na **nowym** wolumenie (zmień nazwę `kept-db`
   w `compose.yaml` albo odsuń stary na bok); zachowaj stary wolumen, dopóki nie skończysz.
4. `docker compose up -d db`: skrypt inicjujący tworzy role i rozszerzenia w pustej bazie danych.
5. [Przywróć](/pl/admin/restore/#po-utracie-serwera) do niej kopię zapasową, a potem
   `docker compose up -d`.

Obraz Kept zawiera narzędzia klienckie tej wersji głównej Postgresa, którą obsługuje, a przywracanie
sprawdza, czy pasują do serwera.
