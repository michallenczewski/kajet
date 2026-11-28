# Kajet

Prosty edytor pism z notatkami pod ręką. Piszesz w środku, a notatkę masz otwartą obok. Dla macOS i Windows.

Kajet należy do rodziny małych programów razem z [Gapą](https://github.com/michallenczewski/gapa), Modo, Blatem i Rysiem — wygląda i zachowuje się tak jak one.

## Co potrafi

- **Pisma i notatki** to zwykłe pliki Markdown (`.md`) w jednym folderze, który wybierasz (domyślnie `Dokumenty/Kajet`, podfoldery `Pisma` i `Notatki`). Bez bazy danych i własnego formatu: pliki otworzysz czymkolwiek i możesz trzymać w chmurze.
- **Notatka obok**: każdą notatkę (albo inne pismo) da się otworzyć w panelu po prawej i zerkać do niej podczas pisania.
- **Lekkie formatowanie**: nagłówki, pogrubienie, kursywa, listy, cytat. Na ekranie widać czysty tekst; w ustawieniach można włączyć szare znaczniki formatowania.
- **To, czego potrzebują pisma**: fragment w dwóch kolumnach — tekst sam przelewa się z lewej do prawej, a ⌘Enter / Ctrl+Enter dzieli go ręcznie (nadawca i adresat, załączniki i podpis), wyrównanie do lewej, środka i prawej, nowa strona, justowanie na wydruku.
- **Szukanie** we wszystkich pismach i notatkach naraz.
- **Przeciąganie plików**: plik `.txt`, `.md` albo `.docx` (Word) upuszczony na okno staje się nowym pismem (upuszczony na listę notatek — notatką). Kajet robi kopię, oryginał zostaje. Z pliku Worda przechodzi treść i podstawowe formatowanie, bez krojów, tabel i obrazków.
- **Podgląd wydruku** pokazuje pismo jako kartki A4 z prawdziwym podziałem na strony; przy liczniku słów jest liczba stron.
- **Wydruk i PDF** na stronie A4, tym samym krojem co na ekranie (Newsreader), z numerami stron w dłuższych pismach.
- Zapisuje samo, cofa i ponawia, ma jasny i ciemny motyw, po polsku i po angielsku.

## Skróty

| | macOS | Windows |
|---|---|---|
| Nowe pismo | ⌘N | Ctrl+N |
| Nowa notatka | ⇧⌘N | Ctrl+Shift+N |
| Szukaj we wszystkim | ⌘F | Ctrl+F |
| Podgląd wydruku | ⇧⌘P | Ctrl+Shift+P |
| Drukuj | ⌘P | Ctrl+P |
| Nowa strona; w kolumnach: reszta tekstu do prawej kolumny | ⌘Enter | Ctrl+Enter |
| Druga kolumna | Tab | Tab |
| Pogrubienie, kursywa | ⌘B, ⌘I | Ctrl+B, Ctrl+I |
| Otwórz obok | ⌥ + klik na liście | Alt + klik na liście |

W tekście: `#` i spacja robi nagłówek, `-` i spacja listę, `>` i spacja cytat.

## Uruchamianie z kodu

```
npm install
npm start
```

Wersja przeglądarkowa do testów interfejsu: `npm run web` (http://localhost:8771).

## Licencja

MIT. Biblioteki w `renderer/vendor/` mają własne licencje (ProseMirror i markdown-it — MIT, krój Newsreader — SIL OFL 1.1).
