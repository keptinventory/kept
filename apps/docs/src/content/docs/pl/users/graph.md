---
title: Graf
description: Zobacz lokalizację jako graf jej pięter, pomieszczeń, pudełek i przedmiotów, w 2D lub 3D, z tym, co wymaga uwagi, i z Twoimi tagami.
---

Strona lokalizacji ma pięć układów: **Lista**, **Siatka**, **Graf**, **Tabela** i **Mapa**. Tabela
jest dostępna tylko na szerokich ekranach, więc telefon pokazuje Listę, Siatkę, Graf i Mapę.
**Graf** rysuje lokalizację jako węzły i połączenia: lokalizację, jej piętra, pomieszczenia na nich,
półki, szafki i pudełka w pomieszczeniach oraz przedmioty w nich. Kept zapamiętuje Twój wybór dla
każdej lokalizacji na każdym urządzeniu. Strona piętra lub pomieszczenia też ma **Graf**, otwarty na
tym miejscu.

Graf, tak jak mapa, wymaga połączenia: nie wchodzi w skład kopii offline w telefonie. Wczytuje się
dopiero wtedy, gdy go otworzysz.

## 2D

Graf 2D pokazuje jedno miejsce pośrodku i dwa poziomy wokół niego: to, co jest bezpośrednio w nim,
na pierwszym pierścieniu, i to, co jest w tamtych, na drugim, jeśli jest na to miejsce.

- **Rozmiar** pokazuje, ile jest w środku: większy węzeł mieści więcej przedmiotów.
- Węzeł, którego zawartość nie jest narysowana, pokazuje jej **liczbę**.
- **Wybierz** węzeł, żeby zobaczyć jego kartę. **Wybierz go ponownie** albo wybierz **Wejdź** na
  karcie, żeby umieścić go pośrodku.
- **Ścieżka** nad grafem (Dom › Parter › Garaż) prowadzi z powrotem w górę.
- **Pomieszczenia, Pudełka, Wszystkie** określa, jak głęboko graf rysuje: tylko miejsca, miejsca i
  pudełka albo wszystko aż do przedmiotów.

Przeciągnij, żeby przesunąć graf, przewiń lub rozsuń palce, żeby powiększyć, a przycisk z domkiem
znowu pokazuje całą lokalizację.

## 3D

**3D** pokazuje całą lokalizację naraz: lokalizację na górze, każde piętro jako warstwę na własnej
wysokości, pomieszczenia na pierścieniu wokół ich piętra, a to, co w nich jest, rozłożone dalej. Lokalizacja bez pięter to jedna warstwa.

Obraca się powoli sama, dopóki jej nie dotkniesz, a stoi w miejscu od początku, gdy Twoje
urządzenie prosi o mniej ruchu. Przeciągnij, żeby ją obrócić, przewiń lub rozsuń palce, żeby
powiększyć. Przyciski obok obracają ją w lewo i w prawo, pozwalają spojrzeć z wyższego lub
niższego punktu, powiększają, uruchamiają lub zatrzymują obracanie i pokazują cały dom. Przyciski
pięter (jak na mapie) wysuwają jedno piętro na pierwszy plan; **Wszystkie** pokazuje każde piętro.

Wybranie węzła wysuwa na pierwszy plan jego gałąź: wszystko poza nią blednie, a przy węźle pojawiają
się nazwy tego, co jest w środku. Kept zapamiętuje dla Ciebie 2D lub 3D na każdym urządzeniu.

## Pinezki i tagi

Kropki na węźle pokazują, co w nim wymaga uwagi, w kolorach mapy: **Niski zapas** (czerwony),
**Pożyczone komuś** (niebieski) i **Wkrótce termin** (pomarańczowy). Pochodzą z tych samych miejsc
co pinezki na mapie: z modułów Zapasy i Pożyczanie oraz z harmonogramów, gwarancji i dokumentów.
Nazwa każdego węzła dla czytnika ekranu też je podaje („Garaż, Pomieszczenie, 9 przedmiotów,
pożyczone komuś: 1”).

Włącz **Tagi**, żeby dodać swoje tagi jako etykiety w ich kolorach, każdą połączoną z miejscami i
pudełkami, w których są przedmioty z tym tagiem. Wybierz tag, żeby zobaczyć listę tego, co go ma.

## Karta

Karta pokazuje, gdzie jest węzeł, czym jest, ile przedmiotów jest w środku, jego pinezki i to, co
jest w nim (możesz wybrać każdą z tych rzeczy). **Otwórz** przechodzi na jego stronę, **Pokaż na
mapie** otwiera na nim mapę (albo na miejscu, w którym leży przedmiot), a **Wejdź** umieszcza go
pośrodku grafu 2D. Na telefonie karta wysuwa się od dołu; zamyka ją **×** lub Escape.

## Z klawiaturą lub czytnikiem ekranu

Każdy węzeł jest przyciskiem. Tab przechodzi przez nie w kolejności drzewa, Enter wybiera węzeł, a
kolejny Enter do niego wchodzi, Escape zamyka kartę, a potem przechodzi poziom wyżej. Pod grafem
lista tego, co graf pokazuje (dla czytników ekranu, widoczna też, gdy przejdziesz do niej
tabulatorem), działa tak samo.

## Duże lokalizacje

Kept rysuje w grafie do 2000 przedmiotów. Powyżej tej liczby pozostałe są liczone w swoich miejscach
i pudełkach, ale nie są rysowane. W 3D lokalizacja z więcej niż około 450 miejscami, pudełkami i
przedmiotami pokazuje przedmioty tylko w wybranej gałęzi.
