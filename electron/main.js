// ابرا جامعي — نسخة ويندوز
const { app, BrowserWindow, ipcMain, dialog, shell, protocol, net, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');

const WWW = path.join(__dirname, '..', 'www');
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);

if (!app.requestSingleInstanceLock()) app.quit();
let win;

function createWindow() {
  win = new BrowserWindow({
    width: 1280, height: 820, minWidth: 380, minHeight: 600,
    title: 'ابرا جامعي',
    icon: path.join(__dirname, '..', 'www', 'img', 'logo.png'),
    backgroundColor: '#0a0a0a',
    show: false,
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, spellcheck: false },
  });
  Menu.setApplicationMenu(null);
  win.loadURL('app://local/index.html');
  win.once('ready-to-show', () => { win.maximize(); win.show(); });
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('app://')) { e.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url); } });
}

app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

app.whenReady().then(() => {
  protocol.handle('app', (req) => {
    const u = new URL(req.url);
    let p = path.normalize(path.join(WWW, decodeURIComponent(u.pathname)));
    if (!p.startsWith(WWW)) return new Response('forbidden', { status: 403 });
    return net.fetch(pathToFileURL(p).toString());
  });
  createWindow();
});
app.on('window-all-closed', () => app.quit());

ipcMain.handle('save-file', async (_e, name, bytes) => {
  const ext = path.extname(name).slice(1);
  const r = await dialog.showSaveDialog(win, {
    title: 'حفظ الملف',
    defaultPath: path.join(app.getPath('documents'), name),
    filters: [{ name: ext.toUpperCase(), extensions: [ext] }, { name: 'All', extensions: ['*'] }],
  });
  if (r.canceled || !r.filePath) return false;
  fs.writeFileSync(r.filePath, Buffer.from(bytes));
  shell.showItemInFolder(r.filePath);
  return true;
});

ipcMain.handle('open-external', (_e, url) => { if (/^https?:/.test(url)) shell.openExternal(url); });

ipcMain.handle('print-pdf', async (_e, html, title) => {
  const pw = new BrowserWindow({ show: false, webPreferences: { contextIsolation: true, offscreen: false } });
  try {
    await pw.loadURL('app://local/print.html');
    await pw.webContents.executeJavaScript(`document.title=${JSON.stringify(title || 'IBRA Jamii')};document.getElementById('doc').innerHTML=${JSON.stringify(html)};document.fonts.ready.then(()=>true)`);
    const data = await pw.webContents.printToPDF({
      pageSize: 'A4', printBackground: true,
      margins: { top: 0.6, bottom: 0.7, left: 0.6, right: 0.6 },
      displayHeaderFooter: true,
      headerTemplate: '<div></div>',
      footerTemplate: '<div style="width:100%;text-align:center;font-size:10px;color:#777"><span class="pageNumber"></span></div>',
    });
    return new Uint8Array(data);
  } finally {
    pw.destroy();
  }
});
