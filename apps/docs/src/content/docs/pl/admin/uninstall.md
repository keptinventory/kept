---
title: Odinstalowanie
description: Usuń Kept i wszystko, co przechowywał – po zabraniu tego, co chcesz zachować.
sidebar:
  order: 9
---

**Najpierw zabierz swoje dane.** Gdy wolumeny znikną, nic ich nie przywróci poza kopią zapasową.

1. Każdy właściciel eksportuje swoje lokalizacje (**Ustawienia → Eksport**) albo zachowaj najnowszą
   kopię zapasową i [zestaw odzyskiwania](/pl/admin/recovery-kit/) w bezpiecznym miejscu: mając
   tylko restic, nadal możesz później
   [przeczytać swój inwentarz](/pl/admin/read-with-restic/).
2. Zatrzymaj i usuń kontenery **razem z ich wolumenami**, w folderze z `.env`:

   ```sh
   docker compose --profile https --profile ollama down --volumes
   ```

   To usuwa `kept-db` (bazę danych), `kept-data` (pliki), `kept-config` (wygenerowane klucze
   i hasła do bazy danych) i `kept-owner` (hasło danych logowania właściciela); przy
   `compose.full.yaml` także certyfikaty Caddy i modele Ollamy. Bez `--volumes` dane zostają
   na maszynie.
3. Usuń obraz: `docker image rm ghcr.io/keptinventory/kept:<version>` (tag uruchomionej wersji albo
   `kept:local` dla własnej kompilacji), oraz `.env` obok pliku Compose.
4. Poza maszyną usuń to, co zostało osobno skonfigurowane dla Kept:
   - **zasobnik na pliki**, przy `KEPT_STORAGE=s3` (i jego stare wersje, jeśli wersjonowanie było
     włączone);
   - **kopię zapasową**: katalog `restic` na dysku kopii zapasowych, prefiks `restic/` w zasobniku
     kopii zapasowych albo repozytorium na serwerze SFTP, a także ewentualne katalogi `runs/`
     i `blobs/` z wersji alfa obok nich;
   - bazę danych, jeśli była u dostawcy: role `kept_*` i samą bazę danych;
   - dodane przez siebie rekordy DNS, trasy serwera proxy i `serve` Tailscale.
