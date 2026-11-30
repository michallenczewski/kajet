// Kajet — okno: lista pism i notatek, edytor, notatka obok, szukanie, menu, zapis.
// Reakcje przycisków i podpowiedzi przeniesione z rodzina/wzorzec_przyciskow.html i WYTYCZNE_INTERAKCJE.md.
import { createEditor, plainText, parse, serialize, textToMd } from './editor.js';
import { docxToMd } from './docx.js';

const $ = s => document.querySelector(s), root = document.documentElement;
const api = window.api, isMac = api.platform === 'darwin';
root.classList.add(api.web ? 'frame-web' : isMac ? 'frame-mac' : 'frame-win');
const store = { get(k, d) { try { const v = localStorage.getItem('kajet.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('kajet.' + k, JSON.stringify(v)); } catch (e) {} } };
const errors = [];
addEventListener('error', e => errors.push(String(e.message)));
addEventListener('unhandledrejection', e => errors.push(String(e.reason && e.reason.message || e.reason)));

/* ---------- KOPIUJ: JS — z rodzina/wzorzec_przyciskow.html (selektor: ikony + wszystkie przyciski z tekstem + wiersze listy) ---------- */
document.addEventListener('pointerdown', e => {
  const b = e.target.closest && e.target.closest('.ib, .tx, .tb, .menu button, .nav li[data-name], #folder'); if (!b || e.button || b.disabled) return;
  b.classList.add('wcis'); const t0 = performance.now();
  const up = () => { removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
    setTimeout(() => b.classList.remove('wcis'), Math.max(0, 90 - (performance.now() - t0))); };
  addEventListener('pointerup', up); addEventListener('pointercancel', up);
});
function zagraj(przycisk, klasa) {
  przycisk.classList.remove('tak', 'nie', 'wlacz', 'wylacz'); void przycisk.offsetWidth; przycisk.classList.add(klasa);
}
/* ---------- KOPIUJ: JS — koniec ---------- */
// „tak” po kliknięciu przycisku z tekstem
document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('.tb'); if (b && !b.disabled) zagraj(b, 'tak'); });
// fokus po kliknięciu myszą nie zostaje na przycisku (wytyczne-uklad-i-przyciski, punkt 5)
document.addEventListener('click', e => {
  if (e.detail === 0) return;
  const b = e.target.closest && e.target.closest('button');
  if (b && document.activeElement === b) b.blur();
}, true);

/* ---------- podpowiedź po zatrzymaniu kursora (WYTYCZNE_INTERAKCJE, punkt 6) ---------- */
let hintT = 0, hintEl = null, hintLast = 0;
function hintShow(el) {
  const h = document.getElementById('hint'), t = el.dataset.tipText || ''; if (!t) return;
  const m = t.match(/^(.*?)\s*\(([^)]+)\)$/);
  h.innerHTML = ''; const n = document.createElement('span'); n.textContent = m ? m[1] : t; h.appendChild(n);
  if (m) { const k = document.createElement('kbd'); k.textContent = m[2]; h.appendChild(k); }
  h.classList.add('on'); const r = el.getBoundingClientRect(), w = h.offsetWidth, hh = h.offsetHeight;
  const below = r.bottom + 8 + hh < innerHeight;
  h.style.left = Math.max(6, Math.min(innerWidth - w - 6, r.left + r.width / 2 - w / 2)) + 'px';
  h.style.top = (below ? r.bottom + 6 : r.top - hh - 6) + 'px';
}
function hintHide() { clearTimeout(hintT); if (hintEl) hintLast = Date.now(); hintEl = null; document.getElementById('hint').classList.remove('on'); }
document.addEventListener('pointerover', e => {
  const el = e.target.closest && e.target.closest('.ib, #docName, #folder'); if (!el || el === hintEl) return;
  if (el.title) { el.dataset.tipText = el.title; el.removeAttribute('title'); }
  hintHide(); hintEl = el;
  hintT = setTimeout(() => { if (hintEl === el) hintShow(el); }, Date.now() - hintLast < 400 ? 0 : 500);
});
document.addEventListener('pointerout', e => { const el = e.target.closest && e.target.closest('.ib, #docName, #folder'); if (el && el === hintEl && !el.contains(e.relatedTarget)) hintHide(); });
addEventListener('pointerdown', hintHide, true); addEventListener('wheel', hintHide, { passive: true });

// skróty zapisujemy jako „mod+shift+N”, a pokazujemy zgodnie z systemem: ⇧⌘N na Macu, Ctrl+Shift+N na Windows
const fmtKey = k => { const p = k.split('+'); let key = p.pop(); if (key === 'klik') key = _t('klik'); key = ({ plus: '+', minus: '−' })[key] || key;
  return isMac ? p.map(x => ({ mod: '⌘', shift: '⇧', alt: '⌥' })[x]).reverse().join('') + (key.length > 1 && p.length ? ' ' : '') + key : p.map(x => ({ mod: 'Ctrl', shift: 'Shift', alt: 'Alt' })[x]).concat(key).join('+'); };
const tipText = (name, key) => _t(name) + (key ? ' (' + fmtKey(key) + ')' : '');
const setTip = (el, name, key) => { el.dataset.tipText = tipText(name, key); el.removeAttribute('title'); el.setAttribute('aria-label', _t(name)); };
for (const el of document.querySelectorAll('[data-tip]')) setTip(el, el.dataset.tip, el.dataset.key);
for (const el of document.querySelectorAll('[data-t]')) el.textContent = _t(el.dataset.t);
for (const el of document.querySelectorAll('[data-tp]')) el.placeholder = _t(el.dataset.tp);
$('#qk').textContent = fmtKey('mod+F');

let tipT = 0;
function tip(text) { const t = $('#tip'); t.textContent = text; t.classList.add('on'); clearTimeout(tipT); tipT = setTimeout(() => t.classList.remove('on'), 2600); }

/* ---------- stan ---------- */
let docs = [], dir = '', dirErr = false, lastBeside = store.get('lastBeside', null), activePane = null;
// każda operacja zmieniająca listę (nowy plik, zmiana nazwy, kosz, zmiana folderu) podbija licznik: lista czytana z dysku
// przed taką operacją jest już nieaktualna i nie może nadpisać nowszego stanu
let gen = 0;
const same = (a, b) => !!a && !!b && a.kind === b.kind && a.name === b.name;
const row = d => docs.find(x => same(x, d));
const NEW = { pisma: 'Nowe pismo', notatki: 'Nowa notatka' };

function setSaved(text, bad) { const s = $('#saved'); s.textContent = text ? _t(text) : ''; s.classList.toggle('bad', !!bad); }

// Jedno otwarte pismo albo notatka: edytor, plik, zapis po chwili bez pisania.
function makePane(mount, isMain) {
  const p = { doc: null, dirty: false, timer: 0, modified: 0, isMain };
  p.ed = createEditor(mount, {
    placeholder: () => _t(isMain ? 'Zacznij pisać…' : 'Pusta notatka'),
    onChange() { p.dirty = true; clearTimeout(p.timer); p.timer = setTimeout(() => p.flush(), 600); if (isMain) { setSaved('Zapisuję…'); count(); } },
    onState() { if (activePane === p || (isMain && !(activePane && activePane.doc))) syncFmt(); if (isMain) gapsSoon(); },
  });
  mount.addEventListener('focusin', () => { activePane = p; syncFmt(); });
  // zapisy idą po kolei; zmiany zrobione w trakcie zapisu trafiają do następnego
  let chain = Promise.resolve(true);
  p.flush = () => chain = chain.then(async () => {
    clearTimeout(p.timer);
    if (!p.doc) { p.dirty = false; return true; }
    if (!p.dirty) return true;
    const d = p.doc, text = p.ed.get(); p.dirty = false;
    const done = m => { if (p.doc !== d) return; p.modified = m; const x = row(d); if (x) { x.text = text; x.modified = m; } if (isMain && !p.dirty) setSaved('Zapisano'); renderLists(); };
    try { done((await api.docSave(d.kind, d.name, text)).modified); return true; }
    catch (err) {
      if (p.doc !== d) return true;   // pismo w tym czasie zamknięto (kosz, plik usunięty z zewnątrz) — nie ma czego ratować w tym panelu
      // plik zniknął z dysku (chmura, inny program), a w oknie są zmiany: zapisujemy je jako nowy plik, żeby tekst nie przepadł
      try {
        if (!(await api.docRead(d.kind, d.name))) {
          gen++; const nd = await api.docNew(d.kind, d.name, text), old = row(d);
          if (old) { old.name = nd.name; old.text = text; old.modified = nd.modified; } else docs.push(nd);
          d.name = nd.name; done(nd.modified); layout(); tip(_t('Pliku nie było już na dysku — zapisano go na nowo') + ': ' + nd.name); return true;
        }
      } catch (e2) {}
      p.dirty = true; if (isMain) setSaved('Nie udało się zapisać', true);
      tip(_t('Nie udało się zapisać') + ': ' + d.name); return false;
    }
  });
  p.open = async d => {
    p.ed.lock(true);   // w trakcie przełączania edytor nie przyjmuje pisania
    try {
      if (!(await p.flush())) { tip(_t('Najpierw trzeba zapisać') + ': ' + (p.doc ? p.doc.name : '')); return false; }   // poprzedni plik zostaje otwarty, żeby nic nie zginęło
      if (!d) { p.doc = null; p.ed.set(''); return true; }
      const r = await api.docRead(d.kind, d.name);
      if (!r) { tip(_t('Nie udało się otworzyć') + ': ' + d.name); return false; }
      clearTimeout(p.timer); p.dirty = false;
      p.doc = { kind: d.kind, name: d.name }; p.modified = r.modified; p.ed.set(r.text);
      const x = row(d); if (x) { x.text = r.text; x.modified = r.modified; }
      return true;
    } finally { p.ed.lock(false); }
  };
  // otwarte pismo bez niezapisanych zmian wczytuje treść zmienioną poza Kajetem (zawsze z pliku, nie z listy)
  // ta sama treść (np. chmura dotknęła tylko daty pliku): nie wczytujemy jej na nowo, bo to skasowałoby historię cofania
  p.refresh = async () => { const d = p.doc, r = d && await api.docRead(d.kind, d.name); if (r && p.doc === d && !p.dirty) { p.modified = r.modified; if (r.text !== p.ed.get()) p.ed.set(r.text); } };
  p.drop = () => { clearTimeout(p.timer); p.dirty = false; p.doc = null; p.ed.set(''); };
  return p;
}
const main = makePane($('#ed'), true), side = makePane($('#note'), false);
activePane = main;
// kliknięcie obok kolumny tekstu też stawia kursor w edytorze
$('#scroll').addEventListener('mousedown', e => { if (e.target === $('#scroll') || e.target === $('#ed')) { e.preventDefault(); main.ed.focus(); } });
$('#noteScroll').addEventListener('mousedown', e => { if (e.target === $('#noteScroll') || e.target === $('#note')) { e.preventDefault(); side.ed.focus(); } });

/* ---------- lista ---------- */
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function hl(text, q) {
  if (!q) return esc(text); const i = text.toLowerCase().indexOf(q); if (i < 0) return esc(text);
  return esc(text.slice(0, i)) + '<mark>' + esc(text.slice(i, i + q.length)) + '</mark>' + esc(text.slice(i + q.length));
}
function when(ms) {
  const d = new Date(ms), n = new Date();
  if (d.toDateString() === n.toDateString()) return _t('dzisiaj');
  return d.toLocaleDateString(_lang === 'pl' ? 'pl-PL' : 'en-GB', d.getFullYear() === n.getFullYear() ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' });
}
const plainCache = new Map();   // tekst bez znaczników, liczony raz na wersję pliku
function plain(d) { const c = plainCache.get(d); if (c && c.text === d.text) return c.plain; const v = plainText(d.text).replace(/\s+/g, ' ').trim(); plainCache.set(d, { text: d.text, plain: v }); return v; }
const SIDE_ICON = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="3.5" width="11" height="9" rx="1.5"/><path class="fill" d="M9.5 3.5h2.5a1.5 1.5 0 0 1 1.5 1.5v6a1.5 1.5 0 0 1-1.5 1.5H9.5z"/></svg>';
function renderLists() {
  const q = $('#q').value.trim().toLowerCase();
  for (const [kind, ul, n] of [['pisma', '#listP', '#nP'], ['notatki', '#listN', '#nN']]) {
    const all = docs.filter(d => d.kind === kind).sort((a, b) => b.modified - a.modified);
    $(n).textContent = all.length || '';
    let html = '';
    for (const d of all) {
      const body = plain(d); let meta = kind === 'pisma' ? when(d.modified) : (body.startsWith(d.name) ? body.slice(d.name.length).trim() : body).slice(0, 80);   // notatka zwykle zaczyna się od własnego tytułu
      if (q) { const i = body.toLowerCase().indexOf(q); if (!d.name.toLowerCase().includes(q) && i < 0) continue; if (i >= 0) meta = (i > 18 ? '…' : '') + body.slice(Math.max(0, i - 18), i + 60); }
      html += `<li data-kind="${kind}" data-name="${esc(d.name)}" class="${same(d, main.doc) ? 'sel' : ''} ${same(d, side.doc) ? 'side' : ''}"><span class="t">${hl(d.name, q)}</span><span class="m">${hl(meta, q)}</span>` +
        `<button class="ib" data-beside data-tip-text="${esc(tipText('Otwórz obok', 'alt+klik'))}" aria-label="${esc(_t('Otwórz obok'))}">${SIDE_ICON}</button></li>`;
    }
    if (!html) html = `<li class="none">${esc(_t(q ? 'Nic nie znaleziono' : kind === 'pisma' ? 'Nie ma jeszcze pism' : 'Nie ma jeszcze notatek'))}</li>`;
    $(ul).innerHTML = html;
  }
}
function firstHit() { const li = document.querySelector('#lists li[data-name]'); return li ? row({ kind: li.dataset.kind, name: li.dataset.name }) : null; }

/* ---------- otwieranie ---------- */
function layout() {
  const d = main.doc;
  $('#docName').textContent = d ? d.name : ''; $('#docName').hidden = !d || !$('#docIn').hidden;
  $('#empty').hidden = !!d; $('#scroll').hidden = !d; $('#count').hidden = !d; $('#zoom').hidden = !d;
  $('#emptyText').textContent = _t(dirErr ? 'Nie udało się otworzyć folderu z pismami.' : docs.length ? 'Wybierz pismo z listy albo zacznij nowe.' : 'Nie ma tu jeszcze żadnego pisma ani notatki.');
  $('#emptyNew').hidden = dirErr; $('#emptyDir').hidden = !dirErr;
  if (!d) setSaved('');
  document.body.classList.toggle('nonote', !side.doc);
  $('#noteBtn').setAttribute('aria-pressed', !!side.doc);
  refit();
  $('#noteName').textContent = side.doc ? side.doc.name : '';
  for (const b of document.querySelectorAll('.fmt .ib')) b.disabled = !d && !side.doc;
  $('#outBtn').disabled = !d;
  document.title = d ? d.name + ' — Kajet' : 'Kajet';
  store.set('cur', main.doc); store.set('beside', side.doc);
  renderLists(); count(); syncFmt();
  if (document.body.classList.contains('preview')) { if (d) renderPreview(); else setPreview(false); }
}
async function openMain(d, q) {
  if (d && same(d, side.doc)) { await side.flush(); if (side.dirty) return false; side.drop(); }
  const ok = await main.open(d);
  if (ok) { setSaved(d ? 'Zapisano' : ''); $('#scroll').scrollTop = 0; }
  layout();
  if (ok && q && main.ed.find(q)) main.ed.focus();
  return ok;
}
async function openBeside(d, btn) {
  if (same(d, main.doc)) { if (btn) zagraj(btn, 'nie'); tip(_t('To jest już otwarte w edytorze')); return false; }
  if (same(d, side.doc)) return closeBeside();
  const ok = await side.open(d);
  if (ok) { lastBeside = side.doc; store.set('lastBeside', lastBeside); $('#noteScroll').scrollTop = 0; }
  layout(); return ok;
}
async function closeBeside() { await side.flush(); if (side.dirty) return false; side.drop(); layout(); return true; }
async function toggleBeside() {
  if (side.doc) return closeBeside();
  const pick = (lastBeside && row(lastBeside) && !same(lastBeside, main.doc) && row(lastBeside))
    || docs.filter(d => d.kind === 'notatki' && !same(d, main.doc)).sort((a, b) => b.modified - a.modified)[0];
  if (!pick) { zagraj($('#noteBtn'), 'nie'); tip(_t('Nie ma jeszcze żadnej notatki — dodaj ją plusem przy „Notatki”')); return false; }
  return openBeside(pick);
}
async function newDoc(kind, base) {
  setPreview(false); gen++; const d = await api.docNew(kind, base || _t(NEW[kind]), '');
  docs.push(d);
  if (await openMain(d)) { if (base) main.ed.focus(); else startRename(); }
  return d;
}
async function trashDoc(d) {
  // najpierw zapis i kosz, dopiero potem zamknięcie panelu: gdy kosz zawiedzie, pismo zostaje otwarte z całą treścią
  for (const p of [main, side]) if (same(d, p.doc)) await p.flush();
  gen++;
  if (!(await api.docTrash(d.kind, d.name))) { tip(_t('Nie udało się przenieść do kosza')); layout(); return false; }
  for (const p of [main, side]) if (same(d, p.doc)) p.drop();
  docs = docs.filter(x => !same(x, d));
  if (!main.doc) await openMain(docs.filter(x => !same(x, side.doc)).sort((a, b) => b.modified - a.modified)[0] || null); else layout();
  tip(_t('Przeniesiono do kosza') + ': ' + d.name); return true;
}

/* ---------- zmiana nazwy ---------- */
function startRename() {
  if (!main.doc) return;
  const i = $('#docIn'); i.value = main.doc.name; i.hidden = false; $('#docName').hidden = true; i.focus(); i.select();
}
let renaming = false;
async function endRename(commit) {
  const i = $('#docIn'); if (i.hidden || renaming) return;
  const to = i.value.trim(), d = main.doc;
  if (commit && d && to && to !== d.name) {
    renaming = true;
    try {
      await main.flush(); gen++;
      const r = await api.docRename(d.kind, d.name, to);
      // w trakcie zmiany nazwy w edytorze mogło już stanąć inne pismo (kliknięcie na liście) — nazwę dostaje to, którego dotyczyła
      if (r == null) { tip(_t('Plik o tej nazwie już istnieje')); if (main.doc === d) { i.focus(); i.select(); return; } }
      else { const x = row(d); if (x) x.name = r;
        if (same(lastBeside, d)) { lastBeside = { kind: d.kind, name: r }; store.set('lastBeside', lastBeside); }
        d.name = r; }
    } catch (err) { tip(_t('Nie udało się zmienić nazwy')); }
    finally { renaming = false; }
  }
  i.hidden = true; layout(); if (main.doc) main.ed.focus();
}
$('#docName').onclick = startRename;
$('#docIn').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); endRename(true); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); endRename(false); } });
$('#docIn').addEventListener('blur', () => endRename(true));

