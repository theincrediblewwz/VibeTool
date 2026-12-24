import { randomUUID } from 'node:crypto';
import { requireValue, string } from './validation.js';

const fields = 'id, project AS projectId, title, source, batchId, actor, createdAt, archived, version';
const sources = new Set(['voice', 'text', 'unknown']);
const pageSize = 30;

// Keep verbatim messages out of the workspace JSON, periodic snapshots and task prompts.
export function quoteTables(db, schema) {
  const table = schema + '.user_quotes';
  const exists = () => !!db.prepare(`SELECT 1 FROM ${schema}.sqlite_master WHERE type='table' AND name='user_quotes'`).get();

  function insert(row) {
    db.exec(`CREATE TABLE IF NOT EXISTS ${table} (
      project TEXT NOT NULL, id TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, note TEXT NOT NULL,
      source TEXT NOT NULL, batchId TEXT, actor TEXT NOT NULL, createdAt TEXT NOT NULL,
      archived INTEGER NOT NULL, version INTEGER NOT NULL, request TEXT,
      PRIMARY KEY(project,id), UNIQUE(project,actor,request))`);
    db.prepare(`INSERT INTO ${table} (project,id,title,body,note,source,batchId,actor,createdAt,archived,version,request)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run(row.project, row.id, row.title, row.body, row.note, row.source,
        row.batchId, row.actor, row.createdAt, row.archived, row.version, row.request);
  }

  function list(project, options, human = false) {
    const { page = 1, archived = false } = options;
    requireValue(Number.isSafeInteger(page) && page > 0 && page < 10_000_000, '页码无效。');
    requireValue(typeof archived === 'boolean' && (!archived || human), '仅用户可查看已归档原话。', 403);
    const query = string(options.query, '搜索词', { max: 250 });
    const source = string(options.source, '原话来源', { max: 20 });
    const batch = string(options.batchId, '批次', { max: 150 });
    const focus = human && string(options.focus, '原话编号', { max: 80 });
    requireValue(!source || sources.has(source), '原话来源无效。');
    const params = [project, Number(archived)];
    let where = 'project=? AND archived=?';
    if (source) { where += ' AND source=?'; params.push(source); }
    if (batch) { where += ' AND batchId=?'; params.push(batch); }
    for (const word of query.split(/\s+/).filter(Boolean)) {
      where += ` AND instr(lower(id||' '||title||' '||body||' '||note||' '||coalesce(batchId,'')),lower(?))>0`;
      params.push(word);
    }
    const result = { items: [], page: 1, size: pageSize, total: 0 };
    if (!exists()) return result;
    const count = db.prepare(`SELECT count(*) n FROM ${table} WHERE ${where}`).get(...params).n;
    result.total = count;
    if (!count) return result;
    let index = Math.min(Math.ceil(count / pageSize), page);
    if (focus) {
      const row = db.prepare(`SELECT rowid FROM ${table} WHERE ${where} AND id=?`).get(...params, focus);
      if (row) {
        const above = db.prepare(`SELECT count(*) n FROM ${table} WHERE ${where} AND rowid>?`).get(...params, row.rowid).n;
        index = 1 + Math.floor(above / pageSize);
      }
    }
    result.page = index;
    result.items = db.prepare(`SELECT ${fields}, substr(body,1,110) AS description FROM ${table}
      WHERE ${where} ORDER BY rowid DESC LIMIT ? OFFSET ?`).all(...params, pageSize, (index - 1) * pageSize);
    if (human) {
      const id = result.items.find(item => item.id === focus)?.id ?? result.items[0]?.id;
      if (id) result.selected = db.prepare(`SELECT ${fields},body,note FROM ${table}
        WHERE project=? AND id=? AND archived=?`).get(project, id, Number(archived));
    }
    return result;
  }

  return {
    insert, list,
    revision(project) {
      return exists() ? db.prepare(`SELECT coalesce(sum(version),0) n FROM ${table} WHERE project=?`).get(project).n : 0;
    },
    byIds(project, ids) {
      if (!ids.length || !exists()) return [];
      return db.prepare(`SELECT ${fields},body,note FROM ${table} WHERE project=? AND archived=0
        AND id IN (${ids.map(() => '?').join(',')})`).all(project, ...ids);
    },
    append(project, input, actor, batchId) {
      const { body } = input;
      requireValue(typeof body === 'string' && body.trim(), '请填写用户原话。');
      requireValue(body.length <= 100_000 && body.isWellFormed() && !body.includes('\0'),
        '原文最多 100000 个字符，请检查无效字符或分段保存。');
      const source = input.source ?? 'unknown';
      requireValue(sources.has(source), '来源须为 voice、text 或 unknown。');
      const title = string(input.title, '标题', { max: 180 }) ||
        Array.from(body.trim().split(/\r?\n/, 1)[0]).slice(0, 42).join('');
      const note = string(input.note, '备注', { max: 4000 });
      const request = string(input.requestId, '请求编号', { max: 150 }) || null;
      const content = { title, body, note, source, batchId };
      if (request && exists()) {
        const old = db.prepare(`SELECT * FROM ${table} WHERE project=? AND actor=? AND request=?`).get(project, actor, request);
        if (old) {
          requireValue(Object.keys(content).every(key => old[key] === content[key]), '此请求编号已用于另一条原话。', 409);
          return { status: old.archived ? 'archived' : 'saved', id: old.id, version: old.version };
        }
      }
      const id = 'Q-' + randomUUID();
      insert({ project, id, ...content, actor, createdAt: new Date().toISOString(), archived: 0, version: 1, request });
      return { status: 'saved', id, version: 1 };
    },
    archive(project, { id, version, archived }) {
      requireValue(typeof archived === 'boolean' && typeof id === 'string' && Number.isSafeInteger(version), '请提供原话编号、版本与归档状态。');
      const changed = exists() && db.prepare(`UPDATE ${table} SET archived=?, version=version+1
        WHERE project=? AND id=? AND version=? AND archived<>?`).run(Number(archived), project, id, version, Number(archived));
      requireValue(changed?.changes, '原话不存在或状态已改变，请刷新后重试。', 409);
      return { id, version: version + 1, status: archived ? 'archived' : 'restored' };
    },
    copyTo(project, target) {
      if (!exists()) return;
      for (const row of db.prepare(`SELECT * FROM ${table} WHERE project=? ORDER BY rowid`).iterate(project)) target.insert(row);
    },
  };
}
