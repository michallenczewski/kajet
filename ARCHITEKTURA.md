# Architektura Kajetu

Stan na listopad 2026, wersja 0.1.

## Jak Kajet jest zbudowany

Kajet to aplikacja Electron (okno z przeglądarką Chromium plus Node.js do obsługi dysku), jeden kod dla macOS i Windows, bez kroku budowania.

- **Proces główny (`main.js`)**: okno, pliki na dysku (lista, odczyt, zapis atomowy, nowy plik, zmiana nazwy, kosz), wybór folderu, wydruk i PDF, sprawdzanie aktualizacji, zapis przed zamknięciem okna.
- **`preload.js`** to wąski most: okno dostaje tylko wystawione tam funkcje (`window.api`).
- **Okno (`renderer/`)**: HTML, CSS i JavaScript w modułach, bez frameworka.
  - `index.html` — układ okna i mapa importów bibliotek edytora,
  - `style.css` — wygląd, kroje, arkusz wydruku,
  - `editor.js` — edytor (ProseMirror), zamiana Markdown ↔ dokument, znaczniki formatowania,
  - `app.js` — lista, otwieranie i zapis, notatka obok, szukanie, menu, skróty, polecenia testowe `window.kajetTest`,
  - `i18n.js`, `lang/en.js` — napisy po polsku z wersją angielską,
  - `web-api.js` — zastępczy `window.api` dla wersji przeglądarkowej (pliki w pamięci karty), tylko do testów.
- **Wydania** buduje GitHub Actions po ręcznym uruchomieniu workflow „Buduj instalatory” (umiejętność `wydanie`).

## Pliki użytkownika

Folder wybrany przez użytkownika (domyślnie `Dokumenty/Kajet`) ma dwa podfoldery: `Pisma` i `Notatki`. Każde pismo i każda notatka to jeden plik `.md`; nazwa pliku jest nazwą widoczną na liście. Nie ma bazy danych, indeksu ani plików pomocniczych — folder można trzymać w chmurze i otwierać czymkolwiek.

- **Lista i szukanie**: przy starcie i przy każdym powrocie do okna proces główny czyta wszystkie pliki (do 2 MB każdy) i oddaje je oknu razem z treścią. Szukanie pełnotekstowe to zwykłe przeszukanie tych tekstów w pamięci. Przy setkach plików wystarczy; przy tysiącach trzeba będzie czytać treść leniwie albo trzymać indeks (sygnał 2 niżej).
- **Zapis**: 0,6 s po ostatnim naciśnięciu klawisza, a także przed przełączeniem pisma, zmianą nazwy i zamknięciem okna. Atomowo (plik tymczasowy, `fsync`, podmiana; na Windows kilka prób). Zapis nie tworzy pliku, którego już nie ma. Samo otwarcie niczego nie zapisuje.
- **Zmiany z zewnątrz**: po powrocie do okna lista jest czytana na nowo; otwarte pismo bez niezapisanych zmian wczytuje nową treść, pismo z niezapisanymi zmianami zostaje, jak jest (wygrywa to, co w oknie).
- **Stan okna** (motyw, znaczniki, ostatnio otwarte pismo i notatka) leży w `localStorage`; folder i położenie okna w `ustawienia.json` w danych programu.

## Edytor

ProseMirror ze schematem z `prosemirror-markdown` (CommonMark: nagłówki, pogrubienie, kursywa, listy, cytat, łamanie wiersza, link, kod). Na ekranie widać sformatowany tekst, na dysk idzie Markdown.

