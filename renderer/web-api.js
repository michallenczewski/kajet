// Wersja przeglądarkowa do testów (umiejętność `test-w-przegladarce`): ten sam zestaw co preload.js,
// ale pisma i notatki żyją w pamięci strony. W programie (Electron) window.api istnieje już wcześniej i ten plik nic nie robi.
'use strict';
if (!window.api) (() => {
  const docs = new Map();   // "rodzaj/nazwa" -> { kind, name, text, modified }
  const key = (k, n) => k + '/' + n;
  let t0 = Date.now() - 86400000 * 9;
  const put = (kind, name, text) => docs.set(key(kind, name), { kind, name, text, modified: (t0 += 86400000) });
  put('pisma', 'Zgoda na montaż markizy', '# Prośba o zgodę na montaż markizy\n\nSzanowni Państwo,\n\nproszę o zgodę na montaż markizy nad balkonem mieszkania nr 23, w kolorze zgodnym z elewacją.\n');
  put('pisma', 'Odwołanie od rozliczenia wody', '# Odwołanie od rozliczenia wody za I półrocze\n\nSzanowni Państwo,\n\nnie zgadzam się z rozliczeniem z 3 listopada. Wykazane zużycie **41 m³** jest ponad dwukrotnie wyższe niż odczyt z mojego wodomierza.\n\nProszę o ponowny odczyt w mojej obecności i korektę rozliczenia.\n');
  put('notatki', 'Sprawy na zebranie', '# Sprawy na zebranie\n\n- światło na klatce B\n- domofon — wymiana kaset\n- stojaki na rowery od podwórza\n');
  put('notatki', 'Sernik babci Hani', '# Sernik babci Hani\n\n- 1 kg twarogu, trzy razy mielonego\n- 6 jajek\n- 1 szklanka cukru\n- skórka z jednej cytryny\n\nPiec **60 minut w 170°**, studzić w uchylonym piekarniku.\n');
  put('notatki', 'Zarząd — kontakty i terminy', '# Zarząd — kontakty i terminy\n\n**Administrator:** p. Wójcik, tel. 22 555 01 43, biuro czynne wt. i czw. 16–18.\n\n## Zgłoszenia w sprawie światła\n\n- 6 XI — telefon do administracji, obiecany elektryk\n- 14 XI — drugi telefon, to samo\n- 21 XI — rozmowa z sąsiadką spod 19, też zgłaszała\n\n## Do zacytowania\n\nRegulamin wspólnoty, § 7: zarząd usuwa awarie oświetlenia części wspólnych niezwłocznie po zgłoszeniu.\n\n## Terminy\n\nZebranie wspólnoty: **15 stycznia**, godz. 18, świetlica.\n');
  put('pisma', 'Wniosek o naprawę oświetlenia', '# Wniosek o naprawę oświetlenia w klatce B\n\nWarszawa, 27 listopada 2026\n\nZarząd Wspólnoty Mieszkaniowej „Zielna 14”\\\nul. Zielna 14, 00-108 Warszawa\n\nSzanowni Państwo,\n\nzwracam się z prośbą o **pilną naprawę oświetlenia** na klatce schodowej B. Od trzech tygodni na półpiętrach między drugim a czwartym piętrem nie działa żadna lampa, a wieczorem schody są zupełnie ciemne. Mieszka tu kilkoro starszych osób, dla których to realne zagrożenie.\n\n## Co nie działa\n\n- lampy na półpiętrach 2–3 i 3–4,\n- czujnik ruchu przy wejściu od podwórza,\n- wyłącznik przy windzie na parterze.\n\nSprawę zgłaszałam telefonicznie 6 i 14 listopada. Za każdym razem usłyszałam, że elektryk „przyjdzie w tym tygodniu”.\n\n> Zarząd zapewnia sprawne działanie oświetlenia części wspólnych i usuwa awarie niezwłocznie po zgłoszeniu. — regulamin wspólnoty, § 7\n\nProszę o naprawę do *12 grudnia* oraz o informację, którego dnia elektryk będzie w budynku.\n\nZ poważaniem\\\nAnna Nowak, m. 23\n');
  const clone = d => ({ ...d });
  window.api = {
    platform: /Mac/.test(navigator.platform) ? 'darwin' : 'win32', web: true,
    async docsList() { return { dir: 'Dokumenty/Kajet (przeglądarka)', first: false, docs: [...docs.values()].map(clone) }; },
    async docRead(k, n) { const d = docs.get(key(k, n)); return d ? { text: d.text, modified: d.modified } : null; },
    // _failSave: ile następnych zapisów ma się nie udać (sprawdziany)
    _failSave: 0, _saves: 0,
    async docSave(k, n, text) { const d = docs.get(key(k, n)); if (!d) throw new Error('plik nie istnieje: ' + n); if (this._failSave > 0) { this._failSave--; throw new Error('EPERM'); }
      d.text = String(text); d.modified = Date.now(); this._saves++; return { modified: d.modified }; },
    async docNew(k, base, text) { let n = base, i = 2; while (docs.has(key(k, n))) n = base + ' ' + i++; const d = { kind: k, name: n, text: String(text || ''), modified: Date.now() }; docs.set(key(k, n), d); return clone(d); },
    async docRename(k, a, b) { b = String(b).trim(); if (a === b) return b; if (docs.has(key(k, b))) return null; const d = docs.get(key(k, a)); if (!d) throw new Error('plik nie istnieje: ' + a); docs.delete(key(k, a)); d.name = b; docs.set(key(k, b), d); return b; },
    async docTrash(k, n) { return docs.delete(key(k, n)); },
    async docReveal() {}, async dirChoose() { return null; },
    async print() { window.print(); return true; }, async pdf() { window.print(); return null; }, async pathReveal() {},
    onFlush() {}, onMenuCmd() {}, chromeColors() {}, onFullscreen() {},
    async updateGet() { return { state: 'none', current: '0.0.0-web' }; }, async updateCheck() { return { state: 'none', current: '0.0.0-web' }; }, async updateInstall() { return false; }, onUpdateStatus() {},
  };
})();
