// Exercise the actual packaged application and its CLI against an isolated demo.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const mac = process.platform === 'darwin';
const { version } = JSON.parse(readFileSync('package.json'));
const base = mac ? resolve('release', 'VibeTool-darwin-' + process.arch, 'VibeTool.app/Contents')
  : resolve('release', version, 'VibeTool-win32-' + process.arch);
const executable = join(base, mac ? 'MacOS/VibeTool' : 'VibeTool.exe');
const cli = join(base, mac ? 'Resources/vibetool' : 'vibetool.cmd');
assert.ok(existsSync(executable) && existsSync(cli), '请先构建本机桌面包');
const home = mkdtempSync(join(tmpdir(), 'vibetool-parity-'));
const runtime = join(home, 'runtime.json');
const env = { ...process.env, VIBETOOL_HOME: home, VIBETOOL_URL: '', VIBETOOL_LEGACY_DB: '' };
const child = spawn(executable, [], { cwd: home, env, stdio: 'inherit' });
const exit = once(child, 'exit');

function command(params, status = 0, input) {
  const args = [...params, '--desktop', '--project', 'shiguang'];
  const result = mac ? spawnSync(cli, args, { cwd: home, env, input, encoding: 'utf8', timeout: 15000 })
    : spawnSync('cmd.exe', ['/d', '/c', 'vibetool.cmd', ...args], { cwd: base, env, input, encoding: 'utf8', timeout: 15000 });
  assert.equal(result.status, status, result.stderr || String(result.error));
  return JSON.parse(result.stdout);
}

try {
  for (let i = 0; i < 300 && !existsSync(runtime) && child.exitCode === null; i++) await sleep(100);
  assert.ok(existsSync(runtime), '桌面后台没有启动');
  const app = JSON.parse(readFileSync(runtime));
  assert.equal(app.pid, child.pid);
  assert.equal(app.version, version);
  const response = await fetch(app.origin);
  assert.ok(response.ok && (await response.text()).includes('<title>VibeTool</title>'));
  const single = command(['get', 'B-012']);
  const many = command(['get', 'B-012', 'preview-decision', 'B-012', 'missing'], 2);
  assert.deepEqual(many.entries[0], single);
  assert.equal(many.entries[1].id, 'preview-decision');
  assert.deepEqual(many.duplicates, ['B-012']);
  assert.equal(many.failed.length, 1);
  const quote = {action:'quote-add',source:'voice',batchId:'B-012',body:'  原话\r\n保留换行。  ',requestId:'quote-check'};
  const saved = command(['write','--json','-'], 0, JSON.stringify(quote));
  assert.deepEqual(command(['write','--json','-'], 0, JSON.stringify(quote)), saved);
  assert.equal(command(['quotes','--source','voice','--batch','B-012']).items[0].id, saved.id);
  assert.equal(command(['get', saved.id, 'B-012']).entries[0].body, quote.body);
  assert.match(command(['context','--format','json']).quoteGuidance, /quote-add/);
  const view = command(['studio', 'architecture']);
  assert.equal(view.version, 0);
  assert.ok(view.document.nodes.some(node => node.ref === 'preview-decision'));
  const draft = { type:'map', id:'parity', title:'Desktop parity', pending:true, nodes:[{id:'root', title:'Preview'}] };
  const save = (document, version) => command(['write', '--json', '-'], 0,
    JSON.stringify({ action:'studio-save', version, document }));
  save(draft, 0);
  assert.ok(command(['context','--format','json']).studio.requests.some(r => r.id === 'parity'));
  save({ ...draft, pending:false, text:'Verify preview' }, 1);
  assert.ok(command(['diff','parity']).changes.some(c => c.after === 'Verify preview'));
  console.log('Desktop, local server and bundled CLI verified:', process.platform, version);
} finally {
  if (child.exitCode === null) child.kill();
  await exit;
  rmSync(home, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 });
}
