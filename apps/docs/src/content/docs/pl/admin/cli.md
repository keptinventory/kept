---
title: CLI dla operatora
description: kept migrate i kept admin – co robi każde polecenie i jak je uruchomić w Compose.
sidebar:
  order: 7
---

Obraz zawiera polecenie `kept` dla osoby, która prowadzi serwer: migracje, sposób na powrót, gdy
nikt nie może się zalogować, klucze, kopie zapasowe. `kept admin --help` wypisuje wszystko; każde
polecenie, które coś zmienia, trafia do dziennika audytu, a osoba, której konta dotyczy, dostaje
o tym e-mail.

## Uruchamianie w Compose

Większość poleceń potrzebuje danych logowania **właściciela** bazy danych (`KEPT_OWNER_DATABASE_URL`).
Ma je jednorazowa usługa `migrate`, a także usługa `kept` z `compose.yaml` wersji 1.14.9 (dla
nocnej kopii zapasowej). Punktem wejścia `migrate` jest `kept`, więc:

```sh
docker compose run --rm migrate admin <command>
```

Dwa rodzaje poleceń potrzebują za to wolumenów kontenera, który obsługuje aplikację:

- `recovery-kit` odczytuje klucze z wolumenu konfiguracji i wypisuje je nawet bez bazy danych:
  `docker compose exec kept kept admin recovery-kit`. Z danymi logowania właściciela (`compose.yaml`
  z wersji 1.14.9) zawiera też repozytorium kopii zapasowych, jego hasło i dane dostępowe.
