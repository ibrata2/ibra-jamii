const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('ibraNative', {
  saveFile: (name, bytes) => ipcRenderer.invoke('save-file', name, bytes),
  openExternal: (url) => ipcRenderer.invoke('open-external', url),
  printPdf: (html, title) => ipcRenderer.invoke('print-pdf', html, title),
  openWindow: (url, title) => ipcRenderer.invoke('open-window', url, title),
  readClipboard: () => ipcRenderer.invoke('read-clipboard'),
});
