---
title: Rozwiązywanie problemów
description: Prawdziwe awarie serwera Kept, co powoduje każdą z nich i jak ją naprawić.
---

Każdy wpis to objaw, jego przyczyna i naprawa. Polecenia zakładają Docker Compose; w Helm te same
kontrole dotyczą podów.

## Najpierw sprawdź

- **Administracja → Status** sama nazywa większość problemów: pocztę, nieudane zadania w tle,
  sprawdzanie przypomnień, kopie zapasowe i próbę przywracania, dyski, wydanie i jego migracje, HTTPS.
- **Logi:** `docker compose logs kept` i `docker compose logs migrate`. `KEPT_LOG_FORMAT=pretty`
  sprawia, że da się je czytać gołym okiem; `KEPT_LOG_LEVEL` (domyślnie `info`) ustawia poziom.
- **Identyfikator żądania:** każda odpowiedź ma `x-request-id`; wyszukaj go w logu, żeby znaleźć
  linię, która pasuje do zgłoszenia.
- **Sondy:** `/healthz` (proces obsługuje HTTP), `/readyz` (oba połączenia z bazą danych
  odpowiadają), `/version` (wersja, commit, źródło). Zobacz [monitorowanie](/pl/admin/observability/).
- **Kontrole, które możesz uruchomić:** `kept admin backup verify`, `kept admin storage verify --store local`
  (albo `s3`) i `kept admin config` ([CLI](/pl/admin/cli/)).

## `docker compose up` zatrzymuje się na usłudze `bootstrap`

**Przyczyna:** jednorazowa usługa `bootstrap` (`kept bootstrap`) nie mogła utworzyć loginów bazy
danych. Jej log mówi dlaczego: `docker compose logs bootstrap`. Częste przypadki: obraz jest starszy
niż 1.13.0 i nie ma polecenia `bootstrap` (ustaw `KEPT_IMAGE` na 1.13.0 lub nowszy); albo połączenie
loopback bazy danych skonfigurowano tak, że wymaga hasła, a `KEPT_DB_SUPERUSER_PASSWORD` w `.env`
go nie zawiera.

**Naprawa:** popraw to, co wskazuje linia, i uruchom ponownie `docker compose up -d`; bootstrap można
bezpiecznie uruchamiać dowolnie wiele razy.

## Kept kończy działanie przy starcie z `kept: invalid environment: …` lub inną linią `kept:`

**Przyczyna:** środowisko jest sprawdzane, zanim cokolwiek wystartuje, a pierwszy problem zatrzymuje
proces jedną linią, która go nazywa. Częste przypadki:

