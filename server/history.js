import { string } from './validation.js';

const indexes = new WeakMap();
const searchableText = new WeakMap();
const filteredLists = new WeakMap();
const historyPageSize = 30;
const unassigned = 'unassigned';

export function historyFor(state, projectId) {
  const source = state.logs;
  let entry = indexes.get(source);
  if (entry?.length !== source.length) {
    entry = { length: source.length, projects: new Map() };
    indexes.set(source, entry);
  }
  let history = entry.projects.get(projectId);
  if (history) return history;
  const logs = source.filter((item) => item.projectId === projectId).reverse()
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const byId = new Map();
  const byBatch = new Map();
  for (const log of logs) {
    byId.set(log.id, log);
    if (!byBatch.has(log.batchId)) byBatch.set(log.batchId, []);
    byBatch.get(log.batchId).push(log);
  }
  history = { logs, byId, byBatch };
  entry.projects.set(projectId, history);
  return history;
}

export function historySummary(state, projectId) {
  const { logs, byBatch } = historyFor(state, projectId);
  const groups = state.batches.filter((batch) => batch.projectId === projectId && byBatch.has(batch.id))
    .map(({ id, title, goal, phase, order, archivedAt }) =>
      ({ id, title, goal, phase, order, archived: Boolean(archivedAt), count: byBatch.get(id).length }))
    .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id, 'en', { numeric: true }));
  const remaining = logs.length - groups.reduce((count, group) => count + group.count, 0);
  if (remaining) groups.push({ id: unassigned, title: '未关联批次', count: remaining });
  return { revision: `${logs.length}:${logs[0]?.id ?? ''}`, total: logs.length, groups };
}

export const foldPath = (value) => value.replaceAll('\\', '/').toLowerCase();

export function logSearchText(log) {
  let text = searchableText.get(log);
  if (text === undefined) {
    text = foldPath([log.title, log.summary, log.verification, log.remaining,
      log.id, log.batchId, log.commit, ...(log.files ?? [])].join(' '));
    searchableText.set(log, text);
  }
  return text;
}

function filterLogs(logs, query) {
  if (!query) return logs;
  let filters = filteredLists.get(logs);
  if (!filters) {
    filters = new Map();
    filteredLists.set(logs, filters);
  }
  const matches = filters.get(query) ?? logs.filter((log) => logSearchText(log).includes(query));
  filters.delete(query);
  filters.set(query, matches);
  if (filters.size > 4) filters.delete(filters.keys().next().value);
  return matches;
}

export function historyPage(state, projectId, options) {
  const history = historyFor(state, projectId);
  const focus = string(options.focus, '记录编号', { max: 150 });
  const focused = focus ? history.byId.get(focus) : null;
  if (options.detailOnly) return { selected: focused ?? null };

  const query = foldPath(string(options.query, '搜索词', { max: 600 }));
  const batch = string(options.batch, '批次', { max: 150 });
  const size = historyPageSize;
  const requestedPage = Number(options.page);
  const wantedPage = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  let source = batch ? history.byBatch.get(batch) ?? [] : history.logs;
  if (batch === unassigned) {
    const known = new Set(state.batches.filter((item) => item.projectId === projectId).map(({ id }) => id));
    source = history.logs.filter((log) => !known.has(log.batchId));
  }
  const matches = filterLogs(source, query);
  const position = focused ? matches.indexOf(focused) : -1;
  const page = position < 0 ? Math.min(wantedPage, Math.max(1, Math.ceil(matches.length / size)))
    : Math.floor(position / size) + 1;
  const entries = matches.slice((page - 1) * size, page * size);
  const selected = focus ? (focused && (!batch || source.includes(focused)) ? focused : null) : entries[0] ?? null;
  const logs = options.timeline ? entries : entries.map(({ id, batchId, title, createdAt }) => ({ id, batchId, title, createdAt }));
  return { logs, selected, page, pageSize: size, total: matches.length };
}
