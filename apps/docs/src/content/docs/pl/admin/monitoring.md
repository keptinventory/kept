---
title: Prometheus i Grafana
description: "Pobieraj /metrics z Kept przez Prometheusa, rysuj wykresy w Grafanie i ustaw alerty dotyczące kopii zapasowych, dysku i restartów."
---

Instrukcja krok po kroku, jak obserwować Kept za pomocą Prometheusa i Grafany. Same metryki,
kontrole stanu, logi i śledzenie są opisane na stronie [Monitorowanie](/pl/admin/observability/).

## 1. Włącz `/metrics`

Wygeneruj token w powłoce:

```sh
openssl rand -hex 32
```

i wklej wartość do `.env` obok `compose.yaml`:

```sh
KEPT_METRICS_TOKEN=<the value>
```

`.env` jest odczytywany dosłownie, więc `$(openssl …)` zostałoby tam potraktowane jako zwykły tekst.
Potem zastosuj zmianę:

```sh
docker compose up -d
```

Compose przekazuje zmienną do Kept. Bez niej `/metrics` nie istnieje. Sprawdź, czy odpowiada:

```sh
curl -H "Authorization: Bearer <the value>" http://localhost:8080/metrics
```

W Kubernetesie umieść `KEPT_METRICS_TOKEN` w obiekcie Secret i podaj jego nazwę w
`metrics.tokenSecret` w chartcie ([Kubernetes](/pl/install/kubernetes/)).

## 2. Pobieraj metryki

Zapisz token w pliku, który Prometheus może odczytać, na przykład `/etc/prometheus/kept-token`,
i dodaj zadanie:

```yaml
scrape_configs:
  - job_name: kept
    metrics_path: /metrics
    authorization:
      type: Bearer
      credentials_file: /etc/prometheus/kept-token
    static_configs:
      - targets: ['kept:8080']
```

`kept:8080` to usługa Kept w sieci Compose; z innego miejsca użyj adresu i portu, pod którymi
Prometheus dociera do Kept. Przeładuj Prometheusa: na jego stronie celów `kept` powinien mieć stan up.

## 3. Na co patrzeć

| Metryka | Na co uważać |
|---|---|
| `kept_process_uptime_seconds` | Spada do małej liczby, gdy proces się restartuje |
| `kept_process_resident_memory_bytes` | Wzrost w stronę limitu pamięci kontenera |
| `kept_db_pool_connections{state="waiting"}` | Powyżej 0 przez ponad minutę: żądania czekają na bazę danych |
| `kept_backup_last_success_timestamp_seconds` | Starsza niż 36 godzin (0 oznacza, że nie ma jeszcze udanej kopii zapasowej) |
| `kept_backup_last_run_status{status="failed"}` | 1: ostatnia kopia zapasowa nie powiodła się |
| `kept_disk_used_ratio{volume="data"}` | Powyżej 0,85 |
| `kept_update_available` | 1: jest nowsze wydanie. Pozostaje 0, jeśli sprawdzanie aktualizacji nie jest włączone ([aktualizacje](/pl/admin/upgrades/)) |

Dane o kopiach zapasowych i dysku pochodzą z cogodzinnego sprawdzenia, więc mogą być do godziny
nieaktualne.

## 4. Grafana

Pulpit z jednym panelem na wiersz:

- **Stat**: `kept_build_info`, według etykiety `version`.
- **Time series**: `kept_process_uptime_seconds` i `kept_process_resident_memory_bytes`.
- **Time series**: `kept_db_pool_connections`, według `pool` i `state`.
- **Stat**: `time() - kept_backup_last_success_timestamp_seconds`, wiek kopii zapasowej w sekundach.
- **Stat**: `kept_backup_last_run_status`, według `status`.
- **Gauge**: `kept_disk_used_ratio{volume="data"}`, od 0 do 1.

## 5. Alerty

```yaml
groups:
  - name: kept
    rules:
      - alert: KeptDown
        expr: up{job="kept"} == 0
        for: 2m
        labels:
          severity: critical
        annotations:
          summary: Kept is down

      - alert: KeptBackupStale
        expr: >-
          kept_backup_last_success_timestamp_seconds > 0
          and time() - kept_backup_last_success_timestamp_seconds > 36 * 3600
        for: 5m
        labels:
          severity: warning
        annotations:
          summary: Kept's last good backup is more than 36 hours old

      - alert: KeptBackupFailed
        expr: kept_backup_last_run_status{status="failed"} == 1
        labels:
          severity: critical
        annotations:
          summary: Kept's last backup failed

      - alert: KeptDiskFilling
        expr: kept_disk_used_ratio{volume="data"} > 0.85
        for: 5m
        labels:
          severity: warning
        annotations:
          summary: Kept's data disk is over 85% full

      - alert: KeptUpdateAvailable
        expr: kept_update_available == 1
        for: 1h
        labels:
          severity: info
        annotations:
          summary: A new Kept release is available
```

36 godzin i 85% odpowiadają własnym alertom administracyjnym Kept
([pilnowanie kopii zapasowych](/pl/admin/backups/#pilnowanie-kopii-zapasowych)). Warunek `> 0`
wycisza regułę nieaktualnej kopii zapasowej w Kept, który nie wykonał jeszcze pierwszej kopii:
do tego czasu metryka wynosi 0.

## Powiązane

- [Monitorowanie](/pl/admin/observability/): kontrole stanu, metryki, logi, śledzenie i zgłaszanie błędów.
- [Kopie zapasowe](/pl/admin/backups/), żeby włączyć kopie zapasowe.
- [Rozwiązywanie problemów](/pl/admin/troubleshooting/), gdy alert się uruchomi.