/* ---------- formatowanie i licznik ---------- */
function syncFmt() {
  const p = activePane && activePane.doc ? activePane : main, a = p.doc ? p.ed.active() : {};
  for (const b of document.querySelectorAll('.fmt .ib[data-cmd]')) b.setAttribute('aria-pressed', !!a[b.dataset.cmd]);
  $('#colsBtn').setAttribute('aria-pressed', !!a.cols);
  $('#undoBtn').disabled = !p.doc || !p.ed.canUndo(); $('#redoBtn').disabled = !p.doc || !p.ed.canRedo();
}
for (const [id, c] of [['#undoBtn', 'undo'], ['#redoBtn', 'redo']]) {
  $(id).addEventListener('mousedown', e => e.preventDefault());   // przycisk nie zabiera kursora z tekstu
  $(id).onclick = () => { const p = activePane && activePane.doc ? activePane : main; if (p.doc) zagraj($(id), p.ed.cmd(c) ? 'tak' : 'nie'); syncFmt(); };
}
for (const b of document.querySelectorAll('.fmt .ib[data-cmd]')) {
  b.addEventListener('mousedown', e => e.preventDefault());   // przycisk nie zabiera kursora z tekstu
  b.onclick = () => { const p = activePane && activePane.doc ? activePane : main; if (!p.doc) return; zagraj(b, p.ed.cmd(b.dataset.cmd) ? 'tak' : 'nie'); syncFmt(); };
}
// kolumny: menu z trzema trybami — zaznaczony jest ten, w którym stoi kursor
$('#colsBtn').addEventListener('mousedown', e => e.preventDefault());
$('#colsBtn').onclick = () => toggleMenu($('#colsBtn'), () => {
  const p = activePane && activePane.doc ? activePane : main, cur = p.doc ? p.ed.active().colsMode : 'none';
  const go = c => () => { if (p.doc && !p.ed.cmd(c)) { zagraj($('#colsBtn'), 'nie'); tip(_t('Kolumny zakłada się w zwykłym tekście pisma, nie w liście ani cytacie')); } };
  return [[_t('Tekst przelewa się sam'), go('cols:flow'), cur === 'flow' ? '✓' : ''], [_t('Podziel w miejscu kursora'), go('cols:split'), cur === 'split' ? '✓' : fmtKey('mod+Enter')], '-', [_t('Bez kolumn'), go('cols:none'), cur === 'none' ? '✓' : '']];
});
$('#alignBtn').addEventListener('mousedown', e => e.preventDefault());
$('#alignBtn').onclick = () => toggleMenu($('#alignBtn'), () => {
  const p = activePane && activePane.doc ? activePane : main, cur = p.doc ? p.ed.active().align : 'left';
  return [['left', 'Do lewej'], ['center', 'Do środka'], ['right', 'Do prawej']].map(([a, n]) => [_t(n), () => p.doc && p.ed.cmd('align:' + a), cur === a ? '✓' : '']);
});
function plural(n, one, few, many) { if (_lang !== 'pl') return n === 1 ? one : many; return n === 1 ? one : (n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14)) ? few : many; }
let pages = 0, pagesFor = null, pagesT = 0;
function count() {
  if (!main.doc) { $('#count').textContent = ''; return; }
  const w = (main.ed.text().match(/[\p{L}\p{N}]+(?:[-’'][\p{L}\p{N}]+)*/gu) || []).length;
  $('#count').textContent = w + ' ' + _t(plural(w, 'słowo', 'słowa', 'słów')) + (pages && pagesFor === main.doc ? ' · ' + pages + ' ' + _t(plural(pages, 'strona', 'strony', 'stron')) : '');
  // liczba stron liczy się chwilę po ostatniej zmianie (wymaga ułożenia całego pisma na kartkach)
  // przy włączonych stronach to samo przeliczenie ustawia też odstępy między kartkami, więc robi się szybciej
  clearTimeout(pagesT); pagesT = setTimeout(() => { if (!main.doc) return; let n; if (pagesOn()) { const lay = pageLayout(); n = lay.pages; applyPages(lay); } else n = countPages(paperHtml()); if (n !== pages || pagesFor !== main.doc) { pages = n; pagesFor = main.doc; count(); } }, pagesFor !== main.doc ? 30 : pagesOn() ? 150 : 500);
}

/* ---------- kartki: podział na strony, podgląd wydruku, druk ---------- */
// Pole tekstu kartki A4 z marginesem 25 mm to 160 × 247 mm. Podział na strony liczy przeglądarka: treść płynie przez kolumny
// tej wielkości (.flow w style.css), każda kolumna to jedna strona — z tymi samymi zasadami łamania co prawdziwy wydruk.
const MM = 96 / 25.4, PAGE_W = 160 * MM, PAGE_GAP = 40 * MM;
const blankP = p => p.tagName === 'P' && !p.textContent.trim() && !p.querySelector('img');
function paperHtml(tag) {
  const t = document.createElement('div'); t.innerHTML = main.ed.html();
  if (tag) [...t.children].forEach((c, i) => { c.dataset.i = i; });   // numer bloku w piśmie — po nim widok stron odnajduje miejsce podziału
  // puste wiersze zajmują miejsce także na kartce; tylko te z samego końca pisma się nie drukują (nie dają pustej strony).
  // Widok stron (tag) liczy i te końcowe, bo może na nich stać kursor.
  if (!tag) while (t.lastElementChild && blankP(t.lastElementChild)) t.lastElementChild.remove();
  let end = t.lastElementChild; while (end && blankP(end)) end = end.previousElementSibling;
  // śródtytuł trzyma się tekstu także przez puste wiersze (keep); puste wiersze z końca pisma nie ciągną go na następną stronę
  if (end && end.nextElementSibling && /^H\d$/.test(end.tagName)) end.style.breakAfter = 'auto';
  let tailing = false;
  for (const p of t.children) {
    if (blankP(p)) { const prev = p.previousElementSibling; p.classList.add('blank'); if (!tailing && prev && (/^H\d$/.test(prev.tagName) || prev.classList.contains('keep'))) p.classList.add('keep'); }
    if (p === end) tailing = true;
  }
  return flowColumns(t.innerHTML);
}
// Kolumny, w których tekst sam się przelewa: na ekranie układa je przeglądarka (CSS column-count), ale na kartce nie można jej
// tego zostawić — przy przejściu takiego fragmentu przez granicę strony druk gubił akapity i pomniejszał całą stronę.
// Dlatego przed podglądem i drukiem dzielimy fragment sami, strona po stronie: tyle tekstu, ile mieści się w lewej i prawej
// kolumnie do końca kartki, reszta na następną; ostatnia porcja ma kolumny równej wysokości. Akapit można przeciąć między
// wierszami (splitLines), ale tak, żeby po żadnej stronie cięcia nie został pojedynczy wiersz; listy i nagłówki idą w całości.
const PAGE_H = 247 * MM;
// Dzieli akapit (już ułożony w kolumnie próbnej) na kawałki po wierszach: [dwa pierwsze], [każdy środkowy], [dwa ostatnie].
// Kawałek, po którym akapit trwa dalej, dostaje klasę „cut”, a kawałek będący dalszym ciągiem — „cont” (bez odstępu między nimi).
function splitLines(p) {
  const starts = [], r = document.createRange(), w = document.createTreeWalker(p, NodeFilter.SHOW_TEXT); let last = null, n;
  while ((n = w.nextNode())) for (let i = 0; i < n.data.length; i++) {
    r.setStart(n, i); r.setEnd(n, i + 1); const rc = r.getClientRects()[0]; if (!rc || !rc.width) continue;
    if (last === null || rc.top > last + 3) { starts.push([n, i]); last = rc.top; }
  }
  const L = starts.length; if (L < 4) return [p];
  const cuts = [0, 2]; for (let k = 3; k <= L - 2; k++) cuts.push(k);   // cięcie wolno zrobić przed wierszem 2 … L-2
  const out = [];
  for (let c = 0; c < cuts.length; c++) {
    const a = starts[cuts[c]], b = c + 1 < cuts.length ? starts[cuts[c + 1]] : null;
    r.setStart(a[0], a[1]); if (b) r.setEnd(b[0], b[1]); else r.setEnd(p, p.childNodes.length);
    const piece = p.cloneNode(false); piece.appendChild(r.cloneContents());
    if (b) piece.classList.add('cut'); if (c) piece.classList.add('cont');
    out.push(piece);
  }
  return out;
}
function flowColumns(html) {
  if (!html.includes('class="cols"')) return html;
  const m = $('#measure'); m.textContent = '';
  const f = makeFlow(html, true); m.appendChild(f);
  const probe = document.createElement('div'); probe.className = 'sheet paper'; probe.style.width = PAGE_W + 'px'; m.appendChild(probe);
  for (const block of [...f.children]) {
    if (!block.classList.contains('cols') || block.children.length !== 1) continue;   // ręcznie podzielone kolumny zostają, jak są
    const kids = [...block.firstElementChild.children]; if (!kids.length) continue;
    // wysokości akapitów w kolumnie o połowie szerokości kartki
    probe.innerHTML = '<div class="cols"><div class="col"></div><div class="col"></div></div>';
    const col = probe.querySelector('.col'); for (const k of kids) col.appendChild(k.cloneNode(true));
    for (const p of [...col.children]) if (p.tagName === 'P') { const parts = splitLines(p); if (parts.length > 1) p.replaceWith(...parts); }
    kids.length = 0; kids.push(...col.children);   // dalej układamy kawałki z kolumny próbnej
    const pk = kids, top = pk.map(k => k.offsetTop - (parseFloat(getComputedStyle(k).marginTop) || 0)), bot = pk.map(k => k.offsetTop + k.offsetHeight);
    const h = (i, j) => (j > i ? bot[j - 1] - top[i] : 0);   // wysokość akapitów i…j-1
    // ile miejsca zostało na kartce w miejscu, gdzie zaczyna się fragment
    const mark = document.createElement('div'); block.replaceWith(mark);
    const r = mark.getClientRects()[0], fr = f.getBoundingClientRect(); let room = PAGE_H - (r ? r.top - fr.top : 0) - 1;
    const chunks = []; let i = 0, fresh = false;
    if (room < h(0, 1)) { room = PAGE_H - 1; fresh = true; }   // nie mieści się nawet pierwszy akapit: całość od nowej strony
    while (i < kids.length) {
      let a = i + 1; while (a < kids.length && h(i, a + 1) <= room) a++;        // lewa kolumna: i…a-1
      let b = a; while (b < kids.length && h(a, b + 1) <= room) b++;            // prawa kolumna: a…b-1
      if (b >= kids.length) { let best = a, bh = Infinity; for (let s = i + 1; s <= kids.length; s++) { const x = Math.max(h(i, s), h(s, kids.length)); if (x < bh && h(i, s) <= room) { bh = x; best = s; } } a = best; b = kids.length; }   // ostatnia porcja: równe kolumny
      chunks.push([kids.slice(i, a), kids.slice(a, b), fresh || chunks.length > 0]); i = b; room = PAGE_H - 1;
    }
    // kawałki tego samego akapitu, które trafiły do jednej kolumny, sklejamy z powrotem w jeden akapit
    const glue = part => { const res = []; for (const k of part) { const prev = res[res.length - 1]; if (prev && prev.classList.contains('cut') && k.classList.contains('cont')) { prev.append(...k.childNodes); prev.classList.toggle('cut', k.classList.contains('cut')); } else res.push(k); } return res; };
    for (const c of chunks) { c[0] = glue(c[0]); c[1] = glue(c[1]); }
    const frag = document.createDocumentFragment();
    for (const [L, R, brk] of chunks) {
      const c = document.createElement('div'); c.className = 'cols chunk' + (brk ? ' colnext' : ''); if (block.dataset.i) c.dataset.i = block.dataset.i;
      for (const part of [L, R]) { const d = document.createElement('div'); d.className = 'col'; for (const k of part) d.appendChild(k); c.appendChild(d); }
      frag.appendChild(c);
    }
    mark.replaceWith(frag);
  }
  probe.remove(); const out = f.innerHTML; m.textContent = ''; return out;
}
function makeFlow(html, flow) { const f = document.createElement('div'); f.className = 'sheet paper' + (flow ? ' flow' : ''); f.innerHTML = html; return f; }
function countPages(html) {
  const m = $('#measure'); m.textContent = ''; const f = makeFlow(html, true); m.appendChild(f);
  const n = Math.max(1, Math.round((f.scrollWidth + PAGE_GAP) / (PAGE_W + PAGE_GAP))); m.textContent = ''; return n;
}
function renderPreview() {
  const desk = $('#desk'), html = paperHtml(), n = countPages(html), top = desk.scrollTop;
  const s = Math.max(.2, Math.min(1, (desk.clientWidth - 48) / (210 * MM)));
  desk.textContent = '';
  for (let i = 0; i < n; i++) {
    const wrap = document.createElement('div'); wrap.className = 'pwrap'; wrap.style.width = 210 * MM * s + 'px'; wrap.style.height = 297 * MM * s + 'px';
    const page = document.createElement('div'); page.className = 'page'; page.style.transform = 'scale(' + s + ')';
    const view = document.createElement('div'); view.className = 'pview';
    const f = makeFlow(html, true); f.style.transform = 'translateX(' + -i * (PAGE_W + PAGE_GAP) + 'px)';
    view.appendChild(f); page.appendChild(view);
    if (n > 1) { const nr = document.createElement('div'); nr.className = 'nr'; nr.textContent = (i + 1) + ' / ' + n; page.appendChild(nr); }
    wrap.appendChild(page); desk.appendChild(wrap);
  }
  desk.scrollTop = top; pages = n; pagesFor = main.doc;
  $('#pages').textContent = n + ' ' + _t(plural(n, 'strona', 'strony', 'stron'));
}
function setPreview(v) {
  v = !!v && !!main.doc; if (v === document.body.classList.contains('preview')) return v;
  closeMenu(); if (v) main.flush();
  document.body.classList.toggle('preview', v);
  if (v) { $('#desk').scrollTop = 0; renderPreview(); } else { refit(); main.ed.focus(); }
  return v;
}
let resizeT = 0;
addEventListener('resize', () => { clearTimeout(resizeT); resizeT = setTimeout(() => { if (document.body.classList.contains('preview')) renderPreview(); }, 150); });

/* ---------- strony podczas pisania i powiększenie kartki ---------- */
// Widok stron: edytor ma wymiary kartki, a tam, gdzie na wydruku zaczyna się następna strona, stoi odstęp. Miejsca podziału
// bierzemy z tego samego układu co wydruk (kolumny .flow): pageLayout zwraca je jako (numer bloku, numer znaku w bloku).
const SHEET_GAP = 20, pagesOn = () => document.body.classList.contains('pages');
function pageLayout() {
  const m = $('#measure'), html = paperHtml(true); m.textContent = '';
  const f = makeFlow(html, true); m.appendChild(f);
  const pitch = PAGE_W + PAGE_GAP, n = Math.max(1, Math.round((f.scrollWidth + PAGE_GAP) / pitch)), left = f.getBoundingClientRect().left;
  const col = r => Math.floor((r.left - left + 1) / pitch), out = [], range = document.createRange();   // która kolumna (strona): liczy się lewa krawędź, także dla pojedynczej litery w środku wiersza
  const add = (i, off, forced, once) => { const last = out[out.length - 1]; if (last && last.i === i && last.off === off) { if (!once && !last.once) last.skip++; } else out.push({ i, off, skip: 0, forced: !!forced, once: !!once }); };
  let cur = 0, used = 1, last = f.lastElementChild; while (last && blankP(last)) last = last.previousElementSibling;   // pages: strony na wydruku, bez pustych wierszy z końca
  if (last) { const lr = last.getClientRects(); if (lr.length) used = col(lr[lr.length - 1]) + 1; }
  for (const el of f.children) {
    const i = +el.dataset.i, rs = el.getClientRects(); if (!rs.length || !el.dataset.i) continue;
    const c0 = col(rs[0]), c1 = col(rs[rs.length - 1]), cols = el.classList.contains('cols'), prev = el.previousElementSibling;
    if (c0 > cur) {
      const forced = el.classList.contains('pb');   // ręczna nowa strona: odstęp stoi za nią, a jej podpis zostaje na dole poprzedniej kartki
      const rest = cols && prev && prev.dataset.i === el.dataset.i;   // dalsza porcja tych samych kolumn: w edytorze kolumn nie dzielimy, odstęp idzie za nie
      for (let k = cur; k < c0; k++) add(forced || rest ? i + 1 : i, 0, forced, rest);
      cur = c0;
    }
    if (c1 > cur) {
      if (cols) add(i + 1, 0, false, true);
      else {
        const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let t, idx = 0;
        while ((t = w.nextNode())) {
          range.selectNodeContents(t); const all = range.getClientRects();
          if (!all.length || col(all[all.length - 1]) <= cur) { idx += t.data.length; continue; }
          for (let k = 0; k < t.data.length; k++, idx++) {
            range.setStart(t, k); range.setEnd(t, k + 1); const rc = range.getClientRects()[0]; if (!rc || !rc.width) continue;
            const c = col(rc); if (c > cur) { for (let q = cur; q < c; q++) add(i, idx); cur = c; }
          }
        }
        for (; cur < c1; cur++) add(i + 1, 0);   // na następną stronę przeszły same łamania wiersza: granica nie może przepaść
      }
      cur = Math.max(cur, c1);
    }
  }
  m.textContent = ''; return { n, pages: used, breaks: out };
}
const edShown = () => $('#scroll').clientWidth > 0;   // edytor widać (nie jest schowany przez podgląd wydruku ani brak pisma)
function applyPages(lay) {
  if (!pagesOn() || !main.doc || !edShown()) return;
  const list = []; for (const b of lay.breaks) { const p = main.ed.posAt(b.i, b.off); if (p) list.push({ pos: p.pos, inline: p.inline, skip: b.skip, forced: b.forced }); }
  main.ed.setBreaks(list); fitGaps();
}
// Wysokość odstępów: reszta kartki pod ostatnim wierszem + dolny margines + przerwa + górny margines następnej kartki.
// Liczy się od góry, bo każdy odstęp przesuwa wszystko pod sobą. Na końcu obrysy kartek z numerami stron.
function fitGaps() {
  if (!pagesOn() || !main.doc || !edShown()) return;
  const ed = $('#ed'), pm = main.ed.view.dom, z = parseFloat(ed.style.zoom) || 1, top = pm.getBoundingClientRect().top, A4 = 297 * MM, M = 25 * MM;
  const tops = [0]; let start = M, over = 0;
  for (const g of pm.querySelectorAll('.pgap')) {
    const y = (g.getBoundingClientRect().top - top) / z;
    // tekst wychodzi poza dolny margines kartki (podział jest nieaktualny albo edytor ułożył wiersze inaczej niż kartka próbna):
    // dolny odstęp poprzedniego akapitu się nie liczy, bo na kartce znika na końcu strony
    const prev = g.tagName === 'DIV' && g.previousElementSibling, tail = prev ? parseFloat(getComputedStyle(prev).marginBottom) || 0 : 0;
    if (!(prev && prev.classList.contains('cols'))) over = Math.max(over, y - tail - start - PAGE_H);   // kolumny dłuższe niż strona z założenia wystają
    let ft = y + Math.max(0, PAGE_H - (y - start)) + M + SHEET_GAP;
    for (let s = +g.dataset.skip || 0; s > 0; s--) { tops.push(ft); ft += A4 + SHEET_GAP; }
    tops.push(ft); start = ft + M; g.style.height = (start - y) + 'px';
  }
  ed.style.minHeight = (tops[tops.length - 1] + A4) + 'px';
  let fr = $('#frames'); if (!fr) { fr = document.createElement('div'); fr.id = 'frames'; ed.appendChild(fr); }
  while (fr.children.length > tops.length) fr.lastChild.remove();
  while (fr.children.length < tops.length) fr.appendChild(document.createElement('i')).appendChild(document.createElement('b'));
  tops.forEach((t, k) => { fr.children[k].style.top = t + 'px'; fr.children[k].firstChild.textContent = (k + 1) + ' / ' + tops.length; });
  // raz na zmianę treści: strony układają się od nowa, gdy któraś kartka się przepełniła
  if (over > 3 && relaidFor !== main.ed.view.state.doc) { relaidFor = main.ed.view.state.doc; overflows++; setTimeout(() => { if (pagesOn() && main.doc) applyPages(pageLayout()); }, 0); }
  return over;
}
let relaidFor = null, overflows = 0;
// krój albo jego odmiana doczytana później zmienia szerokości liter: strony liczą się od nowa
if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', () => { pagesFor = null; count(); });
let gapsF = 0;
function gapsSoon() { if (!pagesOn() || gapsF) return; gapsF = requestAnimationFrame(() => { gapsF = 0; fitGaps(); }); }
function setPages(v) {
  v = !!v; const sc = $('#scroll'), at = sc.scrollHeight ? sc.scrollTop / sc.scrollHeight : 0, ed = $('#ed');
  document.body.classList.toggle('pages', v); store.set('pages', v); $('#pagesBtn').setAttribute('aria-pressed', v);
  ed.classList.toggle('paper', v); ed.classList.toggle('onpages', v);
  main.ed.setMarks(!v && store.get('marks', false));   // ozdobniki zmieniają długość wierszy, więc na kartkach ich nie ma
  if (!v) { main.ed.setBreaks([]); ed.style.minHeight = ''; }
  applyZoom(); if (v && main.doc) { const lay = pageLayout(); applyPages(lay); pages = lay.pages; pagesFor = main.doc; count(); }
  sc.scrollTop = at * sc.scrollHeight; return v;
}
// Powiększenie: osobno pamiętane dla zwykłego pisania i dla widoku stron. Na stronach 100% to kartka dopasowana do szerokości
// okna (nie większa niż prawdziwa). Notatka obok bierze powiększenie zwykłego pisania.
const ZOOMS = [80, 90, 100, 110, 125, 150, 175, 200], zoomKey = () => (pagesOn() ? 'zoomPages' : 'zoom');
const zoomOf = k => { const v = store.get(k, 100); return ZOOMS.includes(v) ? v : 100; };
function scaleOf() {
  if (!pagesOn()) return zoomOf('zoom') / 100;
  const w = $('#scroll').clientWidth; return (w ? Math.max(.3, Math.min(1, (w - 48) / (210 * MM))) : 1) * zoomOf('zoomPages') / 100;
}
function applyZoom() {
  if (pagesOn() && !edShown()) return;   // schowany edytor nie ma szerokości, do której dałoby się dopasować kartkę
  const z = scaleOf(), ed = $('#ed'), note = $('#note'), zn = zoomOf('zoom') / 100;
  ed.style.zoom = z; ed.style.setProperty('--z', z); note.style.zoom = zn; note.style.setProperty('--z', zn);
  $('#zv').textContent = zoomOf(zoomKey()) + '%';
}
function setZoom(v) {
  const sc = $('#scroll'), at = sc.scrollHeight ? sc.scrollTop / sc.scrollHeight : 0;
  store.set(zoomKey(), ZOOMS.includes(v) ? v : 100); applyZoom(); fitGaps(); sc.scrollTop = at * sc.scrollHeight; return zoomOf(zoomKey());
}
function stepZoom(d) { const i = ZOOMS.indexOf(zoomOf(zoomKey())) + d; if (ZOOMS[i]) setZoom(ZOOMS[i]); else { zagraj($(d > 0 ? '#zIn' : '#zOut'), 'nie'); tip(_t(d > 0 ? 'Większego powiększenia nie ma' : 'Mniejszego powiększenia nie ma')); } }
// pole pisania zmienia szerokość (okno, lista, notatka obok) albo wraca na ekran (wyjście z podglądu, otwarcie pisma):
// kartka dopasowuje się na nowo, a odstępy liczą się od początku
let fitW = -1;
function refit() { if (!pagesOn() || !main.doc || !edShown()) return; fitW = $('#scroll').clientWidth; applyZoom(); applyPages(pageLayout()); }
new ResizeObserver(() => { if ($('#scroll').clientWidth !== fitW) refit(); }).observe($('#scroll'));
$('#pagesBtn').onclick = () => setPages(!pagesOn());
$('#zIn').onclick = () => stepZoom(1); $('#zOut').onclick = () => stepZoom(-1); $('#zv').onclick = () => setZoom(100);
for (const b of document.querySelectorAll('#zoom button, #pagesBtn')) b.addEventListener('mousedown', e => e.preventDefault());   // kliknięcie nie zabiera kursora z tekstu
// kartka do druku: ta sama treść i ten sam wygląd co w podglądzie; numery stron tylko w pismach dłuższych niż jedna kartka
function preparePrint() {
  if (!main.doc) return;
  const html = paperHtml(), n = countPages(html), r = $('#printRoot');
  r.textContent = ''; r.appendChild(makeFlow(html, false));
  let st = $('#pgnum'); if (!st) { st = document.createElement('style'); st.id = 'pgnum'; document.head.appendChild(st); }
  st.textContent = n > 1 ? '@page{@bottom-center{content:counter(page) " / " counter(pages);font:9pt Newsreader,Georgia,serif;color:#666}}' : '';
}
addEventListener('beforeprint', preparePrint);

/* ---------- menu (górna krawędź: góra obszaru roboczego + 12 px — wytyczne-uklad-i-przyciski, punkt 2) ---------- */
const POP_GAP = 12;
let menuFor = null;
function showMenu(rows, at) {
  const m = $('#menu'); m.innerHTML = '';
  for (const r of rows) {
    if (r === '-') { m.appendChild(document.createElement('hr')); continue; }
    const [label, fn, right, cls] = r;
    if (cls === 'info') { const d = document.createElement('div'); d.className = 'info'; d.textContent = label; m.appendChild(d); continue; }
    const b = document.createElement('button'); b.textContent = label; if (cls) b.className = cls;
    if (right === '✓') b.classList.add('on'); else if (right) { const k = document.createElement('kbd'); k.textContent = right; b.appendChild(k); }
    b.onclick = () => { closeMenu(); fn(); }; m.appendChild(b);
  }
  m.hidden = false; const w = m.offsetWidth, h = m.offsetHeight;
  if (at instanceof Element) {
    const r = at.getBoundingClientRect(); menuFor = at;
    m.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.right - w)) + 'px';
    m.style.top = (at.closest('header') ? $('main').getBoundingClientRect().top + POP_GAP : r.bottom + 6) + 'px';
  } else { menuFor = null; m.style.left = Math.max(8, Math.min(innerWidth - w - 8, at.x)) + 'px'; m.style.top = Math.max(8, Math.min(innerHeight - h - 8, at.y)) + 'px'; }
}
function closeMenu() { $('#menu').hidden = true; menuFor = null; }
const toggleMenu = (btn, rows) => { if (menuFor === btn) closeMenu(); else showMenu(rows(), btn); };
document.addEventListener('pointerdown', e => { if (!$('#menu').hidden && !e.target.closest('#menu') && !(menuFor && menuFor.contains(e.target))) closeMenu(); if (!$('#keys').hidden && !e.target.closest('#keys')) $('#keys').hidden = true; }, true);
addEventListener('blur', closeMenu); addEventListener('resize', closeMenu);

/* ---------- motyw i znaczniki ---------- */
const sysDark = matchMedia('(prefers-color-scheme: dark)');
const themeMode = () => store.get('theme', 'system');
function applyTheme() {
  const m = themeMode(), dark = m === 'dark' || (m === 'system' && sysDark.matches);
  if (dark) root.dataset.theme = 'dark'; else delete root.dataset.theme;
  const cs = getComputedStyle(root);
  api.chromeColors(cs.getPropertyValue('--bg').trim(), cs.getPropertyValue('--text2').trim());
}
function setThemeMode(m) { store.set('theme', m); applyTheme(); }
sysDark.addEventListener('change', applyTheme);
function setJust(v) { store.set('just', !!v); root.classList.toggle('just', !!v); pagesFor = null; count(); if (document.body.classList.contains('preview')) renderPreview(); }
function setMarks(v) { store.set('marks', !!v); main.ed.setMarks(v && !pagesOn()); side.ed.setMarks(v); }

/* ---------- ustawienia i aktualizacje (WYTYCZNE_INTERAKCJE, punkt 8) ---------- */
let updState = null;
function updShow(s) {
  updState = s;
  const on = !!(s && /^(available|downloading|ready|opened)$/.test(s.state)), b = $('#setBtn');
  b.classList.toggle('upd', on);
  b.dataset.tipText = _t('Ustawienia') + (on && s.version ? ' · ' + _t('Nowa wersja') + ' ' + s.version : '');
  if (menuFor === b) showMenu(settingsRows(), b);   // otwarte menu pokazuje bieżący postęp
}
function settingsRows() {
  const u = updState || {}, tm = themeMode(), marks = store.get('marks', false);
  const rows = [
    [_t('Jasny motyw'), () => setThemeMode('light'), tm === 'light' ? '✓' : ''],
    [_t('Ciemny motyw'), () => setThemeMode('dark'), tm === 'dark' ? '✓' : ''],
    [_t('Motyw jak w systemie'), () => setThemeMode('system'), tm === 'system' ? '✓' : ''],
    '-',
    [_t('Skróty klawiszowe'), () => toggleKeys(true), '?'],
    '-',
    [_t('Pokazuj znaczniki formatowania'), () => setMarks(!marks), marks ? '✓' : ''],
    [_t('Justuj tekst na wydruku'), () => setJust(!store.get('just', false)), store.get('just', false) ? '✓' : ''],
    [_t('Zmień folder z pismami…'), chooseDir],
    [_t(isMac ? 'Pokaż folder w Finderze' : 'Pokaż folder w Eksploratorze'), () => api.docReveal()],
    '-',
    ['Kajet ' + (u.current || ''), null, '', 'info'],
  ];
  const inst = () => api.updateInstall();
  if (u.state === 'available') rows.push([_t('Zainstaluj wersję') + ' ' + u.version, inst, '', 'acc']);
  else if (u.state === 'downloading') rows.push([_t('Pobieram wersję') + ' ' + u.version + (u.size ? ' — ' + Math.min(100, Math.round(u.got / u.size * 100)) + '%' : ''), null, '', 'info']);
  else if (u.state === 'ready') rows.push([_t('Instaluję…'), null, '', 'info']);
  else if (u.state === 'opened') rows.push([_t('Przeciągnij Kajet do Programów'), inst, '', 'acc']);
  else rows.push([_t('Sprawdź aktualizacje'), checkUpdates]);
  return rows;
}
async function checkUpdates() {
  tip(_t('Sprawdzam aktualizacje…'));
  const s = await api.updateCheck(); updShow({ ...(updState || {}), ...s });
  if (s.state === 'available') tip(_t('Dostępna wersja') + ' ' + s.version + ' — ' + _t('zainstalujesz ją w ustawieniach'));
  else if (s.state === 'none') tip(_t('Masz najnowszą wersję') + ' (' + (s.current || '') + ')');
  else tip(_t('Nie udało się sprawdzić aktualizacji'));
}
const UPDERR = { network: 'brak połączenia', incomplete: 'pobrany plik jest niepełny', checksum: 'pobrany plik jest uszkodzony', disk: 'nie udało się zapisać pliku', save: 'najpierw trzeba zapisać zmiany' };
api.onUpdateStatus(s => { const err = s && s.error && updState && /^(downloading|ready)$/.test(updState.state); updShow(s); if (err) tip(_t('Nie udało się pobrać aktualizacji') + ': ' + _t(UPDERR[s.error] || UPDERR.network)); });
api.updateGet().then(updShow);
async function chooseDir() {
  if (!(await flushAll())) return;
  const d = await api.dirChoose(_t('Folder z pismami i notatkami'));
  if (!d) return;
  gen++;
  main.drop(); side.drop(); lastBeside = null; store.set('lastBeside', null); store.set('cur', null); store.set('beside', null);
  await start();
}
$('#setBtn').onclick = () => toggleMenu($('#setBtn'), settingsRows);
$('#folder').onclick = () => api.docReveal();
$('#dirBtn').onclick = chooseDir;

/* ---------- wydruk i PDF ---------- */
async function printDoc() { if (!main.doc) return; await main.flush(); preparePrint(); await api.print(); }
async function pdfDoc() {
  if (!main.doc) return; await main.flush(); preparePrint();
  try { const f = await api.pdf(main.doc.name, _t('Zapisz jako PDF')); if (f) tip(_t('Zapisano PDF') + ': ' + f.split(/[\\/]/).pop()); }
  catch (err) { tip(_t('Nie udało się zapisać PDF')); }
}
$('#outBtn').onclick = () => toggleMenu($('#outBtn'), () => [
  [_t('Podgląd wydruku'), () => setPreview(true), fmtKey('mod+shift+P')], '-',
  [_t('Wstaw nową stronę'), () => { if (!main.ed.cmd('pagebreak')) tip(_t('Nową stronę wstawisz w zwykłym akapicie pisma')); }, fmtKey('mod+Enter')], '-',
  [_t('Drukuj…'), printDoc, fmtKey('mod+P')], [_t('Zapisz jako PDF…'), pdfDoc]]);
$('#pvPrint').onclick = printDoc; $('#pvPdf').onclick = pdfDoc; $('#pvBack').onclick = () => setPreview(false);

/* ---------- skróty ---------- */
const KEYS = [['Nowe pismo', 'mod+N'], ['Nowa notatka', 'mod+shift+N'], ['Szukaj we wszystkim', 'mod+F'], ['Pokaż strony', 'mod+shift+L'], ['Powiększ kartkę', 'mod+plus'], ['Pomniejsz kartkę', 'mod+minus'], ['Wróć do 100%', 'mod+0'], ['Podgląd wydruku', 'mod+shift+P'], ['Drukuj…', 'mod+P'], ['Nowa strona', 'mod+Enter'], ['W kolumnach: reszta tekstu do prawej kolumny', 'mod+Enter'], ['Przejście do drugiej kolumny', 'Tab'], ['Pogrubienie', 'mod+B'], ['Kursywa', 'mod+I'],
  ['Cofnij', 'mod+Z'], ['Ponów', 'mod+shift+Z'], ['Nowy wiersz w tym samym akapicie', 'shift+Enter'], ['Otwórz obok', 'alt+klik'], ['Skróty klawiszowe', '?']];
function toggleKeys(v) {
  const k = $('#keys'); if (v === undefined) v = k.hidden; k.hidden = !v; if (!v) return;
  k.innerHTML = `<h2>${esc(_t('Skróty klawiszowe'))}</h2><dl>` + KEYS.map(([n, key]) => `<dt>${esc(_t(n))}</dt><dd><kbd class="k">${esc(key === '?' ? '?' : fmtKey(key))}</kbd></dd>`).join('') +
    `</dl><p style="color:var(--muted);margin:12px 0 0">${esc(_t('W tekście: # i spacja robi nagłówek, - i spacja listę, > i spacja cytat.'))}</p>`;
}
const typing = () => { const a = document.activeElement; return !!a && (a.isContentEditable || /^(INPUT|TEXTAREA)$/.test(a.tagName)); };
document.addEventListener('keydown', e => {
  const mod = isMac ? e.metaKey : e.ctrlKey, k = e.key.toLowerCase();
  if (e.key === 'Escape') {
    if (!$('#menu').hidden) return closeMenu();
    if (!$('#keys').hidden) { $('#keys').hidden = true; return; }
    if (document.activeElement === $('#docIn')) return;   // Esc w polu nazwy obsługuje samo pole
    if (document.body.classList.contains('preview')) return setPreview(false);
    if (document.activeElement === $('#q')) { $('#q').value = ''; renderLists(); main.ed.focus(); }
    return;
  }
  if (mod && !e.altKey && (k === 'z' || (k === 'y' && !isMac)) && !typing() && !document.body.classList.contains('preview')) {   // fokus poza tekstem (np. po kliknięciu przycisku): cofa w piśmie
    e.preventDefault(); const p = activePane && activePane.doc ? activePane : main; if (p.doc) p.ed.cmd(e.shiftKey || k === 'y' ? 'redo' : 'undo'); syncFmt(); return;
  }
  if (mod && !e.altKey && k === 'n') { e.preventDefault(); if (!e.repeat && !dirErr) newDoc(e.shiftKey ? 'notatki' : 'pisma'); }
  else if (mod && !e.altKey && !e.shiftKey && k === 'f') { e.preventDefault(); if (document.body.classList.contains('noside')) toggleSide(true); $('#q').focus(); $('#q').select(); }
  else if (mod && !e.altKey && k === 'p') { e.preventDefault(); if (e.repeat) return; if (e.shiftKey) setPreview(!document.body.classList.contains('preview')); else printDoc(); }
  else if (mod && !e.altKey && e.shiftKey && k === 'l') { e.preventDefault(); if (!e.repeat && main.doc && !document.body.classList.contains('preview')) setPages(!pagesOn()); }
  else if (mod && !e.altKey && (e.key === '+' || e.key === '=' || e.key === '-' || e.key === '0')) { e.preventDefault(); if (!main.doc || document.body.classList.contains('preview')) return; if (e.key === '0') setZoom(100); else stepZoom(e.key === '-' ? -1 : 1); }
  else if (e.key === '?' && !mod && !typing()) { e.preventDefault(); toggleKeys(); }
}, true);
api.onMenuCmd(c => { if (document.body.classList.contains('preview')) return;   // w podglądzie wydruku edytora nie widać, więc nic go nie zmienia
  const a = document.activeElement; if (a && /^(INPUT|TEXTAREA)$/.test(a.tagName)) document.execCommand(c); else (activePane && activePane.doc ? activePane : main).ed.cmd(c); });

/* ---------- lista: kliknięcia, szukanie, menu wiersza ---------- */
function toggleSide(v) { const off = v === undefined ? !document.body.classList.contains('noside') : !v; document.body.classList.toggle('noside', off); $('#sideBtn').setAttribute('aria-pressed', !off); store.set('side', !off); refit(); }
$('#sideBtn').onclick = () => toggleSide();
$('#noteBtn').onclick = toggleBeside;
$('#noteClose').onclick = closeBeside;
$('#noteFull').onclick = async () => { const d = side.doc; if (d && await closeBeside()) openMain(d); };
document.addEventListener('click', e => { const b = e.target.closest('[data-new]'); if (b) { if (b.classList.contains('ib')) zagraj(b, 'tak'); newDoc(b.dataset.new); } });
$('#lists').addEventListener('click', e => {
  const li = e.target.closest('li[data-name]'); if (!li) return;
  const d = row({ kind: li.dataset.kind, name: li.dataset.name }); if (!d) return;
  const sb = e.target.closest('[data-beside]');
  if (sb || e.altKey) openBeside(d, sb); else if (!same(d, main.doc)) openMain(d, $('#q').value.trim()); else if ($('#q').value.trim()) main.ed.find($('#q').value.trim());
});
$('#lists').addEventListener('contextmenu', e => {
  const li = e.target.closest('li[data-name]'); if (!li) return; e.preventDefault();
  const d = row({ kind: li.dataset.kind, name: li.dataset.name }); if (!d) return;
  showMenu([
    [_t('Otwórz'), () => openMain(d)],
    [_t(same(d, side.doc) ? 'Zamknij notatkę obok' : 'Otwórz obok'), () => openBeside(d)],
    '-',
    [_t('Zmień nazwę…'), async () => { if (same(d, main.doc) || await openMain(d)) startRename(); }],
    [_t(isMac ? 'Pokaż w Finderze' : 'Pokaż w Eksploratorze'), () => api.docReveal(d.kind, d.name)],
    '-',
    [_t('Przenieś do kosza'), () => trashDoc(d)],
  ], { x: e.clientX, y: e.clientY });
});
$('#q').addEventListener('input', renderLists);
$('#q').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); const d = firstHit(), q = $('#q').value.trim(); if (d) (same(d, main.doc) ? Promise.resolve(main.ed.find(q)) : openMain(d, q)).then(() => main.ed.focus()); } });

