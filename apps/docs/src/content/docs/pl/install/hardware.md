---
title: Czego potrzebuje
description: Na czym Kept testowano, ile pamięci zużył i co sprawia, że potrzebuje więcej.
sidebar:
  order: 6
---

**Przetestowano: 1 GB RAM, jeden lub dwa rdzenie CPU**, z zewnętrznym dostawcą AI albo bez AI.
Wszystko tam przeszło, łącznie z kopią zapasową w trakcie przesyłania zdjęć. 2 GB dają zapas.

## Co przetestowano

- **Wersja:** zmiany z Kept 1.14.3 (build sprzed wydania), `compose.yaml` w opublikowanej postaci
  (Kept, Postgres 18 z pgvector). 1.14.2 potrzebował na kopię zapasową 2 GB.
- **Maszyna:** emulowana w Dockerze na Macu z arm64. Docker, Kept i Postgres dzielą jeden budżet
  pamięci i CPU, jak na małej maszynie wirtualnej, ze 128 MB zarezerwowanymi dla systemu
  operacyjnego. Bez swapu.
- **Dane:** jedno gospodarstwo domowe plus jedna lokalizacja z 3000 przedmiotami w 206 miejscach i
  200 pojemnikami oraz 300 prawdziwych zdjęć.
- **Obciążenie:** 20 zdjęć po 12 megapikseli, dwa pliki PDF, 120 wczytań mapy i grafu tej
  lokalizacji, 120 odczytów list i wyszukiwań, `kept admin backup` w trakcie przesyłania zdjęć,
  zaplanowana kopia zapasowa, a potem 10 minut bezczynności.

| Maszyna | Zdjęcia, mapa, wyszukiwanie, PDF-y | Kopia zapasowa w trakcie przesyłania | Zaplanowana kopia zapasowa | Szczyt |
|---|---|---|---|---|
| 1 GB, 2 rdzenie (3 przebiegi) | zaliczone | zaliczone | zaliczone | 730–745 MB |
| 1 GB, 1 rdzeń | zaliczone | zaliczone | zaliczone | 740 MB |
| 768 MB, 1 rdzeń | zaliczone, dopóki kopii zapasowej nie zabrakło pamięci; 9 przesłań i oba PDF-y nie powiodły się podczas restartu Kept | brak pamięci | zaliczona osobno (jeden przebieg) | — |

Szczyty to pamięć, której nie da się oddać (bez pamięci podręcznej stron), dla całej maszyny,
łącznie z Dockerem. Gdy zabrakło pamięci, system zabił proces Kept, a Docker uruchomił go ponownie.

- **W spoczynku:** po starcie Kept ok. 160 MB, a Postgres ok. 30–70 MB. Gdy zdjęcia zostaną
  przeskalowane, Kept utrzymuje się na ok. 300 MB.
- **Prawdziwe dane:** na domowym serwerze amd64 Kept 206 MB, a Postgres 119 MB (jeden pomiar).
- **Szybkość** (mediany): strona listy 30–40 ms, wyszukiwanie 50–70 ms, przesłanie zdjęcia
  0,3–0,4 s, mapa lokalizacji z 3000 przedmiotów 0,4–0,5 s.
- **Jeszcze nieprzetestowane:** prawdziwa maszyna wirtualna, amd64 przy tych rozmiarach, 512 MB,
  lokalna AI. Testy wydajności trwają: [#379](https://github.com/keptinventory/kept/issues/379).

## Co z tego wynika

- **1 GB, 1 lub 2 rdzenie:** przetestowane, każdy przebieg zaliczony, z zapasem ok. 150 MB w
  szczycie.
- **2 GB:** zapas na inne usługi obok Kept.
- **768 MB:** Kept działał, tak samo **Uruchom teraz** (ścieżka zaplanowanej kopii zapasowej);
  `kept admin backup` w trakcie przesyłania zdjęć wyczerpał pamięć. Niezalecane.

## Raspberry Pi

Nie testowano na nim. Obraz arm64 to ten sam, na którym szły te testy, więc Pi z 1 GB lub więcej
może się zmieścić jak w wierszach z 1 GB; spodziewaj się, że będzie wolniej. Żadne wydanie nie jest
testowane na Pi.

## Co obciąża

- **Kopie zapasowe.** `kept admin backup` dokłada ok. 300–400 MB na czas działania, zaplanowana
  kopia ok. 150 MB; z tego sam restic to ok. 100 MB. Nie dotyczy
  [aplikacji Home Assistant](/pl/install/home-assistant/): tam działają kopie zapasowe Home Assistant.
- **Skalowanie zdjęć.** Każde zdjęcie jest skalowane zaraz po przesłaniu. Przy mniej niż 3 GB RAM
  albo limicie kontenera poniżej 3 GB Kept skaluje po jednym, w przeciwnym razie po dwa
  (`KEPT_IMAGE_CONCURRENCY` to zmienia). Pamięć rośnie o ok. 150 MB przy pierwszych zdjęciach i tak
  zostaje.
- **Mapa i graf bardzo dużej lokalizacji.** Serwer czyta całą lokalizację przy każdym wczytaniu:
  ok. 670 KB dla 3000 przedmiotów.
- **Nie na serwerze:** mapę, graf i Siatkę rysuje Twoja przeglądarka, więc w spoczynku nie zajmują
  pamięci serwera; mapa i graf są pobierane dopiero po otwarciu.
- **Lokalna AI z Ollamą.** Model na tej samej maszynie dzieli pamięć z Kept i potrzebuje jej dużo
  więcej niż Kept; zobacz [Ollama](/pl/admin/ollama/).
- **Dysk.** Baza danych jest mała; rosną pliki. Zostaw miejsce na kopie zapasowe na innym dysku.
  Administracja → Status ostrzega, a administratorzy dostają alert, gdy dysk zapełni się w ponad
  85%.

## Postgres

Kept potrzebuje PostgreSQL 18 z pgvector. Compose uruchamia obraz `pgvector/pgvector`, przypięty
przez digest; o bazie od dostawcy przeczytasz w [Zarządzany Postgres](/pl/install/managed-postgres/).
