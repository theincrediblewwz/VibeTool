import { mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, shell, Tray, utilityProcess } from 'electron';
import { installFeedback, trayLabel } from './feedback.js';
import { preview } from './preview.js';
import { applicationHome } from '../server/local-paths.js';

const home = applicationHome();
const runtime = join(home, 'runtime.json');
const windowChrome = {
  darwin: { titleBarStyle: 'hidden', trafficLightPosition: { x: 13, y: 10 } },
  win32: { titleBarStyle: 'hidden' },
}[process.platform];
mkdirSync(join(home, 'Desktop'), { recursive: true });
app.setName('VibeTool');
app.setPath('userData', join(home, 'Desktop'));

let backend;
let window;
let tray;
let origin;
let route = '';
let quitting = false;
let feedback;

function startBackend() {
  return new Promise((resolve, reject) => {
    backend = utilityProcess.fork(join(app.getAppPath(), 'server', 'index.js'), [], {
      serviceName: 'VibeTool Workspace',
      env: { ...process.env, VIBETOOL_HOME: home, VIBETOOL_PORT: '0', VIBETOOL_DB: '' },
      stdio: 'pipe',
    });
    let diagnostics = '';
    const timeout = setTimeout(() => reject(new Error(diagnostics || '本地工作区启动超时。')), 15_000);
    backend.stdout.on('data', (data) => process.stdout.write(data));
    backend.stderr.on('data', (data) => {
      diagnostics = (diagnostics + data).slice(-2_000);
      process.stderr.write(data);
    });
    backend.on('message', (message) => {
      if (message?.type !== 'ready') return;
      clearTimeout(timeout);
      resolve(message.origin);
    });
    backend.on('exit', (code) => {
      clearTimeout(timeout);
      if (quitting) return;
      const error = new Error(diagnostics || `本地工作区已退出（${code}）。`);
      if (origin) {
        dialog.showErrorBox('VibeTool 工作区已停止', error.message);
        app.quit();
      } else reject(error);
    });
  });
}

function publishRuntime() {
  const temporary = runtime + '.' + process.pid;
  writeFileSync(temporary, JSON.stringify({ origin, pid: process.pid, version: app.getVersion() }) + '\n', { mode: 0o600 });
  renameSync(temporary, runtime);
}

function openExternal(rawUrl) {
  const url = new URL(rawUrl);
  if (url.protocol === 'https:' || url.protocol === 'http:') void shell.openExternal(url.href).catch(console.error);
}

function confirmQuit(current) {
  if (quitting || !current || current.isDestroyed()) return;
  const choice = dialog.showMessageBoxSync(current, { type:'question', title:'VibeTool',
    message:'退出 VibeTool 和本地后台？', detail:'请先保存改动，并确认没有正在写入的任务。',
    buttons:['取消','退出 VibeTool'], defaultId:0, cancelId:0 });
  if (choice === 1) app.quit();
}

