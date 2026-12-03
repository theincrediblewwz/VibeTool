const { contextBridge, ipcRenderer } = require('electron');

if (process.platform === 'darwin') {
  window.addEventListener('DOMContentLoaded', () => {
    document.documentElement.classList.add('macos-window');
  }, { once: true });
}

contextBridge.exposeInMainWorld('vibeToolDesktop', {
  chooseDirectory: () => ipcRenderer.invoke('vibetool:choose-directory'),
});
