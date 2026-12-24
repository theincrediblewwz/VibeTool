import { pageOf } from './paging.js';
import { RecordTabs } from './quotes.jsx';
import { useEffect, useRef, useState } from 'react';
import { BookOpen, ClipboardList, Clock, Folder, GitPullRequest, Pencil, Search, Terminal } from 'lucide-react';
import { LogDetail } from './batches.jsx';
import { cliConnection, date, groupBatches, kinds, outcomes } from './data.js';
import { HistoryFolder, HistoryPager, HistoryStatus, useHistory } from './history.jsx';
import { Button, Command, DetailText, Empty, LabeledText, Pager, Row, Status, TextAction, TitleBar } from './ui.jsx';

const decisionStatus = { pending: ['待确认', 'amber'], approved: ['已确认', 'green'], rejected: ['已退回', 'neutral'] };
const diffLabels = {
  title: '标题', body: '说明', category: '分类', motivation: '动机与取舍',
  design: '设计或接口约定', paths: '代码入口', refs: '关联资料',
};

export function ProposalDetail({ proposal, data, write, close, compact = false }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!proposal) return <Empty icon={GitPullRequest}>暂无变更提案。</Empty>;
  const before = proposal.before ?? data.records.find((item) => item.id === proposal.targetId);
  const fields = Object.keys(proposal.patch).filter((key) => JSON.stringify(proposal.patch[key]) !== JSON.stringify(before?.[key]));
  const status = decisionStatus[proposal.status];
  const display = (value) => Array.isArray(value) ? value.join('\n') : value || '待补充';
  const submit = async (decision) => {
    setBusy(true);
    setError('');
    try {
      const result = await write({ action: 'review', id: proposal.id, decision }, decision === 'approve' ? '变更已确认' : '提案已退回');
      if (result) close?.();
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };
  return <div className={`proposal-detail ${compact ? 'proposal-detail--compact' : ''}`}>
    <header className="section-heading"><h3>{proposal.title}</h3><Status tone={status[1]}>{status[0]}</Status></header>
    <div className="detail-meta"><span>{kinds[proposal.kind]}</span><span>{proposal.actor === 'ai' ? 'AI 提议' : '手动提议'}</span>
      {proposal.batchId && <code>{proposal.batchId}</code>}</div>
    <LabeledText label="变更理由"><p className="paragraph">{proposal.reason}</p></LabeledText>
    {!!fields.length && <div className="proposal-diff">
      {before && <div><h4>原文（提交时）</h4><div className="diff-before">{fields.map((field) =>
        <div key={field}><strong>{diffLabels[field] ?? field}</strong><p className="paragraph">{display(before[field])}</p></div>)}</div></div>}
      <div><h4>建议修改</h4><div className="diff-after">{fields.map((field) =>
        <div key={field}><strong>{diffLabels[field] ?? field}</strong><p className="paragraph">{display(proposal.patch[field])}</p></div>)}</div></div>
    </div>}
    {proposal.op === 'archive' && <LabeledText label="操作"><p>将「{before?.title ?? proposal.title}」归档。</p></LabeledText>}
    {proposal.op === 'restore' && <LabeledText label="操作"><p>将「{before?.title ?? proposal.title}」恢复。</p></LabeledText>}
    {proposal.impact && <LabeledText label="影响范围"><p className="paragraph">{proposal.impact}</p></LabeledText>}
    {proposal.verificationPlan && <LabeledText label="验收方式"><p className="paragraph">{proposal.verificationPlan}</p></LabeledText>}
    {error && <div className="inline-error" role="alert">{error}</div>}
    {proposal.status === 'pending' && <div className="proposal-actions">
      <Button disabled={busy} onClick={() => submit('reject')}>退回</Button>
      <Button disabled={busy} tone="primary" onClick={() => submit('approve')}>确认变更</Button>
    </div>}
  </div>;
}

