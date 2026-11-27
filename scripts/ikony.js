// Ikony Kajetu z jednego źródła (wytyczne: ../rodzina/ikony/WYTYCZNE_IKONY.md).
// Źródłem jest projekt/logo/kajet.svg (tło 1024 × 1024 od krawędzi do krawędzi, promień 225 px).
// Skrypt renderuje build/icon-win.png (Windows: tło 0–1023) i build/icon.png (macOS: tło 824 px od 100 do 923,
// promień 185 px), a na koniec mierzy zasięg tła w obu plikach (punkt 7 wytycznych).
// Uruchomienie (renderuje sam Electron, bez dodatkowych narzędzi): npx electron scripts/ikony.js
const { app, BrowserWindow } = require('electron');
const fs = require('fs'), path = require('path');
const R = path.join(__dirname, '..');
const src = fs.readFileSync(path.join(R, 'projekt/logo/kajet.svg'), 'utf8');
const body = src.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '').replace(/<title>[\s\S]*?<\/title>/, '');
// litera w ikonie jest tekstem w kroju Newsreader — dołączamy plik kroju z programu, żeby wynik nie zależał od komputera
const font = fs.readFileSync(path.join(R, 'renderer/vendor/newsreader/newsreader-latin-opsz-normal.woff2')).toString('base64');
function page(mac) {
  // na Macu promień 185 px przy boku 824 px; w skali 824/1024 to 230 jednostek źródła
  const b = mac ? body.replace('rx="225"', 'rx="' + (185 * 1024 / 824).toFixed(2) + '"') : body;
  return '<html><head><style>@font-face{font-family:Newsreader;src:url(data:font/woff2;base64,' + font + ')}</style></head><body style="margin:0;background:transparent;overflow:hidden"><svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">' +
    (mac ? '<g transform="translate(100,100) scale(' + 824 / 1024 + ')">' : '<g>') + b + '</g></svg></body></html>';
}
function extent(img) {   // zasięg nieprzezroczystych pikseli w środkowym wierszu i kolumnie
  const { width: w, height: h } = img.getSize(), px = img.toBitmap(), a = (x, y) => px[(y * w + x) * 4 + 3] > 250;
  const run = f => { let lo = -1, hi = -1; for (let i = 0; i < w; i++) if (f(i)) { if (lo < 0) lo = i; hi = i; } return lo + '–' + hi; };
  return 'wiersz ' + run(i => a(i, h >> 1)) + ', kolumna ' + run(i => a(w >> 1, i));
}
app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  try {
    // jedno ukryte okno; treść podmieniamy w miejscu (wczytywanie kolejnych stron bywa przerywane)
    const w = new BrowserWindow({ show: false, width: 1024, height: 1024, useContentSize: true, frame: false, transparent: true, webPreferences: { offscreen: true } });
    await w.loadURL('about:blank');
    for (const [out, mac] of [['build/icon-win.png', false], ['build/icon.png', true]]) {
      await w.webContents.executeJavaScript('document.open();document.write(' + JSON.stringify(page(mac)) + ');document.close();document.fonts.load("92px Newsreader").then(()=>new Promise(r=>requestAnimationFrame(()=>setTimeout(r,300))))');
      let img = await w.webContents.capturePage({ x: 0, y: 0, width: 1024, height: 1024 });
      if (img.getSize().width !== 1024) img = img.resize({ width: 1024, height: 1024, quality: 'best' });
      fs.writeFileSync(path.join(R, out), img.toPNG());
      console.log(out + ': ' + img.getSize().width + ' px, ' + extent(img));
    }
  } catch (err) { console.error(err); process.exitCode = 1; }
  app.exit(process.exitCode || 0);
});
