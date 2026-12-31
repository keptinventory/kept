---
title: Kopie zapasowe
description: Co noc zaszyfrowane migawki restic bazy danych, plików i kopii do przeglądania, na inny dysk, do zasobnika S3 lub na serwer SFTP.
sidebar:
  order: 1
---

Co noc Kept wykonuje jedną **migawkę restic**: zaszyfrowaną wybranym przez Ciebie hasłem,
zdeduplikowaną (noc bez niczego nowego dodaje prawie nic) i wysłaną w miejsce inne niż własny
dysk serwera.

## Co zawiera migawka

- **Bazę danych**, zrzuconą z jednego spójnego momentu, z manifestem liczby wierszy każdej tabeli
  i skrótem jej danych, dzięki czemu przywracanie może udowodnić, że przywróciło dokładnie to, co było.
- **Pliki** (zdjęcia, paragony, dokumenty), jeśli są przechowywane na dysku serwera. Gdy pliki
  są w S3, migawka ich nie zawiera: zobacz [niżej](#gdy-pliki-są-w-s3).
- **Kopię do przeglądania każdej lokalizacji**: strony, arkusze kalkulacyjne, miniatury i paragony,
  które otworzysz w przeglądarce, mając tylko restic. Zobacz
  [jak przeczytać inwentarz samym restic](/pl/admin/read-with-restic/).

Kluczy **nie ma** w kopii zapasowej. Trzymaj [zestaw odzyskiwania](/pl/admin/recovery-kit/) gdzie indziej.

## Dokąd może trafić

| Miejsce docelowe | Co podajesz | Repozytorium restic |
|---|---|---|
| Katalog: inny dysk albo udział NAS zamontowany na serwerze | jego ścieżkę, poza `KEPT_DATA_DIR` | `<directory>/restic` |
| Zasobnik zgodny z S3: AWS albo punkt końcowy S3 innego dostawcy | punkt końcowy, region, zasobnik, prefiks i klucze | `restic/` pod prefiksem |
| Serwer SFTP | host, port, użytkownika, ścieżkę, klucz hosta serwera i klucz prywatny | podaną ścieżkę |

Ustaw jedno miejsce docelowe. Najlepiej wybierz inną maszynę albo inną fizyczną lokalizację:
katalog na tym samym dysku co dane Kept zostanie odrzucony, a strona statusu ostrzega, gdy miejsce
docelowe dzieli z nimi dysk. Punkt końcowy S3 Cloudflare R2 był już używany z Kept; punkt
Backblaze B2 powinien działać, ale nie był testowany. SFTP przypina klucz hosta serwera i łączy się
tylko wtedy, gdy klucz się zgadza.

## Włączanie

Wszystko ustawia administrator serwera w sekcji **Administracja → Kopie zapasowe**, przez HTTPS,
po potwierdzeniu [zestawu odzyskiwania](/pl/admin/recovery-kit/):

1. **Wybierz miejsce na kopie zapasowe** i wypełnij jego pola.
2. **Ustaw hasło**, co najmniej 12 znaków. **Bez hasła nie ma kopii:** Kept nigdy nie zapisuje
   niezaszyfrowanej kopii zapasowej. Jeśli zgubisz hasło, kopii nie da się odczytać – dlatego jest
   ono w zestawie odzyskiwania.
3. **Zapisz.** Kopia zapasowa wykonuje się co noc o pokazanej godzinie (UTC).
4. **Testuj**: Kept otwiera repozytorium zapisanym hasłem albo proponuje jego utworzenie. Miejsce
   docelowe, które nie odpowie w ciągu 45 sekund, zostaje zgłoszone razem z przyczyną („Nie udało
   się połączyć”, „Nieprawidłowe hasło”). **Uruchom teraz** od razu wykonuje kopię zapasową.

**Zasobnik lub SFTP nie wymagają niczego więcej, gdy Docker Compose działa na `compose.yaml` z wersji 1.14.9; Helm nie wymaga niczego.** Katalog wymaga
najpierw zamontowania tego dysku w kontenerze (niżej), bo Kept może zapisywać tylko tam, gdzie
kontener widzi.

### Co strona przechowuje i kto to widzi

- Ustawienia są zapisywane w bazie danych Kept. Hasło, klucz tajny zasobnika i klucz prywatny SFTP
  są **szyfrowane kluczem tajnym Kept**, zanim zostaną zapisane, i nigdy nie wracają do przeglądarki:
  strona pokazuje „Zapisano; nie zostanie już pokazane” i przycisk Zastąp.
- Nigdy nie trafiają do logu, a dziennik audytu zapisuje, że sekret się zmienił, nigdy jego wartość.
  Jak każdy sekret w Kept, kopia zapasowa bazy danych przechowuje je nadal zaszyfrowane.
- Tylko administratorzy serwera mogą otworzyć tę stronę albo cokolwiek na niej zmienić. Test jest
  ograniczony do 10 prób w ciągu 10 minut na administratora.
- Każda zmiana sprawia, że pobrany zestaw odzyskiwania staje się nieaktualny: pobierz go ponownie.

### Ustawione przez serwer

Zmienna środowiskowa ma pierwszeństwo przed stroną i pojawia się na niej jako „Ustawione przez
środowisko serwera”, tylko do odczytu, więc operator może ustalić pole we wdrożeniu:
`KEPT_BACKUP_DIR`, `KEPT_BACKUP_S3_*` lub `KEPT_BACKUP_SFTP*` ustalają miejsce docelowe,
`KEPT_BACKUP_PASSWORD` hasło, a `KEPT_BACKUP_TIME` i `KEPT_BACKUP_KEEP_*` swoje własne pola.
Instalacja, która je ustawia, działa dalej tak jak wcześniej. Zobacz
[opis konfiguracji](/reference/configuration/).

### Dane logowania właściciela

Kopia zapasowa zrzuca każdą tabelę, więc działa jako właściciel bazy danych: proces, który
uruchamia zadania w tle Kept, potrzebuje `KEPT_OWNER_DATABASE_URL`.

- **Docker Compose:** od wersji 1.14.9 `compose.yaml` daje usłudze `kept` dane logowania
  właściciela, a hasło bierze z wolumenu `kept-owner`, zamontowanego tylko do odczytu. Przy starszym
  `compose.yaml` pobierz ten z tej wersji ([aktualizacje](/pl/admin/upgrades/)); plik
  `compose.override.yaml`, który dodawał te dane logowania, nadal działa i można go usunąć.
  Instalacja sprzed 1.13.0, która trzyma `KEPT_DB_OWNER_PASSWORD` w `.env`, ma to hasło zamiast
  tego w adresie URL, więc jest ono w środowisku kontenera `kept` (pokazuje je `docker inspect`).
- **Helm:** `backup.enabled` (domyślnie włączone) przekazuje je podowi, który uruchamia zadania.
- **Proxmox VE:** instalacja przekazuje je Kept. **Unraid:** nie są skonfigurowane, więc kopiuj folder
  appdata ([instalacja na Unraid](/pl/install/unraid/#kopie-zapasowe)).
- Bez nich Administracja → Kopie zapasowe pokazuje „Kopie zapasowe nie mogą jeszcze działać”,
  a **Uruchom teraz** czeka; kopia zapasowa skonfigurowana mimo to co noc wywołuje alert
  administracyjny, a nie cichą lukę.

### Katalog jako miejsce docelowe

Zamontuj dysk zarówno w `kept`, jak i w `migrate` (który wykonuje migawkę przed aktualizacją),
plikiem `compose.override.yaml` obok `compose.yaml`:

```yaml
services:
  kept:
    volumes:
      - /mnt/backup/kept:/backups
  migrate:
    volumes:
      - /mnt/backup/kept:/backups
```

Potem wybierz **Katalog** ze ścieżką `/backups`. Katalog musi należeć do użytkownika Kept:

```sh
sudo mkdir -p /mnt/backup/kept
sudo chown 10001:10001 /mnt/backup/kept
sudo chmod 700 /mnt/backup/kept
```

W Helm `backup.persistence` daje mu wolumen w `/backups`.

### Home Assistant

[Aplikacja Home Assistant](/pl/install/home-assistant/) nie uruchamia własnych kopii zapasowych
Kept: kopie zapasowe Home Assistant zawierają bazę danych, pliki i klucze Kept. Administracja →
Kopie zapasowe mówi tam o tym i nie oferuje żadnych ustawień.

## Kiedy i jak długo

- **Kiedy:** co noc o godzinie ustawionej w Administracja → Kopie zapasowe, `HH:MM` w UTC
  (domyślnie `02:30`). Nowa godzina obowiązuje od następnej nocy, bez restartu; zamiast tego
  można ją ustalić zmienną `KEPT_BACKUP_TIME`.
- **Uruchom teraz** wykonuje jedną kopię od razu; ponowne naciśnięcie, gdy ta czeka lub trwa,
  zostaje odrzucone („Kopia zapasowa już trwa”), zamiast trafić dwa razy do kolejki. Kopia
  przerwana przez restart lub brak pamięci tego nie blokuje; następne uruchomienie oznacza ją jako
  przerwaną.
- **Na małej maszynie** (poniżej 4 GB albo z limitem kontenera poniżej 4 GB) restic działa na
  najwyżej dwóch rdzeniach z miękkim limitem pamięci; `GOMAXPROCS` i `GOMEMLIMIT` w środowisku Kept
  (w Compose w pliku `compose.override.yaml`) nadpisują oba ustawienia.
- **Jak długo są przechowywane:** najnowsza migawka z każdego z ostatnich **7 dni, 4 tygodni
  i 6 miesięcy** (`KEPT_BACKUP_KEEP_DAILY`, `_WEEKLY`, `_MONTHLY`). `KEPT_BACKUP_KEEP` z wersji alfa
  jest przez jedno wydanie odczytywane jako liczba migawek dziennych. Z migawek wykonanych przed
  aktualizacją zostają ostatnie 3.
- **Podejrzanie mała kopia zapasowa** (zrzut mniejszy niż połowa ostatniego udanego albo znacznie
  mniej przedmiotów, miejsc lub plików) i tak zostaje wykonana, ale tej nocy nic starego nie jest
  usuwane, a administratorzy dostają alert, więc zła noc nigdy nie wypchnie dobrych migawek.

## Pilnowanie kopii zapasowych

Administracja → Status pokazuje ostatnią kopię zapasową i jej wiek, liczbę migawek, rozmiar
repozytorium, ostatnie próbne przywracanie i dyski. Administratorzy dostają alert e-mailem
i powiadomieniem push, gdy:

| Alert | Kiedy |
|---|---|
| Kopia zapasowa nie powiodła się | wykonanie kończy się błędem |
| Nieaktualna kopia zapasowa | brak udanej kopii od 36 godzin przy ustawionym miejscu docelowym |
| Podejrzany rozmiar | kopia była znacznie mniejsza niż ostatnia udana |
| Mało miejsca na dysku | dysk danych lub katalog docelowy jest zapełniony w 85% |
| Wersjonowanie zasobnika wyłączone | pliki są w S3, a zasobnik nie przechowuje starych wersji |
| Czas na próbne przywracanie | brak [próbnego przywracania](/pl/admin/restore/#comiesięczne-próbne-przywracanie) od 30 dni |

`/metrics` (z `KEPT_METRICS_TOKEN`) dodaje czas ostatniej udanej kopii i zajętość dysków. Zobacz
[monitorowanie](/pl/admin/observability/).

## Gdy pliki są w S3

restic tworzy kopie plików na dysku, a nie obiektów w zasobniku. Przy `KEPT_STORAGE=s3` migawka
zawiera bazę danych, manifest i kopię do przeglądania, a **o bezpieczeństwo plików dba sam
zasobnik**: włącz **wersjonowanie zasobnika** (i, jeśli dostawca to oferuje, replikację do innego
regionu). Kept sprawdza wersjonowanie przy każdym uruchomieniu i zgłasza alert, dopóki jest
wyłączone. Cotygodniowe sprawdzenie i próbne przywracanie porównują skrót każdego pliku z manifestu
z zawartością zasobnika.

## Kopie zapasowe z wersji alfa

Kopie zapasowe wykonane przed restic, przez wersję alfa (`runs/` i `blobs/` obok nowego katalogu
`restic/`), nigdy nie są już zapisywane i przez jedno wydanie można je przywrócić poleceniem
`kept admin restore --legacy <id>`. Usuń je, gdy migawka restic przejdzie próbne przywracanie.