export function Rules({ data, route, go, edit, write }) {
  const [selectedId, setSelectedId] = useState(null);
  const linked = data.records.find(r => r.kind === 'rule' && r.id === route.id);
  const global = linked ? linked.projectId === null : route.id !== 'project';
  const rules = data.records.filter((item) => item.kind === 'rule' && (global ? item.projectId === null : item.projectId === data.project.id));
  const rulePage = pageOf(rules, linked);
  const currentProposals = [...data.proposals].sort((a, b) => Number(b.status === 'pending') - Number(a.status === 'pending'));
  const selected = currentProposals.find((item) => item.id === selectedId) ?? currentProposals[0];
  const proposals = pageOf(currentProposals, selected);
  return <>
    <TitleBar title="开发规则" description="通用法则适用于所有项目，项目流程补充当前仓库的做法。"
      actionLabel="提出变更" action={() => edit({ mode: 'entry', kind: 'rule', scope: global ? 'global' : 'project' })} />
    <div className="rules-layout">
      <section className="panel rules-table">
        <div className="tabs">
          <button type="button" aria-pressed={global} className={global ? 'selected' : ''} onClick={() => go('rules', 'global')}>通用法则</button>
          <button type="button" aria-pressed={!global} className={!global ? 'selected' : ''} onClick={() => go('rules', 'project')}>项目流程</button>
        </div>
        {rules.length ? <>
          <div className="rule-row rule-head"><span>规则</span><span>说明</span><span>类别</span><span /></div>
          <Pager {...rulePage.pager} label="规则分页" change={next => go('rules', rules[next * rulePage.pager.size].id)} />
          {rulePage.rows.map((item) => <div className="rule-row" key={item.id} aria-current={linked === item}>
            <strong>{item.title}</strong><p className="paragraph">{item.body}</p><span>{item.category && <Status>{item.category}</Status>}</span>
            <TextAction icon={Pencil} onClick={() => edit({ mode: 'entry', kind: 'rule', item, scope: global ? 'global' : 'project' })}>编辑</TextAction>
          </div>)}
        </> : <Empty icon={BookOpen}>{global ? '还没有通用法则。' : '为这个项目添加专用的排查、验证或交付流程。'}</Empty>}
      </section>
      <aside className="panel proposal-panel">
        <h2>变更提案</h2>
        <Pager {...proposals.pager} label="提案分页" change={next => setSelectedId(currentProposals[next * proposals.pager.size].id)} />
        {currentProposals.length > 1 && <label className="field"><span>提案列表</span>
          <select aria-label="选择提案" value={selected?.id} onChange={(event) => setSelectedId(event.target.value)}>
            {proposals.rows.map((item) => <option key={item.id} value={item.id}>{decisionStatus[item.status][0]} · {item.title}</option>)}
          </select></label>}
        <ProposalDetail key={selected?.id} proposal={selected} data={data} write={write} compact />
      </aside>
    </div>
  </>;
}

function RecordRows({ items, selectedId, pick }) {
  return items.map((item) => <Row key={item.id} className={`side-row library-row ${selectedId === item.id ? 'selected' : ''}`}
    aria-current={selectedId === item.id ? 'true' : undefined} onClick={() => pick(item.id)}>
    <span className="resource-icon"><ClipboardList size={18} /></span>
    <span><strong>{item.title}</strong><small>{item.batchId ? `${item.batchId} · ` : ''}{date(item.createdAt, true)}</small></span>
  </Row>);
}

function BatchHistory({ group, project, revision, selectedId, pick }) {
  const [page, setPage] = useState(1);
  const history = useHistory({ project, revision, batch: group.id, page });
  return <div className="history-branch">
    <div className="history-scroll" aria-busy={history.loading}>
      <RecordRows items={history.result?.logs ?? []} selectedId={selectedId} pick={pick} />
      <HistoryStatus request={history} />
    </div>
    <HistoryPager request={history} label={`${group.title} 分页`} onPage={setPage} />
  </div>;
}

function HistoryTree({ project, history, selectedId, pick }) {
  const [openBatch, setOpenBatch] = useState(null);
  const [groupPage, setGroupPage] = useState(0);
  const { rows: groups, pager } = pageOf(history?.groups ?? [], null, 30, groupPage);
  const unassigned = groups.find((group) => group.id === 'unassigned');
  const goals = groupBatches(groups.filter((group) => group !== unassigned));
  const count = (batches) => batches.reduce((total, batch) => total + batch.count, 0);
  function renderBatch(group) {
    const title = group === unassigned ? group.title : `${group.id} ${group.title}${group.archived ? '（已归档）' : ''}`;
    return <HistoryFolder key={group.id} title={title} count={group.count} open={openBatch === group.id}
      onOpen={(open) => setOpenBatch(open ? group.id : null)}>
      <BatchHistory group={group} project={project} revision={history.revision} selectedId={selectedId} pick={pick} />
    </HistoryFolder>;
  }
  if (!groups.length) return <p className="quiet-empty">还没有执行记录。</p>;
  return <>
    <Pager {...pager} label="历史批次分页" change={next => { setOpenBatch(null); setGroupPage(next); }} />
    <div className="history-tree history-scroll" key={pager.index}>
    {goals.map(([goal, phases]) => <HistoryFolder key={goal} title={goal} count={count([...phases.values()].flat())}>
      {[...phases].map(([phase, batches]) => <HistoryFolder key={phase} title={phase} count={count(batches)}>
        {batches.map(renderBatch)}
      </HistoryFolder>)}
    </HistoryFolder>)}
    {unassigned && renderBatch(unassigned)}
  </div></>;
}

