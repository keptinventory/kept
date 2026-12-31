---
title: Poczta, powiadomienia push i kanał kalendarza
description: Jak skonfigurować wysyłanie poczty i web push na serwerze Kept oraz co osoba prowadząca serwer powinna wiedzieć o prywatnych linkach do kalendarza, które tworzą ludzie.
---

Kept dociera do ludzi poza aplikacją przez **e-mail**, **web push** do przeglądarki lub zainstalowanej
aplikacji, **ntfy**, **Telegram**, **Discord**, **Slack** i **Apprise** oraz przez **kanał kalendarza**,
który subskrybuje ich aplikacja kalendarza. Wszystko trafia też do centrum powiadomień w aplikacji,
które nie wymaga żadnej konfiguracji. Ludzie wybierają, co do nich dociera, w
**Ustawienia → Powiadomienia** (Przypomnienia i alerty → **Otwórz**). Tutaj opisujemy to, co
ustawia się na serwerze. Każda zmienna jest wymieniona w [opisie konfiguracji](/reference/configuration/).

## Poczta

| Zmienna | Co robi |
|---|---|
| `KEPT_SMTP_URL` | Serwer SMTP jako `smtp://` lub `smtps://`, z danymi logowania, jeśli ich wymaga: `smtps://user:password@mail.example.org:465`. |
| `KEPT_SMTP_FROM` | Pole From każdego e-maila. Domyślnie: `Kept <no-reply@<your KEPT_PUBLIC_URL host>>`. Większość dostawców wysyła tylko z adresu, który zweryfikowali, więc ustaw je. |

W Compose wpisz obie do `.env`; `compose.yaml` przekazuje je do `kept` i `migrate`. W chartcie Helm
`smtp.existingSecret` wskazuje Secret zawierający `KEPT_SMTP_URL`, a `smtp.from` ustawia nadawcę.
Kept otwiera jedno połączenie na każdy e-mail; własne opcje adresu URL nodemailera (na przykład
`?pool=true`) przechodzą przez adres URL.

### Gdy `KEPT_SMTP_URL` nie jest ustawiony

Poczta jest tylko zapisywana w logu jako do wysłania: jedno ostrzeżenie na e-mail, `mail not sent: no mail transport is
configured`, z rodzajem e-maila, nigdy z adresem, linkiem ani tokenem. **Administracja → Status**
pokazuje **Poczta: Nie skonfigurowano** i komunikat **Poczta nie jest skonfigurowana**. Bez poczty nie
ma linków do logowania, resetów hasła, zaproszeń e-mailem, alertów e-mailem ani raportów e-mailem.
Zaproszenia przez link i hasła działają bez niej, a przypomnienia nadal docierają przez push
i w aplikacji. Przyciski **Wyślij mi e-mailem** i **Wyślij ponownie** w oknie Drukuj inwentarz są
zablokowane, a właściciele i administratorzy dostają link **Skonfiguruj e-mail** do tej strony; API
odrzuca `email: true` i harmonogramy raportów z 409 `mail_not_configured`.

Gdy poczta jest skonfigurowana, konto, którego adres nie jest zweryfikowany, nie może dodać klucza
dostępu ani aplikacji uwierzytelniającej, dopóki go nie zweryfikuje.

### Co wysyła Kept

Każdy e-mail wychodzi jako tekst i HTML w języku odbiorcy (po angielsku, gdy Kept go nie zna). Linki
niosą token po `#`, więc ani skaner poczty, ani log serwera nigdy nie przechowuje takiego, którego da
się użyć.

- **Logowanie i konto**: linki do logowania, resety hasła, potwierdzenie i weryfikacja nowego adresu
  e-mail oraz wiadomość na stary adres, wiadomość, gdy ktoś próbuje się zarejestrować na adres, który
  już ma konto, oraz powiadomienie o zmianie danych logowania: hasła, dodaniu lub usunięciu klucza
  dostępu, odłączeniu zewnętrznego logowania, włączeniu, ponownej konfiguracji lub wyłączeniu
  uwierzytelniania dwuskładnikowego, nowych kodach zapasowych i użyciu kodu zapasowego do logowania
  (z godziną, urządzeniem i liczbą pozostałych kodów).
