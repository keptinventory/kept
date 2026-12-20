---
title: Kept w sieci domowej
description: Uruchom Kept w sieci domowej przez zwykłe HTTP – co działa, co wymaga HTTPS i dlaczego, oraz dwa sposoby na HTTPS bez publicznej domeny – Tailscale albo Caddy z własnym urzędem certyfikacji.
sidebar:
  order: 3
---

Kept działa w sieci domowej pod zwykłym adresem `http://`, np. `http://192.0.2.20:8080`
lub `http://kept.home.arpa:8080`. Wszystko, co dotyczy Twoich danych, tam działa: dodawanie, wyszukiwanie i przenoszenie
przedmiotów, zdjęcia i pliki, etykiety, raporty, importy oraz eksporty bez tajnych wartości.

Kilka rzeczy wymaga HTTPS. Niektóre dlatego, że Kept nie wyda klucza ani nie pokaże sekretu przez
połączenie, które może podejrzeć każdy w sieci; inne dlatego, że przeglądarki pozwalają na nie tylko pod
bezpiecznym adresem, a tego Kept nie zmieni.

## Co działa przez zwykłe HTTP

| | Przez zwykłe HTTP | Dlaczego |
|---|---|---|
| Przedmioty, miejsca, wyszukiwanie, przeprowadzki, etykiety, raporty | Działa | |
| Zdjęcia i pliki wybrane z urządzenia | Działa | |
| Import (Homebox, CSV, eksport Kept) | Działa | |
| Otwieranie sekretów eksportu przy imporcie | Wymaga HTTPS. Przez zwykłe HTTP reszta eksportu importuje się bez nich | Kept: hasło eksportu i tajne wartości |
| Eksport bez tajnych wartości | Działa. Każda tajna wartość zostaje pominięta i oznaczona jako pominięta; eksport importuje się normalnie | Twoje własne dane |
| Ustawianie tajnej wartości | Działa | |
| Pokazywanie tajnej wartości | Wymaga HTTPS | Kept: sekret nigdy nie idzie przez zwykłe HTTP |
| Eksport z tajnymi wartościami | Wymaga HTTPS | Kept: sekrety i ich hasło |
| Tokeny dla aplikacji AI (MCP) i Home Assistant | Nie z przeglądarki. Utwórz token na serwerze: `kept admin token create` ([CLI](/pl/admin/cli/#token-wydany-na-serwerze)) | Kept: token to klucz |
| Łączenie aplikacji przez OAuth (konektor) | Wymaga HTTPS | Kept: OAuth wymaga bezpiecznego adresu |
| Pobieranie zestawu odzyskiwania | Nie z przeglądarki. Na serwerze: `kept admin recovery-kit` ([CLI](/pl/admin/cli/)) | Kept: zawiera klucze serwera |
| Ustawienia kopii zapasowych i ich test | Wymaga HTTPS albo ustaw je w środowisku serwera ([konfiguracja](/reference/configuration/)) | Kept: hasło kopii zapasowych |
| Klucze dostępu | Wymaga HTTPS | Przeglądarka: pod adresem ze zwykłym HTTP nie ma kluczy dostępu |
| Aparat, instalacja Kept, praca offline, powiadomienia push, położenie | Wymaga HTTPS | Przeglądarka |

Przez zwykłe HTTP logowanie trwa też tylko 12 godzin i nie jest odnawiane; przez HTTPS trwa 30 dni. Aby
zmienić te 12 godzin, zobacz [Tylko w sieci domowej](#tylko-w-sieci-domowej).

Lista „Pierwsze kroki” na ekranie Start prosi administratora serwera o włączenie HTTPS dla Kept. Jeśli
zostajesz w sieci domowej, wybierz **Zostaję w sieci domowej**, a krok zostanie uznany za wykonany. Pasek
o HTTPS u góry każdej strony też można zamknąć.

Przeglądarki uznają `localhost` za bezpieczny adres, ale Kept kieruje się `KEPT_PUBLIC_URL`: dopóki ten
adres zaczyna się od `http:`, opisane wyżej odmowy Kept obowiązują także na `localhost`.

## Tylko w sieci domowej

Osoba, która zarządza serwerem Kept, może zmienić na serwerze dwie rzeczy: jak długo trwa logowanie przez
zwykłe HTTP i pod jakimi adresami Kept odpowiada. Żadnej z nich nie zmienisz w aplikacji, a
Administracja → Status pokazuje, co obowiązuje.

### Dłuższe logowanie przez zwykłe HTTP

Przez zwykłe HTTP logujesz się ponownie co 12 godzin. `KEPT_HTTP_SIGN_IN_DAYS` w `.env` zmienia to na
podaną liczbę dni, od 1 do 30, odnawianą podczas używania. 7 pasuje do sieci domowej lub Tailscale:

```sh
KEPT_HTTP_SIGN_IN_DAYS=7
```

Potem `docker compose up -d`. W aplikacji Home Assistant to opcja **Czas logowania przez http**.

Instalacja zaktualizowana z 1.14.4 przez samą zmianę `KEPT_IMAGE` ma nadal stary `compose.yaml`,
który nie przekazuje tego ustawienia: najpierw [pobierz nowy](/pl/admin/upgrades/#ustawienia-które-wymagają-nowego-composeyaml).

**Koszt:** przez zwykłe HTTP ciasteczko logowania może skopiować każdy, kto widzi ruch w sieci.
Przy włączonym ustawieniu skopiowane ciasteczko działa tak długo, jak ktoś go używa, dopóki to urządzenie się nie wyloguje albo nie wylogujesz pozostałych urządzeń. Dlatego używaj tego tylko w sieci, której
ufasz, i wyloguj urządzenie, które zgubisz.

| | Nieustawione | Ustawione |
|---|---|---|
| Logowanie przez zwykłe HTTP trwa | 12 godzin | Podaną liczbę dni |
| Odnawiane | Nie | Raz na dzień używania (przy 1 dniu – po pół dnia) |
| Przez HTTPS | 30 dni, odnawiane | 30 dni, odnawiane: ustawienie nic nie zmienia |
| Sekrety i klucze przez zwykłe HTTP | Odmowa | Odmowa |
| Czynności wrażliwe | Hasło albo logowanie w ciągu ostatnich dziesięciu minut | To samo; odnowienie nie liczy się jako logowanie |
| Wyloguj ze wszystkich urządzeń | Kończy każde logowanie | Kończy każde logowanie |

Każda inna wartość (0, 31, `7d`) zatrzymuje Kept przy starcie z komunikatem, jakie wartości przyjmuje.
Pusta wartość działa tak samo jak jej brak.

Po włączeniu ustawienia istniejące logowanie przy następnym użyciu dostaje dłuższy czas. Po wyłączeniu
wygasa samo, najpóźniej po czasie, który miało; aby zakończyć je wcześniej, użyj przycisku
**Wyloguj ze wszystkich urządzeń** w sekcji Administracja → Użytkownicy.

### Więcej niż jeden adres

Kept przyjmuje logowania i zapisy tylko z `KEPT_PUBLIC_URL`, więc drugi sposób dostępu do tego samego Kept
– nazwa Tailscale obok nazwy w sieci lokalnej albo IP obok nazwy – kończy się komunikatem „Ten serwer
Kept jest skonfigurowany pod adresem …”. `KEPT_EXTRA_ADDRESSES` wymienia pozostałe adresy, rozdzielone
przecinkami, dokładnie tak, jak pokazuje je przeglądarka:

```sh
KEPT_PUBLIC_URL=http://kept.lan:8080
KEPT_EXTRA_ADDRESSES=http://192.0.2.20:8080,http://<machine>.<tailnet>.ts.net:8080
```

Potem `docker compose up -d`. W aplikacji Home Assistant to opcja **Dodatkowe adresy**. Przez HTTPS
działa to tak samo.

Instalacja zaktualizowana z 1.14.4 przez samą zmianę `KEPT_IMAGE` ma nadal stary `compose.yaml`,
który nie przekazuje tego ustawienia: najpierw [pobierz nowy](/pl/admin/upgrades/#ustawienia-które-wymagają-nowego-composeyaml).

| | `KEPT_PUBLIC_URL` | Dodatkowy adres |
|---|---|---|
| Używanie Kept, logowanie hasłem lub kodem jednorazowym | Tak | Tak |
| Link z e-maila lub reset hasła | Otwiera się tutaj | Otwiera się pod `KEPT_PUBLIC_URL` |
| Klucze dostępu | Tak, przez HTTPS | Nie; klucz dostępu należy do jednego adresu |
| Logowanie przez Google i OIDC | Tak | Przycisk otwiera `KEPT_PUBLIC_URL` |
| Aplikacje AI (MCP, OAuth) | Tak | Łącz je pod `KEPT_PUBLIC_URL`: `/mcp` odrzuca ten adres, a zgoda OAuth jest tu odrzucana |
| Linki, etykiety, kody QR, poczta, kanały kalendarza | Wskazują tutaj | Nadal wskazują `KEPT_PUBLIC_URL` |

- **Na każdym adresie logujesz się osobno i każdy instaluje się jako osobna aplikacja,** bo przeglądarki
  trzymają ciasteczka i dane offline osobno dla każdego adresu. Wylogowanie na jednym nie wylogowuje
  z drugiego; **Wyloguj ze wszystkich urządzeń** kończy oba. Powiadomienia push, tam gdzie HTTPS
  na nie pozwala, otwierają się pod adresem, pod którym urządzenie je włączyło. Dwa porty na jednej nazwie
  hosta mają wspólne ciasteczka: przeglądarki nie rozdzielają ich według portu.
- **Link z e-maila** zamówiony pod dodatkowym adresem otwiera się pod `KEPT_PUBLIC_URL` i tam Cię loguje,
  a nie tam, gdzie o niego proszono. Reset hasła ustawia hasło tam; potem zaloguj się pod adresem, którego
  używasz. Jeśli `KEPT_PUBLIC_URL` jest nieosiągalny z miejsca, w którym jesteś, użyj hasła.
- **Klucze dostępu:** dodawaj je i używaj ich pod `KEPT_PUBLIC_URL`. Dodatkowy adres proponuje hasło lub
  link z e-maila i wyjaśnia dlaczego.
- **Dokładne adresy:** schemat, host i port, porównywane w całości. `http://kept.lan` to nie
  `http://kept.lan:8080`, a `kept.lan.example.com` to nie `kept.lan`. Symbol wieloznaczny, ścieżka, login
  albo mieszanie `http` i `https` zatrzymuje Kept przy starcie z komunikatem, co jest nie tak. Pusta
  wartość działa tak samo jak jej brak.
- **Nagłówki przekazywania:** `Host` i `X-Forwarded-*` nie mają tu znaczenia, więc proxy nie doda adresu
  przez przypadek ani go nie odbierze. Skieruj proxy na Kept dla każdego adresu z listy.

**Koszt:** strona serwowana pod adresem z listy liczy się jako sam Kept i może użyć logowania osoby,
która ją tam otworzy. Dlatego wpisuj tylko adresy prowadzące do tego Kept, na nazwach i IP, które
kontrolujesz.

## Dodaj HTTPS: najpierw Tailscale

Najmniej pracy dla domowników: zainstaluj Tailscale na maszynie z Kept i na każdym telefonie
i komputerze, który z niego korzysta, włącz certyfikaty HTTPS dla swojego tailnetu i serwuj Kept poleceniem

```sh
tailscale serve --bg 8080
```

Kept jest wtedy pod `https://<machine>.<tailnet>.ts.net`, z certyfikatem, któremu każde urządzenie już
ufa, w domu i poza nim. Ustaw `KEPT_PUBLIC_URL` na ten adres i uruchom Kept ponownie. Więcej w
[HTTPS dla Kept](/pl/install/https/#tailscale).

## Dodaj HTTPS: Caddy z własnym urzędem certyfikacji

Bez Tailscale i bez publicznej domeny Caddy może sam podpisać certyfikat dla nazwy w sieci domowej
(`tls internal`). To działa, ale nie jest szybkie: **każdemu urządzeniu, które otwiera Kept, trzeba
kazać ufać certyfikatowi głównemu Caddy**, jednemu po drugim, dla każdej osoby w domu. Dopóki urządzenie
mu nie ufa, przeglądarka pokazuje ostrzeżenie o bezpieczeństwie.

1. Wybierz nazwę, którą każde urządzenie rozwiąże na adres tej maszyny, np. `kept.home.arpa` (wpis DNS
   w routerze albo wpis w pliku hosts na każdym urządzeniu).
2. Ustaw ją w `.env`:

   ```sh
   KEPT_DOMAIN=kept.home.arpa
   KEPT_PUBLIC_URL=https://kept.home.arpa
   ```

3. Caddy jest w `compose.full.yaml`: pobierz go oraz `docker/caddy/Caddyfile` i ustaw
   `COMPOSE_FILE=compose.full.yaml` w `.env`, jak w
   [HTTPS dla Kept](/pl/install/https/#profil-caddy-w-compose). Potem dodaj `tls internal` do
   Caddyfile:

   ```caddy
   {$KEPT_DOMAIN} {
   	tls internal
   	encode zstd gzip
   	reverse_proxy kept:8080
   }
   ```

4. Uruchom Caddy i skopiuj jego certyfikat główny z jego wolumenu danych:

   ```sh
   docker compose --profile https up -d
   docker compose cp caddy:/data/caddy/pki/authorities/local/root.crt ./kept-root.crt
   ```

5. Zainstaluj `kept-root.crt` na każdym urządzeniu i zaufaj mu:
   - **iPhone i iPad:** wyślij plik na urządzenie (AirDrop lub e-mail), zainstaluj profil w
     Ustawienia → Ogólne → VPN i zarządzanie urządzeniami, a potem włącz dla niego pełne zaufanie w
     Ustawienia → Ogólne → To urządzenie → Ustawienia zaufania certyfikatów.
   - **Android:** w ustawieniach zabezpieczeń zainstaluj go jako certyfikat CA (nazwa menu zależy
     od producenta). Niektóre aplikacje ignorują certyfikaty zainstalowane przez użytkownika.
   - **Komputery:** dodaj go do zaufanych certyfikatów systemu (Pęk kluczy na Macu, menedżer
     certyfikatów w Windows, magazyn CA dystrybucji w Linuksie). Firefox może mieć
     własną listę.

Certyfikat główny Caddy jest ważny dziesięć lat; certyfikaty, które nim podpisuje, odnawiają się same.
Klucz prywatny certyfikatu głównego zostaje w wolumenie `caddy-data`: każdy, kto go skopiuje, może
podpisać dowolną nazwę, której ufają teraz Twoje urządzenia, więc chroń ten wolumen jak hasło.
[mkcert](/pl/install/https/#certyfikat-któremu-ufają-tylko-twoje-urządzenia) to ten sam pomysł w innym
narzędziu.

## Otwieranie Kept pod właściwym adresem

Otwieraj Kept pod adresem z `KEPT_PUBLIC_URL`. Gdy otworzysz go pod innym (np. pod adresem IP maszyny,
podczas gdy URL wskazuje `kept.home.arpa`), ekran logowania pokaże, pod jaki adres skonfigurowano ten
Kept, z linkiem do niego.
