---
title: Instalacja w Kubernetes z Helmem
description: Chart Helm Kept dla k3s i innych klastrów Kubernetes.
sidebar:
  order: 4
---

:::caution[Jeszcze nie testowany na prawdziwym klastrze]
Chart (`charts/kept/` w repozytorium) renderuje się i przechodzi walidację (`helm lint`,
`helm template` i `kubeconform` działają przy każdym sprawdzeniu), a każde wydanie publikuje go
razem z obrazem, ale nikt go jeszcze nie zainstalował na prawdziwym klastrze. Pierwszą instalację
traktuj jak test. Jego README zawiera wartości, sekrety do utworzenia i polecenia; ta strona mówi,
co chart robi.
:::

Chart uruchamia ten sam obraz co Compose, z tymi samymi [zmiennymi środowiskowymi](/reference/configuration/).

- **Najpierw sekrety.** Chart nigdy nie zapisuje sekretu: przed instalacją tworzysz sekret z
  loginami do bazy (a przy dołączonym Postgresie także sekret jego superużytkownika), a opcjonalne
  (klucze, S3, dane dostępowe kopii zapasowej, SMTP, token metryk) wskazujesz w wartościach po
  nazwie.
- **Postgres:** dołączony StatefulSet na tym samym przypiętym obrazie pgvector co w Compose, na
  szybki start, albo własny PostgreSQL 18. Z sekretem superużytkownika bazy (lub administratora
  dostawcy) role i rozszerzenia Kept tworzy Job; bez niego uruchom samodzielnie
  [SQL dla zarządzanego Postgresa](/pl/install/managed-postgres/#sql).
- **Migracje** działają w Jobie typu hook z loginem właściciela, więc nowa wersja nigdy nie zaczyna
  obsługiwać ruchu przed zastosowaniem swoich migracji. Gdy skonfigurowano miejsce docelowe kopii zapasowych, ten
  Job najpierw robi [migawkę przed aktualizacją](/pl/admin/upgrades/). Z dołączonym Postgresem Job
  pierwszej instalacji uruchamia się po instalacji, więc nie dodawaj `--wait` do tego pierwszego
  `helm install`.
- **Pliki przechowywane lokalnie** leżą na wolumenie ReadWriteOnce, więc Deployment używa strategii
  `Recreate`: aktualizacja zatrzymuje stary pod, zanim wystartuje nowy. Aktualizacje kroczące
  (rolling updates) są możliwe tylko z przechowywaniem plików w S3 i kluczami w sekrecie.
- **Kopie zapasowe działają w workerze**, nigdy w CronJobie: to samo nocne zadanie co w Compose,
  konfigurowane w Administracja → Kopie zapasowe albo zablokowane przez wartości chartu.
- **Osobne Deploymenty web i worker** to opcja; worker ma jedną replikę.
- **Wolumeny zostają** po `helm uninstall`; żeby usunąć dane, usuń ręcznie ich claimy (PVC).
- `helm test` pyta działający Kept o `/readyz` i `/version`.

Wersja chartu to wersja Kept: wydanie 1.0.1 publikuje chart 1.0.1. Z każdym wydaniem chart trafia
jako podpisany artefakt OCI obok obrazu; zobacz [Weryfikacja wydania](/pl/admin/verify-release/).
