---
title: Logowanie i bezpieczeństwo
description: Klucze dostępu i aplikacja uwierzytelniająca w Ustawieniach, kody zapasowe, ponowna konfiguracja aplikacji, jej wyłączanie, czego Kept odmawia i dlaczego, oraz czemu blokada aplikacji nie jest kluczem dostępu.
---

W sekcji **Ustawienia → Logowanie i bezpieczeństwo** są sposoby logowania na Twoje konto oprócz
hasła: klucze dostępu i uwierzytelnianie dwuskładnikowe przez aplikację uwierzytelniającą.

## Potwierdź, że to Ty

Każda zmiana na tej stronie najpierw prosi o potwierdzenie:

- konto z hasłem: **Twoje hasło**;
- konto bez hasła (tylko klucz dostępu, link e-mail lub Google): **logowanie w ciągu ostatnich
  dziesięciu minut**. Jeśli było wcześniej, okno proponuje **Zaloguj się ponownie**.

Dodanie klucza dostępu na koncie z hasłem też prosi o hasło, a na każdym koncie wymaga logowania
w ciągu ostatnich dziesięciu minut – wtedy przeglądarka pokazuje własne okno klucza dostępu.
Włączenie lub wyłączenie uwierzytelniania dwuskładnikowego nie liczy się jako ponowne logowanie.

Odłączenie Google lub logowania OIDC w sekcji **Sposoby logowania** prosi o potwierdzenie w ten
sam sposób.

Każda zmiana poza zmianą nazwy klucza dostępu wylogowuje wszystkie inne urządzenia. Kept wysyła Ci
e-mail, gdy klucz dostępu zostanie dodany lub usunięty, gdy zewnętrzne logowanie zostanie odłączone,
gdy uwierzytelnianie dwuskładnikowe zostanie włączone, skonfigurowane ponownie lub wyłączone, i gdy
powstaną nowe kody zapasowe. Wysyła też e-mail za każdym razem, gdy logujesz się kodem zapasowym:
z godziną, urządzeniem, liczbą pozostałych kodów i tym, co zrobić, jeśli to nie Ty.
Konta zarządzane (nazwa użytkownika, bez adresu e-mail) nie dostają wiadomości.

## Klucze dostępu

Klucz dostępu loguje Cię przez Face ID, odcisk palca lub blokadę ekranu telefonu, bez wpisywania
hasła. Kept nigdy go nie widzi: zostaje na urządzeniu albo w Twoim menedżerze haseł. Należy do
jednego adresu: jeśli Twój Kept ma [więcej niż jeden](/pl/install/home-network/#więcej-niż-jeden-adres),
dodawaj go i używaj go pod adresem głównym.

| | |
|---|---|
| **Dodaj klucz dostępu** | Nadaj mu nazwę (Kept podpowiada urządzenie: „Mac”, „iPhone”), a potem odpowiedz w oknie przeglądarki. Zamknięcie tego okna niczego nie zmienia. |
| **Zsynchronizowano** | Twój menedżer haseł lub system przechowuje go też na innych Twoich urządzeniach. |
| **Tylko na tym urządzeniu** | Jest tylko na tym jednym urządzeniu lub kluczu sprzętowym. |
| **Zmień nazwę** | Nazwa należy do Ciebie, do 64 znaków. |
| **Usuń** | Klucz przestaje Cię logować. Usuń go też na urządzeniu, jeśli nie chcesz go tam dłużej. |

Każdy klucz dostępu dodany przez Kept sprawdza, że to Ty (Face ID, odcisk palca lub PIN), więc
logowanie kluczem dostępu samo liczy się jako uwierzytelnianie dwuskładnikowe, także w
lokalizacjach, które go wymagają.

## Aplikacja uwierzytelniająca

Uwierzytelnianie dwuskładnikowe przez aplikację taką jak 1Password, Google Authenticator czy Aegis:
po haśle, linku e-mail lub Google logowanie prosi o jej 6-cyfrowy kod.

- **Włącz**: potwierdź, że to Ty, zeskanuj kod QR (albo wpisz klucz), wpisz jeden kod, a potem
  zapisz dziesięć kodów zapasowych. Włącza się dopiero wtedy, gdy ten kod się zgadza.
- **Pozostało kodów zapasowych: 8 z 10**: każdy kod zapasowy loguje Cię jeden raz, na wypadek gdy
  nie masz telefonu.
- **Nowe kody zapasowe**: dziesięć nowych kodów, pokazanych jeden raz. Stare przestają działać.
- **Skonfiguruj ponownie**: przy nowym telefonie albo innej aplikacji. Zeskanuj nowy kod QR i wpisz
  kod z nowej aplikacji. Dopóki tego nie zrobisz, obecna aplikacja działa dalej; zamknij okno w
  połowie, a nic się nie zmieni. Gdy skończysz, kody starej aplikacji i stare kody zapasowe
  przestają działać.
- **Wyłącz**: logowanie przestaje prosić o kod.

## Czego Kept odmawia

Tego odmawia serwer, cokolwiek pokazuje ekran:

- **Usunięcia ostatniego sposobu wejścia.** Nie da się usunąć klucza dostępu ani odłączyć Google
  lub logowania OIDC, gdy nic innego by Cię nie zalogowało: hasło, inny klucz dostępu, Google albo
  logowanie OIDC (dopóki ten Kept je oferuje) lub link e-mail (gdy ten Kept wysyła pocztę, a Twój
  adres jest potwierdzony).
- **Wyłączenia uwierzytelniania dwuskładnikowego tam, gdzie lokalizacja go wymaga.** Dopóki
  lokalizacja, do której należysz, wymaga uwierzytelniania dwuskładnikowego, a Ty nie masz klucza
  dostępu, aplikacja uwierzytelniająca zostaje włączona. Najpierw dodaj klucz dostępu. Tak samo
  zostaje Twój ostatni klucz dostępu, dopóki taka lokalizacja na nim polega, a aplikacja jest
  wyłączona.
- **Dodania klucza dostępu lub aplikacji przed potwierdzeniem adresu**, gdy ten Kept wysyła pocztę.
  Komunikat proponuje **Wyślij mi link do logowania**. Otwórz link w tej samej przeglądarce, zanim
  się z niej wylogujesz: tylko potwierdza adres, a Twoje hasło, klucze dostępu i sesje zostają.
  Link otwarty gdziekolwiek indziej (w innej przeglądarce lub na innym urządzeniu albo po
  wylogowaniu) też potwierdza adres, ale usuwa hasło konta, klucze dostępu i inne sesje, żeby nikt,
  kto ustawił je przed właścicielem adresu, nie zachował dostępu. Potem spróbuj ponownie.

## Blokada aplikacji nie jest kluczem dostępu

**Ustawienia → To urządzenie → Odblokowuj przez Face ID lub odcisk palca** odblokowuje Kept na tym
jednym urządzeniu, gdy jest już zalogowany ([blokada aplikacji](/pl/users/phone-app/#blokada-aplikacji)).
Nie zaloguje Cię. Jeśli przeglądarka zaproponuje ją przy logowaniu, a Kept odpowie *Tym kluczem
dostępu nie można zalogować się na to konto*, zaloguj się w inny sposób, a potem dodaj tutaj
prawdziwy klucz dostępu.
