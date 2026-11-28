---
name: test-w-przegladarce
description: Jak sprawdzić zmianę w interfejsie Kajetu w przeglądarce, bez uruchamiania programu. Używaj po każdej zmianie widocznej w oknie, przed zapisem zmian w repozytorium.
---

# Test w przeglądarce

1. Wersja przeglądarkowa to folder `renderer/` podany przez zwykły serwer plików. Z Node: `node scripts/serve.mjs` (port 8771, bez pamięci podręcznej). Na Macu Michała (bez Node, a serwer podglądu nie czyta Dokumentów): `sh scripts/podglad.sh <folder tymczasowy>` kopiuje `renderer/` i ten folder podaje się serwerem podglądu; po każdej zmianie skopiuj ponownie.
2. Otwórz stronę w oknie 1360 × 860. Język bierze się z przeglądarki: polski tylko przy ustawieniu `pl`.
3. W przeglądarce `renderer/web-api.js` zastępuje `window.api`: pisma i notatki żyją w pamięci karty (sześć przykładowych). Prawdziwy zapis na dysk, kosz, wybór folderu, wydruk, PDF, menu i aktualizacje sprawdzamy tylko w programie (umiejętność `sprawdziany`).
4. Steruj przez `window.kajetTest` zamiast klikania: `ready()`, `state()`, `open(rodzaj, nazwa)`, `beside(rodzaj, nazwa)`, `closeBeside()`, `newDoc(rodzaj, nazwa)`, `rename(nazwa)`, `trash(rodzaj, nazwa)`, `set(md)`, `md()`, `text()`, `type(tekst)`, `cmd('bold' | 'italic' | 'h' | 'list' | 'olist' | 'quote' | 'cols' | 'colbreak' | 'colmerge' | 'align:left' | 'align:center' | 'align:right' | 'pagebreak' | 'undo' | 'redo')`, `drop([{ name, text | bytes }], rodzaj)` (jak upuszczenie pliku na okno), `preview(v)`, `pages()`, `just(v)`, `preparePrint()`, `find(tekst)`, `typeKeys(tekst)`, `selectAll()`, `search(tekst)`, `theme('light' | 'dark' | 'system')`, `marks(v)`, `side(v)`, `settings()`, `keys(v)`, `flush()`, `reload()`. Rodzaj to `'pisma'` albo `'notatki'`. Zastępczy `api` ma `_failSave = n` — tyle następnych zapisów się nie uda.
5. Wygląd paska na Macu i Windows: podmień klasę `frame-web` na `<html>` na `frame-mac` albo `frame-win` (na Windows przyciski okna zajmują 150 px z prawej, przycisk ustawień musi się mieścić przed nimi). Sprawdź też wąskie okno (420–760 px).
6. Na koniec zawsze: `await kajetTest.sprawdziany()` ma zwrócić pustą listę, `kajetTest.state().errors` też, a w konsoli nie może być błędów strony.
7. Zmianę wyglądu obejrzyj w jasnym i ciemnym motywie (`kajetTest.theme(...)`) i z włączonymi znacznikami (`kajetTest.marks(true)`).
