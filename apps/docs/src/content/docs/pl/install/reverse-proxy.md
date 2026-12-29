---
title: Za reverse proxy
description: Ustawienia, które mają znaczenie, gdy Kept stoi za nginx, Traefikiem, Caddy lub innym proxy – zaufane adresy, rozmiar przesyłanych plików, wybór nazwy hosta, błąd adresu i HSTS.
sidebar:
  order: 3
---

Kept nasłuchuje na porcie 8080 i mówi zwykłym HTTP; TLS kończy proxy przed nim. Skieruj proxy na
port 8080, ustaw `KEPT_PUBLIC_URL` na adres, który ludzie otwierają, i sprawdź poniższe rzeczy.
[Profil Caddy](/pl/install/https/#profil-caddy-w-compose) z Compose załatwia już pierwsze trzy.

## Ufaj proxy i tylko proxy

Kept ogranicza liczbę prób logowania, kodów konfiguracji i innych wrażliwych żądań **osobno dla
każdego adresu klienta**. Za proxy adres klienta przychodzi w `X-Forwarded-For`, a ten nagłówek
każdy może sam wpisać. Kept wierzy mu tylko od adresów z `KEPT_TRUSTED_PROXIES`:

```sh
KEPT_TRUSTED_PROXIES=10.0.0.5            # one proxy
KEPT_TRUSTED_PROXIES=10.0.0.5,10.0.1.0/24  # several, or a range
```

Kept czyta `X-Forwarded-For` od prawej i zatrzymuje się na pierwszym adresie, któremu nie ufa: to
jest klient. Gdy zmienna jest pusta (domyślnie), klientem jest adres gniazda. Wpisz adres proxy
taki, jaki widzi Kept (w sieci Dockera adres kontenera proxy, nie hosta), i nic, z czego obcy
mógłby wysyłać żądania.

W Compose wpisz go do `.env` obok `compose.yaml`. Przed 1.14.5 `compose.yaml` ustawiał własną
wartość i linia w `.env` nigdy nie docierała do Kept; w tych wersjach ustaw ją dla usługi `kept` w
`compose.override.yaml`. Z Caddy z `compose.full.yaml` zostaw ją pustą (adres Caddy jest domyślny)
albo zostaw `172.29.72.200` na liście.

### Blokada konfiguracji

Błędne kody konfiguracji blokują na jakiś czas adres, z którego przyszły, a wiele błędnych kodów
blokuje cały serwer. Jeśli proxy nie ma w `KEPT_TRUSTED_PROXIES`, wszyscy odwiedzający mają adres
proxy, więc próby jednej osoby blokują wszystkich. `kept admin setup-code` wydaje nowy kod i zdejmuje
blokadę całego serwera, ale nie blokadę adresu: ta mija sama.

## Przepuść przesyłane pliki

Proxy musi przyjąć treść żądania co najmniej tak dużą jak Kept i nie powinno bez potrzeby buforować
przesyłanych plików:

| Przesyłany plik | Limit Kept |
|---|---|
| Zdjęcie, paragon lub dokument | `KEPT_MAX_FILE_MB`, domyślnie 25 MB; przesyłany strumieniowo, a za duży odrzucany z kodem 413, zanim zostanie odczytany |
| Import CSV | 8 MB |

Domyślny limit większości proxy jest mniejszy (na przykład `client_max_body_size` w nginx); podnieś
go co najmniej do `KEPT_MAX_FILE_MB`. Limity czasu powinny pozwolić przesłać duży plik przez wolne
połączenie w telefonie.

## Daj Kept własną nazwę hosta

Serwuj Kept pod nazwą hosta, której domena nadrzędna nie ma stron poza Twoją kontrolą, albo we
własnej domenie. Przez HTTPS ciasteczko sesji Kept ma prefiks `__Secure-`, który nadal pozwala
stronie w **sąsiedniej** subdomenie (`other.example.org` obok `kept.example.org`) ustawić
ciasteczko dla `example.org`, a przeglądarki wysyłają je też do Kept. Sąsiad prowadzony przez kogoś
innego mógłby to wykorzystać do podrzucenia sesji (session fixation). Twoje własne usługi w
sąsiednich subdomenach nie są problemem.

## „Ten serwer Kept jest skonfigurowany pod adresem …”

Aplikacja pokazuje „Ten serwer Kept jest skonfigurowany pod adresem *adres*. Otwórz go tam.”, gdy
otworzysz ją pod innym adresem niż `KEPT_PUBLIC_URL`.

- **Dlaczego:** Kept przyjmuje zapisy tylko z adresu w `KEPT_PUBLIC_URL`, według nagłówka `Origin`
  przeglądarki: schemat, host i port, co do znaku. Proxy nie ma tu nic do rzeczy; jego własny adres
  i nagłówki `X-Forwarded-*` tego nie zmieniają.
- **Rozwiązanie:** ustaw `KEPT_PUBLIC_URL` dokładnie na adres, który ludzie otwierają
  (`https://kept.example.org`, a nie adres upstream proxy `http://kept:8080`), i uruchom Kept
  ponownie.
- **Więcej niż jeden adres:** `KEPT_EXTRA_ADDRESSES` wymienia pozostałe, a każdy z nich też musi
  prowadzić do Kept przez Twoje proxy ([Więcej niż jeden adres](/pl/install/home-network/#więcej-niż-jeden-adres)).

Więcej w [Rozwiązywaniu problemów](/pl/admin/troubleshooting/#ten-serwer-kept-jest-skonfigurowany-pod-adresem--lub-the-request-did-not-come-from-this-site).

## HSTS

Gdy `KEPT_PUBLIC_URL` zaczyna się od `https:`, Kept wysyła
`Strict-Transport-Security: max-age=31536000`: przeglądarki otwierają wtedy tę nazwę hosta tylko
przez https, przez rok. Przez `http:` nie wysyła nic.

- **Cała nazwa hosta, każdy port:** przeglądarka stosuje politykę do nazwy hosta, nie do portu
  Kept. Usługa na zwykłym http pod tą samą nazwą, na przykład `http://server.lan:8081` obok Kept na
  `https://server.lan`, zostaje wtedy przełączona na https i przestaje się ładować. Przeglądarki
  ignorują HSTS z adresu IP.
- **Wyłączenie:** ustaw `KEPT_HSTS=off`, gdy inne usługi na zwykłym http dzielą nazwę hosta z Kept,
  i uruchom ponownie. Kept wysyła wtedy `max-age=0`, więc przeglądarka, która zapisała politykę,
  zapomni ją przy następnej wizycie w Kept przez https. Samo pominięcie nagłówka by jej nie usunęło.
- **Twoje proxy:** jeśli dodaje własny nagłówek `Strict-Transport-Security`, wyłącz go też tam.
- **Domeny z listy preload:** w domenie najwyższego poziomu z listy HSTS preload przeglądarek, takiej
  jak `.dev` czy `.app`, każda nazwa działa tylko przez https, cokolwiek wysyła Kept.

### Ręczne usuwanie zapisanej polityki

Gdy Kept nie jest już dostępny przez https, `max-age=0` nie dotrze do przeglądarki. Usuń nazwę hosta
w każdej przeglądarce, która ją odwiedziła:

- **Chrome, Edge i inne przeglądarki oparte na Chromium:** otwórz `chrome://net-internals/#hsts` (w
  Edge `edge://net-internals/#hsts`), wpisz nazwę hosta w sekcji **Delete domain security
  policies** i kliknij **Delete**.
- **Firefox:** Historia → Zarządzaj historią, znajdź stronę, kliknij ją prawym przyciskiem i wybierz
  **Zapomnij o tej witrynie**. Usuwa to też jej historię, ciasteczka i zapisane dane logowania.
- **Safari na Macu:** nie ma strony do HSTS. Usuń dane witryny (Ustawienia → Prywatność → Zarządzaj
  danymi witryn, zaznacz ją, **Usuń**); jeśli zwykłe http nadal zamienia się w https, wyczyść też
  historię (Historia → Wyczyść historię).
- **Safari na iPhonie lub iPadzie:** Ustawienia → Aplikacje → Safari (przed iOS 18: Ustawienia →
  Safari) → Zaawansowane → Dane witryn, znajdź stronę i usuń ją; jeśli to nie wystarczy, stuknij
  **Wyczyść historię i dane witryn** na stronie Safari.
