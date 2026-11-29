// Kajet — proces główny: okno, pisma i notatki na dysku, wydruk i PDF, aktualizacje.
// Pisma i notatki to zwykłe pliki .md w folderze wybranym przez użytkownika (domyślnie Dokumenty/Kajet),
// w podfolderach „Pisma” i „Notatki”. Szkielet (ustawienia, zapis atomowy, zamykanie z zapisem, aktualizacje)
// przeniesiony z Blatu (blat-app/main.js). Szczegóły w ARCHITEKTURA.md.
const { app, BrowserWindow, ipcMain, shell, net, nativeTheme, Menu, screen, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const fsp = fs.promises;
const { spawn } = require('child_process');
const crypto = require('crypto');
const { pipeline } = require('stream/promises');
const { Readable } = require('stream');

const isMac = process.platform === 'darwin';
const isWin = process.platform === 'win32';

/* ---------- ustawienia ---------- */
const settingsFile = () => path.join(app.getPath('userData'), 'ustawienia.json');
let settings = { dir: null, bounds: null, maximized: false };
function loadSettings() { try { Object.assign(settings, JSON.parse(fs.readFileSync(settingsFile(), 'utf8'))); } catch (e) {} }
// zapis ustawień odroczony (ruch okna wysyła dziesiątki zdarzeń na sekundę) i atomowy
let settingsT = 0;
function saveSettings(now) {
  clearTimeout(settingsT);
  if (!now) { settingsT = setTimeout(() => saveSettings(true), 400); return; }
  try { const f = settingsFile(); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f + '.tmp', JSON.stringify(settings, null, 1)); fs.renameSync(f + '.tmp', f); } catch (e) {}
}

