const { ipcRenderer } = require('electron');
let target;
window.addEventListener('DOMContentLoaded', () => {
  const box = document.querySelector('textarea');
  const button = document.querySelector('button');
  const status = document.querySelector('span');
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
