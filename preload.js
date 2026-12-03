const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('pbsDiagnostics', {
  markStage: (stage) => ipcRenderer.invoke('pbs-stage', String(stage)),
  reportFailure: (failure) => ipcRenderer.invoke('pbs-renderer-failure', failure),
  copyReport: (report) => ipcRenderer.invoke('pbs-copy-report', report),
  openDownloads: () => ipcRenderer.invoke('pbs-open-downloads'),
  retry: () => ipcRenderer.invoke('pbs-retry'),
  close: () => ipcRenderer.invoke('pbs-close'),
  getGpuSnapshot: () => ipcRenderer.invoke('pbs-gpu-snapshot'),
  onMainDiagnostic: (callback) => ipcRenderer.on('pbs-main-diagnostic', (_event, data) => callback(data))
});

window.addEventListener('DOMContentLoaded', () => {
  document.addEventListener('wheel', (event) => {
    if (event.ctrlKey) event.preventDefault();
  }, { passive: false });
});
