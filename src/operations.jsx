import { useState } from 'react';
import { BookOpen, ClipboardList, GitPullRequest, Pencil, Search, Terminal } from 'lucide-react';
import { LogDetail } from './batches.jsx';
import { cliConnection, date, kinds, outcomes } from './data.js';
import { Button, Command, Empty, LabeledText, Row, Status, TextAction, TitleBar } from './ui.jsx';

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
  const global = route.id !== 'project';
  const rules = data.records.filter((item) => item.kind === 'rule' && (global ? item.projectId === null : item.projectId === data.project.id));
  const currentProposals = [...data.proposals].sort((a, b) => Number(b.status === 'pending') - Number(a.status === 'pending'));
  const selected = currentProposals.find((item) => item.id === selectedId) ?? currentProposals[0];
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
          {rules.map((item) => <div className="rule-row" key={item.id}>
            <strong>{item.title}</strong><p className="paragraph">{item.body}</p><span>{item.category && <Status>{item.category}</Status>}</span>
            <TextAction icon={Pencil} onClick={() => edit({ mode: 'entry', kind: 'rule', item, scope: global ? 'global' : 'project' })}>编辑</TextAction>
          </div>)}
        </> : <Empty icon={BookOpen}>{global ? '还没有通用法则。' : '为这个项目添加专用的排查、验证或交付流程。'}</Empty>}
      </section>
      <aside className="panel proposal-panel">
        <h2>变更提案</h2>
        {currentProposals.length > 1 && <label className="field"><span>提案列表</span>
          <select aria-label="选择提案" value={selected?.id} onChange={(event) => setSelectedId(event.target.value)}>
            {currentProposals.map((item) => <option key={item.id} value={item.id}>{decisionStatus[item.status][0]} · {item.title}</option>)}
          </select></label>}
        <ProposalDetail key={selected?.id} proposal={selected} data={data} write={write} compact />
      </aside>
    </div>
  </>;
}

const matchesWorkRecord = (item, query) =>
  [item.title, item.body, item.summary, item.verification, ...(item.files ?? [])].join(' ').toLowerCase().includes(query.trim().toLowerCase());

export function Records({ data, route, go, edit, openFile }) {
  const [filter, setFilter] = useState(() => ({ recordId: route.id, query: '' }));
  const feedbackView = route.id === 'feedback' || data.records.some((item) => item.kind === 'feedback' && item.id === route.id);
  const all = feedbackView ? data.records.filter((item) => item.kind === 'feedback').toSorted((a, b) => b.createdAt.localeCompare(a.createdAt)) : data.logs;
  const target = all.find((item) => item.id === route.id);
  let { query } = filter;
  if (filter.recordId !== route.id) {
    if (target && !matchesWorkRecord(target, query)) query = '';
    setFilter({ recordId: route.id, query });
  }
  const setQuery = (value) => setFilter({ recordId: route.id, query: value });
  function updateQuery(value) {
    setQuery(value);
    if (target && !matchesWorkRecord(target, value)) go('records', feedbackView ? 'feedback' : null);
  }
  const filtered = all.filter((item) => matchesWorkRecord(item, query));
  const selected = filtered.find((item) => item.id === route.id) ?? filtered[0];
  return <>
    <TitleBar title="工作记录" actionLabel="添加反馈" action={() => edit({ mode: 'entry', kind: 'feedback' })} />
    <div className="split-layout library-layout">
      <aside className="panel side-list">
        <div className="tabs record-tabs">
          <button type="button" className={!feedbackView ? 'selected' : ''} aria-pressed={!feedbackView} onClick={() => { setQuery(''); go('records'); }}>执行历史</button>
          <button type="button" className={feedbackView ? 'selected' : ''} aria-pressed={feedbackView}
            onClick={() => { setQuery(''); go('records', 'feedback'); }}>反馈</button>
        </div>
        <div className="library-controls"><label className="inline-search"><Search size={17} />
          <input aria-label="搜索工作记录" placeholder="搜索记录或文件…" value={query} onChange={(event) => updateQuery(event.target.value)} /></label></div>
        {filtered.map((item) => <Row key={item.id} className={`side-row library-row ${selected?.id === item.id ? 'selected' : ''}`}
          aria-current={selected?.id === item.id ? 'true' : undefined} onClick={() => go('records', item.id)}>
          <span className="resource-icon"><ClipboardList size={18} /></span>
          <span><strong>{item.title}</strong><small>{item.batchId ?? '反馈'} · {date(item.createdAt)}</small></span>
        </Row>)}
        {!filtered.length && <Empty icon={ClipboardList}>{all.length ? '没有匹配的记录。' : '还没有这类记录。'}</Empty>}
      </aside>
      {selected ? <article className="panel record-detail">
        <header className="record-header"><div><div className="detail-meta"><Status>{outcomes[selected.outcome] ?? (feedbackView ? '反馈' : '进展')}</Status></div>
          <h2>{selected.title}</h2></div>
          {feedbackView ? <Button icon={Pencil} onClick={() => edit({ mode: 'entry', kind: 'feedback', item: selected })}>编辑</Button> :
            data.batches.some((batch) => batch.id === selected.batchId) && <TextAction arrow onClick={() => go('batches', selected.batchId)}>查看 {selected.batchId}</TextAction>}
        </header>
        {feedbackView ? <><div className="detail-meta"><time>{date(selected.createdAt, true)}</time><span>{selected.actor === 'ai' ? 'AI' : '手动记录'}</span></div>
          <p className="paragraph feedback-body">{selected.body}</p></> : <LogDetail log={selected} openFile={openFile} />}
      </article> : <div className="panel"><Empty>选择一条记录查看详情。</Empty></div>}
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
        <LabeledText label="领取任务"><Command command="vibetool start" /></LabeledText>
        <LabeledText label="查找旧记录与代码入口"><Command command={'vibetool search "预览空白"'} /></LabeledText>
        {data.canExport && <a className="text-action" href={`/api/export/${project.id}`} download="project.sqlite">导出项目数据库</a>}
      </article>
      <article className="panel record-detail connection-write">
        <header className="section-heading"><h2><GitPullRequest size={23} />写回 VibeTool</h2></header>
        <LabeledText label="从终端提交"><Command command="vibetool write --json -" /></LabeledText>
        <LabeledText label="一条反馈"><pre>{JSON.stringify({ action: 'change', op: 'create', kind: 'feedback', data: { title: '补充失败样例', body: '建议补充无法读取的文件作为回归样例。' } }, null, 2)}</pre></LabeledText>
        <p className="muted">新增、更新和归档普通内容即时生效。规则、架构和公共接口的同类操作进入待确认队列。</p>
        <LabeledText label="操作格式与更多示例"><Command command="vibetool help" /></LabeledText>
      </article>
    </div>
  </>;
}
