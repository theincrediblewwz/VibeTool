import { createHash } from 'node:crypto';
import { attachment, string, object, requireValue } from './validation.js';
import { tagCatalog } from './art.js';
import { artwork, mainTypes, dimensions } from './artwork.js';

const views = { batches: '任务路线', architecture: '架构与决策', resources: '资源库', art: '美术资源' };
const isView = id => Object.hasOwn(views, id);
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const token = id => {
  requireValue(typeof id === 'string' && /^[\w-]{1,180}$/.test(id), '请使用字母、数字、短横线或下划线组成编号。');
  return id;
};
const text = (value = '', max = 30000) => {
  requireValue(typeof value === 'string' && value.length <= max, '文本过长或格式错误。');
  return value;
};
function array(value, max) {
  requireValue(Array.isArray(value) && value.length <= max, '请提供最多 ' + max + ' 项的数组。');
  return value;
}

function sources(state, project, view) {
  const available = item => item.projectId === project && !item.archivedAt;
  if (view === 'batches') return state.batches.filter(available)
    .map(record => [record, [record.goal || '待归入目标', record.phase || '工作批次']]);
  const records = state.records.filter(available);
  if (view === 'architecture') return records.filter(r => ['architecture', 'interface'].includes(r.kind))
    .map(r => [r, [r.kind === 'architecture' ? '架构与决策' : '公共接口', r.category].filter(Boolean)]);
  const resources = records.filter(r => r.kind === 'resource');
  if (view === 'resources') return resources.map(r => [r, [r.category || r.tags?.[0] || '未分类']]);
  const groups = Object.fromEntries(tagCatalog(records).map(g => [g.name, g.tags]));
  const types = [...mainTypes, ...Object.keys(groups).filter(name => !dimensions.includes(name) && !mainTypes.includes(name))];
  return resources.flatMap(r => {
    const art = artwork(r, groups, types);
    return art ? [[r, [art.types[0], art.stage]]] : [];
  });
}

// Stored positions and annotations are an overlay. Project content stays authoritative.
// New records get an initial branch immediately, including writes from legacy agents.
export function projectView(state, project, id, saved, validate = false) {
  const pairs = sources(state, project, id);
  const live = new Map(pairs.map(([r]) => [r.id, r]));
  const seen = new Set();
  const nodes = [];
  const index = new Map();
  function add(n) {
    if (n.ref) {
      const r = live.get(n.ref);
      if (!r && !validate) return;
      requireValue(r && !seen.has(n.ref), '引用已失效、重复或不在本视图，请刷新后重试。', 409);
      seen.add(n.ref);
      n = { ...n, title: r.title, sourceVersion: r.version, kind: r.kind || 'batch' };
    }
    requireValue(!index.has(n.id), '节点编号重复。');
    index.set(n.id, n);
    nodes.push(n);
  }
  for (const n of saved?.nodes ?? []) add({ ...n });
  for (const n of nodes) if (n.parent && !index.has(n.parent)) n.parent = '';
  for (const [r, path] of pairs) {
    if (seen.has(r.id)) continue;
    let parent = '';
    for (const title of path) {
      const key = 'g-' + digest([parent, title]).slice(0, 18);
      if (!index.has(key)) add({ id: key, parent, title, note: '' });
      parent = key;
    }
    add({ id: 'ref-' + r.id, ref: r.id, parent, note: '' });
  }
  return { id, type: 'view', title: views[id], columns: saved?.columns ?? ['补充说明'], nodes };
}

