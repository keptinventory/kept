---
title: Przeczytaj inwentarz samym restic
description: Serwera już nie ma. Mając restic, hasło kopii zapasowej i dowolny komputer, otworzysz kopię do przeglądania wszystkiego, co miałeś – bez Kept i bez sieci.
sidebar:
  order: 3
---

Każda nocna migawka zawiera **kopię do przeglądania** każdej lokalizacji: plik `index.html`, który
otwierasz w przeglądarce, arkusz kalkulacyjny (CSV) z przedmiotami, miniatury oraz paragony
i dokumenty, do których prowadzą linki ze stron. Powstaje na dzień, w którym Kept nie może działać:
serwer spłonął, dysk padł albo Kept dawno zniknął. Potrzebujesz tylko:

- **restic**, programu do kopii zapasowych, na dowolnym komputerze (Windows, macOS lub Linux). Jego
  dokumentacja podaje pakiet albo plik do pobrania dla każdego z nich. Użyj wersji 0.19.1, tej,
  której używa Kept, albo nowszej.
- **Repozytorium i jego hasła** z [zestawu odzyskiwania](/pl/admin/recovery-kit/), a w przypadku
  zasobnika S3 lub serwera SFTP także danych dostępowych, które zestaw podaje razem z nimi.
- Samej kopii zapasowej: dysku, zasobnika albo serwera SFTP, na który trafiała.

## 1. Wskaż restic kopię zapasową

Sekcja kopii zapasowych w zestawie odzyskiwania podaje położenie repozytorium i hasło, a dla S3 dwa
klucze. W terminalu:

```sh
export RESTIC_REPOSITORY='<the repository line from the kit>'
export RESTIC_PASSWORD='<the backup password from the kit>'
# S3 only:
export AWS_ACCESS_KEY_ID='<from the kit>'
export AWS_SECRET_ACCESS_KEY='<from the kit>'
```

W Windows PowerShell: `$env:RESTIC_REPOSITORY = '…'` i tak dalej. Kopia zapasowa w katalogu,
skopiowana na laptopa, to po prostu jej ścieżka: folder `restic` w katalogu kopii zapasowej.

## 2. Wybierz migawkę

```sh
restic snapshots
```

wypisuje każdą migawkę z jej czasem i tagami. Weź najnowszą z tagiem `nightly` (albo `manual`);
migawka `pre_upgrade` zawiera tylko bazę danych, bez kopii do przeglądania. Zanotuj jej ID.

## 3. Przywróć kopię do przeglądania

```sh
restic restore <snapshot ID> --target ./kept-readable --include /backup/readable
```

To przywraca tylko kopię do przeglądania, bez zrzutu bazy danych i plików w pełnym rozmiarze,
do nowego folderu `kept-readable`.

## 4. Otwórz ją

Otwórz `kept-readable/backup/readable/index.html` w przeglądarce. Strona wymienia każdą lokalizację
z jej właścicielem i datą utworzenia kopii; własny `index.html` każdej lokalizacji wymienia jej
miejsca i przedmioty, z ich zdjęciami, danymi zakupu i dokumentami. `README.txt` obok mówi to samo.

Strony nie potrzebują sieci i niczego nie wczytują z zewnątrz. Plik CSV każdej lokalizacji otworzysz
w arkuszu kalkulacyjnym.

Kopia każdej lokalizacji to to, co w Kept widział jej **właściciel**: kwoty wyglądają tak, jak
widział je właściciel, a tajnych wartości (hasła Wi-Fi zapisanego przy routerze) nigdy w niej nie
ma. Lokalizacja, której kopia tej nocy się nie udała, jest oznaczona jako „nie uwzględniono tej
nocy”; weź migawkę sprzed niej.

## Przeglądanie bez przywracania

W Linuksie, a w macOS z macFUSE, `restic mount ./mnt` pokazuje każdą migawkę jako foldery, które
możesz otwierać na miejscu. Wymaga to FUSE, którego Windows nie ma; `restore` działa wszędzie.
