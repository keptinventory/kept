---
title: Weryfikacja wydania
description: Sprawdź, czy obraz Kept jest tym, który zbudował i podpisał opiekun projektu.
sidebar:
  order: 11
---

Każdy obraz wydania jest podpisany narzędziem **cosign** kluczem, który ma opiekun projektu,
i zawiera SBOM (listę wszystkiego, co jest w środku) oraz plik z informacjami o komponentach
zewnętrznych. Obrazy wydań mają tagi `X.Y.Z`, `X.Y` i `X`, wszystkie wskazujące jeden zweryfikowany
skrót (digest); tagu `latest` nie ma nigdy.

Żeby sprawdzić obraz przed uruchomieniem, zainstaluj cosign i zweryfikuj obraz kluczem `cosign.pub`
z repozytorium:

```sh
cosign verify --key cosign.pub <image>:<version>
```

Podpisy są zapisywane w publicznym rejestrze przejrzystości, a informacje o każdym wydaniu podają
dokładne polecenie. Poprawny podpis wypisuje zweryfikowane deklaracje i kończy się kodem 0; cokolwiek
innego oznacza: nie uruchamiaj. Przypnij wypisany skrót w `KEPT_IMAGE` (`<image>@sha256:…`), żeby
uruchamiać dokładnie ten obraz.

Chart Helm jest publikowany jako artefakt OCI obok obrazu i podpisany w ten sam sposób. Działający
Kept podaje swoją wersję, commit, z którego go zbudowano, i repozytorium źródłowe pod `/version`,
a informacje o komponentach zewnętrznych obrazu udostępnia pod `/notices.txt` (link jest przy
wierszu z wersją w aplikacji).
