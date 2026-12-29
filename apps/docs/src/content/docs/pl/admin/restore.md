---
title: Przywracanie i próby przywracania
description: Przywróć kopię zapasową do nowej, pustej bazy danych, udowodnij, że się zgadza, podmień ją – i ćwicz to co miesiąc.
sidebar:
  order: 2
---

Kept przywraca **wyłącznie do nowej, pustej bazy danych**, sprawdza ją, a podmianę zostawia Tobie.
Odmawia przywracania do bazy, w której cokolwiek jest, więc nie da się go przez pomyłkę skierować
na działającą bazę.

## Przywracanie

1. **Wypisz migawki:**

   ```sh
   docker compose run --rm --no-deps --entrypoint kept kept admin backup --list
   ```

   To uruchamia CLI w jednorazowym kontenerze `kept`, który ma wolumen danych, klucze, dane
   logowania właściciela (`compose.yaml` daje je od wersji 1.14.9) i ustawienia kopii zapasowych
   (z `.env` albo zapisane w Administracja → Kopie zapasowe; zobacz
   [kopie zapasowe](/pl/admin/backups/#włączanie)).

2. **Utwórz pustą bazę danych** obok działającej, jako superużytkownik bazy danych:

   ```sh
   docker compose exec db psql -U postgres -c "CREATE DATABASE kept_restored OWNER kept_owner"
   docker compose exec db psql -U postgres -d kept_restored -c \
     "CREATE EXTENSION pg_trgm; CREATE EXTENSION unaccent; CREATE EXTENSION vector; ALTER SCHEMA public OWNER TO kept_owner;"
   ```

   W zarządzanym Postgresie uruchom zamiast tego dla nowej bazy wiersze z
   [SQL dla dostawcy](/pl/install/managed-postgres/#sql), które tworzą rozszerzenia i ustawiają
   właściciela.

3. **Przywróć do niej**, najpierw wczytując `.env` do powłoki (`set -a; . ./.env; set +a`):

   ```sh
   docker compose run --rm --no-deps --entrypoint kept \
     -e KEPT_OWNER_DATABASE_URL="postgres://kept_owner:${KEPT_DB_OWNER_PASSWORD}@db:5432/kept_restored" \
     kept admin restore <snapshot>
   ```

   Kept wyjmuje z migawki bazę danych i pliki, porównuje zrzut z jego manifestem, sprawdza, czy
   `pg_restore` pasuje do głównej wersji serwera i czy rozszerzenia istnieją, przywraca w jednej
   transakcji, a potem porównuje **liczbę wierszy i skrót danych każdej tabeli** z manifestem:
   każda tabela, której dane się różnią, nawet przy tej samej liczbie wierszy, oznacza nieudane
   przywracanie. Pliki wracają do magazynu wskazanego przez `KEPT_STORAGE`, a SHA-256 każdego z nich
   jest sprawdzany. Na koniec Kept wypisuje polecenia podmiany.

4. **Podmień**, przy zatrzymanym Kept, jako superużytkownik:

   ```sh
   docker compose stop kept
   docker compose exec db psql -U postgres -c "ALTER DATABASE kept RENAME TO kept_before_restore"
   docker compose exec db psql -U postgres -c "ALTER DATABASE kept_restored RENAME TO kept"
   docker compose up -d
   ```

   Zachowaj `kept_before_restore`, dopóki nie będziesz mieć pewności, potem ją usuń.

Zmiana nazwy bazy danych wymaga superużytkownika, a żadne z danych logowania Kept nim nie jest:
dlatego Kept wypisuje te polecenia, zamiast je uruchamiać.

## Po utracie serwera

Na nowej maszynie: zainstaluj Kept jak w [Instalacji z Docker Compose](/pl/install/compose/),
a przed pierwszym uruchomieniem wpisz do `.env` **klucze z zestawu odzyskiwania** (`KEPT_SECRET_KEY`,
`KEPT_AUTH_SECRET` oraz `KEPT_SECRET_KEY_VERSION` i `KEPT_SECRET_KEYS_RETIRED`, jeśli zestaw je
wymienia), a miejsce docelowe kopii zapasowych i jego hasło do `compose.override.yaml`. Potem:

```sh
docker compose up -d db
docker compose run --rm --no-deps --entrypoint kept kept admin backup --list
docker compose run --rm --no-deps --entrypoint kept kept admin restore <snapshot>
docker compose up -d
```

Baza danych `kept` nowej instalacji jest jeszcze pusta (usługa `migrate` jeszcze się nie
uruchomiła), więc przywracanie trafia prosto do niej; nie ma czego podmieniać.
Bez kluczy wraca wszystko oprócz tajnych wartości i kluczy AI, których nie da się odczytać.

## Comiesięczne próbne przywracanie

Kopia zapasowa, której nikt nie przywrócił, to nadzieja, a nie kopia zapasowa. Raz w miesiącu
przywróć najnowszą migawkę do roboczej bazy danych i pozwól Kept ją porównać (z wczytanym `.env`,
jak wyżej):

```sh
docker compose exec db psql -U postgres -c "CREATE DATABASE kept_drill OWNER kept_owner"
docker compose exec db psql -U postgres -d kept_drill -c \
  "CREATE EXTENSION pg_trgm; CREATE EXTENSION unaccent; CREATE EXTENSION vector; ALTER SCHEMA public OWNER TO kept_owner;"
docker compose run --rm --no-deps --entrypoint kept kept admin backup drill \
  --into "postgres://kept_owner:${KEPT_DB_OWNER_PASSWORD}@db:5432/kept_drill"
docker compose exec db psql -U postgres -c "DROP DATABASE kept_drill"
```

Próbne przywracanie odtwarza najnowszą udaną migawkę, porównuje liczby wierszy i skróty, sprawdza
SHA-256 50 plików (`--all-files` sprawdza wszystkie) i zapisuje próbę w **działającej** bazie
danych, co zamyka alert „Czas na próbne przywracanie” w Administracja → Status. Nigdy nie dotyka
działających danych.

## Sprawdzanie repozytorium

Proces w tle sprawdza repozytorium co tydzień (`restic check`). Żeby sprawdzić je teraz albo
dodatkowo odczytać część danych:

```sh
docker compose run --rm --no-deps --entrypoint kept kept admin backup verify --read-data 5%
```

Przy przechowywaniu plików w S3 weryfikacja sprawdza też każdy plik z manifestu w zasobniku. Jeśli
awaria zostawiła na repozytorium nieaktualną blokadę, usuwa ją `kept admin backup unlock`; odmawia,
gdy trwa kopia zapasowa.
