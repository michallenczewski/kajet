// Sprawdzian w prawdziwym programie (nie w przeglądarce): uruchamia Kajet na folderze tymczasowym,
// puszcza kajetTest.sprawdziany() na prawdziwych plikach, sprawdza pliki na dysku, robi zrzut okna i próbny PDF.
// Niczego nie zmienia w Dokumentach ani w ustawieniach użytkownika.
// Uruchomienie: npx electron scripts/sprawdzian-program.js [folder na wyniki]
const { app, BrowserWindow } = require('electron');
const fs = require('fs'), path = require('path'), os = require('os');
const out = process.argv[2] || fs.mkdtempSync(path.join(os.tmpdir(), 'kajet-sprawdzian-'));
const data = path.join(out, 'dane'), ud = path.join(out, 'ustawienia');
fs.rmSync(data, { recursive: true, force: true }); fs.rmSync(ud, { recursive: true, force: true });
fs.mkdirSync(path.join(data, 'Pisma'), { recursive: true }); fs.mkdirSync(path.join(data, 'Notatki'), { recursive: true }); fs.mkdirSync(ud, { recursive: true });
const LIST = '# Wniosek o naprawę oświetlenia\n\nSzanowni Państwo,\n\nzwracam się z prośbą o **pilną naprawę oświetlenia** na klatce schodowej B. Od trzech tygodni na półpiętrach między drugim a czwartym piętrem nie działa żadna lampa.\n\n## Co nie działa\n\n- lampy na półpiętrach,\n- czujnik ruchu.\n\n> Zarząd usuwa awarie niezwłocznie po zgłoszeniu.\n\nZ poważaniem\\\nAnna Nowak\n';
fs.writeFileSync(path.join(data, 'Pisma', 'Wniosek.md'), LIST);
fs.writeFileSync(path.join(data, 'Notatki', 'Kontakty.md'), '# Kontakty\n\n- administrator: p. Wójcik\n');
fs.writeFileSync(path.join(ud, 'ustawienia.json'), JSON.stringify({ dir: data }));
app.setPath('userData', ud);
require('../main.js');
const bad = [], ok = (c, m) => { if (!c) bad.push(m); };
app.whenReady().then(async () => {
  try {
    await new Promise(r => setTimeout(r, 1500));
    const w = BrowserWindow.getAllWindows()[0], js = c => w.webContents.executeJavaScript(c);
    await js('kajetTest.ready()');
    const st = await js('kajetTest.state()');
    ok(st.cur && st.cur.name === 'Wniosek', 'program otwiera pismo z folderu, jest: ' + JSON.stringify(st.cur));
    ok(st.docs.length === 2, 'lista ma dwa pliki z dysku, jest: ' + st.docs.join(', '));
    ok(await js('document.fonts.check("19px Newsreader")') && await js('[...document.fonts].some(f => f.family.includes("Newsreader") && f.status === "loaded")'), 'krój Newsreader wczytuje się z plików programu');
    // otwarcie i zapis bez zmian nie rusza pliku
    ok(fs.readFileSync(path.join(data, 'Pisma', 'Wniosek.md'), 'utf8') === LIST, 'samo otwarcie nie zmienia pliku');
    ok(await js('kajetTest.md()') === LIST.trim(), 'treść pliku przechodzi przez edytor bez zmian');
    // pisanie → plik na dysku
    await js('kajetTest.type("Dopisek. ")'); await js('kajetTest.flush()');
    ok(fs.readFileSync(path.join(data, 'Pisma', 'Wniosek.md'), 'utf8').includes('Dopisek. '), 'wpisany tekst trafia do pliku na dysku');
    ok(!fs.readdirSync(path.join(data, 'Pisma')).some(f => f.endsWith('.tmp')), 'po zapisie nie zostają pliki tymczasowe');
    for (const b of await js('kajetTest.sprawdziany()')) bad.push(b);
    ok(fs.readdirSync(path.join(data, 'Pisma')).join() === 'Wniosek.md' && fs.readdirSync(path.join(data, 'Notatki')).join() === 'Kontakty.md', 'po sprawdzianach w folderze zostają tylko pliki wyjściowe, jest: ' + fs.readdirSync(path.join(data, 'Pisma')) + ' | ' + fs.readdirSync(path.join(data, 'Notatki')));
    // plik zmieniony poza Kajetem wczytuje się po powrocie do okna
    await js('kajetTest.beside("notatki", "Kontakty")'); await new Promise(r => setTimeout(r, 30));
    fs.writeFileSync(path.join(data, 'Notatki', 'Kontakty.md'), '# Kontakty\n\nzmienione na zewnątrz\n'); fs.writeFileSync(path.join(data, 'Notatki', 'Nowa z zewnątrz.md'), 'x');
    await js('kajetTest.reload()');
    ok((await js('kajetTest.state()')).docs.includes('notatki/Nowa z zewnątrz'), 'plik dodany poza Kajetem pojawia się na liście');
    ok((await js('kajetTest.besideMd()')).includes('zmienione na zewnątrz'), 'otwarta notatka wczytuje treść zmienioną poza Kajetem, jest: ' + await js('kajetTest.besideMd()'));
    // nazwy, których Kajet sam by nie nadał (znak zapytania, dwie spacje), wskazują dokładnie swój plik
    fs.writeFileSync(path.join(data, 'Pisma', 'Co dalej.md'), 'bez znaku'); if (process.platform !== 'win32') fs.writeFileSync(path.join(data, 'Pisma', 'Co dalej?.md'), 'ze znakiem'); fs.writeFileSync(path.join(data, 'Pisma', 'Dwie  spacje.md'), 'spacje');
    await js('kajetTest.reload()');
    if (process.platform !== 'win32') { await js('kajetTest.open("pisma", "Co dalej?")'); ok(await js('kajetTest.md()') === 'ze znakiem', 'plik ze znakiem zapytania otwiera się jako on sam, jest: ' + await js('kajetTest.md()')); }
    await js('kajetTest.open("pisma", "Dwie  spacje")'); ok(await js('kajetTest.md()') === 'spacje', 'plik z dwiema spacjami w nazwie się otwiera');
    await js('kajetTest.type("! ")'); await js('kajetTest.flush()'); ok(fs.readFileSync(path.join(data, 'Pisma', 'Dwie  spacje.md'), 'utf8').startsWith('! spacje') && fs.readFileSync(path.join(data, 'Pisma', 'Co dalej.md'), 'utf8') === 'bez znaku', 'zapis trafia do właściwego pliku');
    // plik znika z dysku, a w oknie są zmiany: tekst zostaje zapisany na nowo
    fs.unlinkSync(path.join(data, 'Pisma', 'Dwie  spacje.md')); await js('kajetTest.type("ratunek ")'); ok(await js('kajetTest.flush()'), 'zapis po zniknięciu pliku się udaje');
    ok(fs.readFileSync(path.join(data, 'Pisma', (await js('kajetTest.state()')).cur.name + '.md'), 'utf8').includes('ratunek'), 'tekst pisma, którego plik zniknął, trafia do nowego pliku');
    // kolumny z tekstem, który sam się przelewa, także przez granicę kartki: podgląd i PDF mają tyle samo stron
    const FLOWDOC = '# Regulamin\n\n' + Array.from({ length: 6 }, (x, i) => 'Wstęp ' + (i + 1) + '. Zwracam się z prośbą o pilną naprawę oświetlenia na klatce schodowej B, bo od trzech tygodni nie działa żadna lampa.').join('\n\n') +
      '\n\n::: kolumny\n' + Array.from({ length: 40 }, (x, i) => 'Punkt ' + (i + 1) + '. Mieszkańcy zgłaszają awarie administratorowi, a ten usuwa je niezwłocznie po zgłoszeniu i informuje o terminie.').join('\n\n') + '\n\n:::\n\nZakończenie pisma.';
    fs.writeFileSync(path.join(data, 'Pisma', 'Płynące.md'), FLOWDOC); await js('kajetTest.reload()'); await js('kajetTest.open("pisma", "Płynące")');
    ok(await js('kajetTest.md()') === FLOWDOC, 'pismo z płynącymi kolumnami przechodzi przez edytor bez zmian');
    const fp = await js('document.fonts.ready.then(() => kajetTest.pages())'); await js('kajetTest.preview(true)'); await new Promise(r => setTimeout(r, 400));
    fs.writeFileSync(path.join(out, 'podglad-kolumny.png'), (await w.webContents.capturePage()).toPNG()); await js('kajetTest.preview(false)'); await js('kajetTest.preparePrint()');
    const fpdf = await w.webContents.printToPDF({ pageSize: 'A4', printBackground: false, preferCSSPageSize: true }); fs.writeFileSync(path.join(out, 'proba-kolumny.pdf'), fpdf);
    const fpp = (fpdf.toString('latin1').match(/\/Type\s*\/Page\b(?!s)/g) || []).length;
    ok(fp >= 2 && fpp === fp, 'płynące kolumny: podgląd i PDF mają tyle samo stron, podgląd: ' + fp + ', PDF: ' + fpp);
    // prawdziwy plik Worda: na Macu robi go systemowy textutil (spakowany, z własnymi stylami) — treść ma przejść w całości
    if (process.platform === 'darwin') {
      const html = path.join(out, 'wzor.html'), docx = path.join(out, 'wzor.docx');
      fs.writeFileSync(html, '<html><head><meta charset="utf-8"></head><body><p style="text-align:right">Warszawa, 27 listopada 2026</p><p style="text-align:center"><b>Wniosek o naprawę</b></p><p>Zwracam się z prośbą o <b>pilną naprawę</b> oświetlenia i <i>szybką odpowiedź</i>. Zażółć gęślą jaźń.</p><p>Z poważaniem</p></body></html>');
      require('child_process').execFileSync('/usr/bin/textutil', ['-convert', 'docx', '-output', docx, html]);
      const bytes = [...fs.readFileSync(docx)];
      await js('kajetTest.drop([{ name: "Wzór z Worda.docx", bytes: ' + JSON.stringify(bytes) + ' }])');
      const got = await js('kajetTest.md()'), file = path.join(data, 'Pisma', 'Wzór z Worda.md');
      ok(fs.existsSync(file) && fs.readFileSync(file, 'utf8') === got, 'pismo z pliku Worda zapisuje się jako plik .md');
      ok(got.includes('-> Warszawa, 27 listopada 2026') && /-> \*\*Wniosek o naprawę\*\* <-/.test(got) && got.includes('**pilną naprawę**') && got.includes('*szybką odpowiedź*') && got.includes('Zażółć gęślą jaźń.') && got.includes('Z poważaniem'), 'prawdziwy plik .docx: treść, pogrubienie, kursywa i wyrównanie przechodzą, jest: ' + JSON.stringify(got));
    }
    // zrzut okna i próbny PDF (ten sam arkusz druku co „Zapisz jako PDF”)
    await js('kajetTest.open("pisma", "Wniosek")'); await new Promise(r => setTimeout(r, 400));
    await js('kajetTest.type("")'); await new Promise(r => setTimeout(r, 150));
    fs.writeFileSync(path.join(out, 'okno.png'), (await w.webContents.capturePage()).toPNG());
    await js('kajetTest.theme("dark")'); await new Promise(r => setTimeout(r, 400));
    fs.writeFileSync(path.join(out, 'okno-ciemne.png'), (await w.webContents.capturePage()).toPNG());
    // długie pismo z kolumnami, wyrównaniem i nową stroną: liczba stron w podglądzie = liczba stron w prawdziwym PDF
    const LONG = '::: kolumny\nAnna Nowak\\\nul. Zielna 14 m. 23\n\n+++\n-> Warszawa, 27 listopada 2026\n\nZarząd Wspólnoty Mieszkaniowej\n\n:::\n\n# -> Wniosek o naprawę oświetlenia <-\n\n' +
      Array.from({ length: 34 }, (x, i) => 'Akapit numer ' + (i + 1) + '. Zwracam się z prośbą o pilną naprawę oświetlenia na klatce schodowej B, bo od trzech tygodni na półpiętrach nie działa żadna lampa, a wieczorem schody są zupełnie ciemne.').join('\n\n') +
      '\n\n---\n\n## Załącznik\n\n- zdjęcia klatki\n- wykaz zgłoszeń\n\n::: kolumny\nZałączniki: 2\n\n+++\nZ poważaniem\\\nAnna Nowak\n\n:::';
    fs.writeFileSync(path.join(data, 'Pisma', 'Długie.md'), LONG); await js('kajetTest.reload()'); await js('kajetTest.open("pisma", "Długie")');
    ok(await js('kajetTest.md()') === LONG, 'pismo z kolumnami, wyrównaniem i nową stroną przechodzi przez edytor bez zmian');
    const pages = await js('document.fonts.ready.then(() => kajetTest.pages())');
    await js('kajetTest.preview(true)'); await new Promise(r => setTimeout(r, 400));
    fs.writeFileSync(path.join(out, 'podglad.png'), (await w.webContents.capturePage()).toPNG());
    await js('kajetTest.preview(false)'); await js('kajetTest.preparePrint()');
    const pdf = await w.webContents.printToPDF({ pageSize: 'A4', printBackground: false, preferCSSPageSize: true });
    fs.writeFileSync(path.join(out, 'proba.pdf'), pdf); ok(pdf.length > 5000, 'PDF się tworzy');
    const pdfPages = (pdf.toString('latin1').match(/\/Type\s*\/Page\b(?!s)/g) || []).length;
    ok(pages >= 3 && pdfPages === pages, 'podgląd i PDF mają tyle samo stron, podgląd: ' + pages + ', PDF: ' + pdfPages);
    await js('kajetTest.theme("system")');
  } catch (err) { bad.push('wyjątek: ' + (err && err.stack || err)); }
  console.log(bad.length ? 'NIE PRZESZŁO:\n  ' + bad.join('\n  ') : 'W porządku.');
  console.log('Wyniki: ' + out);
  app.exit(bad.length ? 1 : 0);
});
