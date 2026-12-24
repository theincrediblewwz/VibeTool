import { randomUUID } from 'node:crypto';
import { BrowserWindow, Menu, session } from 'electron';

const host = 'https://prototype.invalid';
const types = { html: 'text/html', htm: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png',
  jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml',
  json: 'application/json', woff: 'font/woff', woff2: 'font/woff2' };
const policy = "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; " +
  "img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-src 'none'";

export async function preview(parent, origin, project, id) {
  const response = await fetch(origin + '/api/media/' + project + '/' + id);
  if (!response.ok) throw new Error('无法读取交互稿。');
  let entry = 'index.html';
  const files = new Map();
  if (response.headers.get('content-type') === 'application/vnd.vibetool.prototype+json') {
    const bundle = await response.json();
    entry = bundle.entry;
    for (const file of bundle.files) files.set(file.path, Buffer.from(file.base64, 'base64'));
  } else if (response.headers.get('content-type') === 'text/plain; charset=utf-8') {
    files.set(entry, Buffer.from(await response.arrayBuffer()));
  } else throw new Error('请选择 HTML 交互稿。');
  if (!files.has(entry) || !/\.html?$/i.test(entry)) throw new Error('找不到交互稿入口。');
  const isolated = session.fromPartition('preview-' + randomUUID(), { cache: false });
  isolated.setPermissionRequestHandler((_web, _permission, answer) => answer(false));
  isolated.setPermissionCheckHandler(() => false);
  isolated.on('will-download', event => event.preventDefault());
  isolated.webRequest.onBeforeRequest((details, answer) => {
    answer({ cancel: !details.url.startsWith(host + '/') && !details.url.startsWith('data:') });
  });
  isolated.protocol.handle('https', request => {
    const url = new URL(request.url);
    let path;
    try { path = decodeURIComponent(url.pathname.slice(1)); } catch { return new Response(null, { status: 400 }); }
    const ext = path.split('.').pop().toLowerCase();
    const type = Object.hasOwn(types, ext) && types[ext];
    if (url.origin !== host || !files.has(path) || !type) return new Response(null, { status: 404 });
    return new Response(files.get(path), { headers: { 'Content-Type': type, 'Content-Security-Policy': policy,
      'X-Content-Type-Options': 'nosniff' } });
  });
  const shortcut = process.platform === 'darwin' ? '⇧⌘S' : 'Ctrl+Shift+S';
  const win = new BrowserWindow({ parent, width: 1180, height: 820, title: '交互稿 · ' + shortcut + ' 截取画面',
    webPreferences: { session: isolated, sandbox: true, contextIsolation: true, nodeIntegration: false } });
  win.on('page-title-updated', event => event.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event, url) => { if (!url.startsWith(host + '/')) event.preventDefault(); });
  return new Promise((resolve, reject) => {
    let capturing = false;
    const capture = async () => {
      if (capturing || win.isDestroyed()) return;
      capturing = true;
      try {
        const image = await win.webContents.capturePage();
        resolve(image.toDataURL());
      } catch (error) { reject(error); }
      finally { if (!win.isDestroyed()) win.destroy(); }
    };
    win.webContents.on('before-input-event', (event, input) => {
      if ((input.control || input.meta) && input.shift && input.code === 'KeyS' && input.type === 'keyDown') {
        event.preventDefault();
        void capture();
      }
    });
    if (process.platform !== 'darwin') win.setMenu(Menu.buildFromTemplate([
      { label: '截取当前画面并批注    Ctrl+Shift+S', click: capture },
      { label: '关闭预览', click: () => win.close() },
    ]));
    win.once('closed', () => {
      isolated.protocol.unhandle('https');
      isolated.webRequest.onBeforeRequest(null);
      files.clear();
      resolve(null);
    });
    win.loadURL(host + '/' + entry.split('/').map(encodeURIComponent).join('/')).catch(error => {
      reject(error);
      if (!win.isDestroyed()) win.destroy();
    });
  });
}
