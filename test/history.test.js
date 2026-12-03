import assert from 'node:assert/strict';
import test from 'node:test';
import { readHistory, search, snapshot } from '../server/domain.js';
import { seed } from '../server/seed.js';

function fixture() {
  const state = seed();
  const project = state.projects[0];
  state.projects.push({ ...project, id: 'other', name: '另一个项目' });
  state.batches.find(({ id }) => id === 'B-011').archivedAt = '2026-12-01';
  state.logs = Array.from({ length: 65 }, (_, index) => ({
    projectId: project.id, batchId: 'B-010', id: `log-${index}`, title: `记录 ${index}`, kind: 'result',
    summary: '改动说明', verification: `验收证据 ${index}`, files: [`src/entry-${index}.js`],
    createdAt: new Date(Date.UTC(2026, 11, 1, 0, index)).toISOString(),
  }));
  state.logs.unshift({ ...state.logs[0], id: 'archived', batchId: 'B-011', files: ['src/archived.js'] },
    { ...state.logs[0], id: 'unassigned-log', batchId: 'missing' },
    { ...state.logs[0], id: 'other-log', projectId: 'other', files: ['src/other.js'] });
  return { state, project };
}

test('工作台只带最近记录，目标、阶段、归档批次和未关联记录可归组', () => {
  const { state, project } = fixture();
  const compact = snapshot(state, project.id, { compact: true });
  assert.deepEqual(compact.logs.map(({ id }) => id), ['log-64', 'log-63', 'log-62', 'log-61']);
  assert.ok(!Object.hasOwn(compact.logs[0], 'verification'));
  assert.equal(compact.history.total, 67);
  const [regular, archived, unassigned] = compact.history.groups;
  const batch = state.batches.find(({ id }) => id === 'B-010');
  assert.equal(regular.goal, batch.goal);
  assert.equal(regular.phase, batch.phase);
  assert.equal(regular.count, 65);
  assert.equal(archived.archived, true);
  assert.equal(archived.count, 1);
  assert.equal(unassigned.count, 1);
  assert.equal(snapshot(state, project.id).logs.length, 67);
});

test('按需翻页，搜索和记录链接可跨页定位验收并维持项目隔离', () => {
  const { state, project } = fixture();
  const read = (options) => readHistory(state, { project: project.id, ...options });
  const first = read({ batch: 'B-010' });
  const second = read({ batch: 'B-010', page: '2' });
  assert.equal(first.logs.length, 30);
  assert.equal(second.logs.length, 30);
  assert.equal(second.logs[0].id, 'log-34');
  assert.ok(!Object.hasOwn(second.logs[0], 'verification'));
  assert.equal(second.selected.verification, '验收证据 34');
  assert.equal(read({ batch: 'B-010', page: '2', timeline: true }).logs[0].verification, '验收证据 34');

  const found = read({ focus: 'log-0' });
  assert.equal(found.page, 3);
  assert.ok(found.logs.some(({ id }) => id === 'log-0'));
  assert.equal(read({ query: 'src\\entry-0.js' }).total, 2);
  assert.equal(read({ query: 'src/archived.js' }).selected.id, 'archived');
  assert.equal(read({ batch: 'unassigned' }).selected.id, 'unassigned-log');
  assert.equal(read({ detailOnly: true, focus: 'archived' }).selected.id, 'archived');
  assert.equal(read({ focus: 'other-log' }).selected, null);
  assert.deepEqual(read({ detailOnly: true, focus: 'other-log' }), { selected: null });
  assert.deepEqual(search(state, project, 'src\\archived.js').map(({ id }) => id), ['archived']);
  assert.deepEqual(search(state, project, 'src/other.js'), []);
});