/* ---------- przeciąganie plików tekstowych do okna ---------- */
// Upuszczony plik .txt, .md albo .docx staje się nowym pismem (albo notatką, gdy upuścisz go na listę notatek czy notatkę obok).
// Z pliku Worda przechodzi treść i podstawowe formatowanie (renderer/docx.js).
// Kajet robi kopię w swoim folderze — oryginał zostaje, gdzie był.
const MAX_DROP = 2 * 1048576, MAX_DOCX = 40 * 1048576;   // plik Worda bywa duży przez obrazki, których i tak nie bierzemy
function decodeText(buf) {
  const b = new Uint8Array(buf);
  if (b[0] === 0xFF && b[1] === 0xFE) return new TextDecoder('utf-16le').decode(b.subarray(2));
  if (b[0] === 0xFE && b[1] === 0xFF) return new TextDecoder('utf-16be').decode(b.subarray(2));
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b); }
  catch (e) { return new TextDecoder('windows-1250').decode(b); }   // starsze polskie pliki z Windows
}
async function importFiles(files, kind) {
  let last = null, bad = '';
  for (const f of [...files].slice(0, 20)) {
    const m = /^(.*?)\.(md|markdown|txt|docx)$/i.exec(f.name), ext = m ? m[2].toLowerCase() : '';
    if (!m) { bad = _t(/\.doc$/i.test(f.name) ? 'To stary format Worda (.doc) — zapisz pismo w Wordzie jako .docx' : 'Kajet przyjmuje pliki .txt, .md i .docx'); continue; }
    if (f.size > (ext === 'docx' ? MAX_DOCX : MAX_DROP)) { bad = _t('Plik jest za duży') + ': ' + f.name; continue; }
    let text;
    try { const buf = await f.arrayBuffer(); text = ext === 'docx' ? await docxToMd(buf) : ext === 'txt' ? textToMd(decodeText(buf)) : decodeText(buf).replace(/^\uFEFF/, ''); }
    catch (err) { bad = _t('Nie udało się odczytać pliku') + ': ' + f.name; continue; }
    gen++; const d = await api.docNew(kind, m[1], text);
    docs.push(d); last = d;
  }
  if (last) { await openMain(last); if (!bad) tip(_t(kind === 'pisma' ? 'Dodano do pism' : 'Dodano do notatek') + ': ' + last.name); }
  if (bad) tip(bad);
  return last;
}
const dropKind = e => (e.target.closest && e.target.closest('#listN, #secN, #side') ? 'notatki' : 'pisma');
const hasFiles = e => !!e.dataTransfer && [...e.dataTransfer.types].includes('Files');
let dropOver = null;
function dropMark(kind) {
  if (dropOver === kind) return; dropOver = kind;
  $('#secP').classList.toggle('drop', kind === 'pisma'); $('#secN').classList.toggle('drop', kind === 'notatki');
  const t = $('#tip'); clearTimeout(tipT);
  if (kind) { t.textContent = _t(kind === 'pisma' ? 'Upuść, żeby dodać do pism' : 'Upuść, żeby dodać do notatek'); t.classList.add('on'); } else t.classList.remove('on');
}
// tylko pliki z dysku; przeciąganie zaznaczonego tekstu wewnątrz edytora działa po staremu
addEventListener('dragover', e => { if (!hasFiles(e)) return; e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = dirErr ? 'none' : 'copy'; if (!dirErr) dropMark(dropKind(e)); }, true);
addEventListener('dragleave', e => { if (hasFiles(e) && !e.relatedTarget) dropMark(null); }, true);
addEventListener('drop', e => { if (!hasFiles(e)) return; e.preventDefault(); e.stopPropagation(); const kind = dropKind(e); dropMark(null); if (!dirErr) importFiles(e.dataTransfer.files, kind).catch(() => tip(_t('Nie udało się dodać pliku'))); }, true);

