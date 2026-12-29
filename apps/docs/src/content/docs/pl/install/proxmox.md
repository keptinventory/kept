---
title: Instalacja na Proxmox VE
description: Jedno polecenie w powłoce hosta Proxmox VE tworzy nieuprzywilejowany kontener Debian 13 z Kept w środku, bez Dockera.
sidebar:
  order: 2
  label: Proxmox VE
---

:::caution[Jeszcze nie testowane na prawdziwym hoście Proxmox VE]
Skrypty są sprawdzane przy każdej zmianie: shellcheck, potem instalacja, aktualizacja i wycofanie na
czystym Debianie 13 z systemd, a skrypt hosta na atrapach narzędzi Proxmoxa. Na prawdziwym hoście
Proxmox VE jeszcze nie działały. Napisane dla Proxmox VE 8 i 9 na amd64; hosty arm64 nie były
testowane. Traktuj pierwszą instalację jak test.
:::

Kept działa we własnym nieuprzywilejowanym kontenerze Debian 13, bez Dockera, tak jak zaleca Proxmox:
PostgreSQL, Node i Kept pod kontrolą systemd. Obejmują go kopie zapasowe Proxmoxa, a na hoście nie
zmienia się nic więcej.

## Instalacja

W powłoce hosta Proxmox VE, jako root:

```sh
bash -c "$(curl -fsSL https://raw.githubusercontent.com/keptinventory/kept/v1.14.17/deploy/proxmox/kept.sh)"
```

- **Default:** pyta tylko o potwierdzenie, z ustawieniami podanymi niżej.
- **Advanced:** pyta o każde ustawienie: ID, nazwę, CPU, pamięć, dysk, magazyn, mostek, stały adres z
  bramą, VLAN, DNS, klucz SSH, hasło roota, strefę czasową.
- **Potwierdzenie** pokazuje każde ustawienie i dokładne polecenie `pct create`, zanim cokolwiek
  powstanie.

Najpierw sprawdza host (root, Proxmox VE 8 lub 9, mostek, magazyn z wolnym miejscem, DNS), pobiera
szablon Debiana 13, jeśli go nie ma, tworzy kontener, instaluje w nim Kept i wypisuje adres. Jeśli coś
się nie uda, mówi co i usuwa niedokończony kontener.

### Najpierw przeczytaj

Pobierz skrypt i `SHA256SUMS` wydania, sprawdź, przeczytaj, a potem uruchom:

```sh
curl -fsSLO https://raw.githubusercontent.com/keptinventory/kept/v1.14.17/deploy/proxmox/kept.sh
curl -fsSLO https://github.com/keptinventory/kept/releases/download/v1.14.17/SHA256SUMS
sha256sum -c --ignore-missing SHA256SUMS && bash kept.sh
```

`SHA256SUMS` zawiera SHA-256 plików `kept.sh`, `kept-install.sh` (tego, co działa w kontenerze) i
archiwów wydania. Jest podpisany kluczem wydań: `kept.sh` i `kept-install.sh` sprawdzają ten podpis
przez openssl, zanim użyją czegokolwiek z wydania. Aby sprawdzić go samodzielnie, pobierz
`SHA256SUMS.sigstore.json` z tego samego wydania i zobacz
[weryfikację wydania](/pl/admin/verify-release/):

```sh
cosign verify-blob --key cosign.pub --bundle SHA256SUMS.sigstore.json SHA256SUMS
```

## Co tworzy

- **Kontener:** nieuprzywilejowany Debian 13, `nesting=1` (wymaga tego systemd w Debianie 13),
  uruchamiany razem z hostem, z tagiem `kept`.
- **W środku:** PostgreSQL 18 z pgvector (z własnego repozytorium PostgreSQL), Node 24 (z
  nodejs.org), restic i archiwum wydania Kept, każde w przypiętej i sprawdzonej wersji.
- **Usługi:** `kept-bootstrap` (baza danych i jej loginy, przy każdym starcie) oraz `kept`
  (migracje, a potem Kept na porcie 8080 jako użytkownik `kept`).
- **Pliki:** Kept w `/opt/kept`, ustawienia w `/etc/kept/kept.env`, klucze w `/etc/kept/config`,
  zdjęcia i dokumenty w `/var/lib/kept`, a adres i kod konfiguracji w `/root/kept.creds`.

Bez telemetrii, bez zadań czasowych, bez automatycznych aktualizacji, bez zmian na hoście poza
kontenerem.

## Wartości domyślne

| Ustawienie | Domyślnie | Ustaw z góry przez |
|---|---|---|
| CPU | 2 rdzenie | `var_cpu` |
| Pamięć | 2048 MB, swap 512 MB | `var_ram`, `var_swap` |
| Dysk | 8 GB | `var_disk` |
| Magazyn | pierwszy, który przyjmuje kontenery | `var_storage` |
| Sieć | DHCP na `vmbr0` | `var_bridge`, `var_ip`, `var_gateway`, `var_vlan`, `var_dns` |
| ID, nazwa | następne wolne ID, `kept` | `var_ctid`, `var_hostname` |
| Strefa czasowa | taka jak na hoście | `var_timezone` |
| Klucz SSH | brak | `var_ssh_key` (plik klucza publicznego na hoście) |

