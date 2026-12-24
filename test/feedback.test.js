import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { deliver, macCodexExecutable } from '../desktop/codex.js';
import { openStore } from '../server/store.js';
import { dispatch, saveRecording } from '../server/domain.js';

const target = { id: 'selected', cwd: 'E:/local' };

test('Mac 从应用包定位 Codex，兼容 ChatGPT 内置 CLI，不搜索当前仓库', () => {
  for (const binary of [
    join('/Applications', 'Codex.app/Contents/Resources/codex'),
    join('/Applications', 'Development/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex'),
    '/opt/homebrew/bin/codex',
  ]) assert.equal(macCodexExecutable(file => file === binary), binary);
  assert.throws(() => macCodexExecutable(file => file === 'codex' || file === join(process.cwd(), 'codex')), /未找到 Codex/);
});

test('两端都提供录屏反馈，仅 Windows 显示自绘窗口按钮', async () => {
  const preload = readFileSync('desktop/preload.cjs', 'utf8');
  for (const platform of ['darwin', 'win32']) {
    let api, style;
    const calls = [];
    const contextBridge = { exposeInMainWorld(name, exposed) { assert.equal(name, 'vibeToolDesktop'); api = exposed; } };
    const ipcRenderer = { invoke: (...args) => calls.push(args) };
    runInNewContext(preload, {
      process: { platform }, require: () => ({ contextBridge, ipcRenderer }),
      window: { addEventListener: (_, callback) => callback() },
      document: { documentElement: { classList: { add: name => { style = name; } } } },
    });
    const mac = platform === 'darwin';
    assert.equal(style, mac ? 'macos-window' : 'windows-window');
    assert.equal(Boolean(api.windowAction), !mac);
    assert.equal(api.feedback.mac, mac);
    assert.equal(api.feedback.recordKey, mac ? '⌥⌘9' : 'Ctrl + Alt + F9');
    assert.equal(api.feedback.voiceKey, mac ? '⌥⌘0' : 'Ctrl + Alt + F10');
    await api.feedback.arm('window:1');
    await api.feedback.draft('project', 'clip');
    assert.deepEqual(calls, [['feedback:arm', 'window:1'], ['feedback:draft', 'project', 'clip']]);
  }
});

function fakeCodex(calls, status = 'completed', id = target.id) {
  return async () => ({
    track(threadId) { assert.equal(threadId, target.id); },
    stop() { calls.push('stop'); },
    async rpc(method, params) {
      calls.push(method);
      assert.equal(params.threadId, target.id);
      if (method === 'thread/read') return { thread: target };
      if (method === 'thread/turns/list') return { data: [{ status }] };
      if (method === 'thread/resume') return { thread: { ...target, id } };
      if (method === 'turn/start') {
        assert.deepEqual(params.input, [{ type: 'text', text: '校对后的草稿', text_elements: [] }]);
        return { turn: { id: 'receipt', status: 'completed' } };
      }
      throw new Error('unexpected request');
    },
  });
}

test('模拟投递只向指定对话提交一次校对稿，要求发送回执', async () => {
  const calls = [];
  assert.equal(await deliver(target, '校对后的草稿', fakeCodex(calls)), 'receipt');
  assert.deepEqual(calls, ['thread/read', 'thread/turns/list', 'thread/resume', 'turn/start', 'stop']);
});

test('模拟目标忙碌或编号变化不发送，草稿不交给其他对话', async () => {
  const calls = [];
  await assert.rejects(deliver(target, '保留', fakeCodex(calls, 'inProgress')), /正在执行/);
  await assert.rejects(deliver(target, '保留', fakeCodex(calls, 'completed', 'other')), /校验失败/);
  assert.ok(!calls.includes('turn/start'));
});

test('录屏重复提交只保存一次，帧批注可读取且不允许替换原片', () => {
  const store = openStore(':memory:');
  try {
    const project = store.read().projects[0].id;
    const bytes = Buffer.concat([Buffer.from('1a45dfa3', 'hex'), Buffer.from('webm'), Buffer.alloc(32)]);
    assert.throws(() => saveRecording(store, project, 'wrong', Buffer.alloc(50)), /无效/);
    const { id } = saveRecording(store, project, 'clip', bytes);
    assert.equal(saveRecording(store, project, 'clip', bytes).id, id);
    const image = { name: 'test.png', mime: 'image/png', base64: readFileSync('desktop/icon.png').toString('base64') };
    const data = { base: image, composite: image, note: '减速', width: 100, height: 100,
      strokes: [{ tool: 'rect', points: [[3, 3], [50, 50]], color: '#ff3300', size: 4 }] };
    const save = { action: 'save-review', project, id, version: 1, data };
    assert.throws(() => dispatch(store, save, 'user'), /录屏帧/);
    dispatch(store, { ...save, data: { ...data, frameIndex: 6, timeMs: 200 } }, 'user');
    const { entry } = dispatch(store, { action: 'get', kind: 'resource', id, project }, 'ai');
    assert.equal(entry.reviews[0].timeMs, 200);
    assert.equal(entry.reviews[0].frameIndex, 6);
    assert.equal(entry.reviews[0].note, '减速');
    assert.throws(() => dispatch(store, { action: 'change', project, kind: 'resource', op: 'update',
      id, version: 2, data: { attachment: null } }, 'ai'), /不能替换/);
    assert.deepEqual(Buffer.from(store.getMedia(project, id).bytes), bytes);
  } finally { store.close(); }
});