/* ---------- start, odświeżanie, zamykanie ---------- */
const flushAll = async () => { const a = await main.flush(), b = await side.flush(); return a && b; };
api.onFlush(flushAll);
api.onFullscreen(v => root.classList.toggle('fs', !!v));
async function reload() {
  const g = ++gen;
  let r; try { r = await api.docsList(); } catch (err) { if (g === gen) { dirErr = true; docs = []; } throw err; }
  if (g !== gen) return null;   // w międzyczasie coś się zmieniło — ta lista jest już nieaktualna
  dir = r.dir; dirErr = false;
  // pliki zmienione poza Kajetem (chmura, inny program): otwarte pismo bez niezapisanych zmian wczytuje się na nowo
  const mine = new Map([main, side].filter(p => p.doc && p.dirty).map(p => [p.doc.kind + '/' + p.doc.name, p]));
  docs = r.docs.map(d => { const p = mine.get(d.kind + '/' + d.name); return p ? { ...d, text: p.ed.get() } : d; });
  for (const p of [main, side]) {
    if (!p.doc || p.dirty) continue;
    const x = row(p.doc);
    if (!x) p.drop();
    else if (x.modified > p.modified + 1) await p.refresh();
  }
  $('#folder').textContent = '\u200e' + dir;   // znak kierunku: długa ścieżka ucina się od początku, a ukośniki zostają na miejscu
  $('#folder').dataset.tipText = _t(isMac ? 'Pokaż folder w Finderze' : 'Pokaż folder w Eksploratorze');
  return r;
}
async function start() {
  try { if (!(await reload())) return; } catch (err) { layout(); tip(_t('Nie udało się otworzyć folderu z pismami.')); return; }
  const cur = store.get('cur', null), bes = store.get('beside', null);
  const first = (cur && row(cur)) || docs.filter(d => d.kind === 'pisma').sort((a, b) => b.modified - a.modified)[0] || docs[0] || null;
  await openMain(first);
  if (bes && row(bes) && !same(bes, main.doc)) await openBeside(bes);
  layout();
}
let refreshing = false;
addEventListener('focus', async () => { if (refreshing) return; refreshing = true; try { if (!(await reload())) return; if (!main.doc && docs.length) await openMain(docs.filter(x => !same(x, side.doc))[0] || null); else layout(); } catch (e) { layout(); } finally { refreshing = false; } });