- **Ludzie i lokalizacje**: zaproszenia e-mailem; do właściciela lokalizacji wiadomość o każdym nowym
  członku lub koncie zarządzanym i o każdym członkostwie, które dobiegło daty końcowej.
- **Przejrzystość**: gdy administrator serwera (albo `kept admin`) zrobi coś z czyimś kontem; a do
  każdego aktywnego użytkownika, gdy zmieni się logowanie OIDC serwera, jego poczta wychodząca albo
  domyślny dostawca AI.
- **Przypomnienia**: zaległa sprawa od razu, codzienne podsumowanie, test kanału i wiadomość, gdy
  własny webhook danej osoby ciągle zawodzi.
- **AI**: miesięczny limit osiągający 80% lub 100% i opcjonalne miesięczne podsumowanie AI.
- **Do administratorów serwera**: alerty administracyjne, najwyżej raz dziennie na alert
  ([strona statusu i alerty](/pl/admin/observability/#strona-statusu-i-alerty)).

### Zmiana serwera pocztowego

Przy każdym starcie Kept porównuje host SMTP i nadawcę z tym, co widział ostatnio, nigdy hasło. Jeśli
któreś się zmieniło, zmiana trafia do dziennika audytu, a każdy aktywny użytkownik dostaje o tym
wiadomość, już nową drogą. Pierwszy start ze skonfigurowaną pocztą tylko to zapisuje.

## Web push

Push **nie wymaga od Ciebie żadnych kluczy**. Przy pierwszym starcie Kept generuje parę kluczy VAPID
i trzyma ją w bazie danych, a klucz prywatny jest zaszyfrowany `KEPT_SECRET_KEY`. Aby użyć własnej
pary, ustaw obie:

| Zmienna | Co robi |
|---|---|
| `KEPT_VAPID_PUBLIC_KEY` | Klucz publiczny: base64url bez dopełnienia z 65 bajtów, tak jak zapisuje go `generateVAPIDKeys()` z web-push. |
| `KEPT_VAPID_PRIVATE_KEY` | Jego prywatna połowa (32 bajty, to samo kodowanie). Nigdy nie trafia do logu. Ustawienie jednej bez drugiej zatrzymuje Kept przy starcie. |
| `KEPT_VAPID_SUBJECT` | Z kim usługi push mogą się kontaktować: adres URL `https:` albo adres `mailto:`. Domyślnie: `KEPT_PUBLIC_URL`, gdy to `https`, w przeciwnym razie `mailto:` z adresem z `KEPT_SMTP_FROM`. |

Push jest **niedostępny**, gdy:

- `KEPT_PUBLIC_URL` to zwykłe `http` na czymkolwiek innym niż localhost: przeglądarki subskrybują
  tylko na bezpiecznej stronie. Ludzie widzą „Powiadomienia push wymagają HTTPS.” ([HTTPS](/pl/install/https/))
- nie ma nadawcy (subject): brak `KEPT_VAPID_SUBJECT`, brak publicznego adresu URL `https` i brak
  `KEPT_SMTP_FROM`. Ludzie widzą „Powiadomienia push nie są skonfigurowane na tym serwerze.”

E-mail i centrum powiadomień działają w obu przypadkach.

Ludzie włączają push na każdym urządzeniu przyciskiem **Włącz** w sekcji **Jak Kept się z Tobą kontaktuje**,
gdy przeglądarka zapyta o zgodę. **Na iPhonie i iPadzie powiadomienia działają tylko z zainstalowanej
aplikacji**: Kept to mówi i proponuje **Jak zainstalować** ([aplikacja na telefon](/pl/users/phone-app/)).

Co opuszcza serwer: Kept wysyła każde powiadomienie przez HTTPS do usługi push, przez którą
przeglądarka się subskrybowała, więc potrzebuje wychodzącego dostępu do internetu; adresy prywatne
i lokalne są odrzucane. Powiadomienie niesie tytuł, linię tekstu i link, poniżej 3 KB, nigdy kwoty ani
danych kontaktowych. Usługa push przechowuje je do jednego dnia, gdy urządzenie jest offline.
Subskrypcja, którą usługa zgłosi jako nieistniejącą, jest usuwana.

:::caution[Utrata klucza]
Jeśli zapisanego klucza prywatnego nie da się otworzyć, bo tajny klucz, którym go zaszyfrowano,
zniknął, Kept tworzy nową parę i usuwa wszystkie subskrypcje push. Nic innego nie ginie: ludzie
włączają push ponownie na każdym urządzeniu. Przechowuj [zestaw odzyskiwania](/pl/admin/recovery-kit/),
a nigdy się to nie zdarzy przy przywracaniu ani [przeprowadzce](/pl/admin/move-server/).
:::

## ntfy i Telegram

Ludzie dodają je sami w Ustawienia → Ja → Powiadomienia; na serwerze nie ma nic do skonfigurowania.
Kept wysyła do punktu końcowego JSON serwera ntfy i do Bot API Telegrama (`api.telegram.org`),
do obu naraz i przez tę samą ochronę co webhooki: serwer ntfy pod adresem prywatnym działa tylko
wtedy, gdy włączone jest **Zezwól na adresy prywatne** (Administracja → Ustawienia), a przekierowania
są odrzucane. Ich ustawienia (temat i token ntfy, token bota Telegrama) są szyfrowane tak jak sekret
webhooka i objęte [rotacją kluczy](/pl/admin/recovery-kit/). Nieudana wysyłka jest ponawiana razem
z przypomnieniem i oznacza kanał jako „Nie działa od”; następna wysyłka, która dotrze, usuwa to
oznaczenie. Alerty administracyjne trafiają do nich, gdy administrator serwera je włączy (zobacz
Alerty administracyjne poniżej).

Od 1.14.15 ludzie mogą też dodawać kanały **Discord** i **Slack**, więc każdy użytkownik może sprawić,
że serwer wyśle POST do `discord.com` i `hooks.slack.com`, tak jak do `api.telegram.org` w przypadku
Telegrama. Jeśli ruch wychodzący jest ograniczony do listy dozwolonych, dopuść te hosty.

## Apprise

[Apprise](https://github.com/caronc/apprise) dociera do Discorda, Slacka, Matrixa, Signala, Pushovera
i ponad 100 innych usług. Kept rozmawia z serwerem **Apprise API**, który uruchamiasz obok niego,
i pokazuje ludziom **Dodaj Apprise** tylko wtedy, gdy `KEPT_APPRISE_URL` na niego wskazuje:

```yaml
# compose.yaml, beside the kept service
  apprise:
    image: caronc/apprise:2.0.0
    restart: unless-stopped

# and in the kept service's environment
KEPT_APPRISE_URL: http://apprise:8000
```

- Każda osoba dodaje własne **Adresy URL Apprise** (jeden lub więcej, na przykład `discord://…` lub
  `tgram://…`). Są szyfrowane tak jak sekret webhooka, nigdy więcej nie są pokazywane i są objęte
  [rotacją kluczy](/pl/admin/recovery-kit/).
- Kept używa bezstanowego `POST /notify/` z Apprise API i wysyła adresy URL z każdą wiadomością, więc
  serwer Apprise niczego nie przechowuje. Celowo łączy się z nim w Twojej sieci prywatnej,
  a przekierowania są odrzucane.
- O tym, dokąd trafia wiadomość, decyduje Apprise, a nie Kept. Dlatego Kept przyjmuje tylko usługi
  z własnym adresem, takie jak `discord://`, `slack://`, `tgram://` czy `pover://`. Te, które mogą
  wysyłać pod dowolny adres, także do maszyn w Twojej sieci (`gotify://`, `ntfy://`, `matrix://`,
  `mailto://`, `json://` i inne), wymagają włączenia **Zezwól na adresy prywatne** (Administracja →
  Ustawienia). Dotyczy to też adresu URL Discorda, Slacka lub Telegrama z własnym `template`.
- Kanał dodany przed wersją 1.14.18 z takim adresem URL niczego nie wysyła, także do swoich innych
  usług, i pokazuje „Nie działa od”, dopóki nie włączysz ustawienia. Należy do nich też link
  `https://` z Discorda lub Slacka: dodaj kanał ponownie z `discord://…` albo `slack://…`.
- Nieudana wysyłka (Apprise odpowiada 424, gdy usługa odmówiła) jest ponawiana razem
  z przypomnieniem i oznacza kanał jako „Nie działa od”. Alerty administracyjne trafiają do Apprise,
  gdy administrator serwera to włączy.

## Alerty administracyjne

Alerty administracyjne (nieudana kopia zapasowa, nieudane zadania w tle i tym podobne) są wymienione
w **Administracja → Alerty** i docierają do każdego administratora serwera najwyżej raz dziennie na
alert, kanałami, które ten administrator wybrał dla pozycji **Alerty administracyjne** w Ustawienia →
Ja → Powiadomienia. Na serwerze nie ma nic do ustawienia.

- **E-mail i push**, dopóki administrator tego nie zmieni, tak jak wcześniej. E-mail można wyłączyć.
- **ntfy, Telegram, Apprise, Discord i Slack**, gdy administrator je włączy. Webhooki nigdy nie
  przenoszą alertów administracyjnych.
- Wiadomość nie mówi więcej niż e-mail: przez push, ntfy, Telegram i Apprise jego temat, pierwsza
  linia i link; na Discordzie i Slacku jego tekst bez przypisu.
- Nazwa konta, jego wydatki na AI i surowy tekst błędu nigdy nie trafiają do powiadomienia push ani
  na czat, gdzie mogą je przeczytać inni: te wiadomości je pomijają, a e-mail i Administracja → Alerty
  je zachowują.
- Gdy żaden administrator serwera nie dostałby alertu (wszystkie kanały wyłączone albo żaden nie
  działa), Administracja → Alerty to mówi.
- Kanał, który zawodzi, jest oznaczany jako „Nie działa od”. Jeśli nikt nie dostał alertu, następne
  sprawdzenie próbuje ponownie.
- Administrator, który wyłączy wszystkie kanały, nie dostaje nic, a jego ustawienia to mówią. Alert
  nadal widać w Administracja → Alerty.
- Dostają je tylko administratorzy serwera; kto przestaje nim być, przestaje je dostawać.

## Kanał kalendarza

Każda osoba może utworzyć prywatny link iCal z tym, co ma termin i co się kończy, w
**Ustawienia → Powiadomienia → Kanał kalendarza → Utwórz link**. Na serwerze nie ma nic do
skonfigurowania.

- **Co zawiera**: wydarzenia całodniowe od miesiąca wstecz do 13 miesięcy naprzód ze wszystkich
  lokalizacji danej osoby: tytuły, ścieżki miejsc, nazwy lokalizacji i link do Kept. Nigdy kwot,
  sekretów, notatek ani niczyich danych kontaktowych. Tylko te rodzaje, które osoba dostaje jakimś
  kanałem, i nic z części Kept, którą lokalizacja wyłączyła. Lokalizacje wymagające uwierzytelniania
  dwuskładnikowego są pomijane.
- **Link**: `https://kept.example.org/cal/<token>.ics`, pokazywany raz. Kept przechowuje tylko SHA-256
  tokenu i usuwa go z logów żądań. Jest budowany z `KEPT_PUBLIC_URL` w chwili utworzenia, więc link
  utworzony przed zmianą adresu nadal wskazuje stary adres.
- **Kto może go czytać**: każdy, kto ma link, bez logowania. Nieznany lub unieważniony link albo link
  należący do wyłączonego konta odpowiada 404, nie mówiąc, który to przypadek. Każdy link można pobrać
  60 razy na minutę.
- **Unieważnianie**: **Unieważnij** przy linku kończy go na dobre; kalendarze, które go subskrybują,
  przestają się aktualizować. Lista zachowuje unieważniony wiersz i pokazuje, kiedy każdy aktywny link
  był ostatnio pobierany. Jedna osoba może mieć najwyżej 3 aktywne linki.

Kalendarz Google pobiera link przez serwery Google, więc tam działa tylko wtedy, gdy Kept jest
dostępny z internetu.
