const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('ibraNative', {
  saveFile: (name, bytes) => ipcRenderer.invoke('save-file', name, bytes),
  openExternal: (url) => ipcRenderer.invoke('open-external', url),
  printPdf: (html, title) => ipcRenderer.invoke('print-pdf', html, title),
  openWindow: (url) => ipcRenderer.invoke('open-window', url),
  readClipboard: () => ipcRenderer.invoke('read-clipboard'),
});