- Dwa edytory w oknie: pismo w środku i notatka obok; każdy ma własną historię cofania, zerowaną przy otwarciu innego pliku.
- Opcja „Pokazuj znaczniki formatowania” dorysowuje szare `#`, `**`, `-`, `>` jako ozdobniki ProseMirror (widgety) — nie są częścią dokumentu.
- Listy zapisujemy z myślnikiem (`- `). Łamanie wiersza w akapicie (Shift+Enter) zapisuje się jako `\` na końcu wiersza.
- Na Macu w programie Cofnij i Ponów przychodzą z menu (⌘Z), więc edytor nie obsługuje tych klawiszy drugi raz (`menuUndo`).
- Znane ograniczenie: zapis normalizuje Markdown (np. `*` w listach na `-`, znaki specjalne poprzedza `\`). Plik napisany ręcznie w innym programie może więc po pierwszej edycji w Kajecie zmienić zapis, ale nie treść.

## Wydruk i PDF

Jeden arkusz `@media print` w `style.css`: widać tylko pismo, A4, marginesy 25 mm, Newsreader 12 pt, czarno na białym niezależnie od motywu. „Drukuj” to systemowe okno druku, „Zapisz jako PDF” to `printToPDF` z tym samym arkuszem. Eksportu do DOCX jeszcze nie ma (ostatni, opcjonalny punkt zakresu v1).

## Biblioteki

Gotowe pliki w `renderer/vendor/`, pobierane przez `scripts/pobierz-biblioteki.sh` z paczek npm (cdn.jsdelivr.net). Moduły ES łączy mapa importów w `index.html`; jej odcisk SHA-256 stoi w nagłówku `Content-Security-Policy` — po zmianie mapy trzeba go przeliczyć.

| Biblioteka | Wersja | Licencja |
|---|---|---|
| prosemirror-model / -state / -view / -transform | 1.25.13 / 1.4.4 / 1.44.0 / 1.12.7 | MIT |
| prosemirror-commands / -history / -keymap / -inputrules / -schema-list | 1.7.2 / 1.5.2 / 1.2.3 / 1.7.0 / 1.6.1 | MIT |
| prosemirror-markdown | 1.14.0 | MIT |
| orderedmap, rope-sequence, w3c-keyname | 2.1.1, 1.3.4, 2.2.8 | MIT |
| markdown-it (paczka `dist/browser`, z zależnościami w środku) | 15.0.3 | MIT |
| Newsreader Variable (paczka `@fontsource-variable/newsreader`: znaki łacińskie i środkowoeuropejskie, prosty i kursywa) | 5.3.0 | SIL OFL 1.1 |

## Co przeniesiono z innych programów rodziny

- Z **Blatu** (`blat-app`): szkielet `main.js` (ustawienia, zapis atomowy z ponawianiem, kolejka zapisów, zamykanie okna dopiero po zapisie, aktualizacje z wydań GitHuba, menu, zapamiętywanie położenia okna), `preload.js` jako wąski most, `i18n.js` i `scripts/tlumaczenia.mjs`, `scripts/serve.mjs`, `build/adhoc.js`, workflowy GitHub Actions, wiersze aktualizacji w menu ustawień.
- Z **Gapy**: wygląd „A” (cienki górny pasek, kolory, pasek boczny, paski przewijania), sposób renderowania ikon z jednego SVG (tu: `scripts/ikony.js`, renderuje sam Electron).
- Z **`rodzina/`**: reakcje przycisków (bloki KOPIUJ ze wzorca), podpowiedzi, menu ustawień, położenie menu pod górnym paskiem.

## Decyzja: Electron

Zakres (pisanie, lista plików, szukanie, wydruk) Electron obsługuje w całości, a wspólny kod i wygląd z resztą rodziny są ważniejsze niż rozmiar programu.

## Sygnały, że trzeba wrócić do tematu

1. **Zakres.** Prośba o integracje, szablony, bibliotekę przepisów, współpracę na żywo albo własną synchronizację — to wychodzi poza pomysł programu; najpierw rozmowa z Michałem.
2. **Liczba plików.** Start albo powrót do okna trwa zauważalnie długo (tysiące plików, wolny dysk sieciowy) — wtedy leniwe czytanie treści albo indeks.
3. **Wierność Markdownu.** Użytkownik edytuje te same pliki w innym programie i przeszkadza mu normalizacja zapisu — wtedy edytor trzeba by oprzeć na tekście źródłowym (np. CodeMirror), nie na dokumencie.
4. **Układ strony.** Potrzebne są rzeczy, których Markdown nie ma (wyrównanie do prawej dla daty, stopka, numer strony, papier firmowy) — to decyzja o formacie, nie drobna poprawka.
