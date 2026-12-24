import assert from 'node:assert/strict';
import test from 'node:test';
import { dispatch } from '../server/domain.js';
import { seed } from '../server/seed.js';

const project = 'shiguang';
const many = (store, ids, extra = {}) => dispatch(store, { action: 'get-many', project, ids, ...extra }, 'ai');

test('一次只读查询覆盖所有详情类型，与单条读取一致，保留首次出现顺序', () => {
  const state = seed();
  state.records.push({ kind: 'feedback', id: 'note', projectId: project, body: '全文'.repeat(500), version: 7 });
  const before = structuredClone(state);
  const ids = ['proposal-preview', 'log-import', 'note', 'B-015', 'preview-interface', 'preview-mockup',
    'rule-goal', 'preview-decision'];
  let reads = 0;
  const store = { read: () => { reads++; return state; } };
  const result = many(store, ['proposal-preview', 'log-import', ...ids, 'note', 'note']);
  assert.equal(reads, 1);
  assert.deepEqual(result.duplicates, ['proposal-preview', 'log-import', 'note']);
  assert.deepEqual(result.failed, []);
  assert.equal(result.project, project);
  assert.deepEqual(result.entries.map(item => item.id), ids);
  assert.deepEqual(result.entries, ids.map(id => dispatch(store, { action: 'get', id, project }, 'ai').entry));
  assert.equal(result.entries[0].targetKind, 'interface');
  assert.equal(result.entries[1].kind, 'log');
  assert.equal(result.entries[2].body.length, 1000);
  assert.equal(result.entries[2].version, 7);
  assert.deepEqual(result.entries[3].missing, ['B-012']);
  assert.deepEqual(state, before);
});

test('跨项目、归档、不可读和不存在的编号统一返回未命中，同名批次只读当前项目', () => {
  const state = seed();
  const other = { projectId: 'other', title: '不应泄露的内容' };
  state.projects.push({ id: other.projectId, name: '项目二' });
  state.batches.unshift({ ...state.batches[0], ...other, id: 'B-012' });
  state.batches.push({ ...state.batches[0], projectId: project, id: 'archived-batch', archivedAt: '2026' });
  state.records.push({ ...other, id: 'other-entry', kind: 'resource' },
    { id: 'archived', projectId: project, kind: 'resource', archivedAt: '2026' },
    { id: 'internal', projectId: project, kind: 'other' });
  state.logs.push({ ...other, id: 'other-log' });
  state.proposals.push({ ...other, id: 'other-proposal', kind: 'architecture' });
  const store = { read: () => state };
  const failed = ['other-entry', 'other-log', 'other-proposal', 'archived-batch', 'archived', 'internal', 'missing'];
  const result = many(store, [...failed, 'B-012', 'other-log', 'rule-goal']);
  assert.deepEqual(result.entries.map(item => item.id), ['B-012', 'rule-goal']);
  assert.equal(result.entries[0].projectId, project);
  assert.equal(result.entries[1].projectId, null);
  assert.deepEqual(result.failed, failed.map(id => ({ id, error: '找不到这条记录。' })));
  assert.deepEqual(result.duplicates, ['other-log']);
  assert.ok(!JSON.stringify(result).includes(other.title));
  assert.deepEqual(many(store, ['B-012', 'log-upload'], { kind: 'log' }).entries.map(e => e.id), ['log-upload']);
  assert.throws(() => many(store, ['B-012'], { project: 'absent' }), { status: 404 });
  assert.throws(() => dispatch(store, { action: 'get', id: 'other-entry', project }, 'ai'), { status: 404 });
});

test('批量上限在去重前校验，满 200 项可读取，非法输入不被截断', () => {
  const state = seed();
  const store = { read: () => state };
  const ids = Array.from({ length: 200 }, (_, i) => 'resource-' + i);
  state.records.push(...ids.map(id => ({ projectId: project, kind: 'resource', id })));
  assert.deepEqual(many(store, ids).entries.map(e => e.id), ids);
  for (const invalid of [[], null, 'B-012', [null], [123], [{}], [' '], ['x'.repeat(151)], [...ids, ids[0]]]) {
    assert.throws(() => many(store, invalid), { status: 400 });
  }
});
