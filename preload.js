const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('api', {
  load: () => ipcRenderer.invoke('load'),
  save: d => ipcRenderer.invoke('save', d),
  backup: d => ipcRenderer.invoke('backup', d),
  restore: () => ipcRenderer.invoke('restore'),
  refocus: () => ipcRenderer.invoke('refocus'),
  openBackups: () => ipcRenderer.invoke('openBackups'),
  saveText: (n, t) => ipcRenderer.invoke('saveText', n, t),
  importExcel: () => ipcRenderer.invoke('importExcel'),
  excelTemplate: () => ipcRenderer.invoke('excelTemplate'),
  licStatus: () => ipcRenderer.invoke('licStatus'),
  licActivate: c => ipcRenderer.invoke('licActivate', c),
  annualXlsx: d => ipcRenderer.invoke('annualXlsx', d),
  annualPdf: (h, n) => ipcRenderer.invoke('annualPdf', h, n),
  openWa: u => ipcRenderer.invoke('openWa', u),
  driveStatus: () => ipcRenderer.invoke('driveStatus'),
  driveChoose: () => ipcRenderer.invoke('driveChoose'),
  driveNow: () => ipcRenderer.invoke('driveNow'),
  driveOff: () => ipcRenderer.invoke('driveOff')
});
