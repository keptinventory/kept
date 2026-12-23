---
title: Dostawcy AI
description: Z którymi dostawcami AI działa Kept, gdzie wpisać klucze, co wysyła i ile kosztuje każda funkcja, limity wydatków, modele lokalne i wyłączanie AI.
---

Kept działa bez AI. Podłączenie dostawcy dodaje trzy rzeczy: nadawanie nazw przedmiotom na
podstawie zdjęć oraz odczytywanie paragonów, etykiet i odczytów liczników; asystenta, który
odpowiada na pytania o Twój inwentarz; oraz, z modelem embeddingów, wyszukiwanie po znaczeniu.
Używasz własnego klucza; Kept nie ma własnej usługi AI.

## Dostawcy

| Dostawca | Zdjęcia i paragony | Asystent | Wyszukiwanie po znaczeniu |
|---|---|---|---|
| **Groq** (zalecany) | tak | tak | brak modelu embeddingów |
| **OpenAI** | tak | tak | tak |
| **Anthropic** | tak | tak | brak modelu embeddingów |
| **Google** (Gemini) | tak | tak | tak |
| **OpenRouter** | tak | tak | tak (jego modele embeddingów) |
| **Zgodny z OpenAI** (Ollama, LM Studio, …) | modele, które podasz | modele, które podasz | jeśli serwer go oferuje |

Zalecamy **Groq z `qwen/qwen3.8-27b`**: to najtańszy niezawodny wynik, jaki zmierzył Kept, około
0,004 USD za paragon (na syntetycznych obrazach testowych, 26 września 2026). Wklejenie klucza Groq
wybiera ten model, a **Dlaczego?** na stronie podaje liczby. Kept proponuje model dla każdego
dostawcy i zadania; w sekcji **Zaawansowane** możesz wybrać dowolny inny z listy dostawcy albo
wpisać dowolny identyfikator modelu.

## Gdzie trafia klucz

Klucz można wpisać w trzech miejscach; nie ma klucza dla pojedynczej lokalizacji:

