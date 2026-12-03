import assert from 'node:assert/strict';
import test from 'node:test';
import { dispatch, snapshot } from '../server/domain.js';
import { openStore } from '../server/store.js';

function workspace(t) {
  const store = openStore(':memory:');
  t.after(() => store.close());
  const { project } = dispatch(store, { action: 'create-project', data: { name: '批次回归项目' } }, 'user');
  const act = (request, actor = 'ai') => dispatch(store, { ...request, project: project.id }, actor);
  const inspect = () => snapshot(store.read(), project.id);

  function enqueue(title, options = {}) {
    return act({
      action: 'create-batch',
      data: {
        title,
        objective: '交付一个可以验收的改动',
        scope: '当前批次中的任务',
        acceptance: ['复测原操作'],
        ...options,
      },
    }).batch;
  }

  return { act, inspect, enqueue };
}

function writeRequest(action, batch, fields) {
  return { action, batchId: batch.id, executionId: batch.execution.id, ...fields };
}

function passingResult(batch, fields = {}) {
  return writeRequest('finish', batch, {
    outcome: 'passed',
    summary: '完成当前批次',
    verification: '执行回归检查，结果通过',
    ...fields,
  });
}

test('默认领取一批，跳过前置未完成的批次', (t) => {
  const { act, enqueue, inspect } = workspace(t);
  const prerequisite = enqueue('前置工作', { order: 20 });
  const dependent = enqueue('依赖前置的工作', { order: 10, dependencies: [prerequisite.id] });
  const later = enqueue('随后处理的工作', { order: 30 });

  const waiting = act({ action: 'start', batchId: dependent.id });
  assert.equal(waiting.status, 'waiting');
  assert.deepEqual(waiting.batch.missing, [prerequisite.id]);
  assert.equal(waiting.batch.execution, null);
  assert.equal(inspect().project.currentBatchId, null);

  const claimed = act({ action: 'start' });
  assert.equal(claimed.status, 'started');
  assert.equal(claimed.batch.id, prerequisite.id);
  assert.equal(inspect().project.currentBatchId, prerequisite.id);
  assert.deepEqual(inspect().batches.map(({ id, status }) => [id, status]), [
    [dependent.id, 'queued'],
    [prerequisite.id, 'running'],
    [later.id, 'queued'],
  ]);

  const finished = act(passingResult(claimed.batch));
  assert.equal(finished.batch.status, 'done');
  assert.equal(finished.nextBatchId, dependent.id);
  const state = inspect();
  assert.equal(state.project.currentBatchId, null);
  assert.equal(state.nextBatchId, dependent.id);
  assert.equal(state.batches.find(({ id }) => id === dependent.id).execution, null);
});

test('重复领取继续当前执行，并带回最新进展', (t) => {
  const { act, enqueue, inspect } = workspace(t);
  const earlier = enqueue('排在前面的待办');
  const chosen = enqueue('点名执行的批次', { steps: ['定位', '验证'] });
  const { batch } = act({ action: 'start', batchId: chosen.id });
  const { log } = act(writeRequest('progress', batch, {
    stage: 'verify',
    summary: '已保存改动，准备验收',
    remaining: '运行回归',
    files: ['server/domain.js'],
  }));

  const resumed = act({ action: 'start' });
  assert.equal(resumed.status, 'started');
  assert.equal(resumed.batch.id, chosen.id);
  assert.equal(resumed.batch.execution.id, batch.execution.id);
  assert.equal(resumed.batch.execution.stage, 'verify');
  assert.deepEqual(resumed.batch.steps, ['定位', '验证']);
  assert.deepEqual(resumed.latestProgress, log);
  assert.equal(inspect().batches.find(({ id }) => id === earlier.id).status, 'queued');
});

test('切换批次拒绝旧执行写入，暂停批次可带进展接续', (t) => {
  const { act, enqueue, inspect } = workspace(t);
  const first = enqueue('原批次');
  const replacement = enqueue('插入批次');
  enqueue('还没领取的批次');
  const old = act({ action: 'start' }).batch;
  const { log } = act(writeRequest('progress', old, {
    summary: '完成定位',
    stage: 'implement',
  }));
  const switched = act({ action: 'start', batchId: replacement.id }).batch;
  assert.equal(switched.id, replacement.id);
  assert.equal(inspect().batches.find(({ id }) => id === first.id).status, 'paused');
  assert.throws(
    () => act(writeRequest('progress', old, { summary: '旧会话写入' })),
    { status: 409, message: /执行已结束或暂停/ },
  );

  const finished = act(passingResult(switched));
  assert.equal(finished.nextBatchId, first.id);
  const resumed = act({ action: 'start' });
  assert.equal(resumed.batch.id, first.id);
  assert.notEqual(resumed.batch.execution.id, old.execution.id);
  assert.equal(resumed.batch.execution.stage, 'implement');
  assert.deepEqual(resumed.latestProgress, log);
  assert.throws(() => act(passingResult(old)), { status: 409, message: /执行已结束或暂停/ });
  assert.deepEqual(inspect().logs.filter(({ batchId }) => batchId === first.id), [log]);
});

