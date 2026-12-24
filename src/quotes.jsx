import { useEffect, useState } from 'react';
import { Archive, ArchiveRestore, Check, Clock, Copy, FileText, Keyboard, Mic, Quote, Search } from 'lucide-react';
import { date, send, writeClipboard } from './data.js';
import { Button, Command, DetailText, Empty, Modal, PageRows, Pager, Row, TextAction, TitleBar } from './ui.jsx';

const sources = { voice:'语音转写', text:'打字输入', unknown:'未注明' };
const icons = { voice:Mic, text:Keyboard, unknown:FileText };
const initial = { query:'', source:'', batchId:'', archived:false, page:1 };

export function RecordTabs({ active, select }) {
  return <div className="tabs record-tabs">
    {[[null,'执行历史'],['@quotes','用户原话'],['feedback','反馈']].map(([id, label]) =>
      <button type="button" key={label} className={active === id ? 'selected' : ''}
        aria-pressed={active === id} onClick={() => select(id)}>{label}</button>)}
  </div>;
}

function SourceOptions() {
  return Object.entries(sources).map(([key,label]) => <option key={key} value={key}>{label}</option>);
}

function BatchOptions({ data }) {
  return data.batches.toReversed().map(batch => <option key={batch.id} value={batch.id}>{batch.id} · {batch.title}</option>);
}

function AddQuote({ data, close, write, saved }) {
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [requestId,setId] = useState(() => crypto.randomUUID());
  const dirty = Boolean(body.trim());
  useEffect(() => {
    if (!dirty) return;
    const warn = event => { event.preventDefault(); event.returnValue = true; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  const dismiss = () => {
    if (!busy && (!body.trim() || window.confirm('放弃尚未保存的原话？'))) close();
  };
  async function submit(event) {
    event.preventDefault();
    if (busy || !body.trim()) return;
    setBusy(true);
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    const result = await write({ action:'quote-add', requestId, ...fields, body }, '已保存用户原话');
    if (result) saved(result.id);
    else setBusy(false);
  }
  return <Modal title="记录用户原话" onClose={dismiss}>
    <form className="quote-form" onSubmit={submit} onChange={() => setId(crypto.randomUUID())}>
      <label className="field">标题（可选）<input name="title" maxLength={180} placeholder="留空使用首行内容" /></label>
      <div className="quote-form-row">
        <label className="field">来源<select name="source" defaultValue="unknown"><SourceOptions /></select></label>
        <label className="field">关联批次<select name="batchId" defaultValue={data.project.currentBatchId ?? ''}>
          <option value="">不关联批次</option><BatchOptions data={data} />
        </select></label>
      </div>
      <label className="field">原话<textarea rows={7} data-autofocus value={body} onChange={e => setBody(e.target.value)}
        required placeholder="粘贴用户的完整表述，保留原有措辞和换行。" />
        <small>{body.length.toLocaleString()} / 100,000　保存后保留原文，更正请另记一条。</small>
      </label>
      <label className="field">备注（可选）<textarea name="note" maxLength={4000} rows={2} placeholder="补充背景或解释，和原话分开保存。" /></label>
      <div className="actions"><Button disabled={busy} onClick={dismiss}>取消</Button>
        <Button type="submit" tone="primary" disabled={busy || !body.trim() || body.length > 100000}>保存原话</Button>
      </div>
    </form>
  </Modal>;
}

function QuoteDetail({ item, data, go, archive }) {
  const [copied, copyState] = useState('');
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => copyState(''), 1800);
    return () => clearTimeout(timer);
  }, [copied]);
  async function copy() {
    try { await writeClipboard(item.body); copyState('已复制'); }
    catch { copyState('复制失败'); }
  }
  const batch = data.batches.find(b => b.id === item.batchId);
  return <article className="panel record-detail quote-detail">
    <header className="record-header"><h2>{item.title}</h2>
      <Button icon={item.archived ? ArchiveRestore : Archive} onClick={() => archive(item)}>{item.archived ? '恢复原话' : '归档'}</Button>
    </header>
    <div className="detail-meta">
      <span>{sources[item.source]}</span><span>{item.actor === 'ai' ? 'AI 记录' : '手动记录'}</span>
      {batch ? <TextAction onClick={() => go('batches',batch.id)}>{batch.id}</TextAction> : item.batchId}
      <time dateTime={item.createdAt}>{date(item.createdAt,true)}</time>
    </div>
    <section className="quote-paper">
      <div className="section-heading"><h3><Quote size={16}/>原话</h3>
        <Button icon={copied === '已复制' ? Check : Copy} onClick={copy}>{copied || '复制原文'}</Button>
      </div>
      <DetailText label="原话正文" className="quote-body">{item.body}</DetailText>
    </section>
    {item.note && <section className="labeled-text"><h3>记录备注</h3><DetailText label="备注">{item.note}</DetailText></section>}
    {!item.archived && <section className="labeled-text"><h3>AI 读取原话</h3><Command command={'vibetool get ' + item.id} /></section>}
  </article>;
}