function showWorkspace() {
  if (!origin || quitting) return;
  if (window) {
    if (window.isMinimized()) window.restore();
    window.show();
    window.focus();
    return;
  }
  const current = new BrowserWindow({
    title: 'VibeTool',
    width: 1330,
    height: 900,
    minWidth: 650,
    minHeight: 530,
    show: false,
    backgroundColor: '#f8f8fa',
    autoHideMenuBar: true,
    ...windowChrome,
    webPreferences: {
      backgroundThrottling: false,
      preload: join(app.getAppPath(), 'desktop', 'preload.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  window = current;
  if (process.platform === 'win32') {
    const update = () => current.webContents.send('vibetool:maximized', current.isMaximized());
    current.on('maximize', update);
    current.on('unmaximize', update);
    current.webContents.on('did-finish-load', update);
    // Window-local, so neither games nor a hidden workspace intercept the chord.
    current.webContents.on('before-input-event', (event, input) => {
      // Some software keyboards report the logical key without a physical code.
      const isQ = input.code ? input.code === 'KeyQ' : input.key?.toLowerCase() === 'q';
      if (input.type !== 'keyDown' || !isQ || !input.control || !input.shift ||
          input.alt || input.meta || input.isAutoRepeat || input.isComposing) return;
      event.preventDefault();
      confirmQuit(current);
    });
  }
  current.webContents.on('will-prevent-unload', event => {
    const discard = dialog.showMessageBoxSync(current, {
      type: 'question', message: '放弃尚未保存的内容？', buttons: ['继续编辑', '放弃'], defaultId: 0, cancelId: 0,
    });
    if (discard === 1) event.preventDefault();
    else quitting = false;
  });
  current.once('ready-to-show', () => current.show());
  current.on('close', event => {
    if (!quitting && feedback?.armed()) { event.preventDefault(); current.hide(); }
  });
  current.webContents.on('did-start-navigation', (_e, _url, inPlace, mainFrame) => {
    if (mainFrame && !inPlace) feedback?.reset();
  });
  current.webContents.on('render-process-gone', () => feedback?.reset());
  current.on('closed', () => { feedback?.reset(); window = null; });
  current.webContents.on('did-navigate-in-page', (_event, url, mainFrame) => {
    if (mainFrame) route = new URL(url).hash;
  });
  current.webContents.on('will-navigate', (event, url) => {
    if (new URL(url).origin !== origin) event.preventDefault();
  });
  current.webContents.setWindowOpenHandler(({ url }) => {
    openExternal(url);
    return { action: 'deny' };
  });
  current.loadURL(origin + '/' + route).catch((error) => {
    if (!current.isDestroyed()) dialog.showErrorBox('VibeTool 无法打开工作台', error.message);
  });
}

function installApplicationMenu() {
  const items = [
    { label: '打开工作台', click: showWorkspace },
    { type: 'separator' },
    { label: '退出 VibeTool', role: 'quit' },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(process.platform === 'darwin' ? [{ label: 'VibeTool', submenu: items }] : []),
    { role: 'editMenu' },
    { role: 'viewMenu', submenu: [{ role: 'reload' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'togglefullscreen' }] },
    { role: 'windowMenu' },
  ]));
  if (process.platform !== 'darwin') {
    const directory = join(app.getAppPath(), 'desktop');
    const image = process.platform === 'win32' ? join(directory, 'icon.ico')
      : nativeImage.createFromPath(join(directory, 'icon.png')).resize({ width: 20, height: 20 });
    tray = new Tray(image);
    tray.setToolTip(trayLabel);
    tray.setContextMenu(Menu.buildFromTemplate(items));
    tray.on('double-click', showWorkspace);
  }
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', showWorkspace);
  app.on('activate', showWorkspace);
  app.on('window-all-closed', () => {});
  app.on('before-quit', event => {
    if (feedback?.recording() && window) {
      event.preventDefault();
      showWorkspace();
      dialog.showMessageBox(window, { message: '请先停止录屏并保存。' });
      return;
    }
    if (feedback && !feedback.mayQuit()) { event.preventDefault(); return; }
    quitting = true;
  });
  app.on('will-quit', () => {
    feedback?.quit();
    quitting = true;
    if (origin) rmSync(runtime, { force: true });
    backend?.kill();
    tray?.destroy();
  });
  app.whenReady().then(async () => {
    const trusted = event => window && event.sender === window.webContents &&
      event.senderFrame === window.webContents.mainFrame && event.senderFrame.url.startsWith(origin + '/');
    if (windowChrome) feedback = installFeedback(trusted, () => window, () => tray);
    ipcMain.on('vibetool:window', (event, action) => {
      if (!trusted(event) || process.platform !== 'win32') return;
      if (action === 'minimize') window.minimize();
      if (action === 'maximize') window.isMaximized() ? window.unmaximize() : window.maximize();
      if (action === 'close') window.close();
      if (action === 'confirm-quit') confirmQuit(window);
    });
    ipcMain.handle('vibetool:preview', (event, project, id) => {
      if (!trusted(event) || ![project, id].every(key => typeof key === 'string' && /^[\w-]+$/.test(key))) return null;
      return preview(window, origin, project, id);
    });
    ipcMain.handle('vibetool:choose-directory', async (event) => {
      if (!window || event.sender !== window.webContents ||
        !event.senderFrame?.url.startsWith(origin + '/')) return null;
      const result = await dialog.showOpenDialog(window, { properties: ['openDirectory', 'createDirectory'] });
      return result.canceled ? null : result.filePaths[0];
    });
    origin = await startBackend();
    publishRuntime();
    installApplicationMenu();
    showWorkspace();
  }).catch((error) => {
    dialog.showErrorBox('VibeTool 无法启动', error.message);
    app.quit();
  });
}
