---
title: Przenosiny na nowy serwer
description: Dwa sposoby przeniesienia Kept – cały serwer przez kopię zapasową albo jedna lokalizacja naraz przez eksport.
sidebar:
  order: 8
---

## Cały serwer: przez kopię zapasową

Ten sposób przenosi wszystko (każde konto, lokalizację, plik i ustawienie) i przebiega tak samo
jak odzyskiwanie po utracie serwera:

1. Na starym serwerze wykonaj kopię zapasową, poczekaj, aż się zakończy, i wydrukuj
   [zestaw odzyskiwania](/pl/admin/recovery-kit/).
2. Na nowym serwerze [zainstaluj Kept](/pl/install/compose/) z kluczami z zestawu w `.env` i tym
   samym miejscem docelowym kopii zapasowych, ale **jeszcze nie uruchamiaj Kept**.
3. [Przywróć](/pl/admin/restore/#po-utracie-serwera) najnowszą kopię zapasową do nowej, pustej
   bazy danych.
4. Skieruj stary adres na nowy serwer (DNS albo serwer proxy), zostaw `KEPT_PUBLIC_URL` bez zmian
   i uruchom Kept. Etykiety i kody QR działają dalej, bo adres się nie zmienił.
5. Wyłącz stary serwer, gdy nowy zostanie sprawdzony, i zachowaj jego dysk, dopóki nowy nie wykona
   udanej kopii zapasowej i [próbnego przywracania](/pl/admin/restore/#comiesięczne-próbne-przywracanie).

Jeśli adres jednak się zmieni, wydrukowane już etykiety nadal zawierają stary: skieruj starą nazwę
hosta również na nowy serwer i dodaj ją do poprzednich nazw hosta serwera: Kept przekieruje wtedy
wizytę pod starą nazwą na tę samą stronę pod nowym adresem.

## Jedna lokalizacja naraz: przez eksport

Właściciel eksportuje lokalizację z jej plikami oraz, jeśli zechce, z tajnymi wartościami
zabezpieczonymi hasłem; na nowym serwerze importuje ją do nowej lokalizacji. Ten sposób przenosi
jedno gospodarstwo domowe bez reszty serwera i działa między dwoma serwerami w różnych wersjach,
o ile nowy nie jest starszy od starego (starszy Kept może odrzucić eksport z nowszego).

1. Na starym serwerze, w sekcji **Ustawienia → Eksport**, wyeksportuj lokalizację. Zdecyduj, czy
   dołączyć tajne wartości; jeśli tak, ustaw hasło. Eksporty powstają tylko przez HTTPS i można je
   pobrać przez 7 dni.
2. Na nowym serwerze zaloguj się, otwórz **Ustawienia → Import** i wybierz eksport z Kept (plik ZIP).
   Kept najpierw go sprawdza i pokazuje, co doda, zanim cokolwiek zapisze; podaj hasło, żeby
   przywrócić tajne wartości.
3. Import tworzy **nową lokalizację** z przedmiotami, miejscami, plikami, protokołami stanu,
   przeprowadzkami i ich historią. Wydrukowane
   etykiety działają dalej: krótki kod etykiety zostaje zachowany, jeśli jest wolny na nowym
   serwerze, a jeśli nie, zostaje wydany nowy – wtedy zeskanowanie starej etykiety nadal otwiera
   przedmiot.
4. Zaproś osoby, z którymi lokalizacja była współdzielona; import je wymienia, ale sam nikogo
   nie zaprasza.
