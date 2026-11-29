// Sprawdzian cofania w prawdziwym programie: pisanie prawdziwymi klawiszami, potem Cofnij i Ponów skrótem z klawiatury
// (⌘Z / Ctrl+Z), przyciskami w górnym pasku i — na Macu — pozycją w menu programu. Uruchomienie: npx electron scripts/sprawdzian-cofania.js <folder na wyniki>
const { app, BrowserWindow, Menu } = require('electron');
const fs = require('fs'), path = require('path'), os = require('os');
const out = process.argv[2] || fs.mkdtempSync(path.join(os.tmpdir(), 'kajet-cofanie-'));
const data = path.join(out, 'dane'), ud = path.join(out, 'ustawienia');
fs.rmSync(data, { recursive: true, force: true }); fs.rmSync(ud, { recursive: true, force: true });
fs.mkdirSync(path.join(data, 'Pisma'), { recursive: true }); fs.mkdirSync(path.join(data, 'Notatki'), { recursive: true }); fs.mkdirSync(ud, { recursive: true });
fs.writeFileSync(path.join(data, 'Pisma', 'Próba.md'), 'Początek.\n');
fs.writeFileSync(path.join(ud, 'ustawienia.json'), JSON.stringify({ dir: data }));
app.setPath('userData', ud);
require('../main.js');
const bad = [], ok = (c, m) => { if (!c) bad.push(m); }, wait = ms => new Promise(r => setTimeout(r, ms));
app.whenReady().then(async () => {
  try {
    await wait(1500);
    const w = BrowserWindow.getAllWindows()[0], js = c => w.webContents.executeJavaScript(c);
    await js('kajetTest.ready()'); w.focus(); w.webContents.focus(); await js('kajetTest.pagesView(false)');
    const typeReal = async t => { for (const ch of t) { w.webContents.sendInputEvent({ type: 'char', keyCode: ch }); await wait(15); } };
    const menuItem = label => { for (const top of Menu.getApplicationMenu() ? Menu.getApplicationMenu().items : []) for (const it of (top.submenu ? top.submenu.items : [])) if (it.label === label) return it; return null; };
    const press = async (key, mods) => { w.webContents.sendInputEvent({ type: 'keyDown', keyCode: key, modifiers: mods }); w.webContents.sendInputEvent({ type: 'keyUp', keyCode: key, modifiers: mods }); await wait(80); };
    const MOD = process.platform === 'darwin' ? 'meta' : 'control';
    const undo = () => press('z', [MOD]), redo = () => press('z', [MOD, 'shift']);
    await js('kajetTest.cmd("undo") || true'); await js('(() => { const v = document.querySelector("#ed .ProseMirror"); v.focus(); const s = getSelection(); s.selectAllChildren(v); s.collapseToEnd(); })()');
    const before = await js('kajetTest.md()');
    await typeReal(' Dopisane słowa'); await wait(700);
    const typed = await js('kajetTest.md()');
    ok(typed.includes('Dopisane słowa'), 'pisanie klawiszami trafia do pisma, jest: ' + JSON.stringify(typed));
    ok(process.platform !== 'darwin' || !!menuItem('Undo'), 'menu programu ma pozycję Undo');
    await undo(); const afterUndo = await js('kajetTest.md()');
    ok(afterUndo === before, 'Cofnij usuwa wpisany tekst, jest: ' + JSON.stringify(afterUndo));
    await redo(); const afterRedo = await js('kajetTest.md()');
    ok(afterRedo === typed, 'Ponów przywraca tekst, jest: ' + JSON.stringify(afterRedo));
    // przyciski w górnym pasku
    ok(await js('!document.querySelector("#undoBtn").disabled && document.querySelector("#redoBtn").disabled'), 'po pisaniu przycisk Cofnij jest dostępny, a Ponów wyszarzony');
    await js('document.querySelector("#undoBtn").click()'); await wait(80); ok(await js('kajetTest.md()') === before, 'przycisk Cofnij cofa');
    await js('document.querySelector("#redoBtn").click()'); await wait(80); ok(await js('kajetTest.md()') === typed, 'przycisk Ponów ponawia');
    // menu programu na Macu (kliknięcie myszą w Edycja → Undo)
    if (process.platform === 'darwin') {
      const it = menuItem('Undo'); it.click(undefined, w, w.webContents); await wait(120); const mu = await js('kajetTest.md()'); ok(mu === before, 'Undo z menu programu cofa, jest: ' + JSON.stringify(mu) + ', fokus: ' + await js('document.activeElement.tagName + "#" + document.activeElement.id'));
      menuItem('Redo').click(undefined, w, w.webContents); await wait(120); ok(await js('kajetTest.md()') === typed, 'Redo z menu programu ponawia');
    }
    // to samo w widoku stron
    await js('kajetTest.pagesView(true)'); await wait(300); await js('(() => { const v = document.querySelector("#ed .ProseMirror"); v.focus(); const s = getSelection(); s.selectAllChildren(v); s.collapseToEnd(); })()');
    await typeReal(' Na kartkach'); await wait(700); const t2 = await js('kajetTest.md()');
    await undo(); ok(await js('kajetTest.md()') === typed, 'Cofnij działa także przy włączonych stronach, jest: ' + JSON.stringify(await js('kajetTest.md()')) + ' (po wpisaniu: ' + JSON.stringify(t2) + ')');
    await js('kajetTest.pagesView(false)'); await js('kajetTest.flush()');
  } catch (e) { bad.push('błąd: ' + (e && e.stack || e)); }
  console.log(bad.length ? 'NIE PRZESZŁO:\n- ' + bad.join('\n- ') : 'W porządku.');
  app.exit(bad.length ? 1 : 0);
});
