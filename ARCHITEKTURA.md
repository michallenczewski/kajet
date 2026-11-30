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
  - `docx.js` — przejmowanie treści z pliku Worda,
  - `app.js` — lista, otwieranie i zapis, notatka obok, szukanie, menu, skróty, polecenia testowe `window.kajetTest`,
  - `i18n.js`, `lang/en.js` — napisy po polsku z wersją angielską,
  - `web-api.js` — zastępczy `window.api` dla wersji przeglądarkowej (pliki w pamięci karty), tylko do testów.
- **Wydania** buduje GitHub Actions po ręcznym uruchomieniu workflow „Buduj instalatory” (umiejętność `wydanie`).

## Pliki użytkownika

Folder wybrany przez użytkownika (domyślnie `Dokumenty/Kajet`) ma dwa podfoldery: `Pisma` i `Notatki`. Każde pismo i każda notatka to jeden plik `.md`; nazwa pliku jest nazwą widoczną na liście. Nie ma bazy danych, indeksu ani plików pomocniczych — folder można trzymać w chmurze i otwierać czymkolwiek.

- **Lista i szukanie**: przy starcie i przy każdym powrocie do okna proces główny czyta wszystkie pliki (do 2 MB każdy) i oddaje je oknu razem z treścią. Szukanie pełnotekstowe to zwykłe przeszukanie tych tekstów w pamięci. Przy setkach plików wystarczy; przy tysiącach trzeba będzie czytać treść leniwie albo trzymać indeks (sygnał 2 niżej).
- **Zapis**: 0,6 s po ostatnim naciśnięciu klawisza, a także przed przełączeniem pisma, zmianą nazwy i zamknięciem okna. Atomowo (plik tymczasowy, `fsync`, podmiana; na Windows kilka prób). Zapis nie tworzy pliku, którego już nie ma. Samo otwarcie niczego nie zapisuje.
- **Zmiany z zewnątrz**: po powrocie do okna lista jest czytana na nowo; otwarte pismo bez niezapisanych zmian wczytuje nową treść, pismo z niezapisanymi zmianami zostaje, jak jest (wygrywa to, co w oknie).
- **Przeciągnięty plik** `.txt` albo `.md` jest czytany w oknie (UTF-8, UTF-16 albo windows-1250) i zapisywany jako nowy plik w folderze Kajetu; `.txt` wchodzi jako zwykły tekst (`textToMd`), `.md` bez zmian. Z pliku Worda `.docx` przechodzi treść i to, co Kajet umie pokazać (`docx.js`: akapity, nagłówki, pogrubienie, kursywa, listy, wyrównanie, łamanie wiersza, podział strony; tekst z tabel jako akapity). Czytamy go sami — rozpakowanie daje przeglądarka (`DecompressionStream`), XML czyta `DOMParser` — bez dodatkowej biblioteki. Starego `.doc` Kajet nie czyta. To przejęcie treści w jedną stronę: Kajet nie zapisuje plików Worda.
- **Stan okna** (motyw, znaczniki, ostatnio otwarte pismo i notatka) leży w `localStorage`; folder i położenie okna w `ustawienia.json` w danych programu.

## Edytor

ProseMirror ze schematem z `prosemirror-markdown` (CommonMark: nagłówki, pogrubienie, kursywa, listy, cytat, łamanie wiersza, link, kod), rozszerzonym w `editor.js` o to, czego pisma potrzebują, a Markdown nie ma. Na ekranie widać sformatowany tekst, na dysk idzie zwykły tekst.

Rozszerzenia (i tylko te — patrz sygnał 4):

| Co | W pliku | W edytorze |
|---|---|---|
| fragment w dwóch kolumnach, tekst sam się przelewa | `::: kolumny`, treść, `:::` | węzeł `columns` z jedną częścią `column`; tylko na najwyższym poziomie pisma |
| to samo z ręcznym podziałem | `::: kolumny`, treść lewej, `+++`, treść prawej, `:::` | `columns` z dwiema częściami; Mod+Enter dzieli w miejscu kursora, Backspace na początku prawej skleja, Tab przechodzi między kolumnami |
| wyrównanie akapitu i nagłówka | `-> tekst` (do prawej), `-> tekst <-` (do środka) | atrybut `align` |
| nowa strona | `---` (linia pozioma Markdownu) | przerywana linia „nowa strona”; Mod+Enter |

Inny program pokaże te znaczniki jako zwykły tekst. Zapis ma jedną postać kanoniczną (puste wiersze wokół `+++` i `:::`), do której Kajet sprowadza plik przy pierwszej edycji.

