import { QuickPanel } from './quick.jsx';
import { Check, CircleAlert, ClipboardList, FileText, Plus, Terminal } from 'lucide-react';
import { cliConnection, date, kinds, outcomes, stages } from './data.js';
import { BatchStatus, Button, Command, Empty, Row, Status, TextAction, TitleBar } from './ui.jsx';

function ActiveBatch({ batch, go, edit }) {
  if (!batch) return <section className="active-panel active-panel--empty">
    <div className="active-label"><i />当前批次</div>
    <h2>暂无可开工批次</h2><p>创建一批任务，或查看路线中的前置依赖。</p>
    <Button tone="primary" icon={Plus} onClick={() => edit({ mode: 'batch' })}>新建批次</Button>
  </section>;
  const currentStage = batch.status === 'blocked' ? 'verify' : batch.execution?.stage ?? 'reproduce';
  const progressIndex = stages.findIndex(([id]) => id === currentStage);
  return <section className="active-panel">
    <div className="active-main">
      <div className="active-label"><i />当前批次<code className="active-id">{batch.id}</code>
        {batch.pending?.length ? <button onClick={() => go('batches', batch.id)}>待确认 · {batch.pending.length} 条</button> : <BatchStatus batch={batch} />}
      </div>
      <h2>{batch.title}</h2>
      <p>{batch.objective}</p>
      <Button tone="primary" onClick={() => go('batches', batch.id)}>查看批次</Button>
    </div>
    <ol className="active-stages" aria-label="当前进展">
      {stages.map(([id, title], index) => <li key={id} aria-current={index === progressIndex ? 'step' : undefined}
        className={index < progressIndex ? 'has-progress' : ''}><i>{index < progressIndex && <Check size={13} strokeWidth={3} />}</i>{title}</li>)}
    </ol>
  </section>;
}

function Queue({ items, go }) {
  return <section className="dashboard-section">
    <header className="section-heading"><h2>接下来</h2><TextAction arrow onClick={() => go('batches')}>任务路线</TextAction></header>
    <div className="panel row-stack">
      {items.length ? items.map((batch) => <Row className="queue-row" key={batch.id} arrow onClick={() => go('batches', batch.id)}>
        <code className="id-chip">{batch.id}</code><strong>{batch.title}</strong><BatchStatus batch={batch} />
      </Row>) : <Empty>队列中暂时没有其他批次。</Empty>}
    </div>
  </section>;
}

function Recent({ logs, go }) {
  return <section className="dashboard-section">
    <header className="section-heading"><h2>最近记录</h2>{logs.length > 2 && <TextAction arrow onClick={() => go('records')}>全部记录</TextAction>}</header>
    <div className="panel row-stack">
      {logs.length ? logs.slice(0, 2).map((log) => <Row className="recent-row" key={log.id} arrow onClick={() => go('records', log.id)}>
        <strong>{log.title}</strong><Status tone={log.outcome === 'passed' ? 'green' : log.outcome === 'failed' ? 'red' : 'neutral'}>{outcomes[log.outcome] ?? '进展'}</Status>
        <time dateTime={log.createdAt}>{date(log.createdAt, true)}</time>
      </Row>) : <Empty icon={ClipboardList}>工作进展和验收结果会出现在这里。</Empty>}
    </div>
  </section>;
}

function AgentPanel({ project, go, edit }) {
  const command = project.demo ? `vibetool start -p ${project.id} ${cliConnection()}` : 'vibetool start';
  return <section className="panel rail-panel agent-panel">
    <h2><span className="terminal-tile"><Terminal size={20} /></span>AI 开工</h2>
    <p>在本地仓库领取当前批次。</p>
    <Command className={project.demo ? 'agent-command' : ''} command={command} />
    <div className="agent-links">
      <TextAction arrow icon={FileText} onClick={() => go('rules', 'global')}>通用法则</TextAction>
      <TextAction arrow icon={FileText} onClick={() => go('rules', 'project')}>项目流程</TextAction>
    </div>
    <div className="rail-footer"><TextAction arrow onClick={() => edit({ mode: 'brief' })}>查看任务单</TextAction></div>
  </section>;
}

function ApprovalPanel({ proposals, edit }) {
  return <section className="panel rail-panel approval-panel">
    <h2><CircleAlert className="approval-icon" size={29} />待你确认</h2>
    <p>{proposals.length ? '确认后，AI 可以接着执行对应变更。' : '目前没有等待确认的关键变更。'}</p>
    {proposals.slice(0, 4).map((proposal) => <button className="approval-row" type="button"
      key={proposal.id} onClick={() => edit({ mode: 'review', id: proposal.id })}>
      <span><strong>{proposal.title}</strong><small>{kinds[proposal.kind]}</small></span>
      <span className="approval-row-link">查看提案 <ArrowMark /></span>
    </button>)}
    {proposals.length > 4 && <p>还有 {proposals.length - 4} 条待确认提案，可在开发规则中查看。</p>}
  </section>;
}

function ArrowMark() {
  return <span aria-hidden="true">→</span>;
}

export function Workbench({ data, go, edit, write }) {
  const batch = data.batches.find((item) => item.id === (data.project.currentBatchId ?? data.nextBatchId));
  const queue = data.batches.filter((item) => item.id !== batch?.id && ['queued', 'paused'].includes(item.status)).slice(0, 4);
  const pending = data.proposals.filter((item) => item.status === 'pending');
  return <>
    <TitleBar title="工作台" action={() => edit({ mode: 'batch' })} actionLabel="新建批次" />
    <div className="dashboard">
      <div className="dashboard-main"><ActiveBatch batch={batch} go={go} edit={edit} /><Queue items={queue} go={go} /><Recent logs={data.logs} go={go} /></div>
      <aside className="dashboard-rail"><QuickPanel data={data} go={go} write={write}/><AgentPanel project={data.project} go={go} edit={edit} /><ApprovalPanel proposals={pending} edit={edit} /></aside>
    </div>
  </>;
}
