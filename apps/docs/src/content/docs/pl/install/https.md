---
title: Przełącz Kept na HTTPS
description: Dlaczego Kept chce HTTPS i jak go uzyskać – Caddy z compose.full.yaml, Tailscale, NetBird, Twingate, Cloudflare Tunnel albo własne proxy.
sidebar:
  order: 2
---

Kept działa przez zwykłe HTTP, ale telefon uznaje adres po zwykłym HTTP za niebezpieczny i kilka
rzeczy przestaje działać:

- **aparat** (Kept pokazuje wtedy wybór pliku),
- **instalacja Kept** na ekranie początkowym i praca offline z tej ikony,
- **powiadomienia push**,
- **położenie**.

`localhost` uchodzi za bezpieczny, adres w sieci lokalnej po HTTP – nie. Gdy `KEPT_PUBLIC_URL`
zaczyna się od `https:`, Kept oznacza też swoje ciasteczka jako `Secure` i wysyła HSTS;
`KEPT_HSTS=off` je wycofuje, gdy pod tą samą nazwą hosta działają usługi na zwykłym http
([HSTS](/pl/install/reverse-proxy/#hsts)).

Niektórych rzeczy Kept w ogóle nie zrobi, dopóki `KEPT_PUBLIC_URL` zaczyna się od `http:`, nawet na
`localhost`, bo ujawniają albo zmieniają coś tajnego: pokazania tajnej wartości, eksportu z tajnymi
wartościami, odczytania tajnych wartości z eksportu przy imporcie, utworzenia tokenu dostępu w przeglądarce,
połączenia aplikacji przez OAuth, pobrania zestawu odzyskiwania ani zmiany czy testu ustawień kopii
zapasowych. Eksport bez tajnych wartości działa, import bez nich też. Sesje przez HTTP są też
krótsze. Dopóki Kept działa przez HTTP, lista „Pierwsze kroki” na ekranie Start stawia „Przełącz
Kept na HTTPS” na pierwszym miejscu, aż administrator wybierze „Zostaję w sieci domowej”. Wszystko,
co działa przez zwykłe HTTP, w jednej tabeli: [Kept w sieci domowej](/pl/install/home-network/).

Którąkolwiek drogę wybierzesz, ustaw `KEPT_PUBLIC_URL` na adres `https://`, który ludzie będą
otwierać, i uruchom Kept ponownie.

## Profil Caddy w Compose

Dla domeny, która wskazuje na tę maszynę, z portami 80 i 443 dostępnymi z internetu (przez nie
Caddy potwierdza domenę w Let's Encrypt lub ZeroSSL). Caddy jest w `compose.full.yaml`, nie w
`compose.yaml` ([Caddy i Ollama](/pl/install/compose/#caddy-i-ollama)):

```sh
# in .env
COMPOSE_FILE=compose.full.yaml
KEPT_DOMAIN=kept.example.org
KEPT_PUBLIC_URL=https://kept.example.org
```

Caddy czyta `docker/caddy/Caddyfile` leżący obok pliku Compose. Kopia repozytorium ma oba pliki;
instalacja bez niej pobiera je raz:

```sh
curl -fsSLO https://raw.githubusercontent.com/keptinventory/kept/v1.14.16/compose.full.yaml
mkdir -p docker/caddy
curl -fsSLo docker/caddy/Caddyfile https://raw.githubusercontent.com/keptinventory/kept/v1.14.16/docker/caddy/Caddyfile
docker compose --profile https up -d
```

Bez tego pliku `docker compose --profile https up -d` zatrzymuje się z błędem „bind source path does
not exist”. Zamiast Caddy zadziała każde inne proxy; przekazuje ruch do portu Kept, jak w sekcjach
poniżej.

Caddy zdobywa i odnawia certyfikat oraz przekazuje cały ruch do Kept. Compose daje Caddy stały adres
w jego własnej sieci i przekazuje ten adres do Kept jako `KEPT_TRUSTED_PROXIES`, więc Kept wierzy
nagłówkowi `X-Forwarded-For` od Caddy i od nikogo innego. Zwykłe HTTP możesz wtedy wystawić tylko na
loopbacku: `KEPT_HTTP_PORT=127.0.0.1:8080`.

Jeśli `172.29.72.0/24` koliduje z Twoją siecią lokalną, zmień w `compose.full.yaml` naraz podsieć
sieci, jej `ip_range`, `ipv4_address` Caddy i `KEPT_TRUSTED_PROXIES`.

## Tailscale

Dla Kept, do którego docierają tylko Twoje urządzenia, bez żadnego portu otwartego na internet: na
maszynie z Kept, z włączonymi certyfikatami HTTPS dla Twojego tailnetu,

```sh
tailscale serve --bg 8080
```

udostępnia Kept pod `https://<machine>.<tailnet>.ts.net` z prawdziwym certyfikatem, każdemu
urządzeniu w tailnecie. Ustaw `KEPT_PUBLIC_URL` na ten adres.

Proxy Tailscale działa na tej samej maszynie i łączy się z Kept z `127.0.0.1`; Kept widzi każde
żądanie jako pochodzące stamtąd, chyba że mu zaufasz. Na serwerze dla jednego gospodarstwa domowego
ma to znaczenie tylko dla [blokady konfiguracji](/pl/install/reverse-proxy/#blokada-konfiguracji).

## NetBird

Reverse proxy NetBird daje portowi peera publiczny adres `https://` z certyfikatem:

```sh
netbird expose 8080
```

Polecenie wypisuje adres. Ustaw na niego `KEPT_PUBLIC_URL` (albo na własną domenę, z
`--with-custom-domain kept.example.org`, najpierw skonfigurowaną w NetBird). Adres jest publiczny,
chyba że w panelu wybierzesz dla usługi **NetBird-Only Access**, co ogranicza go do Twoich peerów.
Najpierw administrator konta włącza **Peer Expose** w Settings → Clients.

## Twingate

Twingate udostępnia Kept Twoim urządzeniom bez otwierania portu, ale o certyfikat dbasz samodzielnie: daj
Kept nazwę hosta w swojej domenie (`kept.example.org`), zdobądź dla niej certyfikat przez wyzwanie
DNS (potrafią to Caddy, Traefik i cert-manager) i dodaj tę nazwę hosta jako zasób Twingate. Ustaw
`KEPT_PUBLIC_URL` na `https://kept.example.org`.

## Cloudflare Tunnel

Dla publicznego adresu bez otwartego portu. Cloudflare serwuje nazwę hosta przez HTTPS i przekazuje
ruch do Kept przez `cloudflared`:

```sh
cloudflared tunnel login
cloudflared tunnel create kept
cloudflared tunnel route dns kept kept.example.org
cloudflared tunnel run kept
```

z plikiem `~/.cloudflared/config.yml`:

```yaml
tunnel: kept
credentials-file: <home>/.cloudflared/<tunnel id>.json
ingress:
  - hostname: kept.example.org
    service: http://localhost:8080
  - service: http_status:404
```

Ustaw `KEPT_PUBLIC_URL` na `https://kept.example.org`. Cloudflare Access może postawić przed nim
logowanie. Publicznego adresu potrzebuje też aplikacja webowa, taka jak claude.ai, żeby
[połączyć się z serwerem MCP Kept](/pl/users/mcp-clients/#połącz-jako-konektor-oauth).

`cloudflared`, tak jak inne tunele tutaj, łączy się z Kept z tej samej maszyny; zaufaj mu jak w
[Za reverse proxy](/pl/install/reverse-proxy/#ufaj-proxy-i-tylko-proxy).

## Własne reverse proxy

Zadziała każde proxy, które kończy TLS i przekazuje ruch do portu 8080. W
[Za reverse proxy](/pl/install/reverse-proxy/) znajdziesz trzy ustawienia, które mają znaczenie.

## Certyfikat, któremu ufają tylko Twoje urządzenia

W sieci lokalnej bez domeny mkcert może wystawić certyfikat dla adresu maszyny, serwowany przez
dowolne proxy TLS. Każdy telefon musi wtedy ufać certyfikatowi głównemu mkcert; na iPhonie oznacza
to zainstalowanie go jako profilu i włączenie pełnego zaufania w Ustawienia → Ogólne → To
urządzenie → Ustawienia zaufania certyfikatów. Tailscale to zwykle mniej pracy.
