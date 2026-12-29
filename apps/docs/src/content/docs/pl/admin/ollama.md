---
title: Lokalna AI z Ollama
description: Uruchom model AI na własnej maszynie z profilem Ollama z compose.full.yaml i zobacz, ile to kosztuje pamięci.
sidebar:
  order: 10
---

Funkcje AI w Kept (wypełnianie danych przedmiotów ze zdjęć i paragonów, asystent, wyszukiwanie
semantyczne) działają z dowolnym dostawcą, którego właściciel lokalizacji podłączy w sekcji
**Ustawienia → AI**. Ollama uruchamia model na Twoim własnym sprzęcie, więc nic go nie opuszcza;
Kept rozmawia z nim jak z dostawcą typu **Zgodny z OpenAI**.

:::caution[Nie testowano]
Ollama nie była mierzona z Kept. Model dzieli pamięć maszyny z Kept, więc zaplanuj więcej niż
[1 GB, na którym testowany jest Kept](/pl/install/hardware/), i spodziewaj się, że mały model będzie
odczytywał paragony wolniej i mniej dokładnie niż model hostowany.
:::

## Konfiguracja

1. Ollama jest w `compose.full.yaml`, a nie w `compose.yaml`: pobierz go i ustaw
   `COMPOSE_FILE=compose.full.yaml` w `.env` ([Caddy i Ollama](/pl/install/compose/#caddy-i-ollama)).
   Uruchom Kept z profilem `ollama`, a potem pobierz do niego model własnym poleceniem Ollamy:

   ```sh
   docker compose --profile ollama up -d
   docker compose exec ollama ollama pull <model>
   ```

   Modele są przechowywane w wolumenie `ollama`. Nic nie jest publikowane na hoście: do Ollamy
   dociera tylko Kept, w sieci Compose. Obraz ma około 3,8 GB (amd64) lub 2,8 GB (arm64), zanim
   dojdzie jakikolwiek model.

2. **Zezwól na adresy prywatne.** `http://ollama:11434` jest we własnej sieci Compose, czyli pod
   adresem prywatnym, a Kept domyślnie takie odrzuca
   ([żądania wychodzące](/pl/admin/security-model/#żądania-wychodzące-ssrf)). Administrator serwera
   najpierw włącza **Administracja → Ustawienia → Zezwól na adresy prywatne**; bez tego dodanie
   dostawcy kończy się komunikatem „Ten adres jest w sieci prywatnej”. To samo dotyczy Ollamy
   (albo LM Studio) działającej w innym miejscu sieci domowej.

3. W sekcji **Ustawienia → AI** dodaj dostawcę typu **Zgodny z OpenAI** z bazowym adresem URL
   `http://ollama:11434/v1` i pobranym modelem. Ollama ignoruje klucz API, więc wystarczy dowolna
   wartość.