/* ---------- pisma i notatki ---------- */
// Rodzaj to podfolder; nazwy podfolderów są stałe (nie zależą od języka interfejsu), żeby folder działał na każdym komputerze.
const KINDS = { pisma: 'Pisma', notatki: 'Notatki' };
const rootDir = () => settings.dir || path.join(app.getPath('documents'), 'Kajet');
const kindDir = kind => { if (!KINDS[kind]) throw new Error('nieznany rodzaj: ' + kind); return path.join(rootDir(), KINDS[kind]); };
// nazwa pisma = nazwa pliku: bez znaków, których system nie przyjmie (na Windows także bez nazw zastrzeżonych)
const safeName = n => {
  let s = String(n || '').replace(/[\\/:*?"<>|\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^\.+/, '').slice(0, 120).trim();
  if (isWin && /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(s)) s += '_';
  return s || 'Bez nazwy';
};
// Plik, który już jest na dysku, wskazujemy jego dokładną nazwą z listy (bez „poprawiania” — inaczej „Co dalej?” trafiłoby w „Co dalej”);
// odrzucamy tylko to, co wyszłoby poza folder. safeName służy wyłącznie do nazw, które dopiero nadajemy (nowy plik, zmiana nazwy).
const docPath = (kind, name) => {
  const n = String(name || '');
  if (!n || n === '.' || n === '..' || /[\\/\x00]/.test(n)) throw new Error('zła nazwa: ' + n);
  return path.join(kindDir(kind), n + '.md');
};
const newPath = (kind, name) => path.join(kindDir(kind), safeName(name) + '.md');

// Zapis odporny na awarie: plik tymczasowy o niepowtarzalnej nazwie, fsync, potem podmiana.
// Na Windows (OneDrive, antywirus, indeksowanie) podmiana bywa chwilowo odrzucana — wtedy kilka prób.
let tmpN = 0;
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function writeAtomic(file, data) {
  const tmp = file + '.' + process.pid + '.' + (++tmpN) + '.tmp';
  const fh = await fsp.open(tmp, 'w');
  try { await fh.writeFile(data); await fh.sync(); } finally { await fh.close(); }
  try {
    for (const ms of [0, 50, 100, 200, 400, 800]) {
      if (ms) await sleep(ms);
      try { await fsp.rename(tmp, file); return; }
      catch (err) { if (!/^(EPERM|EBUSY|EACCES)$/.test(err.code) || ms === 800) throw err; }
    }
  } catch (err) { await fsp.unlink(tmp).catch(() => {}); throw err; }
}
async function renameRetry(from, to) {
  for (const ms of [0, 50, 100, 200, 400, 800]) {
    if (ms) await sleep(ms);
    try { return await fsp.rename(from, to); } catch (err) { if (!/^(EPERM|EBUSY|EACCES)$/.test(err.code) || ms === 800) throw err; }
  }
}
// zapisy jednego pliku idą po kolei, nigdy dwa naraz
const queues = new Map();
function queued(key, job) {
  const p = (queues.get(key) || Promise.resolve()).catch(() => {}).then(job);
  queues.set(key, p); p.finally(() => { if (queues.get(key) === p) queues.delete(key); }).catch(() => {});
  return p;
}
const MAX_LIST = 2 * 1048576;   // większych plików nie wczytujemy do listy (szukanie pełnotekstowe ich nie obejmie)
async function listKind(kind) {
  const dir = kindDir(kind), out = [];
  await fsp.mkdir(dir, { recursive: true });
  for (const d of await fsp.readdir(dir, { withFileTypes: true })) {
    if (!d.isFile() || !/\.md$/i.test(d.name) || d.name.startsWith('.')) continue;
    const f = path.join(dir, d.name);
    try {
      const st = await fsp.stat(f);
      out.push({ kind, name: d.name.replace(/\.md$/i, ''), modified: st.mtimeMs, text: st.size <= MAX_LIST ? await fsp.readFile(f, 'utf8') : '' });
    } catch (e) {}
  }
  return out;
}
ipcMain.handle('docs-list', async () => {
  const first = !fs.existsSync(rootDir());
  const docs = [...await listKind('pisma'), ...await listKind('notatki')];
  return { dir: rootDir(), first, docs };
});
ipcMain.handle('doc-read', (e, kind, name) => queued(docPath(kind, name), async () => {
  try { const f = docPath(kind, name), st = await fsp.stat(f); return { text: await fsp.readFile(f, 'utf8'), modified: st.mtimeMs }; }
  catch (err) { return null; }
}));
// zapis nie tworzy pliku: jeśli pismo przeniesiono do kosza albo zmieniono mu nazwę, nie wraca jako nowy plik
ipcMain.handle('doc-save', (e, kind, name, text) => queued(docPath(kind, name), async () => {
  const f = docPath(kind, name);
  if (!fs.existsSync(f)) throw new Error('plik nie istnieje: ' + name);
  await writeAtomic(f, String(text));
  return { modified: (await fsp.stat(f)).mtimeMs };
}));
ipcMain.handle('doc-new', async (e, kind, base, text) => {
  await fsp.mkdir(kindDir(kind), { recursive: true });
  const b = safeName(base).slice(0, 100).trim() || 'Bez nazwy';   // zapas na dopisany numer
  let name = b, n = 2;
  while (fs.existsSync(newPath(kind, name))) name = b + ' ' + n++;
  await writeAtomic(newPath(kind, name), String(text || ''));
  return { kind, name, modified: Date.now(), text: String(text || '') };
});
// null = plik o tej nazwie już istnieje; wyjątek = inny błąd (np. plik zajęty)
ipcMain.handle('doc-rename', (e, kind, from, to) => queued(docPath(kind, from), async () => {
  const a = docPath(kind, from), b = newPath(kind, to);
  if (a === b) return safeName(to);
  const caseOnly = a.toLowerCase() === b.toLowerCase();   // sama wielkość liter: Mac i Windows widzą ten sam plik
  if (!caseOnly && fs.existsSync(b)) return null;
  if (caseOnly) {
    const t = a + '.' + process.pid + '.ren'; await renameRetry(a, t);
    try { await renameRetry(t, b); } catch (err) { await renameRetry(t, a).catch(() => {}); throw err; }
  } else await renameRetry(a, b);
  return safeName(to);
}));
ipcMain.handle('doc-trash', (e, kind, name) => queued(docPath(kind, name), async () => {
  try { await shell.trashItem(docPath(kind, name)); return true; } catch (err) { return false; }
}));
ipcMain.handle('doc-reveal', (e, kind, name) => { if (kind && name) shell.showItemInFolder(docPath(kind, name)); else shell.openPath(rootDir()); });
ipcMain.handle('dir-choose', async (e, title) => {
  const w = BrowserWindow.fromWebContents(e.sender);
  const r = await dialog.showOpenDialog(w, { title, defaultPath: rootDir(), properties: ['openDirectory', 'createDirectory'] });
  if (r.canceled || !r.filePaths[0]) return null;
  settings.dir = r.filePaths[0]; saveSettings(true);
  return settings.dir;
});

/* ---------- wydruk i PDF ---------- */
// Układ strony (A4, marginesy, krój) ustawia arkusz @media print w renderer/style.css — ten sam dla wydruku i PDF.
ipcMain.handle('print', e => new Promise(res => e.sender.print({ printBackground: false }, ok => res(!!ok))));
ipcMain.handle('pdf', async (e, name, title) => {
  const w = BrowserWindow.fromWebContents(e.sender);
  const r = await dialog.showSaveDialog(w, { title, defaultPath: path.join(app.getPath('documents'), safeName(name) + '.pdf'), filters: [{ name: 'PDF', extensions: ['pdf'] }] });
  if (r.canceled || !r.filePath) return null;
  const data = await e.sender.printToPDF({ pageSize: 'A4', printBackground: false, preferCSSPageSize: true });
  await writeAtomic(r.filePath, data);
  return r.filePath;
});
ipcMain.handle('path-reveal', (e, f) => shell.showItemInFolder(String(f)));

/* ---------- okno ---------- */
ipcMain.on('chrome-colors', (e, bg, fg) => {
  const w = BrowserWindow.fromWebContents(e.sender);
  if (isWin && w) try { w.setTitleBarOverlay({ color: bg, symbolColor: fg, height: 52 }); } catch (err) {}
});

/* ---------- aktualizacje (jak w Gapie i Blacie) ---------- */
const REPO = 'michallenczewski/kajet';
let upd = { state: 'idle' };
const verNum = v => String(v || '').replace(/^v/, '').split('.').map(n => parseInt(n, 10) || 0);
const newer = (a, b) => { const x = verNum(a), y = verNum(b); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
const tellAll = (ch, v) => { for (const w of BrowserWindow.getAllWindows()) w.webContents.send(ch, v); };
// W trakcie pobierania, instalacji albo po otwarciu obrazu dysku sprawdzanie niczego nie zmienia.
const updBusy = () => upd && /^(downloading|ready|opened)$/.test(upd.state);
async function updCheck() {
  if (updBusy()) { tellAll('update-status', upd); return upd; }
  try {
    const r = await net.fetch('https://api.github.com/repos/' + REPO + '/releases/latest', { headers: { 'User-Agent': 'Kajet' } });
    if (!r.ok) throw new Error('GitHub ' + r.status);
    const j = await r.json(), v = String(j.tag_name || '').replace(/^v/, '');
    const want = isWin ? /-win-x64\.exe$/ : isMac ? new RegExp('-mac-' + process.arch + '\\.dmg$') : null;
    const a = want && (j.assets || []).find(x => want.test(x.name));
    if (updBusy()) return upd;   // pobieranie zaczęło się, zanim przyszła odpowiedź
    upd = a && newer(v, app.getVersion()) ? { state: 'available', version: v, url: a.browser_download_url, name: a.name.replace(/[^a-z0-9._-]/gi, ''), size: a.size, sha256: /^sha256:[0-9a-f]{64}$/i.test(a.digest || '') ? a.digest.slice(7).toLowerCase() : null } : { state: 'none', version: v };
  } catch (err) { if (updBusy()) return upd; upd = { state: 'error', error: 'network', detail: err.message }; }
  upd.current = app.getVersion(); tellAll('update-status', upd); return upd;
}
// błąd idzie do okna jako kod (network, incomplete, checksum, save, disk), a okno tłumaczy go przez _t
const codeErr = (code, detail) => Object.assign(new Error(detail || code), { kajetCode: code });
async function updInstall() {
  if (upd.state === 'opened' && upd.file) { shell.openPath(upd.file); return true; }   // Mac: ponowne otwarcie pobranego obrazu dysku
  if (upd.state !== 'available') return false;   // jedno pobieranie naraz
  const u = upd;
  const file = path.join(isMac ? app.getPath('downloads') : app.getPath('temp'), u.name);
  u.state = 'downloading'; u.got = 0; delete u.error; tellAll('update-status', u);
  // pobieranie przerywamy, gdy przez 30 s nie przyszedł żaden bajt (zawieszone połączenie)
  const ac = new AbortController(); let lastByte = Date.now(), diskErr = false;
  const stall = setInterval(() => { if (Date.now() - lastByte > 30000) ac.abort(); }, 5000);
  try {
    let r; try { r = await net.fetch(u.url, { headers: { 'User-Agent': 'Kajet' }, signal: ac.signal }); } catch (err) { throw codeErr('network', err.message); }
    if (!r.ok || !r.body) throw codeErr('network', 'HTTP ' + r.status);
    const hash = crypto.createHash('sha256'); let last = 0;
    const src = Readable.fromWeb(r.body);
    src.on('data', c => { lastByte = Date.now(); hash.update(c); u.got += c.length; if (Date.now() - last > 400) { last = Date.now(); tellAll('update-status', u); } });
    const out = fs.createWriteStream(file + '.part'); out.on('error', () => { diskErr = true; });
    try { await pipeline(src, out); } catch (err) { throw codeErr(diskErr ? 'disk' : 'network', err.message); }
    // instalator uruchamiamy tylko wtedy, gdy przyszedł cały i niezmieniony
    if (u.size && u.got !== u.size) throw codeErr('incomplete');
    if (u.sha256 && hash.digest('hex') !== u.sha256) throw codeErr('checksum');
    await fsp.rename(file + '.part', file);
  } catch (err) {
    fsp.unlink(file + '.part').catch(() => {}); u.state = 'available'; u.error = err.kajetCode || 'disk'; u.detail = err.message; tellAll('update-status', u); return false;
  } finally { clearInterval(stall); }
  if (isWin) {
    u.state = 'ready'; tellAll('update-status', u);
    // przed wyjściem okno zapisuje ostatnie zmiany; jeśli zapis się nie uda, nie instalujemy
    if (!(await flushAll('update'))) { u.state = 'available'; u.error = 'save'; tellAll('update-status', u); return false; }
    spawn(file, ['/S', '--force-run'], { detached: true, stdio: 'ignore' }).unref(); quitNow();
  } else if (isMac) { u.state = 'opened'; u.file = file; tellAll('update-status', u); shell.openPath(file); }
  return true;
}
ipcMain.handle('update-get', () => ({ ...upd, current: app.getVersion() }));
ipcMain.handle('update-check', () => updCheck());
ipcMain.handle('update-install', () => updInstall());

/* ---------- zapis przy zamykaniu ---------- */
// Okno zamyka się dopiero, gdy potwierdzi zapis ostatnich zmian.
// Gdy zapis się nie udał, okno zostaje otwarte i mówi o tym; drugie zamknięcie zaraz potem zamyka już bez zapisu.
let quitting = false, quitPending = false, quitFailedAt = 0;
const AGAIN = 20000, recent = t => t && Date.now() - t < AGAIN;
function flushWin(w, reason) {
  if (w.isDestroyed()) return Promise.resolve(true);
  return new Promise(res => {
    // brak odpowiedzi w 8 s liczymy jak nieudany zapis: okno zostaje, a drugie zamknięcie zaraz potem zamyka mimo to
    const id = Math.random().toString(36).slice(2), t = setTimeout(() => done(false), 8000);
    function done(ok) { clearTimeout(t); ipcMain.removeListener('flushed', on); res(ok); }
    function on(e, got, ok) { if (got === id) done(ok !== false); }
    ipcMain.on('flushed', on); w.webContents.send('flush', id, reason || 'close');
  });
}
const flushAll = async reason => (await Promise.all(BrowserWindow.getAllWindows().map(w => flushWin(w, reason)))).every(Boolean);
function quitNow() { quitting = true; for (const w of BrowserWindow.getAllWindows()) w.allowClose = true; saveSettings(true); app.quit(); }

/* ---------- menu ---------- */
// Bez domyślnego menu Electrona (nie ma przeładowania okna). Cofnij i Ponów idą do edytora jako polecenia,
// bo historię zmian prowadzi edytor, a nie przeglądarka. Skróty ⌘Z / ⇧⌘Z menu tylko pokazuje (registerAccelerator: false):
// klawisze obsługuje samo okno, bo droga przez menu bywała zawodna (⌘Z nie cofał).
function setMenu() {
  if (!isMac) { Menu.setApplicationMenu(null); return; }
  const cmd = c => (item, win) => { const w = win || BrowserWindow.getFocusedWindow() || BrowserWindow.getAllWindows()[0]; if (w) w.webContents.send('menu-cmd', c); };
  const t = [{ role: 'appMenu' }, { role: 'fileMenu' },
    { label: 'Edit', submenu: [{ label: 'Undo', accelerator: 'Cmd+Z', registerAccelerator: false, click: cmd('undo') }, { label: 'Redo', accelerator: 'Shift+Cmd+Z', registerAccelerator: false, click: cmd('redo') }, { type: 'separator' },
      { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'pasteAndMatchStyle' }, { role: 'selectAll' }] },
    { label: 'View', submenu: [{ role: 'togglefullscreen' }] }, { role: 'windowMenu' }];
  if (!app.isPackaged) t.push({ label: 'Rozwój', submenu: [{ role: 'reload' }, { role: 'toggleDevTools' }] });
  Menu.setApplicationMenu(Menu.buildFromTemplate(t));
}
// zapamiętane położenie okna tylko wtedy, gdy wciąż leży na którymś ekranie
function boundsOnScreen(b) {
  if (!b || b.width == null) return {};
  const a = screen.getDisplayMatching(b).workArea;
  const ix = Math.min(b.x + b.width, a.x + a.width) - Math.max(b.x, a.x), iy = Math.min(b.y + b.height, a.y + a.height) - Math.max(b.y, a.y);
  if (ix < 100 || iy < 50) return { width: Math.min(b.width, a.width), height: Math.min(b.height, a.height) };
  return b;
}

function createWindow() {
  const b = boundsOnScreen(settings.bounds);
  const win = new BrowserWindow({
    width: b.width || 1280, height: b.height || 860, x: b.x, y: b.y,
    minWidth: 420, minHeight: 320,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#161616' : '#f7f7f5',
    title: 'Kajet', show: false,
    ...(isMac ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 18, y: 19 } }
      : { titleBarStyle: 'hidden', titleBarOverlay: { color: '#f7f7f5', symbolColor: '#4a4945', height: 52 } }),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false }
  });
  if (settings.maximized) win.maximize();
  win.once('ready-to-show', () => win.show());
  const remember = () => { if (!win.isMaximized() && !win.isMinimized()) settings.bounds = win.getBounds(); settings.maximized = win.isMaximized(); saveSettings(); };
  win.on('resize', remember); win.on('move', remember);
  win.on('close', e => {
    if (win.allowClose || recent(win.failedAt)) return;   // zapis już potwierdzony albo drugie zamknięcie zaraz po porażce
    e.preventDefault();
    if (win.flushing) return; win.flushing = true;
    flushWin(win).then(ok => {
      win.flushing = false; saveSettings(true);
      if (ok) { win.allowClose = true; if (!win.isDestroyed()) win.close(); } else win.failedAt = Date.now();
    });
  });
  win.on('enter-full-screen', () => win.webContents.send('fullscreen', true));
  win.on('leave-full-screen', () => win.webContents.send('fullscreen', false));
  // linki otwierają się w przeglądarce, nie w oknie Kajetu
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  return win;
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { const w = BrowserWindow.getAllWindows()[0]; if (w) { if (w.isMinimized()) w.restore(); w.focus(); } });
  app.whenReady().then(() => {
    loadSettings(); setMenu();
    createWindow();
    setTimeout(updCheck, 15000); setInterval(updCheck, 6 * 3600 * 1000);
    app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow(); });
  });
  app.on('window-all-closed', () => { if (!isMac || quitting) app.quit(); });
  // ⌘Q, wylogowanie, wyłączenie komputera: najpierw zapis, potem wyjście.
  app.on('before-quit', e => {
    if (quitting) return;
    if (recent(quitFailedAt)) { quitNow(); return; }
    e.preventDefault();
    if (quitPending) return; quitPending = true;
    flushAll('quit').then(ok => { quitPending = false; if (ok) quitNow(); else quitFailedAt = Date.now(); });
  });
}