applyTheme();
toggleSide(store.get('side', true));
setMarks(store.get('marks', false));
root.classList.toggle('just', store.get('just', false));
setPages(store.get('pages', false));
document.fonts.ready.then(() => { pagesFor = null; count(); });   // kartki liczone przed wczytaniem kroju miałyby inne wiersze
const ready = start().then(() => { if (main.doc) main.ed.focus(); });

/* ---------- pasek przewijania znika po chwili ---------- */
// przewijany element dostaje na czas przewijania klasę .scrolling (style.css pokazuje wtedy pasek); sekundę po ostatnim ruchu znika
const SCROLL_HIDE = 1000;
addEventListener('scroll', e => {
  const el = e.target; if (!el || el.nodeType !== 1) return;
  el.classList.add('scrolling'); clearTimeout(el._scrollT); el._scrollT = setTimeout(() => el.classList.remove('scrolling'), SCROLL_HIDE);
}, true);

/* ---------- polecenia do testów (umiejętność `test-w-przegladarce`) ---------- */
window.kajetTest = {
  ready: () => ready,
  state: () => ({ cur: main.doc, beside: side.doc, dirty: main.dirty || side.dirty, docs: docs.map(d => d.kind + '/' + d.name), saved: $('#saved').textContent, theme: root.dataset.theme || 'light', marks: store.get('marks', false), errors: [...errors] }),
  open: (kind, name) => openMain(row({ kind, name })),
  beside: (kind, name) => openBeside(row({ kind, name })),
  closeBeside, newDoc, flush: flushAll, reload,
  rename: async to => { startRename(); $('#docIn').value = to; await endRename(true); return main.doc && main.doc.name; },
  trash: (kind, name) => trashDoc(row({ kind, name })),
  set: md => { main.ed.set(md); }, md: () => main.ed.get(), text: () => main.ed.text(), besideMd: () => side.ed.get(), find: q => main.ed.find(q) && main.ed.selection(), typeKeys: t => main.ed.typeKeys(t),
  drop: (items, kind) => importFiles(items.map(i => new File([i.bytes ? new Uint8Array(i.bytes) : i.text], i.name)), kind || 'pisma'),
  pagesView: v => setPages(v), fitGaps: () => fitGaps(), zoom: v => (v === undefined ? zoomOf(zoomKey()) : setZoom(v)), zoomStep: d => stepZoom(d), pageLayout,
  preview: v => setPreview(v), pages: () => countPages(paperHtml()), just: v => setJust(v), preparePrint,
  type: t => { main.ed.focus(); main.ed.insertText(t); }, cmd: c => main.ed.cmd(c), selectAll: () => main.ed.selectAll(),
  search: q => { $('#q').value = q; renderLists(); return [...document.querySelectorAll('#lists li[data-name]')].map(li => li.dataset.kind + '/' + li.dataset.name); },
  theme: m => setThemeMode(m), marks: v => setMarks(v), side: v => toggleSide(v), settings: () => showMenu(settingsRows(), $('#setBtn')), keys: v => toggleKeys(v),
  async sprawdziany() {
    const bad = [], ok = (c, m) => { if (!c) bad.push(m); }, wait = ms => new Promise(r => setTimeout(r, ms));
    const pagesAtStart = pagesOn(); if (pagesAtStart) setPages(false);   // sprawdziany zakładają zwykły widok; widok stron ma własny punkt 12
    const was = { cur: main.doc, bes: side.doc, marks: store.get('marks', false) };
    // 1. Markdown przechodzi przez edytor bez zmian
    for (const md of ['# Tytuł\n\nAkapit z **pogrubieniem** i *kursywą*.', '## Lista\n\n- raz\n- dwa\n- trzy', '> Cytat w jednym akapicie.', 'Pierwszy wiersz\\\ndrugi wiersz', '1. jeden\n2. dwa'])
      ok(serialize(parse(md)) === md, 'Markdown zmienia się po przejściu przez edytor: ' + JSON.stringify(md) + ' → ' + JSON.stringify(serialize(parse(md))));
    // 2. nowe pismo, pisanie, zapis po chwili
    const d = await newDoc('pisma', 'Sprawdzian'); ok(same(main.doc, d), 'nowe pismo otwiera się w edytorze');
    main.ed.insertText('Ala ma kota'); ok(main.dirty, 'po wpisaniu tekstu pismo czeka na zapis');
    await flushAll(); ok(!main.dirty && (await api.docRead('pisma', d.name)).text === 'Ala ma kota', 'tekst trafia do pliku');
    ok($('#count').textContent.startsWith('3 '), 'licznik pokazuje 3 słowa, jest: ' + $('#count').textContent);
    // 3. pogrubienie i cofanie
    main.ed.selectAll(); main.ed.cmd('bold'); ok(main.ed.get() === '**Ala ma kota**', 'pogrubienie zapisuje się jako **…**, jest: ' + main.ed.get());
    main.ed.cmd('undo'); ok(main.ed.get() === 'Ala ma kota', 'cofnięcie zdejmuje pogrubienie');
    main.ed.cmd('h'); ok(main.ed.get() === '# Ala ma kota', 'pierwszy akapit staje się nagłówkiem #, jest: ' + main.ed.get()); main.ed.cmd('h');
    main.ed.cmd('list'); ok(main.ed.get() === '- Ala ma kota', 'lista zapisuje się jako „- ”, jest: ' + main.ed.get()); main.ed.cmd('list');
    main.ed.cmd('olist'); ok(main.ed.get() === '1. Ala ma kota' && main.ed.active().olist && !main.ed.active().list, 'lista numerowana zapisuje się jako „1. ”, jest: ' + main.ed.get());
    main.ed.cmd('list'); ok(main.ed.get() === '- Ala ma kota' && main.ed.active().list, 'przycisk listy punktowanej zamienia numery na kropki, jest: ' + main.ed.get()); main.ed.cmd('olist'); main.ed.cmd('olist'); ok(main.ed.get() === 'Ala ma kota', 'drugie naciśnięcie listy numerowanej zdejmuje listę, jest: ' + main.ed.get());
    main.ed.cmd('quote'); ok(main.ed.get() === '> Ala ma kota', 'cytat zapisuje się jako „> ”, jest: ' + main.ed.get()); main.ed.cmd('quote');
    // 4. nieudany zapis nie gubi tekstu
    if (api.web) { api._failSave = 1; main.ed.end(); main.ed.insertText('!'); ok(!(await main.flush()) && main.dirty, 'nieudany zapis zostawia pismo jako niezapisane'); ok(await main.flush(), 'kolejna próba zapisuje'); }
    // 5. zmiana nazwy, szukanie, notatka obok
    const n2 = await this.rename('Sprawdzian po zmianie'); ok(n2 === 'Sprawdzian po zmianie' && !row({ kind: 'pisma', name: 'Sprawdzian' }), 'zmiana nazwy zmienia plik');
    ok(this.search('ala ma').includes('pisma/Sprawdzian po zmianie'), 'szukanie znajduje tekst z pisma'); ok(this.search('zzzqqq').length === 0, 'szukanie bez wyników daje pustą listę'); this.search('');
    const n = await newDoc('notatki', 'Sprawdzian notatka'); await openMain(row({ kind: 'pisma', name: n2 }));
    ok(await openBeside(n) && same(side.doc, n) && !document.body.classList.contains('nonote'), 'notatka otwiera się obok');
    ok(!(await openBeside(main.doc)), 'tego samego pliku nie da się otworzyć obok siebie');
    side.ed.insertText('zapisek'); await flushAll(); ok((await api.docRead('notatki', n.name)).text === 'zapisek', 'notatka obok zapisuje się do swojego pliku');
    // 6. wyrównanie pod górnym paskiem i menu (wytyczne-uklad-i-przyciski, punkt 7)
    const top = s => +$(s).getBoundingClientRect().top.toFixed(1);
    if (!document.body.classList.contains('noside') && innerWidth > 900) ok(top('.search') === top('main') && top('main') === top('.card'), `lista, edytor i karta notatki zaczynają się na jednej linii (${top('.search')}, ${top('main')}, ${top('.card')})`);
    showMenu(settingsRows(), $('#setBtn')); ok(top('#menu') === top('main') + 12, 'menu ustawień zaczyna się 12 px pod linią obszaru roboczego');
    ok(Math.abs($('#menu').getBoundingClientRect().right - $('#setBtn').getBoundingClientRect().right) < 1.5, 'menu ustawień równo z prawą krawędzią przycisku'); closeMenu();
    ok($('header').lastElementChild.id === 'setBtn', 'przycisk ustawień jest ostatni w górnym pasku');
    // 7. znaczniki formatowania to ozdobniki — nie trafiają do pliku
    main.ed.set('# Tytuł\n\n**a**'); setMarks(true); ok($('#ed .mk') && main.ed.get() === '# Tytuł\n\n**a**', 'włączone znaczniki nie zmieniają treści'); setMarks(was.marks);
    // 8. reguły wpisywania: gwiazdki nakładają formatowanie na istniejący tekst i nie psują łamania wiersza
    main.ed.set('x'); main.ed.end(); main.ed.typeKeys(' **a b**'); ok(main.ed.get() === 'x **a b**', 'wpisanie **…** daje pogrubienie, jest: ' + main.ed.get());
    main.ed.set('x'); main.ed.end(); main.ed.typeKeys(' *a b*'); ok(main.ed.get() === 'x *a b*', 'wpisanie *…* daje kursywę, jest: ' + main.ed.get());
    main.ed.set('A\\\nB'); main.ed.start(); main.ed.insertText('**'); main.ed.end(); main.ed.typeKeys('**');
    ok(!main.ed.get().includes('\ufffc') && main.ed.get().includes('\\\n') && main.ed.get().startsWith('**A'), 'pogrubienie przez łamanie wiersza zostawia łamanie, jest: ' + JSON.stringify(main.ed.get()));
    main.ed.set('x'); main.ed.end(); main.ed.typeKeys(' a -- b...'); ok(main.ed.get() === 'x a – b…', 'dwa myślniki dają półpauzę, trzy kropki wielokropek, jest: ' + main.ed.get());
    // 9. szukanie w piśmie znajduje frazę także przez granicę formatowania
    main.ed.set('z prośbą o **pilną naprawę** światła\n\ndrugi akapit'); ok(main.ed.find('o pilną naprawę') && main.ed.selection() === 'o pilną naprawę', 'szukana fraza zaznacza się mimo pogrubienia w środku, jest: ' + main.ed.selection());
    // 10. dwie kolumny, wyrównanie i nowa strona: zapis w pliku bez strat
    for (const md of ['::: kolumny\nlewa\n\n+++\nprawa\n\n:::\n\npo', 'przed\n\n::: kolumny\nA\n\n+++\nB\n\n:::', '-> do prawej', '-> do środka <-', '# -> Tytuł <-', 'a\n\n---\n\nb', '\\-> strzałka w zwykłym tekście'])
      { main.ed.set(md); ok(main.ed.get() === md, 'zapis zmienia się po przejściu przez edytor: ' + JSON.stringify(md) + ' → ' + JSON.stringify(main.ed.get())); }
    main.ed.set('::: kolumny\nA\n+++\nB\n:::'); ok($('#ed .cols') && $('#ed .cols').children.length === 2 && $('#ed .cols').nextElementSibling, 'fragment w kolumnach ma dwie kolumny i akapit pod spodem');
    main.ed.set('a\n\nb'); main.ed.start(); ok(main.ed.cmd('cols') && main.ed.get() === '::: kolumny\na\n\n:::\n\nb' && main.ed.active().cols, 'przycisk kolumn obejmuje akapit, jest: ' + JSON.stringify(main.ed.get()));
    ok(main.ed.cmd('cols') && main.ed.get() === 'a\n\nb', 'drugie naciśnięcie zdejmuje kolumny i zostawia treść, jest: ' + JSON.stringify(main.ed.get()));
    main.ed.set('x'); main.ed.cmd('align:right'); ok(main.ed.get() === '-> x' && main.ed.active().align === 'right', 'wyrównanie do prawej zapisuje się jako „-> ”'); main.ed.cmd('align:center'); ok(main.ed.get() === '-> x <-', 'wyrównanie do środka zapisuje się jako „-> … <-”');
    main.ed.cmd('align:left'); ok(main.ed.get() === 'x', 'powrót do lewej zdejmuje strzałki');
    main.ed.set('a'); main.ed.end(); ok(main.ed.cmd('pagebreak') && main.ed.get() === 'a\n\n---', 'nowa strona zapisuje się jako linia pozioma, jest: ' + JSON.stringify(main.ed.get()));
    // 10a. zwykły tekst, który wygląda jak znacznik, zostaje tekstem; puste wyrównane akapity nie zostawiają strzałek
    const keeps = (label, build) => { build(); const a = main.ed.get(), t1 = main.ed.text(); main.ed.set(a); ok(main.ed.get() === a && main.ed.text() === t1, label + ' — po zapisie i wczytaniu treść jest inna: ' + JSON.stringify(a) + ' → ' + JSON.stringify(main.ed.get())); return a; };
    ok(keeps('pusty akapit do prawej', () => { main.ed.set(''); main.ed.cmd('align:right'); }) === '', 'pusty wyrównany akapit nie zapisuje strzałki');
    keeps('akapit „:::” w kolumnie', () => { main.ed.set('::: kolumny\na\n\n+++\nb\n\n:::'); main.ed.start(); main.ed.end(); main.ed.set('::: kolumny\na\n\n\\:::\n\n+++\nb\n\n:::'); });
    ok(main.ed.get().endsWith('+++\nb\n\n:::') && $('#ed .cols .col:last-child').textContent === 'b', 'tekst „:::” w lewej kolumnie nie urywa kolumn');
    keeps('akapity „::: kolumny”, „+++”', () => { main.ed.set('x'); main.ed.end(); main.ed.insertText(' '); main.ed.set('\\::: kolumny\n\na\n\n\\+++\n\n\\:::'); });
    ok(!$('#ed .cols'), 'zwykłe akapity „::: kolumny” i „:::” nie stają się kolumnami');
    keeps('nagłówek zaczynający się od strzałki', () => main.ed.set('# \\-> Uwaga')); ok($('#ed h1').textContent === '-> Uwaga' && !main.ed.active().cols, 'nagłówek „-> Uwaga” zachowuje strzałkę');
    keeps('akapit do prawej zakończony „<-”', () => { main.ed.set('a <-'); main.ed.cmd('align:right'); }); ok(main.ed.active().align === 'right' && main.ed.text().trim() === 'a <-', 'akapit do prawej z „<-” na końcu zostaje do prawej, jest: ' + main.ed.get());
    main.ed.set('::: kolumny\n```\n:::\n+++\n```\n\n+++\nb\n\n:::'); ok($('#ed .cols pre') && $('#ed .cols .col:last-child').textContent === 'b', 'znaczniki w bloku kodu w kolumnie nie dzielą kolumn');
    // 10b. polecenia: kolumny po „zaznacz wszystko”, nagłówek zachowuje wyrównanie, pod kolumnami zawsze da się pisać
    main.ed.set('a\n\nb'); main.ed.selectAll(); ok(main.ed.cmd('cols') && main.ed.get() === '::: kolumny\na\n\nb\n\n:::', 'kolumny po zaznaczeniu całego pisma, jest: ' + JSON.stringify(main.ed.get()));
    main.ed.set('x'); main.ed.cmd('align:center'); main.ed.cmd('h'); ok(main.ed.get() === '# -> x <-', 'nagłówek zachowuje wyrównanie, jest: ' + main.ed.get());
    main.ed.set('a'); main.ed.cmd('cols'); ok($('#ed .cols').nextElementSibling && $('#ed .cols').nextElementSibling.tagName === 'P', 'pod nowymi kolumnami na końcu pisma jest akapit');
    // 10b2. kolumny: tekst przelewa się sam, a ręczny podział i sklejenie działają w obie strony
    const FLOW = '::: kolumny\na\n\nb\n\nc\n\n:::';
    main.ed.set(FLOW); ok(main.ed.get() === FLOW && $('#ed .cols').children.length === 1 && getComputedStyle($('#ed .col')).columnCount === '2', 'kolumny bez ręcznego podziału: jedna treść w dwóch kolumnach');
    main.ed.find('b'); main.ed.collapse(); ok(main.ed.cmd('colbreak') && main.ed.get() === '::: kolumny\na\n\n+++\nb\n\nc\n\n:::' && $('#ed .cols').children.length === 2, 'ręczny podział przenosi tekst od kursora do prawej kolumny, jest: ' + JSON.stringify(main.ed.get()));
    ok(getComputedStyle($('#ed .col')).columnCount !== '2', 'po ręcznym podziale kolumny są osobnymi blokami');
    ok(main.ed.cmd('colmerge') && main.ed.get() === FLOW, 'Backspace na początku prawej kolumny skleja kolumny z powrotem, jest: ' + JSON.stringify(main.ed.get()));
    main.ed.find('a'); main.ed.collapse(); ok(!main.ed.cmd('colmerge'), 'Backspace w lewej kolumnie niczego nie skleja');
    main.ed.set('wstęp\n\n::: kolumny\n' + Array.from({ length: 80 }, (x, i) => 'Punkt ' + (i + 1) + '. Mieszkańcy zgłaszają awarie administratorowi, a ten usuwa je niezwłocznie.').join('\n\n') + '\n\n:::\n\nkoniec');
    const ph = document.createElement('div'); ph.innerHTML = paperHtml(); const chunks = [...ph.querySelectorAll('.cols.chunk')];
    ok(chunks.length >= 2 && chunks.every(c => c.children.length === 2) && ph.querySelectorAll('.cols.chunk p').length === 80 && !chunks[0].classList.contains('colnext') && chunks[1].classList.contains('colnext'), 'długie przelewające się kolumny dzielą się na kartce na porcje po stronie, bez gubienia akapitów');
    ok(ph.textContent.indexOf('Punkt 80.') > ph.textContent.indexOf('Punkt 79.') && ph.textContent.indexOf('koniec') > ph.textContent.indexOf('Punkt 80.'), 'kolejność tekstu na kartce zostaje');
    ok(countPages(paperHtml()) === chunks.length, 'każda porcja kolumn zajmuje jedną stronę, stron: ' + countPages(paperHtml()) + ', porcji: ' + chunks.length);
    // jeden długi akapit w kolumnach dzieli się na kartce w środku, tak jak na ekranie
    const LONGP = Array.from({ length: 30 }, (x, i) => 'Zdanie numer ' + (i + 1) + ' o **naprawie** oświetlenia na klatce.').join(' ');
    main.ed.set('::: kolumny\n' + LONGP + '\n\n:::'); ph.innerHTML = paperHtml(); const cc = ph.querySelectorAll('.cols.chunk .col');
    ok(cc.length === 2 && cc[0].textContent.length > 300 && cc[1].textContent.length > 300 && cc[0].querySelector('p.cut') && cc[1].querySelector('p.cont') && (cc[0].textContent + cc[1].textContent).replace(/\s+/g, ' ').trim() === plainText(LONGP).replace(/\s+/g, ' ').trim() && ph.querySelectorAll('strong').length >= 30, 'pojedynczy akapit w kolumnach dzieli się na kartce na dwie kolumny bez gubienia tekstu i pogrubień, lewa: ' + (cc[0] && cc[0].textContent.length) + ', prawa: ' + (cc[1] && cc[1].textContent.length));
    // 10e. kursor edytora: systemowy, w kolorze akcentu
    ok(!$('#ed .caret') && getComputedStyle($('#ed .ProseMirror')).caretColor === getComputedStyle($('#setBtn')).getPropertyValue('--accent').trim().replace(/^#2F55D4$/i, 'rgb(47, 85, 212)').replace(/^#7d9bff$/i, 'rgb(125, 155, 255)'), 'kursor edytora jest systemowy i ma kolor akcentu');
    // 10b3. odtworzenie zgłoszenia: Enter przed tytułem zsuwa go niżej, a pustego wiersza nad nim nie dało się usunąć Backspace'em
    main.ed.set('# Tytuł\n\ntekst'); main.ed.start(); main.ed.press('Enter'); ok($('#ed .ProseMirror').children.length === 3, 'Enter na początku tytułu dodaje pusty wiersz nad nim');
    main.ed.start(); ok(main.ed.press('Backspace') && $('#ed .ProseMirror').children.length === 2 && main.ed.get() === '# Tytuł\n\ntekst', 'Backspace w pustym pierwszym wierszu pisma usuwa go, jest: ' + JSON.stringify(main.ed.get()) + ', bloków: ' + $('#ed .ProseMirror').children.length);
    main.ed.set('::: kolumny\na\n\n+++\nb\n\n:::'); main.ed.find('a'); main.ed.collapse(); main.ed.press('Enter'); main.ed.start(); ok(main.ed.press('Backspace') && main.ed.get() === '::: kolumny\na\n\n+++\nb\n\n:::', 'Backspace usuwa też pusty pierwszy wiersz kolumny, jest: ' + JSON.stringify(main.ed.get()));
    main.ed.set('tekst'); main.ed.start(); ok(!main.ed.press('Backspace') && main.ed.get() === 'tekst', 'Backspace na początku jedynego akapitu niczego nie usuwa');
    // 10b4. menu kolumn: trzy tryby
    main.ed.set('a\n\nb\n\nc'); main.ed.selectAll(); ok(main.ed.active().colsMode === 'none' && main.ed.cmd('cols:flow') && main.ed.get() === FLOW, '„Tekst przelewa się sam” zakłada kolumny, jest: ' + JSON.stringify(main.ed.get()));
    main.ed.find('c'); main.ed.collapse(); ok(main.ed.active().colsMode === 'flow' && main.ed.cmd('cols:split') && main.ed.get() === '::: kolumny\na\n\nb\n\n+++\nc\n\n:::' && main.ed.active().colsMode === 'split', '„Podziel w miejscu kursora” dzieli kolumny, jest: ' + JSON.stringify(main.ed.get()));
    main.ed.find('b'); main.ed.collapse(); ok(main.ed.cmd('cols:split') && main.ed.get() === '::: kolumny\na\n\n+++\nb\n\nc\n\n:::', 'ponowne „Podziel w miejscu kursora” przenosi podział, jest: ' + JSON.stringify(main.ed.get()));
    main.ed.find('a'); main.ed.collapse(); ok(main.ed.cmd('cols:flow') && main.ed.get() === FLOW, '„Tekst przelewa się sam” skleja kolumny z dowolnego miejsca');
    ok(main.ed.cmd('cols:none') && main.ed.get() === 'a\n\nb\n\nc' && main.ed.active().colsMode === 'none', '„Bez kolumn” zdejmuje kolumny i zostawia treść');
    main.ed.set('a\n\nb'); main.ed.find('b'); main.ed.collapse(); main.ed.cmd('cols:split'); ok(main.ed.get() === 'a\n\n::: kolumny\n\n+++\nb\n\n:::', 'podział poza kolumnami obejmuje akapit z kursorem, jest: ' + JSON.stringify(main.ed.get()));
    // 10c. w podglądzie wydruku nowe pismo wychodzi z podglądu
    main.ed.set('a'); setPreview(true); const tmp = await newDoc('pisma', 'Sprawdzian z podglądu'); ok(!document.body.classList.contains('preview'), 'nowe pismo zamyka podgląd wydruku'); await trashDoc(row(tmp)); await openMain(row({ kind: 'pisma', name: n2 }));
    // 10d. przeciągnięty plik tekstowy staje się nowym pismem albo notatką
    const t1 = await this.drop([{ name: 'Sprawdzian z pliku.txt', text: 'Pierwszy wiersz\r\ndrugi wiersz\r\n\r\n# to nie jest nagłówek\r\n* ani lista' }]);
    ok(t1 && same(main.doc, t1) && t1.kind === 'pisma' && !$('#ed h1') && !$('#ed ul') && $('#ed').querySelectorAll('p').length === 2 && main.ed.text().includes('# to nie jest nagłówek'), 'plik .txt wchodzi jako zwykły tekst z zachowanymi wierszami, jest: ' + JSON.stringify(main.ed.get()));
    const t2 = await this.drop([{ name: 'Sprawdzian z pliku.md', text: '# Tytuł\n\n- raz' }], 'notatki');
    ok(t2 && t2.kind === 'notatki' && $('#ed h1') && $('#ed ul'), 'plik .md wchodzi jako sformatowana notatka');
    const t3 = await this.drop([{ name: 'Sprawdzian stary.txt', bytes: [0x5A, 0x61, 0xBF, 0xF3, 0xB3, 0xE6] }]);   // „Zażółć” w kodowaniu windows-1250
    ok(t3 && main.ed.text().trim() === 'Zażółć', 'starszy plik z polskimi literami (windows-1250) czyta się poprawnie, jest: ' + main.ed.text());
    const before = docs.length; ok(!(await this.drop([{ name: 'Pismo.doc', text: 'x' }])) && !(await this.drop([{ name: 'Zepsute.docx', text: 'to nie jest archiwum' }])) && docs.length === before, 'stary .doc i uszkodzony .docx nie są przyjmowane');
    // plik Worda (.docx): treść i podstawowe formatowanie; próbny plik składamy tu z samego XML (archiwum bez pakowania)
    const wp = (inner, ppr) => '<w:p>' + (ppr ? '<w:pPr>' + ppr + '</w:pPr>' : '') + inner + '</w:p>', wr = (t, rpr) => '<w:r>' + (rpr ? '<w:rPr>' + rpr + '</w:rPr>' : '') + '<w:t xml:space="preserve">' + t + '</w:t></w:r>';
    const docXml = '<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
      wp(wr('Warszawa, 27 listopada'), '<w:jc w:val="right"/>') + wp(wr('Wniosek'), '<w:pStyle w:val="Nagwek1"/><w:jc w:val="center"/>') +
      wp(wr('Zwracam się o ') + wr('pilną', '<w:b/>') + wr(' i ') + wr('szybką', '<w:i/>') + wr(' naprawę', '<w:b w:val="0"/>') + '<w:r><w:br/><w:t>drugi wiersz</w:t></w:r>') +
      wp(wr('raz'), '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>') + wp(wr('dwa'), '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>') +
      wp('') + '<w:tbl><w:tr><w:tc>' + wp(wr('komórka A')) + '</w:tc><w:tc>' + wp(wr('komórka B')) + '</w:tc></w:tr></w:tbl>' +
      wp('<w:r><w:br w:type="page"/></w:r>' + wr('Załącznik')) + '<w:sectPr/></w:body></w:document>';
    const stylesXml = '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:style w:type="paragraph" w:styleId="Nagwek1"><w:name w:val="heading 1"/></w:style></w:styles>';
    const zip = entries => { const enc = new TextEncoder(), parts = [], cd = []; let off = 0; const u16 = n => [n & 255, n >> 8], u32 = n => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255];
      for (const [name, text] of entries) { const nm = enc.encode(name), data = enc.encode(text), head = [0x50, 0x4b, 3, 4, 20, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...u32(0), ...u32(data.length), ...u32(data.length), ...u16(nm.length), 0, 0];
        cd.push([0x50, 0x4b, 1, 2, 20, 0, 20, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...u32(0), ...u32(data.length), ...u32(data.length), ...u16(nm.length), 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...u32(off), ...nm]);
        parts.push(...head, ...nm, ...data); off += head.length + nm.length + data.length; }
      const cdb = cd.flat(); return [...parts, ...cdb, 0x50, 0x4b, 5, 6, 0, 0, 0, 0, ...u16(cd.length), ...u16(cd.length), ...u32(cdb.length), ...u32(off), 0, 0]; };
    const t4 = await this.drop([{ name: 'Sprawdzian z Worda.docx', bytes: zip([['word/document.xml', docXml], ['word/styles.xml', stylesXml]]) }]);
    const want = '-> Warszawa, 27 listopada\n\n# -> Wniosek <-\n\nZwracam się o **pilną** i *szybką* naprawę\\\ndrugi wiersz\n\n- raz\n- dwa\n\nkomórka A\n\nkomórka B\n\n---\n\nZałącznik';
    ok(t4 && main.ed.get() === want, 'plik Worda wchodzi z nagłówkiem, pogrubieniem, kursywą, listą, wyrównaniem i nową stroną, jest: ' + JSON.stringify(main.ed.get()));
    for (const t of [t1, t2, t3, t4]) if (t) await trashDoc(row(t)); await openMain(row({ kind: 'pisma', name: n2 }));
    // 11. podział na strony i podgląd wydruku
    main.ed.set('x'.repeat(400)); ok(countPages(paperHtml()) === 1, 'bardzo długie słowo nie zawyża liczby stron');
    await document.fonts.ready;
    main.ed.set('a\n\nb'); ok(countPages(paperHtml()) === 1, 'krótkie pismo ma jedną stronę');
    main.ed.set('a\n\n---\n\nb'); ok(countPages(paperHtml()) === 2, 'nowa strona dzieli pismo na dwie kartki');
    main.ed.set(Array.from({ length: 60 }, (x, i) => 'Akapit numer ' + i + ' z dość długim tekstem, który zajmuje więcej niż jeden wiersz na kartce formatu A4.').join('\n\n'));
    const np = countPages(paperHtml()); ok(np >= 3 && np <= 5, 'długie pismo dzieli się na kilka stron, jest: ' + np);
    ok(setPreview(true) && document.querySelectorAll('#desk .page').length === np && $('#desk .nr').textContent === '1 / ' + np && getComputedStyle($('#scroll')).display === 'none', 'podgląd wydruku pokazuje tyle kartek, ile stron, z numerami');
    const pg = $('#desk .page').getBoundingClientRect(); ok(Math.abs(pg.height / pg.width - 297 / 210) < .01, 'kartka w podglądzie ma proporcje A4');
    setPreview(false); ok(!document.body.classList.contains('preview') && getComputedStyle($('#desk')).display === 'none', 'wyjście z podglądu wraca do pisania');
    preparePrint(); ok($('#printRoot .paper') && $('#pgnum').textContent.includes('counter(page)'), 'kartka do druku jest przygotowana, z numerami stron');
    main.ed.set('a'); preparePrint(); ok(!$('#pgnum').textContent, 'jednostronicowe pismo drukuje się bez numeru strony');
    // 14. pasek przewijania znika po chwili
    main.ed.set(Array.from({ length: 80 }, (x, i) => 'Akapit ' + i).join('\n\n')); main.dirty = false; $('#scroll').scrollTop = 0; await wait(20);
    $('#scroll').scrollTop = 200; $('#scroll').dispatchEvent(new Event('scroll')); const seen = $('#scroll').classList.contains('scrolling');   // zdarzenie wysłane od razu: przeglądarka w tle potrafi spóźnić własne o sekundę
    ok(seen, 'podczas przewijania pasek przewijania jest widoczny');
    for (let t = 0; t < 40 && $('#scroll').classList.contains('scrolling'); t++) await wait(100);   // spóźnione zdarzenie przeglądarki może odliczanie zacząć od nowa
    ok(!$('#scroll').classList.contains('scrolling'), 'po chwili pasek przewijania znika');
    main.ed.set(''); main.dirty = false; $('#scroll').scrollTop = 0;
    // 13. cofanie: skrót w edytorze (także w programie na Macu), przyciski w górnym pasku
    main.ed.set('Początek.'); main.dirty = false; main.ed.focus(); main.ed.end(); syncFmt();
    ok($('#undoBtn').disabled && $('#redoBtn').disabled, 'w świeżo otwartym piśmie Cofnij i Ponów są wyszarzone');
    main.ed.typeKeys(' Dalej'); ok(main.ed.get() === 'Początek. Dalej' && !$('#undoBtn').disabled, 'po pisaniu Cofnij jest dostępne');
    ok(main.ed.press('z', isMac ? { metaKey: true } : { ctrlKey: true }) && main.ed.get() === 'Początek.', 'skrót ' + fmtKey('mod+Z') + ' cofa w edytorze');
    ok(!$('#redoBtn').disabled && main.ed.press('z', isMac ? { metaKey: true, shiftKey: true } : { ctrlKey: true, shiftKey: true }) && main.ed.get() === 'Początek. Dalej', 'skrót ' + fmtKey('mod+shift+Z') + ' ponawia');
    $('#undoBtn').click(); ok(main.ed.get() === 'Początek.', 'przycisk Cofnij cofa'); $('#redoBtn').click(); ok(main.ed.get() === 'Początek. Dalej', 'przycisk Ponów ponawia');
    ok(main.ed.press('z', isMac ? { metaKey: true } : { ctrlKey: true }) && main.ed.press('z', isMac ? { metaKey: true } : { ctrlKey: true }) && main.ed.get() === 'Początek.', 'skrót bez niczego do cofnięcia nie robi nic złego');
    $('#undoBtn').focus(); $('#undoBtn').dispatchEvent(new KeyboardEvent('keydown', { key: 'z', metaKey: isMac, ctrlKey: !isMac, bubbles: true })); ok(main.ed.get() === 'Początek.', 'skrót poza tekstem (po kliknięciu przycisku) cofa w piśmie');
    main.ed.focus(); main.ed.set('x'); main.dirty = false; activePane = side; syncFmt(); main.ed.typeKeys('y'); ok(!$('#undoBtn').disabled, 'przycisk Cofnij odświeża się, gdy aktywna jest pusta notatka obok'); activePane = main;
    main.ed.set(''); main.dirty = false;
    // 12. strony podczas pisania i powiększenie kartki
    const wasPages = pagesAtStart, wasZ = [store.get('zoom', 100), store.get('zoomPages', 100)], longMd = Array.from({ length: 60 }, (x, i) => 'Akapit numer ' + i + ' z dość długim tekstem, który zajmuje więcej niż jeden wiersz na kartce formatu A4.').join('\n\n');
    setPages(false); setZoom(100); main.ed.set(longMd); main.dirty = false;
    const lay = pageLayout(); ok(lay.n === np && lay.breaks.length === np - 1, 'widok stron znajduje początek każdej następnej strony, jest: ' + lay.breaks.length + ' z ' + (np - 1));
    ok(setPages(true) && $('#pagesBtn').getAttribute('aria-pressed') === 'true' && $('#ed').classList.contains('paper'), 'przycisk „Pokaż strony” włącza widok stron');
    setZoom(100); await wait(60);
    const gaps = () => [...document.querySelectorAll('#ed .pgap')], fills = () => gaps().map(g => Math.round(parseFloat(g.style.height) - 50 * MM - SHEET_GAP));
    ok(gaps().length === np - 1 && document.querySelectorAll('#frames i').length === np && $('#frames i:last-child').textContent === np + ' / ' + np, 'widok stron pokazuje tyle kartek, ile stron ma wydruk, jest: ' + document.querySelectorAll('#frames i').length);
    ok(fills().every(h => h >= 0 && h < 100), 'kartki w edytorze kończą się w tym samym miejscu co na wydruku (wolne miejsce na dole: ' + fills().join(', ') + ')');
    const fr = $('#frames i').getBoundingClientRect(); ok(Math.abs(fr.height / fr.width - 297 / 210) < .01, 'obrys kartki ma proporcje A4');
    ok(main.ed.get() === longMd && !main.dirty && countPages(paperHtml()) === np && !paperHtml().includes('pgap'), 'widok stron nie zmienia treści pisma ani wydruku');
    const b0 = main.ed.breaks(); main.ed.start(); main.ed.insertText('Nowy. '); ok(main.ed.breaks()[0] === b0[0] + 6, 'odstęp między kartkami przesuwa się razem z tekstem');
    await wait(350); ok(gaps().length === countPages(paperHtml()) - 1 && fills().every(h => h >= 0 && h < 100), 'po dopisaniu tekstu kartki układają się na nowo');
    main.ed.cmd('undo'); ok(main.ed.get() === longMd, 'cofnięcie w widoku stron cofa tekst, a nie odstępy');
    // puste wiersze (same Entery) zajmują miejsce tak samo w edytorze, na kartce i w pliku (zgłoszenie z 30.11.2026)
    { const inFrames = () => { const z = parseFloat($('#ed').style.zoom) || 1, t0 = $('#ed').getBoundingClientRect().top, fr = [...document.querySelectorAll('#frames i')].map(f => parseFloat(f.style.top));
        return [...document.querySelectorAll('#ed .ProseMirror > p')].filter(p => !p.querySelector('.pgap')).every(p => { const r = p.getBoundingClientRect(), y0 = (r.top - t0) / z, y1 = (r.bottom - t0) / z; return fr.some(f => y0 >= f + 25 * MM - 2 && y1 <= f + 272 * MM + 2); }); };
      const lines = n => Array.from({ length: n }, (x, i) => 'Wiersz ' + i).join('\n\n');
      for (const n of [22, 23, 24, 25]) {
        main.ed.set(lines(n) + '\n\n**Śródtytuł**\n\nDalej.'); const doc = main.ed.view.state.doc; let at = -1; doc.forEach((x, pos) => { if (x.textContent === 'Śródtytuł') at = pos + 1; });
        main.ed.view.dispatch(main.ed.view.state.tr.setSelection(main.ed.view.state.selection.constructor.near(doc.resolve(at))));
        for (let k = 1; k <= 4; k++) { main.ed.press('Enter'); applyPages(pageLayout()); ok(inFrames(), 'Enter nr ' + k + ' przed śródtytułem po ' + n + ' wierszach: tekst nie wychodzi poza kartkę'); }
        const pg = countPages(paperHtml()), saved = main.ed.get(); main.ed.set(saved);
        ok(main.ed.get() === saved && main.ed.view.state.doc.childCount === n + 6 && countPages(paperHtml()) === pg, 'puste wiersze zostają po zapisie i ponownym otwarciu (' + n + ')');
      }
      main.ed.set(lines(24)); main.ed.end(); for (let k = 0; k < 5; k++) { main.ed.press('Enter'); applyPages(pageLayout()); ok(inFrames(), 'Enter nr ' + (k + 1) + ' na końcu pełnej kartki: kursor nie wychodzi poza kartkę'); }
      ok(main.ed.get() === lines(24) && countPages(paperHtml()) === 1 && pageLayout().pages === 1, 'puste wiersze na samym końcu nie zapisują się i nie dają pustej strony');
      for (const t of ['a\n\n&nbsp;\n\n&nbsp;\n\nb', '&nbsp;\n\na', '::: kolumny\na\n\n&nbsp;\n\nb\n\n:::', '- x\n\n&nbsp;\n\nb', '- &nbsp;', '> &nbsp;']) { main.ed.set(t); const once = main.ed.get(); main.ed.set(once); ok(main.ed.get() === once && (/^[->] /.test(t) && !/b$/.test(t) || once === t), 'puste wiersze bez strat: ' + JSON.stringify(t) + ' → ' + JSON.stringify(once)); }
      main.ed.set('a\n\n&nbsp;\n\nb'); ok(!/nbsp| /.test(main.ed.text()) && !/nbsp| /.test(plainText('a\n\n&nbsp;\n\nb')), 'zapis pustego wiersza nie jest widoczny jako tekst');
      main.ed.set(''); main.ed.typeKeys('&nbsp;'); { const t = main.ed.get(); main.ed.set(t); } ok(main.ed.text() === '&nbsp;', 'napis „&nbsp;” wpisany ręcznie zostaje napisem');
      // przypadki z recenzji: formatowanie, link i twarda spacja to treść, a Shift+Enter w pustym akapicie zostaje
      for (const t of ['`&nbsp;`', '[ ](http://x)\n\nb', 'a\n\n\\&nbsp;\n\nb', 'a\n\n&nbsp;\\\n&nbsp;\\\n&nbsp;\n\nb']) { main.ed.set(t); ok(main.ed.get() === t, 'zapis bez strat: ' + JSON.stringify(t) + ' → ' + JSON.stringify(main.ed.get())); }
      main.ed.set('a\n\n&nbsp;\\\n&nbsp;\n\nb'); ok(main.ed.view.state.doc.child(1).childCount === 1 && main.ed.view.state.doc.child(1).firstChild.type.name === 'hard_break', 'Shift+Enter w pustym akapicie wczytuje się jako łamanie wiersza');
      for (const type of ['strong', 'em', 'link']) { const st = main.ed.view.state, m = st.schema.marks[type].create(type === 'link' ? { href: 'http://x' } : null); main.ed.view.dispatch(st.tr.replaceWith(0, st.doc.content.size, st.schema.nodes.paragraph.create(null, st.schema.text('&nbsp;', [m])))); ok(!/^\\/.test(main.ed.get()), 'napis z formatowaniem (' + type + ') nie dostaje ukośnika: ' + main.ed.get()); }
      for (const n of [19, 20, 21, 22, 23, 24]) {
        main.ed.set(lines(n) + '\n\n&nbsp;' + '\\\n&nbsp;'.repeat(5) + '\n\nPo przerwie.\n\nDalej.'); const l = pageLayout(); applyPages(l);
        ok(l.breaks.length === l.n - 1 && inFrames(), 'pusty akapit z Shift+Enter po ' + n + ' wierszach nie gubi granicy strony');
        main.ed.set(lines(n) + '\n\n## Śródtytuł\n\n&nbsp;\n\n&nbsp;\n\nTekst pod śródtytułem.'); const h = pageLayout(), b = h.breaks[0];
        ok(!b || b.i <= n, 'śródtytuł trzyma się tekstu także przez puste wiersze (' + n + ', podział: ' + JSON.stringify(b) + ')');
        main.ed.set(lines(n) + '\n\n## Koniec'); main.ed.end(); for (let k = 0; k < 4; k++) { main.ed.press('Enter'); ok(pageLayout().pages === countPages(paperHtml()), 'końcowe Entery pod śródtytułem nie zmieniają liczby stron (' + n + ')'); }
      }
      // kolumny: podział i sklejenie nie dopisują pustych wierszy
      const cm = x => '::: kolumny\n' + x + '\n\n:::', caret = p => main.ed.view.dispatch(main.ed.view.state.tr.setSelection(main.ed.view.state.selection.constructor.near(main.ed.view.state.doc.resolve(p))));
      const AB = cm('aa\n\nbb'), blank = () => { let at = -1; main.ed.view.state.doc.descendants((x, p) => { if (at < 0 && x.type.name === 'paragraph' && !x.content.size) at = p + 1; }); return at; };
      main.ed.set(cm('aa\n\n&nbsp;\n\nbb')); caret(blank()); main.ed.cmd('colbreak'); ok(main.ed.get() === cm('aa\n\n+++\nbb'), 'podział w pustym wierszu zużywa ten wiersz: ' + JSON.stringify(main.ed.get()));
      for (const back of ['cols:flow', 'colmerge']) { main.ed.set(AB); caret(9); main.ed.cmd('colbreak'); ok(!main.ed.get().includes('&nbsp;'), 'podział na końcu nie dopisuje pustego wiersza: ' + JSON.stringify(main.ed.get())); main.ed.cmd(back); ok(main.ed.get() === AB, 'podział i sklejenie (' + back + ') wracają do tego samego: ' + JSON.stringify(main.ed.get())); }
      main.ed.set(AB); caret(3); main.ed.cmd('colbreak'); main.ed.cmd('cols:flow'); ok(main.ed.get() === AB, 'podział na samym początku i sklejenie: ' + JSON.stringify(main.ed.get()));
      main.ed.set(AB); caret(9); main.ed.cmd('colbreak'); main.ed.find('aa'); main.ed.collapse(); main.ed.cmd('cols:split'); ok(!main.ed.get().includes('&nbsp;') && main.ed.text().includes('bb'), 'przeniesienie podziału przy pustej kolumnie: ' + JSON.stringify(main.ed.get()));
      main.ed.set(cm('aa\n\n---\n\nbb')); caret(5); main.ed.cmd('colbreak'); main.ed.typeKeys('x'); ok(main.ed.get().includes('\n---\n'), 'pisanie po podziale nie kasuje nowej strony w kolumnie: ' + JSON.stringify(main.ed.get()));
      main.ed.set(longMd); main.dirty = false; applyPages(pageLayout()); }
    // kartka przepełniona (np. tekst wstawiony nad odstępem, zanim strony zdążyły się przeliczyć): program sam układa strony od nowa
    { const tr = main.ed.view.state.tr.insertText('Wstawiony długi tekst. '.repeat(40), 1); main.ed.view.dispatch(tr.setMeta('addToHistory', false)); main.dirty = false;
      const o0 = overflows, over = fitGaps(); await wait(80);
      ok(over > 3 && overflows === o0 + 1 && fills().every(h => h >= 0 && h < 100), 'przepełniona kartka układa się od nowa (wolne miejsce: ' + fills().join(', ') + ')');
      main.ed.set(longMd); main.dirty = false; applyPages(pageLayout()); }
    // długie akapity: strona kończy się w środku akapitu, między wierszami
    const para = 'Sprawę zgłaszałam telefonicznie administracji 6 i 14 listopada. Za każdym razem usłyszałam, że elektryk przyjdzie w tym tygodniu. Nie przyszedł, a przynajmniej nikt z mieszkańców go nie widział i nic się nie zmieniło. ';
    main.ed.set(Array.from({ length: 9 }, () => para.repeat(4).trim()).join('\n\n')); const lay2 = pageLayout(); applyPages(lay2);
    ok(lay2.n >= 2 && lay2.breaks.length === lay2.n - 1 && lay2.breaks.some(b => b.off > 0), 'strona może skończyć się w środku akapitu; podziałów jest: ' + lay2.breaks.length + ', stron: ' + lay2.n);
    ok(fills().every(h => h >= 0 && h < 30) && document.querySelectorAll('#ed p .pgap').length >= 1, 'podział w środku akapitu wypada między wierszami (wolne miejsce na dole: ' + fills().join(', ') + ')');
    const lineOf = g => { const r = document.createRange(), t = g.nextSibling; if (!t || t.nodeType !== 3) return true; r.setStart(t, 0); r.setEnd(t, 1); const a = r.getClientRects()[0], pr = g.parentElement.getBoundingClientRect(); return !a || Math.abs(a.left - pr.left) < 3; };
    ok([...document.querySelectorAll('#ed p .pgap')].every(lineOf), 'następna kartka zaczyna się od początku wiersza');
    const gp = main.ed.breaks().find(p => main.ed.view.state.doc.resolve(p).parentOffset > 0), len0 = main.ed.text().length;
    main.ed.view.dispatch(main.ed.view.state.tr.setSelection(main.ed.view.state.selection.constructor.near(main.ed.view.state.doc.resolve(gp))));
    ok(main.ed.press('Backspace') && main.ed.text().length === len0 - 1, 'Backspace na początku kartki kasuje znak z końca poprzedniej');
    main.ed.cmd('undo');
    main.ed.set('a\n\n---\n\nb'); applyPages(pageLayout());
    ok(gaps().length === 1 && gaps()[0].classList.contains('forced') && document.querySelectorAll('#frames i').length === 2 && getComputedStyle($('#ed .pb')).visibility === 'visible', 'ręczna nowa strona zaczyna następną kartkę i zostaje widoczna');
    main.ed.set('# Tytuł\n\n::: kolumny\n' + Array.from({ length: 50 }, (x, i) => 'Akapit w kolumnie numer ' + i + ', dość długi, żeby zajął kilka wierszy w wąskiej kolumnie.').join('\n\n') + '\n:::\n\nKoniec.'); applyPages(pageLayout());
    ok(gaps().length >= 1 && document.querySelectorAll('#ed .cols .pgap').length === 0 && gaps().every(g => g.dataset.skip === '0'), 'kolumny dłuższe niż strona nie są rozcinane w edytorze i nie zostawiają pustych kartek');
    main.ed.set('Dwie  spacje.  ' + 'Zdanie z podwójnymi  spacjami po kropce.  '.repeat(200)); applyPages(pageLayout()); ok([...document.querySelectorAll('#ed p .pgap')].length >= 1 && [...document.querySelectorAll('#ed p .pgap')].every(lineOf) && fills().every(h => h >= 0 && h < 60), 'podwójne spacje nie przesuwają podziału strony w środek wiersza');
    setZoom(150); ok($('#zv').textContent === '150%' && Math.abs(parseFloat($('#ed').style.zoom) / scaleOf() - 1) < .001 && store.get('zoom', 100) === 100, 'powiększenie w widoku stron jest pamiętane osobno');
    main.ed.set(longMd); applyPages(pageLayout()); ok(fills().every(h => h >= 0 && h < 100), 'powiększona kartka dzieli się na strony tak samo');
    setPreview(true); fitGaps(); applyZoom(); setPreview(false); await wait(80);
    ok(fills().every(h => h >= 0 && h < 100) && Math.abs(parseFloat($('#ed').style.zoom) / scaleOf() - 1) < .001, 'po wyjściu z podglądu wydruku kartki stoją tak jak przed nim (wolne miejsce: ' + fills().join(', ') + ')');
    const sideWas = !document.body.classList.contains('noside'); toggleSide(!sideWas); await wait(80);
    ok(Math.abs(parseFloat($('#ed').style.zoom) / scaleOf() - 1) < .001 && fills().every(h => h >= 0 && h < 100), 'schowanie listy dopasowuje kartkę do nowej szerokości'); toggleSide(sideWas); await wait(80);
    setPages(false); ok(!gaps().length && !$('#ed').classList.contains('paper') && $('#zv').textContent === '100%' && !$('#ed').style.minHeight, 'wyłączenie stron wraca do zwykłego pisania');
    stepZoom(1); ok(zoomOf('zoom') === 110 && Math.abs(parseFloat($('#ed').style.zoom) - 1.1) < .001 && Math.abs(parseFloat($('#note').style.zoom) - 1.1) < .001, 'powiększenie o jeden stopień działa na kartkę i notatkę obok');
    setZoom(200); stepZoom(1); ok(zoomOf('zoom') === 200, 'powiększenie nie wychodzi poza 200%'); setZoom(80); stepZoom(-1); ok(zoomOf('zoom') === 80, 'pomniejszenie nie schodzi poniżej 80%');
    ok(main.ed.get() === longMd, 'powiększanie nie zmienia treści');
    store.set('zoom', wasZ[0]); store.set('zoomPages', wasZ[1]); setPages(wasPages); applyZoom();
    main.ed.set(''); main.dirty = false;
    // sprzątanie
    await trashDoc(row({ kind: 'notatki', name: n.name })); await trashDoc(row({ kind: 'pisma', name: n2 }));
    if (was.cur && row(was.cur)) await openMain(was.cur); if (was.bes && row(was.bes)) await openBeside(was.bes);
    await wait(50); for (const e of errors) bad.push('błąd strony: ' + e);
    return bad;
  },
};
