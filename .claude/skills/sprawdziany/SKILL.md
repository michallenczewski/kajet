---
name: sprawdziany
description: Sprawdziany Kajetu — w oknie (kajetTest.sprawdziany) i w prawdziwym programie na plikach (scripts/sprawdzian-program.js). Używaj przy zgłoszonym błędzie i po zmianie w zapisie plików, oknie programu, wydruku albo PDF.
---

# Sprawdziany

Zasada: zgłoszony błąd najpierw staje się przypadkiem w sprawdzianach (ma nie przechodzić), dopiero potem go naprawiamy. Przypadek zostaje na zawsze. Zmiana przechodzi tylko wtedy, gdy przechodzą wszystkie.

1. **W oknie** — `kajetTest.sprawdziany()` w `renderer/app.js`: Markdown bez strat, pisanie i zapis, formatowanie i cofanie, nieudany zapis, zmiana nazwy, szukanie, notatka obok, wyrównanie pod górnym paskiem, menu ustawień, znaczniki. Zwraca listę opisów tego, co nie przeszło (pusta = dobrze). Uruchamiaj w przeglądarce (`test-w-przegladarce`).
2. **W programie** — `scripts/sprawdzian-program.js` uruchamia prawdziwy Kajet na folderze tymczasowym (nie rusza Dokumentów ani ustawień użytkownika), puszcza te same sprawdziany na prawdziwych plikach, sprawdza zawartość plików na dysku, wczytywanie zmian z zewnątrz i tworzy `okno.png`, `okno-ciemne.png`, `podglad.png` oraz `proba.pdf` w folderze wyników, a na długim piśmie porównuje liczbę stron podglądu wydruku z prawdziwym PDF:
   `npx electron scripts/sprawdzian-program.js <folder na wyniki>` (na Macu Michała Electronem z Modo — patrz `CLAUDE.md`). Wynik ma brzmieć „W porządku.”. Cofanie prawdziwymi klawiszami (⌘Z / Ctrl+Z), przyciskami i menu sprawdza osobny `scripts/sprawdzian-cofania.js <folder na wyniki>` — uruchamiaj go po każdej zmianie w skrótach, menu albo edytorze. Obejrzyj zrzuty i PDF, jeśli zmiana dotyczyła wyglądu albo wydruku.
3. Nowy przypadek dopisuj tam, gdzie da się go sprawdzić: wszystko, co dotyczy dysku, okna programu i PDF — w skrypcie; reszta — w `kajetTest.sprawdziany()`.

## Zasady
- Oczekiwany wynik opisuje, jak ma być, a nie to, co program robi dziś.
- Sprawdziany sprzątają po sobie: po przebiegu w folderze zostają tylko pliki, które były na początku.
