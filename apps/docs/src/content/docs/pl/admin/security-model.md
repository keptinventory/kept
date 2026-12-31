---
title: Model bezpieczeństwa
description: Co powinna wiedzieć osoba prowadząca serwer o tym, jak Kept oddziela od siebie gospodarstwa domowe, szyfruje sekrety, loguje ludzi i co opuszcza serwer.
---

Ta strona to podsumowanie modelu zagrożeń Kept i mechanizmów, które za nim stoją, dla osoby
prowadzącej serwer. Strony dla programistów wchodzą głębiej: [zabezpieczenia na poziomie wierszy](/developers/rls/),
[logowanie](/developers/auth/) i [architektura](/developers/architecture/).

## Gospodarstwa domowe oddziela od siebie baza danych

Kept łączy się z Postgresem przez cztery loginy, a każdy może tylko to, czego wymaga jego zadanie:

| Login | Kto go używa | Co może |
|---|---|---|
| `kept_owner` | `kept migrate`, `kept admin`, nocna kopia zapasowa | jest właścicielem schematu; nigdy nie obsługuje żądań |
| `kept_app` | każde żądanie z sieci, także trasy administratora serwera | czyta i zapisuje tabele aplikacji, zawsze pod zabezpieczeniami na poziomie wierszy (`NOBYPASSRLS`, `FORCE` RLS na każdej tabeli) |
| `kept_auth` | logowanie (Better Auth) | tylko własny schemat `auth` |
| `kept_system` | zadania w tle obejmujące wiele gospodarstw (sprawdzanie przypomnień, retencja), kod konfiguracji | tylko wprost zdefiniowane polityki systemowe |

Każde żądanie działa w transakcji, która wskazuje zalogowaną osobę, a każda polityka pyta jedną
funkcję, do których lokalizacji ta osoba należy. Gdy osoba nie jest ustawiona, polityki nic nie
zwracają, więc ścieżka w kodzie, która zapomni o zakresie, kończy się odmową, a nie wyciekiem. Test
wycieków obejmujący cały schemat sprawdza ścieżki żądań, logowania i procesu w tle. Szczegóły są na
stronie [zabezpieczenia na poziomie wierszy](/developers/rls/).

