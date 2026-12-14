---
title: Typowe problemy
description: "Logowanie, synchronizacja, aparat, etykiety, AI i praca offline: co widzisz i co zrobić."
---

Problemy, na które możesz trafić, używając Kept. Problemy z działaniem serwera opisuje strona
[Rozwiązywanie problemów](/pl/admin/troubleshooting/).

## Logowanie

### Nie pamiętam hasła

Na stronie logowania wpisz swój adres e-mail i wybierz **Nie pamiętasz hasła?**. Kept wyśle link do
ustawienia nowego hasła; działa raz, przez godzinę. Nic nie przyszło: sprawdź spam albo zapytaj
osobę, która zarządza Twoim Kept, czy e-mail jest skonfigurowany. Bez e-maila administrator serwera
może wydać jednorazowy link do resetu na serwerze poleceniem `kept admin reset-password`
([CLI](/pl/admin/cli/)).

Konto zarządzane (nazwa użytkownika, bez e-maila) dostaje zamiast tego nowy jednorazowy kod od
osoby, która je utworzyła, albo od właściciela lokalizacji
([osoby bez e-maila](/pl/users/first-run/#osoby-bez-e-maila)).

### Link do logowania nie działa

Link z **Wyślij mi link do logowania** działa raz, przez 15 minut: poproś o nowy. Link wysłany,
zanim Twój Kept zaktualizowano do wersji 1.14.0, w ogóle już nie działa, podobnie jak logowanie
przez Google lub OIDC rozpoczęte przed aktualizacją
([aktualizacje](/pl/admin/upgrades/#linki-do-logowania-1140)).

### Mój klucz dostępu nie działa

- **Klucze dostępu wymagają HTTPS.** Pod zwykłym adresem `http://` przeglądarka żadnego nie
  proponuje ([Kept w sieci domowej](/pl/install/home-network/)).
- **Klucz dostępu jest na urządzeniu, które go utworzyło**, albo w Twoim menedżerze haseł, gdy jest
  synchronizowany. Na innym urządzeniu zaloguj się w inny sposób (hasłem albo przez **Wyślij mi
  link do logowania**), a potem dodaj tam klucz dostępu w sekcji **Ustawienia → Logowanie i
  bezpieczeństwo**.
- **„Tym kluczem dostępu nie można zalogować się na to konto”**: przeglądarka zaproponowała coś
  innego, np. blokadę aplikacji na urządzeniu, która nie może Cię zalogować. Zaloguj się w inny
  sposób.

Więcej w sekcji [Logowanie i bezpieczeństwo](/pl/users/sign-in-security/).

### Zgubiony telefon albo kody zapasowe

Kod zapasowy to drugi krok po haśle, zamiast 6-cyfrowego kodu z aplikacji uwierzytelniającej.
Każdy działa raz.

- **Któreś urządzenie jest nadal zalogowane:** **Ustawienia → Logowanie i bezpieczeństwo**. **Nowe kody
  zapasowe** tworzy dziesięć nowych (stare przestają działać); **Skonfiguruj ponownie** przenosi
  uwierzytelnianie dwuskładnikowe na nowy telefon.
- **Nie możesz się zalogować i nie masz kodów zapasowych:** poproś administratora serwera.
  **Zresetuj uwierzytelnianie dwuskładnikowe** w sekcji **Administrator serwera → Użytkownicy**
  wyłącza Twoją aplikację uwierzytelniającą i kody zapasowe, a przy następnym logowaniu
  konfigurujesz uwierzytelnianie dwuskładnikowe od nowa.

### „Twoje konto zostanie usunięte …”

Konto, którego usunięcie zostało zlecone, czeka 30 dni; do tego czasu nic innego w Kept się nie otwiera.
**Zachowaj moje konto** zatrzymuje usuwanie i przywraca konto w niezmienionym stanie. Zobacz
[pytania i odpowiedzi](/pl/users/faq/#jak-usunąć-konto).

## Synchronizacja

### Przedmioty dodane na telefonie się nie pokazują

Dodany przedmiot najpierw zapisuje się na telefonie i zostaje wysłany, gdy telefon się synchronizuje.

- **Na iPhonie kolejka przesuwa się tylko wtedy, gdy Kept jest otwarty.** Wiersz pod nagłówkiem
  mówi **Zostaw Kept otwarty do końca synchronizacji** i podaje liczbę: zostaw Kept na chwilę na
  ekranie, gdy jesteś online.
- **Bez nazwy** dodany przedmiot czeka w sekcji **Odebrane**. **Zdjęcia do przejrzenia** na ekranie
  **Start** je pokazuje.

### Wyszukiwanie mówi „Na tym telefonie, stan z ostatniej synchronizacji”

Odpowiedź pochodzi z kopii na telefonie, bo jesteś offline. Połącz się ponownie, a potem przeciągnij
w dół, żeby odświeżyć.

### Zmiana wprowadzona offline nie została zastosowana

Jeśli ktoś inny przeniósł do kosza, przeniósł albo usunął przedmiot, gdy Twoje urządzenie było offline, Twoja zmiana
w nim przepada, a wiersz to mówi, z przyciskiem **Przywróć**, żeby spróbować jeszcze raz. Inne
zmiany, które wymagają decyzji, trafiają do sekcji **Odebrane**. Zobacz
[synchronizacja, tak jak ją widzisz](/pl/users/phone-app/#synchronizacja-tak-jak-ją-widzisz).

### Synchronizacja chyba utknęła

- Przeciągnij w dół, żeby odświeżyć, albo zamknij Kept i otwórz go ponownie.
- **Zaktualizuj Kept, aby dokończyć synchronizację**: serwer jest nowszy niż aplikacja. Wczytaj ją
  ponownie; kolejka zostaje zachowana.
- Nadal stoi: **Ustawienia → Diagnostyka** sprawdza obsługę offline i miejsce na dane oraz kopiuje
  raport. Wyślij go osobie, która zarządza Twoim Kept.

## Aparat i dodawanie

### Aparat się nie otwiera

Telefony pozwalają na aparat tylko pod adresem HTTPS. Przez zwykłe `http://` dodawanie przechodzi
na wybieranie plików. Instalacja Kept, praca offline i powiadomienia push też wymagają HTTPS. Co
działa przez zwykłe HTTP i dwa sposoby na HTTPS w domu: [Kept w sieci domowej](/pl/install/home-network/).

Jeśli masz HTTPS, a aparat nadal jest zablokowany, Kept mówi, jak na niego zezwolić w przeglądarce.

### AI nie nazwało przedmiotu

Bez AI dodane przedmioty czekają na nazwę w Odebranych: nadaj im ją tam albo zobacz [AI](#ai) niżej.

### AI nadało złą nazwę

To, co wypełnia AI, jest propozycją. Otwórz przedmiot i popraw nazwę, markę, model lub typ.

## Etykiety

### Etykieta się nie skanuje

Upewnij się, że etykieta jest płaska i dobrze oświetlona, i wyczyść obiektyw aparatu. **Wpisz kod**
przyjmuje sześć znaków wydrukowanych pod kodem QR, z myślnikiem lub bez. Zużytą etykietę można
wydrukować ponownie z tym samym kodem ([Krótkie identyfikatory i etykiety](/pl/users/short-ids/)).
Etykieta na wąskiej taśmie z drukarki etykiet nie ma kodu QR: skieruj **Skanuj** na wydrukowany
krótki identyfikator albo go wpisz
([skanowanie kodu bez kodu QR](/pl/users/short-ids/#skanowanie-etykiety-bez-kodu-qr)).

Jeśli **Skanuj** mówi **Kept nie może tu skanować**, bo skaner się nie uruchomił, stuknij **Spróbuj
ponownie**: aparat i skaner uruchomią się od nowa, bez zamykania aplikacji.

Jeśli mała etykieta nie chce się wyostrzyć, stuknij **Przełącz aparat** na ekranie **Skanuj**:
niektóre telefony najpierw otwierają aparat ultraszerokokątny, który nie ostrzy tak blisko. Telefon
zapamiętuje wybrany aparat ([skanowanie](/pl/users/short-ids/#skanowanie)).

## AI

### „Oczekiwanie na dostawcę AI”

Dla tej lokalizacji nie połączono żadnego dostawcy. Pracę w lokalizacji opłaca klucz jej
właściciela, więc to właściciel łączy dostawcę w sekcji **Ustawienia → AI** albo administrator
serwera ustawia go dla całego serwera w sekcji **Administracja → AI**. Członkowie i przeglądający nie
mogą połączyć dostawcy dla cudzej lokalizacji: wiersz mówi, żeby poprosić administratora. Zobacz
[Dostawcy AI](/pl/users/ai-providers/#gdzie-trafia-klucz).

### AI jest wyłączone w jednej lokalizacji

Wyłączył je właściciel lub administrator: **Ustawienia lokalizacji → Co śledzić**, w części **AI w
tej lokalizacji**, przełącznik **Dodawanie z AI i asystent**. Po ponownym włączeniu AI wraca w tej
lokalizacji.

### „AI wstrzymane”

Osiągnięto miesięczny limit albo ktoś wybrał **Wstrzymaj AI**. Dodane przedmioty nadal się
zapisują; nadawanie nazw czeka i wznawia się razem z AI. Osoba, która ustawiła limit, widzi **Wznów
teraz**. Limity są w sekcji **Ustawienia → AI → Zaawansowane → Limity**
([limity i wstrzymywanie](/pl/users/ai-providers/#limity-i-wstrzymywanie)).

### AI kosztuje za dużo

Ustaw miesięczny limit w sekcji **Ustawienia → AI → Zaawansowane → Limity**, wybierz tańszy model
w sekcji **Zaawansowane → Modele** albo uruchom model lokalny przez [Ollama](/pl/admin/ollama/).

## Offline

### Coś nie działa offline

Praca offline wymaga Kept zainstalowanego z adresu HTTPS. Przeglądanie, wyszukiwanie i dodawanie
działają bez połączenia; edycja szczegółów, asystent, raporty, mapa, graf i wszystko, co dotyczy
pieniędzy, wymagają połączenia.
Pełna lista: [co działa offline](/pl/users/phone-app/#co-działa-offline).

## Gdzie szukać pomocy

- **Pytania i pomysły:** [Discussions](https://github.com/keptinventory/kept/discussions)
- **Błąd:** [zgłoszenie](https://github.com/keptinventory/kept/issues/new/choose) z opisem
  kroków i tego, co się pokazało
- **Pomoc na Discordzie:** [serwer Kept](https://discord.gg/g4WCXPfuNv), kanał #help: jeden problem
  na wpis, Twoja wersja Kept i sposób uruchomienia (Docker Compose, Kubernetes), co się stało oraz
  logi z zamazanymi sekretami i danymi osobowymi
- **Problem z bezpieczeństwem:** prywatnie, nigdy w publicznym zgłoszeniu
  ([SECURITY.md](https://github.com/keptinventory/kept/blob/main/SECURITY.md))
