---
title: Przypomnienia i powiadomienia
description: "O czym przypomina Kept, jak działa centrum powiadomień, konfiguracja kanałów ntfy, Telegram, Apprise, Discord i Slack oraz ustawienia dla poszczególnych lokalizacji."
---

Kept przypomina o terminach harmonogramów, kończących się gwarancjach i terminach rejestracji,
wygasających dokumentach i przedmiotach, pożyczeniach po terminie, licznikach dawno nieodczytanych,
niskim zapasie, członkach, którzy dołączają i odchodzą, oraz o limitach wydatków na AI. Sekcja
**Wymaga uwagi** na stronie Start pokazuje, co jest na dziś albo po terminie; dzwonek otwiera
centrum powiadomień, gdzie **Wykonaj**, **Odłóż**, **Odnów** i **Oznacz jako zwrócone** działają
na miejscu.

Ta strona opisuje, co do Ciebie dociera, jak skonfigurować kanały i ustawienia dla poszczególnych
lokalizacji. Powiadomienia push w telefonie opisuje strona [Kept na telefonie](/pl/users/phone-app/#powiadomienia).

## Co do Ciebie dociera

Sekcja **Wymaga uwagi** na stronie Start pokazuje sześć liczników, zawsze w tym samym miejscu:
**Po terminie**, **Termin**, **Wygasające**, **Pożyczone komuś**, **Niepewne** i **Niski zapas**.
Zero jest wyszarzone, a nie ukryte. **Pożyczone od kogoś** i **Dawno niewidziane** pojawiają się,
gdy coś w nich jest. Na komputerze każdy licznik podaje swoją najpilniejszą pozycję. Stuknij
licznik, żeby otworzyć tę listę, od razu przefiltrowaną.

Centrum powiadomień (dzwonek) wypisuje wszystko, co jest na dziś albo po terminie, pogrupowane
według rodzaju. Stamtąd możesz kliknąć **Wykonaj**, **Odłóż**, **Odnów** albo **Oznacz jako
zwrócone**, nie opuszczając strony.

## Ustawienia

**Ustawienia → Ja → Powiadomienia** decyduje, co do Ciebie dociera i jak:

- **Codzienne podsumowanie**: jedno podsumowanie dziennie zamiast pojedynczych powiadomień.
- **Godziny ciszy**: brak powiadomień w ustawionych godzinach. Nic nie jest wtedy wysyłane push
  ani e-mailem; to, co przypada w tym czasie, czeka do ich końca i wtedy jest wysyłane.
- **Kanał kalendarza**: prywatny link dla Twojej aplikacji kalendarza, pokazujący terminy.

Powiadomienia push w telefonie opisuje strona [Kept na telefonie](/pl/users/phone-app/#powiadomienia).

## Tabela powiadomień

**Co do Ciebie dociera** to jedna tabela. Wiersze to rodzaje, pogrupowane:

- **Terminy**: harmonogramy, gwarancje, terminy rejestracji, dokumenty, przedmioty z datą
  ważności, dawno nieodczytane liczniki.
- **Pożyczanie**: pożyczenia po terminie.
- **Zapasy**: niski zapas.
- **Osoby**: członkowie, którzy dołączają i odchodzą.
- **AI**: limity wydatków i miesięczne podsumowanie.
- **Administracja**: alerty administracyjne, tylko dla administratorów serwera.

Kolumny to Twoje kanały:

- **W Kept**: centrum powiadomień i sekcja „Wymaga uwagi” na stronie Start.
- **E-mail**: na adres e-mail Twojego konta.
- **Push**: na Twój telefon (tam, gdzie push jest skonfigurowany).
- **Webhook / ntfy / Telegram / Apprise / Discord / Slack**: gdy dodasz któryś z nich, dla każdego rodzaju pojawia się kolumna.

Powiadomienia o członkostwie i AI trafiają tylko do Kept i na e-mail. Wyłączenie **W Kept** dla
danego rodzaju wyłącza go wszędzie: nic innego nie jest dla niego wysyłane. W telefonie każdy
rodzaj pokazuje swoje kanały jako przełączniki pod spodem.

**Alerty administracyjne** są tylko dla administratorów serwera: problemy z tym serwerem, np.
nieudana kopia zapasowa. Trafiają na e-mail i push, dopóki tego nie zmienisz, oraz do ntfy,
Telegrama, Apprise, Discorda lub Slacka, gdy je włączysz; nigdy do webhooka. Nie ma przełącznika
**W Kept**: zawsze są wypisane w **Administracja → Alerty**. Jeśli nic, co jest włączone, nie może
do Ciebie dotrzeć (wszystkie przełączniki wyłączone albo poczta i push nieskonfigurowane), wiersz
o tym mówi.

## Ustawienia dla poszczególnych lokalizacji

- **Wszystkie lokalizacje** ustawia, co dostajesz wszędzie, także w lokalizacjach dodanych później.
- **Wybierz lokalizację**, żeby zmienić to tylko w niej. Kropka oznacza to, co jest ustawione tylko
  dla tej lokalizacji.
- **Przywróć tej lokalizacji ustawienia dla wszystkich lokalizacji** usuwa te nadpisania.
- Rodzaj, którego moduł jest tam wyłączony, jest pokazany jako wstrzymany (jego przypomnienia
  czekają, aż moduł wróci).
- Tam, gdzie jesteś przeglądającym, dostajesz tylko powiadomienia o dołączaniu i odchodzeniu
  członków.
- Tam, gdzie jesteś członkiem, Kept na początek wysyła tylko powiadomienia o pożyczeniach, które
  samodzielnie zapisujesz: włącz tam to, czego chcesz.

## Konfiguracja kanałów

### ntfy

Dodaj swój serwer (`https://ntfy.sh` albo własny) i temat, który trudno odgadnąć, a jeśli temat
tego wymaga, także token dostępu. Kept przechowuje to wszystko zaszyfrowane i nigdy więcej tego
nie pokazuje. **Testuj** wysyła powiadomienie od razu.

### Telegram

Utwórz bota przez @BotFather, wyślij mu wiadomość, a potem dodaj jego token i identyfikator
swojego czatu. Kept przechowuje to wszystko zaszyfrowane i nigdy więcej tego nie pokazuje.
**Testuj** wysyła powiadomienie od razu.

### Apprise

Gdy Twój serwer ma Apprise, wklej jeden lub więcej adresów URL Apprise, np. `discord://…`, żeby
docierać do Discorda, Slacka, WhatsAppa, Pushovera i innych. Kept przechowuje to wszystko zaszyfrowane
i nigdy więcej tego nie pokazuje. **Testuj** wysyła powiadomienie od razu.

### Discord i Slack

Utwórz w Discordzie lub Slacku przychodzący webhook dla kanału i wklej jego adres URL: adres
Discorda zaczyna się od `https://discord.com/api/webhooks/`, a Slacka od `https://hooks.slack.com/services/`. Kept publikuje
ten sam tekst co w e-mailu z przypomnieniem, z linkiem z powrotem do Kept. Czyta go każdy na tym
kanale, łącznie z nazwami przedmiotów, miejsc i lokalizacji, więc wybierz kanał prywatny. Nazwy i
notatki nie mogą nikogo oznaczyć ani ukryć linku pod innymi słowami; adres internetowy wpisany w
nazwie nadal jest widoczny jako adres, tak jak w e-mailu. Każdy, kto zna ten adres URL, może
publikować na kanale, więc Kept przechowuje go zaszyfrowany i nigdy więcej go nie pokazuje.
**Testuj** wysyła powiadomienie od razu. Jeśli usługa mówi, że webhook już nie istnieje, usuń go
i dodaj nowy.

## Przypomnienia o pożyczeniach

**Pożycz** przedmiot (albo część ilości) członkowi lub kontaktowi, z terminem zwrotu i zdjęciami
stanu. Kept nigdy nie pisze do osoby, której pożyczasz; **Skopiuj przypomnienie** daje Ci tekst, który
wyślesz samodzielnie. Pudełko idzie razem z całą zawartością, każdy przedmiot w osobnym wierszu. Zobacz
[Zestawy i przekazania](/pl/users/kits/).

## Powiązane

- [Kept na telefonie](/pl/users/phone-app/) – powiadomienia push i używanie bez internetu.
- [Codzienne użytkowanie](/pl/users/everyday-use/) – szerszy obraz.
- Pojazdy i maszyny – odczyty liczników i harmonogramy serwisów.