export function Quotes({ data, go, route, write }) {
  const [add, showAdd] = useState(false);
  const [filters, setFilters] = useState(initial);
  const [result, setResult] = useState(null);
  const [error, fail] = useState('');
  const project = data.project.id;
  const focus = route.id.startsWith('Q-') ? route.id : '';
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      send({ project, action:'quotes', ...filters, focus }, controller.signal)
        .then(next => {
          if (controller.signal.aborted) return;
          if (focus && next.selected?.id !== focus && filters !== initial) { setFilters(initial); return; }
          fail(focus && next.selected?.id !== focus ? '找不到这条原话，可能已归档。' : '');
          setResult(next);
        }).catch(err => { if (!controller.signal.aborted) fail(err.message); });
    }, filters.query && !focus ? 160 : 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [filters, project, focus, data.quoteRevision]);
  function change(patch) {
    setFilters(old => ({ ...old, page:1, ...patch }));
    if (focus) go('records','@quotes');
  }
  async function archive({ id, version, archived }) {
    const ok = await write({ action:'quote-archive', id, version, archived:!archived },
      archived ? '已恢复原话' : '已移到已归档，可随时恢复');
    if (ok) change({page:result.page});
  }
  return <>
    <TitleBar title="工作记录" actionLabel="记录原话" action={() => showAdd(true)}>
      <Button icon={Clock} aria-label="变更记录" title="变更记录" className="quote-changes" onClick={() => go('records','@changes')}>变更记录</Button>
    </TitleBar>
    <div className="split-layout history-layout quote-layout">
      <aside className="panel side-list history-panel">
        <RecordTabs active="@quotes" select={id => go('records', id)} />
        <div className="library-controls">
          <label className="inline-search"><Search size={17}/>
            <input aria-label="搜索用户原话" type="search" placeholder="搜索原话、标题或备注" maxLength={250}
              value={filters.query} onChange={e => change({query:e.target.value})} />
          </label>
          <div className="quote-filters">
            <select aria-label="原话来源" value={filters.source} onChange={e => change({source:e.target.value})}>
              <option value="">全部来源</option><SourceOptions />
            </select>
            <select aria-label="原话批次" value={filters.batchId} onChange={e => change({batchId:e.target.value})}>
              <option value="">全部批次</option><BatchOptions data={data} />
            </select>
            <select aria-label="归档状态" value={Number(filters.archived)} onChange={e => change({archived:e.target.value === '1'})}>
              <option value="0">在用</option><option value="1">已归档</option>
            </select>
          </div>
        </div>
        {error && <p className="inline-error" role="alert">{error}</p>}
        {result && <>
          <PageRows index={result.page} selectedId={result.selected?.id}>
            {result.items.map(item => {
              const Icon = icons[item.source];
              const selected = item.id === result.selected?.id;
              return <Row key={item.id} className={'side-row library-row' + (selected ? ' selected' : '')}
                aria-current={selected ? 'true' : undefined} onClick={() => go('records',item.id)}>
                <Icon aria-label={sources[item.source]} size={17}/>
                <span><strong>{item.title}</strong><small>{[sources[item.source], item.batchId, date(item.createdAt)].filter(Boolean).join(' · ')}</small></span>
              </Row>;
            })}
            {!result.total && <p className="quiet-empty">{filters.archived ? '没有匹配的归档原话。' : '没有匹配的原话。'}</p>}
          </PageRows>
          <Pager total={result.total} size={result.size} index={result.page - 1} label="用户原话分页" change={index => change({page:index+1})} />
        </>}
      </aside>
      {result?.selected && !error ? <QuoteDetail key={result.selected.id} item={result.selected} data={data} go={go} archive={archive} />
        : <div className="panel"><Empty icon={Quote}>{error || (!result ? '正在读取原话…' :
          filters.archived || filters.query || filters.batchId || filters.source ? '试试其他筛选条件。' :
          '点「记录原话」保存文字或语音转写，也可以请接入本项目的 AI 逐字记录。')}</Empty></div>}
    </div>
    {add && <AddQuote data={data} write={write} close={() => showAdd(false)} saved={id => {
      showAdd(false); setFilters(initial); go('records',id);
    }}/>}
  </>;
}