function cell(value, images) {
  if (typeof value === 'string') return { text: text(value) };
  object(value);
  const result = { text: text(value.text) };
  if (value.image) {
    const match = /^data:(image\/(?:png|jpeg|webp|gif));base64,/.exec(value.image);
    requireValue(match, '图片须为 PNG、JPEG、WebP 或 GIF。');
    const file = attachment({ name: 'cell', mime: match[1], base64: value.image.slice(match[0].length) });
    result.imageId = images.insert(file);
  } else if (value.imageId) {
    requireValue(typeof value.imageId === 'string' && /^[a-f0-9]{64}$/.test(value.imageId) && images.has(value.imageId), '单元格图片不存在。');
    result.imageId = value.imageId;
  }
  for (const key of ['color', 'fill']) if (value[key]) {
    requireValue(/^#[a-f0-9]{6}$/i.test(value[key]), '需要六位十六进制颜色。');
    result[key] = value[key];
  }
  if (value.size != null) {
    requireValue(Number.isInteger(value.size) && value.size >= 8 && value.size <= 72, '字号为 8 到 72。');
    result.size = value.size;
  }
  if (value.font) result.font = string(value.font, '字体', { max: 60 });
  if (value.bold) result.bold = true;
  if (value.italic) result.italic = true;
  if (['left', 'right', 'center'].includes(value.align)) result.align = value.align;
  return result;
}

function validateTree(nodes) {
  const parents = new Map(nodes.map(n => [n.id, n.parent]));
  requireValue(nodes.length === parents.size, '节点编号重复。');
  for (const node of nodes) {
    let depth = 0;
    for (let parent = node.parent; parent; parent = parents.get(parent)) {
      requireValue(parents.has(parent), '上级节点不存在。');
      requireValue(parent !== node.id && ++depth < 100, '层级不能成环，最多 100 层。');
    }
  }
}

function normalize(state, project, input, actor, images) {
  const { type } = object(input);
  const id = token(input.id);
  requireValue(['prompt', 'map', 'sheet', 'view', 'quick'].includes(type), '不支持的文档类型。');
  requireValue(isView(id) === (type === 'view') && (id === 'quick') === (type === 'quick'), '保留编号和文档类型不匹配。');
  const doc = { id, type, title: string(input.title, '名称', { max: 180, required: true }) };
  if (type === 'quick') {
    requireValue(actor === 'user', '只有用户可调整快捷要求。', 403);
    doc.items = array(input.items, 80).map(item => ({
      id: token(object(item).id), text: string(item.text, '快捷要求', { required: true, max: 1000 }), enabled: item.enabled === true,
    }));
    requireValue(new Set(doc.items.map(i => i.id)).size === doc.items.length, '快捷要求编号重复。');
    return doc;
  }
  if (type === 'prompt' || type === 'map') doc.text = text(input.text, 150000);
  if (type === 'prompt') return doc;
  if (type === 'map') doc.pending = !!input.pending;
  if (type === 'sheet') {
    requireValue(isView(input.scope), '请选择表格所属页面。');
    doc.scope = input.scope;
  }
  doc.columns = array(input.columns ?? [], 60).map(v => text(v, 100));
  requireValue(type !== 'sheet' || doc.columns.length, '表格至少需要一列。');
  doc.nodes = array(input.nodes, 10000).map(raw => {
    const node = { id: token(object(raw).id), parent: raw.parent ? token(raw.parent) : '',
      title: text(raw.title, 600), note: text(raw.note) };
    if (raw.ref) {
      requireValue(type === 'view', '仅项目视图可以引用原条目。');
      node.ref = token(raw.ref);
    }
    if (raw.alias && node.ref) node.alias = text(raw.alias, 600);
    for (const k of ['x','y']) if (raw[k] != null) {
      requireValue(Number.isFinite(raw[k]) && Math.abs(raw[k]) < 5000000, '无效的节点坐标。');
      node[k] = raw[k];
    }
    if (raw.cells?.length) node.cells = array(raw.cells, doc.columns.length).map(value => cell(value, images));
    return node;
  });
  validateTree(doc.nodes);
  if (doc.pending) requireValue(doc.nodes.length && doc.nodes.every(n => n.title.trim()), '请先填写白板节点。');
  const result = type === 'view' ? projectView(state, project, id, doc, true) : doc;
  validateTree(result.nodes);
  return result;
}

const label = n => n.alias || n.title || n.id;
const summarizeCell = c => c && ({ ...c, ...(c.image && { image: '图片 ' + digest(c.image).slice(0, 10) }) });
export function differences(before, after) {
  if (!before) return [{ field: '新建', after: after.title, count: after.nodes?.length }];
  const changes = [];
  const track = (field, a, b, info = {}) => {
    if (JSON.stringify(a) !== JSON.stringify(b)) changes.push({ ...info, field, before: a ?? null, after: b ?? null });
  };
  for (const [key, name] of Object.entries({title:'名称',text:'Prompt',pending:'请求生成',columns:'表头',items:'快捷要求'}))
    track(name, before[key], after[key]);
  const previous = new Map(before.nodes?.map(n => [n.id, n]));
  for (const n of after.nodes ?? []) {
    const old = previous.get(n.id);
    const info = { node: n.id, title: label(n), ref: n.ref };
    if (!old) track('新增节点', null, { ...n, cells: n.cells?.map(summarizeCell) }, info);
    else {
      for (const [key,name] of Object.entries({title:'标题',alias:'视图名称',ref:'关联',parent:'上级',note:'说明',x:'横坐标',y:'纵坐标'}))
        track(name, old[key], n[key], info);
      for (let i = 0; i < Math.max(old.cells?.length ?? 0, n.cells?.length ?? 0); i++)
        track(after.columns[i] || '列 ' + (i+1), summarizeCell(old.cells?.[i]), summarizeCell(n.cells?.[i]), { ...info, column: i });
      previous.delete(n.id);
    }
  }
  for (const n of previous.values()) changes.push({ node:n.id, field:'移除节点', before:label(n) });
  if (!changes.length) track('排列顺序', before.nodes?.map(n => n.id), after.nodes?.map(n => n.id));
  return changes;
}

export function studioIndex(store, project) {
  const db = store.studio;
  const docs = db?.list(project) ?? [];
  const quick = docs.some(d => d.type === 'quick') ? db.get(project, 'quick') : null;
  return { docs, quick: quick?.document.items ?? [], changes: db?.changes(project, '', 1, 'user', 5) ?? [] };
}

function nodePath(doc, ref) {
  const n = doc.nodes.find(n => n.ref === ref);
  if (!n) return null;
  const byId = new Map(doc.nodes.map(n => [n.id,n]));
  const path = [];
  for (let p = byId.get(n.parent); p; p = byId.get(p.parent)) path.unshift(label(p));
  return { id:n.id, ref, path, alias:n.alias, note:n.note };
}

export function withStudio(result, store) {
  const { docs, quick, changes } = studioIndex(store, result.project.id);
  const requests = docs.filter(d => d.pending).map(({id, title, version}) => ({id, title, version}));
  const route = result.batch && store.studio?.get(result.project.id, 'batches');
  const position = route ? nodePath(route.document, result.batch.id) : null;
  return { ...result,
    ruleGuidance: result.ruleGuidance + ' 用 vibetool studio 查白板、Prompt 与图文表格，vibetool changes 看人和 AI 的修改，vibetool diff 编号 [版本] 仅读差异，vibetool studio 编号 [版本] 读取完整结构。同步维护原记录和相应节点位置，按需更新表格，使用 ref 关联原编号。旧版项目可读 batches、architecture、resources、art 四张全量结构图，按原文整理层级后写回。用 vibetool help 查看 studio-save。待生成的 Prompt 请按图回填 text 并把 pending 设为 false。视图批注和快捷要求不能替代项目审批。',
    studio: { views: Object.keys(views), position, counts: docs.length, requests, changes },
    quickRequirements: quick.filter(i => i.enabled).map(i => i.text) };
}

export function readStudio(store, state, project, request) {
  const db = store.studio;
  const id = request.id ? token(request.id) : '';
  if (request.action === 'studio-history') {
    const page = request.page ?? 1;
    requireValue(Number.isSafeInteger(page) && page > 0 && page < 10000000, '页码无效。');
    const items = db?.changes(project, id, page, request.actor === 'user' ? 'user' : '', 31) ?? [];
    return { items: items.slice(0, 30), more: items.length > 30 };
  }
  if (!id && request.action === 'studio') return { views, ...studioIndex(store, project) };
  requireValue(id, '请指定文档编号。');
  const { version } = request;
  if (version != null) requireValue(Number.isSafeInteger(version) && version >= 1, '请输入正整数版本。');
  const record = db?.get(project, id, version);
  if (request.action === 'studio-path' && isView(id) && !record)
    return { position:nodePath(projectView(state,project,id), token(request.ref)) };
  if (!record && version == null && isView(id) && request.action === 'studio')
    return { id, version: 0, document: projectView(state, project, id), changes: [] };
  requireValue(record, '找不到这份文档或版本。', 404);
  if (request.action === 'studio-path') {
    requireValue(isView(id), '请指定项目视图。');
    return { position:nodePath(projectView(state,project,id,record.document), token(request.ref)) };
  }
  const previous = record.version > 1 ? db.get(project, id, record.version - 1).document : null;
  const changes = record.firstChanges ?? differences(previous, record.document);
  delete record.firstChanges;
  if (request.action === 'studio-diff') {
    const {document, ...meta} = record;
    return { ...meta, changes };
  }
  if (version == null && isView(id)) record.document = projectView(state, project, id, record.document);
  return { ...record, changes };
}

// Uses the same SQLite lock as writes to the project, without touching workspace or media.
export function saveStudio(store, state, project, request, actor) {
  const db = store.studio;
  const requestId = string(request.requestId, '请求编号', { max: 150 });
  const signature = digest([request.version, request.document]);
  const receipt = db.receipt(project, actor, requestId);
  if (receipt) {
    requireValue(receipt.signature === signature, '这个请求编号已用于另一次写入。', 409);
    return { status:'saved', id: receipt.id, version:receipt.version };
  }
  const known = new Set();
  const doc = normalize(state, project, request.document, actor, {
    insert(file) {
      const hash = createHash('sha256').update(file.bytes).digest('hex');
      if (!known.has(hash)) db.putImage(project,hash,file.mime,file.bytes);
      known.add(hash);
      return hash;
    },
    has(hash) {
      if (!known.has(hash) && !db.image(project,hash,true)) return false;
      known.add(hash);
      return true;
    },
  });
  const last = db.get(project, doc.id);
  requireValue(!last || last.type === doc.type, '文档类型不能修改。');
  requireValue(request.version === (last?.version ?? 0), '已有新版本。请先核对改动再保存，当前草稿仍保留。', 409);
  const prev = last?.document ?? (isView(doc.id) ? projectView(state, project, doc.id) : null);
  const delta = differences(prev, doc);
  const summary = delta.length ? [...new Set(delta.map(item => item.field))].slice(0,3).join('、') +
    (delta.length > 1 ? ' 等 ' + delta.length + ' 处' : '') : '保存视图';
  const version = request.version + 1;
  // The live projection can change later. Freeze the first comparison at save time.
  const stored = version === 1 && isView(doc.id) ? {...doc,firstChanges:delta} : doc;
  db.append(project, stored, version, actor, summary, requestId, signature);
  return { status:'saved', id:doc.id, version };
}
