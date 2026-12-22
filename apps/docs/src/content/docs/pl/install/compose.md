---
title: Instalacja z Docker Compose
description: Uruchom Kept i jego bazę Postgres przez Docker Compose na własnym serwerze lub w homelabie, zaloguj się pierwszy raz i zabezpiecz klucze.
sidebar:
  order: 1
---

Docker Compose to sposób na uruchomienie Kept na jednej maszynie: sam Kept i Postgres 18 z pgvector.
Caddy dla HTTPS i Ollama dla lokalnej AI są w drugim pliku
([Caddy i Ollama](#caddy-i-ollama)). Potrzebujesz Dockera z wtyczką Compose. Przetestowane na maszynie z
1 GB RAM i jednym rdzeniem CPU; Kept i jego baza danych zużywają z tego około 200–400 MB
([co przetestowano](/pl/install/hardware/)).

Cztery kroki, bez kopii repozytorium i bez wymyślania haseł:

```sh
mkdir kept && cd kept
curl -fsSLO https://raw.githubusercontent.com/keptinventory/kept/v1.14.16/compose.yaml
docker compose run --rm init
docker compose up -d
```

`compose.yaml` działa samodzielnie, więc wkleisz go też do Portainera, Dockge i podobnych narzędzi (zobacz
[bez terminala](#bez-terminala)).

:::note[Obrazy]
Wydania są publikowane w `ghcr.io/keptinventory/kept` z tagami `1`, `1.2` i `1.2.3`, nigdy
`latest`; `1.0.0` to pierwsze podpisane wydanie. Te same obrazy, podpisane tym samym kluczem, są w Docker
Hub jako `keptinventory/kept`. `compose.yaml` uruchamia wydanie, z którym go opublikowano, chyba że
`KEPT_IMAGE` w `.env` wskazuje inne; `init` zapisuje tam wersję, w której działał.
Jeśli chcesz, najpierw [je zweryfikuj](/pl/admin/verify-release/). Aby uruchomić własny build, w sklonowanym repozytorium:
`docker build -t kept:local .` i `KEPT_IMAGE=kept:local`.
:::

## Co się uruchamia

| Usługa | Działanie |
|---|---|
| `db` | Postgres, działa cały czas |
| `kept` | Kept na porcie 8080, działa cały czas |
| `bootstrap` | raz przy każdym starcie, potem kończy pracę: loginy i rozszerzenia bazy danych |
| `migrate` | raz przy każdym starcie, potem kończy pracę: migracje bazy danych |
| `init` | tylko gdy go uruchomisz (`docker compose run --rm init`): zapisuje `.env` |

## Caddy i Ollama

`compose.yaml` uruchamia sam Kept. `compose.full.yaml` to ten sam plik plus Caddy dla HTTPS (profil
`https`), Ollama dla lokalnej AI (profil `ollama`) oraz podział na osobne usługi web i worker,
zakomentowany. On też działa samodzielnie. Aby użyć go zamiast pierwszego:

```sh
curl -fsSLO https://raw.githubusercontent.com/keptinventory/kept/v1.14.16/compose.full.yaml
docker compose -f compose.full.yaml run --rm init
echo COMPOSE_FILE=compose.full.yaml >> .env
docker compose up -d
```

Gdy `COMPOSE_FILE` jest w `.env`, zwykłe `docker compose` czyta `compose.full.yaml`, więc każde polecenie
z tej dokumentacji działa tak, jak je zapisano. Usługi, sieć i wolumeny Kept są w obu plikach takie same:
instalację można przełączyć w dowolnej chwili i zachować dane.

## 1. Zapisz `.env`

```sh
docker compose run --rm init
```

`init` pyta o **adres, pod którym będziesz otwierać Kept**, np. `http://kept.home.arpa:8080` lub
`https://kept.example.org`. Z niego powstają linki, kody QR na drukowanych etykietach i kontrola, czy
żądanie przyszło z tej samej witryny, więc musi to być dokładnie to, co pokazuje przeglądarka, i nie
powinien się zmieniać: **używaj nazwy, a nie adresu IP.** Domowy router może kiedyś dać tej maszynie
nowy adres, a wydrukowane etykiety prowadziłyby wtedy donikąd. Ustaw nazwę w DNS routera albo w pliku
hosts na każdym urządzeniu. Adres IP też zadziała, jeśli go potwierdzisz.

Następnie `init` zapisuje `.env` obok `compose.yaml` z tym adresem (`KEPT_PUBLIC_URL`), portem
(`KEPT_HTTP_PORT`, z adresu `http://`), obrazem i kodem konfiguracji (`KEPT_SETUP_CODE`), po czym
pokazuje kod. `.env` nie zawiera żadnego hasła i tylko Ty możesz go czytać. Aby zmienić adres, uruchom
`init` ponownie: zaktualizuje te wiersze i zachowa resztę Twoich wpisów. Bez terminala podaj adres w
wierszu polecenia: `docker compose run --rm init --url http://kept.home.arpa:8080`.

Cała reszta jest opcjonalna; `compose.env.example` i
[dokumentacja konfiguracji](/reference/configuration/) opisują, do czego służy każda zmienna.

## 2. Uruchom

```sh
docker compose up -d
```

Compose uruchamia bazę danych i czeka, aż będzie w stanie healthy. Potem:

- **`bootstrap`** (jednorazowo, `kept bootstrap`) tworzy cztery loginy Kept do bazy danych oraz
  rozszerzenia `pg_trgm`, `unaccent` i `vector`. Przy pierwszym starcie generuje hasło każdego loginu
  do wolumenu; przy każdym starcie ustawia hasło każdego loginu na tę wartość, więc Postgres
  i Kept zawsze się zgadzają.
- **`migrate`** (jednorazowo, `kept migrate`) wykonuje migracje bazy danych raz, pod blokadą.
- **Kept** startuje na porcie 8080 (`KEPT_HTTP_PORT` zmienia port hosta).

## 3. Dokończ konfigurację

Otwórz adres, wpisz kod konfiguracji pokazany przez `init` i utwórz pierwsze konto: zostanie ono
administratorem serwera. Kept wypisuje też kod w swoim logu przy pierwszym starcie:

```sh
docker compose logs kept | grep "KEPT SETUP CODE"
```

Zgubiony kod wygenerujesz ponownie poleceniem:

```sh
docker compose run --rm migrate admin setup-code
```

Błędne kody blokują próby na jakiś czas, osobno dla każdego adresu i dla całego serwera. Jeśli Kept
stoi za proxy, któremu nie ufa, wszyscy dzielą adres tego proxy; zobacz
[reverse proxy](/pl/install/reverse-proxy/).

## 4. Zabezpiecz klucze

Przy pierwszym starcie, gdy `KEPT_SECRET_KEY` i `KEPT_AUTH_SECRET` nie są ustawione, Kept generuje oba do
wolumenu `kept-config` i zapisuje w logu jeden wiersz z informacją, gdzie. Klucz tajny szyfruje każdą
tajną wartość (klucze AI, hasła przechowywane w Kept): **kopia zapasowa przywraca wszystko oprócz tych
wartości, chyba że masz też klucz.**

Wypisz klucze i przechowuj je poza tym serwerem, np. w menedżerze haseł:

```sh
docker compose exec kept kept admin recovery-kit
```

Administracja → Status prosi o potwierdzenie, że masz zestaw odzyskiwania, a Kept wymaga tego przed
pierwszą tajną wartością, kluczem AI czy ustawieniem kopii zapasowych. Zobacz [zestaw odzyskiwania](/pl/admin/recovery-kit/).

## 5. Co dalej

- [Przełącz Kept na HTTPS](/pl/install/https/): aparat, instalacja aplikacji, powiadomienia push i
  położenie działają tylko przez HTTPS.
- [Skonfiguruj kopie zapasowe](/pl/admin/backups/).
- Poczta: ustaw `KEPT_SMTP_URL` (`smtp://` lub `smtps://`, z danymi logowania) i `KEPT_SMTP_FROM`, aby
  wysyłać mailem resety haseł, zaproszenia i przypomnienia. Bez nich przypomnienia docierają do ludzi
  tylko w aplikacji, a Administracja → Status informuje, że poczta nie jest skonfigurowana.

## Co tworzy Compose

| Wolumen | Zawartość | Kopia zapasowa? |
|---|---|---|
| `kept-db` | baza danych Postgres | przez kopię zapasową Kept, nigdy przez kopiowanie wolumenu w trakcie działania |
| `kept-data` | przesłane pliki (przy `KEPT_STORAGE=local`, domyślnym) | przez kopię zapasową Kept |
| `kept-config` | wygenerowane `KEPT_SECRET_KEY` i `KEPT_AUTH_SECRET` oraz hasła loginów `kept_app`, `kept_auth` i `kept_system` | przechowuj zestaw odzyskiwania; hasła zostaną utworzone na nowo, jeśli przepadną |
| `kept-owner` | hasło loginu `kept_owner` | nie; zostanie utworzone na nowo, jeśli przepadnie |
| `caddy-data`, `caddy-config` | certyfikaty Caddy (profil `https` w `compose.full.yaml`) | nie; Caddy pobierze nowe |

Superużytkownik bazy danych nie ma hasła, którego ktokolwiek potrzebuje: można się do niego dostać tylko
z wnętrza kontenera bazy, jako `docker compose exec db psql -U postgres`, oraz przez bootstrap, który
korzysta z sieci tego kontenera. Przez sieć każdy login potrzebuje swojego hasła. Nigdy nie publikuj
portu usługi `db` (bez `ports:`): Kept łączy się z nią przez sieć Compose.

Kontenery Kept działają jako użytkownik bez uprawnień roota (uid 10001), z głównym systemem plików tylko
do odczytu, bez żadnych uprawnień (capabilities) Linuksa i z `no-new-privileges`. Usługi `migrate` i
`kept` mają login właściciela bazy danych, a jego hasło biorą z wolumenu `kept-owner`, zamontowanego tylko
do odczytu, nigdy z `kept-config`: `kept` wykonuje nocną kopię zapasową ([login właściciela](/pl/admin/backups/#dane-logowania-właściciela)).
Instalacja sprzed 1.13.0 z `KEPT_DB_OWNER_PASSWORD` w `.env` ma zamiast tego to hasło w środowisku
kontenera `kept` (pokazuje je `docker inspect`). `init` to jedyny
wyjątek od zasady braku roota: działa jako root, bez sieci i tylko z uprawnieniami potrzebnymi, by
utworzyć `.env` w Twoim folderze i oddać go Tobie, po czym kończy pracę.

## Bez terminala

Portainer, Dockge i podobne narzędzia przyjmują `compose.yaml` (lub `compose.full.yaml`) bez zmian. Nie uruchamiają `init`, więc ustaw zamiast tego dwie
zmienne w ich edytorze środowiska: `KEPT_PUBLIC_URL` (adres, jak wyżej) i
`KEPT_SETUP_CODE` (sześć znaków z 0–9 i A–Z bez I, L, O i U, np. `KPT-2X9`; albo zostaw puste
i odczytaj kod z logu Kept). Przypnij `KEPT_IMAGE` do konkretnego wydania, jeśli narzędzie tego nie robi.

## Instalacja sprzed 1.13.0

Instalacja utworzona z kopii repozytorium ma w `.env` pięć wierszy `KEPT_DB_*_PASSWORD`.
Z tym `compose.yaml` są używane dokładnie tak, jak je podano, i nic nie jest generowane: zaktualizuj
repozytorium (albo pobierz nowy `compose.yaml` obok starego `.env`) i uruchom
`docker compose up -d`. Usunięcie tych wierszy później albo ponowne zapisanie `.env` przez `init` też
jest bezpieczne: następny start wygeneruje nowe hasła i ustawi je w Postgresie. Puste `KEPT_IMAGE`
oznaczało kiedyś budowanie z repozytorium; teraz uruchamia wydanie wskazane w `compose.yaml`, więc jeśli
budujesz własny obraz, ustaw `KEPT_IMAGE=kept:local`.

## Web i worker osobno

Jeden kontener serwuje aplikację webową i wykonuje zadania w tle (`KEPT_ROLE=all`, domyślnie). Aby
je rozdzielić, uruchom drugą usługę Kept z `KEPT_ROLE=worker` obok usługi z `KEPT_ROLE=web`. Worker
nie serwuje HTTP; healthcheck obrazu kieruje się `KEPT_ROLE` i sprawdza zamiast tego pętlę zadań
workera, więc żadna z usług nie potrzebuje nadpisania (`compose.full.yaml` ma obie usługi
zakomentowane). To worker wykonuje nocną kopię zapasową, więc to on potrzebuje loginu właściciela i
zamontowanego katalogu docelowego kopii.
