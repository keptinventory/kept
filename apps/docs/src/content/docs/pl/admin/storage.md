---
title: Zmiana miejsca przechowywania plików
description: Przenieś pliki Kept między dyskiem serwera a zasobnikiem S3, kopiując je ze sprawdzeniem.
sidebar:
  order: 6
---

Kept przechowuje pliki (zdjęcia, paragony, dokumenty) na wolumenie danych (`KEPT_STORAGE=local`,
domyślnie) albo w zasobniku zgodnym z S3 (`KEPT_STORAGE=s3` ze zmiennymi `KEPT_S3_*`). Sama zmiana
`KEPT_STORAGE` niczego nie przenosi: zapisane już pliki zostają tam, gdzie były, a Kept nie może ich
znaleźć. Przeniesienie to kopiowanie.

## Przenoszenie

Zapisane pliki nigdy się nie zmieniają, więc kopiowanie jest bezpieczne, gdy Kept działa, i można je
powtarzać: plik, który jest już w miejscu docelowym z właściwym skrótem, zostaje pominięty.

1. Dodaj ustawienia miejsca docelowego obok obecnych (dla S3: `KEPT_S3_BUCKET`,
   `KEPT_S3_ACCESS_KEY_ID`, `KEPT_S3_SECRET_ACCESS_KEY` oraz w razie potrzeby `KEPT_S3_ENDPOINT`,
   `KEPT_S3_REGION`, `KEPT_S3_FORCE_PATH_STYLE`), nie zmieniając `KEPT_STORAGE`.
2. **Skopiuj, gdy Kept działa:** `kept admin storage copy --to s3` (albo `--to local`). Każdy plik,
   do którego odwołuje się baza danych, razem z jego pomniejszonymi wersjami, zostaje skopiowany,
   a jego SHA-256 sprawdzony. `--dry-run` tylko liczy.
3. **Zatrzymaj Kept** i skopiuj ponownie: kopiowane jest tylko to, co przybyło w międzyczasie.
4. Ustaw `KEPT_STORAGE` na nowy magazyn i uruchom Kept.
5. **Sprawdź:** `kept admin storage verify --store s3` sprawdza każdy plik, do którego odwołuje się
   baza danych.

Stare pliki zostają tam, gdzie były; usuń je ręcznie, gdy wszystko będzie w porządku.

## Zanim wybierzesz S3

- Włącz **wersjonowanie zasobnika**: przy przechowywaniu w S3 kopie zapasowe nie zawierają plików,
  a to wersjonowanie przywraca usunięty lub nadpisany plik
  ([kopie zapasowe](/pl/admin/backups/#gdy-pliki-są-w-s3)).
- Telefony pobierają pliki bezpośrednio z zasobnika, przez krótkotrwałe podpisane linki. Jeśli
  serwer łączy się z zasobnikiem pod adresem, do którego telefony nie mają dostępu (na przykład
  wewnątrz Compose), ustaw `KEPT_S3_PUBLIC_ENDPOINT` na taki, do którego mają.
- Udostępniaj zasobnik pod jego własną nazwą hosta, nigdy pod nazwą hosta Kept.
