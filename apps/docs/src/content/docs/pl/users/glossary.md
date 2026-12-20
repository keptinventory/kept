---
title: Słowniczek
description: "Słowa, których Kept używa po swojemu, wyjaśnione prostym językiem."
---

Kept używa kilku słów po swojemu. Ta strona mówi, co każde z nich znaczy i gdzie przeczytać więcej.

## A

**Administrator**: rola w lokalizacji. Może zapraszać i usuwać członków i przeglądających, zmieniać
ustawienia i moduły, importować i eksportować, tworzyć linki do udostępniania i pakiety dla
ubezpieczyciela oraz usuwać na zawsze. Tylko właściciel nadaje i odbiera rolę administratora.
[Role](/pl/users/first-run/#role)

**Dostawca AI**: usługa, z której Kept korzysta, żeby nadawać przedmiotom nazwy na podstawie zdjęć,
czytać paragony, uruchamiać asystenta i, z modelem embeddingów, szukać po znaczeniu: Groq, OpenAI,
Anthropic, Google, OpenRouter albo serwer zgodny z OpenAI, np. Ollama. Klucz przynosisz własny.
[Dostawcy AI](/pl/users/ai-providers/)

## B

**Kopia zapasowa**: conocna migawka restic bazy danych, plików i kopii do przeglądania, zaszyfrowana
wybranym przez Ciebie hasłem i wysyłana na inny dysk, do zasobnika S3 albo na serwer SFTP.
[Kopie zapasowe](/pl/admin/backups/)

**Pudełko**: zobacz Pojemnik.

## C

**Dodawanie**: dodanie przedmiotu przez zrobienie mu zdjęcia. Z dostawcą AI Kept nadaje mu nazwę
na podstawie zdjęcia; bez dostawcy przedmiot czeka na nazwę w Odebranych.

**Pakiet dla ubezpieczyciela**: ZIP z raportem dla ubezpieczyciela i wszystkimi paragonami,
fakturami, zdjęciami i numerami seryjnymi dotyczącymi zdarzenia, przekazywany ubezpieczycielowi
przez link do pobrania. [Raporty](/pl/users/reports/)

**Przegródka**: miejsce wewnątrz mebla utworzonego z szablonu miejsca: przegródka regału, półka
albo szuflada, z własną nazwą, etykietą i, jeśli chcesz, własnym kodem. Sąsiednie przegródki można
scalić w jedną i znowu podzielić. Powstają razem z meblem albo są dodawane później do miejsca, które
ich nie ma.
[Meble z przegródkami](/pl/users/locations/#meble-z-przegródkami),
[Dodawanie przegródek do miejsca](/pl/users/locations/#dodawanie-przegródek-do-miejsca)

**Protokół stanu**: zapis tego, w jakim stanie był wynajmowany dom w dniu wprowadzenia się i w dniu
wyprowadzki, na wypadek sporu o kaucję. [Protokoły stanu](/pl/users/condition-reports/)

**Zapas**: przedmiot liczony w sztukach, np. śruby, olej czy baterie, z minimum, poniżej którego
pojawia się przypomnienie o niskim zapasie. Serwis może pobrać jedną sztukę opcją **Z zapasu**.

**Pojemnik**: przedmiot, w którym są inne przedmioty, np. pudełko albo torba. Pojemniki można
zagnieżdżać: pudełko w pudełku na półce. Pojemnik to przedmiot, nie miejsce.

**Inwentaryzacja**: przeliczenie miejsca albo sprawdzenie pudełka względem tego, co według Kept
powinno tam być. Każda inwentaryzacja zostaje zachowana, razem z tym, co znaleziono, i tym, czego
brakowało. Nazywana też spisem z natury.
[Inwentaryzacje i spisy z natury](/pl/users/counts/)

## D

**Szkic**: przedmiot, który Dodawanie zapisało bez nazwy i który nie został jeszcze zaakceptowany. Czeka w Odebranych, aż zostanie zaakceptowany albo usunięty. [Dodawanie i Odebrane](/pl/users/everyday-use/#dodawanie-i-odebrane)

## F

**Meble**: rodzaj miejsca dla mebli do przechowywania, dodawanych razem z przegródkami w jednym
kroku: regał z przegródkami, regał na książki, komoda. Mebel narysowany na mapie, np. biurko, to
z kolei przedmiot z kształtem. [Meble z przegródkami](/pl/users/locations/#meble-z-przegródkami)

## G

**Graf**: jeden z układów lokalizacji: jej piętra, pomieszczenia, pudełka i przedmioty jako węzły i
połączenia, w 2D albo 3D, z pinezkami przy tym, co wymaga uwagi. [Graf](/pl/users/graph/)

## H

**Przekazanie**: pożyczenie pudełka ze wszystkim, co w nim jest: jeden wpis, z linijką dla pudełka
i po jednej dla każdego przedmiotu w środku, a każdy z nich wraca osobno.
[Zestawy i przekazania](/pl/users/kits/)

## I

**Odebrane**: miejsce, w którym rzeczy czekają na Ciebie: przedmioty z Dodawania bez nazwy, to, co
odczytało AI i na co trzeba spojrzeć, paragony przysłane e-mailem, odczyty, które wyglądają
podejrzanie, i zmiany z telefonu wymagające decyzji.

**Zdarzenie**: włamanie, pożar, zalanie albo zguba, razem z przedmiotami, których dotyczy.
[Raporty](/pl/users/reports/#zdarzenia-i-pakiety-dla-ubezpieczyciela)

**Instancja**: jeden działający serwer Kept, z jego kontami i lokalizacjami.

**Administrator serwera**: osoba, która prowadzi serwer: użytkownicy, rejestracja, kopie zapasowe.
Administrator serwera nie widzi wnętrza lokalizacji, dopóki nie zostanie do niej zaproszony.

**Raport dla ubezpieczyciela**: PDF i CSV z każdym przedmiotem, jego zdjęciem, marką, modelem,
numerem seryjnym, datą zakupu, ceną, obecną wartością i paragonami, z sumami dla każdego miejsca i
każdej waluty. [Raporty](/pl/users/reports/#raport-dla-ubezpieczyciela)

## K

**Zestaw**: pojemnik z listą części, które powinny w nim być. Wyjmij część, pożycz ją albo zgub, a
zestaw i tak o tym wie. [Zestawy i przekazania](/pl/users/kits/#zestawy)

## L

**Nośnik etykiet**: to, na czym drukuje się etykiety: arkusz A4 lub Letter, rolka drukarki etykiet
albo taśma do etykieciarki. Wąska taśma (9 i 12 mm) nie mieści kodu QR; **Skanuj** odczytuje
wtedy wydrukowany na niej krótki identyfikator. [Drukowanie](/pl/users/short-ids/#drukowanie)

**Układ**: sposób, w jaki strona lokalizacji pokazuje jej zawartość: **Lista**, **Siatka**,
**Graf**, **Tabela** (na komputerze) albo **Mapa**. Kept zapamiętuje wybór dla każdej lokalizacji
na każdym urządzeniu. [Lokalizacje, pomieszczenia i pudełka](/pl/users/locations/)

**Pożyczanie**: zapisanie, że przedmiot albo część jego ilości jest u kogoś, z terminem zwrotu,
stanem i zdjęciami.

**Lokalizacja**: dom, garaż, boks magazynowy, biuro albo każde inne miejsce, w którym trzymasz
rzeczy. Każda ma własnych członków, role, moduły, strefę czasową i walutę.

## M

**Konto zarządzane**: konto z nazwą użytkownika i bez e-maila, dla dziecka albo rodzica, tworzone
przez właściciela lub administratora lokalizacji. Lokalizacja może mieć ich najwyżej 20.
[Osoby bez e-maila](/pl/users/first-run/#osoby-bez-e-maila)

**Mapa**: jeden z układów lokalizacji: lokalizacja w 3D, piętro po piętrze, z pomieszczeniami,
półkami i pudełkami, które rozmieszczają członkowie i wyższe role.
[Mapa lokalizacji](/pl/users/location-map/)

**MCP** (Model Context Protocol): sposób, w jaki aplikacja AI, np. Claude, łączy się z Kept, żeby
znajdować i zmieniać rzeczy w granicach Twojej roli. [Połącz klienta AI](/pl/users/mcp-clients/)

**Liczniki**: odczyty, serwisy i harmonogramy dla przedmiotu, którego typ ma licznik: samochodu,
agregatu, pieca. [Pojazdy i maszyny](/pl/users/vehicles/)

**Członek**: rola w lokalizacji. Może dodawać, edytować, przenosić i pożyczać przedmioty oraz
przenosić je do kosza, zapisywać odczyty i serwisy, drukować etykiety i korzystać z dodawania z AI.
Widzi kwoty.

**Moduł**: część Kept włączana albo wyłączana osobno w każdej lokalizacji, np. Pożyczanie czy
Pojazdy. [Moduły i warianty](/pl/users/modules/)

## N

**Wymaga uwagi**: liczby na ekranie Start, które mówią, co czeka na Twoją uwagę: Po terminie,
Termin, Wygasające, Pożyczone komuś, Niepewne i Niski zapas. [Start](/pl/users/home/)

## O

**Właściciel**: rola, do której należy lokalizacja. Wszystko, co może administrator, a do tego
zasady uwierzytelniania dwuskładnikowego, przekazanie i usunięcie lokalizacji. Właściciel jest jeden.

## P

**Lokalizacja osobista**: Twoja własna lokalizacja, utworzona razem z Twoim kontem. Nigdy nie jest
udostępniana: nie ma członków, zaproszeń ani linków do udostępniania. Gdy masz już inną, możesz
[ją ukryć](/pl/users/locations/#ukrywanie-lokalizacji-osobiste).

**Miejsce**: pomieszczenie albo miejsce wewnątrz lokalizacji: piętro, pomieszczenie, półka,
szuflada. Pudełko to pojemnik, nie miejsce.

**Szablon miejsca**: mebel i jego przegródki jako jeden przepis: układ (przegródki w poziomie i w
pionie, półki albo szuflady), rodzaje, nazwy i wzór kodów. Kept ma regały z przegródkami, regał na
książki, komodę i regał; konto dodaje własne w sekcji
**Ustawienia → Konto → Szablony → Meble**. Tworzy nowy mebel albo dodaje przegródki do miejsca,
które już istnieje.
[Meble z przegródkami](/pl/users/locations/#meble-z-przegródkami)

**Wariant**: zestaw modułów, z którym startuje lokalizacja: Podstawowy, Domowy albo Pełny.
[Moduły i warianty](/pl/users/modules/)

## R

**Odczyt**: wartość licznika w danej chwili, np. stan licznika przebiegu albo licznika motogodzin.

**Zestaw odzyskiwania**: klucze serwera, repozytorium i dane dostępowe kopii zapasowej oraz kroki
przywracania, do wydrukowania albo zapisania gdzieś poza serwerem. Bez niego kopia zapasowa nie
przywróci kluczy AI ani zapisanych haseł. [Zestaw odzyskiwania](/pl/admin/recovery-kit/)

**RLS** (row-level security, zabezpieczenia na poziomie wierszy): reguły bazy danych, które
oddzielają lokalizacje od siebie: każde żądanie widzi tylko to, co może zobaczyć zalogowana osoba.
[Zabezpieczenia na poziomie wierszy](/developers/rls/)

## S

**Harmonogram**: coś do zrobienia co jakiś czas, według daty albo odczytu, np. wymiana oleju.
[Przypomnienia](/pl/users/reminders/)

**Pole tajne**: pole przedmiotu, np. hasło do Wi-Fi albo kod do drzwi, przechowywane w postaci
zaszyfrowanej i ukryte, dopóki nie odsłoni go ktoś uprawniony. Każde odsłonięcie jest zapisywane.

**Link do udostępniania**: link tylko do odczytu do zawartości pudełka, miejsca albo wyszukiwania,
dla kogoś bez konta. [Linki do udostępniania](/pl/users/sharing/#linki-do-udostępniania)

**Krótki identyfikator**: sześcioznakowy kod, który ma każdy przedmiot i każde miejsce, np.
`7KQ-4MZ`, wydrukowany na jego etykiecie.
[Krótkie identyfikatory i etykiety](/pl/users/short-ids/)

**Spis z natury**: zobacz Inwentaryzacja.

## T

**Taśma**: bursztynowa taśma etykiety, w postaci której kod jest pokazywany, gdy ma już wydrukowaną
etykietę. Taśma do etykieciarki to nośnik etykiet.
[Krótkie identyfikatory i etykiety](/pl/users/short-ids/)

**Przedmiot**: wszystko, czego pilnujesz: wiertarka, samochód, pudełko z kablami.

**Kosz**: miejsce, w którym przedmioty przeniesione do kosza czekają 30 dni. Członkowie i wyższe
role je przywracają; administratorzy usuwają je na zawsze. Kodów miejsca przeniesionego do kosza
można od razu użyć ponownie; **Przywróć** odzyskuje każdy z nich, chyba że w międzyczasie zajęło go
coś innego.

## U

**Bez miejsca**: miejsce, które ma każda lokalizacja, na przedmioty, które nie mają jeszcze
swojego miejsca.

## V

**Pojazd**: przedmiot, którego typ to Pojazd albo typ pod nim: samochód, motocykl, rower, agregat.
Pojazdy mają odczyty, serwisy i harmonogramy, a w wariancie Pełny także paliwo. Piec ma Liczniki,
ale nie jest pojazdem. [Pojazdy i maszyny](/pl/users/vehicles/)

**Przeglądający**: rola w lokalizacji. Może tylko oglądać i szukać. Kwoty są ukryte, chyba że
lokalizacja pozwala przeglądającym je widzieć; asystent odpowiada, ale nie może niczego zmienić.

## W

**Co nowego**: karta, która pojawia się po aktualizacji Kept, z najważniejszymi zmianami tej wersji
albo tylko z poprawkami, raz dla każdej osoby; **Pomoc** pokazuje ją ponownie.
[Przejdź samouczek](/pl/users/first-run/#7-przejdź-samouczek)

## Powiązane

- [Twoje pierwsze minuty](/pl/users/first-run/) – na początek.
- [FAQ](/pl/users/faq/) – odpowiedzi na częste pytania.
