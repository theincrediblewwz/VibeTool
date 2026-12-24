const titles = {
  home: '工作台', batches: '任务路线', architecture: '架构与决策', resources: '资源库', art: '美术资源', capture: '录屏与反馈',
  records: '工作记录', rules: '开发规则', connect: 'AI 接入', prompt: 'Prompt',
};
export { titles };

export function cliConnection() {
  return window.vibeToolDesktop ? '--desktop' : `--url ${location.origin}`;
}

export const kinds = {
  batch: '批次', architecture: '架构与决策', interface: '公共接口', resource: '资源',
  rule: '规则', log: '工作记录', feedback: '反馈', proposal: '提案', quote: '用户原话',
};
export const stages = [['reproduce', '复现'], ['implement', '修复'], ['verify', '验收']];
export const outcomes = { passed: '已验证', pending: '待验证', failed: '未通过' };

export function batchStatus(batch) {
  if (batch.pending?.length) return ['待确认', 'amber'];
  if (batch.missing?.length) return ['等前置批次', 'neutral'];
  return {
    queued: ['可开工', 'green'], running: ['进行中', 'amber'], paused: ['可接续', 'neutral'],
    blocked: ['待继续', 'red'], done: ['完成', 'green'],
  }[batch.status] ?? ['待安排', 'neutral'];
}

export function date(value, time = false) {
  if (!value) return '';
  const options = time ? { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Shanghai' } : { timeZone: 'Asia/Shanghai' };
  return new Intl.DateTimeFormat(time ? 'zh-CN' : 'sv-SE', options).format(new Date(value));
}

export function parseLocation() {
  const [path, query] = location.hash.replace(/^#\/?/, '').split('?');
  const [page, id] = path.split('/');
  return { page: Object.hasOwn(titles, page) ? page : 'home', id: id ? decodeURIComponent(id) : null,
    project: new URLSearchParams(query).get('project') };
}

export function locationFor(page, id, project) {
  const query = project ? '?project=' + encodeURIComponent(project) : '';
  return '#/' + page + (id ? '/' + encodeURIComponent(id) : '') + query;
}

export async function getWorkspace(project, signal) {
  const params = new URLSearchParams({ view: 'compact' });
  if (project) params.set('project', project);
  return jsonFetch(`/api/workspace?${params}`, { signal });
}

export function getHistory(options, signal) {
  const params = new URLSearchParams(Object.entries(options).filter(([, value]) => value));
  return jsonFetch(`/api/history?${params}`, { signal });
}

export function groupBatches(batches) {
  const goals = new Map();
  for (const batch of batches) {
    const goal = batch.goal || '待归入目标';
    const phase = batch.phase || '工作批次';
    if (!goals.has(goal)) goals.set(goal, new Map());
    const phases = goals.get(goal);
    if (!phases.has(phase)) phases.set(phase, []);
    phases.get(phase).push(batch);
  }
  return [...goals];
}

export function send(data, signal) {
  return jsonFetch('/api/ui', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data), signal,
  });
}

async function jsonFetch(url, options) {
  const res = await fetch(url, options);
  const result = await res.json();
  if (!res.ok) {
    const error = new Error(result.error ?? '当前操作失败。');
    error.status = res.status;
    throw error;
  }
  return result;
}

export async function writeClipboard(value) {
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(value);
  const temporary = document.createElement('textarea');
  temporary.value = value;
  temporary.style.position = 'fixed';
  temporary.style.opacity = '0';
  document.body.append(temporary);
  temporary.select();
  try { if (!document.execCommand('copy')) throw new Error('无法复制。'); }
  finally { temporary.remove(); }
}

export const lines = (value) => value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
export const idList = (value) => value.split(/[\s,，]+/).map((item) => item.trim()).filter(Boolean);
