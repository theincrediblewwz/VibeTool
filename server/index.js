import { randomBytes } from 'node:crypto';
import { createReadStream, existsSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dispatch, readHistory, saveRecording, snapshot } from './domain.js';
import { studioIndex } from './studio.js';
import { openStore } from './store.js';
import { RequestError, requireValue } from './validation.js';
import { openWorkspace } from './workspace.js';

const cwd = fileURLToPath(new URL('../', import.meta.url));
const development = process.argv.includes('--dev');
const port = Number(process.env.VIBETOOL_PORT ?? 4173);
requireValue(Number.isInteger(port) && port >= 0 && port <= 65535, 'VIBETOOL_PORT 无效。');
const home = process.env.VIBETOOL_HOME;
const legacy = process.env.VIBETOOL_DB ? openStore(process.env.VIBETOOL_DB) : null;
const workspace = legacy ? {
  withStore: (_request, use) => use(legacy), close: () => legacy.close(),
} : openWorkspace(home ?? resolve(cwd, '.vibetool'),
  process.env.VIBETOOL_LEGACY_DB ?? (home ? undefined : resolve(cwd, '.vibetool/workspace.sqlite')));
const session = randomBytes(32).toString('hex');
const maxBodySize = 28 * 1024 * 1024;
const appRoot = resolve(cwd, development ? 'public' : 'dist');
const mimeTypes = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.woff': 'font/woff', '.woff2': 'font/woff2',
};

function sendJson(res, value, status = 200) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(value));
}

async function body(req) {
  requireValue(req.headers['content-type']?.split(';')[0] === 'application/json', '请求需要 JSON 内容。', 415);
  requireValue(Number(req.headers['content-length'] ?? 0) <= maxBodySize, '提交内容过大。', 413);
  const chunks = [];
  let length = 0;
  for await (const chunk of req) {
    length += chunk.length;
    if (length > maxBodySize) throw new RequestError('提交内容过大。', 413);
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString()); }
  catch { throw new RequestError('提交内容不是有效的 JSON。'); }
}

function sendFile(req, res, file) {
  const info = statSync(file);
  res.writeHead(200, {
    'Content-Type': mimeTypes[extname(file)] ?? 'application/octet-stream',
    'Content-Length': info.size,
    'Cache-Control': file.endsWith('.html') ? 'no-store' : 'no-cache',
  });
  if (req.method === 'HEAD') res.end();
  else createReadStream(file).pipe(res);
}

function serveMedia(store, res, [, project, id, reviewId, part]) {
  const state = store.read();
  requireValue(state.projects.some((item) => item.id === project && !item.deletedAt), '附件不存在。', 404);
  const resource = state.records.find((item) =>
    item.projectId === project && item.id === id && item.kind === 'resource' && !item.archivedAt);
  if (reviewId) requireValue(resource?.reviews?.some(review => review.id === reviewId), '改稿不存在。', 404);
  const file = resource && store.getMedia(project, reviewId ? reviewId + '-' + part : id);
  requireValue(file, '附件不存在。', 404);
  res.writeHead(200, {
    'Content-Type': file.mime === 'text/html' ? 'text/plain; charset=utf-8' : file.mime,
    'Content-Length': file.bytes.length,
    'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(file.name).replaceAll("'", '%27')}`,
    'Content-Security-Policy': "default-src 'none'; sandbox",
    'Cache-Control': 'no-cache',
  });
  res.end(file.bytes);
}

function hasSession(req) {
  return req.headers.cookie?.split(';').some((item) => item.trim() === `vibetool_session=${session}`);
}

function serveExport(store, res) {
  requireValue(store.exportTo, '该工作区暂不支持导出项目。', 404);
  const directory = mkdtempSync(join(tmpdir(), 'vibetool-export-'));
  const path = join(directory, 'project.sqlite');
  const cleanup = () => rmSync(directory, { recursive: true, force: true });
  try {
    store.exportTo(path);
    res.writeHead(200, {
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': 'attachment; filename="project.sqlite"',
      'Content-Length': statSync(path).size,
      'Cache-Control': 'no-store',
    });
  } catch (error) { cleanup(); throw error; }
  const stream = createReadStream(path);
  stream.once('close', cleanup);
  stream.once('error', () => res.destroy());
  res.once('close', () => stream.destroy());
  stream.pipe(res);
}

