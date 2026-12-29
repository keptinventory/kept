---
title: Instalacja na Unraid
description: Zainstaluj Kept na Unraid jako jeden kontener, Kept z własną bazą danych, wszystko w folderze appdata.
sidebar:
  order: 2
  label: Unraid
---

Kept działa na Unraid jako jeden kontener: Kept i jego własna baza danych PostgreSQL, wszystko w
`/mnt/user/appdata/kept`. Bez Compose i bez wymyślania haseł.

## Czego potrzebujesz

| | |
|---|---|
| Unraid | Z włączonym Dockerem |
| Pamięć | Około 500 MB wolne dla Kept i jego bazy danych, 1 GB na importy i kopie zapasowe |
| Adres | Ten, pod którym będziesz otwierać Kept, np. `http://tower.local:8080`. Używaj nazwy, a nie adresu IP: trafia on na drukowane etykiety |

## Instalacja

1. Kept nie ma jeszcze w Community Applications (karta **Apps**), więc dodaj jego szablon
   samodzielnie. W terminalu Unraid:

   ```sh
   curl -fsSL --create-dirs -o /boot/config/plugins/dockerMan/templates-user/my-Kept.xml https://raw.githubusercontent.com/keptinventory/kept/main/unraid/kept.xml
   ```

2. Karta **Docker**, **Add Container**, potem **Kept** w polu **Template**.
3. **Kept's address**: adres, pod którym będziesz otwierać Kept, bez ścieżki. Reszta może zostać bez
   zmian. **Show more settings** zawiera ustawienia opcjonalne: pocztę, logowanie przez OIDC i Google,
   reverse proxy, rejestrację.
4. **Apply.** Unraid pobiera obraz i uruchamia kontener.
5. Karta **Docker**, ikona Kept, **Logs**: kod konfiguracji.

   ```text
   app: Kept is at http://tower.local:8080
   KEPT SETUP CODE: XXX-XXX
   ```

6. Ikona Kept, **WebUI**. Kept pokazuje **Wpisz kod konfiguracji**: wpisz kod, a potem
   **Utwórz pierwsze konto**. Zostanie ono administratorem serwera.
7. **Zabezpiecz klucze.** Ikona Kept, **Console**, potem:

   ```sh
   kept admin recovery-kit
   ```

   Skopiuj tekst zaczynający się od `KEPT RECOVERY KIT` w miejsce poza tym serwerem, np. do menedżera
   haseł. Bez kluczy kopia zapasowa nie przywróci tajnych wartości.

Pierwszy start tworzy bazę danych i trwa około minuty. Docker pokazuje kontener jako healthy, gdy Kept
zacznie odpowiadać.

## Co jest w folderze appdata

| Folder | Co |
|---|---|
| `postgres/` | Działająca baza danych. Właścicielem jest użytkownik `postgres` w kontenerze |
| `kept/` | Zdjęcia i pliki. Właścicielem jest uid 10001, użytkownik, jako który działa Kept |
| `config/` | Klucze Kept (`secrets.json`) i hasła do bazy danych. Właścicielem jest uid 10001 |
| `owner/` | Hasło właściciela bazy danych. Tylko dla roota: sam proces Kept nigdy go nie czyta |
| `backup/kept.pgdump` | Zrzut bazy danych, zapisywany przy każdym zatrzymaniu kontenera |

Kontener startuje jako root, oddaje te foldery ich właścicielom, a potem uruchamia Postgresa i Kept
jako ich własnych użytkowników. Sam folder należy do roota: nikt inny nie zobaczy jego zawartości.

## Kopie zapasowe

- **Kopiuj folder appdata** przy zatrzymanym kontenerze, np. wtyczką Appdata Backup w Unraid.
  Zatrzymanie najpierw zapisuje `backup/kept.pgdump`, więc kopia zawiera spójny stan bazy danych,
  nawet jeśli pliki działającej bazy takie nie są.
- **Przywracanie:** odłóż folder na miejsce i uruchom Kept. Gdy nie ma folderu `postgres/`, a w
  `backup/` jest zrzut, Kept przy starcie przywraca z niego bazę danych; w logu widać
  `database restored from the backup`.
- **Własne nocne kopie zapasowe Kept** (Administracja → Kopie zapasowe) nie są skonfigurowane w tym
  kontenerze: potrzebują loginu właściciela bazy danych, którego działający Kept nie ma. Kopiuj folder
  appdata.

## Aktualizacje

Szablon trzyma się głównej wersji Kept (`kept-unraid:1`). Gdy wyjdzie nowe wydanie, karta **Docker**
pokazuje aktualizację Kept: **apply update**. Kontener się zatrzymuje (i zapisuje zrzut), startuje nowy
obraz, a Kept przy starcie aktualizuje swoją bazę danych.

## Adres Kept

Zmień go w szablonie (ikona Kept, **Edit**) i kliknij **Apply**. Aby udostępnić Kept przez https,
postaw reverse proxy przed portem 8080, ustaw **Kept's address** na jego adres https, a
**Trusted reverse proxies** na adres proxy widziany przez Kept
([za reverse proxy](/pl/install/reverse-proxy/)). Aparat, instalacja aplikacji na telefonie,
powiadomienia push i klucze dostępu wymagają https
([Kept w sieci domowej](/pl/install/home-network/)).

## Usunięcie

1. Karta **Docker**, ikona Kept, **Remove**. Folder appdata zostaje.
2. Aby usunąć też dane, skasuj `/mnt/user/appdata/kept` z terminala albo w menedżerze plików. Tego nie
   da się cofnąć: jeśli możesz ich jeszcze potrzebować, najpierw zachowaj kopię.