export function Records({ data, route, go, edit, openFile }) {
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [mode, setMode] = useState('recent');
  const list = useRef(null);
  const feedbackView = route.id === 'feedback' || data.records.some((item) => item.kind === 'feedback' && item.id === route.id);
  const term = query.trim();
  const folders = !feedbackView && mode === 'folders' && !term;
  const request = useHistory({ project: data.project.id, query: term, focus: route.id ?? '', page,
    enabled: !feedbackView && (!folders || Boolean(route.id)), detail: folders, revision: data.history?.revision });
  const feedback = feedbackView ? data.records.filter((item) => item.kind === 'feedback')
    .toSorted((a, b) => b.createdAt.localeCompare(a.createdAt)) : [];
  const filtered = feedback.filter((item) => [item.title, item.body].join(' ').toLowerCase().includes(term.toLowerCase()));
  const target = feedback.find((item) => item.id === route.id);
  const feedbackPage = pageOf(filtered, target);
  const rows = feedbackView ? feedbackPage.rows : request.result?.logs ?? [];
  const selected = feedbackView ? rows.find(item => item === target) ?? rows[0] : request.result?.selected;
  useEffect(() => {
    const container = list.current;
    const row = route.id && container?.querySelector('[aria-current="true"]');
    if (!row) return;
    const bounds = container.getBoundingClientRect();
    const current = row.getBoundingClientRect();
    if (current.top < bounds.top) container.scrollTop += current.top - bounds.top;
    else if (current.bottom > bounds.bottom) container.scrollTop += current.bottom - bounds.bottom;
  }, [route.id, request.result]);
  if (term && route.id && selected?.id === route.id && !rows.some((item) => item.id === route.id)) {
    // An explicit link can come from anywhere in the workspace, including another filter.
    setQuery('');
    setPage(1);
  }
  useEffect(() => {
    if (feedbackView && target && term && !filtered.includes(target)) setQuery('');
  }, [route.id]);
  function updateQuery(value) {
    setQuery(value);
    goToPage(1);
  }
  function goToPage(number) {
    setPage(number);
    if (route.id) go('records', feedbackView ? 'feedback' : null);
  }
  function switchTab(id) {
    setQuery('');
    setPage(1);
    go('records', id);
  }
  function switchMode(value) {
    if (value === 'folders' && !route.id && selected) go('records', selected.id);
    setQuery('');
    setPage(1);
    setMode(value);
  }
  const pick = (id) => go('records', id);
  return <>
    <TitleBar title="工作记录" actionLabel="添加反馈" action={() => edit({ mode: 'entry', kind: 'feedback' })}>
      <Button icon={Clock} onClick={() => go('records','@changes')}>变更记录</Button>
    </TitleBar>
    <div className="split-layout history-layout">
      <aside className="panel side-list history-panel">
        <RecordTabs active={feedbackView ? 'feedback' : null} select={switchTab} />
        <div className="library-controls"><label className="inline-search"><Search size={17} />
          <input aria-label="搜索工作记录" placeholder={feedbackView ? '搜索反馈…' : '搜索全部记录或文件路径…'} maxLength={600}
            value={query} onChange={(event) => updateQuery(event.target.value)} /></label>
          {!feedbackView && <div className="history-modes" aria-label="浏览记录方式">
            <Button icon={Clock} aria-pressed={!folders} onClick={() => switchMode('recent')}>最近记录</Button>
            <Button icon={Folder} aria-pressed={folders} onClick={() => switchMode('folders')}>按批次</Button>
          </div>}
        </div>
        {folders ? <HistoryTree project={data.project.id} history={data.history} selectedId={selected?.id} pick={pick} /> : <>
          <div className="history-scroll" ref={list} aria-busy={Boolean(request.loading)}>
            <RecordRows items={rows} selectedId={selected?.id} pick={pick} />
            {!rows.length && <HistoryStatus request={request} empty={term ? '没有匹配的记录。' : feedbackView ? '还没有反馈。' : '还没有执行记录。'} />}
          </div>
          {feedbackView ? <Pager {...feedbackPage.pager} label="反馈分页" change={next => pick(filtered[next * feedbackPage.pager.size].id)} />
            : <HistoryPager request={request} onPage={goToPage} />}
        </>}
      </aside>
      {selected ? <article key={selected.id} className="panel record-detail">
        <header className="record-header"><div><div className="detail-meta"><Status tone={selected.outcome === 'passed' ? 'green' : selected.outcome === 'failed' ? 'red' : 'neutral'}>
          {outcomes[selected.outcome] ?? (feedbackView ? '反馈' : '进展')}</Status></div>
          <h2>{selected.title}</h2></div>
          {feedbackView ? <Button icon={Pencil} onClick={() => edit({ mode: 'entry', kind: 'feedback', item: selected })}>编辑</Button> :
            data.batches.some((batch) => batch.id === selected.batchId) && <TextAction arrow onClick={() => go('batches', selected.batchId)}>查看 {selected.batchId}</TextAction>}
        </header>
        {feedbackView ? <><div className="detail-meta"><time>{date(selected.createdAt, true)}</time><span>{selected.actor === 'ai' ? 'AI' : '手动记录'}</span></div>
          <DetailText label="反馈正文" className="feedback-body">{selected.body}</DetailText></> : <LogDetail log={selected} openFile={openFile} showStatus={false} />}
      </article> : <div className="panel"><HistoryStatus request={request}
        empty={route.id && !feedbackView && !request.error ? '找不到这条记录。' : '选择一条记录查看详情。'} /></div>}
    </div>
  </>;
}