| Klucz | Gdzie go ustawić | Za co płaci |
|---|---|---|
| **Klucz konta** | **Ustawienia → AI**, ustawia go właściciel konta | Każdą lokalizację, której właścicielem jest to konto |
| **Twój osobisty klucz** | **Ustawienia → AI → Osobisty klucz AI** | Twoją lokalizację Osobiste, Twoje prywatne wątki z asystentem i pytania obejmujące lokalizacje różnych właścicieli. Gdy [Osobiste jest ukryte](/pl/users/locations/#ukrywanie-lokalizacji-osobiste), także lokalizację, której jesteś właścicielem i jedynym użytkownikiem, gdy jej konto nie ma klucza |
| **Klucz tego serwera** | **Administracja → AI**, ustawia go administrator serwera | Każdego, czyje konto nie ma własnego klucza |

Za pracę w lokalizacji (nazwanie zdjęcia, odpowiedź asystenta na jej temat) płaci **właściciel
lokalizacji**, więc członkowie „Domu rodzinnego” Alfreda korzystają z klucza Alfreda, a nie
własnego. Członkowie i przeglądający widzą wiersz tylko do odczytu z informacją, kto płaci.

**Podłączanie:** wklej klucz w polu **Wklej swój klucz**. Kept rozpoznaje dostawcę po kluczu, gdy
to możliwe (w przeciwnym razie wybierz go w sekcji **Zaawansowane**), a potem
**Zapisz i przetestuj** sprawdza, czy model odczytuje zdjęcia i daje odpowiedzi w ustalonej
strukturze, i podaje, ile kosztował test. Klucze są tylko do zapisu: Kept nigdy więcej nie pokazuje
zapisanego klucza, a **Wymień klucz** go podmienia. Przed pierwszym kluczem na serwerze
administrator serwera musi zapisać [zestaw odzyskiwania](/pl/admin/recovery-kit/): klucz jest
tajną wartością, którą Kept musi umieć odzyskać z kopii zapasowej.

**Zaawansowane** zawiera dostawcę i bazowy adres URL, model dla każdego zadania (**Modele**),
**Poziom rozumowania** (domyślnie niski), limity i ceny.

**Modele:** lista pochodzi od dostawcy i jest pobierana przy każdym otwarciu wyboru (Kept używa jej
ponownie przez dziesięć minut; **Odśwież listę** pobiera ją od nowa). Są na niej modele `:free`
z OpenRoutera, oznaczone „bezpłatny: współdzielony, może być przeciążony”: to wspólna pula, która
często odpowiada, że jest zajęta. Pod każdym wyborem pole **Własny identyfikator modelu** przyjmuje
dowolny identyfikator, u każdego dostawcy, także taki, którego nie ma na liście; potem
**Zapisz i przetestuj** go sprawdza. Gdy dostawca nie zwraca listy, zostaje wpisanie identyfikatora.

## Co korzysta z AI i ile to kosztuje

Ustawienia AI zaczynają się od sekcji **Co w Kept korzysta z AI**: po jednym wierszu na czynność
(dodane zdjęcie, paragon, etykieta, odczyt, pytanie do asystenta, wyszukiwanie, test), z liczbą
wywołań, zużytymi tokenami i kosztem według tabeli cen, a gdy już jest jakieś użycie – na podstawie
Twoich ostatnich 30 dni. W sekcji **Ten miesiąc** pasek dla każdego limitu pokazuje dotychczasowe
wydatki.

- **Dodawanie** (tryby Przedmiot, Paragon, Etykieta, Odczyt): jedno wywołanie na zdjęcie. Nazwy,
  marki, modele i typy są uzupełniane; ceny, daty, numery seryjne i odczyty czekają w Odebranych
  jako proponowane wartości do zaakceptowania. Typ to jeden z Twoich albo wbudowanych, nigdy nowy;
  gdy żaden nie pasuje, pole zostaje puste. Każdy szkic uzupełniony przez AI ma wiersz w rodzaju
  „AI, Groq, tokeny: 2,5 tys.”, a po nim koszt i informację, kto zapłacił; stuknięcie otwiera
  szczegóły wywołania, z pełnym identyfikatorem modelu. Gdy AI nic nie znajdzie na zdjęciu w trybie
  Przedmiot, strona przedmiotu i jego szkic w Odebranych pokazują „AI: na tym zdjęciu nic nie
  znaleziono”.
  Gdy odpowiedź wymienia przedmioty, ale żadnego nie da się użyć, strona przedmiotu pokazuje „Nie
  udało się odczytać tego zdjęcia: nic z odpowiedzi nie nadawało się do użycia”, a Odebrane – „Nie
  udało się odczytać tego zdjęcia (w odpowiedzi nie było nic przydatnego)”, z przyciskiem
  **Odczytaj ponownie** na stronie przedmiotu i **Spróbuj ponownie** w Odebranych.
- **Kilka przedmiotów na jednym zdjęciu** (tryb Przedmiot; Administracja → Ustawienia, domyślnie
  wyłączone): to samo jedno wywołanie nazywa do 12 przedmiotów na zdjęciu. Pierwszy uzupełnia
  szkic samego dodania i zachowuje zdjęcie; każdy kolejny staje się szkicem obok, w tym samym
  miejscu i tej samej partii, z własnym obrazkiem wyciętym ze zdjęcia, do potwierdzenia, scalenia
  albo odrzucenia w Odebranych. To, jak dobrze wycinane są obrazki, zależy od ramek zwracanych przez
  dostawcę, więc po włączeniu sprawdź kilka szkiców. Ramka jest potrzebna tylko do rozróżnienia
  kilku przedmiotów: pojedynczy przedmiot zachowuje nazwę, markę i resztę, nawet gdy jego ramka
  jest błędna. Przy kilku przedmiotach ten bez użytecznej ramki zostaje pominięty, a dostawca,
  który podaje każdą ramkę w pikselach (robią tak niektóre modele lokalne), kończy na „Nie udało
  się odczytać tego zdjęcia”.
- **Zdjęcia pomieszczenia** (tryb Pomieszczenie): jedno wywołanie na zdjęcie, wymieniające do 60
  obiektów, a przy kilku zdjęciach jedno krótkie wywołanie tylko z tekstem, które je scala. Obiekty
  stają się szkicami w pomieszczeniu, każdy z własnym obrazkiem
  ([Zdjęcia pomieszczeń](/pl/users/room-photos/)).
- **Rzuty pięter** (**Zacznij od rzutu piętra** na mapie lokalizacji): jedno wywołanie na rzut,
  odczytujące pomieszczenia, ich etykiety i wydrukowane wymiary; rozmiary i położenie Kept wylicza
  sam, a Ty sprawdzasz je, zanim cokolwiek zostanie dodane
  ([mapa lokalizacji](/pl/users/location-map/#zacznij-od-rzutu-piętra)). Arkusz pokazuje, ile
  najwięcej może zużyć odczyt, zanim zostanie wysłany: około 11 000 tokenów w Groq, szacunkowo.
- **Asystent** odpowiada na podstawie Twojego inwentarza, w zakresie Twojej roli, a każde
  narzędzie, którego użyje, dodaje wywołanie. Zmiany, które proponuje, pojawiają się jako karta
  potwierdzenia do zatwierdzenia; dla przeglądających asystent działa tylko do odczytu.
- **Słowa do wyszukiwania po imporcie**: import może zaproponować
  **Dodać słowa do wyszukiwania za pomocą AI?**, najpierw z szacunkiem liczby tokenów
  ([import](/pl/users/import-export/)).

Strony **Zużycie AI** wymieniają każde wywołanie: **Moje zużycie AI** dla każdego, zużycie
lokalizacji dla jej administratorów i właściciela, zużycie konta dla jego właściciela, a zużycie
serwera w Administracja → AI. Każda pokazuje sumy, tokeny według dni z podziałem na zadania,
zestawienia według zadania, osoby i lokalizacji tam, gdzie mają sens, oraz listę wywołań z
przyciskiem **Eksportuj CSV**. Wywołanie zapisuje model, tokeny, wynik i koszt, nigdy prompt,
zdjęcie, odpowiedź ani klucz.

Ceny określa **tabela cen**, którą administratorzy serwera edytują w Administracja → AI (z
przyciskiem **Wypełnij z cennika: …** dla dostawców, którzy publikują ceny). Cena zalecanego
modelu Groq jest wpisana za Ciebie. Wywołanie bez ceny jest liczone w tokenach i pokazywane z
nieznanym kosztem.

## Limity i wstrzymywanie

Nic nie ma limitu kwotowego, dopóki ktoś go nie ustawi: po pierwszym kluczu Kept proponuje
**Ustawić limit miesięczny?** z sugerowaną kwotą oraz **Bez limitu**. W sekcji **Zaawansowane**,
w części **Limity**, są:

- **Kwota na miesiąc** (w walucie, którą serwer ma włączoną) i **Tokeny na miesiąc** dla konta;
  własny limit lokalizacji w ramach limitu konta, ustawiany przez właściciela; oraz limit na osobę.
- Odczytywanie zdjęć i paragonów ma budżet 60 000 tokenów na minutę, 2 000 000 na dzień i
  20 000 000 na miesiąc na płacące konto, o ile nikt go nie zmieni.
- **Wstrzymaj AI** zatrzymuje ręcznie wszystkie wywołania, dopóki ich nie wznowisz.

Gdy limit zostanie osiągnięty, AI wstrzymuje się tylko w jego zakresie, z banerem w rodzaju
„Działanie AI jest wstrzymane do 1 paź, Dom: osiągnięto miesięczny limit wydatków”.
**Dodawane zdjęcia nadal są zapisywane; nadawanie nazw poczeka.** Nadawanie nazw wznowi się razem
z AI.
Osoba, która ustawiła limit, dostaje **Wznów teraz**, żeby go podnieść, usunąć albo zostawić
wstrzymanie. Własny limit szybkości dostawcy nie jest wstrzymaniem: wiersze postępu pokazują
„Oczekiwanie: Groq, około 20 s” i praca toczy się dalej.

**Jedno żądanie asystenta mieści się w minutowym limicie dostawcy**, gdy dostawca go poda (darmowy
plan Groq: 8000 tokenów na minutę). Każde żądanie zawiera narzędzia, których dotyczy pytanie:
zawsze wyszukiwanie przedmiotów i codzienne zmiany, a pożyczanie, harmonogramy, gwarancje,
dokumenty, pojazdy, zapasy, historię lub miejsca wtedy, gdy pytanie (albo ostatnie pytania w
wątku) o nich wspomina, w dowolnym z języków Kept; narzędzie, o które model poprosi, a które nie
zostało wysłane, zostaje wysłane w jego następnym kroku. Pierwsze pytanie przy wszystkich
włączonych modułach to około 3100 tokenów, nie licząc miejsca na odpowiedź. Jeśli żądanie nadal
jest za duże, Kept wysyła mniej narzędzi, potem prosi o krótszą odpowiedź, a potem pomija w
wysyłanych danych najstarsze wyniki narzędzi; wątek je zachowuje. Pytanie, które nadal się nie
mieści, kończy się błędem „za duże”: odpowie na nie model lub plan z wyższym limitem.

## Co jest wysyłane do dostawcy

Podsumowanie samego Kept, widoczne przy każdym dostawcy:

> Tylko kopia zdjęcia bez danych o położeniu i aparacie, nigdy oryginał. Stałe instrukcje, języki
> Twojej lokalizacji oraz nazwy Twoich typów i tagów. W przypadku asystenta: Twoje pytanie i dane z
> inwentarza, które asystent sprawdza, w zakresie Twojej roli. Nigdy żadnych pól tajnych.

Rzut piętra wysyła taką samą kopię (pierwszą stronę pliku PDF narysowaną jako obraz, z tekstem tej
strony) i żadnej nazwy Twojej lokalizacji, pomieszczenia ani piętra; tekst samego rzutu jest
wysyłany jako dane, a nic, co Kept zachowuje z odpowiedzi, nie jest nazwą, adresem ani liczbą z
rzutu poza etykietami i wymiarami pomieszczeń.

Poniżej Kept podsumowuje, co dostawca deklaruje, że robi z danymi z API (trenowanie, przechowywanie),
i linkuje do jego zasad. Serwer, który prowadzisz samodzielnie, zachowuje to, na co mu pozwolisz.

## Wyszukiwanie i embeddingi

Wyszukiwanie po słowach kluczowych działa zawsze, łącznie ze słowami do wyszukiwania, które AI
dodaje do przedmiotów w każdym z języków lokalizacji. Wyszukiwanie po znaczeniu wymaga modelu
embeddingów, który pochodzi z jednego z trzech źródeł, ustawianego przez administratora serwera
zmienną `KEPT_EMBEDDINGS` ([konfiguracja](/reference/configuration/)):

- `provider` (domyślnie): dostawca lokalizacji, gdy ma model embeddingów (OpenAI, Google,
  OpenRouter albo serwer zgodny z OpenAI). Wybierz go w **Zaawansowane → Modele → Szukaj**;
  OpenRouter nie ma domyślnego, a na liście są też darmowe. Groq i Anthropic nie mają żadnego, więc
  z nimi wyszukiwanie zostaje przy słowach kluczowych i to komunikuje. Klucz wyżej w łańcuchu z
  modelem wyszukiwania (klucz tego serwera) obejmuje lokalizację, której własny klucz go nie ma.

  Gdy klucz ma model asystenta, ale nie ma modelu wyszukiwania, a nic wyżej go nie zapewnia,
  **Ustawienia → AI** pokazuje **Wyszukiwanie dopasowuje tylko nazwy** z krokiem do wykonania:
  **Wybierz model wyszukiwania**, a dla Groq i Anthropic **Wybierz innego dostawcę**.
  Administracja → Status → Embeddingi wyszukiwania podaje liczbę lokalizacji, które wyszukują
  tylko po nazwie, bez ich nazw.

  Kept prosi OpenAI i Google o wektory po 768 liczb. Inne modele zwracają własną długość, która
  musi wynosić najwyżej 2000: model z dłuższymi wektorami nie nadaje się do wyszukiwania. Odpowiedź
  z wektorami innej długości niż żądana albo o dwóch różnych długościach zostaje odrzucona i nic
  nie jest zapisywane.
- `local`: mały model wewnątrz Kept, bez klucza i bez kosztów za wywołanie. Kept odrzuca to
  ustawienie, jeśli środowisko uruchomieniowe modelu lokalnego nie jest zainstalowane.
- `off`: tylko wyszukiwanie po słowach kluczowych.

## Modele lokalne z Ollama

Żeby wszystko zostało na Twoim sprzęcie, uruchom model w Ollama i dodaj go jako dostawcę
**Zgodny z OpenAI** z jego bazowym adresem URL; dla tego rodzaju Kept niczego nie uzupełnia, więc
modele podajesz samodzielnie. Adres w Twojej sieci prywatnej musi najpierw zostać dopuszczony przez
administratora serwera w Administracja → Ustawienia. Konfiguracja, pamięć i profil Compose:
[Ollama](/pl/admin/ollama/).

**Jak długo Kept czeka:** w sekcji **Zaawansowane** pole **Czas oczekiwania na odpowiedź** określa,
jak długo Kept czeka na każdą odpowiedź od tego dostawcy: od 10 do 240 sekund, domyślnie 80. Model
lokalny, który musi się wczytać przed odpowiedzią, może potrzebować więcej. Wywołanie, któremu
skończy się czas, kończy się błędem: zdjęcie jest próbowane jeszcze dwa razy, a potem pojawia się
„Nie udało się odczytać tego zdjęcia (dostawca odpowiadał zbyt długo)”.
**Zapisz i przetestuj** wykonuje dwa wywołania jedno po drugim i każde czeka tyle samo, więc proxy
przed Kept, które kończy żądania wcześniej (nginx po 60 sekundach, jeśli nie ustawisz inaczej),
przerwie test. Wyszukiwanie po znaczeniu ma własne 80 sekund.

## Wyłączanie AI

- **Dla jednej lokalizacji:** **Ustawienia lokalizacji → Co śledzić**, w sekcji
  **AI w tej lokalizacji**, wyłącz **Dodawanie z AI i asystent**. Dodawanie nadal działa;
  przedmioty czekają na nazwę w Odebranych.
- **Na jakiś czas:** **Wstrzymaj AI** w sekcji Zaawansowane.
- **Bez podłączania w ogóle:** gdy na żadnym poziomie nie ma klucza, nic nie jest wysyłane, a krok
  **Podłącz dostawcę AI** z listy pierwszych kroków można pominąć.

Strona AI nie ma przycisku do usunięcia zapisanego klucza; wymień go, wstrzymaj AI albo wyłącz AI
w poszczególnych lokalizacjach.

:::note[ChatGPT lub Claude jako klient]
„Podłącz ChatGPT lub Claude” (zestaw Pełny) działa w drugą stronę: Twoja aplikacja AI odczytuje i
aktualizuje Kept przez MCP, korzystając z własnego modelu i subskrypcji, z tokenem, który tworzysz w
**Ustawienia → Połączenia**. Zobacz [podłączanie aplikacji AI](/pl/users/mcp-clients/), a
szczegóły w [MCP](/developers/mcp/).
:::
