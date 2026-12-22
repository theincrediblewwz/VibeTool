import { Review } from './review.jsx';
import { useRef, useState } from 'react';
import { BookOpen, ExternalLink, FileText, Image, Layers3, Link2, Pencil, Search } from 'lucide-react';
import { kinds } from './data.js';
import { Button, Empty, LabeledText, Row, Status, TextAction, TitleBar, Tokens } from './ui.jsx';

function Pager({ total, size, index, change }) {
  const pages = Math.ceil(total / size);
  if (pages < 2) return null;
  return <nav aria-label="翻页" className="history-pager">
    <Button disabled={!index} onClick={() => change(index - 1)}>上一页</Button>
    <select aria-label="页码" value={index} onChange={e => change(Number(e.target.value))}>
      {Array.from({ length: pages }, (_, i) => <option key={i} value={i}>{i + 1} / {pages}</option>)}
    </select>
    <Button disabled={index + 1 >= pages} onClick={() => change(index + 1)}>下一页</Button>
  </nav>;
}

function source(record) {
  if (record.file) return `/api/media/${record.projectId}/${record.id}`;
  return record.url;
}

function imageSource(record, href) {
  return record.file?.mime.startsWith('image/') || /\.(?:jpe?g|png|gif|webp|avif)(?:[?#]|$)/i.test(href);
}

function ResourcePreview({ record, data, reload, art }) {
  const upload = useRef(null);
  const [limit, setLimit] = useState(6);
  const [compare, setCompare] = useState(null);
  async function newImage(event) {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    setError('');
    if (!['image/png','image/jpeg','image/webp','image/gif'].includes(file.type) || file.size > 8388608) {
      setError('请选择不超过 8 MB 的 PNG、JPEG、WebP 或 GIF。');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setSession({ record, source: reader.result });
    reader.onerror = () => setError('无法读取图片。');
    reader.readAsDataURL(file);
  }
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
    {(art || showImage || prototype || versions.length || record.tags?.includes('美术资源')) ? <div className="version-actions">
      <span>素材创建于 {new Date(record.createdAt).toLocaleDateString()}</span>
      <input hidden ref={upload} type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={newImage} />
      <Button onClick={() => upload.current.click()}>上传新版本图片</Button>
    </div> : null}
    {error && <p role="alert">{error}</p>}
    {!!versions.length && <LabeledText label={'版本记录 · ' + versions.length + ' 次更新'}>
      <div className="compare-controls">
        <Button onClick={() => setCompare(compare ? null : [versions.length - 1, versions.length])}>
          {compare ? '收起对照' : '对照版本'}
        </Button>
        <small>按保存时间排列，继续编辑会生成新版本</small>
      </div>
      {compare && <div className="compare-panes">
        {compare.map((n, side) => <div key={side}>
          <select aria-label={side ? '右侧版本' : '左侧版本'} value={n}
            onChange={e => setCompare(compare.map((v, i) => i === side ? Number(e.target.value) : v))}>
            <option value={0}>{showImage && record.file ? '原稿' : '首次改稿底图'}</option>
            {versions.map((v, i) => <option key={v.id} value={i + 1}>V{i + 1} · {new Date(v.createdAt).toLocaleString()}</option>)}
          </select>
          <img alt={n ? 'V' + n : '底图'} src={!n && showImage && record.file ? href :
            '/api/media/' + record.projectId + '/' + record.id + '/' + versions[Math.max(0, n - 1)].id + (n ? '/composite' : '/base')} />
          {n > 0 && <small>{versions[n - 1].note}</small>}
        </div>)}
      </div>}
      <div className="version-chain">
      {versions.slice(-limit).reverse().map((review, i) => <button key={review.id} className="review-card"
        onClick={() => setSession({ record, review })}>
        <img loading="lazy" src={`/api/media/${record.projectId}/${record.id}/${review.id}/composite`} alt="" />
        <span><strong>V{versions.length - i} {i === 0 && '· 最新'}　{review.batchId}</strong>
          <small>{new Date(review.createdAt).toLocaleString()}</small>{review.note}</span>
        <b>继续编辑</b>
      </button>)}
      </div>
      {versions.length > limit && <TextAction onClick={() => setLimit(limit + 6)}>查看更早版本（剩余 {versions.length - limit}）</TextAction>}
    </LabeledText>}
    {session && <Review {...session} batches={data.batches} close={() => setSession(null)}
      saved={() => { setSession(null); reload(); }} />}
  </>;
}

function Details({ record, resource, data, reload, openEntry, edit, go, art }) {
  const dependencies = data.records.filter((item) => record.refs.includes(item.id));
  const dependents = data.records.filter((item) => item.id !== record.id && item.refs.includes(record.id));
  const batches = data.batches.filter((batch) => batch.refs.includes(record.id) || record.reviews?.some(r => r.batchId === batch.id));
  return <article className="panel record-detail library-detail">
    <header className="record-header"><div><div className="detail-meta"><Status>{record.category || kinds[record.kind]}</Status></div>
      <h2>{record.title}</h2>
    </div><Button icon={Pencil} onClick={() => edit({ mode: 'entry', item: record, kind: record.kind, art })}>{resource ? '编辑' : '提出变更'}</Button></header>
    {record.clipId && <Button onClick={() => go('capture', record.id)}>播放录屏与查看批注</Button>}
    {resource && !record.clipId && <ResourcePreview art={art} key={record.id} record={record} data={data} reload={reload} />}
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
  const size = 10;
  const index = resource ? Math.max(0, Math.floor(filtered.indexOf(target) / size)) : 0;
  const visible = resource ? filtered.slice(index * size, index * size + size) : filtered;
  const selected = visible.find(item => item.id === route.id) ?? visible[0];
  const create = () => edit({ mode: 'entry', kind: resource ? 'resource' : filter === 'interface' ? 'interface' : 'architecture' });
  function updateFilters(nextQuery, nextFilter, nextTag = tag) {
    setControls({ recordId: route.id, query: nextQuery, filter: nextFilter, tag: nextTag });
    if (target && (resource || !matchesCategory(target, nextFilter, resource) || !matchesQuery(target, nextQuery))) go(page);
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
        {resource && <Pager total={filtered.length} size={size} index={index} change={next => {
          go(page, filtered[next * size].id);
          window.scrollTo(0, 0);
        }} />}
        {visible.map((item) => <Row key={item.id} className={`side-row library-row ${selected?.id === item.id ? 'selected' : ''}`}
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

const initialFilters = { query: '', group: '', tag: '', stage: '', versions: '', offset: 0 };
const mainTypes = ['枪械', '角色', '场景', '天空', '水体', '界面'];
const dimensions = ['项目自定义', '稿件', '素材', '风格', '视角', '交付', '平台', '进度'];
const groupLabel = name => ({ 角色: '人物', 场景: '风景' })[name] ?? name;

function artwork(record, groups, artGroups) {
  if (record.clipId) return null;
  const tags = record.tags ?? [];
  const category = record.category ?? '';
  const matches = group => groups[group]?.some(t => tags.includes(t) || category === t || (t.length > 1 && category.includes(t)));
  const types = artGroups.filter(matches);
  const latest = record.reviews?.at(-1);
  const image = imageSource(record, source(record));
  const interactive = ['text/html', 'application/vnd.vibetool.prototype+json'].includes(record.file?.mime);
  if (!image && !interactive && !latest && !types.length && !matches('稿件') &&
      !/视觉|美术|插画|UI|交互|原型|绘画|模型|图像/.test(category)) return null;
  const cover = latest ? '/api/media/' + record.projectId + '/' + record.id + '/' + latest.id + '/composite'
    : image && record.file ? source(record) : null;
  return { record, tags, types: types.length ? types : ['其他'], cover, interactive,
    stage: tags.findLast(t => groups.进度?.includes(t)) ?? '未标记', count: record.reviews?.length ?? 0 };
}

export function Gallery(props) {
  const { data, route, edit, go, write } = props;
  const [filters, setFilters] = useState(initialFilters);
  const { query, group, tag, stage, versions, offset } = filters;
  const update = patch => setFilters({ ...filters, offset: 0, ...patch });
  const groups = Object.fromEntries((data.tagGroups ?? []).map(g => [g.name, g.tags]));
  const stages = groups.进度 ?? [];
  const extra = [...Object.keys(groups).filter(name => !dimensions.includes(name) && !mainTypes.includes(name)), '其他'];
  const artGroups = [...mainTypes, ...extra.slice(0, -1)];
  const items = data.records.filter(r => r.kind === 'resource').map(r => artwork(r, groups, artGroups)).filter(Boolean)
    .sort((a, b) => b.record.updatedAt.localeCompare(a.record.updatedAt));
  const current = items.find(item => item.record.id === route.id);
  if (current) {
    const { record } = current;
    return <>
      <div className="art-back">
        <Button onClick={() => go('art')}>← 返回美术资源</Button>
        <label>制作进度 <select value={current.stage} onChange={event => {
          const tags = current.tags.filter(t => !stages.includes(t));
          if (event.target.value !== '未标记') tags.push(event.target.value);
          write({ action: 'change', kind: 'resource', op: 'update', id: record.id, version: record.version,
            data: { tags } }, '已更新制作进度');
        }}>{['未标记', ...stages].map(s => <option key={s}>{s}</option>)}</select></label>
      </div>
      <Details {...props} record={record} resource art />
    </>;
  }
  const used = new Set(items.flatMap(item => item.tags));
  const filtered = items.filter(item => (!group || item.types.includes(group)) &&
    (!tag || item.tags.includes(tag)) && (!stage || item.stage === stage) &&
    (!versions || (versions === 'original' ? !item.count : versions === 'multiple' ? item.count >= 2 : item.count > 0)) &&
    matchesQuery(item.record, query));
  const size = 12;
  const index = Math.min(offset, Math.max(0, Math.ceil(filtered.length / size) - 1));
  return <div className="gallery">
    <TitleBar title="美术资源" actionLabel="添加素材" action={() => edit({ mode: 'entry', kind: 'resource', art: true })}>
      <div className="art-options">
        <label className="inline-search"><Search size={17} /><input placeholder="搜索素材、标签或说明" aria-label="搜索美术资源"
          value={query} onChange={e => update({ query: e.target.value })} /></label>
        <select aria-label="按标签筛选" value={tag} onChange={e => update({ tag: e.target.value })}>
          <option value="">全部标签</option>
          {tag && !used.has(tag) && <option>{tag}</option>}
          {(data.tagGroups ?? []).filter(g => g.tags.some(t => used.has(t))).map(g => <optgroup key={g.name} label={g.name}>
            {g.tags.filter(t => used.has(t)).map(t => <option key={t}>{t}</option>)}</optgroup>)}
        </select>
        <select aria-label="制作进度" value={stage} onChange={e => update({ stage: e.target.value })}>
          <option value="">全部进度</option>
          {[...stages, '未标记'].map(s => <option key={s}>{s}</option>)}
        </select>
        <select aria-label="版本筛选" value={versions} onChange={e => update({ versions: e.target.value })}>
          <option value="">全部版本</option><option value="original">仅原稿</option>
          <option value="changed">有更新</option><option value="multiple">多次更新</option>
        </select>

      </div>
    </TitleBar>
    <div className="art-types">{['', ...mainTypes].map(name =>
        <button key={name} aria-pressed={group === name} onClick={() => update({ group: name })}>
          {name ? groupLabel(name) : '全部'} <small>{name ? items.filter(i => i.types.includes(name)).length : items.length}</small>
        </button>)}
        <select aria-label="更多分类" value={extra.includes(group) ? group : ''} onChange={e => update({ group: e.target.value })}>
          <option value="">更多分类</option>
          {extra.map(name => <option value={name} key={name}>{name} · {items.filter(i => i.types.includes(name)).length}</option>)}
        </select>
        <TextAction onClick={() => setFilters(initialFilters)}>重置</TextAction>
    </div>
    <div className="art-results"><span>{filtered.length} 项 · 最近更新优先</span>
      <Pager total={filtered.length} size={size} index={index} change={offset => update({ offset })} /></div>
    <div className="art-grid">
      {filtered.slice(index * size, (index + 1) * size).map(({ record, tags, stage, count, cover, interactive }) =>
        <button className="panel art-card" key={record.id} onClick={() => { go('art', record.id); window.scrollTo(0, 0); }}>
          <div className="art-thumb">{cover ? <img loading="lazy" src={cover} alt="" /> :
            <><Image size={32} />{interactive ? '交互稿' : record.category || '素材'}</>}
            <small>{count ? 'V' + count : '原稿'}</small></div>
          <div className="art-caption">
            <strong>{record.title}</strong>
            <Status tone={['已确认','已实装'].includes(stage) ? 'green' : stage.startsWith('待') ? 'amber' : 'neutral'}>{stage}</Status>
            <small>{tags.filter(t => !stages.includes(t) && t !== '美术资源').slice(0,3).join(' · ') || record.category || '未分类'}</small>
          </div>
        </button>)}
    </div>
    {!filtered.length && <Empty>{items.length ? '没有匹配的美术资源，试试重置筛选。' : '添加图片、交互稿，或为已有资源添加「美术资源」标签。'}</Empty>}
  </div>;
}
