// Kajet — most między oknem a procesem głównym. Wersja przeglądarkowa (do testów) ma ten sam zestaw w renderer/web-api.js.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('api', {
  platform: process.platform,
  web: false,
  docsList: () => ipcRenderer.invoke('docs-list'),
  docRead: (kind, name) => ipcRenderer.invoke('doc-read', kind, name),
  docSave: (kind, name, text) => ipcRenderer.invoke('doc-save', kind, name, text),
  docNew: (kind, base, text) => ipcRenderer.invoke('doc-new', kind, base, text),
  docRename: (kind, from, to) => ipcRenderer.invoke('doc-rename', kind, from, to),
  docTrash: (kind, name) => ipcRenderer.invoke('doc-trash', kind, name),
  docReveal: (kind, name) => ipcRenderer.invoke('doc-reveal', kind, name),
  dirChoose: title => ipcRenderer.invoke('dir-choose', title),
  print: () => ipcRenderer.invoke('print'),
  pdf: (name, title) => ipcRenderer.invoke('pdf', name, title),
  pathReveal: f => ipcRenderer.invoke('path-reveal', f),
  // zamykanie okna: proces główny prosi o zapis ostatnich zmian i czeka na potwierdzenie
  onFlush: cb => ipcRenderer.on('flush', (e, id, reason) => Promise.resolve(reason).then(cb).then(ok => ipcRenderer.send('flushed', id, ok !== false), () => ipcRenderer.send('flushed', id, false))),
  onMenuCmd: cb => ipcRenderer.on('menu-cmd', (e, c) => cb(c)),
  chromeColors: (bg, fg) => ipcRenderer.send('chrome-colors', bg, fg),
  onFullscreen: cb => ipcRenderer.on('fullscreen', (e, v) => cb(v)),
  updateGet: () => ipcRenderer.invoke('update-get'),
  updateCheck: () => ipcRenderer.invoke('update-check'),
  updateInstall: () => ipcRenderer.invoke('update-install'),
  onUpdateStatus: cb => ipcRenderer.on('update-status', (e, s) => cb(s)),
});