let vite;
const server = createServer(async (req, res) => {
  try {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    const host = req.headers.host ?? '';
    requireValue(/^(127\.0\.0\.1|localhost)(:\d+)?$/i.test(host), '请通过本机地址打开 VibeTool。', 403);
    const url = new URL(req.url, `http://${host}`);
    if (req.method === 'GET' && url.pathname === '/api/workspace') {
      const project = url.searchParams.get('project');
      const compact = url.searchParams.get('view') === 'compact';
      return workspace.withStore({ project }, (store) => {
        const data = snapshot(store.read(), project, { compact });
        return sendJson(res, {
          ...data, studio: data.project && studioIndex(store, data.project.id),
          quoteRevision: data.project && store.quotes?.revision(data.project.id),
          storageUnavailable: Boolean(store.storageUnavailable), canExport: Boolean(store.exportTo),
        });
      }, { view: true });
    }
    if (req.method === 'GET' && url.pathname === '/api/history') {
      const params = url.searchParams;
      const options = {
        project: params.get('project'), batch: params.get('batch'), query: params.get('query'),
        page: params.get('page'), focus: params.get('focus'), detailOnly: params.get('detail') === '1',
        timeline: params.get('timeline') === '1',
      };
      return workspace.withStore(options, (store) => sendJson(res, readHistory(store.read(), options)));
    }
    const capture = /^\/api\/recordings\/([\w-]+)\/([0-9a-f-]{36})$/.exec(url.pathname);
    if (capture && req.method === 'POST') {
      requireValue(req.headers.origin === 'http://' + host && hasSession(req), '请从本机工作台保存录屏。', 403);
      requireValue(req.headers['content-type'] === 'video/webm', '需要 WebM 视频。');
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        requireValue(size <= 96 * 1024 * 1024, '录屏超过 96 MB。', 413);
        chunks.push(chunk);
      }
      return workspace.withStore({ project: capture[1] }, store =>
        sendJson(res, saveRecording(store, capture[1], capture[2], Buffer.concat(chunks))), { actor: 'user' });
    }
    const exportMatch = /^\/api\/export\/([\w-]+)$/.exec(url.pathname);
    if (req.method === 'GET' && exportMatch) {
      const source = req.headers['sec-fetch-site'];
      requireValue(hasSession(req) && (!source || source === 'same-origin'), '请从工作台导出项目。', 403);
      return workspace.withStore({ project: exportMatch[1] }, (store) => serveExport(store, res));
    }
    const image = /^\/api\/studio-image\/([\w-]+)\/([a-f0-9]{64})$/.exec(url.pathname);
    if (req.method === 'GET' && image) {
      const project = image[1];
      return workspace.withStore({ project }, store => {
        const file = store.studio?.image(project,image[2]);
        requireValue(file && store.read().projects.some(p => p.id === project && !p.deletedAt), '图片不存在。', 404);
        res.writeHead(200, { 'Content-Type':file.mime, 'Content-Length':file.bytes.length,
          'Content-Security-Policy':"default-src 'none'; sandbox", 'Cache-Control':'private, no-cache' });
        res.end(file.bytes);
      });
    }
    const media = /^\/api\/media\/([\w-]+)\/([\w-]+)(?:\/([\w-]+)\/(base|composite|strokes))?$/.exec(url.pathname);
    if (req.method === 'GET' && media) {
      return workspace.withStore({ project: media[1] }, (store) => serveMedia(store, res, media));
    }
    if (req.method === 'POST' && ['/api/ui', '/api/agent'].includes(url.pathname)) {
      const human = url.pathname === '/api/ui';
      const origin = req.headers.origin;
      requireValue(!origin || origin === `http://${host}`, '请求来源与工作区不匹配。', 403);
      if (human) {
        requireValue(origin === `http://${host}` && hasSession(req),
          '请刷新网页以更新本地会话。', 403);
      }
      const request = await body(req);
      const actor = human ? 'user' : 'ai';
      return workspace.withStore(request, (store) => sendJson(res, dispatch(store, request, actor)), { actor });
    }
    if (url.pathname.startsWith('/api/')) throw new RequestError('接口不存在。', 404);
    requireValue(['GET', 'HEAD'].includes(req.method), '请求方式无效。', 405);
    if (url.pathname === '/') res.setHeader('Set-Cookie', `vibetool_session=${session}; HttpOnly; SameSite=Strict; Path=/api`);
    if (vite) {
      return vite.middlewares(req, res, () => sendJson(res, { error: '页面不存在。' }, 404));
    }
    const file = resolve(appRoot, '.' + decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname));
    requireValue(file.startsWith(appRoot + sep) && existsSync(file) && statSync(file).isFile(),
      url.pathname === '/' ? '请先运行 npm run build。' : '文件不存在。', 404);
    return sendFile(req, res, file);
  } catch (error) {
    if (!(error instanceof RequestError)) console.error(error);
    if (!res.headersSent) sendJson(res, { error: error instanceof RequestError ? error.message : 'VibeTool 无法处理这次请求。' }, error.status ?? 500);
    else res.end();
  }
});

if (development) {
  const { createServer: createVite } = await import('vite');
  vite = await createVite({ root: cwd, server: { middlewareMode: true, hmr: { server } } });
}
server.listen(port, '127.0.0.1', () => {
  const origin = `http://127.0.0.1:${server.address().port}`;
  console.log(`VibeTool  ${origin}`);
  process.parentPort?.postMessage({ type: 'ready', origin });
});