Co to dla Ciebie znaczy: żądania nigdy nie działają jako właściciel. Proces, który robi nocną kopię
zapasową, ma login właściciela, bo kopia zapasowa czyta każdą tabelę
([login właściciela](/pl/admin/backups/#dane-logowania-właściciela)); w Compose to kontener `kept`.
Właściciel może to, czego nie mogą pozostałe loginy: zmieniać schemat i przepisywać dziennik audytu.
Usunięcie dwóch linii ze zmiennymi środowiskowymi i linii z wolumenem z usługi `kept` w `compose.yaml`
zabiera go z tego kontenera i wyłącza własne kopie zapasowe Kept. Administrator serwera **nie ma
w aplikacji dostępu** do lokalizacji innych osób; ktoś z dostępem do bazy danych może to obejść,
dlatego sama baza danych musi pozostać prywatna dla serwera.

## Klucze i szyfrowanie

- **`KEPT_SECRET_KEY`** szyfruje każdą tajną wartość: tajne pola przedmiotów, klucze AI, ustawienia
  kanałów powiadomień, sekrety webhooków, hasła skrzynek pocztowych do przyjmowania e-maili, tokeny
  API Paperless-ngx, sekrety webhooków etykiet, prywatny klucz web push i hasło kopii zapasowych.
  AES-256-GCM z osobnym kluczem danych dla każdego wiersza, a każdy szyfrogram jest związany ze swoją
  tabelą, wierszem i polem, więc nie da się podmienić jednego na drugi.
- **`KEPT_AUTH_SECRET`** podpisuje sesje i tokeny. Jest osobny, żeby każdy z nich można było zmienić
  niezależnie.
- **Generowane przy pierwszym uruchomieniu**, gdy oba są nieustawione, do wolumenu konfiguracji
  (nigdy do wolumenu danych), z jedną linią w logu mówiącą, gdzie. Możesz ustawić je samodzielnie przez
  `kept admin gen-key`; start odmawia klucza krótszego niż 32 bajty i odmawia, gdy ustawiono jeden
  bez drugiego.
- **Żadnego z nich nie ma w bazie danych ani w kopii zapasowej.** Przechowuj
  [zestaw odzyskiwania](/pl/admin/recovery-kit/). Bez tajnego klucza przywrócenie odtwarza wszystko
  oprócz tajnych wartości i kluczy AI.
- **Rotacja:** `kept admin rotate-key` ustawia nowy klucz jako bieżący i ponownie szyfruje każdą
  zaszyfrowaną wartość; stary klucz zostaje jako wycofana wersja, więc starsze kopie zapasowe nadal
  się otwierają. `--resume` kończy przerwane uruchomienie, `--drop <version>` usuwa wycofany klucz,
  którego nic nie używa ([CLI](/pl/admin/cli/#polecenia)).
- **Hasła skrzynek pocztowych są tylko do zapisu:** serwer, nazwa użytkownika i hasło skrzynki do
  przyjmowania e-maili są szyfrowane razem; strona pokazuje serwer i nazwę użytkownika, nigdy hasło.
- **Klucze AI są tylko do zapisu:** po zapisaniu Kept pokazuje tylko ich cztery ostatnie znaki.
- **Tokeny Paperless-ngx są tylko do zapisu:** adres i token Paperless danej lokalizacji są
  szyfrowane razem; strona pokazuje adres, nigdy token, a przeglądarka nigdy nie łączy się z nim
  z Paperless. Miniatury i pobrane pliki przechodzą przez Kept, po własnym sprawdzeniu dostępu przez Kept.
- **Sekret webhooka etykiet jest tylko do zapisu:** adres webhooka etykiet danej lokalizacji, nazwa
  nagłówka, parametry i sekret są szyfrowane razem, a wydruk jest wysyłany pod adres z zaszyfrowanej
  kopii, nigdy pod jawny adres, który pokazuje strona (wiersz zmieniony poza Kept jest odrzucany, dopóki właściciel
  lub administrator nie zapisze go ponownie). Strona pokazuje adres, nigdy sekret. Te ustawienia
  może odczytać albo zmienić tylko właściciel lub administrator; token nigdy.
- **Zapisany sekret nigdy nie trafia pod nowy adres:** po zmianie serwera lub nazwy użytkownika
  skrzynki pocztowej, adresu Paperless albo dostawcy AI lub jego adresu Kept ponownie prosi o sekret.
  Webhook etykiet usuwa zapisany sekret, gdy zmienia się jego adres lub nazwa nagłówka.

## Logowanie

Kept używa Better Auth z własnym loginem i schematem. Czym konto może się logować:

- **E-mail i hasło.** Reset hasła wylogowuje konto wszędzie, a właściciel konta dostaje e-mail, gdy
  zmienią się dane logowania.
- **Klucze dostępu**, rejestrowane dla nazwy hosta z `KEPT_PUBLIC_URL`. Każdy musi weryfikować
  użytkownika (Face ID, odcisk palca, PIN) i być wykrywalny.
- **Uwierzytelnianie dwuskładnikowe** przez aplikację uwierzytelniającą (TOTP) albo klucz dostępu,
  który zweryfikował użytkownika. Jednorazowy kod wysłany e-mailem nigdy nie jest drugim składnikiem.
  Właściciel lokalizacji może wymagać uwierzytelniania dwuskładnikowego od wszystkich w niej. Konta
  bez hasła też mogą używać aplikacji uwierzytelniającej.
- **Ustawienia → Logowanie i bezpieczeństwo** pozwala dodawać klucze dostępu, zmieniać ich nazwy
  i je usuwać, a także włączać aplikację uwierzytelniającą, generować nowe kody zapasowe, konfigurować
  ją od nowa i ją wyłączać ([Logowanie i bezpieczeństwo](/pl/users/sign-in-security/)). Każda zmiana
  wymaga hasła albo, na koncie bez hasła, logowania w ciągu ostatnich dziesięciu minut, i wylogowuje
  wszystkie inne urządzenia (poza zmianą nazwy). Serwer nie pozwoli usunąć ostatniego sposobu
  logowania ani wyłączyć uwierzytelniania dwuskładnikowego, gdy lokalizacja go wymaga, a konto nie ma
  klucza dostępu. Przy ponownej konfiguracji aplikacji stary sekret działa, dopóki kod z nowej nie
  zostanie potwierdzony.
- **Magiczne linki** tylko dla istniejących kont (bez otwartej rejestracji), ważne 15 minut. Tokeny
  wysyłane pocztą są we `#fragment` linku i zużywa je żądanie POST wysłane ze strony, więc skaner
  poczty, który otwiera linki, nie może ich zużyć; przechowywany jest tylko skrót.
- **Nazwy użytkowników** dla kont zarządzanych (osób bez adresu e-mail).
- **OIDC**, gdy ustawione są `KEPT_OIDC_ISSUER` i `KEPT_OIDC_CLIENT_ID`
  ([konfiguracja](/reference/configuration/)). Zewnętrzna tożsamość nigdy nie zostaje połączona
  z kontem tylko dlatego, że zgadza się adres e-mail; nowa osoba wchodzi przez zaproszenie albo przez
  dozwoloną domenę lub grupę. Tokeny dostawcy tożsamości nigdy nie są przechowywane.
- **Google**, gdy ustawione są `KEPT_GOOGLE_CLIENT_ID` i `KEPT_GOOGLE_CLIENT_SECRET`, z adresem
  przekierowania, który pokazuje Administracja → Status. Te same zasady co w OIDC, tyle że nikt nie
  wchodzi przez domenę: tylko istniejące konto, które połączyło Google, albo zaproszona osoba.
- **Łączenie i odłączanie** zewnętrznego logowania odbywa się w Ustawienia → Ja → Sposoby logowania.
  Łączenie wymaga logowania w ciągu ostatnich dziesięciu minut; odłączanie wymaga hasła (albo tego
  niedawnego logowania na koncie bez hasła). Konto zawsze zachowuje co najmniej jeden sposób logowania.

**Sesje** trwają 30 dni przez HTTPS, są przedłużane raz na dzień korzystania i używają ciasteczek
`Secure` z prefiksem `__Secure-`. Przez zwykłe HTTP trwają 12 godzin i nigdy nie są przedłużane,
a Kept odmawia działań, które ujawniają lub zmieniają sekret ([HTTPS](/pl/install/https/)). Działania
wrażliwe wymagają ponownie hasła albo logowania w ciągu ostatnich dziesięciu minut; odnowienie
logowania nie resetuje tych dziesięciu minut.

`KEPT_HTTP_SIGN_IN_DAYS` (od 1 do 30, domyślnie nieustawione) pozwala osobie prowadzącej serwer
sprawić, że logowanie przez zwykłe HTTP trwa tyle dni i odnawia się przy używaniu. To jedyne
ustawienie, które to luzuje, nie da się go zmienić z aplikacji i nic nie robi przez HTTPS. Sekrety
przez HTTP nadal są odrzucane, dziesięć minut zostaje, a wylogowanie wszędzie nadal kończy każde
logowanie. Koszt: przez zwykłe HTTP ciasteczko logowania może skopiować każdy, kto widzi ruch,
a przy włączonym ustawieniu skopiowane działa tak długo, jak jest używane, dopóki to urządzenie się
nie wyloguje albo Twoje inne urządzenia nie zostaną wylogowane
([Tylko w sieci domowej](/pl/install/home-network/#tylko-w-sieci-domowej)).

**Żądania z innych witryn** są odrzucane: zapis, który niesie ciasteczko Kept, musi pochodzić ze
źródła `KEPT_PUBLIC_URL`, inaczej dostaje 403, zanim sesja zostanie w ogóle odczytana. To samo
dotyczy konfiguracji przy pierwszym uruchomieniu, która nie ma jeszcze ciasteczka, zanim zostanie
sprawdzony jej kod konfiguracji.

`KEPT_EXTRA_ADDRESSES` (domyślnie nieustawione) pozwala osobie prowadzącej serwer podać inne dokładne
źródła, które liczą się jako Kept. Są czytane raz przy starcie i porównywane w całości z nagłówkiem
`Origin` przeglądarki; `Host` i `X-Forwarded-*` nie mają tu znaczenia. Symbol wieloznaczny albo
mieszanie `http` i `https` zatrzymuje start. Komunikat o odmowie podaje `KEPT_PUBLIC_URL`, nigdy
listę. Klucze dostępu, zewnętrzne logowania, OAuth i wszystkie linki zostają przy `KEPT_PUBLIC_URL`:
klucz dostępu jest sprawdzany względem tego adresu, cokolwiek mówi żądanie. Koszt: strona serwowana
pod adresem z listy może działać w imieniu każdego, kto jest tam zalogowany
([Więcej niż jeden adres](/pl/install/home-network/#więcej-niż-jeden-adres)).

Strony są serwowane z polityką bezpieczeństwa treści `default-src 'self'`, nie można ich osadzać
w ramkach i dostają HSTS, gdy publiczny adres URL to HTTPS, chyba że ustawiono `KEPT_HSTS=off`
([HSTS](/pl/install/reverse-proxy/#hsts)).

## Limity żądań

W obecnej wersji:

| Co | Limit |
|---|---|
| Próby logowania | 5 na minutę z jednego adresu; na konto i adres 20 na godzinę, z opóźnieniami rosnącymi po czwartej nieudanej próbie (do 5 minut) zamiast blokady |
| Inne trasy logowania | 100 na minutę na adres i trasę |
| API i MCP, na token | 120 odczytów i 30 zapisów na minutę |
| Reset hasła i magiczny link | 3 na godzinę na konto |
| Strona linku do udostępniania | 60 wyświetleń na minutę na link |
| Webhook etykiet, **Testuj webhook** | 6 na minutę na osobę |
| Webhook etykiet, wydruk | 30 na minutę na lokalizację |

Limity są przechowywane w bazie danych, więc repliki je współdzielą. Adres klienta pochodzi
z gniazda albo z `X-Forwarded-For`, ale tylko gdy połączenie przychodzi z adresu wymienionego
w `KEPT_TRUSTED_PROXIES` ([reverse proxy](/pl/install/reverse-proxy/#ufaj-proxy-i-tylko-proxy)).

## Żądania wychodzące (SSRF)

Kept pobiera tylko adresy, które ktoś skonfigurował: bazowy adres URL dostawcy AI, webhooki, webhook
etykiet lokalizacji, push, wystawcę OIDC, metadane klienta OAuth, serwer Homebox do importu,
wyszukiwanie kodów kreskowych, sprawdzanie aktualizacji, skrzynkę pocztową lokalizacji do
przyjmowania e-maili (IMAP) i Paperless-ngx lokalizacji. Każdy przechodzi przez tę samą ochronę
([`apps/server/src/net/ssrf.ts`](https://github.com/keptinventory/kept/blob/main/apps/server/src/net/ssrf.ts)):

- adres jest sprawdzany **w chwili nawiązywania połączenia**, po rozwiązaniu nazwy, więc nazwa,
  która zmieni się między sprawdzeniem a żądaniem, nie przemknie;
- zakresy prywatne, loopback, link-local (w tym adres metadanych chmury), carrier-grade NAT,
  multicast i zarezerwowane są odrzucane, w IPv4 i IPv6;
- przekierowania są odrzucane, więc publiczny host nie może odbić żądania do wewnątrz sieci.

Odrzucony adres to `400 private_address`. Na własnym serwerze administrator serwera może zezwolić na
adresy prywatne (**Administracja → Ustawienia → Zezwól na adresy prywatne**), czego potrzebuje
dostawca w Twojej sieci, na przykład [Ollama](/pl/admin/ollama/). Domyślnie jest to wyłączone.

Apprise sam wysyła swoje żądania, więc ta ochrona nie może ich sprawdzić. Dopóki adresy prywatne nie
są dozwolone, Kept przekazuje mu tylko usługi z własnym adresem ([Apprise](/pl/admin/notifications/)).

## Złośliwe dane wejściowe

Importy i przesyłane pliki są traktowane jako potencjalnie złośliwe. Ustawienia domyślne:

| Limit | Domyślnie |
|---|---|
| Plik ZIP importu | 5 GB po rozpakowaniu, kompresja 100:1 na wpis, 200 000 wpisów, bez dowiązań symbolicznych |
| Obrazy | dekodowane do 100 megapikseli, po jednym naraz przy mniej niż 3 GB RAM-u lub limicie kontenera poniżej 3 GB |
| PDF-y | parsowane w procesie potomnym, 20 s i 256 MB |
| Przesyłane pliki | `KEPT_MAX_FILE_MB` (domyślnie 25 MB), odrzucane, zanim treść zostanie odczytana |

Zapisane pliki są pobierane przez pięciominutowy podpisany link na ścieżce, która nie czyta sesji,
z `nosniff` i polityką `default-src 'none'; sandbox`, i jako plik do pobrania, chyba że to jeden
z własnych, ponownie zakodowanych JPEG-ów Kept. Komórki eksportowanego pliku CSV, które zaczynają się
jak formuła, są neutralizowane.

## Co opuszcza serwer

- **Nic o samym Kept.** Nie ma żadnej telemetrii; własna telemetria biblioteki logowania jest
  wyłączona. Śledzenie i raportowanie błędów trafiają tylko do kolektora, który samodzielnie ustawisz
  ([monitorowanie](/pl/admin/observability/#śledzenie-i-zgłaszanie-błędów)).
- **Sprawdzanie aktualizacji jest domyślnie wyłączone.** Po włączeniu pyta GitHub o najnowsze wydanie
  raz dziennie i raz po aktualizacji, nie wysyłając nic poza samym żądaniem
  ([aktualizacje](/pl/admin/upgrades/#skąd-wiedzieć-że-jest-nowa-wersja)).
- **Co widzi dostawca AI**, gdy lokalizacja go używa: zdjęcia jako ponownie zakodowaną kopię bez EXIF
  i XMP (Kept odmawia wysłania obrazu, który nadal je ma), stały prompt, języki lokalizacji oraz
  nazwy typów i tagów konta przy rozpoznawaniu, pytanie i wyniki narzędzi, na które pozwala rola
  pytającego, w asystencie, oraz pola opisowe przy wyszukiwaniu semantycznym. **Nigdy tajnych
  wartości** i nigdy kwot przy wyszukiwaniu.
  Własny zapis Kept o każdym wywołaniu przechowuje tokeny i koszt, nigdy prompt, obraz, odpowiedź ani
  klucz. Zobacz [Dostawcy AI](/pl/users/ai-providers/).
- **Linki do udostępniania** (`/s/<token>`) to jedyna strona, którą każdy może otworzyć bez
  logowania. Token to 32 losowe bajty, pokazywane raz i przechowywane jako SHA-256; nigdy nie trafia
  do logu. Strona jest czytana przez jedną funkcję bazy danych, która przyjmuje skrót tokenu i zwraca
  tylko nazwy, typy, miejsca przedmiotów, ilości, stan, notatki i zdjęcia, dla udostępnionego
  pudełka, miejsca albo wyszukiwania w tej lokalizacji. Zdjęcia to podglądy bez danych GPS, jako
  pięciominutowe podpisane adresy URL, i tylko dla tych przedmiotów. Link przestaje działać, gdy
  zostanie unieważniony lub wygaśnie albo gdy jego twórca przestanie administrować lokalizacją; jest
  to sprawdzane przy każdym wyświetleniu.
- **Kopie zapasowe** to migawki restic zaszyfrowane hasłem o długości co najmniej 12 znaków, zanim
  opuszczą serwer; bez hasła nie ma kopii zapasowej ([kopie zapasowe](/pl/admin/backups/)).

## Zgłaszanie podatności

Użyj na GitHubie **prywatnego zgłaszania podatności** w repozytorium (karta **Security** →
**Report a vulnerability**); to jedyny kanał i nie ma adresu e-mail do spraw bezpieczeństwa. Nie
otwieraj publicznego zgłoszenia. [SECURITY.md](https://github.com/keptinventory/kept/blob/main/SECURITY.md)
zawiera szczegóły i obsługiwane wersje, które obowiązują od 1.0. Aby sprawdzić, czy obraz jest tym,
który zbudował opiekun projektu, zobacz [weryfikację wydania](/pl/admin/verify-release/).