- Kursor edytora jest systemowy, w kolorze akcentu (`caret-color`). Próba własnego, grubszego kursora (listopad 2026) została wycofana: niepotrzebnie przyciągał uwagę.
- Dwa edytory w oknie: pismo w środku i notatka obok; każdy ma własną historię cofania, zerowaną przy otwarciu innego pliku.
- Opcja „Pokazuj znaczniki formatowania” dorysowuje szare `#`, `**`, `-`, `>` jako ozdobniki ProseMirror (widgety) — nie są częścią dokumentu.
- Listy zapisujemy z myślnikiem (`- `). Łamanie wiersza w akapicie (Shift+Enter) zapisuje się jako `\` na końcu wiersza.
- Puste wiersze (puste akapity) w piśmie i w kolumnach zapisują się jako akapit `&nbsp;` (zwykły Markdown, nie własny znacznik), a przy wczytaniu wracają jako naprawdę puste. Kilka wierszy z Shift+Enter w pustym akapicie to `&nbsp;` w każdym wierszu, złączone łamaniem `\`. Nie zapisują się: puste wiersze z samego końca pisma (także gdy były w pliku, a pismo zostało zmienione), jedyny pusty akapit kolumny oraz puste akapity w listach i cytatach. Sam napis „&nbsp;” wpisany ręcznie dostaje `\`.
- Polecenia kolumn nie mogą zostawiać technicznych pustych akapitów, bo trafiłyby do pliku i na wydruk: `splitColumn` dzieli na brzegu akapitu, a `joinColumns` usuwa pustą kolumnę zamiast ją doklejać.
- Znane ograniczenie: zapis normalizuje Markdown (np. `*` w listach na `-`, znaki specjalne poprzedza `\`). Plik napisany ręcznie w innym programie może więc po pierwszej edycji w Kajecie zmienić zapis, ale nie treść.

## Wydruk i PDF

Kartka ma jeden wygląd — klasę `.paper` w `style.css` (A4, marginesy 25 mm, Newsreader 12 pt, czarno na białym niezależnie od motywu) — wspólny dla podglądu wydruku, druku i PDF.

- **Druk i PDF**: tuż przed drukiem `preparePrint` wkłada treść pisma (bez ozdobników edytora i bez pustych wierszy z samego końca pisma) do `#printRoot`; arkusz `@media print` pokazuje tylko ten element. „Drukuj” to systemowe okno druku, „Zapisz jako PDF” to `printToPDF`.
- **Podział na strony** liczy przeglądarka, nie nasz kod: treść płynie przez kolumny CSS o wymiarach pola tekstu kartki (160 × 247 mm, klasa `.flow`), każda kolumna to jedna strona. To ten sam mechanizm łamania co w prawdziwym druku (sieroty, wdowy, nagłówek nie zostaje sam na dole, `---` wymusza nową stronę).
- **Podgląd wydruku** rysuje każdą stronę jako kartkę z wycinkiem tego samego układu (strona *i* to układ przesunięty o *i* kolumn), pomniejszoną do szerokości okna. **Liczba stron** przy liczniku słów pochodzi z tego samego pomiaru.
- **Numery stron** („1 / 3”) są tylko w pismach dłuższych niż jedna kartka: w podglądzie jako element kartki, w druku przez `@page { @bottom-center }` (styl `#pgnum`).
- **Zgodność podglądu z drukiem** wymaga dwóch rzeczy w `.paper`: `text-rendering: geometricPrecision` i stałej wielkości optycznej kroju (`font-variation-settings: "opsz"`). Na „auto” ekran i druk dobierały wielkość optyczną inaczej i wiersze łamały się w innych miejscach. Sprawdzian w programie porównuje liczbę stron podglądu i PDF.
- **Przelewające się kolumny** na ekranie układa przeglądarka (CSS `column-count`), ale na kartce dzielimy je sami (`flowColumns` w `app.js`): strona po stronie, tyle akapitów, ile mieści się w lewej i prawej kolumnie do końca kartki; akapit można przeciąć między wierszami (nie zostawiając pojedynczego wiersza), listy i nagłówki idą w całości, a ostatnia porcja ma kolumny równej wysokości. Powód: zagnieżdżone kolumny CSS przechodzące przez granicę strony gubiły w druku akapity i pomniejszały całą stronę.
- **Justowanie** to opcja całego programu („Justuj tekst na wydruku”), działa tylko na kartce.

Eksportu do DOCX jeszcze nie ma (ostatni, opcjonalny punkt zakresu v1).

## Cofanie i pole pisania

- ⌘Z / ⇧⌘Z (Ctrl+Z, Ctrl+Shift+Z, Ctrl+Y) obsługuje sam edytor (keymap w `editor.js`), zawsze z „obsłużone”, żeby przeglądarka nie cofała po swojemu. Menu programu na Macu tylko pokazuje te skróty (`registerAccelerator: false` w `main.js`) i wysyła polecenie przy kliknięciu myszą. Wcześniej skrót szedł wyłącznie przez menu i ⌘Z potrafił nie cofać (listopad 2026). W polach nazwy i szukania ⌘Z obsługuje `app.js` (`execCommand`).
- Przyciski Cofnij / Ponów w górnym pasku (ikony z Rysia) są wyszarzone, gdy nie ma czego cofnąć albo ponowić (`canUndo` / `canRedo`).
- Odświeżenie pisma z dysku po powrocie do okna nie wczytuje treści na nowo, gdy jest taka sama — wczytanie kasowałoby historię cofania.
- Notatka obok (`.card`) ma ten sam wygląd co pole pisania: tło okna, obrys 1 px, promień 10 px.
- Pasek przewijania widać tylko podczas przewijania i sekundę po nim (klasa `.scrolling` nadawana w `app.js`, `SCROLL_HIDE`). Pasek nie ma płynnego zanikania — przeglądarka nie animuje pasków przewijania.
- Pole pisania (`main`) jest oddzielone od pasków jak obszar roboczy w Modo i Rysiu: obrys 1 px, promień 10 px, tło okna, 12 px od notatki obok i od brzegów okna.

