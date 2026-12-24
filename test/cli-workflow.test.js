import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { dispatch, snapshot } from '../server/domain.js';
import { openStore } from '../server/store.js';

const serverPath = fileURLToPath(new URL('../server/index.js', import.meta.url));
const cliPath = fileURLToPath(new URL('../bin/vibetool.js', import.meta.url));

async function availablePort() {
  const reservation = createServer();
  reservation.listen(0, '127.0.0.1');
  await once(reservation, 'listening');
  const { port } = reservation.address();
  const closed = once(reservation, 'close');
  reservation.close();
  await closed;
  return port;
}

async function workspaceAt(origin, projectId) {
  const response = await fetch(origin + '/api/workspace?project=' + projectId, { signal: AbortSignal.timeout(1_000) });
  assert.ok(response.ok, `工作区读取失败（HTTP ${response.status}）`);
  return response.json();
}

async function withServer(database, projectId, run) {
  const port = await availablePort();
  const origin = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [serverPath], {
    env: { ...process.env, VIBETOOL_DB: database, VIBETOOL_PORT: String(port) },
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  const closed = new Promise((resolve) => child.once('close', resolve));
  let error;
  let diagnostics = '';
  child.once('error', (cause) => { error = cause; });
  child.stderr.setEncoding('utf8').on('data', (chunk) => { diagnostics += chunk; });

  try {
    const deadline = Date.now() + 5_000;
    while (!error && child.exitCode === null && child.signalCode === null && Date.now() < deadline) {
      const state = await workspaceAt(origin, projectId).catch(() => null);
      if (state?.project?.id === projectId) return await run(origin);
      await delay(25);
    }
    throw new Error(`隔离测试服务未能启动。${error?.message ?? diagnostics}`);
  } finally {
    child.kill();
    await closed;
  }
}

function createFixture(database) {
  const store = openStore(database);
  try {
    const { project } = dispatch(store, {
      action: 'create-project',
      data: { name: 'CLI 重启回归项目' },
    }, 'user');
    function enqueue(title) {
      return dispatch(store, {
        action: 'create-batch',
        project: project.id,
        data: { title, objective: '复测 CLI 写回', scope: '临时工作区', acceptance: ['保存并读回结果'] },
      }, 'ai').batch.id;
    }
    return { projectId: project.id, first: enqueue('当前批次'), second: enqueue('下一批') };
  } finally {
    store.close();
  }
}

test('从临时仓库用 CLI 领批和写回，跨服务重启接续并读回验收', { timeout: 30_000 }, async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'vibetool-cli-test-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const database = join(directory, 'workspace.sqlite');
  const { projectId, first, second } = createFixture(database);
  const cli = (origin, args, input) => execFileSync(process.execPath, [cliPath, ...args, '--url', origin], {
    cwd: directory,
    encoding: 'utf8',
    input: input == null ? undefined : JSON.stringify(input),
    timeout: 5_000,
  });

  const checkpoint = await withServer(database, projectId, (origin) => {
    cli(origin, ['link', '--project', projectId]);
    const claimed = JSON.parse(cli(origin, ['start', '--format', 'json']));
    assert.equal(claimed.project.id, projectId);
    assert.equal(claimed.status, 'started');
    assert.equal(claimed.batch.id, first);
    const saved = JSON.parse(cli(origin, ['write', '--json', '-'], {
      action: 'progress',
      batchId: first,
      executionId: claimed.batch.execution.id,
      requestId: 'test-progress',
      stage: 'verify',
      summary: '已保存一条真实命令的进展',
      remaining: '重启服务后继续验收',
    }));
    return saved.log;
  });

  const { result, finalLog } = await withServer(database, projectId, async (origin) => {
    const resumed = JSON.parse(cli(origin, ['start', '--format', 'json']));
    assert.equal(resumed.status, 'started');
    assert.equal(resumed.batch.id, first);
    assert.equal(resumed.batch.execution.id, checkpoint.executionId);
    assert.equal(resumed.batch.execution.stage, 'verify');
    assert.deepEqual(resumed.latestProgress, checkpoint);

    const result = {
      action: 'finish',
      batchId: first,
      executionId: resumed.batch.execution.id,
      requestId: 'test-finish',
      outcome: 'passed',
      summary: '服务重启后接续并完成',
      verification: 'CLI 读回原执行和进展',
      files: ['test/cli-workflow.test.js'],
    };
    const finished = JSON.parse(cli(origin, ['write', '--json', '-'], result));
    assert.equal(finished.batch.status, 'done');
    assert.equal(finished.nextBatchId, second);
    const web = await workspaceAt(origin, projectId);
    assert.equal(web.project.currentBatchId, null);
    assert.deepEqual(web.logs, [finished.log, checkpoint]);
    assert.equal(web.batches.find(({ id }) => id === second).status, 'queued');
    return { result, finalLog: finished.log };
  });

  const reopened = openStore(database);
  try {
    const replay = dispatch(reopened, { ...result, project: projectId }, 'ai');
    assert.deepEqual(replay.log, finalLog);
    const stored = snapshot(reopened.read(), projectId);
    assert.equal(stored.nextBatchId, second);
    assert.deepEqual(stored.logs, [finalLog, checkpoint]);
  } finally {
    reopened.close();
  }
});

test('CLI 单条格式、批量参数、标准输入和部分失败退出码', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'vibetool-many-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const database = join(directory, 'workspace.sqlite');
  const { projectId, first, second } = createFixture(database);
  await withServer(database, projectId, origin => {
    const run = (args, input) => spawnSync(process.execPath, [cliPath, ...args, '--project', projectId, '--url', origin], {
      cwd: directory, encoding: 'utf8', timeout: 5000, input: input && JSON.stringify(input),
    });
    const single = run(['get', first]);
    assert.equal(single.status, 0, single.stderr);
    const entry = JSON.parse(single.stdout);
    assert.equal(entry.id, first);
    const mixed = run(['get', first, 'missing', second, first, '--format', 'json']);
    assert.equal(mixed.status, 2, mixed.stderr);
    const result = JSON.parse(mixed.stdout);
    assert.deepEqual(result.entries[0], entry);
    assert.equal(result.entries[1].id, second);
    assert.deepEqual(result.duplicates, [first]);
    assert.deepEqual(result.failed.map(item => item.id), ['missing']);
    const input = run(['get', '--json', '-'], { ids: [second, first], project: 'other', action: 'delete-project' });
    assert.equal(input.status, 0, input.stderr);
    assert.deepEqual(JSON.parse(input.stdout).entries, result.entries.toReversed());
    assert.deepEqual(JSON.parse(run(['get-many', first]).stdout).entries, [entry]);
    assert.equal(run(['get', 'missing']).status, 1);
    assert.equal(run(['get', first, '--json', '-'], { ids: [second] }).status, 1);
    assert.equal(run(['get-many']).status, 1);
    assert.match(run(['context']).stdout, /vibetool get ID1 ID2/);
  });
});
