import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, renameSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { dispatch } from '../server/domain.js';
import { openStore, workspaceTables } from '../server/store.js';
import { openWorkspace } from '../server/workspace.js';

const databaseIn = (repo) => join(repo, '.vibetool', 'project.sqlite');
function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'vibetool-projects-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

function request(workspace, input, actor = 'ai') {
  return workspace.withStore(input, (store) => dispatch(store, input, actor), { actor });
}

function register(workspace, name, repoPath, dataPath) {
  return request(workspace, { action: 'create-project', data: { name, repoPath, dataPath } }, 'user').project.id;
}

function claim(write, project, title) {
  return write({ action: 'start', project, quick: {
    title, objective: '验证项目数据入口', scope: '测试项目', acceptance: ['可以写入并读回'],
  } }).batch;
}

function readFile(databasePath, read) {
  const database = new DatabaseSync(databasePath, { readOnly: true });
  try { return read(workspaceTables(database, 'main', false), database); }
  finally { database.close(); }
}

test('两个仓库各自领批和写回，通用法则跨项目生效，重启后仍可接续', (t) => {
  const root = fixture(t);
  const repoA = join(root, 'repo-a');
  const repoB = join(root, 'repo-b');
  mkdirSync(repoA);
  mkdirSync(repoB);
  const home = join(root, 'application');
  let workspace = openWorkspace(home);
  const write = (...args) => request(workspace, ...args);
  try {
    const a = register(workspace, '项目甲', repoA);
    const b = register(workspace, '项目乙', repoB);
    const first = claim(write, a, '甲批次');
    const second = claim(write, b, '乙批次');
    assert.equal(first.id, second.id);
    const progress = {
      action: 'progress', batchId: first.id, executionId: first.execution.id, summary: '甲项目的进展', requestId: 'progress',
    };
    const saved = write({ ...progress, project: a });
    assert.throws(() => write({ ...progress, project: b }), /先领取批次/);
    const rule = write({
      action: 'change', op: 'create', kind: 'rule', scope: 'global', project: a, batchId: first.id,
      reason: '确认跨项目共用规则', data: { title: '跨项目规则', body: '保存验收' },
    }).proposal;
    assert.equal(write({ action: 'review', project: b, id: rule.id, decision: 'approve' }, 'user').status, 'approved');
    workspace.close();
    workspace = openWorkspace(home);
    assert.deepEqual(write({ ...progress, project: a }).log, saved.log);
    assert.deepEqual(write({ action: 'context', repo: repoA }).latestProgress, saved.log);
    assert.equal(write({ action: 'context', repo: repoB }).latestProgress, null);
    assert.ok(write({ action: 'context', project: b }).globalRules.some(({ title }) => title === '跨项目规则'));
    assert.deepEqual(readFile(databaseIn(repoA), (tables) => tables.read().logs), [saved.log]);
    assert.deepEqual(readFile(databaseIn(repoB), (tables) => tables.read().logs), []);
    assert.equal(readFile(join(home, 'catalog.sqlite'), (tables) => tables.read().logs), undefined);
  } finally { workspace.close(); }
});

test('真实格式的旧库迁入新目录，附件和执行记录可随项目导入或重连', (t) => {
  const root = fixture(t);
  const repo = join(root, 'original');
  const moved = join(root, 'moved');
  const portable = join(root, 'portable');
  mkdirSync(repo);
  mkdirSync(portable);
  const legacyPath = join(root, 'legacy.sqlite');
  const legacy = openStore(legacyPath);
  let project;
  let batch;
  let resource;
  try {
    const write = (input, actor = 'ai') => dispatch(legacy, input, actor);
    project = write({ action: 'create-project', data: { name: '既有项目', repoPath: repo } }, 'user').project.id;
    batch = claim(write, project, '迁移前已领批');
    resource = write({ action: 'change', op: 'create', kind: 'resource', project, data: {
      title: '旧附件', attachment: { name: 'note.txt', mime: 'text/plain', base64: 'VmlhIFNRTGl0ZQ==' },
    } }).record.id;
    write({ action: 'progress', project, batchId: batch.id, executionId: batch.execution.id, summary: '旧库中的进展' });
  } finally { legacy.close(); }

  const home = join(root, 'home');
  const workspace = openWorkspace(home, legacyPath);
  try {
    assert.equal(request(workspace, { action: 'context', project }).latestProgress.summary, '旧库中的进展');
    assert.equal(request(workspace, { action: 'start', project }).batch.execution.id, batch.execution.id);
    readFile(databaseIn(repo), (tables, database) => {
      assert.equal(Buffer.from(tables.getMedia(project, resource).bytes).toString(), 'Via SQLite');
      database.prepare('VACUUM INTO ?').run(join(portable, 'project.sqlite'));
    });
    renameSync(repo, moved);
    const changed = request(workspace, {
      action: 'update-project', project, data: { name: '既有项目', repoPath: moved },
    }, 'user');
    assert.equal(changed.project.id, project);
    assert.equal(request(workspace, { action: 'context', repo: moved }).batch.execution.id, batch.execution.id);
  } finally { workspace.close(); }

  const other = openWorkspace(join(root, 'other-application'));
  try {
    assert.equal(register(other, '已恢复的项目', '', portable), project);
    assert.equal(request(other, { action: 'context', project }).latestProgress.summary, '旧库中的进展');
    assert.equal(readFile(legacyPath, (tables) => tables.read().projects.find(({ id }) => id === project).repoPath), repo);
  } finally { other.close(); }
});