export function Connection({ data, edit }) {
  const project = data.project;
  return <>
    <TitleBar title="AI 接入" actionIcon={Pencil} actionLabel="编辑项目" action={() => edit({ mode: 'project', item: project })} />
    <div className="connection-layout">
      <article className="panel record-detail">
        <header className="section-heading"><h2><Terminal size={23} />连接仓库</h2></header>
        <LabeledText label="项目编号"><code className="id-chip">{project.id}</code></LabeledText>
        {project.repoPath && <LabeledText label="仓库路径"><p className="paragraph">{project.repoPath}</p></LabeledText>}
        <LabeledText label="在 VibeTool 目录注册本地命令"><Command command="npm link" /></LabeledText>
        <LabeledText label="在项目仓库运行"><Command command={`vibetool link --project ${project.id} ${cliConnection()}`} />
          <p className="muted link-note">开工说明会写入仓库的 AGENTS.md，供后续会话读取。</p></LabeledText>
        <LabeledText label="录入素材前查询词库，允许 AI 新建项目标签"><Command command="vibetool tags" /></LabeledText>
        <LabeledText label="读取原片、帧批注和时间线"><Command command="vibetool video 资源编号 新目录" /></LabeledText>
        <LabeledText label="读取最新改稿、底图、说明和笔迹"><Command command="vibetool review 资源编号 新目录" /></LabeledText>
        <LabeledText label="领取任务"><Command command="vibetool start" /></LabeledText>
        <LabeledText label="查看当前任务和开发规则"><Command command="vibetool context" /></LabeledText>
        <LabeledText label="按关键词或文件路径搜索整个项目"><Command command={'vibetool search "src/preview/resolve.ts"'} /></LabeledText>
        <LabeledText label="按编号读取详情，多个编号用空格分隔（最多 200 条）"><Command command="vibetool get 编号1 编号2" /></LabeledText>
        <LabeledText label="查看 Prompt、白板、表格与生成请求"><Command command="vibetool studio" /></LabeledText>
        <LabeledText label="查看人工及 AI 变更"><Command command="vibetool changes" /></LabeledText>
        <LabeledText label="查找用户原话，按编号用 get 读取全文"><Command command="vibetool quotes" /></LabeledText>
        <LabeledText label="读取架构树，按原编号整理上下级"><Command command="vibetool studio architecture" /></LabeledText>
        {data.canExport && <a className="text-action" href={`/api/export/${project.id}`} download="project.sqlite">导出项目数据库</a>}
      </article>
      <article className="panel record-detail connection-write">
        <header className="section-heading"><h2><GitPullRequest size={23} />写回 VibeTool</h2></header>
        <LabeledText label="从终端提交"><Command command="vibetool write --json -" /></LabeledText>
        <LabeledText label="工作记录 · 用户原话">
          <Command className="json-example" copyLabel="复制原话示例" command={JSON.stringify({ action:'quote-add', source:'unknown', body:'用户的逐字原话', note:'可选的背景说明' }, null, 2)} />
          <p className="muted">语音转写用 voice，打字用 text，来源不明用 unknown。可附 batchId 和唯一的 requestId。请保留原文，不把解读写进原话。</p>
        </LabeledText>
        <LabeledText label="一条反馈"><Command className="json-example" copyLabel="复制反馈示例" command={JSON.stringify({ action: 'change', op: 'create', kind: 'feedback', data: { title: '补充失败样例', body: '建议补充无法读取的文件作为回归样例。' } }, null, 2)} /></LabeledText>
        <p className="muted">新增、更新和归档普通内容即时生效。规则、架构和公共接口的同类操作进入待确认队列。</p>
        <LabeledText label="操作格式与更多示例"><Command command="vibetool help" /></LabeledText>
      </article>
    </div>
  </>;
}
