---
title: Zestaw odzyskiwania
description: Klucze i dane dostępowe kopii zapasowych, dzięki którym kopia zapasowa znów staje się działającym Kept. Trzymaj je wszędzie, byle nie na serwerze.
sidebar:
  order: 4
---

Kept szyfruje każdą tajną wartość, którą przechowuje (klucze AI i sekrety, które trzymasz przy
przedmiotach, na przykład hasło Wi-Fi routera), kluczem `KEPT_SECRET_KEY`, a sesje podpisuje kluczem
`KEPT_AUTH_SECRET`. Żadnego z nich celowo nie ma w bazie danych ani w kopii zapasowej: ktoś, kto
zdobędzie Twoją kopię zapasową, nie powinien dostać razem z nią Twoich sekretów. Druga strona
medalu: **bez klucza przywracanie odtwarza wszystko oprócz tajnych wartości i kluczy AI, których
już nigdy nie da się odczytać.**

Zestaw odzyskiwania to wszystko, czego potrzebujesz, żeby odbudować Kept z kopii zapasowej. Trzymaj
go w menedżerze haseł albo na papierze, w miejscu, które nie zginie razem z serwerem.

## Co zawiera

- `KEPT_SECRET_KEY` i `KEPT_AUTH_SECRET`;
- po rotacji klucza: wersję klucza (`KEPT_SECRET_KEY_VERSION`) i każdy wycofany klucz
  (`KEPT_SECRET_KEYS_RETIRED`), których nadal potrzebują starsze kopie zapasowe;
- repozytorium restic kopii zapasowych, **jego hasło i dane dostępowe do magazynu** (klucze S3
  i region albo klucz SFTP i przypięty klucz hosta serwera jako wiersz `known_hosts`), albo
  „Nie skonfigurowano kopii zapasowych”;
- adres serwera, wersję i rewizję Kept, datę utworzenia zestawu;
- kroki przywracania opisane zwykłymi słowami i polecenia, które pozwalają
  [przeczytać inwentarz samym restic](/pl/admin/read-with-restic/), z już wpisanym repozytorium.

To zwykły tekst albo strona do wydruku zrobiona z tych samych wierszy (bez skryptów, nic nie jest
skądkolwiek wczytywane).

## Jak go zdobyć

Z serwera, w dowolnej chwili:

```sh
docker compose exec kept kept admin recovery-kit
```

Zestaw jest wypisywany w terminalu; nic nie jest nigdzie zapisywane. `--format html` daje stronę do
wydruku, a `--out <file>` zapisuje go do pliku, który możesz odczytać tylko Ty. Klucze są wypisywane
nawet wtedy, gdy baza danych nie działa; część o kopiach zapasowych wymaga danych logowania
właściciela bazy danych (`KEPT_OWNER_DATABASE_URL`, które ma usługa `kept`:
[dane logowania właściciela](/pl/admin/backups/#dane-logowania-właściciela)), a bez nich zestaw
informuje, że jej brakuje. Z tymi danymi logowania wypisanie liczy się jako pobranie (niżej)
i trafia do dziennika audytu.

Z poziomu przeglądarki: **Administracja → Status → Zestaw odzyskiwania → Pobierz zestaw odzyskiwania**,
jako administrator serwera, tylko przez HTTPS, po ponownym wpisaniu hasła (albo, w przypadku konta
bez hasła, w ciągu dziesięciu minut od zalogowania: logowanie kluczem dostępu się liczy; w przeciwnym
razie „Zaloguj się ponownie”). Wybierz plik tekstowy albo stronę do wydruku. Każde pobranie trafia
do dziennika audytu, a żadna część zestawu nie zostaje w miejscu, które mógłby otworzyć ktoś, kto
przyjdzie później.

## Kiedy Kept o niego prosi

Konfiguracja nie czeka na zestaw, ale Kept prosi o jego potwierdzenie przed pierwszą z tych
czynności: zapisaniem tajnej wartości, dodaniem klucza AI albo skonfigurowaniem kopii zapasowych.
Do tego czasu prosi o niego Administracja → Status; pobranie liczy się jako potwierdzenie. Strona
statusu prosi ponownie, gdy pobrany zestaw jest nieaktualny: po zmianie ustawień kopii zapasowych
albo po rotacji klucza (`kept admin rotate-key`).

## Jeśli ustawiasz klucze samodzielnie

Gdy `KEPT_SECRET_KEY` i `KEPT_AUTH_SECRET` są w Twoim własnym środowisku (każdy wygenerujesz
poleceniem `kept admin gen-key`), Kept używa ich bez zmian, a wolumen `kept-config` pozostaje pusty.
Zestaw nadal je wypisuje; przechowywanie kopii nadal jest Twoim zadaniem.

## Rotacja klucza

```sh
docker compose exec kept kept admin rotate-key
```

ustawia nowy klucz jako bieżący i ponownie szyfruje nim każdy zapisany sekret. Polecenie wymaga
danych logowania właściciela bazy danych, więc usługa `kept` musi mieć `KEPT_OWNER_DATABASE_URL`
([dane logowania właściciela](/pl/admin/backups/#dane-logowania-właściciela)). Jeśli samodzielnie zarządzasz
kluczami, polecenie mówi, co ustawić. Stary klucz trafia na listę wycofanych, więc kopie zapasowe
sprzed rotacji nadal się otwierają: potem pobierz nowy zestaw.
