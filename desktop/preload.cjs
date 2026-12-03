const { contextBridge, ipcRenderer } = require('electron');

const windowClass = { darwin: 'macos-window', win32: 'windows-window' }[process.platform];
if (windowClass) {
  window.addEventListener('DOMContentLoaded', () => {
    document.documentElement.classList.add(windowClass);
  }, { once: true });
}

contextBridge.exposeInMainWorld('vibeToolDesktop', {
  chooseDirectory: () => ipcRenderer.invoke('vibetool:choose-directory'),
});