test('变更验收条件后拒绝旧结果，接续时读取新条件', (t) => {
  const { act, enqueue } = workspace(t);
  enqueue('验收条件有变化的批次');
  const { batch } = act({ action: 'start' });
  const { log } = act(writeRequest('progress', batch, {
    stage: 'verify',
    summary: '已有针对旧条件的进展',
  }));

  const { batch: updated } = act({
    action: 'update-batch',
    id: batch.id,
    data: { acceptance: ['复测新增的验收场景'] },
  }, 'user');
  assert.equal(updated.status, 'paused');
  assert.equal(updated.execution, null);
  assert.throws(() => act(passingResult(batch)), { status: 409, message: /执行已结束或暂停/ });

  const resumed = act({ action: 'start' });
  assert.equal(resumed.batch.id, batch.id);
  assert.notEqual(resumed.batch.execution.id, batch.execution.id);
  assert.equal(resumed.batch.execution.stage, 'reproduce');
  assert.deepEqual(resumed.batch.acceptance, ['复测新增的验收场景']);
  assert.deepEqual(resumed.latestProgress, log);
});

test('同一请求重复回填仍是一条记录，改换内容会被拒绝', (t) => {
  const { act, enqueue, inspect } = workspace(t);
  enqueue('流程回填');
  const next = enqueue('下一批');
  const { batch } = act({ action: 'start' });
  const progress = writeRequest('progress', batch, {
    requestId: 'checkpoint',
    summary: '保存验收前进展',
  });
  const checkpoint = act(progress);
  assert.deepEqual(act(progress), checkpoint);
  assert.throws(
    () => act({ ...progress, summary: '使用同一编号写不同内容' }),
    { status: 409, message: /请求编号已用于另一次写入/ },
  );

  const result = passingResult(batch, { requestId: 'completion', files: ['server/domain.js'] });
  const finished = act(result);
  const reordered = Object.fromEntries(Object.entries(result).reverse());
  assert.deepEqual(act(reordered), finished);
  const state = inspect();
  assert.deepEqual(state.logs.map(({ id }) => id), [finished.log.id, checkpoint.log.id]);
  assert.equal(state.nextBatchId, next.id);
  assert.equal(state.project.currentBatchId, null);
});

test('通过验收需要证据，拒绝后可用原执行继续回填', (t) => {
  const { act, enqueue, inspect } = workspace(t);
  enqueue('需要真实证据的批次');
  const { batch } = act({ action: 'start' });
  const result = passingResult(batch, { requestId: 'result', verification: '   ' });
  assert.throws(() => act(result), { status: 400, message: /实际验证证据/ });
  assert.equal(inspect().logs.length, 0);
  assert.equal(inspect().project.currentBatchId, batch.id);
  assert.equal(act({ action: 'context' }).batch.execution.id, batch.execution.id);

  const finished = act({ ...result, verification: '原操作复测通过' });
  assert.equal(finished.batch.status, 'done');
  assert.equal(finished.log.verification, '原操作复测通过');
});

test('未通过验收保留结果，继续时仍领取同一批次', (t) => {
  const { act, enqueue, inspect } = workspace(t);
  enqueue('有验收卡点的批次');
  const next = enqueue('等待处理的下一批');
  const { batch } = act({ action: 'start' });
  const result = act(writeRequest('finish', batch, {
    outcome: 'failed',
    stage: 'verify',
    summary: '运行了回归',
    verification: '有一项未通过',
    remaining: '继续调查失败场景',
  }));
  assert.equal(result.batch.status, 'blocked');
  assert.equal(result.log.outcome, 'failed');
  assert.equal(inspect().project.currentBatchId, batch.id);

  const resumed = act({ action: 'start' });
  assert.equal(resumed.batch.id, batch.id);
  assert.notEqual(resumed.batch.execution.id, batch.execution.id);
  assert.equal(resumed.batch.execution.stage, 'verify');
  assert.deepEqual(resumed.latestProgress, result.log);
  assert.equal(inspect().batches.find(({ id }) => id === next.id).status, 'queued');
});

test('关联提案待确认时可以记进展，网页角色确认后才可完成', (t) => {
  const { act, enqueue, inspect } = workspace(t);
  enqueue('涉及公共接口提案的批次');
  const { batch } = act({ action: 'start' });
  const draft = act({
    action: 'change',
    batchId: batch.id,
    kind: 'interface',
    op: 'create',
    reason: '登记接口约定',
    data: { title: '回归样例接口' },
  });
  assert.equal(draft.status, 'pending');
  assert.ok(!inspect().records.some(({ title }) => title === '回归样例接口'));

  const waiting = act({ action: 'start' });
  assert.equal(waiting.status, 'waiting');
  assert.deepEqual(waiting.batch.pending, [draft.proposal.id]);
  const checkpoint = act(writeRequest('progress', batch, { summary: '记录待确认期间的调查' }));
  assert.equal(checkpoint.log.kind, 'progress');
  assert.throws(() => act(passingResult(batch)), { status: 409, message: /待确认的变更/ });

  const review = { action: 'review', id: draft.proposal.id, decision: 'approve' };
  assert.throws(() => act(review), { status: 403 });
  assert.equal(act(review, 'user').status, 'approved');
  const resumed = act({ action: 'start' });
  assert.equal(resumed.batch.execution.id, batch.execution.id);
  assert.equal(resumed.approvedProposals[0].id, draft.proposal.id);
  assert.equal(act(passingResult(batch)).batch.status, 'done');
});
