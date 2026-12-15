---
title: Zarządzany Postgres
description: Kept na PostgreSQL 18 od dostawcy – którzy dostawcy działają i SQL, który tworzy role i rozszerzenia Kept.
sidebar:
  order: 5
---

Kept może używać zarządzanego PostgreSQL zamiast dołączonego. Potrzebuje **PostgreSQL 18** i trzech
rozszerzeń w schemacie `public`: `pg_trgm`, `unaccent` i `vector` (pgvector).

## Którzy dostawcy działają

Na podstawie dokumentacji każdego dostawcy, przeczytanej 6 października 2026; żadnego jeszcze nie
sprawdzono z Kept w praktyce.

| Dostawca | PostgreSQL 18 | Uwagi |
|---|---|---|
| AWS RDS for PostgreSQL | tak | Rozszerzenia tworzy użytkownik główny (master user). Jeśli administrator zawęził `rds.allowed_extensions`, wpisz tam wszystkie trzy. |
| Google Cloud SQL | tak | Tworzy je domyślny użytkownik `postgres` (członek `cloudsqlsuperuser`). |
| Azure Database for PostgreSQL, flexible server | tak | **Najpierw lista dozwolonych:** dodaj `pg_trgm,unaccent,vector` do parametru serwera `azure.extensions`, potem uruchom SQL jako administrator serwera. |
| DigitalOcean Managed PostgreSQL | tak | **Tylko Standard Edition**, jako `doadmin`. Advanced Edition nie może tworzyć rozszerzeń, więc nie uruchomi Kept. |
| Neon | tak | Tworzy je własna rola projektu (członek `neon_superuser`). |
| Supabase | **nie** | Nie oferuje PostgreSQL 18, a rozszerzenia umieszcza w schemacie `extensions`, nie w `public`. |

## SQL

`pg_trgm` i `unaccent` to zaufane rozszerzenia, ale `vector` z pgvector już nie, więc zwykły
użytkownik bez uprawnień superużytkownika nie może go utworzyć. Uruchom to **jako użytkownik
administracyjny dostawcy**, połączony z bazą, której będzie używać Kept, ze swoimi hasłami w miejscu
`…` i nazwą bazy w miejscu `<database>`:

```sql
-- Azure: allow-list pg_trgm,unaccent,vector in azure.extensions first.
CREATE ROLE kept_owner  LOGIN PASSWORD '…' NOSUPERUSER NOCREATEROLE NOCREATEDB NOBYPASSRLS;
CREATE ROLE kept_app    LOGIN PASSWORD '…' NOSUPERUSER NOCREATEROLE NOCREATEDB NOBYPASSRLS;
CREATE ROLE kept_auth   LOGIN PASSWORD '…' NOSUPERUSER NOCREATEROLE NOCREATEDB NOBYPASSRLS;
CREATE ROLE kept_system LOGIN PASSWORD '…' NOSUPERUSER NOCREATEROLE NOCREATEDB NOBYPASSRLS;
-- A request can't run away or sit idle inside a transaction.
ALTER ROLE kept_app SET statement_timeout = '15s';
ALTER ROLE kept_app SET idle_in_transaction_session_timeout = '30s';
CREATE EXTENSION IF NOT EXISTS pg_trgm  WITH SCHEMA public;
CREATE EXTENSION IF NOT EXISTS unaccent WITH SCHEMA public;
CREATE EXTENSION IF NOT EXISTS vector   WITH SCHEMA public;
-- A non-superuser admin may hand ownership to a role only while it is a member of that role.
GRANT kept_owner TO CURRENT_USER;
ALTER DATABASE <database> OWNER TO kept_owner;
ALTER SCHEMA public OWNER TO kept_owner;
REVOKE kept_owner FROM CURRENT_USER;
```

Każde polecenie uruchomiono lokalnie na PostgreSQL 18.6 jako użytkownik bez uprawnień
superużytkownika, z atrybutami, które Azure opisuje dla swojego administratora; tylko
`CREATE EXTENSION vector` wymagało więcej, a to właśnie daje rola administratora dostawcy.

Dwa limity czasu na `kept_app` mają znaczenie: własna konfiguracja Compose w Kept ustawia te same, a
migracje Kept nie mogą tego zrobić (rola właściciela nie może zmieniać innych ról).

## Cztery loginy

| Zmienna | Login | Do czego |
|---|---|---|
| `KEPT_DATABASE_URL` | `kept_app` | każde żądanie, z zabezpieczeniami na poziomie wierszy (row-level security) |
| `KEPT_AUTH_DATABASE_URL` | `kept_auth` | logowanie |
| `KEPT_SYSTEM_DATABASE_URL` | `kept_system` | zadania w tle i pierwsza konfiguracja |
| `KEPT_OWNER_DATABASE_URL` | `kept_owner` | `kept migrate`, `kept admin` i zrzut do kopii zapasowej |

**Nigdy nie kieruj żadnego z nich na użytkownika administracyjnego dostawcy.** Kilku dostawców daje
mu `BYPASSRLS` (`doadmin` w DigitalOcean, `neon_superuser` w Neon), co wyłączyłoby zabezpieczenia na
poziomie wierszy, które oddzielają dane jednego gospodarstwa domowego od danych innego. Wszystkie
cztery role Kept mają `NOBYPASSRLS`.

Większość dostawców wymaga TLS: dodaj do każdego URL-a `sslmode` podany w ich dokumentacji.
