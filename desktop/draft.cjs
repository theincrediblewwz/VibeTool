const { ipcRenderer } = require('electron');
let target;
window.addEventListener('DOMContentLoaded', () => {
  const box = document.querySelector('textarea');
  const button = document.querySelector('button');
  const status = document.querySelector('span');
  if (process.platform === 'darwin') {
    box.placeholder = '使用 macOS 听写或直接输入，发送前请核对文字。关闭小窗可暂存草稿。';
    status.textContent = '按 Esc 隐藏 · ⌥⌘0 召回';
  }
  const changed = () => ipcRenderer.send('draft-changed', !!box.value);
  box.addEventListener('input', changed);
  ipcRenderer.on('draft-focus', (_, next, reference) => {
    if (reference && !box.readOnly && !box.value.includes(reference)) {
      box.value += (box.value ? '\n' : '') + reference + '\n';
      changed();
    }
    if (target && target !== next.id && box.value) status.textContent = '接收对话已变更，请核对草稿。';
    target = next.id;
    document.querySelector('strong').textContent = next.title;
    document.querySelector('small').textContent = next.cwd + ' · ' + next.id;
    box.focus();
  });
  window.addEventListener('keydown', e => { if (!e.isComposing && e.key === 'Escape') ipcRenderer.send('draft-hide'); });
  button.onclick = async () => {
    if (!box.value.trim()) return;
    button.disabled = box.readOnly = true;
    status.textContent = '正在核对目标…';
    try {
      if (await ipcRenderer.invoke('draft-submit', target, box.value)) {
        box.value = '';
        changed();
        status.textContent = 'Codex 已接收';
      } else status.textContent = '已取消，草稿保留';
    } catch (error) { status.textContent = '未确认送达，先检查对话。' + error.message; }
    finally { button.disabled = box.readOnly = false; box.focus(); }
  };
});