| Linia mówi | Naprawa |
|---|---|
| `kept: invalid environment: KEPT_PUBLIC_URL` | Ustaw adres: `docker compose run --rm init` ([instalacja](/pl/install/compose/#1-zapisz-env)) |
| `KEPT_DATABASE_URL has no password, and KEPT_DB_APP_PASSWORD_FILE: … does not exist` | Bootstrap się nie uruchomił: startuj przez `docker compose up -d`, które uruchamia go najpierw, a nie samo `docker compose up kept` |
| `KEPT_SECRET_KEY and KEPT_AUTH_SECRET are set together or not at all` | Ustaw oba albo usuń oba, żeby użyć wygenerowanej pary z wolumenu konfiguracji |
| `<path>/secrets.json exists but …; fix or restore it` | Plik z wygenerowanymi kluczami jest uszkodzony: wstaw z powrotem klucze z [zestawu odzyskiwania](/pl/admin/recovery-kit/) |
| `KEPT_BACKUP_DIR is inside KEPT_DATA_DIR …` | Skieruj kopie zapasowe na inny dysk |
| `a backup target is set, and the nightly backup dumps the database as kept_owner …` | Daj procesowi w tle `KEPT_OWNER_DATABASE_URL` ([login właściciela](/pl/admin/backups/#dane-logowania-właściciela)) |
| `set one backup target, not …` | Zostaw jedno z `KEPT_BACKUP_DIR`, `KEPT_BACKUP_S3_BUCKET`, `KEPT_BACKUP_SFTP` |
| `KEPT_STORAGE=s3 needs …` | Dodaj ustawienia S3, które wymienia ([przechowywanie plików](/pl/admin/storage/)) |
| `KEPT_OIDC_ISSUER is set without KEPT_OIDC_CLIENT_ID` | Dodaj identyfikator klienta albo usuń wystawcę |

Każda zmienna jest w [opisie konfiguracji](/reference/configuration/).

## Hasło bazy danych zmienione w `.env` i teraz nic się nie łączy

**Przyczyna:** z `compose.yaml` z Kept 1.13.0 to naprawia się samo: bootstrap ustawia hasło każdego
loginu na to z `.env` (albo z jego pliku) przy każdym `docker compose up -d`. Dzieje się tak ze
starszym `compose.yaml`, który ustawiał hasła raz, gdy wolumen `kept-db` był tworzony po raz pierwszy.

**Naprawa:** użyj aktualnego `compose.yaml` i uruchom `docker compose up -d`. Ze starym zmień hasło
roli w Postgresie, żeby się zgadzało, a potem uruchom ponownie:

```sh
docker compose exec db psql -U postgres -c "ALTER ROLE kept_app PASSWORD '<the new password>'"
```

(Rola to `kept_owner`, `kept_app`, `kept_auth` lub `kept_system`, zgodnie ze zmienną).

## `/readyz` odpowiada 503

**Przyczyna:** jedno z dwóch połączeń z bazą danych serwera WWW (`app` i `system`, w treści
odpowiedzi oznaczone jako `false`) nie może wykonać zapytania. W logu jest `readiness check failed`.
Przy starcie Kept czeka około dwóch minut na bazę danych, która jeszcze się uruchamia, zanim się
podda.

**Naprawa:** sprawdź, czy `docker compose ps db` jest zdrowy i czy login oznaczony jako `false` ma
właściwe hasło (powyżej). W zarządzanym Postgresie sprawdź, czy istnieją cztery loginy
([zarządzany Postgres](/pl/install/managed-postgres/#cztery-loginy)).

## „Ten serwer Kept jest skonfigurowany pod adresem …” lub „The request did not come from this site.”

- **Aplikacja:** „Ten serwer Kept jest skonfigurowany pod adresem *adres*. Otwórz go tam.”, na
  stronie logowania albo jako pasek nad aplikacją, gdy zapis zostanie odrzucony.
- **API:** 403, „The request did not come from this site.”

**Przyczyna:** zapis, który niesie ciasteczko Kept, musi pochodzić z dokładnie tego samego źródła co
`KEPT_PUBLIC_URL` albo jeden z `KEPT_EXTRA_ADDRESSES`: schemat, host i port. Kept porównuje je
z nagłówkiem `Origin` przeglądarki, czyli adresem z paska adresu; reverse proxy pomiędzy niczego nie
zmienia. Otwarcie Kept pod innym adresem (IP zamiast nazwy, `http` zamiast `https`, inny port,
wewnętrzny adres proxy) sprawia, że każdy zapis kończy się 403. Linki, kody QR i e-maile
z zaproszeniami są budowane z tej samej wartości, a klucze dostępu są rejestrowane dla jej nazwy
hosta.

**Naprawa:** ustaw `KEPT_PUBLIC_URL` dokładnie na to, co pokazuje pasek adresu przeglądarki, uruchom
ponownie i zawsze otwieraj Kept pod tym adresem. Jeśli naprawdę korzystasz z Kept pod dwoma adresami,
na przykład nazwą w sieci LAN i nazwą Tailscale, wpisz pozostałe do `KEPT_EXTRA_ADDRESSES`
([Więcej niż jeden adres](/pl/install/home-network/#więcej-niż-jeden-adres)).

## Kept nie startuje po aktualizacji, a `migrate` zakończył się błędem

**Przyczyna:** usługa `kept` startuje dopiero, gdy `migrate` się powiedzie. Przed migracją bazy
danych, która ma dane, `kept migrate` robi migawkę przed aktualizacją, jeśli ustawiono miejsce
docelowe kopii zapasowych; **jeśli migawka się nie uda, nic nie zostanie zmigrowane** i polecenie
kończy się z podaniem przyczyny ([aktualizacje](/pl/admin/upgrades/#migawka-przed-każdą-aktualizacją)).

**Naprawa:** przeczytaj `docker compose logs migrate`, napraw kopię zapasową (miejsce docelowe,
hasło, montowanie w `migrate`) i ponownie uruchom `docker compose up -d`. Aby celowo zaktualizować bez
migawki, ustaw `KEPT_UPGRADE_SNAPSHOT=off` na to jedno uruchomienie.

## Kept odmawia startu z `downgrade_refused`

**Przyczyna:** obraz jest starszy od bazy danych o więcej niż jedno wydanie (albo baza danych ma
migracje, których nie zrobiło żadne zapisane wydanie). Jedna wersja wstecz jest dozwolona; więcej nie.

**Naprawa:** uruchom ponownie nowsze wydanie albo [przywróć](/pl/admin/restore/) migawkę sprzed
aktualizacji zrobioną przez starsze. `KEPT_ALLOW_DOWNGRADE=1` wymusza start i trafia do dziennika
audytu; używaj go tylko wtedy, gdy każą tak informacje o wydaniu
([powrót do poprzedniej wersji](/pl/admin/upgrades/#powrót-do-poprzedniej-wersji)).

## Kod konfiguracji zginął albo konfiguracja jest zablokowana

**Przyczyna:** kod jest wypisywany raz, przez proces, który go utworzył. Błędne kody blokują adres,
z którego przyszły, a wiele błędnych kodów blokuje cały serwer.

**Naprawa:** `docker compose run --rm migrate admin setup-code` wydaje nowy kod i znosi blokadę całego
serwera; blokada pojedynczego adresu kończy się sama. Jeśli wszyscy są zablokowani naraz, przeczytaj
następny wpis.

## Wszyscy trafiają na te same limity logowania

**Przyczyna:** za reverse proxy Kept widzi adres proxy dla każdego odwiedzającego, chyba że proxy
jest w `KEPT_TRUSTED_PROXIES`, więc wszyscy dzielą jeden zestaw limitów.

**Naprawa:** wpisz do `KEPT_TRUSTED_PROXIES` adres proxy taki, jaki widzi go Kept
([reverse proxy](/pl/install/reverse-proxy/#ufaj-proxy-i-tylko-proxy)).

## Przesyłanie plików nie działa albo duże zdjęcia nigdy nie docierają

**Przyczyna:** Kept odrzuca plik większy niż `KEPT_MAX_FILE_MB` (domyślnie 25 MB) z kodem 413. Proxy
przed nim często ma własny, mniejszy limit treści żądania i zawodzi pierwsze.

**Naprawa:** podnieś limit proxy do co najmniej `KEPT_MAX_FILE_MB`
([przepuść przesyłane pliki](/pl/install/reverse-proxy/#przepuść-przesyłane-pliki)).

## Aparat, instalacja, push albo położenie nie działają na telefonach

**Przyczyna:** telefony pozwalają na nie tylko na bezpiecznym źródle; adres w sieci LAN przez zwykłe
HTTP nim nie jest. Przez HTTP Kept odmawia też pokazywania tajnych wartości, eksportów, tokenów
dostępu, połączeń OAuth, pobierania zestawu odzyskiwania i ustawień kopii zapasowych.

**Naprawa:** [uruchom Kept przez HTTPS](/pl/install/https/) i ustaw `KEPT_PUBLIC_URL` na adres
`https://`.

## Zapisanie dostawcy AI lub webhooka się nie udaje: „Ten adres jest w sieci prywatnej.”

**Przyczyna:** żądania wychodzące do adresów prywatnych, loopback i zarezerwowanych są odrzucane
(`private_address`). Dostawca w Twojej sieci, w tym `http://ollama:11434/v1` z Compose, rozwiązuje
się na taki adres.

**Naprawa:** administrator serwera włącza **Administracja → Ustawienia → Zezwól na adresy prywatne**.
Zobacz [model bezpieczeństwa](/pl/admin/security-model/#żądania-wychodzące-ssrf).

## Nie przychodzi żadna poczta

**Przyczyna:** bez `KEPT_SMTP_URL` i `KEPT_SMTP_FROM` poczta jest tylko zapisywana w logu jako do
wysłania, a Administracja → Status mówi, że poczta nie jest skonfigurowana.

**Naprawa:** ustaw obie i uruchom ponownie ([instalacja](/pl/install/compose/#5-co-dalej)).

## Kopie zapasowe się nie wykonują albo pojawia się alert „Brak kopii zapasowej od ponad 36 godzin”

**Przyczyna:** zwykle jedno z: brak miejsca docelowego albo hasła (nie ma niezaszyfrowanej kopii
zapasowej), proces w tle bez `KEPT_OWNER_DATABASE_URL` (Administracja → Kopie zapasowe mówi
„Kopie zapasowe nie mogą jeszcze działać”; starszy `compose.yaml`), katalog docelowy niezamontowany
w kontenerze albo taki, którego właścicielem nie jest użytkownik Kept (uid 10001).

**Naprawa:** postępuj według strony [kopie zapasowe](/pl/admin/backups/#włączanie), a potem
uruchom jedną ręcznie i przeczytaj, co mówi:

```sh
docker compose run --rm --no-deps --entrypoint kept kept admin backup
```

Przy ostrzeżeniu kończy się kodem 1 i podaje jego nazwę:

| Ostrzeżenie | Co znaczy i co zrobić |
|---|---|
| `backup_suspicious_size` | dużo mniejsza niż ostatnia udana; jeśli spadek jest prawdziwy, `kept admin backup --accept-size` |
| `files_unreadable` | restic nie mógł odczytać części plików; sprawdź uprawnienia wolumenu danych |
| `blob_checksum_mismatch` | zapisany plik nie zgadza się już ze swoim SHA-256; sprawdź dysk |
| `readable_incomplete` | kopia do przeglądania jednej z lokalizacji się nie udała; log podaje którą |

Po awarii nieaktualna blokada restic może blokować każde uruchomienie: `kept admin backup unlock`
ją usuwa (odmawia, gdy trwa tworzenie kopii zapasowej).

## Przywracanie odmawia startu

**Przyczyna:** Kept przywraca tylko do **pustej** bazy danych i sprawdza, czy `pg_restore` pasuje do
głównej wersji Postgresa na serwerze oraz czy istnieją rozszerzenia.

**Naprawa:** utwórz nową, pustą bazę danych z rozszerzeniami, tak jak na stronie
[przywracanie](/pl/admin/restore/#przywracanie); nigdy nie kieruj przywracania na działającą bazę.

## Po przywróceniu nie da się odczytać tajnych wartości i kluczy AI

**Przyczyna:** są zaszyfrowane `KEPT_SECRET_KEY`, którego nie ma w kopii zapasowej.

**Naprawa:** wpisz klucze z zestawu odzyskiwania do `.env` (z `KEPT_SECRET_KEY_VERSION`
i `KEPT_SECRET_KEYS_RETIRED`, jeśli zestaw je wymienia) i uruchom ponownie. Jeśli zestaw wymienia
wycofane klucze, uruchom `kept admin rotate-key --resume`, gdy Kept już działa. Bez klucza te
wartości przepadają na dobre.

## `kept admin` mówi `KEPT_OWNER_DATABASE_URL … is required`

**Przyczyna:** większość poleceń administracyjnych potrzebuje loginu właściciela bazy danych, który
ma usługa `migrate`, a od `compose.yaml` z 1.14.9 także usługa `kept`.

**Naprawa:** uruchamiaj je jako `docker compose run --rm migrate admin <command>` albo pobierz
`compose.yaml` z tej wersji, który daje usłudze `kept` login właściciela dla `rotate-key`, `backup`,
`restore` i `export` ([CLI](/pl/admin/cli/#uruchamianie-w-compose)).

## Kontener z samym procesem w tle ma status unhealthy

**Przyczyna:** przy `KEPT_ROLE=worker` kontrola stanu czyta plik, którego dotyka pętla zadań
(`/tmp/kept-worker-alive`); nie przechodzi, gdy pętla nie odpytała bazy danych od dwóch minut.

**Naprawa:** sprawdź log procesu w tle i jego połączenie z bazą danych; obowiązują te same kontrole
bazy danych co przy `/readyz`.

## Nadal nie działa

Otwórz zgłoszenie z wersją z `/version`, opisem, jak działa Kept, i odpowiednimi liniami logu po
usunięciu wszystkiego, co prywatne. Problem z bezpieczeństwem zgłaszaj zamiast tego przez prywatne
zgłaszanie podatności ([model bezpieczeństwa](/pl/admin/security-model/#zgłaszanie-podatności)).
