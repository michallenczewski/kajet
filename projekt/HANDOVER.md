# Kajet — handover do Claude Code

Kajet to prosty edytor tekstu połączony z notatkami. Powstaje głównie do pisania pism osiedlowych, wypełniania formularzy i robienia notatek z przepisów, ale jest ogólnym, spokojnym narzędziem do pisania. Należy do pakietu małych programów razem z Gapą, Modo, Blatem i Rysiem, więc ma wyglądać i zachowywać się jak one.

## Idea w jednym zdaniu

Piszesz po prawej, a notatki masz zawsze pod ręką po lewej. Nic więcej: bez integracji, bez biblioteki przepisów i bez szablonów. Formatowanie tekstu zostaje w rękach użytkownika.

## Zakres v1

1. **Dwa rodzaje plików:** pisma, czyli dłuższe teksty do wysłania, oraz notatki, czyli krótkie zapiski. Oba są zwykłymi plikami Markdown (`.md`) w jednym folderze na dysku, który wybiera użytkownik. Nie ma bazy danych ani własnego formatu, więc pliki da się otworzyć czymkolwiek i trzymać w chmurze.
2. **Układ okna:** cienki górny pasek jak w Gapie (kierunek „A”), z lewej wąska lista pism i notatek z wyszukiwaniem, a w centrum edytor. Notatkę da się otworzyć w bocznym panelu obok pisanego pisma, bo to jest sedno appki: pisać pismo i jednocześnie zerkać do notatki.
3. **Edytor:** prosty, z lekkim formatowaniem (nagłówki, pogrubienie, kursywa, listy, cytat). Markdown pod spodem, ale widok bez widocznych znaczników albo z wyciszonymi znacznikami, do decyzji przy prototypie. Ma działać autosave i undo.
4. **Wyszukiwanie** pełnotekstowe po wszystkich plikach, dostępne skrótem.
5. **Wyjście:** wydruk i eksport do PDF z porządnym układem strony A4 (marginesy, ten sam krój co w edytorze). Eksport do DOCX jest opcjonalny, jako ostatni punkt v1, bo urzędy często chcą Worda.
6. **Tryb jasny i ciemny.**

## Poza zakresem

Integracje z innymi appkami, biblioteka przepisów, szablony pism, współpraca w czasie rzeczywistym, synchronizacja (robi ją chmura, w której leży folder), wtyczki.

## Typografia — priorytet

Kroje mają sprawiać przyjemność przy pisaniu, czytaniu i patrzeniu. Proponowany punkt wyjścia:

- tekst w edytorze: **Newsreader** (szeryfowy, do długiego czytania na ekranie, pełne polskie znaki), alternatywnie Source Serif 4;
- interfejs: ten sam krój bezszeryfowy co w pozostałych appkach pakietu;
- wygodna szerokość kolumny tekstu (ok. 60–72 znaki), hojna interlinia (ok. 1,6) i spokojne marginesy;
- fonty dołączone do aplikacji (OFL), a nie ładowane z sieci.

## Wygląd i interakcje — wspólne z pakietem

- Wytyczne interakcji: `blat-app/projekt/WYTYCZNE_INTERAKCJE.md` (animacje, reakcja na kliknięcie, hover, opisy narzędzi po najechaniu). Wkleić lub zlinkować na starcie.
- Jeden przycisk ustawień w prawym górnym rogu (jak w Rysiu i Modo), a w jego menu motyw i skróty.
- Ikona tej samej wielkości co pozostałe appki pakietu, bez gradientów, z tłem żywym albo neutralnym.
- Styl: czysty, powściągliwy, bez dekoracji.

## Technologia

- Electron, tak jak Gapa. Musi działać na Macu (dom) i na Windowsie (biuro).
- Edytor: sprawdzić gotowe open-source'owe rozwiązania (np. CodeMirror 6 albo ProseMirror/Tiptap) zamiast pisać własny.
- Nowe publiczne repo `michallenczewski/kajet` na licencji MIT, tak jak Gapa.
- Instalatory budować dopiero na prośbę, a nie po każdej poprawce.

## Logo

W folderze `logo/` są cztery kierunki, wszystkie na pomyśle migającego kursora i litery:

- **A**: wersalik K z szeryfem, kursor tuż za literą;
- **B**: małe k, którego pionowa kreska jest kursorem (faworyt; najlepsze na ikonę);
- **C**: znak słowny „kajet” z kursorem na końcu;
- **D**: ikona aplikacji z „a” i kursorem, wersja ciemna i jasna.

Kursor jest w akcencie `#2F55D4` (alternatywy: `#1A1A1A`, `#C2410C`). W SVG kursor miga przez animację CSS w samym pliku, więc na statyczną ikonę trzeba go zatrzymać. Wersje A, C i D używają kroju Newsreader jako tekstu, więc przed finalizacją trzeba zamienić litery na krzywe. Wybór kierunku jeszcze nie zapadł; ikonę trzeba dopasować wielkością do reszty pakietu.

## Pierwsze kroki dla Claude Code

1. Założyć repo i szkielet Electron w strukturze jak w Gapie.
2. Zrobić okno z listą, edytorem i panelem notatki na prawdziwych plikach `.md`.
3. Dopracować typografię edytora, zanim powstanie cokolwiek więcej.
4. Dodać wyszukiwanie, eksport PDF i wydruk, motywy, a na końcu ikonę.
