const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('vibeToolDesktop', {
  chooseDirectory: () => ipcRenderer.invoke('vibetool:choose-directory'),
});
