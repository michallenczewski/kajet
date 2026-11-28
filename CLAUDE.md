# Kajet — wskazówki dla asystenta

Kajet to prosty edytor pism z notatkami pod ręką: piszesz w środku, a notatkę masz otwartą obok. Ten plik zawiera tylko zasady Kajetu; zasady wspólne dla wszystkich programów Michała (współpraca, interfejs, ikony, wydania, technika) są w `../rodzina/claude/CLAUDE.md` — na Macu wczytują się same jako `~/.claude/CLAUDE.md`; jeśli ich nie widzisz, przeczytaj ten plik. Procedury są w `.claude/skills/`, stali pomocnicy w `.claude/agents/`, opis budowy w `ARCHITEKTURA.md`, pierwotny opis pomysłu w `projekt/HANDOVER.md`.

## Współpraca

- Zakres trzymamy wąsko: edytor i notatki. Bez integracji z innymi programami, biblioteki przepisów, szablonów pism, wtyczek i własnej synchronizacji (synchronizuje chmura, w której leży folder). Jeśli prośba wychodzi poza to, powiedz o tym Michałowi, zanim zaczniesz.
- Typografia edytora jest najważniejsza: krój, szerokość kolumny, interlinia i marginesy mają pierwszeństwo przed nowymi funkcjami.
- W interfejsie mówimy „pismo” i „notatka” (po angielsku „letter” i „note”). W kodzie rodzaje nazywają się `pisma` i `notatki`.
- Animacje, reakcje przycisków, podpowiedzi i okienka: umiejętność `rodzina-interfejs` (wytyczne i wzorzec przycisków leżą w `../rodzina/`). W opisach dla Maca i Windows: Finder / Eksplorator.

## Jak pracujemy

- Zmiana w interfejsie: sprawdź ją w przeglądarce (`test-w-przegladarce`) i uruchom `kajetTest.sprawdziany()`.
- Zmiana w zapisie plików, oknie programu, wydruku albo PDF: sprawdzian w prawdziwym programie (`sprawdziany`).
- Zgłoszony błąd najpierw staje się przypadkiem w sprawdzianach, dopiero potem go naprawiamy (`sprawdziany`).
- Nowy napis w interfejsie: `tlumaczenia`.
- Nowa wersja: tylko na prośbę Michała (`wydanie`).
- Przed większą zmianą przeczytaj `ARCHITEKTURA.md`. Większą zmianę albo zmianę w skryptach daj do przejrzenia agentowi `recenzent`.

## Zasady kodu

- Pisma i notatki to zwykłe pliki Markdown (`.md`) w folderze użytkownika, w podfolderach `Pisma` i `Notatki`. Nie ma bazy danych ani własnego formatu; nazw tych podfolderów nie zmieniaj i nie tłumacz.
- Kajet nie zmienia pliku, którego użytkownik nie edytował: samo otwarcie nie zapisuje. Zapis jest atomowy (plik tymczasowy, potem podmiana) i nigdy nie tworzy pliku, którego już nie ma.
- Treść przechodzi przez edytor bez strat: Markdown wczytany i zapisany bez zmian w tekście ma wyjść taki sam. Każda nowa możliwość formatowania dostaje przypadek w sprawdzianach.
- Znaczniki formatowania (`#`, `**`, `-`, `>`) pokazywane na ekranie to ozdobniki — nigdy nie są częścią tekstu.
- Poza zwykły Markdown wychodzą tylko: dwie kolumny (`::: kolumny` / `+++` / `:::`), wyrównanie (`-> tekst`, `-> tekst <-`) i nowa strona (`---`). Nie dodawaj kolejnych własnych znaczników bez rozmowy z Michałem (sygnał 4 w `ARCHITEKTURA.md`).
- Każdy napis w interfejsie przechodzi przez `_t('…')` z polskim kluczem i ma tłumaczenie w `renderer/lang/en.js`.
- Kartka ma jeden wygląd (`.paper` w `renderer/style.css`) wspólny dla podglądu wydruku, druku i PDF. Podgląd ma łamać wiersze i strony tak samo jak PDF — po każdej zmianie w `.paper` porównaj je sprawdzianem w programie.
- Program sam sprawdza nowe wersje w wydaniach GitHuba (`releases/latest`) i szuka pliku `Kajet-<wersja>-win-x64.exe` albo `Kajet-<wersja>-mac-<arm64|x64>.dmg`. Nie zmieniaj tych nazw ani nie oznaczaj wydań jako szkic czy wersja wstępna.
- Każda funkcja, którą da się sprawdzić bez myszy, ma polecenie w `window.kajetTest`.

## Biblioteki i licencje

- Kajet ma licencję MIT. Biblioteki leżą jako gotowe pliki w `renderer/vendor/` (ProseMirror i markdown-it — MIT, krój Newsreader — OFL), każda ze swoją licencją; wersje i źródło są w `ARCHITEKTURA.md`, a pobiera je `scripts/pobierz-biblioteki.sh`. Nowe zależności tylko na licencjach zgodnych z MIT.
- `package-lock.json` trzymamy w repozytorium; tworzy go i odświeża workflow `package-lock.json` w GitHub Actions.
- Na Macu Michała Node.js leży w `~/.local/node/bin` (nie ma go w zwykłej ścieżce). Gdyby go zabrakło, skrypty da się uruchomić Electronem z sąsiedniego Modo: `ELECTRON_RUN_AS_NODE=1 ../modo/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron scripts/<skrypt>` (skrypty `.mjs`) albo tym samym plikiem bez zmiennej (skrypty, które otwierają okno: `ikony.js`, `sprawdzian-program.js`, sam program: `… Electron .`).
