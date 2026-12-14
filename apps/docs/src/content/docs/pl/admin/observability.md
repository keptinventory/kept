---
title: Monitorowanie
description: Kontrole stanu, strona statusu, alerty, metryki, logi oraz opcjonalne śledzenie i zgłaszanie błędów.
sidebar:
  order: 12
---

Kept nigdzie nie wysyła niczego o sobie, dopóki tego nie skonfigurujesz: **żadnej telemetrii**,
nawet dobrowolnego liczenia instalacji.

## Kontrole stanu

| Ścieżka | Odpowiada |
|---|---|
| `/healthz` | 200, dopóki proces obsługuje HTTP. Dla sondy liveness. |
| `/readyz` | 200, gdy oba połączenia aplikacji z bazą danych odpowiadają, w przeciwnym razie 503. Dla sondy readiness i własnego `HEALTHCHECK` obrazu. |
| `/version` | wersja, commit, z którego zbudowano obraz, repozytorium źródłowe i miejsce informacji o komponentach zewnętrznych (`/notices.txt`, w obrazie). |

Kontener, w którym działa tylko proces w tle (`KEPT_ROLE=worker`), nie obsługuje HTTP.
`HEALTHCHECK` obrazu kieruje się `KEPT_ROLE`: dla procesu w tle sprawdza, czy pętla zadań odpytała
bazę danych w ciągu ostatnich dwóch minut (po drodze dotyka pliku `/tmp/kept-worker-alive`), więc
wdrożenie rozdzielone na osobne kontenery nie wymaga nadpisywania kontroli stanu.

## Strona statusu i alerty

**Administracja → Status** pokazuje, co wymaga uwagi: zestaw odzyskiwania, pocztę, nieudane zadania
w tle, sprawdzanie przypomnień i kopie zapasowe: wiek kopii zapasowej, ostatnie próbne przywracanie,
wersjonowanie zasobnika, miejsce na dysku, wydanie i jego migracje, sprawdzanie aktualizacji, HTTPS
i konektory. Alerty administracyjne są wymienione w sekcji **Administracja → Alerty** i trafiają do
każdego administratora serwera kanałami, które wybrał ([powiadomienia](/pl/admin/notifications/));
każdy zostaje zamknięty, gdy zniknie jego przyczyna.

## Metryki

Ustaw `KEPT_METRICS_TOKEN`, a `/metrics` będzie udostępniać tekst w formacie Prometheusa żądaniom,
które wyślą ten token jako token bearer (`Authorization: Bearer <token>`); bez tej zmiennej ścieżka
nie istnieje. Compose przekazuje zmienną z `.env`.

| Metryka | Co |
|---|---|
| `kept_build_info{version, revision}` | zawsze 1; uruchomiona kompilacja |
| `kept_process_uptime_seconds` | sekundy od startu procesu |
| `kept_process_resident_memory_bytes` | pamięć procesu |
| `kept_db_pool_connections{pool, state}` | połączenia w każdej puli bazy danych: wszystkie, bezczynne, oczekujące |
| `kept_backup_last_success_timestamp_seconds` | kiedy zakończyła się ostatnia udana kopia zapasowa (0 przed pierwszą) |
| `kept_backup_last_run_status{status}` | 1 dla stanu ostatniego zakończonego wykonania, 0 dla pozostałych |
| `kept_disk_used_ratio{volume}` | zapełnienie dysku danych i katalogu docelowego kopii zapasowych |
| `kept_update_available` | 1, gdy sprawdzanie aktualizacji zobaczyło wydanie nowsze niż uruchomione |

Żadna etykieta nigdy nie zawiera ścieżki ani miejsca docelowego. Gdy baza danych nie odpowiada,
wiersze o kopiach zapasowych, dysku i aktualizacjach są pomijane; samo pobranie metryk nadal się udaje.

## Logi

Wiersze JSON na standardowym wyjściu (`KEPT_LOG_FORMAT=json`, domyślnie) albo `pretty`, żeby czytać
`docker compose logs` gołym okiem; `KEPT_LOG_LEVEL` ustawia poziom. Każde żądanie ma identyfikator,
odsyłany w nagłówku odpowiedzi `x-request-id`, więc zgłoszenie można dopasować do wiersza logu.
Tokeny w adresach URL są w logu maskowane, a sekrety i hasła nigdy nie są logowane.

## Śledzenie i zgłaszanie błędów

Oba są opcjonalne i domyślnie wyłączone.

- **Śledzenie:** gdy ustawisz `OTEL_EXPORTER_OTLP_ENDPOINT`, Kept wysyła do Twojego kolektora ślady
  OpenTelemetry swoich żądań HTTP i zapytań do bazy danych. Bez tej zmiennej kod śledzenia w ogóle
  się nie wczytuje, a niedziałający kolektor nigdy nie spowalnia żądania.
- **Zgłaszanie błędów:** gdy w `KEPT_ERROR_DSN` jest DSN zgodny z Sentry, nieobsłużone błędy są
  zgłaszane z identyfikatorem żądania i trasą, ale nigdy z treścią żądania, nagłówkiem, ciągiem
  zapytania, nazwą ani niczym zapisanym w lokalizacji.
