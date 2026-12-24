import { app, BrowserWindow, desktopCapturer, dialog, globalShortcut, ipcMain, Notification, screen, shell, systemPreferences } from 'electron';
import { join } from 'node:path';
import { listThreads, deliver, powershell } from './codex.js';

const mac = process.platform === 'darwin';
export const trayLabel = process.platform === 'win32' ? 'VibeTool · 在工作台按 Ctrl+Shift+Q 退出' : 'VibeTool';
const recordKey = mac ? 'Command+Option+9' : 'Control+Alt+F9';
const voiceKey = mac ? 'Command+Option+0' : 'Control+Alt+F10';
async function sources() {
  // Ask only after the user clicks 获取窗口. A denied Mac can still enumerate
  // some windows, which would otherwise look like a valid recording source.
  const list = await desktopCapturer.getSources({ types: ['window', 'screen'], thumbnailSize: { width: 0, height: 0 } });
  if (mac && ['denied', 'restricted'].includes(systemPreferences.getMediaAccessStatus('screen'))) {
    throw new Error('请在系统设置的「屏幕与系统音频录制」中允许 VibeTool 录屏，然后退出并重新打开应用。');
  }
  return list;
}

export function installFeedback(trusted, main, tray) {
  let draft, chosen, target, sending = false, recording = false, dirty = false;
  let options = [], threads = [];
  const armed = () => Boolean(chosen || target);
  const channel = (name, fn) => ipcMain.handle('feedback:' + name, (event, ...args) => {
    if (!trusted(event)) throw new Error('请从工作台操作。');
    return fn(...args);
  });
  const toggle = (key, on, callback) => {
    if (!on) return globalShortcut.unregister(key);
    if (!globalShortcut.isRegistered(key) && !globalShortcut.register(key, callback)) throw new Error(key + ' 快捷键已被占用。');
  };
  function showDraft(reference) {
    if (!target || sending) return;
    if (!draft) {
      draft = new BrowserWindow({ width: 580, height: 390, minWidth: 420, minHeight: 340, show: false,
        alwaysOnTop: true, autoHideMenuBar: true, title: '语音草稿 · VibeTool',
        webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, preload: join(import.meta.dirname, 'draft.cjs') } });
      draft.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
      draft.webContents.on('will-navigate', event => event.preventDefault());
      draft.on('close', event => { event.preventDefault(); draft.hide(); });
      draft.once('closed', () => { draft = null; dirty = false; });
      draft.loadFile(join(import.meta.dirname, 'draft.html')).then(() => { if (draft) showDraft(reference); });
      return;
    }
    const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
    const [w, h] = draft.getSize();
    draft.setPosition(Math.round(area.x + (area.width - w) / 2), Math.round(area.y + (area.height - h) / 2));
    if (mac) app.focus({ steal: true });
    draft.show();
    draft.focus();
    draft.webContents.send('draft-focus', target, reference);
    if (mac) return;
    const rect = draft.getContentBounds();
    const point = screen.dipToScreenPoint({ x: Math.round(rect.x + rect.width / 2), y: Math.round(rect.y + rect.height / 2) });
    powershell('Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.Cursor]::Position = [System.Drawing.Point]::new(' +
      point.x + ',' + point.y + ')').catch(() => {});
  }
  ipcMain.on('draft-changed', (event, changed) => {
    if (draft && event.sender === draft.webContents) dirty = Boolean(changed);
  });
  ipcMain.on('draft-hide', event => {
    if (draft && event.sender === draft.webContents) draft.hide();
  });
  ipcMain.handle('draft-submit', async (event, id, message) => {
    if (!draft || event.sender !== draft.webContents || event.senderFrame !== draft.webContents.mainFrame ||
        !target || target.id !== id || sending || typeof message !== 'string' || !message.trim() || message.length > 12000) {
      throw new Error('草稿或对话已变化，请重新核对。');
    }
    const destination = target;
    sending = true;
    try {
      const { response } = await dialog.showMessageBox(draft, { type: 'question', buttons: ['返回编辑', '确认发送'],
        defaultId: 0, cancelId: 0, message: '发送至 Codex 对话「' + destination.title + '」？',
        detail: '请确认该对话当前空闲。通过本机 Codex 启动新一轮任务。\n' + destination.cwd + '\n' + destination.id + '\n\n' + message.slice(0, 400) });
      if (response !== 1 || destination !== target) return false;
      await deliver(destination, message);
      return true;
    } finally { sending = false; }
  });
  channel('list', async () => {
    const hidden = new Set([main().getMediaSourceId(), draft?.getMediaSourceId()]);
    options = (await sources()).filter(s => !hidden.has(s.id)).map(({ id, name }) => ({ id, name }));
    return options;
  });
  channel('settings', () => {
    if (mac) return shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture');
  });
  channel('threads', async query => {
    threads = await listThreads(String(query).slice(0, 120));
    return threads;
  });
  channel('voice', id => {
    if (sending) throw new Error('正在发送，请稍候。');
    const selected = threads.find(t => t.id === id);
    if (id && !selected) throw new Error('请重新选择对话。');
    toggle(voiceKey, !!selected, showDraft);
    target = selected;
    if (draft) draft.hide();
    return target ?? null;
  });
  channel('draft', (project, id) => {
    if (project === undefined && id === undefined) return showDraft();
    if (![project, id].every(v => typeof v === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(v))) throw new Error('无效的录屏编号。');
    const bundled = join(app.getAppPath(), mac ? '../vibetool' : '../../vibetool.cmd');
    const command = !app.isPackaged ? 'vibetool' : mac ? "'" + bundled.replaceAll("'", "'\\''") + "'" : 'vibetool';
    const hint = app.isPackaged && !mac ? '（本机命令行位于 ' + bundled + '）' : '';
    showDraft('请查看 VibeTool 录屏及逐帧批注' + hint + '：' + command + ' video ' + id + ' video-' +
      id.slice(0, 8) + '-' + Date.now() + ' --desktop --project ' + project);
  });
  channel('arm', id => {
    const selected = options.find(s => s.id === id);
    if (id && !selected) throw new Error('请重新选择录制源。');
    toggle(recordKey, !!selected, () => main()?.webContents.send('record-toggle'));
    chosen = selected;
    return chosen ?? null;
  });
  channel('verify', async () => {
    const source = chosen;
    if (!source || !(await sources()).some(s => s.id === source.id && (s.name === source.name || s.id.startsWith('screen:'))) || source !== chosen)
      throw new Error('录制源已变化，请重新选择。');
    return chosen.id;
  });
  channel('notice', (active, text, unsaved) => {
    recording = active || unsaved;
    if (mac) app.dock?.setBadge(active ? 'REC' : unsaved ? '!' : '');
    tray()?.setToolTip(active ? 'VibeTool · 正在录屏 Ctrl+Alt+F9 停止' : unsaved ? 'VibeTool · 录屏待保存' : trayLabel);
    if (Notification.isSupported()) new Notification({ title: 'VibeTool', body: String(text).slice(0, 180), silent: true }).show();
  });
  const reset = () => {
    chosen = null;
    toggle(recordKey, false);
    recording = false;
    if (mac) app.dock?.setBadge('');
    tray()?.setToolTip(trayLabel);
  };
  channel('target', () => target ?? null);
  return { armed, reset, recording: () => recording, mayQuit() {
    if (sending) {
      dialog.showMessageBox({ message: '请等待 Codex 发送结果后退出。' });
      return false;
    }
    if (dirty && dialog.showMessageBoxSync({ message: '退出会丢失未发送的语音草稿。', buttons: ['取消', '放弃草稿并退出'],
      defaultId: 0, cancelId: 0 }) !== 1) return false;
    draft?.destroy();
    return true;
  }, quit() {
    reset();
    toggle(voiceKey, false);
    target = null;
    draft?.destroy();
  } };
}