- `token create` potrzebuje kluczy i danych logowania, z których korzysta aplikacja, a ma je
  kontener `kept`: `docker compose exec kept kept admin token create …`
  ([niżej](#token-wydany-na-serwerze)).
- `rotate-key`, `backup`, `restore` i `export` potrzebują kluczy lub plików, a także danych
  logowania właściciela, które ma usługa `kept`
  ([dane logowania właściciela](/pl/admin/backups/#dane-logowania-właściciela)). Uruchamiaj je
  w jednorazowym kontenerze:
  `docker compose run --rm --no-deps --entrypoint kept kept admin <command>`.

## Polecenia

| Polecenie | Co robi |
|---|---|
| `kept migrate` | Stosuje oczekujące migracje jeden raz, pod blokadą bazy danych (usługa `migrate` uruchamia je przy każdym starcie). |
| `kept admin setup-code` | Ponownie wydaje kod konfiguracji pierwszego uruchomienia, dopóki konfiguracja trwa, i znosi blokadę całego serwera. |
| `kept admin reset-password <login>` | Jednorazowy kod resetu hasła, ważny godzinę; wylogowuje konto na wszystkich urządzeniach. |
| `kept admin disable-user <login>` / `enable-user <login>` | Blokuje logowanie na konto (i kończy jego sesje) albo znowu na nie pozwala. |
| `kept admin transfer-ownership <locationId> <toUserId>` | Przekazuje lokalizację innemu właścicielowi; dotychczasowy właściciel zostaje jej administratorem. |
| `kept admin recovery-kit [--format text\|html] [--out <file>]` | Zestaw odzyskiwania do przechowywania poza serwerem: klucze, repozytorium kopii zapasowych i jego dane dostępowe, kroki przywracania. Zobacz [zestaw odzyskiwania](/pl/admin/recovery-kit/). |
| `kept admin token create --user <login> --scope read\|write --name <name>` | Token osobisty dla klientów MCP i Home Assistant, wypisywany jeden raz; `--expires <days>`, `--location <id or name>` (można powtarzać), `--confirm-cross-location`. Od wersji 1.13.0. Zobacz [token wydany na serwerze](#token-wydany-na-serwerze). |
| `kept admin gen-key` | Wypisuje nowy klucz, jeśli chcesz samodzielnie ustawić `KEPT_SECRET_KEY` lub `KEPT_AUTH_SECRET`. |
| `kept admin rotate-key` | Ustawia nowy klucz tajny jako bieżący i ponownie szyfruje nim każdy zapisany sekret. `--resume` kończy przerwaną rotację; `--drop <version>` usuwa wycofany klucz, którego nic już nie używa. |
| `kept admin backup` | Wykonuje kopię zapasową teraz (migawkę restic); `--list` wypisuje migawki i ewentualne starsze kopie sprzed restic; `--accept-size` przyjmuje znacznie mniejszą kopię jako nową normę. Zobacz [kopie zapasowe](/pl/admin/backups/). |
| `kept admin backup verify` | Sprawdza repozytorium kopii zapasowych; `--read-data <percent>` odczytuje dodatkowo podany odsetek danych; przy przechowywaniu plików w S3 porównuje pliki z zasobnikiem (`--all-files` sprawdza każdy, a nie co dwudziesty). |
| `kept admin backup drill --into <database>` | Przywraca najnowszą kopię do **pustej** bazy roboczej i ją sprawdza: [comiesięczne próbne przywracanie](/pl/admin/restore/#comiesięczne-próbne-przywracanie). |
| `kept admin backup unlock` | Usuwa nieaktualną blokadę restic po awarii; odmawia, gdy trwa kopia zapasowa. |
| `kept admin restore <snapshot>` | Przywraca migawkę (albo `latest`) do **pustej** bazy danych i ją weryfikuje; `--legacy <id>` przywraca kopię sprzed restic, przez jedno wydanie. Zobacz [przywracanie](/pl/admin/restore/). |
| `kept admin readable --out <dir>` | Zapisuje [kopię do przeglądania](/pl/admin/read-with-restic/) każdej lokalizacji (HTML, CSV, pliki) w katalogu; `--location <id>` dla jednej, `--no-pdf` bez plików PDF z inwentarzem. |
| `kept admin storage copy --to s3\|local` | Kopiuje każdy plik do drugiego magazynu, sprawdzając skrót każdego z nich; `--dry-run` tylko liczy. Zobacz [zmianę miejsca przechowywania plików](/pl/admin/storage/). |
| `kept admin storage verify --store s3\|local` | Sprawdza, czy każdy plik, do którego odwołuje się baza danych, jest w tym magazynie i ma właściwą zawartość. |
| `kept admin export --out <dir>` | Każdy wiersz w surowej postaci, z sekretami nadal zaszyfrowanymi, i każdy plik, do nowego katalogu: wyjście awaryjne, równie wrażliwe jak kopia zapasowa. |
| `kept admin backfill-pdf-text` | Odczytuje tekst plików PDF przesłanych, zanim Kept zaczął czytać PDF-y, żeby wyszukiwanie je znajdowało. |
| `kept admin config` | Wypisuje [opis konfiguracji](/reference/configuration/) dla tej wersji. |

`kept admin seed` służy do programowania i odmawia działania w środowisku produkcyjnym.

## Token wydany na serwerze

Aplikacja tworzy tokeny osobiste tylko przez HTTPS (Ustawienia → Połączenia odmawia przez zwykłe
`http`). Kept w sieci domowej działający przez `http` nadal może połączyć się z aplikacją AI albo
z [Home Assistant](/pl/users/home-assistant/): token tworzy tam osoba, która prowadzi serwer.
Od wersji 1.13.0:

```sh
docker compose exec kept kept admin token create \
  --user ibrahim@example.com --scope read --name "Home Assistant"
```

- `--user` to osoba, w której imieniu działa token: jej adres e-mail albo nazwa użytkownika konta
  zarządzanego. Token może to, co ona, i nic więcej.
- `--scope read` tylko odczytuje; `--scope write` może też zmieniać.
- Bez `--location` token sięga do każdej lokalizacji, do której należy dana osoba, z wyjątkiem tych,
  do których nie może: lokalizacji wymagającej uwierzytelniania dwuskładnikowego (token utworzony
  tutaj nie ma drugiego składnika; taki utwórz w Ustawienia → Połączenia, przez HTTPS) oraz, dla
  tokenu z zapisem, tych, w których osoba jest przeglądającym. Każda pominięta lokalizacja jest
  wymieniona z nazwy. `--location` (identyfikator albo nazwa, można powtarzać) wybiera je zamiast tego.
- Token z zapisem obejmujący lokalizacje o różnych członkach zatrzymuje się z ostrzeżeniem, tak jak
  w aplikacji; `--confirm-cross-location` i tak go tworzy.
- `--expires <days>` kończy jego ważność po tylu dniach; bez tego działa, dopóki nie zostanie
  unieważniony.

Token jest wypisywany jeden raz, w wierszu zaczynającym się od `KEPT TOKEN:`, razem z adresem
serwera MCP. Kept przechowuje tylko jego odcisk. Osoba widzi go w sekcji **Ustawienia → Połączenia**,
gdzie może go unieważnić, i dostaje o tym e-mail.
