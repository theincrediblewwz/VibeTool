import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { dispatch, readHistory, snapshot } from '../server/domain.js';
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

test('已打开的历史在另一工作区连接写入后能读到新记录', (t) => {
  const home = join(fixture(t), 'application');
  const reader = openWorkspace(home);
  const writer = openWorkspace(home);
  try {
    const project = register(reader, '共享目录历史');
    const read = () => reader.withStore({ project }, (store) => readHistory(store.read(), { project }));
    const batch = claim((input) => request(writer, input), project, '一个任务');
    assert.equal(read().total, 0);

    const input = { action: 'progress', project, batchId: batch.id, executionId: batch.execution.id };
    const first = request(writer, { ...input, summary: '第二个连接回写' }).log;
    assert.equal(read().selected.id, first.id);
    const second = request(reader, { ...input, summary: '当前连接再次回写' }).log;
    assert.equal(read().total, 2);
    assert.equal(read().selected.id, second.id);
  } finally { writer.close(); reader.close(); }
});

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
    write({ action: 'delete-project', project }, 'user');
  } finally { legacy.close(); }

  const home = join(root, 'home');
  const workspace = openWorkspace(home, legacyPath);
  try {
    assert.throws(() => request(workspace, { action: 'context', project }), { status: 410 });
    assert.equal(request(workspace, { action: 'restore-project', project }, 'user').status, 'restored');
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

test('项目可经回收站删除和恢复，旧执行与文件保留，最后一个项目可删除', (t) => {
  const root = fixture(t);
  const repo = join(root, 'repo');
  const home = join(root, 'application');
  mkdirSync(repo);
  let workspace = openWorkspace(home);
  const write = (...args) => request(workspace, ...args);
  const view = (project) => workspace.withStore({ project }, (store) => snapshot(store.read(), project), { view: true });
  const trash = (project, action, requestId) => write({ project, action, requestId }, 'user');
  try {
    const project = register(workspace, '测试项目', repo);
    const claimed = claim(write, project, '待接续批次');
    const progress = write({ action: 'progress', project, batchId: claimed.id, executionId: claimed.execution.id, summary: '保留此进展' });
    const { record } = write({ action: 'change', op: 'create', kind: 'resource', project, data: {
      title: '保留此附件', attachment: { name: 'note.txt', mime: 'text/plain', base64: 'c2F2ZWQ=' },
    } });
    const database = readFileSync(databaseIn(repo));

    assert.throws(() => write({ action: 'delete-project', project }), { status: 403 });
    const deleted = trash(project, 'delete-project', 'delete-once');
    assert.equal(deleted.status, 'deleted');
    assert.equal(trash(project, 'delete-project', 'delete-once').project.deletedAt, deleted.project.deletedAt);
    assert.throws(() => write({ action: 'context', project }), { status: 410 });
    assert.throws(() => write({ action: 'start', repo }), { status: 410 });
    assert.throws(() => write({ action: 'restore-project', project }), { status: 403 });
    assert.throws(() => register(workspace, '同一仓库', repo), /请先恢复/);
    assert.deepEqual(readFileSync(databaseIn(repo)), database);
    assert.deepEqual(view().deletedProjects.map(({ id }) => id), [project]);

    trash('shiguang', 'delete-project');
    workspace.close();
    workspace = openWorkspace(home);
    assert.equal(view().project, null);
    assert.equal(view().projects.length, 0);
    assert.equal(view().deletedProjects.length, 2);
    assert.throws(() => view(project), { status: 410 });

    assert.equal(trash(project, 'restore-project').project.id, project);
    assert.equal(trash(project, 'delete-project', 'delete-once').status, 'deleted');
    assert.equal(view().project.id, project);
    assert.deepEqual(write({ action: 'context', project }).latestProgress, progress.log);
    assert.equal(write({ action: 'start', project }).batch.execution.id, claimed.execution.id);
    workspace.withStore({ project }, (store) => {
      assert.equal(Buffer.from(store.getMedia(project, record.id).bytes).toString(), 'saved');
    });
  } finally { workspace.close(); }
});

test('按文件查找时可同时打开架构和其他记录，跳过原记录及归档条目', (t) => {
  const root = fixture(t);
  const repo = join(root, 'repo');
  mkdirSync(repo);
  const workspace = openWorkspace(join(root, 'application'));
  try {
    const project = register(workspace, '路径回查项目', repo);
    const write = (input, actor) => request(workspace, { ...input, project }, actor);
    const path = 'src/components/work item.js';
    function createArchitecture(title, file) {
      const { proposal } = write({ action: 'change', op: 'create', kind: 'architecture', reason: '核对关联文件',
        data: { title, paths: [file] } });
      return write({ action: 'review', id: proposal.id, decision: 'approve' }, 'user').proposal.appliedRecordId;
    }
    const architecture = createArchitecture('关联架构', join(repo, path));
    const archived = createArchitecture('已归档架构', path);
    createArchitecture('名称前缀相近的文件', path + '.test.js');
    const archive = write({ action: 'change', op: 'archive', kind: 'architecture', id: archived, reason: '整理旧记录' });
    write({ action: 'review', id: archive.proposal.id, decision: 'approve' }, 'user');

    const batch = claim(write, project, '回查批次');
    const progress = (file, summary) => write({ action: 'progress', batchId: batch.id, executionId: batch.execution.id,
      summary, files: [file] }).log;
    const source = progress('src\\components\\work item.js', '原记录');
    const related = progress('./' + path, '另一条执行记录');
    const results = write({ action: 'search', query: source.files[0], filePath: true, sourceLog: source.id }).results;
    assert.deepEqual(results.map(({ id, kind }) => [id, kind]), [[architecture, 'architecture'], [related.id, 'log']]);
    assert.equal(write({ action: 'get', id: related.id }).entry.summary, '另一条执行记录');
    assert.deepEqual(write({ action: 'search', query: 'src/missing.js', filePath: true }).results, []);
    assert.ok(write({ action: 'search', query: '原记录' }).results.some(({ id }) => id === source.id));
  } finally { workspace.close(); }
});

test('素材词库按项目汇总，改稿关联批次并保持原附件和旧版笔迹', t => {
  const home = join(fixture(t), 'art');
  let workspace = openWorkspace(home);
  try {
    const project = register(workspace, '画册');
    const other = register(workspace, '其他');
    const send = input => request(workspace, { project, ...input });
    const batch = claim(send, project, '标注界面');
    const attachment = { name: 'a.html', mime: 'text/html', base64: Buffer.from('<button>go</button>').toString('base64') };
    const change = { action: 'change', kind: 'resource' };
    const { record } = send({ ...change, op: 'create', data: { title: '预览', tags: ['交互稿', '初稿A', '初稿A'], attachment } });
    const { id } = record;
    assert.deepEqual(record.tags, ['交互稿', '初稿A']);
    const tags = project => send({ project, action: 'tags' }).groups.flatMap(group => group.tags);
    assert.ok(tags(project).includes('初稿A'));
    for (const tag of ['狙击枪', '人物', '天空盒', '水体', '瀑布', '动作捕捉', '飞船', '字体']) {
      assert.ok(tags(other).includes(tag));
    }
    assert.match(send({ action: 'context' }).ruleGuidance, /允许 AI.*新建项目标签/);
    assert.ok(!tags(other).includes('初稿A'));
    send({ ...change, id, version: 1, op: 'update', data: { tags: ['修订B'] } });
    assert.ok(!tags(project).includes('初稿A'));
    const base = { name: 'icon.png', mime: 'image/png', base64: readFileSync('desktop/icon.png').toString('base64') };
    const strokes = [{ tool: 'pen', color: '#000000', size: 4, points: [[1, 2]] }];
    const data = { base, composite: base, strokes, note: '调大图标', width: 32, height: 32 };
    const save = { action: 'save-review', id, version: 2, batchId: batch.id, data };
    assert.throws(() => send({ ...save, project: other }), /找不到素材/);
    assert.throws(() => send({ ...save, data: { ...data, composite: attachment } }), /PNG/);
    const first = send(save).review;
    assert.throws(() => send(save), /已更新/);
    send({ ...save, version: 3, data: { ...data, strokes: [] } });
    workspace.close();
    workspace = openWorkspace(home);
    const [ref] = send({ action: 'context', batchId: batch.id }).references;
    assert.equal(ref.reviews.length, 2);
    assert.equal(send({ action: 'search', query: '修订B 调大图标' }).results[0].id, id);
    workspace.withStore({ project }, store => {
      const bytes = key => Buffer.from(store.getMedia(project, key).bytes);
      assert.equal(bytes(id).toString('base64'), attachment.base64);
      assert.deepEqual(JSON.parse(bytes(first.id + '-strokes')), strokes);
      assert.deepEqual(JSON.parse(bytes(ref.reviews[1].id + '-strokes')), []);
    });
  } finally { workspace.close(); }
});