Kept przetestowano na 1 GB ([czego potrzebuje](/pl/install/hardware/)); 2 GB zostawiają miejsce na
importy i kopie zapasowe. Najwięcej dysku zajmują zdjęcia.

Każdą wartość można ustawić z góry, a `var_unattended=yes` uruchamia skrypt bez pytań:

```sh
var_unattended=yes var_ram=4096 var_ip=192.0.2.50/24 var_gateway=192.0.2.1 \
  bash -c "$(curl -fsSL https://raw.githubusercontent.com/keptinventory/kept/v1.14.17/deploy/proxmox/kept.sh)"
```

## Pierwsze uruchomienie

1. Otwórz wypisany adres, `http://<address>:8080`. Kept pokazuje **Wpisz kod konfiguracji**.
2. Kod jest w kontenerze: `pct exec <CTID> -- cat /root/kept.creds`. Wpisz go, a potem
   **Utwórz pierwsze konto**: zostanie ono administratorem serwera.
3. Przechowuj klucze poza tym serwerem: `pct exec <CTID> -- kept admin recovery-kit` wypisuje zestaw
   odzyskiwania.

Drukowane etykiety zawierają ten adres. Zanim jakąś wydrukujesz, daj kontenerowi stały adres
(rezerwacja DHCP w routerze albo `var_ip`). Aby zmienić go później, ustaw `KEPT_PUBLIC_URL` w
`/etc/kept/kept.env`, a potem `systemctl restart kept`. HTTPS:
[za reverse proxy](/pl/install/reverse-proxy/).

## Aktualizacja

W konsoli kontenera (`pct enter <CTID>` albo **Console** kontenera w interfejsie WWW):

```sh
update
```

`update` podaje działającą i najnowszą wersję i najpierw pyta. Zanim odpowiesz, wypisuje polecenie
kopii zapasowej do uruchomienia na hoście. Potem pobiera nowe wydanie i sprawdza je z podpisanym
`SHA256SUMS`, zatrzymuje Kept, przełącza na nowe wydanie obok starego i uruchamia je (najpierw
migracje). Jeśli Kept nie odpowie na `/readyz` z nową wersją, przełącza z powrotem i uruchamia
poprzednie wydanie. `update 1.15.0` instaluje podaną wersję. Starsze wersje wymagają
`KEPT_ALLOW_DOWNGRADE=1`, przy przywracaniu
([powrót do poprzedniej wersji](/pl/admin/upgrades/#powrót-do-poprzedniej-wersji)). Nic nie
aktualizuje się samo.

Aktualizacje samego Debiana to `apt update && apt upgrade` w kontenerze, jak w każdym Debianie.

## Kopie zapasowe

Wszystko jest na dysku kontenera, więc kopia zapasowa Proxmoxa obejmuje cały Kept: dodaj kontener do
zadania kopii zapasowych (**Datacenter → Backup**) w trybie snapshot albo jednorazowo:

```sh
vzdump <CTID> --mode snapshot
```

Tryb snapshot wymaga magazynu z migawkami (LVM-thin, ZFS, Ceph); na innym użyj `--mode stop`.
Przywracaj przez **Restore** w interfejsie WWW albo `pct restore`.

Aby mieć drugą kopię poza tą maszyną, skonfiguruj nocne kopie zapasowe Kept w
**Administracja → Kopie zapasowe**, przez HTTPS ([kopie zapasowe](/pl/admin/backups/)). S3 i SFTP
działają bez zmian. Dla katalogu użyj `/var/lib/kept-backups`: tworzy go instalacja, a Kept może w nim
zapisywać. Leży na dysku samego kontenera, więc zamontuj tam inny dysk albo udział, w którym może
zapisywać użytkownik `kept`.

## Usunięcie

To usuwa kontener i wszystko, co w nim jest, razem z danymi Kept. Jeśli możesz ich jeszcze
potrzebować, najpierw zrób kopię zapasową:

```sh
pct stop <CTID> && pct destroy <CTID> --purge
```

## Coś nie działa?

- **Instalacja się zatrzymała:** skrypt wypisał krok i usunął kontener. Uruchom go ponownie z
  `var_keep_failed=yes`, aby zachować kontener, a potem `pct enter <CTID>` i `journalctl -u kept`.
- **Kept się nie uruchamia:** `journalctl -u kept-bootstrap -u kept` w kontenerze wskazuje problem, np.
  `kept: invalid environment:` przy ustawieniu w `/etc/kept/kept.env`.
- **Konsola jest czarna:** Debian 13 wymaga `nesting=1`, co ustawia skrypt; tak zachowuje się
  kontener utworzony ręcznie bez tej opcji.
