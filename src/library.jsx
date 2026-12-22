import { Review } from './review.jsx';
import { useState } from 'react';
import { BookOpen, ExternalLink, FileText, Image, Layers3, Link2, Pencil, Search } from 'lucide-react';
import { kinds } from './data.js';
import { Button, Empty, LabeledText, Row, Status, TextAction, TitleBar, Tokens } from './ui.jsx';

function source(record) {
  if (record.file) return `/api/media/${record.projectId}/${record.id}`;
  return record.url;
}

function imageSource(record, href) {
  return record.file?.mime.startsWith('image/') || /\.(?:jpe?g|png|gif|webp|avif)(?:[?#]|$)/i.test(href);
}

function ResourcePreview({ record, data, reload }) {
  const [session, setSession] = useState(null);
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState('');
  const prototype = ['text/html', 'application/vnd.vibetool.prototype+json'].includes(record.file?.mime);
  const versions = record.reviews ?? [];
  async function launch() {
    setWaiting(true);
    setError('');
    try {
      const source = await window.vibeToolDesktop.preview(record.projectId, record.id);
      if (source) setSession({ record, source });
    } catch (err) { setError(err.message); }
    finally { setWaiting(false); }
  }
  const href = source(record);
  const [broken, setBroken] = useState(false);

  const showImage = imageSource(record, href) && !broken;
  return <>
    {!!record.tags?.length && <Tokens values={record.tags} />}
    {href && <div className="resource-preview">
    {showImage ? <a href={href} target="_blank" rel="noreferrer" aria-label="打开资源原图">
      <img src={href} alt={record.title} onError={() => setBroken(true)} /></a> : <div className="file-preview">
      <div className="file-preview-icon">{record.file ? <FileText size={31} /> : <Link2 size={31} />}</div>
      <div><strong>{record.file?.name ?? (() => { try { return new URL(href).hostname; } catch { return href; } })()}</strong>
        {broken && <small>图片未能加载</small>}</div>
    </div>}
    <div className="resource-preview-actions">
      {showImage && record.file && <Button tone="primary" onClick={() => setSession({ record, source: href })}>查看与批注</Button>}
      {prototype ? window.vibeToolDesktop?.preview ? <>
        <small>操作后按 Ctrl+Shift+S 截图批注</small>
        <Button tone="primary" disabled={waiting} onClick={launch}>打开交互稿</Button>
      </> : <small>请在新版桌面端打开交互稿</small> : <a className="text-action" href={href} target="_blank" rel="noreferrer">
      <ExternalLink size={16} />{record.file ? '打开附件' : showImage ? '打开原图' : '打开链接'}</a>}
      {record.file && record.url && <a className="text-action" href={record.url} target="_blank" rel="noreferrer">查看来源</a>}</div>
    </div>}
    {error && <p role="alert">{error}</p>}
    {!!versions.length && <LabeledText label={'改稿历史 · ' + versions.length}>
      {versions.slice().reverse().map((review, i) => <button key={review.id} className="review-card"
        onClick={() => setSession({ record, review })}>
        <img loading="lazy" src={`/api/media/${record.projectId}/${record.id}/${review.id}/composite`} alt="" />
        <span><strong>第 {versions.length - i} 版　{review.batchId}</strong>
          <small>{new Date(review.createdAt).toLocaleString()}</small>{review.note}</span>
        <b>继续编辑</b>
      </button>)}
    </LabeledText>}
    {session && <Review {...session} batches={data.batches} close={() => setSession(null)}
      saved={() => { setSession(null); reload(); }} />}
  </>;
}

function Details({ record, resource, data, reload, openEntry, edit, go }) {
  const dependencies = data.records.filter((item) => record.refs.includes(item.id));
  const dependents = data.records.filter((item) => item.id !== record.id && item.refs.includes(record.id));
  const batches = data.batches.filter((batch) => batch.refs.includes(record.id) || record.reviews?.some(r => r.batchId === batch.id));
  return <article className="panel record-detail library-detail">
    <header className="record-header"><div><div className="detail-meta"><Status>{record.category || kinds[record.kind]}</Status></div>
      <h2>{record.title}</h2>
    </div><Button icon={Pencil} onClick={() => edit({ mode: 'entry', item: record, kind: record.kind })}>{resource ? '编辑' : '提出变更'}</Button></header>
    {resource && <ResourcePreview key={record.id} record={record} data={data} reload={reload} />}
    {record.motivation && <LabeledText label="动机与取舍"><p className="paragraph">{record.motivation}</p></LabeledText>}
    {record.body && <LabeledText label={resource ? '用途与说明' : '职责与说明'}><p className="paragraph">{record.body}</p></LabeledText>}
    {record.design && <LabeledText label={record.kind === 'interface' ? '接口约定' : '详细设计'}><p className="inline-code paragraph">{record.design}</p></LabeledText>}
    {record.paths.length > 0 && <LabeledText label="代码或验证入口"><Tokens values={record.paths} /></LabeledText>}
    {dependencies.length > 0 && <LabeledText label="关联资料"><div className="inline-links">
      {dependencies.map((item) => <TextAction key={item.id} arrow onClick={() => openEntry(item)}>{item.title}</TextAction>)}</div></LabeledText>}
    {(dependents.length > 0 || batches.length > 0) && <LabeledText label="关联任务与影响范围"><div className="inline-links">
      {dependents.map((item) => <TextAction key={item.id} arrow onClick={() => openEntry(item)}>{item.title}</TextAction>)}
      {batches.map((item) => <TextAction key={item.id} arrow onClick={() => go('batches', item.id)}>{item.id} {item.title}</TextAction>)}
    </div></LabeledText>}
  </article>;
}

function matchesCategory(item, filter, resource) {
  return filter === 'all' || (resource ? item.category === filter : item.kind === filter);
}

function matchesQuery(item, query) {
  return [item.title, item.body, item.category, item.motivation, ...item.paths, ...(item.tags ?? []), ...(item.reviews ?? []).map(r => r.note)]
    .join(' ').toLowerCase().includes(query.trim().toLowerCase());
}

export function Library({ data, reload, route, go, edit, openEntry, resource = false }) {
  const [controls, setControls] = useState(() => ({ recordId: route.id, query: '', filter: 'all' }));
  const page = resource ? 'resources' : 'architecture';
  const all = data.records.filter((item) => resource ? item.kind === 'resource' : ['architecture', 'interface'].includes(item.kind));
  const target = all.find((item) => item.id === route.id);
  const tags = [...new Set(all.flatMap(item => item.tags ?? []))].sort();
  let { query, filter, tag = '' } = controls;
  if (!tags.includes(tag)) tag = '';
  if (controls.recordId !== route.id) {
    // A link names an exact record. Keep the filters that still include it.
    if (target && !matchesCategory(target, filter, resource)) filter = 'all';
    if (target && !matchesQuery(target, query)) query = '';
    if (target && !target.tags?.includes(tag)) tag = '';
    setControls({ recordId: route.id, query, filter, tag });
  }
  const options = resource ? [...new Set(all.map((item) => item.category).filter(Boolean))].map((item) => [item, item])
    : [['architecture', '模块与决策'], ['interface', '公共接口']];
  const filtered = all.filter((item) => matchesCategory(item, filter, resource) && matchesQuery(item, query) && (!tag || item.tags?.includes(tag)));
  const selected = filtered.find((item) => item.id === route.id) ?? filtered[0];
  const create = () => edit({ mode: 'entry', kind: resource ? 'resource' : filter === 'interface' ? 'interface' : 'architecture' });
  function updateFilters(nextQuery, nextFilter, nextTag = tag) {
    setControls({ recordId: route.id, query: nextQuery, filter: nextFilter, tag: nextTag });
    if (target && (!matchesCategory(target, nextFilter, resource) || !matchesQuery(target, nextQuery) || (nextTag && !target.tags?.includes(nextTag)))) go(page);
  }

  return <>
    <TitleBar title={resource ? '资源库' : '架构与决策'} action={create} actionLabel={resource ? '添加资源' : '提出变更'} />
    <div className="split-layout library-layout">
      <aside className="panel side-list">
        <div className="library-controls">
          <label className="inline-search"><Search size={17} /><input placeholder={resource ? '搜索资源与用途…' : '搜索模块、接口与路径…'}
            aria-label={resource ? '搜索资源' : '搜索架构'} value={query} onChange={(event) => updateFilters(event.target.value, filter)} /></label>
          {resource && tags.length > 0 && <select className="tag-filter" aria-label="按标签筛选" value={tag}
            onChange={e => updateFilters(query, filter, e.target.value)}>
            <option value="">全部标签</option>
            {tags.map(t => <option key={t}>{t}</option>)}
          </select>}
          <div className="filters" aria-label="分类">
            {[['all', '全部'], ...options].map(([value, label]) => <button type="button" key={value}
              className={filter === value ? 'selected' : ''} aria-pressed={filter === value} onClick={() => updateFilters(query, value)}>{label}</button>)}
          </div>
        </div>
        {filtered.map((item) => <Row key={item.id} className={`side-row library-row ${selected?.id === item.id ? 'selected' : ''}`}
          aria-current={selected?.id === item.id ? 'true' : undefined} onClick={() => go(page, item.id)}>
          <span className="resource-icon">{resource ? (imageSource(item, source(item)) ? item.file ? <img loading="lazy" src={source(item)} alt="" /> : <Image size={18} /> : <Link2 size={18} />)
            : item.kind === 'interface' ? <Link2 size={18} /> : <Layers3 size={18} />}</span>
          <span><strong>{item.title}</strong><small>{item.category || kinds[item.kind]}</small></span>
        </Row>)}
        {!filtered.length && <Empty icon={BookOpen}>{all.length ? '没有匹配的条目。' : resource ? '还没有资源。' : '还没有架构记录。'}</Empty>}
      </aside>
      {selected ? <Details reload={reload} record={selected} resource={resource} data={data} openEntry={openEntry} edit={edit} go={go} /> :
        <div className="panel placeholder-detail"><Empty>{all.length ? '调整搜索或分类后再查看。' : '从上方添加第一条内容。'}</Empty></div>}
    </div>
  </>;
}
