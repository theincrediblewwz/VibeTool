import { execFile, spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { promisify } from 'node:util';
import { join } from 'node:path';
import { accessSync, constants, readFileSync } from 'node:fs';
import { homedir } from 'node:os';

const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url)));

const execute = promisify(execFile);
export const powershell = script => execute(join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe'),
  ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, timeout: 8000 });

// A Finder launch doesn't inherit the user's shell PATH. Only look in installed
// bundles and conventional CLI locations, never in the selected project.
export function macCodexExecutable(available = file => {
  try { accessSync(file, constants.X_OK); return true; } catch { return false; }
}) {
  const roots = ['/Applications', join(homedir(), 'Applications')];
  const candidates = roots.flatMap(root => [root, join(root, 'Development')].flatMap(directory => [
    join(directory, 'Codex.app/Contents/Resources/codex'),
    join(directory, 'ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex'),
  ]));
  candidates.push('/opt/homebrew/bin/codex', '/usr/local/bin/codex', join(homedir(), '.local/bin/codex'));
  const binary = candidates.find(available);
  if (!binary) throw new Error('未找到 Codex，请检查应用程序中的 Codex 或 ChatGPT，或安装 Codex CLI。');
  return binary;
}

async function windowsCodexExecutable() {
  const { stdout } = await powershell('(Get-AppxPackage OpenAI.Codex | Select-Object -First 1).InstallLocation');
  if (!stdout.trim()) throw new Error('找不到 Windows 版 Codex。');
  return join(stdout.trim(), 'app/resources/codex.exe');
}

async function connect() {
  const executable = process.platform === 'darwin' ? macCodexExecutable() : await windowsCodexExecutable();
  const child = spawn(executable, ['app-server', '--stdio'],
    { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
  let next = 0;
  const pending = new Map();
  let closed = false;
  const write = value => child.stdin.write(JSON.stringify(value) + '\n');
  const stop = () => {
    if (closed) return;
    closed = true;
    for (const req of pending.values()) req.reject(new Error('Codex 连接已关闭。'));
    pending.clear();
    if (!child.killed) child.kill();
  };
  child.once('error', stop);
  child.once('exit', stop);
  child.stdin.on('error', stop);
  const rpc = (method, params) => new Promise((resolve, reject) => {
    if (closed) return reject(new Error('Codex 连接已关闭。'));
    const id = ++next;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error('Codex 请求超时，请检查对话。')); }, 20000);
    pending.set(id, {
      resolve: data => { clearTimeout(timer); resolve(data); },
      reject: error => { clearTimeout(timer); reject(error); },
    });
    write({ method, params, id });
  });
  let active;
  createInterface({ input: child.stdout }).on('line', line => {
    let msg;
    try { msg = JSON.parse(line); } catch { return; }
    if (msg.method) {
      if (msg.id != null) write({ id: msg.id, error: { code: -32601, message: 'Interactive approval unavailable' } });
      if (msg.method === 'turn/completed' && msg.params?.threadId === active) {
        active = null;
        child.stdin.end();
      }
      return;
    }
    const waiter = pending.get(msg.id);
    if (!waiter) return;
    pending.delete(msg.id);
    if (msg.error) waiter.reject(new Error(msg.error.message));
    else waiter.resolve(msg.result);
  });
  try {
    await rpc('initialize', { clientInfo: { name: 'vibetool', title: 'VibeTool', version } });
    write({ method: 'initialized', params: {} });
    return { rpc, stop, track: id => { active = id; } };
  } catch (err) { stop(); throw err; }
}

export async function listThreads(searchTerm = '') {
  const client = await connect();
  try {
    const { data } = await client.rpc('thread/list', { limit: 50, archived: false, sortKey: 'updated_at',
      useStateDbOnly: true, ...(searchTerm.trim() && { searchTerm: searchTerm.trim() }) });
    return data.map(({ id, name, preview, cwd }) =>
      ({ id, title: (name || preview || id).slice(0, 70), cwd }));
  } finally { client.stop(); }
}

export async function deliver(target, text, open = connect) {
  const client = await open();
  const threadId = target.id;
  try {
    const { thread } = await client.rpc('thread/read', { threadId, includeTurns: false });
    if (thread.id !== threadId || thread.cwd !== target.cwd) throw new Error('目标已改变，请重新选择。');
    const turns = await client.rpc('thread/turns/list', { threadId, limit: 1, sortDirection: 'desc' });
    if (thread.status?.type === 'active' || turns.data[0]?.status === 'inProgress') {
      throw new Error('目标正在执行任务，草稿已保留，请稍后发送。');
    }
    const resumed = await client.rpc('thread/resume', { threadId, excludeTurns: true });
    if (resumed.thread.status?.type === 'active') throw new Error('对话忙碌，请稍后再试。');
    if (resumed.thread.id !== threadId || resumed.thread.cwd !== target.cwd) throw new Error('对话校验失败。');
    client.track(threadId);
    const { turn } = await client.rpc('turn/start', { threadId, input: [{ type: 'text', text, text_elements: [] }] });
    if (!turn?.id || !['completed', 'inProgress'].includes(turn.status)) throw new Error('没有收到发送回执，请先检查对话。');
    if (turn.status === 'completed') client.stop();
    return turn.id;
  } catch (err) { client.stop(); throw err; }
}