## Strony podczas pisania i powiększenie kartki

- Przycisk „Pokaż strony” (⇧⌘L / Ctrl+Shift+L, `setPages` w `app.js`) nadaje edytorowi wymiary i krój kartki (`#ed` dostaje klasy `paper onpages`), ale zostawia kolory motywu. Kartki to cienkie obrysy (`#frames`), nie białe tło.
- Miejsca podziału nie są liczone drugi raz po swojemu: `pageLayout` układa pismo w tych samych kolumnach `.flow` co wydruk i odczytuje, od którego bloku i którego znaku zaczyna się każda następna strona. Edytor dostaje je przez `setBreaks` jako ozdobniki `.pgap` (wtyczka `strony` w `editor.js`): między blokami to `div`, w środku akapitu `span` wyświetlany jako blok dokładnie na początku wiersza. `fitGaps` nadaje im wysokość (reszta kartki + marginesy + przerwa) i ustawia obrysy z numerami.
- Żeby wiersze łamały się jak na kartce próbnej, w widoku stron edytor nie ma `text-wrap: pretty`, spacje na końcu wiersza nie zajmują miejsca (`white-space: pre-wrap`), a ozdobniki formatowania są wyłączone (zmieniają długość wierszy).
- Ograniczenie: fragmentu w kolumnach edytor nie rozcina. Jeśli kolumny przechodzą przez granicę strony, odstęp stoi za nimi i ta jedna kartka w edytorze jest dłuższa niż na wydruku; podgląd wydruku pokazuje to dokładnie.
- Znane różnice względem wydruku: puste wiersze z samego końca pisma mają w edytorze miejsce (może na nich stać kursor, więc mogą dać dodatkową kartkę), a na wydruku ich nie ma — `pageLayout` zwraca dlatego `n` (kartki w edytorze) i `pages` (strony na wydruku, pokazywane przy liczniku słów); puste akapity w listach i cytatach drukują się, ale znikają po ponownym otwarciu; przy włączonym „Justuj tekst na wydruku” ostatni wiersz kartki kończącej się w środku akapitu nie jest w edytorze rozciągnięty.
- Zabezpieczenie: `fitGaps` sprawdza, czy tekst którejś kartki nie wychodzi poza jej dolny margines (dolny odstęp ostatniego akapitu się nie liczy). Jeśli tak — raz na stan treści — strony układają się od nowa. Tak samo po doczytaniu kroju (`document.fonts` „loadingdone”). Nie zastępuje to zgodności układu: zgłoszenie z 29–30.11.2026 (śródtytuł na krawędzi kartki) brało się z pustych wierszy, które zajmowały miejsce w edytorze, a kartka próbna je pomijała. Edytor i kartka próbna muszą mieć dokładnie te same bloki. Puste wiersze pod śródtytułem trzymają się tekstu pod nimi (`.keep`).
- Kartka dopasowuje się i odstępy liczą się od nowa przy każdej zmianie szerokości pola pisania (`ResizeObserver` na `#scroll`), także gdy edytor wraca na ekran po podglądzie wydruku; przy schowanym edytorze nic się nie przelicza.
- Przy kursorze tuż za odstępem w środku akapitu Backspace obsługuje edytor (`gapBack`), bo przeglądarka nie kasuje znaku „przez” element nie do edycji.
- Powiększenie (`− 100% +` w rogu, ⌘+ / ⌘− / ⌘0, Ctrl na Windows) to CSS `zoom` na `#ed` i na notatce obok: powiększa się cała kartka, wiersze zostają te same. Pamiętane osobno dla zwykłego pisania (`zoom`) i dla widoku stron (`zoomPages`); na stronach 100% oznacza kartkę dopasowaną do szerokości okna, nie większą niż prawdziwa.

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
4. **Układ strony.** Poza Markdown wyszły już cztery rzeczy: dwie kolumny, wyrównanie, nowa strona i justowanie na wydruku (decyzja Michała, listopad 2026). To jest granica. Kolejne prośby tego rodzaju (wcięcia, rozmiar i kolor tekstu, tabele, trzy kolumny, stopka, papier firmowy) robią z Kajetu edytor układu strony — najpierw rozmowa z Michałem, nie drobna poprawka.
