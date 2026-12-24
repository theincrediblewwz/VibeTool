const { contextBridge, ipcRenderer } = require('electron');

const windowClass = { darwin: 'macos-window', win32: 'windows-window' }[process.platform];
if (windowClass) {
  window.addEventListener('DOMContentLoaded', () => {
    document.documentElement.classList.add(windowClass);
  }, { once: true });
}

contextBridge.exposeInMainWorld('vibeToolDesktop', {
  feedback: windowClass ? {
    mac: process.platform === 'darwin',
    recordKey: process.platform === 'darwin' ? '⌥⌘9' : 'Ctrl + Alt + F9',
    voiceKey: process.platform === 'darwin' ? '⌥⌘0' : 'Ctrl + Alt + F10',
    ...Object.fromEntries(['list','threads','voice','draft','arm','verify','notice','target','settings'].map(name =>
      [name, (...args) => ipcRenderer.invoke('feedback:' + name, ...args)])),
    onToggle: callback => { ipcRenderer.on('record-toggle', () => callback()); },
  } : null,
  preview: (project, id) => ipcRenderer.invoke('vibetool:preview', project, id),
  windowAction: process.platform === 'win32' ? action => ipcRenderer.send('vibetool:window', action) : null,
  onMaximized: callback => {
    const listener = (_, value) => callback(value);
    ipcRenderer.on('vibetool:maximized', listener);
    return () => ipcRenderer.removeListener('vibetool:maximized', listener);
  },
  chooseDirectory: () => ipcRenderer.invoke('vibetool:choose-directory'),
});
