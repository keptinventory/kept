---
title: Paperless-ngx
description: Powiąż przedmiot lub miejsce z jego paragonami, instrukcjami i kartami gwarancyjnymi w Paperless-ngx. Kept przechowuje link i tytuł, a nie plik, chyba że go skopiujesz.
---

Jeśli trzymasz dokumenty w [Paperless-ngx](https://docs.paperless-ngx.com/), Kept może powiązać
przedmiot z jego dokumentami tam, bez wgrywania ich drugi raz. Wiertarka pokazuje swój
paragon i instrukcję; kuchnia pokazuje fakturę za lodówkę.

Opcjonalnie: tylko jeśli już używasz Paperless-ngx. Bez niego Kept działa tak samo.

## Zanim zaczniesz

| Potrzebujesz | Dlaczego |
|---|---|
| **Paperless-ngx 2.16 lub nowszy** | Kept prosi o wersję 9 API Paperless, którą dodała wersja 2.16 i którą nadal obsługuje 3.x |
| **Token API** | W Paperless: **My Profile**, potem okrągła strzałka przy tokenie API. Kept widzi to, co widzi ten użytkownik Paperless, więc wystarczy użytkownik, który może tylko oglądać Twoje dokumenty |
| **Kept ma dostęp do Paperless** | Z maszyny, na której działa Kept, a nie z Twojego telefonu |
| **`https`** albo Twoja własna sieć | Przez zwykłe `http` token idzie bez szyfrowania, więc Kept przyjmuje `http` tylko dla adresu w Twojej sieci. Taki adres wymaga ustawienia **Administracja → Ustawienia → Zezwól na adresy prywatne** ([żądania wychodzące](/pl/admin/security-model/#żądania-wychodzące-ssrf)) |

## Połączenie

Właściciel lub administrator lokalizacji:

1. **Ustawienia lokalizacji → Paperless**.
2. **Adres Paperless**: adres, pod którym otwierasz Paperless, np.
   `https://paperless.example.com` (ścieżka taka jak `/paperless` też jest w porządku).
3. **Token API**, potem **Połącz**. Kept najpierw się loguje i mówi, dlaczego mu się nie udało:
   odrzucony token, adres, który nie odpowiada jak Paperless, za stara wersja.

Po połączeniu strona pokazuje wersję Paperless i liczbę powiązanych dokumentów. **Testuj
połączenie** ponownie pyta Paperless. Aby zmienić token, wpisz nowy i kliknij **Zapisz**; zostaw pole
puste, żeby zachować zapisany. Jeśli zmienisz adres, wpisz token ponownie: Kept nigdy nie wysyła
zapisanego tokenu pod nowy adres.

## Powiązywanie dokumentów

Na stronie przedmiotu, w sekcji **Dokumenty**, obok przycisku **Dodaj plik** jest **Powiąż z
Paperless** (na stronie miejsca obok przycisku **Dodaj dokument**). Otwiera wyszukiwanie w Twoim
Paperless: słowa z tytułu lub treści, korespondent, typ albo tag. Wystarczy początek słowa: `Camel`
znajdzie „Camelot”. Własna składnia wyszukiwania Paperless przechodzi tak, jak ją wpiszesz, np.
`title:manual` albo `*amel*` dla środka słowa. Zaznacz jeden lub więcej dokumentów i kliknij
**Powiąż**.

Powiązane dokumenty są na tej samej liście w sekcji **Dokumenty** co pliki. Każdy pokazuje miniaturę,
tytuł, typ i korespondenta z Paperless oraz datę, a do tego:

- **Rodzaj**: *Instrukcja*, *Gwarancja*, *Paragon*, *Faktura* albo *Dokument*. Zmień go, gdy typ z
  Paperless nie mówi, czym jest dokument.
- **Otwórz w Paperless**: strona dokumentu w Paperless, w nowej karcie.
- **Pobierz**: dokument, przez Kept. Członkowie i wyższe role.
- **Kopiuj do Kept**: zobacz niżej.
- **Odłącz**: dokument znika z przedmiotu. Paperless go zachowuje.

Rodzaj wynika z typu dokumentu w Paperless, a potem z jego tagów: rozpoznawane są *Receipt*,
*Invoice*, *Manual* i *Warranty* (oraz te same słowa w innych językach Kept), a wszystko inne jest
dokumentem. Potem rodzaj możesz zmienić samodzielnie, a **Kopiuj do Kept** kopiuje dokument z tym rodzajem.
Filtr **Rodzaj** w sekcji **Dokumenty** zawęża jednocześnie pliki i powiązane dokumenty.

**Z [importu z Homebox](/pl/users/import-export/#eksport-z-homebox):** link z Homebox do jednego z
Twoich dokumentów Paperless (`…/documents/123` albo `…/api/documents/123/download/` z API) pod
adresem, z którym połączona jest ta lokalizacja, trafia do Kept jako powiązany dokument przedmiotu
lub miejsca. Tytuł pochodzi z Paperless, a rodzaj z typu załącznika w Homebox. Połącz Paperless
przed importem; każdy inny link zostaje zwykłym linkiem.

Kept pyta Paperless o tytuły podczas importu, a nie podczas sprawdzania eksportu. Jeśli Paperless jest
nieosiągalny, nie ma dokumentu albo nie chce go pokazać swojemu użytkownikowi, import i tak się
kończy, a ten link zachowuje tytuł z Homebox albo, jeśli Homebox go nie ma, swój adres. Raport z
importu podaje, ile takich jest. Aby później dostać tytuł z Paperless, użyj **Odłącz** przy
dokumencie i **Powiąż z Paperless** albo **Kopiuj do Kept**.

## Powiązane czy skopiowane

| | Powiązany | Skopiowany do Kept |
|---|---|---|
| Co przechowuje Kept | Numer dokumentu w Paperless, jego tytuł, rodzaj, typ, korespondenta i datę | Sam plik, jako załącznik przedmiotu |
| Gdy Paperless nie działa | Tytuły nadal są widoczne, z informacją, że Paperless jest nieosiągalny | Nic się nie zmienia |
| W kopiach zapasowych i eksportach Kept | Nie: powiązanie wymaga Paperless tego serwera | Tak, jak każdy inny plik |
| Gdy dokument zmieni się w Paperless | Jego tytuł aktualizuje się, gdy go skopiujesz | Kopia zostaje taka, jaka była |

**Kopiuj do Kept** działa dla każdego dokumentu osobno i tylko na Twoje polecenie: użyj go dla tego,
co musi przetrwać bez Paperless, np. paragonu potrzebnego do reklamacji gwarancyjnej. Kopia to plik,
który Paperless udostępnia do pobrania (jego zarchiwizowany PDF, jeśli go utworzył), sprawdzony i z
limitem rozmiaru tak jak przesłany plik.

## Kto co może

| | Przeglądający | Członek | Administrator, właściciel |
|---|---|---|---|
| Oglądanie powiązanych dokumentów i miniatur | ✓ | ✓ | ✓ |
| Wyszukiwanie w Paperless, powiązywanie, kopiowanie, pobieranie | | ✓ | ✓ |
| Zmiana rodzaju, odłączanie | | Własnych | Dowolnych |
| Łączenie, zmiana, rozłączanie | | | ✓ |

Paragony i faktury to pieniądze: tam, gdzie kwoty są dla Ciebie w lokalizacji ukryte, powiązane
paragony i faktury też są ukryte, a powiązanego dokumentu nie możesz zmienić w paragon ani fakturę.

[Token osobisty](/pl/users/mcp-clients/#utwórz-token-osobisty) czyta powiązania przedmiotu lub
miejsca (`GET /api/v1/paperless-links?thingId=…`), nigdy połączenia, wyszukiwania, miniatury ani
dokumentu. Narzędzie MCP `get_thing` wymienia powiązane dokumenty przedmiotu po tytułach.

## Prywatność

- Token jest zabezpieczony tajnym kluczem Kept, tak jak hasło do skrzynki pocztowej. Kept nigdy go
  nie pokazuje, nie zapisuje w logach ani nie umieszcza we wpisie audytu czy eksporcie.
- Twoja przeglądarka nigdy nie łączy się z Paperless przy użyciu tokenu. Wyszukiwania, miniatury i
  pobrania idą przez Kept, który najpierw sprawdza, czy możesz widzieć przedmiot. Miniatury są
  ponownie kodowane przez Kept i przechowywane przez pięć minut.
- **Otwórz w Paperless** to zwykły link: logujesz się do Paperless jako Ty.
- Przeniesienie przedmiotu do innej lokalizacji usuwa jego powiązania: wskazują dokumenty w
  Paperless starej lokalizacji, których członkowie nowej lokalizacji mogą nie widzieć.

## Rozłączenie

**Ustawienia lokalizacji → Paperless → Rozłącz** usuwa połączenie i każde powiązanie z jego
dokumentami. Dokumenty skopiowane do Kept zostają.

## Czego jeszcze nie ma

- Synchronizacji w obie strony: Kept niczego nie zmienia w Paperless.
- Automatycznego dopasowywania paragonów do przedmiotów.
- Wysyłania własnych plików Kept do Paperless.
